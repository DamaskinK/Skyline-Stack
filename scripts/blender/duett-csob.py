"""DUETT I, DUETT II and the CSOB Leasing building on Namestie osloboditelov, across the street from Aupark (S0020 01), one Draco GLB with three LODs:

    Blender -b --factory-startup -P scripts/blender/duett-csob.py -- <out_dir> [--stage geom] [--previews <dir>] [--lods] [--views a,b]

writes <out_dir>/duettcsob.glb. Footprints (OpenStreetMap, data (c) OpenStreetMap contributors, ODbL): way 796273681 (Duett I., 11 levels) and way 698024849
(Duett II., 11 levels), both on the garage way 580124594 (layer -1: its roof is the plaza round the towers), and way 50000824 (Namestie osloboditelov 5,
commercial, 4 levels: the white CSOB Leasing building). Origin ORIGIN in the city frame of js/landmarks (x east, z south, metres from the Kosice site
48.72100 N, 21.25755 E), no rotation; y = 0 is the ground there. Each building is designed in its own frame turned with FB.at.
References (looked at, not stored; list in the ticket's Comments): the developer's satellite view and street views (work/tasks/S0020-juzna-offices/ref):
  DUETT: two slate grey towers of ten storeys: a lobby cell and four cells of two storeys each, framed by pilasters and bands; in each cell a dark spandrel and one
      wide copper panel that parts a narrow pane from a wide one, its place changing from bay to bay; DUETT I has 8 bays to the street and 6 on its short side,
      DUETT II has 4 to the street; an open two-storey entrance hall in the corner toward the gap between the towers, the name on a band hung across it; a thin
      steel frame overhangs the roof edge, a plant storey stands back on the roof;
  CSOB Leasing: white square tiles; a wide flat portal frame on square pillars, open at the sides, slanted louvres in its roof, a bowed glass atrium on a podium
      behind it, a glass stair tower and a low wing with ribbon windows on the left, a wing with open loggias over a canopy on the right; on the roof a white frame
      round a green roof garden with a curved paved terrace, a skylight and a core.
Estimated (no source): heights (DUETT 34 m to the roof = five cells of 6.8 m; CSOB 16.5 m portal, 13.8 m block), the bays of DUETT II's long side (9), the back faces.
Names only: DUETT I. and DUETT II. over the doors, plain lettering in Blender's built-in font; no tenant boards, no bank logo, no LEASING sign.
"""
import os, sys, math, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
import numpy as np
import facadekit as fk
from facadekit import FB, ccw, offset, rgb
from lib import cli, log, reset, render_view
from pipeline import _save

reset()
argv = cli(); OUT = argv[0] if argv else '/tmp'
def opt(k, d): return argv[argv.index(k) + 1] if k in argv else d
FULL = opt('--stage', 'full') == 'full'
WORK = os.path.join(tempfile.gettempdir(), 'duettcsob_tex'); os.makedirs(WORK, exist_ok=True)
PI = math.pi

# ------------------------------------------------------------------ OpenStreetMap outlines (city frame), corners in order round the building
DUETT1 = [(505.39, 405.34), (514.06, 422.75), (542.88, 408.46), (534.22, 391.07)]        # W (street side, left), S, E, N: the street face is N -> W
DUETT2 = [(554.17, 381.22), (567.56, 408.29), (582.30, 401.00), (568.80, 373.95)]        # W, S, E, N: the street face is N -> W
PODIUM = [(503.37, 401.25), (518.86, 432.41), (582.30, 401.00), (566.68, 369.77)]        # the garage roof (way 580124594, corners only)
CSOB = [(383.62, 456.19), (403.56, 495.95), (449.38, 472.94), (429.33, 432.95)]          # W (street side, right), S, E, N (street side, left)
ORIGIN = (495.0, 430.0)

def frame_of(street_l, street_r, back_r):
    """(origin, rotation, width, depth) of a frame with x along the street face from its left end (seen from the street) and z out of it toward the
    street: the building stands on x 0..width, z -depth..0."""
    dx, dz = street_r[0] - street_l[0], street_r[1] - street_l[1]; W = math.hypot(dx, dz)
    D = math.hypot(back_r[0] - street_r[0], back_r[1] - street_r[1])
    return street_l, math.atan2(-dz, dx), W, D
# FB.at(x, z, ry): local x -> (cos ry, -sin ry), local z -> (sin ry, cos ry) in the city frame
def local(o, ry, p):
    dx, dz = p[0] - o[0], p[1] - o[1]; c, s = math.cos(ry), math.sin(ry); return (dx * c - dz * s, dx * s + dz * c)
def city(o, ry, x, z):
    c, s = math.cos(ry), math.sin(ry); return (o[0] + x * c + z * s, o[1] - x * s + z * c)

# ------------------------------------------------------------------ heights
CELL = 6.8                    # DUETT frame cell: two storeys of 3.4 m
NCELL = 5                     # the lobby cell and four office cells: 10 storeys (counted in the street views)
D_TOP = CELL * NCELL          # 34.0: top of the frame
D_PAR = D_TOP + 0.7           # parapet
REC = 0.3                     # glass behind the frame face
PIL_F, CU_F = 0.105, 0.10     # half widths of a pilaster and of a copper panel, as fractions of the bay

fk.define_roles({
    'frame': dict(col=0x76838e, col2=0x6d7a85, noise=2.0, rough=0.5, metal=0.1, density=0.25),         # DUETT pilasters and bands: slate grey sheet metal
    'groove': dict(col=0x2f363d, rough=0.6, density=0.1),
    'spand': dict(col=0x3a454f, rough=0.3, metal=0.15, density=0.2),                                  # the dark band at mid cell
    'copper': dict(col=0xb8704a, col2=0xa8623f, noise=1.5, rough=0.5, metal=0.1, density=0.25),
    'roof': dict(col=0x83868a, col2=0x777a7d, noise=4.0, rough=0.92, density=0.06),
    'steel': dict(col=0x6d7780, rough=0.4, metal=0.4, density=0.1),
    'panel': dict(col=0x3a434b, col2=0x343c44, noise=2.0, rough=0.45, metal=0.1, density=0.2),
    'wood': dict(col=0x8a5a35, col2=0x744826, noise=0.8, rough=0.6, emit=(0xffb870, 0.12), density=0.3),
    'sign': dict(col=0x39434d, rough=0.4, density=0.4),
    'pave': dict(col=0xa39e96, col2=0x98938a, noise=1.2, rough=0.85, density=0.08),
    'plinth': dict(col=0x8a8780, rough=0.9, density=0.05),
    'alu': dict(col=0xc4c8cb, rough=0.4, metal=0.5, density=0.25),
    'screen': dict(col=0x66727c, col2=0x5c6771, noise=3.0, rough=0.55, metal=0.1, density=0.15),        # the plant storey behind its grey screen
    'plant': dict(col=0x9fa4a7, col2=0x959a9d, noise=2.0, rough=0.6, metal=0.3, density=0.15),
    'dark': dict(col=0x23272c, rough=0.5, metal=0.3, density=0.15),
    'lobby': dict(col=0x56676f, col2=0x3d4b52, noise=1.8, rough=0.06, metal=0.3, emit=(0xffd9a8, 0.55), density=0.3),           # lit lobby glass behind the doors
    'signw': dict(col=0xf3f3f0, rough=0.4, emit=(0xfff4e0, 2.0), density=0.8),                        # DUETT I. / II. letters
    'grass': dict(col=0x5f7d3c, col2=0x4f6b30, noise=1.5, rough=0.95, density=0.06),
    'water': dict(col=0x2f4d57, rough=0.05, metal=0.2, density=0.15),
    'skyl': dict(col=0x5c7f99, rough=0.1, metal=0.5, emit=(0xfff0d0, 0.35), density=0.15),
    'white': dict(col=0xf0eee9, col2=0xe9e6e0, noise=2.5, rough=0.65, density=0.3),                   # smooth white render (CSOB soffits, slabs)
    'win': dict(col=0x3d5566, rough=0.1, metal=0.5, emit=(0xffd49a, 0.32), density=0.35),           # CSOB windows, lit at night
    'wind': dict(col=0x34495a, rough=0.1, metal=0.5, emit=(0x0d1014, 1.0), density=0.35),           # CSOB windows, dark at night
    'rail': dict(col=0xd5d8d8, rough=0.35, metal=0.6, density=0.4),
    'stairg': dict(col=0xa9c9c6, col2=0x8fb2b2, noise=1.2, rough=0.08, metal=0.15, emit=(0xfff0d8, 0.02), density=0.3),          # the glass stair tower
    'sheet': dict(col=0x35506a, rough=0.1, metal=0.5, tile=dict(pu=1.0, pv=1.0)),                     # DUETT glass cells (painted)
    'tile': dict(col=0xe8e5de, rough=0.6, tile=dict(pu=3.0, pv=3.0)),                                 # CSOB white tiles 0.6 m
    'cglass': dict(col=0x3f6070, rough=0.08, metal=0.8, tile=dict(pu=1.6 * 6, pv=3.4 * 2, bay=1.6)),  # CSOB atrium curtain wall
})
fb = FB('duettcsob')

# ------------------------------------------------------------------ the DUETT sheet: cell strips stacked from the bottom, 8 bays wide (a cell = one bay x two storeys)
PX = 2048; BAYS = 8; PPM = 72; GUT = 8
STRIPS = {'cell0': CELL, 'cell1': CELL, 'cell2': CELL, 'lobby': CELL}
V0 = {}; _r = 0
for k_, h_ in STRIPS.items(): V0[k_] = _r + GUT; _r += round(h_ * PPM) + 2 * GUT
assert _r <= PX, _r
def suv(strip, bay, h): return (bay / BAYS, (V0[strip] + h * PPM) / PX)
BAND = 0.42                                                 # half height of the frame band at a cell border
SPAN = (CELL / 2 - 0.55, CELL / 2 + 0.4)                    # the dark spandrel between the two storeys of a cell
LOBBY_T = (3.3, 4.2)                                        # the sign band of the lobby cell
_rng = np.random.default_rng(23)
COP = {k: _rng.permutation([0.36, 0.36, 0.36, 0.5, 0.64, 0.64, 0.64, 0.62]) for k in STRIPS}   # middle of the copper panel in each bay: a narrow pane on one side, a wide one on the other

def paint_sheet(folder, seed=7):
    """Glass as it looks from the street: a bright sky with clouds mirrored in it, broken pane by pane; blinds, the copper panels, spandrels and the frame."""
    rng = np.random.default_rng(seed)
    C = np.zeros((PX, PX, 3)); R = np.full((PX, PX), 0.4); M = np.zeros((PX, PX)); E = np.zeros((PX, PX, 3)); H = np.zeros((PX, PX)); TX_ = np.zeros((PX, PX)); TY = np.zeros((PX, PX))
    noise = fk._pernoise(PX, 24, 9, 4); clouds = fk._pernoise(PX, 5, 31, 5); clouds = np.clip((clouds - np.percentile(clouds, 45)) / (np.percentile(clouds, 95) - np.percentile(clouds, 45)), 0, 1)
    warm = rgb(0xffd49a); cool = rgb(0xe4eeff)
    def line(d, w): return np.clip(1.5 - d / w, 0, 1)
    for name in STRIPS:
        h = STRIPS[name]; n = round(h * PPM) + 2 * GUT; r0 = V0[name] - GUT; sl = slice(r0, r0 + n)
        y = np.clip((np.arange(n) - GUT + 0.5) / PPM, 0.001, h - 0.001); b = (np.arange(PX) + 0.5) / PX * BAYS
        B, Y = np.meshgrid(b, y); I = np.floor(B).astype(int) % BAYS; X = B - np.floor(B); lobby = name == 'lobby'; mid = LOBBY_T if lobby else SPAN
        cx = COP[name][I]; dcu = np.abs(X - cx); edge = np.minimum(X, 1 - X)
        row = (Y > mid[0]).astype(int); lo = np.where(row == 0, 0.0 if lobby else BAND, mid[1]); hi = np.where(row == 0, mid[0], h - BAND)
        pane = (I * 2 + row) * 2 + (X > cx); npane = BAYS * 4; pv = np.clip((Y - lo) / (hi - lo), 0, 1)
        tint = 1 + rng.normal(0, 0.09, npane); sh = rng.integers(0, PX, npane); kind = rng.random(npane)
        cl = clouds[sl][np.arange(n)[:, None], (np.arange(PX)[None] + sh[pane] // 6) % PX]                       # the clouds jump a little from pane to pane
        cl = cl * np.where(kind[pane] < 0.25, 0.25, 1.0)
        glass = rgb(0x7fabd4)[None, None] * (1 - cl[..., None]) + rgb(0xeaf2f8)[None, None] * cl[..., None]
        glass = glass * (0.8 + 0.25 * pv)[..., None] * tint[pane][..., None]
        glass = np.where((kind[pane] > 0.88)[..., None], glass * 0.62, glass)                                          # a few panes one sees into
        if lobby: glass = np.where((row == 0)[..., None], glass * 0.42, glass * 0.8)
        bl = (kind[pane] > 0.25) & (kind[pane] < 0.42) & (pv > 0.35) & ~((row == 0) & lobby); glass = np.where(bl[..., None], glass * 0.45 + rgb(0xd9dcd8) * 0.42, glass)
        J = np.maximum(line(np.minimum(edge - PIL_F, dcu - CU_F).clip(0) * 3.6, 0.03), line(np.minimum(np.abs(Y - lo), np.abs(Y - hi)), 0.03))
        c = glass * (1 - 0.75 * J[..., None]) + rgb(0x2a3138) * 0.75 * J[..., None]
        isf = (edge < PIL_F) | (Y > h - BAND) | ((Y < BAND) & (not lobby)); iss = (Y >= mid[0]) & (Y <= mid[1]) & ~isf; isc = (dcu < CU_F) & ~isf; iss &= ~isc
        cj = isc & (np.abs((Y % 1.7) - 0.85) < 0.012)
        c = np.where(iss[..., None], rgb(0x3a454f) * (0.94 + 0.1 * noise[sl])[..., None], c)
        c = np.where(isc[..., None], rgb(0xb8704a) * (0.9 + 0.16 * noise[sl])[..., None] * np.where(cj, 0.6, 1)[..., None], c)
        c = np.where(isf[..., None], rgb(0x76838e) * (0.95 + 0.08 * noise[sl])[..., None], c)
        isg = ~(isf | iss | isc); lit = rng.random(npane) < (0.85 if lobby else 0.4); lv = 0.4 + 0.35 * rng.random(npane)
        em = np.where(isg & lit[pane], lv[pane] * (0.6 + 0.5 * (pv > 0.85)), 0.0) * (1 - J) * np.where(bl, 1.25, 1.0)
        ecol = np.where(bl[..., None], warm, 0.75 * warm + 0.25 * cool)
        C[sl] = c; R[sl] = np.where(isg, np.where(bl, 0.12, 0.04), np.where(isc, 0.5, 0.45)); M[sl] = np.where(isg, 0.3, 0.05); E[sl] = ecol * em[..., None]
        H[sl] = -J + 0.8 * (isf | isc) + 0.3 * iss; TX_[sl] = rng.normal(0, 1, npane)[pane] * isg; TY[sl] = rng.normal(0, 1, npane)[pane] * isg
    up = lambda a: a[::-1]
    N = fk._normal_from_height(up(H), 0.7); N[..., 0] += 0.006 * up(TX_); N[..., 1] += 0.006 * up(TY)
    orm = np.stack([np.ones_like(R), R, M], -1); P = {k: os.path.join(folder, f'sheet_{k}.png') for k in ('col', 'nrm', 'orm', 'emit')}
    _save(P['col'], np.clip(up(C), 0, 1)); _save(P['nrm'], N, colour=False); _save(P['orm'], up(orm), colour=False); _save(P['emit'], np.clip(up(E), 0, 1))
    return P

# ------------------------------------------------------------------ one facade: s along it (left to right seen from outside), d outward (as casino-hotel.py)
class Side:
    def __init__(self, o, n): self.o, self.n, self.t = o, n, (n[1], -n[0])
    def xz(self, s, d=0.0): return (self.o[0] + self.t[0] * s + self.n[0] * d, self.o[1] + self.t[1] * s + self.n[1] * d)
    def p(self, s, y, d=0.0): x, z = self.xz(s, d); return (x, y, z)
    def quad(self, s0, s1, y0, y1, d, role):
        if s1 - s0 < 1e-3 or y1 - y0 < 1e-3: return
        u = lambda s, y: fb.wall_uv(role, s, y)
        fb.face([self.p(s0, y0, d), self.p(s1, y0, d), self.p(s1, y1, d), self.p(s0, y1, d)], [u(s0, y0), u(s1, y0), u(s1, y1), u(s0, y1)], role, (self.n[0], 0, self.n[1]))
    def sheet(self, s0, s1, y0, y1, d, strip, b0, b1, h0=0.0, h1=None):
        if s1 - s0 < 1e-3 or y1 - y0 < 1e-3: return
        h1 = h0 + y1 - y0 if h1 is None else h1
        fb.face([self.p(s0, y0, d), self.p(s1, y0, d), self.p(s1, y1, d), self.p(s0, y1, d)], [suv(strip, b0, h0), suv(strip, b1, h0), suv(strip, b1, h1), suv(strip, b0, h1)],
                'sheet', (self.n[0], 0, self.n[1]))
    def ledge(self, s0, s1, d0, d1, y, up, role, e0=0.0, e1=0.0):
        fb.face([self.p(s0 + e0, y, d0), self.p(s1 - e1, y, d0), self.p(s1, y, d1), self.p(s0, y, d1)], [(s0 + e0, d0), (s1 - e1, d0), (s1, d1), (s0, d1)], role, (0, 1 if up else -1, 0))
    def cheek(self, s, d0, d1, y0, y1, right, role):
        k = 1 if right else -1
        fb.face([self.p(s, y0, d0), self.p(s, y0, d1), self.p(s, y1, d1), self.p(s, y1, d0)], [(d0, y0), (d1, y0), (d1, y1), (d0, y1)], role, (self.t[0] * k, 0, self.t[1] * k))
    def bar(self, s0, s1, y0, y1, d0, d1, role, top=True, bottom=True, back=False, ends=True):
        self.quad(s0, s1, y0, y1, d1, role)
        if ends: self.cheek(s0, d0, d1, y0, y1, False, role); self.cheek(s1, d0, d1, y0, y1, True, role)
        if top: self.ledge(s0, s1, d0, d1, y1, True, role)
        if bottom: self.ledge(s0, s1, d0, d1, y0, False, role)
        if back:
            fb.face([self.p(s0, y0, d0), self.p(s1, y0, d0), self.p(s1, y1, d0), self.p(s0, y1, d0)], [(s0, y0), (s1, y0), (s1, y1), (s0, y1)], role, (-self.n[0], 0, -self.n[1]))

def rect(x0, x1, z0, z1): return ccw([(x0, z0), (x1, z0), (x1, z1), (x0, z1)])
def flat(x0, x1, z0, z1, y, role, up=True): fb.cap(rect(x0, x1, z0, z1), y, role, up)
def sides(W, D):
    """The four faces of a block on x 0..W, z -D..0: street (front), right, back, left; with their lengths."""
    return [(Side((0, 0), (0, 1)), W), (Side((W, 0), (1, 0)), D), (Side((W, -D), (0, -1)), W), (Side((0, -D), (-1, 0)), D)]

_text = {}
def text_mesh(s):
    """Lettering from Blender's built-in font as triangles (centred along x, y up from the baseline, z = -0.08..0.08)."""
    if s not in _text:
        cu = bpy.data.curves.new('txt', 'FONT'); cu.body = s; cu.size = 1.0; cu.extrude = 0.08; cu.offset = 0.02; cu.resolution_u = 4; cu.align_x = 'CENTER'
        o = bpy.data.objects.new('txt', cu); bpy.context.scene.collection.objects.link(o)
        me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces[:])
        _text[s] = [([tuple(v.co) for v in f.verts], tuple(f.normal)) for f in bm.faces]; bm.free(); bpy.data.objects.remove(o); bpy.data.curves.remove(cu)
    return _text[s]
def letters(side, s, y, d, txt, height, role):
    k = height / 0.73
    for vs, nr in text_mesh(txt):
        pts = [side.p(s + v[0] * k, y + v[1] * k, d + (v[2] + 0.08) * k * 0.55) for v in vs]
        fb.face(pts, [(v[0] * k, v[1] * k) for v in vs], role, (side.t[0] * nr[0] + side.n[0] * nr[2], nr[1], side.t[1] * nr[0] + side.n[1] * nr[2]))

# ------------------------------------------------------------------ DUETT: a tower on x 0..W, z -D..0, the street face at z = 0
HALL_D = 2.8                                                # the entrance hall steps back this far, as high as the lobby cell

def duett_face(f, L, fi, nb, hall=None):
    """One face: glass cells behind the grid of pilasters and bands, the dark spandrel in each cell, copper panels (relief in LOD0, painted in all).
    hall: (s0, s1) of the open two-storey entrance corner on this face; nothing but the frame stands there in the lobby cell."""
    bw = L / nb; pil, cu = PIL_F * bw, CU_F * bw
    for k in range(NCELL):
        y0, y1 = k * CELL, (k + 1) * CELL - (BAND if k == NCELL - 1 else 0.0); strip = 'lobby' if k == 0 else f'cell{(k + fi) % 3}'; off = (3 * k + 5 * fi) % BAYS
        ya = y0 + BAND if k else 0.0; yb = (k + 1) * CELL - BAND; h = hall if k == 0 else None
        c0 = c1 = max(pil, REC); a, b = REC, L - REC
        if h: a, b = (h[1], b) if h[0] < 1 else (a, h[0])
        f.sheet(a, b, y0, y1, -REC, strip, off + a / bw, off + b / bw)
        if h: f.quad(max(h[0], REC), min(h[1], L - REC), yb, y1, -REC, 'frame')              # behind the band over the hall
        sy = LOBBY_T if k == 0 else (y0 + SPAN[0], y0 + SPAN[1]); f.bar(a + pil if h and h[0] < 1 else c0, b - pil if h and h[0] >= 1 else L - c0, sy[0], sy[1], -REC, -0.14, 'spand', ends=False)
        for j in range(1, nb):
            s = j * bw
            if h and h[0] + 0.05 < s < h[1] - 0.05: continue
            f.bar(s - pil, s + pil, ya, yb, -REC, 0.0, 'frame', top=False, bottom=False, back=bool(h) and (abs(s - h[0]) < 0.05 or abs(s - h[1]) < 0.05))
            with fb.detail(1): f.quad(s - 0.03, s + 0.03, ya, yb, 0.035, 'groove')          # the joint between its two halves
        for s0, s1, ins, right in ((0.0, c0, c0, True), (L - c1, L, L - c1, False)):
            f.quad(s0, s1, ya, yb, 0.0, 'frame'); f.cheek(ins, -REC, 0.0, ya, yb, right, 'frame')
            if h and ((right and h[0] < 1) or (not right and h[1] > L - 1)):                    # the free corner column of the hall: closed behind
                e0, e1 = (REC, c0) if right else (L - c1, L - REC)
                if e1 - e0 > 0.01: fb.face([f.p(e0, ya, -REC), f.p(e1, ya, -REC), f.p(e1, yb, -REC), f.p(e0, yb, -REC)], [(0, 0), (e1 - e0, 0), (e1 - e0, yb - ya), (0, yb - ya)], 'frame', (-f.n[0], 0, -f.n[1]))
        with fb.detail(1):
            for j in range(nb):
                c = (j + COP[strip][(off + j) % BAYS]) * bw
                if h and h[0] < c < h[1]: continue
                f.bar(c - cu, c + cu, ya, yb, -REC, -0.1, 'copper', top=False, bottom=False)
        if k < NCELL - 1:                                   # the frame band on the cell border (the top one is the parapet)
            yc = (k + 1) * CELL; f.quad(0, L, yc - BAND, yc + BAND, 0.0, 'frame')
            for y, up in ((yc + BAND, True), (yc - BAND, False)): f.ledge(0, L - REC, -REC, 0.0, y, up, 'frame')

def duett(W, D, name, nbs, end, roof_boxes):
    """nbs: bays on the street face and on the sides; end: 0 = the entrance corner at x 0, 1 = at x W (both look into the gap between the towers)."""
    bw, bd = W / nbs[0], D / nbs[1]; hw, hd = 2 * bw, 2 * bd
    F = sides(W, D); halls = {0: (0.0, hw) if end == 0 else (W - hw, W)}
    if end == 0: halls[3] = (D - hd, D)
    else: halls[1] = (0.0, hd)
    for fi, (f, L) in enumerate(F): duett_face(f, L, fi, nbs[fi % 2], halls.get(fi))
    # the hall: glass walls set back round the open corner, its soffit, the sign band hung between the columns
    x0, x1 = (REC, hw) if end == 0 else (W - hw, W - REC); yb = CELL - BAND; xi = hw if end == 0 else W - hw
    back = Side((x0, -REC - HALL_D), (0, 1)); LB = x1 - x0; back.quad(0, LB, 0.0, 2.6, 0.0, 'lobby'); back.quad(0, LB, 2.6, 2.75, 0.0, 'dark'); back.quad(0, LB, 2.75, yb, 0.0, 'lobby')
    fb.cap(rect(x0, x1, -REC - HALL_D, -REC), yb, 'dark', False)
    fb.face([(xi, 0, -REC - HALL_D), (xi, 0, -REC), (xi, yb, -REC), (xi, yb, -REC - HALL_D)], [(0, 0), (HALL_D, 0), (HALL_D, yb), (0, yb)], 'wood', (-1 if end == 0 else 1, 0, 0))
    # the side opening behind the corner: the hall wall closes it after HALL_D, dark panels fill the rest of its two bays
    sf = F[3][0] if end == 0 else F[1][0]; a, b = halls[3 if end == 0 else 1]
    sa, sb = (a, b - REC - HALL_D) if end == 0 else (a + REC + HALL_D, b)
    sf.quad(sa, sb, 0.0, yb, -REC, 'panel')
    f = F[0][0]; c0, c1 = halls[0]; s0, s1 = c0 + max(PIL_F * bw, REC) * (end == 0) + PIL_F * bw * (end == 1), c1 - PIL_F * bw * (end == 0) - max(PIL_F * bw, REC) * (end == 1)
    f.bar(s0, s1, LOBBY_T[0], LOBBY_T[1], -0.28, -0.04, 'spand', back=True)
    m = (s0 + s1) / 2; f.bar(m - 2.1, m + 2.1, LOBBY_T[0] - 0.08, LOBBY_T[1] + 0.12, -0.04, 0.1, 'sign', back=True); letters(f, m, LOBBY_T[0] + 0.2, 0.1, name, 0.62, 'signw')
    with fb.detail(1):                                      # door leaves and mullions on the hall glass
        n = 6
        for i in range(n + 1): s = 0.06 + (LB - 0.12) * i / n; back.bar(s - 0.05, s + 0.05, 0.0, yb, 0.0, 0.08, 'dark', top=False, bottom=False)
        for k in range(3): x = x0 + LB * (0.2 + 0.3 * k); fb.cap(rect(x - 0.15, x + 0.15, -1.8, -1.5), yb - 0.04, 'lobby', False)
    # parapet, roof, a set-back plant storey and units on it
    P = rect(0, W, -D, 0); I = offset(P, -0.5); yr = D_TOP - BAND
    fb.band(I, P, yr, D_PAR, 'frame'); fb.walls(I[::-1], yr, D_PAR, 'frame'); fb.cap(I, yr, 'roof')
    for x0, x1, z0, z1, h, role in roof_boxes: fb.box(x0, x1, yr, yr + h, z0, z1, role)
    # the thin steel frame that overhangs the roof edge
    A, O = offset(P, 0.75), offset(P, 0.35)
    for i in range(4):
        a, b = A[i], A[(i + 1) % 4]; fb.beam((a[0], D_PAR + 0.35, a[1]), (b[0], D_PAR + 0.35, b[1]), 0.13, 0.13, 'steel')
        with fb.detail(1): a, b = O[i], O[(i + 1) % 4]; fb.beam((a[0], D_PAR + 0.35, a[1]), (b[0], D_PAR + 0.35, b[1]), 0.06, 0.06, 'steel')
    with fb.detail(1):
        for i in range(4):
            a, b, c, d = I[i], I[(i + 1) % 4], A[i], A[(i + 1) % 4]; m = max(1, round(math.hypot(b[0] - a[0], b[1] - a[1]) / 2.0))
            for k in range(m + 1): t = k / m; fb.beam((a[0] + (b[0] - a[0]) * t, D_PAR - 0.02, a[1] + (b[1] - a[1]) * t), (c[0] + (d[0] - c[0]) * t, D_PAR + 0.35, c[1] + (d[1] - c[1]) * t), 0.06, 0.06, 'steel')

# ------------------------------------------------------------------ CSOB Leasing: x 0..CW along the street face from its left (NE) end, z -CD..0
C_PORTAL = 16.5; C_BLOCK = 13.8; C_GARDEN = 12.2; C_WING = 12.6; C_POD = 3.2; FRONT = -12.0     # FRONT: the main block's line behind the portal
PO = (10.5, 41.0); PW = 2.6                                 # the portal frame, its square pillars
BB = 13.8                                                   # underside of its beam

def windows(f, s0, s1, rows, pitch, w, rec, wall, glass, frame='white'):
    """Wall from s0 to s1 with rows of punched windows: rows [(y0, y1)] of the openings (the wall between them is solid), one opening of width w
    every `pitch` m, the glass `rec` m back with reveals. The wall runs from the first row's bottom to the last row's top only: the caller fills the rest."""
    n = max(1, round((s1 - s0) / pitch)); p = (s1 - s0) / n
    for i, (y0, y1) in enumerate(rows):
        if i: f.quad(s0, s1, rows[i - 1][1], y0, 0.0, wall)
        a = s0
        for k in range(n):
            c = s0 + (k + 0.5) * p; wa, wb = c - w / 2, c + w / 2
            g = glass if glass != 'win' or (k * 7 + i * 3 + int(s0 * 13 + f.o[0] * 5)) % 5 in (0, 2) else 'wind'     # about two windows in five lit
            f.quad(a, wa, y0, y1, 0.0, wall); f.quad(wa, wb, y0, y1, -rec, g)
            f.cheek(wa, -rec, 0.0, y0, y1, True, frame); f.cheek(wb, -rec, 0.0, y0, y1, False, frame)
            f.ledge(wa, wb, -rec, 0.0, y0, True, frame); f.ledge(wa, wb, -rec, 0.0, y1, False, frame); a = wb
        f.quad(a, s1, y0, y1, 0.0, wall)

def csob_block(CW, CD):
    """The main block behind the portal: punched windows on the back and the sides, a white frame round the roof garden."""
    rows = [(1.0, 2.6), (4.2, 5.8), (7.4, 9.0), (10.4, 11.9)]
    for f, s0, s1, L in ((Side((CW, -CD), (0, -1)), 0.0, CW, CW), (Side((0, -CD), (-1, 0)), 0.0, CD + FRONT, CD + FRONT), (Side((CW, FRONT), (1, 0)), 0.0, CD + FRONT, CD + FRONT)):
        f.quad(s0, s1, 0.0, rows[0][0], 0.0, 'tile'); windows(f, s0, s1, rows, 3.2, 1.8, 0.25, 'tile', 'win'); f.quad(s0, s1, rows[-1][1], C_BLOCK, 0.0, 'tile')
    # the street side of the block above the wings and the atrium (behind the louvres)
    f = Side((0, FRONT), (0, 1)); f.quad(0, 6.5, 8.6, C_BLOCK, 0.0, 'tile'); f.quad(6.5, PO[0], 12.0, C_BLOCK, 0.0, 'tile')
    f.quad(PO[0], PO[0] + PW, C_POD, C_BLOCK, 0.0, 'tile'); f.quad(PO[1] - PW, PO[1], C_POD, C_BLOCK, 0.0, 'tile')      # beside the atrium
    f.quad(43.4, CW, C_WING, C_BLOCK, 0.0, 'tile')
    # roof: a white frame 3 m wide round the garden (the satellite), green, a curved paved terrace round a skylight, the core, rows of small skylights
    P = rect(0, CW, -CD, FRONT); I = offset(P, -3.0)
    fb.band(I, P, C_BLOCK - 0.2, C_BLOCK, 'tile', front=False, bottom=False); fb.walls(I[::-1], C_GARDEN, C_BLOCK, 'white'); fb.cap(I, C_GARDEN, 'grass')
    xs = [3.0, CW - 3.0]; zs = [-CD + 3.0, FRONT - 3.0]
    zk = lambda z: -16.4 + (z + 13.0) * 0.85
    kid = [(9.5, -14.5), (17, -13.2), (24, -14.0), (30.5, -13.0), (36.5, -14.6), (38.2, -18.2), (35.5, -21.4), (30, -21.0), (27.5, -25.5), (27.0, -32.0), (21.0, -33.5),
           (17.0, -29.5), (16.5, -22.5), (11.0, -21.0), (8.0, -18.0)]
    K = ccw([(x, zk(z)) for x, z in kid]); fb.walls(K, C_GARDEN, C_GARDEN + 0.25, 'white'); fb.cap(K, C_GARDEN + 0.25, 'pave')
    fb.box(19.5, 27.0, C_GARDEN + 0.25, C_GARDEN + 0.95, -28.5, -19.5, 'skyl')
    fb.box(19.0, 31.0, C_GARDEN, 15.6, -40.5, -31.0, 'white')                      # the core with the lift room
    with fb.detail(1):
        for x0, z0, nx, nz in ((32.0, -24.5, 3, 4), (6.0, -26.5, 3, 4), (40.5, -17.5, 2, 4)):
            for i in range(nx):
                for j in range(nz): x, z = x0 + i * 2.2, z0 - j * 2.6; fb.box(x, x + 1.1, C_GARDEN, C_GARDEN + 0.55, z - 1.5, z, 'skyl')

def csob_front(CW):
    """The portal: a flat thin edged frame on square pillars, open at the front and the sides; under its roof slanted louvres; behind it the bowed atrium on a
    podium; left the glass stair and the low wing, right a set-back link with a balcony and the loggia wing over its canopy."""
    a, b = PO; ia, ib = a + PW, b - PW; Z2 = -8.6
    for x0, x1 in ((a, ia), (ib, b)):
        fb.box(x0, x1, 0.0, BB, -PW, 0.0, 'tile')                                     # pillars
        fb.box(x0, x1, 0.0, C_POD, FRONT, -PW, 'tile')                                # the podium under the side openings
    # the roof frame: one ring, front beam, side beams and the deep back beam; louvres in its opening
    O_, I_ = rect(a, b, FRONT, 0.0), rect(ia, ib, Z2, -PW)
    fb.walls(O_, BB, C_PORTAL, 'tile'); fb.walls(I_[::-1], BB, C_PORTAL, 'white')
    for y, up, role in ((C_PORTAL, True, 'tile'), (BB, False, 'white')):
        for r in ((a, b, -PW, 0.0), (a, b, FRONT, Z2), (a, ia, Z2, -PW), (ib, b, Z2, -PW)): flat(*r, y, role, up)
    n = 13; h = 0.11
    for k in range(n):                                                                # slanted fins, front to back
        x = ia + (ib - ia) * (k + 0.5) / n; t = 0.32; y0, y1 = BB - 0.55, BB + 1.0
        q = lambda dx, y: x + dx + (t if y > BB else -t)
        V = [(q(-h, y0), y0), (q(h, y0), y0), (q(h, y1), y1), (q(-h, y1), y1)]
        zf, zb = -PW, Z2
        for m, nr in ((0, (0, -1, 0)), (1, (1, -0.4, 0)), (2, (0, 1, 0)), (3, (-1, 0.4, 0))):
            (x0, ya), (x1, yb) = V[m], V[(m + 1) % 4]; w = math.hypot(x1 - x0, yb - ya)
            fb.face([(x0, ya, zf), (x1, yb, zf), (x1, yb, zb), (x0, ya, zb)], [(0, 0), (w, 0), (w, 6), (0, 6)], 'white', nr)
        for z, nz in ((zf, 1), (zb, -1)): fb.face([(vx, vy, z) for vx, vy in V], V, 'white', (0, 0, nz))
    # podium: the stair up from the street, the terrace, a rail of glass; a dark car park mouth under it
    sx = ia + 6.5; m = 16; rise = C_POD / m; run = 0.34
    for i in range(m): fb.box(ia, sx, 0.0, (i + 1) * rise, -(i + 1) * run, -i * run, 'pave')
    fb.box(ia, sx, 0.0, C_POD, FRONT, -m * run, 'pave'); fb.box(sx, ib, 0.0, C_POD, FRONT, -0.6, 'tile'); fb.box(sx, ib, 2.1, C_POD, -0.6, -0.1, 'white', bottom=True)
    Side((sx, -0.6), (0, 1)).quad(4.0, ib - sx - 1.0, 0.0, 2.1, 0.04, 'dark')
    with fb.detail(1): fb.box(sx, ib, C_POD, C_POD + 0.95, -0.3, -0.24, 'stairg')
    # the atrium: glass bowed toward the street under a white lintel that carries the louvres
    N = 12; xm = (ia + ib) / 2; hw = (ib - ia) / 2; bow = lambda x: -12.0 + 3.2 * (1 - ((x - xm) / hw) ** 2)
    G_ = [(ia + (ib - ia) * i / N, bow(ia + (ib - ia) * i / N)) for i in range(N + 1)]
    fb.walls(G_[::-1], C_POD, 11.6, 'cglass', closed=False, ybase=C_POD); fb.walls(G_[::-1], 11.6, BB, 'white', closed=False)
    out = lambda d: [(x, z + d * (0 < i < N)) for i, (x, z) in enumerate(G_)]
    for y, w, d in ((C_POD, 0.25, 0.1), (6.6, 0.16, 0.12), (10.0, 0.16, 0.12), (11.6, 0.3, 0.16)): fb.band(G_[::-1], out(d)[::-1], y, y + w, 'steel', closed=False)
    with fb.detail(1):
        for i in range(1, 2 * N):
            x = ia + (ib - ia) * i / (2 * N); z = (G_[i // 2][1] + G_[(i + 1) // 2][1]) / 2; fb.beam((x, C_POD, z + 0.05), (x, 11.6, z + 0.05), 0.07, 0.1, 'steel')
    Side((xm - 3.2, 0.0), (0, 1)).bar(0.0, 6.4, C_POD, 6.2, -9.6, -8.0, 'white', back=True)          # the entrance porch in it
    Side((xm - 3.2, -8.0), (0, 1)).quad(0.7, 5.7, C_POD, 5.7, 0.04, 'win')
    # left wing: two storeys of ribbon windows running round the corner
    W1, WF = 6.5, -4.5; f = Side((0.0, WF), (0, 1)); g = Side((0.0, FRONT), (-1, 0))
    for side, L, front in ((f, W1, True), (g, WF - FRONT, False)):
        for y0, y1, r in ((0.3, 3.0, 0.6), (4.4, 6.8, 0.3)):
            ga, gb, la, lb = (r, L, 0.0, L) if front else (0.0, L - r, 0.0, L - r)
            side.quad(ga, gb, y0, y1, -r, 'cglass'); side.ledge(la, lb, -r, 0.0, y0, True, 'white'); side.ledge(la, lb, -r, 0.0, y1, False, 'white')
            if front: side.cheek(L, -r, 0.0, y0, y1, False, 'white')
            else: side.cheek(0.0, -r, 0.0, y0, y1, True, 'white')
        side.quad(0, L, 0.0, 0.3, 0.0, 'tile'); side.quad(0, L, 3.0, 4.4, 0.0, 'tile'); side.quad(0, L, 6.8, 8.6, 0.0, 'tile')
    Side((W1, WF), (1, 0)).quad(0, WF + 8.5, 0.0, 8.6, 0.0, 'tile'); flat(0.0, W1, FRONT, WF, 8.6, 'roof')
    # the glass stair: a framed glass tower, white flights zigzag up in it, a sloped glass flight comes down from it toward the street corner
    fb.box(W1, a, 0.0, 12.0, FRONT, -8.5, 'tile'); x0, x1, z0, z1, top = W1 + 0.3, a - 0.3, -8.5, -1.2, 11.4
    fb.box(x0, x1, 0.0, top, z0, z1, 'stairg'); W = x1 - x0; fr = Side((x0, z1), (0, 1)); sl = Side((x0, z0), (-1, 0)); D = z1 - z0
    for sd, L in ((fr, W), (sl, D)):
        k = 0; y = 0.2
        while y + 3.3 < top:                                                          # stair flights behind the glass, drawn on it
            p, q_ = (0.35, L - 0.35) if k % 2 == 0 else (L - 0.35, 0.35); yy = (y, y + 2.75)
            fb.face([sd.p(p, yy[0], 0.04), sd.p(q_, yy[1], 0.04), sd.p(q_, yy[1] + 0.5, 0.04), sd.p(p, yy[0] + 0.5, 0.04)], [(0, 0), (L, 0), (L, 0.5), (0, 0.5)], 'white', (sd.n[0], 0, sd.n[1]))
            y += 2.75; k += 1
        with fb.detail(1):
            m = round(L / 1.2)
            for i in range(m + 1): c = 0.05 + (L - 0.1) * i / m; sd.bar(c - 0.05, c + 0.05, 0.0, top, 0.0, 0.1, 'steel', bottom=False)
            for y in (2.8, 5.6, 8.4, top - 0.1): sd.bar(0, L, y, y + 0.1, 0.0, 0.08, 'steel')
    fz0, fz1 = -3.4, -1.3; T = [(x0, 2.6), (x0, 5.6), (0.6, 2.7), (0.6, 0.0), (1.4, 0.0)]     # the sloped flight in front of the low wing
    for z, nz in ((fz1, 1), (fz0, -1)): fb.face([(x, y, z) for x, y in T], T, 'stairg', (0, 0, nz))
    fb.face([(x0, 5.6, fz0), (x0, 5.6, fz1), (0.6, 2.7, fz1), (0.6, 2.7, fz0)], [(0, 0), (2.1, 0), (2.1, 6.9), (0, 6.9)], 'stairg', (-0.4, 0.9, 0))
    fb.face([(0.6, 0.0, fz0), (0.6, 0.0, fz1), (0.6, 2.7, fz1), (0.6, 2.7, fz0)], [(0, 0), (2.1, 0), (2.1, 2.7), (0, 2.7)], 'stairg', (-1, 0, 0))
    fb.face([(x0, 2.6, fz0), (x0, 2.6, fz1), (1.4, 0.0, fz1), (1.4, 0.0, fz0)], [(0, 0), (2.1, 0), (2.1, 6), (0, 6)], 'white', (0.4, -0.9, 0))
    for p, q_ in (((0.6, 2.7), (x0, 5.6)), ((1.4, 0.05), (x0, 2.6))): fb.beam((p[0], p[1], fz1 + 0.05), (q_[0], q_[1], fz1 + 0.05), 0.16, 0.1, 'steel')
    # right: the link set back behind the pillar, with a white balcony across the side opening
    LK = 43.4; LF = -7.0; f = Side((b, LF), (0, 1)); L = LK - b
    f.quad(0, L, 0.0, 4.4, 0.0, 'tile'); windows(f, 0.0, L, [(4.4, 5.9), (7.6, 9.1), (10.6, 12.2)], 2.4, 1.2, 0.25, 'tile', 'win'); f.quad(0, L, 12.2, C_BLOCK, 0.0, 'tile')
    flat(b, LK, FRONT, LF, C_BLOCK, 'roof'); Side((b, FRONT), (-1, 0)).quad(0, LF - FRONT, C_POD, C_BLOCK, 0.0, 'tile'); Side((LK, LF), (1, 0)).quad(0, LF - FRONT, C_WING, C_BLOCK, 0.0, 'tile')
    fb.box(ib, b, 8.0, 9.3, LF, -PW, 'tile', bottom=True)
    # the loggia wing: three open loggias on top, low openings under them, a canopy storey with a glass front, a terrace slab over the car park
    RF = -2.2; f = Side((LK, RF), (0, 1)); L = CW - LK; m = 3; pit = L / m
    f.quad(0, L, 0.0, 7.2, 0.0, 'tile'); windows(f, 0.0, L, [(7.2, 8.4)], pit, 1.8, 0.4, 'tile', 'win'); f.quad(0, L, 8.4, 9.2, 0.0, 'tile')
    windows(f, 0.0, L, [(9.2, 11.7)], pit, 1.85, 1.6, 'tile', 'wind'); f.quad(0, L, 11.7, C_WING, 0.0, 'tile')
    with fb.detail(1):
        for k in range(m):
            c = (k + 0.5) * pit
            for y in (9.6, 9.95, 10.25): f.bar(c - 0.92, c + 0.92, y, y + 0.05, -0.2, -0.15, 'steel', back=True)
    Side((LK, FRONT), (-1, 0)).quad(FRONT * 0 + LF - FRONT, RF - FRONT, 0.0, C_WING, 0.0, 'tile')
    g = Side((CW, RF), (1, 0)); g.quad(0, RF - FRONT, 0.0, 4.4, 0.0, 'tile'); windows(g, 0.0, RF - FRONT, [(4.4, 5.9), (7.2, 8.4), (9.6, 11.4)], 3.2, 1.6, 0.25, 'tile', 'win'); g.quad(0, RF - FRONT, 11.4, C_WING, 0.0, 'tile')
    flat(LK, CW, FRONT, RF, C_WING, 'roof')
    k0 = b + 0.3; h = Side((k0, -0.5), (0, 1)); L = CW - 0.1 - k0
    fb.box(k0, CW - 0.1, 0.0, 2.5, LF, -1.4, 'tile'); fb.box(k0, CW - 0.1, 2.5, 3.2, LF, -0.1, 'white', bottom=True)
    Side((k0, -1.4), (0, 1)).quad(1.0, L - 1.0, 0.0, 2.2, 0.04, 'dark')
    fb.box(k0 + 0.6, CW - 0.4, 3.2, 5.1, LF, -1.4, 'cglass'); fb.box(k0 + 0.4, CW - 0.2, 5.1, 6.7, LF, -0.9, 'tile', bottom=True)

# ================================================================== build
F1 = frame_of(DUETT1[3], DUETT1[0], DUETT1[1]); F2 = frame_of(DUETT2[3], DUETT2[0], DUETT2[1]); FC = frame_of(CSOB[3], CSOB[0], CSOB[1])
def at(F): return fb.at(F[0][0] - ORIGIN[0], 0.0, F[0][1] - ORIGIN[1], F[1])
with at(F1):
    duett(F1[2], F1[3], 'DUETT I.', (8, 6), 0, [(7.0, 25.0, -14.5, -5.5, 2.9, 'screen'), (2.2, 5.6, -14.0, -9.0, 1.5, 'plant'), (27.0, 30.0, -9.0, -5.0, 1.5, 'plant'), (26.8, 30.2, -15.5, -11.5, 1.1, 'plant')])
with at(F2):
    duett(F2[2], F2[3], 'DUETT II.', (4, 9), 1, [(4.0, 12.4, -23.0, -8.0, 2.9, 'screen'), (3.0, 8.0, -28.0, -25.0, 1.5, 'plant'), (9.5, 13.5, -5.8, -3.0, 1.2, 'plant')])
with at(FC):
    csob_block(FC[2], FC[3]); csob_front(FC[2])
# the garage roof round the towers is ground level: the game draws its paving, lawns and car park (a slab here would fight with them)

def G(F, x, y, z): c = city(F[0], F[1], x, z); return (c[0] - ORIGIN[0], y, c[1] - ORIGIN[1])
def C(x, y, z): return (x - ORIGIN[0], y, z - ORIGIN[1])
W1_, D1_ = F1[2], F1[3]; CW_, CD_ = FC[2], FC[3]
VIEWS = {
    'duett-street': (G(F1, -6, 1.7, 58), G(F1, -6, 17, -8), 17),      # like ref 29: from the street between the towers
    'duett-jantar': (C(612, 1.7, 338), C(560, 19, 396), 24),                   # like ref 28: from the Jantarova junction
    'csob-street': (G(FC, 17, 1.2, 40), G(FC, 25, 9.0, -4), 19),               # like ref 31: across the street, by the Aupark car park ramp
    'csob-left': (G(FC, -36, 1.5, 46), G(FC, 14, 8, -6), 22),                  # like ref 30
    'game': (C(330, 26, 575), C(470, 14, 425), 34),                            # from the Juzna plot
    'aupark': (C(445, 30, 330), C(485, 12, 430), 26),                          # over the street from the Aupark side
    'above': (C(470, 150, 520), C(480, 0, 425), 30),                           # like the satellite
}
only = opt('--views', None)
if only: VIEWS = {k: v for k, v in VIEWS.items() if k in only.split(',')}
tiles = {}
if FULL:
    tiles['sheet'] = dict(paths=paint_sheet(WORK), ao=True, density=0.22)
    tiles['tile'] = dict(paths=fk.panel_texture(WORK, 'tile', 1024, 3.0, 0.6, 0.6, 0xf4f3ef, 0xefede8, joint=0xb9b5ab, joint_m=0.010, seed=11, rough=0.45, var=0.008), ao=True, density=0.2)
    tiles['cglass'] = dict(paths=fk.curtain_texture(WORK, 'cglass', 1024, 6, 2, 1.6, 3.4, 0x6793a8, 0xb0cedb, 0x36424a, mid=1.1, seed=5, lit=0.5, metal=0.3, rough=(0.03, 0.07)), ao=True, density=0.2)
objs = fk.assemble('duettcsob', fb, os.path.join(OUT, 'duettcsob.glb'), argv, size=2048, tiles=tiles, views=VIEWS, planar=(0.2, 0.2), shell={})

# ------------------------------------------------------------------ night previews: the emission of the materials under a dark sky
if FULL and opt('--previews', None):
    sc = bpy.context.scene; bg = sc.world.node_tree.nodes['Background']
    for l in list(bg.inputs['Color'].links): sc.world.node_tree.links.remove(l)
    bg.inputs['Color'].default_value = (0.010, 0.016, 0.035, 1); bpy.data.objects['sun'].data.energy = 0.06
    for m in bpy.data.materials:
        if m.name.startswith('duettcsob') and 'Principled BSDF' in m.node_tree.nodes: m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 1.0
    for i, o in enumerate(objs): o.hide_render = i > 0
    for v in VIEWS: render_view(os.path.join(opt('--previews', None), f'duettcsob-{v}-night.png'), *VIEWS[v])

# ------------------------------------------------------------------ plan data for js/core/landmark-sites.ts (city frame)
def ring(P): return ', '.join(f'{x:.1f}, {z:.1f}' for x, z in P)
def hull(F, inset=0.6): return [city(F[0], F[1], x, z) for x, z in offset(rect(0, F[2], -F[3], 0), -inset)]
log('ORIGIN', ORIGIN)
log('hull duett-1 (OSM 796273681, inset 0.6)', ring(hull(F1))); log('hull duett-2 (OSM 698024849, inset 0.6)', ring(hull(F2)))
log('hull csob-leasing (OSM 50000824, inset 0.6)', ring(hull(FC)))

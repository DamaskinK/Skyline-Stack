"""DUETT I, DUETT II and the CSOB Leasing building on Namestie osloboditelov, across the street from Aupark (S0020 01), one Draco GLB with three LODs:

    Blender -b --factory-startup -P scripts/blender/duett-csob.py -- <out_dir> [--stage geom] [--previews <dir>] [--lods] [--views a,b]

writes <out_dir>/duettcsob.glb. Footprints (OpenStreetMap, data (c) OpenStreetMap contributors, ODbL): way 796273681 (Duett I., 11 levels) and way 698024849
(Duett II., 11 levels), both on the garage way 580124594 (layer -1: its roof is the plaza round the towers), and way 50000824 (Namestie osloboditelov 5,
commercial, 4 levels: the white CSOB Leasing building). Origin ORIGIN in the city frame of js/landmarks (x east, z south, metres from the Kosice site
48.72100 N, 21.25755 E), no rotation; y = 0 is the ground there. Each building is designed in its own frame turned with FB.at.
References (looked at, not stored; list in the ticket's Comments): the developer's satellite view and street views (work/tasks/S0020-juzna-offices/ref):
  DUETT: two dark grey towers; a frame grid of grey pilasters every 2.75 m and grey bands every two storeys (a cell of 5.9 m); in each cell a dark spandrel
      band at mid height (the floor between the two storeys) and one copper strip that splits the cell into two windows, its place shifting from cell to cell;
      the lowest cell is the lobby with the name over the door; a flat roof behind a parapet with a light steel rail;
  CSOB Leasing: white square tiles; a huge portal frame toward the street (a thin pylon on the left, a wide one on the right, a deep beam on top) with
      deep louvres across its top, a glazed atrium set back under it, an external glass stair beside it, a lower wing on each side (ribbon windows on the left,
      loggias on top and a canopy on the right); on the roof a white frame round a green roof garden with a curved paved terrace, a skylight and a core.
Estimated (no source): heights (DUETT 35.4 m = a 5.9 m lobby cell and five cells of two 2.95 m storeys; CSOB 16.5 m portal, 13 m blocks), the back faces.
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
CELL = 5.9                    # DUETT frame cell: two storeys
NCELL = 6
D_TOP = CELL * NCELL          # 35.4: top of the frame
D_PAR = D_TOP + 0.9           # parapet
D_ROOF = D_TOP - 0.2
BAY = 2.75
REC = 0.3                     # glass behind the frame face

fk.define_roles({
    'frame': dict(col=0x3d4249, col2=0x373b41, noise=2.0, rough=0.5, metal=0.45, density=0.25),        # DUETT pilasters and bands, grey metal
    'spand': dict(col=0x1f2328, rough=0.35, metal=0.4, density=0.2),                                  # the dark band at mid cell
    'copper': dict(col=0xa9592c, col2=0x93491f, noise=1.5, rough=0.45, metal=0.55, density=0.25),
    'roof': dict(col=0x83868a, col2=0x777a7d, noise=4.0, rough=0.92, density=0.06),
    'pave': dict(col=0xa39e96, col2=0x98938a, noise=1.2, rough=0.85, density=0.08),
    'plinth': dict(col=0x8a8780, rough=0.9, density=0.05),
    'alu': dict(col=0xc4c8cb, rough=0.4, metal=0.5, density=0.25),
    'plant': dict(col=0x9fa4a7, col2=0x959a9d, noise=2.0, rough=0.6, metal=0.3, density=0.15),
    'dark': dict(col=0x23272c, rough=0.5, metal=0.3, density=0.15),
    'lobby': dict(col=0x2c3a42, rough=0.1, metal=0.4, emit=(0xffd9a8, 0.9), density=0.3),           # lit lobby glass behind the doors
    'signw': dict(col=0xf3f3f0, rough=0.4, emit=(0xfff4e0, 2.0), density=0.8),                        # DUETT I. / II. letters
    'grass': dict(col=0x5f7d3c, col2=0x4f6b30, noise=1.5, rough=0.95, density=0.06),
    'water': dict(col=0x2f4d57, rough=0.05, metal=0.2, density=0.15),
    'skyl': dict(col=0x5c7f99, rough=0.1, metal=0.5, emit=(0xfff0d0, 0.35), density=0.15),
    'white': dict(col=0xe6e3dc, col2=0xdcd8cf, noise=2.5, rough=0.65, density=0.3),                   # smooth white render (CSOB soffits, slabs)
    'win': dict(col=0x3d5566, rough=0.1, metal=0.5, emit=(0xffd49a, 0.6), density=0.35),            # CSOB windows, lit at night
    'wind': dict(col=0x34495a, rough=0.1, metal=0.5, emit=(0x0d1014, 1.0), density=0.35),           # CSOB windows, dark at night
    'rail': dict(col=0xd5d8d8, rough=0.35, metal=0.6, density=0.4),
    'stairg': dict(col=0x7fa3a6, rough=0.08, metal=0.3, emit=(0xe8f0ff, 0.3), density=0.3),          # the glass stair tower
    'sheet': dict(col=0x35506a, rough=0.1, metal=0.5, tile=dict(pu=1.0, pv=1.0)),                     # DUETT glass cells (painted)
    'tile': dict(col=0xe8e5de, rough=0.6, tile=dict(pu=3.0, pv=3.0)),                                 # CSOB white tiles 0.6 m
    'cglass': dict(col=0x3f6070, rough=0.08, metal=0.8, tile=dict(pu=1.6 * 6, pv=3.4 * 2, bay=1.6)),  # CSOB atrium curtain wall
})
fb = FB('duettcsob')

# ------------------------------------------------------------------ the DUETT sheet: cell strips stacked from the bottom, 8 bays wide (a cell = one bay x two storeys)
PX = 2048; BAYS = 8; PPM = 84; GUT = 8
STRIPS = {'cell0': CELL, 'cell1': CELL, 'cell2': CELL, 'lobby': CELL}
V0 = {}; _r = 0
for k_, h_ in STRIPS.items(): V0[k_] = _r + GUT; _r += round(h_ * PPM) + 2 * GUT
assert _r <= PX, _r
def suv(strip, bay, h): return (bay / BAYS, (V0[strip] + h * PPM) / PX)
SPAN = (CELL / 2 - 0.3, CELL / 2 + 0.25)                    # the dark band between the two storeys of a cell
BAND = 0.22                                                 # half height of the grey frame band at a cell border
PIL = 0.15                                                  # half width of a pilaster
CU = 0.15                                                   # half width of a copper strip
LOBBY_T = (3.0, 3.6)                                        # the sign band of the lobby cell
_rng = np.random.default_rng(20)
COP = {k: _rng.choice([0.3, 0.37, 0.63, 0.7], BAYS) for k in STRIPS}         # where the copper strip stands in each bay (fraction of the bay)

def paint_sheet(folder, seed=7):
    rng = np.random.default_rng(seed)
    C = np.zeros((PX, PX, 3)); R = np.full((PX, PX), 0.4); M = np.zeros((PX, PX)); E = np.zeros((PX, PX, 3)); H = np.zeros((PX, PX)); TX_ = np.zeros((PX, PX)); TY = np.zeros((PX, PX))
    noise = fk._pernoise(PX, 24, 9, 4)
    warm = rgb(0xffd49a); cool = rgb(0xe4eeff)
    def line(d, w): return np.clip(1.5 - d / w, 0, 1)
    for name in STRIPS:
        h = STRIPS[name]; n = round(h * PPM) + 2 * GUT; r0 = V0[name] - GUT; sl = slice(r0, r0 + n)
        y = np.clip((np.arange(n) - GUT + 0.5) / PPM, 0.001, h - 0.001); b = (np.arange(PX) + 0.5) / PX * BAYS
        B, Y = np.meshgrid(b, y); I = np.floor(B).astype(int) % BAYS; X = (B - np.floor(B)) * BAY
        lobby = name == 'lobby'
        cx = COP[name][I] * BAY; dcu = np.abs(X - cx)
        if lobby: rows = [(0.0, LOBBY_T[0]), (LOBBY_T[1], h - BAND)]
        else: rows = [(BAND, SPAN[0]), (SPAN[1], h - BAND)]
        row = np.where(Y < (LOBBY_T[0] if lobby else SPAN[0]), 0, 1); side = (X > cx).astype(int)
        pane = (I * 2 + row) * 2 + side; npane = BAYS * 4
        tint = 1 + rng.normal(0, 0.06, npane); sky = rng.random(npane); blind = rng.random(npane) < 0.18
        lo = np.where(row == 0, rows[0][0], rows[1][0]); hi = np.where(row == 0, rows[0][1], rows[1][1]); pv = np.clip((Y - lo) / (hi - lo), 0, 1)
        glass = rgb(0x3e5a72)[None, None] * (1 - 0.45 * sky[pane][..., None]) + rgb(0x86a7c0)[None, None] * (0.45 * sky[pane][..., None])
        glass = glass * (0.82 + 0.22 * pv)[..., None] * tint[pane][..., None]
        if lobby: glass = np.where((row == 0)[..., None], rgb(0x2a3a44) * (0.85 + 0.2 * pv)[..., None], glass)
        bl = blind[pane] & (pv > 0.45) & ~((row == 0) & lobby); glass = np.where(bl[..., None], glass * 0.5 + rgb(0xc9c4b8) * 0.42, glass)
        c = glass
        de = np.minimum(np.abs(Y - lo), np.abs(Y - hi)); dv = np.minimum(np.minimum(X, BAY - X) - PIL, dcu - CU)
        J = np.maximum(line(np.maximum(dv, 0), 0.02), line(de, 0.02)); c = c * (1 - J[..., None] * 0.7) + rgb(0x23272c) * (J[..., None] * 0.7)
        isf = (np.minimum(X, BAY - X) < PIL) | (Y < BAND) | (Y > h - BAND)
        iss = (Y >= (LOBBY_T[0] if lobby else SPAN[0])) & (Y <= (LOBBY_T[1] if lobby else SPAN[1]))
        isc = (dcu < CU) & ~isf
        c = np.where(iss[..., None], rgb(0x1f2328) * (0.92 + 0.12 * noise[sl])[..., None], c)
        c = np.where(isc[..., None], rgb(0xa9592c) * (0.9 + 0.14 * noise[sl])[..., None], c)
        c = np.where(isf[..., None], rgb(0x3d4249) * (0.95 + 0.08 * noise[sl])[..., None], c)
        isg = ~(isf | iss | isc)
        lit = rng.random(npane) < (0.8 if lobby else 0.38); lv = 0.45 + 0.35 * rng.random(npane)
        em = np.where(isg & lit[pane], lv[pane] * (0.6 + 0.5 * (pv > 0.82)), 0.0) * (1 - J) * np.where(bl, 1.3, 1.0)
        if lobby: em = np.where(row == 0, em * 1.6, em)
        ecol = np.where(bl[..., None], warm, 0.8 * warm + 0.2 * cool)
        C[sl] = c; R[sl] = np.where(isg, 0.06, np.where(isc, 0.4, 0.45)); M[sl] = np.where(isg, 0.75, np.where(isc, 0.6, 0.5)); E[sl] = ecol * em[..., None]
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
        fb.face([self.p(s0, y0, d), self.p(s1, y0, d), self.p(s1, y1, d), self.p(s0, y1, d)], [(s0, y0), (s1, y0), (s1, y1), (s0, y1)], role, (self.n[0], 0, self.n[1]))
    def sheet(self, s0, s1, y0, y1, d, strip, b0, b1, h0=0.0, h1=None):
        if s1 - s0 < 1e-3 or y1 - y0 < 1e-3: return
        h1 = h0 + y1 - y0 if h1 is None else h1
        fb.face([self.p(s0, y0, d), self.p(s1, y0, d), self.p(s1, y1, d), self.p(s0, y1, d)], [suv(strip, b0, h0), suv(strip, b1, h0), suv(strip, b1, h1), suv(strip, b0, h1)],
                'sheet', (self.n[0], 0, self.n[1]))
    def tiled(self, s0, s1, y0, y1, d, role):
        """Wall piece of a tiling role, UVs in the role's period (s from this side's start, y from the ground)."""
        if s1 - s0 < 1e-3 or y1 - y0 < 1e-3: return
        u = lambda s, y: fb.wall_uv(role, s, y)
        fb.face([self.p(s0, y0, d), self.p(s1, y0, d), self.p(s1, y1, d), self.p(s0, y1, d)], [u(s0, y0), u(s1, y0), u(s1, y1), u(s0, y1)], role, (self.n[0], 0, self.n[1]))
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
GRD = 0.06                                                  # the plaza on the garage roof
DOOR_H = 3.0; DOOR_D = 1.6                                  # the recessed entrance under the sign band

def duett_face(f, L, fi, door=None):
    """One face: glass cells behind a grid of pilasters and bands, the dark band in each cell, copper strips (LOD0), the lobby in the lowest cell.
    door: (first bay, bays) of the recessed entrance on this face."""
    nb = max(1, round(L / BAY)); bw = L / nb
    d0, d1 = (door[0] * bw, (door[0] + door[1]) * bw) if door else (None, None)
    for k in range(NCELL):
        y0, y1 = k * CELL, (k + 1) * CELL - (BAND if k == NCELL - 1 else 0.0)
        strip = 'lobby' if k == 0 else f'cell{(k + fi) % 3}'; off = (3 * k + 5 * fi) % BAYS
        if door and k == 0:                                 # the entrance: the glass steps back below the sign band, doors at the back
            f.sheet(REC, d0, y0, y1, -REC, strip, off + REC / bw, off + d0 / bw); f.sheet(d1, L - REC, y0, y1, -REC, strip, off + d1 / bw, off + (L - REC) / bw)
            f.sheet(d0, d1, DOOR_H, y1, -REC, strip, off + d0 / bw, off + d1 / bw, DOOR_H)
            f.quad(d0, d1, GRD, DOOR_H, -REC - DOOR_D, 'lobby'); f.ledge(d0, d1, -REC - DOOR_D, -REC, DOOR_H, False, 'dark')
            f.cheek(d0, -REC - DOOR_D, -REC, GRD, DOOR_H, True, 'frame'); f.cheek(d1, -REC - DOOR_D, -REC, GRD, DOOR_H, False, 'frame')
            f.ledge(d0, d1, -REC - DOOR_D, -REC, GRD, True, 'pave')
            with fb.detail(1):                              # door leaves: dark frames on the lit glass
                n = round((d1 - d0) / 1.2)
                for i in range(1, n): s = d0 + (d1 - d0) * i / n; f.bar(s - 0.04, s + 0.04, GRD, DOOR_H, -REC - DOOR_D, -REC - DOOR_D + 0.06, 'dark', top=False, bottom=False)
                f.bar(d0, d1, 2.35, 2.43, -REC - DOOR_D, -REC - DOOR_D + 0.06, 'dark', ends=False)
        else:
            f.sheet(REC, L - REC, y0, y1, -REC, strip, off + REC / bw, off + (L - REC) / bw)
        # the dark band between the storeys (in the lobby: the sign band)
        sy = LOBBY_T if k == 0 else (y0 + SPAN[0], y0 + SPAN[1])
        f.bar(REC, L - REC, sy[0], sy[1], -REC, -0.12, 'spand', ends=False)
        # pilasters between the bands, corner pilasters closing the corners
        ya = y0 + BAND if k else 0.0; yb = (k + 1) * CELL - BAND
        for j in range(1, nb):
            if door and k == 0 and d0 - 0.01 < j * bw < d1 + 0.01:     # a pilaster in the entrance: closed behind, where the glass steps back
                f.bar(j * bw - PIL, j * bw + PIL, ya, DOOR_H, -REC, 0.0, 'frame', top=False, bottom=False, back=True)
                f.bar(j * bw - PIL, j * bw + PIL, DOOR_H, yb, -REC, 0.0, 'frame', top=False, bottom=False)
            else: f.bar(j * bw - PIL, j * bw + PIL, ya, yb, -REC, 0.0, 'frame', top=False, bottom=False)
        f.quad(0, REC, ya, yb, 0.0, 'frame'); f.quad(L - REC, L, ya, yb, 0.0, 'frame')
        f.cheek(REC, -REC, 0.0, ya, yb, True, 'frame'); f.cheek(L - REC, -REC, 0.0, ya, yb, False, 'frame')
        with fb.detail(1):                                  # copper strips standing a little proud of the glass
            for j in range(nb):
                c = (j + COP[strip][(off + j) % BAYS]) * bw
                if door and k == 0 and d0 - 0.3 < c < d1 + 0.3: continue
                for a, b in (((ya if k else GRD), sy[0]), (sy[1], yb)):
                    f.bar(c - CU, c + CU, a, b, -REC, -REC + 0.07, 'copper', top=False, bottom=False)
        # the grey band on the cell border above (the top one is the parapet, built round the whole roof)
        if k < NCELL - 1:
            yc = (k + 1) * CELL; f.quad(0, L, yc - BAND, yc + BAND, 0.0, 'frame')
            f.ledge(REC, L - REC, -REC, 0.0, yc + BAND, True, 'frame', 0, 0); f.ledge(REC, L - REC, -REC, 0.0, yc - BAND, False, 'frame', 0, 0)
            f.ledge(0, REC, -REC, 0.0, yc + BAND, True, 'frame'); f.ledge(0, REC, -REC, 0.0, yc - BAND, False, 'frame')

def duett(W, D, name, door, roof_boxes):
    for fi, (f, L) in enumerate(sides(W, D)): duett_face(f, L, fi, door if fi == 0 else None)
    P = rect(0, W, -D, 0); I = offset(P, -0.5)
    fb.band(I, P, D_TOP - BAND, D_PAR, 'frame'); fb.walls(I[::-1], D_TOP - BAND, D_PAR, 'frame'); fb.cap(I, D_TOP - BAND, 'roof')
    f = sides(W, D)[0][0]; nb = round(W / BAY); bw = W / nb; s = (door[0] + door[1] / 2) * bw
    letters(f, s, LOBBY_T[0] + 0.12, -0.12, name, 0.42, 'signw')
    # roof: lift room and plant (the satellite: boxes and units all over both roofs), a light steel rail round the parapet
    yr = D_TOP - BAND
    for x0, x1, z0, z1, h, role in roof_boxes: fb.box(x0, x1, yr, yr + h, z0, z1, role)
    R = offset(P, -0.2)
    with fb.detail(2):
        for i in range(4):
            a, b = R[i], R[(i + 1) % 4]; fb.beam((a[0], D_PAR + 1.0, a[1]), (b[0], D_PAR + 1.0, b[1]), 0.06, 0.06, 'alu')
    with fb.detail(1):
        for i in range(4):
            a, b = R[i], R[(i + 1) % 4]; L = math.hypot(b[0] - a[0], b[1] - a[1]); m = max(1, round(L / 1.8))
            for k in range(m + 1):
                t = k / m; x, z = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t; fb.beam((x, D_PAR - 0.02, z), (x, D_PAR + 1.04, z), 0.05, 0.05, 'alu')

# ------------------------------------------------------------------ CSOB Leasing: x 0..CW along the street face from its left (NE) end, z -CD..0
C_PORTAL = 16.5; C_BLOCK = 13.8; C_GARDEN = 12.2; C_WING = 13.0; C_POD = 3.2; FRONT = -9.0      # main block's front line behind the portal
PYL_L = (10.5, 13.0); PYL_R = (35.0, 41.0)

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
        f.quad(s0, s1, 0.0, rows[0][0], 0.0, 'white'); windows(f, s0, s1, rows, 3.2, 1.8, 0.25, 'white', 'win'); f.quad(s0, s1, rows[-1][1], C_BLOCK, 0.0, 'white')
    # the street side of the block above the wings and the atrium (behind the louvres)
    f = Side((0, FRONT), (0, 1)); f.quad(0, 6.5, 8.6, C_BLOCK, 0.0, 'white'); f.quad(6.5, PYL_L[0], 12.0, C_BLOCK, 0.0, 'white')
    f.quad(PYL_R[1], CW, C_WING, C_BLOCK, 0.0, 'white')                          # between the pylons the atrium closes the block
    # roof: a white frame 3 m wide round the garden (the satellite), green, a curved paved terrace round a skylight, the core, rows of small skylights
    P = rect(0, CW, -CD, FRONT); I = offset(P, -3.0)
    fb.band(I, P, C_BLOCK - 0.2, C_BLOCK, 'tile', front=False, bottom=False); fb.walls(I[::-1], C_GARDEN, C_BLOCK, 'white'); fb.cap(I, C_GARDEN, 'grass')
    xs = [3.0, CW - 3.0]; zs = [-CD + 3.0, FRONT - 3.0]
    kid = [(9.5, -14.5), (17, -13.2), (24, -14.0), (30.5, -13.0), (36.5, -14.6), (38.2, -18.2), (35.5, -21.4), (30, -21.0), (27.5, -25.5), (27.0, -32.0), (21.0, -33.5),
           (17.0, -29.5), (16.5, -22.5), (11.0, -21.0), (8.0, -18.0)]
    K = ccw(kid); fb.walls(K, C_GARDEN, C_GARDEN + 0.25, 'white'); fb.cap(K, C_GARDEN + 0.25, 'pave')
    fb.box(19.5, 27.0, C_GARDEN + 0.25, C_GARDEN + 0.95, -28.5, -19.5, 'skyl')
    fb.box(19.0, 31.0, C_GARDEN, 15.6, -40.5, -31.0, 'white')                      # the core with the lift room
    with fb.detail(1):
        for x0, z0, nx, nz in ((32.0, -24.5, 3, 4), (6.0, -26.5, 3, 4), (39.5, -14.0, 2, 4)):
            for i in range(nx):
                for j in range(nz): x, z = x0 + i * 2.2, z0 - j * 2.6; fb.box(x, x + 1.1, C_GARDEN, C_GARDEN + 0.55, z - 1.5, z, 'skyl')

def csob_front(CW):
    """The portal (two pylons, the deep beam, louvres across its top), the podium with its stair, the bowed atrium glass, the stair tower and both wings."""
    fb.box(*PYL_L, 0.0, C_PORTAL, FRONT, 0.0, 'tile'); fb.box(*PYL_R, 0.0, C_PORTAL, FRONT, 0.0, 'tile')
    a, b = PYL_L[1], PYL_R[0]
    BB = 13.6                                                                         # underside of the front beam
    fb.box(a, b, BB, C_PORTAL, -2.2, 0.0, 'tile', bottom=True)                        # the front beam
    fb.box(a, b, C_BLOCK, C_PORTAL, FRONT, FRONT + 0.6, 'tile', bottom=True)          # the back beam on the block
    fb.box(a, b, 15.0, C_PORTAL, FRONT + 0.6, -6.8, 'tile', bottom=True)
    # louvres: deep white fins from the front beam back to the atrium, their lower edge falling toward the street (open to the sky above)
    prof = [(-2.2, 13.45), (-6.8, 11.9), (-6.8, C_PORTAL - 0.25), (-2.2, C_PORTAL - 0.25)]; pc = (sum(p[0] for p in prof) / 4, sum(p[1] for p in prof) / 4)
    for k in range(11):
        x = a + 1.0 + k * 2.0; h = 0.14
        for sx_, n in ((x + h, (1, 0, 0)), (x - h, (-1, 0, 0))): fb.face([(sx_, y, z) for z, y in prof], [(z, y) for z, y in prof], 'white', n)
        for i in range(4):
            (z0, y0), (z1, y1) = prof[i], prof[(i + 1) % 4]; nz, ny = (y1 - y0), -(z1 - z0); l = math.hypot(nz, ny)
            if nz * ((z0 + z1) / 2 - pc[0]) + ny * ((y0 + y1) / 2 - pc[1]) < 0: nz, ny = -nz, -ny          # away from the middle of the fin
            fb.face([(x - h, y0, z0), (x + h, y0, z0), (x + h, y1, z1), (x - h, y1, z1)], [(0, 0), (0.28, 0), (0.28, l), (0, l)], 'white', (0, ny / l, nz / l))
    # haunches under the beam inside both pylons
    for x0, x1, sgn in ((a, a + 2.4, 1), (b - 2.4, b, -1)):
        xs, xe = (x0, x1) if sgn > 0 else (x1, x0)
        for zf, n in ((0.0, (0, 0, 1)), (-2.2, (0, 0, -1))):
            fb.face([(xs, BB, zf), (xe, BB, zf), (xs, BB - 2.6, zf)], [(0, 0), (2.4, 0), (0, 2.6)], 'tile', n)
        fb.face([(xs, BB - 2.6, 0.0), (xe, BB, 0.0), (xe, BB, -2.2), (xs, BB - 2.6, -2.2)], [(0, 0), (3.5, 0), (3.5, 2.2), (0, 2.2)], 'tile', (sgn * 0.73, -0.68, 0))
    # podium: the stair up from the street on the left, the terrace in front of the atrium
    sx = a + 6.5; n = 16; rise = C_POD / n; run = 0.34
    for i in range(n):
        fb.box(a, sx, 0.0, (i + 1) * rise, -(i + 1) * run, -i * run, 'pave')
    fb.box(a, sx, 0.0, C_POD, FRONT, -n * run, 'pave')
    fb.box(sx, b, 0.0, C_POD, FRONT, 0.0, 'white')
    with fb.detail(1):                                                                # a dark car park mouth under the terrace and a glass rail on its edge
        Side((sx, 0.0), (0, 1)).quad(8.0, 15.0, 0.0, 2.3, 0.04, 'dark')
        fb.box(sx, b, C_POD, C_POD + 1.0, -0.35, -0.3, 'stairg')
    # the atrium: bowed glass from the terrace to the back beam
    G = [(a, -8.2), (a + 6.0, -7.4), (a + 11.0, -7.1), (a + 16.0, -7.4), (b, -8.2)]
    fb.walls(G[::-1], C_POD, 15.0, 'cglass', closed=False, ybase=C_POD)        # walls face right of their direction: run right to left
    with fb.detail(1):
        for i in range(len(G) - 1):
            p0, p1 = G[i], G[i + 1]; L = math.hypot(p1[0] - p0[0], p1[1] - p0[1]); m = round(L / 1.6)
            for k in range(1, m + (1 if i < len(G) - 2 else 0)):
                t = k / m; x, z = p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t; fb.beam((x, C_POD, z + 0.04), (x, 15.0, z + 0.04), 0.07, 0.08, 'frame')
    # left wing: two storeys, a ribbon window, set back 1.5 m
    W0, W1, WF = 0.0, 6.5, -1.5
    f = Side((W0, WF), (0, 1)); g = Side((W0, FRONT), (-1, 0))
    for side, L, front in ((f, W1 - W0, True), (g, WF - FRONT, False)):         # the windows run round the corner: the recesses meet at their inner corner
        for y0, y1, r in ((0.3, 3.0, 0.6), (4.4, 6.8, 0.3)):
            ga, gb, la, lb = (r, L, 0.0, L) if front else (0.0, L - r, 0.0, L - r)
            side.quad(ga, gb, y0, y1, -r, 'win'); side.ledge(la, lb, -r, 0.0, y0, True, 'white'); side.ledge(la, lb, -r, 0.0, y1, False, 'white')
            if front: side.cheek(L, -r, 0.0, y0, y1, False, 'white')
            else: side.cheek(0.0, -r, 0.0, y0, y1, True, 'white')
        side.quad(0, L, 0.0, 0.3, 0.0, 'white'); side.quad(0, L, 3.0, 4.4, 0.0, 'white'); side.quad(0, L, 6.8, 8.6, 0.0, 'white')
    Side((W1, WF), (1, 0)).quad(0, WF + 5.5, 0.0, 8.6, 0.0, 'white')            # its side toward the stair tower
    flat(W0, W1, FRONT, WF, 8.6, 'roof')
    # stair tower: a glass box with the flights showing through, and its white body behind it
    fb.box(W1, PYL_L[0], 0.0, 12.0, FRONT, -5.5, 'white')
    fb.box(W1 + 0.2, PYL_L[0] - 0.2, 0.0, 11.4, -5.5, -0.6, 'stairg')
    f = Side((W1 + 0.2, -0.6), (0, 1)); L = PYL_L[0] - W1 - 0.4
    for k in range(4):
        y0 = 0.4 + k * 2.8
        with fb.detail(1): f.bar(0.15, L - 0.15, y0 + 0.0, y0 + 0.12, 0.0, 0.05, 'white')
        fb.beam(f.p(0.3, y0 + 0.3, 0.06), f.p(L - 0.3, y0 + 2.6, 0.06), 0.18, 0.06, 'white')
    for s in (0.0, L - 0.1):
        with fb.detail(1): f.bar(s, s + 0.1, 0.0, 11.4, 0.0, 0.05, 'alu', bottom=False)
    # right wing: the shops under a canopy, two storeys of windows, loggias on top, a box standing out beside the pylon
    R0, R1 = PYL_R[1], CW; RF = -3.0
    f = Side((R0, RF), (0, 1)); L = R1 - R0
    f.quad(0, 0.5, 0.0, 3.0, 0.0, 'white'); f.quad(L - 0.5, L, 0.0, 3.0, 0.0, 'white'); f.quad(0.5, L - 0.5, 0.0, 3.0, -2.0, 'win')
    f.cheek(0.5, -2.0, 0.0, 0.0, 3.0, True, 'white'); f.cheek(L - 0.5, -2.0, 0.0, 0.0, 3.0, False, 'white'); f.ledge(0.5, L - 0.5, -2.0, 0.0, 3.0, False, 'white')
    f.quad(0, L, 3.0, 4.0, 0.0, 'white'); windows(f, 0.0, L, [(4.0, 5.6), (7.2, 8.8)], 3.2, 1.6, 0.25, 'white', 'win'); f.quad(0, L, 8.8, 9.9, 0.0, 'white')
    windows(f, 0.0, L, [(9.9, 12.1)], 3.4, 2.5, 1.4, 'white', 'win'); f.quad(0, L, 12.1, C_WING, 0.0, 'white')
    fb.box(R0 + 0.8, R1 - 0.2, 3.0, 3.45, RF, -0.4, 'white', bottom=True)            # the canopy
    fb.box(R0, R0 + 4.5, 5.8, 9.6, RF, -0.4, 'white', bottom=True)                  # the box beside the pylon
    Side((R0, -0.4), (0, 1)).quad(0.6, 3.9, 6.4, 9.0, 0.04, 'win')
    with fb.detail(1):
        for s in [(k + 0.5) * L / round(L / 3.4) for k in range(round(L / 3.4))]: f.bar(s - 1.25, s + 1.25, 10.85, 10.92, -0.35, -0.3, 'rail', back=True)
    g = Side((CW, RF), (1, 0)); g.quad(0, RF - FRONT, 0.0, C_WING, 0.0, 'white')
    flat(R0, R1, FRONT, RF, C_WING, 'roof')

# ================================================================== build
F1 = frame_of(DUETT1[3], DUETT1[0], DUETT1[1]); F2 = frame_of(DUETT2[3], DUETT2[0], DUETT2[1]); FC = frame_of(CSOB[3], CSOB[0], CSOB[1])
def at(F): return fb.at(F[0][0] - ORIGIN[0], 0.0, F[0][1] - ORIGIN[1], F[1])
with at(F1):
    duett(F1[2], F1[3], 'DUETT I.', (1, 2), [(12.0, 18.0, -12.0, -7.0, 3.2, 'plant'), (3.0, 9.0, -16.0, -11.0, 1.6, 'plant'), (21.0, 28.0, -15.0, -6.0, 1.8, 'plant'), (4.0, 8.0, -6.0, -3.0, 1.2, 'dark')])
with at(F2):
    duett(F2[2], F2[3], 'DUETT II.', (3, 2), [(5.0, 11.0, -18.0, -12.0, 3.2, 'plant'), (3.0, 13.0, -27.0, -21.0, 1.7, 'plant'), (4.0, 9.0, -8.0, -4.0, 1.4, 'dark')])
with at(FC):
    csob_block(FC[2], FC[3]); csob_front(FC[2])
PZ = ccw([(x - ORIGIN[0], z - ORIGIN[1]) for x, z in PODIUM]); fb.cap(PZ, GRD, 'pave'); fb.walls(PZ, -1.5, GRD, 'plinth')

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
    tiles['tile'] = dict(paths=fk.panel_texture(WORK, 'tile', 1024, 3.0, 0.6, 0.6, 0xedebe5, 0xe6e3dc, joint=0xc2bfb7, joint_m=0.006, seed=11, rough=0.55, var=0.01), ao=True, density=0.2)
    tiles['cglass'] = dict(paths=fk.curtain_texture(WORK, 'cglass', 1024, 6, 2, 1.6, 3.4, 0x456a7c, 0x6d93a3, 0x2f3a40, mid=1.1, seed=5, lit=0.55), ao=True, density=0.2)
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
log('hull csob-leasing (OSM 50000824, inset 0.6)', ring(hull(FC))); log('keep-clear duett-plaza (OSM 580124594)', ring(PODIUM))

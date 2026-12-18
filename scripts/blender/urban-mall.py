"""Urban shopping centre (OD Urban, Hlavna 111, S0008 09): a white box faced with a relief of small pyramids over a full glass ground floor, a Draco GLB with three LODs:

    Blender -b --factory-startup -P scripts/blender/urban-mall.py -- <out_dir> [--stage geom] [--previews <dir>] [--lods] [--views a,b]

writes <out_dir>/urban-mall.glb (asset id `urban-mall`: `urban` is St. Urban's tower). Footprint: OpenStreetMap way 25720725 ("OD Urban", building=retail,
5 levels, start_date 2021), data (c) OpenStreetMap contributors, ODbL. Origin ORIGIN in the city frame of js/landmarks (x east, z south, metres from the Kosice
site 48.72100 N, 21.25755 E), no rotation; y = 0 is the ground there. Designed in its own frame turned 22.2 degrees (FB.at): x along the long sides toward the
east-north-east, z toward the south.
References (looked at, not stored; list in the ticket's Comments), Wikimedia Commons "Category:Obchodny dom Urban" and "File:OD Urban.jpg":
  the box: white precast panels, each a low pyramid about 0.72 m square, 22 rows over a ground floor of glass; a thin dark edge on top; behind it a lower
      light attic, a railing and two masts of antennas at the Hlavna end;
  the long north side on the pedestrian street: a tall glass strip about a third of the way from the east end, dark fins in its upper half;
  the short west side on Hlavna: the main doors, the word "urban" near the north-west corner, a narrow glass strip at the south end beside the neighbour.
Estimated (no source): the south and east sides (against the neighbours: white render below, the relief as a flat normal map above), the attic set-back and
height, the strip positions to a panel.
Relief: real pyramids (4 triangles each) on the two street sides in LOD0; a flat face with a normal map of the same panels everywhere else and in LOD1/LOD2
(the flat faces are a detail level that LOD0 drops), so nothing small shimmers from the game camera. At night the relief glows softly from below (emission ramp).
Names: only the lowercase word "urban" in Blender's built-in font, dark by day and lit by night. No shop names or logos.
Two materials: the atlas and one tiling sheet (relief, plain relief for the pyramids, ground-floor glass, strip glass, stacked in v).
"""
import os, sys, math, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
import numpy as np
from mathutils import Vector
import facadekit as fk
from facadekit import FB, ccw, offset, rgb
from lib import cli, log, reset, render_view
from pipeline import _save

reset()
argv = cli(); OUT = argv[0] if argv else '/tmp'
def opt(k, d): return argv[argv.index(k) + 1] if k in argv else d
FULL = opt('--stage', 'full') == 'full'
WORK = os.path.join(tempfile.gettempdir(), 'urbanmall_tex'); os.makedirs(WORK, exist_ok=True)
PI = math.pi
NAME = 'urban-mall'

# ------------------------------------------------------------------ OpenStreetMap outline (city frame), way 25720725
OSM = [(-135.63, -497.93), (-132.98, -491.46), (-130.40, -485.18), (-128.95, -481.63), (-127.30, -477.59), (-124.55, -470.84), (-107.85, -477.61), (-83.90, -487.43),
       (-70.97, -492.70), (-56.37, -498.61), (-56.90, -500.11), (-63.25, -517.99), (-65.74, -524.85), (-78.36, -520.04), (-79.84, -519.47), (-81.31, -518.91),
       (-83.96, -517.88), (-84.93, -517.52), (-89.20, -515.87), (-92.03, -514.78), (-101.20, -511.25), (-110.76, -507.56), (-117.40, -505.00), (-119.45, -504.21),
       (-123.32, -502.72)]
ORIGIN = (-96.0, -498.0)
RY = math.radians(22.2)
CR, SR = math.cos(RY), math.sin(RY)
def to_city(x, z): return (ORIGIN[0] + x * CR + z * SR, ORIGIN[1] - x * SR + z * CR)
# corners in the local frame (the straight runs of the way; its in-between points lie within 3 cm of them)
NW, SW, SE, E2, NE = (-36.72, -14.91), (-36.70, 14.36), (36.92, 14.41), (37.00, 12.82), (38.16, -13.43)
FOOT = ccw([NW, SW, SE, E2, NE])

# ------------------------------------------------------------------ heights
GF = 4.4                     # top of the glass ground floor = underside of the box
PW = 0.72; ROWS = 22         # relief panels: 0.72 m, 22 rows
TOP = GF + ROWS * PW         # 20.24, top of the box
PH = 0.14                    # pyramid height
DOOR = 18.5                  # the main doors and the word on Hlavna, 18.5 m from the north-west corner (the photos)
PIER = 1.0                   # plain piers at the two outer corners of the glass ground floor
SET = 0.6                    # the glass ground floor stands back under the box
ATT_IN, ATT_H = 1.4, 2.7     # attic set back and height
fk.define_roles({
    'plaster': dict(col=0xe6e4de, col2=0xdcdad3, noise=3.0, rough=0.85, emit=(0xfff3e0, 0.04), density=0.25),
    'attic': dict(col=0xd5d3cc, col2=0xcac8c1, noise=3.0, rough=0.85, density=0.25),
    'roof': dict(col=0x8a8a87, col2=0x7e7e7b, noise=4.0, rough=0.92, density=0.12),
    'coping': dict(col=0x2b2c2e, rough=0.45, metal=0.4, density=0.3),
    'stone': dict(col=0x9d9a94, col2=0x928f89, noise=0.8, rough=0.7, density=0.3),
    'soffit': dict(col=0xdcdad4, rough=0.7, density=0.25),
    'lamp': dict(col=0xf4f1e8, rough=0.3, emit=(0xfff0cf, 3.0), density=0.6),
    'reveal': dict(col=0xe4e2dc, rough=0.6, emit=(0xfff3e0, 0.06), density=0.3),
    'mull': dict(col=0x2a2d31, rough=0.4, metal=0.5, density=0.08),
    'steel': dict(col=0x9aa0a4, rough=0.45, metal=0.6, density=0.2),
    'white': dict(col=0xe8e9e7, rough=0.5, density=0.3),
    'sign': dict(col=0x1d1e20, rough=0.4, emit=(0xfff8ec, 2.4), density=0.8),
    'door': dict(col=0x50656a, rough=0.1, metal=0.4, emit=(0xffd9a6, 1.0), density=0.6),
    'sheet': dict(col=0xeeece6, rough=0.6, tile=dict(pu=1.0, pv=1.0)),
})
fb = FB(NAME)

# ------------------------------------------------------------------ the sheet: strips stacked from the bottom, 16 bays wide in u
PX = 2048; BAYS = 16; GUT = 8
STRIPS = {'rel': (ROWS * PW, 56), 'flat': (ROWS * PW, 16), 'gf': (GF - 0.12, 88), 'vs': (3.2, 88)}    # height m, pixels per m
BAY = {'rel': PW, 'flat': PW, 'gf': 1.6, 'vs': 1.0}
V0 = {}; _r = 0
for k_, (h_, p_) in STRIPS.items(): V0[k_] = _r + GUT; _r += round(h_ * p_) + 2 * GUT
assert _r <= PX, _r
def suv(strip, bay, h): return (bay / BAYS, (V0[strip] + h * STRIPS[strip][1]) / PX)
def glow(Y): return 0.55 * np.exp(-Y / 4.5) + 0.05                                 # floodlight from below, on the relief at night

def paint_sheet(folder, seed=21):
    rng = np.random.default_rng(seed)
    C = np.zeros((PX, PX, 3)); R = np.full((PX, PX), 0.6); M = np.zeros((PX, PX)); E = np.zeros((PX, PX, 3)); H = np.zeros((PX, PX)); TX_ = np.zeros((PX, PX)); TY = np.zeros((PX, PX))
    NR = {}
    noise = fk._pernoise(PX, 24, 5, 4); fine = fk._pernoise(PX, 96, 6, 3)
    def strip(name):
        h, ppm = STRIPS[name]; bay_m = BAY[name]; n = round(h * ppm) + 2 * GUT; r0 = V0[name] - GUT
        y = (np.arange(n) - GUT + 0.5) / ppm
        y = y % h if name == 'vs' else np.clip(y, 0.001, h - 0.001)
        b = (np.arange(PX) + 0.5) / PX * BAYS
        B, Y = np.meshgrid(b, y); I = np.floor(B).astype(int); return slice(r0, r0 + n), B, Y, I, (B - I) * bay_m
    def line(d, w): return np.clip(1.5 - d / w, 0, 1)
    def mixc(c, col, a): return c * (1 - a[..., None]) + np.asarray(col)[None, None] * a[..., None]
    def put(sl, c, r, m, e=None, h=None, tx=None, ty=None):
        C[sl] = c; R[sl] = r; M[sl] = m
        if e is not None: E[sl] = e
        if h is not None: H[sl] = h
        if tx is not None: TX_[sl], TY[sl] = tx, ty
    warm = rgb(0xffd9a0); white = rgb(0xfff4e6)
    base = rgb(0xedebe5)
    # ---- the relief: one panel a bay, 22 rows; the normal of each facet of a symmetric pyramid (written after the height-based normals)
    sl, B, Y, I, X = strip('rel'); J_ = np.floor(Y / PW).astype(int); dy = (Y % PW) - PW / 2; dx = X - PW / 2
    tint = 1 + rng.normal(0, 0.02, (BAYS, ROWS)); hor = np.abs(dx) >= np.abs(dy); k = 2 * PH / PW
    nx = np.where(hor, np.sign(dx) * k, 0.0); ny = np.where(hor, 0.0, np.sign(dy) * k); nz = np.ones_like(nx); l = np.sqrt(nx * nx + ny * ny + nz * nz)
    joint = line(np.minimum(np.abs(dx) - PW / 2 + 0.0001, 0) * -1 + 0 * dx, 1) * 0                  # (placeholder, joints below)
    dj = np.minimum(PW / 2 - np.abs(dx), PW / 2 - np.abs(dy)); J = line(dj, 0.006)
    face = np.where(hor, 0.95, np.where(dy > 0, 1.0, 0.84))                                    # sky light: the top facet brightest, the bottom one darker
    c = base[None, None] * (tint[I % BAYS, J_ % ROWS] * face * (0.97 + 0.04 * noise[sl]) * (0.98 + 0.03 * fine[sl]))[..., None]
    c = mixc(c, rgb(0xa9a7a1), J * 0.7)
    NR['rel'] = (sl, np.stack([nx / l, ny / l, nz / l], -1) * (1 - J)[..., None] + np.array([0, 0, 1.0]) * J[..., None])
    put(sl, c, 0.62 + 0.2 * J, 0 * Y, (white[None, None] * glow(Y)[..., None]) * (1 - 0.5 * J)[..., None], 0 * Y)
    # ---- plain relief for the modelled pyramids: colour and night glow only (the geometry gives the facets)
    sl, B, Y, I, X = strip('flat'); c = base[None, None] * ((0.97 + 0.04 * noise[sl]) * (0.98 + 0.03 * fine[sl]))[..., None]
    put(sl, c, 0.62 + 0 * Y, 0 * Y, white[None, None] * glow(Y)[..., None], 0 * Y)
    # ---- ground floor: full glass, mullions every 1.6 m, a transom at 3.3 m, shops with warm light, doors here and there
    sl, B, Y, I, X = strip('gf'); hh = STRIPS['gf'][0]; tr = 3.2; isl = Y < tr; door = np.isin(I, (3, 9, 14)); tint = 1 + rng.normal(0, 0.06, BAYS)
    c = np.ones(Y.shape + (3,)) * rgb(0x3e5357) * (0.85 + 0.08 * Y)[..., None] * tint[I][..., None]
    shelf = isl & ~door & ((np.abs(Y - 1.0) < 0.03) | (np.abs(Y - 1.6) < 0.03) | (np.abs(Y - 2.2) < 0.03)) & (np.abs(X - 0.8) < 0.65); c = np.where(shelf[..., None], rgb(0xc4bdb0), c)
    goods = isl & ~door & (Y < 2.25) & (Y > 0.4) & (np.abs(X - 0.8) < 0.62) & ~shelf; c = np.where(goods[..., None], c * 0.75 + rgb(0x9a8d7c) * 0.22, c)
    up_ = ~isl; c = np.where(up_[..., None], rgb(0x2b3236) * (0.9 + 0.1 * np.sin(X * 2 * PI / 0.4))[..., None], c)
    dv = np.minimum(X, 1.6 - X); J = np.maximum(line(dv, 0.03), line(np.abs(Y - tr), 0.035)); c = mixc(c, rgb(0x2a2d31), J)
    fr = door & isl & ((dv < 0.07) | (np.abs(Y - 2.4) < 0.04)); c[fr] = rgb(0x8d9396)
    em = np.where(isl, (0.95 + 0.05 * Y) * (0.75 + 0.25 * rng.random(BAYS)[I]), 0.25) * (1 - J) * ~fr * np.where(goods, 0.7, 1.0)
    put(sl, c, np.where(fr, 0.35, 0.07 + 0.3 * J), np.where(fr, 0.4, 0.5 * (1 - J)), warm[None, None] * em[..., None], -J, rng.normal(0, 1, BAYS)[I] * ~fr, 0 * Y)
    # ---- the tall strips: blue grey glass, 1.0 m panes, a transom every 1.6 m, a stair landing seen through
    sl, B, Y, I, X = strip('vs'); rr = (Y > 1.6).astype(int); pane = rr * BAYS + I; tint = 1 + rng.normal(0, 0.05, 2 * BAYS)
    c = np.ones(Y.shape + (3,)) * rgb(0x52707f) * (0.9 + 0.14 * noise[sl])[..., None] * tint[pane][..., None]
    refl = 0.5 + 0.5 * np.sin((B * 0.9 + Y * 1.1) * 1.4); c = c + 0.06 * refl[..., None]
    land = np.abs(Y - 0.25) < 0.1; c = np.where(land[..., None], c * 0.55 + rgb(0xb7c3c6) * 0.38, c)
    dv = np.minimum(X, 1.0 - X); dh = np.minimum(np.abs(Y - 1.6), np.minimum(Y, 3.2 - Y)); J = np.maximum(line(dv, 0.025), line(dh, 0.025)); c = mixc(c, rgb(0x2c3034), J)
    em = (0.55 + 0.4 * land) * (1 - J)
    put(sl, c, 0.05 + 0.3 * J, 0.6 * (1 - J), (0.5 * warm + 0.5 * rgb(0xd8ecff))[None, None] * em[..., None], -J, rng.normal(0, 1, 2 * BAYS)[pane], rng.normal(0, 1, 2 * BAYS)[pane])
    up = lambda a: a[::-1]
    N = fk._normal_from_height(up(H), 0.7); N[..., 0] += 0.0055 * up(TX_); N[..., 1] += 0.0055 * up(TY)
    Nb = up(N)                                                                                   # back to painting order (row 0 at the bottom)
    for sl_, nr in NR.values(): Nb[sl_] = nr * 0.5 + 0.5
    N = up(Nb)
    orm = np.stack([np.ones_like(R), R, M], -1); P = {k: os.path.join(folder, f'sheet_{k}.png') for k in ('col', 'nrm', 'orm', 'emit')}
    _save(P['col'], np.clip(up(C), 0, 1)); _save(P['nrm'], N, colour=False); _save(P['orm'], up(orm), colour=False); _save(P['emit'], np.clip(up(E), 0, 1))
    return P

# ------------------------------------------------------------------ a facade plane from its left end a to its right end b (seen from outside), d outward
class Side:
    def __init__(self, a, b):
        L = math.hypot(b[0] - a[0], b[1] - a[1]); self.L = L; self.o = a; self.t = ((b[0] - a[0]) / L, (b[1] - a[1]) / L); self.n = (-self.t[1], self.t[0])
    def xz(self, s, d=0.0): return (self.o[0] + self.t[0] * s + self.n[0] * d, self.o[1] + self.t[1] * s + self.n[1] * d)
    def p(self, s, y, d=0.0): x, z = self.xz(s, d); return (x, y, z)
    def s_of(self, q): return (q[0] - self.o[0]) * self.t[0] + (q[1] - self.o[1]) * self.t[1]
    def quad(self, s0, s1, y0, y1, d, role):
        if s1 - s0 < 1e-3 or y1 - y0 < 1e-3: return
        fb.face([self.p(s0, y0, d), self.p(s1, y0, d), self.p(s1, y1, d), self.p(s0, y1, d)], [(s0, y0), (s1, y0), (s1, y1), (s0, y1)], role, (self.n[0], 0, self.n[1]))
    def sheet(self, s0, s1, y0, y1, d, strip, b0, b1, h0=0.0, h1=None):
        if s1 - s0 < 1e-3 or y1 - y0 < 1e-3: return
        h1 = h0 + y1 - y0 if h1 is None else h1
        fb.face([self.p(s0, y0, d), self.p(s1, y0, d), self.p(s1, y1, d), self.p(s0, y1, d)], [suv(strip, b0, h0), suv(strip, b1, h0), suv(strip, b1, h1), suv(strip, b0, h1)],
                'sheet', (self.n[0], 0, self.n[1]))
    def ledge(self, s0, s1, d0, d1, y, up, role):
        fb.face([self.p(s0, y, d0), self.p(s1, y, d0), self.p(s1, y, d1), self.p(s0, y, d1)], [(s0, d0), (s1, d0), (s1, d1), (s0, d1)], role, (0, 1 if up else -1, 0))
    def cheek(self, s, d0, d1, y0, y1, right, role):
        k = 1 if right else -1
        fb.face([self.p(s, y0, d0), self.p(s, y0, d1), self.p(s, y1, d1), self.p(s, y1, d0)], [(d0, y0), (d1, y0), (d1, y1), (d0, y1)], role, (self.t[0] * k, 0, self.t[1] * k))
    def bar(self, s0, s1, y0, y1, d0, d1, role, top=True, bottom=True):
        self.quad(s0, s1, y0, y1, d1, role); self.cheek(s0, d0, d1, y0, y1, False, role); self.cheek(s1, d0, d1, y0, y1, True, role)
        if top: self.ledge(s0, s1, d0, d1, y1, True, role)
        if bottom: self.ledge(s0, s1, d0, d1, y0, False, role)

# ------------------------------------------------------------------ the relief
def relief(f, s0, s1, y0, y1, ncol=None, model=True, col0=0):
    """Relief panels on the facade plane between s0..s1 and y0..y1 (whole rows from GF). model: real pyramids in LOD0 plus the flat face for LOD1/2;
    else the flat face only, in every LOD."""
    n = ncol or max(1, round((s1 - s0) / PW)); w = (s1 - s0) / n; r0 = round((y0 - GF) / PW); r1 = round((y1 - GF) / PW)
    h0, h1 = y0 - GF, y1 - GF
    if not model:
        f.sheet(s0, s1, y0, y1, 0.0, 'rel', col0, col0 + n, h0, h1); return
    with fb.detail(3): f.sheet(s0, s1, y0, y1, 0.0, 'rel', col0, col0 + n, h0, h1)
    nv = (f.n[0], 0.0, f.n[1])
    with fb.detail(1):
        for i in range(n):
            gi = col0 + i; a, b = s0 + i * w, s0 + (i + 1) * w
            for j in range(r0, r1):
                ya, yb = GF + j * PW, GF + (j + 1) * PW
                ox = 0.16 * math.sin(2 * PI * (gi + 2 * j) / 11.0); oy = 0.14 * math.cos(2 * PI * (gi - j) / 9.0)      # apexes wander a little: the photos' diagonal play of shadows
                ap = ((a + b) / 2 + ox * w, (ya + yb) / 2 + oy * PW)
                A = f.p(ap[0], ap[1], PH); ua = suv('flat', ap[0] / PW, ap[1] - GF)
                for (p0, p1) in (((a, ya), (b, ya)), ((b, ya), (b, yb)), ((b, yb), (a, yb)), ((a, yb), (a, ya))):
                    fb.face([f.p(p0[0], p0[1]), f.p(p1[0], p1[1]), A], [suv('flat', p0[0] / PW, p0[1] - GF), suv('flat', p1[0] / PW, p1[1] - GF), ua], 'sheet', nv)

def strip_opening(f, s0, s1, y0, y1, D=0.3, fins=None):
    """A tall glass strip set D into the box: glass with storey rows, reveals in white, optional dark fins in front of it."""
    y = y0
    while y < y1 - 1e-4: yn = min(y1, y + 3.2); f.sheet(s0, s1, y, yn, -D, 'vs', s0 - math.floor(s0), s0 - math.floor(s0) + (s1 - s0), 0.0, yn - y); y = yn
    f.cheek(s0, -D, 0.0, y0, y1, True, 'reveal'); f.cheek(s1, -D, 0.0, y0, y1, False, 'reveal'); f.ledge(s0, s1, -D, 0.0, y1, False, 'reveal')
    if y0 > GF + 0.01: f.ledge(s0, s1, -D, 0.0, y0, True, 'reveal')
    with fb.detail(1):
        s = s0 + 1.0
        while s < s1 - 0.4: f.bar(s - 0.03, s + 0.03, y0, y1, -D, -D + 0.07, 'mull', top=False, bottom=False); s += 1.0
    if fins:
        ya, yb, k = fins
        for i in range(1, k + 1):
            s = s0 + (s1 - s0) * i / (k + 1); f.bar(s - 0.07, s + 0.07, ya, yb, -D, 0.12, 'mull')

def ground_glass(f, s0, s1, end0, end1):
    """Full glass ground floor SET behind the facade line: a stone sill, the glass, mullions; end0/end1: close the recess with a cheek at that end."""
    f.quad(s0, s1, -1.5, 0.12, -SET, 'stone'); f.sheet(s0, s1, 0.12, GF, -SET, 'gf', s0 / BAY['gf'], s1 / BAY['gf'], 0.0)
    with fb.detail(1):
        s = math.ceil(s0 / 1.6) * 1.6
        while s < s1 - 0.1:
            if s > s0 + 0.1: f.bar(s - 0.04, s + 0.04, 0.12, GF, -SET, -SET + 0.1, 'mull', top=False)
            s += 1.6
    if end0: f.cheek(s0, -SET, 0.0, -1.5, GF, True, 'plaster')
    if end1: f.cheek(s1, -SET, 0.0, -1.5, GF, False, 'plaster')

# ------------------------------------------------------------------ build
N_ = Side(NE, NW); W_ = Side(NW, SW); S_ = Side(SW, SE); E_ = Side(E2, NE); J_ = Side(SE, E2)
def corner_in(f1, f2):
    """Inner corner of two glass lines SET behind f1 and f2 (f1 ends where f2 begins)."""
    p1 = f1.xz(f1.L, -SET); p2 = f2.xz(0.0, -SET); d1, d2 = f1.t, f2.t
    den = d1[0] * d2[1] - d1[1] * d2[0]; t = ((p2[0] - p1[0]) * d2[1] - (p2[1] - p1[1]) * d2[0]) / den
    return (p1[0] + d1[0] * t, p1[1] + d1[1] * t)

def box():
    # --- north: ground glass along its whole length, the box with the tall strip a third of the way from the east end
    ci = corner_in(N_, W_); sN = N_.s_of(ci)                                      # the glass of both sides meets at the inner corner
    N_.quad(0.0, PIER, -1.5, GF, 0.0, 'plaster'); ground_glass(N_, PIER, sN, True, False)          # a plain pier at the corner closes the glass
    nN = round(N_.L / PW); w = N_.L / nN; c0, c1 = 33, 40                         # strip over columns 33..39 (5.0 m), its middle 26.6 m from the north-east corner
    relief(N_, 0.0, c0 * w, GF, TOP, c0, col0=0)
    relief(N_, c1 * w, N_.L, GF, TOP, nN - c1, col0=c1)
    relief(N_, c0 * w, c1 * w, TOP - PW, TOP, c1 - c0, col0=c0); relief(N_, c0 * w, c1 * w, GF, GF + PW, c1 - c0, col0=c0)
    strip_opening(N_, c0 * w, c1 * w, GF + PW, TOP - PW, fins=(11.0, TOP - PW, 4))
    # --- west (Hlavna): ground glass with the main doors near the corner, the strip at the south end beside the neighbour, "urban"
    sW = W_.s_of(ci)
    ground_glass(W_, sW, W_.L - PIER, False, True); W_.quad(W_.L - PIER, W_.L, -1.5, GF, 0.0, 'plaster')
    nW = round(W_.L / PW); w = W_.L / nW; k0 = nW - 3
    relief(W_, 0.0, k0 * w, GF, TOP, k0, col0=0); relief(W_, k0 * w, W_.L, GF, GF + PW, nW - k0, col0=k0)
    strip_opening(W_, k0 * w, W_.L, GF + PW, TOP)
    with fb.detail(1):                                                            # revolving door drum and leaves in the glass, 4 m from the corner
        cx, cz = W_.xz(DOOR, -SET)                                                  # the drum stands half out of the glass line
        def drum(r, y0, y1, role): fb.prism(ccw([(cx + r * math.cos(2 * PI * k / 16), cz + r * math.sin(2 * PI * k / 16)) for k in range(16)]), y0, y1, role, top=role, bottom=role)
        drum(1.0, 0.12, 2.6, 'door'); drum(1.05, 2.6, 2.9, 'mull')
    letters(W_, DOOR, GF + 1.4, PH + 0.04, 'urban', 1.9, 'sign')
    # --- soffits over the glass, lamps in them
    for f, a, b in ((N_, PIER, sN), (W_, sW, W_.L - PIER)):
        q = [f.xz(a, 0.0), f.xz(b, 0.0), f.xz(b, -SET), f.xz(a, -SET)]
        if f is N_: q[1] = NW; q[2] = ci
        else: q[0] = NW; q[3] = ci
        fb.face([(x, GF, z) for x, z in q], [(x, z) for x, z in q], 'soffit', (0, -1, 0))
        with fb.detail(1):
            s = a + 1.2
            while s < b - 0.8: x, z = f.xz(s, -SET / 2); fb.cap([(x - 0.12, z - 0.12), (x + 0.12, z - 0.12), (x + 0.12, z + 0.12), (x - 0.12, z + 0.12)], GF - 0.02, 'lamp', up=False); s += 3.2
    # --- south and east: against the neighbours, white render below, the relief as a flat map above
    for f in (S_, J_, E_):
        f.quad(0.0, f.L, -1.5, GF, 0.0, 'plaster')
        relief(f, 0.0, f.L, GF, TOP, model=False)
    # --- the thin dark edge on top, the roof, the attic with its railing, the masts
    fb.band(offset(FOOT, -0.35), offset(FOOT, 0.2), TOP, TOP + 0.26, 'coping', inner=True)
    fb.cap(offset(FOOT, -0.35), TOP, 'roof')
    A = offset(FOOT, -ATT_IN); y1 = TOP + ATT_H
    fb.walls(A, TOP, y1, 'attic'); fb.band(offset(A, -0.25), offset(A, 0.06), y1, y1 + 0.12, 'coping', inner=True); fb.cap(offset(A, -0.25), y1, 'roof')
    with fb.detail(1):
        R = offset(A, -0.15); n = len(R)
        for i in range(n):
            a, b = R[i], R[(i + 1) % n]; L = math.hypot(b[0] - a[0], b[1] - a[1]); k = max(1, round(L / 2.4))
            fb.beam((a[0], y1 + 1.1, a[1]), (b[0], y1 + 1.1, b[1]), 0.05, 0.05, 'steel'); fb.beam((a[0], y1 + 0.55, a[1]), (b[0], y1 + 0.55, b[1]), 0.04, 0.04, 'steel')
            for j in range(k): t = j / k; x, z = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t; fb.beam((x, y1 + 0.12, z), (x, y1 + 1.12, z), 0.05, 0.05, 'steel')
    for x, z in ((-29.0, -6.0), (-23.5, -9.0)):                                    # two masts with panel antennas at the Hlavna end (the photos)
        with fb.detail(2):
            fb.cyl(x, z, 0.09, y1 + 0.12, y1 + 7.5, 'steel', 6)
            for k in range(3):
                a = 2 * PI * k / 3; px, pz = x + 0.35 * math.cos(a), z + 0.35 * math.sin(a)
                fb.box(px - 0.15, px + 0.15, y1 + 4.6, y1 + 6.4, pz - 0.07, pz + 0.07, 'white', bottom=True)
        fb.box(x - 0.5, x + 0.5, y1 + 0.12, y1 + 0.5, z - 0.5, z + 0.5, 'steel', bottom=True)
    fb.box(4.0, 10.0, y1 + 0.12, y1 + 1.8, -4.0, 2.0, 'attic', bottom=True); fb.box(16.0, 21.0, y1 + 0.12, y1 + 1.4, 0.0, 5.0, 'attic', bottom=True)

_text = {}
def text_mesh(s):
    if s not in _text:
        cu = bpy.data.curves.new('txt', 'FONT'); cu.body = s; cu.size = 1.0; cu.extrude = 0.08; cu.offset = 0.02; cu.resolution_u = 5; cu.align_x = 'CENTER'
        o = bpy.data.objects.new('txt', cu); bpy.context.scene.collection.objects.link(o)
        me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces[:])
        _text[s] = [([tuple(v.co) for v in f.verts], tuple(f.normal)) for f in bm.faces]; bm.free(); bpy.data.objects.remove(o); bpy.data.curves.remove(cu)
    return _text[s]
def letters(side, s, y, d, txt, height, role, depth=0.3):
    k = height / 0.73
    for vs, nr in text_mesh(txt):
        pts = [side.p(s + v[0] * k, y + v[1] * k, d + (v[2] + 0.08) * k * depth) for v in vs]
        fb.face(pts, [(v[0] * k, v[1] * k) for v in vs], role, (side.t[0] * nr[0] + side.n[0] * nr[2], nr[1], side.t[1] * nr[0] + side.n[1] * nr[2]))

with fb.at(0.0, 0.0, 0.0, RY):
    box()

def G(x, y, z): return (x * CR + z * SR, y, -x * SR + z * CR)
def C(x, y, z): return (x - ORIGIN[0], y, z - ORIGIN[1])
VIEWS = {
    'hlavna': (G(-70, 1.7, -40), G(-20, 11, 0), 26),       # from Hlavna at the north-west, like "Obchodny dom Urban Kosice.jpg" and "OD Urban.jpg"
    'street': (G(-52, 1.7, -30), G(10, 12, -14), 24),       # down the pedestrian street, like "OD Urban Kosice rekonstrukcia.jpg"
    'corner': (G(-52, 1.7, 2), G(-36.7, 5, 3.6), 34),       # the doors and the word at the corner
    'relief': (G(-12, 2.0, -26), G(-12, 9, -14.5), 34),     # the panels close up
    'south': (G(10, 30, 70), G(0, 12, 0), 30),
    'cathedral': (C(6, 28, 260), G(0, 12, 0), 40),          # from the Cathedral plot, 500 m south
    'game': (C(6, 60, 120), G(0, 12, 0), 32),               # a fly-over height, 380 m away
    'above': (G(-80, 95, -95), G(0, 8, 0), 34),
}
only = opt('--views', None)
if only: VIEWS = {k: v for k, v in VIEWS.items() if k in only.split(',')}
tiles = {'sheet': dict(paths=paint_sheet(WORK), ao=False)} if FULL else {}
objs = fk.assemble(NAME, fb, os.path.join(OUT, f'{NAME}.glb'), argv, size=1024, tiles=tiles, views=VIEWS, lods=((1,), (1, 2)), drop0=(3,), planar=(0.2, 0.2), shell={})

if FULL and opt('--previews', None):
    sc = bpy.context.scene; bg = sc.world.node_tree.nodes['Background']
    for l in list(bg.inputs['Color'].links): sc.world.node_tree.links.remove(l)
    bg.inputs['Color'].default_value = (0.010, 0.016, 0.035, 1); bpy.data.objects['sun'].data.energy = 0.06
    for m in bpy.data.materials:
        if m.name.startswith(NAME) and 'Principled BSDF' in m.node_tree.nodes: m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 1.0
    for i, o in enumerate(objs): o.hide_render = i > 0
    for v in VIEWS: render_view(os.path.join(opt('--previews', None), f'{NAME}-{v}-night.png'), *VIEWS[v])

def ring(P): return ', '.join(f'{x:.1f}, {z:.1f}' for x, z in P)
log('ORIGIN', ORIGIN, 'rotation 0 (baked)')
log('hull urban-mall (OSM 25720725, inset 0.6)', ring(offset(ccw(OSM), -0.6)))
log('doors (city): main', ring([to_city(*W_.xz(DOOR, 0.0))]), 'north side every 1.6 m bay; strip', ring([to_city(*N_.xz(26.6, 0.0))]))
log('heights: box', TOP + 0.26, 'attic', TOP + ATT_H + 0.12, 'masts', TOP + ATT_H + 7.5)

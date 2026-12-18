"""Casino building and hotel tower opposite Aupark (Hlavna 1, S0008 03): a long low glass building with a hotel slab on its roof, a Draco GLB with three LODs:

    Blender -b --factory-startup -P scripts/blender/casino-hotel.py -- <out_dir> [--stage geom] [--previews <dir>] [--lods]

writes <out_dir>/casinohotel.glb. Footprints: OpenStreetMap way 27037739 (the low part, a 58.6 x 76.6 m rectangle, 3 levels), building:part way 578219579
(the tower, 17.5 x 47.6 m, 10 levels, height 46) and way 722982064 (the entrance canopy on the north side); data (c) OpenStreetMap contributors, ODbL.
Origin ORIGIN in the city frame of js/landmarks (x east, z south, metres from the Kosice site 48.72100 N, 21.25755 E), no rotation; y = 0 is the ground there.
Each part is designed in its own frame turned with FB.at: x along the south facade toward the east, z along the long side toward the south.
References (looked at, not stored; list in the ticket's Comments): street views of the south side (tram stop), of the narrow end and of the Hlavna side, and the
photos of Wikimedia Commons "Category:Hotel Doubletree by Hilton Kosice":
  low part: dark glass band on top with light joints every 1.54 m, under it blue glass 4.3 m tall (a low row, a row with opening sashes in light frames, two of
      every four bays, a tall row), a second dark band, a pale line and a soffit; the shops stand back under it, on the south side three steps up;
  tower: ten storeys of ribbon windows between black glass bands along both long sides, a blind band on top; on the south end a stair core of light grey
      concrete, 3 m proud and 1 m higher, with a tall glass strip through which the stair flights show, set off to one side; the narrow returns beside it are
      checkered; the north end is black glass panels with a slot; a light tubular lattice leans out round the roofs;
  roof edge toward the trams: three boards on light steel frames.
Estimated (no source): the east side of both parts (as the west side), the plant on the roofs, all heights inside the 46 m of OSM.
The only names are CASINO and HOTEL, plain lettering in Blender's built-in font; the screen is dark and the third board blank.
All glass and panel facades share ONE tiling sheet (strips stacked in v, 16 bays wide in u), so the model has two materials: atlas and sheet.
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
WORK = os.path.join(tempfile.gettempdir(), 'casinohotel_tex'); os.makedirs(WORK, exist_ok=True)
PI = math.pi

# ------------------------------------------------------------------ OpenStreetMap outlines (city frame)
LOW = [(166.14, 352.82), (200.26, 421.40), (252.69, 395.29), (218.58, 326.67)]                   # NW, SW, SE, NE (points on the straight edges left out)
TOWER = [(198.55, 356.64), (219.19, 399.55), (234.95, 392.0), (214.31, 349.09)]                  # NW, SW, SE, NE
CANOPY = [(195.68, 331.04), (198.48, 336.71), (204.88, 333.51), (202.09, 327.87)]                # NW, SW, SE, NE
ORIGIN = (209.4, 374.0)
def frame_of(P):
    """(centre, half width, half length, rotation) of a rectangle NW, SW, SE, NE: local x toward the east side, local z toward the south side."""
    c = (sum(p[0] for p in P) / 4, sum(p[1] for p in P) / 4); d = ((P[1][0] - P[0][0] + P[2][0] - P[3][0]) / 2, (P[1][1] - P[0][1] + P[2][1] - P[3][1]) / 2)
    e = ((P[3][0] - P[0][0] + P[2][0] - P[1][0]) / 2, (P[3][1] - P[0][1] + P[2][1] - P[1][1]) / 2)
    return c, math.hypot(*e) / 2, math.hypot(*d) / 2, math.atan2(d[0], d[1])
LC, HX, HZ, LRY = frame_of(LOW)
TC, TX, TZ, TRY = frame_of(TOWER)
# Two Commons photos, solved for camera and building together (3.6 px rms), put the tower about 6.5 m nearer to the trams than the OSM outline does, and
# agree with the heights of the low part below. OSM is the only data source, so its outline stays; TOWER_SOUTH moves the tower along its long side.
TOWER_SOUTH = 0.0
TC = (TC[0] + TOWER_SOUTH * math.sin(TRY), TC[1] + TOWER_SOUTH * math.cos(TRY))
def to_city(x, z, c=LC, ry=LRY): return (c[0] + x * math.cos(ry) + z * math.sin(ry), c[1] - x * math.sin(ry) + z * math.cos(ry))
def to_low(p): dx, dz = p[0] - LC[0], p[1] - LC[1]; return (dx * math.cos(LRY) - dz * math.sin(LRY), dx * math.sin(LRY) + dz * math.cos(LRY))

# ------------------------------------------------------------------ heights
SOF = 3.6                     # soffit over the shops
BAND0 = 3.75                  # lower edge of the hanging glass facade
LOW_H = 11.2                  # its upper edge
LOW_ROOF = 10.5
FLOOR0 = 10.7; ST = 3.2; NST = 10; SILL = 0.85; HEAD = 2.35                                      # hotel storeys
SLAB_H = 44.4; SLAB_ROOF = 43.9
CORE_H = 45.4; CORE_ROOF = 44.9
CORE_D = 3.0                  # the stair core stands this far in front of the slab (inside the OSM outline)
CORE_X0, CORE_X1 = -TX + 2.6, TX - 2.7
STAIR = (0.6, 8.0)            # its glass strip, from the core's west edge

fk.define_roles({
    'concrete': dict(col=0x9c9a98, col2=0x918f8e, noise=2.2, rough=0.85, density=0.5),
    'roof': dict(col=0x83868a, col2=0x777a7d, noise=4.0, rough=0.92, density=0.12),
    'pave': dict(col=0xa39e96, col2=0x98938a, noise=1.2, rough=0.85, density=0.35),
    'plinth': dict(col=0x8a8780, rough=0.9, density=0.05),
    'alu': dict(col=0xc4c8cb, rough=0.4, metal=0.5, density=0.25),
    'mull': dict(col=0x878e94, rough=0.45, metal=0.5, density=0.08),
    'frame': dict(col=0x23282d, rough=0.4, metal=0.4, density=0.2),
    'soffit': dict(col=0x5b5f62, rough=0.7, density=0.25),
    'bluep': dict(col=0x7f9fbd, rough=0.12, metal=0.5, density=0.2),
    'lamp': dict(col=0xf4f1e8, rough=0.3, emit=(0xfff0cf, 3.0), density=0.6),
    'canopy': dict(col=0xcfc6b8, col2=0xc6bcad, noise=2.0, rough=0.6, emit=(0xffc98a, 0.22), density=0.4),   # the canopy's underside: warm, softly lit by its downlights
    'dlamp': dict(col=0xf6efe2, rough=0.3, emit=(0xffd49a, 1.3), density=0.6),
    'gold': dict(col=0xa58f3c, col2=0x94802f, noise=0.8, rough=0.3, metal=0.3, emit=(0xffcf6a, 0.9), density=0.8),
    'door': dict(col=0x5f7a80, rough=0.1, metal=0.4, emit=(0xffdca8, 0.75), density=0.6),
    'red': dict(col=0xc4161f, rough=0.4, emit=(0xff2a2a, 2.2), density=0.7),                       # CASINO
    'board': dict(col=0x2a2e33, rough=0.5, density=0.35),
    'screen': dict(col=0x0d0f11, rough=0.35, density=0.25),
    'white': dict(col=0xe9eae8, rough=0.4, emit=(0xf2f5ff, 0.06), density=0.35),
    'signw': dict(col=0xf3f3f0, rough=0.4, emit=(0xfff4e0, 2.2), density=0.7),                    # HOTEL on the black bands
    'signd': dict(col=0x262c33, rough=0.4, emit=(0xfff4e0, 2.2), density=0.7),                    # HOTEL on the concrete: dark by day, lit by night
    'plant': dict(col=0x9fa4a7, col2=0x959a9d, noise=2.0, rough=0.6, metal=0.3, density=0.2),
    'sheet': dict(col=0x35506a, rough=0.1, metal=0.5, tile=dict(pu=1.0, pv=1.0)),
})
fb = FB('casinohotel')

# ------------------------------------------------------------------ the facade sheet: strips stacked from the bottom, 16 bays wide
PX = 2048; BAYS = 16; PPM = 88; GUT = 8
STRIPS = {'low': 7.45, 'shop': 3.15, 'win0': 1.5, 'win1': 1.5, 'win2': 1.5, 'panel': 3.2, 'stair': 3.2}
V0 = {}; _r = 0
for k_, h_ in STRIPS.items(): V0[k_] = _r + GUT; _r += round(h_ * PPM) + 2 * GUT
assert _r <= PX, _r
def suv(strip, bay, h): return (bay / BAYS, (V0[strip] + h * PPM) / PX)

def paint_sheet(folder, seed=5):
    rng = np.random.default_rng(seed)
    C = np.zeros((PX, PX, 3)); R = np.full((PX, PX), 0.4); M = np.zeros((PX, PX)); E = np.zeros((PX, PX, 3)); H = np.zeros((PX, PX)); TX_ = np.zeros((PX, PX)); TY = np.zeros((PX, PX))
    noise = fk._pernoise(PX, 24, 9, 4)
    def strip(name, bay_m):
        h = STRIPS[name]; n = round(h * PPM) + 2 * GUT; r0 = V0[name] - GUT
        y = np.clip((np.arange(n) - GUT + 0.5) / PPM, 0.001, h - 0.001); b = (np.arange(PX) + 0.5) / PX * BAYS
        B, Y = np.meshgrid(b, y); I = np.floor(B).astype(int); return slice(r0, r0 + n), B, Y, I, (B - I) * bay_m
    def line(d, w): return np.clip(1.5 - d / w, 0, 1)                        # soft edged joint of half width w
    def mixc(c, col, a): return c * (1 - a[..., None]) + np.asarray(col)[None, None] * a[..., None]
    def put(sl, c, r, m, e=None, h=None, tx=None, ty=None):
        C[sl] = c; R[sl] = r; M[sl] = m
        if e is not None: E[sl] = e
        if h is not None: H[sl] = h
        if tx is not None: TX_[sl], TY[sl] = tx, ty
    warm = rgb(0xffd9a0); cool = rgb(0xd8ecff)
    # ---- low part: dark band, low row, sash row, tall row, dark band
    bm_ = 1.54; sl, B, Y, I, X = strip('low', bm_); rows = np.array([1.3, 2.2, 3.0, 5.6]); row = np.digitize(Y, rows); pane = row * BAYS + I
    tint = 1 + rng.normal(0, 0.05, 5 * BAYS); tiltx, tilty = rng.normal(0, 1, 5 * BAYS), rng.normal(0, 1, 5 * BAYS)
    curtain = np.array([0, 0, 1, 1, 0, 0, 0, 1, 1, 1, 0, 0, 1, 0, 0, 1], bool); lattice = np.array([0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0], bool)
    glass = np.ones(Y.shape + (3,)) * rgb(0x4f7d97)
    glass = glass * (0.82 + 0.06 * Y)[..., None]
    folds = 0.5 + 0.28 * np.sin(X * 2 * PI / 0.23 + 2.6 * np.sin(I * 2.1 + X * 4.1)) + 0.22 * np.sin(X * 2 * PI / 0.41 + I * 1.7); cu = curtain[I] & (Y > 1.3)
    glass = np.where(cu[..., None], glass * 0.45 + rgb(0xb9cfd3) * (0.38 + 0.12 * folds)[..., None], glass)
    dm = np.abs(((X / bm_ * 2 + Y / 0.77) % 2) - 1); dn = np.abs(((X / bm_ * 2 - Y / 0.77) % 2) - 1); lat = lattice[I] & (Y > 1.35) & (Y < 5.5) & ((dm < 0.09) | (dn < 0.09))
    glass = np.where(lat[..., None], glass * 0.6 + 0.3, glass)
    dark = np.ones_like(glass) * rgb(0x1d2126) * (0.92 + 0.16 * noise[sl])[..., None]; isg = (row > 0) & (row < 4)
    c = np.where(isg[..., None], glass, dark) * tint[pane][..., None]
    dv = np.minimum(X, bm_ - X); dh = np.min(np.abs(Y[..., None] - rows[None, None]), -1)
    J = np.maximum(line(dv, 0.018), line(dh, 0.02)); c = mixc(c, rgb(0x7c858c), J * np.where(isg, 0.85, 0.55))
    sash = np.isin(I % 4, (1, 2)) & (row == 2); fr = sash & ((dv < 0.085) | (np.minimum(Y - 2.2, 3.0 - Y) < 0.085)); c[fr] = rgb(0xc9cfd2)
    lit = rng.random(BAYS) < 0.72; em = np.where(isg & lit[I], np.where(cu, 0.62, 0.42) * (0.65 + 0.12 * Y), 0.0); em = np.where(lat & lit[I], em * 1.5, em) * (1 - J) * ~fr
    col_e = np.where(cu[..., None], warm, 0.75 * warm + 0.25 * cool)
    put(sl, c, np.where(fr, 0.4, np.where(isg, 0.07 + 0.2 * cu, 0.09)), np.where(fr, 0.2, np.where(isg, np.where(cu, 0.35, 0.65), 0.35)), col_e * em[..., None],
        -J + 0.6 * fr, tiltx[pane] * ~fr, tilty[pane] * ~fr)
    # ---- shops: fascia on top, glass with displays, doors in light frames
    sl, B, Y, I, X = strip('shop', bm_); top = 2.6; isg = Y < top; tint = 1 + rng.normal(0, 0.08, BAYS); door = np.isin(I, (4, 5, 12)); blind = np.isin(I, (1, 9, 10, 14))
    c = np.ones(Y.shape + (3,)) * rgb(0x2f4a4e) * (0.8 + 0.12 * Y)[..., None] * tint[I][..., None]
    c = np.where((blind & isg)[..., None], rgb(0x67857c) * (0.82 + 0.05 * np.sin(X * 2 * PI / 0.26 + 2 * np.sin(I + 4 * X)))[..., None], c)
    disp = isg & ~blind & ~door & (Y < 0.55 + 0.5 * rng.random(BAYS)[I]) & (np.abs(X - bm_ / 2) < 0.5); c = np.where(disp[..., None], c * 0.6 + rgb(0x8c7a66) * 0.22, c)
    c = np.where(~isg[..., None], rgb(0x1b1e22) * np.ones_like(c), c); dv = np.minimum(X, bm_ - X)
    J = np.maximum(line(dv, 0.02) * isg, line(np.abs(Y - top), 0.03)); c = mixc(c, rgb(0x33393e), J)
    fr = door & isg & ((dv < 0.08) | (np.abs(Y - 2.3) < 0.05) | (Y < 0.08)); c[fr] = rgb(0xc3c8ca)
    em = np.where(isg, np.where(blind, 0.55, 0.9) * (0.55 + 0.2 * Y), 0.0) * (rng.random(BAYS)[I] * 0.4 + 0.6) * (1 - J) * ~fr * np.where(disp, 0.55, 1)
    put(sl, c, np.where(fr, 0.4, np.where(isg, 0.08, 0.25)), np.where(fr, 0.2, np.where(isg, 0.45, 0.2)), warm[None, None] * em[..., None], -J + 0.6 * fr, (rng.normal(0, 1, BAYS))[I] * ~fr, 0 * Y)
    # ---- hotel windows, three rows of 16 bays; a room has two bays
    for k in range(3):
        bw = 1.467; sl, B, Y, I, X = strip(f'win{k}', bw); tint = 1 + rng.normal(0, 0.07, BAYS); cur = rng.random(BAYS) < 0.55; side = rng.random(BAYS) < 0.5; room = rng.random(BAYS // 2) < 0.42
        c = np.ones(Y.shape + (3,)) * rgb(0x7f9cb2) * (0.8 + 0.2 * Y)[..., None] * tint[I][..., None]
        xs = np.where(side[I], X, bw - X); cm = cur[I] & (xs < 0.55); fold = 0.5 + 0.5 * np.sin(X * 2 * PI / 0.14)
        c = np.where(cm[..., None], c * 0.35 + rgb(0xd5dee2) * (0.5 + 0.12 * fold)[..., None], c)
        dv = np.minimum(X, bw - X); de = np.minimum(Y, 1.5 - Y); J = np.maximum(line(dv, 0.035), line(de, 0.03)); sh = (I % 3 == 1) & ((np.abs(dv - 0.07) < 0.03) | (np.abs(de - 0.07) < 0.03))
        c = mixc(c, rgb(0x2a2f35), J); c = np.where((sh & (J < 0.5))[..., None], rgb(0x596169), c)
        em = np.where(room[(I // 2) % (BAYS // 2)], np.where(cm, 0.95, 0.7) * (0.7 + 0.25 * Y), 0.0) * (1 - J)
        put(sl, c, np.where(cm, 0.2, 0.06) + 0.3 * J, np.where(cm, 0.3, 0.6) * (1 - J), warm[None, None] * em[..., None], -J, rng.normal(0, 1, BAYS)[I], rng.normal(0, 1, BAYS)[I])
    # ---- black glass panels 1.47 x 1.6 m
    bw = 1.467; sl, B, Y, I, X = strip('panel', bw); r = (Y > 1.6).astype(int); pane = r * BAYS + I; tint = 1 + rng.normal(0, 0.09, 2 * BAYS)
    c = np.ones(Y.shape + (3,)) * rgb(0x22272e) * (0.92 + 0.16 * noise[sl])[..., None] * tint[pane][..., None]
    J = np.maximum(line(np.minimum(X, bw - X), 0.012), line(np.minimum(np.abs(Y - 1.6), np.minimum(Y, 3.2 - Y)), 0.012)); c = mixc(c, rgb(0x0f1215), J * 0.8)
    put(sl, c, 0.14 + 0.25 * J, 0.35 + 0 * Y, None, -J, rng.normal(0, 0.8, 2 * BAYS)[pane], rng.normal(0, 0.8, 2 * BAYS)[pane])
    # ---- stair glass: the sheet holds three panels of 7.4 m (5 panes, 2 rows a storey), the flights show through
    h = STRIPS['stair']; sl, B, Y, I, X = strip('stair', 1.0); W3 = 7.4; x = (B / BAYS * 3) % 1 * W3; per = np.floor(B / BAYS * 3).astype(int); pw = W3 / 5; ip = np.floor(x / pw).astype(int); rr = (Y > 1.6).astype(int); pane = (per * 5 + ip) * 2 + rr
    tint = 1 + rng.normal(0, 0.05, 30); c = np.ones(Y.shape + (3,)) * rgb(0x446f7d) * (0.9 + 0.2 * noise[sl])[..., None] * tint[pane][..., None]
    run = np.clip((x - 1.3) / 4.6, 0, 1); f1 = np.abs(Y - 0.12 - 1.6 * run) < 0.17; f2 = np.abs(Y - 1.72 - 1.6 * (1 - run)) < 0.13; f2 |= np.abs(Y + 3.2 - 1.72 - 1.6 * (1 - run)) < 0.13
    rail = (np.abs(Y - 1.0 - 1.6 * run) < 0.03); slab = (np.abs(Y - 0.12) < 0.14) & (x < 1.5) | (np.abs(Y - 1.72) < 0.14) & (x > 5.7)
    c = np.where(f2[..., None], c * 0.75 + rgb(0x9cc4c9) * 0.22, c); c = np.where((f1 | slab)[..., None], c * 0.45 + rgb(0xb4d6d8) * 0.5, c); c = np.where(rail[..., None], c * 0.6 + 0.2, c)
    under = (Y < 0.12 + 1.6 * run - 0.17) & (Y > 1.6 * run - 0.75); c = np.where(under[..., None], c * 0.82, c)
    dv = np.minimum(x % pw, pw - x % pw); dh = np.minimum(np.abs(Y - 1.6), np.minimum(Y, 3.2 - Y)); J = np.maximum(line(dv, 0.022), line(dh, 0.022)); c = mixc(c, rgb(0x2b3a42), J)
    em = (0.26 + 0.34 * (f1 | slab) + 0.12 * f2) * (1 - J)
    put(sl, c, 0.06 + 0.3 * J, 0.5 * (1 - J), (0.6 * warm + 0.4 * cool)[None, None] * em[..., None], -J, rng.normal(0, 1, 30)[pane], rng.normal(0, 1, 30)[pane])
    up = lambda a: a[::-1]                                                  # painted from the bottom; image row 0 is the top
    N = fk._normal_from_height(up(H), 0.7); N[..., 0] += 0.0055 * up(TX_); N[..., 1] += 0.0055 * up(TY)
    orm = np.stack([np.ones_like(R), R, M], -1); P = {k: os.path.join(folder, f'sheet_{k}.png') for k in ('col', 'nrm', 'orm', 'emit')}
    _save(P['col'], np.clip(up(C), 0, 1)); _save(P['nrm'], N, colour=False); _save(P['orm'], up(orm), colour=False); _save(P['emit'], np.clip(up(E), 0, 1))
    return P

# ------------------------------------------------------------------ one facade: s along it (left to right seen from outside), d outward
class Side:
    def __init__(self, o, n): self.o, self.n, self.t = o, n, (n[1], -n[0])
    def xz(self, s, d=0.0): return (self.o[0] + self.t[0] * s + self.n[0] * d, self.o[1] + self.t[1] * s + self.n[1] * d)
    def p(self, s, y, d=0.0): x, z = self.xz(s, d); return (x, y, z)
    def quad(self, s0, s1, y0, y1, d, role):
        if s1 - s0 < 1e-3 or y1 - y0 < 1e-3: return
        fb.face([self.p(s0, y0, d), self.p(s1, y0, d), self.p(s1, y1, d), self.p(s0, y1, d)], [(s0, y0), (s1, y0), (s1, y1), (s0, y1)], role, (self.n[0], 0, self.n[1]))
    def sheet(self, s0, s1, y0, y1, d, strip, b0, b1, h0=0.0, h1=None):
        """Wall piece with the sheet strip `strip`: bays b0..b1 from left to right, strip metres h0..h1 from bottom to top."""
        if s1 - s0 < 1e-3 or y1 - y0 < 1e-3: return
        h1 = h0 + y1 - y0 if h1 is None else h1
        fb.face([self.p(s0, y0, d), self.p(s1, y0, d), self.p(s1, y1, d), self.p(s0, y1, d)], [suv(strip, b0, h0), suv(strip, b1, h0), suv(strip, b1, h1), suv(strip, b0, h1)],
                'sheet', (self.n[0], 0, self.n[1]))
    def ledge(self, s0, s1, d0, d1, y, up, role, e0=0.0, e1=0.0):
        """Flat strip between depth d0 (inner, shortened by e0 / e1 at its ends) and d1 (outer)."""
        fb.face([self.p(s0 + e0, y, d0), self.p(s1 - e1, y, d0), self.p(s1, y, d1), self.p(s0, y, d1)], [(s0 + e0, d0), (s1 - e1, d0), (s1, d1), (s0, d1)], role, (0, 1 if up else -1, 0))
    def cheek(self, s, d0, d1, y0, y1, right, role):
        """Wall square to the facade at s, facing right (or left)."""
        k = 1 if right else -1
        fb.face([self.p(s, y0, d0), self.p(s, y0, d1), self.p(s, y1, d1), self.p(s, y1, d0)], [(d0, y0), (d1, y0), (d1, y1), (d0, y1)], role, (self.t[0] * k, 0, self.t[1] * k))
    def bar(self, s0, s1, y0, y1, d0, d1, role, top=True, bottom=True, back=False):
        self.quad(s0, s1, y0, y1, d1, role); self.cheek(s0, d0, d1, y0, y1, False, role); self.cheek(s1, d0, d1, y0, y1, True, role)
        if top: self.ledge(s0, s1, d0, d1, y1, True, role)
        if bottom: self.ledge(s0, s1, d0, d1, y0, False, role)
        if back:
            fb.face([self.p(s0, y0, d0), self.p(s1, y0, d0), self.p(s1, y1, d0), self.p(s0, y1, d0)], [(s0, y0), (s1, y0), (s1, y1), (s0, y1)], role, (-self.n[0], 0, -self.n[1]))

def rect(x0, x1, z0, z1): return ccw([(x0, z0), (x1, z0), (x1, z1), (x0, z1)])
def flat(x0, x1, z0, z1, y, role, up=True): fb.cap(rect(x0, x1, z0, z1), y, role, up)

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
    """Capitals `height` m tall centred at s, baseline y, standing on depth d."""
    k = height / 0.73
    for vs, nr in text_mesh(txt):                             # in every LOD: without them their baked shadow stays on the board
        pts = [side.p(s + v[0] * k, y + v[1] * k, d + (v[2] + 0.08) * k * 0.55) for v in vs]
        fb.face(pts, [(v[0] * k, v[1] * k) for v in vs], role, (side.t[0] * nr[0] + side.n[0] * nr[2], nr[1], side.t[1] * nr[0] + side.n[1] * nr[2]))

# ------------------------------------------------------------------ low part
RS, RW, RN, RE = 2.6, 1.2, 1.2, 0.5                           # how far the shops stand back on each side
SHOP = (-HX + RW, HX - RE, -HZ + RN, HZ - RS)                 # x0, x1, z0, z1
LS = {'S': (Side((-HX, HZ), (0, 1)), 2 * HX, 38), 'E': (Side((HX, HZ), (1, 0)), 2 * HZ, 50), 'N': (Side((HX, -HZ), (0, -1)), 2 * HX, 38), 'W': (Side((-HX, -HZ), (-1, 0)), 2 * HZ, 50)}
PLAT, GRD = 0.45, 0.06                                        # shop floor on the tram side (three steps) and elsewhere

def low_part():
    R0 = rect(-HX, HX, -HZ, HZ)
    for k, (f, L, nb) in LS.items():
        f.sheet(0, L, BAND0, LOW_H, 0.0, 'low', 0, nb)
        with fb.detail(1):                                   # joints: a heavier one every eight bays; transoms between the rows
            for i in range(1, nb):
                w, p = (0.055, 0.1) if i % 8 == 0 else (0.028, 0.06)
                f.bar(i * L / nb - w, i * L / nb + w, BAND0, LOW_H, 0.0, p, 'mull', top=False)
            for h in (1.3, 2.2, 3.0, 5.6): f.bar(0.0, L, BAND0 + h - 0.025, BAND0 + h + 0.025, 0.0, 0.045, 'mull')
    # pale line under the facade, soffit, coping, parapet, roof
    fb.band(R0, offset(R0, 0.12), SOF, BAND0, 'alu')
    S0 = [(-HX, HZ), (HX, HZ), (HX, -HZ), (-HX, -HZ)]; S1 = [(SHOP[0], SHOP[3]), (SHOP[1], SHOP[3]), (SHOP[1], SHOP[2]), (SHOP[0], SHOP[2])]
    for i in range(4):
        q = [S0[i], S0[(i + 1) % 4], S1[(i + 1) % 4], S1[i]]; fb.face([(x, SOF, z) for x, z in q], q, 'soffit', (0, -1, 0))
    I = offset(R0, -0.35); fb.band(I, offset(R0, 0.12), LOW_H, LOW_H + 0.12, 'alu'); fb.walls(I[::-1], LOW_ROOF, LOW_H + 0.12, 'frame'); fb.cap(I, LOW_ROOF, 'roof')
    # shops: glass on three sides, black panels toward the garage
    x0, x1, z0, z1 = SHOP; bm_ = 1.54
    for o, n, L, y0, strip, b in (((x0, z1), (0, 1), x1 - x0, PLAT, 'shop', 0), ((x0, z0), (-1, 0), z1 - z0, GRD, 'shop', 4), ((x1, z0), (0, -1), x1 - x0, GRD, 'shop', 1), ((x1, z1), (1, 0), z1 - z0, GRD, 'panel', 0)):
        f = Side(o, n)
        if y0 < PLAT: f.quad(0, L, y0, PLAT, 0.0, 'frame')
        f.sheet(0, L, PLAT, SOF, 0.0, strip, b, b + round(L / bm_))
    # ground: paving under the overhang, three steps on the tram side
    flat(-HX, x0, -HZ, z1, GRD, 'pave'); flat(x1, HX, -HZ, z1, GRD, 'pave'); flat(x0, x1, -HZ, z0, GRD, 'pave')
    for k, zz in (('W', -HX), ('E', HX)):
        f, L, _ = LS[k]; a, b = (0.0, L - RS) if k == 'W' else (RS, L); f.quad(a, b, -2.5, GRD, 0.0, 'plinth')
    LS['N'][0].quad(0, 2 * HX, -2.5, GRD, 0.0, 'plinth')
    fS = LS['S'][0]; steps = [(0.0, 0.15), (-0.35, 0.30), (-0.70, PLAT)]
    for i, (d, y) in enumerate(steps):
        fS.quad(0, 2 * HX, steps[i - 1][1] if i else -2.5, y, d, 'pave'); d1 = steps[i + 1][0] if i < 2 else -RS
        flat(-HX, HX, HZ + d1, HZ + d, y, 'pave')
        fS.cheek(0, d1, d, -2.5, y, False, 'pave'); fS.cheek(2 * HX, d1, d, -2.5, y, True, 'pave')
    b = Side((HX, z1), (0, -1)); b.quad(0, RE, GRD, PLAT, 0.0, 'pave'); b.quad(2 * HX - RW, 2 * HX, GRD, PLAT, 0.0, 'pave')
    with fb.detail(1):                                       # downlights in the soffit
        for i in range(12): s = 2.5 + i * 4.85; fS.ledge(s - 0.15, s + 0.15, -1.45, -1.15, SOF - 0.03, False, 'lamp')
        for i in range(15): s = 2.5 + i * 5.0; LS['W'][0].ledge(s - 0.12, s + 0.12, -0.72, -0.48, SOF - 0.03, False, 'lamp')
    entrances()

def portal(f, s, y0, w, h, d, doors, frame='alu'):
    """Door portal: a frame standing d proud of the shop wall, two leaves in it."""
    f.bar(s - w / 2, s + w / 2, y0, y0 + h, 0.0, d, frame, bottom=False); n = max(2, round(w / 1.2)); g = (w - 0.3) / n
    for i in range(n): f.quad(s - w / 2 + 0.15 + i * g + 0.04, s - w / 2 + 0.15 + (i + 1) * g - 0.04, y0 + 0.08, y0 + h - 0.2, d + 0.03, doors)

def entrances():
    x0, x1, z0, z1 = SHOP
    w = Side((x0, z0), (-1, 0)); portal(w, 31.0, GRD, 4.6, 2.75, 0.35, 'gold', 'frame')                # the casino door on Hlavna (OSM node amenity=casino)
    w.bar(28.2, 33.8, GRD + 2.75, SOF - 0.02, 0.0, 0.42, 'board'); letters(w, 31.0, GRD + 2.9, 0.42, 'CASINO', 0.48, 'red')
    f = Side((x0, z1), (0, 1)); portal(f, 14.0, PLAT, 2.6, 2.45, 0.12, 'door'); portal(f, 25.5, PLAT, 4.0, 2.5, 0.3, 'door'); portal(f, 41.0, PLAT, 2.6, 2.45, 0.12, 'door')
    # north side: the hotel door under the canopy of OSM way 722982064
    C = [to_low(p) for p in CANOPY]; cx0, cx1 = min(c[0] for c in C), max(c[0] for c in C); cz = min(c[1] for c in C); cx = (cx0 + cx1) / 2
    n = Side((x1, z0), (0, -1)); portal(n, x1 - cx, GRD, 5.2, 2.7, 0.3, 'door')
    y0, y1 = 3.0, 3.36; D = z0 - cz; c = Side((x1, z0), (0, -1)); c.bar(x1 - cx1, x1 - cx0, y0, y1, 0.0, D, 'frame')
    c.bar(x1 - cx1 + 0.3, x1 - cx0 - 0.3, y0 - 0.03, y0, 1.6, D - 0.3, 'canopy', top=False)
    with fb.detail(1):                                       # a row of small warm downlights in it
        k = 6; a0, a1 = x1 - cx1 + 0.9, x1 - cx0 - 0.9; dm = (1.6 + D - 0.3) / 2
        for i in range(k): s = a0 + (a1 - a0) * (i + 0.5) / k; c.ledge(s - 0.12, s + 0.12, dm - 0.12, dm + 0.12, y0 - 0.045, False, 'dlamp')
    c.bar(x1 - cx1, x1 - cx0, y0 + 0.1, y1 - 0.1, D, D + 0.03, 'alu')
    for x in (cx0 + 0.35, cx1 - 0.35): fb.cyl(x, cz + 0.35, 0.11, -2.5, y0, 'alu', 8, top=False)
    c.bar(x1 - cx - 1.75, x1 - cx + 1.75, y1, y1 + 0.1, D - 0.3, D - 0.12, 'frame', bottom=False, back=True); letters(c, x1 - cx, y1 + 0.1, D - 0.28, 'HOTEL', 0.7, 'signw')

def roof_boards():
    """The roof edge toward the trams: CASINO on a dark board, the dark screen, a blank white board; steel frames behind them."""
    f = LS['S'][0]; d = -1.3
    for s0, s1, y0, y1, role in ((7.6, 16.2, 11.75, 14.75, 'board'), (24.0, 33.4, 11.95, 15.4, 'screen'), (41.6, 51.0, 11.7, 14.3, 'white')):
        f.bar(s0, s1, y0, y1, d - 0.35, d, 'frame' if role != 'white' else 'alu', back=True)
        f.quad(s0 + 0.12, s1 - 0.12, y0 + 0.12, y1 - 0.12, d + 0.035, role)
        n = 5
        with fb.detail(1):
            for i in range(n):
                s = s0 + 0.5 + (s1 - s0 - 1.0) * i / (n - 1)
                fb.beam(f.p(s, LOW_ROOF, d - 0.18), f.p(s, y0, d - 0.18), 0.1, 0.1, 'mull'); fb.beam(f.p(s, LOW_ROOF, d - 2.0), f.p(s, y0 + 1.6, d - 0.35), 0.08, 0.08, 'mull')
    letters(f, 11.9, 12.5, d + 0.035, 'CASINO', 1.5, 'red')

def low_roof():
    """Plant on the low roof (estimated): boxes behind the tower and beside it, a skylight."""
    for x0, x1, z0, z1, h in ((-24, -17, -30, -25, 2.1), (-24, -15, -19, -14.5, 1.7), (17, 25, -32, -27, 2.2), (18, 24, -8, -3, 1.8), (-23, -18, 8, 14, 1.9)):
        fb.box(x0, x1, LOW_ROOF, LOW_ROOF + h, z0, z1, 'plant')
        with fb.detail(1):
            for i in range(int((x1 - x0) // 2.6)): fb.cyl(x0 + 1.5 + 2.6 * i, (z0 + z1) / 2, 0.85, LOW_ROOF + h, LOW_ROOF + h + 0.3, 'frame', 8)
    fb.box(-23, -17.5, LOW_ROOF, LOW_ROOF + 0.7, -6, 2, 'bluep')

# ------------------------------------------------------------------ tower
ZS = TZ - CORE_D                                              # south face of the slab
REC = 0.18
def floors(): return [FLOOR0 + ST * k for k in range(NST)]
def ribbons(f, L, corner, nrow):
    """Long side: black bands on the facade line, the ribbon windows REC behind it; the windows run round the south corner (`corner`: at s = L, else at 0)."""
    nb = 30; pier = 0.28; south = corner == 'end'
    a, b = (pier, L) if south else (0.0, L - pier); e0, e1 = (0.0, REC) if south else (REC, 0.0)
    ba = lambda s: s / L * nb
    f.sheet(0, L, LOW_ROOF, FLOOR0 + SILL, 0.0, 'panel', 0, nb, 0.5)
    for k, y in enumerate(floors()):
        ys, yh = y + SILL, y + HEAD; off = (k * 5 + nrow * 7) % 16
        f.sheet(a + e0, b - e1, ys, yh, -REC, f'win{(k + nrow) % 3}', off + ba(a + e0), off + ba(b - e1))
        f.ledge(a, b, -REC, 0.0, ys, True, 'frame', e0, e1); f.ledge(a, b, -REC, 0.0, yh, False, 'frame', e0, e1)
        if south: f.sheet(0, pier, ys, yh, 0.0, 'panel', 0, 0.19, 0.05); f.cheek(pier, -REC, 0.0, ys, yh, True, 'frame')
        else: f.sheet(L - pier, L, ys, yh, 0.0, 'panel', 0, 0.19, 0.05); f.cheek(L - pier, -REC, 0.0, ys, yh, False, 'frame')
        top = y + ST + SILL if k < NST - 1 else SLAB_H
        p0, p1 = (pier, 2.25) if south else (L - 2.25, L - pier)                    # beside the north corner every second band is light blue glass
        if k % 2 == 1 and k < NST - 1:
            f.sheet(0, p0, yh, top, 0.0, 'panel', 0, ba(p0), 0.75); f.quad(p0, p1, yh, top, 0.0, 'bluep'); f.sheet(p1, L, yh, top, 0.0, 'panel', ba(p1), nb, 0.75)
        else: f.sheet(0, L, yh, top, 0.0, 'panel', 0, nb, 0.75)
        with fb.detail(1):
            for i in range(1, nb):
                s = i * L / nb
                if a + 0.2 < s < b - 0.2: f.bar(s - 0.03, s + 0.03, ys, yh, -REC, -REC + 0.1, 'frame', top=False, bottom=False)

def returns():
    """The two narrow south faces of the slab beside the stair core: windows and black panels, shifted from storey to storey."""
    f = Side((-TX, ZS), (0, 1)); W = 2 * TX
    for s0, s1, west in ((0.0, 2.6, True), (W - 2.7, W, False)):
        e0, e1 = (REC, 0.0) if west else (0.0, REC); bw = (s1 - s0) / 1.467
        f.sheet(s0, s1, LOW_ROOF, FLOOR0 + SILL, 0.0, 'panel', 0, bw, 0.5)
        for k, y in enumerate(floors()):
            ys, yh = y + SILL, y + HEAD; top = y + ST + SILL if k < NST - 1 else SLAB_H
            f.sheet(s0 + e0, s1 - e1, ys, yh, -REC, f'win{k % 3}', 3 * k, 3 * k + bw); f.ledge(s0, s1, -REC, 0.0, ys, True, 'frame', e0, e1); f.ledge(s0, s1, -REC, 0.0, yh, False, 'frame', e0, e1)
            f.sheet(s0, s1, yh, top, 0.0, 'panel', 0, bw, 0.75)
            u = (1.55, 2.6) if k % 2 else (0.62, 1.55); u = (s0 + u[0], s0 + u[1]) if west else (s1 - u[1], s1 - u[0])
            f.sheet(*u, ys, yh, 0.0, 'panel', 0.05, 0.75, 0.05)
            for s, r in ((u[0], False), (u[1], True)):
                if s0 + 0.01 < s < s1 - 0.01: f.cheek(s, -REC, 0.0, ys, yh, r, 'frame')

def north_end():
    f = Side((TX, -TZ), (0, -1)); W = 2 * TX; a, b, D, yt = 7.9, 9.5, 1.2, 42.8
    def rows(s0, s1, d, b0, y1):
        y = LOW_ROOF
        while y < y1 - 0.01: f.sheet(s0, s1, y, min(y + ST, y1), d, 'panel', b0, b0 + round((s1 - s0) / 1.467) or 1); y += ST
    rows(0, a, 0.0, 0, SLAB_H); rows(b, W, 0.0, 7, SLAB_H); f.sheet(a, b, yt, SLAB_H, 0.0, 'panel', 0, 1, 0.4)
    f.cheek(a, -D, 0.0, LOW_ROOF, yt, True, 'frame'); f.cheek(b, -D, 0.0, LOW_ROOF, yt, False, 'frame'); f.ledge(a, b, -D, 0.0, yt, False, 'frame')
    y = LOW_ROOF
    for k, fl in enumerate(floors()):
        f.sheet(a, b, y, fl + SILL, -D, 'panel', 0, 1, 0.1); f.sheet(a, b, fl + SILL, fl + HEAD, -D, f'win{k % 3}', 2 * k, 2 * k + 1); y = fl + HEAD
    f.sheet(a, b, y, yt, -D, 'panel', 0, 1, 0.1)

def core():
    """The stair core: concrete round a tall recessed glass strip."""
    W = CORE_X1 - CORE_X0; f = Side((CORE_X0, TZ), (0, 1)); a, b = STAIR; D = 0.3; yt = 43.9; back = ZS - 0.3
    f.quad(0, a, LOW_ROOF, yt, 0.0, 'concrete'); f.quad(b, W, LOW_ROOF, yt, 0.0, 'concrete'); f.quad(0, W, yt, CORE_H, 0.0, 'concrete')
    f.cheek(a, -D, 0.0, LOW_ROOF, yt, True, 'concrete'); f.cheek(b, -D, 0.0, LOW_ROOF, yt, False, 'concrete'); f.ledge(a, b, -D, 0.0, yt, False, 'concrete')
    f.quad(a, b, LOW_ROOF, FLOOR0, -D, 'frame')
    y = FLOOR0; k = 0
    while y < yt - 0.01:
        u = (k % 3) * BAYS / 3; f.sheet(a, b, y, min(y + ST, yt), -D, 'stair', u, u + BAYS / 3); y += ST; k += 1
    with fb.detail(1):
        for i in range(1, 5): s = a + (b - a) * i / 5; f.bar(s - 0.03, s + 0.03, FLOOR0, yt, -D, -D + 0.1, 'mull', top=False)
        y = FLOOR0
        while y < yt - 0.3: f.bar(a, b, y - 0.03, y + 0.03, -D, -D + 0.07, 'mull'); y += ST / 2
    dep = TZ - back
    f.cheek(0, -dep, 0.0, LOW_ROOF, CORE_H, False, 'concrete'); f.cheek(W, -dep, 0.0, LOW_ROOF, CORE_H, True, 'concrete')
    Side((CORE_X1, back), (0, -1)).quad(0, W, LOW_ROOF, CORE_H, 0.0, 'concrete')      # down inside the slab too: it closes the core
    R = rect(CORE_X0, CORE_X1, back, TZ); I = offset(R, -0.3); fb.band(I, offset(R, 0.05), CORE_H, CORE_H + 0.1, 'alu'); fb.walls(I[::-1], CORE_ROOF, CORE_H + 0.1, 'frame'); fb.cap(I, CORE_ROOF, 'roof')
    # HOTEL down the concrete strip: the game sees the building from this side (the real sign is on the long side only)
    for i, ch in enumerate('HOTEL'): letters(f, (b + W) / 2, 40.6 - i * 2.55, 0.0, ch, 1.75, 'signd')
    lattice(R, CORE_H + 0.1, closed=True)

def lattice(P, y, closed):
    """Light tubular lattice leaning out round a roof: two long tubes and cross bars every 1.5 m."""
    A, B = offset(P, 0.3, closed), offset(P, 1.0, closed); n = len(P); r = 0.05
    with fb.detail(2):
        for Q, yy in ((A, y + 0.32), (B, y + 0.62)):
            for i in range(n if closed else n - 1):
                a, b = Q[i], Q[(i + 1) % n]; fb.beam((a[0], yy, a[1]), (b[0], yy, b[1]), 2 * r, 2 * r, 'alu')
    I = offset(P, -0.15, closed)
    with fb.detail(1):
        for i in range(n if closed else n - 1):
            j = (i + 1) % n; L = math.hypot(B[j][0] - B[i][0], B[j][1] - B[i][1]); m = max(1, round(L / 1.5))
            for k in range(m):
                t = (k + 0.5) / m; p = lambda Q: (Q[i][0] + (Q[j][0] - Q[i][0]) * t, Q[i][1] + (Q[j][1] - Q[i][1]) * t); a, b = p(I), p(B)
                fb.beam((a[0], y - 0.02, a[1]), (b[0], y + 0.62, b[1]), 0.06, 0.06, 'alu')

def tower():
    L = 2 * TZ - CORE_D; w = Side((-TX, -TZ), (-1, 0)); e = Side((TX, ZS), (1, 0))
    ribbons(w, L, 'end', 0); ribbons(e, L, 'start', 1); returns(); north_end(); core()
    path = [(CORE_X0, ZS), (-TX, ZS), (-TX, -TZ), (TX, -TZ), (TX, ZS), (CORE_X1, ZS)]; I = offset(path, -0.3, False)
    fb.band(I, offset(path, 0.06, False), SLAB_H, SLAB_H + 0.12, 'alu', closed=False); fb.walls(I[::-1], SLAB_ROOF, SLAB_H + 0.12, 'frame', closed=False); fb.cap(I, SLAB_ROOF, 'roof')
    lattice(path[1:5], SLAB_H + 0.12, closed=False)
    letters(w, 5.2, 42.45, 0.0, 'HOTEL', 1.4, 'signw'); letters(e, L - 5.2, 42.45, 0.0, 'HOTEL', 1.35, 'signw')
    # roof: lift room, units, aerials at the north end (Commons photos)
    fb.box(-3.6, 3.6, SLAB_ROOF, SLAB_ROOF + 2.6, -8.0, 0.0, 'plant'); fb.box(-4.5, 0.5, SLAB_ROOF, SLAB_ROOF + 1.5, 6.0, 10.0, 'plant')
    with fb.detail(2):
        for x, z in ((-7.6, -22.8), (-7.6, -20.6), (-7.6, -18.4), (-3.5, -22.9)):
            fb.cyl(x, z, 0.06, SLAB_ROOF, SLAB_ROOF + 2.0, 'alu', 6, top=False); fb.box(x - 0.14, x + 0.14, SLAB_ROOF + 2.0, SLAB_ROOF + 3.9, z - 0.1, z + 0.1, 'alu', bottom=True)

# ================================================================== build
with fb.at(LC[0] - ORIGIN[0], 0.0, LC[1] - ORIGIN[1], LRY):
    low_part(); roof_boards(); low_roof()
with fb.at(TC[0] - ORIGIN[0], 0.0, TC[1] - ORIGIN[1], TRY):
    tower()

def G(x, y, z): c = to_city(x, z); return (c[0] - ORIGIN[0], y, c[1] - ORIGIN[1])                  # low part's frame -> game
def C(x, y, z): return (x - ORIGIN[0], y, z - ORIGIN[1])                                            # city frame -> game
VIEWS = {
    'corner': (G(-72, 2.2, HZ + 62), G(-4, 18, 15), 27),            # from the crossing on the SW, like the Commons photo "Hotel Double Tree by Hilton - panoramio.jpg"
    'tram': (G(-6, 1.7, HZ + 30), G(-1, 13.5, HZ), 22),             # the tram stop, like the first street view
    'end': (G(19, 1.7, HZ + 42), G(8, 18.5, HZ), 22),               # the narrow end, like the second
    'hlavna': (G(-HX - 24, 2.0, 7), G(-HX, 10.5, 12), 20),          # the long side from Hlavna, like the third
    'north': (G(-62, 2.0, -HZ - 34), G(-6, 17, -18), 26),           # from Hlavna on the NW
    'game': (C(330, 26, 575), G(0, 14, 10), 40),                    # from the Juzna plot
    'above': (G(75, 95, HZ + 95), G(0, 10, 0), 38),
    'entrance': (G(8, 1.7, -HZ - 24), G(8, 3, -HZ), 26),
    'shops': (G(-20, 1.7, HZ + 12), G(-8, 4, HZ - 2), 24),
}
only = opt('--views', None)
if only: VIEWS = {k: v for k, v in VIEWS.items() if k in only.split(',')}
tiles = {'sheet': dict(paths=paint_sheet(WORK), ao=True, density=0.22)} if FULL else {}
objs = fk.assemble('casinohotel', fb, os.path.join(OUT, 'casinohotel.glb'), argv, size=2048, tiles=tiles, views=VIEWS, planar=(0.2, 0.2), shell={})

# ------------------------------------------------------------------ night previews: the emission of the materials under a dark sky
if FULL and opt('--previews', None):
    sc = bpy.context.scene; bg = sc.world.node_tree.nodes['Background']
    for l in list(bg.inputs['Color'].links): sc.world.node_tree.links.remove(l)
    bg.inputs['Color'].default_value = (0.010, 0.016, 0.035, 1); bpy.data.objects['sun'].data.energy = 0.06
    for m in bpy.data.materials:
        if m.name.startswith('casinohotel') and 'Principled BSDF' in m.node_tree.nodes: m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 1.0
    for i, o in enumerate(objs): o.hide_render = i > 0
    for v in VIEWS: render_view(os.path.join(opt('--previews', None), f'casinohotel-{v}-night.png'), *VIEWS[v])

# ------------------------------------------------------------------ plan data for js/core/landmark-sites.ts (city frame)
def ring(P): return ', '.join(f'{x:.1f}, {z:.1f}' for x, z in P)
log('ORIGIN', ORIGIN)
log('hull casino-hotel (OSM 27037739, inset 0.6)', ring([to_city(x, z) for x, z in offset(rect(-HX, HX, -HZ, HZ), -0.6)]))
log('tower (OSM 578219579)', ring(TOWER)); log('keep-clear casino-canopy (OSM 722982064)', ring(CANOPY))

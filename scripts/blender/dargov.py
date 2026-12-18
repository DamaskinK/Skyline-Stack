"""Dargov department store at the south end of Hlavna (Stúrova 1, S0008 04): ochre ribbed-tile blocks of different heights, a Draco GLB with three LODs:

    Blender -b --factory-startup -P scripts/blender/dargov.py -- <out_dir> [--stage geom] [--previews <dir>] [--lods] [--views a,b]

writes <out_dir>/dargov.glb. Footprint: OpenStreetMap way 48286789 ("OD Dargov", building=yes, 5 levels, roof flat, start_date 1987), data (c) OpenStreetMap
contributors, ODbL. Origin ORIGIN in the city frame of js/landmarks (x east, z south, metres from the Kosice site 48.72100 N, 21.25755 E), no rotation; y = 0 is
the ground there. The building is designed in its own frame turned 21 degrees (FB.at): x along the north edge toward the east-north-east, z toward Stúrova.
References (looked at, not stored; list in the ticket's Comments), Wikimedia Commons "Category:Dargov Kosice": "Dargov Kosice.JPG" (2004, from the tram junction),
"Obchodny dom Dargov - panoramio.jpg" (2012, from the square), "Fontana pri obchodnom dome Dargov - panoramio.jpg" (the arcade), "Bicycle Parking - Dargov" (a tower foot):
  blocks: one big box of four storeys, a front box on Stúrova that stands out over an arcade (round dark columns, shops set back), two taller closed towers with
      rounded corners (one at the south-west corner, one beside the front box) and a lower block of three storeys toward the square and Hlavna;
  facade: vertical fluted ceramic tiles, ochre to sand, about 0.25 x 0.5 m, colours mixed tile by tile; dark smoky glass ribbon at the first floor; shop glass below;
  roof: flat, a dark coping, floodlights on short arms along the edge of the front box, the blue letters DARGOV free-standing on a steel frame.
Estimated (no source): the split of the footprint into blocks and their heights (16 m box, 20.4 m towers, 12.6 m low block, 16.8 m stair tower on the east), the west and
north faces, the roof plant. The OSM outline is followed; points within a few centimetres of a straight run are left out.
Names: only the building's own name DARGOV in plain capitals of Blender's built-in font. No shop names; the logo pylon of the photos is left out; the one big poster
is an abstract picture of our own.
All glass, tile and the poster share ONE tiling sheet (strips stacked in v, 16 bays wide in u), so the model has two materials: atlas and sheet.
"""
import os, sys, math, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
import numpy as np
import facadekit as fk
from facadekit import FB, ccw, offset, rgb, normal_of
from lib import cli, log, reset, render_view
from pipeline import _save

reset()
argv = cli(); OUT = argv[0] if argv else '/tmp'
def opt(k, d): return argv[argv.index(k) + 1] if k in argv else d
FULL = opt('--stage', 'full') == 'full'
WORK = os.path.join(tempfile.gettempdir(), 'dargov_tex'); os.makedirs(WORK, exist_ok=True)
PI = math.pi

# ------------------------------------------------------------------ OpenStreetMap outline (city frame), way 48286789
OSM = [(67.60, 463.85), (64.71, 464.84), (61.95, 465.90), (61.25, 468.55), (56.81, 470.22), (54.19, 468.84), (54.10, 467.60), (50.81, 465.76), (46.47, 453.60),
       (45.45, 450.82), (44.59, 448.58), (43.48, 445.66), (41.85, 441.44), (38.45, 432.89), (49.27, 428.60), (50.27, 431.06), (62.17, 426.48), (63.86, 422.92),
       (71.35, 420.02), (81.88, 416.05), (91.51, 412.18), (100.39, 408.31), (103.64, 407.02), (106.83, 405.86), (110.04, 404.65), (112.37, 403.76), (114.72, 402.86),
       (117.06, 401.97), (120.60, 400.62), (135.59, 394.92), (136.45, 397.29), (135.99, 399.77), (135.29, 400.06), (139.96, 412.75), (141.03, 412.40), (142.63, 413.50),
       (143.42, 415.61), (144.89, 419.59), (143.21, 423.03), (142.46, 423.64), (140.29, 422.20), (138.69, 431.10), (138.96, 431.54), (139.43, 432.38), (140.47, 432.22),
       (142.47, 438.14), (144.52, 444.31), (143.05, 446.66), (117.37, 455.90), (114.85, 456.80), (115.16, 458.26), (111.39, 459.45), (107.73, 457.29), (104.22, 458.62),
       (101.97, 459.46), (103.71, 464.52), (102.96, 466.49), (101.94, 469.17), (86.59, 474.27), (76.11, 477.73), (74.04, 477.37), (72.04, 477.01)]
ORIGIN = (92.0, 440.0)
RY = math.radians(21.0)                                  # the street grid here: the long edges of the way run at -21 degrees in the city frame
CR, SR = math.cos(RY), math.sin(RY)
def to_city(x, z): return (ORIGIN[0] + x * CR + z * SR, ORIGIN[1] - x * SR + z * CR)
def to_loc(p): dx, dz = p[0] - ORIGIN[0], p[1] - ORIGIN[1]; return (dx * CR - dz * SR, dx * SR + dz * CR)

# ------------------------------------------------------------------ blocks (local frame; heights are roof levels, the coping stands 0.5 m higher)
def fillet(P, i, r, n=5):
    """Replace corner i of polygon P by an arc of radius r tangent to both edges."""
    B = P[i]; A = P[i - 1]; C = P[(i + 1) % len(P)]
    u1 = ((A[0] - B[0]), (A[1] - B[1])); l1 = math.hypot(*u1); u1 = (u1[0] / l1, u1[1] / l1)
    u2 = ((C[0] - B[0]), (C[1] - B[1])); l2 = math.hypot(*u2); u2 = (u2[0] / l2, u2[1] / l2)
    th = math.acos(max(-1, min(1, u1[0] * u2[0] + u1[1] * u2[1]))) / 2; t = r / math.tan(th)
    bis = (u1[0] + u2[0], u1[1] + u2[1]); bl = math.hypot(*bis); bis = (bis[0] / bl, bis[1] / bl); d = r / math.sin(th)
    O = (B[0] + bis[0] * d, B[1] + bis[1] * d); T1 = (B[0] + u1[0] * t, B[1] + u1[1] * t); T2 = (B[0] + u2[0] * t, B[1] + u2[1] * t)
    a0 = math.atan2(T1[1] - O[1], T1[0] - O[0]); a1 = math.atan2(T2[1] - O[1], T2[0] - O[0])
    da = (a1 - a0 + PI) % (2 * PI) - PI
    pts = [(O[0] + r * math.cos(a0 + da * k / n), O[1] + r * math.sin(a0 + da * k / n)) for k in range(n + 1)]
    return P[:i] + pts + P[i + 1:]

ROOF = {'MP': 15.5, 'T1': 19.9, 'T2': 19.9, 'LE': 12.1, 'T3': 16.3}
CURB = 0.5
_t1 = [(-47.6, -1.0), (-37.4, -1.0), (-37.4, 15.6), (-47.6, 15.6)]
_t1 = fillet(_t1, 3, 5.0); _t1 = fillet(_t1, 2, 2.2)
_t2 = [(8.5, 12.0), (18.0, 12.0), (18.0, 23.94), (15.25, 23.94), (15.25, 25.3), (8.5, 25.3)]
_t2 = fillet(_t2, 5, 3.3)
_t3 = [(50.0, -8.25), (56.76, -8.25), (56.7, 2.75), (52.97, 2.75), (51.46, 0.69), (50.0, 0.69)]
_t3 = fillet(_t3, 2, 2.6); _t3 = fillet(_t3, 1, 1.6)
ZONES = {
    'MP': [(-47.45, -25.85), (-35.8, -25.95), (-35.8, -23.3), (-23.0, -23.3), (-20.15, -26.05), (38.0, -26.45), (38.0, 4.0), (18.0, 4.0), (18.0, 12.0), (8.5, 12.0),
           (8.5, 21.75), (2.33, 21.74), (2.15, 27.09), (-1.17, 30.79), (-28.36, 29.53), (-31.9, 27.4), (-31.33, 13.4), (-37.4, 13.4), (-37.4, -1.0), (-47.6, -1.0)],
    'T1': _t1, 'T2': _t2, 'T3': _t3,
    'LE': [(18.0, 4.0), (38.0, 4.0), (38.0, -26.45), (56.85, -26.46), (56.8, -23.94), (55.5, -21.8), (54.6, -21.8), (54.6, -8.25), (50.0, -8.25), (50.0, 0.69),
           (51.46, 0.69), (46.8, 8.4), (47.9, 10.0), (47.6, 22.9), (45.3, 24.4), (18.0, 23.94)],
}
ZONES = {k: ccw(v) for k, v in ZONES.items()}
GF = 4.4                                                   # soffit of the arcade and of the entrance recess
SOUTH = [(-31.9, 27.4), (-28.36, 29.53), (-1.17, 30.79)]   # the front box over the arcade (the covered footway, OSM way 345178197)
_in = offset(SOUTH, 4.5, closed=False)                     # offset 'outward' of this run is toward the building
def _cross(p, d, a, b):                                   # point where the line p + t d meets the line a-b
    e = (b[0] - a[0], b[1] - a[1]); den = d[0] * e[1] - d[1] * e[0]; t = ((a[0] - p[0]) * e[1] - (a[1] - p[1]) * e[0]) / den; return (p[0] + t * d[0], p[1] + t * d[1])
_d0 = (SOUTH[1][0] - SOUTH[0][0], SOUTH[1][1] - SOUTH[0][1])
ARC_IN = [_cross(_in[0], _d0, (-31.33, 13.4), (-31.9, 27.4))] + _in[1:]       # starts on the front box's west face
VOIDS = {
    'arcade': (ccw(ARC_IN + [SOUTH[2], SOUTH[1], SOUTH[0]]), GF),
    'entrance': (ccw([(2.33, 18.9), (8.5, 18.9), (8.5, 21.75), (2.33, 21.74)]), GF),
}
BANDS = {'MP': [(5.4, 8.6)], 'LE': [(5.0, 7.4), (8.4, 10.8)]}

fk.define_roles({
    'roof': dict(col=0x8b8a86, col2=0x7d7c78, noise=4.0, rough=0.92, density=0.12),
    'coping': dict(col=0x5d564c, col2=0x544e45, noise=1.5, rough=0.55, metal=0.3, density=0.3),
    'stone': dict(col=0xb3ab9d, col2=0xa69e90, noise=0.8, rough=0.75, density=0.35),
    'reveal': dict(col=0xa88a58, col2=0x9a7e50, noise=1.0, rough=0.6, density=0.3),
    'soffit': dict(col=0x6e675d, col2=0x645d54, noise=2.0, rough=0.8, density=0.25),
    'col': dict(col=0x2e2b28, rough=0.5, metal=0.2, density=0.3),
    'mull': dict(col=0x3b3f42, rough=0.45, metal=0.5, density=0.08),
    'plant': dict(col=0x9fa2a0, col2=0x939694, noise=2.0, rough=0.6, metal=0.3, density=0.2),
    'steel': dict(col=0x8e9396, rough=0.45, metal=0.6, density=0.2),
    'lamp': dict(col=0xe9e6dc, rough=0.3, emit=(0xfff1d2, 3.0), density=0.6),
    'blue': dict(col=0x1f5cb0, rough=0.35, emit=(0x2a6cff, 1.7), density=0.8),
    'gdoor': dict(col=0x4a4a46, col2=0x3f3f3c, noise=0.4, rough=0.6, metal=0.4, density=0.4),
    'door': dict(col=0x4d6468, rough=0.1, metal=0.4, emit=(0xffdcaa, 0.6), density=0.6),
    'skyl': dict(col=0x6d8794, rough=0.15, metal=0.4, emit=(0xffe2b8, 0.35), density=0.3),
    'sheet': dict(col=0xc4a46c, rough=0.5, tile=dict(pu=1.0, pv=1.0)),
})
fb = FB('dargov')

# ------------------------------------------------------------------ the sheet: strips stacked from the bottom, each 16 bays wide in u
PX = 2048; BAYS = 16; GUT = 8
STRIPS = {'tile': (6.0, 88), 'band': (3.2, 88), 'shop': (3.8, 88), 'vstrip': (3.0, 88), 'poster': (9.6, 52)}    # height m, pixels per m
BAY = {'tile': 1.0, 'band': 1.5, 'shop': 1.8, 'vstrip': 2.2 / BAYS, 'poster': 4.6 / BAYS}
V0 = {}; _r = 0
for k_, (h_, p_) in STRIPS.items(): V0[k_] = _r + GUT; _r += round(h_ * p_) + 2 * GUT
assert _r <= PX, _r
def suv(strip, bay, h): return (bay / BAYS, (V0[strip] + h * STRIPS[strip][1]) / PX)

def paint_sheet(folder, seed=11):
    rng = np.random.default_rng(seed)
    C = np.zeros((PX, PX, 3)); R = np.full((PX, PX), 0.5); M = np.zeros((PX, PX)); E = np.zeros((PX, PX, 3)); H = np.zeros((PX, PX)); TX_ = np.zeros((PX, PX)); TY = np.zeros((PX, PX))
    noise = fk._pernoise(PX, 24, 9, 4); fine = fk._pernoise(PX, 96, 4, 3)
    def strip(name):
        h, ppm = STRIPS[name]; bay_m = BAY[name]; n = round(h * ppm) + 2 * GUT; r0 = V0[name] - GUT
        y = (np.arange(n) - GUT + 0.5) / ppm
        y = y % h if name in ('tile', 'vstrip') else np.clip(y, 0.001, h - 0.001)                # repeating strips wrap into their gutters
        b = (np.arange(PX) + 0.5) / PX * BAYS
        B, Y = np.meshgrid(b, y); I = np.floor(B).astype(int); return slice(r0, r0 + n), B, Y, I, (B - I) * bay_m
    def line(d, w): return np.clip(1.5 - d / w, 0, 1)
    def mixc(c, col, a): return c * (1 - a[..., None]) + np.asarray(col)[None, None] * a[..., None]
    def put(sl, c, r, m, e=None, h=None, tx=None, ty=None):
        C[sl] = c; R[sl] = r; M[sl] = m
        if e is not None: E[sl] = e
        if h is not None: H[sl] = h
        if tx is not None: TX_[sl], TY[sl] = tx, ty
    warm = rgb(0xffd9a0); cool = rgb(0xd8ecff)
    # ---- fluted ceramic tiles 0.25 x 0.5 m, stack bond, five flutes each; the tile colour is picked tile by tile (the facade of the photos is a mix)
    sl, B, Y, I, X = strip('tile'); xm = B * BAY['tile']                                      # metres along u, 0..16
    ti = np.floor(xm / 0.25).astype(int); tj = np.floor(Y / 0.5).astype(int); nt = 64 * 12
    pal = np.array([rgb(c) for c in (0xc9a467, 0xcfab6f, 0xc29e61, 0xd4b47b, 0xc6a26a, 0xbb985c, 0xd0b27e)]); w = np.array([5, 4, 3, 2, 4, 2, 1.5]); w /= w.sum()
    pick = rng.choice(len(pal), nt, p=w); shade = 1 + rng.normal(0, 0.018, nt); k = (ti % 64) * 12 + (tj % 12)
    c = pal[pick[k]] * shade[k][..., None]
    fx = (xm % 0.05) / 0.05; prof = 0.5 - 0.5 * np.cos(2 * PI * fx)                           # flute: 0 in the groove, 1 on the ridge
    c = c * (0.86 + 0.16 * prof)[..., None]
    c = c * (0.93 + 0.1 * noise[sl])[..., None] * (0.97 + 0.05 * fine[sl])[..., None]             # weathering
    dv = np.minimum(xm % 0.25, 0.25 - xm % 0.25); dh = np.minimum(Y % 0.5, 0.5 - Y % 0.5)
    J = np.maximum(line(dv, 0.004), line(dh, 0.005)); c = mixc(c, rgb(0x7d6c52), J * 0.85)
    put(sl, c, 0.42 + 0.25 * J - 0.08 * prof, 0.0 * Y, None, 1.3 * prof - 1.2 * J)
    # ---- dark smoky glass ribbon: panes 1.5 m with a transom at 2.3 m; inside, ceiling lights by night
    sl, B, Y, I, X = strip('band'); tint = 1 + rng.normal(0, 0.06, 2 * BAYS); row = (Y > 2.3).astype(int); pane = row * BAYS + I
    c = np.ones(Y.shape + (3,)) * rgb(0x2d373d) * (0.85 + 0.12 * Y / 3.2)[..., None] * tint[pane][..., None]
    refl = 0.5 + 0.5 * np.sin((X * 0.7 + Y * 1.3) * 1.7 + I * 2.3); c = c + 0.05 * refl[..., None]
    dv = np.minimum(X, 1.5 - X); dh = np.minimum(np.abs(Y - 2.3), np.minimum(Y, 3.2 - Y)); J = np.maximum(line(dv, 0.03), line(dh, 0.03)); c = mixc(c, rgb(0x34383b), J)
    lit = rng.random(BAYS) < 0.8; em = np.where(lit[I], 0.42 * (0.6 + 0.4 * np.clip(Y / 2.3, 0, 1)), 0.0) * (1 - J) * (row == 0)
    em = em + (np.abs(Y - 2.05) < 0.06) * 0.55 * (1 - J)                                    # the lamp line under the ceiling
    put(sl, c, 0.06 + 0.3 * J, 0.6 * (1 - J), warm[None, None] * em[..., None], -J, rng.normal(0, 1, 2 * BAYS)[pane], rng.normal(0, 1, 2 * BAYS)[pane])
    # ---- shops: glass with displays, a door every few bays, dark fascia on top
    sl, B, Y, I, X = strip('shop'); top = 3.15; isg = Y < top; tint = 1 + rng.normal(0, 0.08, BAYS); door = np.isin(I, (2, 7, 12)); blind = np.isin(I, (4, 10, 15))
    c = np.ones(Y.shape + (3,)) * rgb(0x34494b) * (0.82 + 0.1 * Y)[..., None] * tint[I][..., None]
    c = np.where((blind & isg)[..., None], rgb(0x8a8275) * (0.85 + 0.06 * np.sin(X * 2 * PI / 0.3 + I))[..., None], c)
    disp = isg & ~blind & ~door & (Y < 0.5 + 0.6 * rng.random(BAYS)[I]) & (np.abs(X - 0.9) < 0.6); c = np.where(disp[..., None], c * 0.55 + rgb(0x9c8064) * 0.3, c)
    sh = isg & ~door & (np.abs(Y - (1.1 + 0.5 * rng.random(BAYS)[I])) < 0.04) & (np.abs(X - 0.9) < 0.7); c = np.where(sh[..., None], rgb(0xb9b2a4), c)   # a shelf
    c = np.where(~isg[..., None], rgb(0x23262a) * np.ones_like(c), c); dv = np.minimum(X, 1.8 - X)
    J = np.maximum(line(dv, 0.025) * isg, line(np.abs(Y - top), 0.03)); c = mixc(c, rgb(0x3a3e40), J)
    fr = door & isg & ((dv < 0.07) | (np.abs(Y - 2.3) < 0.05) | (Y < 0.07)); c[fr] = rgb(0xb7bcbd)
    em = np.where(isg, np.where(blind, 0.5, 0.95) * (0.6 + 0.15 * Y), 0.0) * (rng.random(BAYS)[I] * 0.35 + 0.65) * (1 - J) * ~fr * np.where(disp, 0.6, 1)
    put(sl, c, np.where(fr, 0.4, np.where(isg, 0.08, 0.35)), np.where(fr, 0.3, np.where(isg, 0.45, 0.2)), warm[None, None] * em[..., None], -J + 0.6 * fr,
        rng.normal(0, 1, BAYS)[I] * ~fr, 0 * Y)
    # ---- the tower's glass strip: two panes a 3 m storey, a mullion down the middle, a stair landing seen through it
    sl, B, Y, I, X = strip('vstrip'); u = B / BAYS * 2.2; rr = (Y > 1.5).astype(int); side = (u > 1.1).astype(int); pane = rr * 2 + side
    tint = 1 + rng.normal(0, 0.05, 4); c = np.ones(Y.shape + (3,)) * rgb(0x3f5966) * (0.9 + 0.15 * noise[sl])[..., None] * tint[pane][..., None]
    land = np.abs(Y - 0.2) < 0.12; c = np.where(land[..., None], c * 0.5 + rgb(0xb4c2c4) * 0.4, c)
    dv = np.minimum(np.abs(u - 1.1), np.minimum(u, 2.2 - u)); dh = np.minimum(np.abs(Y - 1.5), np.minimum(Y, 3.0 - Y)); J = np.maximum(line(dv, 0.03), line(dh, 0.03)); c = mixc(c, rgb(0x2f3336), J)
    em = (0.38 + 0.4 * land) * (1 - J)
    put(sl, c, 0.06 + 0.3 * J, 0.5 * (1 - J), (0.5 * warm + 0.5 * cool)[None, None] * em[..., None], -J, rng.normal(0, 1, 4)[pane], rng.normal(0, 1, 4)[pane])
    # ---- the poster: an abstract picture of our own (circles and a band on cream), a white border
    sl, B, Y, I, X = strip('poster'); u = B / BAYS * 4.6; v = Y
    c = np.ones(Y.shape + (3,)) * rgb(0xeee5d1)
    def disc(cx, cy, r): return (u - cx) ** 2 + (v - cy) ** 2 < r * r
    band = np.abs((v - 1.2) - (u - 0.3) * 1.55) < 0.75; c = np.where(band[..., None], rgb(0x1d4580), c)
    c = np.where(disc(2.9, 6.6, 1.55)[..., None], rgb(0xe36f2c), c); c = np.where(disc(2.9, 6.6, 0.85)[..., None], rgb(0xf2b33d), c)
    c = np.where(disc(1.2, 3.1, 1.05)[..., None], rgb(0x1f8a86), c)
    ring = np.abs(np.sqrt((u - 3.6) ** 2 + (v - 2.2) ** 2) - 0.75) < 0.12; c = np.where(ring[..., None], rgb(0x1d4580), c)
    dots = (np.abs(((u + 0.15) % 0.42) - 0.21) < 0.06) & (np.abs(((v + 0.1) % 0.42) - 0.21) < 0.06) & (v > 8.2) & (u < 2.6); c = np.where(dots[..., None], rgb(0xe36f2c), c)
    edge = (u < 0.1) | (u > 4.5) | (v < 0.1) | (v > 9.5); c = np.where(edge[..., None], rgb(0xf7f5ef), c)
    c = c * (0.96 + 0.05 * fine[sl])[..., None]
    put(sl, c, 0.6 + 0 * v, 0 * v, c * 0.22, 0 * v)
    up = lambda a: a[::-1]
    N = fk._normal_from_height(up(H), 1.0); N[..., 0] += 0.0055 * up(TX_); N[..., 1] += 0.0055 * up(TY)
    orm = np.stack([np.ones_like(R), R, M], -1); P = {k: os.path.join(folder, f'sheet_{k}.png') for k in ('col', 'nrm', 'orm', 'emit')}
    _save(P['col'], np.clip(up(C), 0, 1)); _save(P['nrm'], N, colour=False); _save(P['orm'], up(orm), colour=False); _save(P['emit'], np.clip(up(E), 0, 1))
    return P

# ------------------------------------------------------------------ one facade plane: s along it (left to right seen from outside), d outward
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
    def ledge(self, s0, s1, d0, d1, y, up, role, e0=0.0, e1=0.0):
        fb.face([self.p(s0 + e0, y, d0), self.p(s1 - e1, y, d0), self.p(s1, y, d1), self.p(s0, y, d1)], [(s0 + e0, d0), (s1 - e1, d0), (s1, d1), (s0, d1)], role, (0, 1 if up else -1, 0))
    def cheek(self, s, d0, d1, y0, y1, right, role):
        k = 1 if right else -1
        fb.face([self.p(s, y0, d0), self.p(s, y0, d1), self.p(s, y1, d1), self.p(s, y1, d0)], [(d0, y0), (d1, y0), (d1, y1), (d0, y1)], role, (self.t[0] * k, 0, self.t[1] * k))
    def bar(self, s0, s1, y0, y1, d0, d1, role, top=True, bottom=True, back=False):
        self.quad(s0, s1, y0, y1, d1, role); self.cheek(s0, d0, d1, y0, y1, False, role); self.cheek(s1, d0, d1, y0, y1, True, role)
        if top: self.ledge(s0, s1, d0, d1, y1, True, role)
        if bottom: self.ledge(s0, s1, d0, d1, y0, False, role)
        if back: fb.face([self.p(s0, y0, d0), self.p(s1, y0, d0), self.p(s1, y1, d0), self.p(s0, y1, d0)], [(s0, y0), (s1, y0), (s1, y1), (s0, y1)], role, (-self.n[0], 0, -self.n[1]))

TP = STRIPS['tile'][0]
def tile(f, s0, s1, y0, y1, d=0.0):
    """Tile wall; split at whole tile-strip heights so the courses run on without a seam (the strip repeats every TP metres)."""
    y = y0
    while y < y1 - 1e-4:
        yn = min(y1, (math.floor(y / TP + 1e-6) + 1) * TP); h0 = y - math.floor(y / TP + 1e-6) * TP
        f.sheet(s0, s1, y, yn, d, 'tile', s0 / BAY['tile'], s1 / BAY['tile'], h0, h0 + yn - y); y = yn

def opening(f, o):
    s0, s1, y0, y1, D = o['s0'], o['s1'], o['y0'], o['y1'], o['d']
    if o['fill'] in STRIPS:
        st = o['fill']; bw = BAY[st]; b0 = o.get('b0', s0 / bw); b1 = b0 + (s1 - s0) / bw
        if st == 'vstrip':                                   # repeats every storey in v
            y = y0; per = STRIPS[st][0]
            while y < y1 - 1e-4: yn = min(y1, y + per); f.sheet(s0, s1, y, yn, -D, st, 0, BAYS, 0, yn - y); y = yn
        else: f.sheet(s0, s1, y0, y1, -D, st, b0, b1, o.get('h0', 0.0))
    else: f.quad(s0, s1, y0, y1, -D, o['fill'])
    rv = o.get('reveal', 'reveal')
    f.ledge(s0, s1, -D, 0.0, y1, False, rv); f.cheek(s0, -D, 0.0, y0, y1, True, rv); f.cheek(s1, -D, 0.0, y0, y1, False, rv)
    if y0 > -0.5: f.ledge(s0, s1, -D, 0.0, y0, True, o.get('sill', 'stone'))
    mb = o.get('mull')
    if mb:
        with fb.detail(1):
            s = s0 + mb
            while s < s1 - 0.3: f.bar(s - 0.03, s + 0.03, y0, y1, -D, -D + 0.08, 'mull', top=False, bottom=False); s += mb

def compose(f, sa, sb, y0, y1, ops):
    """Tile wall s sa..sb, y y0..y1 on the facade line with rectangular openings (recessed fills with reveals)."""
    ys = sorted(set([y0, y1] + [o['y0'] for o in ops] + [o['y1'] for o in ops]))
    for ya, yb in zip(ys, ys[1:]):
        if yb <= y0 or ya >= y1: continue
        cov = sorted((o['s0'], o['s1']) for o in ops if o['y0'] <= ya + 1e-6 and o['y1'] >= yb - 1e-6); s = sa
        for c0, c1 in cov:
            if c0 > s + 1e-4: (f.quad(s, c0, ya, yb, 0.0, 'stone') if yb <= 0.16 else tile(f, s, c0, ya, yb))
            s = max(s, c1)
        if s < sb - 1e-4: (f.quad(s, sb, ya, yb, 0.0, 'stone') if yb <= 0.16 else tile(f, s, sb, ya, yb))
    for o in ops: opening(f, o)

def bays(sa, sb, inset, maxw, pier):
    L = sb - sa - 2 * inset
    if L < 1.5: return []
    n = max(1, math.ceil((L + pier) / (maxw + pier))); w = (L - (n - 1) * pier) / n
    return [(sa + inset + i * (w + pier), sa + inset + i * (w + pier) + w) for i in range(n)]

# ------------------------------------------------------------------ the generic massing: every piece of every block edge, with what lies across it
def inside(P, q):
    c = False; n = len(P)
    for i in range(n):
        a, b = P[i], P[(i + 1) % n]
        if (a[1] > q[1]) != (b[1] > q[1]) and q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0]: c = not c
    return c
def height_at(q): return max([ROOF[k] for k, P in ZONES.items() if inside(P, q)] + [0.0])
def void_at(q):
    for k, (P, y) in VOIDS.items():
        if inside(P, q): return y
    return 0.0
ALLPTS = [p for P in ZONES.values() for p in P] + [p for P, _ in VOIDS.values() for p in P]
def pieces(a, b):
    """Edge a->b split where any vertex of a block or a void lies on it."""
    L = math.hypot(b[0] - a[0], b[1] - a[1]); t = ((b[0] - a[0]) / L, (b[1] - a[1]) / L); ts = {0.0, L}
    for p in ALLPTS:
        u = (p[0] - a[0]) * t[0] + (p[1] - a[1]) * t[1]; d = abs((p[0] - a[0]) * t[1] - (p[1] - a[1]) * t[0])
        if d < 0.03 and 0.02 < u < L - 0.02: ts.add(round(u, 4))
    ts = sorted(ts); return [((a[0] + t[0] * u0, a[1] + t[1] * u0), (a[0] + t[0] * u1, a[1] + t[1] * u1)) for u0, u1 in zip(ts, ts[1:])]

def style(zone, p, q, n):
    L = math.hypot(q[0] - p[0], q[1] - p[1]); m = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
    if zone in ('T1', 'T3') or L < 3.0: return 'blind'
    if zone == 'T2': return 'strip' if n[1] > 0.9 and m[1] > 25 else 'blind'
    if n[1] < -0.8: return 'blind'                                                        # north: the Pribinova houses stand against it
    if zone == 'MP' and n[0] > 0.8 and 21 < m[1] < 28: return 'poster'                     # the front box's east face (the photo's big banner)
    if zone == 'MP' and n[0] < -0.8 and m[0] < -45: return 'west'
    return 'store'

POSTER = []
def facade(zone, f, sa, sb, y0, y1, kind):
    """One wall piece of a block: f its plane, y0 the bottom (0 = from the ground, else a roof or a soffit it starts on)."""
    ground = y0 <= 0.0
    ops = []
    if ground:
        f.quad(sa, sb, -1.5, 0.15, 0.0, 'stone'); y0 = 0.15                                # plinth, down into the ground for slopes
        if kind in ('store', 'poster', 'shopwall'):
            for a, b in bays(sa, sb, 0.6 if kind != 'shopwall' else 1.0, 7.4, 0.55):
                ops.append(dict(s0=a, s1=b, y0=0.15, y1=3.95, d=0.3, fill='shop', mull=1.8))
        if kind == 'west' and sb - sa > 12:                                                   # the delivery way into the building (OSM 338953401, maxheight 3.8)
            c = min(sb - 3, max(sa + 3, (-9.5 - f.o[1]) / f.t[1])); ops.append(dict(s0=c - 2.2, s1=c + 2.2, y0=0.15, y1=4.0, d=0.9, fill='gdoor', sill='gdoor'))
        if kind == 'entrance':                                                              # glass doors and a revolving door at the back of the recess
            m = (sa + sb) / 2; ops.append(dict(s0=m - 2.6, s1=m + 2.6, y0=0.15, y1=3.4, d=0.25, fill='door', sill='stone'))
    if kind in ('store', 'west') and sb - sa >= 3.0:
        for ya, yb in BANDS[zone]:
            if ya >= y0 and yb <= y1: ops.append(dict(s0=sa + 0.6, s1=sb - 0.6, y0=ya, y1=yb, d=0.25, fill='band', mull=1.5, h0=0.0))
    if kind == 'strip':
        m = (sa + sb) / 2; ops.append(dict(s0=m - 1.1, s1=m + 1.1, y0=max(y0, GF), y1=y1 - 0.6, d=0.35, fill='vstrip'))
    compose(f, sa, sb, y0, y1, ops)
    if kind == 'poster': POSTER.append((f, sa, sb))

def build_blocks():
    for zone, P in ZONES.items():
        h = ROOF[zone]; n_ = len(P)
        for i in range(n_):
            a, b = P[i], P[(i + 1) % n_]; n = normal_of(a, b); f = Side(b, n)
            for p, q in pieces(a, b):
                m = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2); qo = (m[0] + n[0] * 0.05, m[1] + n[1] * 0.05); qi = (m[0] - n[0] * 0.05, m[1] - n[1] * 0.05)
                hn = height_at(qo); y0 = hn if hn > 0 else void_at(qi)
                if h <= y0 + 1e-3: continue
                sa, sb = math.hypot(q[0] - b[0], q[1] - b[1]), math.hypot(p[0] - b[0], p[1] - b[1])
                kind = style(zone, p, q, n) if hn == 0 else 'blind'
                facade(zone, f, sa, sb, y0, h, kind)
        fb.cap(P, h, 'roof')
        curbs(zone, P, h)

def curbs(zone, P, h):
    """Coping on every run of edges whose far side is lower; a run ends against the wall of a higher neighbour."""
    seq = []
    for i in range(len(P)):
        a, b = P[i], P[(i + 1) % len(P)]; n = normal_of(a, b)
        for p, q in pieces(a, b):
            m = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2); seq.append((p, q, height_at((m[0] + n[0] * 0.05, m[1] + n[1] * 0.05)) < h - 1e-3))
    if all(c for _, _, c in seq):
        run = [p for p, _, _ in seq]; fb.band(offset(run, -0.3), run, h, h + CURB, 'coping', closed=True, inner=True); return
    k0 = next(i for i, (_, _, c) in enumerate(seq) if not c); seq = seq[k0 + 1:] + seq[:k0 + 1]
    run = []
    for p, q, c in seq + [(None, None, False)]:
        if c: run = run or [p]; run.append(q)
        elif run:
            if len(run) >= 2:
                I = offset(run, -0.3, closed=False); fb.band(I, run, h, h + CURB, 'coping', closed=False, inner=True)
                for o, i_, nb in ((run[0], I[0], run[1]), (run[-1], I[-1], run[-2])):          # end faces (hidden where a higher wall stands against them)
                    t = (o[0] - nb[0], o[1] - nb[1]); fb.face([(o[0], h, o[1]), (i_[0], h, i_[1]), (i_[0], h + CURB, i_[1]), (o[0], h + CURB, o[1])], [(0, 0), (0.3, 0), (0.3, CURB), (0, CURB)], 'coping', (t[0], 0, t[1]))
            run = []

def build_voids():
    for name, (V, y) in VOIDS.items():
        n_ = len(V)
        for i in range(n_):
            a, b = V[i], V[(i + 1) % n_]; nV = normal_of(a, b); n = (-nV[0], -nV[1]); f = Side(a, n)          # facing into the void
            for p, q in pieces(a, b):
                m = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
                if height_at((m[0] + nV[0] * 0.05, m[1] + nV[1] * 0.05)) <= 0: continue          # the open side of the void
                sa, sb = math.hypot(p[0] - a[0], p[1] - a[1]), math.hypot(q[0] - a[0], q[1] - a[1])
                L = sb - sa; kind = 'blind'
                if name == 'arcade' and L > 2: kind = 'shopwall'
                if name == 'entrance' and L > 5: kind = 'entrance'
                facade('MP', f, sa, sb, 0.0, y, kind)
        fb.cap(V, y, 'soffit', up=False)
        if name == 'arcade':                                                                # round dark columns along the street edge (the fountain photo)
            line_ = offset(SOUTH, 0.75, closed=False); L = sum(math.hypot(line_[i + 1][0] - line_[i][0], line_[i + 1][1] - line_[i][1]) for i in range(len(line_) - 1))
            k = round(L / 6.6)
            for j in range(1, k):
                t = j * L / k; acc = 0.0
                for i in range(len(line_) - 1):
                    l = math.hypot(line_[i + 1][0] - line_[i][0], line_[i + 1][1] - line_[i][1])
                    if t <= acc + l:
                        u = (t - acc) / l; x = line_[i][0] + (line_[i + 1][0] - line_[i][0]) * u; z = line_[i][1] + (line_[i + 1][1] - line_[i][1]) * u
                        fb.cyl(x, z, 0.36, -1.5, y, 'col', 14, top=False); break
                    acc += l
            with fb.detail(1):                                                              # downlights in the soffit
                for j in range(9):
                    t = (j + 0.5) / 9; x = -28.0 + 26.5 * t; z = 27.9 + 1.2 * t
                    fb.cap([(x - 0.2, z - 0.2), (x + 0.2, z - 0.2), (x + 0.2, z + 0.2), (x - 0.2, z + 0.2)], y - 0.02, 'lamp', up=False)     # a plate under the soffit

# ------------------------------------------------------------------ signs, poster, lights, roof
_text = {}
def text_mesh(s):
    if s not in _text:
        cu = bpy.data.curves.new('txt', 'FONT'); cu.body = s; cu.size = 1.0; cu.extrude = 0.08; cu.offset = 0.02; cu.resolution_u = 5; cu.align_x = 'CENTER'
        o = bpy.data.objects.new('txt', cu); bpy.context.scene.collection.objects.link(o)
        me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces[:])
        _text[s] = [([tuple(v.co) for v in f.verts], tuple(f.normal)) for f in bm.faces]; bm.free(); bpy.data.objects.remove(o); bpy.data.curves.remove(cu)
    return _text[s]
def letters(side, s, y, d, txt, height, role, depth=0.55):
    k = height / 0.73
    for vs, nr in text_mesh(txt):
        pts = [side.p(s + v[0] * k, y + v[1] * k, d + (v[2] + 0.08) * k * depth) for v in vs]
        fb.face(pts, [(v[0] * k, v[1] * k) for v in vs], role, (side.t[0] * nr[0] + side.n[0] * nr[2], nr[1], side.t[1] * nr[0] + side.n[1] * nr[2]))

def sign():
    """DARGOV in blue capitals on a light steel frame on the roof, behind the front box's east corner, facing Stúrova."""
    y0 = ROOF['MP']; f = Side((-7.5, 24.2), (0, 1)); W = 17.0; base = y0 + 1.8; Hh = 3.0
    letters(f, 0.0, base, 0.0, 'DARGOV', Hh, 'blue', depth=0.35)
    for yy in (base + 0.35, base + Hh - 0.45): f.bar(-W / 2, W / 2, yy, yy + 0.16, -0.2, 0.0, 'steel', back=True)
    for i in range(7):
        s = -W / 2 + 0.4 + (W - 0.8) * i / 6
        fb.beam(f.p(s, y0, -0.22), f.p(s, base + Hh - 0.3, -0.22), 0.14, 0.14, 'steel')
        with fb.detail(1): fb.beam(f.p(s, y0, -2.4), f.p(s, base + 1.6, -0.3), 0.1, 0.1, 'steel')

def poster():
    for f, sa, sb in POSTER:
        m = (sa + sb) / 2; w = 4.6; y0, y1 = 5.2, 14.8
        f.bar(m - w / 2 - 0.08, m + w / 2 + 0.08, y0 - 0.08, y1 + 0.08, 0.0, 0.1, 'steel')
        f.sheet(m - w / 2, m + w / 2, y0, y1, 0.13, 'poster', 0, BAYS, 0.0, 9.6)
        f.ledge(m - w / 2, m + w / 2, 0.1, 0.13, y1, True, 'steel'); f.ledge(m - w / 2, m + w / 2, 0.1, 0.13, y0, False, 'steel')
        f.cheek(m - w / 2, 0.1, 0.13, y0, y1, False, 'steel'); f.cheek(m + w / 2, 0.1, 0.13, y0, y1, True, 'steel')

def floodlights():
    """Short arms with a lamp head along the top of the front box (the 2012 photo), lighting the tiles at night."""
    h = ROOF['MP'] + CURB
    runs = [SOUTH, [(-1.17, 30.79), (2.15, 27.09)], [(-31.33, 13.4), (-31.9, 27.4)]]
    with fb.detail(1):
        for run in runs:
            for i in range(len(run) - 1):
                a, b = run[i], run[i + 1]; L = math.hypot(b[0] - a[0], b[1] - a[1]); n = normal_of(a, b); m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
                if inside(ZONES['MP'], (m[0] + n[0] * 0.5, m[1] + n[1] * 0.5)): n = (-n[0], -n[1])      # outward
                k = max(1, round(L / 4.6))
                for j in range(k):
                    t = (j + 0.5) / k; x, z = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
                    p0 = (x - n[0] * 0.15, h - 0.05, z - n[1] * 0.15); p1 = (x + n[0] * 1.1, h + 0.35, z + n[1] * 1.1)
                    fb.beam(p0, p1, 0.07, 0.07, 'steel')
                    fb.box(p1[0] - 0.16, p1[0] + 0.16, p1[1] - 0.12, p1[1] + 0.12, p1[2] - 0.16, p1[2] + 0.16, 'lamp', bottom=True)

def roof_plant():
    y = ROOF['MP']
    for x0, x1, z0, z1, hh in ((-40, -32, -20, -14, 2.2), (-18, -8, -21, -13, 1.8), (20, 30, -20, -11, 2.4), (-25, -19, 2, 8, 1.6)):
        fb.box(x0, x1, y, y + hh, z0, z1, 'plant')
        with fb.detail(1):
            for i in range(int((x1 - x0) // 2.8)): fb.cyl(x0 + 1.5 + 2.8 * i, (z0 + z1) / 2, 0.8, y + hh, y + hh + 0.3, 'coping', 8)
    for i in range(4): fb.box(-12 + i * 6.5, -8 + i * 6.5, y, y + 0.7, -4, 3, 'skyl')
    y = ROOF['LE']; fb.box(42, 50, y, y + 2.0, -22, -15, 'plant'); fb.box(26, 33, y, y + 1.5, 10, 16, 'plant')
    with fb.detail(1):
        for x, z in ((44, -12), (46, -12), (30, 18)): fb.cyl(x, z, 0.35, y, y + 1.4, 'steel', 8)

# ================================================================== build
with fb.at(0.0, 0.0, 0.0, RY):
    build_blocks(); build_voids(); sign(); poster(); floodlights(); roof_plant()

def G(x, y, z): return (x * CR + z * SR, y, -x * SR + z * CR)                                  # local frame -> game
def C(x, y, z): return (x - ORIGIN[0], y, z - ORIGIN[1])                                     # city frame -> game
VIEWS = {
    'square': (G(62, 1.8, 80), G(8, 9, 16), 26),          # from the square in the south-east, like "Obchodny dom Dargov - panoramio.jpg"
    'junction': (G(-14, 1.8, 82), G(-10, 9, 20), 24),       # from the tram junction, like "Dargov Kosice.JPG"
    'arcade': (G(-6, 1.7, 39), G(-16, 3.2, 27), 30),        # the arcade and its columns
    'east': (G(98, 2.0, -6), G(48, 8, -2), 26),             # from Hlavna
    'west': (G(-82, 2.0, -6), G(-47, 9, -4), 26),           # from Mojmirova
    'game': (C(330, 26, 575), G(0, 9, 5), 40),              # from the Juzna plot
    'above': (G(85, 105, 110), G(0, 8, 0), 38),
    'roof': (G(-2, 26, 48), G(-2, 18, 14), 30),
}
only = opt('--views', None)
if only: VIEWS = {k: v for k, v in VIEWS.items() if k in only.split(',')}
tiles = {'sheet': dict(paths=paint_sheet(WORK), ao=True, density=0.2)} if FULL else {}
objs = fk.assemble('dargov', fb, os.path.join(OUT, 'dargov.glb'), argv, size=2048, tiles=tiles, views=VIEWS, planar=(0.2, 0.2), shell={})

if FULL and opt('--previews', None):
    sc = bpy.context.scene; bg = sc.world.node_tree.nodes['Background']
    for l in list(bg.inputs['Color'].links): sc.world.node_tree.links.remove(l)
    bg.inputs['Color'].default_value = (0.010, 0.016, 0.035, 1); bpy.data.objects['sun'].data.energy = 0.06
    for m in bpy.data.materials:
        if m.name.startswith('dargov') and 'Principled BSDF' in m.node_tree.nodes: m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 1.0
    for i, o in enumerate(objs): o.hide_render = i > 0
    for v in VIEWS: render_view(os.path.join(opt('--previews', None), f'dargov-{v}-night.png'), *VIEWS[v])

# ------------------------------------------------------------------ plan data for js/core/landmark-sites.ts (city frame)
def ring(P): return ', '.join(f'{x:.1f}, {z:.1f}' for x, z in P)
log('ORIGIN', ORIGIN, 'rotation 0 (baked)')
log('hull dargov (OSM 48286789, inset 0.6)', ring(offset(ccw(OSM), -0.6)))
log('arcade keep-clear (city)', ring([to_city(*p) for p in VOIDS['arcade'][0]]))
log('entrance (city)', ring([to_city(*p) for p in VOIDS['entrance'][0]]))
log('heights', {k: v + CURB for k, v in ROOF.items()}, 'sign top', ROOF['MP'] + 1.8 + 3.0)

"""Kasarne Kulturpark, the former barracks halls missing from kulturpark.py (S0006 44), one Draco GLB with a node set per hall:

    Blender -b --factory-startup -P scripts/blender/kulturpark-halls.py -- assets/levels/kosice/kulturpark-halls.glb [--previews <dir>] [--stage geom] [--lods]

Pieces (facadekit node contract `<id>_LOD0/1/2`, one baked atlas plus the rusticated plaster and the standing-seam roof; game frame x, y up, z;
origin on the ground, y = 0, at the given city point; the builder sets rotation.y as given; local +x then points along (cos a, -sin a) in the city frame):
  kp_hall      the Kulturpark hall: the long single-storey barracks hall on the south side of the square (OpenStreetMap folds it into building
               way of the main barracks, 10.8 m): 55.0 x 15.0 m, eaves 5.9 m, ridge 8.6 m, dark standing-seam gable roof, ridge along local x.
               North front (local -z): fourteen arched glass doors and windows between pilaster strips, huge grey painted letters, a black canopy
               on brackets over the whole front, a raised terrace with three steps. Corners NW (-106.3, 766.1), NE (-52.4, 755.7), SE (-49.6, 770.4),
               SW (-103.5, 780.8); place at (-78.0, 768.3), rotation.y = +10.9 deg.
  kp_streets   the mirror pavilion west of it (OSM way 50178482 "Delta", which kulturpark.py still builds as a white hall): 16.2 x 8.3 m, 4.4 m,
               dark glass below, mirror above, huge white letters on both long faces. Place at (-131.2, 766.4), rotation.y = +10.7 deg.
  kp_litpark   LitPark, the youth library: the long barracks block on the west path (OSM 13.9 m, 4 levels: three storeys and an attic under
               skylights), modelled on its OSM footprint (92 x 17 m, wings 17.3 m wide at both ends, a narrower 11.5 m middle with a two-storey
               glass entrance front on the east side). Place at (-139.9, 874.1), rotation.y = +10.6 deg; local +z runs south along the block.
SteelPark is "Charlie" of kulturpark.py (four storeys, matches the developer photo); it is not repeated here.
The wall, opening, cornice, canopy, roof and lettering helpers are the ones of kulturpark.py, loaded from its source (same look as Charlie and
the existing halls). References: S0006 44 Comments (ref/kulturpark-satellite, ref/kulturpark-square, S0005 photo-kulturpark-court / -square,
OpenStreetMap (c) OpenStreetMap contributors, ODbL). The lettering "KULTURPARK" is the venue's name; "STREETBALL" our own.
"""
import os, sys, math, tempfile, random, ast
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
import numpy as np
import facadekit as fk
from facadekit import FB, ccw, offset, normal_of, rgb, _grid, _pernoise, _normal_from_height
from lib import cli, log, reset
from pipeline import _save

argv = cli(); OUT = argv[0] if argv and not argv[0].startswith('--') else '/tmp/kulturpark-halls.glb'
def opt(k, d): return argv[argv.index(k) + 1] if k in argv else d
FULL = opt('--stage', 'full') == 'full'
WORK = os.path.join(tempfile.gettempdir(), 'kphalls_tex'); os.makedirs(WORK, exist_ok=True)
PI = math.pi

ROLES = {
    'white': dict(col=0xeeece6, col2=0xe4e1d9, noise=4.0, rough=0.85, density=0.55),
    'trim': dict(col=0xf4f2ed, col2=0xebe8e1, noise=2.0, rough=0.8, density=0.55),
    'plinth': dict(col=0xb4b1aa, col2=0xa6a39b, noise=1.5, rough=0.9, density=0.45),
    'frame': dict(col=0x2a2c2f, rough=0.5, metal=0.3, density=0.6),
    'glass': dict(col=0x1d262e, rough=0.07, metal=0.6, density=0.3),
    'glasslit': dict(col=0x28323a, rough=0.1, metal=0.5, emit=(0xffc98a, 0.9), density=0.3),
    'door': dict(col=0x25282c, col2=0x1e2023, noise=0.5, rough=0.55, metal=0.25, density=0.5),
    'black': dict(col=0x1c1d1f, rough=0.42, metal=0.55, density=0.4),
    'soffit': dict(col=0x3c3d3f, rough=0.6, metal=0.3, density=0.1),
    'mirror': dict(col=0xdfe4e8, rough=0.03, metal=1.0, density=0.3),
    'darkglass': dict(col=0x14181c, rough=0.05, metal=0.75, density=0.3),
    'letter': dict(col=0xf4f4f1, rough=0.55, density=0.6),
    'paint': dict(col=0x9b9da0, col2=0x939598, noise=1.0, rough=0.85, density=0.55),
    'step': dict(col=0xbcb9b2, col2=0xb0ada6, noise=1.0, rough=0.9, density=0.45),
    'skylight': dict(col=0x3a4650, rough=0.08, metal=0.6, density=0.4),
    'rustic': dict(col=0xebe9e2, rough=0.85, tile=dict(pu=3.0, pv=3.0)),
    'roof': dict(col=0x3b3e42, rough=0.4, metal=0.7, tile=dict(pu=6.0, pv=6.0)),
}
reset(); fk.define_roles(ROLES)
fb = FB('kphalls')
rng = random.Random(21)

# ------------------------------------------------------------------ the shared helpers of kulturpark.py (walls with real openings, cornices, roofs, canopies, lettering)
_txt = {}
HELPERS = ['unit', 'length', 'W3', 'rect', 'box', 'arch_pts', 'holed_wall', 'opening', 'lesene', 'profile_ring', 'gable_wall', 'gable_roof', 'downpipe',
           'canopy', 'text_tris', 'clip_convex', '_isect', 'paint_text', 'rustic_texture']
_src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'kulturpark.py')).read()
_mod = ast.parse(_src)
_mod.body = [n for n in _mod.body if isinstance(n, ast.FunctionDef) and n.name in HELPERS]
assert len(_mod.body) == len(HELPERS), 'kulturpark.py helpers moved'
exec(compile(_mod, 'kulturpark.py', 'exec'), globals())

def hole(c, w, yb, yt, rise, kind='win'): return (c - w / 2, c + w / 2, yb, yt, rise, kind)
def vent(c, y): return (c - 0.28, c + 0.28, y - 0.28, y + 0.28, 0, 'vent')
def slab(a, b, d0, d1, y, role='step'):
    """Plan strip along wall a -> b from depth d0 to d1 out of it, a prism up to y."""
    t = unit(a, b); n = normal_of(a, b); L = length(a, b)
    q = [W3(a, t, n, -0.4, 0, d0), W3(a, t, n, L + 0.4, 0, d0), W3(a, t, n, L + 0.4, 0, d1), W3(a, t, n, -0.4, 0, d1)]
    fb.prism(ccw([(p[0], p[2]) for p in q]), 0, y, role, top=role)

# ================================================================== the Kulturpark hall (55 x 15 m, single storey)
def build_kulturpark_hall():
    W, D = 55.0, 15.0; hw, hd = W / 2, D / 2
    Y_E, SLOPE = 5.9, math.tan(math.radians(20))
    P = rect(-hw, hw, -hd, hd)
    Nw = ((-hw, -hd), (hw, -hd)); Ew = ((hw, -hd), (hw, hd)); Sw = ((hw, hd), (-hw, hd)); Ww = ((-hw, hd), (-hw, -hd))
    fb.band(P, offset(P, 0.05), 0.0, 0.5, 'plinth', bottom=False)
    profile_ring(P, [(0, 5.35), (0.1, 5.35), (0.1, 5.45), (0.26, 5.6), (0.26, 5.82), (0, 5.82)], 'trim')       # eaves cornice
    # front (north): 14 bays of 3.93 m: arched glass doors, every third bay a pair of arched windows instead
    bays = [3.93 * (k + 0.5) for k in range(14)]
    fh = []
    for k, c in enumerate(bays):
        if k % 3 == 1: fh += [hole(c - 0.85, 1.05, 1.35, 3.55, 0.4), hole(c + 0.85, 1.05, 1.35, 3.55, 0.4)]
        else: fh.append(hole(c, 1.9, 0.5, 3.6, 0.6, 'glassdoor'))
    pieces = holed_wall(*Nw, 0.5, 5.35, 'white', fh, depth=0.38, rev='white', lit=0.35)
    for k in range(15):                                                       # pilaster strips between the bays
        s = 3.93 * k
        lesene(*Nw, max(0, s - 0.3), min(W, s + 0.3), 0.5, 5.35, start_cap=(k == 0), start_side=k > 0, end_side=k < 14, d=0.08)
    paint_text(*Nw, 'KULTURPARK', W / 2, 2.9, 4.3, 'paint', pieces=pieces, max_w=W - 2.0, off=0.025, bold=0.03)
    # back (south): high windows, three plain doors
    bh = []
    for k, c in enumerate(bays):
        bh.append(hole(c, 1.9, 0.5, 2.9, 0.5, 'door') if k in (2, 7, 11) else hole(c, 1.2, 1.9, 3.9, 0.4))
    holed_wall(*Sw, 0.5, 5.35, 'white', bh, rev='white', lit=0.3)
    for k in range(15):
        s = 3.93 * k; lesene(*Sw, max(0, s - 0.3), min(W, s + 0.3), 0.5, 5.35, start_cap=(k == 0), start_side=k > 0, end_side=k < 14, d=0.08)
    # gables: three tall arched windows, an attic vent pair
    for side in (Ew, Ww):
        holed_wall(*side, 0.5, 5.35, 'white', [hole(3.5, 1.2, 1.5, 3.9, 0.4), hole(7.5, 1.9, 0.5, 3.6, 0.6, 'glassdoor'), hole(11.5, 1.2, 1.5, 3.9, 0.4)], rev='white', lit=0.3)
        holed_wall(*side, 5.35, Y_E, 'white', [])
        gable_wall(*side, Y_E, SLOPE, 'white', [hole(6.6, 0.7, 6.55, 7.1, 0.15, 'vent'), hole(8.4, 0.7, 6.55, 7.1, 0.15, 'vent')], yh=7.4)
    with fb.at(0, 0, 0, PI / 2):                                              # roof, ridge along local x
        xg, yg = gable_roof(D, W, Y_E, SLOPE, ov_s=0.55, ov_g=0.35)
        for z in (-hw + 0.3, -hw + 3.93 * 5, hw - 3.93 * 5, hw - 0.3):
            for sg in (1, -1): downpipe(sg * xg, z, sg * (hd + 0.12), yg - 0.05)
    with fb.detail(1):                                                        # roof lights along the ridge (photo: small square lights) and snow guards
        for k in range(6):
            x = -hw + 6.0 + k * 8.6
            ya, yb = Y_E + (hd - 3.4) * SLOPE + 0.17, Y_E + (hd - 2.2) * SLOPE + 0.17
            fb.face([(x - 0.6, ya, -3.4), (x + 0.6, ya, -3.4), (x + 0.6, yb, -2.2), (x - 0.6, yb, -2.2)], [(0, 0), (1, 0), (1, 1), (0, 1)], 'skylight', (0, 1, -SLOPE))
    a, b = Nw; t = unit(a, b); n = normal_of(a, b)
    canopy(a, b, -0.4, W + 0.4, 4.6, 2.3, drop=0.2, brackets=15)
    for yy, d0, d1 in ((0.5, 0.05, 2.6), (0.34, 2.6, 2.95), (0.17, 2.95, 3.3)): slab(a, b, d0, d1, yy)   # terrace and three steps
    with fb.detail(1):                                                        # black rail along the terrace ends
        for s in (-0.3, W + 0.3):
            fb.beam(W3(a, t, n, s, 0.5, 0.2), W3(a, t, n, s, 1.5, 0.2), 0.05, 0.05, 'black'); fb.beam(W3(a, t, n, s, 1.5, 0.2), W3(a, t, n, s, 1.5, 2.45), 0.05, 0.05, 'black')
            fb.beam(W3(a, t, n, s, 0.5, 2.45), W3(a, t, n, s, 1.5, 2.45), 0.05, 0.05, 'black')

# ================================================================== the mirror pavilion (Delta)
def build_streets():
    W, D = 16.2, 8.3; hw, hd = W / 2, D / 2
    P = rect(-hw, hw, -hd, hd)
    G1, G2, TOP = 2.75, 2.85, 4.4
    fb.walls(P, 0.0, G1, 'darkglass'); fb.walls(P, G2, TOP, 'mirror')
    fb.band(P, offset(P, 0.04), G1, G2, 'black')
    fb.band(offset(P, -0.25), offset(P, 0.05), TOP, TOP + 0.25, 'black', inner=True)
    fb.band(P, offset(P, 0.03), 0.0, 0.08, 'black', bottom=False)
    fb.cap(offset(P, -0.25), TOP + 0.12, 'soffit')
    with fb.detail(1):
        for i in range(4):
            a, b = P[i], P[(i + 1) % 4]; t = unit(a, b); n = normal_of(a, b); Lw = length(a, b)
            nm = max(1, round(Lw / 1.35))
            for k in range(1, nm): s = Lw * k / nm; fb.beam(W3(a, t, n, s, 0.08, 0.025), W3(a, t, n, s, G1, 0.025), 0.05, 0.05, 'black')
            nm = max(1, round(Lw / 2.7))
            for k in range(1, nm): s = Lw * k / nm; fb.beam(W3(a, t, n, s, G2, 0.012), W3(a, t, n, s, TOP, 0.012), 0.025, 0.025, 'black')
    for a, b in (((-hw, -hd), (hw, -hd)), ((hw, hd), (-hw, hd))):            # huge white letters over the glass, as on the photo
        paint_text(a, b, 'STREETBALL', W / 2, 1.75, 2.6, 'letter', max_w=W - 1.0, off=0.05, bold=0.035)
    a, b = (hw, -hd), (hw, hd); t = unit(a, b); n = normal_of(a, b)          # glass door on the east end
    for s in (D / 2 - 0.9, D / 2 + 0.9): fb.beam(W3(a, t, n, s, 0.08, 0.04), W3(a, t, n, s, 2.4, 0.04), 0.08, 0.06, 'black')
    fb.beam(W3(a, t, n, D / 2 - 0.94, 2.4, 0.04), W3(a, t, n, D / 2 + 0.94, 2.4, 0.04), 0.08, 0.06, 'black', up=(n[0], 0, n[1]))

# ================================================================== LitPark (the long barracks block on the west path)
# OSM footprint in the local frame (x across, z south along the block), simplified to its masses: two end wings 17.3 m wide, the middle 11.5 m,
# the glass entrance wing on the east side of the middle; risalits 1.2 m proud on the long sides of the end wings
LP_N = (-11.5, 5.8, -46.7, -19.9); LP_S = (-11.5, 5.8, 18.0, 45.0); LP_M = (-10.9, 0.6, -19.9, 18.0); LP_G = (0.6, 7.3, -8.2, 5.8)

def barracks_block(x0, x1, z0, z1, y_e, slope, risalits=(), north_gable=True, south_gable=True, skip_walls=()):
    """Three storeys of white barracks (rusticated ground floor, cordon, segmental windows, cornice) on the rectangle, gable roof with ridge along z.
    skip_walls: 'N', 'S', 'E', 'W' walls that touch another mass and are left out."""
    W, D = x1 - x0, z1 - z0; cx, cz = (x0 + x1) / 2, (z0 + z1) / 2; hw, hd = W / 2, D / 2
    GB, CORD = 4.0, 4.35
    rows = [(CORD, 7.65, 5.1, 6.85, 0.3, 1.05), (7.65, y_e - 0.6, 8.35, 10.0, 0.28, 1.05)]
    with fb.at(cx, 0, cz, 0):
        P = rect(-hw, hw, -hd, hd)
        walls = {'N': ((-hw, -hd), (hw, -hd)), 'E': ((hw, -hd), (hw, hd)), 'S': ((hw, hd), (-hw, hd)), 'W': ((-hw, hd), (-hw, -hd))}
        for k, (a, b) in walls.items():
            if k in skip_walls: continue
            L = length(a, b); nb = max(1, round((L - 1.2) / 3.4)); step = (L - 1.2) / nb
            cols = [0.6 + step * (i + 0.5) for i in range(nb)]
            gfl = []
            for i, c in enumerate(cols):
                if k in ('E', 'W') and i % 5 == 2: gfl.append(hole(c, 1.5, 0.35, 2.9, 0.5, 'door'))
                else: gfl.append(hole(c, 1.1, 1.2, 2.85, 0.4))
            fb.band([a, b], [W3(a, unit(a, b), normal_of(a, b), 0, 0, 0.05)[::2], W3(a, unit(a, b), normal_of(a, b), L, 0, 0.05)[::2]], 0.0, 0.35, 'plinth', closed=False, bottom=False)
            holed_wall(a, b, 0.35, GB, 'rustic', gfl, rev='white', lit=0.25)
            holed_wall(a, b, GB, CORD, 'trim', [])
            for y0, y1, yb, yt, rise, w in rows: holed_wall(a, b, y0, y1, 'white', [hole(c, w, yb, yt, rise) for c in cols], lit=0.3)
            holed_wall(a, b, y_e - 0.6, y_e, 'white', [])
            lesene(a, b, 0, 0.6, CORD, y_e - 0.6, start_cap=True, start_side=False)
            lesene(a, b, L - 0.6, L, CORD, y_e - 0.6, end_side=False)
            if k in ('N', 'S') and ((k == 'N' and north_gable) or (k == 'S' and south_gable)):
                gable_wall(a, b, y_e, slope, 'white', [hole(L / 2, 0.8, y_e + 0.6, y_e + 1.3, 0.2)], yh=y_e + 1.6)
        profile_ring(P, [(0, y_e - 0.55), (0.1, y_e - 0.55), (0.1, y_e - 0.45), (0.3, y_e - 0.28), (0.3, y_e - 0.08), (0, y_e - 0.08)], 'trim')
        profile_ring(P, [(0, GB), (0.12, GB), (0.12, GB + 0.12), (0.22, GB + 0.22), (0.22, CORD), (0, CORD)], 'trim')
        for rz0, rz1, side in risalits:                                     # 1.2 m risalits on the long sides, plain white with corner lesenes
            sx = hw if side > 0 else -hw
            xo = sx + side * 1.2; za, zb = rz0 - cz, rz1 - cz
            fa, fb_ = ((xo, za), (xo, zb)) if side > 0 else ((xo, zb), (xo, za))      # front face, outward normal away from the block
            Lr = zb - za; nb = max(1, round(Lr / 3.2)); cols = [Lr * (i + 0.5) / nb for i in range(nb)]
            holed_wall(fa, fb_, 0.0, CORD, 'rustic', [hole(c, 1.1, 1.2, 2.85, 0.4) for c in cols], rev='white', lit=0.25)
            for y0, y1, yb, yt, rise, w in rows: holed_wall(fa, fb_, y0, y1, 'white', [hole(c, w, yb, yt, rise) for c in cols], lit=0.3)
            holed_wall(fa, fb_, y_e - 0.6, y_e - 0.08, 'white', [])
            for e0, e1 in (((sx, za), (xo, za)), ((xo, zb), (sx, zb))):
                if side < 0: e0, e1 = e1, e0
                fb.wall(e0, e1, 0.0, y_e - 0.08, 'white')
            fb.cap(ccw([(sx, za), (xo, za), (xo, zb), (sx, zb)]), y_e - 0.08, 'trim')
        xg, yg = gable_roof(W, D, y_e - 0.08, slope, ov_s=0.35, ov_g=0.3 if north_gable or south_gable else 0.0)
        with fb.detail(1):                                                  # attic skylights on both slopes
            nsk = max(1, int(D / 4.3))
            for i in range(nsk):
                z = -hd + D * (i + 0.5) / nsk
                for sg in (1, -1):
                    xa = sg * (hw * 0.35); xb = sg * (hw * 0.35 + 1.1); ya = y_e - 0.08 + (hw - abs(xa)) * slope + 0.17; yb = y_e - 0.08 + (hw - abs(xb)) * slope + 0.17
                    fb.face([(xa, ya, z - 0.55), (xb, yb, z - 0.55), (xb, yb, z + 0.55), (xa, ya, z + 0.55)], [(0, 0), (1, 0), (1, 1), (0, 1)], 'skylight', (sg * slope, 1, 0))
        for z in (-hd + 0.5, hd - 0.5):
            for sg in (1, -1): downpipe(sg * xg, z, sg * (hw + 0.1), yg - 0.05)

def glass_front(x0, x1, z0, z1, h):
    """Two-storey glass entrance wing: curtain wall with black mullions, flat roof with a thin black fascia."""
    P = rect(x0, x1, z0, z1)
    fb.walls(offset(P, -0.15), 0.0, h, 'darkglass')
    fb.band(offset(P, -0.3), offset(P, 0.05), h, h + 0.35, 'black', inner=False)
    fb.cap(offset(P, -0.3), h + 0.2, 'soffit')
    with fb.detail(1):
        for i in range(4):
            a, b = P[i], P[(i + 1) % 4]; t = unit(a, b); n = normal_of(a, b); Lw = length(a, b)
            if Lw < 1: continue
            nm = max(1, round(Lw / 1.5))
            for k in range(nm + 1):
                s = Lw * k / nm; fb.beam(W3(a, t, n, s, 0.0, -0.08), W3(a, t, n, s, h, -0.08), 0.07, 0.12, 'black')
            for y in (0.06, 3.3, h - 0.05): fb.beam(W3(a, t, n, 0, y, -0.08), W3(a, t, n, Lw, y, -0.08), 0.1, 0.12, 'black', up=(n[0], 0, n[1]))
    a, b = (x1, z0), (x1, z1); t = unit(a, b); n = normal_of(a, b)
    paint_text(a, b, 'LITPARK', length(a, b) / 2, h + 0.17, 0.26, 'letter', max_w=length(a, b) - 2, off=0.06)

def build_litpark():
    Y = 11.2; SL = math.tan(math.radians(20))
    barracks_block(*LP_N, Y, SL, risalits=((-38.9, -32.1, -1), (-28.7, -22.8, 1), (-43.7, -37.9, 1)), south_gable=True)
    barracks_block(*LP_S, Y, SL, risalits=((30.5, 36.9, -1), (20.7, 27.2, 1), (35.7, 42.2, 1)), north_gable=True)
    barracks_block(*LP_M, Y - 0.4, SL, north_gable=False, south_gable=False, skip_walls=('N', 'S'))
    glass_front(LP_G[0] - 0.2, LP_G[1], LP_G[2], LP_G[3], 7.0)

# ================================================================== build
PIECES = [('kp_hall', (0.0, 0.0, 0.0))]
with fb.part(0): build_kulturpark_hall()
PIECES.append(('kp_streets', (-50.0, 0.0, 0.0)))
with fb.part(1):
    with fb.at(-50.0, 0, 0): build_streets()
PIECES.append(('kp_litpark', (70.0, 0.0, 0.0)))
with fb.part(2):
    with fb.at(70.0, 0, 0): build_litpark()

tiles = {}
if FULL:
    tiles['rustic'] = dict(paths=rustic_texture(WORK, 'rustic', 1024), ao=True, density=0.35)
    tiles['roof'] = dict(paths=fk.seam_texture(WORK, 'roof', 512, 6.0, 0.5, 0x2f3236, 0x3a3d41, rough=0.55, metal=0.45))

VIEWS = {
    'hall': ((-8.0, 1.7, -30.0), (-18.0, 3.0, -6.0), 20),          # like photo-kulturpark-square: along the front from the square
    'hallfront': ((10.0, 2.0, -26.0), (8.0, 3.5, 0.0), 24),
    'hallback': ((30.0, 9.0, 40.0), (0.0, 3.0, 0.0), 26),
    'streets': ((-38.0, 1.7, 16.0), (-50.0, 2.2, 0.0), 26),
    'litpark': ((100.0, 3.0, -15.0), (70.0, 6.0, 0.0), 22),
    'litgable': ((60.0, 6.0, -75.0), (70.0, 6.0, -40.0), 26),
    'aerial': ((10.0, 160.0, 60.0), (10.0, 0.0, 0.0), 26),
}
fk.assemble('kphalls', fb, OUT, argv, size=2048, tiles=tiles, views=VIEWS, pieces=PIECES)

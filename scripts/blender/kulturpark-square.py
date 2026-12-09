"""Kasarne Kulturpark, the north square (S0006 44): the necktie canopy and the furniture under it, one Draco GLB with a node set per piece:

    Blender -b --factory-startup -P scripts/blender/kulturpark-square.py -- assets/levels/kosice/kulturpark-square.glb [--previews <dir>] [--stage geom] [--lods]

Pieces (facadekit node contract `<id>_LOD0/1/2`, all on one baked atlas plus the tie palette; game frame: x, y up, z; 1 unit = 1 m; every origin on the
ground, y = 0; no rotation: the builder turns them onto the park grid):
  kp_canopy        the tie canopy: 20 grey square steel pillars 8.6 m tall (18 round an irregular 34 x 28 m rectangle, 2 inside), steel cables over their
                   tops (perimeter loop, cables fanning out from the two inner pillars), a coarse rope net between them, about 9 000 hanging neckties in a
                   band 5 m wide inside the perimeter (mostly navy, blue, grey, silver and white; one red band on the east side), floodlights on eight
                   pillars, a basketball board and hoop high on the north-east pillar. Origin: the centre of the pillar rectangle; x along its 34 m side.
                   LODs: LOD0 every tie (3 triangles), LOD1 ties merged four to a card, LOD2 twelve to a card; the net and the cables off the perimeter LOD0 only.
  kp_pyramid_a     faceted white concrete seat: four hip-topped arms round a low pyramid, 3.9 m across, 0.95 m high. Origin: its centre.
  kp_pyramid_b     two hip-topped blocks end to end at a slight angle, 3.6 x 1.3 m, 0.8 m high. Origin: the middle of the pair.
  kp_pyramid_c     one hip-topped block 2.1 x 1.3 m, 0.8 m high. Origin: its centre.
  kp_pallet        pallet bench: two EUR pallets (1.2 x 0.8 m) stacked, 0.29 m high. Origin: its centre; x along the 1.2 m side.
  kp_pallet_wide   pallet platform: two stacks of two side by side, 1.6 x 1.2 m, 0.29 m high. Origin: its centre.
  kp_picnic        timber picnic table with its two benches, 1.8 x 1.6 m. Origin: its centre; x along the table.
  kp_rail          low black skate rail, 4.2 m long, 0.36 m high. Origin: its centre; x along the rail.
References (S0006 44 Comments): the developer's ref/kulturpark-ties-1 (Street View, May 2025), ref/kulturpark-ties-2, ref/kulturpark-square,
ref/kulturpark-satellite, and the S0005 photo-kulturpark-square: square grey steel pillars with graffiti low down, cables and a fine net over their
tops, a ring of hanging ties round an open middle, the red band, floodlights high on the pillars, a white board with a red rim high on one pillar,
stacked dark pallets, a picnic table and a low rail on the paving; white faceted concrete seats with hip tops and small dark lifting anchors.
Original work; all colours and tie designs our own.
"""
import os, sys, math, tempfile, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
import facadekit as fk
from facadekit import FB, ccw, offset, normal_of, rgb, _pernoise, _normal_from_height
from lib import cli, log, reset
from pipeline import _save

argv = cli(); OUT = argv[0] if argv and not argv[0].startswith('--') else '/tmp/kulturpark-square.glb'
def opt(k, d): return argv[argv.index(k) + 1] if k in argv else d
FULL = opt('--stage', 'full') == 'full'
WORK = os.path.join(tempfile.gettempdir(), 'kpsquare_tex'); os.makedirs(WORK, exist_ok=True)
PI = math.pi

ROLES = {
    'pillar': dict(col=0x9a9ea2, col2=0x8a8e93, noise=0.9, rough=0.62, metal=0.3, density=0.55),
    'plate': dict(col=0x6f7378, rough=0.55, metal=0.5, density=0.5),
    'footing': dict(col=0xb9b6ae, col2=0xaaa79f, noise=0.6, rough=0.92, density=0.5),
    'steel': dict(col=0x55595e, rough=0.4, metal=0.85, density=0.03),
    'net': dict(col=0xd3d7da, rough=0.8, density=0.02),
    'lampbody': dict(col=0x2c2e31, rough=0.45, metal=0.5, density=0.6),
    'lamp': dict(col=0xdfe5e8, rough=0.1, emit=(0xfff0d4, 2.4), density=0.6),
    'board': dict(col=0xf1f1ee, rough=0.35, density=0.8),
    'boardline': dict(col=0x1e1f21, rough=0.5, density=0.6),
    'rim': dict(col=0xc8401f, rough=0.45, metal=0.4, density=0.5),
    'hoopnet': dict(col=0xe9e9e6, rough=0.9, density=0.3),
    'conc': dict(col=0xd4d1ca, col2=0xc4c1b9, noise=0.5, rough=0.92, density=0.9),
    'anchor': dict(col=0x2a2b2c, rough=0.8, density=0.4),
    'pallet': dict(col=0x6f553b, col2=0x584330, noise=0.25, rough=0.85, density=0.9),
    'palletend': dict(col=0x5a4430, col2=0x4b3828, noise=0.2, rough=0.9, density=0.6),
    'timber': dict(col=0x8a6a4a, col2=0x76583b, noise=0.3, rough=0.8, density=0.9),
    'black': dict(col=0x202124, rough=0.45, metal=0.55, density=0.5),
    'ties': dict(col=0x34456a, rough=0.55, tile=dict(pu=1.0, pv=1.0)),
}
reset(); fk.define_roles(ROLES)
fb = FB('kpsquare')
rng = random.Random(44)

# ------------------------------------------------------------------ helpers
def unit(a, b): l = math.hypot(b[0] - a[0], b[1] - a[1]); return ((b[0] - a[0]) / l, (b[1] - a[1]) / l)
def length(a, b): return math.hypot(b[0] - a[0], b[1] - a[1])
def rect(x0, x1, z0, z1): return ccw([(x0, z0), (x1, z0), (x1, z1), (x0, z1)])
def crect(x0, x1, z0, z1, c):
    """Rectangle with its corners chamfered by c (8 points, ccw)."""
    return ccw([(x0 + c, z0), (x1 - c, z0), (x1, z0 + c), (x1, z1 - c), (x1 - c, z1), (x0 + c, z1), (x0, z1 - c), (x0, z0 + c)])

def cprism(P, y0, y1, role, c=0.02, top=True, bottom=False):
    """Prism with a chamfer c round its top edge (catches the light like a bevel)."""
    fb.walls(P, y0, y1 - c, role)
    if top:
        I = offset(P, -c)
        for i in range(len(P)):
            j = (i + 1) % len(P); a, b, ai, bi = P[i], P[j], I[i], I[j]; n = normal_of(a, b)
            fb.face([(a[0], y1 - c, a[1]), (b[0], y1 - c, b[1]), (bi[0], y1, bi[1]), (ai[0], y1, ai[1])], [(0, 0), (1, 0), (1, c), (0, c)], role, (n[0], 1, n[1]))
        fb.cap(I, y1, role)
    if bottom: fb.cap(P, y0, role, up=False)

def cbox(x0, x1, y0, y1, z0, z1, role, c=0.015, bottom=False):
    cprism(crect(x0, x1, z0, z1, c), y0, y1, role, c, bottom=bottom)

def tube(pts, w, role):
    """Chain of square bars through game points."""
    for p, q in zip(pts, pts[1:]): fb.beam(p, q, w, w, role)

def catenary(a, b, sag, n):
    """n + 1 points from a to b (game x, y, z) hanging `sag` metres at mid-span (parabola)."""
    return [(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), a[2] + (b[2] - a[2]) * t) for t in (k / n for k in range(n + 1))]

# ================================================================== the tie canopy
H = 8.6                                                          # pillar top
PER = [(-17.0, -14.0), (-10.2, -14.3), (-3.4, -14.0), (3.5, -14.2), (10.3, -13.9), (17.0, -14.0),
       (17.2, -7.0), (16.9, 0.2), (17.1, 7.1),
       (17.0, 14.0), (10.0, 14.2), (3.1, 13.9), (-3.6, 14.1), (-10.4, 13.8), (-17.0, 14.0),
       (-17.2, 7.0), (-16.9, -0.1), (-17.1, -7.0)]               # perimeter, clockwise in plan from the north-west corner (x east, z south)
INNER = [(-6.2, -0.8), (6.4, 1.2)]
PILLARS = PER + INNER
LIGHTS = [1, 4, 6, 8, 10, 13, 15, 17]                            # perimeter pillars with a floodlight facing the middle
HOOP = 5                                                         # the north-east corner pillar carries the board

def hnet(x, z):
    """Height of the net: up at the pillar tops, sagging between them."""
    d = min(math.hypot(x - px, z - pz) for px, pz in PILLARS)
    return H - 0.12 - min(1.25, 0.055 * d ** 1.4)

def pillar(px, pz, i):
    s = 0.21; c = 0.03
    with fb.at(px, 0, pz):
        with fb.detail(2): cbox(-0.48, 0.48, -0.02, 0.06, -0.48, 0.48, 'footing', 0.015)       # concrete collar flush with the paving
        cbox(-0.3, 0.3, 0.06, 0.085, -0.3, 0.3, 'plate', 0.006)
        with fb.detail(1):
            for bx in (-0.22, 0.22):
                for bz in (-0.22, 0.22): fb.cyl(bx, bz, 0.022, 0.085, 0.13, 'plate', 6)
        P = crect(-s, s, -s, s, c); fb.walls(P, 0.085, H - 0.02, 'pillar')
        cbox(-s - 0.02, s + 0.02, H - 0.02, H + 0.01, -s - 0.02, s + 0.02, 'plate', 0.006)
        with fb.detail(1):                                        # cable eye on the cap
            fb.beam((-0.06, H + 0.01, 0), (-0.06, H + 0.09, 0), 0.03, 0.02, 'steel'); fb.beam((0.06, H + 0.01, 0), (0.06, H + 0.09, 0), 0.03, 0.02, 'steel')
            fb.beam((-0.07, H + 0.09, 0), (0.07, H + 0.09, 0), 0.03, 0.02, 'steel')

def obox(c, ex, ey, ez, role, roles=None):
    """Box round centre c with half-axis vectors ex, ey, ez (game coords); roles: {'+y': role, ...} per face."""
    roles = roles or {}
    V = lambda i, j, k: tuple(c[n] + i * ex[n] + j * ey[n] + k * ez[n] for n in range(3))
    for ax, (u, w) in (('x', ('y', 'z')), ('y', ('z', 'x')), ('z', ('x', 'y'))):
        for sg in (1, -1):
            pts = []
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                d = {ax: sg, u: a, w: b}; pts.append(V(d['x'], d['y'], d['z']))
            nv = {'x': ex, 'y': ey, 'z': ez}[ax]
            fb.face(pts, [(0, 0), (1, 0), (1, 1), (0, 1)], roles.get(('+' if sg > 0 else '-') + ax, role), tuple(sg * q for q in nv))

def floodlight(px, pz):
    """LED floodlight on a short arm from the inner face of the pillar, tilted 38 degrees down into the square."""
    ang = math.atan2(-px, -pz); y = 7.25
    with fb.at(px, 0, pz, ang):                                   # local +z points to the middle
        with fb.detail(2):
            fb.beam((0, y, 0.2), (0, y, 0.46), 0.06, 0.06, 'lampbody')
            t = math.radians(38); cz, sy = math.cos(t), math.sin(t)
            obox((0, y - 0.1 * sy, 0.46 + 0.1 * cz + 0.03), (0.21, 0, 0), (0, 0.035 * cz, 0.035 * sy), (0, -0.14 * sy, 0.14 * cz), 'lampbody', {'-y': 'lamp'})

def hoop_board(px, pz):
    """White board high on the pillar, facing the middle; red rim and a white net; two arms back to the pillar."""
    ang = math.atan2(-px, -pz)
    with fb.at(px, 0, pz, ang):
        zb = 0.62; y0, y1 = 6.0, 7.05; hw = 0.9
        cbox(-hw, hw, y0, y1, zb, zb + 0.04, 'board', 0.008, bottom=True)
        with fb.detail(2):                                        # black border and the shooter's square, painted (a hair proud of the face)
            zf = zb + 0.042
            def line(x0, x1, ya, yb): fb.face([(x0, ya, zf), (x1, ya, zf), (x1, yb, zf), (x0, yb, zf)], [(0, 0), (1, 0), (1, 1), (0, 1)], 'boardline', (0, 0, 1))
            line(-hw + 0.03, hw - 0.03, y0 + 0.03, y0 + 0.08); line(-hw + 0.03, hw - 0.03, y1 - 0.08, y1 - 0.03)
            line(-hw + 0.03, -hw + 0.08, y0 + 0.08, y1 - 0.08); line(hw - 0.08, hw - 0.03, y0 + 0.08, y1 - 0.08)
            line(-0.3, 0.3, y0 + 0.15, y0 + 0.2); line(-0.3, 0.3, y0 + 0.6, y0 + 0.65); line(-0.3, -0.25, y0 + 0.2, y0 + 0.6); line(0.25, 0.3, y0 + 0.2, y0 + 0.6)
        with fb.detail(2):
            for x in (-0.45, 0.45):
                fb.beam((x * 0.4, y0 + 0.25, 0.2), (x, y0 + 0.25, zb), 0.06, 0.06, 'black'); fb.beam((x * 0.4, y1 - 0.2, 0.2), (x, y1 - 0.2, zb), 0.06, 0.06, 'black')
        # rim: ring of 12 bars, radius 0.23, 0.15 off the board; bracket
        yr = y0 + 0.15; zc = zb + 0.04 + 0.15 + 0.23
        ring = [(0.23 * math.sin(2 * PI * k / 12), yr, zc + 0.23 * math.cos(2 * PI * k / 12)) for k in range(13)]
        tube(ring, 0.02, 'rim')
        fb.beam((0, yr, zb + 0.04), (0, yr, zc - 0.23), 0.12, 0.02, 'rim')
        with fb.detail(1):                                        # net: eight cords tapering down 0.4 m
            for k in range(8):
                a = 2 * PI * (k + 0.5) / 8
                fb.beam((0.23 * math.sin(a), yr - 0.01, zc + 0.23 * math.cos(a)), (0.13 * math.sin(a), yr - 0.42, zc + 0.13 * math.cos(a)), 0.012, 0.012, 'hoopnet')
            low = [(0.15 * math.sin(2 * PI * k / 8), yr - 0.3, zc + 0.15 * math.cos(2 * PI * k / 8)) for k in range(9)]
            tube(low, 0.012, 'hoopnet')

def cables():
    """Perimeter loop over the pillar tops; from each inner pillar cables fan out to the perimeter (as on photo ties-1); a cross cable."""
    top = lambda p: (p[0], H + 0.07, p[1])
    with fb.detail(2):
        for i in range(len(PER)):
            a, b = PER[i], PER[(i + 1) % len(PER)]
            tube(catenary(top(a), top(b), 0.22, 6), 0.026, 'steel')
    with fb.detail(1):
        fans = {0: [0, 2, 15, 16, 17, 13], 1: [3, 5, 6, 7, 8, 10]}
        for k, targets in fans.items():
            for t in targets: tube(catenary(top(INNER[k]), top(PER[t]), 0.45, 8), 0.022, 'steel')
        tube(catenary(top(INNER[0]), top(INNER[1]), 0.5, 8), 0.022, 'steel')
        for a, b in ((PER[0], PER[9]), (PER[5], PER[14])):          # the two long diagonals that carry the net
            tube(catenary(top(a), top(b), 0.8, 14), 0.02, 'steel')

def net():
    """Coarse rope net (1.5 m mesh) inside the perimeter, following the sag: flat 2 cm ribbons, LOD0 only."""
    xs = [p[0] for p in PER]; zs = [p[1] for p in PER]
    P = PER[::-1]                                                 # ccw
    def inside(x, z):
        c = False
        for i in range(len(P)):
            a, b = P[i], P[i - 1]
            if (a[1] > z) != (b[1] > z) and x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]: c = not c
        return c
    w = 0.005; step = 0.75
    with fb.detail(1):
        for axis in (0, 1):
            lo, hi = (min(zs), max(zs)) if axis == 0 else (min(xs), max(xs))
            a0, a1 = (min(xs), max(xs)) if axis == 0 else (min(zs), max(zs))
            k = lo + 1.5
            while k < hi - 0.5:
                t = a0
                while t < a1:
                    t2 = min(a1, t + step)
                    p = (t, k) if axis == 0 else (k, t); q = (t2, k) if axis == 0 else (k, t2)
                    if inside(*p) and inside(*q):
                        yp, yq = hnet(*p), hnet(*q)
                        if axis == 0: pts = [(p[0], yp, p[1] - w), (q[0], yq, q[1] - w), (q[0], yq, q[1] + w), (p[0], yp, p[1] + w)]
                        else: pts = [(p[0] - w, yp, p[1]), (q[0] - w, yq, q[1]), (q[0] + w, yq, q[1]), (p[0] + w, yp, p[1])]
                        fb.face(pts, [(0, 0), (1, 0), (1, 0.02), (0, 0.02)], 'net', (0, -1, 0))
                    t = t2
                k += 1.5

# ---- ties
NCOL = 32                                                         # palette columns: 0..23 cool (navy, blue, grey, silver, white), 24..31 red
RED0 = 24
def tie_uv(col, f):
    """UV of a point across a tie (f in 0..1) in palette column `col`, v set by the caller."""
    return (col + 0.08 + 0.84 * f) / NCOL

def tie(x, y, z, L, wk, wb, yaw, lean, col):
    """One necktie hanging from (x, y, z): knot end wk wide, blade wb, pointed tip; 3 triangles; v 1 at the knot, 0 at the tip."""
    c, s = math.cos(yaw), math.sin(yaw); tl = math.sin(lean)
    def P(u, d): return (x + c * u + s * tl * d, y - d, z - s * u + c * tl * d)
    tip = wb * 0.55
    pts = [P(-wk / 2, 0), P(wk / 2, 0), P(wb / 2, L - tip), P(0, L), P(-wb / 2, L - tip)]
    uvs = [(tie_uv(col, 0.5 - wk / wb / 2), 1), (tie_uv(col, 0.5 + wk / wb / 2), 1), (tie_uv(col, 1), tip / L * 0.6), (tie_uv(col, 0.5), 0), (tie_uv(col, 0), tip / L * 0.6)]
    fb.face(pts, uvs, 'ties', (s, 0, c))

def card(p0, p1, y, L, col0, ncol, nrm):
    """Stand-in for a run of ties along p0 -> p1 (plan), hanging from y, L long; spans `ncol` palette columns from col0."""
    u0, u1 = col0 / NCOL + 0.04 / NCOL, (col0 + ncol) / NCOL - 0.04 / NCOL
    pts = [(p0[0], y, p0[1]), (p1[0], y, p1[1]), (p1[0], y - L, p1[1]), (p0[0], y - L, p0[1])]
    fb.face(pts, [(u0, 1), (u1, 1), (u1, 0.12), (u0, 0.12)], 'ties', nrm)

def red_weight(x, z):
    """How red the band is here: the east side and the east half of the south side (photo ties-1: the red band hangs on one side)."""
    a = math.atan2(z, x)                                          # 0 = east, +pi/2 = south
    d = abs((a - 0.55 + PI) % (2 * PI) - PI)
    return max(0.0, min(1.0, (1.05 - d) / 0.35))

def ties():
    P = ccw(PER)                                                  # ccw for offset (inward = negative)
    n_ties = 0
    for k in range(10):
        line = offset(P, -(0.3 + 0.5 * k))
        run = []
        for i in range(len(line)):
            a, b = line[i], line[(i + 1) % len(line)]; L = length(a, b); t = unit(a, b); nrm = normal_of(a, b)
            s = rng.uniform(0, 0.08)
            while s < L:
                j = rng.uniform(-0.12, 0.12)
                x, z = a[0] + t[0] * s + nrm[0] * j, a[1] + t[1] * s + nrm[1] * j
                rw = red_weight(x, z)
                red = rng.random() < (0.86 * rw + 0.025)
                if red: col = RED0 + rng.randrange(8) if rng.random() > 0.1 else rng.choice([8, 9, 14])
                else: col = rng.choice([0, 0, 1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 0, 2, 5, 8, 9, 12])
                Lt = min(1.45, max(0.55, rng.triangular(0.55, 1.48, 1.3)))
                wb = rng.uniform(0.07, 0.092); wk = wb * rng.uniform(0.42, 0.5)
                yaw = math.atan2(nrm[0], nrm[1]) + rng.uniform(-0.7, 0.7)
                y = hnet(x, z) - 0.03
                run.append((x, y, z, Lt, col, (t, nrm)))
                with fb.detail(1): tie(x, y, z, Lt, wk, wb, yaw, rng.uniform(-0.09, 0.09), col)
                n_ties += 1
                s += rng.uniform(0.08, 0.15)
        # far stand-ins: runs of 4 (LOD1 only, detail 4) and 12 (LOD2 only, detail 5)
        for g, det in ((4, 4), (12, 5)):
            for i0 in range(0, len(run) - 1, g):
                grp = run[i0:i0 + g]
                if len(grp) < 2: continue
                p0, p1 = (grp[0][0], grp[0][2]), (grp[-1][0], grp[-1][2])
                if length(p0, p1) > 0.18 * g * 1.6: continue          # a corner falls inside: skip, neighbours cover it
                tt = unit(p0, p1); p0 = (p0[0] - tt[0] * 0.04, p0[1] - tt[1] * 0.04); p1 = (p1[0] + tt[0] * 0.04, p1[1] + tt[1] * 0.04)
                y = sum(r[1] for r in grp) / len(grp); Lm = sum(r[3] for r in grp) / len(grp) * 0.9
                reds = sum(1 for r in grp if r[4] >= RED0)
                col0 = (RED0 if reds * 2 > len(grp) else rng.randrange(0, 24 - g + 1 if g < 24 else 1)) if g == 4 else (RED0 - 4 if reds * 2 > len(grp) else rng.randrange(0, 12))
                if g == 4 and col0 >= RED0: col0 = RED0 + rng.choice([0, 4])
                with fb.detail(det): card(p0, p1, y, Lm, col0, g, (-tt[1], 0, tt[0]))
    log('ties', n_ties)

def build_canopy():
    for i, (px, pz) in enumerate(PILLARS): pillar(px, pz, i)
    for i in LIGHTS: floodlight(*PER[i])
    hoop_board(*PER[HOOP])
    cables(); net(); ties()

# ================================================================== concrete pyramid seats
def hip_block(x, z, ang, L, W, e, r, c=0.03, anchors=True):
    """Concrete block L x W (x along L) with vertical walls to e and a hip top up to a ridge at r; corners chamfered by c."""
    with fb.at(x, 0, z, ang):
        P = crect(-L / 2, L / 2, -W / 2, W / 2, c)
        fb.walls(P, 0.0, e, 'conc')
        rl = max(0.0, L / 2 - W / 2 * 0.95)
        R = {1: (rl, r, 0.0), -1: (-rl, r, 0.0)}
        for i in range(len(P)):
            a, b = P[i], P[(i + 1) % len(P)]; n = normal_of(a, b)
            ea, eb = (1 if a[0] > 0 else -1), (1 if b[0] > 0 else -1)
            A, B = (a[0], e, a[1]), (b[0], e, b[1])
            if ea == eb: fb.face([A, B, R[ea]], [(0, 0), (1, 0), (0.5, 0.5)], 'conc', (n[0], 0.9, n[1]))
            else: fb.face([A, B, R[eb], R[ea]], [(0, 0), (1, 0), (1, 0.5), (0, 0.5)], 'conc', (n[0], 0.9, n[1]))
        with fb.detail(1):                                        # casting joint across the middle of the long sides (the blocks are cast in two halves)
            for sz, nz in ((-W / 2 - 0.003, -1), (W / 2 + 0.003, 1)):
                fb.face([(-0.006, 0.02, sz), (0.006, 0.02, sz), (0.006, e - 0.01, sz), (-0.006, e - 0.01, sz)], [(0, 0), (1, 0), (1, 1), (0, 1)], 'anchor', (0, 0, nz))
        if anchors:                                               # small dark lifting anchors near the foot of the long sides
            with fb.detail(1):
                for sx in (-L / 2 + 0.18, L / 2 - 0.18):
                    for sz, nz in ((-W / 2 - 0.003, -1), (W / 2 + 0.003, 1)):
                        fb.face([(sx - 0.035, 0.06, sz), (sx + 0.035, 0.06, sz), (sx + 0.035, 0.13, sz), (sx - 0.035, 0.13, sz)], [(0, 0), (1, 0), (1, 1), (0, 1)], 'anchor', (0, 0, nz))

def pyramid_star():
    """Four arms (hip-topped blocks pointing out) round a square pyramid in the middle."""
    hw = 0.62; r0 = 0.7
    for k in range(4):
        a = PI / 2 * k + PI / 4
        with fb.at(0, 0, 0, a): hip_block(r0 + 0.65, 0, 0, 1.3, 1.24, 0.45, 0.72)
    # centre pyramid: base square across the arm roots, apex 0.95
    s = r0 + 0.02; e = 0.45
    Q = [(s, 0), (0, s), (-s, 0), (0, -s)]
    for i in range(4):
        a, b = Q[i], Q[(i + 1) % 4]
        fb.face([(a[0], 0, a[1]), (b[0], 0, b[1]), (b[0], e, b[1]), (a[0], e, a[1])], [(0, 0), (1, 0), (1, e), (0, e)], 'conc', ((a[0] + b[0]), 0, (a[1] + b[1])))
        fb.face([(a[0], e, a[1]), (b[0], e, b[1]), (0, 0.95, 0)], [(0, 0), (1, 0), (0.5, 0.5)], 'conc', ((a[0] + b[0]), 0.8, (a[1] + b[1])))

def pyramid_pair():
    hip_block(-0.92, 0.0, math.radians(4), 1.85, 1.3, 0.45, 0.8)
    hip_block(0.92, 0.05, math.radians(-4), 1.85, 1.3, 0.45, 0.8)

def pyramid_single():
    hip_block(0, 0, 0, 2.1, 1.3, 0.45, 0.8)

# ================================================================== pallets, picnic table, rail
def eur_pallet(y, flip=False):
    """EUR pallet 1.2 x 0.8 x 0.144 at height y: 5 top boards along x, 3 cross boards, 9 blocks, 3 bottom boards."""
    with fb.detail(1):
        for zc, w in ((-0.3275, 0.145), (-0.17, 0.1), (0.0, 0.145), (0.17, 0.1), (0.3275, 0.145)):
            fb.box(-0.6, 0.6, y + 0.122, y + 0.144, zc - w / 2, zc + w / 2, 'pallet')
        for xc in (-0.5275, 0.0, 0.5275):
            fb.box(xc - 0.0725, xc + 0.0725, y + 0.1, y + 0.122, -0.4, 0.4, 'pallet')
            for zc in (-0.3275, 0.0, 0.3275): fb.box(xc - 0.0725, xc + 0.0725, y + 0.022, y + 0.1, zc - 0.05 if zc == 0 else zc - 0.0725, zc + 0.05 if zc == 0 else zc + 0.0725, 'palletend')
        for zc in (-0.3275, 0.0, 0.3275): fb.box(-0.6, 0.6, y, y + 0.022, zc - 0.0725, zc + 0.0725, 'pallet', bottom=False)
    with fb.detail(3):                                           # far LODs: one block per pallet (detail 3 is dropped from LOD0 only)
        cbox(-0.6, 0.6, y, y + 0.144, -0.4, 0.4, 'pallet', 0.004)

def pallet_stack(x, z, ang, n=2):
    with fb.at(x, 0, z, ang):
        for k in range(n): eur_pallet(0.144 * k)

def picnic():
    with fb.detail(1):
        for zc in (-0.28, -0.14, 0.0, 0.14, 0.28): cbox(-0.9, 0.9, 0.72, 0.76, zc - 0.065, zc + 0.065, 'timber', 0.006)
        for sz in (-1, 1):
            for zc in (0.62, 0.76): cbox(-0.9, 0.9, 0.42, 0.46, sz * zc - 0.065, sz * zc + 0.065, 'timber', 0.006)
        for x in (-0.65, 0.65):
            fb.beam((x, 0.0, -0.62), (x, 0.72, -0.12), 0.05, 0.12, 'timber'); fb.beam((x, 0.0, 0.62), (x, 0.72, 0.12), 0.05, 0.12, 'timber')
            fb.beam((x, 0.4, -0.86), (x, 0.4, 0.86), 0.05, 0.12, 'timber'); fb.beam((x, 0.68, -0.36), (x, 0.68, 0.36), 0.05, 0.08, 'timber')
    with fb.detail(3):
        fb.box(-0.9, 0.9, 0.62, 0.76, -0.36, 0.36, 'timber'); fb.box(-0.9, 0.9, 0.3, 0.46, -0.84, -0.54, 'timber'); fb.box(-0.9, 0.9, 0.3, 0.46, 0.54, 0.84, 'timber')

def rail():
    fb.beam((-2.1, 0.36, 0), (2.1, 0.36, 0), 0.05, 0.05, 'black')
    for x in (-1.8, 0.0, 1.8):
        fb.beam((x, 0.02, 0), (x, 0.335, 0), 0.05, 0.05, 'black'); fb.box(x - 0.06, x + 0.06, 0.0, 0.02, -0.28, 0.28, 'black')
        with fb.detail(1): fb.beam((x, 0.02, -0.25), (x, 0.3, 0), 0.03, 0.03, 'black'); fb.beam((x, 0.02, 0.25), (x, 0.3, 0), 0.03, 0.03, 'black')

# ================================================================== build: pieces apart in space for the bake, each moved to its own origin in the GLB
PIECES = [('kp_canopy', (0.0, 0.0, 0.0))]
def piece(name, x, fn):
    i = len(PIECES); PIECES.append((name, (x, 0.0, 0.0)))
    with fb.part(i):
        with fb.at(x, 0, 0): fn()

with fb.part(0): build_canopy()
piece('kp_pyramid_a', 40.0, pyramid_star)
piece('kp_pyramid_b', 47.0, pyramid_pair)
piece('kp_pyramid_c', 53.0, pyramid_single)
piece('kp_pallet', 58.0, lambda: pallet_stack(0, 0, 0))
piece('kp_pallet_wide', 62.0, lambda: (pallet_stack(-0.4, 0, PI / 2), pallet_stack(0.4, 0, PI / 2)))
piece('kp_picnic', 67.0, picnic)
piece('kp_rail', 73.0, rail)

# ------------------------------------------------------------------ the tie palette (numpy): 32 columns, 16 x 512 px each
def tie_palette(folder, name, cw=16, ph=512):
    g = np.random.default_rng(7)
    W = cw * NCOL; col = np.zeros((ph, W, 3)); rough = np.zeros((ph, W)); hgt = np.zeros((ph, W))
    v = (np.arange(ph)[::-1] + 0.5) / ph * 1.45                   # metres from the tip (row 0 = top of the image = v 1 = knot)
    designs = [  # base, second colour, pattern
        (0x1d2741, 0x6f8fc4, 'stripe'), (0x22304f, None, 'plain'), (0x2c4377, 0xc9ced6, 'stripe'), (0x3b5b9a, None, 'plain'), (0x1a2a52, 0xb0b8c4, 'dots'),
        (0x5e7b99, 0x2a3a58, 'stripe'), (0x9cb5cf, None, 'plain'), (0x7f9ab8, 0xdde4ec, 'check'), (0xe7e7e2, 0x9aa7b8, 'stripe'), (0xd8d6d0, None, 'plain'),
        (0xb8bcc2, 0x6d7480, 'stripe'), (0xa9adb4, None, 'plain'), (0x787d86, 0x3d434c, 'check'), (0x41464e, None, 'plain'), (0xc7ccd3, 0x2c3b5c, 'dots'),
        (0x2d5260, 0x9fb4bb, 'stripe'), (0x56606d, None, 'plain'), (0x8b88a1, 0x4d4a66, 'stripe'), (0x1c1d20, 0x777a80, 'stripe'), (0x415a86, 0xe2e3e6, 'dots'),
        (0xbca47c, 0x6b5640, 'stripe'), (0x6b5442, None, 'plain'), (0x314a73, 0x8f1f2c, 'stripe'), (0xf0efeb, 0xb6bcc6, 'check'),
        (0xb3262b, None, 'plain'), (0x7a1d29, 0xc89a62, 'stripe'), (0x9b1b2c, 0xe5d9d6, 'dots'), (0xd77d8f, None, 'plain'), (0xbf5468, 0x6f1d2a, 'stripe'),
        (0xc23a2f, 0xeeeae4, 'stripe'), (0x5f1822, 0xa83a46, 'check'), (0xd0453a, None, 'plain'),
    ]
    for c, (base, sec, pat) in enumerate(designs):
        x0 = c * cw; u = (np.arange(cw) + 0.5) / cw * 0.09
        U, Vm = np.meshgrid(u, v)
        b = rgb(base)[None, None] * np.ones((ph, cw, 1)); m = np.zeros((ph, cw))
        if pat == 'stripe':
            per = g.uniform(0.028, 0.05); m = ((U + Vm) % per) < per * g.uniform(0.18, 0.35)
        elif pat == 'dots':
            per = 0.022; du = (U % per) - per / 2; dv = ((Vm + (np.floor(U / per) % 2) * per / 2) % per) - per / 2; m = du * du + dv * dv < (per * 0.22) ** 2
        elif pat == 'check':
            per = 0.012; m = ((np.floor(U / per) + np.floor(Vm / per)) % 2) == 0
        if sec is not None: b = np.where(m[..., None], rgb(sec)[None, None], b)
        sheen = 0.9 + 0.18 * np.exp(-((U - 0.045) / 0.03) ** 2)        # silk: a soft highlight down the middle
        fade = 0.94 + 0.06 * g.random()
        col[:, x0:x0 + cw] = b * (sheen * fade)[..., None]
        rough[:, x0:x0 + cw] = 0.5 if pat != 'check' else 0.65
        hgt[:, x0:x0 + cw] = -((U - 0.045) / 0.045) ** 2 * 0.4 + m * 0.05
    knot = v > 1.36                                               # the knot end is darker where it folds over the rope
    col[knot] *= 0.72
    orm = np.zeros((ph, W, 3)); orm[..., 0] = 1.0; orm[..., 1] = rough; orm[..., 2] = 0.0
    paths = {k: os.path.join(folder, f'{name}_{k}.png') for k in ('col', 'nrm', 'orm')}
    _save(paths['col'], np.clip(col, 0, 1)); _save(paths['nrm'], _normal_from_height(hgt, 1.2), colour=False); _save(paths['orm'], orm, colour=False)
    return paths

tiles = {}
if FULL: tiles['ties'] = dict(paths=tie_palette(WORK, 'ties'))

VIEWS = {
    'ties1': ((-13.5, 1.6, 11.0), (2.0, 6.0, -4.0), 16),          # Street View ties-1: from inside the south-west corner across the square
    'ties2': ((9.0, 1.5, -10.5), (-6.0, 6.5, 4.0), 14),           # ties-2: under the band near the hoop pillar, looking south-west
    'outside': ((-38.0, 1.7, 22.0), (0.0, 5.0, 0.0), 28),
    'game': ((45.0, 34.0, 40.0), (0.0, 4.0, 0.0), 30),            # from a tower floor about 60 m away
    'aerial': ((0.01, 90.0, 0.0), (0.0, 0.0, 0.0), 40),
    'props': ((56.5, 12.0, 20.0), (56.5, 0.2, 0.0), 18),
    'seats': ((44.0, 2.2, 6.5), (43.5, 0.4, 0.0), 24),
    'hoop': ((7.0, 4.5, -6.0), (17.0, 6.6, -14.0), 30),
}
fk.assemble('kpsquare', fb, OUT, argv, size=2048, tiles=tiles, views=VIEWS, lods=((1, 5), (1, 2, 4)), drop0=(3, 4, 5), pieces=PIECES, double=('ties',))

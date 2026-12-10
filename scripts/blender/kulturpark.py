"""Kasarne Kulturpark, Kosice (S0006 10, brief S0005 12): the renovated barracks park round the Kulturpark plot, one Draco GLB with three LODs:

    Blender -b --factory-startup -P scripts/blender/kulturpark.py -- assets/levels/kosice/kulturpark.glb [--stage geom] [--previews <dir>] [--lods] [--drop delta,november,seats,fence-ne,canopy]

--drop leaves out parts that S0006 44 rebuilds as separate pieces (kulturpark-halls.py: kp_streets is the real Delta, a mirror pavilion;
kulturpark-square.py: the pyramid seats and the tie canopy): `seats` the seat blocks, `canopy` the benches and young trees that stand under the tie canopy,
`fence-ne` the low street fence along Mlynarska (it ran over the carriageway; the real square is open to that street). The default build is unchanged.

Frame: the city frame of js/landmarks (x east, z south, metres from the Kosice site 48.72100 N, 21.25755 E). The GLB origin is ORIGIN and it has
no rotation; everything stands on y = 0 (the ground round a plot is flat). Layout from OpenStreetMap (data (c) OpenStreetMap contributors, ODbL):
park 52314204, Charlie 50178518 (four-storey exhibition hall, Steelpark), Delta 50178482 and November 50178604 (single-storey halls), Uniform
366047069 (the mirror pavilion by the Kilo car park ramp), the basketball pitch 1178172133, the eight 8 x 8 m stages (amenity=theatre, stage:
Victor, Juliet, Romeo, Golf, Tango, Whiskey, Sierra, India), the flower beds 576071670 / 576071673 / 651112127, the benches (amenity=bench nodes),
the inner fences 336446768-336446774 and 981624771 with their gates, the park outline along Kukucinova and Rastislavova (the low street fence).
The park grid (halls, stages, beds, pitch) is turned TH = 10.7 degrees: its u axis runs ENE.
References (ticket S0006 10 Comments): the developer's photos ref/photo-kulturpark-barracks / -court / -square (S0005 12) and Wikimedia Commons
"Kasarne-Kulturpark - panoramio" (1)-(5), "Kulturpark Kasarne Kosice 2013", "KulturparkKosice", "Podvecer v Kulturparku Kasarne", "Kasarne -
panorama": white plaster, rusticated ground floor under a cordon, segmental-arch windows with dark frames and hood mouldings, pilaster strips,
black standing-seam roofs, black metal canopies on brackets, black gutters and downpipes; the halls painted with huge grey letters; a mirror-clad
pavilion with big white letters; faceted grey concrete seat blocks; low reddish timber stages; white conical flower pots on gravel; a dark court
with pink and white lines and black goosenecked hoops; galvanised bar fences; black bollard-and-rail fence along the street.
All lettering is our own neutral text ("CULTURE", "ARTS", "info").
"""
import os, sys, math, tempfile, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
import numpy as np
import facadekit as fk
from facadekit import FB, ccw, offset, normal_of, rgb, _grid, _pernoise, _normal_from_height
from lib import cli, log
from pipeline import _save

argv = cli(); OUT = argv[0] if argv and not argv[0].startswith('--') else '/tmp/kulturpark.glb'
def opt(k, d): return argv[argv.index(k) + 1] if k in argv else d
FULL = opt('--stage', 'full') == 'full'
WORK = os.path.join(tempfile.gettempdir(), 'kulturpark_tex'); os.makedirs(WORK, exist_ok=True)
PI = math.pi
ORIGIN = (-100.0, 760.0)                       # city frame; the game places the GLB here
OX, OZ = ORIGIN
TH = math.radians(10.7)                        # the park grid
PAD = (-58.8, 719.1)                           # the Kulturpark plot site (js/levels.ts) in the city frame: props keep 26 m clear of it

# ------------------------------------------------------------------ OpenStreetMap (city frame, 2026-12-08)
CHARLIE = [(-153.0, 774.9), (-147.1, 806.1), (-163.8, 809.5), (-169.8, 778.1)]
DELTA = [(-124.0, 760.8), (-122.5, 769.0), (-138.4, 772.0), (-140.0, 763.8)]
NOVEMBER = [(-107.9, 717.2), (-106.4, 725.4), (-122.4, 728.4), (-123.9, 720.2)]
UNIFORM = [(-49.9, 722.2), (-48.7, 729.0), (-46.9, 738.3), (-38.7, 736.6), (-39.5, 732.4), (-41.8, 720.6)]
COURT = [(-132.9, 734.3), (-128.5, 756.9), (-113.2, 753.9), (-117.6, 731.4)]
YENKEE = [(-191.3, 749.3), (-188.3, 765.3), (-156.8, 759.3), (-159.9, 743.2)]
FOUNTAIN = [(-150.8, 749.7), (-149.4, 757.6), (-141.6, 756.1), (-142.9, 748.3)]
DECKS = {
    'victor': [(-75.1, 719.0), (-73.6, 726.9), (-65.8, 725.4), (-67.3, 717.6)], 'juliet': [(-103.6, 740.8), (-111.3, 742.2), (-112.8, 734.4), (-105.1, 732.9)],
    'romeo': [(-133.5, 754.6), (-141.6, 756.1), (-142.9, 748.3), (-134.9, 746.8)], 'golf': [(-123.0, 809.7), (-124.4, 801.8), (-116.6, 800.3), (-115.1, 808.2)],
    'tango': [(-185.4, 780.8), (-193.2, 782.3), (-194.7, 774.4), (-186.8, 773.0)], 'whiskey': [(-164.1, 850.1), (-171.9, 851.6), (-173.4, 843.8), (-165.6, 842.3)],
    'sierra': [(-119.1, 874.0), (-120.6, 865.8), (-112.5, 864.3), (-110.9, 872.5)], 'india': [(-24.8, 856.2), (-26.3, 848.3), (-18.5, 846.8), (-17.0, 854.7)],
}
BEDS = [[(-105.1, 732.9), (-97.2, 731.4), (-95.7, 739.3), (-103.6, 740.8)], [(-186.8, 773.0), (-179.0, 771.5), (-177.6, 779.3), (-185.4, 780.8)],
        [(-162.6, 858.0), (-170.5, 859.5), (-171.9, 851.6), (-164.1, 850.1)]]
BENCHES = [(-186.6, 752.6), (-185.1, 760.5), (-143.8, 767.8), (-114.9, 737.9), (-132.3, 741.4), (-130.9, 749.4), (-113.4, 746.1), (-98.5, 714.2), (-85.7, 749.7),
           (-138.1, 751.3), (-108.2, 737.5), (-70.4, 722.1), (-189.8, 777.5), (-168.7, 846.7), (-158.9, 848.4), (-171.9, 829.5), (-173.1, 823.3), (-176.2, 807.9),
           (-177.8, 799.8), (-161.6, 756.0), (-163.1, 748.1), (-169.5, 757.6), (-170.9, 749.6), (-177.6, 759.1), (-179.0, 751.1), (-201.5, 749.5), (-94.1, 713.3),
           (-88.6, 712.8), (-84.7, 712.7), (-88.0, 738.1), (-80.3, 736.7), (-78.3, 747.9), (-72.8, 735.1), (-70.4, 746.3)]
# inner fences (galvanised vertical bars) and their gates: (line, height, [(gate x, z, open?)])
FENCES = [
    ([(-153.0, 774.9), (-149.9, 774.4), (-146.9, 773.8), (-138.4, 772.2)], 1.6, [(-149.9, 774.4, True)]),
    ([(-122.4, 769.2), (-112.8, 767.3), (-109.3, 766.6), (-106.3, 766.1)], 1.6, [(-109.3, 766.6, True)]),
    ([(-163.8, 809.5), (-161.8, 819.8), (-159.8, 830.4)], 1.6, [(-161.8, 819.8, False)]),
    ([(-52.4, 755.8), (-48.1, 754.9), (-43.9, 754.1), (-43.8, 755.0), (-36.1, 753.5), (-30.8, 752.5), (-23.0, 751.1)], 1.6, [(-48.1, 754.9, False)]),
    ([(-14.3, 749.4), (-7.1, 748.0), (-4.9, 747.6)], 1.6, [(-7.1, 748.0, False)]),
    ([(-4.9, 747.6), (-9.2, 724.8)], 2.0, []),
]
# the low street fence round the park (black posts and a rail, c. 1 m): along the inner edge of the angle parking on Kukucinova, along Kukucinova
# east of the junction, along Rastislavova; gaps (x, z, width) where footways and service roads come in, with a swing gate in each footway gap
PERIM = [
    ([(-198.2, 741.9), (-105.0, 708.0)], [(-135.4, 719.0, 3.0, True)]),
    ([(-101.5, 698.3), (-99.7, 697.3), (-90.6, 696.3), (-79.4, 700.0), (-56.8, 706.7), (-12.7, 718.0)],
     [(-99.7, 697.3, 3.0, True), (-79.4, 700.0, 3.0, True), (-56.8, 706.7, 6.0, False)]),
    ([(-202.2, 737.6), (-205.5, 738.8), (-216.7, 742.8), (-220.0, 744.0), (-223.8, 746.5), (-225.7, 748.9), (-227.2, 754.5), (-225.4, 759.5),
      (-218.2, 778.9), (-214.5, 778.1), (-195.9, 828.0), (-195.2, 829.9), (-164.7, 911.6), (-161.1, 918.8), (-157.8, 921.4)],
     [(-216.7, 742.8, 3.0, True), (-225.4, 759.5, 3.0, True), (-215.4, 778.3, 3.0, True), (-195.5, 828.9, 3.0, True)]),
]
# seat-block groups on the paved square (not in OSM: picked on the paving clear of beds, lawns, stages, the pitch, benches, trees and the plot)
SEATS = [(-195, 748), (-195, 758), (-193, 768), (-177, 766), (-167, 766), (-155, 742), (-153, 754), (-153, 768), (-139, 734), (-119, 758.5),
         (-109, 754), (-101, 728), (-101, 760), (-95, 751), (-93, 722), (-91, 734), (-87, 710), (-86, 744), (-81, 754), (-77, 741), (-69, 754)]
YOUNG = [(-139.6, 759.4), (-134.4, 758.6), (-89.5, 726.5), (-81.5, 729.0), (-97.5, 755.5), (-75.0, 757.0)]   # young staked trees (photo: in front of the halls)

def L(p): return (p[0] - OX, p[1] - OZ)
def LP(P): return [L(p) for p in P]
def centroid(P): return (sum(p[0] for p in P) / len(P), sum(p[1] for p in P) / len(P))

# ------------------------------------------------------------------ roles
ROLES = {
    'white': dict(col=0xeeece6, col2=0xe4e1d9, noise=4.0, rough=0.85, density=0.6),
    'trim': dict(col=0xf4f2ed, col2=0xebe8e1, noise=2.0, rough=0.8, density=0.6),
    'plinth': dict(col=0xb4b1aa, col2=0xa6a39b, noise=1.5, rough=0.9, density=0.45),
    'frame': dict(col=0x2a2c2f, rough=0.5, metal=0.3, density=0.7),
    'glass': dict(col=0x1d262e, rough=0.07, metal=0.6, density=0.35),
    'glasslit': dict(col=0x28323a, rough=0.1, metal=0.5, emit=(0xffc98a, 0.9), density=0.35),
    'door': dict(col=0x25282c, col2=0x1e2023, noise=0.5, rough=0.55, metal=0.25, density=0.6),
    'black': dict(col=0x1c1d1f, rough=0.42, metal=0.55, density=0.45),
    'soffit': dict(col=0x3c3d3f, rough=0.6, metal=0.3, density=0.1),
    'galv': dict(col=0xa9aeb1, col2=0x989da0, noise=1.5, rough=0.42, metal=0.75, density=0.45),
    'mirror': dict(col=0xdfe4e8, rough=0.03, metal=1.0, density=0.35),
    'darkglass': dict(col=0x14181c, rough=0.05, metal=0.75, density=0.35),
    'letter': dict(col=0xf4f4f1, rough=0.55, density=0.8),
    'paint': dict(col=0x9b9da0, col2=0x939598, noise=1.0, rough=0.85, density=0.6),
    'conc': dict(col=0xc5c2bb, col2=0xb6b3ac, noise=0.7, rough=0.92, density=0.7),
    'step': dict(col=0xbcb9b2, col2=0xb0ada6, noise=1.0, rough=0.9, density=0.5),
    'pot': dict(col=0xf2f1ec, col2=0xe6e5df, noise=0.5, rough=0.35, density=0.9),
    'soil': dict(col=0x3a2e25, rough=0.95, density=0.3),
    'plant': dict(col=0x5d7c3a, col2=0x86a04e, noise=0.3, rough=0.9, density=0.6),
    'gravel': dict(col=0xd2c9b8, col2=0xb7ad9b, noise=0.12, rough=0.95, density=0.5),
    'woodside': dict(col=0x5b3a2b, col2=0x4c3125, noise=0.5, rough=0.8, density=0.6),
    'benchwood': dict(col=0x8c5b3b, col2=0x7a4c31, noise=0.4, rough=0.7, density=0.6),
    'leaf': dict(col=0x6d9844, col2=0x8aae58, noise=0.6, rough=0.9, density=0.5),
    'trunk': dict(col=0x6c5b49, rough=0.9, density=0.7),
    'stake': dict(col=0xb89c74, rough=0.8, density=0.7),
    'courtedge': dict(col=0x41454b, rough=0.9, density=0.3),
    'board': dict(col=0x262729, rough=0.35, metal=0.3, density=0.8),
    'rustic': dict(col=0xebe9e2, rough=0.85, tile=dict(pu=3.0, pv=3.0)),
    'roof': dict(col=0x3b3e42, rough=0.4, metal=0.7, tile=dict(pu=6.0, pv=6.0)),
    'wood': dict(col=0x7b4b36, rough=0.75, tile=dict(pu=2.8, pv=2.8)),
    'court': dict(col=0x4b5058, rough=0.85, tile=dict(pu=1.0, pv=1.0)),
}
fk.define_roles(ROLES)
fb = FB('kulturpark')
rng = random.Random(11)

# ------------------------------------------------------------------ small helpers (plan points in the current fb frame)
def unit(a, b): l = math.hypot(b[0] - a[0], b[1] - a[1]); return ((b[0] - a[0]) / l, (b[1] - a[1]) / l)
def length(a, b): return math.hypot(b[0] - a[0], b[1] - a[1])
def W3(a, t, n, s, y, d=0.0): return (a[0] + t[0] * s + n[0] * d, y, a[1] + t[1] * s + n[1] * d)
def rect(x0, x1, z0, z1): return ccw([(x0, z0), (x1, z0), (x1, z1), (x0, z1)])

def box(x0, x1, y0, y1, z0, z1, role, bottom=False, top=True):
    P = rect(x0, x1, z0, z1); fb.walls(P, y0, y1, role)
    if top: fb.cap(P, y1, role)
    if bottom: fb.cap(P, y0, role, up=False)

def poly_face(pts, role, nrm, uvs=None):
    fb.face(pts, uvs or [(p[0] + p[2], p[1]) for p in pts], role, nrm)

def arch_pts(s0, s1, yt, rise, N=6):
    """Top of an opening from (s1, yt) over to (s0, yt): a segmental arch of `rise` (flat when rise = 0)."""
    if rise <= 0: return [(s1, yt), (s0, yt)]
    w = (s1 - s0) / 2; sm = (s0 + s1) / 2; R = (w * w + rise * rise) / (2 * rise); yc = yt + rise - R
    return [(s1 - (s1 - s0) * k / N, yc + math.sqrt(max(R * R - (s1 - (s1 - s0) * k / N - sm) ** 2, 0.0))) for k in range(N + 1)]

def holed_wall(a, b, y0, y1, role, holes, depth=0.24, s_off=0.0, rev='trim', lit=0.0):
    """Wall over plan segment a -> b (outward normal on its right) from y0 to y1 with openings cut through it with real depth.
    holes: (s0, s1, yb, yt, rise, kind) along a -> b; kind: win | door | glassdoor | vent. Returns the convex wall pieces in (s, y) (for paint)."""
    t = unit(a, b); n = normal_of(a, b); Lw = length(a, b); pieces = []
    def quad(pts):
        pieces.append(pts)
        fb.face([W3(a, t, n, s, y) for s, y in pts], [fb.wall_uv(role, s_off + s, y) for s, y in pts], role, (n[0], 0, n[1]))
    cuts = sorted(set([0.0, Lw] + [h[0] for h in holes] + [h[1] for h in holes]))
    for sa, sb in zip(cuts, cuts[1:]):
        if sb - sa < 1e-4: continue
        h = next((h for h in holes if h[0] <= sa + 1e-6 and sb <= h[1] + 1e-6), None)
        if not h: quad([(sa, y0), (sb, y0), (sb, y1), (sa, y1)]); continue
        s0, s1, yb, yt, rise, kind = h
        if yb > y0 + 1e-4: quad([(sa, y0), (sb, y0), (sb, yb), (sa, yb)])
        ap = arch_pts(s0, s1, yt, rise)[::-1]
        for p, q in zip(ap, ap[1:]):
            if y1 - max(p[1], q[1]) > 1e-4: quad([p, q, (q[0], y1), (p[0], y1)])
    for h in holes: opening(a, t, n, h, depth, rev, lit)
    return pieces

def opening(a, t, n, h, depth, rev, lit=0.0):
    s0, s1, yb, yt, rise, kind = h
    if kind == 'vent': depth = 0.1
    out = [(s0, yb), (s1, yb)] + arch_pts(s0, s1, yt, rise)
    cs, cy = (s0 + s1) / 2, (yb + yt) / 2
    for i in range(len(out)):
        p, q = out[i], out[(i + 1) % len(out)]
        if abs(p[0] - q[0]) + abs(p[1] - q[1]) < 1e-5: continue
        es, ey = q[0] - p[0], q[1] - p[1]; ns, ny = -ey, es
        if ns * (cs - p[0]) + ny * (cy - p[1]) < 0: ns, ny = -ns, -ny
        fb.face([W3(a, t, n, p[0], p[1]), W3(a, t, n, q[0], q[1]), W3(a, t, n, q[0], q[1], -depth), W3(a, t, n, p[0], p[1], -depth)],
                [(0, 0), (1, 0), (1, depth), (0, depth)], 'step' if (i == 0 and kind in ('door', 'glassdoor')) else rev, (t[0] * ns, ny, t[1] * ns))
    back = {'vent': 'black', 'door': 'door'}.get(kind, 'glasslit' if rng.random() < lit else 'glass')
    fb.face([W3(a, t, n, s, y, -depth) for s, y in out], [(s, y) for s, y in out], back, (n[0], 0, n[1]))
    if kind == 'vent': return
    w = s1 - s0; sm = (s0 + s1) / 2; d = -depth + 0.045
    with fb.detail(1):
        if kind in ('win', 'glassdoor'):                                           # frame: mullion and transom in front of the glass
            top = yt + rise * 0.85
            fb.beam(W3(a, t, n, sm, yb, d), W3(a, t, n, sm, top, d), 0.06, 0.06, 'frame')
            if yt - yb > 1.3: fb.beam(W3(a, t, n, s0, yt, d), W3(a, t, n, s1, yt, d), 0.06, 0.06, 'frame', up=(n[0], 0, n[1]))
            for e in (s0 + 0.03, s1 - 0.03):
                fb.beam(W3(a, t, n, e, yb, d), W3(a, t, n, e, yt, d), 0.06, 0.06, 'frame')
        if kind == 'win':                                                          # sill and hood moulding
            fb.beam(W3(a, t, n, s0 - 0.1, yb - 0.05, 0.04), W3(a, t, n, s1 + 0.1, yb - 0.05, 0.04), 0.1, 0.14, 'trim', up=(0, 1, 0))
            hp = arch_pts(s0 - 0.12, s1 + 0.12, yt + 0.14, rise + 0.04, 4)
            for p, q in zip(hp, hp[1:]):
                fb.beam(W3(a, t, n, p[0], p[1], 0.03), W3(a, t, n, q[0], q[1], 0.03), 0.12, 0.06, 'trim', up=(n[0], 0, n[1]))

def lesene(a, b, s0, s1, y0, y1, role='trim', d=0.1, start_cap=False, end_side=True, start_side=True):
    """Pilaster strip on the wall a -> b from s0 to s1, `d` proud. start_cap: the strip runs on past s0 (a corner) and closes with an end face."""
    t = unit(a, b); n = normal_of(a, b)
    if start_cap: s0 -= d
    fb.face([W3(a, t, n, s0, y0, d), W3(a, t, n, s1, y0, d), W3(a, t, n, s1, y1, d), W3(a, t, n, s0, y1, d)],
            [fb.wall_uv(role, s0, y0), fb.wall_uv(role, s1, y0), fb.wall_uv(role, s1, y1), fb.wall_uv(role, s0, y1)], role, (n[0], 0, n[1]))
    if start_side or start_cap:
        fb.face([W3(a, t, n, s0, y0, 0), W3(a, t, n, s0, y0, d), W3(a, t, n, s0, y1, d), W3(a, t, n, s0, y1, 0)], [(0, y0), (d, y0), (d, y1), (0, y1)], role, (-t[0], 0, -t[1]))
    if end_side:
        fb.face([W3(a, t, n, s1, y0, 0), W3(a, t, n, s1, y0, d), W3(a, t, n, s1, y1, d), W3(a, t, n, s1, y1, 0)], [(0, y0), (d, y0), (d, y1), (0, y1)], role, (t[0], 0, t[1]))

def profile_ring(P, prof, role):
    """Cornice round the closed ccw plan P: prof = [(d, y)] from bottom to top, d = projection beyond P."""
    rings = [(offset(P, d), y) for d, y in prof]
    for (A, ya), (B, yb_), (da, _), (db, _) in zip(rings, rings[1:], prof, prof[1:]):
        dd, dy = db - da, yb_ - ya
        for i in range(len(P)):
            j = (i + 1) % len(P); nx, nz = normal_of(P[i], P[j])
            fb.face([(A[i][0], ya, A[i][1]), (A[j][0], ya, A[j][1]), (B[j][0], yb_, B[j][1]), (B[i][0], yb_, B[i][1])],
                    [(0, ya), (1, ya), (1, yb_), (0, yb_)], role, (nx * dy, -dd, nz * dy))

def gable_wall(a, b, y_e, slope, role='white', holes=(), yh=None):
    """Gable triangle above y_e on wall a -> b (apex over the middle). With attic holes: a holed band from y_e to yh between the slopes."""
    t = unit(a, b); n = normal_of(a, b); Lw = length(a, b); apex = y_e + Lw / 2 * slope
    def tri(pts): fb.face([W3(a, t, n, s, y) for s, y in pts], [(s, y) for s, y in pts], role, (n[0], 0, n[1]))
    if not holes: tri([(0, y_e), (Lw, y_e), (Lw / 2, apex)]); return
    e = (yh - y_e) / slope
    tri([(0, y_e), (e, y_e), (e, yh)]); tri([(Lw - e, y_e), (Lw, y_e), (Lw - e, yh)])
    a2 = W3(a, t, n, e, 0); b2 = W3(a, t, n, Lw - e, 0)
    holed_wall((a2[0], a2[2]), (b2[0], b2[2]), y_e, yh, role, [(h[0] - e, h[1] - e) + tuple(h[2:]) for h in holes], s_off=e)
    tri([(e, yh), (Lw - e, yh), (Lw / 2, apex)])

def gable_roof(W, D, y_e, slope, ov_s=0.45, ov_g=0.3, th=0.12, gutter=True):
    """Gable roof over x in [-W/2, W/2], z in [-D/2, D/2] of the current frame, ridge along z; y_e = underside at the wall line.
    Standing-seam planes (u along the eaves, v down the slope), soffits, black fascia and verges, gutters. Returns the eave edge (x, y)."""
    hw = W / 2; yr = y_e + hw * slope; xe = hw + ov_s; ye = y_e - ov_s * slope; z0, z1 = -D / 2 - ov_g, D / 2 + ov_g
    tt = th * math.sqrt(1 + slope * slope); sl = math.hypot(xe, yr - ye); pu = ROLES['roof']['tile']['pu']
    for sg in (1, -1):
        fb.face([(sg * xe, ye + tt, z0), (sg * xe, ye + tt, z1), (0, yr + tt, z1), (0, yr + tt, z0)],
                [(z0 / pu, 0), (z1 / pu, 0), (z1 / pu, sl / pu), (z0 / pu, sl / pu)], 'roof', (sg * slope, 1, 0))
        fb.face([(sg * xe, ye, z0), (sg * xe, ye, z1), (0, yr, z1), (0, yr, z0)], [(0, 0), (1, 0), (1, 1), (0, 1)], 'soffit', (-sg * slope, -1, 0))
        fb.face([(sg * xe, ye, z0), (sg * xe, ye, z1), (sg * xe, ye + tt, z1), (sg * xe, ye + tt, z0)], [(z0, 0), (z1, 0), (z1, tt), (z0, tt)], 'black', (sg, 0, 0))
        for zz, nz in ((z0, -1), (z1, 1)):
            fb.face([(sg * xe, ye, zz), (0, yr, zz), (0, yr + tt, zz), (sg * xe, ye + tt, zz)], [(0, 0), (sl, 0), (sl, tt), (0, tt)], 'black', (0, 0, nz))
        if gutter:
            fb.beam((sg * (xe + 0.07), ye - 0.07, z0), (sg * (xe + 0.07), ye - 0.07, z1), 0.15, 0.15, 'black')
    with fb.detail(2): fb.beam((0, yr + tt + 0.03, z0), (0, yr + tt + 0.03, z1), 0.22, 0.08, 'black')
    return xe + 0.07, ye - 0.07

def downpipe(x, z, x_wall, y_top, y_bot=0.12, r=0.05):
    """Black downpipe: from the gutter at x over to the wall line, then down. Plan coords of the current frame (x across the wall)."""
    fb.beam((x, y_top, z), (x_wall, y_top - 0.35, z), r * 2, r * 2, 'black')
    fb.beam((x_wall, y_top - 0.35, z), (x_wall, y_bot + 0.2, z), r * 2, r * 2, 'black')
    with fb.detail(1): fb.beam((x_wall, y_bot + 0.2, z), (x_wall + (0.25 if x_wall > 0 else -0.25), y_bot, z), r * 2, r * 2, 'black')

def canopy(a, b, s0, s1, y, depth, drop=0.12, brackets=2):
    """Black sheet canopy on wall a -> b over s0..s1 at height y, `depth` out, sloping `drop` down; diagonal brackets under it."""
    t = unit(a, b); n = normal_of(a, b)
    p = lambda s, d, yy: W3(a, t, n, s, yy, d)
    th = 0.08
    fb.face([p(s0, 0, y), p(s1, 0, y), p(s1, depth, y - drop), p(s0, depth, y - drop)], [(s0, 0), (s1, 0), (s1, depth), (s0, depth)], 'black', (n[0] * drop, depth, n[1] * drop))
    fb.face([p(s0, 0, y - th), p(s1, 0, y - th), p(s1, depth, y - drop - th), p(s0, depth, y - drop - th)], [(s0, 0), (s1, 0), (s1, depth), (s0, depth)], 'soffit', (n[0] * drop, -depth, n[1] * drop))
    fb.face([p(s0, depth, y - drop - th - 0.1), p(s1, depth, y - drop - th - 0.1), p(s1, depth, y - drop), p(s0, depth, y - drop)], [(s0, 0), (s1, 0), (s1, 0.2), (s0, 0.2)], 'black', (n[0], 0, n[1]))
    for s, sg in ((s0, -1), (s1, 1)):
        fb.face([p(s, 0, y - th), p(s, depth, y - drop - th - 0.1), p(s, depth, y - drop), p(s, 0, y)], [(0, 0), (depth, 0), (depth, 0.2), (0, 0.2)], 'black', (t[0] * sg, 0, t[1] * sg))
    with fb.detail(1):
        for k in range(brackets):
            s = s0 + 0.35 + (s1 - s0 - 0.7) * (k / max(1, brackets - 1) if brackets > 1 else 0.5)
            fb.beam(p(s, 0.02, y - 1.0), p(s, depth * 0.72, y - th - drop * 0.72 - 0.02), 0.07, 0.07, 'black')
            fb.beam(p(s, 0.02, y - th - 0.04), p(s, depth * 0.72, y - th - drop * 0.72 - 0.04), 0.06, 0.07, 'black')

# ------------------------------------------------------------------ flat painted lettering, clipped to the wall pieces
_txt = {}
def text_tris(s, bold=0.025):
    key = (s, bold)
    if key in _txt: return _txt[key]
    cu = bpy.data.curves.new('txt', 'FONT'); cu.body = s; cu.size = 1.0; cu.extrude = 0.0; cu.offset = bold; cu.resolution_u = 4; cu.align_x = 'CENTER'
    o = bpy.data.objects.new('txt', cu); bpy.context.scene.collection.objects.link(o)
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces[:])
    tris = [[(v.co.x, v.co.y) for v in f.verts] for f in bm.faces if abs(f.normal.z) > 0.5]
    bm.free(); bpy.data.objects.remove(o); bpy.data.curves.remove(cu)
    _txt[key] = tris; return tris

def clip_convex(subj, clip):
    """Sutherland-Hodgman: polygon `subj` clipped by the convex polygon `clip` (any winding)."""
    ar = sum(clip[i][0] * clip[(i + 1) % len(clip)][1] - clip[(i + 1) % len(clip)][0] * clip[i][1] for i in range(len(clip)))
    sg = 1 if ar > 0 else -1; out = subj
    for i in range(len(clip)):
        a, b = clip[i], clip[(i + 1) % len(clip)]
        inside = lambda p: sg * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) >= -1e-9
        inp, out = out, []
        for j in range(len(inp)):
            p, q = inp[j], inp[(j + 1) % len(inp)]
            if inside(q):
                if not inside(p): out.append(_isect(p, q, a, b))
                out.append(q)
            elif inside(p): out.append(_isect(p, q, a, b))
        if not out: break
    return out
def _isect(p, q, a, b):
    x1, y1, x2, y2, x3, y3, x4, y4 = p[0], p[1], q[0], q[1], a[0], a[1], b[0], b[1]
    den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4)
    if abs(den) < 1e-12: return q
    tt = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den
    return (x1 + tt * (x2 - x1), y1 + tt * (y2 - y1))

def paint_text(a, b, s, s_mid, y_mid, height, role, pieces=None, max_w=None, off=0.03, bold=0.025):
    """Text `s` painted on the wall a -> b (reads correctly from outside), centred at (s_mid, y_mid), glyph box `height` tall (fitted to max_w).
    pieces: convex wall pieces in (s, y); the text is clipped to them (no paint over the openings)."""
    t = unit(a, b); n = normal_of(a, b); tris = text_tris(s, bold)
    xs = [p[0] for tr in tris for p in tr]; ys = [p[1] for tr in tris for p in tr]
    k = height / (max(ys) - min(ys))
    if max_w: k = min(k, max_w / (max(xs) - min(xs)))
    xc, yc = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    for tr in tris:
        P = [(s_mid - (x - xc) * k, y_mid + (y - yc) * k) for x, y in tr]
        polys = [clip_convex(P, pc) for pc in pieces] if pieces else [P]
        for q in polys:
            if len(q) < 3: continue
            ar = sum(q[i][0] * q[(i + 1) % len(q)][1] - q[(i + 1) % len(q)][0] * q[i][1] for i in range(len(q)))
            if abs(ar) < 1e-6: continue
            fb.face([W3(a, t, n, ss, yy, off) for ss, yy in q], [(ss, yy) for ss, yy in q], role, (n[0], 0, n[1]))

# ================================================================== CHARLIE: four-storey exhibition hall (photo "barracks")
def build_charlie():
    P0 = LP(CHARLIE); cx, cz = centroid(P0)
    W, D = 17.0, 31.8
    GB, CORD, Y_E = 4.5, 4.9, 14.75                   # ground band top, cordon top, roof underside at the wall line
    SLOPE = math.tan(math.radians(32))
    with fb.at(cx, 0, cz, TH):
        hw, hd = W / 2, D / 2
        P = rect(-hw, hw, -hd, hd)
        Nw = ((-hw, -hd), (hw, -hd)); Ew = ((hw, -hd), (hw, hd)); Sw = ((hw, hd), (-hw, hd)); Ww = ((-hw, hd), (-hw, -hd))
        # plinth, cordon, eaves cornice
        fb.band(P, offset(P, 0.05), 0.0, 0.35, 'plinth', bottom=False)
        profile_ring(P, [(0, GB), (0.12, GB), (0.12, GB + 0.12), (0.24, GB + 0.24), (0.24, CORD), (0, CORD)], 'trim')
        profile_ring(P, [(0, 14.05), (0.1, 14.05), (0.1, 14.15), (0.3, 14.3), (0.3, 14.48), (0, 14.48)], 'trim')
        bays = [1.0 + 3.725 * (k + 0.5) for k in range(8)]
        def hole(c, w, yb, yt, rise, kind='win'): return (c - w / 2, c + w / 2, yb, yt, rise, kind)
        def vent(c, y): return (c - 0.28, c + 0.28, y - 0.28, y + 0.28, 0, 'vent')
        rows = [(CORD, 8.5, 5.8, 7.6, 0.32, 1.05), (8.5, 11.8, 9.1, 10.8, 0.3, 1.05), (11.8, Y_E, 12.3, 13.35, 0.25, 0.9)]
        for y0, y1, yb, yt, rise, w in rows:                                       # sill courses: thin string courses round the building at each sill
            fb.band(P, offset(P, 0.035), yb - 0.17, yb - 0.07, 'trim')
        # ---- gables (north: main door under a canopy; south: windows)
        for (a, b), north in ((Nw, True), (Sw, False)):
            cols = [2.9, 7.6, 9.4, 14.1]
            g = [hole(2.9, 1.1, 1.3, 3.0, 0.4), vent(1.6, 2.2), hole(14.1, 1.1, 1.3, 3.0, 0.4), vent(15.4, 2.2)]
            g += [hole(8.5, 1.9, 0.35, 3.0, 0.7, 'door')] if north else [hole(7.6, 1.1, 1.3, 3.0, 0.4), hole(9.4, 1.1, 1.3, 3.0, 0.4)]
            holed_wall(a, b, 0.35, GB, 'rustic', g, rev='white', lit=0.2)
            for i, (y0, y1, yb, yt, rise, w) in enumerate(rows):
                hs = [hole(c, w, yb, yt, rise) for c in cols]
                if i < 2: hs += [vent(1.6, yb + 1.0), vent(15.4, yb + 1.0)]
                holed_wall(a, b, y0, y1, 'white', hs, lit=0.25)
            gable_wall(a, b, Y_E, SLOPE, 'white', [hole(7.6, 0.8, 15.3, 16.05, 0.2), hole(9.4, 0.8, 15.3, 16.05, 0.2)], yh=16.7)
            for s0, s1, first in ((0, 1.0, True), (4.6, 5.2, False), (11.8, 12.4, False), (16.0, 17.0, False)):
                lesene(a, b, s0, s1, CORD, 14.05, start_cap=first, end_side=s1 < 16.9, start_side=not first)
            t = unit(a, b); n = normal_of(a, b)
            for e, sg in ((0.0, 1), (17.0, -1)):                                    # raking coping along the gable edge
                fb.beam(W3(a, t, n, e + sg * 0.05, Y_E - 0.05, 0.06), W3(a, t, n, 8.5, Y_E + 8.5 * SLOPE - 0.05, 0.06), 0.3, 0.16, 'trim', up=(n[0], 0, n[1]))
            if north:
                canopy(a, b, 6.1, 10.9, 4.05, 1.55, brackets=2)
                # steps and railings before the door
                for k, (yy, dd) in enumerate(((0.35, 0.6), (0.18, 1.0))):
                    q = [W3(a, t, n, 7.0 - 0.15 * k, 0, 0.05), W3(a, t, n, 10.0 + 0.15 * k, 0, 0.05), W3(a, t, n, 10.0 + 0.15 * k, 0, dd), W3(a, t, n, 7.0 - 0.15 * k, 0, dd)]
                    Q = ccw([(p[0], p[2]) for p in q]); fb.prism(Q, 0, yy, 'step', top='step')
                with fb.detail(1):
                    for e in (6.9, 10.1):
                        fb.beam(W3(a, t, n, e, 0.0, 1.05), W3(a, t, n, e, 1.25, 1.05), 0.05, 0.05, 'black')
                        fb.beam(W3(a, t, n, e, 1.25, 1.05), W3(a, t, n, e, 1.25 + 0.35, 0.1), 0.05, 0.05, 'black')
        # ---- long sides: eight bays between pilaster strips
        for (a, b), east in ((Ew, True), (Ww, False)):
            pat = ['win', 'door', 'win', 'vent', 'win', 'win', 'door', 'win'] if east else ['win', 'win', 'win', 'door', 'win', 'vent', 'win', 'win']
            g = []
            for c, kind in zip(bays, pat):
                if kind == 'win': g.append(hole(c, 1.1, 1.3, 3.0, 0.4))
                elif kind == 'door': g.append(hole(c, 1.4, 0.35, 2.85, 0.5, 'door'))
                else: g += [vent(c - 0.6, 2.2), vent(c + 0.6, 2.2)]
            holed_wall(a, b, 0.35, GB, 'rustic', g, rev='white', lit=0.2)
            for i, (y0, y1, yb, yt, rise, w) in enumerate(rows):
                hs = []
                for k, c in enumerate(bays):
                    if i == 2 and k % 3 == 1: hs += [vent(c - 0.45, yb + 0.5), vent(c + 0.45, yb + 0.5)]
                    else: hs.append(hole(c, w, yb, yt, rise))
                holed_wall(a, b, y0, y1, 'white', hs, lit=0.25)
            lesene(a, b, 0, 1.0, CORD, 14.05, start_cap=True, start_side=False)
            for k in range(1, 8): lesene(a, b, 1.0 + 3.725 * k - 0.3, 1.0 + 3.725 * k + 0.3, CORD, 14.05)
            lesene(a, b, 30.8, 31.8, CORD, 14.05, end_side=False)
            t = unit(a, b); n = normal_of(a, b)
            for k, c in enumerate(bays):                                           # steps before the doors
                if pat[k] == 'door':
                    q = [W3(a, t, n, c - 1.0, 0, 0.05), W3(a, t, n, c + 1.0, 0, 0.05), W3(a, t, n, c + 1.0, 0, 0.9), W3(a, t, n, c - 1.0, 0, 0.9)]
                    fb.prism(ccw([(p[0], p[2]) for p in q]), 0, 0.33, 'step', top='step')
            if east:
                canopy(a, b, bays[1] - 1.6, bays[1] + 1.6, 3.6, 1.4, brackets=2)
                canopy(a, b, bays[5] - 1.6, bays[6] + 1.6, 3.6, 1.6, brackets=3)
                # ramp along the wall down to the north end, black steel cheeks
                r0, r1 = 0.9, bays[1] - 0.75
                for s_a, s_b, y_a, y_b in ((r0, r1, 0.0, 0.33),):
                    q = [W3(a, t, n, s_a, 0, 0.12), W3(a, t, n, s_b, 0, 0.12), W3(a, t, n, s_b, 0, 1.75), W3(a, t, n, s_a, 0, 1.75)]
                    fb.face([(q[0][0], y_a, q[0][2]), (q[1][0], y_b, q[1][2]), (q[2][0], y_b, q[2][2]), (q[3][0], y_a, q[3][2])], [(0, 0)] * 4, 'step', (0, 1, 0))
                    fb.face([(q[3][0], 0, q[3][2]), (q[2][0], 0, q[2][2]), (q[2][0], y_b + 0.95, q[2][2]), (q[3][0], y_a + 0.95, q[3][2])], [(0, 0)] * 4, 'black', (n[0], 0, n[1]))
                    fb.face([(q[3][0], y_a + 0.95, q[3][2]), (q[2][0], y_b + 0.95, q[2][2]), (q[2][0] - n[0] * 0.06, y_b + 0.95, q[2][2] - n[1] * 0.06), (q[3][0] - n[0] * 0.06, y_a + 0.95, q[3][2] - n[1] * 0.06)], [(0, 0)] * 4, 'black', (0, 1, 0))
                    fb.face([(q[3][0] - n[0] * 0.06, 0, q[3][2] - n[1] * 0.06), (q[2][0] - n[0] * 0.06, 0, q[2][2] - n[1] * 0.06), (q[2][0] - n[0] * 0.06, y_b + 0.95, q[2][2] - n[1] * 0.06), (q[3][0] - n[0] * 0.06, y_a + 0.95, q[3][2] - n[1] * 0.06)], [(0, 0)] * 4, 'black', (-n[0], 0, -n[1]))
                    fb.face([(q[0][0], 0, q[0][2]), (q[3][0], 0, q[3][2]), (q[3][0], y_a + 0.95, q[3][2]), (q[0][0], y_a + 0.95, q[0][2])], [(0, 0)] * 4, 'black', (-t[0], 0, -t[1]))
        xg, yg = gable_roof(W, D, Y_E, SLOPE)
        for z in (-hd + 0.6, -hd + 1.0 + 3.725 * 3, hd - 1.0 - 3.725 * 3, hd - 0.6):
            for sg in (1, -1): downpipe(sg * xg, z, sg * (hw + 0.33), yg - 0.05)

# ================================================================== single-storey halls (Delta, November)
def build_hall(poly, front_north, word):
    P0 = LP(poly); cx, cz = centroid(P0)
    W, D = 16.2, 8.3; hw, hd = W / 2, D / 2
    Y_E, SLOPE = 4.4, math.tan(math.radians(28))
    with fb.at(cx, 0, cz, TH):
        P = rect(-hw, hw, -hd, hd)
        Nw = ((-hw, -hd), (hw, -hd)); Ew = ((hw, -hd), (hw, hd)); Sw = ((hw, hd), (-hw, hd)); Ww = ((-hw, hd), (-hw, -hd))
        front, back = (Nw, Sw) if front_north else (Sw, Nw)
        fb.band(P, offset(P, 0.04), 0.0, 0.45, 'plinth', bottom=False)
        cols = [1.6 + 3.25 * k for k in range(5)]
        fh = [(c - 0.95, c + 0.95, 0.45, 2.85, 0.55, 'glassdoor') for c in cols]
        pieces = holed_wall(*front, 0.45, Y_E, 'white', fh, depth=0.3, rev='white', lit=0.35)
        holed_wall(*back, 0.45, Y_E, 'white', [(c - 0.65, c + 0.65, 1.25, 2.8, 0.45, 'win') for c in cols], rev='white', lit=0.3)
        for side in (Ew, Ww):
            holed_wall(*side, 0.45, Y_E, 'white', [(3.5, 4.8, 1.25, 2.8, 0.45, 'win')], rev='white', lit=0.3)
            gable_wall(*side, Y_E, SLOPE)
        paint_text(*front, word, W / 2, 2.05, 2.9, 'paint', pieces=pieces, max_w=W - 1.0)
        with fb.at(0, 0, 0, PI / 2):                                                   # roof: ridge along the long axis
            xg, yg = gable_roof(D, W, Y_E, SLOPE, ov_s=0.4, ov_g=0.3)
            for z in (-hw + 0.3, hw - 0.3):
                for sg in (1, -1): downpipe(sg * xg, z, sg * (hd + 0.1), yg - 0.05)
        a, b = front; t = unit(a, b); n = normal_of(a, b)
        canopy(a, b, -0.3, W + 0.3, 3.75, 1.9, drop=0.18, brackets=6)
        # terrace with two steps along the front
        for k, (yy, d0, d1) in enumerate(((0.45, 0.04, 1.75), (0.30, 1.75, 2.1), (0.15, 2.1, 2.45))):
            q = [W3(a, t, n, -0.4, 0, d0), W3(a, t, n, W + 0.4, 0, d0), W3(a, t, n, W + 0.4, 0, d1), W3(a, t, n, -0.4, 0, d1)]
            fb.prism(ccw([(p[0], p[2]) for p in q]), 0, yy, 'step', top='step')

# ================================================================== UNIFORM: the mirror pavilion with big letters (by the Kilo ramp)
def build_uniform():
    P = ccw(fk.simplify(ccw(LP(UNIFORM)), 0.3))
    G1, G2, TOP = 2.55, 2.65, 4.35
    fb.walls(P, 0.0, G1, 'darkglass'); fb.walls(P, G2, TOP, 'mirror')
    fb.band(P, offset(P, 0.04), G1, G2, 'black')
    fb.band(offset(P, -0.25), offset(P, 0.05), TOP, TOP + 0.25, 'black', inner=True)
    fb.band(P, offset(P, 0.03), 0.0, 0.08, 'black', bottom=False)
    fb.cap(offset(P, -0.25), TOP + 0.12, 'soffit')
    with fb.detail(1):
        for i in range(len(P)):
            a, b = P[i], P[(i + 1) % len(P)]; t = unit(a, b); n = normal_of(a, b); Lw = length(a, b)
            nm = max(1, round(Lw / 1.35))
            for k in range(1, nm):
                s = Lw * k / nm; fb.beam(W3(a, t, n, s, 0.08, 0.025), W3(a, t, n, s, G1, 0.025), 0.05, 0.05, 'black')
            nm = max(1, round(Lw / 2.7))
            for k in range(1, nm):
                s = Lw * k / nm; fb.beam(W3(a, t, n, s, G2, 0.012), W3(a, t, n, s, TOP, 0.012), 0.025, 0.025, 'black')
    # the long west face looks at the plot square: big white letters over the glass and the mirror
    best = max(range(len(P)), key=lambda i: length(P[i], P[(i + 1) % len(P)]) * (1 if normal_of(P[i], P[(i + 1) % len(P)])[0] < 0 else 0.1))
    a, b = P[best], P[(best + 1) % len(P)]; Lw = length(a, b)
    paint_text(a, b, 'info', Lw / 2, 2.25, 3.3, 'letter', max_w=Lw - 2.0, off=0.05, bold=0.03)
    # door on the short south face
    si = max(range(len(P)), key=lambda i: normal_of(P[i], P[(i + 1) % len(P)])[1])
    a, b = P[si], P[(si + 1) % len(P)]; t = unit(a, b); n = normal_of(a, b); Lw = length(a, b)
    for s in (Lw / 2 - 0.9, Lw / 2 + 0.9): fb.beam(W3(a, t, n, s, 0.08, 0.04), W3(a, t, n, s, 2.3, 0.04), 0.08, 0.06, 'black')
    fb.beam(W3(a, t, n, Lw / 2 - 0.94, 2.3, 0.04), W3(a, t, n, Lw / 2 + 0.94, 2.3, 0.04), 0.08, 0.06, 'black', up=(n[0], 0, n[1]))

# ================================================================== basketball pitch with two goosenecked hoops
def hoop(z_pole, sgn):
    """Pole on the centre line at z_pole outside the end line, reaching over to the board toward -sgn (the court)."""
    zb = z_pole - sgn * 2.05
    fb.box(-0.2, 0.2, 0.0, 0.04, z_pole - 0.2, z_pole + 0.2, 'black')
    fb.beam((0, 0.04, z_pole), (0, 2.5, z_pole), 0.13, 0.13, 'black')
    pts = [(0, 2.5 + 0.75 * math.sin(k * PI / 8), z_pole - sgn * 0.75 * (1 - math.cos(k * PI / 8))) for k in range(5)]
    for p, q in zip(pts, pts[1:]): fb.beam(p, q, 0.12, 0.12, 'black')
    fb.beam(pts[-1], (0, 3.25, zb + sgn * 0.1), 0.11, 0.11, 'black')
    fb.beam((0, 3.05, zb + sgn * 0.1), (0, 3.45, zb + sgn * 0.45), 0.06, 0.06, 'black')
    fb.box(-0.9, 0.9, 2.92, 3.97, min(zb, zb + sgn * 0.04), max(zb, zb + sgn * 0.04), 'board', bottom=True)
    rc = zb - sgn * 0.38; r = 0.23; N = 10
    ring = [(r * math.cos(2 * PI * k / N), 3.05, rc + r * math.sin(2 * PI * k / N)) for k in range(N + 1)]
    with fb.detail(1):
        for p, q in zip(ring, ring[1:]): fb.beam(p, q, 0.03, 0.03, 'black')
        fb.beam((0, 3.05, zb - sgn * 0.02), (0, 3.05, rc - sgn * r * -1), 0.04, 0.04, 'black')

def build_court():
    P0 = LP(COURT); cx, cz = centroid(P0)
    CW, CL = 15.6, 23.0
    with fb.at(cx, 0, cz, TH):
        P = rect(-CW / 2, CW / 2, -CL / 2, CL / 2)
        fb.walls(P, -0.05, 0.03, 'courtedge')
        fb.face([(x, 0.03, z) for x, z in P], [((x + CW / 2) / CW, 1 - (z + CL / 2) / CL) for x, z in P], 'court', (0, 1, 0))
        hoop(-CL / 2 - 0.9, -1); hoop(CL / 2 + 0.9, 1)

# ================================================================== stages (timber decks), beds with pots, seat blocks, benches, young trees
def build_deck(Q):
    P0 = LP(Q); cx, cz = centroid(P0); s = (length(P0[0], P0[1]) + length(P0[1], P0[2])) / 4
    H = 0.42
    with fb.at(cx, 0, cz, TH):
        P = rect(-s, s, -s, s)
        fb.walls(offset(P, -0.06), 0.0, 0.09, 'soffit')
        fb.band(offset(P, -0.06), P, 0.09, H, 'woodside', top=False)
        fb.face([(x, H, z) for x, z in P], [(x / 2.8, z / 2.8) for x, z in P], 'wood', (0, 1, 0))

def lathe(cx, cz, prof, role, n=10, y0=0.0):
    """Surface of revolution: prof = [(r, y)] bottom -> top (outer side)."""
    for (r0, ya), (r1, yb_) in zip(prof, prof[1:]):
        for k in range(n):
            a0, a1 = 2 * PI * k / n, 2 * PI * (k + 1) / n; am = (a0 + a1) / 2
            pts = [(cx + r0 * math.cos(a0), y0 + ya, cz + r0 * math.sin(a0)), (cx + r0 * math.cos(a1), y0 + ya, cz + r0 * math.sin(a1)),
                   (cx + r1 * math.cos(a1), y0 + yb_, cz + r1 * math.sin(a1)), (cx + r1 * math.cos(a0), y0 + yb_, cz + r1 * math.sin(a0))]
            if r0 < 1e-4: pts = pts[1:]
            elif r1 < 1e-4: pts = pts[:3]
            dr, dy = r1 - r0, yb_ - ya
            fb.face(pts, [(k / n * 2, ya), ((k + 1) / n * 2, ya), ((k + 1) / n * 2, yb_), (k / n * 2, yb_)][:len(pts)], role, (math.cos(am) * dy, -dr, math.sin(am) * dy))

def blob(cx, cy, cz, rx, ry, rz, role, sub=1, seed=0):
    g = random.Random(seed)
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
    for v in bm.verts: v.co *= 1.0 + g.uniform(-0.12, 0.12)
    for f in bm.faces:
        pts = [(cx + v.co.x * rx, cy + v.co.z * ry, cz + v.co.y * rz) for v in f.verts]
        fb.face(pts, [(p[0] * 0.5, p[1] * 0.5) for p in pts], role, (f.normal.x, f.normal.z, f.normal.y))
    bm.free()

def pot(x, z, seed):
    lathe(x, z, [(0.3, 0.0), (0.5, 0.82), (0.56, 0.84), (0.56, 0.92), (0.5, 0.92), (0.47, 0.86)], 'pot', 12)
    fb.cap([(x + 0.47 * math.cos(2 * PI * k / 12), z + 0.47 * math.sin(2 * PI * k / 12)) for k in range(12)], 0.86, 'soil')
    g = random.Random(seed)
    with fb.detail(2):                                                         # ornamental grass and lavender: a few lumps of leaves
        for k in range(3):
            a = 2 * PI * k / 3 + g.uniform(0, 1)
            blob(x + 0.2 * math.cos(a), 1.0 + g.uniform(0, 0.12), z + 0.2 * math.sin(a), 0.28, 0.3 + g.uniform(0, 0.15), 0.28, 'plant', 1, seed * 3 + k)

def build_bed(Q, seed):
    P0 = LP(Q); cx, cz = centroid(P0); s = (length(P0[0], P0[1]) + length(P0[1], P0[2])) / 4
    with fb.at(cx, 0, cz, TH):
        P = rect(-s + 0.15, s - 0.15, -s + 0.15, s - 0.15)
        fb.walls(P, -0.03, 0.04, 'step'); fb.cap(P, 0.04, 'gravel')
        g = random.Random(seed); k = 0
        for i in range(3):
            for j in range(3):
                if (i, j) in ((0, 0), (2, 1)) and seed % 2 == 0: continue
                if (i, j) in ((1, 2), (2, 0)) and seed % 2 == 1: continue
                x = -2.3 + 2.3 * i + g.uniform(-0.3, 0.3) + (0.9 if j == 1 else 0); z = -2.3 + 2.3 * j + g.uniform(-0.3, 0.3)
                if abs(x) > s - 0.8: x = math.copysign(s - 0.8, x)
                with fb.at(0, 0.04, 0, 0): pot(x, z, seed * 10 + k); k += 1

def seat_group(x, z, ang, arms, big=False):
    """Faceted concrete seat: `arms` wedge blocks round a centre, each a low box whose top rises in three facets toward the middle."""
    hw = 0.42; r0 = hw / math.tan(PI / arms - math.radians(4)); r1 = r0 + (1.4 if big else 1.1)      # inner ends just clear of each other
    y_out, y_in, ridge = 0.45, (0.95 if big else 0.85), 0.1
    with fb.at(x, 0, z, ang):
        inner = []
        for k in range(arms):
            a = 2 * PI * k / arms
            with fb.at(0, 0, 0, a):
                O = [(r1, -hw), (r1, hw)]; I = [(r0, -hw), (r0, hw)]
                pts_out = [(r1, 0, -hw), (r1, y_out, -hw), (r1, y_out + ridge, 0), (r1, y_out, hw), (r1, 0, hw)]
                pts_in = [(r0, 0, -hw), (r0, y_in, -hw), (r0, y_in + ridge, 0), (r0, y_in, hw), (r0, 0, hw)]
                fb.face([(p[0], p[1], p[2]) for p in pts_out], [(p[2], p[1]) for p in pts_out], 'conc', (1, 0, 0))
                fb.face([pts_in[1], pts_in[2], pts_in[3]], [(0, 0), (0.5, 0.1), (1, 0)], 'conc', (-1, 0, 0))
                fb.face([pts_out[0], pts_in[0], pts_in[1], pts_out[1]], [(0, 0), (1, 0), (1, 0.5), (0, 0.5)], 'conc', (0, 0, -1))
                fb.face([pts_out[4], pts_in[4], pts_in[3], pts_out[3]], [(0, 0), (1, 0), (1, 0.5), (0, 0.5)], 'conc', (0, 0, 1))
                fb.face([pts_out[1], pts_in[1], pts_in[2], pts_out[2]], [(0, 0), (1, 0), (1, 0.5), (0, 0.5)], 'conc', (0, 1, -0.5))
                fb.face([pts_out[3], pts_in[3], pts_in[2], pts_out[2]], [(0, 0), (1, 0), (1, 0.5), (0, 0.5)], 'conc', (0, 1, 0.5))
                c, s_ = math.cos(a), math.sin(a)
                inner.append((r0 * c + hw * s_, -r0 * s_ + hw * c)); inner.append((r0 * c - hw * s_, -r0 * s_ - hw * c))
        # centre: a low pyramid over the inner ends, walls only across the gaps between the arms (inner[2k], inner[2k+1] belong to arm k)
        top = y_in + ridge + 0.04
        for k in range(arms):
            p, q = inner[2 * k], inner[2 * k + 1]
            fb.face([(p[0], y_in, p[1]), (q[0], y_in, q[1]), (0, top, 0)], [(0, 0), (1, 0), (0.5, 0.5)], 'conc', (p[0] + q[0], 1, p[1] + q[1]))
            r = inner[(2 * k + 2) % (2 * arms)]
            fb.face([(q[0], y_in, q[1]), (r[0], y_in, r[1]), (0, top, 0)], [(0, 0), (1, 0), (0.5, 0.5)], 'conc', (q[0] + r[0], 1, q[1] + r[1]))
            fb.face([(q[0], 0, q[1]), (r[0], 0, r[1]), (r[0], y_in, r[1]), (q[0], y_in, q[1])], [(0, 0), (1, 0), (1, 0.5), (0, 0.5)], 'conc', (q[0] + r[0], 0, q[1] + r[1]))

def bench(x, z, ang):
    """Park bench, 1.8 m: black steel side frames, timber slats; faces local +z (the sitter looks along +z)."""
    with fb.at(x, 0, z, ang):
        with fb.detail(1):
            for sx in (-0.72, 0.72):
                fb.beam((sx, 0.0, 0.2), (sx, 0.43, 0.18), 0.05, 0.06, 'black')
                fb.beam((sx, 0.0, -0.2), (sx, 0.86, -0.3), 0.05, 0.06, 'black')
                fb.beam((sx, 0.42, 0.24), (sx, 0.42, -0.22), 0.05, 0.05, 'black')
            for k in range(4):
                zz = 0.2 - k * 0.12; fb.box(-0.9, 0.9, 0.43, 0.47, zz - 0.045, zz + 0.045, 'benchwood', bottom=True)
            for k in range(3):
                yy = 0.56 + k * 0.11; zz = -0.24 - k * 0.022
                fb.beam((-0.9, yy, zz), (0.9, yy, zz), 0.035, 0.085, 'benchwood', up=(0, 0.2, -1))

def young_tree(x, z, seed):
    g = random.Random(seed); h = 3.4 + g.uniform(-0.3, 0.4)
    fb.cyl(x, z, 0.06, 0.0, h * 0.72, 'trunk', 6, top=False)
    with fb.detail(1):
        for sx in (-0.28, 0.28):
            fb.beam((x + sx, 0, z), (x + sx, 1.6, z), 0.05, 0.05, 'stake')
        fb.beam((x - 0.28, 1.45, z), (x + 0.28, 1.45, z), 0.03, 0.05, 'stake')
        fb.beam((x - 0.28, 0.7, z), (x + 0.28, 0.7, z), 0.03, 0.05, 'stake')
    blob(x, h * 0.72, z, 0.85, 0.95, 0.85, 'leaf', 1, seed)
    blob(x + g.uniform(-0.2, 0.2), h * 0.95, z + g.uniform(-0.2, 0.2), 0.6, 0.6, 0.6, 'leaf', 1, seed + 1)

# ------------------------------------------------------------------ fences
def walk(P, step):
    """Points every `step` along polyline P: [(s, (x, z), tangent)]."""
    out = []; s_acc = 0.0
    segs = [(P[i], P[i + 1]) for i in range(len(P) - 1)]
    total = sum(length(a, b) for a, b in segs); nseg = max(1, round(total / step)); st = total / nseg
    for k in range(nseg + 1):
        s = k * st; acc = 0.0
        for a, b in segs:
            l = length(a, b)
            if s <= acc + l + 1e-6:
                tt = (s - acc) / l if l else 0; out.append((s, (a[0] + (b[0] - a[0]) * tt, a[1] + (b[1] - a[1]) * tt), unit(a, b))); break
            acc += l
    return out, total

def point_at(P, s):
    acc = 0.0
    for i in range(len(P) - 1):
        a, b = P[i], P[i + 1]; l = length(a, b)
        if s <= acc + l + 1e-6:
            tt = (s - acc) / l; return (a[0] + (b[0] - a[0]) * tt, a[1] + (b[1] - a[1]) * tt)
        acc += l
    return P[-1]

def s_of(P, q):
    """Arc length of the point of P closest to q."""
    best, acc, bs = 1e9, 0.0, 0.0
    for i in range(len(P) - 1):
        a, b = P[i], P[i + 1]; l = length(a, b); dx, dz = b[0] - a[0], b[1] - a[1]
        tt = max(0, min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dz) / (l * l)))
        d = math.hypot(a[0] + dx * tt - q[0], a[1] + dz * tt - q[1])
        if d < best: best, bs = d, acc + l * tt
        acc += l
    return bs

def runs_between(P, gaps):
    """Split polyline P into runs outside the gap intervals [(s0, s1)]."""
    total = sum(length(P[i], P[i + 1]) for i in range(len(P) - 1))
    cuts = sorted(gaps); runs = []; s = 0.0
    for g0, g1 in cuts:
        if g0 > s + 0.3: runs.append((s, g0))
        s = max(s, g1)
    if total > s + 0.3: runs.append((s, total))
    out = []
    for s0, s1 in runs:
        pts = [point_at(P, s0)]; acc = 0.0
        for i in range(len(P) - 1):
            acc += length(P[i], P[i + 1])
            if s0 + 1e-3 < acc < s1 - 1e-3: pts.append(P[i + 1])
        pts.append(point_at(P, s1)); out.append(pts)
    return out

def low_fence(Pc, gaps):
    """The street fence: black square posts c. 2.2 m apart, a rail on top, a lower rail; a swing gate (open) in each footway gap."""
    P = LP(Pc); gs = []
    for gx, gz, gw, gate in gaps:
        sm = s_of(P, L((gx, gz))); gs.append((sm - gw / 2, sm + gw / 2, gate))
    for run in runs_between(P, [(a, b) for a, b, _ in gs]):
        pts, tot = walk(run, 2.2)
        with fb.detail(2):
            for _, p, _t in pts: fb.box(p[0] - 0.035, p[0] + 0.035, 0, 1.0, p[1] - 0.035, p[1] + 0.035, 'black')
        for i in range(len(run) - 1):
            a, b = run[i], run[i + 1]
            fb.beam((a[0], 0.97, a[1]), (b[0], 0.97, b[1]), 0.04, 0.05, 'black')
            with fb.detail(2): fb.beam((a[0], 0.45, a[1]), (b[0], 0.45, b[1]), 0.025, 0.03, 'black')
    for s0, s1, gate in gs:
        if not gate: continue
        a, b = point_at(P, s0), point_at(P, s1); t = unit(a, b); n = (t[1], -t[0])
        pc = L((-110.0, 800.0))
        if n[0] * (pc[0] - a[0]) + n[1] * (pc[1] - a[1]) > 0: n = (-n[0], -n[1])           # n points out of the park; the leaves open into it
        for p in (a, b): fb.box(p[0] - 0.06, p[0] + 0.06, 0, 1.25, p[1] - 0.06, p[1] + 0.06, 'black')
        w = (s1 - s0) / 2 - 0.08
        with fb.detail(1):
            for p, sg in ((a, 1), (b, -1)):                                        # leaves swung open into the park (+n side is outside: open to -n)
                ang = math.radians(78); d = (t[0] * sg * math.cos(ang) - n[0] * math.sin(ang), t[1] * sg * math.cos(ang) - n[1] * math.sin(ang))
                q0 = (p[0] + t[0] * sg * 0.08, p[1] + t[1] * sg * 0.08); q1 = (q0[0] + d[0] * w, q0[1] + d[1] * w)
                for yy in (0.12, 0.95): fb.beam((q0[0], yy, q0[1]), (q1[0], yy, q1[1]), 0.04, 0.04, 'black')
                nb = max(2, int(w / 0.14))
                for k in range(nb + 1):
                    f = k / nb; fb.beam((q0[0] + d[0] * w * f, 0.12, q0[1] + d[1] * w * f), (q0[0] + d[0] * w * f, 0.95, q0[1] + d[1] * w * f), 0.02, 0.02, 'black')

def bar_fence(Pc, h, gates):
    """Galvanised vertical-bar fence (the inner fences): posts every 2.5 m, top and bottom rails, bars every 0.13 m; gates: open ones leave a 3 m gap."""
    P = LP(Pc); gs = []
    for gx, gz, op in gates:
        sm = s_of(P, L((gx, gz))); gs.append((sm - 1.5, sm + 1.5, op))
    for run in runs_between(P, [(a, b) for a, b, op in gs if op]):
        pts, tot = walk(run, 2.5)
        for _, p, _t in pts: fb.box(p[0] - 0.045, p[0] + 0.045, 0, h + 0.05, p[1] - 0.045, p[1] + 0.045, 'galv')
        for i in range(len(run) - 1):
            a, b = run[i], run[i + 1]
            for yy in (0.12, h - 0.08): fb.beam((a[0], yy, a[1]), (b[0], yy, b[1]), 0.03, 0.06, 'galv')
            with fb.detail(1):
                l = length(a, b); nb = max(1, int(l / 0.13)); t = unit(a, b)
                for k in range(1, nb):
                    p = (a[0] + t[0] * l * k / nb, a[1] + t[1] * l * k / nb)
                    fb.beam((p[0], 0.06, p[1]), (p[0], h, p[1]), 0.022, 0.022, 'galv')
    for s0, s1, op in gs:
        for s in (s0, s1):
            p = point_at(P, s); fb.box(p[0] - 0.07, p[0] + 0.07, 0, h + 0.2, p[1] - 0.07, p[1] + 0.07, 'galv')
        if op:
            a, b = point_at(P, s0), point_at(P, s1); t = unit(a, b); n = (t[1], -t[0]); w = 1.4
            with fb.detail(1):
                for p, sg in ((a, 1), (b, -1)):
                    ang = math.radians(85); d = (t[0] * sg * math.cos(ang) + n[0] * math.sin(ang), t[1] * sg * math.cos(ang) + n[1] * math.sin(ang))
                    q0 = (p[0] + t[0] * sg * 0.1, p[1] + t[1] * sg * 0.1)
                    for yy in (0.12, h - 0.08): fb.beam((q0[0], yy, q0[1]), (q0[0] + d[0] * w, yy, q0[1] + d[1] * w), 0.04, 0.04, 'galv')
                    for k in range(12):
                        f = k / 11; fb.beam((q0[0] + d[0] * w * f, 0.08, q0[1] + d[1] * w * f), (q0[0] + d[0] * w * f, h - 0.04, q0[1] + d[1] * w * f), 0.022, 0.022, 'galv')

# ------------------------------------------------------------------ bench orientation: along the nearest edge of a nearby feature, facing it
FEATS = [COURT, YENKEE, FOUNTAIN] + list(DECKS.values()) + BEDS
def _inpoly(P, x, z):
    c = False
    for i in range(len(P)):
        a, b = P[i], P[i - 1]
        if (a[1] > z) != (b[1] > z) and x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]: c = not c
    return c
def bench_pose(p):
    best = None
    for F in FEATS:
        for i in range(len(F)):
            a, b = F[i], F[(i + 1) % len(F)]; l = length(a, b); dx, dz = (b[0] - a[0]) / l, (b[1] - a[1]) / l
            tt = max(0, min(l, (p[0] - a[0]) * dx + (p[1] - a[1]) * dz)); q = (a[0] + dx * tt, a[1] + dz * tt); d = math.hypot(p[0] - q[0], p[1] - q[1])
            if best is None or d < best[0]: best = (d, (dx, dz), F)
    d, (dx, dz), F = best
    if d > 5.0: dx, dz, F = math.cos(TH), -math.sin(TH), None
    c = centroid(F) if F else PAD
    fx, fz = c[0] - p[0], c[1] - p[1]
    # local +z (facing) = (sin a, cos a) in the city frame for fb.at(..., a): pick a so +x runs along (dx, dz) and +z points toward c
    a = math.atan2(-dz, dx)
    if fx * math.sin(a) + fz * math.cos(a) < 0: a += PI
    return a

# ================================================================== build
DROP = set(opt('--drop', '').split(',')) - {''}
build_charlie()
if 'delta' not in DROP: build_hall(DELTA, True, 'CULTURE')
if 'november' not in DROP: build_hall(NOVEMBER, False, 'ARTS')
build_uniform()
build_court()
for k, Q in DECKS.items(): build_deck(Q)
for i, Q in enumerate(BEDS): build_bed(Q, i + 1)
gr = random.Random(5)
for i, (x, z) in enumerate(SEATS if 'seats' not in DROP else []):
    if math.hypot(x - PAD[0], z - PAD[1]) < 26 or any(math.hypot(x - tx, z - tz) < 3.5 for tx, tz in YOUNG): continue
    p = L((x, z)); arms = [3, 4, 4, 5, 3, 4][i % 6]
    with fb.detail(1): seat_group(p[0], p[1], TH + gr.uniform(0, 2 * PI / arms), arms, big=(i % 4 == 1))
def _under_canopy(p, m=2.5):                                                   # the tie canopy of kulturpark-square.glb: centre (-80.6, 733.7), turned 10.7 degrees, 34 x 28 m
    c, s_ = math.cos(TH), math.sin(TH); dx, dz = p[0] + 80.6, p[1] - 733.7
    return abs(dx * c - dz * s_) < 17 + m and abs(dx * s_ + dz * c) < 14 + m
for p in BENCHES:                                                             # benches standing on a stage sit on its boards
    if 'canopy' in DROP and p[0] > -100 and abs(p[1] - 733.7) < 30 and _under_canopy(p): continue
    q = L(p); on_deck = any(_inpoly(Q, *p) for Q in DECKS.values())
    with fb.at(0, 0.42 if on_deck else 0.0, 0, 0): bench(q[0], q[1], bench_pose(p))
for i, p in enumerate(YOUNG):
    if 'canopy' in DROP and _under_canopy(p): continue
    q = L(p)
    with fb.detail(2): young_tree(q[0], q[1], 40 + i)
for i, (line, gaps) in enumerate(PERIM):
    if not (i == 1 and 'fence-ne' in DROP): low_fence(line, gaps)
for line, h, gates in FENCES: bar_fence(line, h, gates)

# ------------------------------------------------------------------ textures
def rustic_texture(folder, name, px):
    """Rusticated plaster: courses 0.5 m, blocks 1.5 m in running bond, V-joints; 3 m period."""
    U, V = _grid(px); X, Y = U * 3.0, V * 3.0
    r = np.floor(Y / 0.5).astype(int); off = (r % 2) * 0.75
    c = np.floor((X + off) / 1.5).astype(int); fx = ((X + off) / 1.5 - c) * 1.5; fy = (Y / 0.5 - r) * 0.5
    g = np.random.default_rng(3); tint = (1 + g.normal(0, 0.012, (6, 3)))[r % 6, c % 3]
    n1 = _pernoise(px, 24, 4, 3); n2 = _pernoise(px, 5, 5, 2)
    col = rgb(0xeceae3)[None, None] * (tint * (0.97 + 0.05 * n1) * (0.98 + 0.03 * n2))[..., None]
    jy = np.minimum(fy, 0.5 - fy); jx = np.minimum(fx, 1.5 - fx)
    dist = np.minimum(jy, jx * 1.4)
    groove = np.clip(1 - dist / 0.025, 0, 1)
    col *= (1 - 0.22 * groove)[..., None]
    h = -groove * 1.0 + 0.04 * n1
    orm = np.zeros((px, px, 3)); orm[..., 0] = 1 - 0.25 * groove; orm[..., 1] = 0.86; orm[..., 2] = 0
    paths = {k: os.path.join(folder, f'{name}_{k}.png') for k in ('col', 'nrm', 'orm')}
    _save(paths['col'], np.clip(col, 0, 1)); _save(paths['nrm'], _normal_from_height(h, 2.0), colour=False); _save(paths['orm'], orm, colour=False)
    return paths

def wood_texture(folder, name, px):
    """Deck boards 0.14 m wide along u with 8 mm gaps, butt joints, grain; 2.8 m period."""
    U, V = _grid(px); X, Y = U * 2.8, V * 2.8
    r = np.floor(Y / 0.14).astype(int); fy = (Y / 0.14 - r) * 0.14
    g = np.random.default_rng(8); joint = g.uniform(0, 2.8, 20)[r % 20]
    jx = np.abs(((X - joint + 1.4) % 2.8) - 1.4)
    tint = (1 + g.normal(0, 0.07, 20))[r % 20]; hue = g.uniform(0, 1, 20)[r % 20]
    n1 = _pernoise(px, 40, 9, 2); n2 = _pernoise(px, 6, 10, 2)
    grain = np.sin((Y * 80 + n1 * 10 + r * 3.1) ) * 0.5 + 0.5
    base = rgb(0x7d4c37)[None, None] * (1 - hue[..., None] * 0.25) + rgb(0x8f6a4e)[None, None] * (hue[..., None] * 0.25)
    col = base * (tint * (0.9 + 0.1 * grain) * (0.93 + 0.1 * n2))[..., None]
    gap = (fy < 0.008) | (jx < 0.004)
    col[gap] = rgb(0x2a1d16)
    h = np.where(gap, -1.0, 0.0) + 0.05 * grain
    orm = np.zeros((px, px, 3)); orm[..., 0] = 1; orm[..., 1] = 0.72 + 0.08 * n2; orm[gap, 0] = 0.6; orm[gap, 1] = 0.9
    paths = {k: os.path.join(folder, f'{name}_{k}.png') for k in ('col', 'nrm', 'orm')}
    _save(paths['col'], np.clip(col, 0, 1)); _save(paths['nrm'], _normal_from_height(h, 1.5), colour=False); _save(paths['orm'], orm, colour=False)
    return paths

def court_texture(folder, name, pw, ph, CW=15.6, CL=23.0):
    """The pitch surface (one image over the whole court): slate-grey asphalt, pink outline and three-point arcs, white keys, circles, centre line."""
    u = (np.arange(pw) + 0.5) / pw; v = (np.arange(ph) + 0.5) / ph
    Xg, Vg = np.meshgrid(u, v); X = (Xg - 0.5) * CW; Y = (0.5 - Vg) * CL               # image row 0 = v 1 = z -CL/2 ... saved flipped by _save
    g = np.random.default_rng(2)
    n1 = _pernoise(max(pw, ph), 48, 12, 3)[:ph, :pw]; n2 = _pernoise(max(pw, ph), 8, 13, 2)[:ph, :pw]
    col = rgb(0x4c5159)[None, None] * (0.92 + 0.12 * n1 + 0.04 * g.random((ph, pw)))[..., None] * (0.96 + 0.06 * n2)[..., None]
    pink, white = np.zeros((ph, pw), bool), np.zeros((ph, pw), bool)
    hx, hy = CW / 2 - 0.2, CL / 2 - 0.2
    def ln(mask, d, w): return mask | (np.abs(d) < w / 2)
    edge = np.minimum(hx - np.abs(X), hy - np.abs(Y)); pink |= (edge > -0.08) & (edge < 0.08)
    white = ln(white, Y, 0.06) & (np.abs(X) < hx) | white
    R = np.hypot(X, Y); white |= (np.abs(R - 1.8) < 0.03)
    for sg in (1, -1):
        yb = sg * hy; yh = yb - sg * 1.575; yf = yb - sg * 5.8
        inkey = (np.abs(X) <= 2.45) & (sg * (Y - yf) >= 0) & (sg * (yb - Y) >= 0)
        white |= inkey & ((np.abs(np.abs(X) - 2.45) < 0.03) | (np.abs(Y - yf) < 0.03))
        white |= (np.abs(np.hypot(X, Y - yf) - 1.8) < 0.03) & (sg * (Y - yf) <= 0)
        white |= (np.abs(np.hypot(X, Y - yh) - 1.25) < 0.03) & (sg * (Y - yh) <= 0)
        r3 = np.hypot(X, Y - yh)
        arc = (np.abs(r3 - 6.25) < 0.07) & (sg * (Y - yh) <= 0)
        side = (np.abs(np.abs(X) - 6.25) < 0.07) & (sg * (Y - yh) >= 0) & (sg * (yb - Y) >= 0)
        pink |= (arc | side) & (np.abs(X) <= 6.3)
    col[white] = rgb(0xe9e9e6) * (0.9 + 0.1 * n1[white])[..., None]
    col[pink] = rgb(0xf08fbd) * (0.92 + 0.08 * n1[pink])[..., None]
    h = (white | pink) * 0.3 + 0.2 * g.random((ph, pw))
    orm = np.zeros((ph, pw, 3)); orm[..., 0] = 1; orm[..., 1] = 0.86; orm[white | pink, 1] = 0.6
    paths = {k: os.path.join(folder, f'{name}_{k}.png') for k in ('col', 'nrm', 'orm')}
    _save(paths['col'], np.clip(col, 0, 1)); _save(paths['nrm'], _normal_from_height(h, 0.8), colour=False); _save(paths['orm'], orm, colour=False)
    return paths

tiles = {}
if FULL:
    tiles['rustic'] = dict(paths=rustic_texture(WORK, 'rustic', 1024), ao=True, density=0.35)
    tiles['roof'] = dict(paths=fk.seam_texture(WORK, 'roof', 512, 6.0, 0.5, 0x2f3236, 0x3a3d41, rough=0.55, metal=0.45))
    tiles['wood'] = dict(paths=wood_texture(WORK, 'wood', 1024))
    tiles['court'] = dict(paths=court_texture(WORK, 'court', 768, 1152))

def V(x, y, z): return (x - OX, y, z - OZ)
VIEWS = {
    'barracks': (V(-146.5, 1.6, 763.0), V(-160.0, 9.0, 781.0), 18),        # developer photo 1: Charlie's north gable and east side, from the gate
    'court': (V(-110.5, 1.6, 758.5), V(-121.0, 3.0, 726.0), 20),          # photo 2: along the pitch to the hoop, November with its canopy behind
    'props': (V(-96.0, 2.2, 748.0), V(-101.0, 0.6, 736.5), 30),           # seat blocks, the pot bed by Juliet, benches
    'square': (V(-104.0, 1.6, 741.0), V(-160.0, 5.0, 788.0), 22),         # photo 3: seat blocks, Delta on the left, Charlie beyond
    'uniform': (V(-72.0, 1.6, 728.0), V(-44.0, 3.0, 731.0), 26),          # Commons 2015: the "info" mirror pavilion from the plot square
    'game': (V(-58.8, 30.0, 719.1), V(-125.0, 0.0, 768.0), 32),           # from the tower at floor ~9 on the plot
    'aerial': (V(-30.0, 150.0, 640.0), V(-115.0, 0.0, 770.0), 30),
}
if '--plan' in argv: VIEWS = {'plan': (V(-110.0, 1500.0, 770.01), V(-110.0, 0.0, 770.0), 150), 'dbg': (V(-92.0, 4.0, 770.0), V(-101.0, 0.5, 758.0), 30)}
if '--areas' in argv:
    ar = {}; nf = {}
    for f in fb.bm.faces: r = fk.ORDER[f[fb.lay]]; ar[r] = ar.get(r, 0) + f.calc_area(); nf[r] = nf.get(r, 0) + 1
    for r in sorted(ar, key=lambda r: -ar[r] * fk.ROLES[r]['density'] ** 2): log(f'{r:10s} {ar[r]:9.1f} m2 {nf[r]:6d} faces  weighted {ar[r] * fk.ROLES[r]["density"] ** 2:8.1f}')
fk.assemble('kulturpark', fb, OUT, argv, size=2048, tiles=tiles, views=VIEWS)

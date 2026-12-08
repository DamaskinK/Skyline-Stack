"""Terasa civic centre on Trieda SNP (S0006 18): Trade Center Kosice, the police building next to it and the Magistrat mesta Kosice, each a
Draco GLB with three LODs:

    Blender -b --factory-startup -P scripts/blender/civic.py -- <out_dir> --which tc|police|magistrat [--stage geom] [--previews <dir>] [--lods]

writes <out_dir>/tradecenter.glb, police.glb or magistrat.glb. Each GLB has its own origin ORIGINS[which] (city frame of js/landmarks: x east,
z south, metres from the Kosice site) and no rotation; y = 0 is the ground at that origin, every building carries an apron down to y = -4 for
the terrain. Footprints: OpenStreetMap (data (c) OpenStreetMap contributors, ODbL), fetched through Overpass on 2026-12-08:
  way 51949703  Trade Center (building=commercial, 8 levels, POI node 6564789865 Siemens);
  way 51949704  Trieda SNP 39 (building=public, 5 levels): the white building with orange piers left of the Trade Center in the developer's photo;
  way 52280645  Magistrat mesta Kosice (townhall, 8 levels, 1985). Relation 8334375 is the tram/bus stop area "Magistrat mesta Kosice"
                (platforms 51785698, 51785720, 52902273, 591562108, 591562110, 1390917237), not a part of the building.
The whole civic block is laid out on a grid turned 13.4 degrees from north (the long walls run NNE-SSW and WNW-ESE), so everything is designed
in a frame (u, w) along those walls (u ~ east, w ~ south) and turned with FB.at; the plan numbers below are OSM vertices in that frame, metres
from the GLB origin. The Magistrat masses (heights, which wing is a tall slab, the octagonal hall, the raised terrace) follow an aerial view
and the photos; OSM has one outline only.
References (looked at, not stored; list in the ticket's Comments): the developer's photos (ticket ref/), Wikimedia Commons
"Magistrat mesta Kosice (1).jpg", "(2).jpg", "(3).jpg", "Magistrat mesta Kosice - panoramio (1).jpg", "Magistrat mesta Kosice - panoramio.jpg",
"Magistrat mesta Kosice.jpg"; Esri World Imagery for the roof plan. Signs: plain lettering "SIEMENS" and "TRADE CENTER KOSICE" as on the
building (no logo artwork), "POLICIA" on a plain box; the Kosice coat of arms is our own simplified drawing (shield, chief with three lilies,
red and white bars, two winged supporters and a crown) built from flat polygons.
"""
import os, sys, math, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
import numpy as np
import facadekit as fk
from facadekit import FB, ccw, offset, normal_of, clip
from lib import cli, log
from pipeline import _save

argv = cli(); OUT = argv[0] if argv else '/tmp'
def opt(k, d): return argv[argv.index(k) + 1] if k in argv else d
WHICH = opt('--which', 'tc'); FULL = opt('--stage', 'full') == 'full'
WORK = os.path.join(tempfile.gettempdir(), f'civic_{WHICH}_tex'); os.makedirs(WORK, exist_ok=True)
PI = math.pi
TH = math.radians(13.4)
ORIGINS = {'tc': (-1564.0, 679.0), 'police': (-1577.0, 717.0), 'magistrat': (-1765.0, 760.0)}
NAMES = {'tc': 'tradecenter', 'police': 'police', 'magistrat': 'magistrat'}
APRON = -4.0

# ------------------------------------------------------------------ roles (one table for the three buildings; unused roles drop out)
ROLES = {
    'white': dict(col=0xe9e9e4, col2=0xdedfda, noise=4.0, rough=0.6, density=0.35),
    'plinth': dict(col=0x9d9a92, col2=0x918e86, noise=2.0, rough=0.9, density=0.04),
    'roof': dict(col=0x8a8a86, col2=0x7b7b77, noise=3.0, rough=0.92, density=0.05),
    'dark': dict(col=0x2a2f35, rough=0.45, metal=0.4, density=0.15),
    'shop': dict(col=0x34414c, col2=0x2c3640, noise=2.0, rough=0.12, metal=0.5, emit=(0xffd9a0, 0.8), density=0.12),
    'metal': dict(col=0xa9aeb2, col2=0x9ea3a7, noise=2.0, rough=0.5, metal=0.6, density=0.15),
    'grey': dict(col=0x9aa0a5, col2=0x8f959a, noise=3.0, rough=0.7, density=0.2),
    # Trade Center
    'tcframe': dict(col=0xb8bdc2, rough=0.4, metal=0.6, density=0.25),
    'fascia': dict(col=0x4a4f55, col2=0x44494f, noise=3.0, rough=0.5, metal=0.3, density=0.3),
    'navy': dict(col=0x27354d, rough=0.4, metal=0.3, density=0.3),
    'teal': dict(col=0x079ea0, rough=0.35, emit=(0x2fe0e0, 1.4), density=0.4),
    'sign': dict(col=0xf4f4f0, rough=0.35, emit=(0xfff4e0, 0.9), density=0.4),
    'b1': dict(col=0x1f6f45, rough=0.35, emit=(0x57d07c, 0.8), density=0.4),
    'b2': dict(col=0xe2c21e, rough=0.35, emit=(0xffd84a, 0.8), density=0.4),
    'b3': dict(col=0x2a5fb0, rough=0.35, emit=(0x4f8cff, 0.8), density=0.4),
    'b4': dict(col=0xc23a32, rough=0.35, emit=(0xff6050, 0.8), density=0.4),
    # police
    'orange': dict(col=0xd8864a, col2=0xcf7d42, noise=2.0, rough=0.75, density=0.35),
    'pblue': dict(col=0x1d4f9c, rough=0.4, emit=(0x4f8cff, 0.8), density=0.4),
    # Magistrat
    'redglass': dict(col=0x6a2a22, col2=0x5a231d, noise=1.5, rough=0.2, metal=0.3, density=0.2),
    'slit': dict(col=0x2c3138, rough=0.15, metal=0.5, density=0.06),
    'rust': dict(col=0x7a4a2e, rough=0.6, metal=0.4, density=0.3),
    'grass': dict(col=0x6f8c46, col2=0x5d7a3b, noise=1.5, rough=0.95, density=0.06),
    'plant': dict(col=0x6c8a3a, col2=0x86a04a, noise=0.6, rough=0.95, density=0.15),
    'tree': dict(col=0x3f6b34, col2=0x4f7d3c, noise=1.0, rough=0.9, density=0.2),
    'conc': dict(col=0xb9b4a8, col2=0xaca79b, noise=2.0, rough=0.85, density=0.15),
    'ablue': dict(col=0x2c56b0, rough=0.4, density=0.6),
    'ared': dict(col=0xc8202a, rough=0.4, density=0.6),
    'gold': dict(col=0xe0b43a, rough=0.35, metal=0.4, density=0.6),
    # tiling materials
    'tcglass': dict(col=0x7f9cb8, rough=0.08, metal=0.6, tile=dict(pu=8 * 1.55, bay=1.55, storeys=2, storey=3.3)),
    'pglass': dict(col=0x6f7f8a, rough=0.08, metal=0.5, tile=dict(pu=6 * 1.4, bay=1.4, storeys=1, storey=3.2)),
    'rib': dict(col=0x5b6670, rough=0.1, metal=0.5, tile=dict(pu=8 * 1.25, bay=1.25, storeys=2, storey=3.5)),
    'stone': dict(col=0xcfc2a6, rough=0.75, tile=dict(pu=4.8, pv=4.8)),
    'pave': dict(col=0xb7b3aa, rough=0.85, tile=dict(pu=16.0, pv=16.0)),
}
fk.define_roles(ROLES)
fb = FB(NAMES[WHICH])
rng = np.random.default_rng(18)

# ------------------------------------------------------------------ helpers in the (u, w) frame (inside fb.at(0, 0, 0, TH))
def rect(u0, u1, w0, w1): return ccw([(u0, w0), (u1, w0), (u1, w1), (u0, w1)])
def unit(a, b): l = math.hypot(b[0] - a[0], b[1] - a[1]); return ((b[0] - a[0]) / l, (b[1] - a[1]) / l)
def add(a, b, k=1.0): return (a[0] + b[0] * k, a[1] + b[1] * k)
def inside(q, P):
    r = False
    for i in range(len(P)):
        (ax, az), (bx, bz) = P[i], P[(i + 1) % len(P)]
        if (az > q[1]) != (bz > q[1]) and q[0] < (bx - ax) * (q[1] - az) / (bz - az) + ax: r = not r
    return r

def slab(P, y, role, skirt=0.0, skirt_role='plinth'):
    P = ccw(P); fb.cap(P, y, role)
    if skirt:
        for i in range(len(P)): fb.wall(P[i], P[(i + 1) % len(P)], y - skirt, y, skirt_role)

def roof_top(P, top, band_role, roof_role='roof', inner=0.35, drop=0.7, coping=True):
    """Flat roof `drop` below the parapet top, the inner parapet faces and (optionally) the coping ring between the inner line and P."""
    R = offset(P, -inner)
    fb.cap(R, top - drop, roof_role); fb.walls(R[::-1], top - drop, top, band_role)
    if coping: fb.band(R, P, top, top, band_role, front=False, bottom=False)

_text_cache = {}
def text_mesh(s):
    """Plain capitals from Blender's built-in font as triangles (as in galeria.py): x along the text, centred; y up from the baseline,
    cap height 0.73; z = thickness -0.08..0.08."""
    if s in _text_cache: return _text_cache[s]
    cu = bpy.data.curves.new('txt', 'FONT'); cu.body = s; cu.size = 1.0; cu.extrude = 0.08; cu.offset = 0.02; cu.resolution_u = 3; cu.align_x = 'CENTER'
    o = bpy.data.objects.new('txt', cu); bpy.context.scene.collection.objects.link(o)
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces[:])
    tris = [([tuple(v.co) for v in f.verts], tuple(f.normal)) for f in bm.faces]
    bm.free(); bpy.data.objects.remove(o); bpy.data.curves.remove(cu)
    _text_cache[s] = tris; return tris

def letters(s, anchor, t, up, n, cap, role, gap=0.06, depth=0.7):
    """Text `s` (cap height `cap`) centred on anchor (u, y, w) along t, standing on `up`, `gap` in front of the surface along n; reads left
    to right for a viewer facing -n (t is flipped otherwise)."""
    k = cap / 0.73
    cr = (t[1] * up[2] - t[2] * up[1], t[2] * up[0] - t[0] * up[2], t[0] * up[1] - t[1] * up[0])
    if sum(cr[i] * n[i] for i in range(3)) < 0: t = tuple(-x for x in t)
    def P(x, y, z):
        zz = (z + 0.08) * k * depth + gap
        return tuple(anchor[i] + t[i] * x * k + up[i] * y * k + n[i] * zz for i in range(3))
    for vs, nr in text_mesh(s):
        pts = [P(*v) for v in vs]
        N = tuple(t[i] * nr[0] + up[i] * nr[1] + n[i] * nr[2] for i in range(3))
        fb.face(pts, [(p[0], p[1]) for p in pts], role, N)

def shrub(u, w, y, r=0.9, h=1.2, seed=0, role='tree'):
    g = np.random.default_rng(abs(int(seed)))
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0)
    du, dw = g.normal(0, 0.1), g.normal(0, 0.1)
    for f in bm.faces:
        pts = [(u + du + v.co.x * r, y + h * 0.5 + v.co.z * h * 0.5, w + dw + v.co.y * r) for v in f.verts]
        fb.face(pts, [(p[0] * 0.3, p[2] * 0.3) for p in pts], role, (f.normal.x, f.normal.z, f.normal.y))
    bm.free()

def rib_bands(y0, n, st, top, sill=1.0, drop=0.4):
    """White spandrel bands of a ribbon facade: floors y0 + k*st, each band from 0.4 below the floor to the sill; the last one to the top."""
    return [(y0 + k * st - drop, y0 + k * st + sill) for k in range(n)] + [(y0 + n * st - drop, top)]

def ribbons(P, closed, bands, glass='rib', band='white', depth=0.35, ybase=0.0, storey=3.5, caps=(False, False)):
    """Continuous ribbon windows on polyline P (outer line): the glass `depth` behind P between the bands, the bands on P with their soffits and
    sills back to the glass. caps: close the open run ends (jambs) where no wall continues the line."""
    G = offset(P, -depth, closed)
    fb.walls(G, bands[0][1] - 0.01, bands[-1][0] + 0.01, glass, closed, ybase=ybase, storey=storey)
    for i, (a, b) in enumerate(bands):
        fb.band(G, P, a, b, band, closed, top=i < len(bands) - 1, bottom=i > 0)
    if not closed:
        for k, on in ((0, caps[0]), (-1, caps[1])):
            if not on: continue
            p, g = P[k], G[k]; t = unit(P[0], P[1]) if k == 0 else unit(P[-1], P[-2])
            fb.wall(g, p, bands[0][0], bands[-1][1], band, nrm=(-t[0], -t[1]))

# ================================================================== Trade Center (way 51949703)
def build_tc():
    P = rect(-14.6, 15.8, -16.3, 15.3)                     # OSM outline in the (u, w) frame (the 0.4 m notch at the east end dropped)
    GF, TOPG, FT = 4.6, 27.7, 30.0                          # shops, glass storeys (7 x 3.3), dark roof fascia
    fb.walls(P, APRON, 0.0, 'plinth')
    # ground floor: shop glazing 0.6 m behind the line, dark piers, the navy canopy band with blank tenant boards
    S = offset(P, -0.6)
    fb.walls(S, 0.0, 3.8, 'shop')
    with fb.detail(1):
        for (p, t, n, corner) in fb._bays(P, True, 5.1):
            a, b = add(p, t, -0.3), add(p, t, 0.3); ai, bi = add(a, n, -0.6), add(b, n, -0.6)
            fb.wall(a, b, 0.0, 3.8, 'fascia', nrm=n); fb.wall(ai, a, 0.0, 3.8, 'fascia', nrm=(-t[0], -t[1])); fb.wall(b, bi, 0.0, 3.8, 'fascia', nrm=t)
    fb.band(S, offset(P, 0.3), 3.8, GF, 'navy')
    fb.cap(S, 3.8, 'dark', up=False)
    for (u0, u1, role) in ((-11.0, -6.0, 'b1'), (-3.0, 2.0, 'b3'), (5.0, 9.5, 'b2')):         # boards on the south canopy (blank colour panels)
        fb.box(u0, u1, 3.9, 4.5, 15.6, 15.75, role)
    for (w0, w1, role) in ((-10.0, -5.0, 'b4'), (2.0, 7.0, 'b1')):                          # and on the east canopy
        fb.box(16.1, 16.25, 3.9, 4.5, w0, w1, role)
    with fb.detail(2):                                                                     # entrance doors in the middle of the south front
        fb.box(-1.5, 1.5, 0.0, 2.6, 14.6, 14.75, 'dark')
    # curtain wall: glass 0.15 behind the line, grey mullions and floor transoms (LOD0)
    fb.curtain(P, GF, TOPG, 3.3, 'tcglass', 'tcframe', depth=0.15, mull=0.06, transom=0.1, parapet=0.0, roof=None, ybase=GF)
    # dark fascia over the top storey, the roof behind it
    fb.band(offset(P, -0.15), offset(P, 0.12), TOPG - 0.2, FT, 'fascia', top=False)
    roof_top(offset(P, 0.12), FT, 'fascia', inner=0.4, drop=0.6)
    # "TRADE CENTER KOSICE" on the south fascia, SIEMENS letters on a steel frame above it, both toward the east end (as in the photo)
    letters('TRADE CENTER KOŠICE', (8.6, TOPG + 0.55, 15.42), (1, 0, 0), (0, 1, 0), (0, 0, 1), 0.85, 'sign', gap=0.02, depth=0.4)
    with fb.detail(2):
        for u in np.arange(4.2, 17.0, 2.1):
            fb.box(u - 0.06, u + 0.06, FT - 0.6, FT + 2.6, 14.6, 14.72, 'metal')
        for y in (FT + 0.45, FT + 2.1):
            fb.box(4.0, 16.6, y - 0.06, y + 0.06, 14.55, 14.7, 'metal')
    letters('SIEMENS', (10.4, FT + 0.25, 14.75), (1, 0, 0), (0, 1, 0), (0, 0, 1), 2.1, 'teal', gap=0.02, depth=0.45)
    # roof: a billboard frame at the south-west corner, a small white sign box, plant
    with fb.detail(2):
        u0, u1, w = -12.6, -4.0, 13.6
        for u in (u0, (u0 + u1) / 2, u1):
            fb.beam((u, FT - 0.6, w), (u, FT + 3.0, w), 0.14, 0.14, 'metal')
        for y in (FT + 0.4, FT + 1.7, FT + 3.0):
            fb.beam((u0, y, w), (u1, y, w), 0.12, 0.12, 'metal')
        for k in range(6):
            uu = u0 + (u1 - u0) * k / 5; fb.beam((uu, FT + 0.4, w), (uu + (u1 - u0) / 5, FT + 3.0, w), 0.06, 0.06, 'metal')
        fb.box(-14.2, -12.4, FT, FT + 1.6, 13.4, 14.9, 'sign')
        fb.box(-6.0, 4.0, FT - 0.6, FT + 2.4, -10.0, -3.0, 'grey')
        fb.box(6.0, 10.0, FT - 0.6, FT + 1.6, -12.0, -8.0, 'metal')
        for k in range(3): fb.cyl(-10.0 + k * 2.4, -10.5, 0.8, FT - 0.6, FT + 1.3, 'metal', 10)

# ================================================================== police building, Trieda SNP 39 (way 51949704)
def build_police():
    P = ccw([(-12.6, -14.2), (5.1, -14.2), (5.1, -12.9), (12.7, -12.9), (12.8, 11.4), (-12.6, 11.4)])
    GF, ST, N, TOP = 4.0, 3.2, 4, 18.2                     # arcade storey, four office storeys, parapet
    fb.walls(P, APRON, 0.0, 'plinth')
    # arcade: shop glazing 2.4 m back, white square columns on the line, white soffit
    S = offset(P, -2.4)
    fb.walls(S, 0.0, GF, 'shop')
    fb.band(S, P, GF - 0.01, GF, 'white', front=False, top=False)
    for (p, t, n, corner) in fb._bays(P, True, 4.2):
        q = add(p, n, -0.35); fb.box(q[0] - 0.25, q[0] + 0.25, 0.0, GF, q[1] - 0.25, q[1] + 0.25, 'white')
    with fb.detail(2):                                     # a few shop boards inside the arcade
        for (a, b, role) in (((-8.0, 9.0), (-3.0, 9.0), 'b3'), ((2.0, 9.0), (7.0, 9.0), 'b2'), ((10.4, -6.0), (10.4, -1.0), 'b1')):
            if a[1] == b[1]: fb.box(a[0], b[0], 2.7, 3.4, a[1] - 0.05, a[1] + 0.08, role)
            else: fb.box(a[0] - 0.05, a[0] + 0.08, 2.7, 3.4, a[1], b[1], role)
    # office storeys: white ledges (spandrels) proud of the ribbon glass, orange piers between groups of three windows
    D = 0.45
    G = offset(P, -D)
    bands = [(GF, GF + 1.0)] + [(GF + k * ST - 0.1, GF + k * ST + 1.0) for k in range(1, N)] + [(GF + N * ST - 0.1, TOP)]
    fb.walls(G, GF + 1.0 - 0.01, bands[-1][0] + 0.01, 'pglass', ybase=GF, storey=ST)
    for i, (a, b) in enumerate(bands):
        fb.band(G, P, a, b, 'white', top=i < len(bands) - 1, bottom=True)
    Q = offset(P, -0.2)
    for (p, t, n, corner) in fb._bays(Q, True, 4.2):
        w2 = 0.5 if not corner else 0.6
        a, b = add(p, t, -w2), add(p, t, w2); ai, bi = add(a, n, -(D - 0.2)), add(b, n, -(D - 0.2))
        for k in range(N):
            y0, y1 = bands[k][1], bands[k + 1][0]
            fb.wall(a, b, y0, y1, 'orange', nrm=n); fb.wall(ai, a, y0, y1, 'orange', nrm=(-t[0], -t[1])); fb.wall(b, bi, y0, y1, 'orange', nrm=t)
    roof_top(P, TOP, 'white', drop=0.9)
    # roof: the grey plant room right of the middle (seen over the east front), two masts, the sign box with POLICIA at the south-east corner
    fb.box(0.0, 8.0, TOP - 0.9, TOP + 2.6, -9.0, -1.5, 'grey')
    with fb.detail(2):
        for (u, w, h) in ((-4.0, -3.0, 5.5), (-2.5, 3.0, 4.0)):
            fb.cyl(u, w, 0.07, TOP - 0.9, TOP + h, 'metal', 5, top=True)
        fb.box(-9.0, -5.0, TOP - 0.9, TOP + 1.0, -10.0, -7.0, 'metal')
    fb.box(11.0, 12.2, TOP, TOP + 2.2, 3.4, 10.6, 'white')
    letters('POLICIA', (12.2, TOP + 0.75, 7.0), (0, 0, -1), (0, 1, 0), (1, 0, 0), 0.75, 'pblue', gap=0.02, depth=0.3)
    letters('POLICIA', (11.6, TOP + 0.75, 10.6), (1, 0, 0), (0, 1, 0), (0, 0, 1), 0.42, 'pblue', gap=0.02, depth=0.3)

# ================================================================== Magistrat mesta Kosice (way 52280645)
OUTLINE_M = [(-51.1, -31.3), (-48.1, -31.3), (-48.2, -37.2), (-30.5, -37.2), (-30.4, -41.5), (-20.4, -41.5), (-20.4, -36.8), (4.1, -36.6),
             (4.4, -66.6), (13.0, -66.9), (13.0, -69.6), (25.7, -69.5), (25.7, -57.8), (37.6, -57.7), (37.8, -20.1), (25.8, -20.2), (25.8, -14.3),
             (6.4, -14.5), (6.5, -20.5), (-4.4, -20.5), (-4.6, 19.3), (15.6, 19.6), (20.9, 15.7), (38.0, 16.0), (38.0, 17.3), (35.3, 17.3), (35.5, 18.7),
             (51.1, 33.8), (48.6, 35.0), (48.7, 44.3), (41.4, 51.4), (42.9, 53.1), (33.5, 62.7), (13.6, 61.8), (15.1, 59.6), (2.6, 46.9), (-3.4, 46.9),
             (-3.9, 65.0), (-9.8, 64.9), (-9.8, 67.9), (-19.8, 67.9), (-19.3, 41.0), (-25.6, 40.8), (-25.6, 43.7), (-35.6, 43.5), (-35.6, 20.2),
             (-40.4, 20.1), (-40.5, 16.7), (-56.9, 16.4), (-57.2, -27.5), (-51.2, -27.4)]
TERR = 3.6                                                  # the raised terrace in front of the main wing (the square is y = 0)
H_OCT = [(-4.6, 19.3), (15.6, 19.6), (20.9, 15.7), (38.0, 16.0), (38.0, 17.3), (35.3, 17.3), (35.5, 18.7), (51.1, 33.8), (48.6, 35.0), (48.7, 44.3),
         (41.4, 51.4), (42.9, 53.1), (33.5, 62.7), (13.6, 61.8), (15.1, 59.6), (2.6, 46.9), (-3.4, 46.9), (-4.5, 22.0)]
MASSES = [
    # name, plan, top, facade, extra
    dict(n='A', P=[(4.4, -66.6), (13.0, -66.9), (13.0, -69.6), (25.7, -69.5), (25.7, -20.2), (25.8, -14.3), (18.0, -14.38), (6.4, -14.5), (6.5, -20.5), (4.3, -20.5)],
         top=25.3, face='rib', rib=(0.0, 7), stone=[(8.7, -66.7), (13.0, -68.2), (19.3, -69.5), (21.9, -14.34)], white=[(25.75, -17.2)]),
    dict(n='B', P=[(25.7, -57.8), (37.6, -57.7), (37.8, -20.1), (25.7, -20.2)], top=8.2, face='hall'),
    dict(n='C1', P=[(-30.4, -36.8), (4.1, -36.6), (4.3, -20.5), (-4.4, -20.5), (-4.4, -22.5), (-30.4, -22.5)], top=25.3, face='rib', rib=(0.0, 7)),
    dict(n='S', P=[(-30.4, -41.5), (-20.4, -41.5), (-20.4, -36.8), (-30.4, -36.8)], top=27.8, face='stone'),
    dict(n='C2', P=[(-51.1, -31.3), (-48.1, -31.3), (-48.2, -37.2), (-30.4, -37.2), (-30.4, -22.5), (-51.1, -22.5)], top=14.8, face='rib', rib=(0.0, 4)),
    dict(n='G', P=[(-57.2, -27.5), (-51.1, -27.4), (-51.1, -22.5), (-35.6, -22.5), (-35.6, 20.2), (-40.4, 20.1), (-40.5, 16.7), (-56.9, 16.4)],
         top=4.4, face='rib', rib=(0.0, 1), roof='grass'),
    dict(n='W1', P=[(-35.6, -22.5), (-17.5, -22.5), (-17.5, 22.0), (-19.5, 22.0), (-19.3, 41.0), (-25.6, 40.8), (-25.6, 43.7), (-35.6, 43.5)],
         top=11.4, face='rib', rib=(0.0, 3)),
    dict(n='W2', P=[(-17.5, -22.5), (-4.4, -22.5), (-4.5, 22.0), (-17.5, 22.0)], top=21.6, face='rib',
         bands=[(TERR, TERR + 0.5), (6.6, 8.0), (10.1, 11.5), (13.6, 15.0), (17.1, 18.5), (20.6, 21.6)]),
    dict(n='D', P=[(-19.5, 22.0), (-4.5, 22.0), (-3.4, 46.9), (-3.9, 65.0), (-9.8, 64.9), (-9.8, 67.9), (-19.8, 67.9), (-19.3, 41.0)],
         top=25.3, face='rib', rib=(0.0, 7), stone=[(-12.0, 22.0), (-6.85, 64.95), (-9.8, 66.4), (-14.8, 67.9)]),
    dict(n='H1', P=clip(H_OCT, 0, -1, 42.0), top=16.5, face='fins'),
    dict(n='H2', P=clip(H_OCT, 0, 1, -42.0), top=10.0, face='fins'),
    dict(n='T', P=[(-4.4, -14.5), (26.0, -14.4), (26.0, 15.85), (20.9, 15.7), (15.6, 19.6), (-4.6, 19.3)], top=TERR, face='stone', roof='pave'),
]
for m in MASSES: m['P'] = ccw(m['P'])

def edge_styles(m):
    out = []; P = m['P']
    for i in range(len(P)):
        a, b = P[i], P[(i + 1) % len(P)]; nn = normal_of(a, b); mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        q = add(mid, nn, 0.6)
        nb = [o['top'] for o in MASSES if o is not m and inside(q, o['P'])]
        st = m['face']
        for key in ('stone', 'white'):
            if any(math.hypot(mid[0] - s[0], mid[1] - s[1]) < 1.0 for s in m.get(key, [])): st = key
        if nb and max(nb) >= m['top'] - 0.05: st = None
        out.append(st)
    return out

def build_mass(m):
    P = m['P']; n = len(P); styles = edge_styles(m); top = m['top']
    bands = m.get('bands') or (rib_bands(m['rib'][0], m['rib'][1], 3.5, top) if m['face'] == 'rib' else None)
    # runs of equal style
    if all(s == styles[0] for s in styles): runs = [(styles[0], list(range(n)) + [0], True)]
    else:
        k0 = next(i for i in range(n) if styles[i] != styles[i - 1]); runs = []; cur = [k0]; st = styles[k0]
        for j in range(1, n + 1):
            i = (k0 + j) % n
            cur.append(i)
            if j == n or styles[i] != st: runs.append((st, cur, False)); cur = [i]; st = styles[i]
    for st, idx, closed in runs:
        if st is None: continue
        pts = [P[i] for i in (idx[:-1] if closed else idx)]
        if st == 'rib':
            prev_s = styles[(idx[0] - 1) % n]; next_s = styles[idx[-1] % n] if not closed else 'rib'
            caps = (prev_s is None, next_s is None)
            fb.walls(pts, APRON, bands[0][0], 'plinth', closed)
            ribbons(pts, closed, bands, caps=caps, ybase=bands[0][1] - 1.0)
        elif st == 'hall':                                   # the low glass hall: two storeys of glazing, stone ends, white fascia
            fb.walls(pts, APRON, 0.0, 'plinth', closed)
            ribbons(pts, closed, [(0.0, 0.35), (6.6, top)], caps=(True, True), ybase=0.0)
            with fb.detail(1):
                for (p, t, nn, corner) in fb._bays(pts, closed, 2.5):
                    fb.box(p[0] - 0.08, p[0] + 0.08, 0.35, 6.6, p[1] - 0.08, p[1] + 0.08, 'dark') if not corner else None
        elif st == 'fins':                                   # stone with tall dark slits (the octagonal hall)
            fb.walls(pts, APRON, 0.0, 'plinth', closed)
            fb.punched(pts, 0.0, 1, top - 1.4, 'stone', 'slit', 2.4, 0.85, 1.0, top - 1.4, depth=0.7, closed=closed, top_band=1.4)
        else:
            role = {'stone': 'stone', 'white': 'white'}[st]
            fb.walls(pts, APRON, top, role, closed)
    roof_top(P, top, 'white' if m['face'] in ('rib', 'hall') else 'stone', roof_role=m.get('roof', 'roof'), drop=0.7 if m['n'] != 'T' else 0.0,
             coping=m['n'] != 'T')

def arms(u0, wc, yc, s=1.0):
    """The Kosice coat of arms, our own simplified drawing, on a wall facing +u (a viewer looks west; right hand = -w)."""
    def P(x, y, lay): return (u0 + 0.02 + lay * 0.03, yc + y * s, wc - x * s)
    def poly(pts, role, lay):
        fb.face([P(x, y, lay) for x, y in pts], [(0, 0)] * len(pts), role, (1, 0, 0))
    def shield(scale=1.0):
        out = [(-1.2 * scale, 1.5 * scale), (-1.2 * scale, -0.3 * scale)]
        for k in range(1, 8):
            a = PI + k / 8 * PI / 2; out.append((1.2 * scale * math.cos(a) + 0.0, -0.3 * scale + 1.2 * scale * math.sin(a)))
        out.append((0.0, -1.5 * scale))
        out += [(-x, y) for x, y in reversed(out[2:-1])]
        out += [(1.2 * scale, -0.3 * scale), (1.2 * scale, 1.5 * scale)]
        return out
    # mantling: red and white leaves round the shield
    for side in (-1, 1):
        for k, (y, r) in enumerate(((1.1, 'ared'), (0.3, 'white'), (-0.5, 'ared'), (-1.1, 'white'))):
            x0 = side * 1.2
            poly([(x0, y + 0.35), (x0 + side * 0.75, y + 0.1), (x0 + side * 0.55, y - 0.35), (x0, y - 0.25)][::side], r, 0)
    poly(shield(1.07), 'ared', 1)
    sh = shield(1.0)
    # barry of eight, red and white, clipped to the shield
    for k in range(8):
        y0 = -1.5 + k * 2.1 / 8; y1 = y0 + 2.1 / 8
        band = clip(clip(sh, 0, 1, -y0), 0, -1, y1)
        if len(band) >= 3: poly(band, 'ared' if k % 2 == 0 else 'white', 2)
    poly([(-1.2, 0.6), (1.2, 0.6), (1.2, 1.5), (-1.2, 1.5)], 'ablue', 2)                  # the blue chief
    for x in (-0.7, 0.0, 0.7):                                                          # three gold lilies (simplified)
        poly([(x, 1.38), (x + 0.12, 1.08), (x, 0.72), (x - 0.12, 1.08)], 'gold', 3)
        poly([(x - 0.3, 1.18), (x - 0.06, 0.98), (x - 0.12, 0.82), (x - 0.28, 0.95)], 'gold', 3)
        poly([(x + 0.3, 1.18), (x + 0.28, 0.95), (x + 0.12, 0.82), (x + 0.06, 0.98)], 'gold', 3)
        poly([(x - 0.25, 0.92), (x + 0.25, 0.92), (x + 0.25, 0.85), (x - 0.25, 0.85)], 'gold', 4)
    # crown and two winged supporters above the shield
    poly([(-0.75, 1.6), (0.75, 1.6), (0.85, 2.25), (0.45, 1.95), (0.0, 2.4), (-0.45, 1.95), (-0.85, 2.25)], 'gold', 1)
    for side in (-1, 1):
        poly([(side * 0.95, 1.55), (side * 1.25, 2.6), (side * 1.75, 2.75), (side * 1.9, 1.9), (side * 1.55, 0.6), (side * 1.3, 1.2)][::side], 'ablue', 1)
        cx, cy = side * 1.05, 2.55
        poly([(cx + 0.28 * math.cos(2 * PI * k / 10), cy + 0.28 * math.sin(2 * PI * k / 10)) for k in range(10)][::1 if side > 0 else 1], 'gold', 2)

def build_magistrat():
    for m in MASSES: build_mass(m)
    # stair tower (photo 3): a strip of red-brown glazing up its north face
    fb.box(-27.4, -23.4, 1.0, 26.6, -41.62, -41.5, 'redglass')
    # the main wing's roof pergola: posts on the east line, a white top beam, rust-coloured rafters back over the roof
    u_f = -4.45
    fb.band(offset(rect(-11.0, u_f, -22.5, 22.0), -0.5), rect(-11.0, u_f, -22.5, 22.0), 23.6, 24.4, 'white')
    for w in np.linspace(-22.0, 21.5, 9):
        fb.box(u_f - 0.4, u_f, 21.6, 23.6, w - 0.2, w + 0.2, 'white'); fb.box(-11.0, -10.6, 21.6, 23.6, w - 0.2, w + 0.2, 'white')
    with fb.detail(1):
        for w in np.arange(-20.0, 21.0, 2.75):
            fb.box(-10.6, u_f - 0.4, 23.15, 23.5, w - 0.12, w + 0.12, 'rust')
    # the white panel with the coat of arms on the east end of wing A, above the low hall B
    fb.box(25.7, 26.9, 9.2, 23.6, -22.6, -13.4, 'white')
    arms(26.9, -18.0, 16.4, 1.5)
    # B: rows of roof lights; W1 and C2: roof plant
    with fb.detail(2):
        for u in np.arange(28.5, 36.0, 2.4):
            for w in np.arange(-55.0, -23.0, 3.2): fb.box(u - 0.5, u + 0.5, 7.5, 8.1, w - 0.8, w + 0.8, 'white')
        for (u0, u1, w0, w1, h) in ((-33.0, -28.0, -10.0, -4.0, 2.6), (-32.0, -27.0, 18.0, 24.0, 2.2), (-45.0, -40.0, -34.0, -29.0, 2.0)):
            fb.box(u0, u1, 10.7 if u0 > -36 else 14.1, (10.7 if u0 > -36 else 14.1) + h, w0, w1, 'grey')
    # stairs from the square to the terrace: broad lower steps, a landing, two upper flights with the planted bed between them
    WN, WS = -14.4, 15.85
    def steps(u_lo, u_hi, y_lo, y_hi, w0, w1, n):
        for k in range(n):
            ua = u_hi - (k + 1) * (u_hi - u_lo) / n; y = y_lo + (k + 1) * (y_hi - y_lo) / n
            fb.box(ua, u_hi - k * (u_hi - u_lo) / n, APRON if k == 0 else y_lo, y, w0, w1, 'pave')
    steps(36.0, 38.4, 0.0, 0.9, WN, WS, 6)
    fb.box(26.0, 36.0, APRON, 0.9, WN, WS, 'pave')
    steps(26.0, 33.0, 0.9, TERR, WN, -4.5, 18)
    steps(26.0, 33.0, 0.9, TERR, 5.5, WS, 18)
    fb.box(25.8, 33.0, 0.9, TERR + 1.2, WN - 0.4, WN, 'white')                            # cheek wall of the north flight
    for k, (ua, ub, y) in enumerate(((30.5, 33.0, 1.7), (28.2, 30.5, 2.6), (26.0, 28.2, 3.6))):   # the bed in tiers with grasses and lavender
        fb.prism(rect(ua, ub, -4.5, 5.5), 0.9, y, 'conc', top='plant')
        with fb.detail(2):
            for w in np.arange(-3.5, 5.0, 1.8): shrub((ua + ub) / 2, w + 0.3 * (k % 2), y, 0.7, 0.9, k * 10 + int(w * 3), 'plant')
    with fb.detail(2):                                                                   # planters on the terrace edge, a few small trees
        for w in (-11.0, -7.0, 8.0, 12.0):
            fb.box(23.6, 25.0, TERR, TERR + 0.6, w - 0.7, w + 0.7, 'conc'); shrub(24.3, w, TERR + 0.6, 0.6, 0.9, int(w) + 40, 'tree')
        for (u, w) in ((8.0, -10.0), (14.0, 10.0), (2.0, 12.0)):
            fb.cyl(u, w, 0.12, TERR, TERR + 2.2, 'plinth', 5); shrub(u, w, TERR + 1.8, 1.4, 2.4, int(u * w) + 7, 'tree')
    # the paved square between the Magistrat and Trieda SNP (stops short of the lawn and the road)
    slab([(37.8, -45.0), (52.0, -45.0), (52.0, 30.5), (48.0, 30.5), (36.2, 19.0), (38.3, 17.6), (38.4, -14.4), (37.8, -14.4)], 0.05, 'pave', skirt=1.5)

# ------------------------------------------------------------------ textures
def pave_texture(folder, name, px):
    """Light grey concrete slabs 0.8 m with darker stripes every 8 m (the square's paving in the photos)."""
    from facadekit import _grid, _pernoise, _normal_from_height, rgb
    U, V = _grid(px); X, Y = U * 16.0, V * 16.0
    n1, n2 = _pernoise(px, 40, 3, 3), _pernoise(px, 5, 4, 2); g = np.random.default_rng(5)
    i, j = np.floor(X / 0.8).astype(int), np.floor(Y / 0.8).astype(int)
    tint = (0.92 + 0.12 * g.random((20, 20)))[i % 20, j % 20]
    col = rgb(0xc4bfb4)[None, None] * tint[..., None] * (0.94 + 0.08 * n1)[..., None] * (0.96 + 0.06 * n2)[..., None]
    stripe = (np.abs(X - 8.0) < 0.8) | (np.abs(Y - 8.0) < 0.8)
    col[stripe] = rgb(0x84837f) * (0.95 + 0.1 * n1[stripe])[..., None]
    fx, fy = X / 0.8 - i, Y / 0.8 - j; joint = (np.minimum(fx, 1 - fx) < 0.02) | (np.minimum(fy, 1 - fy) < 0.02)
    col[joint] *= 0.88
    h = 1.0 - joint * 0.6 + 0.1 * n1
    orm = np.zeros((px, px, 3)); orm[..., 0] = 1; orm[..., 1] = 0.85 - 0.05 * n2
    paths = {k: os.path.join(folder, f'{name}_{k}.png') for k in ('col', 'nrm', 'orm')}
    _save(paths['col'], np.clip(col, 0, 1)); _save(paths['nrm'], _normal_from_height(h, 1.0), colour=False); _save(paths['orm'], orm, colour=False)
    return paths

def tc_glass_texture(folder, name, px):
    """Trade Center curtain wall: per storey a deep blue spandrel band and a row of panes, most pale cyan-grey, every few a blue one."""
    p = fk.curtain_texture(folder, name, px, 8, 2, 1.55, 3.3, 0x9ab3c6, 0x8ea8bd, 0xc7ccd0, spandrel=0x2c4ea3, sp_h=1.15, mull_m=0.06, seed=21,
                           lit=0.45, var=0.04, dark_p=0.025, light_p=0.05, rough=(0.05, 0.1), metal=0.55, tr_m=0.1)
    # recolour some panes blue (the photo's checker of blue and pale panes): re-read and tint whole pane cells
    im = bpy.data.images.load(p['col']); a = np.array(im.pixels[:], np.float32).reshape(px, px, 4)
    g = np.random.default_rng(22); cells = g.random((2, 8)) < 0.2
    U = (np.arange(px) + 0.5) / px; cu = np.floor(U * 8).astype(int); cv = np.floor(U * 2).astype(int)
    ym = (U * 2 - cv) * 3.3; xm = (U * 8 - cu) * 1.55
    for r in range(px):
        row = cv[r]; yy = ym[r]
        if yy < 1.25 or yy > 3.25: continue
        sel = cells[row][cu] & (xm > 0.06) & (xm < 1.49)
        a[r, sel, 0] = a[r, sel, 0] * 0.45 + 0.17 * 0.55; a[r, sel, 1] = a[r, sel, 1] * 0.45 + 0.30 * 0.55; a[r, sel, 2] = a[r, sel, 2] * 0.45 + 0.64 * 0.55
    im.pixels.foreach_set(a.ravel()); im.save(); bpy.data.images.remove(im)
    return p

with fb.at(0, 0, 0, TH):
    {'tc': build_tc, 'police': build_police, 'magistrat': build_magistrat}[WHICH]()

tiles = {}
if FULL:
    if WHICH == 'tc':
        tiles['tcglass'] = dict(paths=tc_glass_texture(WORK, 'tcglass', 1024))
    elif WHICH == 'police':
        tiles['pglass'] = dict(paths=fk.curtain_texture(WORK, 'pglass', 1024, 6, 1, 1.4, 3.2, 0x7d8d98, 0x8a9aa4, 0xdedfdc, spandrel=0xe8e8e4, sp_h=1.0,
                                                        mid=2.55, mull_m=0.08, seed=31, lit=0.5, var=0.07, dark_p=0.12, light_p=0.1, blind_p=0.35,
                                                        rough=(0.06, 0.14), metal=0.4))
    else:
        tiles['rib'] = dict(paths=fk.curtain_texture(WORK, 'rib', 1024, 8, 2, 1.25, 3.5, 0x56636e, 0x67747e, 0x2b2f34, spandrel=0xe6e6e2, sp_h=1.0,
                                                     mid=2.7, mull_m=0.07, seed=41, lit=0.5, var=0.08, dark_p=0.1, light_p=0.08, blind_p=0.4,
                                                     rough=(0.06, 0.14), metal=0.45))
        tiles['stone'] = dict(paths=fk.panel_texture(WORK, 'stone', 1024, 4.8, 1.2, 0.6, 0xdccfb3, 0xd2c3a5, joint=0xb4a78e, joint_m=0.005, seed=43,
                                                     pores=0.2, veins=0.0, rough=0.7, var=0.03), ao=True)
        tiles['pave'] = dict(paths=pave_texture(WORK, 'pave', 1024), ao=True, density=0.05)

OX, OZ = ORIGINS[WHICH]
def L(x, z): return (x - OX, z - OZ)                      # city frame -> this GLB's local frame
c, s = math.cos(TH), math.sin(TH)
def G(u, y, w): return (u * c + w * s, y, -u * s + w * c)
PHOTO = (-1480.0, 795.0)                                   # the developer's photo of the Trade Center: from Toryska by the Galeria car park
if WHICH == 'tc':
    VIEWS = {'photo': ((*L(*PHOTO)[:1], 1.7, L(*PHOTO)[1]), (0.0, 13.0, 0.0), 40),
             'sw': (G(-70, 12, 80), G(0, 14, 0), 35), 'nw': (G(-80, 30, -70), G(0, 12, 0), 35), 'aerial': (G(60, 70, 70), G(0, 8, 0), 35)}
elif WHICH == 'police':
    VIEWS = {'photo': ((L(*PHOTO)[0], 1.7, L(*PHOTO)[1]), (0.0, 8.0, 0.0), 40),
             'sw': (G(-55, 8, 55), G(0, 8, 0), 35), 'aerial': (G(50, 50, 50), G(0, 6, 0), 35)}
else:
    VIEWS = {'photo': (G(62, 1.7, 24.0), G(0, 12, -6.0), 24), 'photo1': (G(95, 2.0, 45.0), G(0, 13, -10.0), 30),
             'north': (G(30, 3, -140), G(0, 12, -30), 32), 'aerial': (G(120, 110, 90), G(-5, 0, 0), 32), 'west': (G(-150, 25, 40), G(0, 10, 0), 30)}
VIEWS = {k: (tuple(v[0]) if len(v[0]) == 3 else v[0], v[1], v[2]) for k, v in VIEWS.items()}
fk.assemble(NAMES[WHICH], fb, os.path.join(OUT, NAMES[WHICH] + '.glb'), argv, size=2048 if WHICH == 'magistrat' else 1024, tiles=tiles, views=VIEWS)

# footprint for the landmark hulls (city frame), logged for the ticket
FOOT = {'tc': rect(-14.6, 15.8, -16.3, 15.3), 'police': [(-12.6, -14.2), (5.1, -14.2), (5.1, -12.9), (12.7, -12.9), (12.8, 11.4), (-12.6, 11.4)],
        'magistrat': OUTLINE_M}[WHICH]
log('footprint city', [round(v, 1) for (u, w) in FOOT for v in (OX + u * c + w * s, OZ - u * s + w * c)])

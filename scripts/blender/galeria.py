"""OC Galeria Kosice (Toryska 5, Terasa) and its surface car park (S0005 10, finished in S0006 09), each a Draco GLB with three LODs:

    Blender -b --factory-startup -P scripts/blender/galeria.py -- <out_dir> --which mall|lot [--stage geom] [--previews <dir>] [--lods]

writes <out_dir>/galeria.glb (the mall, its plaza, loading bay and roof decks) or <out_dir>/galerialot.glb (the surface car park south-west of the
mall with its sign pylon). Both GLBs share one origin, ORIGIN (city frame of js/landmarks: x east, z south, metres from the Kosice site), and no
rotation; the game puts each part on the terrain at its own height. Footprint: OpenStreetMap way 51949720 (building=retail, building:levels=4,
name Galeria; data (c) OpenStreetMap contributors, ODbL), the parking house 1528161997 and the roof deck 834301986 inside it, entrances, the plaza
fountain 576434098 and the parking aisles 295475595-295475658 of the car park. The building grid is turned 13.2 degrees (the long walls run
WNW-ESE), so everything is designed in a frame (u, w) along those walls and turned with FB.at.
References (Wikimedia Commons, looked at, not stored; list in the ticket's Comments):
  "OC Galeria Kosice.jpg" (2019, from the car park): the main block with tenant boards in a row under a sloping top storey that carries the
      big sign, the tall entrance frame with stacked boards, the glass hall on the left with its raking roof; trees in the car park.
  "OC Galeria - panoramio.jpg": the south-west corner from Toryska: the leaning prow (light bluish ribbed cladding, big red letters), the white
      blade at its east end, shopfronts with coloured awnings under it, the huge sloping roof plane of the top storey.
  "OC Galeria - panoramio (1).jpg", "Kosice, vez u Galerie.jpg": the sign pylon at the Trieda SNP / Toryska junction (a tapering steel
      frame wrapped in mesh, the name at the top, tenant boxes half way up); the block floodlit blue at night.
  "OC Galeria.jpg" (2021): the plaza: glass hall with a louvred upper storey and boards on the left, the grey main block on the right.
The sign is our own neutral text "GALERIA" in plain capitals; tenant boards are blank coloured panels (no real logos).
"""
import os, sys, math, json, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
import numpy as np
from mathutils import Vector
import facadekit as fk
from facadekit import FB, ccw, offset, normal_of
from lib import cli, log
from pipeline import _save

argv = cli(); OUT = argv[0] if argv else '/tmp'
def opt(k, d): return argv[argv.index(k) + 1] if k in argv else d
WHICH = opt('--which', 'mall'); FULL = opt('--stage', 'full') == 'full'
WORK = os.path.join(tempfile.gettempdir(), f'galeria_{WHICH}_tex'); os.makedirs(WORK, exist_ok=True)
PI = math.pi
ORIGIN = (-1430.0, 690.0)                      # city frame; js/landmarks/galeria.ts places both GLBs here
TH = math.radians(13.2)                        # the frame (u, w): u along the long walls (ESE), w across them (SSW)

# ------------------------------------------------------------------ heights (metres above the plaza)
GF = 6.4                 # retail ground floor
WW_TOP = 8.8             # west wing: two storeys of shops and offices
PH_DECK, PH_ROOF = GF, 9.8   # parking house: covered deck over the hypermarket, cars on the roof
GH_TOP = 12.6            # hall between the parking house and the plaza
MB_TOP = 18.0            # main block (parapet top); the top storey rises to TOP (panoramio photo: shops 4.5 m, parapet ~18 m, ridge ~27 m)
TOP = 27.0
EAVE_IN = 8.5            # the sloping roof plane of the top storey rises over 8.5 m from the west wall
def prow_w(y): return 73.5 + 0.2 * max(0.0, y - 5.0)      # the south wall leans out 0.2 m per metre above 5 m
def east_u(w): return 85.1 - (w - 6.5) * 4.2 / 67.0         # the east wall runs a little off the grid (OSM)

# ------------------------------------------------------------------ roles
ROLES = {
    'grey': dict(col=0x8e9398, col2=0x858a8f, noise=3.0, rough=0.7, density=0.35),
    'dark': dict(col=0x30353b, rough=0.45, metal=0.5, density=0.35),
    'white': dict(col=0xeceeed, rough=0.5, metal=0.1, density=0.45),
    'roof': dict(col=0x7e807d, col2=0x8b8d89, noise=4.0, rough=0.92, density=0.08),
    'plinth': dict(col=0x8a8b86, rough=0.9, density=0.03),                 # the apron below the plaza level (sinks into the terrain)
    'frame': dict(col=0x4d4744, col2=0x463f3c, noise=2.0, rough=0.5, metal=0.3, density=0.35),
    'conc': dict(col=0xa7a69f, col2=0x9b9a93, noise=3.0, rough=0.88, density=0.2),
    'louvre': dict(col=0xbfc5ca, rough=0.35, metal=0.6, density=0.35),
    'wedge': dict(col=0xdde3ea, col2=0xd3dae2, noise=6.0, rough=0.4, metal=0.3, emit=(0x3c6fe0, 0.55), density=0.25),
    'rib': dict(col=0xaebdd0, col2=0xa4b3c7, noise=5.0, rough=0.4, metal=0.4, emit=(0x3c6fe0, 0.3), density=0.25),
    'red': dict(col=0xd0261f, rough=0.4, emit=(0xff3226, 1.6), density=0.5),
    'b1': dict(col=0x2a63b8, rough=0.35, emit=(0x4f8cff, 0.9), density=0.6),
    'b2': dict(col=0xe6bf1e, rough=0.35, emit=(0xffd84a, 0.9), density=0.6),
    'b3': dict(col=0x2f8a4c, rough=0.35, emit=(0x57d07c, 0.9), density=0.6),
    'b4': dict(col=0xf0eee6, rough=0.35, emit=(0xfff4dc, 0.9), density=0.6),
    'b5': dict(col=0xc23a32, rough=0.35, emit=(0xff6050, 0.9), density=0.6),
    'b6': dict(col=0x6b3f98, rough=0.35, emit=(0xa070ff, 0.9), density=0.6),
    'screen': dict(col=0x20242a, rough=0.2, emit=(0x9fd0ff, 1.0), density=0.6),
    'pave': dict(col=0xb3ada2, col2=0xa49e93, noise=1.5, rough=0.85, density=0.08),
    'asph': dict(col=0x505255, col2=0x4a4c4f, noise=2.0, rough=0.9, density=0.12),
    'grass': dict(col=0x6a8c45, col2=0x5e7f3d, noise=2.0, rough=0.95, density=0.06),
    'water': dict(col=0x3f6f86, rough=0.08, metal=0.3, density=0.2),
    'tree': dict(col=0x3f6b34, col2=0x4f7d3c, noise=1.0, rough=0.9, density=0.3),
    'trunk': dict(col=0x5a4636, rough=0.9, density=0.3),
    'metal': dict(col=0xaeb3b6, col2=0xa2a7aa, noise=2.0, rough=0.5, metal=0.5, density=0.3),
    'shutter': dict(col=0x9aa1a7, rough=0.5, metal=0.4, density=0.4),
    'rubber': dict(col=0x1d1e20, rough=0.8, density=0.1),
    'lamp': dict(col=0xf2f0e6, rough=0.3, emit=(0xfff0c8, 2.0), density=0.6),
    'carglass': dict(col=0x1c2329, rough=0.1, metal=0.4, density=0.06),
    'c1': dict(col=0xdedfdc, rough=0.3, metal=0.4, density=0.06), 'c2': dict(col=0x2a2c30, rough=0.3, metal=0.4, density=0.06),
    'c3': dict(col=0x9ea4aa, rough=0.3, metal=0.5, density=0.06), 'c4': dict(col=0x8c2a26, rough=0.3, metal=0.4, density=0.06),
    'c5': dict(col=0x2d4e7e, rough=0.3, metal=0.4, density=0.06), 'c6': dict(col=0x5f6b5e, rough=0.3, metal=0.4, density=0.06),
    'mesh': dict(col=0xa3a9ae, col2=0x969ca1, noise=1.0, rough=0.55, metal=0.6, density=0.35),
    'glass': dict(col=0x5b7584, rough=0.08, metal=0.7, tile=dict(pu=8 * 1.6, bay=1.6, storeys=2, storey=3.2)),
    'panel': dict(col=0xa6acb2, rough=0.45, metal=0.2, tile=dict(pu=6.0, pv=6.0)),
    'lot': dict(col=0x505255, rough=0.9, tile=dict(pu=16.0, pv=15.0)),
}
BOARDS = ['b1', 'b2', 'b3', 'b4', 'b5', 'b6']
CARS = ['c1', 'c1', 'c2', 'c2', 'c3', 'c3', 'c4', 'c5', 'c6']
fk.define_roles(ROLES)
fb = FB(WHICH)

# ------------------------------------------------------------------ fit to the OSM outline (2026-12 trace of way 51949720)
# The mall below was drawn on design lines that sit about 1.7 m east of the current OSM outline. FIT_U / FIT_W map each design line (old) to the
# OSM line (new) in the (u, w) frame, piecewise linear in between (scale within 2 %), applied to every vertex placed straight in the (u, w) frame.
# Parts already traced on the current data (fountain, plaza fittings) are built with `exact()` and skip the fit.
FIT_U = [(-62.0, -63.8), (-48.6, -50.4), (-29.1, -30.9), (5.9, 4.2), (54.9, 53.1), (61.4, 59.7), (89.6, 88.3)]
FIT_W = [(-92.8, -92.4), (-88.1, -87.9), (-82.9, -82.6), (-17.0, -16.6), (-16.6, -16.2), (-2.4, -2.0), (6.5, 6.9), (9.9, 10.2), (73.5, 74.0)]
def _fit(T, v):
    if v <= T[0][0]: return v + T[0][1] - T[0][0]
    for (a0, a1), (b0, b1) in zip(T, T[1:]):
        if v <= b0: return a1 + (v - a0) * (b1 - a1) / (b0 - a0)
    return v + T[-1][1] - T[-1][0]
_FIT = [WHICH == 'mall']
def exact():
    old = [True]
    def e(): old[0] = _FIT[0]; _FIT[0] = False
    def x(): _FIT[0] = old[0]
    return FB._Ctx(e, x)
_g_plain = fb._g
def _g_fit(x, y, z):
    px, py, pz, ry = fb.stack[-1]
    if _FIT[0] and px == 0 and pz == 0 and abs(ry - TH) < 1e-9: x, z = _fit(FIT_U, x), _fit(FIT_W, z)
    return _g_plain(x, y, z)
fb._g = _g_fit
rng = np.random.default_rng(10)

# ------------------------------------------------------------------ small helpers in the (u, w) frame (inside fb.at(..., TH))
def rect(u0, u1, w0, w1): return ccw([(u0, w0), (u1, w0), (u1, w1), (u0, w1)])
def sub(a, b): return (a[0] - b[0], a[1] - b[1])
def add(a, b, k=1.0): return (a[0] + b[0] * k, a[1] + b[1] * k)
def length(a, b): return math.hypot(b[0] - a[0], b[1] - a[1])
def unit(a, b): l = length(a, b); return ((b[0] - a[0]) / l, (b[1] - a[1]) / l)
def side(a, b, n):
    """a, b ordered so that the wall a->b has outward normal n (FB.wall puts the normal on the right of a->b)."""
    nn = normal_of(a, b)
    return (a, b) if nn[0] * n[0] + nn[1] * n[1] > 0 else (b, a)

def wall(a, b, y0, y1, role, n, s0=0.0):
    a, b = side(a, b, n); fb.wall(a, b, y0, y1, role, s0=s0, nrm=n)

def slab(P, y, role, skirt=0.0, uvf=None):
    """Horizontal plan polygon at y facing up, with an apron down to y - skirt round its edge (sinks into the terrain)."""
    P = ccw(P)
    if uvf: fb.face([(x, y, z) for x, z in P], [uvf(x, z) for x, z in P], role, (0, 1, 0))
    else: fb.cap(P, y, role)
    if skirt:
        for i in range(len(P)):
            a, b = P[i], P[(i + 1) % len(P)]; fb.wall(a, b, y - skirt, y, 'plinth')

def shopband(a, b, y0, y1, n, d=0.35, bay=3.2, mull=True):
    """Shop glazing between a and b on a facade line with outward normal n: glass set d back, jambs, soffit, mullions and a door transom (LOD1+ drops them)."""
    a, b = side(a, b, n); t = unit(a, b); L = length(a, b)
    ai, bi = add(a, n, -d), add(b, n, -d)
    fb.walls([ai, bi], y0, y1, 'glass', closed=False, ybase=y0, storey=3.2)
    fb.wall(a, ai, y0, y1, 'dark', nrm=t); fb.wall(bi, b, y0, y1, 'dark', nrm=(-t[0], -t[1]))
    fb.face([(a[0], y1, a[1]), (b[0], y1, b[1]), (bi[0], y1, bi[1]), (ai[0], y1, ai[1])], [(0, 0)] * 4, 'dark', (0, -1, 0))
    if mull:
        nb = max(1, round(L / bay)); step = L / nb
        with fb.detail(1):
            for k in range(1, nb):
                p = add(a, t, k * step); q0 = add(p, t, -0.06); q1 = add(p, t, 0.06)
                fb.wall(q0, q1, y0, y1, 'dark', nrm=n)
                fb.wall(add(q0, n, -d), q0, y0, y1, 'dark', nrm=(-t[0], -t[1])); fb.wall(q1, add(q1, n, -d), y0, y1, 'dark', nrm=t)
            fb.band([add(a, n, -d), add(b, n, -d)], [a, b], y0 + 2.9, y0 + 3.05, 'dark', closed=False)   # transom over the doors

def boardrow(a, b, y, h, n, specs, proud=0.22):
    """Tenant boards on a facade: specs = [(s0, s1, role)] along a->b; a box `proud` in front of the wall, a dark edge."""
    a, b = side(a, b, n); t = unit(a, b)
    for s0, s1, role in specs:
        p0, p1 = add(a, t, s0), add(a, t, s1); o0, o1 = add(p0, n, proud), add(p1, n, proud)
        fb.wall(o0, o1, y, y + h, role, nrm=n)
        fb.wall(p0, o0, y, y + h, 'dark', nrm=(-t[0], -t[1])); fb.wall(o1, p1, y, y + h, 'dark', nrm=t)
        fb.face([(p0[0], y + h, p0[1]), (p1[0], y + h, p1[1]), (o1[0], y + h, o1[1]), (o0[0], y + h, o0[1])], [(0, 0)] * 4, 'dark', (0, 1, 0))
        fb.face([(p0[0], y, p0[1]), (p1[0], y, p1[1]), (o1[0], y, o1[1]), (o0[0], y, o0[1])], [(0, 0)] * 4, 'dark', (0, -1, 0))

def louvres(a, b, y0, y1, n, pitch=0.6, d=0.7, blade=0.28, lod=1):
    """Louvre screen: a dark wall d back (the deck behind), horizontal aluminium blades on the facade line, end jambs."""
    a, b = side(a, b, n); t = unit(a, b)
    ai, bi = add(a, n, -d), add(b, n, -d)
    fb.wall(ai, bi, y0, y1, 'dark', nrm=n)
    fb.wall(a, ai, y0, y1, 'louvre', nrm=t); fb.wall(bi, b, y0, y1, 'louvre', nrm=(-t[0], -t[1]))
    with fb.detail(lod):
        y = y0 + pitch * 0.5
        while y < y1 - 0.05:
            q0, q1 = add(a, n, 0.0), add(b, n, 0.0); r0, r1 = add(a, n, -blade), add(b, n, -blade)
            fb.face([(q0[0], y - 0.09, q0[1]), (q1[0], y - 0.09, q1[1]), (q1[0], y + 0.09, q1[1]), (q0[0], y + 0.09, q0[1])], [(0, 0)] * 4, 'louvre', (n[0], 0, n[1]))
            fb.face([(q0[0], y + 0.09, q0[1]), (q1[0], y + 0.09, q1[1]), (r1[0], y + 0.16, r1[1]), (r0[0], y + 0.16, r0[1])], [(0, 0)] * 4, 'louvre', (n[0] * 0.3, 1, n[1] * 0.3))
            fb.face([(q0[0], y - 0.09, q0[1]), (q1[0], y - 0.09, q1[1]), (r1[0], y - 0.02, r1[1]), (r0[0], y - 0.02, r0[1])], [(0, 0)] * 4, 'louvre', (0, -1, 0))
            y += pitch

def parapet(P, y0, y1, role, inner=0.3):
    """Parapet round a closed plan P (outer line): outer face, inner face, coping."""
    P = ccw(P); I = offset(P, -inner)
    fb.walls(P, y0, y1, role)
    fb.walls(I[::-1], y0, y1, role)
    fb.band(I, P, y1, y1 + 0.001, role, front=False, bottom=False)

_text_cache = {}
def text_mesh(s):
    """Plain capitals from Blender's built-in font as triangles (letter frame: x along the text, centred; y up from the baseline, cap height 0.73;
    z = thickness, -0.08..0.08)."""
    if s in _text_cache: return _text_cache[s]
    cu = bpy.data.curves.new('txt', 'FONT'); cu.body = s; cu.size = 1.0; cu.extrude = 0.08; cu.offset = 0.02; cu.resolution_u = 3; cu.align_x = 'CENTER'
    o = bpy.data.objects.new('txt', cu); bpy.context.scene.collection.objects.link(o)
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces[:])
    tris = [([tuple(v.co) for v in f.verts], tuple(f.normal)) for f in bm.faces]
    bm.free(); bpy.data.objects.remove(o); bpy.data.curves.remove(cu)
    _text_cache[s] = tris; return tris

def letters(s, anchor, t, up, n, cap, role='red', gap=0.12):
    """Text `s` with cap height `cap` (metres), centred on anchor (u, y, w) along t, letters standing on `up`, their backs `gap` in front of the
    surface along n (all unit 3-vectors in (u, y, w)). The text reads left to right for a viewer facing -n: t is flipped if t x up points
    into the wall (a mirrored text would otherwise come out)."""
    k = cap / 0.73
    cr = (t[1] * up[2] - t[2] * up[1], t[2] * up[0] - t[0] * up[2], t[0] * up[1] - t[1] * up[0])
    if sum(cr[i] * n[i] for i in range(3)) < 0: t = tuple(-x for x in t)
    def P(x, y, z):
        zz = (z + 0.08) * k * 0.7 + gap
        return tuple(anchor[i] + t[i] * x * k + up[i] * y * k + n[i] * zz for i in range(3))
    for vs, nr in text_mesh(s):
        pts = [P(*v) for v in vs]
        N = tuple(t[i] * nr[0] + up[i] * nr[1] + n[i] * nr[2] for i in range(3))
        fb.face(pts, [(p[0], p[1]) for p in pts], role, N)

def tree(u, w, y, h=7.0, r=2.4, seed=0):
    """Low-poly broadleaf: a trunk and a crown of two squashed icosahedra."""
    fb.cyl(u, w, 0.16, y, y + h * 0.45, 'trunk', 5, top=False)
    g = np.random.default_rng(seed)
    for (du, dw, dy, rr) in ((0, 0, h * 0.62, r), (g.normal(0, 0.5), g.normal(0, 0.5), h * 0.82, r * 0.72)):
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0)
        for f in bm.faces:
            pts = [(u + du + v.co.x * rr, y + dy + v.co.z * rr * 0.8, w + dw + v.co.y * rr) for v in f.verts]
            fb.face(pts, [(p[0] * 0.3, p[2] * 0.3) for p in pts], 'tree', (f.normal.x, f.normal.z, f.normal.y))
        bm.free()

def car(u, w, y, ang, role):
    """Low-poly car (4.3 x 1.8 m): a body with chamfered ends, a cabin with dark glass, dark wheel arches. ang: heading in the (u, w) plane."""
    c, s = math.cos(ang), math.sin(ang)
    def P(x, yy, z): return (u + x * c - z * s, y + yy, w + x * s + z * c)
    def N(x, yy, z): return (x * c - z * s, yy, x * s + z * c)
    prof = [(-2.15, 0.28), (2.15, 0.28), (2.2, 0.62), (2.0, 0.9), (-2.05, 0.95), (-2.18, 0.65)]          # side profile (x, y), nose at +x
    cab = [(-1.55, 0.95), (1.0, 0.92), (0.25, 1.42), (-1.25, 1.45)]
    hw, cw = 0.9, 0.76
    for pr, half, r_side, r_cap in ((prof, hw, role, role), (cab, cw, 'carglass', role)):
        n = len(pr)
        for i in range(n):
            (x0, y0), (x1, y1) = pr[i], pr[(i + 1) % n]; nx, ny = (y1 - y0), -(x1 - x0); l = math.hypot(nx, ny) or 1
            rr = r_cap if (pr is cab and y0 > 1.3 and y1 > 1.3) else (r_side if pr is cab else role)
            fb.face([P(x0, y0, -half), P(x1, y1, -half), P(x1, y1, half), P(x0, y0, half)], [(0, 0)] * 4, rr, N(-nx / l, -ny / l, 0))
        for sz in (-half, half):
            fb.face([P(x, yy, sz) for x, yy in pr], [(0, 0)] * n, r_side if pr is cab else role, N(0, 0, 1 if sz > 0 else -1))
    for wx in (-1.35, 1.35):                                              # wheels: dark blocks under the body
        for sz in (-0.92, 0.92):
            q = [P(wx - 0.32, 0.0, sz - 0.1 * (sz > 0)), P(wx + 0.32, 0.0, sz - 0.1 * (sz > 0)), P(wx + 0.32, 0.6, sz - 0.1 * (sz > 0)), P(wx - 0.32, 0.6, sz - 0.1 * (sz > 0))]
            q2 = [(p[0], p[1], p[2]) for p in q]
            fb.face(q2, [(0, 0)] * 4, 'rubber', N(0, 0, 1 if sz > 0 else -1))

# ------------------------------------------------------------------ parking modules (shared by the decks and the surface car park)
def stall_uv(u0, w0):
    def f(x, z): return ((x - u0) / 16.0, (z - w0) / 15.0)
    return f

def parking(u_aisle0, n_mod, w0, n_stall, y, fill, islands=(), seed=1):
    """n_mod modules of 16 m along u starting at aisle centre u_aisle0 (6 m aisle, two rows of 5 m stalls, the next aisle), stalls 2.5 m along w from w0.
    Returns the parked cars as (u, w, heading). islands: stall indices that are planting islands (both rows) with a tree."""
    g = np.random.default_rng(seed); out = []
    for m in range(n_mod):
        ua = u_aisle0 + 16 * m
        for row, (uc, head) in enumerate(((ua + 5.5, PI), (ua + 10.5, 0.0))):
            for k in range(n_stall):
                if k in islands: continue
                if g.random() > fill: continue
                wc = w0 + 1.25 + 2.5 * k
                h = head + (PI if g.random() < 0.25 else 0.0) + g.normal(0, 0.03)
                out.append((uc + g.normal(0, 0.08), wc + g.normal(0, 0.08), h))
        for k in islands:
            wc = w0 + 1.25 + 2.5 * k
            P = rect(ua + 3.4, ua + 12.6, wc - 0.9, wc + 0.9)
            fb.prism(P, y, y + 0.16, 'conc', top='grass')
            with fb.detail(2): tree(ua + 8.0, wc, y + 0.16, 7.5, 2.3, seed + k + 7 * m)
    return out

def place_cars(cars, y):
    with fb.detail(2):
        for i, (u, w, h) in enumerate(cars): car(u, w, y, h, CARS[i * 7 % len(CARS)])

def lamp_post(u, w, y, h=8.0, arms=2):
    with fb.detail(1):
        fb.cyl(u, w, 0.09, y, y + h, 'dark', 5)
        for k in range(arms):
            a = PI * k
            du, dw = math.cos(a) * 0.9, math.sin(a) * 0.9
            fb.box(u + du - 0.35, u + du + 0.35, y + h - 0.15, y + h + 0.05, w + dw - 0.18, w + dw + 0.18, 'lamp')

# ================================================================== the mall
def build_mall():
    # ---- ground below everything: a plinth wall round the whole outline (the terrain may fall away from the placed height)
    OUTLINE = [(-62.0, -82.9), (-29.1, -82.9), (-29.1, -92.8), (54.9, -92.8), (54.9, -88.1), (89.9, -88.1), (89.4, -16.6), (61.4, -16.6), (61.4, 6.5),
               (east_u(6.5), 6.5), (east_u(73.5), 73.5), (5.9, 73.5), (5.9, 9.9), (-48.6, 9.9), (-48.6, -2.4), (-62.0, -2.4)]
    fb.walls(ccw(OUTLINE), -6.0, 0.0, 'plinth')

    # ---- west wing: shops on the ground floor facing the service road, a storey of offices with a ribbon window
    a, b = (-62.0, -2.4), (-62.0, -82.9)
    shopband(a, b, 0, 4.2, (-1, 0))
    wall(a, b, 4.2, WW_TOP, 'panel', (-1, 0))
    with fb.detail(2): fb.band([(-61.8, -3.0), (-61.8, -82.3)], [(-62.3, -3.0), (-62.3, -82.3)], 4.2, 4.5, 'dark', closed=False)      # fascia over the shops
    for (p, q, n) in (((-62.0, -2.4), (-48.6, -2.4), (0, 1)), ((-62.0, -82.9), (-48.6, -82.9), (0, -1))):
        shopband(p, q, 0, 4.2, n) if n[1] > 0 else wall(p, q, 0, 4.2, 'grey', n)
        wall(p, q, 4.2, WW_TOP, 'panel', n)
    # ribbon window in the upper storey of the west face (a dark glass band in a recess)
    with fb.detail(2):
        for (w0, w1) in ((-80.5, -44.0), (-41.0, -5.0)):
            p, q = (-62.0, w0), (-62.0, w1); pi, qi = (-61.75, w0), (-61.75, w1)
            fb.wall(pi, qi, 5.6, 7.6, 'glass', nrm=(-1, 0), ybase=4.6, storey=3.2)
            fb.wall(p, pi, 5.6, 7.6, 'dark', nrm=(0, 1)); fb.wall(qi, q, 5.6, 7.6, 'dark', nrm=(0, -1))
            fb.face([(p[0], 7.6, p[1]), (q[0], 7.6, q[1]), (qi[0], 7.6, qi[1]), (pi[0], 7.6, pi[1])], [(0, 0)] * 4, 'dark', (0, -1, 0))
            fb.face([(p[0], 5.6, p[1]), (q[0], 5.6, q[1]), (qi[0], 5.6, qi[1]), (pi[0], 5.6, pi[1])], [(0, 0)] * 4, 'dark', (0, 1, 0))
    WWp = rect(-62.0, -48.6, -82.9, -2.4)
    fb.cap(offset(WWp, -0.3), WW_TOP - 0.5, 'roof'); parapet(WWp, WW_TOP - 0.5, WW_TOP, 'panel')
    boardrow((-62.0, -2.4), (-62.0, -82.9), 2.9, 1.0, (-1, 0), [(6, 11, 'b3'), (20, 25, 'b5'), (31, 36, 'b4'), (47, 53, 'b1'), (62, 67, 'b2')], proud=0.5)
    # the car entrance of the parking house at the south end of the west wing: a dark opening, a height bar, a blue P board
    with fb.detail(1):
        fb.box(-63.6, -63.0, 0, 3.1, -1.0, 7.5, 'dark')
    boardrow((-62.0, -2.4), (-48.6, -2.4), 4.6, 1.2, (0, 1), [(1.0, 2.6, 'b1')], proud=0.3)

    # ---- parking house: hypermarket below, a covered deck behind louvres, cars on the roof
    PH = ccw([(-48.6, -82.9), (-29.1, -82.9), (-29.1, -92.8), (54.9, -92.8), (54.9, -17.0), (-48.6, -17.0)])
    for (p, q, n) in (((-48.6, -82.9), (-29.1, -82.9), (0, -1)), ((-29.1, -82.9), (-29.1, -92.8), (-1, 0)), ((-29.1, -92.8), (54.9, -92.8), (0, -1))):
        wall(p, q, 0, GF, 'grey', n)
        louvres(p, q, GF, PH_ROOF + 1.1, n)
    louvres((-48.6, -17.0), (-48.6, -82.9), WW_TOP, PH_ROOF + 1.1, (-1, 0))
    louvres((54.9, -17.0), (54.9, -88.1), GF + 1.1, PH_ROOF + 1.1, (1, 0))
    # service doors on the north (back) wall
    with fb.detail(1):
        for u in (-20.0, 4.0, 30.0):
            fb.box(u - 2.0, u + 2.0, 0.0, 4.2, -93.0, -92.8, 'shutter')
    Pin = offset(PH, -0.7)
    PHu0 = -45.0
    slab(Pin, PH_ROOF, 'lot', uvf=stall_uv(PHu0, -89.0))
    fb.walls(Pin[::-1], PH_ROOF, PH_ROOF + 1.1, 'conc'); fb.band(Pin, offset(PH, 0.0), PH_ROOF + 1.1, PH_ROOF + 1.16, 'conc', front=False, bottom=False)
    cars = parking(PHu0, 6, -89.0, 27, PH_ROOF, 0.62, islands=(), seed=3)
    cars = [c for c in cars if c[0] < 52.0 and not (c[0] < -29.1 and c[1] < -81.5)]
    place_cars(cars, PH_ROOF)
    for (u, w) in ((-37.0, -86.0), (47.5, -22.0)):                     # stair and lift towers on the roof deck
        fb.box(u - 3.0, u + 3.0, PH_ROOF, PH_ROOF + 3.8, w - 2.6, w + 2.6, 'white')
        with fb.detail(1): fb.box(u - 2.0, u + 2.0, PH_ROOF + 0.2, PH_ROOF + 3.2, w + 2.6, w + 2.7, 'glass')
    for m in range(7):
        for w in (-80.0, -55.0, -30.0):
            lamp_post(PHu0 + 16 * m, w, PH_ROOF, 7.0)

    # ---- roof deck on the north-east block (OSM 834301986, layer 1)
    NE = rect(54.9, 89.6, -88.1, -16.6)
    for (p, q, n) in (((54.9, -88.1), (89.9, -88.1), (0, -1)), ((89.9, -88.1), (89.4, -16.6), (1, 0)), ((89.4, -16.6), (61.4, -16.6), (0, 1))):
        wall(p, q, 0, GF, 'grey', n)
    NEin = offset(NE, -0.4)
    slab(NEin, GF, 'lot', uvf=stall_uv(56.0, -86.0))
    parapet(ccw([(54.9, -88.1), (89.9, -88.1), (89.4, -16.6), (54.9, -16.6)]), GF, GF + 1.1, 'conc', inner=0.35)
    cars = parking(56.0, 2, -86.0, 27, GF, 0.6, seed=5)
    place_cars([c for c in cars if c[0] < 88.0], GF)
    for w in (-75.0, -45.0):
        lamp_post(56.0, w, GF, 6.5); lamp_post(72.0, w, GF, 6.5); lamp_post(88.0, w, GF, 6.5)

    # ---- hall between the parking house and the plaza: shops behind glass, a louvred upper storey with boards; the glass corner pavilion
    gh_s = ((-48.6, 9.9), (5.9, 9.9))
    shopband((-26.0, 9.9), (5.9, 9.9), 0, GF - 0.6, (0, 1))
    wall((-26.0, 9.9), (5.9, 9.9), GF - 0.6, GF, 'dark', (0, 1))
    louvres((-26.0, 9.9), (5.9, 9.9), GF, GH_TOP, (0, 1), pitch=0.55, lod=2)
    boardrow((-26.0, 9.9), (5.9, 9.9), 7.2, 1.6, (0, 1), [(1.0, 5.6, 'b4'), (6.4, 11.0, 'b3'), (11.8, 16.4, 'b1'), (17.2, 21.8, 'b5'), (22.6, 27.2, 'b2'), (28.0, 31.2, 'b6')])
    boardrow((-26.0, 9.9), (5.9, 9.9), 9.7, 1.6, (0, 1), [(1.0, 5.6, 'b1'), (6.4, 11.0, 'b6'), (11.8, 16.4, 'b4'), (17.2, 21.8, 'b2'), (22.6, 27.2, 'b3')])
    # corner pavilion (u -48.6..-26): a two-storey curtain wall on the plaza and the car park side, under a raking roof plate
    PAV = rect(-48.6, -26.0, -6.0, 9.9)
    for (p, q, n) in (((-48.6, 9.9), (-26.0, 9.9), (0, 1)), ((-48.6, -2.4), (-48.6, 9.9), (-1, 0))):
        a2, b2 = side(p, q, n)
        fb.curtain([a2, b2], 0, GH_TOP, 4.2, 'glass', 'dark', depth=0.2, closed=False, parapet=0.0, roof=None)
    # raking roof: 12.9 at the back, 15.4 at the front corner, overhanging 2.8 m on the two glass sides
    r0 = [(-51.4, -6.0, 13.0), (-26.0, -6.0, 13.0), (-26.0, 12.7, 14.6), (-51.4, 12.7, 15.4)]
    def rf(pts, dy): return [(u, y + dy, w) for (u, w, y) in pts]
    fb.face(rf(r0, 0.35), [(0, 0)] * 4, 'white', (0.05, 1, 0.12))
    fb.face(rf(r0, 0.0), [(0, 0)] * 4, 'white', (0, -1, 0))
    for i in range(4):
        p, q = r0[i], r0[(i + 1) % 4]; mu, mw = (p[0] + q[0]) / 2 + 38.7, (p[1] + q[1]) / 2 - 3.35
        fb.face([(p[0], p[2], p[1]), (q[0], q[2], q[1]), (q[0], q[2] + 0.35, q[1]), (p[0], p[2] + 0.35, p[1])], [(0, 0)] * 4, 'dark', (mu, 0, mw))
    for (u, w) in ((-50.6, 11.9),):                                                   # one slim column under the overhanging corner
        fb.cyl(u, w, 0.18, 0.0, 15.2, 'white', 8, top=False)
    letters('GALERIA', (-37.3, 10.6, 10.0), (1, 0, 0), (0, 1, 0), (0, 0, 1), 1.3)       # the name on the pavilion glass, as on the real hall
    # the rest of the hall roof, and its north wall above the parking house roof
    GHr = ccw([(-26.0, -17.0), (5.9, -17.0), (5.9, 9.9), (-26.0, 9.9)])
    fb.cap(offset(GHr, -0.3), GH_TOP, 'roof'); parapet(GHr, GH_TOP, GH_TOP + 0.6, 'panel')
    fb.cap(rect(-48.6, -26.0, -17.0, -6.0), GH_TOP, 'roof')
    wall((-48.6, -17.0), (5.9, -17.0), PH_ROOF, GH_TOP + 0.6, 'panel', (0, -1))
    wall((-48.6, -17.0), (-48.6, -6.0), WW_TOP, GH_TOP, 'panel', (-1, 0))
    wall((-48.6, -6.0), (-48.6, -2.4), WW_TOP, GH_TOP, 'panel', (-1, 0))
    # entrance canopy west of the pavilion over the walk from the car park (OSM building=roof 1390953126)
    with fb.detail(2):
        fb.box(-58.6, -48.6, 4.4, 4.75, -1.2, 9.0, 'white')
        for (u, w) in ((-58.0, -0.6), (-58.0, 8.4)): fb.cyl(u, w, 0.12, 0.0, 4.4, 'dark', 6, top=False)

    # ---- main block: north part with a flat roof, south part with the top storey under a sloping roof plane, the leaning prow on Toryska
    # west wall on the plaza: shops, boards, the entrance frame
    yshop = 5.2
    wN, wE0, wE1 = 9.9, 45.9, 54.9                            # entrance frame between wE0 and wE1
    shopband((5.9, wN), (5.9, wE0), 0, yshop, (-1, 0)); shopband((5.9, wE1), (5.9, 73.5), 0, yshop, (-1, 0))
    fb.face([(5.9, yshop, wN), (5.9, yshop, 73.5), (5.9, MB_TOP, prow_w(MB_TOP)), (5.9, MB_TOP, wN)], [(wN / 6, yshop / 6), (73.5 / 6, yshop / 6), (prow_w(MB_TOP) / 6, MB_TOP / 6), (wN / 6, MB_TOP / 6)], 'panel', (-1, 0, 0))
    fb.face([(5.9, 0, wE0), (5.9, 0, wE1), (5.9, yshop, wE1), (5.9, yshop, wE0)], [(0, 0)] * 4, 'glass', (-1, 0, 0))
    boardrow((5.9, wN), (5.9, 73.5), 14.9, 1.7, (-1, 0), [(1.0, 6.0, 'b5'), (7.0, 12.0, 'b4'), (13.0, 18.5, 'b1'), (19.5, 25.0, 'b2'), (26.0, 31.5, 'b3'),
                                                          (32.5, 38.0, 'b6'), (39.0, 44.5, 'b4'), (45.5, 51.0, 'b1'), (52.0, 55.0, 'b2')])
    with fb.detail(2):                                       # wall vents and spot lights (r1: small grilles in rows)
        for w in np.arange(13.0, 70.0, 7.2):
            if wE0 - 2 < w < wE1 + 2: continue
            fb.box(5.5, 5.9, 8.0, 8.6, w - 0.9, w + 0.9, 'louvre')
    # the tall entrance frame with stacked boards over glass doors
    with fb.at(0, 0, 0):
        F0, F1, d = wE0 - 0.9, wE1 + 0.9, 1.3
        fb.prism(rect(5.9 - d, 5.9, F0, F0 + 0.9), 0, 14.6, 'frame', top='frame')
        fb.prism(rect(5.9 - d, 5.9, F1 - 0.9, F1), 0, 14.6, 'frame', top='frame')
        fb.prism(rect(5.9 - d, 5.9, F0, F1), 13.7, 14.6, 'frame', top='frame', bottom='frame')
        fb.prism(rect(5.9 - d, 5.9, F0, F1), 4.3, 4.6, 'dark', top='dark', bottom='dark')          # canopy over the doors
        specs = []
        for r, y in enumerate((5.0, 6.6, 8.2, 9.8, 11.4)):
            for c in range(3):
                specs.append((y, 1.0 + c * 2.4, 3.2 + c * 2.4, BOARDS[(r * 3 + c * 2) % 6]))
        for (y, s0, s1, role) in specs:
            boardrow((5.9, wE0), (5.9, wE1), y, 1.35, (-1, 0), [(s0, s1, role)], proud=0.15)
        letters('GALERIA', (5.9 - d, 13.82, (F0 + F1) / 2), (0, 0, 1), (0, 1, 0), (-1, 0, 0), 0.62, gap=0.03)      # on the lintel
    # north part: flat roof at MB_TOP; its north wall rises over the parking house and the roof deck
    MBn = ccw([(5.9, -17.0), (61.4, -17.0), (61.4, 6.5), (east_u(6.5), 6.5), (east_u(25.0), 25.0), (5.9, 25.0)])
    wall((5.9, -17.0), (54.9, -17.0), PH_ROOF, MB_TOP, 'panel', (0, -1))
    wall((54.9, -17.0), (61.4, -17.0), GF, MB_TOP, 'panel', (0, -1))
    # loading bay: the dock wall facing east, three doors with seals, a canopy, the yard
    wall((61.4, -16.6), (61.4, 6.5), 0, MB_TOP, 'panel', (1, 0))
    wall((61.4, 6.5), (east_u(6.5), 6.5), 0, MB_TOP, 'panel', (0, -1))
    with fb.detail(1):
        for w in (-11.5, -5.0, 1.5):
            fb.box(61.4, 61.55, 1.2, 4.8, w - 1.6, w + 1.6, 'shutter')
            fb.box(61.4, 61.9, 1.0, 5.0, w - 1.85, w - 1.6, 'rubber'); fb.box(61.4, 61.9, 1.0, 5.0, w + 1.6, w + 1.85, 'rubber'); fb.box(61.4, 61.9, 4.8, 5.05, w - 1.85, w + 1.85, 'rubber')
            fb.box(61.4, 63.2, 0.0, 1.2, w - 1.7, w + 1.7, 'conc')
    fb.box(61.4, 67.8, 5.6, 5.9, -16.2, 6.2, 'dark', bottom=True)
    slab(rect(61.6, 89.2, -16.4, 6.3), 0.06, 'asph', skirt=0.0)
    with fb.detail(2):                                       # a lorry backed up to the middle door
        tw, tl = 1.25, 13.0
        fb.box(63.5, 63.5 + tl, 1.15, 4.0, -5.0 - tw, -5.0 + tw, 'white', bottom=True)
        fb.box(63.5 + tl + 0.3, 63.5 + tl + 2.4, 0.9, 3.4, -5.0 - tw, -5.0 + tw, 'b1')
        fb.box(63.5 + tl + 2.0, 63.5 + tl + 2.45, 2.0, 3.0, -5.0 - tw + 0.15, -5.0 + tw - 0.15, 'carglass')
        for uu in (65.0, 66.3, 73.0, 77.2, 78.6):
            fb.box(uu - 0.5, uu + 0.5, 0.06, 1.05, -5.0 - tw, -5.0 + tw, 'rubber')
    # north part's roof, plant and roof lights
    fb.cap(offset(MBn, -0.3), MB_TOP - 0.6, 'roof')
    fb.walls(offset(MBn, -0.3)[::-1], MB_TOP - 0.6, MB_TOP, 'panel')
    fb.band(offset(MBn, -0.3), MBn, MB_TOP, MB_TOP + 0.001, 'panel', front=False, bottom=False)
    wall((east_u(6.5), 6.5), (east_u(25.0), 25.0), 0, MB_TOP, 'panel', (1, 0))
    with fb.detail(2):
        for (u0, u1, w0, w1, h, r) in ((14, 22, -12, -6, 2.6, 'metal'), (24, 30, -12, -7, 2.2, 'metal'), (36, 46, -2, 3, 2.8, 'metal'), (49, 56, 12, 17, 2.4, 'metal'), (68, 76, 12, 18, 2.0, 'grey')):
            fb.box(u0, u1, MB_TOP - 0.6, MB_TOP - 0.6 + h, w0, w1, r)
        for k in range(4):
            fb.cyl(16 + k * 2.3, -3.8, 0.85, MB_TOP - 0.6 + 2.0, MB_TOP - 0.6 + 2.15, 'dark', 10)
        fb.box(14.5, 24.5, MB_TOP - 0.6, MB_TOP + 1.55, -5.0, -2.6, 'metal')
        fb.beam((30.0, MB_TOP + 0.6, -9.5), (49.0, MB_TOP + 0.6, 14.5), 1.0, 1.0, 'metal')
    with fb.detail(1):                                       # two glazed ridge roof lights over the mall streets
        for (u0, u1, wc) in ((10.0, 58.0, 8.0),):
            for sgn in (1, -1):
                fb.face([(u0, MB_TOP - 0.6, wc + sgn * 1.6), (u1, MB_TOP - 0.6, wc + sgn * 1.6), (u1, MB_TOP + 0.6, wc), (u0, MB_TOP + 0.6, wc)], [(0, 0), (u1 - u0, 0), (u1 - u0, 1), (0, 1)], 'glass', (0, 0.8, sgn))
            for uu in (u0, u1):
                fb.face([(uu, MB_TOP - 0.6, wc - 1.6), (uu, MB_TOP - 0.6, wc + 1.6), (uu, MB_TOP + 0.6, wc)], [(0, 0)] * 3, 'dark', (1 if uu == u1 else -1, 0, 0))
    # south part: east wall, sloping roof plane, top roof, north end wall of the top storey, the prow
    eA, eB = east_u(25.0), east_u(73.5)
    pts = [(east_u(25.0), 0, 25.0), (east_u(73.5), 0, 73.5), (east_u(73.5), 5.0, 73.5), (east_u(prow_w(MB_TOP)), MB_TOP, prow_w(MB_TOP)), (east_u(25.0), MB_TOP, 25.0)]
    fb.face([(p[0], p[1], p[2]) for p in pts], [(p[2] / 6, p[1] / 6) for p in pts], 'panel', (1, 0, 0.06))
    pts = [(east_u(25.0), MB_TOP, 25.0), (east_u(prow_w(MB_TOP)), MB_TOP, prow_w(MB_TOP)), (east_u(prow_w(TOP)), TOP, prow_w(TOP)), (east_u(25.0), TOP, 25.0)]
    fb.face(pts, [(p[2] / 6, p[1] / 6) for p in pts], 'panel', (1, 0, 0.06))
    ur = 5.9 + EAVE_IN
    slope = [(5.9, MB_TOP, 25.0), (5.9, MB_TOP, prow_w(MB_TOP)), (ur, TOP, prow_w(TOP)), (ur, TOP, 25.0)]
    fb.face(slope, [(p[2] / 4, p[1] / 4) for p in slope], 'wedge', (-1, 1, 0))
    topr = [(ur, TOP, 25.0), (ur, TOP, prow_w(TOP)), (east_u(prow_w(TOP)), TOP, prow_w(TOP)), (east_u(25.0), TOP, 25.0)]
    fb.face(topr, [(p[0], p[2]) for p in topr], 'roof', (0, 1, 0))
    northw = [(5.9, MB_TOP, 25.0), (ur, TOP, 25.0), (east_u(25.0), TOP, 25.0), (east_u(25.0), MB_TOP - 0.6, 25.0), (5.9, MB_TOP - 0.6, 25.0)]
    fb.face(northw, [(p[0] / 6, p[1] / 6) for p in northw], 'panel', (0, 0, -1))
    # coping round the top roof
    with fb.detail(1):
        rim = ccw([(ur, 25.0), (east_u(25.0), 25.0), (east_u(prow_w(TOP)), prow_w(TOP)), (ur, prow_w(TOP))])
        fb.band(offset(rim, -0.35), rim, TOP, TOP + 0.55, 'white', inner=True, bottom=False)
    # prow: the leaning south wall from 5 m to the top, ribbed panels; shops under it with a fascia and awnings
    # the prow: ribbed light blue cladding from 5 m to the parapet, the smooth upper face of the top storey above it (cut by the sloping plane);
    # a white block over the shops at the south-west corner, vertical ribs on the lower part (LOD0)
    Lp = math.hypot(MB_TOP - 5.0, prow_w(MB_TOP) - 73.5)
    pr = [(5.9, 5.0, 73.5), (east_u(73.5), 5.0, 73.5), (east_u(prow_w(MB_TOP)), MB_TOP, prow_w(MB_TOP)), (5.9, MB_TOP, prow_w(MB_TOP))]
    fb.face(pr, [(p[0] / 4, p[1] / 4) for p in pr], 'rib', (0, 0.2, 1))
    pr2 = [(5.9, MB_TOP, prow_w(MB_TOP)), (east_u(prow_w(MB_TOP)), MB_TOP, prow_w(MB_TOP)), (east_u(prow_w(TOP)), TOP, prow_w(TOP)), (ur, TOP, prow_w(TOP))]
    fb.face(pr2, [(p[0] / 4, p[1] / 4) for p in pr2], 'wedge', (0, 0.2, 1))
    with fb.detail(1):
        y0, y1, d = 5.0, MB_TOP - 0.1, 0.14                 # fins 0.12 wide, 0.14 proud, every 1.2 m, leaning with the wall
        for u in np.arange(14.0, east_u(73.5) - 1.0, 1.2):
            u0, u1 = u - 0.06, u + 0.06; w0, w1 = prow_w(y0), prow_w(y1)
            fb.face([(u0, y0, w0 + d), (u1, y0, w0 + d), (u1, y1, w1 + d), (u0, y1, w1 + d)], [(0, 0)] * 4, 'rib', (0, 0.2, 1))
            fb.face([(u0, y0, w0), (u0, y0, w0 + d), (u0, y1, w1 + d), (u0, y1, w1)], [(0, 0)] * 4, 'rib', (-1, 0, 0))
            fb.face([(u1, y0, w0 + d), (u1, y0, w0), (u1, y1, w1), (u1, y1, w1 + d)], [(0, 0)] * 4, 'rib', (1, 0, 0))
    fb.box(5.5, 12.5, 4.4, MB_TOP + 0.3, 66.0, prow_w(MB_TOP + 0.3) + 0.3, 'white', bottom=True)
    with fb.detail(1):                                       # the glazed strip on the west face next to the white block
        fb.box(5.6, 5.9, 4.8, MB_TOP - 1.2, 61.0, 65.6, 'glass')
    shopband((5.9, 73.5), (east_u(73.5), 73.5), 0, 4.4, (0, 1))
    with fb.detail(2):                                       # coloured awnings in front of the shops
        for k in range(10):
            u0 = 8.0 + k * 7.2
            if u0 + 6.4 > east_u(73.5) - 1: break
            role = ['b2', 'b4', 'b5', 'b1', 'b3', 'b4', 'b2', 'b6', 'b4', 'b1'][k]
            fb.face([(u0, 4.3, 73.5), (u0 + 6.4, 4.3, 73.5), (u0 + 6.4, 3.4, 74.9), (u0, 3.4, 74.9)], [(0, 0)] * 4, role, (0, 1, 0.8))
            fb.face([(u0, 3.4, 74.9), (u0 + 6.4, 3.4, 74.9), (u0 + 6.4, 3.0, 74.9), (u0, 3.0, 74.9)], [(0, 0)] * 4, role, (0, 0, 1))
    # the white blade at the south-east corner, leaning with the prow
    bu = east_u(73.5) + 0.2
    blade = [(bu, 2.0, 72.6), (bu + 1.4, 2.0, 72.6), (bu + 1.4, TOP + 1.4, prow_w(TOP + 1.4) + 0.9), (bu, TOP + 1.4, prow_w(TOP + 1.4) + 0.9)]
    b0 = [(p[0], p[1], p[2] - 2.2) for p in blade]
    fb.face(blade, [(0, 0)] * 4, 'white', (0, 0.2, 1)); fb.face(b0[::-1], [(0, 0)] * 4, 'white', (0, -0.2, -1))
    fb.face([blade[0], blade[3], b0[3], b0[0]], [(0, 0)] * 4, 'white', (-1, 0, 0)); fb.face([blade[1], b0[1], b0[2], blade[2]], [(0, 0)] * 4, 'white', (1, 0, 0))
    fb.face([blade[3], blade[2], b0[2], b0[3]], [(0, 0)] * 4, 'white', (0, 1, 0)); fb.face([blade[0], b0[0], b0[1], blade[1]], [(0, 0)] * 4, 'white', (0, -1, 0))
    # the big signs: on the prow (as on Toryska), on the sloping roof plane (seen from the plaza and the car park) and on the north end of the top storey
    pt = (1, 0, 0); pu_ = (0, (MB_TOP - 5.0) / Lp, (prow_w(MB_TOP) - 73.5) / Lp); pn = (0, -(prow_w(MB_TOP) - 73.5) / Lp, (MB_TOP - 5.0) / Lp)
    yc = 9.0; letters('GALERIA', (44.0, yc, prow_w(yc)), pt, pu_, pn, 4.6, gap=0.3)
    sl = math.hypot(EAVE_IN, TOP - MB_TOP); st = (0, 0, -1); su = (EAVE_IN / sl, (TOP - MB_TOP) / sl, 0); sn = (-(TOP - MB_TOP) / sl, EAVE_IN / sl, 0)
    letters('GALERIA', (5.9 + EAVE_IN * 0.22, MB_TOP + (TOP - MB_TOP) * 0.22, 47.0), st, su, sn, 4.4)
    letters('GALERIA', (47.0, MB_TOP + 2.2, 25.0), (-1, 0, 0), (0, 1, 0), (0, 0, -1), 4.2)
    with fb.detail(2):                                       # an LED screen at the plaza corner (r3) and plant on the top roof
        fb.box(5.3, 5.9, 7.5, 11.0, 66.0, 70.8, 'screen')
        fb.box(30, 42, TOP, TOP + 2.8, 40, 48, 'metal'); fb.box(50, 56, TOP, TOP + 2.2, 52, 60, 'metal'); fb.box(62, 74, TOP, TOP + 1.6, 34, 38, 'grey')
        for k in range(3): fb.cyl(66 + k * 2.6, 44.0, 1.0, TOP, TOP + 1.9, 'grey', 10)
    # roofs of the low parts round the hall corner (the GH parapet covers the gap to the main block)
    # ---- the plaza: paving, fountain basin, planters with small trees and lawns
    PL = ccw([(-48.6, 9.9), (5.9, 9.9), (5.9, 73.5), (-6.0, 73.5), (-6.0, 45.0), (-48.6, 45.0)])
    slab(PL, 0.06, 'pave', skirt=1.5)
    # (S0008 07: no walk over Toryska to the car park any more: the street, its crossing and the car park entrance are the game's road plan)
    LAWN = ccw([(-48.6, 45.0), (-6.0, 45.0), (-6.0, 73.5), (-48.6, 73.5)])
    slab(LAWN, 0.04, 'grass', skirt=1.5)
    for (u, w, s) in ((-40, 55, 1), (-28, 64, 2), (-16, 52, 3), (-36, 68, 4), (-20, 70, 5)):
        with fb.detail(2): tree(u, w, 0.04, 8.0, 2.6, s)
    # fountain basin (OSM 576434098): a rim 0.45 m high, the water 0.15 below it
    with exact():
        FB_ = rect(-38.8, -4.9, 16.4, 33.8)
        fb.prism(FB_, 0.06, 0.5, 'grey', top=None)
        fb.walls(offset(FB_, -0.4)[::-1], 0.25, 0.5, 'grey')
        fb.band(offset(FB_, -0.4), FB_, 0.5, 0.5001, 'grey', front=False, bottom=False)
        fb.cap(offset(FB_, -0.4), 0.33, 'water')
    with fb.detail(2):
        for (u, w) in ((2.8, 15.0), (2.8, 23.0), (2.8, 31.0), (2.8, 39.0), (-2.0, 58.0), (-2.0, 66.0)):
            fb.box(u - 0.6, u + 0.6, 0.06, 0.95, w - 0.6, w + 0.6, 'rubber')
            tree(u, w, 0.95, 3.2, 0.9, int(w))
        for (u, w) in ((-44.0, 40.0), (-24.0, 40.0), (-10.0, 30.0)):
            lamp_post(u, w, 0.06, 6.0, 1)

# ================================================================== the surface car park south-west of the mall, and the sign pylon
def build_lot():
    """S0008 07: the asphalt, the bay lines, the aisles and the parked and moving cars of the car park belong to the game (the road plan of the Terasa plot,
    js/core/parking.ts, on the OSM parking aisles). The model keeps what stands on the ground: the planting islands with their trees and lamps (one lamp on each
    island, none in the aisles), the grass verges on the north side and the sign pylon. The islands are listed for the game in js/core/landmark-sites.ts
    (GALERIA_ISLANDS, the same numbers): no bay and no car on them."""
    U0, NM, W0 = -165.5, 5, 27.0
    # grass verges with trees on the north side (OSM grass 590411309 / 590411310)
    for (u0, u1, w0, w1) in ((-149.5, -111.4, 11.2, 15.4), (-106.3, -91.9, 10.5, 15.2)):
        slab(rect(u0, u1, w0, w1), 0.12, 'grass', skirt=1.0)
        with fb.detail(2):
            for k in range(int((u1 - u0) // 9) + 1): tree(u0 + 3 + k * 9, (w0 + w1) / 2, 0.12, 7.5, 2.4, k + 30)
    # planting islands across the two stall rows between neighbouring aisles (stall 4 and 10 of each 16 m module): a 16 cm kerb, grass, a tree, a lamp
    for m in range(NM):
        ua = U0 + 16 * m
        for k in (4, 10):
            wc = W0 + 1.25 + 2.5 * k
            fb.prism(rect(ua + 3.4, ua + 12.6, wc - 0.9, wc + 0.9), 0.0, 0.16, 'conc', top='grass')
            with fb.detail(2): tree(ua + 8.0, wc, 0.16, 7.5, 2.3, 11 + k + 7 * m)
            lamp_post(ua + 4.4, wc, 0.16, 10.0)
    # sign pylon on the corner by the Trieda SNP / Toryska junction (OSM advertising node 8097821638)
    pu, pw = -170.2, 73.1
    slab(rect(pu - 4.0, pu + 4.0, pw - 4.0, pw + 4.0), 0.1, 'grass', skirt=1.0)
    with fb.at(pu, 0.1, pw, math.radians(30)):
        fb.prism(rect(-1.6, 1.6, -1.6, 1.6), 0, 7.6, 'grey', top='grey')
        with fb.detail(1): fb.box(-1.3, 1.3, 5.6, 6.2, 1.6, 1.68, 'b5')                   # running-text strip
        H0, H1, r0, r1 = 7.6, 25.5, 1.7, 3.9
        def C(h): r = r0 + (r1 - r0) * (h - H0) / (H1 - H0); return [(-r, -r), (r, -r), (r, r), (-r, r)]
        for k in range(4):
            a0, a1 = C(H0)[k], C(H1)[k]
            fb.beam((a0[0], H0, a0[1]), (a1[0], H1, a1[1]), 0.32, 0.32, 'metal')
        hs = [H0 + (H1 - H0) * i / 5 for i in range(6)]
        for h in hs[1:]:
            c = C(h)
            for k in range(4): fb.beam((c[k][0], h, c[k][1]), (c[(k + 1) % 4][0], h, c[(k + 1) % 4][1]), 0.22, 0.22, 'metal')
        # mesh cladding on the four faces just inside the posts (reads as the perforated sheet of the real pylon)
        for k in range(4):
            a0, b0, a1, b1 = C(H0)[k], C(H0)[(k + 1) % 4], C(H1 - 4.0)[k], C(H1 - 4.0)[(k + 1) % 4]
            mx, mz = (a0[0] + b0[0]) / 2, (a0[1] + b0[1]) / 2; nl = math.hypot(mx, mz)
            sh = lambda p, h: (p[0] - mx / nl * 0.12, h, p[1] - mz / nl * 0.12)
            fb.face([sh(a0, H0), sh(b0, H0), sh(b1, H1 - 4.0), sh(a1, H1 - 4.0)], [(0, 0), (1, 0), (1, 4), (0, 4)], 'mesh', (mx, 0.12, mz))
            with fb.detail(2):
                for (hh, role) in ((15.0, 'b5'), (12.6, 'b3')):
                    c = C(hh + 1.0); ca, cb = c[k], c[(k + 1) % 4]; f = 0.62
                    pa = (mx + (ca[0] - mx) * f, mz + (ca[1] - mz) * f); pb = (mx + (cb[0] - mx) * f, mz + (cb[1] - mz) * f)
                    fb.face([(pa[0] + mx / nl * 0.2, hh, pa[1] + mz / nl * 0.2), (pb[0] + mx / nl * 0.2, hh, pb[1] + mz / nl * 0.2), (pb[0] + mx / nl * 0.2, hh + 1.8, pb[1] + mz / nl * 0.2), (pa[0] + mx / nl * 0.2, hh + 1.8, pa[1] + mz / nl * 0.2)], [(0, 0)] * 4, role, (mx, 0, mz))
        # sign band at the top: the mesh skin carries on to the cap, red letters in front of it (as on the real pylon), a dark cap
        for k in range(4):
            a, b = C(H1)[k], C(H1)[(k + 1) % 4]; a0, b0 = C(H1 - 3.6)[k], C(H1 - 3.6)[(k + 1) % 4]
            mx, mz = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2; nl = math.hypot(mx, mz); n3 = (mx / nl, 0, mz / nl)
            fb.face([(a0[0], H1 - 3.6, a0[1]), (b0[0], H1 - 3.6, b0[1]), (b[0], H1, b[1]), (a[0], H1, a[1])], [(0, 0), (1, 0), (1, 1), (0, 1)], 'mesh', (mx, 0.1, mz))
            t3 = ((b[0] - a[0]) / math.hypot(b[0] - a[0], b[1] - a[1]), 0, (b[1] - a[1]) / math.hypot(b[0] - a[0], b[1] - a[1]))
            hm = H1 - 2.6; rm = r0 + (r1 - r0) * (hm - H0) / (H1 - H0)
            letters('GALERIA', (n3[0] * rm, hm, n3[2] * rm), t3, (0, 1, 0), n3, 1.25, gap=0.05)
        fb.cap(C(H1), H1, 'dark'); fb.cap(C(H1 - 3.6), H1 - 3.6, 'dark', up=False)

# ------------------------------------------------------------------ textures
def lot_texture(folder, name, px):
    """Asphalt with white stall lines, one 16 x 15 m module: x from the centre of an aisle (aisle 6 m, two rows of 5 m stalls back to back), stalls 2.5 m."""
    from facadekit import _grid, _pernoise, _normal_from_height, rgb
    U, V = _grid(px); X, Y = U * 16.0, V * 15.0
    n1, n2 = _pernoise(px, 32, 3, 3), _pernoise(px, 6, 4, 2)
    grain = np.random.default_rng(5).random((px, px))
    col = rgb(0x55575a)[None, None] * (0.86 + 0.16 * n1 + 0.06 * grain)[..., None] * (0.95 + 0.08 * n2)[..., None]
    inst = (X > 3.0) & (X < 13.0)
    fy = np.abs(Y / 2.5 - np.round(Y / 2.5)) * 2.5
    line = (inst & (fy < 0.06)) | (np.abs(X - 8.0) < 0.06) | ((np.abs(X - 3.0) < 0.05) & (fy < 0.25)) | ((np.abs(X - 13.0) < 0.05) & (fy < 0.25))
    stain = inst & (np.abs(fy - 1.25) < 0.55) & (np.abs(np.abs(X - 8.0) - 2.6) < 1.1)
    col[stain] *= (0.9 - 0.06 * n1[stain])[..., None]
    col[line] = rgb(0xdcdcd2) * (0.9 + 0.1 * n1[line])[..., None]
    h = line * 0.4 + 0.3 * grain
    orm = np.zeros((px, px, 3)); orm[..., 0] = 1; orm[..., 1] = 0.88 - 0.05 * n2; orm[line, 1] = 0.6
    paths = {k: os.path.join(folder, f'{name}_{k}.png') for k in ('col', 'nrm', 'orm')}
    _save(paths['col'], np.clip(col, 0, 1)); _save(paths['nrm'], _normal_from_height(h, 1.0), colour=False); _save(paths['orm'], orm, colour=False)
    return paths

with fb.at(0, 0, 0, TH):
    (build_mall if WHICH == 'mall' else build_lot)()

tiles = {}
if FULL:
    if WHICH == 'mall':
        tiles['glass'] = dict(paths=fk.curtain_texture(WORK, 'glass', 1024, 8, 2, 1.6, 3.2, 0x667f8c, 0x738d99, 0x2f343a, mid=2.4, seed=4, lit=0.75, var=0.05,
                                                       dark_p=0.03, light_p=0.04, rough=(0.06, 0.12), metal=0.6, mull_m=0.06))
        tiles['panel'] = dict(paths=fk.panel_texture(WORK, 'panel', 512, 6.0, 1.5, 0.75, 0xa9afb5, 0xa0a6ad, joint=0x7c838a, joint_m=0.012, seed=9, rough=0.45, metal=0.2, var=0.02), ao=True)
    if WHICH == 'mall': tiles['lot'] = dict(paths=lot_texture(WORK, 'lot', 1024), ao=True, density=0.12)      # (S0008 07: the surface car park has no baked stalls any more)

c, s = math.cos(TH), math.sin(TH)
def G(u, y, w): return (u * c + w * s, y, -u * s + w * c)                # (u, y, w) -> GLB frame (x east, y, z south)
if WHICH == 'mall':
    VIEWS = {
        'sw': (G(-150, 22, 130), G(10, 10, 20), 30),                # like "OC Galeria Kosice.jpg": from the car park
        'toryska': (G(-30, 3, 140), G(40, 12, 60), 28),             # like the panoramio photo along Toryska
        'plaza': (G(-40, 2, 60), G(10, 9, 20), 24),
        'north': (G(-60, 40, -230), G(20, 8, -20), 30),             # the side the Terasa plot sees
        'aerial': (G(-170, 160, 170), G(10, 0, -10), 36),
        'game': ((-266.0, 16, -497.0), G(10, 10, 0), 50),          # from the Terasa tower start pose: city (-1696, 193) minus ORIGIN, 564 m NNW
    }
else:
    VIEWS = {
        'pylon': (G(-210, 6, 120), G(-150, 12, 60), 26),
        'aerial': (G(-210, 90, 120), G(-126, 0, 44), 34),
        'game': ((-266.0, 16, -497.0), G(-126, 6, 44), 50),
    }
fk.assemble('galeria' if WHICH == 'mall' else 'galerialot', fb, os.path.join(OUT, 'galeria.glb' if WHICH == 'mall' else 'galerialot.glb'), argv,
            size=2048 if WHICH == 'mall' else 1024, tiles=tiles, views=VIEWS)

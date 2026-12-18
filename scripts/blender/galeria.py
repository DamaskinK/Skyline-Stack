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
import lib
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
    'white': dict(col=0xeceeed, rough=0.5, metal=0.1, emit=(0xe6edf6, 0.16), density=0.45),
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
    # S0008 08: the lit rooms behind the shop windows, glass doors, the plate that stands for them on the far LOD
    'shopin': dict(col=0xeee2cb, col2=0xe2d5bd, noise=0.8, rough=0.6, emit=(0xffd49a, 0.55), density=0.45),
    'ceil': dict(col=0xf1ede4, rough=0.5, emit=(0xfff0d2, 1.8), density=0.3),
    'floor': dict(col=0xc9c3b8, col2=0xbdb7ac, noise=0.6, rough=0.35, emit=(0xc8b28c, 0.22), density=0.3),
    'door': dict(col=0x34454f, rough=0.08, metal=0.5, emit=(0xffe2b4, 0.9), density=0.5),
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

class Face:
    """A facade line a -> b in plan with outward normal n (on the right of a -> b). x: metres from a along the line, d: metres out along n
    (negative = into the building). Every piece built here shares its edges with its neighbours, so the shell stays closed (S0008 08)."""
    def __init__(self, a, b, n=None):
        n = n or normal_of(a, b); nn = normal_of(a, b)
        assert nn[0] * n[0] + nn[1] * n[1] > 0.9, (a, b, n)
        self.a, self.b, self.n = a, b, nn; self.t = unit(a, b); self.L = length(a, b)
    def x(self, c):
        """Position along the line of the plan coordinate c (u for a line along u, w for a line along w)."""
        return (c - self.a[0]) / self.t[0] if abs(self.t[0]) > abs(self.t[1]) else (c - self.a[1]) / self.t[1]
    def p(self, x, d=0.0): return (self.a[0] + self.t[0] * x + self.n[0] * d, self.a[1] + self.t[1] * x + self.n[1] * d)
    def wall(self, x0, x1, y0, y1, role, d=0.0, back=False):
        n = (-self.n[0], -self.n[1]) if back else self.n
        fb.wall(self.p(x0, d), self.p(x1, d), y0, y1, role, s0=x0, s1=x1, nrm=n)
    def cut(self, x, d0, d1, y0, y1, role, k):
        """Vertical quad across the line at x from depth d0 to d1, facing +t (k = 1) or -t (k = -1)."""
        fb.wall(self.p(x, d0), self.p(x, d1), y0, y1, role, nrm=(self.t[0] * k, self.t[1] * k))
    def flat(self, x0, x1, d0, d1, y, role, up):
        q = [self.p(x0, d0), self.p(x1, d0), self.p(x1, d1), self.p(x0, d1)]
        fb.face([(u, y, w) for u, w in q], [fb.plan_uv(role, u, w) for u, w in q], role, (0, 1 if up else -1, 0))
    def pocket(self, x0, x1, y0, y1, dep, back, jamb, head, sill=None):
        """A recess: back wall `dep` in, two jambs, a soffit, a sill (when it does not stand on the ground)."""
        self.wall(x0, x1, y0, y1, back, d=-dep)
        self.cut(x0, 0.0, -dep, y0, y1, jamb, 1); self.cut(x1, -dep, 0.0, y0, y1, jamb, -1)
        self.flat(x0, x1, -dep, 0.0, y1, head, False)
        if sill: self.flat(x0, x1, -dep, 0.0, y0, sill, True)
    def blk(self, x0, x1, d0, d1, y0, y1, role, side_role=None, top=True, bottom=False, ends=True, back=True, top_role=None):
        """Closed box in line coordinates (front at d1, back at d0); a face left out must lie on another face."""
        sr = side_role or role
        self.wall(x0, x1, y0, y1, role, d=d1)
        if back: self.wall(x0, x1, y0, y1, sr, d=d0, back=True)
        if ends: self.cut(x0, d1, d0, y0, y1, sr, -1); self.cut(x1, d0, d1, y0, y1, sr, 1)
        if top: self.flat(x0, x1, d0, d1, y1, top_role or sr, True)
        if bottom: self.flat(x0, x1, d0, d1, y0, sr, False)
    def proud(self, x0, x1, y0, y1, dep, role, side_role=None, top=True, bottom=True, top_role=None):
        self.blk(x0, x1, 0.0, dep, y0, y1, role, side_role, top=top, bottom=bottom, back=False, top_role=top_role)

def parapet_run(P, y0, y1, role, inner=0.3, caps=(False, False), end_w=None):
    """Parapet on an open plan polyline P (outward normals on the right of each segment; its outer face is the facade below, built up to y1):
    inner face, coping and, where asked, an end cap. end_w: the last inner point slides along its line onto w = end_w (a wall it ends on).
    Returns the inner line."""
    I = offset(P, -inner, closed=False)
    if end_w is not None:
        (u0, w0), (u1, w1) = I[-2], I[-1]; k = (end_w - w0) / (w1 - w0); I[-1] = (u0 + (u1 - u0) * k, end_w)
    for i in range(len(P) - 1):
        fb.wall(I[i + 1], I[i], y0, y1, role)
        q = [I[i], I[i + 1], P[i + 1], P[i]]
        fb.face([(u, y1, w) for u, w in q], [fb.plan_uv(role, u, w) for u, w in q], role, (0, 1, 0))
    for k, (p, q, a) in enumerate(((P[0], I[0], P[1]), (P[-1], I[-1], P[-2]))):
        if caps[k]:
            t = unit(a, p); fb.wall(p, q, y0, y1, role, nrm=t)
    return I

def boardrow(F, y, h, specs, proud=0.22, d0=0.0):
    """Tenant boards on facade F: specs = [(x0, x1, role)]; a box from depth d0 to `proud` in front of the line, dark edges."""
    for x0, x1, role in specs: F.blk(x0, x1, d0, proud, y, y + h, role, 'dark', bottom=True, back=d0 < 0)

def blades(F, x0, x1, y0, y1, pitch=0.6, blade=0.28):
    """Horizontal aluminium blades across a louvre recess (their ends on the jambs)."""
    y = y0 + pitch * 0.5
    while y < y1 - 0.12:
        F.blk(x0, x1, -blade, 0.0, y - 0.09, y + 0.09, 'louvre', ends=False, bottom=True); y += pitch

def louvre_band(F, x0, x1, y0, y1, lod=1, d=0.7, pitch=0.6):
    """Louvre screen: a dark wall d back (the deck behind), blades on the facade line (detail `lod`), jambs, head and sill."""
    F.pocket(x0, x1, y0, y1, d, 'dark', 'louvre', 'louvre', sill='louvre')
    with fb.detail(lod): blades(F, x0, x1, y0, y1, pitch)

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
    """Low-poly broadleaf: a trunk (capped inside the crown) and a crown of two squashed icosahedra."""
    fb.cyl(u, w, 0.16, y, y + h * 0.45, 'trunk', 5, top=True)
    g = np.random.default_rng(seed)
    for (du, dw, dy, rr) in ((0, 0, h * 0.62, r), (g.normal(0, 0.5), g.normal(0, 0.5), h * 0.82, r * 0.72)):
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0)
        for f in bm.faces:
            pts = [(u + du + v.co.x * rr, y + dy + v.co.z * rr * 0.8, w + dw + v.co.y * rr) for v in f.verts]
            fb.face(pts, [(p[0] * 0.3, p[2] * 0.3) for p in pts], 'tree', (f.normal.x, f.normal.z, f.normal.y))
        bm.free()

def car(u, w, y, ang, role):
    """Low-poly car (4.3 x 1.8 m), closed: a body with chamfered ends, a cabin with dark glass, a dark underbody between the wheels. ang: heading in
    the (u, w) plane."""
    c, s = math.cos(ang), math.sin(ang)
    def P(x, yy, z): return (u + x * c - z * s, y + yy, w + x * s + z * c)
    def N(x, yy, z): return (x * c - z * s, yy, x * s + z * c)
    prof = [(-2.15, 0.28), (2.15, 0.28), (2.2, 0.62), (2.0, 0.9), (-2.05, 0.95), (-2.18, 0.65)]          # side profile (x, y), nose at +x
    cab = [(-1.55, 0.95), (1.0, 0.92), (0.25, 1.42), (-1.25, 1.45)]
    hw, cw = 0.9, 0.76
    for pr, half, r_side in ((prof, hw, role), (cab, cw, 'carglass')):
        n = len(pr)
        for i in range(n):
            (x0, y0), (x1, y1) = pr[i], pr[(i + 1) % n]; nx, ny = (y1 - y0), -(x1 - x0); l = math.hypot(nx, ny) or 1
            rr = role if (pr is cab and y0 > 1.3 and y1 > 1.3) else r_side
            fb.face([P(x0, y0, -half), P(x1, y1, -half), P(x1, y1, half), P(x0, y0, half)], [(0, 0)] * 4, rr, N(nx / l, ny / l, 0))
        for sz in (-half, half):
            fb.face([P(x, yy, sz) for x, yy in pr], [(0, 0)] * n, r_side, N(0, 0, 1 if sz > 0 else -1))
    q = [(-1.9, -0.8), (1.9, -0.8), (1.9, 0.8), (-1.9, 0.8)]                  # underbody and wheels: its top edges lie on the body's floor
    for i in range(4):
        (x0, z0), (x1, z1) = q[i], q[(i + 1) % 4]
        fb.face([P(x0, 0.0, z0), P(x1, 0.0, z1), P(x1, 0.28, z1), P(x0, 0.28, z0)], [(0, 0)] * 4, 'rubber', N(z1 - z0, 0, -(x1 - x0)))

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
            fb.box(u + du - 0.35, u + du + 0.35, y + h - 0.15, y + h + 0.05, w + dw - 0.18, w + dw + 0.18, 'lamp', bottom=True)

# ------------------------------------------------------------------ shop fronts (S0008 08)
DOORS = []          # (name, Face, x, d): entrances (door leaves at depth d from the line; d > 0 out) for people, written out for the game at the end
def display(F, o0, o1, dep, g, v):
    """Simple goods behind a shop window (LOD0 only): figures and a rail, a table and a shelf, or a counter; never a name."""
    w = o1 - o0; c1, c2 = BOARDS[g.integers(6)], BOARDS[g.integers(6)]
    if v == 0:
        for f in (0.3, 0.64): x = o0 + w * f; F.blk(x - 0.17, x + 0.17, -0.95, -0.65, 0.04, 1.78, 'white')
        F.blk(o0 + 0.5, o1 - 0.5, -dep + 0.05, -dep + 0.5, 0.04, 1.55, c1)
    elif v == 1:
        F.blk(o0 + w * 0.22, o0 + w * 0.62, -1.5, -0.75, 0.04, 0.82, 'white')
        F.blk(o0 + w * 0.3, o0 + w * 0.5, -1.3, -0.95, 0.82, 1.2, c1)
        F.blk(o0 + 0.3, o1 - 0.3, -dep + 0.03, -dep + 0.45, 0.04, 2.2, 'frame')
    else:
        F.blk(o0 + w * 0.15, o1 - w * 0.15, -1.95, -1.35, 0.04, 1.02, 'dark')
        F.blk(o0 + w * 0.62, o0 + w * 0.8, -0.95, -0.6, 0.04, 1.35, c2)

def shoprow(F, x0, x1, ytop, kinds, dep=2.4, seed=0, pier=0.3, lintel=0.35, name='shop'):
    """Ground floor along F from x0 to x1 up to ytop, one bay per letter of `kinds`: S shop window (a lit room `dep` deep with goods), D glass doors
    in a shallow porch, C the car entrance of the parking house, W plain wall. Piers between the bays, a lintel over each opening. The far LOD gets
    one lit plate on the line instead."""
    n = len(kinds); step = (x1 - x0) / n; g = np.random.default_rng(seed)
    with fb.detail(4): F.wall(x0, x1, 0.0, ytop, 'glass')          # (a tile role: left out of the occlusion bake, so the stand-in does not darken the pockets of LOD0)
    with fb.detail(2):
        for k, kind in enumerate(kinds):
            b0, b1 = x0 + k * step, x0 + (k + 1) * step
            o0 = b0 + (pier if k == 0 else pier / 2); o1 = b1 - (pier if k == n - 1 else pier / 2)
            F.wall(b0, o0, 0.0, ytop, 'dark'); F.wall(o1, b1, 0.0, ytop, 'dark')
            if kind == 'W': F.wall(o0, o1, 0.0, ytop, 'grey'); continue
            yo = {'S': ytop - lintel, 'D': min(3.0, ytop - lintel), 'C': 2.7}[kind]
            d = {'S': dep, 'D': 0.5, 'C': 3.5}[kind]
            F.wall(o0, o1, yo, ytop, 'dark' if kind != 'C' else 'conc')
            F.pocket(o0, o1, 0.0, yo, d, {'S': 'shopin', 'D': 'door', 'C': 'dark'}[kind], {'S': 'shopin', 'D': 'frame', 'C': 'conc'}[kind],
                     {'S': 'ceil', 'D': 'ceil', 'C': 'conc'}[kind])
            F.flat(o0, o1, -d, 0.0, 0.04, 'floor' if kind != 'C' else 'asph', True)
            if kind == 'S':
                F.blk(o0, o1, -0.1, 0.0, yo - 1.55, yo - 1.43, 'dark', ends=False, bottom=True)          # transom bar in the glass line
                v = int(g.integers(3))
                if v != 1: F.wall(o0 + (o1 - o0) * 0.28, o0 + (o1 - o0) * 0.72, 1.7, 2.6, BOARDS[g.integers(6)], d=-d + 0.02)   # a lit poster
                with fb.detail(1): display(F, o0, o1, d, g, v)
            elif kind == 'D':
                m = (o0 + o1) / 2
                for xx in (o0 + 0.06, m, o1 - 0.06): F.wall(xx - 0.05, xx + 0.05, 0.04, yo, 'dark', d=-d + 0.02)     # door stiles
                F.wall(o0, o1, 2.35, 2.45, 'dark', d=-d + 0.03)
                DOORS.append((name, F, m, -0.5))
            elif kind == 'C':
                F.blk(o0, o1, -0.4, -0.25, 2.2, 2.35, 'b2', ends=False, bottom=True)                    # height bar

def awning(F, x0, x1, role, y=4.45, out=1.4):
    """Closed fabric awning on the fascia: sloping top, a valance, a flat soffit, two ends."""
    prof = [(0.0, y), (out, y - 0.9), (out, y - 1.3), (out - 0.15, y - 1.3), (0.0, y - 0.18)]
    for i in range(len(prof)):
        (d0, y0), (d1, y1) = prof[i], prof[(i + 1) % len(prof)]
        if i == len(prof) - 1: continue                                   # (the back lies on the fascia)
        nd, ny = (y1 - y0), -(d1 - d0); l = math.hypot(nd, ny) or 1
        a0, a1, b1, b0 = F.p(x0, d0), F.p(x1, d0), F.p(x1, d1), F.p(x0, d1)
        nn = (F.n[0] * nd / l, ny / l, F.n[1] * nd / l)
        fb.face([(a0[0], y0, a0[1]), (a1[0], y0, a1[1]), (b1[0], y1, b1[1]), (b0[0], y1, b0[1])], [(0, 0)] * 4, role, (-nn[0], -nn[1], -nn[2]))
    for x, k in ((x0, -1), (x1, 1)):
        pts = [F.p(x, d) for d, _ in prof]
        fb.face([(p[0], yy, p[1]) for p, (_, yy) in zip(pts, prof)], [(0, 0)] * len(prof), role, (F.t[0] * k, 0, F.t[1] * k))

def downlights(F, x0, x1, d0, d1, y, n, role='lamp'):
    """n small lit plates 2 cm under a soffit at height y."""
    step = (x1 - x0) / n
    for k in range(n):
        xm = x0 + (k + 0.5) * step; F.flat(xm - min(0.5, step * 0.3), xm + min(0.5, step * 0.3), d0, d1, y - 0.02, role, False)

def screen(F, x0, x1, y0, y1, proud=0.35, seed=0):
    """LED screen: a dark box on the wall, an abstract picture of coloured plates on its face (glows at night)."""
    F.proud(x0, x1, y0, y1, proud, 'screen', 'dark')
    g = np.random.default_rng(seed); w, h = x1 - x0, y1 - y0
    r1, r2, r3 = [BOARDS[i] for i in g.permutation(6)[:3]]
    F.wall(x0 + 0.1, x0 + w * 0.58, y0 + 0.1, y1 - 0.1, r1, d=proud + 0.02)
    F.wall(x0 + w * 0.62, x1 - 0.1, y0 + h * 0.5, y1 - 0.1, r2, d=proud + 0.02)
    F.wall(x0 + w * 0.62, x1 - 0.1, y0 + 0.1, y0 + h * 0.45, r3, d=proud + 0.02)

# ================================================================== the mall
def build_mall():
    # ---- ground below everything: a plinth wall round the whole outline (the terrain may fall away from the placed height)
    OUTLINE = [(-62.0, -82.9), (-29.1, -82.9), (-29.1, -92.8), (54.9, -92.8), (54.9, -88.1), (89.9, -88.1), (89.4, -17.0), (61.4, -17.0), (61.4, 6.5),
               (east_u(6.5), 6.5), (east_u(73.5), 73.5), (5.9, 73.5), (5.9, 9.9), (-48.6, 9.9), (-48.6, -2.4), (-62.0, -2.4)]
    fb.walls(ccw(OUTLINE), -6.0, 0.0, 'plinth')
    # Every mass is closed: facades run from the ground to their coping, a wall between two masses runs from the ground to the higher one, parapets
    # have an inner face, a coping and end caps where they stop in the open, every recess has jambs, a soffit and a sill (scripts/blender/shellcheck.py).

    # ---- west wing: shops on the ground floor facing the service road, a storey of offices with a ribbon window
    W = Face((-62.0, -2.4), (-62.0, -82.9))                                   # x = -2.4 - w
    W.wall(0.0, 4.0, 0.0, 4.2, 'grey')
    shoprow(W, 4.0, 80.5, 4.2, 'SSSDSSSSSSDSSSS', seed=1, name='west wing shop')
    W.proud(0.3, 80.2, 4.2, 4.55, 0.45, 'dark')                               # fascia over the shops, a shallow canopy
    W.wall(0.0, 80.5, 4.2, 5.6, 'panel'); W.wall(0.0, 80.5, 7.6, 8.8, 'panel')
    ribbons = [(2.6, 38.6), (41.6, 78.1)]; xs = [0.0] + [x for r in ribbons for x in r] + [80.5]
    for i in range(0, len(xs), 2): W.wall(xs[i], xs[i + 1], 5.6, 7.6, 'panel')
    for (x0, x1) in ribbons:
        with fb.detail(2): W.pocket(x0, x1, 5.6, 7.6, 0.25, 'glass', 'dark', 'dark', sill='dark')
        with fb.detail(4): W.wall(x0, x1, 5.6, 7.6, 'glass')
    boardrow(W, 4.75, 0.75, [(6, 11, 'b3'), (20, 25, 'b5'), (31, 36, 'b4'), (47, 53, 'b1'), (62, 67, 'b2')], proud=0.3)
    S = Face((-48.6, -2.4), (-62.0, -2.4))                                    # south face, x = -48.6 - u
    shoprow(S, 0.0, 13.4, 4.2, 'DSC', seed=2, name='west wing south')
    S.wall(0.0, 13.4, 4.2, 8.8, 'panel')
    boardrow(S, 4.6, 1.2, [(1.0, 2.6, 'b1')], proud=0.3)                       # the blue P board
    with fb.detail(1): fb.box(-63.6, -63.0, 0, 3.1, -1.0, 7.5, 'dark')        # the wall along the parking house ramp
    N = Face((-62.0, -82.9), (-48.6, -82.9))
    N.wall(0.0, 13.4, 0.0, 4.2, 'grey'); N.wall(0.0, 13.4, 4.2, 8.8, 'panel')
    I = parapet_run([(-48.6, -2.4), (-62.0, -2.4), (-62.0, -82.9), (-48.6, -82.9)], WW_TOP - 0.5, WW_TOP, 'panel')
    fb.cap(ccw(I), WW_TOP - 0.5, 'roof')
    # the line u = -48.6 between the west wing and the parking house / hall, from the ground to the taller side
    E = Face((-48.6, -2.4), (-48.6, -82.9))                                   # x = -2.4 - w
    E.wall(0.0, 3.6, 0.0, GH_TOP, 'panel'); E.wall(3.6, 14.6, 0.0, GH_TOP + 0.6, 'panel'); E.wall(14.6, 80.5, 0.0, PH_ROOF + 1.1, 'panel')

    # ---- parking house: hypermarket below, a covered deck behind louvres, cars on the roof
    def ph_face(a, b, y_from, lo):
        F = Face(a, b); L = F.L
        F.wall(0.0, L, y_from, lo, 'grey'); F.wall(0.0, 0.8, lo, 9.5, 'grey'); F.wall(L - 0.8, L, lo, 9.5, 'grey')
        louvre_band(F, 0.8, L - 0.8, lo, 9.5)
        F.wall(0.0, L, 9.5, PH_ROOF + 1.1, 'grey')
        return F
    ph_face((-48.6, -82.9), (-29.1, -82.9), 0.0, GF)
    ph_face((-29.1, -82.9), (-29.1, -92.8), 0.0, GF)
    PN = ph_face((-29.1, -92.8), (54.9, -92.8), 0.0, GF)
    ph_face((54.9, -92.8), (54.9, -88.1), 0.0, GF)
    ph_face((54.9, -88.1), (54.9, -17.0), 0.0, GF + 1.0)
    with fb.detail(1):                                                        # service doors on the north (back) wall
        for u in (-20.0, 4.0, 30.0):
            x = PN.x(u); PN.proud(x - 2.0, x + 2.0, 0.0, 4.2, 0.2, 'shutter', bottom=False)
    PHrun = [(-48.6, -17.0), (-48.6, -82.9), (-29.1, -82.9), (-29.1, -92.8), (54.9, -92.8), (54.9, -17.0)]
    I = parapet_run(PHrun, PH_ROOF, PH_ROOF + 1.1, 'conc')
    PHu0 = -45.0
    slab(I, PH_ROOF, 'lot', uvf=stall_uv(PHu0, -89.0))
    cars = parking(PHu0, 6, -89.0, 27, PH_ROOF, 0.62, islands=(), seed=3)
    towers = ((-37.0, -79.4), (47.5, -22.0))
    cars = [c for c in cars if c[0] < 52.0 and not (c[0] < -29.1 and c[1] < -81.5) and not any(abs(c[0] - u) < 5.5 and abs(c[1] - w) < 4.0 for u, w in towers)]
    place_cars(cars, PH_ROOF)
    for (u, w) in towers:                     # stair and lift towers on the roof deck
        fb.box(u - 3.0, u + 3.0, PH_ROOF, PH_ROOF + 3.8, w - 2.6, w + 2.6, 'white')
        with fb.detail(1): fb.box(u - 2.0, u + 2.0, PH_ROOF + 0.2, PH_ROOF + 3.2, w + 2.6, w + 2.7, 'glass', bottom=True)
    for m in range(7):
        for w in (-80.0, -55.0, -30.0):
            lamp_post(PHu0 + 16 * m, w, PH_ROOF, 7.0)

    # ---- roof deck on the north-east block (OSM 834301986, layer 1)
    NErun = [(54.9, -88.1), (89.9, -88.1), (89.4, -17.0), (61.4, -17.0)]
    for i in range(3):
        F = Face(NErun[i], NErun[i + 1]); F.wall(0.0, F.L, 0.0, GF, 'grey'); F.wall(0.0, F.L, GF, GF + 1.1, 'conc')
    I = parapet_run(NErun, GF, GF + 1.1, 'conc', inner=0.35, caps=(False, True))
    slab(I + [(61.4, -17.0), (54.9, -17.0)], GF, 'lot', uvf=stall_uv(56.0, -86.0))
    cars = parking(56.0, 2, -86.0, 27, GF, 0.6, seed=5)
    place_cars([c for c in cars if c[0] < 88.0 and c[1] < -18.6], GF)
    for w in (-75.0, -45.0):
        lamp_post(56.0, w, GF, 6.5); lamp_post(72.0, w, GF, 6.5); lamp_post(88.0, w, GF, 6.5)

    # ---- the line w = -17 between the parking house / roof deck and the hall / main block, from the ground up
    L17 = Face((-48.6, -17.0), (61.4, -17.0))                                 # x = u + 48.6
    L17.wall(0.0, 54.5, 0.0, GH_TOP + 0.6, 'panel'); L17.wall(54.5, 110.0, 0.0, MB_TOP, 'panel')

    # ---- hall between the parking house and the plaza: shops behind glass, a louvred upper storey with boards; the glass corner pavilion
    H = Face((5.9, 9.9), (-26.0, 9.9))                                        # x = 5.9 - u
    shoprow(H, 0.0, 31.9, GF - 0.6, 'SSSDSS', seed=4, name='hall shop')
    H.wall(0.0, 31.9, GF - 0.6, GF, 'dark')
    H.wall(0.0, 0.3, GF, 12.2, 'dark'); H.wall(31.6, 31.9, GF, 12.2, 'dark')
    H.pocket(0.3, 31.6, GF, 12.2, 0.7, 'dark', 'louvre', 'louvre', sill='louvre')
    with fb.detail(2): blades(H, 0.3, 31.6, GF, 12.2, pitch=0.55)
    H.wall(0.0, 31.9, 12.2, GH_TOP + 0.6, 'panel')
    boardrow(H, 7.2, 1.6, [(1.0, 5.6, 'b4'), (6.4, 11.0, 'b3'), (11.8, 16.4, 'b1'), (17.2, 21.8, 'b5'), (22.6, 27.2, 'b2'), (28.0, 31.2, 'b6')], d0=-0.7)
    boardrow(H, 9.7, 1.6, [(1.0, 5.6, 'b1'), (6.4, 11.0, 'b6'), (11.8, 16.4, 'b4'), (17.2, 21.8, 'b2'), (22.6, 27.2, 'b3')], d0=-0.7)
    # the wall u = 5.9 between the hall and the main block, from the ground to the main block's coping
    H5 = Face((5.9, 9.9), (5.9, -17.0)); H5.wall(0.0, 26.9, 0.0, MB_TOP, 'panel')
    # the hall roof and its parapets (the pavilion part is covered by the raking roof plate)
    parapet_run([(-48.6, -6.0), (-48.6, -17.0), (5.9, -17.0)], GH_TOP, GH_TOP + 0.6, 'panel', caps=(True, False))
    parapet_run([(5.9, 9.9), (-26.0, 9.9)], GH_TOP, GH_TOP + 0.6, 'panel', caps=(False, True))
    fb.cap(ccw([(5.9, -16.7), (5.9, 9.6), (-26.0, 9.6), (-26.0, 9.9), (-48.6, 9.9), (-48.6, -6.0), (-48.3, -6.0), (-48.3, -16.7)]), GH_TOP, 'roof')
    # corner pavilion (u -48.6..-26): a two-storey curtain wall on the plaza and the car park side, a fascia under the raking roof plate
    PV = [(-26.0, 9.9), (-48.6, 9.9), (-48.6, -2.4)]; GL = offset(PV, -0.2, closed=False)
    fb.walls(GL, 0.0, GH_TOP, 'glass', closed=False, ybase=0.0, storey=4.2)
    fb.band(GL, PV, GH_TOP - 0.6, GH_TOP, 'dark', closed=False, top=False)
    fb.wall(PV[0], GL[0], 0.0, GH_TOP, 'dark', nrm=(-1, 0)); fb.wall(GL[-1], PV[-1], 0.0, GH_TOP, 'dark', nrm=(0, 1))   # ends of the curtain
    with fb.detail(1):
        for (p, t, n, corner) in fb._bays(GL, False, 1.6):
            if min(length(p, GL[0]), length(p, GL[-1])) < 0.2: continue          # (the ends of the curtain have their own faces)
            wm = 0.07 * (1.6 if corner else 1.0)
            a = (p[0] - t[0] * wm / 2, p[1] - t[1] * wm / 2); b = (p[0] + t[0] * wm / 2, p[1] + t[1] * wm / 2)
            ao, bo = add(a, n, 0.2), add(b, n, 0.2)
            fb.wall(ao, bo, 0.0, GH_TOP - 0.6, 'dark', nrm=n); fb.wall(a, ao, 0.0, GH_TOP - 0.6, 'dark', nrm=(-t[0], -t[1])); fb.wall(bo, b, 0.0, GH_TOP - 0.6, 'dark', nrm=t)
        for y in (4.2, 8.4): fb.band(GL, offset(PV, -0.01, closed=False), y - 0.05, y + 0.05, 'dark', closed=False)
    # raking roof: 13.0 at the back, 15.4 at the front corner, overhanging 2.8 m on the two glass sides; a closed plate
    r0 = [(-51.4, -6.0, 13.0), (-26.0, -6.0, 13.0), (-26.0, 12.7, 14.6), (-51.4, 12.7, 15.4)]
    top = [(u, y + 0.35, w) for (u, w, y) in r0]; bot = [(u, y, w) for (u, w, y) in r0]
    fb.face(top, [(0, 0)] * 4, 'white', (0.05, 1, 0.12)); fb.face(bot, [(0, 0)] * 4, 'white', (0, -1, 0))
    cu, cw = sum(p[0] for p in r0) / 4, sum(p[1] for p in r0) / 4
    for i in range(4):
        p, q = r0[i], r0[(i + 1) % 4]; mu, mw = (p[0] + q[0]) / 2 - cu, (p[1] + q[1]) / 2 - cw
        fb.face([(p[0], p[2], p[1]), (q[0], q[2], q[1]), (q[0], q[2] + 0.35, q[1]), (p[0], p[2] + 0.35, p[1])], [(0, 0)] * 4, 'dark', (mu, 0, mw))
    fb.cyl(-50.6, 11.9, 0.18, 0.0, 15.4, 'white', 8, top=True)                 # one slim column under the overhanging corner (its top in the plate)
    letters('GALERIA', (-37.3, 10.6, 10.0), (1, 0, 0), (0, 1, 0), (0, 0, 1), 1.3)       # the name on the pavilion glass, as on the real hall
    PW = Face((-48.6, 9.9), (-48.6, -2.4))                                    # the pavilion's car park side, x = 9.9 - w
    boardrow(PW, 5.0, 1.3, [(0.8, 3.4, 'b5'), ], proud=0.25, d0=-0.2)
    boardrow(PW, 6.6, 1.3, [(0.8, 3.4, 'b4')], proud=0.25, d0=-0.2)
    boardrow(PW, 8.2, 1.3, [(0.8, 3.4, 'b1')], proud=0.25, d0=-0.2)
    boardrow(PW, 9.8, 1.3, [(0.8, 3.4, 'b3')], proud=0.25, d0=-0.2)
    # main entrance from the car park (OSM entrance 663099449): a glazed porch under the canopy over the walk (OSM building=roof 1390953126)
    x0, x1 = PW.x(3.2), PW.x(-0.6)
    PW.blk(x0, x1, -0.2, 2.0, 0.0, 3.4, 'door', 'door', back=False, top_role='dark')
    for xx in (x0 + 0.1, (x0 + x1) / 2, x1 - 0.1): PW.wall(xx - 0.06, xx + 0.06, 0.0, 3.0, 'dark', d=2.02)
    PW.wall(x0 + 0.03, x1 - 0.03, 2.5, 2.62, 'dark', d=2.02); PW.wall(x0 + 0.03, x1 - 0.03, 3.0, 3.37, 'b4', d=2.02)
    DOORS.append(('car park entrance (pavilion)', PW, (x0 + x1) / 2, 2.0))
    fb.box(-58.6, -48.4, 4.4, 4.75, -1.2, 9.0, 'white', bottom=True)
    C = Face((-58.6, -1.2), (-58.6, 9.0)); downlights(C, 1.2, 9.2, 0.6, 9.6, 4.4, 4)
    for (u, w) in ((-58.0, -0.6), (-58.0, 8.4)): fb.cyl(u, w, 0.12, 0.0, 4.4, 'dark', 6, top=False)

    # ---- main block: north part with a flat roof, south part with the top storey under a sloping roof plane, the leaning prow on Toryska
    yshop = 5.0
    M = Face((5.9, 73.5), (5.9, 9.9))                                         # west wall on the plaza, x = 73.5 - w
    M.wall(0.0, 4.5, 0.0, yshop, 'dark')
    shoprow(M, 4.5, 7.5, yshop, 'S', dep=2.0, seed=5)
    shoprow(M, 7.5, 17.7, yshop, 'SS', seed=6)
    M.wall(17.7, 18.6, 0.0, yshop, 'dark'); M.wall(27.6, 28.5, 0.0, yshop, 'dark')
    shoprow(M, 28.5, 48.5, yshop, 'SSSS', seed=7)
    shoprow(M, 48.5, 63.6, yshop, 'SSS', seed=8)
    # the main entrance (OSM entrance 547030773): a lit porch with glass doors in the tall frame, a deep canopy with downlights
    M.pocket(18.6, 27.6, 0.0, 4.3, 2.2, 'door', 'frame', 'ceil'); M.flat(18.6, 27.6, -2.2, 0.0, 0.04, 'floor', True)
    M.wall(18.6, 27.6, 4.3, yshop, 'dark')
    for k in range(4): xx = 18.6 + 0.08 + k * (9.0 - 0.16) / 3; M.wall(xx - 0.07, xx + 0.07, 0.04, 4.3, 'dark', d=-2.18)
    for k in range(3): xx = 18.6 + (k + 0.5) * 3.0; M.wall(xx - 0.04, xx + 0.04, 0.04, 2.6, 'dark', d=-2.17)
    M.wall(18.6, 27.6, 2.6, 2.72, 'dark', d=-2.17)
    for k in range(3): DOORS.append(('main entrance (plaza)', M, 18.6 + (k + 0.5) * 3.0, -2.2))
    M.proud(17.9, 28.3, 4.3, 4.62, 3.2, 'dark', top_role='frame')
    downlights(M, 18.6, 27.6, 1.4, 2.9, 4.3, 5)
    pts = [(5.9, yshop, 9.9), (5.9, yshop, 73.5), (5.9, MB_TOP, prow_w(MB_TOP)), (5.9, MB_TOP, 9.9)]
    fb.face(pts, [(p[2] / 6, p[1] / 6) for p in pts], 'panel', (-1, 0, 0))
    # a glazed canopy along the shop fronts (as in "OC Galeria.jpg"), with downlights
    for (xa, xb) in ((7.5, 17.7), (28.5, 63.6)):
        M.proud(xa, xb, yshop, yshop + 0.22, 1.8, 'dark', top_role='glass', bottom=True)
        downlights(M, xa, xb, 0.4, 1.4, yshop, int((xb - xa) / 5.0))
    boardrow(M, 14.9, 1.7, [(1.0, 6.0, 'b5'), (7.0, 12.0, 'b4'), (13.0, 18.5, 'b1'), (19.5, 25.0, 'b2'), (26.0, 31.5, 'b3'),
                            (32.5, 38.0, 'b6'), (39.0, 44.5, 'b4'), (45.5, 51.0, 'b1'), (52.0, 55.0, 'b2')])
    with fb.detail(2):                                       # wall vents and spot lights (r1: small grilles in rows)
        for w in np.arange(13.0, 70.0, 7.2):
            if 43.9 < w < 60.8: continue
            fb.box(5.5, 5.9, 8.0, 8.6, w - 0.9, w + 0.9, 'louvre', bottom=True)
    screen(M, M.x(60.4), M.x(56.6), 8.4, 11.2, seed=3)                       # the big screen right of the entrance (r3)
    # the tall entrance frame with stacked boards and "GALERIA" on the lintel
    wE0, wE1 = 45.9, 54.9
    F0, F1, d = wE0 - 0.9, wE1 + 0.9, 1.3
    fb.prism(rect(5.9 - d, 5.9, F0, F0 + 0.9), 0, 14.6, 'frame', top='frame')
    fb.prism(rect(5.9 - d, 5.9, F1 - 0.9, F1), 0, 14.6, 'frame', top='frame')
    fb.prism(rect(5.9 - d, 5.9, F0, F1), 13.7, 14.6, 'frame', top='frame', bottom='frame')
    for wl in (F0 + 0.45, F1 - 0.45):                                         # lit strips on the posts (plain, no words)
        P1 = Face((5.9 - d, wl + 0.12), (5.9 - d, wl - 0.12)); P1.wall(0.0, 0.24, 0.6, 12.8, 'lamp', d=0.02)
    E1 = Face((5.9, wE1), (5.9, wE0))
    for r, y in enumerate((5.0, 6.6, 8.2, 9.8, 11.4)):
        for c_ in range(3): boardrow(E1, y, 1.35, [(1.0 + c_ * 2.4, 3.2 + c_ * 2.4, BOARDS[(r * 3 + c_ * 2) % 6])], proud=0.15)
    letters('GALERIA', (5.9 - d, 13.82, (F0 + F1) / 2), (0, 0, 1), (0, 1, 0), (-1, 0, 0), 0.62, gap=0.03)      # on the lintel
    # north part: flat roof at MB_TOP, its walls; the loading bay faces east
    D = Face((61.4, -17.0), (61.4, 6.5))                                      # x = w + 17
    D.wall(0.0, 23.5, 0.0, MB_TOP, 'panel')
    with fb.detail(1):
        for w in (-11.5, -5.0):
            x = D.x(w)
            D.proud(x - 1.6, x + 1.6, 1.2, 4.8, 0.15, 'shutter', bottom=True)
            D.proud(x - 1.85, x - 1.6, 1.0, 5.0, 0.5, 'rubber', bottom=True); D.proud(x + 1.6, x + 1.85, 1.0, 5.0, 0.5, 'rubber', bottom=True)
            D.proud(x - 1.6, x + 1.6, 4.8, 5.05, 0.5, 'rubber', bottom=True)
            D.proud(x - 1.7, x + 1.7, 0.0, 1.2, 1.8, 'conc', bottom=False)
    # the side entrance from Brectanova (OSM entrance 1815769908): glass doors in a porch, a lit plate over them
    x0, x1 = D.x(0.0), D.x(3.2)
    D.pocket(x0, x1, 0.0, 3.0, 0.5, 'door', 'frame', 'ceil'); D.flat(x0, x1, -0.5, 0.0, 0.04, 'floor', True)
    for xx in (x0 + 0.06, (x0 + x1) / 2, x1 - 0.06): D.wall(xx - 0.05, xx + 0.05, 0.04, 3.0, 'dark', d=-0.48)
    D.proud(x0 - 0.2, x1 + 0.2, 3.3, 4.1, 0.2, 'b4', 'dark')
    DOORS.append(('side entrance (Brectanova)', D, (x0 + x1) / 2, -0.5))
    fb.box(61.4, 67.8, 5.6, 5.9, -16.2, 6.2, 'dark', bottom=True)
    C = Face((61.4, -16.2), (67.8, -16.2)); downlights(C, 0.5, 6.0, -22.0, -0.4, 5.6, 3)
    Face((61.4, 6.5), (east_u(6.5), 6.5)).wall(0.0, east_u(6.5) - 61.4, 0.0, MB_TOP, 'panel')
    EA = Face((east_u(6.5), 6.5), (east_u(25.0), 25.0)); EA.wall(0.0, EA.L, 0.0, MB_TOP, 'panel')
    slab(rect(61.6, 89.2, -16.4, 6.3), 0.06, 'asph', skirt=0.0)
    with fb.detail(2):                                       # a lorry backed up to the middle door
        tw, tl = 1.25, 13.0
        fb.box(63.5, 63.5 + tl, 1.15, 4.0, -5.0 - tw, -5.0 + tw, 'white', bottom=True)
        fb.box(63.5 + tl + 0.3, 63.5 + tl + 2.4, 0.9, 3.4, -5.0 - tw, -5.0 + tw, 'b1', bottom=True)
        fb.box(63.5 + tl + 2.0, 63.5 + tl + 2.45, 2.0, 3.0, -5.0 - tw + 0.15, -5.0 + tw - 0.15, 'carglass', bottom=True)
        for uu in (65.0, 66.3, 73.0, 77.2, 78.6):
            fb.box(uu - 0.5, uu + 0.5, 0.06, 1.15, -5.0 - tw, -5.0 + tw, 'rubber')
    MNrun = [(5.9, 25.0), (5.9, -17.0), (61.4, -17.0), (61.4, 6.5), (east_u(6.5), 6.5), (east_u(25.0), 25.0)]
    I = parapet_run(MNrun, MB_TOP - 0.6, MB_TOP, 'panel', end_w=25.0)
    fb.cap(ccw(I), MB_TOP - 0.6, 'roof')
    with fb.detail(2):
        for (u0, u1, w0, w1, h, r) in ((14, 22, -12, -6, 2.6, 'metal'), (24, 30, -12, -7, 2.2, 'metal'), (36, 46, -2, 3, 2.8, 'metal'), (49, 56, 12, 17, 2.4, 'metal'), (68, 76, 12, 18, 2.0, 'grey')):
            fb.box(u0, u1, MB_TOP - 0.6, MB_TOP - 0.6 + h, w0, w1, r)
        fb.box(14.5, 24.5, MB_TOP - 0.6, MB_TOP + 1.55, -5.0, -2.6, 'metal')
        for k in range(4):
            fb.cyl(16 + k * 2.3, -3.8, 0.85, MB_TOP + 1.55, MB_TOP + 1.7, 'dark', 10)
        fb.beam((30.0, MB_TOP + 0.6, -9.5), (49.0, MB_TOP + 0.6, 14.5), 1.0, 1.0, 'metal')
    with fb.detail(1):                                       # a glazed ridge roof light over the mall street
        for (u0, u1, wc) in ((10.0, 58.0, 8.0),):
            for sgn in (1, -1):
                fb.face([(u0, MB_TOP - 0.6, wc + sgn * 1.6), (u1, MB_TOP - 0.6, wc + sgn * 1.6), (u1, MB_TOP + 0.6, wc), (u0, MB_TOP + 0.6, wc)], [(0, 0), (u1 - u0, 0), (u1 - u0, 1), (0, 1)], 'glass', (0, 0.8, sgn))
            for uu in (u0, u1):
                fb.face([(uu, MB_TOP - 0.6, wc - 1.6), (uu, MB_TOP - 0.6, wc + 1.6), (uu, MB_TOP + 0.6, wc)], [(0, 0)] * 3, 'dark', (1 if uu == u1 else -1, 0, 0))
    # south part: the wall w = 25 under the top storey's north end (from the ground), east wall, sloping roof plane, top roof, the prow
    ur = 5.9 + EAVE_IN
    northw = [(5.9, 0.0, 25.0), (east_u(25.0), 0.0, 25.0), (east_u(25.0), TOP, 25.0), (ur, TOP, 25.0), (5.9, MB_TOP, 25.0)]
    fb.face(northw, [(p[0] / 6, p[1] / 6) for p in northw], 'panel', (0, 0, -1))
    pts = [(east_u(25.0), 0, 25.0), (east_u(73.5), 0, 73.5), (east_u(73.5), 5.0, 73.5), (east_u(prow_w(MB_TOP)), MB_TOP, prow_w(MB_TOP)), (east_u(25.0), MB_TOP, 25.0)]
    fb.face([(p[0], p[1], p[2]) for p in pts], [(p[2] / 6, p[1] / 6) for p in pts], 'panel', (1, 0, 0.06))
    pts = [(east_u(25.0), MB_TOP, 25.0), (east_u(prow_w(MB_TOP)), MB_TOP, prow_w(MB_TOP)), (east_u(prow_w(TOP)), TOP, prow_w(TOP)), (east_u(25.0), TOP, 25.0)]
    fb.face(pts, [(p[2] / 6, p[1] / 6) for p in pts], 'panel', (1, 0, 0.06))
    slope = [(5.9, MB_TOP, 25.0), (5.9, MB_TOP, prow_w(MB_TOP)), (ur, TOP, prow_w(TOP)), (ur, TOP, 25.0)]
    fb.face(slope, [(p[2] / 4, p[1] / 4) for p in slope], 'wedge', (-1, 1, 0))
    topr = [(ur, TOP, 25.0), (ur, TOP, prow_w(TOP)), (east_u(prow_w(TOP)), TOP, prow_w(TOP)), (east_u(25.0), TOP, 25.0)]
    fb.face(topr, [(p[0], p[2]) for p in topr], 'roof', (0, 1, 0))
    with fb.detail(1):                                       # coping round the top roof
        rim = ccw([(ur, 25.0), (east_u(25.0), 25.0), (east_u(prow_w(TOP)), prow_w(TOP)), (ur, prow_w(TOP))])
        fb.band(offset(rim, -0.35), rim, TOP, TOP + 0.55, 'white', inner=True, bottom=False)
    # the prow: ribbed light blue cladding from 5 m to the parapet, the smooth upper face of the top storey above it; fins on the lower part (LOD0)
    Lp = math.hypot(MB_TOP - 5.0, prow_w(MB_TOP) - 73.5)
    pr = [(5.9, 5.0, 73.5), (east_u(73.5), 5.0, 73.5), (east_u(prow_w(MB_TOP)), MB_TOP, prow_w(MB_TOP)), (5.9, MB_TOP, prow_w(MB_TOP))]
    fb.face(pr, [(p[0] / 4, p[1] / 4) for p in pr], 'rib', (0, 0.2, 1))
    pr2 = [(5.9, MB_TOP, prow_w(MB_TOP)), (east_u(prow_w(MB_TOP)), MB_TOP, prow_w(MB_TOP)), (east_u(prow_w(TOP)), TOP, prow_w(TOP)), (ur, TOP, prow_w(TOP))]
    fb.face(pr2, [(p[0] / 4, p[1] / 4) for p in pr2], 'wedge', (0, 0.2, 1))
    with fb.detail(1):
        y0, y1, dd = 5.4, MB_TOP - 0.3, 0.14                # fins 0.12 wide, 0.14 proud, every 1.2 m, leaning with the wall, closed at both ends
        for u in np.arange(14.0, east_u(73.5) - 1.0, 1.2):
            u0, u1 = u - 0.06, u + 0.06; w0, w1 = prow_w(y0), prow_w(y1)
            fb.face([(u0, y0, w0 + dd), (u1, y0, w0 + dd), (u1, y1, w1 + dd), (u0, y1, w1 + dd)], [(0, 0)] * 4, 'rib', (0, 0.2, 1))
            fb.face([(u0, y0, w0), (u0, y0, w0 + dd), (u0, y1, w1 + dd), (u0, y1, w1)], [(0, 0)] * 4, 'rib', (-1, 0, 0))
            fb.face([(u1, y0, w0 + dd), (u1, y0, w0), (u1, y1, w1), (u1, y1, w1 + dd)], [(0, 0)] * 4, 'rib', (1, 0, 0))
            fb.face([(u0, y0, w0), (u1, y0, w0), (u1, y0, w0 + dd), (u0, y0, w0 + dd)], [(0, 0)] * 4, 'rib', (0, -1, 0))
            fb.face([(u0, y1, w1), (u1, y1, w1), (u1, y1, w1 + dd), (u0, y1, w1 + dd)], [(0, 0)] * 4, 'rib', (0, 1, 0))
    fb.box(5.5, 12.5, 4.4, MB_TOP + 0.3, 66.0, prow_w(MB_TOP + 0.3) + 0.3, 'white', bottom=True)
    with fb.detail(1):                                       # the glazed strip on the west face next to the white block
        fb.box(5.6, 5.9, 5.2, MB_TOP - 1.2, 61.0, 65.6, 'glass', bottom=True)
    # the shops on Toryska under the prow: lit windows, three doors where the steps from the street walk come up (OSM steps 579032357-579032362)
    T = Face((east_u(73.5), 73.5), (5.9, 73.5))                               # x = east_u(73.5) - u
    shoprow(T, 0.0, T.L, 4.25, 'SSDSSSSDSSSSDS', seed=9, name='Toryska shop')
    T.wall(0.0, T.L, 4.25, 5.0, 'dark')
    with fb.detail(2):                                       # coloured awnings in front of the shop windows
        step = T.L / 14; cols = ['b2', 'b4', 'b5', 'b1', 'b3', 'b4', 'b2', 'b6', 'b4', 'b1', 'b5', 'b3']
        for k in range(12):
            xa, xb = k * step + 0.4, (k + 1) * step - 0.4
            if xb > T.x(13.0): break
            awning(T, xa, xb, cols[k])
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
        fb.box(5.3, 5.9, 7.5, 11.0, 66.0, 70.8, 'screen', bottom=True)
        for (wa, wb, ya, yb, r_) in ((66.1, 68.6, 7.6, 10.9, 'b6'), (68.7, 70.7, 9.3, 10.9, 'b2'), (68.7, 70.7, 7.6, 9.2, 'b1')):
            Face((5.28, wb), (5.28, wa)).wall(0.0, wb - wa, ya, yb, r_)
        fb.box(30, 42, TOP, TOP + 2.8, 40, 48, 'metal'); fb.box(50, 56, TOP, TOP + 2.2, 52, 60, 'metal'); fb.box(62, 74, TOP, TOP + 1.6, 34, 38, 'grey')
        for k in range(3): fb.cyl(66 + k * 2.6, 44.0, 1.0, TOP, TOP + 1.9, 'grey', 10)
    # ---- the plaza: paving, fountain basin, planters with small trees and lawns
    PL = ccw([(-48.6, 9.9), (5.9, 9.9), (5.9, 73.5), (-6.0, 73.5), (-6.0, 45.0), (-48.6, 45.0)])
    slab(PL, 0.06, 'pave', skirt=1.5)
    # (S0008 07: no walk over Toryska to the car park any more: the street, its crossing and the car park entrance are the game's road plan)
    LAWN = ccw([(-48.6, 45.0), (-6.0, 45.0), (-6.0, 73.5), (-48.6, 73.5)])
    slab(LAWN, 0.04, 'grass', skirt=1.5)
    for (u, w, s) in ((-40, 55, 1), (-28, 64, 2), (-16, 52, 3), (-36, 68, 4), (-20, 70, 5)):
        with fb.detail(2): tree(u, w, 0.04, 8.0, 2.6, s)
    # fountain basin (OSM 576434098): a rim 0.45 m high, the water 0.17 below it
    with exact():
        FB_ = rect(-38.8, -4.9, 16.4, 33.8)
        fb.prism(FB_, 0.06, 0.5, 'grey', top=None)
        fb.walls(offset(FB_, -0.4)[::-1], 0.33, 0.5, 'grey')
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
        'entrance': (G(-16, 1.7, 42), G(5.9, 3.6, 50.4), 28),      # S0008 08: the main entrance from the plaza, at eye height
        'porch': (G(-76, 1.7, 16), G(-49, 3.0, 2.0), 30),          # the car park entrance of the glass pavilion
        'side': (G(82, 1.7, -3), G(61.4, 3.0, 1.6), 30),           # the side entrance on Brectanova by the loading bay
        'street': (G(26, 1.7, 90), G(44, 3.2, 73.5), 26),          # the shops on Toryska from the far pavement
        'above': (G(10, 230, 60), G(10, 0, -8), 30),
    }
else:
    VIEWS = {
        'pylon': (G(-210, 6, 120), G(-150, 12, 60), 26),
        'aerial': (G(-210, 90, 120), G(-126, 0, 44), 34),
        'game': ((-266.0, 16, -497.0), G(-126, 6, 44), 50),
    }
only = opt('--views', None)
if only: VIEWS = {k: v for k, v in VIEWS.items() if k in only.split(',')}
if WHICH == 'mall':
    # LOD detail levels: 1 LOD0 only (goods in the shops, mullions, blades), 2 LOD0 and LOD1 (the shop rooms), 4 LOD2 only (a lit plate on the
    # shop front line instead of the rooms). The closed-shell check (S0008 02) runs on every LOD; the ground closes the shells at 8 cm (the paving).
    # S0008 08: drop the far-LOD shoprow stand-ins (lod == 4) during the AO bake; facadekit joins the non-AO tiling faces into `o` before baking,
    # so those flat glass plates across every shop opening would otherwise seal the LOD0 shop pockets to AO = 0 (pitch black by day).
    def bake_alone(o, img, kind, **kw):
        if kind != 'AO': return lib.bake(o, img, kind, **kw)
        orig = o.data; copy = orig.copy()
        bm = bmesh.new(); bm.from_mesh(copy); lay = bm.faces.layers.int.get('lod')
        if lay is not None: bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[lay] == 4], context='FACES')
        bm.to_mesh(copy); bm.free(); o.data = copy
        try: return lib.bake(o, img, kind, **kw)
        finally:
            o.data = orig; bpy.data.meshes.remove(copy)
    fk.bake = bake_alone
    objs = fk.assemble('galeria', fb, os.path.join(OUT, 'galeria.glb'), argv, size=2048, tiles=tiles, views=VIEWS, lods=((1, 4), (1, 2)), drop0=(4,),
                       planar=(0.2, 0.2), shell=dict(ground=0.08, limit=int(opt('--limit', 40)),
                                                     where=lambda x, y, z: 'u %.1f, y %.1f, w %.1f' % (x * c - z * s, y, x * s + z * c)))
else:
    objs = fk.assemble('galerialot', fb, os.path.join(OUT, 'galerialot.glb'), argv, size=1024, tiles=tiles, views=VIEWS)

if FULL and opt('--previews', None):                         # the same views at night: emission on, sky dark
    from lib import render_view
    sc = bpy.context.scene; bg = sc.world.node_tree.nodes['Background']
    for l in list(bg.inputs['Color'].links): sc.world.node_tree.links.remove(l)
    bg.inputs['Color'].default_value = (0.010, 0.016, 0.035, 1); bpy.data.objects['sun'].data.energy = 0.06
    for m in bpy.data.materials:
        if m.name.startswith('galeria') and m.use_nodes and 'Principled BSDF' in m.node_tree.nodes:
            b = m.node_tree.nodes['Principled BSDF']; b.inputs['Emission Strength'].default_value = 1.0 if b.inputs['Emission Color'].is_linked else 0.0
    for i, o in enumerate(objs): o.hide_render = i > 0
    name = 'galeria' if WHICH == 'mall' else 'galerialot'
    for v in VIEWS: render_view(os.path.join(opt('--previews', None), f'{name}-{v}-night.png'), *VIEWS[v])

if WHICH == 'mall':                                          # for the game: doors in the city frame (people walk to them)
    def city(u, w):
        with fb.at(0, 0, 0, TH): x, _, z = fb._g(u, 0.0, w)
        return (round(x + ORIGIN[0], 1), round(z + ORIGIN[1], 1))
    for (nm, F, x, d) in DOORS:
        p, q = F.p(x, d), F.p(x, max(d, 0.0) + 1.5)
        log('door', nm, 'leaf', city(*p), 'in front', city(*q), 'facing', tuple(round(v, 3) for v in (F.n[0] * c + F.n[1] * s, -F.n[0] * s + F.n[1] * c)))

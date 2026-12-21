"""Aupark Kosice (Namestie osloboditelov 1, 2011, Benoy / Jancina Architects; S0006 26) with Aupark Tower, a Draco GLB with three LODs:

    Blender -b --factory-startup -P scripts/blender/aupark.py -- <out_dir> [--stage geom] [--previews <dir>] [--lods]

writes <out_dir>/aupark.glb. Footprints: OpenStreetMap way 123269482 (shop=mall, building=retail, building:levels 4) and way 144890919 (Aupark Tower,
11 levels, height 47.5); data (c) OpenStreetMap contributors, ODbL. Origin ORIGIN in the city frame of js/landmarks (x east, z south, metres from the
Kosice site 48.72100 N, 21.25755 E), no rotation; y = 0 is the ground at the origin.
The mall is a long block (277 x 70 m) whose long SE facade runs ENE; everything is designed in a frame (u, w): u along that facade from the S corner
S0 (city 299.42, 456.57), w across it toward the NW. FB works in (u, v = -w) turned with FB.at.
References (Wikimedia Commons, looked at, not stored; list in the ticket's Comments):
  "Aupark Kosice 2012.JPG", "Aupark-Kosice.jpg", "Namestie osloboditelov KE.jpg", "... - zapad slnka.jpg", "Aupark Kosice (za tmy).JPG": the SW end on the
      square: a full-height glass entrance hall under a huge white cantilevered canopy that rises toward the square, a rectangular opening in it near the
      front edge with a dark beam, two raking steel struts in a V from one footing; right of the hall a two-storey glass box (clear shop windows below,
      blue reflective glass above, a roof terrace with conifers, the name in white letters, red at night); a dark grey block behind.
  "Aupark - panoramio (2).jpg" (from the S across the road): the glass box, a white block with the name in red, white facades with green glass ribbons,
      dark grey upper blocks; "Aupark - panoramio (3).jpg" (NW side): the hall's side wall with dark skewed glass entrance prisms at its foot.
  "Aupark Tower - juh.jpg", "Aupark Kosice.jpg": the tower: dark glass and dark spandrel bands with green vertical panels at irregular positions, a lighter
      glass grid on the NW end, roof signs; "Aupark interier I. - panoramio.jpg" (the glass hall inside).
The name is our own plain lettering in Blender's built-in font; tenant boards are blank coloured panels (no real logos).
"""
import os, sys, math, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
import numpy as np
from mathutils import Vector
import facadekit as fk
from facadekit import FB, ccw, offset, clip, simplify
from lib import cli, log, reset
from pipeline import _save

reset()                                                      # no default cube in the previews
argv = cli(); OUT = argv[0] if argv else '/tmp'
def opt(k, d): return argv[argv.index(k) + 1] if k in argv else d
FULL = opt('--stage', 'full') == 'full'
WORK = os.path.join(tempfile.gettempdir(), 'aupark_tex'); os.makedirs(WORK, exist_ok=True)
PI = math.pi

ORIGIN = (420.0, 352.0)
S0 = (299.42, 456.57)
UX = (0.884931, -0.465722)                                   # u direction (city frame); w = (-0.465722, -0.884931)
RY = math.atan2(-UX[1], UX[0])                               # FB.at: local x -> u, local z -> -w (SE)
def to_uw(p):
    dx, dz = p[0] - S0[0], p[1] - S0[1]
    return (dx * UX[0] + dz * UX[1], dx * -0.465722 + dz * -0.884931)
def to_city(u, w): return (S0[0] + u * UX[0] - w * 0.465722, S0[1] + u * UX[1] - w * 0.884931)

# ------------------------------------------------------------------ OpenStreetMap outlines (city frame)
MALL = [(512.86, 267.44), (507.45, 270.33), (497.05, 275.88), (488.65, 280.39), (498.89, 299.66), (520.32, 340.0), (514.77, 343.0), (501.41, 350.16),
        (490.97, 355.72), (490.21, 354.33), (481.45, 359.01), (465.08, 367.97), (458.32, 371.56), (440.85, 380.93), (424.54, 389.64), (412.6, 396.05),
        (398.02, 403.88), (391.85, 407.14), (380.22, 413.35), (369.37, 419.16), (352.09, 428.4), (338.63, 435.62), (299.42, 456.57), (291.89, 435.38),
        (289.12, 427.56), (287.59, 423.96), (286.05, 418.87), (289.91, 416.78), (288.09, 411.88), (294.84, 407.1), (298.69, 412.05), (303.32, 409.57),
        (300.74, 402.77), (308.3, 396.77), (313.65, 404.15), (315.66, 403.07), (307.87, 388.22), (315.89, 383.23), (340.98, 367.57), (370.96, 348.87),
        (397.8, 332.08), (429.03, 312.59), (445.98, 302.0), (457.6, 294.73), (464.92, 290.36), (462.85, 286.48), (472.33, 277.43), (483.5, 266.76),
        (502.75, 248.46), (507.77, 257.87), (512.86, 267.44)]
TOWER = [(512.86, 267.44), (521.66, 284.0), (523.11, 288.62), (530.47, 300.5), (536.77, 312.38), (540.92, 320.19), (541.74, 322.59), (541.74, 325.14),
         (541.13, 327.12), (539.74, 329.21), (537.8, 330.7), (522.33, 338.96), (520.32, 340.0), (498.89, 299.66), (488.65, 280.39), (497.05, 275.88)]
def uw_poly(P): return [to_uw(p) for p in P]
MALL_UW = uw_poly(MALL); TOWER_UW = uw_poly(TOWER)

# ------------------------------------------------------------------ heights
BOX_H = 12.6                  # the two-storey glass box on the square
MAIN_H = 15.6                 # the mall: three retail levels
DARK_H = 19.2                 # the dark grey block in the middle (cinema), a glazed top storey
DARK2_H = 23.0                # its taller part with the big billboard toward the road
WHITE_H = 13.4                # the white block next to the glass box (the name in red)
PAR = 0.8                     # parapets
TOW_H = 45.5                  # Aupark Tower: lobby + 10 office storeys, glass parapet to 47.5
def can_top(u): return 20.6 - 0.075 * (u + 13.0)               # canopy: top surface rises toward the square
CAN_T = 0.95
def can_bot(u): return can_top(u) - CAN_T

fk.define_roles({
    'roof': dict(col=0x898b88, col2=0x7d7f7c, noise=4.0, rough=0.92, density=0.06),
    'deck': dict(col=0xa29d94, col2=0x958f86, noise=1.0, rough=0.85, density=0.25),
    'dpanel': dict(col=0x40454a, rough=0.55, metal=0.3, tile=dict(pu=6.0, pv=6.0)),
    'alu': dict(col=0xc6cacd, rough=0.4, metal=0.55, density=0.3),
    'frame': dict(col=0x2c3136, rough=0.45, metal=0.6, density=0.3),
    'shop': dict(col=0x9cb0b3, col2=0x8ea3a8, noise=2.0, rough=0.1, metal=0.4, emit=(0xfff0d6, 1.1), density=0.25),
    'green': dict(col=0x7fae48, col2=0x6f9d3e, noise=3.0, rough=0.12, metal=0.1, emit=(0xffd9a0, 0.35), density=0.2),
    'dglass': dict(col=0x1f2b38, rough=0.06, metal=0.8, tile=dict(pu=4 * 1.5, bay=1.5, storeys=4, storey=1.6)),
    'skyl': dict(col=0x7f97a6, rough=0.08, metal=0.5, emit=(0xffe2b0, 0.5), density=0.12),
    'plant': dict(col=0x9fa4a7, col2=0x959a9d, noise=2.0, rough=0.6, metal=0.3, density=0.15),
    'lamp': dict(col=0xf4f1e8, rough=0.3, emit=(0xfff0cf, 3.0), density=0.6),
    'red': dict(col=0xc8202a, rough=0.4, emit=(0xff2a2a, 1.4), density=0.5),
    'signw': dict(col=0xf2f2ef, rough=0.4, emit=(0xff2b30, 2.2), density=0.6),       # white letters by day, red neon by night
    'b1': dict(col=0x1f6f4a, rough=0.4, emit=(0x3fd08a, 0.9), density=0.5),
    'b2': dict(col=0x23272c, rough=0.4, emit=(0xf0f0f0, 0.7), density=0.5),
    'b3': dict(col=0xe8e6df, rough=0.4, emit=(0xfff6e0, 0.8), density=0.5),
    'b4': dict(col=0x2b4f9a, rough=0.4, emit=(0x5f8cff, 0.9), density=0.5),
    'bill': dict(col=0x7a8fa8, col2=0xc9a24a, noise=1.5, rough=0.5, emit=(0xfff0d0, 0.6), density=0.35),
    'tree': dict(col=0x2e5233, col2=0x3a6440, noise=0.8, rough=0.9, density=0.4),
    'trunk': dict(col=0x5a4636, rough=0.9, density=0.3),
    'planter': dict(col=0x6c6863, rough=0.8, density=0.3),
    'plinth': dict(col=0x8a8b86, rough=0.9, density=0.03),
    'glass': dict(col=0x56758a, rough=0.08, metal=0.7, tile=dict(pu=4 * 2.9, bay=2.9, storeys=4, storey=2.1)),
    'tglass': dict(col=0x2a333b, rough=0.08, metal=0.8, tile=dict(pu=8 * 1.35, bay=1.35, storeys=4, storey=4.0)),
    'panel': dict(col=0xe3e5e5, rough=0.4, metal=0.15, tile=dict(pu=6.0, pv=6.0)),
})
fb = FB('aupark')

# ------------------------------------------------------------------ (u, w) -> FB local (u, v = -w)
def Q(p): return (p[0], -p[1])
def Qn(n): return (n[0], -n[1])
def Q3(p): return (p[0], p[1], -p[2])
def length(a, b): return math.hypot(b[0] - a[0], b[1] - a[1])
def unit(a, b): l = length(a, b) or 1; return ((b[0] - a[0]) / l, (b[1] - a[1]) / l)
def add(a, b, k=1.0): return (a[0] + b[0] * k, a[1] + b[1] * k)
def outward(a, b, P):
    """Outward normal (u, w) of edge a->b of polygon P (any orientation)."""
    t = unit(a, b); n = (t[1], -t[0]); m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    return n if not inside(add(m, n, 0.05), P) else (-n[0], -n[1])
def inside(p, P):
    x, z = p; c = False; n = len(P)
    for i in range(n):
        (x0, z0), (x1, z1) = P[i], P[(i + 1) % n]
        if (z0 > z) != (z1 > z) and x < x0 + (z - z0) * (x1 - x0) / (z1 - z0): c = not c
    return c
def rect(u0, u1, w0, w1): return [(u0, w0), (u1, w0), (u1, w1), (u0, w1)]

def wall(a, b, y0, y1, role, n, ybase=0.0, storey=None):
    """Vertical quad over a->b (u, w) facing n; tile UVs run continuously along straight facades (s = projection on the facade direction)."""
    if y1 - y0 < 1e-3 or length(a, b) < 1e-3: return
    t = unit(a, b); s0 = a[0] * t[0] + a[1] * t[1]
    fb.wall(Q(a), Q(b), y0, y1, role, s0=s0, s1=s0 + length(a, b), ybase=ybase, storey=storey, nrm=Qn(n))
def wall_top(a, b, y0, fa, fb_, role, n):
    """Quad over a->b from y0 to heights fa (at a) and fb_ (at b)."""
    t = unit(a, b); s0 = a[0] * t[0] + a[1] * t[1]; s1 = s0 + length(a, b)
    uv = lambda s, y: fb.wall_uv(role, s, y)
    face([(a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], fb_, b[1]), (a[0], fa, a[1])], role, (n[0], 0, n[1]), [uv(s0, y0), uv(s1, y0), uv(s1, fb_), uv(s0, fa)])
def face(pts, role, n, uvs=None):
    """Face from (u, y, w) points; default UVs: plan metres (atlas noise) or tile repeats."""
    if uvs is None:
        t = fb.tile(role) or {}; pu = t.get('pu', 1.0); pv = t.get('pv') or t.get('storey', 1.0) * t.get('storeys', 1) if t else 1.0
        if abs(n[1]) > 0.5: uvs = [(p[0] / pu, p[2] / pu) for p in pts]
        else: uvs = [((p[0] + p[2]) / pu, p[1] / pv) for p in pts]
    fb.face([Q3(p) for p in pts], uvs, role, Q3(n))
def cap(P, y, role, up=True):
    PP = ccw([Q(p) for p in P])
    if len(PP) >= 3: fb.cap(PP, y, role, up)
def box(u0, u1, y0, y1, w0, w1, role, bottom=False):
    """Box; `bottom` for one that hangs in the air (its underside is seen from the street)."""
    fb.box(u0, u1, y0, y1, -w1, -w0, role, bottom)
def prism(P, y0, y1, role, top=None):
    fb.prism(ccw([Q(p) for p in P]), y0, y1, role, top=top)
def cyl(u, w, r, y0, y1, role, n=8, top=True): fb.cyl(u, -w, r, y0, y1, role, n, top)
def tube(p0, p1, r, role, n=8):
    """Round bar between (u, y, w) points: n-sided prism with end caps."""
    a, b = Vector(Q3(p0)), Vector(Q3(p1)); t = (b - a).normalized(); up = Vector((0, 1, 0)) if abs(t.y) < 0.95 else Vector((1, 0, 0))
    s = t.cross(up).normalized(); up = s.cross(t).normalized()
    R = [(math.cos(2 * PI * k / n), math.sin(2 * PI * k / n)) for k in range(n)]
    A = [a + (s * c + up * d) * r for c, d in R]; B = [b + (s * c + up * d) * r for c, d in R]; L = (b - a).length
    for i in range(n):
        j = (i + 1) % n; mid = (A[i] + A[j]) / 2 - a
        fb.face([tuple(A[i]), tuple(A[j]), tuple(B[j]), tuple(B[i])], [(i * 0.2, 0), ((i + 1) * 0.2, 0), ((i + 1) * 0.2, L), (i * 0.2, L)], role, tuple(mid.normalized()))
    fb.face([tuple(v) for v in B], [(0, 0)] * n, role, tuple(t)); fb.face([tuple(v) for v in A][::-1], [(0, 0)] * n, role, tuple(-t))

# ------------------------------------------------------------------ facade pieces (all in (u, w), outward normal n)
def mitre(p, n, d):
    """The point `d` behind the facade at its end `p`: on the bisector where the outer wall turns, so that the recesses of two walls meet there."""
    for a, b, m in OUTER:
        if min(length(p, a), length(p, b)) < 0.05 and n[0] * m[0] + n[1] * m[1] < 0.9999:
            x, y = n[0] + m[0], n[1] + m[1]; l = math.hypot(x, y) or 1; k = d / max((x * n[0] + y * n[1]) / l, 0.35)
            return (p[0] - x / l * k, p[1] - y / l * k)
    return add(p, n, -d)

JAMBS = {}
def jamb(p, q, y0, y1, role, n):
    """Jamb p-q of a recess, kept until `build_jambs`: where two recesses of one height meet there is none, their glass meets (two faces back to back on the
    same points do not survive the vertex merge of fk.assemble either: one of them is lost, and with it a hole)."""
    JAMBS.setdefault(tuple(round(c, 2) for c in (*p, *q, y0, y1)), []).append((p, q, y0, y1, role, n, fb.lod))
def build_jambs():
    for js in JAMBS.values():
        if len(js) == 1:
            with fb.detail(js[0][6]): wall(*js[0][:6])

def glazing(a, b, y0, y1, n, role='shop', d=0.4, bay=2.9, fr='alu', transom=3.4):
    """Recessed shop glazing: glass `d` behind the facade line, jambs, soffit, mullions and a transom (LOD0)."""
    t = unit(a, b); L = length(a, b)
    if L < 0.3 or y1 - y0 < 0.3: wall(a, b, y0, y1, fr, n); return
    ai, bi = mitre(a, n, d), mitre(b, n, d); ys = y0 + 0.12
    if (bi[0] - ai[0]) * t[0] + (bi[1] - ai[1]) * t[1] < 0.3: wall(a, b, y0, y1, fr, n); return          # a short return between two corners
    wall(ai, bi, ys, y1, role, n)
    jamb(a, ai, ys, y1, fr, t); jamb(b, bi, ys, y1, fr, (-t[0], -t[1]))
    face([(a[0], y1, a[1]), (b[0], y1, b[1]), (bi[0], y1, bi[1]), (ai[0], y1, ai[1])], fr, (0, -1, 0))
    face([(a[0], y0 + 0.12, a[1]), (b[0], y0 + 0.12, b[1]), (bi[0], y0 + 0.12, bi[1]), (ai[0], y0 + 0.12, ai[1])], fr, (0, 1, 0))
    wall(a, b, y0, y0 + 0.12, fr, n)
    with fb.detail(1):
        s0 = a[0] * t[0] + a[1] * t[1]; k = math.ceil(s0 / bay + 0.05)
        m0, m1 = (max(0.0, (ai[0] - a[0]) * t[0] + (ai[1] - a[1]) * t[1]) + 0.1, min(L, (bi[0] - a[0]) * t[0] + (bi[1] - a[1]) * t[1]) - 0.1)      # on the glass only
        while k * bay < s0 + L - 0.3:
            if not m0 < k * bay - s0 < m1: k += 1; continue
            p = add(a, t, k * bay - s0); q0, q1 = add(p, t, -0.05), add(p, t, 0.05)
            wall(add(q0, n, -d + 0.12), add(q1, n, -d + 0.12), ys, y1, fr, n)
            wall(add(q0, n, -d), add(q0, n, -d + 0.12), ys, y1, fr, (-t[0], -t[1])); wall(add(q1, n, -d + 0.12), add(q1, n, -d), ys, y1, fr, t)
            k += 1
        if transom and y1 - y0 > transom + 0.5:
            ti, to, tb, tbo = ai, mitre(a, n, d - 0.1), bi, mitre(b, n, d - 0.1); yt = y0 + transom
            wall(to, tbo, yt, yt + 0.12, fr, n)
            for y, up in ((yt + 0.12, 1), (yt, -1)): face([(to[0], y, to[1]), (tbo[0], y, tbo[1]), (tb[0], y, tb[1]), (ti[0], y, ti[1])], fr, (0, up, 0))

def ribbon(a, b, y0, y1, n, base, low=0.0, role='green', d=0.28, bay=1.5, fr='frame', end=0.6):
    """Wall strip y0..y1 with a ribbon window: a recessed glass band with jambs, sill and soffit, slim mullions (LOD0), and `end` m of wall in `base` at
    each end. Plain wall where the facade is too short or starts (`low`) above the sill."""
    t = unit(a, b)
    if length(a, b) < 2 * end + 1.0 or low > y0 + 0.01: wall(a, b, max(low, y0), y1, base, n); return
    a2, b2 = add(a, t, end), add(b, t, -end)
    wall(a, a2, y0, y1, base, n); wall(b2, b, y0, y1, base, n)
    glazing(a2, b2, y0, y1, n, role, d, bay, fr, transom=0)

def fins(a, b, y0, y1, n, bay=2.9, w=0.07, p=0.12, role='frame', f=None):
    """Mullion caps standing proud of a flush glass wall (LOD0); f(u) gives the top height on sloped walls."""
    t = unit(a, b); L = length(a, b); s0 = a[0] * t[0] + a[1] * t[1]
    with fb.detail(1):
        k = math.ceil(s0 / bay + 0.02)
        while k * bay < s0 + L - 0.15:
            c = add(a, t, k * bay - s0); q0, q1 = add(c, t, -w / 2), add(c, t, w / 2); o0, o1 = add(q0, n, p), add(q1, n, p)
            for p0, p1, m in ((o0, o1, n), (q0, o0, (-t[0], -t[1])), (o1, q1, t)):
                wall_top(p0, p1, y0, f(p0[0]), f(p1[0]), role, m) if f else wall(p0, p1, y0, y1, role, m)
            for y, up in ((y0, -1), (y1, 1)):                                # both ends closed (a sloped top ends in the canopy)
                if (up < 0 and y0 > 0.1) or (up > 0 and not f): face([(q0[0], y, q0[1]), (q1[0], y, q1[1]), (o1[0], y, o1[1]), (o0[0], y, o0[1])], role, (0, up, 0))
            k += 1

def slab(a, b, y0, y1, n, d, front, role='frame'):
    """Closed box standing `d` proud of the line a->b, its front in the rows [(y from, y to, role)], the rest in `role`. Its back is closed too: the OSM
    facade behind it is not quite straight."""
    t = unit(a, b); o0, o1 = add(a, n, d), add(b, n, d)
    for ya, yb, r in front: wall(o0, o1, ya, yb, r, n)
    wall(a, b, y0, y1, role, (-n[0], -n[1])); wall(a, o0, y0, y1, role, (-t[0], -t[1])); wall(o1, b, y0, y1, role, t)
    for y, up in ((y1, 1), (y0, -1)): face([(a[0], y, a[1]), (b[0], y, b[1]), (o1[0], y, o1[1]), (o0[0], y, o0[1])], role, (0, up, 0))

def boards(a, b, y, h, n, specs, proud=0.25):
    """Blank tenant boards: specs = [(s0, s1, role)] metres along a->b. In every LOD, like the doors and the roof plant: the baked
    occlusion behind them is nearly black and would read as a hole without them."""
    t = unit(a, b)
    for s0, s1, role in specs:
        slab(add(a, t, s0), add(a, t, s1), y, y + h, n, proud, [(y, y + h, role)])

_text_cache = {}
def text_mesh(s):
    """Lettering from Blender's built-in font as triangles (x along the text, centred; y up from the baseline, x-height about 0.53; z = -0.08..0.08)."""
    if s in _text_cache: return _text_cache[s]
    cu = bpy.data.curves.new('txt', 'FONT'); cu.body = s; cu.size = 1.0; cu.extrude = 0.08; cu.offset = 0.015; cu.resolution_u = 3; cu.align_x = 'CENTER'
    o = bpy.data.objects.new('txt', cu); bpy.context.scene.collection.objects.link(o)
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces[:])
    tris = [([tuple(v.co) for v in f.verts], tuple(f.normal)) for f in bm.faces]
    bm.free(); bpy.data.objects.remove(o); bpy.data.curves.remove(cu); _text_cache[s] = tris
    return tris

def letters(s, anchor, t, n, height, role, gap=0.1):
    """Text `s` standing upright on a facade: anchor (u, y, w) = centre of the baseline, t = reading direction (u, w), n = facade normal (u, w).
    `height` = height of the letter 'k' (ascender, about 0.73 font units)."""
    k = height / 0.73
    A, T, N = Q3(anchor), Q3((t[0], 0, t[1])), Q3((n[0], 0, n[1])); U = (0, 1, 0)
    cr = (T[1] * U[2] - T[2] * U[1], T[2] * U[0] - T[0] * U[2], T[0] * U[1] - T[1] * U[0])
    if sum(cr[i] * N[i] for i in range(3)) < 0: T = tuple(-x for x in T)
    def P(x, y, z): zz = (z + 0.08) * k * 0.6 + gap; return tuple(A[i] + T[i] * x * k + U[i] * y * k + N[i] * zz for i in range(3))
    with fb.detail(2):
        for vs, nr in text_mesh(s):
            pts = [P(*v) for v in vs]; NN = tuple(T[i] * nr[0] + U[i] * nr[1] + N[i] * nr[2] for i in range(3))
            fb.face(pts, [(p[0], p[1]) for p in pts], role, NN)

def conifer(u, w, y, h, r, seed=0):
    """Small spruce on the roof terrace: a trunk and two stacked octagonal cones."""
    with fb.detail(2):
        cyl(u, w, 0.12, y, y + h * 0.18, 'trunk', 5, top=False)           # up to the underside of the lower cone
        for (y0, y1, rr) in ((y + h * 0.18, y + h * 0.7, r), (y + h * 0.5, y + h, r * 0.62)):
            P = [(u + rr * math.cos(2 * PI * k / 8 + seed), w + rr * math.sin(2 * PI * k / 8 + seed)) for k in range(8)]
            for i in range(8):
                a, b = P[i], P[(i + 1) % 8]; m = ((a[0] + b[0]) / 2 - u, (a[1] + b[1]) / 2 - w); ml = math.hypot(*m)
                face([(a[0], y0, a[1]), (b[0], y0, b[1]), (u, y1, w)], 'tree', (m[0] / ml, rr / (y1 - y0), m[1] / ml), [(a[0], y0), (b[0], y0), (u, y1)])
            face([(p[0], y0, p[1]) for p in P], 'tree', (0, -1, 0))

# ------------------------------------------------------------------ massing cells
NOTCH = [(10.1, 39.6), (10.6, 43.7), (10.8, 44.8), (19.0, 45.9), (19.4, 43.8), (20.1, 39.7)], \
        [(25.3, 39.8), (25.9, 43.9), (26.2, 47.0), (31.2, 47.9), (34.0, 48.5), (35.7, 48.8), (36.4, 44.0), (37.0, 39.8)]
def mall_outline():
    """The OSM outline in (u, w) with the entrance prisms in the NW notch cut off along w = 39.7 (they are built on their own), simplified."""
    P = MALL_UW
    out = []; skip = False
    for p in P:
        if 5.0 < p[0] < 39.0 and p[1] > 39.0:
            if not skip: out.append((5.75, 39.7)); out.append((39.3, 39.7)); skip = True
            continue
        if 5.0 < p[0] < 39.5 and 39.0 < p[1] < 40.5: continue
        out.append(p)
    P = simplify(out, 0.18)
    return P
OUT_UW = mall_outline()
UC = [-5.0, 39.3, 44.0, 80.0, 100.0, 150.0, 175.0, 236.0, 300.0]
WC = [-5.0, 16.0, 22.0, 46.0, 100.0]
def zone(u, w):
    if u < 44 and w < 22: return 'box'
    if u < 39.3 and w >= 22: return 'hall'
    if 100 <= u < 150 and 16 <= w < 46: return 'dark2'
    if u < 150 and 22 <= w < 46: return 'dark'
    if 44 <= u < 150 and 16 <= w < 22: return 'dark'
    if 44 <= u < 80 and w < 16: return 'white'
    if 236 <= u and w < 22: return 'atrium'
    return 'main'
HEIGHT = {'box': BOX_H, 'hall': 18.0, 'dark': DARK_H, 'dark2': DARK2_H, 'white': WHITE_H, 'main': MAIN_H, 'atrium': MAIN_H + 1.2, 'tower': TOW_H + 2.0}
def area_uw(P): return abs(sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P))) / 2)
def cells():
    out = []
    for i in range(len(UC) - 1):
        for j in range(len(WC) - 1):
            P = OUT_UW
            P = clip(P, 1, 0, -UC[i]); P = clip(P, -1, 0, UC[i + 1]); P = clip(P, 0, 1, -WC[j]); P = clip(P, 0, -1, WC[j + 1])
            if len(P) < 3 or area_uw(P) < 0.5: continue
            P = [p for k, p in enumerate(P) if length(p, P[k - 1]) > 0.02]
            cx = sum(p[0] for p in P) / len(P); cw = sum(p[1] for p in P) / len(P)
            out.append(dict(P=P, zone=zone(cx, cw)))
    return out
CELLS = cells()
HALL_LAP = 0.3                                               # the hall goes this far up into the canopy slab
def hall_top(u): return can_bot(u) + HALL_LAP
def roof_y(zone, u):
    """Height of a cell's roof slab: a taller neighbour's wall starts there, on the slab, not at the height of the parapet (none stands against a wall)."""
    return hall_top(u) if zone == 'hall' else HEIGHT[zone]
def height_at(p):
    for c in CELLS:
        if inside(p, c['P']): return HEIGHT[c['zone']], c['zone']
    if inside(p, TOWER_UW): return HEIGHT['tower'], 'tower'
    return None, None

def outer_edges():
    """Walls of the mall and the tower that stand in the open: [(a, b, outward normal)]."""
    out = []
    for P in [c['P'] for c in CELLS] + [simplify(TOWER_UW, 0.12)]:
        for i in range(len(P)):
            a, b = P[i], P[(i + 1) % len(P)]; n = outward(a, b, P)
            if height_at(add(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), n, 0.06))[0] is None: out.append((a, b, n))
    return out
OUTER = outer_edges()

def side_of(n):
    if n[1] < -0.7: return 'se'
    if n[1] > 0.7: return 'nw'
    return 'sw' if n[0] < 0 else 'ne'

# ------------------------------------------------------------------ facade styles per zone
def clad_main(a, b, y0, y1, n, zone, side):
    """White-panel retail facade with green glass ribbons (SE) or a dark sign band (NW); y0 > 0 on faces rising above a lower neighbour."""
    top = y1
    mid_u = (a[0] + b[0]) / 2
    darkbay = side in ('se', 'nw') and (150 <= mid_u < 175 or 100 <= mid_u < 118)
    base = 'dpanel' if darkbay else 'panel'
    if y0 < 0.1:
        if side in ('se', 'nw') or zone == 'white':
            glazing(a, b, 0.0, 5.2, n)
        else:
            wall(a, b, 0.0, 5.2, base, n)
        y0 = 5.2
    if zone == 'white':
        wall(a, b, y0, 6.4, base, n); ribbon(a, b, 6.4, 10.4, n, base, y0, end=1.5); wall(a, b, max(y0, 10.4), top, base, n)
    elif side == 'se' and not darkbay:
        wall(a, b, y0, 6.8, base, n); ribbon(a, b, 6.8, 9.6, n, base, y0); wall(a, b, max(y0, 9.6), 11.2, base, n)
        ribbon(a, b, 11.2, 13.6, n, base, y0, end=1.2); wall(a, b, max(y0, 13.6), top, base, n)
    elif side == 'nw' and not darkbay:
        wall(a, b, y0, 7.0, base, n); ribbon(a, b, 7.0, 10.0, n, base, y0); wall(a, b, max(y0, 10.0), 13.2, base, n)
        wall(a, b, max(y0, 13.2), top, 'dpanel', n)
    else:
        wall(a, b, y0, top, base, n)

def facade(zone, a, b, n, y0, y1):
    side = side_of(n); grounded = y0 < 0.1
    if zone == 'box':
        glazing(a, b, 0.0, 5.6, n)
        wall(a, b, 5.6, 6.3, 'dpanel', n)
        wall(a, b, 6.3, BOX_H, 'glass', n); fins(a, b, 6.3, BOX_H, n)
        wall(a, b, BOX_H, BOX_H + 0.45, 'alu', n)
    elif zone in ('dark', 'dark2'):
        H = HEIGHT[zone]; g0 = H - 2.6
        if y0 < g0: wall(a, b, y0, g0, 'dpanel', n)
        wall(a, b, max(y0, g0), H, 'glass', n); fins(a, b, max(y0, g0), H, n)
        wall(a, b, H, H + PAR, 'dpanel', n)
    elif zone == 'atrium':
        H = HEIGHT[zone]
        if y0 < 0.1: glazing(a, b, 0.0, 4.6, n); y0 = 4.6
        wall(a, b, y0, H, 'glass', n); fins(a, b, y0, H, n)
        wall(a, b, H, H + PAR, 'alu', n)
    elif zone in ('main', 'white'):
        clad_main(a, b, y0, HEIGHT[zone] + PAR, n, zone, side)
    if grounded: wall(a, b, -2.5, 0.0, 'plinth', n)

def hall_wall(a, b, y0, n):
    """Full-height glass of the entrance hall, up into the canopy slab."""
    wall_top(a, b, y0, hall_top(a[0]), hall_top(b[0]), 'glass', n)
    fins(a, b, y0, 0, n, f=can_bot)
    if y0 < 0.1: wall(a, b, -2.5, 0.0, 'plinth', n)

def parapet_ring(P, flags, y, h, role):
    """Parapet on the edges of P flagged True: inner face 0.3 m in, coping on top."""
    n = len(P); d = 0.3
    N = [outward(P[i], P[(i + 1) % n], P) for i in range(n)]
    I = []
    for i in range(n):
        e0, e1 = (i - 1) % n, i                                              # edges meeting at vertex i
        f0, f1 = flags[e0], flags[e1]
        if f0 and f1:
            mx, mw = N[e0][0] + N[e1][0], N[e0][1] + N[e1][1]; ml = math.hypot(mx, mw) or 1
            cosv = (mx * N[e1][0] + mw * N[e1][1]) / ml; k = d / max(cosv, 0.35)
            I.append((P[i][0] - mx / ml * k, P[i][1] - mw / ml * k))
        elif f0: I.append(add(P[i], N[e0], -d))
        elif f1: I.append(add(P[i], N[e1], -d))
        else: I.append(P[i])
    for i in range(n):
        if not flags[i]: continue
        j = (i + 1) % n; a, b, ai, bi = P[i], P[j], I[i], I[j]
        wall(bi, ai, y, y + h, role, (-N[i][0], -N[i][1]))
        face([(a[0], y + h, a[1]), (b[0], y + h, b[1]), (bi[0], y + h, bi[1]), (ai[0], y + h, ai[1])], 'alu', (0, 1, 0))
        t = unit(a, b)                                                       # ends where the parapet stops
        if not flags[i - 1]: wall(a, ai, y, y + h, role, (-t[0], -t[1]))
        if not flags[j]: wall(b, bi, y, y + h, role, t)

def build_cells():
    for c in CELLS:
        P, z = c['P'], c['zone']; h = HEIGHT[z]; n_ = len(P)
        flags = []
        for i in range(n_):
            a, b = P[i], P[(i + 1) % n_]; n = outward(a, b, P)
            m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); hn, zn = height_at(add(m, n, 0.06))
            if z == 'hall':
                if hn is None: hall_wall(a, b, 0.0, n)
                elif zn == 'box': hall_wall(a, b, BOX_H, n)
                flags.append(False); continue
            if hn is None: facade(z, a, b, n, 0.0, h); flags.append(True)
            elif hn < h - 0.01: facade(z, a, b, n, roof_y(zn, m[0]), h); flags.append(True)
            else: flags.append(False)
        if z == 'hall': face([(p[0], hall_top(p[0]), p[1]) for p in P], 'roof', (0.075, 1, 0)); continue      # inside the canopy slab, open only in the joint to the dark block
        cap(P, h, 'deck' if z == 'box' else 'roof')
        if z == 'atrium': parapet_ring(P, flags, h, PAR, 'alu')
        elif z != 'box': parapet_ring(P, flags, h, PAR, 'dpanel' if z in ('dark', 'dark2') else 'panel')
        else: parapet_ring(P, flags, h, 0.45, 'alu')

# ------------------------------------------------------------------ the entrance prisms at the foot of the hall's NW wall
def crystals():
    for k, B in enumerate(NOTCH):
        P = [(p[0], max(p[1], 39.7)) for p in B]
        P = [(P[0][0], 39.7)] + P[1:-1] + [(P[-1][0], 39.7)]
        if inside((sum(p[0] for p in P) / len(P), 40.0), P) is False and area_uw(P) < 1: continue
        u0, u1 = P[0][0], P[-1][0]
        def H(p): return (9.6 if k == 0 else 7.6) + ((p[0] - u0) / (u1 - u0)) * (-2.6 if k == 0 else 2.2)
        top = []
        for p in P:                                                          # the outer faces lean out by 0.9 m at the top
            dw = (p[1] - 39.7) / max(1e-3, max(q[1] for q in P) - 39.7)
            top.append((p[0], p[1] + 1.6 * dw))
        sacc = 0.0
        for i in range(len(P) - 1):
            a, b, at, bt = P[i], P[i + 1], top[i], top[i + 1]; L = length(a, b)
            n = outward(a, b, P + [(u1, 39.0), (u0, 39.0)]); uv = lambda s_, y: fb.wall_uv('dglass', s_, y)
            face([(a[0], 0.0, a[1]), (b[0], 0.0, b[1]), (bt[0], H(b), bt[1]), (at[0], H(a), at[1])], 'dglass', (n[0], 0.15, n[1]),
                 [uv(sacc, 0), uv(sacc + L, 0), uv(sacc + L, H(b)), uv(sacc, H(a))])
            sacc += L
            wall(a, b, -2.5, 0.0, 'plinth', n)
        face([(p[0], H(p), p[1]) for p in top], 'frame', (0, 1, 0))
        with fb.detail(1):
            for i in range(1, len(P) - 1):                                   # dark frame edges on the folds
                tube((P[i][0], 0.0, P[i][1]), (top[i][0], H(P[i]), top[i][1]), 0.06, 'frame', 4)
        # doors in the middle face
        m = len(P) // 2; a, b = P[m - 1], P[m]; n = outward(a, b, P + [(u1, 39.0), (u0, 39.0)]); t = unit(a, b); c = add(a, t, length(a, b) / 2)
        lean = max(top[k][1] - P[k][1] for k in (m - 1, m)) * 2.9 / min(H(a), H(b))      # the glass leans out over the doors: stand clear of it
        slab(add(c, t, -1.4), add(c, t, 1.4), 0.0, 2.9, n, lean + 0.08, [(0.0, 2.6, 'shop'), (2.6, 2.9, 'red')])

# ------------------------------------------------------------------ canopy, struts, hall entrances
CANOPY = [(-13.0, 9.0), (3.0, 9.0), (8.0, 16.0), (39.0, 16.0), (39.0, 49.5), (-13.0, 48.5)]
HOLE = (-10.8, -5.2, 17.5, 40.5)
def build_canopy():
    P = ccw(CANOPY)
    # ring geometry in (u, w): CANOPY is ccw in (u, w) only by accident; work on a ccw copy and use outward() for normals
    Pt = offset(P, -0.25) if fk.area(P) > 0 else offset(P, 0.25)
    Pb = offset(P, -0.35) if fk.area(P) > 0 else offset(P, 0.35)
    n_ = len(P)
    for i in range(n_):
        j = (i + 1) % n_; n = outward(P[i], P[j], P)
        a, b = P[i], P[j]; at, bt = Pt[i], Pt[j]; ab, bb = Pb[i], Pb[j]
        ya, yb = can_top(a[0]), can_top(b[0])
        prof = [(ab, bb, can_bot(ab[0]), can_bot(bb[0])), (a, b, can_bot(a[0]) + 0.3, can_bot(b[0]) + 0.3), (a, b, ya - 0.15, yb - 0.15), (at, bt, can_top(at[0]), can_top(bt[0]))]
        for k in range(3):
            (p0, p1, y0a, y0b), (q0, q1, y1a, y1b) = prof[k], prof[k + 1]
            nn = (n[0], (-0.8, 0.0, 0.8)[k], n[1])
            face([(p0[0], y0a, p0[1]), (p1[0], y0b, p1[1]), (q1[0], y1b, q1[1]), (q0[0], y1a, q0[1])], 'panel', nn,
                 [(0, y0a / 6), (length(p0, p1) / 6, y0b / 6), (length(q0, q1) / 6, y1b / 6), (0, y1a / 6)])
    u0, u1, w0, w1 = HOLE
    def pieces(R):
        front = clip(R, -1, 0, u0); back = clip(R, 1, 0, -u1)
        mid = clip(clip(R, 1, 0, -u0), -1, 0, u1)
        return [front, back, clip(mid, 0, -1, w0), clip(mid, 0, 1, -w1)]
    for piece in pieces(Pt):
        if len(piece) >= 3: face([(p[0], can_top(p[0]), p[1]) for p in ccw_uw(piece, up=True)], 'panel', (0.075, 1, 0))
    for piece in pieces(Pb):
        if len(piece) >= 3: face([(p[0], can_bot(p[0]), p[1]) for p in ccw_uw(piece, up=False)], 'panel', (-0.075, -1, 0))
    # the opening: inner faces, the dark beam inside it
    Hc = [(u0, w0), (u1, w0), (u1, w1), (u0, w1)]
    for i in range(4):
        a, b = Hc[i], Hc[(i + 1) % 4]; n = outward(a, b, Hc); n = (-n[0], -n[1])
        face([(a[0], can_bot(a[0]), a[1]), (b[0], can_bot(b[0]), b[1]), (b[0], can_top(b[0]), b[1]), (a[0], can_top(a[0]), a[1])], 'panel', (n[0], 0, n[1]),
             [(0, 0), (length(a, b) / 6, 0), (length(a, b) / 6, CAN_T / 6), (0, CAN_T / 6)])
    ub = -8.6; yb = can_bot(ub)
    box(ub - 0.35, ub + 0.35, yb - 0.35, can_top(ub) - 0.12, w0 - 1.0, w1 + 1.0, 'frame', bottom=True)
    # two raking struts in a V from one footing in front of the hall up to the ends of the beam
    base = (1.0, 0.25, 27.5)
    for wt in (w0 + 1.4, w1 - 1.4):
        tube(base, (ub, yb - 0.2, wt), 0.32, 'frame', 8)
    box(base[0] - 0.8, base[0] + 0.8, 0.0, 0.25, base[2] - 0.8, base[2] + 0.8, 'frame')
    with fb.detail(1):                                                       # downlights in the soffit
        for uu in (-12.0, -4.0, 2.0, 8.0, 14.0, 20.0, 26.0, 32.0):
            for ww in range(14, 62, 4):
                if not inside((uu, ww), CANOPY) or (u0 - 0.5 < uu < u1 + 0.5 and w0 - 0.5 < ww < w1 + 0.5): continue
                face([(uu + i, can_bot(uu + i) - 0.04, ww + j) for i, j in ((-0.2, -0.2), (0.2, -0.2), (0.2, 0.2), (-0.2, 0.2))], 'lamp', (-0.075, -1, 0))
def ccw_uw(P, up=True):
    """Order (u, w) points so the face built from them faces up / down after the (u, w) -> (u, -w) flip (fb.face fixes the normal anyway)."""
    return P

def hall_entrances():
    """Two portals in the hall's SW glass wall (revolving doors), red boards above."""
    a, b = (3.2, 22.3), (5.75, 39.7); t = unit(a, b); n = outward(a, b, OUT_UW)
    for s in (6.0, 12.5):
        c = add(a, t, s); p0, p1 = add(c, t, -2.1), add(c, t, 2.1)
        slab(p0, p1, 0.0, 3.2, n, 0.7, [(0.0, 3.2, 'frame')])
        i0, i1 = add(add(p0, n, 0.7), t, 0.25), add(add(p1, n, 0.7), t, -0.25)
        wall(add(i0, n, 0.02), add(i1, n, 0.02), 0.0, 2.5, 'shop', n)
        wall(add(i0, n, 0.03), add(i1, n, 0.03), 2.6, 3.05, 'red', n)

# ------------------------------------------------------------------ Aupark Tower
def tower():
    P = TOWER_UW
    P = simplify(P, 0.12)
    n_ = len(P)
    flags = []
    for i in range(n_):
        a, b = P[i], P[(i + 1) % n_]; n = outward(a, b, P)
        m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); shared = height_at(add(m, n, 0.06))[0] is not None
        nw_end = n[1] > 0.7
        role = 'glass' if nw_end else 'tglass'
        if not shared:
            glazing(a, b, 0.0, 5.5, n, d=0.5, bay=2.7)
            wall(a, b, -2.5, 0.0, 'plinth', n)
            wall(a, b, 5.5, 5.9, 'frame', n)
            spans = [(a, b, 5.9)]
        else:                                                                # against the mall: from each of its roofs up
            cut = [0.0, 1.0] + [(c - a[k]) / (b[k] - a[k]) for k, C in ((0, UC), (1, WC)) for c in C if abs(b[k] - a[k]) > 0.01]
            cut = sorted(x for x in cut if 0 <= x <= 1); spans = []
            for x0, x1 in zip(cut, cut[1:]):
                if x1 - x0 < 1e-4: continue
                p, q = add(a, (b[0] - a[0], b[1] - a[1]), x0), add(a, (b[0] - a[0], b[1] - a[1]), x1)
                spans.append((p, q, roof_y(height_at(add(((p[0] + q[0]) / 2, (p[1] + q[1]) / 2), n, 0.06))[1], p[0])))
        for p, q, y0 in spans: wall(p, q, y0, TOW_H, role, n, ybase=5.5, storey=4.0 if role == 'tglass' else None)
        wall(a, b, TOW_H, TOW_H + 2.0, role, n, ybase=5.5, storey=4.0 if role == 'tglass' else None)
        flags.append(True)
    cap(P, TOW_H, 'roof')
    parapet_ring(P, flags, TOW_H, 2.0, 'dpanel')
    # roof: plant room, railing, signs on the NW end
    R = [(254.0, 10.0), (272.0, 10.0), (272.0, 52.0), (254.0, 52.0)]
    prism(R, TOW_H, TOW_H + 3.6, 'dpanel', top='roof')
    with fb.detail(1):                                                       # railing round the plant room roof, a slim mast
        y = TOW_H + 3.6
        for i in range(4):
            p, q = R[i], R[(i + 1) % 4]; tube((p[0], y + 1.1, p[1]), (q[0], y + 1.1, q[1]), 0.04, 'alu', 4)
            L = length(p, q); t = unit(p, q)
            for k in range(int(L / 2.5)):
                c = add(p, t, k * 2.5); box(c[0] - 0.03, c[0] + 0.03, y, y + 1.1, c[1] - 0.03, c[1] + 0.03, 'alu', bottom=True)
    tube((262.0, TOW_H + 3.6, 40.0), (262.0, TOW_H + 11.0, 40.0), 0.12, 'alu', 6)
    with fb.detail(1):
        for (h, r) in ((5.0, 0.9), (7.0, 0.7)): tube((262.0 - r, TOW_H + 3.6 + h, 40.0), (262.0 + r, TOW_H + 3.6 + h, 40.0), 0.05, 'alu', 4)
    for (u, w) in ((257.0, 14.0), (263.0, 14.0), (269.0, 14.0)): box(u - 2.0, u + 2.0, TOW_H + 3.6, TOW_H + 5.0, w - 1.6, w + 1.6, 'plant')
    # sign boxes standing on the NW-end parapet: the mall's name (red box, white letters) and two blank tenant boxes
    y = TOW_H + 2.0
    for (u0_, u1_, role) in ((251.5, 262.0, 'red'), (264.0, 275.0, 'b2')):
        box(u0_, u1_, y + 0.3, y + 3.3, 64.6, 65.4, role, bottom=True)
        with fb.detail(1):
            for uu in (u0_ + 1.0, u1_ - 1.0): box(uu - 0.08, uu + 0.08, y, y + 0.3, 64.9, 65.1, 'frame', bottom=True)
    letters('aupark', ((251.5 + 262.0) / 2, y + 1.25, 65.4), (1, 0), (0, 1), 1.9, 'signw', gap=0.02)
    box(266.0, 274.0, y + 0.3, y + 2.6, 3.2, 4.0, 'b3', bottom=True)
    letters('aupark', ((251.5 + 262.0) / 2, y + 1.25, 64.6), (-1, 0), (0, -1), 1.9, 'signw', gap=0.02)

# ------------------------------------------------------------------ roofs: terrace on the glass box, skylight, plant
def roofs():
    # roof terrace of the glass box: planters with small spruces, a railing
    for (u, w, h) in ((16.0, 6.0, 6.5), (24.0, 12.0, 5.2), (33.0, 5.5, 6.0)):
        prism(rect(u - 1.4, u + 1.4, w - 1.4, w + 1.4), BOX_H, BOX_H + 0.8, 'planter', top='tree')
        conifer(u, w, BOX_H + 0.8, h, 1.6, seed=u)
    with fb.detail(1):
        P = [(4.2, 0.8), (43.2, 0.8), (43.2, 21.2), (6.8, 21.2)]
        for i in range(3):
            a, b = P[i], P[i + 1]
            tube((a[0], BOX_H + 1.5, a[1]), (b[0], BOX_H + 1.5, b[1]), 0.04, 'alu', 4)
            L = length(a, b); t = unit(a, b)
            for k in range(int(L / 2.0) + 1):
                p = add(a, t, min(L, k * 2.0)); box(p[0] - 0.03, p[0] + 0.03, BOX_H, BOX_H + 1.5, p[1] - 0.03, p[1] + 0.03, 'alu')
    # skylight over the mall street
    sk0, sk1, w0, w1 = 178.0, 244.0, 30.0, 37.0; y = MAIN_H
    prism(rect(sk0, sk1, w0, w1), y, y + 0.5, 'alu', top=None)
    wm = (w0 + w1) / 2
    for (a, b, sgn) in (((sk0, w0), (sk1, w0), -1), ((sk1, w1), (sk0, w1), 1)):
        face([(a[0], y + 0.5, a[1]), (b[0], y + 0.5, b[1]), (b[0], y + 1.9, wm), (a[0], y + 1.9, wm)], 'skyl', (0, 1, -sgn * 0.6),
             [(a[0] / 3, 0), (b[0] / 3, 0), (b[0] / 3, 1), (a[0] / 3, 1)])
    for uu, (wa, wb) in ((sk0, (w1, w0)), (sk1, (w0, w1))):
        face([(uu, y + 0.5, wa), (uu, y + 0.5, wb), (uu, y + 1.9, wm)], 'alu', (-1 if uu == sk0 else 1, 0, 0))
    with fb.detail(1):
        for uu in np.arange(sk0 + 3.0, sk1 - 1.0, 3.0):
            tube((uu, y + 0.5, w0), (uu, y + 1.92, wm), 0.05, 'frame', 4); tube((uu, y + 0.5, w1), (uu, y + 1.92, wm), 0.05, 'frame', 4)
    # air-handling units
    for (u0_, u1_, w0_, w1_, y0) in ((104, 116, 52, 57, MAIN_H), (124, 134, 53, 58, MAIN_H), (186, 198, 10, 14, MAIN_H), (206, 220, 9, 13, MAIN_H),
                                     (60, 74, 26, 31, DARK_H), (84, 92, 36, 41, DARK_H), (226, 236, 48, 54, MAIN_H)):
        box(u0_, u1_, y0, y0 + 2.2, w0_, w1_, 'plant')
        with fb.detail(1):
            for k in range(int((u1_ - u0_) // 3)):
                cyl(u0_ + 1.5 + 3 * k, (w0_ + w1_) / 2, 0.9, y0 + 2.2, y0 + 2.5, 'frame', 8)

# ------------------------------------------------------------------ signs and boards on the facades
def signage():
    # the name on the glass box facing the square (white letters, red at night), on the white block toward the road, near the tower
    a, b = (0.0, 0.0), (3.2, 22.3); t = unit(a, b); n = outward(a, b, OUT_UW)
    c = add(a, t, 6.5); letters('aupark', (c[0], 9.4, c[1]), (-t[0], -t[1]), n, 2.6, 'signw', gap=0.12)
    letters('aupark', (52.0, 11.0, 0.0), (1, 0), (0, -1), 1.8, 'red', gap=0.12)
    letters('aupark', (242.8, 10.4, 0.0), (1, 0), (0, -1), 2.2, 'red', gap=0.25)
    # dark block: a billboard and two tenant boxes on its SE face above the white block
    boards((44.0, 16.0), (100.0, 16.0), 14.6, 2.8, (0, -1), [(30.0, 35.0, 'b1'), (37.0, 43.0, 'b3')], proud=0.3)
    boards((100.0, 16.0), (150.0, 16.0), 12.0, 9.0, (0, -1), [(14.0, 30.0, 'bill')], proud=0.4)
    # tenant boards over the shops on the NW side (the tram street) and the SE side
    nw = [p for p in OUT_UW if p[1] > 50]
    boards((40.0, 56.6), (110.0, 61.7), 13.7, 1.6, outward((40.0, 56.6), (110.0, 61.7), OUT_UW), [(3, 13, 'b2'), (16, 24, 'b3'), (40, 49, 'b4'), (55, 62, 'b2')], proud=0.25)
    boards((120.0, 62.5), (215.0, 69.5), 13.7, 1.6, outward((120.0, 62.5), (215.0, 69.5), OUT_UW), [(8, 16, 'b1'), (30, 37, 'b2'), (60, 70, 'b4'), (80, 88, 'b3')], proud=0.25)
    boards((80.0, 0.6), (206.0, 1.4), 5.4, 1.1, (0, -1), [(6, 14, 'b2'), (30, 36, 'b3'), (52, 60, 'b4'), (88, 95, 'b1'), (110, 118, 'b2')], proud=0.2)

# ------------------------------------------------------------------ tower curtain-wall texture: dark glass and spandrels, green panels in a barcode
def tower_texture(folder, name, px, bays=8, storeys=4, bay_m=1.35, storey=4.0, seed=17):
    from facadekit import _grid, _pernoise, _normal_from_height, rgb
    rng = np.random.default_rng(seed); U, V = _grid(px)
    cu, cv = U * bays, V * storeys; iu, iv = np.floor(cu).astype(int) % bays, np.floor(cv).astype(int) % storeys
    xm = (cu - np.floor(cu)) * bay_m; ym = (cv - np.floor(cv)) * storey
    SP = 1.9                                                             # spandrel band at the bottom of each storey
    ncell = bays * storeys; cell = iv * bays + iu
    green = np.zeros(ncell, bool)
    for r in range(storeys):                                             # S0023, counted in "Aupark Tower - juh.jpg": one green panel in about three panes, stepping sideways from storey to storey
        for b in ((0, 3, 6), (1, 4, 7), (0, 2, 5), (1, 3, 6))[r % 4]: green[r * bays + b] = True
    gw = np.full(ncell, 0.6)
    tint = 1 + rng.normal(0, 0.05, ncell)
    glass = rgb(0x5d7f9b); spand = rgb(0x2f3f55); grn = rgb(0x7fb52f); mull = rgb(0x1e262e)
    cl = _pernoise(px, 4, seed + 9, 5); cl = np.clip((cl - np.percentile(cl, 45)) / (np.percentile(cl, 96) - np.percentile(cl, 45)), 0, 1); sh = rng.integers(0, px // 10, ncell)
    cl = cl[np.arange(px)[:, None], (np.arange(px)[None] + sh[cell]) % px] * rng.uniform(0.3, 1.0, ncell)[cell] * 0.75
    col = np.where((ym < SP)[..., None], spand[None, None], (glass[None, None] * (1 - cl[..., None]) + rgb(0xe8eef0)[None, None] * cl[..., None]) * tint[cell][..., None])
    sky = np.clip((ym - SP) / (storey - SP), 0, 1)
    col = np.where((ym >= SP)[..., None], col * (0.85 + 0.3 * sky)[..., None], col)
    g = green[cell] & (xm < gw[cell])
    col[g] = grn * (0.92 + 0.12 * _pernoise(px, 8, seed + 1, 2)[g])[..., None]
    du = np.minimum(xm, bay_m - xm); dv = np.minimum(np.abs(ym - SP), np.minimum(ym, storey - ym))
    fr = (du < 0.035) | (dv < 0.04)
    col[fr] = mull
    orm = np.zeros((px, px, 3)); orm[..., 0] = 1; orm[..., 1] = np.where(ym < SP, 0.35, 0.06); orm[..., 2] = np.where(ym < SP, 0.2, 0.3)
    orm[g, 1] = 0.4; orm[g, 2] = 0.05; orm[fr, 1] = 0.45; orm[fr, 2] = 0.6
    h = np.where(fr, -0.5, 0.0) + np.where(g, 0.3, 0.0)
    emit = np.zeros((px, px, 3)); lit = (rng.random(ncell) < 0.5)[cell] & (ym > SP + 0.1) & ~g & ~fr
    emit[lit] = rgb(0xffcf8a) * (0.55 + 0.35 * (ym[lit] > storey - 0.7))[..., None]
    paths = {k: os.path.join(folder, f'{name}_{k}.png') for k in ('col', 'nrm', 'orm', 'emit')}
    _save(paths['col'], np.clip(col, 0, 1)); _save(paths['nrm'], _normal_from_height(h, 1.0), colour=False); _save(paths['orm'], orm, colour=False)
    _save(paths['emit'], np.clip(emit, 0, 1))
    return paths

# ================================================================== build
with fb.at(S0[0] - ORIGIN[0], 0.0, S0[1] - ORIGIN[1], RY):
    build_cells()
    crystals()
    build_canopy()
    hall_entrances()
    tower()
    roofs()
    signage()
    build_jambs()

tiles = {}
if FULL:
    tiles['glass'] = dict(paths=fk.curtain_texture(WORK, 'glass', 1024, 4, 4, 2.9, 2.1, 0x5789a2, 0x62969f, 0x39434a, mull_m=0.07, tr_m=0.07, seed=26, lit=0.7,
                                                   var=0.05, dark_p=0.05, light_p=0.04, rough=(0.05, 0.1), metal=0.3, warp=0.5, sky=(0xdce9ec, 0.6, 3)))
    tiles['tglass'] = dict(paths=tower_texture(WORK, 'tglass', 1024))
    tiles['dglass'] = dict(paths=fk.curtain_texture(WORK, 'dglass', 512, 4, 4, 1.5, 1.6, 0x41639c, 0x4a6ea6, 0x1f2835, mull_m=0.06, tr_m=0.06, seed=7, lit=0.0,
                                                    var=0.03, dark_p=0.0, light_p=0.0, rough=(0.03, 0.06), metal=0.3, warp=1.2, sky=(0xa9c4e6, 0.5, 3)))
    tiles['dpanel'] = dict(paths=fk.panel_texture(WORK, 'dpanel', 512, 6.0, 3.0, 1.5, 0x5c6268, 0x555b61, joint=0x3a3f44, joint_m=0.014, seed=33, rough=0.5,
                                                  metal=0.15, var=0.02), ao=True, density=0.25)
    tiles['panel'] = dict(paths=fk.panel_texture(WORK, 'panel', 512, 6.0, 3.0, 1.5, 0xe6e8e8, 0xdcdfe0, joint=0x9da2a5, joint_m=0.012, seed=31, rough=0.4,
                                                 metal=0.15, var=0.012), ao=True, density=0.3)

def G(u, y, w):
    x, z = to_city(u, w); return (x - ORIGIN[0], y, z - ORIGIN[1])
VIEWS = {
    'square': (G(-95, 2.0, 48), G(10, 11, 28), 32),                 # like "Namestie osloboditelov KE.jpg": from the square
    'canopy': (G(-40, 1.7, 20), G(0, 15, 36), 26),                  # close under the canopy from the S
    'south': (G(60, 3.0, -110), G(70, 12, 20), 34),                 # like "Aupark - panoramio (2).jpg" from across the road
    'nw': (G(10, 2.0, 110), G(20, 10, 40), 30),                     # the hall's NW side from the tram street
    'tower': (G(200, 2.0, -70), G(262, 30, 34), 30),                # Aupark Tower from the SW along the road
    'aerial': (G(-160, 150, -80), G(130, 0, 40), 32),
    'game': ((310.0 - ORIGIN[0], 26.0, 600.0 - ORIGIN[1]), G(120, 14, 35), 50),     # from the expected Juzna plot start (city 310, 600)
}
objs = fk.assemble('aupark', fb, os.path.join(OUT, 'aupark.glb'), argv, size=2048, tiles=tiles, views=VIEWS, planar=(0.2, 0.2),
                   shell=dict(where=lambda x, y, z: 'u %.1f, y %.1f, w %.1f' % ((lambda q: (q[0], y, q[1]))(to_uw((x + ORIGIN[0], z + ORIGIN[1]))))))

# ------------------------------------------------------------------ footprints for js/core/landmark-sites.ts (city frame)
def r1(v): return round(v, 1)
def flat(P): return ', '.join(f'{r1(x)}, {r1(z)}' for x, z in P)
def inset_city(P_uw, d):
    P = ccw([Q(p) for p in P_uw]); I = offset(P, -d)
    return [to_city(u, -v) for u, v in I]
log('ORIGIN', ORIGIN)
log('hull aupark (OSM 123269482, inset 0.6)', flat(inset_city(simplify(MALL_UW, 0.3), 0.6)))
log('hull aupark-tower (OSM 144890919, inset 0.6)', flat(inset_city(simplify(TOWER_UW, 0.3), 0.6)))
log('keep-clear aupark-canopy (canopy and strut footing)', flat([to_city(u, w) for u, w in [(-13.0, 9.0), (3.2, 9.0), (3.2, 48.5), (-13.0, 48.5)]]))

"""Construction-site kit (S0005 11): the fence, cabins, machines and materials round the tower, as one Draco GLB with LODs.

    Blender -b --factory-startup -P scripts/blender/sitekit.py -- assets/levels/kosice/sitekit.glb [--size 2048] [--previews <dir>] [--stage geom]

References (ticket 11 Comments): Wikimedia Commons File:2023-02-21 Veze Brezovec construction site, Dolny Kubin, Slovakia 01.jpg (a Slovak site: rebar cages,
mobile fence, excavators), File:Eurovea 2 - stavenisko.jpg (Bratislava: cabins, silo, pallets), File:Heras Baustellensicherung.JPG (mesh fence foot and clamp),
File:Stacked container buildings.jpg (stacked cabins), File:Tatra Betonmischer in Prag, 2010.jpg (mixer truck, green site cabin with a steel stair),
File:Mercedes-Benz Axor based cement mixer truck.JPG, File:Liebherr R 926 Litronic - Flickr - Alexandre Prevot.jpg (crawler excavator proportions),
File:Mitte Chausseestrasse fur Anspruchsvolle.JPG (fence panels with printed banners), File:Toilettenkabine Dixi.JPG (portable toilet).
No brand is copied: the banner advertises the game's own developer (SKYLINE, stacked-blocks mark), the machines carry no maker's name.

Frame (game): x across, y up, z forward (vehicles drive toward +z, fence panels show their print toward +z). 1 unit = 1 m. Origins on the ground.
Every part is a node `<name>_LOD0` and `<name>_LOD1`; extras (glTF node extras, JSON strings):
  rig     parts that code moves: {"parent": name, "at": [x, y, z] in the parent's frame, "rest": [rx, ry, rz]} (excavator upper, boom, stick, bucket,
          the mixer drum, gate leaves). Hydraulic cylinders `exc_cyl` / `exc_rod` look along +z from their pin: put the barrel on pin A and lookAt(B),
          the rod on pin B and lookAt(A); `pins` lists the pins in each part's frame.
  spots   points for workers and props in the part's frame (cabin doors, the lorry bed, the stair top).
Materials: `site_atlas` (baked colour with occlusion, ORM, emission: lit cabin windows, lamps), `site_mesh` (wire infill of the mesh fence, alpha, metres / 0.5 UV),
`site_figure` (vertex colours: the hard hat and the hi-vis vest, which sit on js/people/figure.ts as they are: origin at the feet, head centre y 1.18).
"""
import os, sys, math, json, tempfile, time
from contextlib import contextmanager
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
import numpy as np
from mathutils import Vector, Matrix
from lib import cli, log, srgb, reset, evaluated_copy, merge_close, make_images, bake, finish_images, make_lod, tri_count, preview_scene, render_view
from pipeline import _atlas_material

argv = cli(); OUT = argv[0] if argv and not argv[0].startswith('--') else '/tmp/sitekit.glb'
def opt(k, d): return argv[argv.index(k) + 1] if k in argv else d
SIZE = int(opt('--size', 2048)); PREVIEWS = opt('--previews', None); STAGE = opt('--stage', 'full')
WORK = os.path.join(tempfile.gettempdir(), 'sitekit_work'); os.makedirs(WORK, exist_ok=True)
PI = math.pi

# ------------------------------------------------------------------ palette (sRGB hex)
YEL, DGR, BLK, TYRE, STEEL, GALV, CHROME = 0xeab226, 0x3b3e43, 0x1e1f21, 0x1c1c1e, 0x878d93, 0xa9b0b5, 0xc9cdd1
CONC, WHITE, GLASS, RED, ORANGE, WOOD, WOOD_D, RUST = 0xb7b3a9, 0xeeeeea, 0x1f2a33, 0xc42127, 0xee6a1c, 0xc49b62, 0x9a7547, 0x6c4430
TEAL, AMBER, BLUE, CABBLUE, CRANE = 0x0f4c5c, 0xf2a541, 0x2a5d9f, 0x27508c, 0xb3332b

# ------------------------------------------------------------------ styles: colour, roughness, metal, emission, print, atlas density
STY = []; _six = {}
def S(col, r=0.7, m=0.0, e=None, pr=None, d=1.0):
    """A face style. pr = (canvas, u axis, v axis, du, dv): the face shows that canvas through a planar projection of the part's coordinates
    (axes 'x', '-x', 'y', 'z', '-z'), shifted by du, dv metres. d = relative atlas density."""
    k = (col, r, m, e, pr, d)
    if k not in _six: _six[k] = len(STY); STY.append(k)
    return _six[k]

s_yel, s_yel_d = S(YEL, 0.45, 0.05), S(0xc99619, 0.5, 0.05)
s_dgr, s_blk, s_tyre = S(DGR, 0.6, 0.1), S(BLK, 0.75, 0.0, d=0.6), S(TYRE, 0.92, 0.0, d=0.7)
s_steel, s_galv, s_chrome = S(STEEL, 0.45, 0.6), S(GALV, 0.4, 0.75), S(CHROME, 0.2, 0.95, d=0.6)
s_conc, s_white, s_glass = S(CONC, 0.92, 0.0), S(WHITE, 0.45, 0.0), S(GLASS, 0.08, 0.2, d=0.5)
s_red, s_orange, s_rust = S(RED, 0.5, 0.0), S(ORANGE, 0.5, 0.0), S(RUST, 0.85, 0.3)
s_wood, s_wood_d = S(WOOD, 0.85, 0.0), S(WOOD_D, 0.88, 0.0)
s_lamp_w = S(0xf4f1e6, 0.2, 0.0, e=(0xfff2d8, 6.0))
s_lamp_o = S(0xf08a1c, 0.3, 0.0, e=(0xff8a1c, 3.0))
s_head = S(0xdfe3e6, 0.15, 0.3)
s_tail = S(0xa3161b, 0.3, 0.0)

# ------------------------------------------------------------------ part builder (game coordinates)
class P:
    """Faces of one part, each with a style. Primitives dedupe their own vertices (closed shells); shells overlap freely, never share a plane."""
    def __init__(self, name, bev=0.0, lift=False, lod=(4.0, 0.6)):
        self.name, self.bev, self.lift, self.lod = name, bev, lift, lod
        self.v = []; self.f = []; self.fs = []; self.fb = []; self.T = [Matrix.Identity(4)]
        self.wire = []; self.extras = {}; self.pid = 0; self.vmap = {}
    @contextmanager
    def at(self, x=0.0, y=0.0, z=0.0, ry=0.0, rx=0.0, rz=0.0, s=None):
        M = self.T[-1] @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X') @ Matrix.Rotation(rz, 4, 'Z')
        if s: M = M @ Matrix.Diagonal((s[0], s[1], s[2], 1.0))
        self.T.append(M)
        try: yield
        finally: self.T.pop()
    def shell(self): self.pid += 1; self.vmap = {}
    def V(self, p):
        q = self.T[-1] @ Vector((p[0], p[1], p[2])); k = (round(q.x, 5), round(q.y, 5), round(q.z, 5))
        if k in self.vmap: return self.vmap[k]
        self.v.append((q.x, q.y, q.z)); self.vmap[k] = len(self.v) - 1; return self.vmap[k]
    def face(self, pts, s, bev=True, own=True):
        if own: self.shell()
        if self.T[-1].to_3x3().determinant() < 0: pts = pts[::-1]
        idx = [self.V(p) for p in pts]
        if len(set(idx)) < 3: return
        self.f.append(idx); self.fs.append(s); self.fb.append(bev)

    def box(self, x0, x1, y0, y1, z0, z1, s, skip='', sd=None, bev=True):
        self.shell(); sd = sd or {}
        F = {'f': [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], 'b': [(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)],
             'r': [(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)], 'l': [(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)],
             't': [(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)], 'u': [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)]}
        for k, pts in F.items():
            if k not in skip: self.face(pts, sd.get(k, s), bev, own=False)
    def cbox(self, cx, cz, sx, sz, y0, y1, s, skip='', sd=None, bev=True):
        self.box(cx - sx / 2, cx + sx / 2, y0, y1, cz - sz / 2, cz + sz / 2, s, skip, sd, bev)

    def rings(self, o, d, u, prof, n, s, caps=(True, True), sfn=None, bev=False, a0=0.0, scap=None):
        """Surface of revolution about the axis through `o` along `d`; prof = [(radius, h), ...] along the axis; u = direction of angle 0."""
        self.shell(); o, d, u = Vector(o), Vector(d).normalized(), Vector(u).normalized(); w = d.cross(u)
        R = [[o + d * h + (u * math.cos(a0 + 2 * PI * k / n) + w * math.sin(a0 + 2 * PI * k / n)) * r for k in range(n)] for r, h in prof]
        for i in range(len(R) - 1):
            a, b = R[i], R[i + 1]
            for k in range(n):
                st = sfn(i, k) if sfn else s
                if st is None: continue
                self.face([a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]], st, bev, own=False)
        if caps[0] and prof[0][0] > 1e-4: self.face(R[0][::-1], scap if scap is not None else s, bev, own=False)
        if caps[1] and prof[-1][0] > 1e-4: self.face(R[-1], scap if scap is not None else s, bev, own=False)
    def cyl(self, p0, p1, r, s, n=8, r1=None, caps=(True, True), bev=False, a0=0.0, scap=None):
        p0, p1 = Vector(p0), Vector(p1); d = p1 - p0; L = d.length; d.normalize()
        u = Vector((0, 1, 0)) if abs(d.y) < 0.9 else Vector((1, 0, 0)); u = (u - d * u.dot(d)).normalized()
        self.rings(p0, d, u, [(r, 0.0), (r if r1 is None else r1, L)], n, s, caps, bev=bev, a0=a0, scap=scap)
    def lathe(self, prof, n, s, at=(0, 0, 0), axis=(0, 1, 0), u=(1, 0, 0), caps=(True, True), sfn=None, a0=0.0, scap=None, bev=False):
        self.rings(at, axis, u, prof, n, s, caps, sfn, bev, a0, scap)
    def beam(self, p0, p1, w, h, s, up=(0, 1, 0), bev=True, caps=(True, True)):
        p0, p1 = Vector(p0), Vector(p1); d = (p1 - p0).normalized(); up = Vector(up)
        if abs(d.dot(up.normalized())) > 0.95: up = Vector((1, 0, 0))
        side = d.cross(up).normalized(); upp = side.cross(d).normalized()
        # corners at angles 45, 135, 225, 315 deg of the (side, upp) frame, like a 4-sided cylinder
        c = [side * (w / 2) + upp * (h / 2), -side * (w / 2) + upp * (h / 2), -side * (w / 2) - upp * (h / 2), side * (w / 2) - upp * (h / 2)]
        # rings() turns from u toward d x u; here u = side, d x side = upp: same order as c
        self.shell(); a = [p0 + q for q in c]; b = [p1 + q for q in c]
        for k in range(4): self.face([a[k], a[(k + 1) % 4], b[(k + 1) % 4], b[k]], s, bev, own=False)
        if caps[0]: self.face(a[::-1], s, bev, own=False)
        if caps[1]: self.face(b, s, bev, own=False)
    def tube(self, pts, r, s, n=6):
        for a, b in zip(pts, pts[1:]): self.cyl(a, b, r, s, n)
        for q in pts[1:-1]:                                                 # a ball-ish joint: a short fat cylinder hides the elbow gap
            self.cyl((q[0], q[1] - r, q[2]), (q[0], q[1] + r, q[2]), r * 1.04, s, n)
    def prism(self, pts, plane, c0, c1, s, scap=None, caps=(True, True), bev=True, sside=None):
        """Polygon `pts` (a, b) in plane 'xy' (extruded along z), 'yz' (along x) or 'zx' (along y), from c0 to c1."""
        area = sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))
        if area < 0: pts = pts[::-1]
        def P3(a, b, c): return {'xy': (a, b, c), 'yz': (c, a, b), 'zx': (b, c, a)}[plane]
        self.shell(); n = len(pts)
        for i in range(n):
            (a0, b0), (a1, b1) = pts[i], pts[(i + 1) % n]
            self.face([P3(a0, b0, c0), P3(a1, b1, c0), P3(a1, b1, c1), P3(a0, b0, c1)], sside(i) if sside else s, bev, own=False)
        if caps[1]: self.face([P3(a, b, c1) for a, b in pts], scap if scap is not None else s, bev, own=False)
        if caps[0]: self.face([P3(a, b, c0) for a, b in pts][::-1], scap if scap is not None else s, bev, own=False)
    def loft(self, sections, s, caps=(True, True), bev=True):
        """Sections: lists of 4 points (same order, counter-clockwise seen from the end the loft runs toward)."""
        self.shell()
        for A, B in zip(sections, sections[1:]):
            for k in range(4): self.face([A[k], A[(k + 1) % 4], B[(k + 1) % 4], B[k]], s, bev, own=False)
        if caps[0]: self.face(sections[0][::-1], s, bev, own=False)
        if caps[1]: self.face(sections[-1], s, bev, own=False)
    def wirequad(self, x0, x1, y0, y1, z=0.0):
        """Mesh-fence infill (material site_mesh, double sided) in the plane z = const."""
        pts = [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)]
        self.wire.append([tuple(self.T[-1] @ Vector(p)) for p in pts])

    # ---------------------------------------------------------------- to Blender
    def to_object(self):
        me = bpy.data.meshes.new(self.name)
        me.from_pydata([(x, -z, y) for x, y, z in self.v], [], self.f); me.update()
        ci = me.attributes.new('ci', 'INT', 'FACE'); ci.data.foreach_set('value', self.fs)
        bv = me.attributes.new('bv', 'INT', 'FACE'); bv.data.foreach_set('value', [1 if b else 0 for b in self.fb])
        ob = bpy.data.objects.new(self.name, me); bpy.context.scene.collection.objects.link(ob)
        if self.bev > 0:
            bm = bmesh.new(); bm.from_mesh(me); lay = bm.faces.layers.int.get('bv'); wl = bm.edges.layers.float.new('bevel_weight_edge')
            for e in bm.edges:
                if len(e.link_faces) == 2 and all(f[lay] for f in e.link_faces) and e.calc_face_angle(0.0) > math.radians(30): e[wl] = 1.0
            bm.to_mesh(me); bm.free()
            m = ob.modifiers.new('bevel', 'BEVEL'); m.width = self.bev; m.segments = 1; m.limit_method = 'WEIGHT'; m.use_clamp_overlap = True
            evaluated_copy(ob)
        for p in ob.data.polygons: p.use_smooth = False
        return ob


# ------------------------------------------------------------------ helpers shared by parts
def foot_block(p, x, z=0.0, sx=0.2, sz=0.66, h=0.14):
    p.box(x - sx / 2, x + sx / 2, 0.0, h, z - sz / 2, z + sz / 2, s_conc, skip='u')

def wheel(p, x, y, z, r, w, outer, twin=False, rim=s_steel):
    """A truck wheel about an x axis at (x, y, z); `outer` = +1 when the outer face looks toward +x. Tyre with sidewall bulge, recessed rim, hub."""
    sgn = outer; xo = x + sgn * w / 2; xi = x - sgn * w / 2; ri = r * 0.6
    prof = [(ri, 0.0), (r * 0.93, 0.012), (r, 0.05), (r, w - 0.05), (r * 0.93, w - 0.012), (ri, w)]
    # profile along the axis from the inner face to the outer face
    p.lathe(prof, 14, s_tyre, at=(xi, y, z), axis=(sgn, 0, 0), u=(0, 1, 0), caps=(False, False))
    p.lathe([(ri, 0.045), (ri, 0.0)], 14, rim, at=(xo - sgn * 0.045, y, z), axis=(sgn, 0, 0), u=(0, 1, 0), caps=(False, True), scap=rim)
    p.cyl((xo - sgn * 0.05, y, z), (xo - sgn * (0.0 if not twin else -0.02), y, z), r * 0.22, s_dgr, n=8)
    if twin:
        p.lathe(prof, 14, s_tyre, at=(xi - sgn * (w + 0.03), y, z), axis=(sgn, 0, 0), u=(0, 1, 0), caps=(False, True), scap=s_dgr)

def rail_posts(p, pts, h, s=s_galv, r=0.022):
    """Guard rail: posts at the points, a hand rail at h and a knee rail at h / 2."""
    for q in pts: p.cyl(q, (q[0], q[1] + h, q[2]), r, s, 6)
    p.tube([(q[0], q[1] + h, q[2]) for q in pts], r, s); p.tube([(q[0], q[1] + h * 0.5, q[2]) for q in pts], r * 0.8, s)


# ------------------------------------------------------------------ fence
def hoard(name, cv, du):
    """Hoarding panel, 2 m: steel post with a concrete foot at x = 0, rails behind, a printed sheet toward +z (the street)."""
    p = P(name, bev=0.01, lod=(5.0, 0.7))
    p.box(-0.03, 0.03, 0.0, 2.3, -0.03, 0.03, s_dgr, skip='u')
    p.box(-0.12, 0.12, 0.0, 0.15, -0.3, 0.3, s_conc, skip='u')
    for y in (0.22, 1.12, 2.03): p.box(0.03, 1.97, y, y + 0.06, -0.025, 0.012, s_dgr)
    face = S(WHITE, 0.6, 0.0, pr=(cv, 'x', 'y', du, 0.0), d=4.5)
    p.box(0.035, 1.965, 0.16, 2.15, 0.016, 0.026, S(0xd9d9d3, 0.7), sd={'f': face}, bev=False)
    return p

def hoard_post():
    p = P('hoard_post', bev=0.01, lod=(5.0, 0.8))
    p.box(-0.03, 0.03, 0.0, 2.3, -0.03, 0.03, s_dgr, skip='u'); p.box(-0.12, 0.12, 0.0, 0.15, -0.3, 0.3, s_conc, skip='u')
    return p

def mesh_panel():
    """Mobile mesh fence panel 3.5 x 2 m (galvanised tube frame, wire infill), the concrete foot at x = 0 holds this panel's leg and the previous one's."""
    p = P('mesh_panel', bev=0.012, lod=(5.0, 0.7))
    for x in (0.05, 3.45): p.cyl((x, 0.04, 0), (x, 2.0, 0), 0.02, s_galv, 6)
    for y in (0.2, 1.97): p.cyl((0.05, y, 0), (3.45, y, 0), 0.019, s_galv, 6, caps=(False, False))
    p.cyl((1.75, 0.2, 0), (1.75, 1.97, 0), 0.014, s_galv, 6, caps=(False, False))
    p.wirequad(0.05, 3.45, 0.2, 1.97)
    foot_block(p, 0.0)
    p.box(-0.075, 0.075, 1.84, 1.9, -0.035, 0.035, s_steel)                         # coupler clamp of the two legs
    return p

def fence_foot():
    p = P('fence_foot', bev=0.012, lod=(5.0, 0.8)); foot_block(p, 0.0); return p

def gate_post():
    """Gate post: origin on the hinge axis, the post stands at x < 0, the leaf turns about the axis."""
    p = P('gate_post', bev=0.012)
    p.box(-0.13, -0.03, 0.0, 2.35, -0.05, 0.05, s_dgr, skip='u')
    p.box(-0.32, 0.16, 0.0, 0.22, -0.42, 0.42, s_conc, skip='u')
    for y in (0.35, 1.75): p.box(-0.03, 0.03, y, y + 0.08, -0.03, 0.03, s_steel)
    p.cyl((0.0, 0.3, 0.0), (0.0, 0.5, 0.0), 0.022, s_steel, 6); p.cyl((0.0, 1.7, 0.0), (0.0, 1.9, 0.0), 0.022, s_steel, 6)
    return p

def gate_leaf(name, sign):
    """Gate leaf 2.95 m: origin on the hinge axis, the leaf runs toward +x; tube frame with a brace, wire infill, drop bolt, the site sign on the +z face."""
    p = P(name, bev=0.012)
    W = 2.95
    for x in (0.05, W - 0.04): p.cyl((x, 0.12, 0), (x, 2.0, 0), 0.024, s_galv, 6)
    for y in (0.14, 1.98): p.cyl((0.05, y, 0), (W - 0.04, y, 0), 0.022, s_galv, 6, caps=(False, False))
    p.cyl((0.05, 0.14, 0), (W - 0.04, 1.98, 0), 0.018, s_galv, 6, caps=(False, False))
    p.wirequad(0.05, W - 0.04, 0.14, 1.98)
    for y in (0.35, 1.75): p.box(0.0, 0.1, y + 0.01, y + 0.07, -0.02, 0.02, s_steel)
    p.cyl((W - 0.13, 0.02, 0.045), (W - 0.13, 0.75, 0.045), 0.014, s_steel, 6); p.box(W - 0.18, W - 0.04, 0.7, 0.74, 0.0, 0.05, s_steel)
    if sign:
        face = S(WHITE, 0.5, 0.0, pr=('gatesign', 'x', 'y', 0.0, 0.0), d=3.5)
        p.box(0.95, 1.95, 1.05, 1.65, 0.026, 0.034, s_galv, sd={'f': face}, bev=False)
    return p

def site_board():
    """Construction information board (Slovak law: name of the work, builder, contractor, permit); hangs on the fence, back at z = 0."""
    p = P('site_board', bev=0.006)
    face = S(WHITE, 0.45, 0.0, pr=('board', 'x', 'y', 0.0, 0.0), d=4.0)
    p.box(-0.7, 0.7, 0.0, 1.0, 0.0, 0.022, s_galv, sd={'f': face}, bev=False)
    p.box(-0.72, 0.72, -0.02, 0.02, 0.0, 0.03, s_galv); p.box(-0.72, 0.72, 0.98, 1.02, 0.0, 0.03, s_galv)
    p.box(-0.72, -0.68, 0.0, 1.0, 0.0, 0.03, s_galv); p.box(0.68, 0.72, 0.0, 1.0, 0.0, 0.03, s_galv)
    return p


# ------------------------------------------------------------------ site cabins
HX, HZ, HH = 3.03, 1.22, 2.59
def window(p, x0, x1, y0, y1, z, s_frame, lit=True, shutter=True, mull=True):
    """Window on the +z wall plane z: frame ring 3.5 cm proud, glass 3 cm behind its face, shutter box above, sill below."""
    g = S(GLASS, 0.08, 0.15, e=(0xffd49a, 0.9) if lit else None, d=0.5)
    p.box(x0, x1, y0, y1, z, z + 0.005, g, skip='bu', bev=False)
    t = 0.06
    p.box(x0 - t, x1 + t, y0 - t, y0, z, z + 0.035, s_frame); p.box(x0 - t, x1 + t, y1, y1 + t, z, z + 0.035, s_frame)
    p.box(x0 - t, x0, y0, y1, z, z + 0.035, s_frame); p.box(x1, x1 + t, y0, y1, z, z + 0.035, s_frame)
    if mull: xm = (x0 + x1) / 2; p.box(xm - 0.03, xm + 0.03, y0, y1, z, z + 0.03, s_frame)
    if shutter: p.box(x0 - t - 0.02, x1 + t + 0.02, y1 + t, y1 + t + 0.2, z, z + 0.09, S(0x9da2a6, 0.5, 0.2))
    p.box(x0 - t - 0.03, x1 + t + 0.03, y0 - t - 0.03, y0 - t, z, z + 0.08, S(0x9da2a6, 0.5, 0.2))

def cabin(name, frame, walls, kind):
    """Site cabin 6.06 x 2.44 x 2.59 m (20 ft office container): base and roof frames, corner posts, ribbed sandwich walls 3 cm behind the frame,
    door and windows on the +z side, an air conditioner on the -x end."""
    p = P(name, bev=0.015, lod=(4.0, 0.6))
    sf = S(frame, 0.55, 0.3)
    p.box(-HX, HX, 0.0, 0.2, -HZ, HZ, sf, skip='u')
    p.box(-HX, HX, 2.36, 2.57, -HZ, HZ, sf, sd={'t': S(0x9a9ea2, 0.8, 0.2)})
    for sx in (-1, 1):
        for sz in (-1, 1):
            x0, x1 = (2.86, 3.04) if sx > 0 else (-3.04, -2.86); z0, z1 = (1.05, 1.23) if sz > 0 else (-1.23, -1.05)
            p.box(x0, x1, 0.2, 2.36, z0, z1, sf, skip='tu')
            p.box(x0, x1, 2.36, 2.61, z0, z1, sf, skip='u')
    wf = S(WHITE, 0.6, 0.1, pr=(walls, 'x', 'y', 0.0, 0.0), d=1.2); wb = S(WHITE, 0.6, 0.1, pr=(walls, '-x', 'y', 0.0, 0.0), d=1.0)
    we = S(WHITE, 0.6, 0.1, pr=(walls, '-z', 'y', 0.0, 0.0), d=1.0); ww = S(WHITE, 0.6, 0.1, pr=(walls, 'z', 'y', 0.0, 0.0), d=1.0)
    p.box(-2.86, 2.86, 0.2, 2.36, -1.19, 1.19, wf, skip='tu', sd={'b': wb, 'r': we, 'l': ww})
    Z = 1.19
    sdoor = S(frame, 0.5, 0.25)
    if kind == 'office':
        d0 = 0.2
        window(p, -2.3, -1.1, 1.05, 2.05, Z, s_white); window(p, 1.55, 2.55, 1.05, 2.05, Z, s_white)
        with p.at(0, 0, 0, ry=PI): window(p, -2.2, -1.0, 1.05, 2.05, Z, s_white); window(p, 0.9, 2.1, 1.05, 2.05, Z, s_white)
        label = 'sign_office'
    else:
        d0 = -2.4
        window(p, -0.6, 0.0, 1.6, 2.1, Z, s_white, mull=False); window(p, 1.2, 1.8, 1.6, 2.1, Z, s_white, mull=False)
        for x in (-1.3, 0.55, 2.3): p.box(x - 0.22, x + 0.22, 1.95, 2.15, Z, Z + 0.02, S(0x6b7075, 0.6, 0.3))
        label = 'sign_changing'
    p.box(d0, d0 + 0.92, 0.24, 2.22, Z, Z + 0.025, sdoor)
    p.box(d0 - 0.05, d0, 0.24, 2.27, Z, Z + 0.04, sf); p.box(d0 + 0.92, d0 + 0.97, 0.24, 2.27, Z, Z + 0.04, sf); p.box(d0 - 0.05, d0 + 0.97, 2.22, 2.27, Z, Z + 0.04, sf)
    p.box(d0 + 0.74, d0 + 0.86, 1.0, 1.04, Z + 0.025, Z + 0.06, s_steel)
    p.box(d0 + 0.25, d0 + 0.67, 1.55, 1.67, Z + 0.025, Z + 0.03, S(WHITE, 0.4, 0.0, pr=(label, 'x', 'y', -d0 - 0.25, -1.55), d=4.0), bev=False)
    # air conditioner on the -x end, a cable box, a step under the door
    p.box(-3.32, -2.86, 1.55, 2.1, -0.75, 0.05, S(0xdcdcd6, 0.5, 0.1))
    p.cyl((-3.32, 1.82, -0.35), (-3.325, 1.82, -0.35), 0.2, s_blk, 12)
    p.cyl((-3.322, 1.82, -0.35), (-3.34, 1.82, -0.35), 0.06, s_dgr, 8)
    p.box(2.2, 2.5, 0.5, 0.85, Z, Z + 0.12, S(0x8c9196, 0.5, 0.3))
    p.extras['spots'] = json.dumps({'door': [d0 + 0.46, 0.2, 1.7], 'doorFacing': 0.0})
    return p

def cabin_stair():
    """External steel stair for a cabin on top of another: landing in front of the upper door (door x 0.2-1.12 of an office cabin), the flight runs down
    toward -x along the +z side. Origin = the lower cabin's origin."""
    p = P('cabin_stair', bev=0.008, lod=(4.0, 0.55))
    top = 2.8; z0, z1 = 1.32, 2.3; xl0, xl1 = -0.15, 1.45
    sg = S(0x5f6469, 0.7, 0.4); sgr = s_galv
    p.box(xl0, xl1, top - 0.06, top, z0, z1 + 0.05, sg)                               # landing (grating)
    p.box(xl0, xl1, top - 0.2, top - 0.06, z1, z1 + 0.05, sgr)                          # its edge beam
    for x in (xl0 + 0.05, xl1 - 0.05):
        for z in (z0 + 0.05, z1):
            p.box(x - 0.035, x + 0.035, 0.0, top - 0.06, z - 0.035, z + 0.035, sgr, skip='u')
    n = 15; rise = top / n; go = 0.25; xb = xl0 - (n - 1) * go
    for zz in (z0 + 0.02, z1 + 0.02):                                                   # stringers
        p.beam((xb - 0.1, 0.06, zz), (xl0, top - 0.05, zz), 0.035, 0.2, sgr, up=(0, 1, 0))
    for i in range(1, n):
        x = xb + (i - 1) * go; y = i * rise
        p.box(x, x + go + 0.02, y - 0.035, y, z0 + 0.05, z1 - 0.01, sg)
    # rails: along the flight (outer side, z1) and round the landing (open toward the door at z ~ 1.25)
    h = 1.0
    p.tube([(xb, h, z1 + 0.04), (xl0, top + h, z1 + 0.04)], 0.022, sgr); p.tube([(xb, h * 0.5, z1 + 0.04), (xl0, top + h * 0.5, z1 + 0.04)], 0.018, sgr)
    for i in (1, 5, 10, 14):
        x = xb + (i - 1) * go + 0.1; y = i * rise; p.cyl((x, y, z1 + 0.04), (x, y + h, z1 + 0.04), 0.02, sgr, 6)
    p.tube([(xb, h, z0), (xl0, top + h, z0)], 0.02, sgr)
    rail_posts(p, [(xl0, top, z1 + 0.04), (xl1, top, z1 + 0.04), (xl1, top, z0 + 0.03)], h, sgr)
    p.extras['spots'] = json.dumps({'bottom': [xb - 0.3, 0.0, (z0 + z1) / 2], 'top': [0.66, top, 1.6], 'sit': [xb + 2 * go, 2 * rise, (z0 + z1) / 2]})
    return p


# ------------------------------------------------------------------ excavator (crawler, about 25 t)
def stadium(cz0, cz1, yc, r, n_arc=7):
    """Track outline in (y, z): two half circles of radius r about z = cz0 (rear) and cz1 (front) at height yc, straight runs between."""
    pts = []
    for k in range(n_arc + 1):
        a = -PI / 2 + PI * k / n_arc; pts.append((yc + r * math.sin(a), cz1 + r * math.cos(a)))
    for k in range(n_arc + 1):
        a = PI / 2 + PI * k / n_arc; pts.append((yc + r * math.sin(a), cz0 + r * math.cos(a)))
    return pts

def exc_base():
    p = P('exc_base', bev=0.02, lod=(5.0, 0.55))
    s_tr, s_tr2, s_fr = S(0x2e3033, 0.85, 0.3, d=0.8), S(0x45474a, 0.75, 0.4, d=0.8), S(0x34373b, 0.7, 0.2)
    for sx in (-1, 1):
        xo, xi = sx * 1.45, sx * 0.85
        out = stadium(-1.78, 1.78, 0.46, 0.46); inn = stadium(-1.78, 1.78, 0.46, 0.33)
        # belt: outer surface (grousers alternate)
        p.prism(out, 'yz', min(xo, xi), max(xo, xi), s_tr, caps=(False, False), bev=False, sside=lambda i: s_tr if i % 2 else s_tr2)
        # shoe edges: annulus between the outer and inner outline on both sides, the frame recessed 6 cm inside
        for xs, sg in ((xo, sx), (xi, -sx)):
            p.shell(); n = len(out)
            for i in range(n):
                a0, a1 = out[i], out[(i + 1) % n]; b0, b1 = inn[i], inn[(i + 1) % n]
                q = [(xs, a0[0], a0[1]), (xs, a1[0], a1[1]), (xs, b1[0], b1[1]), (xs, b0[0], b0[1])]
                p.face(q if sg > 0 else q[::-1], s_tr, False, own=False)
            xr = xs - sg * 0.06
            p.shell()
            for i in range(n):
                b0, b1 = inn[i], inn[(i + 1) % n]
                q = [(xs, b0[0], b0[1]), (xs, b1[0], b1[1]), (xr, b1[0], b1[1]), (xr, b0[0], b0[1])]
                p.face(q if sg < 0 else q[::-1], s_fr, False, own=False)
            q = [(xr, b[0], b[1]) for b in inn]
            p.face(q[::-1] if sg < 0 else q, s_fr, False)
        # idler, sprocket hubs and rollers on the outer face
        for z in (-1.78, 1.78): p.cyl((xo - sx * 0.06, 0.46, z), (xo + sx * 0.01, 0.46, z), 0.2, s_dgr, 10)
        for z in (-1.0, -0.35, 0.3, 0.95): p.cyl((xo - sx * 0.06, 0.2, z), (xo - sx * 0.015, 0.2, z), 0.09, s_dgr, 8)
        p.cyl((xo - sx * 0.06, 0.8, 0.0), (xo - sx * 0.02, 0.8, 0.0), 0.07, s_dgr, 8)
    p.box(-0.86, 0.86, 0.38, 0.92, -0.95, 0.95, s_fr)
    p.box(-0.9, 0.9, 0.5, 0.86, -0.6, 0.6, s_fr)
    p.lathe([(0.86, 0.92), (0.86, 1.1)], 18, s_dgr, caps=(False, True))
    p.extras['rig'] = json.dumps({'children': ['exc_upper']})
    return p

def exc_upper():
    """Upper structure, origin on the slew ring top (1.1 m above ground), looking toward +z; cab on the left (+x), the boom right of the centre."""
    p = P('exc_upper', bev=0.025, lod=(5.0, 0.55))
    sy, sd_, sc = s_yel, S(0x2c2e31, 0.7, 0.2), S(0x3f4247, 0.5, 0.3)
    p.box(-1.45, 1.45, 0.0, 0.3, -1.9, 1.76, sy, sd={'u': sd_})
    # counterweight: rounded tail, tail radius 2.85 m
    tail = [(-1.85, 1.45)] + [(-2.85 * math.cos(a), 2.85 * math.sin(a)) for a in np.linspace(math.asin(1.45 / 2.85), -math.asin(1.45 / 2.85), 9)] + [(-1.85, -1.45)]
    tail = [(z, x) for z, x in tail]
    p.prism(tail, 'zx', 0.05, 0.32, sd_); p.prism(tail, 'zx', 0.32, 1.3, sy)
    for sx in (-1, 1): p.box(sx * 1.05 - 0.12, sx * 1.05 + 0.12, 0.95, 1.08, -2.62, -2.48, s_tail)
    # engine hood with grilles, exhaust
    p.box(-1.45, 1.45, 0.3, 1.52, -1.86, -0.3, sy)
    p.box(-1.32, 1.32, 1.52, 1.6, -1.75, -0.45, sd_)
    p.box(-1.47, -1.43, 0.6, 1.3, -1.65, -0.55, sd_); p.box(1.43, 1.47, 0.6, 1.3, -1.65, -0.95, sd_)
    p.cyl((-0.9, 1.6, -1.35), (-0.9, 1.98, -1.35), 0.065, s_blk, 8)
    # tank and tool box at the right front, its hand rail
    p.box(-1.45, -0.6, 0.3, 1.12, -0.3, 1.72, sy)
    for z in (-0.15, 1.45): p.cyl((-1.36, 1.12, z), (-1.36, 1.72, z), 0.022, sy, 6)
    p.cyl((-1.36, 1.72, -0.15), (-1.36, 1.72, 1.45), 0.022, sy, 6)
    p.cyl((-0.75, 1.52, -0.32), (-0.75, 2.05, -0.32), 0.022, sy, 6); p.cyl((-0.75, 2.05, -0.32), (-0.75, 2.05, -1.6), 0.022, sy, 6); p.cyl((-0.75, 1.6, -1.6), (-0.75, 2.05, -1.6), 0.022, sy, 6)
    # cab: dark body, glass 1.5 cm proud with pillars between, roof plate, work light
    x0, x1, z0, z1, y0, y1 = 0.42, 1.42, -0.35, 1.68, 0.3, 2.05
    p.box(x0, x1, y0, y1, z0, z1, sc)
    gl = s_glass
    p.box(x0 + 0.07, x1 - 0.07, 0.95, 1.97, z1, z1 + 0.015, gl, bev=False)
    p.box(x0 + 0.07, x1 - 0.07, 0.42, 0.86, z1, z1 + 0.015, gl, bev=False)
    p.box(x1, x1 + 0.015, 0.95, 1.97, 0.66, z1 - 0.08, gl, bev=False); p.box(x1, x1 + 0.015, 0.95, 1.97, z0 + 0.1, 0.58, gl, bev=False)
    p.box(x1, x1 + 0.015, 0.45, 0.88, 0.66, z1 - 0.08, gl, bev=False)
    p.box(x0 - 0.015, x0, 1.05, 1.97, 0.1, z1 - 0.08, gl, bev=False)
    p.box(x0 + 0.08, x1 - 0.08, 1.3, 1.95, z0 - 0.015, z0, gl, bev=False)
    p.box(x0 - 0.04, x1 + 0.04, y1, y1 + 0.07, z0 - 0.05, z1 + 0.06, sd_)
    p.box(0.75, 1.05, y1 + 0.07, y1 + 0.17, 1.45, 1.6, s_head)
    p.box(1.2, 1.3, 0.95, 1.05, z1 + 0.015, z1 + 0.04, s_dgr)                          # wiper motor
    p.cyl((x1, 1.75, 1.2), (x1 + 0.25, 1.95, 1.3), 0.018, s_blk, 6); p.box(x1 + 0.2, x1 + 0.28, 1.75, 2.05, 1.25, 1.4, s_blk)
    p.box(x1 - 0.25, x1 + 0.08, 0.06, 0.1, 1.2, 1.55, s_blk)                            # step under the cab door
    # boom foot brackets and the boom cylinder lug
    bx = -0.25
    for xa, xb in ((bx - 0.31, bx - 0.23), (bx + 0.23, bx + 0.31)):
        p.prism([(0.3, 1.15), (0.3, 1.95), (0.85, 1.95), (1.22, 1.78), (1.22, 1.42)], 'yz', xa, xb, sy)
    p.box(bx - 0.23, bx + 0.23, 0.3, 0.62, 1.72, 2.0, sy)
    p.cyl((bx - 0.33, 0.95, 1.62), (bx + 0.33, 0.95, 1.62), 0.11, s_dgr, 10)
    p.extras['rig'] = json.dumps({'parent': 'exc_base', 'at': [0, 1.1, 0], 'rest': [0, 0, 0],
                                  'pins': {'boom': [bx, 0.95, 1.62], 'boomCyl': [bx, 0.46, 1.9]}})
    return p

def exc_boom():
    """Mono boom (banana), origin at the foot pin, running toward +z; tip pin at (0, 0.5, 5.65)."""
    p = P('exc_boom', bev=0.02, lod=(5.0, 0.55))
    cl = [(0.0, 0.0), (0.7, 0.36), (1.6, 0.86), (2.55, 1.2), (3.45, 1.17), (4.35, 0.95), (5.2, 0.64), (5.65, 0.5)]
    hh = [0.27, 0.32, 0.37, 0.39, 0.36, 0.3, 0.25, 0.22]
    secs = []
    for i, ((z, y), h) in enumerate(zip(cl, hh)):
        a = cl[max(0, i - 1)]; b = cl[min(len(cl) - 1, i + 1)]; tz, ty = b[0] - a[0], b[1] - a[1]; L = math.hypot(tz, ty); tz, ty = tz / L, ty / L
        nz, ny = -ty, tz                                                               # normal in (z, y), pointing up
        w = 0.21
        # counter-clockwise seen from +z (the tip): x right of the viewer is -x
        secs.append([(w, y - ny * h, z - nz * h), (w, y + ny * h, z + nz * h), (-w, y + ny * h, z + nz * h), (-w, y - ny * h, z - nz * h)])
    p.loft(secs, s_yel)
    p.cyl((-0.25, 0, 0), (0.25, 0, 0), 0.2, s_yel_d, 10); p.cyl((-0.3, 0.5, 5.65), (0.3, 0.5, 5.65), 0.2, s_yel_d, 10)
    p.cyl((-0.27, 0.5, 5.65), (-0.31, 0.5, 5.65), 0.07, s_dgr, 8); p.cyl((0.27, 0.5, 5.65), (0.31, 0.5, 5.65), 0.07, s_dgr, 8)
    p.box(-0.1, 0.1, 0.36, 0.72, 1.85, 2.18, s_yel_d); p.cyl((-0.13, 0.46, 2.0), (0.13, 0.46, 2.0), 0.06, s_dgr, 8)          # boom cylinder lug (underside)
    p.box(-0.12, 0.12, 1.5, 1.78, 2.12, 2.52, s_yel_d); p.cyl((-0.15, 1.66, 2.3), (0.15, 1.66, 2.3), 0.06, s_dgr, 8)          # stick cylinder lug (top)
    # two hydraulic lines along the top
    for x in (-0.09, 0.09):
        pts = []
        for (z, y), h in zip(cl, hh):
            pts.append((x, y + h + 0.03, z))
        for a, b in zip(pts[1:], pts[2:-1]): p.cyl(a, b, 0.022, s_blk, 5, caps=(False, False))
    p.extras['rig'] = json.dumps({'parent': 'exc_upper', 'at': [-0.25, 0.95, 1.62], 'rest': [-0.42, 0, 0],
                                  'pins': {'tip': [0, 0.5, 5.65], 'boomCyl': [0, 0.46, 2.0], 'stickCyl': [0, 1.66, 2.3]}})
    return p

def exc_stick():
    """Stick (dipper), origin at the boom-tip pin, hanging toward -y; bucket pin at (0, -2.95, 0.05)."""
    p = P('exc_stick', bev=0.02, lod=(5.0, 0.55))
    cl = [((-0.36, 0.66), 0.13), ((-0.12, 0.25), 0.26), ((0.0, -0.4), 0.26), ((0.02, -1.6), 0.22), ((0.04, -2.75), 0.15)]
    secs = []; w = 0.17
    for i, ((z, y), h) in enumerate(cl):
        a = cl[max(0, i - 1)][0]; b = cl[min(len(cl) - 1, i + 1)][0]; tz, ty = b[0] - a[0], b[1] - a[1]; L = math.hypot(tz, ty); tz, ty = tz / L, ty / L
        nz, ny = ty, -tz                                                               # running down: the normal points toward +z
        secs.append([(w, y - ny * h, z - nz * h), (-w, y - ny * h, z - nz * h), (-w, y + ny * h, z + nz * h), (w, y + ny * h, z + nz * h)])
    secs = [[(-q[0], q[1], q[2]) for q in s] for s in secs]                          # running toward -y the counter-clockwise order flips
    p.loft(secs, s_yel)
    p.cyl((-0.2, 0, 0), (0.2, 0, 0), 0.17, s_yel_d, 10)
    p.cyl((-0.21, -2.95, 0.05), (0.21, -2.95, 0.05), 0.15, s_yel_d, 10)
    p.cyl((-0.23, -2.95, 0.05), (-0.25, -2.95, 0.05), 0.06, s_dgr, 8); p.cyl((0.23, -2.95, 0.05), (0.25, -2.95, 0.05), 0.06, s_dgr, 8)
    p.box(-0.1, 0.1, 0.55, 0.78, -0.48, -0.24, s_yel_d); p.cyl((-0.13, 0.66, -0.36), (0.13, 0.66, -0.36), 0.055, s_dgr, 8)
    p.box(-0.1, 0.1, -0.02, 0.28, 0.2, 0.42, s_yel_d); p.cyl((-0.13, 0.12, 0.32), (0.13, 0.12, 0.32), 0.05, s_dgr, 8)
    # bucket link (dog bone) at the lower end
    p.beam((0.0, -2.62, 0.32), (0.0, -2.88, 0.38), 0.16, 0.08, s_dgr)
    p.extras['rig'] = json.dumps({'parent': 'exc_boom', 'at': [0, 0.5, 5.65], 'rest': [0.12, 0, 0],
                                  'pins': {'bucket': [0, -2.95, 0.05], 'stickCyl': [0, 0.66, -0.36], 'bucketCyl': [0, 0.12, 0.32]}})
    return p

def exc_bucket():
    """Digging bucket 1.1 m wide, origin at its pin; the opening looks toward +z, teeth at the lip."""
    p = P('exc_bucket', bev=0.012, lod=(5.0, 0.6))
    sb = S(0x303235, 0.7, 0.35)
    back = [(0.0, 0.1), (-0.27, -0.18), (-0.4, -0.58), (-0.33, -0.93), (-0.08, -1.12), (0.3, -1.13), (0.63, -1.0)]    # (z, y)
    # the curved shell: a band 3 cm thick, extruded across x
    def offset(pts, t):
        out = []
        for i, (z, y) in enumerate(pts):
            a = pts[max(0, i - 1)]; b = pts[min(len(pts) - 1, i + 1)]; tz, ty = b[0] - a[0], b[1] - a[1]; L = math.hypot(tz, ty)
            out.append((z + ty / L * t, y - tz / L * t))
        return out
    inner = offset(back, -0.035)
    band = [(y, z) for z, y in back] + [(y, z) for z, y in inner[::-1]]
    p.prism(band, 'yz', -0.52, 0.52, sb)
    side = [(0.45, 0.14), (0.0, 0.14), (-0.29, -0.18), (-0.42, -0.58), (-0.35, -0.95), (-0.08, -1.15), (0.32, -1.16), (0.66, -1.02), (0.6, -0.55)]
    for xa, xb in ((-0.56, -0.52), (0.52, 0.56)): p.prism([(y, z) for z, y in side], 'yz', xa, xb, sb)
    p.box(-0.52, 0.52, 0.02, 0.14, -0.08, 0.45, sb)
    p.box(-0.53, 0.53, -1.06, -0.98, 0.5, 0.68, S(0x5a5d61, 0.5, 0.6))                 # cutting edge
    for i in range(5):
        x = -0.4 + i * 0.2
        p.prism([(-1.04, 0.58), (-0.97, 0.6), (-1.0, 0.86), (-1.04, 0.84)], 'yz', x - 0.045, x + 0.045, S(0x6b6e72, 0.45, 0.7))
    for x in (-0.18, 0.18): p.box(x - 0.03, x + 0.03, 0.1, 0.24, -0.12, 0.5, sb)
    p.extras['rig'] = json.dumps({'parent': 'exc_stick', 'at': [0, -2.95, 0.05], 'rest': [0.45, 0, 0], 'pins': {'bucketCyl': [0, 0.17, 0.4]}})
    return p

def exc_cyl(name, rod):
    p = P(name, bev=0.0, lod=(5.0, 0.7))
    if rod:
        p.cyl((0, 0, 0.05), (0, 0, 1.5), 0.045, s_chrome, 8)
        p.cyl((-0.05, 0, 0), (0.05, 0, 0), 0.07, s_dgr, 8)
    else:
        p.cyl((0, 0, 0.08), (0, 0, 1.45), 0.088, s_yel, 10)
        p.cyl((0, 0, 1.38), (0, 0, 1.47), 0.1, s_yel_d, 10)
        p.cyl((-0.06, 0, 0), (0.06, 0, 0), 0.08, s_dgr, 8)
        p.box(-0.05, 0.05, -0.05, 0.05, 0.0, 0.12, s_dgr)
    return p


# ------------------------------------------------------------------ trucks
def cab(p, hw, y0, y1, z0, z1, col, stripe=None):
    """Cab-over truck cab facing +z: body, windscreen, side windows, grille, bumper with lamps, mirrors, steps, sun visor."""
    sc = S(col, 0.35, 0.15)
    p.box(-hw, hw, y0, y1, z0, z1, sc, sd={'u': s_blk})
    yw = y0 + (y1 - y0) * 0.5
    p.box(-hw + 0.12, hw - 0.12, yw, y1 - 0.14, z1, z1 + 0.012, s_glass, bev=False)
    for sx in (-1, 1):
        xa, xb = (hw, hw + 0.012) if sx > 0 else (-hw - 0.012, -hw)
        p.box(xa, xb, yw, y1 - 0.18, z1 - 1.05, z1 - 0.12, s_glass, bev=False)
        p.box(xa, xb, yw + 0.05, y1 - 0.22, z0 + 0.12, z1 - 1.15, s_glass, bev=False) if z1 - z0 > 1.9 else None
        if stripe: p.box(xa, xb, y0 + 0.25, y0 + 0.4, z0 + 0.05, z1 - 0.05, S(stripe, 0.4, 0.1), bev=False)
        xm = sx * (hw + 0.24)
        p.cyl((sx * hw, y1 - 0.2, z1 - 0.15), (xm, y1 - 0.3, z1 + 0.02), 0.018, s_blk, 6)
        p.box(xm - 0.05, xm + 0.05, yw - 0.1, y1 - 0.25, z1 - 0.02, z1 + 0.08, s_blk)
        p.box(sx * hw - 0.22 if sx > 0 else -hw, sx * hw if sx > 0 else -hw + 0.22, y0 - 0.55, y0, z1 - 0.95, z1 - 0.35, s_blk)    # step well
        p.box(sx * (hw - 0.5) - 0.2, sx * (hw - 0.5) + 0.2, y0 + 0.02, y0 + 0.2, z1 + 0.0, z1 + 0.012, s_head, bev=False)  # head lamp in the cab front
    p.box(-0.85, 0.85, y0 + 0.25, yw - 0.12, z1, z1 + 0.012, s_blk, bev=False)
    for k in range(4): yy = y0 + 0.32 + k * 0.12; p.box(-0.8, 0.8, yy, yy + 0.035, z1 + 0.012, z1 + 0.03, S(0x6d7277, 0.4, 0.6))
    p.box(-hw + 0.06, hw - 0.06, y1 - 0.12, y1 - 0.06, z1 + 0.0, z1 + 0.16, s_blk)    # sun visor
    p.box(-hw, hw, y0 - 0.5, y0 - 0.02, z1 - 0.1, z1 + 0.12, S(0x55585d, 0.6, 0.2))   # bumper
    for sx in (-1, 1): p.box(sx * 0.72 - 0.18, sx * 0.72 + 0.18, y0 - 0.3, y0 - 0.17, z1 + 0.12, z1 + 0.13, s_lamp_o if False else s_head, bev=False)
    for x in (-0.5, -0.17, 0.17, 0.5): p.box(x - 0.06, x + 0.06, y1, y1 + 0.05, z1 - 0.12, z1 - 0.04, S(0xf0a020, 0.3))

def rear_lights(p, hw, y, z):
    for sx in (-1, 1): p.box(sx * (hw - 0.25) - 0.15, sx * (hw - 0.25) + 0.15, y, y + 0.12, z - 0.03, z, s_tail)

def mixer():
    """Three-axle concrete mixer truck (6x4): white cab, frame, water tank, drum stands, hopper, chute and ladder; the drum is its own node."""
    p = P('mixer', bev=0.02, lod=(5.0, 0.55))
    for sx in (-1, 1): p.box(sx * 0.42 - 0.05, sx * 0.42 + 0.05, 0.78, 1.08, -3.95, 3.9, s_blk)
    p.box(-0.42, 0.42, 0.85, 1.0, -3.9, -3.8, s_blk); p.box(-0.42, 0.42, 0.85, 1.0, 3.8, 3.9, s_blk)
    cab(p, 1.24, 1.12, 3.22, 2.42, 4.3, WHITE, stripe=ORANGE)
    for sx in (-1, 1):
        wheel(p, sx * 1.04, 0.53, 2.75, 0.53, 0.32, sx)
        for z in (-1.05, -2.4): wheel(p, sx * 1.04, 0.53, z, 0.53, 0.3, sx, twin=True)
        p.box(sx * 0.86 - 0.36 if sx > 0 else -1.22, sx * 0.86 + 0.36 if sx > 0 else -0.5, 1.12, 1.17, -3.05, -0.4, s_blk)      # rear mud guard
        p.box(sx * 1.2 - 0.03 if sx > 0 else -1.23, sx * 1.2 + 0.03 if sx > 0 else -1.17, 0.3, 1.12, -3.08, -3.02, s_blk)
        p.box(sx * 0.88 - 0.34, sx * 0.88 + 0.34, 1.08, 1.13, 2.15, 3.3, s_blk)
        for y in (0.55, 0.82): p.box(sx * 1.17 - 0.02, sx * 1.17 + 0.02, y, y + 0.05, -0.35, 2.15, s_steel)                       # side guard
    p.box(0.55, 1.12, 0.55, 1.05, 0.2, 1.4, S(0xc4c9cd, 0.3, 0.8))                       # fuel tank
    p.box(-1.12, -0.6, 0.6, 1.02, 0.5, 1.3, s_blk)                                       # battery box
    p.cyl((-0.82, 1.5, 2.05), (0.82, 1.5, 2.05), 0.3, s_white, 12)                       # water tank
    p.box(-0.62, 0.62, 1.05, 2.0, 1.15, 1.6, s_dgr)                                     # front drum stand
    p.cyl((0, 2.15, 1.05), (0, 2.15, 1.45), 0.36, s_dgr, 12)                            # gearbox
    for sx in (-1, 1):                                                                  # rear stand with rollers under the drum ring
        p.beam((sx * 0.55, 1.05, -2.15), (sx * 0.5, 1.95, -2.15), 0.14, 0.14, s_dgr)
        p.cyl((sx * 0.48, 1.98, -2.0), (sx * 0.48, 1.98, -2.35), 0.1, s_steel, 8)
    p.box(-0.6, 0.6, 1.05, 1.25, -2.25, -2.05, s_dgr)
    for sx in (-1, 1): p.beam((sx * 0.5, 1.05, -3.85), (sx * 0.55, 3.35, -3.95), 0.12, 0.12, s_dgr)
    p.lathe([(0.24, 3.3), (0.62, 3.95), (0.64, 4.0)], 12, S(0x5a5e63, 0.6, 0.4), at=(0, 0, -4.02), caps=(True, False))
    p.lathe([(0.6, 3.95), (0.22, 3.33)], 12, s_blk, at=(0, 0, -4.02), caps=(False, False))
    p.beam((0, 2.8, -4.1), (0, 2.15, -4.6), 0.5, 0.14, S(0x5a5e63, 0.6, 0.4))         # chute (stowed)
    for x in (-0.98, -0.66): p.beam((x, 0.6, -4.15), (x, 3.75, -4.15), 0.04, 0.05, s_steel)
    for k in range(10): yy = 0.75 + k * 0.31; p.cyl((-0.98, yy, -4.15), (-0.66, yy, -4.15), 0.016, s_steel, 5, caps=(False, False))
    p.box(-1.0, 1.0, 0.42, 0.58, -4.02, -3.92, S(WHITE, 0.5, 0.0, pr=('hazard', 'x', 'y', 0.0, 0.0), d=1.6))
    rear_lights(p, 1.0, 0.62, -3.92)
    p.extras['rig'] = json.dumps({'children': ['mixer_drum']})
    return p

def mixer_drum():
    """Mixer drum, origin at the front end on its axis, the drum runs toward -z; the truck tilts it (rest rx) and code spins it about local z.
    Three orange spiral bands on white make the turning visible."""
    p = P('mixer_drum', bev=0.0, lod=(5.0, 0.6))
    prof = [(0.36, 0.0), (0.62, 0.22), (0.88, 0.55), (1.06, 0.95), (1.14, 1.4), (1.15, 1.9), (1.15, 2.4), (1.14, 2.9), (1.08, 3.35), (0.98, 3.8), (0.85, 4.25), (0.68, 4.75), (0.52, 5.15), (0.44, 5.35)]
    n = 24; sw, so = S(0xf0f0ec, 0.4, 0.1, d=0.8), S(ORANGE, 0.45, 0.1, d=0.8)
    def sfn(i, k): return so if (k + i) % 8 in (0, 1, 2) else sw
    p.lathe(prof, n, sw, at=(0, 0, 0), axis=(0, 0, -1), u=(1, 0, 0), sfn=sfn, caps=(True, False), scap=S(0x4b4f54, 0.6, 0.3))
    p.lathe([(0.44, 5.35), (0.36, 5.33), (0.3, 5.0)], n, s_blk, axis=(0, 0, -1), u=(1, 0, 0), caps=(False, True))
    p.lathe([(1.07, 3.33), (1.12, 3.36), (1.12, 3.52), (1.03, 3.55)], n, s_steel, axis=(0, 0, -1), u=(1, 0, 0), caps=(False, False))
    p.extras['rig'] = json.dumps({'parent': 'mixer', 'at': [0, 2.15, 1.05], 'rest': [0.2, 0, 0], 'spin': 'z'})
    return p

def lorry():
    """Two-axle flatbed lorry with a folded loader crane behind the cab (brick and block deliveries)."""
    p = P('lorry', bev=0.02, lod=(5.0, 0.55))
    for sx in (-1, 1): p.box(sx * 0.42 - 0.05, sx * 0.42 + 0.05, 0.72, 0.98, -3.7, 3.7, s_blk)
    cab(p, 1.18, 1.02, 2.95, 2.4, 4.05, CABBLUE)
    for sx in (-1, 1):
        wheel(p, sx * 1.0, 0.48, 3.0, 0.48, 0.3, sx)
        wheel(p, sx * 1.0, 0.48, -1.6, 0.48, 0.28, sx, twin=True)
        p.box(sx * 0.86 - 0.36, sx * 0.86 + 0.36, 0.98, 1.0, 2.4, 3.55, s_blk)
        p.box(min(sx * 0.5, sx * 1.22), max(sx * 0.5, sx * 1.22), 1.0, 1.02, -2.25, -0.95, s_blk)
    p.box(0.55, 1.1, 0.5, 0.95, 0.4, 1.4, S(0xc4c9cd, 0.3, 0.8))
    p.box(-1.1, -0.6, 0.55, 0.95, 0.5, 1.2, s_blk)
    # crane: base, stabilisers, column, folded booms, cylinders
    scr = S(CRANE, 0.45, 0.15)
    p.box(-0.6, 0.6, 0.98, 1.4, 1.65, 2.3, scr)
    p.box(-1.24, 1.24, 1.0, 1.2, 1.78, 2.05, scr)
    for sx in (-1, 1): p.box(sx * 1.18 - 0.07, sx * 1.18 + 0.07, 0.55, 1.2, 1.84, 1.99, scr)
    p.box(-0.26, 0.26, 1.4, 2.5, 1.74, 2.22, scr)
    p.box(0.04, 0.3, 1.35, 2.85, 1.5, 1.74, scr); p.box(-0.3, -0.04, 1.4, 2.75, 1.5, 1.74, scr)
    p.cyl((0.17, 1.55, 1.52), (0.17, 2.6, 1.42), 0.06, s_chrome, 8); p.box(-0.1, 0.1, 2.85, 3.0, 1.52, 1.72, s_dgr)
    p.box(-0.08, 0.08, 1.05, 1.35, 1.48, 1.56, s_dgr)
    p.box(0.9, 1.22, 1.25, 1.6, 2.0, 2.15, s_dgr)                                       # control levers
    # bed: dark deck, aluminium drop sides with stakes, head board with a rack, tail board
    p.box(-1.24, 1.24, 0.98, 1.15, -3.75, 1.45, S(0x6b5a46, 0.85, 0.0), sd={'u': s_blk})
    sal = S(0xb6bbbf, 0.35, 0.7)
    for sx in (-1, 1):
        p.box(min(sx * 1.2, sx * 1.245), max(sx * 1.2, sx * 1.245), 1.15, 1.55, -3.75, 1.45, sal)
        for z in (-2.0, -0.25): p.box(min(sx * 1.245, sx * 1.265), max(sx * 1.245, sx * 1.265), 1.0, 1.55, z - 0.05, z + 0.05, sal)
    p.box(-1.24, 1.24, 1.15, 1.55, -3.75, -3.7, sal)
    p.box(-1.24, 1.24, 1.15, 2.25, 1.4, 1.45, sal)
    for x in (-0.8, -0.27, 0.27, 0.8): p.box(x - 0.025, x + 0.025, 1.15, 2.25, 1.45, 1.48, s_steel)
    p.box(-1.0, 1.0, 0.36, 0.5, -3.78, -3.7, S(WHITE, 0.5, 0.0, pr=('hazard', 'x', 'y', 0.0, 0.0), d=1.6))
    rear_lights(p, 1.0, 0.75, -3.75)
    p.extras['spots'] = json.dumps({'bed': {'y': 1.15, 'x': [-1.15, 1.15], 'z': [-3.65, 1.35]}, 'crane': [0, 2.5, 1.98]})
    return p

def silo():
    """Dry mortar silo about 22 m3: four legs with bracing, cone, cylinder, roof with a filter and a rail, cage ladder, fill pipe, mixer at the outlet."""
    p = P('silo', bev=0.015, lod=(5.0, 0.55))
    body, band = S(0xd4d8d8, 0.45, 0.3), S(TEAL, 0.5, 0.1)
    R = 1.25
    def side(k, n=20):                                                                   # faces toward +z carry the print
        a = 2 * PI * (k + 0.5) / n; return -math.sin(a) > 0.35
    pr = S(WHITE, 0.5, 0.1, pr=('silo', 'x', 'y', 0.0, 0.0), d=1.6)
    prof = [(0.22, 2.25), (R, 3.5), (R, 5.2), (R, 6.8), (R, 8.45), (0.4, 8.8)]
    def sfn(i, k): return pr if i in (2,) and side(k) else (band if i == 2 else body)
    p.lathe(prof, 20, body, sfn=sfn, scap=body)
    p.cbox(0, 0, 0.55, 0.45, 8.78, 9.2, S(0x9aa0a4, 0.5, 0.4))
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * 0.95, sz * 0.95
            p.box(x - 0.1, x + 0.1, 0.0, 3.95, z - 0.1, z + 0.1, s_galv, skip='u')
            p.box(x - 0.2, x + 0.2, 0.0, 0.02, z - 0.2, z + 0.2, s_galv, skip='u')
    for sx in (-1, 1):
        p.beam((sx * 0.95, 0.3, -0.95), (sx * 0.95, 2.3, 0.95), 0.06, 0.06, s_galv); p.beam((-0.95, 0.3, sx * 0.95), (0.95, 2.3, sx * 0.95), 0.06, 0.06, s_galv)
        p.box(-0.95, 0.95, 2.4, 2.5, sx * 0.95 - 0.06, sx * 0.95 + 0.06, s_galv); p.box(sx * 0.95 - 0.06, sx * 0.95 + 0.06, 2.4, 2.5, -0.95, 0.95, s_galv)
    p.box(-0.4, 0.4, 1.25, 1.85, -0.3, 0.45, S(0x7d8388, 0.5, 0.4))                       # mixer unit under the cone
    p.cyl((0, 1.85, 0), (0, 2.28, 0), 0.15, s_dgr, 8)
    p.cyl((0.4, 1.5, 0.3), (0.62, 1.5, 0.3), 0.14, S(0x2f5e86, 0.5, 0.3), 10)
    p.cyl((0, 1.4, 0.45), (0, 0.9, 1.1), 0.07, s_blk, 8)
    p.tube([(1.38, 0.9, 0.35), (1.38, 8.5, 0.35), (0.9, 8.85, 0.35)], 0.055, s_galv, 8)
    # cage ladder on -x side
    lx = -R - 0.25
    for z in (-0.22, 0.22): p.beam((lx, 2.5, z), (lx, 9.4, z), 0.05, 0.05, s_galv)
    for k in range(22): yy = 2.7 + k * 0.3; p.cyl((lx, yy, -0.22), (lx, yy, 0.22), 0.014, s_galv, 5, caps=(False, False))
    for k in range(7):
        yy = 4.4 + k * 0.8
        pts = [(lx + 0.0, yy, -0.32)] + [(lx - 0.35 * math.sin(a), yy, -0.35 * math.cos(a)) for a in np.linspace(0.2, PI - 0.2, 5)] + [(lx, yy, 0.32)]
        p.tube(pts, 0.014, s_galv, 5)
    ring = [(1.15 * math.cos(a), 8.75, 1.15 * math.sin(a)) for a in np.linspace(0, 2 * PI, 13)]
    for q in ring[:-1]: p.cyl(q, (q[0], q[1] + 1.0, q[2]), 0.02, s_galv, 5)
    p.tube([(q[0], 9.75, q[2]) for q in ring], 0.024, s_galv); p.tube([(q[0], 9.25, q[2]) for q in ring], 0.018, s_galv)
    return p


# ------------------------------------------------------------------ materials on pallets, rebar
def pallet(p, y=0.0, x=0.0, z=0.0, tint=0):
    """EUR pallet 1.2 x 0.8 x 0.144 m: 3 bottom boards, 9 blocks, 3 cross boards, 5 deck boards (x along 1.2 m)."""
    ws = [S(c, 0.88, 0.0) for c in ((0xc8a26b, 0xb58e58, 0xd0ae78) if tint == 0 else (0x9c8a6c, 0x8e7b5e, 0xa59476))]
    with p.at(x, y, z):
        for i, zz in enumerate((-0.3275, 0.0, 0.3275)):
            p.box(-0.6, 0.6, 0.0, 0.022, zz - 0.0725 if i != 1 else -0.05, zz + 0.0725 if i != 1 else 0.05, ws[i % 3], skip='u')
            for j, xx in enumerate((-0.5275, 0.0, 0.5275)):
                p.box(xx - 0.0725, xx + 0.0725, 0.022, 0.1, zz - 0.05, zz + 0.05, s_wood_d, skip='tu')
        for j, xx in enumerate((-0.5275, 0.0, 0.5275)): p.box(xx - 0.0725, xx + 0.0725, 0.1, 0.122, -0.4, 0.4, ws[(j + 1) % 3], skip='u')
        for i, (zz, w) in enumerate(((-0.3275, 0.145), (-0.1625, 0.1), (0.0, 0.145), (0.1625, 0.1), (0.3275, 0.145))):
            p.box(-0.6, 0.6, 0.122, 0.144, zz - w / 2, zz + w / 2, ws[i % 3], skip='u')

def pallet_load(name, cv_side, cv_top, hx, hz, h, film, base=WHITE):
    p = P(name, bev=0.008, lod=(4.0, 0.6))
    pallet(p)
    y0 = 0.144
    fs = lambda ax, cv: S(base, 0.35 if film else 0.85, 0.0, pr=(cv, ax[0], ax[1], 0.0, 0.0), d=1.6)
    p.box(-hx, hx, y0, y0 + h, -hz, hz, None, skip='u',
          sd={'f': fs(('x', 'y'), cv_side), 'b': fs(('-x', 'y'), cv_side), 'r': fs(('-z', 'y'), cv_side), 'l': fs(('z', 'y'), cv_side), 't': fs(('x', '-z'), cv_top)}, bev=True)
    st = S(0x2b2c2e, 0.6, 0.0)
    for zz in (-hz * 0.5, hz * 0.5):
        p.box(-hx - 0.006, hx + 0.006, y0, y0 + h + 0.006, zz - 0.012, zz + 0.012, st, skip='u', bev=False)
    return p

def pallet_stack():
    p = P('pallet_stack', bev=0.006, lod=(4.0, 0.5))
    for k in range(6): pallet(p, y=k * 0.144, x=0.015 * ((k * 7) % 3 - 1), z=0.012 * ((k * 5) % 3 - 1), tint=k % 2)
    return p

def pallet_bags():
    p = P('pallet_bags', bev=0.03, lod=(4.0, 0.5))
    pallet(p)
    cols = [S(c, 0.9, 0.0) for c in (0xb89f72, 0xa98f63, 0xbfa67a)]
    for layer in range(5):
        y = 0.144 + layer * 0.12
        for k in range(3):
            if layer % 2 == 0: p.box(-0.58, 0.58, y, y + 0.12, -0.39 + k * 0.26, -0.39 + k * 0.26 + 0.25, cols[(k + layer) % 3], skip='u')
            else: p.box(-0.59 + k * 0.4, -0.59 + k * 0.4 + 0.38, y, y + 0.12, -0.39, 0.39, cols[(k + layer + 1) % 3], skip='u')
    return p

def rebar():
    """Delivered rebar: about 30 bars of 6 m on three timber sleepers, a few loose on top."""
    p = P('rebar', bev=0.0, lod=(4.0, 0.5))
    for z in (-2.3, 0.0, 2.3): p.box(-0.7, 0.7, 0.0, 0.1, z - 0.05, z + 0.05, s_wood_d, skip='u')
    rng = np.random.default_rng(4)
    cols = [S(c, 0.8, 0.35) for c in (0x6c4430, 0x5e3a2a, 0x7a4c33)]
    k = 0
    for layer in range(3):
        n = 12 - layer * 3
        for i in range(n):
            x = -0.5 + (i + 0.5 * layer) * 0.08 + rng.uniform(-0.015, 0.015); y = 0.1 + layer * 0.028
            z0 = -3.0 + rng.uniform(-0.15, 0.15)
            p.box(x - 0.013, x + 0.013, y, y + 0.026, z0, z0 + 6.0, cols[k % 3], skip='u'); k += 1
    for a in (0.18, -0.25):
        with p.at(0.0, 0.2, 0.3, ry=a): p.box(-0.013, 0.013, 0.0, 0.026, -2.8, 2.8, cols[1])
    return p

def rebar_cage():
    """Prepared reinforcement cage 4 m x 0.45 x 0.45 m (eight bars, stirrups every 25 cm) on two sleepers, as on the Slovak site photos."""
    p = P('rebar_cage', bev=0.0, lod=(4.0, 0.45))
    for z in (-1.4, 1.4): p.box(-0.45, 0.45, 0.0, 0.1, z - 0.05, z + 0.05, s_wood_d, skip='u')
    sr = S(0x6a432f, 0.8, 0.35); h = 0.225; yc = 0.1 + h + 0.015
    for x, y in ((-h, -h), (h, -h), (h, h), (-h, h), (0, -h), (h, 0), (0, h), (-h, 0)):
        p.beam((x, yc + y, -2.0), (x, yc + y, 2.0), 0.02, 0.02, sr, bev=False)
    for k in range(17):
        z = -2.0 + k * 0.25; c = [(-h - 0.015, -h - 0.015), (h + 0.015, -h - 0.015), (h + 0.015, h + 0.015), (-h - 0.015, h + 0.015)]
        for a, b in zip(c, c[1:] + c[:1]): p.beam((a[0], yc + a[1], z), (b[0], yc + b[1], z), 0.012, 0.012, sr, bev=False)
    return p


# ------------------------------------------------------------------ small props
def toilet():
    p = P('toilet', bev=0.02, lod=(4.0, 0.6))
    sw, sdoor = S(0x9fb0ba, 0.55, 0.0), S(0x2d62a3, 0.5, 0.0)
    p.box(-0.6, 0.6, 0.0, 0.08, -0.62, 0.62, s_dgr, skip='u')
    p.box(-0.55, 0.55, 0.08, 2.15, -0.57, 0.57, sw)
    for x in (-0.33, 0.0, 0.33):
        p.box(x - 0.04, x + 0.04, 0.25, 1.95, -0.585, -0.57, sw);
    for z in (-0.3, 0.05, 0.38): p.box(-0.565, -0.55, 0.25, 1.95, z - 0.04, z + 0.04, sw); p.box(0.55, 0.565, 0.25, 1.95, z - 0.04, z + 0.04, sw)
    p.box(-0.52, 0.52, 0.1, 2.12, 0.57, 0.585, sdoor)
    p.box(-0.46, 0.46, 0.12, 2.08, 0.585, 0.6, sdoor)
    for x in (-0.2, 0.2): p.box(x - 0.05, x + 0.05, 0.3, 1.85, 0.6, 0.612, sdoor)
    p.box(0.3, 0.4, 1.0, 1.15, 0.6, 0.63, s_steel); p.box(0.31, 0.39, 1.18, 1.23, 0.6, 0.625, S(0x2f9a4a, 0.4))
    p.box(-0.13, 0.13, 1.75, 1.92, 0.6, 0.606, S(WHITE, 0.4, 0.0, pr=('wc', 'x', 'y', 0.0, 0.0), d=4.0), bev=False)
    for y in (0.3, 1.85): p.box(-0.53, -0.47, y, y + 0.1, 0.6, 0.62, s_dgr)
    for z in (-0.25, 0.25): p.box(-0.566, -0.55, 1.9, 2.05, z - 0.12, z + 0.12, s_blk)
    # roof: translucent white hipped lid
    p.box(-0.6, 0.6, 2.15, 2.2, -0.62, 0.62, S(0xebebe4, 0.4))
    p.shell(); a, b = (0.6, 0.62), (0.36, 0.38); y0, y1 = 2.2, 2.32; sr = S(0xf0f0ea, 0.35, 0.0)
    lo = [(-a[0], y0, -a[1]), (a[0], y0, -a[1]), (a[0], y0, a[1]), (-a[0], y0, a[1])]; hi = [(-b[0], y1, -b[1]), (b[0], y1, -b[1]), (b[0], y1, b[1]), (-b[0], y1, b[1])]
    for k in range(4): p.face([lo[k], hi[k], hi[(k + 1) % 4], lo[(k + 1) % 4]], sr, own=False)
    p.face(hi[::-1], sr, own=False)
    p.cyl((0.38, 1.6, -0.62), (0.38, 2.5, -0.62), 0.05, s_dgr, 8)
    p.extras['spots'] = json.dumps({'door': [0, 0, 1.05]})
    return p

def barrier():
    """Red-white traffic barrier board on two posts in black rubber feet, with a warning lamp."""
    p = P('barrier', bev=0.01, lod=(4.0, 0.6))
    for x in (-0.85, 0.85):
        p.box(x - 0.18, x + 0.18, 0.0, 0.07, -0.38, 0.38, S(0x202124, 0.95), skip='u')
        p.box(x - 0.06, x + 0.06, 0.07, 0.13, -0.06, 0.06, S(0x202124, 0.95))
        p.cyl((x, 0.1, 0), (x, 1.04, 0), 0.022, s_galv, 6)
    fr = S(WHITE, 0.45, 0.0, pr=('stripes', 'x', 'y', 0.0, 0.0), d=1.8); bk = S(WHITE, 0.45, 0.0, pr=('stripes', '-x', 'y', 0.0, 0.0), d=1.2)
    p.box(-1.0, 1.0, 0.78, 1.03, 0.025, 0.05, s_white, sd={'f': fr, 'b': bk})
    p.box(-0.93, -0.77, 1.03, 1.12, -0.05, 0.05, s_dgr)
    p.cyl((-0.85, 1.12, 0), (-0.85, 1.3, 0), 0.07, s_lamp_o, 10)
    return p

def cone():
    p = P('cone', bev=0.006, lod=(4.0, 0.7))
    p.box(-0.19, 0.19, 0.0, 0.035, -0.19, 0.19, S(0x1c1d1f, 0.95), skip='u')
    so, sw = S(0xf05a1a, 0.55, 0.0), S(0xf2f2ee, 0.3, 0.0)
    prof = [(0.155, 0.035), (0.13, 0.13), (0.11, 0.2), (0.095, 0.25), (0.075, 0.32), (0.06, 0.37), (0.035, 0.46), (0.028, 0.5)]
    def sfn(i, k): return sw if i in (1, 4) else so
    p.lathe(prof, 12, so, sfn=sfn, caps=(False, True))
    return p

def barrow():
    """Wheelbarrow: green steel tray, black tube frame, legs, handles with grips, pneumatic wheel at the front (+z)."""
    p = P('barrow', bev=0.005, lod=(4.0, 0.6))
    st, sf = S(0x2f6b40, 0.45, 0.3), S(0x232427, 0.6, 0.4)
    p.shell(); ob = [(-0.27, 0.4, -0.3), (0.27, 0.4, -0.3), (0.27, 0.4, 0.28), (-0.27, 0.4, 0.28)]
    ot = [(-0.36, 0.66, -0.52), (0.36, 0.66, -0.52), (0.36, 0.66, 0.62), (-0.36, 0.66, 0.62)]
    ib = [(-0.25, 0.42, -0.28), (0.25, 0.42, -0.28), (0.25, 0.42, 0.25), (-0.25, 0.42, 0.25)]
    it = [(-0.34, 0.66, -0.5), (0.34, 0.66, -0.5), (0.34, 0.66, 0.59), (-0.34, 0.66, 0.59)]
    p.face(ob, st, own=False)                                                            # bottom (seen from below)
    for k in range(4): p.face([ob[(k + 1) % 4], ob[k], ot[k], ot[(k + 1) % 4]], st, own=False)
    p.face(ib[::-1], st, own=False)
    for k in range(4): p.face([ib[k], ib[(k + 1) % 4], it[(k + 1) % 4], it[k]], st, own=False)
    for k in range(4): p.face([ot[k], it[k], it[(k + 1) % 4], ot[(k + 1) % 4]], st, own=False)
    for sx in (-1, 1):
        p.tube([(sx * 0.22, 0.2, 0.62), (sx * 0.24, 0.38, 0.25), (sx * 0.25, 0.38, -0.32), (sx * 0.29, 0.6, -1.02)], 0.018, sf)
        p.cyl((sx * 0.29, 0.6, -1.0), (sx * 0.3, 0.66, -1.2), 0.024, s_blk, 6)
        p.tube([(sx * 0.22, 0.38, -0.15), (sx * 0.24, 0.0, -0.35)], 0.016, sf)
        p.box(sx * 0.24 - 0.03, sx * 0.24 + 0.03, 0.0, 0.03, -0.42, -0.28, sf)
    wheel(p, 0.0, 0.2, 0.62, 0.2, 0.08, 1, rim=S(0xd9a520, 0.5, 0.3))
    p.cyl((-0.23, 0.2, 0.62), (0.23, 0.2, 0.62), 0.012, sf, 5)
    return p

def light_tower():
    """Mobile LED light tower on a two-wheel trailer: generator housing, drawbar, four outriggers, three-stage mast 8 m, four lamps facing +z."""
    p = P('light_tower', bev=0.015, lod=(5.0, 0.55))
    sb, sst = S(0xe6e6e0, 0.45, 0.1), S(ORANGE, 0.45, 0.0)
    p.box(-0.62, 0.62, 0.55, 1.75, -1.15, 1.0, sb)
    p.box(-0.63, 0.63, 1.48, 1.58, -1.16, 1.01, sst)
    for sx in (-1, 1):
        x0, x1 = (0.62, 0.635) if sx > 0 else (-0.635, -0.62)
        p.box(x0, x1, 0.75, 1.3, -0.85, 0.1, S(0x46494d, 0.6, 0.3)); p.box(x0, x1, 0.75, 1.3, 0.25, 0.8, S(0x46494d, 0.6, 0.3))
        wheel(p, sx * 0.76, 0.32, -0.1, 0.32, 0.18, sx)
        p.box(sx * 0.66 - 0.0 if sx > 0 else -0.88, sx * 0.88 if sx > 0 else -0.66, 0.68, 0.72, -0.5, 0.3, s_blk)
        for sz in (-1, 1):
            a = (sx * 0.5, 0.62, sz * 0.9 if sz < 0 else 0.85); b = (sx * 1.6, 0.25, sz * 1.5 if sz < 0 else 1.45)
            p.beam(a, b, 0.08, 0.08, s_dgr); p.cyl((b[0], 0.0, b[2]), (b[0], 0.3, b[2]), 0.035, s_dgr, 6); p.box(b[0] - 0.1, b[0] + 0.1, 0.0, 0.02, b[2] - 0.1, b[2] + 0.1, s_dgr, skip='u')
    for sx in (-1, 1): p.beam((sx * 0.45, 0.62, 0.95), (0.0, 0.58, 2.05), 0.07, 0.07, s_dgr)
    p.box(-0.08, 0.08, 0.5, 0.66, 2.0, 2.3, s_dgr); p.cyl((0.0, 0.08, 1.75), (0.0, 0.55, 1.75), 0.03, s_dgr, 6); p.cyl((-0.05, 0.08, 1.75), (0.05, 0.08, 1.75), 0.08, s_tyre, 8)
    zm = -0.85
    p.cbox(0, zm, 0.22, 0.22, 1.75, 4.6, s_galv); p.cbox(0, zm, 0.17, 0.17, 4.5, 6.6, s_galv); p.cbox(0, zm, 0.13, 0.13, 6.5, 8.0, s_galv)
    p.box(-0.95, 0.95, 8.0, 8.08, zm - 0.05, zm + 0.05, s_dgr)
    for x in (-0.72, -0.24, 0.24, 0.72):
        with p.at(x, 7.88, zm + 0.12, rx=0.45):
            p.box(-0.21, 0.21, -0.17, 0.17, -0.06, 0.04, s_dgr, sd={'f': s_lamp_w})
            p.box(-0.22, 0.22, -0.18, 0.18, -0.1, -0.06, s_dgr)
        p.cyl((x, 8.0, zm), (x, 7.92, zm + 0.08), 0.02, s_dgr, 5)
    p.cyl((0.12, 1.75, zm + 0.15), (0.12, 8.0, zm + 0.12), 0.012, s_blk, 5)
    p.extras['spots'] = json.dumps({'lamps': [0, 7.9, zm + 0.15], 'aim': 0.45})
    return p

def skip_bin():
    """Open waste skip (about 7 m3) with rubble, orange steel with ribs and lifting lugs."""
    p = P('skip', bev=0.012, lod=(4.0, 0.55))
    so = S(0xc8761f, 0.65, 0.35); si = S(0x8e5a26, 0.85, 0.3)
    L0, L1, W, H = 1.5, 1.95, 0.85, 1.25                                                   # half lengths bottom/top, half width, height
    ob = [(-L0, 0.06, -W), (L0, 0.06, -W), (L0, 0.06, W), (-L0, 0.06, W)]; ot = [(-L1, H, -W), (L1, H, -W), (L1, H, W), (-L1, H, W)]
    ib = [(-L0 + 0.04, 0.1, -W + 0.04), (L0 - 0.04, 0.1, -W + 0.04), (L0 - 0.04, 0.1, W - 0.04), (-L0 + 0.04, 0.1, W - 0.04)]
    it = [(-L1 + 0.04, H, -W + 0.04), (L1 - 0.04, H, -W + 0.04), (L1 - 0.04, H, W - 0.04), (-L1 + 0.04, H, W - 0.04)]
    p.shell(); p.face(ob, so, own=False)
    for k in range(4): p.face([ob[(k + 1) % 4], ob[k], ot[k], ot[(k + 1) % 4]], so, own=False)
    for k in range(4): p.face([ib[k], ib[(k + 1) % 4], it[(k + 1) % 4], it[k]], si, own=False)
    for k in range(4): p.face([ot[k], it[k], it[(k + 1) % 4], ot[(k + 1) % 4]], so, own=False)
    for x in (-1.0, -0.33, 0.33, 1.0):
        for sz in (-1, 1): p.box(x - 0.05, x + 0.05, 0.06, H - 0.05, sz * W - 0.04 if sz > 0 else -W - 0.04, sz * W + 0.04 if sz > 0 else -W + 0.04, so)
    for sx in (-1, 1): p.cyl((sx * 1.55, 1.0, -W - 0.12), (sx * 1.55, 1.0, W + 0.12), 0.05, s_dgr, 8)
    p.box(-1.35, 1.35, 0.0, 0.08, -0.6, -0.4, s_dgr, skip='u'); p.box(-1.35, 1.35, 0.0, 0.08, 0.4, 0.6, s_dgr, skip='u')
    # rubble: a bumpy surface under the rim
    rng = np.random.default_rng(7); nx, nz = 7, 4
    def X(i): return -L1 + 0.1 + (2 * L1 - 0.2) * i / nx
    def Z(j): return -W + 0.08 + (2 * W - 0.16) * j / nz
    hgt = [[H - 0.25 + rng.uniform(-0.12, 0.12) for j in range(nz + 1)] for i in range(nx + 1)]
    rc = [S(c, 0.95, 0.0) for c in (0x8b847a, 0x7a6f62, 0x9c9488, 0xa0563a, 0x6d6a66)]
    p.shell()
    for i in range(nx):
        for j in range(nz):
            p.face([(X(i), hgt[i][j], Z(j)), (X(i), hgt[i][j + 1], Z(j + 1)), (X(i + 1), hgt[i + 1][j + 1], Z(j + 1)), (X(i + 1), hgt[i + 1][j], Z(j))], rc[(i * 3 + j * 7) % 5], False, own=False)
    return p


# ------------------------------------------------------------------ figure gear (vertex colours, js/people/figure.ts frame)
def figure_gear():
    """Hard hat and hi-vis vest in the frame of js/people/figure.ts (origin at the feet, head sphere r 0.125 at y 1.18, torso 0.30 x 0.44 x 0.17 at y 0.79),
    so a builder appends them to a figure as they are (limb 0). The hat is white (tint it), the vest fluorescent yellow with two silver bands."""
    out = []
    def mk(name, faces):
        me = bpy.data.meshes.new(name); vs = []; fs = []; cs = []
        for pts, c in faces:
            fs.append([len(vs) + i for i in range(len(pts))]); vs += [(x, -z, y) for x, y, z in pts]; cs.append(c)
        me.from_pydata(vs, [], fs); me.update()
        ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        for poly, c in zip(me.polygons, cs):
            lin = srgb(c)
            for li in poly.loop_indices: ca.data[li].color = lin
        ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bm.to_mesh(me); bm.free()
        for poly in me.polygons: poly.use_smooth = True
        me.set_sharp_from_angle(angle=math.radians(50))
        out.append(ob); return ob
    # hard hat: dome over the hair cap (r 0.138), a ridge, a peak at the front (+z), a rim
    n = 14; F = []
    WH, RIM = 0xf2f2ee, 0xd8d8d2
    prof = [(0.162, 1.2), (0.158, 1.23), (0.15, 1.27), (0.132, 1.31), (0.1, 1.345), (0.055, 1.365), (0.0, 1.37)]
    def ringp(r, y, k): a = 2 * PI * k / n; return (r * math.sin(a), y, r * math.cos(a))
    for i in range(len(prof) - 1):
        for k in range(n):
            (r0, y0), (r1, y1) = prof[i], prof[i + 1]
            F.append(([ringp(r0, y0, k), ringp(r0, y0, k + 1), ringp(r1, y1, k + 1), ringp(r1, y1, k)], WH))
    for k in range(n):                                                               # rim band under the dome edge, and the inner face (seen from below)
        F.append(([ringp(0.166, 1.19, k), ringp(0.166, 1.19, k + 1), ringp(0.162, 1.2, k + 1), ringp(0.162, 1.2, k)], RIM))
        F.append(([ringp(0.166, 1.19, k + 1), ringp(0.166, 1.19, k), ringp(0.14, 1.2, k), ringp(0.14, 1.2, k + 1)], 0x9a9a94))
    # peak: a flat wedge at the front
    pk = [(-0.11, 1.205, 0.14), (0.11, 1.205, 0.14), (0.07, 1.195, 0.225), (-0.07, 1.195, 0.225)]
    F.append((pk[::-1], WH)); F.append(([(x, y - 0.012, z) for x, y, z in pk], RIM))
    for a, b in zip(pk, pk[1:] + pk[:1]): F.append(([a, (a[0], a[1] - 0.012, a[2]), (b[0], b[1] - 0.012, b[2]), b][::-1], RIM))
    # ridge along the top
    rz = [(0.0, 1.37, -0.06), (0.0, 1.36, 0.06), (0.0, 1.3, 0.14)]
    for (x0, y0, z0), (x1, y1, z1) in zip(rz, rz[1:]):
        F.append(([(-0.012, y0 + 0.012, z0), (0.012, y0 + 0.012, z0), (0.012, y1 + 0.012, z1), (-0.012, y1 + 0.012, z1)][::-1], WH))
    mk('hardhat', F)
    # vest: a ring round the torso (x 0.158, z 0.1), y 0.62 - 1.0, two reflective bands, open at the arms' sides above 0.9; shoulder straps
    V = []
    YL, SIL = 0xd9f23a, 0xc5c9cc
    ys = [(0.62, YL), (0.7, SIL), (0.75, YL), (0.83, SIL), (0.88, YL), (1.0, None)]
    hx, hz = 0.158, 0.1
    c = [(-hx, -hz), (hx, -hz), (hx, hz), (-hx, hz)]                                  # going round seen from above
    for (y0, col), (y1, _) in zip(ys, ys[1:]):
        for k in range(4):
            (xa, za), (xb, zb) = c[k], c[(k + 1) % 4]
            V.append(([(xa, y0, za), (xa, y1, za), (xb, y1, zb), (xb, y0, zb)], col))
        for k in range(4):                                                            # inside faces, darker
            (xa, za), (xb, zb) = c[k], c[(k + 1) % 4]
            V.append(([(xa * 0.96, y0, za * 0.9), (xb * 0.96, y0, zb * 0.9), (xb * 0.96, y1, zb * 0.9), (xa * 0.96, y1, za * 0.9)], 0x9fb02a))
    for sx in (-1, 1):
        x0, x1 = sorted((sx * 0.06, sx * 0.15))
        V.append(([(x0, 1.02, -hz), (x0, 1.02, hz), (x1, 1.02, hz), (x1, 1.02, -hz)], YL))
        V.append(([(x0, 1.0, hz), (x0, 1.02, hz), (x1, 1.02, hz), (x1, 1.0, hz)][::-1], YL))
        V.append(([(x0, 1.0, -hz), (x0, 1.02, -hz), (x1, 1.02, -hz), (x1, 1.0, -hz)], YL))
    mk('vest', V)
    return out


# ------------------------------------------------------------------ canvases (prints)
def rgb(h): return np.array([(h >> s & 255) / 255 for s in (16, 8, 0)])

def text_mask(s, px_h=160):
    """Render `s` in Blender's default font to a mask. Returns (mask, font units per pixel); baseline at row int(0.25 / fu_per_px) from the bottom."""
    sc = bpy.context.scene
    cu = bpy.data.curves.new('txt', 'FONT'); cu.body = s; cu.align_x = 'CENTER'; cu.align_y = 'BOTTOM_BASELINE'; cu.size = 1.0
    ob = bpy.data.objects.new('txt', cu); sc.collection.objects.link(ob); ob.location = (0, 0, -500)
    mat = bpy.data.materials.new('txtm'); mat.use_nodes = True; nt = mat.node_tree
    for nd in list(nt.nodes): nt.nodes.remove(nd)
    e = nt.nodes.new('ShaderNodeEmission'); o_ = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], o_.inputs[0]); e.inputs[0].default_value = (1, 1, 1, 1)
    cu.materials.append(mat)
    bpy.context.view_layer.update()
    xs = [v[0] for v in ob.bound_box]; w = (max(xs) - min(xs)) + 0.2; h = 1.25
    cam = bpy.data.objects.new('tcam', bpy.data.cameras.new('tcam')); sc.collection.objects.link(cam)
    cam.data.type = 'ORTHO'; cam.data.sensor_fit = 'VERTICAL'; cam.data.ortho_scale = h; cam.location = ((max(xs) + min(xs)) / 2, -0.25 + h / 2, -495); cam.rotation_euler = (0, 0, 0); cam.data.clip_end = 20
    old_cam = sc.camera; sc.camera = cam
    if not sc.world: sc.world = bpy.data.worlds.new('tw')
    sc.world.use_nodes = True; sc.world.node_tree.nodes['Background'].inputs['Color'].default_value = (0, 0, 0, 1)
    sc.render.engine = 'BLENDER_EEVEE'; sc.view_settings.view_transform = 'Standard'
    sc.render.resolution_x = int(round(px_h * w / h)); sc.render.resolution_y = px_h; sc.render.resolution_percentage = 100
    path = os.path.join(WORK, 'txt.png'); sc.render.filepath = path; sc.render.image_settings.file_format = 'PNG'
    hidden = [o for o in sc.objects if o not in (ob, cam) and not o.hide_render]
    for o in hidden: o.hide_render = True
    bpy.ops.render.render(write_still=True)
    for o in hidden: o.hide_render = False
    im = bpy.data.images.load(path); a = np.array(im.pixels[:], dtype=np.float32).reshape(im.size[1], im.size[0], 4)[..., 0]
    bpy.data.images.remove(im); bpy.data.objects.remove(ob); bpy.data.objects.remove(cam); sc.camera = old_cam
    return np.clip(a, 0, 1), h / px_h

class Canvas:
    """A painted projection: u along one axis, v up, `ppm` pixels per metre. Row 0 is the bottom (Blender image order)."""
    def __init__(self, u0, u1, v0, v1, ppm, base, repeat=False):
        self.u0, self.v0, self.ppm, self.repeat = u0, v0, ppm, repeat
        self.w, self.h = int(round((u1 - u0) * ppm)), int(round((v1 - v0) * ppm)); self.u1 = u0 + self.w / ppm; self.v1 = v0 + self.h / ppm
        self.U = u0 + (np.arange(self.w) + 0.5) / ppm; self.V = v0 + (np.arange(self.h) + 0.5) / ppm
        self.col = np.tile(rgb(base), (self.h, self.w, 1))
    def grid(self): return np.meshgrid(self.U, self.V)
    def paint(self, mask, col):
        mask = mask.astype(float)[..., None] if mask.dtype == bool else np.clip(mask, 0, 1)[..., None]
        c = rgb(col) if isinstance(col, int) else col
        self.col = self.col * (1 - mask) + c * mask
    def soft(self, d): return np.clip(0.5 - d * self.ppm / 1.4, 0, 1)
    def rect(self, u0, u1, v0, v1, r=0.0):
        U, V = self.grid(); cu, cv = (u0 + u1) / 2, (v0 + v1) / 2; hu, hv = abs(u1 - u0) / 2, abs(v1 - v0) / 2
        qx, qy = np.abs(U - cu) - hu + r, np.abs(V - cv) - hv + r
        d = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r
        return self.soft(d)
    def circle(self, uc, vc, r): U, V = self.grid(); return self.soft(np.hypot(U - uc, V - vc) - r)
    def text(self, s, uc, vb, cap, col, condense=1.0, align='c'):
        mask, fu = text_mask(s); scale = cap / 0.72
        mh, mw = mask.shape; mpv = fu * scale; mpu = fu * scale * condense
        width = mw * mpu; ul = uc - width / 2 if align == 'c' else (uc - width if align == 'r' else uc); vbot = vb - 0.25 * scale
        U, V = self.grid(); acc = np.zeros(U.shape)
        for du in (-0.25, 0.25):
            for dv in (-0.25, 0.25):
                jx = ((U + du / self.ppm - ul) / mpu).astype(int); jy = ((V + dv / self.ppm - vbot) / mpv).astype(int)
                good = (jx >= 0) & (jx < mw) & (jy >= 0) & (jy < mh)
                acc += np.where(good, mask[np.clip(jy, 0, mh - 1), np.clip(jx, 0, mw - 1)], 0) / 4
        self.paint(acc, col)
    def noise(self, amp, cells, seed):
        rng = np.random.default_rng(seed); g = rng.random((cells + 1, cells + 1))
        U, V = self.grid(); fu = (U - self.u0) / (self.u1 - self.u0) * cells; fv = (V - self.v0) / (self.v1 - self.v0) * cells
        i, j = np.clip(fu.astype(int), 0, cells - 1), np.clip(fv.astype(int), 0, cells - 1); a, b = fu - i, fv - j
        a, b = a * a * (3 - 2 * a), b * b * (3 - 2 * b)
        n = g[j, i] * (1 - a) * (1 - b) + g[j, i + 1] * a * (1 - b) + g[j + 1, i] * (1 - a) * b + g[j + 1, i + 1] * a * b
        self.col *= (1 - amp + 2 * amp * n)[..., None]

def logo(cv, u, v, s):
    """Our developer's mark: three offset stacked blocks (amber, white, amber)."""
    for k, (du, col) in enumerate(((0.0, AMBER), (0.12, 0xffffff), (-0.06, AMBER))):
        cv.paint(cv.rect(u + du * s, u + (du + 0.5) * s, v + k * 0.2 * s, v + (k * 0.2 + 0.17) * s, 0.01 * s), col)

def paint_canvases():
    C = {}
    # hoarding banner, 6 m over three panels (u 0-6), v 0.16-2.15
    b = Canvas(0.0, 6.0, 0.16, 2.15, 150, TEAL)
    U, V = b.grid()
    b.paint(b.rect(-1, 7, 0.16, 0.36), AMBER); b.paint(b.rect(-1, 7, 0.36, 0.385), 0xffffff)
    for u in np.arange(0.2, 6.0, 0.5): b.paint(b.circle(u, 2.08, 0.016), 0x9aa6a8); b.paint(b.circle(u, 0.23, 0.016), 0x9aa6a8)   # eyelets
    logo(b, 0.3, 1.0, 1.6)
    b.text('SKYLINE', 1.15, 1.25, 0.32, 0xffffff, condense=1.0); b.text('development', 1.15, 0.98, 0.11, AMBER)
    # future tower picture on the second panel: sky, a stack of floors with lit windows, crane
    sky = np.clip((V - 0.4) / 1.7, 0, 1)[..., None]; pic = b.rect(2.25, 3.75, 0.5, 1.98, 0.04)
    b.paint(pic, (rgb(0xf6d7a4) * (1 - sky) + rgb(0x8fc0d8) * sky))
    b.paint(b.rect(2.25, 3.75, 0.5, 0.66), 0x5f7f66)
    for k in range(9):
        y0 = 0.66 + k * 0.13; off = 0.03 * ((k % 3) - 1)
        b.paint(b.rect(2.78 + off, 3.22 + off, y0, y0 + 0.12, 0.004), 0xe8e4da if k % 2 == 0 else 0xdcd6c9)
        for wx in np.arange(2.82 + off, 3.2 + off, 0.075): b.paint(b.rect(wx, wx + 0.045, y0 + 0.03, y0 + 0.09), 0x34576a if (k + int(wx * 40)) % 4 else 0xf2c46a)
    b.paint(b.rect(2.95, 3.05, 1.83, 1.9, 0.004), AMBER)
    b.paint(b.rect(2.4, 2.43, 0.66, 1.95), 0xd9a12c); b.paint(b.rect(2.3, 3.6, 1.92, 1.95), 0xd9a12c)
    b.text('TU STAVIAME', 5.0, 1.55, 0.22, 0xffffff, condense=0.9)
    b.text('BYTY · KANCELÁRIE · OBCHODY', 5.0, 1.2, 0.085, AMBER, condense=0.9)
    b.text('Dokončenie 2028', 5.0, 0.88, 0.11, 0xffffff)
    b.noise(0.05, 24, 3); C['banner'] = b
    d = Canvas(0.0, 2.0, 0.16, 2.15, 100, TEAL); logo(d, 0.2, 1.65, 0.8); d.text('SKYLINE', 1.05, 1.7, 0.16, 0xffffff)
    d.paint(d.rect(-1, 3, 0.16, 0.36), AMBER); d.paint(d.rect(-1, 3, 0.36, 0.38), 0xffffff); d.noise(0.05, 8, 4); C['banner_d'] = d
    # cabin walls: ribbed sandwich panels, tiling 1 m in u
    for key, base in (('ribs_w', 0xe9eae6), ('ribs_g', 0xc9cdcd)):
        r = Canvas(0.0, 1.0, 0.0, 2.6, 64, base, repeat=True); U, V = r.grid()
        ph = (U % 0.25) / 0.25
        r.col *= (1 - 0.1 * np.clip(1 - np.abs(ph - 0.1) / 0.04, 0, 1) + 0.06 * np.clip(1 - np.abs(ph - 0.16) / 0.04, 0, 1))[..., None]
        r.col *= (1 - 0.14 * np.clip(1 - (V - 0.2) / 0.5, 0, 1))[..., None]                 # splash grime at the foot
        C[key] = r
    for key, s in (('sign_office', 'KANCELÁRIA STAVBY'), ('sign_changing', 'ŠATŇA')):
        t = Canvas(0.0, 0.42, 0.0, 0.12, 500, 0xffffff); t.paint(t.rect(0.005, 0.415, 0.005, 0.115, 0.01) * 0 + (1 - t.rect(0.008, 0.412, 0.008, 0.112, 0.01)), 0x24508f)
        t.text(s, 0.21, 0.035, 0.05 if len(s) > 8 else 0.065, 0x1c2b40, condense=0.85); C[key] = t
    # barrier stripes, 2 m board, 45 degree red and white
    st = Canvas(-1.0, 1.0, 0.78, 1.03, 140, 0xffffff); U, V = st.grid()
    st.paint(((U + V) % 0.3) < 0.15, RED); C['stripes'] = st
    hz = Canvas(-1.0, 1.0, 0.3, 0.6, 120, 0xf2c12e, repeat=False); U, V = hz.grid(); hz.paint(((U - V) % 0.2) < 0.1, 0x1b1b1b); C['hazard'] = hz
    # clay block stack (blocks 0.25 x 0.24, joints), top face with hollow cells
    cl = Canvas(0.0, 1.0, 0.0, 1.0, 128, 0xb45f3b, repeat=True); U, V = cl.grid()
    cl.noise(0.08, 8, 5)
    jx = np.minimum(U % 0.25, 0.25 - U % 0.25) < 0.006; jy = (np.minimum((V - 0.144) % 0.24, 0.24 - (V - 0.144) % 0.24) < 0.006)
    cl.paint(jx | jy, 0x7a3b25); cl.paint(((U % 0.25) > 0.02) & ((U % 0.25) < 0.23) & ((((V - 0.144) % 0.24)) > 0.03) & ((((V - 0.144) % 0.24)) < 0.21) & (((U * 40).astype(int) % 2) == 0), 0x9e5133)
    cl.col = cl.col * 0.92 + 0.08 * rgb(0xd7d7d2); C['clay'] = cl
    ct = Canvas(0.0, 1.0, 0.0, 1.0, 128, 0xb45f3b, repeat=True); U, V = ct.grid()
    holes = (((U % 0.035) > 0.012) & ((V % 0.03) > 0.012)); ct.paint(holes, 0x5a2a1a)
    ct.paint((np.minimum(U % 0.25, 0.25 - U % 0.25) < 0.006) | (np.minimum(V % 0.375, 0.375 - V % 0.375) < 0.006), 0x7a3b25)
    ct.col = ct.col * 0.9 + 0.1 * rgb(0xd7d7d2); C['clay_top'] = ct
    ac = Canvas(0.0, 1.2, 0.0, 1.2, 110, 0xe4e2db, repeat=True); U, V = ac.grid(); ac.noise(0.04, 10, 6)
    row = ((V - 0.144) / 0.25).astype(int); off = (row % 2) * 0.3
    ac.paint((np.minimum((U + off) % 0.6, 0.6 - (U + off) % 0.6) < 0.004) | (np.minimum((V - 0.144) % 0.25, 0.25 - (V - 0.144) % 0.25) < 0.004), 0xb6b3aa)
    ac.col = ac.col * 0.95 + 0.05 * rgb(0xffffff); C['aac'] = ac
    at = Canvas(0.0, 1.2, 0.0, 1.2, 110, 0xe4e2db, repeat=True); U, V = at.grid(); at.noise(0.04, 10, 7)
    at.paint((np.minimum(U % 0.6, 0.6 - U % 0.6) < 0.004) | (np.minimum(V % 0.2, 0.2 - V % 0.2) < 0.004), 0xb6b3aa); C['aac_top'] = at
    # gate sign: mandatory hard hat (blue disc), no entry text
    g = Canvas(0.95, 1.95, 1.05, 1.65, 300, 0xffffff)
    g.paint(g.rect(0.97, 1.93, 1.07, 1.63, 0.01) * 0 + (1 - g.rect(0.975, 1.925, 1.075, 1.625, 0.01)), 0xc42127)
    g.paint(g.circle(1.17, 1.35, 0.17), 0x1f5aa6)
    g.paint(g.rect(1.08, 1.26, 1.36, 1.4, 0.01), 0xffffff); g.paint(np.clip(g.circle(1.17, 1.36, 0.08) - g.rect(1.0, 1.4, 1.2, 1.36), 0, 1), 0xffffff)
    g.text('STAVENISKO', 1.63, 1.47, 0.065, 0x1c1c1c); g.text('Nepovolaným osobám', 1.63, 1.33, 0.04, 0x1c1c1c)
    g.text('vstup zakázaný!', 1.63, 1.25, 0.04, 0xc42127); g.text('Používaj prilbu', 1.63, 1.12, 0.035, 0x1f5aa6); C['gatesign'] = g
    # construction information board (fields as on Slovak sites; all names invented)
    bd = Canvas(-0.7, 0.7, 0.0, 1.0, 260, 0xffffff)
    bd.paint(bd.rect(-0.7, 0.7, 0.82, 1.0), TEAL); bd.text('OZNAČENIE STAVBY', 0.0, 0.88, 0.07, 0xffffff)
    rows = [('Stavba:', 'Bytový dom SKYLINE, Košice'), ('Stavebník:', 'SKYLINE development s.r.o.'), ('Zhotoviteľ:', 'Stavby Východ a.s.'),
            ('Stavebný dozor:', 'Ing. J. Novák'), ('Stavebné povolenie:', 'č. SÚ-2025/0417'), ('Začatie / ukončenie:', '03/2026 – 12/2028')]
    for i, (k, v) in enumerate(rows):
        y = 0.72 - i * 0.11; bd.text(k, -0.64, y, 0.032, 0x3a3a3a, align='l'); bd.text(v, -0.12, y, 0.034, 0x111111, align='l')
        bd.paint(bd.rect(-0.66, 0.66, y - 0.035, y - 0.032), 0xc8c8c8)
    logo(bd, 0.45, 0.06, 0.25); C['board'] = bd
    w = Canvas(-0.13, 0.13, 1.75, 1.92, 500, 0xffffff); w.text('WC', 0.0, 1.79, 0.09, 0x1f5aa6); C['wc'] = w
    si = Canvas(-1.25, 1.25, 5.2, 6.8, 90, TEAL); si.text('MALTA', 0.0, 5.75, 0.42, 0xffffff); si.paint(si.rect(-2, 2, 6.55, 6.62), AMBER); si.paint(si.rect(-2, 2, 5.38, 5.45), AMBER); C['silo'] = si
    return C


# ------------------------------------------------------------------ bake materials
def _img(name, arr, colour=True):
    h, w = arr.shape[:2]
    rgba = np.concatenate([np.clip(arr, 0, 1), np.ones((h, w, 1))], -1)
    im = bpy.data.images.new(name, w, h, alpha=False); im.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
    im.pixels.foreach_set(rgba.astype(np.float32).ravel()); im.pack(); return im

def _em_mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    for nd in list(nt.nodes): nt.nodes.remove(nd)
    out = nt.nodes.new('ShaderNodeOutputMaterial'); em = nt.nodes.new('ShaderNodeEmission'); nt.links.new(em.outputs[0], out.inputs[0])
    return m, nt, em

def attr_material(name, attr):
    m, nt, em = _em_mat(name)
    a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_type = 'GEOMETRY'; a.attribute_name = attr; nt.links.new(a.outputs['Color'], em.inputs['Color'])
    return m

def proj_material(name, cv, pr, offset):
    """Emission shader showing the canvas through a planar projection of the object coordinates (game axes; Blender X = x, Y = -z, Z = y)."""
    m, nt, em = _em_mat(name)
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Object'], sep.inputs[0])
    SRC = {'x': ('X', 1.0, 0), '-x': ('X', -1.0, 0), 'y': ('Z', 1.0, 1), 'z': ('Y', -1.0, 2), '-z': ('Y', 1.0, 2)}
    def coord(ax, a0, a1, shift):
        sock, sign, i = SRC[ax]; L = a1 - a0
        # game value g = sign * blender - offset_i * sign_axis... the bake object sits at `offset` (game), so local game value = world - offset
        base = -offset[i] * (1.0 if ax in ('x', 'y', 'z') else -1.0)
        n1 = nt.nodes.new('ShaderNodeMath'); n1.operation = 'MULTIPLY_ADD'; nt.links.new(sep.outputs[sock], n1.inputs[0])
        n1.inputs[1].default_value = sign / L; n1.inputs[2].default_value = (base + shift - a0) / L; return n1.outputs[0]
    _, ua, va, du, dv = pr
    u = coord(ua, cv.u0, cv.u1, du); v = coord(va, cv.v0, cv.v1, dv)
    cmb = nt.nodes.new('ShaderNodeCombineXYZ'); nt.links.new(u, cmb.inputs[0]); nt.links.new(v, cmb.inputs[1])
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = cv.im; t.extension = 'REPEAT' if cv.repeat else 'EXTEND'; t.interpolation = 'Linear'
    nt.links.new(cmb.outputs[0], t.inputs[0]); nt.links.new(t.outputs[0], em.inputs['Color'])
    return m


# ------------------------------------------------------------------ assembly
PARTS = [
    lambda: hoard('hoard_a', 'banner', 0.0), lambda: hoard('hoard_b', 'banner', 2.0), lambda: hoard('hoard_c', 'banner', 4.0), lambda: hoard('hoard_d', 'banner_d', 0.0),
    hoard_post, mesh_panel, fence_foot, gate_post, lambda: gate_leaf('gate_leaf', True), lambda: gate_leaf('gate_leaf2', False), site_board,
    lambda: cabin('cabin_a', 0x3d4247, 'ribs_w', 'office'), lambda: cabin('cabin_b', BLUE, 'ribs_g', 'changing'), cabin_stair,
    exc_base, exc_upper, exc_boom, exc_stick, exc_bucket, lambda: exc_cyl('exc_cyl', False), lambda: exc_cyl('exc_rod', True),
    mixer, mixer_drum, lorry, silo,
    lambda: pallet_load('pallet_bricks', 'clay', 'clay_top', 0.5, 0.375, 0.96, True),
    lambda: pallet_load('pallet_blocks', 'aac', 'aac_top', 0.6, 0.4, 1.0, True), pallet_stack, pallet_bags, rebar, rebar_cage,
    toilet, barrier, cone, barrow, light_tower, skip_bin,
]

def style_attrs(ob):
    """Face attributes from the style index: colour, (0, roughness, metal), emission; density class."""
    me = ob.data; ci = [0] * len(me.polygons); me.attributes['ci'].data.foreach_get('value', ci)
    def fa(name):
        if name in me.attributes: me.attributes.remove(me.attributes[name])
        return me.attributes.new(name, 'FLOAT_COLOR', 'FACE')
    col, orm, emi = fa('fcol'), fa('form'), fa('femit')
    for i, s in enumerate(ci):
        c, r, m, e, pr, d = STY[s]
        col.data[i].color = srgb(c); orm.data[i].color = (0.0, r, m, 1.0)
        if e: ec = srgb(e[0]); emi.data[i].color = (ec[0] * e[1], ec[1] * e[1], ec[2] * e[1], 1.0)
        else: emi.data[i].color = (0, 0, 0, 1)

def main():
    reset(); t0 = time.time(); sc = bpy.context.scene
    parts = [f() for f in PARTS]
    for p in parts:
        for i, s in enumerate(p.fs):
            if s is None: raise RuntimeError(f'{p.name}: face {i} has no style')
    objs = {p.name: p.to_object() for p in parts}
    log('built', len(parts), 'parts', round(time.time() - t0, 1), 's')
    gear = figure_gear()
    cvs = paint_canvases()
    for k, cv in cvs.items(): cv.im = _img(f'cv_{k}', cv.col)
    log('canvases', len(cvs), round(time.time() - t0, 1), 's')

    # bake layout: parts on a grid far apart (AO distance 1.2 m), lifted ones in the air
    OFF = {}; x = 0.0; row_z = 0.0; row_d = 0.0
    for p in parts:
        ob = objs[p.name]; bb = [Vector(c) for c in ob.bound_box]; sx = max(v.x for v in bb) - min(v.x for v in bb); sy = max(v.y for v in bb) - min(v.y for v in bb)
        if x > 60: x = 0.0; row_z += row_d + 5.0; row_d = 0.0
        OFF[p.name] = (x - min(v.x for v in bb), 30.0 if p.lift else 0.0, row_z - max(v.y for v in bb) + 0.0)
        x += sx + 5.0; row_d = max(row_d, sy)
    # parts that hang (no ground under them while they work)
    for nm in ('exc_upper', 'exc_boom', 'exc_stick', 'exc_bucket', 'exc_cyl', 'exc_rod', 'mixer_drum', 'gate_leaf', 'gate_leaf2', 'site_board'):
        o = OFF[nm]; OFF[nm] = (o[0], 30.0, o[2])

    # style -> slot; prints get their own slot per part
    slots = [('attr',)]; slot_of = {}
    for p in parts:
        ob = objs[p.name]; style_attrs(ob)
        me = ob.data; ci = [0] * len(me.polygons); me.attributes['ci'].data.foreach_get('value', ci)
        si = []
        for s in ci:
            pr = STY[s][4]
            if pr:
                k = (p.name, pr)
                if k not in slot_of: slot_of[k] = len(slots); slots.append(('proj', p.name, pr))
                si.append(slot_of[k])
            else: si.append(0)
        a = me.attributes.new('slot', 'INT', 'FACE'); a.data.foreach_set('value', si)
        dc = me.attributes.new('dcls', 'INT', 'FACE'); dc.data.foreach_set('value', [int(round(STY[s][5] * 10)) for s in ci])
    log('slots', len(slots))

    for i, p in enumerate(parts):
        ob = objs[p.name]; ox, oy, oz = OFF[p.name]; ob.location = (ox, -oz, oy)
        bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob; bpy.ops.object.transform_apply(location=True)
        a = ob.data.attributes.new('part', 'INT', 'FACE'); a.data.foreach_set('value', [i] * len(ob.data.polygons))

    if STAGE == 'geom':
        prev = bpy.data.materials.new('prev'); prev.use_nodes = True; nt = prev.node_tree; b = nt.nodes['Principled BSDF']
        a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_type = 'GEOMETRY'; a.attribute_name = 'fcol'; nt.links.new(a.outputs['Color'], b.inputs['Base Color'])
        prev.use_backface_culling = True
        for p in parts:
            ob = objs[p.name]; ox, oy, oz = OFF[p.name]
            bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.translate(bm, vec=(-ox, oz, -oy), verts=bm.verts); bm.to_mesh(ob.data); bm.free()
            ob.data.materials.append(prev); ob.name = p.name + '_LOD0'
            for k, v in p.extras.items(): ob[k] = v
        wire_objs = [wire_object(p) for p in parts if p.wire]
        for w, p in zip(wire_objs, [p for p in parts if p.wire]): w.name = p.name + '_wire'
        if PREVIEWS: previews(parts, {p.name: objs[p.name] for p in parts}, gear)
        log('geom done', round(time.time() - t0, 1), 's'); return

    # UVs: per part and density class, smart project, scale to the density, join, pack
    pieces = []
    for p in parts:
        ob = objs[p.name]; dvals = sorted(set(ob.data.attributes['dcls'].data[i].value for i in range(len(ob.data.polygons))))
        for dv in dvals:
            bm = bmesh.new(); bm.from_mesh(ob.data); lay = bm.faces.layers.int.get('dcls')
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[lay] != dv], context='FACES')
            me = bpy.data.meshes.new(f'{p.name}_{dv}'); bm.to_mesh(me); bm.free()
            o = bpy.data.objects.new(f'{p.name}_{dv}', me); sc.collection.objects.link(o); pieces.append((o, dv / 10.0))
        bpy.data.objects.remove(ob)
    for o, d in pieces:
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        o.data.uv_layers.new(name='atlas')
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
        bpy.ops.object.mode_set(mode='OBJECT')
        bm = bmesh.new(); bm.from_mesh(o.data); uvl = bm.loops.layers.uv['atlas']; wa = ua = 0.0
        for f in bm.faces:
            wa += f.calc_area(); pts = [l[uvl].uv for l in f.loops]
            ua += abs(sum(pts[i].x * pts[(i + 1) % len(pts)].y - pts[(i + 1) % len(pts)].x * pts[i].y for i in range(len(pts)))) / 2
        k = d * math.sqrt(wa / max(ua, 1e-12)) if ua > 0 else 1.0
        for f in bm.faces:
            for l in f.loops: l[uvl].uv *= k
        bm.to_mesh(o.data); bm.free()
    bpy.ops.object.select_all(action='DESELECT')
    for o, _ in pieces: o.select_set(True)
    bpy.context.view_layer.objects.active = pieces[0][0]; bpy.ops.object.join(); J = bpy.context.view_layer.objects.active; J.name = 'site_all'
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(margin=0.003, rotate=True, scale=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    log('uv packed', len(J.data.polygons), 'faces', round(time.time() - t0, 1), 's')

    # bake: colour (attributes + projected canvases), AO with a ground plane under the standing parts, emission, ORM
    gnd = bpy.data.objects.new('bake_ground', bpy.data.meshes.new('bake_ground')); sc.collection.objects.link(gnd)
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=400); bmesh.ops.translate(bm, vec=(100, -100, 0), verts=bm.verts); bm.to_mesh(gnd.data); bm.free()
    if not sc.world: sc.world = bpy.data.worlds.new('w')
    sc.world.light_settings.distance = 1.2
    m_col = attr_material('b_col', 'fcol'); m_orm = attr_material('b_orm', 'form'); m_emi = attr_material('b_emit', 'femit')
    def assign(ms):
        J.data.materials.clear()
        for m in ms: J.data.materials.append(m)
        sl = J.data.attributes['slot'].data
        for poly in J.data.polygons: poly.material_index = sl[poly.index].value
    cols = [m_col] + [proj_material(f'pj{i}', cvs[s[2][0]], s[2], OFF[s[1]]) for i, s in enumerate(slots[1:])]
    imgs = make_images(SIZE); imgs['orm'].colorspace_settings.name = 'Non-Color'
    assign(cols); bake(J, imgs['color'], 'EMIT', samples=1)
    t = time.time(); bake(J, imgs['ao'], 'AO', samples=128); log('baked AO', round(time.time() - t, 1), 's')
    assign([m_emi] * len(slots)); bake(J, imgs['emit'], 'EMIT', samples=1)
    assign([m_orm] * len(slots)); bake(J, imgs['orm'], 'EMIT', samples=1)
    finish_images(imgs, ao_in_colour=0.55, ao_gamma=1.1)
    bpy.data.objects.remove(gnd)
    imgs['emit'].scale(SIZE // 4, SIZE // 4); imgs['orm'].scale(SIZE // 2, SIZE // 2)                    # occlusion is low frequency
    for k, im in imgs.items():                                                          # generated images export as their fill unless saved
        im.filepath_raw = os.path.join(WORK, f'site_{k}.png'); im.file_format = 'PNG'; im.save()
    atlas = _atlas_material('site_atlas', imgs)
    J.data.materials.clear(); J.data.materials.append(atlas)
    for poly in J.data.polygons: poly.material_index = 0
    log('baked', round(time.time() - t0, 1), 's')

    wmat = wire_material(); out = []
    for i, p in enumerate(parts):
        bm = bmesh.new(); bm.from_mesh(J.data); lay = bm.faces.layers.int.get('part')
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[lay] != i], context='FACES')
        ox, oy, oz = OFF[p.name]; bmesh.ops.translate(bm, vec=(-ox, oz, -oy), verts=bm.verts)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0004)
        me = bpy.data.meshes.new(p.name + '_LOD0'); bm.to_mesh(me); bm.free()
        for an in ('ci', 'bv', 'part', 'slot', 'dcls', 'fcol', 'form', 'femit'):
            if an in me.attributes: me.attributes.remove(me.attributes[an])
        me.materials.append(atlas)
        ob = bpy.data.objects.new(p.name + '_LOD0', me); sc.collection.objects.link(ob)
        for poly in me.polygons: poly.use_smooth = True
        me.set_sharp_from_angle(angle=math.radians(40))
        pl, colr = p.lod; lod = make_lod(ob, p.name + '_LOD1', pl, colr)
        for poly in lod.data.polygons: poly.use_smooth = True
        lod.data.set_sharp_from_angle(angle=math.radians(40))
        for o in (ob, lod):
            if p.wire: add_wire(o, p, wmat)
            for k, v in p.extras.items(): o[k] = v
        out += [ob, lod]
    bpy.data.objects.remove(J)
    for o in gear:
        fm = figure_material(); o.data.materials.append(fm); o.name = o.name
    for o in out + gear:
        bm = bmesh.new(); bm.from_mesh(o.data)
        bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_area() < 1e-9], context='FACES')
        bm.to_mesh(o.data); bm.free()
        fixed = o.data.validate(verbose=False, clean_customdata=False)
        if fixed: log('validate fixed', o.name)
    tot = {o.name: tri_count(o) for o in out + gear}
    for o in out:
        if o.name.endswith('_LOD0'): log(f'{o.name[:-5]:16s} LOD0 {tot[o.name]:6d}  LOD1 {tot[o.name[:-1] + "1"]:6d}')
    log('triangles LOD0 total', sum(v for k, v in tot.items() if k.endswith('_LOD0')), 'gear', tot.get('hardhat'), tot.get('vest'))
    export(out + gear, OUT)
    if PREVIEWS: previews(parts, {p.name: bpy.data.objects[p.name + '_LOD0'] for p in parts}, gear)

def wire_material():
    """Galvanised wire mesh of the mobile fence: 0.5 m tile, vertical wires every 10 cm, horizontal every 25 cm; alpha blended (fades to a veil far off)."""
    px = 256; a = np.zeros((px, px)); u = (np.arange(px) + 0.5) / px * 0.5
    U, V = np.meshgrid(u, u)
    for per in (0.1,):
        d = np.minimum(U % per, per - U % per); a = np.maximum(a, np.clip(1 - d / 0.0045, 0, 1))
    d = np.minimum(V % 0.25, 0.25 - V % 0.25); a = np.maximum(a, np.clip(1 - d / 0.0045, 0, 1))
    col = np.tile(rgb(0xb4babf), (px, px, 1)) * (0.85 + 0.15 * np.clip(1 - np.abs((U % 0.1) - 0.05) / 0.05, 0, 1))[..., None]
    rgba = np.concatenate([col, a[..., None]], -1)
    im = bpy.data.images.new('site_mesh_col', px, px, alpha=True); im.pixels.foreach_set(rgba.astype(np.float32).ravel()); im.pack()
    m = bpy.data.materials.new('site_mesh'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; nt.links.new(t.outputs['Color'], b.inputs['Base Color']); nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
    b.inputs['Roughness'].default_value = 0.45; b.inputs['Metallic'].default_value = 0.6
    m.use_backface_culling = False
    try: m.surface_render_method = 'BLENDED'
    except Exception: pass
    try: m.blend_method = 'BLEND'
    except Exception: pass
    return m

def wire_object(p):
    me = bpy.data.meshes.new(p.name + '_wire'); vs = []; fs = []
    for q in p.wire:
        fs.append([len(vs) + i for i in range(4)]); vs += [(x, -z, y) for x, y, z in q]
    me.from_pydata(vs, [], fs); me.update(); uv = me.uv_layers.new(name='atlas')
    for poly in me.polygons:
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co; uv.data[li].uv = ((co.x + co.y) / 0.5, co.z / 0.5)
    o = bpy.data.objects.new(p.name + '_wire', me); bpy.context.scene.collection.objects.link(o); return o

def add_wire(ob, p, wmat):
    w = wire_object(p); w.data.materials.append(wmat)
    if wmat.name not in [m.name for m in ob.data.materials]: ob.data.materials.append(wmat)
    w.data.materials.clear(); w.data.materials.append(ob.data.materials[0]); w.data.materials.append(wmat)
    for poly in w.data.polygons: poly.material_index = 1
    bpy.ops.object.select_all(action='DESELECT'); w.select_set(True); ob.select_set(True); bpy.context.view_layer.objects.active = ob; bpy.ops.object.join()

def figure_material():
    m = bpy.data.materials.get('site_figure')
    if m: return m
    m = bpy.data.materials.new('site_figure'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'; nt.links.new(a.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.55
    return m

def export(objs, path):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    kw = dict(filepath=path, export_format='GLB', use_selection=True, export_apply=False, export_yup=True, export_extras=True,
              export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
              export_draco_position_quantization=14, export_draco_normal_quantization=8, export_draco_texcoord_quantization=12, export_draco_color_quantization=8,
              export_image_format='WEBP', export_image_webp_fallback=False, export_image_quality=86, export_vertex_color='MATERIAL',
              export_materials='EXPORT', export_cameras=False, export_lights=False)
    props = bpy.ops.export_scene.gltf.get_rna_type().properties
    bpy.ops.export_scene.gltf(**{k: v for k, v in kw.items() if k in props})
    log('exported', path, os.path.getsize(path) // 1024, 'KB')


# ------------------------------------------------------------------ previews
def previews(parts, objs, gear):
    os.makedirs(PREVIEWS, exist_ok=True)
    O = bpy.data.objects
    for o in list(O):
        if o.type == 'MESH': o.hide_render = True
    shown = []
    def put(name, x, z, ry=0.0, y=0.0, lod=0, M=None):
        src = O.get(f'{name}_LOD{lod}') or O.get(name)
        o = bpy.data.objects.new(name + '_v', src.data); bpy.context.scene.collection.objects.link(o)
        o.matrix_world = M if M is not None else Matrix.Translation((x, -z, y)) @ Matrix.Rotation(ry, 4, 'Z'); shown.append(o); return o
    def gm(x, y, z, ry=0.0, rx=0.0, rz=0.0):           # game-frame matrix -> Blender
        G = Matrix.Translation((x, y, z)) @ Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X') @ Matrix.Rotation(rz, 4, 'Z')
        B = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
        return B @ G @ B.inverted()
    def rig(base, x, z, ry, pose=None):
        """Excavator assembled from its nodes and rest angles (pose overrides)."""
        pose = pose or {}
        M0 = gm(x, 0, z, ry); put('exc_base', 0, 0, M=M0)
        def child(name, Mp):
            r = json.loads(O[f'{name}_LOD0']['rig']); rx, ry_, rz = pose.get(name, r['rest'])
            M = Mp @ gm(*r['at'], ry_, rx, rz); put(name, 0, 0, M=M); return M
        Mu = child('exc_upper', M0); Mb = child('exc_boom', Mu); Ms = child('exc_stick', Mb); child('exc_bucket', Ms)
    # 1: the whole kit in rows
    row = [('hoard_a', 0), ('hoard_b', 2), ('hoard_c', 4), ('hoard_post', 6), ('hoard_d', 6.0), ('mesh_panel', 8.0), ('fence_foot', 11.5), ('gate_post', 13.5), ('gate_leaf', 13.5)]
    for nm, x in row: put(nm, x - 6, -8)
    put('gate_post', 19.6 - 6, -8, ry=PI); put('gate_leaf2', 19.6 - 6, -8, ry=PI)
    put('site_board', -6 + 1.0, -7.95, y=0.95)
    put('cabin_a', -9, 0); put('cabin_b', -9, 0, y=2.59); put('cabin_stair', -9, 0)
    put('cabin_b', -9, 6.0, ry=PI)
    rig('exc', 2.5, 1.0, 0.5)
    put('mixer', 12, -1.0, ry=0.0); put('mixer_drum', 0, 0, M=gm(12, 0, -1.0) @ gm(0, 2.15, 1.05, 0, 0.2, 0))
    put('lorry', 17.5, 1.0, ry=PI * 0.1); put('pallet_bricks', 0, 0, M=gm(17.5, 0, 1.0, PI * 0.1) @ gm(0.3, 1.15, -1.5))
    put('silo', 22, -5); put('light_tower', 24, 4, ry=-PI / 2)
    put('pallet_bricks', -2, 6); put('pallet_blocks', -0.4, 6); put('pallet_stack', 1.2, 6); put('pallet_bags', 2.8, 6)
    put('rebar', 6, 8, ry=PI / 2); put('rebar_cage', 6, 10.5, ry=PI / 2)
    put('toilet', -4.5, 4.5); put('toilet', -3.2, 4.5); put('barrier', 9, 5.2); put('cone', 11, 4.6); put('cone', 11.6, 5.0); put('barrow', 13, 5.5, ry=0.7); put('skip', 16, 7)
    for g in gear: o = bpy.data.objects.new(g.name + '_v', g.data); bpy.context.scene.collection.objects.link(o); o.location = (14.5, -4.0, 0.0); shown.append(o)
    preview_scene(shown); sc = bpy.context.scene; sc.render.resolution_x, sc.render.resolution_y = 1600, 900
    V = {'kit': ((-24, 22, 34), (6, 0, 0), 30), 'kit2': ((40, 18, 30), (8, 1, 0), 32),
         'fence': ((-3.5, 1.7, 0.0), (-1.5, 1.2, -8.0), 40), 'fence_back': ((2, 1.6, -15), (2, 1.0, -8), 45),
         'exc': ((-6.0, 3.0, 12.0), (3.0, 2.2, 2.0), 38), 'mixer': ((20, 3, 9), (12, 1.8, -1), 40), 'mixer_rear': ((7, 3, -9), (12, 2, -1), 40),
         'cabins': ((-6.0, 3.5, 10.0), (-9, 2.2, 0.5), 38), 'lorry': ((24, 4, 10), (17, 1.5, 0), 40), 'silo': ((29, 6, 4), (22, 4.5, -5), 40),
         'props': ((4, 3, 15), (4, 0.6, 6.5), 40), 'game': ((-22 + 6, 15, -19 + 2), (6, 4, 2), 40)}
    for k, (eye, tgt, lens) in V.items(): render_view(os.path.join(PREVIEWS, f'site-{k}.png'), eye, tgt, lens)
    for o in shown:
        if o.data.name.endswith('_LOD0') and o.data.name.replace('_LOD0', '_LOD1') in bpy.data.meshes: o.data = bpy.data.meshes[o.data.name.replace('_LOD0', '_LOD1')]
    render_view(os.path.join(PREVIEWS, 'site-kit-lod1.png'), *V['kit'])

main()

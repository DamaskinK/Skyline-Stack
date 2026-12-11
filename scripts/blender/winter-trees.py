"""Winter trees (S0006 53): bare deciduous trees with snow on the branches, snowy spruces and one festive spruce. Run (ADR 0003):

    Blender -b --factory-startup -P scripts/blender/winter-trees.py -- assets/models/winter-trees.glb [--previews <dir>]

Style of js/vegetation.ts: low-poly, flat shaded, vertex colours only, about the size of the green trees (trunk 2.6 m, crown to ~6 m).
Written in GAME coordinates (x east, y up, z south; 1 unit = 1 m), pivot at the trunk base (0, 0, 0).
Nodes: bare_0..2, spruce_0..1, festive_0, each with `<name>_lod`. One material `winter_tree` (vertex colours, COLOR_0, linear);
the festive spruce has a second primitive with material `tree_lights` (warm emissive bulbs, emissiveFactor in the GLB).
Branches are square tubes turned so one face points up: faces whose normal looks up carry the snow colour and are lifted a few
centimetres (a snow ridge); spruce tiers are jagged cones with a white upper cap and a green drooping fringe.
"""
import os, sys, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
from mathutils import Vector
from lib import reset, cli, log, srgb, export_glb, preview_scene, render_view

def C(h): c = srgb(h); return (c[0], c[1], c[2])
BARK, BARK_D = C(0x5a4230), C(0x46352a)
SNOW, SNOW_S = C(0xf3f6fa), C(0xd9e2ee)              # lit snow, snow on steep or shaded faces
NEEDLE, NEEDLE_D, NEEDLE_U = C(0x2f6242), C(0x285539), C(0x1d3d2a)
RED, GOLD, BLUE, SILVER = C(0xc8262c), C(0xe3b34a), C(0x2f5f9e), C(0xc9ced6)
BULB = C(0xffc477)
UP = Vector((0, 1, 0))

class Mesh:
    """Vertices in game coordinates, faces with one flat colour and a material index each."""
    def __init__(self): self.v = []; self.f = []
    def add(self, p): self.v.append(Vector(p)); return len(self.v) - 1
    def face(self, idx, col, mat=0): self.f.append((tuple(idx), col, mat))
    def tris(self): return sum(len(f[0]) - 2 for f in self.f)
    def normal(self, idx):
        a, b, c = (self.v[i] for i in idx[:3]); n = (b - a).cross(c - a); return n.normalized() if n.length > 1e-9 else UP

def frame(d):
    """Unit vectors u, v with u x v = d; v is the most upward direction across the branch (the snow side)."""
    d = d.normalized()
    side = d.cross(UP)
    if side.length < 1e-3: side = Vector((1, 0, 0))
    side.normalize(); up = side.cross(d).normalized()         # perpendicular to d, as upward as possible
    return side, up                                          # side x up = d

def tube(m, p0, p1, r0, r1, n, snow=0.0, tip=False, col=BARK):
    """Branch from p0 to p1, n sides (n = 4: one face up). Upward faces get snow (lifted by `snow` metres at the ridge).
    Returns the end ring (or the tip vertex). Open base: it sits inside the parent branch."""
    d = Vector(p1) - Vector(p0); u, v = frame(d)
    def ring(c, r, lift):
        out = []
        for k in range(n):
            a = 2 * math.pi * k / n + {4: math.pi / 4, 3: -math.pi / 2}.get(n, math.pi / 2)   # n = 4 or 3: one face straight up
            ca, sa = math.cos(a), math.sin(a)
            p = Vector(c) + u * (r * ca) + v * (r * sa)
            if sa > 0.3 and lift > 0: p = p + UP * lift
            out.append(m.add(p))
        return out
    flat = 1.0 - abs(d.normalized().y)                        # 1 horizontal, 0 vertical
    lift = snow * flat
    a = ring(p0, r0, lift)
    if tip:
        t = m.add(p1)
        for k in range(n):
            idx = (a[k], a[(k + 1) % n], t); m.face(idx, colour(m, idx, col, snow))
        return t
    b = ring(p1, r1, lift * 0.8)
    for k in range(n):
        idx = (a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]); m.face(idx, colour(m, idx, col, snow))
    return b

def colour(m, idx, col, snow):
    ny = m.normal(idx).y
    if snow > 0 and ny > 0.55: return SNOW
    if snow > 0 and ny > 0.3: return SNOW_S
    return col

# ------------------------------------------------------------------ bare deciduous trees
def bare(seed, lod):
    """Trunk to a fork at 2.0-2.6 m, 4-5 main limbs rising at 30-55 degrees, side branches and twig tips. Crown about 5.5 m wide, 6.5 m tall."""
    rnd = random.Random(seed); m = Mesh()
    H = 2.1 + 0.5 * rnd.random(); lean = Vector((rnd.uniform(-0.15, 0.15), 0, rnd.uniform(-0.15, 0.15)))
    top = Vector((0, H, 0)) + lean
    tube(m, (0, -0.2, 0), (0, 0.8, 0), 0.36, 0.3, 5 if lod else 6)
    tube(m, (0, 0.8, 0), top, 0.3, 0.22, 5 if lod else 6)
    nl = 4 + (seed % 2) if not lod else 4
    a0 = rnd.random() * 6.28
    snow = 0.07
    def limb(base, d, L, r, depth):
        """One branch with children; depth 0 = main limb."""
        d = d.normalized(); mid = base + d * (L * 0.55)
        # bend: the outer part turns a little more upward and outward
        d2 = (d + Vector((d.x, 0, d.z)) * 0.25 + UP * 0.25).normalized()
        end = mid + d2 * (L * 0.45)
        sides = 4 if (depth == 0 and not lod) else 3
        tube(m, base, mid, r, r * 0.7, sides, snow)
        if lod and depth >= 1:
            tube(m, mid, end, r * 0.7, 0, 3, snow, tip=True); return
        tube(m, mid, end, r * 0.7, 0, sides, snow, tip=True)
        if depth >= 2 or (lod and depth >= 1): return
        kids = (3 if depth == 0 else 2) if not lod else 1
        for j in range(kids):
            at = base + d * (L * (0.3 + 0.25 * j)) if depth == 0 else base + d * (L * (0.45 + 0.25 * j))
            s = 1 if (j + seed + depth) % 2 else -1
            hz = Vector((d.x, 0, d.z));
            if hz.length < 1e-3: hz = Vector((1, 0, 0))
            hz.normalize(); side = Vector((-hz.z, 0, hz.x)) * s
            ang = rnd.uniform(0.6, 1.0)
            nd = (d * 0.6 + side * ang + UP * rnd.uniform(0.1, 0.45)).normalized()
            nL = L * rnd.uniform(0.42, 0.58) * (0.8 if j == 2 else 1.0)
            if depth == 0 and not lod:
                limb(at, nd, nL, r * 0.6, depth + 1)
            else:
                tube(m, at, at + nd * nL, r * 0.55, 0, 3, snow * 0.8, tip=True)
    for i in range(nl):
        a = a0 + 2 * math.pi * (i + rnd.uniform(-0.15, 0.15)) / nl
        el = math.radians(rnd.uniform(38, 60))
        d = Vector((math.cos(a) * math.cos(el), math.sin(el), math.sin(a) * math.cos(el)))
        limb(top - Vector((0, 0.25 * (i % 2), 0)), d, rnd.uniform(3.1, 3.8), 0.21, 0)
    # leader: straight up the middle
    lead = top + Vector((rnd.uniform(-0.2, 0.2), 3.0, rnd.uniform(-0.2, 0.2)))
    tube(m, top, lead, 0.18, 0, 4 if not lod else 3, snow, tip=True)
    if not lod:
        for j in range(2):
            a = a0 + 1.0 + j * 3.1; at = top + (lead - top) * (0.45 + 0.2 * j)
            d = Vector((math.cos(a), 0.9, math.sin(a))).normalized()
            tube(m, at, at + d * 1.4, 0.08, 0, 3, snow * 0.8, tip=True)
    return m

# ------------------------------------------------------------------ spruces
def tier(m, yb, ya, R, n, rot, snowfrac, droop, rnd, under=True):
    """One jagged cone: apex at ya, rim at yb with n vertices (even = branch tips at R, odd = notches at 0.7 R).
    Upper cap (apex -> snow line) white, fringe (snow line -> rim) green, underside fan dark."""
    apex = m.add((0, ya, 0)); rim, sl = [], []
    for k in range(n):
        a = rot + 2 * math.pi * k / n; tipk = k % 2 == 0
        r = R * (1.0 if tipk else 0.72) * (1 + rnd.uniform(-0.06, 0.06))
        c, s = math.cos(a), -math.sin(a)
        rim.append(m.add((r * c, yb - (droop if tipk else 0.0), r * s)))
        rs = r * snowfrac * (1.0 if tipk else 0.92)
        ys = ya + (yb - ya) * (rs / r) - (droop * snowfrac * 0.5 if tipk else 0.0)
        sl.append(m.add((rs * c, ys, rs * s)))
    for k in range(n):
        k1 = (k + 1) % n
        m.face((sl[k], sl[k1], apex), SNOW)
        idx = (rim[k], rim[k1], sl[k1], sl[k]); m.face(idx, NEEDLE if k % 2 == 0 else NEEDLE_D)
    if under:
        c = m.add((0, yb + (ya - yb) * 0.3, 0))
        for k in range(n): m.face((rim[(k + 1) % n], rim[k], c), NEEDLE_U)
    return rim

def spruce_shape(m, H, R0, tiers, n, seed, snowfrac):
    rnd = random.Random(seed)
    tube(m, (0, -0.2, 0), (0, 1.2, 0), 0.22, 0.16, 5)
    y0 = 0.9; span = H - y0; rims = []
    for i in range(tiers):
        t = i / tiers
        yb = y0 + span * t * 0.86
        ya = yb + span * (0.42 if i < tiers - 1 else 0.5) * (1 - 0.35 * t)
        if i == tiers - 1: ya = H
        R = R0 * (1 - t * 0.78)
        rims.append((yb, R, tier(m, yb, ya, R, n, rnd.random() * 6.28, snowfrac + 0.08 * t, 0.28 * R / R0 + 0.06, rnd, under=True)))
    return rims

def spruce(v, lod):
    m = Mesh()
    if v == 0: spruce_shape(m, 7.6, 2.3, 3 if lod else 5, 6 if lod else 10, 11, 0.64)
    else: spruce_shape(m, 6.4, 2.6, 3 if lod else 4, 6 if lod else 12, 23, 0.72)
    return m

def octa(m, c, r, col, mat=0, stretch=1.3):
    """Small octahedron (bulb or bauble), 8 triangles."""
    c = Vector(c); px = [m.add(c + Vector(d)) for d in ((r, 0, 0), (0, 0, -r), (-r, 0, 0), (0, 0, r))]
    t = m.add(c + Vector((0, r * stretch, 0))); b = m.add(c - Vector((0, r * stretch, 0)))
    for k in range(4):
        k1 = (k + 1) % 4; m.face((px[k], px[k1], t), col, mat); m.face((px[k1], px[k], b), col, mat)

def star(m, c, r, col):
    """Five-point star, upright, 0.12 m thick."""
    c = Vector(c); pts = []
    for k in range(10):
        a = math.pi / 2 + k * math.pi / 5; rr = r if k % 2 == 0 else r * 0.45
        pts.append((rr * math.cos(a), rr * math.sin(a)))
    f = [m.add(c + Vector((x, y, 0.06))) for x, y in pts]; b = [m.add(c + Vector((x, y, -0.06))) for x, y in pts]
    cf, cb = m.add(c + Vector((0, 0, 0.1))), m.add(c + Vector((0, 0, -0.1)))
    for k in range(10):
        k1 = (k + 1) % 10
        m.face((f[k], f[k1], cf), col); m.face((b[k1], b[k], cb), col); m.face((f[k1], f[k], b[k], b[k1]), col)

def festive(lod):
    """Snowy spruce with garlands of warm bulbs along each tier (just above the snow line), a few baubles hanging under the
    branch tips and a gold star. Bulbs use material index 1 (`tree_lights`)."""
    m = Mesh(); H = 7.4
    rims = spruce_shape(m, H, 2.5, 3 if lod else 5, 6 if lod else 10, 37, 0.6)
    rnd = random.Random(5); nb = 0
    for i, (yb, R, rim) in enumerate(rims):
        per = (4 if lod else 7) if i < len(rims) - 1 else (2 if lod else 4)
        a0 = rnd.random() * 6.28
        for k in range(per):
            a = a0 + 2 * math.pi * k / per; rr = R * 0.84; sag = 0.12 * math.sin(k * 2.1)
            # on the green fringe, a little outside the surface
            y = yb + 0.08 + sag
            octa(m, (rr * math.cos(a), y, -rr * math.sin(a)), 0.1 if not lod else 0.14, BULB, 1, 1.2); nb += 1
    if not lod:
        cols = [RED, GOLD, BLUE, RED, SILVER, GOLD]
        for j, (i, k) in enumerate(((1, 0), (1, 6), (2, 2), (2, 8), (3, 4), (0, 4))):
            yb, R, rim = rims[i]; p = m.v[rim[k]]                    # hangs just below a branch tip, outside the tier below
            octa(m, (p.x * 1.02, p.y - 0.2, p.z * 1.02), 0.17, cols[j], 0, 1.0)
    star(m, (0, H + 0.25, 0), 0.42 if not lod else 0.5, GOLD)
    log('festive bulbs', nb, 'lod' if lod else '')
    return m

# ------------------------------------------------------------------ objects
def materials():
    t = bpy.data.materials.new('winter_tree'); t.use_nodes = True; nt = t.node_tree; b = nt.nodes['Principled BSDF']
    a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'; nt.links.new(a.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 1.0
    l = bpy.data.materials.new('tree_lights'); l.use_nodes = True; nt = l.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = srgb(0xffc477); b.inputs['Emission Color'].default_value = srgb(0xffb45a)
    b.inputs['Emission Strength'].default_value = 3.0; b.inputs['Roughness'].default_value = 0.4
    return t, l

def to_object(name, m, mats):
    me = bpy.data.meshes.new(name)
    me.from_pydata([(p.x, -p.z, p.y) for p in m.v], [], [f[0] for f in m.f])
    me.validate(); me.update()
    for mt in mats: me.materials.append(mt)
    col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    for poly, (_, c, mi) in zip(me.polygons, m.f):
        poly.use_smooth = False; poly.material_index = mi if mi < len(mats) else 0
        for li in poly.loop_indices: col.data[li].color = (c[0], c[1], c[2], 1.0)
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    tri = sum(len(p.vertices) - 2 for p in me.polygons); log(name, 'tris', tri, 'verts', len(me.vertices))
    return ob, tri

LIMITS = {'bare': 400, 'spruce': 300, 'festive': 600}
def build_all():
    tm, lm = materials(); objs = []; report = {}
    specs = [(f'bare_{i}', lambda lod, i=i: bare(3 + 17 * i, lod), [tm]) for i in range(3)]
    specs += [(f'spruce_{i}', lambda lod, i=i: spruce(i, lod), [tm]) for i in range(2)]
    specs += [('festive_0', festive, [tm, lm])]
    for name, fn, mats in specs:
        for lod in (False, True):
            ob, tri = to_object(name + ('_lod' if lod else ''), fn(lod), mats); objs.append(ob); report[ob.name] = tri
            if not lod: assert tri <= LIMITS[name.split('_')[0]], (name, tri)
    log('TRIS', report)
    return objs

def previews(objs, folder):
    os.makedirs(folder, exist_ok=True)
    preview_scene(objs)
    sc = bpy.context.scene
    bpy.data.materials['ground'].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = srgb(0xe6ebf1)
    sc.world.node_tree.nodes['Background'].inputs['Color'].default_value = srgb(0xb8c6d6)
    for i, o in enumerate(objs):
        lod = o.name.endswith('_lod'); k = i // 2
        o.location = (k * 7.0 - 17.5, 9.0 if lod else 0.0, 0)          # LODs one row behind (game z = -9)
    render_view(os.path.join(folder, 'row-side.png'), (0, 4.0, 26), (0, 3.2, -3), 32)
    render_view(os.path.join(folder, 'row-game-40m.png'), (0, 30, 32), (0, 2, -3), 40)
    render_view(os.path.join(folder, 'row-game-70m.png'), (0, 50, 52), (0, 2, -3), 40)
    render_view(os.path.join(folder, 'row-top.png'), (0, 60, 0.1), (0, 0, -4), 30)
    # dusk close-up of the festive spruce
    fe = bpy.data.objects['festive_0']
    for o in objs: o.hide_render = o is not fe and o.name not in ('spruce_0', 'bare_1')
    fe.location = (0, 0, 0); bpy.data.objects['spruce_0'].location = (-6.5, -5, 0); bpy.data.objects['bare_1'].location = (6.5, -6, 0)
    sc.world.node_tree.nodes['Background'].inputs['Color'].default_value = srgb(0x1c2a4a)
    sc.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.35
    sun = bpy.data.objects['sun']; sun.data.energy = 0.25; sun.data.color = (0.6, 0.7, 1.0)
    bpy.data.materials['tree_lights'].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 12.0
    render_view(os.path.join(folder, 'festive-dusk.png'), (0, 4.0, 17), (0, 3.6, 0), 35)
    render_view(os.path.join(folder, 'festive-dusk-game.png'), (0, 28, 30), (0, 2, 0), 40)

def main():
    argv = cli(); out = argv[0] if argv else '/tmp/winter-trees.glb'
    reset(); objs = build_all()
    export_glb(objs, out, colors='Col')
    if '--previews' in argv: previews(objs, argv[argv.index('--previews') + 1])

if __name__ == "__main__": main()

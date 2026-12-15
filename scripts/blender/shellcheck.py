"""Closed-shell check for building models (S0008 02): no place where one looks through a wall, roof or step from outside, on any LOD.

A building of the facade kit is not one welded manifold (boards, fins and bands stand on the faces behind them), so "every edge has two faces" is no use.
Two checks that do not mind that:
  open edges    an edge with one face is fine when it lies on another face (a board on its wall, a wall on the roof it stands on) or in the ground;
                anywhere else the surface simply ends: a missing face.
  inward faces  a ray leaves the BACK of a face. Inside a closed shell it ends on the back of another face. If it gets out into the open, or reaches the
                front of a face that stands in the open, somebody outside sees that back; backs are culled in the game, so they look through it: a hole,
                or a face turned in.
The ground (y <= `ground`) closes everything: a wall may end in it.

In a model script:  fk.assemble(..., shell={})   stops the script (exit code 1, no GLB written) on a hole in any LOD; the dict holds arguments of `check`.
On a finished GLB:  Blender -b --factory-startup -P scripts/blender/shellcheck.py -- assets/levels/kosice/aupark.glb [--only <node name part>] [--ground 0] [--tol 0.006]
(a GLB exported with 14 Draco position bits is a centimetre or two off at material borders on a 300 m building: --tol 0.03 for those)
Self test (a closed block passes, five broken ones fail):  ... -P scripts/blender/shellcheck.py -- --selftest
"""
import os, sys, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

def _dirs(n, seed=3):
    """n directions, even over the sphere (Fibonacci), turned a little so that none runs along an axis."""
    r = random.Random(seed); a0 = r.random() * 6.28; out = []
    for i in range(n):
        z = 1 - 2 * (i + 0.5) / n; a = a0 + i * 2.399963; s = math.sqrt(1 - z * z); out.append(Vector((s * math.cos(a), s * math.sin(a), z)))
    return out

def _groups(pts, size=4.0):
    g = {}
    for p, w in pts:
        k = tuple(int(round(c / size)) for c in p); e = g.setdefault(k, [Vector((0, 0, 0)), 0.0, 0]); e[0] += p; e[1] += w; e[2] += 1
    return sorted(((e[0] / e[2], e[1], e[2]) for e in g.values()), key=lambda t: -t[1])

def _on_tri(p, v, tol):
    """Is p within `tol` of triangle v? In Python floats: Blender's own nearest-point query is off by centimetres on the long thin triangles of a facade."""
    e1, e2, r = [[a - b for a, b in zip(q, v[0])] for q in (v[1], v[2], p)]
    dot = lambda a, b: a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
    a, b, c, d, e = dot(e1, e1), dot(e1, e2), dot(e2, e2), dot(r, e1), dot(r, e2); det = a * c - b * b
    if det <= 1e-12: return False
    s, t = (c * d - b * e) / det, (a * e - b * d) / det; q = [r[i] - s * e1[i] - t * e2[i] for i in range(3)]
    if dot(q, q) > tol * tol: return False
    ms, mt = tol * math.sqrt(c / det), tol * math.sqrt(a / det); mu = tol * math.sqrt(max(a + c - 2 * b, 0) / det)           # tol metres in barycentric units
    return s > -ms and t > -mt and s + t < 1 + mu

def check(o, ground=0.0, tol=0.006, weld=0.002, step=0.25, rays=96, samples=3, min_edge=0.02, decal=0.05, share=0.03):
    """-> (open_edges, inward) of a mesh object in Blender axes (x, -z, y of the game frame): lists of (point, metres) and (point, leaking rays).
    tol: how far an edge may be from the face it stands on; min_edge: open stretches shorter than this (m) are ignored;
    decal: a plate this close in front of a parallel face (a lamp on a soffit, a door leaf on its frame) needs no sides;
    share: part of the rays behind a face that must get out before it counts as seen from behind."""
    bm = bmesh.new(); bm.from_mesh(o.data); bm.transform(o.matrix_world)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld); bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_area() < 1e-7], context='FACES_ONLY')
    bm.normal_update(); bm.faces.ensure_lookup_table(); bm.faces.index_update(); tree = BVHTree.FromBMesh(bm)
    tri = [[tuple(v.co) for v in f.verts] for f in bm.faces]; opened, inward = [], []
    def on_face(p, n, dist): l, hn, i, _ = tree.ray_cast(p - n * 0.0005, -n, dist); return l is not None and hn.dot(n) > 0.98
    for e in bm.edges:
        if len(e.link_faces) != 1: continue
        a, b = e.verts[0].co, e.verts[1].co; L = (b - a).length
        if L < min_edge or (a.z <= ground + tol and b.z <= ground + tol): continue
        own = e.link_faces[0].index; n = max(3, int(L / step)); bad = []
        for k in range(n):
            p = a.lerp(b, (k + 0.5) / n)
            if p.z > ground + tol and not any(h[2] != own and _on_tri(p, tri[h[2]], tol) for h in tree.find_nearest_range(p, tol + 0.1)) and not on_face(p, e.link_faces[0].normal, decal): bad.append(p)
        if bad and len(bad) / n * L >= min_edge: opened.append((sum(bad, Vector((0, 0, 0))) / len(bad), len(bad) / n * L))
    few = _dirs(24)
    def outside(p, n): return any(d.dot(n) > 0.05 and d.z > 0 and tree.ray_cast(p, d)[0] is None for d in few)             # the sky is seen from here
    def leaky(q, d):
        loc, hn, _, _ = tree.ray_cast(q, d)
        if loc is None: return d.z >= 0                                        # down: into the ground
        return hn.dot(d) < 0 and loc.z > ground and outside(loc + hn * 0.001, hn)
    dirs = _dirs(rays * 2); rnd = random.Random(5)
    for f in bm.faces:
        n = f.normal; v = [w.co for w in f.verts]; leaks = cast = 0; area = f.calc_area(); at = Vector((0, 0, 0)); side = max((v[i] - v[i - 1]).length for i in range(3))
        back = [d for d in dirs if d.dot(n) < -0.05]
        for s in range(samples + min(12, int(area / 4))):
            r1, r2 = (2 / 3, 0.5) if not s else (math.sqrt(rnd.random()), rnd.random()); p = v[0] * (1 - r1) + v[1] * (r1 * (1 - r2)) + v[2] * (r1 * r2)
            if p.z <= ground or (s and min(1 - r1, r1 * (1 - r2), r1 * r2) * 2 * area / side < 0.02): continue      # 2 cm off the edges: there the faces next to it cross
            if on_face(p, n, decal) or any(abs(h[1].dot(n)) > 0.999 and h[2] != f.index for h in tree.find_nearest_range(p, 0.002)): continue
            cast += len(back)
            for d in back:
                if leaky(p - n * 0.001, d) and leaky(p - n * 0.005, d): leaks += 1; at += p      # twice: not a ray that slips past the edge of a post
        if leaks > share * cast: inward.append((at / leaks, leaks))
    bm.free(); return opened, inward

def report(o, name=None, log=print, limit=14, where=None, **kw):
    """Run `check` on one object and print what it finds; -> number of findings. where(x, y, z): text for a point of the game frame (default the point)."""
    opened, inward = check(o, **kw); name = name or o.name
    where = where or (lambda x, y, z: f'({x:.1f}, {y:.1f}, {z:.1f})')
    log(f'shell {name}: {len(opened)} open edges ({sum(w for _, w in opened):.1f} m), {len(inward)} faces seen from behind')
    for what, pts, unit in (('open edge', opened, 'm'), ('seen from behind', inward, 'rays')):
        for p, w, n in _groups(pts)[:limit]: log(f'   {what} at {where(p.x, p.z, -p.y)}: {w:.2f} {unit} in {n}')
    return len(opened) + len(inward)

def require_closed(objs, log=print, **kw):
    """Stop the script with exit code 1 when one of the LOD objects has a hole."""
    bad = sum(report(o, log=log, **kw) for o in objs)
    if bad: log(f'SHELL CHECK FAILED: {bad} findings, nothing exported'); sys.stdout.flush(); os._exit(1)
    log('shell check ok:', ', '.join(o.name for o in objs))

def selftest():
    """A block with a plant box on its roof and a board on its wall is closed; the same with one face missing, one turned in, or a wall that starts 0.8 m
    above the roof it stands on is not."""
    def block(name, skip=None, flip=None, lift=0.0):
        bm = bmesh.new()
        def box(x0, x1, y0, y1, z0, z1, bottom):
            V = lambda x, y, z: bm.verts.new((x, y, z)); c = Vector(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
            for q in ([(x0, y0), (x1, y0)], [(x1, y0), (x1, y1)], [(x1, y1), (x0, y1)], [(x0, y1), (x0, y0)]): bm.faces.new([V(*q[0], z0), V(*q[1], z0), V(*q[1], z1), V(*q[0], z1)])
            for z in ((z0, z1) if bottom else (z1,)): bm.faces.new([V(x0, y0, z), V(x1, y0, z), V(x1, y1, z), V(x0, y1, z)])
            bm.normal_update(); bm.faces.ensure_lookup_table()
            for f in bm.faces[-(6 if bottom else 5):]:
                if f.normal.dot(f.calc_center_median() - c) < 0: f.normal_flip()
        box(0, 40, 0, 20, 0, 10, False); box(10, 14, 5, 9, 10 + lift, 12, False); box(5, 9, -0.2, 0, 4, 5, True)
        bm.faces.ensure_lookup_table()
        if flip is not None: bm.faces[flip].normal_flip()
        if skip is not None: bm.faces.remove(bm.faces[skip])
        me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); return bpy.data.objects.new(name, me)
    ok = True
    for name, kw, closed in (('closed', {}, True), ('missing wall', dict(skip=0), False), ('missing roof', dict(skip=4), False), ('wall turned in', dict(flip=1), False),
                             ('plant box turned in', dict(flip=9), False), ('wall above its roof', dict(lift=0.8), False)):
        n = report(block(name, **kw), limit=0); good = (n == 0) == closed; ok &= good; print('  ', 'ok  ' if good else 'FAIL', name)
    return ok

if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:]
    if '--selftest' in argv: ok = selftest(); print('SELF TEST', 'ok' if ok else 'FAILED'); sys.stdout.flush(); os._exit(0 if ok else 1)
    def opt(k, d): return argv[argv.index(k) + 1] if k in argv else d
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(); bpy.ops.import_scene.gltf(filepath=argv[0])
    # share 0.1: rounded positions leave slits of a millimetre or two beside the mullions, and single rays find them
    obs = [o for o in bpy.context.scene.objects if o.type == 'MESH' and opt('--only', '') in o.name]
    bad = sum(report(o, ground=float(opt('--ground', 0)), tol=float(opt('--tol', 0.006)), share=0.1) for o in sorted(obs, key=lambda o: o.name))
    print('SHELL CHECK', 'FAILED' if bad else 'ok'); sys.stdout.flush(); os._exit(1 if bad else 0)

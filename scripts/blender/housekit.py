"""Kosice house modules: the kit the near ring assembles its houses from."""
import os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
from mathutils import Vector
from lib import reset, cli, log, srgb, export_glb, preview_scene, render_view

W, H = 3.0, 3.4
ROLE = {
    'plaster': ('plaster', 0xffffff), 'accent': ('accent', 0xffffff),
    'trim': ('detail', 0xf0ebdd), 'frame': ('detail', 0xf4f4f0), 'stone': ('detail', 0x8a8478), 'dark': ('detail', 0x2a2d32), 'door': ('detail', 0x5a3c28),
    'metal': ('detail', 0x4b4e54), 'joint': ('detail', 0x9c978c), 'slab': ('detail', 0xb9b5aa), 'glass': ('glass', 0xffffff),
    'wood': ('detail', 0x6b4a32), 'socle': ('detail', 0x9a9284),
}
CLASSES = ['plaster', 'accent', 'detail', 'glass']
ROLES = list(ROLE)
PI = math.pi

class Mod:
    """One module: faces tagged with a role and a hand-set occlusion; to_object writes UVs (metres), vertex colours and material slots."""
    def __init__(self, name):
        self.name = name; self.bm = bmesh.new(); self.rl = self.bm.faces.layers.int.new('role'); self.al = self.bm.faces.layers.float.new('ao')
        self.ul = self.bm.faces.layers.int.new('uvk'); self.uvs = []
    def V(self, x, y, z): return self.bm.verts.new((x, -z, y))                              # game (x east, y up, z south) -> Blender (x, -z, y)
    def face(self, pts, role, ao=1.0, n=None, uv=None):
        """One polygon, counter-clockwise seen from outside; with `n` (expected normal, game coordinates) the order is flipped when it faces the other way.
        `uv`: UVs per point instead of the planar metres (window panes carry pane-local UVs for the glass shader)."""
        if n is not None:
            a, b, c = [Vector(p) for p in pts[:3]]; g = (b - a).cross(c - a)
            # game coordinates are right-handed too (x east, y up, z south), so the plain cross product tells the side
            if g.dot(Vector(n)) < 0: pts = pts[::-1]; uv = uv[::-1] if uv else uv
        try: f = self.bm.faces.new([self.V(*p) for p in pts])
        except ValueError: return None
        f[self.rl] = ROLES.index(role); f[self.al] = ao
        if uv: self.uvs.append(uv); f[self.ul] = len(self.uvs)
        return f
    def solid(self, faces, role, ao=1.0):                                                    # closed shell: let Blender orient it
        fs = []
        for pts in faces:
            try: f = self.bm.faces.new([self.V(*p) for p in pts])
            except ValueError: continue
            f[self.rl] = ROLES.index(role); f[self.al] = ao; fs.append(f)
        bmesh.ops.recalc_face_normals(self.bm, faces=fs)
    def sbox(self, x0, x1, y0, y1, z0, z1, role, skip='', ao=None):
        """Box with only the faces that can be seen: skip any of 'f' (+z) 'b' (-z) 'l' (-x) 'r' (+x) 't' (+y) 'u' (-y); ao: {face: occlusion}."""
        ao = ao or {}
        F = {'f': [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], 'b': [(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)],
             'r': [(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)], 'l': [(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)],
             't': [(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)], 'u': [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)]}
        for k, pts in F.items():
            if k not in skip: self.face(pts, role, ao.get(k, 1.0))
    def prism(self, prof, z0, z1, role, ao=1.0):
        a = [(x, y, z0) for x, y in prof]; b = [(x, y, z1) for x, y in prof]; n = len(prof)
        self.solid([a, b] + [[a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]] for i in range(n)], role, ao)
    def lprism(self, prof, x0, x1, role, ao=1.0):
        a = [(x0, y, z) for z, y in prof]; b = [(x1, y, z) for z, y in prof]; n = len(prof)
        self.solid([a, b] + [[a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]] for i in range(n)], role, ao)
    def strip(self, prof, x0, x1, role, ao=1.0):
        """Open band along x: one quad per segment of the (z, y) profile, walked so that the visible side is on the right (bottom outwards, up the front, back along the top)."""
        for (z0, y0), (z1, y1) in zip(prof, prof[1:]):
            self.face([(x0, y0, z0), (x1, y0, z0), (x1, y1, z1), (x0, y1, z1)], role, ao)

    def to_object(self, mats):
        bm = self.bm
        uv = bm.loops.layers.uv.new('UVMap'); col = bm.loops.layers.float_color.new('Col')
        for f in bm.faces:
            f.normal_update(); n = f.normal; role = ROLES[f[self.rl]]; ao = f[self.al]; cls, hexc = ROLE[role]
            c = srgb(hexc); c = (c[0] * ao, c[1] * ao, c[2] * ao, 1.0)
            f.material_index = CLASSES.index(cls)
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)                                          # Blender normal: x = game x, y = -game z, z = game y
            own = self.uvs[f[self.ul] - 1] if f[self.ul] else None
            for k, l in enumerate(f.loops):
                p = l.vert.co; gx, gy, gz = p.x, p.z, -p.y
                if own: l[uv].uv = own[k]
                elif ay >= ax and ay >= az: l[uv].uv = (gx, gy)
                elif ax >= az: l[uv].uv = (gz, gy)
                else: l[uv].uv = (gx, gz)
                l[col] = c
        # one vertex per position: neighbouring wall cells share their edges, so no hairline cracks open between them
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        me = bpy.data.meshes.new(self.name); bm.to_mesh(me); bm.free()
        for p in me.polygons: p.use_smooth = False
        ob = bpy.data.objects.new(self.name, me); bpy.context.scene.collection.objects.link(ob)
        for m in mats: me.materials.append(m)
        return ob

def opening_wall(m, ox0, ox1, oy0, oy1, depth, x0=0.0, x1=W, y0=0.0, y1=H, role='plaster', ao=0.62):
    """Wall plate of a bay with a rectangular opening `depth` deep, and the reveals. The plate is a grid of cells round the opening that share
    their corners (no T-junctions: those leave hairline cracks that sparkle against the sky)."""
    xs = sorted({x0, ox0, ox1, x1}); ys = sorted({y0, oy0, oy1, y1})
    for xa, xb in zip(xs, xs[1:]):
        for ya, yb in zip(ys, ys[1:]):
            if xa >= ox0 and xb <= ox1 and ya >= oy0 and yb <= oy1: continue
            m.face([(xa, ya, 0), (xb, ya, 0), (xb, yb, 0), (xa, yb, 0)], role, 1.0, n=(0, 0, 1))
    z = -depth
    if ox0 > x0: m.face([(ox0, oy0, z), (ox0, oy0, 0), (ox0, oy1, 0), (ox0, oy1, z)], role, ao, n=(1, 0, 0))
    if x1 > ox1: m.face([(ox1, oy0, 0), (ox1, oy0, z), (ox1, oy1, z), (ox1, oy1, 0)], role, ao, n=(-1, 0, 0))
    if oy0 > y0: m.face([(ox0, oy0, z), (ox1, oy0, z), (ox1, oy0, 0), (ox0, oy0, 0)], role, ao, n=(0, 1, 0))
    if y1 > oy1: m.face([(ox0, oy1, 0), (ox1, oy1, 0), (ox1, oy1, z), (ox0, oy1, z)], role, ao * 0.8, n=(0, -1, 0))

def pane(m, x0, x1, y0, y1, z, role='glass', ao=1.0, room=False):
    """Glass. With `room` the pane carries UVs 0..1 over the opening (offset by 10 in v), and the game paints a room behind it like the far bake."""
    uv = [(0, 10), (1, 10), (1, 11), (0, 11)] if room else None
    m.face([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], role, ao, n=(0, 0, 1), uv=uv)

def window(m, cx, sill, w, h, depth, mull=1, trans=0, bar=0.06, frame='frame', z_glass=None, room=True):
    """Glazed opening (already cut in the wall): glass at the back, a frame of real bars 5 cm deep in front of it."""
    zg = -depth + 0.03 if z_glass is None else z_glass; x0, x1, y0, y1 = cx - w / 2, cx + w / 2, sill, sill + h
    pane(m, x0, x1, y0, y1, zg, room=room)
    zf = zg + 0.05
    def bar_(a0, a1, b0, b1, sk=''):
        m.sbox(a0, a1, b0, b1, zg, zf, frame, skip='b' + sk, ao={'l': 0.8, 'r': 0.8, 'u': 0.75, 't': 0.95})
    bar_(x0, x1, y0, y0 + bar, 'lru'); bar_(x0, x1, y1 - bar, y1, 'lrt'); bar_(x0, x0 + bar, y0 + bar, y1 - bar, 'ltu'); bar_(x1 - bar, x1, y0 + bar, y1 - bar, 'rtu')
    # mullions run full height, transoms are cut between them: overlapping bars would leave coplanar faces that flicker
    mxs = [x0 + w * (i + 1) / (mull + 1) for i in range(mull)]
    for mx in mxs: bar_(mx - bar / 2, mx + bar / 2, y0 + bar, y1 - bar, 'tu')
    xs = [x0 + bar] + [v for mx in mxs for v in (mx - bar / 2, mx + bar / 2)] + [x1 - bar]
    for i in range(trans):
        my = y0 + h * (i + 1) / (trans + 1)
        for a, b in zip(xs[::2], xs[1::2]): bar_(a, b, my - bar / 2, my + bar / 2, 'lr')

def rbox(m, x0, x1, y0, y1, z1, role, skip='', ao=None):
    """Relief standing out of the wall plane (z = 0) by z1; the back face is never drawn."""
    base = {'u': 0.7, 't': 1.0, 'l': 0.85, 'r': 0.85}; base.update(ao or {})
    m.sbox(x0, x1, y0, y1, 0.0, z1, role, skip='b' + skip, ao=base)

def casing(m, x0, x1, y0, y1, s=0.12, z1=0.05, role='trim'):
    """Flat surround round an opening: two jambs and a head, standing z1 off the wall."""
    rbox(m, x0 - s, x0, y0, y1, z1, role, skip='t'); rbox(m, x1, x1 + s, y0, y1, z1, role, skip='t'); rbox(m, x0 - s, x1 + s, y1, y1 + s, z1, role)

def sill_(m, x0, x1, y, over=0.15, z1=0.15, consoles=True, role='trim'):
    rbox(m, x0 - over, x1 + over, y - 0.08, y, z1, role)
    if consoles:
        for cx in (x0 - over + 0.12, x1 + over - 0.12): rbox(m, cx - 0.06, cx + 0.06, y - 0.22, y - 0.08, z1 - 0.04, role, ao={'u': 0.6})

def head(m, x0, x1, y, style, role='trim'):
    """Window head above the casing (y = top of the casing): frieze and hood, a shallow triangular or a segmental pediment."""
    cx = (x0 + x1) / 2
    if style == 'hood':
        rbox(m, x0, x1, y, y + 0.1, 0.03, role)
        rbox(m, x0 - 0.06, x1 + 0.06, y + 0.1, y + 0.18, 0.15, role, ao={'u': 0.62})
    elif style == 'consoles':
        for xc in (x0 + 0.05, x1 - 0.05): rbox(m, xc - 0.06, xc + 0.06, y - 0.2, y + 0.08, 0.09, role, ao={'u': 0.65})
        rbox(m, x0 - 0.08, x1 + 0.08, y + 0.08, y + 0.17, 0.16, role, ao={'u': 0.62})
    elif style == 'tri':
        a, b, top = x0 - 0.1, x1 + 0.1, y + 0.24
        rbox(m, a, b, y, y + 0.05, 0.13, role, ao={'u': 0.62})
        m.prism([(a, y + 0.05), (b, y + 0.05), (cx, top)], 0.0, 0.12, role)
    elif style == 'seg':
        r = (x1 - x0) / 2 + 0.1; pts = [(cx - r * math.cos(PI * k / 8), y + 0.05 + 0.2 * math.sin(PI * k / 8)) for k in range(9)]
        rbox(m, cx - r, cx + r, y, y + 0.05, 0.13, role, ao={'u': 0.62})
        m.face([(x, yy, 0.12) for x, yy in pts], role, n=(0, 0, 1))
        for (xa, ya), (xb, yb) in zip(pts, pts[1:]):
            m.face([(xa, ya, 0.0), (xb, yb, 0.0), (xb, yb, 0.12), (xa, ya, 0.12)], role, n=(-(yb - ya), xb - xa, 0))
    rbox(m, cx - 0.09, cx + 0.09, y - 0.14, y + 0.08, 0.1, role)                                   # keystone

def apron(m, x0, x1, y0, y1, role='trim', t=0.05):
    """Framed panel under a window: four flat strips."""
    rbox(m, x0, x1, y0, y0 + t, 0.025, role, skip='lr'); rbox(m, x0, x1, y1 - t, y1, 0.025, role, skip='lr')
    rbox(m, x0, x0 + t, y0 + t, y1 - t, 0.025, role, skip='tu'); rbox(m, x1 - t, x1, y0 + t, y1 - t, 0.025, role, skip='tu')

def lesene(m, x0, x1, y1=H - 0.004, z1=0.06, role='trim'):
    rbox(m, x0, x1, 0.0, y1, z1, role, skip=('l' if x0 <= 0 else '') + ('r' if x1 >= W else '') + 'u')

def seam_backers(m, y0=0.0, y1=H):
    """Plaster strips 1 cm behind the wall across the bay and storey seams: a crack between two instances shows plaster, not the sky."""
    z = -0.012
    for xa, xb in ((-0.03, 0.03), (W - 0.03, W + 0.03)): m.face([(xa, y0, z), (xb, y0, z), (xb, y1, z), (xa, y1, z)], 'plaster', 1.0, n=(0, 0, 1))
    for ya, yb in ((y0 - 0.03, y0 + 0.03), (y1 - 0.03, y1 + 0.03)): m.face([(0, ya, z), (W, ya, z), (W, yb, z), (0, yb, z)], 'plaster', 1.0, n=(0, 0, 1))

def plate(m, role='plaster', x0=0.0, x1=W, y0=0.0, y1=H):
    m.sbox(x0, x1, y0, y1, -0.05, 0, role, skip='blrtub')

def far_plate(m, windows, band=None):
    """Distant version: one plate with flat painted windows (a frame-coloured quad with the glass inside it). The quads stand 4 and 8 cm off the plate:"""
    plate(m); m.sbox(0, W, 0, H, -0.05, 0, 'plaster', skip='flrtu', ao={'b': 0.5})
    for (cx, sill, w, h) in windows:
        m.face([(cx - w / 2 - 0.06, sill - 0.06, 0.04), (cx + w / 2 + 0.06, sill - 0.06, 0.04), (cx + w / 2 + 0.06, sill + h + 0.06, 0.04), (cx - w / 2 - 0.06, sill + h + 0.06, 0.04)], 'frame')
        pane(m, cx - w / 2, cx + w / 2, sill, sill + h, 0.08)
    if band: m.face([(0, band[0], 0.04), (W, band[0], 0.04), (W, band[1], 0.04), (0, band[1], 0.04)], 'trim')

def joints(m, y0=0.0, y1=H):
    z = 0.03
    m.face([(0, y0, z), (0.05, y0, z), (0.05, y1, z), (0, y1, z)], 'joint'); m.face([(0, y0, z), (W, y0, z), (W, y0 + 0.05, z), (0, y0 + 0.05, z)], 'joint')

MODS = {}
CLOSED = ('old_cornice', 'old_parapet', 'old_dormer', 'pn_edge', 'pn_foot', 'mid_cornice', 'mid_parapet')
def module(name):
    m = Mod(name); MODS[name] = m; return m
def close_inside(m):
    """Interior wall 0.95 m behind the facade, facing into the house. Without it a camera inside a footprint would look at the back of every recess (thin slivers of reveals,"""
    m.sbox(0, W, 0, H, -0.95, -0.9, 'plaster', skip='flrtu', ao={'b': 0.5})

# Old town (Hlavna): classicist burgher houses. Ground floor: stone socle, rusticated piers, shop window in a stone surround, a string course;
# upper floors: tall casement windows in a casing with a sill on consoles, an apron panel, and a head (hood, consoles, shallow pediments).
WIN_W, WIN_H, SILL = 1.1, 1.66, 0.9
def old_bay(name, head_style, apron_=True, lesenes=True):
    m = module(name); x0, x1, top = 1.5 - WIN_W / 2, 1.5 + WIN_W / 2, SILL + WIN_H
    opening_wall(m, x0, x1, SILL, top, 0.24)
    window(m, 1.5, SILL, WIN_W, WIN_H, 0.24, mull=1, trans=1, bar=0.065)
    casing(m, x0, x1, SILL, top, s=0.12, z1=0.05)
    sill_(m, x0, x1, SILL)
    head(m, x0, x1, top + 0.12, head_style)
    if apron_: apron(m, x0, x1, 0.2, SILL - 0.26)
    if lesenes: lesene(m, 0.0, 0.16); lesene(m, W - 0.16, W)
    seam_backers(m)
    return m
old_bay('old_bay_a', 'hood', apron_=False, lesenes=False)
old_bay('old_bay_b', 'consoles')
old_bay('old_bay_c', 'tri')
old_bay('old_bay_d', 'seg')

def string_course(m, y0=2.98, y1=H):
    """Band between the ground floor and the first floor, with closed ends (a wall end shows its profile, not its inside)."""
    prof = [(0.0, y0), (0.06, y0), (0.06, y0 + 0.1), (0.14, y0 + 0.16), (0.18, y0 + 0.26), (0.18, y0 + 0.34), (0.06, y1), (0.0, y1)]
    m.strip(prof, 0, W, 'trim', 0.95)
    for x, sg in ((0.0, -1), (W, 1)): m.face([(x, y, z) for z, y in prof], 'trim', 0.9, n=(sg, 0, 0))

def rustication(m, spans, y0=0.45, y1=2.98, course=0.36, gap=0.05):
    """Courses of rusticated plaster on the piers: blocks 3.5 cm proud with recessed joints between them."""
    y = y0
    while y < y1 - 0.08:
        ya, yb = y, min(y1, y + course) - gap
        for a, b in spans: rbox(m, a, b, ya, yb, 0.035, 'plaster', skip='lr', ao={'u': 0.72, 't': 0.97})
        y += course

def socle(m): rbox(m, 0.0, W, 0.0, 0.45, 0.08, 'socle', skip='lr', ao={'t': 0.9})

m = module('old_shop')
ox0, ox1, oy1 = 0.5, 2.5, 2.55
opening_wall(m, ox0, ox1, 0.45, oy1, 0.34, ao=0.55)
window(m, 1.5, 0.45, ox1 - ox0, oy1 - 0.45, 0.34, mull=1, trans=1, bar=0.08, frame='wood')
m.sbox(ox0 + 0.08, ox1 - 0.08, 0.53, 0.82, -0.31, -0.22, 'wood', skip='b', ao={'t': 0.95})       # stall riser under the shop glass
casing(m, ox0, ox1, 0.45, oy1, s=0.16, z1=0.07)
rbox(m, 1.38, 1.62, oy1 - 0.06, oy1 + 0.3, 0.11, 'trim')                                         # keystone
socle(m); rustication(m, [(0.0, ox0 - 0.16), (ox1 + 0.16, W)]); string_course(m); seam_backers(m)

m = module('old_gate')
c0 = (1.5, 1.72)
def arc(r, steps=10): return [(c0[0] + r * math.cos(PI * k / steps), c0[1] + r * math.sin(PI * k / steps)) for k in range(steps + 1)]
plate(m)
m.face([(0.5, 0.0, 0.02), (2.5, 0.0, 0.02)] + [(x, y, 0.02) for x, y in arc(1.0)], 'dark', 0.8)
m.face([(0.62, 0.0, 0.04), (2.38, 0.0, 0.04)] + [(x, y, 0.04) for x, y in arc(0.88)], 'door', 0.9)
for xa, xb in ((0.62, 1.47), (1.53, 2.38)):                                                     # two leaves with raised panels
    for ya, yb in ((0.25, 1.0), (1.12, 1.62)):
        m.sbox(xa + 0.12, xb - 0.12, ya, yb, 0.04, 0.07, 'door', skip='b', ao={'u': 0.75, 't': 1.0, 'l': 0.85, 'r': 0.85})
m.sbox(1.47, 1.53, 0.0, 1.72, 0.04, 0.07, 'dark', skip='bu')
ri, ro = arc(1.0), arc(1.16)
for k in range(10):
    a, b, c, d = ri[k], ro[k], ro[k + 1], ri[k + 1]
    m.face([(a[0], a[1], 0.08), (b[0], b[1], 0.08), (c[0], c[1], 0.08), (d[0], d[1], 0.08)], 'trim')
    m.face([(b[0], b[1], 0.0), (c[0], c[1], 0.0), (c[0], c[1], 0.08), (b[0], b[1], 0.08)], 'trim')
    m.face([(d[0], d[1], 0.0), (a[0], a[1], 0.0), (a[0], a[1], 0.08), (d[0], d[1], 0.08)], 'trim', 0.7)
rbox(m, 0.34, 0.5, 0.45, 1.72, 0.08, 'trim', skip='t'); rbox(m, 2.5, 2.66, 0.45, 1.72, 0.08, 'trim', skip='t')
rbox(m, 1.39, 1.61, 2.56, 2.9, 0.12, 'trim')
socle(m); rustication(m, [(0.0, 0.34), (2.66, W)]); string_course(m)

m = module('old_cornice')
prof = [(-0.05, 0.0), (0.06, 0.0), (0.06, 0.14), (0.1, 0.17), (0.1, 0.3), (0.34, 0.33), (0.34, 0.42), (0.26, 0.45), (0.12, 0.52), (-0.05, 0.52)]
m.strip(prof, 0, W, 'trim', 0.95)
for x, sg in ((0.0, -1), (W, 1)): m.face([(x, y, z) for z, y in prof], 'trim', 0.9, n=(sg, 0, 0))
for k in range(12):                                                                              # dentils under the corona
    xc = (k + 0.5) * W / 12; m.sbox(xc - 0.055, xc + 0.055, 0.19, 0.3, 0.1, 0.2, 'trim', skip='bt', ao={'u': 0.6, 'f': 0.92, 'l': 0.8, 'r': 0.8})
m = module('old_parapet')
prof = [(-0.05, 0.0), (0.12, 0.0), (0.12, 0.4), (0.18, 0.42), (0.18, 0.5), (-0.08, 0.5), (-0.08, 0.0)]
m.strip(prof, 0, W, 'plaster')
for x, sg in ((0.0, -1), (W, 1)): m.face([(x, y, z) for z, y in prof], 'plaster', 0.9, n=(sg, 0, 0))

m = module('old_dormer')
opening_wall(m, 0.22, 1.08, 0.3, 1.02, 0.1, x1=1.3, y1=1.25, ao=0.6)
window(m, 0.65, 0.3, 0.86, 0.72, 0.1, mull=1, bar=0.05)
rbox(m, 0.1, 1.2, 0.2, 0.3, 0.1, 'trim')
m.sbox(0, 1.3, 0, 1.25, -1.4, -0.1, 'plaster', skip='fbtu')
m.face([(-0.05, 1.25, 0.0), (1.35, 1.25, 0.0), (0.65, 1.9, 0.0)], 'plaster', n=(0, 0, 1))
m.face([(-0.05, 1.25, 0.1), (-0.05, 1.25, -1.55), (0.65, 1.9, -1.55), (0.65, 1.9, 0.1)], 'accent', n=(-0.65, 0.7, 0))
m.face([(1.35, 1.25, -1.55), (1.35, 1.25, 0.1), (0.65, 1.9, 0.1), (0.65, 1.9, -1.55)], 'accent', n=(0.65, 0.7, 0))
far = module('old_far'); far_plate(far, [(1.5, SILL, WIN_W, WIN_H)], band=(3.28, H))
far = module('old_shop_far'); far_plate(far, [(1.5, 0.45, 2.0, 2.1)], band=(2.98, H))

PW, PH, PSILL = 1.5, 1.36, 0.9
def panel_window(m, cx=1.5, sill=PSILL, w=PW, h=PH, depth=0.14):
    opening_wall(m, cx - w / 2, cx + w / 2, sill, sill + h, depth, ao=0.6)
    window(m, cx, sill, w, h, depth, mull=1, bar=0.055)
    m.sbox(cx - w / 2 - 0.06, cx + w / 2 + 0.06, sill - 0.07, sill, 0, 0.12, 'slab', skip='b', ao={'u': 0.7})
m = module('pn_win'); panel_window(m); joints(m)
m = module('pn_blank'); panel_window(m, 1.5, 1.2, 0.62, 0.9, 0.1); joints(m)
m = module('pn_core')
opening_wall(m, 1.0, 2.0, 0.55, 3.0, 0.12, ao=0.6); window(m, 1.5, 0.55, 1.0, 2.45, 0.12, mull=1, trans=3, bar=0.05)
m.sbox(0, 0.5, 0, H, 0, 0.06, 'accent', skip='blrub'); m.sbox(2.5, W, 0, H, 0, 0.06, 'accent', skip='blrub'); joints(m)
m = module('pn_door')
opening_wall(m, 0.9, 2.1, 0.0, 2.25, 0.25, ao=0.55)
window(m, 1.5, 0.0, 1.2, 2.25, 0.25, mull=1, bar=0.07)
m.sbox(0.5, 2.5, 2.35, 2.5, -0.1, 0.85, 'slab', ao={'u': 0.7}); m.sbox(0.5, 2.5, 2.5, 2.58, 0.77, 0.85, 'metal', skip='b')
m.sbox(0.6, 2.4, 0, 0.15, 0, 0.45, 'slab', skip='bu')
m.sbox(0, 0.5, 0, H, 0, 0.06, 'accent', skip='blrub'); m.sbox(2.5, W, 0, H, 0, 0.06, 'accent', skip='blrub'); joints(m)
m = module('pn_loggia')
dd = 0.85; opening_wall(m, 0.4, 2.6, 0.3, 3.1, dd, ao=0.5)
m.sbox(0.4, 2.6, 0.0, 0.3, -dd, 0.12, 'slab', skip='bu', ao={'t': 0.9})
window(m, 1.0, 0.3, 0.8, 2.0, dd, mull=0, trans=2, bar=0.05); window(m, 2.0, 1.0, 0.9, 1.1, dd, mull=1, bar=0.05)
pane(m, 1.4, 1.6, 0.3, 3.1, -dd + 0.02, 'glass', 0.5)
m.sbox(0.4, 2.6, 0.3, 1.1, 0.02, 0.1, 'accent', skip='bu'); m.sbox(0.4, 2.6, 1.1, 1.18, 0.0, 0.12, 'frame', skip='bu')
joints(m)
m = module('pn_balcony')
opening_wall(m, 0.35, 2.65, 0.2, 2.5, 0.14, ao=0.6)
window(m, 1.5, 0.2, 2.3, 2.3, 0.14, mull=2, trans=0, bar=0.05)
m.sbox(0.2, 2.8, 0.0, 0.14, -0.05, 0.85, 'slab', skip='b', ao={'u': 0.7})
m.sbox(0.2, 2.8, 0.14, 1.1, 0.79, 0.85, 'accent', skip='bu'); m.sbox(0.2, 0.26, 0.14, 1.1, 0.0, 0.85, 'frame', skip='b'); m.sbox(2.74, 2.8, 0.14, 1.1, 0.0, 0.85, 'frame', skip='b')
m.sbox(0.2, 2.8, 1.1, 1.16, 0.0, 0.85, 'frame', skip='bu'); joints(m)
m = module('pn_edge')
m.strip([(-0.05, 0.0), (0.12, 0.0), (0.12, 0.7), (0.22, 0.72), (0.22, 0.82), (-0.05, 0.82), (-0.05, 0.0)], 0, W, 'plaster')
m = module('pn_foot'); m.sbox(0, W, 0, 0.5, -0.05, 0.05, 'stone', skip='blrub', ao={'t': 0.8})
far = module('pn_far'); far_plate(far, [(1.5, PSILL, PW, PH)]); joints(far)

m = module('mid_bay')
opening_wall(m, 0.4, 2.6, 0.95, 2.5, 0.18, ao=0.6)
window(m, 1.5, 0.95, 2.2, 1.55, 0.18, mull=1, trans=1, bar=0.06)
m.sbox(0.35, 2.65, 0.88, 0.95, 0, 0.1, 'trim', skip='b', ao={'u': 0.7}); m.sbox(0, W, 3.2, H, 0, 0.06, 'trim', skip='bu')
m = module('mid_ground')
opening_wall(m, 0.4, 2.6, 0.95, 2.5, 0.2, ao=0.6, y0=0.9)
m.sbox(0, W, 0, 0.9, -0.2, 0.08, 'stone', skip='blru', ao={'t': 0.85})
window(m, 1.5, 0.95, 2.2, 1.55, 0.2, mull=1, trans=1, bar=0.06)
m.sbox(0, W, 3.2, H, 0, 0.06, 'trim', skip='bu')
m = module('mid_door')
opening_wall(m, 0.8, 2.2, 0.0, 2.3, 0.3, ao=0.5); window(m, 1.5, 0.0, 1.4, 2.3, 0.3, mull=1, bar=0.07)
m.sbox(0.6, 2.4, 2.4, 2.55, -0.1, 0.85, 'slab', ao={'u': 0.7}); m.sbox(0.5, 2.5, 0, 0.14, 0, 0.45, 'slab', skip='bu')
m.sbox(0, W, 3.2, H, 0, 0.06, 'trim', skip='bu')
m = module('mid_cornice'); m.strip([(-0.05, 0.0), (0.1, 0.0), (0.1, 0.12), (0.22, 0.2), (0.22, 0.4), (-0.05, 0.4)], 0, W, 'trim', 0.95)
m = module('mid_parapet'); m.strip([(-0.05, 0.0), (0.1, 0.0), (0.1, 0.5), (0.16, 0.5), (0.16, 0.56), (-0.05, 0.56), (-0.05, 0.0)], 0, W, 'plaster')
far = module('mid_far'); far_plate(far, [(1.0, 0.95, 0.95, 1.55), (2.0, 0.95, 0.95, 1.55)], band=(3.2, H))

def make_mats():
    mats = []
    for c in CLASSES:
        mt = bpy.data.materials.new(f'kit_{c}'); mt.use_nodes = True
        b = mt.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (0.8, 0.8, 0.8, 1); b.inputs['Roughness'].default_value = 0.9
        mats.append(mt)
    return mats

def preview_mat(cls, tint):
    """Preview material: vertex colour x tint (plaster, accent) or a fixed pane colour (glass)."""
    mt = bpy.data.materials.new(f'pv_{cls}'); mt.use_nodes = True; nt = mt.node_tree; b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 0.85
    a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'Col'
    if cls == 'glass':
        b.inputs['Base Color'].default_value = srgb(0x2e4256); b.inputs['Roughness'].default_value = 0.15
    else:
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1.0
        nt.links.new(a.outputs['Color'], mx.inputs[6]); mx.inputs[7].default_value = srgb(tint) if cls in ('plaster', 'accent') else (1, 1, 1, 1)
        nt.links.new(mx.outputs[2], b.inputs['Base Color'])
    return mt

def previews(objs, folder):
    os.makedirs(folder, exist_ok=True)
    src = {o.name: o for o in objs}
    for o in objs: o.hide_render = True; o.hide_viewport = True
    preview_scene(objs)
    sc = bpy.context.scene
    def put(name, x, y, z, ry=0.0, sx=1.0, tint=(0xe8c9b4, 0xb4573c)):
        o = bpy.data.objects.new(name, src[name].data); sc.collection.objects.link(o)
        o.location = (x, -z, y); o.rotation_euler = (0, 0, ry); o.scale = (sx, 1, 1)
        for i, cls in enumerate(CLASSES):
            o.material_slots[i].link = 'OBJECT'; o.material_slots[i].material = preview_mat(cls, tint[0] if cls == 'plaster' else tint[1])
        return o
    def wall(x0, z0, ry, bays, rows, tint):
        c, s = math.cos(ry), math.sin(ry)
        for r, names in enumerate(rows):
            for i in range(bays):
                u = i * W; put(names[i % len(names)], x0 + u * c, r * H, z0 - u * s, ry, 1.0, tint)
    def house(x, z, bays, depth, rows, top, tint, flat=True):
        wall(x, z, 0.0, bays, rows, tint)
        wall(x + bays * W, z, PI / 2, depth, rows, tint)
        n = len(rows)
        for i in range(bays): put(top, x + i * W, n * H - 0.52 if top.endswith('cornice') and not top.startswith('pn') else n * H, z, 0.0, 1.0, tint)
        for i in range(depth): put(top, x + bays * W, n * H - 0.52 if top.endswith('cornice') and not top.startswith('pn') else n * H, z - i * W, PI / 2, 1.0, tint)
        slab = bpy.data.objects.new('roof', bpy.data.meshes.new('roof')); sc.collection.objects.link(slab)
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); bm.to_mesh(slab.data); bm.free()
        slab.scale = (bays * W, depth * W, 0.4); slab.location = (x + bays * W / 2, -(z - depth * W / 2), n * H + 0.0)
        slab.data.materials.append(preview_mat('detail', 0x777777))
    P = lambda a: (a[0], a[1], a[2])
    pastel = [(0xc9ddc6, 0xb4573c), (0xe9d89a, 0xa84c36), (0xe4a99a, 0x9a5a44)]
    x = 0.0
    for k, bays in enumerate((4, 3, 3)):
        rows = [['old_shop'] if k != 1 else ['old_shop', 'old_gate', 'old_shop'], ['old_bay_c', 'old_bay_d'] if k != 1 else ['old_bay_c', 'old_bay_b'], ['old_bay_b', 'old_bay_a'], ['old_bay_a', 'old_bay_b']][:3 + k % 2]
        house(x, 0, bays, 2, rows, 'old_cornice', pastel[k]); x += bays * W
    render_view(os.path.join(folder, 'old-front.png'), (x * 0.5 + 6, 5.5, 28), (x * 0.5, 7.0, 0), 38)
    render_view(os.path.join(folder, 'old-corner.png'), (x + 14, 4.0, 14), (x - 4, 6.5, 0), 40)
    render_view(os.path.join(folder, 'old-close.png'), (4.0, 2.6, 7.5), (4.5, 4.4, 0), 40)
    for o in list(sc.objects):
        if o.name not in src and o.type == 'MESH' and not o.name.startswith('ground'): bpy.data.objects.remove(o)
    sch = (0xc8c0ae, 0xe0a63a)
    rows = [['pn_door', 'pn_win', 'pn_win', 'pn_win'], ['pn_core', 'pn_win', 'pn_loggia', 'pn_win']] + [['pn_core', 'pn_win', 'pn_loggia', 'pn_win']] * 5
    rows[1:] = [['pn_core', 'pn_win', 'pn_balcony', 'pn_win']] * 4 + [['pn_core', 'pn_win', 'pn_loggia', 'pn_win']] * 2
    house(0, 0, 8, 2, rows, 'pn_edge', sch)
    render_view(os.path.join(folder, 'panel-front.png'), (12, 7.0, 36), (12, 9.0, 0), 38)
    render_view(os.path.join(folder, 'panel-close.png'), (6.0, 4.0, 10), (6.0, 5.2, 0), 40)
    for o in list(sc.objects):
        if o.name not in src and o.type == 'MESH' and not o.name.startswith('ground'): bpy.data.objects.remove(o)
    rows = [['mid_ground'], ['mid_bay'], ['mid_bay'], ['mid_bay']]; rows[0] = ['mid_ground', 'mid_door', 'mid_ground']
    house(0, 0, 6, 2, rows, 'mid_cornice', (0xe6e1d6, 0xb4573c))
    render_view(os.path.join(folder, 'mid-front.png'), (12, 6.0, 30), (9, 6.0, 0), 38)

def main():
    argv = cli(); out = argv[0] if argv else '/tmp/housekit.glb'
    for name, m in MODS.items():
        if name not in CLOSED and not name.endswith('_far'): close_inside(m)
    reset(); mats = make_mats(); objs = [m.to_object(mats) for m in MODS.values()]
    log('triangles', {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs})
    props = bpy.ops.export_scene.gltf.get_rna_type().properties
    log('colour options', [k for k in props.keys() if 'color' in k or 'colour' in k])
    export_glb(objs, out, colors='Col')
    if '--previews' in argv: previews(objs, argv[argv.index('--previews') + 1])

if __name__ == "__main__": main()

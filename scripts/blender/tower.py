"""Panel-block tower of the game: the stacked floor (three lit-window variants plus a flat LOD), the roof crown and the ground-floor lobby.
Kosice estates (Terasa, Juzna trieda, Tahanovce): renovated prefab blocks in ochre with cream loggia stacks and coloured parapets,
two-pane white windows, flat roofs with a parapet, a lift machine room and antennas; a shop on the ground floor."""
import os, sys, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import housekit as hk
from lib import reset, cli, log, export_glb, preview_scene, render_view, srgb

ROLE_TW = {
    'tw_wall': 0xdcae72, 'tw_stack': 0xefe5d0, 'tw_par': 0xc8682f, 'tw_in': 0xe4dccb, 'tw_tile': 0x7d746a, 'tw_roof': 0x55575a,
    'tw_cope': 0x9ea2a6, 'tw_green': 0x3f7f3a, 'tw_soil': 0x4a3a2c, 'tw_pave': 0xa9a397, 'tw_alu': 0xc4c8cc, 'tw_fascia': 0x2f6f5e,
}
for k, c in ROLE_TW.items(): hk.ROLE[k] = ('detail', c); hk.ROLES.append(k)

FW, FH = 4.0 * 0.985, 2.8 * 0.985          # the floor block, as large as the box it replaces (CFG.W, CFG.H scaled by 0.985)
LW, LH = 4.0 * 1.3, 2.4                     # lobby: CFG.W * 1.3, CFG.FOUND_H

class TMod(hk.Mod):
    """A module whose local wall frame (x along the wall, y up, z out of the wall) is placed on a side of a block by `T`."""
    def __init__(self, name):
        super().__init__(name); self.T = None
    def V(self, x, y, z):
        if self.T: x, y, z = self.T(x, y, z)
        return super().V(x, y, z)
    def side(self, k, w, half, y0=0.0):
        """Wall frame of side k (quarter turns from the +z side) of a square block `w` wide whose wall plane is `half` from the centre."""
        c, s = [(1, 0), (0, -1), (-1, 0), (0, 1)][k]
        def T(x, y, z):
            lx, lz = x - w / 2, half + z
            return (lx * c + lz * s, y + y0, -lx * s + lz * c)
        self.T = T

def wall(m, holes, x0, x1, y0, y1, role_at, ao=1.0, cuts=()):
    """Wall plane z = 0 cut into a grid on every opening edge (and at `cuts`), so cells share their corners; `role_at(x)` picks the finish by position."""
    xs = sorted({x0, x1, *[v for v in cuts if x0 < v < x1], *[v for h in holes for v in (h[0], h[1]) if x0 < v < x1]})
    ys = sorted({y0, y1, *[v for h in holes for v in (h[2], h[3]) if y0 < v < y1]})
    for xa, xb in zip(xs, xs[1:]):
        for ya, yb in zip(ys, ys[1:]):
            if any(xa >= h[0] - 1e-6 and xb <= h[1] + 1e-6 and ya >= h[2] - 1e-6 and yb <= h[3] + 1e-6 for h in holes): continue
            m.face([(xa, ya, 0), (xb, ya, 0), (xb, yb, 0), (xa, yb, 0)], role_at((xa + xb) / 2), ao, n=(0, 0, 1))

def reveals(m, x0, x1, y0, y1, d, role='tw_in', ao=0.72, floor=None):
    m.face([(x0, y0, -d), (x0, y0, 0), (x0, y1, 0), (x0, y1, -d)], role, ao, n=(1, 0, 0))
    m.face([(x1, y0, 0), (x1, y0, -d), (x1, y1, -d), (x1, y1, 0)], role, ao, n=(-1, 0, 0))
    m.face([(x0, y0, -d), (x1, y0, -d), (x1, y0, 0), (x0, y0, 0)], floor or role, ao + 0.1, n=(0, 1, 0))
    m.face([(x0, y1, 0), (x1, y1, 0), (x1, y1, -d), (x0, y1, -d)], role, ao * 0.8, n=(0, -1, 0))

def glazing(m, cx, sill, w, h, depth, lit, mull=1, trans=0, frame='frame', room=True, bar=0.06):
    """hk.window, with the pane's vertex colour marking a lit room (1.0) or a dark one (0.8): the game lights panes above 0.88."""
    n0 = len(m.bm.faces)
    hk.window(m, cx, sill, w, h, depth, mull=mull, trans=trans, bar=bar, frame=frame, room=room)
    m.bm.faces.ensure_lookup_table()
    for f in list(m.bm.faces)[n0:]:
        if hk.ROLES[f[m.rl]] == 'glass': f[m.al] = 1.0 if lit else 0.8

def tin_sill(m, x0, x1, y):
    m.sbox(x0 - 0.04, x1 + 0.04, y - 0.04, y, -0.02, 0.07, 'tw_cope', skip='b', ao={'u': 0.6})

WIN = (1.2, 0.86, 1.46)                     # width, sill, height of a room window

def floor_side(m, k, lit, lod):
    """One side of the floor block. Sides 0 and 2 carry a window and a loggia (mirrored), sides 1 and 3 two windows."""
    m.side(k, FW, FW / 2)
    ww, sill, wh = WIN
    if k in (0, 2):
        lo = (1.98, 3.72) if k == 0 else (0.22, 1.96)
        wx = 0.95 if k == 0 else 2.99
        stack = (lo[0] - 0.2, lo[1] + 0.22)
        joints = [(stack[0] - 0.015, stack[0] + 0.015), (stack[1] - 0.015, stack[1] + 0.015)] if k == 0 else [(stack[0] - 0.015, stack[0] + 0.015)]
        joints = [(a, b) for a, b in joints if 0.02 < a and b < FW - 0.02]
        role_at = lambda x: 'joint' if any(a <= x <= b for a, b in joints) else 'tw_stack' if stack[0] <= x <= stack[1] else 'tw_wall'
        ly0, ly1, D = 0.14, FH - 0.3, 0.95
        win = (wx - ww / 2, wx + ww / 2, sill, sill + wh)
        if lod:
            wall(m, [], 0, FW, 0, FH, lambda x: 'tw_wall')
            m.face([(stack[0], 0, 0.004), (stack[1], 0, 0.004), (stack[1], FH, 0.004), (stack[0], FH, 0.004)], 'tw_stack', n=(0, 0, 1))
            m.face([(lo[0], ly0, 0.008), (lo[1], ly0, 0.008), (lo[1], ly1, 0.008), (lo[0], ly1, 0.008)], 'dark', 0.5, n=(0, 0, 1))
            m.face([(lo[0], ly0, 0.012), (lo[1], ly0, 0.012), (lo[1], 1.12, 0.012), (lo[0], 1.12, 0.012)], 'tw_par', n=(0, 0, 1))
            hk.pane(m, *win[:2], *win[2:], 0.006, 'glass', 1.0 if lit[0] else 0.8, room=True)
            return
        wall(m, [win, (lo[0], lo[1], ly0, ly1)], 0, FW, 0, FH, role_at, cuts=[v for j in joints for v in j])
        reveals(m, *win, 0.14, ao=0.7, floor='tw_in')
        glazing(m, wx, sill, ww, wh, 0.14, lit[0])
        tin_sill(m, win[0], win[1], sill)
        # loggia: side walls, soffit and floor slab, the back wall with a balcony door and a window, the coloured parapet in front
        reveals(m, lo[0], lo[1], ly0, ly1, D, 'tw_in', ao=0.66, floor='slab')
        dx0, dx1, bx0, bx1 = (lo[0] + 0.16, lo[0] + 0.9, lo[0] + 1.02, lo[1] - 0.16) if k == 0 else (lo[1] - 0.9, lo[1] - 0.16, lo[0] + 0.16, lo[1] - 1.02)
        m.T, T0 = (lambda f: (lambda x, y, z: f(x, y, z - D)))(m.T), m.T
        door, bwin = (dx0, dx1, ly0, ly0 + 2.06), (bx0, bx1, 0.95, ly0 + 2.06)
        wall(m, [door, bwin], lo[0], lo[1], ly0, ly1, lambda x: 'tw_in', 0.62)
        for h in (door, bwin): reveals(m, *h, 0.1, 'frame', ao=0.75)
        glazing(m, (dx0 + dx1) / 2, ly0, dx1 - dx0, 2.06, 0.1, lit[1], mull=0, trans=1)
        glazing(m, (bx0 + bx1) / 2, 0.95, bx1 - bx0, ly0 + 2.06 - 0.95, 0.1, lit[1], mull=0)
        m.T = T0
        m.sbox(lo[0], lo[1], ly0, 1.12, -0.13, -0.025, 'tw_par', skip='lru', ao={'b': 0.7, 't': 0.95})
        m.sbox(lo[0], lo[1], 1.12, 1.16, -0.14, -0.015, 'metal', skip='lr', ao={'u': 0.5})
    else:
        wins = [(1.0, lit[0]), (FW - 1.0, lit[1])]
        holes = [(x - 0.55, x + 0.55, sill, sill + wh) for x, _ in wins]
        if lod:
            wall(m, [], 0, FW, 0, FH, lambda x: 'tw_wall')
            for (x, l), h in zip(wins, holes): hk.pane(m, h[0], h[1], h[2], h[3], 0.006, 'glass', 1.0 if l else 0.8, room=True)
            return
        wall(m, holes, 0, FW, 0, FH, lambda x: 'joint' if abs(x - FW / 2) < 0.015 else 'tw_wall', cuts=(FW / 2 - 0.015, FW / 2 + 0.015))
        for (x, l), h in zip(wins, holes):
            reveals(m, *h, 0.14, ao=0.7, floor='tw_in'); glazing(m, x, sill, 1.1, wh, 0.14, l); tin_sill(m, h[0], h[1], sill)

def floor(name, seed, lod=0):
    m = TMod(name); rnd = random.Random(seed)
    for k in range(4): floor_side(m, k, [rnd.random() < 0.45, rnd.random() < 0.45], lod)
    m.T = None; h = FW / 2
    m.face([(-h, FH, h), (h, FH, h), (h, FH, -h), (-h, FH, -h)], 'slab', 0.9, n=(0, 1, 0))
    m.face([(-h, 0, -h), (h, 0, -h), (h, 0, h), (-h, 0, h)], 'slab', 0.6, n=(0, -1, 0))
    return m

def recentre(m):
    """Floors are built from y = 0 up: move every vertex down by half a storey."""
    for v in m.bm.verts: v.co.z -= FH / 2

def crown():
    """Flat roof on top of the last floor (origin at the top face): parapet with a metal coping, membrane, lift machine room, stair exit, antennas, vents."""
    m = TMod('tw_crown'); h = FW / 2; t, ph = 0.14, 0.55
    for k in range(4):
        m.side(k, FW, h)
        m.face([(0, 0, 0), (FW, 0, 0), (FW, ph, 0), (0, ph, 0)], 'tw_wall', 1.0, n=(0, 0, 1))
        m.face([(t, ph, -t), (FW - t, ph, -t), (FW - t, 0.06, -t), (t, 0.06, -t)], 'tw_wall', 0.75, n=(0, 0, -1))
        e = 0.03 if k % 2 == 0 else -0.16                                                             # copings of sides 1 and 3 butt against the others
        m.sbox(-e, FW + e, ph, ph + 0.05, -t - 0.02, 0.03, 'tw_cope', skip='b' + ('' if k % 2 == 0 else 'lr'), ao={'u': 0.55})
    m.T = None
    m.face([(-h + t, 0.06, h - t), (h - t, 0.06, h - t), (h - t, 0.06, -h + t), (-h + t, 0.06, -h + t)], 'tw_roof', 0.85, n=(0, 1, 0))
    for (x0, x1, z0, z1, y1) in ((-1.55, 0.05, -1.55, -0.1, 1.75), (0.35, 1.45, -1.55, -0.55, 1.2)):
        m.sbox(x0, x1, 0.06, y1, z0, z1, 'tw_stack', skip='u', ao={'l': 0.9, 'b': 0.85})
        m.sbox(x0 - 0.08, x1 + 0.08, y1, y1 + 0.1, z0 - 0.08, z1 + 0.08, 'tw_cope', ao={'u': 0.6})
        m.sbox(x0 - 0.06, x1 + 0.06, 0.06, 0.2, z0 - 0.06, z1 + 0.06, 'tw_tile', skip='u', ao={'f': 0.8})
    m.sbox(-1.2, -0.45, 0.2, 1.25, -0.1, -0.06, 'metal', skip='bu', ao={'f': 0.9})                     # machine room door
    for i in range(4): m.sbox(-1.45, -1.3, 0.9 + i * 0.16, 0.98 + i * 0.16, -0.1, -0.03, 'dark', skip='b')  # louvres on the side
    m.sbox(0.65, 1.15, 0.2, 1.0, -0.55, -0.51, 'metal', skip='bu')                                    # stair exit door
    for (x, z) in ((1.25, 0.9), (-0.9, 1.1)):
        m.sbox(x - 0.16, x + 0.16, 0.06, 0.62, z - 0.16, z + 0.16, 'tw_stack', skip='u', ao={'u': 0.6})
        m.sbox(x - 0.2, x + 0.2, 0.62, 0.68, z - 0.2, z + 0.2, 'tw_cope')
    def mast(x, z, y0, hgt, arms):
        m.sbox(x - 0.03, x + 0.03, y0, hgt, z - 0.03, z + 0.03, 'metal', skip='u')
        for i, (y, l) in enumerate(arms):                                                             # Yagi booms with their elements
            m.sbox(x - 0.015, x + 0.015, y - 0.015, y + 0.015, z - l / 2, z + l / 2, 'metal')
            for j in range(5): zz = z - l / 2 + (j + 0.5) * l / 5; e = 0.42 - j * 0.05; m.sbox(x - e / 2, x + e / 2, y - 0.01, y + 0.01, zz - 0.01, zz + 0.01, 'metal')
    mast(-0.8, -0.85, 1.85, 3.9, [(3.6, 1.1), (3.05, 0.8)])
    mast(1.1, 1.2, 0.06, 2.2, [(2.0, 0.7)])
    return m

def lobby():
    """Ground floor below the first block: tiled socle, a grocery with aluminium shop fronts, a recessed entrance under a canopy on two posts,
    a fascia for the sign (its own object: the game prints the shop name on it), planters, a paved apron."""
    m = TMod('tw_lobby'); h = LW / 2; sy0, sy1, fy0, G = 0.45, 1.85, 2.1, 0.12
    for k in range(4):
        m.side(k, LW, h)
        if k == 0:
            ent = (1.7, 3.5, G, 2.0)
            fronts = [(0.3, 1.45, sy0, sy1), (3.75, 4.9, sy0, sy1)]
        elif k == 2:
            ent = None; fronts = [(3.6, 4.4, 1.25, 1.85)]
        else:
            ent = None; fronts = [(0.35, 2.4, sy0, sy1), (2.8, 4.85, sy0, sy1)]
        holes = fronts + ([ent] if ent else [])
        wall(m, holes, 0, LW, G, LH, lambda x: 'tw_stack')
        for (x0, x1, y0, y1) in fronts:
            reveals(m, x0, x1, y0, y1, 0.12, 'tw_alu', ao=0.75)
            glazing(m, (x0 + x1) / 2, y0, x1 - x0, y1 - y0, 0.12, True, mull=1 if x1 - x0 < 1.5 else 2, frame='tw_alu', bar=0.05)
            m.sbox(x0, x1, y0 - 0.04, y0, -0.02, 0.05, 'tw_cope', skip='b')
            if y0 < 0.6: hk.rbox(m, x0 - 0.06, x1 + 0.06, G, y0 - 0.04, 0.04, 'tw_tile', skip='u', ao={'t': 0.9})
        if k == 0:
            x0, x1, y0, y1 = ent; D = 0.7
            reveals(m, x0, x1, y0, y1, D, 'tw_tile', ao=0.7, floor='tw_pave')
            m.T, T0 = (lambda f: (lambda x, y, z: f(x, y, z - D)))(m.T), m.T
            door = (x0 + 0.3, x1 - 0.3, y0, 1.94)
            wall(m, [door], x0, x1, y0, y1, lambda x: 'tw_tile', 0.6)
            glazing(m, (door[0] + door[1]) / 2, y0, door[1] - door[0], door[3] - y0, 0.06, True, mull=1, trans=1, frame='tw_alu', room=False)
            reveals(m, *door, 0.06, 'tw_alu', ao=0.8)
            m.T = T0
            m.sbox(x0 - 0.3, x1 + 0.3, 2.0, 2.08, -0.02, 1.1, 'slab', skip='b', ao={'u': 0.6})               # canopy slab on two posts, under the sign
            for px in (x0 - 0.2, x1 + 0.2): m.sbox(px - 0.04, px + 0.04, G, 2.0, 0.96, 1.04, 'metal', skip='ut')
            m.sbox(0.25, 1.55, G, 0.55, 0.25, 1.05, 'tw_tile', skip='bu', ao={'t': 0.9})                     # planter boxes left and right of the entrance
            m.sbox(3.65, 4.95, G, 0.55, 0.25, 1.05, 'tw_tile', skip='bu', ao={'t': 0.9})
            for (a, b) in ((0.3, 1.5), (3.7, 4.9)):
                m.face([(a, 0.5, 1.0), (b, 0.5, 1.0), (b, 0.5, 0.3), (a, 0.5, 0.3)], 'tw_soil', 0.8, n=(0, 1, 0))
                for j in range(3):
                    cx = a + 0.2 + j * 0.4; m.prism([(cx - 0.2, 0.5), (cx + 0.2, 0.5), (cx + 0.12, 0.85), (cx - 0.12, 0.85)], 0.4, 0.9, 'tw_green', 0.85)
        # the fascia band over the shop fronts; on the street side the sign object covers it
        hk.rbox(m, 0.1, LW - 0.1, fy0, LH - 0.08, 0.1, 'tw_fascia' if k == 0 else 'tw_stack', skip='', ao={'u': 0.6})
    m.T = None
    m.face([(-h, LH, h), (h, LH, h), (h, LH, -h), (-h, LH, -h)], 'slab', 0.9, n=(0, 1, 0))
    p = h + 0.6                                                                                         # paved apron round the building, 12 cm high
    for k in range(4):
        m.side(k, LW, h)
        m.face([(0, G, 0), (LW, G, 0), (LW + 0.6, G, 0.6), (-0.6, G, 0.6)], 'tw_pave', 0.95, n=(0, 1, 0))
        m.face([(-0.6, 0, 0.6), (LW + 0.6, 0, 0.6), (LW + 0.6, G, 0.6), (-0.6, G, 0.6)], 'tw_tile', 0.8, n=(0, 0, 1))
    m.T = None
    return m

def sign():
    """The lettering board on the fascia of the street side (UV 0..1 over the board)."""
    m = TMod('tw_sign'); m.side(0, LW, LW / 2); z = 0.105
    m.face([(0.3, 2.14, z), (LW - 0.3, 2.14, z), (LW - 0.3, LH - 0.12, z), (0.3, LH - 0.12, z)], 'frame', n=(0, 0, 1), uv=[(0, 1), (1, 1), (1, 0), (0, 0)])                    # flipped: glTF turns v upside down
    return m

def preview_mat(cls):
    mt = bpy.data.materials.new(f'pv_{cls}'); mt.use_nodes = True; nt = mt.node_tree; b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 0.8
    if cls == 'glass': b.inputs['Base Color'].default_value = srgb(0x2e4256); b.inputs['Roughness'].default_value = 0.15
    else:
        a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'Col'; nt.links.new(a.outputs['Color'], b.inputs['Base Color'])
    return mt

def previews(objs, folder):
    os.makedirs(folder, exist_ok=True); src = {o.name: o for o in objs}
    for o in objs: o.hide_render = True; o.hide_viewport = True
    preview_scene(objs); sc = bpy.context.scene
    def put(name, y, x=0.0):
        o = bpy.data.objects.new(name + '_pv', src[name].data); sc.collection.objects.link(o); o.location = (x, 0, y)
        for sl in o.material_slots: cls = sl.material.name.split('_')[-1].split('.')[0]; sl.link = 'OBJECT'; sl.material = preview_mat(cls)
    for x, lod in ((0.0, ''), (-10.0, '_lod1')):
        put('tw_lobby', 0, x); put('tw_sign', 0, x)
        for i in range(7): put(f'tw_floor_{i % 3}{lod}', LH + 1.4 + i * 2.8, x)
        put('tw_crown', LH + 7 * 2.8, x)
    top = LH + 7 * 2.8
    render_view(os.path.join(folder, 'tower-game.png'), (23, 12, 0.5), (0, 8, 0), 40)
    render_view(os.path.join(folder, 'tower-front.png'), (6, 9, 22), (2, 11, 0), 40)
    render_view(os.path.join(folder, 'tower-crown.png'), (7, top + 4.5, 8), (0, top + 0.6, 0), 40)
    render_view(os.path.join(folder, 'tower-lobby.png'), (5, 2.4, 9.5), (0, 1.6, 0), 40)
    render_view(os.path.join(folder, 'tower-floor.png'), (3.5, 6.5, 6.5), (0.5, 6.0, 0), 40)
    render_view(os.path.join(folder, 'tower-lod.png'), (-4, 11, 22), (-6, 11, 0), 40)

def main():
    argv = cli(); out = argv[0] if argv else '/tmp/tower.glb'
    mods = []
    for v in range(3):
        for lod in (0, 1):
            m = floor(f'tw_floor_{v}' + ('_lod1' if lod else ''), 11 + v * 7, lod); m.T = None; recentre(m); mods.append(m)
    mods += [crown(), lobby(), sign()]
    reset(); mats = hk.make_mats(); objs = [m.to_object(mats) for m in mods]
    for o in objs:                                                                                       # only the slots in use: one primitive (draw call) per class
        idx = [p.material_index for p in o.data.polygons]; used = sorted(set(idx)); remap = {i: j for j, i in enumerate(used)}
        o.data.materials.clear()
        for i in used: o.data.materials.append(mats[i])
        for p, i in zip(o.data.polygons, idx): p.material_index = remap[i]
    log('triangles', {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs})
    export_glb(objs, out, colors='Col')
    if '--previews' in argv:
        previews(objs, argv[argv.index('--previews') + 1])

if __name__ == "__main__": main()

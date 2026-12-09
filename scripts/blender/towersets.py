"""Themed tower sets, one per Kosice plot (S0006 28), in the node contract of the Terasa panel-block tower (tower.py):
  tw_floor_0..2 (lit-window variants), tw_floor_0..2_lod1 (flat LOD for the Low preset), tw_floor_gold, tw_floor_gold_lod1 (perfect drop),
  tw_crown (origin on the roof plane of the last floor), tw_lobby (origin on the ground, 5.2 x 2.4 m), tw_sign (lettering board, UV 0..1).
Floors are 3.94 x 2.758 m round their centre, exactly the box the physics drops; relief stands at most 0.65 m off the walls.
Themes:
  terasa      panel block (tower.py geometry) plus its gold floor
  juzna       1950-60s Kosice city house: salmon render, cordon bands, two-light casements in flat surrounds, small balconies with steel rails, hipped tile roof
  kulturpark  brick loft like the old barracks / tobacco factory: red brick, pilasters, segmental brick arches, steel factory windows, sawtooth roof, chimney
  business    glass and steel: curtain wall with aluminium mullions, louvres and fins, a thin cantilevered roof plate on raking columns
  oldtown     Hlavna burgher house: yellow render, quoins, stucco surrounds with pediments, iron balconies, deep cornice, steep tile roof, corner turret
Gold floors keep the geometry of the normal floor; trim turns into the `kit_gold` material (metallic) and every pane into `kit_warmglass`.
Materials (GLB names; the game picks them by name): kit_detail (vertex colour), kit_glass (room glass, vertex red > 0.88 = lit room),
kit_gold (vertex colour x metal, gold floors only), kit_warmglass (warm lit glazing, gold floors only).
Run: Blender -b --factory-startup -P towersets.py -- <out folder> [--only juzna,business] [--previews <folder>]"""
import os, sys, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Vector
import housekit as hk
import tower as tw
from lib import reset, cli, log, export_glb, preview_scene, render_view, srgb

FW, FH, LW, LH = tw.FW, tw.FH, tw.LW, tw.LH
H2 = FW / 2
GAP = 0.045                       # the game stacks floors 2.8 m apart and the mesh is 2.758 m tall: bands reach this far down over the joint
TMod, reveals = tw.TMod, tw.reveals
PI = math.pi

for c in ('gold', 'warmglass', 'brick'):
    if c not in hk.CLASSES: hk.CLASSES.append(c)

def roles(d, cls='detail'):
    for k, c in d.items():
        if k not in hk.ROLE: hk.ROLES.append(k)
        hk.ROLE[k] = (cls, c)

roles({'au': 0xffc94f, 'au_dk': 0xdc9c2e, 'au_lt': 0xffe6a8}, 'gold')
roles({'wglass': 0xffffff}, 'warmglass')
roles({'span': 0x9aa6b4, 'skyglass': 0xc8d2dc}, 'glass')     # opaque spandrel glass, north-light glazing (vertex red < 0.88: never lit)

# ------------------------------------------------------------------ helpers in the wall frame of TMod.side (x along the wall, y up, z out)
def wall2(m, holes, x0, x1, y0, y1, role, ao=1.0, cx=(), cy=(), jit=None):
    """Wall plane z = 0 cut into a grid on every opening edge and at the extra cuts; `jit()` varies the shade per cell (brick)."""
    xs = sorted({x0, x1, *[v for v in cx if x0 < v < x1], *[v for h in holes for v in (h[0], h[1]) if x0 < v < x1]})
    ys = sorted({y0, y1, *[v for v in cy if y0 < v < y1], *[v for h in holes for v in (h[2], h[3]) if y0 < v < y1]})
    for xa, xb in zip(xs, xs[1:]):
        for ya, yb in zip(ys, ys[1:]):
            if any(xa >= h[0] - 1e-6 and xb <= h[1] + 1e-6 and ya >= h[2] - 1e-6 and yb <= h[3] + 1e-6 for h in holes): continue
            r = role((xa + xb) / 2, (ya + yb) / 2) if callable(role) else role
            m.face([(xa, ya, 0), (xb, ya, 0), (xb, yb, 0), (xa, yb, 0)], r, ao * (jit() if jit else 1.0), n=(0, 0, 1))

def pane(m, x0, x1, y0, y1, z, lit, room=True, role='glass'):
    uv = [(0, 10), (1, 10), (1, 11), (0, 11)] if room else None
    m.face([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], role, (1.0 if lit else 0.8) if role == 'glass' else 1.0, n=(0, 0, 1), uv=uv)

def sash(m, x0, x1, y0, y1, zg, lit, cols=(), rows=(), frame='frame', bar=0.06, fd=0.05, room=True, outer=True):
    """Glass at zg with a frame of real bars fd deep in front: mullions at x fractions `cols` run full height, transoms at y fractions `rows` sit between them."""
    pane(m, x0, x1, y0, y1, zg, lit, room)
    zf = zg + fd; ao = {'l': 0.8, 'r': 0.8, 'u': 0.72, 't': 0.95}
    def b(a0, a1, b0, b1, sk=''): m.sbox(a0, a1, b0, b1, zg, zf, frame, skip='b' + sk, ao=ao)
    ib = bar if outer else 0.0
    if outer:
        b(x0, x1, y0, y0 + bar, 'lru'); b(x0, x1, y1 - bar, y1, 'lrt'); b(x0, x0 + bar, y0 + bar, y1 - bar, 'ltu'); b(x1 - bar, x1, y0 + bar, y1 - bar, 'rtu')
    w = x1 - x0; h = y1 - y0
    mx = [x0 + w * f for f in cols]
    for c in mx: b(c - bar / 2, c + bar / 2, y0 + ib, y1 - ib, 'tu')
    xs = [x0 + ib] + [v for c in mx for v in (c - bar / 2, c + bar / 2)] + [x1 - ib]
    for f in rows:
        my = y0 + h * f
        for a, c in zip(xs[::2], xs[1::2]): b(a, c, my - bar / 2, my + bar / 2, 'lr')

def ext(k, d):
    """Span of a band round the block: sides 0 and 2 run past the corners by d and close them, sides 1 and 3 stop at the wall corners."""
    return (-d, FW + d, '') if k % 2 == 0 else (0.0, FW, 'lr')

def band(m, k, y0, y1, z1, role, ao=None, w=FW):
    x0, x1, sk = ext(k, z1) if w == FW else ((-z1, w + z1, '') if k % 2 == 0 else (0.0, w, 'lr'))
    a = {'u': 0.62, 't': 0.98, 'l': 0.85, 'r': 0.85}; a.update(ao or {})
    m.sbox(x0, x1, y0, y1, 0.0, z1, role, skip='b' + sk, ao=a)

def profile_band(m, k, prof, role, ao=0.95, w=FW):
    """Profiled cornice along the side: prof is a list of (z, y) from the wall at the bottom, out and up, back to the wall at the top."""
    d = max(z for z, _ in prof)
    x0, x1 = ((-d, w + d) if k % 2 == 0 else (0.0, w))
    for (za, ya), (zb, yb) in zip(prof, prof[1:]):
        if za == 0 and zb == 0: continue
        nrm = (0, -(zb - za), (yb - ya))
        m.face([(x0, ya, za), (x1, ya, za), (x1, yb, zb), (x0, yb, zb)], role, ao * (0.7 if nrm[1] < -1e-6 else 1.0), n=(0, nrm[1] or 0.0, nrm[2] or 0.0))
    if k % 2 == 0:
        for x, sg in ((x0, -1), (x1, 1)): m.face([(x, y, z) for z, y in prof], role, ao * 0.9, n=(sg, 0, 0))

def rail(m, x0, x1, y0, y1, z, step, role, t=0.022, sides=None):
    """Steel railing standing at z (front) from x0 to x1: top and bottom rails, flat bars (one outward quad each: the front is only ever seen
    from the street side); `sides` = depth of the side railings back to the wall (their bars two-sided: seen from both corners)."""
    n = max(2, int(round((x1 - x0) / step))); ya, yb = y0 + 0.03, y1 - 0.04
    m.sbox(x0, x1, yb, y1, z - 0.02, z + 0.02, role, skip='b' if sides else '', ao={'u': 0.6})
    m.sbox(x0, x1, y0, ya, z - 0.012, z + 0.012, role, skip='bu')
    for i in range(1, n):
        x = x0 + (x1 - x0) * i / n
        m.face([(x - t / 2, ya, z), (x + t / 2, ya, z), (x + t / 2, yb, z), (x - t / 2, yb, z)], role, 1.0, n=(0, 0, 1))
    if sides:
        ns = max(1, int(round(sides / step)))
        for xs, sg in ((x0, -1), (x1, 1)):
            m.sbox(xs - 0.02, xs + 0.02, y0, y1, z - 0.02, z + 0.02, role, skip='u')
            m.sbox(xs - 0.02, xs + 0.02, yb, y1, z - sides, z - 0.02, role, skip='bf', ao={'u': 0.6})
            for i in range(1, ns):
                zz = z - sides * i / ns
                for s2 in (1, -1): m.face([(xs, ya, zz - t / 2), (xs, ya, zz + t / 2), (xs, yb, zz + t / 2), (xs, yb, zz - t / 2)], role, 0.9 if s2 == sg else 0.75, n=(s2, 0, 0))

def beam(m, a, b, w, h, role, ao=1.0, up=(0, 1, 0)):
    a, b = Vector(a), Vector(b); d = (b - a).normalized(); u = Vector(up)
    s = d.cross(u)
    if s.length < 1e-4: s = Vector((1, 0, 0))
    s.normalize(); u2 = s.cross(d).normalized()
    c = [p + s * sx * w / 2 + u2 * sy * h / 2 for p in (a, b) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    q = [tuple(v) for v in c]
    m.solid([[q[0], q[1], q[2], q[3]], [q[4], q[7], q[6], q[5]], [q[0], q[4], q[5], q[1]], [q[1], q[5], q[6], q[2]], [q[2], q[6], q[7], q[3]], [q[3], q[7], q[4], q[0]]], role, ao)

def cyl(m, cx, cz, r0, r1, y0, y1, n, role, ao=1.0, top=True, phase=0.0, ao_fn=None):
    pts = [(math.cos(phase + 2 * PI * i / n), math.sin(phase + 2 * PI * i / n)) for i in range(n)]
    for i in range(n):
        (ca, sa), (cb, sb) = pts[i], pts[(i + 1) % n]
        a = ao * (ao_fn((ca + cb) / 2, (sa + sb) / 2) if ao_fn else 1.0)
        m.face([(cx + ca * r0, y0, cz + sa * r0), (cx + cb * r0, y0, cz + sb * r0), (cx + cb * r1, y1, cz + sb * r1), (cx + ca * r1, y1, cz + sa * r1)], role, a,
               n=((ca + cb) / 2, 0, (sa + sb) / 2))
    if top: m.face([(cx + c * r1, y1, cz + s * r1) for c, s in pts], role, ao * 0.9, n=(0, 1, 0))

def lathe(m, cx, cz, prof, n, role, ao=1.0, phase=0.0):
    """Surface of revolution through the (radius, y) profile, bottom to top; a zero radius closes the tip."""
    pts = [(math.cos(phase + 2 * PI * i / n), math.sin(phase + 2 * PI * i / n)) for i in range(n)]
    for (ra, ya), (rb, yb) in zip(prof, prof[1:]):
        for i in range(n):
            (c0, s0), (c1, s1) = pts[i], pts[(i + 1) % n]
            q = [(cx + c0 * ra, ya, cz + s0 * ra), (cx + c1 * ra, ya, cz + s1 * ra), (cx + c1 * rb, yb, cz + s1 * rb), (cx + c0 * rb, yb, cz + s0 * rb)]
            if rb < 1e-6: q = q[:3]
            elif ra < 1e-6: q = [q[0], q[2], q[3]]
            nr = (yb - ya); ny = -(rb - ra)
            m.face(q, role, ao * (0.75 if ny < -0.3 * abs(nr) else 1.0), n=((c0 + c1) / 2 * nr, ny, (s0 + s1) / 2 * nr))

def hip_roof(m, hx, hz, y0, rise, ridge, role, course=0.3, line=0.2, ao=1.0, line_ao=0.74):
    """Hipped roof over the rectangle +-hx, +-hz from eave height y0, a ridge `ridge` long along x; tile courses drawn as a light band and a shadow line."""
    top = y0 + rise; R0, R1 = (-ridge / 2, top, 0.0), (ridge / 2, top, 0.0)
    planes = [((-hx, y0, hz), (hx, y0, hz), R1, R0, (0, 1, 1)), ((hx, y0, -hz), (-hx, y0, -hz), R0, R1, (0, 1, -1)),
              ((hx, y0, hz), (hx, y0, -hz), R1, R1, (1, 1, 0)), ((-hx, y0, -hz), (-hx, y0, hz), R0, R0, (-1, 1, 0))]
    for e0, e1, t1, t0, nrm in planes:
        E0, E1, T0, T1 = map(Vector, (e0, e1, t0, t1))
        slope = ((E0 + E1) / 2 - (T0 + T1) / 2).length; nc = max(1, int(round(slope / course))); ts = []
        for i in range(nc): ts += [i / nc, (i + 1 - line) / nc]
        ts.append(1.0)
        for i, (ta, tb) in enumerate(zip(ts, ts[1:])):
            pa0, pa1, pb1, pb0 = E0.lerp(T0, ta), E1.lerp(T1, ta), E1.lerp(T1, tb), E0.lerp(T0, tb)
            pts = [tuple(pa0), tuple(pa1), tuple(pb1), tuple(pb0)]
            if (pb1 - pb0).length < 1e-5: pts = pts[:3]
            m.face(pts, role, ao * (line_ao if i % 2 else 1.0), n=nrm)
    return R0, R1

def roof_soffit(m, h, he, y, role, ao=0.55):
    for k in range(4):
        m.side(k, FW, h)
        m.face([(0, y, 0), (FW, y, 0), (FW + he - h, y, he - h), (-(he - h), y, he - h)], role, ao, n=(0, -1, 0))
    m.T = None

def roof_pt(hx, hz, y0, rise, ridge, plane, s, t):
    """Point on a hip roof plane: s along the eave (0..1), t up the slope (0..1); plane 0 = +z, 1 = -z, 2 = +x, 3 = -x."""
    top = y0 + rise; R0, R1 = Vector((-ridge / 2, top, 0)), Vector((ridge / 2, top, 0))
    E = [((-hx, y0, hz), (hx, y0, hz), R0, R1), ((hx, y0, -hz), (-hx, y0, -hz), R1, R0), ((hx, y0, hz), (hx, y0, -hz), R1, R1), ((-hx, y0, -hz), (-hx, y0, hz), R0, R0)][plane]
    a, b = Vector(E[0]).lerp(Vector(E[1]), s), E[2].lerp(E[3], s)
    return a.lerp(b, t)

def roof_quad(m, hx, hz, y0, rise, ridge, plane, s0, s1, t0, t1, role, ao=1.0, off=0.025):
    nrm = [(0, 1, 1), (0, 1, -1), (1, 1, 0), (-1, 1, 0)][plane]; nv = Vector(nrm).normalized() * off
    pts = [tuple(roof_pt(hx, hz, y0, rise, ridge, plane, s, t) + nv) for s, t in ((s0, t0), (s1, t0), (s1, t1), (s0, t1))]
    m.face(pts, role, ao, n=nrm)

def chimney(m, x, z, w, d, y0, y1, role, cap, ao=1.0):
    m.sbox(x - w / 2, x + w / 2, y0, y1, z - d / 2, z + d / 2, role, skip='u', ao={'l': 0.85, 'b': 0.8, 't': 0.5})
    m.sbox(x - w / 2 - 0.05, x + w / 2 + 0.05, y1, y1 + 0.07, z - d / 2 - 0.05, z + d / 2 + 0.05, cap, ao={'u': 0.55})
    m.sbox(x - w / 2 + 0.06, x + w / 2 - 0.06, y1 + 0.07, y1 + 0.1, z - d / 2 + 0.06, z + d / 2 - 0.06, 'dark', skip='u')

def mast(m, x, z, y0, hgt, arms, role='metal'):
    m.sbox(x - 0.03, x + 0.03, y0, hgt, z - 0.03, z + 0.03, role, skip='u')
    for (y, l) in arms:
        m.sbox(x - 0.015, x + 0.015, y - 0.015, y + 0.015, z - l / 2, z + l / 2, role)
        for j in range(4): zz = z - l / 2 + (j + 0.5) * l / 4; e = 0.4 - j * 0.06; m.sbox(x - e / 2, x + e / 2, y - 0.01, y + 0.01, zz - 0.01, zz + 0.01, role)

def apron_paving(m, pave, edge):
    """Paved apron 0.6 m round the lobby, 12 cm high (as the Terasa lobby)."""
    G = 0.12
    for k in range(4):
        m.side(k, LW, LW / 2)
        m.face([(0, G, 0), (LW, G, 0), (LW + 0.6, G, 0.6), (-0.6, G, 0.6)], pave, 0.95, n=(0, 1, 0))
        m.face([(-0.6, 0, 0.6), (LW + 0.6, 0, 0.6), (LW + 0.6, G, 0.6), (-0.6, G, 0.6)], edge, 0.8, n=(0, 0, 1))
    m.T = None

def caps(m, h, top_role, bottom_role='slab'):
    m.T = None
    m.face([(-h, FH, h), (h, FH, h), (h, FH, -h), (-h, FH, -h)], top_role, 0.9, n=(0, 1, 0))
    m.face([(-h, 0, -h), (h, 0, -h), (h, 0, h), (-h, 0, h)], bottom_role, 0.6, n=(0, -1, 0))

def sign_board(name, y0, y1, z, w=2.8, side=0):
    """The lettering board (UV 0..1 over the board, flipped: glTF turns v upside down); the game prints the plot's sign on it."""
    m = TMod(name); m.side(side, LW, LW / 2); x0 = (LW - w) / 2
    m.face([(x0, y0, z), (x0 + w, y0, z), (x0 + w, y1, z), (x0, y1, z)], 'frame', n=(0, 0, 1), uv=[(0, 1), (1, 1), (1, 0), (0, 0)])
    m.T = None
    return m

def lod_side(m, k, base, quads):
    """Flat LOD side: the wall quad and coloured quads stacked a few millimetres off it; quads = [(x0, x1, y0, y1, role, ao, glass_lit or None)]."""
    m.side(k, FW, H2)
    m.face([(0, 0, 0), (FW, 0, 0), (FW, FH, 0), (0, FH, 0)], base, 1.0, n=(0, 0, 1))
    for i, (x0, x1, y0, y1, role, ao, lit) in enumerate(quads):
        z = 0.004 * (i + 1)
        if lit is not None: pane(m, x0, x1, y0, y1, z, lit, room=True, role=role)
        else: m.face([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], role, ao, n=(0, 0, 1))

def goldify(m, mapping):
    """Gold floor: trim roles turn into gold roles (kit_gold), every pane into warm lit glazing (kit_warmglass)."""
    idx = {hk.ROLES.index(a): hk.ROLES.index(b) for a, b in mapping.items()}
    g, wg = hk.ROLES.index('glass'), hk.ROLES.index('wglass')
    for f in m.bm.faces:
        r = f[m.rl]
        if r == g: f[m.rl] = wg; f[m.al] = 1.0
        elif r in idx: f[m.rl] = idx[r]
    return m

# ================================================================== JUZNA: 1950-60s city house
roles({'jz_wall': 0xd9bf9c, 'jz_trim': 0xf1e8d6, 'jz_in': 0xe9ddcb, 'jz_sill': 0xb9b2a4, 'jz_slab': 0xc9c2b4, 'jz_rail': 0x37433b, 'jz_soc': 0xbf9f7f,
       'jz_groove': 0x8f6c55, 'jz_trav': 0xd9d0b9, 'jz_shop': 0x5b3c27, 'jz_tile': 0xa24a32, 'jz_tile_dk': 0x7e3524, 'jz_gut': 0x8b9096,
       'jz_box': 0x6b4b31, 'jz_green': 0x4d7f3b, 'jz_bloom': 0xc8443a, 'jz_pave': 0xa8a294, 'jz_kerb': 0x8d887d,
       'jz_wall_g': 0xf7ead2})
JZ_X = (0.99, 2.95)

def jz_floor(name, seed, lod=0, gold=False):
    m = TMod(name); rnd = random.Random(seed)
    for k in range(4):
        bi = 1 if k in (0, 1) else 0                                                   # pinwheel: every side shows a balcony to the game cameras
        lit = [rnd.random() < 0.45 for _ in range(2)]
        if lod:
            q = [(0, FW, -0.0, 0.14, 'jz_trim', 1.0, None)]
            for i, cx in enumerate(JZ_X):
                if i == bi:
                    q += [(cx - 0.78, cx + 0.78, 0.04, 0.2, 'jz_slab', 0.8, None), (cx - 0.43, cx + 0.43, 0.2, 2.26, 'glass', 1, lit[i]), (cx - 0.78, cx + 0.78, 0.2, 1.12, 'jz_rail', 0.9, None)]
                else:
                    q += [(cx - 0.6, cx + 0.6, 0.72, 2.35, 'jz_trim', 1.0, None), (cx - 0.51, cx + 0.51, 0.78, 2.26, 'glass', 1, lit[i])]
            lod_side(m, k, 'jz_wall', q); continue
        m.side(k, FW, H2)
        holes = []
        for i, cx in enumerate(JZ_X):
            holes.append((cx - 0.43, cx + 0.43, 0.18, 2.26) if i == bi else (cx - 0.51, cx + 0.51, 0.8, 2.26))
        wall2(m, holes, 0, FW, 0.14, FH, 'jz_wall')
        band(m, k, -GAP, 0.14, 0.045, 'jz_trim')                                       # cordon at the floor line, over the stacking joint
        for i, (x0, x1, y0, y1) in enumerate(holes):
            door = i == bi
            reveals(m, x0, x1, y0, y1, 0.22, 'jz_in', ao=0.7, floor='jz_sill')
            sash(m, x0, x1, y0, y1, -0.19, lit[i], cols=(0.5,), rows=((0.78,) if door else (0.7,)), bar=0.06)
            if door: m.sbox(x0 + 0.06, x1 - 0.06, y0 + 0.06, y0 + 0.5, -0.19, -0.13, 'frame', skip='b', ao={'t': 0.9, 'u': 0.7})   # door panel under the glass
            hk.casing(m, x0, x1, y0, y1, s=0.09, z1=0.028, role='jz_trim')
            if not door: m.sbox(x0 - 0.06, x1 + 0.06, y0 - 0.06, y0, -0.02, 0.07, 'jz_sill', skip='b', ao={'u': 0.6})
            else:
                cx = (x0 + x1) / 2; bx0, bx1, D = cx - 0.78, cx + 0.78, 0.62
                m.sbox(bx0, bx1, 0.05, 0.18, 0.0, D, 'jz_slab', skip='b', ao={'u': 0.55, 't': 0.95})
                rail(m, bx0 + 0.03, bx1 - 0.03, 0.18, 1.14, D - 0.03, 0.15, 'jz_rail', sides=D - 0.05)
                if (seed + k) % 3 == 0:                                              # flower box on the rail
                    m.sbox(bx0 + 0.15, bx0 + 0.95, 0.95, 1.13, D - 0.24, D - 0.06, 'jz_box', skip='b', ao={'u': 0.6})
                    for j in range(4):
                        x = bx0 + 0.25 + j * 0.2
                        m.prism([(x - 0.1, 1.13), (x + 0.1, 1.13), (x + 0.07, 1.32), (x - 0.07, 1.32)], D - 0.22, D - 0.08, 'jz_bloom' if j % 2 else 'jz_green', 0.9)
    caps(m, H2, 'slab')
    if gold: goldify(m, {'jz_trim': 'au_lt', 'jz_rail': 'au', 'frame': 'au', 'jz_sill': 'au_dk', 'jz_wall': 'jz_wall_g'})
    return m

def jz_crown():
    m = TMod('tw_crown'); prof = [(0, -GAP), (0.06, -GAP), (0.06, 0.14), (0.12, 0.18), (0.14, 0.24), (0.3, 0.34), (0.34, 0.4), (0.34, 0.46), (0, 0.46)]
    for k in range(4): m.side(k, FW, H2); profile_band(m, k, prof, 'jz_trim')
    m.T = None
    he = H2 + 0.42; y0 = 0.46
    roof_soffit(m, H2 + 0.34, he, y0, 'jz_trim', 0.6)
    for k in range(4):                                                              # gutter on the eaves
        m.side(k, FW, H2)
        a = he - H2
        m.sbox(-a if k % 2 == 0 else -a + 0.1, FW + a if k % 2 == 0 else FW + a - 0.1, y0 - 0.08, y0 + 0.05, a - 0.1, a + 0.02, 'jz_gut', skip='' if k % 2 == 0 else 'lr', ao={'u': 0.6})
    m.T = None
    rise, ridge = 1.9, 0.9
    R0, R1 = hip_roof(m, he, he, y0 + 0.02, rise, ridge, 'jz_tile', course=0.32)
    top = y0 + 0.02 + rise
    for a, b in (((-he, y0 + 0.02, he), R0), ((he, y0 + 0.02, he), R1), ((he, y0 + 0.02, -he), R1), ((-he, y0 + 0.02, -he), R0), (R0, R1)):
        beam(m, Vector(a) + Vector((0, 0.05, 0)), Vector(b) + Vector((0, 0.05, 0)), 0.14, 0.09, 'jz_tile_dk')
    for (x, z, w, d) in ((-0.95, 0.55, 0.42, 0.62), (1.05, -0.6, 0.42, 0.62)):
        chimney(m, x, z, w, d, 1.0, top + 0.55, 'jz_wall', 'jz_sill')
    for plane, s in ((0, 0.62), (2, 0.35)):                                          # roof windows
        roof_quad(m, he, he, y0 + 0.02, rise, ridge, plane, s - 0.09, s + 0.09, 0.32, 0.56, 'jz_gut', 1.0, 0.03)
        roof_quad(m, he, he, y0 + 0.02, rise, ridge, plane, s - 0.075, s + 0.075, 0.345, 0.54, 'skyglass', 1.0, 0.04)
    mast(m, -0.95, 0.55, top + 0.62, top + 2.4, [(top + 2.2, 1.0), (top + 1.7, 0.7)])
    return m

def jz_lobby():
    m = TMod('tw_lobby'); h = LW / 2; G = 0.12; fy0, fy1 = 1.98, 2.34
    for k in range(4):
        m.side(k, LW, h)
        if k == 0: shops = [(0.3, 1.75), (3.45, 4.9)]; ent = (2.12, 3.08)
        elif k == 2: shops = [(0.5, 1.5)]; ent = (3.6, 4.5)
        else: shops = [(0.35, 2.45), (2.75, 4.85)]; ent = None
        holes = [(a, b, 0.52, 1.86) for a, b in shops] + ([(ent[0], ent[1], G, 1.86)] if ent else [])
        wall2(m, holes, 0, LW, G, LH, 'jz_soc', cy=(0.52, fy0, fy1))
        piers = [(a, b) for a, b in zip([0] + [v for hh in sorted(holes) for v in (hh[1],)], [hh[0] for hh in sorted(holes)] + [LW]) if b - a > 0.05]
        for y in (0.82, 1.14, 1.46):                                                  # rusticated piers: groove lines
            for a, b in piers: m.face([(a, y - 0.012, 0.004), (b, y - 0.012, 0.004), (b, y + 0.012, 0.004), (a, y + 0.012, 0.004)], 'jz_groove', 1.0, n=(0, 0, 1))
        for a, b in piers: hk.rbox(m, a, b, G, 0.5, 0.05, 'jz_trav', skip='lr', ao={'t': 0.9})
        for (x0, x1, y0, y1) in holes:
            dr = y0 < 0.3
            reveals(m, x0, x1, y0, y1, 0.42 if dr else 0.2, 'jz_trav' if dr else 'jz_in', ao=0.7, floor='jz_pave' if dr else 'jz_sill')
            if dr:
                m.T, T0 = (lambda f: (lambda x, y, z: f(x, y, z - 0.42)))(m.T), m.T
                sash(m, x0, x1, y0, y1, 0.03, True, cols=(0.5,), rows=(0.76,), frame='jz_shop', bar=0.07, room=False)
                m.sbox(x0 + 0.07, x1 - 0.07, y0 + 0.07, y0 + 0.75, 0.03, 0.06, 'jz_shop', skip='b', ao={'t': 0.9})
                m.T = T0
            else:
                n = 1 if x1 - x0 < 1.2 else 2
                sash(m, x0, x1, y0, y1, -0.17, True, cols=tuple((i + 1) / (n + 1) for i in range(n)), rows=(0.78,), frame='jz_shop', bar=0.06, room=True)
                m.sbox(x0 - 0.04, x1 + 0.04, y0 - 0.05, y0, -0.02, 0.06, 'jz_sill', skip='b')
        # fascia over the shop fronts (the sign sits on it on the street side), cornice on top
        hk.rbox(m, 0.1, LW - 0.1, fy0, fy1, 0.08, 'jz_trim', ao={'u': 0.6})
        band(m, k, fy1, LH, 0.14, 'jz_trim', w=LW)
        if k == 0:                                                                    # thin concrete canopy over the entrance, 1950s style
            m.sbox(1.85, 3.35, 1.88, 1.95, 0.0, 0.95, 'jz_slab', ao={'u': 0.55})
    m.T = None
    m.face([(-h, LH, h), (h, LH, h), (h, LH, -h), (-h, LH, -h)], 'slab', 0.9, n=(0, 1, 0))
    apron_paving(m, 'jz_pave', 'jz_kerb')
    for x in (-1.85, 1.85):                                                             # two benches by the entrance
        m.sbox(x - 0.55, x + 0.55, 0.42, 0.48, 2.95, 3.25, 'jz_shop', ao={'u': 0.6})
        for xx in (x - 0.45, x + 0.45): m.sbox(xx - 0.04, xx + 0.04, 0.12, 0.42, 3.0, 3.2, 'metal', skip='u')
    return m

# ================================================================== KULTURPARK: brick loft
roles({'kp_brick': 0xb4614a, 'kp_dk': 0x8e4331, 'kp_cor': 0xa45540, 'kp_in': 0x9a5240, 'kp_plinth': 0x6a3a30}, 'brick')
roles({'kp_con': 0xbdb6a8, 'kp_steel': 0x2a2e33,
       'kp_roof': 0x50555a, 'kp_door': 0x30353a, 'kp_pave': 0x9c968b, 'kp_kerb': 0x77736b, 'kp_tank': 0x3b4046, 'kp_soil': 0x4a3a2c, 'kp_lod': 0x96503c, 'kp_lod_dk': 0x763828})
KP_X = (0.99, 2.95); KP_W = 1.22; KP_S, KP_T = 0.5, 2.22

def brick_jit(seed):
    r = random.Random(seed); return lambda: 0.94 + 0.08 * r.random()

def seg_arch(m, x0, x1, y, rise, thick, z1, role, n=6, ao=1.0):
    """Segmental brick arch over an opening, standing z1 off the wall: flat underside at y, curved top."""
    cx, hw = (x0 + x1) / 2, (x1 - x0) / 2
    top = [(cx - hw * math.cos(PI * i / n), y + thick * 0.45 + rise * math.sin(PI * i / n)) for i in range(n + 1)]
    m.face([(x0, y, z1), (x1, y, z1)] + [(x, yy, z1) for x, yy in reversed(top)], role, ao, n=(0, 0, 1))
    for (xa, ya), (xb, yb) in zip(top, top[1:]):
        m.face([(xa, ya, 0), (xb, yb, 0), (xb, yb, z1), (xa, ya, z1)], role, ao * 0.9, n=(-(yb - ya), xb - xa, 0))
    m.face([(x0, y, 0), (x0, y, z1), (x0, top[0][1], z1), (x0, top[0][1], 0)], role, ao * 0.85, n=(-1, 0, 0))
    m.face([(x1, y, z1), (x1, y, 0), (x1, top[-1][1], 0), (x1, top[-1][1], z1)], role, ao * 0.85, n=(1, 0, 0))
    m.face([(x0, y, 0), (x1, y, 0), (x1, y, z1), (x0, y, z1)], role, ao * 0.6, n=(0, -1, 0))

def pilaster(m, k, x0, x1, y0, y1, z1, role, jit=None):
    """Brick pier standing out of the wall; at the corners the even sides wrap round, the odd ones stop at the corner."""
    sk = 'b'
    if x0 <= 0: x0, sk = (-z1, sk) if k % 2 == 0 else (0.0, sk + 'l')
    if x1 >= FW: x1, sk = (FW + z1, sk) if k % 2 == 0 else (FW, sk + 'r')
    m.sbox(x0, x1, y0, y1, 0.0, z1, role, skip=sk + 'u', ao={'l': 0.85, 'r': 0.85, 't': 0.9, 'f': jit() if jit else 1.0})

def kp_floor(name, seed, lod=0, gold=False):
    m = TMod(name); rnd = random.Random(seed); jit = brick_jit(seed * 7 + 1)
    for k in range(4):
        lit = [rnd.random() < 0.5 for _ in range(2)]
        if lod:
            q = [(0, FW, 0.0, 0.16, 'kp_lod_dk', 1.0, None)]
            for i, cx in enumerate(KP_X):
                q += [(cx - KP_W / 2 - 0.06, cx + KP_W / 2 + 0.06, KP_T, KP_T + 0.24, 'kp_lod_dk', 1.0, None), (cx - KP_W / 2 - 0.06, cx + KP_W / 2 + 0.06, KP_S - 0.06, KP_S, 'kp_con', 1.0, None),
                      (cx - KP_W / 2, cx + KP_W / 2, KP_S, KP_T, 'kp_steel', 1.0, None), (cx - KP_W / 2 + 0.05, cx + KP_W / 2 - 0.05, KP_S + 0.05, KP_T - 0.05, 'glass', 1, lit[i])]
            lod_side(m, k, 'kp_lod', q); continue
        m.side(k, FW, H2)
        holes = [(cx - KP_W / 2, cx + KP_W / 2, KP_S, KP_T) for cx in KP_X]
        wall2(m, holes, 0, FW, 0.16, FH, 'kp_brick', cy=(1.35,), jit=jit)
        band(m, k, -GAP, 0.08, 0.1, 'kp_cor', ao={'f': 0.92})                          # corbelled course at the floor line, two steps
        band(m, k, 0.08, 0.16, 0.06, 'kp_cor')
        for x0, x1 in ((0.0, 0.25), (1.82, 2.12), (FW - 0.25, FW)): pilaster(m, k, x0, x1, 0.16, FH, 0.06, 'kp_brick', jit)
        for i, (x0, x1, y0, y1) in enumerate(holes):
            reveals(m, x0, x1, y0, y1, 0.3, 'kp_in', ao=0.68, floor='kp_con')
            sash(m, x0, x1, y0, y1, -0.27, lit[i], cols=(1 / 3, 2 / 3), rows=(0.25, 0.5, 0.75), frame='kp_steel', bar=0.04, fd=0.04)
            if not gold and (seed + k + i) % 4 == 0:                                                  # an open hopper: the pane of the middle row tilted in
                cx = (x0 + x1) / 2
                m.sbox(cx - KP_W / 6 + 0.02, cx + KP_W / 6 - 0.02, y0 + (y1 - y0) * 0.5 + 0.02, y0 + (y1 - y0) * 0.75 - 0.02, -0.25, -0.2, 'dark', skip='b')
            m.sbox(x0 - 0.07, x1 + 0.07, y0 - 0.08, y0, -0.02, 0.09, 'kp_con', skip='b', ao={'u': 0.6})
            seg_arch(m, x0 - 0.05, x1 + 0.05, y1, 0.16, 0.16, 0.035, 'kp_dk')
            if k == 0 and i == 1 and seed % 2 == 0:                                       # a Juliet rail across a loft window
                rail(m, x0 + 0.02, x1 - 0.02, y0 + 0.02, y0 + 0.95, 0.12, 0.2, 'kp_steel')
    caps(m, H2, 'slab')
    if gold: goldify(m, {'kp_steel': 'au', 'kp_con': 'au_dk', 'kp_cor': 'au_dk'})
    return m

def kp_crown():
    m = TMod('tw_crown'); jit = brick_jit(77); t, ph = 0.24, 0.72
    for k in range(4):
        m.side(k, FW, H2)
        wall2(m, [], 0, FW, -GAP, ph, 'kp_brick', jit=jit)
        for x0, x1 in ((0.0, 0.25), (1.82, 2.12), (FW - 0.25, FW)): pilaster(m, k, x0, x1, 0.16, ph - 0.12, 0.06, 'kp_brick', jit)
        band(m, k, -GAP, 0.08, 0.1, 'kp_cor', ao={'f': 0.92}); band(m, k, 0.08, 0.16, 0.06, 'kp_cor')
        band(m, k, ph - 0.12, ph - 0.04, 0.08, 'kp_cor'); band(m, k, ph - 0.04, ph + 0.04, 0.11, 'kp_con', ao={'t': 1.0})
        m.face([(t, ph, -t), (FW - t, ph, -t), (FW - t, 0.06, -t), (t, 0.06, -t)], 'kp_in', 0.7, n=(0, 0, -1))
        m.face([(0, ph + 0.04, 0), (FW, ph + 0.04, 0), (FW - t, ph + 0.04, -t), (t, ph + 0.04, -t)], 'kp_con', 0.95, n=(0, 1, 0))
        m.face([(t, ph, -t), (FW - t, ph, -t), (FW - t, ph + 0.04, -t), (t, ph + 0.04, -t)], 'kp_con', 0.8, n=(0, 0, -1))
    m.T = None; a = H2 - t
    m.face([(-a, 0.06, a), (a, 0.06, a), (a, 0.06, -a), (-a, 0.06, -a)], 'kp_roof', 0.8, n=(0, 1, 0))
    # sawtooth roof: two teeth, the north-light glazing faces -z, the seamed metal slope faces +z
    xa, xb = -a + 0.05, 0.75
    for i, (z0, z1) in enumerate(((-a + 0.05, -0.1), (-0.1, a - 0.05))):
        yt, yl = 1.55, 0.62
        m.face([(xa, yl, z1), (xb, yl, z1), (xb, yt, z0), (xa, yt, z0)], 'kp_roof', 1.0, n=(0, 1, 1))   # slope
        nseam = 9
        for j in range(1, nseam):                                                     # standing seams down the slope
            x = xa + (xb - xa) * j / nseam
            m.face([(x - 0.012, yl + 0.004, z1 + 0.004), (x + 0.012, yl + 0.004, z1 + 0.004), (x + 0.012, yt + 0.004, z0 + 0.004), (x - 0.012, yt + 0.004, z0 + 0.004)], 'kp_steel', 0.9, n=(0, 1, 1))
        m.sbox(xa - 0.04, xb + 0.04, yt, yt + 0.06, z0 - 0.05, z0 + 0.05, 'kp_steel', ao={'u': 0.6})
        m.sbox(xa, xb, 0.06, yl, z1 - 0.02, z1, 'kp_brick', skip='bu', ao={'f': 0.9})       # low wall under the slope
        # glazing: steel grid in the vertical north face
        m.T = (lambda zz: (lambda x, y, z: (xb - x, y, zz - z)))(z0)                       # local frame looking at -z
        sash(m, 0.0, xb - xa, 0.06, yt, 0.0, False, cols=tuple(j / 5 for j in range(1, 5)), rows=(0.5,), frame='kp_steel', bar=0.035, fd=0.035, room=False)
        m.T = None
        for x, sg in ((xa, -1), (xb, 1)):                                              # brick gables
            m.face([(x, 0.06, z0), (x, 0.06, z1), (x, yl, z1), (x, yt, z0)], 'kp_brick', 0.85 * jit(), n=(sg, 0, 0))
    # round brick chimney with a dark crown band and iron rings
    cx, cz = 1.32, -1.2
    cyl(m, cx, cz, 0.36, 0.28, 0.06, 4.3, 12, 'kp_brick', top=False, ao_fn=lambda c, s: 0.85 + 0.15 * max(0, c * 0.6 + s * 0.8))
    for y in (1.6, 2.9): cyl(m, cx, cz, 0.36 - 0.08 * y / 4.24 + 0.012, 0.36 - 0.08 * (y + 0.05) / 4.24 + 0.012, y, y + 0.05, 12, 'kp_steel', top=False)
    cyl(m, cx, cz, 0.29, 0.32, 4.3, 4.55, 12, 'kp_dk', top=False)
    cyl(m, cx, cz, 0.32, 0.32, 4.55, 4.62, 12, 'kp_dk', top=False)
    m.face([(cx + 0.32 * math.cos(2 * PI * i / 12), 4.62, cz + 0.32 * math.sin(2 * PI * i / 12)) for i in range(12)], 'dark', 0.6, n=(0, 1, 0))
    cyl(m, cx, cz, 0.5, 0.42, 0.06, 0.4, 12, 'kp_dk', top=False)                         # square-ish plinth ring
    m.sbox(1.0, 1.62, 0.06, 1.1, 0.55, 1.25, 'kp_brick', skip='u', ao={'l': 0.8, 'b': 0.8})  # stair head house
    m.sbox(0.95, 1.67, 1.1, 1.17, 0.5, 1.3, 'kp_con', ao={'u': 0.6})
    m.sbox(1.1, 1.5, 0.06, 0.95, 0.52, 0.55, 'kp_door', skip='bu')
    return m

def kp_lobby():
    m = TMod('tw_lobby'); h = LW / 2; G = 0.12; jit = brick_jit(5)
    for k in range(4):
        m.side(k, LW, h)
        if k == 0: ops = [(0.45, 1.55, 0.55, 1.75), (1.95, 3.25, G, 1.9), (3.65, 4.75, 0.55, 1.75)]
        elif k == 2: ops = [(0.6, 1.7, 0.55, 1.75), (3.5, 4.6, 0.55, 1.75)]
        else: ops = [(0.45, 1.55, 0.55, 1.75), (2.05, 3.15, 0.55, 1.75), (3.65, 4.75, 0.55, 1.75)]
        wall2(m, ops, 0, LW, 0.5, LH, 'kp_brick', cy=(1.1, 2.0), jit=jit)
        wall2(m, [o for o in ops if o[2] < 0.3], 0, LW, G, 0.5, 'kp_plinth')
        band(m, k, 0.42, 0.5, 0.05, 'kp_con', w=LW)
        band(m, k, LH - 0.2, LH - 0.1, 0.06, 'kp_cor', w=LW); band(m, k, LH - 0.1, LH, 0.1, 'kp_cor', w=LW)
        for xp in ((0.0, 0.25), (LW - 0.25, LW)):
            x0, x1 = xp; sk = 'bu'
            if x0 <= 0: x0, sk = (-0.06, sk) if k % 2 == 0 else (0.0, sk + 'l')
            if x1 >= LW: x1, sk = (LW + 0.06, sk) if k % 2 == 0 else (LW, sk + 'r')
            m.sbox(x0, x1, 0.5, LH - 0.2, 0.0, 0.06, 'kp_brick', skip=sk, ao={'t': 0.8})
        for (x0, x1, y0, y1) in ops:
            door = y0 < 0.3
            reveals(m, x0, x1, y0, y1, 0.34, 'kp_in', ao=0.68, floor='kp_pave' if door else 'kp_con')
            if door:
                sash(m, x0, x1, y0, y1, -0.31, True, cols=(0.25, 0.5, 0.75), rows=(0.55, 0.78), frame='kp_steel', bar=0.05, fd=0.05, room=False)
                m.sbox(x0 + 0.05, x1 - 0.05, y0 + 0.05, y0 + 0.5, -0.31, -0.27, 'kp_steel', skip='b', ao={'t': 0.9})
            else:
                sash(m, x0, x1, y0, y1, -0.31, True, cols=(1 / 3, 2 / 3), rows=(1 / 3, 2 / 3), frame='kp_steel', bar=0.04, fd=0.04)
                m.sbox(x0 - 0.06, x1 + 0.06, y0 - 0.08, y0, -0.02, 0.09, 'kp_con', skip='b', ao={'u': 0.6})
            seg_arch(m, x0 - 0.05, x1 + 0.05, y1, 0.14, 0.15, 0.035, 'kp_dk')
        if k == 0:                                                                       # black steel canopy on tie rods, the sign on its fascia
            cx0, cx1, cy, D = 1.55, 3.65, 2.04, 1.15
            m.sbox(cx0, cx1, cy, cy + 0.06, 0.0, D, 'kp_steel', skip='b', ao={'u': 0.5})
            m.sbox(cx0, cx1, cy - 0.04, cy + 0.24, D, D + 0.06, 'kp_steel', skip='b', ao={'u': 0.6})
            for x in (cx0 + 0.12, cx1 - 0.12): beam(m, (x, cy + 0.06, D - 0.05), (x, LH - 0.05, 0.02), 0.03, 0.03, 'kp_steel')
            for x in (cx0 + 0.12, cx1 - 0.12): m.sbox(x - 0.06, x + 0.06, LH - 0.15, LH - 0.02, 0.0, 0.03, 'kp_steel', skip='b')
    m.T = None
    m.face([(-h, LH, h), (h, LH, h), (h, LH, -h), (-h, LH, -h)], 'slab', 0.9, n=(0, 1, 0))
    apron_paving(m, 'kp_pave', 'kp_kerb')
    for x in (-2.1, 2.1):                                                                  # planters made of steel sheet, a bike stand
        m.sbox(x - 0.4, x + 0.4, 0.12, 0.62, 2.95, 3.35, 'kp_tank', skip='u', ao={'t': 0.9})
        m.face([(x - 0.37, 0.58, 3.32), (x + 0.37, 0.58, 3.32), (x + 0.37, 0.58, 2.98), (x - 0.37, 0.58, 2.98)], 'kp_soil', 0.8, n=(0, 1, 0))
        m.prism([(x - 0.3, 0.58), (x + 0.3, 0.58), (x + 0.18, 1.05), (x - 0.18, 1.05)], 3.0, 3.3, 'jz_green', 0.85)
    return m

# ================================================================== BUSINESS CENTRE: glass and steel
roles({'bz_al': 0xbcc3ca, 'bz_al_dk': 0x8f979f, 'bz_white': 0xeef0f1, 'bz_granite': 0x3b3e44, 'bz_roof': 0x6c7075, 'bz_red': 0xd83b2b,
       'bz_pave': 0xb3b0aa, 'bz_kerb': 0x8a8984, 'bz_hedge': 0x3e6e35, 'bz_planter': 0x4a4d52})
BZ_M = (0.0, FW / 3, 2 * FW / 3, FW)
BZ_SP, BZ_TOP = 0.62, 2.52            # spandrel top, slab band bottom

def bz_floor(name, seed, lod=0, gold=False):
    m = TMod(name); rnd = random.Random(seed)
    for k in range(4):
        lit = [rnd.random() < 0.5 for _ in range(3)]
        if lod:
            q = [(0, FW, 0, BZ_SP, 'span', 1.0, None), (0, FW, BZ_TOP, FH, 'bz_al', 1.0, None)]
            for i in range(3): q.append((BZ_M[i] + 0.04, BZ_M[i + 1] - 0.04, BZ_SP + 0.03, BZ_TOP - 0.03, 'glass', 1, lit[i]))
            if k % 2 == 0: q.append((0, FW, 2.2, 2.28, 'bz_al_dk', 1.0, None))
            lod_side(m, k, 'bz_al', q); continue
        m.side(k, FW, H2); zg = -0.06
        for i in range(3):
            x0, x1 = BZ_M[i] + 0.035, BZ_M[i + 1] - 0.035
            pane(m, x0, x1, BZ_SP, BZ_TOP, zg, lit[i])
            m.face([(x0, 0.0, zg), (x1, 0.0, zg), (x1, BZ_SP, zg), (x0, BZ_SP, zg)], 'span', 1.0, n=(0, 0, 1))
            for y0, y1 in ((BZ_SP - 0.035, BZ_SP + 0.035), (BZ_TOP - 0.05, BZ_TOP)):   # transoms
                m.sbox(x0, x1, y0, y1, zg, 0.02, 'bz_al', skip='blr', ao={'u': 0.7, 't': 0.95})
        # slab band: an aluminium panel over the floor line, reaching down over the stacking joint below the next floor
        m.face([(0, BZ_TOP, 0.02), (FW, BZ_TOP, 0.02), (FW, FH + GAP, 0.02), (0, FH + GAP, 0.02)], 'bz_al', 0.97, n=(0, 0, 1))
        m.face([(0, BZ_TOP, zg), (FW, BZ_TOP, zg), (FW, BZ_TOP, 0.02), (0, BZ_TOP, 0.02)], 'bz_al_dk', 0.6, n=(0, -1, 0))
        for j, x in enumerate(BZ_M):                                                      # mullion caps; the corner ones are posts
            if j in (0, 3):
                if k % 2: continue
                xa, xb = (-0.11, 0.07) if j == 0 else (FW - 0.07, FW + 0.11)
                m.sbox(xa, xb, -GAP, FH + GAP, 0.0, 0.11, 'bz_al', skip='bu', ao={'l': 0.8, 'r': 0.8})
            else:
                m.sbox(x - 0.035, x + 0.035, 0.0, BZ_TOP, zg, 0.07, 'bz_al', skip='bu', ao={'l': 0.78, 'r': 0.78})
        if k % 2 == 0:                                                                    # louvre blades on the z sides
            for yb, d in ((2.24, 0.62), (1.3, 0.0)):
                if d == 0: continue
                m.sbox(0.0, FW, yb, yb + 0.04, 0.03, d, 'bz_al', skip='b', ao={'u': 0.55, 'l': 0.8, 'r': 0.8})
                for x in (0.5, FW / 2, FW - 0.5): m.sbox(x - 0.02, x + 0.02, yb - 0.12, yb, 0.03, d - 0.05, 'bz_al_dk', skip='bt')
        else:                                                                             # vertical fins on the x sides
            for x in BZ_M[1:3]: m.sbox(x - 0.025, x + 0.025, -GAP, FH + GAP, 0.07, 0.5, 'bz_al', skip='bu', ao={'l': 0.75, 'r': 0.9})
    caps(m, H2, 'slab')
    if gold: goldify(m, {'bz_al': 'au', 'bz_al_dk': 'au_dk'})
    return m

def bz_crown():
    m = TMod('tw_crown')
    for k in range(4):
        m.side(k, FW, H2)
        m.face([(0, -GAP, 0.02), (FW, -GAP, 0.02), (FW, 0.28, 0.02), (0, 0.28, 0.02)], 'bz_al', 0.97, n=(0, 0, 1))
        band(m, k, 0.28, 0.34, 0.06, 'bz_al', ao={'t': 0.9})
        for j in range(4):                                                                # glass balustrade on the parapet
            x0, x1 = BZ_M[0] + j * FW / 4 + 0.04, BZ_M[0] + (j + 1) * FW / 4 - 0.04
            m.face([(x0, 0.34, 0.0), (x1, 0.34, 0.0), (x1, 1.2, 0.0), (x0, 1.2, 0.0)], 'span', 1.0, n=(0, 0, 1))
            m.face([(x0, 0.34, 0.0), (x1, 0.34, 0.0), (x1, 1.2, 0.0), (x0, 1.2, 0.0)], 'span', 0.8, n=(0, 0, -1))
        for j in range(5):
            if k % 2 and j in (0, 4): continue
            x = j * FW / 4; m.sbox(x - 0.025, x + 0.025, 0.34, 1.2, -0.025, 0.025, 'bz_al_dk', skip='u')
        band(m, k, 1.2, 1.24, 0.03, 'bz_al')
        m.face([(0.0, 0.28, -0.0), (FW, 0.28, 0.0), (FW - 0.1, 0.28, -0.1), (0.1, 0.28, -0.1)], 'bz_al', 0.9, n=(0, 1, 0))
    m.T = None; a = H2 - 0.1
    m.face([(-a, 0.06, a), (a, 0.06, a), (a, 0.06, -a), (-a, 0.06, -a)], 'bz_roof', 0.85, n=(0, 1, 0))
    for k in range(4):
        m.side(k, FW, H2); m.face([(0.1, 0.06, -0.1), (FW - 0.1, 0.06, -0.1), (FW - 0.1, 0.28, -0.1), (0.1, 0.28, -0.1)], 'bz_al_dk', 0.7, n=(0, 0, -1))
    m.T = None
    # plant room with horizontal louvres
    px0, px1, pz0, pz1, py = -1.2, 1.2, -1.25, 0.55, 1.5
    for k, (pts, nrm) in enumerate(((((px0, pz1), (px1, pz1)), (0, 0, 1)), (((px1, pz1), (px1, pz0)), (1, 0, 0)), (((px1, pz0), (px0, pz0)), (0, 0, -1)), (((px0, pz0), (px0, pz1)), (-1, 0, 0)))):
        (xa, za), (xb, zb) = pts; y = 0.06; i = 0
        while y < py - 1e-6:
            yb = min(py, y + 0.12)
            m.face([(xa, y, za), (xb, y, zb), (xb, yb, zb), (xa, yb, za)], 'bz_al', 1.0 if i % 2 == 0 else 0.62, n=nrm); y = yb; i += 1
    m.face([(px0, py, pz1), (px1, py, pz1), (px1, py, pz0), (px0, py, pz0)], 'bz_roof', 0.9, n=(0, 1, 0))
    m.sbox(px0 - 0.04, px1 + 0.04, py, py + 0.06, pz0 - 0.04, pz1 + 0.04, 'bz_al', ao={'u': 0.6})
    # the crown plate: a thin white roof plane with a light well, on four raking columns
    P, yp, tp, hole = 2.55, 3.05, 0.14, 1.0
    for (x0, x1, z0, z1) in ((-P, P, hole, P), (-P, P, -P, -hole), (-P, -hole, -hole, hole), (hole, P, -hole, hole)):
        m.sbox(x0, x1, yp, yp + tp, z0, z1, 'bz_white', skip='', ao={'u': 0.8, 't': 0.95})
    for sx in (-1, 1):
        for sz in (-1, 1):
            beam(m, (sx * 1.35, 0.06, sz * 1.35), (sx * 2.05, yp, sz * 2.05), 0.09, 0.09, 'bz_al')
    m.sbox(1.3, 1.36, 0.06, 5.0, -1.55, -1.49, 'bz_al_dk', skip='u')                        # mast with a red beacon
    m.sbox(1.27, 1.39, 5.0, 5.14, -1.58, -1.46, 'bz_red')
    for (x, z) in ((-1.5, 1.2), (-0.6, 1.25), (0.3, 1.2)):                                 # roof units
        m.sbox(x - 0.3, x + 0.3, 0.06, 0.5, z - 0.25, z + 0.25, 'bz_al_dk', skip='u', ao={'t': 0.9})
        cyl(m, x, z, 0.17, 0.17, 0.5, 0.53, 8, 'dark')
    return m

def bz_lobby():
    m = TMod('tw_lobby'); h = LW / 2; G = 0.12; gy0, gy1, fy1 = 0.26, 1.98, LH
    for k in range(4):
        m.side(k, LW, h); zg = -0.25
        bays = [i * LW / 5 for i in range(6)]
        hk.rbox(m, 0.0, LW, G, gy0, 0.04, 'bz_granite', skip='lr' if k % 2 else '', ao={'t': 0.85})
        for i in range(5):
            x0, x1 = bays[i] + 0.04, bays[i + 1] - 0.04
            if k == 0 and i == 2: continue
            pane(m, x0, x1, gy0, gy1, zg, True)
            m.sbox(x0, x1, gy1 - 0.06, gy1, zg, -0.18, 'bz_al', skip='blr', ao={'u': 0.7})
        m.face([(0, G, zg), (LW, G, zg), (LW, gy0, zg), (0, gy0, zg)], 'bz_granite', 0.7, n=(0, 0, 1))
        for x in bays[1:5]: m.sbox(x - 0.04, x + 0.04, gy0, gy1, zg, 0.0, 'bz_al', skip='bu', ao={'l': 0.75, 'r': 0.75})
        if k % 2 == 0:
            for x, xs in ((0.0, (-0.12, 0.08)), (LW, (LW - 0.08, LW + 0.12))): m.sbox(xs[0], xs[1], G, gy1, -0.12, 0.12, 'bz_granite', skip='u', ao={'l': 0.8, 'r': 0.8})
        m.face([(0, gy1, zg), (LW, gy1, zg), (LW, gy1, 0.0), (0, gy1, 0.0)], 'bz_white', 0.6, n=(0, -1, 0))
        hk.rbox(m, -0.12 if k % 2 == 0 else 0.0, LW + 0.12 if k % 2 == 0 else LW, gy1, fy1, 0.12, 'bz_granite', skip='' if k % 2 == 0 else 'lr', ao={'u': 0.6, 't': 0.9})
        if k == 0:                                                                        # revolving door drum and the glass canopy
            x0, x1 = bays[2] + 0.04, bays[3] - 0.04; cx, r = LW / 2, 0.8
            m.face([(x0, gy0, zg), (x1, gy0, zg), (x1, gy1, zg), (x0, gy1, zg)], 'bz_granite', 0.6, n=(0, 0, 1))
            m.T, T0 = None, m.T
            cyl(m, 0.0, h + zg + 0.05, r, r, G, gy1 - 0.12, 14, 'span', top=False)
            cyl(m, 0.0, h + zg + 0.05, r + 0.04, r + 0.04, gy1 - 0.12, gy1, 14, 'bz_al', top=True)
            cyl(m, 0.0, h + zg + 0.05, r + 0.04, r + 0.04, G, G + 0.04, 14, 'bz_al', top=False)
            m.T = T0
            m.sbox(1.1, 4.1, gy1 + 0.02, gy1 + 0.08, 0.12, 1.55, 'bz_al', skip='b', ao={'u': 0.55})
            m.face([(1.15, gy1 + 0.09, 1.5), (4.05, gy1 + 0.09, 1.5), (4.05, gy1 + 0.09, 0.15), (1.15, gy1 + 0.09, 0.15)], 'span', 1.0, n=(0, 1, 0))
            for x in (1.3, 3.9): beam(m, (x, gy1 + 0.08, 1.4), (x, fy1 - 0.05, 0.12), 0.025, 0.025, 'bz_al')
    m.T = None
    m.face([(-h, LH, h), (h, LH, h), (h, LH, -h), (-h, LH, -h)], 'slab', 0.9, n=(0, 1, 0))
    apron_paving(m, 'bz_pave', 'bz_kerb')
    for x in (-2.15, 2.15):                                                                # planters with clipped hedges
        m.sbox(x - 0.5, x + 0.5, 0.12, 0.55, 2.95, 3.3, 'bz_planter', skip='u', ao={'t': 0.9})
        m.sbox(x - 0.45, x + 0.45, 0.55, 0.95, 3.0, 3.25, 'bz_hedge', skip='u', ao={'t': 1.0, 'f': 0.85})
    return m

# ================================================================== OLD TOWN (Cathedral square): Hlavna burgher house
roles({'ot_wall': 0xedcf86, 'ot_trim': 0xf6f0e2, 'ot_in': 0xeadcbc, 'ot_quoin': 0xf3e7cb, 'ot_groove': 0xb39255, 'ot_iron': 0x26292c, 'ot_stone': 0xc4b9a3,
       'ot_rust': 0xe3c379, 'ot_tile': 0xa9472f, 'ot_tile_dk': 0x7a3022, 'ot_cu': 0x5f957f, 'ot_cu_dk': 0x46705f, 'ot_board': 0x2f5446, 'ot_pave': 0xa39a88,
       'ot_kerb': 0x857e70, 'ot_door': 0x5a3a24, 'ot_gilt': 0xe2b54e})
OT_X = (1.0, 2.94); OT_W, OT_S, OT_T = 0.9, 0.74, 2.24

def quoins(m, k, x0, x1, y0, y1, role, z1=0.035, course=0.34):
    """Corner pilaster in rusticated blocks: one strip and the joint lines on its face."""
    sk = 'b'
    if x0 <= 0: x0, sk = (-z1, sk) if k % 2 == 0 else (0.0, sk + 'l')
    if x1 >= FW: x1, sk = (FW + z1, sk) if k % 2 == 0 else (FW, sk + 'r')
    m.sbox(x0, x1, y0, y1, 0.0, z1, role, skip=sk + 'u', ao={'l': 0.85, 'r': 0.85, 't': 0.9})
    y = y0 + course
    while y < y1 - 0.05:
        m.face([(x0, y - 0.015, z1 + 0.003), (x1, y - 0.015, z1 + 0.003), (x1, y + 0.015, z1 + 0.003), (x0, y + 0.015, z1 + 0.003)], 'ot_groove', 1.0, n=(0, 0, 1)); y += course

def ot_floor(name, seed, lod=0, gold=False):
    m = TMod(name); rnd = random.Random(seed)
    for k in range(4):
        bi = {0: 1, 2: 0}.get(k, -1)                                                     # balconies on the two street sides, one seen from each game camera corner
        lit = [rnd.random() < 0.45 for _ in range(2)]
        if lod:
            q = [(0, FW, 0.0, 0.18, 'ot_trim', 1.0, None), (0, 0.26, 0.18, FH, 'ot_quoin', 1.0, None), (FW - 0.26, FW, 0.18, FH, 'ot_quoin', 1.0, None)]
            for i, cx in enumerate(OT_X):
                y0 = 0.2 if i == bi else OT_S
                q += [(cx - OT_W / 2 - 0.1, cx + OT_W / 2 + 0.1, y0 - 0.06, OT_T + 0.32, 'ot_trim', 1.0, None), (cx - OT_W / 2, cx + OT_W / 2, y0, OT_T, 'glass', 1, lit[i])]
                if i == bi: q.append((cx - 0.75, cx + 0.75, 0.2, 1.1, 'ot_iron', 1.0, None))
            lod_side(m, k, 'ot_wall', q); continue
        m.side(k, FW, H2)
        holes = [(cx - OT_W / 2, cx + OT_W / 2, 0.2 if i == bi else OT_S, OT_T) for i, cx in enumerate(OT_X)]
        wall2(m, holes, 0, FW, 0.18, FH, 'ot_wall')
        profile_band(m, k, [(0, -GAP), (0.05, -GAP), (0.05, 0.06), (0.09, 0.09), (0.1, 0.13), (0.05, 0.16), (0.03, 0.18), (0, 0.18)], 'ot_trim')
        quoins(m, k, 0.0, 0.26, 0.18, FH, 'ot_quoin'); quoins(m, k, FW - 0.26, FW, 0.18, FH, 'ot_quoin')
        for i, (x0, x1, y0, y1) in enumerate(holes):
            door = i == bi
            reveals(m, x0, x1, y0, y1, 0.26, 'ot_in', ao=0.7, floor='ot_stone')
            sash(m, x0, x1, y0, y1, -0.23, lit[i], cols=(0.5,), rows=((0.62, 0.8) if door else (0.68,)), bar=0.055)
            if door: m.sbox(x0 + 0.055, x1 - 0.055, y0 + 0.055, y0 + 0.5, -0.23, -0.17, 'frame', skip='b', ao={'t': 0.9, 'u': 0.7})
            hk.casing(m, x0, x1, y0, y1, s=0.1, z1=0.045, role='ot_trim')
            hk.head(m, x0, x1, y1 + 0.1, 'tri' if (k + i) % 2 == 0 else 'seg', role='ot_trim')
            if not door:
                hk.sill_(m, x0, x1, y0, over=0.13, z1=0.12, consoles=False, role='ot_trim')
            else:
                cx = (x0 + x1) / 2; bx0, bx1, D = cx - 0.72, cx + 0.72, 0.5
                m.sbox(bx0, bx1, 0.08, 0.2, 0.0, D, 'ot_stone', skip='b', ao={'u': 0.55, 't': 0.95})
                for xc in (bx0 + 0.18, bx1 - 0.18):                                       # consoles under the stone slab
                    m.lprism([(0.0, 0.08), (D - 0.08, 0.08), (0.0, -0.3)], xc - 0.07, xc + 0.07, 'ot_stone', 0.85)
                rail(m, bx0 + 0.03, bx1 - 0.03, 0.2, 1.12, D - 0.04, 0.12, 'ot_iron', t=0.02, sides=D - 0.05)
                m.sbox(bx0 + 0.03, bx1 - 0.03, 0.88, 0.91, D - 0.055, D - 0.025, 'ot_iron', skip='u')   # middle band of the iron rail
    caps(m, H2, 'slab')
    if gold: goldify(m, {'ot_trim': 'au_lt', 'ot_iron': 'au', 'frame': 'au', 'ot_quoin': 'au', 'ot_groove': 'au_dk'})
    return m

def ot_crown():
    m = TMod('tw_crown')
    prof = [(0, -GAP), (0.07, -GAP), (0.07, 0.1), (0.04, 0.12), (0.04, 0.27), (0.1, 0.29), (0.14, 0.33), (0.34, 0.4), (0.4, 0.45), (0.4, 0.53), (0, 0.53)]
    for k in range(4):
        m.side(k, FW, H2); profile_band(m, k, prof, 'ot_trim')
        quoins(m, k, 0.0, 0.26, 0.1, 0.27, 'ot_quoin'); quoins(m, k, FW - 0.26, FW, 0.1, 0.27, 'ot_quoin')
        for j in range(9):                                                               # consoles (modillions) under the corona
            x = 0.3 + j * (FW - 0.6) / 8
            m.sbox(x - 0.04, x + 0.04, 0.27, 0.33, 0.04, 0.26, 'ot_trim', skip='b', ao={'u': 0.55, 'l': 0.8, 'r': 0.8})
    m.T = None
    he, y0 = H2 + 0.46, 0.53
    roof_soffit(m, H2 + 0.4, he, y0, 'ot_trim', 0.6)
    rise, ridge = 2.55, 1.1
    R0, R1 = hip_roof(m, he, he, y0, rise, ridge, 'ot_tile', course=0.3)
    top = y0 + rise
    for a, b in (((-he, y0, he), R0), (Vector((he, y0, he)).lerp(Vector(R1), 0.42), R1), ((he, y0, -he), R1), ((-he, y0, -he), R0), (R0, R1)):
        beam(m, Vector(a) + Vector((0, 0.06, 0)), Vector(b) + Vector((0, 0.06, 0)), 0.15, 0.1, 'ot_tile_dk')
    # dormers on the +z and +x slopes
    for plane in (0, 2):
        if plane == 0: T = lambda x, y, z: (x, y, z)
        else: T = lambda x, y, z: (z, y, -x)
        m.T = T; zf = he - 0.95; yb = y0 + rise * (0.95 / he) - 0.05; w, hd, dep = 0.84, 0.82, 1.4
        x0, x1 = -0.2 - w / 2, -0.2 + w / 2
        hole = (x0 + 0.17, x1 - 0.17, yb + 0.12, yb + hd - 0.1)
        m.T = (lambda zz: (lambda x, y, z: T(x, y, z + zz)))(zf)
        wall2(m, [hole], x0, x1, yb, yb + hd, 'ot_trim')
        reveals(m, *hole, 0.08, 'ot_in', ao=0.7)
        sash(m, *hole, -0.05, False, cols=(0.5,), rows=(0.6,), bar=0.04, fd=0.03)
        ga = yb + hd; gt = ga + 0.42
        m.face([(x0, ga, 0), (x1, ga, 0), (-0.2, gt, 0)], 'ot_trim', 0.95, n=(0, 0, 1))
        for sg in (-1, 1):
            xe = x0 if sg < 0 else x1
            m.face([(xe, yb, 0), (xe, yb, -dep), (xe, ga, -dep), (xe, ga, 0)], 'ot_wall', 0.8, n=(sg, 0, 0))
            pts = [(xe - sg * -0.08, ga - 0.06, 0.1), (-0.2, gt + 0.04, 0.1), (-0.2, gt + 0.04, -dep), (xe - sg * -0.08, ga - 0.06, -dep)]
            m.face(pts, 'ot_tile', 1.0, n=(sg * 0.42, 0.5, 0))
            m.face([(p[0], p[1] - 0.05, p[2]) for p in pts], 'ot_tile_dk', 0.6, n=(-sg * 0.42, -0.5, 0))
        m.T = None
    for (x, z) in ((-0.9, -0.5), (0.95, -0.7)): chimney(m, x, z, 0.4, 0.55, 1.2, top + 0.45, 'ot_wall', 'ot_trim')
    # corner turret on the +x/+z corner: octagonal drum with small windows, a copper onion cap, lantern, spike and ball
    cx = cz = H2 - 0.05; r = 0.62; n = 8
    lathe(m, cx, cz, [(0.0, 0.02), (0.3, 0.06), (r - 0.04, 0.24), (r + 0.08, y0 - 0.02)], n, 'ot_trim', phase=PI / 8)   # corbel under the drum, within the cornice
    cyl(m, cx, cz, r + 0.08, r + 0.08, y0 - 0.02, y0 + 0.2, n, 'ot_trim', top=False, phase=PI / 8)
    cyl(m, cx, cz, r, r, y0 + 0.2, y0 + 1.45, n, 'ot_wall', top=False, phase=PI / 8)
    for i in range(n):                                                                  # small arched windows: dark glass quads on the drum faces
        a = PI / 8 + 2 * PI * (i + 0.5) / n; ca, sa = math.cos(a), math.sin(a); rr = r * math.cos(PI / n) + 0.006
        tx, tz = -sa, ca; w2 = 0.13
        if ca + sa < -0.6: continue
        p = lambda u, y: (cx + ca * rr + tx * u, y, cz + sa * rr + tz * u)
        m.face([p(-w2 - 0.05, y0 + 0.55), p(w2 + 0.05, y0 + 0.55), p(w2 + 0.05, y0 + 1.22), p(-w2 - 0.05, y0 + 1.22)], 'ot_trim', 1.0, n=(ca, 0, sa))
        rr2 = rr + 0.004; p = lambda u, y: (cx + ca * rr2 + tx * u, y, cz + sa * rr2 + tz * u)
        m.face([p(-w2, y0 + 0.6), p(w2, y0 + 0.6), p(w2, y0 + 1.1), p(0, y0 + 1.17), p(-w2, y0 + 1.1)], 'glass', 0.8, n=(ca, 0, sa))
    lathe(m, cx, cz, [(r + 0.12, y0 + 1.45), (r + 0.14, y0 + 1.55), (r + 0.02, y0 + 1.6)], n, 'ot_trim', phase=PI / 8)
    yb = y0 + 1.6
    lathe(m, cx, cz, [(r + 0.02, yb), (r + 0.05, yb + 0.22), (r - 0.02, yb + 0.5), (r - 0.22, yb + 0.8), (0.16, yb + 1.02), (0.1, yb + 1.12), (0.14, yb + 1.18)], n, 'ot_cu', phase=PI / 8)
    lathe(m, cx, cz, [(0.14, yb + 1.18), (0.14, yb + 1.45), (0.18, yb + 1.48)], n, 'ot_cu_dk', phase=PI / 8)
    lathe(m, cx, cz, [(0.18, yb + 1.48), (0.2, yb + 1.6), (0.09, yb + 1.85), (0.04, yb + 1.95), (0.0, yb + 2.0)], n, 'ot_cu', phase=PI / 8)
    m.sbox(cx - 0.015, cx + 0.015, yb + 1.95, yb + 2.55, cz - 0.015, cz + 0.015, 'ot_gilt')
    lathe(m, cx, cz, [(0.0, yb + 2.2), (0.06, yb + 2.24), (0.06, yb + 2.3), (0.0, yb + 2.34)], 6, 'ot_gilt')
    return m

def arch_opening(m, cx, w, y0, ys, depth, wall_role, rev_role, fill, lit=True, frame='frame', n=8, ao=1.0, key=None):
    """Round-arched opening: rectangular hole up to the arch top (cut in the wall grid by the caller); here the spandrels, the arch reveal,
    the glass (rectangle + fanlight) and a keystone."""
    r = w / 2; top = ys + r + 0.03
    pts = [(cx - r * math.cos(PI * i / n), ys + r * math.sin(PI * i / n)) for i in range(n + 1)]
    for (xa, ya), (xb, yb) in zip(pts, pts[1:]):
        m.face([(xa, ya, 0), (xb, yb, 0), (xb, top, 0), (xa, top, 0)], wall_role, ao, n=(0, 0, 1))
        m.face([(xa, ya, -depth), (xb, yb, -depth), (xb, yb, 0), (xa, ya, 0)], rev_role, 0.66, n=(cx - (xa + xb) / 2, ys - (ya + yb) / 2, 0))
    for x, sg in ((cx - r, 1), (cx + r, -1)): m.face([(x, y0, -depth), (x, y0, 0), (x, ys, 0), (x, ys, -depth)], rev_role, 0.72, n=(sg, 0, 0))
    m.face([(cx - r, y0, -depth), (cx + r, y0, -depth), (cx + r, y0, 0), (cx - r, y0, 0)], rev_role, 0.8, n=(0, 1, 0))
    zg = -depth + 0.03
    fill(zg)
    m.face([(x, y, zg) for x, y in pts], 'glass', 0.8, n=(0, 0, 1))
    m.sbox(cx - r, cx + r, ys - 0.03, ys + 0.03, zg, zg + 0.05, frame, skip='blr')
    if key: m.sbox(cx - 0.09, cx + 0.09, ys + r - 0.08, top + 0.02, 0.0, 0.08, key, skip='b', ao={'u': 0.6})
    return top

def ot_lobby():
    m = TMod('tw_lobby'); h = LW / 2; G = 0.12; sy = 0.5
    for k in range(4):
        m.side(k, LW, h)
        if k == 0: ops = [(0.95, 1.1, sy, 1.36), (2.6, 1.4, G, 1.3), (4.25, 1.1, sy, 1.36)]
        elif k == 2: ops = [(1.3, 1.0, sy, 1.4), (3.9, 1.0, sy, 1.4)]
        else: ops = [(0.95, 1.1, sy, 1.36), (2.6, 1.1, sy, 1.36), (4.25, 1.1, sy, 1.36)]
        holes = [(cx - w / 2, cx + w / 2, y0, ys + w / 2 + 0.03) for cx, w, y0, ys in ops]
        wall2(m, holes, 0, LW, sy, 2.12, 'ot_rust', cy=[y for y in (0.84, 1.18, 1.52, 1.86)])
        wall2(m, [hh for hh in holes if hh[2] < 0.3], 0, LW, G, sy, 'ot_stone')
        hk.rbox(m, 0.0 if k % 2 else -0.05, LW if k % 2 else LW + 0.05, sy - 0.06, sy, 0.05, 'ot_stone', skip='lr' if k % 2 else '', ao={'t': 0.9})
        piers = [(a, b) for a, b in zip([0.0] + [hh[1] for hh in holes], [hh[0] for hh in holes] + [LW]) if b - a > 0.05]
        for y in (0.84, 1.18, 1.52, 1.86):                                                # rustication joints on the piers
            for a, b in piers: m.face([(a, y - 0.02, 0.004), (b, y - 0.02, 0.004), (b, y + 0.02, 0.004), (a, y + 0.02, 0.004)], 'ot_groove', 1.0, n=(0, 0, 1))
        for (cx, w, y0, ys) in ops:
            gate = y0 < 0.3
            def fill(zg, cx=cx, w=w, y0=y0, ys=ys, gate=gate):
                if gate:
                    m.sbox(cx - w / 2, cx + w / 2, y0, ys - 0.03, zg - 0.02, zg + 0.02, 'ot_door', skip='b', ao={'t': 0.9})
                    for x in (cx - w / 4, cx + w / 4):
                        for (ya, yb) in ((y0 + 0.15, y0 + 0.55), (y0 + 0.7, ys - 0.15)): m.sbox(x - w / 4 + 0.08, x + w / 4 - 0.08, ya, yb, zg + 0.02, zg + 0.05, 'ot_door', skip='b', ao={'u': 0.7})
                    m.sbox(cx - 0.02, cx + 0.02, y0, ys - 0.03, zg + 0.02, zg + 0.06, 'dark', skip='b')
                else:
                    sash(m, cx - w / 2, cx + w / 2, y0, ys - 0.03, zg, True, cols=(0.5,), rows=(0.3,), frame='ot_door', bar=0.06, room=True)
            arch_opening(m, cx, w, y0, ys, 0.36 if gate else 0.26, 'ot_rust', 'ot_in', fill, key='ot_stone')
            if not gate: m.sbox(cx - w / 2 - 0.06, cx + w / 2 + 0.06, y0 - 0.06, y0, -0.02, 0.08, 'ot_stone', skip='b', ao={'u': 0.6})
        # string course and the board for the sign above the gate
        prof = [(0, 2.12), (0.05, 2.12), (0.05, 2.18), (0.1, 2.22), (0.13, 2.3), (0.13, LH), (0, LH)]
        m.strip(prof, -0.13 if k % 2 == 0 else 0.0, LW + 0.13 if k % 2 == 0 else LW, 'ot_trim', 0.95)
        if k % 2 == 0:
            for x, sg in ((-0.13, -1), (LW + 0.13, 1)): m.face([(x, y, z) for z, y in prof], 'ot_trim', 0.9, n=(sg, 0, 0))
        wall2(m, [], 0, LW, 2.12, LH, 'ot_trim')
        if k == 0:
            hk.rbox(m, LW / 2 - 1.5, LW / 2 + 1.5, 1.72, 2.08, 0.06, 'ot_board', ao={'u': 0.6})
    m.T = None
    m.face([(-h, LH, h), (h, LH, h), (h, LH, -h), (-h, LH, -h)], 'slab', 0.9, n=(0, 1, 0))
    apron_paving(m, 'ot_pave', 'ot_kerb')
    for x in (-1.85, 1.85):                                                              # stone bollards by the gate
        cyl(m, x, 3.15, 0.14, 0.11, 0.12, 0.7, 8, 'ot_stone')
    return m

# ================================================================== assembly
GOLD_TW = {'tw_par': 'au', 'frame': 'au', 'tw_cope': 'au_dk', 'metal': 'au', 'joint': 'au_dk'}

def terasa_set():
    mods = []
    for v in range(3):
        for lod in (0, 1): mods.append(tw.floor(f'tw_floor_{v}' + ('_lod1' if lod else ''), 11 + v * 7, lod))
    for lod in (0, 1): mods.append(goldify(tw.floor('tw_floor_gold' + ('_lod1' if lod else ''), 47, lod), GOLD_TW))
    for m in mods: m.T = None; tw.recentre(m)
    return mods + [tw.crown(), tw.lobby(), tw.sign()]

def themed_set(floor, crown, lobby, sign):
    mods = []
    for v in range(3):
        for lod in (0, 1): mods.append(floor(f'tw_floor_{v}' + ('_lod1' if lod else ''), 11 + v * 7, lod))
    for lod in (0, 1): mods.append(floor('tw_floor_gold' + ('_lod1' if lod else ''), 47, lod, gold=True))
    for m in mods: m.T = None; tw.recentre(m)
    return mods + [crown(), lobby(), sign]

SETS = {
    'terasa': terasa_set,
    'juzna': lambda: themed_set(jz_floor, jz_crown, jz_lobby, sign_board('tw_sign', 2.02, 2.3, 0.081)),
    'kulturpark': lambda: themed_set(kp_floor, kp_crown, kp_lobby, sign_board('tw_sign', 2.02, 2.2, 1.155 + 0.061 - 0.0, w=1.9)),
    'business': lambda: themed_set(bz_floor, bz_crown, bz_lobby, sign_board('tw_sign', 2.07, 2.33, 0.121)),
    'oldtown': lambda: themed_set(ot_floor, ot_crown, ot_lobby, sign_board('tw_sign', 1.76, 2.04, 0.061, w=2.8)),
}

BRICK_TILE = 1.2                  # metres per repeat of the brick texture: 4 bricks of 30 cm, 16 courses of 7.5 cm (Slovak 290 x 65 mm brick, 10 mm joints)

def brick_images(px=512, cols=4, rows=16, seed=3):
    """Brick colour (multiplied with the vertex colour: bricks 0.6-0.86, the joints near 1, so they show lighter) and a matching OpenGL normal map."""
    import numpy as np
    rng = np.random.default_rng(seed)
    ys, xs = np.mgrid[0:px, 0:px].astype(np.float32)
    course, brick, j = px / rows, px / cols, px / BRICK_TILE * 0.011
    r = np.floor(ys / course).astype(int); off = (r % 2) * brick / 2
    b = np.floor((xs + off) / brick).astype(int) % cols
    fy, fx = ys - r * course, (xs + off) % brick
    d = np.minimum(np.minimum(fy, course - fy), np.minimum(fx, brick - fx))        # distance to the nearest joint centre line
    hgt = np.clip((d - j / 2) / 1.6, 0, 1)                                         # bricks stand up, slightly rounded arrises
    tone = rng.uniform(0.66, 0.84, (rows, cols)); hue = rng.uniform(-0.04, 0.04, (rows, cols)); burnt = rng.random((rows, cols)) < 0.07
    t = tone[r, b]; hh = hue[r, b]; dk = np.where(burnt[r, b], 0.84, 1.0)
    grain = rng.normal(0, 0.035, (px, px)).astype(np.float32)
    col = np.stack([t * dk * (1 + hh) + grain, t * dk * (0.96 - hh) + grain, t * dk * (0.93 - hh * 1.5) + grain], -1)
    mortar = np.array([0.98, 0.97, 0.95]) + rng.normal(0, 0.02, (px, px, 1))
    m = (hgt < 0.5)[..., None]
    col = np.clip(np.where(m, mortar, col), 0, 1)
    hgt = hgt + grain * 0.6 * (hgt > 0.5)
    gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5; gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5
    k = 2.2; n = np.stack([-gx * k, -gy * k, np.ones_like(gx)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    imgs = []
    for name, arr, cs in (('brick_col', col, 'sRGB'), ('brick_nrm', n * 0.5 + 0.5, 'Non-Color')):
        im = bpy.data.images.new(name, px, px, alpha=False); im.colorspace_settings.name = cs
        rgba = np.concatenate([arr.astype(np.float32), np.ones((px, px, 1), np.float32)], -1)
        if cs == 'sRGB': rgba[..., :3] = np.where(rgba[..., :3] <= 0.04045, rgba[..., :3] / 12.92, ((rgba[..., :3] + 0.055) / 1.055) ** 2.4)   # pixels are linear
        im.pixels.foreach_set(rgba.ravel()); im.pack(); imgs.append(im)
    return imgs

def make_materials():
    mats = hk.make_mats()
    for mt in mats:
        b = mt.node_tree.nodes['Principled BSDF']
        if mt.name.startswith('kit_gold'):
            b.inputs['Base Color'].default_value = (1, 1, 1, 1); b.inputs['Metallic'].default_value = 0.6; b.inputs['Roughness'].default_value = 0.3
        elif mt.name.startswith('kit_warmglass'):
            b.inputs['Base Color'].default_value = srgb(0xffd9a0); b.inputs['Roughness'].default_value = 0.2
            b.inputs['Emission Color'].default_value = srgb(0xffb350); b.inputs['Emission Strength'].default_value = 0.6
        elif mt.name.startswith('kit_glass'):
            b.inputs['Roughness'].default_value = 0.3
        elif mt.name.startswith('kit_brick'):
            col, nrm = brick_images(); nt = mt.node_tree
            tc = nt.nodes.new('ShaderNodeTexImage'); tc.image = col; nt.links.new(tc.outputs['Color'], b.inputs['Base Color'])
            tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = nrm; nm = nt.nodes.new('ShaderNodeNormalMap')
            nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
            b.inputs['Roughness'].default_value = 0.92
    return mats

def build(theme, out, pv):
    reset(); mods = SETS[theme](); mats = make_materials(); objs = [m.to_object(mats) for m in mods]
    bi = hk.CLASSES.index('brick')
    for o in objs:                                                                         # brick faces: UVs in brick-texture repeats instead of metres
        uv = o.data.uv_layers['UVMap'].data
        for p in o.data.polygons:
            if p.material_index == bi:
                for li in p.loop_indices: uv[li].uv = uv[li].uv / BRICK_TILE
    for o in objs:                                                                         # only the slots in use: one primitive (draw call) per class
        idx = [p.material_index for p in o.data.polygons]; used = sorted(set(idx)); remap = {i: j for j, i in enumerate(used)}
        o.data.materials.clear()
        for i in used: o.data.materials.append(mats[i])
        for p, i in zip(o.data.polygons, idx): p.material_index = remap[i]
    tris = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs}
    log(theme, 'triangles', tris, 'materials', {o.name: [s.material.name for s in o.material_slots] for o in objs if o.name in ('tw_floor_0', 'tw_floor_gold', 'tw_crown', 'tw_lobby')})
    path = os.path.join(out, f'tower-{theme}.glb'); export_glb(objs, path, colors='Col')
    if pv: previews(theme, objs, pv)
    return tris, os.path.getsize(path)

# ------------------------------------------------------------------ previews
def pv_mat(cls):
    mt = bpy.data.materials.new(f'pv_{cls}'); mt.use_nodes = True; nt = mt.node_tree; b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 0.85
    a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'Col'
    if cls == 'glass':
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1.0
        nt.links.new(a.outputs['Color'], mx.inputs[6]); mx.inputs[7].default_value = srgb(0x3a5068); nt.links.new(mx.outputs[2], b.inputs['Base Color'])
        b.inputs['Roughness'].default_value = 0.12
    elif cls == 'warmglass':
        b.inputs['Base Color'].default_value = srgb(0xf1c27c); b.inputs['Roughness'].default_value = 0.15
        b.inputs['Emission Color'].default_value = srgb(0xffb04a); b.inputs['Emission Strength'].default_value = 1.2
    elif cls == 'brick':
        src = bpy.data.materials['kit_brick'].node_tree; imgs = [n.image for n in src.nodes if n.type == 'TEX_IMAGE']
        tc = nt.nodes.new('ShaderNodeTexImage'); tc.image = imgs[0]; tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = imgs[1]
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1.0
        nt.links.new(a.outputs['Color'], mx.inputs[6]); nt.links.new(tc.outputs['Color'], mx.inputs[7]); nt.links.new(mx.outputs[2], b.inputs['Base Color'])
        nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
        b.inputs['Roughness'].default_value = 0.92
    elif cls == 'gold':
        nt.links.new(a.outputs['Color'], b.inputs['Base Color']); b.inputs['Metallic'].default_value = 0.6; b.inputs['Roughness'].default_value = 0.3
    else:
        nt.links.new(a.outputs['Color'], b.inputs['Base Color'])
    return mt

def previews(theme, objs, folder):
    os.makedirs(folder, exist_ok=True); src = {o.name: o for o in objs}
    for o in objs: o.hide_render = True; o.hide_viewport = True
    preview_scene(objs); sc = bpy.context.scene
    hdr = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'levels', 'kosice', 'sky_1k.hdr')
    if os.path.exists(hdr):
        nt = sc.world.node_tree; env = nt.nodes.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(hdr)
        nt.links.new(env.outputs['Color'], nt.nodes['Background'].inputs['Color']); nt.nodes['Background'].inputs['Strength'].default_value = 0.9
    cache = {}
    def put(name, y, x=0.0):
        o = bpy.data.objects.new(name + '_pv', src[name].data); sc.collection.objects.link(o); o.location = (x, 0, y)
        for sl in o.material_slots:
            cls = sl.material.name.split('_', 1)[-1].split('.')[0]; sl.link = 'OBJECT'
            sl.material = cache.setdefault(cls, pv_mat(cls))
    S = 2.8; y1 = LH + 1.4
    for x, lod in ((0.0, ''), (-11.0, '_lod1')):
        put('tw_lobby', 0, x); put('tw_sign', 0, x)
        for i, nm in enumerate(('tw_floor_0', 'tw_floor_1', 'tw_floor_2', 'tw_floor_gold', 'tw_floor_1')): put(nm + lod, y1 + i * S, x)
        put('tw_crown', LH + 5 * S, x)
    top = LH + 5 * S
    p = lambda n: os.path.join(folder, f'{theme}-{n}.png')
    render_view(p('game'), (15, 11, 15), (0, 9.2, 0), 30)
    render_view(p('back'), (-15, 12, -15), (0, 9.2, 0), 30)
    render_view(p('gold'), (5.5, LH + 3.6 * S, 6.5), (0, LH + 3.4 * S, 0), 40)
    render_view(p('crown'), (6.5, top + 4.0, 7.5), (0, top + 1.0, 0), 38)
    render_view(p('lobby'), (4.5, 2.6, 9.5), (0, 1.7, 0), 38)
    render_view(p('lod'), (-11 + 20, 14, 24), (-11, 9, 0), 30)

def main():
    argv = cli(); out = argv[0] if argv and not argv[0].startswith('--') else '/tmp'
    only = argv[argv.index('--only') + 1].split(',') if '--only' in argv else list(SETS)
    pv = argv[argv.index('--previews') + 1] if '--previews' in argv else None
    report = {}
    for t in only: report[t] = build(t, out, pv)
    for t, (tris, size) in report.items(): log('SUMMARY', t, size // 1024, 'KB', tris)

if __name__ == "__main__": main()

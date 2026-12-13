"""Christmas Kosice kit (S0006 14): market stalls, the city Christmas tree, an ice rink kit with skaters, street garlands and Fero's Santa hat.
Run (ADR 0003):

    Blender -b --factory-startup -P scripts/blender/christmas-kit.py -- assets/models [--previews <dir>] [--only market,rink,garlands,hat]

Writes four Draco GLBs into the folder: christmas-market.glb, christmas-rink.glb, christmas-garlands.glb, christmas-hat.glb.
Own work, no references copied: stylised low-poly, flat shaded, vertex colours only (style of winter-trees.py, ticket 53).
Written in GAME coordinates (x east, y up, z south; 1 unit = 1 m). Every node is one mesh, no transform on the node, pivot at its base
(details per node in each builder's docstring); fronts face +z. Each variant has a `<name>_lod`.
Materials (shared names across the four files):
  `christmas`   vertex colours (COLOR_0, linear), roughness 1 - everything solid;
  `tree_lights` warm bulbs and the tree star (same values as winter-trees.glb: base 0xffc477, emissive 0xffb45a) - emissive;
  `stall_glow`  lit interior of the stalls and the ticket-hut window (base 0xffd59a, emissive 0xffa850, softer) - emissive;
  `rink_ice`    the ice sheet (pale blue, roughness 0.12).
A node with several materials becomes a Group with one Mesh per material in GLTFLoader.
"""
import os, sys, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Vector, Matrix
from lib import reset, cli, log, srgb, export_glb, preview_scene, render_view

def C(h): c = srgb(h); return (c[0], c[1], c[2])
SNOW, SNOW_S, SNOW_D = C(0xf3f6fa), C(0xd9e2ee), C(0xc3cfdf)
NEEDLE, NEEDLE_D, NEEDLE_U = C(0x2f6242), C(0x285539), C(0x1d3d2a)
RED, RED_D, GOLD, BLUE, SILVER, WHITE = C(0xc8262c), C(0x9e1f24), C(0xe3b34a), C(0x2f5f9e), C(0xc9ced6), C(0xf1efe9)
DARK, IRON, WIRE = C(0x2a2d30), C(0x2c3b33), C(0x24282a)
BULB = C(0xffc477)
UP = Vector((0, 1, 0))
L_BULB, L_GLOW, L_ICE = 1, 2, 3                          # material indices into MATS (0 = christmas)

# ------------------------------------------------------------------ mesh accumulator (game frame, a transform stack)
class Mesh:
    def __init__(self): self.v = []; self.f = []; self.M = [Matrix.Identity(4)]
    class _At:
        def __init__(s, m, M): s.m, s.Mx = m, M
        def __enter__(s): s.m.M.append(s.m.M[-1] @ s.Mx)
        def __exit__(s, *a): s.m.M.pop()
    def at(self, x=0.0, y=0.0, z=0.0, ry=0.0, rx=0.0, rz=0.0, s=1.0):
        M = Matrix.Translation((x, y, z)) @ Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X') @ Matrix.Rotation(rz, 4, 'Z')
        if s != 1.0: M = M @ (Matrix.Diagonal((s, s, s, 1)) if not isinstance(s, tuple) else Matrix.Diagonal((s[0], s[1], s[2], 1)))
        return Mesh._At(self, M)
    def P(self, p): return (self.M[-1] @ Vector((p[0], p[1], p[2], 1.0))).to_3d()
    def add(self, p): self.v.append(self.P(p)); return len(self.v) - 1
    def addw(self, p): self.v.append(Vector(p)); return len(self.v) - 1          # already in the model frame
    def face(self, idx, col, mat=0): self.f.append((tuple(idx), col, mat))
    def tris(self): return sum(len(f[0]) - 2 for f in self.f)
    def normal(self, idx):
        a, b, c = (self.v[i] for i in idx[:3]); n = (b - a).cross(c - a); return n.normalized() if n.length > 1e-9 else UP
    def convex(self, pts, faces, col, mat=0, skip=()):
        """Convex solid: local points, faces as index lists (any winding, turned outward from the centroid).
        col: a colour, or callable(world normal, face number) -> colour or (colour, mat)."""
        ids = [self.add(p) for p in pts]; cen = sum((self.v[i] for i in ids), Vector()) / len(ids)
        for k, fl in enumerate(faces):
            if k in skip: continue
            idx = [ids[i] for i in fl]; n = self.normal(idx)
            fc = sum((self.v[i] for i in idx), Vector()) / len(idx)
            if n.dot(fc - cen) < 0: idx = idx[::-1]; n = -n
            c = col(n, k) if callable(col) else col; mt = mat
            if isinstance(c, tuple) and len(c) == 2 and isinstance(c[1], int): c, mt = c
            self.face(idx, c, mt)
    # faces of box(): 0 -x, 1 +x, 2 -y, 3 +y, 4 -z, 5 +z
    def box(self, x0, x1, y0, y1, z0, z1, col, mat=0, skip=()):
        pts = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]          # index = 4 i + 2 j + k
        F = [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]]
        self.convex(pts, F, col, mat, skip)
    def cbox(self, cx, cy, cz, sx, sy, sz, col, mat=0, skip=()):
        self.box(cx - sx / 2, cx + sx / 2, cy, cy + sy, cz - sz / 2, cz + sz / 2, col, mat, skip)
    def prism_x(self, prof, x0, x1, col, mat=0, skip=()):
        """Convex profile [(z, y), ...] extruded along x from x0 to x1. Faces: 0 cap at x0, 1 cap at x1, 2.. sides."""
        n = len(prof); pts = [(x0, y, z) for z, y in prof] + [(x1, y, z) for z, y in prof]
        F = [list(range(n)), list(range(n, 2 * n))] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
        self.convex(pts, F, col, mat, skip)
    def cyl(self, r0, r1, y0, y1, n, col, mat=0, a0=0.0, cap0=False, cap1=True, x=0.0, z=0.0):
        a = [self.add((x + r0 * math.cos(a0 + 2 * math.pi * k / n), y0, z + r0 * math.sin(a0 + 2 * math.pi * k / n))) for k in range(n)]
        if r1 > 0: b = [self.add((x + r1 * math.cos(a0 + 2 * math.pi * k / n), y1, z + r1 * math.sin(a0 + 2 * math.pi * k / n))) for k in range(n)]
        else: t = self.add((x, y1, z))
        for k in range(n):
            k1 = (k + 1) % n
            idx = (a[k1], a[k], b[k], b[k1]) if r1 > 0 else (a[k1], a[k], t)
            self.face(idx, col(self.normal(idx), k) if callable(col) else col, mat)
        if cap1 and r1 > 0: idx = b; self.face(tuple(idx), col(self.normal(idx), -1) if callable(col) else col, mat)
        if cap0: self.face(tuple(a[::-1]), col(UP * -1, -2) if callable(col) else col, mat)
    def beam(self, p0, p1, w, d, col, mat=0, up=UP):
        """Box from local p0 to p1, w across (sideways), d along the most upward direction; returns (side, up) unit vectors."""
        a, b = Vector(p0), Vector(p1); t = (b - a).normalized(); s = t.cross(Vector(up))
        if s.length < 1e-4: s = t.cross(Vector((0, 0, 1)))
        s.normalize(); u = s.cross(t).normalized(); pts = []
        for P in (a, b):
            for sx, uy in ((-1, -1), (1, -1), (1, 1), (-1, 1)): pts.append(P + s * (sx * w / 2) + u * (uy * d / 2))
        self.convex(pts, [[0, 1, 2, 3], [4, 5, 6, 7]] + [[i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i] for i in range(4)], col, mat)
        return s, u
    def bulb(self, c, r, mat=L_BULB, col=BULB, n=3, stretch=1.25):
        """Bipyramid bulb (2n triangles); c in local coordinates."""
        c = Vector(c); ring = [self.add(c + Vector((r * math.cos(2 * math.pi * k / n + 0.3), 0, r * math.sin(2 * math.pi * k / n + 0.3)))) for k in range(n)]
        t = self.add(c + Vector((0, r * stretch, 0))); b = self.add(c - Vector((0, r * stretch, 0)))
        for k in range(n):
            k1 = (k + 1) % n; self.face((ring[k1], ring[k], t), col, mat); self.face((ring[k], ring[k1], b), col, mat)
    def octa(self, c, r, col, mat=0, stretch=1.0): self.bulb(c, r, mat, col, 4, stretch)
    def tube(self, pts, r, col, mat=0, n=3, up=UP):
        """Open polyline tube (local points), n sides, no caps."""
        P = [Vector(p) for p in pts]; rings = []
        for i, p in enumerate(P):
            d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
            s = d.cross(up);
            if s.length < 1e-4: s = d.cross(Vector((1, 0, 0)))
            s.normalize(); u = s.cross(d).normalized()
            rings.append([self.add(p + s * (r * math.cos(2 * math.pi * k / n + 0.5)) + u * (r * math.sin(2 * math.pi * k / n + 0.5))) for k in range(n)])
        for A, B in zip(rings, rings[1:]):
            for k in range(n):
                k1 = (k + 1) % n; idx = (A[k], A[k1], B[k1], B[k]); self.face(idx, col(self.normal(idx)) if callable(col) else col, mat)
    def star(self, c, r, depth, col, mat=0, inner=0.45):
        """Five-point star in the local xy plane (facing +z), `depth` thick, ridged."""
        c = Vector(c); pts = []
        for k in range(10):
            a = math.pi / 2 + k * math.pi / 5; rr = r if k % 2 == 0 else r * inner
            pts.append(Vector((rr * math.cos(a), rr * math.sin(a), 0)))
        f = [self.add(c + p) for p in pts]; cf, cb = self.add(c + Vector((0, 0, depth))), self.add(c + Vector((0, 0, -depth)))
        for k in range(10):
            k1 = (k + 1) % 10; self.face((f[k], f[k1], cf), col, mat); self.face((f[k1], f[k], cb), col, mat)

def snowy(base, side=None, under=None):
    """Colour by normal: snow on upward faces, `side` on walls, `under` below."""
    def fn(n, k):
        if n.y > 0.5: return SNOW
        if n.y > 0.2: return SNOW_S
        if n.y < -0.5 and under: return under
        return side or base
    return fn

def catenary(x0, y0, x1, y1, sag, n):
    """Points of a hanging string from (x0, y0) to (x1, y1) with `sag` below the chord at mid-span (parabola)."""
    return [(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - 4 * sag * t * (1 - t)) for t in (i / n for i in range(n + 1))]

# ------------------------------------------------------------------ market stalls
STALLS = [
    # walls a/b (planks), trim, roof boards, sign, goods
    dict(wa=0xb07a45, wb=0x9a6a3c, trim=0x6e4a2c, roof=0x5a3c28, sign=0xb8282e, signtrim=0xe3b34a, goods=[0xc8262c, 0xe3b34a, 0x2f6b45, 0xf1efe9, 0x8a4f2a], kind='flap'),
    dict(wa=0x6f4b31, wb=0x5f4029, trim=0x3d2a1d, roof=0x3f2c20, sign=0x2f6b45, signtrim=0xf1efe9, goods=[0x8a4f2a, 0xa4642f, 0xf1efe9, 0xc8262c, 0x6b3b22], kind='shutters'),
    dict(wa=0x9e2a2b, wb=0x8c2526, trim=0xf1efe9, roof=0x3a2b22, sign=0x1f4a33, signtrim=0xe3b34a, goods=[0x7a1d22, 0xe3b34a, 0xf1efe9, 0x2f5f9e, 0x5a2a1a], kind='punch'),
]
W, D, WALL_H, RIDGE_H, OVH_F, OVH_S = 3.0, 2.5, 2.45, 3.35, 0.4, 0.22

def stall(v, lod):
    """Wooden market hut, 3.0 m wide (x) x 2.5 m deep (z), open front (+z) with a counter at 1.0 m, pitched roof (ridge along x, 3.35 m)
    with a snow layer, warm-lit interior (`stall_glow`), a string of bulbs sagging under the front eave (`tree_lights`).
    Pivot: centre of the footprint at ground level. Variants: 0 honey wood, roof flap raised over the counter; 1 dark wood, side
    shutters open; 2 painted red, white trim, fir garland on the fascia and a punch pot."""
    S = STALLS[v]; m = Mesh(); rnd = random.Random(7 + v)
    wa, wb, trim, roofc = C(S['wa']), C(S['wb']), C(S['trim']), C(S['roof'])
    hx, hz = W / 2, D / 2; t = 0.1
    # plinth (no bottom)
    m.box(-hx - 0.05, hx + 0.05, 0, 0.18, -hz - 0.05, hz + 0.05, C(0x4a4038), skip=(2,))
    # walls: back, sides; outer faces in alternating plank strips (LOD0)
    def wall_back():
        y0, y1 = 0.18, WALL_H
        m.box(-hx, hx, y0, y1, -hz, -hz + t, lambda n, k: (C(0xffd59a), L_GLOW) if n.z > 0.5 else (wb if n.z < -0.5 else trim), skip=(2, 3))
        if not lod:
            for i in range(5):
                x = -hx + 0.3 + i * (W - 0.6) / 4
                m.box(x - 0.05, x + 0.05, y0, y1, -hz - 0.04, -hz, wa if i % 2 else trim, skip=(2, 3, 5))
    def wall_side(s):
        y0, y1 = 0.18, WALL_H; x0, x1 = (hx - t, hx) if s > 0 else (-hx, -hx + t)
        m.box(x0, x1, y0, y1, -hz + t, hz, lambda n, k: (wb if abs(n.x) > 0.5 and n.x * s > 0 else (C(0xe0a868) if abs(n.x) > 0.5 else trim)), skip=(2, 4))
        if not lod:
            for zz in (-hz + 0.55, 0.0, hz - 0.55):
                xo = hx if s > 0 else -hx
                m.box(min(xo, xo + s * 0.04), max(xo, xo + s * 0.04), y0, y1, zz - 0.05, zz + 0.05, wa, skip=(2, 3) + ((0,) if s > 0 else (1,)))
    wall_back(); wall_side(1); wall_side(-1)
    # front: lower wall to the counter, counter board, two corner posts, fascia board with the sign above the opening
    m.box(-hx, hx, 0.18, 1.0, hz - t, hz, lambda n, k: wb if n.z > 0.5 else (C(0xe0a868) if n.z < -0.5 else trim), skip=(2, 3))
    cdep = 0.45 if S['kind'] == 'punch' else 0.35
    m.box(-hx - 0.04, hx + 0.04, 1.0, 1.07, hz - 0.18, hz + cdep, trim)
    for s in (1, -1):
        m.box(s * hx - 0.09, s * hx + 0.09, 0.18, WALL_H, hz - 0.12, hz + 0.04, trim, skip=(2, 3))
    m.box(-hx, hx, 2.05, WALL_H, hz - t, hz, lambda n, k: trim if n.z > 0.5 else (C(0xffd59a), L_GLOW) if n.z < -0.5 else trim, skip=(3,))
    # sign board (proud of the fascia) with a gold/white rim
    m.box(-0.95, 0.95, 2.1, 2.4, hz + 0.0, hz + 0.05, C(S['signtrim']), skip=(4,))
    m.box(-0.88, 0.88, 2.14, 2.36, hz + 0.05, hz + 0.07, C(S['sign']), skip=(4,))
    # roof: two board slabs, ridge along x, then a snow layer on each, a snow ridge cap
    ry = RIDGE_H; ze = hz + OVH_F; sl = (ry - WALL_H) / hz; ye = WALL_H - OVH_F * sl
    xr0, xr1 = -hx - OVH_S, hx + OVH_S; th = 0.13
    for s in (1, -1):
        prof = [(0.0, ry + 0.02), (s * ze, ye), (s * ze, ye - th), (0.0, ry - th + 0.02)]
        m.prism_x(prof, xr0, xr1, lambda n, k: roofc if n.y > -0.3 else C(0x4a3423))
        st = 0.16; zi = ze - 0.1; yi = ry + 0.02 - (ry - ye) * zi / ze
        sn = [(0.0, ry + 0.02 + st * 0.9), (s * zi, yi + st * 0.55), (s * (zi + 0.04), yi - 0.0), (0.0, ry + 0.02)]
        m.prism_x(sn, xr0 + 0.12, xr1 - 0.12, snowy(SNOW_S, SNOW_S, SNOW_D))
    # gables: triangles that close the attic above the side walls (inside face glows warm a little: vertex colour only)
    for s in (1, -1):
        x0, x1 = (hx - t, hx) if s > 0 else (-hx, -hx + t)
        m.prism_x([(-hz, WALL_H), (hz, WALL_H), (0.0, ry)], x0, x1, lambda n, k: wb if abs(n.x) > 0.5 else trim)
        if not lod and S['kind'] != 'punch':                            # a small star on each gable (the punch stall has its garland)
            with m.at(s * (hx + 0.02), WALL_H + 0.42, 0.0, ry=s * math.pi / 2): m.star((0, 0, 0), 0.2, 0.03, C(0xe3b34a))
    # interior: shelves on the back wall with goods, a lamp glow on the ceiling (underside of the roof is wood)
    if not lod:
        for y in (1.35, 1.8):
            m.box(-hx + 0.15, hx - 0.15, y, y + 0.04, -hz + t, -hz + t + 0.32, C(0xc89058), skip=(4,))
            for i in range(5):
                x = -hx + 0.4 + i * 0.55 + rnd.uniform(-0.05, 0.05); g = C(S['goods'][rnd.randrange(len(S['goods']))])
                h = rnd.uniform(0.14, 0.3); m.box(x - 0.13, x + 0.13, y + 0.04, y + 0.04 + h, -hz + t + 0.04, -hz + t + 0.26, g, skip=(2, 4))
        # goods on the counter
        if S['kind'] == 'punch':
            m.cyl(0.26, 0.28, 1.07, 1.42, 8, lambda n, k: C(0x5a1418) if n.y > 0.5 else C(0x9a2b1e), cap1=True, x=-0.7, z=hz + 0.05)
            for i in range(3): m.cyl(0.045, 0.045, 1.07, 1.17, 4, C(0xf1efe9 if i % 2 else 0xc8262c), x=0.0 + i * 0.16, z=hz + 0.18, a0=0.4)
        else:
            for i in range(5):
                x = -1.15 + i * 0.55 + rnd.uniform(-0.06, 0.06); g = C(S['goods'][(i + v) % len(S['goods'])])
                m.box(x - 0.16, x + 0.16, 1.07, 1.07 + rnd.uniform(0.08, 0.2), hz - 0.05, hz + 0.22, g, skip=(2,))
    # variant pieces
    if S['kind'] == 'flap':                                            # top-hinged front flap raised as an awning, held by two props
        a = math.radians(22); L = 0.9
        with m.at(0, 2.05, hz + 0.02, rx=-a):
            m.box(-hx + 0.05, hx - 0.05, -0.04, 0.0, 0.0, L, lambda n, k: wa if n.y > 0 else C(0xc89058), skip=())
        if not lod:
            for s in (1, -1):
                p0 = Vector((s * (hx - 0.25), 1.07, hz + 0.25))
                # the flap end: rotate (0, 0, L*0.9) by rx=-a about the hinge
                e = Vector((0, 0, L * 0.85)); e = Matrix.Rotation(-a, 3, 'X') @ e; p1 = Vector((s * (hx - 0.25), 2.05 + e.y - 0.04, hz + 0.02 + e.z))
                m.tube([p0, p1], 0.025, trim, n=4)
    elif S['kind'] == 'shutters':                                      # two side-hinged shutters swung open against the side walls' front
        for s in (1, -1):
            with m.at(s * hx, 1.07, hz + 0.04, ry=0.0):
                m.box(0.0 if s > 0 else -0.06, 0.06 if s > 0 else 0.0, 0.0, 0.98, 0.0, 0.0 + 0.04, wb)
                m.box(min(0, s * 0.85), max(0, s * 0.85), 0.0, 0.98, 0.04, 0.08, lambda n, k: wa if abs(n.z) > 0.5 else trim)
                if not lod: m.box(min(0, s * 0.85), max(0, s * 0.85), 0.4, 0.55, 0.08, 0.1, trim, skip=(4,))
    else:                                                              # fir garland swags on the fascia, red bows
        if not lod:
            pts = []
            for i in range(3):
                xa, xb = -hx + i * W / 3, -hx + (i + 1) * W / 3
                for x, y in catenary(xa, 2.36, xb, 2.36, 0.22, 4)[(0 if i == 0 else 1):]: pts.append((x, y, hz + 0.1))
            m.tube(pts, 0.08, lambda n: NEEDLE if n.y > -0.2 else NEEDLE_D, n=3)
            for i in range(4): m.octa((-hx + i * W / 3, 2.36, hz + 0.16), 0.07, RED)
    # string of bulbs under the front eave: 3 swags (sagging), bulbs on `tree_lights`
    nb = 0; nper = 3 if lod else 5
    for i in range(3):
        xa, xb = xr0 + 0.1 + i * (xr1 - xr0 - 0.2) / 3, xr0 + 0.1 + (i + 1) * (xr1 - xr0 - 0.2) / 3
        for j, (x, y) in enumerate(catenary(xa, ye - 0.06, xb, ye - 0.06, 0.18, nper)):
            if j == 0 and i > 0: continue
            m.bulb((x, y - 0.06, ze - 0.02), 0.06 if not lod else 0.08); nb += 1
    return m

# ------------------------------------------------------------------ the city Christmas tree
def big_tree(lod):
    """City Christmas tree, 16 m to the top of the star: snowy tiered spruce on an octagonal wooden fence, a spiral garland of warm bulbs
    (`tree_lights`), red, gold and blue baubles (vertex colour), a gold star at the top (`tree_lights`, it glows). Pivot: trunk base."""
    m = Mesh(); rnd = random.Random(14); H = 15.0
    # fence round the foot (octagon, 4.4 m across, 0.9 m high), red boards with white caps
    nf = 8; Rf = 2.6
    for k in range(nf):
        a0, a1 = 2 * math.pi * k / nf, 2 * math.pi * (k + 1) / nf
        p0, p1 = Vector((Rf * math.cos(a0), 0, Rf * math.sin(a0))), Vector((Rf * math.cos(a1), 0, Rf * math.sin(a1)))
        mid = (p0 + p1) / 2; L = (p1 - p0).length; ang = math.atan2(-(p1 - p0).z, (p1 - p0).x)
        with m.at(mid.x, 0, mid.z, ry=ang):
            m.box(-L / 2, L / 2, 0.0, 0.85, -0.05, 0.05, lambda n, k: SNOW if n.y > 0.5 else (RED if k in (4, 5) else RED_D), skip=(2,))
            m.box(-L / 2 - 0.04, L / 2 + 0.04, 0.85, 0.95, -0.08, 0.08, snowy(WHITE), skip=(2,))
    if not lod:                                                          # snow mound inside the fence
        m.cyl(Rf * 0.92, 0.6, 0.0, 0.35, 8, snowy(SNOW_S), cap1=True)
    m.cyl(0.42, 0.34, 0.0, 2.4, 6, C(0x5a4230))
    # tiers: jagged cones, snow caps on the upper part of each
    tiers = 5 if lod else 8; n = 8 if lod else 14; y0 = 1.6; span = H - y0; R0 = 5.0; rims = []
    for i in range(tiers):
        t = i / tiers; yb = y0 + span * t * 0.88; ya = yb + span * (0.3 if lod else 0.24) * (1 - 0.3 * t)
        if i == tiers - 1: ya = H
        R = R0 * (1 - t * 0.84); rot = rnd.random() * 6.28; droop = 0.35 * R / R0 + 0.1
        apex = m.add((0, ya, 0)); rim, sl = [], []; snowfrac = 0.7 + 0.04 * t
        for k in range(n):
            a = rot + 2 * math.pi * k / n; tipk = k % 2 == 0
            r = R * (1.0 if tipk else 0.74) * (1 + rnd.uniform(-0.05, 0.05)); c, s_ = math.cos(a), -math.sin(a)
            rim.append(m.add((r * c, yb - (droop if tipk else 0.0), r * s_)))
            rs = r * snowfrac * (1.0 if tipk else 0.9); ys = ya + (yb - ya) * (rs / r) - (droop * snowfrac * 0.5 if tipk else 0.0)
            sl.append(m.add((rs * c, ys, rs * s_)))
        for k in range(n):
            k1 = (k + 1) % n
            m.face((sl[k], sl[k1], apex), SNOW if k % 2 == 0 else SNOW_S)
            m.face((rim[k], rim[k1], sl[k1], sl[k]), NEEDLE if k % 2 == 0 else NEEDLE_D)
        cu = m.add((0, yb + (ya - yb) * 0.3, 0))
        for k in range(n): m.face((rim[(k + 1) % n], rim[k], cu), NEEDLE_U)
        rims.append((yb, ya, R, rim, droop))
    def radius_at(y):                                                   # outer surface radius at height y (max over the tiers)
        best = 0.0
        for yb, ya, R, rim, dr in rims:
            if yb - dr <= y <= ya: best = max(best, R * min(1.0, (ya - y) / max(ya - yb, 1e-3)))
        return best
    # spiral garland: bulbs from the top down, 5 turns
    nb = 40 if lod else 150; turns = 5.0
    for i in range(nb):
        u = (i + 0.5) / nb; y = H - 0.9 - u * (H - 0.9 - (y0 + 0.4)); a = turns * 2 * math.pi * u
        r = radius_at(y) * 0.86 + 0.12
        m.bulb((r * math.cos(a), y, -r * math.sin(a)), 0.11 if not lod else 0.2, n=3)
    # baubles hanging under branch tips (LOD0)
    if not lod:
        cols = [RED, GOLD, BLUE, SILVER, RED, GOLD]
        for i, (yb, ya, R, rim, dr) in enumerate(rims[:-1]):
            for j, k in enumerate(range(i % 2 * 2, n, 4)):
                p = m.v[rim[k]]; m.octa((p.x * 0.97, p.y - 0.3, p.z * 0.97), 0.27 if i < 5 else 0.2, cols[(i + j) % len(cols)])
    # star (glows): a thick five-point star facing +z and a second one turned 90 degrees, so it reads from every side
    m.star((0, H + 0.75, 0), 0.95 if not lod else 1.0, 0.12, GOLD, L_BULB)
    if not lod:
        with m.at(0, H + 0.75, 0, ry=math.pi / 2): m.star((0, 0, 0), 0.95, 0.12, GOLD, L_BULB)
    return m

# ------------------------------------------------------------------ ice rink kit
RINK_W, RINK_D, RINK_R, BOARD_H = 20.0, 12.0, 3.0, 1.1
ADS = [0xc8262c, 0x2f6b45, 0x2f5f9e, 0xe3b34a]

def board_run(m, pts, lod, ads=True, phase=0):
    """Boards along a polyline in the xz plane (inside on the left of the direction of travel for a counter-clockwise loop,
    i.e. the ice side is towards the centre). Each segment: white board with a blue cap rail and a festive panel band outside."""
    for i, (p, q) in enumerate(zip(pts, pts[1:])):
        p, q = Vector((p[0], 0, p[1])), Vector((q[0], 0, q[1])); d = q - p; L = d.length; mid = (p + q) / 2
        ang = math.atan2(-d.z, d.x)
        with m.at(mid.x, 0, mid.z, ry=ang):
            # local x along the run, local +z = outside (to the right of travel for a ccw loop seen from above)
            band = C(ADS[(i + phase) % len(ADS)])
            m.box(-L / 2 - 0.005, L / 2 + 0.005, 0.0, BOARD_H, -0.06, 0.06,
                  lambda n, k: (C(0x2f5f9e) if n.y > 0.5 else (band if (n.z > 0.5 and ads) else C(0xeef0f2))), skip=(2,))
            m.box(-L / 2 - 0.01, L / 2 + 0.01, BOARD_H, BOARD_H + 0.07, -0.08, 0.08, lambda n, k: SNOW if n.y > 0.5 and False else C(0x2f5f9e), skip=(2,))
            if not lod: m.box(-L / 2 - 0.006, L / 2 + 0.006, 0.0, 0.16, -0.075, 0.075, C(0xe3b34a), skip=(2, 3))   # yellow kick strip
            if not lod and L > 1.5:                                                      # a brace outside
                m.box(-0.04, 0.04, 0.0, BOARD_H - 0.15, 0.06, 0.4, C(0x9aa3ab), skip=(2,))

def rink_outline(nc):
    """Closed rounded-rectangle outline in (x, z), corners with nc segments, in board order: the south edge runs east, so the outside of
    each run (local +z of board_run) faces away from the ice. Starts at the west end of the south straight."""
    hx, hz, r = RINK_W / 2, RINK_D / 2, RINK_R; pts = []
    for cx, cz, a0 in ((hx - r, hz - r, math.pi / 2), (hx - r, -hz + r, 0.0), (-hx + r, -hz + r, -math.pi / 2), (-hx + r, hz - r, -math.pi)):
        for k in range(nc + 1):
            a = a0 - (math.pi / 2) * k / nc; pts.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    return [(-hx + r, hz)] + pts[:-1]

def rink_straight(lod):
    """One straight board module, 2.0 m long along x, centred on the pivot (ground, middle of the board); outside (adverts, braces) is +z."""
    m = Mesh(); board_run(m, [(-1.0, 0.0), (1.0, 0.0)], lod); return m

def rink_corner(lod):
    """Quarter-circle corner, radius 3.0 m to the board centre line. Pivot = the corner's circle centre at ground level; the arc runs from
    (3, 0, 0) (end of a straight along z) to (0, 0, -3)... i.e. it joins a straight on the +x side running along z and one on the -z side
    running along x. Outside is away from the pivot."""
    m = Mesh(); nc = 4 if lod else 6; r = RINK_R
    pts = [(r * math.cos(-math.pi / 2 * k / nc), r * math.sin(-math.pi / 2 * k / nc)) for k in range(nc + 1)]
    board_run(m, pts, lod); return m

def rink_gate(lod):
    """Straight 2.0 m module with a 1.2 m wide gate left open (two short boards and the swung door), as rink_straight."""
    m = Mesh(); board_run(m, [(-1.0, 0.0), (-0.6, 0.0)], lod); board_run(m, [(0.6, 0.0), (1.0, 0.0)], lod, phase=1)
    with m.at(0.6, 0, 0, ry=math.radians(-70)): board_run(m, [(-1.2, 0.0), (0.0, 0.0)], lod, ads=False)
    return m

def rink_boards(lod):
    """The whole 20 x 12 m board ring in one mesh (corner radius 3 m), a 1.2 m gate gap in the middle of the south (+z) side.
    Pivot = centre of the ice at ground level."""
    m = Mesh(); pts = rink_outline(4 if lod else 6)
    run = [(0.6, RINK_D / 2)] + pts[1:] + [pts[0], (-0.6, RINK_D / 2)]          # from the gate's east post round to its west post
    dense = [run[0]]                                                              # break long straights into ~2 m panels
    for p, q in zip(run, run[1:]):
        n = max(1, round(math.dist(p, q) / (2.0 if not lod else 4.0)))
        for j in range(1, n + 1): dense.append((p[0] + (q[0] - p[0]) * j / n, p[1] + (q[1] - p[1]) * j / n))
    board_run(m, dense, lod)
    with m.at(0.6, 0, RINK_D / 2, ry=math.radians(-110)): board_run(m, [(-1.2, 0.0), (0.0, 0.0)], lod, ads=False)
    return m

def rink_ice(lod):
    """Ice sheet inside the boards, 0.06 m above the ground (material `rink_ice`), a rounded rectangle 19.88 x 11.88 m. Pivot = centre."""
    m = Mesh(); pts = rink_outline(4 if lod else 6); y = 0.06; inset = 0.06
    ring = []
    for x, z in pts:
        s = 1 - inset / max(math.hypot(x, z), 1e-3) * 0.0
        ring.append(m.add((x * (RINK_W / 2 - inset) / (RINK_W / 2), y, z * (RINK_D / 2 - inset) / (RINK_D / 2))))
    c = m.add((0, y, 0))
    for k in range(len(ring)):
        idx = (c, ring[(k + 1) % len(ring)], ring[k])
        m.face(idx if m.normal(idx).y > 0 else idx[::-1], C(0xdbeaf5), L_ICE)
    return m

def ticket_hut(lod):
    """Small skate-rental / ticket hut, 2.2 x 1.8 m, pitched snowy roof, a lit window with a sill to the front (+z), red door to the side.
    Pivot: centre of the footprint at ground level."""
    m = Mesh(); hx, hz, H, RY = 1.1, 0.9, 2.3, 3.05; wa, wb, trim = C(0x2f6b45), C(0x285c3b), C(0xf1efe9)
    m.box(-hx, hx, 0, H, -hz, hz, lambda n, k: (wa if abs(n.z) > 0.5 else wb), skip=(2, 3))
    m.box(-hx - 0.04, hx + 0.04, 0, 0.2, -hz - 0.04, hz + 0.04, C(0x4a4038), skip=(2, 3))
    # window (glow) with a frame and sill, sign
    m.box(-0.6, 0.6, 1.0, 1.8, hz, hz + 0.02, (C(0xffd59a), L_GLOW), skip=(4,))
    for x0, x1, y0, y1 in ((-0.66, 0.66, 0.94, 1.0), (-0.66, 0.66, 1.8, 1.86), (-0.66, -0.6, 1.0, 1.8), (0.6, 0.66, 1.0, 1.8)):
        m.box(x0, x1, y0, y1, hz, hz + 0.05, trim, skip=(4,))
    m.box(-0.7, 0.7, 0.96, 1.02, hz, hz + 0.3, trim)
    m.box(-0.8, 0.8, 1.94, 2.22, hz, hz + 0.05, C(0xc8262c), skip=(4,))
    if not lod: m.box(-0.7, 0.7, 2.0, 2.16, hz + 0.05, hz + 0.065, C(0xf1efe9), skip=(4,))
    # door on +x side
    m.box(hx, hx + 0.03, 0.2, 2.0, -0.4, 0.4, C(0xc8262c), skip=(0,))
    # roof: ridge along x
    ze = hz + 0.3; sl = (RY - H) / hz; ye = H - 0.3 * sl; x0, x1 = -hx - 0.2, hx + 0.2
    for s in (1, -1):
        m.prism_x([(0.0, RY + 0.02), (s * ze, ye), (s * ze, ye - 0.07), (0.0, RY - 0.05)], x0, x1, lambda n, k: C(0x3a2b22))
        m.prism_x([(0.0, RY + 0.17), (s * (ze + 0.03), ye + 0.08), (s * (ze + 0.03), ye - 0.03), (0.0, RY + 0.02)], x0 + 0.04, x1 - 0.04, snowy(SNOW_S, SNOW_S, SNOW_D))
        m.prism_x([(-hz, H), (hz, H), (0.0, RY)], (hx - 0.01) * s, (hx - 0.12) * s, lambda n, k: wb)
    # bulbs along the front eave
    for j, (x, y) in enumerate(catenary(x0 + 0.1, ye - 0.06, x1 - 0.1, ye - 0.06, 0.15, 3 if lod else 6)):
        m.bulb((x, y - 0.06, ze - 0.02), 0.07 if not lod else 0.09)
    # a rack of skates by the window (LOD0)
    if not lod:
        for i in range(4): m.box(-0.9 + i * 0.12, -0.84 + i * 0.12, 1.2, 1.45, hz + 0.02, hz + 0.1, C(0xf1efe9 if i % 2 else 0x23252b))
    return m

# ------------------------------------------------------------------ skaters (boxy figures in the style of js/people/figure.ts, x1.25 baked in)
SKATERS = [
    dict(coat=0xc8262c, legs=0x23252b, hat=0xf1efe9, pom=0xc8262c, scarf=0xf1efe9, skin=0xe6b896, pose='glide', s=1.25),
    dict(coat=0x2f5f9e, legs=0x2a3442, hat=0xe3b34a, pom=0xf1efe9, scarf=0xe3b34a, skin=0xd9a27a, pose='balance', s=0.92),
    dict(coat=0x3c6e4f, legs=0x3a2c28, hat=0x9e2a2b, pom=0xf1efe9, scarf=0x9e2a2b, skin=0xf0c8a6, pose='hands', s=1.2, long=True),
]
def skater(v, lod):
    """Skater, pivot between the blades on the ice. Facing +z (direction of travel). 0: adult gliding, one leg pushed back, arms swinging;
    1: child balancing with the arms out; 2: adult in a long coat gliding with the hands behind the back. Blades sit at y = 0 (put the
    figure 0.06 m up to stand on rink_ice)."""
    S = SKATERS[v]; m = Mesh(); coat, legs, skin = C(S['coat']), C(S['legs']), C(S['skin'])
    lean = {'glide': 0.32, 'balance': 0.12, 'hands': 0.38}[S['pose']]
    boot = C(0x23252b) if v == 1 else C(0xf1efe9)
    with m.at(0, 0, 0, s=S['s']):
        # legs: one box from the hip to the ankle, a boot along the foot direction, a blade under it. Skater 0 and 2 push with the right
        # leg (-x side), which trails behind and out with the toe turned out; the child stands on both, feet a little apart.
        HIP = 0.6
        for sx in (-1, 1):
            push = sx < 0 and S['pose'] != 'balance'
            if push: hip, ank, f = Vector((sx * 0.075, HIP, -0.02)), Vector((sx * 0.2, 0.2, -0.45)), Vector((sx * 0.75, -0.25, -0.6))
            else: hip, ank, f = Vector((sx * 0.075, HIP, 0.0)), Vector((sx * (0.12 if S['pose'] == 'balance' else 0.06), 0.11, 0.05)), Vector((sx * 0.12, 0, 1))
            m.beam(hip, ank, 0.11, 0.11, legs)
            f.normalize(); heel, toe = ank - f * 0.05, ank + f * 0.17
            side, upv = m.beam(heel + Vector((0, 0.0, 0)), toe + Vector((0, 0.0, 0)), 0.1, 0.12, boot)
            if not lod: m.beam(heel - upv * 0.08 - f * 0.03, toe - upv * 0.08 + f * 0.04, 0.02, 0.05, SILVER)
        # torso leaning forward from the hips
        with m.at(0, HIP, 0, rx=lean):
            bot = -0.3 if S.get('long') else 0.0
            m.box(-0.165, 0.165, bot, 0.46, -0.1, 0.1, coat)
            m.box(-0.13, 0.13, 0.45, 0.52, -0.08, 0.08, C(S['scarf']))                             # scarf
            if not lod: m.box(0.02, 0.09, 0.2, 0.46, 0.09, 0.115, C(S['scarf']))                    # scarf end
            # head with a bobble hat
            m.box(-0.03, 0.03, 0.5, 0.56, -0.03, 0.03, skin)
            with m.at(0, 0.66, 0.02):
                m.cyl(0.11, 0.12, -0.1, 0.06, 6 if lod else 8, skin, cap1=False, cap0=True)
                m.cyl(0.12, 0.0, 0.06, 0.13 if lod else 0.12, 6 if lod else 8, skin)
                m.cyl(0.13, 0.12, 0.02, 0.08, 6 if lod else 8, C(S['hat']), cap1=False)
                m.cyl(0.12, 0.05, 0.08, 0.2, 6 if lod else 8, C(S['hat']), cap1=True)
                m.octa((0, 0.24, 0), 0.045, C(S['pom']))
                if not lod:
                    m.box(0.035, 0.06, 0.0, 0.03, 0.11, 0.125, C(0x2b1d14)); m.box(-0.06, -0.035, 0.0, 0.03, 0.11, 0.125, C(0x2b1d14))
            # arms (sleeve + mitten) from the shoulders to a hand point (torso frame)
            for sx in (-1, 1):
                if S['pose'] == 'balance': hand = Vector((sx * 0.66, 0.3, 0.08))
                elif S['pose'] == 'hands': hand = Vector((sx * 0.07, 0.04, -0.2))
                else: hand = Vector((sx * 0.3, 0.08, 0.3)) if sx < 0 else Vector((sx * 0.32, 0.12, -0.3))
                sh = Vector((sx * 0.2, 0.42, 0.0)); hand = sh + (hand - sh).normalized() * 0.46
                m.beam(sh, sh + (hand - sh) * 0.84, 0.09, 0.09, coat)
                m.beam(sh + (hand - sh) * 0.84, hand, 0.08, 0.08, C(S['scarf']))
    return m

# ------------------------------------------------------------------ street garlands
SPAN = 12.0
def garland_span(lod):
    """A string of warm bulbs across a street: hangs from (0, 0, 0) to (12, 0, 0) with 0.9 m sag at mid-span; every other bulb hangs on a
    short drop (icicle lights). Pivot = the left attachment point. Scale x by L / 12 for other spans (8-20 m reads fine; the bulbs
    stretch with it). The wire is `christmas` (dark), the bulbs `tree_lights`."""
    m = Mesh(); n = 16 if lod else 32; pts = catenary(0, 0, SPAN, 0, 0.9, n)
    if not lod: m.tube([(x, y, 0) for x, y in pts], 0.018, WIRE, n=3)
    for i, (x, y) in enumerate(pts[1:-1], 1):
        drop = 0.0 if i % 2 else (0.22 + 0.12 * ((i // 2) % 2))
        if drop and not lod: m.tube([(x, y, 0), (x, y - drop, 0)], 0.01, WIRE, n=3)
        m.bulb((x, y - drop - 0.07, 0), 0.075 if not lod else 0.12)
    return m

def garland_star(lod):
    """Glowing star motif to hang at the middle of a span (on `tree_lights`, 1.6 m across) with a ring of small bulbs round it.
    Pivot = its hook at the top (hang it at the span's low point, x = 6, y = -0.9 before scaling)."""
    m = Mesh(); r = 0.8
    m.star((0, -0.1 - r, 0), r, 0.06, GOLD, L_BULB, inner=0.42)
    if not lod:
        for k in range(12):
            a = 2 * math.pi * k / 12; m.bulb((1.05 * r * math.cos(a), -0.1 - r + 1.05 * r * math.sin(a), 0), 0.06)
        m.tube([(0, 0, 0), (0, -0.12, 0)], 0.012, WIRE, n=3)
    return m

def garland_pole(lod):
    """Dark green steel pole for street garlands, 6.6 m: a stepped base, a finial, a hook arm at 6.0 m pointing +x (hang garland_span
    from (0.45, 6.0, 0) in pole space). Pivot: base centre. Sides: 6 (LOD0) / 4 (_lod)."""
    m = Mesh(); n = 4 if lod else 6
    m.cyl(0.17, 0.14, 0.0, 0.6, n, IRON, cap1=True); m.cyl(0.075, 0.06, 0.6, 6.4, n, IRON, cap1=True)
    m.cyl(0.1, 0.0, 6.4, 6.7, n, C(0xe3b34a))
    m.box(0.0, 0.45, 5.97, 6.03, -0.03, 0.03, IRON)
    if not lod: m.cyl(0.1, 0.08, 5.94, 6.06, n, C(0xe3b34a))
    return m

def garland_balcony(lod):
    """Fir garland with bulbs and red bows hung on a balcony rail: 3.0 m long along x, three swags 0.25 m deep. Pivot = the left end of the
    rail at rail height; the garland hangs on the +z (street) side 0.06 m off the rail. Scale x for other rail lengths."""
    m = Mesh(); pts = []
    for i in range(3):
        for j, (x, y) in enumerate(catenary(i * 1.0, 0.0, (i + 1) * 1.0, 0.0, 0.25, 3 if lod else 6)):
            if j == 0 and i > 0: continue
            pts.append((x, y, 0.08))
    m.tube(pts, 0.07 if not lod else 0.08, lambda n: SNOW_S if n.y > 0.6 else (NEEDLE if n.y > -0.2 else NEEDLE_D), n=4 if not lod else 3)
    for k, p in enumerate(pts):
        if k % 2 == 1 or lod and k % 3: continue
        m.bulb((p[0], p[1] - 0.06, 0.16), 0.055 if not lod else 0.08)
    for i in range(4):
        if lod: m.octa((i * 1.0, 0.0, 0.14), 0.07, RED); continue
        m.octa((i * 1.0 - 0.07, 0.02, 0.14), 0.06, RED, stretch=0.7); m.octa((i * 1.0 + 0.07, 0.02, 0.14), 0.06, RED, stretch=0.7)
        m.box(i * 1.0 - 0.02, i * 1.0 + 0.02, -0.16, 0.0, 0.13, 0.15, RED)
    return m

def garland_post(lod):
    """Spiral of bulbs round a lamp post: from 0.6 m to 3.8 m, radius 0.14 m (fits a post up to 0.2 m thick), 6 turns. Pivot = post axis at
    the ground. Bulbs only (`tree_lights`) plus a thin wire."""
    m = Mesh(); nb = 18 if lod else 32; r = 0.14; pts = []
    for i in range(nb + 1):
        u = i / nb; a = 6 * 2 * math.pi * u; y = 0.6 + 3.2 * u; pts.append((r * math.cos(a), y, -r * math.sin(a)))
        if i < nb: m.bulb((1.25 * r * math.cos(a), y - 0.03, -1.25 * r * math.sin(a)), 0.05 if not lod else 0.075)
    if not lod:
        fine = []
        for i in range(nb * 2 + 1):
            u = i / (nb * 2); a = 6 * 2 * math.pi * u; fine.append((r * math.cos(a), 0.6 + 3.2 * u, -r * math.sin(a)))
        m.tube(fine, 0.012, WIRE, n=3)
    return m

# ------------------------------------------------------------------ Santa hat for Fero (fits over his hard hat)
def santa_hat(lod):
    """A Santa cover pulled over Fero's white hard hat (assets/models/foreman.glb): red body over the dome, a floppy tip falling to his left
    and back, a white fur band round the helmet rim and a white pompom. The helmet's peak shows under the fur at the front.
    Frame: the `head` bone's rest frame of foreman.glb (its rest rotation is identity in the model frame, head joint at (0, 1.45, 0)):
    y up, +z = his face, +x = his left. So `headBone.add(hat)` with no offset fits; at rest the fur band sits at y 0.15-0.22 (model
    y 1.60-1.67) around the helmet rim (rx 0.164, rz 0.178, centre z -0.012, front 5 degrees higher)."""
    m = Mesh(); RX, RZ, CZ, Y0 = 0.158, 0.172, -0.012, 0.162; tilt = math.tan(math.radians(5))
    RED_H, RED_HD, FUR, FUR_S = C(0xc81e26), C(0xa3161d), C(0xf6f3ee), C(0xdcd8d2)
    nr = 10 if lod else 16
    def ring(cx, cy, cz, rx, rz, n, rot=None, lift=0.0):
        """Ellipse ring centred on (cx, cy, cz) in the helmet frame (y measured above the rim, tilt applied)."""
        out = []
        for k in range(n):
            a = 2 * math.pi * k / n; x, z = rx * math.sin(a), rz * math.cos(a)
            p = Vector((x, 0, z))
            if rot is not None: p = rot @ p
            p = p + Vector((cx, cy, cz))
            p.y += Y0 + (p.z) * tilt + lift * math.cos(a)
            p.z += CZ
            out.append(m.addw(p))
        return out
    def bridge(A, B, col):
        n = len(A)
        for k in range(n):
            k1 = (k + 1) % n; idx = (A[k], A[k1], B[k1], B[k]); m.face(idx, col(k) if callable(col) else col)
    # fur band: a lumpy ring 0.065 m tall, outside the helmet rim
    fb = 1.12; rows = [(-0.015, 1.06), (0.0, fb), (0.035, fb + 0.04), (0.065, fb), (0.075, 1.0)]
    if lod: rows = [(-0.015, 1.06), (0.03, fb + 0.04), (0.075, 1.0)]
    rings = [ring(0, y, 0, RX * f, RZ * f, nr) for y, f in rows]
    for A, B in zip(rings, rings[1:]): bridge(A, B, lambda k: FUR if k % 2 == 0 else FUR_S)
    bot = rings[0]; inner = ring(0, -0.012, 0, RX * 1.0, RZ * 1.0, nr); bridge(inner, bot, FUR_S)
    # red body: spine from the band up over the dome, then bending to his left and back, flopping down
    spine = [(0, 0.07, 0, 1.08), (0, 0.13, 0, 1.02), (0, 0.19, -0.005, 0.88), (0.0, 0.245, -0.015, 0.66), (0.03, 0.295, -0.03, 0.4),
             (0.085, 0.325, -0.055, 0.3), (0.15, 0.315, -0.085, 0.21), (0.2, 0.27, -0.11, 0.14), (0.225, 0.21, -0.125, 0.085)]
    if lod: spine = [spine[i] for i in (0, 2, 4, 6, 8)]
    prev = rings[-1]; P = [Vector(s[:3]) for s in spine]
    for i, (x, y, z, f) in enumerate(spine):
        d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        q = UP.rotation_difference(d) if i > 1 else None
        rot = q.to_matrix() if q is not None else None
        R = ring(x, y, z, RX * f * 1.0, RZ * f * (1.0 if i < 3 else 0.95), nr, rot)
        bridge(prev, R, RED_H); prev = R
    tip = P[-1] + Vector((0.01, -0.03, -0.005)); tip.y += Y0 + tip.z * tilt; tip.z += CZ
    t = m.addw(tip)
    for k in range(nr): m.face((prev[k], prev[(k + 1) % nr], t), RED_H)
    # pompom: a small faceted ball at the tip
    c = tip + Vector((0.0, -0.04, 0.0)); nn = 6 if lod else 8; rows = [-0.75, -0.25, 0.25, 0.75] if not lod else [-0.5, 0.5]; rp = 0.055
    bot_, top_ = m.addw(c + Vector((0, -rp, 0))), m.addw(c + Vector((0, rp, 0))); RR = []
    for h in rows:
        rr = rp * math.sqrt(1 - h * h); RR.append([m.addw(c + Vector((rr * math.cos(2 * math.pi * k / nn), rp * h, rr * math.sin(2 * math.pi * k / nn)))) for k in range(nn)])
    for k in range(nn):
        k1 = (k + 1) % nn; m.face((RR[0][k], RR[0][k1], bot_), FUR_S); m.face((RR[-1][k1], RR[-1][k], top_), FUR)
        for A, B in zip(RR, RR[1:]): m.face((A[k1], A[k], B[k], B[k1]), FUR if k % 2 else FUR_S)
    return m

# ------------------------------------------------------------------ objects, materials, export
def materials():
    def mat(name, base=None, emit=None, strength=0.0, rough=1.0, vc=False):
        t = bpy.data.materials.new(name); t.use_nodes = True; nt = t.node_tree; b = nt.nodes['Principled BSDF']
        if vc:
            a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'; nt.links.new(a.outputs['Color'], b.inputs['Base Color'])
        else: b.inputs['Base Color'].default_value = srgb(base)
        if emit is not None: b.inputs['Emission Color'].default_value = srgb(emit); b.inputs['Emission Strength'].default_value = strength
        b.inputs['Roughness'].default_value = rough
        return t
    return [mat('christmas', vc=True), mat('tree_lights', 0xffc477, 0xffb45a, 3.0, 0.4), mat('stall_glow', 0xffd59a, 0xffa850, 1.5, 0.8),
            mat('rink_ice', 0xdbeaf5, rough=0.12)]

SMOOTH = {'santa_hat', 'santa_hat_lod'}                                # smooth-shaded like foreman.glb
def to_object(name, m, MATS):
    used = sorted({f[2] for f in m.f}); remap = {mi: i for i, mi in enumerate(used)}
    me = bpy.data.meshes.new(name)
    me.from_pydata([(p.x, -p.z, p.y) for p in m.v], [], [f[0] for f in m.f])
    me.validate(); me.update()
    for mi in used: me.materials.append(MATS[mi])
    col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    for poly, (_, c, mi) in zip(me.polygons, m.f):
        poly.use_smooth = name in SMOOTH; poly.material_index = remap[mi]
        for li in poly.loop_indices: col.data[li].color = (c[0], c[1], c[2], 1.0)
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    tri = sum(len(p.vertices) - 2 for p in me.polygons)
    return ob, tri

KITS = {
    'market': [(f'stall_{i}', (lambda lod, i=i: stall(i, lod)), 600) for i in range(3)] + [('xmas_tree', big_tree, 2000)],
    'rink': [('rink_boards', rink_boards, 3000), ('rink_ice', rink_ice, 200), ('rink_straight', rink_straight, 120), ('rink_corner', rink_corner, 400),
             ('rink_gate', rink_gate, 200), ('ticket_hut', ticket_hut, 600)] + [(f'skater_{i}', (lambda lod, i=i: skater(i, lod)), 400) for i in range(3)],
    'garlands': [('garland_span', garland_span, 600), ('garland_star', garland_star, 300), ('garland_pole', garland_pole, 150),
                 ('garland_balcony', garland_balcony, 500), ('garland_post', garland_post, 600)],
    'hat': [('santa_hat', santa_hat, 700)],
}

def build(MATS, kits):
    out, report = {}, {}
    for kit in kits:
        objs = []
        for name, fn, limit in KITS[kit]:
            for lod in (False, True):
                ob, tri = to_object(name + ('_lod' if lod else ''), fn(lod), MATS); objs.append(ob); report[ob.name] = tri
                if not lod: assert tri <= limit, (name, tri, limit)
        out[kit] = objs
    log('TRIS', report)
    return out, report

# ------------------------------------------------------------------ previews
def inst(src, loc, ry=0.0, scale=None, name=None):
    o = bpy.data.objects.new(name or (src.name + '_i'), src.data); bpy.context.scene.collection.objects.link(o)
    o.location = (loc[0], -loc[2], loc[1]); o.rotation_euler = (0, 0, ry)
    if scale: o.scale = scale
    return o

def set_light(night):
    sc = bpy.context.scene; bg = sc.world.node_tree.nodes['Background']; sun = bpy.data.objects['sun']
    E = bpy.data.materials
    if night:
        bg.inputs['Color'].default_value = srgb(0x1a2440); bg.inputs['Strength'].default_value = 0.45
        sun.data.energy = 0.35; sun.data.color = (0.6, 0.7, 1.0)
        E['tree_lights'].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 14.0
        E['stall_glow'].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 5.0
    else:
        bg.inputs['Color'].default_value = srgb(0xb8c6d6); bg.inputs['Strength'].default_value = 1.1
        sun.data.energy = 4.0; sun.data.color = (1, 1, 1)
        for n in ('tree_lights', 'stall_glow'): E[n].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 0.0

def show_only(objs):
    keep = {o.name for o in objs}
    for o in bpy.context.scene.objects:
        if o.type == 'MESH' and o.name != 'ground': o.hide_render = o.name not in keep

def previews(kits, folder):
    os.makedirs(folder, exist_ok=True)
    allo = [o for v in kits.values() for o in v]
    preview_scene(allo)
    bpy.data.materials['ground'].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = srgb(0xe6ebf1)
    set_light(False)
    def row(objs, gap, path_prefix, eye_side, eye_game, eye_top=None, tgt=(0, 1.5, 0)):
        lods = [o for o in objs if o.name.endswith('_lod')]; main = [o for o in objs if not o.name.endswith('_lod')]
        x = -(len(main) - 1) * gap / 2
        for i, o in enumerate(main):
            o.location = (x + i * gap, 0, 0); lods[i].location = (x + i * gap, gap * 1.2, 0)
        show_only(objs)
        render_view(f'{path_prefix}-side.png', *eye_side)
        render_view(f'{path_prefix}-game.png', *eye_game)
        if eye_top: render_view(f'{path_prefix}-top.png', *eye_top)
    if 'market' in kits:
        row(kits['market'], 8.0, os.path.join(folder, 'market-row'), ((0, 3.5, 24), (0, 4.0, -2), 30), ((0, 35, 40), (0, 2, -4), 40))
    if 'rink' in kits:
        r = kits['rink']; byn = {o.name: o for o in r}
        small = [o for o in r if o.name.split('_lod')[0] in ('rink_straight', 'rink_corner', 'rink_gate', 'ticket_hut', 'skater_0', 'skater_1', 'skater_2')]
        row(small, 4.5, os.path.join(folder, 'rink-kit-row'), ((0, 2.5, 14), (0, 1.0, -2), 32), ((0, 25, 30), (0, 1, -3), 40))
        show_only([byn['skater_0'], byn['skater_1'], byn['skater_2']])
        for i, n in enumerate(('skater_0', 'skater_1', 'skater_2')): byn[n].location = (i * 1.3 - 1.3, 0, 0); byn[n].rotation_euler = (0, 0, math.radians(-35))
        render_view(os.path.join(folder, 'skaters-close.png'), (2.2, 1.4, 4.2), (0, 0.9, 0), 45)
        for n in ('skater_0', 'skater_1', 'skater_2'): byn[n].rotation_euler = (0, 0, 0)
    if 'garlands' in kits:
        g = kits['garlands']; byn = {o.name: o for o in g}
        show_only(g)
        for o in g: o.location = (0, 0, -100)
        P = inst(byn['garland_pole'], (-6.45, 0, 0)); P2 = inst(byn['garland_pole'], (6.45, 0, 0), ry=math.pi)
        byn['garland_span'].location = (-6.0, 0, 6.0); byn['garland_star'].location = (0, 0, 6.0 - 0.9)
        byn['garland_balcony'].location = (-1.5, 3, 3.0); byn['garland_post'].location = (4.0, 3, 0)
        post = bpy.data.objects.new('post', bpy.data.meshes.new('post')); bpy.context.scene.collection.objects.link(post)
        import bmesh
        bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.09, radius2=0.07, depth=4.4); bmesh.ops.translate(bm, verts=bm.verts, vec=(4.0, -3, 2.2)); bm.to_mesh(post.data); bm.free()
        rail = bpy.data.objects.new('rail', bpy.data.meshes.new('rail')); bpy.context.scene.collection.objects.link(rail)
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, verts=bm.verts, vec=(3.2, 0.05, 0.05)); bmesh.ops.translate(bm, verts=bm.verts, vec=(0, -3, 3.02)); bm.to_mesh(rail.data); bm.free()
        for o in (post, rail): o.data.materials.append(bpy.data.materials['christmas'])
        show_only(g + [P, P2, post, rail])
        render_view(os.path.join(folder, 'garlands-day.png'), (0, 4.5, 16), (0, 3.6, 0), 35)
        set_light(True); render_view(os.path.join(folder, 'garlands-night.png'), (0, 4.5, 16), (0, 3.6, 0), 35); set_light(False)
    if 'hat' in kits:
        hat_preview(kits['hat'], folder)
    if 'market' in kits and 'rink' in kits and 'garlands' in kits:
        street(kits, folder)

def hat_preview(hk, folder):
    here = os.path.dirname(os.path.abspath(__file__)); fg = os.path.join(here, '..', '..', 'assets', 'models', 'foreman.glb')
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(fg))
    new = [o for o in bpy.context.scene.objects if o not in before]
    for o in new:
        if o.type == 'ARMATURE':
            if o.animation_data: o.animation_data.action = None
            for pb in o.pose.bones: pb.matrix_basis = Matrix.Identity(4)
        if o.type == 'MESH' and 'LOD1' in o.name: o.hide_render = True
    hat = [o for o in hk if o.name == 'santa_hat'][0]; hat.location = (0, 0, 1.45)
    show_only([hat] + [o for o in new if o.type == 'MESH' and 'LOD1' not in o.name])
    render_view(os.path.join(folder, 'hat-front.png'), (0.9, 1.75, 1.9), (0, 1.55, 0), 60)
    render_view(os.path.join(folder, 'hat-side.png'), (2.1, 1.7, -0.3), (0, 1.55, 0), 60)
    render_view(os.path.join(folder, 'hat-back.png'), (-1.2, 2.0, -1.8), (0, 1.6, 0), 60)
    render_view(os.path.join(folder, 'hat-full.png'), (2.0, 1.6, 4.5), (0, 1.0, 0), 45)
    for o in new: o.hide_render = True
    hat.location = (0, 0, -100)

def street(kits, folder):
    """The market street: a 9 m lane running north-south, stalls both sides, the tree at the north end, the rink beyond, garlands across."""
    by = {o.name: o for v in kits.values() for o in v}
    for o in by.values(): o.hide_render = True
    made = []
    for i in range(6):
        z = -6 + i * 4.2
        made.append(inst(by[f'stall_{i % 3}'], (-6.0, 0, z), ry=math.pi / 2))                      # west row faces east (+x)
        made.append(inst(by[f'stall_{(i + 1) % 3}'], (6.0, 0, z + 1.0), ry=-math.pi / 2))            # east row faces west
    made.append(inst(by['xmas_tree'], (0, 0, -16)))
    rx, rz = 0, -38
    made += [inst(by['rink_boards'], (rx, 0, rz)), inst(by['rink_ice'], (rx, 0, rz)), inst(by['ticket_hut'], (rx + 3.0, 0, rz + 8.5))]
    rnd = random.Random(3)
    for k in range(9):
        a = rnd.uniform(0, 6.28); x, z = 7.0 * math.cos(a), 3.6 * math.sin(a)
        made.append(inst(by[f'skater_{k % 3}'], (rx + x, 0.06, rz + z), ry=a + math.pi))
    for i in range(4):
        z = -4 + i * 6.0
        made.append(inst(by['garland_pole'], (-8.5, 0, z))); made.append(inst(by['garland_pole'], (8.5, 0, z), ry=math.pi))
        made.append(inst(by['garland_span'], (-8.05, 6.0, z), scale=(16.1 / SPAN, 1, 1)))
        if i % 2: made.append(inst(by['garland_star'], (0, 6.0 - 0.9, z)))
    # houses behind the stalls with balcony garlands (plain boxes for scale)
    import bmesh
    hm = bpy.data.materials.new('house'); hm.use_nodes = True; hm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = srgb(0xd8c9a8)
    for s in (-1, 1):
        for j in range(4):
            h = bpy.data.objects.new('house', bpy.data.meshes.new('house')); bpy.context.scene.collection.objects.link(h)
            bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, verts=bm.verts, vec=(8, 11, 12)); bmesh.ops.translate(bm, verts=bm.verts, vec=(s * 16, -(-8 + j * 11.5), 6)); bm.to_mesh(h.data); bm.free()
            h.data.materials.append(hm); made.append(h)
            for fl in (4.0, 7.0, 10.0):
                made.append(inst(by['garland_balcony'], (s * 11.95, fl, -8 + j * 11.5 + 1.5 * s), ry=-s * math.pi / 2))
    for o in made: o.hide_render = False
    sc = bpy.context.scene
    set_light(False)
    render_view(os.path.join(folder, 'street-day-game.png'), (-10, 45, 42), (0, 0, -12), 34)
    set_light(True)
    for k, (x, z) in enumerate(((0, 0), (0, 10), (0, -10), (0, -30), (0, -46))):                # a few street-lamp fills (the game has lamps)
        L = bpy.data.objects.new(f'lamp{k}', bpy.data.lights.new(f'lamp{k}', 'POINT')); L.data.energy = 900; L.data.color = (1.0, 0.75, 0.45)
        L.location = (x, -z, 7); sc.collection.objects.link(L)
    render_view(os.path.join(folder, 'street-night-game-40m.png'), (-10, 40, 40), (0, 0, -12), 34)
    render_view(os.path.join(folder, 'street-night-game-70m.png'), (-20, 70, 62), (0, 0, -14), 32)
    render_view(os.path.join(folder, 'street-night-close.png'), (2.0, 2.2, 14), (0, 3.0, -6), 30)
    set_light(False)
    render_view(os.path.join(folder, 'street-day-close.png'), (2.0, 2.2, 14), (0, 3.0, -6), 30)

def main():
    argv = cli(); out = argv[0] if argv and not argv[0].startswith('--') else '/tmp'
    only = argv[argv.index('--only') + 1].split(',') if '--only' in argv else list(KITS)
    reset(); MATS = materials()
    kits, report = build(MATS, list(KITS))
    for kit in only:
        os.makedirs(out, exist_ok=True); export_glb(kits[kit], os.path.join(out, f'christmas-{kit}.glb'), colors='Col')
    if '--previews' in argv: previews(kits, argv[argv.index('--previews') + 1])

if __name__ == "__main__": main()

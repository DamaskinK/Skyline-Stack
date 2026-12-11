"""Majster Fero, the foreman of the tutorial and the story (S0006 06): a stylised, friendly builder, skinned and animated, one Draco GLB.

    Blender -b --factory-startup -P scripts/blender/foreman.py -- assets/models/foreman.glb [--portrait assets/ui/foreman.png] [--previews <dir>]

An original character (no existing game's character): a stocky man in his fifties, white foreman's hard hat with a peak and ribs, lime hi-vis vest
with two silver bands (EN ISO 20471 class 2 cut), rolled-up blue work shirt, navy work trousers with knee pads, brown boots, a bushy walrus
moustache, a pencil behind the ear and a clipboard in the left hand.
References (ticket Comments): Wikimedia Commons File:Warnweste gelb.jpg (vest cut, band heights), File:White Hard hat and grey gloves.jpg
(white helmet: ribs, peak, rim), File:Road Worker in Hokkaido Japan.jpg (vest over a work shirt, helmet on the head, trousers and boots),
File:Hard Hat Worker HHW01.JPG (helmet on a stocky, bearded man: head-to-helmet proportion).

Frame: written in Blender's frame (z up, the character faces -y, his left hand at +x); the glTF exporter turns it into the game frame
(y up, facing +z). 1 unit = 1 m, 1.80 m to the top of the helmet, origin between the soles.
Nodes: `foreman` (armature root, skeleton below), `foreman_LOD0` (skinned mesh), `foreman_LOD1` (skinned mesh, fewer segments, no tiny details),
both on one skin. One material `foreman` (vertex colours COLOR_0, no texture). Clips (glTF animations, 30 fps, all loop seamlessly):
idle 4 s, talk 2 s, point 2 s, wave 2 s, cheer 1.33 s, facepalm 2.5 s, walk 0.8 s, think 2.4 s, thumbsup 1.6 s, worried 2.0 s, surprised 1.6 s.
Bones for code: `head` (look at), `hand.R` / `index.R` (pointing tip),
`clipboard` (hide it by scaling to 0), `mouth` (scale z opens the mouth, e.g. lip sync), `eye.L` / `eye.R` (scale z closes them: blink).
"""
import os, sys, math, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
from mathutils import Vector, Matrix, Quaternion
from lib import cli, log, srgb, reset, export_glb, preview_scene, render_view

argv = cli(); OUT = argv[0] if argv and not argv[0].startswith('--') else '/tmp/foreman.glb'
def opt(k, d): return argv[argv.index(k) + 1] if k in argv else d
PREVIEWS = opt('--previews', None); PORTRAIT = opt('--portrait', None)
PI = math.pi; R = math.radians
FPS = 30

def V(*a): return Vector(a)
def clamp(x, a=0.0, b=1.0): return max(a, min(b, x))
def smooth(e0, e1, x):
    t = clamp((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t)
def lerp(a, b, t): return a + (b - a) * t

# ------------------------------------------------------------------ palette (sRGB hex)
SKIN, SKIN_R, LIP = 0xe7a989, 0xd98a72, 0x7a2e26
MOUTH = 0x3b1512
HAIR, BROW = 0x5b4536, 0x4a3529
MOUST = 0x564030
EYE, SHINE = 0x1b1512, 0xffffff
HELMET, HELMET_IN, MARK_B, MARK_O = 0xf3f1ea, 0x6b6f74, 0x2a5d9f, 0xee6a1c
VEST, VEST_D, BAND = 0xc8ec1e, 0xa8c81a, 0xd9dde0
SHIRT, SHIRT_L = 0x2f5f9e, 0x4a7ab8
TROUS, TROUS_D, PAD = 0x2a3140, 0x222834, 0x17191d
BELT, BUCKLE, TAPE = 0x3d2a1c, 0xb9bec3, 0xf2b21e
BOOT, BOOT_D, SOLE, LACE = 0x8a5a2e, 0x6e4524, 0x2a2420, 0x4a3020
BOARD, PAPER, CLIP, INK = 0x9b6b3e, 0xf6f4ee, 0xb9bec3, 0x6d7a8c
PENCIL, WOOD, GRAPH, BADGE = 0xf2c230, 0xe0b98a, 0x333333, 0xf6f4ee

# ------------------------------------------------------------------ mesh accumulator: vertices with bone weights, faces with a colour each
class Mesh:
    def __init__(self, q=1.0):
        self.q = q; self.v = []; self.w = []; self.f = []; self.fc = []; self.fs = []; self.tags = []
    def n(self, k, lo=4):                                  # segment count at this level of detail
        return max(lo, int(round(k * self.q / 2)) * 2)
    def tag(self, name): self.tags.append((name, sum(len(f) - 2 for f in self.f)))
    def add(self, p, w):
        self.v.append(Vector(p)); self.w.append(dict(w) if isinstance(w, dict) else {w: 1.0}); return len(self.v) - 1
    def face(self, idx, col, sm=True):
        self.f.append(tuple(idx)); self.fc.append(col); self.fs.append(sm)

    def grid(self, rows, col, w, closed=True, cap0=None, cap1=None, sm=True, capcol=None):
        """rows[i][k] points; col(i, k) -> hex of the face between row i, i+1 and column k, k+1; w(i, k, p) -> weights.
        cap0 / cap1: True (fan to the ring's centroid) or a point; closed: rings wrap round."""
        ids = [[self.add(p, w(i, k, p)) for k, p in enumerate(r)] for i, r in enumerate(rows)]
        nk = len(rows[0]); kk = nk if closed else nk - 1
        for i in range(len(rows) - 1):
            for k in range(kk):
                k1 = (k + 1) % nk
                self.face((ids[i][k], ids[i][k1], ids[i + 1][k1], ids[i + 1][k]), col(i, k), sm)
        for cap, i in ((cap0, 0), (cap1, len(rows) - 1)):
            if cap is None or cap is False: continue
            c = sum(rows[i], Vector((0, 0, 0))) / nk if cap is True else Vector(cap)
            ci = self.add(c, w(i, 0, c)); cc = capcol if capcol is not None else col(min(i, len(rows) - 2), 0)
            for k in range(kk): self.face((ids[i][k], ids[i][(k + 1) % nk], ci), cc, sm)
        return ids

    def loft(self, stations, n, col, w, up=V(0, 0, 1), caps=(True, True), sm=True, a0=0.0, sq=2.0):
        """stations: (centre, rx, ry); rings perpendicular to the path, rx along `side`, ry along the binormal. sq: superellipse exponent."""
        cs = [Vector(s[0]) for s in stations]; rows = []
        for i, (c, rx, ry) in enumerate(stations):
            t = (cs[min(i + 1, len(cs) - 1)] - cs[max(i - 1, 0)]).normalized()
            u = t.cross(up); u = u.normalized() if u.length > 1e-6 else t.orthogonal().normalized()
            v = u.cross(t).normalized()
            ring = []
            for k in range(n):
                a = a0 + 2 * PI * k / n; ca, sa = math.cos(a), math.sin(a)
                e = 2.0 / sq
                ring.append(c + u * (rx * math.copysign(abs(ca) ** e, ca)) + v * (ry * math.copysign(abs(sa) ** e, sa)))
            rows.append(ring)
        return self.grid(rows, col, w, True, caps[0], caps[1], sm)

    def ellipsoid(self, c, r, n, col, w, M=None, nv=None, sm=True):
        M = M or Matrix.Identity(3); nv = nv or max(4, n // 2); rows = []
        for i in range(1, nv):
            ph = -PI / 2 + PI * i / nv; rows.append([Vector(c) + M @ V(r[0] * math.cos(ph) * math.cos(2 * PI * k / n), r[1] * math.cos(ph) * math.sin(2 * PI * k / n), r[2] * math.sin(ph)) for k in range(n)])
        bot = Vector(c) + M @ V(0, 0, -r[2]); top = Vector(c) + M @ V(0, 0, r[2])
        cf = col if callable(col) else (lambda i, k: col)
        return self.grid(rows, cf, w if callable(w) else (lambda i, k, p: w), True, bot, top, sm)

    def box(self, c, ax, ay, az, col, w, sm=False):
        """Box centred at c with half axes ax, ay, az (vectors)."""
        c = Vector(c); ids = {}
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1): ids[sx, sy, sz] = self.add(c + ax * sx + ay * sy + az * sz, w)
        for q in (((-1, -1, -1), (-1, 1, -1), (1, 1, -1), (1, -1, -1)), ((-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)),
                  ((-1, -1, -1), (1, -1, -1), (1, -1, 1), (-1, -1, 1)), ((-1, 1, -1), (-1, 1, 1), (1, 1, 1), (1, 1, -1)),
                  ((-1, -1, -1), (-1, -1, 1), (-1, 1, 1), (-1, 1, -1)), ((1, -1, -1), (1, 1, -1), (1, 1, 1), (1, -1, 1))):
            self.face([ids[k] for k in q], col, sm)

    def cyl(self, p0, p1, r, n, col, w, r1=None, sm=True):
        return self.loft([(p0, r, r), (p1, r1 if r1 is not None else r, r1 if r1 is not None else r)], n, lambda i, k: col, lambda i, k, p: w,
                         up=V(0, 0, 1) if abs((Vector(p1) - Vector(p0)).normalized().z) < 0.9 else V(0, 1, 0), sm=sm)

# ------------------------------------------------------------------ skeleton (rest = A pose), Blender frame
SH = 33                                                     # arm angle from the vertical in the rest pose (degrees)
def arm_dir(s): return V(s * math.sin(R(SH)), 0, -math.cos(R(SH)))
J = {}
J['root'] = (V(0, 0, 0), V(0, 0, 0.2), None)
J['hips'] = (V(0, 0, 0.93), V(0, 0, 1.04), 'root')
J['spine'] = (V(0, 0, 1.04), V(0, 0, 1.20), 'hips')
J['chest'] = (V(0, 0, 1.20), V(0, 0, 1.38), 'spine')
J['neck'] = (V(0, 0.005, 1.38), V(0, 0.0, 1.45), 'chest')
J['head'] = (V(0, 0.0, 1.45), V(0, 0.0, 1.72), 'neck')
J['jaw'] = (V(0, -0.02, 1.49), V(0, -0.11, 1.42), 'head')
J['mouth'] = (V(0, -0.128, 1.469), V(0, -0.15, 1.469), 'head')
for s, L in ((1, 'L'), (-1, 'R')):
    S0 = V(s * 0.205, 0.0, 1.328); d = arm_dir(s); E = S0 + d * 0.27; W = E + d * 0.245
    J[f'shoulder.{L}'] = (V(s * 0.04, 0.0, 1.36), S0, 'chest')
    J[f'upper_arm.{L}'] = (S0, E, f'shoulder.{L}')
    J[f'forearm.{L}'] = (E, W, f'upper_arm.{L}')
    J[f'hand.{L}'] = (W, W + d * 0.09, f'forearm.{L}')
    J[f'thigh.{L}'] = (V(s * 0.10, 0.0, 0.92), V(s * 0.115, 0.0, 0.50), 'hips')
    J[f'shin.{L}'] = (V(s * 0.115, 0.0, 0.50), V(s * 0.125, 0.012, 0.10), f'thigh.{L}')
    J[f'foot.{L}'] = (V(s * 0.125, 0.012, 0.10), V(s * 0.125, -0.15, 0.03), f'shin.{L}')
    J[f'eye.{L}'] = (V(s * 0.047, -0.112, 1.558), V(s * 0.047, -0.14, 1.558), 'head')
    J[f'brow.{L}'] = (V(s * 0.052, -0.117, 1.599), V(s * 0.052, -0.145, 1.599), 'head')

def hand_frame(s):
    """Rest frame of a hand: a along the fingers, b toward the thumb (forward, -y), c out of the palm (toward the body)."""
    a = arm_dir(s); b = V(0, -1, 0); c = V(-s * math.cos(R(SH)), 0, -math.sin(R(SH)))
    return a, b, c
for s, L in ((1, 'L'), (-1, 'R')):
    a, b, c = hand_frame(s); W = J[f'hand.{L}'][0]
    J[f'fingers.{L}'] = (W + a * 0.088 - b * 0.012, W + a * 0.165 - b * 0.012, f'hand.{L}')
    J[f'index.{L}'] = (W + a * 0.09 + b * 0.03, W + a * 0.17 + b * 0.03, f'hand.{L}')
    J[f'thumb.{L}'] = (W + a * 0.02 + b * 0.034 + c * 0.008, W + a * 0.065 + b * 0.072 + c * 0.03, f'hand.{L}')
J['clipboard'] = (J['hand.L'][0] + hand_frame(1)[2] * 0.03, J['hand.L'][0] + hand_frame(1)[2] * 0.03 + hand_frame(1)[0] * 0.1, 'hand.L')
BONES = list(J)

# ------------------------------------------------------------------ body
def torso_sec(z):
    """Half width, front depth, back depth, y offset of the trunk at height z (superellipse cross-section)."""
    T = [(0.79, 0.168, 0.11, 0.11, 0.0), (0.86, 0.182, 0.125, 0.125, 0.0), (0.93, 0.198, 0.150, 0.130, 0.0), (1.00, 0.212, 0.182, 0.130, 0.0),
         (1.08, 0.218, 0.200, 0.128, 0.0), (1.16, 0.216, 0.192, 0.126, 0.0), (1.24, 0.214, 0.166, 0.124, 0.0), (1.30, 0.218, 0.146, 0.124, 0.0),
         (1.345, 0.206, 0.128, 0.118, 0.0), (1.385, 0.160, 0.100, 0.100, 0.005), (1.415, 0.095, 0.076, 0.078, 0.008), (1.44, 0.070, 0.064, 0.066, 0.008),
         (1.50, 0.066, 0.060, 0.062, 0.006)]
    if z <= T[0][0]: return T[0][1:]
    for (z0, *a), (z1, *b) in zip(T, T[1:]):
        if z <= z1:
            t = (z - z0) / (z1 - z0); t = t * t * (3 - 2 * t)
            return tuple(lerp(x, y, t) for x, y in zip(a, b))
    return T[-1][1:]

SQ = 2.6
def torso_pt(th, z, off=0.0):
    """Point on the trunk at angle th (0 = front, -y; +pi/2 = his left, +x) and height z, pushed `off` along the outward normal."""
    a, f, b, cy = torso_sec(z); s, c = math.sin(th), math.cos(th); e = 2 / SQ
    d = f if c > 0 else b
    p = V((a + 0) * math.copysign(abs(s) ** e, s), cy - d * math.copysign(abs(c) ** e, c), z)
    if off:
        h = 1e-3
        du = torso_pt(th + h, z) - torso_pt(th - h, z); dv = torso_pt(th, z + h) - torso_pt(th, z - h)
        nrm = dv.cross(du).normalized()
        if nrm.dot(V(p.x, p.y - cy, 0)) < 0: nrm = -nrm
        p = p + nrm * off
    return p

def trunk_w(z, x=0.0):
    w = {}
    hips = 1 - smooth(0.98, 1.10, z); chest = smooth(1.16, 1.28, z); neck = smooth(1.40, 1.45, z)
    spine = 1 - hips - chest
    w['hips'] = hips; w['spine'] = max(0.0, spine); w['chest'] = chest * (1 - neck); w['neck'] = chest * neck
    sh = smooth(0.13, 0.2, abs(x)) * smooth(1.26, 1.33, z) * (1 - smooth(1.38, 1.42, z)) * 0.5
    if sh > 0:
        for k in w: w[k] *= 1 - sh
        w['shoulder.L' if x > 0 else 'shoulder.R'] = sh
    return w

VEST_Z = (0.975, 1.272)
BANDS = ((1.035, 1.072), (1.135, 1.172))
BELT_Z = (0.918, 0.958)

def build(q=1.0):
    m = Mesh(q); hi = q >= 1.0
    m.tag('trunk')
    # --- trunk: trousers / belt / shirt, rows aligned with the colour borders
    zs = sorted(set([0.79, 0.86, BELT_Z[0], BELT_Z[1], 0.975, 1.03, 1.09, 1.15, 1.21, 1.26, 1.30, 1.335, 1.36, 1.385, 1.425, 1.45, 1.49]
                    if hi else [0.79, 0.86, BELT_Z[0], BELT_Z[1], 1.03, 1.15, 1.26, 1.335, 1.385, 1.425, 1.49]))
    nT = m.n(26)
    rows = [[torso_pt(2 * PI * k / nT, z) for k in range(nT)] for z in zs]
    def tcol(i, k):
        z = (zs[i] + zs[i + 1]) / 2
        if z < BELT_Z[0]: return TROUS
        if z < BELT_Z[1]: return BELT
        return SHIRT
    m.grid(rows, tcol, lambda i, k, p: trunk_w(p.z, p.x), cap0=True, cap1=False)
    # buckle, tape measure on his right hip, collar
    m.box(torso_pt(0, 0.938, 0.006), V(0.024, 0, 0), V(0, 0.005, 0), V(0, 0, 0.017), BUCKLE, {'hips': 1.0})
    tp = torso_pt(-1.75, 0.905, 0.035)
    m.box(tp, V(0, 0.038, 0) , V(-0.026, 0, 0), V(0, 0, 0.036), TAPE, {'hips': 1.0})
    if hi: m.box(tp + V(-0.0262, 0, 0.0), V(0, 0.02, 0), V(-0.002, 0, 0), V(0, 0, 0.02), 0x2a2a2a, {'hips': 1.0})
    ncol = m.n(18)
    coll = []
    for z, sc, off in ((1.395, 1.0, -0.004), (1.405, 1.0, 0.012), (1.445, 1.05, 0.014), (1.452, 1.08, 0.004)):
        coll.append([torso_pt(2 * PI * k / ncol, z, off) for k in range(ncol)])
    m.grid(coll, lambda i, k: SHIRT_L if abs(math.sin(PI * k / ncol)) > 0.12 else SHIRT, lambda i, k, p: {'neck': 0.6, 'chest': 0.4}, cap0=None, cap1=None)

    m.tag('vest')
    # --- vest: a thick C ring (open at the front zip and the V neck) up to the armpits, straps over the shoulders
    nV = m.n(28); vz = [VEST_Z[0], BANDS[0][0], BANDS[0][1], 1.10, BANDS[1][0], BANDS[1][1], 1.215, VEST_Z[1]] if hi else \
        [VEST_Z[0], BANDS[0][0], BANDS[0][1], BANDS[1][0], BANDS[1][1], 1.21, VEST_Z[1]]
    def gap(z): return 0.02 + 0.33 * smooth(1.10, VEST_Z[1] + 0.04, z)
    def thick(z):
        return 0.017 if any(b0 <= z <= b1 for b0, b1 in BANDS) else 0.013
    vrows = []
    for z in vz:
        g = gap(z); ths = [g + (2 * PI - 2 * g) * k / nV for k in range(nV + 1)]
        outer = [torso_pt(t, z, thick(z)) for t in ths]; inner = [torso_pt(t, z, -0.004) for t in reversed(ths)]
        vrows.append(outer + inner)
    def vcol(i, k):
        z = (vz[i] + vz[i + 1]) / 2
        if k > nV: return VEST_D                                           # inside
        return BAND if any(b0 <= z <= b1 for b0, b1 in BANDS) else VEST
    ids = m.grid(vrows, vcol, lambda i, k, p: trunk_w(p.z, p.x))
    for r in (ids[0], ids[-1]):                                           # hem and armpit edge
        for k in range(nV): m.face((r[k], r[k + 1], r[2 * nV + 1 - k - 1], r[2 * nV + 1 - k]), VEST_D)
    # straps: from the front panel top over the shoulder to the back
    for s in (1, -1):
        g = gap(VEST_Z[1]); pth = []
        pts = [(s * (g + 0.16), VEST_Z[1] - 0.01), (s * (g + 0.16), 1.32), (s * 0.95, 1.37), (s * PI / 2, 1.395), (s * (PI - 0.95), 1.37), (s * (PI - 0.55), 1.32), (s * (PI - 0.55), VEST_Z[1] - 0.01)]
        st = []
        for t, z in pts:
            c = torso_pt(t, z); cn = torso_pt(t, z, 0.012)
            st.append((c, cn))
        rows = []
        nS = len(pts)
        for i, (t, z) in enumerate(pts):
            # across the strap: along the surface, perpendicular to the path
            p0 = torso_pt(t, z); a = torso_pt(pts[min(i + 1, nS - 1)][0], pts[min(i + 1, nS - 1)][1]) - torso_pt(pts[max(i - 1, 0)][0], pts[max(i - 1, 0)][1])
            nrm = (torso_pt(t, z, 0.01) - p0).normalized(); acr = a.cross(nrm).normalized()
            hw = 0.036
            rows.append([p0 + acr * hw + nrm * 0.016, p0 - acr * hw + nrm * 0.016, p0 - acr * hw - nrm * 0.004, p0 + acr * hw - nrm * 0.004])
        m.grid(rows, lambda i, k: VEST if k == 0 else VEST_D, lambda i, k, p: trunk_w(p.z, p.x), cap0=True, cap1=True, sm=False)
    # name badge on his left chest
    if hi:
        bp = torso_pt(0.42, 1.205, 0.02); nrm = (torso_pt(0.42, 1.205, 0.03) - bp).normalized(); side = nrm.cross(V(0, 0, 1)).normalized()
        m.box(bp, side * 0.032, nrm * 0.003, V(0, 0, 0.02), BADGE, trunk_w(1.2, 0.08))
        m.box(bp + nrm * 0.0035 + V(0, 0, 0.007), side * 0.024, nrm * 0.0008, V(0, 0, 0.0035), MARK_B, trunk_w(1.2, 0.08))

    m.tag('legs')
    # --- legs: trousers with knee pads, hem over the boots
    nL = m.n(14)
    for s, L in ((1, 'L'), (-1, 'R')):
        th, sh, ft = J[f'thigh.{L}'][0], J[f'shin.{L}'][0], J[f'foot.{L}'][0]
        def lp(z):
            if z >= sh.z: t = (th.z - z) / (th.z - sh.z); return th.lerp(sh, t)
            t = (sh.z - z) / (sh.z - ft.z); return sh.lerp(ft, t)
        prof = [(0.96, 0.10), (0.90, 0.105), (0.80, 0.102), (0.70, 0.096), (0.60, 0.090), (0.56, 0.088), (0.50, 0.086), (0.44, 0.086), (0.32, 0.081), (0.17, 0.082), (0.12, 0.086)] if hi else \
               [(0.96, 0.10), (0.80, 0.102), (0.60, 0.090), (0.50, 0.086), (0.36, 0.082), (0.12, 0.086)]
        st = []
        for z, r in prof:
            c = lp(z) + V(-s * 0.012, 0, 0) * smooth(0.9, 0.96, z)
            st.append((c, r, r * (1.02 if 0.42 < z < 0.58 else 1.0)))
        def lw(i, k, p, s=s, L=L):
            z = p.z; kn = smooth(0.44, 0.56, z)
            w = {f'thigh.{L}': kn, f'shin.{L}': 1 - kn}
            hp = smooth(0.86, 0.97, z)
            if hp > 0: w = {k2: v * (1 - hp) for k2, v in w.items()}; w['hips'] = w.get('hips', 0) + hp
            return w
        def lc(i, k, s=s):
            z = (prof[i][0] + prof[i + 1][0]) / 2; a = 2 * PI * k / nL + PI / nL
            front = -math.sin(a) > 0.35                         # ring frame: v = binormal, -v toward -y (front)
            if 0.44 < z < 0.57 and front: return PAD
            if z < 0.14: return TROUS_D
            return TROUS
        m.loft(st, nL, lc, lw, up=V(1, 0, 0), caps=(True, True))

        # boots: upper (lofted heel to toe), sole, shaft
        bx = ft.x; nB = m.n(12)
        bst = []
        for y, hw, zt, zb in ((0.075, 0.050, 0.14, 0.03), (0.06, 0.060, 0.165, 0.03), (0.02, 0.064, 0.17, 0.03), (-0.03, 0.066, 0.135, 0.03), (-0.08, 0.066, 0.105, 0.03),
                              (-0.13, 0.064, 0.088, 0.03), (-0.17, 0.056, 0.077, 0.03), (-0.195, 0.040, 0.066, 0.03), (-0.205, 0.022, 0.058, 0.035)):
            bst.append((V(bx, y, (zt + zb) / 2), hw, (zt - zb) / 2))
        def bcol(i, k):
            a = 2 * PI * (k + 0.5) / nB; top = math.sin(a) > 0.55
            if 2 <= i <= 4 and top: return LACE
            if i >= 6: return BOOT_D
            return BOOT
        m.loft(bst, nB, bcol, lambda i, k, p, L=L: {f'foot.{L}': 1.0} if p.z < 0.14 else {f'foot.{L}': 0.6, f'shin.{L}': 0.4}, up=V(0, 0, 1), sq=3.2)
        sst = [(V(bx, y, 0.018), hw, 0.019) for y, hw in ((0.085, 0.050), (0.068, 0.068), (-0.15, 0.070), (-0.212, 0.034))]
        m.loft(sst, nB, lambda i, k: SOLE, lambda i, k, p, L=L: {f'foot.{L}': 1.0}, up=V(0, 0, 1), sq=4.0)
        m.loft([(V(bx, 0.012, 0.10), 0.068, 0.07), (V(bx, 0.012, 0.21), 0.07, 0.072)], nB, lambda i, k: BOOT_D,
               lambda i, k, p, L=L: {f'shin.{L}': 1.0} if p.z > 0.15 else {f'foot.{L}': 0.5, f'shin.{L}': 0.5}, up=V(1, 0, 0))

    m.tag('arms')
    # --- arms: sleeve to a rolled cuff above the elbow, bare forearm, chunky hand
    nA = m.n(14)
    for s, L in ((1, 'L'), (-1, 'R')):
        S0, E = J[f'upper_arm.{L}'][0], J[f'upper_arm.{L}'][1]; W = J[f'forearm.{L}'][1]; d = arm_dir(s)
        prof = [(-0.04, 0.058, SHIRT), (-0.012, 0.074, SHIRT), (0.03, 0.082, SHIRT), (0.09, 0.078, SHIRT), (0.16, 0.070, SHIRT), (0.205, 0.068, SHIRT_L),
                (0.215, 0.078, SHIRT_L), (0.25, 0.078, SHIRT_L), (0.258, 0.066, SKIN), (0.29, 0.060, SKIN), (0.36, 0.058, SKIN), (0.44, 0.050, SKIN), (0.515, 0.044, SKIN)] if hi else \
               [(-0.04, 0.058, SHIRT), (0.03, 0.086, SHIRT), (0.16, 0.070, SHIRT), (0.215, 0.078, SHIRT_L), (0.25, 0.078, SHIRT_L), (0.29, 0.060, SKIN), (0.44, 0.050, SKIN), (0.515, 0.044, SKIN)]
        st = [(S0 + d * u, r, r * 0.96) for u, r, c in prof]
        def aw(i, k, p, L=L, S0=S0, d=d):
            u = (p - S0).dot(d); w = {}
            ua = smooth(-0.06, 0.03, u); el = smooth(0.24, 0.30, u); wr = smooth(0.50, 0.53, u)
            w[f'shoulder.{L}'] = 1 - ua; w[f'upper_arm.{L}'] = ua * (1 - el); w[f'forearm.{L}'] = el * (1 - wr); w[f'hand.{L}'] = wr
            return w
        m.loft(st, nA, lambda i, k, prof=prof: prof[i + 1][2] if prof[i][2] == prof[i + 1][2] or prof[i + 1][2] != SKIN else prof[i][2], aw, up=V(0, 1, 0), caps=(True, True))
        # hand
        a, b, c = hand_frame(s); H = J[f'hand.{L}'][0]; hw = {f'hand.{L}': 1.0}
        nH = m.n(10, 8)
        pst = [(H + a * 0.0 - c * 0.002, 0.040, 0.024), (H + a * 0.03, 0.050, 0.025), (H + a * 0.07, 0.052, 0.024), (H + a * 0.098, 0.046, 0.021)]
        # palm loft along a: rx along u = a x up... use an explicit frame: build rows by hand
        def hrow(cn, wd, th, n):
            return [cn + b * (wd * math.cos(2 * PI * k / n)) + c * (th * math.sin(2 * PI * k / n)) for k in range(n)]
        m.grid([hrow(cn, wd, th, nH) for cn, wd, th in pst], lambda i, k: SKIN, lambda i, k, p, hw=hw: hw, cap0=True, cap1=True)
        # three fingers as one mitten block, the index finger alone, the thumb
        F0 = J[f'fingers.{L}'][0]; I0 = J[f'index.{L}'][0]; T0, T1 = J[f'thumb.{L}'][0], J[f'thumb.{L}'][1]
        nF = m.n(8, 6)
        def frows(o, ln, wd, th, n, bone):
            return [hrow(o + a * (ln * t), wd * (1 - 0.18 * t * t), th * (1 - 0.12 * t), n) for t in (-0.15, 0.25, 0.6, 0.92)] + [[o + a * ln + b * (wd * 0.5 * math.cos(2 * PI * k / n)) + c * (th * 0.55 * math.sin(2 * PI * k / n)) for k in range(n)]]
        m.grid(frows(F0, 0.07, 0.033, 0.019, nF, None), lambda i, k: SKIN, lambda i, k, p, L=L, F0=F0, a=a: {f'fingers.{L}': smooth(-0.005, 0.01, (p - F0).dot(a)), f'hand.{L}': 1 - smooth(-0.005, 0.01, (p - F0).dot(a))}, cap0=True, cap1=True)
        m.grid(frows(I0, 0.072, 0.0135, 0.0165, nF, None), lambda i, k: SKIN, lambda i, k, p, L=L, I0=I0, a=a: {f'index.{L}': smooth(-0.005, 0.01, (p - I0).dot(a)), f'hand.{L}': 1 - smooth(-0.005, 0.01, (p - I0).dot(a))}, cap0=True, cap1=True)
        td = (T1 - T0).normalized()
        m.loft([(T0 - td * 0.01, 0.019, 0.017), (T0 + td * 0.02, 0.018, 0.016), (T0 + (T1 - T0) * 0.75, 0.015, 0.0135), (T1 + td * 0.004, 0.009, 0.008)], nF, lambda i, k: SKIN,
               lambda i, k, p, L=L, T0=T0, td=td: {f'thumb.{L}': smooth(0.0, 0.02, (p - T0).dot(td)), f'hand.{L}': 1 - smooth(0.0, 0.02, (p - T0).dot(td))}, up=c)

    m.tag('clipboard')
    # --- clipboard in the left hand: palm against its back, fingers round its edge (rigid on the clipboard bone)
    # placed in the world of the stand pose (paper up toward his face and the viewer), then carried back to the rest pose of the hand
    cw = {'clipboard': 1.0}
    _, D_, pos_ = solve(stand()); Dh = D_['hand.L']; Wp = pos_['hand.L']; a_p, b_p, c_p = hand_axes(Dh, 'L')
    Di = Dh.inverted(); H = J['hand.L'][0]
    g = Wp + a_p * 0.072 + c_p * 0.016                          # grip: between the thumb and the curled fingers
    n_w = N(-0.10, -0.62, 0.78); r_w = V(-1, 0, 0); r_w = (r_w - n_w * r_w.dot(n_w)).normalized(); top = -(n_w.cross(r_w))
    bc = H + Di @ (g + r_w * 0.104 - top * 0.03 - Wp); ua = Di @ top; ub = Di @ r_w; nb = Di @ n_w
    m.box(bc, ua * 0.16, ub * 0.115, nb * 0.004, BOARD, cw)
    m.box(bc + nb * 0.0048 - ua * 0.008, ua * 0.142, ub * 0.103, nb * 0.0008, PAPER, cw)
    if hi:
        for j in range(5): m.box(bc + nb * 0.0058 - ua * (0.06 - 0.042 * j) + ub * 0.02, ua * 0.004, ub * (0.07 if j % 2 else 0.058), nb * 0.0004, INK, cw)
        m.box(bc + nb * 0.0058 - ua * 0.06 - ub * 0.075, ua * 0.008, ub * 0.008, nb * 0.0004, MARK_O, cw)
    m.box(bc + ua * 0.148 + nb * 0.009, ua * 0.018, ub * 0.045, nb * 0.006, CLIP, cw)

    m.tag('head')
    # --- head: one lofted shell (jowly pear) from the chin to the crown
    nHd = m.n(26)
    hr = [(1.385, 0.040, 0.026, 0.030, -0.068), (1.398, 0.075, 0.050, 0.064, -0.050), (1.42, 0.106, 0.082, 0.094, -0.034), (1.45, 0.124, 0.104, 0.115, -0.022),
          (1.49, 0.133, 0.120, 0.13, -0.012), (1.53, 0.135, 0.126, 0.137, -0.004), (1.57, 0.132, 0.124, 0.14, 0.0), (1.61, 0.124, 0.116, 0.136, 0.004),
          (1.65, 0.108, 0.100, 0.122, 0.008), (1.685, 0.082, 0.076, 0.096, 0.01), (1.71, 0.045, 0.042, 0.055, 0.01)]
    if not hi: hr = hr[::2] + ([hr[-1]] if len(hr) % 2 == 0 else [])
    def hpt(th, z):
        for (z0, *A), (z1, *B) in zip(hr, hr[1:]):
            if z0 <= z <= z1: t = (z - z0) / (z1 - z0); a_, f_, b_, cy = (lerp(x, y, t) for x, y in zip(A, B)); break
        s_, c_ = math.sin(th), math.cos(th); e = 2 / 2.3; d_ = f_ if c_ > 0 else b_
        return V(a_ * math.copysign(abs(s_) ** e, s_), cy - d_ * math.copysign(abs(c_) ** e, c_), z)
    hrows = [[hpt(2 * PI * k / nHd, z) for k in range(nHd)] for z, *_ in hr]
    def hw_(i, k, p):
        j = smooth(1.475, 1.43, p.z) * smooth(-0.02, -0.07, p.y) if p.z < 1.475 else 0.0
        nk = smooth(1.43, 1.39, p.z) * (1 - smooth(-0.04, -0.07, p.y))
        w = {'head': 1 - j - nk};
        if j > 0: w['jaw'] = j
        if nk > 0: w['neck'] = nk
        return w
    def hcol(i, k):
        z = (hr[i][0] + hr[i + 1][0]) / 2; a_ = 2 * PI * (k + 0.5) / nHd
        back = math.cos(a_) < -0.15
        if back and 1.44 < z < 1.62: return HAIR
        return SKIN
    m.grid(hrows, hcol, hw_, cap0=hpt(0, hr[0][0]) + V(0, 0, -0.004), cap1=True)
    hd = {'head': 1.0}
    # ears
    for s in (1, -1):
        Me = Matrix.Rotation(R(-s * 12), 3, 'Z') @ Matrix.Rotation(R(8), 3, 'X')
        m.ellipsoid(V(s * 0.137, 0.014, 1.545), (0.021, 0.032, 0.044), m.n(10, 6), SKIN, hd, Me)
        m.ellipsoid(V(s * 0.152, 0.012, 1.543), (0.007, 0.019, 0.027), m.n(8, 6), SKIN_R, hd, Me) if hi else None
    # nose: a big round one, a little redder
    m.ellipsoid(V(0, -0.140, 1.522), (0.033, 0.034, 0.036), m.n(12, 8), SKIN_R, hd)
    # cheeks (blush)
    if hi:
        for s in (1, -1): m.ellipsoid(V(s * 0.078, -0.105, 1.512), (0.026, 0.01, 0.019), 8, 0xe39a86, hd, Matrix.Rotation(R(s * 28), 3, 'Z'))
    # eyes: black ovals with a catchlight, scaled shut by their bones
    for s, L in ((1, 'L'), (-1, 'R')):
        e0 = J[f'eye.{L}'][0]; ew = {f'eye.{L}': 1.0}
        m.ellipsoid(e0, (0.018, 0.012, 0.026), m.n(10, 6), EYE, ew, Matrix.Rotation(R(-s * 14), 3, 'Z'))
        if hi: m.ellipsoid(e0 + V(s * 0.005, -0.0105, 0.009), (0.0048, 0.003, 0.0055), 6, SHINE, ew)
        # brows: bushy, a little arched
        b0 = J[f'brow.{L}'][0]; bw = {f'brow.{L}': 1.0}
        bst = []
        for x in (-0.034, -0.02, -0.006, 0.008, 0.022, 0.036):               # inner end (toward the nose) to the outer end
            u = (x + 0.034) / 0.07
            bst.append((b0 + V(s * x, 0.011 * (x * 10) ** 2 - 0.002, 0.008 * math.sin(PI * min(1, u * 1.15)) - 0.004 * u), 0.0045 + 0.0085 * math.sin(PI * (0.15 + 0.7 * u)) * (1 - 0.35 * u), 0.008))
        m.loft(bst, m.n(8, 6), lambda i, k: BROW, lambda i, k, p, bw=bw: bw, up=V(0, -1, 0))
    # mouth: a dark smile under the moustache, opened by scaling the mouth bone
    mw = {'mouth': 1.0}
    xs = (-0.04, -0.03, -0.018, -0.006, 0.006, 0.018, 0.03, 0.04)
    mst = [(V(x, -0.129 + 0.28 * x * x, 1.459 + 4.5 * x * x), 0.0025 + 0.0105 * math.sqrt(max(0.0, 1 - (x / 0.042) ** 2)), 0.0065) for x in xs]
    m.loft(mst, m.n(8, 6), lambda i, k: MOUTH, lambda i, k, p, mw=mw: mw, up=V(0, -1, 0))
    if hi: m.loft([(p + V(0, -0.0035, 0.0062 - 4.5 * p.x * p.x * 0.2), 0.0032, 0.003) for p, rz, ry in mst[1:-1]], 6, lambda i, k: 0xf4efe6, lambda i, k, p, mw=mw: mw, up=V(0, -1, 0))   # upper teeth
    # moustache: big and bushy, the tips lifted a little (a friendly one)
    mus = []
    for x in (-0.088, -0.074, -0.056, -0.034, -0.012, 0.012, 0.034, 0.056, 0.074, 0.088):
        t = abs(x) / 0.088
        y = -0.150 + 0.058 * t ** 2; z = 1.494 - 0.026 * t ** 2 + 0.016 * t ** 6
        mus.append((V(x, y, z), 0.025 * (1 - 0.55 * t ** 1.6) + 0.003, 0.021 * (1 - 0.5 * t ** 1.5) + 0.003))
    m.loft(mus, m.n(10, 8), lambda i, k: MOUST, lambda i, k, p: hd, up=V(0, -1, 0))
    # hair at the back under the helmet
    m.ellipsoid(V(0, 0.045, 1.565), (0.13, 0.11, 0.075), m.n(14, 8), HAIR, hd, nv=5)
    # pencil behind his right ear
    if hi:
        p0, p1 = V(-0.142, -0.07, 1.592), V(-0.150, 0.065, 1.58)
        m.cyl(p0 + (p1 - p0) * 0.12, p1, 0.0062, 6, PENCIL, hd, sm=False)
        m.cyl(p0 + (p1 - p0) * 0.04, p0 + (p1 - p0) * 0.12, 0.0035, 6, WOOD, hd, r1=0.0062, sm=False)
        m.cyl(p0, p0 + (p1 - p0) * 0.04, 0.0006, 6, GRAPH, hd, r1=0.0035, sm=False)
        m.cyl(p1, p1 + (p1 - p0) * 0.07, 0.0064, 6, 0xe58b9a, hd)

    m.tag('helmet')
    # --- helmet: dome with a rim and a peak, three ribs, the stacked-blocks mark at the front
    nHm = m.n(26)
    HC = V(0, 0.012, 0.0); RX, RY = 0.158, 0.172
    tilt = R(5)                                                   # the front rides a little higher
    def hm(t, r, z):                                              # angle t (0 front), radius factor r, height z above the rim
        p = V(RX * r * math.sin(t), HC.y - RY * r * math.cos(t), 1.612 + z)
        return V(p.x, p.y, p.z - (p.y - HC.y) * math.tan(tilt))
    prof = [(0.94, 0.0), (1.0, -0.004), (1.035, 0.006), (1.035, 0.014), (1.0, 0.02), (0.99, 0.045), (0.955, 0.085), (0.89, 0.125), (0.79, 0.160), (0.64, 0.188), (0.44, 0.205), (0.2, 0.213)]
    if not hi: prof = [(0.90, 0.0), (1.035, 0.004), (1.0, 0.02), (0.955, 0.085), (0.79, 0.160), (0.44, 0.205)]
    hrows2 = [[hm(2 * PI * k / nHm, r, z) for k in range(nHm)] for r, z in prof]
    m.grid(hrows2, lambda i, k: HELMET_IN if i == 0 else HELMET, lambda i, k, p: hd, cap0=True, cap1=hm(0, 0, 0.216), capcol=HELMET)
    # inside of the shell (dark band under the rim)
    # peak: a curved visor in front of the rim
    pk = []
    nP = m.n(10, 6)
    for j in range(nP + 1):
        t = -0.85 + 1.7 * j / nP
        e = hm(t, 1.0, 0.012); o = hm(t, 1.0 + 0.36 * math.cos(t * 0.95) ** 2, 0.004)
        pk.append((e, o))
    rows = [[e + V(0, 0, 0.005), o + V(0, 0, 0.003), o + V(0, 0, -0.004), e + V(0, 0, -0.006)] for e, o in pk]
    m.grid(rows, lambda i, k: HELMET, lambda i, k, p: hd, cap0=True, cap1=True, sm=False)
    # ribs over the dome: on the shell's own profile rows, front to back (a centre rib and two side ribs)
    DC = V(0, HC.y, 1.66)
    def rib(xo, hw, ht):
        fr, bk = [], []
        for r, z in prof[5:]:
            if RX * r < abs(xo) + 0.012: break
            tf = math.asin(xo / (RX * r)); fr.append(hm(tf, r, z)); bk.append(hm(PI - tf, r, z))
        top = hm(0, 0, 0.216) if xo == 0 else None
        path = fr + ([top] if top else []) + bk[::-1]
        rows = []
        for p_ in path:
            nrm = (p_ - DC).normalized(); acr = V(1, 0, 0) - nrm * nrm.x; acr.normalize()
            rows.append([p_ + acr * hw - nrm * 0.004, p_ + acr * hw * 0.6 + nrm * ht, p_ - acr * hw * 0.6 + nrm * ht, p_ - acr * hw - nrm * 0.004])
        m.grid(rows, lambda i, k: HELMET, lambda i, k, p: hd, closed=True, cap0=True, cap1=True)
    rib(0.0, 0.013, 0.011)
    if hi:
        rib(0.052, 0.009, 0.008); rib(-0.052, 0.009, 0.008)
    if hi:   # the game's mark: three stacked blocks, a sticker on the front left of the shell
        t0 = 0.42; r0, z0 = 0.955, 0.06
        for j, (w_, du, col) in enumerate(((0.017, 0.0, MARK_B), (0.014, 0.004, MARK_O), (0.011, -0.002, MARK_B))):
            pc = hm(t0 + du * 6, r0 * (1 - 0.01 * j), z0 + 0.0115 * j); nrm = (pc - DC).normalized(); tg = V(0, 0, 1).cross(nrm).normalized(); up_ = nrm.cross(tg)
            m.box(pc + nrm * 0.0012, tg * w_, nrm * 0.0016, up_ * 0.0052, col, hd)
    m.tag('end')
    return m

# ------------------------------------------------------------------ Blender objects
def make_material():
    mt = bpy.data.materials.new('foreman'); mt.use_nodes = True; nt = mt.node_tree; b = nt.nodes['Principled BSDF']
    a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'; nt.links.new(a.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.62
    return mt

def to_object(m, name, arm, mat):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in m.v], [], m.f); me.update()
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    me.polygons.foreach_set('use_smooth', m.fs)
    ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    cols = []
    for p in me.polygons:
        c = srgb(m.fc[p.index])
        for _ in range(p.loop_total): cols.extend(c)
    ca.data.foreach_set('color', cols)
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    groups = {b: o.vertex_groups.new(name=b) for b in BONES}
    for i, w in enumerate(m.w):
        items = sorted(((k, v) for k, v in w.items() if v > 1e-3), key=lambda kv: -kv[1])[:4]
        tot = sum(v for _, v in items) or 1.0
        for k, v in items: groups[k].add([i], v / tot, 'REPLACE')
    o.parent = arm; mod = o.modifiers.new('arm', 'ARMATURE'); mod.object = arm
    return o

def make_armature():
    ad = bpy.data.armatures.new('foreman'); arm = bpy.data.objects.new('foreman', ad); bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm; arm.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for n in BONES:
        h, t, p = J[n]; e = ad.edit_bones.new(n); e.head = h; e.tail = t
        e.align_roll(V(0, -1, 0) if abs((t - h).normalized().y) < 0.9 else V(0, 0, 1))
        if p: e.parent = ad.edit_bones[p]; e.use_connect = False
        e.use_deform = n != 'root'
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm

# ------------------------------------------------------------------ poses: forward kinematics in armature space
PARENT = {n: J[n][2] for n in BONES}
def qrot(axis, deg): return Quaternion(Vector(axis).normalized(), R(deg))
def X(d): return qrot((1, 0, 0), d)
def Y(d): return qrot((0, 1, 0), d)
def Z(d): return qrot((0, 0, 1), d)
def N(*a): return Vector(a).normalized()
ARM_L = (0.27, 0.245)                                       # upper arm, forearm

def frame_q(L, a_new, c_new):
    """World delta that turns the rest hand frame (a fingers, c palm out) of hand L into the given directions."""
    s = 1 if L == 'L' else -1; a0, b0, c0 = hand_frame(s)
    a1 = Vector(a_new).normalized(); c1 = Vector(c_new); c1 = (c1 - a1 * c1.dot(a1)).normalized()
    b1 = (c1.cross(a1) if s > 0 else a1.cross(c1)).normalized()
    M0 = Matrix((a0, b0, c0)).transposed(); M1 = Matrix((a1, b1, c1)).transposed()
    return (M1 @ M0.inverted()).to_quaternion()

def hand_axes(Dh, L):
    s = 1 if L == 'L' else -1; a, b, c = hand_frame(s)
    return Dh @ a, Dh @ b, Dh @ c

def solve(pose):
    """pose: bone -> ('rel', Quaternion): a turn in the parent's (rest-aligned) frame; ('abs', Quaternion): a world delta;
    'ik.L' / 'ik.R': (wrist target, pole, finger direction, palm direction) or a callable(D, pos) returning that (two-bone arm, the hand set by its frame);
    'loc': bone -> world offset; 'scale': bone -> (x, y, z). Returns (local rotations, world deltas, posed head positions)."""
    D = {}; Q = {}; pos = {}
    for n in BONES:
        p = PARENT[n]; Dp = D[p] if p else Quaternion()
        h = J[n][0]
        base = pos[p] + Dp @ (h - J[p][0]) if p else h.copy()
        pos[n] = base + Vector(pose.get('loc', {}).get(n, (0, 0, 0)))
        side = n[-1]
        if n.startswith('upper_arm') and f'ik.{side}' in pose:
            ik = pose[f'ik.{side}']
            if callable(ik): ik = ik(D, pos)
            T, pole, fa, fc = ik
            S = pos[n]; l1, l2 = ARM_L; T = Vector(T); dv = T - S; d = min(max(dv.length, 0.08), l1 + l2 - 1e-4); u = dv.normalized()
            ca = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d); sa = math.sqrt(max(0.0, 1 - ca * ca))
            v = Vector(pole) - u * Vector(pole).dot(u); v.normalize()
            El = S + (u * ca + v * sa) * l1; Tn = S + u * d
            d_up = (El - S).normalized(); d_fo = (Tn - El).normalized()
            r_up = (J[n][1] - J[n][0]).normalized(); fn = f'forearm.{side}'; hn = f'hand.{side}'
            Du = r_up.rotation_difference(d_up)
            Df = (Du @ (J[fn][1] - J[fn][0]).normalized()).rotation_difference(d_fo) @ Du
            Dh = frame_q(side, fa, fc)
            # share the wrist twist with the forearm (no candy wrapper at the wrist)
            rel = Df.inverted() @ Dh; ax = (J[fn][1] - J[fn][0]).normalized()
            tw = 2 * math.atan2(Vector((rel.x, rel.y, rel.z)).dot(ax), rel.w)
            Df = Df @ Quaternion(ax, 0.5 * tw)
            pose = dict(pose); pose[n] = ('abs', Du); pose[fn] = ('abs', Df); pose[hn] = ('abs', Dh)
        kind, q = pose.get(n, ('rel', Quaternion()))
        if kind == 'abs': D[n] = q; Q[n] = Dp.inverted() @ q
        else: D[n] = Dp @ q; Q[n] = q
    return Q, D, pos

def apply_pose(arm, pose, frame):
    Q, D, pos = solve(pose)
    for n in BONES:
        pb = ARM.pose.bones[n]; Rr = ARM.data.bones[n].matrix_local.to_3x3()
        lq = (Rr.inverted() @ Q[n].to_matrix() @ Rr).to_quaternion()
        pb.rotation_mode = 'QUATERNION'; pb.rotation_quaternion = lq
        p = PARENT[n]
        loc = Vector(pose.get('loc', {}).get(n, (0, 0, 0)))
        if p: loc = D[p].inverted() @ loc                     # offsets are world vectors; the bone moves in its parent's frame
        pb.location = Rr.inverted() @ loc
        pb.scale = pose.get('scale', {}).get(n, (1, 1, 1))
        if frame is not None:
            pb.keyframe_insert('rotation_quaternion', frame=frame); pb.keyframe_insert('location', frame=frame); pb.keyframe_insert('scale', frame=frame)

def curl(L, f=70, i=None, t=30):
    """Finger curl toward the palm (degrees): the three-finger block f, the index i (defaults to f), the thumb t."""
    s = 1 if L == 'L' else -1; a, b, c = hand_frame(s)
    return {f'fingers.{L}': ('rel', qrot(a.cross(c), f)), f'index.{L}': ('rel', qrot(a.cross(c), f if i is None else i)),
            f'thumb.{L}': ('rel', qrot(b.cross(c), t))}

def P(*parts, **kw):
    d = {}
    for p in parts: d.update(p)
    for k, v in kw.items(): d[k] = v
    return d

def at_head(D, pos, p):
    """A point given in the rest frame of the head, carried by the posed head."""
    return pos['head'] + D['head'] @ (Vector(p) - J['head'][0])

# base stance: the clipboard arm bent in front of the belly, the right arm hangs relaxed
HOLD_IK = (V(0.115, -0.26, 1.0), V(1.0, 0.5, -0.6), N(-0.35, -0.93, 0.08), N(-0.95, 0.15, -0.25))
HOLD = P({'ik.L': HOLD_IK}, curl('L', 78, 74, 18))
REST_R = P({'ik.R': (V(-0.285, -0.035, 0.85), V(-0.2, 1.0, 0.1), N(0.08, -0.12, -1.0), N(1.0, -0.1, 0.0))}, curl('R', 32, 24, 12))

def stand(*parts, **over):
    d = P(HOLD, REST_R, *parts); d['loc'] = {}; d['scale'] = {}
    for k, v in over.items():
        if k in ('loc', 'scale'): d[k].update(v)
        else: d[k] = v
    return d

def face(mo=1.0, ey=1.0, br=0.0):
    """Mouth opening (1 = the resting smile), eyes (1 open, 0.1 shut), brows up (+) / down (-) in metres."""
    return dict(scale={'mouth': (1, 1, mo), 'eye.L': (1, 1, ey), 'eye.R': (1, 1, ey)}, loc={'brow.L': (0, 0, br), 'brow.R': (0, 0, br)})

def F(pose, fc, extra_loc=None):
    pose['scale'].update(fc['scale']); pose['loc'].update(fc['loc'])
    if extra_loc: pose['loc'].update(extra_loc)
    return pose

def clips():
    C = {}
    # idle: breathing, a slow look round, one blink, a slight sway
    def idle(t, blink=1.0, look=0.0, br=0.0):
        return F(stand(chest=('rel', X(-1.5 * br)), spine=('rel', X(0.8 * br)), head=('rel', Z(look) @ X(1.0 * br)), neck=('rel', X(-1.0 * br)),
                       hips=('rel', Y(1.2 * math.sin(t * 2 * PI)))), face(1.0, blink, 0.0))
    C['idle'] = [(0, idle(0, 1, 0, 0)), (30, idle(0.25, 1, 6, 1)), (60, idle(0.5, 1, 10, 0)), (64, idle(0.5, 0.08, 9, 0)), (68, idle(0.5, 1, 8, 0)),
                 (90, idle(0.75, 1, -4, 1)), (120, idle(1.0, 1, 0, 0))]
    # talk: the mouth flaps, the head nods, the right hand gestures palm up
    def talk(o, nod, g, br=0.0):
        ik = (V(-0.26 - 0.05 * g, -0.27 - 0.04 * g, 1.07 + 0.05 * g), V(-1, 0.4, -0.5), N(-0.35, -0.92, 0.12), N(0.15, -0.25, 0.95))
        return F(stand({'ik.R': ik}, curl('R', 18, 10, 6), head=('rel', X(nod) @ Z(-3 * g)), chest=('rel', Z(-3 * g))), face(o, 1.0, br))
    C['talk'] = [(0, talk(1.2, 0, 0)), (5, talk(2.4, 3, 0.3, 0.004)), (10, talk(1.1, 1, 0.5)), (15, talk(2.6, 4, 0.8, 0.005)), (21, talk(1.0, 0, 1.0)), (27, talk(2.2, -2, 0.7, 0.003)),
                 (33, talk(1.2, 2, 0.4)), (39, talk(2.5, 4, 0.2, 0.004)), (45, talk(1.0, 0, 0.1)), (52, talk(2.0, 2, 0.05, 0.002)), (60, talk(1.2, 0, 0))]
    # point: the right arm out toward his front right, index straight
    def point(b):
        dr = N(-0.62, -0.70, 0.36 + 0.03 * b)
        ik = lambda D, pos: (pos['upper_arm.R'] + dr * 0.505, V(0, 0.3, -1), dr, N(0.4, 0.2, -0.9))
        return F(stand({'ik.R': ik}, curl('R', 100, 0, 60), head=('rel', Z(-20) @ X(-4)), chest=('rel', Z(-8))), face(1.8, 1.0, 0.004))
    C['point'] = [(0, point(0)), (30, point(1)), (60, point(0))]
    # wave: the right hand up, palm out, swinging
    def wave(sw):
        ik = (V(-0.44 + 0.06 * sw, -0.12, 1.60), V(-0.6, 0.3, -1.0), N(0.35 * sw, -0.12, 1.0), N(0.0, -1.0, 0.1))
        return F(stand({'ik.R': ik}, curl('R', 6, 4, 4), head=('rel', Z(-6) @ Y(-3 * sw)), chest=('rel', Y(-3))), face(2.2, 1.0, 0.007))
    C['wave'] = [(0, wave(-1)), (15, wave(1)), (30, wave(-1)), (45, wave(1)), (60, wave(-1))]
    # cheer: both fists up, a hop
    def cheer(h, up):
        k = 1 - h; lift = 0.09 * h - 0.06 * k
        ikR = (V(-0.30, -0.10, 1.86 + lift), V(-1, 0, -0.2), N(-0.1, -0.15, 1.0), N(0.95, 0, 0.1))
        ikL = (V(0.30, -0.12, 1.84 + lift), V(1, 0, -0.2), N(0.05, -0.6, 0.8), N(-0.95, 0, 0.1))
        p = P({'ik.R': ikR, 'ik.L': ikL}, curl('R', 100, 100, 70), curl('L', 78, 74, 18),
              {'thigh.L': ('rel', X(-25 * k)), 'thigh.R': ('rel', X(-25 * k)), 'shin.L': ('rel', X(48 * k)), 'shin.R': ('rel', X(48 * k)),
               'foot.L': ('rel', X(-23 * k)), 'foot.R': ('rel', X(-23 * k)), 'head': ('rel', X(-10 * up)), 'chest': ('rel', X(-5 * up))})
        p['loc'] = {'root': (0, 0, lift)}; p['scale'] = {}
        return F(p, face(3.0, 0.2 if up > 0.5 else 1.0, 0.009))
    C['cheer'] = [(0, cheer(0, 0.3)), (12, cheer(1, 1)), (20, cheer(0.55, 1)), (28, cheer(0, 0.6)), (40, cheer(0, 0.3))]
    # facepalm: the right palm over the eyes, the head shakes slowly
    def palm(sh):
        def ik(D, pos):
            fa = D['head'] @ N(0.25, -0.15, 1.0); fc = D['head'] @ V(0, 1, 0)
            pc = at_head(D, pos, V(0.0, -0.185, 1.56))                  # the palm centre in front of the eyes
            s = -1; a0, b0, c0 = hand_frame(s)
            return (pc - fa * 0.05 - frame_q('R', fa, fc) @ c0 * 0.03, V(-1, 0.2, -0.6), fa, fc)
        return F(stand({'ik.R': ik}, curl('R', 14, 10, 20), head=('rel', X(20) @ Z(sh)), neck=('rel', X(6)), chest=('rel', X(7))), face(0.7, 0.1, -0.005))
    C['facepalm'] = [(0, palm(0)), (19, palm(7)), (38, palm(-7)), (56, palm(5)), (75, palm(0))]
    # walk: brisk looping walk cycle (0.8 s = 24 frames), clipboard held steady, right arm & legs swinging naturally
    def walk(ph):
        s, c = math.sin(2 * PI * ph), math.cos(2 * PI * ph)
        sR, cR = -s, -c
        def leg(si, co):
            th = -23 * co - 2
            sh = max(2.0, 20 - 18 * si - 10 * co)
            ft = -0.65 * th - 0.55 * sh + 4 * co
            return th, sh, ft
        thL, shL, ftL = leg(s, c)
        thR, shR, ftR = leg(sR, cR)
        bob = -0.025 * math.cos(4 * PI * ph)
        ikR = (V(-0.295, -0.035 + 0.15 * c, 0.87 + 0.04 * abs(c)), V(-0.25, 1.0, 0.15), N(0.08, -0.15 + 0.35 * c, -0.95), N(1.0, -0.1, 0.0))
        ikL = (V(0.115, -0.26 - 0.012 * c, 1.00 + 0.015 * s), V(1.0, 0.5, -0.6), N(-0.35, -0.93, 0.08), N(-0.95, 0.15, -0.25))
        p = P({'ik.R': ikR, 'ik.L': ikL}, curl('R', 35, 25, 14), curl('L', 78, 74, 18), {
            'thigh.L': ('rel', X(thL)), 'shin.L': ('rel', X(shL)), 'foot.L': ('rel', X(ftL)),
            'thigh.R': ('rel', X(thR)), 'shin.R': ('rel', X(shR)), 'foot.R': ('rel', X(ftR)),
            'hips': ('rel', Z(4 * c) @ Y(2.5 * s)), 'chest': ('rel', X(4) @ Z(-7 * c)),
            'head': ('rel', Z(3 * c) @ X(-2)),
        })
        p['loc'] = {'root': (0, 0, bob)}; p['scale'] = {}
        return F(p, face(1.15, 1.0, 0.002))
    C['walk'] = [(k * 3, walk(k / 8)) for k in range(9)]
    # think: right hand resting under chin, elbow down, thoughtful asymmetric brow
    def think(ph):
        sw = math.sin(2 * PI * ph)
        def ik(D, pos):
            ch = at_head(D, pos, V(-0.015 + 0.008 * sw, -0.165, 1.365))
            fa = D['head'] @ N(0.45, 0.25, 0.85); fc = D['head'] @ N(0.55, -0.80, 0.20)
            return (ch - fa * 0.085, V(-0.35, -0.85, -0.55), fa, fc)
        p = stand({'ik.R': ik}, curl('R', 82, 42, 22),
                  head=('rel', X(-5 + 2 * sw) @ Z(-7 + 3 * sw) @ Y(6)), neck=('rel', X(-2)), chest=('rel', Z(-4)))
        return F(p, face(0.6, 0.92, 0.0), {'brow.L': (0, 0, 0.005), 'brow.R': (0, 0, -0.003)})
    C['think'] = [(0, think(0)), (18, think(0.25)), (36, think(0.5)), (54, think(0.75)), (72, think(1.0))]
    # thumbsup: right fist raised forward-right with thumb proudly straight up
    def thumbsup(b):
        fa = N(0.55, -0.83, -0.05 + 0.06 * b); fc = N(0.83, 0.55, -0.05)
        ik = (V(-0.30, -0.35, 1.32 + 0.045 * b), V(-0.35, 0.3, -0.9), fa, fc)
        p = stand({'ik.R': ik}, curl('R', 110, 110, -8),
                  head=('rel', X(-3 - 3 * b) @ Z(-5)), chest=('rel', X(-3 * b) @ Z(-5)))
        return F(p, face(2.1, 0.85, 0.006))
    C['thumbsup'] = [(0, thumbsup(0)), (12, thumbsup(1)), (24, thumbsup(0.3)), (36, thumbsup(0.9)), (48, thumbsup(0))]
    # worried: right hand scratching the side of the hard hat, shoulders hunched
    def worried(ph):
        sc_ = math.sin(2 * PI * ph)
        def ik(D, pos):
            rim = at_head(D, pos, V(-0.195, -0.02 + 0.024 * sc_, 1.65))
            fa = D['head'] @ N(0.65, -0.15, 0.72); fc = D['head'] @ N(0.65, 0.35, -0.65)
            return (rim - fa * 0.09, V(-0.9, -0.25, 0.2), fa, fc)
        p = stand({'ik.R': ik}, curl('R', 72, 42, 30),
                  head=('rel', Z(-8) @ Y(-6) @ X(5 + 2 * sc_)), chest=('rel', X(4)))
        return F(p, face(0.52, 0.95, -0.003))
    C['worried'] = [(0, worried(0)), (15, worried(0.25)), (30, worried(0.5)), (45, worried(0.75)), (60, worried(1.0))]
    # surprised: slight recoil back, open right hand up, wide eyes and open mouth
    def surprised(b):
        ikR = (V(-0.39, -0.24 - 0.03 * b, 1.30 + 0.05 * b), V(-0.4, 0.5, -0.8), N(0.15, -0.42, 0.89), N(0.85, -0.35, 0.35))
        ikL = (V(0.16, -0.29, 1.07 + 0.03 * b), V(1.0, 0.4, -0.6), N(-0.35, -0.93, 0.08), N(-0.95, 0.15, -0.25))
        p = P({'ik.R': ikR, 'ik.L': ikL}, curl('R', 12, 8, 5), curl('L', 78, 74, 18),
              head=('rel', X(-10 - 3 * b)), chest=('rel', X(-8 * b)), hips=('rel', X(4 * b)))
        p['loc'] = {'root': (0, 0, 0.02 * b)}; p['scale'] = {}
        return F(p, face(2.5, 1.2, 0.009))
    C['surprised'] = [(0, surprised(0.2)), (12, surprised(1.0)), (28, surprised(0.45)), (48, surprised(0.2))]
    return C

# ------------------------------------------------------------------ main
reset()
sc = bpy.context.scene; sc.render.fps = FPS
mat = make_material()
ARM = make_armature()
m0 = build(1.0); m1 = build(0.55)
o0 = to_object(m0, 'foreman_LOD0', ARM, mat); o1 = to_object(m1, 'foreman_LOD1', ARM, mat)
def tris(m): return sum(len(f) - 2 for f in m.f)
log('parts', [(b[0], b[1] - a[1]) for a, b in zip(m0.tags, m0.tags[1:])])
log('triangles LOD0', tris(m0), 'LOD1', tris(m1), 'vertices', len(m0.v))

ARM.animation_data_create()
CL = clips(); acts = {}
for name, keys in CL.items():
    act = bpy.data.actions.new(name); act.use_fake_user = True; ARM.animation_data.action = act
    for f, pose in keys: apply_pose(ARM, pose, f)
    acts[name] = (act, keys[-1][0])
    log('clip', name, keys[-1][0] / FPS, 's')
# no active action on export of the rest pose; the exporter writes every action as its own animation
ARM.animation_data.action = None
for n in BONES: ARM.pose.bones[n].rotation_quaternion = Quaternion(); ARM.pose.bones[n].location = (0, 0, 0); ARM.pose.bones[n].scale = (1, 1, 1)

def export(path):
    bpy.ops.object.select_all(action='DESELECT')
    for o in (ARM, o0, o1): o.select_set(True)
    bpy.context.view_layer.objects.active = ARM
    kw = dict(filepath=path, export_format='GLB', use_selection=True, export_apply=False, export_yup=True, export_extras=True,
              export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
              export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=12, export_draco_color_quantization=8,
              export_draco_generic_quantization=12,
              export_vertex_color='NAME', export_vertex_color_name='Col', export_all_vertex_colors=False,
              export_materials='EXPORT', export_cameras=False, export_lights=False, export_skins=True, export_animations=True,
              export_animation_mode='ACTIONS', export_force_sampling=True, export_frame_step=1, export_anim_slide_to_zero=True,
              export_def_bones=False, export_reset_pose_bones=True, export_optimize_animation_size=True, export_morph=False,
              export_texcoords=False)
    props = bpy.ops.export_scene.gltf.get_rna_type().properties
    miss = [k for k in kw if k not in props]
    if miss: log('exporter lacks', miss)
    bpy.ops.export_scene.gltf(**{k: v for k, v in kw.items() if k in props})
    log('exported', path, os.path.getsize(path) // 1024, 'KB')

os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
export(OUT)

# ------------------------------------------------------------------ previews and the portrait
def pose_at(name, frame):
    act, _ = acts[name]; ARM.animation_data.action = act; sc.frame_set(int(frame))

def sheet(paths, out, cols):
    """Contact sheet of equally sized PNGs (numpy in Blender's Python)."""
    import numpy as np
    ims = []
    for p in paths:
        im = bpy.data.images.load(p); w, h = im.size; a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4); ims.append(a); bpy.data.images.remove(im)
    h, w = ims[0].shape[:2]; rows = (len(ims) + cols - 1) // cols
    S = np.ones((rows * h, cols * w, 4), dtype=np.float32)
    for i, a in enumerate(ims):
        r, c = divmod(i, cols); S[(rows - 1 - r) * h:(rows - r) * h, c * w:(c + 1) * w] = a
    o = bpy.data.images.new('sheet', cols * w, rows * h, alpha=True); o.pixels[:] = S.ravel(); o.filepath_raw = out; o.file_format = 'PNG'; o.save()

def light_rig():
    sun = preview_scene([o0])
    sun.rotation_euler = (R(50), 0, R(-35)); sun.data.energy = 3.6
    fill = bpy.data.objects.new('fill', bpy.data.lights.new('fill', 'SUN')); fill.data.energy = 1.0
    fill.rotation_euler = (R(70), 0, R(150)); sc.collection.objects.link(fill)
    try: sc.eevee.use_gtao = True; sc.eevee.gtao_distance = 0.2
    except Exception: pass
    return sun

if PREVIEWS or PORTRAIT:
    light_rig()
    o1.hide_render = True
    gnd = bpy.data.objects.get('ground')
    if PREVIEWS:
        os.makedirs(PREVIEWS, exist_ok=True)
        sc.render.resolution_x, sc.render.resolution_y = 900, 1100
        pose_at('idle', 0)
        for nm, eye in (('front', (0.0, 1.15, 3.2)), ('q34', (-2.0, 1.2, 2.5)), ('side', (-3.2, 1.1, 0.0)), ('back', (1.4, 1.2, -2.9)), ('q34l', (2.1, 1.3, 2.4))):
            render_view(os.path.join(PREVIEWS, f'idle_{nm}.png'), eye, (0, 0.95, 0), lens=50)
        sc.render.resolution_x, sc.render.resolution_y = 600, 760; shots = []
        for name, keys in CL.items():
            fr_map = {'idle': (0, 64), 'talk': (5, 15), 'point': (0, 30), 'wave': (0, 15), 'cheer': (0, 12), 'facepalm': (0, 38),
                      'walk': (0, 12), 'think': (18, 54), 'thumbsup': (12, 36), 'worried': (15, 45), 'surprised': (12, 28)}
            for j, fr in enumerate(fr_map[name]):
                pose_at(name, fr); pth = os.path.join(PREVIEWS, f'clip_{name}_{fr}.png'); shots.append(pth)
                render_view(pth, (-1.3, 1.25, 3.0) if j else (0.9, 1.2, 3.1), (0, 0.98 + (0.08 if name == 'cheer' else 0), 0), lens=42)
        sheet(shots, os.path.join(PREVIEWS, 'clips_sheet.png'), 4)
        # face close-up
        pose_at('idle', 0)
        sc.render.resolution_x, sc.render.resolution_y = 900, 900
        render_view(os.path.join(PREVIEWS, 'face_front.png'), (0.0, 1.58, 1.3), (0, 1.56, 0), lens=70)
        render_view(os.path.join(PREVIEWS, 'face_q34.png'), (-0.8, 1.62, 1.05), (0, 1.56, 0), lens=70)
        # LOD1 and the small sizes (game distance)
        o0.hide_render = True; o1.hide_render = False
        render_view(os.path.join(PREVIEWS, 'lod1_q34.png'), (-2.0, 1.2, 2.5), (0, 0.95, 0), lens=50)
        o0.hide_render = False; o1.hide_render = True
        sc.render.resolution_x, sc.render.resolution_y = 1280, 720
        render_view(os.path.join(PREVIEWS, 'far.png'), (-8, 6, 22), (0, 0.9, 0), lens=50)
    if PORTRAIT:
        if gnd: gnd.hide_render = True
        sc.render.film_transparent = True; sc.render.image_settings.color_mode = 'RGBA'
        sc.render.resolution_x, sc.render.resolution_y = 512, 512
        ARM.animation_data.action = None
        apply_pose(ARM, F(stand(head=('rel', Z(-8) @ X(-3)), neck=('rel', Y(3))), face(1.9, 1.0, 0.004)), None)
        bpy.context.view_layer.update()
        render_view(PORTRAIT, (-0.54, 1.62, 1.52), (-0.01, 1.555, 0), lens=80)
        if PREVIEWS:
            import shutil; shutil.copy(PORTRAIT, os.path.join(PREVIEWS, 'portrait.png'))
log('done')

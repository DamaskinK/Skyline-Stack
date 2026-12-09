"""The memorial to the Soviet Army soldiers on Namestie osloboditelov, Kosice (1945; S0006 26), a Draco GLB with three LODs:

    Blender -b --factory-startup -P scripts/blender/osloboditelov.py -- <out_dir> [--stage geom] [--previews <dir>] [--lods]

writes <out_dir>/osloboditelov.glb. Footprint: OpenStreetMap way 48286996 (historic=memorial, "Pamatnik vojakov Sovietskej armady"; data (c) OpenStreetMap
contributors, ODbL): a strip 8.8 x 39.4 m whose long axis runs NNW-SSE, crossed in the middle by a footway (way 48286998). Origin ORIGIN in the city frame of
js/landmarks (x east, z south, metres from the Kosice site 48.72100 N, 21.25755 E), no rotation; y = 0 is the lawn at the origin.
The strip is designed in a local frame (t, s): s along the axis from the NNW end (-19.7) to the SSE end (+19.7), t across it toward the ENE (+4.4).
References (Wikimedia Commons, looked at, not stored; list in the ticket's Comments): "Namestie osloboditelov - pamatnik - panoramio.jpg" (from the lawn on the
WSW side: the stepped travertine terrace, two pylons on the axis, the row of grave stones along the far side behind a flower bed, lantern pedestals),
"Soviet soldiers monument in Kosice 01.jpeg" and "WW II monument - panoramio.jpg" (along the axis from the NNW end: flower bed, then the two pylons one behind
the other), "Soviet soldiers monument in Kosice 2011 01-04.jpg" (a pylon: rough grey base, a die with two black inscription plaques, a cornice, a tapering
travertine shaft with bronze emblems, a frieze with reliefs, a lantern on an acanthus finial; pedestals with hammer and sickle and hexagonal lanterns; a
star-shaped bowl; the grave stones with black plaques and bronze stars), "Kosice (Kassa) war memorial near city centre - panoramio.jpg".
Plaques are blank dark granite (no inscriptions).
"""
import os, sys, math, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
import facadekit as fk
from facadekit import FB, ccw, offset
from lib import cli, log, reset

reset()                                                    # no default cube in the previews
argv = cli(); OUT = argv[0] if argv else '/tmp'
def opt(k, d): return argv[argv.index(k) + 1] if k in argv else d
FULL = opt('--stage', 'full') == 'full'
WORK = os.path.join(tempfile.gettempdir(), 'osloboditelov_tex'); os.makedirs(WORK, exist_ok=True)
PI = math.pi

# ------------------------------------------------------------------ the strip on the OSM outline (city frame)
OSM = [(242.97, 478.66), (235.45, 483.28), (225.98, 467.83), (225.23, 466.62), (224.49, 465.41), (214.84, 449.69), (222.36, 445.07), (231.84, 460.52),
       (232.63, 461.8), (233.42, 463.09)]
ENDS = ((218.60, 447.38), (239.21, 480.97))                 # mid points of the two short sides
ORIGIN = ((ENDS[0][0] + ENDS[1][0]) / 2, (ENDS[0][1] + ENDS[1][1]) / 2)
AX = (ENDS[1][0] - ENDS[0][0], ENDS[1][1] - ENDS[0][1]); HL = math.hypot(*AX) / 2          # half length 19.7
RY = math.atan2(AX[0], AX[1])                              # FB.at: local z (s) -> (sin, cos) = the axis, local x (t) -> (cos, -sin) = ENE
HW = 4.42                                                  # half width
PL = 0.45                                                  # terrace level above the lawn (three steps)
PYL = 4.7                                                  # the two pylons stand on the axis at s = -PYL and +PYL, the cross path between them

fk.define_roles({
    'dark': dict(col=0x6f6d68, col2=0x5d5b57, noise=0.35, rough=0.9, density=0.9),          # rough grey andesite of the pylon bases
    'bronze': dict(col=0x7a5a2c, col2=0x5e4422, noise=0.2, rough=0.45, metal=0.8, density=1.2),
    'plaque': dict(col=0x1d2120, col2=0x272b29, noise=0.3, rough=0.25, density=0.8),       # polished black granite
    'frame': dict(col=0x30343a, rough=0.5, metal=0.6, density=0.8),
    'lamp': dict(col=0xe8e2d2, rough=0.2, emit=(0xffd9a0, 2.2), density=1.0),
    'flowers': dict(col=0xb8162e, col2=0xd2405a, noise=0.25, rough=0.9, density=0.5),
    'silver': dict(col=0xaab3a8, col2=0x9aa596, noise=0.3, rough=0.9, density=0.5),
    'soil': dict(col=0x4a3b2e, rough=1.0, density=0.2),
    'plinth': dict(col=0x8c877c, rough=0.9, density=0.05),
    'trav': dict(col=0xd8cfbb, rough=0.7, tile=dict(pu=4.8, pv=4.8)),
})
fb = FB('osloboditelov')

# ------------------------------------------------------------------ primitives in the local (t, y, s) frame
def ring_faces(A, B, ya, yb, role, nrm_y=0.0):
    """Faces between two closed rings A (at ya) and B (at yb) with the same point count, outward (rings ccw in plan)."""
    n = len(A); s = 0.0
    for i in range(n):
        j = (i + 1) % n; a0, a1, b0, b1 = A[i], A[j], B[i], B[j]
        nx, nz = fk.normal_of(a0, a1); l = math.hypot(a1[0] - a0[0], a1[1] - a0[1])
        uv = lambda ss, y: fb.wall_uv(role, ss, y)
        fb.face([(a0[0], ya, a0[1]), (a1[0], ya, a1[1]), (b1[0], yb, b1[1]), (b0[0], yb, b0[1])], [uv(s, ya), uv(s + l, ya), uv(s + l, yb), uv(s, yb)],
                role, (nx, nrm_y, nz))
        s += l

def chamfer(P, c):
    """Plan polygon (ccw) with every corner cut by c."""
    out = []
    n = len(P)
    for i in range(n):
        a, b, d = P[i - 1], P[i], P[(i + 1) % n]
        la = math.hypot(b[0] - a[0], b[1] - a[1]); ld = math.hypot(d[0] - b[0], d[1] - b[1])
        out.append((b[0] + (a[0] - b[0]) * c / la, b[1] + (a[1] - b[1]) * c / la)); out.append((b[0] + (d[0] - b[0]) * c / ld, b[1] + (d[1] - b[1]) * c / ld))
    return out

def rect(t0, t1, s0, s1): return ccw([(t0, s0), (t1, s0), (t1, s1), (t0, s1)])

def cbox(t0, t1, y0, y1, s0, s1, role, ch=0.03, top=True, bottom=False):
    """Stone block with chamfered vertical edges and a chamfered top edge (catches the light like a dressed block)."""
    P = ccw(chamfer(rect(t0, t1, s0, s1), ch)) if ch else rect(t0, t1, s0, s1)
    fb.walls(P, y0, y1 - ch, role)
    if ch:
        I = offset(P, -ch); ring_faces(P, I, y1 - ch, y1, role, nrm_y=1.0)
        if top: fb.cap(I, y1, role)
    elif top: fb.cap(P, y1, role)
    if bottom: fb.cap(P, y0, role, up=False)

def frustum(tc, sc, w0, w1, y0, y1, role, top=True, d0=None, d1=None):
    """Square frustum centred on (tc, sc): w0 wide at y0, w1 at y1 (d0 / d1: depth along s, default square)."""
    d0 = d0 or w0; d1 = d1 or w1
    A = rect(tc - w0 / 2, tc + w0 / 2, sc - d0 / 2, sc + d0 / 2); B = rect(tc - w1 / 2, tc + w1 / 2, sc - d1 / 2, sc + d1 / 2)
    ring_faces(A, B, y0, y1, role, nrm_y=(w0 - w1) / 2 / max(y1 - y0, 1e-3))
    if top: fb.cap(B, y1, role)

def ngon(tc, sc, r, n, rot=0.0):
    return ccw([(tc + r * math.cos(rot + 2 * PI * k / n), sc + r * math.sin(rot + 2 * PI * k / n)) for k in range(n)])

def plate(pts2, y0, y1, role, nrm_up=True):
    """Polygon slab (plan points) from y0 to y1."""
    P = ccw(pts2); fb.walls(P, y0, y1, role); fb.cap(P, y1, role)

# ------------------------------------------------------------------ bronze emblems (flat reliefs), drawn in a 2D frame on a face
def _sickle():
    out_c, R = (0.0, 0.04), 0.42; in_c, r = (-0.07, 0.10), 0.33
    a0, a1 = math.radians(-118), math.radians(112); n = 14
    outer = [(out_c[0] + R * math.cos(a0 + (a1 - a0) * k / n), out_c[1] + R * math.sin(a0 + (a1 - a0) * k / n)) for k in range(n + 1)]
    inner = [(in_c[0] + r * math.cos(a1 - (a1 - a0) * k / n), in_c[1] + r * math.sin(a1 - (a1 - a0) * k / n)) for k in range(n + 1)]
    return outer + inner[1:-1]
def _bar(p, q, w):
    dx, dy = q[0] - p[0], q[1] - p[1]; l = math.hypot(dx, dy); nx, ny = -dy / l * w / 2, dx / l * w / 2
    return [(p[0] + nx, p[1] + ny), (p[0] - nx, p[1] - ny), (q[0] - nx, q[1] - ny), (q[0] + nx, q[1] + ny)]
SHAPES = {
    'hs': [(_sickle(), 0.0), (_bar((-0.205, -0.30), (-0.36, -0.45), 0.1), 0.0), (_bar((0.32, -0.42), (-0.16, 0.16), 0.085), 0.012),
           (_bar((-0.34, 0.06), (-0.04, 0.32), 0.14), 0.012)],
    'star': [([(0.5 * math.cos(PI / 2 + k * PI / 5) * (1 if k % 2 == 0 else 0.42), 0.5 * math.sin(PI / 2 + k * PI / 5) * (1 if k % 2 == 0 else 0.42))
               for k in range(10)], 0.0), ([(0.17 * math.cos(2 * PI * k / 10), 0.17 * math.sin(2 * PI * k / 10)) for k in range(10)], 0.015)],
    'leaf': [([(0.0, -0.5), (0.18, 0.0), (0.0, 0.5), (-0.18, 0.0)], 0.0)],
}
def emblem(kind, c, right, up, n, size, depth=0.03, role='bronze', rot=0.0):
    """Flat relief: SHAPES[kind] (2D, about unit height) centred on local point c, on a face with outward normal n; `right`/`up` span the face."""
    cr, sr = math.cos(rot), math.sin(rot)
    for poly, dz in SHAPES[kind]:
        P2 = [(x * cr - y * sr, x * sr + y * cr) for x, y in poly]
        if sum(P2[i][0] * P2[(i + 1) % len(P2)][1] - P2[(i + 1) % len(P2)][0] * P2[i][1] for i in range(len(P2))) < 0: P2 = P2[::-1]
        d = depth + dz
        def M(x, y, z): return tuple(c[i] + right[i] * x * size + up[i] * y * size + n[i] * z for i in range(3))
        fb.face([M(x, y, d) for x, y in P2], [(0, 0)] * len(P2), role, n)
        for i in range(len(P2)):
            (x0, y0), (x1, y1) = P2[i], P2[(i + 1) % len(P2)]
            ex, ey = y1 - y0, -(x1 - x0); el = math.hypot(ex, ey) or 1
            N = tuple(right[k] * ex / el + up[k] * ey / el for k in range(3))
            fb.face([M(x0, y0, 0.0), M(x1, y1, 0.0), M(x1, y1, d), M(x0, y0, d)], [(0, 0)] * 4, role, N)

def faces_of(tc, sc, half):
    """The four vertical faces of a square block centred on (tc, sc): (centre offset, right, normal) in (t, y, s)."""
    return [((tc + half, sc), (0, 0, -1), (1, 0, 0)), ((tc - half, sc), (0, 0, 1), (-1, 0, 0)),
            ((tc, sc + half), (1, 0, 0), (0, 0, 1)), ((tc, sc - half), (-1, 0, 0), (0, 0, -1))]

def plaque(c2, y, w, h, right, n, role='plaque'):
    """Dark granite plaque w x h, 0.035 proud of a face, its lower edge at y."""
    t, s = c2; d = 0.035
    p0 = (t - right[0] * w / 2, s - right[2] * w / 2); p1 = (t + right[0] * w / 2, s + right[2] * w / 2)
    o0 = (p0[0] + n[0] * d, p0[1] + n[2] * d); o1 = (p1[0] + n[0] * d, p1[1] + n[2] * d)
    fb.wall(o0, o1, y, y + h, role, nrm=(n[0], n[2]))
    fb.wall(p0, o0, y, y + h, role, nrm=(-right[0], -right[2])); fb.wall(o1, p1, y, y + h, role, nrm=(right[0], right[2]))
    fb.face([(p0[0], y + h, p0[1]), (p1[0], y + h, p1[1]), (o1[0], y + h, o1[1]), (o0[0], y + h, o0[1])], [(0, 0)] * 4, role, (0, 1, 0))

# ------------------------------------------------------------------ lanterns
def hex_lantern(tc, sc, y):
    """Hexagonal glass lantern with a crown of points on a short post (the pedestal lanterns)."""
    with fb.detail(2):
        plate(ngon(tc, sc, 0.2, 6), y, y + 0.05, 'frame')
        fb.cyl(tc, sc, 0.045, y + 0.05, y + 0.32, 'frame', 6, top=False)
        plate(ngon(tc, sc, 0.24, 6), y + 0.32, y + 0.37, 'frame')
        G = ngon(tc, sc, 0.21, 6); fb.walls(G, y + 0.37, y + 0.92, 'lamp')
        plate(ngon(tc, sc, 0.25, 6), y + 0.92, y + 0.97, 'frame')
        with fb.detail(1):
            for k in range(6):                                               # corner posts and the crown points
                a = 2 * PI * k / 6; px, pz = tc + 0.215 * math.cos(a), sc + 0.215 * math.sin(a)
                fb.box(px - 0.02, px + 0.02, y + 0.37, y + 0.92, pz - 0.02, pz + 0.02, 'frame')
                a2 = a + PI / 6; qx, qz = tc + 0.22 * math.cos(a2), sc + 0.22 * math.sin(a2); tx, tz = -math.sin(a2), math.cos(a2)
                fb.face([(qx - tx * 0.1, y + 0.97, qz - tz * 0.1), (qx + tx * 0.1, y + 0.97, qz + tz * 0.1), (qx, y + 1.1, qz)], [(0, 0)] * 3, 'frame',
                        (math.cos(a2), 0, math.sin(a2)))

def top_lantern(tc, sc, y):
    """The pylon lantern: an inverted square pyramid of glass in a dark frame on an acanthus finial."""
    frustum(tc, sc, 0.62, 0.34, y, y + 0.38, 'bronze')                    # acanthus cup (bronze)
    with fb.detail(1):
        for k in range(4):                                                   # four leaves curling out at the corners
            a = PI / 4 + k * PI / 2; cx, cz = math.cos(a), math.sin(a)
            fb.face([(tc + cx * 0.22, y + 0.05, sc + cz * 0.22), (tc + cx * 0.45, y + 0.42, sc + cz * 0.45), (tc + cx * 0.2, y + 0.3, sc + cz * 0.2)],
                    [(0, 0)] * 3, 'bronze', (cx, 0.3, cz))
            fb.face([(tc + cx * 0.22, y + 0.05, sc + cz * 0.22), (tc + cx * 0.2, y + 0.3, sc + cz * 0.2), (tc + cx * 0.45, y + 0.42, sc + cz * 0.45)],
                    [(0, 0)] * 3, 'bronze', (-cx, -0.3, -cz))
    fb.cyl(tc, sc, 0.09, y + 0.38, y + 0.62, 'frame', 8, top=False)
    y2 = y + 0.62
    frustum(tc, sc, 0.24, 0.62, y2, y2 + 0.62, 'lamp', top=False)
    with fb.detail(1):
        for k in range(4):                                                   # frame edges along the four slanted corners
            a = PI / 4 + k * PI / 2; cx, cz = math.cos(a) * math.sqrt(2), math.sin(a) * math.sqrt(2)
            fb.beam((tc + cx * 0.125, y2, sc + cz * 0.125), (tc + cx * 0.315, y2 + 0.62, sc + cz * 0.315), 0.04, 0.04, 'frame')
    cbox(-0.34 + tc, 0.34 + tc, y2 + 0.62, y2 + 0.68, sc - 0.34, sc + 0.34, 'frame', ch=0.0)
    frustum(tc, sc, 0.6, 0.08, y2 + 0.68, y2 + 0.86, 'frame')

# ------------------------------------------------------------------ the pylon (about 10.4 m to the lantern top)
def pylon(sc):
    y = PL
    cbox(-1.55, 1.55, y, y + 0.18, sc - 1.55, sc + 1.55, 'trav', ch=0.02); y += 0.18
    cbox(-1.18, 1.18, y, y + 0.85, sc - 1.18, sc + 1.18, 'dark', ch=0.07); y += 0.85            # rough grey base
    cbox(-1.06, 1.06, y, y + 0.42, sc - 1.06, sc + 1.06, 'trav'); y += 0.42
    frustum(0, sc, 1.06 * 2, 1.9, y, y + 0.1, 'trav', top=False); y += 0.1
    y_die = y
    cbox(-0.95, 0.95, y, y + 1.55, sc - 0.95, sc + 1.55 * 0 + 0.95, 'trav', ch=0.02); y += 1.55
    with fb.detail(2):
        for (c2, right, n) in faces_of(0, sc, 0.95):
            plaque(c2, y_die + 0.3, 1.2, 0.95, right, n)
    # cornice with a cove below it, then a sloped wash up to the shaft
    frustum(0, sc, 1.9, 2.36, y, y + 0.14, 'trav', top=False); y += 0.14
    cbox(-1.18, 1.18, y, y + 0.16, sc - 1.18, sc + 1.18, 'trav', ch=0.02, top=False); y += 0.16
    frustum(0, sc, 2.32, 1.5, y - 0.02, y + 0.22, 'trav', top=False); y += 0.22
    # shaft (tapering), courses come from the travertine texture
    H = 4.4; w0, w1 = 1.46, 1.3
    frustum(0, sc, w0, w1, y, y + H, 'trav', top=False)
    with fb.detail(2):
        ye = y + H * 0.6; k = (w0 - w1) / 2 / H; half = w0 / 2 - k * (ye - y)
        for i, (c2, right, n) in enumerate(faces_of(0, sc, half)):
            kind = 'hs' if i in (0, 3) else 'star'
            emblem(kind, (c2[0], ye, c2[1]), right, (0, 1, 0), n, 0.5 if kind == 'hs' else 0.46)
    y += H
    # frieze with reliefs, top cornice
    cbox(-0.68, 0.68, y, y + 0.62, sc - 0.68, sc + 0.68, 'trav', ch=0.02, top=False)
    with fb.detail(1):
        for (c2, right, n) in faces_of(0, sc, 0.68):
            emblem('hs', (c2[0], y + 0.31, c2[1]), right, (0, 1, 0), n, 0.36)
            for side in (-1, 1):
                for j in range(4):
                    a = math.radians(-60 + 32 * j); r = 0.33
                    cx = side * (0.06 + r * math.cos(a) * 0.55 + 0.17); cy = 0.31 + r * math.sin(a) * 0.75
                    emblem('leaf', (c2[0] + right[0] * cx, y + cy, c2[1] + right[2] * cx), right, (0, 1, 0), n, 0.16, depth=0.025, rot=side * (0.6 - 0.35 * j))
    y += 0.62
    frustum(0, sc, 1.36, 1.78, y, y + 0.1, 'trav', top=False); y += 0.1
    cbox(-0.9, 0.9, y, y + 0.2, sc - 0.9, sc + 0.9, 'trav', ch=0.03); y += 0.2
    top_lantern(0, sc, y)
    return y + 0.38 + 0.62 + 0.86

# ------------------------------------------------------------------ pedestals, bowls, grave stones, flower beds
def pedestal(tc, sc, lantern=True, faces=(0, 1, 2, 3)):
    """Travertine pedestal with hammer and sickle reliefs (and a hexagonal lantern on top) on a two-step base."""
    cbox(tc - 0.78, tc + 0.78, PL, PL + 0.38, sc - 0.78, sc + 0.78, 'trav', ch=0.02)
    cbox(tc - 0.62, tc + 0.62, PL + 0.38, PL + 0.48, sc - 0.62, sc + 0.62, 'trav', ch=0.015)
    y0 = PL + 0.48; y1 = y0 + 1.22
    cbox(tc - 0.55, tc + 0.55, y0, y1, sc - 0.55, sc + 0.55, 'trav', ch=0.03)
    cbox(tc - 0.6, tc + 0.6, y1, y1 + 0.1, sc - 0.6, sc + 0.6, 'trav', ch=0.02)
    with fb.detail(2):
        for i, (c2, right, n) in enumerate(faces_of(tc, sc, 0.55)):
            if i in faces: emblem('hs', (c2[0], y0 + 0.62, c2[1]), right, (0, 1, 0), n, 0.6)
    if lantern: hex_lantern(tc, sc, y1 + 0.1)

def bowl(tc, sc):
    """Eternal-flame bowl: a star-shaped bronze dish on a dark slab on a travertine block."""
    cbox(tc - 0.62, tc + 0.62, PL, PL + 0.78, sc - 0.55, sc + 0.55, 'trav', ch=0.03)
    cbox(tc - 0.6, tc + 0.6, PL + 0.78, PL + 0.86, sc - 0.6, sc + 0.6, 'plaque', ch=0.0)
    y = PL + 0.86
    with fb.detail(2):
        S = ccw([(tc + 0.52 * math.cos(PI / 2 + k * PI / 5) * (1 if k % 2 == 0 else 0.62), sc + 0.52 * math.sin(PI / 2 + k * PI / 5) * (1 if k % 2 == 0 else 0.62))
                 for k in range(10)])
        fb.walls(S, y + 0.04, y + 0.14, 'bronze'); fb.cap(S, y + 0.14, 'bronze'); fb.cap(S, y + 0.04, 'bronze', up=False)
        fb.cyl(tc, sc, 0.14, y, y + 0.04, 'bronze', 8, top=False)
        fb.cap(ngon(tc, sc, 0.2, 10), y + 0.145, 'frame')

def grave_row(s0, s1, n_big):
    """Grave stones along the ENE side between s0 and s1: big blocks with a black plaque and a bronze star, narrow recessed blocks between, a ledge in front."""
    T0, T1 = 3.55, 4.32                                     # front and back of the big blocks (t)
    cbox(3.05, T0 + 0.02, PL, PL + 0.32, s0, s1, 'trav', ch=0.02)             # base ledge in front of the row
    L = s1 - s0; bw, nw = 1.22, 0.0
    nw = (L - n_big * bw) / (n_big - 1)
    s = s0
    for k in range(n_big):
        cbox(T0, T1, PL, PL + 1.18, s, s + bw, 'trav', ch=0.025)
        with fb.detail(2):
            plaque((T0, s + bw / 2), PL + 0.42, 0.78, 0.62, (0, 0, -1), (-1, 0, 0))
        with fb.detail(1):
            emblem('star', (T0 + 0.12, PL + 1.18 + 0.1, s + bw / 2), (0, 0, -1), (0, 1, 0), (-1, 0, 0), 0.26, depth=0.05)
        s += bw
        if k < n_big - 1:
            cbox(T0 + 0.16, T1 - 0.02, PL, PL + 0.92, s, s + nw, 'trav', ch=0.02)
            with fb.detail(2): cbox(T0 - 0.12, T0 + 0.16, PL + 0.4, PL + 0.47, s + 0.05, s + nw - 0.05, 'plaque', ch=0.0)      # candle ledge
            s += nw

def flower_bed(s0, s1, hw=1.32):
    """Flower bed with a travertine kerb: a silver border round red flowers, slightly mounded."""
    O = rect(-hw, hw, s0, s1); I = offset(O, -0.24)
    fb.walls(O, PL, PL + 0.3, 'trav'); fb.walls(I[::-1], PL + 0.14, PL + 0.3, 'trav')
    fb.band(I, O, PL + 0.3, PL + 0.3001, 'trav', front=False, bottom=False)
    B = offset(I, -0.38)
    fb.band(B, I, PL + 0.2, PL + 0.2001, 'silver', front=False, bottom=False)
    fb.walls(B, PL + 0.2, PL + 0.3, 'silver')
    # mounded centre: a low ridge along s
    t0, t1 = B[0][0], B[2][0]; m0, m1 = min(p[1] for p in B), max(p[1] for p in B); tm = (t0 + t1) / 2
    fb.face([(t0, PL + 0.3, m0), (t1, PL + 0.3, m0), (tm, PL + 0.4, m0 + 0.3)], [(0, 0)] * 3, 'flowers', (0, 0.5, -1))
    fb.face([(t1, PL + 0.3, m1), (t0, PL + 0.3, m1), (tm, PL + 0.4, m1 - 0.3)], [(0, 0)] * 3, 'flowers', (0, 0.5, 1))
    for (a, b, sgn) in (((t0, m0), (t0, m1), -1), ((t1, m1), (t1, m0), 1)):
        fb.face([(a[0], PL + 0.3, a[1]), (b[0], PL + 0.3, b[1]), (tm, PL + 0.4, b[1] - 0.3 * (1 if b[1] > a[1] else -1)), (tm, PL + 0.4, a[1] + 0.3 * (1 if b[1] > a[1] else -1))],
                [(p[0] * 0.5, p[1] * 0.5) for p in ((a[0], a[1]), (b[0], b[1]), (tm, b[1]), (tm, a[1]))], 'flowers', (sgn, 1, 0))

# ------------------------------------------------------------------ the memorial
RISE, TREAD = PL / 3, 0.5
def build():
    with fb.at(0, 0, 0, RY):
        TA, TB = -HW + 2 * TREAD, HW                         # terrace edges in t (steps on the WSW side, a plain wall on the ENE side)
        SA, SB = -HL + 2 * TREAD, HL - 2 * TREAD             # terrace ends in s (steps at both ends)
        CP = PYL - 1.6                                       # half width of the cross path between the pylons
        fb.cap(rect(TA, TB, SA, SB), PL, 'trav')
        # three risers round the WSW side and both ends (U-shaped treads, the lowest riser stands on the lawn)
        for k in range(3):
            d0, d1 = TREAD * k, TREAD * (k + 1); y = PL - RISE * (k + 1)
            I = [(TB, SA - d0), (TA - d0, SA - d0), (TA - d0, SB + d0), (TB, SB + d0)]
            ylo = y if k < 2 else -1.2
            for i in range(3): fb.wall(I[i], I[i + 1], ylo, y + RISE, 'trav' if k < 2 else 'trav', nrm=((0, -1), (-1, 0), (0, 1))[i])
            if k < 2:
                fb.cap(ccw([(TB, SA - d1), (TA - d1, SA - d1), (TA - d1, SB + d1), (TB, SB + d1), (TB, SB + d0), (TA - d0, SB + d0), (TA - d0, SA - d0), (TB, SA - d0)]), y, 'trav')
                fb.wall((TB, SA - d0), (TB, SA - d1), -1.2, y, 'trav', nrm=(1, 0)); fb.wall((TB, SB + d1), (TB, SB + d0), -1.2, y, 'trav', nrm=(1, 0))
        # ENE side: a plain wall under the grave rows; the cross path leaves the strip over three risers just outside it
        fb.wall((TB, SA), (TB, -CP), -1.2, PL, 'trav', nrm=(1, 0)); fb.wall((TB, CP), (TB, SB), -1.2, PL, 'trav', nrm=(1, 0))
        for k in range(3):
            d0, d1 = TREAD * k, TREAD * (k + 1); y = PL - RISE * (k + 1)
            fb.wall((TB + d0, -CP), (TB + d0, CP), y if k < 2 else -1.2, y + RISE, 'trav', nrm=(1, 0))
            if k < 2:
                fb.cap(rect(TB + d0, TB + d1, -CP, CP), y, 'trav')
                fb.wall((TB + d1, CP), (TB + d0, CP), -1.2, y, 'trav', nrm=(0, 1)); fb.wall((TB + d0, -CP), (TB + d1, -CP), -1.2, y, 'trav', nrm=(0, -1))
        # the two pylons on the axis, the cross path between them
        top = 0.0
        for sc in (-PYL, PYL): top = pylon(sc)
        log('pylon top', round(top, 2))
        # in each half: a flower bed on the axis, the grave row along the ENE side, a corner pedestal with a lantern at the end,
        # a lantern pedestal and a flame bowl by the pylon
        for sgn in (-1, 1):
            a, b = sorted((sgn * 7.4, sgn * 17.4)); flower_bed(a, b)
            g0, g1 = sorted((sgn * 6.9, sgn * (SB - 0.45))); grave_row(g0, g1, 7)
            pedestal(-2.45, sgn * (SB - 0.95))
            pedestal(-2.45, sgn * (PYL + 2.45))
            bowl(-2.4, sgn * (PYL - 1.85))

build()

tiles = {}
if FULL:
    tiles['trav'] = dict(paths=fk.panel_texture(WORK, 'trav', 1024, 4.8, 1.2, 0.6, 0xd3c9b3, 0xc8bca3, joint=0xa99c83, joint_m=0.006, seed=26, pores=0.8,
                                                 veins=0.05, rough=0.72, var=0.03), ao=True, density=0.5)

O = ORIGIN
def L(x, y, z): return (x - O[0], y, z - O[1])                 # city frame -> GLB frame
AXU = (AX[0] / (2 * HL), AX[1] / (2 * HL))
def ax(s, t, y): return (O[0] + AXU[0] * s + AXU[1] * t, y, O[1] + AXU[1] * s - AXU[0] * t)
VIEWS = {
    'wsw': (L(*ax(2.0, -26.0, 1.7)), L(*ax(-1.0, 2.0, 2.8)), 26),          # like the panoramio photo from the lawn
    'axis': (L(*ax(-27.0, -1.6, 1.7)), L(*ax(4.0, 0.0, 3.2)), 30),         # along the axis from the NNW end
    'pylon': (L(*ax(-8.6, -6.4, 1.6)), L(*ax(-4.7, 0.0, 4.6)), 24),        # close to a pylon from the WSW
    'aerial': (L(*ax(-34.0, -30.0, 32.0)), L(*ax(0.0, 0.0, 0.0)), 34),
    'game': (L(310.0, 24.0, 600.0), L(*ax(0.0, 0.0, 3.0)), 60),          # from the expected Juzna plot start camera, ~160 m SSE
}
objs = fk.assemble('osloboditelov', fb, os.path.join(OUT, 'osloboditelov.glb'), argv, size=1024, tiles=tiles, views=VIEWS)

# ------------------------------------------------------------------ hull for js/core/landmark-sites.ts (city frame, convex hull of LOD0 in plan)
def hull(o):
    pts = sorted({(round(v.co.x + O[0], 1), round(-v.co.y + O[1], 1)) for v in o.data.vertices})
    def cross(o_, a, b): return (a[0] - o_[0]) * (b[1] - o_[1]) - (a[1] - o_[1]) * (b[0] - o_[0])
    lo, hi = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0: lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(hi) >= 2 and cross(hi[-2], hi[-1], p) <= 0: hi.pop()
        hi.append(p)
    return lo[:-1] + hi[:-1]
H = hull(objs[0])
log('ORIGIN', [round(v, 2) for v in O], 'hull', ', '.join(f'{x}, {z}' for x, z in H))

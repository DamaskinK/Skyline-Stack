"""Tower crane of the building site (S0011 03): a top-slewing crane with a lattice mast, tower head, jib and counter-jib, cab, trolley and hook block.
Original design, no maker's name or brand. A Draco GLB with three LODs of every piece on one baked atlas plus one emissive beacon material:

    Blender -b --factory-startup -P scripts/blender/crane.py -- <out_dir> [--stage geom] [--previews <dir>] [--floor 10]

writes <out_dir>/crane.glb (nodes `<piece>_LOD0..2`) and, with --previews, EEVEE shots of the re-imported GLB laid out as the game lays it out
(day and night, the three gameplay cameras, close-ups, far view, LOD comparison sheet and Christmas mode).

Pieces (each node in its own origin, game frame: x east, y up, z south, metres; the jib points along local +x):
  crane_mast     one 3.0 m mast section, origin at the centre of its foot; the game stacks copies down from MAST_TOP (instanced, not rotated)
  crane_collar   the fixed part on the mast head (adapter, turntable seat, platform with railings); origin on the mast axis at jib level
                 (game y = jibY), not rotated
  crane_top      the slewing part: slewing ring, pedestal, cab, tower head, jib, counter-jib, winch, counterweights, pendants, floodlights,
                 beacon posts; origin on the mast axis at jib level, the underside of the jib's bottom chords (the trolley rails) at y = 0
  crane_beacons  three red aviation warning light domes (tower head, jib tip, counter-jib end) on their own untextured material `crane_beacon`
                 so the game can pulse/glow them independently at night; same origin and rotation as crane_top
  crane_trolley  underslung 4-wheel bogie carriage, origin on the jib axis at rail level (y = 0); the hoist rope leaves its two sheaves at
                 (+-0.3, -0.75, 0)
  crane_hook     hook block, origin where the game puts its hook (hx, hy, hz): ropes enter at (+-0.2, +0.4, 0), the slings hang from the
                 throat of the hook at (0, -0.7, 0) (matches js/entities.ts)
  crane_base     concrete foundation and anchors, origin on the mast axis at ground level (inside the 3.2 m square the site keeps clear)
  crane_xmas     Christmas: a small fir with a star on the tower head and warm bulbs along the pendants and the jib's top chord; same origin and
                 rotation as crane_top (a separate node, shown only in Christmas mode)

References (looked at, not stored; URLs in the ticket's Comments): Wikimedia Commons photos of top-slewing tower cranes in Slovakia, Hungary,
Ukraine and Belgium: yellow lattice mast with a ladder inside and zigzag bracing, slewing unit with a railed platform, cab hung beside the
pedestal under the jib heel with a forward-leaning front window, triangular jib, tower head with pendants to jib and counter-jib, concrete
counterweight slabs hanging at the counter-jib end, winch on the counter-jib walkway, underslung trolley with two sheaves, hook block with
hazard stripes.
"""
import os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
from mathutils import Vector
import facadekit as fk
from facadekit import FB, ccw, clip
from lib import cli, log, reset, render_view, srgb, tri_count, export_glb

reset()
argv = cli(); OUT = argv[0] if argv else '/tmp'
def opt(k, d): return argv[argv.index(k) + 1] if k in argv else d
FULL = opt('--stage', 'full') == 'full'
PI = math.pi

# ------------------------------------------------------------------ dimensions (metres)
SEC = 3.0                     # mast section height
MW = 1.6                      # mast width over the chords
MC = 0.72                     # chord centre from the mast axis
MAST_TOP = -4.4               # top of the highest mast section, below jib level
JIB_X0, JIB_X1 = 0.62, 32.0   # jib heel and tip along local x
JZ = 0.65                     # bottom chords at z = +-JZ
JH = 1.55                     # top chord centre height
PANEL = 1.6
CJ_X1 = -11.0                 # end of the counter-jib
APEX = 7.1                    # pendant pin on the tower head

# Emission colours stay <= 1.0 linear so the 8-bit sRGB atlas keeps rich golden-amber warmth without clipping to pale white.
fk.define_roles({
    'paint':     dict(col=0xf1b51c, col2=0xdba014, noise=1.2, rough=0.48, metal=0.22, density=0.75),
    'paintd':    dict(col=0xc98f12, col2=0xb57f0f, noise=0.8, rough=0.58, metal=0.22, density=0.50),   # inner faces, gussets, under the deck
    'steel':     dict(col=0x3f444a, col2=0x33373c, noise=0.5, rough=0.42, metal=0.72, density=0.55),
    'white':     dict(col=0xe9e8e2, col2=0xdcdbd4, noise=0.9, rough=0.40, metal=0.08, density=0.85),
    'machine':   dict(col=0x58636d, col2=0x4d5760, noise=0.7, rough=0.48, metal=0.45, density=0.55),
    'glass':     dict(col=0x263846, rough=0.08, metal=0.32, emit=(0xffb44c, 0.95), density=0.65),      # main cab windows: warm amber at night
    'glass_low': dict(col=0x1e2e3b, rough=0.08, metal=0.32, emit=(0xe29234, 0.72), density=0.45),      # chin / rear windows: deeper warm falloff
    'concrete':  dict(col=0xb5b0a6, col2=0x9e9a90, noise=0.7, rough=0.92, density=0.60),               # warm concrete matching sitekit.py
    'grate':     dict(col=0x5c6064, col2=0x4c5054, noise=0.3, rough=0.80, metal=0.42, density=0.40),
    'black':     dict(col=0x1b1c1e, rough=0.58, metal=0.18, density=0.65),
    'red':       dict(col=0xd81818, rough=0.22, metal=0.10, emit=(0xff1e12, 1.00), density=0.05),      # replaced by untextured crane_beacon mat
    'flood':     dict(col=0xf4f1e6, rough=0.25, emit=(0xffe8c0, 1.00), density=0.60),                  # work floodlights under the jib
    'fir':       dict(col=0x2c5a34, col2=0x214628, noise=0.4, rough=0.85, density=0.55),
    'bulb':      dict(col=0xffe09a, rough=0.28, emit=(0xffbe50, 1.00), density=0.40),
    'star':      dict(col=0xebb838, rough=0.28, metal=0.50, emit=(0xffce48, 1.00), density=0.60),
})
fb = FB('crane')

# ------------------------------------------------------------------ closed primitives (every shell closed: the game sees the crane from below)
def blk(x0, x1, y0, y1, z0, z1, role): fb.box(min(x0, x1), max(x0, x1), min(y0, y1), max(y0, y1), min(z0, z1), max(z0, z1), role, bottom=True)
def bar(p0, p1, w, d=None, role='paint', up=(0, 1, 0)): fb.beam(p0, p1, w, d if d is not None else w, role, up)
def tube(p0, p1, r, role, n=12):
    """Closed cylinder between two points (any axis)."""
    a, b = Vector(p0), Vector(p1); t = (b - a).normalized(); u = Vector((0, 1, 0)) if abs(t.y) < 0.9 else Vector((1, 0, 0))
    s = t.cross(u).normalized(); u = s.cross(t).normalized(); L = (b - a).length
    ring = [(s * math.cos(2 * PI * k / n) + u * math.sin(2 * PI * k / n)) for k in range(n)]
    A = [a + d * r for d in ring]; B = [b + d * r for d in ring]
    for k in range(n):
        j = (k + 1) % n; nn = (ring[k] + ring[j]) / 2
        fb.face([tuple(A[k]), tuple(A[j]), tuple(B[j]), tuple(B[k])], [(k * 0.1, 0), (j * 0.1, 0), (j * 0.1, L), (k * 0.1, L)], role, tuple(nn))
    fb.face([tuple(v) for v in B], [(d.dot(s) * r, d.dot(u) * r) for d in ring], role, tuple(t))
    fb.face([tuple(v) for v in A], [(d.dot(s) * r, d.dot(u) * r) for d in ring], role, tuple(-t))
def xprism(P, z0, z1, role, cap_role=None):
    """Profile P [(x, y)] (convex, any winding) extruded along z from z0 to z1, closed."""
    c = (sum(p[0] for p in P) / len(P), sum(p[1] for p in P) / len(P)); n = len(P)
    for i in range(n):
        a, b = P[i], P[(i + 1) % n]; m = ((a[0] + b[0]) / 2 - c[0], (a[1] + b[1]) / 2 - c[1])
        L = math.hypot(b[0] - a[0], b[1] - a[1])
        fb.face([(a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1)], [(0, z0), (L, z0), (L, z1), (0, z1)], role, (m[0], m[1], 0))
    for z, nz in ((z0, -1), (z1, 1)): fb.face([(x, y, z) for x, y in P], [(x, y) for x, y in P], cap_role or role, (0, 0, nz))
def frustum(y0, y1, h0x, h0z, h1x, h1z, role, cx=0.0, cz=0.0):
    """Closed box with a rectangular foot (half sizes h0) and head (half sizes h1)."""
    B = [(cx - h0x, y0, cz - h0z), (cx + h0x, y0, cz - h0z), (cx + h0x, y0, cz + h0z), (cx - h0x, y0, cz + h0z)]
    T = [(cx - h1x, y1, cz - h1z), (cx + h1x, y1, cz - h1z), (cx + h1x, y1, cz + h1z), (cx - h1x, y1, cz + h1z)]
    for i in range(4):
        j = (i + 1) % 4; m = ((B[i][0] + B[j][0]) / 2 - cx, 0, (B[i][2] + B[j][2]) / 2 - cz)
        fb.face([B[i], B[j], T[j], T[i]], [(0, 0), (1, 0), (1, 1), (0, 1)], role, m)
    fb.face(T, [(p[0], p[2]) for p in T], role, (0, 1, 0)); fb.face(B, [(p[0], p[2]) for p in B], role, (0, -1, 0))
def octa(x, y, z, r, role):
    P = [(x + r, y, z), (x, y, z + r), (x - r, y, z), (x, y, z - r)]
    for i in range(4):
        a, b = P[i], P[(i + 1) % 4]
        for tip, ny in (((x, y + r, z), 1), ((x, y - r, z), -1)):
            fb.face([a, b, tip], [(0, 0), (r, 0), (0, r)], role, ((a[0] + b[0]) / 2 - x, ny * r * 0.5, (a[2] + b[2]) / 2 - z))
def dome_lamp(x, y0, z, r, h, role='red', n=10):
    """Closed Fresnel-style aviation warning beacon dome: cylinder body + tapered dome cap."""
    hb = h * 0.68
    tube((x, y0, z), (x, y0 + hb, z), r, role, n)
    # closed tapered crown cap
    a = [(x + r * math.cos(2 * PI * k / n), y0 + hb, z + r * math.sin(2 * PI * k / n)) for k in range(n)]
    b = [(x + r * 0.52 * math.cos(2 * PI * k / n), y0 + h, z + r * 0.52 * math.sin(2 * PI * k / n)) for k in range(n)]
    for k in range(n):
        j = (k + 1) % n
        mx = (a[k][0] + a[j][0]) / 2 - x; mz = (a[k][2] + a[j][2]) / 2 - z
        fb.face([a[k], a[j], b[j], b[k]], [(0, 0), (0.1, 0), (0.1, 0.1), (0, 0.1)], role, (mx, 0.4 * r, mz))
    fb.face(b, [(0, 0)] * n, role, (0, 1, 0))
    fb.face(a, [(0, 0)] * n, role, (0, -1, 0))
def railing(pts, y0, h=1.05, post=1.4, role='paint'):
    """Hand rail along a polyline (x, z) at deck level y0: posts, a top and a knee rail (LOD0 only)."""
    with fb.detail(1):
        for i in range(len(pts) - 1):
            a, b = pts[i], pts[i + 1]; L = math.hypot(b[0] - a[0], b[1] - a[1]); n = max(1, round(L / post))
            for k in range(n + (1 if i == len(pts) - 2 else 0)):
                t = k / n; x, z = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
                bar((x, y0, z), (x, y0 + h, z), 0.045, role=role)
            for yy in (h - 0.02, h * 0.5):
                bar((a[0], y0 + yy, a[1]), (b[0], y0 + yy, b[1]), 0.05, 0.04, role)

# ------------------------------------------------------------------ mast section (piece 1)
def mast_section():
    c = MC; w = 0.15
    for sx in (-1, 1):
        for sz in (-1, 1): blk(sx * c - w / 2, sx * c + w / 2, 0.0, SEC, sz * c - w / 2, sz * c + w / 2, 'paint')
    with fb.detail(1):                                                      # bolted splice flanges at section joints
        for sx in (-1, 1):
            for sz in (-1, 1):
                blk(sx * c - 0.125, sx * c + 0.125, 0.0, 0.06, sz * c - 0.125, sz * c + 0.125, 'paintd')
    # each face: foot strut + full-bay N-truss diagonal (all LODs), plus counter-diagonal in LOD0 (distinct thicknesses avoid coplanar joints)
    faces = [((-c, -c), (c, -c)), ((c, -c), (c, c)), ((c, c), (-c, c)), ((-c, c), (-c, -c))]
    for fi, (a, b) in enumerate(faces):
        bar((a[0], 0.12, a[1]), (b[0], 0.12, b[1]), 0.080, role='paint')
        p, q = (a, b) if fi % 2 == 0 else (b, a)
        bar((p[0], 0.14, p[1]), (q[0], SEC - 0.1, q[1]), 0.072, role='paint')
        with fb.detail(1):
            bar((q[0], 0.14, q[1]), (p[0], SEC - 0.1, p[1]), 0.060, role='paint')
    with fb.detail(1):                                                      # ladder inside, against the north face
        lz = -c + 0.22
        for x in (-0.22, 0.22): bar((x, 0.0, lz), (x, SEC, lz), 0.045, 0.03, 'paintd')
        for k in range(8): y = 0.18 + 0.375 * k; bar((-0.22, y, lz), (0.22, y, lz), 0.03, role='paintd')

# ------------------------------------------------------------------ fixed collar on the mast head (piece 2)
def collar():
    y0 = MAST_TOP
    with fb.detail(2):
        blk(-0.86, 0.86, y0 - 0.02, y0 + 0.07, -0.86, 0.86, 'steel')                               # bolted adapter collar flange
    frustum(y0 + 0.07, y0 + 0.78, MW / 2 + 0.02, MW / 2 + 0.02, 0.96, 0.96, 'paint')               # tapered adapter
    blk(-1.02, 1.02, y0 + 0.78, y0 + 1.25, -1.02, 1.02, 'paint')                                   # turntable seat
    with fb.detail(2):
        for sx in (-1, 1):
            for sz in (-1, 1): bar((sx * 0.82, y0 + 0.05, sz * 0.82), (sx * 1.48, y0 + 0.90, sz * 1.48), 0.09, role='paintd')   # platform brackets
    blk(-1.55, 1.55, y0 + 0.88, y0 + 0.94, -1.55, 1.55, 'grate')                                   # service platform
    yr = y0 + 0.94; e = 1.50
    railing([(-e, -0.5), (-e, -e), (e, -e), (e, e), (-e, e), (-e, 0.5)], yr)                       # gap on the west side for ladder access

# ------------------------------------------------------------------ slewing part (piece 0)
def slewing():
    y0 = MAST_TOP + 1.25
    tube((0, y0, 0), (0, y0 + 0.24, 0), 0.98, 'steel', 20)                                         # slewing ring gear
    with fb.detail(2):
        tube((0, y0 + 0.06, 0), (0, y0 + 0.18, 0), 1.03, 'black', 20)                              # gear ring band
    frustum(y0 + 0.24, -0.50, 0.86, 0.86, 1.06, 0.86, 'paint')                                     # slewing pedestal
    with fb.detail(2):
        for sx in (-1, 1):
            for sz in (-1, 1): bar((sx * 0.86, y0 + 0.26, sz * 0.87), (sx * 1.07, -0.50, sz * 0.87), 0.12, role='paintd')
        blk(-0.40, 0.40, y0 + 0.70, y0 + 1.72, 0.84, 0.91, 'paintd')                               # access hatch
    blk(-1.12, 1.12, -0.50, 0.0, -0.96, 0.96, 'paint')                                             # slewing deck under jib & counter-jib
    # dual slewing drive motors with gearboxes & brake caps
    for sx in (-1, 1):
        with fb.detail(2): tube((sx * 0.65, y0 + 0.22, 0.62), (sx * 0.65, y0 + 1.12, 0.62), 0.16, 'machine', 10)
        with fb.detail(1):
            tube((sx * 0.65, y0 + 1.12, 0.62), (sx * 0.65, y0 + 1.26, 0.62), 0.11, 'steel', 8)
            tube((sx * 0.65, y0 + 0.22, 0.62), (sx * 0.65, y0 + 0.42, 0.62), 0.20, 'steel', 8)

def cab():
    """Operator's cab on the north (-z) side of the pedestal under the jib heel (facing gameplay camera 0), panoramic leaning front window
    with sun visor, dark rubber gaskets, yellow lower safety band, rear access landing, and warm-lit amber windows at night.
    Floor bottom at y = -2.26 clears the fixed collar handrail top at y = -2.41 by 15 cm."""
    z0, z1 = -2.42, -1.00; yb, yt = -2.14, -0.02
    P = [(-0.25, yb), (1.72, yb), (2.06, yb + 0.56), (2.28, yt - 0.26), (2.04, yt), (-0.25, yt)]
    xprism(P, z0, z1, 'white')
    # yellow steel floor frame & lower waist trim tying cab to crane steelwork
    blk(-0.35, 1.96, yb - 0.12, yb, z0 - 0.05, z1 + 0.02, 'paintd')
    blk(-0.27, 1.75, yb, yb + 0.18, z0 - 0.02, z1 + 0.02, 'paint')
    # roof sun visor over the forward-leaning windshield + roof AC unit + pedestal struts
    with fb.detail(2):
        xprism([(1.96, yt - 0.04), (2.46, yt - 0.12), (2.44, yt - 0.02), (1.96, yt + 0.04)], z0 - 0.03, z1 + 0.03, 'steel')   # sun visor brow
        blk(-0.12, 1.05, yt, yt + 0.14, z0 + 0.24, z1 - 0.24, 'machine')                           # roof AC housing
        for x0 in (0.0, 1.48): bar((x0, yb - 0.08, (z0 + z1) / 2), (x0 * 0.48, MAST_TOP + 1.52, -0.86), 0.11, role='paintd')  # pedestal brackets
    with fb.detail(1):
        blk(-0.08, 1.01, yt + 0.14, yt + 0.18, z0 + 0.28, z1 - 0.28, 'steel')                      # AC top louver plate
    # rear access landing connecting cab door zone to slewing pedestal
    with fb.detail(2):
        blk(-1.08, -0.25, yb - 0.06, yb, z0 + 0.04, z1 + 0.04, 'grate')
        blk(-1.08, -0.25, yb - 0.12, yb - 0.06, z0 + 0.04, z0 + 0.12, 'paintd')
    railing([(-0.28, z0 + 0.06), (-1.05, z0 + 0.06), (-1.05, z1)], yb, h=0.95, post=0.8)

    # framed windows: dark rubber gasket bezel behind each glass pane
    gz0, gz1 = z0 + 0.08, z1 - 0.08
    def pane_front(a, b, split, role):
        (xa, ya), (xb, yb_) = a, b; t = Vector((xb - xa, yb_ - ya)).normalized(); nrm = (t.y, -t.x)
        ins = lambda p, s_: (p[0] + t.x * s_, p[1] + t.y * s_)
        o = lambda p, d: (p[0] + nrm[0] * d, p[1] + nrm[1] * d)
        # dark bezel frame
        a1, b1 = ins(a, 0.03), ins(b, -0.03)
        xprism([o(a1, -0.03), o(b1, -0.03), o(b1, 0.018), o(a1, 0.018)], gz0 - 0.035, gz1 + 0.035, 'black')
        # recessed glowing glass pane
        a2, b2 = ins(a, 0.085), ins(b, -0.085)
        xprism([o(a2, -0.02), o(b2, -0.02), o(b2, 0.030), o(a2, 0.030)], gz0 + 0.015, gz1 - 0.015, role)
        if split:
            with fb.detail(1):
                zm = (gz0 + gz1) / 2
                xprism([o(a1, -0.02), o(b1, -0.02), o(b1, 0.048), o(a1, 0.048)], zm - 0.032, zm + 0.032, 'black')   # windshield mullion
                # angled pantograph wiper parked cleanly across the lower-right pane
                wm = ins(a2, 0.03); wt = ins(a2, 0.54)
                bar((o(wm, 0.042)[0], o(wm, 0.042)[1], zm - 0.08), (o(wt, 0.042)[0], o(wt, 0.042)[1], zm - 0.50), 0.016, 0.014, 'black')
    pane_front(P[2], P[3], True, 'glass')
    pane_front(P[1], P[2], False, 'glass_low')

    def side_win(x0, x1, y0_, y1_, zf, out_dir, role):
        # out_dir = -1 for z = z0 face, +1 for z = z1 face
        blk(x0 - 0.045, x1 + 0.045, y0_ - 0.045, y1_ + 0.045, zf - out_dir * 0.025, zf + out_dir * 0.018, 'black')
        blk(x0, x1, y0_, y1_, zf - out_dir * 0.015, zf + out_dir * 0.030, role)
    # outer side (-z): forward side window + sealed steel/rubber door with upper glass
    side_win(1.06, 1.92, yb + 0.72, yt - 0.22, z0, -1, 'glass')
    side_win(0.02, 0.66, yb + 0.94, yt - 0.24, z0, -1, 'glass')
    with fb.detail(1):
        for x0, x1, y0_, y1_ in ((-0.10, -0.055, yb + 0.18, yt - 0.14), (0.72, 0.765, yb + 0.18, yt - 0.14),
                                 (-0.10, 0.765, yt - 0.185, yt - 0.14), (-0.10, 0.765, yb + 0.18, yb + 0.225)):
            blk(x0, x1, y0_, y1_, z0 + 0.02, z0 - 0.022, 'black')                                  # door rubber seal outline
        blk(0.54, 0.66, yb + 0.80, yb + 0.84, z0 - 0.02, z0 - 0.075, 'steel')                      # door handle
    # inner side (+z) and back (-x) windows
    side_win(0.72, 1.88, yb + 0.72, yt - 0.24, z1, +1, 'glass')
    blk(-0.27, -0.23, yb + 0.78, yt - 0.26, z0 + 0.26, z1 - 0.26, 'black')
    blk(-0.285, -0.24, yb + 0.83, yt - 0.31, z0 + 0.31, z1 - 0.31, 'glass_low')

def tower_head():
    b, t = 0.80, 0.26
    legs = [(sx, sz) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for sx, sz in legs: bar((sx * b, -0.05, sz * b), (sx * t, APEX, sz * t), 0.15, role='paint')
    levels = [0.15, 2.4, 4.7, APEX - 0.05]
    def at(sx, sz, y): k = y / APEX; return (sx * (b + (t - b) * k), y, sz * (b + (t - b) * k))
    for i, y in enumerate(levels):
        for j in range(4):
            p, q = at(*legs[j], y), at(*legs[(j + 1) % 4], y)
            if i == 0 and j in (1, 3): continue                                                    # jib heel and counter-jib ends sit there
            bar(p, q, 0.08, role='paint')
    for i in range(len(levels) - 1):
        for j in range(4):
            if i == 0 and j in (1, 3): continue
            s0, s1 = legs[j], legs[(j + 1) % 4]
            a, c = (s0, s1) if (i + j) % 2 else (s1, s0)
            bar(at(*a, levels[i]), at(*c, levels[i + 1]), 0.07, role='paint')
    with fb.detail(1):                                                                             # ladder up the tower head
        for x in (-0.18, 0.18): bar((x, 0.0, -0.62), (x, APEX - 0.3, -0.22), 0.04, 0.03, 'paintd')
        for k in range(22): y = 0.25 + 0.3 * k; zz = -0.62 + 0.4 * y / (APEX - 0.3); bar((-0.18, y, zz), (0.18, y, zz), 0.028, role='paintd')
    # hoist-rope guide sheave mounted inside the lower tower head (routes cable from winch to jib trolley)
    with fb.detail(2):
        tube((-0.25, 2.35, -0.10), (-0.25, 2.35, 0.10), 0.28, 'steel', 12)
        for sz in (-1, 1): blk(-0.45, -0.05, 2.25, 2.45, sz * 0.12 - 0.02, sz * 0.12 + 0.02, 'paintd')
    blk(-0.44, 0.44, APEX - 0.02, APEX + 0.05, -0.44, 0.44, 'grate')                               # top service platform
    # pendant clevis plates + TWO transverse steel pins running along Z (piercing both plates!)
    for z in (-0.17, 0.17): blk(-0.34, 0.34, APEX + 0.05, APEX + 0.48, z - 0.028, z + 0.028, 'paint')
    with fb.detail(2):
        for px in (-0.16, 0.16): tube((px, APEX + 0.30, -0.25), (px, APEX + 0.30, 0.25), 0.055, 'steel', 8)
    railing([(-0.42, -0.42), (0.42, -0.42), (0.42, 0.42), (-0.42, 0.42), (-0.42, -0.42)], APEX + 0.05, h=0.72, post=0.84)
    # tower-head aviation warning beacon outrigger post (offset to +0.58, +0.36 so it clears the Christmas fir from every angle)
    bar((0.36, APEX + 0.04, 0.34), (0.58, APEX + 0.04, 0.36), 0.06, role='paint')
    bar((0.58, APEX + 0.02, 0.36), (0.58, APEX + 1.32, 0.36), 0.055, role='paint')
    tube((0.58, APEX + 1.32, 0.36), (0.58, APEX + 1.40, 0.36), 0.145, 'steel', 8)                  # lamp base collar (dome is in crane_beacons)
    # anemometer on opposite corner outrigger (-0.46, -0.40), also clear of the Christmas fir
    with fb.detail(1):
        bar((-0.36, APEX + 0.04, -0.36), (-0.46, APEX + 0.04, -0.40), 0.05, role='steel')
        bar((-0.46, APEX + 0.02, -0.40), (-0.46, APEX + 1.08, -0.40), 0.035, role='steel')
        for k in range(3):
            a = 2 * PI * k / 3; p = (-0.46 + 0.16 * math.cos(a), APEX + 1.08, -0.40 + 0.16 * math.sin(a))
            bar((-0.46, APEX + 1.08, -0.40), p, 0.02, role='steel'); octa(*p, 0.045, 'steel')

def jib():
    n = round((JIB_X1 - 0.5 - JIB_X0) / PANEL); P_ = (JIB_X1 - 0.5 - JIB_X0) / n; xs = [JIB_X0 + P_ * i for i in range(n + 1)]
    tip = JIB_X1
    for sz in (-1, 1): blk(JIB_X0 - 0.2, tip, 0.0, 0.17, sz * JZ - 0.075, sz * JZ + 0.075, 'paint')     # bottom chords (trolley rails)
    bar((0.62, JH, 0), (xs[-1], JH, 0), 0.13, 0.15, 'paint')                                            # top chord
    bar((xs[-1], JH, 0), (tip, 0.6, 0), 0.13, 0.15, 'paint')                                            # jib nose
    d = 0.075
    for i in range(n):
        xa, xb, xm = xs[i], xs[i + 1], (xs[i] + xs[i + 1]) / 2
        for sz in (-1, 1):
            bar((xa, 0.15, sz * (JZ - 0.03)), (xm, JH - 0.05, sz * 0.03), d, role='paint')
            bar((xm, JH - 0.05, sz * 0.03), (xb, 0.15, sz * (JZ - 0.03)), d, role='paint')
        if i % 2 == 0: bar((xa, 0.09, -JZ), (xa, 0.09, JZ), 0.07, role='paint')                         # bottom struts (every other one in LOD2)
        else:
            with fb.detail(2): bar((xa, 0.09, -JZ), (xa, 0.09, JZ), 0.07, role='paint')
        with fb.detail(2): bar((xa, 0.06, (-1) ** i * (JZ - 0.05)), (xb, 0.06, -(-1) ** i * (JZ - 0.05)), 0.055, role='paint')  # bottom diagonals
    bar((xs[-1], 0.09, -JZ), (xs[-1], 0.09, JZ), 0.07, role='paint'); bar((tip - 0.05, 0.09, -JZ), (tip - 0.05, 0.09, JZ), 0.08, role='paint')
    for sz in (-1, 1): bar((xs[-1], 0.15, sz * (JZ - 0.03)), (tip - 0.05, 0.55, sz * 0.03), 0.07, role='paint')
    # tip hazard plate, trolley end stops, and tip beacon post (dome is in crane_beacons)
    for k in range(4):
        blk(tip - 0.02, tip + 0.03, 0.17, 0.50, -JZ + 0.33 * k - 0.02, -JZ + 0.33 * k + 0.30, 'black' if k % 2 else 'paint')
    for sz in (-1, 1): blk(tip - 1.0, tip - 0.8, 0.17, 0.34, sz * JZ - 0.06, sz * JZ + 0.06, 'black')
    bar((tip - 0.12, 0.58, 0), (tip - 0.12, 1.05, 0), 0.05, role='paint')
    tube((tip - 0.12, 1.05, 0), (tip - 0.12, 1.12, 0), 0.135, 'steel', 10)
    # pendant tie-bars from tower head pin to jib top chord + pinned splice gusset midway & clevis at jib anchor
    for z in (-0.11, 0.11): bar((0.16, APEX + 0.30, z), (21.0, JH + 0.08, z * 0.45), 0.045, 0.095, 'paintd')
    with fb.detail(1):
        blk(20.65, 21.35, JH + 0.02, JH + 0.24, -0.09, 0.09, 'paintd')
        tube((21.0, JH + 0.14, -0.12), (21.0, JH + 0.14, 0.12), 0.045, 'steel', 8)                 # jib pendant clevis pin
        # mid-span link plate
        mx, my = (0.16 + 21.0) / 2, (APEX + 0.30 + JH + 0.08) / 2
        blk(mx - 0.22, mx + 0.22, my - 0.09, my + 0.09, -0.14, 0.14, 'steel')
    # work floodlights under the jib heel with angled brackets to the chord cross-strut
    for z in (-0.36, 0.36):
        with fb.detail(2):
            bar((2.78, 0.09, z), (2.78, -0.10, z), 0.05, role='steel')                              # mount stalk
            blk(2.58, 2.98, -0.24, -0.08, z - 0.18, z + 0.18, 'machine')                            # housing
        blk(2.61, 2.95, -0.27, -0.235, z - 0.15, z + 0.15, 'flood')                                 # glowing lens

def counter_jib():
    x0, x1 = -0.75, CJ_X1; gz = 0.85
    for sz in (-1, 1): blk(x1, x0 + 0.2, 0.0, 0.50, sz * gz - 0.11, sz * gz + 0.11, 'paint')        # main side girders
    x = x0 - 0.3
    while x > x1 + 0.2:
        with fb.detail(2): blk(x - 0.06, x + 0.06, 0.32, 0.44, -gz + 0.1, gz - 0.1, 'paintd')       # cross beams
        x -= 1.5
    blk(x1 + 0.05, x0, 0.44, 0.48, -gz + 0.1, gz - 0.1, 'grate')                                    # walkway grating
    blk(x1, x1 + 0.12, 0.0, 0.50, -gz, gz, 'paint')                                                 # end beam
    railing([(-1.0, -gz - 0.05), (x1 + 0.05, -gz - 0.05), (x1 + 0.05, gz + 0.05), (-1.0, gz + 0.05)], 0.50)
    # hoist winch: side A-frames, flanged drum with wound steel cable, gearbox & finned drive motor
    wx = -6.2
    for z in (-0.64, 0.64): blk(wx - 0.56, wx + 0.56, 0.48, 1.30, z - 0.045, z + 0.045, 'paint')
    tube((wx, 0.96, -0.60), (wx, 0.96, 0.60), 0.34, 'steel', 16)                                    # drum flanges
    with fb.detail(2):
        tube((wx, 0.96, -0.50), (wx, 0.96, 0.50), 0.36, 'black', 14)                                # steel rope coil on drum
        for zf in (-0.54, 0.54): tube((wx, 0.96, zf - 0.025), (wx, 0.96, zf + 0.025), 0.44, 'steel', 14)   # drum end rims
    blk(wx - 0.46, wx + 0.46, 0.48, 1.18, 0.68, 1.06, 'machine')                                    # gearbox
    tube((wx, 0.86, 1.06), (wx, 0.86, 1.44), 0.23, 'machine', 12)                                   # electric motor
    with fb.detail(1):
        tube((wx, 0.86, 1.44), (wx, 0.86, 1.52), 0.17, 'steel', 10)                                 # motor fan cowl
    # electrical control cabinet on the counter-jib walkway
    blk(-3.45, -2.10, 0.48, 1.76, -0.72, -0.04, 'white'); blk(-3.50, -2.05, 1.76, 1.84, -0.76, 0.0, 'machine')
    with fb.detail(1):
        for x in (-3.10, -2.44): blk(x - 0.26, x + 0.26, 0.60, 1.62, -0.75, -0.71, 'machine')       # cabinet doors
    # 5 distinct chamfered concrete ballast slabs hanging in a steel retainer pocket
    xs = [-9.12 - 0.40 * i for i in range(5)]
    for x in xs:
        P = [(x - 0.165, -2.28), (x + 0.165, -2.28), (x + 0.165, 0.26), (x + 0.11, 0.44), (x - 0.11, 0.44), (x - 0.165, 0.26)]
        xprism(P, -0.76, 0.76, 'concrete')
    with fb.detail(1):
        for x in xs:
            for z in (-0.48, 0.48): tube((x - 0.10, 0.50, z), (x + 0.10, 0.50, z), 0.055, 'steel', 8)   # lifting eyes
    for sz in (-1, 1):
        blk(-10.92, -8.90, 0.16, 0.36, sz * 0.86 - 0.06, sz * 0.86 + 0.06, 'paintd')                # pocket retainer rails
    with fb.detail(2):
        for xr in (-10.92, -8.90): blk(xr - 0.05, xr + 0.05, -0.25, 0.45, -0.84, 0.84, 'paintd')    # pocket end stops
    # counter-jib pendants: two steel straps from tower head rear pin to counter-jib end
    for sz in (-1, 1): bar((-0.16, APEX + 0.30, sz * 0.11), (x1 + 0.60, 0.50, sz * gz), 0.045, 0.095, 'paintd')
    # counter-jib end warning beacon post (dome is in crane_beacons)
    bar((x1 + 0.08, 0.50, 0), (x1 + 0.08, 0.95, 0), 0.045, role='paint')
    tube((x1 + 0.08, 0.95, 0), (x1 + 0.08, 1.02, 0), 0.135, 'steel', 10)

# ------------------------------------------------------------------ aviation warning beacons (piece 7: own emissive material)
def beacons():
    """Three red Fresnel aviation obstruction light domes, same origin & yaw as crane_top."""
    dome_lamp(0.58, APEX + 1.40, 0.36, 0.13, 0.28, 'red', 8)                                        # tower head
    dome_lamp(JIB_X1 - 0.12, 1.12, 0.0, 0.12, 0.26, 'red', 8)                                       # jib tip
    dome_lamp(CJ_X1 + 0.08, 1.02, 0.0, 0.12, 0.26, 'red', 8)                                        # counter-jib end

# ------------------------------------------------------------------ trolley (piece 3: underslung bogie, ZERO jib clipping)
def trolley():
    """Underslung 4-wheel trolley carriage. Side cheeks stay strictly outside the jib bottom chords (|z| >= 0.77 vs chord 0.725);
    all cross-ties stay strictly below the chords (y <= -0.06) so the trolley rolls clear of every jib strut and diagonal.
    Hoist ropes leave the two steel sheaves at (+-0.3, -0.75, 0)."""
    # chamfered outer wheel-bogie side cheeks (outside the rails)
    cheek = [(-0.78, -0.52), (0.78, -0.52), (0.78, 0.14), (0.58, 0.36), (-0.58, 0.36), (-0.78, 0.14)]
    for sz in (-1, 1):
        xprism(cheek, sz * 0.805 - 0.035, sz * 0.805 + 0.035, 'paint')
        for x in (-0.48, 0.48):
            # steel roller wheel sitting tangent on top of jib chord (y = 0.17 -> wheel centre y = 0.28, r = 0.11)
            tube((x, 0.28, sz * 0.70), (x, 0.28, sz * 0.60), 0.11, 'steel', 8)
            with fb.detail(1):
                tube((x, 0.28, sz * 0.735), (x, 0.28, sz * 0.70), 0.14, 'steel', 8)                 # outer wheel flange
                tube((x, 0.28, sz * 0.60), (x, 0.28, sz * 0.565), 0.14, 'steel', 8)                 # inner wheel flange
                tube((x, 0.28, sz * 0.87), (x, 0.28, sz * 0.55), 0.038, 'steel', 6)                 # axle pin
        with fb.detail(1):
            for x in (-0.68, 0.68):
                blk(x - 0.04, x + 0.04, 0.02, 0.16, sz * 0.75 - 0.03, sz * 0.75 + 0.03, 'black')    # side rail guide pads
    # underslung chassis strictly below y = -0.06 (clear of jib bottom chords & cross-struts!)
    blk(-0.76, 0.76, -0.56, -0.46, -0.84, 0.84, 'paint')                                            # lower tray plate
    for x in (-0.60, 0.60): blk(x - 0.06, x + 0.06, -0.46, -0.07, -0.77, 0.77, 'paintd')            # transverse box cross-beams
    with fb.detail(2):
        for z in (-0.32, 0.32): blk(-0.54, 0.54, -0.46, -0.14, z - 0.04, z + 0.04, 'paintd')        # inner longitudinal stringers
    with fb.detail(1):
        for sx in (-1, 1):
            for sz in (-1, 1): blk(sx * 0.76, sx * 0.84, 0.04, 0.17, sz * 0.65 - 0.05, sz * 0.65 + 0.05, 'black')  # end buffers
    # two grooved hoist sheaves at (+-0.3, -0.75, 0) in sturdy steel-pinned clevis hangers
    for x in (-0.30, 0.30):
        for z in (-0.125, 0.125): blk(x - 0.19, x + 0.19, -0.96, -0.56, z - 0.022, z + 0.022, 'paint')
        tube((x, -0.75, -0.085), (x, -0.75, 0.085), 0.16, 'steel', 10)                              # pulley groove core
        with fb.detail(2):
            for zf in (-0.068, 0.068): tube((x, -0.75, zf - 0.018), (x, -0.75, zf + 0.018), 0.21, 'steel', 10)  # pulley rim flanges
        with fb.detail(1):
            tube((x, -0.75, -0.17), (x, -0.75, 0.17), 0.04, 'steel', 6)                             # sheave axle pin
            bar((x - 0.15, -0.97, -0.12), (x + 0.15, -0.97, -0.12), 0.025, role='steel')            # rope keeper bars
            bar((x - 0.15, -0.97, 0.12), (x + 0.15, -0.97, 0.12), 0.025, role='steel')

# ------------------------------------------------------------------ hook block (piece 4)
def solid(P, off, role):
    """Closed slab: the planar convex polygon P [(x, y, z)] and its copy moved by `off`."""
    o = Vector(off); B = [tuple(Vector(p) + o) for p in P]; n = len(P); c = sum((Vector(p) for p in P), Vector()) / n
    fb.face(list(P), [(0, 0)] * n, role, tuple(-o)); fb.face(B, [(0, 0)] * n, role, tuple(o))
    for i in range(n):
        j = (i + 1) % n; m = (Vector(P[i]) + Vector(P[j])) / 2 - c
        fb.face([P[i], P[j], B[j], B[i]], [(0, 0), (1, 0), (1, 1), (0, 1)], role, tuple(m))
def stripes(x0, x1, y0, y1, z, dz, pitch=0.15):
    """Diagonal yellow and black hazard stripes inset cleanly on a plate in plane z (LOD0 + LOD1)."""
    R = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]; k0 = math.floor((x0 + y0) / pitch) - 1; k1 = math.ceil((x1 + y1) / pitch) + 1
    with fb.detail(2):
        for k in range(k0, k1):
            P = clip(clip(R, 1, 1, -k * pitch), -1, -1, (k + 1) * pitch)
            if len(P) >= 3 and abs(fk.area(P)) > 1e-5: solid([(x, y, z) for x, y in P], (0, 0, dz), 'black' if k % 2 else 'paint')
def sweep(pts, rads, role, n=10, up=(0, 0, 1)):
    """Closed bent bar along a polyline (x, y, z) with a radius per point (rings of n corners, parallel transport, end caps)."""
    P = [Vector(p) for p in pts]; m = len(P); u0 = Vector(up); rings = []
    for i in range(m):
        t = (P[min(i + 1, m - 1)] - P[max(i - 1, 0)]).normalized(); s_ = t.cross(u0).normalized(); v = s_.cross(t).normalized()
        rings.append([P[i] + (s_ * math.cos(2 * PI * k / n) + v * math.sin(2 * PI * k / n)) * rads[i] for k in range(n)])
    for i in range(m - 1):
        for k in range(n):
            j = (k + 1) % n; c = (rings[i][k] + rings[i][j] + rings[i + 1][k] + rings[i + 1][j]) / 4 - (P[i] + P[i + 1]) / 2
            fb.face([tuple(rings[i][k]), tuple(rings[i][j]), tuple(rings[i + 1][j]), tuple(rings[i + 1][k])], [(0, 0), (1, 0), (1, 1), (0, 1)], role, tuple(c))
    fb.face([tuple(v) for v in rings[0]], [(0, 0)] * n, role, tuple(P[0] - P[1])); fb.face([tuple(v) for v in rings[-1]], [(0, 0)] * n, role, tuple(P[-1] - P[-2]))
def hook():
    """Forged industrial crane hook block: chamfered cheek plates framing an open top sheave pocket, inset hazard stripes (no jagged edges),
    grooved pulleys at (+-0.2, 0.36, 0) so ropes enter cleanly at (+-0.2, +0.4, 0), and C-hook throat at (0, -0.70, 0)."""
    # chamfered cheek plates on +-z leaving an open sheave bay between z = -0.13 and +0.13
    cheek = [(-0.31, -0.16), (0.31, -0.16), (0.39, -0.05), (0.39, 0.34), (0.28, 0.49), (-0.28, 0.49), (-0.39, 0.34), (-0.39, -0.05)]
    for sz in (-1, 1): xprism(cheek, sz * 0.16 - 0.032, sz * 0.16 + 0.032, 'paint')
    # lower solid core block between the cheeks (below the pulleys)
    blk(-0.35, 0.35, -0.15, 0.19, -0.13, 0.13, 'paintd')
    with fb.detail(1):
        blk(-0.33, 0.33, -0.185, -0.145, -0.195, 0.195, 'steel')                                    # bottom steel bumper guard
    # inset diagonal hazard stripes framed cleanly inside the cheek borders (zero jagged silhouette protrusion)
    stripes(-0.33, 0.33, -0.11, 0.32, 0.190, 0.014)
    stripes(-0.33, 0.33, -0.11, 0.32, -0.190, -0.014)
    # two grooved steel pulleys in the open top pocket (ropes enter at +-0.2, +0.4, 0)
    for x in (-0.20, 0.20):
        tube((x, 0.36, -0.07), (x, 0.36, 0.07), 0.13, 'steel', 10)                                  # pulley groove
        with fb.detail(2):
            for zf in (-0.056, 0.056): tube((x, 0.36, zf - 0.016), (x, 0.36, zf + 0.016), 0.17, 'steel', 10)   # pulley rim flanges
        with fb.detail(1):
            tube((x, 0.36, -0.215), (x, 0.36, 0.215), 0.036, 'steel', 6)                            # sheave pin
    with fb.detail(1):
        for sx in (-1, 1): tube((sx * 0.31, 0.45, -0.18), (sx * 0.31, 0.45, 0.18), 0.024, 'steel', 6)   # top rope-keeper bars
        for sz in (-1, 1): tube((0, 0.06, sz * 0.19), (0, 0.06, sz * 0.235), 0.06, 'steel', 8)      # center tie-bolt caps
    # swivel collar & shank
    tube((0, -0.16, 0), (0, -0.27, 0), 0.105, 'steel', 10)
    tube((0, -0.27, 0), (0, -0.31, 0), 0.058, 'steel', 8)
    # forged C-hook: from shank around (0, -0.50) (radius 0.20) down to the throat at (0, -0.70, 0) and up to the tapered tip
    # LOD0+LOD1 use smooth 10-sided sweep; LOD2 uses clean 6-sided sweep (via drop0 / detail) -> keeps closed shells & cuts tris cleanly
    cx, cy, r = 0.0, -0.50, 0.20
    pts = [(0.0, -0.28, 0.0)]; rads = [0.052]
    for k in range(15):
        a = math.radians(90 - 255 * k / 14); w = math.sin(PI * min(1.0, k / 10)) if k else 0.0
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a), 0.0))
        rads.append(0.052 + 0.026 * w if k < 13 else 0.045 - 0.008 * (k - 12))
    with fb.detail(2): sweep(pts, rads, 'steel', 10)                                                # smooth hook (LOD0 & LOD1)
    with fb.detail(3): sweep(pts[::2] + [pts[-1]], rads[::2] + [rads[-1]], 'steel', 6)              # coarse hook (LOD2 only via drop0)
    with fb.detail(1):
        # spring-loaded yellow safety latch reaching cleanly from shank collar right onto the inner tip of the hook
        tip = pts[-1]
        tube((0, -0.31, -0.05), (0, -0.31, 0.05), 0.032, 'steel', 6)                                # latch hinge collar
        bar((-0.035, -0.31, 0), (tip[0] - 0.005, tip[1] + 0.005, 0), 0.022, 0.046, 'paint', up=(0, 0, 1))

# ------------------------------------------------------------------ foundation (piece 5)
def base():
    blk(-1.55, 1.55, -0.4, 0.27, -1.55, 1.55, 'concrete'); frustum(0.27, 0.35, 1.55, 1.55, 1.47, 1.47, 'concrete')
    # steel cross-tie beams between the 4 anchor plates on top of the foundation pad
    with fb.detail(2):
        for s in (-MC, MC):
            blk(-MC, MC, 0.35, 0.43, s - 0.06, s + 0.06, 'steel')
            blk(s - 0.06, s + 0.06, 0.35, 0.43, -MC, MC, 'steel')
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * MC, sz * MC
            blk(x - 0.21, x + 0.21, 0.35, 0.43, z - 0.21, z + 0.21, 'steel'); frustum(0.43, 0.92, 0.145, 0.145, 0.10, 0.10, 'paintd', x, z)
            with fb.detail(1):
                for dx in (-0.14, 0.14):
                    for dz in (-0.14, 0.14): tube((x + dx, 0.43, z + dz), (x + dx, 0.52, z + dz), 0.028, 'steel', 6)
    # power switch cabinet on foundation corner + conduit into pad
    blk(0.90, 1.44, 0.35, 1.26, 0.98, 1.38, 'white')
    blk(0.88, 1.46, 1.26, 1.31, 0.96, 1.40, 'machine')                                              # cabinet rain cap
    with fb.detail(1):
        blk(0.96, 1.38, 0.46, 1.18, 1.38, 1.41, 'machine')                                          # door panel
        tube((1.15, 0.30, 0.92), (1.15, 0.65, 0.92), 0.032, 'steel', 6)                             # power conduit

# ------------------------------------------------------------------ Christmas (piece 6): fir and star on the tower head, bulbs on the pendants and the jib
def xmas():
    """Festive fir & golden star perched cleanly on the tower head above the railing (clear of the corner beacon & anemometer),
    plus warm golden light strings along the pendants and jib top chord."""
    y = APEX + 0.05
    tube((0, y, 0), (0, y + 0.62, 0), 0.055, 'black', 6)                                            # trunk rising cleanly inside top railing
    for ti, (r0, ya, yb) in enumerate(((0.52, 0.56, 1.36), (0.40, 1.12, 1.84), (0.27, 1.60, 2.24))):
        n = 8; base_ = [(r0 * math.cos(2 * PI * k / n), r0 * math.sin(2 * PI * k / n)) for k in range(n)]
        for k in range(n):
            a, b = base_[k], base_[(k + 1) % n]
            fb.face([(a[0], y + ya, a[1]), (b[0], y + ya, b[1]), (0, y + yb, 0)], [(0, 0), (0.3, 0), (0.15, 0.4)], 'fir', ((a[0] + b[0]) / 2, 0.5, (a[1] + b[1]) / 2))
        fb.face([(p[0], y + ya, p[1]) for p in base_], [(p[0], p[1]) for p in base_], 'fir', (0, -1, 0))
        for k in range(n):                                                                          # bulbs round each tier (half dropped in LOD2)
            a = 2 * PI * (k + 0.5) / n
            if k % 2 == 0: octa(r0 * 0.92 * math.cos(a), y + ya + 0.02, r0 * 0.92 * math.sin(a), 0.048, 'bulb')
            else:
                with fb.detail(2): octa(r0 * 0.92 * math.cos(a), y + ya + 0.02, r0 * 0.92 * math.sin(a), 0.048, 'bulb')
    sy = y + 2.40
    for k in range(5):                                                                              # golden 5-point topper star
        a = PI / 2 + 2 * PI * k / 5; b = a + PI / 5; c = a - PI / 5
        K = [(-0.03, sy + 0.25 * math.sin(a), 0.25 * math.cos(a)), (-0.03, sy + 0.105 * math.sin(b), 0.105 * math.cos(b)),
             (-0.03, sy, 0.0), (-0.03, sy + 0.105 * math.sin(c), 0.105 * math.cos(c))]
        solid(K, (0.06, 0, 0), 'star')
    # warm light strings along the jib pendant, counter-jib pendants, and jib top chord (clean LOD thinning)
    def string(p0, p1, step):
        L = math.dist(p0, p1); n = max(1, int(L / step))
        for k in range(n + 1):
            t = k / n; pos = (p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t - 0.10, p0[2] + (p1[2] - p0[2]) * t)
            if k % 4 == 0: octa(*pos, 0.062, 'bulb')                                                # kept in LOD0, LOD1, LOD2
            elif k % 2 == 0:
                with fb.detail(2): octa(*pos, 0.062, 'bulb')                                        # kept in LOD0, LOD1
            else:
                with fb.detail(1): octa(*pos, 0.062, 'bulb')                                        # LOD0 only
    string((0.35, APEX + 0.20, 0.0), (20.7, JH + 0.10, 0.0), 0.90)
    string((0.80, JH + 0.02, 0.0), (JIB_X1 - 0.60, JH + 0.02, 0.0), 1.20)
    for sz in (-1, 1): string((-0.35, APEX + 0.20, sz * 0.12), (CJ_X1 + 0.70, 0.55, sz * 0.85), 0.90)

# ================================================================== build: pieces spread apart so their ambient occlusion does not touch
# (crane_beacons shares crane_top's origin so its domes sit directly on top of the beacon posts during AO bake)
PIECES = [
    ('crane_top',     (0.0, 0.0, 0.0)),
    ('crane_mast',    (60.0, 0.0, 0.0)),
    ('crane_collar',  (60.0, 0.0, 30.0)),
    ('crane_trolley', (0.0, 0.0, -30.0)),
    ('crane_hook',    (20.0, 0.0, -30.0)),
    ('crane_base',    (60.0, 0.0, -30.0)),
    ('crane_xmas',    (0.0, 0.0, 40.0)),
    ('crane_beacons', (0.0, 0.0, 0.0)),
]
def piece(i):
    o = PIECES[i][1]
    class _P:
        def __enter__(s): s.a = fb.part(i); s.b = fb.at(*o); s.a.__enter__(); s.b.__enter__()
        def __exit__(s, *e): s.b.__exit__(*e); s.a.__exit__(*e)
    return _P()
with piece(0): slewing(); cab(); tower_head(); jib(); counter_jib()
with piece(1): mast_section()
with piece(2): collar()
with piece(3): trolley()
with piece(4): hook()
with piece(5): base()
with piece(6): xmas()
with piece(7): beacons()

GLB = os.path.join(OUT, 'crane.glb')
# detail 0: all LODs; detail 1: LOD0 only; detail 2: LOD0+LOD1; detail 3: LOD2 only (dropped from LOD0 and LOD1)
objs = fk.assemble('crane', fb, GLB, argv, size=int(opt('--size', 1024)), tiles={}, views=None,
                   lods=((1, 3), (1, 2)), planar=(1.0, 5.0), pieces=PIECES, drop0=(3,))

# ------------------------------------------------------------------ closed-shell check on every LOD (welded copy): stop and remove the GLB on a hole
def open_edges(o):
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
    n = sum(1 for e in bm.edges if len(e.link_faces) == 1); bm.free(); return n
holes = {o.name: open_edges(o) for o in objs}
log('open edges per LOD', holes)
if any(holes.values()):
    if os.path.exists(GLB) and FULL: os.remove(GLB)
    log('HOLES: the crane is not closed, GLB removed'); sys.exit(1)

# ------------------------------------------------------------------ assign dedicated untextured `crane_beacon` material & re-export final GLB
def make_beacon_mat():
    m = bpy.data.materials.new('crane_beacon')
    nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Base Color'].default_value = srgb(0xd81818)
    bsdf.inputs['Roughness'].default_value = 0.22
    bsdf.inputs['Metallic'].default_value = 0.10
    bsdf.inputs['Emission Color'].default_value = srgb(0xff1e12)
    bsdf.inputs['Emission Strength'].default_value = 1.0
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    m.use_backface_culling = True
    return m

if FULL:
    bpy.data.orphans_purge(do_recursive=True)
    bmat = make_beacon_mat()
    split = fk._split_pieces(objs, PIECES)
    for o in split:
        if o.name.startswith('crane_beacons_'):
            o.data.materials.clear()
            o.data.materials.append(bmat)
            for p in o.data.polygons: p.material_index = 0
        elif o.name.startswith('crane_mast_'):
            bm = bmesh.new(); bm.from_mesh(o.data)
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
            for f in bm.faces: f.smooth = True
            bm.to_mesh(o.data); bm.free(); o.data.update()
    export_glb(split, GLB)
    piece_tris = {o.name: tri_count(o) for o in split}
    log('final pieces', piece_tris)
    for li in (0, 1, 2):
        tot = sum(v for k, v in piece_tris.items() if k.endswith(f'_LOD{li}'))
        no_xmas = sum(v for k, v in piece_tris.items() if k.endswith(f'_LOD{li}') and not k.startswith('crane_xmas_'))
        log(f'LOD{li} total={tot} (without xmas={no_xmas})')
    for o in split: bpy.data.objects.remove(o)

# ------------------------------------------------------------------ previews from the exported GLB, laid out as the game lays it out
PREV = opt('--previews', None)
if PREV and FULL:
    os.makedirs(PREV, exist_ok=True)
    FLOOR = int(opt('--floor', 10)); FOUND_H, H, W = 2.4, 2.8, 4.0
    TOP = FOUND_H + FLOOR * H; JIBY = TOP + 3.5 + H + 17.0                  # js/main.ts: jibY = craneY + dropGap + H + ropeLen
    MX, MZ = -14.0, -3.0; YAW = -math.atan2(3.0, 14.0)
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    bpy.data.orphans_purge(do_recursive=True)
    g = bpy.data.node_groups.get('glTF Material Output')
    if g: g.name = 'bake glTF output'                                       # the importer would reuse it and miss its other sockets
    bpy.ops.import_scene.gltf(filepath=GLB)
    src = {o.name: o for o in bpy.data.objects if o.type == 'MESH'}
    log('imported', sorted(src))
    log('materials', sorted(m.name for m in bpy.data.materials if m.name.startswith('crane')))
    for o in src.values(): o.hide_render = True; o.hide_viewport = True
    fk.preview_world(); sc = bpy.context.scene; sc.render.resolution_x, sc.render.resolution_y = 1280, 720
    placed = []
    def put(name, x, y, z, ry=0.0, rz=0.0):
        s = src[name]; o = bpy.data.objects.new(name + '_i', s.data); sc.collection.objects.link(o)
        o.location = (x, -z, y); o.rotation_euler = (0.0, rz, ry)
        placed.append(o); return o
    def layout(lod, xmas=False):
        for o in placed: bpy.data.objects.remove(o)
        placed.clear(); L = f'_LOD{lod}'
        put('crane_base' + L, MX, 0, MZ)
        top = JIBY + MAST_TOP; k = 0
        while top - SEC * k > 0.0: put('crane_mast' + L, MX, top - SEC * (k + 1), MZ); k += 1
        put('crane_collar' + L, MX, JIBY, MZ)
        put('crane_top' + L, MX, JIBY, MZ, YAW)
        put('crane_beacons' + L, MX, JIBY, MZ, YAW)
        if xmas: put('crane_xmas' + L, MX, JIBY, MZ, YAW)
        put('crane_trolley' + L, 0.0, JIBY, 0.0, YAW)
        hy = TOP + 3.5 + H / 2 + H / 2 + 1.2; put('crane_hook' + L, 0.4, hy, 0.0, YAW)
        return hy, k
    # stand-ins: the tower (grey floors), the hanging block, ropes and slings as thin cylinders
    standin_objs = []
    def stand_ins(hy):
        def flat_mat(nm, hx):
            m = bpy.data.materials.new(nm)
            m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = srgb(hx)
            return m
        m = flat_mat('floor', 0xb9b2a6); mb = flat_mat('blk', 0xc9a27a); mr = flat_mat('rope', 0x1a1a1a)
        def cube(x, y, z, sx, sy, sz, mat):
            bpy.ops.mesh.primitive_cube_add(size=1, location=(x, -z, y)); o = bpy.context.active_object
            o.scale = (sx, sz, sy); o.data.materials.append(mat); standin_objs.append(o); return o
        cube(0, FOUND_H / 2, 0, 5, FOUND_H, 5, m)
        for f in range(FLOOR): cube(0, FOUND_H + H * f + H / 2 - 0.02, 0, W, H - 0.06, W, m)
        by = hy - 1.2 - H / 2; cube(0.4, by, 0, W, H, W, mb)
        def rope(p, q, r=0.025):
            a, b = Vector((p[0], -p[2], p[1])), Vector((q[0], -q[2], q[1])); d = b - a
            bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=r, depth=d.length, location=(a + b) / 2)
            o = bpy.context.active_object; o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = d.to_track_quat('Z', 'Y')
            o.data.materials.append(mr); standin_objs.append(o)
        cy_, sy_ = math.cos(YAW), math.sin(YAW)
        for s in (-1, 1):
            rope((s * 0.3 * cy_, JIBY - 0.75, -s * 0.3 * sy_), (0.4 + s * 0.2 * cy_, hy + 0.4, -s * 0.2 * sy_))
        for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            rope((0.4, hy - 0.7, 0), (0.4 + sx * W * 0.45, by + H / 2, sz * W * 0.45), 0.018)
    hy, nsec = layout(0); stand_ins(hy)
    log('preview floor', FLOOR, 'jibY', round(JIBY, 2), 'mast sections', nsec)
    cy = TOP + 4.5
    VIEWS = {
        'game0':      ((-22, cy + 8, -19), (0, cy - 0.5, 0), 21.7),             # gameplay camera 0 (CAM_OFFSETS, scale 1, fov 50 at 16:9)
        'game1':      ((24, cy + 5, 10), (0, cy - 0.5, 0), 21.7),
        'game2':      ((0, cy + 21, 10), (0, cy - 0.5, 0), 21.7),
        'side':       ((10, JIBY * 0.55, 95), (4, JIBY * 0.6, -3), 30),         # whole crane silhouette
        'cab':        ((-6.5, JIBY - 2.6, -12.2), (-13.2, JIBY - 1.2, -3.5), 30),  # close-up cab / slewing / counter-jib
        'counterjib': ((-25.5, JIBY + 3.2, -14.5), (-18.5, JIBY + 0.4, -3.8), 28), # close-up counter-jib / winch / ballast
        'jibtop':     ((5.2, JIBY + 2.2, -5.8), (0.4, JIBY - 0.1, 0.0), 34),    # close-up trolley on jib rails
        'hook':       ((3.4, hy - 0.15, -4.2), (0.4, hy - 0.15, 0), 46),        # close-up hook block & forged hook
        'mastfoot':   ((-6, 4.0, -14), (-14, 2.2, -3), 26),
        'far':        ((160, 60, 190), (0, JIBY * 0.6, 0), 50),
    }
    only = opt('--views', None)
    if only: VIEWS = {k: v for k, v in VIEWS.items() if k in only.split(',')}
    def set_emit(atlas_k, beacon_k):
        for m in bpy.data.materials:
            if not m.name.startswith('crane') or not m.node_tree: continue
            bsdf = m.node_tree.nodes.get('Principled BSDF')
            if not bsdf: continue
            bsdf.inputs['Emission Strength'].default_value = beacon_k if m.name.startswith('crane_beacon') else atlas_k
    # ── Day views (standard crane, no xmas) ──
    set_emit(0.0, 0.0)
    for v, (e, t, l) in VIEWS.items(): render_view(os.path.join(PREV, f'crane-{v}.png'), e, t, l)
    for lod in (0, 1, 2):
        layout(lod); render_view(os.path.join(PREV, f'crane-lod{lod}.png'), *VIEWS.get('side', ((10, JIBY * 0.55, 95), (4, JIBY * 0.6, -3), 30)))
    # ── LOD0 / LOD1 / LOD2 side-by-side comparison sheet (left->right: LOD0, LOD1, LOD2; parallel jibs toward -z, zero overlap!) ──
    for o in standin_objs: o.hide_render = True
    for o in placed: bpy.data.objects.remove(o)
    placed.clear()
    for idx, lod in enumerate((0, 1, 2)):
        L = f'_LOD{lod}'; ox = (1 - idx) * 11.0                                 # camera at -z: +x left (LOD0), 0 center (LOD1), -x right (LOD2)
        put('crane_base' + L, ox, 0.0, 0.0)
        put('crane_mast' + L, ox, 0.2, 0.0)
        put('crane_mast' + L, ox, 3.2, 0.0)
        put('crane_collar' + L, ox, 10.6, 0.0)
        put('crane_top' + L, ox, 10.6, 0.0, PI / 2)                             # jib points along -z, counter-jib +z, cab on -x side facing camera
        put('crane_beacons' + L, ox, 10.6, 0.0, PI / 2)
        put('crane_trolley' + L, ox, 10.6, -6.5, PI / 2)
        put('crane_hook' + L, ox, 6.2, -6.5, 0.0)
    render_view(os.path.join(PREV, 'crane-lods-sheet.png'), (-8.0, 11.5, -38.0), (0.0, 7.2, -3.0), 34)
    for o in standin_objs: o.hide_render = False
    # ── Christmas day view ──
    layout(0, xmas=True); render_view(os.path.join(PREV, 'crane-xmas-day.png'), (-24, JIBY + 2.5, -30), (-6, JIBY + 1.2, -2), 30)
    # ── Night views (dark sky, weak moonlight, warm amber cab & blazing crimson aviation beacons) ──
    bg = sc.world.node_tree.nodes['Background']
    for l in list(bg.inputs['Color'].links): sc.world.node_tree.links.remove(l)
    bg.inputs['Color'].default_value = (0.010, 0.016, 0.035, 1); bpy.data.objects['sun'].data.energy = 0.06
    set_emit(1.4, 5.0)
    layout(0, xmas=False)                                                                           # reset xmas OFF for standard night views!
    for v in ('game0', 'game2', 'side', 'cab', 'far'):
        if v in VIEWS: render_view(os.path.join(PREV, f'crane-{v}-night.png'), *VIEWS[v])
    layout(0, xmas=True)
    render_view(os.path.join(PREV, 'crane-xmas-night.png'), (-24, JIBY + 2.5, -30), (-6, JIBY + 1.2, -2), 30)
log('done')

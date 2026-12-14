"""Kosice city buses (DPMK, S0005 08): an articulated 18.75 m bus and a solo 12.1 m bus in the current DPMK livery, as one Draco GLB with LODs.

    Blender -b --factory-startup -P scripts/blender/bus.py -- assets/levels/kosice/buses.glb [--size 2048] [--previews <dir>] [--compare <photo.png>]

References (see the ticket's Comments): the developer's photo `work/tasks/S0005-menu-and-kosice-world/ref/photo-dpmk-bus.png` (a SOR NS 18 of DPMK),
Wikimedia Commons Category:Buses of Dopravny podnik mesta Kosice (SOR NB 12, SOR EBN 11, Solaris Urbino 12 / 18 in older liveries: proportions, doors, axles).
The new livery from the photo: azure blue lower body and roof, a black glazing band with flush windows, a dark navy band above the windows, a thin white line at
the belt, a white sweep up the front corners framing the black front mask, a blue front apron with a silver "smile" trim between the headlight clusters,
an orange LED destination display, silver-grey bellows, silver wheel rims, black "ram horn" mirror arms.

Frame (game): x across (the doors are on the right, -x), y up, z forward. One unit = 1 m. Nodes (each with _LOD0 and _LOD1):
  bus18_front    front section, origin at the joint pivot (front at z = +10.45)
  bus18_bellows  the articulation bellows, origin at the pivot (the game turns it by half the bend angle)
  bus18_rear     rear section, origin at the pivot (rear at z = -8.30)
  bus12          solo bus, origin on the rear axle (front at z = +8.70, rear at z = -3.40)
  bus_wheel      single front wheel (tyre + rim), hub at the origin, axle along x, outer face toward +x
  bus_wheel2     twin wheel of the driven axles, same frame
  <section>_glass_LOD0  (S0007 08) the see-through glazing of bus12, bus18_front, bus18_rear: material `bus_glass` (alpha blend, tinted), drawn after
                 the saloon; LOD0 only, the LOD1 bodies carry the glass as opaque atlas faces and no saloon (Low stays cheap)
Section nodes carry `extras.wheels`: [[x, y, z, kind], ...] for the right-hand wheels (kind 1 single, 2 twin); the left ones mirror x.
The saloon (S0007 08, after the SOR NB 12 interior photos on Wikimedia Commons, see the S0007 08 ticket): the body is hollow (4.5 cm shell), the windows,
the door leaves, the windscreen and the rear window are real openings; inside a floor, a ceiling, wheel housings, the raised rear platform, the dashboard,
wall-hung double seats in rows, seats on the housings, a rear bench, the driver's seat and screen, yellow poles and rails.
Section LOD0 nodes carry `extras.seats` = {seats: [[x, y, z, rot], ...], stand: [[x, y, z], ...]}, also written to `<out>-seats.json` (buses-seats.json).
One material `bus_atlas` (colour, ORM with baked occlusion, emission for the LED displays and lamps) shared by every body node.
"""
import os, sys, math, json, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
import numpy as np
from mathutils import Vector, Matrix
from lib import cli, log, srgb, reset, boolean, evaluated_copy, merge_close, make_images, bake, finish_images, save_images, make_lod, tri_count, preview_scene, render_view
from pipeline import _atlas_material

argv = cli(); OUT = argv[0] if argv else '/tmp/buses.glb'
def opt(k, d): return argv[argv.index(k) + 1] if k in argv else d
SIZE = int(opt('--size', 2048)); PREVIEWS = opt('--previews', None); COMPARE = opt('--compare', None)
PI = math.pi
WORK = os.path.join(tempfile.gettempdir(), 'bus_work'); os.makedirs(WORK, exist_ok=True)

# ------------------------------------------------------------------ dimensions (SOR NS 18 / NS 12 class: 2.55 m wide, about 3.1 m to the roof)
W = 1.275                      # half width at the belt
R_WHEEL = 0.50; Y_AXLE = 0.50
B18 = dict(front=10.45, rear=-8.30, joint=0.45, axles=[(7.70, 1), (1.75, 2), (-4.95, 2)])
B12 = dict(front=8.70, rear=-3.40, axles=[(5.95, 1), (0.0, 2)])
X_WHEEL = {1: 1.02, 2: 0.93}       # hub centre of the right wheel (outer face 1.16 / 1.21)
# doors on the right side (z0, z1) per section: double-leaf, glazed to the floor
DOORS = {'b18f': [(8.50, 9.80), (4.35, 5.65)], 'b18r': [(-1.05, -2.35), (-5.85, -7.15)], 'b12': [(6.85, 8.15), (1.95, 3.25), (-0.85, -2.15)]}
# roof pods (air conditioning, battery / radiator covers): (z0, z1, half width, height)
PODS = {'b18f': [(3.0, 5.7, 0.80, 0.21)], 'b18r': [(-2.9, -5.6, 0.76, 0.24)], 'b12': [(2.3, 5.1, 0.80, 0.21), (-1.6, -3.0, 0.7, 0.26)]}
FLEET = {'b18f': '1921', 'b12': '1734'}
DEST = {'b18f': ('19', 'NEMOCNICA ŠAFÁRIKA'), 'b12': ('23', 'ŤAHANOVCE')}

# livery colours (sRGB), roughness, metalness
C = dict(blue=0x1d84d2, navy=0x18223c, glass=0x0b0f15, white=0xeef0ef, black=0x101214, silver=0xb9bec3, grey=0x2b2e33, bellows=0xb6b7b1,
         tyre=0x1c1c1d, rim=0xc9cdd1, mirror=0x15171a, plate=0xe9e9e4, orange=0xff8a1e, red=0xd8201c, amber=0xff9d1a, lamp=0xfff5dc)
def rgb(h): return np.array([(h >> s & 255) / 255 for s in (16, 8, 0)])

# body cross-section rings: (y, half width, front setback, rear setback, plan corner radius) from the skirt to the roof cap
RINGS = [(0.30, 1.235, 0.05, 0.05, 0.30), (0.36, 1.268, 0.015, 0.015, 0.32), (0.44, 1.275, 0.0, 0.0, 0.33), (1.13, 1.275, 0.0, 0.0, 0.33),
         (1.19, 1.273, 0.005, 0.0, 0.33), (2.56, 1.245, 0.08, 0.03, 0.31), (2.78, 1.232, 0.14, 0.05, 0.29), (2.92, 1.205, 0.22, 0.09, 0.27),
         (3.02, 1.150, 0.32, 0.14, 0.25), (3.08, 1.060, 0.43, 0.20, 0.23), (3.11, 0.930, 0.55, 0.27, 0.20)]
Y_ROOF = RINGS[-1][0]
Y_BELT0, Y_BELT1, Y_WIN1, Y_HEAD1 = 1.13, 1.18, 2.56, 2.80          # white belt line, top of the windows, top of the navy header
# the saloon (S0007 08): a hollow body with a WALL thick shell, a floor, a ceiling, glazed openings, seats on the floor and on the wheel housings
WALL = 0.045
Y_FLOOR, Y_CEIL = 0.36, 2.66                  # low floor and ceiling above the road
Y_GL0, Y_GL1 = Y_BELT1 + 0.05, Y_WIN1 - 0.05  # the open glass of the side windows (the frit borders stay paint)
HOUSE_TOP, POD_TOP, POD_LEN = 1.16, 0.75, 0.95     # wheel housing tops (seats sit on them), the raised rear platform over the engine
SEAT_PITCH = 0.80


def ring_at(y):
    """Interpolated ring (half width, front setback, rear setback, radius) at height y."""
    for a, b in zip(RINGS, RINGS[1:]):
        if a[0] <= y <= b[0]:
            t = (y - a[0]) / (b[0] - a[0]); return tuple(a[i] + (b[i] - a[i]) * t for i in range(1, 5))
    r = RINGS[0] if y < RINGS[0][0] else RINGS[-1]; return r[1:]


# ------------------------------------------------------------------ mesh builder (game coordinates, a class per face)
CLASSES = ['paint', 'roof', 'joint', 'dark', 'bellows', 'tyre', 'rim', 'mirror', 'cabin', 'ceil', 'floor', 'seat', 'shell', 'pole', 'dash', 'glass']
INTERIOR = {'cabin', 'ceil', 'floor', 'seat', 'shell', 'pole', 'dash'}     # dropped from LOD1 (Low): its glass is opaque
class Mesh:
    def __init__(self): self.v = []; self.f = []; self.c = []
    def V(self, p): self.v.append(tuple(p)); return len(self.v) - 1
    def face(self, idx, cls): self.f.append(list(idx)); self.c.append(CLASSES.index(cls))
    def poly(self, pts, cls): self.face([self.V(p) for p in pts], cls)
    def loft(self, rings, cls, cap0=False, cap1=False, cls_cap=None):
        """Rings of equal vertex count, in order; quads between them, optional n-gon caps."""
        idx = [[self.V(p) for p in r] for r in rings]; n = len(rings[0])
        for a, b in zip(idx, idx[1:]):
            for k in range(n): self.face([a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]], cls)
        if cap0: self.face(idx[0][::-1], cls_cap or cls)
        if cap1: self.face(idx[-1], cls_cap or cls)
        return idx
    def lathe_x(self, prof, n, cls_of, x0=0.0):
        """Surface of revolution about the x axis: profile [(x, r)], n segments; cls_of(i) = class of the band between profile points i and i+1."""
        rings = []
        for x, r in prof:
            rings.append([self.V((x0 + x, r * math.cos(2 * PI * k / n), r * math.sin(2 * PI * k / n))) if r > 1e-5 else self.V((x0 + x, 0, 0)) for k in range(n)])
        for i in range(len(prof) - 1):
            a, b = rings[i], rings[i + 1]
            for k in range(n):
                q = [a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]]
                q = [v for j, v in enumerate(q) if v not in q[:j]]
                if len(q) >= 3: self.face(q[::-1] if prof[i + 1][0] < prof[i][0] else q, cls_of(i))
    def tube(self, pts, r, cls, n=6):
        """Round bar through a polyline of points."""
        rings = []
        for i, p in enumerate(pts):
            p = Vector(p); d = (Vector(pts[min(i + 1, len(pts) - 1)]) - Vector(pts[max(i - 1, 0)])).normalized()
            u = Vector((0, 1, 0)) if abs(d.y) < 0.9 else Vector((1, 0, 0)); s = d.cross(u).normalized(); u = s.cross(d).normalized()
            rings.append([p + (s * math.cos(2 * PI * k / n) + u * math.sin(2 * PI * k / n)) * r for k in range(n)])
        self.loft(rings, cls, True, True)
    def box(self, x0, x1, y0, y1, z0, z1, cls):
        r0 = [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)]; r1 = [(x, y1, z) for x, _, z in r0]
        self.loft([r0, r1], cls, True, True)
    def object(self, name):
        me = bpy.data.meshes.new(name)
        me.from_pydata([(x, -z, y) for x, y, z in self.v], [], self.f)
        a = me.attributes.new('cls', 'INT', 'FACE'); a.data.foreach_set('value', self.c)
        me.validate(); me.update()
        o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
        return o


def orient(o, away):
    """Open surfaces (wheel, bellows): turn every face so its normal points away from `away(centre)` (a point, Blender frame); the game culls back faces."""
    bm = bmesh.new(); bm.from_mesh(o.data)
    flip = [f for f in bm.faces if f.normal.dot(f.calc_center_median() - away(f.calc_center_median())) < 0]
    bmesh.ops.reverse_faces(bm, faces=flip); bm.to_mesh(o.data); bm.free(); return o


def rrect_plan(hw, zf, zr, rf, rr, seg=5):
    """Rounded rectangle in plan (x, z), counter-clockwise seen from above, front corners radius rf, rear rr."""
    pts = []
    for cx, cz, r, a0 in ((hw - rf, zf - rf, rf, 0.0), (-hw + rf, zf - rf, rf, PI / 2), (-hw + rr, zr + rr, rr, PI), (hw - rr, zr + rr, rr, 1.5 * PI)):
        for k in range(seg + 1):
            a = a0 + PI / 2 * k / seg; pts.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    return pts


def section(m, zf, zr, front, rear):
    """Body shell between z = zr and zf. `front` / `rear`: 'nose', 'tail' or 'joint' (a flat end with small corners under the bellows)."""
    rings = []
    for y, hw, sf, sr, rad in RINGS:
        f = zf - (sf if front == 'nose' else (sr if front == 'tail' else 0.0)); r_ = zr + (sr if rear == 'tail' else (sf if rear == 'nose' else 0.0))
        rf = rad if front != 'joint' else 0.12; rr = rad if rear != 'joint' else 0.12
        rings.append([(x, y, z) for x, z in rrect_plan(hw, f, r_, rf, rr)])
    m.loft(rings, 'paint', cap0=True, cap1=True)
    m.c[-2] = CLASSES.index('dark')                         # the bottom cap is the dark floor pan; the top cap is the roof (painted from above)


def pod(m, z0, z1, hw, h):
    """Rounded roof cover sitting on the roof (its foot inside the roof)."""
    zc = (z0 + z1) / 2; L = abs(z1 - z0) / 2; rings = []
    for y, k in ((Y_ROOF - 0.05, 1.0), (Y_ROOF + h * 0.55, 1.0), (Y_ROOF + h * 0.88, 0.94), (Y_ROOF + h, 0.84)):
        rings.append([(x, y, z) for x, z in rrect_plan(hw * k, zc + L * k, zc - L * k, 0.35 * k, 0.35 * k, 3)])
    m.loft(rings, 'roof', cap1=True)


def mirrors(m, zf):
    """Black 'ram horn' mirror arms at both front corners: up from the roof edge, forward and down to a mirror head at eye height."""
    for s in (1, -1):
        pts = [(s * 1.10, 3.00, zf - 0.45), (s * 1.24, 3.06, zf - 0.22), (s * 1.34, 3.03, zf + 0.06), (s * 1.42, 2.90, zf + 0.28), (s * 1.47, 2.66, zf + 0.40), (s * 1.49, 2.40, zf + 0.43)]
        m.tube(pts, 0.035, 'mirror', 6)
        x = s * 1.49; m.box(x - 0.11, x + 0.11, 2.04, 2.42, zf + 0.39, zf + 0.46, 'mirror')


def wells(cut, axles):
    """Wheel wells: cylinders across the sides (classes 'dark': the inner walls of the wells)."""
    for z, kind in axles:
        r = 0.60 if kind == 1 else 0.62
        for s in (1, -1):
            x0, x1 = (0.86, 1.45) if s > 0 else (-1.45, -0.86)
            n = 24; ra = [(x0, Y_AXLE + r * math.sin(2 * PI * k / n), z + r * math.cos(2 * PI * k / n)) for k in range(n)]
            rb = [(x1, y, zz) for _, y, zz in ra]
            cut.loft([ra, rb], 'dark', True, True)


def door_cuts(cut, doors):
    """Doors stand 2.5 cm in from the body side: a real outline in the silhouette and in the baked occlusion."""
    for z0, z1 in doors:
        a, b = min(z0, z1), max(z0, z1)
        cut.box(-1.40, -W + 0.025, 0.31, Y_WIN1 + 0.02, a, b, 'paint')


def side_panes(zf, zr, front, rear, doors, right):
    """Side window panes (z0, z1): the glazing band split into panes about 1.45 m long, 8 cm pillars between them, broken by the doors (right side)."""
    z_lo, z_hi = zr + (0.6 if rear != 'joint' else 0.25), zf - (0.9 if front == 'nose' else 0.25)
    runs, a = [], z_lo
    for c0, c1 in sorted((min(d) - 0.1, max(d) + 0.1) for d in doors) if right else []:
        if c1 < z_lo or c0 > z_hi: continue
        if c0 > a: runs.append((a, c0))
        a = max(a, c1)
    if z_hi > a: runs.append((a, z_hi))
    panes = []
    for a, b in runs:
        n = max(1, int(round((b - a) / 1.45)))
        for k in range(n):
            p0, p1 = a + (b - a) * k / n + 0.04, a + (b - a) * (k + 1) / n - 0.04
            if p1 - p0 > 0.35: panes.append((p0, p1))
    return panes


def door_panes(doors):
    """Glass of the two door leaves (z0, z1) per door: a 8 cm frame round each leaf, a rubber seam in the middle."""
    out = []
    for z0, z1 in doors:
        a, b = min(z0, z1), max(z0, z1); mid = (a + b) / 2
        out += [(a + 0.08, mid - 0.05), (mid + 0.05, b - 0.08)]
    return out
Y_DOOR_GL = (0.62, 2.44)


def end_z(zend, y, x, kind):
    """z of the body surface at the nose (kind 'nose', zend = zf) or the tail ('tail', zend = zr) at height y and across position x."""
    hw, sf, sr, rad = ring_at(y)
    cx = hw - rad; inset = rad - math.sqrt(max(rad * rad - (abs(x) - cx) ** 2, 0.0)) if abs(x) > cx else 0.0
    return zend - sf - inset if kind == 'nose' else zend + sr + inset


def cavity(name, zf, zr, front, rear, axles):
    """The saloon volume (to subtract from the body): the body rings inset by WALL from the floor to the ceiling, less the wheel housings,
    the raised rear platform and the dashboard (those stay solid)."""
    m = Mesh(); rings = []
    for y in (Y_FLOOR, 1.19, 2.56, Y_CEIL):
        hw, sf, sr, rad = ring_at(y)
        f = zf - (sf + WALL if front == 'nose' else WALL); r_ = zr + (sr + WALL if rear == 'tail' else WALL)
        rf = max(rad - WALL, 0.06) if front == 'nose' else 0.08; rr = max(rad - WALL, 0.06) if rear == 'tail' else 0.08
        rings.append([(x, y, z) for x, z in rrect_plan(hw - WALL, f, r_, rf, rr, 3)])
    m.loft(rings, 'cabin', cap0=True, cap1=True)
    m.c[-2] = CLASSES.index('floor'); m.c[-1] = CLASSES.index('ceil')
    co = m.object(name + '_cav')
    n = Mesh()
    for z, kind in axles:
        for s in (1, -1): n.box(*sorted((s * 0.30, s * 1.6)), -0.2, HOUSE_TOP, z - 0.80, z + 0.80, 'shell')
    if rear == 'tail': n.box(-1.6, 1.6, -0.2, POD_TOP, zr - 0.5, zr + WALL + POD_LEN, 'shell')
    if front == 'nose': n.box(-0.6, 1.6, -0.2, 1.0, zf - 0.80, zf + 0.5, 'dash')
    no = n.object(name + '_notch')
    boolean(co, no, 'DIFFERENCE', False); evaluated_copy(co); bpy.data.objects.remove(no)
    return co


def tunnels(t, zf, zr, front, rear, doors):
    """Window openings through the shell into the saloon: side panes both sides, the door leaves, the windscreen, the rear window. Walls 'dark'."""
    for s in (1, -1):
        for p0, p1 in side_panes(zf, zr, front, rear, doors, s < 0):
            t.box(*sorted((s * (W - 0.2), s * (W + 0.3))), Y_GL0, Y_GL1, p0, p1, 'dark')
    for p0, p1 in door_panes(doors): t.box(-1.5, -1.0, *Y_DOOR_GL, p0, p1, 'dark')
    if front == 'nose': t.box(-1.06, 1.06, 1.02, 2.53, zf - 0.6, zf + 0.5, 'dark')
    if rear == 'tail': t.box(-1.04, 1.04, 1.45, 2.58, zr - 0.5, zr + 0.6, 'dark')


def glazing(g, zf, zr, front, rear, doors):
    """Glass panes 1.2 cm inside the outer surface, a little larger than the openings (the edges hide in the shell)."""
    for s in (1, -1):
        for p0, p1 in side_panes(zf, zr, front, rear, doors, s < 0):
            y0, y1 = Y_GL0 - 0.02, Y_GL1 + 0.02; x0, x1 = s * (ring_at(y0)[0] - 0.012), s * (ring_at(y1)[0] - 0.012)
            g.poly([(x0, y0, p0 - 0.02), (x0, y0, p1 + 0.02), (x1, y1, p1 + 0.02), (x1, y1, p0 - 0.02)], 'glass')
    for p0, p1 in door_panes(doors):
        y0, y1 = Y_DOOR_GL[0] - 0.02, Y_DOOR_GL[1] + 0.02
        g.poly([(-1.24, y0, p0 - 0.02), (-1.24, y0, p1 + 0.02), (-1.24, y1, p1 + 0.02), (-1.24, y1, p0 - 0.02)], 'glass')
    def curved(zend, kind, xm, ys):
        xs = [-xm, -0.5 * (xm + 0.945), -0.945, 0.945, 0.5 * (xm + 0.945), xm]           # flat between the corner arcs (body half width less the radius)
        grid = [[(x, y, end_z(zend, y, x, kind) + (-0.012 if kind == 'nose' else 0.012)) for x in xs] for y in ys]
        for a, b in zip(grid, grid[1:]):
            for k in range(len(xs) - 1): g.poly([a[k], a[k + 1], b[k + 1], b[k]], 'glass')
    if front == 'nose': curved(zf, 'nose', 1.08, (1.00, 1.19, 2.55))
    if rear == 'tail': curved(zr, 'tail', 1.06, (1.43, 2.60))


def displays(g, key, zf, zr, front, rear, doors):
    """The side destination display and the rear route number now stand behind the glass: flat painted panels inside."""
    if key in DEST:
        z0 = doors[0][0] - 0.95; x = -(ring_at(2.27)[0] - 0.07)
        g.poly([(x, 2.10, z0 - 0.02), (x, 2.10, z0 + 0.82), (x, 2.44, z0 + 0.82), (x, 2.44, z0 - 0.02)], 'paint')
    if rear == 'tail':
        z = zr + ring_at(2.42)[2] + 0.07
        g.poly([(-0.32, 2.28, z), (0.32, 2.28, z), (0.32, 2.56, z), (-0.32, 2.56, z)], 'paint')


def seat_layout(zf, zr, front, rear, axles, doors):
    """Seats of a section in the bus frame: [x, y, z, rot] per seat (x, z: the middle of the cushion, y: its surface, rot: facing, 0 = forward +z),
    and standing places by the doors [x, y, z]. Double seats in rows along both walls (an aisle of 0.54 m), none beside a door or in the cab,
    a double seat on each wheel housing, a bench of five on the rear platform."""
    seats, rows = [], []                                   # rows: (side, z of the cushion middle, y of the cushion, on a housing)
    z_back = zr + (ring_at(Y_FLOOR)[2] + WALL if rear == 'tail' else WALL)
    a0 = z_back + POD_LEN if rear == 'tail' else z_back + 0.6
    b0 = zf - 2.0 if front == 'nose' else zf - WALL - 0.6
    for s in (1, -1):
        block = [(z - 0.80, z + 0.80) for z, _ in axles] + ([(min(d) - 0.2, max(d) + 0.2) for d in doors] if s < 0 else [])
        runs, a = [], a0
        for c0, c1 in sorted(block):
            if c1 < a0 or c0 > b0: continue
            if c0 > a: runs.append((a, c0))
            a = max(a, c1)
        if b0 > a: runs.append((a, b0))
        for a, b in runs:
            z = a + 0.30
            while z + 0.42 <= b: rows.append((s, z, 0.80, False)); z += SEAT_PITCH
        for z, _ in axles:
            if a0 - 0.5 < z < b0 - 0.2: rows.append((s, z, HOUSE_TOP + 0.08, True))
    for s, z, y, _ in rows:
        for x in (0.49, 0.93): seats.append([round(s * x, 3), y, round(z - 0.03, 3), 0.0])
    bench = []
    if rear == 'tail':
        for x in (-0.8, -0.4, 0.0, 0.4, 0.8): bench.append([x, POD_TOP + 0.45, round(z_back + 0.33, 3), 0.0])
    stand = []
    for d in doors:
        zc = (d[0] + d[1]) / 2
        for dz in (-0.35, 0.35): stand.append([-0.62, Y_FLOOR, round(zc + dz, 3)])
    return rows, seats + bench, stand, z_back


def interior(m, zf, zr, front, rear, axles, doors, rows, z_back):
    """Seats (blue cushion and backrest, a grey leg at the aisle), the rear bench, the driver's seat and cab screen, yellow grab poles and rails."""
    def seat(x0, x1, y, z, h=0.60):
        """A seat in one piece: the L of cushion and backrest in side view, extruded across (wall-hung, no legs)."""
        prof = [(y - 0.07, z + 0.20), (y, z + 0.20), (y, z - 0.24), (y + h, z - 0.24), (y + h, z - 0.30), (y - 0.07, z - 0.30)]
        m.loft([[(x0, a, b) for a, b in prof], [(x1, a, b) for a, b in prof]], 'seat', True, True)
    for s, z, y, housing in rows: seat(*sorted((s * 0.27, s * 1.15)), y, z)
    if rear == 'tail':
        seat(-1.0, 1.0, POD_TOP + 0.45, z_back + 0.36)
        m.box(-1.0, 1.0, POD_TOP, POD_TOP + 0.38, z_back + 0.32, z_back + 0.52, 'shell')
    if front == 'nose':
        seat(0.38, 0.86, 0.90, zf - 1.22, 0.70)
        m.box(0.15, 1.18, Y_FLOOR, 1.62, zf - 1.80, zf - 1.75, 'shell')
        m.tube([(0.62, 1.05, zf - 0.90), (0.62, 1.07, zf - 0.93)], 0.16, 'dash', 8)          # steering wheel (a flat disc)
    rail0 = z_back + (POD_LEN if rear == 'tail' else 0.4); rail1 = zf - (1.9 if front == 'nose' else WALL + 0.4)
    for s in (1, -1): m.tube([(s * 0.42, 2.30, rail0), (s * 0.42, 2.30, rail1)], 0.018, 'pole', 4)
    for k, (s, z, y, housing) in enumerate(rows):
        if not housing and k % 2 == 1: m.tube([(s * 0.26, Y_FLOOR, z + 0.26), (s * 0.26, 2.31, z + 0.26)], 0.02, 'pole', 4)
    for d in doors:
        for zz in (min(d) - 0.06, max(d) + 0.06): m.tube([(-1.10, Y_FLOOR, zz), (-1.10, 2.31, zz)], 0.02, 'pole', 4)


def build_section(name, zf, zr, front, rear, axles, doors, pods, mirror_zf=None):
    m = Mesh(); section(m, zf, zr, front, rear)
    o = m.object(name)
    cut = Mesh(); wells(cut, axles); door_cuts(cut, doors)
    co = cut.object(name + '_cut')
    boolean(o, co, 'DIFFERENCE', False); evaluated_copy(o); bpy.data.objects.remove(co)
    cav = cavity(name, zf, zr, front, rear, axles)
    boolean(o, cav, 'DIFFERENCE', False); evaluated_copy(o); bpy.data.objects.remove(cav)
    tun = Mesh(); tunnels(tun, zf, zr, front, rear, doors); to = tun.object(name + '_win')
    boolean(o, to, 'DIFFERENCE', False); evaluated_copy(o); bpy.data.objects.remove(to)
    extra = Mesh()
    for p in pods: pod(extra, *p)
    if mirror_zf is not None: mirrors(extra, mirror_zf)
    # a dark rubber lip around each wheel well, 3 cm proud of the side: the arch reads as an edge
    for z, kind in axles:
        r = (0.60 if kind == 1 else 0.62) - 0.004
        for s in (1, -1):
            n = 14; arc = [(Y_AXLE + r * math.sin(PI * k / n), z + r * math.cos(PI * k / n)) for k in range(n + 1)]
            arc = [(y, zz) for y, zz in arc if y > 0.33]
            x_out, x_in = s * (W + 0.012), s * (W - 0.02)
            for (y0, z0), (y1, z1) in zip(arc, arc[1:]):
                d = Vector((0, y1 - y0, z1 - z0)).normalized(); nrm = Vector((0, d.z, -d.y)) * -1          # outward from the wheel centre
                t = 0.045
                q0 = [(x_in, y0, z0), (x_out, y0, z0), (x_out, y1, z1), (x_in, y1, z1)]
                q1 = [(x, y + nrm.y * t, zz + nrm.z * t) for x, y, zz in q0]
                extra.loft([[q0[0], q0[1], q1[1], q1[0]], [q0[3], q0[2], q1[2], q1[3]]], 'dark', True, True)
    rows, seats, stand, z_back = seat_layout(zf, zr, front, rear, axles, doors)
    interior(extra, zf, zr, front, rear, axles, doors, rows, z_back)
    eo = extra.object(name + '_extra')
    g = Mesh(); glazing(g, zf, zr, front, rear, doors); displays(g, name, zf, zr, front, rear, doors)
    zc = (zf + zr) / 2
    go = orient(g.object(name + '_glass'), lambda c: Vector((0, -zc, 1.7)))
    bpy.ops.object.select_all(action='DESELECT')
    for x in (eo, go, o): x.select_set(True)
    bpy.context.view_layer.objects.active = o; bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o['seats'] = json.dumps({'seats': seats, 'stand': stand})
    return o


def build_bellows(name):
    """Accordion bellows: 7 folds over 0.9 m, rounded-rectangle section a little inside the body."""
    m = Mesh(); rings = []; n = 14
    for k in range(n + 1):
        z = -0.45 + 0.9 * k / n; ins = 0.0 if k % 2 == 0 else 0.05
        hw, y0, y1, r = 1.20 - ins, 0.40 + ins, 3.02 - ins, 0.28
        pts = []
        for cx, cy, a0 in ((hw - r, y1 - r, 0.0), (-hw + r, y1 - r, PI / 2), (-hw + r, y0 + r, PI), (hw - r, y0 + r, 1.5 * PI)):
            for j in range(4): a = a0 + PI / 2 * j / 3; pts.append((cx + r * math.cos(a), cy + r * math.sin(a), z))
        rings.append(pts)
    m.loft(rings, 'bellows')
    return orient(m.object(name), lambda c: Vector((0, c.y, 1.7)))


def build_wheel(name, width):
    """Tyre (rounded shoulders) and a silver steel rim with a dished centre and a hub; outer face toward +x."""
    m = Mesh(); hw = width / 2
    tyre = [(-hw + 0.02, 0.30), (-hw, 0.40), (-hw + 0.03, 0.48), (-hw + 0.08, R_WHEEL), (hw - 0.08, R_WHEEL), (hw - 0.03, 0.48), (hw, 0.40), (hw - 0.02, 0.30)]
    m.lathe_x(tyre, 16, lambda i: 'tyre')
    rim = [(hw - 0.02, 0.30), (hw - 0.065, 0.27), (hw - 0.09, 0.17), (hw - 0.05, 0.08), (hw - 0.045, 0.0)]
    m.lathe_x(rim, 16, lambda i: 'rim')
    m.lathe_x([(-hw + 0.02, 0.0), (-hw + 0.02, 0.30)], 16, lambda i: 'dark')
    return orient(m.object(name), lambda c: Vector((0, 0, 0)))


# ------------------------------------------------------------------ livery canvases (numpy, world units on the surface)
def text_mask(s, px_h=160):
    """Render `s` in Blender's default font to a mask. Returns (mask, font units per pixel); baseline at row int(0.25 / fu_per_px) from the bottom."""
    sc = bpy.context.scene
    cu = bpy.data.curves.new('txt', 'FONT'); cu.body = s; cu.align_x = 'CENTER'; cu.align_y = 'BOTTOM_BASELINE'; cu.size = 1.0
    ob = bpy.data.objects.new('txt', cu); sc.collection.objects.link(ob); ob.location = (0, 0, -500)          # far below the bus parts (they would hide the text)
    mat = bpy.data.materials.new('txtm'); mat.use_nodes = True; nt = mat.node_tree
    for nd in list(nt.nodes): nt.nodes.remove(nd)
    e = nt.nodes.new('ShaderNodeEmission'); o_ = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], o_.inputs[0]); e.inputs[0].default_value = (1, 1, 1, 1)
    cu.materials.append(mat)
    bpy.context.view_layer.update()
    xs = [v[0] for v in ob.bound_box]; w = (max(xs) - min(xs)) + 0.2; h = 1.25
    cam = bpy.data.objects.new('tcam', bpy.data.cameras.new('tcam')); sc.collection.objects.link(cam)
    cam.data.type = 'ORTHO'; cam.data.sensor_fit = 'VERTICAL'; cam.data.ortho_scale = h; cam.location = ((max(xs) + min(xs)) / 2, -0.25 + h / 2, -495); cam.rotation_euler = (0, 0, 0); cam.data.clip_end = 20
    sc.camera = cam
    if not sc.world: sc.world = bpy.data.worlds.new('tw')
    sc.world.use_nodes = True; sc.world.node_tree.nodes['Background'].inputs['Color'].default_value = (0, 0, 0, 1)
    sc.render.engine = 'BLENDER_EEVEE'; sc.view_settings.view_transform = 'Standard'
    sc.render.resolution_x = int(round(px_h * w / h)); sc.render.resolution_y = px_h; sc.render.resolution_percentage = 100
    path = os.path.join(WORK, 'txt.png'); sc.render.filepath = path; sc.render.image_settings.file_format = 'PNG'
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(path); a = np.array(im.pixels[:], dtype=np.float32).reshape(im.size[1], im.size[0], 4)[..., 0]
    bpy.data.images.remove(im); bpy.data.objects.remove(ob); bpy.data.objects.remove(cam)
    return np.clip(a, 0, 1), h / px_h


class Canvas:
    """A painted projection: u along one axis of the surface, v up, `ppm` pixels per metre. Row 0 is the bottom (Blender image order)."""
    def __init__(self, u0, u1, v0, v1, ppm, base, rough):
        self.u0, self.v0, self.ppm = u0, v0, ppm
        self.w, self.h = int((u1 - u0) * ppm), int((v1 - v0) * ppm); self.u1 = u0 + self.w / ppm; self.v1 = v0 + self.h / ppm
        self.U = u0 + (np.arange(self.w) + 0.5) / ppm; self.V = v0 + (np.arange(self.h) + 0.5) / ppm
        self.col = np.tile(rgb(base), (self.h, self.w, 1)); self.rough = np.full((self.h, self.w), rough); self.metal = np.zeros((self.h, self.w)); self.emit = np.zeros((self.h, self.w, 3))
    def grid(self): return np.meshgrid(self.U, self.V)
    def paint(self, mask, col=None, rough=None, metal=None, emit=None):
        mask = mask.astype(float)[..., None] if mask.dtype == bool else np.clip(mask, 0, 1)[..., None]
        if col is not None: self.col = self.col * (1 - mask) + rgb(col) * mask
        if rough is not None: self.rough = self.rough * (1 - mask[..., 0]) + rough * mask[..., 0]
        if metal is not None: self.metal = self.metal * (1 - mask[..., 0]) + metal * mask[..., 0]
        if emit is not None: self.emit = self.emit * (1 - mask) + rgb(emit[0]) * emit[1] * mask
    def soft(self, d):                                   # signed distance (negative inside) to a 1.4 px antialiased mask
        return np.clip(0.5 - d * self.ppm / 1.4, 0, 1)
    def rect(self, u0, u1, v0, v1, r=0.0):
        U, V = self.grid(); cu, cv = (u0 + u1) / 2, (v0 + v1) / 2; hu, hv = abs(u1 - u0) / 2, abs(v1 - v0) / 2
        qx, qy = np.abs(U - cu) - hu + r, np.abs(V - cv) - hv + r
        d = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r
        return self.soft(d)
    def circle(self, uc, vc, r):
        U, V = self.grid(); return self.soft(np.hypot(U - uc, V - vc) - r)
    def band(self, lo, hi, v0, v1):
        """Pixels with lo(v) <= u <= hi(v) and v0 <= v <= v1 (lo, hi: functions of v arrays)."""
        U, V = self.grid(); L, H = lo(V), hi(V)
        d = np.maximum(np.maximum(L - U, U - H), np.maximum(v0 - V, V - v1)); return self.soft(d)
    def poly(self, pts):
        U, V = self.grid(); inside = np.zeros(U.shape, bool); n = len(pts)
        for i in range(n):
            (x0, y0), (x1, y1) = pts[i], pts[(i + 1) % n]
            if y0 == y1: continue
            c = ((V >= min(y0, y1)) & (V < max(y0, y1))); xi = x0 + (V - y0) * (x1 - x0) / (y1 - y0)
            inside ^= c & (U < xi)
        return inside
    def text(self, s, uc, vb, cap, col, mirror=False, condense=1.0, emit=None, align='c'):
        """Text with cap height `cap` metres, baseline at v = vb, centred on u = uc (or starting at uc for align 'l')."""
        mask, fu = text_mask(s); scale = cap / 0.72                               # metres per font unit (cap height of the default font ~0.72)
        mh, mw = mask.shape; m_per_px_v = fu * scale; m_per_px_u = fu * scale * condense
        width = mw * m_per_px_u; u_left = uc - width / 2 if align == 'c' else uc; v_bot = vb - 0.25 * scale
        U, V = self.grid()
        ix = ((U - u_left) / m_per_px_u).astype(int); iy = ((V - v_bot) / m_per_px_v).astype(int)
        if mirror: ix = mw - 1 - ix
        ok = (ix >= 0) & (ix < mw) & (iy >= 0) & (iy < mh)
        # supersample a little: average of the mask over the pixel footprint (2 x 2 taps)
        acc = np.zeros(U.shape)
        for du in (-0.25, 0.25):
            for dv in (-0.25, 0.25):
                jx = ((U + du / self.ppm - u_left) / m_per_px_u).astype(int); jy = ((V + dv / self.ppm - v_bot) / m_per_px_v).astype(int)
                if mirror: jx = mw - 1 - jx
                good = (jx >= 0) & (jx < mw) & (jy >= 0) & (jy < mh)
                acc += np.where(good, mask[np.clip(jy, 0, mh - 1), np.clip(jx, 0, mw - 1)], 0) / 4
        self.paint(acc, col, emit=emit)


def zf_at(zf, v):
    """Front of the body at height v (array) in the side projection: the nose leans back toward the roof."""
    return zf - np.interp(v, [r[0] for r in RINGS], [r[2] for r in RINGS])
def zr_at(zr, v): return zr + np.interp(v, [r[0] for r in RINGS], [r[3] for r in RINGS])
def hw_at(v): return np.interp(v, [r[0] for r in RINGS], [r[1] for r in RINGS])
def rad_at(v): return np.interp(v, [r[0] for r in RINGS], [r[4] for r in RINGS])


def paint_side(key, zf, zr, front, rear, axles, doors, right):
    """Side livery of one section (u = z)."""
    cv = Canvas(zr - 0.4, zf + 0.4, 0.25, 3.45, 150, C['blue'], 0.32)
    cv.metal[:] = 0.15
    U, V = cv.grid()
    cv.paint(cv.rect(cv.u0, cv.u1, 0.0, 0.335), C['grey'], 0.7, 0.0)                                         # rubber skirt
    cv.paint(cv.rect(cv.u0, cv.u1, Y_BELT1, Y_WIN1), C['glass'], 0.06, 0.0)                                     # flush glazing band
    cv.paint(cv.rect(cv.u0, cv.u1, Y_WIN1, Y_HEAD1), C['navy'], 0.3, 0.1)                                       # navy header above the windows
    cv.paint(cv.rect(cv.u0, cv.u1, Y_BELT0, Y_BELT1), C['white'], 0.3, 0.05)                                    # white belt line
    # window pillars between the open panes (S0007 08: the panes are real openings with glass, see side_panes): black frit
    panes = side_panes(zf, zr, front, rear, doors, right)
    for (_, a), (b, _) in zip(panes, panes[1:]):
        if b - a < 0.3: cv.paint(cv.rect(a, b, Y_BELT1, Y_WIN1), 0x050608, 0.4)
    cv.paint(cv.rect(cv.u0, cv.u1, Y_BELT1, Y_BELT1 + 0.05), 0x050608, 0.4)                                     # frit along the bottom and top edges of the glass
    cv.paint(cv.rect(cv.u0, cv.u1, Y_WIN1 - 0.05, Y_WIN1), 0x050608, 0.4)
    # doors (right side): glazed leaves to the floor, a rubber seam in the middle and round the edges, a step plate below
    if right:
        for z0, z1 in doors:
            a, b = min(z0, z1), max(z0, z1)
            cv.paint(cv.rect(a - 0.01, b + 0.01, 0.33, Y_WIN1 + 0.02), 0x0a0b0d, 0.5)
            cv.paint(cv.rect(a + 0.05, b - 0.05, 0.42, Y_WIN1 - 0.04), C['glass'], 0.05)
            cv.paint(cv.rect((a + b) / 2 - 0.025, (a + b) / 2 + 0.025, 0.36, Y_WIN1), 0x0a0b0d, 0.5)
            for zz in (a + 0.05, (a + b) / 2 + 0.05):                                                       # handrail glint and the lower panel line
                cv.paint(cv.rect(zz, zz + (b - a) / 2 - 0.12, 1.05, 1.08), 0x5b6066, 0.3, 0.6)
            cv.paint(cv.rect(a + 0.05, b - 0.05, 0.36, 0.42), 0x3b3f44, 0.6, 0.3)
        # side destination display between the front door and the front wheel (front sections only)
        if key in DEST:
            z0 = doors[0][0] - 0.95; ln, dest = DEST[key]
            cv.paint(cv.rect(z0, z0 + 0.8, 2.12, 2.42), 0x060606, 0.2)
            cv.text(ln, z0 + 0.2, 2.20, 0.15, C['orange'], emit=(C['orange'], 1.0))
            cv.text(dest.split(' ')[0][:6], z0 + 0.55, 2.215, 0.07, C['orange'], condense=0.85, emit=(C['orange'], 0.9))
    if front == 'nose':
        # white sweep up the rounded front corner (on the corner arc, 25..60 degrees from the side), bending back along the header at the top
        cv.paint(cv.band(lambda v: zf_at(zf, v) - rad_at(v) + rad_at(v) * math.sin(math.radians(28)), lambda v: zf_at(zf, v) + 0.2, 0.33, Y_ROOF + 0.1), C['white'], 0.3, 0.05)
        cv.paint(cv.band(lambda v: zf_at(zf, v) - rad_at(v) * (1 - math.sin(math.radians(64))), lambda v: zf_at(zf, v) + 0.3, 0.30, Y_ROOF + 0.2), C['black'], 0.15)    # beyond: the black front mask
        cv.paint(cv.band(lambda v: zf_at(zf, v) - 0.95 + (v - Y_HEAD1) * 2.2, lambda v: zf_at(zf, v) - 0.25, Y_HEAD1 - 0.07, Y_HEAD1 + 0.02), C['white'], 0.3, 0.05)
        cv.paint(cv.rect(axles[0][0] + 0.62, zf - 0.20, 0.40, 0.47), C['white'], 0.3, 0.05)                    # white line under the front door
        # fleet number on the navy header behind the front door
        cv.text(FLEET[key], zf - 1.35, Y_WIN1 + 0.06, 0.12, C['white'], mirror=not right)
    if rear == 'tail':
        cv.paint(cv.band(lambda v: zr_at(zr, v) - 0.3, lambda v: zr_at(zr, v) + rad_at(v) * (1 - math.sin(math.radians(45))) - 0.002, 0.30, Y_ROOF + 0.2), C['blue'], 0.32)
        cv.paint(cv.rect(zr - 0.3, zr + 0.6, 0.44, 0.58), 0x8a1410, 0.3, 0.0, emit=(C['red'], 0.25))           # side marker at the rear corner
    if front == 'joint' or rear == 'joint':
        zj = zf if front == 'joint' else zr
        cv.paint(cv.rect(zj - 0.14, zj + 0.14, 0.30, Y_ROOF + 0.2), C['grey'], 0.6)                              # dark frame at the joint end
    # amber side markers along the skirt
    for z in np.arange(zr + 1.5, zf - 1.0, 3.2): cv.paint(cv.rect(z - 0.04, z + 0.04, 0.47, 0.51), C['amber'], 0.3, emit=(C['amber'], 0.35))
    return cv


def paint_front(key, front_kind):
    """Front (u = x): black glazed mask, blue apron with a silver smile, headlight clusters, white corner sweeps, LED destination display, fleet number."""
    cv = Canvas(-1.45, 1.45, 0.25, 3.45, 220, C['black'], 0.18)
    U, V = cv.grid()
    # corner sweeps: white on the corner arc (in front projection: |x| between hw - r + r cos(65) and hw - r + r cos(45))
    lo = lambda v: hw_at(v) - rad_at(v) + rad_at(v) * math.cos(math.radians(64)); hi = lambda v: hw_at(v) + 0.1
    cv.paint(np.maximum(cv.band(lo, hi, 0.33, Y_ROOF + 0.1), cv.band(lambda v: -hi(v), lambda v: -lo(v), 0.33, Y_ROOF + 0.1)), C['white'], 0.3, 0.05)
    cv.paint(np.maximum(cv.band(lambda v: hw_at(v) - rad_at(v) + rad_at(v) * math.cos(math.radians(28)), hi, 0.2, 3.5),
                        cv.band(lambda v: -hi(v), lambda v: -(hw_at(v) - rad_at(v) + rad_at(v) * math.cos(math.radians(28))), 0.2, 3.5)), C['blue'], 0.32)
    # windscreen (glossier than the painted mask) and the display window
    cv.paint(cv.rect(-1.08, 1.08, 1.0, 2.55, 0.08), C['glass'], 0.05)
    cv.paint(cv.rect(-0.98, 0.98, 2.63, 2.90, 0.03), 0x050505, 0.12)
    if key in DEST:
        ln, dest = DEST[key]
        cv.text(ln, -0.83, 2.69, 0.15, C['orange'], emit=(C['orange'], 1.0))
        cv.text(dest, 0.12, 2.69, 0.13, C['orange'], condense=0.78, emit=(C['orange'], 1.0))
    # wipers parked along the bottom of the windscreen
    for x0, x1 in ((-0.95, -0.12), (0.02, 0.85)): cv.paint(cv.poly([(x0, 1.03), (x1, 1.06), (x1, 1.085), (x0, 1.055)]), 0x1c1d1f, 0.6)
    # blue apron with the silver smile: top edge dips from the headlight clusters to the centre
    top = lambda x: 0.64 + 0.10 * np.clip((np.abs(x) - 0.25) / 0.6, 0, 1)
    apron = (V < top(U)) & (np.abs(U) < 1.22)
    cv.paint(apron, C['blue'], 0.32)
    smile = (V < top(U) + 0.035) & (V >= top(U)) & (np.abs(U) < 0.9)
    cv.paint(smile, C['silver'], 0.25, 0.7)
    cv.paint(cv.rect(-1.5, 1.5, 0.25, 0.36), C['grey'], 0.7)                                                    # rubber bumper edge
    cv.paint(cv.rect(-0.55, 0.55, 0.36, 0.42, 0.02), 0x15171a, 0.6)                                               # lower grille slot
    cv.paint(cv.rect(-0.27, 0.27, 0.43, 0.545, 0.012), C['plate'], 0.4)                                           # number plate: a blank plate with dark marks
    cv.paint(cv.rect(-0.25, -0.22, 0.45, 0.525), 0x2350a8, 0.4)
    for k in range(6): cv.paint(cv.rect(-0.17 + k * 0.07, -0.13 + k * 0.07, 0.463, 0.512), 0x2a2a2a, 0.4)
    for s in (1, -1):
        cv.paint(cv.rect(s * 0.79, s * 1.17, 0.45, 0.71, 0.06), C['silver'], 0.25, 0.7)                            # headlight cluster
        cv.paint(cv.rect(s * 0.82, s * 1.14, 0.48, 0.68, 0.05), 0x2b2f35, 0.15, 0.4)
        for xc in (0.91, 1.05):
            cv.paint(cv.circle(s * xc, 0.565, 0.05), 0xd9dde0, 0.1, 0.8, emit=(C['lamp'], 0.85))
        cv.paint(cv.rect(s * 0.84, s * 1.12, 0.645, 0.665), C['lamp'], 0.1, emit=(C['lamp'], 1.0))               # daytime running light strip
        cv.paint(cv.rect(s * 1.07, s * 1.13, 0.49, 0.52), C['amber'], 0.2, emit=(C['amber'], 0.3))
    # fleet number and a small maker badge under the windscreen
    cv.text(FLEET.get(key, ''), 0.38, 0.80, 0.11, C['white'])
    cv.paint(cv.rect(-0.16, 0.04, 0.80, 0.88, 0.04), 0x9aa0a6, 0.3, 0.8); cv.paint(cv.rect(-0.13, 0.01, 0.82, 0.86, 0.03), 0x30343a, 0.3)
    return cv


def paint_rear(key):
    """Rear (u = x, seen from behind, so text is mirrored): blue lower body, black rear window, tail light columns, a route number box."""
    cv = Canvas(-1.45, 1.45, 0.25, 3.45, 160, C['blue'], 0.32)
    cv.paint(cv.rect(-1.5, 1.5, 0.25, 0.40), C['grey'], 0.7)
    cv.paint(cv.rect(-1.06, 1.06, 1.42, 2.62, 0.08), C['glass'], 0.06)
    cv.paint(cv.rect(-1.5, 1.5, 2.62, 2.80), C['navy'], 0.3)
    cv.paint(cv.rect(-0.30, 0.30, 2.30, 2.54, 0.02), 0x050505, 0.12)
    cv.text(DEST.get('b18f' if key == 'b18r' else key, ('19', ''))[0], 0.0, 2.35, 0.15, C['orange'], mirror=True, emit=(C['orange'], 1.0))
    cv.paint(cv.rect(-0.27, 0.27, 0.56, 0.675, 0.012), C['plate'], 0.4)
    for k in range(6): cv.paint(cv.rect(-0.17 + k * 0.07, -0.13 + k * 0.07, 0.59, 0.64), 0x2a2a2a, 0.4)
    # engine grille louvres
    for k in range(5): cv.paint(cv.rect(-0.75, 0.75, 0.80 + k * 0.09, 0.835 + k * 0.09), 0x16406a, 0.5)
    for s in (1, -1):
        cv.paint(cv.rect(s * 0.92, s * 1.20, 0.52, 1.36, 0.05), 0x2a0a08, 0.15)
        cv.paint(cv.rect(s * 0.95, s * 1.17, 0.98, 1.32, 0.04), C['red'], 0.15, emit=(C['red'], 0.55))
        cv.paint(cv.rect(s * 0.95, s * 1.17, 0.77, 0.94, 0.04), C['amber'], 0.15, emit=(C['amber'], 0.25))
        cv.paint(cv.rect(s * 0.95, s * 1.17, 0.56, 0.73, 0.04), 0xe8e8e8, 0.15, emit=(C['lamp'], 0.15))
    return cv


def paint_roof(key, zf, zr, front, rear):
    """Roof seen from above (u = z, v = x): the game camera looks down on it. Blue, the black cap of the front mask over the nose with the white sweep
    along its edge, grey escape hatches, a dirt film along the gutters."""
    cv = Canvas(zr - 0.4, zf + 0.4, -1.45, 1.45, 90, C['blue'], 0.4)
    cv.metal[:] = 0.15
    U, V = cv.grid()
    edge = np.clip((np.abs(V) - 0.95) / 0.3, 0, 1); cv.col *= (1 - 0.12 * edge)[..., None]                        # dirt film toward the gutters
    if front == 'nose':
        cap = zf - 0.55 - 0.30 * (1 - (V / 1.25) ** 2)
        cv.paint(cv.soft(cap - U), C['black'], 0.15)
        cv.paint(cv.soft(np.abs(U - cap + 0.04) - 0.035), C['white'], 0.3, 0.05)
    if front == 'joint' or rear == 'joint':
        zj = zf if front == 'joint' else zr; cv.paint(cv.rect(zj - 0.15, zj + 0.15, -1.5, 1.5), C['grey'], 0.6)
    pods = [p for p in PODS[key]]
    for z in np.linspace(zr + 1.4, zf - 1.6, 3):
        if any(min(a, b) - 0.6 < z < max(a, b) + 0.6 for a, b, _, _ in pods): continue
        cv.paint(cv.rect(z - 0.42, z + 0.42, -0.42, 0.42, 0.04), 0x8f979f, 0.4, 0.3); cv.paint(cv.rect(z - 0.36, z + 0.36, -0.36, 0.36, 0.03), 0x5d6872, 0.35, 0.2)
    return cv


def paint_rim():
    """Steel rim seen from outside (u = z, v = y about the hub): bright rim ring, dished disc with eight hand holes, hub with ten nuts."""
    cv = Canvas(-0.33, 0.33, -0.33, 0.33, 700, C['rim'], 0.35)
    cv.metal[:] = 0.75
    U, V = cv.grid(); R = np.hypot(U, V)
    cv.paint(cv.soft(np.abs(R - 0.225) - 0.06), 0xaab0b6, 0.4, 0.7)
    for k in range(8):
        a = 2 * PI * k / 8; cv.paint(cv.circle(0.205 * math.cos(a), 0.205 * math.sin(a), 0.034), 0x1d1f22, 0.8, 0.0)
    cv.paint(cv.circle(0, 0, 0.11), 0x9aa0a6, 0.35, 0.7); cv.paint(cv.circle(0, 0, 0.05), 0x6d737a, 0.4, 0.6)
    for k in range(10):
        a = 2 * PI * k / 10; cv.paint(cv.circle(0.083 * math.cos(a), 0.083 * math.sin(a), 0.012), 0x50555b, 0.4, 0.7)
    return cv


# ------------------------------------------------------------------ bake materials
def _img(name, arr, colour=True):
    h, w = arr.shape[:2]
    if arr.ndim == 2: arr = np.stack([arr] * 3, -1)
    rgba = np.concatenate([np.clip(arr, 0, 1), np.ones((h, w, 1))], -1)
    im = bpy.data.images.new(name, w, h, alpha=False); im.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
    im.pixels.foreach_set(rgba.astype(np.float32).ravel()); im.pack(); return im

def proj_material(name, cv, axes, offset, mode):
    """Bake source: an emission shader that shows the canvas through a planar projection of the object coordinates.
    axes: game axes of (u, v), e.g. ('z', 'y') for a side; offset = game-space translation of the part in the bake scene; mode col | orm | emit."""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    for nd in list(nt.nodes): nt.nodes.remove(nd)
    out = nt.nodes.new('ShaderNodeOutputMaterial'); em = nt.nodes.new('ShaderNodeEmission'); nt.links.new(em.outputs[0], out.inputs[0])
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Object'], sep.inputs[0])
    # Blender object coordinates (X, Y, Z) = game (x, -z, y); u, v = (game coordinate - part offset - canvas origin) / canvas size
    def lin(src, k, b):
        n1 = nt.nodes.new('ShaderNodeMath'); n1.operation = 'MULTIPLY_ADD'; nt.links.new(src, n1.inputs[0]); n1.inputs[1].default_value = k; n1.inputs[2].default_value = b; return n1.outputs[0]
    SRC = {'x': ('X', 1.0, 0), 'y': ('Z', 1.0, 1), 'z': ('Y', -1.0, 2)}
    def coord(ax, a0, a1):
        sock, sign, i = SRC[ax]; L = a1 - a0; return lin(sep.outputs[sock], sign / L, (-offset[i] - a0) / L)
    u = coord(axes[0], cv.u0, cv.u1); v = coord(axes[1], cv.v0, cv.v1)
    cmb = nt.nodes.new('ShaderNodeCombineXYZ'); nt.links.new(u, cmb.inputs[0]); nt.links.new(v, cmb.inputs[1])
    def tex(im):
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; t.extension = 'EXTEND'; t.interpolation = 'Linear'; nt.links.new(cmb.outputs[0], t.inputs[0]); return t
    if mode == 'col': nt.links.new(tex(cv.im_col).outputs[0], em.inputs['Color'])
    elif mode == 'emit': nt.links.new(tex(cv.im_emit).outputs[0], em.inputs['Color'])
    else: nt.links.new(tex(cv.im_orm).outputs[0], em.inputs['Color'])
    return m

FLAT = {  # class: (colour, roughness, metal, emission)
    'roof': (C['blue'], 0.35, 0.15, 0), 'joint': (C['grey'], 0.6, 0.0, 0), 'dark': (0x17181a, 0.9, 0.0, 0), 'bellows': (C['bellows'], 0.75, 0.0, 0),
    'tyre': (C['tyre'], 0.92, 0.0, 0), 'rim': (C['rim'], 0.35, 0.75, 0), 'mirror': (C['mirror'], 0.35, 0.1, 0),
    # the saloon (S0007 08, after the SOR NB 12 interior photos): light grey walls and ceiling, a grey floor, blue fabric seats on grey legs, yellow poles
    'cabin': (0xb4b3ad, 0.8, 0.0, 0), 'ceil': (0xdcdad3, 0.7, 0.0, 0), 'floor': (0x5c6166, 0.85, 0.0, 0), 'seat': (0x2a4d8c, 0.9, 0.0, 0),
    'shell': (0x80858b, 0.55, 0.0, 0), 'pole': (0xf0c018, 0.35, 0.1, 0), 'dash': (0x26292d, 0.6, 0.0, 0), 'glass': (C['glass'], 0.06, 0.0, 0),
}
def flat_material(name, cls, mode):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    for nd in list(nt.nodes): nt.nodes.remove(nd)
    out = nt.nodes.new('ShaderNodeOutputMaterial'); em = nt.nodes.new('ShaderNodeEmission'); nt.links.new(em.outputs[0], out.inputs[0])
    col, rough, metal, e = FLAT[cls]
    if mode == 'col': em.inputs['Color'].default_value = srgb(col)
    elif mode == 'emit': em.inputs['Color'].default_value = (0, 0, 0, 1)
    else: em.inputs['Color'].default_value = (0.0, rough, metal, 1)
    return m


# ------------------------------------------------------------------ assembly
def main():
    reset()
    t0 = time.time()
    sc = bpy.context.scene
    # parts: (key, object, bake offset in game space)
    b18f = build_section('b18f', B18['front'], B18['joint'], 'nose', 'joint', [a for a in B18['axles'] if a[0] > 0], DOORS['b18f'], PODS['b18f'], B18['front'])
    b18r = build_section('b18r', -B18['joint'], B18['rear'], 'joint', 'tail', [a for a in B18['axles'] if a[0] < 0], DOORS['b18r'], PODS['b18r'])
    bel = build_bellows('bellows')
    b12 = build_section('b12', B12['front'], B12['rear'], 'nose', 'tail', B12['axles'], DOORS['b12'], PODS['b12'], B12['front'])
    wh1 = build_wheel('wheel', 0.29); wh2 = build_wheel('wheel2', 0.56)
    OFF = {'b18f': (0, 0, 0), 'b18r': (0, 0, 0), 'bellows': (0, 0, 0), 'b12': (8.0, 0, 0), 'wheel': (20.0, 0, 0), 'wheel2': (20.0, 0, 4.0)}
    parts = {'b18f': b18f, 'b18r': b18r, 'bellows': bel, 'b12': b12, 'wheel': wh1, 'wheel2': wh2}
    SEATS = {k: json.loads(o['seats']) for k, o in parts.items() if 'seats' in o}
    for k, o in parts.items():
        ox, oy, oz = OFF[k]; o.location = (ox, -oz, oy); o.name = k
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.transform_apply(location=True)
    # canvases per section and view
    cvs = {}
    spec = {'b18f': (B18['front'], B18['joint'], 'nose', 'joint', [a for a in B18['axles'] if a[0] > 0]),
            'b18r': (-B18['joint'], B18['rear'], 'joint', 'tail', [a for a in B18['axles'] if a[0] < 0]),
            'b12': (B12['front'], B12['rear'], 'nose', 'tail', B12['axles'])}
    for key, (zf, zr, fk, rk, ax) in spec.items():
        cvs[(key, 'R')] = paint_side(key, zf, zr, fk, rk, ax, DOORS[key], True)
        cvs[(key, 'L')] = paint_side(key, zf, zr, fk, rk, ax, DOORS[key], False)
        if fk == 'nose': cvs[(key, 'F')] = paint_front(key, fk)
        if rk == 'tail': cvs[(key, 'B')] = paint_rear(key)
        cvs[(key, 'T')] = paint_roof(key, zf, zr, fk, rk)
    cvs[('wheel', 'W')] = cvs[('wheel2', 'W')] = paint_rim()
    log('painted', len(cvs), 'canvases', round(time.time() - t0, 1), 's')
    for (key, view), cv in cvs.items():
        cv.im_col = _img(f'{key}{view}_col', cv.col); cv.im_emit = _img(f'{key}{view}_emit', cv.emit)
        cv.im_orm = _img(f'{key}{view}_orm', np.stack([np.zeros_like(cv.rough), cv.rough, cv.metal], -1), colour=False)
        if '--dump' in argv: cv.im_col.filepath_raw = os.path.join(WORK, f'{key}{view}_col.png'); cv.im_col.file_format = 'PNG'; cv.im_col.save()

    # material slots: per part, the painted faces get the view by normal; slot list = [(kind, key, view|cls)]
    slots = []; slot_of = {}
    def slot(k):
        if k not in slot_of: slot_of[k] = len(slots); slots.append(k)
        return slot_of[k]
    PI_ = CLASSES.index('paint'); RO = CLASSES.index('roof')
    for key, o in parts.items():
        me = o.data; cls = me.attributes['cls'].data; pidx = []
        for p in me.polygons:
            c = CLASSES[cls[p.index].value]; n = p.normal          # Blender frame: game x = X, game z = -Y, game y = Z
            gx, gz, gy = n.x, -n.y, n.z
            if c == 'paint' and key in spec:
                zf, zr, fk, rk, _ = spec[key]
                if abs(gz) > abs(gx) and abs(gz) > abs(gy) * 0.6:
                    view = 'F' if gz > 0 else 'B'
                    if (view == 'F' and fk != 'nose') or (view == 'B' and rk != 'tail'): c = 'joint'; s = slot(('flat', 'joint'))
                    else: s = slot(('proj', key, view))
                elif gy > 0.8: s = slot(('proj', key, 'T'))
                else: s = slot(('proj', key, 'R' if gx < 0 else 'L'))
            elif c == 'paint': s = slot(('flat', 'dark'))
            elif c == 'rim' and gx > 0.5: s = slot(('proj', key, 'W'))
            else: s = slot(('flat', c))
            pidx.append(s)
        o['slot_idx'] = pidx
    for key in spec:                                                     # triangles per class (the budget of the saloon)
        me = parts[key].data; cnt = {}
        for p in me.polygons: c = CLASSES[me.attributes['cls'].data[p.index].value]; cnt[c] = cnt.get(c, 0) + len(p.vertices) - 2
        log('tris by class', key, dict(sorted(cnt.items(), key=lambda kv: -kv[1])))
    # one object: join everything, keep the part as a face attribute
    for i, (key, o) in enumerate(parts.items()):
        me = o.data; a = me.attributes.new('part', 'INT', 'FACE'); a.data.foreach_set('value', [i] * len(me.polygons))
        sa = me.attributes.new('slot', 'INT', 'FACE'); sa.data.foreach_set('value', list(o['slot_idx']))
    # UVs: per slot group a density (px per metre relative): front 1.6, rear 1.1, sides 1.0, roof 0.45, bellows 0.6, wheels 0.7, dark 0.3
    def dens(k):
        if k[0] == 'proj': return {'F': 1.7, 'B': 1.1, 'R': 1.0, 'L': 0.9, 'T': 0.55, 'W': 1.6}[k[2]]
        return {'roof': 0.45, 'joint': 0.25, 'dark': 0.25, 'bellows': 0.55, 'tyre': 0.5, 'rim': 0.8, 'mirror': 0.35, 'cabin': 0.15, 'ceil': 0.12, 'floor': 0.15,
                'seat': 0.2, 'shell': 0.15, 'pole': 0.2, 'dash': 0.15, 'glass': 0.1}[k[1]]
    pieces = []
    for key, o in parts.items():
        for si in sorted(set(o['slot_idx'])):
            bm = bmesh.new(); bm.from_mesh(o.data); lay = bm.faces.layers.int.get('slot')
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[lay] != si], context='FACES')
            me = bpy.data.meshes.new(f'{key}_{si}'); bm.to_mesh(me); bm.free()
            ob = bpy.data.objects.new(f'{key}_{si}', me); sc.collection.objects.link(ob); pieces.append((ob, dens(slots[si])))
        bpy.data.objects.remove(o)
    for ob, d in pieces:
        bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
        ob.data.uv_layers.new(name='atlas')
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(70), island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
        bpy.ops.object.mode_set(mode='OBJECT')
        bm = bmesh.new(); bm.from_mesh(ob.data); uvl = bm.loops.layers.uv['atlas']; wa = ua = 0.0
        for f in bm.faces:
            wa += f.calc_area(); pts = [l[uvl].uv for l in f.loops]
            ua += abs(sum(pts[i].x * pts[(i + 1) % len(pts)].y - pts[(i + 1) % len(pts)].x * pts[i].y for i in range(len(pts)))) / 2
        k = d * math.sqrt(wa / max(ua, 1e-12)) if ua > 0 else 1.0
        for f in bm.faces:
            for l in f.loops: l[uvl].uv *= k
        bm.to_mesh(ob.data); bm.free()
    bpy.ops.object.select_all(action='DESELECT')
    for ob, _ in pieces: ob.select_set(True)
    bpy.context.view_layer.objects.active = pieces[0][0]; bpy.ops.object.join(); J = bpy.context.view_layer.objects.active; J.name = 'bus_all'
    merge_close(J, 0.0004)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(margin=0.004, rotate=True, scale=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    log('joined', len(J.data.polygons), 'faces; slots', len(slots), round(time.time() - t0, 1), 's')

    # bake
    def mats(mode):
        out = []
        for k in slots:
            if k[0] == 'proj': out.append(proj_material(f'{mode}_{k[1]}{k[2]}', cvs[(k[1], k[2])], {'R': 'zy', 'L': 'zy', 'F': 'xy', 'B': 'xy', 'T': 'zx', 'W': 'zy'}[k[2]], OFF[k[1]], mode))
            else: out.append(flat_material(f'{mode}_{k[1]}', k[1], mode))
        return out
    def assign(ms):
        J.data.materials.clear()
        for m in ms: J.data.materials.append(m)
        sl = J.data.attributes['slot'].data
        for p in J.data.polygons: p.material_index = sl[p.index].value
    imgs = make_images(SIZE); imgs['orm'].colorspace_settings.name = 'Non-Color'
    assign(mats('col')); bake(J, imgs['color'], 'EMIT', samples=1)
    # the glass must not shade the saloon: bake the occlusion without it, then put it back
    GL = CLASSES.index('glass')
    G = bpy.data.objects.new('bus_glass_tmp', J.data.copy())
    for ob_, keep in ((G, True), (J, False)):
        bm = bmesh.new(); bm.from_mesh(ob_.data); lay = bm.faces.layers.int.get('cls')
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if (f[lay] == GL) != keep], context='FACES'); bm.to_mesh(ob_.data); bm.free()
    t = time.time(); bake(J, imgs['ao'], 'AO', samples=160); log('baked AO', round(time.time() - t, 1), 's')
    sc.collection.objects.link(G); bpy.ops.object.select_all(action='DESELECT'); G.select_set(True); J.select_set(True)
    bpy.context.view_layer.objects.active = J; bpy.ops.object.join()
    assign(mats('emit')); bake(J, imgs['emit'], 'EMIT', samples=1)
    assign(mats('orm')); bake(J, imgs['orm'], 'EMIT', samples=1)
    finish_images(imgs, ao_in_colour=0.5); save_images(imgs, WORK)
    atlas = _atlas_material('bus_atlas', imgs)
    J.data.materials.clear(); J.data.materials.append(atlas)
    for p in J.data.polygons: p.material_index = 0
    log('baked', round(time.time() - t0, 1), 's')

    # split back into the parts, at their own origins; smooth shading with sharp edges by angle. A section gives three meshes: the body with its
    # saloon (LOD0), its glass (LOD0 only, the see-through material), and the LOD1 source: the body with the glass as opaque atlas faces, no saloon.
    NAMES = {'b18f': 'bus18_front', 'b18r': 'bus18_rear', 'bellows': 'bus18_bellows', 'b12': 'bus12', 'wheel': 'bus_wheel', 'wheel2': 'bus_wheel2'}
    glass_mat = bpy.data.materials.new('bus_glass'); glass_mat.use_nodes = True; gb = glass_mat.node_tree.nodes['Principled BSDF']
    gb.inputs['Base Color'].default_value = srgb(0x1a2630); gb.inputs['Roughness'].default_value = 0.05; gb.inputs['Alpha'].default_value = 0.5
    glass_mat.use_backface_culling = True
    for k, v in (('surface_render_method', 'BLENDED'), ('blend_method', 'BLEND')):
        try: setattr(glass_mat, k, v)
        except Exception: pass
    def mesh_of(bm0, keep, name, mat, twin=False):
        bm = bm0.copy(); lay = bm.faces.layers.int.get('cls')
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(CLASSES[f[lay]])], context='FACES')
        if not bm.faces: bm.free(); return None
        if twin:                                         # the glass seen from inside too (the far side of the bus through the near windows), one draw call:
            dup = bmesh.ops.duplicate(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:])          # equal tint layers blend the same in any order
            bmesh.ops.reverse_faces(bm, faces=[g for g in dup['geom'] if isinstance(g, bmesh.types.BMFace)])
        me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
        for an in ('cls', 'part', 'slot'):
            if an in me.attributes: me.attributes.remove(me.attributes[an])
        me.materials.append(mat)
        ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob)
        for p in me.polygons: p.use_smooth = True
        me.set_sharp_from_angle(angle=math.radians(48))
        return ob
    outs = []
    for i, key in enumerate(parts):
        bm = bmesh.new(); bm.from_mesh(J.data); lay = bm.faces.layers.int.get('part')
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[lay] != i], context='FACES')
        ox, oy, oz = OFF[key]; bmesh.ops.translate(bm, vec=(-ox, oz, -oy), verts=bm.verts)
        nm = NAMES[key]
        body = mesh_of(bm, lambda c: c != 'glass', nm + '_LOD0', atlas)
        glass = mesh_of(bm, lambda c: c == 'glass', nm + '_glass_LOD0', glass_mat, twin=True)
        lodsrc = mesh_of(bm, lambda c: c not in INTERIOR, nm + '_lodsrc', atlas) if glass else None
        bm.free()
        outs.append((key, body, glass, lodsrc))
    bpy.data.objects.remove(J)
    wheels = lambda ax: [[-X_WHEEL[k], Y_AXLE, z, k] for z, k in ax]
    extras = {'b18f': wheels([a for a in B18['axles'] if a[0] > 0]), 'b18r': wheels([a for a in B18['axles'] if a[0] < 0]), 'b12': wheels(B12['axles'])}
    objs = []
    LODS = {'b18f': (8.0, 0.45), 'b18r': (8.0, 0.45), 'b12': (8.0, 0.45), 'bellows': (5.0, 0.35), 'wheel': (10.0, 0.35), 'wheel2': (10.0, 0.35)}
    for key, ob, glass, lodsrc in outs:
        if key in extras: ob['wheels'] = json.dumps(extras[key])
        if key in SEATS: ob['seats'] = json.dumps(SEATS[key])
        pl, col = LODS[key]; lod = make_lod(lodsrc or ob, ob.name.replace('_LOD0', '_LOD1'), pl, col)
        if lodsrc: bpy.data.objects.remove(lodsrc)
        lod.data.name = lod.name
        for k in ('wheels', 'seats'):
            if k in ob: lod[k] = ob[k]
        for p in lod.data.polygons: p.use_smooth = True
        lod.data.set_sharp_from_angle(angle=math.radians(48))
        objs += [ob, lod] + ([glass] if glass else [])
    for o in objs:
        bm = bmesh.new(); bm.from_mesh(o.data)
        bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_area() < 1e-9], context='FACES')
        bm.to_mesh(o.data); bm.free()
        fixed = o.data.validate(verbose=True, clean_customdata=False); log('validate', o.name, 'changed' if fixed else 'clean', tri_count(o), 'tris')
    # the seats for the passenger figures (js/passengers.ts): a JSON next to the model, the same as the `seats` extras of the section nodes
    seats_json = os.path.splitext(OUT)[0] + '-seats.json'
    with open(seats_json, 'w') as fh:
        doc = {'about': 'Seats and standing places of the DPMK buses (scripts/blender/bus.py). Metres, in the frame of each node of buses.glb: '
                        'x across (doors on the right, -x), y up, z forward; bus12 origin on the rear axle, bus18 sections on the joint pivot. '
                        'seats: [x, y, z, rot] = the middle of the cushion, its surface height, facing (radians about y, 0 = forward +z); '
                        'stand: [x, y, z] = standing places on the floor by the doors.'}
        doc.update({NAMES[k]: v for k, v in SEATS.items()})
        fh.write('{\n' + ',\n'.join(f' {json.dumps(k)}: {json.dumps(v)}' for k, v in doc.items()) + '\n}\n')
    log('seats', seats_json, {NAMES[k]: len(v['seats']) for k, v in SEATS.items()})
    tot18 = sum(tri_count(o) for o in objs if o.name in ('bus18_front_LOD0', 'bus18_rear_LOD0', 'bus18_bellows_LOD0', 'bus18_front_glass_LOD0', 'bus18_rear_glass_LOD0')) + 2 * tri_count(bpy.data.objects['bus_wheel_LOD0']) + 4 * tri_count(bpy.data.objects['bus_wheel2_LOD0'])
    tot12 = tri_count(bpy.data.objects['bus12_LOD0']) + tri_count(bpy.data.objects['bus12_glass_LOD0']) + 2 * tri_count(bpy.data.objects['bus_wheel_LOD0']) + 2 * tri_count(bpy.data.objects['bus_wheel2_LOD0'])
    log('LOD0 triangles with wheels: bus18', tot18, 'bus12', tot12)
    l1 = lambda n: tri_count(bpy.data.objects[n])
    log('LOD1 triangles with wheels: bus18', l1('bus18_front_LOD1') + l1('bus18_rear_LOD1') + l1('bus18_bellows_LOD1') + 2 * l1('bus_wheel_LOD1') + 4 * l1('bus_wheel2_LOD1'),
        'bus12', l1('bus12_LOD1') + 2 * l1('bus_wheel_LOD1') + 2 * l1('bus_wheel2_LOD1'))
    export(objs, OUT)
    if PREVIEWS: previews(objs)


def export(objs, path):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    kw = dict(filepath=path, export_format='GLB', use_selection=True, export_apply=False, export_yup=True, export_extras=True,
              export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
              export_draco_position_quantization=14, export_draco_normal_quantization=8, export_draco_texcoord_quantization=12,
              export_image_format='WEBP', export_image_webp_fallback=False, export_image_quality=84,
              export_materials='EXPORT', export_cameras=False, export_lights=False)
    props = bpy.ops.export_scene.gltf.get_rna_type().properties
    bpy.ops.export_scene.gltf(**{k: v for k, v in kw.items() if k in props})
    log('exported', path, os.path.getsize(path) // 1024, 'KB')


# ------------------------------------------------------------------ previews
def place(src, name, mat):
    o = bpy.data.objects.new(name, src.data); bpy.context.scene.collection.objects.link(o); o.matrix_world = mat; return o

def game_matrix(x, z, heading, ox=0.0, oz=0.0):
    """Blender matrix of a part placed at game (x, z) with heading (radians about game y, 0 = +z), after a local game offset (ox, oz)."""
    c, s = math.cos(heading), math.sin(heading)
    gx, gz = x + ox * c + oz * s, z - ox * s + oz * c
    return Matrix.Translation((gx, -gz, 0)) @ Matrix.Rotation(heading, 4, 'Z')

def previews(objs):
    os.makedirs(PREVIEWS, exist_ok=True)
    for o in objs: o.hide_render = True
    O = bpy.data.objects
    shown = []
    # stand-in passengers (preview only; the game draws its own figures from the seats): a torso and a head on every other seat
    fig = bpy.data.meshes.new('fig'); bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0, 0.06, 0.30)) @ Matrix.Diagonal((0.40, 0.24, 0.58, 1)))
    bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=0.11, matrix=Matrix.Translation((0, 0.04, 0.74)))
    bm.to_mesh(fig); bm.free()
    for hexc in (0xb8412e, 0x3b5f3a, 0xd9c7a1, 0x2d3440, 0x7a4b8c):
        fm = bpy.data.materials.new(f'fig{hexc}'); fm.use_nodes = True; fm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = srgb(hexc)
    figmats = [m for m in bpy.data.materials if m.name.startswith('fig')]
    def riders(name, M):
        if 'seats' not in O[name]: return
        for k, (x, y, z, rot) in enumerate(json.loads(O[name]['seats'])['seats']):
            if k % 2: continue
            o = bpy.data.objects.new('rider', fig.copy()); o.data.materials.append(figmats[k // 2 % len(figmats)]); bpy.context.scene.collection.objects.link(o)
            o.matrix_world = M @ Matrix.Translation((x, -z, y)); shown.append(o)
    def show(name, M):
        o = place(O[name], name + '_v', M); shown.append(o)
        g = name.replace('_LOD0', '_glass_LOD0')
        if g in O: shown.append(place(O[g], g + '_v', M))
        riders(name, M)
        return o
    def bus18(x, z, h, bend):
        Mf = game_matrix(x, z, h); f = show('bus18_front_LOD0', Mf); wheels(O['bus18_front_LOD0'], Mf)
        Mb = game_matrix(x, z, h - bend / 2); show('bus18_bellows_LOD0', Mb)
        Mr = game_matrix(x, z, h - bend); show('bus18_rear_LOD0', Mr); wheels(O['bus18_rear_LOD0'], Mr)
    def wheels(sec, M):
        for x, y, z, k in json.loads(sec['wheels']):
            src = O['bus_wheel_LOD0' if k == 1 else 'bus_wheel2_LOD0']
            # right wheel (x < 0): outer face toward -x, so the wheel turns half round; left wheel as built
            shown.append(place(src, 'wr', M @ Matrix.Translation((x, -z, y)) @ Matrix.Rotation(PI, 4, 'Z')))
            shown.append(place(src, 'wl', M @ Matrix.Translation((-x, -z, y))))
    bus18(0, 0, 0, 0)
    M12 = game_matrix(-7.5, 1.5, 0); show('bus12_LOD0', M12); wheels(O['bus12_LOD0'], M12)
    bus18(9.0, 4.0, 0.35, 0.45)                                                       # a bus bending through a turn
    preview_scene([o for o in shown], day=False)
    sc = bpy.context.scene; sc.render.resolution_x, sc.render.resolution_y = 1400, 900
    V = {
        'front34': ((-9.5, 1.7, 21.0), (0.0, 1.5, 6.0), 32),          # like the developer's photo: the front and the door side
        'side': ((-26.0, 1.6, 1.0), (0.0, 1.5, 1.0), 40),
        'rear34': ((8.0, 2.5, -20.0), (2.0, 1.4, -4.0), 32),
        'solo': ((-17.5, 2.2, 17.0), (-7.5, 1.4, 4.0), 35),
        'game': ((-38.0, 34.0, 40.0), (2.0, 0.0, 2.0), 45),            # the in-game camera: about 60 m away, looking down
        'bend': ((26.0, 18.0, 16.0), (8.0, 0.5, 2.0), 35),
        'front': ((0.0, 1.8, 26.0), (0.0, 1.6, 0.0), 50),
        'nose': ((-7.0, 8.0, 17.0), (0.0, 2.2, 7.5), 45),
        'window': ((-6.0, 2.4, 5.0), (0.0, 1.4, 3.0), 35),             # close: the saloon through the door-side windows
        'windscreen': ((-1.5, 2.3, 16.0), (0.0, 1.5, 7.0), 40),
    }
    for k, (eye, tgt, lens) in V.items(): render_view(os.path.join(PREVIEWS, f'bus-{k}.png'), eye, tgt, lens)
    # LOD1 at the game distance
    for o in shown:
        if '_glass_' in o.data.name or o.name.startswith('rider'): o.hide_render = True
        elif o.data.name.endswith('_LOD0') and o.data.name.replace('_LOD0', '_LOD1') in O: o.data = O[o.data.name.replace('_LOD0', '_LOD1')].data
    render_view(os.path.join(PREVIEWS, 'bus-game-lod1.png'), *V['game'])
    if COMPARE: compare(os.path.join(PREVIEWS, 'bus-front34.png'), COMPARE, os.path.join(PREVIEWS, 'bus-compare.png'))

def compare(render, photo, out):
    """Photo and render side by side, both scaled to 600 px height."""
    def load(p):
        im = bpy.data.images.load(p); a = np.array(im.pixels[:], dtype=np.float32).reshape(im.size[1], im.size[0], 4); bpy.data.images.remove(im); return a
    def fit(a, h):
        H, Wd = a.shape[:2]; w = int(Wd * h / H); yi = (np.arange(h) * H / h).astype(int); xi = (np.arange(w) * Wd / w).astype(int); return a[yi][:, xi]
    A, B = fit(load(photo), 600), fit(load(render), 600)
    out_a = np.concatenate([A, np.ones((600, 12, 4), np.float32), B], 1)
    im = bpy.data.images.new('cmp', out_a.shape[1], out_a.shape[0], alpha=True); im.pixels.foreach_set(out_a.ravel()); im.filepath_raw = out; im.file_format = 'PNG'; im.save()
    log('compare', out)

main()

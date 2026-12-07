"""Kosice tram (DPMK Vario LF2+): two articulated sections and a single-arm pantograph, with a seen-through interior.

Run: Blender -b --factory-startup -P scripts/blender/tram.py -- assets/levels/kosice/tram.glb [--previews <dir>]
Game coordinates (x across, y up, z forward). Each section's origin is the midpoint of its two pivots (bogie or joint), so the game
places it on the chord between them; the pantograph's origin is its foot on the roof.
"""
import os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
import numpy as np
from mathutils import Vector
from lib import reset, cli, log, srgb, export_glb, preview_scene, render_view

PI = math.pi
LEN = 26.6                      # nose to tail
JOINT = 15.8                    # articulation (distance from the nose)
FRONT_END, REAR_START = 15.4, 16.2
PIVOTS = {'front': (3.0, JOINT), 'rear': (JOINT, 24.4)}
DOORS = [(3.05, 4.35), (11.65, 12.95), (18.95, 20.25), (24.3, 25.6)]
DOOR_SIDE = -1                  # doors on the right of the direction of travel (+z forward, so right is -x)
PAN_D = 6.3                     # pantograph base centre
ROOF_Y = 3.47
PAN_TOP = 2.42                  # contact strip above the roof when the wire is at its nominal height
W_OUT, W_GLASS, W_IN = 1.245, 1.215, 1.17
Y_FLOOR, Y_WIN0, Y_WIN1, Y_CEIL = 0.36, 1.02, 2.62, 2.6
NOSE_R = 0.55

LOW = [(1.16, 0.28), (1.22, 0.34), (1.24, 0.5), (W_OUT, 0.62), (W_OUT, Y_WIN0)]
UP = [(W_OUT, Y_WIN1), (1.225, 2.95), (1.19, 3.15), (1.10, 3.32), (0.92, 3.42), (0.6, 3.46), (0.0, ROOF_Y)]
NOSE = [(1.16, 0.28), (1.22, 0.34), (1.24, 0.5), (W_OUT, 0.62), (W_OUT, 0.95), (W_OUT, 1.13), (W_OUT, 1.36), (W_OUT, 2.0), (W_OUT, 2.62),
        (1.225, 2.95), (1.19, 3.15), (1.10, 3.32), (0.92, 3.42), (0.6, 3.46)]

BLUE, YELLOW, WHITE = 0x2a96d6, 0xf6c400, 0xf2f2ee
SW = {  # swatch: (colour, emission colour, emission strength)
    'blue': (BLUE, 0, 0), 'black': (0x17191b, 0, 0), 'rubber': (0x2a2c2e, 0, 0), 'bellows': (0x55585b, 0, 0), 'under': (0x222324, 0, 0),
    'wheel': (0x3a3b3d, 0, 0), 'steel': (0x8d9296, 0, 0), 'pan': (0xf0a51c, 0, 0), 'insul': (0xb9bdb8, 0, 0), 'carbon': (0x2b2b2b, 0, 0),
    'floor': (0x4c5156, 0x6a6458, 0.5), 'wall': (0xd9dad4, 0xf0e6d0, 0.6), 'ceil': (0xe9e9e4, 0xfff2da, 0.85), 'light': (0xfff4dc, 0xfff0d0, 1.0),
    'seat': (0x2b5ea6, 0x3a6cb0, 0.55), 'shell': (0xb8bdc2, 0xd8d4cc, 0.5), 'pole': (0xf2c21a, 0xf2c21a, 0.6), 'console': (0x2e3135, 0x2e3135, 0.2),
    'cabwall': (0x8c9197, 0xa8a49a, 0.45), 'mirror': (0x1d1f21, 0, 0), 'roofbox': (0x2a8fcc, 0, 0), 'bwall': (0x6a6d70, 0x8a8478, 0.45),
}
TEX = 2048
SIDE_ROWS, SIDE_YMAX = 320, 3.6                     # side livery: columns = distance from the nose, rows = height
END_ROW0, END_COLS = 384, 320                       # front and rear masks: 2.6 m wide, same height scale
LED = (768, 384, 256, 64)                           # destination display
SW_COL0, SW_ROW0, SW_CELL = 1024, 384, 32


# --- texture -------------------------------------------------------------------------------------------------------------------
def rgb(h): return np.array([(h >> s & 255) / 255 for s in (16, 8, 0)])

def smooth(e0, e1, x): t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)

def side_livery(d, y):
    """Colour index (0 blue, 1 yellow, 2 white) of the side at distance d from the nose and height y (same on both sides)."""
    c = np.zeros(d.shape, dtype=np.int8)
    low = (y >= 0.42) & (y < Y_WIN0 + 0.002)
    band = (y >= Y_WIN0) & (y < Y_WIN1)
    up = y >= Y_WIN1
    # cab: the front mask wraps round the corner (white band under a yellow mask)
    c[(d < 1.2) & (y >= 0.95) & (y < 1.13)] = 2
    c[(d < 1.2) & (y >= 1.13)] = 1
    # white band under the windows: the blue rises into it and closes it before the yellow block
    edge = 0.82 + 0.2 * smooth(2.6, 6.3, d)
    c[low & (d >= 1.2) & (d < 6.6) & (y >= edge)] = 2
    # yellow blocks, each led by a leaning white stripe
    def block(d0, d1):
        lean = (Y_WIN0 - y) * 1.5
        c[low & (d > d0 + lean - 0.75) & (d <= d0 + lean)] = 2
        c[low & (d > d0 + lean) & (d < d1 + lean * 0.5)] = 1
    block(6.4, 10.2)
    block(20.6, LEN + 2)
    # trailing white stripe behind the front block, leaning the other way
    lean = (Y_WIN0 - y) * 1.5
    c[low & (d >= 10.2 + lean * 0.5) & (d < 10.75 + lean * 0.5)] = 2
    # door frames and pillars take the colour of the band: yellow at both ends, blue between
    c[band & ((d < 5.0) | (d > 24.0))] = 1
    # upper fairing: a yellow wedge from the nose along the window top, and the same at the tail
    c[up & (d < 7.4 - (y - Y_WIN1) * 11.0)] = 1
    c[up & (d > 22.4 + (y - Y_WIN1) * 6.0)] = 1
    return c

def end_mask(x, y, rear):
    c = np.zeros(x.shape, dtype=np.int8)
    ax = np.abs(x)
    if not rear:
        top = 0.78 + 0.17 * smooth(0.3, 1.2, ax)                   # blue bumper rises towards the corners
        c[(y >= top) & (y < 1.13)] = 2
        c[y >= 1.13] = 1
    else:
        c[y >= 0.62] = 1
        c[(y >= 0.62) & (y < 0.62 + (ax - 0.3) * 0.45) & (ax > 0.3)] = 2
    return c

FONT = {'T': ['11111', '00100', '00100', '00100', '00100', '00100', '00100'], 'E': ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
        'R': ['11110', '10001', '10001', '11110', '10100', '10010', '10001'], 'A': ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
        'S': ['01111', '10000', '10000', '01110', '00001', '00001', '11110'], '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'], ' ': ['00000'] * 7}

def write_textures(folder):
    col = np.zeros((TEX // 2, TEX, 3)); emi = np.zeros((TEX // 2, TEX, 3))
    pal = np.array([rgb(BLUE), rgb(YELLOW), rgb(WHITE)])
    ss = 2
    def paint(c0, r0, w, h, fn):
        jj, ii = np.meshgrid(np.arange(w * ss), np.arange(h * ss))
        u = (jj + 0.5) / ss; v = (ii + 0.5) / ss
        idx = fn(u, v)
        img = pal[idx].reshape(h, ss, w, ss, 3).mean(axis=(1, 3))
        col[r0:r0 + h, c0:c0 + w] = img
    paint(0, 0, TEX, SIDE_ROWS, lambda u, v: side_livery(u / TEX * LEN, v / SIDE_ROWS * SIDE_YMAX))
    for k, rear in ((0, False), (1, True)):
        paint(k * 384, END_ROW0, END_COLS, SIDE_ROWS, lambda u, v, rear=rear: end_mask(u / END_COLS * 2.6 - 1.3, v / SIDE_ROWS * SIDE_YMAX, rear))
    # lamps on the masks: round headlights in the yellow mask, red tail lights at the back
    yy, xx = np.mgrid[0:SIDE_ROWS, 0:END_COLS]; xm = (xx + 0.5) / END_COLS * 2.6 - 1.3; ym = (yy + 0.5) / SIDE_ROWS * SIDE_YMAX
    blk = col[END_ROW0:END_ROW0 + SIDE_ROWS, 0:END_COLS]; eb = emi[END_ROW0:END_ROW0 + SIDE_ROWS, 0:END_COLS]
    for sx in (-1, 1):
        for cx, r in ((0.78, 0.055), (0.62, 0.05)):
            m = (xm - sx * cx) ** 2 + (ym - 1.245) ** 2 < r * r
            blk[m] = rgb(0xf4f4f0); eb[m] = rgb(0xfff4d8) * 1.0
            ring = ((xm - sx * cx) ** 2 + (ym - 1.245) ** 2 < (r + 0.012) ** 2) & ~m
            blk[ring] = rgb(0x5a5a5a)
        m = (np.abs(xm - sx * 0.98) < 0.07) & (np.abs(ym - 1.245) < 0.03)
        blk[m] = rgb(0xf0a030); eb[m] = rgb(0x6a3a00)
        m = (np.abs(xm - sx * 0.35) < 0.16) & (np.abs(ym - 0.45) < 0.025)
        blk[m] = rgb(0x1a3d5e)
    blk = col[END_ROW0:END_ROW0 + SIDE_ROWS, 384:384 + END_COLS]; eb = emi[END_ROW0:END_ROW0 + SIDE_ROWS, 384:384 + END_COLS]
    for sx in (-1, 1):
        m = (np.abs(xm - sx * 0.85) < 0.12) & (np.abs(ym - 1.0) < 0.07)
        blk[m] = rgb(0xb3221c); eb[m] = rgb(0xff2a1a)
        m = (np.abs(xm - sx * 0.85) < 0.12) & (np.abs(ym - 1.13) < 0.035)
        blk[m] = rgb(0xe08a20); eb[m] = rgb(0x5a3000)
    # destination display: amber dot matrix on black
    c0, r0, w, h = LED
    col[r0:r0 + h, c0:c0 + w] = rgb(0x101112)
    text = '6  TERASA'; dots = [[0] * (len(text) * 6) for _ in range(7)]
    for k, ch in enumerate(text):
        for r, row in enumerate(FONT.get(ch, FONT[' '])):
            for q, bit in enumerate(row): dots[r][k * 6 + q] = int(bit)
    ncol = len(dots[0]); pitch = min((w - 16) / ncol, (h - 12) / 7)
    for r in range(7):
        for q in range(ncol):
            if not dots[r][q]: continue
            cx = c0 + 8 + q * pitch + pitch / 2; cy = r0 + h - 6 - r * pitch - pitch / 2
            for a in range(int(cx - pitch * 0.4), int(cx + pitch * 0.4) + 1):
                for b in range(int(cy - pitch * 0.4), int(cy + pitch * 0.4) + 1):
                    col[b, a] = rgb(0xffa020); emi[b, a] = rgb(0xff9a20) * 1.6
    for i, (name, (c, e, s)) in enumerate(SW.items()):
        cc, rr = SW_COL0 + (i % 32) * SW_CELL, SW_ROW0 + (i // 32) * SW_CELL
        col[rr:rr + SW_CELL, cc:cc + SW_CELL] = rgb(c)
        if s: emi[rr:rr + SW_CELL, cc:cc + SW_CELL] = rgb(e) * s
    paths = []
    for nm, arr in (('tram_col', col), ('tram_emi', emi)):
        img = bpy.data.images.new(nm, TEX, TEX // 2, alpha=False)
        img.colorspace_settings.name = 'sRGB'
        rgba = np.ones((TEX // 2, TEX, 4), dtype=np.float32); rgba[..., :3] = np.clip(arr, 0, 1)
        img.pixels.foreach_set(rgba.ravel())
        p = os.path.join(folder, nm + '.png'); img.filepath_raw = p; img.file_format = 'PNG'; img.save(); paths.append(img)
    return paths

def sw_uv(name):
    i = list(SW).index(name)
    return ((SW_COL0 + (i % 32) * SW_CELL + SW_CELL / 2) / TEX, (SW_ROW0 + (i // 32) * SW_CELL + SW_CELL / 2) / (TEX // 2))


# --- geometry ------------------------------------------------------------------------------------------------------------------
class T:
    """Faces in game coordinates of one section; paint is 'side' (livery by distance from the nose), 'front'/'rear' (end masks),
    'led', a swatch name, or 'glass' (second material)."""
    def __init__(self, name, dmid):
        self.name, self.dmid = name, dmid
        self.v, self.f = [], []
    def d(self, z): return self.dmid - z
    def z(self, d): return self.dmid - d
    def face(self, pts, paint, n=None, smooth=False):
        if n is not None:
            a, b, c = [Vector(p) for p in pts[:3]]
            if (b - a).cross(c - a).dot(Vector(n)) < 0: pts = pts[::-1]
        self.f.append((list(pts), paint, smooth))
    def box(self, x0, x1, y0, y1, z0, z1, paint, skip=''):
        F = {'f': ([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, 1)), 'b': ([(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)], (0, 0, -1)),
             'r': ([(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)], (1, 0, 0)), 'l': ([(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)], (-1, 0, 0)),
             't': ([(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)], (0, 1, 0)), 'u': ([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], (0, -1, 0))}
        for k, (pts, n) in F.items():
            if k not in skip: self.face(pts, paint, n)
    def tube(self, a, b, r, paint, n=6, caps=True):
        a, b = Vector(a), Vector(b); dv = (b - a).normalized()
        up = Vector((0, 1, 0)) if abs(dv.y) < 0.9 else Vector((1, 0, 0))
        s = dv.cross(up).normalized(); t = dv.cross(s).normalized()
        ring = [s * math.cos(2 * PI * k / n) * r + t * math.sin(2 * PI * k / n) * r for k in range(n)]
        for k in range(n):
            p, q = ring[k], ring[(k + 1) % n]; mid = (p + q) / 2
            self.face([tuple(a + p), tuple(a + q), tuple(b + q), tuple(b + p)], paint, tuple(mid), smooth=True)
        if caps:
            self.face([tuple(b + p) for p in ring], paint, tuple(dv)); self.face([tuple(a + p) for p in ring], paint, tuple(-dv))
    def loft(self, prof, z0, z1, paint, sides=(1, -1), smooth=True):
        """Strip of quads along z for a profile (x, y) walked bottom to top on the +x side; mirrored for -x."""
        for sg in sides:
            for (xa, ya), (xb, yb) in zip(prof, prof[1:]):
                n = (sg * (yb - ya), -(xb - xa), 0)
                self.face([(sg * xa, ya, z0), (sg * xb, yb, z0), (sg * xb, yb, z1), (sg * xa, ya, z1)], paint, n, smooth)

    def to_object(self, mats, tex_h=TEX // 2):
        bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap')
        for pts, paint, smooth in self.f:
            try: fc = bm.faces.new([bm.verts.new((x, -z, y)) for x, y, z in pts])
            except ValueError: continue
            fc.smooth = smooth; fc.normal_update()
            fc.material_index = 1 if paint == 'glass' else 0
            nrm = fc.normal; nz = -nrm.y                                                  # game z of the normal
            mode = paint
            if paint in ('front', 'rear'): mode = paint if abs(nz) > 0.55 else 'side'
            for l in fc.loops:
                p = l.vert.co; gx, gy, gz = p.x, p.z, -p.y
                if mode == 'side' or mode == 'glass': u, v = self.d(gz) / LEN, min(gy, SIDE_YMAX - 0.01) / SIDE_YMAX * SIDE_ROWS / tex_h
                elif mode in ('front', 'rear'):
                    c0 = 0 if mode == 'front' else 384
                    u = (c0 + (max(-1.29, min(1.29, gx)) + 1.3) / 2.6 * END_COLS) / TEX; v = (END_ROW0 + min(gy, SIDE_YMAX - 0.01) / SIDE_YMAX * SIDE_ROWS) / tex_h
                elif mode == 'led':
                    c0, r0, w, h = LED; u = (c0 + 4 + (gx + 0.44) / 0.88 * (w - 8)) / TEX; v = (r0 + 3 + (gy - 2.64) / 0.26 * (h - 6)) / tex_h
                else: u, v = sw_uv(paint)
                l[uv].uv = (u, v)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0004)
        me = bpy.data.meshes.new(self.name); bm.to_mesh(me); bm.free()
        try: me.set_sharp_from_angle(angle=math.radians(38))
        except Exception: pass
        me.validate(); me.update()
        ob = bpy.data.objects.new(self.name, me); bpy.context.scene.collection.objects.link(ob)
        for m in mats: me.materials.append(m)
        return ob


def band_runs(d0, d1, side):
    """Window runs between d0 and d1 on one side: door spans are cut out on the door side."""
    cuts = sorted(dr for dr in DOORS if side == DOOR_SIDE and dr[1] > d0 and dr[0] < d1)
    runs, a = [], d0
    for c0, c1 in cuts:
        if c0 > a: runs.append((a, c0))
        a = max(a, c1)
    if d1 > a: runs.append((a, d1))
    return runs

def window_run(t, sg, a, b, panel=False):
    """Bonded glazing between d=a and d=b: glass with black frame strips and pillars; or a painted panel."""
    za, zb = t.z(a), t.z(b)
    zlo, zhi = min(za, zb), max(za, zb)
    if panel or b - a < 0.55:
        t.face([(sg * W_OUT, Y_WIN0, zlo), (sg * W_OUT, Y_WIN0, zhi), (sg * W_OUT, Y_WIN1, zhi), (sg * W_OUT, Y_WIN1, zlo)], 'side', (sg, 0, 0))
        return
    t.face([(sg * W_GLASS, Y_WIN0, zlo), (sg * W_GLASS, Y_WIN0, zhi), (sg * W_GLASS, Y_WIN1, zhi), (sg * W_GLASS, Y_WIN1, zlo)], 'glass', (sg, 0, 0))
    xi, xo = (W_GLASS - 0.012, W_OUT + 0.003) if sg > 0 else (-W_OUT - 0.003, -W_GLASS + 0.012)
    t.box(xi, xo, Y_WIN0, Y_WIN0 + 0.05, zlo, zhi, 'black', skip='u')
    t.box(xi, xo, Y_WIN1 - 0.05, Y_WIN1, zlo, zhi, 'black', skip='t')
    n = max(1, round((b - a) / 1.45))
    for k in range(n + 1):
        dk = a + (b - a) * k / n; w = 0.06 if k in (0, n) else 0.05
        zz = t.z(dk); z0, z1 = (zz, zz + w) if k == n else (zz - w, zz) if k == 0 else (zz - w, zz + w)
        if k == 0: z0, z1 = zz - w, zz
        if k == n: z0, z1 = zz, zz + w
        t.box(xi, xo, Y_WIN0 + 0.05, Y_WIN1 - 0.05, min(z0, z1), max(z0, z1), 'black', skip='tu')
    xin = xi if sg > 0 else xo                                                   # sill and soffit between the inner wall and the frame
    t.face([(sg * W_IN, Y_WIN0, zlo), (sg * W_IN, Y_WIN0, zhi), (xin, Y_WIN0, zhi), (xin, Y_WIN0, zlo)], 'wall', (0, 1, 0))
    t.face([(sg * W_IN, Y_WIN1, zlo), (xin, Y_WIN1, zlo), (xin, Y_WIN1, zhi), (sg * W_IN, Y_WIN1, zhi)], 'ceil', (0, -1, 0))

def door(t, sg, a, b):
    za, zb = t.z(a), t.z(b); zlo, zhi = min(za, zb), max(za, zb)
    xo = sg * W_OUT; xi = sg * W_IN
    for zz, nz in ((zlo, 1), (zhi, -1)):                                              # jambs
        t.face([(xi, 0.3, zz), (xo, 0.3, zz), (xo, Y_WIN1, zz), (xi, Y_WIN1, zz)], 'side', (0, 0, nz))
    t.face([(xi, Y_WIN1, zlo), (xo, Y_WIN1, zlo), (xo, Y_WIN1, zhi), (xi, Y_WIN1, zhi)], 'ceil', (0, -1, 0))
    t.face([(xi, 0.3, zlo), (xo, 0.3, zlo), (xo, 0.3, zhi), (xi, 0.3, zhi)], 'steel', (0, 1, 0))
    t.face([(xi, Y_FLOOR, zlo), (xi, Y_FLOOR, zhi), (xi, 0.3, zhi), (xi, 0.3, zlo)], 'steel', (sg, 0, 0))
    xd = sg * 1.208; xf0, xf1 = sorted((sg * 1.2, sg * 1.226))
    mid = (zlo + zhi) / 2
    for l0, l1 in ((zlo + 0.02, mid - 0.008), (mid + 0.008, zhi - 0.02)):
        t.face([(xd, 0.62, l0), (xd, 0.62, l1), (xd, Y_WIN1 - 0.1, l1), (xd, Y_WIN1 - 0.1, l0)], 'glass', (sg, 0, 0))
        t.box(xf0, xf1, 0.3, 0.62, l0, l1, 'side', skip='u')
        t.box(xf0, xf1, Y_WIN1 - 0.1, Y_WIN1 - 0.02, l0, l1, 'side', skip='t')
        t.box(xf0, xf1, 0.62, Y_WIN1 - 0.1, l0, l0 + 0.07, 'side', skip='tu')
        t.box(xf0, xf1, 0.62, Y_WIN1 - 0.1, l1 - 0.07, l1, 'side', skip='tu')
        t.box(xf0, xf1, 1.55, 1.6, l0 + 0.07, l1 - 0.07, 'side', skip='')
    t.box(min(xf0, xf1) - 0.002, max(xf0, xf1) + 0.004, 0.3, Y_WIN1 - 0.02, mid - 0.008, mid + 0.008, 'rubber', skip='tu')
    # yellow grab poles just inside the door
    for zz in (zlo + 0.1, zhi - 0.1):
        t.tube((sg * 1.08, Y_FLOOR, zz), (sg * 1.08, Y_WIN1, zz), 0.02, 'pole', caps=False)

def seat_pair(t, sg, zc, back, lod):
    """Two seats side by side against the wall on side sg; the backrest is on the `back` side in z."""
    x0, x1 = sorted((sg * 0.36, sg * 1.12))
    if lod:
        t.box(x0, x1, Y_FLOOR, 0.85, zc - 0.22, zc + 0.22, 'seat', skip='u'); return
    t.box(x0 + 0.12, x1 - 0.12, Y_FLOOR, 0.74, zc - 0.1, zc + 0.1, 'shell', skip='u')
    t.box(x0, x1, 0.74, 0.84, zc - 0.21, zc + 0.21, 'seat', skip='')
    zb = zc + back * 0.21
    t.box(x0 + 0.02, x1 - 0.02, 0.84, 1.4, *sorted((zb, zb + back * 0.07)), 'seat', skip='u')
    t.box(x0, x1, 0.74, 1.44, *sorted((zb + back * 0.07, zb + back * 0.1)), 'shell', skip='')

def interior(t, d0, d1, lod):
    z0, z1 = sorted((t.z(d0), t.z(d1)))
    t.face([(-W_IN, Y_FLOOR, z0), (W_IN, Y_FLOOR, z0), (W_IN, Y_FLOOR, z1), (-W_IN, Y_FLOOR, z1)], 'floor', (0, 1, 0))
    t.face([(-W_IN, Y_CEIL, z0), (W_IN, Y_CEIL, z0), (W_IN, Y_CEIL, z1), (-W_IN, Y_CEIL, z1)], 'ceil', (0, -1, 0))
    for sx in (-1, 1):
        t.face([(sx * 0.62, Y_CEIL - 0.025, z0), (sx * 0.4, Y_CEIL - 0.025, z0), (sx * 0.4, Y_CEIL - 0.025, z1), (sx * 0.62, Y_CEIL - 0.025, z1)], 'light', (0, -1, 0))
        t.face([(sx * W_IN, Y_CEIL, z0), (sx * W_IN, Y_WIN1, z0), (sx * W_IN, Y_WIN1, z1), (sx * W_IN, Y_CEIL, z1)], 'wall', (-sx, 0, 0))
        for a, b in band_runs(d0, d1, sx):
            za, zb = sorted((t.z(a), t.z(b)))
            t.face([(sx * W_IN, Y_FLOOR, za), (sx * W_IN, Y_WIN0, za), (sx * W_IN, Y_WIN0, zb), (sx * W_IN, Y_FLOOR, zb)], 'wall', (-sx, 0, 0))
    if lod: return
    # seats in rows along both walls, poles at every second row, a handrail under the ceiling
    for sx in (-1, 1):
        for a, b in band_runs(d0, d1, sx):
            a2, b2 = a + (0.5 if a > d0 + 0.01 else 0.3), b - (0.5 if b < d1 - 0.01 else 0.3)
            n = int((b2 - a2) / 0.82)
            for k in range(n):
                dc = a2 + 0.41 + k * 0.82
                seat_pair(t, sx, t.z(dc), 1 if k % 2 == 0 else -1, lod)
                if k % 2 == 1: t.tube((sx * 0.34, Y_FLOOR, t.z(dc + 0.41)), (sx * 0.34, Y_CEIL, t.z(dc + 0.41)), 0.018, 'pole', caps=False)
        t.tube((sx * 0.42, 2.05, z0 + 0.15), (sx * 0.42, 2.05, z1 - 0.15), 0.016, 'pole', n=5)

def nose(t, d_at, sign, kind, steps=5):
    """Rounded end: the body profile lofted through a quarter circle in plan, the upper part raked back; then a flat cap in three columns."""
    rake = lambda y: 0.0 if y < 1.36 else 0.26 * ((y - 1.36) / (ROOF_Y - 1.36)) ** 1.4 if kind == 'front' else 0.12 * max(0.0, (y - 1.36) / (ROOF_Y - 1.36)) ** 1.4
    secs = []
    for k in range(steps + 1):
        th = PI / 2 * k / steps; hw = W_OUT - NOSE_R + NOSE_R * math.cos(th)
        sec = []
        for x, y in NOSE:
            dd = d_at - sign * (NOSE_R * math.sin(th) - rake(y) * math.sin(th))
            if kind == 'front' and y < 0.62: dd -= sign * 0.03 * math.sin(th)
            sec.append((x * hw / W_OUT, y, t.z(dd)))
        secs.append(sec)
    def paint_of(yc, k, centre=False):
        """k: loft step round the corner, -1 for the flat cap (centre: its middle column)."""
        if kind == 'front':
            if 1.36 <= yc < 2.95 and (k >= 2 or k == -1): return 'led' if (centre and yc > 2.62) else 'glass'
            return 'front'
        if 1.25 <= yc < 2.55 and centre: return 'glass'
        return 'rear'
    for sg in (1, -1):
        for k in range(steps):
            A, B = secs[k], secs[k + 1]
            for i in range(len(NOSE) - 1):
                p = [(sg * A[i][0], A[i][1], A[i][2]), (sg * A[i + 1][0], A[i + 1][1], A[i + 1][2]), (sg * B[i + 1][0], B[i + 1][1], B[i + 1][2]), (sg * B[i][0], B[i][1], B[i][2])]
                yc = (A[i][1] + A[i + 1][1]) / 2
                c = sum((Vector(q) for q in p), Vector()) / 4
                n = (c - Vector((0, 1.7, t.z(d_at + sign * 1.0)))).normalized()
                t.face(p, paint_of(yc, k), tuple(n), smooth=True)
    E = secs[-1]
    for i in range(len(NOSE) - 1):
        a, b = E[i], E[i + 1]; yc = (a[1] + b[1]) / 2
        for f0, f1 in ((-1.0, -0.62), (-0.62, 0.62), (0.62, 1.0)):
            pts = [(a[0] * f0, a[1], a[2]), (a[0] * f1, a[1], a[2]), (b[0] * f1, b[1], b[2]), (b[0] * f0, b[1], b[2])]
            t.face(pts, paint_of(yc, -1, f0 < 0 < f1), (0, 0, sign), smooth=False)
    # roof crown over the nose: from each ring's top corners to the ridge line
    for k in range(steps):
        A, B = secs[k][-1], secs[k + 1][-1]
        for sg in (1, -1):
            t.face([(sg * A[0], A[1], A[2]), (0.0, ROOF_Y, A[2]), (0.0, ROOF_Y, B[2]), (sg * B[0], B[1], B[2])], 'side', (0, 1, 0), smooth=True)
    top = E[-1]
    t.face([(top[0], top[1], top[2]), (-top[0], top[1], top[2]), (0.0, ROOF_Y, top[2])], 'side', (0, 0, sign))

def roof_crown(t, d_a, d_b):
    za, zb = sorted((t.z(d_a), t.z(d_b)))
    t.face([(0.6, 3.46, za), (0.0, ROOF_Y, za), (0.0, ROOF_Y, zb), (0.6, 3.46, zb)], 'side', (0, 1, 0), smooth=True)
    t.face([(0.0, ROOF_Y, za), (-0.6, 3.46, za), (-0.6, 3.46, zb), (0.0, ROOF_Y, zb)], 'side', (0, 1, 0), smooth=True)

def shell(t, d0, d1):
    """Straight body between d0 and d1: lower skin (cut at doors), window band, upper skin and roof."""
    for sg in (1, -1):
        cuts = [(max(d0, a), min(d1, b)) for a, b in DOORS if sg == DOOR_SIDE and b > d0 and a < d1]
        a = d0
        for c0, c1 in sorted(cuts) + [(d1, d1)]:
            if c0 > a:
                za, zb = sorted((t.z(a), t.z(c0)))
                t.loft(LOW, za, zb, 'side', sides=(sg,))
            a = max(a, c1)
        for a2, b2 in band_runs(d0, d1, sg): window_run(t, sg, a2, b2)
        for a2, b2 in cuts: door(t, sg, a2, b2)
        za, zb = sorted((t.z(d0), t.z(d1)))
        t.loft(UP[:-1], za, zb, 'side', sides=(sg,))
    roof_crown(t, d0, d1)
    za, zb = sorted((t.z(d0), t.z(d1)))
    t.box(-1.0, 1.0, 0.12, 0.28, za + 0.3, zb - 0.3, 'under', skip='t')
    t.face([(-1.16, 0.28, za), (1.16, 0.28, za), (1.16, 0.28, zb), (-1.16, 0.28, zb)], 'under', (0, -1, 0))

def end_wall(t, d, facing):
    """Flat end at the joint (outside, mostly hidden by the bellows) and its inside face."""
    z = t.z(d)
    ring = [(x, y) for x, y in LOW] + [(W_OUT, 1.6)] + UP
    pts = [(x, y, z) for x, y in ring] + [(-x, y, z) for x, y in reversed(ring[:-1])]
    t.face(pts, 'bellows', (0, 0, facing))
    zi = z + 0.02 * facing * -1
    t.face([(-W_IN, Y_FLOOR, zi), (W_IN, Y_FLOOR, zi), (W_IN, Y_CEIL, zi), (-W_IN, Y_CEIL, zi)], 'bwall', (0, 0, -facing))

def bellows(t, d0, d1):
    n = 6; prof = [(x * 0.95, y) for x, y in [(1.1, 0.42), (W_OUT, 0.6)] + [(W_OUT, 1.6)] + UP[:-1]] + [(0.0, ROOF_Y - 0.03)]
    for k in range(n):
        da, db = d0 + (d1 - d0) * k / n, d0 + (d1 - d0) * (k + 1) / n
        s0, s1 = (0.97, 0.93) if k % 2 == 0 else (0.93, 0.97)
        for sg in (1, -1):
            for (xa, ya), (xb, yb) in zip(prof, prof[1:]):
                za, zb = t.z(da), t.z(db)
                pts = [(sg * xa * s0, ya, za), (sg * xb * s0, yb, za), (sg * xb * s1, yb, zb), (sg * xa * s1, ya, zb)]
                t.face(pts, 'bellows', (sg * (yb - ya), -(xb - xa), 0))

def bogie(t, d):
    z = t.z(d)
    for sg in (1, -1):
        t.box(sg * 0.62 - 0.08, sg * 0.62 + 0.08, 0.14, 0.34, z - 1.0, z + 1.0, 'under', skip='t')
        for dz in (-0.9, 0.9):
            a = (sg * 0.74, 0.39, z + dz)
            ring = [(sg * 0.74, 0.39 + 0.3 * math.sin(2 * PI * k / 10), z + dz + 0.3 * math.cos(2 * PI * k / 10)) for k in range(10)]
            t.face(ring, 'wheel', (sg, 0, 0))
            for k in range(10):
                p, q = ring[k], ring[(k + 1) % 10]
                t.face([p, q, (q[0] - sg * 0.12, q[1], q[2]), (p[0] - sg * 0.12, p[1], p[2])], 'wheel', (0, p[1] - 0.39, p[2] - z - dz))

def mirror(t, d_front, sign):
    for sg in (1, -1):
        z = t.z(d_front + sign * 0.35)
        t.tube((sg * 1.15, 2.92, z), (sg * 1.42, 2.88, z - sign * 0.12), 0.022, 'mirror')
        zz = z - sign * 0.12
        t.box(min(sg * 1.38, sg * 1.52), max(sg * 1.38, sg * 1.52), 2.36, 2.88, min(zz - 0.1, zz + 0.1), max(zz - 0.1, zz + 0.1), 'mirror', skip='')

def roofbox(t, d0, d1, w=0.8, h=0.26):
    za, zb = sorted((t.z(d0), t.z(d1)))
    t.box(-w, w, ROOF_Y - 0.02, ROOF_Y + h - 0.06, za + 0.08, zb - 0.08, 'roofbox', skip='u')
    t.box(-w + 0.06, w - 0.06, ROOF_Y + h - 0.06, ROOF_Y + h, za + 0.14, zb - 0.14, 'roofbox', skip='u')
    for k in range(int((d1 - d0) / 0.5)):
        zc = za + 0.4 + k * 0.5
        if zc > zb - 0.35: break
        t.box(-w + 0.15, w - 0.15, ROOF_Y + h, ROOF_Y + h + 0.012, zc - 0.04, zc + 0.04, 'steel', skip='u')

def section(kind, lod=False):
    p0, p1 = PIVOTS[kind]; t = T(f'tram_{kind}' + ('_lod1' if lod else ''), (p0 + p1) / 2)
    if kind == 'front':
        nose(t, NOSE_R, 1, 'front')
        shell(t, NOSE_R, FRONT_END)
        end_wall(t, FRONT_END, -1)
        bellows(t, FRONT_END, JOINT)
        interior(t, 2.1, FRONT_END - 0.02, lod)
        zc = t.z(2.1)
        t.face([(-W_IN, Y_FLOOR, zc), (W_IN, Y_FLOOR, zc), (W_IN, Y_CEIL, zc), (-W_IN, Y_CEIL, zc)], 'cabwall', (0, 0, -1))
        t.face([(-W_IN, Y_FLOOR, zc), (-W_IN, Y_CEIL, zc), (W_IN, Y_CEIL, zc), (W_IN, Y_FLOOR, zc)], 'cabwall', (0, 0, 1))
        zf = t.z(0.3)
        t.face([(-W_IN, Y_FLOOR, zf), (W_IN, Y_FLOOR, zf), (W_IN, Y_FLOOR, zc), (-W_IN, Y_FLOOR, zc)], 'floor', (0, 1, 0))
        t.face([(-W_IN, Y_CEIL, zf), (W_IN, Y_CEIL, zf), (W_IN, Y_CEIL, zc), (-W_IN, Y_CEIL, zc)], 'ceil', (0, -1, 0))
        for sx in (-1, 1):
            t.face([(sx * W_IN, Y_FLOOR, zf), (sx * W_IN, Y_WIN0, zf), (sx * W_IN, Y_WIN0, zc), (sx * W_IN, Y_FLOOR, zc)], 'cabwall', (-sx, 0, 0))
        t.box(-1.0, 1.0, Y_FLOOR, 1.25, t.z(0.95), t.z(0.6), 'console', skip='u')
        if not lod:
            t.box(-0.3, 0.3, Y_FLOOR, 0.85, t.z(1.75), t.z(1.25), 'console', skip='u')
            t.box(-0.28, 0.28, 0.85, 1.6, t.z(1.85), t.z(1.72), 'seat', skip='u')
            t.box(-0.62, 0.62, 2.04, 2.2, t.z(0.62), t.z(0.38), 'console', skip='')
        mirror(t, 0.0, 1)
        bogie(t, 3.0)
        roofbox(t, 8.2, 12.2, 0.78, 0.3)
        # pantograph base pads on the roof
        for dz in (-0.75, 0.75):
            for sx in (-0.45, 0.45):
                zc2 = t.z(PAN_D) + dz
                t.box(sx - 0.07, sx + 0.07, ROOF_Y - 0.01, ROOF_Y + 0.04, zc2 - 0.07, zc2 + 0.07, 'steel', skip='u')
    else:
        bellows(t, JOINT, REAR_START)
        end_wall(t, REAR_START, 1)
        shell(t, REAR_START, LEN - NOSE_R)
        nose(t, LEN - NOSE_R, -1, 'rear')
        interior(t, REAR_START + 0.02, LEN - 0.35, lod)
        zr = t.z(LEN - 0.35)
        t.face([(-W_IN, Y_FLOOR, zr), (-W_IN, Y_CEIL, zr), (W_IN, Y_CEIL, zr), (W_IN, Y_FLOOR, zr)], 'bwall', (0, 0, 1))
        bogie(t, 17.0); bogie(t, 24.4)
        roofbox(t, 18.6, 21.4, 0.82, 0.32)
    return t

def pantograph():
    """Single-arm pantograph: frame on four insulators, lower arm to the knee (towards the front), twin upper arm back to the pan head."""
    t = T('tram_pantograph', 0.0)
    for dz in (-0.75, 0.75):
        for sx in (-0.45, 0.45):
            t.tube((sx, 0.04, dz), (sx, 0.26, dz), 0.055, 'insul', n=8)
            for yy in (0.1, 0.17): t.tube((sx, yy - 0.012, dz), (sx, yy + 0.012, dz), 0.075, 'insul', n=8)
    Y = 0.3
    for sx in (-0.45, 0.45): t.tube((sx, Y, -0.95), (sx, Y, 0.95), 0.035, 'pan', n=6)
    for dz in (-0.9, 0.0, 0.9): t.tube((-0.45, Y, dz), (0.45, Y, dz), 0.03, 'pan', n=6)
    hinge = (0.0, Y + 0.08, -0.55); knee = (0.0, 1.38, 1.05); head = (0.0, PAN_TOP - 0.1, -0.55)
    t.box(-0.32, 0.32, Y + 0.02, Y + 0.14, -0.7, -0.4, 'pan', skip='')
    t.box(0.14, 0.34, Y + 0.02, Y + 0.16, -0.2, 0.5, 'pan', skip='')              # spring and damper box
    t.tube((-0.18, hinge[1], hinge[2]), (0.18, hinge[1], hinge[2]), 0.05, 'pan', n=8)
    t.tube(hinge, knee, 0.055, 'pan', n=8)
    t.tube((0.0, Y + 0.06, -0.05), (0.0, knee[1] - 0.16, knee[2] - 0.12), 0.016, 'pan', n=5)   # push rod
    t.tube((-0.12, knee[1], knee[2]), (0.12, knee[1], knee[2]), 0.04, 'pan', n=6)
    for sx in (-1, 1):
        t.tube((sx * 0.08, knee[1], knee[2]), (sx * 0.26, head[1], head[2]), 0.03, 'pan', n=6)
    t.tube((0.0, knee[1] - 0.05, knee[2] + 0.04), (0.0, head[1] - 0.06, head[2] + 0.15), 0.012, 'pan', n=5)   # upper guide rod
    t.tube((-0.3, head[1], head[2]), (0.3, head[1], head[2]), 0.03, 'pan', n=6)
    for dz in (-0.14, 0.14):                                                    # pan head: two carbon strips with bent horns
        z = head[2] + dz
        t.tube((-0.08 if dz < 0 else 0.08, head[1], head[2]), (0.0, PAN_TOP - 0.05, z), 0.018, 'pan', n=5)
        t.box(-0.62, 0.62, PAN_TOP - 0.05, PAN_TOP, z - 0.03, z + 0.03, 'carbon', skip='')
        t.box(-0.64, 0.64, PAN_TOP - 0.085, PAN_TOP - 0.05, z - 0.025, z + 0.025, 'steel', skip='')
        for sx in (-1, 1):
            t.tube((sx * 0.62, PAN_TOP - 0.065, z), (sx * 0.82, PAN_TOP - 0.18, z), 0.018, 'steel', n=5)
            t.tube((sx * 0.82, PAN_TOP - 0.18, z), (sx * 0.9, PAN_TOP - 0.34, z), 0.018, 'steel', n=5)
    return t


# --- materials, export, previews -------------------------------------------------------------------------------------------------
def make_mats(col_img, emi_img):
    body = bpy.data.materials.new('tram_body'); body.use_nodes = True; nt = body.node_tree; b = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexImage'); tc.image = col_img; tc.interpolation = 'Linear'
    te = nt.nodes.new('ShaderNodeTexImage'); te.image = emi_img
    nt.links.new(tc.outputs['Color'], b.inputs['Base Color']); nt.links.new(te.outputs['Color'], b.inputs['Emission Color'])
    b.inputs['Emission Strength'].default_value = 1.0; b.inputs['Roughness'].default_value = 0.38; b.inputs['Metallic'].default_value = 0.0
    body.use_backface_culling = True
    glass = bpy.data.materials.new('tram_glass'); glass.use_nodes = True; g = glass.node_tree.nodes['Principled BSDF']
    g.inputs['Base Color'].default_value = srgb(0x1d2a33); g.inputs['Roughness'].default_value = 0.06; g.inputs['Alpha'].default_value = 0.5
    glass.use_backface_culling = True
    try: glass.surface_render_method = 'BLENDED'
    except Exception: pass
    try: glass.blend_method = 'BLEND'
    except Exception: pass
    return [body, glass]

def tri_count(o):
    o.data.calc_loop_triangles(); return len(o.data.loop_triangles)

def previews(objs, folder, night=False):
    os.makedirs(folder, exist_ok=True)
    sun = preview_scene(objs, day=not night)
    sc = bpy.context.scene
    src = {o.name: o for o in objs}
    for o in bpy.data.objects:
        if o.type == 'MESH' and o.name.startswith('tram_'): o.hide_render = True
    def put(name, d_mid_world, y=0.04):
        o = bpy.data.objects.new(name + '_pv', src[name].data); sc.collection.objects.link(o)
        o.location = (0, -(d_mid_world), y); return o
    # tram heading +z, nose at world z = 0
    put('tram_front', -PIVOTS['front'][0] - (PIVOTS['front'][1] - PIVOTS['front'][0]) / 2)
    put('tram_rear', -sum(PIVOTS['rear']) / 2)
    pz = -PAN_D; pf = put('tram_pantograph', pz, ROOF_Y + 0.04)
    # wire
    w = bpy.data.objects.new('wire', bpy.data.meshes.new('wire')); sc.collection.objects.link(w)
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); bm.to_mesh(w.data); bm.free()
    w.scale = (0.012, 60, 0.012); w.location = (0, 10, ROOF_Y + 0.04 + PAN_TOP + 0.006)
    if night:
        sc.world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.01, 0.015, 0.04, 1); sun.data.energy = 0.05
        for m in bpy.data.materials:
            if m.name == 'tram_body': m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 2.0
        render_view(os.path.join(folder, 'tram-night.png'), (-9, 3.0, -4), (0, 1.8, -12), 32); return
    render_view(os.path.join(folder, 'tram-front.png'), (0, 2.0, 12), (0, 1.8, 0), 40)
    render_view(os.path.join(folder, 'tram-top.png'), (0, 60, -13.3), (0, 0, -13.29), 40)
    render_view(os.path.join(folder, 'tram-side.png'), (-30, 2.2, -13.3), (0, 1.8, -13.3), 40)
    render_view(os.path.join(folder, 'tram-door-side.png'), (30, 2.2, -13.3), (0, 1.8, -13.3), 40)
    render_view(os.path.join(folder, 'tram-front34.png'), (-8, 2.6, 9), (0, 2.0, -4), 36)
    render_view(os.path.join(folder, 'tram-pantograph.png'), (-6, 5.2, -2.5), (0, 4.6, -6.3), 45)
    render_view(os.path.join(folder, 'tram-game.png'), (-22, 12, 14), (0, 1.5, -10), 30)
    render_view(os.path.join(folder, 'tram-interior.png'), (-4.2, 2.0, -8.0), (0, 1.2, -9.0), 30)
    render_view(os.path.join(folder, 'tram-rear34.png'), (7, 3.0, -34), (0, 1.8, -24), 36)

def main():
    argv = cli(); out = argv[0] if argv else '/tmp/tram.glb'
    reset()
    work = argv[argv.index('--work') + 1] if '--work' in argv else '/tmp/tramwork'
    os.makedirs(work, exist_ok=True)
    col, emi = write_textures(work)
    mats = make_mats(col, emi)
    objs = []
    for lod in (False, True):
        for k in ('front', 'rear'): objs.append(section(k, lod).to_object(mats))
    objs.append(pantograph().to_object(mats))
    log('triangles', {o.name: tri_count(o) for o in objs})
    export_glb(objs, out, webp_quality=88)
    if '--previews' in argv:
        folder = argv[argv.index('--previews') + 1]
        previews([o for o in objs if 'lod1' not in o.name], folder)
        if '--night' in argv: previews([o for o in objs if 'lod1' not in o.name], folder, night=True)

if __name__ == "__main__": main()

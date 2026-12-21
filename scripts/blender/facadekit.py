"""Facade kit for modern Kosice buildings modelled on their OpenStreetMap footprints (S0005 13). Used by scripts/blender/sturova.py.

Unlike pipeline.assemble (Exact booleans for masonry landmarks) a modern building is built from its plan polygons directly, so the facade keeps
real depth without booleans:
  - curtain walls: a glass sheet set `depth` behind the footprint line, aluminium mullions and floor transoms in front of it (LOD0 only);
  - punched / ribbon windows: solid bands (sill + lintel) and piers on the footprint line, the glass sheet behind them, so every opening has
    jambs, a sill and a soffit;
  - fins and ledges (1960s window bands): a ledge band per storey and vertical fins.
UVs: walls get arc-length UVs ('pat'), continuous round curved runs; a run between sharp corners holds a whole number of texture bays, so the mullions
painted in a tiling glass texture meet the corners and the modelled mullions. Tiling roles get their 'pat' UVs in texture repeats.
Faces carry a `lod` attribute: 0 kept in every LOD, 1 only in LOD0, 2 in LOD0 and LOD1. LODs drop those faces and dissolve coplanar ones.
Materials: one baked atlas (colour, ORM with ambient occlusion, emission) for the unique roles, plus tiling materials (colour, normal, ORM, emission
textures over UV0; their occlusion, when wanted, from the atlas through UV1 'ao').
"""
import os, sys, math, time, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
import numpy as np
from mathutils import Vector
import lib
from lib import log, srgb, make_images, bake, finish_images, save_images, unwrap_roles, tri_count, export_glb, render_view, evaluated_copy, _select_only
from pipeline import _atlas_material, _save
import shellcheck

PI = math.pi

# ------------------------------------------------------------------ roles
ROLES = {}        # name -> dict(col, col2, noise, rough, metal, emit, density, tile)
ORDER = []
def define_roles(spec):
    """spec: {name: dict(col=0x.., rough=, metal=, emit=(0x.., k), density=, col2=0x.. (noise mix), noise=scale m, tile=None|cfg)}"""
    ROLES.clear(); ORDER.clear()
    for k, v in spec.items():
        d = dict(col=0x888888, col2=None, noise=3.0, rough=0.8, metal=0.0, emit=(0x000000, 0.0), density=1.0, tile=None); d.update(v)
        ROLES[k] = d; ORDER.append(k)
        lib.ROLES[k] = dict(density=d['density'], rough=d['rough'], metal=d['metal'], emit=d['emit'])

# ------------------------------------------------------------------ plan polygons (game frame: x east, z south; area > 0 = counter-clockwise as stored)
def area(P): return sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P))) / 2
def ccw(P):
    P = [tuple(p) for p in P]
    if len(P) > 2 and P[0] == P[-1]: P = P[:-1]
    return P if area(P) > 0 else P[::-1]
def simplify(P, tol=0.12, closed=True):
    """Drop near-collinear points (distance to the chord < tol)."""
    P = list(P); changed = True
    while changed and len(P) > 3:
        changed = False
        for i in range(len(P)):
            if not closed and (i == 0 or i == len(P) - 1): continue
            a, b, c = P[i - 1], P[i], P[(i + 1) % len(P)]
            dx, dz = c[0] - a[0], c[1] - a[1]; L = math.hypot(dx, dz)
            d = abs((b[0] - a[0]) * dz - (b[1] - a[1]) * dx) / L if L > 1e-9 else 0
            if d < tol or math.hypot(b[0] - a[0], b[1] - a[1]) < 0.25:
                P.pop(i); changed = True; break
    return P
def normal_of(a, b):                       # outward normal of edge a->b of a ccw polygon
    dx, dz = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dz) or 1
    return (dz / L, -dx / L)
def offset(P, d, closed=True, limit=3.0):
    """Miter offset, d > 0 outward."""
    n = len(P); out = []
    for i in range(n):
        if not closed and i == 0: nx, nz = normal_of(P[0], P[1]); out.append((P[0][0] + nx * d, P[0][1] + nz * d)); continue
        if not closed and i == n - 1: nx, nz = normal_of(P[-2], P[-1]); out.append((P[-1][0] + nx * d, P[-1][1] + nz * d)); continue
        n1 = normal_of(P[i - 1], P[i]); n2 = normal_of(P[i], P[(i + 1) % n])
        mx, mz = n1[0] + n2[0], n1[1] + n2[1]; ml = math.hypot(mx, mz)
        if ml < 1e-6: mx, mz, ml = n1[0], n1[1], 1
        mx, mz = mx / ml, mz / ml; cosv = mx * n1[0] + mz * n1[1]; k = d / max(cosv, 1 / limit)
        out.append((P[i][0] + mx * k, P[i][1] + mz * k))
    return out
def clip(P, a, b, c):
    """Part of polygon P with a*x + b*z + c >= 0 (Sutherland-Hodgman)."""
    out = []; n = len(P)
    for i in range(n):
        p, q = P[i], P[(i + 1) % n]; fp, fq = a * p[0] + b * p[1] + c, a * q[0] + b * q[1] + c
        if fp >= 0: out.append(p)
        if (fp >= 0) != (fq >= 0):
            t = fp / (fp - fq); out.append((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t))
    return out
def arc(cx, cz, r, a0, a1, n):
    return [(cx + r * math.cos(a0 + (a1 - a0) * k / n), cz + r * math.sin(a0 + (a1 - a0) * k / n)) for k in range(n + 1)]
def runs_of(P, closed=True, corner=28.0):
    """Split a polyline into runs at corners sharper than `corner` degrees. Returns lists of point indices (each run includes its end point)."""
    n = len(P); sharp = []
    for i in range(n):
        if not closed and (i == 0 or i == n - 1): sharp.append(i); continue
        a, b, c = P[i - 1], P[i], P[(i + 1) % n]
        a1 = math.atan2(b[1] - a[1], b[0] - a[0]); a2 = math.atan2(c[1] - b[1], c[0] - b[0])
        t = abs((a2 - a1 + PI) % (2 * PI) - PI)
        if t > math.radians(corner): sharp.append(i)
    if closed and not sharp: sharp = [0]
    if not closed: return [list(range(n))]
    runs = []
    for k, s in enumerate(sharp):
        e = sharp[(k + 1) % len(sharp)]; idx = [s]; j = (s + 1) % n; idx.append(j)
        while j != e: j = (j + 1) % n; idx.append(j)
        runs.append(idx)
    return runs

# ------------------------------------------------------------------ builder
class FB:
    """Faces in game coordinates with roles, a detail level and per-corner 'pat' UVs. Nested placement with `at` (translate, then rotate about y)."""
    def __init__(self, name):
        self.name = name; self.bm = bmesh.new(); self.lay = self.bm.faces.layers.int.new('role'); self.lodl = self.bm.faces.layers.int.new('lod')
        self.uv = self.bm.loops.layers.uv.new('pat'); self.stack = [(0.0, 0.0, 0.0, 0.0)]; self.lod = 0
        self.pcl = self.bm.faces.layers.int.new('piece'); self.piece = 0
    class _Ctx:
        def __init__(s, enter, exit): s.e, s.x = enter, exit
        def __enter__(s): s.e()
        def __exit__(s, *a): s.x()
    def at(self, x=0.0, y=0.0, z=0.0, ry=0.0):
        px, py, pz, pry = self.stack[-1]; c, s = math.cos(pry), math.sin(pry)
        t = (px + x * c + z * s, py + y, pz - x * s + z * c, pry + ry)
        return FB._Ctx(lambda: self.stack.append(t), lambda: self.stack.pop())
    def detail(self, lvl):
        old = [self.lod]
        def e(): old[0] = self.lod; self.lod = lvl
        def x(): self.lod = old[0]
        return FB._Ctx(e, x)
    def part(self, i):
        """Faces built inside belong to piece `i` (assemble(..., pieces=...) writes one node set per piece)."""
        old = [self.piece]
        def e(): old[0] = self.piece; self.piece = i
        def x(): self.piece = old[0]
        return FB._Ctx(e, x)
    def _g(self, x, y, z):
        px, py, pz, ry = self.stack[-1]; c, s = math.cos(ry), math.sin(ry)
        return (px + x * c + z * s, py + y, pz - x * s + z * c)
    def _gn(self, nx, ny, nz):
        ry = self.stack[-1][3]; c, s = math.cos(ry), math.sin(ry)
        return (nx * c + nz * s, ny, -nx * s + nz * c)
    def face(self, pts, uvs, role, nrm):
        """pts: [(x, y, z)] local game coords; uvs per point; nrm: wanted outward normal (local game coords)."""
        vs = []
        for p in pts:
            gx, gy, gz = self._g(*p); vs.append(self.bm.verts.new((gx, -gz, gy)))
        try: f = self.bm.faces.new(vs)
        except ValueError: return None
        f.normal_update()
        gx, gy, gz = self._gn(*nrm)
        if f.normal.dot(Vector((gx, -gz, gy))) < 0: f.normal_flip()
        uvm = {v: uv for v, uv in zip(vs, uvs)}
        for l in f.loops: l[self.uv].uv = uvm[l.vert]
        f[self.lay] = ORDER.index(role); f[self.lodl] = self.lod; f[self.pcl] = self.piece
        return f
    # ---- UV helpers
    def tile(self, role): return ROLES[role]['tile']
    def plan_uv(self, role, x, z):
        t = self.tile(role)
        if t: return (x / t['pu'], z / t['pu'])
        return (x, z)
    def wall_uv(self, role, s, y, ybase=0.0, storey=None):
        t = self.tile(role)
        if not t: return (s, y)
        if t.get('storeys'):                                              # facade texture: rows = storeys
            st = storey or t['storey']; return (s / t['pu'], (y - ybase) / (st * t['storeys']))
        return (s / t['pu'], (y - ybase) / t['pv'])
    # ---- primitives
    def cap(self, P, y, role, up=True):
        """Horizontal polygon (plan points, any convexity) at height y, facing up or down."""
        if len(P) < 3: return
        self.face([(x, y, z) for x, z in P], [self.plan_uv(role, x, z) for x, z in P], role, (0, 1 if up else -1, 0))
    def wall(self, a, b, y0, y1, role, s0=0.0, s1=None, ybase=0.0, storey=None, nrm=None):
        """Vertical quad over plan segment a->b, outward normal on the right of a->b in a ccw polygon (or `nrm`)."""
        if s1 is None: s1 = s0 + math.hypot(b[0] - a[0], b[1] - a[1])
        n = nrm or normal_of(a, b)
        u = lambda s, y: self.wall_uv(role, s, y, ybase, storey)
        self.face([(a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], y1, b[1]), (a[0], y1, a[1])], [u(s0, y0), u(s1, y0), u(s1, y1), u(s0, y1)], role, (n[0], 0, n[1]))
    def walls(self, P, y0, y1, role, closed=True, bay=None, ybase=0.0, storey=None):
        """Walls along a polyline with arc-length UVs; with `bay` (or the role's tile bay) every run is stretched to a whole number of bays."""
        bay = bay or (self.tile(role) or {}).get('bay')
        s = 0.0
        for run in runs_of(P, closed):
            segs = [(P[run[i]], P[run[i + 1]]) for i in range(len(run) - 1)]
            L = sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in segs)
            k = (max(1, round(L / bay)) * bay / L) if bay and L > 0 else 1.0
            for a, b in segs:
                l = math.hypot(b[0] - a[0], b[1] - a[1]) * k
                self.wall(a, b, y0, y1, role, s, s + l, ybase, storey); s += l
    def prism(self, P, y0, y1, role, top=None, bottom=False, bay=None, storey=None):
        self.walls(P, y0, y1, role, True, bay, 0.0, storey)
        if top: self.cap(P, y1, top, True)
        if bottom: self.cap(P, y0, bottom, False)
    def band(self, Pin, Pout, y0, y1, role, closed=True, top=True, bottom=True, front=True, inner=False):
        """Ledge / transom between an inner and an outer polyline: front face on Pout, top and bottom rings between the two."""
        n = len(Pin); m = n if closed else n - 1
        s = 0.0
        for i in range(m):
            j = (i + 1) % n; a, b = Pout[i], Pout[j]; l = math.hypot(b[0] - a[0], b[1] - a[1])
            if front: self.wall(a, b, y0, y1, role, s, s + l)
            if inner: self.wall(Pin[j], Pin[i], y0, y1, role, s + l, s)
            for y, up in ((y1, True), (y0, False)):
                if (up and not top) or (not up and not bottom): continue
                q = [Pin[i], Pin[j], Pout[j], Pout[i]]
                self.face([(x, y, z) for x, z in q], [self.plan_uv(role, x, z) for x, z in q], role, (0, 1 if up else -1, 0))
            s += l
    def box(self, x0, x1, y0, y1, z0, z1, role, bottom=False):
        P = [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
        self.prism(ccw(P), y0, y1, role, top=role, bottom=role if bottom else False)
    def cyl(self, cx, cz, r, y0, y1, role, n=12, top=True):
        P = [(cx + r * math.cos(2 * PI * k / n), cz + r * math.sin(2 * PI * k / n)) for k in range(n)]
        self.prism(ccw(P), y0, y1, role, top=role if top else None)
    def beam(self, p0, p1, w, d, role, up=(0, 1, 0)):
        """Bar between two local points (game coords), section w x d."""
        a, b = Vector(p0), Vector(p1); t = (b - a).normalized(); u = Vector(up)
        if abs(t.dot(u)) > 0.99: u = Vector((1, 0, 0))
        s = t.cross(u).normalized(); u = s.cross(t).normalized()
        C = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        A = [a + s * (cx * w / 2) + u * (cy * d / 2) for cx, cy in C]; B = [b + s * (cx * w / 2) + u * (cy * d / 2) for cx, cy in C]
        L = (b - a).length
        for i in range(4):
            j = (i + 1) % 4; mid = (A[i] + A[j]) / 2 - a; nn = mid.normalized()
            self.face([tuple(A[i]), tuple(A[j]), tuple(B[j]), tuple(B[i])], [(0, 0), (w, 0), (w, L), (0, L)], role, tuple(nn))
        self.face([tuple(v) for v in B], [(0, 0), (w, 0), (w, d), (0, d)], role, tuple(t))
        self.face([tuple(v) for v in A], [(0, 0), (w, 0), (w, d), (0, d)], role, tuple(-t))
    # ---- facades
    def _bays(self, P, closed, bay):
        """Positions (point, tangent, outward normal) of bay boundaries along the polyline, runs stretched to whole bays (corners included once)."""
        out = []
        for run in runs_of(P, closed):
            segs = [(P[run[i]], P[run[i + 1]]) for i in range(len(run) - 1)]
            lens = [math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in segs]; L = sum(lens)
            nb = max(1, round(L / bay)); step = L / nb
            for k in range(nb if closed else nb + 1):
                s = k * step; acc = 0.0
                for (a, b), l in zip(segs, lens):
                    if s <= acc + l + 1e-6 or (a, b) == segs[-1]:
                        t = (s - acc) / l if l > 0 else 0; p = (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
                        tx, tz = (b[0] - a[0]) / l, (b[1] - a[1]) / l; out.append((p, (tx, tz), (tz, -tx), k == 0)); break
                    acc += l
        return out
    def curtain(self, P, y0, y1, storey, glass, frame, depth=0.14, mull=0.07, transom=0.10, closed=True, parapet=1.1, roof='roof', roof_y=None, mid=None, ybase=None):
        """Curtain wall on footprint P (outer line): glass sheet `depth` behind it, mullions and floor transoms (LOD0 only), a parapet of the same glass
        above the roof (roof slab at `roof_y`, default y1) with an inner face and a coping. `mid`: extra transom height in each storey."""
        ybase = y0 if ybase is None else ybase
        G = offset(P, -depth, closed); top = y1 + parapet
        self.walls(G, y0, top, glass, closed, ybase=ybase, storey=storey)
        bay = self.tile(glass)['bay'] if self.tile(glass) else 1.5
        with self.detail(max(self.lod, 1)):
            for (p, t, n, corner) in self._bays(G, closed, bay):
                w = mull * (1.6 if corner else 1.0)
                a = (p[0] - t[0] * w / 2, p[1] - t[1] * w / 2); b = (p[0] + t[0] * w / 2, p[1] + t[1] * w / 2)
                ao = (a[0] + n[0] * depth, a[1] + n[1] * depth); bo = (b[0] + n[0] * depth, b[1] + n[1] * depth)
                self.wall(ao, bo, y0, top, frame, nrm=n)
                self.wall(a, ao, y0, top, frame, nrm=(-t[0], -t[1])); self.wall(bo, b, y0, top, frame, nrm=t)
                self.face([(a[0], top, a[1]), (b[0], top, b[1]), (bo[0], top, bo[1]), (ao[0], top, ao[1])], [(0, 0)] * 4, frame, (0, 1, 0))
            ys = []
            y = ybase
            while y < top - 0.3:
                if y > y0 + 0.2: ys.append((y - transom / 2, y + transom / 2))
                if mid and y + mid < top - 0.3 and y + mid > y0 + 0.2: ys.append((y + mid - transom * 0.35, y + mid + transom * 0.35))
                y += storey
            O = offset(P, -0.01, closed)
            for a, b in ys: self.band(G, O, a, b, frame, closed)
        # parapet: inner face and coping, roof slab
        I = offset(P, -depth - 0.25, closed)
        self.band(I, offset(P, 0.0, closed), top, top + 0.06, frame, closed, bottom=False)
        self.walls(I[::-1] if closed else I, roof_y or y1, top, frame, closed)
        if closed and roof: self.cap(I, roof_y or y1, roof)
    def punched(self, P, y0, storeys, storey, wall, glass, bay, win, sill, head, depth=0.25, closed=True, top_band=0.6, base=None, ybase=None, pier_role=None, jamb=None):
        """Wall with windows: glass sheet `depth` behind P; on P solid bands from each head to the next sill and piers between windows (`win` wide
        within each `bay`). base: height of a solid plinth below the first sill (default sill). Returns the top height."""
        ybase = y0 if ybase is None else ybase
        G = offset(P, -depth, closed); ytop = y0 + storeys * storey + top_band
        self.walls(G, y0, ytop, glass, closed, ybase=ybase, storey=storey)
        bands = [(y0, y0 + (base if base is not None else sill))]
        for k in range(storeys):
            yf = y0 + k * storey; hi = (y0 + (k + 1) * storey + sill) if k < storeys - 1 else ytop
            bands.append((yf + head, hi))
        for a, b in bands:
            self.band(G, P, a, b, wall, closed, bottom=a > y0 + 0.01)
        pr = pier_role or wall; pw = bay - win
        if pw > 0.02:
            for (p, t, n, corner) in self._bays(P, closed, bay):
                q = (p[0] - n[0] * depth, p[1] - n[1] * depth)
                a = (p[0] - t[0] * pw / 2, p[1] - t[1] * pw / 2); b = (p[0] + t[0] * pw / 2, p[1] + t[1] * pw / 2)
                ai = (a[0] - n[0] * depth, a[1] - n[1] * depth); bi = (b[0] - n[0] * depth, b[1] - n[1] * depth)
                for k in range(storeys):
                    yf = y0 + k * storey; ya, yb = yf + (sill if k or base is None else base), yf + head
                    if k == 0 and base is not None: ya = y0 + base
                    self.wall(a, b, ya, yb, pr, nrm=n)
                    with self.detail(self.lod if jamb is None else max(jamb, self.lod)):          # jamb: detail level of the pier sides (S0023: far LODs drop them)
                        self.wall(ai, a, ya, yb, pr, nrm=(-t[0], -t[1])); self.wall(b, bi, ya, yb, pr, nrm=t)
        return ytop

    def object(self):
        me = bpy.data.meshes.new(self.name); self.bm.to_mesh(me)
        o = bpy.data.objects.new(self.name, me); bpy.context.scene.collection.objects.link(o); return o

# ------------------------------------------------------------------ tiling textures (numpy; every map periodic)
def rgb(h): return np.array([(h >> s & 255) / 255 for s in (16, 8, 0)])
def _grid(px): u = (np.arange(px) + 0.5) / px; U, V = np.meshgrid(u, u); return U, 1 - V        # arrays are images (row 0 = top, saved flipped): V = 1 at row 0
def _normal_from_height(h, strength):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5
    nx, ny = -gx * strength, gy * strength                     # rows run down the image, against +V
    nz = np.ones_like(nx); l = np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.stack([nx / l * 0.5 + 0.5, ny / l * 0.5 + 0.5, nz / l * 0.5 + 0.5], -1)
def _pernoise(px, cells, seed, octaves=3):
    from pipeline import _periodic_noise
    return _periodic_noise(px, cells, seed, octaves)

def curtain_texture(folder, name, px, bays, storeys, bay_m, storey, glass, glass2, mull, spandrel=None, sp_h=0.0, mid=None, mull_m=0.07, seed=1,
                    lit=0.35, var=0.10, dark_p=0.06, light_p=0.05, rough=(0.05, 0.12), metal=0.85, warp=1.0, blind_p=0.0, tr_m=0.09, sky=None, low=None):
    """Glass facade texture: `bays` x `storeys` cells of bay_m x storey metres; mullions `mull_m` wide, a floor transom, optional `mid` transom
    (metres above the floor) and an opaque spandrel band of `sp_h` m (colour `spandrel`). Per pane: brightness variation, a few dark or light panes,
    a slight tilt in the normal map (reflections break up pane by pane as on a real curtain wall). Emission: about `lit` of the bays lit warm with a
    brighter strip under the ceiling. Returns the file paths.
    sky (S0023): (cloud colour, strength 0..1, noise cells): a cloudy sky mirrored in the glass, jumping a little from pane to pane; use it with a light glass colour
    and metal about 0.3 (a dark glass at metal 0.85 mirrors the dim environment of the game and reads black). low: glass colour of the lowest pane of each storey (with `mid`)."""
    rng = np.random.default_rng(seed); U, V = _grid(px)
    cu, cv = U * bays, V * storeys; iu, iv = np.floor(cu).astype(int), np.floor(cv).astype(int); fu, fv = cu - iu, cv - iv
    ym = fv * storey; xm = fu * bay_m
    rows = sorted(set([0.0, storey] + ([mid] if mid else []) + ([sp_h] if sp_h else [])))
    pane_row = np.clip(np.digitize(ym, rows[1:-1]), 0, len(rows) - 2); nr = len(rows) - 1
    key = ((iv % storeys) * bays + (iu % bays)) * nr + pane_row; ncell = storeys * bays * nr
    tint = 1 + rng.normal(0, var, ncell); kind = rng.random(ncell); mixk = rng.random(ncell)
    tu, tv = rng.normal(0, 1, ncell), rng.normal(0, 1, ncell)
    g1, g2 = rgb(glass), rgb(glass2)
    col = g1[None, None] * (1 - mixk[key][..., None]) + g2[None, None] * mixk[key][..., None]
    if low is not None: col = np.where((pane_row == 0)[..., None], rgb(low)[None, None] * (0.94 + 0.12 * mixk[key])[..., None], col)
    if sky:
        cl = _pernoise(px, sky[2], seed + 31, 5); cl = np.clip((cl - np.percentile(cl, 42)) / (np.percentile(cl, 96) - np.percentile(cl, 42)), 0, 1)
        r2 = np.random.default_rng(seed + 77); sh = r2.integers(0, max(1, px // 12), ncell); w = r2.uniform(0.35, 1.0, ncell)       # own generator: the other looks keep their panes
        cl = cl[np.arange(px)[:, None], (np.arange(px)[None] + sh[key]) % px] * w[key] * sky[1]
        col = col * (1 - cl[..., None]) + rgb(sky[0])[None, None] * cl[..., None]
    col = col * tint[key][..., None]
    dk = kind[key] < dark_p; col[dk] *= 0.55
    lt = kind[key] > 1 - light_p; col[lt] = col[lt] * 1.3 + 0.03
    lo = np.array(rows)[pane_row]; hi = np.array(rows)[pane_row + 1]; pv = (ym - lo) / (hi - lo)
    col *= (0.9 + 0.16 * pv)[..., None]
    if blind_p:
        bl = (rng.random(ncell) < blind_p)[key] & (pv > rng.random(ncell)[key] * 0.6 + 0.35) & (ym > (sp_h or 0.9))
        col[bl] = col[bl] * 0.55 + rgb(0xc4bba8) * 0.45
    if spandrel is not None and sp_h:
        sp = ym < sp_h; col[sp] = rgb(spandrel) * (1 + 0.05 * rng.normal(0, 1, ncell))[key][sp][..., None]
    du = np.minimum(xm, bay_m - xm); dv = np.full_like(ym, 9.0)
    for y in rows: dv = np.minimum(dv, np.abs(ym - y))
    frame = (du < mull_m / 2) | (dv < tr_m / 2)
    col[frame] = rgb(mull) * (0.95 + 0.1 * (du[frame] < mull_m / 4))[..., None]
    orm = np.zeros((px, px, 3)); orm[..., 0] = 1.0; orm[..., 1] = (rough[0] + (rough[1] - rough[0]) * rng.random(ncell))[key]; orm[..., 2] = metal
    if spandrel is not None and sp_h: orm[..., 1][ym < sp_h] = rough[1] + 0.06
    orm[frame, 1] = 0.45; orm[frame, 2] = 0.55
    edge = np.clip(np.minimum(du - mull_m / 2, dv - tr_m / 2) / 0.04, 0, 1)
    h = (1 - edge) * -0.6 + warp * 0.35 * (tu[key] * (fu - 0.5) * bay_m + tv[key] * pv)
    nrm = _normal_from_height(h, 1.0)
    cell = (iv % storeys) * bays + (iu % bays)
    on = (rng.random(storeys * bays) < lit)[cell]; lvl = (0.5 + 0.35 * rng.random(storeys * bays))[cell]
    vis = ~frame & (ym > max(sp_h, 0.85)) & on
    emit = np.zeros((px, px, 3)); warm = rgb(0xffc477)
    emit[vis] = warm[None] * (lvl[vis] * (0.7 + 0.6 * (ym[vis] > storey - 0.6)))[..., None]
    paths = {k: os.path.join(folder, f'{name}_{k}.png') for k in ('col', 'nrm', 'orm', 'emit')}
    _save(paths['col'], np.clip(col, 0, 1)); _save(paths['nrm'], nrm, colour=False); _save(paths['orm'], orm, colour=False); _save(paths['emit'], np.clip(emit, 0, 1))
    return paths

def panel_texture(folder, name, px, period, pw, ph, c1, c2, joint=0x8a8070, joint_m=0.008, seed=2, pores=0.0, veins=0.0, rough=0.7, metal=0.0, stagger=False, var=0.05):
    """Stone or metal cladding panels pw x ph metres (period a multiple of both), stack or running bond, per-panel tint, travertine pores and veins."""
    rng = np.random.default_rng(seed); U, V = _grid(px); X, Y = U * period, V * period
    r = np.floor(Y / ph).astype(int); off = (r % 2) * 0.5 * pw if stagger else 0
    c = np.floor((X + off) / pw).astype(int); fx = (X + off) / pw - c; fy = Y / ph - r
    nr, nc = int(round(period / ph)), int(round(period / pw)) + 1
    key = (r % nr) * nc + (c % nc)
    t = rng.random(nr * nc)[key] * min(1.0, var * 8); b = (1 + rng.normal(0, var, nr * nc))[key]
    col = (rgb(c1)[None, None] * (1 - t[..., None]) + rgb(c2)[None, None] * t[..., None]) * b[..., None]
    n1 = _pernoise(px, 24, seed + 3, 3); n2 = _pernoise(px, 6, seed + 4, 2)
    col *= (0.94 + 0.1 * n2)[..., None]
    h = np.zeros((px, px))
    if veins:                                                                     # travertine: horizontal streaks
        streak = _pernoise(px, 40, seed + 5, 2)[:, :] ; streak = np.roll(streak, 0, 0)
        sv = np.sin(Y / period * 2 * PI * 23 + n1 * 6) * 0.5 + 0.5
        col *= (1 - veins * (sv ** 6))[..., None]
    if pores:
        pr = rng.random((px, px)) < pores * 0.02
        pr = pr | np.roll(pr, 1, 1); col[pr] *= 0.7; h[pr] -= 0.5
    jd = np.minimum(np.minimum(fx, 1 - fx) * pw, np.minimum(fy, 1 - fy) * ph)
    j = jd < joint_m; col[j] = rgb(joint)
    h += np.clip(jd / 0.01, 0, 1)
    orm = np.zeros((px, px, 3)); orm[..., 0] = 1; orm[..., 1] = rough + 0.08 * (n1 - 0.5); orm[..., 2] = metal; orm[j, 1] = 0.9
    paths = {k: os.path.join(folder, f'{name}_{k}.png') for k in ('col', 'nrm', 'orm')}
    _save(paths['col'], np.clip(col, 0, 1)); _save(paths['nrm'], _normal_from_height(h, 1.2), colour=False); _save(paths['orm'], orm, colour=False)
    return paths

def seam_texture(folder, name, px, period, seam, c1, c2, rough=0.35, metal=0.8, seed=4):
    """Standing-seam metal roof: ribs every `seam` metres along u, faint sheet tint variation."""
    rng = np.random.default_rng(seed); U, V = _grid(px); X = U * period
    n = int(round(period / seam)); c = np.floor(X / seam).astype(int); fx = X / seam - c
    t = rng.random(n)[c % n]
    col = rgb(c1)[None, None] * (1 - t[..., None] * 0.5) + rgb(c2)[None, None] * (t[..., None] * 0.5)
    rib = np.exp(-((np.minimum(fx, 1 - fx) * seam) / 0.025) ** 2)
    col = col * (1 - 0.15 * rib[..., None]) + 0.12 * rib[..., None] * np.exp(-((fx - 0.02) / 0.02) ** 2)[..., None]
    col *= (0.95 + 0.08 * _pernoise(px, 4, seed + 1, 2))[..., None]
    h = rib * 1.5
    orm = np.zeros((px, px, 3)); orm[..., 0] = 1; orm[..., 1] = rough + 0.1 * _pernoise(px, 8, seed + 2, 2); orm[..., 2] = metal
    paths = {k: os.path.join(folder, f'{name}_{k}.png') for k in ('col', 'nrm', 'orm')}
    _save(paths['col'], np.clip(col, 0, 1)); _save(paths['nrm'], _normal_from_height(h, 2.0), colour=False); _save(paths['orm'], orm, colour=False)
    return paths

# ------------------------------------------------------------------ materials
def _src_material(role):
    """Cycles bake source of an atlas role: base colour, optional noise into a second colour (over 'pat', metres)."""
    r = ROLES[role]; m = bpy.data.materials.new(f'src_{role}'); m.use_nodes = True; nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial'); bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled'); nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    if r['col2'] is not None:
        uvn = nt.nodes.new('ShaderNodeUVMap'); uvn.uv_map = 'pat'
        nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 1.0 / r['noise']; nz.inputs['Detail'].default_value = 3
        nt.links.new(uvn.outputs['UV'], nz.inputs['Vector'])
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs['A'].default_value = srgb(r['col']); mx.inputs['B'].default_value = srgb(r['col2'])
        nt.links.new(nz.outputs['Fac'], mx.inputs['Factor']); nt.links.new(mx.outputs['Result'], bsdf.inputs['Base Color'])
    else: bsdf.inputs['Base Color'].default_value = srgb(r['col'])
    return m
def _emit_material(role, mode):
    r = ROLES[role]; m = bpy.data.materials.new(f'em_{mode}_{role}'); m.use_nodes = True; nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial'); e = nt.nodes.new('ShaderNodeEmission'); nt.links.new(e.outputs['Emission'], out.inputs['Surface'])
    if mode == 'emit':
        c = srgb(r['emit'][0]); k = r['emit'][1]; e.inputs['Color'].default_value = (c[0] * k, c[1] * k, c[2] * k, 1)
    else: e.inputs['Color'].default_value = (0.0, r['rough'], r['metal'], 1)
    return m
def _set_slots(o, mats):
    o.data.materials.clear()
    for m in mats: o.data.materials.append(m)
    bm = bmesh.new(); bm.from_mesh(o.data); lay = bm.faces.layers.int.get('role')
    for f in bm.faces: f.material_index = f[lay]
    bm.to_mesh(o.data); bm.free()

def tile_material(name, paths, atlas_orm=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial'); bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled'); nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    def tex(p, cs):
        img = bpy.data.images.load(p); img.colorspace_settings.name = cs; t = nt.nodes.new('ShaderNodeTexImage'); t.image = img; t.extension = 'REPEAT'; return t
    tc = tex(paths['col'], 'sRGB'); nt.links.new(tc.outputs['Color'], bsdf.inputs['Base Color'])
    to = tex(paths['orm'], 'Non-Color'); sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(to.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness']); nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
    tn = tex(paths['nrm'], 'Non-Color'); nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    if paths.get('emit'):
        te = tex(paths['emit'], 'sRGB'); nt.links.new(te.outputs['Color'], bsdf.inputs['Emission Color']); bsdf.inputs['Emission Strength'].default_value = 1.0
    if atlas_orm is not None:
        uvn = nt.nodes.new('ShaderNodeUVMap'); uvn.uv_map = 'ao'
        ta = nt.nodes.new('ShaderNodeTexImage'); ta.image = atlas_orm; nt.links.new(uvn.outputs['UV'], ta.inputs['Vector'])
        s2 = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(ta.outputs['Color'], s2.inputs['Color'])
        g = bpy.data.node_groups.get('glTF Material Output') or bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        if 'Occlusion' not in [s.name for s in g.interface.items_tree]: g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
        gn = nt.nodes.new('ShaderNodeGroup'); gn.node_tree = g; gn.label = 'glTF Material Output'; nt.links.new(s2.outputs['Red'], gn.inputs['Occlusion'])
    return m

# ------------------------------------------------------------------ assembly
def _lod_copy(src, name, drop, planar_deg, weld=False):
    """weld: join the role parts again first. Unwelded, the dissolve straightens the border of a flat face (a coping, a soffit) across a slight bend of the
    facade, and it parts from the wall below by a few centimetres."""
    d = src.copy(); d.data = src.data.copy(); d.name = name; d.data.name = name; bpy.context.scene.collection.objects.link(d)
    bm = bmesh.new(); bm.from_mesh(d.data); lay = bm.faces.layers.int.get('lod')
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[lay] in drop], context='FACES')
    if weld: bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
    bm.to_mesh(d.data); bm.free()
    m = d.modifiers.new('plan', 'DECIMATE'); m.decimate_type = 'DISSOLVE'; m.angle_limit = math.radians(planar_deg); m.delimit = {'UV', 'MATERIAL'}
    d.modifiers.new('tri', 'TRIANGULATE'); evaluated_copy(d)
    return d

def preview_world():
    sc = bpy.context.scene; sc.render.engine = 'BLENDER_EEVEE'
    w = bpy.data.worlds.new('sky'); sc.world = w; w.use_nodes = True; nt = w.node_tree
    bg = nt.nodes['Background']; tc = nt.nodes.new('ShaderNodeTexCoord'); sx = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Generated'], sx.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB'); cr = ramp.color_ramp
    cr.elements[0].position = 0.40; cr.elements[0].color = srgb(0x6b6a5e); cr.elements[1].position = 1.0; cr.elements[1].color = srgb(0x3d6fb4)
    e = cr.elements.new(0.5); e.color = srgb(0xd9e2ea); e2 = cr.elements.new(0.62); e2.color = srgb(0xa9c3e0)
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = -1; mr.inputs['From Max'].default_value = 1
    nt.links.new(sx.outputs['Z'], mr.inputs['Value']); nt.links.new(mr.outputs['Result'], ramp.inputs['Fac']); nt.links.new(ramp.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 1.0
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.5; sun.data.angle = math.radians(2)
    sun.rotation_euler = (math.radians(50), 0, math.radians(-35)); sc.collection.objects.link(sun)
    g = bpy.data.objects.new('ground', bpy.data.meshes.new('ground')); sc.collection.objects.link(g)
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=600); bm.to_mesh(g.data); bm.free()
    gm = bpy.data.materials.new('ground'); gm.use_nodes = True; gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = srgb(0x7d7f74); g.data.materials.append(gm)
    sc.render.resolution_x, sc.render.resolution_y = 1280, 800; sc.render.image_settings.file_format = 'PNG'
    try: sc.view_settings.view_transform = 'AgX'
    except Exception: pass

def _split_pieces(objs, pieces):
    """Copies of the LOD objects, one per piece: faces of piece i, moved by -origin (game x, y, z), named `<piece>_LOD<n>`."""
    out = []
    for li, src in enumerate(objs):
        for pi, (pname, org) in enumerate(pieces):
            me = src.data.copy(); bm = bmesh.new(); bm.from_mesh(me); lay = bm.faces.layers.int.get('piece')
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[lay] != pi], context='FACES')
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
            if not bm.faces: bm.free(); continue
            ox, oy, oz = org
            for v in bm.verts: v.co.x -= ox; v.co.y += oz; v.co.z -= oy                 # Blender (x, -z, y) of the game frame
            bm.to_mesh(me); bm.free(); me.attributes.remove(me.attributes['piece'])
            o = bpy.data.objects.new(f'{pname}_LOD{li}', me); me.name = o.name; bpy.context.scene.collection.objects.link(o); out.append(o)
    return out

def assemble(name, fb, out_glb, argv, size=1024, tiles=None, views=None, lods=((1,), (1, 2)), planar=(1.0, 4.0), merge=0.001, pieces=None, double=(), drop0=(), shell=None):
    """tiles: {role: dict(paths=..., ao=bool)}. lods: per extra LOD the detail levels dropped; drop0: detail levels dropped from LOD0 (cheap stand-ins
    that only the far LODs carry). pieces: [(node name, (x, y, z) origin)] indexed by the `piece` face attribute (FB.part): the GLB then holds
    `<node>_LOD<n>` per piece, each moved to its own origin, all on one atlas. double: tiling roles whose material is double-sided (thin cloth).
    shell: dict of arguments for shellcheck.check ({} for the defaults): stop with exit code 1 and write nothing when a LOD has a hole (None = no check).
    Writes the GLB, renders previews; returns the LOD objects."""
    def opt(k, d): return argv[argv.index(k) + 1] if k in argv else d
    SIZE = int(opt('--size', size)); PREVIEWS = opt('--previews', None); STAGE = opt('--stage', 'full'); tiles = tiles or {}
    t0 = time.time(); ob = fb.object()
    bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=merge); bm.to_mesh(ob.data); bm.free()
    for p in ob.data.polygons: p.use_smooth = False
    log(name, 'LOD0 triangles', tri_count(ob))
    if STAGE == 'geom':
        mats = []
        for r in ORDER:
            m = bpy.data.materials.new('flat_' + r); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
            b.inputs['Base Color'].default_value = srgb(ROLES[r]['col']); b.inputs['Roughness'].default_value = ROLES[r]['rough']; b.inputs['Metallic'].default_value = ROLES[r]['metal']; mats.append(m)
        _set_slots(ob, mats); joined = ob
    else:
        work = os.path.join(tempfile.gettempdir(), f'{name}_work'); os.makedirs(work, exist_ok=True)
        # split by role: atlas roles + tiling roles that want baked occlusion get atlas space; the other tiling roles a dead corner
        parts = {}
        for ri, role in enumerate(ORDER):
            bm = bmesh.new(); bm.from_mesh(ob.data); lay = bm.faces.layers.int.get('role')
            dele = [f for f in bm.faces if f[lay] != ri]
            if len(dele) == len(bm.faces): bm.free(); continue
            bmesh.ops.delete(bm, geom=dele, context='FACES'); me = bpy.data.meshes.new(f'{name}_{role}'); bm.to_mesh(me); bm.free()
            o = bpy.data.objects.new(f'{name}_{role}', me); bpy.context.scene.collection.objects.link(o); parts[role] = o
        bpy.data.objects.remove(ob)
        dead = {r: parts.pop(r) for r in list(parts) if r in tiles and not tiles[r].get('ao')}
        for r in parts:
            if r in tiles: lib.ROLES[r]['density'] = tiles[r].get('density', 0.3)
        joined = unwrap_roles(parts, SIZE); joined.name = f'{name}_LOD0'
        for o in dead.values():
            l = o.data.uv_layers.new(name='atlas')
            for d in l.data: d.uv = (0.9995, 0.9995)
        if dead:
            _select_only([joined] + list(dead.values())); bpy.context.view_layer.objects.active = joined; bpy.ops.object.join(); joined = bpy.context.view_layer.objects.active
        log('atlas texel density', round(lib.texel_density(joined, SIZE), 1), 'px/m')
        imgs = make_images(SIZE)
        _set_slots(joined, [_src_material(r) for r in ORDER]); bake(joined, imgs['color'], 'DIFFUSE_COLOR', samples=1)
        t = time.time(); bake(joined, imgs['ao'], 'AO', samples=48); log('baked AO', round(time.time() - t, 1), 's')
        _set_slots(joined, [_emit_material(r, 'emit') for r in ORDER]); bake(joined, imgs['emit'], 'EMIT', samples=1)
        _set_slots(joined, [_emit_material(r, 'orm') for r in ORDER]); imgs['orm'].colorspace_settings.name = 'Non-Color'; bake(joined, imgs['orm'], 'EMIT', samples=1)
        finish_images(imgs); save_images(imgs, work)
        mats = [_atlas_material(f'{name}_atlas', imgs)]; slot = {}
        for i, (role, cfg) in enumerate(tiles.items()):
            mats.append(tile_material(f'{name}_{role}', cfg['paths'], imgs['orm'] if cfg.get('ao') else None)); slot[role] = i + 1
        me = joined.data; me.materials.clear()
        for m in mats: m.use_backface_culling = True; me.materials.append(m)          # glTF doubleSided: false
        for role in double:
            if role in slot: mats[slot[role]].use_backface_culling = False
        bm = bmesh.new(); bm.from_mesh(me); lay = bm.faces.layers.int.get('role'); puv = bm.loops.layers.uv['pat']; auv = bm.loops.layers.uv['atlas']
        want_ao = any(c.get('ao') for c in tiles.values()); auv2 = bm.loops.layers.uv.new('ao') if want_ao else None
        for f in bm.faces:
            role = ORDER[f[lay]]
            if auv2 is not None:
                for l in f.loops: l[auv2].uv = l[auv].uv.copy()
            if role in slot:
                f.material_index = slot[role]
                for l in f.loops: l[auv].uv = l[puv].uv.copy()
            else: f.material_index = 0
        bm.to_mesh(me); bm.free(); me.uv_layers.remove(me.uv_layers['pat'])
        for p in me.polygons: p.use_smooth = False
    objs = [joined]
    for i, drop in enumerate(lods): objs.append(_lod_copy(joined, f'{name}_LOD{i + 1}', set(drop), planar[min(i, len(planar) - 1)], weld=shell is not None))
    if drop0:
        bm = bmesh.new(); bm.from_mesh(joined.data); lay = bm.faces.layers.int.get('lod')
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[lay] in set(drop0)], context='FACES'); bm.to_mesh(joined.data); bm.free()
    tri = evaluated_copy  # noqa
    for o in objs:
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_area() < 1e-9], context='FACES'); bm.to_mesh(o.data); bm.free()
        for k in [a.name for a in o.data.attributes if a.name in ('role', 'lod') or (a.name == 'piece' and not pieces)]: o.data.attributes.remove(o.data.attributes[k])
        o.data.validate(verbose=False, clean_customdata=False)
    log(name, 'triangles', [tri_count(o) for o in objs])
    if shell is not None: shellcheck.require_closed(objs, log, **shell)
    if STAGE != 'geom':
        if pieces:
            split = _split_pieces(objs, pieces); export_glb(split, out_glb)
            log(name, 'pieces', {o.name: tri_count(o) for o in split})
            for o in split: bpy.data.objects.remove(o)
        else: export_glb(objs, out_glb, pos_bits=14 if shell is None else 18)
    if PREVIEWS and views:
        os.makedirs(PREVIEWS, exist_ok=True); preview_world()
        for m in bpy.data.materials:
            if m.use_nodes and 'Principled BSDF' in m.node_tree.nodes: m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 0.0
        for o in objs[1:]: o.hide_render = True
        for vname, (eye, tgt, lens) in views.items(): render_view(os.path.join(PREVIEWS, f'{name}-{vname}.png'), eye, tgt, lens)
        if '--lods' in argv:
            vname = list(views)[0]; eye, tgt, lens = views[vname]
            for o in objs: o.hide_render = True
            for i, o in enumerate(objs): o.hide_render = False; render_view(os.path.join(PREVIEWS, f'{name}-lod{i}.png'), eye, tgt, lens); o.hide_render = True
    log(name, 'done', round(time.time() - t0, 1), 's')
    return objs

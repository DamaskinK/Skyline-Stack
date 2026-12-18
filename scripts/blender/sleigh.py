"""Santa's Sleigh & Reindeer Team for S0012 Ticket 04 (Christmas Kosice).

Run headless via Blender 5.3:
    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
        -P scripts/blender/sleigh.py -- assets/models/sleigh.glb \
        [--previews work/tasks/S0012-christmas-kosice/shots/04] [--size 512]

Original stylized low-poly design matching Kosice landmarks & winter kits (zero brand marks).
Coordinate frame (GAME / Three.js coordinates, 1 unit = 1 m):
  +Z : forward flight direction (reindeer noses at +Z, sleigh tail at -Z)
  +Y : up (bottom of sleigh runners sits at y = 0.0)
  +X : sleigh's left (-X is sleigh's right)
  Origin (0, 0, 0): horizontally centered near the formation midpoint, y = 0 at runner base.

Node contract (three LODs, identical 5-mesh rig under each LOD group):
  sleigh_LOD0 / sleigh_LOD1 / sleigh_LOD2     (Empty group at (0, 0, 0))
    sleigh_body_LOD<n>                        origin (0, 0, 0)       — sleigh, Santa, gifts, lantern, harnesses, reins, 4 reindeer bodies/heads/antlers
    sleigh_legs_lead_f_LOD<n>                 origin (0, 1.34, 4.57) — lead pair front legs (pivot at shoulders)
    sleigh_legs_lead_b_LOD<n>                 origin (0, 1.36, 3.43) — lead pair back legs (pivot at hips)
    sleigh_legs_rear_f_LOD<n>                 origin (0, 1.18, 1.72) — rear pair front legs (pivot at shoulders)
    sleigh_legs_rear_b_LOD<n>                 origin (0, 1.20, 0.58) — rear pair back legs (pivot at hips)

Gallop animation in Three.js (single sin wave, local X rotation around each pivot):
  lead_f.rotation.x =  Math.sin(t) * 0.44;
  lead_b.rotation.x = -Math.sin(t + 0.45) * 0.44;
  rear_f.rotation.x =  Math.sin(t + 1.15) * 0.44;
  rear_b.rotation.x = -Math.sin(t + 1.60) * 0.44;

Material & draw calls:
  1 shared PBR atlas material (`sleigh_atlas`) across all 5 meshes and all 3 LODs:
    - BaseColor (WebP): painted festive palette + subtle procedural surface grain + Cycles-baked AO (LOD0) + swatch strip (LOD1/2)
    - ORM (WebP): R = baked glTF Occlusion, G = Roughness, B = Metallic
    - Emissive (WebP): warm front carriage lantern glass, sleigh rail fairy lights, and Rudolph's glowing cherry-red nose
  Total draw calls per active LOD: 5 (1 material, 5 meshes).
"""
import os
import sys
import math
import time
import json
import struct
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix
from lib import reset, cli, log, srgb, export_glb, preview_scene, render_view

PI = math.pi
UP = Vector((0.0, 1.0, 0.0))

# ------------------------------------------------------------------ pivots & layout constants (game coords)
PIVOTS = {
    'body':        (0.0, 0.00, 0.00),
    'legs_lead_f': (0.0, 1.34, 4.57),
    'legs_lead_b': (0.0, 1.36, 3.43),
    'legs_rear_f': (0.0, 1.18, 1.72),
    'legs_rear_b': (0.0, 1.20, 0.58),
}
LANTERN_BULB_POS = (0.0, 1.90, -0.96)
RUDOLPH_NOSE_POS = (-0.719, 2.361, 5.475)

# ------------------------------------------------------------------ material roles
# (base_hex, rough, metal, emit_hex, emit_strength, noise_amp)
ROLES = {
    'sleigh_red':      (0xc81c26, 0.30, 0.08, 0x000000, 0.0, 0.05),
    'sleigh_red_dark': (0x85121a, 0.42, 0.05, 0x000000, 0.0, 0.06),
    'gold':            (0xecba44, 0.24, 0.78, 0x000000, 0.0, 0.04),
    'gold_dark':       (0xb58328, 0.36, 0.68, 0x000000, 0.0, 0.05),
    'wood_dark':       (0x4b2919, 0.54, 0.00, 0x000000, 0.0, 0.08),
    'velvet_seat':     (0x7c1424, 0.84, 0.00, 0x000000, 0.0, 0.05),
    'santa_red':       (0xd62028, 0.80, 0.00, 0x000000, 0.0, 0.05),
    'fur_white':       (0xf7f4ee, 0.92, 0.00, 0x000000, 0.0, 0.04),
    'beard_white':     (0xf1eee8, 0.88, 0.00, 0x000000, 0.0, 0.05),
    'skin':            (0xf2bfa0, 0.70, 0.00, 0x000000, 0.0, 0.03),
    'cheek':           (0xe88378, 0.66, 0.00, 0x000000, 0.0, 0.02),
    'dark_leather':    (0x1f1e22, 0.40, 0.08, 0x000000, 0.0, 0.04),
    'mitten_green':    (0x21623d, 0.82, 0.00, 0x000000, 0.0, 0.05),
    'sack_burlap':     (0x8e5c34, 0.90, 0.00, 0x000000, 0.0, 0.09),
    'gift_green':      (0x247848, 0.40, 0.08, 0x000000, 0.0, 0.03),
    'gift_blue':       (0x285ea8, 0.38, 0.08, 0x000000, 0.0, 0.03),
    'gift_gold':       (0xe8b436, 0.34, 0.25, 0x000000, 0.0, 0.03),
    'gift_plum':       (0x942c6c, 0.40, 0.08, 0x000000, 0.0, 0.03),
    'gift_teal':       (0x248692, 0.40, 0.08, 0x000000, 0.0, 0.03),
    'gift_white':      (0xf2efe8, 0.44, 0.05, 0x000000, 0.0, 0.03),
    'deer_coat':       (0x915b38, 0.80, 0.00, 0x000000, 0.0, 0.07),
    'deer_dark':       (0x5a351e, 0.82, 0.00, 0x000000, 0.0, 0.07),
    'deer_cream':      (0xe8d7bc, 0.86, 0.00, 0x000000, 0.0, 0.05),
    'deer_ear_in':     (0xd29c84, 0.78, 0.00, 0x000000, 0.0, 0.04),
    'antler':          (0xdfcfb4, 0.62, 0.00, 0x000000, 0.0, 0.06),
    'antler_base':     (0xa68c6e, 0.68, 0.00, 0x000000, 0.0, 0.06),
    'harness_red':     (0xbd1e26, 0.52, 0.05, 0x000000, 0.0, 0.04),
    'harness_green':   (0x22643e, 0.72, 0.00, 0x000000, 0.0, 0.04),
    'rein_leather':    (0x522d18, 0.48, 0.06, 0x000000, 0.0, 0.05),
    'lantern_glow':    (0xffeba8, 0.22, 0.00, 0xffe48c, 1.0, 0.00),
    'bulb_glow':       (0xffd67a, 0.28, 0.00, 0xffba54, 1.0, 0.00),
    'rudolph_nose':    (0xf4221a, 0.20, 0.00, 0xff2616, 1.0, 0.00),
}
ROLE_NAMES = list(ROLES.keys())
ROLE_IDX = {name: i for i, name in enumerate(ROLE_NAMES)}


def _rgb_srgb(h):
    return np.array([(h >> s & 255) / 255.0 for s in (16, 8, 0)], dtype=np.float32)


def _g2b(p):
    """Game (x, y, z) -> Blender (x, -z, y)."""
    return (p[0], -p[2], p[1])


# ------------------------------------------------------------------ closed manifold mesh builder
class SolidBuilder:
    """Builds strictly closed, outward-oriented manifold shells in GAME coordinates.
    Every shell is automatically checked for positive signed volume so normals always point outward.
    """
    def __init__(self, pivot=(0.0, 0.0, 0.0)):
        self.pivot = Vector(pivot)
        self.verts = []     # local game Vector relative to pivot
        self.faces = []     # (tuple_of_vert_indices, role_idx, smooth_bool)
        self.stack = [Matrix.Identity(4)]

    class _At:
        def __init__(self, b, M):
            self.b, self.M = b, M
        def __enter__(self):
            self.b.stack.append(self.b.stack[-1] @ self.M)
        def __exit__(self, *a):
            self.b.stack.pop()

    def at(self, x=0.0, y=0.0, z=0.0, rx=0.0, ry=0.0, rz=0.0, s=1.0):
        M = (Matrix.Translation((x, y, z))
             @ Matrix.Rotation(ry, 4, 'Y')
             @ Matrix.Rotation(rx, 4, 'X')
             @ Matrix.Rotation(rz, 4, 'Z'))
        if isinstance(s, tuple):
            M = M @ Matrix.Diagonal((s[0], s[1], s[2], 1.0))
        elif s != 1.0:
            M = M @ Matrix.Diagonal((s, s, s, 1.0))
        return SolidBuilder._At(self, M)

    def _xform(self, p):
        return (self.stack[-1] @ Vector((p[0], p[1], p[2], 1.0))).to_3d() - self.pivot

    def add_shell(self, local_pts, shell_faces, default_role='sleigh_red', smooth=False):
        """Append one closed shell.
        shell_faces: list of (idx_tuple, role_or_None) OR idx_tuple.
        Automatically enforces positive signed volume (outward normals in right-handed game space).
        """
        base = len(self.verts)
        wpts = [self._xform(p) for p in local_pts]

        norm_faces = []
        for entry in shell_faces:
            if isinstance(entry, tuple) and len(entry) == 2 and isinstance(entry[0], (list, tuple)):
                fidx, r = entry
            else:
                fidx, r = entry, None
            norm_faces.append((tuple(fidx), ROLE_IDX[r or default_role]))

        # Compute 6x signed volume of the closed polyhedron
        vol6 = 0.0
        for fidx, _ in norm_faces:
            v0 = wpts[fidx[0]]
            for k in range(1, len(fidx) - 1):
                v1 = wpts[fidx[k]]
                v2 = wpts[fidx[k + 1]]
                vol6 += v0.dot(v1.cross(v2))
        flip = vol6 < 0.0

        self.verts.extend(wpts)
        for fidx, ridx in norm_faces:
            if flip:
                fidx = fidx[::-1]
            self.faces.append((tuple(base + i for i in fidx), ridx, smooth))

    def box(self, x0, x1, y0, y1, z0, z1, role='sleigh_red', smooth=False, face_roles=None):
        """Closed axis-aligned box. face_roles optional dict: keys '-x','+x','-y','+y','-z','+z'."""
        pts = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
        # idx = 4*ix + 2*iy + iz
        F = [
            ((0, 1, 3, 2), '-x'),
            ((4, 6, 7, 5), '+x'),
            ((0, 4, 5, 1), '-y'),
            ((2, 3, 7, 6), '+y'),
            ((0, 2, 6, 4), '-z'),
            ((1, 5, 7, 3), '+z'),
        ]
        fr = face_roles or {}
        self.add_shell(pts, [(idx, fr.get(k, role)) for idx, k in F], role, smooth)

    def cbox(self, cx, cy, cz, sx, sy, sz, role='sleigh_red', smooth=False, face_roles=None):
        self.box(cx - sx * 0.5, cx + sx * 0.5, cy - sy * 0.5, cy + sy * 0.5,
                 cz - sz * 0.5, cz + sz * 0.5, role, smooth, face_roles)

    def loft_rings(self, rings, role='sleigh_red', smooth=False, ring_roles=None,
                   cap0_role=None, cap1_role=None):
        """Closed loft through a list of rings (each ring = list of n local 3D points).
        Adds center vertices at both ends for clean manifold triangle-fan caps.
        ring_roles: optional callable(ring_i, seg_k) -> role_name.
        """
        m = len(rings)
        n = len(rings[0])
        pts = []
        for r in rings:
            pts.extend(r)
        c0_idx = len(pts)
        c0 = sum((Vector(p) for p in rings[0]), Vector()) / n
        pts.append(tuple(c0))
        c1_idx = len(pts)
        c1 = sum((Vector(p) for p in rings[-1]), Vector()) / n
        pts.append(tuple(c1))

        faces = []
        for i in range(m - 1):
            o0, o1 = i * n, (i + 1) * n
            for k in range(n):
                k1 = (k + 1) % n
                rr = ring_roles(i, k) if callable(ring_roles) else role
                faces.append(((o0 + k, o0 + k1, o1 + k1, o1 + k), rr))
        # Start cap & end cap (opposite windings)
        r_start = cap0_role or (ring_roles(0, 0) if callable(ring_roles) else role)
        r_end = cap1_role or (ring_roles(m - 2, 0) if callable(ring_roles) else role)
        for k in range(n):
            k1 = (k + 1) % n
            faces.append(((k1, k, c0_idx), r_start))
            o_last = (m - 1) * n
            faces.append(((o_last + k, o_last + k1, c1_idx), r_end))
        self.add_shell(pts, faces, role, smooth)

    def sphere(self, center, rx, ry, rz, role='fur_white', n_lon=10, n_lat=6,
               smooth=False, role_fn=None):
        """Closed UV ellipsoid with poles (0 open edges)."""
        cx, cy, cz = center
        pts = [(cx, cy - ry, cz)]  # south pole = 0
        for j in range(1, n_lat):
            phi = -PI * 0.5 + PI * j / n_lat
            cp, sp = math.cos(phi), math.sin(phi)
            for k in range(n_lon):
                th = 2.0 * PI * k / n_lon
                pts.append((cx + rx * cp * math.cos(th), cy + ry * sp, cz + rz * cp * math.sin(th)))
        north = len(pts)
        pts.append((cx, cy + ry, cz))

        faces = []
        def r_at(lat_f, k):
            return role_fn(lat_f, k) if callable(role_fn) else role

        # South cap
        for k in range(n_lon):
            k1 = (k + 1) % n_lon
            faces.append(((0, 1 + k, 1 + k1), r_at(-1.0, k)))
        # Middle bands
        for j in range(n_lat - 2):
            o0 = 1 + j * n_lon
            o1 = 1 + (j + 1) * n_lon
            lat_f = -1.0 + 2.0 * (j + 1.5) / n_lat
            for k in range(n_lon):
                k1 = (k + 1) % n_lon
                faces.append(((o0 + k, o1 + k, o1 + k1, o0 + k1), r_at(lat_f, k)))
        # North cap
        o_top = 1 + (n_lat - 2) * n_lon
        for k in range(n_lon):
            k1 = (k + 1) % n_lon
            faces.append(((o_top + k, north, o_top + k1), r_at(1.0, k)))
        self.add_shell(pts, faces, role, smooth)

    def tube(self, pts_list, radii, role='gold', n=6, smooth=False,
             aspect=(1.0, 1.0), ring_roles=None, cap_ext=0.0, closed=False):
        """Closed parallel-transport tube along a 3D polyline.
        If closed=True, pts_list forms a closed loop (no duplicate end point needed; connects last ring back to first with no caps).
        radii: float or list of floats matching pts_list.
        aspect: (scale_side, scale_up) for oval/rectangular bar cross-sections.
        cap_ext: if >0 (open tube only), extends rounded tapered tip slightly beyond endpoints.
        """
        P = [Vector(p) for p in pts_list]
        if closed and (P[-1] - P[0]).length < 1e-6:
            P = P[:-1]
        if isinstance(radii, (int, float)):
            R = [float(radii)] * len(P)
        else:
            R = [float(r) for r in radii[:len(P)]]
        m = len(P)
        assert m >= (3 if closed else 2) and len(R) == m

        # Compute tangents
        tans = []
        for i in range(m):
            if closed:
                t = P[(i + 1) % m] - P[(i - 1) % m]
            elif i == 0:
                t = P[1] - P[0]
            elif i == m - 1:
                t = P[-1] - P[-2]
            else:
                t = P[i + 1] - P[i - 1]
            tans.append(t.normalized() if t.length > 1e-8 else Vector((0, 0, 1)))

        # Parallel transport frame
        t0 = tans[0]
        ref = UP if abs(t0.dot(UP)) < 0.92 else Vector((1.0, 0.0, 0.0))
        s = t0.cross(ref).normalized()
        u = s.cross(t0).normalized()
        frames = [(s, u)]
        for i in range(1, m):
            q = tans[i - 1].rotation_difference(tans[i])
            s = (q @ s).normalized()
            u = s.cross(tans[i]).normalized()
            s = tans[i].cross(u).normalized()
            frames.append((s, u))

        # For closed loops, distribute any holonomy twist evenly around the loop so the seam connects smoothly
        twist_per_step = 0.0
        if closed:
            q_close = tans[-1].rotation_difference(tans[0])
            s_back = (q_close @ frames[-1][0]).normalized()
            c_ang = max(-1.0, min(1.0, s_back.dot(frames[0][0])))
            s_ang = s_back.cross(frames[0][0]).dot(tans[0])
            twist_per_step = math.atan2(s_ang, c_ang) / m

        a0 = PI / n
        rings = []
        sx, sy = aspect
        for i, (p, r, (sv, uv)) in enumerate(zip(P, R, frames)):
            tw = twist_per_step * i
            ring = []
            for k in range(n):
                a = a0 + tw + 2.0 * PI * k / n
                ring.append(tuple(p + sv * (r * sx * math.cos(a)) + uv * (r * sy * math.sin(a))))
            rings.append(ring)

        if closed:
            pts = []
            for rg in rings:
                pts.extend(rg)
            faces = []
            for i in range(m):
                o0 = i * n
                o1 = ((i + 1) % m) * n
                for k in range(n):
                    k1 = (k + 1) % n
                    rr = ring_roles(i, k) if callable(ring_roles) else role
                    faces.append(((o0 + k, o0 + k1, o1 + k1, o1 + k), rr))
            self.add_shell(pts, faces, role, smooth)
            return

        if cap_ext > 0.0:
            p_start = P[0] - tans[0] * (R[0] * cap_ext)
            p_end = P[-1] + tans[-1] * (R[-1] * cap_ext)
            sv0, uv0 = frames[0]
            sv1, uv1 = frames[-1]
            r0_in = [tuple(p_start + sv0 * (R[0] * 0.45 * sx * math.cos(a0 + 2 * PI * k / n))
                           + uv0 * (R[0] * 0.45 * sy * math.sin(a0 + 2 * PI * k / n))) for k in range(n)]
            r1_in = [tuple(p_end + sv1 * (R[-1] * 0.45 * sx * math.cos(a0 + 2 * PI * k / n))
                           + uv1 * (R[-1] * 0.45 * sy * math.sin(a0 + 2 * PI * k / n))) for k in range(n)]
            rings = [r0_in] + rings + [r1_in]
            if callable(ring_roles):
                orig_fn = ring_roles
                ring_roles = lambda idx, k: orig_fn(max(0, min(m - 2, idx - 1)), k)

        self.loft_rings(rings, role=role, smooth=smooth, ring_roles=ring_roles)

    def cyl_y(self, r0, r1, y0, y1, n=8, role='gold', smooth=False, x=0.0, z=0.0, a0=0.0):
        """Closed vertical cylinder/frustum along local Y."""
        r0_ring = [(x + r0 * math.cos(a0 + 2 * PI * k / n), y0, z + r0 * math.sin(a0 + 2 * PI * k / n)) for k in range(n)]
        r1_ring = [(x + r1 * math.cos(a0 + 2 * PI * k / n), y1, z + r1 * math.sin(a0 + 2 * PI * k / n)) for k in range(n)]
        self.loft_rings([r0_ring, r1_ring], role=role, smooth=smooth)

    def extrude_x(self, prof_zy, x0, x1, role='sleigh_red', smooth=False, side_role=None):
        """Closed extrusion along local X of a 2D polygon prof_zy = [(z, y), ...] (convex or star-shaped)."""
        n = len(prof_zy)
        r0 = [(x0, y, z) for z, y in prof_zy]
        r1 = [(x1, y, z) for z, y in prof_zy]
        self.loft_rings([r0, r1], role=side_role or role, smooth=smooth,
                        cap0_role=role, cap1_role=role)

    def star_z(self, center, r_outer, depth, role='gold', inner=0.44):
        """Closed 5-point star facing local +Z/-Z."""
        cx, cy, cz = center
        pts = []
        for k in range(10):
            a = PI * 0.5 + k * PI / 5.0
            rr = r_outer if k % 2 == 0 else r_outer * inner
            pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a), cz))
        cf = len(pts); pts.append((cx, cy, cz + depth))
        cb = len(pts); pts.append((cx, cy, cz - depth))
        faces = []
        for k in range(10):
            k1 = (k + 1) % 10
            faces.append(((k, k1, cf), role))
            faces.append(((k1, k, cb), role))
        self.add_shell(pts, faces, role, smooth=False)

    def to_mesh(self, name):
        """Create a Blender mesh object with pivot at self.pivot, validate 0 open edges."""
        bm = bmesh.new()
        lay_role = bm.faces.layers.int.new('role')
        bverts = [bm.verts.new(_g2b(p)) for p in self.verts]
        for idx, ridx, sm in self.faces:
            try:
                f = bm.faces.new([bverts[i] for i in idx])
            except ValueError:
                continue
            f[lay_role] = ridx
            f.smooth = sm

        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges)
        bm.normal_update()

        open_e = sum(1 for e in bm.edges if e.is_boundary)
        non_man = [e for e in bm.edges if not e.is_manifold]
        if open_e or non_man:
            locs = [tuple(round(c, 3) for c in (e.verts[0].co + e.verts[1].co) * 0.5) for e in non_man[:5]]
            log(f'WARNING {name}: open_edges={open_e}, non_manifold={len(non_man)} at {locs}')
        assert open_e == 0, f'{name} has {open_e} open edges!'
        assert len(non_man) == 0, f'{name} has {len(non_man)} non-manifold edges!'

        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        me.validate(verbose=False, clean_customdata=False)
        me.update()

        ob = bpy.data.objects.new(name, me)
        ob.location = _g2b(self.pivot)
        bpy.context.scene.collection.objects.link(ob)
        return ob


# ------------------------------------------------------------------ bezier / curve helper
def cubic_bezier(p0, p1, p2, p3, n):
    """Sample n+1 points along a cubic Bezier curve."""
    P0, P1, P2, P3 = Vector(p0), Vector(p1), Vector(p2), Vector(p3)
    out = []
    for i in range(n + 1):
        t = i / n
        u = 1.0 - t
        p = (u**3) * P0 + 3 * (u**2) * t * P1 + 3 * u * (t**2) * P2 + (t**3) * P3
        out.append(p)
    return out


def catenary_3d(p0, p1, sag, n):
    """Hanging 3D catenary parabola from p0 to p1 drooping in -Y by sag at midpoint."""
    a, b = Vector(p0), Vector(p1)
    out = []
    for i in range(n + 1):
        t = i / n
        p = a.lerp(b, t)
        p.y -= 4.0 * sag * t * (1.0 - t)
        out.append(p)
    return out


# ------------------------------------------------------------------ PART 1: ORNATE SLEIGH HULL, RUNNERS & LANTERN
def build_sleigh_hull(b: SolidBuilder, lod: int):
    """Classic ornate baroque red-and-gold wooden sleigh:
    - Sweeping golden curved runners with front scroll spiral & rear upturn
    - Three pairs of ornate struts lifting the body clear above the runners
    - Hollow curved red lacquered hull (flared high backrest, dipped waist, proud curled prow)
    - Gold upper rail scrollwork & lower skirt molding
    - Festive fairy-light beads along both side rails
    - Plush burgundy seat & white fur backrest trim
    - Curved brass gooseneck front carriage lantern (warm headlight)
    """
    # --- 1. Sweeping curved runners (x = +/- 0.88) ---
    n_sec = 4 if lod < 2 else 3
    run_pts_2d = []
    # Rear curled heel
    rear_c = cubic_bezier((0, 0.34, -5.42), (0, 0.14, -5.36), (0, 0.055, -5.12), (0, 0.055, -4.75), 3 if lod == 0 else (2 if lod == 1 else 1))
    run_pts_2d.extend(rear_c[:-1])
    run_pts_2d.append(Vector((0, 0.052, -4.75)))
    run_pts_2d.append(Vector((0, 0.052, -2.15)))
    # Front upward sweep into iconic spiral curl
    front_c = cubic_bezier((0, 0.052, -2.15), (0, 0.08, -1.25), (0, 0.45, -0.78), (0, 0.96, -0.82), 5 if lod == 0 else (3 if lod == 1 else 2))
    run_pts_2d.extend(front_c[1:])
    if lod < 2:
        curl_c = cubic_bezier((0, 0.96, -0.82), (0, 1.24, -0.88), (0, 1.20, -1.20), (0, 0.94, -1.14), 4 if lod == 0 else 2)
        run_pts_2d.extend(curl_c[1:])

    for sx in (-1.0, 1.0):
        rx = sx * 0.88
        pts3 = [Vector((rx, p.y, p.z)) for p in run_pts_2d]
        radii = [0.044 if i < 2 else (0.054 if i < len(pts3) - 3 else 0.042)
                 for i in range(len(pts3))]
        b.tube(pts3, radii, role='gold', n=n_sec, aspect=(0.75, 1.05))
        if lod == 0:
            b.sphere(pts3[-1], 0.055, 0.055, 0.055, role='gold', n_lon=4, n_lat=2)

        # Curved runner stanchions / struts connecting runner to sleigh underside
        struts = [
            ((-4.65, 0.08), (-4.55, 0.62)),
            ((-3.20, 0.08), (-3.15, 0.60)),
            ((-1.85, 0.14), (-1.90, 0.64)),
        ]
        if lod >= 1:
            struts = [struts[0], struts[2]]
        for (z0, y0), (z1, y1) in struts:
            if lod == 0:
                spts = [Vector((rx, y0, z0)), Vector((rx * 0.93, (y0 + y1) * 0.5, (z0 + z1) * 0.5 + 0.08)), Vector((rx * 0.84, y1, z1))]
            else:
                spts = [Vector((rx, y0, z0)), Vector((rx * 0.84, y1, z1))]
            b.tube(spts, 0.048, role='gold_dark', n=4 if lod < 2 else 3)

    # Crossbars tying left & right runners together
    for zc, yc in ((-4.60, 0.32), (-3.18, 0.32), (-1.88, 0.36)):
        if lod >= 1 and abs(zc + 3.18) < 0.2:
            continue
        b.tube([(-0.88, yc, zc), (0.88, yc, zc)], 0.042, role='gold_dark', n=4 if lod < 2 else 3)

    # --- 2. Hollow Curved Sleigh Body ---
    stations = [
        (-5.15, 0.72, 1.02, 0.66, 2.02),
        (-4.70, 0.78, 1.04, 0.56, 1.88),
        (-3.95, 0.80, 1.02, 0.54, 1.62),
        (-3.20, 0.80, 0.98, 0.54, 1.32),
        (-2.50, 0.78, 0.94, 0.54, 1.24),
        (-1.90, 0.74, 0.90, 0.60, 1.46),
        (-1.42, 0.64, 0.80, 0.78, 1.82),
    ]
    if lod == 1:
        stations = [stations[0], stations[1], stations[3], stations[4], stations[6]]
    elif lod == 2:
        stations = [stations[0], stations[2], stations[4], stations[6]]

    wall_t = 0.11

    floor_rings = []
    for z, wb, wt, yb, yt in stations:
        y_fl = yb + 0.10
        w = wb - 0.04
        floor_rings.append([(-w, yb, z), (w, yb, z), (w, y_fl, z), (-w, y_fl, z)])
    b.loft_rings(floor_rings, role='wood_dark', smooth=False)

    for sx in (-1.0, 1.0):
        wall_rings = []
        for z, wb, wt, yb, yt in stations:
            ob = (sx * wb, yb, z)
            ot = (sx * wt, yt, z)
            it = (sx * (wt - wall_t), yt, z)
            ib = (sx * (wb - wall_t), yb + 0.06, z)
            wall_rings.append([ob, ot, it, ib])

        def side_role(ri, sk):
            if sk == 0:
                return 'sleigh_red'
            if sk == 2:
                return 'sleigh_red_dark'
            return 'sleigh_red'

        b.loft_rings(wall_rings, role='sleigh_red', smooth=False, ring_roles=side_role)

        if lod == 0:
            p_st = stations[1:6]
            panel_rings = []
            for z, wb, wt, yb, yt in p_st:
                t_lo, t_hi = 0.24, 0.74
                x_lo = sx * (wb + (wt - wb) * t_lo)
                y_lo = yb + (yt - yb) * t_lo
                x_hi = sx * (wb + (wt - wb) * t_hi)
                y_hi = yb + (yt - yb) * t_hi
                # Slightly proud of the outer wall along X, clean bevel lip
                out = sx * 0.024
                panel_rings.append([(x_lo - sx * 0.004, y_lo, z), (x_lo + out, y_lo + 0.015, z),
                                    (x_hi + out, y_hi - 0.015, z), (x_hi - sx * 0.004, y_hi, z)])
            b.loft_rings(panel_rings, role='sleigh_red_dark', smooth=False)

        top_rail_pts = [Vector((sx * (wt - 0.03), yt + 0.03, z)) for z, wb, wt, yb, yt in stations]
        b.tube(top_rail_pts, 0.054, role='gold', n=4 if lod < 2 else 3)

        if lod < 2:
            bot_rail_pts = [Vector((sx * (wb + 0.018), yb + 0.03, z)) for z, wb, wt, yb, yt in stations]
            b.tube(bot_rail_pts, 0.044, role='gold', n=4)

        if lod == 0:
            # Conforming golden S-scrollwork resting cleanly inside the dark side panel (0.036 m proud)!
            def outer_x(z_q, y_q):
                for a, c in zip(stations, stations[1:]):
                    if a[0] <= z_q <= c[0]:
                        fz = (z_q - a[0]) / max(1e-6, c[0] - a[0])
                        wb_ = a[1] + (c[1] - a[1]) * fz
                        wt_ = a[2] + (c[2] - a[2]) * fz
                        yb_ = a[3] + (c[3] - a[3]) * fz
                        yt_ = a[4] + (c[4] - a[4]) * fz
                        fy = max(0.0, min(1.0, (y_q - yb_) / max(1e-6, yt_ - yb_)))
                        return sx * (wb_ + (wt_ - wb_) * fy + 0.038)
                return sx * 0.92

            raw_sc = cubic_bezier(
                (0.0, 1.48, -4.58),
                (0.0, 1.04, -3.98),
                (0.0, 0.88, -2.82),
                (0.0, 1.18, -1.94),
                8
            )
            scroll_pts = [Vector((outer_x(p.z, p.y), p.y, p.z)) for p in raw_sc]
            b.tube(scroll_pts, 0.024, role='gold', n=4)
            # Small decorative golden buds at both ends of the S-scroll
            for ep in (scroll_pts[0], scroll_pts[-1]):
                b.sphere(ep, 0.036, 0.036, 0.036, role='gold', n_lon=4, n_lat=2)

        # Festive warm glowing fairy-light beads along the sweeping gold top rail (crisp faceted jewels)
        nbulbs = 7 if lod == 0 else (4 if lod == 1 else 3)
        for bi in range(nbulbs):
            u = (bi + 0.5) / nbulbs
            f = u * (len(top_rail_pts) - 1)
            i0 = min(len(top_rail_pts) - 2, int(f))
            frac = f - i0
            bp = top_rail_pts[i0].lerp(top_rail_pts[i0 + 1], frac)
            bp.x += sx * 0.062
            bp.y -= 0.01
            br = 0.062 if lod < 2 else 0.080
            b.sphere(bp, br, br * 1.15, br, role='bulb_glow', n_lon=4 if lod < 2 else 3, n_lat=2)

    # Rear curved high backrest wall
    z_bk, wb_bk, wt_bk, yb_bk, yt_bk = stations[0]
    back_rings = []
    n_bk = 4 if lod == 0 else 3
    for k in range(n_bk):
        t = k / (n_bk - 1)
        w = wb_bk + (wt_bk - wb_bk) * t
        y = yb_bk + (yt_bk - yb_bk) * t
        zc = z_bk - 0.14 * math.sin(t * PI * 0.65)
        arch = 0.20 * (t ** 1.5)
        back_rings.append([(-w, y, zc - 0.08), (0.0, y + arch, zc - 0.10), (w, y, zc - 0.08),
                           (w, y, zc + 0.08), (0.0, y + arch, zc + 0.06), (-w, y, zc + 0.08)])
    b.loft_rings(back_rings, role='sleigh_red', smooth=False)

    fur_pts = [
        Vector((-wt_bk, yt_bk + 0.05, z_bk - 0.12)),
        Vector((-wt_bk * 0.5, yt_bk + 0.19, z_bk - 0.15)),
        Vector((0.0, yt_bk + 0.25, z_bk - 0.16)),
        Vector((wt_bk * 0.5, yt_bk + 0.19, z_bk - 0.15)),
        Vector((wt_bk, yt_bk + 0.05, z_bk - 0.12)),
    ]
    if lod == 2:
        fur_pts = [fur_pts[0], fur_pts[2], fur_pts[4]]
    b.tube(fur_pts, 0.095, role='fur_white', n=5 if lod == 0 else (4 if lod == 1 else 3))

    # Front curved dashboard / prow
    z_fr, wb_fr, wt_fr, yb_fr, yt_fr = stations[-1]
    prow_rings = []
    n_pr = 4 if lod == 0 else 3
    for k in range(n_pr):
        t = k / (n_pr - 1)
        w = wb_fr + (wt_fr - wb_fr) * t
        y = yb_fr + (yt_fr - yb_fr) * t
        zf = z_fr + 0.24 * (t ** 1.6)
        crest = 0.14 * (t ** 1.4)
        prow_rings.append([(-w, y, zf - 0.07), (0.0, y + crest, zf - 0.04), (w, y, zf - 0.07),
                           (w, y, zf + 0.07), (0.0, y + crest, zf + 0.11), (-w, y, zf + 0.07)])
    b.loft_rings(prow_rings, role='sleigh_red', smooth=False)

    prow_top_pts = [
        Vector((-wt_fr, yt_fr + 0.03, z_fr + 0.24)),
        Vector((0.0, yt_fr + 0.17, z_fr + 0.28)),
        Vector((wt_fr, yt_fr + 0.03, z_fr + 0.24)),
    ]
    b.tube(prow_top_pts, 0.064, role='gold', n=4 if lod < 2 else 3)
    if lod < 2:
        b.star_z((0.0, 1.38, z_fr + 0.20), 0.28, 0.048, role='gold')
        b.sphere((0.0, 1.38, z_fr + 0.24), 0.065, 0.065, 0.045, role='bulb_glow', n_lon=5, n_lat=3)

    # --- 3. Plush Tufted Seat Bench & Cargo Partition ---
    b.box(-0.82, 0.82, 0.62, 0.96, -3.12, -2.26, role='wood_dark')
    b.box(-0.80, 0.80, 0.94, 1.08, -3.10, -2.24, role='velvet_seat')
    b.box(-0.82, 0.82, 0.96, 1.56, -3.22, -3.02, role='velvet_seat')
    if lod < 2:
        b.tube([(-0.82, 1.58, -3.12), (0.0, 1.66, -3.14), (0.82, 1.58, -3.12)], 0.075, role='fur_white', n=4)

    # --- 4. Glowing Warm Front Carriage Lantern (bold holiday headlight!) ---
    lx, ly, lz = LANTERN_BULB_POS
    br_pts = cubic_bezier((0.0, 1.90, z_fr + 0.24), (0.0, 2.24, z_fr + 0.34),
                          (0.0, 2.30, lz - 0.06), (0.0, ly + 0.28, lz), 4 if lod == 0 else 2)
    b.tube(br_pts, 0.036, role='gold', n=4 if lod < 2 else 3)
    ns_lan = 6 if lod == 0 else (5 if lod == 1 else 4)
    b.cyl_y(0.24, 0.07, ly + 0.17, ly + 0.33, n=ns_lan, role='gold', x=lx, z=lz)
    if lod < 2:
        b.sphere((lx, ly + 0.36, lz), 0.048, 0.058, 0.048, role='gold', n_lon=4, n_lat=2)
    b.cyl_y(0.16, 0.21, ly - 0.18, ly + 0.18, n=ns_lan, role='lantern_glow', x=lx, z=lz)
    b.cyl_y(0.06, 0.19, ly - 0.28, ly - 0.17, n=ns_lan, role='gold', x=lx, z=lz)
    if lod == 0:
        for k in range(6):
            a = 2.0 * PI * k / 6.0
            p0 = (lx + 0.165 * math.cos(a), ly - 0.18, lz + 0.165 * math.sin(a))
            p1 = (lx + 0.215 * math.cos(a), ly + 0.18, lz + 0.215 * math.sin(a))
            b.tube([p0, p1], 0.016, role='gold_dark', n=3)


# ------------------------------------------------------------------ PART 2: STUFFED GIFT SACK & WRAPPED PRESENTS
def _wrapped_box(b: SolidBuilder, sx, sy, sz, box_role, rib_role, lod):
    """Centered wrapped gift box with crisp raised cross-ribbons & faceted 3D bow loops."""
    b.cbox(0, 0, 0, sx, sy, sz, role=box_role)
    rw = min(sx, sz) * 0.18
    rt = 0.022
    if lod < 2:
        b.cbox(0, 0, 0, rw, sy + rt, sz + rt, role=rib_role)
        b.cbox(0, 0, 0, sx + rt, sy + rt, rw, role=rib_role)
    else:
        b.cbox(0, 0, 0, rw, sy + rt, sz + rt, role=rib_role)
    if lod == 0:
        by = sy * 0.5 + rt * 0.5
        b.sphere((0, by + 0.03, 0), rw * 0.6, 0.04, rw * 0.6, role=rib_role, n_lon=4, n_lat=2)
        for sd in (-1.0, 1.0):
            with b.at(sd * rw * 1.15, by + 0.075, 0, rz=-sd * 0.35):
                b.sphere((0, 0, 0), rw * 1.05, 0.055, rw * 0.65, role=rib_role, n_lon=4, n_lat=2)


def build_gifts(b: SolidBuilder, lod: int):
    """Overflowing stuffed burlap gift sack + 7 colorful wrapped presents tucked in the rear sleigh well."""
    with b.at(-0.26, 0.92, -4.34, rx=-0.12, rz=0.10):
        ns = 8 if lod == 0 else (6 if lod == 1 else 5)
        prof = [
            (0.00, 0.42, 0.44, 0.00, 0.00),
            (0.28, 0.62, 0.64, -0.04, -0.02),
            (0.62, 0.66, 0.66, -0.05, -0.04),
            (0.96, 0.56, 0.55, -0.02, -0.02),
            (1.18, 0.24, 0.24, 0.02, 0.00),
            (1.36, 0.38, 0.36, 0.04, 0.02),
            (1.44, 0.30, 0.28, 0.04, 0.02),
        ]
        if lod == 1:
            prof = [prof[0], prof[2], prof[4], prof[5], prof[6]]
        elif lod == 2:
            prof = [prof[0], prof[2], prof[4], prof[5]]
        rings = []
        for y, rx, rz, dx, dz in prof:
            ring = []
            for k in range(ns):
                a = 2.0 * PI * k / ns
                lump = 1.0 + (0.06 * math.sin(a * 3.0 + y * 4.0) if lod == 0 else 0.0)
                ring.append((dx + rx * lump * math.cos(a), y, dz + rz * lump * math.sin(a)))
            rings.append(ring)
        b.loft_rings(rings, role='sack_burlap', smooth=False)
        if lod < 2:
            nr = 8 if lod == 0 else 6
            rope_pts = [(0.02 + 0.26 * math.cos(2 * PI * k / nr), 1.18, 0.26 * math.sin(2 * PI * k / nr)) for k in range(nr)]
            b.tube(rope_pts, 0.036, role='gold', n=4, closed=True)

    presents = [
        (0.44, 1.24, -4.38,  0.06,  0.22, -0.08, 0.68, 0.64, 0.64, 'gift_green', 'gift_gold'),
        (0.42, 1.76, -4.28, -0.08, -0.35,  0.10, 0.52, 0.44, 0.48, 'gift_blue',  'gift_white'),
        (-0.56, 1.22, -3.62,  0.08,  0.42,  0.06, 0.54, 0.48, 0.50, 'gift_gold',  'sleigh_red'),
        (0.32, 1.24, -3.58, -0.06, -0.18, -0.04, 0.60, 0.54, 0.50, 'gift_plum',  'gift_gold'),
        (-0.02, 1.66, -3.72,  0.10,  0.48, -0.08, 0.46, 0.38, 0.44, 'gift_white', 'sleigh_red'),
        (0.50, 1.68, -3.64, -0.05,  0.25,  0.12, 0.36, 0.48, 0.36, 'gift_teal',  'gift_gold'),
        (-0.52, 1.64, -4.76, -0.12, -0.20,  0.10, 0.44, 0.42, 0.42, 'gift_blue',  'gift_gold'),
    ]
    if lod == 1:
        presents = presents[:6]
    elif lod == 2:
        presents = presents[:4]
    for x, y, z, rx, ry, rz, sx, sy, sz, br, rr in presents:
        with b.at(x, y, z, rx=rx, ry=ry, rz=rz):
            _wrapped_box(b, sx, sy, sz, br, rr, lod)


# ------------------------------------------------------------------ PART 3: JOLLY SANTA CLAUS
def build_santa(b: SolidBuilder, lod: int):
    """Jolly stylized Santa seated in the sleigh cockpit (z = -2.58, facing +Z)."""
    n_rad = 8 if lod == 0 else (6 if lod == 1 else 5)
    n_lat = 5 if lod == 0 else (4 if lod == 1 else 3)

    with b.at(0.0, 1.06, -2.58):
        # --- Seated thighs & black boots ---
        if lod < 2:
            for sx in (-1.0, 1.0):
                b.tube([(sx * 0.22, 0.08, 0.04), (sx * 0.26, 0.04, 0.48)], [0.16, 0.13], role='santa_red', n=5 if lod == 0 else 4)
                b.tube([(sx * 0.26, 0.04, 0.48), (sx * 0.26, -0.32, 0.56)], [0.12, 0.11], role='dark_leather', n=5 if lod == 0 else 4)
                b.sphere((sx * 0.26, -0.34, 0.68), 0.11, 0.09, 0.18, role='dark_leather', n_lon=5, n_lat=3)

        # --- Plump jolly torso & red coat ---
        b.cyl_y(0.46, 0.48, 0.00, 0.14, n=n_rad, role='fur_white')
        b.sphere((0.0, 0.44, 0.06), 0.44, 0.42, 0.39, role='santa_red', n_lon=n_rad, n_lat=n_lat)
        b.sphere((0.0, 0.72, 0.00), 0.40, 0.26, 0.30, role='santa_red', n_lon=n_rad, n_lat=max(3, n_lat - 1))
        # Curved plush white fur placket hugging the belly cleanly above & below the gold belt buckle!
        b.tube([(0.0, 0.44, 0.42), (0.0, 0.64, 0.37), (0.0, 0.86, 0.28)],
               0.068, role='fur_white', n=4, aspect=(1.1, 0.55))
        b.tube([(0.0, 0.08, 0.38), (0.0, 0.24, 0.42)],
               0.068, role='fur_white', n=4, aspect=(1.1, 0.55))
        b.sphere((0.0, 0.90, 0.02), 0.34, 0.12, 0.29, role='fur_white', n_lon=n_rad, n_lat=3)

        # --- Black Leather Belt & Gold Buckle ---
        nb = 10 if lod == 0 else (7 if lod == 1 else 6)
        belt_pts = [(0.46 * math.cos(2 * PI * k / nb), 0.34, 0.06 + 0.41 * math.sin(2 * PI * k / nb)) for k in range(nb)]
        b.tube(belt_pts, 0.072, role='dark_leather', n=4 if lod < 2 else 3, aspect=(0.55, 1.15), closed=True)
        b.box(-0.13, 0.13, 0.24, 0.45, 0.44, 0.52, role='gold')
        if lod == 0:
            b.box(-0.07, 0.07, 0.29, 0.40, 0.49, 0.535, role='dark_leather')

        # --- Cheerful Rosy Head, Lush White Beard & Mustache ---
        hy, hz = 1.16, 0.04
        b.sphere((0.0, hy, hz), 0.24, 0.25, 0.23, role='skin', n_lon=n_rad, n_lat=n_lat)
        b.sphere((0.0, hy - 0.01, hz + 0.24), 0.055, 0.050, 0.055, role='cheek', n_lon=5 if lod == 0 else 4, n_lat=3 if lod == 0 else 2)
        if lod == 0:
            for sx in (-1.0, 1.0):
                b.sphere((sx * 0.12, hy - 0.025, hz + 0.185), 0.058, 0.044, 0.042, role='cheek', n_lon=5, n_lat=3)
                b.sphere((sx * 0.085, hy + 0.055, hz + 0.20), 0.025, 0.028, 0.022, role='dark_leather', n_lon=6, n_lat=3)
                b.tube([(sx * 0.035, hy + 0.11, hz + 0.20), (sx * 0.135, hy + 0.10, hz + 0.18)],
                       0.022, role='beard_white', n=3)

        # Full lush cascading white beard
        b.sphere((0.0, hy - 0.19, hz + 0.17), 0.24, 0.22, 0.18, role='beard_white', n_lon=n_rad, n_lat=4 if lod < 2 else 3)
        b.sphere((0.0, hy - 0.36, hz + 0.19), 0.17, 0.18, 0.14, role='beard_white', n_lon=6 if lod < 2 else 4, n_lat=3 if lod < 2 else 2)
        if lod < 2:
            for sx in (-1.0, 1.0):
                b.sphere((sx * 0.21, hy - 0.06, hz + 0.09), 0.095, 0.13, 0.10, role='beard_white', n_lon=5, n_lat=3)
            for sx in (-1.0, 1.0):
                m_pts = [(0.0, hy - 0.065, hz + 0.24),
                         (sx * 0.10, hy - 0.085, hz + 0.245),
                         (sx * 0.18, hy - 0.055, hz + 0.21)]
                b.tube(m_pts, [0.046, 0.044, 0.024], role='beard_white', n=4)

        # --- Iconic Floppy Santa Hat with White Fur Cuff & Pom-Pom ---
        with b.at(0.0, hy + 0.16, hz - 0.01, rx=-0.16):
            cuff_n = 10 if lod == 0 else (7 if lod == 1 else 6)
            cuff_pts = [(0.255 * math.cos(2 * PI * k / cuff_n), 0.0, 0.245 * math.sin(2 * PI * k / cuff_n))
                        for k in range(cuff_n)]
            b.tube(cuff_pts, 0.072, role='fur_white', n=5 if lod == 0 else (4 if lod == 1 else 3), closed=True)
            hat_spine = [
                (0.00, 0.02,  0.00, 0.245),
                (0.02, 0.18, -0.04, 0.200),
                (0.07, 0.34, -0.14, 0.140),
                (0.16, 0.42, -0.32, 0.085),
                (0.24, 0.32, -0.50, 0.045),
                (0.27, 0.22, -0.58, 0.025),
            ]
            if lod == 1:
                hat_spine = [hat_spine[0], hat_spine[2], hat_spine[3], hat_spine[5]]
            elif lod == 2:
                hat_spine = [hat_spine[0], hat_spine[2], hat_spine[5]]
            b.tube([(x, y, z) for x, y, z, _ in hat_spine],
                   [r for _, _, _, r in hat_spine],
                   role='santa_red', n=6 if lod == 0 else (5 if lod == 1 else 4))
            hx, hy_tip, hz_tip, _ = hat_spine[-1]
            b.sphere((hx + 0.02, hy_tip - 0.06, hz_tip - 0.02), 0.115, 0.115, 0.115,
                     role='fur_white', n_lon=6 if lod == 0 else (5 if lod == 1 else 4), n_lat=4 if lod == 0 else 2)

        # --- Arms & Holly-Green Mittens (smooth curved sleeves!) ---
        arm_specs = [
            (+1.0, (0.35, 0.80, 0.02), (0.50, 0.54, 0.22), (0.48, 0.48, 0.46), (0.42, 0.50, 0.64)),
            (-1.0, (-0.35, 0.80, 0.02), (-0.54, 0.60, 0.20), (-0.52, 0.58, 0.44), (-0.44, 0.64, 0.62)),
        ]
        hands_world = []
        for sx, sh, el1, el2, wr in arm_specs:
            arm_pts = [sh, el1, el2, wr] if lod == 0 else [sh, el1, wr]
            arm_r = [0.125, 0.112, 0.102, 0.092] if lod == 0 else [0.125, 0.108, 0.092]
            b.tube(arm_pts, arm_r, role='santa_red', n=6 if lod == 0 else (4 if lod == 1 else 3))
            d_w = (Vector(wr) - Vector(el2)).normalized()
            if lod < 2:
                b.tube([Vector(wr) - d_w * 0.06, Vector(wr) + d_w * 0.04], [0.115, 0.118], role='fur_white', n=5 if lod == 0 else 4)
            mit_c = Vector(wr) + d_w * 0.11
            b.sphere(mit_c, 0.095, 0.090, 0.105, role='mitten_green', n_lon=6 if lod == 0 else 4, n_lat=3 if lod < 2 else 2)
            hands_world.append(Vector((mit_c.x, 1.06 + mit_c.y, -2.58 + mit_c.z)))

    return hands_world[0], hands_world[1]


# ------------------------------------------------------------------ PART 4: SCULPTED REINDEER TEAM & GALLOPING LEGS
def build_reindeer_body(b: SolidBuilder, cx, cy, cz, lod: int, is_rudolph=False, head_lift=0.0, head_yaw=0.0):
    """Build ONE reindeer's body, arched neck, cream mane, sculpted head, ears, branching antlers,
    upturned tail, festive saddle blanket, red harness collar & gleaming golden jingle bells.
    """
    n_body = 7 if lod == 0 else (5 if lod == 1 else 4)

    with b.at(cx, cy, cz):
        # --- 1. Sculpted Athletic Reindeer Torso ---
        torso_st = [
            (-0.82, 0.12, 0.15, 0.07),
            (-0.66, 0.24, 0.30, 0.04),
            (-0.34, 0.21, 0.26, 0.01),
            ( 0.05, 0.23, 0.29, 0.00),
            ( 0.44, 0.25, 0.33, 0.02),
            ( 0.64, 0.16, 0.21, 0.06),
        ]
        if lod == 1:
            torso_st = [torso_st[0], torso_st[1], torso_st[2], torso_st[4], torso_st[5]]
        elif lod == 2:
            torso_st = [torso_st[0], torso_st[1], torso_st[4], torso_st[5]]

        t_rings = []
        for z, rx, ry, yo in torso_st:
            ring = []
            for k in range(n_body):
                a = 2.0 * PI * k / n_body
                ring.append((rx * math.cos(a), yo + ry * math.sin(a), z))
            t_rings.append(ring)

        def torso_role(ri, sk):
            ang = 2.0 * PI * (sk + 0.5) / n_body
            sy = math.sin(ang)
            if sy < -0.45:
                return 'deer_cream'
            if sy > 0.65:
                return 'deer_dark'
            return 'deer_coat'

        b.loft_rings(t_rings, role='deer_coat', smooth=False, ring_roles=torso_role,
                     cap0_role='deer_coat', cap1_role='deer_cream')

        # Upturned cream deer tail
        tail_pts = [(0.0, 0.14, -0.78), (0.0, 0.29, -0.99)] if lod >= 1 else [(0.0, 0.14, -0.78), (0.0, 0.24, -0.95), (0.0, 0.34, -1.03)]
        b.tube(tail_pts, [0.068, 0.038] if lod >= 1 else [0.065, 0.075, 0.036], role='deer_cream', n=4 if lod < 2 else 3)

        # --- 2. Festive Crimson & Holly-Green Saddle Blanket with Gold Girth ---
        if lod < 2:
            sad_st = torso_st[1:4] if lod == 0 else [torso_st[1], torso_st[2]]
            sad_rings = []
            n_s = 4 if lod == 0 else 3
            for z, rx, ry, yo in sad_st:
                r_out = []
                r_in = []
                for k in range(n_s + 1):
                    a = -0.15 * PI + 1.30 * PI * k / n_s
                    r_out.append(((rx + 0.034) * math.cos(a), yo + (ry + 0.034) * math.sin(a), z))
                    r_in.append(((rx - 0.01) * math.cos(a), yo + (ry - 0.01) * math.sin(a), z))
                sad_rings.append(r_out + r_in[::-1])
            b.loft_rings(sad_rings, role='harness_red', smooth=False,
                         ring_roles=lambda ri, sk: 'harness_green' if (ri == 0 and 1 <= sk <= n_s - 1) else 'harness_red')
            if lod == 0:
                # Gold girth belt hugging cleanly outside the red saddle cloth with zero z-fighting!
                girth = [(0.278 * math.cos(2 * PI * k / 8), 0.005 + 0.335 * math.sin(2 * PI * k / 8), -0.04) for k in range(8)]
                b.tube(girth, 0.022, role='gold', n=3, closed=True)

        # --- 3. Proud Arched Neck & Cream Chest Mane ---
        lift_y = head_lift * 0.14
        lift_z = head_lift * 0.12
        neck_pts = [
            Vector((0.0, 0.14, 0.42)),
            Vector((0.0, 0.44 + lift_y * 0.45, 0.63 + lift_z * 0.35)),
            Vector((0.0, 0.82 + lift_y, 0.80 + lift_z)),
        ]
        neck_r = [0.21, 0.155, 0.12]
        n_nk = 6 if lod == 0 else (5 if lod == 1 else 4)
        b.tube(neck_pts, neck_r, role='deer_coat', n=n_nk, aspect=(0.82, 1.05),
               ring_roles=lambda ri, sk: 'deer_cream' if (ri == 0 and sk in (n_nk - 1, 0)) else 'deer_coat')

        if lod < 2:
            b.sphere((0.0, 0.24, 0.63), 0.21, 0.24, 0.18, role='deer_cream', n_lon=5 if lod == 0 else 4, n_lat=3 if lod == 0 else 2)

        # --- 4. Festive Red Harness Collar & Gold Jingle Bells (snug around neck base!) ---
        col_c = Vector((0.0, 0.31 + lift_y * 0.22, 0.58 + lift_z * 0.18))
        col_n = 8 if lod == 0 else (6 if lod == 1 else 5)
        col_pts = []
        for k in range(col_n):
            a = 2.0 * PI * k / col_n
            px = 0.215 * math.cos(a)
            py = 0.255 * math.sin(a)
            col_pts.append((col_c.x + px, col_c.y + py * 0.80, col_c.z - py * 0.60))
        b.tube(col_pts, 0.046, role='harness_red', n=4 if lod < 2 else 3, closed=True)

        bell_angles = [-0.52, -0.22, 0.0, 0.22, 0.52] if lod == 0 else ([-0.45, 0.0, 0.45] if lod == 1 else [0.0])
        for ba in bell_angles:
            a = -PI * 0.5 + ba * PI
            bx = 0.245 * math.cos(a)
            by = 0.275 * math.sin(a)
            bp = (col_c.x + bx, col_c.y + by * 0.80, col_c.z - by * 0.60)
            br = 0.056 if lod < 2 else 0.068
            b.sphere(bp, br, br, br, role='gold', n_lon=4 if lod < 2 else 3, n_lat=2)

        # --- 5. Sculpted Reindeer Head, Ears, Antlers & Rudolph Nose ---
        head_base = neck_pts[-1]
        with b.at(head_base.x, head_base.y, head_base.z, rx=-0.10 - head_lift * 0.12, ry=head_yaw):
            head_st = [
                (-0.10, 0.11, 0.12, 0.04),
                ( 0.06, 0.13, 0.14, 0.05),
                ( 0.24, 0.090, 0.096, 0.005),
                ( 0.44, 0.055, 0.058, -0.025),
            ]
            if lod == 2:
                head_st = [head_st[0], head_st[1], head_st[3]]
            nh = 6 if lod == 0 else (5 if lod == 1 else 4)
            h_rings = []
            for z, rx, ry, yo in head_st:
                h_rings.append([(rx * math.cos(2 * PI * k / nh), yo + ry * math.sin(2 * PI * k / nh), z) for k in range(nh)])
            b.loft_rings(h_rings, role='deer_coat', smooth=False,
                         ring_roles=lambda ri, sk: 'deer_cream' if (ri >= len(head_st) - 2 and math.sin(2 * PI * (sk + 0.5) / nh) < -0.3) else 'deer_coat',
                         cap1_role='deer_dark')

            if is_rudolph:
                b.sphere((0.0, -0.015, 0.48), 0.088, 0.084, 0.088, role='rudolph_nose',
                         n_lon=6 if lod < 2 else 4, n_lat=4 if lod < 2 else 2)
            else:
                b.sphere((0.0, -0.018, 0.46), 0.052, 0.046, 0.048, role='dark_leather', n_lon=4, n_lat=2)

            if lod == 0:
                for sx in (-1.0, 1.0):
                    b.sphere((sx * 0.115, 0.075, 0.11), 0.028, 0.032, 0.030, role='dark_leather', n_lon=4, n_lat=2)
            if lod < 2:
                br_ring = [(0.088 * math.cos(2 * PI * k / 6), -0.01 + 0.092 * math.sin(2 * PI * k / 6), 0.30) for k in range(6)]
                b.tube(br_ring, 0.022, role='harness_red', n=3, closed=True)

            # Leaf-shaped deer ears
            for sx in (-1.0, 1.0):
                ear_pts = [(sx * 0.095, 0.13, -0.03), (sx * 0.25, 0.25, -0.12)]
                b.tube(ear_pts, [0.044, 0.016], role='deer_coat', n=3, aspect=(0.55, 1.2))

            # --- 6. Majestic Branching Antlers (3-sided crisp tapered beams!) ---
            ant_n = 3
            for sx in (-1.0, 1.0):
                beam_pts = [
                    (sx * 0.055, 0.15,  0.02),
                    (sx * 0.17,  0.40, -0.07),
                    (sx * 0.31,  0.68, -0.07),
                    (sx * 0.36,  0.90,  0.10),
                    (sx * 0.34,  1.01,  0.22),
                ]
                beam_r = [0.038, 0.029, 0.024, 0.019, 0.013]
                if lod == 1:
                    beam_pts = [beam_pts[0], beam_pts[2], beam_pts[4]]
                    beam_r = [0.038, 0.025, 0.014]
                elif lod == 2:
                    beam_pts = [beam_pts[0], beam_pts[2], beam_pts[4]]
                    beam_r = [0.042, 0.028, 0.018]
                b.tube(beam_pts, beam_r, role='antler', n=ant_n,
                       ring_roles=lambda ri, sk: 'antler_base' if ri == 0 else 'antler')

                # Forward brow tine
                b.tube([(sx * 0.13, 0.31, -0.03), (sx * 0.10, 0.46, 0.31)], [0.024, 0.012], role='antler', n=ant_n)

                # Mid-beam bez tine
                if lod < 2:
                    b.tube([(sx * 0.26, 0.56, -0.08), (sx * 0.22, 0.82, 0.18)], [0.022, 0.012], role='antler', n=ant_n)

                # Upper crown fork tine (LOD0)
                if lod == 0:
                    b.tube([(sx * 0.32, 0.72, -0.05), (sx * 0.46, 0.98, -0.02)], [0.020, 0.011], role='antler', n=ant_n)

    p_col_l = Vector((cx + 0.21, cy + 0.31 + lift_y * 0.22, cz + 0.58 + lift_z * 0.18))
    p_col_r = Vector((cx - 0.21, cy + 0.31 + lift_y * 0.22, cz + 0.58 + lift_z * 0.18))
    p_sad = Vector((cx, cy + 0.33, cz + 0.15))
    M_head = (Matrix.Translation((cx + head_base.x, cy + head_base.y, cz + head_base.z))
              @ Matrix.Rotation(head_yaw, 4, 'Y')
              @ Matrix.Rotation(-0.10 - head_lift * 0.12, 4, 'X'))
    # Cheek bit rings slightly lower and wider than snout so reins never clip through deer's face!
    p_br_l = (M_head @ Vector((0.105, -0.05, 0.28, 1.0))).to_3d()
    p_br_r = (M_head @ Vector((-0.105, -0.05, 0.28, 1.0))).to_3d()
    p_nose = (M_head @ Vector((0.0, -0.015, 0.48, 1.0))).to_3d()
    return dict(col_l=p_col_l, col_r=p_col_r, br_l=p_br_l, br_r=p_br_r, sad=p_sad, nose=p_nose)


def build_front_legs_pair(b: SolidBuilder, xs, y_sh, z_sh, lod: int):
    """Build 4 front legs for a pair of reindeer, pivoting around (0, y_sh, z_sh).
    Upper joint sits cleanly INSIDE chest flank so +/-28 deg swing opens zero gaps and pokes zero nubs!
    """
    n_seg = 5 if lod == 0 else (4 if lod == 1 else 3)
    for di, cx in enumerate(xs):
        for side in (-1.0, 1.0):
            stride = math.radians(10.0 * side * (1.0 if di == 0 else -1.0))
            lx = cx + side * 0.145
            with b.at(lx, y_sh, z_sh, rx=stride):
                pts = [
                    (0.0,  0.14,  0.00),   # tucked deeply inside chest (zero gap on swing!)
                    (0.0, -0.10,  0.03),   # upper foreleg emerging smoothly from chest
                    (0.0, -0.36,  0.14),   # bent knee forward
                    (0.0, -0.74, -0.02),   # slender cannon bone
                    (0.0, -0.92, -0.08),   # pastern
                    (0.0, -1.02, -0.06),   # cloven hoof
                ]
                rads = [0.095, 0.086, 0.060, 0.044, 0.042, 0.052]
                if lod == 1:
                    pts = [pts[0], pts[2], pts[4], pts[5]]
                    rads = [0.092, 0.060, 0.043, 0.053]
                elif lod == 2:
                    pts = [pts[0], pts[2], pts[4], pts[5]]
                    rads = [0.090, 0.058, 0.043, 0.054]

                def leg_role(ri, sk):
                    if ri >= len(pts) - 2:
                        return 'dark_leather'
                    if ri == len(pts) - 3 and len(pts) >= 5:
                        return 'deer_dark'
                    return 'deer_coat'

                b.tube(pts, rads, role='deer_coat', n=n_seg, ring_roles=leg_role)


def build_back_legs_pair(b: SolidBuilder, xs, y_hp, z_hp, lod: int):
    """Build 4 back legs for a pair of reindeer, pivoting around (0, y_hp, z_hp).
    Upper thigh sits cleanly INSIDE hindquarters so +/-28 deg swing opens zero gaps and pokes zero nubs!
    """
    n_seg = 5 if lod == 0 else (4 if lod == 1 else 3)
    for di, cx in enumerate(xs):
        for side in (-1.0, 1.0):
            stride = math.radians(10.0 * side * (-1.0 if di == 0 else 1.0))
            lx = cx + side * 0.145
            with b.at(lx, y_hp, z_hp, rx=stride):
                pts = [
                    (0.0,  0.14,  0.00),   # tucked deeply inside haunch (zero gap on swing!)
                    (0.0, -0.10,  0.02),   # muscular upper thigh
                    (0.0, -0.34,  0.04),   # stifle
                    (0.0, -0.60, -0.22),   # crisp angular deer hock!
                    (0.0, -0.92, -0.30),   # slender cannon
                    (0.0, -1.03, -0.27),   # dark hoof
                ]
                rads = [0.102, 0.094, 0.070, 0.048, 0.042, 0.052]
                if lod == 1:
                    pts = [pts[0], pts[3], pts[4], pts[5]]
                    rads = [0.100, 0.052, 0.043, 0.053]
                elif lod == 2:
                    pts = [pts[0], pts[3], pts[4], pts[5]]
                    rads = [0.098, 0.052, 0.043, 0.054]

                def leg_role(ri, sk):
                    if ri >= len(pts) - 2:
                        return 'dark_leather'
                    if ri == len(pts) - 3 and len(pts) >= 5:
                        return 'deer_dark'
                    return 'deer_coat'

                b.tube(pts, rads, role='deer_coat', n=n_seg, ring_roles=leg_role)


# ------------------------------------------------------------------ PART 5: HARNESS TRACES & REINS
def build_harness_and_reins(b: SolidBuilder, hand_l, hand_r, rear_l, rear_r, lead_l, lead_r, lod: int):
    """Connects sleigh runners/prow -> rear reindeer -> lead reindeer with sweeping golden traces & reins."""
    n_t = 4 if lod == 0 else 3
    r_trace = 0.036 if lod < 2 else 0.046
    r_rein = 0.025 if lod < 2 else 0.034

    b.tube([(-0.92, 0.88, -0.78), (0.92, 0.88, -0.78)], 0.038, role='gold', n=n_t)

    for sx, r_info, l_info in ((+1.0, rear_l, lead_l), (-1.0, rear_r, lead_r)):
        p_sleigh = Vector((sx * 0.86, 0.88, -0.80))
        p_r_col = r_info['col_l'] if sx > 0 else r_info['col_r']
        p_l_col = l_info['col_l'] if sx > 0 else l_info['col_r']
        b.tube(catenary_3d(p_sleigh, p_r_col, 0.14, 5 if lod == 0 else (3 if lod == 1 else 2)), r_trace, role='gold', n=n_t)
        b.tube(catenary_3d(p_r_col, p_l_col, 0.12, 5 if lod == 0 else (3 if lod == 1 else 2)), r_trace, role='gold', n=n_t)

    if lod == 0:
        p_c0 = Vector((0.0, 0.88, -0.78))
        p_c1 = (rear_l['col_r'] + rear_r['col_l']) * 0.5
        p_c2 = (lead_l['col_r'] + lead_r['col_l']) * 0.5
        # Keep tiny longitudinal separation at the yoke junctions so separate closed tubes never fuse an edge!
        b.tube(catenary_3d(p_c0, p_c1 - Vector((0, 0, 0.01)), 0.14, 4), r_trace * 0.85, role='gold_dark', n=3)
        b.tube(catenary_3d(p_c1 + Vector((0, 0, 0.01)), p_c2 - Vector((0, 0, 0.01)), 0.12, 4), r_trace * 0.85, role='gold_dark', n=3)
        b.tube([rear_r['col_l'], rear_l['col_r']], 0.030, role='gold', n=3)
        b.tube([lead_r['col_l'], lead_l['col_r']], 0.030, role='gold', n=3)

    for hand, r_info, l_info, sx in ((hand_l, rear_l, lead_l, +1.0), (hand_r, rear_r, lead_r, -1.0)):
        p_r_br = r_info['br_l'] if sx > 0 else r_info['br_r']
        p_l_br = l_info['br_l'] if sx > 0 else l_info['br_r']

        # Graceful outward sweep from Santa's hand over the side of the prow into the outer cheek bit ring!
        r1 = cubic_bezier(
            hand,
            hand + Vector((sx * 0.34, 0.26, 0.65)),
            p_r_br + Vector((sx * 0.18, -0.18, -1.10)),
            p_r_br,
            6 if lod == 0 else (4 if lod == 1 else 2)
        )
        b.tube(r1, r_rein, role='rein_leather', n=3)

        # Catenary droop from rear deer outer cheek bit ring to lead deer outer cheek bit ring
        r2 = catenary_3d(p_r_br, p_l_br, 0.24, 5 if lod == 0 else (3 if lod == 1 else 2))
        b.tube(r2, r_rein, role='rein_leather', n=3)


# ------------------------------------------------------------------ BUILD ALL 5 MESHES FOR ONE LOD
def build_lod(lod: int):
    """Construct all 5 meshes for one LOD level, parented under Empty `sleigh_LOD<lod>`.
    Returns (group_empty, dict_of_mesh_objects).
    """
    b_body = SolidBuilder(PIVOTS['body'])
    b_lf = SolidBuilder(PIVOTS['legs_lead_f'])
    b_lb = SolidBuilder(PIVOTS['legs_lead_b'])
    b_rf = SolidBuilder(PIVOTS['legs_rear_f'])
    b_rb = SolidBuilder(PIVOTS['legs_rear_b'])

    # Sleigh, gifts, Santa
    build_sleigh_hull(b_body, lod)
    build_gifts(b_body, lod)
    hand_l, hand_r = build_santa(b_body, lod)

    # Rear reindeer pair (center z = +1.25, y = 1.18 -> shoulders at z=+1.72, hips at z=+0.58)
    rear_xs = (0.84, -0.84)
    rear_l = build_reindeer_body(b_body, rear_xs[0], 1.18, 1.25, lod, is_rudolph=False, head_lift=0.0, head_yaw=0.05)
    rear_r = build_reindeer_body(b_body, rear_xs[1], 1.18, 1.25, lod, is_rudolph=False, head_lift=0.35, head_yaw=-0.05)
    build_front_legs_pair(b_rf, rear_xs, PIVOTS['legs_rear_f'][1], PIVOTS['legs_rear_f'][2], lod)
    build_back_legs_pair(b_rb, rear_xs, PIVOTS['legs_rear_b'][1], PIVOTS['legs_rear_b'][2], lod)

    # Lead reindeer pair (center z = +4.10, y = 1.34 -> ascending arc! shoulders at z=+4.57, hips at z=+3.43)
    # Right-lead deer (-X = inner side facing tower on clockwise orbit) is Rudolph with proud lifted head & glowing red nose!
    lead_xs = (0.70, -0.70)
    lead_l = build_reindeer_body(b_body, lead_xs[0], 1.34, 4.10, lod, is_rudolph=False, head_lift=0.10, head_yaw=0.04)
    lead_r = build_reindeer_body(b_body, lead_xs[1], 1.34, 4.10, lod, is_rudolph=True,  head_lift=0.85, head_yaw=-0.04)
    build_front_legs_pair(b_lf, lead_xs, PIVOTS['legs_lead_f'][1], PIVOTS['legs_lead_f'][2], lod)
    build_back_legs_pair(b_lb, lead_xs, PIVOTS['legs_lead_b'][1], PIVOTS['legs_lead_b'][2], lod)

    if lod == 0:
        log('Rudolph actual nose world pos:', tuple(round(v, 3) for v in lead_r['nose']))

    # Harnesses, golden traces & sweeping reins
    build_harness_and_reins(b_body, hand_l, hand_r, rear_l, rear_r, lead_l, lead_r, lod)

    # Create parent group Empty at origin
    grp = bpy.data.objects.new(f'sleigh_LOD{lod}', None)
    grp.location = (0.0, 0.0, 0.0)
    bpy.context.scene.collection.objects.link(grp)

    parts = {}
    for key, builder in (('body', b_body), ('legs_lead_f', b_lf), ('legs_lead_b', b_lb),
                         ('legs_rear_f', b_rf), ('legs_rear_b', b_rb)):
        ob = builder.to_mesh(f'sleigh_{key}_LOD{lod}')
        ob.parent = grp
        # Keep local translation relative to grp at (0,0,0)
        ob.location = _g2b(PIVOTS[key])
        parts[key] = ob

    return grp, parts


# ------------------------------------------------------------------ CYCLES BAKE + HYBRID SWATCH ATLAS
SWATCH_V_FRAC = 0.08  # bottom 8% of atlas = clean swatch strip for LOD1 & LOD2 (zero color bleed!)


def _make_source_mat(role_name, mode='color'):
    """Cycles source material for one role."""
    base_hex, rough, metal, emit_hex, emit_str, n_amp = ROLES[role_name]
    m = bpy.data.materials.new(f'src_{mode}_{role_name}')
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    if mode == 'color':
        bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
        nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
        c_lin = srgb(base_hex)
        if n_amp > 0.001:
            tc = nt.nodes.new('ShaderNodeTexCoord')
            nz = nt.nodes.new('ShaderNodeTexNoise')
            nz.inputs['Scale'].default_value = 5.5
            nz.inputs['Detail'].default_value = 2.0
            nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
            # Mix subtle darker/lighter variation around base color
            c_lo = (c_lin[0] * (1.0 - n_amp), c_lin[1] * (1.0 - n_amp), c_lin[2] * (1.0 - n_amp), 1.0)
            c_hi = (min(1.0, c_lin[0] * (1.0 + n_amp * 0.85)),
                    min(1.0, c_lin[1] * (1.0 + n_amp * 0.85)),
                    min(1.0, c_lin[2] * (1.0 + n_amp * 0.85)), 1.0)
            mx = nt.nodes.new('ShaderNodeMix')
            mx.data_type = 'RGBA'
            mx.inputs['A'].default_value = c_lo
            mx.inputs['B'].default_value = c_hi
            nt.links.new(nz.outputs['Fac'], mx.inputs['Factor'])
            nt.links.new(mx.outputs['Result'], bsdf.inputs['Base Color'])
        else:
            bsdf.inputs['Base Color'].default_value = c_lin
    elif mode == 'emit':
        em = nt.nodes.new('ShaderNodeEmission')
        nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
        ec = srgb(emit_hex)
        em.inputs['Color'].default_value = (ec[0] * emit_str, ec[1] * emit_str, ec[2] * emit_str, 1.0)
    elif mode == 'orm':
        em = nt.nodes.new('ShaderNodeEmission')
        nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
        em.inputs['Color'].default_value = (1.0, rough, metal, 1.0)
    return m


def _assign_role_slots(ob, mats):
    ob.data.materials.clear()
    for m in mats:
        ob.data.materials.append(m)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    lay = bm.faces.layers.int.get('role')
    for f in bm.faces:
        f.material_index = f[lay]
    bm.to_mesh(ob.data)
    bm.free()


def _swatch_uv(role_idx):
    """Center (u, v) of role_idx's swatch cell in the bottom strip of the atlas."""
    n = len(ROLE_NAMES)
    u = (role_idx + 0.5) / n
    v = SWATCH_V_FRAC * 0.5
    return (u, v)


def _apply_swatch_uvs(ob):
    """Map every face of a LOD1/LOD2 mesh to its role's clean swatch center in the bottom strip."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    lay = bm.faces.layers.int.get('role')
    uvl = bm.loops.layers.uv.get('atlas') or bm.loops.layers.uv.new('atlas')
    for f in bm.faces:
        uv = _swatch_uv(f[lay])
        for l in f.loops:
            l[uvl].uv = uv
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.uv_layers.active = ob.data.uv_layers['atlas']


def bake_shared_atlas(lod0_parts, lod1_parts, lod2_parts, size, work_dir):
    """Unwrap all 5 LOD0 meshes into the upper 92% of one shared UV atlas, bake Cycles
    Color + AO + ORM + Emission into 3 images, paint the bottom 8% swatch strip for LOD1/2,
    and assign the single `sleigh_atlas` material to ALL meshes across all 3 LODs.
    """
    t0 = time.time()
    objs0 = list(lod0_parts.values())

    # 1. Per-role Smart-UV unwrap each LOD0 mesh so NO island ever crosses a role boundary
    #    (eliminates all color bleeding across saddle stripes, ribbons, bells, hooves, and face/beard!).
    for o in objs0:
        if 'atlas' not in o.data.uv_layers:
            o.data.uv_layers.new(name='atlas')
        o.data.uv_layers.active = o.data.uv_layers['atlas']
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bm = bmesh.new()
        bm.from_mesh(o.data)
        lay = bm.faces.layers.int.get('role')
        present_roles = sorted({f[lay] for f in bm.faces})
        bm.free()
        for ri in present_roles:
            bpy.ops.object.mode_set(mode='EDIT')
            bpy.ops.mesh.select_all(action='DESELECT')
            bpy.ops.object.mode_set(mode='OBJECT')
            bm = bmesh.new()
            bm.from_mesh(o.data)
            lay = bm.faces.layers.int.get('role')
            for f in bm.faces:
                f.select = (f[lay] == ri)
            bm.to_mesh(o.data)
            bm.free()
            bpy.ops.object.mode_set(mode='EDIT')
            bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.005,
                                     area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
            bpy.ops.object.mode_set(mode='OBJECT')
            # Offset each role's UVs in UV-space so pack_islands keeps every role island strictly disjoint
            bm = bmesh.new()
            bm.from_mesh(o.data)
            lay = bm.faces.layers.int.get('role')
            uvl = bm.loops.layers.uv['atlas']
            for f in bm.faces:
                if f[lay] == ri:
                    for l in f.loops:
                        l[uvl].uv.x += ri * 20.0
            bm.to_mesh(o.data)
            bm.free()

    # Pack all 5 LOD0 meshes together into one unified atlas with clean margin padding
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs0:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs0[0]
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(margin=0.006, rotate=True, scale=True)
    bpy.ops.object.mode_set(mode='OBJECT')

    # Compress V from [0, 1] into [SWATCH_V_FRAC + 0.014, 0.996] so LOD0 islands never touch the swatch strip
    v_lo = SWATCH_V_FRAC + 0.014
    v_span = 0.996 - v_lo
    for o in objs0:
        uvl = o.data.uv_layers['atlas']
        for d in uvl.data:
            d.uv = (d.uv.x * 0.992 + 0.004, v_lo + d.uv.y * v_span)

    # 2. Allocate atlas images
    imgs = {}
    for k, fill in (('color', (0, 0, 0, 1)), ('ao', (1, 1, 1, 1)),
                    ('emit', (0, 0, 0, 1)), ('orm', (1, 0.5, 0, 1))):
        im = bpy.data.images.new(f'sleigh_{k}', size, size, alpha=False, float_buffer=False)
        im.generated_color = fill
        imgs[k] = im
    imgs['orm'].colorspace_settings.name = 'Non-Color'
    imgs['ao'].colorspace_settings.name = 'Non-Color'

    # Hide LOD1 & LOD2 during Cycles bake so only LOD0 geometry casts AO!
    for grp_parts in (lod1_parts, lod2_parts):
        for o in grp_parts.values():
            o.hide_render = True

    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.use_denoising = False

    def run_bake(target_img, kind, samples, mats):
        for o in objs0:
            _assign_role_slots(o, mats)
            for slot in o.material_slots:
                nt = slot.material.node_tree
                for n in [n for n in nt.nodes if n.name == 'BAKE_TARGET']:
                    nt.nodes.remove(n)
                t = nt.nodes.new('ShaderNodeTexImage')
                t.name = 'BAKE_TARGET'
                t.image = target_img
                nt.nodes.active = t
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs0:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs0[0]
        sc.cycles.samples = samples
        bk = sc.render.bake
        bk.margin = 6
        bk.margin_type = 'EXTEND'
        bk.use_clear = True
        if kind == 'DIFFUSE_COLOR':
            bk.use_pass_direct = False
            bk.use_pass_indirect = False
            bk.use_pass_color = True
            bpy.ops.object.bake(type='DIFFUSE')
        elif kind == 'AO':
            bpy.ops.object.bake(type='AO')
        else:
            bpy.ops.object.bake(type='EMIT')

    mats_col = [_make_source_mat(r, 'color') for r in ROLE_NAMES]
    mats_em = [_make_source_mat(r, 'emit') for r in ROLE_NAMES]
    mats_orm = [_make_source_mat(r, 'orm') for r in ROLE_NAMES]

    run_bake(imgs['color'], 'DIFFUSE_COLOR', samples=1, mats=mats_col)
    log('baked color', round(time.time() - t0, 1), 's')
    run_bake(imgs['ao'], 'AO', samples=32, mats=mats_col)
    log('baked AO', round(time.time() - t0, 1), 's')
    run_bake(imgs['emit'], 'EMIT', samples=1, mats=mats_em)
    run_bake(imgs['orm'], 'EMIT', samples=1, mats=mats_orm)
    log('baked emit+orm', round(time.time() - t0, 1), 's')

    # Unhide LOD1 & LOD2
    for grp_parts in (lod1_parts, lod2_parts):
        for o in grp_parts.values():
            o.hide_render = False

    # 3. Denoise baked AO (eliminates Monte Carlo grain for silky shading & 3x smaller WebP!),
    #    composite gentle crisp AO into color & ORM, and paint clean bottom swatch strip.
    col = np.array(imgs['color'].pixels[:], dtype=np.float32).reshape(size, size, 4)
    ao = np.array(imgs['ao'].pixels[:], dtype=np.float32).reshape(size, size, 4)
    orm = np.array(imgs['orm'].pixels[:], dtype=np.float32).reshape(size, size, 4)
    emi = np.array(imgs['emit'].pixels[:], dtype=np.float32).reshape(size, size, 4)

    # 2-pass separable [1, 2, 1]/4 smooth on AO channel only (UV islands have 6px extended margins)
    a2 = np.clip(ao[:, :, 0], 0.0, 1.0)
    for _ in range(2):
        a2 = 0.25 * np.roll(a2, -1, 1) + 0.5 * a2 + 0.25 * np.roll(a2, 1, 1)
        a2 = 0.25 * np.roll(a2, -1, 0) + 0.5 * a2 + 0.25 * np.roll(a2, 1, 0)
    a = a2[:, :, None]
    a_soft = 0.42 + 0.58 * a
    is_emit = (emi[:, :, 0:1] + emi[:, :, 1:2] + emi[:, :, 2:3]) > 0.05
    a_final = np.where(is_emit, 1.0, a_soft)
    col[:, :, :3] = np.clip(col[:, :, :3] * (0.68 + 0.32 * a_final), 0.0, 1.0)
    orm[:, :, 0:1] = a_final
    orm[:, :, 3] = 1.0

    # Paint bottom SWATCH_V_FRAC strip (row 0 = bottom in Blender image pixel order!)
    strip_h = int(round(size * SWATCH_V_FRAC))
    n_roles = len(ROLE_NAMES)
    for ri, rname in enumerate(ROLE_NAMES):
        c0 = int(round(ri * size / n_roles))
        c1 = int(round((ri + 1) * size / n_roles))
        base_hex, rough, metal, emit_hex, emit_str, _ = ROLES[rname]
        # sRGB pixels because imgs['color'] and imgs['emit'] are sRGB buffers in Blender
        scol = _rgb_srgb(base_hex)
        # Apply gentle 0.94 AO multiplier to non-emissive swatches so LOD1/2 match LOD0 brightness seamlessly
        k_sw = 1.0 if emit_str > 0 else 0.94
        col[:strip_h, c0:c1, :3] = scol * k_sw
        col[:strip_h, c0:c1, 3] = 1.0
        orm[:strip_h, c0:c1, 0] = 1.0 if emit_str > 0 else 0.92
        orm[:strip_h, c0:c1, 1] = rough
        orm[:strip_h, c0:c1, 2] = metal
        orm[:strip_h, c0:c1, 3] = 1.0
        if emit_str > 0:
            emi[:strip_h, c0:c1, :3] = np.clip(_rgb_srgb(emit_hex) * emit_str, 0.0, 1.0)
        else:
            emi[:strip_h, c0:c1, :3] = 0.0
        emi[:strip_h, c0:c1, 3] = 1.0

    imgs['color'].pixels.foreach_set(col.ravel())
    imgs['orm'].pixels.foreach_set(orm.ravel())
    imgs['emit'].pixels.foreach_set(emi.ravel())
    for k in ('color', 'orm', 'emit'):
        imgs[k].update()
        imgs[k].filepath_raw = os.path.join(work_dir, f'sleigh_{k}.png')
        imgs[k].file_format = 'PNG'
        imgs[k].save()

    # 4. Build ONE final glTF-ready PBR material (`sleigh_atlas`)
    mat = bpy.data.materials.new('sleigh_atlas')
    mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    def mktex(im, cs):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = im
        t.interpolation = 'Linear'
        im.colorspace_settings.name = cs
        return t

    tc = mktex(imgs['color'], 'sRGB')
    to = mktex(imgs['orm'], 'Non-Color')
    te = mktex(imgs['emit'], 'sRGB')
    nt.links.new(tc.outputs['Color'], bsdf.inputs['Base Color'])
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(to.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
    nt.links.new(te.outputs['Color'], bsdf.inputs['Emission Color'])
    bsdf.inputs['Emission Strength'].default_value = 1.0

    # glTF Occlusion socket (reads ORM Red channel)
    g = bpy.data.node_groups.get('glTF Material Output') or bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
    if 'Occlusion' not in [s.name for s in g.interface.items_tree]:
        g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    gn = nt.nodes.new('ShaderNodeGroup')
    gn.node_tree = g
    gn.label = 'glTF Material Output'
    nt.links.new(sep.outputs['Red'], gn.inputs['Occlusion'])

    # 5. Apply swatch UVs to LOD1 & LOD2 and assign `sleigh_atlas` to ALL 15 meshes!
    for o in list(lod1_parts.values()) + list(lod2_parts.values()):
        _apply_swatch_uvs(o)

    for parts in (lod0_parts, lod1_parts, lod2_parts):
        for o in parts.values():
            o.data.materials.clear()
            o.data.materials.append(mat)
            for p in o.data.polygons:
                p.material_index = 0

    # Clean up temporary Cycles bake materials so GLB export has zero leftover material nodes
    for m in list(bpy.data.materials):
        if m.name.startswith('src_'):
            bpy.data.materials.remove(m)

    return mat, imgs


# ------------------------------------------------------------------ GLB VERIFICATION
def inspect_glb(path):
    """Parse GLB JSON chunk and print nodes, meshes, materials, images, and bounding box."""
    with open(path, 'rb') as f:
        magic, ver, length = struct.unpack('<III', f.read(12))
        assert magic == 0x46546C67, 'Not a valid GLB'
        chunk_len, chunk_type = struct.unpack('<II', f.read(8))
        gltf = json.loads(f.read(chunk_len).decode('utf-8'))
    log('GLB size:', os.path.getsize(path), 'bytes (', round(os.path.getsize(path) / 1024, 1), 'KB )')
    log('GLB materials:', [m.get('name') for m in gltf.get('materials', [])])
    log('GLB images:', [(im.get('name'), im.get('mimeType')) for im in gltf.get('images', [])])
    log('GLB extensionsUsed:', gltf.get('extensionsUsed', []))
    nodes = gltf.get('nodes', [])
    for idx, nd in enumerate(nodes):
        log(f'  node[{idx}]: {nd.get("name")} trans={nd.get("translation")} mesh={nd.get("mesh")} children={nd.get("children")}')


def measure_bounds(parts):
    """Compute world-space bounding box of a LOD's meshes in GAME coordinates."""
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for o in parts.values():
        ox, oy, oz = o.location  # Blender coords
        for v in o.data.vertices:
            bx, by, bz = ox + v.co.x, oy + v.co.y, oz + v.co.z
            gx, gy, gz = bx, bz, -by
            mins.x = min(mins.x, gx); mins.y = min(mins.y, gy); mins.z = min(mins.z, gz)
            maxs.x = max(maxs.x, gx); maxs.y = max(maxs.y, gy); maxs.z = max(maxs.z, gz)
    return mins, maxs


# ------------------------------------------------------------------ EEVEE PREVIEWS (DAY, NIGHT, GALLOP, LODS)
def render_previews(lods_data, mat, folder):
    os.makedirs(folder, exist_ok=True)
    all_meshes = [o for _, parts in lods_data for o in parts.values()]
    preview_scene(all_meshes, day=True)

    sc = bpy.context.scene
    bg = sc.world.node_tree.nodes['Background']
    sun = bpy.data.objects['sun']
    ground = bpy.data.objects['ground']
    ground.location = (0.0, 0.0, -3.5)   # put snowy ground plane 3.5 m below so sleigh looks airborne!
    bpy.data.materials['ground'].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = srgb(0xdce5f0)
    bsdf = mat.node_tree.nodes['Principled BSDF']

    # Add a soft cool-blue rim fill sun from opposite angle so underside & shadows read nicely in previews
    fill = bpy.data.objects.new('fill', bpy.data.lights.new('fill', 'SUN'))
    fill.data.energy = 1.0
    fill.data.color = (0.78, 0.88, 1.0)
    fill.rotation_euler = (math.radians(120), 0, math.radians(135))
    sc.collection.objects.link(fill)

    # Night lantern point light (only active in night previews to show warm spill on sleigh & reindeer)
    lan_light = bpy.data.objects.new('lan_pt', bpy.data.lights.new('lan_pt', 'POINT'))
    lan_light.data.energy = 0.0
    lan_light.data.color = (1.0, 0.78, 0.42)
    lan_light.data.shadow_soft_size = 0.25
    lan_light.location = _g2b(LANTERN_BULB_POS)
    sc.collection.objects.link(lan_light)

    rud_light = bpy.data.objects.new('rud_pt', bpy.data.lights.new('rud_pt', 'POINT'))
    rud_light.data.energy = 0.0
    rud_light.data.color = (1.0, 0.16, 0.10)
    rud_light.data.shadow_soft_size = 0.15
    rud_light.location = _g2b(RUDOLPH_NOSE_POS)
    sc.collection.objects.link(rud_light)

    def set_lighting(night):
        if night:
            bg.inputs['Color'].default_value = srgb(0x0e1832)
            bg.inputs['Strength'].default_value = 0.55
            sun.data.energy = 0.65
            sun.data.color = (0.62, 0.74, 1.0)
            fill.data.energy = 0.25
            bsdf.inputs['Emission Strength'].default_value = 4.2
            lan_light.data.energy = 260.0
            rud_light.data.energy = 55.0
            ground.hide_render = True
        else:
            bg.inputs['Color'].default_value = srgb(0x88b4e2)
            bg.inputs['Strength'].default_value = 1.15
            sun.data.energy = 3.8
            sun.data.color = (1.0, 0.96, 0.90)
            fill.data.energy = 1.0
            bsdf.inputs['Emission Strength'].default_value = 0.0
            lan_light.data.energy = 0.0
            rud_light.data.energy = 0.0
            ground.hide_render = False

    def show_lods(indices):
        keep = set(indices)
        for li, (_, parts) in enumerate(lods_data):
            for o in parts.values():
                o.hide_render = li not in keep

    def pose_legs(parts, lf, lb, rf, rb):
        parts['legs_lead_f'].rotation_euler = (math.radians(lf), 0.0, 0.0)
        parts['legs_lead_b'].rotation_euler = (math.radians(lb), 0.0, 0.0)
        parts['legs_rear_f'].rotation_euler = (math.radians(rf), 0.0, 0.0)
        parts['legs_rear_b'].rotation_euler = (math.radians(rb), 0.0, 0.0)

    # --- Day previews (LOD0, lively mid-gallop pose!) ---
    show_lods([0])
    p0 = lods_data[0][1]
    pose_legs(p0, -22, 20, 18, -16)
    set_lighting(False)

    # 1. 3/4 front-right hero shot (shows Rudolph's nose on -X, lantern, Santa, sleigh, gifts!)
    render_view(os.path.join(folder, 'sleigh-hero-3q.png'), (-8.6, 4.1, 9.2), (0.0, 1.35, 0.2), lens=40)
    # 2. Pure right-side profile (full 11 m formation comfortably inside frame!)
    render_view(os.path.join(folder, 'sleigh-side-day.png'), (-16.8, 1.9, 0.1), (0.0, 1.45, 0.1), lens=46)
    # 3. Close-up Santa, sleigh scrollwork, front lantern, and gift pile
    render_view(os.path.join(folder, 'sleigh-closeup-santa.png'), (-4.4, 2.7, -0.3), (0.0, 1.55, -3.1), lens=46)
    # 4. Close-up reindeer team, antlers, harnesses, bells & Rudolph
    render_view(os.path.join(folder, 'sleigh-closeup-reindeer.png'), (-4.8, 2.5, 6.0), (0.0, 1.55, 2.9), lens=44)
    # 5. Game camera distance & upward angle (~36 m away looking slightly up at the airborne sleigh against sky!)
    ground.hide_render = True
    render_view(os.path.join(folder, 'sleigh-game-cam.png'), (-24.0, -7.0, 24.0), (0.0, 1.4, 0.2), lens=38)

    # --- Night previews (LOD0, glowing lantern, sleigh rail bulbs & Rudolph's nose!) ---
    set_lighting(True)
    render_view(os.path.join(folder, 'sleigh-night-hero.png'), (-8.6, 4.1, 9.2), (0.0, 1.35, 0.2), lens=40)
    render_view(os.path.join(folder, 'sleigh-night-side.png'), (-16.8, 1.9, 0.1), (0.0, 1.45, 0.1), lens=46)
    render_view(os.path.join(folder, 'sleigh-night-game-cam.png'), (-24.0, -7.0, 24.0), (0.0, 1.4, 0.2), lens=38)

    # --- Gallop articulation extreme-angle stress test (+/-28 deg) ---
    set_lighting(False)
    pose_legs(p0, -28, 28, 26, -26)
    render_view(os.path.join(folder, 'sleigh-gallop-test.png'), (-9.8, 1.8, 2.8), (0.0, 1.30, 2.6), lens=44)
    pose_legs(p0, 0, 0, 0, 0)

    # --- LOD0 / LOD1 / LOD2 comparison sheet (stacked side by side in X!) ---
    show_lods([0, 1, 2])
    for li, (grp, parts) in enumerate(lods_data):
        grp.location = ((li - 1) * 4.8, 0.0, 0.0)
        pose_legs(parts, -18, 18, 16, -16)
    render_view(os.path.join(folder, 'sleigh-lods.png'), (-12.5, 6.8, 13.5), (0.0, 1.4, 0.3), lens=36)

    # Reset transforms cleanly
    for grp, parts in lods_data:
        grp.location = (0.0, 0.0, 0.0)
        pose_legs(parts, 0, 0, 0, 0)


# ------------------------------------------------------------------ MAIN
def main():
    argv = cli()
    out_glb = argv[0] if argv and not argv[0].startswith('--') else '/tmp/sleigh.glb'
    def opt(k, d): return argv[argv.index(k) + 1] if k in argv else d
    size = int(opt('--size', 512))
    previews_dir = opt('--previews', None)

    t0 = time.time()
    reset()

    lods_data = [build_lod(i) for i in (0, 1, 2)]

    # Report triangle counts & verify budget
    tri_summary = []
    for li, (_, parts) in enumerate(lods_data):
        per_part = {}
        tot = 0
        for k, o in parts.items():
            o.data.calc_loop_triangles()
            tc = len(o.data.loop_triangles)
            per_part[k] = tc
            tot += tc
        tri_summary.append((tot, per_part))
        log(f'LOD{li} total triangles: {tot}  breakdown={per_part}')

    assert tri_summary[0][0] <= 8000, f'LOD0 exceeds 8000 tris: {tri_summary[0][0]}'

    mins, maxs = measure_bounds(lods_data[0][1])
    log('LOD0 bounds game coords: min=', tuple(round(v, 3) for v in mins),
        'max=', tuple(round(v, 3) for v in maxs),
        'size=', tuple(round(maxs[i] - mins[i], 3) for i in range(3)))

    work_dir = os.path.join(tempfile.gettempdir(), 'sleigh_work')
    os.makedirs(work_dir, exist_ok=True)
    mat, imgs = bake_shared_atlas(lods_data[0][1], lods_data[1][1], lods_data[2][1], size, work_dir)

    # Select all LOD groups and all child meshes for clean Draco+WebP GLB export
    export_objs = []
    for grp, parts in lods_data:
        export_objs.append(grp)
        export_objs.extend(parts.values())
    os.makedirs(os.path.dirname(os.path.abspath(out_glb)), exist_ok=True)
    export_glb(export_objs, out_glb, webp_quality=80)
    inspect_glb(out_glb)

    if previews_dir:
        render_previews(lods_data, mat, previews_dir)

    log('ALL DONE in', round(time.time() - t0, 1), 's')


if __name__ == '__main__':
    main()

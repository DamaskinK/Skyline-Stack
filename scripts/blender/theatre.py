"""State Theatre Kosice (neo-baroque, Adolf Lang, 1899) as a Draco GLB with three LODs (S0004 01).

    Blender -b --factory-startup -P scripts/blender/theatre.py -- <out.glb> [--stage geom|full] [--size 2048] [--previews <dir>] [--lods]

Local frame = js/landmarks/kosice.ts: facade at z = +26 looking +z (towards the singing fountain and the cathedral), width 33 (x), body z -14..26,
stage house behind to z = -26. The game places the model at the OSM footprint centre, rotated 18 degrees.
From the photos (Wikimedia Commons, see the ticket comments): cream plaster, rusticated ground floor with arched doors, a projecting central bay
whose first floor is a loggia of three tall arches between paired columns, a balustraded balcony, an entablature and a triangular pediment with a
lunette; two round corner pavilions with dark copper domes; behind them a big drum with arched windows and a dark grey-green copper dome with a lantern;
bronze statues on the cornice; dark roofs; square towers with mansards at the rear corners.
"""
import os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
from lib import *
from pipeline import *
import sculpts as SC

argv = cli(); out_glb = argv[0] if argv else '/tmp/theatre.glb'
PI = math.pi
PALETTE['copper'] = 0x445a50; PALETTE['copperDark'] = 0x36463f; PALETTE['copperLight'] = 0x566b60; PALETTE['gold'] = 0xd6aa48
PALETTE['glass'] = 0x7d9cb2; ROLES['glass'].update(rough=0.12, metal=0.25); ROLES['copper'].update(emit=(0x12281f, 1.0))        # S0023: panes that mirror the sky by day; a calmer floodlight on the copper
STYLES["stone"].update(c1=0xf4ecd0, c2=0xeadfbc, mortar=0xe0d4aa, bw=2.4, rh=1.0, msize=0.0, nz=0.12)
STYLES['stone2'].update(c1=0x4f5f55, c2=0x47574d, mortar=0x47574d, bw=0.6, rh=0.4, msize=0.0, nz=0.5)     # S0004 09: patinated bronze of the statues (one flat atlas patch)

body = Build('body'); cut = Build('cut'); inl = Build('inlay')

# ---------------------------------------------------------------- helpers
def rarch(w, h, seg=8):
    hw = w / 2; pts = [(-hw, 0), (hw, 0), (hw, h)]
    pts += [(hw * math.cos(PI * k / seg), h + hw * math.sin(PI * k / seg)) for k in range(1, seg)]
    pts += [(-hw, h)]
    return pts, h + hw

def opening(x, y, z, face, w, h, depth=0.55, glass=True, mull=True, role_back='glass', sill=None):
    """Round-headed recess in a wall: (x, y, z) = centre of the sill on the wall surface, `face` = outward direction (ry)."""
    prof, top = rarch(w, h)
    with cut.at(x, y, z, face): cut.prism(prof, -depth, 0.5)
    if glass:
        with inl.at(x, y, z, face):
            inl.prism(prof, -depth + 0.02, -depth + 0.14, role_back)
            if mull:
                inl.box(-0.05, 0.05, 0.0, top - 0.2, -depth + 0.02, -depth + 0.3, 'stone')
                inl.box(-w / 2, w / 2, h * 0.62, h * 0.62 + 0.1, -depth + 0.02, -depth + 0.28, 'stone')
    if sill:
        with body.at(x, y, z, face): body.box(-w / 2 - 0.25, w / 2 + 0.25, -0.18, 0.0, 0.0, 0.5, 'stone')
    return top

def surround(x, y, z, face, w, h, t=0.3, d=0.22):
    """Moulded frame round a round-headed opening (stone ring), proud of the wall."""
    prof, top = rarch(w + 2 * t, h)
    inner, _ = rarch(w, h)
    outer = [(px * 1.0, py) for px, py in prof]
    with body.at(x, y, z, face): body.prism([(px, py) for px, py in prof], 0.0, d, 'stone')

def pillar_ring(b, cx, cz, r, n, y0, y1, role='stone', rot=0.0):
    b.plan([(cx + r * math.cos(rot + 2 * PI * i / n), cz + r * math.sin(rot + 2 * PI * i / n)) for i in range(n)], y0, y1, role)

STATUES = []                                                                    # (x, y, z, ry, h, pose, seed): sculpted bronze figures, built at the end

def statue(b, x, y, z, h=2.4, role='copper', ry=None, pose=None):
    """Bronze figure on a stone plinth (S0004 09: sculpted, lib.Sculpt, instead of a lathe); faces away from the building centre."""
    b.cbox(x, z, 0.8, 0.8, y, y + 0.7, 'stone')
    if ry is None: ry = math.atan2(x, z - 4.0)
    STATUES.append((x, y + 0.7, z, ry, h - 0.7, pose or ('open', 'book', 'staff', 'prayer')[len(STATUES) % 4], len(STATUES)))

def balusters(b, x0, x1, y, z, h=1.0, pitch=0.32, rail=0.22):
    """Row of turned balusters between a plinth and a hand rail along local x at depth z."""
    b.box(x0, x1, y, y + 0.14, z - rail / 2, z + rail / 2, 'stone'); b.box(x0 - 0.04, x1 + 0.04, y + h - 0.14, y + h, z - rail / 2 - 0.04, z + rail / 2 + 0.04, 'stone')
    n = max(1, int((x1 - x0) / pitch))
    for i in range(n):
        xx = x0 + (i + 0.5) * (x1 - x0) / n
        with inl.at(xx, y + 0.1, z, 0):                                          # inlay, not unioned: hundreds of touching shells upset the exact boolean
            inl.lathe([(0, 0), (0.07, 0), (0.1, 0.19), (0.06, 0.39), (0.05, 0.59), (0.08, h - 0.36), (0.06, h - 0.26), (0.0, h - 0.2)], 6, 0, 'stone')

def dome(b, x, y, z, r, rot=0.0, n=16, role='copper', lantern=True, gold=True, tall=1.0):
    """Baroque dome: drum-less lathe with a lantern and a ball."""
    s = r / 10.0
    prof = [(0, 0), (10.4, 0), (10.4, 0.5), (9.8, 2.2), (8.4, 4.6), (6.2, 6.8), (3.6, 8.4), (1.9, 9.3)]
    if lantern: prof += [(1.9, 9.8), (2.4, 10.1), (2.4, 11), (1.5, 11.5), (1.5, 12.4), (0.7, 13.0), (0.15, 15.2)]
    else: prof += [(0.2, 9.9)]
    with b.at(x, y, z, 0): b.lathe([(rr * s, hh * s * tall) for rr, hh in prof], n, rot, role)
    if gold:
        top = (15.2 if lantern else 9.9) * s * tall
        with b.at(x, y + top, z, 0): b.lathe([(0, -0.1), (0.35, 0.0), (0.45, 0.45), (0.3, 0.8), (0.0, 0.95)], 6, 0, 'gold')

def mansard(b, x, y, z, half, h, ry=0.0, role='copper', gold=True):
    """Square mansard cap with a flared foot, a flat top and a finial (S0023)."""
    k = half * math.sqrt(2)
    with b.at(x, y, z, ry): b.lathe([(rr * k, hh) for rr, hh in ((0, 0), (1.12, 0), (1.12, 0.22), (0.98, 0.4), (0.84, h * 0.55), (0.74, h - 0.3), (0.82, h - 0.22), (0.82, h), (0, h))], 4, PI / 4, role)
    if gold:
        with b.at(x, y + h, z, 0): b.lathe([(0, -0.1), (0.22, 0.0), (0.14, 0.4), (0.3, 0.75), (0.2, 1.0), (0.0, 1.5)], 6, 0, role)

def rect_open(x, y, z, face, w, h, depth=0.4, bars=1):
    with cut.at(x, y, z, face): cut.box(-w / 2, w / 2, 0, h, -depth, 0.5)
    with inl.at(x, y, z, face):
        inl.box(-w / 2, w / 2, 0, h, -depth + 0.02, -depth + 0.14, 'glass')
        for k in range(1, bars + 1): xx = -w / 2 + w * k / (bars + 1); inl.box(xx - 0.05, xx + 0.05, 0, h, -depth + 0.02, -depth + 0.26, 'stone')
    with body.at(x, y, z, face): body.box(-w / 2 - 0.2, w / 2 + 0.2, h + 0.12, h + 0.42, 0.0, 0.22, 'stone')

def oval(x, y, z, face, rx, ry_, depth=0.4):
    pr = [(rx * math.cos(2 * PI * i / 14), ry_ * math.sin(2 * PI * i / 14)) for i in range(14)]
    with cut.at(x, y, z, face): cut.prism(pr, -depth, 0.5)
    with inl.at(x, y, z, face): inl.prism(pr, -depth + 0.02, -depth + 0.14, 'glass')

# ---------------------------------------------------------------- dimensions (m)
HW = 16.5; Z0 = -14.0; Z1 = 23.4
GROUND = 5.8; CORN = 15.5; PAV_H = 17.5
AV_HW = 7.6; AV_Z = 26.0                         # central projecting bay
STAGE = dict(hw=8.8, z0=-26.0, z1=-6.0, h=21.4)
PAV = [(-12.3, 19.8), (12.3, 19.8)]; PAV_R = 4.3
DRUM = dict(x=0.0, z=4.0, r=9.0, y0=CORN, y1=CORN + 5.6)

# S0023: the rear and the long sides, from "National Theatre Kosice - rear view.jpg" and "Kosice - National Theatre.jpg" (they were blank walls)
SIDE_TOWERS = (-0.8, 11.8); ARC = (2.9, 5.5, 8.1); PRO = 0.7
def rear(b):
    """Rear of the stage house: a rusticated base, pilasters and a pediment, a round gable between two square towers with mansards; low wings beside it."""
    z, hw, H = STAGE['z0'], STAGE['hw'], STAGE['h']
    with b.at(0, 0, z, PI):                                                       # local x to the left seen from the front, +z out of the rear wall
        b.box(-hw - 0.15, hw + 0.15, 8.5, 9.1, -0.1, 0.45, 'stone'); b.box(-hw - 0.3, hw + 0.3, 0, 0.7, -0.1, 0.3, 'stone')
        for x in (-5.3, -1.85, 1.85, 5.3): b.box(x - 0.42, x + 0.42, 9.1, 15.2, -0.1, 0.32, 'stone'); b.box(x - 0.55, x + 0.55, 14.8, 15.2, -0.1, 0.42, 'stone')
        b.box(-6.4, 6.4, 15.2, 15.9, -0.1, 0.6, 'stone'); b.prism([(-6.6, 15.9), (6.6, 15.9), (0, 18.5)], -0.1, 0.55, 'stone')
        with cut.at(0, 0, z, PI): cut.prism([(-4.9, 16.25), (4.9, 16.25), (0, 18.05)], 0.3, 1.0)
        b.prism([(1.0 * math.cos(2 * PI * k / 10), 17.0 + 0.72 * math.sin(2 * PI * k / 10)) for k in range(10)], 0.2, 0.62, 'stone')          # the coat of arms, a plain boss
        b.prism([(-5.4, 18.4), (5.4, 18.4), (5.4, H + 0.4)] + [(5.4 * math.cos(PI * k / 10), H + 0.4 + 2.7 * math.sin(PI * k / 10)) for k in range(1, 10)] + [(-5.4, H + 0.4)], -1.6, 0.25, 'stone')
        arc_ = lambda r, k_: [(r * math.cos(PI * j / 12), H + 0.35 + k_ * math.sin(PI * j / 12)) for j in range(13)]
        b.prism(arc_(5.8, 3.15) + arc_(5.2, 2.55)[::-1], -1.9, 0.6, 'stone')                                        # moulding over the round gable
        for sx in (-1, 1):                                                        # square towers at the corners of the gable
            x = sx * (hw - 1.55)
            b.box(x - 1.75, x + 1.75, 9.1, H + 0.7, -3.4, 0.3, 'stone'); b.box(x - 2.0, x + 2.0, H + 0.2, H + 0.7, -3.6, 0.55, 'stone'); b.box(x - 1.95, x + 1.95, 15.2, 15.7, -0.1, 0.5, 'stone')
            b.box(x - 0.5, x + 0.5, H - 2.6, H - 1.3, 0.2, 0.45, 'stone')
        for sx in (-1, 1): b.box(sx * 1.25 - 0.18, sx * 1.25 + 0.18, 0, 10.4, 0.4, 1.0, 'dark')         # the two steel posts of the stage door portal
        for sx in (-1, 1): b.box(sx * 3.4 - 1.9, sx * 3.4 + 1.9, 3.2, 3.8, -0.1, 0.9, 'stone'); b.box(sx * 5.0 - 0.3, sx * 5.0 + 0.3, 0, 3.2, -0.1, 0.9, 'stone')
    for sx in (-1, 1): mansard(b, sx * (hw - 1.55), H + 0.7, z + 1.55, 1.75, 2.7)
    for sx in (-1, 1):                                                            # low wings with a corner dome
        x0, x1 = sorted((sx * (hw - 0.2), sx * 16.2)); zb = Z0 - 8.2
        b.box(x0, x1, 0, 7.7, zb, Z0 + 0.2, 'stone'); b.box(x0, x1, 7.4, 8.1, zb - 0.35, Z0 + 0.2, 'stone'); b.box(*sorted((sx * 16.0, sx * 16.55)), 7.4, 8.1, zb - 0.35, Z0 + 0.2, 'stone')
        b.box(x0, x1, 0, 0.7, zb - 0.2, Z0 + 0.2, 'stone')
        q = [(x0 - 0.1, zb - 0.3), (x1 + 0.1, zb - 0.3), (x1 + 0.1, Z0 + 0.1), (x0 - 0.1, Z0 + 0.1)]
        b.pyramid(q, 8.1, (sx * 12.4, 9.5, Z0 - 1.5), 'dark'); mansard(b, sx * 13.9, 8.1, zb + 2.2, 1.9, 1.5, role='dark', gold=False)

def side(b, sx):
    """Long side: a projecting middle with two storeys of loggias between two bays that carry mansards, a pediment over an attic arcade, pilaster strips on the rest."""
    f = sx * PI / 2; X = sx * HW
    with b.at(X, 0, 5.5, f):                                                      # local x along the wall, +z outward
        z0, z1 = SIDE_TOWERS[0] - 5.5 - 2.3, SIDE_TOWERS[1] - 5.5 + 2.3
        k = -sx                                                                    # local x runs against or along world z
        lo, hi = sorted((k * z0, k * z1))
        b.box(lo, hi, 0, CORN + 0.6, -0.5, PRO, 'stone'); b.box(lo - 0.15, hi + 0.15, 0, 0.7, -0.4, PRO + 0.25, 'stone')
        for y0, y1, o in ((GROUND - 0.25, GROUND + 0.2, 0.2), (CORN - 0.3, CORN + 0.2, 0.45), (CORN + 0.2, CORN + 0.6, 0.8)): b.box(lo - o * 0.6, hi + o * 0.6, y0, y1, -0.4, PRO + o, 'stone')
        b.box(-4.0, 4.0, CORN + 0.6, CORN + 3.9, -3.2, PRO - 0.25, 'stone'); b.box(-4.3, 4.3, CORN + 3.7, CORN + 4.1, -3.4, PRO + 0.1, 'stone')
        b.prism([(-4.5, CORN + 4.1), (4.5, CORN + 4.1), (0, CORN + 6.0)], -3.4, PRO + 0.1, 'stone')
        b.box(-3.9, 3.9, CORN + 0.6, CORN + 1.5, PRO - 0.2, PRO + 0.05, 'stone')
        for t in SIDE_TOWERS:
            x = k * (t - 5.5)
            b.box(x - 2.3, x + 2.3, CORN + 0.5, CORN + 3.7, -4.2, PRO, 'stone'); b.box(x - 2.55, x + 2.55, CORN + 3.4, CORN + 3.9, -4.4, PRO + 0.3, 'stone')
            b.prism([(x + 2.4 * math.cos(PI * j / 8), CORN - 0.9 + 0.9 * math.sin(PI * j / 8)) for j in range(9)], PRO - 0.1, PRO + 0.35, 'stone')       # round hood under the cornice
            for dx in (-2.0, 2.0): b.box(x + dx - 0.25, x + dx + 0.25, GROUND + 0.2, CORN - 0.3, PRO - 0.1, PRO + 0.18, 'stone')
    for t in SIDE_TOWERS: mansard(b, X - sx * 1.75, CORN + 3.9, t, 2.3, 2.9)
    for zz in (Z0 + 5.8, -3.6, 14.6): b.box(*sorted((X - sx * 0.1, X + sx * 0.2)), GROUND + 0.2, CORN - 0.3, zz - 0.25, zz + 0.25, 'stone')

def rear_openings():
    z, H = STAGE['z0'], STAGE['h']
    for x in (-3.6, 0.0, 3.6):
        with cut.at(x, 10.0, z, PI): cut.prism(rarch(1.9, 2.0)[0], -0.3, 0.5)        # blind niches
        oval(x, 14.05, z, PI, 0.72, 0.55)
    prof = [(3.3 * math.cos(PI * k / 14), 3.3 * math.sin(PI * k / 14)) for k in range(15)]
    with cut.at(0, 19.4, z, PI): cut.prism(prof, -0.35, 1.0)                        # the great lunette in the gable
    with inl.at(0, 19.4, z, PI):
        inl.prism(prof, -0.33, -0.2, 'glass')
        for k in range(-3, 4):
            x = k * 0.82; inl.box(x - 0.06, x + 0.06, 0, math.sqrt(3.3 ** 2 - x * x) - 0.03, -0.33, -0.08, 'dark')
        for y in (0.95, 1.9): w = math.sqrt(3.3 ** 2 - y * y) - 0.05; inl.box(-w, w, y - 0.05, y + 0.05, -0.33, -0.08, 'dark')
    rect_open(0.0, 0.3, z, PI, 2.0, 7.6, 0.5, bars=1)                                # glass of the stage door portal
    for sx in (-1, 1):
        with cut.at(sx * 3.2, 0.0, z, PI): cut.box(-1.4, 1.4, 0.1, 3.0, -1.2, 1.0)
        with inl.at(sx * 3.2, 0.0, z, PI): inl.box(-1.4, 1.4, 0.1, 3.0, -1.18, -1.05, 'dark')
        for y in (4.4,): rect_open(sx * 5.2, y, z, PI, 1.5, 0.9, 0.3, bars=1)
        zb = Z0 - 8.2; opening(sx * 13.9, 4.0, zb, PI, 1.9, 1.2, 0.45); rect_open(sx * 10.4, 4.3, zb, PI, 1.0, 1.3); rect_open(sx * 10.4, 1.2, zb, PI, 1.0, 1.4); rect_open(sx * 13.9, 1.2, zb, PI, 1.2, 1.4)
        for zz in (Z0 - 6.0, Z0 - 2.6): opening(sx * 16.2, 4.0, zz, sx * PI / 2, 1.5, 1.4, 0.45); rect_open(sx * 16.2, 1.2, zz, sx * PI / 2, 1.1, 1.3)
        # main block beside the stage house, the corner tower
        opening(sx * 10.1, 8.9, Z0, PI, 1.2, 1.5, 0.45); opening(sx * 10.1, 12.3, Z0, PI, 1.2, 1.4, 0.45); opening(sx * 14.0, 12.1, Z0 - 0.35, PI, 1.4, 1.5, 0.45)
        with body.at(sx * 14.0, 0, Z0 - 0.35, PI): body.box(-0.7, 0.7, 9.3, 11.3, -0.1, 0.2, 'stone')
        for zz in (-22.0, -17.6): rect_open(sx * STAGE['hw'], 17.6, zz, sx * PI / 2, 1.2, 1.7)

def side_openings(sx):
    f = sx * PI / 2; X = sx * HW; XP = sx * (HW + PRO); A, B = GROUND + 0.7, GROUND + 5.2
    for zz in (-7.2, -5.0):                                                       # plain rear part
        rect_open(X, 1.2, zz, f, 1.2, 1.5); opening(X, 3.6, zz, f, 1.1, 0.9, 0.4, mull=False); opening(X, A, zz, f, 1.2, 2.2, 0.45); opening(X, B, zz, f, 1.2, 1.7, 0.45)
    for zz in (16.6, 21.7): opening(X, 0.9, zz, f, 1.5, 2.6, 0.45, mull=False); opening(X, A, zz, f, 1.4, 2.6, 0.45); opening(X, B, zz, f, 1.3, 1.6, 0.45)       # by the round pavilion
    XT = sx * 16.75
    for zz in (Z0 + 1.0, Z0 + 3.4): opening(XT, A, zz, f, 1.2, 2.2, 0.45); opening(XT, B, zz, f, 1.2, 1.7, 0.45); rect_open(XT, 1.4, zz, f, 1.2, 2.2)
    for t in SIDE_TOWERS:
        opening(XP, 0.9, t, f, 1.9, 2.2, 0.5); opening(XP, A, t, f, 1.7, 2.4, 0.5); opening(XP, B - 0.2, t, f, 1.5, 1.5, 0.45); oval(XP, CORN + 2.1, t, f, 0.75, 0.6)
    for zz in ARC:                                                                # loggias: two storeys of deep arches with a parapet, an arcade in the attic
        opening(XP, 0.9 if zz != ARC[1] else 0.2, zz, f, 1.5, 2.3, 0.6, role_back='glass')
        for y, h in ((A - 0.1, 2.5), (B - 0.1, 2.2)):
            opening(XP, y, zz, f, 2.05, h, 1.7, mull=True)
            with inl.at(XP, y, zz, f): inl.box(-1.02, 1.02, 0.0, 0.85, -0.35, -0.12, 'stone'); inl.box(-1.02, 1.02, 0.85, 0.97, -0.42, -0.05, 'stone')
        opening(sx * (HW + PRO - 0.25), CORN + 1.5, zz, f, 1.9, 1.0, 1.6, mull=False)

def build():
    b = body
    # --- masses
    b.box(-HW, HW, 0, CORN, Z0, Z1, 'stone')                                                  # main block
    b.box(-HW - 0.35, HW + 0.35, 0, 0.7, Z0 - 0.35, Z1 + 0.35, 'stone')                      # plinth
    b.box(-HW - 0.5, HW + 0.5, CORN - 0.3, CORN + 0.2, Z0 - 0.5, Z1 + 0.5, 'stone')            # cornice
    b.box(-HW - 0.9, HW + 0.9, CORN + 0.2, CORN + 0.6, Z0 - 0.9, Z1 + 0.9, 'stone')
    b.box(-HW + 0.3, HW - 0.3, CORN + 0.6, CORN + 1.3, Z1 - 0.4, Z1, 'stone')                 # parapet along the front (balusters are a cut pattern below)
    b.box(-HW - 0.2, HW + 0.2, GROUND - 0.25, GROUND + 0.2, Z0 - 0.2, Z1 + 0.2, 'stone')     # string course over the rusticated ground floor
    b.box(-HW - 0.2, HW + 0.2, GROUND + 5.4, GROUND + 5.7, Z0 - 0.2, Z1 + 0.2, 'stone')      # string course under the cornice
    # shallow dark roof behind the parapets
    with b.at(0, 0, 0, 0): b.prism([(-HW, CORN + 0.2), (HW, CORN + 0.2), (0, CORN + 4.2)], Z0 + 2, Z1 - 3, 'dark')
    # stage house with a hipped dark roof
    S = STAGE
    b.box(-S['hw'], S['hw'], 0, S['h'], S['z0'], S['z1'], 'stone')
    b.box(-S['hw'] - 0.5, S['hw'] + 0.5, S['h'] - 0.3, S['h'] + 0.3, S['z0'] - 0.5, S['z1'] + 0.5, 'stone')
    with b.at(0, 0, 0, 0): b.prism([(-S['hw'] - 0.3, S['h'] + 0.2), (S['hw'] + 0.3, S['h'] + 0.2), (S['hw'] - 2.6, S['h'] + 2.0), (0, S['h'] + 2.9), (-S['hw'] + 2.6, S['h'] + 2.0)], S['z0'] + 1.4, S['z1'], 'dark')
    rear(b)
    for sx in (-1, 1): side(b, sx)
    # rear corner towers with square mansards (S0023)
    for sx in (-1, 1):
        b.box(sx * 14.0 - 2.75, sx * 14.0 + 2.75, 0.7, CORN + 0.75, Z0 - 0.35, Z0 + 5.15, 'stone')
        mansard(b, sx * 14.0, CORN + 0.75, Z0 + 2.4, 2.75, 3.6)
    # --- front: central bay (avant-corps) with the loggia, pavilions, steps
    b.box(-AV_HW, AV_HW, 0, CORN - 0.3, Z1 - 0.1, AV_Z, 'stone')
    b.box(-AV_HW - 0.45, AV_HW + 0.45, 0, 0.7, Z1 - 0.1, AV_Z + 0.35, 'stone')                  # plinth of the bay
    b.box(-AV_HW - 0.6, AV_HW + 0.6, CORN - 0.4, CORN + 0.4, Z1 - 0.1, AV_Z + 0.6, 'stone')    # entablature
    b.box(-AV_HW - 0.6, AV_HW + 0.6, GROUND - 0.25, GROUND + 0.2, Z1 - 0.1, AV_Z + 0.4, 'stone')
    # pediment: triangular, with a cornice, over the bay
    b.prism([(-AV_HW - 0.9, CORN + 0.4), (AV_HW + 0.9, CORN + 0.4), (0, CORN + 4.6)], Z1 - 0.1, AV_Z + 0.6, 'stone')
    # paired columns in front of the loggia (first floor), pilasters at the ends
    for sx in (-1, 1):
        for dx in (2.1, 2.9):
            with b.at(sx * dx, 0, AV_Z - 0.2, 0):
                b.lathe([(0.0, GROUND + 0.25), (0.55, GROUND + 0.25), (0.45, GROUND + 0.55), (0.4, GROUND + 4.9), (0.5, GROUND + 5.0), (0.55, GROUND + 5.4), (0.0, GROUND + 5.4)], 10, 0, 'stone')
        b.box(sx * (AV_HW - 0.5) - 0.5, sx * (AV_HW - 0.5) + 0.5, GROUND + 0.2, GROUND + 5.4, AV_Z - 0.2, AV_Z + 0.15, 'stone')
    # balcony slab and balustrade in front of the loggia
    b.box(-AV_HW + 0.2, AV_HW - 0.2, GROUND + 0.2, GROUND + 0.5, AV_Z, AV_Z + 0.6, 'stone')
    for (bx0, bx1) in ((-AV_HW + 0.3, -3.3), (-1.7, 1.7), (3.3, AV_HW - 0.3)):                     # balustrade with turned balusters between the column pairs
        balusters(b, bx0, bx1, GROUND + 0.5, AV_Z + 0.45, 1.05)
    # steps
    for i in range(3): b.box(-AV_HW - 0.8 + i * 0.2, AV_HW + 0.8 - i * 0.2, 0, 0.17 * (3 - i), AV_Z + 0.2, AV_Z + 0.2 + 0.5 * (3 - i), 'stone')
    # corner pavilions: round, with a cornice ring
    for (px, pz) in PAV:
        pillar_ring(b, px, pz, PAV_R, 12, 0, PAV_H, 'stone', rot=PI / 12)
        pillar_ring(b, px, pz, PAV_R + 0.4, 12, GROUND - 0.25, GROUND + 0.2, 'stone', rot=PI / 12)
        pillar_ring(b, px, pz, PAV_R + 0.55, 12, PAV_H - 0.7, PAV_H + 0.15, 'stone', rot=PI / 12)
        pillar_ring(b, px, pz, PAV_R + 0.3, 12, GROUND + 5.0, GROUND + 5.4, 'stone', rot=PI / 12)
        dome(b, px, PAV_H + 0.15, pz, 4.4, n=12, tall=1.15)
    # --- drum and central dome over the auditorium
    D = DRUM
    pillar_ring(b, D['x'], D['z'], D['r'], 16, D['y0'], D['y1'], 'stone', rot=PI / 16)
    pillar_ring(b, D['x'], D['z'], D['r'] + 0.45, 16, D['y1'] - 0.5, D['y1'] + 0.25, 'stone', rot=PI / 16)
    pillar_ring(b, D['x'], D['z'], D['r'] + 0.3, 16, D['y0'] + 1.0, D['y0'] + 1.4, 'stone', rot=PI / 16)
    dome(b, D['x'], D['y1'] + 0.25, D['z'], 9.6, n=16, tall=1.18)
    # S0004 09 (File:Kosice_State_Theatre_1.JPG, File:Kosice - National Theatre.jpg): stone ribs on the dome, four dormers with oculi, a figure on the lantern
    s_ = 9.6 / 10.0; prof = [(10.4, 0.5), (9.8, 2.2), (8.4, 4.6), (6.2, 6.8), (3.6, 8.4), (1.9, 9.3)]
    Y = D['y1'] + 0.25
    for i in range(16):
        a = (i + 0.5) * 2 * PI / 16 + PI / 16 * 0
        a = PI / 16 * (2 * i)
        pts = [(D['x'] + (rr * s_ + 0.08) * math.cos(a), Y + hh * s_ * 1.18, D['z'] + (rr * s_ + 0.08) * math.sin(a)) for rr, hh in prof]
        for k in range(len(pts) - 1): b.beam(pts[k], pts[k + 1], 0.32, 0.22, (0, 1, 0), 'stone')
    for face in (0.0, PI / 2, PI, -PI / 2):
        with b.at(D['x'] + math.sin(face) * 8.6, Y + 2.2, D['z'] + math.cos(face) * 8.6, face):
            b.box(-1.3, 1.3, 0, 2.6, -1.2, 0.5, 'stone')
            b.prism([(1.55 * math.cos(PI * k / 8), 2.6 + 1.0 * math.sin(PI * k / 8)) for k in range(9)], -1.2, 0.6, 'stone')
            b.prism([(0.75 * math.cos(2 * PI * k / 12), 1.4 + 0.75 * math.sin(2 * PI * k / 12)) for k in range(12)], 0.5, 0.58, 'glass')
    STATUES.append((D['x'], Y + 15.2 * s_ * 1.18 + 0.5, D['z'], 0.0, 2.6, 'open', 99))
    # statues on the cornice and the pediment
    for sx in (-1, 1):
        statue(b, sx * (AV_HW + 0.3), CORN + 0.4, AV_Z + 0.1, 2.6)
    statue(b, 0.0, CORN + 4.6, AV_Z - 0.2, 3.0, ry=0.0, pose='open')                              # figure on the pediment apex
    for sx in (-1, 1):                                                                           # reclining figures on the pediment slopes
        STATUES.append((sx * 3.2, CORN + 2.6, AV_Z + 0.1, sx * 0.5, 1.6, 'book' if sx < 0 else 'staff', 50 + sx))

def build_openings():
    # front, central bay: ground floor three round-headed doors/windows, first floor loggia (deep recesses between the paired columns)
    for i, x in enumerate((-4.9, 0.0, 4.9)):
        opening(x, 0.7, AV_Z, 0, 2.6, 3.6, 0.7, mull=(i != 1), role_back='dark' if i == 1 else 'glass')
        # first-floor loggia
        opening(x, GROUND + 0.5, AV_Z, 0, 2.7, 4.3, 1.6, mull=True)
    # lunette in the pediment (round window) with a gold ring
    with inl.at(0, CORN + 2.0, AV_Z + 0.55, 0):
        inl.prism([(1.1 * math.cos(2 * PI * i / 12), 1.1 * math.sin(2 * PI * i / 12)) for i in range(12)], 0.0, 0.15, 'gold')
        inl.prism([(0.8 * math.cos(2 * PI * i / 12), 0.8 * math.sin(2 * PI * i / 12)) for i in range(12)], 0.1, 0.2, 'glass')
    # pavilions: three windows per floor on the front half, facets of the 12-gon face 0, +-30, +-60 degrees
    fr = PAV_R * math.cos(PI / 12)
    for (px, pz) in PAV:
        for k in (-2, -1, 0, 1, 2):
            a = k * PI / 6
            x = px + fr * math.sin(a); z = pz + fr * math.cos(a)
            if k in (-2, 2): continue                                                         # outermost facets meet the side walls
            opening(x, 0.8, z, a, 1.5, 3.1, 0.5, mull=False)
            opening(x, GROUND + 0.9, z, a, 1.4, 3.3, 0.5, mull=True)
            opening(x, PAV_H - 5.2, z, a, 1.2, 2.5, 0.45, mull=False)
    rear_openings()
    for sx in (-1, 1): side_openings(sx)
    # drum: round-headed windows round the drum
    D = DRUM
    for i in range(16):
        a = (i + 0.0) * 2 * PI / 16                                                           # facet normals at multiples of 22.5 degrees
        x = D['x'] + D['r'] * math.cos(PI / 16) * math.cos(a); z = D['z'] + D['r'] * math.cos(PI / 16) * math.sin(a)
        if i % 2 == 0: opening(x, D['y0'] + 1.3, z, PI / 2 - a, 1.6, 2.2, 0.5, mull=True)
    # grooves of the rusticated ground floor (every 0.95 m): front bay, sides, rear
    for k in range(5):
        y = 0.9 + k * 0.95
        cut.box(-AV_HW, AV_HW, y, y + 0.1, AV_Z - 0.12, AV_Z + 0.5, 'stone')
        for sx in (-1, 1): cut.box(sx * HW - 0.12, sx * HW + 0.5, y, y + 0.1, Z0, Z1 - 8, 'stone') if sx > 0 else cut.box(sx * HW - 0.5, sx * HW + 0.12, y, y + 0.1, Z0, Z1 - 8, 'stone')
        for sx in (-1, 1): cut.box(*sorted((sx * (HW + PRO - 0.1), sx * (HW + PRO + 0.5))), y, y + 0.1, SIDE_TOWERS[0] - 2.4, SIDE_TOWERS[1] + 2.4, 'stone')
    for k in range(8):
        y = 0.95 + k * 0.95; cut.box(-STAGE['hw'], STAGE['hw'], y, y + 0.1, STAGE['z0'] - 0.5, STAGE['z0'] + 0.12, 'stone')
        for sx in (-1, 1):
            if y < 7.2: cut.box(*sorted((sx * 8.8, sx * 16.6)), y, y + 0.1, Z0 - 8.7, Z0 - 8.08, 'stone'); cut.box(*sorted((sx * 16.08, sx * 16.6)), y, y + 0.1, Z0 - 8.2, Z0 - 0.4, 'stone')

build(); build_openings()
sc = Sculpt(0.035)
for (x, y, z, ry, h, pose, seed) in STATUES:
    with sc.at(x, y, z, ry): SC.robed(sc, h, pose, seed=seed)
log('statues', len(STATUES), 'faces', sc.into(inl, 'stone2', 0.22))

VIEWS = {
    'front': ((-8, 4, 70), (0, 14, 0), 36),                  # from the singing fountain, as in the photo
    'front-low': ((-30, 2.5, 52), (0, 14, 20), 36),
    'nw': ((-64, 24, 46), (0, 14, 0), 36),
    'rear': ((4, 3, -76), (0, 11, -14), 40),
    'side': ((70, 5, -16), (8, 11, 2), 32),
    'flight': ((30, 34, -78), (0, 12, -4), 36),
    'aerial': ((60, 60, 60), (0, 12, 0), 42),
    'close': ((6, 4, 42), (0, 10, 28), 45),
}
assemble('theatre', body, cut, inl, argv, out_glb, size=2048, tiling={}, views=VIEWS, flat_roles=('stone2',),
         geom_colours={'stone': 0xf1e8cc, 'stone2': 0x4f5f55, 'tiles': 0x444444, 'copper': 0x56705f, 'gold': 0xd6aa48, 'glass': 0x34506a, 'dark': 0x2b2d31})

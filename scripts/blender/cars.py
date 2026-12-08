"""Slovak street car fleet (S0006 17): seven original bodies after the cars people drive in Slovakia, one Draco GLB with two LODs.

    Blender -b --factory-startup -P scripts/blender/cars.py -- assets/levels/kosice/cars.glb [--size 1024] [--previews <dir>] [--only liftback,suv] [--stats] [--cam x,y,z,tx,ty,tz,lens]

Classes (no badges, brand names or logos; plates are blank EU plates with the blue band):
  liftback   Octavia liftback class      4.69 x 1.83 x 1.47 m, wheelbase 2.69
  estate     Octavia Combi class         4.69 x 1.83 x 1.50 m (roof rails), wheelbase 2.69
  small      Fabia / i20 class           4.11 x 1.78 x 1.46 m, wheelbase 2.56
  hatch      Ceed / i30 / Golf class     4.31 x 1.80 x 1.45 m, wheelbase 2.65
  suv        Sportage / Tucson / Karoq   4.52 x 1.86 x 1.65 m (roof rails), wheelbase 2.68, black arch cladding
  saloon     Corolla / A4 class          4.63 x 1.78 x 1.44 m, wheelbase 2.70
  van        Transporter class panel van 4.90 x 1.90 x 1.99 m, wheelbase 3.00
References (Wikimedia Commons, see the ticket's Comments): side, front and rear photos of the Skoda Octavia IV liftback and Combi, Fabia IV,
Kia Ceed (2018), Kia Sportage (NQ5), Toyota Corolla saloon (E210) and VW Transporter T6; sizes from the makers' data sheets.

Node contract (game frame: x across, y up, z forward; 1 unit = 1 m). For every body B in the list above and LOD L in 0 (near) and 1 (far):
  car_B_LOD{L}         everything that keeps its own colour: glass, black trim and plastics, grille, chrome, tyres, rims, plates,
                       wheel wells, underbody. Material `car_atlas` (colour atlas with baked AO, ORM: occlusion, roughness, metal).
  car_B_paint_LOD{L}   the painted body panels only (and the mirror caps). Same material `car_atlas`, whose texels here are white x AO,
                       so the instance colour (InstancedMesh.setColorAt) is the paint colour. Only this node takes the instance colour.
  car_B_lights_LOD{L}  head lamps and daytime running lights (warm white), tail lamps (red) as COLOR_0 vertex colours, material
                       `car_lights` (draw with MeshBasicMaterial({ vertexColors: true }) like today's carLightGeo). In LOD0 the lamp lenses
                       close openings cut into the body, so the lights node must always be drawn with the body; LOD1 lamps sit 1 cm proud.
  All three nodes of one body share the origin: the middle of the car's length and width, on the ground (wheels touch y = 0); front +z.
  Wheels are part of car_B_LOD{L} (static). Every node carries extras: body, lod, part (rest | paint | lights), length, width, height,
  wheelbase, axles [front z, rear z], wheelR, track (wheel centre to wheel centre).
LOD0 is about 2-3k triangles per body (all three nodes), LOD1 at most 300.
"""
import os, sys, math, json, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt
from lib import cli, log, srgb, reset, boolean, evaluated_copy, union_self, make_images, bake, finish_images, save_images, tri_count, preview_scene, render_view

argv = cli(); OUT = argv[0] if argv and not argv[0].startswith('--') else '/tmp/cars.glb'
def opt(k, d): return argv[argv.index(k) + 1] if k in argv else d
SIZE = int(opt('--size', 1024)); PREVIEWS = opt('--previews', None); ONLY = opt('--only', None)
PI = math.pi
WORK = os.path.join(tempfile.gettempdir(), 'cars_work'); os.makedirs(WORK, exist_ok=True)

# ------------------------------------------------------------------ classes: colour (sRGB), roughness, metal
CLS = {
    'paint':   (0xf3f3f3, 0.30, 0.35), 'glass': (0x1b2430, 0.06, 0.55), 'trim': (0x101113, 0.30, 0.0), 'plastic': (0x1f2022, 0.80, 0.0),
    'grille':  (0x0b0c0d, 0.60, 0.0), 'chrome': (0xc9cdd2, 0.18, 0.95), 'under': (0x17181a, 0.95, 0.0), 'well': (0x111213, 0.95, 0.0),
    'tyre':    (0x1c1c1d, 0.90, 0.0), 'rim': (0xb9bec4, 0.30, 0.85), 'rimdark': (0x2a2c30, 0.55, 0.3), 'plate': (0xeeeeea, 0.40, 0.0),
    'euband':  (0x1e44a8, 0.40, 0.0), 'mirror': (0x8d939a, 0.10, 0.90), 'rail': (0x9da2a8, 0.35, 0.8),
    'lamp_head': (0xe4e8ec, 0.1, 0.0), 'lamp_drl': (0xffffff, 0.1, 0.0), 'lamp_tail': (0xc8121a, 0.1, 0.0), 'lamp_ind': (0xff9a1a, 0.1, 0.0),
}
NAMES = list(CLS)
LIGHT = {k for k in NAMES if k.startswith('lamp_')}
LIGHT_COL = {'lamp_head': 0xc9d0d6, 'lamp_drl': 0xffffff, 'lamp_tail': 0xd0141c, 'lamp_ind': 0xff9a1a}
DENS = {'paint': 1.0, 'glass': 0.45, 'trim': 0.45, 'plastic': 0.55, 'grille': 0.45, 'chrome': 0.55, 'under': 0.10, 'well': 0.12, 'tyre': 0.40,
        'rim': 0.70, 'rimdark': 0.35, 'plate': 0.9, 'euband': 0.9, 'mirror': 0.3, 'rail': 0.35}

# ------------------------------------------------------------------ specs: local z from the rear bumper (0) to the front bumper (L); W half width
# Heights and lengths measured on side photos (Ceed, Corolla, Sportage, T6) scaled to the makers' lengths; z of the windscreen base is on the centre line.
LB_BOT = [(0, 0.36), (0.12, 0.31), (0.45, 0.27), (0.80, 0.19), (1.45, 0.17), (3.3, 0.17), (3.95, 0.21), (4.55, 0.24), (4.69, 0.30)]
CAR_SETF = [(0.24, 0.12), (0.32, 0.04), (0.45, 0.0), (0.58, 0.005), (0.66, 0.03), (0.72, 0.08), (0.77, 0.17), (0.82, 0.32)]
CAR_SETR = [(0.28, 0.13), (0.38, 0.03), (0.55, 0.0), (0.85, 0.0), (0.96, 0.03), (1.02, 0.08), (1.07, 0.18)]
OCT_FRONT = dict(head=None, grille=dict(pts=[(-0.39, 0.50), (0.39, 0.50), (0.435, 0.60), (0.415, 0.705), (-0.415, 0.705), (-0.435, 0.60)], style='slats'),
                 intake=[(-0.60, 0.27), (0.60, 0.27), (0.56, 0.385), (-0.56, 0.385)], plate_f=0.44)

def head(x0, x1, yib, yit, yob, yot, c=0.02):
    """Head lamp outline (front view, right side), inner end x0, outer end x1; bottom / top heights at the inner and outer ends."""
    return dict(pts=[(x0, yib), (x1 - c, yob), (x1, yob + c), (x1, yot - c * 0.5), (x1 - c, yot), (x0 + c * 0.5, yit), (x0, yit - c)],
                drl=lambda u, v: v > yit + (yot - yit) * (u - x0) / (x1 - x0) - 0.024, quad=[(x0, yib), (x1, yob), (x1, yot), (x0, yit)])
def tail(x0, x1, yib, yit, yob, yot, c=0.02):
    return dict(pts=[(x0, yib), (x1 - c, yob), (x1, yob + c), (x1, yot - c), (x1 - c, yot), (x0, yit)], drl=None, quad=[(x0, yib), (x1, yob), (x1, yot), (x0, yit)])

SPECS = {
    'liftback': dict(
        L=4.69, W=0.915, H=1.47, wb=2.686, fo=0.94, r=0.317, tw=0.205, track=1.54, bot=LB_BOT, setF=CAR_SETF, setR=CAR_SETR,
        top=[(0, 0.99), (0.25, 1.02), (0.6, 1.03), (1.2, 1.01), (2.0, 0.975), (3.0, 0.94), (3.35, 0.925), (3.8, 0.875), (4.3, 0.815), (4.55, 0.785), (4.69, 0.76)],
        plan=(0.42, 0.62, 0.42, 0.66), cab=dict(ws=[(0.92, 3.38), (1.15, 2.96), (1.38, 2.56), (1.435, 2.42)], roof=[(2.45, 1.43), (2.1, 1.465), (1.6, 1.46), (1.25, 1.43), (1.0, 1.37)],
        rg=[(1.02, 0.36), (1.18, 0.70), (1.31, 0.98), (1.37, 1.10)], Wcb=0.80, Wcr=0.62, plan=(0.20, 0.80, 0.22, 0.78)),
        dlo=dict(a=0.08, c=0.22, top=0.04, pillars=[(2.06, 2.14), (1.10, 1.14)]), mirror=(3.22, 0.98),
        head=head(0.45, 0.82, 0.630, 0.690, 0.655, 0.745), tail=tail(0.33, 0.84, 0.855, 0.905, 0.85, 0.935),
        grille=OCT_FRONT['grille'], intake=OCT_FRONT['intake'], plate_f=0.44, plate_r=0.725, diffuser=(0.27, 0.37, 0.78)),
    'estate': dict(
        L=4.69, W=0.915, H=1.468, wb=2.686, fo=0.94, r=0.317, tw=0.205, track=1.54, bot=LB_BOT, setF=CAR_SETF,
        top=[(0, 0.99), (0.2, 1.015), (0.6, 1.025), (1.2, 1.01), (2.0, 0.975), (3.0, 0.94), (3.35, 0.925), (3.8, 0.875), (4.3, 0.815), (4.55, 0.785), (4.69, 0.76)],
        setR=[(0.28, 0.13), (0.38, 0.03), (0.55, 0.0), (0.85, 0.0), (0.96, 0.02), (1.02, 0.05), (1.07, 0.12)],
        plan=(0.42, 0.62, 0.36, 0.70), cab=dict(ws=[(0.92, 3.38), (1.15, 2.96), (1.38, 2.56), (1.435, 2.42)], roof=[(2.45, 1.43), (2.1, 1.46), (1.2, 1.455), (0.5, 1.44), (0.22, 1.415)],
        rg=[(1.0, 0.06), (1.20, 0.12), (1.35, 0.18), (1.415, 0.22)], Wcb=0.80, Wcr=0.63, plan=(0.20, 0.80, 0.16, 0.84)),
        dlo=dict(a=0.08, c=0.20, top=0.04, pillars=[(2.06, 2.14), (1.00, 1.08)]), mirror=(3.22, 0.98), rails=(0.40, 2.20),
        head=head(0.45, 0.82, 0.630, 0.690, 0.655, 0.745), tail=tail(0.40, 0.84, 0.87, 0.925, 0.85, 0.975),
        grille=OCT_FRONT['grille'], intake=OCT_FRONT['intake'], plate_f=0.44, plate_r=0.73, diffuser=(0.27, 0.37, 0.78)),
    'small': dict(
        L=4.108, W=0.89, H=1.46, wb=2.564, fo=0.80, r=0.31, tw=0.195, track=1.52,
        top=[(0, 0.97), (0.25, 1.0), (0.6, 1.005), (1.5, 0.985), (2.6, 0.95), (2.95, 0.93), (3.4, 0.875), (3.8, 0.815), (4.0, 0.785), (4.108, 0.76)],
        bot=[(0, 0.36), (0.12, 0.31), (0.40, 0.26), (0.62, 0.19), (1.2, 0.17), (2.9, 0.17), (3.5, 0.21), (3.98, 0.24), (4.108, 0.29)],
        setF=CAR_SETF, setR=CAR_SETR,
        plan=(0.40, 0.62, 0.38, 0.66), cab=dict(ws=[(0.93, 2.96), (1.15, 2.57), (1.38, 2.18), (1.44, 2.05)], roof=[(2.08, 1.43), (1.7, 1.46), (1.0, 1.455), (0.55, 1.435), (0.35, 1.41)],
        rg=[(0.99, 0.09), (1.18, 0.19), (1.35, 0.31), (1.41, 0.36)], Wcb=0.785, Wcr=0.62, plan=(0.20, 0.80, 0.18, 0.80)),
        dlo=dict(a=0.08, c=0.22, top=0.04, pillars=[(1.76, 1.84), (0.80, 0.84)]), mirror=(2.82, 0.98),
        head=head(0.40, 0.79, 0.665, 0.700, 0.700, 0.755), tail=tail(0.50, 0.80, 0.80, 0.955, 0.80, 0.975),
        grille=dict(pts=[(-0.36, 0.50), (0.36, 0.50), (0.40, 0.58), (0.37, 0.675), (-0.37, 0.675), (-0.40, 0.58)], style='slats'),
        intake=[(-0.55, 0.27), (0.55, 0.27), (0.51, 0.38), (-0.51, 0.38)], plate_f=0.43, plate_r=0.70, diffuser=(0.27, 0.36, 0.74)),
    'hatch': dict(
        L=4.31, W=0.90, H=1.45, wb=2.65, fo=0.88, r=0.32, tw=0.205, track=1.55,
        top=[(0, 0.98), (0.3, 1.01), (0.7, 1.02), (1.6, 0.99), (2.75, 0.955), (3.05, 0.935), (3.5, 0.88), (4.0, 0.815), (4.2, 0.79), (4.31, 0.765)],
        bot=[(0, 0.36), (0.12, 0.31), (0.42, 0.26), (0.66, 0.19), (1.2, 0.17), (3.0, 0.17), (3.6, 0.21), (4.15, 0.24), (4.31, 0.29)],
        setF=CAR_SETF, setR=CAR_SETR,
        plan=(0.42, 0.60, 0.40, 0.64), cab=dict(ws=[(0.935, 3.06), (1.16, 2.65), (1.38, 2.25), (1.43, 2.12)], roof=[(2.15, 1.425), (1.8, 1.45), (1.0, 1.44), (0.6, 1.41), (0.42, 1.375)],
        rg=[(1.01, 0.08), (1.18, 0.20), (1.32, 0.35), (1.375, 0.42)], Wcb=0.79, Wcr=0.61, plan=(0.20, 0.80, 0.20, 0.78)),
        dlo=dict(a=0.08, c=0.24, top=0.04, pillars=[(1.84, 1.92), (0.84, 0.88)]), mirror=(2.92, 0.98),
        head=head(0.44, 0.83, 0.660, 0.690, 0.700, 0.745), tail=tail(0.48, 0.84, 0.85, 0.92, 0.85, 0.95),
        grille=dict(pts=[(-0.36, 0.585), (0.36, 0.585), (0.39, 0.62), (0.36, 0.675), (-0.36, 0.675), (-0.39, 0.62)], style='tiger'),
        intake=[(-0.62, 0.27), (0.62, 0.27), (0.56, 0.47), (-0.56, 0.47)], plate_f=0.41, plate_r=0.70, diffuser=(0.27, 0.37, 0.76)),
    'suv': dict(
        L=4.515, W=0.932, H=1.645, wb=2.68, fo=0.925, r=0.36, tw=0.235, track=1.61,
        top=[(0, 1.10), (0.3, 1.14), (0.8, 1.15), (1.6, 1.12), (2.85, 1.075), (3.25, 1.05), (3.7, 1.0), (4.1, 0.965), (4.35, 0.945), (4.515, 0.92)],
        bot=[(0, 0.42), (0.15, 0.37), (0.55, 0.32), (0.85, 0.25), (1.4, 0.23), (3.1, 0.23), (3.65, 0.27), (4.3, 0.31), (4.515, 0.36)],
        setF=[(0.34, 0.12), (0.44, 0.03), (0.58, 0.0), (0.80, 0.005), (0.90, 0.03), (0.96, 0.08), (1.00, 0.16), (1.05, 0.32)],
        setR=[(0.40, 0.12), (0.50, 0.03), (0.65, 0.0), (0.95, 0.0), (1.06, 0.03), (1.13, 0.08), (1.18, 0.18)],
        plan=(0.42, 0.64, 0.40, 0.66), cab=dict(ws=[(1.06, 3.25), (1.30, 2.85), (1.52, 2.47), (1.58, 2.34)], roof=[(2.36, 1.595), (1.9, 1.62), (1.0, 1.615), (0.55, 1.59), (0.36, 1.56)],
        rg=[(1.14, 0.10), (1.33, 0.20), (1.50, 0.32), (1.56, 0.37)], Wcb=0.84, Wcr=0.67, plan=(0.20, 0.80, 0.20, 0.78)),
        dlo=dict(a=0.09, c=0.24, top=0.045, pillars=[(1.98, 2.06), (0.98, 1.02)]), mirror=(3.10, 1.10), rails=(0.45, 2.20), cladding=True,
        head=head(0.46, 0.86, 0.82, 0.855, 0.85, 0.905), tail=tail(0.46, 0.88, 0.99, 1.025, 0.97, 1.06),
        grille=dict(pts=[(-0.50, 0.50), (0.50, 0.50), (0.56, 0.62), (0.52, 0.80), (-0.52, 0.80), (-0.56, 0.62)], style='mesh'),
        intake=[(-0.55, 0.36), (0.55, 0.36), (0.50, 0.46), (-0.50, 0.46)], plate_f=0.43, plate_r=0.78, diffuser=None),
    'saloon': dict(
        L=4.63, W=0.89, H=1.435, wb=2.70, fo=0.92, r=0.315, tw=0.205, track=1.53,
        top=[(0, 1.02), (0.25, 1.045), (0.65, 1.05), (1.3, 1.03), (3.0, 0.95), (3.35, 0.925), (3.8, 0.865), (4.3, 0.79), (4.5, 0.765), (4.63, 0.74)],
        bot=[(0, 0.36), (0.12, 0.31), (0.45, 0.27), (0.78, 0.19), (1.4, 0.17), (3.3, 0.17), (3.95, 0.21), (4.5, 0.24), (4.63, 0.29)],
        setF=CAR_SETF, setR=[(0.28, 0.13), (0.38, 0.03), (0.55, 0.0), (0.85, 0.0), (0.97, 0.03), (1.03, 0.07), (1.08, 0.16)],
        plan=(0.42, 0.60, 0.44, 0.62), cab=dict(ws=[(0.925, 3.38), (1.15, 2.98), (1.37, 2.58), (1.415, 2.46)], roof=[(2.48, 1.41), (2.15, 1.435), (1.7, 1.43), (1.3, 1.40), (1.05, 1.35)],
        rg=[(1.04, 0.52), (1.18, 0.72), (1.31, 0.95), (1.35, 1.03)], Wcb=0.78, Wcr=0.60, plan=(0.20, 0.80, 0.20, 0.80)),
        dlo=dict(a=0.08, c=0.24, top=0.04, pillars=[(2.08, 2.16), (1.04, 1.08)]), mirror=(3.24, 0.98),
        head=head(0.40, 0.82, 0.665, 0.705, 0.705, 0.75), tail=tail(0.30, 0.84, 0.88, 0.93, 0.875, 0.955),
        grille=dict(pts=[(-0.30, 0.64), (0.30, 0.64), (0.34, 0.67), (-0.34, 0.67)], style='plain', lower=[(-0.62, 0.27), (0.62, 0.27), (0.52, 0.56), (-0.52, 0.56)]),
        intake=None, plate_f=0.43, plate_r=0.72, diffuser=(0.27, 0.35, 0.76)),
    'van': dict(
        L=4.904, W=0.952, H=1.99, wb=3.0, fo=0.95, r=0.345, tw=0.215, track=1.63,
        top=[(0, 1.10), (0.5, 1.11), (3.6, 1.105), (3.95, 1.095), (4.3, 1.06), (4.65, 1.02), (4.904, 0.99)],
        bot=[(0, 0.42), (0.15, 0.35), (0.50, 0.31), (0.80, 0.30), (4.2, 0.30), (4.75, 0.29), (4.904, 0.31)],
        setF=[(0.29, 0.07), (0.38, 0.01), (0.55, 0.0), (0.85, 0.005), (0.93, 0.025), (0.98, 0.06), (1.02, 0.12), (1.08, 0.25)],
        setR=[(0.40, 0.08), (0.50, 0.02), (0.70, 0.0), (1.05, 0.0), (1.10, 0.02), (1.16, 0.06)],
        plan=(0.40, 0.66, 0.20, 0.82), cab=dict(ws=[(1.09, 3.95), (1.50, 3.55), (1.86, 3.20), (1.93, 3.08)], roof=[(3.10, 1.955), (2.7, 1.975), (0.4, 1.975), (0.08, 1.96)],
        rg=[(1.10, 0.03), (1.50, 0.045), (1.85, 0.065), (1.95, 0.09)], Wcb=0.935, Wcr=0.86, plan=(0.24, 0.82, 0.10, 0.90)),
        dlo=dict(a=0.10, c=0.20, top=0.08, pillars=[], zmin=2.95), mirror=(3.88, 1.13), van=True,
        head=head(0.42, 0.85, 0.86, 0.90, 0.86, 0.975), tail=tail(0.76, 0.88, 0.60, 1.05, 0.60, 1.05, c=0.015),
        grille=dict(pts=[(-0.42, 0.865), (0.42, 0.865), (0.42, 0.975), (-0.42, 0.975)], style='bars'),
        intake=[(-0.62, 0.36), (0.62, 0.36), (0.60, 0.50), (-0.60, 0.50)], plate_f=0.43, plate_r=0.55, diffuser=None, bumper=(0.30, 0.56)),
}
ORDER = ['liftback', 'estate', 'small', 'hatch', 'suv', 'saloon', 'van']


# ------------------------------------------------------------------ helpers
def curve(pts, sigma=0.05, step=0.005):
    """Smooth function y(x) through a polyline (Gaussian blur of the linear interpolation, flat beyond the ends)."""
    px = np.array([p[0] for p in pts], float); py = np.array([p[1] for p in pts], float); o = np.argsort(px); px, py = px[o], py[o]
    xs = np.arange(px[0] - 4 * sigma - 1, px[-1] + 4 * sigma + 1, step); ys = np.interp(xs, px, py)
    if sigma > 0:
        k = np.arange(-int(3 * sigma / step), int(3 * sigma / step) + 1) * step; k = np.exp(-0.5 * (k / sigma) ** 2); k /= k.sum()
        pad = len(k) // 2; ys = np.convolve(np.pad(ys, pad, mode='edge'), k, mode='valid')
    return lambda x: float(np.interp(x, xs, ys))

def corner(e, R, k):
    """Plan rounding: width factor at distance e from the end, radius R, factor k at the very end."""
    if R <= 0 or e >= R: return 1.0
    return k + (1 - k) * math.sqrt(max(0.0, 1 - (1 - e / R) ** 2))

def end_stations(L, ends, step):
    """Fractions s in [0, 1]: dense near both ends (`ends` distances in metres), about `step` apart in between."""
    d = sorted(set([e for e in ends if e < L / 2] + [L - e for e in ends if e < L / 2]))
    inner0, inner1 = max(e for e in ends if e < L / 2), L - max(e for e in ends if e < L / 2)
    n = max(1, int(round((inner1 - inner0) / step)))
    d = sorted(set(d + [inner0 + (inner1 - inner0) * i / n for i in range(n + 1)]))
    return [x / L for x in d]


class Mesh:
    """Game-frame mesh builder (x across, y up, z forward), a class per face."""
    def __init__(self): self.v = []; self.f = []; self.c = []
    def V(self, p): self.v.append((float(p[0]), float(p[1]), float(p[2]))); return len(self.v) - 1
    def face(self, idx, cls):
        idx = [i for j, i in enumerate(idx) if i not in idx[:j]]
        if len(idx) >= 3: self.f.append(list(idx)); self.c.append(NAMES.index(cls))
    def poly(self, pts, cls): self.face([self.V(p) for p in pts], cls)
    def box(self, x0, x1, y0, y1, z0, z1, cls, back=None):
        p = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]; i = [self.V(q) for q in p]
        for q in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (1, 5, 7, 3)): self.face([i[k] for k in q], cls)
        self.face([i[k] for k in (0, 2, 6, 4)], back or cls)                          # the z0 face (rear-facing for a mirror)
    def merge(self, o):
        n = len(self.v); self.v += o.v; self.f += [[i + n for i in f] for f in o.f]; self.c += o.c
    def bvh(self): return BVHTree.FromPolygons([Vector(p) for p in self.v], self.f, all_triangles=False)
    def object(self, name, recalc=True):
        me = bpy.data.meshes.new(name)
        me.from_pydata([(x, -z, y) for x, y, z in self.v], [], self.f)
        a = me.attributes.new('cls', 'INT', 'FACE'); a.data.foreach_set('value', self.c)
        me.validate(); me.update()
        o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
        if recalc: bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
        return o


def ring_faces(m, idx, cls_of, cap0=None, cap1=None, h=None):
    """Quads between consecutive rings (closed, n points each); optional strip caps between the mirrored rows (ring[k] and ring[n-k])."""
    n = len(idx[0])
    for i in range(len(idx) - 1):
        a, b = idx[i], idx[i + 1]
        for k in range(n): m.face([a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]], cls_of(i, k))
    for ring, cls, rev in ((idx[0], cap0, True), (idx[-1], cap1, False)):
        if not cls: continue
        for k in range(h):
            q = [ring[k], ring[k + 1], ring[(n - k - 1) % n], ring[(n - k) % n]]
            m.face(q[::-1] if rev else q, cls(k) if callable(cls) else cls)


# ------------------------------------------------------------------ body shells
LOWER_ROWS = {0: [(0, 0, 0), (0.84, 0, 0), (0.965, 0.08, 0), (0.995, 0.45, 0), (1.0, 0.82, 0), (0.945, 0.975, 0), (0.78, 1.0, 0.45), (0.38, 1.0, 0.9), (0, 1.0, 1.0)],
              1: [(0, 0, 0), (0.86, 0, 0), (1.0, 0.40, 0), (0.93, 1.0, 0.5), (0, 1.0, 1.0)]}

class Body:
    def __init__(self, key):
        S = self.S = SPECS[key]; self.key = key; self.L = S['L']; self.W = S['W']
        self.top = curve(S['top'], 0.06); self.bot = curve(S['bot'], 0.05)
        self.setF = curve([(y, d) for y, d in S['setF']], 0.02); self.setR = curve([(y, d) for y, d in S['setR']], 0.02)
        C = S['cab']; self.C = C
        self.roof = curve(C['roof'], 0.10)
        self.ws = curve(C['ws'], 0.03); self.rg = curve(C['rg'], 0.03)          # z of the windscreen / rear glass at height y
        self.ws_y = (C['ws'][0][0], C['ws'][-1][0]); self.rg_y = (C['rg'][0][0], C['rg'][-1][0])
        self.zfa = S['L'] - S['fo']; self.zra = self.zfa - S['wb']

    # lower body: vertex at station s, row (xf, t, crown share)
    def lower_pt(self, s, xf, t, cf, crown=0.03):
        y = self.bot(self.L * s) + t * (self.top(self.L * s) - self.bot(self.L * s))
        for _ in range(8):
            zf = self.L - self.setF(y); zr = self.setR(y); z = zr + s * (zf - zr)
            yn = self.bot(z) + t * (self.top(z) - self.bot(z)) + cf * crown; y = 0.5 * (y + yn)
        zf = self.L - self.setF(y); zr = self.setR(y); z = zr + s * (zf - zr); span = zf - zr
        Rf, kf, Rr, kr = self.S['plan']
        p = corner((1 - s) * span, Rf, kf) * corner(s * span, Rr, kr)
        return (self.W * xf * p, y, z)

    def lower(self, lod):
        rows = LOWER_ROWS[lod]; h = len(rows) - 1
        ss = end_stations(self.L, [0, 0.02, 0.07, 0.15, 0.27, 0.42] if lod == 0 else [0, 0.10, 0.45], 0.50 if lod == 0 else 1.6)
        m = Mesh(); idx = []
        for s in ss:
            half = [self.lower_pt(s, *r) for r in rows]
            ring = half + [(-x, y, z) for x, y, z in half[-2:0:-1]]
            idx.append([m.V(p) for p in ring])
        n = 2 * h
        clad = self.S.get('cladding')
        def cls_of(i, k):
            if k == 0 or k == n - 1: return 'under'
            if clad and lod == 1 and (k == 1 or k == n - 2): return 'plastic'
            return 'paint'
        ring_faces(m, idx, cls_of, cap0=lambda k: 'under' if k == 0 else 'paint', cap1=lambda k: 'under' if k == 0 else 'paint', h=h)
        return m

    # cabin (glasshouse): rows from the embedded bottom up to the roof centre
    def cab_rows(self, lod):
        C = self.C
        if lod == 0:
            return [('c', 0.0, -0.12), ('b', 0.97, -0.12), ('b', 1.0, 0.0), ('r', 1.0, -0.055), ('r', 0.93, -0.008), ('r', 0.52, 0.02), ('r', 0.0, 0.028)]
        return [('c', 0.0, -0.10), ('b', 0.97, -0.10), ('b', 1.0, 0.0), ('r', 1.0, -0.055), ('r', 0.70, 0.015), ('r', 0.0, 0.028)]

    def cab_pt(self, s, kind, xf, dy):
        C = self.C
        zfa, zra = self.ws(self.ws_y[0]), self.rg(self.rg_y[0])
        z = zra + s * (zfa - zra)
        for _ in range(10):
            y = (self.top(z) + dy) if kind in 'cb' else (self.roof(z) + dy)
            zf, zr = self.ws(y), self.rg(y); zn = zr + s * (zf - zr); z = 0.5 * (z + zn)
        y = (self.top(z) + dy) if kind in 'cb' else (self.roof(z) + dy)
        zf, zr = self.ws(y), self.rg(y); span = zf - zr
        Rf, kf, Rr, kr = C['plan']
        p = corner((1 - s) * span, Rf, kf) * corner(s * span, Rr, kr)
        w = C['Wcb'] if kind in 'cb' else C['Wcr']
        return (w * xf * p, y, z)

    def cabin(self, lod):
        rows = self.cab_rows(lod); h = len(rows) - 1
        span = self.ws(self.ws_y[0]) - self.rg(self.rg_y[0])
        ss = end_stations(span, [0, 0.03, 0.10, 0.20] if lod == 0 else [0, 0.15], 0.42 if lod == 0 else 2.0)
        m = Mesh(); idx = []
        for s in ss:
            half = [self.cab_pt(s, *r) for r in rows]
            ring = half + [(-x, y, z) for x, y, z in half[-2:0:-1]]
            idx.append([m.V(p) for p in ring])
        n = 2 * h
        dz0, dz1 = self.dlo_z()
        def cls_of(i, k):
            if lod == 0: return 'paint'
            if k in (2, n - 3):                                                  # the side window band (rows 'b' 1.0 .. 'r' 1.0)
                zc = (m.v[idx[i][k]][2] + m.v[idx[i + 1][k]][2]) / 2
                return 'glass' if dz0 - 0.05 < zc < dz1 + 0.05 else 'paint'
            return 'paint'
        cap = (lambda k: 'glass' if k == 2 else 'paint') if lod == 1 else 'paint'
        ring_faces(m, idx, cls_of, cap0=cap, cap1=cap, h=h)
        return m

    def dlo_z(self):
        """z range of the side glass at mid height (for LOD1)."""
        y = (self.top(self.zfa - 1.0) + self.roof(self.zfa - 1.0)) / 2
        z1 = self.ws(y) - self.S['dlo']['a'] / 0.6; z0 = max(self.rg(y) + self.S['dlo']['c'], self.S['dlo'].get('zmin', -9))
        return z0, z1


# ------------------------------------------------------------------ projected slabs: windows, lamps, grilles cut in; plates, frames, cladding added
def point_in_poly(p, poly):
    x, y = p; inside = False
    for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1]):
        if (y0 > y) != (y1 > y) and x < x0 + (y - y0) * (x1 - x0) / (y1 - y0): inside = not inside
    return inside

def seg_dist(p, a, b):
    p, a, b = np.array(p), np.array(a), np.array(b); d = b - a; t = np.clip(np.dot(p - a, d) / max(np.dot(d, d), 1e-12), 0, 1)
    return float(np.linalg.norm(p - a - t * d))

class Frame:
    """Projection: a point (a, b) of an outline is o + u a + v b; rays run along d from 3 m outside."""
    def __init__(self, o, u, v, d): self.o, self.u, self.v, self.d = Vector(o), Vector(u).normalized(), Vector(v).normalized(), Vector(d).normalized()
    def mirrored(self):
        f = lambda w: Vector((-w.x, w.y, w.z)); return Frame(f(self.o), f(self.u), f(self.v), f(self.d))
def front_frame(L): return Frame((0, 0, L), (1, 0, 0), (0, 1, 0), (0, 0, -1))   # (a, b) = (x, y), rays toward -z from ahead of the car
REAR = Frame((0, 0, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1))
SIDE = Frame((0, 0, 0), (0, 0, 1), (0, 1, 0), (-1, 0, 0))                          # from the +x side: (a, b) = (z, y)

def slab(dst, bvh, frame, outline, mode, depth, cls, wall, region=None, cuts=(), grid=0.10):
    """Project `outline` (2D, in the frame) onto the surface in `bvh` and build a closed slab in `dst`.
    mode 'cut': floor `depth` below the surface (class from region(a, b) or cls), walls `wall`, lid 25 cm outside (for a DIFFERENCE).
    mode 'add': top `depth` above the surface (cls), walls `wall`, bottom 4 cm inside (for a UNION)."""
    pts = [Vector(p) for p in outline]; n = len(pts)
    verts = list(pts); edges = []
    if grid:
        xs = [p.x for p in pts]; ys = [p.y for p in pts]
        for a in np.arange(min(xs) + grid / 2, max(xs), grid):
            for b in np.arange(min(ys) + grid / 2, max(ys), grid):
                if point_in_poly((a, b), [(p.x, p.y) for p in pts]) and min(seg_dist((a, b), pts[i], pts[(i + 1) % n]) for i in range(n)) > grid * 0.35:
                    verts.append(Vector((a, b)))
    for p0, p1 in cuts:
        edges.append((len(verts), len(verts) + 1)); verts += [Vector(p0), Vector(p1)]
    vco, _, tris, *_ = delaunay_2d_cdt(verts, edges, [list(range(n))], 1, 1e-7)
    top, bot = [], []; used = {i for t in tris for i in t}
    for vi, c in enumerate(vco):
        if vi not in used: top.append(Vector()); bot.append(Vector()); continue
        cen = sum(pts, Vector((0, 0))) / n
        for k in range(7):                                                           # an outline point just off the silhouette moves inward a little
            q = c + (cen - c) * (0.04 * k); P = frame.o + frame.u * q.x + frame.v * q.y
            loc, nrm, _, _ = bvh.ray_cast(P - frame.d * 3.0, frame.d, 8.0)
            if loc is not None: break
        if loc is None: raise RuntimeError(f'slab ray missed at {tuple(c)} ({cls})')
        if k: log('slab point moved in', cls, tuple(round(x, 3) for x in c), k)
        if nrm.dot(frame.d) > 0: nrm = -nrm
        if mode == 'cut': top.append(loc - nrm * depth); bot.append(loc - frame.d * 0.25)
        else: top.append(loc + nrm * depth); bot.append(loc - nrm * 0.04)
    it = {i: dst.V(top[i]) for i in used}; ib = {i: dst.V(bot[i]) for i in used}
    count = {}
    for t in tris:
        c = sum((vco[i] for i in t), Vector((0, 0))) / 3
        dst.face([it[i] for i in t], region(c.x, c.y) if region else cls)
        dst.face([ib[i] for i in t[::-1]], wall)
        for k in range(3):
            e = (t[k], t[(k + 1) % 3]); count[tuple(sorted(e))] = count.get(tuple(sorted(e)), 0) + 1
    for t in tris:
        for k in range(3):
            a, b = t[k], t[(k + 1) % 3]
            if count[tuple(sorted((a, b)))] == 1: dst.face([it[b], it[a], ib[a], ib[b]], wall)
    return dst

def strip(a0, a1, b0, b1, n, taper=0.0):
    """Long thin outline with n points along each long edge (so a slab follows a curved bumper without interior points)."""
    lo = [(a0 + (a1 - a0) * i / (n - 1), b0) for i in range(n)]
    hi = [(a1 - taper - (a1 - a0 - 2 * taper) * i / (n - 1), b1) for i in range(n)]
    return lo + hi


def both(fn, frame, *a, **k):
    fn(frame, *a, **k); fn(frame.mirrored(), *a, **k)


def clip(poly, keep):
    """Sutherland-Hodgman: keep the part of `poly` where keep(p) >= 0 (keep is linear along edges)."""
    out = []
    for p, q in zip(poly, poly[1:] + poly[:1]):
        fp, fq = keep(p), keep(q)
        if fp >= 0: out.append(p)
        if (fp >= 0) != (fq >= 0):
            t = fp / (fp - fq); out.append((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t))
    return out


def details(body, lower, cabin, cut, add, late):
    """Windows, lamps, grille, plates, cladding: slabs projected on the lower body and the cabin shells."""
    S = body.S; C = body.C; bc = cabin.bvh(); FRONT = front_frame(body.L)
    both_m = Mesh(); both_m.merge(lower); both_m.merge(cabin); bl = both_m.bvh()            # lamps and plates may climb onto the cabin (tailgate)
    # side glass: the band between the belt and the roof, clipped by the A pillar (windscreen line) and the C / D pillar (rear glass line)
    D = S['dlo']; zs = np.linspace(body.rg(body.rg_y[0]) - 0.1, body.ws(body.ws_y[0]) + 0.1, 11)
    band = [(z, body.top(z) + 0.022) for z in zs] + [(z, body.roof(z) - D['top']) for z in zs[::-1]]
    def line_keep(f, sign, off):                                                  # z <= f(y) - off (front) or z >= f(y) + off (rear)
        return lambda p: sign * (f(p[1]) - p[0]) - off
    dl = clip(band, line_keep(body.ws, 1, D['a'] / 0.75))
    dl = clip(dl, line_keep(body.rg, -1, D['c']))
    if 'zmin' in D: dl = clip(dl, lambda p: p[0] - D['zmin'])
    dl = [p for i, p in enumerate(dl) if i == 0 or (abs(p[0] - dl[i - 1][0]) + abs(p[1] - dl[i - 1][1])) > 0.012]
    pil = D['pillars']
    def side_region(a, b):
        return 'trim' if any(z0 < a < z1 for z0, z1 in pil) else 'glass'
    cuts = [((z, 0.5), (z, 2.5)) for z0, z1 in pil for z in (z0, z1)]
    both(lambda f: slab(cut, bc, f, dl, 'cut', 0.018, 'glass', 'trim', side_region, cuts, grid=0.26), SIDE)
    # windscreen and rear glass: frames along the glass lines
    for f_, (y0, y1), sgn, inset_b, inset_t in ((body.ws, body.ws_y, 1, 0.035, 0.05), (body.rg, body.rg_y, -1, 0.05, 0.06)):
        pa = Vector((0, y0, f_(y0))); pb = Vector((0, y1, f_(y1))); v = (pb - pa).normalized()
        nrm = Vector((0, -v.z, v.y))                                                # perpendicular to the glass line, turned to point up and out
        if nrm.y < 0: nrm = -nrm
        fr = Frame(pa, (1, 0, 0), v, -nrm); Lg = (pb - pa).length
        wb, wr = C['Wcb'], C['Wcr']
        tb, tt = inset_b, Lg - inset_t
        def hw(t, cap=0.86):
            yy = y0 + (y1 - y0) * t / Lg; k = (yy - y0) / max(y1 - y0, 1e-6); return (wb + (wr - wb) * k) * cap - 0.04
        pts = [(-hw(tb), tb), (hw(tb), tb), (hw(tt), tt), (-hw(tt), tt)]
        pts = [pts[0], pts[1], (hw((tb + tt) / 2) + 0.005, (tb + tt) / 2), pts[2], pts[3], (-hw((tb + tt) / 2) - 0.005, (tb + tt) / 2)]
        slab(cut, bc, fr, pts, 'cut', 0.012, 'glass', 'trim', grid=0.32)
    # lamps
    H = S['head']; drl = H['drl']
    both(lambda f: slab(cut, bl, f, H['pts'], 'cut', 0.014, 'lamp_head', 'trim', (lambda a, b: 'lamp_drl' if drl(a, b) else 'lamp_head'), grid=0.06), FRONT)
    T = S['tail']
    both(lambda f: slab(cut, bl, f, T['pts'], 'cut', 0.012, 'lamp_tail', 'trim', grid=0.06), REAR)
    # grille: a chrome frame (added) with the dark grille cut into it, or a plain dark opening
    G = S['grille']; gp = G['pts']
    if G['style'] in ('slats', 'bars', 'mesh'):
        slab(add, bl, FRONT, gp, 'add', 0.010, 'chrome', 'chrome', grid=0.08)
        cx = sum(p[0] for p in gp) / len(gp); cy = sum(p[1] for p in gp) / len(gp)
        inner = [(cx + (x - cx) * (1 - 0.05 / max(abs(x - cx), 0.05)), cy + (y - cy) * (1 - 0.022 / max(abs(y - cy), 0.022))) for x, y in gp]
        reg = None; cuts = ()
        if G['style'] == 'bars':
            ys = [0.895, 0.925, 0.952]; cuts = [((-1, y), (1, y)) for y in ys] + [((-1, y + 0.012), (1, y + 0.012)) for y in ys]
            reg = lambda a, b: 'chrome' if any(y < b < y + 0.012 for y in ys) else 'grille'
        slab(cut, bl, FRONT, inner, 'cut', 0.035, 'grille', 'grille', reg, cuts, grid=0.08)
    else:
        slab(cut, bl, FRONT, gp, 'cut', 0.03, 'grille', 'grille', grid=0.08)
        if G.get('lower'): slab(cut, bl, FRONT, G['lower'], 'cut', 0.035, 'grille', 'plastic', grid=0.10)
    if S.get('intake'): slab(cut, bl, FRONT, S['intake'], 'cut', 0.03, 'grille', 'plastic', grid=0.10)
    # plates: blank EU plates (520 x 110 mm) with the blue band, 6 mm proud
    for fr, y, sx in ((FRONT, S['plate_f'], 1), (REAR, S['plate_r'], -1)):
        pp = [(-0.26, y - 0.055), (0.26, y - 0.055), (0.26, y + 0.055), (-0.26, y + 0.055)]
                                                    # the band is on the left of the plate as seen from outside
        band_x = -0.215 * sx
        slab(late, bl, fr, pp, 'add', 0.006, 'plate', 'plate', (lambda a, b, bx=band_x, s=sx: 'euband' if (a - bx) * s < 0 else 'plate'), [((band_x, -1), (band_x, 3))], grid=0)
    # black lower bumper / diffuser at the rear
    if S.get('diffuser'):
        y0, y1, hw = S['diffuser']; slab(add, bl, REAR, strip(-hw, hw, y0, y1, 7, 0.03), 'add', 0.008, 'plastic', 'plastic', grid=0)
    if S.get('bumper'):                                                           # the van: black lower bumpers front and rear
        y0, y1 = S['bumper']
        for fr in (FRONT, REAR):
            slab(add, bl, fr, strip(-body.W * 0.80, body.W * 0.80, y0 + 0.02, y1, 7), 'add', 0.012, 'plastic', 'plastic', grid=0)
    if S.get('cladding'):                                                         # SUV: black arches and sills
        r = S['r']; ra, rb = r + 0.07, r + 0.15
        for zc in (body.zfa, body.zra):
            arc = [(zc + rb * math.cos(a), r + rb * math.sin(a)) for a in np.linspace(math.radians(-6), math.radians(186), 7)]
            arc += [(zc + ra * math.cos(a), r + ra * math.sin(a)) for a in np.linspace(math.radians(186), math.radians(-6), 5)]
            both(lambda f: slab(add, bl, f, arc, 'add', 0.012, 'plastic', 'plastic', grid=0), SIDE)
        z0, z1 = body.zra + r + 0.10, body.zfa - r - 0.10
        both(lambda f: slab(add, bl, f, strip(z0, z1, 0.26, 0.40, 4), 'add', 0.012, 'plastic', 'plastic', grid=0), SIDE)
        for fr, hw, y0, y1 in ((FRONT, 0.70, 0.34, 0.49), (REAR, 0.78, 0.43, 0.58)):
            slab(add, bl, fr, strip(-hw, hw, y0, y1, 7), 'add', 0.010, 'plastic', 'plastic', grid=0)


def mirrors(m, body):
    """Door mirrors: a black foot on the door at the A pillar and a body-coloured cap (rounded front, flat glass facing back)."""
    z, y = body.S['mirror']; xb = body.C['Wcb'] - 0.03; big = 1.08 if body.S.get('van') else 1.0
    sec = [(-0.5, 0.5), (0.2, 0.5), (0.5, 0.2), (0.5, -0.25), (0.15, -0.5), (-0.5, -0.5)]          # (z, y) of the cap section; the last edge is the glass
    for s in (1, -1):
        x0, x1 = sorted((s * xb, s * (xb + 0.09))); m.box(x0, x1, y - 0.015, y + 0.035, z - 0.07, z + 0.03, 'trim')
        rings = []
        for dx, hh, dd, dz in ((0.05, 0.085, 0.075, 0.0), (0.11, 0.13, 0.10, -0.01), (0.20, 0.13, 0.10, -0.02), (0.235, 0.09, 0.07, -0.025)):
            hh *= big; dd *= big
            rings.append([(s * (xb + dx * big), y + 0.07 * big + b * hh, z + dz + a * dd) for a, b in sec])
        idx = [[m.V(p) for p in r] for r in rings]
        for i in range(len(idx) - 1):
            for k in range(6):
                a_, b_ = idx[i], idx[i + 1]; m.face([a_[k], a_[(k + 1) % 6], b_[(k + 1) % 6], b_[k]], 'mirror' if k == 5 else 'paint')
        m.face(idx[0][::-1], 'paint'); m.face(idx[-1], 'paint')


def rails(m, body):
    z0, z1 = body.S['rails']; x = body.C['Wcr'] - 0.11
    for s in (1, -1):
        zs = np.linspace(z0, z1, 5); rings = []
        for i, z in enumerate(zs):
            y = body.roof(z) + (0.045 if 0 < i < len(zs) - 1 else -0.01)
            rings.append([(s * x - 0.016, y - 0.017, z), (s * x + 0.016, y - 0.017, z), (s * x + 0.016, y + 0.017, z), (s * x - 0.016, y + 0.017, z)])
        idx = [[m.V(p) for p in r] for r in rings]
        ring_faces(m, idx, lambda i, k: 'rail', cap0='rail', cap1='rail', h=2)


def wheel_wells(cut, body):
    S = body.S; r = S['r'] + (0.075 if S.get('cladding') else 0.055)
    for zc in (body.zfa, body.zra):
        for s in (1, -1):
            x0, x1 = (S['track'] / 2 - S['tw'] / 2 - 0.10, body.W + 0.4)
            if s < 0: x0, x1 = -x1, -x0
            nseg = 16
            ra = [(x0, S['r'] + r * math.sin(2 * PI * k / nseg), zc + r * math.cos(2 * PI * k / nseg)) for k in range(nseg)]
            rb = [(x1, y, z) for _, y, z in ra]
            idx = [[cut.V(p) for p in ra], [cut.V(p) for p in rb]]
            for k in range(nseg): cut.face([idx[0][k], idx[0][(k + 1) % nseg], idx[1][(k + 1) % nseg], idx[1][k]], 'well')
            cut.face(idx[0][::-1], 'well'); cut.face(idx[1], 'well')


# ------------------------------------------------------------------ wheels (outer face toward +x before placing)
def wheel(m, S, lod, xc, zc, side):
    r, hw = S['r'], S['tw'] / 2
    def P(x, rr, a): return (xc + side * x, r + rr * math.sin(a), zc + rr * math.cos(a))
    if lod == 1:
        n = 6; a0 = PI / 2
        ang = [a0 + 2 * PI * k / n for k in range(n)]
        out = [m.V(P(hw, r, a)) for a in ang]; rim = [m.V(P(hw + 0.005, r * 0.62, a)) for a in ang]
        m.face(rim, 'rim')
        for k in range(n):
            j = (k + 1) % n
            m.face([out[k], out[j], rim[j], rim[k]], 'tyre')

        return
    n = 14; ang = [2 * PI * (k + 0.5) / n for k in range(n)]                    # a vertex at the bottom: the tyre stands on y = 0
    prof = [(-hw + 0.01, r * 0.82), (-hw + 0.04, r), (hw - 0.04, r), (hw - 0.005, r * 0.68)]
    rings = [[m.V(P(x, rr, a)) for a in ang] for x, rr in prof]
    for i in range(len(prof) - 1):
        for k in range(n):
            j = (k + 1) % n; m.face([rings[i][k], rings[i][j], rings[i + 1][j], rings[i + 1][k]], 'tyre')
    # rim face: a dished disc with five spokes inside the tyre's outer ring, windows dark
    xr = hw - 0.005; R = r * 0.68
    outline = [Vector((R * math.cos(a), R * math.sin(a))) for a in ang]
    verts = list(outline); edges = []; faces = [list(range(n))]
    wins = []
    for s in range(5):
        a0 = 2 * PI * s / 5 + PI / 2; a1 = a0 + 2 * PI / 5; sp = 0.17
        arc = [(R * 0.84 * math.cos(a), R * 0.84 * math.sin(a)) for a in np.linspace(a0 + sp, a1 - sp, 3)]
        arc += [(R * 0.36 * math.cos(a), R * 0.36 * math.sin(a)) for a in np.linspace(a1 - sp * 1.6, a0 + sp * 1.6, 2)]
        i0 = len(verts); verts += [Vector(p) for p in arc]; edges += [(i0 + i, i0 + (i + 1) % len(arc)) for i in range(len(arc))]; wins.append(arc)
    vco, _, tris, *_ = delaunay_2d_cdt(verts, edges, faces, 1, 1e-7)
    def dish(c): return xr - 0.04 * (1 - min(1.0, c.length / R) ** 2)
    assert all((vco[i] - outline[i]).length < 1e-5 for i in range(n))
    ids = [rings[-1][i] if i < n else m.V((xc + side * dish(c), r + c.y, zc + c.x)) for i, c in enumerate(vco)]
    for t in tris:
        c = sum((vco[i] for i in t), Vector((0, 0))) / 3
        dark = any(point_in_poly((c.x, c.y), w) for w in wins)
        tri = [ids[i] for i in t]
        m.face(tri if side > 0 else tri[::-1], 'rimdark' if dark else 'rim')


# ------------------------------------------------------------------ build one body at one LOD -> Mesh parts (rest+paint in one object with 'cls')
def build(key, lod):
    body = Body(key); S = body.S
    lower = body.lower(lod); cabin = body.cabin(lod)
    if lod == 0:
        cut, add, late = Mesh(), Mesh(), Mesh()
        details(body, lower, cabin, cut, add, late)
        wheel_wells(cut, body)
        acc = Mesh(); acc.merge(lower); acc.merge(cabin); acc.merge(add); mirrors(acc, body)
        if S.get('rails'): rails(acc, body)
        o = acc.object(f'{key}_{lod}')
        union_self(o)
        co = cut.object(f'{key}_cut'); boolean(o, co, 'DIFFERENCE', True); evaluated_copy(o); bpy.data.objects.remove(co)
        lo = late.object(f'{key}_late'); boolean(o, lo, 'UNION', True); evaluated_copy(o); bpy.data.objects.remove(lo)      # plates sit over the grilles cut above
    else:
        acc = Mesh(); acc.merge(lower); acc.merge(cabin)
        if S.get('rails'):
            z0, z1 = S['rails']; x = body.C['Wcr'] - 0.11
            for s in (1, -1): acc.box(s * x - 0.02, s * x + 0.02, body.roof(z1) - 0.01, body.roof((z0 + z1) / 2) + 0.06, z0, z1, 'rail')
        o = acc.object(f'{key}_{lod}')
    # wheels (not part of the booleans)
    wm = Mesh(); xw = S['track'] / 2 if lod == 0 else body.W - S['tw'] / 2 + 0.006     # LOD1: the wheel face just outside the uncut body side
    for zc in (body.zfa, body.zra):
        for side in (1, -1): wheel(wm, S, lod, side * xw, zc, side)
    wo = wm.object(f'{key}_{lod}_wheels', recalc=False)
    # open wheel surfaces: every face points away from its wheel centre (Blender frame: game (x, y, z) -> (x, -z, y))
    cs = [Vector((sx * xw, -zc, S['r'])) for zc in (body.zfa, body.zra) for sx in (1, -1)]
    bm = bmesh.new(); bm.from_mesh(wo.data)
    for f in bm.faces:
        c = f.calc_center_median(); wc = min(cs, key=lambda q: (q - c).length)
        if f.normal.dot(c - wc) < 0: f.normal_flip()
    bm.to_mesh(wo.data); bm.free()
    lights = lod1_lights(body, lower, cabin) if lod == 1 else None
    bpy.ops.object.select_all(action='DESELECT'); wo.select_set(True); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    if lights:
        bpy.ops.object.select_all(action='DESELECT'); lights.select_set(True); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active
    # move the origin to the middle of the length; underbody faces
    me = o.data
    for v in me.vertices: v.co.y += body.L / 2                                    # Blender y = -game z
    cls = me.attributes['cls'].data
    for p in me.polygons:
        if NAMES[cls[p.index].value] == 'paint' and p.normal.z < -0.55 and p.center.z < 0.45: cls[p.index].value = NAMES.index('under')
    o.name = f'{key}_{lod}'
    if '--stats' in argv:
        st = {}
        for p in me.polygons: st[NAMES[cls[p.index].value]] = st.get(NAMES[cls[p.index].value], 0) + len(p.vertices) - 2
        log('class tris', key, lod, dict(sorted(st.items(), key=lambda kv: -kv[1])))
    return o, body


def lod1_lights(body, lower, cabin):
    """Far lamps: one quad per lamp, raycast on the coarse body, 1 cm proud."""
    m = Mesh(); bm_ = Mesh(); bm_.merge(lower); bm_.merge(cabin); bl = bm_.bvh()
    for lamp, fr, cls in ((body.S['head'], front_frame(body.L), 'lamp_head'), (body.S['tail'], REAR, 'lamp_tail')):
        for f in (fr, fr.mirrored()):
            ids = []
            q = lamp['quad']; ca = sum(p[0] for p in q) / 4; cb = sum(p[1] for p in q) / 4
            for a, b in q:
                for k in range(8):                                                   # pull a corner toward the lamp centre until it lands on the body
                    t = k / 8; P = f.o + f.u * (a + (ca - a) * t) + f.v * (b + (cb - b) * t); loc, nrm, _, _ = bl.ray_cast(P - f.d * 3.0, f.d, 8.0)
                    if loc is not None: break
                if loc is None: raise RuntimeError('lod1 lamp ray missed')
                if nrm.dot(f.d) > 0: nrm = -nrm
                ids.append(m.V(loc + nrm * 0.012))
            m.face(ids, cls)
    return m.object('lights1')


# ------------------------------------------------------------------ materials
def flat_mat(name, cls, mode):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    for nd in list(nt.nodes): nt.nodes.remove(nd)
    out = nt.nodes.new('ShaderNodeOutputMaterial'); em = nt.nodes.new('ShaderNodeEmission'); nt.links.new(em.outputs[0], out.inputs[0])
    col, rough, metal = CLS[cls]
    em.inputs['Color'].default_value = srgb(col) if mode == 'col' else (0.0, rough, metal, 1)
    return m

def atlas_material(imgs):
    m = bpy.data.materials.new('car_atlas'); m.use_nodes = True; nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial'); bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled'); nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    tc = nt.nodes.new('ShaderNodeTexImage'); tc.image = imgs['color']; tc.name = 'COL'
    to = nt.nodes.new('ShaderNodeTexImage'); to.image = imgs['orm']; imgs['orm'].colorspace_settings.name = 'Non-Color'
    nt.links.new(tc.outputs['Color'], bsdf.inputs['Base Color'])
    sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(to.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness']); nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
    g = bpy.data.node_groups.get('glTF Material Output') or bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
    if 'Occlusion' not in [s.name for s in g.interface.items_tree]: g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    gn = nt.nodes.new('ShaderNodeGroup'); gn.node_tree = g; nt.links.new(sep.outputs['Red'], gn.inputs['Occlusion'])
    m.use_backface_culling = True                                                    # closed shells and outward wheel faces: single-sided
    return m

def lights_material():
    m = bpy.data.materials.new('car_lights'); m.use_nodes = True; nt = m.node_tree
    b = nt.nodes['Principled BSDF']; ca = nt.nodes.new('ShaderNodeVertexColor'); ca.layer_name = 'Col'
    nt.links.new(ca.outputs['Color'], b.inputs['Base Color']); b.inputs['Roughness'].default_value = 0.15
    m.use_backface_culling = True                                                    # no emissive in the GLB: three.js would not tint it by COLOR_0
    return m


# ------------------------------------------------------------------ assembly
def split(o, keep, name):
    bm = bmesh.new(); bm.from_mesh(o.data); lay = bm.faces.layers.int.get('cls')
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(NAMES[f[lay]])], context='FACES')
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); return ob

def clean(o):
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0004)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_area() < 1e-8], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(o.data); bm.free(); o.data.validate(clean_customdata=False)


def main():
    reset(); t0 = time.time(); sc = bpy.context.scene
    keys = [k for k in ORDER if not ONLY or k in ONLY.split(',')]
    parts = []                                       # (key, lod, kind, object, offset)
    bodies = {}
    for bi, key in enumerate(keys):
        for lod in (0, 1):
            o, body = build(key, lod); bodies[key] = body
            off = (bi * 6.0, 0.0, lod * 9.0)                                         # game x, y, z: apart for the AO bake
            for kind, keep in (('rest', lambda c: c != 'paint' and c not in LIGHT), ('paint', lambda c: c == 'paint'), ('lights', lambda c: c in LIGHT)):
                nm = f'car_{key}_LOD{lod}' if kind == 'rest' else f'car_{key}_{kind}_LOD{lod}'
                p = split(o, keep, nm); clean(p)
                if kind != 'lights': p.location = (off[0], -off[2], off[1])
                parts.append((key, lod, kind, p, off))
            bpy.data.objects.remove(o)
            log('built', key, 'LOD', lod, round(time.time() - t0, 1), 's')
    # atlas: pieces per (part, class) unwrapped at their own density, one pack, bake colour, AO and ORM
    bake_parts = [(i, p) for i, p in enumerate(parts) if p[2] != 'lights']
    pieces = []
    for i, (key, lod, kind, o, off) in bake_parts:
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.transform_apply(location=True)
        a = o.data.attributes.new('part', 'INT', 'FACE'); a.data.foreach_set('value', [i] * len(o.data.polygons))
        cl = o.data.attributes['cls'].data
        for ci in sorted({cl[p.index].value for p in o.data.polygons}):
            bm = bmesh.new(); bm.from_mesh(o.data); lay = bm.faces.layers.int.get('cls')
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[lay] != ci], context='FACES')
            me = bpy.data.meshes.new(f'pc{i}_{ci}'); bm.to_mesh(me); bm.free()
            ob = bpy.data.objects.new(me.name, me); sc.collection.objects.link(ob); pieces.append((ob, DENS[NAMES[ci]] * (1.0 if lod == 0 else 0.35)))
        bpy.data.objects.remove(o)
    for ob, d in pieces:
        bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
        ob.data.uv_layers.new(name='atlas')
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(55), island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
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
    bpy.context.view_layer.objects.active = pieces[0][0]; bpy.ops.object.join(); J = bpy.context.view_layer.objects.active; J.name = 'cars_all'
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(margin=0.003, rotate=True, scale=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    log('joined', len(J.data.polygons), 'faces', round(time.time() - t0, 1), 's')
    def assign(mode):
        J.data.materials.clear()
        for c in NAMES: J.data.materials.append(flat_mat(f'{mode}_{c}', c, mode))
        cl = J.data.attributes['cls'].data
        for p in J.data.polygons: p.material_index = cl[p.index].value
    for p in parts:                                                                 # the lamps wait at the origin: keep them out of the AO bake
        if p[2] == 'lights': p[3].hide_render = True
    imgs = make_images(SIZE); imgs['orm'].colorspace_settings.name = 'Non-Color'
    assign('col'); bake(J, imgs['color'], 'EMIT', samples=1)
    t = time.time(); bake(J, imgs['ao'], 'AO', samples=160); log('baked AO', round(time.time() - t, 1), 's')
    assign('orm'); bake(J, imgs['orm'], 'EMIT', samples=1)
    finish_images(imgs, ao_in_colour=0.55); save_images(imgs, WORK)
    imgs.pop('emit', None)
    atlas = atlas_material(imgs); lmat = lights_material()
    outs = []
    for i, (key, lod, kind, o, off) in enumerate(parts):
        body = bodies[key]; S = body.S
        if kind == 'lights':
            ob = o; ob.hide_render = False; me = ob.data; col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); cl = me.attributes['cls'].data
            for p in me.polygons:
                c = srgb(LIGHT_COL[NAMES[cl[p.index].value]])
                for li in p.loop_indices: col.data[li].color = c
            me.attributes.remove(me.attributes['cls']); me.materials.clear(); me.materials.append(lmat)
        else:
            bm = bmesh.new(); bm.from_mesh(J.data); lay = bm.faces.layers.int.get('part')
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[lay] != i], context='FACES')
            bmesh.ops.translate(bm, vec=(-off[0], off[2], -off[1]), verts=bm.verts)
            me = bpy.data.meshes.new(f'm{i}'); bm.to_mesh(me); bm.free()
            nm = f'car_{key}_LOD{lod}' if kind == 'rest' else f'car_{key}_{kind}_LOD{lod}'
            for an in ('cls', 'part'):
                if an in me.attributes: me.attributes.remove(me.attributes[an])
            me.materials.clear(); me.materials.append(atlas)
            ob = bpy.data.objects.new(nm, me); sc.collection.objects.link(ob)
        ob.name = f'car_{key}_LOD{lod}' if kind == 'rest' else f'car_{key}_{kind}_LOD{lod}'
        for p in ob.data.polygons: p.use_smooth = True
        ob.data.set_sharp_from_angle(angle=math.radians(40 if lod == 0 else 50))
        ob['body'] = key; ob['lod'] = lod; ob['part'] = kind
        ob['length'] = S['L']; ob['width'] = 2 * S['W']; ob['height'] = S['H']; ob['wheelbase'] = S['wb']
        ob['axles'] = [round(body.zfa - S['L'] / 2, 3), round(body.zra - S['L'] / 2, 3)]; ob['wheelR'] = S['r']; ob['track'] = S['track']
        outs.append(ob)
    bpy.data.objects.remove(J)
    report = {}
    for ob in outs:
        fixed = ob.data.validate(verbose=False, clean_customdata=False)
        report.setdefault((ob['body'], ob['lod']), {})[ob['part']] = tri_count(ob)
        if fixed: log('validate changed', ob.name)
    for (k, lod), d in report.items(): log('tris', k, 'LOD', lod, d, 'total', sum(d.values()))
    export(outs, OUT)
    if PREVIEWS: previews(outs, keys)


def export(objs, path):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    kw = dict(filepath=path, export_format='GLB', use_selection=True, export_apply=False, export_yup=True, export_extras=True,
              export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
              export_draco_position_quantization=14, export_draco_normal_quantization=8, export_draco_texcoord_quantization=12, export_draco_color_quantization=8,
              export_image_format='WEBP', export_image_webp_fallback=False, export_image_quality=86, export_vertex_color='ACTIVE',
              export_materials='EXPORT', export_cameras=False, export_lights=False)
    props = bpy.ops.export_scene.gltf.get_rna_type().properties
    bpy.ops.export_scene.gltf(**{k: v for k, v in kw.items() if k in props})
    log('exported', path, os.path.getsize(path) // 1024, 'KB')


# ------------------------------------------------------------------ previews
PAINTS = [0xb9bdc2, 0xeeeeec, 0x1d1f22, 0x1f4f9c, 0xa3171c, 0x55595f, 0x2f4a3a, 0xd9d6cf]

def tinted(base, col, name):
    m = base.copy(); m.name = name; nt = m.node_tree
    tc = nt.nodes['COL']; bs = [n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'][0]
    mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1.0
    nt.links.new(tc.outputs['Color'], mx.inputs[6]); mx.inputs[7].default_value = srgb(col); nt.links.new(mx.outputs[2], bs.inputs['Base Color'])
    return m

def previews(objs, keys):
    os.makedirs(PREVIEWS, exist_ok=True)
    lm = bpy.data.materials['car_lights']; nt = lm.node_tree; b = nt.nodes['Principled BSDF']       # lamps lit in the previews (as MeshBasicMaterial in the game)
    nt.links.new(nt.nodes['Color Attribute'].outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1.0
    for o in objs: o.hide_render = True
    O = {o.name: o for o in objs}; shown = []
    def put(key, lod, x, z, h, ci):
        M = Matrix.Translation((x, -z, 0)) @ Matrix.Rotation(h, 4, 'Z')
        for kind in ('rest', 'paint', 'lights'):
            nm = f'car_{key}_LOD{lod}' if kind == 'rest' else f'car_{key}_{kind}_LOD{lod}'
            src = O[nm]; o = bpy.data.objects.new(nm + '_v', src.data); bpy.context.scene.collection.objects.link(o); o.matrix_world = M
            if kind == 'paint':
                o.material_slots[0].link = 'OBJECT'; o.material_slots[0].material = tinted(src.data.materials[0], PAINTS[ci % len(PAINTS)], f'tint{ci}')
            shown.append(o)
    # line-up: all bodies side by side, facing +z
    for i, k in enumerate(keys): put(k, 0, (i - (len(keys) - 1) / 2) * 2.7, 0, 0, i)
    # LOD1 copies far behind (for the far view) and a street scene
    for i, k in enumerate(keys): put(k, 1, (i - (len(keys) - 1) / 2) * 2.7, -40, 0, i)
    preview_scene(shown, day=True)
    sc = bpy.context.scene; sc.render.resolution_x, sc.render.resolution_y = 1800, 700
    w = (len(keys) - 1) * 2.7 / 2
    if '--cam' in argv:                                                             # debug: one extra view, eye and target as x,y,z,tx,ty,tz,lens
        c = [float(x) for x in opt('--cam', '').split(',')]; render_view(os.path.join(PREVIEWS, 'cam.png'), c[0:3], c[3:6], c[6]); return
    render_view(os.path.join(PREVIEWS, 'cars-front34.png'), (-w - 3.0, 2.2, 9.5), (-0.5, 0.75, 0.0), 32)
    render_view(os.path.join(PREVIEWS, 'cars-rear34.png'), (w + 3.0, 2.2, -9.5), (0.5, 0.75, 0.0), 32)
    render_view(os.path.join(PREVIEWS, 'cars-front.png'), (0, 0.9, 30.0), (0, 0.8, 0), 30)
    render_view(os.path.join(PREVIEWS, 'cars-top.png'), (0, 30.0, 0.01), (0, 0, 0), 40)
    # per-car side views (orthographic) and 3/4 close-ups
    sc.render.resolution_x, sc.render.resolution_y = 900, 420
    for i, k in enumerate(keys):
        x = (i - (len(keys) - 1) / 2) * 2.7
        for o in shown: o.hide_render = not o.name.startswith(f'car_{k}_') or '_LOD1' in o.name
        render_view(os.path.join(PREVIEWS, f'side-{k}.png'), (x + 30, 1.0, 0), (x, 1.0, 0), 50, ortho=5.6)
        render_view(os.path.join(PREVIEWS, f'q-{k}.png'), (x - 4.6, 1.9, 5.2), (x, 0.8, 0.2), 35)
        render_view(os.path.join(PREVIEWS, f'r-{k}.png'), (x + 4.6, 2.0, -5.2), (x, 0.8, -0.2), 35)
    for o in shown: o.hide_render = False
    # game distance (about 60 m, looking down) and the far view at 80 m: LOD0 row (front) and LOD1 row (40 m behind) seen at the same range
    sc.render.resolution_x, sc.render.resolution_y = 1600, 900
    render_view(os.path.join(PREVIEWS, 'cars-game60.png'), (-30.0, 42.0, 30.0), (0.0, 0.0, 0.0), 50)
    render_view(os.path.join(PREVIEWS, 'cars-far80-lod0.png'), (-40.0, 45.0, 52.0), (0.0, 0.0, 0.0), 85)
    render_view(os.path.join(PREVIEWS, 'cars-far80-lod1.png'), (-40.0, 45.0, 12.0), (0.0, 0.0, -40.0), 85)


main()

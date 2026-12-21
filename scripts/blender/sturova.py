"""Four buildings of the business district round Sturova / Moldavska / Nerudova in Kosice (S0005 13), each a Draco GLB with three LODs:

    Blender -b --factory-startup -P scripts/blender/sturova.py -- <out_dir> --which bck|court|arena|bck3 [--stage geom] [--previews <dir>] [--lods]

writes <out_dir>/<which>.glb. Models stand on their OpenStreetMap footprints (data (c) OpenStreetMap contributors, ODbL), written here in the city frame of
js/landmarks (x east, z south, metres from the Kosice site 48.72100 N, 21.25755 E); each model's origin is ORIGIN[which], so the game places it at that
point with no rotation. References (Wikimedia Commons, looked at, not stored; list in the ticket's Comments):
  bck    the developer's photo ref/photo-business-centre-kosice.webp; "Business Centre Kosice.jpg", "Business Centre Kosice (1).JPG", "(2).JPG":
         two green reflective-glass office blocks whose facing sides are convex sails (a taller drum on each), a dense grid of 1.6 m bays with a
         transom at 1 m in every 3.6 m storey; the 13-storey grey granite block behind with big blue-green glass panels between stone corner piers;
         the dark-glass lens tower (11.5 x 31 m in plan) through it, rising to 50 m; a one-storey entrance pavilion with a grey portal frame, a roof
         terrace on it and a two-storey cafe block with a sedum roof and a glass ridge light against the tower.
  court  ref/photo-krajsky-sud.webp; "Krajsky sud Kosice.jpg", "Krajsky sud Kosice budova.jpg": 1960s blocks clad in beige travertine, two tall
         slabs (8 and 9 storeys) with window bands between storey ledges and brown fins, blank travertine ends, a three-storey wing with deep framed
         windows along Sturova, the glazed stair hall at the entrance, a four-storey arm along the east side, flat dark roofs.
  arena  "Steel Arena Kosice.jpg", "Kosice, Steel arena, kompletni pohled.jpg", "U.S. Steel arena - panoramio.jpg": the hall under a silver standing-seam
         roof (see build_arena), the east stand (2006) under a saw-tooth canopy of blue folded plates on blue V columns, blue lattice
         cantilevers at its ends, grey clad base with a dark glazed band.
  bck3   ref/photo-modern-corner-block.webp, "Business Centre Kosice III - vystavba.jpg" (OSM way 698024848, building:levels 12; Business Centre Kosice III,
         Sturova / Nerudova): a white render tower with ribbon windows and a curved corner at the tram junction, the dark glass office along Sturova
         joined to it by a bridge over a passage, a residential wing stepping down to the south with glass balcony rails and taupe cladding, a
         three-storey podium (glazed toward the tram stop). OSM has one outline for the whole block, so the split into these masses follows the photos.
"""
import os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import facadekit as fk
from facadekit import FB, ccw, simplify, offset, clip, arc, area
from lib import cli, log

argv = cli(); OUT = argv[0] if argv else '/tmp'
def opt(k, d): return argv[argv.index(k) + 1] if k in argv else d
WHICH = opt('--which', 'bck'); PI = math.pi
import tempfile
WORK = os.path.join(tempfile.gettempdir(), f'sturova_{WHICH}_tex'); os.makedirs(WORK, exist_ok=True)
FULL = opt('--stage', 'full') == 'full'

# OpenStreetMap footprints, city frame (ways: A 28038054, B 103231131, C 103231132, BD 1393341062, CD 1393341061, PAV 103231134, LENS 575651058,
# CORE 683422793, COURT 52011574, ARENA 50178304, BCK3 698024848)
OSM = {
    'A': [(-527.1, 377.7), (-514.8, 414.2), (-514.4, 415.5), (-517.7, 416.6), (-519.7, 417.2), (-525.9, 419.2), (-526.3, 417.8), (-528.5, 418.5), (-528.5, 419.5), (-528.7, 420.6), (-529.2, 421.4), (-530.1, 422.1), (-530.7, 422.4), (-531.2, 422.5), (-531.8, 422.6), (-532.5, 422.5), (-533.5, 422.1), (-534.3, 421.4), (-534.9, 420.5), (-537.1, 421.2), (-536.7, 422.7), (-536.8, 422.7), (-547.4, 426.1), (-559.4, 387.9)],
    'B': [(-562.0, 437.3), (-561.8, 437.2), (-545.4, 431.9), (-539.1, 429.9), (-539.3, 430.9), (-539.3, 432.1), (-539.2, 433.0), (-539.0, 434.2), (-538.7, 435.1), (-538.2, 436.0), (-537.4, 437.1), (-536.6, 437.8), (-535.4, 439.0), (-534.4, 440.4), (-533.6, 441.8), (-533.1, 442.8), (-532.7, 443.8), (-532.4, 444.9), (-532.1, 446.1), (-532.0, 447.0), (-531.9, 447.9), (-531.9, 448.9), (-531.9, 449.8), (-532.1, 450.8), (-532.3, 451.9), (-532.8, 453.7), (-533.3, 455.2), (-534.6, 457.9), (-535.1, 458.9), (-536.9, 462.0), (-550.6, 466.3), (-552.6, 467.0)],
    'C': [(-520.0, 423.9), (-515.8, 422.5), (-503.2, 418.5), (-501.5, 418.0), (-498.8, 430.2), (-496.6, 440.7), (-494.7, 449.4), (-497.2, 450.0), (-499.3, 450.3), (-501.4, 450.3), (-502.9, 450.2), (-504.4, 449.9), (-505.7, 449.6), (-506.7, 449.3), (-507.9, 448.9), (-509.1, 448.3), (-511.3, 447.0), (-512.4, 446.1), (-513.5, 445.1), (-514.7, 443.8), (-515.6, 442.3), (-516.3, 441.0), (-516.9, 439.5), (-517.4, 438.0), (-517.6, 436.7), (-517.7, 435.6), (-517.7, 433.8), (-517.6, 432.2), (-517.1, 430.7), (-517.2, 429.1), (-517.4, 427.7), (-517.9, 426.5), (-518.8, 425.1)],
    'BD': [(-537.4, 437.1), (-539.0, 436.2), (-540.8, 435.6), (-542.3, 435.3), (-544.3, 435.3), (-545.8, 435.5), (-547.2, 435.9), (-548.9, 436.6), (-550.1, 437.4), (-551.3, 438.4), (-552.3, 439.6), (-553.0, 440.6), (-553.8, 442.1), (-554.2, 443.3), (-554.5, 444.7), (-554.6, 446.5), (-554.5, 447.6), (-554.2, 448.9), (-553.9, 450.2), (-553.2, 451.9), (-552.7, 453.0), (-552.0, 454.1), (-550.8, 455.5), (-549.6, 456.8), (-548.7, 457.6), (-547.1, 458.6), (-545.8, 459.3), (-544.6, 459.8), (-542.3, 460.6), (-541.1, 461.0), (-538.8, 461.6), (-536.9, 462.0), (-535.1, 458.9), (-534.6, 457.9), (-533.3, 455.2), (-532.8, 453.7), (-532.3, 451.9), (-532.1, 450.8), (-531.9, 449.8), (-531.9, 448.9), (-531.9, 447.9), (-532.0, 447.0), (-532.1, 446.1), (-532.4, 444.9), (-532.7, 443.8), (-533.1, 442.8), (-533.6, 441.8), (-534.4, 440.4), (-535.4, 439.0), (-536.6, 437.8)],
    'CD': [(-494.7, 449.4), (-496.6, 440.7), (-497.0, 439.3), (-497.6, 437.9), (-498.3, 436.4), (-499.2, 435.0), (-500.9, 432.9), (-503.1, 430.8), (-504.3, 429.8), (-505.6, 429.0), (-507.0, 428.2), (-508.2, 427.6), (-509.7, 427.1), (-510.8, 426.8), (-512.7, 426.9), (-513.9, 427.2), (-515.0, 427.8), (-516.1, 428.8), (-516.6, 429.6), (-517.1, 430.7), (-517.6, 432.2), (-517.7, 433.8), (-517.7, 435.6), (-517.6, 436.7), (-517.4, 438.0), (-516.9, 439.5), (-516.3, 441.0), (-515.6, 442.3), (-514.7, 443.8), (-513.5, 445.1), (-512.4, 446.1), (-511.3, 447.0), (-509.1, 448.3), (-507.9, 448.9), (-506.7, 449.3), (-505.7, 449.6), (-504.4, 449.9), (-502.9, 450.2), (-501.4, 450.3), (-499.3, 450.3), (-497.2, 450.0)],
    'PAV': [(-517.7, 416.6), (-516.7, 419.9), (-515.8, 422.5), (-520.0, 423.9), (-518.8, 425.1), (-517.9, 426.5), (-517.4, 427.7), (-517.2, 429.1), (-517.1, 430.7), (-517.6, 432.2), (-517.7, 433.8), (-517.7, 435.6), (-517.6, 436.7), (-517.4, 438.0), (-516.9, 439.5), (-516.3, 441.0), (-515.6, 442.3), (-514.7, 443.8), (-513.5, 445.1), (-512.4, 446.1), (-511.3, 447.0), (-520.1, 449.7), (-521.7, 450.2), (-524.0, 450.9), (-532.8, 453.7), (-532.3, 451.9), (-532.1, 450.8), (-531.9, 449.8), (-531.9, 448.9), (-531.9, 447.9), (-532.0, 447.0), (-532.1, 446.1), (-532.4, 444.9), (-532.7, 443.8), (-533.1, 442.8), (-533.6, 441.8), (-534.4, 440.4), (-535.4, 439.0), (-536.6, 437.8), (-537.4, 437.1), (-538.2, 436.0), (-538.7, 435.1), (-539.0, 434.2), (-539.2, 433.0), (-539.3, 432.1), (-539.3, 430.9), (-539.1, 429.9), (-545.4, 431.9), (-546.5, 428.6), (-546.8, 427.7), (-547.4, 426.1), (-536.8, 422.7), (-536.7, 422.7), (-537.1, 421.2), (-534.9, 420.5), (-534.3, 421.4), (-533.5, 422.1), (-532.5, 422.5), (-531.8, 422.6), (-531.2, 422.5), (-530.7, 422.4), (-530.1, 422.1), (-529.2, 421.4), (-528.7, 420.6), (-528.5, 419.5), (-528.5, 418.5), (-526.3, 417.8), (-525.9, 419.2), (-519.7, 417.2)],
    'LENS': [(-541.4, 391.5), (-539.5, 392.7), (-537.4, 394.2), (-535.6, 395.9), (-533.9, 397.8), (-533.0, 400.0), (-532.2, 402.8), (-531.9, 405.2), (-532.0, 407.8), (-533.0, 410.4), (-532.2, 412.7), (-531.1, 416.0), (-530.6, 416.1), (-529.7, 416.6), (-528.9, 417.5), (-528.5, 418.5), (-528.5, 419.5), (-528.7, 420.6), (-529.2, 421.4), (-530.1, 422.1), (-530.7, 422.4), (-531.2, 422.5), (-531.8, 422.6), (-532.5, 422.5), (-533.5, 422.1), (-534.3, 421.4), (-534.9, 420.5), (-535.1, 419.4), (-535.0, 418.3), (-534.6, 417.3), (-534.2, 416.9), (-535.2, 413.6), (-535.9, 411.3), (-537.8, 409.9), (-539.6, 408.4), (-541.6, 406.3), (-542.5, 403.9), (-543.3, 401.2), (-543.4, 398.6), (-543.0, 396.0), (-542.1, 393.5)],
    'CORE': [(-542.8, 416.1), (-535.2, 413.6), (-532.2, 412.7), (-523.5, 409.8), (-531.5, 385.2), (-550.8, 391.5)],
    'COURT': [(-632.6, 435.9), (-628.9, 447.3), (-623.6, 445.3), (-623.8, 444.5), (-623.5, 444.4), (-623.3, 445.1), (-622.2, 444.8), (-622.4, 444.1), (-619.3, 442.9), (-619.1, 443.7), (-618.0, 443.4), (-618.2, 442.6), (-617.9, 442.5), (-617.6, 443.2), (-612.1, 441.4), (-615.8, 430.1), (-621.5, 432.0), (-640.0, 377.1), (-638.4, 376.7), (-639.3, 374.1), (-640.4, 374.4), (-648.2, 351.3), (-642.2, 349.3), (-632.6, 346.1), (-629.7, 355.2), (-629.6, 355.2), (-629.2, 356.4), (-628.9, 357.5), (-628.6, 357.3), (-627.4, 360.9), (-627.6, 361.0), (-619.2, 386.6), (-622.3, 387.6), (-622.2, 387.9), (-622.9, 388.1), (-622.1, 390.6), (-615.8, 388.4), (-611.8, 400.4), (-612.5, 400.6), (-592.4, 460.9), (-615.6, 468.6), (-621.4, 470.6), (-627.4, 472.6), (-628.6, 469.0), (-645.6, 474.6), (-643.6, 480.4), (-640.7, 489.5), (-658.1, 495.3), (-660.4, 488.7), (-658.9, 488.3), (-660.4, 483.5), (-696.4, 495.6), (-697.8, 489.9), (-698.5, 490.1), (-698.5, 490.0), (-699.6, 490.3), (-699.0, 492.3), (-699.3, 492.4), (-698.6, 494.6), (-700.6, 495.2), (-702.6, 495.8), (-703.3, 493.7), (-703.7, 493.8), (-704.4, 491.8), (-705.4, 492.1), (-703.5, 497.8), (-708.3, 499.4), (-710.1, 493.6), (-721.3, 497.5), (-724.4, 488.3), (-724.7, 487.3), (-725.0, 486.4), (-727.1, 480.0), (-726.2, 479.6), (-715.3, 475.9), (-714.1, 479.5), (-715.7, 479.9), (-715.0, 482.1), (-647.4, 459.8), (-647.4, 459.4), (-646.1, 459.0), (-646.1, 459.4), (-644.5, 458.8), (-650.1, 441.8)],
    'ARENA': [(-656.7, 620.3), (-658.7, 628.9), (-662.3, 644.3), (-673.2, 691.3), (-674.5, 696.6), (-675.5, 700.9), (-676.0, 703.3), (-678.9, 715.6), (-690.9, 712.6), (-696.4, 711.4), (-737.8, 701.7), (-739.8, 710.1), (-743.4, 709.2), (-740.4, 696.7), (-736.7, 697.5), (-734.8, 687.4), (-733.9, 683.3), (-717.9, 614.4), (-715.7, 605.5), (-715.3, 605.6), (-714.9, 603.7), (-711.9, 591.0), (-707.7, 591.9), (-706.5, 592.2), (-685.7, 597.2), (-664.2, 602.3), (-667.6, 617.8)],
    'BCK3': [(-547.3, 534.4), (-544.6, 550.7), (-539.5, 580.8), (-538.6, 586.5), (-542.6, 587.2), (-542.0, 590.9), (-540.5, 599.9), (-538.8, 610.5), (-544.8, 611.5), (-545.8, 611.7), (-546.8, 611.9), (-560.6, 614.2), (-561.6, 614.4), (-562.5, 614.5), (-575.7, 616.7), (-576.9, 617.0), (-578.3, 617.2), (-592.0, 619.5), (-593.0, 619.7), (-594.0, 619.9), (-602.3, 621.3), (-605.8, 600.4), (-606.9, 593.7), (-609.1, 594.1), (-608.8, 595.9), (-612.2, 596.4), (-612.5, 594.7), (-616.6, 595.4), (-617.1, 595.4), (-622.9, 596.4), (-625.2, 582.3), (-622.7, 581.9), (-624.3, 572.5), (-628.1, 550.4), (-551.2, 523.4), (-549.3, 522.8)],
}
ORIGIN = {'bck': (-530.0, 425.0), 'court': (-650.0, 440.0), 'arena': (-698.0, 655.0), 'bck3': (-583.0, 572.0)}
OX, OZ = ORIGIN[WHICH]
def L(P): return [(x - OX, z - OZ) for x, z in P]
def poly(key, tol=0.12): return ccw(simplify(ccw(L(OSM[key])), tol))

# ================================================================== Business Centre Kosice
def build_bck():
    ST = 3.6
    fk.define_roles({
        'frame': dict(col=0x27302f, rough=0.45, metal=0.6, density=0.35),
        'roof': dict(col=0x6a6c69, col2=0x585a58, noise=2.0, rough=0.9, density=0.5),
        'render': dict(col=0xb6b9b9, col2=0xa9acac, noise=4.0, rough=0.7, density=0.8),
        'green': dict(col=0x7d6440, col2=0x6c7a3d, noise=1.2, rough=0.95, density=0.6),
        'rail': dict(col=0x9db3b6, rough=0.15, metal=0.4, density=0.3),
        'dark': dict(col=0x1e2224, rough=0.5, metal=0.2, density=0.2),
        'white': dict(col=0xeceae4, rough=0.6, density=0.3),
        'glass': dict(col=0x2f6863, rough=0.08, metal=0.85, tile=dict(pu=9 * 1.6, bay=1.6, storeys=4, storey=ST)),
        'lens': dict(col=0x1c2b2b, rough=0.07, metal=0.9, tile=dict(pu=12 * 1.2, bay=1.2, storeys=4, storey=ST)),
        'stone': dict(col=0xb4b5b1, rough=0.6, tile=dict(pu=3.6, pv=3.6)),
    })
    fb = FB('bck')
    # --- the two glass blocks, each with its taller drum on the side facing the entrance
    for base, drum, nb, nd in (('B', 'BD', 8, 11), ('C', None, 9, 9)):   # C: OSM tags its north-west corner 6 levels, the photos show 9 all round
        P = poly(base, 0.08); D = poly(drum, 0.08) if drum else P
        fb.curtain(P, 0, nb * ST, ST, 'glass', 'frame', mid=1.0)
        if drum:
            y0 = nb * ST + 1.1 + 0.06                                       # above the lower block's parapet coping
            fb.curtain(D, y0, nd * ST, ST, 'glass', 'frame', mid=1.0, ybase=0.0)
        with fb.detail(2):                                                     # roof plant
            cx = sum(p[0] for p in D) / len(D); cz = sum(p[1] for p in D) / len(D)
            fb.box(cx - 3, cx + 2, nd * ST, nd * ST + 2.4, cz - 2.5, cz + 2.0, 'render')
            fb.box(cx + 2.6, cx + 4.6, nd * ST, nd * ST + 1.5, cz - 1, cz + 1.5, 'dark')
            px = sum(p[0] for p in P) / len(P); pz = sum(p[1] for p in P) / len(P)
            fb.box(px - 2, px + 1, nb * ST, nb * ST + 1.8, pz - 1.5, pz + 1.5, 'render')
    # --- tower block A: granite corner piers and attic, glass panels set 0.45 m back
    A = ccw([(-527.1 - OX, 377.7 - OZ), (-514.6 - OX, 415.0 - OZ), (-547.4 - OX, 426.1 - OZ), (-559.4 - OX, 387.9 - OZ)])
    NS, AH = 12, 3.5; yt = NS * AH; H = yt + 2.6; d = 0.45; pw = 3.4
    G = offset(A, -d)
    for i in range(4):
        a, b = A[i], A[(i + 1) % 4]; ga, gb = G[i], G[(i + 1) % 4]
        l = math.hypot(b[0] - a[0], b[1] - a[1]); t = ((b[0] - a[0]) / l, (b[1] - a[1]) / l); n = fk.normal_of(a, b)
        pa = (a[0] + t[0] * pw, a[1] + t[1] * pw); pb = (b[0] - t[0] * pw, b[1] - t[1] * pw)
        pai = (pa[0] - n[0] * d, pa[1] - n[1] * d); pbi = (pb[0] - n[0] * d, pb[1] - n[1] * d)
        fb.wall(a, pa, 0, H, 'stone'); fb.wall(pb, b, 0, H, 'stone', s0=l - pw)
        fb.wall(pa, pb, yt, H, 'stone', s0=pw)                                # attic band
        fb.walls([pai, pbi], 0, yt, 'glass', closed=False, ybase=0, storey=AH)
        fb.wall(pa, pai, 0, yt, 'stone', nrm=t); fb.wall(pbi, pb, 0, yt, 'stone', nrm=(-t[0], -t[1]))
        fb.face([(pa[0], yt, pa[1]), (pb[0], yt, pb[1]), (pbi[0], yt, pbi[1]), (pai[0], yt, pai[1])], [(0, 0)] * 4, 'stone', (0, -1, 0))
        with fb.detail(1):                                                     # a granite spandrel ledge every third storey
            for k in (3, 6, 9):
                y = k * AH
                fb.band([pai, pbi], [pa, pb], y - 0.25, y + 0.25, 'stone', closed=False)
    fb.cap(A, H, 'roof')
    fb.band(offset(A, -0.4), A, H, H + 0.9, 'stone', inner=True)
    with fb.detail(2):
        c = (sum(p[0] for p in A) / 4, sum(p[1] for p in A) / 4)
        fb.box(c[0] - 9, c[0] - 2, H, H + 3.2, c[1] - 8, c[1] - 1, 'render')
        fb.box(c[0] + 4, c[0] + 9, H, H + 2.2, c[1] + 2, c[1] + 7, 'dark')
    # --- the lens tower through A: dark glass to 50 m, a railing ring on top
    LN = poly('LENS', 0.05)
    fb.curtain(LN, 0, 49.0, ST, 'lens', 'frame', depth=0.12, parapet=1.0)
    with fb.detail(2):
        fb.band(offset(LN, -0.6), offset(LN, -0.5), 50.1, 51.2, 'rail', inner=True)
        cx = sum(p[0] for p in LN) / len(LN); cz = sum(p[1] for p in LN) / len(LN)
        for k in range(3):
            fb.beam((cx - 1 + k, 49.0, cz - 6 + 3 * k), (cx - 1 + k, 53.5, cz - 6 + 3 * k), 0.12, 0.12, 'dark')
    # --- entrance pavilion (one storey), roof terrace, cafe block with sedum roof and ridge light
    PV = poly('PAV', 0.15)
    fb.punched(PV, 0, 1, 4.6, 'render', 'glass', bay=3.2, win=2.9, sill=0.0, head=3.8, depth=0.3, top_band=0.6, base=0.0)
    fb.cap(offset(PV, -0.3), 5.2, 'roof')
    # front of the pavilion: the edge between the two glass blocks
    fa, fbp = (-511.3 - OX, 447.0 - OZ), (-532.8 - OX, 453.7 - OZ)
    l = math.hypot(fbp[0] - fa[0], fbp[1] - fa[1]); t = ((fbp[0] - fa[0]) / l, (fbp[1] - fa[1]) / l); n = (-t[1], t[0])
    if n[1] < 0: n = (-n[0], -n[1])
    mid = ((fa[0] + fbp[0]) / 2, (fa[1] + fbp[1]) / 2)
    P = lambda s, o: (mid[0] + t[0] * s + n[0] * o, mid[1] + t[1] * s + n[1] * o)
    # portal: a deep grey frame round the doors
    for s0, s1 in ((-4.6, -3.6), (3.6, 4.6)):
        fb.prism(ccw([P(s0, -0.2), P(s1, -0.2), P(s1, 3.2), P(s0, 3.2)]), 0, 4.0, 'render', top='render')
    fb.prism(ccw([P(-4.6, -0.2), P(4.6, -0.2), P(4.6, 3.2), P(-4.6, 3.2)]), 3.2, 4.0, 'render', top='render', bottom='render')
    fb.prism(ccw([P(-3.5, 2.9), P(3.5, 2.9), P(3.5, 3.0), P(-3.5, 3.0)]), 0, 3.2, 'dark', top='dark')      # dark door wall in the portal
    CF = ccw(clip(PV, -n[0], -n[1], (n[0] * mid[0] + n[1] * mid[1]) - 12.0))
    if len(CF) >= 3:
        fb.punched(CF, 5.2, 2, 3.3, 'render', 'glass', bay=2.6, win=2.3, sill=0.4, head=2.9, depth=0.3, top_band=0.5, base=0.4)
        ytop = 5.2 + 6.6 + 0.5
        fb.cap(offset(CF, -0.3), ytop, 'green')
        fb.band(offset(CF, -0.3), CF, ytop, ytop + 0.5, 'render', inner=True)
        with fb.detail(2):                                                     # glass ridge light along the middle of the sedum roof
            c = (sum(p[0] for p in CF) / len(CF), sum(p[1] for p in CF) / len(CF))
            a0, a1 = (c[0] - n[0] * 7, c[1] - n[1] * 7), (c[0] + n[0] * 5, c[1] + n[1] * 5)
            for sgn in (1, -1):
                q = [(a0[0] + t[0] * 2.2 * sgn, ytop, a0[1] + t[1] * 2.2 * sgn), (a1[0] + t[0] * 2.2 * sgn, ytop, a1[1] + t[1] * 2.2 * sgn), (a1[0], ytop + 1.6, a1[1]), (a0[0], ytop + 1.6, a0[1])]
                fb.face(q, [(0, 0), (12, 0), (12, 2.7), (0, 2.7)], 'rail', (t[0] * sgn, 0.8, t[1] * sgn))
        with fb.detail(2):                                                     # terrace on the pavilion roof: glass rail, parasols
            fb.band([P(-9, 0.6), P(9, 0.6)], [P(-9, 0.7), P(9, 0.7)], 5.2, 6.3, 'rail', closed=False, inner=True)
        with fb.detail(1):
            for s in (-6.0, -2.0, 2.0, 6.0):
                c = P(s, -4.5); fb.cyl(c[0], c[1], 0.05, 5.2, 7.4, 'dark', 4)
                for k in range(8):
                    a0 = 2 * PI * k / 8; a1 = 2 * PI * (k + 1) / 8
                    fb.face([(c[0], 7.9, c[1]), (c[0] + 1.4 * math.cos(a0), 7.3, c[1] + 1.4 * math.sin(a0)), (c[0] + 1.4 * math.cos(a1), 7.3, c[1] + 1.4 * math.sin(a1))],
                            [(0, 0), (1, 0), (1, 1)], 'white', (0, 1, 0))
    tiles = {}
    if FULL:
        tiles['glass'] = dict(paths=fk.curtain_texture(WORK, 'glass', 1024, 9, 4, 1.6, ST, 0x31857f, 0x2d7083, 0x1f3a39, mid=1.0, seed=3, lit=0.4, var=0.07, dark_p=0.05, light_p=0.03,
                                                       metal=0.3, sky=(0xb4e0d8, 0.5, 3), low=0x62b0a2, blind_p=0.06))
        tiles['lens'] = dict(paths=fk.curtain_texture(WORK, 'lens', 1024, 12, 4, 1.2, ST, 0x27474a, 0x2f585a, 0x16201f, spandrel=0x1b2f30, sp_h=0.9, seed=5, lit=0.3, var=0.08,
                                                      metal=0.35, sky=(0x86b6b4, 0.5, 4)))
        tiles['stone'] = dict(paths=fk.panel_texture(WORK, 'stone', 512, 3.6, 1.2, 0.9, 0xbcbdb9, 0xaeafab, joint=0x9a9b98, joint_m=0.008, seed=7, pores=0.1, rough=0.55, var=0.015), ao=True)
    VIEWS = {
        'front': ((22, 20, 160), (-6, 20, 0), 40),                     # like the developer's photo: from the junction, above the street
        'street': ((8, 2, 75), (-6, 18, 0), 30),
        'nw': ((-120, 40, -90), (-10, 18, -10), 38),
        'aerial': ((140, 140, 120), (-10, 15, -5), 40),
        'game': ((260, 60, 260), (-10, 20, -10), 30),
    }
    return fb, tiles, VIEWS, 1024

# ================================================================== Krajsky sud (Regional Court)
def build_court():
    a = math.radians(18.43); U = (-math.cos(a), math.sin(a)); V = (math.sin(a), math.cos(a)); O = (-592.4 - OX, 460.9 - OZ)
    def uv(u, v): return (O[0] + u * U[0] + v * V[0], O[1] + u * U[1] + v * V[1])
    def rect(u0, u1, v0, v1): return ccw([uv(u0, v0), uv(u1, v0), uv(u1, v1), uv(u0, v1)])
    fk.define_roles({
        'fin': dict(col=0x5a4232, rough=0.55, metal=0.35, density=0.4),
        'roof': dict(col=0x4e5153, col2=0x5d6062, noise=2.5, rough=0.92, density=0.45),
        'dark': dict(col=0x2a2c2e, rough=0.6, density=0.3),
        'light': dict(col=0xbfc9cf, rough=0.2, metal=0.3, density=0.3),
        'stone': dict(col=0xd6cbb2, rough=0.75, tile=dict(pu=4.8, pv=4.8)),
        'win': dict(col=0x3a4650, rough=0.1, metal=0.5, tile=dict(pu=5 * 1.3, bay=1.3, storeys=2, storey=3.4)),
    })
    fb = FB('court'); ST = 3.4; D = 0.42
    def fins(a_, b_, ns, m=1.4):
        l = math.hypot(b_[0] - a_[0], b_[1] - a_[1]); t = ((b_[0] - a_[0]) / l, (b_[1] - a_[1]) / l); n = fk.normal_of(a_, b_)
        nb = max(1, round((l - 2 * m) / 1.3)); step = (l - 2 * m) / nb
        with fb.detail(1):
            for i in range(1, nb):
                s = m + i * step; p = (a_[0] + t[0] * s, a_[1] + t[1] * s); w = 0.04
                pa = (p[0] - t[0] * w, p[1] - t[1] * w); pb = (p[0] + t[0] * w, p[1] + t[1] * w)
                ia = (pa[0] - n[0] * D, pa[1] - n[1] * D); ib = (pb[0] - n[0] * D, pb[1] - n[1] * D)
                oa = (pa[0] + n[0] * 0.14, pa[1] + n[1] * 0.14); ob = (pb[0] + n[0] * 0.14, pb[1] + n[1] * 0.14)
                for k in range(ns):
                    y0, y1 = k * ST + (0.2 if k else 0.0), (k + 1) * ST - 0.1
                    fb.wall(oa, ob, y0, y1, 'fin', nrm=n); fb.wall(ia, oa, y0, y1, 'fin', nrm=(-t[0], -t[1])); fb.wall(ob, ib, y0, y1, 'fin', nrm=t)
    def slab(Pr, ns, styles, H=None):
        """Tall block: style per edge index ('bands', 'blank')."""
        H = H or ns * ST + 1.2
        for i in range(4):
            a_, b_ = Pr[i], Pr[(i + 1) % 4]
            if styles[i] == 'bands':
                l = math.hypot(b_[0] - a_[0], b_[1] - a_[1]); t = ((b_[0] - a_[0]) / l, (b_[1] - a_[1]) / l); n = fk.normal_of(a_, b_)
                m = 1.4
                A_ = (a_[0] + t[0] * m, a_[1] + t[1] * m); B_ = (b_[0] - t[0] * m, b_[1] - t[1] * m)
                Ai = (A_[0] - n[0] * D, A_[1] - n[1] * D); Bi = (B_[0] - n[0] * D, B_[1] - n[1] * D); yt = ns * ST
                fb.wall(a_, A_, 0, H, 'stone'); fb.wall(B_, b_, 0, H, 'stone', s0=l - m); fb.wall(A_, B_, yt, H, 'stone', s0=m)
                fb.walls([Ai, Bi], 0, yt, 'win', closed=False, storey=ST)
                fb.wall(A_, Ai, 0, yt, 'stone', nrm=t); fb.wall(Bi, B_, 0, yt, 'stone', nrm=(-t[0], -t[1]))
                fb.face([(A_[0], yt, A_[1]), (B_[0], yt, B_[1]), (Bi[0], yt, Bi[1]), (Ai[0], yt, Ai[1])], [(0, 0)] * 4, 'stone', (0, -1, 0))
                Ao = (A_[0] + n[0] * 0.22, A_[1] + n[1] * 0.22); Bo = (B_[0] + n[0] * 0.22, B_[1] + n[1] * 0.22)
                for k in range(1, ns):
                    y = k * ST
                    fb.band([Ai, Bi], [Ao, Bo], y - 0.1, y + 0.2, 'stone', closed=False)
                    fb.wall(Ai, Ao, y - 0.1, y + 0.2, 'stone', nrm=(-t[0], -t[1])); fb.wall(Bo, Bi, y - 0.1, y + 0.2, 'stone', nrm=t)
                fins(a_, b_, ns)
            else:
                fb.wall(a_, b_, 0, H, 'stone')
        fb.cap(offset(Pr, -0.35), H - 0.5, 'roof'); fb.band(offset(Pr, -0.35), Pr, H - 0.5, H, 'stone', inner=True, bottom=False, front=False)
        return H
    # edges of rect(u0, u1, v0, v1) after ccw(): find them by midpoint side
    def styled(Pr, sides):
        st = []
        for i in range(4):
            a_, b_ = Pr[i], Pr[(i + 1) % 4]; mx, mz = (a_[0] + b_[0]) / 2 - O[0], (a_[1] + b_[1]) / 2 - O[1]
            mu, mv = mx * U[0] + mz * U[1], mx * V[0] + mz * V[1]; c = sum(p[0] for p in Pr) / 4 - O[0], sum(p[1] for p in Pr) / 4 - O[1]
            cu, cv = c[0] * U[0] + c[1] * U[1], c[0] * V[0] + c[1] * V[1]
            side = ('W' if mu > cu else 'E') if abs(mu - cu) > abs(mv - cv) else ('S' if mv > cv else 'N')
            st.append(sides.get(side, 'blank'))
        return st
    # tall slabs: T9 at the corner (window bands on the long south and north faces), T8 west of it (bands on its long east and west faces)
    T9 = rect(0.0, 30.2, -24.4, -0.8); slab(T9, 9, styled(T9, {'S': 'bands', 'N': 'bands'}))
    T8 = rect(30.2, 48.7, -36.4, -3.8); slab(T8, 8, styled(T8, {'E': 'bands', 'W': 'bands'}))
    # low parts with deep framed windows: east arm (4 storeys, 5 at its north end), the wing along Sturova (3 storeys)
    def low(Pr, ns, st=3.6, bay=2.6, win=2.0):
        H = fb.punched(Pr, 0, ns, st, 'stone', 'win', bay=bay, win=win, sill=0.9, head=st - 0.5, depth=0.38, top_band=0.7)
        fb.cap(offset(Pr, -0.38), H - 0.3, 'roof'); fb.band(offset(Pr, -0.38), Pr, H - 0.3, H, 'stone', inner=True, bottom=False, front=False)
        return H
    h4 = low(rect(1.8, 18.3, -95.0, -24.0), 4)
    low(rect(1.8, 18.3, -121.6, -94.6), 5)
    low(rect(-0.3, 12.5, -36.6, -23.9), 4)
    low(rect(48.3, 122.1, -18.5, -0.1), 3, bay=2.8, win=2.2)
    low(rect(121.7, 133.9, -24.5, -0.1), 3)
    low(rect(12.4, 30.4, -36.4, -24.1), 3)
    # lobby in front of T8 and the glazed stair hall (tall brown-framed glazing, a flat canopy)
    fb.curtain(rect(30.0, 55.0, -4.2, 2.3), 0, 7.4, 3.7, 'win', 'fin', depth=0.2, parapet=0.6)
    fb.curtain(rect(54.6, 73.2, -4.2, 11.9), 0, 10.6, 3.5, 'win', 'fin', depth=0.2, parapet=0.7)
    with fb.detail(2):
        fb.prism(ccw([uv(56, 11.9), uv(72, 11.9), uv(72, 15.5), uv(56, 15.5)]), 3.6, 3.9, 'dark', top='dark', bottom='dark')
        for (u0, v0) in ((5, -10), (20, -15), (60, -8), (90, -9), (8, -60), (8, -80)):
            Hh = 9 * ST + 1.2 if u0 < 30 and v0 > -25 else (h4 if v0 < -30 else 3 * 3.6 + 0.7)
            fb.prism(ccw([uv(u0, v0), uv(u0 + 3, v0), uv(u0 + 3, v0 + 2.4), uv(u0, v0 + 2.4)]), Hh - 0.5, Hh + 1.0, 'light', top='light')
    tiles = {}
    if FULL:
        tiles['stone'] = dict(paths=fk.panel_texture(WORK, 'trav', 512, 4.8, 1.2, 0.6, 0xeadcbc, 0xe0d0ac, joint=0xc2b08e, joint_m=0.008, seed=11, pores=0.4, veins=0.1, rough=0.72, var=0.025), ao=True)
        tiles['win'] = dict(paths=fk.curtain_texture(WORK, 'win', 512, 5, 2, 1.3, ST, 0x5d707e, 0x72858f, 0x4b3a2d, spandrel=0x5c4636, sp_h=0.85, mid=2.4,
                                                     seed=13, lit=0.45, var=0.08, dark_p=0.04, light_p=0.03, rough=(0.08, 0.16), metal=0.3, sky=(0xd6dfe2, 0.55, 4), blind_p=0.35, mull_m=0.08))
    VIEWS = {
        'front': ((-20, 25, 150), (5, 12, 20), 34),                     # from across Sturova
        'aerial': ((-40, 120, 210), (5, 5, 0), 36),                     # like the developer's photo
        'east': ((120, 30, 20), (0, 12, -20), 36),
        'game': ((60, 120, 380), (0, 10, 0), 30),
    }
    return fb, tiles, VIEWS, 1024

# ================================================================== Steel Arena
def build_arena():
    """S0023: rebuilt from the three photos. The roof is no plain barrel vault: a wide blue arch band runs along the hall (crown 32 m) down to the low buildings at both ends, and two
    ribbed metal shells hang between it and the high long sides (22 m). So the ends show a valley: a blue truss arch falls from each upper corner to the foot of the band, a clad gable
    under it. East: the stand of 2006, a wall raking outward over the street, blue struts, a saw-tooth canopy of pale glass and blue folded plates, lattice cantilevers, a covered stair."""
    fk.define_roles({
        'clad': dict(col=0xb4b8ba, col2=0xa8adb0, noise=3.0, rough=0.6, metal=0.1, density=0.6),
        'soff': dict(col=0x9da2a5, col2=0x92979b, noise=2.0, rough=0.65, metal=0.1, density=0.5),
        'base': dict(col=0x686d72, col2=0x5f6469, noise=4.0, rough=0.7, density=0.5),
        'blue': dict(col=0x2456b4, rough=0.45, metal=0.15, density=0.4),
        'band': dict(col=0x2f6ad6, col2=0x2559c4, noise=5.0, rough=0.4, metal=0.1, density=0.4),
        'band2': dict(col=0x3c78dc, col2=0x3470d6, noise=5.0, rough=0.4, metal=0.1, density=0.4),
        'fold': dict(col=0x4d8fd0, col2=0x427fc0, noise=1.5, rough=0.35, metal=0.15, density=0.4),
        'bglass': dict(col=0x9fcdea, col2=0x8cbfe2, noise=2.5, rough=0.2, metal=0.1, density=0.4),
        'dark': dict(col=0x34465a, rough=0.15, metal=0.3, emit=(0xffc477, 0.6), density=0.3),
        'roof': dict(col=0x8a8e90, col2=0x7d8183, noise=3.0, rough=0.88, density=0.3),
        'white': dict(col=0xe4e6e6, rough=0.55, metal=0.1, density=0.4),
        'red': dict(col=0xb8323a, rough=0.6, density=0.4),
        'metal': dict(col=0xc6cbcf, rough=0.55, metal=0.4, tile=dict(pu=4.8, pv=4.8)),
    })
    fb = FB('arena')
    XW, XS, XE, ZN, ZS = -28.2, 21.0, 32.3, -59.0, 54.6
    BASE, EDGE, CROWN = 9.0, 22.0, 32.0; Z0, Z1 = -47.5, 44.5; XC = (XW + XS) / 2; HB = 4.6; HWD = (XS - XW) / 2
    zm, hl = (Z0 + Z1) / 2, (Z1 - Z0) / 2
    hc = lambda z: BASE - 0.4 + (CROWN - BASE + 0.4) * (1 - abs((z - zm) / hl) ** 2.1)
    def h(z, v):                                                              # v: 0 at the band's edge .. 1 at the long side
        c = hc(z); return c + (EDGE - c) * (v * v if c > EDGE else math.sin(v * PI / 2))
    with fb.at(0, 0, 0, math.radians(-13.1)):
        # hall and the low buildings at both ends
        base = ccw([(XW, ZN), (XS, ZN), (XS, ZS), (XW, ZS)])
        fb.prism(base, 0, 0.6, 'soff'); fb.prism(base, 0.6, BASE, 'base', top='roof'); fb.band(offset(base, -0.3), offset(base, 0.15), BASE - 0.1, BASE + 0.5, 'soff', inner=True)
        for x, n in ((XW, -1), (XS, 1)):
            a_, b_ = ((x, Z1), (x, Z0)) if n > 0 else ((x, Z0), (x, Z1))
            fb.wall(a_, b_, BASE, 12.6, 'clad', nrm=(n, 0)); fb.wall(a_, b_, 12.6, 14.4, 'dark', nrm=(n, 0)); fb.wall(a_, b_, 14.4, EDGE, 'clad', nrm=(n, 0))
        NZ, NV = 26, 6; zs = [Z0 - 1.6 + (Z1 - Z0 + 3.2) * k / NZ for k in range(NZ + 1)]
        X = lambda sg, v: XC + sg * (HB - 0.3 + (HWD + 0.9 - HB + 0.3) * v)
        cl = lambda z: min(max(z, Z0), Z1)
        for sg in (-1, 1):
            for i in range(NZ):
                acc = 0.0
                for j in range(NV):
                    v0, v1 = j / NV, (j + 1) / NV; xa, xb = X(sg, v0), X(sg, v1); za, zb = zs[i], zs[i + 1]
                    q = [(xa, h(cl(za), v0), za), (xb, h(cl(za), v1), za), (xb, h(cl(zb), v1), zb), (xa, h(cl(zb), v0), zb)]
                    l = abs(xb - xa) * 1.08
                    fb.face(q[:3], [(acc / 4.8, za / 4.8), ((acc + l) / 4.8, za / 4.8), ((acc + l) / 4.8, zb / 4.8)], 'metal', (0, 1, 0))
                    fb.face([q[0], q[2], q[3]], [(acc / 4.8, za / 4.8), ((acc + l) / 4.8, zb / 4.8), (acc / 4.8, zb / 4.8)], 'metal', (0, 1, 0)); acc += l
            # ends: clad gable, soffit of the overhang and the blue truss arch from the upper corner down to the band
            for ze, zo, n in ((Z0, zs[0], -1), (Z1, zs[-1], 1)):
                pts = [(X(sg, k / 12), h(ze, k / 12)) for k in range(13)]
                for (xa, ya), (xb, yb) in zip(pts, pts[1:]):
                    xb_ = max(min(xb, XS), XW); xa_ = max(min(xa, XS), XW)
                    if max(ya, yb) > BASE: fb.face([(xa_, BASE, ze), (xb_, BASE, ze), (xb_, max(yb, BASE), ze), (xa_, max(ya, BASE), ze)], [(xa, BASE), (xb, BASE), (xb, yb), (xa, ya)], 'clad', (0, 0, n))
                    fb.face([(xa, ya - 0.05, ze), (xb, yb - 0.05, ze), (xb, yb - 0.05, zo), (xa, ya - 0.05, zo)], [(xa, 0), (xb, 0), (xb, 1.6), (xa, 1.6)], 'soff', (0, -1, 0))
                    fb.beam((xa, ya + 0.05, zo), (xb, yb + 0.05, zo), 0.5, 0.8, 'blue', up=(0, 0, 1))
                with fb.detail(2):
                    low = [(x, y - 1.9 * min(1, k / 3)) for k, (x, y) in enumerate(pts)]
                    for k in range(1, 12):
                        fb.beam((*low[k], zo), (*low[k + 1], zo), 0.4, 0.4, 'blue', up=(0, 0, 1)); fb.beam((*low[k], zo), (*pts[k + 1], zo), 0.22, 0.22, 'blue', up=(0, 0, 1))
        # the arch band, 9 m wide, 0.7 m above the shells, panels in two blues
        NB = 30; zb_ = [Z0 - 2.4 + (Z1 - Z0 + 4.8) * k / NB for k in range(NB + 1)]
        yb_ = [hc(cl(z)) + 0.75 - (0.0 if Z0 <= z <= Z1 else 0.9) for z in zb_]
        for i in range(NB):
            za, zb, ya, yb = zb_[i], zb_[i + 1], yb_[i], yb_[i + 1]
            for j in range(3):
                xa, xb = XC - HB + j * HB * 2 / 3, XC - HB + (j + 1) * HB * 2 / 3
                fb.face([(xa, ya, za), (xb, ya, za), (xb, yb, zb), (xa, yb, zb)], [(xa, za), (xb, za), (xb, zb), (xa, zb)], 'band2' if (i * 2 + j) % 5 == 0 else 'band', (0, 1, 0))
            for sg in (-1, 1):
                x = XC + sg * HB; fb.face([(x, ya - 1.6, za), (x, yb - 1.6, zb), (x, yb, zb), (x, ya, za)], [(za, 0), (zb, 0), (zb, 1), (za, 1)], 'white', (sg, 0, 0))
        for i, n in ((0, -1), (NB, 1)): fb.box(XC - HB, XC + HB, BASE, max(yb_[i], BASE + 0.4), zb_[i] - 0.3, zb_[i] + 0.3, 'white')
        # east stand: wall, glazed strip, raking soffit with ribs, canopy
        zs0 = -43.2; xw, xf, yf = XE - 1.0, XE + 3.2, 17.4; NM = 8; w = (ZS - zs0) / NM
        stand = ccw([(XS, zs0), (xw, zs0), (xw, ZS), (XS, ZS)])
        fb.prism(offset(stand, 0.2), 0, 1.0, 'soff', top='soff'); fb.prism(stand, 1.0, 4.4, 'clad'); fb.prism(offset(stand, -0.25), 4.4, 6.4, 'dark'); fb.prism(stand, 6.4, 9.2, 'clad', bottom='clad')
        fb.face([(xw, 9.2, zs0), (xw, 9.2, ZS), (xf, yf - 0.6, ZS), (xf, yf - 0.6, zs0)], [(zs0, 0), (ZS, 0), (ZS, 9), (zs0, 9)], 'soff', (1, -0.6, 0))
        for zz, n in ((zs0, -1), (ZS, 1)):
            q = [(XS, 9.2, zz), (xw, 9.2, zz), (xf, yf - 0.6, zz), (xf, yf, zz), (XS, EDGE, zz)]
            fb.face(q, [(p[0], p[1]) for p in q], 'clad', (0, 0, n)); fb.beam((xf, yf - 0.2, zz), (XS, EDGE, zz), 0.5, 0.9, 'blue')
        fb.wall((xf, ZS), (xf, zs0), yf - 0.6, yf + 0.1, 'blue', nrm=(1, 0))
        for i in range(NM):
            za, zb = zs0 + i * w, zs0 + (i + 1) * w; zq = za + 0.42 * w
            fb.face([(XS, EDGE, zq), (XS, EDGE, zb), (xf, yf + 0.1, zb), (xf, yf + 0.1, zq)], [(zq, 0), (zb, 0), (zb, 16), (zq, 16)], 'bglass', (0.3, 1, 0))
            ap = (xf + 2.6, yf + 4.0, (za + zq) / 2); bl, br, fl, fr = (XS, EDGE, za), (XS, EDGE, zq), (xf, yf + 0.1, za), (xf, yf + 0.1, zq)
            fb.face([bl, br, ap], [(0, 0), (5, 0), (2.5, 16)], 'fold', (-0.1, 1, 0)); fb.face([bl, ap, fl], [(0, 0), (16, 4), (14, 0)], 'blue', (0, 0.3, -1)); fb.face([ap, br, fr], [(16, 4), (0, 0), (14, 0)], 'blue', (0, 0.3, 1))
            fb.face([fl, ap, fr], [(0, 0), (2.5, 4), (5, 0)], 'fold', (1, 0.4, 0))
            with fb.detail(1):
                for zz in (zq + (zb - zq) * k / 3 for k in (0, 1, 2, 3)): fb.beam((XS + 0.3, EDGE + 0.1, zz), (xf, yf + 0.22, zz), 0.16, 0.2, 'blue')
                for k in range(1, 5):
                    zz = za + w * k / 5; fb.beam((xw + 0.05, 9.3, zz), (xf - 0.05, yf - 0.7, zz), 0.25, 0.3, 'clad')
            with fb.detail(2):                                                  # struts: a leaning post at the wall, a branch out to the canopy
                foot = (xw + 1.7, 0.0, za + 0.4); knee = (xw + 0.5, 9.6, za + 0.4)
                fb.beam(foot, knee, 0.55, 0.7, 'blue'); fb.beam(knee, (xf - 0.2, yf - 0.6, za + 0.4), 0.45, 0.55, 'blue'); fb.beam((xw + 0.9, 6.6, za + 0.4), (xf - 0.3, yf - 0.7, za + w * 0.5), 0.3, 0.35, 'blue')
        # lattice cantilevers at the four upper corners, pointing out along the gables
        with fb.detail(2):
            for (xx, sg) in ((XS + 1.5, 1), (XW - 0.5, -1)):
                for zz, n in ((Z0 - 1.2, -1), (Z1 + 1.2, 1)):
                    tip = (xx + sg * 5.5, EDGE + 2.4, zz + n * 14.5); L_ = [[(xx + dx, y_, zz)] for dx, y_ in ((-1.4, EDGE + 0.6), (1.4, EDGE + 0.6), (0.0, EDGE - 4.6))]
                    for c_ in L_:
                        fb.beam(c_[0], tip, 0.36, 0.36, 'blue')
                    at = lambda c_, f: tuple(c_[0][m] + (tip[m] - c_[0][m]) * f for m in range(3))
                    for k in range(6):
                        f0, f1 = k / 7, (k + 1) / 7
                        for up_ in (0, 1): fb.beam(at(L_[up_], f0), at(L_[2], f1), 0.18, 0.18, 'blue'); fb.beam(at(L_[2], f1), at(L_[up_], f1), 0.18, 0.18, 'blue')
                        fb.beam(at(L_[0], f1), at(L_[1], f1), 0.16, 0.16, 'blue')
        # covered stair from the stand down to the street, beside the north low building
        with fb.detail(2):
            sx0, sx1 = XS + 0.2, XS + 4.6
            for (za, ya, zb, yb) in ((zs0, 6.4, zs0 - 5.5, 4.2), (zs0 - 5.5, 4.2, zs0 - 8.0, 4.2), (zs0 - 8.0, 4.2, zs0 - 14.5, 0.6)):
                fb.face([(sx0, ya + 3.0, za), (sx1, ya + 3.0, za), (sx1, yb + 3.0, zb), (sx0, yb + 3.0, zb)], [(0, za), (4.4, za), (4.4, zb), (0, zb)], 'white', (0, 1, -0.3))
                fb.face([(sx1, max(ya - 0.8, 0), za), (sx1, max(yb - 0.8, 0), zb), (sx1, yb + 3.0, zb), (sx1, ya + 3.0, za)], [(za, ya), (zb, yb), (zb, yb + 3), (za, ya + 3)], 'clad', (1, 0, 0))
                fb.face([(sx1 + 0.03, ya + 0.9, za - 0.3), (sx1 + 0.03, yb + 0.9, zb + 0.3), (sx1 + 0.03, yb + 2.2, zb + 0.3), (sx1 + 0.03, ya + 2.2, za - 0.3)], [(0, 0), (1, 0), (1, 1), (0, 1)], 'dark', (1, 0, 0))
            fb.wall((sx1, zs0 - 14.5), (sx0, zs0 - 14.5), 0, 3.6, 'dark', nrm=(0, -1))
        # low buildings: blue fins, window strips, roof fans; the corner block and the entrances of the north front
        with fb.detail(2):
            for zz, n in ((ZN, -1), (ZS, 1)):
                fb.wall((XS - 3, zz + n * 0.06), (XW + 3, zz + n * 0.06), 5.4, 7.0, 'dark', nrm=(0, n))
                for k in range(9):
                    x = XW + 2.5 + k * (XS - XW - 5) / 8
                    if n > 0: fb.beam((x, 0, zz + 1.5), (x, 7.6, zz + 0.2), 0.35, 0.5, 'blue')
                    fb.box(x - 1.1, x + 1.1, BASE, BASE + 1.7, zz - n * 3.4 - 0.9, zz - n * 3.4 + 0.9, 'white')
        fb.prism(ccw([(XW, ZN - 0.2), (XW + 13, ZN - 0.2), (XW + 13, ZN + 9), (XW, ZN + 9)]), BASE, 14.6, 'clad', top='roof')
        with fb.detail(2):
            fb.wall((XW + 12, ZN - 0.26), (XW + 1, ZN - 0.26), 10.4, 13.4, 'dark', nrm=(0, -1))
            fb.box(XW + 1.5, XS - 1.5, 3.2, 3.6, ZN - 3.4, ZN, 'blue', bottom=True); fb.wall((XS - 2, ZN - 0.08), (XW + 2, ZN - 0.08), 0.0, 3.2, 'dark', nrm=(0, -1))
            fb.face([(XW + 14, 3.6, ZN - 2.6), (XW + 24, 3.6, ZN - 2.6), (XW + 24, 5.2, ZN - 0.1), (XW + 14, 5.2, ZN - 0.1)], [(0, 0), (10, 0), (10, 3), (0, 3)], 'red', (0, 1, -1))
            for k in range(6): fb.beam((XW + 2.5 + k * 8.6, 0, ZN - 3.0), (XW + 2.5 + k * 8.6, 3.3, ZN - 3.0), 0.35, 0.35, 'blue')
    tiles = {}
    if FULL:
        tiles['metal'] = dict(paths=fk.seam_texture(WORK, 'seam', 512, 4.8, 0.6, 0xd2d6d9, 0xbfc5c9, rough=0.5, metal=0.35), ao=True, density=0.25)
    VIEWS = {
        'east': ((105, 9, -120), (6, 11, -10), 34),                       # like "Steel Arena Kosice.jpg": from the street at the corner of the stand
        'north': ((-40, 10, -150), (0, 12, 0), 34),
        'aerial': ((110, 110, 110), (0, 8, 0), 38),
        'flight': ((-20, 62, 120), (0, 12, 0), 34),
        'game': ((200, 90, 280), (0, 10, 0), 30),
    }
    return fb, tiles, VIEWS, 1024

# ================================================================== Business Centre Kosice III
def build_bck3():
    """S0023: masses recounted from ref/photo-modern-corner-block.webp (finished) and "Business Centre Kosice III - vystavba.jpg" (frame): a white tower of a dark ground floor
    and ten storeys with a curved face; a black-clad head of eight storeys with a rounded end, joined to the tower by a bridge over the passage; from the head a five-storey
    wing of mirror glass along Sturova, one storey lower at its end; south of the tower flats that step down a storey every 9.6 m, white floor plates with glass rails in front of taupe walls."""
    fk.define_roles({
        'render': dict(col=0xe9e8e3, col2=0xdfded8, noise=5.0, rough=0.75, density=1.0),
        'clad': dict(col=0x9a8b7d, col2=0x8d7f72, noise=3.0, rough=0.6, density=0.8),
        'black': dict(col=0x3c434a, col2=0x343b41, noise=4.0, rough=0.4, metal=0.25, density=0.6),
        'frame': dict(col=0x343b41, rough=0.45, metal=0.4, density=0.3),
        'rail': dict(col=0xa9c4cb, rough=0.12, metal=0.25, density=0.3),
        'roof': dict(col=0x8b8d8b, col2=0x7b7e7c, noise=2.0, rough=0.9, density=0.4),
        'pave': dict(col=0xb3aca0, col2=0xa69f93, noise=1.2, rough=0.88, density=0.4),
        'green': dict(col=0x6f8a45, col2=0x5a763a, noise=1.5, rough=0.95, density=0.4),
        'hedge': dict(col=0x47692f, col2=0x3a5827, noise=0.8, rough=0.95, density=0.5),
        'plant': dict(col=0xa4a9ab, col2=0x989da0, noise=2.0, rough=0.6, metal=0.2, density=0.4),
        'glass': dict(col=0x7fa3b5, rough=0.07, metal=0.3, tile=dict(pu=10 * 1.35, bay=1.35, storeys=4, storey=3.6)),
    })
    fb = FB('bck3'); OUT_ = ccw(L(OSM['BCK3']))
    RS, OS = 3.5, 3.6
    with fb.at(0, 0, 0, math.radians(6.4)):
        # the outline in this rotated frame (the masses below are designed in it)
        c, s = math.cos(math.radians(6.4)), math.sin(math.radians(6.4))
        Lo = ccw(simplify([(x * c - z * s, x * s + z * c) for x, z in OUT_], 0.3))
        M = (-44.7 + 26.4) / (37.0 + 42.4); north = lambda x: -26.4 + (x + 42.4) * M + 0.5
        strip = lambda xa, xb, d0, d1: ccw([(xa, north(xa) + d0), (xb, north(xb) + d0), (xb, north(xb) + d1), (xa, north(xa) + d1)])      # along Sturova, d metres back from the street line
        DEP = 16.0
        # podium: three storeys behind the office strip, white bands with wide windows; its deck is the court
        POD = clip(offset(Lo, -0.2), -M, 1.0, 26.4 - 0.5 - 42.4 * M - DEP + 0.6)
        H0 = fb.punched(ccw(POD), 0, 3, 3.6, 'render', 'glass', bay=4.4, win=3.8, sill=0.95, head=3.05, depth=0.35, top_band=0.5, jamb=2)
        fb.cap(offset(ccw(POD), -0.35), H0 - 0.15, 'pave'); fb.band(offset(ccw(POD), -0.35), ccw(POD), H0 - 0.15, H0, 'render', inner=True, front=False, bottom=False)
        # black head: eight storeys, its end toward the passage rounded
        hx0, hx1, R = -5.5, 15.0, 7.0; Hh = 8 * OS + 1.4
        zc = lambda x, d: north(x) + d
        HD = [(hx0, zc(hx0, 0)), (hx1 - R, zc(hx1 - R, 0))] + [(hx1 - R + R * math.sin(k * PI / 16), zc(hx1 - R, 0) + R - R * math.cos(k * PI / 16) - 0.9 * math.sin(k * PI / 16)) for k in range(1, 9)] + [(hx1, zc(hx1, DEP)), (hx0, zc(hx0, DEP))]
        HD = ccw(simplify(HD, 0.02))
        fb.prism(offset(HD, -1.2), 0, OS + 0.1, 'glass'); fb.cap(HD, OS, 'black', up=False)
        yh = fb.punched(HD, OS, 7, OS, 'black', 'glass', bay=3.4, win=2.75, sill=0.95, head=2.95, depth=0.4, top_band=1.4, base=0.95, jamb=2)
        fb.cap(offset(HD, -0.4), yh - 0.9, 'roof'); fb.band(offset(HD, -0.4), HD, yh - 0.9, yh, 'black', inner=True, front=False, bottom=False)
        # mirror-glass wing along the street
        fb.curtain(strip(-30.0, hx0 + 0.1, 0.5, DEP - 0.4), 0, 5 * OS, OS, 'glass', 'frame', depth=0.16, parapet=1.1, mid=1.0)
        W2 = strip(-41.9, -29.9, 0.5, DEP - 0.4); fb.curtain(W2, 0, 4 * OS, OS, 'glass', 'frame', depth=0.16, parapet=0.3, mid=1.0, roof='pave')
        # white tower: dark glazed ground floor behind columns, eleven storeys above, a big curve toward the junction
        tx0, tx1, tz1, R = 19.0, 41.0, -15.0, 14.0; tz0 = north(19.0)
        TW = [(tx0, tz0), (tx1 - R, tz0)] + arc(tx1 - R, tz0 + R, R, -PI / 2, 0, 10)[1:] + [(tx1, tz1), (tx0, tz1)]
        TW = ccw(simplify(TW, 0.05))
        fb.prism(offset(TW, -1.8), 0, 3.7, 'glass'); fb.cap(TW, 3.6, 'render', up=False)
        with fb.detail(2):
            for P_, k_ in ((offset(TW, -0.5), 'render'), (offset(HD, -0.4), 'black')):
                for (p, t, n, corner) in fb._bays(P_, True, 5.4):
                    if p[1] < -19.0: fb.cyl(p[0], p[1], 0.32, 0, 3.6, k_, 8, top=False)
        Ht = fb.punched(TW, 3.6, 10, RS, 'render', 'glass', bay=4.4, win=3.7, sill=1.05, head=2.8, depth=0.35, top_band=1.3, base=0.95, jamb=2)
        fb.cap(offset(TW, -0.35), Ht - 0.8, 'roof'); fb.band(offset(TW, -0.35), TW, Ht - 0.8, Ht, 'render', inner=True, front=False, bottom=False)
        # bridge over the passage (fifth to eighth storey), black cladding
        BR = ccw([(hx1 - 0.6, north(hx1) + 7.5), (tx0 + 0.4, north(hx1) + 7.5), (tx0 + 0.4, north(hx1) + 15.0), (hx1 - 0.6, north(hx1) + 15.0)])
        yb = fb.punched(BR, 4 * OS, 4, OS, 'black', 'glass', bay=2.6, win=2.1, sill=0.95, head=2.95, depth=0.3, top_band=0.6, base=0.95, jamb=2)
        fb.cap(BR, 4 * OS, 'black', up=False); fb.cap(offset(BR, -0.05), yb, 'roof')
        # flats stepping down to the south: every storey a white plate with a glass rail, the taupe wall 1.7 m behind it
        for j in range(6):
            end = 43.0 - 9.6 * j; y = H0 + j * RS; ex = 36.4 if end > 19 else 38.7
            fb.punched(ccw([(24.0, tz1 - 0.1), (ex, tz1 - 0.1), (ex, end - 1.0), (24.0, end - 1.0)]), y - 0.2, 1, RS, 'clad', 'glass', bay=3.4, win=2.7, sill=0.25, head=2.65, depth=0.3, top_band=0.0, base=0.25, jamb=2)
            east = [(40.6, tz1 - 0.1), (40.6, 19.0), (38.1, 19.0), (39.1, end)] if end > 19 else [(40.6, tz1 - 0.1), (40.6, end)]
            fb.prism(ccw([(23.9, tz1 - 0.1)] + east + [(23.9, end)]), y + RS - 0.45, y + RS, 'render', top='roof' if j == 5 else 'pave', bottom='render')
            with fb.detail(2):
                line = east + [(23.9, end)]; fb.band(offset(line, -0.15, False), offset(line, -0.1, False), y + RS, y + RS + 1.05, 'rail', closed=False, inner=True, bottom=False)
            if j < 5:
                with fb.detail(1):                                              # planters on the terraces
                    for x_ in (26.0, 31.0, 36.0): fb.box(x_, x_ + 2.6, y + RS, y + RS + 0.75, end - 1.3, end - 0.5, 'hedge')
        line = [(42.0, tz1), (42.0, 19.0), (38.2, 19.2), (39.2, 42.9), (24.0, 43.6)]
        with fb.detail(2): fb.band(offset(line, -0.2, False), offset(line, -0.15, False), H0, H0 + 0.9, 'rail', closed=False, inner=True, bottom=False)
        # south wing along Nerudova: white render with ribbon windows
        SW = ccw([(-24.0, 30.0), (23.6, 30.0), (23.6, 43.6), (-23.9, 45.8)])
        Hw = fb.punched(SW, H0 - 0.5, 4, RS, 'render', 'glass', bay=3.0, win=2.5, sill=0.85, head=2.75, depth=0.3, top_band=0.7, base=0.5, jamb=2)
        fb.cap(offset(SW, -0.3), Hw - 0.5, 'roof'); fb.band(offset(SW, -0.3), SW, Hw - 0.5, Hw, 'render', inner=True, front=False, bottom=False)
        # the court on the podium deck: lawns between paved paths, hedges, two long roof lights
        yc = H0 - 0.15; dk = lambda x: north(x) + DEP + 1.6
        for x0_, x1_, z0_, z1_ in ((-37.5, -21.0, None, 0.5), (-37.5, -21.0, 3.5, 16.0), (-18.0, -2.0, None, -4.0), (1.0, 20.5, None, -7.5), (-18.0, 2.0, 8.0, 27.0), (5.0, 21.0, 8.0, 27.0)):
            Q = ccw([(x0_, dk(x0_) if z0_ is None else z0_), (x1_, dk(x1_) if z0_ is None else z0_), (x1_, z1_), (x0_, z1_)])
            fb.prism(Q, yc, yc + 0.35, 'render', top='green')
            with fb.detail(1):
                I = offset(Q, -0.5); J_ = offset(Q, -1.3); fb.band(J_, I, yc + 0.35, yc + 1.0, 'hedge', inner=True, bottom=False)
        with fb.detail(2):
            for x_ in (-17.0, 4.0): fb.box(x_, x_ + 14.0, yc, yc + 0.8, 0.0, 3.6, 'plant'); fb.box(x_ + 0.4, x_ + 13.6, yc + 0.8, yc + 1.15, 0.4, 3.2, 'rail')
            for (bx, bz, by, w, h) in ((-0.5, -29.0, yh - 0.9, 7.0, 2.6), (-3.5, -21.5, yh - 0.9, 3.0, 1.4), (24.0, -26.0, Ht - 0.8, 6.5, 2.8), (32.0, -16.0, Ht - 0.8, 3.5, 1.6), (-26.0, -24.0, 5 * OS, 8.0, 1.7), (-14.0, -26.5, 5 * OS, 5.0, 1.4), (-12, 34, Hw - 0.5, 5.0, 1.6), (8, 34, Hw - 0.5, 4.0, 1.4)):
                fb.box(bx, bx + w, by, by + h, bz, bz + 3.6, 'plant')
    tiles = {}
    if FULL:
        tiles['glass'] = dict(paths=fk.curtain_texture(WORK, 'glass', 1024, 10, 4, 1.35, OS, 0x6d90a6, 0x587b93, 0x2b3339, spandrel=0x3f5563, sp_h=0.55, mid=1.0, seed=21,
                                                       lit=0.4, var=0.1, rough=(0.05, 0.1), metal=0.3, blind_p=0.16, sky=(0xe6ecee, 0.8, 4), dark_p=0.12))
    VIEWS = {
        'corner': ((95, 3, -95), (10, 18, -10), 30),                     # like the developer's photo: from the tram junction north-east of the block
        'north': ((-70, 12, -130), (0, 12, 0), 34),
        'aerial': ((120, 120, 120), (0, 10, 0), 38),
        'west': ((-120, 55, -40), (0, 12, 0), 34),
        'game': ((250, 80, -250), (0, 15, 0), 30),
    }
    return fb, tiles, VIEWS, 1024

def _clip_to(P, C):
    """P clipped to the convex-ish outline C (clip by every edge of C; good enough for the near-convex lot)."""
    out = P
    for i in range(len(C)):
        a_, b_ = C[i], C[(i + 1) % len(C)]
        nx, nz = fk.normal_of(a_, b_)                                         # outward: keep the inner side
        out = clip(out, -nx, -nz, nx * a_[0] + nz * a_[1])
        if len(out) < 3: return out
    return out

fb, tiles, views, size = {'bck': build_bck, 'court': build_court, 'arena': build_arena, 'bck3': build_bck3}[WHICH]()
fk.assemble(WHICH, fb, os.path.join(OUT, f'{WHICH}.glb'), argv, size=size, tiles=tiles, views=views)

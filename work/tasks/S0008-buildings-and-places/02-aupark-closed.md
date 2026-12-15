# 02: Aupark without holes

**What to build:** Aupark is a closed building. The developer saw "very many holes in the building" on the Juzna trieda plot. Find every
place where one sees through a wall, roof or upper block, from street level, from the game camera and from above, by day and night and on
every LOD, and close it in the model script. The look of the facade stays.

**Blocked by:** None (can start immediately)

**Type:** fix
**Status:** done
**Model:** opus (3D model, `skyline-modeler`)

- [x] The holes are listed with their cause (missing face, inward face, transparent material, LOD decimation) in the comments
- [x] A check in the model script fails on open edges or inward faces of the shell
- [x] No hole on any LOD in shots from all four sides and above, day and night, before and after
- [x] Draw calls and file size do not grow by more than 10 %
- [x] `npm test` green, `check.mjs all` PASS High and Low

## Comments

**2026-12-15, causes (all in the model script; culling, materials and LOD switching in the game are fine: all materials are opaque and single-sided)**
1. Missing faces: walls of the taller blocks started at the height of the neighbour's parapet, but no parapet stands against a wall. A slot of 0.8 m (0.45 m on
   the terrace) ran along every roof step: dark blocks, white block, main roof, atrium, tower foot, terrace.
2. Missing faces: each ribbon window kept 0.6 / 1.2 / 1.5 m of wall at its ends, but that wall was never built. One saw through at every ribbon end.
3. Missing face: the dark block's wall behind the entrance hall started at 18.8 m, the canopy ends at about 16 m: a gap 17 m wide. The hall had no roof either.
4. Lost faces: two jambs back to back on the same points; the vertex merge of `fk.assemble` keeps one of them. Glass sheets crossed at the corners.
5. Missing undersides and ends: canopy beam, tower sign boxes, railing posts, fins, transoms, parapet ends; the atrium had no plinth.
6. LOD1 / LOD2: the dissolve straightened copings and soffits across slight bends of the facade (slits of centimetres), and LOD2 dropped boards, doors and roof plant
   but kept their baked black occlusion, which reads as a hole.
7. Export: 14 Draco bits round each material on its own grid, up to 17 mm on this model: sparkles along material borders. Now 18 bits.

Not holes, kept: the opening in the canopy (it is there in reality), the open space under the canopy, the glass ground floor (opaque).

**Check.** `scripts/blender/shellcheck.py`, used through `fk.assemble(..., shell={})`; also runs on a finished GLB and has a self test (closed block passes, five broken
ones fail). Old model: 2406 / 275 / 218 open edges and 786 / 209 / 162 faces seen from behind (LOD0 / 1 / 2, on the GLB, tolerance 30 mm). New: 0 and 0 on every LOD.
Galeria today (ticket 08): 3718 open edges in LOD0, so expect real work there.
In the game, `node tests/browser/s8-02-aupark.mjs --holes` counts pixels where a face is seen from behind, 23 cameras: 89678 / 91281 / 95876 before, 0 / 0 / 0 after. About
300 single pixels of 21 million remain (rounding where an edge ends on the middle of another).

**Numbers.** File 1162608 -> 1257068 bytes (+8.1 %). Triangles 12077 / 4894 / 1223 -> 12857 / 5135 / 1741. Draw calls of the model 6 -> 6 per LOD; whole plot 1089 -> 1091
High and 256 -> 254 Low (moving cars and people make the difference). At 2560x1440 DPR 2: p50 16.7 ms on High and Low.
Small visible changes: wall at the ribbon ends, glass meets at the shop corners without a pale jamb, the doors of the two dark glass prisms are visible (they were buried
in the leaning glass). Footprint, origin, canopy and lettering unchanged. No new references or assets.

**Checks.** `npm test` 723 passed. `check.mjs all`: High PASS, plot 1 High and Low PASS. Low on the default plot: first run FAIL on `flicker shadow ground` (0.26 %, limit
0.2 %), two repeats PASS (0.17 %, 0.18 %). Not from this ticket: Aupark is 540 m from that plot, and in a paired run the pose goes over the limit about as often with the old
model and with Aupark hidden (median 0.18 %). The limit was not changed; the pose itself needs its own fix.

Shots (not committed): `shots/02/{before,after}-h{13,18.5,23}-lod{0,1,2}-<camera>.png`, from `tests/browser/s8-02-aupark.mjs`.

# 06: Foreman character model (Blender)

**What to build:** an original builder character "Majster Fero" for the tutorial and story: stylised, friendly, helmet, hi-vis vest, work trousers,
boots, clipboard, moustache; rigged with clips idle, talk, point, wave, cheer, facepalm. Headless script `scripts/blender/foreman.py`, Draco GLB in
`assets/`, LOD0 <= 8k triangles, EEVEE portrait render (512x512 PNG) for the speech bubble.

**Blocked by:** None (can start immediately).

**Type:** feature
**Status:** done

- [x] GLB with the six clips, preview renders in Comments.
- [x] Portrait PNG.

## Comments
**2026-12-08 (skyline-modeler):** built by `scripts/blender/foreman.py` (headless, ~10 s:
`Blender -b --factory-startup -P scripts/blender/foreman.py -- assets/models/foreman.glb --portrait assets/ui/foreman.png [--previews <dir>]`).
- Files: `assets/models/foreman.glb` (224 KB, Draco, skinned, 6 clips), `assets/ui/foreman.png` (512x512 RGBA, transparent background, head and shoulders, 3/4 view, smiling).
- Character: original stocky foreman, 1.80 m to the helmet top, origin between the soles, facing +z (game frame). White foreman's hard hat with peak,
  three ribs and the game's stacked-blocks sticker; lime hi-vis vest with two silver bands, name badge; rolled-up blue shirt; navy trousers with knee pads,
  belt, tape measure; brown boots; bushy moustache with a smile under it; pencil behind the right ear; clipboard in the left hand.
- Nodes: `foreman` (armature root, 33 bones), `foreman_LOD0` (7978 triangles), `foreman_LOD1` (3342 triangles, fewer segments, no tiny details); both skinned
  to the one skin, one material `foreman` (vertex colours, no texture) = 1 draw call per visible LOD. Hide one LOD (e.g. LOD1 beyond ~25 m).
- Clips (glTF animations, 30 fps, every clip loops seamlessly, first key = last key): `idle` 4 s (breathing, look round, one blink), `talk` 2 s (mouth flaps, nods,
  right hand palm up), `point` 2 s (right index toward his front right, up), `wave` 2 s, `cheer` 1.33 s (fists up, hop), `facepalm` 2.5 s (palm over the eyes, head shakes).
- Bones for code: `head` (look-at), `hand.R` / `index.R` (pointing tip), `clipboard` (scale to 0 to hide it), `mouth` (scale z opens the mouth: 1 = resting smile,
  ~2.5 = wide open; usable for lip sync on top of a clip), `eye.L` / `eye.R` (scale z 0.1 = shut), `brow.L` / `brow.R` (move up/down).
- How to load: `js/assets.ts` `loadOne` returns only `g.scene` for `gltf`, which drops `g.animations`. The tutorial needs the clips: load it with the shared
  `GLTFLoader` (Draco already set) and keep `gltf.animations`, then `new THREE.AnimationMixer(gltf.scene)`, `mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations, 'idle')).play()`,
  crossfade between clips (`action.crossFadeTo`, 0.25 s), `mixer.update(dt)` every frame. Skinned meshes need `frustumCulled = false` or a bounding sphere update if the
  arms leave the bind box (cheer). Checked in three r160 (vendor) with DRACOLoader: all six clips play, skinning correct, 6 figures = 6 draw calls.
- Not wired into the game yet (tutorial ticket), so no in-game check/perf run here; no manifest entry added.
- References (Wikimedia Commons): https://commons.wikimedia.org/wiki/File:Warnweste_gelb.jpg (vest cut, bands),
  https://commons.wikimedia.org/wiki/File:White_Hard_hat_and_grey_gloves.jpg (white helmet ribs, peak, rim),
  https://commons.wikimedia.org/wiki/File:Road_Worker_in_Hokkaido_Japan.jpg (vest over a work shirt, helmet, trousers, boots),
  https://commons.wikimedia.org/wiki/File:Hard_Hat_Worker_HHW01.JPG (helmet on a stocky bearded man). References only, nothing copied, no external asset (CREDITS unchanged).
- Previews (not committed): /private/tmp/claude-501/s/486028549556/scratchpad/s6-06/final/ (clips_sheet.png, idle_*.png, face_*.png, lod1_q34.png, far.png, portrait.png),
  three.js check: /private/tmp/claude-501/s/486028549556/scratchpad/s6-06/three_clips.png.

# 04: Textures for the special blocks

**What to build:** Light, heavy and bouncy blocks get textures in the current style of the normal blocks, so each kind reads at a glance
from the game camera (light: pale, airy; heavy: dark, riveted; bouncy: rubbery accents), by day and night and on Low.

**Blocked by:** None (can start immediately)

**Type:** improve
**Status:** done

- [x] Made in the repo or from CC0 sources listed in `CREDITS.md`
- [x] Each kind tells apart from the others and from normal blocks in a grey-scale shot too
- [x] Shots day and night, High and Low, looked at; no extra draw calls on Low
- [x] `npm test` green, `check.mjs all` PASS High and Low

## Comments

- Added procedural 512×358 PBR facade textures (`specialFacade`: albedo + night emissive + linear bump map) and 256×256 custom roof textures (`specialRoofTex`: albedo + bump map) in `js/textures.ts` for `light`, `heavy`, and `bouncy` blocks, 100% original in the repo (no external assets).
  - **Light:** bright alabaster sunroom/pavilion (~85–95% luminance), tall floor-to-ceiling panoramic glass bays with slim white mullions and side louvres, pale 2×2 glass skylight roof, soft cool/warm airy night glow without bloom washout.
  - **Heavy:** dark gunmetal cast-steel industrial bunker (~30–42% luminance), bolted I-beam flanges with high-contrast metallic rivets, recessed X-gusset lower panels, narrow armored slit windows with warm furnace-orange night glow, riveted diamond-plate steel deck roof.
  - **Bouncy:** vibrant magenta elastomer block with thick dark treaded rubber bumpers, bold high-contrast diagonal chevron bands, rounded pill/capsule windows with white molded gaskets, cushioned bullseye landing-pad roof, rose-tinted night glow + corner reflectors.
- Wired `style` (`'light' | 'heavy' | 'bouncy'`) from `js/game.ts` into `makeBlockMesh` / `blockMaterial` (`js/entities.ts`) with per-kind roughness, metalness, bumpScale, and matching roof material (zero extra meshes or draw calls on High or Low). Updated `BTYPES.heavy.color` (`0x3a404c`) in `js/config.ts` to match the dark steel look in the HUD/Help swatch.
- Visually inspected all shots in `work/tasks/S0011-crane-and-blocks/shots/04/blocks-{high,low}-{day,night}.png`, `blocks-close-{day,night}.png`, and `blocks-greyscale-{close,game}.png`; tuned heavy steel shadow readability and night emissive luminance after initial inspection.

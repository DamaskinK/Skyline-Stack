# 02: Into the casino, and a slot that feels alive

**What to build:** The slot is found, not just typed. In the free camera on the Juzna trieda plot, the player flies to the casino-hotel
(S0008 03, opposite Aupark). Within about 100 m of the casino door the word `zeus` works; anywhere else it does nothing. Then the camera glides
to the casino door on Hlavna, the glass doors slide open, the camera passes through into a warm-lit inside, and the slot overlay fades in.
Esc reverses it: out through the doors, back to where the camera was.

The slot itself gets proper game feel, all of our own making (no assets, sounds, or exact effects copied from any existing slot):
- Spin: columns drop in one after another with a small bounce; symbols have a soft idle shimmer.
- Wins: winning symbols glow, pulse and burst into sparks; the amount of each win floats up from the cluster; the tumble drops the rest
  down with easing; the total counts up.
- Multipliers: Zeus raises his bolt, a lightning strike hits the orb, the orb's value flies to the total and multiplies it with a flash.
- Big wins (over 20x, 50x, 100x the bet): a full-screen banner "BIG WIN" / "MEGA WIN" / "EPIC WIN" with a coin shower and a fast count-up
  that a tap skips.
- Free spins: a temple-scatter animation, an intro banner "10 FREE SPINS", a counter, a summary at the end.
- Clear result after every spin: what won (symbol, count, amount), the multiplier sum, the spin total, and "No win" when nothing won.
- Sounds made in the game with Web Audio (no downloads): spin, reel stop, symbol burst, tumble, multiplier thunder, coin count-up, big win
  fanfare, button clicks. They follow the game's sound volume and mute setting.

**Blocked by:** 01, and S0008 03 (the casino model; merged into this branch)

**Type:** improve
**Status:** done

- [x] `zeus` opens the slot only in the free camera on Juzna trieda within about 100 m of the casino door; elsewhere it does nothing (no hint)
- [x] Door animation in and out, smooth, the doors of the model open (or a matching door pair placed on them), no camera through walls
- [x] All animations above, smooth at 60 fps on High and fine on Low and a phone; a "fast spin" toggle skips them
- [x] All sounds above, synthesised, follow volume and mute
- [x] Slot logic stays in the pure module with its tests; the game's physics random is untouched
- [x] Shots and a short frame series of: approach and door opening, a win with sparks, a multiplier strike, a big win banner, free spins intro, looked at
- [x] `npm test` green, `check.mjs all` PASS High and Low, `npm run build` works and all of it works in the built version

## Comments
- Casino entrance & reverse exit: `js/core/casino-trip.ts` (pure reach gate for `plotId === 'juzna'` in free camera within 100 m of the casino door, roof-clearing cubic Bezier glide `planGlide`, walk depth & sliding door timing; 5 Vitest tests in `tests/core/casino-trip.test.ts`), `js/casino-entry.ts` (clipping-plane doorway cutout on the casino model `DOOR_CLIP`, matching gold-framed double glass sliding doors visible from both sides, warm-lit casino hall with crimson/gold carpet, wall sconces, 10 lit slot cabinets and Zeus arch), `js/freecam.ts` (`FreeCam.drive` scripted driver + `blocked()` hull check), `js/landmarks/casinohotel.ts` (`DOOR`, `DOOR_CLIP`), `js/world.ts` (`renderer.localClippingEnabled = true`). Esc cleanly fades out the slot, walks out through the doors (which slide shut), and glides back to the exact starting FreeCam pose (0.000 m drift).
- Original slot polish & clear results: `js/core/zeus-slot.ts` extended with `winTier` (> 20x BIG WIN, > 50x MEGA WIN, > 100x EPIC WIN), `spinSummary` and `scatterCells` (19 Vitest tests in `tests/core/zeus-slot.test.ts`; physics RNG untouched). `js/zeus-fx.ts` (auto-sleeping 2D canvas FX: burst sparks, jagged branching lightning strike from Zeus's bolt to multiplier orbs, flying multiplier orb arc to the win total with flash, and spinning golden drachma coin shower). `js/zeus-slot-ui.ts`, `js/strings.ts`, `css/style.css` (staggered column drops with bounce, soft idle symbol shimmer, floating cluster win amounts, eased tumble drops, skippable full-screen BIG/MEGA/EPIC win banners, temple-scatter pulse + "10 FREE SPINS" intro banner + counter + end summary, per-spin result strip showing winning symbols/counts/amounts/multiplier/total or "No win", and a persisted Fast spin toggle).
- Synthesised Web Audio (`js/zeus-audio.ts`, zero downloads, routed through `Sfx.fx` so SFX volume and mute apply): button clicks, spin whoosh, staggered reel stops, ascending tumble win bursts, tumble clatter, multiplier thunder strike, orb fly & hit chimes, coin count-up ticks, BIG/MEGA/EPIC fanfares, scatter/free-end chords, and casino glide & sliding door sounds.
- Verification: `npx tsc --noEmit && npx vitest run` (65 files, 798 tests passed); `check.mjs all` High PASS (60 fps, 1122 draw calls <= 1143, 0 findings, 0 console errors) and Low PASS (60 fps, 262 draw calls <= 265, 0 findings, 0 console errors); `tests/browser/s14-02-casino.mjs` PASS on High, Low, phone portrait/landscape, and the built `dist/` bundle (`npm run build`, 1562 KB JS).
- Shots (not committed, inspected): `work/tasks/S0014-zeus-slot/shots/02/`.

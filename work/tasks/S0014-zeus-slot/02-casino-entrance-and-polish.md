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
**Status:** ready-for-agent

- [ ] `zeus` opens the slot only in the free camera on Juzna trieda within about 100 m of the casino door; elsewhere it does nothing (no hint)
- [ ] Door animation in and out, smooth, the doors of the model open (or a matching door pair placed on them), no camera through walls
- [ ] All animations above, smooth at 60 fps on High and fine on Low and a phone; a "fast spin" toggle skips them
- [ ] All sounds above, synthesised, follow volume and mute
- [ ] Slot logic stays in the pure module with its tests; the game's physics random is untouched
- [ ] Shots and a short frame series of: approach and door opening, a win with sparks, a multiplier strike, a big win banner, free spins intro, looked at
- [ ] `npm test` green, `check.mjs all` PASS High and Low, `npm run build` works and all of it works in the built version

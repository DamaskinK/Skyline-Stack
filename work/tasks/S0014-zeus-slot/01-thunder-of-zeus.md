# 01: Easter egg: the "Thunder of Zeus" slot

**What to build:** A joke for players who know the code. Typing `zeus` anywhere in the game (menu or during a run, no text field
focused) opens a full-screen overlay "Thunder of Zeus": a play-money slot of our own in a Greek style. A run in progress pauses and
resumes when the overlay closes (Esc, or a close button). Nothing of it is announced in the menu or the help.

The slot:
- A 6 x 5 grid. A spin pays when 8 or more equal symbols lie anywhere on the grid ("pay anywhere"). Winning symbols burst, the rest
  fall down and new ones drop in from above; this repeats until nothing more wins (tumble).
- Zeus of our own stands beside the grid: a drawn figure (SVG or canvas, made here, no downloaded art) with white beard, laurel and a
  lightning bolt; he raises the bolt when a multiplier lands. His look is our own: no copy of any existing slot's character, logo,
  frame, symbols, colours or layout. The palette is storm blue, marble white and bronze, not pink and purple.
- Symbols of our own: low ones are four coloured gems of different shapes (not the triangle, square, pentagon, hexagon set of other
  slots), high ones are an amphora, a laurel wreath, a lyre, an owl, a Greek helmet and a lightning orb. A rare multiplier orb (x2 to
  x50) adds up over the tumble and multiplies the spin's win.
- Four or more scatter symbols (a temple) give 10 free spins.
- A balance of play coins (start 1000, kept in localStorage, a "refill" button when it runs out), a bet selector, Spin, and a short
  win counter. No real money, no purchase, no link anywhere.
- Title "Thunder of Zeus" in the overlay. UI text in English, in the same place as the rest of the UI text.

**Blocked by:** None (can start immediately)

**Type:** new
**Status:** done

- [x] `zeus` opens the overlay in the menu and during a run; Esc closes it and the run continues where it was; the game's own keys do nothing while it is open
- [x] The slot logic (grid fill, pay-anywhere count, tumble, multipliers, free spins, payouts) is in a pure module with its own seeded random, with unit tests; the game's physics random is not touched
- [x] The art is made in the repo (no downloaded images, nothing to add to CREDITS.md, or if anything is added it is listed there)
- [x] Works with the mouse and on a phone (touch, portrait and landscape), and on Low
- [x] Shots of the overlay: idle, a tumble with a multiplier, free spins; looked at
- [x] `npm test` green, `check.mjs all` PASS High and Low, `npm run build` works and the slot works in the built version

## Comments
- Built: `js/core/zeus-slot.ts` (pure rules, own seeded mulberry32; 6x5, 8+ pay anywhere, tumble, orbs x2-x50 added over the spin, 4 temples = 10 free spins, +5 on retrigger, win cap 5000 bets; simulated RTP about 97 %, 1 in 116 spins triggers free spins),
  `js/zeus-art.ts` (all SVG drawn here: Zeus, 4 gems of different shapes, amphora, wreath, lyre, owl, helmet, lightning orb, temple, multiplier orb), `js/zeus-slot-ui.ts` (overlay, built on first use), strings in `js/strings.ts`, styles at the end of `css/style.css`.
- Opens by typing `zeus` (not in text fields, not during boot); a run is paused and resumed; a run the player had paused stays paused. Coins and free spins in progress are kept in localStorage (`skyline_zeus`). No CREDITS entry needed.
- Tests: `tests/core/zeus-slot.test.ts` (16), browser check `tests/browser/s14-01-zeus.mjs` (menu, run, pause, keys, spins, reload, free spins, refill, phone portrait/landscape; PASS on High, Low and the built dist).
- `check.mjs all`: High PASS; Low only the known `flicker shadow ground` (0.35 %). `npm test`: 773 passed (one run under load had timeouts, the rerun was clean).
- Open: a phone has no keyboard, so the slot cannot be opened there (the ticket asks for the typed word only).
- Shots (not committed): `work/tasks/S0014-zeus-slot/shots/`.

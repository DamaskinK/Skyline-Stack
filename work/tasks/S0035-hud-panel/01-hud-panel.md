# S0035 01: The power buttons are as wide as the bars

**Type:** feature
**Status:** done

The developer (2026-12-22): the Anchor and Steady buttons of the HUD panel should have the same size as the Stability and Slow-mo bars, so the panel looks better.

- [x] Buttons, bars, hint and block type share one column: 160 px on desktop, tablet and phone landscape, the bar's width (109.5 px at 360 and 390 px) on phones
- [x] No text cut, no empty line when hints are off
- [x] On a phone on its side the panel no longer covers the target line (hint and block type are hidden there)
- [x] `tests/browser/s35-hud-panel.mjs` checks the edges at five screen sizes

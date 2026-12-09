# 20: Weather change notice is back

**What to build:** Developer: "bring back the notice when the weather changes." A card/banner (`#wxCard` in js/ui.ts) used to announce a weather change a floor ahead and when it starts. Find why it no longer shows and restore it for every change; text in js/strings.ts.

**Blocked by:** None

**Type:** bugfix
**Status:** done

- [x] Screenshot of the notice before and at a change on two plots.
- [x] Test or browser check that a change shows the notice.

## Comments
**Cause.** The card was never switched off: `Run.step` emits `weather` at every change and `ui.weather` shows `#wxCard` (checked in the browser: the card is visible, `hidden` false). It sat at `top: 28%`, the same spot as the landing popups (`.pop`, `top: 36%`). A change always starts on the landing that adds the floor, so the "Perfect"/"Good" popup was drawn over the card and hid its title; with hints off the card is only a small icon. There was also no notice a floor ahead, only the small "Rain in N fl" HUD line.
**Fix.** New core event `weatherAhead` (`{ at, kind }`), emitted once per change when the tower is one floor below it (levels, Endless loops and the plain global cycle; deterministic). `ui.weather(ph, ahead)` shows the card in two forms: ahead (smaller, line from `S.wxAhead[kind]` such as "Clouds coming in", small line "Next floor", 2.6 s) and at the change (weather name and hint, 3.2 s). The card moved to `top: 150px`, under the floor counter and combo line, clear of the hanging block and the popups. Ticket 13 reuses it: a new weather kind needs one `S.wxAhead` line (`js/strings.ts`) and its icon; the events come from the weather table.
**Checks.** `npm test` green (3 new tests in `tests/core/run.test.ts`: ahead and now events per change, determinism, the Endless cycle). `node tests/browser/s6-20.mjs --app http://localhost:8005` plays Terasa and Juzna with clear, rain at floor 4, fog at floor 7 and asserts both notices at both changes (PASS). Screenshots (not in git): `/private/tmp/claude-501/s/792968016112/scratchpad/s6-20/{terasa,juzna}-{ahead,start}.png`.

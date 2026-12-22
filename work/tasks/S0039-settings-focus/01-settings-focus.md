# S0039 01: Settings selection and focus

**Type:** task
**Status:** done

The developer: selecting buttons in Settings looks crooked (a cyan frame cut by the neighbours), and the frame stays when the cursor leaves.

Cause: `js/ui.ts` gave keyboard focus on `pointerenter`, and the `:focus-visible` outline sat 2 px outside buttons that overlap by 2 px.

## Acceptance criteria
- [x] Mouse: hover has its own calm style on the button under the cursor only, nothing stays after it leaves, no frame after a click.
- [x] Keyboard: a mark inside the control, equally thick, not covered; gone when the mouse moves; arrows continue from the pointed control.
- [x] Chosen, hovered and focused differ in every combination; no control shifts; rows have even borders.
- [x] Settings: slider fill and focus, equal Replay/Reset widths; the same rule on title, new game, high scores, pause and its question.
- [x] Touch: no sticky hover, no mark after a tap.
- [x] English, Slovak and Russian still fit.

## Comments
- On a phone the slider number had wrapped onto its own line; the name now stands above the slider and its number.
- `body.ptr` (mouse) and `body.kbd` (keys) are set in `js/ui.ts`; touch clears both. Hover moves no focus.
- The first arrow after the mouse only shows the mark; Enter or Space after the mouse press the button that is still under the cursor.
- Up and down now leave a slider (left and right change it); before, the arrows were stuck on it.
- The title, pause and menu items keep their ">" marker: still under the mouse, moving and underlined for the keys.
- The game has no tabbed screen today; the `.tabs` styles follow the same rule.
- Check: `tests/browser/s39-settings-focus.mjs`. `s24-pause-confirm.mjs` now expects that hover does not move the focus.
- Result screen not shot; its question and buttons use the same classes as the pause question.

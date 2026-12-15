# 03: Fero's story

**What to build:** A short prologue before the first plot, a briefing of 3-5 lines when each plot opens, and an epilogue at the cathedral
before the credits, in Fero's dialogue boxes. Skippable, works with keyboard and touch, lines in the string table. The existing flight
subtitles and finale lines stay unless they now repeat the briefing.

**Blocked by:** 01

**Type:** new
**Status:** done

Draft lines (the developer approves or edits them; build with these):

Prologue
- Morning! I'm Fero, foreman of the Kosice crew. You must be the new crane operator.
- Five plots across the city are waiting for new towers. We start small and finish under the cathedral.
- Drop each floor straight onto the last. Clean drops make tall, steady towers. Ready?

Terasa
- First job: Terasa, one of the big panel estates built in the west of Kosice in the 1960s.
- People here need flats. Give them a solid block of 12 floors.

Business centre
- The Terasa block passed inspection on the first try. The office in town noticed.
- So the next contract is yours: an office tower in the business centre, south of the old town.
- Glass neighbours everywhere. 14 floors, and keep it straight.

Kulturpark
- Two jobs, two happy clients. Not bad for a new operator!
- Kulturpark was an army barracks. For 2013, when Kosice was European Capital of Culture, it became a park for art and concerts.
- They want a hotel next to it, 16 floors. Careful: no more than two blocks lost.

Juzna trieda
- The hotel is open, and the guests love the view.
- Now Juzna trieda, by the Liberators' Square monument and Aupark. Busy roads, buses on both sides, and the wind gets stronger.
- 20 floors of panel flats. Take your time with each drop.

Cathedral square
- This is the big one. The city wants a tower near St Elisabeth, the largest church in Slovakia.
- She has stood here since the 14th and 15th centuries, so our tower must be worthy of her.
- 22 floors, and at least a third of the drops perfect. The whole crew is watching.

Epilogue (at the cathedral, before the finale lines and credits)
- Five towers, from the panel blocks of Terasa to the heart of the old town.
- When I started, I laid panels myself. Today you built a skyline.

- [x] Prologue once before the first plot (again from the menu on request), briefing at each plot start, epilogue before the finale
- [x] Skippable; keyboard and touch; no overlap with the tutorial on Terasa (tutorial first, briefing after, or merged: report which)
- [x] Every fact line checked against a source (listed in the comments)
- [x] Shots of each screen, looked at; `npm test` green, `check.mjs all` PASS High and Low

## Comments
Built: `js/core/story.ts` (prologueDue, epilogueDue, startLine no longer yields to the tutorial), `js/story-ui.ts` (one multi-line dialogue player: Next / Space / tap, Skip), `js/strings.ts` (prologue, briefings, epilogue as arrays), `js/ui.ts`, `js/tutorial-ui.ts`.
- Prologue (3 lines) once, joined to the Terasa briefing on the first Terasa run; "Replay" in settings clears it. Briefing 2-3 lines per plot, once. Epilogue (2 lines) on the result screen of the first won cathedral run, then the finale and credits; its Skip skips only the epilogue. "Skip story" skips everything else.
- Tutorial: merged order is story first, tutorial after (reported choice). The tutorial welcome after the story is the new short line "Now the controls. I'll show you how to stack a tower. It won't take long." (glue line, not in the draft). Without the story (webdriver, ?story=0, seen) the old welcome stays.
- Finale line 1 ("We did it! Look: five towers...") removed from the finale and the Christmas finale: it repeated the epilogue. Flight subtitles and end-of-plot lines unchanged. Christmas briefings are one line each (unchanged text).
- Draft lines changed after the fact check (developer to approve): Business centre "passed inspection on the first try" -> "passed inspection" (a briefing can follow retries); Kulturpark "no more than two blocks lost" -> "no more than two lives lost" (the rule counts lives, maxLivesLost 2); Cathedral "since the 14th and 15th centuries" -> "since the 14th century" (built 1378/1380 to 1508); "at least a third of the drops perfect" -> "at least 30 percent" (minPerfectShare 0.3).
- Fact sources: Terasa/Kosice-Zapad, estates begun late 1950s-60s, borough opened 1962 (Wikipedia, Kosice-Zapad); Kulturpark former barracks, ECoC 2013 project, opened 2 Sep 2013, exhibitions and concerts (Slovak Spectator, visitkosice.org, archiweb); St Elisabeth largest church in Slovakia, begun 1378/1380, Gothic (Wikipedia, slovakia.travel); Liberators' Square memorial and Aupark: CREDITS.md rows; plot sites, types, targets, wind and rules: `js/levels.ts`. Open: "buses on both sides" and Terasa as a 1960s estate are not independently sourced.
- Checks: `npm test` 732 passed; `check.mjs all` PASS High and Low; `s6-08-story.mjs` PASS desktop and phone (375x812; updated for the new order, prologue, 3-line briefings, epilogue). On the phone the dialogue box is small and sits over the right HUD panel, as the existing story box always did; not changed.

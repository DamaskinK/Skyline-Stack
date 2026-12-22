# S0034 03: Documentation after S0033, S0038, S0039 and S0040

**Type:** docs
**Status:** done

Texts only; the shots, counts and PDFs stay in step 2 of ticket 02, after the merge of S0041.

- [x] User manual: mouse mark and keyboard frame, what the draw distance decides, limitations (the city beyond the plot, long queues, no Web Audio)
- [x] System manual: crossing line, pavement ends, one owner of the ground (3.1.6); draw range table with the two-pixel rule, street furniture, batch texture of Low (3.1.7); walkers (3.1.8); module table; order of the two data scripts (4.4); limitations (6.1)
- [x] Source texts: listings refreshed, new listing 8.5 (line of a crossing); module diagram drawn again and looked at
- [x] `README.md` and `docs/BRIEF.md` name the three languages

## Comments

- System manual: table 2 (draw distances) is new, the later tables moved by one, so the weather sound is now table 3 (ticket 02 still calls it table 2). The formulas keep their numbers.
- Chapter 4.4 had the two data scripts in the old order; since S0033 the tiles come first, then the patches of the plots.
- Taken from the tickets, not measured again: draw calls on Low (at most 261, before 396), queues of 120 s or more (8 and 5 of 120 runs), flicker check 1.0 to 1.7 %, 74 pavements that end on a lawn in the tiles (S0033, not counted again after S0040).
- `npm test`: 97 files, 1132 tests pass. HTML well formed, every figure reference has its figure, no table or listing wider than the page. The seven pictures of step 2 are still missing.

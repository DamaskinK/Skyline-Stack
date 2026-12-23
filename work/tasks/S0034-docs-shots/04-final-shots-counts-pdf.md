# S0034 04: Final screenshots, counts and PDFs

**Type:** docs
**Status:** done

- [x] S0041 in the texts: yards of the landmarks, borders of the tiles, common draw calls in the finale; left open there: the footways of the tiles on Low
- [x] All screenshots taken again from main e3394d2 with `tests/browser/s18-doc-shots.mjs`, each one looked at; diagrams drawn again
- [x] Counts and final measurements in the manuals, the source texts and `docs/CODEBASE.md` (system manual, table 8)
- [x] `tests/browser/s36-sound.mjs`: equal to table 3 of the system manual
- [x] `npm run docs:pdf`, every page looked at

## Comments

- PDFs: user manual 34 pages, system manual 36, source texts 31. 196 TypeScript files, about 39 thousand lines, 97 test files with 1133 tests.
- `s18-doc-shots.mjs`: muted browser, set volumes, a loader picture before the fade, the whole About block, later moments of the finales; the bot no longer stops at the language scene.
- Layout: heights of the figures chosen so that no page inside a chapter ends half empty; the contents and the list of figures fit on one page each; the diagram of `Run.step` has two columns.
- Corrected while looking at the pages: what **Skip** and **Skip story** do, the text of the loading screen, the file counts of table 1 in the source texts, a label of the streaming diagram.
- Open: the name of the teacher (`[doplniť meno vyučujúceho]`), no phone was measured, the flicker check stays over its 1 % limit in some views, on Low the footways of the tiles have no paving and no winter snow. All of it is stated in the documents.

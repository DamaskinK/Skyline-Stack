# 01: Semester-project documentation for the course Pocitacova grafika

**Type:** docs
**Status:** done
**Source:** developer, 2026-12-21: the documentation of the semester project, following the course instructions
("Pokyny na vypracovanie semestralnych zadani") and the example of another student's documentation.

## What to build
- [x] Three separate documents in Slovak, each with its own title page (the form of the instructions' sample) and its own page numbering:
      `docs/dokumentacia/pouzivatelska-prirucka.html` (outline A), `systemova-prirucka.html` (outline B), `zdrojove-texty.html` (part C).
- [x] Screenshots taken from the running game (High quality, 1280x720 or larger), numbered and captioned, in `docs/dokumentacia/img/`.
- [x] Diagrams (use case, module dependencies, game loop, physics step, traffic step, a turn, streaming of the city corridor) as SVG.
- [x] Every number, file name, command and feature in the documents checked against the code.
- [x] The game shows the About information the instructions require (author, department, faculty, university, course, school year), with a core test.
- [x] Short English header comments (author, version, date, purpose) on the main source files, comments only.
- [x] `scripts/build-docs.mjs` renders the three HTML files to A4 PDFs with page numbers in the footer (none on the title page); `npm run docs:pdf`.
- [x] The PDFs are committed and read back page by page.

The teacher's name is a placeholder until the developer gives it.

## Comments
- Built: user manual (34 pages, 35 figures), system manual (29 pages, 9 figures, 17 numbered formulas, 27 references), source texts (30 pages,
  14 listings copied from the files by `scripts/docs-listings.mjs`). `npm run docs:pdf` refreshes the listings and builds the three PDFs;
  `scripts/docs-diagrams.mjs` draws the SVG diagrams, `tests/browser/s18-doc-shots.mjs <scene>` takes the screenshots.
- Game: the About block on How to play and in the credits (`js/strings.ts`, `tests/core/about.test.ts`). Header comments in 38 source files (304 added lines, none removed).
- Checks: `npm test` 76 files, 910 tests passed; `check.mjs all --quality high` PASS, no console errors. `--quality low` was not run: no rendering change.
- Every PDF page was looked at in reduced size. The read-back found one false claim (fireworks in the regular finale; only the Christmas finale has them), corrected.
- Open: the teacher's name on the three title pages; performance on phones is not measured (the documents say so).
- The documents describe this branch. After the merges of the Aupark buildings, special blocks, blizzard and finale, retake the shots and check the
  sentences about them (blocks 4.1.11, weather 4.1.13, finale 4.1.16 of the user manual; 3.1.9 of the system manual).

# 01: Semester-project documentation for the course Pocitacova grafika

**Type:** docs
**Status:** claimed
**Source:** developer, 2026-12-21: the documentation of the semester project, following the course instructions
("Pokyny na vypracovanie semestralnych zadani") and the example of another student's documentation.

## What to build
- [ ] Three separate documents in Slovak, each with its own title page (the form of the instructions' sample) and its own page numbering:
      `docs/dokumentacia/pouzivatelska-prirucka.html` (outline A), `systemova-prirucka.html` (outline B), `zdrojove-texty.html` (part C).
- [ ] Screenshots taken from the running game (High quality, 1280x720 or larger), numbered and captioned, in `docs/dokumentacia/img/`.
- [ ] Diagrams (use case, module dependencies, game loop, physics step, traffic step, a turn, streaming of the city corridor) as SVG.
- [ ] Every number, file name, command and feature in the documents checked against the code.
- [ ] The game shows the About information the instructions require (author, department, faculty, university, course, school year), with a core test.
- [ ] Short English header comments (author, version, date, purpose) on the main source files, comments only.
- [ ] `scripts/build-docs.mjs` renders the three HTML files to A4 PDFs with page numbers in the footer (none on the title page); `npm run docs:pdf`.
- [ ] The PDFs are committed and read back page by page.

The teacher's name is a placeholder until the developer gives it.

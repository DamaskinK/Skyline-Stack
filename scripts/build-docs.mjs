// S0018: renders the semester-project documentation (docs/dokumentacia/*.html) to A4 PDFs next to them.
//   node scripts/build-docs.mjs [name ...]      (npm run docs:pdf; default: all three documents)
// Page numbers are CSS page-margin boxes (docs/dokumentacia/doc.css: none on the title page). The contents and the list of figures get their
// page numbers in two passes: the first PDF is read back for the page of every named destination (Chrome writes one per element id that a
// link points to), the numbers are written into the `[data-page="id"]` elements, and the PDF is rendered again.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const DIR = resolve('docs/dokumentacia');
const DOCS = ['pouzivatelska-prirucka', 'systemova-prirucka', 'zdrojove-texty'];
const names = process.argv.slice(2).length ? process.argv.slice(2) : DOCS;

/** Page number (1-based) of every named destination of a PDF written by Chrome (plain objects, no object streams). */
function destPages(file) {
  const s = readFileSync(file, 'latin1');
  const obj = (n) => { const m = new RegExp(`(?:^|\\n)${n} 0 obj\\s*([\\s\\S]*?)endobj`).exec(s); return m ? m[1] : ''; };
  const catalog = /\/Type \/Catalog[\s\S]*?>>\s*endobj/.exec(s)?.[0] ?? '';
  const pagesRef = /\/Pages (\d+) 0 R/.exec(catalog)?.[1], destsRef = /\/Dests (\d+) 0 R/.exec(catalog)?.[1];
  const order = [];
  const walk = (n) => { const o = obj(n); if (/\/Type \/Pages/.test(o)) for (const k of (/\/Kids \[([^\]]*)\]/.exec(o)?.[1] ?? '').matchAll(/(\d+) 0 R/g)) walk(k[1]); else order.push(n); };
  if (pagesRef) walk(pagesRef);
  const out = {};
  if (destsRef) for (const m of obj(destsRef).matchAll(/\/([^\s/[]+)\s*\[(\d+) 0 R/g)) out[decodeURIComponent(m[1].replace(/#([0-9a-f]{2})/gi, '%$1'))] = order.indexOf(m[2]) + 1;
  return { pages: order.length, dests: out };
}

const browser = await chromium.launch({ channel: 'chrome' });
for (const name of names) {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(join(DIR, `${name}.html`)).href, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const pdf = join(DIR, `${name}.pdf`), opts = { path: pdf, preferCSSPageSize: true, printBackground: true, outline: true, tagged: true };
  let info = { pages: 0, dests: {} };
  for (let pass = 0; pass < 3; pass++) {
    await page.pdf(opts);
    const next = destPages(pdf);
    const same = next.pages === info.pages && JSON.stringify(next.dests) === JSON.stringify(info.dests);
    info = next;
    if (same) break;
    await page.evaluate((d) => { for (const el of document.querySelectorAll('[data-page]')) el.textContent = d[el.dataset.page] ?? '?'; }, info.dests);
  }
  const missing = await page.evaluate(() => [...document.querySelectorAll('[data-page]')].filter((e) => e.textContent === '?').map((e) => e.dataset.page));
  console.log(`${name}.pdf: ${info.pages} pages${missing.length ? `, no page for ${missing.join(', ')}` : ''}`);
  await page.close();
}
await browser.close();

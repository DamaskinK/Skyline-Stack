// S0018: writes the listings of the key modules into docs/dokumentacia/zdrojove-texty.html, so the printed source is the source that runs.
//   node scripts/docs-listings.mjs
// Every <pre class="listing" data-src="file" [data-from="regex" [data-to="regex"]]> of the page is filled with that file, or with the part that
// starts at the first line matching data-from and ends at the first later line matching data-to (default: a line that is "}" or "  }", the end of the block).
// Line numbers are those of the file.
import { readFileSync, writeFileSync } from 'node:fs';

const PAGE = 'docs/dokumentacia/zdrojove-texty.html';
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
let n = 0;
const html = readFileSync(PAGE, 'utf8').replace(/<pre class="listing src"([^>]*)>[\s\S]*?<\/pre>/g, (_, attrs) => {
  const at = (k) => { const m = new RegExp(`data-${k}="([^"]*)"`).exec(attrs); return m ? unesc(m[1]) : null; };
  const file = at('src'), lines = readFileSync(file, 'utf8').replace(/\n$/, '').split('\n');
  let a = 0, b = lines.length - 1;
  if (at('from')) {
    a = lines.findIndex((l) => new RegExp(at('from')).test(l));
    if (a < 0) throw new Error(`${file}: no line matches ${at('from')}`);
    const indent = /^ */.exec(lines[a])[0], end = at('to') ? new RegExp(at('to')) : new RegExp(`^${indent}\\}[;,]?$`);
    b = lines.findIndex((l, i) => i >= a && end.test(l));
    if (b < 0) throw new Error(`${file}: no end after ${at('from')}`);
    while (a > 0 && /^\s*(\/\/|\/\*\*|\*)/.test(lines[a - 1])) a--;      // the comment above belongs to it
  }
  n++;
  const body = lines.slice(a, b + 1).map((l, i) => `<span class="ln">${a + i + 1}</span>${/^\s*(\/\/|\/?\*)/.test(l) ? `<span class="c">${esc(l)}</span>` : esc(l)}`);
  return `<pre class="listing src"${attrs}>${body.map((l) => `<span class="row">${l}</span>`).join('')}</pre>`;
});
writeFileSync(PAGE, html);
console.log(`${PAGE}: ${n} listings`);

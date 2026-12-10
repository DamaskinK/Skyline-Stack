// S0006 44: put a game shot and the satellite reference side by side (local files only).
// Usage: node tests/browser/s6-44-compare.mjs <game.png> <satellite.webp> <out.png>
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
const [a, b, out] = process.argv.slice(2);
const uri = (f, m) => `data:${m};base64,${readFileSync(f).toString('base64')}`;
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
const page = await browser.newPage();
const url = await page.evaluate(async ([ga, sa]) => {
  const load = (s) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = s; });
  const [g, s] = await Promise.all([load(ga), load(sa)]);
  const H = 900, wg = Math.round(g.width * H / g.height), ws = Math.round(s.width * H / s.height), c = document.createElement('canvas'); c.width = wg + ws + 8; c.height = H;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, H); x.drawImage(g, 0, 0, wg, H); x.drawImage(s, wg + 8, 0, ws, H);
  return c.toDataURL('image/png');
}, [uri(a, 'image/png'), uri(b, 'image/webp')]);
writeFileSync(out, Buffer.from(url.split(',')[1], 'base64')); await browser.close();

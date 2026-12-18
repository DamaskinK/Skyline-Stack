// Renders assets/icons/icon.svg into the PNG icons of the web app manifest (PWA). Usage: node scripts/make-icons.mjs
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const dir = process.argv[2] || "assets/icons", svg = readFileSync(dir + '/icon.svg', 'utf8');
const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
const p = await b.newPage();
// size, inset (maskable icons keep the art inside the 80 % safe circle)
for (const [name, size, pad] of [['icon-192.png',192,0],['icon-512.png',512,0],['maskable-512.png',512,0.1],['apple-touch-icon.png',180,0],['favicon-32.png',32,0]]) {
  await p.setViewportSize({ width: size, height: size });
  const inner = Math.round(size * (1 - 2 * pad));
  const url = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
  await p.setContent(`<html><body style="margin:0;overflow:hidden;background:#141c3f;width:${size}px;height:${size}px;position:relative"><img src="${url}" style="display:block;position:absolute;left:${(size - inner) / 2}px;top:${(size - inner) / 2}px;width:${inner}px;height:${inner}px"></body></html>`);
  await p.waitForFunction(() => document.images[0].complete);
  await p.screenshot({ path: `${dir}/${name}`, omitBackground: false });
}
await b.close();

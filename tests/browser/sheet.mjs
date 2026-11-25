// Contact sheet: node tests/browser/sheet.mjs out.png in1.png in2.png ... (2 columns, half size)
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
const [out, ...ins] = process.argv.slice(2);
const b = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }), p = await b.newPage();
const urls = ins.map((f) => 'data:image/png;base64,' + readFileSync(f).toString('base64'));
const r = await p.evaluate(async (urls) => {
  const imgs = await Promise.all(urls.map((u) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = u; })));
  const w = imgs[0].width / 2, h = imgs[0].height / 2, c = document.createElement('canvas'); c.width = w * 2; c.height = h * Math.ceil(imgs.length / 2);
  const g = c.getContext('2d'); imgs.forEach((i, k) => g.drawImage(i, (k % 2) * w, Math.floor(k / 2) * h, w, h)); return c.toDataURL('image/png');
}, urls);
writeFileSync(out, Buffer.from(r.split(',')[1], 'base64')); await b.close();

import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
const [out, cols, ...files] = process.argv.slice(2), C = +cols;
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const imgs = files.map((f) => 'data:image/png;base64,' + readFileSync(f).toString('base64'));
const url = await page.evaluate(async ({ imgs, C, names }) => {
  const W = 640, H = 360, rows = Math.ceil(imgs.length / C), cv = document.createElement('canvas'); cv.width = W * C; cv.height = H * rows; const g = cv.getContext('2d');
  for (let i = 0; i < imgs.length; i++) { const im = new Image(); im.src = imgs[i]; await im.decode(); const x = (i % C) * W, y = Math.floor(i / C) * H; g.drawImage(im, x, y, W, H); g.fillStyle = '#000a'; g.fillRect(x, y, 330, 22); g.fillStyle = '#fff'; g.font = '14px sans-serif'; g.fillText(names[i], x + 6, y + 16); }
  return cv.toDataURL('image/png');
}, { imgs, C, names: files.map((f) => f.split('/').pop()) });
writeFileSync(out, Buffer.from(url.split(',')[1], 'base64')); await browser.close();

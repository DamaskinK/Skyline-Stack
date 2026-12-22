// S0036: one weather fades into the next, eight times: the brightness of the picture is read every frame, and no two frames may differ by more than 3 of 255 (lightning
// apart). With --out DIR it also saves six shots of each fade.
//   node tests/browser/s36-fade.mjs [--app URL] [--quality high|low] [--out DIR]
import { chromium } from 'playwright';
import { existsSync, mkdirSync } from 'node:fs';
const args = process.argv.slice(2), opt = (k, d) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1] : d);
const app = opt('app', 'http://localhost:8000'), out = opt('out', ''), chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', fails = [];
if (out) mkdirSync(out, { recursive: true });
const b = await chromium.launch({ headless: true, executablePath: process.env.PW_PATH || (existsSync(chrome) ? chrome : undefined), args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
await p.addInitScript((q) => { try { localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false })); } catch { /* ignore */ } }, opt('quality', 'high'));
await p.goto(`${app}/?tutorial=0&story=0&xmas=0`); await p.waitForFunction(() => document.getElementById('boot')?.hidden, null, { timeout: 120000 });
await p.evaluate(async () => { window.__debug.loadPlot(0, 'kosice'); const id = (await import('/js/levels.js')).cityById('kosice').district.plots[0].id; window.__game.startCustom({ location: id, weather: 'partly', target: null }); document.querySelectorAll('.screen').forEach((e) => { e.hidden = true; }); window.__weather.set('partly'); });
await p.waitForTimeout(4000);
await p.evaluate(() => {
  const c = document.createElement('canvas'); c.width = 48; c.height = 27; const g = c.getContext('2d', { willReadFrequently: true }), cv = [...document.querySelectorAll('canvas')].sort((x, y) => y.width - x.width)[0]; window.__lum = [];
  const f = () => { g.drawImage(cv, 0, 0, 48, 27); const d = g.getImageData(0, 0, 48, 27).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; window.__lum.push([s / (d.length / 4) / 3, window.__wxSky.flash + window.__game.flashV]); requestAnimationFrame(f); }; requestAnimationFrame(f);
});
let last = 'partly';
for (const k of ['rain', 'storm', 'fog', 'snow', 'clear', 'overcast', 'drizzle', 'partly']) {
  await p.evaluate((kind) => { window.__lum.length = 0; window.__weather.fade(kind); }, k);
  for (let i = 0; i < 6; i++) { await p.waitForTimeout(500); if (out) await p.screenshot({ path: `${out}/fade-${last}-${k}-${i}.png` }); }
  await p.waitForTimeout(2500);
  const r = await p.evaluate(() => { const L = window.__lum; let m = 0; for (let i = 1; i < L.length; i++) if (!L[i][1] && !L[i - 1][1]) m = Math.max(m, Math.abs(L[i][0] - L[i - 1][0])); return { n: L.length, step: m, from: L[1][0], to: L[L.length - 1][0] }; }), ok = r.step < 3;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${last} -> ${k}: ${r.n} frames, brightness ${r.from.toFixed(0)} -> ${r.to.toFixed(0)}, biggest step ${r.step.toFixed(2)} of 255`); if (!ok) fails.push(k); last = k;
}
await b.close(); process.exit(fails.length ? 1 : 0);

// S0042: makes the shipped pictures of the plot loader (assets/ui/stills): every plot of both cities, normal and Christmas, taken by the game's own
// js/plot-stills.ts from the view in which building starts. Run it again when a plot looks different. Usage: node scripts/plot-stills.mjs [--app http://localhost:8000] [--quality high]
import { chromium } from 'playwright';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
const args = process.argv.slice(2), opt = (k, d) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1] : d);
const app = opt('app', 'http://localhost:8000'), out = 'assets/ui/stills', chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'; mkdirSync(out, { recursive: true });
const PLOTS = { kosice: ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral'], newtown: ['edge', 'park-row', 'outer-ring', 'inner-ring', 'plaza'] };
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio'] });
async function season(xmas) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }), page = await ctx.newPage(); page.on('pageerror', (e) => console.log('page error', e.message));
  await page.addInitScript(({ P, q }) => {
    const plots = (ids) => ({ opened: true, goalReached: true, plots: Object.fromEntries(ids.map((id) => [id, { stars: 3, bestHeight: 20, residents: 200, counted: true }])) });
    localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, muted: true }));
    localStorage.setItem('skyline_district_v1', JSON.stringify({ v: 2, cities: { kosice: plots(P.kosice), newtown: plots(P.newtown) } }));
  }, { P: PLOTS, q: opt('quality', 'high') });
  for (const [city, ids] of Object.entries(PLOTS)) for (const id of ids) {
    await page.goto(`${app}/?tutorial=0&story=0&xmas=${+xmas}`); await page.waitForFunction(() => window.__game && document.getElementById('boot')?.hidden, null, { timeout: 90000 });
    await page.evaluate((c) => { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector(`[data-district="${c}"]`).click(), 120); }, city);
    await page.waitForSelector(`[data-play="${id}"]`, { timeout: 8000 });
    const key = `skyline_still_v2_${xmas ? 'xmas' : 'normal'}_${id}`;
    await page.evaluate(({ p }) => document.querySelector(`[data-play="${p}"]`).click(), { p: id });
    await page.waitForFunction(() => window.__game.intro, null, { timeout: 60000 }); await page.waitForTimeout(1500);
    await page.keyboard.press('Space'); await page.waitForFunction(() => !window.__game.intro && window.__game.state === 'play', null, { timeout: 30000 }); await page.waitForTimeout(3500);       // the camera comes to rest
    await page.evaluate(async ({ k, p }) => { localStorage.removeItem(k); (await import('/js/plot-stills.js')).Stills.request(p); }, { k: key, p: id });
    const url = await page.waitForFunction((k) => localStorage.getItem(k), key, { timeout: 30000 }).then((h) => h.jsonValue());
    const b = Buffer.from(url.split(',')[1], 'base64'); writeFileSync(`${out}/${xmas ? 'xmas' : 'normal'}-${id}.jpg`, b); console.log(`${xmas ? 'xmas' : 'normal'}-${id}.jpg ${b.length} bytes`);
  }
  await ctx.close();
}
await Promise.all([season(false), season(true)]); await browser.close();

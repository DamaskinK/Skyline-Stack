// S0032 03: at game over the crane hook stays clear of the crown, on every plot and crown, and gets there without a jump.
// Completes a run at every place, then measures the hook block against the crown over two seconds.
// Usage: node tests/browser/s32-hook.mjs [--app URL] [--quality high|low] [--out dir]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8070'), quality = opt('quality', 'high'), out = opt('out', 'work/tasks/S0032-last-gaps/shots');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const fails = [], errors = [], ok = (c, m, info = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${m} ${info}`); if (!c) fails.push(m); };
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errors.push(m.text().slice(0, 300)); });
await page.addInitScript((q) => localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, difficulty: 'easy', music: 0, sfx: 0 })), quality);
await page.goto(`${app}/?tutorial=0&story=0&xmas=0`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden, null, { timeout: 120000 });
await page.addStyleTag({ content: '.screen, #hud, #popups { display: none !important }' });

for (const [city, plot, location] of [['kosice', 'terasa', 'terasa'], ['kosice', 'hlavna-south', 'hlavna-south'], ['kosice', 'kulturpark', 'kulturpark'], ['kosice', 'juzna', 'juzna'], ['kosice', 'cathedral', 'cathedral'], ['newtown', 'plaza', 'newtown']]) {
  const r = await page.evaluate(async ([city, plot, location]) => {
    const g = window.__game, frame = () => new Promise((d) => requestAnimationFrame(d));
    await g.loadPlot(city, plot, () => {});
    g.startCustom({ location, weather: 'clear', target: 12 });
    g.run.level = { ...g.run.level, target: 4 };   // the fourth floor completes the run, by its own rule; the game's levelDef follows
    g.levelDef = { ...g.levelDef, target: 4 };
    // an automatic player places the floors
    const scene = window.__debug.scene, hook = scene.getObjectByName('crane_hook');
    const box = (o) => { o.updateWorldMatrix(true, true); let lo = Infinity, hi = -Infinity; o.traverse((c) => { if (!c.geometry) return; if (!c.geometry.boundingBox) c.geometry.computeBoundingBox(); const b = c.geometry.boundingBox; for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) { const e = c.matrixWorld.elements, wy = e[1] * x + e[5] * y + e[9] * z + e[13]; lo = Math.min(lo, wy); hi = Math.max(hi, wy); } }); return [lo, hi]; };
    const path = [];
    let gap = Infinity, falling = Infinity, crownH = 0, over = 0;
    await new Promise((done) => { const f = (now) => {
      const b = g.block, T = g.tower;
      if (b?.state === 'hang' && Math.abs(b.x - T.bx) < 0.3 && Math.abs(b.z - T.bz) < 0.3) g.drop();
      if (g.state === 'over') over++;
      // from the last frame of play on: the hook's way, and its gap to the crown once that stands
      if (g.run.landings >= 3) path.push([hook.position.x, hook.position.y, hook.position.z, now, b?.state === 'hang' ? 1 : 0]);
      const top = g.floorMeshes[g.floorMeshes.length - 1], crown = g.state === 'over' && top.children.find((c) => c.type === 'Group');
      if (crown) { const c = box(crown), h = box(hook); gap = Math.min(gap, h[0] - c[1]); crownH = c[1] - (T.topY()); }
      if (over < 150) requestAnimationFrame(f); else done();
    }; requestAnimationFrame(f); });
    // the fastest the hook moves between two frames, m/s: it rises at about 30 m/s after every floor; a jump is 150 m/s and more
    let speed = 0; for (let i = 1; i < path.length; i++) { const a = path[i - 1], b = path[i]; if (a[4] || b[4]) continue;   // a block that appears takes the hook with it, as on every floor
      speed = Math.max(speed, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / Math.max(1 / 60, (b[3] - a[3]) / 1000)); }
    return { gap, crownH, speed, below: hook.position.y - box(hook)[0] };
  }, [city, plot, location]);
  await page.screenshot({ path: join(out, `${quality}-hook-${location}.png`) });
  ok(r.gap >= 1, `${location}: the hook clears the crown by at least 1 m`, `gap ${r.gap.toFixed(2)} m, crown ${r.crownH.toFixed(2)} m over the roof, hook reaches ${r.below.toFixed(2)} m down`);
  ok(r.speed < 45, `${location}: the hook does not jump at game over`, `fastest ${r.speed.toFixed(1)} m/s`);
}
ok(!errors.length, 'no page errors', errors.slice(0, 5).join(' | '));
await browser.close(); console.log(fails.length ? `RESULT FAIL (${fails.length})` : 'RESULT PASS'); process.exit(fails.length ? 1 : 0);

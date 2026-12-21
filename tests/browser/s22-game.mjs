// S0022: a whole game in the blizzard, in real time: an automatic player builds to the target floor in `snow` weather (the run's own wind), while every frame is timed.
// node tests/browser/s22-game.mjs [--app URL] [--quality high|low] [--location juzna] [--target 20 (one of the targets of custom games, js/core/custom.ts)] [--xmas 0|1] [--out dir] [--limit 240 (s)] [--difficulty easy|normal]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8060'), quality = opt('quality', 'high'), location = opt('location', 'juzna'), target = Number(opt('target', 20)), xmas = opt('xmas', '0'), limit = Number(opt('limit', 240));
const out = opt('out', 'work/tasks/S0022-blizzard/shots'), cap = quality === 'low' ? 265 : 1143; mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errors.push(m.text().slice(0, 300)); });
await page.addInitScript(([q, d]) => localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, difficulty: 'DIFF', music: 0, sfx: 0, tutorial: false }).replace('DIFF', d)), [quality, opt('difficulty', 'normal')]);
await page.goto(`${app}/?tutorial=0&story=0&xmas=${xmas}`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden, null, { timeout: 120000 });
await page.evaluate(async (id) => { const n = (await import('/js/levels.js')).cityById('kosice').district.plots.findIndex((p) => p.id === id); await window.__debug.loadPlot(n, 'kosice'); }, location);
await page.evaluate(([location, target]) => { window.__game.startCustom({ location, weather: 'snow', target }); document.querySelectorAll('.screen').forEach((e) => { e.hidden = true; }); }, [location, target]);
await page.waitForTimeout(1500);
const r = await page.evaluate((limit) => new Promise((done) => {
  const g = window.__game, d = [], c = [], gusts = []; let last = performance.now(), floors = 0, hang = last; const t0 = last;
  const f = (now) => {
    d.push(now - last); last = now; c.push(window.__debug.info().calls); gusts.push((window.__storm?.gust ?? 0)); floors = Math.max(floors, g.tower?.n ?? 0);
    const b = g.block, T = g.tower; if (b?.state !== 'hang') hang = now; const reach = 0.3 + 0.08 * Math.max(0, (now - hang) / 1000 - 2);   // the longer it waits, the less picky
    if (g.state === 'play' && b?.state === 'hang') { const top = T.n ? T.top() : { x: T.bx, z: T.bz }; if (Math.abs(b.x - top.x) < reach && Math.abs(b.z - top.z) < reach) g.drop(); }
    if (g.state === 'play' && now - t0 < limit * 1000) requestAnimationFrame(f); else done({ d, c, gusts, floors, state: g.state, completed: !!g.lastResult?.completed, secs: (now - t0) / 1000, kind: g.run?.weather?.kind ?? null, build: (window.__storm?.build ?? 0) });
  };
  requestAnimationFrame(f);
}), limit);
await page.waitForTimeout(1500); await page.screenshot({ path: join(out, `game-${quality}-${location}-end.jpg`), type: 'jpeg', quality: 82 });
const q = r.d.slice(10).sort((a, b) => a - b), at = (p) => q[Math.floor(p * (q.length - 1))].toFixed(1);
console.log(`${quality} ${location} xmas ${xmas}: ${r.completed ? 'target reached' : r.state === 'over' ? 'game lost' : 'time ran out'}, ${r.floors} floors in ${r.secs.toFixed(0)} s, build ${r.build.toFixed(2)}, gust ${Math.min(...r.gusts).toFixed(2)}..${Math.max(...r.gusts).toFixed(2)}`);
console.log(`frames ${r.d.length}: p50 ${at(0.5)} ms, p90 ${at(0.9)} ms, p99 ${at(0.99)} ms, over 20 ms ${(100 * q.filter((x) => x > 20).length / q.length).toFixed(1)} %; draw calls max ${Math.max(...r.c)} (budget ${cap})`);
const bad = errors.length || Math.max(...r.c) > cap || r.state === 'play'; console.log(errors.length ? 'ERRORS ' + errors.slice(0, 5).join('\n') : 'no page errors'); console.log(bad ? 'RESULT FAIL' : 'RESULT PASS');
await browser.close(); process.exit(bad ? 1 : 0);

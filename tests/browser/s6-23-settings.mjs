// S0006 23: the graphics rows of the settings screen. Checks that picking a preset fills the detail rows, that changing a detail row switches to Custom, that the choice
// survives a reload, and that the renderer follows (shadow map size, anti-aliasing passes, camera far plane). Screenshots of the screen (desktop and phone size) go to --out.
// Usage: node tests/browser/s6-23-settings.mjs [--app URL] [--out dir]
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8005'), out = opt('out', 'tests/browser/out-s6-23'); mkdirSync(out, { recursive: true });
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--ignore-gpu-blocklist'] });
const fails = [], ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails.push(m); };
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }), errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(app, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && (!document.getElementById('boot') || document.getElementById('boot').hidden), null, { timeout: 90000 }); await page.waitForTimeout(1500);
await page.evaluate(() => { localStorage.removeItem('skyline_settings_v2'); });
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => window.__game && (!document.getElementById('boot') || document.getElementById('boot').hidden), null, { timeout: 90000 }); await page.waitForTimeout(1500);
await page.evaluate(() => document.querySelector('[data-go="sSettings"]').click()); await page.waitForTimeout(400);
const pressed = (sel) => page.evaluate((s) => [...document.querySelectorAll(`${s} button`)].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.v), sel);
const click = (sel, v) => page.evaluate(([s, val]) => document.querySelector(`${s} button[data-v="${val}"]`).click(), [sel, v]);
const light = () => page.evaluate(() => { let L; window.__scene.traverse((o) => { if (o.isDirectionalLight) L = o; }); return { cast: L.castShadow, size: L.shadow.mapSize.x, half: L.shadow.camera.right }; });
const far = () => page.evaluate(() => window.__game.camera.far);
const passes = () => page.evaluate(() => window.__post.passes.join(','));
await page.screenshot({ path: join(out, 'settings-medium-desktop.png') });
ok((await pressed('[data-preset]')).join() === 'medium', 'Medium is the default preset');
await click('[data-preset]', 'high'); await page.waitForTimeout(500);
// High's shadow distance is 84 m (js/core/gfx.ts), a value the shadow-distance row has no button for, so that row is not checked here
ok((await pressed('[data-gfx="shadowSize"]')).join() === '4096' && (await pressed('[data-gfx="aa"]')).join() === 'msaa4', 'High fills the detail rows (4096, MSAA x4)');
const h = await light(); ok(h.cast && h.size === 2048, `High: the sun (cascade 0 of the 3-cascade CSM) casts into a ${h.size} map`);
await click('[data-preset]', 'low'); await page.waitForTimeout(500);
ok(!(await light()).cast && (await pressed('[data-gfx="aa"]')).join() === 'fxaa' && /ShaderPass/.test(await passes()), 'Low: no shadows, FXAA pass');
await click('[data-gfx="shadowSize"]', '2048'); await page.waitForTimeout(500);
ok((await pressed('[data-preset]')).join() === 'custom', 'changing a detail row switches to Custom');
const c = await light(); ok(c.cast && c.size === 2048, 'Custom: shadows on at 2048');
await click('[data-gfx="draw"]', '4000'); await page.waitForTimeout(300); ok((await far()) === 4000, 'draw distance 4000 m sets the camera far plane');
await click('[data-gfx="aa"]', 'smaa'); await page.waitForTimeout(500); ok(/SMAAPass/.test(await passes()), 'SMAA pass in the chain');
await click('[data-gfx="aa"]', 'off'); await page.waitForTimeout(500); ok(!/SMAAPass|ShaderPass.*ShaderPass$/.test(await passes()), 'AA off: no AA pass');
await click('[data-gfx="scale"]', '75'); await page.waitForTimeout(300); ok((await page.evaluate(() => document.getElementById('c').width)) === Math.round(1280 * 0.75), 'render scale 75% renders 960 px wide');
await page.screenshot({ path: join(out, 'settings-custom-desktop.png') });
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => window.__game && (!document.getElementById('boot') || document.getElementById('boot').hidden), null, { timeout: 90000 }); await page.waitForTimeout(1500);
await page.evaluate(() => document.querySelector('[data-go="sSettings"]').click()); await page.waitForTimeout(400);
ok((await pressed('[data-preset]')).join() === 'custom' && (await pressed('[data-gfx="aa"]')).join() === 'off' && (await pressed('[data-gfx="draw"]')).join() === '4000', 'Custom values survive a reload');
await click('[data-preset]', 'medium'); await page.waitForTimeout(400);
await page.click('#graphicsAsk [data-ask="yes"]'); await page.waitForTimeout(400);   // S0032: a preset over Custom values asks first
ok((await pressed('[data-preset]')).join() === 'medium' && (await pressed('[data-gfx="aa"]')).join() === 'smaa' && (await far()) === 30000, 'picking Medium again resets the Custom fields');
await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(400); await page.screenshot({ path: join(out, 'settings-medium-phone.png') });
ok(errors.length === 0, `no page errors ${errors.join(' | ')}`);
await browser.close(); console.log(fails.length ? `RESULT FAIL (${fails.length})` : 'RESULT PASS'); process.exit(fails.length ? 1 : 0);

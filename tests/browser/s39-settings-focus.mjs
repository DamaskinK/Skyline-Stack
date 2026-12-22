// S0039: hover belongs to the mouse, the focus mark to the keyboard, neither to touch. Settings: hover, leave, click, keys, keys after the mouse,
// that neighbours do not cover the mark and no control moves; then the mark on the title, new game, high scores, pause and its question.
// Usage: node tests/browser/s39-settings-focus.mjs [--app URL] [--out dir]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8078'), out = opt('out', 'tests/browser/out/s39');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--ignore-gpu-blocklist'] });
const fails = [], errors = [], ok = (c, m, info = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}${c ? '' : ' ' + info}`); if (!c) fails.push(m); };
const open = async (ctx) => {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: 'low', hints: false, difficulty: 'easy', music: 0.4, sfx: 0.8 })));
  await page.goto(`${app}/?tutorial=0&story=0&xmas=0`);
  await page.waitForFunction(() => window.__game && document.getElementById('boot')?.hidden, null, { timeout: 120000 });
  return page;
};
const draw = (v) => `[data-gfx="draw"] button[data-v="${v}"]`, SHORT = draw(4000), MED = draw(12000), LONG = draw(30000);
// what one control looks like, where it is, and who has the focus
const look = (page, sel) => page.evaluate((s) => {
  const e = document.querySelector(s), c = getComputedStyle(e), r = e.getBoundingClientRect(), a = document.activeElement;
  return { style: [c.backgroundColor, c.borderColor, c.color, c.boxShadow, c.filter, c.outlineStyle].join('|'), ring: c.outlineStyle !== 'none' && c.outlineWidth !== '0px', box: [r.x, r.y, r.width, r.height].map(Math.round).join(),
    focused: a === e, active: a?.id || a?.dataset?.v || a?.tagName, kbd: document.body.classList.contains('kbd') };
}, sel);
// the ring is 2 to 5 px inside the edge: at the middle of each side and in each corner the control itself must be on top
const uncovered = (page) => page.evaluate(() => {
  const e = document.activeElement, r = e.getBoundingClientRect(), i = 3.5;
  const xs = [r.left + i, r.left + r.width / 2, r.right - i], ys = [r.top + i, r.top + r.height / 2, r.bottom - i];
  return xs.every((x, a) => ys.every((y, b) => (a === 1 && b === 1) || e.contains(document.elementFromPoint(x, y))));
});
const rings = (page) => page.evaluate(() => [...document.querySelectorAll('button, input')].filter((e) => e.offsetParent && getComputedStyle(e).outlineStyle !== 'none').length);

const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }), page = await open(ctx);
const shot = async (n) => { await page.waitForTimeout(350); await page.screenshot({ path: join(out, `${n}.png`) }); };
await page.click('#sTitle [data-go="sSettings"]'); await page.waitForTimeout(1200);
ok(await rings(page) === 0, 'mouse: Settings opens without a focus mark');
await page.click(LONG); await page.mouse.move(2, 2);
ok(await rings(page) === 0, 'mouse: no frame remains after a click');
const rest = await look(page, MED), chosen = await look(page, LONG);
await page.hover(MED); const hov = await look(page, MED);
ok(hov.style !== rest.style && !hov.ring && !hov.focused && hov.box === rest.box, 'mouse: hover changes the look only: no frame, no focus, no shift', JSON.stringify({ rest, hov }));
await shot('hover');
await page.hover(LONG); const hovChosen = await look(page, LONG);
ok(hovChosen.style !== chosen.style && hovChosen.style !== hov.style && hovChosen.box === chosen.box, 'mouse: a hovered chosen button differs from chosen and from hovered', JSON.stringify({ chosen, hovChosen }));
await page.mouse.move(2, 2); const left = await look(page, MED);
ok(left.style === rest.style, 'mouse: nothing stays when the cursor leaves', left.style);

// keys after the mouse: the first arrow shows the mark where the mouse was, the next one moves
await page.hover(MED); await page.mouse.move(2, 2); await page.keyboard.press('ArrowRight');
let s = await look(page, MED);
ok(s.kbd && s.focused && s.ring && s.box === rest.box, 'keys after mouse: the first arrow shows the mark on the button last pointed at', JSON.stringify(s));
ok(await uncovered(page) && await rings(page) === 1, 'keys: one mark, not covered (middle of a row)'); await shot('keys-medium');
const foc = s.style;
await page.keyboard.press('ArrowRight'); s = await look(page, LONG);
ok(s.focused && s.ring && await uncovered(page), 'keys: arrow moves on, the mark on the chosen last button is whole', JSON.stringify(s));
ok(s.style !== chosen.style && s.style !== hovChosen.style && s.style !== foc, 'keys: focused chosen differs from chosen, hovered chosen and focused', s.style); await shot('keys-chosen');
await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); s = await look(page, SHORT);
ok(s.focused && await uncovered(page), 'keys: the first button of a row is whole');
await page.keyboard.press('Enter'); s = await look(page, SHORT);
ok(s.focused && s.ring, 'keys: Enter chooses and the mark stays', JSON.stringify(s));
await page.mouse.move(40, 40); s = await look(page, SHORT);
ok(!s.kbd && !s.ring, 'mouse moves: the mark goes', JSON.stringify(s));
await page.hover(LONG); await page.keyboard.press('Enter'); s = await look(page, LONG);
ok(s.focused && s.ring && await page.getAttribute(LONG, 'aria-pressed') === 'true', 'keys after mouse: Enter presses the button under the cursor, which now has the mark', JSON.stringify(s));
await page.mouse.move(2, 2);

// sliders and the other controls: every one gets a whole mark, up and down leave a slider, left and right change it
await page.focus('#volMusic'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); s = await look(page, '#volMusic');
const vol = await page.evaluate(() => [document.getElementById('volMusic').value, document.getElementById('volMusic').style.getPropertyValue('--fill')]);
ok(s.focused && s.ring && +vol[0] > 40 && vol[1].includes(String(vol[0] / 100)), 'keys: left and right change a slider and its fill', JSON.stringify(vol)); await shot('keys-slider');
await page.keyboard.press('ArrowDown'); s = await look(page, '#volSfx'); ok(s.focused, 'keys: down leaves a slider', s.active);
await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); s = await look(page, '#volMusic'); ok(!s.focused, 'keys: up leaves a slider', s.active);
for (const sel of ['#btnTutorial', '#btnStory', '#btnReset', '#sSettings .back']) {
  await page.focus(sel); const before = await look(page, sel);
  ok(before.ring && await uncovered(page), `keys: whole mark on ${sel}`, JSON.stringify(before));
}
const widths = await page.evaluate(() => ['btnTutorial', 'btnStory', 'btnReset'].map((i) => document.getElementById(i).offsetWidth));
ok(new Set(widths).size === 1, 'Replay, Replay and Reset are equally wide', String(widths));
const seams = await page.evaluate(() => [...document.querySelectorAll('#sSettings .row > .seg')].filter((g) => g.offsetParent).map((g) => Math.round(g.querySelector('button').getBoundingClientRect().left - g.getBoundingClientRect().left)));
ok(seams.every((d) => d === 0), 'the first button of a row starts where the row and its shadow do', String(seams));
// Tab reaches the next control with the mark
await page.focus('#volSfx'); await page.keyboard.press('Tab'); ok((await look(page, '[data-preset] button[data-v="low"]')).ring && await uncovered(page), 'keys: Tab moves the mark');

// the other screens with these controls
await page.keyboard.press('Escape'); await page.waitForTimeout(400);
const marked = async (name) => { s = await page.evaluate(() => { const e = document.activeElement, c = getComputedStyle(e); return { tag: e.tagName, menu: e.classList.contains('mi'), ring: c.outlineStyle !== 'none', line: c.textDecorationLine }; });
  ok(s.tag === 'BUTTON' && (s.ring || (s.menu && s.line === 'underline')) && await uncovered(page), `${name}: the keys show a mark`, JSON.stringify(s)); await shot(name); };
await marked('title');
await page.mouse.move(600, 600); await page.mouse.move(2, 2); ok(await rings(page) === 0 && await page.evaluate(() => getComputedStyle(document.activeElement).textDecorationLine !== 'underline'), 'title: the mouse takes the mark away');
await page.click('#sTitle [data-go="sNew"]'); await page.waitForTimeout(400);
ok(await rings(page) === 0, 'new game: no mark for the mouse');
for (const [n, sel] of [['new-diff', '#diffCards .card-opt[aria-pressed="true"]'], ['new-chip', '.chip-opt[aria-pressed="true"]'], ['new-loc', '#customLocs .card-opt:not([aria-pressed="true"])']]) { await page.keyboard.press('Tab'); await page.focus(sel); await marked(n); }
await page.keyboard.press('Escape'); await page.waitForTimeout(400);
await page.click('#sTitle [data-go="sScores"]'); await page.waitForTimeout(400); await page.keyboard.press('Tab'); await page.focus('#sScores .back'); await marked('scores');
await page.evaluate(() => window.__game.startCustom({ location: 'juzna', weather: 'clear', target: 20 })); await page.waitForTimeout(1500);
await page.evaluate(() => new Promise((done) => { const f = () => { const g = window.__game, b = g.block, T = g.tower; if (g.run.landings) { done(); return; } if (b?.state === 'hang' && Math.abs(b.x - T.bx) < 0.5 && Math.abs(b.z - T.bz) < 0.5) g.drop(); requestAnimationFrame(f); }; f(); }));
await page.keyboard.press('KeyP'); await page.waitForTimeout(500); await page.keyboard.press('ArrowDown'); await marked('pause');
await page.keyboard.press('Enter'); await page.waitForTimeout(300); ok(await page.evaluate(() => !!document.getElementById('pauseAsk').offsetParent), 'pause: Restart asks'); await marked('pause-question');
await page.keyboard.press('ArrowLeft'); await marked('pause-question-yes');
await ctx.close();

// touch: a tap leaves neither hover nor mark
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), p = await open(phone);
await p.tap('#sTitle [data-go="sSettings"]'); await p.waitForTimeout(400);
await p.locator(MED).scrollIntoViewIfNeeded(); await p.tap(LONG); const still = await look(p, SHORT);
await p.tap(SHORT); await p.tap(LONG); await p.waitForTimeout(100); const after = await look(p, SHORT), tapped = await look(p, LONG);
ok(after.style === still.style && !tapped.ring && await rings(p) === 0, 'touch: no sticky hover and no mark after a tap', JSON.stringify({ still, after, tapped }));
ok(await p.evaluate(() => !document.body.classList.contains('ptr') && !document.body.classList.contains('kbd')), 'touch: neither input class is set');
await p.screenshot({ path: join(out, 'touch.png') });
const lines = await p.evaluate(() => ['volMusic', 'volSfx'].map((i) => { const a = document.getElementById(i).getBoundingClientRect(), b = document.getElementById(`${i}V`).getBoundingClientRect(); return Math.round(Math.abs(a.y + a.height / 2 - (b.y + b.height / 2))); }));
ok(lines.every((d) => d <= 3), 'phone: a slider and its number share a line', String(lines));
await phone.close(); await browser.close();
ok(!errors.length, 'no page errors', errors.join('; '));
console.log(fails.length ? `${fails.length} FAILED` : 'ALL PASS'); process.exit(fails.length ? 1 : 0);

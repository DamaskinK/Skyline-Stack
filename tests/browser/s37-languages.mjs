// S0037: the game in Slovak and Russian. Walks through every screen in each language and size and looks for: text outside its box, its scroll panel or the window;
// texts that lie over each other; an English line left over; a letter drawn in another font than the three pixel fonts. The same walk in English is the baseline: what is so in
// English too is not a fault of the language. The switch itself is checked in the menu and in the pause of a run (no reload, the run goes on).
// Usage: node tests/browser/s37-languages.mjs [--app URL] [--out dir] [--quality low|high] [--lang sk,ru] [--size 1280x720,...] [--css file (extra styles to test with)]
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8000'), out = opt('out', 'work/tasks/S0037-languages/shots'), quality = opt('quality', 'low'), css = opt('css', '');
const langs = opt('lang', 'sk,ru').split(','), sizes = opt('size', '1280x720,1440x900,360x740,844x390').split(',').map((s) => s.split('x').map(Number));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const fails = [], ok = (c, m, info = '') => { if (!c || !/^  /.test(m)) console.log(`${c ? 'PASS' : 'FAIL'} ${m}${c ? '' : ' ' + info}`); if (!c) fails.push(m); return c; };

// what is wrong on the page now: a list of `kind | element | text`; the first two name the place, so a language can be compared with English
function audit() {
  const seen = [], faults = [];
  const path = (e) => { let s = ''; for (let k = 0; e && e !== document.body && k < 4; k++, e = e.parentElement) { s = `${e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.classList[0] ? '.' + e.classList[0] : '')}${s ? '>' + s : ''}`; if (e.id) break; } return s; };
  const shown = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const e = n.parentElement, text = n.textContent.trim();
    if (!text || !e || /^(SCRIPT|STYLE)$/.test(e.tagName) || !shown(e)) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    const rects = [...r.getClientRects()].filter((q) => q.width > 0.5); if (!rects.length) continue;
    const b = { l: Math.min(...rects.map((q) => q.left)), r: Math.max(...rects.map((q) => q.right)), t: Math.min(...rects.map((q) => q.top)), b: Math.max(...rects.map((q) => q.bottom)) };
    // letter-spacing leaves an empty strip after the last letter
    b.r -= parseFloat(getComputedStyle(e).letterSpacing) || 0;
    let scrolls = false, boxed = false;
    for (let a = e; a && a !== document.documentElement; a = a.parentElement) {
      const s = getComputedStyle(a), q = a.getBoundingClientRect();
      if (s.overflowX !== 'visible' && s.display !== 'inline' && a !== document.body && (b.r > q.right + 1 || b.l < q.left - 1)) { faults.push(['cut', path(e), text]); break; }
      if (s.overflowY === 'hidden' && !scrolls && a !== document.body && !a.matches('#finCreditsBox, #finCredits') && (b.b > q.bottom + 3 || b.t < q.top - 3)) { faults.push(['cut', path(e), text]); break; }
      if (/auto|scroll/.test(s.overflowY)) scrolls = true;
      if (!boxed && a.matches('button, .box, .panel, .card-opt, .pcard, .tag, .chip-opt, .row, .stats > div, .z-box, td')) { boxed = true; if (b.r > q.right + 1 || b.l < q.left - 1 || b.b > q.bottom + 4 || b.t < q.top - 4) { faults.push(['outside', path(e), text]); break; } }
    }
    if (b.r > innerWidth + 1 || b.l < -1) faults.push(['window', path(e), text]);
    else if (!scrolls && (b.b > innerHeight + 2 || b.t < -2)) faults.push(['window', path(e), text]);
    seen.push({ e, text, rects: rects.map((q) => ({ l: q.left + 1, r: q.right - 1, t: q.top + q.height * 0.22, b: q.bottom - q.height * 0.22 })) });
  }
  for (let i = 0; i < seen.length; i++) for (let j = i + 1; j < seen.length; j++) {
    const a = seen[i], b = seen[j]; const lid = (x) => x.e.closest('#tutBox, #storyBox, #wxCard, #finBox, #zModal, .screen');   // a closed box over the scene covers what is under it
    if (lid(a) !== lid(b) && (lid(a) || lid(b)) || a.e === b.e || (/finSkip/.test(a.e.id + b.e.id) && [a.e, b.e].some((e) => e.closest('#finRoll')))) continue;   // the credits roll under the button
    if (a.rects.some((p) => b.rects.some((q) => Math.min(p.r, q.r) - Math.max(p.l, q.l) > 1 && Math.min(p.b, q.b) - Math.max(p.t, q.t) > 1))) faults.push(['over', `${path(a.e)} x ${path(b.e)}`, `${a.text} / ${b.text}`]);
  }
  // buttons of one row that wrap or grow out of their row are seen as boxes
  for (const e of document.querySelectorAll('.seg, .menu, .actions, .tut-foot, .cards')) if (shown(e) && e.scrollWidth > e.clientWidth + 1) faults.push(['wide', path(e), e.textContent.trim().slice(0, 60)]);
  for (const e of document.querySelectorAll('.row .seg, .row > .btn, .tut-foot .btn, .tut-foot span, #tutName, #storyName')) { const a = e.closest('.row, #tutBox, #storyBox'); if (shown(e) && e.textContent.trim()) { const p = a.getBoundingClientRect(), q = e.getBoundingClientRect(); if (q.right > p.right + 1 || q.left < p.left - 8) faults.push(['outside', path(e), e.textContent.trim().slice(0, 60)]); } }
  if (document.documentElement.scrollWidth > innerWidth) faults.push(['wide', 'page', String(document.documentElement.scrollWidth)]);
  const aria = [...document.querySelectorAll('[aria-label]')].filter((e) => shown(e)).map((e) => e.getAttribute('aria-label'));
  seen.forEach((s, i) => s.e.setAttribute('data-fx', String(i)));
  return { faults, texts: [...seen.map((s) => s.text), ...aria] };
}
const LATIN_OK = /^(skyline|stack|english|slovenčina|enter|esc|shift|space|fxaa|smaa|msaa|aupark|kostiantyn|damaskin|počítačová|grafika|trade|center|košice|siemens|business|centre|santa|fero|ana|three|js|mit|https?)$/i;
const ENGLISH = /\b(the|your|you|floor|floors|plot|plots|wind|weather|score|scores|with|and|of|for|from|this|that|tower|block|blocks|city|play|start|back|next|skip|storm|rain|snow|clear|residents|stars|built|locked|player|saved|english lines)\b/i;

const base = {};   // size -> screen -> Set of places at fault in English
const errors = [];
async function walk(lang, [vw, vh]) {
  const phone = vw < 900 && (vw < 500 || vh < 500), tag = `${lang}-${vw}x${vh}`, key = `${vw}x${vh}`;
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, hasTouch: phone, isMobile: phone, deviceScaleFactor: phone ? 2 : 1 }), page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
  page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`)); page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errors.push(`${tag}: ${m.text().slice(0, 200)}`); });
  await page.addInitScript(([q, l]) => {
    if (localStorage.getItem('s37')) return; localStorage.setItem('s37', '1');
    localStorage.setItem('skyline_settings_v2', JSON.stringify({ lang: l, quality: q, custom: true, hints: true, difficulty: 'normal', music: 0, sfx: 0 }));
    const done = (h, s) => ({ stars: s, bestHeight: h, residents: h * 8, counted: true });
    localStorage.setItem('skyline_district_v1', JSON.stringify({ v: 2, cities: { kosice: { opened: true, goalReached: false, plots: { terasa: done(12, 3), 'hlavna-south': done(14, 2), kulturpark: { stars: 0, bestHeight: 11, residents: 0, counted: false } } } } }));
    localStorage.setItem('skyline_story_v1', JSON.stringify({ v: 1, seen: ['prologue', 'start:cathedral', 'epilogue', 'finale'] }));
    localStorage.setItem('skyline_progress_v3', JSON.stringify({ v: 1, levels: {}, opened: [], endless: { kosice: [{ name: 'Player', score: 124350, floors: 52, diff: 'hard', date: 1 }, { name: 'WWWWWWWWWWWW', score: 98210, floors: 41, diff: 'normal', date: 1 }, { name: 'Ždiar Žofka', score: 4210, floors: 12, diff: 'easy', date: 1 }] } }));
  }, [quality, lang]);
  await page.goto(`${app}/?tutorial=0&story=1&xmas=0`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden, null, { timeout: 120000 });
  if (css) await page.addStyleTag({ content: readFileSync(css, 'utf8') });
  await page.evaluate(async () => { await document.fonts.ready; window.__str = await import(new URL('js/strings.js', location.href).href); window.__en = (await import(new URL('js/lang/en.js', location.href).href)).en; });
  ok(await page.evaluate((l) => document.documentElement.lang === l && window.__str.language() === l, lang), `${tag}: starts in the stored language`);
  const places = (base[key] ??= {});
  let count = 0;
  const cap = async (name, { shot = true, fonts = true } = {}) => {
    const kind = name.replace(/^(hud-v|card-|pop-|tut-|story-).*/, '$1');   // looks of one kind share their baseline
    await page.evaluate(() => { document.querySelectorAll('[data-fx]').forEach((e) => e.removeAttribute('data-fx')); });
    const { faults, texts } = await page.evaluate(audit); count++;
    if (shot) await page.screenshot({ path: join(out, `${tag}-${name}.jpg`), type: 'jpeg', quality: 80 });
    if (lang === 'en') places[kind] = new Set([...(places[kind] ?? []), ...faults.map((f) => `${f[0]}|${f[1]}`)]);
    const own = faults.filter((f) => !places[kind]?.has(`${f[0]}|${f[1]}`));
    if (lang !== 'en') ok(!own.length, `  ${tag} ${name}: texts fit`, own.slice(0, 6).map((f) => f.join(' | ')).join('\n      '));
    if (lang !== 'en') {
      const left = await page.evaluate((texts) => {
        const eng = new Map(), flat = (a, b) => { if (typeof a === 'string') { if (a !== b && /[a-z]{3}/i.test(a)) eng.set(a.replace(/<[^>]*>/g, ''), b); } else if (a && typeof a === 'object') for (const k of Object.keys(a)) flat(a[k], b?.[k]); };
        flat(window.__en.UI, window.__str.UI); flat(window.__en.S, window.__str.S);
        return texts.filter((t) => eng.has(t));
      }, texts);
      const words = texts.filter((t) => (lang === 'ru' ? (t.match(/[A-Za-zÀ-ž]{3,}/g) ?? []).some((w) => !LATIN_OK.test(w)) : ENGLISH.test(t))).filter((t) => !/^W+$|Ždiar/.test(t) && !/credits/.test(name));
      const all = [...new Set([...left, ...words])]; ok(!all.length, `  ${tag} ${name}: no English left`, all.slice(0, 6).join(' | '));
    }
    if (fonts) {
      const { root } = await cdp.send('DOM.getDocument', { depth: 0 }), { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-fx]' }), bad = new Set();
      for (const nodeId of nodeIds) for (const f of (await cdp.send('CSS.getPlatformFontsForNode', { nodeId }).catch(() => ({ fonts: [] }))).fonts) if (!/Press Start 2P|VT323|Handjet/.test(f.familyName)) {
        const { node } = await cdp.send('DOM.describeNode', { nodeId, depth: 1 }); bad.add(`${f.familyName}: ${(node.children ?? []).map((c) => c.nodeValue ?? '').join('').trim().slice(0, 50)}`);
      }
      if (lang === 'en') places[`${name}:fonts`] = [...bad].map((b) => b.split(':')[0]);
      else for (const b of [...bad]) if (places[`${name}:fonts`]?.includes(b.split(':')[0]) && /[⚡]/.test(b)) bad.delete(b);   // a sign, not a letter
      if (lang !== 'en') ok(!bad.size, `  ${tag} ${name}: pixel fonts only`, [...bad].slice(0, 5).join(' | '));
    }
  };
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  const show = (id) => page.evaluate((id) => { window.__game.ui.show(id); }, id).then(() => page.waitForTimeout(380));
  const scrolled = async (sel, name) => {   // a long panel: a shot per window height
    const n = await page.evaluate((s) => { const e = document.querySelector(s); e.scrollTop = 0; return Math.min(4, Math.ceil(e.scrollHeight / e.clientHeight)); }, sel);
    for (let i = 0; i < n; i++) { await page.evaluate(([s, i]) => { const e = document.querySelector(s); e.scrollTop = i * e.clientHeight * 0.92; }, [sel, i]); await page.waitForTimeout(60); await cap(i ? `${name}-${i + 1}` : name, { fonts: i === 0 }); }
  };

  // the menu
  await show('sTitle'); await cap('title');
  await show('sNew'); await scrolled('#sNew', 'new');
  if (await page.evaluate(() => !document.getElementById('newStepMode').hidden)) for (const m of ['story', 'custom']) {
    await page.evaluate((m) => document.querySelector(`[data-new-mode="${m}"]`).click(), m); await page.waitForTimeout(250); await scrolled('#sNew', `new-${m}`); await show('sNew');
  }
  for (const c of ['kosice', 'newtown']) { await page.evaluate((c) => document.querySelector(`[data-district="${c}"]`).click(), c); await page.waitForTimeout(500); await scrolled('#sMap', `map-${c}`); await show('sNew'); }
  await show('sScores'); await cap('scores');
  await show('sHelp'); await scrolled('#sHelp', 'help');
  await show('sSettings'); await scrolled('#sSettings', 'settings');
  await page.evaluate(() => { document.querySelector('[data-preset] [data-v="low"]').click(); document.querySelector('#graphicsAsk').scrollIntoView({ block: 'center' }); }); await cap('settings-ask-graphics');
  await page.evaluate(() => { document.querySelector('#graphicsAsk [data-ask="no"]').click(); document.querySelector('#xmasWarn').hidden = false; document.querySelector('#btnReset').click(); document.querySelector('#xmasWarn').scrollIntoView({ block: 'center' }); }); await cap('settings-ask-xmas');
  await page.evaluate(() => { document.querySelector('#xmasWarn').hidden = true; const r = document.querySelector('#storyAsk'), S = window.__str; r.querySelector('.rl').textContent = S.UI['set.askStory']; r.querySelector('[data-ask="yes"]').textContent = S.UI['set.storyReplay']; r.hidden = false; r.scrollIntoView({ block: 'center' }); }); await cap('settings-ask-story');
  await page.evaluate(() => { document.querySelector('#storyAsk').hidden = true; });

  // the loaders and the flight
  await page.evaluate(() => { const S = window.__str.S, pl = document.getElementById('plotLoader'); document.getElementById('plKicker').textContent = `${S.names.city.kosice} · ${S.introPlot(S.names.country.kosice, 5, 5)}`; document.getElementById('plName').textContent = S.names.plot.cathedral; document.getElementById('plGoal').textContent = S.plotLoadGoal(22); document.getElementById('plHint').textContent = S.bootHints[1]; pl.hidden = false; pl.classList.add('on'); for (const s of document.querySelectorAll('.screen')) s.hidden = true; });
  await page.waitForTimeout(700); await cap('loader'); await page.evaluate(() => { document.getElementById('plotLoader').hidden = true; });
  await page.evaluate(() => { const S = window.__str.S; document.getElementById('introKicker').textContent = S.introPlot(S.names.country.kosice, 4, 5); document.getElementById('introCity').textContent = S.names.city.kosice; document.getElementById('introPlot').textContent = S.names.plot.cathedral; const sub = document.getElementById('introSub'), t = Object.values(S.story.fly).flat().sort((a, b) => b.length - a.length)[0]; sub.querySelector('b').textContent = S.story.name; (sub.querySelector('span, p') ?? sub.lastElementChild).textContent = t; sub.hidden = false; const p = document.getElementById('introPoi'); p.textContent = Object.values(S.poiNames).sort((a, b) => b.length - a.length)[0]; p.classList.add('on'); const s = document.getElementById('sIntro'); s.classList.add('has-sub'); s.hidden = false; });
  await page.waitForTimeout(500); await cap('flight'); await page.evaluate(() => { const s = document.getElementById('sIntro'); s.hidden = true; s.classList.remove('has-sub'); document.getElementById('introSub').hidden = true; });

  // the HUD of a run: as it starts, then the longest text of every line
  await page.evaluate(() => { window.__game.startPlot('kosice', 'cathedral', 'normal'); }); await page.waitForTimeout(900);
  await cap('hud');
  await page.evaluate(() => { window.__game.paused = true; document.getElementById('wxCard').hidden = true; });
  const variants = await page.evaluate(() => {
    const S = window.__str.S, N = S.names, hud = {}, kinds = Object.keys(N.weather);
    hud.hWeather = kinds.map((k) => N.weather[k].name); hud.hNextWeather = kinds.map((k) => S.nextWeather(N.weather[k].name, 12)); hud.hTrend = [S.trendUp, S.trendDown, S.trendSteady]; hud.hWind = [S.windSpeed(28.4)];
    hud.nextHint = Object.values(N.block).flatMap((b) => (b.hint ? [S.hintNow(b.hint), S.hintNext(b.hint)] : [])).concat(Object.values(N.building).map((b) => `${b.label}: ${b.hint}`)); hud.hType = Object.values(N.building).map((b) => b.label);
    hud.hDiff = Object.values(N.difficulty).map((d) => d.label); hud.hCombo = [S.combo(3.5), S.goldenNext]; hud.hTarget = [S.hudTarget(32, 32)]; hud.hReq = innerWidth <= 720 ? [`${S.hudLivesShort(2, 3)}\n${S.hudPerfectShort(60, 100)}`] : [`${S.hudLivesMax(2, 3)} · ${S.hudPerfect(60, 100)}`, S.hudNoReq]; hud.banner = Object.values(S.banner).map((b) => (typeof b === 'string' ? b : b(33)));
    hud.hAnchor = ['3', S.seconds(2.4)]; hud.hSteady = ['1', S.seconds(7.4)];
    return hud;
  });
  const most = Math.max(...Object.values(variants).map((v) => v.length));
  for (let i = 0; i < most; i++) {
    await page.evaluate(([v, i]) => { for (const [id, l] of Object.entries(v)) document.getElementById(id).textContent = l[i % l.length]; const N = window.__str.S.names.block, k = Object.keys(N)[i % 5]; const m = document.querySelector('#hNext .mid'); if (m) m.textContent = N[k].label; }, [variants, i]);
    await cap(`hud-v${i + 1}`, { shot: i % 4 === 0, fonts: i % 4 === 0 });
  }
  await page.evaluate(() => { document.getElementById('banner').textContent = ''; });
  const cards = await page.evaluate(() => Object.keys(window.__str.S.wxAhead).length);
  for (let i = 0; i < cards; i++) for (const ahead of [false, true]) {
    await page.evaluate(([i, ahead]) => { const S = window.__str.S; window.__game.ui.weather({ kind: Object.keys(S.wxAhead)[i] }, ahead); }, [i, ahead]); await page.waitForTimeout(30);
    await page.evaluate(() => { document.getElementById('wxCard').style.animation = 'none'; }); await cap(`card-${i}-${ahead ? 'ahead' : 'now'}`, { shot: i === 9, fonts: false });
  }
  await page.evaluate(() => { document.getElementById('wxCard').hidden = true; });
  const pops = await page.evaluate(() => { const p = window.__str.S.pop; return [p.perfect(12), p.collapse(12), p.target, p.golden, p.risky, p.good, p.anchor, p.steady, p.boing, ...Object.values(p.reasons)]; });
  for (const [i, t] of pops.entries()) { await page.evaluate(([t]) => { window.__game.ui.popup(t, '#ffb627', false); for (const e of document.querySelectorAll('.pop')) { e.style.animation = 'none'; } }, [t]); await cap(`pop-${i}`, { shot: i === 0 || i === 2, fonts: false }); await page.evaluate(() => { document.getElementById('popups').replaceChildren(); }); }

  // the switch in the pause of a run: at once, the same run goes on, nothing reloads
  await page.evaluate(() => { window.__game.paused = false; window.__same = window.__game.run; }); await page.waitForTimeout(100);
  await page.evaluate(() => document.getElementById('btnPause').click()); await page.waitForTimeout(350); await cap('pause');
  for (const b of ['btnRestart', 'btnQuit']) { await page.evaluate((b) => { const r = window.__game.run; if (!r.landings) r.landings = 1; document.getElementById(b).click(); }, b); await page.waitForTimeout(80); await cap(`pause-${b}`); await page.evaluate(() => document.querySelector('#pauseAsk [data-ask="no"]').click()); }
  const other = lang === 'ru' ? 'sk' : 'ru';
  await page.evaluate(() => document.querySelector('#sPause [data-go="sSettings"]').click()); await page.waitForTimeout(400);
  const go = (l) => page.evaluate((l) => { document.querySelector(`[data-set="lang"] [data-v="${l}"]`).click(); return { lang: document.documentElement.lang, stored: JSON.parse(localStorage.getItem('skyline_settings_v2')).lang, h: document.querySelector('#sSettings h2').textContent, same: window.__game.run === window.__same && window.__game.state === 'play' && window.__game.paused, pressed: document.querySelector('[data-set="lang"] [aria-pressed="true"]').dataset.v, diff: document.getElementById('hDiff').textContent, want: [window.__str.UI['set.title'], window.__str.S.names.difficulty.normal.label], focus: document.activeElement === document.body || !!document.activeElement.offsetParent }; }, l);
  for (const l of [other, 'en', lang]) { const r = await go(l); ok(r.lang === l && r.stored === l && r.pressed === l && r.same && r.h === r.want[0] && r.diff === r.want[1] && r.focus, `${tag}: Settings in the pause: to ${l} at once, the run stays`, JSON.stringify(r)); }
  await page.evaluate(() => { document.querySelector('#sSettings [data-back]').click(); }); await page.waitForTimeout(200); await page.evaluate(() => document.getElementById('btnResume').click()); await page.waitForTimeout(200);
  ok(await page.waitForFunction(() => window.__game.run === window.__same && !window.__game.paused && Object.values(window.__str.S.names.weather).some((w) => w.name === document.getElementById('hWeather').textContent), null, { timeout: 8000 }).then(() => true, () => false), `${tag}: the run goes on in the new language`);

  // the result screens
  await page.evaluate(() => { window.__game.run = window.__same; const g = window.__game, city = { id: 'kosice', city: 'Kosice' }; g.paused = true; window.__plot = (counts) => g.ui.plotDone({ plot: { reached: counts, landings: 34, perfects: counts ? 21 : 8, livesLost: 2 }, counts, stars: counts ? 3 : 0, floors: counts ? 22 : 19, best: 19, residents: 1161, bonuses: { view: true, skyline: true }, goalReached: counts, goalNew: true, nextCity: null, worstWeather: 'sandstorm', totals: { residents: 1420, goal: 1500, counted: 5, plots: 5, stars: 14, maxStars: 15 } }, g.plotDef, city); localStorage.setItem('skyline_story_v1', JSON.stringify({ v: 1, seen: ['prologue', 'start:cathedral', 'epilogue', 'finale'] })); });
  for (const c of [true, false]) { await page.evaluate((c) => { localStorage.setItem('skyline_story_v1', JSON.stringify({ v: 1, seen: ['prologue', 'start:cathedral', 'epilogue', 'finale'] })); window.__plot(c); }, c); await page.waitForTimeout(450); await scrolled('#sPlot', `result-${c ? 'counted' : 'missed'}`); }
  const over = { score: 124350, floors: 52, pop: 1213, stars: 2, perfects: 21, landings: 52, worstWeather: 'sandstorm', diff: 'normal' };
  await page.evaluate(() => { window.__game.ui.toMenu(); window.__game.startCustom({ location: 'cathedral', weather: 'clear', target: null }, 'normal'); }); await page.waitForTimeout(300);
  await page.evaluate((r) => { const g = window.__game; g.paused = true; g.lastResult = r; g.saved = false; g.ui.gameOver(r, true); }, over); await page.waitForTimeout(400); await scrolled('#sOver', 'over');
  ok(await page.evaluate(() => document.getElementById('name').value === window.__str.S.defaultName), `${tag}: the default name is in the language`);
  for (const b of ['btnMenu', 'btnAgain']) { await page.evaluate((b) => document.getElementById(b).click(), b); await page.waitForTimeout(80); await cap(`over-${b}`); await page.evaluate(() => document.querySelector('#overAsk [data-ask="no"]').click()); }
  await page.evaluate(() => { window.__game.ui.toMenu(); window.__game.startCustom({ location: 'cathedral', weather: 'storm', target: 12 }, 'normal'); }); await page.waitForTimeout(300);
  for (const completed of [true, false]) { await page.evaluate(([r, completed]) => { const g = window.__game; g.paused = true; g.ui.gameOver({ ...r, completed }, false); }, [over, completed]); await page.waitForTimeout(400); await cap(`over-${completed ? 'done' : 'failed'}`); }

  // Fero: the longest lines in the bubble of the tutorial and of the story, and his line on the result screen
  await page.evaluate(() => { window.__game.ui.toMenu(); window.__game.startCustom({ location: 'cathedral', weather: 'clear', target: 12 }, 'normal'); }); await page.waitForTimeout(500); await page.evaluate(() => { window.__game.paused = true; });
  const lines = await page.evaluate(() => { const S = window.__str.S, by = (l) => l.sort((a, b) => b.length - a.length); const all = (o) => (typeof o === 'string' ? [o] : Object.values(o).flatMap(all));
    return { tut: by([...Object.values(S.tutorial.steps), `${S.tutorial.steps.nextblock} ${S.tutorial.kinds(Object.values(S.names.block).map((b) => b.label))} ${S.tutorial.stuck}`, S.tutorial.done(12), S.xmas.tutorialWelcome]).slice(0, 5), story: by([S.story.prologue, S.story.start, S.story.epilogue, S.xmas.normalPrologue, S.xmas.prologue, S.xmas.start, S.xmas.campaignStart, S.xmas.epilogue].flatMap(all)).slice(0, 6) }; });
  for (const [box, list, up] of [['tut', lines.tut, false], ['tut', lines.tut, true], ['story', lines.story, false]]) for (const [i, t] of list.entries()) {
    await page.evaluate(([box, t, up]) => { const S = window.__str.S, $ = (i) => document.getElementById(i), b = $(`${box}Box`); $(box).hidden = false; b.classList.remove('dlg-hide', 'typing'); b.classList.toggle('up', up); b.style.opacity = '1'; $(`${box}Line`).textContent = t; const n = $(`${box}Next`), s = $(`${box}Skip`); n.hidden = false; s.hidden = false; $(`${box}Tap`).textContent = S.tutorial.tapHint; if (box === 'tut') { $('tutProg').textContent = S.tutorial.progress(13, 15); n.textContent = S.tutorial.cont; } else n.textContent = S.story.next2; }, [box, t, up]);
    await page.waitForTimeout(60); await cap(`${box}${up ? '-up' : ''}-${i + 1}`, { shot: i === 0, fonts: i === 0 }); await page.evaluate((box) => { document.getElementById(box).hidden = true; }, box);
  }
  await page.evaluate(() => { window.__game.ui.toMenu(); for (const s of document.querySelectorAll('.screen')) s.hidden = true; });

  // the credits of the finale, the free camera, the hidden slot
  await page.evaluate(() => { const S = window.__str.S, $ = (i) => document.getElementById(i), f = $('finale'); f.hidden = false; f.querySelector('.fin-roll h2').textContent = S.story.finaleTitle; f.querySelector('.fin-sub').textContent = S.story.finaleSub; const l = f.querySelector('.fin-sec')?.parentElement ?? $('finList'); l.innerHTML = S.story.credits.map((c) => `<div class="fin-sec"><h3>${c.h}</h3>${c.lines.map((x) => `<p>${x.replace(/</g, '')}</p>`).join('')}</div>`).join(''); f.querySelector('.fin-roll').style.transform = 'none'; $('finSkip').textContent = S.story.skipFinale; $('finName').textContent = S.story.name; $('finLine').textContent = [...S.story.finale, ...S.xmas.finale].sort((a, b) => b.length - a.length)[0]; }).catch((e) => ok(false, `${tag}: credits`, e.message));
  await page.waitForTimeout(200); await cap('credits'); await page.evaluate(() => { document.querySelector('#finale .fin-roll').style.transform = 'translateY(-1500px)'; }); await cap('credits-2'); await page.evaluate(() => { document.getElementById('finale').hidden = true; });
  await page.evaluate(() => { document.body.classList.add('freecam'); document.getElementById('btnCasinoEnter').hidden = false; }); await page.waitForTimeout(150); await cap('freecam'); await page.evaluate(() => { document.body.classList.remove('freecam'); });
  await page.evaluate(() => { const c = window.__casino; c.can = () => true; c.start = (h) => { h.onFade(); return true; }; c.back = () => {}; });   // straight through the door
  await page.keyboard.type('zeus'); await page.waitForTimeout(900);
  if (await page.evaluate(() => !!document.getElementById('zeus') && !document.getElementById('zeus').hidden)) {
    await cap('slot');
    await page.evaluate(() => { const S = window.__str, m = document.getElementById('zModal'); m.hidden = false; m.classList.add('in'); document.getElementById('zModalTag').textContent = S.S.zeus.freeStart(15); document.getElementById('zModalSub').textContent = S.UI['zeus.freeIntroSub']; }); await page.waitForTimeout(300); await cap('slot-free');
    await page.evaluate(() => { const S = window.__str; document.getElementById('zModalTag').textContent = S.UI['zeus.bigWin']; document.getElementById('zModalMain').textContent = S.S.group(12500); document.getElementById('zNote').textContent = `${S.S.zeus.freeLeft(15)}  ·  ${S.S.zeus.freeWon(12500)}`; document.getElementById('zSpin').textContent = S.UI['zeus.freeSpin']; }); await cap('slot-win');
    await page.evaluate(() => { document.getElementById('zModal').hidden = true; document.getElementById('zSpin').hidden = true; document.getElementById('zRefill').hidden = false; document.getElementById('zNote').textContent = window.__str.UI['zeus.rules']; }); await cap('slot-broke');
  } else ok(false, `${tag}: the slot opens`);
  console.log(`     ${tag}: ${count} looks`);
  await ctx.close();
}
for (const size of sizes) for (const lang of ['en', ...langs]) await walk(lang, size).catch((e) => { ok(false, `${lang} ${size.join('x')}: the walk`, e.message.split('\n').slice(0, 3).join(' ')); });
ok(!errors.length, 'no errors in the console', errors.slice(0, 5).join(' | '));
await browser.close();
console.log(fails.length ? `FAILED ${fails.length}` : 'ALL PASS'); process.exit(fails.length ? 1 : 0);

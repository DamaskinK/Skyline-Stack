// S0036: measures the sound of every weather, since nobody can listen to a check. The game's own js/weather-sound.ts and the howl of js/audio.ts are rendered through an
// OfflineAudioContext with the gust curve of the physics, 24 s per weather, and measured: loudness, peak, how bright it is, how much it breathes with the gusts; that no two
// weathers measure alike; that loops have no click at their seam and no fade clicks; that nothing runs in silence; and what the live game plays (pause, mute, free camera).
//   node tests/browser/s36-sound.mjs [--app URL] [--norm 1]        --norm: prints the loudness of each layer alone, the numbers for SOUND.norm in js/config.ts
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
const args = process.argv.slice(2), opt = (k, d) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1] : d);
const app = opt('app', 'http://localhost:8000'), chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', fails = [], errors = [];
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`); if (!ok) fails.push(msg); };
const browser = await chromium.launch({ headless: true, executablePath: process.env.PW_PATH || (existsSync(chrome) ? chrome : undefined), args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.addInitScript(() => { try { localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: 'low', hints: false, music: 0.35, sfx: 0.7, muted: false })); } catch { /* ignore */ } });
await page.goto(`${app}/?tutorial=0&story=0&xmas=0`); await page.waitForFunction(() => window.__game && window.__sfx && document.getElementById('boot')?.hidden, null, { timeout: 120000 });
await page.mouse.click(640, 360);
await page.waitForFunction(() => ['wind', 'rain', 'city', 'thunder', 'land', 'drop'].every((k) => window.__sfx.buffers[k]), null, { timeout: 60000 });

// what the measurements need, inside the page
await page.evaluate(async () => {
  const [cfg, phys, bz, ws, core] = await Promise.all(['/js/config.js', '/js/physics.js', '/js/core/blizzard.js', '/js/weather-sound.js', '/js/core/weather-sound.js'].map((m) => import(m)));
  const SR = 44100, S = window.__sfx, N = 4096, W = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
  const fft = (re, im) => { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let l = 2; l <= n; l <<= 1) { const a = -2 * Math.PI / l; for (let i = 0; i < n; i += l) for (let k = 0; k < l / 2; k++) { const c = Math.cos(a * k), s = Math.sin(a * k), p = i + k, q = p + l / 2, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c; re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y; } } };
  const db = (v) => +(20 * Math.log10(v + 1e-9)).toFixed(1), rms = (d) => { let s = 0; for (const v of d) s += v * v; return Math.sqrt(s / d.length); };
  const A = (f) => { const q = f * f; return (12194 ** 2 * q * q) / ((q + 20.6 ** 2) * Math.sqrt((q + 107.7 ** 2) * (q + 737.9 ** 2)) * (q + 12194 ** 2)) * 1.2589; };       // A-weighting: loudness as the ear takes it
  /** RMS, A-weighted RMS, peak, spectral centroid (of the magnitudes), 24 third-octave bands (dB against the whole) and the range between quiet and loud quarter seconds. */
  const measure = (d) => {
    const P = new Float64Array(N / 2); let n = 0; for (let o = 0; o + N <= d.length; o += N) { const re = Float32Array.from(d.subarray(o, o + N), (v, i) => v * W[i]), im = new Float32Array(N); fft(re, im); for (let k = 1; k < N / 2; k++) P[k] += re[k] ** 2 + im[k] ** 2; n++; }
    let num = 0, den = 0, tot = 0, aw = 0; const bands = new Float64Array(28); for (let k = 1; k < N / 2; k++) { const f = k * SR / N, m = Math.sqrt(P[k] / n); num += f * m; den += m; tot += P[k]; aw += P[k] * A(f) ** 2; const b = Math.floor(3 * Math.log2(f / 32)); if (b >= 0 && b < 28) bands[b] += P[k]; }
    let pk = 0; for (const v of d) pk = Math.max(pk, Math.abs(v)); const q = []; for (let o = 0; o + SR / 4 <= d.length; o += SR / 4) q.push(rms(d.subarray(o, o + SR / 4))); q.sort((a, b) => a - b);
    const r = rms(d); return { rms: db(r), dBA: db(r * Math.sqrt(aw / tot)), peak: +pk.toFixed(3), centroid: Math.round(num / den), breath: +(db(q[Math.floor(q.length * 0.9)]) - db(q[Math.floor(q.length * 0.1)])).toFixed(1), bands: Array.from(bands, (v) => Math.max(-45, 10 * Math.log10(v / tot + 1e-9))) };
  };
  /** Loudest jump (second difference, RMS over 1.5 ms) in `at` +- 4 ms, against the 99.9th of a hundred of such windows of the whole sound: above about 1.5 it could be heard as a click. */
  const jump = (d, at, sr) => { const w = Math.max(8, Math.round(sr * 0.0015)), e = (i) => { let s = 0; for (let k = 0; k < w; k++) { const j = i + k, n = d.length, v = d[(j + 1) % n] - 2 * d[j % n] + d[(j - 1 + n) % n]; s += v * v; } return Math.sqrt(s / w); }; const all = []; for (let i = 0; i < d.length; i += w * 3) all.push(e(i)); all.sort((a, b) => a - b); let m = 0; for (let i = -Math.round(sr * 0.004); i < sr * 0.004; i += w >> 1) m = Math.max(m, e((at + i + d.length) % d.length)); return +(m / (all[Math.floor(all.length * 0.995)] + 1e-9)).toFixed(2); };
  /** The game's sound for `dur` seconds. `now(t)`: what the game would say at that moment. `gain`: the volume setting; `out`: through the compressor of the game, as it leaves the speakers. */
  const render = async (now, dur, { howl = true, gain = 1, out = false, act = null } = {}) => {
    const c = new OfflineAudioContext(1, SR * dur, SR), E = new S.constructor(); E.ctx = c; E.out = c.createDynamicsCompressor(); E.fx = c.createGain(); E.fx.gain.value = gain; if (out) E.fx.connect(E.out).connect(c.destination); else E.fx.connect(c.destination);
    E.noiseBuf = S.noiseBuf; E.buffers = S.buffers; const W1 = E.weatherSound = new ws.WeatherSound(c, E.fx, (id) => S.buffers[id]), runs = [];
    const step = (t) => { const i = now(t); W1.update(1 / 15, i, t === 0); if (howl) E.blizzard(i.kind === 'snow' ? 1 : 0, bz.gustLevel(phys.gustAt(t + 20)), i.place === 'play', t); act?.(E, t); runs.push(W1.running()); };
    step(0); for (let k = 1; k < dur * 15; k++) c.suspend(k / 15).then(() => { step(k / 15); c.resume(); });
    const d = (await c.startRendering()).getChannelData(0); return { d, runs };
  };
  const wind = (kind, t, mult = 1) => { const w = cfg.WEATHER[kind]; return Math.max(0, w.base + w.gust * phys.gustAt(t + 20)) * mult * cfg.CFG.windShow; };
  window.__m = { cfg, core, ws, SR, measure, jump, render, wind, rms, db, S };
});

if (opt('norm', '')) {
  const r = await page.evaluate(async () => {
    const { cfg, core, render, rms, S } = __m, X = cfg.SOUND, mix = X.mix.clear, norm = { ...X.norm }, out = {}, AT = { low: 20, whistle: 22, wind: 14, hiss: 18, grains: 18, air: 8, hush: 12 };
    for (const id of core.LAYERS) for (const rec of ['city', 'wind', 'rain'].includes(id) ? [true, false] : [false]) {
      if (id === 'city' && !rec) continue; const key = rec ? `${id}Rec` : id, keep = S.buffers[id]; if (!rec) delete S.buffers[id];
      X.mix.clear = { [id]: [1000, 1000] }; X.norm[key] = 1; const { d } = await render(() => ({ kind: 'clear', speed: AT[id] ?? 10, night: 0, snowfall: 0, place: 'play' }), id === 'birds' || id === 'horn' ? 50 : 28, { howl: false }); out[key] = +(1 / rms(d.subarray(44100 * 3))).toPrecision(3); if (keep) S.buffers[id] = keep;
    }
    X.mix.clear = mix; X.norm = norm; return out;
  });
  console.log(JSON.stringify(r)); await browser.close(); process.exit(0);
}

// ── 1. every weather by day in the wind of its row of WEATHER, and those that differ by night ──
const table = await page.evaluate(async () => {
  const { cfg, core, render, wind, measure, S } = __m, out = [];
  const one = async (name, kind, more = {}, dur = 24) => { const { d, runs } = await render((t) => ({ kind, speed: wind(kind, t), night: 0, snowfall: 0, place: 'play', ...more }), dur), last = [...new Set(runs.flat())]; out.push({ name, ...measure(d.subarray(44100 * 2)), layers: last }); };
  for (const k of core.SOUND_KINDS) await one(k, k);
  for (const k of ['clear', 'partly', 'heatHaze', 'fog']) await one(`${k}, night`, k, { night: 1 });
  await one('clear, festive snow', 'clear', { snowfall: cfg.SNOWFALL.festive.clear }); await one('overcast, festive snow', 'overcast', { snowfall: cfg.SNOWFALL.festive.overcast });
  { const { d } = await render(() => ({ kind: 'snow', speed: 0, night: 0, snowfall: 0, place: 'play' }), 24, { act: (E) => { E.weatherSound.state.weight.fill(0); } }); out.push({ name: '(howl of S0022 alone)', ...measure(d.subarray(44100 * 2)), layers: [] }); }
  await one('menu', 'clear', { place: 'menu' }); await one('paused', 'storm', { place: 'off' });
  // what must stay on top of it, at the same bus: a landing, the voice blips of Fero, and the music at its own volume setting
  for (const id of ['land', 'thunder']) out.push({ name: `(${id} recording)`, ...measure(S.buffers[id].getChannelData(0)), layers: [] });
  return out;
});
const pad = (s, n) => String(s).padEnd(n), lay = (r) => `${pad(r.name, 24)} rms ${pad(r.rms, 7)} dBA ${pad(r.dBA, 7)} peak ${pad(r.peak, 6)} centroid ${pad(r.centroid, 6)} breath ${pad(r.breath, 5)} ${r.layers.join(' ')}`;
for (const r of table) console.log(lay(r));
const kinds = table.slice(0, 11), by = Object.fromEntries(table.map((r) => [r.name, r]));
check(kinds.every((r) => r.dBA > -62 && r.rms < -26), 'every weather is heard, none is loud (bus: A-weighted above -62 dB, RMS below -26 dB)');
check(kinds.every((r) => r.peak < 0.5), `no weather comes near clipping (highest peak at the bus ${Math.max(...kinds.map((r) => r.peak))})`);
check(by.paused.rms < -120, `paused: silence (${by.paused.rms} dB)`);
check(!by['clear, night'].layers.includes('birds') && by.clear.layers.includes('birds'), 'birds by day, none by night');
// two weathers are told apart by their spectrum (mean difference of the third-octave bands that either of them uses, dB) and their loudness
const dist = (a, b) => { let s = 0, w = 0; for (let i = 0; i < 28; i++) { const u = Math.max(0, 40 + Math.max(a.bands[i], b.bands[i])); s += u * Math.abs(a.bands[i] - b.bands[i]); w += u; } return s / w; };
const pairs = []; for (let i = 0; i < 11; i++) for (let j = i + 1; j < 11; j++) { const d = dist(kinds[i], kinds[j]), l = Math.abs(kinds[i].dBA - kinds[j].dBA); pairs.push([Math.hypot(d, l / 2), d, l, kinds[i].name, kinds[j].name]); }
pairs.sort((a, b) => a[0] - b[0]); console.log('nearest pairs (dB of spectrum, dB of loudness):', pairs.slice(0, 8).map((p) => `${p[3]}/${p[4]} ${p[1].toFixed(1)}, ${p[2].toFixed(1)}`).join(' | '));
check(pairs[0][0] > 3, `no two weathers sound the same: the nearest two (${pairs[0][3]}, ${pairs[0][4]}) differ by ${pairs[0][1].toFixed(1)} dB on average over the spectrum and ${pairs[0][2].toFixed(1)} dB in loudness`);

// ── 2. seams and fades ──
const seams = await page.evaluate(async () => {
  const { jump, S } = __m, b = await import('/js/core/sound-bake.js'), out = {};
  for (const id of Object.keys(b.BAKE)) { const t0 = performance.now(), d = b.bake(id), ms = performance.now() - t0; let p = 0; for (const v of d) p = Math.max(p, Math.abs(v)); out[id] = { seam: jump(d, 0, b.BAKE[id].sr), ms: Math.round(ms), peak: +p.toFixed(2) }; }
  for (const id of ['wind', 'rain', 'city']) { const B = S.buffers[id], raw = B.getChannelData(0), ch = Array.from({ length: B.numberOfChannels }, (_, i) => B.getChannelData(i).slice()), before = jump(raw, 0, B.sampleRate), [a, z] = b.crossSeam(ch, Math.floor(B.sampleRate * 0.5)); out[`${id} recording`] = { before, seam: jump(ch[0].subarray(a, z), 0, B.sampleRate) }; }
  return out;
});
console.log('seams:', JSON.stringify(seams));
check(Object.values(seams).every((s) => s.seam < 1.5), 'no loop clicks at its seam');
const fades = await page.evaluate(async () => {
  const { render, wind, jump, core, SR } = __m, out = {}, K = core.SOUND_KINDS;
  // through all weathers, four seconds each way; then pause, go on, pause for good
  const { d, runs } = await render((t) => { const kind = K[Math.floor(t / 6) % K.length]; return { kind, speed: wind(kind, t), night: 0, snowfall: 0, place: 'play' }; }, 72); let m = 0; for (let k = 1; k < 12; k++) for (let e = 0; e < 60; e++) m = Math.max(m, jump(d, Math.round((k * 6 + e / 15) * SR), SR)); out.tour = m; out.most = Math.max(...runs.map((r) => r.length));
  const q = []; for (let o = SR; o + SR / 5 < d.length; o += SR / 5) { let s = 0; for (let i = 0; i < SR / 5; i++) s += d[o + i] ** 2; q.push(10 * Math.log10(s / (SR / 5) + 1e-12)); } out.step = +Math.max(...q.slice(1).map((v, i) => Math.abs(v - q[i]))).toFixed(1);
  const p = await render((t) => ({ kind: 'storm', speed: wind('storm', t), night: 0, snowfall: 0, place: (t > 4 && t < 9) || t > 13 ? 'off' : 'play' }), 20); out.pause = Math.max(...[4, 4.3, 4.6, 6, 6.4, 9, 9.1, 9.3, 13, 13.4, 15, 15.4].map((t) => jump(p.d, Math.round(t * SR), SR))); out.asleep = p.runs[Math.round(8.5 * 15)].length; out.awake = p.runs[Math.round(11 * 15)].length; out.end = __m.db(__m.rms(p.d.subarray(17 * SR)));
  // the real way out: full volume, through the compressor, storm with thunder overhead
  const f = await render((t) => ({ kind: 'storm', speed: wind('storm', t, 1.35), night: 0, snowfall: 0, place: 'play' }), 16, { gain: 0.85, out: true, act: (E, t) => { if (Math.abs(t - 4) < 0.03) E.thunder(350); if (Math.abs(t - 9) < 0.03) E.thunder(3500); } }); out.full = __m.measure(f.d);
  // thunder alone, near and far
  for (const [k, m] of [['near', 350], ['far', 3500]]) { const r = await render(() => ({ kind: 'clear', speed: 0, night: 0, snowfall: 0, place: 'off' }), 12, { act: (E, t) => { if (t === 0) E.thunder(m); } }); out[k] = __m.measure(r.d); } for (const k of ['full', 'near', 'far']) delete out[k].bands; return out;
});
console.log('fades:', JSON.stringify(fades));
check(fades.tour < 1.8 && fades.pause < 1.8, `no click while one weather fades into the next (${fades.tour}) or at pause and return (${fades.pause})`);
check(fades.asleep === 0 && fades.awake > 0 && fades.end < -120, 'in silence every source stops, and wakes again');
check(fades.full.peak < 0.99, `loudest case (storm at the highest volume, thunder overhead): peak ${fades.full.peak}, no clipping`);
check(fades.near.peak > fades.far.peak * 1.3 && fades.near.centroid > fades.far.centroid, 'near thunder is louder and brighter than far thunder');

// ── 3. the live game ──
const live = async (what, ms = 1600) => { await page.waitForTimeout(ms); const r = await page.evaluate(() => ({ run: __sfx.weatherSound.running(), gate: __sfx.weatherSound.state.gate, fx: __sfx.fx.gain.value, rms: __sfx.rms() })); console.log(pad(what, 22), JSON.stringify(r)); return r; };
await page.evaluate(async () => { const id = (await import('/js/levels.js')).cityById('kosice').district.plots[0].id; window.__game.startCustom({ location: id, weather: 'clear', target: null }); });
const day = await live('clear, playing', 5000); check(day.run.includes('birds') && day.run.includes('city'), 'live: birds and the town in clear weather');
await page.evaluate(() => window.__weather.set('rain')); const rain = await live('rain'); check(rain.run.includes('rain') && rain.run.includes('drops'), 'live: rain is heard');
await page.evaluate(() => { window.__game.paused = true; }); const off = await live('paused', 4000); check(off.run.length === 0, 'live: nothing runs while paused');
await page.evaluate(() => { window.__game.paused = false; }); const on = await live('going on'); check(on.run.includes('rain'), 'live: it comes back');
await page.evaluate(async () => { (await import('/js/settings.js')).setSetting('muted', true); }); const mute = await live('muted', 700); check(mute.rms < 1e-4, `live: mute silences it (${mute.rms.toExponential(1)})`); await page.evaluate(async () => { (await import('/js/settings.js')).setSetting('muted', false); });
await page.evaluate(() => { window.__weather.set('fog'); window.__freecam.enter(window.__game, window.__debug.camera, window.__scene); }); const free = await live('free camera, fog', 2500); check(free.run.includes('drip'), 'live: the weather is heard from the free camera'); await page.evaluate(() => window.__freecam.exit());
// the weather against the music, both as they leave the game at the volumes a new player has, A-weighted; 12 s of the calm music of a run, then 12 s as it sounds in a streak
await page.evaluate(() => { window.__weather.set('clear'); });
const music = await page.evaluate(async () => {
  const { S, measure, cfg } = __m, c = S.ctx, an = c.createAnalyser(); an.fftSize = 32768; S.mus.connect(an); const out = {};
  for (const st of ['calm', 'streak']) { window.__music.duck.gain.cancelScheduledValues(0); window.__music.duck.gain.setTargetAtTime(st === 'calm' ? 0.5 : 0.9, c.currentTime, 0.1); window.__music.lp.frequency.setTargetAtTime(st === 'calm' ? 2200 : 20000, c.currentTime, 0.1); const v = []; for (let i = 0; i < 16; i++) { await new Promise((r) => setTimeout(r, 750)); const d = new Float32Array(32768); an.getFloatTimeDomainData(d); v.push(measure(d)); } const mid = (k) => v.map((x) => x[k]).sort((a, b) => a - b)[8]; out[st] = { dBA: mid('dBA'), rms: mid('rms') }; }
  return out;
});
const atOut = 20 * Math.log10(0.595), used = kinds.filter((r) => !['typhoon', 'sandstorm', 'heatHaze', 'snow'].includes(r.name)); console.log(`music at the output: ${JSON.stringify(music)}; weather there (dBA): ${kinds.map((r) => `${r.name} ${(r.dBA + atOut).toFixed(1)}`).join(', ')}`);
check(used.filter((r) => !['storm', 'rain'].includes(r.name)).every((r) => r.dBA + atOut < music.streak.dBA + 2), 'fair and grey weather stays level with or under the lively music');
// S0042: beside the blizzard the other bad weathers were hardly heard (rain 17 dB, a storm 11 dB below it)
const under = (k) => by.snow.dBA - by[k].dBA;
check(under('rain') < 8 && under('storm') < 4 && under('typhoon') < 4 && under('sandstorm') < 5, `rain and the storms hold their own beside the blizzard (below it by, dB: rain ${under('rain').toFixed(1)}, storm ${under('storm').toFixed(1)}, typhoon ${under('typhoon').toFixed(1)}, sandstorm ${under('sandstorm').toFixed(1)})`);
check(kinds.every((r) => under(r.name) > -1), 'no weather is louder than the blizzard');
check(errors.length === 0, `no errors on the page ${errors.slice(0, 3).join(' | ')}`);
await browser.close(); console.log(fails.length ? `${fails.length} failed` : 'all passed'); process.exit(fails.length ? 1 : 0);

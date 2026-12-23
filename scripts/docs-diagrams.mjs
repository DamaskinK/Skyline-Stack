// S0018: draws the diagrams of the documentation as SVG files in docs/dokumentacia/img/ (d-*.svg).
//   node scripts/docs-diagrams.mjs
// A diagram is a list of nodes (box, round = start/end, diamond = decision, actor, ellipse = use case, lane = background frame, note)
// with centre x, y and size w, h, and edges between them. An edge runs straight between two node borders, or through the given
// waypoints `via` (orthogonal elbows). Labels in Slovak, like the documents.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const OUT = 'docs/dokumentacia/img';
mkdirSync(OUT, { recursive: true });
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const FILL = { box: '#eef2fb', round: '#dff3e6', diamond: '#fff4d6', ellipse: '#eef2fb', note: '#fffbe9', core: '#e3f0ff', skin: '#f4ecff', data: '#eaf7f0', ext: '#f3f3f3' };

function text(x, y, s, size = 12, opts = {}) {
  const lines = String(s).split('\n'), lh = size * 1.22, y0 = y - ((lines.length - 1) * lh) / 2;
  return lines.map((l, i) => `<text x="${x}" y="${(y0 + i * lh).toFixed(1)}" font-size="${size}" text-anchor="${opts.anchor ?? 'middle'}" dominant-baseline="central"${opts.bold ? ' font-weight="600"' : ''}${opts.italic ? ' font-style="italic"' : ''} fill="${opts.color ?? '#111'}">${esc(l)}</text>`).join('');
}
function node(n) {
  const { x, y, w = 150, h = 44, shape = 'box', t = '' } = n, fill = n.fill ?? FILL[n.kind ?? shape] ?? FILL.box, size = n.size ?? 12;
  const l = x - w / 2, tp = y - h / 2;
  if (shape === 'lane') return `<rect x="${l}" y="${tp}" width="${w}" height="${h}" rx="8" fill="${n.fill ?? '#fafbfd'}" stroke="#9aa6c4" stroke-dasharray="5 4"/>` + text(l + 10, tp + 14, t, 12, { anchor: 'start', bold: true, color: '#33416b' });
  if (shape === 'actor') return `<g stroke="#222" stroke-width="1.6" fill="none"><circle cx="${x}" cy="${y - 26}" r="9"/><line x1="${x}" y1="${y - 17}" x2="${x}" y2="${y + 8}"/><line x1="${x - 14}" y1="${y - 8}" x2="${x + 14}" y2="${y - 8}"/><line x1="${x}" y1="${y + 8}" x2="${x - 11}" y2="${y + 28}"/><line x1="${x}" y1="${y + 8}" x2="${x + 11}" y2="${y + 28}"/></g>` + text(x, y + 42, t, 12, { bold: true });
  let shapeSvg;
  if (shape === 'diamond') shapeSvg = `<polygon points="${x},${tp} ${x + w / 2},${y} ${x},${tp + h} ${l},${y}" fill="${fill}" stroke="#7a6a2a"/>`;
  else if (shape === 'ellipse') shapeSvg = `<ellipse cx="${x}" cy="${y}" rx="${w / 2}" ry="${h / 2}" fill="${fill}" stroke="#3a5ba8"/>`;
  else if (shape === 'round') shapeSvg = `<rect x="${l}" y="${tp}" width="${w}" height="${h}" rx="${h / 2}" fill="${fill}" stroke="#2f7a4a"/>`;
  else if (shape === 'note') shapeSvg = `<path d="M${l},${tp} h${w - 10} l10,10 v${h - 10} h${-w} z" fill="${fill}" stroke="#b39b3c"/>`;
  else shapeSvg = `<rect x="${l}" y="${tp}" width="${w}" height="${h}" rx="5" fill="${fill}" stroke="#3a5ba8"/>`;
  const label = n.title ? text(x, tp + 13, n.title, 12, { bold: true }) + text(x, y + 8, t, size - 1) : text(x, y, t, size, { bold: n.bold });
  return shapeSvg + label;
}
// the point where the line from the node centre towards (px, py) leaves the node
function border(n, px, py) {
  const { x, y, w = 150, h = 44, shape = 'box' } = n, dx = px - x, dy = py - y;
  if (!dx && !dy) return [x, y];
  if (shape === 'actor') { const k = 30 / Math.max(Math.abs(dx), Math.abs(dy)); return [x + dx * k, y + dy * k]; }
  if (shape === 'ellipse') { const k = 1 / Math.sqrt((dx * dx) / ((w / 2) ** 2) + (dy * dy) / ((h / 2) ** 2)); return [x + dx * k, y + dy * k]; }
  if (shape === 'diamond') { const k = 1 / (Math.abs(dx) / (w / 2) + Math.abs(dy) / (h / 2)); return [x + dx * k, y + dy * k]; }
  const k = Math.min(Math.abs((w / 2) / (dx || 1e-9)), Math.abs((h / 2) / (dy || 1e-9)));
  return [x + dx * k, y + dy * k];
}
function edge(e, byId) {
  const a = byId[e.from], b = byId[e.to], via = e.via ?? [];
  const p0 = border(a, ...(via[0] ?? [b.x, b.y])), p1 = border(b, ...(via[via.length - 1] ?? [a.x, a.y]));
  const pts = [p0, ...via, p1];
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const dash = e.dash ? ' stroke-dasharray="5 4"' : '';
  let svg = `<path d="${d}" fill="none" stroke="#333" stroke-width="1.2"${dash}${e.noArrow ? '' : ' marker-end="url(#arr)"'}/>`;
  if (e.label) {
    const [lx, ly] = e.at ?? (() => { const i = Math.floor((pts.length - 1) / 2); return [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2]; })();
    const lw = Math.max(...String(e.label).split('\n').map((s) => s.length)) * 6.3 + 8, lh = String(e.label).split('\n').length * 13 + 4;
    svg += `<rect x="${lx - lw / 2}" y="${ly - lh / 2}" width="${lw}" height="${lh}" fill="#fff" opacity="0.92"/>` + text(lx, ly, e.label, 10.5, { italic: true, color: '#333' });
  }
  return svg;
}
function diagram(file, W, H, nodes, edges, title) {
  const byId = Object.fromEntries(nodes.filter((n) => n.id).map((n) => [n.id, n]));
  const lanes = nodes.filter((n) => n.shape === 'lane'), rest = nodes.filter((n) => n.shape !== 'lane');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Helvetica Neue, Arial, sans-serif">
<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#333"/></marker></defs>
<rect width="${W}" height="${H}" fill="#fff"/>
${title ? text(W / 2, 16, title, 13, { bold: true }) : ''}
${lanes.map(node).join('\n')}
${edges.map((e) => edge(e, byId)).join('\n')}
${rest.map(node).join('\n')}
</svg>\n`;
  writeFileSync(join(OUT, file), svg);
  console.log(`${file} ${W}x${H}`);
}

// ─── 1. use-case diagram ───
{
  const uc = (id, x, y, t, w = 200) => ({ id, x, y, w, h: 38, shape: 'ellipse', t });
  diagram('d-usecase.svg', 940, 600, [
    { shape: 'lane', x: 510, y: 305, w: 640, h: 560, t: 'Skyline Stack (webová aplikácia)' },
    { shape: 'lane', x: 690, y: 330, w: 250, h: 420, t: 'Herná scéna', fill: '#f1f5ff' },
    { id: 'hrac', shape: 'actor', x: 80, y: 250, t: 'Hráč' },
    { id: 'st', shape: 'actor', x: 870, y: 500, t: 'localStorage' },
    uc('u1', 330, 70, 'Hrať príbeh (štvrť Košice)'), uc('u2', 330, 128, 'Vlastná hra (Custom run)'),
    uc('u6', 330, 186, 'Hrať Vianočné Košice'), uc('u3', 330, 244, 'Nastaviť hru\n(jazyk, grafika, zvuk)'),
    uc('u4', 330, 302, 'Zobraziť najlepšie skóre'), uc('u5', 330, 360, 'Zobraziť návod a About'),
    uc('u7', 330, 418, 'Pozastaviť, reštartovať,\nukončiť beh'), uc('u8', 330, 480, 'Zadať meno a uložiť skóre'),
    uc('u9', 330, 540, 'Vynulovať skóre (2× klik)'),
    uc('g6', 690, 160, 'Let kamery na parcelu', 210), uc('g7', 690, 212, 'Dialóg a tutoriál s Ferom', 210),
    uc('g1', 690, 264, 'Pustiť blok (Space, klik)', 210), uc('g2', 690, 316, 'Spomalenie (Shift)', 210),
    uc('g3', 690, 368, 'Kotva (A), Steady (S)', 210), uc('g4', 690, 420, 'Kamera (C), zvuk (M)', 210),
    uc('g5', 690, 472, 'Voľná kamera (F)', 210),
    { id: 'gs', x: 566, y: 300, w: 2, h: 2, shape: 'box', fill: 'none' },
  ], [
    ...['u1', 'u2', 'u6', 'u3', 'u4', 'u5', 'u7', 'u8', 'u9'].map((t) => ({ from: 'hrac', to: t, noArrow: true })),
    { from: 'u1', to: 'gs', dash: true, label: '«include»', at: [520, 150] }, { from: 'u2', to: 'gs', dash: true }, { from: 'u6', to: 'gs', dash: true },
    { from: 'st', to: 'u8', noArrow: true, via: [[870, 560], [470, 560], [470, 480]] }, { from: 'st', to: 'u3', noArrow: true, via: [[870, 30], [470, 30], [470, 244]] },
  ]);
}

// ─── 2. module (dependency) diagram: main imports only, straight arrows (the full table is in the system manual) ───
{
  const m = (id, x, y, t, kind, w = 140, h = 44) => ({ id, x, y, w, h, t, kind, size: 12 });
  diagram('d-modules.svg', 960, 640, [
    { shape: 'lane', x: 480, y: 80, w: 940, h: 104, t: 'Vstup a rozhranie (DOM)', fill: '#fbf8ff' },
    { shape: 'lane', x: 480, y: 250, w: 940, h: 222, t: 'Adaptér a vykresľovanie', fill: '#f7f9ff' },
    { shape: 'lane', x: 480, y: 432, w: 940, h: 124, t: 'Čisté jadro', fill: '#eef5ff' },
    { shape: 'lane', x: 480, y: 573, w: 940, h: 120, t: 'Údaje, knižnice a testy', fill: '#f5fbf7' },
    m('index', 100, 90, 'index.html\n(obrazovky, HUD)', 'skin'), m('main', 300, 90, 'main.ts\nslučka snímok', 'skin'),
    m('ui', 500, 90, 'ui.ts\nmenu, vstup', 'skin'), m('story', 700, 90, 'story-ui.ts,\ntutorial-ui.ts', 'skin'), m('strings', 880, 90, 'strings.ts, lang/*\ntexty v 3 jazykoch', 'skin', 126),
    m('game', 130, 205, 'game.ts\nadaptér behu', 'box'), m('world', 370, 205, 'world.ts\nrenderer, obloha', 'box'), m('post', 540, 205, 'post.ts, csm.ts,\ntaa.ts', 'box', 120), m('snow', 700, 216, 'weather-look.ts, haze.ts,\nblizzard.ts, weather-air.ts', 'box', 178), m('audio', 865, 205, 'audio.ts, music.ts,\nweather-sound.ts', 'box', 122),
    m('ent', 75, 305, 'entities.ts\nbloky, žeriav', 'box', 116), m('level', 215, 305, 'level-scene.ts\nscéna parcely', 'box', 130), m('near', 400, 305, 'near-ring.ts, far-ring.ts,\nfar-city.ts', 'box', 170),
    m('fx', 600, 305, 'fx.ts, low-batch.ts,\ncars.ts, buses.ts, trams.ts', 'box', 176), m('tiles', 820, 305, 'city-tiles.ts,\ncity-furniture.ts', 'box'),
    m('run', 130, 440, 'core/run.ts\npravidlá behu', 'core'), m('phys', 320, 440, 'physics.ts\nveža, žeriav, vietor', 'core'), m('wx', 500, 440, 'core/weather.ts, blizzard.ts,\nweather-air.ts, haze-amount.ts,\nweather-sound.ts', 'core', 196, 54),
    m('road', 680, 440, 'core/road-plan.ts,\ncrossing-lines.ts,\nroad-traffic.ts', 'core', 140, 54), m('ctiles', 860, 440, 'core/city-tiles.ts,\nplacement.ts, courts.ts,\nstreet-surface.ts', 'core', 156, 54),
    m('three', 150, 590, 'vendor/three.module.js\n(Three.js r160)', 'ext', 170), m('assets', 400, 590, 'assets/levels/kosice\nGLB, OSM JSON, .bin', 'data', 180),
    m('settings', 640, 590, 'settings.ts, config.ts\n→ localStorage, čísla', 'data', 180), m('tests', 860, 590, 'tests/core (Vitest)\ntests/browser', 'ext', 150),
  ], [
    { from: 'index', to: 'main', dash: true }, { from: 'main', to: 'ui' }, { from: 'ui', to: 'story' }, { from: 'story', to: 'strings' },
    { from: 'main', to: 'game' }, { from: 'main', to: 'world' }, { from: 'main', to: 'post' }, { from: 'main', to: 'audio' }, { from: 'main', to: 'snow' }, { from: 'snow', to: 'wx', via: [[640, 258], [500, 258]] }, { from: 'ui', to: 'tiles', via: [[791, 160], [791, 255]] },
    { from: 'game', to: 'ent' }, { from: 'game', to: 'level' }, { from: 'level', to: 'near' }, { from: 'world', to: 'fx' }, { from: 'world', to: 'road' },
    { from: 'game', to: 'run' }, { from: 'run', to: 'phys' }, { from: 'run', to: 'wx', via: [[130, 485], [500, 485]] },
    { from: 'tiles', to: 'ctiles' }, { from: 'near', to: 'ctiles' }, { from: 'near', to: 'assets', label: 'OSM údaje', at: [400, 515] },
    { from: 'tests', to: 'ctiles', dash: true, label: 'testy jadra' },
  ]);
}

// ─── 3. the frame loop ───
diagram('d-loop.svg', 760, 760, [
  { id: 's', shape: 'round', x: 230, y: 40, w: 220, t: 'requestAnimationFrame(frame)' },
  { id: 'h', shape: 'diamond', x: 230, y: 115, w: 200, h: 60, t: 'karta skrytá?' },
  { id: 'r', x: 230, y: 200, w: 260, t: 'rdt = min(0,1 s, now − last)' },
  { id: 'p', shape: 'diamond', x: 230, y: 285, w: 230, h: 70, t: 'stav play / over\na nie je pauza?' },
  { id: 'a', x: 230, y: 375, w: 280, t: 'acc += rdt · timeScale\n(spomalenie: 0,4)' },
  { id: 'q', shape: 'diamond', x: 230, y: 465, w: 250, h: 70, t: 'acc ≥ DT (1/120 s)\na kroky < 24?' },
  { id: 'st', x: 595, y: 465, w: 250, h: 56, t: 'game.step(DT): Run.step,\nudalosti → Game.handle,\nkrok trosiek' },
  { id: 'z', x: 230, y: 555, w: 260, t: 'ak 24 krokov: acc = 0\n(bez dobiehania)' },
  { id: 'rd', x: 230, y: 650, w: 300, h: 70, t: 'render(rdt): kamera, žeriav, CityTiles,\npočasie, doprava, ľudia, zvuk, hudba,\nrenderFrame() (post-processing), HUD' },
  { id: 'e', shape: 'round', x: 230, y: 730, w: 160, h: 34, t: 'ďalší snímok' },
  { id: 'n', shape: 'note', x: 580, y: 300, w: 270, h: 76, t: 'Pevný krok simulácie: výsledok\nnezávisí od FPS. Doprava má vlastný\npevný krok 1/30 s (najviac 6 krokov\nza snímok).' },
], [
  { from: 's', to: 'h' }, { from: 'h', to: 'r', label: 'nie' }, { from: 'h', to: 'e', label: 'áno', via: [[40, 115], [40, 730]] },
  { from: 'r', to: 'p' }, { from: 'p', to: 'a', label: 'áno' }, { from: 'p', to: 'rd', label: 'nie (acc = 0)', via: [[440, 285], [440, 610]], at: [440, 350] },
  { from: 'a', to: 'q' }, { from: 'q', to: 'st', label: 'áno', at: [396, 465] }, { from: 'st', to: 'q', via: [[595, 410], [370, 410]], at: [530, 410], label: 'acc −= DT' },
  { from: 'q', to: 'z', label: 'nie' }, { from: 'z', to: 'rd' }, { from: 'rd', to: 'e' },
]);

// ─── 4. one physics step of the run ───
diagram('d-physics.svg', 950, 550, [
  { id: 's', shape: 'round', x: 215, y: 24, w: 200, h: 34, t: 'Run.step(dt)' },
  { id: 'w', x: 215, y: 82, w: 330, t: 'počasie poschodia: weatherAt(n);\nvietor windAt(t, n) = rýchlosť·(cos a, sin a)' },
  { id: 'hk', x: 215, y: 144, w: 330, t: 'hák: hookAt(t, n) – kyvadlo + náklon vetra\n(obmedzený capLean, Steady tlmí)' },
  { id: 'b', shape: 'diamond', x: 215, y: 215, w: 200, h: 60, t: 'stav bloku?' },
  { id: 'hang', x: 482, y: 215, w: 160, t: 'hang: blok visí\nna háku' },
  { id: 'fly', x: 215, y: 290, w: 330, t: 'fall: Tower.fly – gravitácia G = 30,\nunášanie vetrom, test dopadu' },
  { id: 'res', shape: 'diamond', x: 215, y: 367, w: 200, h: 66, t: 'výsledok letu?' },
  { id: 'miss', x: 482, y: 367, w: 160, t: 'miss → strata života' },
  { id: 'j', x: 215, y: 445, w: 340, t: 'offset = max(|dx|, |dz|) / W → Perfect ≤ 8 %,\nGood ≤ 25 %, Risky ≤ 50 %, inak skĺznutie' },
  { id: 'pl', x: 215, y: 507, w: 340, t: 'Tower.place: nové poschodie, impulz kývania\n(Perfect: vycentrovanie, tlmenie 0,85)' },
  { id: 'sw', x: 775, y: 215, w: 320, t: 'Tower.step: tlmený oscilátor (polo-implicitný\nEuler), zemetrasenie, kotva' },
  { id: 'cc', shape: 'diamond', x: 775, y: 305, w: 250, h: 72, t: 'r > 1 dlhšie\nako 0,3 s?' },
  { id: 'col', x: 775, y: 397, w: 210, t: 'collapse: horné poschodia\npadajú, settle(), −1 život' },
  { id: 'e', shape: 'round', x: 775, y: 470, w: 200, h: 34, t: 'udalosti → drain()' },
], [
  { from: 's', to: 'w' }, { from: 'w', to: 'hk' }, { from: 'hk', to: 'b' }, { from: 'b', to: 'hang', label: 'hang', at: [355, 215] }, { from: 'b', to: 'fly', label: 'fall' },
  { from: 'hang', to: 'sw' },
  { from: 'fly', to: 'res' }, { from: 'res', to: 'miss', label: 'miss', at: [355, 367] }, { from: 'res', to: 'j', label: 'land' },
  { from: 'res', to: 'sw', label: 'žiadny\n(letí)', via: [[22, 367], [22, 540], [585, 540], [585, 215]], at: [70, 367] },
  { from: 'j', to: 'pl' }, { from: 'pl', to: 'sw', via: [[585, 507], [585, 215]] }, { from: 'miss', to: 'sw', via: [[585, 367], [585, 215]] }, { from: 'sw', to: 'cc' },
  { from: 'cc', to: 'col', label: 'áno' }, { from: 'cc', to: 'e', label: 'nie', via: [[930, 305], [930, 470]], at: [930, 390] }, { from: 'col', to: 'e' },
]);

// ─── 5. one traffic step ───
diagram('d-traffic.svg', 760, 760, [
  { id: 's', shape: 'round', x: 280, y: 36, w: 260, t: 'RoadTraffic.advance(dt, tick)' },
  { id: 'a', x: 280, y: 105, w: 330, t: 'zhromaždiť čas snímky; celé kroky STEP = 1/30 s,\nnajviac MAX_STEPS = 6 za snímok' },
  { id: 'so', x: 280, y: 185, w: 330, t: '1. zoradiť vozidlá na úseky jazdných pruhov,\nnájsť prvé vozidlo na každom' },
  { id: 'pl', x: 280, y: 280, w: 380, h: 80, t: '2. plan(v): cieľová rýchlosť = min(cestovná, zákruta √(A_LAT·R),\nsafeSpeed za vozidlom vpredu, stop pred čiarou bez povolenia,\nsemafor lightState(t), priechod s chodcom, električka/autobus)' },
  { id: 'mv', x: 280, y: 380, w: 330, t: '3. move(v): zrýchliť (2,5 m/s²) / brzdiť (≤ 8 m/s²),\nposunúť po pruhu, prejsť na ďalší úsek' },
  { id: 'lt', x: 280, y: 460, w: 330, t: '4. parkoviská, cestovný poriadok autobusov\na električiek, vstup nových áut na okraji' },
  { id: 'tk', x: 280, y: 540, w: 330, t: '5. tick: hodiny návestidiel, chodci\nna priechodoch (stepCrossWalker)' },
  { id: 'q', shape: 'diamond', x: 280, y: 630, w: 230, h: 66, t: 'ďalší celý krok?' },
  { id: 'dr', x: 280, y: 720, w: 330, t: 'vykreslenie: poloha medzi krokmi (alpha),\nmatice inštancií áut' },
  { id: 'n', shape: 'note', x: 625, y: 280, w: 230, h: 120, t: 'Rezervácia križovatky: vozidlo\nvojde, iba ak má povolený\npohyb (zelená, voľný cieľový\npruh, nikto v spoločnom úseku,\nžiadny chodec), takže\nkrižovatka sa nezablokuje.' },
], [
  { from: 's', to: 'a' }, { from: 'a', to: 'so' }, { from: 'so', to: 'pl' }, { from: 'pl', to: 'mv' }, { from: 'mv', to: 'lt' }, { from: 'lt', to: 'tk' }, { from: 'tk', to: 'q' },
  { from: 'q', to: 'so', label: 'áno', via: [[60, 630], [60, 185]] }, { from: 'q', to: 'dr', label: 'nie' }, { from: 'n', to: 'pl', dash: true, noArrow: true },
]);

// ─── 6. a turn: drop, land, score, next floor ───
diagram('d-turn.svg', 760, 940, [
  { id: 's', shape: 'round', x: 300, y: 36, w: 220, t: 'nový blok visí na háku' },
  { id: 'k', shape: 'diamond', x: 300, y: 110, w: 250, h: 66, t: 'hráč stlačí Space /\nklikne / ťukne?' },
  { id: 'd', x: 300, y: 195, w: 330, t: 'Run.drop(): blok padá, zdedí 35 %\nrýchlosti háku' },
  { id: 'l', shape: 'diamond', x: 300, y: 285, w: 250, h: 70, t: 'blok dopadol\nna vrch veže?' },
  { id: 'm', x: 640, y: 285, w: 190, t: 'Miss: −1 život' },
  { id: 'o', shape: 'diamond', x: 300, y: 380, w: 250, h: 70, t: 'offset > 0,5 šírky\nbloku?' },
  { id: 'sl', x: 640, y: 380, w: 190, t: 'skĺznutie: −1 život' },
  { id: 'kind', x: 300, y: 470, w: 340, t: 'hodnotenie: Perfect / Good / Risky\n(okno podľa obťažnosti)' },
  { id: 'sc', x: 300, y: 550, w: 340, t: 'skóre += (10 + 15 pri Perfect) · min(5; 1 + 0,5 · combo)\n· zlatý (2×) · obťažnosť' },
  { id: 'st', shape: 'diamond', x: 300, y: 645, w: 250, h: 70, t: 'veža stabilná\n(r ≤ 1)?' },
  { id: 'c', x: 640, y: 645, w: 190, t: 'zrútenie horných\nposchodí: −1 život' },
  { id: 't', shape: 'diamond', x: 300, y: 740, w: 250, h: 66, t: 'dosiahnutý cieľ\nposchodí?' },
  { id: 'lv', shape: 'diamond', x: 640, y: 740, w: 190, h: 66, t: 'zostal\nživot?' },
  { id: 'next', x: 300, y: 830, w: 250, t: 'ďalší blok na háku\n(po pristátí žeriav stúpa)' },
  { id: 'win', shape: 'round', x: 80, y: 900, w: 150, h: 36, t: 'parcela splnená\n(hviezdy)' },
  { id: 'over', shape: 'round', x: 640, y: 900, w: 150, h: 36, t: 'koniec behu' },
], [
  { from: 's', to: 'k' }, { from: 'k', to: 'k', via: [[460, 110], [460, 70], [300, 70]], label: 'nie (kyvadlo)', at: [480, 70] }, { from: 'k', to: 'd', label: 'áno' },
  { from: 'd', to: 'l' }, { from: 'l', to: 'm', label: 'nie' }, { from: 'l', to: 'o', label: 'áno' }, { from: 'o', to: 'sl', label: 'áno' }, { from: 'o', to: 'kind', label: 'nie' },
  { from: 'kind', to: 'sc' }, { from: 'sc', to: 'st' }, { from: 'st', to: 'c', label: 'nie (0,3 s)' }, { from: 'st', to: 't', label: 'áno' },
  { from: 't', to: 'win', label: 'áno', via: [[80, 740]] }, { from: 't', to: 'next', label: 'nie' }, { from: 'next', to: 's', via: [[60, 830], [60, 36]] },
  { from: 'm', to: 'lv', via: [[760, 285], [760, 740]] }, { from: 'sl', to: 'lv', via: [[745, 380], [745, 700], [640, 700]] }, { from: 'c', to: 'lv' },
  { from: 'lv', to: 'next', label: 'áno', via: [[640, 830]] }, { from: 'lv', to: 'over', label: 'nie' },
]);

// ─── 7. streaming of the city corridor (sequence) ───
{
  const cols = [['ui', 90, 'ui.ts\n(štart parcely)'], ['ct', 280, 'CityTiles\n(city-tiles.ts)'], ['core', 470, 'core/city-tiles.ts'], ['net', 640, 'assets/…/corridor\n(JSON dlaždíc)'], ['gpu', 800, 'scéna / GPU']];
  const nodes = cols.map(([id, x, t]) => ({ id, x, y: 40, w: 150, h: 44, t, kind: 'box' }));
  const life = cols.map(([id, x]) => ({ shape: 'lane', x, y: 395, w: 2, h: 690, t: '', fill: '#999' }));
  const msgs = [
    ['ui', 'ct', 100, 'need(dráha letu)'], ['ct', 'core', 135, 'chunksNear(body dráhy, flightView)'], ['core', 'ct', 170, 'zoznam chunkov (2×2 dlaždice)', true],
    ['ui', 'ct', 215, 'ensure(chunky) za loaderom'], ['ct', 'net', 255, 'fetch <i>_<j>.json (najbližší prvý)'], ['net', 'ct', 290, 'trojuholníky, budovy, cesty', true],
    ['ct', 'gpu', 330, 'meshe chunku (pár na materiál),\nupload textúr, kompilácia shaderov'], ['ct', 'ui', 380, 'Promise splnený → let začína', true],
    ['ui', 'ct', 440, 'každý snímok: update(kamera, mód, dosah)'], ['ct', 'gpu', 480, 'zobraziť chunky v dosahu (view, počas letu flightView),\ndetail (obrubníky, koľajnice) do detail / flightDetail m'],
    ['ct', 'gpu', 540, 'skryť far-city domy pod zobrazeným chunkom\n(vertex shader) a terén pod ním'], ['ct', 'ct', 600, 'na pozadí: ďalšie chunky, budget 4 ms/snímok'],
    ['ct', 'gpu', 660, 'po lete: posunúť koreň koridoru na novú parcelu'],
  ];
  const X = Object.fromEntries(cols.map(([id, x]) => [id, x]));
  const edges = [];
  for (const [a, b, y, t, back] of msgs) {
    const id1 = `m${y}a`, id2 = `m${y}b`;
    if (a === b) { nodes.push({ id: id1, shape: 'note', x: X[a] + 122, y, w: 224, h: 34, t, size: 10 }); continue; }
    nodes.push({ id: id1, x: X[a], y, w: 1, h: 1, shape: 'box', fill: 'none' }, { id: id2, x: X[b], y, w: 1, h: 1, shape: 'box', fill: 'none' });
    edges.push({ from: id1, to: id2, label: t, dash: !!back, at: [(X[a] + X[b]) / 2, y - (t.includes('\n') ? 20 : 12)] });
  }
  diagram('d-streaming.svg', 900, 750, [...life, ...nodes], edges);
}

// ─── 8. the dialogue tree of the menus (user manual) ───
{
  const b = (id, x, y, t, w = 150) => ({ id, x, y, w, h: 42, t, size: 12 });
  diagram('d-dialog-tree.svg', 940, 650, [
    { id: 'boot', shape: 'round', x: 470, y: 30, w: 220, h: 36, t: 'Spustenie: načítanie (boot)' },
    b('title', 470, 100, 'Hlavná ponuka (sTitle)', 200),
    b('new', 120, 190, 'Play → New Game'), b('sc', 360, 190, 'High scores'), b('set', 580, 190, 'Settings\n(jazyk, zvuk, grafika)'), b('help', 800, 190, 'How to play\n(+ About)'),
    { ...b('cust', 72, 285, 'Custom run:\nmiesto, počasie,\nposchodia', 130), h: 56 }, b('dist', 222, 285, 'Districts: Kosice,\nNewtown, Christmas', 150),
    b('diff', 72, 370, 'Difficulty\nEasy/Normal/Hard', 130), b('map', 222, 370, 'District map\n(5 parciel)', 150),
    b('load', 300, 455, 'Plot loader'), b('fly', 470, 455, 'Let kamery\n(Space preskočí)'), b('story', 640, 455, 'Briefing Fera /\ntutoriál'),
    b('play', 470, 535, 'Herná scéna (HUD)', 200),
    b('pause', 140, 535, 'Pause: Resume, Restart*,\nSettings, Quit* → hl. ponuka', 200), b('free', 800, 535, 'Voľná kamera (F)'),
    { shape: 'note', x: 112, y: 600, w: 190, h: 40, size: 11, t: '* otázka, ak by sa stratil beh\nalebo neuložené skóre' },
    b('res', 300, 610, 'Plot result:\nNext / Map / Retry', 170), b('over', 520, 610, 'Game over / výsledok:\nmeno, Play again*, Menu*', 190), b('fin', 770, 610, 'Finále a titulky\n(po poslednej parcele)', 190),
  ], [
    { from: 'boot', to: 'title' }, { from: 'title', to: 'new' }, { from: 'title', to: 'sc' }, { from: 'title', to: 'set' }, { from: 'title', to: 'help' },
    { from: 'new', to: 'cust' }, { from: 'new', to: 'dist' }, { from: 'cust', to: 'diff' }, { from: 'dist', to: 'map' },
    { from: 'diff', to: 'play', label: 'Start game (bez letu)', via: [[72, 495], [400, 495]], at: [185, 495] }, { from: 'map', to: 'load', label: 'Play' }, { from: 'load', to: 'fly' }, { from: 'fly', to: 'story' },
    { from: 'story', to: 'play', via: [[640, 535]] }, { from: 'fly', to: 'play' }, { from: 'play', to: 'pause', label: 'P / Esc' }, { from: 'play', to: 'free' },
    { from: 'play', to: 'res', label: 'príbeh' }, { from: 'play', to: 'over', label: 'Custom run' }, { from: 'res', to: 'fin', via: [[300, 640], [770, 640]], dash: true },
  ]);
}

// ─── 9. the render pipeline per preset ───
{
  const p = (id, x, y, t, kind = 'box', w = 138) => ({ id, x, y, w, h: 46, t, kind, size: 13 });
  diagram('d-pipeline.svg', 960, 330, [
    { shape: 'lane', x: 480, y: 70, w: 940, h: 90, t: 'Low' }, { shape: 'lane', x: 480, y: 170, w: 940, h: 90, t: 'Medium' }, { shape: 'lane', x: 480, y: 270, w: 940, h: 90, t: 'High' },
    p('l1', 130, 80, 'RenderPass\n(bez tieňov)'), p('l2', 290, 80, 'OutputPass\nACES, sRGB'), p('l3', 450, 80, 'FXAA'),
    p('m1', 130, 180, 'RenderPass\n+ tieň 2048²'), p('m2', 290, 180, 'UnrealBloom'), p('m3', 450, 180, 'OutputPass'), p('m4', 610, 180, 'Farebný grade\n(per level)'), p('m5', 770, 180, 'SMAA'),
    p('h1', 130, 280, 'RenderPass + CSM\n3 kaskády, hĺbka', 'box', 140), p('h2', 290, 280, 'GTAO (pol.\nrozlíšenie, hĺbka)'), p('h3', 450, 280, 'UnrealBloom'), p('h4', 610, 280, 'OutputPass\n+ grade'), { ...p('h5', 775, 280, 'TAA (Halton 2,3,\nYCoCg clip), RCAS,\nlaná žeriava', 'box', 150), h: 60 },
  ], [
    { from: 'l1', to: 'l2' }, { from: 'l2', to: 'l3' }, { from: 'm1', to: 'm2' }, { from: 'm2', to: 'm3' }, { from: 'm3', to: 'm4' }, { from: 'm4', to: 'm5' },
    { from: 'h1', to: 'h2' }, { from: 'h2', to: 'h3' }, { from: 'h3', to: 'h4' }, { from: 'h4', to: 'h5' },
  ]);
}

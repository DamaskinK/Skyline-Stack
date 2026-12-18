// "Thunder of Zeus" (S0014 01): all the art of the slot, drawn here as SVG strings (no downloaded image, nothing to credit).
// Palette: storm blue, marble white, bronze, with electric cyan and a lightning yellow for the sparks. No pink, no purple.
import type { SymId } from './core/zeus-slot.js';

const C = { deep: '#0b1f3a', storm: '#17426f', sky: '#2b6aa3', mist: '#8fd0f0', spark: '#ffe27a', white: '#fffdf5', marble: '#f1ede1', marbleDk: '#c9c2ac', stone: '#8d8672',
  bronze: '#b87a35', bronzeDk: '#6b4118', gold: '#e2b061', skin: '#e8c8a4' };

/** Gradients shared by every symbol; the sprite is put into the page once. */
const DEFS = `<defs>
<linearGradient id="zg-aqua" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7ee6f2"/><stop offset=".55" stop-color="#2aa9c4"/><stop offset="1" stop-color="#0b6a86"/></linearGradient>
<linearGradient id="zg-green" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8be8a8"/><stop offset=".55" stop-color="#2fae67"/><stop offset="1" stop-color="#136a3f"/></linearGradient>
<linearGradient id="zg-amber" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe29a"/><stop offset=".55" stop-color="#eba22c"/><stop offset="1" stop-color="#a45f0c"/></linearGradient>
<linearGradient id="zg-coral" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffb08a"/><stop offset=".55" stop-color="#e2523a"/><stop offset="1" stop-color="#8f2416"/></linearGradient>
<linearGradient id="zg-bronze" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f0c780"/><stop offset=".5" stop-color="#b87a35"/><stop offset="1" stop-color="#5c3510"/></linearGradient>
<linearGradient id="zg-marble" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#e3dece"/><stop offset="1" stop-color="#b9b29b"/></linearGradient>
<linearGradient id="zg-clay" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7a3d1c"/><stop offset=".35" stop-color="#d27a3e"/><stop offset="1" stop-color="#6e3418"/></linearGradient>
<linearGradient id="zg-storm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b6aa3"/><stop offset="1" stop-color="#0b1f3a"/></linearGradient>
<radialGradient id="zg-orb" cx=".38" cy=".32" r=".8"><stop offset="0" stop-color="#e7fbff"/><stop offset=".35" stop-color="#4fb8ea"/><stop offset="1" stop-color="#0b2e5c"/></radialGradient>
<radialGradient id="zg-coin" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#fff6cf"/><stop offset=".45" stop-color="#e2b061"/><stop offset="1" stop-color="#7a4a16"/></radialGradient>
<path id="zg-bolt" d="M24 0 L2 70 L17 70 L8 140 L40 48 L24 48 L36 0 Z"/>
</defs>`;

/** Leaves round a centre, for the wreath symbol and for Zeus's laurel. */
function leaves(cx: number, cy: number, r: number, from: number, to: number, n: number, len: number, a: string, b: string): string {
  let s = '';
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1), ang = (from + (to - from) * t) * Math.PI / 180, x = cx + Math.cos(ang) * r, y = cy + Math.sin(ang) * r, rot = from + (to - from) * t + 90;
    s += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${(len * 0.38).toFixed(1)}" ry="${len}" transform="rotate(${rot.toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})" fill="${i % 2 ? a : b}" stroke="#0e3a22" stroke-width=".8"/>`;
  }
  return s;
}

const SYMBOLS: Record<SymId, string> = {
  drop: `<path d="M32 4 C30 14 11 30 11 43 a21 21 0 0 0 42 0 C53 30 34 14 32 4Z" fill="url(#zg-aqua)" stroke="#06485c" stroke-width="2"/><path d="M22 40 C22 33 27 28 31 24" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" opacity=".75"/><circle cx="40" cy="50" r="3" fill="#fff" opacity=".35"/>`,
  lozenge: `<path d="M32 4 L57 32 L32 60 L7 32Z" fill="url(#zg-green)" stroke="#0c4a2a" stroke-width="2"/><path d="M32 4 L57 32 L32 32Z" fill="#fff" opacity=".28"/><path d="M7 32 L32 32 L32 60Z" fill="#000" opacity=".18"/><path d="M32 4 L32 60 M7 32 L57 32" stroke="#0c4a2a" stroke-width="1" opacity=".5"/>`,
  oval: `<ellipse cx="32" cy="32" rx="26" ry="19" transform="rotate(-24 32 32)" fill="url(#zg-amber)" stroke="#6e3e06" stroke-width="2"/><ellipse cx="32" cy="32" rx="17" ry="11" transform="rotate(-24 32 32)" fill="#fff" opacity=".18"/><ellipse cx="24" cy="25" rx="7" ry="3.2" transform="rotate(-30 24 25)" fill="#fff" opacity=".75"/>`,
  star: `<path d="M32 3 L39 25 L61 32 L39 39 L32 61 L25 39 L3 32 L25 25Z" fill="url(#zg-coral)" stroke="#6a170c" stroke-width="2" stroke-linejoin="round"/><path d="M32 3 L39 25 L32 32 L25 25Z" fill="#fff" opacity=".3"/><circle cx="32" cy="32" r="5" fill="#fff" opacity=".45"/>`,
  amphora: `<path d="M18 6 h28 v5 H18z" fill="url(#zg-bronze)" stroke="${C.bronzeDk}" stroke-width="1.5"/><path d="M24 11 H40 L39 20 C51 24 54 35 51 45 C49 54 41 59 32 59 C23 59 15 54 13 45 C10 35 13 24 25 20Z" fill="url(#zg-clay)" stroke="#3d1c0a" stroke-width="2"/><path d="M25 15 C9 14 8 31 17 33 M39 15 C55 14 56 31 47 33" fill="none" stroke="url(#zg-bronze)" stroke-width="3.5" stroke-linecap="round"/><path d="M14 36 H50 M14 47 H50" stroke="#f3d9a8" stroke-width="2"/><path d="M17 40 h4 v3 h4 v-3 h4 v3 h4 v-3 h4 v3 h4 v-3 h4" fill="none" stroke="#f3d9a8" stroke-width="1.6"/><rect x="25" y="58" width="14" height="4" rx="1.5" fill="url(#zg-bronze)"/>`,
  wreath: `<g>${leaves(32, 33, 22, 100, 440, 18, 7.5, '#3fae5f', '#79cf6a')}</g><circle cx="32" cy="33" r="22" fill="none" stroke="#1b5a35" stroke-width="1.2" opacity=".8"/><path d="M32 54 l-9 8 6 -1 3 -5 3 5 6 1z" fill="url(#zg-bronze)" stroke="${C.bronzeDk}" stroke-width="1"/><circle cx="32" cy="55" r="3.2" fill="${C.gold}" stroke="${C.bronzeDk}" stroke-width="1"/>`,
  lyre: `<path d="M17 9 C7 26 12 46 26 53 H38 C52 46 57 26 47 9" fill="none" stroke="url(#zg-bronze)" stroke-width="6" stroke-linecap="round"/><path d="M13 12 H51" stroke="url(#zg-bronze)" stroke-width="5" stroke-linecap="round"/><g stroke="${C.marble}" stroke-width="1.6"><path d="M23 13 V50 M28 13 V50 M32 13 V50 M36 13 V50 M41 13 V50"/></g><circle cx="15" cy="9" r="4" fill="${C.gold}" stroke="${C.bronzeDk}" stroke-width="1.4"/><circle cx="49" cy="9" r="4" fill="${C.gold}" stroke="${C.bronzeDk}" stroke-width="1.4"/><rect x="20" y="50" width="24" height="9" rx="3" fill="url(#zg-bronze)" stroke="${C.bronzeDk}" stroke-width="1.5"/>`,
  owl: `<path d="M14 18 L21 28 H43 L50 18 C54 28 54 46 46 54 C40 60 24 60 18 54 C10 46 10 28 14 18Z" fill="#6f8fb0" stroke="#1d3556" stroke-width="2"/><path d="M22 40 C22 52 42 52 42 40 C42 34 22 34 22 40Z" fill="${C.marble}" opacity=".9"/><path d="M26 44 q2 3 4 0 M34 44 q2 3 4 0 M30 49 q2 3 4 0" fill="none" stroke="${C.stone}" stroke-width="1.3"/><circle cx="23.5" cy="29" r="9" fill="${C.marble}" stroke="${C.bronzeDk}" stroke-width="2"/><circle cx="40.5" cy="29" r="9" fill="${C.marble}" stroke="${C.bronzeDk}" stroke-width="2"/><circle cx="23.5" cy="29" r="4.6" fill="#0b1f3a"/><circle cx="40.5" cy="29" r="4.6" fill="#0b1f3a"/><circle cx="25" cy="27.5" r="1.5" fill="#fff"/><circle cx="42" cy="27.5" r="1.5" fill="#fff"/><path d="M32 31 L28.5 38 H35.5Z" fill="${C.gold}" stroke="${C.bronzeDk}" stroke-width="1.2" stroke-linejoin="round"/><path d="M13 36 C9 46 14 52 18 52 M51 36 C55 46 50 52 46 52" fill="none" stroke="#1d3556" stroke-width="2" stroke-linecap="round"/>`,
  helmet: `<path d="M16 17 C20 3 44 3 48 17 C43 12 38 10 32 10 C26 10 21 12 16 17Z" fill="${C.sky}" stroke="${C.deep}" stroke-width="1.6"/><path d="M13 34 C13 18 22 11 32 11 C42 11 51 18 51 34 V49 C51 55 47 60 42 60 H39 V46 H25 V60 H22 C17 60 13 55 13 49Z" fill="url(#zg-bronze)" stroke="${C.bronzeDk}" stroke-width="2"/><path d="M18 28 H29 L28 37 H19Z M46 28 H35 L36 37 H45Z" fill="${C.deep}"/><path d="M29 26 H35 V46 H29Z" fill="#e8b866" stroke="${C.bronzeDk}" stroke-width="1.2"/><path d="M16 22 C24 17 40 17 48 22" fill="none" stroke="#f3d9a8" stroke-width="1.6"/>`,
  bolt: `<circle cx="32" cy="32" r="29" fill="url(#zg-orb)" stroke="${C.mist}" stroke-width="2.2"/><path d="M10 22 L18 25 L14 32 L21 33 M54 44 L47 40 L50 34 L44 33 M44 9 L40 15 L46 17" fill="none" stroke="#dff7ff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity=".8"/><use href="#zg-bolt" transform="translate(16.5 6) scale(.4)" fill="${C.spark}" stroke="#fff" stroke-width="3"/>`,
  temple: `<circle cx="32" cy="33" r="30" fill="url(#zg-storm)" stroke="${C.mist}" stroke-width="2"/><path d="M10 28 L32 11 L54 28Z" fill="url(#zg-marble)" stroke="${C.stone}" stroke-width="1.5" stroke-linejoin="round"/><use href="#zg-bolt" transform="translate(28 18) scale(.075 .09)" fill="${C.bronze}"/><rect x="11" y="28" width="42" height="4" fill="url(#zg-marble)" stroke="${C.stone}" stroke-width="1"/><g fill="url(#zg-marble)" stroke="${C.stone}" stroke-width="1"><rect x="14" y="33" width="5" height="17"/><rect x="23" y="33" width="5" height="17"/><rect x="36" y="33" width="5" height="17"/><rect x="45" y="33" width="5" height="17"/></g><rect x="9" y="50" width="46" height="4" fill="url(#zg-marble)" stroke="${C.stone}" stroke-width="1"/><rect x="6" y="54" width="52" height="4" fill="url(#zg-marble)" stroke="${C.stone}" stroke-width="1"/>`,
  mult: `<circle cx="32" cy="32" r="29" fill="url(#zg-coin)" stroke="${C.bronzeDk}" stroke-width="2.5"/><circle cx="32" cy="32" r="22.5" fill="none" stroke="${C.bronzeDk}" stroke-width="1.5" stroke-dasharray="3 3" opacity=".7"/><circle cx="32" cy="32" r="17" fill="${C.storm}" stroke="${C.mist}" stroke-width="2"/><path d="M13 10 L17 16 M50 8 L46 15 M56 38 L49 36 M9 46 L16 43" stroke="${C.spark}" stroke-width="2.2" stroke-linecap="round"/>`,
};

/** The hidden sprite: every symbol as <symbol id="zs-NAME">. */
export const SPRITE = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">${DEFS}${(Object.keys(SYMBOLS) as SymId[]).map((id) => `<symbol id="zs-${id}" viewBox="0 0 64 64">${SYMBOLS[id]}</symbol>`).join('')}</svg>`;
export const symbolSvg = (id: SymId): string => `<svg viewBox="0 0 64 64" aria-hidden="true"><use href="#zs-${id}"/></svg>`;

/** Zeus: white hair and beard, a laurel, a storm-blue cloak, a marble robe and the bolt. Two arms: resting, and raised (the figure's class `raised` swaps them). */
export const ZEUS_SVG = `<svg class="zeus-fig" viewBox="-10 -34 270 394" aria-hidden="true">
<defs>
<radialGradient id="zg-halo" cx=".5" cy=".4" r=".6"><stop offset="0" stop-color="${C.mist}" stop-opacity=".55"/><stop offset="1" stop-color="${C.mist}" stop-opacity="0"/></radialGradient>
<linearGradient id="zg-cloak" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3a7fb8"/><stop offset="1" stop-color="#0b2a4e"/></linearGradient>
</defs>
<circle class="z-halo" cx="125" cy="120" r="150" fill="url(#zg-halo)"/>
<path d="M62 134 C30 190 16 270 10 346 H238 C226 270 200 190 168 134Z" fill="url(#zg-cloak)" stroke="${C.deep}" stroke-width="3" stroke-linejoin="round"/>
<path d="M30 250 C60 262 80 262 110 252 M140 252 C170 262 195 260 220 248" fill="none" stroke="#6fb0de" stroke-width="2" opacity=".5"/>
<path d="M76 140 H152 C160 200 170 270 176 346 H52 C58 270 68 200 76 140Z" fill="url(#zg-marble)" stroke="${C.stone}" stroke-width="2.5" stroke-linejoin="round"/>
<path d="M90 160 C94 220 90 290 84 346 M114 150 C116 220 114 290 114 346 M140 160 C138 220 142 290 148 346" fill="none" stroke="${C.marbleDk}" stroke-width="2" opacity=".8"/>
<path d="M76 140 C100 170 130 170 152 140 L152 154 C130 186 98 186 76 154Z" fill="#e5dfcb" stroke="${C.stone}" stroke-width="2"/>
<rect x="72" y="204" width="86" height="12" rx="4" fill="url(#zg-bronze)" stroke="${C.bronzeDk}" stroke-width="2"/>
<g fill="${C.gold}" stroke="${C.bronzeDk}" stroke-width="1"><circle cx="88" cy="210" r="3.2"/><circle cx="114" cy="210" r="3.2"/><circle cx="140" cy="210" r="3.2"/></g>
<path d="M60 142 Q36 190 40 234" fill="none" stroke="${C.skin}" stroke-width="19" stroke-linecap="round"/>
<path d="M60 142 Q36 190 40 234" fill="none" stroke="#c99f78" stroke-width="3" stroke-linecap="round" opacity=".45" transform="translate(5 0)"/>
<rect x="30" y="170" width="22" height="9" rx="4" transform="rotate(-18 41 174)" fill="url(#zg-bronze)" stroke="${C.bronzeDk}" stroke-width="1.5"/>
<g class="z-arm-rest">
  <path d="M168 142 Q196 188 186 232" fill="none" stroke="${C.skin}" stroke-width="19" stroke-linecap="round"/>
  <rect x="172" y="170" width="22" height="9" rx="4" transform="rotate(20 183 174)" fill="url(#zg-bronze)" stroke="${C.bronzeDk}" stroke-width="1.5"/>
  <use href="#zg-bolt" transform="translate(166 150) scale(.7)" fill="${C.spark}" stroke="${C.bronzeDk}" stroke-width="3"/>
  <circle cx="186" cy="232" r="11" fill="${C.skin}"/>
</g>
<g class="z-arm-up">
  <g class="z-bolt-glow"><use href="#zg-bolt" transform="translate(176 -30)" fill="${C.spark}" stroke="#fff" stroke-width="3"/></g>
  <path d="M166 142 Q206 124 198 78" fill="none" stroke="${C.skin}" stroke-width="19" stroke-linecap="round"/>
  <rect x="172" y="122" width="22" height="9" rx="4" transform="rotate(-24 183 126)" fill="url(#zg-bronze)" stroke="${C.bronzeDk}" stroke-width="1.5"/>
  <circle cx="198" cy="74" r="11" fill="${C.skin}"/>
</g>
<path d="M82 80 C60 100 62 150 76 162 C66 120 78 108 90 100Z M138 80 C160 100 158 150 144 162 C154 120 142 108 130 100Z" fill="${C.white}" stroke="${C.marbleDk}" stroke-width="2"/>
<circle cx="110" cy="84" r="29" fill="${C.skin}" stroke="#a17a54" stroke-width="2"/>
<path d="M82 90 C80 138 94 170 110 178 C126 170 140 138 138 90 C130 112 122 118 110 118 C98 118 90 112 82 90Z" fill="${C.white}" stroke="${C.marbleDk}" stroke-width="2.4" stroke-linejoin="round"/>
<path d="M98 130 C102 150 106 160 110 168 M122 130 C118 150 114 160 110 168 M90 112 C92 132 98 150 104 160 M130 112 C128 132 122 150 116 160" fill="none" stroke="${C.marbleDk}" stroke-width="1.6" stroke-linecap="round"/>
<path d="M90 106 C98 98 106 104 110 108 C114 104 122 98 130 106 C124 116 116 114 110 112 C104 114 96 116 90 106Z" fill="${C.white}" stroke="${C.marbleDk}" stroke-width="2"/>
<path d="M110 84 L106 98 H114" fill="none" stroke="#a17a54" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M92 76 C97 70 104 70 106 76 M114 76 C116 70 123 70 128 76" fill="none" stroke="${C.white}" stroke-width="6.5" stroke-linecap="round"/>
<path d="M92 76 C97 70 104 70 106 76 M114 76 C116 70 123 70 128 76" fill="none" stroke="${C.marbleDk}" stroke-width="1.2" stroke-linecap="round" opacity=".7"/>
<ellipse class="z-eye" cx="99" cy="84" rx="4" ry="3.2" fill="#2a5f9a"/><ellipse class="z-eye" cx="121" cy="84" rx="4" ry="3.2" fill="#2a5f9a"/>
<path d="M80 74 C76 46 94 36 110 36 C126 36 144 46 140 74 C134 58 124 52 110 52 C96 52 86 58 80 74Z" fill="${C.white}" stroke="${C.marbleDk}" stroke-width="2.4"/>
<path d="M82 66 C86 38 134 38 138 66" fill="none" stroke="#1b5a35" stroke-width="3" stroke-linecap="round"/>
${leaves(110, 70, 29, 195, 345, 11, 8, '#3fae5f', '#79cf6a')}
<circle cx="110" cy="40" r="3.4" fill="${C.gold}" stroke="${C.bronzeDk}" stroke-width="1"/>
</svg>`;

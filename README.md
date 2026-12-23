# Skyline Stack

A tower-stacking game in Three.js with an arcade look. Drop swinging floors from a crane and build towers on five real plots of Kosice, while wind, weather and sway physics make each floor harder than the last. The interface is in English, Slovak and Russian (Settings, first row; English is the default).

A map of the code is in `docs/CODEBASE.md`; the course documentation in Slovak is in `docs/dokumentacia/`.

## Run it

The game loads its models, textures and sounds per level, so it needs a web server (`file://` will not work).
Node.js (checked with version 24):

```bash
npm install
npm run serve       # development, from the source: http://localhost:8000
npm test            # typecheck (tsc) + simulation core tests (Vitest)
npm run build       # static site in dist/ (bundled code, page, styles, assets)
npm run preview     # serve dist/ at http://localhost:8001
npm run check       # browser checks with Chrome (the game must be served)
npm run docs        # rebuild the course documentation (Word and PDF; needs Microsoft Word for Mac)
```

`dist/` can be put on any static host (for example GitHub Pages).
`node scripts/vendor-addons.mjs <three@0.160.0 package>` refreshes the Three.js addons in `vendor/addons/`.

## Controls

| Key | Action |
| --- | --- |
| Space / click / tap | Drop the block |
| Shift (hold) | Slow-mo. Drains while held and refills by itself |
| A | Anchor: freezes the tower sway for 3 s |
| S | Steady: calms the crane for 8 s. One charge after 5 perfects in a row |
| C | Camera: front, side, top |
| F | Free camera: the game pauses and you fly over the city |
| P / Esc | Pause |
| M | Mute |

Menus work with the mouse or with ↑ ↓ Enter Esc.

## Modes and difficulty

- **Story:** five plots of Kosice in order (12, 14, 16, 20 and 22 floors), up to three stars each, told by Foreman Fero.
- **Christmas Kosice:** opens after the story. The same plots in winter, with higher towers (18 to 32 floors) and stricter stars.
- **Newtown:** a fictional bonus city.
- **Custom run:** pick the plot, the weather and the goal: 12, 16, 20, 30 or 50 floors, or infinite.

The first ten floors are always clear. After that a new weather is drawn every 3 to 5 floors; it depends on the plot and can get worse or stay.

| | Easy | Normal | Hard |
| --- | --- | --- | --- |
| Lives | 5 | 3 | 3 |
| Crane swing | slower, narrower | standard | faster, wider |
| Wind | ×0.38 | ×1 | ×1.5 |
| Perfect window | 13 % of a block | 8 % | 5.8 % |
| Score | ×0.75 | ×1 | ×1.6 |

## How the physics works

Everything is deterministic: the same drops in the same conditions always give the same result.

- **Crane:** a pendulum whose swing grows wider and faster with height. From floor 15 it also swings in depth.
- **Landing:** Perfect (centred), Good, Risky. More than half a block off and the floor slips off and costs a life. A Perfect snaps the floor to the centre and calms the sway.
- **Stability:** for every floor, the combined centre of mass of everything above it must stay over that floor. If it stays past the edge for 0.3 s, that part of the tower falls. The stability bar shows the worst floor, and that floor blinks red.
- **Sway:** the tower is a damped spring. Wind pushes it, off-centre landings kick it, and a crooked tower is softer and leans further.
- **Weather:** wet and icy roofs make the block slide in the direction it was moving. Lightning strikes and earthquakes exist in the code, but no level switches them on today.
- **Extras:** heavy, light and bouncy blocks; a golden block after 5 perfects in a row; one anchor at the start and one more every 25 floors.

## Project layout

```
index.html          page markup: HUD, menu screens, loaders
css/style.css       UI styling (Press Start 2P and VT323 fonts, arcade colours)
js/main.ts          entry point, frame loop, camera
js/config.ts        all balance numbers, difficulty presets, weather
js/physics.ts       wind, crane swing, tower sway, stability rule
js/game.ts          adapter between the rules and the picture, sound and UI
js/world.ts         renderer, sky, clouds, traffic
js/strings.ts       UI texts of the chosen language; the texts are in js/lang/ (en, sk, ru)
js/settings.ts      settings and progress in localStorage (keys skyline_*; old tb3d_* keys are copied once)
js/core/            the rules and all pure logic, no Three.js; unit-tested
js/landmarks/       the hand-made buildings of Kosice and Newtown
js/people/          the low-poly walkers
assets/             models, map data, textures, sounds
scripts/            data and model builders, dev server, deploy, documentation
tests/core/         unit tests (Vitest)
tests/browser/      browser checks (Playwright)
docs/, work/        decisions and documentation; plans and tickets
vendor/three.module.js   Three.js r160
build.mjs           bundles everything into dist/
```

Balance changes go in `js/config.ts`. For example, `CFG.collapseEndsGame = true` makes a collapse end the run immediately.

## Deploy and install

Live: https://skyline-stack-mocha.vercel.app

`npx vercel login` once, then `npm run deploy` builds `dist/` and uploads it to Vercel production.
The game is an installable web app: Chrome on Android, "Add to Home screen"; Safari on iPhone, Share, "Add to Home Screen"; Chrome on a computer, the install icon in the address bar.

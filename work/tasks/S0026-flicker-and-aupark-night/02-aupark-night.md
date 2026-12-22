# 02: Aupark's shop strip at night

**Type:** landmark
**Status:** done
**Source:** S0026: the ground floor of Aupark glows at night as one flat white band.

## What to build
- [x] Lit shop windows: warmer, bounded, different from shop to shop, frames readable.
- [x] Bloom like the other lit shops; signs and tenant boards readable, the mall recognisable.
- [x] Same draw calls, materials and model file.
- [x] Looked at by day, at dusk, at night and at Christmas, from the street, the Juzna plot, flight and finale height, on High and Low.

## Comments
- The atlas has one emission colour for all ground-floor glass. The material's shader now puts shops there (`js/landmarks/aupark.ts`): units of three bays with their own light, some closed, goods as dark shapes, a dimmer strip above the transom, dark mullions and transom. The grid is that of `scripts/blender/aupark.py`; no new bake.
- Detail finer than a pixel fades into its mean, so the front does not shimmer from afar.
- By day the emission is 0 and nothing changes. At dusk the first windows show faintly.
- At Christmas (darker sky) the brightest windows still bloom a little.

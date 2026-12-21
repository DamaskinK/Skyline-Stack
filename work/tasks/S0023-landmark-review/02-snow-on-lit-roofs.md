# 02: Snow covers the floodlit roofs too

**Type:** bug
**Status:** done
**Source:** S0023: the turquoise roof beside the cathedral stays bare in snow weather and in Christmas mode at dusk.

## What it was
- The roof is the gallery roof of St Urban's tower (`urban.glb`, atlas role `copper`). The snow patch does not skip it: its colour is covered. S0004 09 recoloured the
  role to red tiles but kept the green night emission of real copper, and the emission is added after the snow, so from dusk on a turquoise roof shone through the blanket.

## What to build
- [x] `scripts/blender/urban.py`: the role glows a dim terracotta; `urban.glb` rebuilt (5426 / 3174 / 1375 triangles, same nodes and materials).
- [x] `js/weather-look.ts`: where snow lies, the dim emission of a surface (floodlit roofs and ledges, under 0.12 to 0.35 linear) is covered by up to 90 %; windows, lamps and signs are brighter and stay lit.
- [x] Every landmark checked from the air in Christmas mode at 23 h: no other bare roof.

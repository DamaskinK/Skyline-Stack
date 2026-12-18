# Credits

Every external file used by the game, with its source and licence. Add a row when an asset is added.

| Asset | Author | Source | Licence | Used for |
|-------|--------|--------|---------|----------|
| Three.js r160 and addons (loaders, post-processing) | three.js authors | https://threejs.org | MIT | rendering |
| HDRI "Kloofendal 48d Partly Cloudy (Pure Sky)", 1k | Greg Zaal, Jarod Guest (Poly Haven) | https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky | CC0 | Kosice sky light (`assets/levels/kosice/sky_1k.hdr`) |
| KayKit City Builder Bits 1.0: bench | Kay Lousberg | https://github.com/KayKit-Game-Assets/KayKit-City-Builder-Bits-1.0 | CC0 | street props (`assets/kits/kaykit-city/`) |
| Press Start 2P (display font) | CodeMan38 | https://fonts.google.com/specimen/Press+Start+2P | OFL 1.1 | UI headings, numbers, logo (loaded from Google Fonts) |
| VT323 (text font) | Peter Hull | https://fonts.google.com/specimen/VT323 | OFL 1.1 | UI text (loaded from Google Fonts) |
| Elevation of the Kosice basin (14 x 14 km, 512 x 512 heightmap `assets/levels/kosice/dem.bin`, and 40 x 40 km coarse heightmap `dem2.bin`) | Terrain Tiles (Mapzen / Tilezen) on AWS Open Data, built from NASA SRTM, EU-DEM (Copernicus, (c) European Union) and other open sources | https://registry.opendata.aws/terrain-tiles/ , sources and required attribution: https://github.com/tilezen/joerd/blob/master/docs/attribution.md ; fetched with `scripts/build-dem.mjs` | open data, attribution to the sources (SRTM, EU-DEM, listed on the page above) | relief of the middle and far ring (`js/far-ring.ts`) |
| Map data of central Kosice and of the five district plots (`assets/levels/kosice/plots/`): streets, building footprints, parks, water, tram lines and stops, bus stops and the ways of the bus lines, car parks (c) OpenStreetMap contributors | OpenStreetMap contributors | https://www.openstreetmap.org/copyright, fetched with `scripts/build-osm-level.mjs` and `scripts/build-osm-transit.mjs` (bus stops, bus lines) | ODbL 1.0 (attribution) | Kosice near ring (`assets/levels/kosice/osm.json`, generated) |
| Far city of Kosice (`assets/levels/kosice/far.bin`: every building within 6 km, simplified footprints, class, height) and the Hornad (`river.json`: centre line and width) (c) OpenStreetMap contributors, built by `scripts/build-far-city.mjs` and `scripts/build-river.mjs` | OpenStreetMap contributors | https://www.openstreetmap.org/copyright | ODbL 1.0, attribution |
| Land cover and streets of the far ring of Kosice (`assets/levels/kosice/land.bin`: parks, woods, fields, allotments, cemeteries, industrial and residential land, water, pitches, streets, tram lines within 9 km) (c) OpenStreetMap contributors, built by `scripts/build-far-land.mjs` | OpenStreetMap contributors | https://www.openstreetmap.org/copyright | ODbL 1.0, attribution |
| KayKit City Builder Bits 1.0: streetlight, bush | Kay Lousberg | https://github.com/KayKit-Game-Assets/KayKit-City-Builder-Bits-1.0 | CC0 | Kosice near ring props (`assets/kits/kaykit-city/`) |
| Music "Calm Ambient 1 (Synthwave 4k)" | cynicmusic | https://opengameart.org/node/97098 | CC0 (author asks for credit, not required: "The Cynic Project / cynicmusic.com / pixelsphere.org") | menu track (`assets/audio/music/menu.mp3`) |
| Music "Lofi Hip Hop Loop" | omfgdude | https://opengameart.org/content/lofi-hip-hop-loop | CC0 | Terasa track (`assets/audio/music/terasa.mp3`) |
| Music "Midnight Cruiser" | Zane Little Music | https://opengameart.org/content/midnight-cruiser | CC0 | Juzna trieda track (`assets/audio/music/juzna.mp3`) |
| Music "AlphaTron" | DST | https://opengameart.org/content/alphatron | CC0 | Kulturpark track (`assets/audio/music/kulturpark.mp3`) |
| Music "Space City" | MintoDog | https://opengameart.org/content/space-city | CC0 | Business centre track (`assets/audio/music/hlavna-south.mp3`) |
| Music "Medieval: Minstrel Dance" | RandomMind | https://opengameart.org/content/medieval-minstrel-dance | CC0 | Cathedral square and old town track (`assets/audio/music/cathedral.mp3`) |
| Music "the town where i got the magic bottle" | Ragnar Random | https://opengameart.org/content/orchestral-and-world-music-pack | CC0 | finale / credits and the won cathedral run track (`assets/audio/music/finale.mp3`) |
| Music "Dvorak Polka" | Kevin MacLeod | https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100249 | CC-BY 4.0 | reserved track (`prague.mp3`, not wired yet) |
| Music "Empacotatron" | Fupi | https://opengameart.org/node/180427 | CC0 | Newtown track (`assets/audio/music/newtown.mp3`, the OGG original mixed down to MP3 for Safari) |
| Music "Neon Laser Horizon" | Kevin MacLeod | https://incompetech.com/music/royalty-free/index.html?isrc=USUAN2000023 | CC-BY 4.0 | reserved track (`tokyo.mp3`, not wired yet) |
| Sound "Little Whoosh 2" | ch_ase | https://freesound.org/people/ch_ase/sounds/423799/ | CC0 | block drop (`assets/audio/sfx/drop.mp3`) |
| Sound "Low Thud" | Qvantor | https://freesound.org/people/Qvantor/sounds/879272/ | CC0 | landing and the collapse layers (`land.mp3`) |
| Sound "peal of thunder - distant" | bastipictures | https://freesound.org/people/bastipictures/sounds/243782/ | CC0 | thunder (`thunder.mp3`) |
| Sound "Wind through trees (loop)" | NomadApe | https://freesound.org/people/NomadApe/sounds/444921/ | CC0 | wind loop (`wind-loop.mp3`) |
| Sound "Rain Loop 2" | richwise | https://freesound.org/people/richwise/sounds/584944/ | CC0 | rain loop (`rain-loop.mp3`) |
| Sound "City Ambiance (New York)" | knufds | https://freesound.org/people/knufds/sounds/345948/ | CC-BY 4.0 | city ambience in clear weather (`city-loop.mp3`) |
| Texture "Asphalt 02" (normal and roughness maps, 1k resized to 512) | Poly Haven authors | https://polyhaven.com/a/asphalt_02 | CC0 | Kosice roads (`assets/textures/`) |
| Texture "Cobblestone Floor 02" (normal and roughness maps, 1k resized to 512) | Poly Haven authors | https://polyhaven.com/a/cobblestone_floor_02 | CC0 | Kosice paving and plaza (`assets/textures/`) |
| Texture "White Plaster Rough 01" (normal and roughness maps, 1k resized to 512) | Poly Haven authors | https://polyhaven.com/a/white_plaster_rough_01 | CC0 | Kosice house walls (`assets/textures/`) |
| Texture "Roof Tiles 14" (normal and roughness maps, 1k resized to 512) | Poly Haven authors | https://polyhaven.com/a/roof_tiles_14 | CC0 | Kosice pitched roofs (`assets/textures/`) |
| Texture "Sandstone Blocks 08" (normal and roughness maps, 1k resized to 512) | Poly Haven authors | https://polyhaven.com/a/sandstone_blocks_08 | CC0 | St Elisabeth cathedral stone (`assets/textures/`) |
| Texture "Grass 004" (colour and normal maps, 1K resized to 512, JPEG) | ambientCG | https://ambientcg.com/a/Grass004 | CC0 | Kosice park lawns (`assets/textures/grass_004_col.jpg`, `grass_004_nor_gl.jpg`; S0006 04) |
| Draco decoder (`draco_decoder.wasm/.js`, wrapper) and `DRACOLoader`, from three@0.160.0 `examples/jsm` | Google, three.js authors | https://github.com/google/draco, vendored by `scripts/vendor-addons.mjs` | Apache-2.0 (decoder), MIT (loader) | decoding Draco-compressed GLB models (`vendor/draco/`) |
| St. Elisabeth Cathedral model (own work, built by `scripts/blender/cathedral.py`) | project | n/a | project | `assets/levels/kosice/cathedral.glb` |
| State Theatre, St. Urban's tower, St. Michael's chapel, Immaculata column and Singing Fountain models (own work, built by `scripts/blender/{theatre,urban,chapel,monuments}.py`; shapes modelled after photos on Wikimedia Commons that are not part of the repo, cited in the S0004 01 ticket) | project | n/a | project | `assets/levels/kosice/{theatre,urban,chapel,immaculata,fountain}.glb` |
| Kosice house kit: old-town, panel-block and in-between modules (own work, built by `scripts/blender/housekit.py`; shapes modelled after Wikimedia Commons photos that are not part of the repo, cited in the S0004 02 ticket) | project | n/a | project | `assets/levels/kosice/housekit.glb` |
| Kosice tram (DPMK Vario LF2+: two articulated sections, pantograph, seen-through interior; own work, built by `scripts/blender/tram.py`; livery and proportions after photos on Wikimedia Commons that are not part of the repo) | project | n/a | project | `assets/levels/kosice/tram.glb` |
| Panel-block tower of the game (floors, roof crown, lobby; own work, built by `scripts/blender/tower.py`) | project | n/a | project | `assets/levels/kosice/tower.glb` |
| Baked far-facade atlases of the house kit (`housefacade_col/_nrm/_msk.webp` + `housefacade.json`: own work, the near modules of the kit rendered by `scripts/blender/housebake.py`, no outside image) | project | n/a | project | `assets/levels/kosice/housefacade_*.webp`, `housefacade.json` |
| Cathedral stone, roof-tile and chapel/tower tile textures (procedural, written by `scripts/blender/pipeline.py`, baked into the GLBs) | project | n/a | project | inside `assets/levels/kosice/*.glb` |
| Kosice DPMK buses, articulated 18 m and solo 12 m, livery, LED displays and wheels (own work, built by `scripts/blender/bus.py`; shapes and livery modelled after the developer's photo and Wikimedia Commons photos that are not part of the repo, cited in the S0005 08 ticket) | project | n/a | project | `assets/levels/kosice/buses.glb` |
| Slovak car fleet: seven generic bodies (liftback, estate, small, hatch, SUV, saloon, van) with LODs, paint and light parts (own work, built by `scripts/blender/cars.py`; proportions modelled after Wikimedia Commons photos that are not part of the repo, cited in the S0006 17 ticket; no badges, logos or plate text) | project | n/a | project | `assets/levels/kosice/cars.glb` |
| Business Centre Kosice, Krajsky sud (Regional Court), Steel Arena and Business Centre Kosice III (own work, built by `scripts/blender/sturova.py` with `scripts/blender/facadekit.py` on OpenStreetMap footprints, ODbL, see the map data row; shapes modelled after the developer's photos and Wikimedia Commons photos that are not part of the repo, cited in the S0005 13 ticket; glass, travertine, granite and roof textures procedural) | project | n/a | project | `assets/levels/kosice/{bck,court,arena,bck3}.glb` |
| OC Galeria Kosice shopping centre with its plaza, roof car parks, the surface car park and the sign pylon (own work, built by `scripts/blender/galeria.py` with `scripts/blender/facadekit.py` on OpenStreetMap footprints, ODbL, see the map data row; shapes modelled after Wikimedia Commons photos that are not part of the repo, cited in the S0006 09 ticket; own neutral sign text "GALERIA", blank tenant boards, no real logos; glass, panel and car-park textures procedural) | project | n/a | project | `assets/levels/kosice/{galeria,galerialot}.glb` |
| Trade Center Kosice, the police building at Trieda SNP 39 and the Magistrat mesta Kosice (own work, built by `scripts/blender/civic.py` with `scripts/blender/facadekit.py` on OpenStreetMap footprints, ODbL, see the map data row; shapes modelled after the developer's photos and Wikimedia Commons photos that are not part of the repo, cited in the S0006 18 ticket; plain lettering "SIEMENS", "TRADE CENTER KOŠICE" and "POLICIA" as on the buildings, no logo artwork; the Kosice coat of arms is an own simplified drawing of the public municipal arms; glass, stone and paving textures procedural) | project | n/a | project | `assets/levels/kosice/{tradecenter,police,magistrat}.glb` |
| Kulturpark Kasarne: the barracks, the two halls, the mirror pavilion, the basketball court, stage decks, pots, benches, seat blocks and fences (own work, built by `scripts/blender/kulturpark.py` with `scripts/blender/facadekit.py` on OpenStreetMap footprints, ODbL, see the map data row; shapes modelled after the developer's photos and Wikimedia Commons photos that are not part of the repo, cited in the S0006 10 ticket; own neutral lettering, no real logos; stone, roof, wood and court textures procedural) | project | n/a | project | `assets/levels/kosice/kulturpark.glb` |
| Aupark Kosice with Aupark Tower and the Soviet Army memorial on Namestie osloboditelov (own work, built by `scripts/blender/aupark.py` and `scripts/blender/osloboditelov.py` with `scripts/blender/facadekit.py` on OpenStreetMap footprints, ODbL, see the map data row; shapes modelled after Wikimedia Commons photos that are not part of the repo, cited in the S0006 26 ticket; own plain lettering "aupark", blank tenant boards and billboard, no real logos; glass, panel and travertine textures procedural) | project | n/a | project | `assets/levels/kosice/{aupark,osloboditelov}.glb` |
| Casino building and hotel tower at Hlavna 1 (own work, built by `scripts/blender/casino-hotel.py` with `scripts/blender/facadekit.py` on OpenStreetMap footprints, ODbL, see the map data row; shapes modelled after the developer's photos and Wikimedia Commons photos that are not part of the repo, cited in the S0008 03 ticket; own plain lettering "CASINO" and "HOTEL", blank boards, no real names or logos; glass and panel textures procedural) | project | n/a | project | `assets/levels/kosice/casinohotel.glb` |
| Winter trees: three bare deciduous trees with snow on the branches, two snowy spruces, a festive spruce with lights, baubles and a star, each with a LOD (own work, built by `scripts/blender/winter-trees.py`; stylised low-poly, vertex colours, no texture) | project | n/a | project | `assets/models/winter-trees.glb` |
| Christmas market kit: three wooden market stalls (lit interior, bulbs on the eave) and the city Christmas tree with lights, baubles and a star, each with a LOD (own work, built by `scripts/blender/christmas-kit.py`; stylised low-poly, vertex colours, no texture) | project | n/a | project | `assets/models/christmas-market.glb` |
| Christmas ice rink kit: board ring, straight, corner and gate modules, ice sheet, ticket hut and three skaters, each with a LOD (own work, built by `scripts/blender/christmas-kit.py`; stylised low-poly, vertex colours, no texture) | project | n/a | project | `assets/models/christmas-rink.glb` |
| Christmas street garlands: light string across a street, star motif, garland pole, balcony garland and lamp-post spiral, each with a LOD (own work, built by `scripts/blender/christmas-kit.py`; vertex colours, no texture) | project | n/a | project | `assets/models/christmas-garlands.glb` |
| Santa hat for the foreman (a Santa cover over his hard hat, with a LOD; own work, built by `scripts/blender/christmas-kit.py`; vertex colours, no texture) | project | n/a | project | `assets/models/christmas-hat.glb` |

## Credit lines to show on the credits screen (CC-BY 4.0)

Exact text required by the authors. Show all of them in the game's credits screen.

```
"Dvorak Polka" Kevin MacLeod (incompetech.com)
Licensed under Creative Commons: By Attribution 4.0 License
http://creativecommons.org/licenses/by/4.0/

"Neon Laser Horizon" Kevin MacLeod (incompetech.com)
Licensed under Creative Commons: By Attribution 4.0 License
http://creativecommons.org/licenses/by/4.0/

"City Ambiance (New York)" by knufds, https://freesound.org/s/345948, licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)
```

The menu track asks for an optional credit: The Cynic Project / cynicmusic.com / pixelsphere.org (CC0, not required).
UI clicks stay synthesised in code (no Kenney files were downloaded). The collapse sound is built in code from Low Thud plus synthesis.

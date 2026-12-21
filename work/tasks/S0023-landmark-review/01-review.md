# 01: Review of the hand-made landmarks

**Type:** review
**Status:** done
**Source:** S0023: "Look again at the models you made on the older Opus and update them, finish them, if you can do better."

Method: `tests/browser/s23-visibility.mjs` measures the share of the frame each landmark really covers (occlusion included) in the plots, the menu, the flights and the finale;
`tests/browser/s23-landmarks.mjs` takes the stills, compared by eye with the photos listed below. "Off" is how far the model is from the photos: 0 = matches, 5 = wrong.
"Seen" is 1 to 5 from the measured shares. Gain = Seen x Off. Shares are the mean over all sampled frames; the maximum is the largest single frame.

| # | Model | Seen (mean % play / menu / flights / finale; largest) | What is wrong | Seen | Off | Gain |
|---|---|---|---|---|---|---|
| 1 | aupark (mall, hall, tower) | 0.89 / 1.44 / 1.25 / 0.54; 14.5 % from the Juzna plot | Glass near black: the tower reads as a black box, its green panels are lost, the entrance hall is a dark block instead of clear glass, the mall's green windows are black. Massing and canopy are right. | 5 | 4 | 20 |
| 2 | bck3 | 0.10 / 1.08 / 2.33 / 0.39; 37.9 % in the flight from Terasa to Hlavna, 27 m away | Main slab is a black wall without readable storeys; the brown wing is black too; the deck is an empty green carpet. Only a construction photo exists. | 4 | 5 | 20 |
| 3 | arena | 0.03 / 0.17 / 0.88 / 0.71; 29.3 % in the flight to Hlavna, 29 m away | Crudest model (145 KB). Blank dark gable, no blue band across the roof, no stair, no seating-bowl base, canopy is one flat blue, hot white streak on the vault. | 4 | 5 | 20 |
| 4 | bck | 0.36 / 0.78 / 0.57 / 0.22; 7.4 % | Glass almost black-green; the photos show bright teal and blue glass with floor bands and mirrored sky. Massing is right. | 4 | 4 | 16 |
| 5 | theatre | 0.44 / 0.86 / 0.80 / 0.17; 18.4 % in the flight to the cathedral, 25 m away | The front is good. The stage house is a blank box, seen close in the flight; the real one has turrets, a gable, a huge lunette, a pediment and low wings. The sides miss the loggias. | 4 | 4 | 16 |
| 6 | casinohotel | 0.31 / 0.27 / 0.93 / 0.37; 12.5 % | Window bands as dark as the bands between them; the photos show ten light bands. Massing is right. | 4 | 3 | 12 |
| 7 | cathedral | 0.79 / 1.36 / 1.08 / 2.96; fills the frame in the last finale shot | Rich and right in shape. Stone a little darker and browner than in the photos. | 5 | 1 | 5 |
| 8 | court | 0.15 / 0.27 / 0.53 / 0.09; 10.8 % | Proportions right, windows too dark. | 3 | 2 | 6 |
| 9 | dargov | 0.03 / 0.15 / 0.72 / 0.04; 16.5 % | Matches the photo; roof a little plain. | 3 | 1 | 3 |
| 10 | galeria, lot, pylon | 0.18 / 0.29 / 0.32 / 0.76; 11.5 % | Matches the photos. | 3 | 1 | 3 |
| 11 | magistrat | 0.07 / 0.91 / 0.55 / 1.49; 11.6 % | Matches the photos. | 4 | 1 | 4 |
| 12 | urban | 0.26 / 0.45 / 0.25 / 0.07; 5.4 % | Matches. The gallery roof glowed turquoise at night (fixed in 02). | 3 | 1 | 3 |
| 13 | kulturpark (halls, square) | 0.1 to 0.4 each; at most 5 % | Matches the photos. | 3 | 1 | 3 |
| 14 | tradecenter, police | under 0.3; at most 3.9 % | Match the photo; glass a little saturated. | 2 | 1 | 2 |
| 15 | fountain, immaculata, chapel, osloboditelov | small in the frame, except the fountain (8 %) | Match the photos. | 2 | 1 | 2 |
| 16 | urban-mall | at most 0.42 %, never nearer than about 600 m | Fine at that distance. | 1 | 1 | 1 |

## Decision
- Rework: 1 to 5. Glass, storeys and green panels for aupark; facade and deck for bck3; the arena's gable, base, band and stair; glass for bck; the theatre's rear and sides.
- Small fix if it is cheap: 6 (glass) and 8 (glass, same script as bck).
- Leave alone: 7 and 9 to 16. The cathedral's stone was tuned in earlier tickets and is seen under many lights, so a colour change there is a risk for little gain.
- Common cause of the dark glass: a dark base colour at metalness 0.85 mirrors a dim environment map. The offices of S0020 use a light, sky-painted glass at metalness 0.3 and an environment scale per material.

## Comments
- Commit 02 (snow on lit roofs) came before this file at the coordinator's request; it changed only the night glow of `urban.glb`.
- References, all Wikimedia Commons (`https://commons.wikimedia.org/wiki/File:<title>`), looked at only, not used as textures and not in the repo:
  - aupark: `Aupark - panoramio (2).jpg`, `Aupark - panoramio (3).jpg`, `Aupark Košice 2012.JPG`, `Aupark Košice z diaľky.jpg`, `Aupark Košice.jpg`, `Aupark Tower - juh.jpg`, `Aupark-Košice.jpg`, `Námestie osloboditelov.jpg`, `Pred Auparkom - panoramio.jpg`, `Aupark Košice (za tmy).JPG`
  - bck, bck3: `Business Centre Kosice.jpg`, `Business Centre Košice (1).JPG`, `Business Centre Košice (2).JPG`, `Business Centre Košice III - výstavba.jpg`
  - court: `Krajský súd Košice budova.jpg`, `Krajský súd Košice.jpg`
  - arena: `Steel Arena Košice.jpg`, `Košice, Steel arena, kompletní pohled.jpg`, `U.S. Steel arena - panoramio.jpg`
  - casinohotel: `Hlavná 001 - Doubletree by Hilton (1).jpg`, `(2).JPG`, `(3).JPG`, `(4).JPG`, `Hotel Double Tree by Hilton - panoramio.jpg`, `Hlavná ulica, hotel Double Tree by Hilton - panoramio.jpg`
  - theatre: `Kosice State Theatre 1.JPG`, `Kosice - National Theatre.jpg`, `National Theatre Kosice - rear view.jpg`
  - magistrat: `Magistrát mesta Košice (1).jpg` to `(3).jpg`, `Magistrát mesta Košice - panoramio.jpg`
  - galeria: `OC Galéria Košice.jpg`, `OC Galéria.jpg`, `OC Galéria - panoramio.jpg`, `OC Galéria - panoramio (1).jpg`, `Košice, věž u Galerie.jpg`
  - kulturpark: `Kulturpark Kasárne Košice 2013.JPG`, `KulturparkKošice.JPG`, `Kasárne - panoráma - panoramio.jpg`, `Podvečer v Kulturparku Kasárne - panoramio.jpg`, `Kasárne-Kulturpark - panoramio.jpg`, `Kasárne-Kulturpark - panoramio (2).jpg`
  - cathedral: `St. Elisabeth Cathedral - Old Town - Kosice - Slovakia (36169946860).jpg`, `Cathedral of St Elizabeth Košice, Staré Mesto, Slovakia.jpg`, `Cathedral of St. Elizabeth in Košice.jpg`, `Dóm sv. Alžbety, Hlavná ulica, Košice - panoramio.jpg`
  - others: `UrbanTower2021.jpg`, `Kosice - St. Urban Tower.jpg`, `Kaplnka svätého Michala Koszyce 2SM.jpg`, `Kosice - St. Michael Chapel, Cathedral, Park.jpg`, `Immaculata2.jpg`, `Sculpture Immaculata - Plague Column.jpg`, `Košice - Spievajúca fontána -01.jpg`, `Soviet soldiers monument in Košice 2011 01.jpg`, `Námestie osloboditeľov Košice centrum.jpg`, `Obchodný dom Dargov - panoramio.jpg`, `Dargov Kosice.JPG`, `Obchodný dom Urban Košice.jpg`, `OD Urban.jpg`

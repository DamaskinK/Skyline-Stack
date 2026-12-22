/*
 * File:    js/strings.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Every text the player reads, with the About information of the project.
 */
// Every text the player reads, in one place, so Slovak or Russian can be added later.
// Static texts in index.html carry data-t="key" (inner HTML) or data-t-aria="key" (aria-label); applyStrings() fills them.
// Dynamic texts are the functions at the bottom. Voice: short, plain, sentence case; buttons say what they do.

/** The About information of the semester project (S0018 01): shown on How to play and in the finale credits. Names without diacritics, like the rest of the UI. */
export const ABOUT: readonly string[] = [
  'Author: Kostiantyn Damaskin',
  'Semester project, course Computer Graphics (Pocitacova grafika), school year 2026/2027',
  'Department of Computers and Informatics',
  'Faculty of Electrical Engineering and Informatics',
  'Technical University of Kosice',
];

export const UI: Record<string, string> = {
  'common.back': 'Back',
  'title.tagline': 'Stack. Balance. Beat the weather.',
  'title.foot': 'Enter to choose · arrow keys to move · Esc to go back',
  'menu.play': 'Play', 'menu.scores': 'High scores', 'menu.settings': 'Settings', 'menu.help': 'How to play',

  'new.title': 'New Game', 'new.storyTitle': 'Story / Districts', 'new.customTitle': 'Custom Run', 'new.modePick': 'Choose a mode',
  'new.modeStory': 'Story / Districts', 'new.modeStorySub': 'Campaign across Kosice, Christmas Kosice and Newtown. Pick a city and difficulty next.',
  'new.modeCustom': 'Custom Run', 'new.modeCustomSub': 'Pick your own location, weather, floor count and difficulty.',
  'new.custom': 'Custom run', 'new.location': 'Location', 'new.weather': 'Weather', 'new.floors': 'Floors', 'new.districts': 'Districts', 'new.difficulty': 'Difficulty', 'new.start': 'Start game',
  'diff.easy': 'Easy', 'diff.normal': 'Normal', 'diff.hard': 'Hard',

  'set.title': 'Settings', 'set.difficulty': 'Default difficulty', 'set.music': 'Music', 'set.sfx': 'Sound effects',
  'set.graphics': 'Graphics quality', 'set.low': 'Low', 'set.medium': 'Medium', 'set.high': 'High', 'set.custom': 'Custom',
  'set.shadowDist': 'Shadow distance', 'set.shadowSize': 'Shadow detail', 'set.aa': 'Anti-aliasing', 'set.scale': 'Render scale', 'set.draw': 'Draw distance',
  'set.d24': '24 m', 'set.d36': '36 m', 'set.d48': '48 m', 'set.d72': '72 m', 'set.d84': '84 m', 'set.d96': '96 m', 'set.sLow': 'Low',
  'set.fxaa': 'FXAA', 'set.smaa': 'SMAA', 'set.msaa4': 'MSAA x4', 'set.p75': '75%', 'set.p100': '100%', 'set.p125': '125%', 'set.p150': '150%',
  'set.short': 'Short', 'set.long': 'Long',
  'set.camera': 'Camera', 'set.front': 'Front', 'set.side': 'Side', 'set.top': 'Top',
  'set.xmas': 'Christmas Kosice', 'set.xmasWarn': 'Restart this level to apply? Progress of this run is lost.', 'set.xmasRestart': 'Restart level', 'set.xmasCancel': 'Cancel', 'set.shake': 'Screen shake', 'set.hints': 'Tips and hints', 'set.on': 'On', 'set.off': 'Off',
  'set.scores': 'High scores', 'set.reset': 'Reset',
  'set.tutorial': 'Tutorial with the foreman', 'set.tutorialReplay': 'Replay',
  'set.story': 'Story of the crew', 'set.storyReplay': 'Replay',

  'scores.title': 'High Scores',

  'help.title': 'How to Play', 'help.controls': 'Controls', 'help.landing': 'Landing', 'help.blocks': 'Blocks', 'help.types': 'Building types', 'help.weather': 'Weather',
  'help.controlsList':
    '<li><kbd>Space</kbd> or <kbd>Click</kbd> drops the block</li>'
    + '<li>Hold <kbd>Shift</kbd> for slow-mo. It refills by itself.</li>'
    + '<li><kbd>A</kbd> anchors the tower: no sway for 3 s</li>'
    + '<li><kbd>S</kbd> steadies the hook swing for 8 s (earned after 5 perfects in a row)</li>'
    + '<li><kbd>C</kbd> camera · <kbd>P</kbd> pause · <kbd>M</kbd> mute</li>'
    + '<li><kbd>F</kbd> free camera: fly over the city, <kbd>F</kbd> or <kbd>Esc</kbd> to return</li>',
  'help.landingList':
    '<li><b class="c-amber">Perfect</b> centred: builds a combo, calms the tower, refills slow-mo</li>'
    + '<li><b class="c-ok">Good</b> close enough</li>'
    + '<li><b class="c-bad">Risky</b> the offset makes the tower lean</li>'
    + '<li>More than half a block off and it slips. That costs a life.</li>',
  'help.about': 'About', 'help.aboutList': ABOUT.map((l) => `<li>${l}</li>`).join(''),
  'help.weatherNote':'Each city has its own weather by floor and its own events. A warning comes before every hit.',

  'load.title': 'Loading',
  'boot.title': 'Building Kosice',
  'plotload.title': 'Loading the plot',
  'intro.skip': 'Space or click to skip',
  'pause.title': 'Paused', 'pause.resume': 'Resume', 'pause.restart': 'Restart', 'pause.quit': 'Quit to menu',
  // S0024: the question before a run is thrown away. Nothing of an unfinished run is saved; an Endless run (`...Endless`) has no level, only a score.
  'pause.askRestart': 'Restart this level? Progress of this run is lost.', 'pause.askRestartEndless': 'Restart this run? The tower and its score are lost.',
  'pause.askQuit': 'Quit to menu? Progress of this run is lost.', 'pause.askQuitEndless': 'Quit to menu? The tower and its score are lost.',
  'pause.askTutorial': 'Start the tutorial? Progress of this run is lost.', 'pause.askTutorialEndless': 'Start the tutorial? The tower and its score are lost.',
  'pause.yesRestart': 'Restart', 'pause.yesQuit': 'Quit', 'pause.yesTutorial': 'Start', 'pause.cancel': 'Cancel',
  'plot.next': 'Next plot', 'plot.toMap': 'Back to district map', 'plot.retry': 'Retry',
  'over.record': 'New record', 'over.name': 'Your name for the high scores', 'over.save': 'Save', 'over.menu': 'Menu',
  // S0032 01: the questions before something else is lost: an unsaved score, the seen story lines, the Custom graphics values (`S.askPreset`).
  'over.askMenu': 'Back to the menu? Your score is not saved.', 'over.askAgain': 'Play again? Your score is not saved.',
  'over.yesMenu': 'Leave', 'over.yesAgain': 'Play again',
  'set.askStory': 'Replay the story? The game forgets which lines you have seen.', 'set.yesPreset': 'Switch',

  'hud.score': 'Score', 'hud.residents': 'Residents', 'hud.floor': 'Floor', 'hud.wind': 'Wind', 'hud.stability': 'Stability',
  'hud.slowmo': 'Slow-mo', 'hud.slowmoKey': '[Shift]', 'hud.anchor': 'Anchor', 'hud.anchorKey': '[A]', 'hud.steady': 'Steady', 'hud.steadyKey': '[S]', 'hud.next': 'Next',
  'hud.hint': 'Tap or press Space when the block is over the tower',
  'hud.free': 'Free camera (F)', 'free.hint': 'Drag to look · W A S D to fly · Q E down and up · Shift faster · F or Esc to return',
  'free.hintTouch': 'One finger looks · two fingers move, pinch to fly', 'free.back': 'Back to the game', 'free.enterCasino': 'Enter Casino',
  'hud.camera': 'Change camera', 'hud.pause': 'Pause', 'hud.lives': 'Lives',

  // the hidden slot (S0014 01-02), opened by typing a secret word near the casino in free camera; play coins only
  'zeus.title': 'Thunder of Zeus', 'zeus.close': 'Close', 'zeus.balance': 'Coins', 'zeus.bet': 'Bet', 'zeus.win': 'Win', 'zeus.spin': 'Spin', 'zeus.freeSpin': 'Free spin',
  'zeus.refill': 'Refill 1000 coins', 'zeus.betDown': 'Lower the bet', 'zeus.betUp': 'Raise the bet', 'zeus.mult': 'Storm',
  'zeus.note': 'Play coins only. No real money.', 'zeus.rules': '8 or more of a kind pay anywhere. 4 temples give free spins.',
  'zeus.broke': 'Out of coins',
  'zeus.fast': 'Fast', 'zeus.fastAria': 'Toggle fast spin',
  'zeus.noWin': 'No win', 'zeus.tapSkip': 'Tap or click to skip',
  'zeus.bigWin': 'BIG WIN', 'zeus.megaWin': 'MEGA WIN', 'zeus.epicWin': 'EPIC WIN',
  'zeus.freeIntroSub': 'Multipliers stack across every spin',
  'zeus.freeEndTitle': 'Free spins complete',
  'zeus.multSum': 'Multiplier', 'zeus.total': 'Total',
};

export const S = {
  // the tutorial with the foreman (S0006 07): short, friendly lines; steps in the order of js/core/tutorial.ts
  tutorial: {
    name: 'Foreman Fero', skip: 'Skip tutorial', next: 'Next', cont: 'Continue', go: "Let's build", stuck: 'No luck yet? No problem, carry on whenever you like.',
    portraitAlt: 'Foreman Fero, smiling in a white hard hat',
    steps: {
      welcomeAfterStory: "Now the controls. I'll show you how to stack a tower. It won't take long.",   // after the prologue and the Terasa briefing: Fero has already introduced himself
      welcome: "Hello, I'm Fero, your foreman. Welcome to Terasa! I'll show you how to stack a tower. It won't take long.",
      drop: 'The crane brings a block. Tap the screen or press Space to let it go.',
      timing: 'The crane swings, so be patient. Let go when the block hangs right above the tower. The ring shows where it lands.',
      perfect: 'Now aim for the middle. A block that lands dead centre is Perfect, and it steadies the whole tower.',
      combo: 'Perfect after Perfect builds a combo, and a combo means more points. Try two in a row.',
      wind: 'This is the wind. It leans the hook and cable downwind, so the swing is the crane and the drift is the wind. It also makes the tower sway. Read it before you drop.',
      stability: 'This bar is the Stability of your tower. Off-centre blocks and wind drain it. Keep it full, or the tower will topple.',
      slowmo: 'Slow-mo calms the whole crane for a moment. Hold Shift, or the button on a phone, to line up a tricky drop. The bar shows how much is left.',
      anchor: 'The Anchor holds the tower still for a moment. Press A when it sways badly. You only carry a few, so use them well.',
      steady: 'Land 5 perfects in a row to charge Steady. Then press S, or tap this button on a phone, to calm the crane swing for 8 seconds.',
      nextblock: 'Here is the next block. It comes in kinds, and each one acts differently. The panel names it, so know it before it arrives.',
      population: 'Every floor brings new residents. Reach the goal and the next plots open up.',
      lives: 'Miss the tower, or topple a few floors, and you lose a life. These hearts show how many are left, so take care.',
    } as Record<string, string>,
    kinds: (labels: string[]): string => `Block kinds: ${labels.join(', ')}.`,
    tapHint: 'Tap to continue', tapFinish: 'Tap to skip the typing',
    done: (floors: number): string => `That's all I know! Build ${floors} floors and Terasa is done. I'll be on the site if you need me.`,
    progress: (i: number, n: number): string => `${i} / ${n}`,
  },

  // Christmas Kosice (S0006 14, S0012 02): festive variants for theme-on normal play and the Christmas Kosice campaign.
  // DRAFT (S0012 02): prologue, campaignStart, and epilogue are draft English lines awaiting the developer's approval before shipping.
  // Facts and source URLs are recorded in work/tasks/S0012-christmas-kosice/02-christmas-stories.md.
  xmas: {
    tagline: 'Merry Christmas and a happy New Year from Kosice!',   // S0017 03: the title tagline while Christmas Kosice is on
    tutorialWelcome: "Ho ho ho, I'm Fero, your foreman, and yes, that is a Santa hat. Welcome to Terasa! I'll show you how to stack a tower. It won't take long.",
    normalPrologue: [
      "Ho ho ho! I'm Fero, foreman of the Kosice crew — and yes, the crew talked me into the Santa hat.",
      'Five snowy plots across the city are waiting for new towers, all the way to St Elisabeth Cathedral.',
      'Drop each floor straight onto the last. Ready to build in the snow?',
    ],
    prologue: [
      "Ho ho ho, welcome back, builder! I'm Fero — still in the Santa hat, still running the tallest crane in Kosice.",
      'The whole city is dressed for winter now: snow on the tile roofs, garlands across Hlavna, and a sleigh somewhere above the spire.',
      'Five plots again, only taller and stricter this time. One flawless run for the second star, 60 percent perfect for the third. Ready for Christmas Kosice?',
    ],
    start: {
      terasa: ['Merry Christmas from Terasa! Even the panel blocks wear lights tonight. Let us build something warm.'],
      juzna: ['Juzna trieda is all lit up. Fresh snow, wide street, tall plans. Keep the crane steady, builder.'],
      kulturpark: ['Kulturpark under the snow. The old barracks never looked so cosy. Up we go, floor by floor.'],
      'hlavna-south': ['Glass towers with Christmas lights, and not one crooked floor. Our tower must sparkle just as bright.'],
      cathedral: ['Cathedral square, the last plot, and the Christmas market is open. St Elisabeth is watching. Make this one a tower to remember.'],
    } as Record<string, string[]>,
    campaignStart: {
      terasa: [
        'We start back on Terasa. Every Advent, Kosice-Zapad hosts Magical Christmas on Terasa right in front of OC Galeria, kicking off from late November to 22 December when the estate tree lights up.',
        'The neighbours bring music, warm treats, and half the estate out into the snow.',
        'Give them a taller winter landmark: 18 floors straight up, and watch those star rules.',
      ],
      'hlavna-south': [
        'Back to the business centre south of Hlavna. Did you know Kosice held Christmas markets a full century ago?',
        'In December 1926 a charity market filled the City Park skating pavilion with handmade crafts, warm food, and an afternoon orchestra, while holiday windows shone along Hlavna.',
        'Our contract here is 20 floors. Keep every drop crisp over the snow.',
      ],
      kulturpark: [
        'Kulturpark was built as army barracks and reopened as an arts hub when Kosice was European Capital of Culture in 2013.',
        'All December the city blends Advent concerts, exhibitions, and "Fairytale in the City Park" across its halls and parks.',
        'Time for 24 floors beside the quiet winter courtyards. No lives lost if you want that second star.',
      ],
      juzna: [
        'Juzna trieda, right across from Aupark and the square. From late November to 30 December, outdoor Christmas markets fill the plaza before Aupark with punch, food stalls, light shows, and St Nicholas on 6 December.',
        'The winter wind whips straight down the avenue here.',
        '28 floors, builder. Steady hands and warm gloves.',
      ],
      cathedral: [
        'The grand finale beside St Elisabeth Cathedral. Kosice Fairytale Christmas opens on 1 December at 5 pm, lighting Hlavna Street around the cathedral and the Immaculata.',
        'Stalls serve lokse, kapustnica, and roasted chestnuts from 1 to 23 December, pause for Christmas, and reopen from 26 to 31 December right into New Year\'s Eve.',
        '32 floors beneath the spire — our tallest tower yet. Bring Kosice a skyline to ring in the new year.',
      ],
    } as Record<string, string[]>,
    epilogue: [
      'Five winter towers, taller than the last, glowing from Terasa right down to the cathedral square.',
      'The market stalls are still steaming, midnight is almost here, and New Year\'s Eve belongs to Kosice.',
      'Come on up to the roof with the crew — let us watch the fireworks light up the new year.',
    ],
    endWon: ' Happy holidays from the whole crew!',
    finale: [
      'My granddad laid panels in Terasa. He would have loved this view, with Kosice all lit up for Christmas.',
      'Thank you, builder. The crane is yours whenever you want it. Merry Christmas and a Happy New Year!',
      'Hush now, and look up. The New Year fireworks are for you.',
    ],
  },

  // the story with the foreman (S0006 08): Fero's crew builds across Kosice, from the panel blocks of Terasa to the old town. Original lines, short and friendly.
  // The rules (which line when, seen once) are in js/core/story.ts; the numbers in STORY (js/config.ts).
  story: {
    name: 'Foreman Fero', next: 'Next', go: 'To work', skip: 'Skip story', skipEpilogue: 'Skip', close: 'Close', skipFinale: 'Skip', creditsLabel: 'Credits',
    next2: 'Continue',
    // the prologue: once, before the first plot (S0009 03); the briefings: 2-5 lines each when a plot opens; the epilogue: before the finale. Fero's draft lines, approved by the developer before they ship.
    prologue: [
      "Morning! I'm Fero, foreman of the Kosice crew. You must be the new crane operator.",
      'Five plots across the city are waiting for new towers. We start small and finish under the cathedral.',
      'Drop each floor straight onto the last. Clean drops make tall, steady towers. Ready?',
    ],
    start: {
      terasa: [
        'First job: Terasa, one of the big panel estates built in the west of Kosice in the 1960s.',
        'People here need flats. Give them a solid block of 12 floors.',
      ],
      'hlavna-south': [
        'The Terasa block passed inspection. The office in town noticed.',
        'So the next contract is yours: an office tower in the business centre, south of the old town.',
        'Glass neighbours everywhere. 14 floors, and keep it straight.',
      ],
      kulturpark: [
        'Two jobs, two happy clients. Not bad for a new operator!',
        'Kulturpark was an army barracks. For 2013, when Kosice was European Capital of Culture, it became a park for art and concerts.',
        'They want a hotel next to it, 16 floors. Careful: no more than two lives lost.',
      ],
      juzna: [
        'The hotel is open, and the guests love the view.',
        "Now Juzna trieda, by the Liberators' Square monument and Aupark. Busy roads, buses on both sides, and the wind gets stronger.",
        '20 floors of panel flats. Take your time with each drop.',
      ],
      cathedral: [
        'This is the big one. The city wants a tower near St Elisabeth, the largest church in Slovakia.',
        'She has stood here since the 14th century, so our tower must be worthy of her.',
        '22 floors, and at least 30 percent of the drops perfect. The whole crew is watching.',
      ],
    } as Record<string, string[]>,
    epilogue: [
      'Five towers, from the panel blocks of Terasa to the heart of the old town.',
      'When I started, I laid panels myself. Today you built a skyline.',
    ],
    end: {
      terasa: {
        lost: "That one fell over, but panels always do on the first try. The crew is laughing with you, not at you. Try again.",
        one: 'A tower stands on Terasa! A bit wobbly, but it stands. The road to the old town is open.',
        two: 'Neat work on Terasa. My granddad would nod at that tower. On to the business centre!',
        three: 'Three stars on the first plot! The crew wants to carry you on their shoulders. Almost.',
      },
      juzna: {
        lost: 'The street gave us a hard time. Shake it off, have a coffee, and we go again.',
        one: 'Juzna trieda has a new tower. It is not pretty yet, but it is ours. Next stop: Cathedral square!',
        two: 'Good, solid floors. The tram drivers are waving at us. On we go!',
        three: 'Perfect work on Juzna trieda. Even Aupark Tower looks a bit jealous. The cathedral is next!',
      },
      kulturpark: {
        lost: 'The old barracks held its ground this time. We learn from it. One more go?',
        one: 'Standing in the park, and the kids from the court are cheering. Juzna trieda next.',
        two: 'Fine work. The park has a proper tower now, and the crew took the tie canopy for a rest stop.',
        three: 'A star-studded tower in Kulturpark! The soldiers would have saluted. Juzna trieda is next.',
      },
      'hlavna-south': {
        lost: 'The glass towers laughed, just a little. Let us show them next time.',
        one: 'It stands among the offices. Not the tallest, but nobody here has built one like it. Kulturpark next!',
        two: 'Steady, sharp and tidy. The office people stop and watch the crane. Kulturpark is next!',
        three: 'Best tower on Sturova street, and it is ours! On to Kulturpark.',
      },
      cathedral: {
        lost: 'So close to the end, and the tower lost its nerve. Breathe. The cathedral can wait for us.',
        one: 'We did it! The tower stands beside St Elisabeth. Come up to the roof with us.',
        two: 'A tower worthy of the old town! Come up to the roof, the sunset is waiting.',
        three: 'Three stars at the cathedral! Nobody in Kosice will forget this one. Up to the roof with us!',
      },
    } as Record<string, Record<string, string>>,
    perfect: (n: number): string => `${n} perfect drops! Even the crane driver is proud of your hands.`,
    // two subtitles for the flight into a plot: the first over the way, the second when the new plot shows its sights
    fly: {
      terasa: ['Back to where it all began.', 'Terasa, the panel blocks. Almost home.'],
      juzna: ['Off we go, down Sturova towards the old town edge.', 'Juzna trieda ahead — the monument and Aupark across the road.'],
      kulturpark: ['Along Sturova and Zizkova. Kosice is a city of long streets.', 'Kulturpark, the old barracks. Now a park.'],
      'hlavna-south': ['Straight down Sturova, to the business centre.', 'Glass towers! Ours will be taller. Almost.'],
      cathedral: ['Through the old streets, to the heart of the city.', 'There is St Elisabeth. Our last plot lies right below her.'],
    } as Record<string, string[]>,
    // the finale on the roof: one line after another
    finale: [
      'My granddad laid panels in Terasa. He would have loved this view.',
      'Thank you, builder. The crane is yours whenever you want it.',
    ],
    finaleTitle: 'Skyline Stack',
    finaleSub: 'A tower for every part of Kosice',
    // the credits (from CREDITS.md): every author whose music, sound, texture or data the game uses
    credits: [
      { h: 'Author', lines: ['Kostiantyn Damaskin'] },
      { h: 'The project', lines: [...ABOUT.slice(1), 'Built with Three.js (MIT)'] },
      { h: 'Foreman Fero and the crew', lines: ['Original characters, models and story', 'Models of Kosice, the cathedral, trams, buses, cars and the tower: own work'] },
      {
        h: 'Music',
        lines: [
          '"Calm Ambient 1" by cynicmusic (The Cynic Project / cynicmusic.com / pixelsphere.org)',
          '"Lofi Hip Hop Loop" by omfgdude',
          '"Midnight Cruiser" by Zane Little Music',
          '"AlphaTron" by DST',
          '"Space City" by MintoDog',
          '"Medieval: Minstrel Dance" by RandomMind',
          '"the town where i got the magic bottle" by Ragnar Random',
          '"Empacotatron" by Fupi',
          'OpenGameArt (CC0)',
          '"Jingle Bells" and "Ring the Bells" by Starlifter and Roots in Blue, United States Air Force Band of Mid-America (Public domain, Wikimedia Commons)',
          '"Deck the Halls" by the United States Air Force Band (Public domain, Wikimedia Commons)',
          '"Christmas lights" by TRG Banks (CC0, Wikimedia Commons)',
          '"Dvorak Polka" Kevin MacLeod (incompetech.com)',
          'Licensed under Creative Commons: By Attribution 4.0 License',
          'http://creativecommons.org/licenses/by/4.0/',
          '"Neon Laser Horizon" Kevin MacLeod (incompetech.com)',
          'Licensed under Creative Commons: By Attribution 4.0 License',
          'http://creativecommons.org/licenses/by/4.0/',
        ],
      },
      { h: 'Sounds', lines: ['Freesound: ch_ase, Qvantor, bastipictures, NomadApe, richwise (CC0)', '"City Ambiance (New York)" by knufds, https://freesound.org/s/345948, licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)'] },
      { h: 'Models, textures and sky', lines: ['KayKit City Builder Bits by Kay Lousberg (CC0)', 'Poly Haven textures and sky by Greg Zaal, Jarod Guest and the Poly Haven authors (CC0)', 'Grass 004 by ambientCG (CC0)'] },
      { h: 'Maps and relief', lines: ['Map data (c) OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright', 'Relief from Terrain Tiles (Mapzen / Tilezen) on AWS Open Data: SRTM, EU-DEM (Copernicus)'] },
      { h: 'Fonts and code', lines: ['Press Start 2P by CodeMan38 (OFL 1.1)', 'VT323 by Peter Hull (OFL 1.1)', 'Draco decoder by Google (Apache 2.0)'] },
      { h: 'Thank you for playing', lines: ['Kosice, Slovakia'] },
    ] as { h: string; lines: string[] }[],
    portraitAlt: 'Foreman Fero, smiling in a white hard hat',
  },
  // title and new game
  bestTower: (score: number, floors: number): string => `Best tower <b>${score}</b> · ${floors} floors`,
  noRecords: 'No records yet. Be the first.',
  customNote: (loc: string, btype: string, weather: string, target: number | null): string =>
    `${loc} · ${btype} · ${weather === 'Auto' ? 'Dynamic weather' : `Fixed ${weather}`} · ${target != null ? `Target ${target} floors` : 'Infinite'}`,
  customComplete: (loc: string): string => `${loc} complete`,
  customFailed: (loc: string): string => `${loc} failed`,
  districtCard: (fictional: boolean, country: string, goal: number): string => `${fictional ? 'Made-up city' : country} · 5 plots · goal ${goal} residents`,
  // S0012 01: the Christmas Kosice campaign card on the district list
  xmasCampaign: { name: 'Christmas Kosice', locked: 'Finish the story of Kosice to open it', open: (goal: number) => `Kosice in winter · 5 plots, taller towers, stricter stars · goal ${goal} residents`, leave: 'Back to Kosice', leaveSub: 'Leave the Christmas campaign (the page reloads)' },
  districtClosed: (country: string): string => `${country} · opened, not built yet`,
  meterLbl: { crane: 'Crane', wind: 'Wind', precision: 'Precision', lives: 'Lives' },

  // loading
  bootHints: [
    'Drop the block when it is over the tower.',
    'A perfect landing calms the tower and builds a combo.',
    'Hold Shift for slow-mo. It refills by itself.',
    'Press A to anchor the tower: no sway for 3 seconds.',
    'Every plot of Kosice is built from real map data.',
    'Wind and rain get stronger as you climb.',
  ],
  fetching: 'Fetching the city...',
  // the plot loader between plots (S0006 22)
  plotLoadGoal: (target: number): string => `Goal: ${target} floors`,
  plotLoadSteps: ['Fetching the plot...', 'Building the streets...', 'Warming up the crane...', 'Taking off...'],
  madeUpCity: 'Made-up city',
  menuLoading: (city: string): string => `Loading ${city}...`,
  introPlot: (place: string, n: number, total: number): string => `${place} · plot ${n} of ${total}`,
  // the points of interest named in the lower bar while the camera passes them (S0006 05; ids of js/core/flight-data.ts)
  poiNames: {
    'galeria': 'OC Galeria',
    'trieda-snp': 'Trieda SNP & tram stop',
    'trade-center': 'Trade Center Kosice, SIEMENS',
    'magistrat': 'Magistrat of Kosice',
    'steel-arena': 'Steel Arena',
    'sturova-ave': 'Sturova Avenue & trams',
    'business-centre-kosice': 'Business Centre Kosice',
    'krajsky-sud': 'Regional Court',
    'kulturpark-charlie': 'Kulturpark pavilions & barracks',
    'kulturpark-court': 'Kulturpark courtyard & park',
    'sturova-zizkova': 'Sturova & Zizkova',
    'aupark': 'Aupark canopy & plaza',
    'dargov-casino': 'Dargov & Casino Hotel',
    'osloboditelov': "Liberators' Monument",
    'st-elisabeth': 'Cathedral of St. Elisabeth',
    'fountain': 'Singing Fountain & Hlavna',
    'state-theatre': 'State Theatre',
  } as Record<string, string>,
  filesFailed: (names: string): string => `Some files did not load (${names}). Playing without them.`,
  loadFailed: (msg: string): string => `Could not load the city: ${msg}. Playing the basic scene.`,

  // settings
  resetConfirm: 'Sure? Click again', resetDone: 'Done',
  askPreset: (preset: string): string => `Switch to ${preset}? Your Custom graphics values are lost.`,
  muteOn: 'Mute sound', muteOff: 'Unmute sound',

  // scores
  noScores: 'No scores yet. Your first tower goes here.',
  floorsShort: (n: number): string => `${n} fl`,
  defaultName: 'Player', saved: 'Saved',

  // game over and plot result
  gameOver: 'Game Over', levelFailed: (city: string): string => `${city} failed`, playAgain: 'Play again', retry: 'Retry',
  stat: { score: 'Score', height: 'Height', residents: 'Residents', stars: 'Stars', perfects: 'Perfects', livesLost: 'Lives lost', bonus: 'Bonus', bestHere: 'Best here', worstWeather: 'Worst weather' },
  floors: (n: number): string => `${n} floors`,
  none: 'None',
  plotBuilt: (name: string): string => `${name} built`, plotNotCounted: (name: string): string => `${name} not counted`,
  counted: 'Counted', notCounted: 'Not counted',
  metRequirement: (req: string): string => `You met the requirement: ${req}.`,
  neededRequirement: (why: string, req: string): string => `${why}. Needed: ${req}.`,
  whyShort: (target: number, best: number): string => `the tower did not reach ${target} floors (best ${best})`,
  whyLives: (lost: number, max: number): string => `${lost} lives lost, the limit is ${max}`,
  whyPerfect: (share: number, need: number): string => `${share} % perfect landings, ${need} % needed`,
  bonusView: 'View +20 %', bonusSkyline: 'Skyline +15 %',
  starsOf: (n: number): string => `${n} of 3 stars`,
  districtLine: (city: string, res: number, goal: number): string => `${city} district · residents <b>${res}</b> / ${goal}`,
  residentsProgress: 'Residents towards the goal',
  plotsBuilt: (c: number, p: number, s: number, ms: number): string => `${c} / ${p} plots built · ${s} / ${ms} stars`,
  goalReached: 'Goal reached', goalReachedEarlier: 'Goal reached earlier',
  nextCityOpened: (city: string): string => `Next city opened: ${city}.`, nextCityOpenedPlain: 'Next city opened.', noNextCity: 'Newtown has no next city. Keep building it.',

  // district map
  mapTitle: (city: string): string => `${city} District`,
  mapSubReal: 'Five plots from the outskirts to the centre. Reach the residents goal to open the next city.',
  mapSubFictional: 'A made-up city. Build outward from the edge estate to the plaza.',
  mapResidents: (res: number, goal: number, reached: boolean): string => `Residents <b>${res}</b> / ${goal}${reached ? ' · goal reached' : ''}`,
  plotAria: (n: number, name: string, kind: string): string => `Plot ${n}: ${name}, ${kind}`,
  kind: { built: 'built', open: 'open', locked: 'locked' },
  tag: (label: string): string => label,
  plotMeta: (target: number, rate: number): string => `${target} floors · ${rate} residents per floor`,
  countIt: (req: string): string => `To count it: ${req}.`,
  statusBuilt: (res: number, best: number): string => `Built · ${res} residents · best ${best} fl`,
  statusOpenMissed: (best: number): string => `Open · best so far ${best} fl, requirement missed`,
  statusOpen: 'Open', statusLocked: 'Locked · build the plot before it first',
  whyBuilt: 'Built earlier. Build the plots before it first to play it again.', whyNotBuilt: 'This city is not built yet.',
  play: 'Play', replay: 'Replay',
  viewBonus: (pct: number, names: string, floors: number): string => `<b class="c-ok">View +${pct} %</b> sees ${names} from ${floors} floors up`,
  noView: '<b>View</b> no landmark in sight here',
  skyline: (pct: number, m: number, diff: number): string => `<b class="c-ok">Skyline +${pct} %</b> a built tower within ${m} m that differs by ${diff}+ floors`,
  req: {
    reach: (n: number): string => `reach ${n} floors`,
    lives: (n: number): string => `lose at most ${n} ${n === 1 ? 'life' : 'lives'}`,
    perfect: (pct: number): string => `at least ${pct} % perfect landings`,
  },
  landmarks: { 'st-elisabeth': 'St Elisabeth Cathedral', 'state-theatre': 'State Theatre', hlavna: 'Hlavna street', magistrat: 'the Magistrat', 'trade-center': 'Trade Center Kosice', police: 'the police building', galeria: 'OC Galeria', 'clock-tower': 'the Meridian Clock Tower', 'lantern-bridge': 'the Lantern Bridge', osloboditelov: 'the Namestie osloboditelov memorial', aupark: 'Aupark' } as Record<string, string>,

  // HUD
  hudTarget: (n: number, t: number): string => `Target ${n} / ${t}`,
  hudLivesMax: (max: number, lost: number): string => `Lose at most ${max}: lost ${lost}`,
  hudPerfect: (need: number, now: number): string => `${need} % perfect: ${now} %`,
  hudNoReq: 'No extra requirement',
  // phone HUD (S0009 05): short, one rule per line, so the lines stay under the hearts and clear of the floor counter
  hudLivesShort: (max: number, lost: number): string => `Lost ${lost}/${max}`,
  hudPerfectShort: (need: number, now: number): string => `Perfect ${now}/${need} %`,
  meters: (n: number): string => `${n} m`,
  combo: (x: number): string => `Combo ×${x}`, goldenNext: 'Golden next',
  trendUp: 'Gusting ▲', trendDown: 'Easing ▼', trendSteady: 'Steady',
  nextWeather: (name: string, left: number): string => `${name} in ${left} fl`,
  // the weather card a floor before a change (key = weather kind; ticket 13 adds a line per new kind) and its small line
  wxAhead: { clear: 'Skies clearing', partly: 'Clouds drifting in', overcast: 'Clouds coming in', drizzle: 'Drizzle starting', rain: 'Rain coming in', snow: 'Snow on the way', storm: 'Storm closing in', fog: 'Fog rolling in', heatHaze: 'Heat building', sandstorm: 'Sandstorm approaching', typhoon: 'Typhoon approaching' } as Record<string, string>,
  wxAheadSub: 'Next floor',
  hintNow: (h: string): string => `Now: ${h}`, hintNext: (h: string): string => `Next: ${h}`,

  // in-world popups and banners
  pop: {
    reasons: { 'SLIPPED OFF': 'Slipped off', MISS: 'Miss' } as Record<string, string>,
    anchor: 'Anchor', steady: 'Steady', boing: 'Boing', collapse: (n: number): string => `Collapse −${n}`, target: 'Target reached',
    perfect: (combo: number): string => (combo > 1 ? `Perfect ×${combo}` : 'Perfect'), good: 'Good', risky: 'Risky', golden: 'Golden · calm',
  },
  zeus: {
    freeLeft: (n: number): string => `Free spins left: ${n}`, freeWon: (n: number): string => `Round win: ${n}`,
    freeStart: (n: number): string => `${n} FREE SPINS`, freeMore: (n: number): string => `+${n} FREE SPINS`,
    freeEnd: (n: number): string => `Total won: ${n}`, resume: (n: number): string => `${n} free spins waiting`,
    multTag: (m: number): string => `x${m}`, bigWin: (n: number): string => `Win ${n}`,
    symNames: { drop: 'Aqua', lozenge: 'Emerald', oval: 'Amber', star: 'Coral', amphora: 'Amphora', wreath: 'Wreath', lyre: 'Lyre', owl: 'Owl', helmet: 'Helmet', bolt: 'Bolt' } as Record<string, string>,
  },
  banner: {
    lightning: 'Lightning incoming', goldenNext: 'Golden block next', anchorGained: '+1 anchor', steadyGained: 'Steady ready (S)', gust: 'Sandstorm gust incoming',
    quakeWarning: (floor: number): string => `Earthquake at floor ${floor}`, quake: 'Earthquake',
  },
};

/** The invented shop and cafe names of the old town (S0006 45), by kind (the kinds of js/core/shopfronts.ts). No real brand, no real shop. Each kind has at least three names; the
 *  sign of a shop front takes `names[sign % names.length]`. `label` is the short word on the hanging blade signs. */
export const SHOP_NAMES: Record<string, { label: string; names: string[] }> = {
  cafe: { label: 'Cafe', names: ['Cafe Linden', 'The Copper Kettle', 'Blue Cup Cafe', 'Little Bean', 'Maple & Moon'] },
  restaurant: { label: 'Bistro', names: ['Bistro Mill Street', 'The Salt Cellar', 'Three Pears Kitchen'] },
  bakery: { label: 'Bakery', names: ['Golden Crust Bakery', 'Oak Oven Bread', 'Sugar & Rye'] },
  gelato: { label: 'Gelato', names: ['Gelato Meadow', 'Cold Spoon', 'Lemon Cart Ice Cream'] },
  books: { label: 'Books', names: ['Paper Lantern Books', 'The Quiet Shelf', 'Ink & Page'] },
  flowers: { label: 'Flowers', names: ['Poppy Lane Flowers', 'Green Thumb Florist', 'Petal House'] },
  boutique: { label: 'Fashion', names: ['Atelier Heron', 'Thread & Thimble', 'Velvet Door'] },
  gifts: { label: 'Gifts', names: ['The Gift Garden', 'Little Treasures', 'Wren & Willow'] },
  jeweller: { label: 'Jewels', names: ['Amber Hour Jewellers', 'Silver Moth', 'Clockwork Rings'] },
  pharmacy: { label: 'Pharmacy', names: ['Pharmacy at the Linden', 'Old Town Pharmacy', 'Fennel Pharmacy'] },
  wine: { label: 'Wine', names: ['Three Grapes Wine Bar', 'The Cork & Barrel', 'Vine Cellar'] },
};

/** Fills every [data-t] (inner HTML) and [data-t-aria] (aria-label) element of the page. */
export function applyStrings(root: ParentNode = document): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-t]')) { const v = UI[el.dataset.t as string]; if (v != null) el.innerHTML = v; }
  for (const el of root.querySelectorAll<HTMLElement>('[data-t-aria]')) { const v = UI[el.dataset.tAria as string]; if (v != null) el.setAttribute('aria-label', v); }
}

/*
 * File:    js/lang/sk.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-22
 * Purpose: Every text the player reads, in Slovak.
 */
// The shape and the notes on single texts are in js/lang/en.ts. The player is addressed informally (ty), without a past tense that would name a gender.
// Only characters that the pixel fonts have (tests/core/lang.test.ts): the arrows are ↑ ↓, a minus is a plain hyphen.
import type { Texts } from './en.js';
import { MUSIC, SOUNDS, FONTS } from './credits.js';
import { skForm, comma, capital, group } from './plural.js';

const floors = (n: number): string => `${n} ${skForm(n, 'poschodie', 'poschodia', 'poschodí')}`;
const lives = (n: number): string => `${n} ${skForm(n, 'život', 'životy', 'životov')}`;
const people = (n: number): string => `${n} ${skForm(n, 'obyvateľ', 'obyvatelia', 'obyvateľov')}`;
const plots = (n: number): string => `${n} ${skForm(n, 'parcela', 'parcely', 'parciel')}`;
const spins = (n: number): string => `${n} ${skForm(n, 'voľné točenie', 'voľné točenia', 'voľných točení')}`;

const ABOUT: string[] = [
  'Autor: Kostiantyn Damaskin',
  'Semestrálny projekt, predmet Počítačová grafika, školský rok 2026/2027',
  'Katedra počítačov a informatiky',
  'Fakulta elektrotechniky a informatiky',
  'Technická univerzita v Košiciach',
];

const UI: Texts['UI'] = {
  'common.back': 'Späť', 'aria.scene': 'Herná scéna Skyline Stack', 'aria.menu': 'Hlavná ponuka',
  'title.tagline': 'Stavaj. Drž balans. Zdolaj počasie.',
  'title.foot': 'Enter vyberá · šípky posúvajú · Esc vracia späť',
  'menu.play': 'Hrať', 'menu.scores': 'Rekordy', 'menu.settings': 'Nastavenia', 'menu.help': 'Ako hrať',

  'new.title': 'Nová hra', 'new.storyTitle': 'Príbeh / Štvrte', 'new.customTitle': 'Vlastná hra', 'new.modePick': 'Vyber si režim',
  'new.modeStory': 'Príbeh / Štvrte', 'new.modeStorySub': 'Kampaň cez Košice, Vianočné Košice a Newtown. Mesto a obťažnosť si vyberieš potom.',
  'new.modeCustom': 'Vlastná hra', 'new.modeCustomSub': 'Vyber si miesto, počasie, počet poschodí a obťažnosť.',
  'new.custom': 'Vlastná hra', 'new.location': 'Miesto', 'new.weather': 'Počasie', 'new.floors': 'Poschodia', 'new.districts': 'Štvrte', 'new.difficulty': 'Obťažnosť', 'new.start': 'Začať hru',
  'diff.easy': 'Ľahká', 'diff.normal': 'Normálna', 'diff.hard': 'Ťažká',

  'set.title': 'Nastavenia', 'set.lang': 'Jazyk', 'set.difficulty': 'Predvolená obťažnosť', 'set.music': 'Hudba', 'set.sfx': 'Zvukové efekty',
  'set.graphics': 'Kvalita grafiky', 'set.low': 'Nízka', 'set.medium': 'Stredná', 'set.high': 'Vysoká', 'set.custom': 'Vlastná',
  'set.shadowDist': 'Dosah tieňov', 'set.shadowSize': 'Kvalita tieňov', 'set.aa': 'Vyhladzovanie hrán', 'set.scale': 'Mierka obrazu', 'set.draw': 'Dohľadnosť',
  'set.d24': '24 m', 'set.d36': '36 m', 'set.d48': '48 m', 'set.d72': '72 m', 'set.d84': '84 m', 'set.d96': '96 m', 'set.sLow': 'Nízka',
  'set.fxaa': 'FXAA', 'set.smaa': 'SMAA', 'set.msaa4': 'MSAA x4', 'set.p75': '75%', 'set.p100': '100%', 'set.p125': '125%', 'set.p150': '150%',
  'set.short': 'Malá', 'set.long': 'Veľká',
  'set.camera': 'Kamera', 'set.front': 'Spredu', 'set.side': 'Zboku', 'set.top': 'Zhora',
  'set.xmas': 'Vianočné Košice', 'set.xmasWarn': 'Reštartovať parcelu, aby sa zmena prejavila? Postup v tejto hre sa stratí.', 'set.xmasRestart': 'Reštartovať', 'set.xmasCancel': 'Zrušiť', 'set.shake': 'Otrasy obrazu', 'set.hints': 'Tipy a rady', 'set.on': 'Zap.', 'set.off': 'Vyp.',
  'set.scores': 'Rekordy', 'set.reset': 'Vymazať',
  'set.tutorial': 'Tutoriál s majstrom', 'set.tutorialReplay': 'Prehrať znova',
  'set.story': 'Príbeh partie', 'set.storyReplay': 'Prehrať znova',

  'scores.title': 'Rekordy',

  'help.title': 'Ako hrať', 'help.controls': 'Ovládanie', 'help.landing': 'Dopad', 'help.blocks': 'Bloky', 'help.types': 'Typy budov', 'help.weather': 'Počasie',
  'help.controlsList':
    '<li><kbd>Medzerník</kbd> alebo <kbd>klik</kbd> pustí blok</li>'
    + '<li>Drž <kbd>Shift</kbd> a čas sa spomalí. Slow-mo sa dopĺňa samo.</li>'
    + '<li><kbd>A</kbd> ukotví vežu: 3 s bez kývania</li>'
    + '<li><kbd>S</kbd> upokojí hák na 8 s (získaš za 5 perfektných po sebe)</li>'
    + '<li><kbd>C</kbd> kamera · <kbd>P</kbd> pauza · <kbd>M</kbd> stlmiť zvuk</li>'
    + '<li><kbd>F</kbd> voľná kamera: let nad mestom, <kbd>F</kbd> alebo <kbd>Esc</kbd> ťa vráti</li>',
  'help.landingList':
    '<li><b class="c-amber">Perfektne</b> presne na stred: rastie kombo, veža sa upokojí, slow-mo sa doplní</li>'
    + '<li><b class="c-ok">Dobre</b> dosť blízko</li>'
    + '<li><b class="c-bad">Riskantne</b> posun vežu nakláňa</li>'
    + '<li>Ak blok presahuje o viac než polovicu, zošmykne sa. To stojí život.</li>',
  'help.about': 'O projekte', 'help.aboutList': ABOUT.map((l) => `<li>${l}</li>`).join(''),
  'help.weatherNote': 'Každé mesto má vlastné počasie podľa poschodí a vlastné udalosti. Pred každou príde varovanie.',

  'load.title': 'Načítavam',
  'boot.title': 'Staviam Košice', 'boot.first': 'Staviam mesto...',
  'plotload.title': 'Načítavam parcelu',
  'intro.skip': 'Medzerník alebo klik preskočí let',
  'pause.title': 'Pauza', 'pause.resume': 'Pokračovať', 'pause.restart': 'Reštartovať', 'pause.quit': 'Odísť do menu',
  'pause.askRestart': 'Reštartovať túto parcelu? Postup v tejto hre sa stratí.', 'pause.askRestartEndless': 'Začať odznova? Veža aj jej skóre sa stratia.',
  'pause.askQuit': 'Odísť do menu? Postup v tejto hre sa stratí.', 'pause.askQuitEndless': 'Odísť do menu? Veža aj jej skóre sa stratia.',
  'pause.askTutorial': 'Spustiť tutoriál? Postup v tejto hre sa stratí.', 'pause.askTutorialEndless': 'Spustiť tutoriál? Veža aj jej skóre sa stratia.',
  'pause.yesRestart': 'Reštartovať', 'pause.yesQuit': 'Odísť', 'pause.yesTutorial': 'Spustiť', 'pause.cancel': 'Zrušiť',
  'plot.next': 'Ďalšia parcela', 'plot.toMap': 'Späť na mapu', 'plot.retry': 'Skúsiť znova',
  'over.record': 'Nový rekord', 'over.name': 'Tvoje meno do tabuľky rekordov', 'over.save': 'Uložiť', 'over.menu': 'Menu',
  'over.askMenu': 'Späť do menu? Skóre nie je uložené.', 'over.askAgain': 'Hrať znova? Skóre nie je uložené.',
  'over.yesMenu': 'Odísť', 'over.yesAgain': 'Hrať znova',
  'set.askStory': 'Prehrať príbeh znova? Hra zabudne, ktoré repliky už poznáš.', 'set.yesPreset': 'Prepnúť',

  'hud.score': 'Skóre', 'hud.residents': 'Obyvatelia', 'hud.floor': 'Poschodie', 'hud.wind': 'Vietor', 'hud.stability': 'Stabilita',
  'hud.slowmo': 'Slow-mo', 'hud.slowmoKey': '[Shift]', 'hud.anchor': 'Kotva', 'hud.anchorKey': '[A]', 'hud.steady': 'Pokoj', 'hud.steadyKey': '[S]', 'hud.next': 'Ďalší',
  'hud.hint': 'Ťukni alebo stlač medzerník, keď je blok nad vežou',
  'hud.free': 'Voľná kamera (F)', 'free.hint': 'Ťahaním sa rozhliadaš · W A S D letíš · Q E dole a hore · Shift rýchlejšie · F alebo Esc späť',
  'free.hintTouch': 'Jedným prstom sa rozhliadaš · dvoma sa posúvaš, priblížením letíš', 'free.back': 'Späť do hry', 'free.enterCasino': 'Vstúpiť do kasína',
  'hud.camera': 'Zmeniť kameru', 'hud.pause': 'Pauza', 'hud.lives': 'Životy',

  'zeus.title': 'Diov hrom', 'zeus.close': 'Zavrieť', 'zeus.balance': 'Mince', 'zeus.bet': 'Stávka', 'zeus.win': 'Výhra', 'zeus.spin': 'Točiť', 'zeus.freeSpin': 'Voľné točenie',
  'zeus.refill': 'Doplniť 1000 mincí', 'zeus.betDown': 'Znížiť stávku', 'zeus.betUp': 'Zvýšiť stávku', 'zeus.mult': 'Búrka',
  'zeus.note': 'Len hracie mince. Žiadne skutočné peniaze.', 'zeus.rules': '8 a viac rovnakých vyhráva kdekoľvek. 4 chrámy dajú voľné točenia.',
  'zeus.broke': 'Došli mince',
  'zeus.fast': 'Rýchlo', 'zeus.fastAria': 'Prepnúť rýchle točenie',
  'zeus.noWin': 'Bez výhry', 'zeus.tapSkip': 'Ťuknutím alebo klikom preskočíš',
  'zeus.bigWin': 'VEĽKÁ VÝHRA', 'zeus.megaWin': 'MEGA VÝHRA', 'zeus.epicWin': 'EPICKÁ VÝHRA',
  'zeus.freeIntroSub': 'Násobiče sa sčítavajú cez všetky točenia',
  'zeus.freeEndTitle': 'Voľné točenia sa skončili',
  'zeus.multSum': 'Násobič', 'zeus.total': 'Spolu',
};

const S: Texts['S'] = {
  tutorial: {
    name: 'Majster Fero', skip: 'Preskočiť', next: 'Ďalej', cont: 'Pokračovať', go: 'Ideme stavať', stuck: 'Ešte to nevyšlo? Nič to, pokračuj, kedy chceš.',
    portraitAlt: 'Majster Fero sa usmieva v bielej prilbe',
    steps: {
      welcomeAfterStory: 'Teraz k ovládaniu. Ukážem ti, ako sa stavia veža. Nebude to dlho trvať.',
      welcome: 'Ahoj, som Fero, tvoj majster. Vitaj na Terase! Ukážem ti, ako sa stavia veža. Nebude to dlho trvať.',
      drop: 'Žeriav prinesie blok. Ťukni na obrazovku alebo stlač medzerník a pustíš ho.',
      timing: 'Žeriav sa kýve, tak pokojne počkaj. Pusti blok, keď visí presne nad vežou. Kruh ukazuje, kam dopadne.',
      perfect: 'A teraz mier na stred. Blok, ktorý sadne presne doprostred, je Perfektne a upokojí celú vežu.',
      combo: 'Perfektne za Perfektne, to je kombo, a kombo znamená viac bodov. Skús dva po sebe.',
      wind: 'Toto je vietor. Hák aj lano odkláňa po vetre, takže kývanie robí žeriav a posun vietor. Kýve aj vežou. Pozri naň, skôr než blok pustíš.',
      stability: 'Tento ukazovateľ je stabilita tvojej veže. Uberajú z nej bloky mimo stredu a vietor. Drž ho plný, inak sa veža zrúti.',
      slowmo: 'Slow-mo na chvíľu spomalí celý žeriav. Drž Shift, na telefóne tlačidlo, a pokojne si zamier aj ťažký blok. Ukazovateľ hovorí, koľko ho ešte máš.',
      anchor: 'Kotva na chvíľu udrží vežu úplne v pokoji. Stlač A, keď sa veľmi kýve. Máš ich len pár, tak si ich šetri.',
      steady: 'Polož 5 perfektných blokov po sebe a nabiješ Pokoj. Potom stlač S, na telefóne toto tlačidlo, a žeriav sa na 8 sekúnd upokojí.',
      nextblock: 'Tu vidíš ďalší blok. Je ich viac druhov a každý sa správa inak. Panel ti povie, ktorý príde, tak nech ťa nezaskočí.',
      population: 'S každým poschodím pribudnú noví obyvatelia. Dosiahni cieľ a otvoria sa ďalšie parcely.',
      lives: 'Keď netrafíš vežu alebo ti spadne pár poschodí, prídeš o život. Srdiečka ukazujú, koľko ich ešte máš, tak opatrne.',
    },
    kinds: (labels) => `Druhy blokov: ${labels.join(', ').toLowerCase()}.`,
    tapHint: 'Ťukni ďalej', tapFinish: 'Ťukni a text sa dopíše',
    done: (n) => `To je všetko, čo viem! Postav ${floors(n)} a Terasa je hotová. Keby niečo, som na stavbe.`,
    progress: (i, n) => `${i} / ${n}`,
  },

  xmas: {
    tagline: 'Veselé Vianoce a šťastný nový rok z Košíc!',
    tutorialWelcome: 'Ho ho ho, som Fero, tvoj majster, a áno, toto je santovská čiapka. Vitaj na Terase! Ukážem ti, ako sa stavia veža. Nebude to dlho trvať.',
    normalPrologue: [
      'Ho ho ho! Som Fero, majster košickej partie. A áno, na tú santovskú čiapku ma nahovorili chlapi.',
      'Päť zasnežených parciel po celom meste čaká na nové veže, až po Dóm svätej Alžbety.',
      'Každé poschodie pusti rovno na to predošlé. Ideme stavať do snehu?',
    ],
    prologue: [
      'Ho ho ho, vitaj späť, staviteľ! Tu Fero. Stále v santovskej čiapke a stále pri najvyššom žeriave v Košiciach.',
      'Celé mesto je už oblečené do zimy: sneh na škridlách, girlandy cez Hlavnú a kdesi nad vežou Dómu lietajú sane.',
      'Zase päť parciel, ale vyšších a prísnejších. Druhá hviezda je za hru bez straty, tretia za 60 percent perfektných. Ideme na Vianočné Košice?',
    ],
    start: {
      terasa: ['Veselé Vianoce z Terasy! Dnes večer svietia aj paneláky. Poďme postaviť niečo, pri čom človeka zahreje.'],
      juzna: ['Južná trieda celá žiari. Čerstvý sneh, široká ulica, vysoké plány. Drž žeriav pevne, staviteľ.'],
      kulturpark: ['Kulturpark pod snehom. Staré kasárne ešte nikdy nevyzerali tak útulne. Ideme hore, poschodie po poschodí.'],
      'hlavna-south': ['Sklené veže s vianočnými svetielkami a ani jedno krivé poschodie. Tá naša sa musí ligotať rovnako.'],
      cathedral: ['Námestie pri Dóme, posledná parcela a vianočné trhy sú otvorené. Svätá Alžbeta sa pozerá. Na túto vežu nech sa nezabudne.'],
    },
    campaignStart: {
      terasa: [
        'Začíname zase na Terase. Každý advent chystá Košice-Západ Čarovné Vianoce na Terase, hneď pred OC Galéria: od konca novembra do 22. decembra. Začínajú sa, keď sa rozsvieti sídliskový stromček.',
        'Hrá hudba, voňajú teplé dobroty a v snehu je pol sídliska.',
        'Postav im vyššiu zimnú dominantu: 18 poschodí rovno hore. A dávaj pozor na pravidlá hviezd.',
      ],
      'hlavna-south': [
        'Späť v biznis centre južne od Hlavnej. Vieš, že Košice mali vianočné trhy už pred sto rokmi?',
        'V decembri 1926 zaplnil korčuliarsky pavilón v Mestskom parku dobročinný trh: ručné výrobky, teplé jedlo a popoludní orchester. A na Hlavnej žiarili sviatočné výklady.',
        'Naša zákazka tu má 20 poschodí. Nech každý blok sadne čisto, aj v snehu.',
      ],
      kulturpark: [
        'Kulturpark postavili ako kasárne. Ako centrum umenia ho znova otvorili, keď boli Košice v roku 2013 Európskym hlavným mestom kultúry.',
        'Celý december sú v sálach a parkoch mesta adventné koncerty, výstavy a „Rozprávkovo“ v Mestskom parku.',
        'Čas na 24 poschodí vedľa tichých zimných nádvorí. Ak chceš druhú hviezdu, nesmieš stratiť ani život.',
      ],
      juzna: [
        'Južná trieda, hneď oproti Auparku a námestiu. Od konca novembra do 30. decembra sú pred Auparkom vianočné trhy: punč, stánky s jedlom, svetelná šou a 6. decembra aj Mikuláš.',
        'Zimný vietor tu fučí rovno po celej triede.',
        '28 poschodí, staviteľ. Pokojná ruka a teplé rukavice.',
      ],
      cathedral: [
        'Veľké finále pri Dóme svätej Alžbety. Košické rozprávkové Vianoce sa začínajú 1. decembra o 17:00 a rozsvietia Hlavnú okolo Dómu a Immaculaty.',
        'V stánkoch majú lokše, kapustnicu a pečené gaštany od 1. do 23. decembra. Cez Vianoce je pauza a od 26. do 31. decembra zase otvoria, až do Silvestra.',
        '32 poschodí pri veži Dómu, naša doteraz najvyššia veža. Daj Košiciam panorámu, s ktorou privítajú nový rok.',
      ],
    },
    epilogue: [
      'Päť zimných veží, vyšších než tie minulé, svieti od Terasy až po námestie pri Dóme.',
      'Zo stánkov sa ešte parí, polnoc je za rohom a Silvester patrí Košiciam.',
      'Poď s partiou hore na strechu. Pozrieme sa, ako ohňostroj rozsvieti nový rok.',
    ],
    endWon: ' Krásne sviatky od celej partie!',
    finale: [
      'Môj dedo kládol panely na Terase. Toto by sa mu páčilo, celé Košice vysvietené na Vianoce.',
      'Ďakujem ti, staviteľ. Žeriav je tvoj, kedykoľvek budeš chcieť. Veselé Vianoce a šťastný nový rok!',
      'A teraz ticho a pozri hore. Ten novoročný ohňostroj je pre teba.',
    ],
  },

  story: {
    name: 'Majster Fero', next: 'Ďalej', go: 'Do práce', skip: 'Preskočiť príbeh', skipEpilogue: 'Preskočiť', close: 'Zavrieť', skipFinale: 'Preskočiť', creditsLabel: 'Titulky',
    next2: 'Pokračovať',
    prologue: [
      'Dobré ráno! Som Fero, majster košickej partie. A ty budeš náš nový žeriavnik.',
      'Päť parciel po celom meste čaká na nové veže. Začneme v malom a skončíme pri Dóme.',
      'Každé poschodie pusti rovno na to predošlé. Z čistých dopadov sú vysoké a pevné veže. Môžeme?',
    ],
    start: {
      terasa: [
        'Prvá robota: Terasa, jedno z veľkých panelových sídlisk, ktoré vyrástli na západe Košíc v 60. rokoch 20. storočia.',
        'Ľudia tu potrebujú byty. Postav im poctivý panelák, 12 poschodí.',
      ],
      'hlavna-south': [
        'Panelák na Terase prešiel kolaudáciou. V kancelárii v meste si to všimli.',
        'Takže ďalšia zákazka je tvoja: kancelárska veža v biznis centre, južne od starého mesta.',
        'Všade naokolo samé sklo. 14 poschodí, a nech je to rovné.',
      ],
      kulturpark: [
        'Dve zákazky, dvaja spokojní klienti. Na nového žeriavnika to vôbec nie je zlé!',
        'V Kulturparku boli kasárne. Na rok 2013, keď boli Košice Európskym hlavným mestom kultúry, z nich urobili park pre umenie a koncerty.',
        'Vedľa chcú hotel, 16 poschodí. Pozor: stratiť môžeš najviac dva životy.',
      ],
      juzna: [
        'Hotel je otvorený a hostia si výhľad pochvaľujú.',
        'Teraz Južná trieda, pri pamätníku na Námestí osloboditeľov a pri Auparku. Rušné cesty, autobusy z oboch strán a vietor silnie.',
        '20 panelákových poschodí. Každému bloku dopraj čas.',
      ],
      cathedral: [
        'Toto je tá veľká. Mesto chce vežu pri svätej Alžbete, najväčšom kostole na Slovensku.',
        'Stojí tu už od 14. storočia, tak nech sa naša veža nemusí hanbiť.',
        '22 poschodí a aspoň 30 percent dopadov perfektných. Pozerá sa celá partia.',
      ],
    },
    epilogue: [
      'Päť veží, od panelákov na Terase až po srdce starého mesta.',
      'Keď som začínal, sám som kládol panely. Dnes tvojimi rukami vyrástla celá panoráma.',
    ],
    end: {
      terasa: {
        lost: 'Táto spadla, ale paneláky na prvý raz padajú vždy. Partia sa smeje s tebou, nie na tebe. Skús to znova.',
        one: 'Na Terase stojí veža! Trochu sa kníše, ale stojí. Cesta do starého mesta je voľná.',
        two: 'Čistá robota na Terase. Nad tou vežou by aj môj dedo uznanlivo kývol. Ideme do biznis centra!',
        three: 'Tri hviezdy hneď na prvej parcele! Partia by ťa niesla na pleciach. Skoro.',
      },
      juzna: {
        lost: 'Tá ulica nám dala zabrať. Oklep sa, daj si kávu a ideme znova.',
        one: 'Južná trieda má novú vežu. Krásavica to zatiaľ nie je, ale je naša. Ďalšia zastávka: námestie pri Dóme!',
        two: 'Dobré, pevné poschodia. Električkári nám mávajú. Ideme ďalej!',
        three: 'Perfektná robota na Južnej triede. Aj Aupark Tower trochu závidí. Na rade je Dóm!',
      },
      kulturpark: {
        lost: 'Staré kasárne sa tentoraz ubránili. Poučíme sa. Ešte raz?',
        one: 'Stojí v parku a deti z ihriska jasajú. Ďalej nás čaká Južná trieda.',
        two: 'Pekná práca. Park má konečne poriadnu vežu a partia si dáva prestávku pod prístreškom z kravát.',
        three: 'V Kulturparku stojí veža samá hviezda! Vojaci by zasalutovali. Na rade je Južná trieda.',
      },
      'hlavna-south': {
        lost: 'Sklené veže sa zasmiali, ale len trošku. Nabudúce im ukážeme.',
        one: 'Stojí medzi kanceláriami. Najvyššia nie je, ale takú tu ešte nikto nepostavil. Ďalej Kulturpark!',
        two: 'Pokojne, presne a načisto. Ľudia z kancelárií sa zastavujú a pozerajú na žeriav. Na rade je Kulturpark!',
        three: 'Najlepšia veža na Štúrovej, a je naša! Ideme na Kulturpark.',
      },
      cathedral: {
        lost: 'Tak blízko konca, a veža stratila nervy. Nadýchni sa. Dóm na nás počká.',
        one: 'Dokázali sme to! Veža stojí vedľa svätej Alžbety. Poď s nami hore na strechu.',
        two: 'Veža hodná starého mesta! Poď hore na strechu, západ slnka už čaká.',
        three: 'Tri hviezdy pri Dóme! Na túto vežu v Košiciach nikto nezabudne. Poď s nami na strechu!',
      },
    },
    perfect: (n) => `${n} ${skForm(n, 'perfektný dopad', 'perfektné dopady', 'perfektných dopadov')}! Na tvoje ruky je hrdý aj žeriav.`,
    fly: {
      terasa: ['Späť tam, kde sa to všetko začalo.', 'Terasa, naše paneláky. Skoro doma.'],
      juzna: ['Vyrážame dolu Štúrovou na kraj starého mesta.', 'Pred nami Južná trieda: pamätník a cez cestu Aupark.'],
      kulturpark: ['Po Štúrovej a Žižkovej. Košice sú mesto dlhých ulíc.', 'Kulturpark, staré kasárne. Dnes park.'],
      'hlavna-south': ['Rovno dolu Štúrovou, do biznis centra.', 'Sklené veže! Naša bude vyššia. Skoro.'],
      cathedral: ['Starými uličkami do srdca mesta.', 'Tam je svätá Alžbeta. Naša posledná parcela leží hneď pod ňou.'],
    },
    finale: [
      'Môj dedo kládol panely na Terase. Tento výhľad by sa mu páčil.',
      'Ďakujem ti, staviteľ. Žeriav je tvoj, kedykoľvek budeš chcieť.',
    ],
    finaleTitle: 'Skyline Stack',
    finaleSub: 'Veža pre každú časť Košíc',
    credits: [
      { h: 'Autor', lines: ['Kostiantyn Damaskin'] },
      { h: 'Projekt', lines: [...ABOUT.slice(1), 'Postavené na Three.js (MIT)'] },
      { h: 'Majster Fero a partia', lines: ['Pôvodné postavy, modely a príbeh', 'Modely Košíc, Dómu, električiek, autobusov, áut a veže: vlastná práca'] },
      { h: 'Hudba', lines: MUSIC },
      { h: 'Zvuky', lines: SOUNDS },
      { h: 'Modely, textúry a obloha', lines: ['KayKit City Builder Bits, Kay Lousberg (CC0)', 'Textúry a obloha z Poly Haven: Greg Zaal, Jarod Guest a autori Poly Haven (CC0)', 'Grass 004, ambientCG (CC0)'] },
      { h: 'Mapy a reliéf', lines: ['Mapové údaje (c) OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright', 'Reliéf z Terrain Tiles (Mapzen / Tilezen) na AWS Open Data: SRTM, EU-DEM (Copernicus)'] },
      { h: 'Písma a kód', lines: [...FONTS, 'Dekodér Draco, Google (Apache 2.0)'] },
      { h: 'Ďakujeme za hru', lines: ['Košice, Slovensko'] },
    ],
    portraitAlt: 'Majster Fero sa usmieva v bielej prilbe',
  },
  bestTower: (score, n) => `Najlepšia veža <b>${score}</b> · ${floors(n)}`,
  noRecords: 'Zatiaľ žiadne rekordy. Tvoj bude prvý.',
  customNote: (loc, btype, weather, target) =>
    `${loc} · ${btype} · ${weather === null ? 'Premenlivé počasie' : `Stále ${weather.toLowerCase()}`} · ${target != null ? `Cieľ ${floors(target)}` : 'Bez konca'}`,
  customComplete: (loc) => `${loc}: hotovo`,
  customFailed: (loc) => `${loc}: nevyšlo to`,
  districtCard: (fictional, country, goal) => `${fictional ? 'Vymyslené mesto' : country} · ${plots(5)} · cieľ ${people(goal)}`,
  xmasCampaign: { name: 'Vianočné Košice', locked: 'Otvorí sa po dohraní príbehu Košíc', open: (goal) => `Košice v zime · ${plots(5)}, vyššie veže, prísnejšie hviezdy · cieľ ${people(goal)}`, leave: 'Späť do Košíc', leaveSub: 'Odísť z vianočnej kampane (stránka sa načíta znova)' },
  districtClosed: (country) => `${country} · otvorené, ešte nepostavené`,
  meterLbl: { crane: 'Žeriav', wind: 'Vietor', precision: 'Presnosť', lives: 'Životy' },

  bootHints: [
    'Pusti blok, keď je nad vežou.',
    'Perfektný dopad upokojí vežu a zvyšuje kombo.',
    'Drž Shift a čas sa spomalí. Slow-mo sa dopĺňa samo.',
    'Stlač A a ukotvíš vežu: 3 sekundy bez kývania.',
    'Každá parcela v Košiciach je postavená podľa skutočnej mapy.',
    'Čím vyššie si, tým silnejší je vietor a dážď.',
  ],
  fetching: 'Sťahujem mesto...',
  plotLoadGoal: (target) => `Cieľ: ${floors(target)}`,
  plotLoadSteps: ['Sťahujem parcelu...', 'Staviam ulice...', 'Zahrievam žeriav...', 'Vzlietame...'],
  madeUpCity: 'Vymyslené mesto',
  menuLoading: (city) => `Načítavam ${city}...`,
  introPlot: (place, n, total) => `${place} · parcela ${n} z ${total}`,
  streets: {
    'Toryska': 'Toryská', 'Trieda SNP': 'Trieda SNP', 'Nerudova': 'Nerudova', 'Sturova': 'Štúrova', 'Zizkova': 'Žižkova', 'Namestie osloboditelov': 'Námestie osloboditeľov',
    'Juzna trieda': 'Južná trieda', 'Hlavna': 'Hlavná', 'Laborecka': 'Laborecká', 'Mlynarska': 'Mlynárska', 'Tajovskeho': 'Tajovského', 'Timonova': 'Timonova', 'Masiarska': 'Mäsiarska',
  },
  poiNames: {
    'galeria': 'OC Galéria',
    'trieda-snp': 'Trieda SNP a zastávka električiek',
    'trade-center': 'Trade Center Košice, SIEMENS',
    'magistrat': 'Magistrát mesta Košice',
    'steel-arena': 'Steel Aréna',
    'sturova-ave': 'Štúrova ulica a električky',
    'business-centre-kosice': 'Business Centre Košice',
    'krajsky-sud': 'Krajský súd',
    'kulturpark-charlie': 'Kulturpark, pavilóny a kasárne',
    'kulturpark-court': 'Kulturpark, nádvorie a park',
    'sturova-zizkova': 'Štúrova a Žižkova',
    'aupark': 'Aupark, prístrešok a námestie',
    'dargov-casino': 'Dargov a Casino Hotel',
    'osloboditelov': 'Pamätník osloboditeľov',
    'st-elisabeth': 'Dóm svätej Alžbety',
    'fountain': 'Spievajúca fontána a Hlavná',
    'state-theatre': 'Štátne divadlo',
  },
  filesFailed: (names) => `Niektoré súbory sa nenačítali (${names}). Hráme bez nich.`,
  loadFailed: (msg) => `Mesto sa nepodarilo načítať: ${msg}. Hráme v základnej scéne.`,

  resetConfirm: 'Naozaj? Klikni znova', resetDone: 'Hotovo',
  askPreset: (preset) => `Prepnúť na „${preset}“? Tvoje vlastné hodnoty grafiky sa stratia.`,
  muteOn: 'Stlmiť zvuk', muteOff: 'Zapnúť zvuk',

  noScores: 'Zatiaľ žiadne rekordy. Tu bude tvoja prvá veža.',
  floorsShort: (n) => `${n} posch.`,
  defaultName: 'Hráč', saved: 'Uložené',

  gameOver: 'Koniec hry', levelFailed: (city) => `${city}: nevyšlo to`, playAgain: 'Hrať znova', retry: 'Skúsiť znova',
  stat: { score: 'Skóre', height: 'Výška', residents: 'Obyvatelia', stars: 'Hviezdy', perfects: 'Perfektné', livesLost: 'Stratené životy', bonus: 'Bonus', bestHere: 'Najlepšie tu', worstWeather: 'Najhoršie počasie' },
  floors,
  none: 'Žiadny',
  plotBuilt: (name) => `${name}: postavené`, plotNotCounted: (name) => `${name}: nezapočítané`,
  counted: 'Započítané', notCounted: 'Nezapočítané',
  metRequirement: (req) => `Podmienka splnená: ${req}.`,
  neededRequirement: (why, req) => `${capital(why)}. Treba: ${req}.`,
  whyShort: (target, best) => `veža nemá ${floors(target)} (najviac ${best})`,
  whyLives: (lost, max) => `${skForm(lost, 'stratený', 'stratené', 'stratených')} ${lives(lost)}, limit je ${max}`,
  whyPerfect: (share, need) => `${share} % perfektných dopadov, treba ${need} %`,
  bonusView: 'Výhľad +20 %', bonusSkyline: 'Panoráma +15 %',
  starsOf: (n) => `${n} z 3 hviezd`,
  districtLine: (city, res, goal) => `Štvrť ${city} · obyvatelia <b>${res}</b> / ${goal}`,
  residentsProgress: 'Obyvatelia na ceste k cieľu',
  plotsBuilt: (c, p, s, ms) => `Parcely ${c} / ${p} · hviezdy ${s} / ${ms}`,
  goalReached: 'Cieľ splnený', goalReachedEarlier: 'Cieľ už bol splnený',
  nextCityOpened: (city) => `Otvorilo sa ďalšie mesto: ${city}.`, nextCityOpenedPlain: 'Otvorilo sa ďalšie mesto.', noNextCity: 'Po Newtowne už ďalšie mesto nie je. Stavaj ho ďalej.',

  mapTitle: (city) => `Štvrť ${city}`,
  mapSubReal: 'Päť parciel od okraja až do centra. Dosiahni cieľ obyvateľov a otvorí sa ďalšie mesto.',
  mapSubFictional: 'Vymyslené mesto. Stavaj od sídliska na okraji až po námestie.',
  mapResidents: (res, goal, reached) => `Obyvatelia <b>${res}</b> / ${goal}${reached ? ' · cieľ splnený' : ''}`,
  plotAria: (n, name, kind) => `Parcela ${n}: ${name}, ${kind}`,
  kind: { built: 'postavená', open: 'otvorená', locked: 'zamknutá' },
  tag: (label) => label,
  plotMeta: (target, rate) => `${floors(target)} · ${people(rate)} na poschodie`,
  countIt: (req) => `Započíta sa, ak splníš: ${req}.`,
  statusBuilt: (res, best) => `Postavená · ${people(res)} · najviac ${best} posch.`,
  statusOpenMissed: (best) => `Otvorená · zatiaľ najviac ${best} posch., podmienka nesplnená`,
  statusOpen: 'Otvorená', statusLocked: 'Zamknutá · najprv postav parcelu pred ňou',
  whyBuilt: 'Už je postavená. Ak ju chceš hrať znova, najprv postav parcely pred ňou.', whyNotBuilt: 'Toto mesto ešte nie je postavené.',
  play: 'Hrať', replay: 'Znova',
  viewBonus: (pct, names, n) => `<b class="c-ok">Výhľad +${pct} %</b> od ${n}. poschodia vidno: ${names}`,
  noView: '<b>Výhľad</b> odtiaľto nevidno žiadnu pamiatku',
  skyline: (pct, m, diff) => `<b class="c-ok">Panoráma +${pct} %</b> do ${m} m stojí veža, ktorá sa líši aspoň o ${floors(diff)}`,
  req: {
    reach: (n) => `postaviť ${floors(n)}`,
    lives: (n) => `stratiť najviac ${lives(n)}`,
    perfect: (pct) => `aspoň ${pct} % perfektných dopadov`,
  },
  landmarks: { 'st-elisabeth': 'Dóm svätej Alžbety', 'state-theatre': 'Štátne divadlo', hlavna: 'Hlavná ulica', magistrat: 'Magistrát', 'trade-center': 'Trade Center Košice', police: 'budova polície', galeria: 'OC Galéria', 'clock-tower': 'Hodinová veža Meridián', 'lantern-bridge': 'Lampášový most', osloboditelov: 'pamätník na Námestí osloboditeľov', aupark: 'Aupark', 'business-centre-kosice': 'Business Centre Košice', 'business-centre-kosice-3': 'Business Centre Košice 3', 'krajsky-sud': 'Krajský súd', 'steel-arena': 'Steel Aréna' },

  hudTarget: (n, t) => `Cieľ ${n} / ${t}`,
  hudLivesMax: (max, lost) => `Straty najviac ${max}: zatiaľ ${lost}`,
  hudPerfect: (need, now) => `${need} % perfektných: ${now} %`,
  hudNoReq: 'Bez ďalšej podmienky',
  hudLivesShort: (max, lost) => `Straty ${lost}/${max}`,
  hudPerfectShort: (need, now) => `Perf. ${now}/${need} %`,
  meters: (n) => `${n} m`,
  windSpeed: (v) => `${comma(v)} m/s`, seconds: (v) => `${comma(v)} s`,
  group,
  combo: (x) => `Kombo ×${String(x).replace('.', ',')}`, goldenNext: 'Ďalší je zlatý',
  trendUp: 'Silnie ↑', trendDown: 'Slabne ↓', trendSteady: 'Stály',
  nextWeather: (name, left) => `${name} o ${left} posch.`,
  wxAhead: { clear: 'Obloha sa čistí', partly: 'Prichádzajú obláčiky', overcast: 'Zaťahuje sa', drizzle: 'Začína mrholiť', rain: 'Blíži sa dážď', snow: 'Bude snežiť', storm: 'Blíži sa búrka', fog: 'Padá hmla', heatHaze: 'Prichádza horúčava', sandstorm: 'Blíži sa piesočná búrka', typhoon: 'Blíži sa tajfún' },
  wxAheadSub: 'Ďalšie poschodie',
  hintNow: (h) => `Teraz: ${h}`, hintNext: (h) => `Ďalší: ${h}`,

  pop: {
    reasons: { 'SLIPPED OFF': 'Zošmyklo sa', MISS: 'Vedľa' },
    anchor: 'Kotva', steady: 'Pokoj', boing: 'Hop', collapse: (n) => `Zrútenie -${n}`, target: 'Cieľ dosiahnutý',
    perfect: (combo) => (combo > 1 ? `Perfektne ×${combo}` : 'Perfektne'), good: 'Dobre', risky: 'Riskantne', golden: 'Zlatý · pokoj',
  },
  zeus: {
    freeLeft: (n) => `Zostáva voľných točení: ${n}`, freeWon: (n) => `Výhra v kole: ${n}`,
    freeStart: (n) => spins(n).toUpperCase(), freeMore: (n) => `+${spins(n).toUpperCase()}`,
    freeEnd: (n) => `Celková výhra: ${n}`, resume: (n) => `${skForm(n, 'Čaká', 'Čakajú', 'Čaká')} ${spins(n)}`,
    multTag: (m) => `x${m}`, bigWin: (n) => `Výhra ${n}`,
    symNames: { drop: 'Akvamarín', lozenge: 'Smaragd', oval: 'Jantár', star: 'Koral', amphora: 'Amfora', wreath: 'Veniec', lyre: 'Lýra', owl: 'Sova', helmet: 'Prilba', bolt: 'Blesk' },
  },
  banner: {
    lightning: 'Pozor, udrie blesk', goldenNext: 'Ďalší blok je zlatý', anchorGained: '+1 kotva', steadyGained: 'Pokoj je nabitý (S)', gust: 'Pozor, náraz piesočnej búrky',
    quakeWarning: (floor) => `Zemetrasenie na ${floor}. poschodí`, quake: 'Zemetrasenie',
  },
  names: {
    weather: {
      clear: { name: 'Jasno', text: 'Pokojný vzduch. Nauč sa kývanie.' },
      partly: { name: 'Polojasno', text: 'Slnko a obláčiky. Ľahký vánok.' },
      overcast: { name: 'Zamračené', text: 'Sivá obloha, mdlé svetlo. Vietor silnie.' },
      drizzle: { name: 'Mrholenie', text: 'Jemný dážď: strechy sa šmýkajú.' },
      rain: { name: 'Dážď', text: 'Mokré strechy: bloky sa šmýkajú smerom, ktorým letia.' },
      snow: { name: 'Sneženie', text: 'Ľad: šmýka sa ešte viac a vietor je silnejší.' },
      storm: { name: 'Búrka', text: 'Hromy a blesky, silný dážď a nárazy vetra.' },
      fog: { name: 'Hmla', text: 'Hustá hmla od rieky. Pouličné lampy ostávajú svietiť.' },
      heatHaze: { name: 'Horúčava', text: 'Horúci, jasný vzduch. Slabý vietor, sklo oslňuje.' },
      sandstorm: { name: 'Piesočná búrka', text: 'Vo vzduchu je piesok. Zle vidno a nárazy tlačia na vežu.' },
      typhoon: { name: 'Tajfún', text: 'Prudký dážď a divoké nárazy vetra. Drž sa.' },
    },
    difficulty: {
      easy: { label: 'Ľahká', desc: 'Pomalý žeriav, slabý vietor, veľká tolerancia na Perfektne a 5 životov.' },
      normal: { label: 'Normálna', desc: 'Tak, ako má hra byť. Po 10. poschodí sa môže zmeniť počasie.' },
      hard: { label: 'Ťažká', desc: 'Rýchly žeriav, silné nárazy, malá tolerancia na Perfektne. Skóre ×1,6.' },
    },
    block: {
      normal: { label: 'Obyčajný', hint: '' },
      heavy: { label: 'Ťažký', hint: 'Vietor ním skoro nepohne, ale posun naruší rovnováhu dvojnásobne.' },
      light: { label: 'Ľahký', hint: 'Vietor sa s ním pohráva. Mier proti vetru.' },
      bouncy: { label: 'Skákavý', hint: 'Pri dopade raz poskočí a zostane mu polovica rýchlosti.' },
      golden: { label: 'Zlatý', hint: 'Dvojnásobok bodov a na 5 s upokojí vežu.' },
    },
    building: {
      panel: { label: 'Panelák', hint: 'Obyčajný panelový dom. Žiadne triky, nauč sa kývanie.' },
      hotel: { label: 'Hotel s manzardou', hint: 'Na Perfektne je menej miesta. Mier opatrne.' },
      office: { label: 'Kancelárie z betónu a skla', hint: 'Ťažké poschodia: posun zaťaží vežu viac.' },
      glass: { label: 'Sklený mrakodrap', hint: 'Klzké strechy: rýchlosť pri pustení odnesie blok ďalej.' },
      deco: { label: 'Veža art deco', hint: 'Medzi mrakodrapmi silno fúka. Sleduj nárazy vetra.' },
      neon: { label: 'Neónová veža', hint: 'Stavia sa v noci: vidno najmä svetlá, tak podľa nich odhadni okraj.' },
    },
    city: { kosice: 'Košice', newtown: 'Newtown' },
    country: { kosice: 'Slovensko', newtown: 'Fikcia' },
    plot: {
      terasa: 'Terasa', 'hlavna-south': 'Biznis centrum', kulturpark: 'Kulturpark', juzna: 'Južná trieda', cathedral: 'Námestie pri Dóme',
      edge: 'Sídlisko na okraji', 'park-row': 'Parková ulica', 'outer-ring': 'Vonkajší okruh', 'inner-ring': 'Vnútorný okruh', plaza: 'Námestie',
    },
    location: {
      terasa: { label: 'Terasa', sub: 'Košice · panelák' }, juzna: { label: 'Južná trieda', sub: 'Košice · panelák' }, kulturpark: { label: 'Kulturpark', sub: 'Košice · hotel' },
      'hlavna-south': { label: 'Biznis centrum', sub: 'Košice · kancelárie' }, cathedral: { label: 'Námestie pri Dóme', sub: 'Košice · art deco' }, newtown: { label: 'Newtown', sub: 'Vymyslené · námestie' },
    },
    autoWeather: 'Auto', infinite: 'Bez konca',
  },
};

export const sk: Texts = { ABOUT, UI, S };

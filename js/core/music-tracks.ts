// Tempo, key and file list of the music tracks (pure data, so tests can read it).
// Tempo (bpm) and tonic (0 = C) per track, estimated from the audio; they set the tension layer.
export interface TrackInfo { bpm: number; root: number }
export const TRACKS: Record<string, TrackInfo> = {
  menu: { bpm: 73, root: 5 }, newtown: { bpm: 168, root: 5 },
  // Kosice, one track per plot (S0006 15). bpm = onset autocorrelation, root = chroma key profile; method in docs/research/music-and-sfx.md.
  terasa: { bpm: 60, root: 0 }, juzna: { bpm: 101, root: 5 }, kulturpark: { bpm: 130, root: 4 },
  'hlavna-south': { bpm: 115, root: 3 }, cathedral: { bpm: 87, root: 8 }, finale: { bpm: 110, root: 4 },
  // Holiday tracks (S0012 05, festive set of S0017 04): CC0 / Public Domain from Wikimedia Commons, lazy-loaded only when the Christmas theme or campaign is on.
  'xmas-jingle': { bpm: 159, root: 0 }, 'xmas-deck': { bpm: 108, root: 5 }, 'xmas-ring': { bpm: 132, root: 1 }, 'xmas-lights': { bpm: 100, root: 9 },
};
// The Kosice tracks are fetched by the director itself (assets/audio/music/<id>.mp3), not through the level manifest, so a plot only
// downloads its own track. `finale` plays on the won cathedral run (and for the story's end, see Music.finale).
// S0017 04: the festive set. Jingle Bells (the most upbeat) carries the finale, Deck the Halls the menu.
export const XMAS_TRACKS = ['xmas-jingle', 'xmas-deck', 'xmas-ring', 'xmas-lights'] as const;
export const XMAS_MENU_TRACK = 'xmas-deck';
export const XMAS_FINALE_TRACK = 'xmas-jingle';
const XMAS_PLOT_TRACK: Record<string, (typeof XMAS_TRACKS)[number]> = {
  terasa: 'xmas-ring', 'hlavna-south': 'xmas-lights', kulturpark: 'xmas-jingle', juzna: 'xmas-ring', cathedral: 'xmas-deck', finale: 'xmas-jingle',
};
export const xmasTrackFor = (plotId: string | null): string => XMAS_PLOT_TRACK[plotId ?? ''] ?? XMAS_MENU_TRACK;
export const OWN_TRACKS = ['terasa', 'juzna', 'kulturpark', 'hlavna-south', 'cathedral', 'finale', ...XMAS_TRACKS];
export const FALLBACK_TRACK = 'cathedral';

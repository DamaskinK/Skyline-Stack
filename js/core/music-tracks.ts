// Tempo, key and file list of the music tracks (pure data, so tests can read it).
// Tempo (bpm) and tonic (0 = C) per track, estimated from the audio; they set the tension layer.
export interface TrackInfo { bpm: number; root: number }
export const TRACKS: Record<string, TrackInfo> = {
  menu: { bpm: 73, root: 5 }, prague: { bpm: 115, root: 9 }, tokyo: { bpm: 160, root: 1 }, newtown: { bpm: 168, root: 5 },
  // Kosice, one track per plot (S0006 15). bpm = onset autocorrelation, root = chroma key profile; method in docs/research/music-and-sfx.md.
  terasa: { bpm: 60, root: 0 }, juzna: { bpm: 101, root: 5 }, kulturpark: { bpm: 130, root: 4 },
  'hlavna-south': { bpm: 115, root: 3 }, cathedral: { bpm: 87, root: 8 }, finale: { bpm: 110, root: 4 },
};
// The Kosice tracks are fetched by the director itself (assets/audio/music/<id>.mp3), not through the level manifest, so a plot only
// downloads its own track. `finale` plays on the won cathedral run (and for the story's end, see Music.finale).
export const OWN_TRACKS = ['terasa', 'juzna', 'kulturpark', 'hlavna-south', 'cathedral', 'finale'];
export const FALLBACK_TRACK = 'cathedral';

// Song content: data, not code (KIMI.md Commandment II).
//
// Song format (v2, shape-based):
// {
//   id, title, bpm,
//   steps: [ { beat, positions: [ { string, fret } ] } ]
// }
//
// A step is one fretting SHAPE: one dot per position, fret number printed
// inside the dot. No note names are shown to the player; the app never
// asks a beginner to know what a note is. "Hit them twice" is two
// consecutive steps with the same shape. `string` is 1 (high e) to 6
// (low E). `beat` is quarter notes from the start at full speed.

const step = (beat, ...positions) => ({ beat, positions });

// Jingle Bell Rock opening, key of D, the owner's fingering. The classic
// double-stops learned as shapes: F#/D twice, F#/C# twice, F#/D once,
// then the pinky reaches high e 17. Each shape is picked string by string.
const S1 = [{ string: 1, fret: 14 }, { string: 2, fret: 15 }];
const S2 = [{ string: 1, fret: 14 }, { string: 2, fret: 14 }];
const S3 = [{ string: 1, fret: 17 }];

export const jingleBellRock = {
  id: 'jingle-bell-rock',
  title: 'Jingle Bell Rock Riff (Key of D)',
  bpm: 152,
  steps: [
    step(0, ...S1), step(1, ...S1),
    step(2, ...S2), step(3, ...S2),
    step(4, ...S1),
    step(5, ...S3),
  ],
};

// A minor pentatonic, one octave up and back: single-dot shapes only.
export const amPentatonic = {
  id: 'am-pentatonic',
  title: 'A Minor Pentatonic Drill',
  bpm: 96,
  steps: [
    step(0, { string: 1, fret: 5 }),  step(1, { string: 1, fret: 8 }),
    step(2, { string: 1, fret: 10 }), step(3, { string: 1, fret: 12 }),
    step(4, { string: 1, fret: 15 }), step(5, { string: 1, fret: 17 }),
    step(6, { string: 1, fret: 15 }), step(7, { string: 1, fret: 12 }),
    step(8, { string: 1, fret: 10 }), step(9, { string: 1, fret: 8 }),
    step(10, { string: 1, fret: 5 }),
  ],
};

export const SONGS = [jingleBellRock, amPentatonic];

export function getSong(id) {
  return SONGS.find((s) => s.id === id) || SONGS[0];
}

// Validate a song entry. Throws with a plain message; run in tests so bad
// content never ships.
export function validateSong(song) {
  if (!song.id || !song.title || !Number.isFinite(song.bpm) || song.bpm <= 0) {
    throw new Error(`Song "${song.id || 'unknown'}": missing id/title/bpm`);
  }
  if (!Array.isArray(song.steps) || song.steps.length === 0) {
    throw new Error(`Song "${song.id}": no steps`);
  }
  let prevBeat = -1;
  for (const s of song.steps) {
    if (!(s.beat > prevBeat)) throw new Error(`${song.id}: beats must increase`);
    prevBeat = s.beat;
    if (!Array.isArray(s.positions) || s.positions.length === 0) {
      throw new Error(`${song.id}: step at beat ${s.beat} has no positions`);
    }
    const seen = new Set();
    for (const p of s.positions) {
      if (!(p.string >= 1 && p.string <= 6)) throw new Error(`${song.id}: bad string ${p.string}`);
      if (!(p.fret >= 0 && p.fret <= 17)) throw new Error(`${song.id}: bad fret ${p.fret}`);
      if (seen.has(p.string)) throw new Error(`${song.id}: two positions on string ${p.string}`);
      seen.add(p.string);
    }
  }
  return true;
}

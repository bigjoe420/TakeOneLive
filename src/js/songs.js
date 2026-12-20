// Song content: data, not code (KIMI.md Commandment II).
//
// Song format (v2, shape-based):
// {
//   id, title, bpm, level,
//   steps: [ { beat, positions: [ { string, fret } ] } ]
// }
//
// A step is one fretting SHAPE: one dot per position, fret number printed
// inside the dot. No note names are shown to the player. "Hit them twice"
// is two consecutive steps with the same shape. `string` is 1 (high e) to 6
// (low E). `beat` is quarter notes from the start at full speed.
//
// Levels define the progression ladder:
//   1 = single picked notes      2 = double-stops / power chords
//   3 = full chords              4 = chord progressions
// Content rule: melodies are canonical, every position is neck-geometry
// checked by the test suite, and the owner play-tests each song before
// its level counts as shipped.

const step = (beat, ...positions) => ({ beat, positions });

// ---------------------------------------------------------------------------
// Level 1: single picked notes. Open-position fingerings only.
// ---------------------------------------------------------------------------

// Hot Cross Buns, on the G string: B(4) A(2) G(open).
export const hotCrossBuns = {
  id: 'hot-cross-buns',
  title: 'Hot Cross Buns',
  bpm: 90,
  level: 1,
  steps: [
    step(0, { string: 3, fret: 4 }), step(1, { string: 3, fret: 2 }),
    step(2, { string: 3, fret: 0 }),
    step(3, { string: 3, fret: 4 }), step(4, { string: 3, fret: 2 }),
    step(5, { string: 3, fret: 0 }),
    step(6, { string: 3, fret: 0 }), step(7, { string: 3, fret: 0 }),
    step(8, { string: 3, fret: 0 }),
    step(9, { string: 3, fret: 2 }), step(10, { string: 3, fret: 2 }),
    step(11, { string: 3, fret: 2 }),
    step(12, { string: 3, fret: 4 }), step(13, { string: 3, fret: 2 }),
    step(14, { string: 3, fret: 0 }),
  ],
};

// Mary Had a Little Lamb, key of C open position. High e: E(0), G(3);
// B string: C(1), D(3).
const E4 = { string: 1, fret: 0 }, G4 = { string: 1, fret: 3 };
const C4 = { string: 2, fret: 1 }, D4 = { string: 2, fret: 3 };
export const maryHadALittleLamb = {
  id: 'mary-had-a-little-lamb',
  title: 'Mary Had a Little Lamb',
  bpm: 100,
  level: 1,
  steps: [
    step(0, E4), step(1, D4), step(2, C4), step(3, D4),
    step(4, E4), step(5, E4), step(6, E4),
    step(8, D4), step(9, D4), step(10, D4),
    step(12, E4), step(13, G4), step(14, G4),
  ],
};

// Ode to Joy (Beethoven, Symphony No. 9), open position.
const F4 = { string: 1, fret: 1 };
export const odeToJoy = {
  id: 'ode-to-joy',
  title: 'Ode to Joy',
  bpm: 100,
  level: 1,
  steps: [
    step(0, E4), step(1, E4), step(2, F4), step(3, G4),
    step(4, G4), step(5, F4), step(6, E4), step(7, D4),
    step(8, C4), step(9, C4), step(10, D4), step(11, E4),
    step(12, E4), step(13, D4), step(14, D4),
  ],
};

// A minor pentatonic, one octave up and back: the technique drill.
export const amPentatonic = {
  id: 'am-pentatonic',
  title: 'A Minor Pentatonic Drill',
  bpm: 96,
  level: 1,
  steps: [
    step(0, { string: 1, fret: 5 }),  step(1, { string: 1, fret: 8 }),
    step(2, { string: 1, fret: 10 }), step(3, { string: 1, fret: 12 }),
    step(4, { string: 1, fret: 15 }), step(5, { string: 1, fret: 17 }),
    step(6, { string: 1, fret: 15 }), step(7, { string: 1, fret: 12 }),
    step(8, { string: 1, fret: 10 }), step(9, { string: 1, fret: 8 }),
    step(10, { string: 1, fret: 5 }),
  ],
};

// ---------------------------------------------------------------------------
// Level 2: double-stops and power chords.
// ---------------------------------------------------------------------------

// Jingle Bell Rock opening, key of D, the owner's fingering: the F#/D
// double-stop twice, F#/C# twice, F#/D once, pinky reaches high e 17.
const S1 = [{ string: 1, fret: 14 }, { string: 2, fret: 15 }];
const S2 = [{ string: 1, fret: 14 }, { string: 2, fret: 14 }];
const S3 = [{ string: 1, fret: 17 }];
export const jingleBellRock = {
  id: 'jingle-bell-rock',
  title: 'Jingle Bell Rock Riff (Key of D)',
  bpm: 152,
  level: 2,
  steps: [
    step(0, ...S1), step(1, ...S1),
    step(2, ...S2), step(3, ...S2),
    step(4, ...S1),
    step(5, ...S3),
  ],
};

// Smoke on the Water (Deep Purple): the iconic power-chord riff.
// Two-note shapes, root on the low E string, fifth on the A string.
const G5 = [{ string: 6, fret: 3 }, { string: 5, fret: 5 }];
const Bb5 = [{ string: 6, fret: 6 }, { string: 5, fret: 8 }];
const C5 = [{ string: 6, fret: 8 }, { string: 5, fret: 10 }];
export const smokeOnTheWater = {
  id: 'smoke-on-the-water',
  title: 'Smoke on the Water (Power Chords)',
  bpm: 112,
  level: 2,
  steps: [
    step(0, ...G5), step(1, ...Bb5), step(2, ...C5),
    step(3, ...C5), step(3.5, ...Bb5), step(4, ...G5),
    step(6, ...G5), step(7, ...Bb5), step(8, ...C5),
    step(9, ...Bb5), step(10, ...G5),
  ],
};

// Library order IS the progression: level ascending, then bpm ascending.
export const SONGS = [
  hotCrossBuns, maryHadALittleLamb, odeToJoy, amPentatonic,
  jingleBellRock, smokeOnTheWater,
].sort((a, b) => a.level - b.level || a.bpm - b.bpm);

export function getSong(id) {
  return SONGS.find((s) => s.id === id) || SONGS[0];
}

// Highest fret a song touches; the fretboard fits itself to this once
// at load (owner ruling: one static board per song, no mid-song zoom).
export function songMaxFret(song) {
  return Math.max(...song.steps.flatMap((s) => s.positions.map((p) => p.fret)));
}

// Validate a song entry. Throws with a plain message; run in tests so bad
// content never ships.
export function validateSong(song) {
  if (!song.id || !song.title || !Number.isFinite(song.bpm) || song.bpm <= 0) {
    throw new Error(`Song "${song.id || 'unknown'}": missing id/title/bpm`);
  }
  if (!Number.isFinite(song.level) || song.level < 1) {
    throw new Error(`Song "${song.id}": missing or bad level`);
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

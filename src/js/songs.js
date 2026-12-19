// Song content: data, not code (KIMI.md Commandment II).
//
// Song format (v1):
// {
//   id, title, bpm,
//   notes: [ { beat, string (1=high e .. 6=low E), fret, note } ]
// }
// `beat` is in quarter-note beats from the start. `note` is informational
// (display and validation). Tempos in the UI scale the beat clock; the
// written bpm is the 100% target.

const jb = (beat, string, fret, note) => ({ beat, string, fret, note });

// Jingle Bell Rock, key of D. Verse melody, single-note arrangement kept
// on the top three strings so a beginner never leaves open position.
// Phrase A: "Jingle bell, jingle bell, jingle bell rock"
export const jingleBellRock = {
  id: 'jingle-bell-rock',
  title: 'Jingle Bell Rock (Key of D)',
  bpm: 152,
  notes: [
    jb(0,  1, 10, 'D5'), jb(1,  1, 10, 'D5'), jb(2, 2, 12, 'B4'), jb(3, 1, 10, 'D5'),
    jb(4,  1, 12, 'E5'), jb(5,  1, 10, 'D5'), jb(6, 2, 12, 'B4'), jb(7, 2, 10, 'A4'),
    jb(8,  3, 12, 'G4'), jb(9, 2, 10, 'A4'), jb(10, 2, 12, 'B4'), jb(11, 3, 12, 'G4'),
    jb(12, 2, 10, 'A4'),
    // Phrase B: "Jingle bells swing and jingle bells ring"
    jb(14, 1, 10, 'D5'), jb(15, 1, 10, 'D5'), jb(16, 2, 12, 'B4'), jb(17, 1, 10, 'D5'),
    jb(18, 1, 12, 'E5'), jb(19, 1, 10, 'D5'), jb(20, 2, 12, 'B4'), jb(21, 2, 10, 'A4'),
    jb(22, 3, 12, 'G4'), jb(23, 3, 14, 'A4'), jb(24, 3, 12, 'G4'), jb(25, 2, 10, 'A4'),
  ],
};

// A minor pentatonic drill: one octave up and back, strict quarter notes.
export const amPentatonic = {
  id: 'am-pentatonic',
  title: 'A Minor Pentatonic Drill',
  bpm: 96,
  notes: [
    jb(0, 1, 5,  'A4'), jb(1, 1, 8,  'C5'), jb(2, 1, 10, 'D5'), jb(3, 1, 12, 'E5'),
    jb(4, 1, 15, 'G5'), jb(5, 1, 17, 'A5'),
    jb(6, 1, 15, 'G5'), jb(7, 1, 12, 'E5'), jb(8, 1, 10, 'D5'), jb(9, 1, 8,  'C5'),
    jb(10, 1, 5, 'A4'),
  ],
};

export const SONGS = [jingleBellRock, amPentatonic];

export function getSong(id) {
  return SONGS.find((s) => s.id === id) || SONGS[0];
}

// Validate a song entry: every note must match real string/fret geometry.
// Throws with a plain message; run in tests so bad content never ships.
export function validateSong(song) {
  if (!song.id || !song.title || !Number.isFinite(song.bpm) || song.bpm <= 0) {
    throw new Error(`Song "${song.id || 'unknown'}": missing id/title/bpm`);
  }
  if (!Array.isArray(song.notes) || song.notes.length === 0) {
    throw new Error(`Song "${song.id}": no notes`);
  }
  let prevBeat = -1;
  for (const n of song.notes) {
    if (!(n.string >= 1 && n.string <= 6)) throw new Error(`${song.id}: bad string ${n.string}`);
    if (!(n.fret >= 0 && n.fret <= 17)) throw new Error(`${song.id}: bad fret ${n.fret}`);
    if (!(n.beat > prevBeat)) throw new Error(`${song.id}: beats must increase`);
    prevBeat = n.beat;
  }
  return true;
}

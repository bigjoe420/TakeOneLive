// Note math: frequency <-> note name, string/fret geometry, cents.
// Pure functions, no DOM, no Web Audio. Shared by the app and the tests.

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

// Standard tuning, string 1 = high e. Frequencies of the OPEN strings.
export const STRING_OPEN_HZ = [329.63, 246.94, 196.00, 146.83, 110.00, 82.41]; // E4 B3 G3 D3 A2 E2

// Fret spacing on the neck. Fret n is at fraction 1 - 2^(-n/12) of the
// scale length, so the nut is 0 and fret 12 is exactly the midpoint.
export function fretFraction(fret) {
  return 1 - Math.pow(2, -fret / 12);
}

// Convert a frequency in Hz to { midi, name, cents }.
// midi 69 = A4 = 440 Hz. Returns null for non-positive input.
export function freqToNote(freq) {
  if (!Number.isFinite(freq) || freq <= 0) return null;
  const midiFloat = 69 + 12 * Math.log2(freq / 440);
  let midi = Math.round(midiFloat);
  let cents = Math.round((midiFloat - midi) * 100);
  if (cents > 50) { midi += 1; cents -= 100; }
  if (cents < -50) { midi -= 1; cents += 100; }
  const name = NOTE_NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
  return { midi, name, cents, freq };
}

// Convert a MIDI number to its exact frequency.
export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Standard pitch for (string 1-6, fret 0-24).
export function stringFretToFreq(string, fret) {
  return STRING_OPEN_HZ[string - 1] * Math.pow(2, fret / 12);
}

// All (string, fret) positions on a standard-tuned neck that produce `midi`,
// limited to frets 0..12. Used to prefer the easiest fingering.
export function positionsForMidi(midi, maxFret = 17) {
  const out = [];
  for (let s = 1; s <= 6; s++) {
    const openMidi = freqToNote(STRING_OPEN_HZ[s - 1]).midi;
    const fret = midi - openMidi;
    if (fret >= 0 && fret <= maxFret) out.push({ string: s, fret });
  }
  return out;
}

// Finger cue: 0 = open, otherwise a sensible finger for the fret.
export function fingerForFret(fret) {
  if (fret === 0) return 0;
  if (fret <= 3) return fret;
  // Basic position-playing heuristic: frets 4+ move up the neck.
  return fret <= 7 ? 1 : fret <= 10 ? 2 : 3;
}

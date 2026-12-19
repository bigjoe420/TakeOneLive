// Known-answer tests for the DSP and note math (lesson L13 discipline).
// Run with: node tests/core.test.mjs
// No browser, no Web Audio: synthetic signals generated from exact math.

import { detectPitch } from '../src/js/pitch.js';
import { freqToNote, midiToFreq, stringFretToFreq, positionsForMidi } from '../src/js/notes.js';
import { SONGS, validateSong } from '../src/js/songs.js';

let passed = 0, failed = 0;
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log(`ok   ${name}`); }
  else { failed++; console.error(`FAIL ${name} ${detail}`); }
}

const SR = 48000;
const FRAME = 2048;

function synthSine(freq, n = FRAME) {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = 0.6 * Math.sin((2 * Math.PI * freq * i) / SR);
  return out;
}

// Guitar-ish signal: fundamental + a couple of harmonics, like a pluck.
function synthPluck(freq, n = FRAME) {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    out[i] = 0.7 * Math.sin(2 * Math.PI * freq * t)
           + 0.25 * Math.sin(2 * Math.PI * freq * 2 * t)
           + 0.1 * Math.sin(2 * Math.PI * freq * 3 * t);
  }
  return out;
}

// --- pitch detection, known frequencies ---
for (const [name, freq] of [['E2', 82.41], ['A2', 110.0], ['E4', 329.63], ['A4', 440.0], ['D5', 587.33]]) {
  const det = detectPitch(synthSine(freq), SR);
  const err = det ? Math.abs(det.freq - freq) : Infinity;
  check(`detect ${name} (${freq} Hz)`, err < 3, det ? `got ${det.freq.toFixed(2)} Hz` : 'no detection');
}

// harmonics must not confuse the detector: it should lock the fundamental
const detPluck = detectPitch(synthPluck(196.0), SR);
check('detect pluck fundamental (G3, 196 Hz)', detPluck && Math.abs(detPluck.freq - 196.0) < 3,
  detPluck ? `got ${detPluck.freq.toFixed(2)} Hz` : 'no detection');

// silence and pure noise return null
check('silence -> null', detectPitch(new Float32Array(FRAME), SR) === null);
const noise = new Float32Array(FRAME);
for (let i = 0; i < FRAME; i++) noise[i] = (Math.random() - 0.5) * 0.1;
check('noise -> null', detectPitch(noise, SR) === null);

// --- note math ---
check('440 Hz == A4', freqToNote(440).name === 'A4');
check('A4 cents == 0', freqToNote(440).cents === 0);
const sharp = freqToNote(440 * Math.pow(2, 25 / 1200));
check('+25c within tolerance naming', sharp.name === 'A4' && Math.abs(sharp.cents) === 25);
check('midiToFreq(69) == 440', Math.abs(midiToFreq(69) - 440) < 1e-9);
check('high-e string fret 5 == A4', Math.abs(stringFretToFreq(1, 5) - 440) < 0.5);
check('positionsForMidi(A4) includes (1,5)', positionsForMidi(69).some((p) => p.string === 1 && p.fret === 5));

// --- song content: every song validates, and every written (string,fret)
// matches the written note name within half a semitone ---
for (const song of SONGS) {
  check(`song "${song.id}" validates`, validateSong(song));
  let consistent = true, bad = '';
  for (const n of song.notes) {
    const expected = freqToNote(stringFretToFreq(n.string, n.fret)).name;
    if (expected !== n.note) { consistent = false; bad = `beat ${n.beat}: wrote ${n.note}, neck says ${expected}`; }
  }
  check(`song "${song.id}" notes match the neck`, consistent, bad);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

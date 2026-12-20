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

// --- song content: every song validates, shapes carry playable
// frequencies, and the seed riff is the owner's double-stop fingering ---
for (const song of SONGS) {
  check(`song "${song.id}" validates`, validateSong(song));
  let playable = true, bad = '';
  for (const s of song.steps) {
    for (const p of s.positions) {
      const f = stringFretToFreq(p.string, p.fret);
      if (!(f > 30 && f < 1400)) { playable = false; bad = `beat ${s.beat}: ${f} Hz out of range`; }
    }
  }
  check(`song "${song.id}" positions are playable`, playable, bad);
}
const jbr = SONGS.find((s) => s.id === 'jingle-bell-rock');
check('JBR step 1 is the e14+B15 double-stop',
  jbr.steps[0].positions.length === 2 &&
  jbr.steps[0].positions.some((p) => p.string === 1 && p.fret === 14) &&
  jbr.steps[0].positions.some((p) => p.string === 2 && p.fret === 15));
check('JBR ends on the pinky e17',
  jbr.steps.at(-1).positions.length === 1 &&
  jbr.steps.at(-1).positions[0].fret === 17);

// --- library: ladder ordering, starter set, level 2 power chords ---
check('library has 6 songs', SONGS.length === 6);
check('library ordered by level then bpm',
  SONGS.every((s, i) => i === 0 || s.level > SONGS[i - 1].level ||
    (s.level === SONGS[i - 1].level && s.bpm >= SONGS[i - 1].bpm)));
check('starter songs are single notes',
  SONGS.filter((s) => s.level === 1).every((s) =>
    s.steps.every((st) => st.positions.length === 1)));
const smoke = SONGS.find((s) => s.id === 'smoke-on-the-water');
check('Smoke opener is the G5 power chord',
  smoke.steps[0].positions.length === 2 &&
  smoke.steps[0].positions.some((p) => p.string === 6 && p.fret === 3) &&
  smoke.steps[0].positions.some((p) => p.string === 5 && p.fret === 5));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

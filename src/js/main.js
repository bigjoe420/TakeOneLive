// Composition root: wires the DOM, audio input, fretboard, game engine,
// and simulator together. All user-facing strings live here or in HTML.

import { AudioInput } from './audio-input.js';
import { Fretboard } from './fretboard.js';
import { Game } from './game.js';
import { SONGS, getSong, validateSong, songMaxFret } from './songs.js';
import { Simulator } from './simulate.js';
import { freqToNote, stringFretToFreq } from './notes.js';
import { burstAtPoints, stageFlash, setStreakHeat, comboBanner, completeBanner } from './fx.js';
import { SoundEngine } from './sound.js';

// Bump on every change. Shown in the footer so "still the same" is
// instantly diagnosable: if the stamp is old, the browser served
// cached modules and needs a hard reload.
export const BUILD = '2026-12-20-009';

const $ = (id) => document.getElementById(id);

const els = {
  song: $('song-select'), device: $('device-select'), gate: $('gate-slider'),
  gateVal: $('gate-value'), mode: $('mode-select'), tempo: $('tempo-slider'),
  tempoVal: $('tempo-value'), start: $('start-btn'), stop: $('stop-btn'),
  simulate: $('simulate-check'), status: $('status-line'), tone: $('tone-select'),
  score: $('score-value'), streak: $('streak-value'), acc: $('accuracy-value'),
  progress: $('progress-value'), best: $('best-value'),
  liveFreq: $('live-freq'), liveNote: $('live-note'),
};

const audio = new AudioInput();
const fretboard = new Fretboard($('fretboard'), $('tab-strip'));
const game = new Game({
  onTarget: (step, index) => {
    fretboard.showTarget(step.positions);
    fretboard.renderTab(game.song, index);
  },
  onShapeUpdate: (shape) => {
    for (const p of shape) {
      if (p.hit) {
        fretboard.markStringHit(p.string);
        burstAtPoints(fretboard.dotCenters(p.string), 6, 50); // small per-string pop
        sound.percussion(0.35); // per-string tick
      }
    }
  },
  onAdvance: () => {
    const centers = fretboard.dotCenters(); // capture before the dots detonate
    fretboard.explodeDots();
    if (!els.simulate.checked) {
      // Reward: sound the notes the player just fretted (sim already plucks via its own onPluck).
      const shape = game._shape; // still the completed shape here, _advance has not run yet
      if (shape) {
        shape.forEach((p, i) => sound.pluck(p.freq, i * 15, 0.45, 0.22)); // fast decay: echo gone before mic un-mutes
        audio.muteUntil = performance.now() + 500; // speaker echo cannot answer the next shape
      }
    }
    sound.percussion(1.0); // the smash
    burstAtPoints(centers, 18, 150); // the big explosion
    stageFlash();
    setStreakHeat(game.streak);
    comboBanner(game.streak);
    setStatus('Good. Next shape.', 'ok');
  },
  onScore: (s) => renderScore(s),
  onState: (state) => onGameState(state),
  onUnlock: (songId, tier) => {
    setStatus(`Unlocked: ${getSong(songId).title} at ${tier}% speed.`, 'ok');
    renderBest();
  },
});
game.onWrong = () => { fretboard.flashWrong(); };
const sound = new SoundEngine();
const simulator = new Simulator(game, (freq) => sound.pluck(freq));

// Diagnostic hook (read-only): lets us verify from the outside which build
// is live, whether plucks fired, and whether the audio context is running.
window.__takeoneDiag = () => ({
  build: BUILD,
  audioState: sound.state,
  plucks: window.__pluckCount || 0,
  samplePlucks: window.__samplePlucks || 0,
  samplesLoaded: sound._samples.size,
  lastPluckPeak: window.__lastPluckPeak || null,
  pluckError: window.__pluckError || null,
  sim: els.simulate.checked,
  song: els.song.value,
});

function setStatus(msg, kind = '') {
  els.status.textContent = msg;
  els.status.className = 'status ' + kind;
}

function renderScore(s) {
  els.score.textContent = s.score;
  els.streak.textContent = `${s.streak} (best ${s.bestStreak})`;
  els.acc.textContent = `${s.accuracy}%`;
  els.progress.textContent = s.progress;
}

function renderBest() {
  const best = game.getBest(els.song.value);
  els.best.textContent = best ? `${best.score} pts @ ${best.tempo}%` : 'none yet';
}

function onGameState(state) {
  const running = state === 'wait' || state === 'tempo';
  els.start.disabled = running;
  els.stop.disabled = !running;
  if (state === 'done') {
    const b = game.scoreboard();
    const stars = game.lastResult ? '★'.repeat(game.lastResult.stars) || 'no stars' : '';
    setStatus(`Song complete. ${b.hits} hits, ${b.misses} misses, best streak ${b.bestStreak}. ${stars}. Press Start to run it again.`, 'ok');
    completeBanner(game.lastResult?.stars || 0);
    setStreakHeat(0);
    renderBest();
  }
}

async function populateDevices() {
  try {
    const devices = await AudioInput.listDevices();
    els.device.innerHTML = '';
    for (const d of devices) {
      const opt = document.createElement('option');
      opt.value = d.id; opt.textContent = d.label;
      els.device.appendChild(opt);
    }
    if (devices.length === 0) {
      els.device.innerHTML = '<option value="">No microphone found</option>';
    }
  } catch {
    els.device.innerHTML = '<option value="">Device list blocked (permission not granted yet)</option>';
  }
}

function loadSelectedSong() {
  const song = getSong(els.song.value);
  game.loadSong(song);
  fretboard.setRange(songMaxFret(song)); // one static board, fitted to the song
  renderBest();
}

function populateSongs() {
  els.song.innerHTML = '';
  for (const s of SONGS) {
    const opt = document.createElement('option');
    opt.value = s.id; opt.textContent = s.title;
    els.song.appendChild(opt);
  }
  loadSelectedSong();
}

async function startGame() {
  const song = getSong(els.song.value);
  validateSong(song);
  game.loadSong(song);
  game.tempo = Number(els.tempo.value);

  if (els.simulate.checked) {
    sound.ensure(); // created inside the Start click, so autoplay policy is satisfied
    const audioState = sound.state; // 'running' means sound will play; anything else = browser blocked it
    setStatus(`Simulate mode: no mic needed. Audio context: ${audioState}. If the tab is in the background, browsers suspend audio and throttle timers, which looks exactly like broken detection.`, audioState === 'running' ? 'ok' : 'error');
  } else {
    setStatus('Requesting microphone...');
    try {
      sound.ensure(); // gesture context for hit percussion
      await audio.start(els.device.value || null);
      setStatus('Listening. Fret the dots and pick each string until every dot is green.', 'ok');
    } catch (err) {
      const msg = err && err.name === 'NotAllowedError'
        ? 'Microphone blocked. Click the lock icon in the address bar, allow the mic, then press Start again.'
        : `Could not start the microphone: ${err.message || err}. Check that no other app is using it.`;
      setStatus(msg, 'error');
      return;
    }
  }

  game.start(els.mode.value);
  if (els.simulate.checked) simulator.start();
  // Warm the recorded-note samples for this song so the first plucks are
  // real recordings, not the synth fallback.
  sound.preload(song.steps.flatMap((s) => s.positions.map((p) => stringFretToFreq(p.string, p.fret))));
}

function stopGame() {
  simulator.stop();
  game.stop();
  audio.stop();
  fretboard.clearTarget();
  setStreakHeat(0);
  setStatus('Stopped.');
}

function wireEvents() {
  els.start.addEventListener('click', startGame);
  els.stop.addEventListener('click', stopGame);
  document.getElementById('test-sound-btn').addEventListener('click', () => {
    sound.ensure(); // trusted click: unlocks/resumes the audio context
    sound.preload([329.63, 392.0, 493.88]); // warm these samples too
    // Three bright rising notes (E4 G4 B4). Any speaker can reproduce
    // these. If you cannot hear them, the problem is the browser or the
    // device, not the pluck tone.
    sound.pluck(329.63, 0, 0.9, 0.8);
    sound.pluck(392.0, 220, 0.9, 0.8);
    sound.pluck(493.88, 440, 0.9, 0.8);
    const st = sound.state;
    setStatus(`Sound check: three rising notes should have played. Audio context: ${st}.`, st === 'running' ? 'ok' : 'error');
  });
  els.song.addEventListener('change', () => {
    stopGame();
    loadSelectedSong();
    setStatus('Song loaded. Press Start.');
  });
  els.tempo.addEventListener('input', () => {
    els.tempoVal.textContent = `${els.tempo.value}%`;
  });
  els.gate.addEventListener('input', () => {
    els.gateVal.textContent = els.gate.value;
    audio.setNoiseGate(Number(els.gate.value));
  });
  els.device.addEventListener('click', populateDevices); // refresh list on open
  els.tone.addEventListener('change', () => {
    sound.setInstrument(els.tone.value);
    setStatus(`Tone: ${els.tone.options[els.tone.selectedIndex].text}. Applies to the next notes.`);
  });
  window.addEventListener('beforeunload', () => audio.stop());
}

// Live pitch readout (so the player can tune before a run) and the feed
// into the game engine. In Simulate mode the simulator feeds instead.
audio.onPitch = (detection) => {
  if (!detection) { els.liveFreq.textContent = '--'; els.liveNote.textContent = '--'; return; }
  const note = freqToNote(detection.freq);
  els.liveFreq.textContent = `${Math.round(detection.freq)} Hz`;
  els.liveNote.textContent = `${note.name} (${note.cents > 0 ? '+' : ''}${note.cents}c)`;
  if (!els.simulate.checked) game.handlePitch(detection);
};

// Tempo Mode beat watchdog: registers a miss when the beat window closes.
setInterval(() => game.tick(), 50);

populateSongs();
populateDevices();
wireEvents();
$('build-stamp').textContent = BUILD;
setStatus('Pick a song, press Start, play what lights up.');

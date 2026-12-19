// Game engine: Wait Mode and Tempo Mode, scoring, streaks, unlock tiers,
// local best scores. The engine is UI-agnostic: it drives callbacks and the
// fretboard/scoreboard react.

import { stringFretToFreq } from './notes.js';

export const CENT_TOLERANCE = 30;      // ± cents accepted as "in tune"
export const HOLD_MS = 100;            // stability hold against pick scrapes
export const TEMPO_STEPS = [40, 60, 80, 100];
export const UNLOCK_TIERS = [60, 80, 100];

const BEST_KEY = 'takeone.best.v1';
const UNLOCK_KEY = 'takeone.unlocks.v1';

export class Game {
  constructor({ onTarget, onAdvance, onScore, onState, onUnlock }) {
    this.onTarget = onTarget;     // (note, index) => void
    this.onAdvance = onAdvance;   // (note, hitInfo, index) => void
    this.onScore = onScore;       // (scoreboard) => void
    this.onState = onState;       // ('idle'|'wait'|'tempo'|'done') => void
    this.onUnlock = onUnlock;     // (songId, tier) => void
    this.mode = 'wait';
    this.tempo = 60;
    this.reset(null);
  }

  loadSong(song) {
    this.reset(song);
  }

  reset(song = this.song) {
    this.song = song;
    this.index = 0;
    this.score = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.hits = 0;
    this.misses = 0;
    this.timingErrors = [];
    this._holdSince = 0;
    this._holdingTarget = false;
    this._wrongFlashAt = 0;
    this._state = 'idle';
    this._songStart = 0;
    this._tempoWindow = null;
  }

  start(mode) {
    if (!this.song) return;
    this.mode = mode;
    this.index = 0;
    this._state = mode;
    this._songStart = performance.now();
    this.onState?.(this._state);
    this._emitTarget();
  }

  stop() {
    this._state = 'idle';
    this.onState?.('idle');
  }

  get state() { return this._state; }

  _emitTarget() {
    const note = this.song.notes[this.index];
    if (!note) { this._finish(); return; }
    this.fretboardTab = { note, index: this.index };
    this.onTarget?.(note, this.index);
    if (this.mode === 'tempo') {
      const beatMs = (60000 / this.song.bpm) * (100 / this.tempo);
      this._tempoWindow = {
        center: this._songStart + note.beat * beatMs,
        windowMs: beatMs * 0.5,
      };
    }
  }

  _finish() {
    this._state = 'done';
    const accuracy = this.hits + this.misses > 0
      ? Math.round((this.hits / (this.hits + this.misses)) * 100) : 0;
    const avgTiming = this.timingErrors.length
      ? Math.round(this.timingErrors.reduce((a, b) => a + b, 0) / this.timingErrors.length) : 0;
    const stars = accuracy >= 95 ? 3 : accuracy >= 80 ? 2 : accuracy >= 60 ? 1 : 0;
    const result = {
      songId: this.song.id,
      score: this.score,
      bestStreak: this.bestStreak,
      accuracy,
      stars,
      avgTimingMs: avgTiming,
      tempo: this.tempo,
    };
    this._saveBest(result);
    // Rhythm-game convention: finishing the song unlocks the next speed
    // tier; accuracy earns the star rating (see docs/ARCHITECTURE.md).
    this._saveUnlock(this.song.id, this.tempo);
    this.lastResult = result;
    this.onState?.('done');
    return result;
  }

  _saveBest(result) {
    try {
      const all = JSON.parse(localStorage.getItem(BEST_KEY) || '{}');
      const prev = all[result.songId];
      if (!prev || result.score > prev.score) {
        all[result.songId] = result;
        localStorage.setItem(BEST_KEY, JSON.stringify(all));
      }
    } catch { /* storage unavailable: scores just won't persist */ }
  }

  _saveUnlock(songId, tier) {
    try {
      const all = JSON.parse(localStorage.getItem(UNLOCK_KEY) || '{}');
      all[songId] = Math.max(all[songId] || 0, tier);
      localStorage.setItem(UNLOCK_KEY, JSON.stringify(all));
      this.onUnlock?.(songId, tier);
    } catch { /* non-fatal */ }
  }

  getBest(songId) {
    try {
      return JSON.parse(localStorage.getItem(BEST_KEY) || '{}')[songId] || null;
    } catch { return null; }
  }

  getUnlock(songId) {
    try {
      return JSON.parse(localStorage.getItem(UNLOCK_KEY) || '{}')[songId] || 0;
    } catch { return 0; }
  }

  _addScore(base, timingMs = null) {
    const streakMult = 1 + Math.min(this.streak, 20) * 0.1;      // up to 3x at 20 streak
    const tempoMult = this.tempo / 100;                          // full speed pays full points
    let timingMult = 1;
    if (timingMs !== null) {
      const abs = Math.abs(timingMs);
      timingMult = abs <= 40 ? 1.5 : abs <= 100 ? 1.2 : 1.0;
      this.timingErrors.push(timingMs);
    }
    this.score += Math.round(base * streakMult * tempoMult * timingMult);
  }

  // Called by the audio pipeline (or the simulator) with each detection.
  handlePitch(detection, now = performance.now()) {
    if (this._state === 'idle' || this._state === 'done' || !this.song) return;
    const target = this.song.notes[this.index];
    if (!target) return;
    const targetFreq = stringFretToFreq(target.string, target.fret);
    const centsOff = 1200 * Math.log2(detection.freq / targetFreq);
    const inTune = Math.abs(centsOff) <= CENT_TOLERANCE;

    if (!inTune) {
      this._holdingTarget = false;
      this._holdSince = 0;
      // brief wrong-note feedback, throttled so it does not strobe
      if (now - this._wrongFlashAt > 400) {
        this._wrongFlashAt = now;
        this.onWrong?.();
      }
      return;
    }

    if (!this._holdingTarget) {
      this._holdingTarget = true;
      this._holdSince = now;
      return;
    }
    if (now - this._holdSince < HOLD_MS) return;

    // Confirmed hit.
    this.hits += 1;
    this.streak += 1;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    const timingMs = this.mode === 'tempo' && this._tempoWindow
      ? now - this._tempoWindow.center : null;
    this._addScore(100, timingMs);
    this.onAdvance?.(target, { centsOff, timingMs }, this.index);
    this.onScore?.(this.scoreboard());
    this._advance();
  }

  // Tempo Mode beat check: if the beat window passed with no hit, it's a miss.
  tick(now = performance.now()) {
    if (this._state !== 'tempo' || !this._tempoWindow) return;
    if (now > this._tempoWindow.center + this._tempoWindow.windowMs) {
      this._miss();
    }
  }

  _miss() {
    this.misses += 1;
    this.streak = 0;
    this.onScore?.(this.scoreboard());
    this._advance();
  }

  _advance() {
    this.index += 1;
    this._holdingTarget = false;
    this._holdSince = 0;
    this._tempoWindow = null;
    if (this.index >= this.song.notes.length) {
      this._finish();
    } else {
      this._emitTarget();
    }
  }

  scoreboard() {
    const total = this.hits + this.misses;
    return {
      score: this.score,
      streak: this.streak,
      bestStreak: this.bestStreak,
      hits: this.hits,
      misses: this.misses,
      accuracy: total ? Math.round((this.hits / total) * 100) : 100,
      progress: this.song ? `${Math.min(this.index + 1, this.song.notes.length)}/${this.song.notes.length}` : '0/0',
    };
  }
}

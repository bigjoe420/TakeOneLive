// Game engine: Wait Mode and Tempo Mode, scoring, streaks, unlock tiers,
// local best scores. The engine is UI-agnostic: it drives callbacks and
// the fretboard/scoreboard react.
//
// Targets are SHAPES (one or more string/fret positions). Each position
// turns green individually when the detector hears it; a shape completes
// when every position has been heard. This keeps absolute beginners in
// "fret what you see" territory: no note names, no theory.

import { stringFretToFreq } from './notes.js';

export const CENT_TOLERANCE = 30;      // ± cents accepted as "in tune"
export const HOLD_MS = 100;            // stability hold against pick scrapes
export const TEMPO_STEPS = [40, 60, 80, 100];
export const HIT_CELEBRATION_MS = 400; // linger on the smashed shape before advancing

const BEST_KEY = 'takeone.best.v1';
const UNLOCK_KEY = 'takeone.unlocks.v1';

export class Game {
  constructor({ onTarget, onShapeUpdate, onAdvance, onScore, onState, onUnlock, celebrationMs = HIT_CELEBRATION_MS }) {
    this.onTarget = onTarget;         // (step, index) => void
    this.onShapeUpdate = onShapeUpdate; // (shape) => void, per-position hits
    this._celebrationMs = celebrationMs;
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
    this.hits = 0;               // completed shapes
    this.misses = 0;             // missed shapes (Tempo Mode)
    this.timingErrors = [];
    this._state = 'idle';
    this._songStart = 0;
    this._tempoWindow = null;
    this._wrongFlashAt = 0;
    this._advancing = false;
    this.lastResult = null;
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

  // The live shape: positions enriched with target freq + per-position
  // hit state. The fretboard reads this; tests assert on it.
  _emitTarget() {
    const step = this.song?.steps[this.index];
    if (!step) { this._finish(); return; }
    const shape = step.positions.map((p) => ({
      ...p,
      freq: stringFretToFreq(p.string, p.fret),
      hit: false,
      holdSince: 0,
      holding: false,
    }));
    this._shape = shape;
    this.onTarget?.(step, this.index);
    if (this.mode === 'tempo') {
      const beatMs = (60000 / this.song.bpm) * (100 / this.tempo);
      this._tempoWindow = {
        center: this._songStart + step.beat * beatMs,
        // Three-quarters of a beat each side: a multi-string shape played
        // on the beat needs time for every string's 100 ms hold to clear.
        windowMs: beatMs * 0.75,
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
  // Each unfretted position of the current shape is checked; a position
  // turns hit when its pitch holds for HOLD_MS. Shape complete when all
  // positions are hit.
  handlePitch(detection, now = performance.now()) {
    if (this._state === 'idle' || this._state === 'done' || !this._shape) return;
    if (this._advancing) return; // celebrating the previous hit; input ignored

    let anyInTune = false;
    let anyWrong = false;
    for (const pos of this._shape) {
      if (pos.hit) continue;
      const centsOff = 1200 * Math.log2(detection.freq / pos.freq);
      if (Math.abs(centsOff) <= CENT_TOLERANCE) {
        anyInTune = true;
        if (!pos.holding) {
          pos.holding = true;
          pos.holdSince = now;
        } else if (now - pos.holdSince >= HOLD_MS) {
          pos.hit = true;
          pos.holding = false;
        }
      } else {
        // Out of tune for this position. Reset the hold ONLY on a near
        // miss (same string played sloppily, within a whole tone). A far
        // pitch is another string of the shape ringing, or a different
        // note entirely: it must not cancel this string's hold, or
        // strummed shapes can never complete (regression: dots stuck
        // blue, sim re-strumming forever).
        if (pos.holding && Math.abs(centsOff) < 200) {
          pos.holding = false; // wavered off the pitch: hold restarts
        }
        anyWrong = true;
      }
    }

    if (anyInTune) this.onShapeUpdate?.(this._shape);
    if (this._shape.every((p) => p.hit)) {
      this._completeShape(now);
    } else if (anyWrong && !anyInTune) {
      // brief wrong-note feedback, throttled so it does not strobe
      if (now - this._wrongFlashAt > 400) {
        this._wrongFlashAt = now;
        this.onWrong?.();
      }
    }
  }

  _completeShape(now) {
    const step = this.song.steps[this.index];
    this.hits += 1;
    this.streak += 1;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    const timingMs = this.mode === 'tempo' && this._tempoWindow
      ? now - this._tempoWindow.center : null;
    this._addScore(100 * step.positions.length, timingMs);
    this.onScore?.(this.scoreboard());
    this.onAdvance?.(step, { timingMs }, this.index);
    // Celebrate before advancing: the hit moment (dots explode, sparks,
    // flash) must be visible before the next shape replaces the dots.
    // celebrationMs <= 0 advances synchronously (engine tests).
    this._advancing = true;
    if (this._celebrationMs <= 0) {
      this._advancing = false;
      this._advance();
      return;
    }
    setTimeout(() => {
      this._advancing = false;
      if (this._state === 'idle' || this._state === 'done') return;
      this._advance();
    }, this._celebrationMs);
  }

  // Tempo Mode beat check: if the beat window passed with no completion,
  // the shape is a miss.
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
    this._tempoWindow = null;
    if (this.index >= this.song.steps.length) {
      this._finish();
    } else {
      this._emitTarget();
    }
  }

  scoreboard() {
    const total = this.hits + this.misses;
    const totalSteps = this.song ? this.song.steps.length : 0;
    return {
      score: this.score,
      streak: this.streak,
      bestStreak: this.bestStreak,
      hits: this.hits,
      misses: this.misses,
      accuracy: total ? Math.round((this.hits / total) * 100) : 100,
      progress: `${Math.min(this.index + (this._state === 'done' ? 0 : 1), totalSteps)}/${totalSteps}`,
    };
  }
}

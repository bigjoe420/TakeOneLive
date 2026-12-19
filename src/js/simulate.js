// Simulate mode: feeds the correct pitch into the game engine on a timer,
// so a reviewer with no guitar (or a hiring manager in a browser) sees the
// full loop: target, hit, green flash, advance, score, unlock.
//
// In Wait Mode it "plays" the note shortly after it appears. In Tempo Mode
// it plays on the beat with small human-like jitter.

import { stringFretToFreq } from './notes.js';

export class Simulator {
  constructor(game) {
    this.game = game;
    this.active = false;
    this._timer = null;
  }

  start() {
    this.active = true;
    this._scheduleNext();
  }

  stop() {
    this.active = false;
    if (this._timer) { clearTimeout(this._timer); this._timer = null; }
  }

  _scheduleNext() {
    if (!this.active || this.game.state === 'idle' || this.game.state === 'done') return;
    const note = this.game.song?.notes[this.game.index];
    if (!note) return;

    let delay;
    if (this.game.mode === 'tempo') {
      const beatMs = (60000 / this.game.song.bpm) * (100 / this.game.tempo);
      const now = performance.now();
      const dueAt = this.game._songStart + note.beat * beatMs;
      delay = Math.max(50, dueAt - now);
    } else {
      delay = 600 + Math.random() * 400; // a believable beginner reaction time
    }
    this._timer = setTimeout(() => {
      if (!this.active) return;
      const freq = stringFretToFreq(note.string, note.fret);
      // Two feeds 130 ms apart satisfy the 100 ms stability hold.
      this.game.handlePitch({ freq, clarity: 0.95 });
      this._timer = setTimeout(() => {
        if (!this.active) return;
        this.game.handlePitch({ freq, clarity: 0.95 });
        this._scheduleNext();
      }, 130);
    }, delay);
  }
}

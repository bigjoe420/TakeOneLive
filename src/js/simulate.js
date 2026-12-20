// Simulate mode: feeds each position's pitch into the game engine on a
// timer, so a reviewer with no guitar (or a hiring manager in a browser)
// sees the full loop: shape, per-dot greens, advance, score, unlock.
//
// In Wait Mode it "plays" each string of the shape shortly after it
// appears. In Tempo Mode it plays on the beat with small human-like
// jitter.

export class Simulator {
  constructor(game, onPluck = null) {
    this.game = game;
    this.onPluck = onPluck; // (freq) => void, sounds each simulated note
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
    const step = this.game.song?.steps[this.game.index];
    if (!step) return;

    let delay;
    if (this.game.mode === 'tempo') {
      const beatMs = (60000 / this.game.song.bpm) * (100 / this.game.tempo);
      const now = performance.now();
      const dueAt = this.game._songStart + step.beat * beatMs;
      delay = Math.max(50, dueAt - now);
    } else {
      delay = 600 + Math.random() * 400; // a believable beginner reaction time
    }
    this._timer = setTimeout(() => {
      if (!this.active) return;
      this._strumShape(step.positions);
    }, delay);
  }

  // Strum the shape like a downstroke: every string's first feed lands
  // ~40 ms apart, then a second round ~130 ms later satisfies the hold
  // window. Dots green nearly simultaneously, the way a strum sounds.
  _strumShape(positions) {
    if (!this.active) return;
    const shape = this.game._shape || [];
    const freqs = positions.map((pos) => {
      const t = shape.find((p) => p.string === pos.string && p.fret === pos.fret);
      return t ? t.freq : null;
    }).filter((f) => f !== null);

    // NOTE: detection feeds run FIRST. Sound is decoration; it must never
    // be able to kill a note feed (regression: a throwing pluck silenced
    // the demo and every shape missed).
    freqs.forEach((freq, i) => {
      this._timer = setTimeout(() => {
        if (!this.active) return;
        this.game.handlePitch({ freq, clarity: 0.95 });
        try { this.onPluck?.(freq); } catch { /* sound must never break play */ }
      }, i * 40);
    });
    // Second pass: confirms every position's 100 ms hold.
    freqs.forEach((freq, i) => {
      this._timer = setTimeout(() => {
        if (!this.active) return;
        this.game.handlePitch({ freq, clarity: 0.95 });
      }, 130 + i * 40);
    });
    this._timer = setTimeout(() => this._scheduleNext(), 280 + freqs.length * 40);
  }
}

// Sound output for Simulate mode: a small synth pluck so the demo is
// heard, not just seen. Triangle oscillator + fast exponential decay,
// Web Audio only, no audio files.
//
// Real-play mode stays silent by design: a target preview through
// speakers would leak into the microphone and trigger false hits.

export class SoundEngine {
  constructor() {
    this.ctx = null;
  }

  // Call from a user gesture (Start button) so autoplay policy is satisfied.
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  }

  // One plucked note. dur in seconds, quiet velocity: this is a hint,
  // not a concert.
  pluck(freq, delayMs = 0, dur = 0.45, velocity = 0.18) {
    if (!this.ensure()) return;
    const t0 = this.ctx.currentTime + delayMs / 1000;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t0);

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, t0); // octave shimmer

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(velocity, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    const gain2 = this.ctx.createGain();
    gain2.gain.setValueAtTime(0, t0);
    gain2.gain.linearRampToValueAtTime(velocity * 0.3, t0 + 0.008);
    gain2.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.6);

    osc.connect(gain);
    osc2.connect(gain2);
    gain.connect(this.ctx.destination);
    gain2.connect(this.ctx.destination);

    osc.start(t0); osc.stop(t0 + dur + 0.05);
    osc2.start(t0); osc2.stop(t0 + dur + 0.05);
  }
}

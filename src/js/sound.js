// Sound output for Simulate mode: Karplus-Strong plucked-string synthesis,
// so the demo sounds like a picked guitar, not a synth beep. A noise burst
// circulates in a tuned feedback loop with a damping lowpass; the string
// length sets the pitch and the feedback decay sets the note length.
// Web Audio only, no audio files.
//
// Real-play mode stays silent by design: a target preview through
// speakers would leak into the microphone and trigger false hits.

const PLUCK_DURATION_S = 1.8;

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

  // 'running' | 'suspended' | 'closed' | 'unavailable' (pre-creation)
  get state() {
    return this.ctx ? this.ctx.state : 'unavailable';
  }

  // One plucked note. Renders the K-S string into a buffer per pluck;
  // velocity 0..1 scales loudness. Never throws: audio is decorative and
  // must not break the game loop.
  pluck(freq, delayMs = 0, velocity = 0.5) {
    try {
      this._pluckInner(freq, delayMs, velocity);
    } catch { /* audio unavailable or suspended: stay silent */ }
  }

  _pluckInner(freq, delayMs = 0, velocity = 0.5) {
    if (!this.ensure()) return;
    const sr = this.ctx.sampleRate;
    const nSamples = Math.floor(sr * PLUCK_DURATION_S);
    const period = Math.max(2, Math.round(sr / freq));

    const buffer = this.ctx.createBuffer(1, nSamples, sr);
    const out = buffer.getChannelData(0);

    // Ring buffer seeded with noise: the initial pluck displacement.
    const ring = new Float32Array(period);
    for (let i = 0; i < period; i++) ring[i] = Math.random() * 2 - 1;

    // Karplus-Strong: averaged feedback = damping lowpass, so high
    // harmonics die faster, exactly like a real string.
    let idx = 0, prev = 0;
    const damping = 0.996;
    for (let i = 0; i < nSamples; i++) {
      const cur = ring[idx];
      ring[idx] = 0.5 * (cur + prev) * damping;
      prev = cur;
      out[i] = cur;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    // Gentle lowpass takes the digital edge off; a short attack avoids
    // a click at the start of the burst.
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.min(6000, freq * 8);

    const gain = this.ctx.createGain();
    const t0 = this.ctx.currentTime + delayMs / 1000;
    const peak = Math.min(0.8, 0.15 + velocity * 0.45);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + 0.005);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(t0);
  }
}

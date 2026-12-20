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
  pluck(freq, delayMs = 0, velocity = 0.5, decayTauS = 0.6) {
    try {
      if (typeof window !== 'undefined') window.__pluckCount = (window.__pluckCount || 0) + 1;
      this._pluckInner(freq, delayMs, velocity, decayTauS);
    } catch (e) {
      if (typeof window !== 'undefined') window.__pluckError = String((e && e.message) || e);
    }
  }

  // Real-play hit feedback: a short NOISE burst, deliberately unpitched.
  // MPM ignores noise (returns null), so this can play through speakers
  // without ever false-triggering a note, unlike a pitched pluck.
  // intensity 0..1: small tick per string, bigger smash per shape.
  percussion(intensity = 0.4) {
    try {
      this._percussionInner(intensity);
    } catch { /* audio must never break play */ }
  }

  _percussionInner(intensity = 0.4) {
    if (!this.ensure()) return;
    const sr = this.ctx.sampleRate;
    const dur = 0.05 + intensity * 0.1;
    const n = Math.floor(sr * dur);
    const buffer = this.ctx.createBuffer(1, n, sr);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < n; i++) {
      const decay = 1 - i / n;
      data[i] = (Math.random() * 2 - 1) * decay * decay;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1500 + intensity * 1500;
    filter.Q.value = 1.2;
    const gain = this.ctx.createGain();
    gain.gain.value = Math.min(0.5, 0.1 + intensity * 0.35);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();
  }

  _pluckInner(freq, delayMs = 0, velocity = 0.5, decayTauS = 0.6) {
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
    // harmonics die faster, exactly like a real string. The exponential
    // envelope keeps reward plucks short so their speaker echo is gone
    // well before the detector un-mutes (feedback safety).
    let idx = 0, prev = 0;
    const damping = 0.996;
    const decaySamples = decayTauS * sr;
    for (let i = 0; i < nSamples; i++) {
      const cur = ring[idx];
      ring[idx] = 0.5 * (cur + prev) * damping;
      prev = cur;
      out[i] = cur * Math.exp(-i / decaySamples);
    }

    // Normalize to a target PEAK of 0.85. A decaying string averages very
    // low (raw RMS ~0.013), which left plucks ~20 dB under the percussion
    // ticks no matter what the gain node said. Peak normalization (not
    // RMS: that would clip at 6x) makes velocity behave predictably.
    let peak = 0;
    for (let i = 0; i < nSamples; i++) { const a = Math.abs(out[i]); if (a > peak) peak = a; }
    if (peak > 1e-6) {
      const scale = 0.85 / peak;
      for (let i = 0; i < nSamples; i++) out[i] *= scale;
    }
    if (typeof window !== 'undefined') window.__lastPluckPeak = peak;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    // Gentle lowpass takes the digital edge off; a short attack avoids
    // a click at the start of the burst. The cutoff keeps plenty of
    // harmonics: small laptop speakers cannot reproduce a low E
    // fundamental (~82 Hz), so the harmonics are what carry the pitch.
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.min(9000, Math.max(2500, freq * 24));

    const gain = this.ctx.createGain();
    const t0 = this.ctx.currentTime + delayMs / 1000;
    // Extra level for low notes: their fundamental sits below what small
    // speakers can reproduce, so they need more push to sound even.
    const lowBoost = freq < 200 ? 1.3 : 1.0;
    const envPeak = Math.min(0.9, (0.2 + velocity * 0.5) * lowBoost);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(envPeak, t0 + 0.005);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(t0);
  }
}

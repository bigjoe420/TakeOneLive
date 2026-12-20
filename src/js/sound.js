// Sound output. Notes are played from RECORDED guitar samples
// (assets/samples/guitar/, one MP3 per MIDI note, from FluidR3_GM,
// CC BY 3.0, via midi-js-soundfonts). Real recordings are what every
// music game uses; a synthesized approximation never sounds like music.
//
// The Karplus-Strong synth below is only a fallback while samples load
// (and documents the experiment: per-sample damping made low notes die in
// ~30 ms, which is why early builds sounded like taps).
//
// Real-play hit feedback also gets unpitched percussion (mic-safe: MPM
// returns null on noise, so it can never false-trigger a note).

const PLUCK_DURATION_S = 1.8;

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.instrument = 'overdriven_guitar'; // folder under assets/samples/
    this._samples = new Map(); // instrument:midi -> AudioBuffer
    this._loading = new Set();
  }

  // Switch the sample set. Cached buffers of other instruments are kept.
  setInstrument(name) {
    if (name === this.instrument) return;
    this.instrument = name;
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

  // One plucked note. Plays the recorded sample for the nearest MIDI note;
  // falls back to the K-S synth while the sample loads. velocity 0..1
  // scales loudness; releaseTauS > 0 shapes a fast release (real-play
  // rewards, so speaker echo dies before the mic un-mutes).
  // Never throws: audio is decorative and must not break the game loop.
  pluck(freq, delayMs = 0, velocity = 0.5, releaseTauS = 0) {
    try {
      if (typeof window !== 'undefined') window.__pluckCount = (window.__pluckCount || 0) + 1;
      this._pluckSample(freq, delayMs, velocity, releaseTauS);
    } catch (e) {
      if (typeof window !== 'undefined') window.__pluckError = String((e && e.message) || e);
    }
  }

  static freqToMidi(freq) {
    return Math.round(69 + 12 * Math.log2(freq / 440));
  }

  // Fetch + decode a note's MP3. Fire-and-forget: pluck() keeps using the
  // synth until the sample is ready, so gameplay never blocks on the network.
  _loadSample(midi) {
    const key = this.instrument + ':' + midi;
    if (this._samples.has(key) || this._loading.has(key) || !this.ctx) return;
    this._loading.add(key);
    fetch(`assets/samples/${this.instrument}/${midi}.mp3`)
      .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); })
      .then((ab) => this.ctx.decodeAudioData(ab))
      .then((buf) => { this._samples.set(key, buf); this._loading.delete(key); })
      .catch(() => this._loading.delete(key));
  }

  _pluckSample(freq, delayMs, velocity, releaseTauS) {
    if (!this.ensure()) return;
    const midi = SoundEngine.freqToMidi(freq);
    const key = this.instrument + ':' + midi;
    const buf = this._samples.get(key);
    if (!buf) {
      this._loadSample(midi);
      this._pluckInner(freq, delayMs, velocity, 0.6); // synth fallback
      return;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const gain = this.ctx.createGain();
    const t0 = this.ctx.currentTime + delayMs / 1000;
    const peak = Math.min(0.9, 0.25 + velocity * 0.55);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + 0.005);
    if (releaseTauS > 0) {
      // Fast exponential release keeps the reward short: its echo is gone
      // before the mic un-mutes (feedback safety).
      gain.gain.setTargetAtTime(0, t0 + 0.04, releaseTauS / 3);
    }
    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(t0);
    if (typeof window !== 'undefined') window.__samplePlucks = (window.__samplePlucks || 0) + 1;
  }

  // Warm the sample cache for a set of frequencies (fire-and-forget).
  preload(freqs) {
    if (!this.ensure()) return;
    for (const f of freqs) this._loadSample(SoundEngine.freqToMidi(f));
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

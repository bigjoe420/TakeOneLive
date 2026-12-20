// Audio input: getUserMedia, device dropdown, noise gate, live pitch feed.
// One class owns the Web Audio graph so the game engine never touches it:
//
//   mic -> MediaStreamSource -> [gain = noise gate] -> AnalyserNode
//
// The gate is a downward expander driven by frame RMS: frames below the
// threshold are zeroed so room hum and fret buzz never reach the detector.

import { detectPitch, bytesToFloat } from './pitch.js';

const FRAME_SIZE = 2048;

export class AudioInput {
  constructor() {
    this.ctx = null;
    this.stream = null;
    this.source = null;
    this.analyser = null;
    this.gateGain = null;
    this.sampleRate = 48000;
    this.noiseGate = 0.015; // RMS threshold, 0..1, user-adjustable
    this.clarityThreshold = 0.6;
    this._bytes = null;
    this._deviceId = null;
    this._running = false;
    this.onPitch = null; // (detection|null) => void, called per frame
    this.onError = null; // (message) => void
    this._timer = null;
    this.muteUntil = 0; // timestamp (ms): while performance.now() is below this, mic input is ignored
  }

  static async listDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'audioinput')
      .map((d, i) => ({ id: d.deviceId, label: d.label || `Microphone ${i + 1}` }));
  }

  async start(deviceId = null) {
    this.stop();
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('This browser does not expose microphone access. Use Chrome, Edge, or Firefox.');
    }
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false, // we do our own gating; AGC would fight the detector
      },
    });
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    await this.ctx.resume(); // called from a click handler, so this is allowed
    this.sampleRate = this.ctx.sampleRate;
    this.source = this.ctx.createMediaStreamSource(this.stream);
    this.gateGain = this.ctx.createGain();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = FRAME_SIZE;
    this._bytes = new Uint8Array(this.analyser.fftSize);
    this.source.connect(this.gateGain);
    this.gateGain.connect(this.analyser);
    this._deviceId = deviceId;
    this._running = true;
    const frameMs = (FRAME_SIZE / this.sampleRate) * 1000;
    this._timer = setInterval(() => this._processFrame(), frameMs);
  }

  _processFrame() {
    if (!this._running || !this.analyser) return;
    if (performance.now() < this.muteUntil) {
      this.onPitch?.(null); // speaker echo after a reward pluck must not false-trigger
      return;
    }
    this.analyser.getByteTimeDomainData(this._bytes);
    const frame = bytesToFloat(this._bytes);

    // Noise gate: zero sub-threshold frames entirely.
    let rms = 0;
    for (let i = 0; i < frame.length; i++) rms += frame[i] * frame[i];
    rms = Math.sqrt(rms / frame.length);
    if (rms < this.noiseGate) {
      this.onPitch?.(null);
      return;
    }

    const detection = detectPitch(frame, this.sampleRate, this.clarityThreshold);
    this.onPitch?.(detection || null);
  }

  setNoiseGate(value) {
    this.noiseGate = Math.min(0.5, Math.max(0.001, value));
  }

  stop() {
    this._running = false;
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.analyser = null;
    this.source = null;
    this.gateGain = null;
  }

  get running() { return this._running; }
}

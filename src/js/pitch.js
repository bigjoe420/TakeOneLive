// McLeod Pitch Method (MPM) pitch detection on a mono float32 frame.
// In-house implementation: normalized square difference function (NSDF),
// peak picking with a clarity threshold, then parabolic interpolation for
// sub-sample accuracy. Returns { freq, clarity } or null when the frame
// has no confident periodic content (noise gate / silence).

const DEFAULT_CLARITY_THRESHOLD = 0.6;

export function detectPitch(frame, sampleRate, clarityThreshold = DEFAULT_CLARITY_THRESHOLD) {
  const n = frame.length;
  const nsdf = nsdfCompute(frame, n);
  const tau = pickPeakTau(nsdf, sampleRate, clarityThreshold);
  if (tau === 0) return null;

  const clarity = nsdf[tau];
  // Parabolic interpolation around the peak for sub-sample resolution.
  let refined = tau;
  if (tau > 0 && tau < nsdf.length - 1) {
    const a = nsdf[tau - 1], b = nsdf[tau], c = nsdf[tau + 1];
    const denom = a - 2 * b + c;
    if (Math.abs(denom) > 1e-12) {
      refined = tau + 0.5 * (a - c) / denom;
    }
  }
  if (refined <= 0) return null;
  return { freq: sampleRate / refined, clarity };
}

function nsdfCompute(frame, n) {
  // nsdf[t] = 2 * sum(frame[i]*frame[i+t]) / sum(frame[i]^2 + frame[i+t]^2)
  const maxTau = Math.floor(n / 2);
  const nsdf = new Float32Array(maxTau);
  for (let tau = 0; tau < maxTau; tau++) {
    let acf = 0, m = 0;
    for (let i = 0; i + tau < n; i++) {
      const x = frame[i], y = frame[i + tau];
      acf += x * y;
      m += x * x + y * y;
    }
    nsdf[tau] = m > 0 ? (2 * acf) / m : 0;
  }
  return nsdf;
}

function pickPeakTau(nsdf, sampleRate, clarityThreshold) {
  // Search the period range of a guitar: highest fundamental ~1200 Hz
  // (tau_min) down to ~60 Hz (tau_max, the lowest bass fundamental).
  const startTau = Math.max(2, Math.floor(sampleRate / 1200));
  const endTau = Math.min(nsdf.length - 1, Math.ceil(sampleRate / 60));
  let i = startTau;
  while (i < endTau) {
    if (nsdf[i] > nsdf[i - 1] && nsdf[i] >= nsdf[i + 1] && nsdf[i] > clarityThreshold) {
      return i; // first peak above threshold wins (MPM convention)
    }
    i++;
  }
  return 0;
}

// AnalyserNode gives us byte time-domain data; pitch.js works on floats.
// Convert once per frame at the call site.
export function bytesToFloat(bytes) {
  const out = new Float32Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) out[i] = (bytes[i] - 128) / 128;
  return out;
}

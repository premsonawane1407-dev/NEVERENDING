/**
 * Measurements on rendered audio, in plain TypeScript (no Web Audio): peak, loudness, DC offset, brightness, how long a sound really lasts, and a 16-bit WAV
 * writer. They are what lets the sounds be checked by numbers, since nobody can listen to a test run (tools/menu/audio-measure.mjs renders every sound with an
 * OfflineAudioContext and passes the samples through here). Unit-tested on synthetic signals with known answers.
 */

export interface SignalStats {
  sampleRate: number; seconds: number; channels: number;
  /** highest absolute sample over all channels, 0..1+ */ peak: number; peakDb: number;
  /** RMS over the active part of the sound (from the start to where it falls 60 dB below its loudest 10 ms), dBFS */ rmsDb: number;
  /** mean sample value (a DC offset is wasted headroom and clicks) */ dc: number;
  /** spectral centroid in Hz of the whole sound (a measure of brightness) */ centroidHz: number;
  /** seconds until the sound has fallen 50 dB below its loudest 10 ms and stays there */ tailS: number;
  /** samples at or beyond +-0.999 */ clipped: number; hasNaN: boolean;
  /** share of the energy below 250 Hz, between 250 Hz and 2.5 kHz, above 2.5 kHz (sums to 1) */ bands: { low: number; mid: number; high: number };
  /** the same shares after A-weighting (how the ear hears them: a 100 Hz thump counts for about 1/90 of a 3 kHz click of equal energy) */ bandsA: { low: number; mid: number; high: number };
  /** spectral centroid after A-weighting, Hz */ centroidAHz: number;
  /** A-weighted loudness over the active part, dB: `rmsDb` plus how much the weighting adds (negative for bass-heavy sounds) */ rmsDbA: number;
  /** A-weighted sound exposure, dB: all the energy of the sound, however short, as if spread over one second (the way to compare clicks with each other) */ selDb: number;
}

/** A-weighting as a power ratio at f Hz (1 at 1 kHz), IEC 61672. */
export function aWeightPower(f: number): number {
  const ra = (x: number): number => { const f2 = x * x; return (12194 ** 2 * f2 * f2) / ((f2 + 20.6 ** 2) * Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2)); };
  const r = ra(f) / ra(1000); return r * r;
}

const db = (x: number): number => (x > 1e-9 ? 20 * Math.log10(x) : -180);

/** In-place iterative radix-2 FFT. `re`/`im` lengths must be the same power of two. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { const tr = re[i]!; re[i] = re[j]!; re[j] = tr; const ti = im[i]!; im[i] = im[j]!; im[j] = ti; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const a = i + k, b = i + k + len / 2; const xr = re[b]! * cr - im[b]! * ci, xi = re[b]! * ci + im[b]! * cr; re[b] = re[a]! - xr; im[b] = im[a]! - xi; re[a] = re[a]! + xr; im[a] = im[a]! + xi; const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } }
  }
}

export function analyze(channels: readonly Float32Array[], sampleRate: number): SignalStats {
  const n = channels[0]?.length ?? 0; const mono = new Float64Array(n); let peak = 0, clipped = 0, hasNaN = false, sum = 0;
  for (const ch of channels) for (let i = 0; i < n; i++) { const v = ch[i]!; if (Number.isNaN(v)) { hasNaN = true; continue; } const a = Math.abs(v); if (a > peak) peak = a; if (a >= 0.999) clipped++; mono[i]! += v / channels.length; }
  for (let i = 0; i < n; i++) sum += mono[i]!;
  // loudness in 10 ms windows
  const w = Math.max(1, Math.round(sampleRate * 0.01)), wins = Math.ceil(n / w), rmsW = new Float64Array(wins); let loudest = 0;
  for (let k = 0; k < wins; k++) { let s = 0, c = 0; for (let i = k * w; i < Math.min(n, (k + 1) * w); i++) { s += mono[i]! * mono[i]!; c++; } rmsW[k] = Math.sqrt(s / Math.max(1, c)); if (rmsW[k]! > loudest) loudest = rmsW[k]!; }
  let lastActive = -1, last50 = -1; for (let k = 0; k < wins; k++) { if (rmsW[k]! > loudest * 1e-3) lastActive = k; if (rmsW[k]! > loudest * Math.pow(10, -50 / 20)) last50 = k; }
  let e = 0, c = 0; for (let i = 0; i < Math.min(n, (lastActive + 1) * w); i++) { e += mono[i]! * mono[i]!; c++; }
  // spectrum of the whole sound (first 2^17 samples, Hann-windowed)
  const size = 1 << Math.min(21, Math.max(8, Math.ceil(Math.log2(Math.max(2, n))))), re = new Float64Array(size), im = new Float64Array(size), m = Math.min(n, size);
  // a window that is flat in the middle and tapers over 20 ms at each end (a Hann window over the whole file would silence a click that starts 50 ms in)
  const taper = Math.max(1, Math.min(Math.round(sampleRate * 0.02), Math.floor(m / 4))); let winE = 0;
  for (let i = 0; i < m; i++) { const d = Math.min(i, m - 1 - i), w = d >= taper ? 1 : 0.5 - 0.5 * Math.cos((Math.PI * d) / taper); winE += w * w; re[i] = mono[i]! * w; }
  fft(re, im); let num = 0, den = 0, lo = 0, mid = 0, hi = 0, numA = 0, denA = 0, loA = 0, midA = 0, hiA = 0; const binHz = sampleRate / size;
  for (let k = 1; k < size / 2; k++) {
    const p = re[k]! * re[k]! + im[k]! * im[k]!, f = k * binHz, pa = p * aWeightPower(f); num += f * p; den += p; numA += f * pa; denA += pa;
    if (f < 250) { lo += p; loA += pa; } else if (f < 2500) { mid += p; midA += pa; } else { hi += p; hiA += pa; }
  }
  const tot = Math.max(1e-30, lo + mid + hi), totA = Math.max(1e-30, loA + midA + hiA);
  // Parseval: the window keeps winE of the m samples' energy and only half the bins were summed, so the mean square of the (weighted) signal over its m samples is 2 * sum / (size * winE)
  const energy = (2 * (lo + mid + hi)) / (size * winE), energyA = (2 * (loA + midA + hiA)) / (size * winE), aOffset = energy > 0 ? 10 * Math.log10(Math.max(1e-30, energyA) / energy) : 0;
  return {
    sampleRate, seconds: n / sampleRate, channels: channels.length, peak, peakDb: db(peak), rmsDb: db(Math.sqrt(e / Math.max(1, c))), dc: n ? sum / n : 0,
    centroidHz: den > 0 ? num / den : 0, tailS: (last50 + 1) * w / sampleRate, clipped, hasNaN, bands: { low: lo / tot, mid: mid / tot, high: hi / tot },
    bandsA: { low: loA / totA, mid: midA / totA, high: hiA / totA }, centroidAHz: denA > 0 ? numA / denA : 0,
    rmsDbA: db(Math.sqrt(e / Math.max(1, c))) + aOffset, selDb: 10 * Math.log10(Math.max(1e-30, energyA) * m / sampleRate),
  };
}

/** 16-bit PCM WAV file (little-endian, interleaved), samples clamped to [-1, 1]. */
export function encodeWav16(channels: readonly Float32Array[], sampleRate: number): Uint8Array {
  const nch = channels.length, n = channels[0]?.length ?? 0, bytes = n * nch * 2, out = new Uint8Array(44 + bytes), v = new DataView(out.buffer);
  const tag = (o: number, s: string): void => { for (let i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i); };
  tag(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); tag(8, 'WAVE'); tag(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, nch, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * nch * 2, true); v.setUint16(32, nch * 2, true); v.setUint16(34, 16, true); tag(36, 'data'); v.setUint32(40, bytes, true);
  let o = 44; for (let i = 0; i < n; i++) for (let c = 0; c < nch; c++) { const s = Math.max(-1, Math.min(1, channels[c]![i]!)); v.setInt16(o, s < 0 ? Math.round(s * 32768) : Math.round(s * 32767), true); o += 2; }
  return out;
}

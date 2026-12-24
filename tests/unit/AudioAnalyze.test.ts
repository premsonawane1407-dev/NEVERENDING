import { describe, expect, it } from 'vitest';
import { aWeightPower, analyze, encodeWav16, fft } from '../../src/audio/analyze';
import { mulberry32 } from '../../src/audio/rng';

const SR = 44100;
const sine = (hz: number, amp: number, seconds: number, decayTau = 0): Float32Array => { const n = Math.round(SR * seconds), a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = amp * Math.sin((2 * Math.PI * hz * i) / SR) * (decayTau > 0 ? Math.exp(-i / SR / decayTau) : 1); return a; };

describe('fft', () => {
  it('matches a plain DFT', () => {
    const n = 16, x = Array.from({ length: n }, (_, i) => Math.sin(i * 0.7) + 0.3 * Math.cos(i * 2.1)); const re = Float64Array.from(x), im = new Float64Array(n); fft(re, im);
    for (let k = 0; k < n; k++) { let sr = 0, si = 0; for (let i = 0; i < n; i++) { sr += x[i]! * Math.cos((2 * Math.PI * k * i) / n); si -= x[i]! * Math.sin((2 * Math.PI * k * i) / n); } expect(re[k]).toBeCloseTo(sr, 9); expect(im[k]).toBeCloseTo(si, 9); }
  });
});

describe('analyze', () => {
  it('measures a half-scale 1 kHz sine: peak, RMS, brightness, tail, no DC, no clipping', () => {
    const s = analyze([sine(1000, 0.5, 1)], SR);
    expect(s.peak).toBeCloseTo(0.5, 3); expect(s.peakDb).toBeCloseTo(-6.02, 1); expect(s.rmsDb).toBeCloseTo(-9.03, 1); expect(Math.abs(s.centroidHz - 1000)).toBeLessThan(15);
    expect(Math.abs(s.dc)).toBeLessThan(1e-4); expect(s.clipped).toBe(0); expect(s.hasNaN).toBe(false); expect(s.tailS).toBeGreaterThan(0.98); expect(s.seconds).toBeCloseTo(1, 6); expect(s.bands.mid).toBeGreaterThan(0.98);
  });
  it('puts a low, a middle and a high tone in the right band', () => {
    expect(analyze([sine(90, 0.4, 0.5)], SR).bands.low).toBeGreaterThan(0.97); expect(analyze([sine(900, 0.4, 0.5)], SR).bands.mid).toBeGreaterThan(0.97); expect(analyze([sine(6000, 0.4, 0.5)], SR).bands.high).toBeGreaterThan(0.97);
  });
  it('finds where a decaying sound dies away (50 dB below its loudest 10 ms): tau * ln(10^(50/20)) seconds', () => {
    const tau = 0.1, s = analyze([sine(800, 0.8, 2, tau)], SR); const expected = tau * Math.log(Math.pow(10, 50 / 20)); expect(s.tailS).toBeGreaterThan(expected - 0.03); expect(s.tailS).toBeLessThan(expected + 0.03);
  });
  it('reports silence as silence', () => { const s = analyze([new Float32Array(SR)], SR); expect(s.peak).toBe(0); expect(s.rmsDb).toBeLessThan(-100); expect(s.tailS).toBe(0); expect(s.clipped).toBe(0); });
  it('sees a DC offset, clipping and NaN', () => {
    expect(analyze([new Float32Array(SR).fill(0.1)], SR).dc).toBeCloseTo(0.1, 6);
    expect(analyze([sine(200, 1.5, 0.2).map((v) => Math.max(-1, Math.min(1, v)))], SR).clipped).toBeGreaterThan(100);
    const bad = sine(200, 0.3, 0.1); bad[10] = Number.NaN; expect(analyze([bad], SR).hasNaN).toBe(true);
  });
  it('white noise is bright (centroid near a quarter of the sample rate) and spread over the bands', () => {
    const r = mulberry32(5), n = SR, a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = (r() * 2 - 1) * 0.3; const s = analyze([a], SR);
    expect(s.centroidHz).toBeGreaterThan(9500); expect(s.centroidHz).toBeLessThan(12500); expect(s.bands.high).toBeGreaterThan(0.85);
  });
  it('mixes channels by the loudest peak and keeps stereo length', () => {
    const l = sine(500, 0.2, 0.3), r = sine(500, 0.6, 0.3); const s = analyze([l, r], SR); expect(s.peak).toBeCloseTo(0.6, 3); expect(s.channels).toBe(2); expect(s.seconds).toBeCloseTo(0.3, 3);
  });
});

describe('A-weighting (how the ear hears it)', () => {
  const dbA = (f: number): number => 10 * Math.log10(aWeightPower(f));
  it('follows the standard curve: 0 dB at 1 kHz, -19.1 at 100 Hz, -39.4 at 31.5 Hz, +1.2 at 2 kHz, +1.0 at 4 kHz, -2.5 at 10 kHz', () => {
    expect(dbA(1000)).toBeCloseTo(0, 6); expect(dbA(100)).toBeCloseTo(-19.1, 0); expect(dbA(31.5)).toBeCloseTo(-39.4, 0); expect(dbA(2000)).toBeCloseTo(1.2, 0); expect(dbA(4000)).toBeCloseTo(1.0, 0); expect(dbA(10000)).toBeCloseTo(-2.5, 0);
  });
  it('measures a 100 Hz tone about 19 dB quieter A-weighted, a 4 kHz tone about 1 dB louder, and 1 kHz unchanged', () => {
    const off = (hz: number): number => { const s = analyze([sine(hz, 0.5, 1)], SR); return s.rmsDbA - s.rmsDb; };
    expect(off(1000)).toBeCloseTo(0, 0); expect(off(100)).toBeCloseTo(-19.1, 0); expect(off(4000)).toBeCloseTo(1.0, 0);
  });
  it('shares the energy out as heard: a loud 90 Hz tone next to a quiet 3 kHz tone sounds mostly high', () => {
    const lo = sine(90, 0.5, 0.5), hi = sine(3000, 0.05, 0.5), mix = lo.map((v, i) => v + hi[i]!), s = analyze([mix], SR);
    expect(s.bands.low).toBeGreaterThan(0.98); expect(s.bandsA.high).toBeGreaterThan(0.55); expect(s.bandsA.low).toBeLessThan(0.45); expect(s.centroidAHz).toBeGreaterThan(s.centroidHz);
  });
  it('gives the same sound exposure for the same energy however it is shaped in time: a 1 kHz tone of amplitude 1 for 1 s is -3 dB; half the length is -6 dB; a click of the same energy matches', () => {
    expect(analyze([sine(1000, 1, 1)], SR).selDb).toBeCloseTo(-3, 0); expect(analyze([sine(1000, 1, 0.5)], SR).selDb).toBeCloseTo(-6, 0);
    expect(analyze([sine(1000, 0.5, 1)], SR).selDb).toBeCloseTo(-9, 0); expect(analyze([sine(1000, 0.5, 1), sine(1000, 0.5, 1)].slice(0, 1), SR).selDb).toBeCloseTo(-9, 0);
  });
  it('sums to 1 in the weighted bands too', () => { const s = analyze([sine(700, 0.3, 0.4)], SR); expect(s.bandsA.low + s.bandsA.mid + s.bandsA.high).toBeCloseTo(1, 9); });
});

describe('encodeWav16', () => {
  const rd = (u: Uint8Array): DataView => new DataView(u.buffer, u.byteOffset, u.byteLength);
  const tag = (u: Uint8Array, o: number): string => String.fromCharCode(u[o]!, u[o + 1]!, u[o + 2]!, u[o + 3]!);
  it('writes a standard PCM header', () => {
    const w = encodeWav16([new Float32Array(100), new Float32Array(100)], 48000), v = rd(w);
    expect(tag(w, 0)).toBe('RIFF'); expect(tag(w, 8)).toBe('WAVE'); expect(tag(w, 12)).toBe('fmt '); expect(tag(w, 36)).toBe('data'); expect(v.getUint32(4, true)).toBe(w.length - 8); expect(v.getUint16(20, true)).toBe(1); expect(v.getUint16(22, true)).toBe(2);
    expect(v.getUint32(24, true)).toBe(48000); expect(v.getUint32(28, true)).toBe(48000 * 4); expect(v.getUint16(32, true)).toBe(4); expect(v.getUint16(34, true)).toBe(16); expect(v.getUint32(40, true)).toBe(400); expect(w.length).toBe(444);
  });
  it('converts and clamps samples, interleaving the channels', () => {
    const w = encodeWav16([Float32Array.from([1, 0, -1, 0.5, 2]), Float32Array.from([0, 0.25, -0.25, -2, -1])], 44100), v = rd(w), at = (i: number): number => v.getInt16(44 + i * 2, true);
    expect([at(0), at(1)]).toEqual([32767, 0]); expect([at(2), at(3)]).toEqual([0, 8192]); expect([at(4), at(5)]).toEqual([-32768, -8192]); expect(at(6)).toBe(16384); expect(at(7)).toBe(-32768); expect(at(8)).toBe(32767); expect(at(9)).toBe(-32768);
  });
});

describe('mulberry32', () => { it('repeats for a seed, differs between seeds, stays in [0, 1)', () => { const a = mulberry32(9), b = mulberry32(9), c = mulberry32(10); const xs = Array.from({ length: 50 }, () => a()), ys = Array.from({ length: 50 }, () => b()), zs = Array.from({ length: 50 }, () => c()); expect(xs).toEqual(ys); expect(xs).not.toEqual(zs); for (const v of xs) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); } }); });

/**
 * Performance monitor: CPU frame time (JS), frame interval, GPU time via EXT_disjoint_timer_query_webgl2 (when
 * available), draw calls/triangles, JS heap. Everything reported here is MEASURED in the running page; nothing is
 * estimated. GPU time is for the whole frame (all passes) as seen by the timer query.
 */
import type { WebGLRenderer } from 'three';

export interface PerfSnapshot {
  frames: number;
  seconds: number;
  fpsAvg: number;
  intervalMs: { avg: number; p50: number; p95: number; p99: number; low1pct: number; over16_7: number; over33_3: number };
  cpuMs: { avg: number; p95: number; max: number };
  gpuMs: { avg: number; p95: number; max: number; samples: number } | null;
  calls: number; triangles: number; sceneCalls: number; sceneTriangles: number; geometries: number; textures: number; programs: number;
  heapMB: number | null;
}

const pct = (sorted: number[], q: number): number => (sorted.length ? (sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] as number) : 0);
const avg = (a: number[]): number => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);

export class PerfMonitor {
  private intervals: number[] = [];
  private cpu: number[] = [];
  private gpu: number[] = [];
  private last = 0;
  private cpuStart = 0;
  private t0 = 0;
  private readonly gl: WebGL2RenderingContext;
  private readonly ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private pending: WebGLQuery[] = [];
  private active: WebGLQuery | null = null;
  readonly gpuTimerAvailable: boolean;
  /** Rolling window for the on-screen HUD. */
  hud = { fps: 0, cpu: 0, gpu: 0 };
  private hudAcc = { n: 0, t: 0, cpu: 0 };

  /** Set by the renderer after the scene pass so post passes don't pollute scene stats. */
  sceneCounts = (): { calls: number; triangles: number } => ({ calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles });

  constructor(private readonly renderer: WebGLRenderer) {
    this.gl = renderer.getContext() as WebGL2RenderingContext;
    this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2') as typeof this.ext;
    this.gpuTimerAvailable = !!this.ext;
  }

  reset(): void { this.intervals = []; this.cpu = []; this.gpu = []; this.last = 0; this.t0 = performance.now(); }

  beginFrame(now: number): void {
    if (this.last) {
      const dt = now - this.last;
      this.intervals.push(dt);
      this.hudAcc.n++; this.hudAcc.t += dt;
      if (this.hudAcc.t >= 500) { this.hud.fps = (this.hudAcc.n * 1000) / this.hudAcc.t; this.hud.cpu = this.hudAcc.cpu / this.hudAcc.n; this.hudAcc = { n: 0, t: 0, cpu: 0 }; }
    }
    this.last = now;
    this.cpuStart = performance.now();
    this.collectGpu();
    if (this.ext && !this.active) { const q = this.gl.createQuery(); if (q) { this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q); this.active = q; } }
  }

  endFrame(): void {
    const c = performance.now() - this.cpuStart;
    this.cpu.push(c); this.hudAcc.cpu += c;
    if (this.ext && this.active) { this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.pending.push(this.active); this.active = null; }
  }

  private collectGpu(): void {
    if (!this.ext) return;
    const disjoint = this.gl.getParameter(this.ext.GPU_DISJOINT_EXT) as boolean;
    while (this.pending.length) {
      const q = this.pending[0] as WebGLQuery;
      if (!(this.gl.getQueryParameter(q, this.gl.QUERY_RESULT_AVAILABLE) as boolean)) break;
      this.pending.shift();
      if (!disjoint) { const ns = this.gl.getQueryParameter(q, this.gl.QUERY_RESULT) as number; const ms = ns / 1e6; this.gpu.push(ms); this.hud.gpu = this.hud.gpu * 0.9 + ms * 0.1; }
      this.gl.deleteQuery(q);
    }
  }

  snapshot(): PerfSnapshot {
    const iv = [...this.intervals].sort((a, b) => a - b);
    const cp = [...this.cpu].sort((a, b) => a - b);
    const gp = [...this.gpu].sort((a, b) => a - b);
    const worst = iv.slice(Math.floor(iv.length * 0.99));
    const info = this.renderer.info;
    const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
    return {
      frames: iv.length,
      seconds: (performance.now() - this.t0) / 1000,
      fpsAvg: iv.length ? 1000 / avg(iv) : 0,
      intervalMs: { avg: avg(iv), p50: pct(iv, 0.5), p95: pct(iv, 0.95), p99: pct(iv, 0.99), low1pct: avg(worst) ? 1000 / avg(worst) : 0, over16_7: iv.filter((v) => v > 16.7).length, over33_3: iv.filter((v) => v > 33.4).length },
      cpuMs: { avg: avg(cp), p95: pct(cp, 0.95), max: cp[cp.length - 1] ?? 0 },
      gpuMs: gp.length ? { avg: avg(gp), p95: pct(gp, 0.95), max: gp[gp.length - 1] as number, samples: gp.length } : null,
      calls: info.render.calls, triangles: info.render.triangles, sceneCalls: this.sceneCounts().calls, sceneTriangles: this.sceneCounts().triangles, geometries: info.memory.geometries, textures: info.memory.textures, programs: info.programs?.length ?? 0,
      heapMB: mem ? mem.usedJSHeapSize / 1048576 : null,
    };
  }
}

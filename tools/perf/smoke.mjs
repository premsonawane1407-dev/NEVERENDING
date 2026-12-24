/**
 * Toolchain smoke test (Phase 1 preparation).
 * Serves the production build (dist/) and opens the Camera Lab in each available browser to record:
 *   - that a WebGL2 context is created and the Lab street builds,
 *   - which GPU/ANGLE backend the browser really uses (software SwiftShader vs RTX 4050 vs Radeon 780M),
 *   - console errors/warnings.
 * It measures NO frame times and proves nothing about gameplay. Results: perf-results/smoke.json
 *
 * Usage: npm run build && npm run smoke
 */
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
// Keep Playwright's browsers inside the project (visible to the user, removed with the project).
process.env.PLAYWRIGHT_BROWSERS_PATH ??= resolve(root, '.tools', 'playwright-browsers');

if (!existsSync(resolve(root, 'dist', 'index.html'))) {
  console.error('dist/ not found. Run `npm run build` first.');
  process.exit(2);
}

const { chromium } = await import('playwright');
const { preview } = await import('vite');

const server = await preview({
  root,
  logLevel: 'error',
  preview: { port: 4173, strictPort: true, host: '127.0.0.1' },
});
const url = 'http://127.0.0.1:4173/?nomenu';

const GPU_ARGS = ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11'];
// Dual-GPU laptops: browsers default to the iGPU unless told otherwise. We record which GPU each variant really gets.
const HIGH_PERF = [...GPU_ARGS, '--force_high_performance_gpu'];
const targets = [
  { name: 'playwright-chromium (GPU args)', bundled: true, launch: { headless: true, args: GPU_ARGS } },
  { name: 'system Edge (GPU args)', launch: { headless: true, channel: 'msedge', args: GPU_ARGS } },
  { name: 'system Edge (+force_high_performance_gpu)', launch: { headless: true, channel: 'msedge', args: HIGH_PERF } },
  { name: 'system Chrome (GPU args)', launch: { headless: true, channel: 'chrome', args: GPU_ARGS } },
  { name: 'system Chrome (+force_high_performance_gpu)', launch: { headless: true, channel: 'chrome', args: HIGH_PERF } },
];

const results = [];
try {
  for (const t of targets) {
    const entry = { target: t.name };
    if (t.bundled && !existsSync(chromium.executablePath())) {
      entry.ok = null;
      entry.skipped = 'bundled Chromium not installed (download stalled; retry later)';
      results.push(entry);
      console.log(`SKIP ${t.name} -> ${entry.skipped}`);
      continue;
    }
    let browser;
    try {
      browser = await chromium.launch(t.launch);
      entry.browserVersion = browser.version();
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      const messages = [];
      page.on('console', (m) => {
        if (m.type() === 'error' || m.type() === 'warning') messages.push(`${m.type()}: ${m.text()}`);
      });
      page.on('pageerror', (e) => messages.push(`pageerror: ${e.message}`));
      await page.goto(url, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 90000 });
      entry.report = await page.evaluate(() => { const L = window.__lab; const gl = L.app.renderer.gl; return { renderer: L.gpu, webgl2: gl.capabilities.isWebGL2, floatTargets: L.app.renderer.supportsHalfFloat, gpuTimer: L.info().gpuTimer, buildMs: Math.round(L.info().buildMs), houses: L.info().houses, trees: L.info().trees }; });
      entry.consoleMessages = messages;
      entry.ok = entry.report.webgl2 === true && messages.filter((m) => m.startsWith('pageerror')).length === 0;
    } catch (e) {
      entry.ok = false;
      entry.error = String(e.message ?? e).split('\n')[0];
    } finally {
      await browser?.close().catch(() => {});
    }
    results.push(entry);
    console.log(`${entry.ok ? 'OK  ' : 'FAIL'} ${t.name} -> ${entry.report?.renderer ?? entry.error}`);
  }
} finally {
  await new Promise((r) => server.httpServer.close(r));
}

mkdirSync(resolve(root, 'perf-results'), { recursive: true });
writeFileSync(
  resolve(root, 'perf-results', 'smoke.json'),
  JSON.stringify({ when: new Date().toISOString(), note: 'Toolchain smoke test only; no frame-time data.', results }, null, 2),
);
console.log('wrote perf-results/smoke.json');
process.exit(results.some((r) => r.ok === true) ? 0 : 1);

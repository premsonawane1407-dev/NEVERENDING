/**
 * Shared harness: serve the project (Vite dev or built preview), open it in a real system browser on a chosen GPU,
 * run a callback, and always clean up (only processes this script started). Console errors/warnings are collected.
 *   gpu: 'dgpu' (RTX 4050 via --force_high_performance_gpu) | 'igpu' (Radeon 780M, browser default)
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
process.env.PLAYWRIGHT_BROWSERS_PATH ??= resolve(root, '.tools', 'playwright-browsers');

export async function withPage(opts, fn) {
  const { gpu = 'dgpu', width = 1920, height = 1080, dev = true, query = '', channel = 'msedge', uncapped = false, headless = true, extraArgs = [], prepare = null } = opts;
  const { chromium } = await import('playwright');
  const vite = await import('vite');
  const port = Number(process.env.PERF_PORT) || (dev ? 5180 : 4180);   // PERF_PORT lets two sessions run the tools at the same time
  let server;
  // PERF_NO_HMR=1: another session editing src/ must not hot-reload a measurement page
  if (dev) { server = await vite.createServer({ root, logLevel: 'error', server: { port, strictPort: true, host: '127.0.0.1', ...(process.env.PERF_NO_HMR ? { hmr: false } : {}) } }); await server.listen(); }
  else { server = await vite.preview({ root, logLevel: 'error', preview: { port, strictPort: true, host: '127.0.0.1' } }); }
  // E2E_SOFTWARE=1: no GPU and no Edge (a Linux cloud machine): Playwright's own Chromium with software WebGL (SwiftShader). Pictures only, never timings.
  const soft = process.env.E2E_SOFTWARE === '1';
  const args = soft ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...extraArgs]
    : ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', ...(gpu === 'dgpu' ? ['--force_high_performance_gpu'] : []), ...(uncapped ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : []), ...extraArgs];
  const browser = await chromium.launch({ ...(soft ? {} : { channel }), headless, args });
  const messages = [];
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') messages.push(`${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e) => messages.push(`pageerror: ${e.message}`));
    if (prepare) await prepare(page);   // e.g. emulate reduced motion or count AudioContexts before the page's own scripts run
    // the streamed city is the game's default world; the measurement tools were written against the straight Lab street, so they ask for it unless they pick a world
    const q = /[?&]world=/.test(query) ? query : query ? `${query}&world=lab` : '?world=lab';
    await page.goto(`http://127.0.0.1:${port}/${q}`, { waitUntil: 'load' });
    return await fn(page, messages, { browserVersion: browser.version() });
  } finally {
    await browser.close().catch(() => {});
    if (dev) await server.close(); else await new Promise((r) => server.httpServer.close(r));
  }
}

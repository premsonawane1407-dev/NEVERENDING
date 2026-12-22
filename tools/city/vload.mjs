/** Load TypeScript modules from src/ in plain Node (through Vite's SSR loader) for tooling scripts. */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
process.env.PLAYWRIGHT_BROWSERS_PATH ??= resolve(root, '.tools', 'playwright-browsers');
export async function vload(paths, fn) {
  const vite = await import('vite');
  const server = await vite.createServer({ root, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true } });
  try { const mods = []; for (const p of paths) mods.push(await server.ssrLoadModule(p)); return await fn(...mods); } finally { await server.close(); }
}
export async function renderHtml(html, out, w, h) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try { const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 }); await page.setContent(html); await page.screenshot({ path: out }); } finally { await browser.close().catch(() => {}); }
}

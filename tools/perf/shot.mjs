/**
 * Quick look: node tools/perf/shot.mjs <out.png> [--expr "<js to eval before the shot>"] [--wait ms] [--gpu dgpu|igpu] [--query ?x=1] [--w 1920 --h 1080]
 * Prints console errors and the value of --expr (JSON).
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { root, withPage } from './browser.mjs';

const a = process.argv.slice(2);
const out = resolve(root, a[0] ?? 'perf-results/shot.png');
const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
mkdirSync(dirname(out), { recursive: true });
await withPage({ gpu: opt('--gpu', 'dgpu'), query: opt('--query', ''), width: +opt('--w', 1920), height: +opt('--h', 1080) }, async (page, messages) => {
  await page.waitForTimeout(+opt('--wait', 2500));
  const expr = opt('--expr', null);
  if (expr) console.log('expr =>', JSON.stringify(await page.evaluate(expr)));
  await page.screenshot({ path: out });
  console.log('saved', out);
  console.log(messages.length ? 'console:\n  ' + messages.join('\n  ') : 'console: clean');
});

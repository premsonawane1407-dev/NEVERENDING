/** Compare two folders of stills pixel by pixel:  node tools/city/stilldiff.mjs dirA dirB [--tol 3]   prints mean abs difference and the share of pixels that differ by more than tol (0-255). */
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { root } from '../perf/browser.mjs';
const a = process.argv.slice(2), A = resolve(root, a[0]), B = resolve(root, a[1]), tol = a.includes('--tol') ? +a[a.indexOf('--tol') + 1] : 3; let worst = 0;
for (const f of readdirSync(A).filter((x) => x.endsWith('.png')).sort()) {
  const [x, y] = await Promise.all([sharp(resolve(A, f)).removeAlpha().raw().toBuffer({ resolveWithObject: true }), sharp(resolve(B, f)).removeAlpha().raw().toBuffer({ resolveWithObject: true })]);
  let sum = 0, over = 0, max = 0; const n = x.data.length; for (let i = 0; i < n; i++) { const d = Math.abs(x.data[i] - y.data[i]); sum += d; if (d > tol) over++; if (d > max) max = d; }
  const mean = sum / n, share = (over / n) * 100; worst = Math.max(worst, share); console.log(`${f.padEnd(10)} mean diff ${mean.toFixed(3)}  pixels > ${tol}: ${share.toFixed(3)} %  max ${max}`);
}
console.log(worst < 0.05 ? 'IDENTICAL within tolerance' : 'DIFFERENT (worst ' + worst.toFixed(3) + ' % of values)');

/**
 * Ingest a GLB the owner dropped into "assets from user/": read its embedded Sketchfab licence block, judge whether it can ship,
 * report cost (triangles, texture memory, baked-light warning) and — with --write — optimise it into public/assets/models/<name>.glb
 * and add a manifest record (credits are generated from the manifest by tools/assets/credits.mjs).
 *
 *   node tools/assets/ingest-glb.mjs "assets from user/foo.glb"                       report only (changes nothing)
 *   node tools/assets/ingest-glb.mjs "assets from user/foo.glb" --write --name foo [--max-tris 40000] [--tex 1024] [--role "corner shop"] [--nodes Object_4,Object_6]
 *     --nodes keeps only the meshes of those named nodes (a showroom pack: take the plants you use, not the floor, labels and the rest)
 *
 * Licence rules (DECISIONS Q-assets): CC0 and CC-BY ship (CC-BY needs the credit, generated); CC-BY-SA / NC / ND and Sketchfab "Standard" /
 * "Free Standard" / unknown are BLOCKED until the owner decides. The original file is never modified.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, flatten, meshopt, metalRough, prune, quantize, reorder, simplify, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const a = process.argv.slice(2); const file = a.find((x) => !x.startsWith('--') && /\.glb$/i.test(x));
const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
if (!file) { console.error('usage: node tools/assets/ingest-glb.mjs "assets from user/<file>.glb" [--write --name <id>] [--max-tris N] [--tex px] [--role text]'); process.exit(2); }
/**
 * Texture step: shrink to <= px and re-encode. Colour textures of cut-out materials (leaf / grass cards: alphaMode MASK or BLEND) keep their alpha channel and become
 * WebP (EXT_texture_webp); every other texture becomes JPEG q80. (JPEG drops alpha: foliage cards turned into opaque squares.)
 */
function fitTextures(px) {
  return async (document) => {
    const cut = new Set();
    for (const m of document.getRoot().listMaterials()) if (m.getAlphaMode() !== 'OPAQUE') { const t = m.getBaseColorTexture(); if (t) cut.add(t); }
    let webp = false;
    for (const t of document.getRoot().listTextures()) {
      const img = t.getImage(); if (!img) continue; const keep = cut.has(t);
      const pipe = sharp(Buffer.from(img)).resize({ width: px, height: px, fit: 'inside', withoutEnlargement: true });
      const outBuf = keep ? await pipe.webp({ quality: 82, alphaQuality: 90 }).toBuffer() : await pipe.jpeg({ quality: 80 }).toBuffer();
      t.setImage(new Uint8Array(outBuf)); t.setMimeType(keep ? 'image/webp' : 'image/jpeg'); if (keep) webp = true;
    }
    if (webp && !document.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'EXT_texture_webp')) document.createExtension(EXTTextureWebP).setRequired(true);
  };
}

const src = resolve(root, file);
const buf = readFileSync(src);
const jlen = buf.readUInt32LE(12); const J = JSON.parse(buf.toString('utf8', 20, 20 + jlen));
const ex = J.asset?.extras ?? {};
const licRaw = String(ex.license ?? ''); const author = String(ex.author ?? '').replace(/\s*\(https?:[^)]*\)/, ''); const authorUrl = (String(ex.author ?? '').match(/\((https?:[^)]*)\)/) ?? [])[1] ?? '';
const kind = /CC0|publicdomain/i.test(licRaw) ? 'CC0-1.0' : /CC[- ]BY[- ](SA|NC|ND)/i.test(licRaw) ? 'blocked-copyleft-or-noncommercial' : /CC[- ]BY/i.test(licRaw) ? 'CC-BY-4.0' : /standard/i.test(licRaw) ? 'blocked-sketchfab-standard' : 'blocked-unknown';
const blocked = kind.startsWith('blocked');

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const doc = await io.read(src); const R = doc.getRoot();
if (opt('--nodes', '')) { const keep = new Set(opt('--nodes', '').split(',').map((x) => x.trim())); let kept = 0; for (const n of R.listNodes()) { if (n.getMesh() && !keep.has(n.getName())) n.dispose(); else if (n.getMesh()) kept++; } console.log(`  --nodes: kept ${kept} of ${keep.size} named meshes`); await doc.transform(prune()); }
const tris = (d) => d.getRoot().listMeshes().reduce((s, m) => s + m.listPrimitives().reduce((q, p) => q + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0), 0);
const texMB = R.listTextures().reduce((s, t) => s + (t.getImage()?.byteLength ?? 0), 0) / 1048576;
const unlit = (J.extensionsUsed ?? []).includes('KHR_materials_unlit');
const T0 = Math.round(tris(doc));
console.log(`\n${basename(src)}  (${(buf.length / 1048576).toFixed(1)} MB)`);
console.log(`  title    : ${ex.title ?? '?'}\n  author   : ${author || '?'} ${authorUrl}\n  source   : ${ex.source ?? '?'}\n  licence  : ${licRaw || '(none embedded)'}  ->  ${kind}${blocked ? '   *** CANNOT SHIP until the owner decides ***' : ''}`);
console.log(`  triangles: ${T0.toLocaleString()}   textures: ${R.listTextures().length} (${texMB.toFixed(1)} MB compressed images)   materials: ${R.listMaterials().length}`);
if (unlit) console.log('  WARNING  : KHR_materials_unlit — lighting is baked into the texture: it will not react to the flashlight/streetlights and carries daylight shadows into a dusk scene.');
if (T0 > 150000) console.log('  WARNING  : over 150k triangles — needs simplification to fit the street budget (about 20–40k per hero building).');
if (!a.includes('--write')) { console.log('\n(report only; add --write --name <id> to optimise and register it)'); process.exit(0); }
if (blocked && !a.includes('--allow-blocked')) { console.error('\nRefusing to write: licence is blocked. Ask the owner, then re-run with --allow-blocked (it will be recorded as blocked in the manifest).'); process.exit(1); }

const name = opt('--name', basename(src, '.glb').toLowerCase().replace(/[^a-z0-9]+/g, '_')); const maxTris = +opt('--max-tris', 40000); const texPx = +opt('--tex', 1024);
const ratio = Math.min(1, maxTris / Math.max(1, T0));
const specGloss = (J.extensionsUsed ?? []).includes('KHR_materials_pbrSpecularGlossiness');   // three.js r187 has no loader for it: convert to metal-rough (otherwise the model renders flat white)
await doc.transform(...(specGloss ? [metalRough()] : []), prune(), flatten(), dedup(), weld(), ...(ratio < 1 ? [simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.02, lockBorder: false })] : []), prune(),
  fitTextures(texPx), reorder({ encoder: MeshoptEncoder }), quantize(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
const out = resolve(root, 'public/assets/models', name + '.glb'); mkdirSync(dirname(out), { recursive: true }); await io.write(out, doc);
const T1 = Math.round(tris(await io.read(out)));

const mp = resolve(root, 'assets/manifest.json'); const m = JSON.parse(readFileSync(mp, 'utf8')); const id = `${/sketchfab/i.test(ex.source ?? '') ? 'sketchfab' : 'user'}/${name}`;
const rec = { id, name: ex.title ?? name, source: /sketchfab/i.test(ex.source ?? '') ? 'sketchfab' : 'user', role: opt('--role', 'unassigned'), pageUrl: ex.source ?? '', authors: author ? [author] : [], authorUrl, license: kind === 'CC-BY-4.0' || kind === 'CC0-1.0' ? kind : licRaw || 'unknown', licenseUrl: (licRaw.match(/\((http[^)]*)\)/) ?? [])[1] ?? '',
  creditText: kind === 'CC-BY-4.0' ? `"${ex.title ?? name}" (${ex.source ?? ''}) by ${author || 'unknown'} is licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/).` : undefined,
  providedBy: 'project owner (manual download)', ingestedAt: new Date().toISOString(), unlit, processing: [{ at: new Date().toISOString(), step: `${specGloss ? 'spec-gloss->metal-rough, ' : ''}prune/dedup/weld, simplify ratio ${ratio.toFixed(3)} (${T0} -> ${T1} tris), textures <= ${texPx}px (jpeg q80, webp where alpha cut-outs), meshopt` }],
  origin: [{ url: ex.source ?? '', note: `owner-downloaded; original kept at ${relative(root, src).replaceAll('\\', '/')} (untouched)` }],
  outputs: [{ path: relative(root, out).replaceAll('\\', '/'), bytes: statSync(out).size }], sha256: createHash('sha256').update(buf).digest('hex'),
  ...(blocked ? { distribution: { status: kind, approvedByOwner: false } } : {}) };
const i = m.assets.findIndex((x) => x.id === id); if (i >= 0) m.assets[i] = rec; else m.assets.push(rec);
writeFileSync(mp, JSON.stringify(m, null, 2) + '\n');
console.log(`\nwrote ${rec.outputs[0].path} (${(rec.outputs[0].bytes / 1048576).toFixed(1)} MB, ${T1.toLocaleString()} tris) and manifest record ${id}\nuse it in code with: await loader.model('${name}')   — then run: node tools/assets/credits.mjs`);

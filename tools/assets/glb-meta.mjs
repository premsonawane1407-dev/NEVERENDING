/** Read-only: print the glTF JSON header of GLBs (asset block incl. any embedded author/licence, extensions, counts). node tools/assets/glb-meta.mjs a.glb b.glb */
import { openSync, readSync, closeSync, statSync } from 'node:fs';
for (const f of process.argv.slice(2)) {
  const fd = openSync(f, 'r'); const head = Buffer.alloc(20); readSync(fd, head, 0, 20, 0);
  if (head.toString('ascii', 0, 4) !== 'glTF') { console.log(f, 'not a GLB'); closeSync(fd); continue; }
  const jlen = head.readUInt32LE(12); const buf = Buffer.alloc(jlen); readSync(fd, buf, 0, jlen, 20); closeSync(fd);
  const j = JSON.parse(buf.toString('utf8'));
  const imgs = (j.images ?? []).map((im) => { const bv = j.bufferViews?.[im.bufferView]; return { mime: im.mimeType, kb: bv ? Math.round(bv.byteLength / 1024) : null }; });
  console.log('\n=== ' + f.split(/[\\/]/).pop() + '  (' + (statSync(f).size / 1048576).toFixed(1) + ' MB)');
  console.log('asset:', JSON.stringify(j.asset));
  console.log('extensionsUsed:', (j.extensionsUsed ?? []).join(', ') || '-', '| required:', (j.extensionsRequired ?? []).join(', ') || '-');
  console.log('nodes', j.nodes?.length, 'meshes', j.meshes?.length, 'materials', j.materials?.length, 'textures', j.textures?.length, 'images', imgs.length, 'animations', j.animations?.length ?? 0);
  const big = imgs.slice().sort((a, b) => (b.kb ?? 0) - (a.kb ?? 0)).slice(0, 4).map((i) => `${i.mime?.split('/')[1]} ${i.kb}KB`).join(', ');
  console.log('largest images:', big, '| total image MB:', (imgs.reduce((s, i) => s + (i.kb ?? 0), 0) / 1024).toFixed(1));
}

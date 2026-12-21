// node tools/dev/glb-tris.mjs <file.glb> — triangles per mesh node (after meshopt decode)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).read(process.argv[2]);
for (const n of doc.getRoot().listNodes()) { const m = n.getMesh(); if (m) console.log((n.getParentNode()?.getName() ?? '-').padEnd(8), n.getName().padEnd(26), Math.round(m.listPrimitives().reduce((s, p) => s + (p.getIndices()?.getCount() ?? 0) / 3, 0)), 'tris', 'mat:', m.listPrimitives()[0].getMaterial()?.getName()); }

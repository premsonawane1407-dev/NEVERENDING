import { BufferGeometry, Float32BufferAttribute, type BufferAttribute, type InterleavedBufferAttribute } from 'three';

/**
 * glTF models in this project use KHR_mesh_quantization (int16 normalised positions, the real size lives in the node matrix). Such attributes cannot be
 * transformed in place (a scale >1 would clamp), so before baking transforms into merged geometry they are expanded to plain float32.
 */
export function floatGeometry(src: BufferGeometry, names: string[] = ['position', 'normal', 'uv']): BufferGeometry {
  const g = new BufferGeometry();
  for (const n of names) {
    const a = src.getAttribute(n) as BufferAttribute | InterleavedBufferAttribute | undefined; if (!a) continue;
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) { out[i * a.itemSize] = a.getX(i); if (a.itemSize > 1) out[i * a.itemSize + 1] = a.getY(i); if (a.itemSize > 2) out[i * a.itemSize + 2] = a.getZ(i); if (a.itemSize > 3) out[i * a.itemSize + 3] = a.getW(i); }
    g.setAttribute(n, new Float32BufferAttribute(out, a.itemSize));
  }
  if (src.index) g.setIndex(Array.from(src.index.array as ArrayLike<number>));
  return g.index ? g.toNonIndexed() : g;
}

/**
 * The shared half of turning a downloaded person into one the game's animator can drive (prey.mjs and protagonists.mjs say what each model needs):
 *   - their skeleton becomes ours: the same bone names, joints with world-aligned axes, facing +z (twist, face and toe-end bones fold into the bone above them)
 *   - the mesh is baked into that bind pose; what is not wanted (mouth insides, demo animation) goes
 *   - old specular-glossiness materials become metal-rough (three.js cannot read them), heavy parts are simplified, textures shrunk
 */
import { statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, meshopt, metalRough, prune, simplifyPrimitive, weldPrimitive } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'];

/** our skeleton, each bone with the name the source model calls it by */
function skeleton(sourceName) {
  const list = [['Hips', null], ['Spine', 'Hips'], ['Spine1', 'Spine'], ['Spine2', 'Spine1'], ['Neck', 'Spine2'], ['Head', 'Neck']];
  for (const S of ['Left', 'Right']) {
    list.push([`${S}Shoulder`, 'Spine2'], [`${S}Arm`, `${S}Shoulder`], [`${S}ForeArm`, `${S}Arm`], [`${S}Hand`, `${S}ForeArm`]);
    for (const f of FINGERS) for (let i = 1; i <= 3; i++) list.push([`${S}Hand${f}${i}`, i === 1 ? `${S}Hand` : `${S}Hand${f}${i - 1}`]);
    list.push([`${S}UpLeg`, 'Hips'], [`${S}Leg`, `${S}UpLeg`], [`${S}Foot`, `${S}Leg`], [`${S}ToeBase`, `${S}Foot`]);
  }
  return list.map(([name, parent]) => [name, parent, sourceName(name)]);
}

/**
 * src, out: files.  sourceName(ours) and bare(node): how the source's joints are named.  turn: it faces -z and must be turned round.  scale: its units in metres.
 * drop: materials left out.  material(name): { alpha: 'OPAQUE'|'MASK', double, roughness, px, normal: size|0, simplify: ratio|0 }.  asset: { generator, skin, extras }.
 */
export async function rebind({ src, out, sourceName, bare, turn = false, scale = 1, drop, material, asset }) {
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(src), R = doc.getRoot(), scene = R.listScenes()[0];
await doc.transform(metalRough());

// ------------------------------------------------------------------------------------------------ 4x4 helpers (column major)
const mul = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
const turned = turn ? (x, y, z) => [-x, y, -z] : (x, y, z) => [x, y, z];        // afterwards they face +z, their left is +x
const SKELETON = skeleton(sourceName);
const index = new Map(SKELETON.map(([name], i) => [name, i])), bySource = new Map(SKELETON.map(([name, , src]) => [src, name]));

const skin = R.listSkins().sort((a, b) => b.listJoints().length - a.listJoints().length)[0];
const joints = skin.listJoints(), ibm = skin.getInverseBindMatrices().getArray();
const bind = joints.map((j, i) => mul(j.getWorldMatrix(), Array.from(ibm.subarray(i * 16, i * 16 + 16))));      // what each joint does to a vertex in the pose it stands in
/** which of our bones a source joint's weights go to: itself if it is one, else the nearest one above it */
const target = joints.map((j) => { for (let n = j; n && n.getName; n = n.getParentNode()) { const t = bySource.get(bare(n)); if (t) return index.get(t); } return 0; });
const at = SKELETON.map(([, , src]) => { const n = joints.find((j) => bare(j) === src); if (!n) throw new Error(`the model has no joint "${src}"`); const m = n.getWorldMatrix(); return turned(m[12] * scale, m[13] * scale, m[14] * scale); });

// ------------------------------------------------------------------------------------------------ bake the mesh into the bind pose
const DROP = /Tongue|Teeth|Tearline|Occlusion|Cornea/;
const kept = [];
for (const node of R.listNodes()) {
  const mesh = node.getMesh(); if (!mesh || node.getSkin() !== skin) continue;
  for (const prim of mesh.listPrimitives()) {
    const name = prim.getMaterial().getName(); if (drop.test(name)) continue;
    const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), T = prim.getAttribute('TANGENT'), J = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0');
    const n = P.getCount(), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), tan = T ? new Float32Array(n * 4) : null, js = new Uint8Array(n * 4), ws = new Float32Array(n * 4);
    const p = [], q = [], u = [], j = [], w = [];
    for (let v = 0; v < n; v++) {
      P.getElement(v, p); N.getElement(v, q); if (tan) T.getElement(v, u); J.getElement(v, j); W.getElement(v, w);
      const m = new Array(16).fill(0), by = new Map(); let sum = 0;
      for (let k = 0; k < 4; k++) if (w[k] > 0) { for (let e = 0; e < 16; e++) m[e] += w[k] * bind[j[k]][e]; by.set(target[j[k]], (by.get(target[j[k]]) ?? 0) + w[k]); sum += w[k]; }
      const x = (m[0] * p[0] + m[4] * p[1] + m[8] * p[2]) / sum + m[12] / sum, y = (m[1] * p[0] + m[5] * p[1] + m[9] * p[2]) / sum + m[13] / sum, z = (m[2] * p[0] + m[6] * p[1] + m[10] * p[2]) / sum + m[14] / sum;
      pos.set(turned(x * scale, y * scale, z * scale), v * 3);
      const dir = (d) => { const a = turned(m[0] * d[0] + m[4] * d[1] + m[8] * d[2], m[1] * d[0] + m[5] * d[1] + m[9] * d[2], m[2] * d[0] + m[6] * d[1] + m[10] * d[2]), l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
      nor.set(dir(q), v * 3); if (tan) tan.set([...dir(u), u[3]], v * 4);
      [...by].sort((a, b) => b[1] - a[1]).slice(0, 4).forEach(([bone, weight], k) => { js[v * 4 + k] = bone; ws[v * 4 + k] = weight; });
      const total = ws[v * 4] + ws[v * 4 + 1] + ws[v * 4 + 2] + ws[v * 4 + 3]; for (let k = 0; k < 4; k++) ws[v * 4 + k] /= total || 1;
    }
    const put = (sem, type, array) => prim.setAttribute(sem, doc.createAccessor().setType(type).setArray(array));
    put('POSITION', 'VEC3', pos); put('NORMAL', 'VEC3', nor); if (tan) put('TANGENT', 'VEC4', tan); put('JOINTS_0', 'VEC4', js); put('WEIGHTS_0', 'VEC4', ws);
    for (const sem of prim.listSemantics()) if (/^(TEXCOORD_[1-9]|COLOR_)/.test(sem)) prim.setAttribute(sem, null);
    kept.push({ name, prim });
  }
}

// ------------------------------------------------------------------------------------------------ a clean scene: our bones, one mesh per material
for (const a of R.listAnimations()) { for (const c of a.listChannels()) c.dispose(); for (const s of a.listSamplers()) s.dispose(); a.dispose(); }
const old = { nodes: R.listNodes(), meshes: R.listMeshes(), skins: R.listSkins() };
for (const c of scene.listChildren()) scene.removeChild(c);
const bones = SKELETON.map(([name]) => doc.createNode(name));
SKELETON.forEach(([, parent], i) => {
  const p = parent === null ? null : index.get(parent), from = p === null ? [0, 0, 0] : at[p];
  bones[i].setTranslation([at[i][0] - from[0], at[i][1] - from[1], at[i][2] - from[2]]);
  if (p === null) scene.addChild(bones[i]); else bones[p].addChild(bones[i]);
});
const inverse = new Float32Array(bones.length * 16);
at.forEach(([x, y, z], i) => inverse.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1], i * 16));
const ours = doc.createSkin(asset.skin).setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(inverse)); for (const b of bones) ours.addJoint(b); ours.setSkeleton(bones[0]);
for (const { name, prim } of kept) scene.addChild(doc.createNode(name).setSkin(ours).setMesh(doc.createMesh(name).addPrimitive(prim)));
for (const list of Object.values(old)) for (const o of list) o.dispose();

// ------------------------------------------------------------------------------------------------ materials, triangles, textures
const tris = () => kept.reduce((s, k) => s + k.prim.getIndices().getCount() / 3, 0);
const before = tris();
const size = new Map();
for (const { name, prim } of kept) {
  weldPrimitive(prim);
  const rule = material(name);
  if (rule.simplify) simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: rule.simplify, error: 0.002, lockBorder: true });
  const m = prim.getMaterial();
  m.setExtension('KHR_materials_specular', null).setExtension('KHR_materials_ior', null).setMetallicRoughnessTexture(null).setMetallicFactor(0).setEmissiveFactor([0, 0, 0]).setEmissiveTexture(null).setOcclusionTexture(null);
  m.setRoughnessFactor(rule.roughness);
  m.setAlphaMode(rule.alpha); if (rule.alpha === 'MASK') m.setAlphaCutoff(rule.cutoff ?? 0.3); m.setDoubleSided(rule.double);
  const colour = m.getBaseColorTexture(), normal = m.getNormalTexture();
  if (colour) size.set(colour, Math.max(rule.px, size.get(colour) ?? 0));
  if (normal) { if (rule.normal) size.set(normal, rule.normal); else m.setNormalTexture(null); }
}
await doc.transform(prune(), dedup());
const alpha = new Set(R.listMaterials().filter((m) => m.getAlphaMode() !== 'OPAQUE').map((m) => m.getBaseColorTexture()));
let webp = false;
for (const t of R.listTextures()) {
  const px = size.get(t) ?? 512, keep = alpha.has(t);
  const pipe = sharp(Buffer.from(t.getImage())).resize({ width: px, height: px, fit: 'inside', withoutEnlargement: true });
  t.setImage(new Uint8Array(keep ? await pipe.webp({ quality: 84, alphaQuality: 90 }).toBuffer() : await pipe.removeAlpha().jpeg({ quality: 82 }).toBuffer())).setMimeType(keep ? 'image/webp' : 'image/jpeg'); webp ||= keep;
}
if (webp) doc.createExtension(EXTTextureWebP).setRequired(true);
for (const e of R.listExtensionsUsed()) if (/specular|ior|pbrSpecularGlossiness/i.test(e.extensionName)) e.dispose();
R.getAsset().generator = asset.generator;
R.getAsset().extras = asset.extras;
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(out, doc);
const ys = at.map((p) => p[1]);
console.log(`${out}: ${(statSync(out).size / 1048576).toFixed(1)} MB, ${Math.round(before)} -> ${Math.round(tris())} triangles, ${kept.length} parts, ${bones.length} bones (head joint at ${Math.max(...ys).toFixed(2)} m)`);
}

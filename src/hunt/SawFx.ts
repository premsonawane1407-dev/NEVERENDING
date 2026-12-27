/**
 * The running saw, on top of a model whose chain is only painted on: real links travelling round the guide bar (one instanced draw), a thin smear over them at speed, and
 * blue-grey exhaust from the engine. Everything is driven by one number, `rev` (0 off, about 0.17 idling, 1 flat out), the same one the engine sound follows.
 */
import {
  BoxGeometry, BufferAttribute, BufferGeometry, DataTexture, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, LinearFilter, Matrix4, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, RGBAFormat, Sprite, SpriteMaterial, Vector3, type Object3D,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SawBar } from './splitWelds';

export interface LoopPoint { x: number; y: number; tx: number; ty: number }
/**
 * A point on the chain's closed path, `s` metres along it: x from the bar's base toward the nose, y across the bar, (tx, ty) the direction of travel.
 * Out along the top, round the nose, back along the bottom, and round the sprocket hidden in the engine.
 */
export function loopPoint(s: number, length: number, radius: number, out: LoopPoint = { x: 0, y: 0, tx: 0, ty: 0 }): LoopPoint {
  const straight = Math.max(0.01, length - radius), arc = Math.PI * radius, total = 2 * (straight + arc);
  let u = ((s % total) + total) % total;
  if (u < straight) { out.x = u; out.y = radius; out.tx = 1; out.ty = 0; return out; }
  u -= straight;
  if (u < arc) { const a = u / radius; out.x = straight + radius * Math.sin(a); out.y = radius * Math.cos(a); out.tx = Math.cos(a); out.ty = -Math.sin(a); return out; }
  u -= arc;
  if (u < straight) { out.x = straight - u; out.y = -radius; out.tx = -1; out.ty = 0; return out; }
  u -= straight;
  const a = u / radius; out.x = -radius * Math.sin(a); out.y = -radius * Math.cos(a); out.tx = -Math.cos(a); out.ty = Math.sin(a); return out;
}
export const loopLength = (length: number, radius: number): number => 2 * (Math.max(0.01, length - radius) + Math.PI * radius);

const PITCH = 0.026, SMOKE = 14;

/** One link: a plate along the travel (x) with a hooked cutter standing out of it (y). */
function linkGeometry(): BufferGeometry {
  const plate = new BoxGeometry(0.021, 0.007, 0.017), tooth = new BoxGeometry(0.009, 0.009, 0.012), hook = new BoxGeometry(0.005, 0.005, 0.01);
  tooth.translate(-0.003, 0.007, 0); hook.translate(0.003, 0.011, 0);
  const g = mergeGeometries([plate, tooth, hook])!; plate.dispose(); tooth.dispose(); hook.dispose(); return g;
}
/** a soft round puff */
function puffTexture(): DataTexture {
  const n = 32, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const d = Math.hypot((x + 0.5) / n - 0.5, (y + 0.5) / n - 0.5) * 2, a = Math.max(0, 1 - d), lumps = 0.82 + 0.18 * Math.sin(x * 0.9 + 1.3 * Math.sin(y * 0.7)) * Math.sin(y * 0.8);
    data.set([255, 255, 255, Math.round(255 * a * a * lumps)], (y * n + x) * 4);
  }
  const t = new DataTexture(data, n, n, RGBAFormat); t.magFilter = LinearFilter; t.minFilter = LinearFilter; t.needsUpdate = true; return t;
}

interface Puff { sprite: Sprite; material: SpriteMaterial; age: number; life: number; vel: Vector3 }

export class SawFx {
  private readonly chain: InstancedMesh;
  private readonly smear: Mesh;
  private readonly smearMaterial = new MeshBasicMaterial({ color: 0x2a2826, transparent: true, opacity: 0, depthWrite: false, side: DoubleSide });
  private readonly steel = new MeshStandardMaterial({ color: 0x6d6862, metalness: 0.85, roughness: 0.38 });
  private readonly smoke = new Group();
  private readonly puffs: Puff[] = [];
  private readonly texture = puffTexture();
  private readonly count: number;
  private readonly radius: number;
  private readonly length: number;
  private readonly dir = new Vector3();
  private readonly up = new Vector3();
  private readonly side = new Vector3();
  private offset = 0;
  private emit = 0;
  private drawn = -1;
  private readonly p: LoopPoint = { x: 0, y: 0, tx: 0, ty: 0 };
  private readonly m = new Matrix4();
  private readonly t = new Vector3();
  private readonly o = new Vector3();
  private readonly at = new Vector3();

  /** `saw` is the saw bone (the bar is measured in its space); smoke goes into `world` so that it stays where it was breathed out. */
  constructor(private readonly saw: Object3D, private readonly bar: SawBar, world: Object3D) {
    this.dir.subVectors(bar.tip, bar.base); this.length = this.dir.length(); this.dir.normalize();
    this.side.copy(bar.normal).addScaledVector(this.dir, -bar.normal.dot(this.dir)).normalize(); this.up.crossVectors(this.side, this.dir).normalize();
    this.radius = bar.halfWidth;
    this.count = Math.floor(loopLength(this.length, this.radius) / PITCH);
    this.chain = new InstancedMesh(linkGeometry(), this.steel, this.count); this.chain.instanceMatrix.setUsage(DynamicDrawUsage); this.chain.frustumCulled = false; this.chain.name = 'saw_chain';
    this.smear = new Mesh(this.ribbon(), this.smearMaterial); this.smear.frustumCulled = false; this.smear.visible = false;
    saw.add(this.chain, this.smear);
    for (let i = 0; i < SMOKE; i++) {
      const material = new SpriteMaterial({ map: this.texture, color: 0x8b8f96, transparent: true, opacity: 0, depthWrite: false }), sprite = new Sprite(material);
      sprite.visible = false; this.smoke.add(sprite); this.puffs.push({ sprite, material, age: 1, life: 1, vel: new Vector3() });
    }
    this.smoke.name = 'saw_smoke'; world.add(this.smoke);
    this.place(1);
  }

  /** Stand-ins for the parts that are hidden until the saw runs (the smear of the moving chain, a puff of smoke), for building their shaders before she first revs it. */
  warmParts(): Object3D[] { return [new Mesh(this.smear.geometry, this.smearMaterial), new Sprite(this.puffs[0]!.material)]; }

  /** the parts lit like the rest of the street, so the host can put the fog on them */
  get solids(): Array<MeshStandardMaterial | MeshBasicMaterial> { return [this.steel, this.smearMaterial]; }

  /** a narrow band round the path, just outside the links */
  private ribbon(): BufferGeometry {
    const steps = 96, total = loopLength(this.length, this.radius), pos = new Float32Array((steps + 1) * 2 * 3), index: number[] = [], v = new Vector3(), p = { x: 0, y: 0, tx: 0, ty: 0 };
    for (let i = 0; i <= steps; i++) {
      loopPoint((i / steps) * total, this.length, this.radius, p);
      for (let k = 0; k < 2; k++) {
        const out = k ? 0.013 : -0.003;
        v.copy(this.bar.base).addScaledVector(this.dir, p.x - p.ty * out).addScaledVector(this.up, p.y + p.tx * out).addScaledVector(this.side, k ? 0.004 : 0.012);
        v.toArray(pos, (i * 2 + k) * 3);
      }
      if (i < steps) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setIndex(index); return g;
  }

  private place(stretch: number): void {
    const total = loopLength(this.length, this.radius), step = total / this.count;
    for (let i = 0; i < this.count; i++) {
      const p = loopPoint(this.offset + i * step, this.length, this.radius, this.p);
      // basis: along the travel, outward from the bar, across the bar
      this.t.copy(this.dir).multiplyScalar(p.tx).addScaledVector(this.up, p.ty); this.o.copy(this.dir).multiplyScalar(-p.ty).addScaledVector(this.up, p.tx);
      this.at.copy(this.bar.base).addScaledVector(this.dir, p.x).addScaledVector(this.up, p.y).addScaledVector(this.o, 0.001);
      this.m.makeBasis(this.t, this.o, this.side).scale(this.t.set(stretch, 1, 1)).setPosition(this.at);
      this.chain.setMatrixAt(i, this.m);
    }
    this.chain.instanceMatrix.needsUpdate = true;
  }

  /** `rev` as the hunt gives it; `hidden` while she is not in the world. */
  update(dt: number, rev: number, hidden = false): void {
    this.smoke.visible = !hidden;
    // a real saw's chain rests at idle (the clutch is open) and runs when the throttle opens
    const run = hidden ? 0 : Math.max(0, Math.min(1, (rev - 0.22) / 0.6));
    const speed = run > 0 ? 0.3 + 0.36 * run : 0;                    // slow enough per frame that the eye still reads it travelling forward; the stretch and smear carry the rest
    this.offset = (this.offset + speed * dt) % PITCH;
    const stretch = 1 + 0.55 * run;
    if (speed > 0 || this.drawn !== stretch) { this.place(stretch); this.drawn = stretch; }
    this.smearMaterial.opacity = 0.5 * run * run; this.smear.visible = run > 0.05;
    this.exhaust(dt, hidden ? 0 : rev);
  }

  private exhaust(dt: number, rev: number): void {
    this.emit += dt * (rev > 0.05 ? 3 + 14 * rev : 0);
    for (const puff of this.puffs) {
      if (puff.age < puff.life) {
        puff.age += dt; const u = puff.age / puff.life;
        puff.sprite.position.addScaledVector(puff.vel, dt); puff.vel.multiplyScalar(Math.exp(-1.6 * dt)); puff.vel.y += 0.12 * dt;
        puff.sprite.scale.setScalar(0.06 + 0.34 * u); puff.material.opacity = 0.2 * Math.sin(Math.PI * Math.min(1, u * 1.15)); puff.sprite.visible = u < 1;
      } else if (this.emit >= 1) {
        this.emit -= 1;
        this.saw.updateWorldMatrix(true, false);
        puff.sprite.position.copy(this.bar.base).addScaledVector(this.dir, -0.12).addScaledVector(this.side, -0.07).addScaledVector(this.up, 0.03).applyMatrix4(this.saw.matrixWorld);
        this.smoke.worldToLocal(puff.sprite.position);
        const n = this.drawn + puff.sprite.position.x * 91.7 + this.offset * 4000;   // cheap, repeatable scatter
        puff.vel.set(Math.sin(n) * 0.18, 0.16 + 0.1 * Math.cos(n * 1.7), Math.cos(n) * 0.18);
        puff.age = 0; puff.life = 0.7 + 0.5 * Math.abs(Math.sin(n * 2.3)); puff.material.opacity = 0; puff.sprite.visible = true;
      }
    }
    this.emit = Math.min(this.emit, 2);
  }

  dispose(): void {
    this.saw.remove(this.chain, this.smear); this.smoke.parent?.remove(this.smoke);
    this.chain.geometry.dispose(); this.smear.geometry.dispose(); this.steel.dispose(); this.smearMaterial.dispose(); this.texture.dispose();
    for (const p of this.puffs) p.material.dispose();
  }
}

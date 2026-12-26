import { AdditiveBlending, CanvasTexture, Color, Group, PointLight, Sprite, SpriteMaterial, SRGBColorSpace, Vector3, type Object3D, type Texture } from 'three';

/**
 * The revolver's muzzle flash and what it leaves behind (docs/EXPANSION/GUN_PLAN.md, "Recoil and flash").
 *
 * What a .38 snub-nosed revolver's flash looks like, from slow-motion footage and police low-light training material: a short barrel burns less of
 * the powder inside it, so a 2-inch revolver throws a big flash for its size, an orange-yellow ball with a few ragged tongues out of the muzzle and a
 * thin sheet of flame sideways out of the gap between the cylinder and the barrel (the cylinder gap, which every revolver has). It is over in a
 * millisecond or two, so a game shows it for one frame. In the dark it lights the room for that instant, so walls and whoever is there appear and are
 * gone; then the shooter's dark-adapted eyes have been set back, and a blot of the flash hangs where it was ("the muzzle flash will destroy your
 * night vision": the low-light chapters of police firearms training, and the plan's 1.5 to 3 s).
 *
 * Three parts:
 *  - `makeFlashTextures`: the flash's shape, drawn once on a canvas (a hot core, a soft orange ball and five to seven tongues; three variants turned
 *    at random each shot, so no two look alike);
 *  - `ViewFlash`: the flash on the first-person gun (src/gun/GunView.ts), at the muzzle and the cylinder gap, drawn with the hands;
 *  - `WorldFlash`: the light it throws into the world for that frame, the flash on the third-person figure's gun, and the eyes' after-effects
 *    (the exposure set back, the afterimage) handed to the renderer (core/Renderer.ts `flash`).
 */

/** Three variants of the flash's shape (white-yellow core, orange ball, ragged tongues). */
export function makeFlashTextures(n = 3, seed = 7): Texture[] {
  const out: Texture[] = []; let a = seed >>> 0; const rnd = (): number => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
  for (let k = 0; k < n; k++) {
    const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d')!; const c = S / 2;
    g.globalCompositeOperation = 'lighter';
    // the tongues: tapered wedges of flame out from the middle
    const tongues = 5 + Math.floor(rnd() * 3);
    for (let i = 0; i < tongues; i++) {
      const ang = (i / tongues) * Math.PI * 2 + rnd() * 0.6, len = S * (0.28 + rnd() * 0.2), w = 0.16 + rnd() * 0.12;
      const grad = g.createRadialGradient(c, c, 0, c, c, len); grad.addColorStop(0, 'rgba(255,240,200,0.9)'); grad.addColorStop(0.45, 'rgba(255,150,50,0.55)'); grad.addColorStop(1, 'rgba(160,50,10,0)');
      g.fillStyle = grad; g.beginPath(); g.moveTo(c + Math.cos(ang - w) * S * 0.05, c + Math.sin(ang - w) * S * 0.05);
      g.lineTo(c + Math.cos(ang) * len, c + Math.sin(ang) * len); g.lineTo(c + Math.cos(ang + w) * S * 0.05, c + Math.sin(ang + w) * S * 0.05); g.closePath(); g.fill();
    }
    // the ball and the core
    const ball = g.createRadialGradient(c, c, 0, c, c, S * 0.3); ball.addColorStop(0, 'rgba(255,250,235,1)'); ball.addColorStop(0.25, 'rgba(255,210,120,0.9)'); ball.addColorStop(0.6, 'rgba(240,110,30,0.35)'); ball.addColorStop(1, 'rgba(120,30,5,0)');
    g.fillStyle = ball; g.fillRect(0, 0, S, S);
    const t = new CanvasTexture(cv); t.colorSpace = SRGBColorSpace; out.push(t);
  }
  return out;
}

const flashMaterial = (map: Texture, gain: number): SpriteMaterial => {
  const m = new SpriteMaterial({ map, blending: AdditiveBlending, depthWrite: false, transparent: true, fog: false, toneMapped: false });
  m.color.setScalar(gain); return m;
};

/** Sizes (m) and how bright (HDR multiplier, so the bloom catches it) the flash is drawn. */
export const FLASH = {
  /** the ball out of the muzzle, and how far in front of it its middle is */ size: 0.15, ahead: 0.035,
  /** the sideways sheet at the cylinder gap, each side */ gap: 0.035,
  /** drawn brightness (HDR) */ gain: 9,
  /** the light it throws into the world for that frame: candela-like intensity, reach (m) */ light: 320, reach: 14,
  /** the light on the hands in the view */ handLight: 5, handReach: 0.7,
  /** after-effects in the dark: EV the exposure is set back at most, how fast it comes back (s, time constant) */ dip: 1.4, dipTau: 0.85,
  /** the afterimage lasts this long in full dark (s), half as long with the torch on or under street lights; how strong at most */ after: 3, afterMin: 1.5, afterK: 1,
};

/** The flash on the first-person gun: a ball at the muzzle and two thin sheets at the cylinder gap, plus the light it throws on the hands. */
export class ViewFlash {
  readonly group = new Group();
  private readonly core: Sprite; private readonly sideL: Sprite; private readonly sideR: Sprite; private readonly light: PointLight;
  private readonly maps: Texture[]; private last = 0; private n = 0;
  constructor(muzzle: Vector3, bore: Vector3, gap: Vector3, maps: Texture[] = makeFlashTextures()) {
    this.maps = maps; const F = FLASH;
    this.core = new Sprite(flashMaterial(maps[0]!, F.gain)); this.core.scale.setScalar(F.size); this.core.position.copy(muzzle).addScaledVector(bore, F.ahead);
    this.sideL = new Sprite(flashMaterial(maps[1 % maps.length]!, F.gain * 0.7)); this.sideL.scale.set(F.gap, F.gap * 0.5, 1); this.sideL.position.copy(gap).add(new Vector3(-0.018, 0, 0));
    this.sideR = new Sprite(flashMaterial(maps[2 % maps.length]!, F.gain * 0.7)); this.sideR.scale.set(F.gap, F.gap * 0.5, 1); this.sideR.position.copy(gap).add(new Vector3(0.018, 0, 0));
    this.light = new PointLight(new Color(1, 0.72, 0.42), 0, F.handReach, 2); this.light.position.copy(this.core.position);
    for (const s of [this.core, this.sideL, this.sideR]) { s.renderOrder = 20; s.frustumCulled = false; s.visible = false; }
    this.group.add(this.core, this.sideL, this.sideR, this.light);
  }
  /** `k` 0..1 how bright this frame (GunPose.flash); a new flash picks a new shape and turn */
  show(k: number): void {
    if (k > 0.99 && this.last <= 0.99) {
      this.n++; const m = this.core.material; m.map = this.maps[this.n % this.maps.length]!; m.rotation = (this.n * 2.399) % (Math.PI * 2);
      this.core.scale.setScalar(FLASH.size * (0.85 + 0.3 * ((this.n * 0.618) % 1)));
    }
    this.last = k; const on = k > 0;
    this.core.visible = this.sideL.visible = this.sideR.visible = on;
    this.core.material.opacity = k; this.sideL.material.opacity = this.sideR.material.opacity = k;
    this.light.intensity = FLASH.handLight * k;
  }
}

/**
 * The flash in the world: one point light (made with the gun, kept at 0 so the scene's shaders are built once with it), a sprite for the
 * third-person figure's gun, and the after-effects handed to the renderer each frame.
 */
export class WorldFlash {
  readonly light = new PointLight(new Color(1, 0.74, 0.46), 0, FLASH.reach, 2);
  readonly sprite: Sprite;
  private frame = 9; private since = Infinity; private darkK = 0; private dur = FLASH.after;
  /** where the afterimage sits on the screen (0..1) */ private sx = 0.5; private sy = 0.5;
  constructor(scene: Object3D, maps: Texture[] = makeFlashTextures(3, 19)) {
    this.sprite = new Sprite(flashMaterial(maps[0]!, FLASH.gain)); this.sprite.scale.setScalar(FLASH.size * 2.2); this.sprite.visible = false; this.sprite.frustumCulled = false; this.sprite.renderOrder = 20;
    scene.add(this.light, this.sprite);
  }
  /**
   * A shot. `at`: the muzzle in the world; `screen`: where the flash is on the screen (0..1 across, up); `dark`: 0 daylight .. 1 dark-adapted
   * (night, no torch, no street light); `third`: the figure's gun is what is seen, so the world sprite is drawn.
   */
  fire(at: Vector3, screen: { x: number; y: number }, dark: number, third: boolean): void {
    this.light.position.copy(at); this.sprite.position.copy(at); this.sprite.visible = third; this.sprite.material.rotation = Math.random() * Math.PI * 2;
    this.frame = 0; this.since = 0; this.darkK = Math.max(0, Math.min(1, dark)); this.sx = screen.x; this.sy = screen.y;
    this.dur = FLASH.afterMin + (FLASH.after - FLASH.afterMin) * this.darkK;
  }
  /** Each rendered frame: the light for the shot's frame and (faintly) the next, then the after-effects into `out` (Renderer.flash). */
  update(dt: number, out: { dip: number; after: number; x: number; y: number }): void {
    const k = this.frame === 0 ? 1 : this.frame === 1 ? 0.25 : 0;
    this.light.intensity = FLASH.light * k; this.sprite.material.opacity = k; if (k <= 0) this.sprite.visible = false;
    if (this.frame < 9) this.frame++;
    if (this.since === Infinity) { out.dip = 0; out.after = 0; return; }
    // not on the flash's own frame (the flash is seen bright); then set back, recovering
    const t = this.since - 0.03; this.since += dt;
    out.dip = t <= 0 ? 0 : FLASH.dip * this.darkK * Math.exp(-t / FLASH.dipTau);
    const u = t <= 0 ? 0 : Math.max(0, 1 - t / this.dur); out.after = FLASH.afterK * (0.35 + 0.65 * this.darkK) * u * Math.sqrt(u);
    out.x = this.sx; out.y = this.sy;
    if (t > Math.max(this.dur, 5 * FLASH.dipTau)) { this.since = Infinity; out.dip = out.after = 0; }
  }
}

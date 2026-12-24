import { Vector3, type Camera, type DirectionalLight, type SpotLight, type Texture } from 'three';
import { ENV_PRESETS, type EnvironmentPreset, type EnvPresetName } from './Presets';
import { LightSlots } from './LightSlots';
import { QUALITY, coneCos, makeLight, type AtmoLight, type AtmoLightInit, type AtmoQuality, type QualityProfile } from './types';
import { ZONE_DEFAULT, ZoneField, type ZoneParams, type ZoneRegion } from './Zones';
import { ATMO_LIGHTS, ATMO_VOLS, atmoUniforms } from './uniforms';

/**
 * Softening radius (m) of the torch's haze near the lens. The camera sits 0.4 m behind the torch and looks along its beam, so with the haze brightest at the lens (core 0.4) what you see is the first
 * few metres of the cone end-on: a flat pale disc in front of you. With the core at this size the haze is even over the near field instead, and the beam reads as air lit ahead of you.
 */
export const FLASH_CORE = 2.5;
/**
 * How strongly the torch's own haze scatters (it is multiplied by the environment's `flashScatter`). At 1.8 the haze in the first metres of the cone was bright enough to hit the lens pass's ceiling, so it came out as
 * a flat pale disc with an edge (measured: the disc did not change when scatter went up to 4.5, and did not go away until scatter fell below ~1). At 1.0 the haze keeps its gradient: brightest where the beam is
 * densest, fading to the sides and into the distance, and the lit road under it still reads as a pool of light.
 */
export const FLASH_SCATTER = 1.0;

export interface AtmoEvent {
  id: string; x: number; z: number; radius: number;
  /** extinction multiplier at the core of the event */
  gain: number; y?: number; height?: number; params?: Partial<ZoneParams>;
  fadeIn: number; hold: number; fadeOut: number;
}
interface RunningEvent { e: AtmoEvent; region: ZoneRegion; t: number }

/**
 * The atmosphere of the world: light registry (any number, streamed in and out by tag), zone field, preset, quality, and the per-frame packing of the
 * shared uniforms. It owns NO GL objects: the ray-march pass (Volumetrics) and the dust motes (Dust) read `atmoUniforms`.
 */
export class AtmosphereSystem {
  readonly zones = new ZoneField();
  readonly lights = new Set<AtmoLight>();
  /** Zone parameters at the camera this frame (smooth). */
  readonly zone: ZoneParams = { ...ZONE_DEFAULT };
  quality: AtmoQuality = 'high';
  preset: EnvironmentPreset = ENV_PRESETS.dusk;
  /** The flashlight as an atmosphere light (slot 0). Pose and colour are copied from its SpotLight every frame. */
  readonly flash: AtmoLight = makeLight({ kind: 'spot', position: new Vector3(), scatter: FLASH_SCATTER, phaseG: 0.5, backFill: 0.5, spill: 0.022, spillAngle: 0.72, dust: 1.0, coreRadius: FLASH_CORE, tag: 'flashlight' });
  /** Scene-pass height in pixels (overscanned), set by the renderer; used to size the dust motes. */
  viewHeightPx = 1080;
  private spot: SpotLight | null = null;
  private sun: DirectionalLight | null = null;
  private readonly slots = new LightSlots(ATMO_LIGHTS - 1);
  private readonly tmpA = new Vector3(); private readonly tmpB = new Vector3(); private readonly camPos = new Vector3();
  private readonly events: RunningEvent[] = [];
  spotShadowTex: Texture | null = null; sunShadowTex: Texture | null = null;
  stats = { lights: 0, liveLocal: 0, volumes: 0, spotShadow: false, sunShadow: false, sunStrength: 0 };

  get profile(): QualityProfile { return QUALITY[this.quality]; }
  setQuality(q: AtmoQuality): void { this.quality = q; }
  setPreset(name: EnvPresetName): EnvironmentPreset { return this.usePreset(ENV_PRESETS[name]); }
  /** Use any preset object (a blend of two, for the day / night cycle). */
  usePreset(p: EnvironmentPreset): EnvironmentPreset { this.preset = p; atmoUniforms.uTyndall.value = p.tyndall; return p; }

  bindFlashlight(spot: SpotLight): void { this.spot = spot; }
  bindKeyLight(sun: DirectionalLight): void { this.sun = sun; }

  addLight(init: AtmoLightInit): AtmoLight { const l = makeLight(init); this.lights.add(l); return l; }
  removeLight(l: AtmoLight): boolean { return this.lights.delete(l); }
  /** Remove every light registered with this tag (a streaming chunk being disposed). Returns the number removed. */
  removeByTag(tag: string): number { let n = 0; for (const l of [...this.lights]) if (l.tag === tag) { this.lights.delete(l); n++; } return n; }

  /** A scripted dense-atmosphere moment: fades a fog pocket (and optional scatter parameters) in, holds, fades out, then removes itself. */
  pushEvent(e: AtmoEvent): void {
    const region = this.zones.add({ id: `event:${e.id}`, shape: { kind: 'circle', x: e.x, z: e.z, r: e.radius, feather: e.radius * 0.6 }, fog: { gain: e.gain, y: e.y ?? 1.5, height: e.height ?? 4 }, params: e.params, strength: 0, tag: 'event' });
    this.events.push({ e, region, t: 0 });
  }
  clearEvents(): void { for (const r of this.events) this.zones.remove(r.region.id); this.events.length = 0; }

  /** True when the ray-march has anything to show; the renderer skips the pass otherwise. */
  get volumetricsActive(): boolean {
    if (this.quality === 'off') return false;
    return this.flash.weight > 0.01 || this.stats.sunStrength > 0.01 || this.stats.liveLocal > 0 || atmoUniforms.uShadowCfg.value.y > 0.5;
  }

  /** `snap`: settle instantly (no light fades, events frozen where they are) - used for deterministic stills. */
  update(camera: Camera, dt: number, time: number, snap = false): void {
    const U = atmoUniforms; const prof = this.profile; const pre = this.preset;
    camera.getWorldPosition(this.camPos); const cp = this.camPos;
    for (let i = this.events.length - 1; i >= 0; i--) {
      const r = this.events[i]!; if (!snap) r.t += dt; const { fadeIn, hold, fadeOut } = r.e;
      r.region.strength = r.t < fadeIn ? r.t / Math.max(fadeIn, 1e-3) : r.t < fadeIn + hold ? 1 : Math.max(0, 1 - (r.t - fadeIn - hold) / Math.max(fadeOut, 1e-3));
      if (r.t >= fadeIn + hold + fadeOut) { this.zones.remove(r.region.id); this.events.splice(i, 1); }
    }
    this.zones.sample(cp.x, cp.z, this.zone);
    // ---- medium
    const off = this.quality === 'off';                      // `off` reproduces the approved look exactly: uniform fog, no zones, no patches
    U.uAtmoBase.value.set(1, off ? 0 : this.zone.noise, 0.07, 0.35);
    U.uAtmoDrift.value.set(time * 0.35 * 0.07, 0, time * 0.12 * 0.07);
    U.uDustAmount.value = this.zone.dust * pre.dust; U.uTyndall.value = pre.tyndall;
    const vols = off ? [] : this.zones.volumesNear(cp.x, cp.z, ATMO_VOLS);
    for (let i = 0; i < ATMO_VOLS; i++) {
      const v = vols[i]; const A = U.uAtmoVolA.value[i]!, B = U.uAtmoVolB.value[i]!, C = U.uAtmoVolC.value[i]!;
      if (!v) { C.set(0, 0, 0, 0); continue; }
      A.set(v.cx, v.cy, v.cz, v.shape); B.set(v.hx, v.hy, v.hz, Math.max(v.feather, 0.01)); C.set(v.gain, 0, 0, 0);
    }
    this.stats.volumes = vols.length;
    // ---- flashlight (slot 0)
    const f = this.flash; const sp = this.spot;
    if (sp) {
      sp.getWorldPosition(f.position); sp.target.getWorldPosition(this.tmpA); f.direction.copy(this.tmpA).sub(f.position).normalize();
      f.color.copy(sp.color); f.intensity = sp.intensity; f.outerAngle = sp.angle; f.innerAngle = sp.angle * (1 - sp.penumbra); f.decay = sp.decay; f.range = Math.min(sp.distance || 28, 28);
      f.spillAngle = Math.min(sp.angle * 2.1, 1.1);
      f.weight = sp.visible ? 1 : 0;
    }
    this.pack(0, f, f.weight, this.zone.scatter * pre.scatter * pre.flashScatter);
    // ---- local lights
    this.slots.update(this.lights, cp, dt, prof.localLights, snap ? 0 : 0.4);
    let live = 0;
    for (let i = 0; i < ATMO_LIGHTS - 1; i++) {
      const s = this.slots.slots[i]!;
      if (s.light && s.fade > 0 && i < prof.localLights) { this.pack(i + 1, s.light, s.fade, this.zone.scatter * pre.scatter); live++; }
      else U.uLC.value[i + 1]!.set(0, 0, 0, 0);
    }
    this.stats.lights = this.lights.size; this.stats.liveLocal = live;
    let count = f.weight > 0.01 ? 1 : 0; for (let i = ATMO_LIGHTS - 1; i >= 1; i--) if (U.uLC.value[i]!.w > 0) { count = Math.max(count, i + 1); break; }
    U.uLightCount.value = count;
    // ---- key light + shadow maps
    const sun = this.sun;
    if (sun) {
      this.tmpB.copy(sun.position).sub(sun.target.position).normalize(); U.uSunDir.value.copy(this.tmpB);
      const strength = pre.shaft * this.zone.shafts * (sun.castShadow && prof.sunShadow ? 1 : 0);
      const k = sun.intensity * strength; U.uSunCol.value.set(sun.color.r * k, sun.color.g * k, sun.color.b * k, pre.shaftG);
      this.stats.sunStrength = strength;
      const sm = sun.shadow.map?.depthTexture ?? null; this.sunShadowTex = sm;
      U.uSunMat.value.copy(sun.shadow.matrix);
      U.uShadowCfg.value.y = sm && strength > 0.001 ? 1 : 0; this.stats.sunShadow = U.uShadowCfg.value.y > 0.5;
    } else { U.uSunCol.value.set(0, 0, 0, 0.6); U.uShadowCfg.value.y = 0; this.stats.sunStrength = 0; }
    if (sp) {
      const sm = sp.shadow.map?.depthTexture ?? null; this.spotShadowTex = sm;
      U.uSpotMat.value.copy(sp.shadow.matrix);
      U.uShadowCfg.value.x = sm && sp.castShadow && sp.visible && prof.flashShadow ? 1 : 0; this.stats.spotShadow = U.uShadowCfg.value.x > 0.5;
    }
  }

  private pack(i: number, l: AtmoLight, fade: number, scatterMul: number): void {
    const U = atmoUniforms; const { cosOuter, invCone } = coneCos(l); const k = l.intensity * l.scatter * scatterMul;
    U.uLP.value[i]!.set(l.position.x, l.position.y, l.position.z, l.range);
    U.uLD.value[i]!.set(l.direction.x, l.direction.y, l.direction.z, cosOuter);
    U.uLC.value[i]!.set(l.color.r * k, l.color.g * k, l.color.b * k, l.enabled ? fade * l.weight : 0);
    U.uLK.value[i]!.set(invCone, l.phaseG, l.decay, l.coreRadius);
    U.uLS.value[i]!.set(l.spill, l.spill > 0 ? Math.cos(l.spillAngle) : -2, l.backFill, l.dust);
  }
}

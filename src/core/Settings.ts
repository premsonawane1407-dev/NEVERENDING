/**
 * Typed, versioned, hand-validated settings (DECISIONS §3). One schema for every player-facing option so later
 * phases only READ it. Unknown/invalid stored values fall back to defaults field by field — never throws.
 */
export type GraphicsPreset = 'low' | 'medium' | 'high' | 'custom';
export type ShadowQuality = 'off' | 'low' | 'medium' | 'high';
export type TextureQuality = 'low' | 'high';
export type FogQuality = 'low' | 'medium' | 'high';
export type Antialiasing = 'off' | 'msaa4';
/** Volumetric light / dust quality (atmosphere/types.ts QUALITY). */
export type AtmosphereQuality = 'off' | 'low' | 'medium' | 'high';
export type CameraPreset = 'documentary' | 'bodycam';
/** Where you see your own character from: through their eyes, or over their shoulder. */
export type ViewMode = 'first' | 'third';
/** How hard the Huntress is to get away from (the numbers: hunt/difficulty.ts). */
export type Difficulty = 'easy' | 'normal' | 'difficult' | 'extreme';
export interface PlaySettings { /** who you play (player/protagonists.ts) */ protagonist: string; /** the last difficulty chosen at New Game */ difficulty: Difficulty; /** who hunts you in New Game, chosen in the Antagonists studio (hunt/hollow.ts) */ antagonist: 'huntress' | 'hollow' }

export interface GraphicsSettings {
  preset: GraphicsPreset;
  /** Fraction of native resolution (0.5–1). */
  renderScale: number;
  shadowQuality: ShadowQuality;
  /** low = 512 px texture tier, high = 1k tier. */
  textureQuality: TextureQuality;
  /** Scales all camera/lens effects, 0–100 (0 = lens pass only tone-maps). */
  postProcessIntensity: number;
  fogQuality: FogQuality;
  /** Localised volumetric light, Tyndall scatter and lit dust. `off` = the legacy fake flashlight cone and motes. */
  atmosphere: AtmosphereQuality;
  /** Multiplier on creature LOD switch distances (0.5–2). */
  creatureLodDistance: number;
  antialiasing: Antialiasing;
}
/** Camera-comfort controls (Phase 2): per-source strength 0–100 % of the designed amount, plus a master and a reduce-motion preset. */
export interface MotionSettings {
  master: number;
  /** Walk/sprint head bob. */
  bob: number;
  /** Lateral weight-shift sway and forward/back lean. */
  sway: number;
  /** Roll tilt (turn lean, step roll). Always additionally capped by an absolute limit in degrees. */
  roll: number;
  breathing: number;
  /** Landings, curb steps, bumps against obstacles. */
  impacts: number;
  /** Strongly reduces bob/roll, removes sway and the sprint lens modulation (accessibility). */
  reduceMotion: boolean;
}
/** The fish-eye slider's top (% of the default Bodycam curve). Past this the frame has to be rendered over 3x larger to fill the corners. */
export const FISHEYE_MAX = 150;
export interface CameraSettings {
  view: ViewMode;
  preset: CameraPreset;
  motion: MotionSettings;
  /** Camera-effect intensity, 0–100 %. */
  intensity: number;
  circularMask: boolean;
  letterbox: boolean;
  /** Bodycam fish-eye curve, % of the matched look (100 = the default curve, 0 = a straight lens, max FISHEYE_MAX). Older saves have none: 100. */
  fisheye?: number;
  /** Original-design timestamp / REC overlay. Off by default. */
  timestampOverlay: boolean;
}
export interface AccessibilitySettings { reducedFlashing: boolean; /** what is said, shown as text */ captions: boolean }
/** Loudness, 0-100 %: the master, the menu / interface sounds, and the ambience (wind, lamp hum, room tone). */
export interface AudioSettings { master: number; ui: number; ambience: number; /** the score (src/audio/Music.ts) */ music: number }
export interface Settings {
  version: 1;
  graphics: GraphicsSettings;
  camera: CameraSettings;
  accessibility: AccessibilitySettings;
  audio: AudioSettings;
  play: PlaySettings;
}

export const SETTINGS_KEY = 'neverending.settings';

/** Preset bundles. "custom" is what the player gets after touching an individual option. */
export const GRAPHICS_PRESETS: Record<Exclude<GraphicsPreset, 'custom'>, Omit<GraphicsSettings, 'preset' | 'postProcessIntensity'>> = {
  low:    { renderScale: 0.7,  shadowQuality: 'off',    textureQuality: 'low',  fogQuality: 'low',    atmosphere: 'low',    creatureLodDistance: 0.7, antialiasing: 'off' },
  medium: { renderScale: 0.85, shadowQuality: 'low',    textureQuality: 'high', fogQuality: 'medium', atmosphere: 'medium', creatureLodDistance: 1.0, antialiasing: 'off' },
  high:   { renderScale: 1.0,  shadowQuality: 'high',   textureQuality: 'high', fogQuality: 'high',   atmosphere: 'high',   creatureLodDistance: 1.3, antialiasing: 'msaa4' },
};

export function defaultSettings(): Settings {
  return {
    version: 1,
    graphics: { preset: 'high', postProcessIntensity: 100, ...GRAPHICS_PRESETS.high },
    camera: { view: 'first', preset: 'documentary', motion: { master: 100, bob: 100, sway: 100, roll: 100, breathing: 100, impacts: 100, reduceMotion: false }, intensity: 60, circularMask: false, letterbox: false, fisheye: 100, timestampOverlay: false },
    accessibility: { reducedFlashing: false, captions: true },
    audio: { master: 90, ui: 85, ambience: 80, music: 70 },   // measured balance: a choice peaks about -9 dBFS, the street sits about -33 dBFS RMS
    play: { protagonist: 'survivor', difficulty: 'normal', antagonist: 'huntress' },
  };
}

export function applyGraphicsPreset(g: GraphicsSettings, preset: Exclude<GraphicsPreset, 'custom'>): GraphicsSettings {
  return { ...g, ...GRAPHICS_PRESETS[preset], preset };
}

const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback);
const num = (v: unknown, lo: number, hi: number, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
const obj = (v: unknown): Record<string, unknown> => (v !== null && typeof v === 'object' ? (v as Record<string, unknown>) : {});

/** Validates arbitrary parsed JSON into a complete Settings object (clamping numbers, defaulting the rest). */
export function validateSettings(raw: unknown): Settings {
  const d = defaultSettings();
  const r = obj(raw);
  const g = obj(r['graphics']);
  const c = obj(r['camera']);
  const a = obj(r['accessibility']);
  const au = obj(r['audio']);
  const pl = obj(r['play']);
  return {
    version: 1,
    graphics: {
      preset: oneOf(g['preset'], ['low', 'medium', 'high', 'custom'] as const, d.graphics.preset),
      renderScale: num(g['renderScale'], 0.5, 1, d.graphics.renderScale),
      shadowQuality: oneOf(g['shadowQuality'], ['off', 'low', 'medium', 'high'] as const, d.graphics.shadowQuality),
      textureQuality: oneOf(g['textureQuality'], ['low', 'high'] as const, d.graphics.textureQuality),
      postProcessIntensity: num(g['postProcessIntensity'], 0, 100, d.graphics.postProcessIntensity),
      fogQuality: oneOf(g['fogQuality'], ['low', 'medium', 'high'] as const, d.graphics.fogQuality),
      atmosphere: oneOf(g['atmosphere'], ['off', 'low', 'medium', 'high'] as const, d.graphics.atmosphere),
      creatureLodDistance: num(g['creatureLodDistance'], 0.5, 2, d.graphics.creatureLodDistance),
      antialiasing: oneOf(g['antialiasing'], ['off', 'msaa4'] as const, d.graphics.antialiasing),
    },
    camera: {
      view: oneOf(c['view'], ['first', 'third'] as const, d.camera.view),
      preset: oneOf(c['preset'], ['documentary', 'bodycam'] as const, d.camera.preset),
      motion: (() => { const m = obj(c['motion']); const dm = d.camera.motion; return { master: num(m['master'], 0, 100, dm.master), bob: num(m['bob'], 0, 100, dm.bob), sway: num(m['sway'], 0, 100, dm.sway), roll: num(m['roll'], 0, 100, dm.roll), breathing: num(m['breathing'], 0, 100, dm.breathing), impacts: num(m['impacts'], 0, 100, dm.impacts), reduceMotion: bool(m['reduceMotion'], dm.reduceMotion) }; })(),
      intensity: num(c['intensity'], 0, 100, d.camera.intensity),
      circularMask: bool(c['circularMask'], d.camera.circularMask),
      letterbox: bool(c['letterbox'], d.camera.letterbox),
      fisheye: Math.round(num(c['fisheye'], 0, FISHEYE_MAX, 100)),
      timestampOverlay: bool(c['timestampOverlay'], d.camera.timestampOverlay),
    },
    accessibility: { reducedFlashing: bool(a['reducedFlashing'], d.accessibility.reducedFlashing), captions: bool(a['captions'], d.accessibility.captions) },
    audio: { master: num(au['master'], 0, 100, d.audio.master), ui: num(au['ui'], 0, 100, d.audio.ui), ambience: num(au['ambience'], 0, 100, d.audio.ambience), music: num(au['music'], 0, 100, d.audio.music) },
    play: { protagonist: typeof pl['protagonist'] === 'string' ? pl['protagonist'] : d.play.protagonist, difficulty: oneOf(pl['difficulty'], ['easy', 'normal', 'difficult', 'extreme'] as const, d.play.difficulty), antagonist: oneOf(pl['antagonist'], ['huntress', 'hollow'] as const, d.play.antagonist) },
  };
}

export interface KeyValueStorage { getItem(k: string): string | null; setItem(k: string, v: string): void }

export function loadSettings(storage: KeyValueStorage | null): Settings {
  if (!storage) return defaultSettings();
  try {
    const s = storage.getItem(SETTINGS_KEY);
    return s ? validateSettings(JSON.parse(s)) : defaultSettings();
  } catch {
    return defaultSettings();
  }
}
export function saveSettings(storage: KeyValueStorage | null, s: Settings): void {
  try { storage?.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* quota/private mode: settings simply don't persist */ }
}

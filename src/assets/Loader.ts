import { CanvasTexture, DataTexture, EquirectangularReflectionMapping, FloatType, LinearMipmapLinearFilter, PMREMGenerator, RepeatWrapping, SRGBColorSpace, type Group, type Texture, type WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { TextureQuality } from '../core/Settings';

const BASE = import.meta.env.BASE_URL;

/** Loads processed assets (KTX2 textures, meshopt GLBs, HDR environment). Counts everything it loads for the report. */
export class AssetLoader {
  readonly ktx2: KTX2Loader;
  private readonly gltf: GLTFLoader;
  private readonly cache = new Map<string, Promise<Texture>>();
  bytesRequested = 0;
  constructor(private readonly renderer: WebGLRenderer) {
    this.ktx2 = new KTX2Loader().setTranscoderPath(`${BASE}basis/`).detectSupport(renderer);
    this.gltf = new GLTFLoader().setKTX2Loader(this.ktx2).setMeshoptDecoder(MeshoptDecoder);
  }

  /** Surface texture from the processed set: tex/<material>/<map>_<tier>.ktx2 */
  surfaceTexture(material: string, map: 'color' | 'normal' | 'rough' | 'ao', quality: TextureQuality): Promise<Texture> {
    const url = `${BASE}assets/tex/${material}/${map}_${quality === 'low' ? '512' : '1k'}.ktx2`;
    let p = this.cache.get(url);
    if (!p) {
      p = this.ktx2.loadAsync(url).then((t) => {
        t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
        t.minFilter = LinearMipmapLinearFilter;
        if (map === 'color') t.colorSpace = SRGBColorSpace;
        return t;
      });
      this.cache.set(url, p);
    }
    return p;
  }

  /** A baked character (assets/characters/<name>.glb, see tools/characters/retopo.mjs). */
  character(name: string): Promise<Group> { return this.gltf.loadAsync(`${BASE}assets/characters/${name}.glb`).then((g) => g.scene); }
  model(name: string): Promise<Group> { return this.gltf.loadAsync(`${BASE}assets/models/${name}.glb`).then((g) => g.scene); }

  /** HDR environment -> prefiltered PMREM (lighting only; never drawn as a backdrop). */
  async environment(name: string, grade: { saturation: number; tint: [number, number, number]; gain: number } = { saturation: 0.28, tint: [0.93, 0.98, 1.07], gain: 1 }): Promise<Texture> {
    const hdr = (await new HDRLoader().setDataType(FloatType).loadAsync(`${BASE}assets/env/${name}.hdr`)) as DataTexture;
    // The source HDRI is a warm sunset capture. ART_DIRECTION wants a COLD overcast sky with warmth only at the lamps, so the
    // lighting/reflection environment is desaturated and cooled here, once, before prefiltering.
    const d = hdr.image.data as Float32Array;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i] as number, g = d[i + 1] as number, b = d[i + 2] as number; const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      d[i] = (y + (r - y) * grade.saturation) * grade.tint[0] * grade.gain; d[i + 1] = (y + (g - y) * grade.saturation) * grade.tint[1] * grade.gain; d[i + 2] = (y + (b - y) * grade.saturation) * grade.tint[2] * grade.gain;
    }
    hdr.needsUpdate = true;
    hdr.mapping = EquirectangularReflectionMapping;
    const pm = new PMREMGenerator(this.renderer);
    const env = pm.fromEquirectangular(hdr).texture;
    hdr.dispose(); pm.dispose();
    return env;
  }
}

/** Small helper for generated textures (window interiors, light pools, silhouettes). */
export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true): CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d') as CanvasRenderingContext2D, w, h);
  const t = new CanvasTexture(c); if (srgb) t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

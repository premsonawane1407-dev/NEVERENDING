/**
 * Pieces cut out of the downloaded prop models (street_props.glb = a pack of bins, a dumpster, cones, a barrier, bags, boxes, a bench and a hydrant; basketball_hoop.glb).
 * Pure data, no three.js: LotDress decides where pieces go and what they block, StreetPack turns the same names into instanced meshes.
 * Pieces keep the model's own scale (metres). A piece's front faces +z like every other prop (`yaw` turns the model's own front onto +z).
 */
import type { PropKind } from '../world/Yard';

export type PackPiece = 'bin_green' | 'bin_blue' | 'bin_orange' | 'bin_red' | 'bin_yellow' | 'hydrant' | 'hoop' | 'dumpster' | 'cone' | 'barrier' | 'bag' | 'box' | 'bench';

export interface PackSpec {
  /** which file in public/assets/models */ source: 'street_props' | 'basketball_hoop';
  /** node names in that file (a piece is a set of nodes: body + lid + wheels ...) */ nodes: string[];
  /** rotation about y applied to the model so its front faces +z */ yaw: number;
  /** 'bbox': centred on its footprint; 'origin': the model's own origin stays the pivot (the hoop's pole base) */ anchor: 'bbox' | 'origin';
  /** what the player bumps into: circle radius, or box half extents (local), or nothing */ solid: { r: number } | { hx: number; hz: number } | null;
}

/** Node names are those of the ingested files (tools/city/nodes.mjs lists them). */
export const PACK: Record<PackPiece, PackSpec> = {
  bin_orange: { source: 'street_props', nodes: ['Object_4', 'Object_6', 'Object_8', 'Object_10'], yaw: -Math.PI / 2, anchor: 'bbox', solid: { r: 0.32 } },
  bin_red: { source: 'street_props', nodes: ['Object_12', 'Object_14', 'Object_16', 'Object_18'], yaw: -Math.PI / 2, anchor: 'bbox', solid: { r: 0.32 } },
  bin_blue: { source: 'street_props', nodes: ['Object_20', 'Object_22', 'Object_24', 'Object_26'], yaw: -Math.PI / 2, anchor: 'bbox', solid: { r: 0.32 } },
  bin_yellow: { source: 'street_props', nodes: ['Object_28', 'Object_30', 'Object_32', 'Object_34'], yaw: -Math.PI / 2, anchor: 'bbox', solid: { r: 0.32 } },
  bin_green: { source: 'street_props', nodes: ['Object_36', 'Object_38', 'Object_40', 'Object_42'], yaw: -Math.PI / 2, anchor: 'bbox', solid: { r: 0.32 } },
  hydrant: { source: 'street_props', nodes: ['Object_108'], yaw: 0, anchor: 'bbox', solid: { r: 0.2 } },
  dumpster: { source: 'street_props', nodes: ['Object_80', 'Object_82'], yaw: 0, anchor: 'bbox', solid: { hx: 0.67, hz: 1.07 } },
  cone: { source: 'street_props', nodes: ['Object_96'], yaw: 0, anchor: 'bbox', solid: { r: 0.15 } },
  barrier: { source: 'street_props', nodes: ['Object_110'], yaw: 0, anchor: 'bbox', solid: { hx: 0.21, hz: 0.95 } },
  bag: { source: 'street_props', nodes: ['Object_58'], yaw: 0, anchor: 'bbox', solid: { r: 0.3 } },
  box: { source: 'street_props', nodes: ['Object_52'], yaw: 0, anchor: 'bbox', solid: { r: 0.25 } },
  bench: { source: 'street_props', nodes: ['Object_76', 'Object_78'], yaw: 0, anchor: 'bbox', solid: { hx: 0.3, hz: 0.68 } },
  hoop: { source: 'basketball_hoop', nodes: [], yaw: 0, anchor: 'origin', solid: { r: 0.12 } },
};

/** The procedural yard props these pieces replace (when the models are available). The wheelie bins vary in colour by where they stand. */
export const PACK_REPLACES: Partial<Record<PropKind, (h: number) => PackPiece>> = {
  bin: (h) => (h < 0.82 ? 'bin_green' : h < 0.9 ? 'bin_orange' : h < 0.96 ? 'bin_yellow' : 'bin_red'),
  recycle: (h) => (h < 0.9 ? 'bin_blue' : 'bin_green'),
  hydrant: () => 'hydrant',
  hoop: () => 'hoop',
};

export interface PackItem { piece: PackPiece; x: number; z: number; ry: number; s?: number }

/** 0..1 from a position: the same spot always picks the same colour. */
export function posHash(x: number, z: number): number { const r = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return r - Math.floor(r); }

export type CarKind = 'plain' | 'wreck' | 'classic';
/** Neglected driveways get the odd wreck, tidy ones the rare 1930s sedan; everything else is the tarped car. `tint` is the spot's own 0..1 roll. */
export function carKindFor(neglected: boolean, tint: number): CarKind { return neglected ? (tint < 0.6 ? 'wreck' : 'plain') : tint > 0.92 ? 'classic' : 'plain'; }

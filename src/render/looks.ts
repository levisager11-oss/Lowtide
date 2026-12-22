// Every tunable look value per beach, gathered in one place. Colours are written as sRGB hex
// (what an art director picks) and turned into linear colours by three's Color.
//
// A look has its "own" light (sun position and palette, used when the time of day is null) and a
// midday palette that time-of-day blends towards as the sun climbs (see lightAt()).
import * as THREE from "three";
import type { BeachId } from "../core/catalog";

export type Scenery = "headland" | "lighthouse" | "palms" | "volcano";

export interface Palette {
  /** Sky straight up and at the horizon, and the warm glow around the sun near the horizon. */
  zenith: number;
  horizon: number;
  glow: number;
  /** Direct light colour and strength. */
  sun: number;
  sunIntensity: number;
  /** Light from the sky on surfaces facing up, and light bounced up from the sand. */
  ambient: number;
  ambientIntensity: number;
  bounce: number;
  /** Clouds: colour where lit, colour of their shaded undersides. */
  cloudLit: number;
  cloudShade: number;
}

export interface Look {
  /** The beach's own sun (or moon): elevation and azimuth in degrees. Azimuth 0 is straight out over the sea (+z), positive towards +x. */
  sunElev: number;
  sunAzim: number;
  /** Palette at the beach's own light, and at midday. */
  own: Palette;
  noon: Palette;
  /** Palettes time of day blends through: fresh morning (low sun over the land) and golden hour
   *  into last light (low sun over the sea). Missing: the beach's own palette. */
  morning?: Palette;
  golden?: Palette;
  /** 0..1 sky covered by cloud, and how soft/streaky. */
  cloudCover: number;
  cloudSharp: number;
  /** Apparent size of the sun or moon disc (degrees) and how bright it is in the sky. */
  discSize: number;
  discIntensity: number;
  fogDensity: number;
  exposure: number;
  /** 0 day .. 1 night: stars, the moon, bioluminescence. */
  night: number;
  stars: number;
  /** Blue glow where water moves or foams (moonlit). */
  biolum: number;
  /** Sand albedo when dry, damp and soaked; dark mineral speckles. */
  sandDry: number;
  sandDamp: number;
  sandWet: number;
  sandSpeck: number;
  /** Strength of the albedo grain, and of sparkling grains. */
  grain: number;
  glitter: number;
  glitterTint: number;
  /** A broad glassy sheen on dry sand (black volcanic grains): shows the form of dark sand. */
  sheen?: number;
  /** Water: the colour light scatters to in deep water, and how fast each channel is absorbed (per metre). */
  waterScatter: number;
  absorb: [number, number, number];
  foam: number;
  /** Murky water colour (sand carried in it). */
  silt: number;
  /** Background swell look (0..1) when the sim's swell is calm. */
  chop: number;
  /** Wind (m/s) in x and z: grass and clouds follow it. */
  wind: [number, number];
  /** Dune grass colour at its foot and tips; how much grass. */
  grassBase: number;
  grassTip: number;
  grass: number;
  scenery: Scenery[];
  /** Built, molded or packed sand: a touch deeper and richer than the loose beach. */
  sandPacked: number;
  /** Sprinkle of small dark pebbles and pale shell crumbs on untouched sand (0 none .. 1 sparse .. 3 a pebble beach). */
  pebbles: number;
  pebble: number;
  shell: number;
  /** Water by depth: almost clear at the edge, the shallows, deep water; the open sea far out. */
  waterShallow: number;
  waterMid: number;
  waterDeep: number;
  seaFar: number;
  /** Strength of the caustic net on the seabed. */
  caustics: number;
  /** Post: bloom strength and the colour grade. */
  bloom: number;
  grade: Grade;
}

/** A colour grade (see post.ts). Tints are sRGB hex multipliers blended in by `split`. */
export interface Grade {
  saturation: number;
  contrast: number;
  split: number;
  lift: number;
  shadowTint: number;
  highTint: number;
}

// The hero: a bright, warm afternoon. Deep blue sky with a few fat clouds, golden sand, cool
// blue-violet skylight in the shade, clear turquoise water.
const dunes: Look = {
  sunElev: 32, sunAzim: 62,
  own: {
    zenith: 0x2a70d6, horizon: 0x9ccff2, glow: 0xffe4b0,
    sun: 0xffecd0, sunIntensity: 1.6,
    ambient: 0x94aef2, ambientIntensity: 0.6, bounce: 0xffc68a,
    cloudLit: 0xffffff, cloudShade: 0xaebde4,
  },
  noon: {
    zenith: 0x2672dc, horizon: 0xa4d4f4, glow: 0xfff2dc,
    sun: 0xfff4e4, sunIntensity: 1.75,
    ambient: 0x98b2f2, ambientIntensity: 0.56, bounce: 0xffd6a0,
    cloudLit: 0xffffff, cloudShade: 0xb4c2e2,
  },
  morning: {
    zenith: 0x3f84dc, horizon: 0xf2dccc, glow: 0xffc8a0,
    sun: 0xffdcb8, sunIntensity: 1.4,
    ambient: 0x96a2ec, ambientIntensity: 0.48, bounce: 0xf8c49c,
    cloudLit: 0xffeade, cloudShade: 0xa8a8d4,
  },
  golden: {
    zenith: 0x3556b0, horizon: 0xffbe82, glow: 0xff9a40,
    sun: 0xffbc76, sunIntensity: 1.7,
    ambient: 0x8096dc, ambientIntensity: 0.44, bounce: 0xf0a866,
    cloudLit: 0xffc690, cloudShade: 0x9a84bc,
  },
  cloudCover: 0.34, cloudSharp: 0.8, discSize: 1.05, discIntensity: 14,
  fogDensity: 0.0006, exposure: 1.0, night: 0, stars: 0, biolum: 0,
  sandDry: 0xf9d9a8, sandDamp: 0xdcae76, sandWet: 0xa06a3a, sandSpeck: 0x8a7660,
  sandPacked: 0xeeb46e,
  grain: 0.8, glitter: 1, glitterTint: 0xfff4dc,
  pebbles: 1, pebble: 0x6c6058, shell: 0xfff2e2,
  waterScatter: 0x2cc4c4, absorb: [1.6, 0.3, 0.24], foam: 0xffffff, silt: 0xd8b47a,
  waterShallow: 0xd8fff2, waterMid: 0x36d6cc, waterDeep: 0x0a6ea8, seaFar: 0x0c6cb2,
  caustics: 1, chop: 0.35, wind: [1.6, -0.6],
  grassBase: 0x7a9040, grassTip: 0xe2d48e, grass: 1,
  scenery: ["headland"],
  bloom: 0.14,
  grade: { saturation: 1.16, contrast: 0.22, split: 0.24, lift: 0.012, shadowTint: 0xd2e0ff, highTint: 0xfff0dc },
};

// Dazzling tropical noon: pale coral sand, vivid aqua water, a high sun and short shadows.
const lagoon: Look = {
  sunElev: 58, sunAzim: -32,
  own: {
    zenith: 0x1c68d4, horizon: 0xa2def4, glow: 0xfff6e0,
    sun: 0xfff6ea, sunIntensity: 1.35,
    ambient: 0x8eb2f4, ambientIntensity: 0.46, bounce: 0xffdcc0,
    cloudLit: 0xffffff, cloudShade: 0xb0c6e4,
  },
  noon: {
    zenith: 0x1a66d6, horizon: 0xa6e2f6, glow: 0xfffbe8,
    sun: 0xfff8ee, sunIntensity: 1.4,
    ambient: 0x90b6f4, ambientIntensity: 0.46, bounce: 0xffe0c4,
    cloudLit: 0xffffff, cloudShade: 0xb4c8e4,
  },
  // Soft pastel tropical dawn, and a blazing apricot sunset over the lagoon.
  morning: {
    zenith: 0x3a82d8, horizon: 0xf4dccc, glow: 0xffcca0,
    sun: 0xffe2c4, sunIntensity: 1.2,
    ambient: 0x94a8ec, ambientIntensity: 0.44, bounce: 0xf8d2b4,
    cloudLit: 0xfff0e6, cloudShade: 0xa8aed8,
  },
  golden: {
    zenith: 0x2c5cb8, horizon: 0xffc286, glow: 0xff9c44,
    sun: 0xffb86c, sunIntensity: 1.5,
    ambient: 0x8494dc, ambientIntensity: 0.42, bounce: 0xf2ac7c,
    cloudLit: 0xffc894, cloudShade: 0x9c86bc,
  },
  cloudCover: 0.26, cloudSharp: 0.85, discSize: 1.3, discIntensity: 16,
  fogDensity: 0.0005, exposure: 0.76, night: 0, stars: 0, biolum: 0,
  sandDry: 0xf9e4c8, sandDamp: 0xdeb893, sandWet: 0xa87a58, sandSpeck: 0xc49a80,
  sandPacked: 0xeabf92,
  grain: 0.65, glitter: 0.9, glitterTint: 0xffffff,
  pebbles: 0.9, pebble: 0xd08a7c, shell: 0xffffff,
  waterScatter: 0x22c8c6, absorb: [1.4, 0.2, 0.18], foam: 0xffffff, silt: 0xeadcc4,
  waterShallow: 0xe4fff8, waterMid: 0x28e0d2, waterDeep: 0x0a86c2, seaFar: 0x0a82c8,
  caustics: 1.2, chop: 0.25, wind: [1.0, -0.4],
  grassBase: 0x5f8a3a, grassTip: 0xb9c97a, grass: 0.6,
  scenery: ["palms", "headland"],
  bloom: 0.14,
  grade: { saturation: 1.18, contrast: 0.2, split: 0.21, lift: 0.012, shadowTint: 0xd2e0ff, highTint: 0xfff6e6 },
};

// A crisp, clear northern morning: low cool sun from the side, big clouds, silvery-beige sand
// and pebbles, a deep teal sea. Dramatic, never grey.
const nordic: Look = {
  sunElev: 17, sunAzim: -48,
  own: {
    zenith: 0x2c5eae, horizon: 0xc6dcec, glow: 0xffe6c8,
    sun: 0xffeed4, sunIntensity: 1.62,
    ambient: 0x8aa4e6, ambientIntensity: 0.58, bounce: 0xe0caa8,
    cloudLit: 0xfffcf6, cloudShade: 0x8a9abc,
  },
  noon: {
    zenith: 0x2c62b4, horizon: 0xcadeee, glow: 0xfff0dc,
    sun: 0xfff4e6, sunIntensity: 1.55,
    ambient: 0x8ea8e6, ambientIntensity: 0.5, bounce: 0xd8ccb8,
    cloudLit: 0xffffff, cloudShade: 0x92a2c2,
  },
  // A long northern evening: the low sun gilds the clouds and the sea turns to pewter and rose.
  golden: {
    zenith: 0x2c4a98, horizon: 0xf8c896, glow: 0xffa058,
    sun: 0xffbc7c, sunIntensity: 1.55,
    ambient: 0x7c92d4, ambientIntensity: 0.52, bounce: 0xd6aa8c,
    cloudLit: 0xffcaa4, cloudShade: 0x787aa8,
  },
  cloudCover: 0.48, cloudSharp: 0.7, discSize: 1.4, discIntensity: 12,
  fogDensity: 0.0009, exposure: 1.0, night: 0, stars: 0, biolum: 0,
  sandDry: 0xdec8a0, sandDamp: 0x988870, sandWet: 0x625444, sandSpeck: 0x3a3634,
  sandPacked: 0xbfae92,
  grain: 1.0, glitter: 0.55, glitterTint: 0xeef2f6,
  pebbles: 2.6, pebble: 0x4c4c54, shell: 0xece6da,
  waterScatter: 0x2a8a8c, absorb: [1.9, 0.5, 0.42], foam: 0xf6f8f8, silt: 0x857a68,
  waterShallow: 0xd6f4ee, waterMid: 0x36aaa6, waterDeep: 0x0a4c66, seaFar: 0x0b4a6c,
  caustics: 0.8, chop: 0.75, wind: [5.5, 2.2],
  grassBase: 0x5a6340, grassTip: 0xa8a27a, grass: 1.2,
  scenery: ["headland", "lighthouse"],
  bloom: 0.12,
  grade: { saturation: 1.14, contrast: 0.26, split: 0.22, lift: 0.014, shadowTint: 0xd2e0ff, highTint: 0xfff2e4 },
};

// A deep blue night you can build in: a big moon, silver light, glowing blue foam, stars.
const moonlit: Look = {
  sunElev: 36, sunAzim: 34,
  own: {
    zenith: 0x05173f, horizon: 0x24497e, glow: 0x7c9ee0,
    sun: 0xc4d6f8, sunIntensity: 0.95,
    ambient: 0x5c80d0, ambientIntensity: 0.62, bounce: 0x5a6a9e,
    cloudLit: 0x8aa0cc, cloudShade: 0x14203e,
  },
  noon: {
    zenith: 0x061846, horizon: 0x284d84, glow: 0x86a6e4,
    sun: 0xc8d8f6, sunIntensity: 0.98,
    ambient: 0x5e82d0, ambientIntensity: 0.62, bounce: 0x5a6a9e,
    cloudLit: 0x90a4cc, cloudShade: 0x16223e,
  },
  cloudCover: 0.22, cloudSharp: 0.7, discSize: 3.2, discIntensity: 9,
  fogDensity: 0.0012, exposure: 1.36, night: 1, stars: 1, biolum: 1,
  sandDry: 0xc6baa6, sandDamp: 0x9a8c7a, sandWet: 0x6a5e54, sandSpeck: 0x6a6258,
  sandPacked: 0xbcae98,
  grain: 0.8, glitter: 1.3, glitterTint: 0xdfe8ff,
  pebbles: 1, pebble: 0x5a5660, shell: 0xf2eee8,
  waterScatter: 0x2468a8, absorb: [2.0, 0.55, 0.36], foam: 0xe4ecff, silt: 0x8a8070,
  waterShallow: 0xcde6ff, waterMid: 0x2c7cc4, waterDeep: 0x0a2c6a, seaFar: 0x0c2c64,
  caustics: 0.7, chop: 0.2, wind: [0.6, -0.2],
  grassBase: 0x3c4a3a, grassTip: 0x8c9480, grass: 0.8,
  scenery: ["headland", "lighthouse"],
  bloom: 0.22,
  grade: { saturation: 1.12, contrast: 0.18, split: 0.17, lift: 0.02, shadowTint: 0xd2e0ff, highTint: 0xf0f4ff },
};

// Black glittering sand under a red evening sky: a deep blue zenith burning to orange and red at
// the horizon, a low sun from the side throwing warm rim light along every wall, cool blue sky
// fill so the black sand still shows its form, clear water going to a deep blue-purple.
const volcanic: Look = {
  sunElev: 16, sunAzim: 118,
  own: {
    zenith: 0x23306e, horizon: 0xff8448, glow: 0xff5a1c,
    sun: 0xffa060, sunIntensity: 2.3,
    ambient: 0x8aa2cc, ambientIntensity: 0.86, bounce: 0xa86a4c,
    cloudLit: 0xffa070, cloudShade: 0x4a4a78,
  },
  noon: {
    zenith: 0x3a62b8, horizon: 0xf2d2bc, glow: 0xffd8b0,
    sun: 0xfff0dc, sunIntensity: 1.8,
    ambient: 0x9aaada, ambientIntensity: 0.5, bounce: 0x7a5a50,
    cloudLit: 0xfaf2ec, cloudShade: 0x8a8498,
  },
  golden: {
    zenith: 0x2a3a86, horizon: 0xff9a5a, glow: 0xff6a24,
    sun: 0xffa868, sunIntensity: 2.0,
    ambient: 0x8496d0, ambientIntensity: 0.56, bounce: 0xc07048,
    cloudLit: 0xffb07c, cloudShade: 0x6a4868,
  },
  cloudCover: 0.36, cloudSharp: 0.7, discSize: 1.8, discIntensity: 14,
  fogDensity: 0.0008, exposure: 1.44, night: 0, stars: 0, biolum: 0,
  sandDry: 0x545258, sandDamp: 0x3d3c44, sandWet: 0x232328, sandSpeck: 0xa8988c,
  sandPacked: 0x4d4b54,
  grain: 1.1, glitter: 3.4, glitterTint: 0xffe6cc, sheen: 1.9,
  pebbles: 1.3, pebble: 0x8a5442, shell: 0x8c7a70,
  waterScatter: 0x1f86b4, absorb: [2.4, 0.5, 0.32], foam: 0xfff2ea, silt: 0x4a4038,
  waterShallow: 0xd4f2ec, waterMid: 0x2a96c8, waterDeep: 0x1e2a7c, seaFar: 0x1c2c84,
  caustics: 1.1, chop: 0.5, wind: [2.2, 0.8],
  grassBase: 0x4a5230, grassTip: 0x9a8e5a, grass: 0.45,
  scenery: ["volcano", "headland"],
  bloom: 0.2,
  grade: { saturation: 1.1, contrast: 0.2, split: 0.1, lift: 0.018, shadowTint: 0xdce6ff, highTint: 0xffeedc },
};

// Coral Cove: a soft, rosy late morning. Pale pink sand flecked with coral crumbs, the clearest
// aqua water of all over white and pink coral, a lilac haze on the horizon.
const coral: Look = {
  sunElev: 44, sunAzim: 40,
  own: {
    zenith: 0x2a74d8, horizon: 0xb8e2f2, glow: 0xffe2d8,
    sun: 0xfff0e6, sunIntensity: 1.5,
    ambient: 0x9cb0f0, ambientIntensity: 0.52, bounce: 0xffc4c0,
    cloudLit: 0xffffff, cloudShade: 0xc0bce4,
  },
  noon: {
    zenith: 0x2670da, horizon: 0xb4e2f4, glow: 0xfff2ea,
    sun: 0xfff6ee, sunIntensity: 1.55,
    ambient: 0x9ab4f2, ambientIntensity: 0.5, bounce: 0xffcac4,
    cloudLit: 0xffffff, cloudShade: 0xbcc2e6,
  },
  morning: {
    zenith: 0x4084dc, horizon: 0xf6d6dc, glow: 0xffc0b8,
    sun: 0xffdcd0, sunIntensity: 1.3,
    ambient: 0x9aa2ec, ambientIntensity: 0.46, bounce: 0xf8c0c0,
    cloudLit: 0xffe8ec, cloudShade: 0xb0a6d8,
  },
  golden: {
    zenith: 0x3458b4, horizon: 0xffb4a0, glow: 0xff8a7a,
    sun: 0xffb28e, sunIntensity: 1.55,
    ambient: 0x8a92dc, ambientIntensity: 0.44, bounce: 0xf0a0a0,
    cloudLit: 0xffbcb0, cloudShade: 0x9c84c4,
  },
  cloudCover: 0.28, cloudSharp: 0.85, discSize: 1.15, discIntensity: 14,
  fogDensity: 0.0005, exposure: 0.86, night: 0, stars: 0, biolum: 0,
  sandDry: 0xf4c0b8, sandDamp: 0xde9894, sandWet: 0xa86468, sandSpeck: 0xd8606e,
  sandPacked: 0xeeb0a8,
  grain: 0.6, glitter: 1.1, glitterTint: 0xfff0f4,
  pebbles: 1.4, pebble: 0xe86a78, shell: 0xffffff,
  waterScatter: 0x26d0c8, absorb: [1.3, 0.18, 0.16], foam: 0xffffff, silt: 0xf0d0c8,
  waterShallow: 0xe6fff8, waterMid: 0x30e2d4, waterDeep: 0x0c8ac4, seaFar: 0x0c86c8,
  caustics: 1.3, chop: 0.2, wind: [0.9, -0.3],
  grassBase: 0x5a8a40, grassTip: 0xc2d07c, grass: 0.55,
  scenery: ["palms", "headland"],
  bloom: 0.15,
  grade: { saturation: 1.16, contrast: 0.2, split: 0.22, lift: 0.014, shadowTint: 0xdcd8ff, highTint: 0xfff0ee },
};

// The Desert Delta: a hot, dry, bright afternoon. Red-orange clay, pale gold haze at the
// horizon, a deep sky, and a sea that is green-blue where the river's mud fans out into it.
const delta: Look = {
  sunElev: 38, sunAzim: -58,
  own: {
    zenith: 0x2462c4, horizon: 0xf0dcb4, glow: 0xffe0a8,
    sun: 0xfff0d4, sunIntensity: 1.75,
    ambient: 0x9cb0e8, ambientIntensity: 0.5, bounce: 0xf0a070,
    cloudLit: 0xfff8ee, cloudShade: 0xc8b4b0,
  },
  noon: {
    zenith: 0x2264cc, horizon: 0xe8e0c4, glow: 0xfff0cc,
    sun: 0xfff4e0, sunIntensity: 1.85,
    ambient: 0x9cb2ea, ambientIntensity: 0.48, bounce: 0xf2a878,
    cloudLit: 0xffffff, cloudShade: 0xc8bcb8,
  },
  morning: {
    zenith: 0x3a7ad4, horizon: 0xf8d4b0, glow: 0xffb880,
    sun: 0xffd8b0, sunIntensity: 1.45,
    ambient: 0x96a2e4, ambientIntensity: 0.46, bounce: 0xe89868,
    cloudLit: 0xffe2c8, cloudShade: 0xb09aa8,
  },
  golden: {
    zenith: 0x2c4aa6, horizon: 0xffa860, glow: 0xff7a2c,
    sun: 0xffae64, sunIntensity: 1.8,
    ambient: 0x8090d4, ambientIntensity: 0.44, bounce: 0xe0804c,
    cloudLit: 0xffb878, cloudShade: 0x8a6a8a,
  },
  cloudCover: 0.14, cloudSharp: 0.9, discSize: 1.1, discIntensity: 16,
  fogDensity: 0.0009, exposure: 0.92, night: 0, stars: 0, biolum: 0,
  sandDry: 0xe48a5c, sandDamp: 0xaa5030, sandWet: 0x72301e, sandSpeck: 0x6a2a18,
  sandPacked: 0xcc7046,
  grain: 0.7, glitter: 0.35, glitterTint: 0xfff0dc,
  pebbles: 1.1, pebble: 0x8a5a44, shell: 0xf4e4d0,
  // Water over red clay: less red taken out than elsewhere, so the shallow river reads muddy
  // ochre, not purple.
  waterScatter: 0x4aa898, absorb: [1.0, 0.42, 0.52], foam: 0xfff8f0, silt: 0xc08048,
  waterShallow: 0xe8ecc8, waterMid: 0x48b8a4, waterDeep: 0x0e6e96, seaFar: 0x0e6aa4,
  caustics: 0.9, chop: 0.3, wind: [2.4, -0.8],
  grassBase: 0x7a7a3c, grassTip: 0xd8c47a, grass: 0.4,
  scenery: ["headland"],
  bloom: 0.13,
  grade: { saturation: 1.14, contrast: 0.22, split: 0.24, lift: 0.012, shadowTint: 0xd8e0ff, highTint: 0xfff0dc },
};

export const LOOKS: Record<BeachId, Look> = { dunes, lagoon, nordic, moonlit, volcanic, coral, delta };

/** The light at a moment: sun direction and the palette, as linear colours. */
export interface Light {
  sunDir: THREE.Vector3;
  zenith: THREE.Color;
  horizon: THREE.Color;
  glow: THREE.Color;
  /** Sun colour times intensity. */
  sun: THREE.Color;
  ambient: THREE.Color;
  bounce: THREE.Color;
  cloudLit: THREE.Color;
  cloudShade: THREE.Color;
  /** 0 at the beach's own light .. 1 at midday. */
  day: number;
}

const DEG = Math.PI / 180;

export function sunDirection(elevDeg: number, azimDeg: number, out = new THREE.Vector3()): THREE.Vector3 {
  const e = elevDeg * DEG, a = azimDeg * DEG;
  return out.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).normalize();
}

const ca = new THREE.Color(), cb = new THREE.Color();
const chroma = (c: THREE.Color) => Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
/**
 * Blend two palette colours without passing through grey: a straight mix of a warm and a cool
 * colour (an orange evening horizon and a blue midday one) loses its colour halfway and makes
 * the light look overcast. The mix keeps its brightness and gets back the colourfulness the two
 * ends have between them, so the in-between hours turn peach and gold instead.
 */
function mixHex(a: number, b: number, t: number, out: THREE.Color, k = 1): THREE.Color {
  ca.setHex(a); cb.setHex(b);
  out.copy(ca).lerp(cb, t);
  const want = chroma(ca) + (chroma(cb) - chroma(ca)) * t, have = chroma(out);
  if (have > 1e-4 && want > have) {
    const l = out.r * 0.2126 + out.g * 0.7152 + out.b * 0.0722;
    const s = Math.min(2.5, want / have);
    out.setRGB(Math.max(0, l + (out.r - l) * s), Math.max(0, l + (out.g - l) * s), Math.max(0, l + (out.b - l) * s));
  }
  return out.multiplyScalar(k);
}

/** The pale, sunny horizon between the low sun and midday: the midday horizon washed with its glow. */
const paleTmp = new THREE.Color(), paleA = new THREE.Color();
function paleOf(n: Palette): number {
  paleTmp.setHex(n.horizon).lerp(paleA.setHex(n.glow), 0.45);
  return paleTmp.getHex();
}

/**
 * The light for a beach at a time of day (null: the beach's own light).
 * t: 0 early morning (sun low over the land) .. 0.5 midday .. 1 last light (sun low over the sea).
 */
export function lightAt(look: Look, t: number | null, out?: Light): Light {
  const L = out ?? {
    sunDir: new THREE.Vector3(), zenith: new THREE.Color(), horizon: new THREE.Color(), glow: new THREE.Color(),
    sun: new THREE.Color(), ambient: new THREE.Color(), bounce: new THREE.Color(), cloudLit: new THREE.Color(),
    cloudShade: new THREE.Color(), day: 0,
  };
  let elev = look.sunElev, azim = look.sunAzim, day = 0;
  if (t !== null) {
    const tt = Math.min(1, Math.max(0, t));
    // The sun rises behind the land (left), climbs over the beach and sets over the sea (slightly
    // right). It climbs quickly through the middle of the day and lingers low at either end, as
    // it seems to on a summer day: long, warm mornings and evenings.
    azim = -150 + 168 * tt;
    elev = 2.5 + 59 * Math.pow(Math.sin(Math.PI * tt), 1.5);
    // How far the light has gone from the low-sun palette to the midday one: fully golden while
    // the sun is within a few degrees of the horizon, fading out as it passes about 40 degrees.
    day = Math.min(1, Math.max(0, (elev - 5) / 37));
    day = day * day * (3 - 2 * day);
    if (look.night > 0.5) elev = 8 + 40 * Math.sin(Math.PI * tt);
  }
  sunDirection(elev, azim, L.sunDir);
  // With a time of day, the low-sun palette is the morning one before midday and the golden one
  // after; the beach's own palette stands in for either if it has none.
  const o = t === null ? look.own : (t < 0.5 ? look.morning : look.golden) ?? look.own, n = look.noon;
  mixHex(o.zenith, n.zenith, day, L.zenith);
  // The horizon goes from the low sun's warm colour through a pale, sunny white to the midday
  // blue; a straight mix of orange and blue would turn lilac and grey on the way.
  if (day < 0.4) mixHex(o.horizon, paleOf(n), day / 0.4, L.horizon);
  else { mixHex(paleOf(n), n.horizon, (day - 0.4) / 0.6, L.horizon); }
  mixHex(o.glow, n.glow, day, L.glow);
  const si = o.sunIntensity + (n.sunIntensity - o.sunIntensity) * day;
  // The low sun is dimmer through more air; keep a floor so last light still reads.
  const lowDim = t === null ? 1 : 0.55 + 0.45 * Math.min(1, Math.max(0, (elev - 2) / 10));
  mixHex(o.sun, n.sun, day, L.sun, si * lowDim);
  mixHex(o.ambient, n.ambient, day, L.ambient, o.ambientIntensity + (n.ambientIntensity - o.ambientIntensity) * day);
  mixHex(o.bounce, n.bounce, day, L.bounce);
  mixHex(o.cloudLit, n.cloudLit, day, L.cloudLit);
  mixHex(o.cloudShade, n.cloudShade, day, L.cloudShade);
  L.day = day;
  return L;
}

/** Linear colour from a hex value. */
export const lin = (hex: number, k = 1): THREE.Color => new THREE.Color(hex).multiplyScalar(k);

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
}

// The hero: a bright, warm late afternoon. Clear blue sky, soft clouds, light golden sand, cool
// blue-violet skylight in the shadows, inviting turquoise water.
const dunes: Look = {
  sunElev: 24, sunAzim: 38,
  own: {
    zenith: 0x3f8ee0, horizon: 0xc4e2f2, glow: 0xffe2b4,
    sun: 0xffe8c8, sunIntensity: 3.7,
    ambient: 0x9fc2f2, ambientIntensity: 1.0, bounce: 0xf2d29e,
    cloudLit: 0xfff8ee, cloudShade: 0xb0bedc,
  },
  noon: {
    zenith: 0x3a8ce8, horizon: 0xcbe9f8, glow: 0xfff6e6,
    sun: 0xfff8ee, sunIntensity: 3.9,
    ambient: 0xa6ccf4, ambientIntensity: 1.05, bounce: 0xf2dcb0,
    cloudLit: 0xffffff, cloudShade: 0xb4c2da,
  },
  morning: {
    zenith: 0x5b9be2, horizon: 0xf4ddd2, glow: 0xffd2b4,
    sun: 0xffe2c8, sunIntensity: 3.2,
    ambient: 0xaac2ee, ambientIntensity: 0.95, bounce: 0xf2d4b4,
    cloudLit: 0xffe8e0, cloudShade: 0xaeaed0,
  },
  golden: {
    zenith: 0x4c78c0, horizon: 0xf6c8a0, glow: 0xff9c4c,
    sun: 0xffb876, sunIntensity: 3.4,
    ambient: 0x9eaadc, ambientIntensity: 0.8, bounce: 0xeeae72,
    cloudLit: 0xffcc94, cloudShade: 0x9c8cb4,
  },
  cloudCover: 0.42, cloudSharp: 0.55, discSize: 1.05, discIntensity: 40,
  fogDensity: 0.0022, exposure: 1.12, night: 0, stars: 0, biolum: 0,
  sandDry: 0xf2d8a6, sandDamp: 0xcaa676, sandWet: 0x9a7852, sandSpeck: 0x9a8670,
  grain: 0.8, glitter: 1, glitterTint: 0xfff4dc,
  waterScatter: 0x2ec4c0, absorb: [1.7, 0.3, 0.26], foam: 0xffffff, silt: 0xd2b07a,
  chop: 0.35, wind: [1.6, -0.6],
  grassBase: 0x7a9040, grassTip: 0xe2d48e, grass: 1,
  scenery: ["headland"],
};

const lagoon: Look = {
  sunElev: 48, sunAzim: -35,
  own: {
    zenith: 0x2e7fd6, horizon: 0xc4ecf5, glow: 0xfff5dc,
    sun: 0xfff4e2, sunIntensity: 3.7,
    ambient: 0x9cc8f0, ambientIntensity: 0.8, bounce: 0xf2e4c8,
    cloudLit: 0xffffff, cloudShade: 0xb4c4d8,
  },
  noon: {
    zenith: 0x2a7ad8, horizon: 0xc8eef7, glow: 0xfffbe8,
    sun: 0xfff8ec, sunIntensity: 3.8,
    ambient: 0x9ccbf2, ambientIntensity: 0.82, bounce: 0xf4e8cf,
    cloudLit: 0xffffff, cloudShade: 0xb8c8dc,
  },
  cloudCover: 0.3, cloudSharp: 0.75, discSize: 1.3, discIntensity: 45,
  fogDensity: 0.0022, exposure: 0.84, night: 0, stars: 0, biolum: 0,
  sandDry: 0xf2e4c6, sandDamp: 0xd6c09a, sandWet: 0xb49a76, sandSpeck: 0xc9a98c,
  grain: 0.7, glitter: 0.9, glitterTint: 0xffffff,
  waterScatter: 0x22c8c6, absorb: [1.6, 0.24, 0.2], foam: 0xffffff, silt: 0xe8dcc0,
  chop: 0.25, wind: [1.0, -0.4],
  grassBase: 0x5f8a3a, grassTip: 0xb9c97a, grass: 0.6,
  scenery: ["palms", "headland"],
};

const nordic: Look = {
  sunElev: 16, sunAzim: 30,
  own: {
    zenith: 0x7f93a8, horizon: 0xd0d8dc, glow: 0xdcdcd4,
    sun: 0xdfe2e2, sunIntensity: 1.25,
    ambient: 0xb2bcc4, ambientIntensity: 1.05, bounce: 0x8a8378,
    cloudLit: 0xd9dcdc, cloudShade: 0x6f7880,
  },
  noon: {
    zenith: 0x8796a2, horizon: 0xd2d6d8, glow: 0xe8e8e2,
    sun: 0xeef0f0, sunIntensity: 1.6,
    ambient: 0xbcc6ce, ambientIntensity: 1.15, bounce: 0x908a80,
    cloudLit: 0xe2e5e6, cloudShade: 0x7a838b,
  },
  cloudCover: 0.92, cloudSharp: 0.25, discSize: 2.6, discIntensity: 3,
  fogDensity: 0.008, exposure: 1.2, night: 0, stars: 0, biolum: 0,
  sandDry: 0xb0a594, sandDamp: 0x857a6c, sandWet: 0x645c52, sandSpeck: 0x4a4440,
  grain: 1.1, glitter: 0.45, glitterTint: 0xeef2f6,
  waterScatter: 0x3f7f86, absorb: [2.0, 0.7, 0.6], foam: 0xf0f2f2, silt: 0x7a6e60,
  chop: 0.85, wind: [5.5, 2.2],
  grassBase: 0x5a6340, grassTip: 0xa8a27a, grass: 1.2,
  scenery: ["headland", "lighthouse"],
};

const moonlit: Look = {
  sunElev: 24, sunAzim: 8,
  own: {
    zenith: 0x081634, horizon: 0x2a4a7c, glow: 0x8aa8dc,
    sun: 0xb4c8ee, sunIntensity: 0.55,
    ambient: 0x4a68a8, ambientIntensity: 0.48, bounce: 0x34446a,
    cloudLit: 0x7488b0, cloudShade: 0x0c1428,
  },
  noon: {
    zenith: 0x06102a, horizon: 0x223a62, glow: 0x7f9cd0,
    sun: 0xc4d4f2, sunIntensity: 0.7,
    ambient: 0x3a5280, ambientIntensity: 0.36, bounce: 0x2e3a58,
    cloudLit: 0x8496bc, cloudShade: 0x101a30,
  },
  cloudCover: 0.3, cloudSharp: 0.45, discSize: 2.2, discIntensity: 14,
  fogDensity: 0.0035, exposure: 1.75, night: 1, stars: 1, biolum: 1,
  sandDry: 0xd9c9a8, sandDamp: 0xa8977a, sandWet: 0x7c6e58, sandSpeck: 0x6a6258,
  grain: 0.9, glitter: 1.2, glitterTint: 0xdfe8ff,
  waterScatter: 0x2468a8, absorb: [2.2, 0.6, 0.4], foam: 0xdfe8ff, silt: 0x8a8070,
  chop: 0.2, wind: [0.6, -0.2],
  grassBase: 0x3c4a3a, grassTip: 0x8c9480, grass: 0.8,
  scenery: ["headland", "lighthouse"],
};

const volcanic: Look = {
  sunElev: 6, sunAzim: 24,
  own: {
    zenith: 0x34307a, horizon: 0xf2905e, glow: 0xff5a22,
    sun: 0xff8a4c, sunIntensity: 3.4,
    ambient: 0x9a84c8, ambientIntensity: 0.8, bounce: 0x8a4a34,
    cloudLit: 0xff9a6a, cloudShade: 0x4c3848,
  },
  noon: {
    zenith: 0x5c7aa8, horizon: 0xe8d2bc, glow: 0xffd8b0,
    sun: 0xfff0dc, sunIntensity: 3.3,
    ambient: 0xa4b4cc, ambientIntensity: 0.7, bounce: 0x5a4a42,
    cloudLit: 0xf4eee8, cloudShade: 0x8a8490,
  },
  cloudCover: 0.42, cloudSharp: 0.4, discSize: 1.8, discIntensity: 30,
  fogDensity: 0.0035, exposure: 1.18, night: 0, stars: 0, biolum: 0,
  sandDry: 0x4a4442, sandDamp: 0x302b2a, sandWet: 0x201c1b, sandSpeck: 0x8a7a70,
  grain: 1.4, glitter: 2.2, glitterTint: 0xffe6d0,
  waterScatter: 0x2a8a90, absorb: [2.3, 0.7, 0.5], foam: 0xf6eee8, silt: 0x3a3430,
  chop: 0.5, wind: [2.2, 0.8],
  grassBase: 0x4a5230, grassTip: 0x9a8e5a, grass: 0.45,
  scenery: ["volcano", "headland"],
};

export const LOOKS: Record<BeachId, Look> = { dunes, lagoon, nordic, moonlit, volcanic };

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
function mixHex(a: number, b: number, t: number, out: THREE.Color, k = 1): THREE.Color {
  ca.setHex(a); cb.setHex(b);
  return out.copy(ca).lerp(cb, t).multiplyScalar(k);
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
    // The sun rises behind the land (left), climbs over the beach and sets over the sea (slightly right).
    azim = -150 + 168 * tt;
    elev = 3.5 + 58 * Math.sin(Math.PI * tt);
    day = Math.min(1, Math.max(0, (elev - Math.min(look.sunElev, 12)) / 34));
    day = day * day * (3 - 2 * day);
    if (look.night > 0.5) elev = 8 + 40 * Math.sin(Math.PI * tt);
  }
  sunDirection(elev, azim, L.sunDir);
  // With a time of day, the low-sun palette is the morning one before midday and the golden one
  // after; the beach's own palette stands in for either if it has none.
  const o = t === null ? look.own : (t < 0.5 ? look.morning : look.golden) ?? look.own, n = look.noon;
  mixHex(o.zenith, n.zenith, day, L.zenith);
  mixHex(o.horizon, n.horizon, day, L.horizon);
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

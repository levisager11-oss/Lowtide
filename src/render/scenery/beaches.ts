// What grows, stands and lives around each beach: one dressing per beach, each with its own
// character. Colours are sRGB hex (picked by eye) turned linear by C().
import type { BeachId } from "../../core/catalog";
import { C, type RGB } from "./geo";
import type { RockPaint } from "./rocks";
import type { FarPaint } from "./far";

export type PlantKind = "cushion" | "spike" | "daisy" | "creeper" | "rosette" | "shrub" | "fern" | "reed" | "broadleaf" | "berryshrub";
export type SeaKind = "branch" | "head" | "tube" | "fan" | "kelp" | "anemone" | "pen" | "weed" | "grass";
export type TreeKind = "pine" | "palm" | "birch" | "rowan" | "bush" | "banana";

export interface Species {
  kind: PlantKind;
  leaf: RGB;
  /** Flower / berry / tip colours (instance tints). */
  tints: RGB[];
  /** Relative share among the flowers. */
  weight: number;
  /** Size range (instance scale, m). */
  size: [number, number];
}

export interface SeaSpecies {
  kind: SeaKind;
  tints: RGB[];
  weight: number;
  size: [number, number];
  /** Deepest bed it grows on (m below low tide) and shallowest. */
  depth: [number, number];
  leaf?: RGB;
}

export interface TreeSpec {
  kind: TreeKind;
  leaf: RGB;
  /** [x, z, height] spots; negative z is inland. */
  spots: [number, number, number][];
  flowers?: RGB;
}

export interface Dressing {
  seed: number;
  grass: { base: RGB; tip: RGB; density: number; height: number };
  /** Overall flower density (0..1.5). */
  bloom: number;
  species: Species[];
  trees: TreeSpec[];
  rock: RockPaint;
  pebble: RGB[];
  mossyPebbles?: RGB;
  reef: SeaSpecies[];
  reefDensity: number;
  seabed: { urchin: RGB[]; star: RGB[]; shell: RGB[] };
  far: FarPaint;
  /** Woodwork */
  lamp: "torch" | "lantern";
  boat: { hull: RGB; stripe: RGB; upturned: boolean };
  groynes: boolean;
  jetty: boolean;
  perch: boolean;
  basalt?: boolean;
  /** Small life */
  butterflies: RGB[];
  fireflies: number;
  gulls: number;
  /** Glow of tinted sea life at night (linear). */
  seaGlow: [number, number, number];
  /** Islet with palms far out. */
  islet: boolean;
}

const WHITE = C(0xf8f4ee), PINK = C(0xf28cb4), ROSE = C(0xe8608e), PURPLE = C(0x9a6ad8), LAV = C(0xb8a2ee), YELLOW = C(0xf6c445), GOLD = C(0xf2a62c);
const CORAL = C(0xff7a62), ORANGE = C(0xff9a3c), CREAM = C(0xf6e8cc), CPINK = C(0xff8ab0), RED = C(0xe8453a), MAG = C(0xd64aa0);

export const DRESSINGS: Record<BeachId, Dressing> = {
  dunes: {
    seed: 101,
    grass: { base: C(0x6f8f3c), tip: C(0xe2d690), density: 1, height: 0.75 },
    bloom: 1,
    species: [
      { kind: "cushion", leaf: C(0x5f8a3e), tints: [PINK, ROSE, WHITE], weight: 1.2, size: [0.45, 0.75] },
      { kind: "spike", leaf: C(0x5a8a40), tints: [PURPLE, LAV, PINK, WHITE], weight: 0.9, size: [0.55, 0.9] },
      { kind: "daisy", leaf: C(0x5f9440), tints: [WHITE, WHITE, YELLOW], weight: 1.0, size: [1.0, 1.5] },
      { kind: "creeper", leaf: C(0x6c9a48), tints: [MAG, PINK, YELLOW], weight: 0.9, size: [1.2, 1.8] },
      { kind: "shrub", leaf: C(0x6f8f4a), tints: [YELLOW, GOLD], weight: 0.45, size: [0.45, 0.80] },
      { kind: "rosette", leaf: C(0x7aa86a), tints: [C(0xd8707a), C(0xe8c060)], weight: 0.3, size: [0.25, 0.40] },
    ],
    trees: [
      { kind: "pine", leaf: C(0x3a6e3c), spots: [[-16, -15, 7.5], [-22, -12, 9], [14, -17, 8], [22, -13, 9.5], [-9, -21, 7], [6, -24, 8.5], [30, -20, 10], [-30, -19, 9], [-38, -10, 8]] },
      { kind: "bush", leaf: C(0x6a9446), spots: [[-11.5, -9, 1.3], [12, -9.5, 1.5], [17, -6, 1.1], [-15, -5.5, 1.2], [9, -13, 1.3]], flowers: YELLOW },
    ],
    rock: { base: C(0xc8946a), top: C(0xecc89c), under: C(0x8a5e58), moss: C(0x8aa84e), lichen: C(0xf2b84a), barnacle: C(0xf0e8dc) },
    pebble: [C(0xd8b08a), C(0xc89878), C(0xe8d0b0), C(0xb88a80)],
    reef: [
      { kind: "grass", tints: [C(0xffffff)], weight: 1.4, size: [0.4, 0.75], depth: [0.05, 1.4], leaf: C(0x5a9a4a) },
      { kind: "branch", tints: [CORAL, CPINK, CREAM], weight: 0.8, size: [0.45, 0.8], depth: [0.2, 2.2] },
      { kind: "head", tints: [ORANGE, CREAM, C(0xe8b05a)], weight: 0.5, size: [0.3, 0.5], depth: [0.1, 2.4] },
      { kind: "tube", tints: [CPINK, MAG, ORANGE], weight: 0.5, size: [0.5, 0.9], depth: [0.2, 2.2] },
      { kind: "fan", tints: [C(0xb060d0), CORAL], weight: 0.35, size: [0.5, 0.8], depth: [0.4, 2.4] },
    ],
    reefDensity: 1,
    seabed: { urchin: [C(0x6a3a7a), C(0x3a2a4a)], star: [ORANGE, RED, C(0xb060c0)], shell: [CREAM, C(0xf2c0a0), C(0xf0d8e0)] },
    far: { cliff: C(0xd8a070), strata: C(0xb87850), top: C(0x6f9a42), topLit: C(0xa8c460), base: C(0x6a5048), trees: C(0x3a6a3a), treeKind: "pine" },
    lamp: "torch",
    boat: { hull: C(0x1f8a8a), stripe: C(0xc8442f), upturned: false },
    groynes: true, jetty: false, perch: true,
    butterflies: [C(0xf6c445), C(0xffffff), C(0xf28c28), C(0x8fb8f0)],
    fireflies: 0, gulls: 6, seaGlow: [0, 0, 0], islet: false,
  },

  lagoon: {
    seed: 202,
    grass: { base: C(0x4f8a34), tip: C(0xb9cf72), density: 0.5, height: 0.55 },
    bloom: 1.1,
    species: [
      { kind: "broadleaf", leaf: C(0x3f9a3c), tints: [C(0xffffff)], weight: 0.8, size: [0.90, 1.40] },
      { kind: "berryshrub", leaf: C(0x3f8a3a), tints: [RED, C(0xff5a80), ORANGE, YELLOW], weight: 1.0, size: [0.60, 1.00] },
      { kind: "creeper", leaf: C(0x4f9a40), tints: [C(0xd060c0), MAG, C(0xff8ad0)], weight: 1.2, size: [1.26, 1.96] },
      { kind: "rosette", leaf: C(0x6aa880), tints: [C(0xf0e070), C(0xe87050)], weight: 0.6, size: [0.35, 0.60] },
      { kind: "fern", leaf: C(0x4fa040), tints: [C(0xffffff)], weight: 0.5, size: [0.60, 0.90] },
      { kind: "daisy", leaf: C(0x4f9440), tints: [YELLOW, ORANGE, WHITE], weight: 0.6, size: [0.98, 1.40] },
    ],
    trees: [
      { kind: "palm", leaf: C(0x4f9a38), spots: [[-7.6, -3.4, 7.2], [9.2, -6.2, 8.4], [-12.5, -9.5, 9], [14, -11, 7.6], [-24, -14, 8.5], [27, -16, 9.5], [-36, -8, 8], [39, -10, 7], [-18, -20, 10], [20, -24, 9]] },
      { kind: "banana", leaf: C(0x5aa83c), spots: [[-10, -6.5, 2.2], [12.5, -8, 2.6], [-15, -12, 2.4], [17, -12.5, 2.0], [-21, -9, 2.4]] },
      { kind: "bush", leaf: C(0x3f8a3a), spots: [[-13, -4.5, 1.2], [11, -4.2, 1.1], [16, -9, 1.4]], flowers: C(0xff5a70) },
    ],
    rock: { base: C(0xd8c4a4), top: C(0xf0e2c8), under: C(0x9a8070), moss: C(0x6aa04a), lichen: C(0xf0c080), barnacle: C(0xffffff) },
    pebble: [C(0xf0e0c8), C(0xe8d0c0), C(0xd8c0a8), C(0xf8f0e0)],
    reef: [
      { kind: "branch", tints: [CORAL, CPINK, C(0xb070e0), CREAM, ORANGE], weight: 1.2, size: [0.5, 0.95], depth: [0.15, 2.4] },
      { kind: "head", tints: [ORANGE, C(0x9ad070), CREAM, C(0xffc060)], weight: 0.6, size: [0.3, 0.55], depth: [0.1, 2.6] },
      { kind: "tube", tints: [MAG, C(0x60c0e0), CPINK, YELLOW], weight: 0.8, size: [0.5, 1.0], depth: [0.2, 2.4] },
      { kind: "fan", tints: [C(0xb050d0), CORAL, C(0xffb040)], weight: 0.6, size: [0.6, 1.0], depth: [0.4, 2.6] },
      { kind: "grass", tints: [C(0xffffff)], weight: 0.7, size: [0.4, 0.7], depth: [0.05, 1.0], leaf: C(0x5aa850) },
    ],
    reefDensity: 1.4,
    seabed: { urchin: [C(0x2a2040), C(0x5a2a6a)], star: [ORANGE, RED, C(0x4a70d0), YELLOW], shell: [CREAM, C(0xffc0b0), C(0xffffff)] },
    far: { cliff: C(0xe6d4b0), strata: C(0xc8a888), top: C(0x3f9a40), topLit: C(0x7ac060), base: C(0x8a7a60), trees: C(0x3a8a3a), treeKind: "palm" },
    lamp: "torch",
    boat: { hull: C(0xf28c28), stripe: C(0x1f5d66), upturned: false },
    groynes: false, jetty: true, perch: false,
    butterflies: [C(0x3a8af0), C(0xf6c445), C(0xff6a3a), C(0xffffff)],
    fireflies: 0, gulls: 3, seaGlow: [0, 0, 0], islet: true,
  },

  nordic: {
    seed: 303,
    grass: { base: C(0x6a7a40), tip: C(0xd0c890), density: 1.2, height: 0.7 },
    bloom: 0.9,
    species: [
      { kind: "cushion", leaf: C(0x5a6e40), tints: [C(0xb05ab0), C(0xc878c8), C(0x9a4aa0)], weight: 1.6, size: [0.56, 0.91] },   // heather
      { kind: "cushion", leaf: C(0x5a7e48), tints: [PINK, ROSE, WHITE], weight: 0.7, size: [0.42, 0.63] },                      // thrift
      { kind: "spike", leaf: C(0x5a7a48), tints: [C(0x7a6ad8), C(0xd070c0)], weight: 0.5, size: [0.46, 0.75] },
      { kind: "daisy", leaf: C(0x5a8440), tints: [WHITE, WHITE, YELLOW], weight: 0.6, size: [0.84, 1.26] },
      { kind: "shrub", leaf: C(0x5a7038), tints: [YELLOW, GOLD], weight: 0.6, size: [0.50, 0.85] },                             // gorse
    ],
    trees: [
      { kind: "birch", leaf: C(0x88b050), spots: [[-15, -14, 7], [-19, -18, 8.5], [13, -16, 7.5], [19, -12, 6.5], [-26, -12, 8], [26, -20, 9], [5, -22, 7], [-8, -24, 8]] },
      { kind: "rowan", leaf: C(0x4f7a3a), spots: [[-11.5, -10.5, 4.5], [16, -9, 5], [-22, -8, 5.5]], flowers: C(0xe8402a) },
      { kind: "pine", leaf: C(0x2f5a3a), spots: [[30, -14, 10], [-32, -16, 11], [-3, -28, 9]] },
    ],
    rock: { base: C(0xa8908a), top: C(0xd0c0b8), under: C(0x6a5a68), moss: C(0x7a9a48), lichen: C(0xe8c050), barnacle: C(0xe8e4dc) },
    pebble: [C(0xa89890), C(0x8a8090), C(0xc0b0a0), C(0x9a8070)],
    mossyPebbles: C(0x6a9040),
    reef: [
      { kind: "kelp", tints: [C(0xffffff)], weight: 0.8, size: [0.8, 1.3], depth: [0.6, 2.6], leaf: C(0x8a7a2a) },
      { kind: "grass", tints: [C(0xffffff)], weight: 1.0, size: [0.4, 0.7], depth: [0.05, 1.4], leaf: C(0x6a8a3a) },
      { kind: "anemone", tints: [C(0xe85a5a), C(0xf0a060), C(0xf0f0e0)], weight: 0.5, size: [0.5, 0.8], depth: [0.2, 2.2] },
      { kind: "weed", tints: [C(0xc84a4a), C(0xb05a3a)], weight: 0.8, size: [0.3, 0.5], depth: [0.1, 2.0] },
      { kind: "head", tints: [C(0xd88aa0), C(0xc8a0b8), C(0xe8c0a0)], weight: 0.5, size: [0.3, 0.5], depth: [0.2, 2.4] },        // soft corals
      { kind: "fan", tints: [C(0xe87a8a), C(0xf0b0a0)], weight: 0.35, size: [0.5, 0.8], depth: [0.5, 2.6] },
    ],
    reefDensity: 1.5,
    seabed: { urchin: [C(0x8a3a6a), C(0x6a5a2a)], star: [C(0xe86a3a), C(0xc04a6a), C(0xf0a040)], shell: [C(0x3a3a5a), CREAM, C(0xd0c0b0)] },
    far: { cliff: C(0x9a8a88), strata: C(0x7a6a74), top: C(0x6a8a4a), topLit: C(0x9ab060), base: C(0x4a4450), trees: C(0x2f5a3a), treeKind: "pine" },
    lamp: "lantern",
    boat: { hull: C(0xc8442f), stripe: C(0xf4ede0), upturned: true },
    groynes: true, jetty: false, perch: true,
    butterflies: [C(0xffffff), C(0xf6c445)],
    fireflies: 0, gulls: 7, seaGlow: [0, 0, 0], islet: false,
  },

  moonlit: {
    seed: 404,
    grass: { base: C(0x4a6450), tip: C(0xb0c0a8), density: 0.9, height: 0.7 },
    bloom: 1.0,
    species: [
      { kind: "shrub", leaf: C(0x9ab0b0), tints: [C(0xf0f0ff), C(0xd8d0ff)], weight: 1.1, size: [0.50, 0.85] },                  // silver shrubs
      { kind: "reed", leaf: C(0x6a8070), tints: [C(0x8a6a50)], weight: 0.8, size: [0.80, 1.20] },
      { kind: "daisy", leaf: C(0x5a7a68), tints: [C(0xf8f8ff), C(0xfff0b0), C(0xe0e8ff)], weight: 1.0, size: [0.98, 1.40] },
      { kind: "spike", leaf: C(0x5a7a68), tints: [C(0xd0c8ff), C(0xffffff), C(0xb8d0ff)], weight: 0.8, size: [0.45, 0.75] },
      { kind: "cushion", leaf: C(0x5a7a6a), tints: [C(0xe8e0ff), C(0xffd8f0), C(0xffffff)], weight: 0.8, size: [0.42, 0.70] },
    ],
    trees: [
      { kind: "pine", leaf: C(0x3a5a50), spots: [[-17, -16, 8], [-24, -11, 9.5], [15, -17, 8.5], [24, -14, 9], [-7, -24, 8], [8, -25, 9], [33, -20, 10], [-33, -20, 10]] },
      { kind: "bush", leaf: C(0x9ab8b8), spots: [[-11, -9, 1.3], [11.5, -9.5, 1.4], [16, -5.5, 1.1], [-14.5, -5, 1.2]], flowers: C(0xf8f0ff) },
      { kind: "birch", leaf: C(0x8ab0a0), spots: [[-13, -13, 6], [18, -10, 6.5]] },
    ],
    rock: { base: C(0x7a80a8), top: C(0xb8c0e0), under: C(0x4a4a78), moss: C(0x6a9a8a), lichen: C(0xd8e0f0), barnacle: C(0xe0e8f0) },
    pebble: [C(0x9aa0c0), C(0xb0b8d0), C(0x8a90b0), C(0xc8c8e0)],
    reef: [
      { kind: "anemone", tints: [C(0x60f0ff), C(0xc080ff), C(0x80ffc0), C(0xff80d0)], weight: 1.2, size: [0.5, 0.85], depth: [0.15, 2.4] },
      { kind: "pen", tints: [C(0xa0e0ff), C(0xffc0f0), C(0xc0ffd0)], weight: 1.0, size: [0.6, 1.0], depth: [0.3, 2.6] },
      { kind: "grass", tints: [C(0xffffff)], weight: 1.0, size: [0.4, 0.7], depth: [0.05, 1.4], leaf: C(0x3a7a70) },
      { kind: "head", tints: [C(0x9090e0), C(0x70c0d0)], weight: 0.4, size: [0.35, 0.6], depth: [0.2, 2.4] },
    ],
    reefDensity: 1,
    seabed: { urchin: [C(0x4a3a8a)], star: [C(0xe080f0), C(0x80b0ff), C(0xf0a060)], shell: [C(0xe0e0ff), C(0xffe0f0)] },
    far: { cliff: C(0x5a6094), strata: C(0x484c80), top: C(0x3a6058), topLit: C(0x5a8070), base: C(0x2a2a48), trees: C(0x2a4848), treeKind: "pine" },
    lamp: "lantern",
    boat: { hull: C(0x1f5d66), stripe: C(0xf6c445), upturned: false },
    groynes: false, jetty: true, perch: false,
    butterflies: [],
    fireflies: 60, gulls: 0, seaGlow: [0.25, 0.55, 0.9], islet: false,
  },

  volcanic: {
    seed: 505,
    grass: { base: C(0x6a5a30), tip: C(0xd8a860), density: 0.7, height: 0.6 },
    bloom: 1.2,
    // Lush in its own way: tree ferns, red and bronze leaves, fleshy succulents, fiery flowers.
    species: [
      { kind: "fern", leaf: C(0x5a9a3a), tints: [C(0xffffff)], weight: 1.2, size: [0.65, 1.05] },
      { kind: "fern", leaf: C(0xa0622a), tints: [C(0xffffff)], weight: 0.7, size: [0.55, 0.9] },                                 // bronze fern
      { kind: "shrub", leaf: C(0x8a3a26), tints: [C(0xff8a30), C(0xffc040)], weight: 0.6, size: [0.45, 0.80] },                   // red-leaved
      { kind: "broadleaf", leaf: C(0x8a3a3a), tints: [C(0xffffff)], weight: 0.6, size: [0.8, 1.2] },                               // bronze taro
      { kind: "rosette", leaf: C(0x6a9a90), tints: [C(0xff6a40), C(0xffb040)], weight: 0.9, size: [0.30, 0.50] },                 // succulents
      { kind: "creeper", leaf: C(0x7a9a40), tints: [C(0xff5a3a), C(0xffa030), C(0xffd040)], weight: 0.8, size: [1.12, 1.68] },
      { kind: "spike", leaf: C(0x5a7a3a), tints: [C(0xff5a2a), C(0xffa030)], weight: 0.5, size: [0.5, 0.8] },                     // torch lilies
    ],
    trees: [
      { kind: "bush", leaf: C(0xb8402a), spots: [[-11, -8.5, 1.2], [12, -10, 1.4], [-16, -13, 1.3], [17, -7, 1.0]], flowers: C(0xffb040) },
      { kind: "pine", leaf: C(0x3a5a34), spots: [[-20, -18, 7], [21, -20, 8], [-30, -14, 8.5], [6, -26, 7.5]] },
      { kind: "palm", leaf: C(0x5a8a34), spots: [[-26, -22, 8], [29, -12, 7.5]] },
    ],
    rock: { base: C(0x3a3034), top: C(0x5a4c52), under: C(0x1c1620), moss: C(0x5a7a34), lichen: C(0xd86a3a), barnacle: C(0xd8d0c8) },
    pebble: [C(0x3a3238), C(0x2a2428), C(0x4a3a3a), C(0x5a4038)],
    reef: [
      { kind: "weed", tints: [C(0xd83a2a), C(0xe86a3a), C(0xb02a3a)], weight: 1.4, size: [0.35, 0.6], depth: [0.05, 2.0] },
      { kind: "grass", tints: [C(0xffffff)], weight: 0.6, size: [0.4, 0.6], depth: [0.05, 1.2], leaf: C(0x6a8a3a) },
      { kind: "anemone", tints: [C(0xff7a50), C(0xffd060)], weight: 0.6, size: [0.5, 0.8], depth: [0.2, 2.0] },
      { kind: "tube", tints: [C(0xff9a50), C(0xffd0a0)], weight: 0.4, size: [0.4, 0.7], depth: [0.3, 2.2] },
    ],
    reefDensity: 0.8,
    seabed: { urchin: [C(0x1a1420), C(0x6a2a3a)], star: [C(0xff6a30), C(0xffb040)], shell: [C(0xf0e0d0), C(0xd09070)] },
    far: { cliff: C(0x3a2c38), strata: C(0x6a3a30), top: C(0x5a6a38), topLit: C(0x7a8a48), base: C(0x1a1418), trees: C(0x3a5030), treeKind: "pine" },
    lamp: "torch",
    boat: { hull: C(0xf4ede0), stripe: C(0xc8442f), upturned: false },
    groynes: true, jetty: false, perch: false, basalt: true,
    butterflies: [C(0xff6a30), C(0xffc040)],
    fireflies: 0, gulls: 3, seaGlow: [0, 0, 0], islet: false,
  },

  // Coral Cove: a soft pink beach under palms, with sea grape and hibiscus behind it and the
  // richest coral garden of all in the shallows.
  coral: {
    seed: 606,
    grass: { base: C(0x4f8a3a), tip: C(0xc0d080), density: 0.45, height: 0.5 },
    bloom: 1.25,
    species: [
      { kind: "broadleaf", leaf: C(0x4a9a44), tints: [C(0xffffff)], weight: 0.9, size: [0.9, 1.4] },                             // sea grape
      { kind: "berryshrub", leaf: C(0x3f8a3a), tints: [C(0xff4a7a), C(0xff7aa8), RED, C(0xffd0e0)], weight: 1.2, size: [0.6, 1.0] },    // hibiscus
      { kind: "creeper", leaf: C(0x4f9a40), tints: [C(0xff6ab0), MAG, C(0xffb0d8)], weight: 1.3, size: [1.26, 1.96] },           // beach morning glory
      { kind: "rosette", leaf: C(0x6aa880), tints: [C(0xffa0c0), C(0xf0e070)], weight: 0.6, size: [0.35, 0.6] },
      { kind: "daisy", leaf: C(0x4f9440), tints: [WHITE, C(0xffd0e0), YELLOW], weight: 0.6, size: [0.98, 1.4] },
    ],
    trees: [
      { kind: "palm", leaf: C(0x4f9a38), spots: [[-8.2, -4.4, 7.6], [10, -5.6, 8.2], [-13, -10, 9.2], [15, -12, 7.8], [-23, -15, 8.6], [26, -15, 9.4], [-35, -9, 8.2], [38, -11, 7.4], [-19, -21, 10], [21, -23, 9]] },
      { kind: "bush", leaf: C(0x3f8a3a), spots: [[-12, -5.2, 1.2], [12.5, -4.6, 1.1], [17, -8.6, 1.4], [-16, -7.4, 1.3]], flowers: C(0xff6aa0) },
      { kind: "banana", leaf: C(0x5aa83c), spots: [[-10.5, -7.5, 2.2], [13.5, -8.5, 2.4]] },
    ],
    rock: { base: C(0xe0c4b8), top: C(0xf6e4dc), under: C(0xa08080), moss: C(0x6aa04a), lichen: C(0xf0a0b0), barnacle: C(0xffffff) },
    pebble: [C(0xf6d0d0), C(0xe8a0a8), C(0xfff0f0), C(0xf0b8b0)],
    reef: [
      { kind: "branch", tints: [CPINK, C(0xff6a8a), C(0xffb0c8), CREAM, CORAL], weight: 1.5, size: [0.5, 1.0], depth: [0.1, 2.4] },
      { kind: "head", tints: [C(0xffc0d0), C(0xf0a0b0), CREAM, C(0xc0e0a0)], weight: 0.8, size: [0.3, 0.6], depth: [0.1, 2.6] },
      { kind: "fan", tints: [C(0xd060c0), C(0xff7aa0), C(0xb070e0)], weight: 0.8, size: [0.6, 1.0], depth: [0.3, 2.6] },
      { kind: "tube", tints: [MAG, CPINK, C(0x60c0e0)], weight: 0.6, size: [0.5, 0.9], depth: [0.2, 2.4] },
      { kind: "anemone", tints: [C(0xff80d0), C(0x80ffd0)], weight: 0.5, size: [0.5, 0.8], depth: [0.2, 2.2] },
      { kind: "grass", tints: [C(0xffffff)], weight: 0.6, size: [0.4, 0.7], depth: [0.05, 1.0], leaf: C(0x5aa850) },
    ],
    reefDensity: 1.6,
    seabed: { urchin: [C(0x6a2a6a), C(0x2a2040)], star: [C(0xff6a8a), ORANGE, C(0xb060c0)], shell: [C(0xffd0e0), CREAM, C(0xffffff)] },
    far: { cliff: C(0xe8cfc0), strata: C(0xd0a8a0), top: C(0x3f9a40), topLit: C(0x7ac060), base: C(0x8a7070), trees: C(0x3a8a3a), treeKind: "palm" },
    lamp: "lantern",
    boat: { hull: C(0xfaf4ee), stripe: C(0xf28cb4), upturned: false },
    groynes: false, jetty: true, perch: false,
    butterflies: [C(0xff8ab0), C(0x3a8af0), C(0xffffff), C(0xf6c445)],
    fireflies: 0, gulls: 2, seaGlow: [0, 0, 0], islet: true,
  },

  // The Desert Delta: red clay flats, date palms and tamarisk by the river, reeds along its
  // banks, succulents and spiny shrubs on the dry ground, red cliffs far behind.
  delta: {
    seed: 707,
    grass: { base: C(0x8a7a3a), tip: C(0xe0c880), density: 0.45, height: 0.6 },
    bloom: 0.7,
    species: [
      { kind: "reed", leaf: C(0x7a8a48), tints: [C(0x8a6a40)], weight: 1.1, size: [0.8, 1.2] },
      { kind: "rosette", leaf: C(0x7aa090), tints: [C(0xff7a40), C(0xf6c445)], weight: 1.0, size: [0.3, 0.5] },                   // agaves
      { kind: "shrub", leaf: C(0x8a8a50), tints: [C(0xf6c445), C(0xe8a040)], weight: 0.8, size: [0.45, 0.8] },                    // desert broom
      { kind: "spike", leaf: C(0x7a8a50), tints: [C(0xff6a3a), C(0xffa040)], weight: 0.5, size: [0.5, 0.8] },                     // desert lilies
      { kind: "cushion", leaf: C(0x7a8a5a), tints: [C(0xe870a0), C(0xf0a0c0)], weight: 0.5, size: [0.4, 0.65] },                  // tamarisk pink
    ],
    trees: [
      { kind: "palm", leaf: C(0x6a8a3a), spots: [[-9.5, -4.6, 7.4], [-13, -0.2, 8.6], [-20, -5.8, 9], [-27, -1.4, 8], [11, -8.5, 8], [17, -13, 9], [-34, -7, 9.4], [30, -16, 8.4]] },
      { kind: "bush", leaf: C(0x8a9a5a), spots: [[-11.8, -6.8, 1.2], [12, -6, 1.3], [16, -9, 1.1], [-17, -3.8, 1.3]], flowers: C(0xf0a0c0) },
    ],
    rock: { base: C(0xb8603a), top: C(0xe09060), under: C(0x6a3024), moss: C(0x8a9a4a), lichen: C(0xf2c060), barnacle: C(0xf0e4d8) },
    pebble: [C(0x9a5a3c), C(0xc08060), C(0x6a4a3a), C(0xd8b090)],
    reef: [
      { kind: "grass", tints: [C(0xffffff)], weight: 1.4, size: [0.4, 0.75], depth: [0.05, 1.4], leaf: C(0x6a9a4a) },
      { kind: "weed", tints: [C(0xb06a3a), C(0x8a7a3a)], weight: 0.9, size: [0.3, 0.55], depth: [0.05, 2.0] },
      { kind: "head", tints: [C(0xe8b070), C(0xd09060)], weight: 0.4, size: [0.3, 0.5], depth: [0.2, 2.4] },
      { kind: "fan", tints: [C(0xe08050), C(0xf0c080)], weight: 0.3, size: [0.5, 0.8], depth: [0.5, 2.6] },
    ],
    reefDensity: 0.7,
    seabed: { urchin: [C(0x3a2a2a), C(0x6a3a2a)], star: [ORANGE, C(0xe8603a)], shell: [CREAM, C(0xe8c0a0)] },
    far: { cliff: C(0xc0603a), strata: C(0x8a3a24), top: C(0xd8a060), topLit: C(0xf0c080), base: C(0x6a3024), trees: C(0x6a7a3a), treeKind: "palm" },
    lamp: "torch",
    boat: { hull: C(0x1f7a8a), stripe: C(0xf6c445), upturned: true },
    groynes: false, jetty: false, perch: true,
    butterflies: [C(0xf6c445), C(0xff8a3a), C(0xffffff)],
    fireflies: 0, gulls: 4, seaGlow: [0, 0, 0], islet: false,
  },
};

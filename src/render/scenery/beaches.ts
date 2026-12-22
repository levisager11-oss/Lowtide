// What grows, stands and lives around each beach: one dressing per beach, each with its own
// character. Colours are sRGB hex (picked by eye) turned linear by C().
import type { BeachId } from "../../core/catalog";
import { C, type RGB } from "./geo";
import type { RockPaint } from "./rocks";
import type { BushFlower } from "./trees";
import type { FarPaint } from "./far";

export type PlantKind = "cushion" | "spike" | "daisy" | "creeper" | "rosette" | "bromeliad" | "shrub" | "hibiscus" | "bougain" | "frangipani" | "seagrape" | "fern" | "reed" | "broadleaf" | "monstera" | "bird" | "ginger" | "berryshrub";
export type SeaKind = "branch" | "table" | "head" | "leaf" | "tube" | "fan" | "kelp" | "anemone" | "pen" | "weed" | "grass";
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
  /** What kind of flowers (bushes). */
  bloom?: BushFlower;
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
    grass: { base: C(0x4f8a34), tip: C(0xa8c45a), density: 0.8, height: 0.68 },
    bloom: 1.1,
    species: [
      { kind: "hibiscus", leaf: C(0x3f8a34), tints: [C(0xff3a3a), C(0xff5a86), C(0xffb52a)], weight: 1.0, size: [0.6, 0.95] },
      { kind: "creeper", leaf: C(0x4f9a3a), tints: [C(0xd858b8), MAG, C(0xff8ad0)], weight: 1.2, size: [1.3, 1.9] },           // beach morning glory
      { kind: "daisy", leaf: C(0x5a9a3a), tints: [YELLOW, C(0xffd23a), WHITE], weight: 0.9, size: [1.0, 1.5] },                 // beach sunflowers
      { kind: "seagrape", leaf: C(0x5a9a44), tints: [C(0x8a3a6a), C(0x6aa040)], weight: 0.7, size: [0.6, 0.95] },
      { kind: "rosette", leaf: C(0x7ab08a), tints: [C(0xd8606a), C(0xe8c060)], weight: 0.6, size: [0.5, 0.8] },                 // agaves
      { kind: "bird", leaf: C(0x3f8a44), tints: [C(0xff7a14), C(0xff9420)], weight: 0.5, size: [0.8, 1.1] },
    ],
    trees: [
      { kind: "palm", leaf: C(0x559c34), spots: [[-7.9, -4.2, 7.0], [10.4, -6.8, 8.0], [-14, -10, 9], [15.5, -12, 7.4], [-24, -15, 9], [27, -17, 9.6], [-37, -9, 8], [36, -12, 8.4], [-19, -22, 9.6], [6, -25, 9], [20, -25, 10]] },
      { kind: "bush", leaf: C(0x3f8a34), spots: [[-12.5, -6.6, 1.35], [12.6, -5.2, 1.25]], flowers: C(0xf0348c), bloom: "bougain" },
      { kind: "bush", leaf: C(0x4a943a), spots: [[17, -8.6, 1.3], [-16.5, -7.4, 1.25], [9, -13, 1.3]], flowers: C(0xff4a3a), bloom: "hibiscus" },
      { kind: "banana", leaf: C(0x5aa83c), spots: [[-10.6, -9.4, 2.5], [14, -9.4, 2.3]] },
    ],
    rock: { base: C(0xc8a07a), top: C(0xf2dcb8), under: C(0x8a6658), moss: C(0x7aa84a), lichen: C(0xf2c25a), barnacle: C(0xf4eee2) },
    pebble: [C(0xe8cfae), C(0xd8b090), C(0xf2e2c8), C(0xc8a094)],
    reef: [
      { kind: "branch", tints: [CORAL, CPINK, C(0xffb43a), C(0xc070e8)], weight: 1.0, size: [0.6, 1.0], depth: [0.15, 2.4] },
      { kind: "grass", tints: [C(0xffffff)], weight: 0.8, size: [0.4, 0.75], depth: [0.05, 1.2], leaf: C(0x5aa84a) },
      { kind: "table", tints: [C(0x5ac8b8), C(0xe8a860), C(0xb088e8)], weight: 0.6, size: [0.7, 1.1], depth: [0.3, 2.4] },
      { kind: "head", tints: [C(0xffa83a), C(0x8ad070), C(0xe8b05a)], weight: 0.7, size: [0.5, 0.85], depth: [0.1, 2.6] },
      { kind: "tube", tints: [MAG, C(0x5a8af0), C(0xffd23a)], weight: 0.6, size: [0.6, 1.0], depth: [0.2, 2.4] },
      { kind: "fan", tints: [C(0xc050e0), C(0xff5a5a)], weight: 0.5, size: [0.7, 1.1], depth: [0.35, 2.6] },
      { kind: "leaf", tints: [C(0xf07ab0), C(0xf0a040)], weight: 0.5, size: [0.7, 1.1], depth: [0.2, 2.4] },
    ],
    reefDensity: 1.15,
    seabed: { urchin: [C(0x6a3a8a), C(0x2a2050)], star: [ORANGE, RED, C(0x4a78e0)], shell: [CREAM, C(0xffb89a), C(0xf8d8e8)] },
    far: { cliff: C(0xd8b48a), strata: C(0xb88a62), top: C(0x4f9a3c), topLit: C(0x9ccc58), base: C(0x7a6a58), trees: C(0x3f8a34), treeKind: "palm" },
    lamp: "torch",
    boat: { hull: C(0x1f9aa0), stripe: C(0xff6a3c), upturned: false },
    groynes: true, jetty: false, perch: true,
    butterflies: [C(0xf6c445), C(0xffffff), C(0xff7a28), C(0x4a9af8)],
    fireflies: 0, gulls: 5, seaGlow: [0, 0, 0], islet: true,
  },

  lagoon: {
    seed: 202,
    grass: { base: C(0x4f8a34), tip: C(0xb9cf72), density: 0.5, height: 0.55 },
    bloom: 1.1,
    species: [
      { kind: "monstera", leaf: C(0x2f8a36), tints: [C(0xffffff)], weight: 1.0, size: [0.85, 1.3] },
      { kind: "hibiscus", leaf: C(0x3a8a34), tints: [C(0xff2f3f), C(0xffa01e), C(0xffe04a)], weight: 0.9, size: [0.65, 1.0] },
      { kind: "bird", leaf: C(0x3a8f48), tints: [C(0xff7a14), C(0xff9420)], weight: 0.9, size: [0.85, 1.2] },
      { kind: "creeper", leaf: C(0x4f9a3c), tints: [C(0xb060e0), MAG, C(0xff8ad0)], weight: 1.0, size: [1.3, 1.95] },
      { kind: "bromeliad", leaf: C(0x4fa048), tints: [C(0xff3a4a), C(0xff7a2a)], weight: 0.7, size: [0.55, 0.85] },
      { kind: "fern", leaf: C(0x4fa438), tints: [C(0xffffff)], weight: 0.6, size: [0.7, 1.05] },
      { kind: "frangipani", leaf: C(0x4a9440), tints: [C(0xffffff), C(0xffe6ee)], weight: 0.6, size: [0.65, 0.95] },
    ],
    trees: [
      { kind: "palm", leaf: C(0x4f9a38), spots: [[-7.6, -3.4, 7.2], [9.2, -6.2, 8.4], [-12.5, -9.5, 9], [14, -11, 7.6], [-24, -14, 8.5], [27, -16, 9.5], [-36, -8, 8], [39, -10, 7], [-18, -20, 10], [20, -24, 9]] },
      { kind: "banana", leaf: C(0x5aa83c), spots: [[-10, -6.5, 2.2], [12.5, -8, 2.6], [-15, -12, 2.4], [17, -12.5, 2.0], [-21, -9, 2.4]] },
      { kind: "bush", leaf: C(0x3f8a3a), spots: [[-13, -4.5, 1.2], [16, -9, 1.4]], flowers: C(0xff2f3f), bloom: "hibiscus" },
      { kind: "bush", leaf: C(0x3f8a3a), spots: [[11.4, -4.4, 1.2]], flowers: C(0xff8a1e), bloom: "bougain" },
    ],
    rock: { base: C(0xd8c4a4), top: C(0xf0e2c8), under: C(0x9a8070), moss: C(0x6aa04a), lichen: C(0xf0c080), barnacle: C(0xffffff) },
    pebble: [C(0xf0e0c8), C(0xe8d0c0), C(0xd8c0a8), C(0xf8f0e0)],
    reef: [
      { kind: "branch", tints: [CORAL, CPINK, C(0xb070f0), C(0x5ab0f0), ORANGE], weight: 1.2, size: [0.6, 1.1], depth: [0.15, 2.4] },
      { kind: "table", tints: [C(0x58d0b8), C(0xf0b060), C(0xb090f0)], weight: 0.8, size: [0.75, 1.25], depth: [0.25, 2.5] },
      { kind: "head", tints: [ORANGE, C(0x8ad860), C(0xffc040)], weight: 0.7, size: [0.5, 0.9], depth: [0.1, 2.6] },
      { kind: "tube", tints: [MAG, C(0x3a9af0), C(0xffd22a)], weight: 0.8, size: [0.6, 1.1], depth: [0.2, 2.4] },
      { kind: "fan", tints: [C(0xb840e8), C(0xff5a4a), C(0xffb040)], weight: 0.6, size: [0.7, 1.15], depth: [0.35, 2.6] },
      { kind: "leaf", tints: [C(0xf080c0), C(0xf0a030), C(0x90d060)], weight: 0.6, size: [0.7, 1.15], depth: [0.2, 2.4] },
      { kind: "anemone", tints: [C(0xff8ad8), C(0x7affc8)], weight: 0.5, size: [0.7, 1.0], depth: [0.2, 2.2] },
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
      { kind: "cushion", leaf: C(0x5a6e40), tints: [C(0xb05ab0), C(0xc878c8), C(0x9a4aa0)], weight: 1.6, size: [0.62, 1.0] },   // heather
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
      { kind: "head", tints: [C(0xe88aa8), C(0xd0a0c8), C(0xf0c0a0)], weight: 0.5, size: [0.45, 0.75], depth: [0.2, 2.4] },        // soft corals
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
    // A garden for the night: silver leaves and white flowers that hold the moonlight.
    species: [
      { kind: "frangipani", leaf: C(0x5a9078), tints: [C(0xffffff), C(0xf0e8ff)], weight: 1.1, size: [0.65, 1.0] },
      { kind: "shrub", leaf: C(0x9ab8b8), tints: [C(0xf0f0ff), C(0xd8d0ff)], weight: 0.7, size: [0.55, 0.85] },                 // silver shrubs
      { kind: "broadleaf", leaf: C(0x4f8a80), tints: [C(0xffffff)], weight: 0.7, size: [0.85, 1.25] },
      { kind: "reed", leaf: C(0x6a8a78), tints: [C(0x8a6a50)], weight: 0.5, size: [0.80, 1.20] },
      { kind: "daisy", leaf: C(0x5a8a74), tints: [C(0xf8f8ff), C(0xfff0b0), C(0xe0e8ff)], weight: 0.9, size: [0.98, 1.40] },
      { kind: "creeper", leaf: C(0x5a9080), tints: [C(0xe0d8ff), C(0xffffff), C(0xc0b8ff)], weight: 0.9, size: [1.2, 1.8] },    // moonflowers
    ],
    trees: [
      { kind: "palm", leaf: C(0x4a8a78), spots: [[-8.4, -4.8, 7.4], [10.8, -7.2, 8.2], [-15, -12, 9], [16, -13, 8], [-25, -14, 9.4], [27, -15, 9], [-34, -9, 8.6], [36, -12, 9], [-18, -23, 10], [8, -25, 9]] },
      { kind: "bush", leaf: C(0x7ab0a8), spots: [[-12, -7.4, 1.3], [12.6, -5.4, 1.25], [17, -8.5, 1.2]], flowers: C(0xffffff), bloom: "frangipani" },
    ],
    rock: { base: C(0x7a80a8), top: C(0xb8c0e0), under: C(0x4a4a78), moss: C(0x6a9a8a), lichen: C(0xd8e0f0), barnacle: C(0xe0e8f0) },
    pebble: [C(0x9aa0c0), C(0xb0b8d0), C(0x8a90b0), C(0xc8c8e0)],
    reef: [
      { kind: "anemone", tints: [C(0x60f0ff), C(0xc080ff), C(0x80ffc0), C(0xff80d0)], weight: 1.2, size: [0.5, 0.85], depth: [0.15, 2.4] },
      { kind: "pen", tints: [C(0xa0e0ff), C(0xffc0f0), C(0xc0ffd0)], weight: 1.0, size: [0.6, 1.0], depth: [0.3, 2.6] },
      { kind: "grass", tints: [C(0xffffff)], weight: 1.0, size: [0.4, 0.7], depth: [0.05, 1.4], leaf: C(0x3a7a70) },
      { kind: "head", tints: [C(0x9090e0), C(0x70c0d0)], weight: 0.4, size: [0.45, 0.8], depth: [0.2, 2.4] },
      { kind: "branch", tints: [C(0x70b0ff), C(0xb080ff)], weight: 0.6, size: [0.55, 0.95], depth: [0.2, 2.4] },
    ],
    reefDensity: 1,
    seabed: { urchin: [C(0x4a3a8a)], star: [C(0xe080f0), C(0x80b0ff), C(0xf0a060)], shell: [C(0xe0e0ff), C(0xffe0f0)] },
    far: { cliff: C(0x5a6094), strata: C(0x484c80), top: C(0x3a6058), topLit: C(0x5a8070), base: C(0x2a2a48), trees: C(0x2f5a50), treeKind: "palm" },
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
      { kind: "fern", leaf: C(0x5aa034), tints: [C(0xffffff)], weight: 1.0, size: [0.8, 1.25] },
      { kind: "fern", leaf: C(0xa8622a), tints: [C(0xffffff)], weight: 0.5, size: [0.6, 1.0] },                                  // bronze fern
      { kind: "ginger", leaf: C(0x3f8a38), tints: [C(0xff2a2a), C(0xff4a5a)], weight: 1.0, size: [0.85, 1.25] },                 // torch ginger
      { kind: "hibiscus", leaf: C(0x3f7a30), tints: [C(0xff3a1e), C(0xffa01e)], weight: 0.8, size: [0.6, 0.95] },
      { kind: "broadleaf", leaf: C(0x7a2f3a), tints: [C(0xffffff)], weight: 0.6, size: [0.8, 1.2] },                              // dark taro
      { kind: "bromeliad", leaf: C(0x5a9a4a), tints: [C(0xff3a2a), C(0xffb030)], weight: 0.8, size: [0.5, 0.8] },
      { kind: "creeper", leaf: C(0x6a9a3a), tints: [C(0xff5a3a), C(0xffa030), C(0xffd040)], weight: 0.8, size: [1.12, 1.68] },
    ],
    trees: [
      { kind: "bush", leaf: C(0x4a8a34), spots: [[-11.4, -8.5, 1.3], [12.4, -6.4, 1.25]], flowers: C(0xff4a1e), bloom: "bougain" },
      { kind: "bush", leaf: C(0x9a3428), spots: [[-16, -13, 1.3], [17, -8.6, 1.1]], flowers: C(0xffb040) },
      { kind: "palm", leaf: C(0x559234), spots: [[-8.6, -4.6, 7.2], [10.6, -8.2, 8], [-15.5, -10, 8.8], [20, -14, 8.6], [-27, -16, 9], [31, -13, 8.4], [-20, -24, 9.6], [7, -26, 9]] },
      { kind: "banana", leaf: C(0x5aa038), spots: [[14.4, -10.4, 2.4], [-13, -11.6, 2.5]] },
    ],
    rock: { base: C(0x3a3034), top: C(0x5a4c52), under: C(0x1c1620), moss: C(0x5a7a34), lichen: C(0xd86a3a), barnacle: C(0xd8d0c8) },
    pebble: [C(0x3a3238), C(0x2a2428), C(0x4a3a3a), C(0x5a4038)],
    reef: [
      { kind: "weed", tints: [C(0xd83a2a), C(0xe86a3a), C(0xb02a3a)], weight: 1.4, size: [0.35, 0.6], depth: [0.05, 2.0] },
      { kind: "grass", tints: [C(0xffffff)], weight: 0.6, size: [0.4, 0.6], depth: [0.05, 1.2], leaf: C(0x6a8a3a) },
      { kind: "anemone", tints: [C(0xff7a50), C(0xffd060)], weight: 0.6, size: [0.5, 0.8], depth: [0.2, 2.0] },
      { kind: "tube", tints: [C(0xff9a50), C(0xffd0a0)], weight: 0.4, size: [0.5, 0.9], depth: [0.3, 2.2] },
      { kind: "branch", tints: [C(0xff5a3a), C(0xffa040)], weight: 0.7, size: [0.55, 0.95], depth: [0.2, 2.4] },
      { kind: "fan", tints: [C(0xff3a2a), C(0xff8a3a)], weight: 0.5, size: [0.6, 1.0], depth: [0.4, 2.6] },
    ],
    reefDensity: 0.8,
    seabed: { urchin: [C(0x1a1420), C(0x6a2a3a)], star: [C(0xff6a30), C(0xffb040)], shell: [C(0xf0e0d0), C(0xd09070)] },
    far: { cliff: C(0x3a2c38), strata: C(0x6a3a30), top: C(0x5a6a38), topLit: C(0x7a8a48), base: C(0x1a1418), trees: C(0x3f6030), treeKind: "palm" },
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
      { kind: "seagrape", leaf: C(0x4a9a44), tints: [C(0x9a3a6a), C(0x7aa848)], weight: 0.8, size: [0.65, 1.0] },
      { kind: "hibiscus", leaf: C(0x3f8a3a), tints: [C(0xff4a8a), C(0xff86b4), C(0xffd8e6)], weight: 1.1, size: [0.65, 1.0] },
      { kind: "frangipani", leaf: C(0x4a9440), tints: [C(0xffb0cc), C(0xffffff)], weight: 0.8, size: [0.65, 0.95] },
      { kind: "creeper", leaf: C(0x4f9a40), tints: [C(0xff6ab0), MAG, C(0xffb0d8)], weight: 1.3, size: [1.26, 1.96] },           // beach morning glory
      { kind: "bromeliad", leaf: C(0x5aa868), tints: [C(0xff5a9a), C(0xffa0c0)], weight: 0.6, size: [0.5, 0.8] },
      { kind: "daisy", leaf: C(0x4f9440), tints: [WHITE, C(0xffd0e0), YELLOW], weight: 0.6, size: [0.98, 1.4] },
    ],
    trees: [
      { kind: "palm", leaf: C(0x4f9a38), spots: [[-8.2, -4.4, 7.6], [10, -5.6, 8.2], [-13, -10, 9.2], [15, -12, 7.8], [-23, -15, 8.6], [26, -15, 9.4], [-35, -9, 8.2], [38, -11, 7.4], [-19, -21, 10], [21, -23, 9]] },
      { kind: "bush", leaf: C(0x3f8a3a), spots: [[-12, -5.2, 1.25], [12.5, -4.6, 1.2], [17, -8.6, 1.4]], flowers: C(0xff4a9a), bloom: "bougain" },
      { kind: "bush", leaf: C(0x4a943c), spots: [[-16, -7.4, 1.3]], flowers: C(0xff86b4), bloom: "hibiscus" },
      { kind: "banana", leaf: C(0x5aa83c), spots: [[-10.5, -7.5, 2.2], [13.5, -8.5, 2.4]] },
    ],
    rock: { base: C(0xe0c4b8), top: C(0xf6e4dc), under: C(0xa08080), moss: C(0x6aa04a), lichen: C(0xf0a0b0), barnacle: C(0xffffff) },
    pebble: [C(0xf6d0d0), C(0xe8a0a8), C(0xfff0f0), C(0xf0b8b0)],
    reef: [
      { kind: "branch", tints: [C(0xff6a9a), C(0xff5a6a), C(0xffa0c8), C(0xb080f0), CORAL], weight: 1.5, size: [0.6, 1.15], depth: [0.1, 2.4] },
      { kind: "table", tints: [C(0xf0a0c0), C(0x68d0c0), C(0xf0c070)], weight: 0.9, size: [0.75, 1.25], depth: [0.2, 2.5] },
      { kind: "head", tints: [C(0xffa0b8), C(0xf08098), C(0xffc860), C(0xa8e080)], weight: 0.8, size: [0.5, 0.95], depth: [0.1, 2.6] },
      { kind: "leaf", tints: [C(0xff80b0), C(0xf0a050), C(0xc890f0)], weight: 0.9, size: [0.7, 1.2], depth: [0.15, 2.4] },
      { kind: "fan", tints: [C(0xd850d0), C(0xff5a86), C(0xa860f0)], weight: 0.8, size: [0.7, 1.15], depth: [0.3, 2.6] },
      { kind: "tube", tints: [MAG, C(0xffd23a), C(0x40b0f0)], weight: 0.6, size: [0.6, 1.05], depth: [0.2, 2.4] },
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
      { kind: "rosette", leaf: C(0x7aa090), tints: [C(0xff7a40), C(0xf6c445)], weight: 1.0, size: [0.55, 0.95] },                   // agaves
      { kind: "shrub", leaf: C(0x8a8a50), tints: [C(0xf6c445), C(0xe8a040)], weight: 0.8, size: [0.45, 0.8] },                    // desert broom
      { kind: "spike", leaf: C(0x7a8a50), tints: [C(0xff6a3a), C(0xffa040)], weight: 0.5, size: [0.5, 0.8] },                     // desert lilies
      { kind: "cushion", leaf: C(0x7a8a5a), tints: [C(0xe870a0), C(0xf0a0c0)], weight: 0.5, size: [0.4, 0.65] },                  // tamarisk pink
    ],
    trees: [
      { kind: "palm", leaf: C(0x6a8a3a), spots: [[-9.5, -4.6, 7.4], [-13, -0.2, 8.6], [-20, -5.8, 9], [-27, -1.4, 8], [11, -8.5, 8], [17, -13, 9], [-34, -7, 9.4], [30, -16, 8.4]] },
      { kind: "bush", leaf: C(0x8a9a5a), spots: [[-11.8, -6.8, 1.2], [12, -6, 1.3], [16, -9, 1.1], [-17, -3.8, 1.3]], flowers: C(0xf060a0), bloom: "bougain" },
    ],
    rock: { base: C(0xb8603a), top: C(0xe09060), under: C(0x6a3024), moss: C(0x8a9a4a), lichen: C(0xf2c060), barnacle: C(0xf0e4d8) },
    pebble: [C(0x9a5a3c), C(0xc08060), C(0x6a4a3a), C(0xd8b090)],
    reef: [
      { kind: "grass", tints: [C(0xffffff)], weight: 1.4, size: [0.4, 0.75], depth: [0.05, 1.4], leaf: C(0x6a9a4a) },
      { kind: "weed", tints: [C(0xb06a3a), C(0x8a7a3a)], weight: 0.9, size: [0.3, 0.55], depth: [0.05, 2.0] },
      { kind: "head", tints: [C(0xe8b070), C(0xd09060)], weight: 0.4, size: [0.45, 0.8], depth: [0.2, 2.4] },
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

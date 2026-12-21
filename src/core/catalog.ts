// The ids of everything in Lowtide, shared by all modules, with the few facts more than one
// module needs (how an object behaves in the simulation, which beach a treasure belongs to).
// Names, prices and unlock rules live in src/game; models in src/render/props; icons in src/ui.
// Ids are saved in players' progress and in shared castles: never rename or reuse one.

export const BEACHES = ["dunes", "lagoon", "nordic", "moonlit", "volcanic", "coral", "delta"] as const;
export type BeachId = (typeof BEACHES)[number];

// ---- Tools --------------------------------------------------------------------------------

/** What a brush does to the sand (see BrushOp in contracts.ts). */
export const BRUSHES = ["scoop", "pour", "pat", "smooth", "carve", "level", "trench", "wall", "water", "drip", "rake", "finger", "sieve"] as const;
export type BrushKind = (typeof BRUSHES)[number];

/** The tools on the player's rack: every brush, plus molds, placing things, and the hand that moves and takes them. */
export const TOOLS = [...BRUSHES, "mold", "place", "hand"] as const;
export type ToolId = (typeof TOOLS)[number];

// ---- Molds --------------------------------------------------------------------------------

/** Shapes pressed into the sand. "door" and "window" press a dent instead of adding sand. */
export const MOLDS = ["bucket", "square", "spire", "wallblock", "keep", "dome", "pyramid", "stairs", "star", "shell", "fish", "turtle", "door", "window", "conch", "mesa", "brick"] as const;
export type MoldId = (typeof MOLDS)[number];

// ---- Things -------------------------------------------------------------------------------

/**
 * How a thing behaves in the simulation:
 * - stake: planted in the sand (flags, lanterns). Falls when the sand under it goes or deep water pulls at it.
 * - light: lies on the sand, gets rolled along and carried off by flowing water, can be buried by sand.
 * - float: lies on the sand, and floats on top of water as soon as it is deep enough (paper boats, bottles).
 * - heavy: never moves. Water and sand flow around it (rocks, the chest).
 * - log: like heavy until the water around it is deep, then it floats away (driftwood).
 * - piece: molded sand with an overhang (arches, bridges). Stands on feet; crumbles back into sand
 *   when a foot loses its ground or water wears it down.
 */
export type ThingClass = "stake" | "light" | "float" | "heavy" | "log" | "piece";

export type Rarity = "common" | "uncommon" | "rare" | "legendary";

export interface ThingDef {
  cls: ThingClass;
  /** Rough radius of its footprint (m, at toy scale: see TOY in constants.ts). */
  radius: number;
  /** Rough height (m). */
  height: number;
  /** Set for treasures: where it is found and how rare it is. */
  treasure?: { beach: BeachId; rarity: Rarity };
}

const tr = (beach: BeachId, rarity: Rarity, cls: ThingClass, radius: number, height: number): ThingDef =>
  ({ cls, radius, height, treasure: { beach, rarity } });

export const THINGS = {
  // Sand pieces with an overhang.
  arch: { cls: "piece", radius: 0.84, height: 1 },
  bridge: { cls: "piece", radius: 1.24, height: 0.6 },
  // Every castle in tide mode needs one. Its design is the thing's variant (an index into FLAGS).
  flag: { cls: "stake", radius: 0.06, height: 0.84 },
  // Decorations and helpers.
  pebbles: { cls: "light", radius: 0.14, height: 0.06 },
  shell_small: { cls: "light", radius: 0.1, height: 0.06 },
  seaweed: { cls: "light", radius: 0.24, height: 0.04 },
  driftwood: { cls: "log", radius: 0.6, height: 0.18 },
  plank: { cls: "log", radius: 0.76, height: 0.32 },
  rock: { cls: "heavy", radius: 0.4, height: 0.44 },
  lantern: { cls: "stake", radius: 0.1, height: 0.6 },
  pinwheel: { cls: "stake", radius: 0.08, height: 0.68 },
  parasol: { cls: "stake", radius: 0.1, height: 0.8 },
  paper_boat: { cls: "float", radius: 0.16, height: 0.14 },
  // Challenge goals.
  chest: { cls: "heavy", radius: 0.32, height: 0.36 },
  // Messages in bottles: the thing's variant is the number of the note inside (0..BOTTLES-1).
  bottle: { cls: "float", radius: 0.14, height: 0.12 },

  // The garden: plants and beach bits that dress a castle. Plants are rooted like stakes: they
  // go when the sand under them goes or deep water pulls at them. A thing's variant picks one of
  // a few shapes or colours of it.
  torch: { cls: "stake", radius: 0.08, height: 1.1 },
  marram: { cls: "stake", radius: 0.2, height: 0.52 },
  thrift: { cls: "stake", radius: 0.2, height: 0.2 },
  daisies: { cls: "stake", radius: 0.2, height: 0.24 },
  sea_lavender: { cls: "stake", radius: 0.2, height: 0.36 },
  poppies: { cls: "stake", radius: 0.2, height: 0.4 },
  shrub: { cls: "stake", radius: 0.32, height: 0.44 },
  little_pine: { cls: "stake", radius: 0.36, height: 1.2 },
  kelp: { cls: "stake", radius: 0.16, height: 0.6 },
  coral_fan: { cls: "heavy", radius: 0.24, height: 0.4 },
  coral_dome: { cls: "heavy", radius: 0.24, height: 0.24 },
  fence: { cls: "log", radius: 0.6, height: 0.4 },
  beach_ball: { cls: "float", radius: 0.24, height: 0.48 },

  // Treasures: eight per beach.
  scallop: tr("dunes", "common", "light", 0.12, 0.06),
  seaglass_green: tr("dunes", "common", "light", 0.08, 0.04),
  bottle_cap: tr("dunes", "common", "light", 0.06, 0.02),
  starfish: tr("dunes", "uncommon", "light", 0.18, 0.06),
  tin_soldier: tr("dunes", "uncommon", "light", 0.06, 0.18),
  old_coin: tr("dunes", "rare", "light", 0.06, 0.02),
  compass: tr("dunes", "rare", "light", 0.1, 0.06),
  golden_whistle: tr("dunes", "legendary", "light", 0.08, 0.06),

  cowrie: tr("lagoon", "common", "light", 0.08, 0.06),
  coral_branch: tr("lagoon", "common", "light", 0.16, 0.14),
  coconut: tr("lagoon", "common", "float", 0.18, 0.28),
  sand_dollar: tr("lagoon", "uncommon", "light", 0.12, 0.02),
  conch: tr("lagoon", "uncommon", "light", 0.2, 0.18),
  wooden_fish: tr("lagoon", "rare", "float", 0.12, 0.06),
  pearl: tr("lagoon", "rare", "light", 0.05, 0.08),
  gold_doubloon: tr("lagoon", "legendary", "light", 0.07, 0.02),

  mussel: tr("nordic", "common", "light", 0.1, 0.06),
  hag_stone: tr("nordic", "common", "light", 0.1, 0.06),
  rope_knot: tr("nordic", "common", "light", 0.14, 0.1),
  amber: tr("nordic", "uncommon", "light", 0.08, 0.06),
  glass_float: tr("nordic", "uncommon", "float", 0.18, 0.32),
  ammonite: tr("nordic", "rare", "light", 0.16, 0.06),
  rune_stone: tr("nordic", "rare", "light", 0.14, 0.2),
  viking_brooch: tr("nordic", "legendary", "light", 0.09, 0.03),

  moon_snail: tr("moonlit", "common", "light", 0.1, 0.1),
  seaglass_blue: tr("moonlit", "common", "light", 0.08, 0.04),
  gull_feather: tr("moonlit", "common", "light", 0.2, 0.02),
  silver_spoon: tr("moonlit", "uncommon", "light", 0.16, 0.03),
  pocket_watch: tr("moonlit", "uncommon", "light", 0.09, 0.04),
  music_box: tr("moonlit", "rare", "light", 0.12, 0.12),
  star_fragment: tr("moonlit", "rare", "light", 0.1, 0.1),
  moon_pearl: tr("moonlit", "legendary", "light", 0.07, 0.1),

  obsidian: tr("volcanic", "common", "light", 0.1, 0.08),
  pumice: tr("volcanic", "common", "float", 0.12, 0.16),
  lava_bead: tr("volcanic", "common", "light", 0.05, 0.04),
  olivine: tr("volcanic", "uncommon", "light", 0.07, 0.08),
  clay_figurine: tr("volcanic", "uncommon", "light", 0.07, 0.2),
  fire_opal: tr("volcanic", "rare", "light", 0.07, 0.06),
  dragon_tooth: tr("volcanic", "rare", "light", 0.08, 0.2),
  ember_crown: tr("volcanic", "legendary", "light", 0.14, 0.12),

  // Decorations of the two beaches added in 2.0 (kept after the treasures above: the order of
  // this list is the order of the lost-and-found shelf, never of anything saved).
  coral_bits: { cls: "light", radius: 0.18, height: 0.08 },
  urchin: { cls: "light", radius: 0.12, height: 0.1 },
  reeds: { cls: "stake", radius: 0.18, height: 0.7 },
  cactus: { cls: "stake", radius: 0.18, height: 0.62 },
  clay_pot: { cls: "heavy", radius: 0.16, height: 0.3 },

  rose_scallop: tr("coral", "common", "light", 0.12, 0.05),
  coral_bead: tr("coral", "common", "light", 0.05, 0.05),
  sea_bean: tr("coral", "common", "float", 0.08, 0.04),
  turret_shell: tr("coral", "uncommon", "light", 0.06, 0.16),
  mermaid_purse: tr("coral", "uncommon", "light", 0.14, 0.03),
  abalone: tr("coral", "rare", "light", 0.14, 0.05),
  coral_comb: tr("coral", "rare", "light", 0.1, 0.03),
  golden_seahorse: tr("coral", "legendary", "light", 0.07, 0.2),

  pot_shard: tr("delta", "common", "light", 0.1, 0.04),
  flint: tr("delta", "common", "light", 0.08, 0.04),
  river_snail: tr("delta", "common", "light", 0.06, 0.06),
  clay_whistle: tr("delta", "uncommon", "light", 0.08, 0.08),
  copper_ring: tr("delta", "uncommon", "light", 0.06, 0.02),
  turquoise: tr("delta", "rare", "light", 0.07, 0.06),
  sun_disc: tr("delta", "rare", "light", 0.1, 0.02),
  gold_scarab: tr("delta", "legendary", "light", 0.08, 0.05),
} as const satisfies Record<string, ThingDef>;

export type ThingKind = keyof typeof THINGS;
export const THING_KINDS = Object.keys(THINGS) as ThingKind[];
export const thingDef = (kind: ThingKind): ThingDef => THINGS[kind];

/** Every treasure, in the order the lost-and-found shelf shows them. */
export const TREASURES = THING_KINDS.filter((k) => (THINGS[k] as ThingDef).treasure) as ThingKind[];
export const treasuresOf = (beach: BeachId): ThingKind[] => TREASURES.filter((k) => (THINGS[k] as ThingDef).treasure!.beach === beach);

/** How many different messages in bottles there are. */
export const BOTTLES = 10;

/** Flag designs: a flag thing's variant is an index into this list. */
export const FLAGS = ["red", "stripes", "checker", "sun", "wave", "star", "crab", "skull", "rainbow", "lifeguard"] as const;
export type FlagId = (typeof FLAGS)[number];

/** Shells the hermit crab can wear. */
export const CRAB_SHELLS = ["spiral", "striped", "pearly", "teacup", "tin_can", "crown"] as const;
export type CrabShellId = (typeof CRAB_SHELLS)[number];

/** Things that give off warm light after dusk (the renderer lights the sand around them). */
export const LIGHT_THINGS: readonly ThingKind[] = ["lantern", "torch"];

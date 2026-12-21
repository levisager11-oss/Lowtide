// Every balance number of the game in one place, a line each on what it does, so they can be
// tuned against the real simulation without hunting through the logic.
import type { BeachId, BrushKind, ThingKind, Rarity } from "../core/catalog";
import { LITRE, TOY } from "../core/constants";

// ---- Toy scale ------------------------------------------------------------------------------
// The plot is a miniature at TOY times life size (see constants.ts). Players see life-size
// amounts: a bucket tower is "30 cm" and takes "16 litres", as a real one would, although in the
// plot's metres it is TOY times taller and holds TOY³ times the sand. Every number shown to
// players and every balance number in litres or centimetres below is in these life-size units.

/** Plot m³ of sand (or water) per litre shown. */
export const TOY_LITRE = LITRE * TOY ** 3;
/** Plot metres per centimetre shown. */
export const TOY_CM = 0.01 * TOY;

// ---- Tools ---------------------------------------------------------------------------------

export interface BrushFeel {
  /** Radius (m, life size: times TOY in the plot) at brush size 0 and 1. */
  rMin: number;
  rMax: number;
  /** 0..1 how hard the tool works (passed to the sim as strength). */
  strength: number;
  /** Strength while the finger holds still (0: the tool does nothing without moving). */
  still: number;
}

/** How each brush feels. Radius comes from the player's size setting between rMin and rMax. */
export const BRUSH_FEEL: Record<BrushKind, BrushFeel> = {
  scoop: { rMin: 0.08 * TOY, rMax: 0.3 * TOY, strength: 0.8, still: 1 },    // digs into the bucket, also while held still
  pour: { rMin: 0.06 * TOY, rMax: 0.24 * TOY, strength: 0.75, still: 1 },    // pours a heap where the finger rests
  pat: { rMin: 0.1 * TOY, rMax: 0.4 * TOY, strength: 0.7, still: 1 },        // packing works on the spot
  smooth: { rMin: 0.1 * TOY, rMax: 0.45 * TOY, strength: 0.6, still: 0.6 },
  carve: { rMin: 0.02 * TOY, rMax: 0.08 * TOY, strength: 0.9, still: 0.5 },  // a sharp blade: mostly by moving
  level: { rMin: 0.15 * TOY, rMax: 0.6 * TOY, strength: 0.7, still: 0.7 },
  trench: { rMin: 0.04 * TOY, rMax: 0.14 * TOY, strength: 0.8, still: 0.4 },
  wall: { rMin: 0.05 * TOY, rMax: 0.18 * TOY, strength: 0.8, still: 0.6 },
  water: { rMin: 0.12 * TOY, rMax: 0.45 * TOY, strength: 0.6, still: 1 },
  drip: { rMin: 0.025 * TOY, rMax: 0.08 * TOY, strength: 0.7, still: 1 },    // drips stack best while still
  rake: { rMin: 0.15 * TOY, rMax: 0.5 * TOY, strength: 0.5, still: 0 },      // only combs while moving
  finger: { rMin: 0.012 * TOY, rMax: 0.03 * TOY, strength: 0.8, still: 0 },
  sieve: { rMin: 0.12 * TOY, rMax: 0.4 * TOY, strength: 0.6, still: 0.8 },    // sifts the top layer: brings small finds up
};

/** Seconds without movement after which the stroke counts as "still" (direction 0, 0). */
export const STILL_AFTER = 0.12;
/** For game:stroke's amount: sand volume (m³) per m² of brush per second that counts as "full". */
export const STROKE_FULL_RATE = 0.05 * TOY;

/** Upgrades that change how tools feel. */
export const SPADE_RADIUS = 1.25;  // "upgrade:spade": scoop's biggest radius times this
export const MALLET_STRENGTH = 1.3; // "upgrade:mallet": pat strength times this (capped at 1)

// ---- The bucket ----------------------------------------------------------------------------

/** Bucket size (litres) by upgrade level: none, bucket2, bucket3, bucket4. (A bucket tower takes about 21 l at scale 1, the keep about 52 l: even the first bucket holds one.) */
export const BUCKET_CAPACITY = [60, 100, 160, 240];
/** Litres the bucket holds at the start of each low tide in tide mode (a head start). */
export const BUCKET_START = 24;
/** Moisture of the sand in a fresh bucket. */
export const BUCKET_START_MOIST = 0.5;
/** Litres shown in the gauge for endless sand. */
export const ENDLESS_LITRES = 999;

// ---- Things --------------------------------------------------------------------------------

/** How many of each owned decoration can be put down per round (tide mode, challenges). */
export const THING_ALLOWANCE: Partial<Record<ThingKind, number>> = {
  pebbles: 12, shell_small: 12, seaweed: 8, driftwood: 3, plank: 2, rock: 3, lantern: 6,
  pinwheel: 4, parasol: 2, paper_boat: 4, arch: 2, bridge: 1,
  // The garden: small plants come by the handful, big things a few at a time.
  marram: 8, thrift: 8, daisies: 8, poppies: 6, sea_lavender: 6, shrub: 4, little_pine: 2,
  kelp: 6, coral_fan: 3, coral_dome: 3, fence: 3, beach_ball: 2, torch: 4,
  coral_bits: 10, urchin: 6, reeds: 6, cactus: 3, clay_pot: 3,
};

/** Things that may be put down in water (a sea garden for the moat). Everything else needs dry-ish sand. */
export const WATER_THINGS: readonly ThingKind[] = ["kelp", "coral_fan", "coral_dome"];

/**
 * How many looks a thing has (its variant picks one; the picker shows them). Flags pick their
 * look from the flag being flown, so they are not here. Kept in step with the models
 * (src/render/props: tests/game/garden.test.ts checks).
 */
export const THING_LOOKS: Partial<Record<ThingKind, number>> = {
  torch: 3, marram: 3, thrift: 3, daisies: 3, sea_lavender: 3, poppies: 3, shrub: 3, little_pine: 3,
  kelp: 3, coral_fan: 3, coral_dome: 3, fence: 3, beach_ball: 4,
  shell_small: 4, pebbles: 4, seaweed: 3, driftwood: 3, rock: 3, pinwheel: 2, parasol: 3,
  coral_bits: 3, urchin: 2, reeds: 3, cactus: 3, clay_pot: 3,
};
/** Things that lie about on a beach for anyone to use there (how many per round), owned or not. */
export const BEACH_THINGS: Partial<Record<BeachId, Partial<Record<ThingKind, number>>>> = {
  coral: { coral_bits: 10, shell_small: 12, urchin: 4 },
  delta: { reeds: 6, cactus: 2, clay_pot: 2 },
};
/** Seconds between looks at how much river water stands in the player's holes on the delta. */
export const RIVER_LITRES_EVERY = 1;
/** In free build every owned decoration is (nearly) unlimited. */
export const FREE_ALLOWANCE = 99;
/** Each found treasure can be put down this many times at most per round. */
export const TREASURE_PLACE_CAP = 5;

// ---- The tide run --------------------------------------------------------------------------

export const TIDE = {
  /** Build clock (s) for tide 1, how much shorter each tide gets, and the shortest it gets. */
  clockFirst: 300,
  clockStep: 15,
  clockMin: 150,
  /** Highest still-water level for forecast height 0 and 1 (m). Tuned with the real sim at toy scale: tide 1
   *  reaches about +0.15 (the berm's seaward edge), tide 4 about +0.4 (a castle's moat), tide 5-6 about +0.5. */
  peakLow: 0.15,
  peakHigh: 1.05,
  /** Forecast height: start, rise per tide, random wobble. Reaches 1 around tide 12. */
  height0: 0,
  heightStep: 0.085,
  heightJitter: 0.04,
  /** Forecast chop (roughness): start, rise per tide, wobble. */
  chop0: 0.15,
  chopStep: 0.065,
  chopJitter: 0.06,
  /** Big waves: start, more per tide. */
  waves0: 3,
  wavesStep: 0.8,
  /** Specials from this tide on, with this chance, growing per tide up to the cap. */
  specialFrom: 4,
  specialChance: 0.22,
  specialStep: 0.05,
  specialMax: 0.55,
  /** Seconds of surge (rising and high water): base, per big wave. */
  surgeBase: 36,
  surgePerWave: 3.5,
  /** Seconds for the sea to go back out. */
  ebb: 14,
  /** Where in the surge the water peaks (0..1) and holds until. */
  peakAt: 0.62,
  holdUntil: 0.9,
  /** Wave power: base + chop share, and how much a set's last wave adds. Capped at waveMax. */
  wavePower: 0.36,
  waveChop: 0.6,
  setGrowth: 0.18,
  waveMax: 1.15,
  /** Rogue wave power. */
  rogue: 1.45,
  /** Long tide: surge this many times longer. */
  long: 1.6,
  /** Storm: extra chop, more waves, background swell. */
  stormChop: 0.3,
  stormWaves: 1.5,
  /** Background swell during a surge: base + chop share; period (s). */
  swell: 0.15,
  swellChop: 0.35,
  period: 7,
  /** After the flag falls: seconds to watch before the result shows. */
  fallDelay: 2.5,
  /** Water depth (m) at the flag that counts as "the flag got wet". */
  wet: 0.015 * TOY,
};

/** The sea at rest (title screen, building, free build). */
export const IDLE_SEA = { swell: 0.22, period: 8, rate: 0.02 };

/** How a beach's sea differs from the standard. */
export const BEACH_SEA: Record<BeachId, { power: number; period: number; surge: number; waves: number }> = {
  dunes: { power: 1, period: 1, surge: 1, waves: 1 },
  lagoon: { power: 0.85, period: 1.4, surge: 1.1, waves: 0.9 },  // long gentle waves
  nordic: { power: 1.15, period: 0.75, surge: 0.95, waves: 1.1 }, // fast hard waves
  moonlit: { power: 0.85, period: 1.2, surge: 1.35, waves: 0.9 }, // calm water, long tides
  volcanic: { power: 1, period: 1, surge: 1.1, waves: 1 },        // always two surges
  coral: { power: 0.78, period: 1.5, surge: 1.1, waves: 0.85 },   // the gentlest sea: low, long, slow waves
  delta: { power: 0.95, period: 1, surge: 1, waves: 1 },          // an ordinary sea; the river is the difference
};

// ---- Scoring -------------------------------------------------------------------------------

export const SCORE = {
  /** Points per litre of sand still standing above the untouched beach. */
  perLitre: 1,
  /** Cap on the standing points (so a heap of dumb sand isn't everything). */
  standingMax: 600,
  /** Points per cm of the tallest point after the tide. */
  perCm: 3,
  /** The flag never got its feet wet. */
  flagDry: 50,
  /** Each decoration still where it was put. */
  perThing: 10,
  /** Points per litre of water held in moats after the tide, capped. */
  perMoatLitre: 0.5,
  moatMax: 150,
  /** Bell bonus at a full clock (scaled by the share of the clock left). */
  bellMax: 100,
  /** Multiplier per tide: 1 + this × (tide − 1). */
  tideMult: 0.25,
  /** Shells per tide: a base plus one per this many points. */
  shellBase: 6,
  shellPer: 25,
  /** Survival bonus shells every fifth tide. */
  shellMilestone: 25,
};

// ---- Treasures -----------------------------------------------------------------------------

/** How likely each rarity is when a treasure is chosen (weights). */
export const RARITY_WEIGHT: Record<Rarity, number> = { common: 60, uncommon: 28, rare: 11, legendary: 0.8 };
/** Shells for a find: [first time, again]. */
export const TREASURE_SHELLS: Record<Rarity, [number, number]> = {
  common: [8, 2], uncommon: [15, 4], rare: [40, 10], legendary: [150, 40],
};
export const BOTTLE_SHELLS: [number, number] = [20, 3];
/** Buried at the start of each round: tide low tide, challenge, free build. */
export const BURY = { tide: 2, challenge: 1, free: 3, daily: 2 };
/** Washed up after each tide: at least, at most. */
export const WASHED = { min: 1, max: 3 };
/** Chance that one of the finds of a round is a bottle. */
export const BOTTLE_CHANCE = 0.14;
/** Depth (m) treasures are buried at. */
export const BURY_DEPTH = [0.04 * TOY, 0.12 * TOY];
/** Seconds of sieving over a buried find that bring it up. */
export const SIFT_SECONDS = 1.2;
/** Seconds between the crab's scratching at a buried treasure (random in this range). */
export const CRAB_DIG_EVERY = [25, 45];

// ---- Challenges ----------------------------------------------------------------------------

/** Shells for each star earned the first time. */
export const STAR_SHELLS = 15;

// ---- Notes ---------------------------------------------------------------------------------

/** Seconds a tip stays before the crab takes it back by itself (tutorial steps stay). */
export const TIP_SECONDS = 14;

// ---- Saving --------------------------------------------------------------------------------

/** Wait this long after a change before writing the profile (ms). */
export const SAVE_DEBOUNCE = 1200;
/** Autosave the free build every this many seconds while it changes. */
export const AUTOSAVE_EVERY = 15;
/** The timed autosave waits for this many seconds without a finger, tool or camera at work (writing it can hitch a phone)... */
export const AUTOSAVE_QUIET = 1;
/** ...but never longer than this many seconds after the last one. */
export const AUTOSAVE_LATEST = 60;
/** Slot pictures. */
export const SLOT_PICTURE = { w: 192, h: 144, quality: 0.6 };
/** Shared pictures. */
export const SHARE_PICTURE = { w: 640, h: 480, max: 300_000 };
/** Biggest castle text. */
export const CASTLE_MAX = 100_000;
/** Biggest saved slot text (keeps Toki's 1 MB for everything comfortable). */
export const SLOT_MAX = 80_000;

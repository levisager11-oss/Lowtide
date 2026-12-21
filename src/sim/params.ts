// Every tunable number of the simulation in one place, with a line on what it does.
// Units: metres, seconds, m/s. Per-beach differences live in beaches.ts.

// ---- Time --------------------------------------------------------------------------------

/** Fixed internal time step (s): one step per 60 Hz frame. Water, sand and things all advance in steps of this size. */
export const SIM_DT = 1 / 60;
/** Most internal steps one step() call may run; anything beyond is dropped (the sim slows instead of falling behind). */
export const MAX_SUBSTEPS = 3;

// ---- Sand: angle of repose (degrees), before per-beach changes ------------------------------
// The angle a slope may have before sand slides depends on moisture and packing. These are the
// corner values of a small table (moisture across, packing loose/packed); beaches shift them.

/** Moisture stops at which the angles below apply. */
export const REPOSE_MOIST = [0, 0.12, 0.3, 0.4, 0.75, 0.85, 0.92, 1] as const;
/** Loose sand at those moistures: dry runs at ~33°, damp holds ~78°, soaked sags to ~20°. */
export const REPOSE_LOOSE = [33, 36, 68, 78, 78, 55, 26, 20] as const;
/** Patted or molded sand at those moistures: damp packed stands nearly vertical; soaked packed still holds a while. */
export const REPOSE_PACKED = [36, 44, 82, 86, 86, 76, 62, 55] as const;
/** Random per-cell variation of the angle (fraction), so slopes and cones look natural instead of ruled. */
export const REPOSE_JITTER = 0.05;
/** Fraction of the excess height a cell sheds per step, by moisture: dry sand runs fast, soaked sand sags slowly. */
export const SLUMP_RATE_DRY = 0.5;
export const SLUMP_RATE_DAMP = 0.35;
export const SLUMP_RATE_SOAKED = 0.07;
/** Sand that slides onto a cell covers it with a loose layer; this thick (m) a layer replaces the cell's moisture and packing fully. */
export const SLIDE_LAYER = 0.03;

// ---- Sand: moisture and groundwater (per second) -------------------------------------------

/** How high above the water table capillary moisture reaches (m): sand within this height is damp. */
export const CAPILLARY_HEIGHT = 0.28;
/** How high above standing water next to it sand wicks moisture (m). */
export const WICK_HEIGHT = 0.3;
/** How fast sand takes up moisture from below or beside (fraction of the gap per second). */
export const WICK_RATE = 0.4;
/** How fast sand under water soaks (fraction of the gap per second). */
export const SOAK_RATE = 2.0;
/** Moisture lost per second while drying (linear). Unpacked damp sand dries in a few minutes. */
export const DRY_RATE = 0.0018;
/** Soaked sand drains quickly down to this moisture, then dries slowly. */
export const DRAIN_TO = 0.8;
export const DRAIN_MOIST_RATE = 0.03;
/** Patted and molded sand never dries below this floor (at pack 1), so a castle stays workable. */
export const PACK_MOIST_FLOOR = 0.58;
/** Pack below which sand has no moisture floor at all. */
export const PACK_FLOOR_START = 0.2;
/** Groundwater seeping into holes below the water table (m of water per second). */
export const SEEP_RATE = 0.004;
/** Standing water above the water table soaking away into the sand (m per second, loose sand). */
export const DRAIN_RATE = 0.002;
/** How quickly the water table follows the sea level when it rises / falls (time constants, s). */
export const TABLE_LAG_UP = 12;
export const TABLE_LAG_DOWN = 40;

// ---- Water (shallow-water equations on a staggered grid) -----------------------------------

/**
 * The water runs on its own grid of 8 cm cells (two sand cells a side, 128 × 128), coupled to the
 * 4 cm sand: each water cell knows the four sand heights under it (so it fills its low corners
 * first) and each face between water cells the sand heights on both sides of it (so a wall or a
 * trench one sand cell wide still blocks or carries water). Depths, speeds, foam and silt are
 * drawn back onto the sand grid for everyone else.
 */
export const WATER_CELL = 0.08;

export const GRAVITY = 9.81;
/** Depth below which a cell counts as dry (m). */
export const H_DRY = 1e-4;
/** Films thinner than this that have stopped moving soak in and vanish (m). */
export const H_SOAK = 2.5e-4;
/**
 * Deep water carries flux as if it were at most this deep. Waves travel at sqrt(g × depth); this
 * keeps them under half a cell per step (the explicit scheme's limit is 0.707), so the solver stays
 * stable with one step per frame. Only the deepest water near the sea edge at high tide is affected.
 */
export const H_CAP = (0.5 * WATER_CELL / SIM_DT) ** 2 / 9.81;
/** Highest speed water may have (m/s): just under a cell per step. */
export const U_MAX = 0.9 * WATER_CELL / SIM_DT;
/** Bottom friction (quadratic, dimensionless). */
export const FRICTION = 0.012;
/** Friction for thin films (m²/s): stops sheets of water crawling forever. */
export const FILM_FRICTION = 2.5e-5;

// ---- The sea --------------------------------------------------------------------------------

/** Wave height at the plot's edge per unit of wave power (m), before per-beach scaling. */
export const WAVE_HEIGHT = 0.15;
/**
 * Waves enter at the seaward edge, 2.56 m out beyond the low-tide line over water about a metre
 * deep. Big ones lose more of their height on the way to the beach than small ones (friction and
 * damping grow with the speed of the water), most of all over the shallower water at low tide:
 * their height at the edge is raised by WAVE_ENTRY_GAIN per unit of power above WAVE_ENTRY_FROM
 * at low tide, and by WAVE_ENTRY_GAIN_HIGH from WAVE_ENTRY_HIGH above it on, so a wave of a given
 * power runs as far up the beach as it did when it entered right at the low-tide line.
 */
export const WAVE_ENTRY_GAIN = 0.25;
export const WAVE_ENTRY_GAIN_HIGH = 0.1;
export const WAVE_ENTRY_FROM = 0.4;
export const WAVE_ENTRY_HIGH = 0.6;
/** Fraction of a wave's duration spent rising (the rest is the slower fall). */
export const WAVE_RISE = 0.28;
/** How unevenly a wave arrives along the shore: delay (fraction of its duration) and height. */
export const WAVE_SKEW = 0.18;
export const WAVE_UNEVEN = 0.22;
/** Small swell waves: power per unit of swell. */
export const SWELL_POWER = 0.45;

// ---- Erosion ------------------------------------------------------------------------------

/** Speed below which flowing water lifts no sand (m/s). */
export const ERODE_SPEED = 0.45;
/** How much sand fast water lifts (m of sand per second per (m/s)² above the threshold). */
export const ERODE_RATE = 0.006;
/**
 * Loose sand piled above the untouched beach (fallen lumps, poured heaps, a berm the waves threw
 * up: packing under 0.08) is lifted this many times as fast as the beach itself, so the sea clears
 * the rubble from a tower's foot and keeps working at it, while the open beach changes slowly.
 */
export const ERODE_LOOSE = 16;
/** Packed sand resists lifting: at pack 1, this fraction less is lifted. */
export const ERODE_PACK_RESIST = 0.82;
/** Most sand the water can carry, as a fraction of its depth. */
export const SILT_MAX = 0.12;
/** How fast carried sand settles (m/s). */
export const SETTLE_SPEED = 0.05;
/** Packing lost under water per second: by soaking, and per (m/s)² of flow. */
export const PACK_SOAK_LOSS = 0.004;
export const PACK_FLOW_LOSS = 0.05;
/** Silt to the 0..1 murkiness the renderer shows. */
export const SILT_VISIBLE = 14;

// ---- Undercutting: how steep faces fail when the sea works at their foot --------------------

/** A step at least this high (m) next to water counts as a face. */
export const FACE_MIN = 0.03;
/** Damage per second per metre of wetted face, from standing water (it soaks the foot). */
export const UNDERCUT_SOAK = 0.25;
/** Damage per second per metre of wetted face per (m/s)² of flow past it. */
export const UNDERCUT_FLOW = 140;
/** Packed sand resists: damage is divided by 1 + this × pack. */
export const UNDERCUT_PACK = 1.8;
/** Damage per second to a face standing in soaked sand the water just left (half as much again when soaked on several sides). */
export const UNDERCUT_SEEP = 0.02;
/** Damage healing per second once the water has gone. */
export const UNDERCUT_HEAL = 0.004;
/** When a cell gives way, its neighbours along the face take this much damage too (lumps go together). */
export const UNDERCUT_CHAIN = 0.55;
/** A face with water at its foot soaks (fraction of the gap per second, more where the water runs) and loses packing per (m/s)² of flow, in proportion to how much of it is wet. */
export const FACE_SOAK = 0.25;
export const FACE_PACK_LOSS = 0.5;
/** ...and the cell behind it, now standing wet over the hole, takes this much. */
export const UNDERCUT_INWARD = 0.8;

// ---- Foam ---------------------------------------------------------------------------------

/** Seconds foam lasts on water and on the sand the water just left. */
export const FOAM_LIFE = 3.2;
export const FOAM_LIFE_DRY = 0.7;
/** Foam made where water rises fast (wave fronts), per (m/s) of rise. */
export const FOAM_FRONT = 2.2;
/** Foam made by fast shallow (breaking) flow, per unit of Froude number above 1. */
export const FOAM_BREAK = 1.4;

// ---- Events ---------------------------------------------------------------------------------

/** Least time between splash events (s), and least power that counts. */
export const SPLASH_GAP = 0.12;
export const SPLASH_MIN = 0.08;
/** Smallest collapse that is announced (m³). */
export const COLLAPSE_MIN = 0.00015;

// ---- Clay (the delta) ----
/** Packing gained per second by packed clay drying in the sun (times the beach's bake). */
export const BAKE_RATE = 0.012;
/** Clay bakes once its moisture is below this, and only where it was packed at least this much. */
export const BAKE_BELOW = 0.5;
export const BAKE_FROM = 0.3;
/** Packed clay keeps this angle of repose (degrees) however dry it gets. */
export const BAKED_ANGLE = 86;

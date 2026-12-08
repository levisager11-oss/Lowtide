// Challenges: short hand-made rounds, all data. Each sets up its beach with code, says which
// tools, molds and things may be used, how much sand there is, what tide comes, and which
// goals give one, two and three stars. The first three are the tutorial in disguise.
import { TOY_LITRE, TOY_CM } from "./tables";
import type { BeachId, MoldId, ThingKind, ToolId } from "../core/catalog";
import { TOY, clamp } from "../core/constants";
import type { Forecast, GoalState, Metrics, Sim, Thing } from "../core/contracts";
import type { Builder } from "./builder";

export type GoalKind =
  | "towers"   // at least value towers (tower molds) standing
  | "tallest"  // tallest point at least value cm
  | "built"    // at least value litres of sand standing
  | "most"     // used at most value litres of sand (built when the bell rang)
  | "flag"     // a flag still stands
  | "dry"      // the chest never got wet
  | "moat"     // moats hold at least value litres
  | "lose"     // the sea took at most value percent of the castle
  | "bridge"   // the bridge still stands
  | "standing" // at least value things of a kind still stand
  | "time";    // the bell was rung with at least value seconds left

export interface GoalDef {
  kind: GoalKind;
  value?: number;
  /** Only counts once the tide has been. */
  afterTide?: boolean;
  /** Which star it belongs to: every goal of star 1 gives the first star, and so on. */
  star: 1 | 2 | 3;
  thing?: ThingKind;
}

export interface ChallengeDef {
  id: string;
  beach: BeachId;
  tools: ToolId[];
  molds: MoldId[];
  /** Things the player may put down (the flag included, if they need one). */
  things: Partial<Record<ThingKind, number>>;
  /** Litres in the bucket at the start, and its size. */
  sand: number;
  capacity: number;
  /** Build clock (s): the sea comes when it runs out. */
  time: number;
  /** The tide that comes, or null: the round ends when the bell rings. */
  tide: Forecast | null;
  /** Shape the beach and put things down. */
  setup?: (b: Builder) => void;
  goals: GoalDef[];
  /** Items given for the first star. */
  gives: string[];
}

/** What goals are measured against. */
export interface GoalFacts {
  sim: Sim;
  now: Metrics;
  /** Measured when the bell rang (null before). */
  before: Metrics | null;
  tideDone: boolean;
  /** Things the setup put down, and things that got wet during the tide. */
  wet: Set<number>;
  towers: number;
  bellLeft: number | null;
  things: readonly Thing[];
}

const BASIC: ToolId[] = ["scoop", "pour", "pat", "mold", "place", "hand"];
const WITH = (...more: ToolId[]): ToolId[] => [...BASIC, ...more];
const tide = (height: number, chop: number, waves: number, special: Forecast["special"] = null): Forecast => ({ height, chop, waves, special });

export const CHALLENGES: ChallengeDef[] = [
  {
    // 1. Scoop and press: the bucket mold.
    id: "three_towers", beach: "dunes", tools: ["scoop", "pour", "pat", "mold"], molds: ["bucket"], things: {},
    sand: 20, capacity: 40, time: 240, tide: null,
    goals: [
      { kind: "towers", value: 3, star: 1 },
      { kind: "towers", value: 5, star: 2 },
      { kind: "tallest", value: 25, star: 3 },
    ],
    gives: [],
  },
  {
    // 2. Pat a wall in front of the flag: packed sand holds.
    id: "hold_the_line", beach: "dunes", tools: ["scoop", "pour", "pat", "mold"], molds: ["bucket"], things: {},
    sand: 16, capacity: 40, time: 200, tide: tide(0.04, 0.15, 3),
    setup: (b) => { b.thing("flag", 0, 0.9); },
    goals: [
      { kind: "flag", afterTide: true, star: 1 },
      { kind: "lose", value: 60, afterTide: true, star: 2 },
      { kind: "tallest", value: 15, afterTide: true, star: 3 },
    ],
    gives: [],
  },
  {
    // 3. A chest by the water and little sand: walls of wet sand.
    id: "keep_it_dry", beach: "dunes", tools: ["scoop", "pour", "pat", "mold", "smooth"], molds: ["bucket"], things: {},
    sand: 30, capacity: 50, time: 210, tide: tide(0.08, 0.2, 4),
    setup: (b) => { b.thing("chest", 0.5, 1.7); },
    goals: [
      { kind: "dry", afterTide: true, star: 1 },
      { kind: "most", value: 70, star: 2 },
      { kind: "most", value: 35, star: 3 },
    ],
    gives: ["mold:door"],
  },
  {
    // 4. Dig a moat round the flag: the water goes round, not through.
    id: "moat_ring", beach: "dunes", tools: WITH("trench", "smooth"), molds: ["bucket"], things: { flag: 1 },
    sand: 16, capacity: 50, time: 240, tide: tide(0.2, 0.25, 4),
    goals: [
      { kind: "flag", afterTide: true, star: 1 },
      { kind: "moat", value: 30, afterTide: true, star: 2 },
      { kind: "moat", value: 80, afterTide: true, star: 3 },
    ],
    gives: ["mold:star"],
  },
  {
    // 5. Tall: stack molds and pat between them.
    id: "sixty", beach: "dunes", tools: WITH("wall", "smooth"), molds: ["bucket", "square"], things: {},
    sand: 40, capacity: 80, time: 300, tide: tide(0.1, 0.2, 3),
    goals: [
      { kind: "tallest", value: 40, star: 1 },
      { kind: "tallest", value: 60, star: 2 },
      { kind: "tallest", value: 60, afterTide: true, star: 3 },
    ],
    gives: ["thing:pebbles"],
  },
  {
    // 6. A channel to the sea: bridge it and keep the bridge.
    id: "bridge_it", beach: "dunes", tools: WITH("trench", "wall", "smooth"), molds: ["bucket", "square"], things: { bridge: 1, flag: 1 },
    sand: 30, capacity: 70, time: 270, tide: tide(0.22, 0.3, 5),
    setup: (b) => { b.path("trench", [[0, -3.6], [0, 0.4], [0.2, 2.6], [0.3, 4.4]], 0.13 * TOY, 3); },
    goals: [
      { kind: "bridge", afterTide: true, star: 1 },
      { kind: "flag", afterTide: true, star: 2 },
      { kind: "lose", value: 30, afterTide: true, star: 3 },
    ],
    gives: ["mold:stairs"],
  },
  {
    // 7. Drip castles on the lagoon: little blobs stacked into spires.
    id: "drip_garden", beach: "lagoon", tools: ["scoop", "drip", "smooth", "pat"], molds: [], things: {},
    sand: 30, capacity: 50, time: 240, tide: null,
    goals: [
      { kind: "built", value: 10, star: 1 },
      { kind: "tallest", value: 20, star: 2 },
      { kind: "tallest", value: 30, star: 3 },
    ],
    gives: ["mold:shell"],
  },
  {
    // 8. Three towers through a storm.
    id: "towers_storm", beach: "dunes", tools: WITH("trench", "wall", "smooth", "water"), molds: ["bucket", "square"], things: {},
    sand: 30, capacity: 80, time: 300, tide: tide(0.3, 0.75, 8, "storm"),
    goals: [
      { kind: "towers", value: 1, afterTide: true, star: 1 },
      { kind: "towers", value: 2, afterTide: true, star: 2 },
      { kind: "towers", value: 3, afterTide: true, star: 3 },
    ],
    gives: ["flag:checker"],
  },
  {
    // 9. Moonlit: keep the lanterns burning through a long tide.
    id: "lantern_walk", beach: "moonlit", tools: WITH("trench", "wall", "smooth"), molds: ["bucket", "square"], things: { lantern: 6 },
    sand: 30, capacity: 80, time: 300, tide: tide(0.32, 0.2, 5, "long"),
    goals: [
      { kind: "standing", thing: "lantern", value: 2, afterTide: true, star: 1 },
      { kind: "standing", thing: "lantern", value: 4, afterTide: true, star: 2 },
      { kind: "standing", thing: "lantern", value: 6, afterTide: true, star: 3 },
    ],
    gives: ["thing:lantern", "thing:torch"],
  },
  {
    // 10. Nordic: hide behind the rocks from fast hard waves.
    id: "behind_rocks", beach: "nordic", tools: WITH("trench", "wall", "smooth", "carve"), molds: ["bucket", "square"], things: { flag: 1 },
    sand: 30, capacity: 80, time: 300, tide: tide(0.35, 0.6, 7),
    setup: (b) => { for (const x of [-1.6, -0.5, 0.6, 1.7]) b.thing("rock", x, 1.3, 0, x * 1.7); },
    goals: [
      { kind: "flag", afterTide: true, star: 1 },
      { kind: "tallest", value: 25, afterTide: true, star: 2 },
      { kind: "lose", value: 40, afterTide: true, star: 3 },
    ],
    gives: ["crabshell:tin_can"],
  },
  {
    // 11. Twenty litres, no digging: every litre counts.
    id: "twenty_litres", beach: "dunes", tools: ["pour", "pat", "smooth", "wall", "mold", "place", "hand"], molds: ["bucket", "square"], things: { flag: 1 },
    sand: 20, capacity: 20, time: 240, tide: tide(0.25, 0.3, 5),
    goals: [
      { kind: "flag", afterTide: true, star: 1 },
      { kind: "tallest", value: 15, afterTide: true, star: 2 },
      { kind: "time", value: 90, star: 3 },
    ],
    gives: ["mold:wallblock"],
  },
  {
    // 12. Volcanic: the sea comes twice.
    id: "double_trouble", beach: "volcanic", tools: WITH("trench", "wall", "smooth", "carve", "level"), molds: ["bucket", "square", "spire"], things: { flag: 1 },
    sand: 35, capacity: 100, time: 300, tide: tide(0.38, 0.4, 6, "double"),
    goals: [
      { kind: "flag", afterTide: true, star: 1 },
      { kind: "tallest", value: 30, afterTide: true, star: 2 },
      { kind: "moat", value: 20, afterTide: true, star: 3 },
    ],
    gives: ["flag:wave"],
  },
  {
    // 13. Lagoon: a long high tide, a chest on the berm, and a moat that must hold.
    id: "lagoon_moat", beach: "lagoon", tools: WITH("trench", "wall", "smooth", "level"), molds: ["bucket", "square"], things: {},
    sand: 35, capacity: 100, time: 330, tide: tide(0.55, 0.3, 6, "long"),
    setup: (b) => { b.thing("chest", 0, -0.6); },
    goals: [
      { kind: "dry", afterTide: true, star: 1 },
      { kind: "moat", value: 40, afterTide: true, star: 2 },
      { kind: "lose", value: 30, afterTide: true, star: 3 },
    ],
    gives: ["mold:fish"],
  },
  {
    // 14. The rogue wave: one wave much bigger than the rest.
    id: "rogue", beach: "nordic", tools: WITH("trench", "wall", "smooth", "carve", "water"), molds: ["bucket", "square", "wallblock"], things: { flag: 1, lantern: 3 },
    sand: 35, capacity: 100, time: 330, tide: tide(0.42, 0.5, 6, "rogue"),
    goals: [
      { kind: "flag", afterTide: true, star: 1 },
      { kind: "standing", thing: "lantern", value: 2, afterTide: true, star: 2 },
      { kind: "tallest", value: 35, afterTide: true, star: 3 },
    ],
    gives: ["flag:crab"],
  },
  {
    // 15. The grand keep: everything you know against a high tide.
    id: "grand_keep", beach: "dunes", tools: WITH("trench", "wall", "smooth", "carve", "level", "water"), molds: ["bucket", "square", "keep", "wallblock", "spire"], things: { flag: 1 },
    sand: 50, capacity: 160, time: 420, tide: tide(0.62, 0.5, 8),
    goals: [
      { kind: "flag", afterTide: true, star: 1 },
      { kind: "built", value: 150, afterTide: true, star: 2 },
      { kind: "tallest", value: 50, afterTide: true, star: 3 },
    ],
    gives: ["mold:dome"],
  },
];

export const challengeDef = (id: string): ChallengeDef | undefined => CHALLENGES.find((c) => c.id === id);

/** Text key and numbers of a goal. */
export function goalText(g: GoalDef): { key: string; vars?: Record<string, string | number> } {
  switch (g.kind) {
    case "towers": return { key: "goal.towers", vars: { n: g.value ?? 1 } };
    case "tallest": return { key: g.afterTide ? "goal.tallestAfter" : "goal.tallest", vars: { cm: g.value ?? 0 } };
    case "built": return { key: g.afterTide ? "goal.builtAfter" : "goal.built", vars: { litres: g.value ?? 0 } };
    case "most": return { key: "goal.most", vars: { litres: g.value ?? 0 } };
    case "flag": return { key: "goal.flag" };
    case "dry": return { key: "goal.dry" };
    case "moat": return { key: "goal.moat", vars: { litres: g.value ?? 0 } };
    case "lose": return { key: "goal.lose", vars: { percent: g.value ?? 0 } };
    case "bridge": return { key: "goal.bridge" };
    case "standing": return { key: "goal.standing." + (g.thing ?? "lantern"), vars: { n: g.value ?? 1 } };
    case "time": return { key: "goal.time", vars: { seconds: g.value ?? 0 } };
  }
}

const alive = (t: Thing) => t.state === "ok";

/** How far along a goal is (0..1) and whether it counts as done. */
export function evaluateGoal(g: GoalDef, f: GoalFacts): { progress: number; met: boolean } {
  const v = g.value ?? 0;
  let progress = 0;
  let met = false;
  switch (g.kind) {
    case "towers": progress = f.towers / Math.max(1, v); met = f.towers >= v; break;
    case "tallest": { const cm = f.now.tallest / TOY_CM; progress = cm / Math.max(1, v); met = cm >= v; break; }
    case "built": { const l = f.now.built / TOY_LITRE; progress = l / Math.max(1, v); met = l >= v; break; }
    case "most": {
      const l = (f.before ?? f.now).built / TOY_LITRE;
      met = l <= v;
      progress = met ? 1 : clamp(v / Math.max(l, 1e-6), 0, 1);
      break;
    }
    case "flag": met = f.things.some((t) => t.kind === "flag" && alive(t)); progress = met ? 1 : 0; break;
    case "dry": {
      const chest = f.things.find((t) => t.kind === "chest");
      met = !!chest && !f.wet.has(chest.id);
      progress = met ? 1 : 0;
      break;
    }
    case "moat": { const l = f.now.moat / TOY_LITRE; progress = l / Math.max(1, v); met = l >= v; break; }
    case "lose": {
      if (!f.before || f.before.built <= 1e-6) { met = !f.tideDone; progress = met ? 1 : 0; break; }
      const lost = clamp(1 - f.now.built / f.before.built, 0, 1) * 100;
      met = lost <= v;
      progress = met ? 1 : clamp(v / lost, 0, 1);
      break;
    }
    case "bridge": met = f.things.some((t) => t.kind === "bridge" && alive(t) && t.integrity > 0.5); progress = met ? 1 : 0; break;
    case "standing": {
      const n = f.things.filter((t) => t.kind === g.thing && alive(t)).length;
      progress = n / Math.max(1, v); met = n >= v; break;
    }
    case "time": {
      const left = f.bellLeft ?? 0;
      met = f.bellLeft !== null && left >= v;
      progress = f.bellLeft === null ? 1 : met ? 1 : 0;
      break;
    }
  }
  return { progress: clamp(progress, 0, 1), met };
}

/** Every goal's state, the stars earned so far, and what the next star needs. */
export function evaluateChallenge(def: ChallengeDef, f: GoalFacts): { goals: GoalState[]; stars: number; nextStar: { key: string; vars?: Record<string, string | number> } | null } {
  const goals: GoalState[] = def.goals.map((g) => {
    const { progress, met } = evaluateGoal(g, f);
    const after = !!g.afterTide && def.tide !== null;
    // Goals about the tide only count once it has been; "most" and "time" are settled at the bell.
    const settled = after ? f.tideDone : g.kind === "time" ? f.bellLeft !== null : true;
    const t = goalText(g);
    return { key: t.key, vars: t.vars, progress, done: met && settled, afterTide: after };
  });
  let stars = 0;
  for (const s of [1, 2, 3] as const) {
    const mine = def.goals.map((g, i) => [g, goals[i]] as const).filter(([g]) => g.star === s);
    if (mine.length && mine.every(([, st]) => st.done)) stars = s;
    else break;
  }
  const next = def.goals.map((g, i) => [g, goals[i]] as const).filter(([g, st]) => !st.done && g.star > stars).sort((a, b) => a[0].star - b[0].star)[0];
  return { goals, stars, nextStar: next ? { key: next[1].key, vars: next[1].vars } : null };
}

/** Molds that make towers (counted by "towers" goals). */
export const TOWER_MOLDS: MoldId[] = ["bucket", "square", "keep", "spire", "dome"];

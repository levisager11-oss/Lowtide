// Treasures and bottles: a few buried on fitting spots each round, some washed up after each
// tide, collected with a tap. They fill the lost-and-found shelf, give shells (more the first
// time) and can then be put on castles as decorations. The crab scratches near buried ones.
import { BOTTLES, THINGS, treasuresOf, type BeachId, type Rarity, type ThingDef, type ThingKind } from "../core/catalog";
import { HALF, LOW_TIDE, N, clamp } from "../core/constants";
import type { Ctx } from "./ctx";
import { BOTTLE_CHANCE, BOTTLE_SHELLS, BURY_DEPTH, CRAB_DIG_EVERY, RARITY_WEIGHT, SIFT_SECONDS, TREASURE_SHELLS } from "./tables";

export interface Treasures {
  /** Bury this many finds (treasures, now and then a bottle) for this round. */
  bury(count: number): void;
  /** Leave finds on the wet sand after a tide. */
  washUp(count: number): void;
  collectible(id: number): boolean;
  collect(id: number): void;
  update(dt: number): void;
  /** The sieve worked this spot for dt seconds: finds buried under it come up once sifted long enough. */
  sift(x: number, z: number, radius: number, dt: number): void;
  /** Forget every find (a new beach). */
  clear(): void;
}

const RARITIES: Rarity[] = ["common", "uncommon", "rare", "legendary"];

export const rarityOf = (kind: ThingKind): Rarity => (THINGS[kind] as ThingDef).treasure?.rarity ?? "common";

/** A treasure of this beach, weighted by rarity. */
export function pickTreasure(beach: BeachId, r: () => number): ThingKind {
  const pool = treasuresOf(beach);
  const weights = pool.map((k) => RARITY_WEIGHT[rarityOf(k)]);
  let x = r() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) {
    x -= weights[i];
    if (x < 0) return pool[i];
  }
  return pool[0];
}

export function createTreasures(ctx: Ctx): Treasures {
  const { sim, bus, state } = ctx;
  const P = () => ctx.parts;
  let digIn = CRAB_DIG_EVERY[0];
  /** Seconds the sieve has worked over each buried find. */
  const sifted = new Map<number, number>();

  const minDistOk = (x: number, z: number, d: number) =>
    sim.things.every((t) => t.state === "gone" || Math.hypot(t.x - x, t.z - z) > d);

  /** A random spot that fits: away from the edges and other things, and passing the test.
   *  Only on the beach part of the plot (z up to HALF): nothing is hidden out under the sea. */
  function spot(test: (x: number, z: number, i: number) => boolean, tries = 220): { x: number; z: number } | null {
    const margin = 0.7;
    for (let k = 0; k < tries; k++) {
      const x = (ctx.random() * 2 - 1) * (HALF - margin);
      const z = (ctx.random() * 2 - 1) * (HALF - margin);
      const ci = clamp(Math.floor((x + HALF) / (2 * HALF / N)), 0, N - 1);
      const cj = clamp(Math.floor((z + HALF) / (2 * HALF / N)), 0, N - 1);
      if (!minDistOk(x, z, 0.45)) continue;
      if (test(x, z, cj * N + ci)) return { x, z };
    }
    return null;
  }

  /** What to put there: usually a treasure of this beach, sometimes a bottle. */
  function pickFind(): { kind: ThingKind; variant: number } {
    if (ctx.random() < BOTTLE_CHANCE) {
      const missing = Array.from({ length: BOTTLES }, (_, i) => i).filter((i) => !state.profile.bottles.includes(i));
      const pool = missing.length ? missing : Array.from({ length: BOTTLES }, (_, i) => i);
      return { kind: "bottle", variant: pool[Math.floor(ctx.random() * pool.length) % pool.length] };
    }
    return { kind: pickTreasure(state.beach, ctx.random), variant: Math.floor(ctx.random() * 4) };
  }

  function add(kind: ThingKind, variant: number, x: number, z: number, buried?: number): void {
    try {
      const id = sim.addThing({ kind, variant, x, z, rot: ctx.random() * Math.PI * 2, scale: 1, buried });
      P().book.mark(id, "wild");
    } catch (err) {
      console.warn("[game] could not place a find", err);
    }
  }

  const self: Treasures = {
    bury(count) {
      const base = sim.fields.base;
      for (let n = 0; n < count; n++) {
        // Dry or damp sand above the water line: the berm and the upper beach.
        const s = spot((_x, _z, i) => (base[i] ?? 0) > LOW_TIDE + 0.15);
        if (!s) continue;
        const f = pickFind();
        add(f.kind, f.variant, s.x, s.z, BURY_DEPTH[0] + ctx.random() * (BURY_DEPTH[1] - BURY_DEPTH[0]));
      }
      digIn = CRAB_DIG_EVERY[0] * 0.5;
    },
    washUp(count) {
      const f = sim.fields;
      for (let n = 0; n < count; n++) {
        // Wet sand the water has just left, above the low-tide line.
        let s = spot((x, z, i) => f.water[i] < 0.01 && f.moist[i] > 0.55 && sim.groundAt(x, z) > LOW_TIDE + 0.04);
        if (!s) s = spot((x, z, i) => f.water[i] < 0.01 && sim.groundAt(x, z) > LOW_TIDE + 0.04 && z > 0);
        if (!s) continue;
        const find = pickFind();
        add(find.kind, find.variant, s.x, s.z);
      }
    },
    collectible(id) {
      if (P().book.owner(id) !== "wild") return false;
      const t = sim.thing(id);
      return !!t && t.state !== "buried" && t.state !== "gone";
    },
    collect(id) {
      const t = sim.thing(id);
      if (!t || !self.collectible(id)) return;
      const { kind, variant, x, y, z } = t;
      sim.removeThing(id);
      P().book.forget(id);
      const prof = state.profile;
      let first: boolean, shells: number;
      if (kind === "bottle") {
        first = !prof.bottles.includes(variant);
        if (first) { prof.bottles.push(variant); prof.bottles.sort((a, b) => a - b); }
        shells = BOTTLE_SHELLS[first ? 0 : 1];
      } else {
        const had = prof.treasures[kind] ?? 0;
        first = had === 0;
        prof.treasures[kind] = had + 1;
        shells = TREASURE_SHELLS[rarityOf(kind)][first ? 0 : 1];
        P().progress.event("treasure_found");
      }
      bus.emit("game:found", { kind, variant, x, y, z, first, shells });
      P().progress.shells(shells);
      P().progress.add("finds");
      P().progress.check();
      P().round.refreshAllowance();
      ctx.buzz([20, 40, 30]);
      ctx.profileChanged();
    },
    update(dt) {
      if (state.screen !== "play" || state.paused) return;
      if (state.phase !== "build" && !(state.mode === "free" && state.phase === "idle")) return;
      digIn -= dt;
      if (digIn > 0) return;
      digIn = CRAB_DIG_EVERY[0] + ctx.random() * (CRAB_DIG_EVERY[1] - CRAB_DIG_EVERY[0]);
      const buried = P().book.ids("wild").map((id) => sim.thing(id)).filter((t) => t && t.state === "buried");
      if (!buried.length || !state.profile.settings.crab) return;
      const t = buried[Math.floor(ctx.random() * buried.length) % buried.length]!;
      const a = ctx.random() * Math.PI * 2, d = 0.15 + ctx.random() * 0.2;
      bus.emit("game:crab", { mood: "dig", x: t.x + Math.cos(a) * d, z: t.z + Math.sin(a) * d });
      if (!P().crab.tip("crab.tip.dig") && state.tools.includes("sieve")) P().crab.tip("crab.tip.sieve");
    },
    sift(x, z, radius, dt) {
      for (const id of P().book.ids("wild")) {
        const t = sim.thing(id);
        if (!t || t.state !== "buried") continue;
        if (Math.hypot(t.x - x, t.z - z) > radius + 0.08) continue;
        const s = (sifted.get(id) ?? 0) + dt;
        sifted.set(id, s);
        if (s >= SIFT_SECONDS) { sifted.delete(id); sim.unbury(id); }
      }
    },
    clear() { sifted.clear(); },
  };

  bus.on("sim:thing", (e) => {
    if (P().book.owner(e.id) !== "wild") return;
    if (e.what === "unearthed") {
      bus.emit("game:crab", { mood: "curious", x: e.x, z: e.z });
      P().crab.tip("crab.tip.glint");
    }
    if (e.what === "lost") P().book.forget(e.id);
  });

  return self;
}

export { RARITIES };

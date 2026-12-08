// Saving and loading: a castle round-trips, stays small, and bad bytes are refused without harm.
import { describe, expect, it } from "vitest";
import { MOLDS } from "../../src/core/catalog";
import { N } from "../../src/core/constants";
import { op, rig, run } from "./helpers";

/** A busy castle: molds of every kind, walls, a moat, things. */
function buildCastle(r: ReturnType<typeof rig>): void {
  const sim = r.sim;
  for (let a = 0; a < 2 * Math.PI; a += 0.05) sim.brush(op("trench", Math.cos(a) * 1.4, -1.5 + Math.sin(a) * 1.4, { radius: 0.12, dt: 0.1, dirX: -Math.sin(a), dirZ: Math.cos(a) }));
  for (let pass = 0; pass < 10; pass++) for (let a = 0; a < 2 * Math.PI; a += 0.04) sim.brush(op("wall", Math.cos(a) * 1.0, -1.5 + Math.sin(a) * 1.0, { radius: 0.12, dt: 0.1, dirX: -Math.sin(a), dirZ: Math.cos(a) }));
  MOLDS.forEach((mold, n) => {
    const a = (n / MOLDS.length) * 2 * Math.PI;
    sim.stamp({ mold, x: Math.cos(a) * 0.6, z: -1.5 + Math.sin(a) * 0.6, rot: a, scale: 1, carried: Infinity });
  });
  for (let n = 0; n < 4; n++) sim.stamp({ mold: "bucket", x: 0, z: -1.5, rot: 0, scale: 1.2 - n * 0.15, carried: Infinity });
  for (let f = 0; f < 60; f++) sim.brush(op("drip", 2.5, -3, { radius: 0.05, dt: 0.1, carriedMoist: 0.95 }));
  for (let f = 0; f < 40; f++) sim.brush(op("rake", -3 + f * 0.05, 1, { radius: 0.2, dt: 0.1 }));
  sim.addThing({ kind: "flag", x: 0, z: -1.5, variant: 3 });
  sim.addThing({ kind: "chest", x: 3, z: 1, buried: 0.1 });
  sim.addThing({ kind: "arch", x: 1.0, z: -1.5, rot: 1.2 });
  sim.addThing({ kind: "shell_small", x: -2, z: 2 });
  run(sim, 5);
}

describe("save and load", { timeout: 120_000 }, () => {
  it("round-trips a castle closely, under 45 KB", () => {
    const a = rig();
    buildCastle(a);
    const bytes = a.sim.save();
    expect(bytes.length).toBeLessThan(45 * 1024);
    const b = rig("lagoon");
    b.sim.load(bytes);
    expect(b.sim.beach).toBe("dunes");
    let dg = 0, dm = 0, dp = 0;
    for (let k = 0; k < N * N; k++) {
      dg = Math.max(dg, Math.abs(a.W.ground[k] - b.W.ground[k]));
      dm = Math.max(dm, Math.abs(a.W.moist[k] - b.W.moist[k]));
      dp = Math.max(dp, Math.abs(a.W.pack[k] - b.W.pack[k]));
    }
    expect(dg).toBeLessThan(0.002);
    expect(dm).toBeLessThan(0.02);
    expect(dp).toBeLessThan(0.02);
    expect(b.sim.things.map((t) => [t.kind, t.variant, t.state])).toEqual(a.sim.things.map((t) => [t.kind, t.variant, t.state]));
    for (let n = 0; n < a.sim.things.length; n++) {
      expect(b.sim.things[n].x).toBeCloseTo(a.sim.things[n].x, 2);
      expect(b.sim.things[n].z).toBeCloseTo(a.sim.things[n].z, 2);
    }
    // Saving the loaded beach again gives the same bytes.
    expect(Array.from(b.sim.save())).toEqual(Array.from(bytes));
    // New things don't reuse ids.
    const id = b.sim.addThing({ kind: "rock", x: 0, z: 0 });
    expect(b.sim.things.filter((t) => t.id === id).length).toBe(1);
  });

  it("a wild, noisy beach still fits in 70 KB (coarser, never bigger)", () => {
    const r = rig();
    let s = 1;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < N * N; k++) {
      r.W.ground[k] = Math.min(1.8, Math.max(r.W.bed[k], r.W.ground[k] + (rnd() - 0.5) * 0.3));
      r.W.moist[k] = rnd();
      r.W.pack[k] = rnd();
    }
    const bytes = r.sim.save();
    expect(bytes.length).toBeLessThanOrEqual(70 * 1024);
    const b = rig();
    b.sim.load(bytes);
    let dg = 0;
    for (let k = 0; k < N * N; k++) dg = Math.max(dg, Math.abs(r.W.ground[k] - b.W.ground[k]));
    expect(dg).toBeLessThan(0.05);
  });

  it("refuses bad bytes and leaves the beach as it was", () => {
    const a = rig();
    buildCastle(a);
    const good = a.sim.save();
    const b = rig();
    b.sim.stamp({ mold: "dome", x: 1, z: -1, rot: 0, scale: 1, carried: Infinity });
    b.sim.addThing({ kind: "flag", x: 1, z: -1 });
    const before = b.W.ground.slice();
    const bad: Uint8Array[] = [
      new Uint8Array(0),
      new Uint8Array([1, 2, 3, 4, 5]),
      good.slice(0, good.length >> 1),
      (() => { const c = good.slice(); c[c.length - 3] ^= 0x55; return c; })(),
      (() => { const c = good.slice(); c[3] = 99; return c; })(),
      (() => { const c = good.slice(); c[20] ^= 0xff; return c; })(),
    ];
    for (const bytes of bad) {
      expect(() => b.sim.load(bytes)).toThrow();
      let same = true;
      for (let k = 0; k < N * N; k++) if (b.W.ground[k] !== before[k]) { same = false; break; }
      expect(same).toBe(true);
      expect(b.sim.things.length).toBe(1);
    }
  });
});

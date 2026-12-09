// Saving and loading: a castle round-trips, stays small, and bad bytes are refused without harm.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { MOLDS } from "../../src/core/catalog";
import { CELLS, N, NZ } from "../../src/core/constants";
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
    for (let k = 0; k < CELLS; k++) {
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
    for (let k = 0; k < CELLS; k++) {
      r.W.ground[k] = Math.min(1.8, Math.max(r.W.bed[k], r.W.ground[k] + (rnd() - 0.5) * 0.3));
      r.W.moist[k] = rnd();
      r.W.pack[k] = rnd();
    }
    const bytes = r.sim.save();
    expect(bytes.length).toBeLessThanOrEqual(70 * 1024);
    const b = rig();
    b.sim.load(bytes);
    let dg = 0;
    for (let k = 0; k < CELLS; k++) dg = Math.max(dg, Math.abs(r.W.ground[k] - b.W.ground[k]));
    expect(dg).toBeLessThan(0.05);
  });

  it("loads a save from the game before the plot reached into the sea into the beach rows, with untouched sea bed beyond", () => {
    // Written by the old game (256 x 256 cells, commit 95f8af4), with what that game loaded from it.
    const old = JSON.parse(readFileSync(new URL("./fixtures/old-save-v1.json", import.meta.url), "utf8")) as {
      save: string; beach: string; groundHash: number; moistHash: number; packHash: number; built: number;
      samples: { k: number; ground: number; moist: number; pack: number }[];
      things: { kind: string; variant: number; state: string; x: number; y: number; z: number }[];
    };
    const bytes = Uint8Array.from(Buffer.from(old.save, "base64"));
    expect(bytes[3]).toBe(1);
    const b = rig();
    b.sim.stamp({ mold: "dome", x: 1, z: 6.5, rot: 0, scale: 1, carried: Infinity }); // something in the new rows to be cleared
    b.sim.load(bytes);
    expect(b.sim.beach).toBe(old.beach);
    // The old plot's rows hold exactly what the old game loaded.
    const hash = (a: Float32Array, n: number) => {
      const u = new Uint8Array(a.buffer, a.byteOffset, n * 4);
      let h = 0x811c9dc5;
      for (let i = 0; i < u.length; i++) { h ^= u[i]; h = Math.imul(h, 0x01000193); }
      return h >>> 0;
    };
    expect(hash(b.W.ground, N * N)).toBe(old.groundHash);
    expect(hash(b.W.moist, N * N)).toBe(old.moistHash);
    expect(hash(b.W.pack, N * N)).toBe(old.packHash);
    for (const s of old.samples) {
      expect(b.W.ground[s.k]).toBe(s.ground);
      expect(b.W.moist[s.k]).toBe(s.moist);
      expect(b.W.pack[s.k]).toBe(s.pack);
    }
    // Beyond them: the untouched sea bed, wet and loose as on a fresh beach.
    const fresh = rig(old.beach as never);
    for (let k = N * N; k < CELLS; k++) {
      expect(b.W.ground[k]).toBe(b.W.base[k]);
      expect(b.W.moist[k]).toBe(fresh.W.moist[k]);
      expect(b.W.pack[k]).toBe(fresh.W.pack[k]);
    }
    // (old.built: sand above minus sand below the untouched beach, m³, over the whole old plot)
    let net = 0;
    for (let k = 0; k < CELLS; k++) net += b.W.ground[k] - b.W.base[k];
    expect(net * 0.04 * 0.04).toBeCloseTo(old.built, 5);
    expect(b.sim.things.map((t) => ({ kind: t.kind, variant: t.variant, state: t.state, x: t.x, y: t.y, z: t.z }))).toEqual(old.things);
    // It saves again in the new form (all NZ rows) and comes back the same.
    const again = b.sim.save();
    expect(again[3]).toBe(2);
    const c = rig();
    c.sim.load(again);
    for (let k = 0; k < CELLS; k++) expect(Math.abs(c.W.ground[k] - b.W.ground[k])).toBeLessThan(0.0006);
    expect(NZ).toBeGreaterThan(N);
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
      for (let k = 0; k < CELLS; k++) if (b.W.ground[k] !== before[k]) { same = false; break; }
      expect(same).toBe(true);
      expect(b.sim.things.length).toBe(1);
    }
  });
});

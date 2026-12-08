// The sea against a castle: a packed tower in surging water melts over several waves (not one),
// and a wall in front of it buys it time.
import { describe, expect, it } from "vitest";
import { rig, run } from "./helpers";

const LEVEL = 0.05;

/** A packed ~0.55 m bucket tower whose foot stands 2 cm under the still water, after the tide came in. */
function towerInSurf(withWall: boolean) {
  const r = rig();
  let z = 0;
  for (let t = 0; t < 5; t += 0.02) if (r.sim.groundAt(0, t) < LEVEL - 0.02) { z = t; break; }
  for (let n = 0; n < 2; n++) expect(r.sim.stamp({ mold: "bucket", x: 0, z, rot: 0, scale: 1.05, carried: Infinity }).ok).toBe(true);
  if (withWall) {
    for (let pass = 0; pass < 30; pass++) {
      for (let x = -0.5; x <= 0.5; x += 0.02) {
        r.sim.brush({ kind: "wall", x, z: z + 0.35, radius: 0.1, strength: 1, dt: 0.1, dirX: 1, dirZ: 0, carried: Infinity, carriedMoist: 0.6 });
      }
    }
  }
  run(r.sim, 1);
  r.sim.setSea({ level: LEVEL, rate: 0.05 });
  run(r.sim, 12);
  return { r, z };
}

/** Send waves 9 s apart; the tower's height and the sand left in it after each. */
function waves(r: ReturnType<typeof rig>, z: number, n: number, power: number): { tallest: number; built: number }[] {
  const out: { tallest: number; built: number }[] = [];
  for (let w = 0; w < n; w++) {
    r.sim.sendWave(power);
    run(r.sim, 9);
    const m = r.sim.measureAround(0, z, 0.2);
    out.push({ tallest: m.tallest, built: m.built });
  }
  return out;
}

describe("erosion", { timeout: 300_000 }, () => {
  it("a packed tower in surging water stands one wave but loses its shape within six", () => {
    const { r, z } = towerInSurf(false);
    const m0 = r.sim.measureAround(0, z, 0.2);
    expect(m0.tallest).toBeGreaterThan(0.5);
    const after = waves(r, z, 6, 0.6);
    // One wave takes a bite, no more.
    expect(after[0].tallest).toBeGreaterThan(m0.tallest * 0.9);
    expect(after[0].built).toBeGreaterThan(m0.built * 0.75);
    // By the sixth, more than half of it is gone.
    expect(after[5].built).toBeLessThan(m0.built * 0.5);
    // It went in lumps, which were announced.
    const lumps = r.events["sim:collapse"] ?? [];
    expect(lumps.length).toBeGreaterThan(2);
    for (const e of lumps) expect(e.volume).toBeGreaterThan(0);
  });

  it("a packed wall in front of it measurably protects it", () => {
    const bare = towerInSurf(false);
    const walled = towerInSurf(true);
    const a = waves(bare.r, bare.z, 5, 0.6);
    const b = waves(walled.r, walled.z, 5, 0.6);
    expect(b[4].built).toBeGreaterThan(a[4].built * 1.3);
  });

  it("the same tower standing in calm water lasts much longer", () => {
    const { r, z } = towerInSurf(false);
    const h0 = r.sim.measureAround(0, z, 0.2).tallest;
    run(r.sim, 54);
    expect(r.sim.measureAround(0, z, 0.2).tallest).toBeGreaterThan(h0 * 0.9);
  });
});

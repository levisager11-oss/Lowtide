// The sea against a castle: a packed bucket tower at the waterline loses its foot and goes in
// chunks over a minute or so of waves (not in one), a wall in front of it buys it time, and in
// calm water it stands for minutes.
import { describe, expect, it } from "vitest";
import { rig, run } from "./helpers";

const LEVEL = 0.05;
/** The toy bucket is about 0.62 m across: measure within this radius of its centre. */
const AROUND = 0.4;

/** A packed bucket tower (about 0.55 m tall) whose foot stands at the still water's edge, after the tide came in. */
function towerInSurf(withWall: boolean) {
  const r = rig();
  let z = 0;
  for (let t = 0; t < 5; t += 0.02) if (r.sim.groundAt(0, t) < LEVEL) { z = t; break; }
  expect(r.sim.stamp({ mold: "bucket", x: 0, z, rot: 0, scale: 1, carried: Infinity }).ok).toBe(true);
  if (withWall) {
    // A packed wall about 25 cm high, 0.7 m out to sea from the tower's centre.
    for (let pass = 0; pass < 30; pass++) {
      for (let x = -0.8; x <= 0.8; x += 0.04) {
        r.sim.brush({ kind: "wall", x, z: z + 0.7, radius: 0.24, strength: 1, dt: 0.1, dirX: 1, dirZ: 0, carried: Infinity, carriedMoist: 0.6 });
      }
    }
  }
  run(r.sim, 1);
  r.sim.setSea({ level: LEVEL, rate: 0.05 });
  run(r.sim, 12);
  return { r, z };
}

/** Send waves 8 s apart; the tower's height and the sand left in it after each. */
function waves(r: ReturnType<typeof rig>, z: number, n: number, power: number): { tallest: number; built: number }[] {
  const out: { tallest: number; built: number }[] = [];
  for (let w = 0; w < n; w++) {
    r.sim.sendWave(power);
    run(r.sim, 8);
    const m = r.sim.measureAround(0, z, AROUND);
    out.push({ tallest: m.tallest, built: m.built });
  }
  return out;
}

describe("erosion", { timeout: 300_000 }, () => {
  it("a packed tower at the waterline stands the first wave but loses about half its sand in 12 waves (96 s)", () => {
    const { r, z } = towerInSurf(false);
    const m0 = r.sim.measureAround(0, z, AROUND);
    expect(m0.tallest).toBeGreaterThan(0.5);
    const after = waves(r, z, 12, 0.6);
    // One wave takes a bite, no more.
    expect(after[0].tallest).toBeGreaterThan(m0.tallest * 0.9);
    expect(after[0].built).toBeGreaterThan(m0.built * 0.75);
    // Not all at once: after four waves most of it still stands.
    expect(after[3].built).toBeGreaterThan(m0.built * 0.55);
    // By the twelfth, about half of it is gone.
    expect(after[11].built).toBeLessThan(m0.built * 0.55);
    // It went in lumps, which were announced, some of them litres big.
    const lumps = r.events["sim:collapse"] ?? [];
    expect(lumps.length).toBeGreaterThan(10);
    for (const e of lumps) expect(e.volume).toBeGreaterThan(0);
    expect(Math.max(...lumps.map((e) => e.volume))).toBeGreaterThan(0.002);
  });

  it("a packed wall in front of it measurably protects it", () => {
    const bare = towerInSurf(false);
    const walled = towerInSurf(true);
    const a = waves(bare.r, bare.z, 12, 0.6);
    const b = waves(walled.r, walled.z, 12, 0.6);
    expect(b[11].built).toBeGreaterThan(a[11].built * 1.25);
  });

  it("the same tower standing in calm water lasts for minutes", () => {
    const { r, z } = towerInSurf(false);
    const m0 = r.sim.measureAround(0, z, AROUND);
    run(r.sim, 120);
    const m = r.sim.measureAround(0, z, AROUND);
    expect(m.tallest).toBeGreaterThan(m0.tallest * 0.9);
    expect(m.built).toBeGreaterThan(m0.built * 0.8);
  });
});

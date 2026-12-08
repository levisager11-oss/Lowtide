// Water: still water stays still, the sea floods and drains the plot, waves run up and back, moats fill.
import { describe, expect, it } from "vitest";
import { N } from "../../src/core/constants";
import { badNumber, cellAt, op, rig, run } from "./helpers";

/** The z (on x = 0) where the untouched beach is at this height. */
function zAtHeight(r: ReturnType<typeof rig>, y: number): number {
  for (let z = -5; z < 5; z += 0.01) if (r.sim.groundAt(0, z) < y) return z;
  return 5;
}

function waterVolume(r: ReturnType<typeof rig>): number {
  let v = 0;
  for (let k = 0; k < N * N; k++) v += r.W.water[k];
  return v;
}

describe("water", { timeout: 120_000 }, () => {
  it("water at rest stays at rest, and the solver goes to sleep", () => {
    const r = rig();
    r.sim.setSea({ level: 0.05, rate: 0.05 });
    run(r.sim, 40);
    const ground = r.W.ground.slice();
    const vol = waterVolume(r);
    run(r.sim, 20);
    let moved = 0;
    for (let k = 0; k < N * N; k++) moved = Math.max(moved, Math.abs(r.W.ground[k] - ground[k]));
    expect(moved).toBeLessThan(0.002);
    expect(r.W.maxSpeed).toBeLessThan(0.15);
    expect(Math.abs(waterVolume(r) - vol) / vol).toBeLessThan(0.02);
    // With the sea level unchanged and no waves, it settles completely (and costs nothing).
    run(r.sim, 120);
    expect(r.sim.waterActive).toBe(false);
  });

  it("the sea floods the plot up to its level and drains when it goes down", () => {
    const r = rig();
    const z = zAtHeight(r, -0.05); // dry at low tide, 10 cm under water at level 0.05
    expect(r.sim.waterAt(0, z)).toBe(0);
    r.sim.setSea({ level: 0.05, rate: 0.05 });
    run(r.sim, 25);
    expect(r.sim.waterAt(0, z)).toBeGreaterThan(0.07);
    expect(r.sim.waterAt(0, z)).toBeLessThan(0.13);
    r.sim.setSea({ level: -0.42, rate: 0.05 });
    run(r.sim, 40);
    expect(r.sim.waterAt(0, z)).toBeLessThan(0.002);
  });

  it("a wave arrives as an event, runs up the dry beach and drains back", () => {
    const r = rig();
    run(r.sim, 2);
    const z = zAtHeight(r, r.sim.sea.level + 0.08);
    r.sim.sendWave(1);
    expect(r.sim.sea.fronts.length).toBe(1);
    let reached = 0;
    for (let s = 0; s < 60 * 12; s++) { r.sim.step(1 / 60); reached = Math.max(reached, r.sim.waterAt(0, z)); }
    expect(r.events["sim:wave"]?.length).toBe(1);
    expect(reached).toBeGreaterThan(0.003);
    run(r.sim, 30);
    expect(r.sim.waterAt(0, z)).toBeLessThan(0.001);
    expect(badNumber(r.sim, r.W)).toBeNull();
  });

  it("a moat dug near the sea fills with water from the waves", () => {
    const r = rig();
    const zc = zAtHeight(r, -0.2) - 0.6;
    for (let a = 0; a < 2 * Math.PI; a += 0.04) {
      for (let pass = 0; pass < 3; pass++) {
        r.sim.brush(op("trench", Math.cos(a) * 0.5, zc + Math.sin(a) * 0.5, { radius: 0.1, dt: 0.1, dirX: -Math.sin(a), dirZ: Math.cos(a) }));
      }
    }
    r.sim.setSea({ level: -0.25, rate: 0.05 });
    let most = 0;
    for (let n = 0; n < 3; n++) {
      r.sim.sendWave(1);
      for (let s = 0; s < 480; s++) { r.sim.step(1 / 60); if (s % 60 === 0) most = Math.max(most, r.sim.measure().moat); }
    }
    expect(most).toBeGreaterThan(0.003);
  });

  it("the sides let the sea in where the beach outside is under water", () => {
    const r = rig();
    r.sim.setSea({ level: 0.05, rate: 0.05 });
    run(r.sim, 30);
    const z = zAtHeight(r, -0.1);
    const j = cellAt(0, z) >> 8;
    expect(r.W.water[j * N]).toBeGreaterThan(0.1);
    expect(r.W.water[j * N + N - 1]).toBeGreaterThan(0.1);
  });

  it("splashes are rate-limited", () => {
    const r = rig();
    for (let i = -3; i <= 3; i++) r.sim.stamp({ mold: "wallblock", x: i * 0.3, z: zAtHeight(r, -0.25) - 0.2, rot: 0, scale: 1, carried: Infinity });
    r.sim.setSea({ level: -0.3, rate: 0.05 });
    run(r.sim, 5);
    for (let n = 0; n < 4; n++) { r.sim.sendWave(1.2); run(r.sim, 5); }
    const splashes = r.events["sim:splash"] ?? [];
    expect(splashes.length).toBeGreaterThan(0);
    expect(splashes.length).toBeLessThanOrEqual(25 / 0.12 + 1);
  });
});

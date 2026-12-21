// The two beaches added in 2.0 in the simulation: the delta's river runs in and stays in its bed,
// its clay keeps a molded tower standing as it dries; no other beach has a river.
import { describe, expect, it } from "vitest";
import { N, colOf, rowOf } from "../../src/core/constants";
import { riverAt } from "../../src/core/beachProfile";
import { rig, run } from "./helpers";

const at = (x: number, z: number) => Math.floor(rowOf(z)) * N + Math.floor(colOf(x));

describe("the Desert Delta", () => {
  it("has a river that runs in at the side, down its bed and into the sea", () => {
    const { sim, W } = rig("delta");
    run(sim, 12);
    for (const [x, z] of [[-5.0, -0.95], [-3.7, 0], [-3.0, 1.5]] as [number, number][]) {
      expect(W.water[at(x, z)], `${x},${z}`).toBeGreaterThan(0.015);
      expect(Math.hypot(W.vx[at(x, z)], W.vz[at(x, z)]), `${x},${z}`).toBeGreaterThan(0.15);
    }
    // Its hard bed is not cut into a canyon, and the berm beside it stays dry.
    let deepest = 0;
    for (let k = 0; k < W.ground.length; k++) deepest = Math.min(deepest, W.ground[k] - W.base[k]);
    expect(deepest).toBeGreaterThan(-0.03);
    expect(W.water[at(1, -1)]).toBe(0);
  }, 60_000);

  it("fills a moat dug from the river", () => {
    const { sim } = rig("delta");
    run(sim, 3);
    // A channel from the river to a ring round a spot on the berm.
    const pts: [number, number][] = [];
    for (let k = 0; k <= 20; k++) pts.push([-4.2 + k * 0.17, -0.5 - k * 0.04]);
    for (let pass = 0; pass < 3; pass++) {
      for (const [x, z] of pts) sim.brush({ kind: "scoop", x, z, radius: 0.22, strength: 1, dt: 0.1, dirX: 1, dirZ: 0, carried: 0, carriedMoist: 0.5 });
      for (let k = 0; k < 40; k++) {
        const a = (k / 40) * Math.PI * 2;
        sim.brush({ kind: "scoop", x: 0.2 + Math.cos(a) * 0.9, z: -1.3 + Math.sin(a) * 0.9, radius: 0.22, strength: 1, dt: 0.1, dirX: 0, dirZ: 0, carried: 0, carriedMoist: 0.5 });
      }
      run(sim, 1);
    }
    run(sim, 25);
    // Shown as litres (0.008 m³ each): a moat like this holds most of what "River keeper" asks (12).
    expect(sim.measure().moat / 0.008).toBeGreaterThan(7);
  }, 60_000);

  it("bakes packed clay hard: a molded tower keeps its height as it dries", () => {
    const { sim, W } = rig("delta");
    sim.stamp({ mold: "bucket", x: 1.5, z: -1.5, rot: 0, scale: 1, carried: Infinity });
    const h0 = sim.measureAround(1.5, -1.5, 0.4).tallest;
    run(sim, 90);
    const k = at(1.5, -1.5);
    expect(W.moist[k]).toBeLessThan(0.45);
    expect(W.pack[k]).toBeGreaterThan(0.95);
    expect(sim.measureAround(1.5, -1.5, 0.4).tallest).toBeGreaterThan(h0 - 0.01);
  }, 60_000);
});

describe("the other beaches", () => {
  it("have no river", () => {
    for (const beach of ["dunes", "coral"] as const) {
      const { sim, W } = rig(beach);
      run(sim, 3);
      expect(W.river).toBe(false);
      expect(W.water[at(-5.0, -0.95)]).toBe(0);
    }
    expect(riverAt(4, -4)).toBe(null);
  }, 60_000);
});

describe("the delta's river at rest", () => {
  it("rests once settled, looks the same, and wakes on an edit", () => {
    const { sim, W } = rig("delta");
    run(sim, 20);
    expect(sim.waterActive).toBe(false);
    const k = at(-3.7, 0);
    const depth = W.water[k];
    expect(depth).toBeGreaterThan(0.015);
    run(sim, 10);
    expect(sim.waterActive).toBe(false);
    expect(W.water[k]).toBeCloseTo(depth, 6);
    // Digging beside the river wakes it, and it settles again afterwards.
    sim.brush({ kind: "scoop", x: -3.2, z: 0.4, radius: 0.22, strength: 1, dt: 0.1, dirX: 1, dirZ: 0, carried: 0, carriedMoist: 0.5 });
    run(sim, 0.5);
    expect(sim.waterActive).toBe(true);
    run(sim, 25);
    expect(sim.waterActive).toBe(false);
  }, 60_000);
});

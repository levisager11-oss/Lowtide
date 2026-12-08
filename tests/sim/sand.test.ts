// Sand: volume is kept, dry sand makes ~33° cones, damp packed sand stands, wet sand sags.
import { describe, expect, it } from "vitest";
import { BRUSHES } from "../../src/core/catalog";
import { CELL, N } from "../../src/core/constants";
import { createBuilder } from "../../src/game/builder";
import { pickById } from "../../src/game/picks";
import { cellAt, op, rig, run, sandVolume } from "./helpers";

/** Flank angle (degrees) of a heap centred at (x, z), measured along +x between 25% and 75% of its height. */
function flankAngle(r: ReturnType<typeof rig>, x: number, z: number): number {
  const { W } = r;
  const c = cellAt(x, z);
  const base = W.ground[c + 30];
  const top = W.ground[c] - base;
  let r25 = 0, r75 = 0;
  for (let d = 0; d < 30; d++) {
    const h = W.ground[c + d] - base;
    if (!r75 && h < 0.75 * top) r75 = d;
    if (!r25 && h < 0.25 * top) { r25 = d; break; }
  }
  return (Math.atan((0.5 * top) / ((r25 - r75) * CELL)) * 180) / Math.PI;
}

describe("sand", { timeout: 120_000 }, () => {
  it("pouring dry sand makes a cone at about 33°", () => {
    const r = rig();
    const x = -1, z = -3;
    for (let f = 0; f < 900; f++) {
      r.sim.brush(op("pour", x, z, { radius: 0.03, carriedMoist: 0, dt: 1 / 60 }));
      r.sim.step(1 / 60);
    }
    run(r.sim, 8);
    const top = r.W.ground[cellAt(x, z)] - r.W.ground[cellAt(x, z) + 30];
    expect(top).toBeGreaterThan(0.08);
    const a = flankAngle(r, x, z);
    expect(a).toBeGreaterThan(27);
    expect(a).toBeLessThan(38);
  });

  it("damp sand stands steeper than dry sand, and soaked sand sags flatter", () => {
    const angles: number[] = [];
    for (const m of [0.02, 0.5, 1]) {
      const r = rig();
      const cells: number[] = [];
      for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
        const k = cellAt(0, -3) + j * N + i;
        r.W.ground[k] += 0.3 * (1 - Math.hypot(i, j) / 5);
        cells.push(k);
      }
      for (let s = 0; s < 600; s++) {
        // Keep the heap at this moisture (soaked sand is kept soaked, as if the sea kept wetting it).
        for (const k of cells) { r.W.moist[k] = m; r.W.pack[k] = 0; r.W.activate(k); }
        r.sim.step(1 / 60);
      }
      angles.push(flankAngle(r, 0, -3));
    }
    expect(angles[1]).toBeGreaterThan(angles[0] + 10);
    expect(angles[2]).toBeLessThan(angles[0]);
  });

  it("slumping keeps the volume of sand", () => {
    const r = rig();
    // A tall, too-steep heap of dry sand: drop it straight in.
    for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
      const k = cellAt(0, -2) + j * N + i;
      r.W.ground[k] += 0.4;
      r.W.moist[k] = 0.02;
      r.W.pack[k] = 0;
      r.W.activate(k);
    }
    const before = sandVolume(r.W);
    run(r.sim, 10);
    expect(Math.abs(sandVolume(r.W) - before)).toBeLessThan(1e-6);
    expect(r.W.ground[cellAt(0, -2)] - r.W.base[cellAt(0, -2)]).toBeLessThan(0.3);
  });

  it("every brush keeps sand between the beach and the bucket", () => {
    for (const kind of BRUSHES) {
      const r = rig();
      const before = sandVolume(r.W);
      let bucket = 0;
      for (let f = 0; f < 40; f++) {
        const res = r.sim.brush(op(kind, -0.5 + f * 0.02, 0.5, { carried: 0.05, dirX: 1, dirZ: 0, levelY: -0.1 }));
        bucket += res.taken - res.placed;
      }
      const after = sandVolume(r.W);
      expect(Math.abs(after + bucket - before), kind).toBeLessThan(1e-6);
    }
  });

  it("brushes never raise sand above MAX_HEIGHT or dig below the bed, and leave the plot's edge alone", () => {
    const r = rig();
    for (let f = 0; f < 400; f++) r.sim.brush(op("pour", 0, -2, { radius: 0.2, dt: 0.2 }));
    for (let f = 0; f < 400; f++) r.sim.brush(op("scoop", 1, -2, { radius: 0.2, dt: 0.2 }));
    for (let f = 0; f < 50; f++) r.sim.brush(op("scoop", -5.1, -2, { radius: 0.3, dt: 0.2 }));
    let hi = -Infinity, belowBed = 0;
    for (let k = 0; k < N * N; k++) {
      hi = Math.max(hi, r.W.ground[k]);
      if (r.W.ground[k] < r.W.bed[k] - 1e-6) belowBed++;
    }
    expect(hi).toBeLessThanOrEqual(1.8 + 1e-6);
    expect(belowBed).toBe(0);
    const edge = cellAt(-5.1, -2) & ~(N - 1);
    expect(r.W.ground[edge]).toBeCloseTo(r.W.base[edge], 6);
  });

  it("a molded bucket tower of damp sand stands", () => {
    const r = rig();
    const res = r.sim.stamp({ mold: "bucket", x: 0, z: -2, rot: 0, scale: 1, carried: Infinity });
    expect(res.ok).toBe(true);
    const h0 = r.sim.measureAround(0, -2, 0.2).tallest;
    expect(h0).toBeGreaterThan(0.2);
    run(r.sim, 60);
    expect(r.sim.measureAround(0, -2, 0.2).tallest).toBeGreaterThan(h0 * 0.95);
  });

  it("a castle built the game's way keeps its molded shape through settle() and minutes of rest", () => {
    const r = rig();
    pickById("classic_keep")!.build(createBuilder(r.sim));
    const built = r.W.ground.slice(), packed = r.W.pack.slice();
    r.sim.settle(2);
    for (let n = 0; n < 3; n++) r.sim.settle(60);
    // Molded and patted sand (the loose spoil from the moat may dry and run, as it should).
    let moved = 0, cells = 0;
    for (let k = 0; k < N * N; k++) {
      if (built[k] - r.W.base[k] < 0.05 || packed[k] < 0.5) continue;
      cells++;
      moved = Math.max(moved, Math.abs(r.W.ground[k] - built[k]));
    }
    expect(cells).toBeGreaterThan(300);
    expect(moved).toBeLessThan(0.02); // a handful of cells settle by about a centimetre
  });

  it("molds are crisp: flat tops, steep sides and battlements two cells wide and deep", () => {
    const r = rig();
    expect(r.sim.stamp({ mold: "bucket", x: 0, z: -3, rot: 0, scale: 1, carried: Infinity }).ok).toBe(true);
    run(r.sim, 30);
    // Round the rim: merlons and gaps differ by about 8 cm, each spanning a couple of cells.
    const rim: number[] = [];
    for (let a = 0; a < 64; a++) rim.push(r.sim.groundAt(Math.cos((a / 64) * 2 * Math.PI) * 0.11, -3 + Math.sin((a / 64) * 2 * Math.PI) * 0.11));
    expect(Math.max(...rim) - Math.min(...rim)).toBeGreaterThan(0.06);
    // The side: from the foot to near the top within a couple of cells.
    const top = r.sim.groundAt(0, -3), foot = r.sim.groundAt(0.24, -3);
    expect(r.sim.groundAt(0.15, -3) - foot).toBeGreaterThan(0.5 * (top - foot));
  });

  it("sand dries towards a floor set by packing: loose sand dries out, molded sand stays damp", () => {
    const r = rig();
    const loose = cellAt(-2, -4), packed = cellAt(2, -4);
    r.W.moist[loose] = 0.5; r.W.pack[loose] = 0;
    r.W.moist[packed] = 0.7; r.W.pack[packed] = 1;
    for (let n = 0; n < 5; n++) r.sim.settle(60);
    expect(r.W.moist[loose]).toBeLessThan(0.1);
    expect(r.W.moist[packed]).toBeGreaterThan(0.5);
  });

  it("a hole dug below the water table fills with seeping groundwater", () => {
    const r = rig();
    const z = 3.2; // near the sea, where the water table is close under the sand
    for (let f = 0; f < 300; f++) r.sim.brush(op("scoop", ((f % 5) - 2) * 0.15, z + ((Math.floor(f / 5) % 5) - 2) * 0.15, { radius: 0.25, dt: 0.1 }));
    run(r.sim, 5);
    const c = cellAt(0, z);
    expect(r.W.ground[c]).toBeLessThan(r.W.table);
    run(r.sim, 30);
    expect(r.W.water[c]).toBeGreaterThan(0.01);
  });
});

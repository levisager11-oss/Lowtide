// Sand: volume is kept, dry sand makes ~33° cones, damp packed sand stands, wet sand sags.
import { describe, expect, it } from "vitest";
import { BRUSHES } from "../../src/core/catalog";
import { CELL, MAX_HEIGHT, CELLS, N } from "../../src/core/constants";
import { cellAt, op, rig, run, sandVolume } from "./helpers";
import { moistFloor } from "../../src/sim/sand";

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
    for (let k = 0; k < CELLS; k++) {
      hi = Math.max(hi, r.W.ground[k]);
      if (r.W.ground[k] < r.W.bed[k] - 1e-6) belowBed++;
    }
    expect(hi).toBeLessThanOrEqual(MAX_HEIGHT + 1e-6);
    expect(belowBed).toBe(0);
    const edge = cellAt(-5.1, -2) & ~(N - 1);
    expect(r.W.ground[edge]).toBeCloseTo(r.W.base[edge], 6);
  });

  it("a molded bucket tower of damp sand stands", () => {
    const r = rig();
    const res = r.sim.stamp({ mold: "bucket", x: 0, z: -2, rot: 0, scale: 1, carried: Infinity });
    expect(res.ok).toBe(true);
    const h0 = r.sim.measureAround(0, -2, 0.4).tallest;
    expect(h0).toBeGreaterThan(0.45);
    run(r.sim, 60);
    expect(r.sim.measureAround(0, -2, 0.4).tallest).toBeGreaterThan(h0 * 0.95);
  });

  it("a castle of molds keeps its molded shape through settle() and minutes of rest", () => {
    const r = rig();
    // A castle with explicit coordinates: a keep with a square tower and a spire stacked on it,
    // four corner towers, walls between them and a moat dug in front.
    const cz = -1.5;
    const put = (mold: string, x: number, z: number, rot = 0) =>
      expect(r.sim.stamp({ mold: mold as never, x, z, rot, scale: 1, carried: Infinity }).ok, `${mold} at ${x}, ${z}`).toBe(true);
    put("keep", 0, cz);
    put("square", 0, cz);
    put("spire", 0, cz);
    for (const [x, z] of [[-1.3, cz - 1.3], [1.3, cz - 1.3], [-1.3, cz + 1.3], [1.3, cz + 1.3]]) put("bucket", x, z);
    for (const s of [-1, 1]) {
      for (const t of [-0.5, 0.5]) {
        put("wallblock", t, cz + s * 1.3);
        put("wallblock", s * 1.3, cz + t, Math.PI / 2);
      }
    }
    for (let f = 0; f < 60; f++) r.sim.brush(op("trench", -1.6 + f * 0.055, cz + 2.0, { radius: 0.16, dt: 0.1 }));
    const top = r.sim.measureAround(0, cz, 0.3).tallest;
    expect(top).toBeGreaterThan(1.4); // keep + square + spire stand about 1.6 m
    expect(top).toBeLessThanOrEqual(MAX_HEIGHT);
    const built = r.W.ground.slice(), packed = r.W.pack.slice();
    r.sim.settle(2);
    for (let n = 0; n < 3; n++) r.sim.settle(60);
    // Molded sand (the loose spoil from the moat may dry and run, as it should).
    let moved = 0, cells = 0;
    for (let k = 0; k < CELLS; k++) {
      if (built[k] - r.W.base[k] < 0.05 || packed[k] < 0.5) continue;
      cells++;
      moved = Math.max(moved, Math.abs(r.W.ground[k] - built[k]));
    }
    expect(cells).toBeGreaterThan(2000);
    expect(moved).toBeLessThan(0.02); // a handful of cells settle by about a centimetre
    expect(r.sim.measureAround(0, cz, 0.3).tallest).toBeGreaterThan(top - 0.02);
  });

  it("molds are crisp: flat tops, steep sides and battlements two cells wide and deep", () => {
    const r = rig();
    expect(r.sim.stamp({ mold: "bucket", x: 0, z: -3, rot: 0, scale: 1, carried: Infinity }).ok).toBe(true);
    run(r.sim, 30);
    // Round the crown: merlons stand 14 cm over the gaps, each four or five cells wide.
    const rim: number[] = [];
    for (let a = 0; a < 96; a++) rim.push(r.sim.groundAt(Math.cos((a / 96) * 2 * Math.PI) * 0.2, -3 + Math.sin((a / 96) * 2 * Math.PI) * 0.2));
    expect(Math.max(...rim) - Math.min(...rim)).toBeGreaterThan(0.1);
    let ups = 0;
    const mid = (Math.max(...rim) + Math.min(...rim)) / 2;
    for (let a = 0; a < 96; a++) if (rim[a] > mid && rim[(a + 95) % 96] <= mid) ups++;
    expect(ups).toBe(4); // four big merlons
    // The side: near vertical, from the foot to the ledge within a cell or two.
    const ledge = r.sim.groundAt(0.28, -3), foot = r.sim.groundAt(0.37, -3);
    expect(ledge - foot).toBeGreaterThan(0.25);
    expect(r.sim.groundAt(0.31, -3) - foot).toBeGreaterThan(0.5 * (ledge - foot));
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

  it("freshly molded sand is wet and dries to the packed floor; patting brings damp sand's water up", () => {
    const r = rig();
    r.sim.stamp({ mold: "bucket", x: 0, z: -3, rot: 0, scale: 1, carried: Infinity });
    const c = cellAt(0, -3);
    expect(r.W.moist[c]).toBeGreaterThan(0.7);
    for (let n = 0; n < 3; n++) r.sim.settle(60);
    expect(r.W.moist[c]).toBeLessThan(0.6);
    expect(r.W.moist[c]).toBeGreaterThan(moistFloor(1) - 0.01);
    // Patting: damp sand gets wetter (never past 0.74), dry sand stays dry.
    const damp = cellAt(-2, -3.5), dry = cellAt(2, -3.5);
    r.W.moist[damp] = 0.5; r.W.moist[dry] = 0.1;
    for (let f = 0; f < 30; f++) { r.sim.brush(op("pat", -2, -3.5)); r.sim.brush(op("pat", 2, -3.5)); }
    expect(r.W.moist[damp]).toBeGreaterThan(0.6);
    expect(r.W.moist[damp]).toBeLessThanOrEqual(0.7401);
    expect(r.W.moist[dry]).toBeCloseTo(0.1, 5);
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

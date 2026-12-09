// The plot's sea part: the 64 rows (2.56 m) beyond the low-tide line, always under water.
// While nobody moves sand out there it is still water over an untouched bed and costs nothing;
// sand moved there brings the simulated water out to it, and the waves wear it as they wear the
// beach: not at once, and not never.
import { describe, expect, it } from "vitest";
import { CELLS, HALF, N, NZ, Z_MAX, cellX, cellZ } from "../../src/core/constants";
import { WM, WMZ } from "../../src/sim/world";
import { op, rig, run } from "./helpers";

type Rig = ReturnType<typeof rig>;

/** Largest change of the sea part's sand from the untouched bed, leaving out a circle round (x, z). */
function bedMoved(r: Rig, away?: { x: number; z: number; r: number }): number {
  let most = 0;
  for (let k = N * N; k < CELLS; k++) {
    const i = k % N, j = (k / N) | 0;
    if (away && Math.hypot(cellX(i) - away.x, cellZ(j) - away.z) < away.r) continue;
    most = Math.max(most, Math.abs(r.W.ground[k] - r.W.base[k]));
  }
  return most;
}

/** A packed ridge a metre long, about 30 cm high, built with the wall brush across the shore at z. */
function ridge(r: Rig, z: number): void {
  for (let pass = 0; pass < 25; pass++) for (let x = -0.5; x <= 0.5; x += 0.04) r.sim.brush(op("wall", x, z, { radius: 0.2, dt: 0.1 }));
  run(r.sim, 2);
}

/** Depth of a hole at (0, z) below the untouched bed (m). */
function holeDepth(r: Rig, z: number): number {
  return r.W.base[Math.floor(z / 0.04 + N / 2) * N + N / 2] - r.sim.groundAt(0, z);
}

describe("the sea part of the plot", { timeout: 600_000 }, () => {
  it("while nobody builds there, it is still water over the untouched bed, and the waves come in at the low-tide line", () => {
    const r = rig();
    r.sim.setSea({ swell: 0.22, period: 8 }); // the building phase's small waves
    for (let w = 0; w < 4; w++) { r.sim.sendWave(1); run(r.sim, 10); }
    run(r.sim, 60);
    expect(r.W.edgeRow).toBe(WM - 1);
    expect(r.sim.sea.edge).toBeCloseTo(HALF, 6);
    expect(r.sim.sea.toBeach).toBe(0);
    expect(bedMoved(r)).toBe(0);
    // The water out there stands at the sea level, whatever the waves on the beach do.
    for (const z of [5.6, 6.5, 7.5]) expect(r.sim.groundAt(1, z) + r.sim.waterAt(1, z)).toBeCloseTo(r.sim.sea.level, 3);
    // The tide brings it up with it.
    r.sim.setSea({ level: 0.2, rate: 0.1 });
    run(r.sim, 8);
    expect(r.sim.groundAt(1, 6.5) + r.sim.waterAt(1, 6.5)).toBeCloseTo(0.2, 3);
  });

  it("sand moved out there brings the simulated water out beyond it, between waves", () => {
    const r = rig();
    // Molds don't press under water (as anywhere); brushes do.
    expect(r.sim.stamp({ mold: "bucket", x: 0, z: 6.0, rot: 0, scale: 1, carried: Infinity }).reason).toBe("water");
    ridge(r, 6.0);
    expect(r.sim.groundAt(0, 6.0) - r.W.base[Math.floor(6.0 / 0.04 + N / 2) * N + N / 2]).toBeGreaterThan(0.2);
    run(r.sim, 1);
    expect(r.W.edgeRow).toBeGreaterThan(WM - 1);
    expect(r.sim.sea.edge).toBeGreaterThan(6.4);
    expect(r.sim.sea.edge).toBeLessThanOrEqual(Z_MAX);
    expect(r.sim.sea.toBeach).toBeGreaterThan(0.3);
    // Out to the plot's seaward edge, at most.
    r.sim.brush(op("pour", 0, Z_MAX - 0.5, { radius: 0.2, dt: 0.1 }));
    run(r.sim, 1);
    expect(r.W.edgeRow).toBe(WMZ - 1);
    expect(r.sim.sea.edge).toBeCloseTo(Z_MAX, 6);
  });

  it("the untouched bed under simulated water stays put through a long quiet low tide", () => {
    const r = rig();
    // A handful of sand at the plot's far corner: the water is simulated all the way out.
    const k = (NZ - 12) * N + 12;
    r.W.ground[k] += 0.03;
    r.sim.setSea({ swell: 0.22, period: 8 });
    run(r.sim, 300);
    expect(r.W.edgeRow).toBe(WMZ - 1);
    expect(bedMoved(r, { x: cellX(12), z: cellZ(NZ - 12), r: 0.4 })).toBeLessThan(0.002);
  });

  it("a ridge piled in the shallow water wears away over waves, not at once and not never", () => {
    const r = rig();
    const z = 5.3; // in about 15 cm of water at low tide, its top above it
    ridge(r, z);
    const m0 = r.sim.measureAround(0, z, 0.8);
    expect(m0.tallest).toBeGreaterThan(0.25);
    expect(r.sim.groundAt(0, z)).toBeGreaterThan(r.sim.sea.level);
    const built: number[] = [];
    for (let w = 0; w < 12; w++) { r.sim.sendWave(0.6); run(r.sim, 8); built.push(r.sim.measureAround(0, z, 0.8).built / m0.built); }
    // The first wave knocks its top in, and most of it is still there.
    expect(built[0]).toBeGreaterThan(0.6);
    // Wave after wave takes more.
    expect(built[11]).toBeLessThan(built[0] - 0.1);
    expect(built[11]).toBeLessThan(0.7);
    expect(built[11]).toBeGreaterThan(0.2);
  });

  it("the same ridge under still water only slumps", () => {
    const r = rig();
    ridge(r, 5.3);
    const m0 = r.sim.measureAround(0, 5.3, 0.8);
    run(r.sim, 120);
    expect(r.sim.measureAround(0, 5.3, 0.8).built).toBeGreaterThan(m0.built * 0.9);
  });

  it("a hole dug in the shallow water slumps to a soft bowl, and waves slowly fill it in", () => {
    const r = rig();
    const z = 5.4;
    for (let f = 0; f < 12; f++) r.sim.brush(op("scoop", 0, z, { radius: 0.25, dt: 0.1 }));
    expect(holeDepth(r, z)).toBeGreaterThan(0.2);
    r.sim.setSea({ swell: 0.22, period: 8 });
    run(r.sim, 60);
    const settled = holeDepth(r, z);
    expect(settled).toBeGreaterThan(0.05);
    expect(settled).toBeLessThan(0.2);
    for (let w = 0; w < 10; w++) { r.sim.sendWave(0.8); run(r.sim, 8); }
    const after = holeDepth(r, z);
    expect(after).toBeLessThan(settled - 0.01);
    expect(after).toBeGreaterThan(0.03);
  });

  it("things out there: a paper boat put on the still water stays afloat where it is, a flag stands in it", () => {
    const r = rig();
    const boat = r.sim.addThing({ kind: "paper_boat", x: 1, z: 6.2 });
    const flag = r.sim.addThing({ kind: "flag", x: -1, z: 5.8 });
    r.sim.setSea({ swell: 0.22, period: 8 });
    run(r.sim, 30);
    const b = r.sim.thing(boat)!;
    expect(b.state).toBe("floating");
    expect(Math.hypot(b.x - 1, b.z - 6.2)).toBeLessThan(0.3);
    expect(b.y).toBeCloseTo(r.sim.sea.level, 2);
    expect(r.sim.thing(flag)?.state).toBe("ok");
  });
});

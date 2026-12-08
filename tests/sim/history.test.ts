// Undo and redo put back exactly what a stroke changed, including the sand it set sliding.
import { describe, expect, it } from "vitest";
import { N } from "../../src/core/constants";
import { op, rig, run } from "./helpers";

/** Largest difference on the dry land half of the plot (by the sea, water keeps changing the sand by itself). */
function maxDiff(a: Float32Array, b: Float32Array): number {
  let d = 0;
  for (let k = 0; k < (N * N) / 2; k++) d = Math.max(d, Math.abs(a[k] - b[k]));
  return d;
}

describe("history", { timeout: 120_000 }, () => {
  it("undo restores the sand exactly, redo brings the stroke back exactly", () => {
    const r = rig();
    run(r.sim, 1);
    const g0 = r.W.ground.slice(), p0 = r.W.pack.slice();
    r.sim.beginStroke();
    for (let f = 0; f < 30; f++) r.sim.brush(op("scoop", -1 + f * 0.03, -2, { radius: 0.15, dt: 0.1 }));
    for (let f = 0; f < 30; f++) r.sim.brush(op("pour", 1, -2.5, { radius: 0.06, dt: 0.1, carriedMoist: 0.05 }));
    r.sim.endStroke();
    run(r.sim, 6); // the dry heap slides into a cone meanwhile
    const g1 = r.W.ground.slice(), p1 = r.W.pack.slice();
    expect(maxDiff(g0, g1)).toBeGreaterThan(0.05);
    expect(r.sim.canUndo).toBe(true);
    expect(r.sim.undo()).toBe(true);
    expect(maxDiff(r.W.ground, g0)).toBe(0);
    expect(maxDiff(r.W.pack, p0)).toBe(0);
    expect(r.sim.canRedo).toBe(true);
    expect(r.sim.redo()).toBe(true);
    expect(maxDiff(r.W.ground, g1)).toBe(0);
    expect(maxDiff(r.W.pack, p1)).toBe(0);
  });

  it("undo takes back stamps and things, step by step", () => {
    const r = rig();
    const g0 = r.W.ground.slice();
    r.sim.beginStroke();
    expect(r.sim.stamp({ mold: "keep", x: 0, z: -2, rot: 0.3, scale: 1, carried: Infinity }).ok).toBe(true);
    r.sim.endStroke();
    run(r.sim, 1);
    const g1 = r.W.ground.slice();
    r.sim.beginStroke();
    const id = r.sim.addThing({ kind: "flag", x: 0, z: -2 });
    r.sim.endStroke();
    expect(r.sim.things.length).toBe(1);
    r.sim.undo();
    expect(r.sim.things.length).toBe(0);
    expect(maxDiff(r.W.ground, g1)).toBe(0);
    r.sim.undo();
    expect(maxDiff(r.W.ground, g0)).toBe(0);
    expect(r.sim.canUndo).toBe(false);
    r.sim.redo();
    r.sim.redo();
    expect(maxDiff(r.W.ground, g1)).toBe(0);
    expect(r.sim.thing(id)?.kind).toBe("flag");
  });

  it("keeps about 20 steps, and a new stroke clears the redo steps", () => {
    const r = rig();
    for (let n = 0; n < 25; n++) {
      r.sim.beginStroke();
      r.sim.brush(op("scoop", -3 + n * 0.25, -3, { radius: 0.1, dt: 0.1 }));
      r.sim.endStroke();
      run(r.sim, 0.2);
    }
    let undos = 0;
    while (r.sim.undo()) undos++;
    expect(undos).toBeGreaterThanOrEqual(18);
    expect(undos).toBeLessThanOrEqual(20);
    r.sim.redo();
    r.sim.beginStroke();
    r.sim.brush(op("pour", 0, -3, { radius: 0.1, dt: 0.1 }));
    r.sim.endStroke();
    expect(r.sim.canRedo).toBe(false);
    r.sim.clearHistory();
    expect(r.sim.canUndo).toBe(false);
  });
});

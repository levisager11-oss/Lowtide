// The plot's textures follow the simulation piece by piece (render/plotdata.ts): only what changed
// is worked out again, and only round the cells whose shape changed are the drawn heights. Frame
// after frame that must give what working out everything again gives.
import { describe, expect, test } from "vitest";
import { createSim } from "../../src/sim";
import { createBus } from "../../src/core/bus";
import { createShared } from "../../src/render/uniforms";
import { createPlotData } from "../../src/render/plotdata";
import type { BrushOp } from "../../src/core/contracts";

describe("plot textures", () => {
  test("following the changes gives the same heights and normals as starting afresh", () => {
    const sim = createSim(createBus());
    sim.reset("dunes");
    const gl = { copyTextureToTexture() { /* the water's partial uploads need a GPU */ } } as never;
    const plot = createPlotData(sim, createShared());
    plot.sync(gl, true, 1);
    sim.setSea({ level: -0.42, rate: 0.03, swell: 0.22, period: 8 });
    const brush = (kind: BrushOp["kind"], x: number, z: number): void => {
      sim.brush({ kind, x, z, radius: 0.2, strength: 1, dt: 1 / 30, dirX: 1, dirZ: 0, carried: Infinity, carriedMoist: 0.5 } as BrushOp);
    };
    let checked = 0, moved = 0;
    let last = Float32Array.from(plot.heightTex.image.data as Float32Array);
    for (let f = 0; f < 150; f++) {
      if (f === 0) sim.stamp({ mold: "bucket", x: 0, z: -1.5, rot: 0, scale: 1.3, carried: Infinity });
      if (f === 12) sim.stamp({ mold: "keep", x: 1.5, z: 0.6, rot: 0.4, scale: 1.2, carried: Infinity });
      if (f % 25 === 5) sim.sendWave(0.9);
      if (f > 30 && f < 60) brush("scoop", -1 + f * 0.02, 1.5);
      if (f > 60 && f < 80) brush("water", 0.4, -1.2);
      if (f > 80 && f < 100) brush("pat", 0.1, -1.4);
      sim.step(1 / 30);
      plot.sync(gl, false, 1);
      const h = plot.heightTex.image.data as Float32Array;
      if (h.some((v, k) => v !== last[k])) moved++;
      last = Float32Array.from(h);
      if (f % 10 !== 9) continue;
      // A second set of textures that works out everything from the sim as it is now.
      const fresh = createPlotData({ ...sim, fields: sim.fields, takeDirty: () => null, waterActive: sim.waterActive } as never, createShared());
      fresh.sync(gl, true, 1);
      expect(h).toEqual(fresh.heightTex.image.data);
      const a = plot.surfaceTex.image.data as Uint8Array, b = fresh.surfaceTex.image.data as Uint8Array;
      for (let k = 0; k < a.length; k += 4) { if (a[k] !== b[k] || a[k + 1] !== b[k + 1]) expect([k, a[k], a[k + 1]]).toEqual([k, b[k], b[k + 1]]); }
      expect(plot.maxHeight).toBe(fresh.maxHeight);
      expect(plot.tiles).toEqual(fresh.tiles);
      checked++;
    }
    expect(checked).toBe(15);
    // The ground did move (molds, digging, the sea) on most frames.
    expect(moved).toBeGreaterThan(60);
  });
});

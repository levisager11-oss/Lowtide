// The drawn heights (render/display.ts): the foot ring that pressing leaves round a tall face is
// put back to the height behind it, and nothing else moves.
import { describe, expect, test } from "vitest";
import { createSim } from "../../src/sim";
import { createBus } from "../../src/core/bus";
import { CELLS, N, NZ } from "../../src/core/constants";
import { DRAWN_REACH, drawnHeights } from "../../src/render/display";

function press(mold: "bucket" | "keep" | "wallblock" | "stairs", scale: number) {
  const sim = createSim(createBus());
  sim.reset("dunes");
  const base = Float32Array.from(sim.fields.ground);
  const r = sim.stamp({ mold, x: 0.02, z: -2.6, rot: 0, scale, carried: Infinity });
  expect(r.ok).toBe(true);
  const g = sim.fields.ground as Float32Array;
  const drawn = Float32Array.from(g);
  drawnHeights(g, sim.fields.pack as Float32Array, drawn, 0, 0, N - 1, NZ - 1);
  return { sim, base, g, drawn };
}

describe("drawn heights", () => {
  test("a big bucket tower is drawn without its foot ring", () => {
    const { base, g, drawn } = press("bucket", 1.4);
    let ring = 0, left = 0;
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      const k = j * N + i, up = g[k] - base[k];
      if (up < 0.45 || up > 0.55) continue;   // the ring stands 0.5 m high, the body 0.7 m
      ring++;
      if (drawn[k] - base[k] < 0.68) left++;
    }
    expect(ring).toBeGreaterThan(40);
    expect(left).toBe(0);
  });

  test("nothing is drawn lower than it lies, and only pressed sand is moved", () => {
    for (const [mold, scale] of [["bucket", 1], ["keep", 1.4], ["wallblock", 1.6], ["stairs", 1.4]] as const) {
      const { base, g, drawn } = press(mold, scale);
      let top = 0;
      for (let k = 0; k < CELLS; k++) if (g[k] > top) top = g[k];
      for (let k = 0; k < CELLS; k++) {
        expect(drawn[k]).toBeGreaterThanOrEqual(g[k]);
        expect(drawn[k]).toBeLessThanOrEqual(top + 1e-6);
        if (g[k] <= base[k] + 1e-4) expect(drawn[k]).toBe(g[k]);
      }
    }
  }, 20_000);   // (a million checks: about 3 s alone, more on a busy machine)

  test("a part of the plot gives the same heights as the whole", () => {
    const { sim, g, drawn } = press("keep", 1.4);
    const part = Float32Array.from(g);
    const c = N / 2, j = Math.round(-2.6 / 0.04) + c;
    drawnHeights(g, sim.fields.pack as Float32Array, part, c - 30 - DRAWN_REACH, j - 30 - DRAWN_REACH, c + 30 + DRAWN_REACH, j + 30 + DRAWN_REACH);
    for (let k = 0; k < CELLS; k++) expect(part[k]).toBe(drawn[k]);
  });
});

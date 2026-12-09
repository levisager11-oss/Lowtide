// Long, rough runs on every beach: never a NaN, never sand lost or made, every mold presses.
import { describe, expect, it } from "vitest";
import { BEACHES, BRUSHES, MOLDS } from "../../src/core/catalog";
import { CELL, MAX_HEIGHT, CELLS, N, NZ, Z_MAX } from "../../src/core/constants";
import { getMoldShape } from "../../src/sim";
import { H_CAP, SIM_DT, U_MAX, WATER_CELL } from "../../src/sim/params";
import { WMZ } from "../../src/sim/world";
import { pieceVolume } from "../../src/sim/things";
import { badNumber, op, rig, run, sandVolume } from "./helpers";

describe("stability", { timeout: 600_000 }, () => {
  it("a long stormy tide on every beach makes no NaNs and keeps the sand", () => {
    for (const beach of BEACHES) {
      const r = rig(beach);
      let s = 7;
      const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      let bucket = 0;
      for (let n = 0; n < 200; n++) {
        const kind = BRUSHES[n % BRUSHES.length];
        const res = r.sim.brush(op(kind, (rnd() - 0.5) * 8, (rnd() - 0.5) * 8, { radius: 0.02 + rnd() * 0.3, strength: rnd(), dt: rnd() * 0.2, dirX: rnd() - 0.5, dirZ: rnd() - 0.5, carried: 0.2, carriedMoist: rnd() }));
        bucket += res.taken - res.placed;
      }
      for (let n = 0; n < 10; n++) r.sim.stamp({ mold: MOLDS[n], x: (rnd() - 0.5) * 6, z: (rnd() - 0.5) * 6 - 1, rot: rnd() * 6, scale: 0.6 + rnd(), carried: Infinity });
      r.sim.addThing({ kind: "bottle", x: 0, z: 2 });
      r.sim.addThing({ kind: "driftwood", x: 1, z: 2.5 });
      r.sim.addThing({ kind: "arch", x: -1, z: 1.5 });
      const v0 = sandVolume(r.W) + bucket;
      const out0 = r.W.sandOut;
      let stamped = 0;
      for (let n = 0; n < 10; n++) {
        const res = r.sim.stamp({ mold: MOLDS[n], x: (rnd() - 0.5) * 6, z: (rnd() - 0.5) * 6 - 1, rot: rnd() * 6, scale: 0.6 + rnd(), carried: Infinity });
        if (res.ok) stamped += res.used;
      }
      r.sim.setSea({ level: 0.6, rate: 0.03, swell: 1, period: 5 });
      for (let w = 0; w < 12; w++) { r.sim.sendWave(1.45); run(r.sim, 4); }
      r.sim.setSea({ level: -0.42, rate: 0.1, swell: 0.2 });
      run(r.sim, 15);
      expect(badNumber(r.sim, r.W), beach).toBeNull();
      // All sand is accounted for: on the beach, or carried out to sea (a crumbled arch adds its
      // sand, 128 L at toy scale). The rest is float rounding of the storm's many tiny lifts and drops: well under 1 mm
      // over the plot, while the storm moves cubic metres.
      const v1 = sandVolume(r.W) + (r.W.sandOut - out0) * CELL * CELL;
      const crumbled = (r.events["sim:thing"] ?? []).filter((e) => e.what === "crumbled").reduce((v, e) => v + pieceVolume(e.kind, 1), 0);
      expect(Math.abs(v1 - v0 - stamped - crumbled), beach).toBeLessThan(0.08);
      let hi = -Infinity;
      for (let k = 0; k < CELLS; k++) { hi = Math.max(hi, r.W.ground[k]); expect(r.W.water[k] >= 0).toBe(true); }
      expect(hi).toBeLessThanOrEqual(MAX_HEIGHT + 1e-6);
    }
  });

  it("the deep water at the seaward edge stays stable at the highest sea level, under the biggest waves", () => {
    // The explicit solver is stable while a ripple moves less than a water cell per step in each
    // direction: (speed + sqrt(g × depth)) × dt / cell under about 0.7. Depth there is capped at
    // H_CAP and speed at U_MAX (and lower in deep water), which keeps it at about 0.5.
    expect(Math.sqrt(9.81 * H_CAP) * SIM_DT / WATER_CELL).toBeLessThanOrEqual(0.5 + 1e-9);
    expect(U_MAX * SIM_DT / WATER_CELL).toBeLessThan(1);
    const r = rig();
    // Sand moved at the plot's seaward edge: the water is simulated all the way out.
    r.sim.brush(op("pour", 0, Z_MAX - 0.4, { radius: 0.2, dt: 0.1 }));
    // The highest level the sea accepts (above the game's 1.05 m high water): two metres over the edge's bed.
    r.sim.setSea({ level: 1.2, rate: 0.2, swell: 1, period: 3 });
    run(r.sim, 12);
    expect(r.W.edgeRow).toBe(WMZ - 1);
    expect(r.sim.sea.level).toBe(1.2);
    expect(r.sim.waterAt(0, Z_MAX - 0.05)).toBeGreaterThan(1.9);
    let fastest = 0, highest = 0;
    for (let w = 0; w < 10; w++) {
      r.sim.sendWave(1.5);
      for (let s = 0; s < 60 * 3; s++) {
        r.sim.step(1 / 60);
        fastest = Math.max(fastest, r.W.maxSpeed);
        for (let i = 0; i < N; i += 8) highest = Math.max(highest, r.W.ground[(NZ - 1) * N + i] + r.W.water[(NZ - 1) * N + i], r.W.ground[(NZ >> 1) * N + i] + r.W.water[(NZ >> 1) * N + i]);
      }
      expect(badNumber(r.sim, r.W)).toBeNull();
    }
    expect(fastest).toBeLessThanOrEqual(U_MAX + 1e-6);
    // Waves stay waves: nothing piles up far over the sea.
    expect(highest).toBeLessThan(1.2 + 0.6);
    // Calm again, the water settles back flat at the sea level, everywhere.
    r.sim.setSea({ swell: 0 });
    run(r.sim, 40);
    let worst = 0;
    for (let k = 0; k < CELLS; k++) if (r.W.water[k] > 0.01) worst = Math.max(worst, Math.abs(r.W.ground[k] + r.W.water[k] - 1.2));
    expect(worst).toBeLessThan(0.02);
    expect(r.W.maxSpeed).toBeLessThan(0.05);
  });

  it("odd inputs are refused or clamped, never break the sim", () => {
    const r = rig();
    r.sim.brush(op("pour", NaN, 0));
    r.sim.brush(op("scoop", 0, 0, { radius: -1 }));
    r.sim.brush(op("pour", 0, 0, { dt: Infinity, carried: NaN }));
    r.sim.brush(op("wall", 100, -100));
    r.sim.stamp({ mold: "bucket", x: NaN, z: 0, rot: 0, scale: 1, carried: Infinity });
    r.sim.stamp({ mold: "nope" as never, x: 0, z: 0, rot: 0, scale: 1, carried: Infinity });
    r.sim.setSea({ level: NaN, rate: -1, swell: 9 });
    r.sim.sendWave(NaN);
    r.sim.sendWave(99);
    r.sim.addThing({ kind: "nope" as never, x: 0, z: 0 });
    r.sim.step(NaN); r.sim.step(-1); r.sim.step(100);
    run(r.sim, 10);
    expect(badNumber(r.sim, r.W)).toBeNull();
  });

  it("every mold has a preview shape and presses on top of the ground", () => {
    for (const mold of MOLDS) {
      const shape = getMoldShape(mold);
      expect(shape.heights.length).toBe(shape.res * shape.res);
      expect(Math.abs(shape.volume), mold).toBeGreaterThan(0);
      const r = rig();
      r.sim.stamp({ mold: "dome", x: 0, z: -2, rot: 0, scale: 1.4, carried: Infinity });
      const top = r.sim.groundAt(0, -2);
      const res = r.sim.stamp({ mold, x: 0, z: -2, rot: 0.5, scale: 1, carried: Infinity });
      expect(res.ok, mold).toBe(true);
      if (mold === "door" || mold === "window") expect(r.sim.groundAt(0, -2)).toBeLessThan(top);
      else expect(r.sim.measureAround(0, -2, 0.3).tallest).toBeGreaterThan(top - r.W.base[(N >> 1) * N] + 0.05);
    }
  });

  it("a stamp says why it can't press: too little sand, the plot's edge, water", () => {
    const r = rig();
    expect(r.sim.stamp({ mold: "keep", x: 0, z: -2, rot: 0, scale: 1, carried: 0.001 }).reason).toBe("sand");
    expect(r.sim.stamp({ mold: "keep", x: 5.05, z: -2, rot: 0, scale: 1, carried: Infinity }).reason).toBe("edge");
    r.sim.setSea({ level: 0.1, rate: 1 });
    run(r.sim, 10);
    expect(r.sim.stamp({ mold: "keep", x: 0, z: 4, rot: 0, scale: 1, carried: Infinity }).reason).toBe("water");
  });
});

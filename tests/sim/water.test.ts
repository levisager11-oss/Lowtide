// Water: still water stays still, the sea floods and drains the plot, waves run up and back, moats fill.
import { describe, expect, it } from "vitest";
import { CELLS, N } from "../../src/core/constants";
import { badNumber, cellAt, op, rig, run } from "./helpers";

/** The z (on x = 0) where the untouched beach is at this height. */
function zAtHeight(r: ReturnType<typeof rig>, y: number): number {
  for (let z = -5; z < 5; z += 0.01) if (r.sim.groundAt(0, z) < y) return z;
  return 5;
}

function waterVolume(r: ReturnType<typeof rig>): number {
  let v = 0;
  for (let k = 0; k < CELLS; k++) v += r.W.water[k];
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
    for (let k = 0; k < CELLS; k++) moved = Math.max(moved, Math.abs(r.W.ground[k] - ground[k]));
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

  it("a narrow trench (three sand cells wide) carries the sea inland and drains when the tide goes out", () => {
    const r = rig();
    // A 12 cm wide channel with a level floor 12 cm under the coming sea level, cut up the beach.
    const i = N >> 1;
    const j0 = cellAt(0, zAtHeight(r, -0.1)) >> 8, j1 = cellAt(0, zAtHeight(r, -0.3)) >> 8;
    for (let j = j0; j <= j1; j++) {
      for (let d = -4; d <= 4; d++) {
        const k = j * N + i + d;
        if (Math.abs(d) <= 1) r.W.ground[k] = Math.min(r.W.ground[k], -0.37);
        // Its banks are damp and pressed, as a trench brush leaves them (dry sand would run in).
        r.W.pack[k] = 0.9; r.W.moist[k] = 0.6; r.W.activate(k);
      }
    }
    r.W.markDirty(i - 4, j0, i + 4, j1);
    r.sim.setSea({ level: -0.25, rate: 0.05 });
    run(r.sim, 20);
    // The channel carries water inland past where the sea stops on the open beach beside it (the
    // sea scours and slumps its floor into a ramp as it comes in, as a real one does).
    const inChannel = () => {
      let reach = 0, vol = 0;
      for (let j = j0; j <= j1; j++) {
        const k = j * N + i;
        vol += r.W.water[k];
        if (r.W.water[k] > 0.01 && r.W.water[k - 5] === 0 && r.W.water[k + 5] === 0) reach++;
      }
      return { reach, vol };
    };
    const full = inChannel();
    expect(full.reach).toBeGreaterThanOrEqual(5); // at least 20 cm inland of the beach's waterline
    r.sim.setSea({ level: -0.42, rate: 0.05 });
    run(r.sim, 30);
    expect(inChannel().vol).toBeLessThan(full.vol * 0.5);
    expect(badNumber(r.sim, r.W)).toBeNull();
  });

  it("a wall one sand cell thick holds water back", () => {
    const r = rig();
    // A dry basin 0.8 m by 0.4 m, 20 cm deep, split by a one-cell wall; water poured into one half.
    const c = cellAt(0, -2), i0 = (c & (N - 1)) - 10, j0 = (c >> 8) - 5;
    for (let j = j0; j < j0 + 10; j++) for (let i = i0; i < i0 + 20; i++) {
      const k = j * N + i;
      r.W.ground[k] = i === i0 + 10 ? r.W.base[k] + 0.02 : r.W.base[k] - 0.2;
      r.W.pack[k] = 1; r.W.moist[k] = 0.6;
    }
    // The wall runs on past the basin's ends, where its sides slump in.
    for (let j = j0 - 4; j < j0 + 14; j++) { const k = j * N + i0 + 10; r.W.ground[k] = r.W.base[k] + 0.02; r.W.pack[k] = 1; r.W.moist[k] = 0.6; }
    r.W.markDirty(i0, j0 - 4, i0 + 19, j0 + 13);
    let poured = 0;
    for (let j = j0; j < j0 + 10; j++) for (let i = i0; i < i0 + 10; i++) { r.W.addWater(j * N + i, 0.12); poured += 0.12; }
    // (Soaked through, sand this thin sags within seconds: look while it still stands.)
    run(r.sim, 1.5);
    let left = 0, right = 0;
    for (let j = j0; j < j0 + 10; j++) for (let i = i0; i < i0 + 10; i++) { left += r.W.water[j * N + i]; right += r.W.water[j * N + i + 11]; }
    expect(right).toBeLessThan(0.01 * poured);
    expect(left).toBeGreaterThan(0.75 * poured);
    expect(badNumber(r.sim, r.W)).toBeNull();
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

  it("a fast flood reaching the closed landward edge does not pile up along it", () => {
    const r = rig();
    r.sim.setSea({ level: 0.62, rate: 0.045 });
    // Surface at the back edge against half a metre in front of it, across the plot.
    const surf = (x: number, z: number) => { const d = r.sim.waterAt(x, z); return d > 0.002 ? r.sim.groundAt(x, z) + d : NaN; };
    let worst = 0, reached = false;
    for (let s = 0; s < 60 * 40; s++) {
      r.sim.step(1 / 60);
      for (const x of [-3, -1, 0, 1, 3]) {
        const back = surf(x, -5.08), front = surf(x, -4.58);
        if (back > 0) reached = true;
        if (back - front > worst) worst = back - front;
      }
    }
    expect(reached).toBe(true);
    expect(worst).toBeLessThan(0.05);
    expect(badNumber(r.sim, r.W)).toBeNull();
  });

  it("foam is drawn on the water and the sand beside it, never on top of a tower", () => {
    const r = rig();
    const z = zAtHeight(r, -0.3);
    r.sim.stamp({ mold: "bucket", x: 0, z, rot: 0, scale: 1, carried: Infinity });
    const top = cellAt(0, z);
    r.sim.setSea({ level: -0.32, rate: 0.05 });
    run(r.sim, 3);
    let topFoam = 0, footFoam = 0;
    for (let n = 0; n < 3; n++) {
      r.sim.sendWave(1);
      for (let s = 0; s < 360; s++) {
        r.sim.step(1 / 60);
        topFoam = Math.max(topFoam, r.W.foam[top]);
        footFoam = Math.max(footFoam, r.W.foam[cellAt(0, z + 0.4)]);
      }
    }
    expect(footFoam).toBeGreaterThan(0.05);
    expect(topFoam).toBe(0);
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

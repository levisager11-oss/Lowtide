// Things behave by class: stakes fall, light things roll, floats float, heavy things stay,
// logs float off in deep water, pieces crumble, buried treasure waits to be found.
import { describe, expect, it } from "vitest";
import { op, rig, run } from "./helpers";

function zAtHeight(r: ReturnType<typeof rig>, y: number): number {
  for (let z = -5; z < 5; z += 0.01) if (r.sim.groundAt(0, z) < y) return z;
  return 5;
}

const whats = (r: ReturnType<typeof rig>, id: number) => (r.events["sim:thing"] ?? []).filter((e) => e.id === id).map((e) => e.what);

describe("things", { timeout: 120_000 }, () => {
  it("a buried treasure stays hidden until it is dug up", () => {
    const r = rig();
    const id = r.sim.addThing({ kind: "chest", x: 1, z: -2, buried: 0.12 });
    run(r.sim, 2);
    expect(r.sim.thing(id)?.state).toBe("buried");
    for (let f = 0; f < 80 && r.sim.thing(id)?.state === "buried"; f++) r.sim.brush(op("scoop", 1, -2, { radius: 0.15, dt: 0.1 }));
    r.sim.step(1 / 60);
    expect(r.sim.thing(id)?.state).toBe("ok");
    expect(whats(r, id)).toContain("unearthed");
  });

  it("a flag falls when the sand under it is dug away", () => {
    const r = rig();
    const id = r.sim.addThing({ kind: "flag", x: -1, z: -2 });
    run(r.sim, 1);
    expect(r.sim.thing(id)?.state).toBe("ok");
    // A hole about 45 cm deep under it (deeper holes fill back in over a fallen flag and bury it).
    for (let f = 0; f < 10; f++) r.sim.brush(op("scoop", -1, -2, { radius: 0.15, dt: 0.1 }));
    run(r.sim, 1);
    expect(r.sim.thing(id)?.state).toBe("fallen");
    expect(whats(r, id)).toEqual(["fell"]);
  });

  it("a plant staked in shallow calm water stays (kelp in a moat); deep fast water takes it", () => {
    const r = rig();
    const z = zAtHeight(r, -0.33);
    const kelp = r.sim.addThing({ kind: "kelp", x: 0, z });
    r.sim.setSea({ level: -0.25, rate: 0.02 });
    run(r.sim, 30);
    expect(r.sim.waterAt(0, z)).toBeGreaterThan(0.03);
    expect(r.sim.thing(kelp)?.state).toBe("ok");
    // A hard surge over it pulls it out.
    r.sim.setSea({ level: 0.1, rate: 1 });
    for (let n = 0; n < 4; n++) { r.sim.sendWave(1.4); run(r.sim, 5); }
    expect(whats(r, kelp)).toContain("fell");
  });

  it("floats float off on rising water and strand when it goes; heavy things never move", () => {
    const r = rig();
    const z = zAtHeight(r, -0.25);
    const boat = r.sim.addThing({ kind: "paper_boat", x: 0.5, z });
    const rock = r.sim.addThing({ kind: "rock", x: -0.5, z });
    r.sim.setSea({ level: -0.05, rate: 0.05 });
    run(r.sim, 20);
    // It floated off; by now the flood may have carried it to the water's edge and set it down.
    expect(whats(r, boat)[0]).toBe("floated");
    expect(["ok", "floating"]).toContain(r.sim.thing(boat)?.state);
    expect(Math.abs(r.sim.thing(boat)!.z - z)).toBeGreaterThan(0.2);
    const rk = r.sim.thing(rock)!;
    expect(rk.state).toBe("ok");
    expect(rk.x).toBe(-0.5);
    r.sim.setSea({ level: -0.42, rate: 0.05 });
    run(r.sim, 30);
    const b = r.sim.thing(boat);
    if (b) expect(["ok", "floating"]).toContain(b.state);
    expect(whats(r, boat)[0]).toBe("floated");
  });

  it("driftwood lies still in shallow water and floats away when it gets deep", () => {
    const r = rig();
    const z = zAtHeight(r, -0.3);
    const log = r.sim.addThing({ kind: "driftwood", x: 0, z });
    r.sim.setSea({ level: -0.27, rate: 0.05 });
    run(r.sim, 15);
    expect(r.sim.thing(log)?.state).toBe("ok");
    r.sim.setSea({ level: 0, rate: 0.05 });
    run(r.sim, 20);
    expect(whats(r, log)).toContain("floated");
  });

  it("light things are rolled along by a wave", () => {
    const r = rig();
    run(r.sim, 1);
    const z = zAtHeight(r, r.sim.sea.level + 0.01);
    const id = r.sim.addThing({ kind: "shell_small", x: 0, z });
    for (let n = 0; n < 3; n++) { r.sim.sendWave(1.2); run(r.sim, 8); }
    const t = r.sim.thing(id);
    const moved = !t || Math.hypot(t.x, t.z - z) > 0.05;
    expect(moved).toBe(true);
    expect(whats(r, id)).toContain("floated");
  });

  it("an arch crumbles when a foot loses its ground, and its sand goes back to the beach", () => {
    const r = rig();
    const id = r.sim.addThing({ kind: "arch", x: 2, z: -2, rot: 0 });
    run(r.sim, 1);
    expect(r.sim.thing(id)?.state).toBe("ok");
    const before = r.sim.measure().built;
    // Dig away the ground under one foot (feet are along x, about 0.66 m out at toy scale).
    for (let f = 0; f < 60; f++) r.sim.brush(op("scoop", 2 - 0.66, -2, { radius: 0.2, dt: 0.1 }));
    run(r.sim, 3);
    expect(r.sim.thing(id)).toBeUndefined();
    expect(whats(r, id)).toEqual(["fell", "crumbled"]);
    expect(r.sim.measure().built).toBeGreaterThan(before - 0.001);
  });

  it("things carried out of the plot are lost", () => {
    const r = rig();
    r.sim.setSea({ level: 0.3, rate: 0.2 });
    run(r.sim, 20);
    // A bottle bobbing by the sea edge as the tide goes out: the ebb takes it.
    const id = r.sim.addThing({ kind: "bottle", x: 0, z: 4.9 });
    r.sim.setSea({ level: -0.42, rate: 0.1 });
    for (let s = 0; s < 60 * 30 && r.sim.thing(id); s++) r.sim.step(1 / 60);
    expect(r.sim.thing(id)).toBeUndefined();
    expect(whats(r, id)).toEqual(["floated", "lost"]);
  });
});

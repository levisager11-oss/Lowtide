// The guided first castle, played through with the real simulation: every step completes from
// what a new player does, the first tide fills the moat and leaves the castle standing.
import { describe, expect, it } from "vitest";
import { createBus } from "../../src/core/bus";
import { createGame } from "../../src/game";
import { createSim } from "../../src/sim";
import { FIRST, FIRST_DONE, FIRST_STEPS } from "../../src/game/first";
import { TOKI_EVENTS } from "../../src/game/progress";
import { createFakeRenderer, installStorage, installToki } from "./fakes";

describe("the first castle", () => {
  it("leads a new player from the title through seven steps to a first tide that holds", () => {
    installStorage();
    const toki = installToki();
    const bus = createBus();
    const sim = createSim(bus);
    const game = createGame({ sim, bus, renderer: createFakeRenderer() });
    const run = (s: number) => { for (let i = 0; i < Math.round(s * 30); i++) game.update(1 / 30); };
    const drag = (x: number, z: number, seconds: number, dx = 0, dz = 0) => {
      bus.emit("input:down", { x, y: 0, z, thing: null });
      const n = Math.round(seconds * 30);
      for (let i = 0; i < n; i++) {
        if (dx || dz) bus.emit("input:move", { x: x + dx * Math.sin((i / n) * Math.PI * 2), y: 0, z: z + dz * Math.cos((i / n) * Math.PI * 2), dirX: 1, dirZ: 0, speed: 0.3 });
        game.update(1 / 30);
      }
      bus.emit("input:up", {});
      run(0.1);
    };
    expect(game.state.profile.seen).not.toContain(FIRST_DONE);
    game.act.startFirst();
    const g = () => game.state.guide!;
    expect(g().step).toBe(0);
    expect(game.state.tool).toBe("scoop");
    const clock = game.state.tide!.clock;

    drag(FIRST.scoop.x, FIRST.scoop.z, 2.5);
    expect(g().steps[0].done).toBe(true);
    expect(game.state.tool).toBe("pour");
    drag(FIRST.castle.x, FIRST.castle.z, 3);
    expect(g().steps[1].done).toBe(true);
    drag(FIRST.castle.x, FIRST.castle.z, 1.5);
    expect(g().steps[2].done).toBe(true);
    expect(game.state.tool).toBe("mold");
    bus.emit("input:tap", { x: FIRST.castle.x, y: 0.3, z: FIRST.castle.z, thing: null });
    run(0.2);
    expect(g().steps[3].done).toBe(true);
    // The moat: scoop round the tower in a ring.
    const t = g().target!;
    const mid = ((t.r0 ?? 0) + t.r) / 2;
    for (let lap = 0; lap < 6 && !g().steps[4].done; lap++) {
      const n = 24;
      bus.emit("input:down", { x: t.x + mid, y: 0, z: t.z, thing: null });
      for (let i = 0; i <= n * 3; i++) {
        const a = (i / (n * 3)) * Math.PI * 2;
        bus.emit("input:move", { x: t.x + Math.cos(a) * mid, y: 0, z: t.z + Math.sin(a) * mid, dirX: -Math.sin(a), dirZ: Math.cos(a), speed: 0.4 });
        game.update(1 / 30);
      }
      bus.emit("input:up", {});
      // Empty the bucket somewhere out of the way when it fills.
      if (game.state.bucket.litres > game.state.bucket.capacity - 8) game.state.bucket.litres = 10;
      run(0.5);
    }
    expect(g().steps[4].done).toBe(true);
    expect(game.state.tool).toBe("place");
    expect(game.state.thing).toBe("flag");
    bus.emit("input:tap", { x: t.x, y: 0.5, z: t.z, thing: null });
    run(0.2);
    expect(g().steps[5].done).toBe(true);
    // No clock ran while learning.
    expect(game.state.tide!.clock).toBe(clock);
    game.act.ringBell();
    expect(g().steps[6].done).toBe(true);
    let moatMax = 0;
    for (let i = 0; i < 30 * 200 && game.state.phase !== "result" && game.state.phase !== "over"; i++) {
      game.update(1 / 30);
      if (i % 30 === 0) moatMax = Math.max(moatMax, sim.measure().moat);
    }
    const last = game.state.tide!.last!;
    expect(last.survived).toBe(true);
    expect(game.state.profile.seen).toContain(FIRST_DONE);
    expect(game.state.guide).toBe(null);
    // The sea reached the moat.
    expect(moatMax).toBeGreaterThan(0.005);
    // Every step told Toki, under a known name.
    for (const s of FIRST_STEPS) expect(toki.log.events, s.event).toContain(s.event);
    for (const e of toki.log.events) expect(TOKI_EVENTS as readonly string[]).toContain(e);
    // The next low tide is an ordinary one: the clock runs.
    game.act.nextTide();
    const c2 = game.state.tide!.clock;
    run(1);
    expect(game.state.tide!.clock).toBeLessThan(c2);
  }, 180_000);
});

// A whole tide with the real simulation, once it is built (skipped cleanly until then).
import { describe, expect, it } from "vitest";
import { createBus } from "../../src/core/bus";
import type { Sim } from "../../src/core/contracts";
import { createGame } from "../../src/game";
import { createSim } from "../../src/sim";
import { createFakeRenderer, installStorage, installToki } from "./fakes";

function tryReal(): { sim: Sim; bus: ReturnType<typeof createBus> } | null {
  const bus = createBus();
  try { return { sim: createSim(bus), bus }; } catch (err) {
    if (String((err as Error)?.message).includes("not built yet")) return null;
    throw err;
  }
}

const real = tryReal();

describe.skipIf(!real)("with the real simulation", () => {
  it("plays a whole tide: build, bell, surge, ebb, result", () => {
    installStorage();
    installToki();
    const { sim, bus } = real!;
    const game = createGame({ sim, bus, renderer: createFakeRenderer() });
    game.act.startTide("dunes");
    // Dig wet sand by the water, build a mound with a tower on the berm, plant the flag on top.
    game.act.setTool("scoop");
    bus.emit("input:down", { x: 0, y: 0, z: 2.5, thing: null });
    for (let i = 0; i < 90; i++) game.update(1 / 30);
    bus.emit("input:up", {});
    expect(game.state.bucket.litres).toBeGreaterThan(10);
    game.act.setMold("bucket");
    bus.emit("input:tap", { x: 0, y: 0.3, z: -2, thing: null });
    game.act.setThing("flag");
    bus.emit("input:tap", { x: 0, y: 0.3, z: -2.6, thing: null });
    expect(game.state.tide?.flagPlaced).toBe(true);
    const phases: string[] = [];
    bus.on("game:phase", (e) => phases.push(e.phase));
    game.act.ringBell();
    for (let i = 0; i < 30 * 200 && game.state.phase !== "result" && game.state.phase !== "over"; i++) game.update(1 / 30);
    expect(phases.slice(0, 2)).toEqual(["surge", "ebb"]);
    expect(["result", "over"]).toContain(game.state.phase);
    const last = game.state.tide!.last!;
    expect(last.tide).toBe(1);
    expect(last.lines.length).toBeGreaterThan(0);
    // Tide 1 barely reaches the berm: a flag planted up there survives it.
    expect(last.survived).toBe(true);
  }, 120_000);
});

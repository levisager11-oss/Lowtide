import { it } from "vitest";
import { createBus } from "../../../src/core/bus";
import { createGame } from "../../../src/game";
import { createSim } from "../../../src/sim";
import { createFakeRenderer, installStorage, installToki } from "../fakes";
it("econ", () => {
  installStorage(); installToki();
  const bus = createBus(); const sim = createSim(bus);
  const game = createGame({ sim, bus, renderer: createFakeRenderer() });
  game.act.startTide("dunes");
  console.log("start litres", game.state.bucket.litres, "cap", game.state.bucket.capacity);
  for (const size of [0, 0.5, 1]) {
    game.act.setTool("scoop"); (game.state as any).brushSize = size;
    game.state.bucket.litres = 0;
    bus.emit("input:down", { x: -2 + size * 2, y: 0, z: 2.0, thing: null });
    for (let i = 0; i < 60; i++) game.update(1 / 30);
    bus.emit("input:up", {});
    console.log("size", size, "litres after 2s scoop", game.state.bucket.litres.toFixed(1), "ground z=2", sim.groundAt(0, 2).toFixed(2), "sea", sim.sea.level);
  }
  const m = sim.measure(); console.log(JSON.stringify(m));
  for (const z of [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5]) console.log("z", z, sim.groundAt(0, z).toFixed(3));
}, 60000);

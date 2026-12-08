import { it } from "vitest";
import { createBus } from "../../../src/core/bus";
import { createSim } from "../../../src/sim";
import { createGame } from "../../../src/game";
import { PICKS } from "../../../src/game/picks";
import { createBuilder } from "../../../src/game/builder";
import { createFakeRenderer, installStorage, installToki } from "../fakes";
it("probe", () => {
  installStorage(); installToki();
  const bus = createBus(); const sim = createSim(bus);
  const game = createGame({ sim, bus, renderer: createFakeRenderer() });
  game.act.startTide("dunes");
  PICKS[0].build(createBuilder(sim)); sim.settle(1);
  for (const t of [...sim.things]) if (t.kind === "flag" || t.kind === "pinwheel") sim.removeThing(t.id);
  game.act.setThing("flag"); bus.emit("input:tap", { x: 0.02, y: 0.3, z: -1.7, thing: null });
  bus.on("sim:collapse", (e) => {});
  for (let n = 0; n < 14 && game.state.phase !== "over"; n++) {
    if (game.state.phase === "result") game.act.nextTide();
    const f = game.state.tide!.forecast;
    game.act.ringBell();
    const t0 = performance.now();
    let steps = 0;
    while (game.state.phase !== "result" && game.state.phase !== "over" && steps < 30*300) { game.update(1/15); steps++; }
    const r = game.state.tide!.last!;
    const m = sim.measure();
    console.log(`tide ${r.tide} f=${JSON.stringify(f)} survived=${r.survived} pts=${r.points} lost=${r.lost.toFixed(2)} built=${(m.built*1000).toFixed(0)}L tall=${(m.tallest*100).toFixed(0)}cm ms=${(performance.now()-t0).toFixed(0)}`);
  }
}, 900_000);

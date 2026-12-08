import { it } from "vitest";
import { createBus } from "../../../src/core/bus";
import { createGame } from "../../../src/game";
import { createBuilder } from "../../../src/game/builder";
import { createSim } from "../../../src/sim";
import { LOW_TIDE } from "../../../src/core/constants";
import { createFakeRenderer, installStorage, installToki } from "../fakes";

function play(name: string, build: (b: ReturnType<typeof createBuilder>, sim: any) => [number, number], seed = 1) {
  installStorage(); installToki();
  const bus = createBus(); const sim = createSim(bus);
  const game = createGame({ sim, bus, renderer: createFakeRenderer() });
  let s = seed; (Math as any).random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  game.act.startTide("dunes");
  const b = createBuilder(sim);
  const [fx, fz] = build(b, sim);
  game.act.setThing("flag");
  bus.emit("input:tap", { x: fx, y: 0.3, z: fz, thing: null });
  const out: string[] = [];
  for (let tide = 1; tide <= 7; tide++) {
    if (!game.state.tide?.flagPlaced) { out.push("noflag"); break; }
    const before = sim.measure();
    game.act.ringBell();
    let maxSea = -9;
    for (let i = 0; i < 30 * 400 && game.state.phase !== "result" && game.state.phase !== "over"; i++) { game.update(1 / 30); maxSea = Math.max(maxSea, sim.sea.level); }
    const last = game.state.tide!.last!;
    const after = sim.measure();
    out.push(`T${tide}: ${last.survived ? "ok" : "FELL"} sea ${maxSea.toFixed(2)} built ${(before.built*1000).toFixed(0)}->${(after.built*1000).toFixed(0)} tall ${after.tallest.toFixed(2)} lost ${last.lost.toFixed(2)}`);
    if (!last.survived || game.state.phase === "over") break;
    game.act.nextTide();
    for (let i = 0; i < 10; i++) game.update(1 / 30);
  }
  console.log("== " + name + "\n" + out.join("\n"));
}

it("balance", () => {
  const castle = (b: any, sim: any): [number, number] => {
    const u = sim.moldInfo("bucket", 1).radius / 0.32;
    const cx = 0, cz = -1.2;
    b.path("trench", b.ring(cx, cz, 1.3 * u, 1.1 * u, 40), 0.2 * u, 2);
    const t: [number, number][] = [[cx - 0.6 * u, cz + 0.4 * u], [cx + 0.6 * u, cz + 0.4 * u], [cx, cz - 0.5 * u]];
    b.path("wall", [t[0], t[1], t[2], t[0]], 0.14 * u, 3);
    for (const [x, z] of t) b.mold("bucket", x, z, 1);
    return t[2];
  };
  play("castle", castle);
  const lone = (b: any, sim: any): [number, number] => {
    let z = 0; for (; z < 5; z += 0.04) if (sim.groundAt(0, z) < LOW_TIDE + 0.12) break;
    console.log("waterline z", z.toFixed(2));
    return [0, z];
  };
  play("lone flag at waterline", lone);
}, 1500000);

import { beforeEach, describe, expect, it } from "vitest";
import type { Bus } from "../../src/core/bus";
import type { Game } from "../../src/core/contracts";
import type { ThingKind } from "../../src/core/catalog";
import { createGame } from "../../src/game";
import { CHALLENGES } from "../../src/game/challenges";
import { PICKS } from "../../src/game/picks";
import { ITEM_DEFS, MILESTONES } from "../../src/game/progress";
import { parseProfile } from "../../src/game/save";
import { THING_ALLOWANCE, THING_LOOKS, WATER_THINGS } from "../../src/game/tables";
import { de, en } from "../../src/game/texts";
import { GARDEN_LOOKS } from "../../src/render/props/garden";
import type { Builder } from "../../src/game/builder";
import { installToki, setup, type FakeSim } from "./fakes";

const GARDEN = Object.keys(GARDEN_LOOKS) as ThingKind[];

describe("the garden", () => {
  it("has every new thing in the shop or as a reward, with an allowance and texts", () => {
    expect(GARDEN.length).toBe(13);
    for (const k of GARDEN) {
      const d = ITEM_DEFS.find((i) => i.id === "thing:" + k);
      expect(d, k).toBeDefined();
      expect(THING_ALLOWANCE[k], k).toBeGreaterThan(0);
      expect(en[`thing.${k}.name`] && de[`thing.${k}.name`], k).toBeTruthy();
      // Gated or priced: never free from the start.
      expect(d!.price !== null || d!.needs !== null, k).toBe(true);
    }
  });

  it("keeps the looks the picker offers in step with the models", () => {
    for (const k of GARDEN) expect(THING_LOOKS[k], k).toBe(GARDEN_LOOKS[k as keyof typeof GARDEN_LOOKS]);
  });

  it("gives grass, daisies and sea pinks with the first milestones, the torch for the lantern walk", () => {
    const gives = (id: string) => MILESTONES.find((m) => m.id === id)!.gives;
    expect(gives("first_mold")).toContain("thing:marram");
    expect(gives("first_flag")).toContain("thing:daisies");
    expect(gives("first_tide")).toContain("thing:thrift");
    expect(CHALLENGES.find((c) => c.id === "lantern_walk")!.gives).toContain("thing:torch");
  });

  it("catches up players who earned those before the garden came", () => {
    const p = parseProfile({ owned: [], milestonesDone: ["first_mold", "first_tide"], stars: { lantern_walk: 2 } });
    expect(p.owned).toContain("thing:marram");
    expect(p.owned).toContain("thing:thrift");
    expect(p.owned).not.toContain("thing:daisies");
    expect(p.owned).toContain("thing:torch");
    expect(p.owned).toContain("thing:lantern");
  });

  it("dresses the ready-made castles with garden things", () => {
    const used = new Set<string>();
    for (const pick of PICKS) {
      const sim = { moldInfo: () => ({ radius: 0.32, height: 0.6, volume: 0.13 }) };
      const b = new Proxy({}, { get: (_t, name) => (name === "sim" ? sim : name === "ring" ? () => [] : name === "thing" ? (k: string) => { used.add(k); return 0; } : () => 0) }) as unknown as Builder;
      pick.build(b);
    }
    expect(GARDEN.filter((k) => used.has(k)).length).toBeGreaterThanOrEqual(10);
  });
});

describe("placing garden things", () => {
  let game: Game, sim: FakeSim, bus: Bus;
  beforeEach(() => {
    const s = setup();
    installToki();
    sim = s.sim; bus = s.bus;
    game = createGame({ sim, bus, renderer: s.renderer });
  });

  it("puts kelp and coral in water, a daisy patch only on the sand, in the look chosen", () => {
    game.state.profile.owned.push("thing:kelp", "thing:daisies");
    game.act.startFree("dunes");
    expect(WATER_THINGS).toContain("kelp");
    // Flood a spot near the middle of the plot.
    const z = 2;
    sim.sea.level = sim.groundAt(0, z) + 0.12; sim.sea.target = sim.sea.level;
    expect(sim.waterAt(0, z)).toBeGreaterThan(0.04);
    const denied: string[] = [];
    bus.on("game:denied", (e) => denied.push(e.why));
    game.act.setThing("kelp", 2);
    bus.emit("input:tap", { x: 0, y: 0, z, thing: null });
    const kelp = sim.things.find((t) => t.kind === "kelp");
    expect(kelp?.variant).toBe(2);
    game.act.setThing("daisies", 1);
    bus.emit("input:tap", { x: 0.4, y: 0, z, thing: null });
    expect(sim.things.some((t) => t.kind === "daisies")).toBe(false);
    expect(denied).toContain("water");
  });
});

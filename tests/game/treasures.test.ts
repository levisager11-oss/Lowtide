import { beforeEach, describe, expect, it } from "vitest";
import type { Bus } from "../../src/core/bus";
import { treasuresOf } from "../../src/core/catalog";
import type { Game } from "../../src/core/contracts";
import { rng } from "../../src/core/noise";
import { createGame } from "../../src/game";
import { pickTreasure, rarityOf } from "../../src/game/treasures";
import { TREASURE_SHELLS } from "../../src/game/tables";
import { installToki, setup, type FakeSim } from "./fakes";

let game: Game, bus: Bus, sim: FakeSim;

beforeEach(() => {
  const s = setup();
  installToki();
  bus = s.bus; sim = s.sim;
  game = createGame({ sim, bus, renderer: s.renderer });
});

describe("treasures", () => {
  it("picks by rarity: commons often, the legendary truly rarely", () => {
    const r = rng(42);
    const counts: Record<string, number> = {};
    for (let i = 0; i < 20000; i++) {
      const k = pickTreasure("dunes", r);
      counts[rarityOf(k)] = (counts[rarityOf(k)] ?? 0) + 1;
    }
    expect(counts.common).toBeGreaterThan(counts.uncommon);
    expect(counts.uncommon).toBeGreaterThan(counts.rare);
    expect(counts.rare).toBeGreaterThan(counts.legendary ?? 0);
    expect((counts.legendary ?? 0) / 20000).toBeLessThan(0.015);
    expect(treasuresOf("lagoon")).toContain(pickTreasure("lagoon", rng(1)));
  });

  it("buries a few each round, on dry sand, belonging to the beach", () => {
    game.act.startTide("dunes");
    const buried = sim.things.filter((t) => t.state === "buried");
    expect(buried.length).toBeGreaterThanOrEqual(1);
    for (const t of buried) {
      expect(t.kind === "bottle" || treasuresOf("dunes").includes(t.kind)).toBe(true);
      expect(sim.groundAt(t.x, t.z)).toBeGreaterThan(-0.3);
    }
  });

  it("collects with any tool: shells (more the first time), the shelf, and stock to place", () => {
    game.act.startTide("dunes");
    const t = sim.things.find((x) => x.state === "buried")!;
    // Buried: not yet.
    game.act.setTool("pat");
    bus.emit("input:tap", { x: t.x, y: 0, z: t.z, thing: t.id });
    expect(sim.thing(t.id)).toBeTruthy();
    sim.emitThing(t.id, "unearthed");
    const found: { first: boolean; shells: number }[] = [];
    bus.on("game:found", (e) => found.push(e));
    // Touching it with a brush doesn't dig: the tap picks it up.
    bus.emit("input:down", { x: t.x, y: 0, z: t.z, thing: t.id });
    game.update(1 / 30);
    bus.emit("input:up", {});
    bus.emit("input:tap", { x: t.x, y: 0, z: t.z, thing: t.id });
    expect(sim.thing(t.id)).toBeUndefined();
    expect(found.length).toBe(1);
    expect(found[0].first).toBe(true);
    const p = game.state.profile;
    if (t.kind === "bottle") {
      expect(p.bottles).toContain(t.variant);
      expect(game.bottles().find((b) => b.n === t.variant)!.found).toBe(true);
    } else {
      expect(p.treasures[t.kind]).toBe(1);
      expect(found[0].shells).toBe(TREASURE_SHELLS[rarityOf(t.kind)][0]);
      expect(game.state.stock[t.kind]).toBe(1);
      expect(game.treasures().find((x) => x.kind === t.kind)!.found).toBe(1);
      // Placed as decoration, it is the player's, not a find.
      game.act.setThing(t.kind);
      bus.emit("input:tap", { x: 0, y: 0, z: -2, thing: null });
      expect(game.state.stock[t.kind]).toBe(0);
      const placed = sim.things.find((x) => x.kind === t.kind && x.state === "ok")!;
      bus.emit("input:tap", { x: placed.x, y: 0, z: placed.z, thing: placed.id });
      expect(sim.thing(placed.id)).toBeTruthy();
      expect(p.treasures[t.kind]).toBe(1);
    }
    expect(p.shells).toBeGreaterThan(0);
  });

  it("washes finds up after a tide", () => {
    game.act.startTide("dunes");
    sim.shelter = true;
    game.act.setThing("flag");
    bus.emit("input:tap", { x: 0, y: 0.3, z: -3, thing: null });
    game.act.ringBell();
    for (let i = 0; i < 30 * 200 && game.state.phase !== "result"; i++) game.update(1 / 30);
    expect(game.state.phase).toBe("result");
    const lying = sim.things.filter((t) => (t.kind === "bottle" || treasuresOf("dunes").includes(t.kind)) && t.state === "ok");
    expect(lying.length).toBeGreaterThanOrEqual(1);
  });

  it("has the crab scratch near buried ones now and then", () => {
    game.act.startTide("dunes");
    const digs: { x?: number; z?: number }[] = [];
    bus.on("game:crab", (e) => { if (e.mood === "dig") digs.push(e); });
    for (let i = 0; i < 30 * 60; i++) game.update(1 / 30);
    expect(digs.length).toBeGreaterThanOrEqual(1);
    const buried = sim.things.filter((t) => t.state === "buried");
    expect(buried.some((t) => Math.hypot(t.x - digs[0].x!, t.z - digs[0].z!) < 0.5)).toBe(true);
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import type { Bus } from "../../src/core/bus";
import { BEACHES, BRUSHES } from "../../src/core/catalog";
import type { Game } from "../../src/core/contracts";
import { createGame } from "../../src/game";
import { ITEM_DEFS, MILESTONES, TOKI_EVENTS, allItemIds } from "../../src/game/progress";
import { installToki, setup, type FakeSim } from "./fakes";
import { BUCKET_CAPACITY } from "../../src/game/tables";

let game: Game, bus: Bus, sim: FakeSim, toki: ReturnType<typeof installToki>;

beforeEach(() => {
  const s = setup();
  toki = installToki();
  bus = s.bus; sim = s.sim;
  game = createGame({ sim, bus, renderer: s.renderer });
});

describe("items and the shop", () => {
  it("lists every tool, mold, flag, beach and crab shell exactly once", () => {
    const ids = ITEM_DEFS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of allItemIds()) expect(ids, id).toContain(id);
    // Every brush comes from the start or a milestone, never the shop.
    for (const b of BRUSHES) expect(ITEM_DEFS.find((d) => d.id === "tool:" + b)!.price).toBeNull();
    // Beaches are the big purchases.
    const beachPrices = BEACHES.slice(1).map((b) => ITEM_DEFS.find((d) => d.id === "beach:" + b)!.price!);
    const others = ITEM_DEFS.filter((d) => d.price !== null && !d.id.startsWith("beach:") && !d.id.startsWith("upgrade:")).map((d) => d.price!);
    expect(Math.min(...beachPrices)).toBeGreaterThan(Math.max(...others));
    // Every milestone gift is an item that no shop sells.
    for (const m of MILESTONES) for (const g of m.gives) expect(ITEM_DEFS.find((d) => d.id === g)?.price ?? null, g).toBeNull();
  });

  it("buys what is for sale with enough shells", () => {
    expect(game.act.buy("mold:star")).toBe(false); // no shells
    game.state.profile.shells = 100;
    expect(game.act.buy("mold:star")).toBe(true);
    expect(game.state.profile.shells).toBe(30);
    expect(game.state.profile.owned).toContain("mold:star");
    expect(game.act.buy("mold:star")).toBe(false); // owned
    expect(game.items().find((i) => i.id === "mold:star")!.owned).toBe(true);
    // Purchases are not a stats moment any more (2.0 keeps the list at 20 names).
  });

  it("only sells things once their milestone is done", () => {
    game.state.profile.shells = 10_000;
    const lagoon = game.items().find((i) => i.id === "beach:lagoon")!;
    expect(lagoon.forSale).toBe(false);
    expect(game.act.buy("beach:lagoon")).toBe(false);
    game.state.profile.stats.tidesTotal = 1;
    game.act.buy("mold:star"); // any purchase checks milestones
    expect(game.state.profile.milestonesDone).toContain("first_tide");
    expect(game.act.buy("beach:lagoon")).toBe(true);
    expect(game.beaches().find((b) => b.id === "lagoon")!.owned).toBe(true);
    // Bigger buckets in order.
    expect(game.act.buy("upgrade:bucket3")).toBe(false);
    expect(game.act.buy("upgrade:bucket2")).toBe(true);
    expect(game.act.buy("upgrade:bucket3")).toBe(true);
    game.act.startTide("dunes");
    expect(game.state.bucket.capacity).toBe(BUCKET_CAPACITY[2]);
  });

  it("adds bought decorations to the stock", () => {
    game.state.profile.shells = 500;
    game.act.startTide("dunes");
    expect(game.state.stock.lantern).toBeUndefined();
    game.act.buy("thing:lantern");
    expect(game.state.stock.lantern).toBeGreaterThan(0);
  });
});

describe("milestones", () => {
  it("are at most 30, each a Toki achievement with a reward", () => {
    expect(MILESTONES.length).toBeGreaterThanOrEqual(24);
    expect(MILESTONES.length).toBeLessThanOrEqual(30);
    for (const m of MILESTONES) {
      expect(m.id).toMatch(/^[A-Za-z0-9_.-]{1,32}$/);
      expect(m.gives.length + m.shells).toBeGreaterThan(0);
    }
    expect(TOKI_EVENTS.length).toBeLessThanOrEqual(20);
  });

  it("give tools in the order of the design", () => {
    const order = ["smooth", "trench", "water", "wall", "carve", "level", "drip", "rake", "finger"];
    const at = (tool: string) => MILESTONES.findIndex((m) => m.gives.includes("tool:" + tool));
    for (let i = 1; i < order.length; i++) expect(at(order[i]), order[i]).toBeGreaterThan(at(order[i - 1]));
    expect(MILESTONES.some((m) => m.gives.includes("thing:arch"))).toBe(true);
    expect(MILESTONES.some((m) => m.gives.includes("thing:bridge"))).toBe(true);
  });

  it("unlock when the stat is reached, give items and shells once, and tell Toki", () => {
    const unlocks: string[][] = [];
    bus.on("game:unlock", (e) => unlocks.push(e.items));
    game.state.profile.stats.dug = 300;
    game.act.buy("nothing"); // no-op
    game.state.profile.shells = 0;
    game.act.startTide("dunes");
    game.act.setTool("scoop");
    bus.emit("input:down", { x: 0, y: 0, z: 1, thing: null });
    game.update(1 / 30);
    bus.emit("input:up", {});
    expect(game.state.profile.milestonesDone).toContain("digger");
    expect(game.state.profile.owned).toContain("tool:water");
    expect(game.state.tools).toContain("water");
    expect(toki.log.achievements).toContain("digger");
    const shells = game.state.profile.shells;
    expect(shells).toBe(MILESTONES.find((m) => m.id === "digger")!.shells);
    const info = game.milestones().find((m) => m.id === "digger")!;
    expect(info.done).toBe(true);
    expect(info.progress).toBe(info.target);
    expect(unlocks.some((u) => u.includes("tool:water"))).toBe(true);
  });
});

describe("toki.json", () => {
  it("lists every milestone as an achievement and the six lists", async () => {
    const json = (await import("../../toki.json")).default as unknown as {
      title: string; achievements: { id: string; name: string; description: string; icon: string }[]; boards: { id: string; day_list?: boolean }[];
    };
    expect(json.title).toBe("Lowtide");
    expect(json.achievements.map((a) => a.id)).toEqual(MILESTONES.map((m) => m.id));
    for (const a of json.achievements) {
      expect(a.name.length).toBeLessThanOrEqual(40);
      expect(a.description.length).toBeLessThanOrEqual(120);
      expect(a.icon).toBeTruthy();
    }
    expect(json.boards.map((b) => b.id)).toEqual(["", "tides", "tallest", "daily", "coral", "delta"]);
    expect(json.boards[3].day_list).toBe(true);
  });
});

import { afterEach, describe, expect, it } from "vitest";
import { createGame } from "../../src/game";
import { PICKS } from "../../src/game/picks";
import { createBuilder } from "../../src/game/builder";
import { THINGS } from "../../src/core/catalog";
import { installToki, setup } from "./fakes";

let toki: ReturnType<typeof installToki> | null = null;
afterEach(() => { toki?.remove(); toki = null; });

function make(creations: boolean) {
  const s = setup();
  toki = installToki({ creations });
  const game = createGame({ sim: s.sim, bus: s.bus, renderer: s.renderer });
  return { ...s, game };
}

describe("picks", () => {
  it("are eight varied castles on their beaches, each with a picture", () => {
    expect(PICKS.length).toBe(8);
    expect(new Set(PICKS.map((p) => p.beach)).size).toBeGreaterThanOrEqual(4);
    for (const p of PICKS) {
      const s = setup();
      s.sim.reset(p.beach);
      p.build(createBuilder(s.sim));
      expect(s.sim.stamps.length + s.sim.built, p.id).toBeGreaterThan(0);
      for (const t of s.sim.things) expect(THINGS[t.kind]).toBeTruthy();
    }
  });

  it("are listed, visited and remixed", async () => {
    const { game, sim, renderer } = make(false);
    const page = await game.act.listCreations("picks");
    expect(page.items.length).toBe(8);
    expect(page.items[0].picture).toBe("picks/classic_keep.jpg");
    expect(page.items[0].name).toBe("The classic keep");
    await game.act.visit(page.items[2]);
    expect(game.state.mode).toBe("visit");
    expect(game.state.visit?.id).toBe(page.items[2].id);
    expect(game.state.tools).toEqual([]);
    expect(renderer.camera).toBe("visit");
    const things = sim.things.length;
    await game.act.remix();
    expect(game.state.mode).toBe("free");
    expect(game.state.free?.remixOf).toBeNull(); // picks aren't Toki creations
    expect(sim.things.length).toBe(things);
  });
});

describe("gallery outside Toki: the local stand-in", () => {
  it("shares, lists mine, visits, remixes and unshares", async () => {
    const { game, sim } = make(false);
    expect(game.state.gallery).toBe("ready"); // tests run as dev
    await expect(game.act.share("Nope")).rejects.toMatchObject({ code: "error" }); // nothing to share on the title
    game.act.startFree("dunes");
    game.act.setMold("bucket");
    sim.stamp({ mold: "bucket", x: 0, z: -2, rot: 0, scale: 1, carried: Infinity });
    await expect(game.act.share("   ")).rejects.toMatchObject({ code: "name" });
    await expect(game.act.share("x".repeat(41))).rejects.toMatchObject({ code: "name" });
    const c = await game.act.share("Sandy  keep");
    expect(c.name).toBe("Sandy keep");
    expect(c.mine).toBe(true);
    expect(c.picture.startsWith("data:image/jpeg")).toBe(true);
    const mine = await game.act.listCreations("mine");
    expect(mine.items.map((i) => i.id)).toContain(c.id);
    expect((await game.act.listCreations("friends")).items).toEqual([]);
    const built = sim.built;
    game.act.clearBeach();
    await game.act.visit(mine.items[0]);
    expect(game.state.mode).toBe("visit");
    expect(sim.built).toBeCloseTo(built);
    await game.act.remix();
    expect(game.state.free?.remixOf).toBe(c.id);
    await game.act.unshare(c.id);
    expect((await game.act.listCreations("mine")).items.length).toBe(0);
    expect(game.state.profile.milestonesDone).toContain("sharer");
  });
});

describe("gallery inside Toki", () => {
  it("shares through toki.share with the castle text and a small picture", async () => {
    const { game, sim } = make(true);
    expect(game.state.gallery).toBe("ready");
    game.act.startFree("lagoon" as never);
    expect(game.state.beach).toBe("dunes"); // lagoon not owned
    sim.stamp({ mold: "bucket", x: 0, z: -2, rot: 0, scale: 1, carried: Infinity });
    const c = await game.act.share("Harbour");
    const sent = toki!.log.shared[0] as { name: string; data: string; picture: string; remixOf: null };
    expect(sent.name).toBe("Harbour");
    expect(sent.data.startsWith("LT1")).toBe(true);
    expect(sent.picture.length).toBeLessThan(300_000);
    expect(sent.remixOf).toBeNull();
    expect(toki!.log.events).toContain("shared");
    const page = await game.act.listCreations("new");
    expect(page.items[0].id).toBe(c.id);
    await game.act.visit(page.items[0]);
    expect(game.state.mode).toBe("visit");
    await game.act.remix();
    expect(game.state.free?.remixOf).toBe(c.id);
    await expect(game.act.visit({ ...c, id: "missing" })).rejects.toMatchObject({ code: "error" });
  });

  it("follows Toki's share state", () => {
    const s = setup();
    toki = installToki({ creations: true });
    const g = globalThis as unknown as { toki: Record<string, unknown> };
    g.toki.shareState = "login";
    let fn: ((s: string) => void) | null = null;
    g.toki.onShare = (f: (s: string) => void) => { fn = f; f("login"); };
    const game = createGame({ sim: s.sim, bus: s.bus, renderer: s.renderer });
    expect(game.state.gallery).toBe("login");
    fn!("ready");
    expect(game.state.gallery).toBe("ready");
  });
});

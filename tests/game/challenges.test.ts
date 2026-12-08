import { describe, expect, it } from "vitest";
import { TOY_CM, TOY_LITRE } from "../../src/game/tables";
import { createGame } from "../../src/game";
import { CHALLENGES, evaluateChallenge, type GoalFacts } from "../../src/game/challenges";
import { createBuilder } from "../../src/game/builder";
import { ITEM_DEFS } from "../../src/game/progress";
import { installToki, setup } from "./fakes";

const facts = (over: Partial<GoalFacts>, sim: GoalFacts["sim"]): GoalFacts => ({
  sim, now: { built: 0, dug: 0, tallest: 0, tallestX: 0, tallestZ: 0, moat: 0, flooded: 0 }, before: null, tideDone: false,
  wet: new Set(), towers: 0, bellLeft: null, things: [], ...over,
});

describe("challenges", () => {
  it("has about fifteen, with goals for each of the three stars", () => {
    expect(CHALLENGES.length).toBeGreaterThanOrEqual(14);
    expect(new Set(CHALLENGES.map((c) => c.id)).size).toBe(CHALLENGES.length);
    for (const c of CHALLENGES) {
      for (const s of [1, 2, 3]) expect(c.goals.some((g) => g.star === s), `${c.id} star ${s}`).toBe(true);
      for (const id of c.gives) expect(ITEM_DEFS.some((d) => d.id === id), id).toBe(true);
      if (c.goals.some((g) => g.kind === "flag")) {
        const hasSetupFlag = c.setup?.toString().includes("flag");
        expect(hasSetupFlag || (c.things.flag ?? 0) > 0, `${c.id} needs a flag`).toBe(true);
      }
      if (c.goals.some((g) => g.afterTide)) expect(c.tide, `${c.id} has after-tide goals but no tide`).not.toBeNull();
    }
    // The first three teach the basics: the bucket mold, a gentle sea.
    expect(CHALLENGES[0].tide).toBeNull();
    expect(CHALLENGES[1].tide!.height).toBeLessThan(0.1);
  });

  it("sets up every beach and evaluates every goal", () => {
    for (const c of CHALLENGES) {
      const s = setup();
      s.sim.reset(c.beach);
      c.setup?.(createBuilder(s.sim));
      const empty = evaluateChallenge(c, facts({}, s.sim));
      expect(empty.goals.length).toBe(c.goals.length);
      for (const g of empty.goals) {
        expect(g.progress).toBeGreaterThanOrEqual(0);
        expect(g.progress).toBeLessThanOrEqual(1);
        expect(g.key.startsWith("goal.")).toBe(true);
      }
      expect(empty.stars).toBe(0);
      expect(empty.nextStar).not.toBeNull();
    }
  });

  it("gives stars in order, after the tide where it matters", () => {
    const c = CHALLENGES.find((x) => x.id === "moat_ring")!;
    const s = setup();
    const flag = { id: 1, kind: "flag" as const, variant: 0, x: 0, y: 0, z: 0, rot: 0, scale: 1, tilt: 0, tiltDir: 0, state: "ok" as const, integrity: 1 };
    // Moat in litres shown (life size), built and tallest likewise.
    const m = (moatL: number) => ({ built: 50 * TOY_LITRE, dug: 0, tallest: 20 * TOY_CM, tallestX: 0, tallestZ: 0, moat: moatL * TOY_LITRE, flooded: 0 });
    let e = evaluateChallenge(c, facts({ things: [flag], now: m(50) }, s.sim));
    expect(e.stars).toBe(0); // the tide hasn't been yet
    e = evaluateChallenge(c, facts({ things: [flag], now: m(50), tideDone: true }, s.sim));
    expect(e.stars).toBe(2);
    expect(e.nextStar?.key).toBe("goal.moat");
    e = evaluateChallenge(c, facts({ things: [flag], now: m(90), tideDone: true }, s.sim));
    expect(e.stars).toBe(3);
    e = evaluateChallenge(c, facts({ things: [], now: m(90), tideDone: true }, s.sim));
    expect(e.stars).toBe(0); // no star 2 without star 1
  });

  it("plays the first challenge: three towers, then the bell ends it", () => {
    const s = setup();
    installToki();
    const game = createGame({ sim: s.sim, bus: s.bus, renderer: s.renderer });
    expect(game.challenges()[0].open).toBe(true);
    expect(game.challenges()[1].open).toBe(false);
    game.act.startChallenge(CHALLENGES[1].id);
    expect(game.state.mode).toBeNull(); // locked
    game.act.startChallenge("three_towers");
    expect(game.state.mode).toBe("challenge");
    expect(game.state.tools).toEqual(["scoop", "pour", "pat", "mold"]);
    expect(game.state.molds).toEqual(["bucket"]);
    game.state.bucket.litres = 30;
    game.act.setMold("bucket");
    for (const x of [-1, 0, 1]) s.bus.emit("input:tap", { x, y: 0.3, z: -2, thing: null });
    for (let i = 0; i < 30; i++) game.update(1 / 30);
    expect(game.state.challenge?.goals[0].done).toBe(true);
    expect(game.state.challenge?.stars).toBe(1);
    game.act.ringBell();
    expect(game.state.phase).toBe("over");
    expect(game.state.summary?.stars).toBe(1);
    expect(game.state.profile.stars.three_towers).toBe(1);
    expect(game.challenges()[1].open).toBe(true);
  });

  it("runs a challenge with a tide to the end", () => {
    const s = setup();
    installToki();
    const game = createGame({ sim: s.sim, bus: s.bus, renderer: s.renderer });
    game.state.profile.stars.three_towers = 1;
    game.act.startChallenge("hold_the_line");
    expect(s.sim.things.some((t) => t.kind === "flag")).toBe(true);
    s.sim.shelter = true;
    game.act.ringBell();
    expect(game.state.phase).toBe("surge");
    for (let i = 0; i < 30 * 200 && game.state.phase !== "over"; i++) game.update(1 / 30);
    expect(game.state.phase).toBe("over");
    expect(game.state.challenge?.goals[0].done).toBe(true);
    expect(game.state.summary!.stars).toBeGreaterThanOrEqual(1);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGame } from "../../src/game";
import type { Game, Phase } from "../../src/core/contracts";
import { scoreTide, multiplierOf } from "../../src/game/scoring";
import { SCORE, TOY_CM, TOY_LITRE } from "../../src/game/tables";
import { createFakeSim, installToki, run, setup, type FakeSim } from "./fakes";
import type { Bus } from "../../src/core/bus";

afterEach(() => { vi.restoreAllMocks(); });

let game: Game, sim: FakeSim, bus: Bus, toki: ReturnType<typeof installToki>;

/** A small seeded generator (mulberry32): the game's wobble in the forecast and the washed-up things are random. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

beforeEach(() => {
  // Without a fixed seed the forecast's wobble made the fake beach drown at tide 2 or 3 in about
  // two runs of three. The game reads Math.random when it is created, so fix it first.
  vi.spyOn(Math, "random").mockImplementation(seeded(7));
  const s = setup();
  toki = installToki();
  sim = s.sim; bus = s.bus;
  game = createGame({ sim, bus, renderer: s.renderer });
});

function plantFlag(z = -3) {
  game.act.setThing("flag");
  bus.emit("input:tap", { x: 0, y: 0.3, z, thing: null });
}

function runUntil(phases: Phase[], max = 400): void {
  for (let i = 0; i < max * 30 && !phases.includes(game.state.phase); i++) game.update(1 / 30);
}

describe("rising tides", () => {
  it("plays a whole run through every phase until the flag falls", () => {
    const seen: Phase[] = [];
    bus.on("game:phase", (e) => { if (seen[seen.length - 1] !== e.phase) seen.push(e.phase); });
    const results: number[] = [];
    bus.on("game:result", (r) => results.push(r.tide));
    let over = 0;
    bus.on("game:over", () => over++);

    game.act.startTide("dunes");
    expect(game.state.mode).toBe("tide");
    expect(game.state.phase).toBe("build");
    expect(game.state.tide?.number).toBe(1);
    expect(game.state.bucket.litres).toBeGreaterThan(0);

    // No flag: the bell refuses.
    game.act.ringBell();
    expect(game.state.phase).toBe("build");
    expect(game.state.note?.key).toBe("crab.note.flagFirst");

    plantFlag();
    expect(game.state.tide?.flagPlaced).toBe(true);
    expect(game.state.stock.flag).toBe(0);

    for (let tide = 1; tide <= 20 && game.state.phase !== "over"; tide++) {
      if (game.state.phase === "result") game.act.nextTide();
      expect(game.state.phase).toBe("build");
      game.act.ringBell();
      expect(["surge", "over"]).toContain(game.state.phase);
      runUntil(["result", "over"]);
    }
    expect(game.state.phase).toBe("over");
    expect(over).toBe(1);
    expect(seen.slice(0, 5)).toEqual(["build", "surge", "ebb", "result", "build"]);
    expect(seen).toContain("over");
    const sum = game.state.summary!;
    expect(sum.mode).toBe("tide");
    // The fake beach's berm floods somewhere around tide 5: a fair test of the curve.
    expect(sum.tides).toBeGreaterThanOrEqual(3);
    expect(sum.tides).toBeLessThan(12);
    expect(results.length).toBe(sum.tides + 1);
    expect(game.state.tide?.last?.survived).toBe(false);
    expect(game.state.profile.best.tides).toBe(sum.tides);
    expect(toki.log.scores.some(([, b]) => b === "tides")).toBe(true);
    expect(toki.log.scores.some(([n, b]) => b === undefined && n === sum.score)).toBe(true);
    expect(toki.log.achievements).toContain("first_tide");
    expect(toki.log.events).toContain("tide_1");
    expect(game.state.profile.shells).toBeGreaterThan(0);
  });

  it("gives the bell bonus for ringing early, none when the clock runs out", () => {
    game.act.startTide("dunes");
    plantFlag();
    run(game, 30);
    game.act.ringBell();
    runUntil(["result"]);
    const early = game.state.tide!.last!;
    const bell = early.lines.find((l) => l.key === "score.bell");
    expect(bell).toBeTruthy();
    expect(bell!.points).toBeGreaterThan(SCORE.bellMax * 0.8);
    expect(bell!.points).toBeLessThan(SCORE.bellMax);

    game.act.nextTide();
    runUntil(["surge"]);
    runUntil(["result", "over"]);
    const late = game.state.tide!.last!;
    expect(late.lines.find((l) => l.key === "score.bell")).toBeUndefined();
  });

  it("plants the flag itself when the clock runs out", () => {
    game.act.startTide("dunes");
    runUntil(["surge"]);
    expect(game.state.tide?.flagPlaced).toBe(true);
  });

  it("ends the run when the flag falls during the surge, after a moment", () => {
    game.act.startTide("dunes");
    plantFlag();
    game.act.ringBell();
    run(game, 3);
    const flag = sim.things.find((t) => t.kind === "flag")!;
    sim.emitThing(flag.id, "fell");
    expect(game.state.phase).toBe("surge");
    run(game, 4);
    expect(game.state.phase).toBe("over");
    expect(game.state.tide?.last?.survived).toBe(false);
    expect(game.state.tide?.last?.points).toBe(0);
  });

  it("lets the player take the flag back during low tide only", () => {
    game.act.startTide("dunes");
    plantFlag();
    const flag = sim.things.find((t) => t.kind === "flag")!;
    game.act.setTool("hand");
    bus.emit("input:tap", { x: 0, y: 0.3, z: -3, thing: flag.id });
    expect(game.state.stock.flag).toBe(1);
    plantFlag();
    game.act.ringBell();
    const flag2 = sim.things.find((t) => t.kind === "flag")!;
    let denied = "";
    bus.on("game:denied", (e) => { denied = e.why; });
    bus.emit("input:tap", { x: 0, y: 0.3, z: -3, thing: flag2.id });
    expect(denied).toBe("phase");
    expect(sim.things.some((t) => t.kind === "flag")).toBe(true);
  });
});

describe("scoring", () => {
  // Built and moat in litres shown, tallest in centimetres shown (life size: see TOY_LITRE).
  const m = (litres: number, cm: number, moatL = 0) => ({ built: litres * TOY_LITRE, dug: 0, tallest: cm * TOY_CM, tallestX: 0, tallestZ: 0, moat: moatL * TOY_LITRE, flooded: 0 });

  it("counts sand, height, flag, things, moat and bell, times the tide", () => {
    const s = scoreTide({ tide: 3, before: m(200, 50), after: m(100, 32, 40), flagStanding: true, flagDry: true, thingsKept: 2, bellLeft: 0.5, bellSeconds: 120 });
    const by = Object.fromEntries(s.lines.map((l) => [l.key, l.points]));
    expect(by["score.standing"]).toBe(100);
    expect(by["score.tallest"]).toBe(32 * SCORE.perCm);
    expect(by["score.flagDry"]).toBe(SCORE.flagDry);
    expect(by["score.things"]).toBe(2 * SCORE.perThing);
    expect(by["score.moat"]).toBe(20);
    expect(by["score.bell"]).toBe(Math.round(SCORE.bellMax * 0.5));
    const base = 100 + 96 + 50 + 20 + 20 + Math.round(SCORE.bellMax * 0.5);
    expect(s.points).toBe(base + Math.round(base * (multiplierOf(3) - 1)));
    expect(s.lost).toBeCloseTo(0.5);
    expect(s.shells).toBe(SCORE.shellBase + Math.floor(s.points / SCORE.shellPer));
  });

  it("scores nothing when the flag fell", () => {
    const s = scoreTide({ tide: 2, before: m(200, 50), after: m(200, 50), flagStanding: false, flagDry: false, thingsKept: 5, bellLeft: 1, bellSeconds: 300 });
    expect(s.points).toBe(0);
    expect(s.shells).toBe(0);
    expect(s.lines[0].key).toBe("score.flagFell");
  });

  it("caps the standing sand so a dumb heap isn't everything", () => {
    const s = scoreTide({ tide: 1, before: m(5000, 50), after: m(5000, 50), flagStanding: true, flagDry: false, thingsKept: 0, bellLeft: 0, bellSeconds: 0 });
    expect(s.lines.find((l) => l.key === "score.standing")!.points).toBe(SCORE.standingMax);
  });

  it("the fake sim is reusable", () => {
    expect(createFakeSim).toBeTypeOf("function");
  });
});

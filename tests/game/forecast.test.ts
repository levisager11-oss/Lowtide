import { describe, expect, it } from "vitest";
import { BEACHES } from "../../src/core/catalog";
import { LOW_TIDE } from "../../src/core/constants";
import { dailyPlan, difficulty, forecastFor, forecastLines, levelAt, tideScript, utcDate } from "../../src/game/forecast";
import { TIDE } from "../../src/game/tables";
import { createGame } from "../../src/game";
import { installToki, setup } from "./fakes";

const avg = (n: number, f: (seed: number) => number, runs = 40) => {
  let s = 0;
  for (let i = 0; i < runs; i++) s += f(i * 101 + n);
  return s / runs;
};

describe("forecast", () => {
  it("gets harder tide by tide", () => {
    let last = -Infinity;
    for (let n = 1; n <= 12; n++) {
      const d = avg(n, (seed) => difficulty(forecastFor(n, "dunes", seed)));
      expect(d).toBeGreaterThan(last);
      last = d;
    }
    const h1 = avg(1, (s) => forecastFor(1, "dunes", s).height);
    const h12 = avg(12, (s) => forecastFor(12, "dunes", s).height);
    expect(h1).toBeLessThan(0.05);
    expect(h12).toBeGreaterThan(0.85);
  });

  it("has no specials before tide 4, and some after", () => {
    for (let s = 0; s < 50; s++) for (let n = 1; n < TIDE.specialFrom; n++) expect(forecastFor(n, "dunes", s).special).toBeNull();
    const specials = Array.from({ length: 60 }, (_, s) => forecastFor(8, "dunes", s).special).filter(Boolean);
    expect(specials.length).toBeGreaterThan(10);
    expect(new Set(specials).size).toBe(4);
  });

  it("is the same for the same seed", () => {
    expect(forecastFor(5, "nordic", 1234)).toEqual(forecastFor(5, "nordic", 1234));
  });

  it("always doubles on the volcanic beach", () => {
    for (let s = 0; s < 20; s++) {
      const f = forecastFor(2, "volcanic", s);
      expect(f.special).toBe("double");
      const sc = tideScript(f, "volcanic", s);
      // Up, down a little, up again.
      const lv = sc.levels.map((k) => k.level);
      expect(lv[2]).toBeLessThan(lv[1]);
      expect(Math.max(...lv)).toBeCloseTo(sc.peak);
    }
  });

  it("turns a forecast into rising water and sets of waves", () => {
    const f = { height: 0.5, chop: 0.5, waves: 6, special: null };
    const sc = tideScript(f, "dunes", 3);
    expect(sc.peak).toBeCloseTo((TIDE.peakLow + TIDE.peakHigh) / 2);
    expect(levelAt(sc.levels, 0)).toBeCloseTo(LOW_TIDE);
    expect(levelAt(sc.levels, sc.surge * TIDE.peakAt)).toBeCloseTo(sc.peak);
    expect(levelAt(sc.levels, sc.surge + sc.ebb)).toBeCloseTo(LOW_TIDE);
    expect(sc.waves.length).toBe(6 + 2);
    for (const w of sc.waves) expect(w.power).toBeLessThanOrEqual(TIDE.waveMax);
    const rogue = tideScript({ ...f, special: "rogue" }, "dunes", 3);
    expect(Math.max(...rogue.waves.map((w) => w.power))).toBeCloseTo(TIDE.rogue);
    const long = tideScript({ ...f, special: "long" }, "dunes", 3);
    expect(long.surge).toBeCloseTo(sc.surge * TIDE.long);
    const storm = tideScript({ ...f, special: "storm" }, "dunes", 3);
    expect(storm.swell).toBeGreaterThan(sc.swell);
  });

  it("gives the chalkboard its lines", () => {
    const lines = forecastLines({ height: 0.9, chop: 0.1, waves: 7, special: "storm" });
    expect(lines.map((l) => l.key)).toEqual(["forecast.height.3", "forecast.chop.0", "forecast.waves", "forecast.special.storm"]);
  });
});

describe("tide of the day", () => {
  it("is the same for everyone on a UTC date and changes the next day", () => {
    const a = dailyPlan("2026-12-08");
    const b = dailyPlan("2026-12-08");
    expect(a).toEqual(b);
    expect(a.forecasts.length).toBe(3);
    expect(BEACHES).toContain(a.beach);
    const days = Array.from({ length: 30 }, (_, i) => dailyPlan(utcDate(Date.UTC(2026, 11, 1 + i))));
    expect(new Set(days.map((d) => d.seed)).size).toBe(30);
    expect(new Set(days.map((d) => d.beach)).size).toBeGreaterThan(2);
    expect(days.some((d) => d.beach === "dunes")).toBe(true);
  });

  it("uses the UTC date, not the local one", () => {
    expect(utcDate(Date.UTC(2026, 11, 8, 23, 59))).toBe("2026-12-08");
    expect(utcDate(Date.UTC(2026, 11, 9, 0, 1))).toBe("2026-12-09");
  });

  it("plays three tides on the day's beach (even one not owned) and posts to the daily list", () => {
    const s = setup();
    const toki = installToki();
    const game = createGame({ sim: s.sim, bus: s.bus, renderer: s.renderer });
    const info = game.daily();
    expect(info.best).toBeNull();
    game.act.startDaily();
    expect(game.state.mode).toBe("daily");
    expect(game.state.beach).toBe(info.beach);
    expect(game.state.tide?.forecast).toEqual(info.forecast);
    s.sim.shelter = true;
    game.act.setThing("flag");
    s.bus.emit("input:tap", { x: 0, y: 0.3, z: -3, thing: null });
    for (let n = 0; n < 3; n++) {
      if (game.state.phase === "result") game.act.nextTide();
      game.act.ringBell();
      for (let i = 0; i < 30 * 300 && game.state.phase !== "result" && game.state.phase !== "over"; i++) game.update(1 / 30);
    }
    expect(game.state.phase).toBe("over");
    expect(game.state.summary?.tides).toBe(3);
    expect(toki.log.scores.some(([, b]) => b === "daily")).toBe(true);
    expect(game.daily().best).toBe(game.state.summary?.score);
    expect(game.state.profile.milestonesDone).toContain("daily_first");
  });
});

describe("the tide of the day on the new beaches", () => {
  it("can fall on Coral Cove or the Desert Delta only from the day they joined", async () => {
    const { dailyPlan, NEW_BEACHES_FROM } = await import("../../src/game/forecast");
    const day = (n: number) => { const d = new Date(Date.UTC(2026, 11, 1) + n * 86400000); return d.toISOString().slice(0, 10); };
    const before = new Set<string>(), after = new Set<string>();
    for (let n = 0; n < 400; n++) {
      const date = day(n);
      const num = Number(date.replace(/-/g, ""));
      (num < NEW_BEACHES_FROM ? before : after).add(dailyPlan(date).beach);
    }
    expect(before.has("coral") || before.has("delta")).toBe(false);
    expect(after.has("coral")).toBe(true);
    expect(after.has("delta")).toBe(true);
    // The same for everyone: the plan is a pure function of the date.
    expect(dailyPlan("2027-01-05")).toEqual(dailyPlan("2027-01-05"));
  });
});

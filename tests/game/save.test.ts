import { describe, expect, it, vi } from "vitest";
import { createGame } from "../../src/game";
import { decodeCastle, encodeCastle, fromBase64, toBase64 } from "../../src/game/castle";
import { AUTOSAVE_KEY, slotKey } from "../../src/game/free";
import { SAVE_KEY, loadProfile, parseProfile, serializeProfile } from "../../src/game/save";
import { defaultProfile } from "../../src/game/state";
import { BUCKET_CAPACITY, CASTLE_MAX } from "../../src/game/tables";
import { installStorage, installToki, setup } from "./fakes";

describe("saving progress", () => {
  it("starts fresh with nothing saved, or with garbage", () => {
    const s = installStorage();
    expect(loadProfile()).toEqual(defaultProfile());
    s.setItem(SAVE_KEY, "{not json");
    expect(loadProfile()).toEqual(defaultProfile());
    s.setItem(SAVE_KEY, JSON.stringify({ v: 1, profile: 42 }));
    expect(loadProfile()).toEqual(defaultProfile());
  });

  it("keeps what is good and mends the rest", () => {
    const p = parseProfile({
      shells: 120.7, owned: ["tool:trench", 5, "flag:sun"], stars: { three_towers: 9, x: -2 }, treasures: { scallop: 2, nonsense: 4, pearl: -1 },
      bottles: [3, 3, 11, "2", 0], best: { score: 500, tides: "x" }, flag: "sun", crabShell: "crown",
      settings: { lang: "de", quality: "ultra", sound: 3, crab: false }, stats: { dug: 12, bad: "x" }, seen: ["crab.tut.scoop", 1],
    });
    expect(p.shells).toBe(120);
    expect(p.owned).toContain("tool:scoop"); // starters always there
    expect(p.owned).toContain("tool:trench");
    expect(p.owned).not.toContain(5 as unknown as string);
    expect(p.stars).toEqual({ three_towers: 3, x: 0 });
    expect(p.treasures).toEqual({ scallop: 2 });
    expect(p.bottles).toEqual([0, 3]);
    expect(p.best).toEqual({ score: 500, tides: 0, tallest: 0 });
    expect(p.flag).toBe("sun");
    expect(p.crabShell).toBe("spiral"); // not owned
    expect(p.settings).toMatchObject({ lang: "de", quality: "auto", sound: 1, crab: false, haptics: true });
    // Saves from before 2.0.2 have no battery saver: it starts off; a saved one is kept.
    expect(p.settings.saver).toBe(false);
    expect(parseProfile({ settings: { saver: true } }).settings.saver).toBe(true);
    expect(parseProfile({ settings: { saver: "yes" } }).settings.saver).toBe(false);
    expect(p.stats).toEqual({ dug: 12 });
    expect(p.seen).toEqual(["crab.tut.scoop"]);
  });

  it("round-trips and stays small", () => {
    const p = defaultProfile();
    p.shells = 77;
    p.stats.dug = 1234;
    const text = serializeProfile(p);
    expect(parseProfile(JSON.parse(text).profile)).toEqual(p);
    expect(text.length).toBeLessThan(2000);
  });

  it("writes a moment after a change, and at once on pagehide", () => {
    vi.useFakeTimers();
    const handlers: Record<string, (() => void)[]> = {};
    (globalThis as unknown as { addEventListener: unknown }).addEventListener = (n: string, f: () => void) => { (handlers[n] ??= []).push(f); };
    try {
      const s = setup();
      installToki();
      const game = createGame({ sim: s.sim, bus: s.bus, renderer: s.renderer });
      s.storage.removeItem(SAVE_KEY);
      game.state.profile.shells = 50;
      game.act.buy("mold:door");
      expect(s.storage.getItem(SAVE_KEY)).toBeNull();
      vi.advanceTimersByTime(2000);
      expect(JSON.parse(s.storage.getItem(SAVE_KEY)!).profile.owned).toContain("mold:door");
      game.act.setSetting("music", 0.2);
      for (const f of handlers.pagehide ?? []) f();
      expect(JSON.parse(s.storage.getItem(SAVE_KEY)!).profile.settings.music).toBe(0.2);
    } finally {
      vi.useRealTimers();
      delete (globalThis as unknown as { addEventListener?: unknown }).addEventListener;
    }
  });
});

describe("castles as text", () => {
  it("base64 round-trips any bytes", () => {
    for (const n of [0, 1, 2, 3, 4, 5, 255, 1000]) {
      const b = new Uint8Array(n).map((_, i) => (i * 37 + n) & 255);
      expect(fromBase64(toBase64(b))).toEqual(b);
    }
  });

  it("encodes and decodes a castle with its header", () => {
    const data = new TextEncoder().encode("sand ".repeat(2000));
    const text = encodeCastle({ beach: "moonlit", timeOfDay: 0.25, name: "Fort Möwe", data });
    expect(text.startsWith("LT1")).toBe(true);
    expect(text.length).toBeLessThan(data.length); // squeezed
    const c = decodeCastle(text);
    expect(c.beach).toBe("moonlit");
    expect(c.timeOfDay).toBeCloseTo(0.25);
    expect(c.name).toBe("Fort Möwe");
    expect(c.data).toEqual(data);
    expect(decodeCastle(encodeCastle({ beach: "dunes", timeOfDay: null, name: "", data: new Uint8Array([1, 2, 3]) })).timeOfDay).toBeNull();
  });

  it("refuses politely when too big, and throws on garbage", () => {
    const noise = new Uint8Array(90_000).map(() => (Math.random() * 256) | 0);
    expect(() => encodeCastle({ beach: "dunes", timeOfDay: null, name: "x", data: noise })).toThrowError(expect.objectContaining({ code: "too_big" }));
    expect(CASTLE_MAX).toBe(100_000);
    expect(() => decodeCastle("hello")).toThrow();
    expect(() => decodeCastle("LT1!!!!")).toThrow();
    expect(() => decodeCastle("LT1" + toBase64(new Uint8Array([9, 0, 0, 0, 0])))).toThrow();
  });
});

describe("free build", () => {
  it("saves to slots with a picture and loads them back", async () => {
    const s = setup();
    installToki();
    const game = createGame({ sim: s.sim, bus: s.bus, renderer: s.renderer });
    game.act.startFree("dunes");
    expect(game.state.mode).toBe("free");
    expect(game.state.bucket.endless).toBe(true);
    game.act.setMold("bucket");
    s.bus.emit("input:tap", { x: 0, y: 0.3, z: -2, thing: null });
    const built = s.sim.built;
    await game.act.saveSlot(2, "  My keep  ");
    const slot = game.slots().find((x) => x.n === 2)!;
    expect(slot.name).toBe("My keep");
    expect(slot.beach).toBe("dunes");
    expect(slot.picture.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(s.storage.getItem(slotKey(2))!.length).toBeLessThan(80_000);
    expect(game.slots().filter((x) => x.name === null).length).toBe(5);
    game.act.clearBeach();
    expect(s.sim.built).toBe(0);
    game.act.startFree("dunes", 2);
    expect(s.sim.built).toBeCloseTo(built);
    expect(game.state.free?.slot).toBe(2);
    game.act.deleteSlot(2);
    expect(game.slots()[1].name).toBeNull();
  });

  it("autosaves so closing the tab loses nothing", () => {
    const s = setup();
    installToki();
    let game = createGame({ sim: s.sim, bus: s.bus, renderer: s.renderer });
    game.act.startFree("dunes");
    game.act.setTimeOfDay(0.8);
    game.act.setMold("bucket");
    s.bus.emit("input:tap", { x: 0, y: 0.3, z: -2, thing: null });
    for (let i = 0; i < 30 * 20; i++) game.update(1 / 30);
    expect(s.storage.getItem(AUTOSAVE_KEY)).toBeTruthy();
    const built = s.sim.built;
    // A new page: the same beach comes back.
    s.sim.reset("dunes");
    game = createGame({ sim: s.sim, bus: s.bus, renderer: s.renderer });
    game.act.startFree("dunes");
    expect(s.sim.built).toBeCloseTo(built);
    expect(game.state.free?.timeOfDay).toBeCloseTo(0.8);
  });

  it("waits for a quiet moment before the timed autosave, but not forever", () => {
    const handlers: Record<string, ((e: unknown) => void)[]> = {};
    (globalThis as unknown as { addEventListener: unknown }).addEventListener = (n: string, f: (e: unknown) => void) => { (handlers[n] ??= []).push(f); };
    const fire = (n: string, e: unknown = {}) => { for (const f of handlers[n] ?? []) f(e); };
    const run = (sec: number, game: { update(dt: number): void }) => { for (let i = 0; i < Math.round(sec * 30); i++) game.update(1 / 30); };
    try {
      const s = setup();
      installToki();
      const game = createGame({ sim: s.sim, bus: s.bus, renderer: s.renderer });
      game.act.startFree("dunes");
      s.storage.removeItem(AUTOSAVE_KEY);
      // A long stroke: nothing is written while the finger is down.
      s.bus.emit("input:down", { x: 0, y: 0, z: -2, thing: null });
      run(20, game);
      expect(s.storage.getItem(AUTOSAVE_KEY)).toBeNull();
      s.bus.emit("input:up", {});
      run(0.5, game);
      expect(s.storage.getItem(AUTOSAVE_KEY)).toBeNull();
      run(0.7, game);
      expect(s.storage.getItem(AUTOSAVE_KEY)).toBeTruthy();
      // Turning the camera with a held finger counts as busy too, until the upper limit.
      s.storage.removeItem(AUTOSAVE_KEY);
      game.act.setTimeOfDay(0.3);
      fire("pointerdown", { pointerId: 4 });
      run(40, game);
      expect(s.storage.getItem(AUTOSAVE_KEY)).toBeNull();
      run(21, game);
      expect(s.storage.getItem(AUTOSAVE_KEY)).toBeTruthy();
      fire("pointerup", { pointerId: 4 });
    } finally {
      delete (globalThis as unknown as { addEventListener?: unknown }).addEventListener;
    }
  });

  it("lets a tide in on request, and endless sand can be turned off", () => {
    const s = setup();
    installToki();
    const game = createGame({ sim: s.sim, bus: s.bus, renderer: s.renderer });
    game.act.startFree("dunes");
    game.act.inviteTide(0.6);
    for (let i = 0; i < 30 * 30; i++) game.update(1 / 30);
    expect(s.sim.waves.length).toBeGreaterThan(2);
    expect(game.state.phase).toBe("idle");
    game.act.setEndlessSand(false);
    expect(game.state.bucket.endless).toBe(false);
    expect(game.state.bucket.capacity).toBe(BUCKET_CAPACITY[0]);
  });
});

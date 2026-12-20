import { describe, expect, it } from "vitest";
import { createGame } from "../../src/game";
import { GUIDE } from "../../src/game/crab";
import { installToki, run, setup } from "./fakes";

describe("the crab's notes", () => {
  it("walks a new player through scoop, pour, pat, mold, flag and bell, once", () => {
    const s = setup();
    const toki = installToki();
    const game = createGame({ sim: s.sim, bus: s.bus, renderer: s.renderer });
    const { bus } = s;
    game.act.startTide("dunes");
    const notes: string[] = [];
    const seenNote = () => { const k = game.state.note?.key; if (k && notes[notes.length - 1] !== k) notes.push(k); };
    seenNote();
    const brush = (tool: "scoop" | "pour" | "pat", z: number) => {
      game.act.setTool(tool);
      bus.emit("input:down", { x: 0, y: 0, z, thing: null });
      for (let i = 0; i < 60; i++) { game.update(1 / 30); seenNote(); }
      bus.emit("input:up", {});
      game.update(1 / 30); seenNote();
    };
    brush("scoop", 2);
    brush("pour", -2);
    brush("pat", -2);
    game.act.setMold("bucket");
    bus.emit("input:tap", { x: 0.5, y: 0, z: -2, thing: null });
    game.update(1 / 30); seenNote();
    game.act.setThing("flag");
    bus.emit("input:tap", { x: 0, y: 0, z: -2.5, thing: null });
    game.update(1 / 30); seenNote();
    game.act.ringBell();
    game.update(1 / 30); seenNote();
    expect(notes).toEqual([...GUIDE.map((g) => g.key), "crab.tut.done"]);
    // The old step-by-step notes no longer send a stats moment of their own (the first castle's steps do).

    // A second run: no guide.
    game.act.startTide("dunes");
    run(game, 1);
    expect(game.state.note?.key ?? "").not.toMatch(/^crab\.tut\./);
  });

  it("shows a tip once and takes it back by itself", () => {
    const s = setup();
    installToki();
    const game = createGame({ sim: s.sim, bus: s.bus, renderer: s.renderer });
    // The digging tip comes at a random time: have it seen already, so only the bucket tip is in play.
    game.state.profile.seen.push("crab.tut.done", "crab.tip.dig");
    game.act.startTide("dunes");
    game.act.setTool("pour");
    game.state.bucket.litres = 0;
    s.bus.emit("input:down", { x: 0, y: 0, z: -2, thing: null });
    game.update(1 / 30);
    s.bus.emit("input:up", {});
    expect(game.state.note?.key).toBe("crab.tip.bucketEmpty");
    run(game, 20);
    expect(game.state.note).toBeNull();
    run(game, 45);
    s.bus.emit("input:down", { x: 0, y: 0, z: -2, thing: null });
    game.update(1 / 30);
    s.bus.emit("input:up", {});
    expect(game.state.note).toBeNull();
    expect(game.state.profile.seen).toContain("crab.tip.bucketEmpty");
  });

  it("cheers after a survived tide and teaches a lesson after a bad one", () => {
    const s = setup();
    installToki();
    const game = createGame({ sim: s.sim, bus: s.bus, renderer: s.renderer });
    game.state.profile.seen.push("crab.tut.done");
    const moods: string[] = [];
    s.bus.on("game:crab", (e) => { if (e.mood) moods.push(e.mood); });
    game.act.startTide("dunes");
    game.act.setThing("flag");
    s.bus.emit("input:tap", { x: 0, y: 0, z: -3, thing: null });
    s.sim.built = 0.1;
    game.act.ringBell();
    s.sim.built = 0.01; // the sea takes 90 %
    for (let i = 0; i < 30 * 200 && game.state.phase !== "result"; i++) game.update(1 / 30);
    expect(moods).toContain("cheer");
    expect(game.state.tide?.last?.lost).toBeGreaterThan(0.6);
    expect(game.state.note?.key).toBe("crab.tip.moat");
  });
});

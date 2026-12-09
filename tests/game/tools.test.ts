import { beforeEach, describe, expect, it } from "vitest";
import type { Bus } from "../../src/core/bus";
import type { Events, Game } from "../../src/core/contracts";
import { createGame } from "../../src/game";
import { BRUSH_FEEL, TOY_LITRE } from "../../src/game/tables";
import { installToki, run, setup, type FakeRenderer, type FakeSim } from "./fakes";

let game: Game, sim: FakeSim, bus: Bus, renderer: FakeRenderer;

beforeEach(() => {
  const s = setup();
  installToki();
  sim = s.sim; bus = s.bus; renderer = s.renderer;
  game = createGame({ sim, bus, renderer });
});

const down = (x: number, z: number, thing: number | null = null) => bus.emit("input:down", { x, y: 0.3, z, thing });
const up = () => bus.emit("input:up", {});
const tap = (x: number, z: number, thing: number | null = null) => bus.emit("input:tap", { x, y: 0.3, z, thing });

describe("tools and strokes", () => {
  it("does nothing on the title screen", () => {
    const strokes: unknown[] = [];
    bus.on("game:stroke", (e) => strokes.push(e));
    down(0, 0); run(game, 0.5); up();
    expect(strokes.length).toBe(0);
    expect(renderer.cursor?.kind).toBe("none");
  });

  it("brushes every frame while held, also holding still, and fills the bucket", () => {
    game.act.startTide("dunes");
    game.act.setTool("scoop");
    const strokes: Events["game:stroke"][] = [];
    let ends = 0;
    bus.on("game:stroke", (e) => strokes.push(e));
    bus.on("game:strokeEnd", () => ends++);
    const before = game.state.bucket.litres;
    down(0, 1);
    run(game, 1);
    up();
    expect(strokes.length).toBeGreaterThanOrEqual(29);
    expect(strokes.every((s) => s.kind === "scoop" && s.amount > 0)).toBe(true);
    expect(strokes[strokes.length - 1].speed).toBe(0);
    expect(ends).toBe(1);
    expect(game.state.bucket.litres).toBeGreaterThan(before);
    expect(game.state.canUndo).toBe(true);
    expect(game.state.profile.stats.dug).toBeGreaterThan(0);
  });

  it("follows the radius table and the size setting", () => {
    game.act.startTide("dunes");
    game.act.setTool("pat");
    game.act.setBrushSize(0);
    expect(renderer.cursor).toMatchObject({ kind: "brush", radius: BRUSH_FEEL.pat.rMin, ok: true });
    game.act.setBrushSize(1);
    expect(renderer.cursor!.radius).toBeCloseTo(BRUSH_FEEL.pat.rMax);
  });

  it("pours from the bucket, refuses with an empty bucket", () => {
    game.act.startTide("dunes");
    game.act.setTool("pour");
    const start = game.state.bucket.litres;
    down(0, -2); run(game, 0.5); up();
    expect(game.state.bucket.litres).toBeLessThan(start);
    game.state.bucket.litres = 0;
    const denied: string[] = [];
    bus.on("game:denied", (e) => denied.push(e.why));
    down(0, -2); run(game, 0.5); up();
    expect(denied).toEqual(["sand"]);
  });

  it("presses molds on tap, using sand, with the ghost cursor right", () => {
    game.act.startTide("dunes");
    game.act.setMold("bucket");
    game.act.setMoldScale(1.2);
    game.act.rotate(0.5);
    expect(game.state.tool).toBe("mold");
    expect(renderer.cursor).toMatchObject({ kind: "mold", mold: "bucket", scale: 1.2, rot: 0.5, ok: true });
    const stamps: Events["game:stamp"][] = [];
    bus.on("game:stamp", (e) => stamps.push(e));
    const before = game.state.bucket.litres;
    tap(0, -2);
    expect(stamps[0].ok).toBe(true);
    expect(game.state.bucket.litres).toBeCloseTo(before - (0.004 * 1.2 ** 3) / TOY_LITRE, 3);
    expect(game.state.profile.stats.stamps).toBe(1);
    expect(game.state.profile.milestonesDone).toContain("first_mold");
    expect(game.state.profile.owned).toContain("tool:smooth");
    // No ghost over the tower just pressed, until the pointer has left it.
    expect(renderer.cursor?.kind).toBe("none");
    // The pointer now meets the top of the new tower, a little towards the camera: still no ghost.
    bus.emit("input:hover", { x: 0, y: 0.3, z: -2.25 });
    expect(renderer.cursor?.kind).toBe("none");
    bus.emit("input:hover", { x: 0.02, y: 0.3, z: -2.24 });
    expect(renderer.cursor?.kind).toBe("none");
    bus.emit("input:hover", { x: 1, y: 0.3, z: -2 });
    expect(renderer.cursor?.kind).toBe("mold");
    // Not enough sand: the ghost turns red and the stamp is refused.
    game.state.bucket.litres = 0.2;
    game.act.setMoldScale(1.2);
    bus.emit("input:hover", { x: 0, y: 0.3, z: -2 });
    expect(renderer.cursor?.ok).toBe(false);
    tap(0, -2);
    expect(stamps[1].ok).toBe(false);
  });

  it("undo gives the bucket back what the stroke took", () => {
    game.act.startTide("dunes");
    game.act.setMold("bucket");
    const before = game.state.bucket.litres;
    tap(0, -2);
    expect(game.state.bucket.litres).toBeLessThan(before);
    game.act.undo();
    expect(game.state.bucket.litres).toBeCloseTo(before);
    game.act.redo();
    expect(game.state.bucket.litres).toBeLessThan(before);
  });

  it("places things from stock, the hand moves and takes them back", () => {
    game.act.startTide("dunes");
    game.act.setThing("flag");
    tap(1, -2);
    const flag = sim.things.find((t) => t.kind === "flag")!;
    expect(game.state.stock.flag).toBe(0);
    const denied: string[] = [];
    bus.on("game:denied", (e) => denied.push(e.why));
    tap(1.5, -2);
    expect(denied).toContain("stock");
    game.act.setTool("hand");
    down(1, -2, flag.id);
    bus.emit("input:move", { x: 1.4, y: 0.3, z: -2.2, dirX: 1, dirZ: 0, speed: 1 });
    up();
    expect(sim.thing(flag.id)!.x).toBeCloseTo(1.4);
    tap(1.4, -2.2, flag.id);
    expect(sim.thing(flag.id)).toBeUndefined();
    expect(game.state.stock.flag).toBe(1);
  });

  it("refuses tools that are not on the rack", () => {
    game.act.startTide("dunes");
    const denied: string[] = [];
    bus.on("game:denied", (e) => denied.push(e.why));
    game.act.setTool("finger");
    expect(game.state.tool).not.toBe("finger");
    expect(denied).toEqual(["locked"]);
  });

  it("buzzes on a stamp when haptics are on", () => {
    const buzz: unknown[] = [];
    Object.defineProperty(globalThis, "navigator", { value: { vibrate: (p: unknown) => buzz.push(p) }, configurable: true });
    game.act.startTide("dunes");
    game.act.setMold("bucket");
    tap(0, -2);
    expect(buzz.length).toBe(1);
    game.act.setSetting("haptics", false);
    tap(0.5, -2);
    expect(buzz.length).toBe(1);
  });

  it("buzzes when a thing goes down or comes up, and knocks softly while patting", () => {
    const buzz: unknown[] = [];
    Object.defineProperty(globalThis, "navigator", { value: { vibrate: (p: unknown) => buzz.push(p) }, configurable: true });
    game.act.startTide("dunes");
    game.act.setThing("flag");
    tap(1, -2);
    expect(buzz).toEqual([22]);
    const flag = sim.things.find((t) => t.kind === "flag")!;
    game.act.setTool("hand");
    tap(1, -2, flag.id);
    expect(buzz).toEqual([22, 8]);
    buzz.length = 0;
    game.act.setTool("pat");
    down(0, -1); run(game, 1); up();
    // About three small knocks a second: felt, never a buzzing hand.
    expect(buzz.length).toBeGreaterThanOrEqual(2);
    expect(buzz.length).toBeLessThanOrEqual(5);
    expect(buzz.every((b) => b === 6)).toBe(true);
  });
});

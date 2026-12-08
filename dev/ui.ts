// The interface harness: the real src/ui over a mock game and a painted stand-in beach.
// Open /dev/ui.html?s=<scenario>&lang=de&left=1&gallery=login|off&fall=2&fresh=1
// Scenarios: title, beaches-tide, beaches-free, build, flag, surge, result, result-fell, over, over-best,
// challenges, challenge, challenge-over, free, free-panel, photo, gallery, gallery-friends, visit, share,
// shop, lost, bottle, logbook, settings, pause, treasure, toasts, denied, daily.
import { createBus } from "../src/core/bus";
import { setLang } from "../src/core/i18n";
import { createUi } from "../src/ui";
import { createMockGame } from "./ui.mock-game";
import { createMockRenderer } from "./ui.mock-renderer";
import "./ui.mock-texts";

const q = new URLSearchParams(location.search);
const scenario = q.get("s") ?? "title";

const canvas = document.getElementById("stage") as HTMLCanvasElement;
const root = document.getElementById("ui") as HTMLElement;
const bus = createBus();
const renderer = createMockRenderer(canvas, bus);
const game = createMockGame(bus, {
  gallery: (q.get("gallery") as "ready" | "login" | "off") ?? "ready",
  fallAt: q.has("fall") ? Number(q.get("fall")) : 3,
  fresh: q.has("fresh"),
});
if (q.get("lang") === "de") { game.state.profile.settings.lang = "de"; setLang("de"); }
if (q.has("left")) game.state.profile.settings.leftHanded = true;

const ui = createUi(root, { game, bus, renderer });
const dev = (ui as unknown as { dev: { open(name: string, arg?: unknown): void } }).dev;

bus.on("ui:sound", (e) => { if (q.has("log")) console.info("[sound]", e.kind); });

const s = game.state;
const tick = () => game.act.setBrushSize(s.brushSize);
const run = (secs: number) => { for (let t = 0; t < secs; t += 0.05) game.update(0.05); };

const later = (ms: number, fn: () => void) => setTimeout(fn, ms);

switch (scenario) {
  case "beaches-tide": dev.open("beaches", "tide"); break;
  case "beaches-free": dev.open("beaches", "free"); break;
  case "challenges": dev.open("challenges"); break;
  case "gallery": dev.open("gallery"); break;
  case "gallery-friends": dev.open("gallery", "friends"); break;
  case "shop": dev.open("shop"); break;
  case "lost": dev.open("lost"); break;
  case "bottle": dev.open("lost", { bottle: 0 }); break;
  case "logbook": dev.open("logbook"); break;
  case "settings": dev.open("settings"); break;
  case "daily": game.act.startDaily(); break;
  case "build": game.act.startTide("dunes"); run(40); break;
  case "flag":
    game.act.startTide("dunes"); run(80);
    s.tide!.flagPlaced = true; s.note = null; s.bucket.litres = 13.5; s.bucket.moist = 0.55; s.canUndo = true; s.tool = "mold"; tick();
    break;
  case "surge":
    game.act.startTide("dunes"); s.tide!.flagPlaced = true; s.note = null; game.act.ringBell(); run(4); break;
  case "result": case "result-fell":
    game.act.startTide("dunes");
    if (scenario === "result-fell") { s.tide!.number = 3; }
    s.tide!.flagPlaced = true; s.note = null; game.act.ringBell(); run(15); break;
  case "over": case "over-best":
    game.act.startTide("dunes"); s.tide!.number = 3; s.tide!.flagPlaced = true; s.note = null; game.act.ringBell(); run(15);
    if (scenario === "over-best") s.tide!.score = 2650;
    game.act.endRun(); break;
  case "challenge": game.act.startChallenge("tall60"); s.tide!.flagPlaced = true; tick(); break;
  case "challenge-over": game.act.startChallenge("tall60"); game.act.endRun(); break;
  case "free": game.act.startFree("lagoon"); break;
  case "free-panel": game.act.startFree("lagoon"); later(50, () => dev.open("free")); break;
  case "photo": game.act.startFree("lagoon"); later(50, () => dev.open("free")); later(400, () => (ui as unknown as { dev: { photo(on: boolean): void } }).dev.photo(true)); break;
  case "visit": game.act.visit({ id: "new-3", name: "Wet Feet Manor", by: "Jonas K.", picture: "", remixOf: "new-1", at: new Date().toISOString(), mine: false, beach: "dunes" }); break;
  case "share": game.act.startFree("dunes"); later(100, () => dev.open("share")); break;
  case "pause": game.act.startTide("dunes"); run(10); game.act.pause(true); break;
  case "treasure":
    game.act.startTide("dunes"); run(20); s.note = null; s.tide!.flagPlaced = true; tick();
    later(300, () => bus.emit("game:found", { kind: "golden_whistle", variant: 0, x: 1, y: 0.3, z: 2, first: true, shells: 60 }));
    break;
  case "toasts":
    game.act.startTide("dunes"); run(20); s.note = null; tick();
    later(200, () => bus.emit("game:unlock", { items: ["tool:drip"], milestone: "walls" }));
    later(500, () => bus.emit("game:shells", { delta: 40, total: s.profile.shells + 40 }));
    break;
  case "denied":
    game.act.startTide("dunes"); run(20); s.note = null; s.tool = "pour"; tick();
    later(300, () => bus.emit("game:denied", { why: "sand" }));
    break;
  default: break;
}

let last = performance.now();
const frame = (now: number) => {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!q.has("freeze")) game.update(dt);
  else game.update(0);
  ui.update(dt);
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
(window as unknown as Record<string, unknown>).lowtide = { bus, game, renderer, ui };

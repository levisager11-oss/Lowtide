// Lowtide: puts the modules together and runs the frame loop.
import { createBus } from "./core/bus";
import { createSim } from "./sim";
import { createRenderer } from "./render";
import { createGame } from "./game";
import { createUi } from "./ui";
import { createAudio } from "./audio";

const canvas = document.getElementById("stage") as HTMLCanvasElement;
const root = document.getElementById("ui") as HTMLElement;

const bus = createBus();
const sim = createSim(bus);
const renderer = createRenderer(canvas, sim, bus);
const game = createGame({ sim, bus, renderer });
const audio = createAudio({ bus, sim });
const ui = createUi(root, { game, bus, renderer });

const unlock = () => audio.unlock();
window.addEventListener("pointerdown", unlock, { once: true, capture: true });
window.addEventListener("keydown", unlock, { once: true, capture: true });
window.addEventListener("resize", () => renderer.resize());
document.addEventListener("visibilitychange", () => audio.suspend(document.hidden));

let last = performance.now();
// Behind the pause board nothing happens that needs every frame: drawing a third of them keeps
// phones cool and batteries full. The time held back is handed on, so the sea moves at its pace.
let held = 0, heldDt = 0;
function frame(now: number) {
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
  last = now;
  game.update(dt);
  const idle = game.state.paused;
  heldDt += dt;
  if (!idle || ++held >= 3) {
    renderer.frame(Math.min(heldDt, 0.1), idle);
    held = 0; heldDt = 0;
  }
  audio.update(dt);
  ui.update(dt);
  requestAnimationFrame(frame);
}
// Recording mode for promo videos (?record=1, see record.ts) draws the frames itself; players never load it.
if (new URLSearchParams(location.search).get("record") === "1") void import("./record").then((m) => m.film({ bus, sim, renderer, canvas }));
else requestAnimationFrame(frame);

// For tests and tinkering in the console.
(window as unknown as Record<string, unknown>).lowtide = { bus, sim, renderer, game, audio };

// Lowtide: puts the modules together and runs the frame loop.
//
// The start is spread over a few steps so the page never sits blank: the splash in index.html shows
// at once; the hut's textures are painted in a worker and the title's fonts fetched while the beach
// is built; the shaders of the first picture start compiling before the interface is made; then the
// title arrives and the splash fades away.
import { createBus } from "./core/bus";
import { createSim } from "./sim";
import { createRenderer } from "./render";
import { createCadence } from "./render/cadence";
import { createGame } from "./game";
import { createUi } from "./ui";
import { installTextures } from "./ui/textures";
import { createAudio } from "./audio";

const canvas = document.getElementById("stage") as HTMLCanvasElement;
const root = document.getElementById("ui") as HTMLElement;
const splash = document.getElementById("splash");

/** Lets the browser handle input and paint between two steps of the start. */
const breathe = () => new Promise<void>((r) => { const ch = new MessageChannel(); ch.port1.onmessage = () => r(); ch.port2.postMessage(0); });
/** Resolves once the next picture is on the screen (the splash, at the start). */
const painted = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
const atMost = (p: Promise<unknown>, ms: number) => Promise.race([p.catch(() => undefined), new Promise<void>((r) => setTimeout(r, ms))]);

/** The faces the title is written in, fetched while the beach is built (not once it shows). */
function loadFonts(): Promise<unknown> {
  const fonts = document.fonts as FontFaceSet | undefined;
  if (!fonts?.load) return Promise.resolve();
  const sample = "LOWTIDE Lowtide ÄÖÜäöü";
  return Promise.all(['700 16px "Stardos Stencil"', '400 16px "Caveat Brush"', '400 16px "Patrick Hand"', "400 16px Nunito", "800 16px Nunito"]
    .map((f) => fonts.load(f, sample).catch(() => null)));
}

async function start(): Promise<void> {
  const textures = installTextures();
  const fonts = loadFonts();
  await painted();

  const bus = createBus();
  const sim = createSim(bus);
  const renderer = createRenderer(canvas, sim, bus);
  await breathe();
  const game = createGame({ sim, bus, renderer });
  const audio = createAudio({ bus, sim });
  const warm = renderer.warmUp?.() ?? Promise.resolve();
  await breathe();
  // The title shows when its textures and fonts are in (no plain boards, no swapped letters) and
  // its shaders are ready; never later than a few seconds whatever keeps one of them.
  await Promise.all([atMost(textures, 8000), atMost(fonts, 2500), warm]);
  const ui = createUi(root, { game, bus, renderer });

  const unlock = () => audio.unlock();
  window.addEventListener("pointerdown", unlock, { once: true, capture: true });
  window.addEventListener("keydown", unlock, { once: true, capture: true });
  window.addEventListener("resize", () => renderer.resize());
  document.addEventListener("visibilitychange", () => audio.suspend(document.hidden));

  // Pictures are drawn at the pace render/cadence.ts sets: every frame in play (at most about 60 a
  // second), 30 a second on the title and 20 behind the pause board. The game runs every frame, and
  // the time a held picture skipped is handed on, so the sea moves at its pace.
  const cadence = createCadence();
  let last = performance.now(), heldDt = 0;
  function frame(now: number) {
    const ms = now - last;
    last = now;
    const dt = Math.min(0.05, Math.max(0.001, ms / 1000));
    game.update(dt);
    const s = game.state;
    const fps = s.paused ? 20 : s.screen === "title" ? 30 : 60;
    heldDt += dt;
    if (cadence.tick(ms, fps)) {
      // Behind the pause board the pace says nothing about the device; on the title it is judged
      // against the 30 a second it aims for.
      renderer.frame(Math.min(heldDt, 0.1), s.paused, fps);
      heldDt = 0;
    }
    audio.update(dt);
    ui.update(dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame((now) => {
    last = now - 16;
    frame(now);
    // The first picture is in: the splash makes way.
    if (splash) {
      splash.classList.add("is-gone");
      setTimeout(() => splash.remove(), 700);
    }
  });

  // For tests and tinkering in the console.
  (window as unknown as Record<string, unknown>).lowtide = { bus, sim, renderer, game, audio };
}

start().catch((err) => {
  console.error("[lowtide] start", err);
  splash?.classList.add("is-stuck");
});

// Lowtide: puts the modules together and runs the frame loop.
//
// The start is spread over a few steps so the page never sits blank: the splash in index.html shows
// at once; the hut's textures are painted in a worker and the title's fonts fetched while the beach
// is built; the shaders of the first picture start compiling before the interface is made; then the
// title arrives and the splash fades away.
import { recording } from "./seed";
import { createBus } from "./core/bus";
import { createSim } from "./sim";
import { createRenderer } from "./render";
import { createCadence, pictureRate } from "./render/cadence";
import { createGame } from "./game";
import { createUi } from "./ui";
import { installTextures } from "./ui/textures";
import { createAudio } from "./audio";

const canvas = document.getElementById("stage") as HTMLCanvasElement;
const root = document.getElementById("ui") as HTMLElement;
const splash = document.getElementById("splash");
/** Milliseconds without a touch before a still beach is drawn 30 times a second. */
const STILL_AFTER = 4000;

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

  // For tests and tinkering in the console.
  (window as unknown as Record<string, unknown>).lowtide = { bus, sim, renderer, game, audio };

  // Recording mode for promo videos (?record=1, see record.ts) draws the frames itself, with no
  // splash and no interface; players never load it.
  if (recording) {
    splash?.remove();
    const m = await import("./record");
    m.film({ bus, sim, renderer, canvas });
    return;
  }

  // Pictures are drawn at the pace render/cadence.ts sets: every frame in play (on a phone at most
  // about 60 a second), 30 a second on the title, while the beach lies still at low tide with nobody
  // touching it and with the battery saver on, 20 behind the pause board. The game runs every frame,
  // and the time a held picture skipped is handed on, so the sea moves at its pace.
  const cadence = createCadence();
  const phone = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  let lastInput = performance.now();
  const touched = () => { lastInput = performance.now(); };
  for (const ev of ["pointerdown", "pointermove", "wheel", "keydown"]) window.addEventListener(ev, touched, { capture: true, passive: true });
  let last = performance.now(), heldDt = 0;
  function frame(now: number) {
    const ms = now - last;
    last = now;
    const dt = Math.min(0.05, Math.max(0.001, ms / 1000));
    game.update(dt);
    const s = game.state;
    // Still: building (or free building) with the plot's water at rest (a wave that lands wakes
    // it), and no finger or mouse on the game for a few seconds. The first touch brings 60 back.
    const still = s.screen === "play" && (s.phase === "build" || s.phase === "idle") && now - lastInput > STILL_AFTER && !sim.waterActive;
    const fps = pictureRate({ paused: s.paused, title: s.screen === "title", still, saver: s.profile.settings.saver, phone });
    heldDt += dt;
    if (cadence.tick(ms, fps)) {
      // Behind the pause board the pace says nothing about the device; at 30 a second it is judged
      // against that.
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

}

start().catch((err) => {
  console.error("[lowtide] start", err);
  splash?.classList.add("is-stuck");
});

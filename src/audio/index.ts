// Lowtide's sound, made live with the Web Audio API (no audio files). This file only owns the
// AudioContext and the browser's rules around it; the sound itself is built in engine.ts and the
// files next to it, one per family of sounds. Nothing here ever throws into the game.
import type { Bus } from "../core/bus";
import type { BeachId } from "../core/catalog";
import type { AudioEngine, Sim } from "../core/contracts";
import { createEngine, type Engine } from "./engine";

export function createAudio(deps: { bus: Bus; sim: Sim }): AudioEngine {
  const { bus, sim } = deps;
  let ctx: AudioContext | null = null;
  let engine: Engine | null = null;
  let sound = 0.8, music = 0.5;
  let beach: BeachId | null = null;
  let hidden = false;
  let broken = false;
  let warned = false;

  const warn = (what: string, err: unknown) => {
    if (warned) return;
    warned = true;
    console.warn("[audio]", what, err);
  };

  /** Run the context only when something can be heard and the page is showing. */
  function applyRunState() {
    if (!ctx) return;
    const want = !hidden && (sound > 0.002 || music > 0.002);
    try {
      if (want && ctx.state !== "running") {
        ctx.resume().then(() => engine?.resync(), () => { /* needs another tap */ });
      } else if (!want && ctx.state === "running") {
        ctx.suspend().catch(() => { /* ignore */ });
      }
    } catch (err) { warn("state", err); }
  }

  // Settings and the beach can arrive before the first tap: remember them.
  bus.on("game:settings", (s) => {
    sound = s.sound; music = s.music;
    try { engine?.setVolumes(sound, music); } catch (err) { warn("volumes", err); }
    applyRunState();
  });
  bus.on("game:screen", (e) => {
    beach = e.beach;
    try { engine?.setBeach(e.beach); } catch (err) { warn("beach", err); }
  });

  // Phones may stop the context (a call, the lock screen); a later tap starts it again.
  const nudge = () => { if (ctx && ctx.state !== "running") applyRunState(); };

  return {
    unlock() {
      if (broken) return;
      try {
        if (!ctx) {
          const C: typeof AudioContext | undefined =
            (globalThis as { AudioContext?: typeof AudioContext }).AudioContext ??
            (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (!C) { broken = true; return; }
          ctx = new C({ latencyHint: "interactive" });
          engine = createEngine(ctx, ctx.destination, bus, sim);
          engine.setVolumes(sound, music);
          if (beach) engine.setBeach(beach);
          for (const ev of ["pointerdown", "pointerup", "touchend", "keydown"]) {
            window.addEventListener(ev, nudge, { capture: true, passive: true });
          }
        }
        applyRunState();
      } catch (err) {
        broken = true;
        warn("unlock", err);
      }
    },
    setVolumes(s, m) {
      sound = Math.max(0, Math.min(1, s));
      music = Math.max(0, Math.min(1, m));
      try { engine?.setVolumes(sound, music); } catch (err) { warn("volumes", err); }
      applyRunState();
    },
    setBeach(b) {
      beach = b;
      try { engine?.setBeach(b); } catch (err) { warn("beach", err); }
    },
    update(dt) {
      if (!engine || !ctx || hidden || ctx.state !== "running") return;
      try { engine.update(dt); } catch (err) { warn("update", err); }
    },
    suspend(on) {
      hidden = on;
      applyRunState();
    },
  };
}

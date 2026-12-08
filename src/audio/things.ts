// One-shots that happen on the beach: the mold's "fwump", putting things down and picking them
// up, sand crumbling, water splashing, a flag falling, things floating off, treasure coming to
// light, and the hermit crab's clicks.
import { THINGS, type MoldId, type ThingKind } from "../core/catalog";
import { HALF, clamp } from "../core/constants";
import { Kit, burst, modal, panOf, tone, type Tag } from "./kit";
import type { Master } from "./master";
import { MIX } from "./mix";

export interface Things {
  stamp(mold: MoldId, x: number, radius: number, ok: boolean): void;
  place(kind: ThingKind, x: number): void;
  take(kind: ThingKind, x: number): void;
  collapse(x: number, volume: number): void;
  splash(x: number, power: number): void;
  thing(kind: ThingKind, what: string, x: number): void;
  crab(mood: string | undefined, x: number | undefined): void;
}

const CAP: Partial<Record<Tag, number>> = { fx: 14 };

/** How a thing sounds when it is put down or picked up, where it differs from its class. */
const SOUND_OF: Partial<Record<ThingKind, "plant" | "coral" | "ball" | "torch">> = {
  marram: "plant", thrift: "plant", daisies: "plant", sea_lavender: "plant", poppies: "plant", shrub: "plant",
  little_pine: "plant", kelp: "plant", seaweed: "plant",
  coral_fan: "coral", coral_dome: "coral", coral_branch: "coral",
  beach_ball: "ball", torch: "torch",
};

export function createThings(k: Kit, m: Master): Things {
  const out = m.bus.fx;

  /** Start a voice: a gain at `level`, panned, optionally sent to the reverb. */
  function open(level: number, pan: number, send = 0) {
    const m0 = k.mark();
    const o = k.gain(level);
    const pn = k.pan(pan);
    o.connect(pn).connect(out);
    if (send > 0) { const s = k.gain(send); pn.connect(s).connect(m.sfxWet); }
    return { m0, o };
  }
  const full = (t: number) => k.busy("fx", t) >= (CAP.fx ?? 12);

  function fwump(t: number, o: AudioNode, size: number) {
    // Air pushed out of the mold, the sand landing, and a short settle of grains.
    burst(k, o, t, { buf: "pink", type: "lowpass", f: 1100 - 300 * size, f1: 180, q: 0.9, a: 0.012, d: 0.22 + 0.2 * size, level: 0.9 });
    const f = 120 - 45 * size;
    tone(k, o, t + 0.005, { f, f1: f * 0.55, glide: 0.08, a: 0.006, d: 0.16 + 0.14 * size, level: 0.85 });
    // A hollow body above the thump, so it still lands on a phone speaker.
    const body = 300 - 70 * size;
    tone(k, o, t + 0.005, { f: body, f1: body * 0.7, glide: 0.06, a: 0.004, d: 0.12 + 0.05 * size, level: 0.8 });
    burst(k, o, t, { buf: "pink", type: "bandpass", f: 600 - 120 * size, q: 1.2, a: 0.01, d: 0.16 + 0.06 * size, level: 1.3 });
    return burst(k, o, t + 0.07 + 0.05 * size, { buf: "crackle", type: "bandpass", f: 1800, q: 0.7, a: 0.02, d: 0.25 + 0.15 * size, level: 0.25, rate: 0.9 });
  }

  function wood(t: number, o: AudioNode, f: number, level: number, d = 0.12) {
    return modal(k, o, t, [f, f * 2.32, f * 4.1], [1, 0.45, 0.18], [d, d * 0.6, d * 0.35], level);
  }

  function tink(t: number, o: AudioNode, level: number) {
    const f = k.r(2900, 3600);
    return modal(k, o, t, [f, f * 1.51, f * 2.42], [1, 0.5, 0.25], [0.35, 0.2, 0.12], level);
  }

  function flap(t: number, o: AudioNode, level: number) {
    // Cloth flapping: a band of noise chopped quickly, slowing down.
    const fg = k.gain(0.5);
    fg.connect(o);
    const s = burst(k, fg, t, { buf: "white", type: "bandpass", f: 1300, q: 0.8, a: 0.01, hold: 0.15, d: 0.35, level });
    const am = k.osc("triangle", 16);
    am.frequency.setValueAtTime(18, t);
    am.frequency.linearRampToValueAtTime(8, t + 0.5);
    const amG = k.gain(0.5);
    am.connect(amG).connect(fg.gain);
    am.start(t); am.stop(t + 0.55);
    return s;
  }

  return {
    stamp(_mold, x, radius, ok) {
      const t = k.now + 0.005;
      if (full(t)) return;
      if (!ok) {
        const { m0, o } = open(MIX.fx.stampNo, panOf(x, HALF));
        burst(k, o, t, { buf: "white", type: "bandpass", f: 2600, q: 1.4, d: 0.012, level: 1 });
        const last = tone(k, o, t, { f: 820, f1: 700, glide: 0.02, d: 0.03, level: 0.6 });
        k.voice(m0, t + 0.1, last, o, "fx");
        return;
      }
      // Size 0 for a small tower .. 1 for a big keep (radius about 0.1 .. 0.6 m).
      const size = clamp((radius - 0.1) / 0.5, 0, 1);
      const { m0, o } = open(MIX.fx.stamp * (0.85 + 0.25 * size), panOf(x, HALF), MIX.send.fx);
      const last = fwump(t, o, size);
      k.voice(m0, t + 0.8, last, o, "fx");
    },

    place(kind, x) {
      const t = k.now + 0.005;
      if (full(t)) return;
      const cls = THINGS[kind].cls;
      const { m0, o } = open(MIX.fx.place * MIX.fx.placeBy[cls], panOf(x, HALF), MIX.send.fx);
      let last: AudioScheduledSourceNode;
      const snd = SOUND_OF[kind];
      if (snd === "plant") {
        // Leaves: a soft rustle, a few quick brushes of noise, and a little push into the sand.
        for (let i = 0; i < 3; i++) burst(k, o, t + i * k.r(0.03, 0.06), { buf: "white", type: "bandpass", f: k.r(3000, 5200), q: 0.8, a: 0.008, d: k.r(0.05, 0.09), level: 0.35 });
        last = burst(k, o, t + 0.02, { buf: "pink", type: "lowpass", f: 900, d: 0.1, level: 0.35 });
      } else if (snd === "coral") {
        // Light and stony: a dry click.
        last = modal(k, o, t, [k.r(1700, 2100), 3900, 6100], [1, 0.4, 0.2], [0.07, 0.04, 0.02], 0.45);
        burst(k, o, t, { buf: "crackle", type: "bandpass", f: 2600, q: 0.9, d: 0.05, level: 0.4 });
      } else if (snd === "ball") {
        // A hollow rubbery bounce.
        tone(k, o, t, { f: 190, f1: 120, glide: 0.09, a: 0.004, d: 0.14, level: 0.8 });
        last = tone(k, o, t + 0.16, { f: 170, f1: 120, glide: 0.07, a: 0.004, d: 0.09, level: 0.35 });
      } else if (snd === "torch") {
        burst(k, o, t, { buf: "white", type: "bandpass", f: 2000, f1: 900, q: 1, a: 0.01, d: 0.12, level: 0.5 });
        last = burst(k, o, t + 0.05, { buf: "pink", type: "bandpass", f: 700, f1: 1400, q: 0.6, a: 0.05, d: 0.25, level: 0.35 });
      } else if (cls === "stake") {
        // Pushed into the sand.
        burst(k, o, t, { buf: "white", type: "bandpass", f: 2000, f1: 900, q: 1, a: 0.01, d: 0.12, level: 0.5 });
        last = tone(k, o, t + 0.02, { f: 210, f1: 150, glide: 0.04, d: 0.08, level: 0.5 });
        if (kind === "flag") last = flap(t + 0.06, o, 0.35);
      } else if (cls === "heavy") {
        burst(k, o, t, { buf: "pink", type: "lowpass", f: 600, d: 0.15, level: 0.6 });
        tone(k, o, t, { f: 280, f1: 210, glide: 0.05, d: 0.1, level: 1 });
        burst(k, o, t, { buf: "pink", type: "bandpass", f: 380, q: 1.2, d: 0.1, level: 0.9 });
        last = tone(k, o, t, { f: 82, f1: 55, glide: 0.08, d: 0.22, level: 1 });
      } else if (cls === "log") {
        burst(k, o, t, { buf: "pink", type: "lowpass", f: 900, d: 0.1, level: 0.4 });
        last = wood(t, o, 230, 0.7, 0.16);
      } else if (cls === "piece") {
        last = fwump(t, o, 0.3);
      } else {
        // Light and floating things: a small tap and a little sand.
        burst(k, o, t, { buf: "crackle", type: "bandpass", f: 2400, q: 0.8, d: 0.08, level: 0.5 });
        last = wood(t, o, k.r(900, 1300), 0.35, 0.05);
      }
      k.voice(m0, t + 0.7, last, o, "fx");
    },

    take(kind, x) {
      const t = k.now + 0.005;
      if (full(t)) return;
      const { m0, o } = open(MIX.fx.take, panOf(x, HALF));
      if (SOUND_OF[kind] === "plant") {
        const a = burst(k, o, t, { buf: "white", type: "bandpass", f: 4200, f1: 2600, q: 0.8, a: 0.01, d: 0.12, level: 0.45 });
        k.voice(m0, t + 0.3, a, o, "fx");
        return;
      }
      // Lifted off the sand: a soft rising "fft" and a little pluck.
      burst(k, o, t, { buf: "white", type: "bandpass", f: 900, f1: 2600, q: 0.9, a: 0.02, d: 0.12, level: 0.6 });
      const heavy = THINGS[kind].cls === "heavy" || THINGS[kind].cls === "log";
      const last = tone(k, o, t + 0.04, { f: heavy ? 300 : 600, f1: heavy ? 420 : 900, glide: 0.06, d: 0.08, level: 0.35 });
      k.voice(m0, t + 0.4, last, o, "fx");
    },

    collapse(x, volume) {
      const t = k.now + 0.005;
      if (full(t)) return;
      // volume in m³: 0.0005 is a handful, 0.05 a whole tower side.
      const s = clamp((Math.log10(Math.max(volume, 1e-5)) + 3.3) / 2, 0, 1);
      const { m0, o } = open(MIX.fx.collapse * (0.36 + 0.16 * s), panOf(x, HALF), MIX.send.crack);
      const d = 0.3 + 1.1 * s;
      burst(k, o, t, { buf: "crackle", type: "lowpass", f: 3200 - 1400 * s, q: 0.6, a: 0.02, hold: 0.1 * s, d, level: 0.8, rate: 0.7 + 0.4 * (1 - s) });
      burst(k, o, t + 0.03, { buf: "pink", type: "lowpass", f: 700 - 300 * s, f1: 200, a: 0.03, d: d * 0.8, level: 0.6 });
      burst(k, o, t + 0.01, { buf: "pink", type: "bandpass", f: 420, q: 1, a: 0.02, hold: 0.05 * s, d: d * 0.5, level: 1.6 });
      const last = tone(k, o, t + 0.02, { f: 95 - 30 * s, f1: 45, glide: 0.15, a: 0.01, d: 0.25 + 0.3 * s, level: 0.5 + 0.4 * s });
      k.voice(m0, t + d + 0.3, last, o, "fx");
    },

    splash(x, power) {
      const t = k.now + 0.005;
      if (full(t)) return;
      const pw = clamp(power, 0, 1);
      const { m0, o } = open(MIX.fx.splash * (0.45 + 0.55 * pw), panOf(x, HALF), MIX.send.fx);
      burst(k, o, t, { buf: "white", type: "bandpass", f: 1200 + 1500 * pw, f1: 700, q: 0.6, a: 0.01, d: 0.3 + 0.5 * pw, level: 0.9 });
      burst(k, o, t, { buf: "brown", type: "lowpass", f: 400, d: 0.2 + 0.2 * pw, level: 0.7 });
      // Droplets falling back.
      let last: AudioScheduledSourceNode = tone(k, o, t + 0.1, { f: k.r(1400, 2400), f1: 3000, glide: 0.03, d: 0.04, level: 0.15 });
      const drops = 2 + Math.floor(pw * 5);
      for (let i = 0; i < drops; i++) {
        last = tone(k, o, t + k.r(0.1, 0.5 + 0.3 * pw), { f: k.r(900, 2600), f1: k.r(2500, 4000), glide: 0.025, d: 0.04, level: k.r(0.05, 0.15) });
      }
      k.voice(m0, t + 1.2, last, o, "fx");
    },

    thing(kind, what, x) {
      const t = k.now + 0.005;
      if (full(t)) return;
      const pan = panOf(x, HALF);
      const cls = THINGS[kind].cls;
      if (what === "fell") {
        const { m0, o } = open(MIX.fx.flag, pan, MIX.send.fx);
        let last: AudioScheduledSourceNode;
        if (kind === "flag") flap(t, o, 0.5);
        burst(k, o, t + 0.35, { buf: "pink", type: "lowpass", f: 700, d: 0.15, level: 0.6 });
        last = tone(k, o, t + 0.35, { f: 140, f1: 90, glide: 0.06, d: 0.14, level: 0.7 });
        if (cls === "stake") last = wood(t + 0.37, o, 640, 0.25, 0.08);
        k.voice(m0, t + 1, last, o, "fx");
      } else if (what === "floated" || what === "lost") {
        // A soft bloop and a slosh; "lost" sinks away a little lower.
        const { m0, o } = open(MIX.fx.float * (what === "lost" ? 0.7 : 1), pan, MIX.send.fx * 2);
        burst(k, o, t, { buf: "white", type: "bandpass", f: 900, q: 0.7, a: 0.05, d: 0.35, level: 0.35 });
        const f = what === "lost" ? 520 : 380;
        const last = tone(k, o, t + 0.05, { f, f1: what === "lost" ? 300 : 700, glide: 0.12, a: 0.01, d: 0.18, level: 0.7 });
        k.voice(m0, t + 0.7, last, o, "fx");
      } else if (what === "stranded") {
        const { m0, o } = open(MIX.fx.stranded, pan);
        burst(k, o, t, { buf: "pink", type: "lowpass", f: 900, d: 0.08, level: 0.6 });
        const last = tone(k, o, t, { f: 240, f1: 160, glide: 0.04, d: 0.07, level: 0.4 });
        k.voice(m0, t + 0.3, last, o, "fx");
      } else if (what === "crumbled") {
        this.collapse(x, 0.004);
      } else if (what === "unearthed") {
        const { m0, o } = open(MIX.fx.tink, pan, MIX.send.chime);
        const last = tink(t, o, 1);
        k.voice(m0, t + 0.6, last, o, "fx");
      } else if (what === "buried") {
        const { m0, o } = open(MIX.fx.buried, pan);
        const last = burst(k, o, t, { buf: "crackle", type: "bandpass", f: 1500, q: 0.7, a: 0.03, hold: 0.08, d: 0.25, level: 1 });
        k.voice(m0, t + 0.4, last, o, "fx");
      }
    },

    crab(mood, x) {
      const t = k.now + 0.01;
      if (full(t)) return;
      const { m0, o } = open(MIX.fx.crab, x === undefined ? 0 : panOf(x, HALF));
      // Tiny claw and leg clicks: how many and how fast depends on its mood.
      const n = mood === "cheer" ? 9 : mood === "scared" ? 12 : mood === "dig" ? 7 : 4;
      const gap = mood === "scared" ? 0.035 : mood === "cheer" ? 0.06 : mood === "dig" ? 0.09 : 0.13;
      let at = t;
      let last: AudioScheduledSourceNode | null = null;
      for (let i = 0; i < n; i++) {
        const f = k.r(3800, 6200);
        last = burst(k, o, at, { buf: "white", type: "bandpass", f, q: 3, d: 0.012, level: k.r(0.6, 1) });
        if (mood === "cheer" && i % 3 === 2) at += 0.08;
        at += gap * k.r(0.6, 1.4);
      }
      if (mood === "dig") last = burst(k, o, t, { buf: "crackle", type: "bandpass", f: 2000, q: 0.8, a: 0.05, hold: 0.3, d: 0.3, level: 0.5 });
      k.voice(m0, at + 0.4, last!, o, "fx");
    },
  };
}

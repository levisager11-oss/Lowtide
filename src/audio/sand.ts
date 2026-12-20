// Sand under the tools. One continuous voice while a brush works (grit from the crackle buffer,
// a hiss of grains, a rasp for the rake), plus small discrete hits that the voice fires by
// itself at a rate that follows the stroke: bites of the scoop, pats of the hand, chunks of the
// trench, wet plops of the drip. Wet sand is duller and heavier than dry. Silent when the brush
// moves nothing; stops cleanly when the stroke ends.
import type { BrushKind } from "../core/catalog";
import { HALF, clamp, smoothstep } from "../core/constants";
import { Kit, Smooth, burst, panOf, tone } from "./kit";
import type { Master } from "./master";
import { MIX } from "./mix";

type Hit = "bite" | "pat" | "chunk" | "drop" | "plop" | "tick" | "none";

interface Recipe {
  /** Crackle grit: level, density (playback rate) and band. */
  grit: number; gritRate: number; gritF: number; gritQ: number;
  /** Noise hiss: level and band. */
  hiss: number; hissF: number; hissQ: number;
  /** 0: loudness ignores speed .. 1: silent when the hand stands still. */
  speed: number;
  hit: Hit;
  /** Hits per second at full amount, and extra per m/s of speed. */
  rate: number; rateSpeed: number;
  /** Comb rasp (rake). */
  rasp?: boolean;
}

const RECIPES: Record<BrushKind, Recipe> = {
  scoop: { grit: 0.8, gritRate: 1.0, gritF: 2000, gritQ: 0.8, hiss: 0.3, hissF: 1200, hissQ: 0.6, speed: 0.4, hit: "bite", rate: 2.2, rateSpeed: 1 },
  pour: { grit: 0.55, gritRate: 1.7, gritF: 5200, gritQ: 0.6, hiss: 0.45, hissF: 6500, hissQ: 0.5, speed: 0, hit: "none", rate: 0, rateSpeed: 0 },
  pat: { grit: 0.08, gritRate: 0.8, gritF: 1500, gritQ: 0.7, hiss: 0.03, hissF: 900, hissQ: 0.6, speed: 0, hit: "pat", rate: 3.6, rateSpeed: 0 },
  smooth: { grit: 0.25, gritRate: 0.7, gritF: 1600, gritQ: 0.6, hiss: 0.7, hissF: 1100, hissQ: 0.5, speed: 0.8, hit: "none", rate: 0, rateSpeed: 0 },
  carve: { grit: 0.9, gritRate: 1.4, gritF: 4200, gritQ: 1.4, hiss: 0.15, hissF: 5000, hissQ: 1, speed: 0.7, hit: "tick", rate: 3, rateSpeed: 3.5 },
  level: { grit: 0.5, gritRate: 0.8, gritF: 1400, gritQ: 0.7, hiss: 0.6, hissF: 900, hissQ: 0.6, speed: 0.7, hit: "none", rate: 0, rateSpeed: 0 },
  trench: { grit: 0.6, gritRate: 0.9, gritF: 1500, gritQ: 0.8, hiss: 0.25, hissF: 900, hissQ: 0.6, speed: 0.3, hit: "chunk", rate: 2.6, rateSpeed: 1.5 },
  wall: { grit: 0.35, gritRate: 0.8, gritF: 1300, gritQ: 0.7, hiss: 0.2, hissF: 900, hissQ: 0.6, speed: 0.3, hit: "pat", rate: 2.6, rateSpeed: 1 },
  water: { grit: 0.5, gritRate: 1.3, gritF: 3200, gritQ: 0.7, hiss: 0.6, hissF: 6000, hissQ: 0.7, speed: 0, hit: "drop", rate: 6, rateSpeed: 0 },
  drip: { grit: 0.05, gritRate: 0.9, gritF: 2000, gritQ: 0.7, hiss: 0.08, hissF: 3000, hissQ: 0.6, speed: 0, hit: "plop", rate: 4.5, rateSpeed: 0 },
  rake: { grit: 0.8, gritRate: 1.1, gritF: 2600, gritQ: 1.6, hiss: 0.3, hissF: 2000, hissQ: 0.8, speed: 0.9, hit: "none", rate: 0, rateSpeed: 0, rasp: true },
  finger: { grit: 0.7, gritRate: 1.6, gritF: 5200, gritQ: 1.4, hiss: 0.1, hissF: 4000, hissQ: 1, speed: 0.9, hit: "none", rate: 0, rateSpeed: 0 },
  // A fine shushing rain of grains through the mesh, with the mesh's soft tick as it is shaken.
  sieve: { grit: 0.35, gritRate: 2.2, gritF: 6200, gritQ: 0.5, hiss: 0.55, hissF: 7200, hissQ: 0.5, speed: 0.4, hit: "tick", rate: 5, rateSpeed: 2 },
};

interface Voice {
  kind: BrushKind;
  r: Recipe;
  src: AudioBufferSourceNode;
  hissIn: BiquadFilterNode;
  out: GainNode;
  nodes: number;
  level: Smooth; grit: Smooth; hiss: Smooth; gritF: Smooth; hissF: Smooth; rate: Smooth; lp: Smooth; pan: Smooth;
  rasp: OscillatorNode | null; raspF: Smooth | null;
}

export interface Sand {
  stroke(e: { kind: BrushKind; x: number; amount: number; moist: number; speed: number }): void;
  end(): void;
  update(now: number, dt: number): void;
}

export function createSand(k: Kit, m: Master): Sand {
  const out = m.bus.sand;
  let v: Voice | null = null;
  let lastAt = -1;
  // Smoothed stroke state.
  let amount = 0, speed = 0, moist = 0, x = 0;
  let tAmount = 0, tSpeed = 0, tMoist = 0;
  let hitPhase = 0;

  function build(kind: BrushKind): Voice {
    const r = RECIPES[kind];
    const mk = k.mark();
    const now = k.now;
    const o = k.gain(0);
    const pn = k.pan(0);
    const lp = k.filter("lowpass", 9000, 0.5);
    lp.connect(o).connect(pn).connect(out);
    const src = k.src(k.crackle, true, r.gritRate);
    const gBp = k.filter("bandpass", r.gritF, r.gritQ);
    const gG = k.gain(0);
    let raspOsc: OscillatorNode | null = null;
    if (r.rasp) {
      // Tines passing: the grit is chopped by a fast pulse whose rate follows the speed.
      const am = k.gain(0.5);
      raspOsc = k.osc("triangle", 14);
      const depth = k.gain(0.5);
      raspOsc.connect(depth).connect(am.gain);
      src.connect(gBp).connect(am).connect(gG).connect(lp);
      raspOsc.start(now);
    } else {
      src.connect(gBp).connect(gG).connect(lp);
    }
    k.startAt(src, now);
    const hBp = k.filter("bandpass", r.hissF, r.hissQ);
    const hG = k.gain(0);
    m.white.connect(hBp).connect(hG).connect(lp);
    const nodes = k.keep(mk);
    hitPhase = 0.6;
    return {
      kind, r, src, hissIn: hBp, out: o, nodes,
      level: new Smooth(o.gain), grit: new Smooth(gG.gain), hiss: new Smooth(hG.gain),
      gritF: new Smooth(gBp.frequency), hissF: new Smooth(hBp.frequency), rate: new Smooth(src.playbackRate),
      lp: new Smooth(lp.frequency), pan: new Smooth(pn.pan),
      rasp: raspOsc, raspF: raspOsc ? new Smooth(raspOsc.frequency) : null,
    };
  }

  function stop(voice: Voice, now: number) {
    voice.level.p.cancelScheduledValues(now);
    voice.level.p.setTargetAtTime(0, now, 0.025);
    const end = now + 0.2;
    try {
      voice.src.stop(end);
      if (voice.rasp) voice.rasp.stop(end);
    } catch { /* already stopped */ }
    const o = voice.out, hin = voice.hissIn;
    voice.src.onended = () => {
      try { o.disconnect(); } catch { /* gone */ }
      try { m.white.disconnect(hin); } catch { /* gone */ }
    };
    k.release(voice.nodes);
  }

  // ---- the small hits ----
  function hit(kind: Hit, t: number, wet: number, level: number, pan: number) {
    if (kind === "none" || k.busy("sand", t) >= 6) return;
    const m0 = k.mark();
    const o = k.gain(level);
    const pn = k.pan(pan);
    o.connect(pn).connect(out);
    let last: AudioScheduledSourceNode;
    let end = t + 0.3;
    const dull = 1 - 0.45 * wet;
    switch (kind) {
      case "bite":
        burst(k, o, t, { buf: "crackle", type: "bandpass", f: 1900 * dull, q: 0.8, d: 0.12, level: 0.9, rate: 1.2 });
        last = tone(k, o, t, { f: 170 * dull, f1: 110, glide: 0.06, d: 0.09, level: 0.35 });
        break;
      case "pat": {
        // A palm on sand: a dull low thump, a little different every time; wet adds a slap.
        const f = k.r(92, 135) * (1 - 0.2 * wet);
        burst(k, o, t, { buf: "pink", type: "lowpass", f: k.r(500, 750) * dull, d: 0.06 + 0.04 * wet, level: k.r(0.5, 0.7) });
        if (wet > 0.2) burst(k, o, t, { buf: "white", type: "bandpass", f: k.r(900, 1400), q: 0.9, d: 0.035, level: 0.22 * wet });
        // The body of the hand: what a phone speaker can still play.
        tone(k, o, t, { f: f * 2.4, f1: f * 1.8, glide: 0.04, a: 0.002, d: 0.06, level: 0.75 });
        last = tone(k, o, t, { f, f1: f * 0.65, glide: 0.05, a: 0.003, d: 0.1 + 0.06 * wet, level: k.r(0.8, 1) });
        end = t + 0.25;
        break;
      }
      case "chunk":
        burst(k, o, t, { buf: "crackle", type: "bandpass", f: 900 * dull, q: 0.8, d: 0.18, level: 0.8, rate: 0.8 });
        burst(k, o, t + 0.01, { buf: "pink", type: "lowpass", f: 520 * dull, d: 0.14, level: 0.5 });
        tone(k, o, t, { f: 320 * dull, f1: 220, glide: 0.06, d: 0.07, level: 0.3 });
        last = tone(k, o, t, { f: 125 * dull, f1: 80, glide: 0.08, d: 0.12, level: 0.5 });
        break;
      case "drop":
        // A drop off the can's rose: a soft low plip, never a whistle.
        last = tone(k, o, t, { f: k.r(1300, 2200), f1: k.r(950, 1300), glide: 0.03, d: 0.04, level: 0.12 });
        break;
      case "plop": {
        // A wet blob landing: a short rising bubble over a soft splat.
        const f = k.r(330, 460);
        burst(k, o, t, { buf: "pink", type: "lowpass", f: 900, d: 0.06, level: 0.4 });
        last = tone(k, o, t + 0.004, { f, f1: f * 1.8, glide: 0.05, a: 0.004, d: 0.08, level: 0.55 });
        break;
      }
      case "tick":
        // Grains flicking off the blade: kept below the shrill band, and a little quieter.
        last = burst(k, o, t, { buf: "white", type: "bandpass", f: k.r(3000, 4400), q: 1.6, d: 0.018, level: 0.4 });
        break;
    }
    k.voice(m0, end, last!, o, "sand");
  }

  return {
    stroke(e) {
      const now = k.now;
      if (!v || v.kind !== e.kind) {
        if (v) stop(v, now);
        v = build(e.kind);
        amount = 0; speed = e.speed; moist = e.moist;
      }
      lastAt = now;
      tAmount = clamp(e.amount, 0, 1);
      tSpeed = clamp(e.speed, 0, 3);
      tMoist = clamp(e.moist, 0, 1);
      x = e.x;
    },
    end() {
      if (v) { stop(v, k.now); v = null; }
    },
    update(now, dt) {
      if (!v) return;
      // No stroke events for a while: treat it as nothing moving (and finish if it's long).
      if (now - lastAt > 0.15) tAmount = 0;
      if (now - lastAt > 2) { stop(v, now); v = null; return; }
      const a = Math.min(1, dt * 18);
      amount += (tAmount - amount) * a;
      speed += (tSpeed - speed) * a;
      moist += (tMoist - moist) * Math.min(1, dt * 4);
      const r = v.r;
      const wet = smoothstep(0.3, 0.9, moist);
      const sp = clamp(speed / 0.8, 0, 1.3);
      const drive = tAmount <= 0 ? 0 : Math.pow(amount, 0.6) * (1 - r.speed + r.speed * sp);
      const lvl = MIX.sand[v.kind] * drive * (1 + 0.15 * wet);
      v.level.to(lvl, now, 0.03);
      const dull = 1 - 0.45 * wet;
      // Wet pour drops lumps instead of a stream of grains.
      const pourWet = v.kind === "pour" ? 1 - 0.7 * wet : 1;
      v.grit.to(r.grit * pourWet, now, 0.05);
      v.hiss.to(r.hiss * (1 - 0.4 * wet) * pourWet, now, 0.05);
      v.gritF.to(r.gritF * dull * (0.85 + 0.25 * sp), now, 0.05);
      v.hissF.to(r.hissF * dull, now, 0.05);
      v.rate.to(r.gritRate * (1 - 0.3 * wet) * (0.75 + 0.4 * sp), now, 0.05);
      v.lp.to(9000 * (1 - 0.6 * wet), now, 0.08);
      v.pan.to(panOf(x, HALF), now, 0.1);
      if (v.raspF) v.raspF.to(8 + 34 * sp, now, 0.05);

      // Discrete hits.
      const kind: Hit = v.kind === "pour" && wet > 0.5 ? "plop" : r.hit;
      const rate = v.kind === "pour" ? 4 * wet : r.rate + r.rateSpeed * speed;
      if (kind !== "none" && drive > 0.02 && rate > 0) {
        hitPhase += dt * rate * (0.5 + 0.5 * Math.min(1, amount * 1.5)) * k.r(0.75, 1.25);
        if (hitPhase >= 1) {
          hitPhase -= 1;
          const hl = MIX.sand[v.kind] * (0.5 + 0.5 * Math.min(1, amount * 1.4)) * (1 + 0.1 * wet) * (kind === "pat" ? 1.6 : 1.2);
          hit(kind, now + k.r(0, 0.015), wet, hl, panOf(x, HALF));
        }
      }
    },
  };
}

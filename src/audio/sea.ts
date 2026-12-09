// The sea, in layers that follow the real waves:
// - the far wash: a breathing bed that depends on the swell, the tide and the beach;
// - each wave on its way in (sea.fronts): a low rumble that swells as it nears, and the hiss of
//   its crest just before it breaks;
// - the break itself (sim:wave): a thump and a crash that spreads along the shore;
// - the water on the plot, sampled from the simulation's fields a few times a second: the
//   fizzing run-up, the drag back, and on stony beaches the rattle of pebbles.
import type { BeachId } from "../core/catalog";
import { HALF, LOW_TIDE, N, WAVE_RUNUP, Z_MAX, cellX, clamp, smoothstep } from "../core/constants";
import type { SimView } from "./engine";
import { Drift, Kit, Smooth, burst, panOf, tone } from "./kit";
import type { Master } from "./master";
import { BEACH_SOUND, MIX } from "./mix";

/** Sample every STRIDE-th cell in both directions (43 x 43 samples). */
const STRIDE = 6;
const SAMPLE_EVERY = 0.2;
const CONTROL_EVERY = 0.1;

export interface Sea {
  update(now: number, dt: number, sim: SimView): void;
  wave(power: number): void;
  setBeach(b: BeachId): void;
  /** Last measured water on the plot (for the harness). */
  readonly plot: { up: number; back: number; foam: number; wet: number };
}

export function createSea(k: Kit, m: Master): Sea {
  const out = m.bus.sea;
  const mark = k.mark();

  // Far wash: pink and brown noise through low-passes, breathing and drifting in the stereo field.
  const washLp = k.filter("lowpass", 800, 0.5);
  const washLow = k.filter("lowpass", 260, 0.5);
  const washLowG = k.gain(MIX.sea.washLow);
  const washG = k.gain(0);
  const washPan = k.pan(0);
  m.pink.connect(washLp).connect(washG);
  m.brown.connect(washLow).connect(washLowG).connect(washG);
  washG.connect(washPan).connect(out);
  const hissBp = k.filter("bandpass", 3600, 0.6);
  const hissG = k.gain(0);
  const hissPan = k.pan(0);
  m.white.connect(hissBp).connect(hissG).connect(hissPan).connect(out);

  // Waves on their way in.
  // A low rumble and, above it, the roar of the water rising: audible on a phone speaker too.
  const appLp = k.filter("lowpass", 150, 0.9);
  const appG = k.gain(0);
  const roarBp = k.filter("bandpass", 600, 0.8);
  const roarG = k.gain(0);
  m.pink.connect(roarBp).connect(roarG).connect(appG);
  const crestBp = k.filter("bandpass", 1400, 0.7);
  const crestG = k.gain(0);
  const appPan = k.pan(0);
  m.brown.connect(appLp).connect(appG).connect(appPan);
  m.white.connect(crestBp).connect(crestG).connect(appPan);
  appPan.connect(out);

  // Water on the plot.
  const plotPan = k.pan(0);
  plotPan.connect(out);
  const rushBp = k.filter("bandpass", 1700, 0.55);
  const rushG = k.gain(0);
  m.white.connect(rushBp).connect(rushG).connect(plotPan);
  const fizzHp = k.filter("highpass", 4200, 0.7);
  const fizzG = k.gain(0);
  m.crackle.connect(fizzHp).connect(fizzG).connect(plotPan);
  const dragLp = k.filter("lowpass", 700, 0.6);
  const dragG = k.gain(0);
  m.pink.connect(dragLp).connect(dragG).connect(plotPan);
  const pebSrc = k.src(k.crackle, true, 0.45);
  k.startAt(pebSrc, k.now);
  const pebBp = k.filter("bandpass", 2300, 1.1);
  const pebG = k.gain(0);
  pebSrc.connect(pebBp).connect(pebG).connect(plotPan);
  k.keep(mark);

  const p = {
    wash: new Smooth(washG.gain), washCut: new Smooth(washLp.frequency), washPan: new Smooth(washPan.pan),
    hiss: new Smooth(hissG.gain), hissPan: new Smooth(hissPan.pan),
    app: new Smooth(appG.gain), roar: new Smooth(roarG.gain), roarF: new Smooth(roarBp.frequency), appCut: new Smooth(appLp.frequency), crest: new Smooth(crestG.gain), appPan: new Smooth(appPan.pan),
    rush: new Smooth(rushG.gain), fizz: new Smooth(fizzG.gain), drag: new Smooth(dragG.gain), peb: new Smooth(pebG.gain),
    plotPan: new Smooth(plotPan.pan), rushCut: new Smooth(rushBp.frequency),
  };

  let beach: BeachId = "dunes";
  const panDrift = new Drift(k, -0.28, 0.28, 5, 11);
  const hissDrift = new Drift(k, -0.4, 0.4, 3, 8);
  const appDrift = new Drift(k, -0.2, 0.2, 4, 9);
  // Breathing: the far wash rises and falls like distant sets of waves.
  let breathUp = true, breathNext = 0, breath = 0.8, breathTau = 1;
  let control = 0, sample = 0, rushLast = 0;
  const plot = { up: 0, back: 0, foam: 0, wet: 0, x: 0 };

  function sampleFields(sim: SimView) {
    const f = sim.fields;
    const water = f.water, vx = f.vx, vz = f.vz, foam = f.foam;
    let n = 0, wet = 0, up = 0, back = 0, fo = 0, ex = 0, et = 0;
    // The beach part only (the first N rows): the rows beyond lie under the sea and always hold water.
    for (let j = STRIDE >> 1; j < N; j += STRIDE) {
      const row = j * N;
      for (let i = STRIDE >> 1; i < N; i += STRIDE) {
        n++;
        const id = row + i;
        const w = water[id];
        if (!(w > 0.003)) continue;
        wet++;
        const sx = vx[id], sz = vz[id];
        const sp = Math.sqrt(sx * sx + sz * sz);
        // Shallow fast water is what fizzes and rushes; deep still water (a moat) is quiet.
        const e = (w < 0.12 ? w : 0.12) * sp;
        if (sz < 0) up += e; else back += e;
        fo += foam[id] * (0.3 + (sp < 1 ? sp : 1));
        ex += e * cellX(i); et += e;
      }
    }
    if (n === 0) return;
    plot.up = up / n; plot.back = back / n; plot.foam = fo / n; plot.wet = wet / n;
    plot.x = et > 1e-6 ? ex / et : 0;
  }

  return {
    plot,
    setBeach(b) { beach = b; },

    wave(power) {
      const now = k.now;
      if (k.busy("sea", now) >= 4) return;
      const bs = BEACH_SOUND[beach].sea;
      const pw = clamp(power, 0.05, 1.5);
      const t = now + 0.01;
      const m0 = k.mark();
      const v = k.gain(bs.level);
      v.connect(out);
      // The thump of the water landing.
      tone(k, v, t, { f: 85 + 25 * bs.hard, f1: 48, glide: 0.4, a: 0.012, d: 0.5 + 0.5 * pw, level: MIX.sea.breakThump * Math.pow(pw, 1.3) });
      // Its body.
      burst(k, v, t, { buf: "brown", type: "lowpass", f: 420 + 300 * bs.hard, f1: 140, a: 0.03, hold: 0.08 * pw, d: 1.2 + 1.6 * pw, level: MIX.sea.breakCrash * 1.3 * pw });
      // The crash, breaking along the shore from one side to the other.
      const dur = 1.1 + 1.9 * pw;
      const bright = 1800 + 3600 * bs.hard * Math.min(1, pw);
      let last: AudioBufferSourceNode | null = null;
      const side = k.rand() < 0.5 ? -1 : 1;
      for (let s = 0; s < 2; s++) {
        const pn = k.pan(side * (s === 0 ? -0.45 : 0.45));
        pn.connect(v);
        const at = t + 0.02 + s * k.r(0.05, 0.16) * (0.6 + pw * 0.4);
        last = burst(k, pn, at, { buf: "white", type: "lowpass", f: bright, f1: 650, q: 0.4, a: 0.05 + 0.04 * pw, hold: 0.12 * pw, d: dur, level: MIX.sea.breakCrash * pw * (s === 0 ? 1 : 0.8) });
      }
      k.voice(m0, t + dur + 0.6, last!, v, "sea");
    },

    update(now, dt, sim) {
      sample += dt;
      control += dt;
      if (sample >= SAMPLE_EVERY) {
        sample = 0;
        if (sim.waterActive) sampleFields(sim);
        else { plot.up = plot.back = plot.foam = plot.wet = 0; }
      }
      if (control < CONTROL_EVERY) return;
      control = 0;

      const bs = BEACH_SOUND[beach].sea;
      const sea = sim.sea;
      const swell = clamp(sea.swell, 0, 1);
      const near = clamp((sea.level - LOW_TIDE) / 0.9, 0, 1);

      if (now >= breathNext) {
        breathUp = !breathUp;
        const T = k.r(bs.breath[0], bs.breath[1]);
        const part = breathUp ? 0.55 : 0.45;
        breathNext = now + T * part;
        breath = breathUp ? 1 + k.r(0.1, 0.35) * (0.4 + swell) : k.r(0.55, 0.75);
        breathTau = T * part / 2.5;
      }
      const base = MIX.sea.wash * bs.level * (0.5 + 0.5 * swell) * (0.75 + 0.5 * near);
      p.wash.to(base * breath, now, breathTau);
      p.washCut.to((bs.dark + (bs.bright - bs.dark) * (0.6 * swell + 0.4 * near)) * (0.75 + 0.3 * breath), now, breathTau);
      p.hiss.to(MIX.sea.washHiss * bs.level * (0.4 + 0.6 * swell) * (0.6 + 0.6 * near) * (0.6 + 0.4 * breath), now, breathTau);
      if (panDrift.tick(now)) p.washPan.to(panDrift.v, now, panDrift.tau);
      if (hissDrift.tick(now)) p.hissPan.to(hissDrift.v, now, hissDrift.tau);

      // Waves coming in: louder and brighter the bigger and nearer they are.
      let amp = 0, crest = 0, nearest = 0;
      // A wave starts out beyond the plot and lands where the simulated water begins (sea.edge).
      const fr = sea.fronts;
      const land = sea.edge ?? HALF, way = Z_MAX + WAVE_RUNUP - land;
      for (let i = 0; i < fr.length; i++) {
        const w = fr[i];
        const prox = clamp(1 - (w.z - land) / way, 0, 1);
        const pw = clamp(w.power, 0, 1.5);
        amp += Math.pow(pw, 1.3) * (0.12 + 0.88 * prox * prox);
        crest += pw * smoothstep(0.6, 1, prox);
        const q = prox * Math.min(1, pw);
        if (q > nearest) nearest = q;
      }
      p.app.to(MIX.sea.approach * bs.level * Math.min(1.4, amp), now, 0.25);
      p.appCut.to(110 + 380 * nearest, now, 0.3);
      p.roar.to(MIX.sea.roar * nearest, now, 0.3);
      p.roarF.to(450 + 500 * nearest, now, 0.3);
      p.crest.to(MIX.sea.crest * bs.level * Math.min(1.4, crest), now, 0.2);
      if (appDrift.tick(now)) p.appPan.to(appDrift.v, now, appDrift.tau);

      // Water on the plot. Scales measured on the real simulation: a power-1 wave on the dunes
      // peaks at up ~ 0.013 (run-up), back ~ 0.016 (drag back), foam ~ 0.2.
      const up = Math.sqrt(clamp(plot.up / 0.014, 0, 1.6));
      const back = Math.sqrt(clamp(plot.back / 0.016, 0, 1.6));
      const foam = Math.sqrt(clamp(plot.foam / 0.2, 0, 1.6));
      p.rush.to(MIX.sea.rush * up, now, up > rushLast ? 0.1 : 0.45);
      rushLast = up;
      p.rushCut.to(1400 + 900 * up, now, 0.2);
      p.fizz.to(MIX.sea.fizz * Math.max(foam, up * 0.5), now, 0.15);
      p.drag.to(MIX.sea.drag * back, now, 0.18);
      p.peb.to(MIX.sea.pebbles * bs.pebbles * back, now, 0.12);
      p.plotPan.to(panOf(plot.x, HALF), now, 0.3);
    },
  };
}

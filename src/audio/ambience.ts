// The air around the beach: wind (strong and cold on nordic, a warm breeze on dunes and lagoon,
// almost still night air on moonlit), far gulls now and then, crickets at night, and the low
// rumble and steam of the volcanic beach; birdsong on Coral Cove, the river and cicadas on the
// Desert Delta.
import type { BeachId } from "../core/catalog";
import { Drift, Kit, Smooth } from "./kit";
import type { Master } from "./master";
import { BEACH_SOUND, MIX } from "./mix";

const CONTROL_EVERY = 0.1;

export interface Ambience {
  update(now: number, dt: number): void;
  setBeach(b: BeachId): void;
  /** Call a gull now (for the harness). */
  gull(): void;
  steam(): void;
}

export function createAmbience(k: Kit, m: Master): Ambience {
  const out = m.bus.amb;
  const mark = k.mark();
  // Wind: a band of pink noise that gusts, a low buffeting, and (on nordic) a thin whistle.
  const windBp = k.filter("bandpass", 500, 0.8);
  const windG = k.gain(0);
  const lowLp = k.filter("lowpass", 160, 0.7);
  const lowG = k.gain(0);
  const whistleBp = k.filter("bandpass", 1500, 14);
  const whistleG = k.gain(0);
  const windPan = k.pan(0);
  m.pink.connect(windBp).connect(windG).connect(windPan);
  m.brown.connect(lowLp).connect(lowG).connect(windPan);
  m.white.connect(whistleBp).connect(whistleG).connect(windPan);
  windPan.connect(out);
  k.keep(mark);

  const p = {
    wind: new Smooth(windG.gain), windF: new Smooth(windBp.frequency), low: new Smooth(lowG.gain),
    whistle: new Smooth(whistleG.gain), whistleF: new Smooth(whistleBp.frequency), pan: new Smooth(windPan.pan),
  };
  const gust = new Drift(k, 0.35, 1.35, 1.5, 5);
  const whistleDrift = new Drift(k, 1100, 2300, 2, 6);
  const panDrift = new Drift(k, -0.5, 0.5, 4, 10);

  let beach: BeachId = "dunes";
  let control = 0;
  let nextGull = k.now + k.r(4, 12);

  // ---- night: crickets (two persistent tones, pulsed) ----
  let crickets: { o: OscillatorNode; g: GainNode; next: number; left: number; n: number }[] = [];
  let cricketNodes = 0;
  function buildCrickets(on: boolean) {
    for (const c of crickets) { try { c.o.stop(); c.g.disconnect(); } catch { /* gone */ } }
    k.release(cricketNodes); cricketNodes = 0; crickets = [];
    if (!on) return;
    const mk = k.mark();
    const freqs = [4350, 4780, 3980];
    const pans = [-0.6, 0.5, 0.1];
    for (let i = 0; i < 3; i++) {
      const o = k.osc("sine", freqs[i]);
      const g = k.gain(0);
      const pn = k.pan(pans[i]);
      o.connect(g).connect(pn).connect(out);
      o.start(k.now);
      crickets.push({ o, g, next: k.now + k.r(0.5, 4), left: 0, n: 0 });
    }
    cricketNodes = k.keep(mk);
  }
  function cricketChirp(c: { g: GainNode }, t: number, level: number) {
    const g = c.g.gain;
    for (let i = 0; i < 3; i++) {
      const s = t + i * 0.034;
      g.setValueAtTime(0, s);
      g.linearRampToValueAtTime(level, s + 0.004);
      g.linearRampToValueAtTime(0, s + 0.02);
    }
  }

  // ---- volcanic: rumble and steam ----
  let volc: { g: GainNode; steamG: GainNode; nodes: AudioNode[] } | null = null;
  let volcNodes = 0;
  const rumbleDrift = new Drift(k, 0.5, 1.3, 2, 6);
  let nextSteam = 0;
  function buildVolcano(on: boolean) {
    if (volc) { for (const n of volc.nodes) { try { n.disconnect(); } catch { /* gone */ } } }
    k.release(volcNodes); volcNodes = 0; volc = null;
    if (!on) return;
    const mk = k.mark();
    const lp = k.filter("lowpass", 70, 1.1);
    const g = k.gain(0);
    m.brown.connect(lp).connect(g).connect(out);
    const hp = k.filter("highpass", 2600, 0.7);
    const sg = k.gain(0);
    const pn = k.pan(k.r(-0.5, 0.5));
    m.white.connect(hp).connect(sg).connect(pn).connect(out);
    volc = { g, steamG: sg, nodes: [lp, g, hp, sg, pn] };
    volcNodes = k.keep(mk);
    nextSteam = k.now + k.r(3, 8);
  }
  function steamBurst(t: number) {
    if (!volc) return;
    const g = volc.steamG.gain;
    const rise = k.r(0.8, 2), hold = k.r(0.6, 2.5), fall = k.r(1.5, 3);
    const lvl = MIX.amb.steam * k.r(0.5, 1);
    g.cancelScheduledValues(t);
    g.setValueAtTime(0, t);
    g.linearRampToValueAtTime(lvl, t + rise);
    g.setValueAtTime(lvl * 0.85, t + rise + hold);
    g.linearRampToValueAtTime(0, t + rise + hold + fall);
  }

  // ---- the delta's river: a babbling band of noise that bubbles, and cicadas in the heat ----
  let river: { g: GainNode; bp: BiquadFilterNode; cg: GainNode; am: GainNode; nodes: AudioNode[] } | null = null;
  let riverNodes = 0;
  const babble = new Drift(k, 0.55, 1.25, 0.12, 0.5);
  const babbleF = new Drift(k, 900, 2400, 0.15, 0.6);
  const cicadaDrift = new Drift(k, 0, 1, 3, 9);
  function buildRiver(on: boolean, cicadas: boolean) {
    if (river) { for (const n of river.nodes) { try { n.disconnect(); } catch { /* gone */ } } }
    k.release(riverNodes); riverNodes = 0; river = null;
    if (!on && !cicadas) return;
    const mk = k.mark();
    const bp = k.filter("bandpass", 1400, 1.6);
    const g = k.gain(0);
    const pn = k.pan(-0.55);
    m.pink.connect(bp).connect(g).connect(pn).connect(out);
    // Cicadas: high noise pulsed fast by a low tone.
    const hp = k.filter("bandpass", 5200, 3);
    const am = k.gain(0);
    const cg = k.gain(0);
    const lfo = k.osc("square", 62);
    const lfoG = k.gain(0.5);
    lfo.connect(lfoG).connect(am.gain);
    lfo.start(k.now);
    m.white.connect(hp).connect(am).connect(cg).connect(out);
    river = { g, bp, cg, am, nodes: [bp, g, pn, hp, am, cg, lfoG, lfo] };
    if (!on) g.gain.value = 0;
    riverNodes = k.keep(mk);
  }

  // ---- birds: short whistled phrases from the trees (Coral Cove) ----
  function birdSong(t: number) {
    if (k.busy("amb", t) >= 2) return;
    const m0 = k.mark();
    const v = k.gain(MIX.amb.bird * k.r(0.5, 1));
    const pn = k.pan(k.r(-0.9, 0.9));
    const send = k.gain(MIX.send.gull);
    v.connect(pn);
    pn.connect(out);
    pn.connect(send).connect(m.sfxWet);
    const notes = 3 + Math.floor(k.rand() * 4);
    const f0 = k.r(2200, 3400);
    let at = t;
    let last: OscillatorNode | null = null;
    for (let i = 0; i < notes; i++) {
      const dur = k.r(0.06, 0.16);
      const fa = f0 * k.r(0.85, 1.25), fb = fa * k.r(0.75, 1.35);
      const o = k.osc("sine", fa);
      o.frequency.setValueAtTime(fa, at);
      o.frequency.exponentialRampToValueAtTime(fb, at + dur);
      const g = k.gain(0);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(1, at + 0.012);
      g.gain.linearRampToValueAtTime(0, at + dur);
      o.connect(g).connect(v);
      o.start(at); o.stop(at + dur + 0.02);
      last = o;
      at += dur + k.r(0.03, 0.14);
    }
    k.voice(m0, at + 0.4, last!, v, "amb");
  }
  let nextBird = k.now + k.r(3, 9);

  // ---- gulls: a short series of far "kee-ow" calls ----
  function gullSeries(t: number) {
    if (k.busy("amb", t) >= 2) return;
    const m0 = k.mark();
    const v = k.gain(MIX.amb.gull * k.r(0.5, 1));
    const lp = k.filter("lowpass", 2800, 0.7);
    const pn = k.pan(k.r(-0.8, 0.8));
    const send = k.gain(MIX.send.gull);
    v.connect(lp).connect(pn);
    pn.connect(out);
    pn.connect(send).connect(m.sfxWet);
    const calls = 2 + Math.floor(k.rand() * 4);
    let at = t;
    let last: OscillatorNode | null = null;
    const f = k.r(1050, 1500);
    for (let i = 0; i < calls; i++) {
      const fi = f * (1 - i * 0.03) * k.r(0.96, 1.04);
      const long = k.rand() < 0.35;
      const dur = long ? k.r(0.4, 0.55) : k.r(0.18, 0.28);
      const o = k.osc("sawtooth", fi * 0.8);
      o.frequency.setValueAtTime(fi * 0.8, at);
      o.frequency.linearRampToValueAtTime(fi * 1.22, at + 0.06);
      o.frequency.exponentialRampToValueAtTime(fi * 0.72, at + dur);
      const bp = k.filter("bandpass", fi * 1.9, 1.4);
      const rough = k.osc("sine", k.r(32, 48));
      const rg = k.gain(fi * 0.035);
      rough.connect(rg).connect(o.frequency);
      const g = k.gain(0);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(1, at + 0.03);
      g.gain.setValueAtTime(0.9, at + dur * 0.6);
      g.gain.linearRampToValueAtTime(0, at + dur);
      o.connect(bp).connect(g).connect(v);
      o.start(at); o.stop(at + dur + 0.02);
      rough.start(at); rough.stop(at + dur + 0.02);
      last = o;
      at += dur + k.r(0.12, 0.4);
    }
    k.voice(m0, at + 0.5, last!, v, "amb");
  }

  return {
    setBeach(b) {
      beach = b;
      const bs = BEACH_SOUND[b];
      buildCrickets(bs.crickets);
      buildVolcano(bs.volcano);
      buildRiver(!!bs.river, !!bs.cicadas);
    },
    gull() { gullSeries(k.now + 0.02); },
    steam() { if (!volc) buildVolcano(true); steamBurst(k.now + 0.02); },

    update(now, dt) {
      const bs = BEACH_SOUND[beach];
      // Crickets are scheduled a little ahead, between control ticks.
      for (const c of crickets) {
        if (c.next < now + 0.25) {
          const t = Math.max(c.next, now + 0.01);
          if (c.left <= 0) {
            c.left = 4 + Math.floor(k.rand() * 12);
            c.next = t + k.r(2.5, 9);
            continue;
          }
          c.left--;
          cricketChirp(c, t, MIX.amb.cricket * k.r(0.6, 1));
          c.next = t + k.r(0.62, 0.8);
        }
      }
      control += dt;
      if (control < CONTROL_EVERY) return;
      control = 0;

      const w = bs.wind;
      if (gust.tick(now)) {
        const g = 1 + (gust.v - 1) * w.gust;
        p.wind.to(MIX.amb.wind * w.level * g, now, gust.tau);
        p.windF.to(w.f * (0.8 + 0.4 * g), now, gust.tau);
        p.low.to(MIX.amb.wind * w.low * Math.max(0, g - 0.6) * 1.5, now, gust.tau * 0.6);
      }
      if (whistleDrift.tick(now)) {
        p.whistleF.to(whistleDrift.v, now, whistleDrift.tau);
        p.whistle.to(MIX.amb.whistle * w.whistle * k.r(0, 1), now, whistleDrift.tau);
      }
      if (panDrift.tick(now)) p.pan.to(panDrift.v, now, panDrift.tau);

      if (bs.gulls > 0 && now >= nextGull) {
        gullSeries(now + 0.05);
        nextGull = now + k.r(0.4, 1.6) * 60 / bs.gulls;
      }
      if ((bs.birds ?? 0) > 0 && now >= nextBird) {
        birdSong(now + 0.05);
        nextBird = now + k.r(0.4, 1.6) * 60 / (bs.birds ?? 1);
      }
      if (river) {
        if (bs.river && babble.tick(now)) river.g.gain.setTargetAtTime(MIX.amb.river * babble.v, now, babble.tau * 0.5);
        if (bs.river && babbleF.tick(now)) river.bp.frequency.setTargetAtTime(babbleF.v, now, babbleF.tau * 0.5);
        if (bs.cicadas && cicadaDrift.tick(now)) river.cg.gain.setTargetAtTime(MIX.amb.cicada * Math.max(0, cicadaDrift.v * 1.4 - 0.4), now, cicadaDrift.tau * 0.4);
      }
      if (volc) {
        if (rumbleDrift.tick(now)) volc.g.gain.setTargetAtTime(MIX.amb.rumble * rumbleDrift.v, now, rumbleDrift.tau);
        if (now >= nextSteam) { steamBurst(now + 0.05); nextSteam = now + k.r(9, 22); }
      }
    },
  };
}


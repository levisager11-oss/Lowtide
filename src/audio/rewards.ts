// Sounds of the game rewarding (or gently refusing) the player: the hut's brass bell, the warm
// chime of a found treasure, shells counted, stars, unlocks, goals, a denied knock and the end of
// a run. Tunes are in the key of the beach's music so they never clash with it.
import { Kit, burst, midiHz, modal, tauOf, tone } from "./kit";
import type { Master } from "./master";
import { MIX, type BeachSound } from "./mix";
import { note } from "./music";

export interface Rewards {
  bell(): void;
  found(first: boolean): void;
  shells(delta: number): void;
  star(): void;
  unlock(): void;
  goal(): void;
  denied(): void;
  survived(): void;
  end(): void;
}

// A small brass bell: hum, prime, tierce (a minor third), quint, nominal and the upper partials,
// each with its own decay; a few doubled with a slight detune so the tail beats and shimmers.
const BELL_PRIME = 523;
const BELL = [
  // ratio, amplitude, decay (s), beat (Hz, 0: none)
  [0.5, 0.32, 7, 0.7],
  [1.0, 0.5, 5.5, 1.3],
  [1.188, 0.42, 4.5, 0],
  [1.507, 0.16, 2.6, 0],
  [2.0, 0.55, 3.8, 2.1],
  [2.514, 0.24, 1.9, 0],
  [2.662, 0.17, 1.6, 0],
  [3.011, 0.13, 1.2, 0],
  [4.07, 0.09, 0.8, 0],
] as const;

export function createRewards(k: Kit, m: Master, key: () => BeachSound["music"]): Rewards {
  const out = m.bus.reward;

  function open(level: number, send: number) {
    const m0 = k.mark();
    const o = k.gain(level);
    o.connect(out);
    if (send > 0) { const s = k.gain(send); o.connect(s).connect(m.sfxWet); }
    return { m0, o };
  }
  const full = (t: number) => k.busy("reward", t) >= 6;

  /** Notes of the beach's resolving chord, `oct` octaves above the root. */
  const home = (i: number, oct = 1) => {
    const ms = key();
    const h = ms.home;
    return ms.root + 12 * oct + h[Math.min(i, h.length - 1)];
  };

  return {
    bell() {
      const t = k.now + 0.01;
      const { m0, o } = open(MIX.reward.bell, MIX.send.bell);
      const t2 = t + 0.52;
      let last: OscillatorNode | null = null;
      for (const [ratio, amp, dec, beat] of BELL) {
        const twins = beat > 0 ? 2 : 1;
        for (let w = 0; w < twins; w++) {
          const osc = k.osc("sine", BELL_PRIME * ratio + w * beat);
          const g = k.gain(0);
          const a = (amp * (w ? 0.45 : 1));
          const tau = tauOf(dec);
          // First strike, then a second, softer one as the bell swings back.
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(a, t + 0.002);
          g.gain.setTargetAtTime(0, t + 0.002, tau);
          g.gain.setTargetAtTime(a * 0.72, t2, 0.002);
          g.gain.setTargetAtTime(0, t2 + 0.01, tau);
          osc.connect(g).connect(o);
          osc.start(t);
          osc.stop(t2 + dec + 0.1);
          if (ratio === 0.5 && w === 0) last = osc;
        }
      }
      for (const s of [t, t2]) {
        burst(k, o, s, { buf: "white", type: "bandpass", f: 3800, q: 1.2, d: 0.03, level: s === t ? 0.35 : 0.25 });
        tone(k, o, s, { f: 6300, d: 0.06, level: 0.06 });
      }
      k.voice(m0, t2 + 7.2, last!, o, "reward");
    },

    found(first) {
      const t = k.now + 0.01;
      if (full(t)) return;
      const { m0, o } = open(MIX.reward.chime * (first ? 0.88 : 1), MIX.send.chime);
      const seq = first ? [0, 1, 2, 3, 4, 2, 4] : [0, 1, 3];
      const gap = first ? 0.09 : 0.075;
      let last: AudioScheduledSourceNode | null = null;
      seq.forEach((h, i) => {
        const oct = first && i >= 5 ? 2 : 1;
        last = note(k, o, t + i * gap, home(h, oct), first && i === seq.length - 1 ? 1 : 0.75, "celesta", first && i === seq.length - 1 ? 2.6 : 1.4);
      });
      if (first) {
        // A soft glow under it.
        for (const h of [0, 1, 3]) tone(k, o, t + 0.05, { type: "triangle", f: midiHz(home(h, 0)), a: 0.3, d: 2.5, level: 0.18 });
      }
      const end = t + seq.length * gap + (first ? 2.8 : 1.6);
      k.voice(m0, end, last!, o, "reward");
    },

    shells(delta) {
      const t = k.now + 0.01;
      if (full(t) || delta === 0) return;
      const n = Math.min(10, Math.max(2, Math.round(Math.abs(delta) / 3) + 2));
      const { m0, o } = open(MIX.reward.shells * (delta < 0 ? 0.7 : 1), MIX.send.reward * 0.3);
      let at = t;
      let last: OscillatorNode | null = null;
      for (let i = 0; i < n; i++) {
        // A shell clicking on shells.
        const f = k.r(2400, 4200) * (delta < 0 ? 0.8 : 1);
        last = modal(k, o, at, [f, f * 1.73, f * 2.9], [1, 0.5, 0.25], [0.04, 0.025, 0.015], k.r(0.5, 1));
        at += k.r(0.03, 0.065);
      }
      k.voice(m0, at + 0.2, last!, o, "reward");
    },

    star() {
      const t = k.now + 0.01;
      if (full(t)) return;
      const { m0, o } = open(MIX.reward.star, MIX.send.chime);
      note(k, o, t, home(1, 2), 0.8, "celesta", 1.2);
      const last = note(k, o, t + 0.08, home(3, 2), 1, "celesta", 1.6);
      for (let i = 0; i < 3; i++) tone(k, o, t + 0.12 + i * 0.05, { f: k.r(5000, 7500), d: 0.12, level: 0.12 });
      k.voice(m0, t + 1.9, last, o, "reward");
    },

    unlock() {
      const t = k.now + 0.01;
      if (full(t)) return;
      const { m0, o } = open(MIX.reward.unlock, MIX.send.chime);
      const seq = [0, 1, 3, 4];
      let last: AudioScheduledSourceNode | null = null;
      seq.forEach((h, i) => { last = note(k, o, t + i * 0.11, home(h, 1), 0.7 + i * 0.1, "marimba", i === seq.length - 1 ? 2 : 0.9); });
      last = note(k, o, t + 0.44, home(0, 2), 0.8, "celesta", 2.4);
      k.voice(m0, t + 3, last!, o, "reward");
    },

    goal() {
      const t = k.now + 0.01;
      if (full(t)) return;
      const { m0, o } = open(MIX.reward.goal, MIX.send.chime);
      note(k, o, t, home(1, 1), 0.8, "marimba", 0.8);
      const last = note(k, o, t + 0.1, home(3, 1), 1, "marimba", 1.2);
      k.voice(m0, t + 1.4, last, o, "reward");
    },

    denied() {
      const t = k.now + 0.005;
      if (full(t)) return;
      const { m0, o } = open(MIX.reward.denied, 0);
      const lp = k.filter("lowpass", 1200, 0.7);
      lp.connect(o);
      modal(k, lp, t, [260, 260 * 2.3, 260 * 3.9], [1, 0.4, 0.15], [0.1, 0.05, 0.03], 1);
      const last = modal(k, lp, t + 0.11, [236, 236 * 2.3, 236 * 3.9], [1, 0.4, 0.15], [0.12, 0.05, 0.03], 0.8);
      k.voice(m0, t + 0.4, last, o, "reward");
    },

    survived() {
      const t = k.now + 0.01;
      if (full(t)) return;
      const { m0, o } = open(MIX.reward.chime * 0.8, MIX.send.chime);
      let last: AudioScheduledSourceNode | null = null;
      [0, 1, 2, 3].forEach((h, i) => { last = note(k, o, t + i * 0.13, home(h, 1), 0.6 + 0.1 * i, "marimba", 1.5); });
      k.voice(m0, t + 2.2, last!, o, "reward");
    },

    end() {
      // The run is over: a slow, gentle phrase that comes to rest. Never a "fail" sound.
      const t = k.now + 0.05;
      const { m0, o } = open(MIX.reward.end, MIX.send.chime);
      const ms = key();
      const sc = ms.scale;
      const steps = [4, 3, 2, 1, 0];
      let last: AudioScheduledSourceNode | null = null;
      steps.forEach((s, i) => {
        const midi = ms.root + 12 + sc[s % sc.length];
        last = note(k, o, t + i * 0.34, midi, 0.75 - i * 0.05, "marimba", i === steps.length - 1 ? 3 : 1.2);
      });
      tone(k, o, t + 4 * 0.34, { type: "triangle", f: midiHz(ms.root - 12), a: 0.2, d: 3.5, level: 0.25 });
      k.voice(m0, t + 5.5, last!, o, "reward");
    },
  };
}

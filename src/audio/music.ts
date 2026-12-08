// A soft generative music layer per beach: a slow pad of changing chords, and short phrases of a
// plucked or mallet-like voice in the beach's scale that leave plenty of space between them.
// Calm while building; during the surge the chords change faster, a quiet ostinato and pulse
// tighten it, the melody thins out. A survived tide resolves warmly. Off when music volume is 0.
import type { BeachId, } from "../core/catalog";
import type { Phase } from "../core/contracts";
import { Kit, midiHz, tone, tauOf } from "./kit";
import type { Master } from "./master";
import { BEACH_SOUND, MIX, type VoiceKind } from "./mix";

const LOOKAHEAD = 0.35;

/**
 * One note of a synthesized instrument (a few sine partials with their own decays and a soft
 * strike). `decay` is the main partial's time to silence. Returns the longest-lived oscillator.
 */
export function note(k: Kit, out: AudioNode, t: number, midi: number, vel: number, voice: VoiceKind, decay?: number): OscillatorNode {
  const f = midiHz(midi);
  const lvl = vel;
  switch (voice) {
    case "marimba": {
      const d = decay ?? 1.1;
      tone(k, out, t, { f: f * 3.93, d: 0.12, level: lvl * 0.22, a: 0.002 });
      tone(k, out, t, { f: f * 9.8, d: 0.02, level: lvl * 0.04, a: 0.001 });
      return tone(k, out, t, { f, d, level: lvl, a: 0.003 });
    }
    case "kalimba": {
      const d = decay ?? 1.5;
      tone(k, out, t, { f: f * 5.92, d: 0.15, level: lvl * 0.16, a: 0.001 });
      tone(k, out, t, { type: "triangle", f: f * 2, d: 0.4, level: lvl * 0.08, a: 0.002 });
      return tone(k, out, t, { f, d, level: lvl, a: 0.002 });
    }
    case "glass": {
      const d = decay ?? 2.6;
      tone(k, out, t, { f: f * 2.76, d: d * 0.4, level: lvl * 0.12, a: 0.02 });
      tone(k, out, t, { f: f * 5.4, d: d * 0.15, level: lvl * 0.04, a: 0.01 });
      return tone(k, out, t, { f, d, level: lvl, a: 0.025 });
    }
    case "celesta": {
      const d = decay ?? 1.6;
      tone(k, out, t, { f: f * 3.006, d: d * 0.3, level: lvl * 0.18, a: 0.002 });
      tone(k, out, t, { f: f * 4.07, d: d * 0.15, level: lvl * 0.07, a: 0.001 });
      return tone(k, out, t, { f, d, level: lvl, a: 0.002 });
    }
    case "lowmallet": {
      const d = decay ?? 1.3;
      tone(k, out, t, { f: f * 2.92, d: 0.25, level: lvl * 0.15, a: 0.002 });
      return tone(k, out, t, { type: "triangle", f, d, level: lvl * 0.9, a: 0.004 });
    }
  }
}

const PATTERNS: number[][] = [
  [2, 2, 4], [1, 1, 2, 4], [3, 1, 4], [2, 1, 1, 2, 2], [4, 4], [1, 1, 1, 1, 4], [2, 2, 2, 2], [3, 3, 2], [2, 6],
];
const MOVES = [-2, -1, -1, -1, 0, 1, 1, 1, 2, 3, -3];

interface Pad { g: GainNode; oscs: OscillatorNode[]; end: number; }
interface NoteEv { at: number; idx: number; vel: number; len: number; }

export interface Music {
  update(now: number, active: boolean): void;
  setBeach(b: BeachId): void;
  phase(p: Phase): void;
  /** A survived tide: resolve warmly at the next step. */
  resolve(): void;
  /** The run ended: rest for a while. */
  rest(seconds: number): void;
  /** After a pause: don't try to catch up. */
  resync(now: number): void;
}

export function createMusic(k: Kit, m: Master): Music {
  const mk = k.mark();
  const buses: GainNode[] = [];
  const send = k.gain(MIX.music.send);
  send.connect(m.musicWet);
  for (const p of [-0.45, 0, 0.45]) {
    const g = k.gain(1);
    const pn = k.pan(p);
    g.connect(pn);
    pn.connect(m.bus.music);
    pn.connect(send);
    buses.push(g);
  }
  k.keep(mk);

  let beach: BeachId = "dunes";
  let surge = false;
  let running = false;
  let next = 0;          // time of the next eighth
  let step = 0;          // eighths since start
  let chord = 0, chordStep = 0, chordLen = 16;
  let restUntil = 4;
  let queue: NoteEv[] = [];
  let lastIdx = 4;
  let lastShape: number[] | null = null;
  let resolving = false;
  let quietUntil = 0;
  const pads: Pad[] = [];

  const style = () => BEACH_SOUND[beach].music;
  const eighth = () => 30 / (style().bpm * (surge ? 1.12 : 1));
  const scaleMidi = (idx: number) => {
    const s = style();
    const L = s.scale.length;
    const o = Math.floor(idx / L);
    return s.root + s.scale[((idx % L) + L) % L] + 12 * o;
  };

  function pad(t: number, semis: readonly number[], dur: number, level: number) {
    const s = style();
    const m0 = k.mark();
    const lp = k.filter("lowpass", s.padCut * (surge ? 0.65 : 1), 0.5);
    const g = k.gain(0);
    lp.connect(g).connect(buses[1]);
    const oscs: OscillatorNode[] = [];
    const att = surge ? 1.2 : 2.8;
    const rel = 3.5;
    for (const sm of semis) {
      const f = midiHz(s.root - 12 + sm);
      for (let w = 0; w < 2; w++) {
        const o = k.osc(w ? "triangle" : "sawtooth", f);
        o.detune.value = w ? 7 : -7;
        o.connect(lp);
        o.start(t);
        o.stop(t + dur + rel + 0.5);
        oscs.push(o);
      }
    }
    const lvl = level / Math.sqrt(semis.length);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(lvl, t + att);
    g.gain.setValueAtTime(lvl, t + dur);
    g.gain.setTargetAtTime(0, t + dur, tauOf(rel));
    k.voice(m0, t + dur + rel + 0.5, oscs[0], g, "music");
    pads.push({ g, oscs, end: t + dur + rel });
  }

  function releasePads(now: number) {
    for (const p of pads) {
      p.g.gain.cancelScheduledValues(now);
      p.g.gain.setTargetAtTime(0, now, 0.4);
      for (const o of p.oscs) { try { o.stop(now + 2.5); } catch { /* gone */ } }
    }
    pads.length = 0;
  }

  function play(t: number, midi: number, vel: number, len: number, voice?: VoiceKind, bus?: number) {
    if (k.busy("music", t) >= 18) return;
    const s = style();
    const m0 = k.mark();
    const o = k.gain(MIX.music.note);
    o.connect(buses[bus ?? Math.floor(k.rand() * 3)]);
    const last = note(k, o, t + k.r(0, 0.012), midi, vel, voice ?? s.voice, len);
    k.voice(m0, t + len + 0.3, last, o, "music");
  }

  function newPhrase() {
    const s = style();
    const L = s.scale.length;
    let shape: number[];
    const reuse = lastShape && k.rand() < 0.3;
    const pat = reuse ? lastShape!.slice() : k.pick(PATTERNS);
    shape = pat;
    let idx = reuse ? lastIdx + k.pick([-1, 1, 2]) : lastIdx + k.pick([-2, -1, 0, 1, 2]);
    let at = step;
    queue = [];
    for (let i = 0; i < shape.length; i++) {
      idx = Math.max(0, Math.min(2 * L, idx + (i === 0 ? 0 : k.pick(MOVES))));
      queue.push({ at, idx, vel: (i === 0 ? 0.85 : 0.6) * k.r(0.8, 1.1), len: Math.min(3, shape[i] * eighth() * 2.2) });
      at += shape[i];
    }
    // End on a note of the chord where possible (it settles the phrase).
    const lastEv = queue[queue.length - 1];
    const ch = s.chords[chord];
    for (let d = 0; d < 3; d++) {
      const pc = ((scaleMidi(lastEv.idx + d) - s.root) % 12 + 12) % 12;
      if (ch.some((c) => ((c % 12) + 12) % 12 === pc)) { lastEv.idx += d; break; }
    }
    lastEv.len = Math.min(3.2, lastEv.len * 1.5);
    lastIdx = lastEv.idx;
    lastShape = shape;
    restUntil = at + (surge ? 8 : 4 + Math.floor(k.rand() * 10));
  }

  function tick(t: number) {
    const s = style();
    // Chords.
    if (step >= chordStep + chordLen || resolving) {
      chordStep = step;
      if (resolving) {
        resolving = false;
        chordLen = 32;
        pad(t, s.home.slice(0, 4), chordLen * eighth(), MIX.music.pad * 1.3);
        play(t, s.root - 12, 0.8, 3, "lowmallet", 1);
        s.home.forEach((h, i) => play(t + i * eighth(), s.root + h, 0.55 + i * 0.08, i === s.home.length - 1 ? 3.2 : 1.6, s.voice, i % 3));
        queue = [];
        restUntil = step + 24;
        chord = 0;
      } else {
        chord = (chord + 1 + (k.rand() < 0.25 ? 1 : 0)) % s.chords.length;
        chordLen = surge ? 8 : 16;
        pad(t, s.chords[chord], chordLen * eighth() + 0.5, MIX.music.pad * (surge ? 0.6 : 1));
        if (k.rand() < (surge ? 1 : 0.5)) {
          const m0 = k.mark();
          const o = k.gain(MIX.music.bass);
          o.connect(buses[1]);
          const last = tone(k, o, t, { type: "triangle", f: midiHz(s.root - 24 + (((s.chords[chord][0] % 12) + 12) % 12)), a: 0.02, d: 2.4, level: 1 });
          k.voice(m0, t + 2.6, last, o, "music");
        }
      }
    }
    // Surge: a quiet ostinato on the chord and a soft pulse on the beat.
    if (surge) {
      const ch = s.chords[chord];
      const pos = step % 8;
      const semis = ch[[0, 1, 2, 1, 3, 1, 2, 1][pos] % ch.length];
      play(t, s.root + semis, pos === 0 ? 0.5 : 0.3, 0.35, "lowmallet", pos % 2 ? 0 : 2);
      if (step % 2 === 0) {
        const m0 = k.mark();
        const o = k.gain(MIX.music.pulse * (step % 8 === 0 ? 1 : 0.6));
        o.connect(buses[1]);
        const last = tone(k, o, t, { f: midiHz(s.root - 24), f1: midiHz(s.root - 26), glide: 0.1, a: 0.004, d: 0.3, level: 1 });
        k.voice(m0, t + 0.4, last, o, "music");
      }
    }
    // Melody.
    if (queue.length === 0 && step >= restUntil && t >= quietUntil) {
      if (k.rand() < s.density * (surge ? 0.45 : 1)) newPhrase();
      else restUntil = step + 4 + Math.floor(k.rand() * 6);
    }
    while (queue.length && queue[0].at <= step) {
      const ev = queue.shift()!;
      if (ev.at === step) play(t, scaleMidi(ev.idx), ev.vel, ev.len);
    }
  }

  return {
    setBeach(b) {
      if (b === beach) return;
      beach = b;
      queue = [];
      lastShape = null;
      lastIdx = 4;
      chord = 0;
      chordStep = -1e9; // change chord at the next step
    },
    phase(p) {
      const s = p === "surge";
      if (s !== surge) { surge = s; chordStep = -1e9; queue = []; }
    },
    resolve() { resolving = true; },
    rest(seconds) {
      quietUntil = k.now + seconds;
      queue = [];
      releasePads(k.now);
      chordStep = -1e9;
    },
    resync(now) { next = Math.max(next, now + 0.1); },
    update(now, active) {
      if (!active) {
        if (running) { running = false; releasePads(now); queue = []; }
        return;
      }
      if (!running) {
        running = true;
        next = now + 0.2;
        chordStep = -1e9;
      }
      if (next < now - 0.5) next = now + 0.05; // fell behind (a stall): skip ahead
      if (now < quietUntil) { next = Math.max(next, now); }
      while (next < now + LOOKAHEAD) {
        if (next >= quietUntil) tick(next);
        next += eighth();
        step++;
      }
      // Forget pads that have ended.
      for (let i = pads.length - 1; i >= 0; i--) if (pads[i].end < now) pads.splice(i, 1);
    },
  };
}

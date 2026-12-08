// Shared building blocks for every sound: the noise buffers, node makers that keep count of
// what is alive, small envelopes and the few primitives (a decaying partial, a filtered noise
// burst) that most one-shots are made of. Works on any BaseAudioContext, so every sound can
// also be rendered offline.
import { rng } from "../core/noise";

export type Tag = "sea" | "amb" | "sand" | "fx" | "reward" | "ui" | "music";

interface VoiceRec { end: number; n: number; tag: Tag; }

/** Builds a mono or stereo noise buffer whose end runs smoothly into its start, so loops never click. */
function loopBuffer(ctx: BaseAudioContext, seconds: number, channels: number, fill: (out: Float32Array, rand: () => number) => void, seed: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(seconds * sr);
  const fade = Math.floor(0.25 * sr);
  const buf = ctx.createBuffer(channels, len, sr);
  const tmp = new Float32Array(len + fade);
  for (let c = 0; c < channels; c++) {
    const rand = rng(seed + c * 7919);
    fill(tmp, rand);
    // Remove any offset, then fold the extra tail over the start.
    let mean = 0;
    for (let i = 0; i < tmp.length; i++) mean += tmp[i];
    mean /= tmp.length;
    let peak = 1e-9;
    const out = buf.getChannelData(c);
    for (let i = 0; i < len; i++) {
      let v = tmp[i] - mean;
      if (i < fade) {
        const w = i / fade;
        v = v * w + (tmp[len + i] - mean) * (1 - w);
      }
      out[i] = v;
      const a = v < 0 ? -v : v;
      if (a > peak) peak = a;
    }
    const norm = 0.9 / peak;
    for (let i = 0; i < len; i++) out[i] *= norm;
  }
  return buf;
}

const fillWhite = (o: Float32Array, r: () => number) => { for (let i = 0; i < o.length; i++) o[i] = r() * 2 - 1; };
const fillPink = (o: Float32Array, r: () => number) => {
  // Paul Kellet's economy pink filter.
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < o.length; i++) {
    const w = r() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    o[i] = b0 + b1 + b2 + w * 0.1848;
  }
};
const fillBrown = (o: Float32Array, r: () => number) => {
  let y = 0;
  for (let i = 0; i < o.length; i++) {
    y = 0.996 * y + (r() * 2 - 1) * 0.06;
    o[i] = y;
  }
};
/** Sparse clicks of very different sizes: under a band-pass it is grit, fizz or pebbles. */
const fillCrackle = (o: Float32Array, r: () => number) => {
  o.fill(0);
  const p = 2600 / 48000;
  for (let i = 0; i < o.length - 4; i++) {
    if (r() < p) {
      const u = r();
      const a = (r() < 0.5 ? -1 : 1) * (0.05 + 0.95 * u * u * u);
      o[i] += a; o[i + 1] -= 0.55 * a; o[i + 2] += 0.25 * a; o[i + 3] -= 0.08 * a;
    }
  }
};

/** A generated room for the reverb: a dark, soft decay of about two seconds. */
export function makeImpulse(ctx: BaseAudioContext, seconds = 2.2, seed = 99): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(seconds * sr);
  const buf = ctx.createBuffer(2, len, sr);
  const pre = Math.floor(0.018 * sr);
  for (let c = 0; c < 2; c++) {
    const r = rng(seed + c * 31);
    const out = buf.getChannelData(c);
    let lp = 0;
    for (let i = pre; i < len; i++) {
      const t = (i - pre) / sr;
      const env = Math.exp(-t / 0.36) * (t < 0.04 ? t / 0.04 : 1);
      // The longer it rings, the darker it gets.
      const a = 0.85 * Math.exp(-t / 0.5) + 0.08;
      lp += a * ((r() * 2 - 1) - lp);
      out[i] = lp * env;
    }
    // A few early reflections.
    for (let k = 0; k < 6; k++) {
      const at = pre + Math.floor((0.008 + r() * 0.07) * sr);
      out[at] += (r() < 0.5 ? -1 : 1) * (0.5 - k * 0.06);
    }
    let e = 0;
    for (let i = 0; i < len; i++) e += out[i] * out[i];
    const norm = 1 / Math.sqrt(e / 2.5);
    for (let i = 0; i < len; i++) out[i] *= norm;
  }
  return buf;
}

export class Kit {
  readonly ctx: BaseAudioContext;
  readonly rand: () => number;
  /** Stereo white noise (5 s), stereo pink (10 s), stereo brown (9 s), mono crackle (3 s). Different lengths so their loops never line up. */
  readonly white: AudioBuffer;
  readonly pink: AudioBuffer;
  readonly brown: AudioBuffer;
  readonly crackle: AudioBuffer;
  /** Nodes in graphs that stay (beds, buses). */
  persistent = 0;
  peak = 0;
  private made = 0;
  private voices: VoiceRec[] = [];

  constructor(ctx: BaseAudioContext, seed = 1) {
    this.ctx = ctx;
    this.rand = rng(seed);
    this.white = loopBuffer(ctx, 5, 2, fillWhite, seed + 101);
    this.pink = loopBuffer(ctx, 10, 2, fillPink, seed + 202);
    this.brown = loopBuffer(ctx, 9, 2, fillBrown, seed + 303);
    this.crackle = loopBuffer(ctx, 3, 1, fillCrackle, seed + 404);
  }

  get now(): number { return this.ctx.currentTime; }

  // ---- node makers (each one counted) ----
  gain(v = 1): GainNode { this.made++; const g = this.ctx.createGain(); g.gain.value = v; return g; }
  filter(type: BiquadFilterType, f: number, q = 0.707): BiquadFilterNode {
    this.made++;
    const n = this.ctx.createBiquadFilter();
    n.type = type; n.frequency.value = f; n.Q.value = q;
    return n;
  }
  osc(type: OscillatorType, f: number): OscillatorNode {
    this.made++;
    const o = this.ctx.createOscillator();
    o.type = type; o.frequency.value = f;
    return o;
  }
  /** A buffer source; noise buffers start at a random place so no two sound alike. */
  src(buf: AudioBuffer, loop = true, rate = 1): AudioBufferSourceNode {
    this.made++;
    const s = this.ctx.createBufferSource();
    s.buffer = buf; s.loop = loop; s.playbackRate.value = rate;
    return s;
  }
  pan(p = 0): StereoPannerNode { this.made++; const n = this.ctx.createStereoPanner(); n.pan.value = p; return n; }

  /** Start a looping noise source at a random point in its buffer. */
  startAt(s: AudioBufferSourceNode, t: number): void {
    s.start(t, this.rand() * (s.buffer ? s.buffer.duration * 0.95 : 0));
  }

  // ---- accounting ----
  mark(): number { return this.made; }
  /** Everything made since `mark` belongs to a graph that stays. */
  keep(mark: number): number { const n = this.made - mark; this.persistent += n; return n; }
  release(n: number): void { this.persistent -= n; }
  /**
   * Everything made since `mark` is one voice that lives until `end`. When `last` (its
   * longest source) ends, `out` is unhooked so the whole voice can be collected.
   */
  voice(mark: number, end: number, last: AudioScheduledSourceNode, out: AudioNode, tag: Tag): void {
    this.voices.push({ end, n: this.made - mark, tag });
    last.onended = () => { try { out.disconnect(); } catch { /* already gone */ } };
  }
  /** How many voices of a family are still sounding (for caps). */
  busy(tag: Tag, now: number): number {
    let c = 0;
    const v = this.voices;
    for (let i = 0; i < v.length; i++) if (v[i].tag === tag && v[i].end > now) c++;
    return c;
  }
  /** Nodes alive right now (persistent graphs plus voices still sounding). */
  live(now: number): number {
    const v = this.voices;
    let w = 0, n = 0;
    for (let i = 0; i < v.length; i++) {
      if (v[i].end > now) { n += v[i].n; v[w++] = v[i]; }
    }
    v.length = w;
    const total = this.persistent + n;
    if (total > this.peak) this.peak = total;
    return total;
  }
  voiceCount(now: number): number { this.live(now); return this.voices.length; }

  // ---- small helpers ----
  /** Random number between a and b. */
  r(a: number, b: number): number { return a + (b - a) * this.rand(); }
  pick<T>(list: readonly T[]): T { return list[Math.floor(this.rand() * list.length) % list.length]; }
}

/** An AudioParam that only takes a new target when it really changed (keeps the automation list short). */
export class Smooth {
  last = NaN;
  constructor(readonly p: AudioParam) {}
  to(v: number, now: number, tau: number): void {
    if (this.last === this.last && !(Math.abs(v - this.last) > 1e-4 * (Math.abs(v) + 1e-3))) return;
    this.last = v;
    this.p.setTargetAtTime(v, now, tau);
  }
  set(v: number, now: number): void {
    this.last = v;
    this.p.cancelScheduledValues(now);
    this.p.setValueAtTime(v, now);
  }
}

/**
 * Slow random movement: every few seconds a new value between lo and hi. Read `.v` (the target)
 * and `.tau` (how quickly to glide there). No audio nodes, so it costs nothing.
 */
export class Drift {
  v: number;
  tau = 1;
  private next = 0;
  constructor(private k: Kit, private lo: number, private hi: number, private tMin: number, private tMax: number) {
    this.v = (lo + hi) / 2;
  }
  /** True when it just picked a new value. */
  tick(now: number): boolean {
    if (now < this.next) return false;
    const dur = this.k.r(this.tMin, this.tMax);
    this.next = now + dur;
    this.v = this.k.r(this.lo, this.hi);
    this.tau = dur / 3;
    return true;
  }
  reset(now: number): void { this.next = now; }
}

// ---- primitives (callers group them into a voice) ----

/** Exponential decay to silence in `d` seconds (-60 dB). */
export const tauOf = (d: number): number => d / 6.9;

export interface ToneOpts {
  type?: OscillatorType;
  f: number;
  /** Glide to this frequency over `glide` seconds. */
  f1?: number;
  glide?: number;
  /** Attack and decay (to -60 dB) in seconds. */
  a?: number;
  d: number;
  level: number;
  detune?: number;
}

/** One decaying partial. Returns its oscillator (already started and stopped). */
export function tone(k: Kit, out: AudioNode, t: number, o: ToneOpts): OscillatorNode {
  const osc = k.osc(o.type ?? "sine", o.f);
  if (o.detune) osc.detune.value = o.detune;
  if (o.f1 !== undefined) osc.frequency.setTargetAtTime(o.f1, t, (o.glide ?? 0.1) / 3);
  const g = k.gain(0);
  const a = o.a ?? 0.002;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(o.level, t + a);
  g.gain.setTargetAtTime(0, t + a, tauOf(o.d));
  osc.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + a + o.d + 0.05);
  return osc;
}

export interface BurstOpts {
  buf?: "white" | "pink" | "brown" | "crackle";
  type: BiquadFilterType;
  f: number;
  /** Sweep the filter to this frequency over the decay. */
  f1?: number;
  q?: number;
  a?: number;
  d: number;
  level: number;
  rate?: number;
  /** Hold at full level this long before decaying. */
  hold?: number;
}

/** A filtered noise burst. Returns its source (already started and stopped). */
export function burst(k: Kit, out: AudioNode, t: number, o: BurstOpts): AudioBufferSourceNode {
  const buf = o.buf === "pink" ? k.pink : o.buf === "brown" ? k.brown : o.buf === "crackle" ? k.crackle : k.white;
  const s = k.src(buf, true, o.rate ?? 1);
  const f = k.filter(o.type, o.f, o.q ?? 0.707);
  const a = o.a ?? 0.003;
  const hold = o.hold ?? 0;
  if (o.f1 !== undefined) {
    f.frequency.setValueAtTime(o.f, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t + a + hold + o.d * 0.7);
  }
  const g = k.gain(0);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(o.level, t + a);
  if (hold > 0) g.gain.setValueAtTime(o.level, t + a + hold);
  g.gain.setTargetAtTime(0, t + a + hold, tauOf(o.d));
  s.connect(f).connect(g).connect(out);
  s.start(t, k.rand() * buf.duration * 0.9);
  s.stop(t + a + hold + o.d + 0.05);
  return s;
}

/** A struck body ringing at several partials (wood, glass, metal), all from one strike. */
export function modal(k: Kit, out: AudioNode, t: number, freqs: readonly number[], amps: readonly number[], decays: readonly number[], level: number): OscillatorNode {
  let last: OscillatorNode | null = null;
  let longest = -1;
  for (let i = 0; i < freqs.length; i++) {
    const o = tone(k, out, t, { f: freqs[i], d: decays[i], level: level * amps[i], a: 0.001 });
    if (decays[i] > longest) { longest = decays[i]; last = o; }
  }
  return last!;
}

/** Pan for a world x (the camera usually looks out to sea, so +x is on the left). */
export const panOf = (x: number, half: number): number => Math.max(-1, Math.min(1, -x / half)) * 0.55;

export const midiHz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

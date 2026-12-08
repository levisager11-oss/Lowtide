// The lifeguard hut's interface: wooden paddles that knock, signs that creak in on their ropes,
// chalk on the chalkboard, a stamp for buying and a small rattle of shells. All quiet: these
// sit under the beach, never on top of it.
import { Kit, burst, modal, tone } from "./kit";
import type { Master } from "./master";
import { MIX } from "./mix";

export type UiKind = "tap" | "open" | "close" | "tab" | "buy" | "deny" | "star" | "chalk" | "sign";

export interface UiSounds { play(kind: UiKind): void; }

export function createUiSounds(k: Kit, m: Master, rewardsStar: () => void): UiSounds {
  const out = m.bus.ui;
  let lastTap = -1;

  function open(level: number) {
    const m0 = k.mark();
    const o = k.gain(level);
    const s = k.gain(MIX.send.ui);
    o.connect(out);
    o.connect(s).connect(m.sfxWet);
    return { m0, o };
  }

  /** A wooden paddle knock: a few inharmonic partials of a small plank and a click. */
  function knock(o: AudioNode, t: number, f: number, level: number, d = 0.07) {
    burst(k, o, t, { buf: "white", type: "bandpass", f: f * 3.2, q: 1.2, d: 0.008, level: 0.35 * level });
    return modal(k, o, t, [f, f * 2.41, f * 3.93], [1, 0.38, 0.14], [d, d * 0.55, d * 0.3], level);
  }

  /** Stick-slip creak: slow pulses through two woody resonances, the pulse rate wobbling. */
  function creak(o: AudioNode, t: number, dur: number, rate: number, f: number, level: number) {
    const src = k.osc("sawtooth", rate);
    src.frequency.setValueAtTime(rate * 0.8, t);
    src.frequency.linearRampToValueAtTime(rate * 1.35, t + dur * 0.4);
    src.frequency.linearRampToValueAtTime(rate * 0.9, t + dur);
    const b1 = k.filter("bandpass", f, 5);
    const b2 = k.filter("bandpass", f * 2.1, 6);
    const g = k.gain(0);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + dur * 0.2);
    g.gain.setValueAtTime(level * 0.8, t + dur * 0.7);
    g.gain.linearRampToValueAtTime(0, t + dur);
    src.connect(b1).connect(g);
    src.connect(b2).connect(g);
    g.connect(o);
    src.start(t); src.stop(t + dur + 0.02);
    return src;
  }

  return {
    play(kind) {
      const t = k.now + 0.003;
      if (k.busy("ui", t) >= 8) return;
      let last: AudioScheduledSourceNode;
      let end = t + 0.3;
      switch (kind) {
        case "tap": case "tab": {
          // Rapid taps get a little softer so a flurry never gets loud.
          const soft = t - lastTap < 0.12 ? 0.6 : 1;
          lastTap = t;
          const { m0, o } = open((kind === "tap" ? MIX.ui.tap : MIX.ui.tab) * soft);
          last = knock(o, t, kind === "tap" ? k.r(640, 720) : k.r(940, 1040), 1);
          k.voice(m0, t + 0.2, last, o, "ui");
          return;
        }
        case "open": {
          const { m0, o } = open(MIX.ui.open);
          creak(o, t, 0.22, 55, 650, 0.35);
          last = knock(o, t + 0.2, 520, 0.9, 0.09);
          k.voice(m0, t + 0.45, last, o, "ui");
          return;
        }
        case "close": {
          const { m0, o } = open(MIX.ui.close);
          burst(k, o, t, { buf: "white", type: "bandpass", f: 1800, f1: 900, q: 0.8, a: 0.02, d: 0.08, level: 0.25 });
          last = knock(o, t + 0.05, 470, 1, 0.08);
          k.voice(m0, t + 0.3, last, o, "ui");
          return;
        }
        case "sign": {
          // A sign arriving on its ropes: the rope stretches, the hook creaks, it knocks twice and settles.
          const { m0, o } = open(MIX.ui.sign);
          creak(o, t, 0.5, 140, 1150, 0.22);
          burst(k, o, t, { buf: "white", type: "bandpass", f: 2600, q: 0.8, a: 0.1, d: 0.35, level: 0.06 });
          creak(o, t + 0.12, 0.45, 48, 600, 0.35);
          knock(o, t + 0.5, 430, 0.9, 0.1);
          last = knock(o, t + 0.78, 445, 0.45, 0.08);
          end = t + 1;
          k.voice(m0, end, last, o, "ui");
          return;
        }
        case "chalk": {
          // Two to four strokes of chalk: a scratchy band of noise, chopped by the grain of the board.
          const { m0, o } = open(MIX.ui.chalk);
          let at = t;
          const n = 2 + Math.floor(k.rand() * 3);
          last = null!;
          for (let i = 0; i < n; i++) {
            const d = k.r(0.07, 0.16);
            last = burst(k, o, at, { buf: "crackle", type: "bandpass", f: k.r(2800, 4200), q: 1.3, a: 0.015, hold: d * 0.6, d: d * 0.5, level: 1, rate: 1.8 });
            burst(k, o, at, { buf: "white", type: "bandpass", f: 5500, q: 1, a: 0.015, hold: d * 0.6, d: d * 0.4, level: 0.25 });
            at += d + k.r(0.04, 0.12);
          }
          k.voice(m0, at + 0.2, last, o, "ui");
          return;
        }
        case "buy": {
          // A rubber stamp on the price tag, then a little rattle of shells.
          const { m0, o } = open(MIX.ui.buy);
          burst(k, o, t, { buf: "pink", type: "lowpass", f: 1400, d: 0.06, level: 0.7 });
          knock(o, t, 210, 0.9, 0.08);
          tone(k, o, t, { f: 110, f1: 70, glide: 0.05, d: 0.1, level: 0.6 });
          let at = t + 0.16;
          last = null!;
          for (let i = 0; i < 6; i++) {
            const f = k.r(2600, 4300);
            last = modal(k, o, at, [f, f * 1.73], [0.5, 0.25], [0.035, 0.02], k.r(0.4, 0.8));
            at += k.r(0.03, 0.06);
          }
          k.voice(m0, at + 0.2, last, o, "ui");
          return;
        }
        case "deny": {
          const { m0, o } = open(MIX.ui.deny);
          knock(o, t, 230, 1, 0.08);
          last = knock(o, t + 0.1, 205, 0.8, 0.09);
          k.voice(m0, t + 0.35, last, o, "ui");
          return;
        }
        case "star":
          rewardsStar();
          return;
      }
    },
  };
}

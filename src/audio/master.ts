// The master chain: a bus per family of sounds, separate sound and music volumes, one shared
// generated reverb, a high-pass against rumble and offsets, and a gentle limiter so nothing clips.
// Also the shared noise beds that the sea and the wind tap (four running sources in all).
import { Kit, Smooth, makeImpulse, type Tag } from "./kit";
import { MIX } from "./mix";

export interface Master {
  /** Family buses: voices connect here. */
  bus: Record<Tag, GainNode>;
  /** Reverb input for sound effects and for music (after their volume). */
  sfxWet: GainNode;
  musicWet: GainNode;
  /** Running shared noise: stereo pink, brown and white, and mono crackle. */
  pink: AudioBufferSourceNode;
  brown: AudioBufferSourceNode;
  white: AudioBufferSourceNode;
  crackle: AudioBufferSourceNode;
  setVolumes(sound: number, music: number, now: number): void;
  /** For tests: the limiter, to read how much it is working. */
  limiter: DynamicsCompressorNode;
}

export function createMaster(k: Kit, out: AudioNode): Master {
  const m = k.mark();
  const t = k.now;

  const limiter = k.ctx.createDynamicsCompressor();
  limiter.threshold.value = -9;
  limiter.knee.value = 6;
  limiter.ratio.value = 16;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.22;
  const hp = k.filter("highpass", 24, 0.6);
  const master = k.gain(MIX.master);
  master.connect(hp).connect(limiter).connect(out);

  const sound = k.gain(0);
  const music = k.gain(0);
  const sfxWet = k.gain(0);
  const musicWet = k.gain(0);
  sound.connect(master);
  music.connect(master);

  const verb = k.ctx.createConvolver();
  verb.normalize = false;
  verb.buffer = makeImpulse(k.ctx);
  const verbOut = k.gain(MIX.reverb * 0.18);
  sfxWet.connect(verb);
  musicWet.connect(verb);
  verb.connect(verbOut).connect(master);

  const mk = (tag: Tag, to: AudioNode) => { const g = k.gain(MIX.bus[tag]); g.connect(to); return g; };
  const bus: Record<Tag, GainNode> = {
    sea: mk("sea", sound), amb: mk("amb", sound), sand: mk("sand", sound), fx: mk("fx", sound),
    reward: mk("reward", sound), ui: mk("ui", sound), music: mk("music", music),
  };

  const pink = k.src(k.pink); k.startAt(pink, t);
  const brown = k.src(k.brown); k.startAt(brown, t);
  const white = k.src(k.white); k.startAt(white, t);
  const crackle = k.src(k.crackle, true, 1); k.startAt(crackle, t);
  k.keep(m);
  k.persistent += 2; // the convolver and the limiter

  const vs = [new Smooth(sound.gain), new Smooth(sfxWet.gain), new Smooth(music.gain), new Smooth(musicWet.gain)];
  return {
    bus, sfxWet, musicWet, pink, brown, white, crackle, limiter,
    setVolumes(s, mu, now) {
      // A slider feels even when its square is the gain.
      const sg = s * s, mg = mu * mu;
      vs[0].to(sg, now, 0.05); vs[1].to(sg, now, 0.05);
      vs[2].to(mg, now, 0.08); vs[3].to(mg, now, 0.08);
    },
  };
}

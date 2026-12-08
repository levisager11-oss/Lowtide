// The emitter: small helpers that turn "spray some sand here" into particles, coloured and lit
// to belong to the beach (sand grains use the beach's own sand colours).
import * as THREE from "three";
import type { RenderCtx } from "../../core/contracts";
import { ParticlePool, PType, landingTime, type Spawn } from "./particles";
import { TOY } from "../../core/constants";

export interface Emitter {
  /** Particles born so far may use this much of the budget (low quality spawns fewer). */
  readonly density: number;
  now: number;
  spawn(s: Spawn): void;
  /** Sand colour for a moisture, with a little variation from grain to grain. */
  sand(moist: number, out?: number[]): number[];
  water(): number[];
  floor(x: number, z: number): number;
}

const WHITE = new THREE.Color(0.95, 0.98, 1);
const TOY_V = Math.sqrt(TOY);

export function createEmitter(ctx: RenderCtx, normal: ParticlePool, glow: ParticlePool, density: number): Emitter {
  const c = new THREE.Color();
  const floor = (x: number, z: number) => ctx.sim.groundAt(x, z) + ctx.sim.waterAt(x, z);
  const em: Emitter = {
    density,
    now: 0,
    spawn(s) {
      // Toy scale: every effect is sized for life-size sand; grow it with the miniature. Sizes and
      // spreads grow by TOY, speeds by its square root (same gravity, so arcs keep their shape).
      s.size *= TOY;
      if (s.size1 !== undefined) s.size1 *= TOY;
      if (s.type !== PType.Gull) { s.vx *= TOY_V; s.vy *= TOY_V; s.vz *= TOY_V; }
      const pool = s.type === PType.Sparkle || s.type === PType.Mote ? glow : normal;
      let landT = 1e6;
      if (s.land !== undefined) {
        landT = landingTime(s, floor);
        if (!isFinite(landT)) landT = 1e6;
        else s.life = Math.min(s.life, landT + s.land);
      }
      pool.spawn(s, em.now - (s.ago ?? 0), landT);
    },
    sand(moist, out = [0, 0, 0]) {
      c.copy(ctx.env.sandDry).lerp(ctx.env.sandWet, Math.min(1, Math.max(0, moist)));
      const k = 0.82 + Math.random() * 0.32;
      out[0] = c.r * k; out[1] = c.g * k; out[2] = c.b * k;
      return out;
    },
    water() {
      // Water drops pick up the sky.
      // Mostly white: spray should read as bright beads against sand and sea.
      c.copy(ctx.env.skyColor).lerp(WHITE, 0.72);
      return [c.r, c.g, c.b];
    },
    floor,
  };
  return em;
}

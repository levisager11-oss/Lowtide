// The quiet life of each beach, light on the GPU: blown sand skimming the berm on the nordic
// beach, steam curling from a few vents on the volcanic one, glowing motes drifting over the
// water on the moonlit one, and a few gulls wheeling far off over dunes and lagoon.
import type { RenderCtx } from "../../core/contracts";
import { HALF } from "../../core/constants";
import { PType } from "./particles";
import type { Emitter } from "./emit";

const R = Math.random;

/** Steam vents on the volcanic beach: just outside the plot, so they never sit in a castle. */
const VENTS: [number, number][] = [[-HALF - 0.9, -1.8], [HALF + 1.3, -3.2], [-2.6, -HALF - 1.6], [3.4, -HALF - 2.4]];

export function createAmbient(ctx: RenderCtx, em: Emitter) {
  let acc = 0;
  let gullsUntil: number[] = [];
  const col = [0, 0, 0];

  return {
    update(dt: number) {
      const beach = ctx.sim.beach;
      const d = em.density;
      acc += dt;
      if (beach === "nordic") {
        // Wisps of dry sand blown low across the berm.
        let wx = ctx.env.windX, wz = ctx.env.windZ;
        const w = Math.hypot(wx, wz);
        if (w < 2) { const k = w > 0.01 ? 2 / w : 0; wx = w > 0.01 ? wx * k : 2.5; wz = w > 0.01 ? wz * k : 0.4; }
        const n = rate(12 * d, dt);
        for (let i = 0; i < n; i++) {
          const x = (R() - 0.5) * (2 * HALF + 4), z = -HALF - 1 + R() * (HALF + 1.2);
          const y = ctx.sim.groundAt(x, z);
          if (ctx.sim.waterAt(x, z) > 0) continue;
          em.sand(0.05, col);
          const k = 0.7 + R() * 0.5;
          em.spawn({
            x, y: y + 0.008 + R() * 0.03, z, vx: wx * k, vy: 0.05 + R() * 0.05, vz: wz * k, ay: -0.08, drag: 0.4,
            life: 1.5 + R() * 1.5, r: col[0], g: col[1], b: col[2], a: 0.22 + R() * 0.15, size: 0.012, size1: 0.018,
            type: PType.Wisp, stretch: 0.9,
          });
        }
      } else if (beach === "volcanic") {
        for (const [vx, vz] of VENTS) {
          const n = rate(2.6 * d, dt);
          for (let i = 0; i < n; i++) {
            const y = ctx.sim.groundAt(vx, vz);
            em.spawn({
              x: vx + (R() - 0.5) * 0.15, y: y + 0.02, z: vz + (R() - 0.5) * 0.15,
              vx: ctx.env.windX * 0.03, vy: 0.22 + R() * 0.12, vz: ctx.env.windZ * 0.03,
              ax: ctx.env.windX * 0.04, ay: 0.02, az: ctx.env.windZ * 0.04, drag: 0.3,
              life: 4 + R() * 2.5, r: 0.85, g: 0.84, b: 0.82, a: 0.13 + R() * 0.08,
              size: 0.07 + R() * 0.05, size1: 0.45 + R() * 0.25, type: PType.Steam,
            });
          }
        }
      } else if (beach === "moonlit") {
        // Soft blue motes drifting over the water.
        const n = rate(5 * d, dt);
        const level = ctx.sim.sea.level;
        for (let i = 0; i < n; i++) {
          const x = (R() - 0.5) * 16, z = HALF - 1.5 + R() * 10;
          if (ctx.sim.waterAt(x, z) <= 0 && z < HALF) continue;
          em.spawn({
            x, y: level + 0.05 + R() * 0.5, z, vx: (R() - 0.5) * 0.05, vy: 0.02, vz: (R() - 0.5) * 0.05, ay: 0, drag: 0.5,
            life: 5 + R() * 4, r: 0.45, g: 0.8 + R() * 0.2, b: 1, a: 0.35 + R() * 0.3, size: 0.02 + R() * 0.02, type: PType.Mote,
          });
        }
      } else if (beach === "dunes" || beach === "lagoon") {
        // A few gulls wheeling far out over the sea.
        const want = Math.max(2, Math.round(5 * d));
        gullsUntil = gullsUntil.filter((t) => t > em.now);
        while (gullsUntil.length < want) {
          const life = 30 + R() * 40;
          const radius = 3 + R() * 4;
          em.spawn({
            x: (R() - 0.5) * 30, y: 5 + R() * 5, z: 12 + R() * 18, vx: radius, vy: (R() < 0.5 ? -1 : 1) * (0.18 + R() * 0.15), vz: 0,
            ay: 0, drag: 0, life, r: 0.32, g: 0.32, b: 0.34, a: 0.85, size: 0.28 + R() * 0.1, type: PType.Gull,
          });
          gullsUntil.push(em.now + life);
        }
      }
      if (beach !== "dunes" && beach !== "lagoon") gullsUntil = [];
    },
  };

  function rate(perSecond: number, dt: number): number {
    const v = perSecond * dt + R();
    return Math.floor(v);
  }
}

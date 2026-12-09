// The effects: sand spray, the pouring stream, dust, chips, droplets, crumbling clumps, splashes,
// wave spray, treasure sparkles, and the quiet life of each beach (blown sand, steam, glowing
// motes, gulls). One pooled GPU particle system; it listens to the bus by itself.
import * as THREE from "three";
import type { Events, FxSystem, RenderCtx } from "../../core/contracts";
import type { BrushKind } from "../../core/catalog";
import { HALF, TOY } from "../../core/constants";
import { ParticlePool, PType } from "./particles";
import { createEmitter, type Emitter } from "./emit";
import { createAmbient } from "./ambient";

/** Particle budgets: [normal pool, glowing pool, how many to spawn compared with "high"]. */
export const BUDGETS = {
  low: [700, 160, 0.45],
  medium: [1600, 360, 0.75],
  high: [3200, 800, 1],
} as const;

const R = Math.random;
const TAU = Math.PI * 2;

export function createFx(ctx: RenderCtx): FxSystem {
  const group = new THREE.Group();
  group.name = "fx";
  const [capN, capG, density] = BUDGETS[ctx.env.quality];
  const shared = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color(1, 1, 1) },
    uSkyColor: { value: new THREE.Color(0.5, 0.6, 0.7) },
  };
  const normal = new ParticlePool(capN, false, shared);
  const glow = new ParticlePool(capG, true, shared);
  group.add(normal.mesh, glow.mesh);
  const em = createEmitter(ctx, normal, glow, density);
  const ambient = createAmbient(ctx, em);
  let lastDt = 1 / 60;

  /** Whole particles to spawn for a rate (per second) this frame; keeps the fractions. */
  const carry = new Map<string, number>();
  function count(key: string, perSecond: number): number {
    const v = (carry.get(key) ?? 0) + perSecond * lastDt * em.density;
    const n = Math.floor(v);
    carry.set(key, v - n);
    return n;
  }
  function burst(n: number): number {
    return Math.max(1, Math.round(n * em.density));
  }

  // The direction a stroke is moving, from where it was last frame.
  let lastX = NaN, lastZ = NaN, dirX = 1, dirZ = 0;
  const col = [0, 0, 0];

  function stroke(e: Events["game:stroke"]) {
    if (!isNaN(lastX)) {
      const dx = e.x - lastX, dz = e.z - lastZ, d = Math.hypot(dx, dz);
      if (d > 0.002) { dirX = dx / d; dirZ = dz / d; }
    }
    lastX = e.x; lastZ = e.z;
    if (e.amount <= 0) return;
    const a = Math.min(1, e.amount);
    const sp = Math.min(1.5, e.speed);
    const kind: BrushKind = e.kind;
    const moist = e.moist;
    const rad = Math.max(0.03, e.radius);
    switch (kind) {
      case "scoop": {
        // Grains thrown up and away from the middle; damp sand comes out in clumps.
        const n = count("scoop", (90 + 220 * a) * (0.6 + sp * 0.6));
        for (let i = 0; i < n; i++) {
          const ang = R() * TAU, r = rad * (0.3 + R() * 0.6);
          const wet = moist > 0.3 && R() < 0.4;
          // Clumps are heavier: thrown higher and less far, in a clear arc.
          const out = wet ? 0.3 + R() * 0.45 : 0.4 + R() * 0.7, up = wet ? 1.2 + R() * 0.9 : 0.9 + R() * 1.0;
          em.sand(moist, col);
          em.spawn({
            x: e.x + Math.cos(ang) * r, y: e.y + 0.01, z: e.z + Math.sin(ang) * r,
            vx: Math.cos(ang) * out + dirX * 0.2, vy: up, vz: Math.sin(ang) * out + dirZ * 0.2,
            drag: wet ? 0.25 : 0.6, life: 1.6, r: col[0], g: col[1], b: col[2],
            size: wet ? 0.011 + R() * 0.009 : 0.005 + R() * 0.003, type: wet ? PType.Clump : PType.Grain, land: 0.35, spin: (R() - 0.5) * 8, stretch: wet ? 0 : 0.6, ago: R() * lastDt,
          });
        }
        if (moist < 0.3) dust(e.x, e.y, e.z, rad * 0.6, count("scoopdust", 10 * a), 0.25, moist);
        break;
      }
      case "pour":
      case "wall": {
        // A stream falling from the bucket above the cursor onto the pile.
        const wet = moist > 0.45;
        const h = (kind === "wall" ? 0.22 : 0.48) * TOY;
        const n = count(kind, (wet ? 130 : 460) * (0.35 + a));
        for (let i = 0; i < n; i++) {
          const spread = rad * (wet ? 0.16 : 0.07);
          const ang = R() * TAU, r = Math.sqrt(R()) * spread;
          em.sand(moist, col);
          const clump = wet && R() < 0.55;
          em.spawn({
            x: e.x + Math.cos(ang) * r, y: e.y + h + R() * 0.03, z: e.z + Math.sin(ang) * r,
            vx: (R() - 0.5) * 0.08, vy: -0.35 - R() * 0.2, vz: (R() - 0.5) * 0.08,
            drag: 0.15, life: 1.2, r: col[0], g: col[1], b: col[2],
            size: clump ? 0.011 + R() * 0.008 : 0.0035 + R() * 0.002, type: clump ? PType.Clump : PType.Grain,
            land: clump ? 0.35 : 0.1, spin: (R() - 0.5) * 6, stretch: clump ? 0.3 : 1.6, ago: R() * lastDt,
          });
        }
        // Where the stream lands: grains skip and roll off the pile, and dry sand smokes a little.
        const m = count(kind + "splash", (wet ? 15 : 45) * a);
        for (let i = 0; i < m; i++) {
          const ang = R() * TAU, out = 0.15 + R() * 0.35;
          em.sand(moist, col);
          em.spawn({
            x: e.x, y: e.y + 0.015, z: e.z, vx: Math.cos(ang) * out, vy: 0.3 + R() * 0.5, vz: Math.sin(ang) * out,
            drag: 1.5, life: 0.8, r: col[0], g: col[1], b: col[2], size: 0.0035 + R() * 0.002, type: PType.Grain, land: 0.15,
          });
        }
        if (!wet) dust(e.x, e.y, e.z, 0.02, count(kind + "dust", 7 * a), 0.18, moist);
        break;
      }
      case "pat": {
        // A low dust ring; damp sand only spits a few grains.
        const dry = 1 - Math.min(1, moist * 1.4);
        dust(e.x, e.y, e.z, rad * 0.85, count("patdust", 34 * a * dry), 0.3 * dry, moist, 0.5);
        const n = count("pat", 30 * a);
        for (let i = 0; i < n; i++) grainOut(e.x, e.y, e.z, rad * 0.8, 0.2, 0.25, moist);
        break;
      }
      case "carve": {
        // Small chips flicked along the blade.
        const n = count("carve", 70 * a * (0.5 + sp));
        for (let i = 0; i < n; i++) {
          em.sand(moist, col);
          const side = (R() - 0.5) * 0.8;
          em.spawn({
            x: e.x, y: e.y + 0.01, z: e.z,
            vx: dirX * (0.4 + R() * 0.5) - dirZ * side, vy: 0.5 + R() * 0.7, vz: dirZ * (0.4 + R() * 0.5) + dirX * side,
            drag: 0.8, life: 1.2, r: col[0], g: col[1], b: col[2],
            size: 0.004 + R() * 0.005, type: R() < 0.5 ? PType.Clump : PType.Grain, land: 0.3, spin: (R() - 0.5) * 14,
          });
        }
        break;
      }
      case "trench": {
        // Spoil thrown off to both sides of the channel.
        const n = count("trench", 130 * a * (0.5 + sp));
        for (let i = 0; i < n; i++) {
          const s = R() < 0.5 ? -1 : 1;
          const out = 0.5 + R() * 0.6;
          em.sand(moist, col);
          em.spawn({
            x: e.x + (R() - 0.5) * rad * 0.5, y: e.y + 0.01, z: e.z + (R() - 0.5) * rad * 0.5,
            vx: -dirZ * s * out + dirX * 0.15, vy: 0.7 + R() * 0.8, vz: dirX * s * out + dirZ * 0.15,
            drag: 0.6, life: 1.4, r: col[0], g: col[1], b: col[2],
            size: moist > 0.35 ? 0.01 + R() * 0.009 : 0.0045 + R() * 0.003, type: moist > 0.35 ? PType.Clump : PType.Grain, land: 0.3, spin: (R() - 0.5) * 10,
          });
        }
        break;
      }
      case "water": {
        // A sprinkle from the can's rose above the sand.
        const n = count("water", 160 * a);
        const w = em.water();
        for (let i = 0; i < n; i++) {
          const ang = R() * TAU, r = Math.sqrt(R()) * rad * 0.9;
          em.spawn({
            x: e.x + Math.cos(ang) * r * 0.3, y: e.y + 0.32 * TOY, z: e.z + Math.sin(ang) * r * 0.3,
            vx: Math.cos(ang) * r * 2.2, vy: -0.8 - R() * 0.4, vz: Math.sin(ang) * r * 2.2,
            drag: 0.3, life: 1, r: w[0], g: w[1], b: w[2], a: 0.85,
            size: 0.0035 + R() * 0.002, type: PType.Drop, land: 0.05, stretch: 1.2, ago: R() * lastDt,
          });
        }
        break;
      }
      case "drip": {
        // Wet blobs falling from the fingers.
        const n = count("drip", 9 * (0.4 + a));
        for (let i = 0; i < n; i++) {
          em.sand(Math.max(0.8, moist), col);
          em.spawn({
            x: e.x + (R() - 0.5) * 0.02, y: e.y + 0.18 * TOY, z: e.z + (R() - 0.5) * 0.02,
            vx: 0, vy: -0.2, vz: 0, drag: 0.1, life: 1, r: col[0], g: col[1], b: col[2],
            size: 0.007 + R() * 0.004, size1: 0.006, type: PType.Clump, land: 0.25, stretch: 0.25, ago: R() * lastDt,
          });
        }
        break;
      }
      case "rake":
      case "finger":
      case "smooth":
      case "level": {
        // Small grains rolled along in front of the stroke.
        const k = kind === "rake" ? 60 : kind === "finger" ? 35 : 25;
        const n = count(kind, k * a * (0.4 + sp));
        for (let i = 0; i < n; i++) {
          const ang = R() * TAU, r = (kind === "finger" ? 0.4 : 1) * rad * R();
          em.sand(moist, col);
          em.spawn({
            x: e.x + Math.cos(ang) * r, y: e.y + 0.006, z: e.z + Math.sin(ang) * r,
            vx: dirX * (0.15 + R() * 0.3) + (R() - 0.5) * 0.15, vy: 0.15 + R() * 0.3, vz: dirZ * (0.15 + R() * 0.3) + (R() - 0.5) * 0.15,
            drag: 2, life: 0.7, r: col[0], g: col[1], b: col[2], size: 0.0035 + R() * 0.002, type: PType.Grain, land: 0.12,
          });
        }
        break;
      }
    }
  }

  /** Grains spilling out sideways from a ring. */
  function grainOut(x: number, y: number, z: number, r: number, out: number, up: number, moist: number) {
    const ang = R() * TAU;
    em.sand(moist, col);
    em.spawn({
      x: x + Math.cos(ang) * r, y: y + 0.008, z: z + Math.sin(ang) * r,
      vx: Math.cos(ang) * out * (0.5 + R()), vy: up * (0.5 + R()), vz: Math.sin(ang) * out * (0.5 + R()),
      drag: 1.5, life: 0.8, r: col[0], g: col[1], b: col[2], size: 0.004 + R() * 0.002, type: PType.Grain, land: 0.15,
    });
  }

  /** A low ring of dust bursting outwards. */
  function dust(x: number, y: number, z: number, r: number, n: number, alpha: number, moist: number, out = 0.35, size = 0.03) {
    for (let i = 0; i < n; i++) {
      const ang = R() * TAU;
      em.sand(moist * 0.5, col);
      // Dust is paler than the sand it comes from.
      col[0] = col[0] * 0.75 + 0.18; col[1] = col[1] * 0.75 + 0.16; col[2] = col[2] * 0.75 + 0.13;
      const o = out * (0.6 + R() * 0.8);
      em.spawn({
        // Puffs start a little above the sand (as high as they are big) so they never cut into it.
        x: x + Math.cos(ang) * r, y: y + size * 1.2 * TOY + R() * 0.02, z: z + Math.sin(ang) * r,
        vx: Math.cos(ang) * o, vy: 0.06 + R() * 0.1, vz: Math.sin(ang) * o,
        ay: 0.02, ax: ctx.env.windX * 0.08, az: ctx.env.windZ * 0.08, drag: 2.5,
        life: 1.2 + R() * 0.8, r: col[0], g: col[1], b: col[2], a: alpha * (0.6 + R() * 0.4),
        size: size * (0.6 + R() * 0.5), size1: size * (2.2 + R()), type: PType.Dust,
      });
    }
  }

  /**
   * Sand stirred up under water: a low, flat, sandy haze that spreads along the bottom, drifts
   * with the water and fades, instead of dust rising into the air.
   */
  function silt(x: number, y: number, z: number, depth: number, n: number) {
    const top = Math.min(depth * 0.7, 0.05 * TOY);
    for (let i = 0; i < n; i++) {
      const ang = R() * TAU, r = R() * 0.05 * TOY, o = 0.05 + R() * 0.12;
      em.sand(1, col);
      // Wet sand seen through a little water: darker and a touch green-grey.
      col[0] = col[0] * 0.8 + 0.02; col[1] = col[1] * 0.82 + 0.05; col[2] = col[2] * 0.8 + 0.06;
      const sz = 0.02 + R() * 0.015;
      em.spawn({
        x: x + Math.cos(ang) * r, y: y + R() * top, z: z + Math.sin(ang) * r,
        vx: Math.cos(ang) * o, vy: 0.01, vz: Math.sin(ang) * o, ay: -0.005, drag: 1.2,
        life: 2.2 + R() * 1.6, r: col[0], g: col[1], b: col[2], a: 0.16 + R() * 0.1,
        size: sz, size1: sz * (2.4 + R()), type: PType.Silt, ago: R() * 0.1,
      });
    }
  }

  function sparkles(x: number, y: number, z: number, n: number, speed: number, warm = true) {
    for (let i = 0; i < n; i++) {
      const u = R() * 2 - 1, ang = R() * TAU, s = Math.sqrt(1 - u * u);
      const v = speed * (0.4 + R() * 0.8);
      em.spawn({
        x, y: y + 0.02, z, vx: Math.cos(ang) * s * v, vy: Math.abs(u) * v + 0.3, vz: Math.sin(ang) * s * v,
        ay: -0.6, drag: 3, life: 0.8 + R() * 0.9,
        r: 1, g: warm ? 0.85 + R() * 0.15 : 0.95, b: warm ? 0.55 + R() * 0.3 : 1, a: 0.9,
        size: 0.016 + R() * 0.014, size1: 0.005, type: PType.Sparkle,
      });
    }
  }

  const offs = [
    ctx.bus.on("game:stroke", stroke),
    ctx.bus.on("game:strokeEnd", () => { lastX = NaN; lastZ = NaN; }),
    ctx.bus.on("game:stamp", (e) => {
      if (!e.ok) return;
      // Dust bursting out from the mold's foot, and a spray of grains.
      dust(e.x, e.y, e.z, e.radius * 0.95, burst(70), 0.3, 0.35, 0.7, 0.026);
      for (let i = 0, n = burst(40); i < n; i++) grainOut(e.x, e.y, e.z, e.radius, 0.6, 0.5, 0.5);
    }),
    ctx.bus.on("game:place", (e) => dust(e.x, e.y, e.z, 0.05 * TOY, burst(10), 0.28, 0.3, 0.25, 0.02)),
    ctx.bus.on("game:take", (e) => dust(e.x, e.y, e.z, 0.05 * TOY, burst(10), 0.28, 0.3, 0.25, 0.02)),
    ctx.bus.on("sim:collapse", (e) => {
      const y = ctx.sim.groundAt(e.x, e.z);
      // In the surf the lump falls from a wall into the water at its foot: look round it for water.
      const r = 0.06 * TOY;
      const depth = Math.max(ctx.sim.waterAt(e.x, e.z), ctx.sim.waterAt(e.x + r, e.z), ctx.sim.waterAt(e.x - r, e.z), ctx.sim.waterAt(e.x, e.z + r), ctx.sim.waterAt(e.x, e.z - r));
      const n = burst(Math.min(150, Math.max(8, e.volume * 500)));
      const size = Math.min(0.026, 0.009 + e.volume * 0.06);
      // Under water the lumps only slump: the water holds them back and they sink.
      const wet = depth > 0.012;
      for (let i = 0; i < n; i++) {
        const ang = R() * TAU, out = (0.2 + R() * 0.6) * (wet ? 0.35 : 1);
        em.sand(0.55 + R() * 0.3, col);
        em.spawn({
          x: e.x + (R() - 0.5) * 0.16, y: y + 0.03 * TOY + R() * Math.min(0.25 * TOY, e.volume * 8), z: e.z + (R() - 0.5) * 0.08,
          vx: Math.cos(ang) * out, vy: wet ? R() * 0.15 : 0.2 + R() * 0.8, vz: Math.sin(ang) * out, drag: wet ? 3 : 0.5, life: 2,
          r: col[0], g: col[1], b: col[2], size: size * (0.4 + R()), type: PType.Clump, land: wet ? 0.15 : 0.5, spin: (R() - 0.5) * (wet ? 4 : 12),
        });
      }
      if (wet) { silt(e.x, y, e.z, depth, burst(Math.min(24, 4 + e.volume * 80))); return; }
      // A tower standing in water is wet through: what falls off it raises no dust, it plops into
      // the water at its foot.
      let wx = 0, wz = 0, wd = 0;
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * TAU, px = e.x + Math.cos(ang) * 0.45, pz = e.z + Math.sin(ang) * 0.45;
        const d = ctx.sim.waterAt(px, pz);
        if (d > wd) { wd = d; wx = px; wz = pz; }
      }
      if (wd > 0.02) splash(wx, ctx.sim.groundAt(wx, wz) + wd, wz, Math.min(0.3, 0.05 + e.volume * 4));
      else dust(e.x, y, e.z, 0.06 * TOY, burst(Math.min(30, 5 + e.volume * 100)), 0.3, 0.4, 0.4, 0.05);
    }),
    ctx.bus.on("sim:splash", (e) => splash(e.x, ctx.sim.groundAt(e.x, e.z) + ctx.sim.waterAt(e.x, e.z), e.z, e.power)),
    ctx.bus.on("sim:wave", (e) => {
      // A line of spray along the seaward edge.
      const z = HALF - 0.15 * TOY;
      const n = burst(40 + 220 * e.power);
      const w = em.water();
      for (let i = 0; i < n; i++) {
        const x = (R() - 0.5) * 2 * HALF;
        const y = Math.max(ctx.sim.sea.level, ctx.sim.groundAt(x, z));
        const up = (0.8 + R() * 1.8) * (0.4 + e.power);
        em.spawn({
          x, y: y + 0.02, z: z + (R() - 0.5) * 0.3, vx: (R() - 0.5) * 0.4, vy: up, vz: -0.4 - R() * 0.8,
          drag: 0.5, life: 1.5, r: w[0], g: w[1], b: w[2], a: 0.85, size: 0.004 + R() * 0.004, type: PType.Drop, land: 0.05, stretch: 0.4,
        });
      }
      // A little haze over the breaking line: fine and thin, so it reads as spray in the air and
      // never as white balls (the foam itself is on the water).
      for (let i = 0, m = burst(6 + 14 * e.power); i < m; i++) mist((R() - 0.5) * 2 * HALF, ctx.sim.sea.level + 0.03, z, 0.022 + e.power * 0.025, 0.12);
    }),
    ctx.bus.on("game:found", (e) => {
      const big = e.first ? 1.8 : 1;
      sparkles(e.x, e.y, e.z, burst(28 * big), 1.0 * big);
      // A soft glint rising out of the sand.
      em.spawn({ x: e.x, y: e.y + 0.04 * TOY, z: e.z, vx: 0, vy: 0.22, vz: 0, ay: 0, drag: 0.6, life: 1.6, r: 1, g: 0.93, b: 0.75, a: 1, size: 0.07 * big, size1: 0.02, type: PType.Sparkle });
      em.spawn({ x: e.x, y: e.y + 0.1 * TOY * big, z: e.z, vx: 0, vy: 0.16, vz: 0, ay: 0, drag: 0.5, life: 1.8, r: 1, g: 0.85, b: 0.55, a: 0.35, size: 0.06 * big, size1: 0.12 * big, type: PType.Mote });
      if (e.first) sparkles(e.x, e.y + 0.1 * TOY, e.z, burst(20), 0.6, false);
      // A ring of small stars spiralling up around the find.
      for (let i = 0, n = burst(10 * big); i < n; i++) {
        const ang = (i / n) * TAU;
        em.spawn({
          x: e.x + Math.cos(ang) * 0.05 * TOY, y: e.y + 0.02 * TOY, z: e.z + Math.sin(ang) * 0.05 * TOY,
          vx: Math.cos(ang) * 0.12 - Math.sin(ang) * 0.2, vy: 0.35 + R() * 0.1, vz: Math.sin(ang) * 0.12 + Math.cos(ang) * 0.2,
          ay: -0.1, drag: 1.6, life: 1.1 + R() * 0.4, r: 1, g: 0.95, b: 0.7, a: 1, size: 0.016, size1: 0.006, type: PType.Sparkle,
        });
      }
    }),
  ];

  function mist(x: number, y: number, z: number, size: number, alpha = 0.22) {
    const w = em.water();
    em.spawn({
      x, y: y + size * 0.8 * TOY, z, vx: (R() - 0.5) * 0.3, vy: 0.3 + R() * 0.4, vz: (R() - 0.5) * 0.3, ay: -0.2,
      ax: ctx.env.windX * 0.1, az: ctx.env.windZ * 0.1, drag: 1.5, life: 1.2 + R() * 0.6,
      r: w[0] * 0.5 + 0.5, g: w[1] * 0.5 + 0.5, b: w[2] * 0.5 + 0.5, a: alpha, size: size * 0.5, size1: size * 1.4, type: PType.Dust,
    });
  }

  function splash(x: number, y: number, z: number, power: number) {
    const p = Math.min(1, Math.max(0, power));
    const w = em.water();
    const n = burst(16 + 120 * p);
    for (let i = 0; i < n; i++) {
      const ang = R() * TAU, out = (0.2 + R() * 0.9) * (0.4 + p);
      em.spawn({
        x: x + (R() - 0.5) * 0.1, y: y + 0.01, z: z + (R() - 0.5) * 0.1,
        vx: Math.cos(ang) * out, vy: (1.0 + R() * 2.2) * (0.35 + p), vz: Math.sin(ang) * out,
        drag: 0.4, life: 1.6, r: w[0], g: w[1], b: w[2], a: 0.9, size: 0.003 + R() * 0.005 * (0.5 + p), type: PType.Drop, land: 0.05, stretch: 0.45,
      });
    }
    // A ring of white foam flecks skidding out over the water.
    for (let i = 0, m = burst(8 + 24 * p); i < m; i++) {
      const ang = R() * TAU, out = (0.25 + R() * 0.35) * (0.5 + p);
      em.spawn({
        x, y: y + 0.006, z, vx: Math.cos(ang) * out, vy: 0.05, vz: Math.sin(ang) * out, ay: 0, drag: 3,
        life: 0.9 + R() * 0.6, r: 1, g: 1, b: 1, a: 0.75, size: 0.006 + R() * 0.006, size1: 0.012, type: PType.Dust,
      });
    }
    // A breath of fine spray over it: small and thin, never a cloud bigger than the splash.
    for (let i = 0, m = burst(3 + 8 * p); i < m; i++) mist(x + (R() - 0.5) * 0.2, y + 0.04, z + (R() - 0.5) * 0.2, 0.018 + 0.03 * p, 0.1);
  }

  return {
    group,
    update(dt: number) {
      lastDt = Math.min(0.1, Math.max(0.001, dt));
      em.now += dt;
      shared.uTime.value = em.now;
      shared.uSunDir.value.copy(ctx.env.sunDir);
      shared.uSunColor.value.copy(ctx.env.sunColor);
      shared.uSkyColor.value.copy(ctx.env.skyColor);
      ambient.update(dt);
      normal.flush();
      glow.flush();
    },
    dispose() {
      for (const off of offs) off();
      normal.dispose();
      glow.dispose();
      group.clear();
    },
  };
}

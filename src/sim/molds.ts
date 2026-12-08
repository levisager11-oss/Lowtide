// Molds: shapes pressed into the sand. Each is a height function over the mold's own flat
// coordinates (u along its length, v across, metres at scale 1). At 4 cm cells only bold
// features survive, so the details are sized to span at least two cells: battlements about
// 8 cm wide and 8 cm deep, flat tops, near-vertical sides, steps a few centimetres deep.
import { CELL, CELL_AREA, MAX_HEIGHT, N, cellX, cellZ, clamp, colOf, rowOf, smoothstep } from "../core/constants";
import type { MoldId } from "../core/catalog";
import type { MoldShape, StampOp, StampResult } from "../core/contracts";
import type { World } from "./world";

interface MoldDef {
  /** Side of the square the shape fits in (m) at scale 1. */
  size: number;
  /** Presses a dent rather than adding sand. */
  dent: boolean;
  h(u: number, v: number): number;
}

const TAU = Math.PI * 2;

/** Crenellation: true on a merlon for an angle around a ring with n merlons. */
const merlon = (a: number, n: number) => Math.cos(a * n) > 0.05;

/** Round tower with a slight taper, a sunken top and merlons round the rim. */
function tower(r0: number, r1: number, height: number, merlons: number, cren: number) {
  return (u: number, v: number) => {
    const r = Math.hypot(u, v);
    if (r >= r0) return 0;
    const side = r <= r1 ? height : height * smoothstep(r0, r1, r);
    if (r > r1) return side;
    const inner = r1 * 0.4;
    if (r < inner) return height - 0.015;
    return height + (merlon(Math.atan2(v, u), merlons) ? cren : 0);
  };
}

const MOLDS: Record<MoldId, MoldDef> = {
  bucket: { size: 0.32, dent: false, h: tower(0.15, 0.138, 0.22, 4, 0.08) },

  square: {
    size: 0.3, dent: false,
    h(u, v) {
      const a = 0.13, top = 0.122, H = 0.21, cren = 0.08;
      const m = Math.max(Math.abs(u), Math.abs(v));
      if (m >= a) return 0;
      if (m > top) return H * smoothstep(a, top, m);
      if (m < top - 0.065) return H - 0.015;
      // A merlon on each corner, a wide gap in the middle of each side (all about two cells).
      const t = Math.min(Math.abs(u), Math.abs(v));
      return H + (t > 0.042 ? cren : 0);
    },
  },

  spire: {
    size: 0.28, dent: false,
    h(u, v) {
      const R = 0.13, r = Math.hypot(u, v);
      if (r >= R) return 0;
      const drum = 0.09;
      if (r > R * 0.86) return drum * smoothstep(R, R * 0.9, r);
      // A concave cone in three tiers, with a little finial on top.
      const t = 1 - r / (R * 0.86);
      let h = drum + 0.27 * Math.pow(t, 1.35);
      h -= 0.012 * (((t * 3) % 1) < 0.25 && t < 0.9 ? 1 : 0);
      if (r < 0.018) h += 0.03;
      return h;
    },
  },

  wallblock: {
    size: 0.48, dent: false,
    h(u, v) {
      const L = 0.22, T = 0.065, H = 0.15, cren = 0.08;
      if (Math.abs(u) >= L || Math.abs(v) >= T) return 0;
      const edge = Math.min(smoothstep(L, L - 0.015, Math.abs(u)), smoothstep(T, T - 0.012, Math.abs(v)));
      // Five segments: merlon, gap, merlon, gap, merlon (each about two cells).
      const seg = Math.floor(((u + L) / (2 * L)) * 5);
      return H * edge + (seg % 2 === 0 && edge > 0.99 ? cren : 0);
    },
  },

  keep: {
    size: 0.5, dent: false,
    h(u, v) {
      const A = 0.2, H = 0.24;
      const m = Math.max(Math.abs(u), Math.abs(v));
      // Round corner turrets standing proud.
      const tx = Math.abs(u) - 0.16, tz = Math.abs(v) - 0.16;
      const tr = Math.hypot(tx, tz);
      if (tr < 0.075) {
        if (tr > 0.065) return (H + 0.08) * smoothstep(0.075, 0.065, tr);
        return H + 0.08 + (tr > 0.03 && merlon(Math.atan2(tz, tx) + 0.4, 3) ? 0.07 : tr < 0.03 ? -0.01 : 0);
      }
      if (m >= A) return 0;
      let h = H * smoothstep(A, A - 0.015, m);
      if (m < A - 0.015) {
        // A crenellated parapet round the walk, a courtyard, and the central tower.
        if (m > A - 0.05) {
          const t = Math.min(Math.abs(u), Math.abs(v));
          h = H + (Math.floor(t / 0.08) % 2 === 0 ? 0.07 : 0);
        } else if (m < 0.075) {
          h = H + (m < 0.065 ? 0.09 : 0.09 * smoothstep(0.075, 0.065, m));
          if (m > 0.03 && m < 0.065 && merlon(Math.atan2(v, u), 4)) h += 0.06;
        } else h = H - 0.015;
      }
      return h;
    },
  },

  dome: {
    size: 0.34, dent: false,
    h(u, v) {
      const R = 0.155, r = Math.hypot(u, v);
      if (r >= R) return 0;
      const drum = 0.06;
      if (r > 0.14) return drum * smoothstep(R, 0.142, r);
      const cap = 0.13 * Math.sqrt(Math.max(0, 1 - (r / 0.14) * (r / 0.14)));
      // Eight ribs down the cap, and a finial.
      const rib = r > 0.04 && Math.cos(Math.atan2(v, u) * 8) > 0.75 ? 0.008 : 0;
      return drum + cap + rib + (r < 0.02 ? 0.03 : 0);
    },
  },

  pyramid: {
    size: 0.36, dent: false,
    h(u, v) {
      const A = 0.165, m = Math.max(Math.abs(u), Math.abs(v));
      if (m >= A) return 0;
      // Four steps of four centimetres, a small shrine on top.
      const step = Math.min(3, Math.floor((A - m) / 0.035));
      let h = 0.052 * (step + 1);
      if (step === 0) h *= smoothstep(A, A - 0.01, m);
      if (m < 0.03) h += 0.035;
      return h;
    },
  },

  stairs: {
    size: 0.36, dent: false,
    h(u, v) {
      const L = 0.16, Wd = 0.11;
      if (Math.abs(u) >= L || Math.abs(v) >= Wd) return 0;
      // Five steps rising along +u, with low cheek walls at the sides.
      const step = Math.min(4, Math.floor((u + L) / 0.064));
      const h = 0.045 * (step + 1);
      if (Math.abs(v) > 0.085) return h + 0.035;
      return h;
    },
  },

  star: {
    size: 0.36, dent: false,
    h(u, v) {
      const r = Math.hypot(u, v);
      if (r > 0.17) return 0;
      // Five points: the edge radius swings between the tips and the notches.
      const a = Math.atan2(v, u) + Math.PI / 2;
      const sector = ((a % (TAU / 5)) + TAU / 5) % (TAU / 5);
      const t = Math.abs(sector / (TAU / 5) - 0.5) * 2; // 1 at a tip, 0 at a notch
      const edge = 0.075 + (0.17 - 0.075) * t * t;
      if (r >= edge) return 0;
      // Bevelled: a ridge runs along each arm to a raised centre.
      return 0.025 + 0.055 * (1 - r / edge) * (0.55 + 0.45 * t) + (r < 0.03 ? 0.015 : 0);
    },
  },

  shell: {
    size: 0.4, dent: false,
    h(u, v) {
      // A scallop: a fan from the hinge (at -v) with five broad ribs and two ears.
      const hv = v + 0.11;
      const r = Math.hypot(u, hv);
      const ang = Math.atan2(u, hv);
      const ears = hv > -0.005 && hv < 0.035 && Math.abs(u) < 0.06 ? 0.025 : 0;
      if (Math.abs(ang) > 1.15 || hv < 0) return ears;
      const edge = 0.2 + 0.012 * Math.cos(ang * 9);
      if (r >= edge) return ears;
      const dome = 0.055 * Math.sqrt(Math.max(0, 1 - (r / edge) ** 2)) + 0.012;
      const rib = 0.85 + 0.15 * Math.cos(ang * 9);
      return Math.max(ears, dome * (r > 0.03 ? rib : 1));
    },
  },

  fish: {
    size: 0.46, dent: false,
    h(u, v) {
      // Body (an ellipse), a forked tail, an eye and a gill line.
      const bu = (u - 0.03) / 0.16, bv = v / 0.08;
      const e = bu * bu + bv * bv;
      let h = 0;
      if (e < 1) {
        h = 0.06 * Math.sqrt(1 - e) + 0.012;
        if (Math.hypot(u - 0.12, v - 0.025) < 0.02) h -= 0.02;
        if (Math.abs(u - 0.075) < 0.012 && Math.abs(v) < 0.06) h -= 0.012;
        if (Math.abs(v) < 0.012 && u < 0.04 && u > -0.1) h += 0.012;
      }
      const tu = -0.13 - u;
      if (tu > 0 && tu < 0.09) {
        const spread = 0.025 + tu * 1.0;
        const notch = tu > 0.045 && Math.abs(v) < (tu - 0.045) * 0.9;
        if (Math.abs(v) < spread && !notch) h = Math.max(h, 0.03);
      }
      return h;
    },
  },

  turtle: {
    size: 0.46, dent: false,
    h(u, v) {
      let h = 0;
      // Head, four flippers, a little tail.
      if (Math.hypot(u - 0.185, v) < 0.045) h = 0.035;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const fu = u - sx * 0.09, fv = v - sz * 0.12;
        const ca = Math.cos(sz * 0.6), sa = Math.sin(sz * 0.6);
        const a = (fu * ca + fv * sa) / 0.055, b = (-fu * sa + fv * ca) / 0.03;
        if (a * a + b * b < 1) h = Math.max(h, 0.025);
      }
      if (Math.hypot(u + 0.17, v) < 0.022) h = Math.max(h, 0.02);
      // The shell: a dome with grooves between the plates.
      const su = u / 0.15, sv = v / 0.12;
      const e = su * su + sv * sv;
      if (e < 1) {
        let s = 0.085 * Math.sqrt(1 - e) + 0.015;
        const rr = Math.sqrt(e);
        if (Math.abs(rr - 0.5) < 0.07) s -= 0.014;
        if (rr > 0.5 && Math.cos(Math.atan2(sv, su) * 6) > 0.92) s -= 0.014;
        h = Math.max(h, s);
      }
      return h;
    },
  },

  door: {
    size: 0.2, dent: true,
    h(u, v) {
      // An arched doorway, cut deep: pressed across a wall it makes a gate.
      const half = 0.055;
      if (Math.abs(v) > half || u < -0.08) return 0;
      if (u > 0.02 && Math.hypot(u - 0.02, v) > half) return 0;
      return -0.18;
    },
  },

  window: {
    size: 0.14, dent: true,
    h(u, v) {
      // An arched window of two lights with a bar between.
      const half = 0.045;
      if (Math.abs(v) > half || u < -0.055) return 0;
      if (u > 0.01 && Math.hypot(u - 0.01, v) > half) return 0;
      if (Math.abs(v) < 0.008) return -0.015;
      return -0.05;
    },
  },
};

const shapes = new Map<MoldId, MoldShape>();
const SHAPE_RES = 64;

export function isMold(m: unknown): m is MoldId {
  return typeof m === "string" && Object.prototype.hasOwnProperty.call(MOLDS, m);
}

/** A mold's shape sampled on a square, for previews and icons. */
export function getMoldShapeImpl(mold: MoldId): MoldShape {
  if (!isMold(mold)) throw new Error(`sim: unknown mold ${String(mold)}`);
  const cached = shapes.get(mold);
  if (cached) return cached;
  const def = MOLDS[mold];
  const res = SHAPE_RES;
  const heights = new Float32Array(res * res);
  const step = def.size / res;
  let vol = 0;
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const u = -def.size / 2 + (i + 0.5) * step, v = -def.size / 2 + (j + 0.5) * step;
      const h = def.h(u, v);
      heights[j * res + i] = h;
      vol += h;
    }
  }
  const shape: MoldShape = { mold, size: def.size, res, heights, volume: vol * step * step };
  shapes.set(mold, shape);
  return shape;
}

export function moldInfoImpl(mold: MoldId, scale: number): { radius: number; height: number; volume: number } {
  const s = clamp(Number.isFinite(scale) ? scale : 1, 0.6, 1.6);
  const shape = getMoldShapeImpl(mold);
  let rMax = 0, hMax = 0;
  const step = shape.size / shape.res;
  for (let j = 0; j < shape.res; j++) {
    for (let i = 0; i < shape.res; i++) {
      const h = shape.heights[j * shape.res + i];
      if (h === 0) continue;
      const u = -shape.size / 2 + (i + 0.5) * step, v = -shape.size / 2 + (j + 0.5) * step;
      rMax = Math.max(rMax, Math.hypot(u, v) + step * 0.5);
      hMax = Math.max(hMax, Math.abs(h));
    }
  }
  return { radius: rMax * s, height: hMax * s, volume: shape.volume * s * s * s };
}

/** Samples per cell side when pressing (edges come out softened by a cell, which reads better). */
const SUB = 3;
const work = new Float32Array(48 * 48);

export function stampImpl(W: World, op: StampOp): StampResult {
  const fail = (reason: "sand" | "edge" | "water"): StampResult => ({ ok: false, used: 0, reason });
  if (!op || !isMold(op.mold) || !Number.isFinite(op.x) || !Number.isFinite(op.z)) return fail("edge");
  const def = MOLDS[op.mold];
  const scale = clamp(Number.isFinite(op.scale) ? op.scale : 1, 0.6, 1.6);
  const rot = Number.isFinite(op.rot) ? op.rot : 0;
  const carried = op.carried === Infinity ? Infinity : Math.max(0, Number.isFinite(op.carried) ? op.carried : 0);
  const half = (def.size * scale) / 2 * Math.SQRT2;
  const i0 = Math.floor(colOf(op.x - half) - 0.5), i1 = Math.ceil(colOf(op.x + half) - 0.5);
  const j0 = Math.floor(rowOf(op.z - half) - 0.5), j1 = Math.ceil(rowOf(op.z + half) - 0.5);
  const w = i1 - i0 + 1, hgt = j1 - j0 + 1;
  if (w * hgt > work.length) return fail("edge");
  // Rotation about y: world offset (dx, dz) to mold coordinates (u, v).
  const ca = Math.cos(rot), sa = Math.sin(rot);
  let footprint = 0, wetSum = 0, onEdge = false;
  let maxCore = -Infinity, minRim = Infinity;
  let peak = 0;
  for (let j = 0; j < hgt; j++) {
    for (let i = 0; i < w; i++) {
      const ci = i0 + i, cj = j0 + j;
      let sum = 0;
      for (let sj = 0; sj < SUB; sj++) {
        for (let si = 0; si < SUB; si++) {
          const dx = cellX(ci) + ((si + 0.5) / SUB - 0.5) * CELL - op.x;
          const dz = cellZ(cj) + ((sj + 0.5) / SUB - 0.5) * CELL - op.z;
          // Local +x of the mold maps to (cos rot, -sin rot) in the world.
          const u = (dx * ca - dz * sa) / scale, v = (dx * sa + dz * ca) / scale;
          sum += def.h(u, v);
        }
      }
      const h = (sum / (SUB * SUB)) * scale;
      work[j * w + i] = h;
      if (h === 0) continue;
      if (ci < 0 || cj < 0 || ci >= N || cj >= N) { onEdge = true; continue; }
      const k = cj * N + ci;
      if (W.fade[k] < 0.999) onEdge = true;
      footprint++;
      wetSum += W.water[k];
      if (Math.abs(h) > peak) peak = Math.abs(h);
    }
  }
  if (footprint === 0 || onEdge) return fail("edge");
  if (wetSum / footprint > 0.03) return fail("water");
  // The mold rests on the highest ground under its body (where it is at least a third of its height).
  for (let j = 0; j < hgt; j++) {
    for (let i = 0; i < w; i++) {
      const h = work[j * w + i];
      if (h === 0) continue;
      const k = (j0 + j) * N + i0 + i;
      const g = W.ground[k];
      if (Math.abs(h) >= peak * 0.33 && g > maxCore) maxCore = g;
      if (g < minRim) minRim = g;
    }
  }
  if (maxCore === -Infinity) return fail("edge");
  // Work out the new heights and the sand it takes before touching anything.
  let need = 0;
  for (let j = 0; j < hgt; j++) {
    for (let i = 0; i < w; i++) {
      const h = work[j * w + i];
      if (h === 0) { work[j * w + i] = NaN; continue; }
      const k = (j0 + j) * N + i0 + i;
      const g = W.ground[k];
      if (W.solid[k]) { work[j * w + i] = NaN; continue; }
      let ng: number;
      if (def.dent) ng = Math.max(W.bed[k], minRim, Math.min(g, g + h));
      else ng = Math.min(MAX_HEIGHT, Math.max(g, maxCore + h));
      work[j * w + i] = ng;
      need += ng - g;
    }
  }
  const used = need * CELL_AREA;
  if (!def.dent && used > carried + 1e-12) return fail("sand");
  W.history.touchRect(i0, j0, i1, j1);
  let actual = 0;
  for (let j = 0; j < hgt; j++) {
    for (let i = 0; i < w; i++) {
      const ng = work[j * w + i];
      if (Number.isNaN(ng)) continue;
      const k = (j0 + j) * N + i0 + i;
      const g = W.ground[k];
      const stored = Math.fround(ng);
      actual += stored - g;
      W.ground[k] = stored;
      if (stored > g + 1e-4) {
        // Molded sand: damp and packed hard.
        W.moist[k] = clamp(Math.max(W.moist[k], 0.6), 0, 0.8);
        W.pack[k] = 0.92;
      } else if (def.dent) {
        W.pack[k] = Math.max(W.pack[k], 0.8);
      }
      W.undercut[k] = 0;
    }
  }
  W.activateRect(Math.max(1, i0), Math.max(1, j0), Math.min(N - 2, i1), Math.min(N - 2, j1));
  W.markDirty(i0, j0, i1, j1);
  W.sinceEdit = 0;
  return { ok: true, used: actual * CELL_AREA };
}

export const MOLD_IDS = Object.keys(MOLDS) as MoldId[];

// Molds: shapes pressed into the sand. Each is a height function over the mold's own flat
// coordinates (u along its length, v across, metres at scale 1).
//
// Lowtide is at toy scale (TOY in constants.ts): a bucket is about 0.62 m across, sixteen sand
// cells of 4 cm, so the details are drawn for that grid: battlements two to three cells wide and
// three to four cells tall, flat tops, near-vertical sides with a slight draft, a ledge one or two
// cells wide under the battlements with arrow slits cut into it, steps two to three cells deep.
// Pressing samples each cell 3 × 3 times and takes the middle value, so every cell gets one of the
// mold's own heights: edges and battlements come out crisp at any rotation instead of blurred.
import { CELL, CELL_AREA, MAX_HEIGHT, N, cellX, cellZ, clamp, colOf, rowOf } from "../core/constants";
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

/** 0..1 position within the current one of n equal parts of the circle (part 0 centred on angle a0). */
function ringPhase(a: number, n: number, a0 = 0): number {
  const t = ((a - a0) / TAU) * n + 0.5;
  return t - Math.floor(t);
}
/** True on a merlon: n merlons round a ring, each taking `duty` of its part (centred on a0 + k·TAU/n). */
const merlonAt = (a: number, n: number, duty: number, a0 = 0) => Math.abs(ringPhase(a, n, a0) - 0.5) < duty * 0.5;

/**
 * The draft of a molded side: full height inside, a slight lean over the last few centimetres
 * before the foot (where the sand left the mold's flared rim: the top edge comes out a touch
 * rounded), and a sharp edge at the foot. top < foot.
 */
function draft(x: number, top: number, foot: number, height: number): number {
  if (x >= foot) return 0;
  if (x <= top) return height;
  return height * (1 - 0.12 * (x - top) / (foot - top));
}

/**
 * A round crenellated tower: a body with a slight draft, a ledge round the top of the body with
 * arrow slits cut into it, a parapet set back from the ledge with merlons, and a floor inside.
 */
function roundTower(o: {
  foot: number; top: number; body: number; ledgeIn: number; parIn: number; parapet: number; merlon: number;
  merlons: number; floor: number; slits: number; slitDepth: number;
}) {
  return (u: number, v: number) => {
    const r = Math.hypot(u, v);
    if (r >= o.foot) return 0;
    const a = Math.atan2(v, u);
    if (r >= o.ledgeIn) {
      // The ledge (the top of the body), with slits under every other merlon.
      if (o.slits > 0 && r > o.ledgeIn && merlonAt(a, o.slits, (0.05 / r) * o.slits / TAU)) return Math.min(draft(r, o.top, o.foot, o.body), o.body - o.slitDepth);
      return draft(r, o.top, o.foot, o.body);
    }
    if (r >= o.parIn) return o.parapet + (merlonAt(a, o.merlons, 0.55) ? o.merlon : 0);
    return o.floor;
  };
}

const MOLDS: Record<MoldId, MoldDef> = {
  // A bucket: 0.62 m across, 0.54 m to the merlon tops. Six merlons with an arrow slit under each.
  bucket: {
    size: 0.66, dent: false,
    h: roundTower({ foot: 0.31, top: 0.27, body: 0.34, ledgeIn: 0.25, parIn: 0.15, parapet: 0.4, merlon: 0.14, merlons: 6, floor: 0.36, slits: 6, slitDepth: 0.13 }),
  },

  // A square tower: 0.56 m a side, 0.52 m high. A merlon on each corner and in the middle of each side.
  square: {
    size: 0.62, dent: false,
    h(u, v) {
      const foot = 0.28, top = 0.24, body = 0.32, ledgeIn = 0.23, parIn = 0.13, parapet = 0.38, merlon = 0.14;
      const au = Math.abs(u), av = Math.abs(v);
      const m = Math.max(au, av);
      if (m >= foot) return 0;
      const t = Math.min(au, av);
      if (m >= ledgeIn) {
        // A slit in the ledge at the middle of each side.
        if (t < 0.025) return Math.min(draft(m, top, foot, body), body - 0.13);
        return draft(m, top, foot, body);
      }
      if (m >= parIn) {
        // Five parts along each side (merlon, gap, merlon, gap, merlon): the corners and the middle.
        const along = t / ledgeIn; // 0 middle .. 1 corner
        const merl = along < 0.2 || along > 0.6;
        return parapet + (merl ? merlon : 0);
      }
      return parapet - 0.04;
    },
  },

  // A spire: a clean cone on a short drum, with a finial. 0.52 m across, 0.68 m high.
  spire: {
    size: 0.56, dent: false,
    h(u, v) {
      const r = Math.hypot(u, v);
      const foot = 0.26, drumTop = 0.22, drum = 0.16, base = 0.2, apex = 0.62;
      if (r >= foot) return 0;
      if (r >= base) return draft(r, drumTop, foot, drum);
      let h = drum + (apex - drum) * (1 - r / base);
      // The finial: a little knob standing on the point.
      if (r < 0.035) h = Math.max(h, apex + 0.06);
      return h;
    },
  },

  // A length of wall: 0.88 m long, 0.28 m thick at the foot, 0.46 m to the merlon tops.
  // A step one cell wide on both faces, a walk between two parapets, five merlons each, slits.
  wallblock: {
    size: 0.96, dent: false,
    h(u, v) {
      const L = 0.44, foot = 0.14, top = 0.1, body = 0.26, upper = 0.1, parapet = 0.32, merlon = 0.14;
      const au = Math.abs(u), av = Math.abs(v);
      if (au >= L || av >= foot) return 0;
      const ends = draft(au, L - 0.04, L, 1);
      // Nine parts along: merlons at both ends and every other part.
      const seg = Math.floor(((u + L) / (2 * L)) * 9);
      const merl = seg % 2 === 0;
      if (av >= upper) {
        // The step, with a slit under the middle of each merlon.
        const mid = Math.abs(((u + L) / (2 * L)) * 9 - seg - 0.5) < 0.22;
        const h = draft(av, top, foot, body) * ends;
        return merl && mid && seg > 0 && seg < 8 ? Math.min(h, body - 0.12) : h;
      }
      if (av >= 0.02) return (parapet + (merl ? merlon : 0)) * ends;
      return (parapet - 0.04) * ends; // the walk
    },
  },

  // A keep: a square hall 0.8 m a side with a round turret on each corner (1.0 m over all).
  // Crenellated parapet round a courtyard; the turrets stand taller with merlons of their own.
  keep: {
    size: 1.04, dent: false,
    h(u, v) {
      const au = Math.abs(u), av = Math.abs(v);
      // Corner turrets.
      const tr = Math.hypot(au - 0.37, av - 0.37);
      const tFoot = 0.14;
      if (tr < tFoot) {
        // A ring 7 cm thick with four merlons (one looking out), round a floor.
        const ta = Math.atan2(av - 0.37, au - 0.37);
        if (tr >= 0.06) return draft(tr, tFoot - 0.03, tFoot, 0.54) + (merlonAt(ta, 4, 0.5, Math.PI / 4) ? 0.14 : 0);
        return 0.5;
      }
      const foot = 0.4, top = 0.36, body = 0.4, ledgeIn = 0.35, parIn = 0.26, parapet = 0.46, merlon = 0.14;
      const m = Math.max(au, av);
      if (m >= foot) return 0;
      const t = Math.min(au, av);
      if (m >= ledgeIn) {
        // Slits in the ledge: two on each side.
        if (Math.abs(t - 0.13) < 0.025) return Math.min(draft(m, top, foot, body), body - 0.14);
        return draft(m, top, foot, body);
      }
      if (m >= parIn) {
        // Merlons 0.1 m wide with 0.1 m gaps along each side, one in the middle.
        const k = Math.floor((t + 0.05) / 0.1);
        return parapet + (k % 2 === 0 ? merlon : 0);
      }
      return parapet - 0.04; // the courtyard
    },
  },

  // A dome on a drum: 0.62 m across, 0.44 m high, with eight ribs and a finial.
  dome: {
    size: 0.66, dent: false,
    h(u, v) {
      const r = Math.hypot(u, v);
      const foot = 0.31, drumTop = 0.27, drum = 0.14, R = 0.27, cap = 0.24;
      if (r >= foot) return 0;
      if (r >= R) return draft(r, drumTop, foot, drum);
      let h = drum + cap * Math.sqrt(Math.max(0, 1 - (r / R) * (r / R)));
      // Ribs: grooves between eight panels.
      if (r > 0.06 && r < R - 0.01 && merlonAt(Math.atan2(v, u), 8, (0.045 / r) * 8 / TAU, Math.PI / 8)) h -= 0.025;
      if (r < 0.035) h = Math.max(h, drum + cap + 0.06);
      return h;
    },
  },

  // A stepped pyramid: four steps 0.1 m high and two cells deep, a shrine on top. 0.68 m across.
  pyramid: {
    size: 0.72, dent: false,
    h(u, v) {
      const A = 0.34, m = Math.max(Math.abs(u), Math.abs(v));
      if (m >= A) return 0;
      const step = Math.min(3, Math.floor((A - m) / 0.08));
      let h = 0.1 * (step + 1);
      if (m < 0.05) h += 0.08;
      return h;
    },
  },

  // A flight of six steps, each 0.11 m deep and 0.08 m high, between cheek walls.
  stairs: {
    size: 0.72, dent: false,
    h(u, v) {
      const L = 0.33, Wd = 0.22;
      if (Math.abs(u) >= L || Math.abs(v) >= Wd) return 0;
      const step = Math.min(5, Math.floor((u + L) / 0.11));
      const h = 0.08 * (step + 1);
      if (Math.abs(v) > 0.165) return h + 0.06;
      return h;
    },
  },

  // A five-pointed star on a low plinth, with a ridge along each arm to a raised centre.
  star: {
    size: 0.72, dent: false,
    h(u, v) {
      const r = Math.hypot(u, v);
      const tip = 0.34, notch = 0.14;
      if (r > tip) return 0;
      const a = Math.atan2(v, u) + Math.PI / 2;
      const part = TAU / 5;
      const sector = ((a % part) + part) % part;
      const t = 1 - Math.abs(sector / part - 0.5) * 2; // 1 along an arm, 0 at a notch
      const edge = notch + (tip - notch) * (t > 0 ? Math.pow(t, 1.4) : 0);
      if (r >= edge) return 0;
      // A plinth 6 cm high; the arms rise towards their ridge and the centre.
      const ridge = t > 0.9 ? 1 : 0;
      return 0.06 + 0.04 * ridge * (1 - r / tip) + 0.06 * Math.max(0, 1 - r / 0.16) + (r < 0.06 ? 0.03 : 0);
    },
  },

  // A scallop: a fan from the hinge (at -v) with seven broad ribs and two ears.
  shell: {
    size: 0.8, dent: false,
    h(u, v) {
      const hv = v + 0.22;
      const r = Math.hypot(u, hv);
      const ang = Math.atan2(u, hv);
      const ears = hv > -0.01 && hv < 0.07 && Math.abs(u) < 0.13 && Math.abs(u) > 0.02 ? 0.05 : 0;
      if (Math.abs(ang) > 1.1 || hv < 0) return ears;
      // A scalloped rim: one scallop per rib.
      const ribs = 7;
      const rib = Math.cos(ang * ribs * Math.PI / 2.2);
      const edge = 0.4 + 0.02 * rib;
      if (r >= edge) return ears;
      const dome = 0.1 * Math.sqrt(Math.max(0, 1 - (r / edge) ** 2)) + 0.03;
      // Grooves between the ribs (about two cells wide at the rim).
      const groove = r > 0.08 && rib < -0.35 ? 0.03 : 0;
      return Math.max(ears, dome - groove);
    },
  },

  // A fish: a body, a forked tail, an eye, a gill line and a ridge along the back.
  fish: {
    size: 0.92, dent: false,
    h(u, v) {
      const bu = (u - 0.06) / 0.32, bv = v / 0.16;
      const e = bu * bu + bv * bv;
      let h = 0;
      if (e < 1) {
        h = 0.1 * Math.sqrt(1 - e) + 0.03;
        if (Math.hypot(u - 0.24, v - 0.05) < 0.035) h -= 0.05; // the eye
        if (Math.abs(u - 0.15) < 0.022 && Math.abs(v) < 0.12) h -= 0.03; // the gill
        if (Math.abs(v) < 0.025 && u < 0.08 && u > -0.2) h += 0.03; // the back
      }
      const tu = -0.24 - u;
      if (tu > -0.02 && tu < 0.18) {
        const spread = 0.05 + Math.max(0, tu) * 1.0;
        const notch = tu > 0.09 && Math.abs(v) < (tu - 0.09) * 0.9;
        if (Math.abs(v) < spread && !notch) h = Math.max(h, 0.06);
      }
      return h;
    },
  },

  // A turtle: a domed shell with a ring of plates, a head, four flippers and a tail.
  turtle: {
    size: 0.92, dent: false,
    h(u, v) {
      let h = 0;
      if (Math.hypot(u - 0.37, v) < 0.09) h = 0.07; // the head
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const fu = u - sx * 0.18, fv = v - sz * 0.24;
        const ca = Math.cos(sz * sx * 0.6), sa = Math.sin(sz * sx * 0.6);
        const a = (fu * ca + fv * sa) / 0.11, b = (-fu * sa + fv * ca) / 0.06;
        if (a * a + b * b < 1) h = Math.max(h, 0.05);
      }
      if (Math.hypot(u + 0.34, v) < 0.045) h = Math.max(h, 0.04); // the tail
      const su = u / 0.3, sv = v / 0.24;
      const e = su * su + sv * sv;
      if (e < 1) {
        let s = 0.16 * Math.sqrt(1 - e) + 0.03;
        const rr = Math.sqrt(e);
        if (Math.abs(rr - 0.5) < 0.08) s -= 0.03; // the ring round the middle plate
        if (rr > 0.5 && merlonAt(Math.atan2(sv, su), 6, 0.16)) s -= 0.03; // between the outer plates
        h = Math.max(h, s);
      }
      return h;
    },
  },

  // A gate: pressed across a wall it cuts a doorway 0.2 m wide and 0.32 m deep, right through.
  door: {
    size: 0.4, dent: true,
    h(u, v) {
      if (Math.abs(v) >= 0.1 || Math.abs(u) >= 0.18) return 0;
      return -0.32;
    },
  },

  // A window: a notch 0.14 m wide and 0.12 m deep with a bar down the middle (two lights).
  window: {
    size: 0.24, dent: true,
    h(u, v) {
      if (Math.abs(v) >= 0.07 || Math.abs(u) >= 0.1) return 0;
      if (Math.abs(v) < 0.018) return -0.03;
      return -0.12;
    },
  },
};

const shapes = new Map<MoldId, MoldShape>();
/** Preview samples per side: about a centimetre apart on the largest mold. */
const SHAPE_RES = 128;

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

/** Samples per cell side when pressing; each cell takes the middle of its SUB × SUB samples. */
const SUB = 3;
const SAMPLES = new Float64Array(SUB * SUB);
/** Room for the largest mold at the largest scale, turned 45°. */
const WORK_SIDE = 72;
const work = new Float32Array(WORK_SIDE * WORK_SIDE);

/** The middle value of the samples (they are few: an insertion sort). */
function median(a: Float64Array): number {
  const n = a.length;
  for (let i = 1; i < n; i++) {
    const x = a[i];
    let j = i - 1;
    while (j >= 0 && a[j] > x) { a[j + 1] = a[j]; j--; }
    a[j + 1] = x;
  }
  return a[n >> 1];
}

/** Most a pressed face rises over one cell (m): damp packed sand stands to about 86°, which is 0.57 m per 4 cm cell. */
const STAND_STEP = 0.48;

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
  if (w > WORK_SIDE || hgt > WORK_SIDE) return fail("edge");
  // Rotation about y: world offset (dx, dz) to mold coordinates (u, v).
  const ca = Math.cos(rot), sa = Math.sin(rot);
  let footprint = 0, wetSum = 0, onEdge = false;
  let maxCore = -Infinity, minRim = Infinity;
  let peak = 0;
  for (let j = 0; j < hgt; j++) {
    for (let i = 0; i < w; i++) {
      const ci = i0 + i, cj = j0 + j;
      for (let sj = 0; sj < SUB; sj++) {
        for (let si = 0; si < SUB; si++) {
          const dx = cellX(ci) + ((si + 0.5) / SUB - 0.5) * CELL - op.x;
          const dz = cellZ(cj) + ((sj + 0.5) / SUB - 0.5) * CELL - op.z;
          // Local +x of the mold maps to (cos rot, -sin rot) in the world.
          const u = (dx * ca - dz * sa) / scale, v = (dx * sa + dz * ca) / scale;
          SAMPLES[sj * SUB + si] = def.h(u, v);
        }
      }
      const h = median(SAMPLES) * scale;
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
  // Damp packed sand stands near vertical, but not as a cliff of any height between two cells:
  // a face steps in by a cell for each STAND_STEP it rises, so what is pressed stands at rest
  // (also where a mold is stacked on another's edge).
  if (!def.dent) {
    for (let pass = 0; pass < 12; pass++) {
      let changed = false;
      for (let j = 0; j < hgt; j++) {
        for (let i = 0; i < w; i++) {
          const ng = work[j * w + i];
          if (Number.isNaN(ng)) continue;
          const k = (j0 + j) * N + i0 + i;
          let low = Infinity;
          for (let d = 0; d < 4; d++) {
            const ii = i + (d === 0 ? -1 : d === 1 ? 1 : 0), jj = j + (d === 2 ? -1 : d === 3 ? 1 : 0);
            const kk = k + (d === 0 ? -1 : d === 1 ? 1 : d === 2 ? -N : N);
            const wv = ii >= 0 && jj >= 0 && ii < w && jj < hgt ? work[jj * w + ii] : NaN;
            const nh = Number.isNaN(wv) ? W.ground[kk] : wv;
            if (nh < low) low = nh;
          }
          const cap = Math.max(W.ground[k], low + STAND_STEP);
          if (ng > cap + 1e-9) { need -= ng - cap; work[j * w + i] = cap; changed = true; }
        }
      }
      if (!changed) break;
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

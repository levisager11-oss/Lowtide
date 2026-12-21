// Molds: shapes pressed into the sand. Each is a height function over the mold's own flat
// coordinates (u along its length, v across, metres at scale 1).
//
// Lowtide is at toy scale (TOY in constants.ts): a bucket is about 0.62 m across, sixteen sand
// cells of 4 cm, so the details are drawn for that grid: battlements two to three cells wide and
// three to four cells tall, flat tops, near-vertical sides with a slight draft, a ledge one or two
// cells wide under the battlements with arrow slits cut into it, steps two to three cells deep.
// Pressing samples each cell 3 × 3 times and takes the middle value, so every cell gets one of the
// mold's own heights: edges and battlements come out crisp at any rotation instead of blurred.
import { CELL, CELL_AREA, MAX_HEIGHT, N, NZ, cellX, cellZ, clamp, colOf, rowOf } from "../core/constants";
import type { MoldId } from "../core/catalog";
import type { MoldShape, StampOp, StampResult } from "../core/contracts";
import type { World } from "./world";

interface MoldDef {
  /** Side of the square the shape fits in (m) at scale 1. */
  size: number;
  /** Presses a dent rather than adding sand. */
  dent: boolean;
  /** Straight edges on whole cells: turned to a multiple of 90°, the centre snaps to a cell corner. */
  snap?: boolean;
  h(u: number, v: number): number;
}

const TAU = Math.PI * 2;
/** Moisture of freshly molded sand (wetter than the 0.58 packed sand dries to). */
const MOLD_MOIST = 0.72;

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
 * A round crenellated tower: a body with a slight draft, a ledge one cell wide round the top of
 * the body (with arrow slits two cells wide cut into it under the gaps), a crown set back from
 * the ledge with a few big flat-topped merlons, and a floor only a little below the crown, so the
 * tower reads as a solid block with a crown rather than a cup.
 */
function roundTower(o: {
  foot: number; top: number; body: number; ledgeIn: number; parIn: number; parapet: number; merlon: number;
  merlons: number; duty: number; floor: number; slitDepth: number;
}) {
  return (u: number, v: number) => {
    const r = Math.hypot(u, v);
    if (r >= o.foot) return 0;
    const a = Math.atan2(v, u);
    if (r >= o.ledgeIn) {
      // The ledge (the top of the body), with a slit under each gap.
      if (o.slitDepth > 0 && merlonAt(a, o.merlons, (0.08 / r) * o.merlons / TAU, Math.PI / o.merlons)) return Math.min(draft(r, o.top, o.foot, o.body), o.body - o.slitDepth);
      return draft(r, o.top, o.foot, o.body);
    }
    if (r >= o.parIn) return o.parapet + (merlonAt(a, o.merlons, o.duty) ? o.merlon : 0);
    return o.floor;
  };
}

/** A flat relief level: height h inside, 0 outside (sculptures are built of such steps). */
const lvl = (inside: boolean, h: number) => (inside ? h : 0);
/** Inside an ellipse centred at (cu, cv) with half axes a, b, turned by ang. */
function inEllipse(u: number, v: number, cu: number, cv: number, a: number, b: number, ang = 0): boolean {
  const du = u - cu, dv = v - cv, c = Math.cos(ang), s = Math.sin(ang);
  const x = (du * c + dv * s) / a, y = (-du * s + dv * c) / b;
  return x * x + y * y < 1;
}

const MOLDS: Record<MoldId, MoldDef> = {
  // A bucket: 0.64 m across, 0.6 m to the merlon tops. A plain tall drum with a slight draft and a
  // flat top, and four square merlons (20 cm wide) standing on its edge, like a toy bucket's.
  bucket: {
    size: 0.68, dent: false, snap: false,
    h(u, v) {
      const foot = 0.32, top = 0.28, body = 0.5, merlon = 0.1;
      const r = Math.hypot(u, v);
      if (r >= foot) return 0;
      const au = Math.abs(u), av = Math.abs(v);
      const merl = Math.min(au, av) < 0.1 && Math.max(au, av) >= 0.16;
      return draft(r, top, foot, body + (merl ? merlon : 0));
    },
  },

  // A square tower: 0.72 m a side, 0.62 m high. A 16 cm merlon on each corner and one in the
  // middle of each side, 12 cm gaps between; the floor 4 cm under the crown.
  square: {
    size: 0.74, dent: false, snap: true,
    h(u, v) {
      const foot = 0.36, top = 0.32, parIn = 0.2, parapet = 0.5, merlon = 0.12;
      const au = Math.abs(u), av = Math.abs(v);
      const m = Math.max(au, av);
      if (m >= foot) return 0;
      if (m < parIn) return parapet - 0.04;
      const t = Math.min(au, av);
      const merl = t < 0.08 || t >= 0.2;
      return draft(m, top, foot, parapet + (merl ? merlon : 0));
    },
  },

  // A spire: a clean cone on a short drum, with a finial. 0.52 m across, 0.68 m high.
  spire: {
    size: 0.56, dent: false, snap: false,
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

  // A length of wall: 0.88 m long, 0.32 m thick at the foot, 0.46 m to the merlon tops.
  // A step one cell wide on both faces, a solid crown with three
  // merlons 16 cm long and 12 cm gaps.
  wallblock: {
    size: 0.92, dent: false, snap: true,
    h(u, v) {
      const L = 0.44, foot = 0.16, top = 0.12, body = 0.26, upper = 0.12, parapet = 0.32, merlon = 0.14;
      const au = Math.abs(u), av = Math.abs(v);
      if (au >= L || av >= foot) return 0;
      const ends = draft(au, L - 0.04, L, 1);
      const merl = au < 0.08 || (au >= 0.2 && au < 0.36);
      if (av >= upper) {
        // The step.
        const h = draft(av, top, foot, body) * ends;
        return h;
      }
      return (parapet + (merl ? merlon : 0)) * ends;
    },
  },

  // A keep: a square hall 0.8 m a side with a chunky round turret on each corner (about 1.04 m
  // over all). The hall has a ledge with slits, a crown with a 16 cm merlon in the middle of each
  // side, and a courtyard 6 cm down; the turrets stand taller still, solid with flat tops.
  keep: {
    size: 1.08, dent: false, snap: true,
    h(u, v) {
      const au = Math.abs(u), av = Math.abs(v);
      // Corner turrets: 0.32 m across.
      const tr = Math.hypot(au - 0.36, av - 0.36);
      if (tr < 0.16) return draft(tr, 0.12, 0.16, 0.64);
      const foot = 0.4, top = 0.36, body = 0.4, ledgeIn = 0.36, parIn = 0.24, parapet = 0.46, merlon = 0.14;
      const m = Math.max(au, av);
      if (m >= foot) return 0;
      const t = Math.min(au, av);
      if (m >= ledgeIn) {
        // Slits in the ledge under the gaps.
        if (Math.abs(t - 0.14) < 0.04) return Math.min(draft(m, top, foot, body), body - 0.14);
        return draft(m, top, foot, body);
      }
      if (m >= parIn) return parapet + (t < 0.08 ? merlon : 0);
      return parapet - 0.06; // the courtyard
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
      const A = 0.36, m = Math.max(Math.abs(u), Math.abs(v));
      if (m >= A) return 0;
      const step = Math.min(3, Math.floor((A - m) / 0.08));
      let h = 0.1 * (step + 1);
      if (m < 0.04) h += 0.08;
      return h;
    },
  },

  // A flight of six steps, each 0.11 m deep and 0.08 m high, between cheek walls.
  stairs: {
    size: 0.72, dent: false,
    h(u, v) {
      const L = 0.36, Wd = 0.24;
      if (Math.abs(u) >= L || Math.abs(v) >= Wd) return 0;
      const step = Math.min(5, Math.floor((u + L) / 0.12));
      const h = 0.08 * (step + 1);
      if (Math.abs(v) >= 0.16) return h + 0.06;
      return h;
    },
  },

  // Sculptures are bold reliefs: a flat plinth about 14 cm high with a clear outline, and a
  // second level (and a third, here and there) for the main features, all at least 3 cells wide.

  // A five-pointed star: a star plinth, a smaller star on it, a boss in the middle.
  star: {
    size: 0.76, dent: false, snap: false,
    h(u, v) {
      const r = Math.hypot(u, v);
      if (r > 0.37) return 0;
      const a = Math.atan2(v, u) + Math.PI / 2;
      const part = TAU / 5;
      const sector = ((a % part) + part) % part;
      const t = 1 - Math.abs(sector / part - 0.5) * 2; // 1 along an arm, 0 at a notch
      if (r >= 0.15 + 0.22 * t) return 0;
      if (r < 0.07) return 0.32;
      if (r < 0.09 + 0.13 * t) return 0.26;
      return 0.15;
    },
  },

  // A scallop: a fan plinth from the hinge (at -v) with two ears, four broad ribs standing up as
  // steps, and a hinge band.
  shell: {
    size: 0.84, dent: false, snap: false,
    h(u, v) {
      const hv = v + 0.24;
      const r = Math.hypot(u, hv);
      const ang = Math.atan2(u, hv);
      const ears = lvl(hv > -0.02 && hv < 0.1 && Math.abs(u) < 0.16, 0.14);
      if (Math.abs(ang) > 1.05 || hv < 0) return ears;
      // A scalloped rim: one scallop per rib.
      const ribs = 4;
      const phase = (ang / 2.1 + 0.5) * ribs; // 0..5 across the fan
      const within = phase - Math.floor(phase);
      const edge = 0.42 + 0.03 * Math.cos((within - 0.5) * Math.PI);
      if (r >= edge) return ears;
      if (r < 0.1) return 0.2; // the hinge band
      if (r < 0.18) return 0.27; // where the ribs meet
      // Each rib stands a level higher than the grooves between them.
      return Math.abs(within - 0.5) < 0.3 ? 0.27 : 0.15;
    },
  },

  // A fish: a plinth of body, fins and forked tail; the body raised a level; an eye dent and a
  // gill step.
  fish: {
    size: 0.96, dent: false, snap: false,
    h(u, v) {
      let h = 0;
      // The tail.
      const tu = -0.26 - u;
      if (tu > -0.04 && tu < 0.2) {
        const spread = 0.07 + Math.max(0, tu) * 1.1;
        const notch = tu > 0.1 && Math.abs(v) < (tu - 0.1) * 1.2;
        if (Math.abs(v) < spread && !notch) h = 0.13;
      }
      // Dorsal and belly fins.
      if (v > 0 && v < 0.26 && u > -0.12 && u < 0.1 && v < 0.26 - (u + 0.12) * 0.6) h = 0.13;
      if (v < 0 && v > -0.24 && u > -0.06 && u < 0.08 && -v < 0.24 - (u + 0.06) * 0.9) h = 0.13;
      if (inEllipse(u, v, 0.06, 0, 0.34, 0.18)) {
        h = 0.15;
        if (inEllipse(u, v, 0.04, 0, 0.27, 0.13)) h = 0.27;
        if (Math.abs(u - 0.17) < 0.025) h = 0.15; // the gill
        if (Math.hypot(u - 0.27, v - 0.05) < 0.045) h = 0.15; // the eye
      }
      return h;
    },
  },

  // A turtle: a plinth of shell, head, four flippers and tail; the shell raised a level with
  // grooves between six outer plates, and the middle plate a level higher again.
  turtle: {
    size: 0.96, dent: false, snap: false,
    h(u, v) {
      let h = 0;
      if (inEllipse(u, v, 0.37, 0, 0.1, 0.08)) h = 0.14; // the head
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        if (inEllipse(u, v, sx * 0.19, sz * 0.25, 0.13, 0.075, sz * sx * 0.6)) h = 0.12;
      }
      if (inEllipse(u, v, -0.35, 0, 0.07, 0.05)) h = Math.max(h, 0.12); // the tail
      if (inEllipse(u, v, 0, 0, 0.31, 0.25)) {
        h = 0.14;
        const su = u / 0.27, sv = v / 0.21;
        const e = Math.sqrt(su * su + sv * sv);
        if (e < 1) {
          h = 0.25;
          if (e < 0.45) h = 0.32; // the middle plate
          else if (e < 0.6) h = 0.21; // the groove round it
          else if (merlonAt(Math.atan2(sv, su), 6, 0.22)) h = 0.21; // between the outer plates
        }
      }
      return h;
    },
  },

  // Added in 2.0 for the two new beaches.

  // A spiral tower (Coral Cove): a tall cone of five whorls like a turret shell, each whorl a
  // rounded band with a groove spiralling up between them, and a point on top. 0.6 m across.
  conch: {
    size: 0.62, dent: false, snap: false,
    h(u, v) {
      const r = Math.hypot(u, v);
      const foot = 0.3, apex = 0.74, pitch = 0.13;
      if (r >= foot) return 0;
      // The plain cone, a touch convex, with a short drum at its foot.
      let h = Math.min(0.12 + apex * Math.pow(1 - r / foot, 0.85), apex);
      if (r > foot - 0.03) h = Math.min(h, 0.12);
      // The groove: the cone's height plus the angle round it, one pitch per turn.
      const a = Math.atan2(v, u) / TAU + 0.5;
      const ph = ((h - 0.12) / pitch + a) % 1;
      if (h > 0.14 && h < apex - 0.06 && ph < 0.2) h -= 0.03;
      if (r < 0.03) h = Math.max(h, apex + 0.04);
      return h;
    },
  },

  // A mesa (Desert Delta): a flat-topped butte on a broad lower terrace, both with wavy, eroded
  // outlines and sheer sides. 0.84 m across over all.
  mesa: {
    size: 0.86, dent: false, snap: false,
    h(u, v) {
      const r = Math.hypot(u, v), a = Math.atan2(v, u);
      // Lobed outlines: a few slow bulges round each tier.
      const lobe = (n: number, ph: number, amp: number) => 1 + amp * (0.6 * Math.sin(a * n + ph) + 0.4 * Math.sin(a * (n + 2) + ph * 1.7));
      const outer = 0.4 * lobe(3, 0.4, 0.07), inner = 0.25 * lobe(2, 1.3, 0.12);
      if (r >= outer) return 0;
      if (r >= inner) return draft(r, outer - 0.03, outer, 0.2);
      // The butte's top has a low rim where its edge was pressed hardest.
      return r > inner - 0.03 ? 0.5 : 0.48;
    },
  },

  // A clay brick (Desert Delta): a small sharp block 0.32 m long, 0.16 m wide and 0.14 m high,
  // to lay walls course by course.
  brick: {
    size: 0.34, dent: false, snap: true,
    h(u, v) {
      if (Math.abs(u) >= 0.16 || Math.abs(v) >= 0.08) return 0;
      // A shallow frog (the maker's dip) on top.
      return Math.abs(u) < 0.08 && Math.abs(v) < 0.03 ? 0.12 : 0.14;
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
const pressed = new Float32Array(WORK_SIDE * WORK_SIDE);
const coreG = new Float32Array(WORK_SIDE * WORK_SIDE);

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

/** Most a pressed face rises over one cell (m): damp packed sand stands to about 86°, 0.57 m per 4 cm cell, less a margin for the angle's jitter. */
const STAND_STEP = 0.5;

export function stampImpl(W: World, op: StampOp): StampResult {
  const fail = (reason: "sand" | "edge" | "water"): StampResult => ({ ok: false, used: 0, reason });
  if (!op || !isMold(op.mold) || !Number.isFinite(op.x) || !Number.isFinite(op.z)) return fail("edge");
  const def = MOLDS[op.mold];
  const scale = clamp(Number.isFinite(op.scale) ? op.scale : 1, 0.6, 1.6);
  const rot = Number.isFinite(op.rot) ? op.rot : 0;
  // Square molds turned square to the grid land their edges on cell boundaries (centre on a corner).
  let ox = op.x, oz = op.z;
  const quarter = rot / (Math.PI / 2);
  // Every raised mold is centred on a cell corner too, so its two halves come out alike.
  if (!def.dent || (def.snap && Math.abs(quarter - Math.round(quarter)) < 0.01 && Math.abs(scale - 1) < 1e-6)) {
    ox = Math.round(ox / CELL) * CELL; oz = Math.round(oz / CELL) * CELL;
  }
  const carried = op.carried === Infinity ? Infinity : Math.max(0, Number.isFinite(op.carried) ? op.carried : 0);
  const half = (def.size * scale) / 2 * Math.SQRT2;
  const i0 = Math.floor(colOf(ox - half) - 0.5), i1 = Math.ceil(colOf(ox + half) - 0.5);
  const j0 = Math.floor(rowOf(oz - half) - 0.5), j1 = Math.ceil(rowOf(oz + half) - 0.5);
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
          const dx = cellX(ci) + ((si + 0.5) / SUB - 0.5) * CELL - ox;
          const dz = cellZ(cj) + ((sj + 0.5) / SUB - 0.5) * CELL - oz;
          // Local +x of the mold maps to (cos rot, -sin rot) in the world.
          const u = (dx * ca - dz * sa) / scale, v = (dx * sa + dz * ca) / scale;
          SAMPLES[sj * SUB + si] = def.h(u, v);
        }
      }
      const h = median(SAMPLES) * scale;
      work[j * w + i] = h;
      if (h === 0) continue;
      if (ci < 0 || cj < 0 || ci >= N || cj >= NZ) { onEdge = true; continue; }
      const k = cj * N + ci;
      if (W.fade[k] < 0.999) onEdge = true;
      footprint++;
      wetSum += W.water[k];
      if (Math.abs(h) > peak) peak = Math.abs(h);
    }
  }
  if (footprint === 0 || onEdge) return fail("edge");
  if (wetSum / footprint > 0.03) return fail("water");
  // The mold rests where most of its body lies (where it is at least a third of its height): on
  // the floor of a tower's top rather than on its merlons, which then stand round its foot, and on
  // the taller ground when it straddles a step. A dent is measured from the lowest sand under it.
  let cores = 0;
  for (let j = 0; j < hgt; j++) {
    for (let i = 0; i < w; i++) {
      const h = work[j * w + i];
      if (h === 0) continue;
      const k = (j0 + j) * N + i0 + i;
      const g = W.ground[k];
      if (Math.abs(h) >= peak * 0.33) coreG[cores++] = g;
      if (g < minRim) minRim = g;
    }
  }
  if (cores === 0) return fail("edge");
  const sorted = coreG.subarray(0, cores).sort();
  maxCore = sorted[Math.min(cores - 1, Math.floor(cores * 0.6))];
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
  // Damp packed sand stands near vertical, but not as a cliff of any height: a face leans in by a
  // cell for each STAND_STEP it rises. Every cell is held under a cone standing on each cell around
  // it (the sand beside the mold as it lies, the pressed shape inside it), measured as the crow
  // flies, so a tall stack tapers smoothly instead of in cell-sized steps and stands at rest.
  if (!def.dent) {
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < hgt; j++) {
      for (let i = 0; i < w; i++) {
        const ng = work[j * w + i];
        if (Number.isNaN(ng)) continue;
        if (ng > hi) hi = ng;
        const g = W.ground[(j0 + j) * N + i0 + i];
        if (g < lo) lo = g;
      }
    }
    const reach = Math.min(8, Math.ceil((hi - lo) / STAND_STEP));
    if (reach >= 1) {
      // The shape as pressed (and the lying sand where the mold leaves it alone).
      const at = (i: number, j: number): number => {
        if (i >= 0 && j >= 0 && i < w && j < hgt) {
          const wv = pressed[j * w + i];
          if (!Number.isNaN(wv)) return wv;
        }
        const ci = i0 + i, cj = j0 + j;
        return ci < 0 || cj < 0 || ci >= N || cj >= NZ ? Infinity : W.ground[cj * N + ci];
      };
      pressed.set(work.subarray(0, w * hgt));
      for (let j = 0; j < hgt; j++) {
        for (let i = 0; i < w; i++) {
          const ng = pressed[j * w + i];
          if (Number.isNaN(ng)) continue;
          let cap = ng;
          for (let dj = -reach; dj <= reach; dj++) {
            for (let di = -reach; di <= reach; di++) {
              if (di === 0 && dj === 0) continue;
              // The ring of cells touching lower sand all get one step, corner to corner too, so a
              // round face is cut evenly; farther in it is the distance as the crow flies.
              const c = at(i + di, j + dj) + STAND_STEP * Math.max(1, Math.sqrt(di * di + dj * dj) - 0.41);
              if (c < cap) cap = c;
            }
          }
          const g = W.ground[(j0 + j) * N + i0 + i];
          if (cap < g) cap = g;
          if (cap < ng) { need -= ng - cap; work[j * w + i] = cap; }
        }
      }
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
        // Molded sand: wet from the bucket and packed hard. Its surface then dries in the sun to
        // the floor packed sand keeps (about a minute), which shows as a tower turning paler.
        // (Moisture from 0.4 to 0.75 gives packed sand the same angle: drying changes nothing else.)
        W.moist[k] = clamp(Math.max(W.moist[k], MOLD_MOIST), 0, 0.8);
        W.pack[k] = 1;
      } else if (def.dent) {
        W.pack[k] = Math.max(W.pack[k], 0.8);
      }
      W.undercut[k] = 0;
    }
  }
  W.activateRect(Math.max(1, i0), Math.max(1, j0), Math.min(N - 2, i1), Math.min(NZ - 2, j1));
  W.markDirty(i0, j0, i1, j1);
  W.sinceEdit = 0;
  return { ok: true, used: actual * CELL_AREA };
}

export const MOLD_IDS = Object.keys(MOLDS) as MoldId[];

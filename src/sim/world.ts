// The simulation's state: every grid, the sea, the things, and the bookkeeping that keeps work
// to where something is happening. The other files in src/sim are functions over a World.
import type { Bus } from "../core/bus";
import type { BeachId } from "../core/catalog";
import { CELL, CELLS, DIG_DEPTH, EDGE_FADE, HALF, LOW_TIDE, N, NZ, Z_MAX, cellX, cellZ, clamp, smoothstep } from "../core/constants";
import { beachProfile, riverAt, riverSurface, RIVER_DEPTH } from "../core/beachProfile";
import { hash2, rng } from "../core/noise";
import type { Events, SimFields, WaveFront } from "../core/contracts";
import { BEACH_PARAMS, type BeachParams } from "./beaches";
import {
  BAKED_ANGLE, REPOSE_JITTER, REPOSE_LOOSE, REPOSE_MOIST, REPOSE_PACKED, SLUMP_RATE_DAMP, SLUMP_RATE_DRY, SLUMP_RATE_SOAKED,
} from "./params";
import type { SimThing } from "./things";
import type { History } from "./history";

/** Sand cells of the plot (N columns by NZ rows). */
export const NN = CELLS;
/** Water cells per row (columns): the water grid has two sand cells a side. */
export const WM = N >> 1;
/** Water rows (from the land out to the sea edge). */
export const WMZ = NZ >> 1;
export const WNN = WM * WMZ;
/** Faces between water columns: (WM + 1) per row. */
export const WNU = (WM + 1) * WMZ;
/** Faces between water rows: WM per row, WMZ + 1 rows of faces. */
export const WNW = WM * (WMZ + 1);
/** Moisture and packing steps of the angle-of-repose table. */
export const REPOSE_MQ = 64;
export const REPOSE_PQ = 16;

/** A wave pulse at the plot's seaward edge. */
export interface Pulse {
  t0: number;
  height: number;
  duration: number;
  power: number;
  seed: number;
}

export class World {
  readonly bus: Bus;
  beach: BeachId = "dunes";
  bp: BeachParams = BEACH_PARAMS.dunes;

  // ---- The fields everyone sees (SimFields) ----
  readonly base = new Float32Array(NN);
  readonly bed = new Float32Array(NN);
  readonly ground = new Float32Array(NN);
  readonly moist = new Float32Array(NN);
  readonly pack = new Float32Array(NN);
  readonly water = new Float32Array(NN);
  readonly vx = new Float32Array(NN);
  readonly vz = new Float32Array(NN);
  readonly foam = new Float32Array(NN);
  readonly silt = new Float32Array(NN);
  readonly fields: SimFields;

  // ---- Internal fields ----
  /** Damage to steep faces from water at their foot; at 1 the face gives way. */
  readonly undercut = new Float32Array(NN);
  /** 0 at the plot's outermost cells .. 1 from EDGE_FADE cells in: how much edits and erosion count. */
  readonly fade = new Float32Array(NN);
  /** 1 where a heavy thing (rock, chest, a log on the sand) stands: water and sand go round. */
  readonly solid = new Uint8Array(NN);
  /** Fixed random factor per cell on the angle of repose. */
  readonly jitter = new Float32Array(NN);
  /**
   * The delta's river: the level of its water just outside the plot's left side per water row
   * (-Infinity where it doesn't run), and the sand cells of its bed inside (1), where its water
   * neither drains away nor lets the solver rest.
   */
  readonly riverL = new Float32Array(NZ >> 1).fill(-Infinity);
  readonly riverBed = new Uint8Array(NN);
  river = false;
  /** The look at the river's water total that tells when it has settled (see riverSteady in index.ts). */
  riverClock = 0;
  riverTotal = -1;
  riverQuiet = false;
  /** Ground just beyond the seaward edge of the simulated water (the open sea there), per column. */
  readonly seaGround = new Float32Array(N);

  // ---- Water solver: its own grid of WM × WMZ cells, two sand cells a side (see water.ts) ----
  /** Water per water cell: its volume over the cell's area (m). */
  readonly hv = new Float32Array(WNN);
  /** Water surface height of each water cell (m), from hv and the sand under it. */
  readonly eta = new Float32Array(WNN);
  /** Sand carried by the water, as metres of sand height over the water cell. */
  readonly sed = new Float32Array(WNN);
  /** Foam on each water cell (0..1). */
  readonly cfoam = new Float32Array(WNN);
  /** Mean velocity of each water cell (m/s). */
  readonly cvx = new Float32Array(WNN);
  readonly cvz = new Float32Array(WNN);
  /** How many of the four sand cells under a water cell hold a heavy thing (4: closed to water). */
  readonly csolid = new Uint8Array(WNN);
  /** Velocity on faces between columns (index J*(WM+1)+I is the face left of water cell I). */
  u = new Float32Array(WNU);
  /** Velocity on faces between rows (index J*WM+I is the face above water cell (I, J), towards -z). */
  w = new Float32Array(WNW);
  /** Second buffers for the velocities (the solver writes the new ones here, then swaps). */
  u2 = new Float32Array(WNU);
  w2 = new Float32Array(WNW);
  /** Depth of water each face carries this step (m), from the upwind surface and the sand at the face. */
  readonly du = new Float32Array(WNU);
  readonly dw = new Float32Array(WNW);
  /** Per water cell: how much of its outflow may leave this step (so no cell goes below empty). */
  readonly outScale = new Float32Array(WNN);
  /** Per water cell: silt and foam concentration at the start of the step. */
  readonly conc = new Float32Array(WNN);
  readonly foamC = new Float32Array(WNN);
  /** Per sand column: wave height arriving at the seaward edge this step. */
  readonly edgeEta = new Float32Array(N);
  /**
   * The last water row the solver works on: the seaward edge of the simulated water, where the
   * sea's waves come in. It stays at the low-tide line (WM - 1, as on the plot before it reached
   * into the sea) until players move sand out under the water, and then moves out beyond what they
   * did (see edgeStep in water.ts). Beyond it lies still water over sand nobody touched, which
   * costs nothing to keep.
   */
  edgeRow = WM - 1;
  /** Seconds the edge has wanted to move out while a wave was coming in at it. */
  edgeWait = 0;
  /** Steps until the next look at the sea part for sand that players moved. */
  edgeScan = 0;
  /** The sea level the still water beyond the edge was last drawn at. */
  stripLevel = NaN;
  /** Water rows the solver works on: water columns lo..hi (inclusive); lo > hi means none. */
  readonly rowLo = new Int32Array(WMZ);
  readonly rowHi = new Int32Array(WMZ);
  /** Wet extent per water row found by the last step. */
  readonly wetLo = new Int32Array(WMZ);
  readonly wetHi = new Int32Array(WMZ);
  /** The sand-grid fields were last drawn for these water rows (lo > hi: none). */
  readonly drawnLo = new Int32Array(WMZ);
  readonly drawnHi = new Int32Array(WMZ);
  /** The ranges must be rebuilt from the water (something outside the solver changed it). */
  waterDirty = true;
  /** False while the water is still: the solver rests. */
  waterAwake = true;
  /** Seconds the water has been nearly still. */
  stillTime = 0;
  maxSpeed = 0;
  /** Sand the sea has carried out over the seaward edge since reset (m of height summed over sand cells). */
  sandOut = 0;

  // ---- Sand slumping: a list of cells that may need to slide ----
  readonly slumpFlag = new Uint8Array(NN);
  slumpList = new Int32Array(NN);
  slumpNext = new Int32Array(NN);
  slumpCount = 0;
  /** tan(angle of repose) by moisture step and packing step, for this beach. */
  readonly tanTable = new Float32Array(REPOSE_MQ * REPOSE_PQ);
  /** Slide rate by moisture step. */
  readonly rateTable = new Float32Array(REPOSE_MQ);
  /** The table index each cell had at the last soil pass (a change wakes it). */
  readonly reposeKey = new Uint8Array(NN);
  /** Moisture and packing in 32 steps as the renderer last saw it (for the dirty rectangle). */
  readonly moistSeen = new Uint8Array(NN);

  // ---- Faces that gave way, waiting to fall ----
  readonly collapseQueue = new Int32Array(1024);
  collapseCount = 0;
  /** Collapses this step: x, z, volume triples. */
  readonly collapses: number[] = [];
  /** The best splash since the last one announced. */
  splashX = 0;
  splashZ = 0;
  splashPower = 0;
  lastSplash = -1;

  // ---- The sea ----
  level = LOW_TIDE;
  target = LOW_TIDE;
  rate = 0.02;
  swell = 0;
  period = 8;
  /** The water table under the beach (follows the sea level, slowly). */
  table = LOW_TIDE;
  readonly fronts: WaveFront[] = [];
  readonly pulses: Pulse[] = [];
  nextSwell = 4;

  // ---- Things ----
  things: SimThing[] = [];
  nextThingId = 1;
  solidDirty = true;

  // ---- Bookkeeping ----
  time = 0;
  /** Soil pass: the next row to visit. */
  soilRow = 0;
  /** Changed cells since the renderer last asked. */
  dirtyI0 = N;
  dirtyJ0 = NZ;
  dirtyI1 = -1;
  dirtyJ1 = -1;
  /** While > 0, events are not sent (settle()). */
  mute = 0;
  random: () => number = rng(1);
  history!: History;
  /** Drops of the drip brush owed (fractions carry over between frames). */
  dripAcc = 0;
  /** Seconds since the last edit (brush, stamp): keeps the water awake a moment. */
  sinceEdit = 99;

  constructor(bus: Bus) {
    this.bus = bus;
    this.fields = {
      base: this.base, bed: this.bed, ground: this.ground, moist: this.moist, pack: this.pack,
      water: this.water, vx: this.vx, vz: this.vz, foam: this.foam, silt: this.silt,
    };
    for (let j = 0; j < NZ; j++) {
      for (let i = 0; i < N; i++) {
        const d = Math.min(i, j, N - 1 - i, NZ - 1 - j);
        this.fade[j * N + i] = d <= 0 ? 0 : smoothstep(0, EDGE_FADE, d);
        this.jitter[j * N + i] = 1 + REPOSE_JITTER * (hash2(i, j, 777) * 2 - 1);
      }
    }
  }

  emit<K extends keyof Events>(name: K, data: Events[K]): void {
    if (this.mute > 0) return;
    this.bus.emit(name, data);
  }

  /** A fresh beach: untouched sand, still sea at low tide, nothing on it. */
  resetBeach(beach: BeachId): void {
    this.beach = beach;
    this.bp = BEACH_PARAMS[beach] ?? BEACH_PARAMS.dunes;
    this.sandOut = 0;
    this.buildTables();
    computeBase(beach, this.base);
    for (let k = 0; k < NN; k++) {
      this.bed[k] = this.base[k] - DIG_DEPTH;
      this.ground[k] = this.base[k];
      this.pack[k] = 0.15;
    }
    this.setEdgeRow(WM - 1);
    this.edgeScan = 0;
    this.level = this.target = this.table = LOW_TIDE;
    this.rate = 0.02;
    this.swell = 0;
    this.period = 8;
    this.fronts.length = 0;
    this.pulses.length = 0;
    this.nextSwell = 4;
    this.time = 0;
    this.random = rng(0x5eed ^ (beach.length * 7919));
    this.water.fill(0); this.vx.fill(0); this.vz.fill(0); this.foam.fill(0); this.silt.fill(0);
    this.undercut.fill(0); this.solid.fill(0);
    this.hv.fill(0); this.sed.fill(0); this.cfoam.fill(0); this.cvx.fill(0); this.cvz.fill(0); this.csolid.fill(0);
    this.u.fill(0); this.w.fill(0); this.u2.fill(0); this.w2.fill(0); this.du.fill(0); this.dw.fill(0);
    this.rowLo.fill(0); this.rowHi.fill(-1); this.drawnLo.fill(0); this.drawnHi.fill(-1);
    this.slumpFlag.fill(0); this.slumpCount = 0;
    this.collapseCount = 0; this.collapses.length = 0;
    this.splashPower = 0; this.lastSplash = -1;
    this.things = [];
    this.nextThingId = 1;
    this.solidDirty = true;
    this.sinceEdit = 99;
    this.initRiver();
    this.initMoisture();
    this.fillSea();
    this.markDirty(0, 0, N - 1, NZ - 1);
  }

  /** Where the delta's river comes in and which cells are its bed (nothing on other beaches). */
  initRiver(): void {
    this.riverL.fill(-Infinity);
    this.riverBed.fill(0);
    this.river = !!this.bp.river;
    if (!this.river) return;
    const rows = NZ >> 1;
    for (let J = 0; J < rows; J++) {
      const z = cellZ(2 * J + 1);
      const r = riverAt(-HALF + CELL, z);
      // Water outside stands over the bed out to where the banks rise above it.
      if (r && r.d < 0.75) this.riverL[J] = riverSurface(r.s);
    }
    for (let j = 0; j < NZ; j++) for (let i = 0; i < N; i++) {
      const r = riverAt(cellX(i), cellZ(j));
      // Its bed, and the fan where it spreads over the foreshore to the sea.
      const z = cellZ(j);
      if (r && r.d < 0.62 + Math.max(0, z - 2) * 0.45 && this.base[j * N + i] < riverSurface(r.s) + 0.005) this.riverBed[j * N + i] = 1;
    }
  }

  /** The river's water over its bed (and in anything dug beside it that it reaches). */
  fillRiver(): void {
    if (!this.river) return;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i;
      if (!this.riverBed[k] || this.solid[k]) continue;
      const r = riverAt(cellX(i), cellZ(j));
      if (!r) continue;
      const d = Math.min(riverSurface(r.s), this.base[k] + RIVER_DEPTH * 1.2) - this.ground[k];
      if (d > this.water[k]) this.water[k] = d;
    }
  }

  /** Moisture the untouched beach starts with: damp near the water table, dry on the berm. */
  initMoisture(): void {
    for (let k = 0; k < NN; k++) {
      const above = this.ground[k] - this.table;
      const m = clamp(1 - Math.max(0, above - 0.02) / 0.28, 0, 1);
      this.moist[k] = Math.max(0.04, m);
      this.reposeKey[k] = this.reposeIndex(k);
      this.moistSeen[k] = (this.moist[k] * 31.99) | 0;
    }
  }

  /** Fill everything below the sea level with still water (and nothing else). */
  fillSea(): void {
    const lvl = this.level;
    for (let k = 0; k < NN; k++) {
      const d = lvl - this.ground[k];
      this.water[k] = d > 0 && !this.solid[k] ? d : 0;
    }
    this.fillRiver();
    for (let J = 0; J < WMZ; J++) {
      for (let I = 0; I < WM; I++) {
        const k = 2 * J * N + 2 * I;
        this.hv[J * WM + I] = 0.25 * (this.water[k] + this.water[k + 1] + this.water[k + N] + this.water[k + N + 1]);
        this.sed[J * WM + I] = 0;
      }
    }
    this.waterDirty = true;
    this.waterAwake = true;
  }

  /** Add (or take, if negative) water of depth dh on sand cell k: it goes into the water cell over it. */
  addWater(k: number, dh: number): void {
    const K = ((k >> 9) * WM) + ((k & (N - 1)) >> 1);
    const before = this.hv[K];
    let hv = before + dh * 0.25;
    // Water taken away (a thing pressed into it, soaking away) leaves its share of the sand behind.
    if (dh < 0 && before > 0 && hv > 1e-7 && this.sed[K] > 0) {
      const left = this.sed[K] * Math.min(1, (-dh * 0.25) / before);
      this.sed[K] -= left;
      if (this.history.rec) this.history.touch(k, 2);
      this.ground[k] += left * 4;
      this.markDirtyCell(k);
    }
    if (!(hv > 1e-7)) {
      hv = 0;
      // The sand it carried stays behind.
      if (this.sed[K] > 0) { if (this.history.rec) this.history.touch(k, 2); this.ground[k] += this.sed[K] * 4; this.sed[K] = 0; this.markDirtyCell(k); }
    }
    this.hv[K] = hv;
    const h = this.water[k] + dh;
    this.water[k] = h > 0 ? h : 0;
    if (before <= 0 && hv > 0) this.waterDirty = true;
  }

  buildTables(): void {
    const bp = this.bp;
    for (let mq = 0; mq < REPOSE_MQ; mq++) {
      const m = mq / (REPOSE_MQ - 1);
      const loose = interp(REPOSE_MOIST, REPOSE_LOOSE, m);
      const packed = interp(REPOSE_MOIST, REPOSE_PACKED, m);
      // The damp part of the curve gets the beach's damp bonus.
      const dampness = clamp(1 - Math.abs(m - 0.57) / 0.35, 0, 1);
      for (let pq = 0; pq < REPOSE_PQ; pq++) {
        const p = pq / (REPOSE_PQ - 1);
        // A beach's softer sand shows in loose heaps; what is pressed damp and hard stands as
        // steeply on every beach (a mold's shape must come out whole everywhere).
        let add = bp.angleAdd + bp.dampAdd * dampness;
        if (add < 0) add *= 1 - p * dampness;
        let deg = loose + (packed - loose) * p + add;
        // Clay that was packed keeps its steep sides as it dries: the sun bakes it hard. (Soaked,
        // it softens like any sand: the water takes its packing away.)
        if (bp.bake && m < 0.86) deg = Math.max(deg, BAKED_ANGLE * bp.bake * smoothstep(0.45, 0.85, p) + deg * (1 - bp.bake * smoothstep(0.45, 0.85, p)));
        deg = clamp(deg, 10, 88.5);
        this.tanTable[mq * REPOSE_PQ + pq] = Math.tan((deg * Math.PI) / 180);
      }
      this.rateTable[mq] = m < 0.2 ? SLUMP_RATE_DRY : m < 0.86 ? SLUMP_RATE_DAMP : SLUMP_RATE_SOAKED;
    }
  }

  reposeIndex(k: number): number {
    const mq = (clamp(this.moist[k], 0, 1) * (REPOSE_MQ - 1) + 0.5) | 0;
    const pq = (clamp(this.pack[k], 0, 1) * (REPOSE_PQ - 1) + 0.5) | 0;
    // Packed into a byte: 6 bits of moisture, 2 of packing is too coarse for the table but
    // enough to notice a change worth re-checking the slope for.
    return ((mq >> 1) << 3) | (pq >> 1);
  }

  /** tan of the angle of repose of cell k right now. */
  tanRepose(k: number): number {
    const mq = (clamp(this.moist[k], 0, 1) * (REPOSE_MQ - 1) + 0.5) | 0;
    const pq = (clamp(this.pack[k], 0, 1) * (REPOSE_PQ - 1) + 0.5) | 0;
    return this.tanTable[mq * REPOSE_PQ + pq] * this.jitter[k];
  }

  markDirty(i0: number, j0: number, i1: number, j1: number): void {
    if (i0 < this.dirtyI0) this.dirtyI0 = i0 < 0 ? 0 : i0;
    if (j0 < this.dirtyJ0) this.dirtyJ0 = j0 < 0 ? 0 : j0;
    if (i1 > this.dirtyI1) this.dirtyI1 = i1 >= N ? N - 1 : i1;
    if (j1 > this.dirtyJ1) this.dirtyJ1 = j1 >= NZ ? NZ - 1 : j1;
  }

  markDirtyCell(k: number): void {
    const i = k & (N - 1), j = k >> 8;
    if (i < this.dirtyI0) this.dirtyI0 = i;
    if (i > this.dirtyI1) this.dirtyI1 = i;
    if (j < this.dirtyJ0) this.dirtyJ0 = j;
    if (j > this.dirtyJ1) this.dirtyJ1 = j;
  }

  /** Put a cell on the list of cells that may have to slide. */
  activate(k: number): void {
    if (this.slumpFlag[k]) return;
    this.slumpFlag[k] = 1;
    this.slumpNext[this.slumpCount++] = k;
  }

  /** Put every cell of a rectangle (plus a margin) on the slide list. */
  activateRect(i0: number, j0: number, i1: number, j1: number): void {
    i0 = Math.max(1, i0 - 1); j0 = Math.max(1, j0 - 1);
    i1 = Math.min(N - 2, i1 + 1); j1 = Math.min(NZ - 2, j1 + 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.activate(j * N + i);
  }

  /** Put the seaward edge of the simulated water after water row J (see edgeRow). */
  setEdgeRow(J: number): void {
    this.edgeRow = J;
    const j = 2 * J + 2;
    for (let i = 0; i < N; i++) this.seaGround[i] = j < NZ ? this.base[j * N + i] : beachProfile(this.beach, cellX(i), Z_MAX + CELL * 0.5);
    this.edgeWait = 0;
    this.stripLevel = NaN;
    this.wakeWater();
  }

  /** World z of the seaward edge of the simulated water. */
  get edgeZ(): number {
    return cellZ(2 * this.edgeRow + 1) + CELL * 0.5;
  }

  wakeWater(): void {
    this.riverTotal = -1;
    this.riverQuiet = false;
    this.waterAwake = true;
    this.waterDirty = true;
    this.stillTime = 0;
  }
}

/** The untouched beach for every cell. */
export function computeBase(beach: BeachId, out: Float32Array): void {
  for (let j = 0; j < NZ; j++) {
    const z = cellZ(j);
    for (let i = 0; i < N; i++) out[j * N + i] = beachProfile(beach, cellX(i), z);
  }
}

function interp(xs: readonly number[], ys: readonly number[], x: number): number {
  if (x <= xs[0]) return ys[0];
  for (let k = 1; k < xs.length; k++) {
    if (x <= xs[k]) {
      const t = (x - xs[k - 1]) / (xs[k] - xs[k - 1]);
      return ys[k - 1] + (ys[k] - ys[k - 1]) * t;
    }
  }
  return ys[ys.length - 1];
}

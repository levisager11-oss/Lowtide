// Saving a beach as compact bytes: "LTB" + version, a zlib stream, and a checksum of what it holds:
//   beach, precision, rows, ground, moisture, packing (each predicted from its neighbours and
//   written as small variable-length numbers, so untouched sand costs next to nothing), things.
// Version 1 (the plot before it reached into the sea) has no row count: it always held the N
// rows of the beach part. Such a save loads into those rows, with untouched sea bed beyond.
// Loading reads everything into scratch space and checks it before anything is changed, so a
// bad file throws and leaves the simulation as it was.
import { unzlibSync, zlibSync } from "fflate";
import { BEACHES, THINGS, type BeachId, type ThingKind } from "../core/catalog";
import { DIG_DEPTH, HALF, MAX_HEIGHT, N, NZ, Z_MAX } from "../core/constants";
import type { ThingState } from "../core/contracts";
import { NN, computeBase, type World } from "./world";
import { SimThing, isThingKind } from "./things";

const MAGIC = [0x4c, 0x54, 0x42]; // "LTB"
const VERSION = 2;
/** Rows a version 1 save holds (the old square plot). */
const V1_ROWS = N;
/** Stay below this (bytes): beyond it, the ground is stored coarser. */
const SIZE_LIMIT = 70 * 1024;
const STATES: ThingState[] = ["ok", "buried", "floating", "fallen", "gone"];
/** Moisture and packing are stored in this many steps (fewer when the save has to shrink). */
const LEVELS = 31;
/** Coarser and coarser ways to store a beach: ground step (mm, as a power of two) and moisture/packing steps. */
const PRECISION: readonly [number, number][] = [[0, 31], [1, 31], [1, 15], [2, 15], [2, 7], [3, 7], [4, 3], [5, 3], [6, 1]];

/** A 32-bit checksum of the uncompressed data (FNV-1a), so damaged files are caught for sure. */
function checksum(b: Uint8Array): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

class Writer {
  buf = new Uint8Array(1 << 16);
  n = 0;
  byte(v: number): void {
    if (this.n >= this.buf.length) { const b = new Uint8Array(this.buf.length * 2); b.set(this.buf); this.buf = b; }
    this.buf[this.n++] = v & 255;
  }
  uint(v: number): void {
    v = Math.max(0, Math.floor(v));
    while (v >= 128) { this.byte((v & 127) | 128); v = Math.floor(v / 128); }
    this.byte(v);
  }
  int(v: number): void { this.uint(v >= 0 ? v * 2 : -v * 2 - 1); }
  str(s: string): void { this.uint(s.length); for (let i = 0; i < s.length; i++) this.byte(s.charCodeAt(i)); }
  bytes(): Uint8Array { return this.buf.subarray(0, this.n); }
}

class Reader {
  constructor(private readonly buf: Uint8Array, public n = 0) {}
  byte(): number {
    if (this.n >= this.buf.length) throw new Error("sim: save data ends too early");
    return this.buf[this.n++];
  }
  uint(): number {
    let v = 0, mul = 1;
    for (let s = 0; s < 6; s++) {
      const b = this.byte();
      v += (b & 127) * mul;
      if (b < 128) return v;
      mul *= 128;
    }
    throw new Error("sim: bad number in save data");
  }
  int(): number { const u = this.uint(); return u % 2 === 0 ? u / 2 : -(u + 1) / 2; }
  str(max: number): string {
    const len = this.uint();
    if (len > max) throw new Error("sim: bad text in save data");
    let s = "";
    for (let i = 0; i < len; i++) s += String.fromCharCode(this.byte());
    return s;
  }
  get done(): boolean { return this.n === this.buf.length; }
}

/** The usual neighbour prediction for images (LOCO-I): good on slopes and at sharp edges. */
function predict(q: Int32Array, i: number, j: number): number {
  const k = j * N + i;
  const a = i > 0 ? q[k - 1] : 0, b = j > 0 ? q[k - N] : 0, c = i > 0 && j > 0 ? q[k - N - 1] : 0;
  if (i === 0) return b;
  if (j === 0) return a;
  if (c >= Math.max(a, b)) return Math.min(a, b);
  if (c <= Math.min(a, b)) return Math.max(a, b);
  return a + b - c;
}

function writeGrid(w: Writer, q: Int32Array): void {
  for (let j = 0; j < NZ; j++) for (let i = 0; i < N; i++) w.int(q[j * N + i] - predict(q, i, j));
}

/** Read the first `rows` rows of a grid. */
function readGrid(r: Reader, q: Int32Array, rows: number, lo: number, hi: number): void {
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < N; i++) {
      const v = r.int() + predict(q, i, j);
      if (v < lo || v > hi) throw new Error("sim: value out of range in save data");
      q[j * N + i] = v;
    }
  }
}

function encode(W: World, shift: number, levels: number, effort: 6 | 9 = 9): Uint8Array {
  const w = new Writer();
  w.uint(BEACHES.indexOf(W.beach));
  w.uint(shift);
  w.uint(levels);
  w.uint(NZ);
  const quant = 0.001 * (1 << shift);
  const q = new Int32Array(NN);
  for (let k = 0; k < NN; k++) q[k] = Math.round((W.ground[k] - W.base[k]) / quant);
  writeGrid(w, q);
  for (let k = 0; k < NN; k++) q[k] = Math.round(W.moist[k] * levels);
  writeGrid(w, q);
  for (let k = 0; k < NN; k++) q[k] = Math.round(W.pack[k] * levels);
  writeGrid(w, q);
  // Things, with their kinds written once by name (robust to the catalog growing).
  const things = W.things.filter((t) => t.state !== "gone");
  const kinds = [...new Set(things.map((t) => t.kind))];
  w.uint(kinds.length);
  for (const k of kinds) w.str(k);
  w.uint(things.length);
  const mm = (v: number) => Math.round(v * 1000);
  for (const t of things) {
    w.uint(kinds.indexOf(t.kind));
    w.uint(t.variant);
    w.int(mm(t.x)); w.int(mm(t.y)); w.int(mm(t.z));
    w.uint(Math.round((((t.rot % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * 1024) % 1024);
    w.uint(Math.round(t.scale * 100));
    w.uint(Math.round(t.tilt * 255));
    w.uint(Math.round((((t.tiltDir % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * 255) % 256);
    w.uint(STATES.indexOf(t.state));
    w.uint(Math.round(t.integrity * 255));
    w.int(mm(t.plantY)); w.int(mm(t.footA)); w.int(mm(t.footB));
  }
  const raw = w.bytes();
  const packed = zlibSync(raw, { level: effort });
  const out = new Uint8Array(packed.length + 8);
  out.set(MAGIC, 0);
  out[3] = VERSION;
  out.set(packed, 4);
  const sum = checksum(raw);
  out[out.length - 4] = sum >>> 24; out[out.length - 3] = (sum >>> 16) & 255;
  out[out.length - 2] = (sum >>> 8) & 255; out[out.length - 1] = sum & 255;
  return out;
}

export function saveWorld(W: World): Uint8Array {
  // Packed quickly first (saving happens while someone is playing; the hardest packing takes about
  // twice as long for a few percent); only a castle that is too big gets the hardest packing.
  let bytes = encode(W, PRECISION[0][0], PRECISION[0][1], 6);
  if (bytes.length > SIZE_LIMIT) bytes = encode(W, PRECISION[0][0], PRECISION[0][1]);
  // Still too big: store it coarser rather than refuse.
  for (let p = 1; bytes.length > SIZE_LIMIT && p < PRECISION.length; p++) bytes = encode(W, PRECISION[p][0], PRECISION[p][1]);
  return bytes;
}

export interface Loaded {
  beach: BeachId;
  base: Float32Array;
  ground: Float32Array;
  moist: Float32Array;
  pack: Float32Array;
  /** Rows the save held (the rest of ground is the untouched beach; moist and pack there are 0 and to be filled in fresh). */
  rows: number;
  things: SimThing[];
}

/** Read save bytes completely and check them; throws on anything wrong. Changes nothing. */
export function decodeWorld(data: Uint8Array): Loaded {
  if (!(data instanceof Uint8Array) || data.length < 10) throw new Error("sim: not a Lowtide beach");
  if (data[0] !== MAGIC[0] || data[1] !== MAGIC[1] || data[2] !== MAGIC[2]) throw new Error("sim: not a Lowtide beach");
  const version = data[3];
  if (version !== VERSION && version !== 1) throw new Error(`sim: unknown save version ${version}`);
  let raw: Uint8Array;
  try { raw = unzlibSync(data.subarray(4, data.length - 4)); } catch { throw new Error("sim: damaged save data"); }
  const n = data.length;
  const sum = ((data[n - 4] << 24) | (data[n - 3] << 16) | (data[n - 2] << 8) | data[n - 1]) >>> 0;
  if (sum !== checksum(raw)) throw new Error("sim: damaged save data");
  const r = new Reader(raw);
  const bi = r.uint();
  if (bi >= BEACHES.length) throw new Error("sim: unknown beach in save data");
  const beach = BEACHES[bi];
  const shift = r.uint();
  if (shift > 6) throw new Error("sim: bad precision in save data");
  const levels = r.uint();
  if (levels < 1 || levels > LEVELS) throw new Error("sim: bad precision in save data");
  const rows = version === 1 ? V1_ROWS : r.uint();
  if (rows < 1 || rows > NZ) throw new Error("sim: bad size in save data");
  const quant = 0.001 * (1 << shift);
  const base = new Float32Array(NN);
  computeBase(beach, base);
  const q = new Int32Array(NN);
  const cells = rows * N;
  readGrid(r, q, rows, -Math.round(1 / quant), Math.round(4 / quant));
  const ground = new Float32Array(NN);
  for (let k = 0; k < NN; k++) {
    const g = base[k] + (k < cells ? q[k] * quant : 0);
    ground[k] = Math.min(MAX_HEIGHT, Math.max(base[k] - DIG_DEPTH, g));
  }
  const moist = new Float32Array(NN), pack = new Float32Array(NN);
  readGrid(r, q, rows, 0, levels);
  for (let k = 0; k < cells; k++) moist[k] = q[k] / levels;
  readGrid(r, q, rows, 0, levels);
  for (let k = 0; k < cells; k++) pack[k] = q[k] / levels;
  const nk = r.uint();
  if (nk > 200) throw new Error("sim: bad things in save data");
  const kinds: ThingKind[] = [];
  for (let n = 0; n < nk; n++) {
    const s = r.str(64);
    if (!isThingKind(s)) throw new Error(`sim: unknown thing ${s} in save data`);
    kinds.push(s);
  }
  const nt = r.uint();
  if (nt > 5000) throw new Error("sim: too many things in save data");
  const things: SimThing[] = [];
  const lim = HALF * 1000, zMax = Z_MAX * 1000;
  for (let n = 0; n < nt; n++) {
    const ki = r.uint();
    if (ki >= kinds.length) throw new Error("sim: bad thing in save data");
    const variant = r.uint();
    const x = r.int(), y = r.int(), z = r.int();
    if (Math.abs(x) > lim || z < -lim || z > zMax || Math.abs(y) > 5000) throw new Error("sim: thing out of place in save data");
    const t = new SimThing(n + 1, kinds[ki], variant);
    t.x = x / 1000; t.y = y / 1000; t.z = z / 1000;
    t.rot = (r.uint() / 1024) * 2 * Math.PI;
    t.scale = r.uint() / 100;
    t.tilt = Math.min(1, r.uint() / 255);
    t.tiltDir = (r.uint() / 255) * 2 * Math.PI;
    const si = r.uint();
    if (si >= STATES.length || !(t.scale > 0 && t.scale < 10)) throw new Error("sim: bad thing in save data");
    t.state = STATES[si];
    t.integrity = Math.min(1, r.uint() / 255);
    t.plantY = r.int() / 1000; t.footA = r.int() / 1000; t.footB = r.int() / 1000;
    if (t.state !== "gone") things.push(t);
  }
  if (!r.done) throw new Error("sim: unexpected data at the end of the save");
  void THINGS;
  return { beach, base, ground, moist, pack, rows, things };
}

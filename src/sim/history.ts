// Undo and redo. Each step remembers only the tiles (16 × 16 cells) of sand that changed, copied
// the first time something writes to them ("copy on write"), plus the things if they changed.
//
// While a stroke is open, every change to the sand is recorded (brushes, stamps, and whatever the
// water does in the meantime). After endStroke, sliding sand caused by the stroke is still
// recorded until it has settled, so undo puts back exactly what the stroke started.
import { N, NZ } from "../core/constants";
import type { World } from "./world";
import { cloneThing, type SimThing } from "./things";

const TILE = 16;
/** Tiles per row of tiles (across the plot), and rows of tiles (from land to sea). */
const TILES = N / TILE;
const TILE_ROWS = NZ / TILE;
const TILE_CELLS = TILE * TILE;
/** Undo steps kept. */
const MAX_STEPS = 20;
/** Memory the history may use for tile copies (bytes); the oldest steps go first. */
const MAX_BYTES = 16 * 1024 * 1024;

interface Step {
  /** Tile numbers, and for each a copy of ground, moist and pack before the step. */
  tiles: number[];
  before: Float32Array[];
  /** The same tiles as they were when the step was undone (for redo). */
  after: Float32Array[] | null;
  thingsBefore: SimThing[] | null;
  thingsAfter: SimThing[] | null;
  nextIdBefore: number;
  nextIdAfter: number;
}

export class History {
  /** 0 not recording, 1 recording sliding sand only, 2 recording everything. */
  rec: 0 | 1 | 2 = 0;
  private readonly W: World;
  private steps: Step[] = [];
  private pos = 0;
  private open: Step | null = null;
  /** Which tiles the open step has copied (by tile number). */
  private readonly saved = new Uint8Array(TILES * TILE_ROWS);

  constructor(W: World) {
    this.W = W;
  }

  get canUndo(): boolean { return this.pos > 0; }
  get canRedo(): boolean { return this.pos < this.steps.length; }

  begin(): void {
    this.close();
    this.steps.length = this.pos;
    const step: Step = { tiles: [], before: [], after: null, thingsBefore: null, thingsAfter: null, nextIdBefore: this.W.nextThingId, nextIdAfter: 0 };
    this.steps.push(step);
    this.pos = this.steps.length;
    this.open = step;
    this.rec = 2;
    this.trim();
  }

  end(): void {
    if (!this.open) return;
    if (this.open.tiles.length === 0 && !this.open.thingsBefore && this.W.slumpCount === 0) {
      // Nothing happened: no undo step.
      this.drop();
      return;
    }
    this.rec = 1;
  }

  /** Called every step: stop recording once the sand the stroke set sliding has come to rest. */
  tick(): void {
    if (this.rec === 1 && this.W.slumpCount === 0) this.close();
  }

  /** Remember cell k's tile before it changes (if the open step hasn't yet). level: 1 sliding, 2 anything. */
  touch(k: number, level: 1 | 2): void {
    if (this.rec < level) return;
    const t = ((k >> 8) >> 4) * TILES + ((k & (N - 1)) >> 4);
    if (this.saved[t]) return;
    this.saveTile(t);
  }

  /** Remember every tile of a cell rectangle. */
  touchRect(i0: number, j0: number, i1: number, j1: number): void {
    if (this.rec < 2) return;
    i0 = Math.max(0, i0); j0 = Math.max(0, j0); i1 = Math.min(N - 1, i1); j1 = Math.min(NZ - 1, j1);
    for (let tj = j0 >> 4; tj <= j1 >> 4; tj++) {
      for (let ti = i0 >> 4; ti <= i1 >> 4; ti++) {
        const t = tj * TILES + ti;
        if (!this.saved[t]) this.saveTile(t);
      }
    }
  }

  /** The things are about to change: remember them as they were (once per step). */
  thingsChanging(): void {
    if (this.rec !== 2 || !this.open || this.open.thingsBefore) return;
    this.open.thingsBefore = this.W.things.map(cloneThing);
    this.open.nextIdBefore = this.W.nextThingId;
  }

  undo(): boolean {
    this.close();
    if (this.pos === 0) return false;
    const step = this.steps[this.pos - 1];
    step.after = step.tiles.map((t) => this.copyTile(t));
    for (let n = 0; n < step.tiles.length; n++) this.writeTile(step.tiles[n], step.before[n]);
    if (step.thingsBefore) {
      step.thingsAfter = this.W.things.map(cloneThing);
      step.nextIdAfter = this.W.nextThingId;
      this.W.things = step.thingsBefore.map(cloneThing);
      this.W.solidDirty = true;
    }
    this.pos--;
    return true;
  }

  redo(): boolean {
    this.close();
    if (this.pos >= this.steps.length) return false;
    const step = this.steps[this.pos];
    if (!step.after) return false;
    // Copy the current state again so a later undo returns to it.
    const now = step.tiles.map((t) => this.copyTile(t));
    for (let n = 0; n < step.tiles.length; n++) this.writeTile(step.tiles[n], step.after[n]);
    step.before = now;
    if (step.thingsAfter) {
      step.thingsBefore = this.W.things.map(cloneThing);
      this.W.things = step.thingsAfter.map(cloneThing);
      this.W.nextThingId = Math.max(this.W.nextThingId, step.nextIdAfter);
      this.W.solidDirty = true;
    }
    this.pos++;
    return true;
  }

  clear(): void {
    this.close();
    this.steps = [];
    this.pos = 0;
  }

  private close(): void {
    if (this.open) {
      const s = this.open;
      this.open = null;
      this.saved.fill(0);
      if (s.tiles.length === 0 && !s.thingsBefore) {
        const at = this.steps.indexOf(s);
        if (at >= 0) { this.steps.splice(at, 1); if (this.pos > at) this.pos--; }
      }
    }
    this.rec = 0;
  }

  private drop(): void {
    const s = this.open;
    this.open = null;
    this.saved.fill(0);
    this.rec = 0;
    if (!s) return;
    const at = this.steps.indexOf(s);
    if (at >= 0) { this.steps.splice(at, 1); if (this.pos > at) this.pos--; }
  }

  private trim(): void {
    while (this.steps.length > MAX_STEPS) { this.steps.shift(); this.pos--; }
    let bytes = 0;
    for (const s of this.steps) bytes += s.tiles.length * TILE_CELLS * 12 * 2;
    while (bytes > MAX_BYTES && this.steps.length > 1) {
      const s = this.steps.shift()!;
      bytes -= s.tiles.length * TILE_CELLS * 12 * 2;
      this.pos--;
    }
  }

  private saveTile(t: number): void {
    if (!this.open) return;
    this.saved[t] = 1;
    this.open.tiles.push(t);
    this.open.before.push(this.copyTile(t));
  }

  private copyTile(t: number): Float32Array {
    const out = new Float32Array(TILE_CELLS * 3);
    const ti = (t % TILES) * TILE, tj = ((t / TILES) | 0) * TILE;
    const { ground, moist, pack } = this.W;
    let o = 0;
    for (let j = tj; j < tj + TILE; j++) {
      const row = j * N;
      for (let i = ti; i < ti + TILE; i++) {
        const k = row + i;
        out[o] = ground[k]; out[o + TILE_CELLS] = moist[k]; out[o + 2 * TILE_CELLS] = pack[k];
        o++;
      }
    }
    return out;
  }

  private writeTile(t: number, data: Float32Array): void {
    const W = this.W;
    const ti = (t % TILES) * TILE, tj = ((t / TILES) | 0) * TILE;
    const { ground, moist, pack, water, undercut } = W;
    let o = 0;
    for (let j = tj; j < tj + TILE; j++) {
      const row = j * N;
      for (let i = ti; i < ti + TILE; i++) {
        const k = row + i;
        const ng = data[o];
        // Water standing where sand comes back would float on it: let it go.
        if (ng > ground[k] + 0.002 && water[k] > 0) W.addWater(k, -water[k]);
        ground[k] = ng; moist[k] = data[o + TILE_CELLS]; pack[k] = data[o + 2 * TILE_CELLS];
        undercut[k] = 0;
        W.reposeKey[k] = W.reposeIndex(k);
        o++;
      }
    }
    W.markDirty(ti, tj, ti + TILE - 1, tj + TILE - 1);
    W.wakeWater();
  }
}

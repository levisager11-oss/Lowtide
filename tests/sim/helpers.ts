// Shared helpers for the simulation tests.
import { createBus } from "../../src/core/bus";
import { CELL, CELLS, N } from "../../src/core/constants";
import type { BrushOp, Events, Sim } from "../../src/core/contracts";
import type { BeachId } from "../../src/core/catalog";
import { createSim } from "../../src/sim";
import type { World } from "../../src/sim/world";

export interface Rig {
  sim: Sim;
  W: World;
  bus: ReturnType<typeof createBus>;
  events: { [K in keyof Events]?: Events[K][] };
}

/** A fresh sim with every event it emits recorded. */
export function rig(beach: BeachId = "dunes"): Rig {
  const bus = createBus();
  const sim = createSim(bus);
  if (beach !== "dunes") sim.reset(beach);
  const events: Rig["events"] = {};
  for (const name of ["sim:wave", "sim:collapse", "sim:splash", "sim:thing"] as const) {
    const record = (e: unknown) => { ((events[name] ??= []) as unknown[]).push(e); };
    bus.on(name, record as never);
  }
  return { sim, W: (sim as unknown as { __world: World }).__world, bus, events };
}

/** Run the sim for this many seconds of 60 Hz frames. */
export function run(sim: Sim, seconds: number): void {
  const n = Math.round(seconds * 60);
  for (let s = 0; s < n; s++) sim.step(1 / 60);
}

/** All sand on the plot (m³): the ground above the bed plus sand the water is carrying. */
export function sandVolume(W: World): number {
  let v = 0;
  for (let k = 0; k < CELLS; k++) v += W.ground[k] - W.bed[k];
  // Carried sand is kept per water cell (four sand cells).
  for (let k = 0; k < W.sed.length; k++) v += 4 * W.sed[k];
  return v * CELL * CELL;
}

/** The first field holding a NaN or infinity, or null. */
export function badNumber(sim: Sim, W: World): string | null {
  for (const [name, arr] of Object.entries(sim.fields)) {
    const a = arr as Float32Array;
    for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return `${name}[${i}]`;
  }
  for (const name of ["u", "w", "sed", "hv", "eta", "undercut"] as const) {
    const a = W[name];
    for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return `${name}[${i}]`;
  }
  for (const t of sim.things) if (![t.x, t.y, t.z, t.tilt, t.rot].every(Number.isFinite)) return `thing ${t.id}`;
  return null;
}

/** A brush op with sensible defaults. */
export function op(kind: BrushOp["kind"], x: number, z: number, more: Partial<BrushOp> = {}): BrushOp {
  return { kind, x, z, radius: 0.12, strength: 1, dt: 1 / 30, dirX: 1, dirZ: 0, carried: Infinity, carriedMoist: 0.6, ...more };
}

/** Index of the cell under a world point. */
export function cellAt(x: number, z: number): number {
  const i = Math.floor(x / CELL + N / 2), j = Math.floor(z / CELL + N / 2);
  return j * N + i;
}

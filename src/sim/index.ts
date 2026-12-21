// Lowtide's simulation: sand, water, the sea, and the things on the beach (see docs/DESIGN.md
// sections 1-5). Pure TypeScript on typed arrays; no DOM, no three.js.
//
//   world.ts    the state: grids, sea, things, bookkeeping
//   sand.ts     sliding to the angle of repose, moisture and groundwater, faces giving way
//   water.ts    shallow-water flow, the open sea edge, erosion, silt and foam
//   sea.ts      tide, water table, waves rolling in, swell
//   brushes.ts  the twelve brushes
//   molds.ts    mold shapes and pressing them
//   things.ts   things by class
//   history.ts  undo and redo
//   save.ts     compact save bytes
//   queries.ts  heights, ray casts, measurements
//   params.ts   tunable constants; beaches.ts the five beaches' differences
import type { Bus } from "../core/bus";
import { BEACHES, type BeachId, type MoldId } from "../core/catalog";
import { N, NZ } from "../core/constants";
import type { BrushOp, DirtyRect, MoldShape, SeaState, Sim, StampOp, ThingSpec } from "../core/contracts";
import { applyBrush } from "./brushes";
import { History } from "./history";
import { getMoldShapeImpl, moldInfoImpl, stampImpl } from "./molds";
import { MAX_SUBSTEPS, SIM_DT, SPLASH_GAP, SPLASH_MIN } from "./params";
import { groundAtW, measureAroundW, measureW, raycastW, waterAtW } from "./queries";
import { flushCollapses, processCollapses, repairFields, slumpStep, soilPass } from "./sand";
import { decodeWorld, saveWorld } from "./save";
import { crossTime, seaStep, sendWave, setSea } from "./sea";
import { addThing, moveThing, rebuildSolid, removeThing, thingsStep } from "./things";
import { edgeStep, freezeWater, wantedEdge, waterStep } from "./water";
import { NN, World } from "./world";

/** Seconds the delta's water must hold steady before the river rests. */
const RIVER_REST = 3;
/** Seconds between looks at the water's total, and the change (of the total) that still counts as steady. */
const RIVER_LOOK = 0.5;
const RIVER_STEADY = 0.0015;

/** True while the water in the plot has not changed over the last look (a settled river, moat and sea). */
function riverSteady(W: World, dt: number): boolean {
  W.riverClock += dt;
  if (W.riverClock < RIVER_LOOK) return W.riverQuiet;
  W.riverClock = 0;
  let total = 0;
  const w = W.water;
  for (let k = 0; k < w.length; k++) total += w[k];
  W.riverQuiet = W.riverTotal >= 0 && Math.abs(total - W.riverTotal) <= RIVER_STEADY * Math.max(total, 0.05);
  W.riverTotal = total;
  return W.riverQuiet;
}

export function createSim(bus: Bus): Sim {
  const W = new World(bus);
  W.history = new History(W);
  W.resetBeach("dunes");
  let acc = 0;
  let sinceRepair = 0;

  const sea: SeaState = {
    get level() { return W.level; },
    get target() { return W.target; },
    get swell() { return W.swell; },
    get fronts() { return W.fronts; },
    get toBeach() { return crossTime(W); },
    get edge() { return W.edgeZ; },
  };

  /** One fixed internal step. */
  function substep(dt: number): void {
    W.time += dt;
    W.sinceEdit += dt;
    seaStep(W, dt);
    if (W.solidDirty) rebuildSolid(W);
    edgeStep(W, dt);
    if (W.waterAwake) {
      waterStep(W, dt);
      // Rest once everything is still: no waves coming, the tide not moving, nobody digging.
      // The delta's river never stops flowing, so it rests once the water in the plot stops changing instead.
      const still = W.river ? riverSteady(W, dt) : W.maxSpeed < 0.008;
      const calm = still && W.pulses.length === 0 && W.level === W.target && W.sinceEdit > 1 && W.collapseCount === 0;
      W.stillTime = calm ? W.stillTime + dt : 0;
      if (W.stillTime > (W.river ? RIVER_REST : 1.5)) {
        W.waterAwake = false;
        freezeWater(W);
      }
    } else if (W.waterDirty && W.sinceEdit < 1) {
      W.wakeWater();
    }
    processCollapses(W);
    slumpStep(W);
    soilPass(W);
    thingsStep(W, dt);
    W.history.tick();
    flushCollapses(W);
    if (W.splashPower >= SPLASH_MIN && W.time - W.lastSplash >= SPLASH_GAP) {
      W.emit("sim:splash", { x: W.splashX, z: W.splashZ, power: Math.min(1, W.splashPower) });
      W.lastSplash = W.time;
      W.splashPower = 0;
    } else if (W.time - W.lastSplash >= SPLASH_GAP) {
      W.splashPower *= 0.5;
    }
    // A safety net: every few seconds make sure nothing impossible crept into the fields.
    sinceRepair += dt;
    if (sinceRepair > 5) {
      sinceRepair = 0;
      if (repairFields(W) > 0) W.wakeWater();
    }
  }

  const sim: Sim = {
    get fields() { return W.fields; },
    get sea() { return sea; },
    get things() { return W.things; },
    get beach() { return W.beach; },
    get time() { return W.time; },
    get waterActive() { return W.waterAwake; },
    get canUndo() { return W.history.canUndo; },
    get canRedo() { return W.history.canRedo; },

    reset(beach: BeachId) {
      W.resetBeach(BEACHES.includes(beach) ? beach : "dunes");
      W.history.clear();
      acc = 0;
    },

    step(dt: number) {
      if (!(dt > 0) || !Number.isFinite(dt)) return;
      acc += Math.min(dt, 0.25);
      let n = 0;
      while (acc >= SIM_DT && n < MAX_SUBSTEPS) {
        substep(SIM_DT);
        acc -= SIM_DT;
        n++;
      }
      // Never fall behind: drop what can't be done this frame.
      if (acc > SIM_DT) acc = SIM_DT * 0.5;
    },

    settle(seconds: number) {
      if (!(seconds > 0)) return;
      const steps = Math.min(Math.ceil(Math.min(seconds, 60) / SIM_DT), 6000);
      W.mute++;
      try {
        for (let s = 0; s < steps; s++) substep(SIM_DT);
      } finally {
        W.mute--;
      }
    },

    setSea(drive) { if (drive) setSea(W, drive); },
    sendWave(power: number) { sendWave(W, power); },

    brush(op: BrushOp) { return applyBrush(W, op); },
    moldInfo(mold: MoldId, scale: number) { return moldInfoImpl(mold, scale); },
    stamp(op: StampOp) { return stampImpl(W, op); },

    beginStroke() { W.history.begin(); },
    endStroke() { W.history.end(); },
    undo() { return W.history.undo(); },
    redo() { return W.history.redo(); },
    clearHistory() { W.history.clear(); },

    addThing(spec: ThingSpec) { return addThing(W, spec); },
    removeThing(id: number) { removeThing(W, id); },
    unbury(id: number) {
      const t = W.things.find((o) => o.id === id);
      if (t && t.state === "buried") t.y = Math.max(t.y, groundAtW(W, t.x, t.z) - 0.005);
    },
    moveThing(id: number, x: number, z: number, rot?: number) { moveThing(W, id, x, z, rot); },
    thing(id: number) { return W.things.find((t) => t.id === id); },

    groundAt(x: number, z: number) { return groundAtW(W, x, z); },
    waterAt(x: number, z: number) { return waterAtW(W, x, z); },
    raycast(ox, oy, oz, dx, dy, dz) { return raycastW(W, ox, oy, oz, dx, dy, dz); },
    measure() { return measureW(W); },
    measureAround(x: number, z: number, radius: number) { return measureAroundW(W, x, z, radius); },

    takeDirty(): DirtyRect | null {
      if (W.dirtyI1 < W.dirtyI0 || W.dirtyJ1 < W.dirtyJ0) return null;
      const r: DirtyRect = {
        i0: Math.max(0, W.dirtyI0), j0: Math.max(0, W.dirtyJ0),
        i1: Math.min(N - 1, W.dirtyI1), j1: Math.min(NZ - 1, W.dirtyJ1),
      };
      W.dirtyI0 = N; W.dirtyJ0 = NZ; W.dirtyI1 = -1; W.dirtyJ1 = -1;
      return r;
    },

    save() { return saveWorld(W); },

    load(data: Uint8Array) {
      const got = decodeWorld(data); // throws before anything changes
      W.resetBeach(got.beach);
      W.ground.set(got.ground);
      // Rows the save didn't hold (an older, shorter plot) keep the fresh beach's moisture and packing.
      const cells = got.rows * N;
      W.moist.set(got.moist.subarray(0, cells));
      W.pack.set(got.pack.subarray(0, cells));
      for (let k = 0; k < NN; k++) {
        W.reposeKey[k] = W.reposeIndex(k);
        W.moistSeen[k] = (W.moist[k] * 31.99) | 0;
      }
      W.things = got.things;
      W.nextThingId = got.things.reduce((m, t) => Math.max(m, t.id), 0) + 1;
      W.solidDirty = true;
      W.history.clear();
      W.setEdgeRow(wantedEdge(W));
      W.fillSea();
      W.markDirty(0, 0, N - 1, NZ - 1);
      acc = 0;
    },
  };
  // For tests and the debug page only: the internal state (not part of the contract).
  Object.defineProperty(sim, "__world", { value: W, enumerable: false });
  return sim;
}

export function getMoldShape(mold: MoldId): MoldShape {
  return getMoldShapeImpl(mold);
}

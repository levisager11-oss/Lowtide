// Placeholder until the simulation is built. Keep these two exports and their signatures.
import type { Bus } from "../core/bus";
import type { MoldId } from "../core/catalog";
import type { MoldShape, Sim } from "../core/contracts";

export function createSim(_bus: Bus): Sim {
  throw new Error("sim: not built yet");
}

export function getMoldShape(_mold: MoldId): MoldShape {
  throw new Error("sim: not built yet");
}

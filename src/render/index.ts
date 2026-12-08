// Placeholder until the renderer is built. Keep this export and its signature.
import type { Bus } from "../core/bus";
import type { Renderer, Sim } from "../core/contracts";

export function createRenderer(_canvas: HTMLCanvasElement, _sim: Sim, _bus: Bus): Renderer {
  throw new Error("render: not built yet");
}

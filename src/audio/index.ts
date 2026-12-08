// Placeholder until the sound is built. Keep this export and its signature.
import type { Bus } from "../core/bus";
import type { AudioEngine, Sim } from "../core/contracts";

export function createAudio(_deps: { bus: Bus; sim: Sim }): AudioEngine {
  throw new Error("audio: not built yet");
}

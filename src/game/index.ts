// Placeholder until the game is built. Keep this export and its signature.
import type { Bus } from "../core/bus";
import type { Game, GameRenderer, Sim } from "../core/contracts";

export function createGame(_deps: { sim: Sim; bus: Bus; renderer: GameRenderer }): Game {
  throw new Error("game: not built yet");
}

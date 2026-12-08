// Placeholder until the interface is built. Keep this export and its signature.
import type { Bus } from "../core/bus";
import type { Game, Renderer, Ui } from "../core/contracts";

export function createUi(_root: HTMLElement, _deps: { game: Game; bus: Bus; renderer: Renderer }): Ui {
  throw new Error("ui: not built yet");
}

// What every piece of the interface gets: the game, the bus, the renderer, and the hut's own helpers.
import type { Bus } from "../core/bus";
import type { Events, Game, GameState, Renderer } from "../core/contracts";

export type SoundKind = Events["ui:sound"]["kind"];

export type PanelName =
  | "beaches" | "challenges" | "gallery" | "shop" | "lost" | "logbook"
  | "settings" | "pause" | "share" | "free" | "confirm";

/** A screen-covering panel (or a side board). */
export interface Panel {
  el: HTMLElement;
  /** Covers the beach: the canvas gets no input while it is open. */
  covers?: boolean;
  update?(s: GameState): void;
  destroy?(): void;
  /** Called when Esc / Back is pressed; return true when handled inside (e.g. a flipped tag turned back). */
  back?(): boolean;
}

export interface Ctx {
  game: Game;
  bus: Bus;
  renderer: Renderer;
  root: HTMLElement;
  sound(kind: SoundKind): void;
  haptic(ms?: number): void;
  open(name: PanelName, arg?: unknown): void;
  /** Close the top panel (force: skip its own back step, like a flipped tag turning back). */
  close(force?: boolean): void;
  closeAll(): void;
  isOpen(name: PanelName): boolean;
  /** Small swinging sign at the top. */
  toast(text: string, opts?: { icon?: string; tone?: "red" | "foam" | "sun" | "teal" | "white"; img?: Promise<string> }): void;
  /** Shells that float up from a screen point. */
  floatShells(delta: number, x: number, y: number): void;
  photo(on: boolean): void;
  /** Creations opened from the picks list (no report button there). */
  picks: Set<string>;
}

export const isTouch = (): boolean => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

/** Was the last thing the player did a key press? Then focus rings and moving focus make sense. */
let keyboard = false;
if (typeof window !== "undefined") {
  window.addEventListener("keydown", (e) => { if (e.key === "Tab" || e.key.startsWith("Arrow") || e.key === "Enter" || e.key === " ") keyboard = true; }, true);
  window.addEventListener("pointerdown", () => { keyboard = false; }, true);
}
export const usingKeyboard = (): boolean => keyboard;

/** Move focus into a newly shown piece: its first control for keyboard players, otherwise the piece itself (quietly). */
export function focusInside(el: HTMLElement): void {
  if (keyboard) {
    const first = el.querySelector<HTMLElement>("[autofocus], .wall__back, button:not([disabled]), input, [tabindex='0']");
    if (first) { first.focus({ preventScroll: true }); return; }
  }
  const target = el.querySelector<HTMLElement>("[role=dialog]") ?? el;
  if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  target.focus({ preventScroll: true });
}

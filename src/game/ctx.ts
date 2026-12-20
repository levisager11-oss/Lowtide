// What every part of the game shares: the simulation, the bus, the renderer, the state, and a
// few helpers. The parts are made in index.ts and find each other through this object.
import type { Bus } from "../core/bus";
import type { GameRenderer, GameState, Sim } from "../core/contracts";
import type { Saver } from "./save";
import type { Store } from "./state";
import type { TokiBridge } from "./toki";
import type { Progress } from "./progress";
import type { Book } from "./book";
import type { Tools } from "./tools";
import type { Round } from "./round";
import type { Treasures } from "./treasures";
import type { Crab } from "./crab";
import type { FreeBuild } from "./free";
import type { Gallery } from "./gallery";
import type { First } from "./first";

/** The parts of the game, so they can call each other. */
export interface Parts {
  progress: Progress;
  book: Book;
  tools: Tools;
  round: Round;
  treasures: Treasures;
  crab: Crab;
  free: FreeBuild;
  gallery: Gallery;
  first: First;
}

export interface Ctx {
  sim: Sim;
  bus: Bus;
  renderer: GameRenderer;
  state: GameState;
  store: Store;
  saver: Saver;
  toki: TokiBridge;
  parts: Parts;
  /** Something about the profile changed: save soon and tell the interface. */
  profileChanged(): void;
  /** A short buzz on phones (when the player wants it). */
  buzz(ms: number | number[]): void;
  /** Random numbers for this session (not for anything that must be the same for everyone). */
  random(): number;
}

export function vibrate(ctx: Pick<Ctx, "state">, ms: number | number[]): void {
  if (!ctx.state.profile.settings.haptics) return;
  try {
    const nav = (globalThis as { navigator?: { vibrate?: (p: number | number[]) => boolean } }).navigator;
    nav?.vibrate?.(ms);
  } catch { /* not allowed */ }
}

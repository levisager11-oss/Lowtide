import { h } from "./dom";
import type { Ctx } from "./ctx";
import type { GameState } from "../core/contracts";
export function createFeedback(_ctx: Ctx) { return { el: h("div"), update(_s: GameState) {}, frame(_dt: number) {}, toast(..._a: unknown[]) {}, floatShells(..._a: unknown[]) {}, photoHint() {} }; }

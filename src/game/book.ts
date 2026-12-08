// Who put each thing on the beach (the player, a challenge's setup, or the sea: a treasure to
// find), how many of each the player may still put down, and where the flag is.
import { THINGS, type ThingDef, type ThingKind } from "../core/catalog";
import type { Ctx } from "./ctx";

export type Owner = "player" | "setup" | "wild";

export interface Book {
  /** Start a new round: forget everything, with what the player may put down. */
  reset(allowance: Partial<Record<ThingKind, number>>): void;
  /** Change what may be put down (a new low tide: what was lost comes back). */
  setAllowance(allowance: Partial<Record<ThingKind, number>>, forgetLost: boolean): void;
  allowance(): Partial<Record<ThingKind, number>>;
  mark(id: number, owner: Owner): void;
  owner(id: number): Owner | undefined;
  forget(id: number): void;
  /** Things the player put down that the sea took or that crumbled. */
  lost(id: number, kind: ThingKind): void;
  /** Bring the book in line with the sim (after undo/redo, or things the sim removed). */
  sync(seaAtWork: boolean): void;
  /** Recompute state.stock. */
  recount(): void;
  /** The player's flag on the beach, or null. */
  flag(): number | null;
  /** Ids of things of one owner. */
  ids(owner: Owner): number[];
}

export function createBook(ctx: Ctx): Book {
  const owners = new Map<number, Owner>();
  /** The kind of each thing in the book (the sim may have removed it already). */
  const kinds = new Map<number, ThingKind>();
  const lostCount: Partial<Record<ThingKind, number>> = {};
  let allow: Partial<Record<ThingKind, number>> = {};

  const self: Book = {
    reset(allowance) {
      owners.clear();
      kinds.clear();
      for (const k in lostCount) delete lostCount[k as ThingKind];
      allow = { ...allowance };
      self.recount();
    },
    setAllowance(allowance, forgetLost) {
      allow = { ...allowance };
      if (forgetLost) for (const k in lostCount) delete lostCount[k as ThingKind];
      self.recount();
    },
    allowance: () => allow,
    mark(id, owner) {
      owners.set(id, owner);
      const k = ctx.sim.thing(id)?.kind;
      if (k) kinds.set(id, k);
    },
    owner: (id) => owners.get(id),
    forget(id) { owners.delete(id); kinds.delete(id); },
    lost(id, kind) {
      const o = owners.get(id);
      if (o === undefined) return;
      owners.delete(id);
      kinds.delete(id);
      if (o === "player") lostCount[kind] = (lostCount[kind] ?? 0) + 1;
    },
    sync(seaAtWork) {
      const sim = ctx.sim;
      for (const [id, o] of [...owners]) {
        const t = sim.thing(id);
        if (t && t.state !== "gone") continue;
        const kind = t?.kind ?? kinds.get(id);
        owners.delete(id);
        kinds.delete(id);
        if (o === "player" && seaAtWork && kind) lostCount[kind] = (lostCount[kind] ?? 0) + 1;
      }
      // Things back from a redo are the player's.
      for (const t of sim.things) if (!owners.has(t.id) && t.state !== "gone") { owners.set(t.id, "player"); kinds.set(t.id, t.kind); }
    },
    recount() {
      const stock: Partial<Record<ThingKind, number>> = {};
      const alive: Partial<Record<ThingKind, number>> = {};
      for (const [id, o] of owners) {
        if (o !== "player") continue;
        const t = ctx.sim.thing(id);
        if (t && t.state !== "gone") alive[t.kind] = (alive[t.kind] ?? 0) + 1;
      }
      for (const k in allow) {
        const kind = k as ThingKind;
        const n = (allow[kind] ?? 0) - (alive[kind] ?? 0) - (lostCount[kind] ?? 0);
        if (n > 0) stock[kind] = n;
        else if ((allow[kind] ?? 0) > 0) stock[kind] = 0;
      }
      ctx.state.stock = stock;
      const tide = ctx.state.tide;
      if (tide) tide.flagPlaced = self.flag() !== null;
      ctx.store.changed();
    },
    flag() {
      for (const [id, o] of owners) {
        if (o !== "player") continue;
        const t = ctx.sim.thing(id);
        if (t && t.kind === "flag" && t.state !== "gone") return id;
      }
      return null;
    },
    ids(owner) { return [...owners].filter(([, o]) => o === owner).map(([id]) => id); },
  };
  return self;
}

export const isTreasure = (kind: ThingKind): boolean => !!(THINGS[kind] as ThingDef).treasure;

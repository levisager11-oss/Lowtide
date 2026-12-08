// One small typed event bus. Modules never import each other: they talk through this and
// through the interfaces in contracts.ts.
import type { Events } from "./contracts";

type Handler<K extends keyof Events> = (data: Events[K]) => void;

export interface Bus {
  on<K extends keyof Events>(name: K, fn: Handler<K>): () => void;
  emit<K extends keyof Events>(name: K, data: Events[K]): void;
}

export function createBus(): Bus {
  const map = new Map<string, Set<(data: unknown) => void>>();
  return {
    on(name, fn) {
      let set = map.get(name);
      if (!set) map.set(name, (set = new Set()));
      set.add(fn as (data: unknown) => void);
      return () => { set!.delete(fn as (data: unknown) => void); };
    },
    emit(name, data) {
      const set = map.get(name);
      if (!set) return;
      for (const fn of [...set]) {
        try { fn(data); } catch (err) { console.error("[bus]", name, err); }
      }
    },
  };
}

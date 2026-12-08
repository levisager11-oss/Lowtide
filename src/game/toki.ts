// A typed, safe wrapper around window.toki (Toki's script). Every call works when Toki is
// missing or its script is older than the feature: scores and achievements then do nothing and
// the creations API reports "not_in_toki" (the gallery falls back to its local stand-in).

/** A castle as Toki lists it. */
export interface TokiCreation {
  id: string;
  name: string;
  by: string;
  picture: string;
  remixOf: string | null;
  at: string;
  mine: boolean;
}

export type TokiErrorCode = "not_in_toki" | "login" | "off" | "too_big" | "limit" | "name" | "gone" | "busy" | "error";
export type TokiShareState = "ready" | "login" | "off";

export class TokiError extends Error {
  constructor(public code: TokiErrorCode, message?: string) {
    super(message ?? "toki: " + code);
  }
}

interface RawToki {
  score?: (n: number, board?: string) => void;
  achievement?: (id: string) => void;
  event?: (name: string) => void;
  share?: (o: { name: string; data: string; picture: string; remixOf: string | null }) => Promise<{ id: string }>;
  creations?: (o: { list: string; after: string | null; limit: number }) => Promise<{ items: unknown[]; next: string | null }>;
  creation?: (id: string) => Promise<unknown>;
  unshare?: (id: string) => Promise<boolean>;
  report?: (id: string) => Promise<boolean>;
  onCreation?: (fn: (id: string) => void) => void;
  onShare?: (fn: (s: string) => void) => void;
  shareState?: string | null;
}

const CODES: TokiErrorCode[] = ["not_in_toki", "login", "off", "too_big", "limit", "name", "gone", "busy", "error"];
const BOARD_ID = /^[A-Za-z0-9_.-]{1,32}$/;

function raw(): RawToki | null {
  try {
    const w = globalThis as { toki?: RawToki; window?: { toki?: RawToki } };
    const t = w.toki ?? w.window?.toki;
    return t && typeof t === "object" ? t : null;
  } catch { return null; }
}

/** Any thrown thing as a TokiError with a known code. */
export function asTokiError(err: unknown): TokiError {
  if (err instanceof TokiError) return err;
  const code = (err as { code?: unknown } | null)?.code;
  return new TokiError(CODES.includes(code as TokiErrorCode) ? (code as TokiErrorCode) : "error", (err as Error)?.message);
}

function str(v: unknown, max = 200): string { return typeof v === "string" ? v.slice(0, max) : ""; }

/** A creation from Toki's answer, checked field by field. */
export function asCreation(v: unknown): TokiCreation | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const id = typeof o.id === "string" || typeof o.id === "number" ? String(o.id) : "";
  if (!id) return null;
  return {
    id,
    name: str(o.name, 40) || "?",
    by: str(o.by, 40),
    picture: str(o.picture, 2000),
    remixOf: typeof o.remixOf === "string" || typeof o.remixOf === "number" ? String(o.remixOf) : null,
    at: str(o.at, 40),
    mine: o.mine === true,
  };
}

export interface TokiBridge {
  /** True when Toki's creations API is there. */
  readonly hasCreations: boolean;
  score(points: number, board?: string): void;
  achievement(id: string): void;
  event(name: string): void;
  shareState(): TokiShareState | null;
  onShare(fn: (s: TokiShareState) => void): void;
  onCreation(fn: (id: string) => void): void;
  share(o: { name: string; data: string; picture: string; remixOf: string | null }): Promise<{ id: string }>;
  creations(list: "new" | "friends" | "mine", after: string | null, limit: number): Promise<{ items: TokiCreation[]; next: string | null }>;
  creation(id: string): Promise<TokiCreation & { data: string }>;
  unshare(id: string): Promise<void>;
  report(id: string): Promise<boolean>;
}

export function createTokiBridge(): TokiBridge {
  const call = <T>(fn: (t: RawToki) => Promise<T> | undefined): Promise<T> => {
    const t = raw();
    let p: Promise<T> | undefined;
    try { p = t ? fn(t) : undefined; } catch (err) { return Promise.reject(asTokiError(err)); }
    if (!p || typeof (p as Promise<T>).then !== "function") return Promise.reject(new TokiError("not_in_toki"));
    return p.then((v) => v, (err) => { throw asTokiError(err); });
  };
  return {
    get hasCreations() {
      const t = raw();
      return !!t && typeof t.share === "function" && typeof t.creations === "function";
    },
    score(points, board) {
      if (!Number.isFinite(points)) return;
      try {
        const t = raw();
        if (typeof t?.score !== "function") return;
        if (board && BOARD_ID.test(board)) t.score(Math.round(points), board);
        else t.score(Math.round(points));
      } catch { /* Toki's problem, not the player's */ }
    },
    achievement(id) {
      try { const t = raw(); if (typeof t?.achievement === "function") t.achievement(id); } catch { /* ignore */ }
    },
    event(name) {
      try { const t = raw(); if (typeof t?.event === "function") t.event(name); } catch { /* ignore */ }
    },
    shareState() {
      const s = raw()?.shareState;
      return s === "ready" || s === "login" || s === "off" ? s : null;
    },
    onShare(fn) {
      try {
        const t = raw();
        if (typeof t?.onShare === "function") t.onShare((s) => { if (s === "ready" || s === "login" || s === "off") fn(s); });
      } catch { /* ignore */ }
    },
    onCreation(fn) {
      try {
        const t = raw();
        if (typeof t?.onCreation === "function") t.onCreation((id) => { if (id != null && String(id)) fn(String(id)); });
      } catch { /* ignore */ }
    },
    share(o) {
      return call((t) => t.share?.(o)).then((r) => {
        const id = r && typeof r === "object" ? (r as { id?: unknown }).id : null;
        if (typeof id !== "string" && typeof id !== "number") throw new TokiError("error");
        return { id: String(id) };
      });
    },
    creations(list, after, limit) {
      return call((t) => t.creations?.({ list, after, limit })).then((r) => ({
        items: (Array.isArray(r?.items) ? r.items : []).map(asCreation).filter((c): c is TokiCreation => !!c),
        next: typeof r?.next === "string" ? r.next : null,
      }));
    },
    creation(id) {
      return call((t) => t.creation?.(id)).then((r) => {
        const c = asCreation(r);
        const data = (r as { data?: unknown } | null)?.data;
        if (!c || typeof data !== "string") throw new TokiError("gone");
        return { ...c, data };
      });
    },
    unshare(id) { return call((t) => t.unshare?.(id)).then(() => undefined); },
    report(id) { return call((t) => t.report?.(id)).then((r) => r === true); },
  };
}

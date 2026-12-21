// The gallery: castles shared through Toki's creations API (DESIGN section 11), the picks that
// come with the game, and a local stand-in for when Toki isn't there (dev and tests), so the
// whole flow works anywhere. Visiting loads a castle to look at; remixing makes it a free build.
import type { BeachId } from "../core/catalog";
import type { Creation, GalleryError, GalleryList, GalleryPage, GalleryState } from "../core/contracts";
import { t } from "../core/i18n";
import { createBuilder } from "./builder";
import { blobToDataUrl, CodedError, decodeCastle, encodeCastle, type Castle } from "./castle";
import type { Ctx } from "./ctx";
import { PICKS, pickById } from "./picks";
import { readKey, writeKey } from "./save";
import { SHARE_PICTURE } from "./tables";
import { asTokiError, type TokiCreation } from "./toki";

export interface Gallery {
  /** Hook up Toki's share state and "open this creation" (once, at the start). */
  init(): void;
  list(list: GalleryList, cursor?: string | null): Promise<GalleryPage>;
  visit(c: Creation): Promise<void>;
  remix(): Promise<void>;
  share(name: string): Promise<Creation>;
  unshare(id: string): Promise<void>;
  report(id: string): Promise<void>;
}

const PAGE = 12;
const PICK_PREFIX = "pick:";
const LOCAL_KEY = "lowtide.gallery.dev";
const LOCAL_MAX = 8;

/** An Error with a GalleryError code, as the actions promise. */
export function galleryError(code: string): CodedError {
  const map: Record<string, GalleryError> = {
    not_in_toki: "off", off: "off", login: "login", too_big: "too_big", limit: "limit", name: "name", busy: "busy", gone: "error", error: "error",
  };
  return new CodedError(map[code] ?? "error", "gallery: " + code);
}

interface LocalItem extends Creation { data: string; }

/** Whether the stand-in may share: in development and tests, not in a real build outside Toki. */
function standInReady(): boolean {
  try {
    const env = (import.meta as unknown as { env?: { DEV?: boolean; MODE?: string } }).env;
    return !!env && (env.DEV === true || env.MODE === "test");
  } catch { return false; }
}

/** The castles "shared" while Toki isn't there: in memory, and in localStorage when not inside a frame (Toki would copy it). */
function createLocal() {
  let items: LocalItem[] = [];
  const persist = (() => {
    try { const w = globalThis as { parent?: unknown; window?: unknown }; return !w.window || w.parent === w.window; } catch { return false; }
  })();
  if (persist) {
    try {
      const raw = JSON.parse(readKey(LOCAL_KEY) ?? "[]") as LocalItem[];
      if (Array.isArray(raw)) items = raw.filter((i) => i && typeof i.id === "string" && typeof i.data === "string").slice(0, LOCAL_MAX);
    } catch { items = []; }
  }
  const save = () => { if (persist) writeKey(LOCAL_KEY, JSON.stringify(items)); };
  return {
    list: () => items.map(({ data: _d, ...c }) => c as Creation),
    get: (id: string) => items.find((i) => i.id === id) ?? null,
    add(item: LocalItem) {
      if (items.length >= LOCAL_MAX) throw galleryError("limit");
      items.unshift(item);
      save();
    },
    remove(id: string) { items = items.filter((i) => i.id !== id); save(); },
  };
}

export function createGallery(ctx: Ctx): Gallery {
  const { sim, bus, state, renderer, toki } = ctx;
  const P = () => ctx.parts;
  const local = createLocal();
  /** The castle being visited, for remixing. */
  let visiting: Castle | null = null;
  let localNext = 1;

  const useToki = () => toki.hasCreations;

  const pickCreation = (id: string, beach: BeachId): Creation => ({
    id: PICK_PREFIX + id, name: t("pick." + id + ".name"), by: t("pick.by"), picture: `picks/${id}.jpg`,
    remixOf: null, at: "2026-12-01T00:00:00Z", mine: false, beach,
  });

  const fromToki = (c: TokiCreation): Creation => ({ ...c });

  function enterVisit(c: Creation, beach: BeachId, timeOfDay: number | null): void {
    P().round.leave();
    state.screen = "play";
    state.mode = "visit";
    state.phase = "idle";
    state.paused = false;
    state.summary = null;
    state.challenge = null;
    state.tide = null;
    state.free = null;
    P().round.freshBeach(beach);
    renderer.setTimeOfDay(timeOfDay);
    state.visit = c;
    renderer.setCameraMode("visit");
    renderer.focus(0, -1.4);
  }

  function afterVisit(): void {
    sim.clearHistory();
    P().book.reset({});
    P().round.refreshTools();
    bus.emit("game:phase", { phase: "idle", tide: 0 });
    bus.emit("game:screen", { screen: "play", mode: "visit", beach: state.beach });
    P().progress.event("visited");
    ctx.store.changed();
  }

  async function picture(): Promise<string> {
    for (const q of [0.82, 0.68, 0.52, 0.38]) {
      try {
        const blob = await renderer.capture(SHARE_PICTURE.w, SHARE_PICTURE.h, "image/jpeg", q, true);
        if (blob.size > 0 && blob.size * 1.37 + 40 < SHARE_PICTURE.max) return await blobToDataUrl(blob);
      } catch { return ""; }
    }
    return "";
  }

  const self: Gallery = {
    init() {
      if (useToki()) {
        state.gallery = toki.shareState() ?? "off";
        toki.onShare((s) => { state.gallery = s as GalleryState; ctx.store.changed(); });
      } else {
        state.gallery = standInReady() ? "ready" : "off";
      }
      toki.onCreation((id) => {
        toki.creation(id).then(
          (c) => self.visit(fromToki(c)),
          (err) => console.warn("[game] could not open the creation", err),
        );
      });
      ctx.store.changed();
    },

    async list(list, cursor = null) {
      if (list === "picks") {
        const start = Math.max(0, Number(cursor) || 0);
        const items = PICKS.slice(start, start + PAGE).map((p) => pickCreation(p.id, p.beach));
        return { items, next: start + PAGE < PICKS.length ? String(start + PAGE) : null };
      }
      if (useToki()) {
        try {
          const r = await toki.creations(list, cursor ?? null, PAGE);
          return { items: r.items.map(fromToki), next: r.next };
        } catch (err) { throw galleryError(asTokiError(err).code); }
      }
      // The stand-in: only your own castles exist here.
      return { items: list === "friends" ? [] : local.list(), next: null };
    },

    async visit(c) {
      if (c.id.startsWith(PICK_PREFIX)) {
        const pick = pickById(c.id.slice(PICK_PREFIX.length));
        if (!pick) throw galleryError("gone");
        enterVisit(c, pick.beach, pick.timeOfDay);
        pick.build(createBuilder(sim));
        sim.settle(2);
        visiting = { beach: pick.beach, timeOfDay: pick.timeOfDay, name: c.name, data: new Uint8Array(0) };
        afterVisit();
        return;
      }
      let text: string;
      if (useToki()) {
        try { text = (await toki.creation(c.id)).data; } catch (err) { throw galleryError(asTokiError(err).code); }
      } else {
        const item = local.get(c.id);
        if (!item) throw galleryError("gone");
        text = item.data;
      }
      let castle: Castle;
      try { castle = decodeCastle(text); } catch { throw galleryError("error"); }
      enterVisit({ ...c, beach: castle.beach }, castle.beach, castle.timeOfDay);
      try { sim.load(castle.data); } catch { sim.reset(castle.beach); afterVisit(); throw galleryError("error"); }
      visiting = castle;
      afterVisit();
    },

    async remix() {
      if (state.mode !== "visit" || !state.visit || !visiting) throw galleryError("error");
      const from = state.visit;
      const castle: Castle = { ...visiting, data: sim.save() };
      const remixOf = from.id.startsWith(PICK_PREFIX) ? null : from.id;
      P().free.startFrom(castle, { remixOf, slot: null });
      P().progress.event("remixed");
      // Say what just happened: this is a copy, theirs to change and share.
      P().crab.say("crab.note.remix", 12, { name: from.name });
    },

    async share(name) {
      const clean = name.replace(/\s+/g, " ").trim();
      if (clean.length < 1 || clean.length > 40) throw galleryError("name");
      const canShare = state.mode === "free" || (state.mode !== "visit" && (state.phase === "over" || state.phase === "result"));
      if (!canShare || state.screen !== "play") throw galleryError("error");
      if (state.gallery !== "ready") throw galleryError(state.gallery);
      let data: string;
      try { data = encodeCastle({ beach: state.beach, timeOfDay: state.free?.timeOfDay ?? null, name: clean, data: sim.save() }); }
      catch (err) { throw galleryError((err as CodedError).code ?? "error"); }
      const pic = await picture();
      const remixOf = state.free?.remixOf ?? null;
      let id: string;
      if (useToki()) {
        try { id = (await toki.share({ name: clean, data, picture: pic, remixOf })).id; }
        catch (err) { throw galleryError(asTokiError(err).code); }
      } else {
        id = "local-" + Date.now().toString(36) + "-" + localNext++;
        local.add({ id, name: clean, by: "", picture: pic, remixOf, at: new Date().toISOString(), mine: true, beach: state.beach, data });
      }
      P().progress.add("shared");
      P().progress.event("shared");
      P().progress.check();
      return { id, name: clean, by: "", picture: pic, remixOf, at: new Date().toISOString(), mine: true, beach: state.beach };
    },

    async unshare(id) {
      if (useToki()) {
        try { await toki.unshare(id); } catch (err) { throw galleryError(asTokiError(err).code); }
        return;
      }
      local.remove(id);
    },

    async report(id) {
      if (id.startsWith(PICK_PREFIX)) return;
      if (useToki()) {
        try { await toki.report(id); } catch (err) { throw galleryError(asTokiError(err).code); }
      }
    },
  };
  return self;
}

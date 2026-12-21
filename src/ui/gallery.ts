// The gallery: a cork board of pinned photos with index-card tabs. Endless scrolling, honest
// states for loading, empty, login and errors. Tapping a photo visits the castle.
import type { Creation, GalleryList } from "../core/contracts";
import { t } from "../core/i18n";
import { clear, h, seeded } from "./dom";
import { icon } from "./icons";
import { paddle } from "./kit";
import { crabDoodle } from "./art";
import { wall } from "./wall";
import type { Ctx, Panel } from "./ctx";

const LISTS: GalleryList[] = ["picks", "new", "friends", "mine"];
const PINS = ["var(--red)", "var(--teal)", "var(--sun)", "var(--buoy)", "var(--foam)"];

interface TabState { items: Creation[]; next: string | null; done: boolean; loading: boolean; error: string | null; started: boolean }

export function createGallery(ctx: Ctx, arg: unknown): Panel {
  const { game } = ctx;
  // Inside Toki the newest castles by players come first; elsewhere the hut's own picks.
  let list: GalleryList = LISTS.includes(arg as GalleryList) ? (arg as GalleryList) : game.state.gallery === "off" ? "picks" : "new";
  const states = new Map<GalleryList, TabState>();
  const st = (l: GalleryList) => {
    let s = states.get(l);
    if (!s) states.set(l, (s = { items: [], next: null, done: false, loading: false, error: null, started: false }));
    return s;
  };

  const tabs = h("div.gtabs", { role: "tablist", "aria-label": t("ui.gallery.title") });
  const board = h("div.cork.gboard", { role: "tabpanel" });
  const grid = h("div.gboard__grid");
  const status = h("div.gboard__status", { "aria-live": "polite" });
  const sentinel = h("div.gboard__sentinel");
  board.append(grid, status, sentinel);
  const tabBtns = new Map<GalleryList, HTMLButtonElement>();

  for (const l of LISTS) {
    const b = h<HTMLButtonElement>("button.gtab", {
      type: "button", role: "tab", id: `gtab-${l}`, "aria-selected": "false",
      onclick: () => { if (list !== l) { ctx.sound("tab"); select(l); } },
      onkeydown: (e: KeyboardEvent) => {
        const i = LISTS.indexOf(l);
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          const n = LISTS[(i + (e.key === "ArrowRight" ? 1 : LISTS.length - 1)) % LISTS.length];
          select(n); tabBtns.get(n)!.focus(); e.preventDefault();
        }
      },
    }, t(`ui.gallery.tab.${l}`));
    tabBtns.set(l, b);
    tabs.appendChild(b);
  }

  const photo = (c: Creation, i: number) => {
    const pin = PINS[Math.floor(seeded(c.id + "p") * PINS.length)];
    const img = h<HTMLImageElement>("img.polaroid__img", { alt: "", loading: "lazy", decoding: "async", draggable: "false" });
    img.src = c.picture;
    img.addEventListener("error", () => img.classList.add("is-broken"), { once: true });
    const by = list === "picks" ? t("ui.gallery.picks.by") : c.by;
    const btn = h<HTMLButtonElement>("button.polaroid", {
      type: "button",
      style: { "--tilt": `${(seeded(c.id) - 0.5) * 8}deg`, "--pin": pin, "--i": String(i % 8) },
      "aria-label": t("ui.gallery.visit", { name: c.name, by }),
      onclick: async () => {
        if (btn.classList.contains("is-opening")) return;
        ctx.sound("tap");
        if (list === "picks") ctx.picks.add(c.id);
        btn.classList.add("is-opening");
        try { await game.act.visit(c); ctx.closeAll(); }
        catch (e) { btn.classList.remove("is-opening"); ctx.toast(t(`gallery.error.${(e as { code?: string }).code ?? "error"}`), { tone: "red" }); }
      },
    },
    h("span.pin"),
    h("span.polaroid__pic", img),
    h("span.polaroid__name", c.name),
    h("span.polaroid__by", by ? t("ui.gallery.by", { name: by }) : ""),
    c.remixOf ? h("span.polaroid__remix", icon("remix"), t("ui.gallery.remixed")) : null);
    return btn;
  };

  const message = (text: string, opts: { retry?: boolean; doodle?: boolean } = {}) =>
    h("div.gnote.paper", opts.doodle ? crabDoodle("gnote__crab") : null, h("p", text),
      opts.retry ? paddle(t("ui.gallery.retry"), { paint: "white", size: "small", icon: "rotate", onClick: () => { const s = st(list); s.error = null; s.done = false; load(); } }) : null);

  const renderStatus = () => {
    const s = st(list);
    clear(status);
    const g = game.state.gallery;
    if ((list === "friends" || list === "mine") && g !== "ready") {
      status.appendChild(message(g === "off" ? t("ui.gallery.off") : list === "friends" ? t("ui.gallery.login") : t("ui.gallery.login.mine"), { doodle: true }));
      return;
    }
    if (s.error) {
      const code = s.error;
      const text = code === "login" ? (list === "mine" ? t("ui.gallery.login.mine") : t("ui.gallery.login")) : code === "off" ? t("ui.gallery.off") : t(`gallery.error.${code}`);
      status.appendChild(message(text, { retry: code !== "login" && code !== "off", doodle: true }));
      return;
    }
    if (s.loading) { status.appendChild(h("div.gloading", h("span.gloading__shell", icon("shell")), h("span.chalk-free", t(s.items.length ? "ui.gallery.more" : "ui.gallery.loading")))); return; }
    if (s.done && !s.items.length) { status.appendChild(message(t(`ui.gallery.empty.${list}`), { doodle: true })); return; }
    if (s.done && s.items.length > 6) status.appendChild(h("p.gboard__end", t("ui.gallery.end")));
  };

  const load = async () => {
    const l = list;
    const s = st(l);
    if (s.loading || s.done || s.error) return;
    const g = game.state.gallery;
    if ((l === "friends" || l === "mine") && g !== "ready") { renderStatus(); return; }
    s.loading = true; s.started = true;
    renderStatus();
    try {
      const page = await game.act.listCreations(l, s.next);
      s.items.push(...page.items);
      s.next = page.next;
      s.done = !page.next;
      if (list === l) page.items.forEach((c, i) => grid.appendChild(photo(c, s.items.length - page.items.length + i)));
    } catch (e) {
      s.error = (e as { code?: string }).code ?? "error";
    } finally {
      s.loading = false;
      if (list === l) { renderStatus(); queueMicrotask(checkMore); }
    }
  };

  const select = (l: GalleryList) => {
    list = l;
    for (const [k, b] of tabBtns) { const on = k === l; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; }
    board.setAttribute("aria-labelledby", `gtab-${l}`);
    board.dataset.list = l;
    clear(grid);
    st(l).items.forEach((c, i) => grid.appendChild(photo(c, i)));
    renderStatus();
    if (!st(l).started) load();
  };

  const w = wall({ title: t("ui.gallery.title"), paint: "white", wall: "teal", onBack: () => ctx.close(), body: [tabs, board], cls: "gallery" });

  // Endless: load the next page when the bottom of the board comes near.
  let io: IntersectionObserver | null = null;
  const checkMore = () => {
    const r = sentinel.getBoundingClientRect(), b = w.body.getBoundingClientRect();
    if (r.top < b.bottom + 300) load();
  };
  if ("IntersectionObserver" in window) {
    io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) load(); }, { root: w.body, rootMargin: "0px 0px 300px 0px" });
    io.observe(sentinel);
  }
  select(list);

  let lastGallery = game.state.gallery;
  return {
    el: w.el, covers: true,
    update(s) {
      if (s.gallery !== lastGallery) {
        lastGallery = s.gallery;
        states.delete("friends"); states.delete("mine");
        if (list === "friends" || list === "mine") select(list);
      }
    },
    destroy() { io?.disconnect(); },
  };
}

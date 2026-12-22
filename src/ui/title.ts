// The title: the LOWTIDE sign swinging on its ropes over the live beach, palm leaves and hibiscus
// tucked behind it; the modes as surfboards on a bamboo rack; and a row of enamel plates for the rest
// of the hut.
import { t } from "../core/i18n";
import type { Creation, GameState } from "../core/contracts";
import { h, num, seeded, setText, type Child } from "./dom";
import { hang, peel, shells } from "./kit";
import { flora } from "./flora";
import { surfboard, type Board } from "./surfboard";
import { icon, type IconName } from "./icons";
import type { Ctx, PanelName } from "./ctx";
import { FIRST_DONE } from "../game/first";


function letters(word: string): HTMLElement[] {
  // Each letter painted by hand: a touch off the line, a touch rotated.
  const tilt = [-2.5, 1.5, -1, 2, -1.5, 1, -2, 2.5];
  const lift = [0, -2, 1, -1, 2, 0, -2, 1];
  return [...word].map((ch, i) => h("span.logo__l", { style: { "--r": `${tilt[i % 8]}deg`, "--y": `${lift[i % 8]}px` } }, ch));
}

export function createTitle(ctx: Ctx): { el: HTMLElement; update(s: GameState): void } {
  const { game } = ctx;
  const go = (name: PanelName, arg?: unknown) => () => { ctx.sound("open"); ctx.open(name, arg); };

  // ---- The big sign ----
  // ---- Shells on a tag, hanging in the top right corner on its own ----
  const shellN = shells(num(game.state.profile.shells), "title__shellcount");
  const shellTag = h("div.title__shells", hang(h("div.price-tag", { role: "status", "aria-label": t("ui.shells.aria", { n: game.state.profile.shells }) }, shellN), { ropes: "one", length: 40, cls: "sway" }));

  const logo = peel(h("h1.logo.painted.board.p-red.heavy", { "aria-label": "Lowtide" },
    h("span.logo__sun"),
    h("span.logo__word.paint-ink", letters("LOWTIDE")),
    h("span.logo__wave"),
    h("span.nail.nail--brass", { style: { left: "12px", top: "12px" } }),
    h("span.nail.nail--brass", { style: { right: "12px", top: "12px" } }),
    h("span.nail.nail--brass", { style: { left: "12px", bottom: "14px" } }),
    h("span.nail.nail--brass", { style: { right: "12px", bottom: "14px" } }),
  ), "logo");
  const sub = peel(h("p.logo-sub.painted.board.p-white", h("span.paint-ink", t("ui.title.sub"))), "sub");
  const subHang = hang(sub, { ropes: "up", length: 16, eyes: [22, 78], cls: "logo-sub-hang" });
  const signWrap = h("div.title__sign", hang(h("div.logo-swing",
    flora("frond", "fl fl--a"), flora("frond2", "fl fl--b"), flora("monstera", "fl fl--c"), flora("frond3", "fl fl--d"), flora("frond", "fl fl--e"), flora("monstera", "fl fl--f"),
    logo, flora("pink", "fl fl--h1"), flora("sun", "fl fl--h2"), flora("coral", "fl fl--h3"), subHang), { ropes: "up", length: 400, eyes: [16, 84], cls: "title__logo-hang swing-in" }));

  // ---- The board rack ----
  const daily = game.daily();
  const dailyLine = h("span.arrow__line");
  const arrow = (label: string, line: Child, art: Board, dir: "l" | "r", onClick: () => void) => {
    return h(`button.arrow.arrow--${dir}.arrow--${art}`, { type: "button", onclick: onClick },
      h("span.arrow__board", surfboard(art, dir), h("span.arrow__text", h("span.arrow__label", label), line ? h("span.arrow__sub", line) : null)));
  };
  const post = h("nav.signpost", { "aria-label": t("ui.title.menu") },
    h("span.signpost__post.signpost__post--l"), h("span.signpost__post.signpost__post--r"),
    // A new keeper goes straight into the guided first castle; everyone else picks a beach.
    firstWanted(game.state)
      ? arrow(t("ui.menu.first"), t("ui.menu.first.sub"), "sunset", "r", () => { ctx.sound("tap"); game.act.startFirst(); })
      : arrow(t("ui.menu.tides"), t("ui.menu.tides.sub"), "sunset", "r", go("beaches", "tide")),
    arrow(t("ui.menu.daily"), dailyLine, "reef", "l", () => { ctx.sound("tap"); game.act.startDaily(); }),
    arrow(t("ui.menu.challenges"), t("ui.menu.challenges.sub", { n: starsTotal(game) }), "palm", "r", go("challenges")),
    arrow(t("ui.menu.free"), t("ui.menu.free.sub"), "stripe", "l", go("beaches", "free")),
  );
  const setDaily = () => {
    const d = game.daily();
    setText(dailyLine, d.best === null ? t("ui.menu.daily.new", { beach: t(`beach.${d.beach}.name`) }) : t("ui.menu.daily.best", { beach: t(`beach.${d.beach}.name`), n: num(d.best) }));
  };
  setDaily();
  void daily;

  // ---- The hut's plates ----
  const plate = (name: IconName, label: string, target: PanelName, plateColour: string, ink: string, i: number) =>
    h("div.plate-hang", { style: { "--i": String(i) } },
      hang(h("button.enamel.plate.pe", { type: "button", onclick: go(target), style: { "--plate": plateColour, "--plate-ink": ink } },
        icon(name, "plate__icon"), h("span.plate__label", label)), { ropes: "v", length: 22 }));
  const row = h("nav.hutrow", { "aria-label": t("ui.title.hut") },
    h("span.hutrow__rope.rope.rope--h"),
    plate("frame", t("ui.menu.gallery"), "gallery", "var(--bone)", "var(--teal)", 0),
    plate("hut", t("ui.menu.shop"), "shop", "var(--red)", "var(--bone)", 1),
    plate("box", t("ui.menu.lost"), "lost", "var(--foam)", "var(--teal-dark)", 2),
    plate("book", t("ui.menu.logbook"), "logbook", "var(--sun)", "var(--ink)", 3),
    plate("gear", t("ui.menu.settings"), "settings", "var(--teal)", "var(--bone)", 4),
  );

  const el = h("div.title", signWrap, post, row, shellTag, newestStrip(ctx));

  let lastShells = game.state.profile.shells;
  return {
    el,
    update(s) {
      if (s.profile.shells !== lastShells) {
        lastShells = s.profile.shells;
        setText(shellN.querySelector(".shells__n")!, num(s.profile.shells));
        setDaily();
      }
    },
  };
}

/** A keeper who has not built the first castle yet (nor survived any tide before it existed). */
function firstWanted(s: GameState): boolean {
  return !s.profile.seen.includes(FIRST_DONE) && (s.profile.stats.tidesTotal ?? 0) === 0;
}

function starsTotal(game: Ctx["game"]): string {
  const list = game.challenges();
  const got = list.reduce((a, c) => a + c.stars, 0);
  return `${got}/${list.length * 3}`;
}

/**
 * The newest castles players shared, three polaroids on a line in the top-left corner (wide
 * screens only: elsewhere the sign and the signpost need the room). Outside Toki, or before
 * anyone has shared, the hut's own picks hang there. A tap visits; "See all" opens the gallery.
 */
function newestStrip(ctx: Ctx): HTMLElement {
  const { game } = ctx;
  const label = h("span.tstrip__label.painted.board.p-white", h("span.paint-ink", t("ui.title.newest")));
  const row = h("div.tstrip__row");
  const all = h("button.tstrip__all", { type: "button", onclick: () => { ctx.sound("open"); ctx.open("gallery"); } }, t("ui.title.all"));
  const el = h("nav.tstrip", { "aria-label": t("ui.title.newest"), hidden: true }, h("span.tstrip__rope.rope.rope--h"), label, row, all);
  if (typeof matchMedia === "function" && !matchMedia("(min-width: 1200px) and (min-height: 700px)").matches) return el;
  void (async () => {
    let items: Creation[] = [];
    let picks = false;
    if (game.state.gallery !== "off") {
      try { items = (await game.act.listCreations("new")).items.slice(0, 3); } catch { items = []; }
    }
    if (items.length < 3) {
      try {
        const more = (await game.act.listCreations("picks")).items;
        if (!items.length) picks = true;
        items = [...items, ...more].slice(0, 3);
      } catch { /* nothing to hang */ }
    }
    if (!items.length) return;
    if (picks) setText(label.firstElementChild!, t("ui.title.picks"));
    items.forEach((c, i) => {
      const img = h<HTMLImageElement>("img", { alt: "", loading: "lazy", decoding: "async", draggable: "false" });
      img.src = c.picture;
      const fromHut = c.id.startsWith("pick:");
      const by = fromHut ? t("ui.gallery.picks.by") : c.by;
      const b = h<HTMLButtonElement>("button.tstrip__item", {
        type: "button", style: { "--tilt": `${(seeded(c.id) - 0.5) * 7}deg`, "--i": String(i) },
        "aria-label": t("ui.gallery.visit", { name: c.name, by }),
        onclick: async () => {
          if (b.classList.contains("is-opening")) return;
          ctx.sound("tap");
          if (fromHut) ctx.picks.add(c.id);
          b.classList.add("is-opening");
          try { await game.act.visit(c); }
          catch (e) { b.classList.remove("is-opening"); ctx.toast(t(`gallery.error.${(e as { code?: string }).code ?? "error"}`), { tone: "red" }); }
        },
      }, h("span.tstrip__pic", img), h("span.tstrip__name", c.name), by ? h("span.tstrip__by", t("ui.gallery.by", { name: by })) : null);
      row.appendChild(b);
    });
    el.hidden = false;
  })();
  return el;
}

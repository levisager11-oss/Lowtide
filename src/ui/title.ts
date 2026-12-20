// The title: the LOWTIDE sign swinging on its ropes over the live beach, a signpost to the modes,
// and a row of enamel plates for the rest of the hut.
import { t } from "../core/i18n";
import type { GameState } from "../core/contracts";
import { h, num, setText, type Child } from "./dom";
import { hang, peel, shells, type Paint } from "./kit";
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
  const signWrap = h("div.title__sign", hang(h("div.logo-swing", logo, subHang), { ropes: "up", length: 400, eyes: [16, 84], cls: "title__logo-hang swing-in" }));

  // ---- Signpost ----
  const daily = game.daily();
  const dailyLine = h("span.arrow__line");
  const arrow = (label: string, line: Child, paint: Paint, dir: "l" | "r", onClick: () => void, key: string) => {
    const board = peel(h(`span.arrow__board.painted.p-${paint}`,
      h("span.arrow__label.paint-ink", label),
      line ? h("span.arrow__sub", line) : null,
      h("span.nail", { style: { [dir === "r" ? "left" : "right"]: "14px", top: "calc(50% - 4px)" } })), key);
    return h("button.arrow.arrow--" + dir, { type: "button", onclick: onClick }, board);
  };
  const post = h("nav.signpost", { "aria-label": t("ui.title.menu") },
    h("span.signpost__post.wood", h("span.signpost__cap.wood.wood--dark"), h("span.signpost__wrap.rope")),
    // A new keeper goes straight into the guided first castle; everyone else picks a beach.
    firstWanted(game.state)
      ? arrow(t("ui.menu.first"), t("ui.menu.first.sub"), "red", "r", () => { ctx.sound("tap"); game.act.startFirst(); }, "a1")
      : arrow(t("ui.menu.tides"), t("ui.menu.tides.sub"), "red", "r", go("beaches", "tide"), "a1"),
    arrow(t("ui.menu.daily"), dailyLine, "sun", "l", () => { ctx.sound("tap"); game.act.startDaily(); }, "a2"),
    arrow(t("ui.menu.challenges"), t("ui.menu.challenges.sub", { n: starsTotal(game) }), "foam", "r", go("challenges"), "a3"),
    arrow(t("ui.menu.free"), t("ui.menu.free.sub"), "white", "l", go("beaches", "free"), "a4"),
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

  const el = h("div.title", signWrap, post, row, shellTag);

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

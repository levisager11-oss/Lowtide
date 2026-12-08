// The pause board (a "BACK IN 5 MINUTES" sign on a hook) and the small sign that asks before
// anything that can't be undone.
import { t } from "../core/i18n";
import { h } from "./dom";
import { hang, paddle } from "./kit";
import { crabDoodle } from "./art";
import type { Ctx, Panel } from "./ctx";

export function createPause(ctx: Ctx): Panel {
  const { game } = ctx;
  const mode = game.state.mode;
  const free = mode === "free" || mode === "visit";
  const leave = paddle(free ? t("ui.pause.leave") : t("ui.pause.giveup"), {
    paint: "bone-teal", icon: free ? "hut" : "flag", cls: "pause__leave",
    onClick: () => ctx.open("confirm", free
      ? { title: t("ui.pause.leave"), text: mode === "visit" ? "" : t("ui.pause.leave.t"), yes: t("ui.pause.leave"), onYes: () => { ctx.closeAll(); game.act.toTitle(); } }
      : { title: t("ui.pause.giveup.q"), text: t("ui.pause.giveup.t"), yes: t("ui.pause.giveup"), danger: true, onYes: () => { ctx.closeAll(); game.act.endRun(); } }),
  });
  const board = h("div.pauseboard.planks.board.pe", { role: "dialog", "aria-labelledby": "lt-pause-t" },
    h("h2.pauseboard__title.painted.heavy.board.p-red", { id: "lt-pause-t" }, h("span.paint-ink", t("ui.pause.title"))),
    h("p.pauseboard__lead.paper", t("ui.pause.lead")),
    h("div.pauseboard__actions",
      paddle(t("ui.pause.resume"), { paint: "sun", size: "big", icon: "play", onClick: () => ctx.close(), hint: "Esc" }),
      paddle(t("ui.pause.settings"), { paint: "white", icon: "gear", onClick: () => ctx.open("settings") }),
      leave),
    crabDoodle("pauseboard__crab"));
  const el = h("div.tboard-wrap.pause-wrap", hang(board, { ropes: "up", length: 400, eyes: [20, 80], cls: "swing-in tboard-hang" }));
  return { el, covers: true };
}

export interface ConfirmArg { title: string; text?: string; yes: string; no?: string; danger?: boolean; onYes: () => void }

export function createConfirm(ctx: Ctx, arg: unknown): Panel {
  const a = arg as ConfirmArg;
  const board = h("div.askboard.painted.board.p-white.pe", { role: "alertdialog", "aria-labelledby": "lt-ask-t", "aria-describedby": "lt-ask-d" },
    h("h2.askboard__title", { id: "lt-ask-t" }, h("span.paint-ink", a.title)),
    a.text ? h("p.askboard__text.paper", { id: "lt-ask-d" }, a.text) : null,
    h("div.askboard__actions",
      paddle(a.no ?? t("ui.cancel"), { paint: "bone-teal", size: "small", onClick: () => ctx.close() }),
      paddle(a.yes, { paint: a.danger ? "red" : "teal", onClick: () => { ctx.close(true); a.onYes(); } })));
  const el = h("div.tboard-wrap.ask-wrap", hang(board, { ropes: "up", length: 400, eyes: [22, 78], cls: "swing-in tboard-hang" }));
  return { el, covers: true };
}

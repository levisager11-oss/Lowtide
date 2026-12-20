// The boards of a tide: the forecast chalkboard at each low tide, the result chalkboard after the
// sea went out (score lines chalked one after another), and the end card of a run.
import type { Forecast, GameState, RunSummary, TideResult } from "../core/contracts";
import { t } from "../core/i18n";
import { clear, h, num, reducedMotion, type Child } from "./dom";
import { burntStar, icon } from "./icons";
import { chalkboard, chalkLine, hang, paddle, peel, shells, stamp } from "./kit";
import { danger, warnFlag } from "./pieces";
import { focusInside, type Ctx } from "./ctx";

type Shown = "none" | "forecast" | "result" | "over";

export function createTideBoards(ctx: Ctx) {
  const { game } = ctx;
  const el = h("div.boards-layer");
  let shown: Shown = "none";
  let current: HTMLElement | null = null;
  let timers: number[] = [];
  let lastPhase: GameState["phase"] | null = null;
  let lastTideNo = -1;
  let resultShownFor = -1;
  let endShown = false;

  const later = (secs: number, fn: () => void) => { timers.push(window.setTimeout(fn, reducedMotion() ? 0 : secs * 1000)); };
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };

  const put = (kind: Shown, node: HTMLElement | null) => {
    clearTimers();
    if (current) {
      const old = current;
      old.classList.add("is-leaving");
      const board = old.querySelector(".tboard");
      if (board && !reducedMotion()) { board.classList.add("swing-out"); setTimeout(() => old.remove(), 450); } else old.remove();
    }
    current = node;
    shown = kind;
    ctx.root.dispatchEvent(new Event("lt-sync"));
    if (node) {
      el.appendChild(node);
      requestAnimationFrame(() => focusInside(node));
    }
  };

  // ------------------------------------------------------------------------------------------
  // Forecast
  // ------------------------------------------------------------------------------------------
  const forecastBoard = (n: number, f: Forecast): HTMLElement => {
    const lvl = danger(f);
    const bars = (v: number, label: string, kind: "bars" | "waves", delay: number) => {
      const marks = h(`span.fc__marks.fc__marks--${kind}`, { "aria-hidden": "true" });
      const count = Math.max(1, Math.round(v * 5));
      for (let i = 0; i < 5; i++) marks.appendChild(h(`span.fc__mark${i < count ? ".is-on" : ""}`, { style: { "--i": String(i) } }));
      return h("div.fc__row", chalkLine(label, { cls: "fc__label chalk--brush", delay }), h("span.fc__markswrap.chalk-write", { style: { "--delay": `${delay + 0.3}s` } }, marks),
        h("span.sr-only", t("ui.forecast.of5", { n: count })));
    };
    const close = () => { ctx.sound("close"); put("none", null); };
    const flag = h("div.fc__flag", warnFlag(lvl), chalkLine(t(`ui.forecast.level.${lvl}`), { cls: `fc__level chalk--brush ${lvl === "red" ? "chalk--pink" : lvl === "yellow" ? "chalk--y" : "chalk--blue"}`, delay: 0.2 }));
    const special = f.special ? chalkLine(t(`forecast.special.${f.special}`), { cls: "fc__special chalk--pink chalk--brush", delay: 1.9 }) : null;
    const board = chalkboard([
      chalkLine(t("ui.forecast.title", { n }), { cls: "fc__title", delay: 0, write: 0.7 }),
      h("div.fc__grid",
        h("div.fc__rows",
          bars(f.height, t("ui.forecast.height"), "bars", 0.6),
          bars(f.chop, t("ui.forecast.chop"), "waves", 1.0),
          h("div.fc__row", chalkLine(t("ui.forecast.waves"), { cls: "fc__label chalk--brush", delay: 1.4 }), h("span.fc__tally.chalk.chalk-write", { style: { "--delay": "1.6s" }, "aria-hidden": "true" }, tally(f.waves)), h("span.sr-only", String(f.waves)))),
        flag),
      special,
      h("div.fc__foot", paddle(t("ui.forecast.ok"), { paint: "white", size: "small", onClick: close, cls: "fc__ok" })),
    ], "tboard fc pe");
    later(0.05, () => ctx.sound("chalk"));
    later(0.7, () => ctx.sound("chalk"));
    later(1.4, () => ctx.sound("chalk"));
    board.el.setAttribute("role", "dialog");
    board.el.setAttribute("aria-label", t("ui.forecast.title", { n }));
    board.el.addEventListener("click", (e) => { if (!(e.target as Element).closest("button")) close(); });
    return h("div.tboard-wrap.tboard-wrap--forecast", hang(board.el, { ropes: "up", length: 400, eyes: [14, 86], cls: "swing-in tboard-hang" }));
  };

  // ------------------------------------------------------------------------------------------
  // Result
  // ------------------------------------------------------------------------------------------
  const resultBoard = (r: TideResult, then: "next" | "end" | "card"): HTMLElement => {
    const rows = h("div.res__lines");
    const step = 0.55;
    r.lines.forEach((line, i) => {
      const d = 0.6 + i * step;
      rows.appendChild(h("div.res__line",
        chalkLine(t(line.key, line.vars), { cls: "res__what chalk--brush", delay: d }),
        h("span.res__dots.chalk-write", { style: { "--delay": `${d + 0.25}s` } }),
        chalkLine(line.points > 0 ? `+${num(line.points)}` : "—", { cls: `res__pts${line.points > 0 ? " chalk--y" : ""}`, delay: d + 0.3, write: 0.35 })));
      later(d, () => ctx.sound("chalk"));
    });
    const after = 0.6 + r.lines.length * step + 0.2;
    later(after, () => ctx.sound("chalk"));
    later(after + 0.6, () => ctx.sound("star"));

    const lost = r.lost > 0.02 ? chalkLine(t("ui.result.lost", { n: Math.round(r.lost * 100) }), { cls: "res__lost chalk--brush chalk--blue", delay: after + 0.9 }) : null;
    const total = h("div.res__total",
      chalkLine(t("ui.result.total"), { cls: "res__total-label", delay: after }),
      chalkLine(num(r.total), { cls: "res__total-n chalk--y", delay: after + 0.2, write: 0.5 }),
      chalkLine(`+${num(r.points)}`, { cls: "res__total-plus chalk--brush", delay: after + 0.4 }));
    const shellRow = h("div.res__shells.chalk-write", { style: { "--delay": `${after + 0.7}s` } }, shells(`+${r.shells}`, "res__shellcount"), h("span", t("ui.result.shells")));

    let action: HTMLElement;
    if (then === "next") {
      action = paddle(t("ui.result.next"), { paint: "sun", size: "big", icon: "arrow", onClick: () => { ctx.sound("tap"); game.act.nextTide(); }, cls: "res__go" });
    } else if (then === "end") {
      action = paddle(t("ui.result.see"), { paint: "white", size: "big", onClick: () => { ctx.sound("tap"); game.act.endRun(); }, cls: "res__go" });
    } else {
      action = paddle(t("ui.result.see"), { paint: "white", size: "big", onClick: () => { ctx.sound("tap"); resultShownFor = r.tide; showEnd(game.state); }, cls: "res__go" });
    }
    const fell = !r.survived ? chalkLine(t("ui.result.fell"), { cls: "res__fell chalk--pink", delay: after + 1.1, write: 0.7 }) : null;
    const firstSub = r.first && r.survived ? chalkLine(t("first.held.sub"), { cls: "res__firstsub chalk--y chalk--brush", delay: after + 1.1, write: 0.7 }) : null;
    // A castle worth showing: a share paddle right here (only where sharing works).
    const share = r.survived && (r.first || r.tide >= 3) && game.state.gallery === "ready"
      ? paddle(t("ui.result.share"), { paint: "white", icon: "share", onClick: () => { ctx.sound("open"); ctx.open("share"); }, cls: "res__share" })
      : null;
    const title = r.first && r.survived ? t("first.held") : t(r.survived ? "ui.result.title" : "ui.result.title.fell", { n: r.tide });
    const board = chalkboard([
      chalkLine(title, { cls: "res__title", write: 0.7 }),
      rows,
      h("div.res__rule.chalk-write", { style: { "--delay": `${after - 0.15}s` } }),
      total, shellRow, lost, fell, firstSub,
      h("div.res__foot.reveal", { style: { "--delay": `${after + 1.2}s` } }, share, action),
    ], "tboard res pe");
    board.el.setAttribute("role", "dialog");
    board.el.setAttribute("aria-label", t(r.survived ? "ui.result.title" : "ui.result.title.fell", { n: r.tide }));
    // A tap on the board writes everything at once.
    board.el.addEventListener("click", (e) => {
      if ((e.target as Element).closest("button")) return;
      board.el.classList.add("is-hurried");
    });
    return h("div.tboard-wrap.tboard-wrap--result", hang(board.el, { ropes: "up", length: 400, eyes: [12, 88], cls: "swing-in tboard-hang" }));
  };

  // ------------------------------------------------------------------------------------------
  // End card
  // ------------------------------------------------------------------------------------------
  const endCard = (sum: RunSummary): HTMLElement => {
    const head = sum.mode === "challenge" ? t("ui.end.challenge") : sum.mode === "daily" ? t("ui.end.daily") : t("ui.end.tides");
    const stat = (label: string, value: Child, i: number) =>
      h("div.end__stat.reveal", { style: { "--delay": `${0.9 + i * 0.25}s` } }, h("span.end__label", label), h("span.end__dots"), h("span.end__value", value));
    const statRows: HTMLElement[] = [];
    if (sum.mode === "challenge") {
      const stars = h("div.end__stars");
      for (let i = 0; i < 3; i++) {
        const s = burntStar(i < sum.stars, i < sum.stars ? "burn-in" : "");
        s.style.setProperty("--delay", `${1 + i * 0.5}s`);
        stars.appendChild(s);
        if (i < sum.stars) later(1 + i * 0.5, () => ctx.sound("star"));
      }
      statRows.push(stars);
    }
    statRows.push(
      stat(t("ui.end.tidesN"), String(sum.tides), 0),
      stat(t("ui.end.score"), num(sum.score), 1),
      stat(t("ui.end.tallest"), t("ui.cm", { n: Math.round(sum.tallest) }), 2),
      stat(t("ui.end.shells"), shells(`+${sum.shells}`), 3),
    );
    const best = sum.best ? h("div.end__best", stamp(t("ui.end.best"), { rot: -14, animate: true, cls: "end__stamp" })) : null;
    if (sum.best) later(2.1, () => ctx.sound("buy"));
    const page = h("div.end__page.paper", h("span.pin", { style: { left: "calc(50% - 8px)", top: "-6px" } }), ...statRows, best);
    const sign = peel(h("h2.end__head.painted.board.p-red", h("span.paint-ink", head)), "endhead");
    const buttons = h("div.end__buttons.reveal", { style: { "--delay": "1.8s" } },
      paddle(t("ui.end.again"), { paint: "sun", size: "big", icon: "rotate", onClick: () => { ctx.sound("tap"); game.act.retry(); } }),
      game.state.gallery === "ready" ? paddle(t("ui.end.share"), { paint: "white", icon: "share", onClick: () => { ctx.sound("open"); ctx.open("share"); } }) : null,
      paddle(t("ui.end.hut"), { paint: "bone-teal", icon: "hut", onClick: () => { ctx.sound("close"); game.act.toTitle(); } }));
    const card = h("div.tboard.end.planks.board.pe", { role: "dialog", "aria-label": head }, sign, page, buttons);
    later(0.2, () => ctx.sound("sign"));
    return h("div.tboard-wrap.tboard-wrap--end", hang(card, { ropes: "up", length: 400, eyes: [14, 86], cls: "swing-in tboard-hang" }));
  };

  const showEnd = (s: GameState) => {
    if (!s.summary) return;
    endShown = true;
    put("over", endCard(s.summary));
  };

  // The forecast is only something to read: a finger (or click) on the beach puts it away, and
  // that same touch goes on to dig, since the beach's input is switched back on before it sees it.
  window.addEventListener("pointerdown", (e) => {
    if (shown !== "forecast") return;
    const target = e.target as Element | null;
    if (!(target instanceof HTMLCanvasElement) || ctx.root.contains(target)) return;
    ctx.sound("close");
    put("none", null);
  }, { capture: true });

  return {
    el,
    covers: () => shown !== "none",
    /** Esc: only the forecast closes; the result and end boards want an answer. */
    close() { if (shown === "forecast") { ctx.sound("close"); put("none", null); } },
    reset() { put("none", null); lastPhase = null; lastTideNo = -1; resultShownFor = -1; endShown = false; },
    openForecast() {
      const s = game.state;
      if (s.tide && s.phase === "build") { ctx.sound("open"); put("forecast", forecastBoard(s.tide.number, s.tide.forecast)); }
    },
    update(s: GameState) {
      if (s.screen !== "play") { if (shown !== "none") put("none", null); lastPhase = null; return; }
      const phase = s.phase;
      const tideNo = s.tide?.number ?? -1;
      if (phase === lastPhase && tideNo === lastTideNo) return;
      const prev = lastPhase;
      lastPhase = phase; lastTideNo = tideNo;
      if (phase === "build" && s.tide && s.mode !== "free") {
        endShown = false;
        // The first castle's slate says all there is to know: no forecast to read first.
        if (s.guide) put("none", null);
        else put("forecast", forecastBoard(s.tide.number, s.tide.forecast));
      } else if (phase === "result" && s.tide?.last) {
        resultShownFor = s.tide.last.tide;
        put("result", resultBoard(s.tide.last, s.tide.last.survived ? "next" : "end"));
      } else if (phase === "over") {
        const last = s.tide?.last;
        if (last && !last.survived && resultShownFor !== last.tide && prev !== "result") {
          put("result", resultBoard(last, "card"));
        } else if (!endShown) showEnd(s);
      } else if (shown !== "none") {
        put("none", null);
      }
    },
  };
}

/** Tally marks in chalk: four strokes and one across. */
function tally(n: number): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (let g = 0; g < Math.ceil(n / 5); g++) {
    const k = Math.min(5, n - g * 5);
    const grp = h("span.tally");
    for (let i = 0; i < Math.min(4, k); i++) grp.appendChild(h("span.tally__bar"));
    if (k === 5) grp.appendChild(h("span.tally__cross"));
    out.push(grp);
  }
  return out;
}

void icon; void clear;

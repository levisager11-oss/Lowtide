// The play HUD: kept to the edges so the beach stays the star. Tool rack on the thumb side,
// bucket and bell on the other, the tide clock and score up top.
import type { GameState } from "../core/contracts";
import { t } from "../core/i18n";
import { clear, h, setText, toggle } from "./dom";
import { burntStar, icon } from "./icons";
import { chalkboard, knob, paddle, peel } from "./kit";
import { createRack } from "./rack";
import { crabDoodle } from "./art";
import { createBell, createBucket, createClock, createForecastMini, createScore, createWaveGauge } from "./pieces";
import type { Ctx } from "./ctx";

export function createHud(ctx: Ctx) {
  const { game } = ctx;
  const act = game.act;

  const rack = createRack(ctx);
  const bucket = createBucket(ctx);
  const clock = createClock();
  const bell = createBell(ctx);
  const score = createScore();
  const wave = createWaveGauge();
  const fmini = createForecastMini(() => { ctx.sound("chalk"); ctx.bus.emit("ui:sound", { kind: "open" }); forecastOpen?.(); });
  let forecastOpen: (() => void) | null = null;

  const undo = knob("undo", t("ui.undo"), () => { ctx.sound("tap"); act.undo(); }, { hint: "Z" });
  const redo = knob("redo", t("ui.redo"), () => { ctx.sound("tap"); act.redo(); }, { hint: "⇧Z" });
  const pause = knob("pause", t("ui.pause"), () => { ctx.sound("open"); act.pause(true); }, { paint: "teal", hint: "Esc" });
  const boardBtn = knob("sun", t("ui.free.open"), () => { ctx.sound("open"); ctx.open("free"); }, { paint: "sun" });
  const photoBtn = knob("camera", t("ui.photo"), () => { ctx.sound("tap"); ctx.photo(true); }, { paint: "white", hint: "P" });
  // In free build, sharing is one tap away (where it works).
  const shareBtn = knob("share", t("ui.end.share"), () => { ctx.sound("open"); ctx.open("share"); }, { paint: "red" });

  // ---- Challenge goals on a slate ----
  const goals = createGoals(ctx);
  // ---- Visiting someone's castle ----
  const visit = createVisitHud(ctx);
  // ---- Free build: which beach ----
  const freeSign = peel(h("div.free-sign.painted.board.p-white", h("span.paint-ink.free-sign__name")), "freesign");

  // ---- The crab's chalk note ----
  const note = createNote(ctx);
  // ---- The first castle: its steps on a slate, and a circle on the sand where to do the next ----
  const guide = createGuideBoard(ctx);

  const tl = h("div.hud__tl", h("div.hud__clockrow", clock.el, score.el), guide.el, goals.el, freeSign, note.el);
  const tc = h("div.hud__tc", wave.el, visit.top);
  const tr = h("div.hud__tr", h("div.hud__knobs", shareBtn, photoBtn, boardBtn, pause), fmini.el);
  const side = h("div.hud__side", h("div.hud__undo", undo, redo), rack.rack);
  const corner = h("div.hud__corner", bell.el, bucket.el);
  const el = h("div.hud", guide.mark, tl, tc, tr, side, corner, rack.options, rack.tray, visit.bottom);

  ctx.bus.on("game:bell", () => bell.ring());

  let key = "";
  return {
    el,
    rack,
    setForecastOpener(fn: () => void) { forecastOpen = fn; },
    bell,
    update(s: GameState) {
      const mode = s.mode ?? "free";
      const k = `${mode}|${s.phase}|${!!s.tide}|${!!s.challenge}|${!!s.guide}`;
      if (k !== key) {
        key = k;
        el.dataset.mode = mode;
        el.dataset.phase = s.phase;
        const tideMode = !!s.tide && mode !== "free";
        toggle(el, "has-tide", tideMode);
        toggle(el, "is-visit", mode === "visit");
        toggle(el, "is-free", mode === "free");
        toggle(el, "has-goals", !!s.challenge);
        toggle(el, "has-guide", !!s.guide);
        toggle(el, "is-surging", s.phase === "surge" || s.phase === "ebb");
        toggle(el, "is-build", s.phase === "build");
      }
      if (mode === "free") setText(freeSign.firstElementChild!, t(`beach.${s.beach}.name`));
      shareBtn.hidden = !(mode === "free" && s.gallery === "ready");
      undo.disabled = !s.canUndo;
      redo.disabled = !s.canRedo;
      if (mode !== "visit") {
        rack.update(s);
        bucket.update(s);
      }
      if (s.tide && mode !== "free") {
        clock.update(s);
        score.update(s);
        bell.update(s);
        fmini.update(s);
      }
      if (s.phase === "surge" || s.phase === "ebb") wave.update(s);
      goals.update(s);
      guide.update(s);
      visit.update(s);
      note.update(s);
    },
    frame(_dt: number) { guide.frame(); },
  };
}

// ---------------------------------------------------------------------------------------------
function createGoals(ctx: Ctx) {
  const stars = h("span.goals__stars");
  const count = h("span.goals__count.chalk.chalk--brush");
  const list = h("ul.goals__list");
  const next = h("p.goals__next.chalk.chalk--brush.chalk--y");
  const head = h<HTMLButtonElement>("button.goals__head", { type: "button", "aria-expanded": "true", onclick: () => {
    const open = head.getAttribute("aria-expanded") !== "true";
    head.setAttribute("aria-expanded", String(open));
    toggle(board.el, "is-collapsed", !open);
    ctx.sound("tap");
  } }, stars, count);
  const board = chalkboard([head, h("div.goals__body", list, next)], "goals pe");
  let key = "";
  let lastStars = -1;
  if (matchMedia("(max-width: 500px)").matches) { head.setAttribute("aria-expanded", "false"); board.el.classList.add("is-collapsed"); }

  return {
    el: board.el,
    update(s: GameState) {
      const c = s.challenge;
      if (!c) return;
      const k = JSON.stringify([c.goals, c.nextStar, c.stars]);
      if (k === key) return;
      key = k;
      if (c.stars !== lastStars) {
        const fresh = lastStars >= 0 && c.stars > lastStars;
        clear(stars);
        for (let i = 0; i < 3; i++) stars.appendChild(burntStar(i < c.stars, fresh && i === c.stars - 1 ? "burn-in" : ""));
        if (fresh) ctx.sound("star");
        lastStars = c.stars;
      }
      setText(count, t("ui.goals.count", { done: c.goals.filter((g) => g.done).length, n: c.goals.length }));
      head.setAttribute("aria-label", t("ui.goals.aria", { stars: c.stars, done: c.goals.filter((g) => g.done).length, n: c.goals.length }));
      clear(list);
      c.goals.forEach((g) => {
        list.appendChild(h(`li.goal${g.done ? ".is-done" : ""}`,
          h("span.goal__box", { "aria-hidden": "true" }, g.done ? icon("check") : null),
          h("span.goal__text.chalk.chalk--brush", t(g.key, g.vars)),
          g.afterTide ? h("span.goal__after.chalk.chalk--brush.chalk--blue", icon("wave"), t("ui.goals.after")) : null,
          !g.done && g.progress > 0 ? h("span.goal__bar", { style: { "--p": String(g.progress) } }) : null,
          h("span.sr-only", g.done ? t("ui.goals.done") : t("ui.goals.progress", { n: Math.round(g.progress * 100) }))));
      });
      setText(next, c.nextStar ? t("ui.goals.next", { what: t(c.nextStar.key, c.nextStar.vars) }) : t("ui.goals.allstars"));
    },
  };
}

// ---------------------------------------------------------------------------------------------
function createVisitHud(ctx: Ctx) {
  const { game } = ctx;
  const name = h("span.visit__name.paint-ink");
  const by = h("span.visit__by");
  const from = h("span.visit__from");
  const top = h("div.visit-top", h("div.visit__sign.painted.board.p-white", name, by, from));
  peel(top.firstElementChild as HTMLElement, "visit");
  const backBtn = paddle(t("ui.back"), { icon: "back", paint: "bone-teal", onClick: () => { ctx.sound("close"); game.act.toTitle(); ctx.open("gallery"); } });
  const remix = paddle(t("ui.visit.remix"), { icon: "remix", paint: "sun", onClick: () => { ctx.sound("tap"); void game.act.remix(); } });
  const report = paddle(t("ui.visit.report"), { icon: "report", paint: "white", size: "small", onClick: async () => {
    const c = game.state.visit; if (!c) return;
    ctx.sound("tap");
    try { await game.act.report(c.id); ctx.toast(t("ui.visit.reported"), { tone: "white" }); }
    catch (e) { ctx.toast(t(`gallery.error.${(e as { code?: string }).code ?? "error"}`), { tone: "red" }); }
  } });
  const remove = paddle(t("ui.visit.remove"), { icon: "trash", paint: "red", size: "small", onClick: () => {
    ctx.sound("open");
    ctx.open("confirm", {
      title: t("ui.visit.remove.q"), text: t("ui.visit.remove.text"), yes: t("ui.visit.remove.yes"), no: t("ui.keep"),
      onYes: async () => {
        const c = game.state.visit; if (!c) return;
        try { await game.act.unshare(c.id); ctx.toast(t("ui.visit.removed"), { tone: "white" }); game.act.toTitle(); ctx.open("gallery", "mine"); }
        catch (e) { ctx.toast(t(`gallery.error.${(e as { code?: string }).code ?? "error"}`), { tone: "red" }); }
      },
    });
  } });
  const hint = chalkboard([h("p.visit__hint.chalk.chalk--brush", t("ui.visit.hint"))], "visit__hintboard");
  const bottom = h("div.visit-bottom", h("div.visit__hintrow", hint.el), backBtn, remix, report, remove);
  let key = "";
  return {
    top, bottom,
    update(s: GameState) {
      const c = s.visit;
      if (!c) return;
      const k = c.id;
      if (k === key) return;
      key = k;
      setText(name, c.name);
      setText(by, c.by ? t("ui.visit.by", { name: c.by }) : "");
      setText(from, c.remixOf ? t("ui.visit.remixed") : "");
      const pick = ctx.picks.has(c.id);
      report.hidden = c.mine || pick;
      remove.hidden = !c.mine;
    },
  };
}

// ---------------------------------------------------------------------------------------------
/** The crab's notes: a small slate with a crab doodle; tap wipes it off. */
function createNote(ctx: Ctx) {
  const text = h("span.note__text.chalk.chalk--brush");
  const btn = h<HTMLButtonElement>("button.note.chalkboard.pe", {
    type: "button", hidden: true, "aria-live": "polite",
    onclick: () => { ctx.sound("chalk"); btn.classList.add("is-wiping"); setTimeout(() => ctx.game.act.dismissNote(), 260); },
  }, h("span.chalkboard__slate.note__slate", crabDoodle("note__crab"), text, h("span.note__wipe", t("ui.note.wipe"))));
  let key = "";
  return {
    el: btn,
    update(s: GameState) {
      const k = s.note && s.mode !== "visit" ? s.note.key + JSON.stringify(s.note.vars ?? {}) : "";
      if (k === key) return;
      key = k;
      btn.classList.remove("is-wiping");
      if (!k) { btn.hidden = true; return; }
      setText(text, t(s.note!.key, s.note!.vars));
      btn.setAttribute("aria-label", `${t(s.note!.key, s.note!.vars)}. ${t("ui.note.wipe")}`);
      btn.hidden = false;
      btn.classList.remove("note-in"); void btn.offsetWidth; btn.classList.add("note-in");
      ctx.sound("chalk");
    },
  };
}

// ---------------------------------------------------------------------------------------------
/**
 * The first castle's slate: "Your first castle", a dot per step (chalked in when done), what to do
 * now and how far along it is. And the circle on the sand that says where: a chalk ring laid on
 * the beach in perspective (from the projected points round it), pulsing gently.
 */
function createGuideBoard(ctx: Ctx) {
  const { renderer } = ctx;
  const dots = h("span.guide__dots", { "aria-hidden": "true" });
  const count = h("span.guide__count.chalk.chalk--brush");
  const text = h("p.guide__text.chalk.chalk--brush", { "aria-live": "polite" });
  const bar = h("span.guide__bar");
  const board = chalkboard([
    h("div.guide__head", h("span.guide__title.chalk.chalk--y", t("first.title")), count),
    dots, text, bar,
  ], "guide pe");
  const ring = h("span.gmark__ring");
  const inner = h("span.gmark__ring.gmark__ring--in");
  const arrow = h("span.gmark__arrow", icon("arrow"));
  const mark = h("div.gmark", { "aria-hidden": "true", hidden: true }, ring, inner, arrow);
  let key = "";
  let target: { x: number; y: number; z: number; r: number; r0?: number } | null = null;
  return {
    el: board.el, mark,
    update(s: GameState) {
      const g = s.guide;
      target = g?.target ?? null;
      if (!g) { key = ""; return; }
      const cur = g.steps[g.step];
      const k = `${g.step}|${cur ? Math.round(cur.progress * 20) : 20}|${s.phase}`;
      if (k === key) return;
      const stepChanged = key.split("|")[0] !== String(g.step);
      key = k;
      clear(dots);
      g.steps.forEach((st, i) => dots.appendChild(h(`span.guide__dot${st.done ? ".is-done" : i === g.step ? ".is-now" : ""}`)));
      setText(count, t("first.step", { n: Math.min(g.step + 1, g.steps.length), of: g.steps.length }));
      setText(text, cur ? t(cur.key) : t("first.watch"));
      bar.style.setProperty("--p", String(cur ? cur.progress : 1));
      toggle(bar, "is-hidden", !cur);
      if (stepChanged) { board.el.classList.remove("note-in"); void board.el.offsetWidth; board.el.classList.add("note-in"); ctx.sound("chalk"); }
    },
    /** Every frame: lay the ring on the sand where the camera sees it now. */
    frame() {
      if (!target) { mark.hidden = true; return; }
      const { x, y, z, r, r0 } = target;
      const c = renderer.project(x, y, z);
      if (!c.visible) { mark.hidden = true; return; }
      const px = renderer.project(x + r, y, z), nx = renderer.project(x - r, y, z);
      const pz = renderer.project(x, y, z + r), nz = renderer.project(x, y, z - r);
      // An ellipse through the four points: its axes from the two diameters.
      const ax = Math.hypot(px.x - nx.x, px.y - nx.y), az = Math.hypot(pz.x - nz.x, pz.y - nz.y);
      const ang = Math.atan2(px.y - nx.y, px.x - nx.x);
      mark.hidden = false;
      mark.style.transform = `translate(${c.x}px, ${c.y}px)`;
      ring.style.cssText = `width:${ax}px;height:${az}px;transform:translate(-50%,-50%) rotate(${ang}rad)`;
      inner.hidden = !r0;
      if (r0) inner.style.cssText = `width:${(ax * r0) / r}px;height:${(az * r0) / r}px;transform:translate(-50%,-50%) rotate(${ang}rad)`;
      arrow.style.transform = `translate(-50%, ${-az / 2 - 46}px)`;
    },
  };
}

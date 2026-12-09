// The HUD's tide pieces: the bucket gauge, the life-ring tide clock, the brass bell,
// the score plank, the small forecast slate, and the wave gauge during the surge.
import type { Forecast, GameState } from "../core/contracts";
import { t } from "../core/i18n";
import { h, num, setText, setVar, svg, toggle, replay } from "./dom";
import { icon } from "./icons";
import { peel } from "./kit";
import type { Ctx } from "./ctx";

// ---------------------------------------------------------------------------------------------
// Bucket gauge: a painted tin bucket that fills with sand, darker when wet.
// ---------------------------------------------------------------------------------------------
export function createBucket(ctx: Ctx) {
  const art = svg(`<svg class="bucket__art" viewBox="0 0 80 92">
    <defs><clipPath id="lt-bucket-clip"><path d="M13 28 L67 28 L60 84 Q40 89 20 84 Z"/></clipPath></defs>
    <path d="M10 30 Q40 -6 70 30" fill="none" stroke="#3b3633" stroke-width="3" stroke-linecap="round"/>
    <path d="M13 28 L67 28 L60 84 Q40 89 20 84 Z" fill="url(#lt-tin)"/>
    <g clip-path="url(#lt-bucket-clip)">
      <rect class="bucket__sand" x="0" y="84" width="80" height="60"/>
      <path class="bucket__heap" d="M8 84 Q40 70 72 84 Z"/>
      <rect x="0" y="0" width="80" height="92" fill="url(#lt-tin)" opacity=".18"/>
    </g>
    <path d="M14.5 40 L65.5 40 L64.3 49 L15.7 49 Z" fill="#c8442f" opacity=".92"/>
    <path d="M13 28 L67 28 L60 84 Q40 89 20 84 Z" fill="none" stroke="#1f5d66" stroke-width="2.2"/>
    <ellipse cx="40" cy="28" rx="27" ry="4.5" fill="#d9f0ea" stroke="#1f5d66" stroke-width="2"/>
    <ellipse class="bucket__top" cx="40" cy="28.5" rx="24" ry="3" fill="#3a2a1a" opacity=".55"/>
    <path d="M22 34 L25 78" stroke="#fff" stroke-width="3" opacity=".35" stroke-linecap="round"/>
    <circle cx="10" cy="30" r="3" fill="#a87d2a"/><circle cx="70" cy="30" r="3" fill="#a87d2a"/>
  </svg>`);
  const litres = h("span.bucket__litres");
  const cap = h("span.bucket__cap");
  const endless = h("span.bucket__endless.enamel", { style: { "--plate": "var(--sun)", "--plate-ink": "var(--ink)" } }, icon("infinity"));
  const label = h("span.bucket__tag.tag", litres, cap);
  const el = h("div.bucket.pe", { role: "meter", "aria-label": t("ui.bucket") }, art, label, endless);
  const sand = art.querySelector(".bucket__sand") as SVGRectElement;
  const heap = art.querySelector(".bucket__heap") as SVGPathElement;
  let key = "";

  ctx.bus.on("game:denied", (e) => { if (e.why === "sand") replay(el, "is-denied"); });

  return {
    el,
    update(s: GameState) {
      const b = s.bucket;
      const k = `${Math.round(b.litres * 2)}|${Math.round(b.moist * 20)}|${b.capacity}|${b.endless}`;
      if (k === key) return;
      key = k;
      const f = b.endless ? 0.92 : Math.max(0, Math.min(1, b.litres / (b.capacity || 1)));
      const top = 84 - f * 56;
      sand.setAttribute("y", String(top));
      heap.setAttribute("d", `M8 ${top + 0.5} Q40 ${top - 10 * Math.min(1, f * 3)} 72 ${top + 0.5} Z`);
      // Dry sand is pale gold, wet sand a deep brown.
      const m = Math.max(0, Math.min(1, b.moist));
      const c = (a: number, z: number) => Math.round(a + (z - a) * m);
      const col = `rgb(${c(232, 140)},${c(198, 104)},${c(140, 62)})`;
      sand.setAttribute("fill", col); heap.setAttribute("fill", col);
      toggle(el, "is-endless", b.endless);
      toggle(el, "is-full", !b.endless && f >= 0.999);
      toggle(el, "is-empty", !b.endless && b.litres < 0.5);
      setText(litres, b.endless ? "∞" : `${Math.round(b.litres)} L`);
      setText(cap, b.endless ? "" : ` / ${b.capacity}`);
      el.setAttribute("aria-valuemin", "0");
      el.setAttribute("aria-valuemax", String(b.capacity));
      el.setAttribute("aria-valuenow", String(Math.round(b.litres)));
      el.setAttribute("aria-valuetext", b.endless ? t("ui.bucket.endless") : t("ui.bucket.v", { n: Math.round(b.litres), cap: b.capacity, wet: t(m > 0.6 ? "ui.bucket.wet" : m > 0.3 ? "ui.bucket.damp" : "ui.bucket.dry") }));
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Tide clock: a life ring; the hand runs from the top round as the low tide runs out.
// ---------------------------------------------------------------------------------------------
export function createClock() {
  const C = 2 * Math.PI * 36;
  const seg = C / 8;
  const art = svg(`<svg class="clock__art" viewBox="0 0 100 100">
    <defs><path id="lt-ring-text" d="M 18 50 A 32 32 0 0 1 82 50"/></defs>
    <circle cx="50" cy="51.5" r="36" fill="none" stroke="rgba(0,0,0,.28)" stroke-width="21"/>
    <circle cx="50" cy="50" r="36" fill="none" stroke="#f4ede0" stroke-width="20"/>
    <circle cx="50" cy="50" r="36" fill="none" stroke="#c8442f" stroke-width="20" stroke-dasharray="${seg} ${seg}" stroke-dashoffset="${seg / 2}"/>
    <circle cx="50" cy="50" r="45.5" fill="none" stroke="rgba(0,0,0,.12)" stroke-width="1"/>
    <circle cx="50" cy="50" r="26.5" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="1.2"/>
    <circle cx="50" cy="50" r="25.5" class="clock__face"/>
    <path class="clock__left" d=""/>
    <g class="clock__ticks"></g>
    <circle cx="50" cy="50" r="46" fill="none" stroke="#c9a66b" stroke-width="2.6" stroke-dasharray="7 3.2"/>
    <circle cx="50" cy="50" r="46" fill="none" stroke="#8f6d3a" stroke-width="2.6" stroke-dasharray="1 9.2" stroke-dashoffset="-2"/>
    <text class="clock__ringtext"><textPath href="#lt-ring-text" startOffset="50%" text-anchor="middle"></textPath></text>
    <g class="clock__hand"><path d="M50 50 L50 28" stroke="#2b1c12" stroke-width="2.6" stroke-linecap="round"/><path d="M50 50 L50 56" stroke="#2b1c12" stroke-width="2.6" stroke-linecap="round"/></g>
    <circle cx="50" cy="50" r="3.6" fill="url(#lt-brass-r)" stroke="#6b4a14" stroke-width=".6"/>
  </svg>`);
  const ticks = art.querySelector(".clock__ticks")!;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r0 = i % 3 === 0 ? 20 : 22.5, r1 = 25;
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", String(50 + Math.sin(a) * r0)); line.setAttribute("y1", String(50 - Math.cos(a) * r0));
    line.setAttribute("x2", String(50 + Math.sin(a) * r1)); line.setAttribute("y2", String(50 - Math.cos(a) * r1));
    ticks.appendChild(line);
  }
  const hand = art.querySelector(".clock__hand") as SVGGElement;
  const left = art.querySelector(".clock__left") as SVGPathElement;
  const ringText = art.querySelector("textPath")!;
  const time = h("span.clock__time.tag.tag--sun");
  const el = h("div.clock", { role: "timer", "aria-live": "off" }, art, time);
  let key = "";
  let lastSec = -1;
  return {
    el,
    update(s: GameState) {
      const tide = s.tide;
      if (!tide) return;
      const frac = tide.clockTotal > 0 ? Math.max(0, Math.min(1, tide.clock / tide.clockTotal)) : 0;
      const k = `${tide.number}|${Math.round(frac * 480)}`;
      if (k !== key) {
        key = k;
        const used = 1 - frac;
        hand.setAttribute("transform", `rotate(${used * 360} 50 50)`);
        // The time still left: a wedge of seafoam water in the ring's hole.
        const a0 = used * Math.PI * 2;
        const large = frac > 0.5 ? 1 : 0;
        const x0 = 50 + Math.sin(a0) * 25.5, y0 = 50 - Math.cos(a0) * 25.5;
        left.setAttribute("d", frac <= 0.001 ? "" : frac >= 0.999 ? "M50 24.5 A25.5 25.5 0 1 1 49.99 24.5 Z" : `M50 50 L${x0} ${y0} A25.5 25.5 0 ${large} 1 50 24.5 Z`);
        setText(ringText, t("ui.clock.ring", { n: tide.number }));
        toggle(el, "is-late", frac < 0.2);
      }
      const sec = Math.ceil(tide.clock);
      if (sec !== lastSec) {
        lastSec = sec;
        const m = Math.floor(sec / 60), ss = String(sec % 60).padStart(2, "0");
        setText(time, `${m}:${ss}`);
        el.setAttribute("aria-label", t("ui.clock.aria", { n: tide.number, m, s: ss }));
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------
// The brass bell: ring the sea in. Disabled with a hint until the flag is planted.
// ---------------------------------------------------------------------------------------------
export function createBell(ctx: Ctx) {
  const art = svg(`<svg class="bell__art" viewBox="0 0 96 118">
    <rect x="6" y="6" width="84" height="12" rx="3" fill="#7a5233"/>
    <rect x="6" y="6" width="84" height="5" rx="2" fill="#9a7350" opacity=".7"/>
    <rect x="6" y="17" width="84" height="2" fill="rgba(0,0,0,.35)"/>
    <circle cx="14" cy="12" r="2.2" fill="#3b3633"/><circle cx="82" cy="12" r="2.2" fill="#3b3633"/>
    <g class="bell__swing">
      <path d="M43 18 Q43 26 48 26 Q53 26 53 18" fill="none" stroke="#6b4a14" stroke-width="3.4"/>
      <g class="bell__clapper"><path d="M48 30 L48 78" stroke="#4a3a20" stroke-width="2.4"/><circle cx="48" cy="80" r="5.2" fill="url(#lt-brass-r)" stroke="#5a3c0e"/></g>
      <path d="M48 26 C33 26 29 37 28 50 C27 62 24 68 16 74 L80 74 C72 68 69 62 68 50 C67 37 63 26 48 26 Z" fill="url(#lt-brass)" stroke="#5a3c0e" stroke-width="1.4"/>
      <path d="M14 73 Q48 82 82 73 L82 77 Q48 87 14 77 Z" fill="url(#lt-brass-r)" stroke="#5a3c0e" stroke-width="1.2"/>
      <path d="M35 34 C32 42 32 54 30 66" fill="none" stroke="#fff8d8" stroke-width="3" stroke-linecap="round" opacity=".55"/>
      <path d="M33 56 Q48 60 63 56" fill="none" stroke="#6b4a14" stroke-width="1" opacity=".6"/>
      <path class="bell__rope" d="M48 82 C47 92 50 100 48 114" fill="none" stroke="#c9a66b" stroke-width="3.4" stroke-linecap="round"/>
      <path d="M48 82 C47 92 50 100 48 114" fill="none" stroke="#8f6d3a" stroke-width="3.4" stroke-dasharray="1.4 2.6" stroke-linecap="round"/>
      <circle cx="48" cy="114" r="3.6" fill="#c9a66b" stroke="#8f6d3a"/>
    </g>
  </svg>`);
  const label = h("span.bell__label");
  const hint = h("span.bell__hint.chalkboard__slate", h("span.chalk", t("ui.bell.flag")));
  const btn = h<HTMLButtonElement>("button.bell.pe", {
    type: "button",
    onclick: () => {
      const s = ctx.game.state;
      if (!s.tide || s.phase !== "build") return;
      // Challenges have their own goals: no flag is needed to ring there.
      if (!s.tide.flagPlaced && s.mode !== "challenge") {
        ctx.sound("deny"); replay(btn, "is-denied"); replay(hint, "is-pointing");
        return;
      }
      replay(btn, "is-ringing");
      ctx.haptic(30);
      ctx.game.act.ringBell();
    },
  }, art, label, h("span.key.bell__key", "Space"));
  const el = h("div.bell-wrap", btn, hint);
  let key = "";
  return {
    el,
    ring() { replay(btn, "is-ringing"); },
    update(s: GameState) {
      const tide = s.tide;
      const flagOk = !!tide && (tide.flagPlaced || s.mode === "challenge");
      const ready = flagOk && s.phase === "build";
      const k = `${ready}|${flagOk}|${s.phase}`;
      if (k === key) return;
      key = k;
      toggle(btn, "is-ready", ready);
      btn.setAttribute("aria-disabled", String(!ready));
      setText(label, t(ready ? "ui.bell.ring" : "ui.bell.wait"));
      btn.setAttribute("aria-label", ready ? t("ui.bell.aria") : t("ui.bell.flag"));
      toggle(hint, "is-shown", !!tide && !flagOk && s.phase === "build");
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Score on a plank.
// ---------------------------------------------------------------------------------------------
export function createScore() {
  const n = h("span.score__n.paint-ink");
  const el = peel(h("div.score.painted.board.p-teal", { role: "status" }, h("span.score__label.paint-ink", t("ui.score")), n), "score");
  let last = -1;
  return {
    el,
    update(s: GameState) {
      const v = s.tide?.score ?? 0;
      if (v === last) return;
      last = v;
      setText(n, num(v));
      el.setAttribute("aria-label", t("ui.score.aria", { n: v }));
    },
  };
}

/** Danger of a forecast, for the warning flag: green, yellow or red. */
export function danger(f: Forecast): "green" | "yellow" | "red" {
  const d = f.height * 0.5 + f.chop * 0.35 + Math.min(1, f.waves / 10) * 0.15 + (f.special ? 0.15 : 0);
  return d > 0.66 ? "red" : d > 0.4 ? "yellow" : "green";
}

export function warnFlag(level: "green" | "yellow" | "red"): SVGSVGElement {
  const col = { green: "#5ea566", yellow: "#f6c445", red: "#c8442f" }[level];
  return svg(`<svg class="warnflag warnflag--${level}" viewBox="0 0 40 48">
    <path d="M7 4 L7 46" stroke="#5b3d26" stroke-width="3" stroke-linecap="round"/>
    <path class="warnflag__cloth" d="M8.5 6 C16 3 22 10 34 6 L32 18 L35 28 C23 32 17 25 8.5 28 Z" fill="${col}" stroke="rgba(0,0,0,.35)" stroke-width="1"/>
    <circle cx="7" cy="4" r="2.6" fill="#a87d2a"/>
  </svg>`);
}

// ---------------------------------------------------------------------------------------------
// The small forecast slate (tap to open the big chalkboard).
// ---------------------------------------------------------------------------------------------
export function createForecastMini(onOpen: () => void) {
  const flagBox = h("span.fmini__flag");
  const text = h("span.fmini__text.chalk.chalk--brush");
  const el = h("button.fmini.chalkboard.wood.board.pe", { type: "button", onclick: onOpen },
    h("span.chalkboard__slate.fmini__slate", flagBox, text));
  let key = "";
  return {
    el,
    update(s: GameState) {
      const f = s.tide?.forecast;
      if (!f) return;
      const lvl = danger(f);
      const k = `${s.tide!.number}|${lvl}|${f.special}`;
      if (k === key) return;
      key = k;
      flagBox.replaceChildren(warnFlag(lvl));
      setText(text, t("ui.forecast.mini", { n: s.tide!.number }));
      el.setAttribute("aria-label", t("ui.forecast.open", { n: s.tide!.number, level: t(`ui.forecast.level.${lvl}`) }));
    },
  };
}

// ---------------------------------------------------------------------------------------------
// The surge: a plank with a painted shoreline and a buoy riding along it.
// ---------------------------------------------------------------------------------------------
export function createWaveGauge() {
  const label = h("span.wave__label.paint-ink");
  const buoy = h("span.wave__buoy");
  const track = h("span.wave__track", h("span.wave__water"), buoy);
  const el = peel(h("div.wave.painted.board.p-white", { role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100" }, label, track), "wavegauge");
  let key = "";
  return {
    el,
    update(s: GameState) {
      const p = s.tide?.progress ?? 0;
      const k = `${s.phase}|${Math.round(p * 200)}`;
      if (k === key) return;
      key = k;
      setText(label, t(s.phase === "ebb" ? "ui.wave.ebb" : "ui.wave.surge"));
      setVar(el, "--p", String(p));
      el.setAttribute("aria-valuenow", String(Math.round(p * 100)));
      el.setAttribute("aria-label", t(s.phase === "ebb" ? "ui.wave.ebb" : "ui.wave.surge"));
    },
  };
}

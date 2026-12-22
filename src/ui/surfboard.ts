// A surfboard to press: the menu's boards, lying on their rack. The board is an SVG that stretches
// with the button; the words lie on top of it, upright.
import { svg } from "./dom";

export type Board = "sunset" | "reef" | "palm" | "stripe";
const OUT = "M8 44C10 20 40 5 120 3C240 0 352 12 412 44C352 76 240 88 120 85C40 83 10 68 8 44Z";

const ART: Record<Board, { base: [string, string]; rail: string; art: string }> = {
  sunset: { base: ["#ff6a3c", "#e23a3a"], rail: "#8e1f22", art: `
    <circle cx="332" cy="50" r="34" fill="#ffc23a"/><circle cx="332" cy="50" r="24" fill="#ffe07a"/>
    <path d="M262 58q14 -9 28 0t28 0t28 0t28 0t28 0t28 0V92H262Z" fill="#1f9aa0"/><path d="M250 68q14 -8 28 0t28 0t28 0t28 0t28 0t28 0V92H250Z" fill="#14727e"/>` },
  reef: { base: ["#ffd24a", "#f7b126"], rail: "#a8690e", art: `
    <path d="M52 0C66 24 38 60 58 92L84 92C64 60 92 24 78 0Z" fill="#fff4d8"/><path d="M84 0C98 24 70 60 90 92L98 92C78 60 106 24 92 0Z" fill="#18a0a4"/>
    <path d="M352 0C366 24 338 60 358 92L372 92C352 60 380 24 366 0Z" fill="#ee5a3a"/>` },
  palm: { base: ["#3cc4b4", "#1f9ea0"], rail: "#0f5a62", art: `
    <g fill="#0f7c80" transform="translate(36 10) scale(.84)"><path d="M300 92C312 60 330 44 352 34C336 32 322 36 312 44C322 28 338 20 356 22C346 12 330 14 318 22C328 8 346 4 360 14C362 4 372 0 384 2C374 8 370 14 368 20C382 14 396 20 404 30C392 26 380 26 370 30C384 36 390 46 390 58C382 46 372 40 362 38C346 48 330 66 324 92Z"/></g>` },
  stripe: { base: ["#fffaf0", "#efe2c8"], rail: "#a48a62", art: `
    <path d="M0 71H420V79H0Z" fill="#ff6a4a"/><path d="M0 81H420V96H0Z" fill="#ffc23a"/><path d="M0 8H420V12H0Z" fill="#1fa0a4"/>` },
};

let n = 0;
/** The board itself: nose to the right ("r") or to the left ("l"). */
export function surfboard(kind: Board, dir: "l" | "r"): SVGSVGElement {
  const b = ART[kind], id = `sb${n++}`;
  return svg(`<svg class="surf" viewBox="0 0 420 96" preserveAspectRatio="none"${dir === "l" ? ' style="transform:scaleX(-1)"' : ""}>
    <defs><clipPath id="${id}c"><path d="${OUT}"/></clipPath>
    <linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${b.base[0]}"/><stop offset="1" stop-color="${b.base[1]}"/></linearGradient>
    <linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".6"/><stop offset=".2" stop-color="#fff" stop-opacity=".16"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset=".78" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#200" stop-opacity=".26"/></linearGradient></defs>
    <path d="M44 74C40 86 30 94 18 96C30 84 28 78 24 70Z" fill="${b.rail}"/>
    <path d="${OUT}" transform="translate(0 7)" fill="${b.rail}"/>
    <g clip-path="url(#${id}c)"><rect width="420" height="96" fill="url(#${id}g)"/>${b.art}
      <path d="M0 44H420" stroke="#5a2a10" stroke-opacity=".22" stroke-width="1.6"/><rect width="420" height="96" fill="url(#${id}s)"/>
      <path d="M30 22C110 8 260 8 350 26" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="3" stroke-linecap="round"/></g>
    <path d="${OUT}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.6" vector-effect="non-scaling-stroke"/>
  </svg>`);
}

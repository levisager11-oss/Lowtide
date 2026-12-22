// Greenery for the hut's signs, drawn in code: palm fronds, monstera leaves and hibiscus flowers.
import { h, svg } from "./dom";

const f1 = (n: number) => n.toFixed(1);

/** A palm frond: a bowed rib with leaflets, tip to the right. */
function frond(i: number, tone: [string, string]): string {
  let back = "", front = "";
  const rib = (t: number) => ({ x: 6 + 186 * t, y: 60 - 74 * t + 78 * t * t });
  for (let k = 0; k < 21; k++) {
    const t = 0.1 + 0.88 * (k / 20), p = rib(t), len = 46 * Math.pow(Math.sin(Math.min(1, t * 1.06 + 0.1) * Math.PI * 0.92), 0.6) + 6;
    for (const s of [-1, 1]) {
      const a = Math.atan2(-74 + 156 * t, 186) + s * (1.12 - t * 0.62), l = len * (0.92 + 0.12 * Math.sin(k * 2.3 + i));
      const ex = p.x + Math.cos(a) * l, ey = p.y + Math.sin(a) * l + 5, mx = p.x + Math.cos(a) * l * 0.45, my = p.y + Math.sin(a) * l * 0.45, nx = -Math.sin(a) * 4.1, ny = Math.cos(a) * 4.1;
      const d = `M${f1(p.x - 2)} ${f1(p.y)}Q${f1(mx + nx)} ${f1(my + ny)} ${f1(ex)} ${f1(ey)}Q${f1(mx - nx)} ${f1(my - ny)} ${f1(p.x + 3)} ${f1(p.y)}Z`;
      if (s < 0) back += d; else front += d;
    }
  }
  return `<svg class="flora" viewBox="0 0 220 130"><path d="${back}" fill="${tone[1]}"/><path d="${front}" fill="${tone[0]}"/><path d="M4 61Q${f1(rib(0.5).x - 10)} ${f1(rib(0.5).y - 16)} 192 64" fill="none" stroke="#c9d86a" stroke-width="2.4" stroke-linecap="round"/></svg>`;
}

/** A monstera leaf, stalk at the left, with its slits and holes. */
const MONSTERA = `<svg class="flora" viewBox="0 0 140 120">
  <path d="M10 62C14 26 44 4 76 6C82 14 72 24 84 25C92 18 88 10 92 9C108 14 118 24 124 34C116 40 100 37 101 46C110 50 122 42 129 46C133 54 134 60 134 64C122 68 104 62 101 70C108 77 122 74 128 82C122 94 114 102 104 108C96 102 100 90 90 88C84 94 90 106 84 114C48 120 14 98 10 62Z" fill="#2f8f3e"/>
  <path d="M10 62C14 26 44 4 76 6C82 14 72 24 84 25C92 18 88 10 92 9C108 14 118 24 124 34C116 40 100 37 101 46C110 50 122 42 129 46C133 54 134 60 134 64C90 58 50 60 10 62Z" fill="#48ad4c"/>
  <g fill="#1f6d33" opacity=".85"><ellipse cx="62" cy="44" rx="6.5" ry="2.8" transform="rotate(-42 62 44)"/><ellipse cx="80" cy="46" rx="5" ry="2.2" transform="rotate(-38 80 46)"/><ellipse cx="60" cy="80" rx="6.5" ry="2.8" transform="rotate(38 60 80)"/><ellipse cx="80" cy="78" rx="5" ry="2.2" transform="rotate(36 80 78)"/></g>
  <g fill="none" stroke="#a9d86a" stroke-width="1.8" stroke-linecap="round"><path d="M0 62C40 58 90 58 126 63" stroke-width="2.6"/><path d="M36 60C46 42 56 26 68 16M58 59C70 44 80 36 94 26M80 59C92 50 100 48 116 50M36 61C46 80 56 96 70 108M58 61C70 76 80 86 92 96M80 61C92 68 100 70 116 76" opacity=".7"/></g>
</svg>`;

const HIBISCUS = (a: string, b: string, c: string) => {
  let p = "";
  for (let k = 0; k < 5; k++) p += `<g transform="rotate(${k * 72} 50 50)"><path d="M50 50C34 40 26 20 38 8C44 3 48 9 50 6C53 9 58 2 64 8C76 20 66 40 50 50Z" fill="${k % 2 ? a : b}"/><path d="M50 48C47 36 45 26 44 16M50 48C51 36 53 26 56 16" stroke="${c}" stroke-width="1.6" fill="none" opacity=".55" stroke-linecap="round"/></g>`;
  let st = "";
  for (let k = 0; k < 7; k++) st += `<circle cx="${f1(66 + k * 2.6)}" cy="${f1(35 - k * 2.5 + (k % 2 ? 2.8 : -2.8))}" r="1.9" fill="#ffe26a"/>`;
  return `<svg class="flora" viewBox="0 0 100 100">${p}<circle cx="50" cy="50" r="9" fill="${c}"/><path d="M50 50Q62 42 82 20" stroke="#ffd84a" stroke-width="3.4" fill="none" stroke-linecap="round"/>${st}</svg>`;
};

const LEAF: [string, string][] = [["#4bb14a", "#2c8640"], ["#7cc24a", "#3f9a44"], ["#2f9a5c", "#1d7048"]];
export type Flora = "frond" | "frond2" | "frond3" | "monstera" | "pink" | "coral" | "sun";

/** One piece of greenery, placed by its class; it sways a little (see title.css). */
export function flora(kind: Flora, cls = ""): HTMLElement {
  const art = kind === "monstera" ? MONSTERA : kind === "pink" ? HIBISCUS("#ff7aa8", "#ff5a90", "#c81e5a") : kind === "coral" ? HIBISCUS("#ff7a52", "#f45a38", "#b0201e") : kind === "sun" ? HIBISCUS("#ffd84a", "#ffc428", "#e0581e")
    : frond(kind.length, LEAF[kind === "frond" ? 0 : kind === "frond2" ? 1 : 2]);
  return h("span.flora-wrap" + (cls ? "." + cls.split(" ").join(".") : ""), { "aria-hidden": "true" }, svg(art));
}

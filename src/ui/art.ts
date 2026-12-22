// Little pictures for the interface: a photo of each beach for its postcard, the crab's shells,
// the bucket upgrades, a crab doodle in chalk.
import type { BeachId, CrabShellId } from "../core/catalog";
import { h, svg } from "./dom";

/** The mean colour of each picture, shown until it is in. */
const TONE: Record<BeachId, string> = {
  dunes: "#8fa3a0", lagoon: "#7fae9a", nordic: "#8a8478", moonlit: "#4f5a80", volcanic: "#6a4650", coral: "#a98f9a", delta: "#b07c50",
};

/** A photo of a beach (for postcards and the shop shelf): cards/<beach>.jpg, 16:9. */
export function beachArt(id: BeachId, cls = ""): HTMLImageElement {
  return h("img.beach-art" + (cls ? "." + cls.split(" ").join(".") : ""), {
    src: `cards/${id}.jpg`, alt: "", width: 720, height: 405, decoding: "async", draggable: "false", style: { background: TONE[id] },
  }) as HTMLImageElement;
}

/** The shells the crab can wear. */
export function crabShellArt(id: CrabShellId, cls = ""): SVGSVGElement {
  const bodies: Record<CrabShellId, string> = {
    spiral: `<path d="M20 44 C6 44 6 22 22 18 C36 14 44 26 40 36 C37 44 26 44 24 36 C22 30 30 28 32 33" fill="#e6b98a" stroke="#7a4f2a" stroke-width="2.2" stroke-linecap="round"/>`,
    striped: `<path d="M10 44 C8 28 18 14 32 16 C44 18 48 32 46 44 Z" fill="#f4ede0" stroke="#5b3d26" stroke-width="2.2"/><path d="M14 30 C22 26 36 26 46 30 M12 38 C22 34 36 34 46 38 M20 20 C26 18 36 18 40 22" stroke="#c8442f" stroke-width="3.4" fill="none"/>`,
    pearly: `<path d="M10 44 C8 26 20 14 30 14 C42 14 50 28 46 44 Z" fill="#e9e3f0" stroke="#6a6280" stroke-width="2.2"/><path d="M18 22 C24 30 26 36 26 44 M30 16 C34 26 36 34 36 44" stroke="#bfb4d6" stroke-width="2" fill="none"/><circle cx="22" cy="24" r="3" fill="#fff" opacity=".9"/>`,
    teacup: `<path d="M8 22 L44 22 C44 36 38 44 26 44 C14 44 8 36 8 22 Z" fill="#f4ede0" stroke="#1f5d66" stroke-width="2.2"/><path d="M44 26 C52 26 52 36 42 37" stroke="#1f5d66" stroke-width="2.4" fill="none"/><path d="M12 28 L40 28" stroke="#8fcfc0" stroke-width="3"/><circle cx="26" cy="34" r="3" fill="#c8442f"/>`,
    tin_can: `<rect x="10" y="16" width="34" height="28" rx="3" fill="#b9c3c6" stroke="#4a5458" stroke-width="2.2"/><rect x="10" y="22" width="34" height="14" fill="#c8442f"/><path d="M14 29 h26" stroke="#f4ede0" stroke-width="2"/><path d="M10 18 h34 M10 42 h34" stroke="#8a9599" stroke-width="1.4"/>`,
    crown: `<path d="M8 44 L10 20 L19 30 L27 14 L35 30 L44 20 L46 44 Z" fill="#f6c445" stroke="#8a6a1a" stroke-width="2.2" stroke-linejoin="round"/><circle cx="27" cy="34" r="3.4" fill="#c8442f"/><circle cx="16" cy="37" r="2.4" fill="#1f5d66"/><circle cx="38" cy="37" r="2.4" fill="#1f5d66"/>`,
  };
  return svg(`<svg class="shell-art ${cls}" viewBox="0 0 56 56">
    <ellipse cx="28" cy="50" rx="20" ry="3" fill="rgba(0,0,0,.2)"/>
    ${bodies[id]}
    <path d="M42 44 l6 4 M44 40 l8 1" stroke="#c8442f" stroke-width="2.4" stroke-linecap="round"/>
    <circle cx="46" cy="34" r="2" fill="#2b1c12"/>
  </svg>`);
}

/** A bigger bucket for the shop. */
export function bucketArt(big: number, cls = ""): SVGSVGElement {
  const w = 18 + big * 6;
  return svg(`<svg class="bucket-art ${cls}" viewBox="0 0 64 64">
    <path d="M${32 - w} 22 Q32 ${-4 - big * 2} ${32 + w} 22" fill="none" stroke="#3b3633" stroke-width="2.4"/>
    <path d="M${32 - w} 20 L${32 + w} 20 L${32 + w - 5} 58 Q32 62 ${32 - w + 5} 58 Z" fill="url(#lt-tin)" stroke="#1f5d66" stroke-width="2"/>
    <path d="M${32 - w + 1} 28 L${32 + w - 1} 28 L${32 + w - 2} 34 L${32 - w + 2} 34 Z" fill="#c8442f"/>
    <ellipse cx="32" cy="20" rx="${w}" ry="3.6" fill="#d9f0ea" stroke="#1f5d66" stroke-width="1.6"/>
    <path d="M${32 - w + 6} 20 Q32 ${12 - big * 2} ${32 + w - 6} 20 Z" fill="#e0b97c" stroke="#a9834b" stroke-width="1"/>
  </svg>`);
}

/** The crab, doodled in chalk. */
export function crabDoodle(cls = ""): SVGSVGElement {
  return svg(`<svg class="crab-doodle ${cls}" viewBox="0 0 64 48">
    <g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M22 34 C14 34 12 22 24 18 C34 15 42 22 40 30"/>
      <path d="M22 30 C20 24 28 21 31 26 C33 30 28 32 27 29"/>
      <path d="M40 30 C42 34 48 35 52 33"/>
      <path d="M44 28 l2 -9 M49 29 l3 -8"/>
      <circle cx="46.5" cy="17.5" r="1.6" fill="currentColor"/><circle cx="52.5" cy="19.5" r="1.6" fill="currentColor"/>
      <path d="M52 33 c6 -2 9 -7 6 -11 c-2 2 -5 3 -6 6"/>
      <path d="M26 36 l-3 6 M32 36 l-1 7 M38 35 l2 6"/>
    </g>
  </svg>`);
}

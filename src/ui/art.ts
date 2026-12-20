// Little paintings for the interface: each beach as a postcard picture, the crab's shells,
// the bucket upgrades, a crab doodle in chalk.
import type { BeachId, CrabShellId } from "../core/catalog";
import { svg } from "./dom";

const BEACH: Record<BeachId, { sky: [string, string, string]; sea: [string, string]; sand: [string, string]; sun: string; extra: string }> = {
  dunes: {
    sky: ["#6fb2c9", "#f4d6a6", "#f7b27a"], sea: ["#2f7f8c", "#5fb3b0"], sand: ["#e9c891", "#c9995e"], sun: "#fff0c0",
    extra: `<path d="M0 78 Q30 64 60 74 T120 70 L120 100 L0 100Z" fill="#e2b676" opacity=".7"/><path d="M14 72 l3 -8 M20 71 l1 -7 M96 70 l2 -8" stroke="#8b7a3a" stroke-width="1.2"/>`,
  },
  lagoon: {
    sky: ["#3ea7d3", "#a6dff0", "#e9f7f3"], sea: ["#12a0ad", "#7fe0d8"], sand: ["#fbf3e2", "#e8dcc0"], sun: "#ffffff",
    extra: `<path d="M98 82 C100 66 99 56 95 46" stroke="#6b4a2b" stroke-width="2.4" fill="none"/>
      <path d="M95 46 C88 40 80 42 76 47 M95 46 C99 38 108 38 112 43 M95 46 C90 36 92 30 97 27 M95 46 C104 44 110 50 111 56 M95 46 C86 48 84 54 85 59" stroke="#2f7a3a" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  },
  nordic: {
    sky: ["#7d8a92", "#aab4b8", "#cfd3d1"], sea: ["#2b4652", "#56707a"], sand: ["#8e8577", "#655d52"], sun: "#e9eeee",
    extra: `<ellipse cx="22" cy="84" rx="9" ry="5" fill="#5b5650"/><ellipse cx="34" cy="87" rx="5" ry="3" fill="#6f6962"/><ellipse cx="96" cy="86" rx="7" ry="4" fill="#4f4a45"/>
      <path d="M0 20 l20 3 M30 14 l26 2 M70 24 l30 -2" stroke="#e9eeee" stroke-width="1" opacity=".6"/>`,
  },
  moonlit: {
    sky: ["#0c1530", "#1d2d55", "#34497a"], sea: ["#0f2c45", "#2b7a95"], sand: ["#8a8ca0", "#565a70"], sun: "#eef2ff",
    extra: `<g fill="#fff"><circle cx="12" cy="10" r=".8"/><circle cx="30" cy="22" r=".6"/><circle cx="54" cy="8" r=".9"/><circle cx="70" cy="18" r=".6"/><circle cx="104" cy="12" r=".7"/><circle cx="44" cy="30" r=".5"/></g>
      <path d="M8 66 q10 -3 20 0 M52 63 q12 -3 24 0" stroke="#7ff3ea" stroke-width="1.4" fill="none" opacity=".8"/>
      <g><path d="M24 86 l0 -12" stroke="#3a2a1a" stroke-width="1.4"/><rect x="21" y="70" width="6" height="7" rx="1" fill="#f6c445"/><circle cx="24" cy="73.5" r="7" fill="#f6c445" opacity=".25"/></g>`,
  },
  volcanic: {
    sky: ["#3a2433", "#b2483a", "#f08a4b"], sea: ["#1f2d34", "#3b5660"], sand: ["#2f2a28", "#151312"], sun: "#ffd08a",
    extra: `<path d="M70 52 L86 30 L92 33 L104 52 Z" fill="#2a1e1e"/><path d="M84 31 q-4 -8 2 -14 q6 -6 2 -12" stroke="#d9cfc5" stroke-width="3" fill="none" opacity=".45" stroke-linecap="round"/>
      <g fill="#fff" opacity=".7"><circle cx="20" cy="88" r=".7"/><circle cx="40" cy="80" r=".6"/><circle cx="66" cy="92" r=".7"/><circle cx="90" cy="84" r=".6"/></g>`,
  },
  coral: {
    sky: ["#4aa6d8", "#bfe4f0", "#f6dbe0"], sea: ["#10a8b2", "#86e6dc"], sand: ["#f8d8d0", "#e8b0a8"], sun: "#fff6f0",
    extra: `<path d="M16 86 c0 -6 -4 -8 -3 -12 M16 86 c1 -5 4 -6 4 -10 M16 86 c-2 -3 -6 -3 -7 -6" stroke="#ff7a9a" stroke-width="2" fill="none" stroke-linecap="round"/>
      <path d="M100 84 l4 -6 l4 6 z" fill="#fff4ec" stroke="#e8a0a0" stroke-width=".8"/><circle cx="60" cy="90" r="2" fill="#ff9ab0"/><circle cx="74" cy="80" r="1.4" fill="#fff"/>
      <path d="M104 80 C106 64 105 55 101 46" stroke="#6b4a2b" stroke-width="2.2" fill="none"/>
      <path d="M101 46 C94 40 86 42 82 47 M101 46 C105 38 114 38 118 43 M101 46 C97 37 99 31 104 28" stroke="#2f7a3a" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  },
  delta: {
    sky: ["#3f8ed0", "#e8d8b4", "#f4c890"], sea: ["#2a8a8a", "#6cc0b0"], sand: ["#e09a66", "#b8643c"], sun: "#fff2d0",
    extra: `<path d="M0 50 L10 40 L24 40 L30 50 Z M86 50 L92 36 L110 36 L116 50 Z" fill="#c0603a"/><path d="M10 40 L24 40 M92 36 L110 36" stroke="#e8a070" stroke-width="1.4"/>
      <path d="M0 74 C24 72 34 80 46 86 C56 92 60 96 62 100 L50 100 C46 94 40 90 30 86 C20 82 10 80 0 80 Z" fill="#4ab0b0"/>
      <path d="M8 76 C24 76 34 82 44 88" stroke="#d8f6f0" stroke-width=".8" fill="none" opacity=".8"/>
      <path d="M96 82 C97 70 96 62 93 54" stroke="#6b4a2b" stroke-width="2.2" fill="none"/><path d="M93 54 C87 49 80 51 77 55 M93 54 C97 47 105 47 108 51 M93 54 C89 46 91 41 95 38" stroke="#5a7a2a" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  },
};

/** A painted picture of a beach (for postcards, the shop shelf, the daily sign). */
export function beachArt(id: BeachId, cls = ""): SVGSVGElement {
  const b = BEACH[id];
  const sunY = id === "moonlit" ? 20 : id === "volcanic" ? 46 : 40;
  const sunR = id === "moonlit" ? 7 : 9;
  return svg(`<svg class="beach-art ${cls}" viewBox="0 0 120 100" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id="sky-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${b.sky[0]}"/><stop offset=".65" stop-color="${b.sky[1]}"/><stop offset="1" stop-color="${b.sky[2]}"/></linearGradient>
      <linearGradient id="sea-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${b.sea[0]}"/><stop offset="1" stop-color="${b.sea[1]}"/></linearGradient>
      <linearGradient id="sand-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${b.sand[1]}"/><stop offset=".25" stop-color="${b.sand[0]}"/><stop offset="1" stop-color="${b.sand[0]}"/></linearGradient>
      <radialGradient id="glow-${id}"><stop offset="0" stop-color="${b.sun}" stop-opacity=".9"/><stop offset="1" stop-color="${b.sun}" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="120" height="56" fill="url(#sky-${id})"/>
    <circle cx="82" cy="${sunY}" r="30" fill="url(#glow-${id})"/>
    <circle cx="82" cy="${sunY}" r="${sunR}" fill="${b.sun}"/>
    ${id === "moonlit" ? `<circle cx="85" cy="${sunY - 2}" r="${sunR}" fill="${b.sky[0]}" opacity=".85"/>` : ""}
    <rect y="52" width="120" height="16" fill="url(#sea-${id})"/>
    <path d="M0 57 q8 -2 16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0" stroke="#fff" stroke-width=".7" fill="none" opacity=".5"/>
    <path d="M0 63 q10 -2 20 0 t20 0 t20 0 t20 0 t20 0 t20 0" stroke="#fff" stroke-width=".8" fill="none" opacity=".45"/>
    <path d="M0 66 Q30 62 60 66 T120 65 L120 100 L0 100 Z" fill="url(#sand-${id})"/>
    <path d="M0 66 Q30 62 60 66 T120 65" stroke="#fff" stroke-width="1.4" fill="none" opacity=".75"/>
    ${b.extra}
  </svg>`);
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

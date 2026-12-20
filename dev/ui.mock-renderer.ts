// A stand-in renderer: a calm painted beach on a 2D canvas behind the interface, placeholder icons,
// and pretend taps on the sand (so the HUD can be driven).
import type { Bus } from "../src/core/bus";
import type { CameraMode, CursorSpec, Quality, Renderer } from "../src/core/contracts";
import { FLAGS, THINGS, type BeachId, type MoldId, type ThingKind } from "../src/core/catalog";

const LOOK: Record<BeachId, { sky: [string, string, string]; sea: [string, string]; wet: string; dry: string; sun: string; night?: boolean }> = {
  dunes: { sky: ["#6fb2c9", "#f4d6a6", "#f7b27a"], sea: ["#2f7f8c", "#5fb3b0"], wet: "#b88d5c", dry: "#e5c38e", sun: "#fff1c2" },
  lagoon: { sky: ["#58b5d8", "#bfe8ef", "#e9f6f2"], sea: ["#1aa1ad", "#7fe0d8"], wet: "#d8cdb4", dry: "#f6efdf", sun: "#ffffff" },
  nordic: { sky: ["#7f8b92", "#b4bcbf", "#cfd3d1"], sea: ["#304b57", "#58717a"], wet: "#5f574e", dry: "#8e8577", sun: "#eef0ec" },
  moonlit: { sky: ["#0d1630", "#1d2d55", "#34497a"], sea: ["#0f2c45", "#2a6a86"], wet: "#4a4f63", dry: "#8a8ca0", sun: "#eef2ff", night: true },
  volcanic: { sky: ["#3a2433", "#b2483a", "#f08a4b"], sea: ["#1f2d34", "#3b5660"], wet: "#1e1b1a", dry: "#3a3533", sun: "#ffd08a" },
  coral: { sky: ["#4aa6d8", "#bfe4f0", "#f6dbe0"], sea: ["#10a8b2", "#86e6dc"], wet: "#b07470", dry: "#f6d2c8", sun: "#fff6f0" },
  delta: { sky: ["#3f8ed0", "#e8d8b4", "#f4c890"], sea: ["#2a8a8a", "#6cc0b0"], wet: "#80402a", dry: "#e8a070", sun: "#fff2d0" },
};

export function createMockRenderer(canvas: HTMLCanvasElement, bus: Bus): Renderer & { inputOn: boolean } {
  let beach: BeachId = "dunes";
  let input = true;
  let tod: number | null = null;
  const ctx = canvas.getContext("2d")!;
  const cache = new Map<string, string>();

  const draw = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth, h = window.innerHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const L = LOOK[beach];
    const horizon = h * 0.38;
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, L.sky[0]); sky.addColorStop(0.65, L.sky[1]); sky.addColorStop(1, L.sky[2]);
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, horizon);
    const sx = w * (tod === null ? 0.68 : 0.1 + tod * 0.8), sy = horizon - 30 - (tod === null ? 20 : Math.sin(tod * Math.PI) * 140);
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 160);
    glow.addColorStop(0, L.sun); glow.addColorStop(0.15, L.sun + "cc"); glow.addColorStop(1, "transparent");
    ctx.fillStyle = glow; ctx.fillRect(0, 0, w, horizon);
    ctx.fillStyle = L.sun; ctx.beginPath(); ctx.arc(sx, sy, 22, 0, 7); ctx.fill();
    if (L.night) for (let i = 0; i < 80; i++) { ctx.fillStyle = `rgba(255,255,255,${(i * 37 % 10) / 14})`; ctx.fillRect((i * 997) % w, (i * 613) % horizon, 1.5, 1.5); }
    const sea = ctx.createLinearGradient(0, horizon, 0, h * 0.58);
    sea.addColorStop(0, L.sea[0]); sea.addColorStop(1, L.sea[1]);
    ctx.fillStyle = sea; ctx.fillRect(0, horizon, w, h * 0.22);
    ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = 1.2;
    for (let i = 0; i < 9; i++) {
      const y = horizon + 8 + i * i * 2.4;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 12) ctx.lineTo(x, y + Math.sin(x * 0.03 + i) * (1 + i * 0.4));
      ctx.stroke();
    }
    const sandTop = h * 0.56;
    const wet = ctx.createLinearGradient(0, sandTop, 0, h * 0.7);
    wet.addColorStop(0, L.wet); wet.addColorStop(1, L.dry);
    ctx.fillStyle = wet;
    ctx.beginPath(); ctx.moveTo(0, sandTop);
    for (let x = 0; x <= w; x += 10) ctx.lineTo(x, sandTop + Math.sin(x * 0.012) * 6);
    ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.75)";
    ctx.beginPath(); ctx.moveTo(0, sandTop);
    for (let x = 0; x <= w; x += 10) ctx.lineTo(x, sandTop + Math.sin(x * 0.012) * 6 - 2 + Math.sin(x * 0.07) * 2);
    for (let x = w; x >= 0; x -= 10) ctx.lineTo(x, sandTop + Math.sin(x * 0.012) * 6 + 3);
    ctx.fill();
    // A castle in the middle of the plot.
    const cx = w * 0.5, base = h * 0.74, s = Math.min(w, h) / 700;
    ctx.fillStyle = "rgba(0,0,0,.18)";
    ctx.beginPath(); ctx.ellipse(cx + 30 * s, base + 6 * s, 190 * s, 26 * s, 0, 0, 7); ctx.fill();
    const castle = L.night ? "#9a9cb0" : beach === "volcanic" ? "#4a4542" : beach === "nordic" ? "#9a907f" : "#d9b47c";
    ctx.fillStyle = castle;
    const tower = (x: number, tw: number, th: number) => {
      ctx.fillRect(cx + x * s, base - th * s, tw * s, th * s);
      for (let k = 0; k < 3; k++) ctx.fillRect(cx + (x + k * tw / 3) * s, base - (th + 10) * s, tw / 3 * 0.65 * s, 11 * s);
      ctx.fillStyle = "rgba(0,0,0,.14)"; ctx.fillRect(cx + (x + tw * 0.62) * s, base - th * s, tw * 0.38 * s, th * s); ctx.fillStyle = castle;
    };
    ctx.fillRect(cx - 140 * s, base - 50 * s, 280 * s, 50 * s);
    tower(-160, 56, 110); tower(-30, 64, 170); tower(110, 56, 120);
    ctx.fillStyle = "rgba(60,40,20,.55)";
    ctx.beginPath(); ctx.arc(cx + 2 * s, base - 14 * s, 14 * s, Math.PI, 0); ctx.fill(); ctx.fillRect(cx - 12 * s, base - 14 * s, 28 * s, 14 * s);
    ctx.strokeStyle = "#4a3020"; ctx.lineWidth = 3 * s;
    ctx.beginPath(); ctx.moveTo(cx + 2 * s, base - 180 * s); ctx.lineTo(cx + 2 * s, base - 250 * s); ctx.stroke();
    ctx.fillStyle = "#c8442f"; ctx.beginPath(); ctx.moveTo(cx + 3 * s, base - 250 * s); ctx.lineTo(cx + 50 * s, base - 236 * s); ctx.lineTo(cx + 3 * s, base - 222 * s); ctx.fill();
    // Moat.
    ctx.strokeStyle = L.sea[1]; ctx.lineWidth = 14 * s; ctx.globalAlpha = 0.8;
    ctx.beginPath(); ctx.ellipse(cx, base + 2 * s, 220 * s, 40 * s, 0, 0.1, Math.PI - 0.1); ctx.stroke();
    ctx.globalAlpha = 1;
  };

  draw();
  window.addEventListener("resize", draw);
  let downAt = { x: 0, y: 0, t: 0 };
  canvas.addEventListener("pointerdown", (e) => { downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  canvas.addEventListener("pointerup", (e) => {
    if (!input) { console.warn("[mock renderer] tap ignored: input is off"); return; }
    if (Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 8) return;
    const w = window.innerWidth, h = window.innerHeight;
    const x = (e.clientX - w / 2) / 60, z = (e.clientY - h * 0.6) / 25;
    bus.emit("input:tap", { x, y: 0.2, z, thing: null });
  });

  const icon = (key: string, size: number, paintFn: (g: CanvasRenderingContext2D, s: number) => void): Promise<string> => {
    const k = key + "@" + size;
    const hit = cache.get(k);
    if (hit) return Promise.resolve(hit);
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const g = c.getContext("2d")!;
    paintFn(g, size);
    const url = c.toDataURL();
    cache.set(k, url);
    return new Promise((r) => setTimeout(() => r(url), 30 + Math.random() * 120));
  };
  const hue = (s: string) => { let x = 0; for (const ch of s) x = (x * 31 + ch.charCodeAt(0)) % 360; return x; };

  const r: Renderer & { inputOn: boolean } = {
    quality: "high" as Quality,
    get inputOn() { return input; },
    setQuality() {},
    setBeach(b) { beach = b; draw(); },
    setTimeOfDay(t) { tod = t; draw(); },
    setCameraMode(m: CameraMode) { console.info("[mock renderer] camera", m); },
    focus() {},
    setCursor(_c: CursorSpec) {},
    setInput(on) { input = on; },
    shake() {},
    project(x, y, z) { return { x: window.innerWidth / 2 + x * 60, y: window.innerHeight * 0.6 + z * 25 - y * 60, visible: true }; },
    frame() {},
    resize() { draw(); },
    capture(w, h, type = "image/jpeg", q = 0.85) {
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      c.getContext("2d")!.drawImage(canvas, 0, 0, w, h);
      return new Promise((res) => c.toBlob((b) => res(b!), type, q));
    },
    thingIcon(kind: ThingKind, variant = 0, size = 96) {
      return icon(`t:${kind}:${variant}`, size, (g, s) => {
        if (kind === "flag") {
          const cols = ["#c8442f", "#1f5d66", "#222", "#f6c445", "#8fcfc0", "#f28c28", "#c8442f", "#111", "#7b5bd6", "#c8442f"];
          g.strokeStyle = "#4a3020"; g.lineWidth = s * 0.05;
          g.beginPath(); g.moveTo(s * 0.3, s * 0.92); g.lineTo(s * 0.3, s * 0.1); g.stroke();
          g.fillStyle = cols[variant % cols.length];
          g.beginPath(); g.moveTo(s * 0.32, s * 0.12); g.lineTo(s * 0.85, s * 0.26); g.lineTo(s * 0.32, s * 0.44); g.fill();
          if (FLAGS[variant] === "stripes") { g.fillStyle = "#f4ede0"; g.fillRect(s * 0.32, s * 0.22, s * 0.4, s * 0.06); }
          return;
        }
        const def = THINGS[kind] as { treasure?: { rarity: string } };
        const hh = hue(kind);
        const grad = g.createRadialGradient(s * 0.4, s * 0.35, s * 0.05, s * 0.5, s * 0.5, s * 0.45);
        grad.addColorStop(0, `hsl(${hh} 70% 85%)`); grad.addColorStop(1, `hsl(${hh} 55% ${def.treasure ? 42 : 50}%)`);
        g.fillStyle = "rgba(0,0,0,.18)"; g.beginPath(); g.ellipse(s * 0.52, s * 0.84, s * 0.34, s * 0.08, 0, 0, 7); g.fill();
        g.fillStyle = grad;
        g.beginPath();
        const pts = 7 + (hh % 5);
        for (let i = 0; i <= pts * 2; i++) {
          const a = (i / (pts * 2)) * Math.PI * 2, rr = s * (i % 2 ? 0.36 : 0.3 + ((hh >> i) % 3) * 0.02);
          g.lineTo(s * 0.5 + Math.cos(a) * rr, s * 0.5 + Math.sin(a) * rr * 0.86);
        }
        g.fill();
        g.fillStyle = "rgba(255,255,255,.5)"; g.beginPath(); g.ellipse(s * 0.4, s * 0.36, s * 0.08, s * 0.05, -0.5, 0, 7); g.fill();
      });
    },
    moldIcon(mold: MoldId, size = 96) {
      return icon(`m:${mold}`, size, (g, s) => {
        g.fillStyle = "rgba(0,0,0,.18)"; g.beginPath(); g.ellipse(s * 0.5, s * 0.86, s * 0.36, s * 0.07, 0, 0, 7); g.fill();
        const grad = g.createLinearGradient(0, 0, s, 0);
        grad.addColorStop(0, "#f0d39c"); grad.addColorStop(0.6, "#d2a86a"); grad.addColorStop(1, "#a97f48");
        g.fillStyle = grad;
        const k = mold.length % 4;
        if (mold === "spire" || mold === "pyramid") { g.beginPath(); g.moveTo(s * 0.5, s * 0.1); g.lineTo(s * 0.82, s * 0.86); g.lineTo(s * 0.18, s * 0.86); g.fill(); }
        else if (mold === "dome" || mold === "shell" || mold === "turtle") { g.beginPath(); g.ellipse(s * 0.5, s * 0.86, s * 0.34, s * 0.4, 0, Math.PI, 0); g.fill(); }
        else {
          const tw = s * (0.4 + k * 0.08), th = s * (0.45 + (mold === "keep" ? 0.15 : 0));
          g.fillRect(s * 0.5 - tw / 2, s * 0.86 - th, tw, th);
          for (let i = 0; i < 3; i++) g.fillRect(s * 0.5 - tw / 2 + i * tw / 2.5, s * 0.86 - th - s * 0.08, tw / 5, s * 0.09);
        }
        if (mold === "door" || mold === "window") { g.fillStyle = "#5a3d26"; g.beginPath(); g.arc(s * 0.5, s * 0.66, s * 0.1, Math.PI, 0); g.fill(); g.fillRect(s * 0.4, s * 0.66, s * 0.2, s * 0.2); }
      });
    },
    setCrab() {},
    dispose() {},
  };
  return r;
}

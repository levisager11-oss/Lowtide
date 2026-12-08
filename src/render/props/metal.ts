// Metal finds: a bottle cap, coins, a compass, the golden whistle, a silver spoon, a pocket watch,
// a viking brooch and the ember crown. Faces and reliefs are drawn on small canvases.
import * as THREE from "three";
import {
  Builder, box, canvasTex, cone, curve, cyl, extrude, glintSprite, lathe, material, mix, noise3, paint, planarUV,
  rgb, sat, shade, sphere, speckle, sstep, texMat, tf, torus, tube, warp, glowing, jitter,
} from "./kit";

type Model = (variant: number) => THREE.Object3D;

/** A flat disc facing up with a texture on it (coin faces, dials). */
function face(r: number, segs = 40): THREE.BufferGeometry {
  const g = new THREE.CircleGeometry(r, segs);
  tf(g, [0, 0, 0], [-Math.PI / 2, 0, 0]);
  return planarUV(g, r * 2);
}

/** A coin relief: drawn grey (light is raised), used as colour and as bump. */
function reliefTex(name: string, draw: (c: CanvasRenderingContext2D, s: number) => void): THREE.CanvasTexture {
  return canvasTex(name, 256, 256, (c, w) => {
    c.fillStyle = "#9a9a9a"; c.fillRect(0, 0, w, w);
    c.save(); c.translate(w / 2, w / 2);
    // Rim and ring of beads.
    c.strokeStyle = "#e8e8e8"; c.lineWidth = 10; c.beginPath(); c.arc(0, 0, w / 2 - 6, 0, Math.PI * 2); c.stroke();
    c.fillStyle = "#e0e0e0";
    for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2; c.beginPath(); c.arc(Math.cos(a) * (w / 2 - 20), Math.sin(a) * (w / 2 - 20), 3, 0, Math.PI * 2); c.fill(); }
    draw(c, w);
    c.restore();
    speckle(c, w, w, 0.25, 17);
  }, false);
}

function coin(name: string, tint: number, rough: number, R: number, T: number, relief: THREE.CanvasTexture, wobble: number): THREE.Group {
  const b = new Builder();
  const m = texMat(name, { color: tint, map: relief, bumpMap: relief, bumpScale: 1.2, metalness: 1, roughness: rough, env: 1.3 });
  const top = face(R);
  // Struck by hand: the outline is not quite round.
  warp(top, (v) => { const a = Math.atan2(v.z, v.x); const k = 1 + wobble * (noise3(Math.cos(a) * 2, Math.sin(a) * 2, 0, 5) - 0.5); v.x *= k; v.z *= k; v.y = T; });
  b.add(top, m);
  const edge = lathe([[0.0001, 0], [R * 0.98, 0], [R, T * 0.3], [R, T * 0.8], [R * 0.98, T]], 40);
  warp(edge, (v) => { const a = Math.atan2(v.z, v.x); const k = 1 + wobble * (noise3(Math.cos(a) * 2, Math.sin(a) * 2, 0, 5) - 0.5); v.x *= k; v.z *= k; });
  b.add(edge, "metal", tint);
  return b.done(name);
}

const oldCoin: Model = () => {
  const relief = reliefTex("coin-old", (c, w) => {
    // A king's head in profile with a laurel, and lettering round the edge.
    c.fillStyle = "#dcdcdc";
    c.beginPath(); c.ellipse(4, -6, 42, 50, 0.1, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.moveTo(-12, 30); c.lineTo(28, 30); c.lineTo(36, 78); c.lineTo(-30, 78); c.fill();
    c.beginPath(); c.moveTo(42, -6); c.lineTo(56, 6); c.lineTo(44, 12); c.fill(); // nose
    c.fillStyle = "#7a7a7a"; c.beginPath(); c.arc(22, -14, 5, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "#f2f2f2"; c.lineWidth = 4;
    for (let i = 0; i < 7; i++) { c.beginPath(); c.ellipse(-24 + i * 6, -44 + i * 3, 10, 4, -0.8, 0, Math.PI * 2); c.stroke(); }
    c.font = "bold 22px serif"; c.fillStyle = "#e6e6e6"; c.textAlign = "center";
    const text = "GEORGIVS · REX · 1716 · ";
    for (let i = 0; i < text.length; i++) {
      const a = -Math.PI * 0.95 + (i / text.length) * Math.PI * 1.9;
      c.save(); c.rotate(a + Math.PI / 2); c.fillText(text[i], 0, -w / 2 + 50); c.restore();
    }
  });
  return coin("old_coin", 0xb7b2a6, 0.45, 0.026, 0.0035, relief, 0.04);
};

const goldDoubloon: Model = () => {
  const relief = reliefTex("coin-doubloon", (c) => {
    // The Jerusalem cross with a small cross in each corner.
    c.fillStyle = "#e6e6e6";
    const bar = (x: number, y: number, w: number, h: number) => c.fillRect(x - w / 2, y - h / 2, w, h);
    bar(0, 0, 22, 150); bar(0, 0, 150, 22);
    for (const [x, y] of [[-75, 0], [75, 0], [0, -75], [0, 75]]) bar(x, y, x ? 14 : 50, x ? 50 : 14);
    for (const [x, y] of [[-42, -42], [42, -42], [-42, 42], [42, 42]]) { bar(x, y, 8, 28); bar(x, y, 28, 8); }
  });
  const grp = coin("gold_doubloon", 0xf2c14e, 0.28, 0.03, 0.004, relief, 0.16);
  const s = glintSprite();
  s.position.set(0.01, 0.012, -0.006);
  grp.add(s);
  grp.userData.legendary = true;
  return grp;
};

const bottleCap: Model = () => {
  const b = new Builder();
  const R = 0.0145;
  const skirt = lathe([[R * 0.92, 0.0062], [R, 0.0056], [R * 1.03, 0.003], [R * 1.05, 0]], 63);
  warp(skirt, (v) => { const a = Math.atan2(v.z, v.x); const k = 1 + 0.045 * (1 - v.y / 0.0062) * Math.cos(a * 21); v.x *= k; v.z *= k; });
  b.add(skirt, "metal", 0xb31f24);
  const tex = canvasTex("cap", 128, 128, (c, w) => {
    c.fillStyle = "#b31f24"; c.fillRect(0, 0, w, w);
    c.strokeStyle = "#f4ede0"; c.lineWidth = 6; c.beginPath(); c.arc(w / 2, w / 2, w * 0.36, 0, Math.PI * 2); c.stroke();
    c.fillStyle = "#f4ede0"; c.beginPath();
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 12 : 30; c.lineTo(w / 2 + Math.cos(a) * r, w / 2 + Math.sin(a) * r); }
    c.fill();
    speckle(c, w, w, 0.2, 2);
  });
  const top = face(R * 0.9, 32);
  tf(top, [0, 0.0062, 0]);
  b.add(top, texMat("cap", { map: tex, metalness: 0.6, roughness: 0.35, env: 1 }));
  return b.done("bottle_cap");
};

const compass: Model = () => {
  const b = new Builder();
  const R = 0.038;
  const brass = 0xc99a46;
  b.add(lathe([[0.0001, 0], [R * 0.92, 0], [R, 0.004], [R, 0.014], [R * 0.93, 0.017], [R * 0.88, 0.012], [0.0001, 0.012]], 40), "metal", brass);
  const tex = canvasTex("compass", 256, 256, (c, w) => {
    c.fillStyle = "#efe3c6"; c.fillRect(0, 0, w, w);
    speckle(c, w, w, 0.12, 4);
    c.translate(w / 2, w / 2);
    c.strokeStyle = "#3b2e22";
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2, l = i % 9 === 0 ? 16 : 8;
      c.lineWidth = i % 9 === 0 ? 2 : 1;
      c.beginPath(); c.moveTo(Math.cos(a) * (110 - l), Math.sin(a) * (110 - l)); c.lineTo(Math.cos(a) * 110, Math.sin(a) * 110); c.stroke();
    }
    // The rose: eight points, alternating dark and light.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 48 : 82;
      for (const s of [-1, 1]) {
        c.fillStyle = (s > 0) !== (i % 2 === 1) ? "#2f3d4a" : "#b8a27a";
        c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * r, Math.sin(a) * r); c.lineTo(Math.cos(a + s * 0.38) * 18, Math.sin(a + s * 0.38) * 18); c.fill();
      }
    }
    c.font = "bold 26px serif"; c.textAlign = "center"; c.textBaseline = "middle";
    ["N", "E", "S", "W"].forEach((L, i) => {
      const a = (i / 4) * Math.PI * 2 - Math.PI / 2;
      c.fillStyle = L === "N" ? "#b3261e" : "#2f2a24";
      c.fillText(L, Math.cos(a) * 92, Math.sin(a) * 92);
    });
  });
  const dial = face(R * 0.88);
  tf(dial, [0, 0.0122, 0]);
  b.add(dial, texMat("compass", { map: tex, roughness: 0.7 }));
  // The needle, red to the north.
  const needle = (len: number, hex: number, dir: number) => {
    const s = new THREE.Shape([new THREE.Vector2(0, 0.0025), new THREE.Vector2(dir * len, 0), new THREE.Vector2(0, -0.0025)]);
    return tf(extrude(s, 0.0012, 0, 1), [0, 0.0145, 0], [Math.PI / 2, 0, 0]);
  };
  const ng = needle(0.027, 0, -1);
  tf(ng, [0, 0, 0], [0, Math.PI / 2 - 0.35, 0]);
  b.add(ng, "metal", 0xb3261e);
  const sg = needle(0.027, 0, 1);
  tf(sg, [0, 0, 0], [0, Math.PI / 2 - 0.35, 0]);
  b.add(sg, "metal", 0x2c3440);
  b.add(tf(cyl(0.0025, 0.0025, 0.004, 8), [0, 0.0145, 0]), "metal", brass);
  // Glass over it and the ring to hang it by.
  const dome = new THREE.SphereGeometry(R * 0.9, 28, 8, 0, Math.PI * 2, 0, 0.42);
  warp(dome, (v) => { v.y = 0.012 + (v.y - R * 0.9 * Math.cos(0.42)) * 0.9; });
  b.add(dome, "glass", 0xdfeef2);
  b.add(tf(cyl(0.004, 0.004, 0.008, 10), [0, 0.009, -R - 0.002], [Math.PI / 2, 0, 0]), "metal", brass);
  b.add(tf(torus(0.008, 0.0018, 6, 18), [0, 0.009, -R - 0.012], [Math.PI / 2, 0, 0]), "metal", brass);
  return b.done("compass");
};

const goldenWhistle: Model = () => {
  const b = new Builder();
  const gold = 0xf0bf45;
  // A bosun's call: the slender pipe, the round buoy at its end, and the keel below.
  const gun = tube(curve([[-0.045, 0.018, 0], [-0.015, 0.016, 0], [0.012, 0.014, 0], [0.028, 0.02, 0]]), 26, 10, (t) => 0.0035 + 0.0035 * t);
  b.add(gun, "metal", gold);
  b.add(tf(sphere(0.012, 18, 12), [0.034, 0.016, 0]), "metal", gold);
  b.add(tf(cyl(0.0042, 0.0042, 0.0035, 10), [0.034, 0.028, 0]), "metal", 0x6e4c12);
  const keel = new THREE.Shape([new THREE.Vector2(-0.03, 0.004), new THREE.Vector2(0.03, 0.004), new THREE.Vector2(0.026, 0.0), new THREE.Vector2(-0.01, -0.006)]);
  b.add(tf(extrude(keel, 0.0018, 0.0005, 1), [0, 0.008, 0]), "metal", gold);
  b.add(tf(torus(0.0055, 0.0012, 6, 16), [-0.008, 0.002, 0], [0, 0, 0]), "metal", gold);
  b.add(tf(sphere(0.0028, 8, 6), [-0.047, 0.018, 0]), "metal", gold);
  const grp = b.done("golden_whistle");
  const s = glintSprite();
  s.position.set(0.03, 0.03, 0.006);
  grp.add(s);
  grp.userData.legendary = true;
  return grp;
};

const silverSpoon: Model = () => {
  const b = new Builder();
  const silver = 0xd6d9dd;
  // The bowl: a shallow oval dish, solid, dipped in the middle.
  const bowl = sphere(1, 24, 12);
  warp(bowl, (v) => {
    const r2 = v.x * v.x + v.z * v.z;
    v.y = v.y > 0 ? 0.25 - 0.15 * (1 - r2) : v.y * 0.35;
    v.x *= 0.026; v.z *= 0.018; v.y = (v.y + 0.35) * 0.012;
  });
  tf(bowl, [0.045, 0, 0]);
  b.add(bowl, "metal", silver);
  const handle = tube(curve([[0.02, 0.007, 0], [-0.01, 0.011, 0], [-0.06, 0.01, 0], [-0.09, 0.006, 0]]), 30, 10, (t) => 0.0032 + 0.0045 * Math.pow(t, 3));
  warp(handle, (v) => { v.y = 0.008 + (v.y - 0.008) * 0.4; });
  b.add(handle, "metal", silver);
  // A little shell on the end of the handle and a tarnish line.
  b.add(tf(sphere(0.007, 12, 8), [-0.092, 0.006, 0], [0, 0, 0], [1, 0.35, 1.1]), "metal", silver);
  return b.done("silver_spoon");
};

const pocketWatch: Model = () => {
  const b = new Builder();
  const R = 0.032;
  const silver = 0xd3d5d8;
  b.add(lathe([[0.0001, 0], [R * 0.85, 0], [R, 0.005], [R, 0.011], [R * 0.95, 0.014], [R * 0.9, 0.0125], [0.0001, 0.0125]], 40), "metal", silver);
  const tex = canvasTex("watch", 256, 256, (c, w) => {
    c.fillStyle = "#f6f1e6"; c.fillRect(0, 0, w, w);
    c.translate(w / 2, w / 2);
    c.fillStyle = "#1e1e24"; c.font = "bold 24px serif"; c.textAlign = "center"; c.textBaseline = "middle";
    const nums = ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
    nums.forEach((t, i) => { const a = (i / 12) * Math.PI * 2 - Math.PI / 2; c.fillText(t, Math.cos(a) * 92, Math.sin(a) * 92); });
    for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2; c.fillRect(Math.cos(a) * 114 - 1, Math.sin(a) * 114 - 1, i % 5 ? 2 : 4, i % 5 ? 2 : 4); }
    // Hands at ten past ten, and the small seconds dial.
    c.strokeStyle = "#1e1e24"; c.lineCap = "round";
    c.lineWidth = 6; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(-2.6) * 55, Math.sin(-2.6) * 55); c.stroke();
    c.lineWidth = 4; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(-0.53) * 80, Math.sin(-0.53) * 80); c.stroke();
    c.lineWidth = 1.5; c.beginPath(); c.arc(0, 50, 18, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(0, 50); c.lineTo(10, 40); c.stroke();
    c.fillStyle = "#1e1e24"; c.beginPath(); c.arc(0, 0, 6, 0, Math.PI * 2); c.fill();
  });
  const dial = face(R * 0.88);
  tf(dial, [0, 0.0127, 0]);
  b.add(dial, texMat("watch", { map: tex, roughness: 0.4, clearcoat: 1 }));
  const glass = new THREE.SphereGeometry(R * 0.9, 28, 6, 0, Math.PI * 2, 0, 0.35);
  warp(glass, (v) => { v.y = 0.0128 + (v.y - R * 0.9 * Math.cos(0.35)) * 0.8; });
  b.add(glass, "glass", 0xeef4f6);
  // Crown and bow at twelve, and a short chain.
  b.add(tf(cyl(0.0035, 0.0035, 0.006, 10), [0, 0.0075, -R - 0.003], [Math.PI / 2, 0, 0]), "metal", silver);
  b.add(tf(cyl(0.0045, 0.0045, 0.003, 12), [0, 0.0075, -R - 0.007], [Math.PI / 2, 0, 0]), "metal", silver);
  b.add(tf(torus(0.0075, 0.0015, 6, 18), [0, 0.0075, -R - 0.016], [Math.PI / 2, 0, 0]), "metal", silver);
  for (let i = 0; i < 6; i++) {
    b.add(tf(torus(0.0035, 0.0009, 4, 10), [Math.sin(i * 0.5) * 0.008, 0.002, -R - 0.026 - i * 0.0055], [Math.PI / 2, i % 2 ? Math.PI / 2 : 0, 0]), "metal", silver);
  }
  return b.done("pocket_watch");
};

const vikingBrooch: Model = () => {
  const b = new Builder();
  const gilt = rgb(0xe2b84f), silver = rgb(0xcfd1d4);
  // A penannular brooch: an open ring with knobbed ends and a long pin across it.
  const ring = torus(0.032, 0.0042, 10, 48, Math.PI * 1.75);
  tf(ring, [0, 0.0045, 0], [Math.PI / 2, 0, Math.PI * 0.625]);
  b.add(paint(ring, (x, y, z) => mix(silver, gilt, sat(Math.sin(Math.atan2(z, x) * 14) * 0.5 + 0.5) * 0.6)), "metal");
  for (const a of [Math.PI * 0.5 + Math.PI * 0.125 + 0.05, Math.PI * 0.5 - Math.PI * 0.125 - 0.05]) {
    const x = Math.cos(a) * 0.032, z = Math.sin(a) * 0.032;
    const term = tf(sphere(0.0085, 14, 10), [x, 0.005, z], [0, 0, 0], [1, 0.55, 1]);
    b.add(paint(term, (px, py, pz) => mix(gilt, silver, sstep(0.6, 0.65, noise3(px * 500, py * 500, pz * 500)))), "metal");
    // A tiny red glass inlay in each end.
    b.add(tf(sphere(0.0032, 8, 6), [x, 0.0088, z], [0, 0, 0], [1, 0.5, 1]), "glaze", 0xb3261e);
  }
  const pin = tube(curve([[0, 0.006, -0.036], [0.002, 0.008, 0], [0.0, 0.006, 0.045]]), 20, 6, (t) => 0.0024 * (1 - t * 0.85));
  b.add(pin, "metal", 0xcfd1d4);
  b.add(tf(torus(0.004, 0.0016, 6, 12), [0, 0.005, -0.032], [0, Math.PI / 2, 0]), "metal", 0xcfd1d4);
  const grp = b.done("viking_brooch");
  const s = glintSprite();
  s.position.set(-0.02, 0.014, 0.01);
  grp.add(s);
  grp.userData.legendary = true;
  return grp;
};

const emberCrown: Model = () => {
  const b = new Builder();
  const R = 0.046, H = 0.026;
  const metal = 0xb98a3a;
  // The band, slightly flared, with five points ending in small balls.
  b.add(lathe([[R, 0], [R + 0.003, 0.002], [R + 0.004, H - 0.002], [R + 0.006, H], [R + 0.002, H + 0.001], [R - 0.002, H], [R - 0.003, 0.002], [R - 0.001, 0]], 40), "metal", metal);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const pt = new THREE.Shape([new THREE.Vector2(-0.016, 0), new THREE.Vector2(0.016, 0), new THREE.Vector2(0.002, 0.03), new THREE.Vector2(-0.002, 0.03)]);
    const g = extrude(pt, 0.003, 0.001, 1);
    tf(g, [Math.cos(a) * (R + 0.003), H - 0.002, Math.sin(a) * (R + 0.003)], [0, -a + Math.PI / 2, 0]);
    b.add(g, "metal", metal);
    b.add(tf(sphere(0.0045, 10, 8), [Math.cos(a) * (R + 0.003), H + 0.031, Math.sin(a) * (R + 0.003)]), "metal", 0xf0c04e);
  }
  // Ember stones that glow from inside.
  const ember = glowing("ember", 0xff3a0a, 1.8, 0.3);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5 + 0.1) * Math.PI * 2;
    const g = jitter(sphere(0.0065, 10, 8), 0.0008, 300, i);
    tf(g, [Math.cos(a) * (R + 0.005), H * 0.5, Math.sin(a) * (R + 0.005)], [0, -a, 0], [0.6, 1, 1]);
    b.add(paint(g, (x, y, z) => mix(rgb(0xff5a1f), rgb(0xa1150a), noise3(x * 500, y * 500, z * 500))), ember);
  }
  const grp = b.done("ember_crown");
  const s = glintSprite("glint", 0xffb070);
  s.position.set(0.03, 0.06, 0.02);
  grp.add(s);
  grp.userData.legendary = true;
  return grp;
};

export const METAL_MODELS = {
  bottle_cap: bottleCap, old_coin: oldCoin, gold_doubloon: goldDoubloon, compass, golden_whistle: goldenWhistle,
  silver_spoon: silverSpoon, pocket_watch: pocketWatch, viking_brooch: vikingBrooch, ember_crown: emberCrown,
} satisfies Record<string, Model>;

void box; void cone; void material; void sat; void shade;

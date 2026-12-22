// The things of the two beaches added in 2.0. Coral Cove: coral bits, sea urchins and its eight
// treasures (rose scallop, coral bead, sea bean, turret shell, mermaid's purse, abalone, coral
// comb, golden seahorse). The Desert Delta: reeds, cacti, clay pots and its eight treasures (pot
// shard, flint, river snail, clay whistle, copper ring, turquoise, sun disc, golden scarab).
// Built at life size like every model (instances are scaled by TOY), origin at the foot, y up.
import * as THREE from "three";
import {
  Builder, cone, curve, cyl, extrude, fbm3, fitTo, ico, jitter, lathe, mix, noise3, paint, rgb, sat, shade, shellSurface,
  sphere, sstep, surface, tf, torus, tube, warp,
  smoothNormals,
} from "./kit";

type Model = (variant: number) => THREE.Object3D;
const rand = (seed: number) => { let s = seed * 9301 + 49297; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---- Coral Cove: decorations ------------------------------------------------------------------

/** A handful of broken coral twigs lying on the sand. Variants: pink, white, orange. */
const coralBits: Model = (variant) => {
  const b = new Builder();
  const r = rand(11 + variant * 7);
  const pal = [[0xff7a9a, 0xffc8d4], [0xf4ece4, 0xffffff], [0xff8a50, 0xffd0a0]][variant % 3].map(rgb);
  for (let i = 0; i < 6; i++) {
    const a = r() * Math.PI * 2, d = i === 0 ? 0 : 0.02 + r() * 0.045;
    const cx = Math.cos(a) * d, cz = Math.sin(a) * d;
    const len = 0.022 + r() * 0.03, rad = 0.0028 + r() * 0.0022;
    const dir = r() * Math.PI * 2;
    const ex = cx + Math.cos(dir) * len, ez = cz + Math.sin(dir) * len;
    const mx = (cx + ex) / 2 + (r() - 0.5) * 0.01, mz = (cz + ez) / 2 + (r() - 0.5) * 0.01;
    const g = tube(curve([[cx, rad, cz], [mx, rad * 1.6, mz], [ex, rad, ez]]), 6, 6, (t) => rad * (1 - 0.3 * t));
    b.add(paint(g, (x, y, z) => mix(pal[0], pal[1], sat(0.25 + 0.5 * noise3(x * 400, y * 400, z * 400)))), "matte");
    // A side branch on some.
    if (r() < 0.6) {
      const sd = dir + (r() < 0.5 ? 0.9 : -0.9);
      const sx = mx + Math.cos(sd) * len * 0.5, sz = mz + Math.sin(sd) * len * 0.5;
      b.add(paint(tube(curve([[mx, rad * 1.4, mz], [sx, rad * 2.2, sz]]), 4, 5, (t) => rad * 0.7 * (1 - 0.3 * t)), () => pal[1]), "matte");
    }
  }
  return b.done("coral_bits");
};

/** A sea urchin: variant 0 a dark spiny one, variant 1 a pale shell with rows of dots. */
const urchin: Model = (variant) => {
  const b = new Builder();
  const R = 0.026;
  const g = sphere(R, 24, 16);
  warp(g, (v) => { v.y *= 0.62; if (v.y < -R * 0.3) v.y = -R * 0.3; });
  tf(g, [0, R * 0.3, 0]);
  if (variant % 2 === 0) {
    const body = rgb(0x4a2050), tip = rgb(0x9a5ab0);
    b.add(paint(g, (x, y, z) => mix(body, tip, noise3(x * 300, y * 300, z * 300) * 0.4)), "satin");
    const r = rand(5);
    for (let i = 0; i < 70; i++) {
      // Spines all over the upper half, pointing out.
      const u = r() * Math.PI * 2, w = Math.acos(1 - r() * 1.1);
      const n = V(Math.sin(w) * Math.cos(u), Math.cos(w), Math.sin(w) * Math.sin(u));
      const base = V(n.x * R * 0.92, n.y * R * 0.62 + R * 0.3, n.z * R * 0.92);
      const len = 0.016 + r() * 0.012;
      const sp = cone(0.0016, len, 4);
      sp.translate(0, len / 2, 0);
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), n);
      sp.applyQuaternion(q);
      sp.translate(base.x, base.y, base.z);
      b.add(paint(sp, (_x, y) => mix(body, tip, sat((y - R * 0.3) / 0.03))), "satin");
    }
  } else {
    // The bare shell: rose with ten rows of white dots running from the top down.
    const rose = rgb(0xe8a0b0), green = rgb(0xb0c098), dot = rgb(0xfff8f4);
    b.add(paint(g, (x, y, z) => {
      const a = Math.atan2(z, x);
      const row = Math.abs(Math.sin(a * 5));
      let c = mix(rose, green, sat(fbm3(x * 200, y * 200, z * 200) - 0.3) * 0.5);
      if (row < 0.3 && Math.abs(Math.sin(y * 1400)) > 0.55) c = dot;
      return c;
    }), "satin");
  }
  return b.done("urchin");
};

// ---- Coral Cove: treasures --------------------------------------------------------------------

/** A ribbed fan valve (scallop-like), hinge at -z, at life size about r across. */
function fanShell(r: number, ribs: number, cup: number): THREE.BufferGeometry {
  return surface(36, 14, (u, v) => {
    const a = (u - 0.5) * 2.1;
    const rr = r * (0.12 + 0.88 * v);
    const rib = Math.pow(Math.abs(Math.cos(a * ribs * 0.5 * Math.PI / 1.05)), 0.7) * 0.0025 * v;
    const x = Math.sin(a) * rr, z = Math.cos(a) * rr - r * 0.45;
    const y = cup * (1 - (rr / r) * (rr / r)) * 0.9 + rib + 0.002;
    return [x, y, z];
  });
}

const roseScallop: Model = () => {
  const b = new Builder();
  const g = fanShell(0.058, 13, 0.014);
  const deep = rgb(0xe8607a), pale = rgb(0xffd8de);
  paint(g, (x, _y, z) => {
    const r = Math.hypot(x, z + 0.026) / 0.058;
    const band = Math.sin(r * 22 + noise3(x * 50, 0, z * 50));
    return mix(deep, pale, sat(0.3 + 0.4 * band) * 0.8 + sat(1 - r * 2.5) * 0.4);
  });
  b.add(g, "gloss");
  return b.done("rose_scallop");
};

const coralBead: Model = () => {
  const b = new Builder();
  const g = jitter(sphere(0.012, 20, 14), 0.0004, 80, 3);
  warp(g, (v) => { v.y *= 0.9; });
  tf(g, [0, 0.011, 0]);
  b.add(paint(g, (x, y, z) => mix(rgb(0xff5a6a), rgb(0xff9aa0), noise3(x * 200, y * 200, z * 200) * 0.5)), "glaze");
  // The bit of old cord still through it.
  const cord = tube(curve([[-0.03, 0.002, 0.004], [-0.012, 0.011, 0], [0.012, 0.011, 0], [0.026, 0.002, -0.008]]), 16, 5, () => 0.0012);
  b.add(cord, "cloth", 0x8a6a4a);
  return b.done("coral_bead");
};

const seaBean: Model = () => {
  const b = new Builder();
  const g = sphere(0.03, 28, 16);
  warp(g, (v) => { v.x *= 1; v.y *= 0.36; v.z *= 0.92; });
  tf(g, [0, 0.011, 0]);
  const brown = rgb(0x6a3a22), dark = rgb(0x2a160e), shine = rgb(0x9a5a34);
  b.add(paint(g, (x, y, z) => {
    // The dark band round the rim where it was joined to its pod.
    const rim = sstep(0.004, 0.0, Math.abs(y - 0.011)) * sstep(0.02, 0.028, Math.hypot(x, z));
    return mix(mix(brown, shine, noise3(x * 120, y * 120, z * 120) * 0.5), dark, rim);
  }), "glaze");
  return b.done("sea_bean");
};

const turretShell: Model = () => {
  const b = new Builder();
  const g = shellSurface({ turns: 7.5, growth: 1.32, coil: 1.05, drop: 2.6, squash: 0.85 });
  // Lie it on its side, its point out along -x.
  g.rotateZ(Math.PI / 2 - 0.12);
  fitTo(g, 0.08);
  const cream = rgb(0xfff0e4), rose = rgb(0xe88a90), brown = rgb(0xb06a50);
  paint(g, (x, y, z) => {
    const band = Math.sin(x * 420);
    return mix(mix(cream, rose, sstep(0.2, 0.7, band)), brown, sstep(0.75, 0.95, noise3(x * 200, y * 200, z * 200)) * 0.4);
  });
  b.add(g, "gloss");
  return b.done("turret_shell");
};

const mermaidPurse: Model = () => {
  const b = new Builder();
  const g = sphere(1, 24, 12);
  warp(g, (v) => { v.x *= 0.03; v.z *= 0.019; v.y *= 0.0045; });
  tf(g, [0, 0.004, 0]);
  const body = rgb(0x2a2018), edge = rgb(0x5a4a2a);
  b.add(paint(g, (x, _y, z) => mix(body, edge, sat(Math.hypot(x / 0.03, z / 0.019) - 0.6) + noise3(x * 300, 0, z * 300) * 0.2)), "gloss");
  // A curly tendril from each corner.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const pts: [number, number, number][] = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8, a = t * 4.5;
      pts.push([sx * (0.026 + t * 0.022 + Math.sin(a) * 0.006 * t), 0.004 + t * 0.002, sz * (0.012 + Math.cos(a) * 0.008 * t)]);
    }
    b.add(tube(curve(pts), 20, 5, (t) => 0.0016 * (1 - 0.7 * t)), "gloss", 0x3a2c1c);
  }
  return b.done("mermaid_purse");
};

const abalone: Model = () => {
  const b = new Builder();
  // An ear: a low dome over an oval, the spire to one side, a row of holes along the edge.
  const g = surface(36, 18, (u, v) => {
    const a = u * Math.PI * 2;
    const r = v;
    const x = Math.cos(a) * r * 0.06, z = Math.sin(a) * r * 0.042;
    const y = 0.018 * (1 - r * r) * (1 + 0.25 * Math.cos(a)) + 0.0015;
    return [x, y, z];
  });
  const r = rand(3);
  const holes: [number, number][] = [];
  for (let i = 0; i < 6; i++) { const a = -0.6 + i * 0.28; holes.push([Math.cos(a) * 0.045, Math.sin(a) * 0.03 + 0.008]); }
  void r;
  const out = rgb(0x8a6a5a), green = rgb(0x5ab0a0), pink = rgb(0xe090c0), blue = rgb(0x6090e0);
  paint(g, (x, y, z) => {
    for (const [hx, hz] of holes) if (Math.hypot(x - hx, z - hz) < 0.0032) return rgb(0x1a1410);
    // Worn through to the mother-of-pearl in swirls.
    const s = Math.sin((Math.hypot(x + 0.03, z) * 300) + noise3(x * 80, y * 80, z * 80) * 3);
    const nacre = mix(mix(green, pink, sat(s * 0.5 + 0.5)), blue, sat(noise3(x * 150, 0, z * 150)));
    return mix(out, nacre, 0.35 + 0.65 * sstep(-0.2, 0.6, fbm3(x * 90, y * 90, z * 90)));
  });
  b.add(g, "pearl");
  return b.done("abalone");
};

const coralComb: Model = () => {
  const b = new Builder();
  const s = new THREE.Shape();
  // A rounded back and a row of teeth.
  s.moveTo(-0.045, 0);
  for (let i = 0; i < 13; i++) {
    const x = -0.045 + i * 0.0072;
    s.lineTo(x, -0.026); s.lineTo(x + 0.004, -0.026); s.lineTo(x + 0.004, 0);
  }
  s.lineTo(0.045, 0.004);
  s.quadraticCurveTo(0.03, 0.022, 0, 0.024);
  s.quadraticCurveTo(-0.03, 0.022, -0.045, 0.004);
  s.lineTo(-0.045, 0);
  const g = extrude(s, 0.004, 0.0008, 6);
  g.rotateX(-Math.PI / 2);
  tf(g, [0, 0.0028, 0.01]);
  const coral = rgb(0xf07a7a), pale = rgb(0xffc8b8), gold = rgb(0xf6c445);
  paint(g, (x, y, z) => {
    // Little gold studs along the back.
    for (let i = -3; i <= 3; i++) if (Math.hypot(x - i * 0.011, z + 0.006) < 0.0025 && y > 0.004) return gold;
    return mix(coral, pale, noise3(x * 300, y * 300, z * 300) * 0.5);
  });
  b.add(g, "glaze");
  return b.done("coral_comb");
};

const goldenSeahorse: Model = () => {
  const b = new Builder();
  // Lying on its side: head, a bent neck, a round belly and a tail curled into a spiral.
  const pts: [number, number, number][] = [[0.02, 0.008, -0.04], [0.008, 0.008, -0.026], [0.012, 0.008, -0.006], [0.006, 0.008, 0.014], [-0.006, 0.008, 0.026]];
  for (let i = 0; i <= 10; i++) {
    const a = i * 0.55, rr = 0.014 * (1 - i / 13);
    pts.push([-0.012 + Math.cos(a + 1.6) * rr, 0.008, 0.032 + Math.sin(a + 1.6) * rr]);
  }
  const body = tube(curve(pts), 60, 10, (t) => {
    if (t < 0.08) return 0.0085;                                               // the head
    if (t < 0.16) return 0.0085 - 0.0025 * Math.sin((t - 0.08) / 0.08 * Math.PI / 2); // the neck
    if (t < 0.42) return 0.006 + 0.0055 * Math.sin((t - 0.16) / 0.26 * Math.PI);    // the belly
    return Math.max(0.0012, 0.006 * (1 - (t - 0.42) / 0.6));                       // the tail
  });
  warp(body, (v) => { v.y = 0.008 + (v.y - 0.008) * 0.6; });
  // Ridges round the body.
  warp(body, (v) => { const k = 1 + 0.05 * Math.sin(v.z * 700); v.x = v.x * k; });
  b.add(body, "metal", 0xe0aa38);
  // The snout and a little crest.
  const snout = cyl(0.0025, 0.0035, 0.018, 8);
  snout.rotateZ(Math.PI / 2); snout.rotateY(-0.5);
  tf(snout, [0.03, 0.008, -0.045]);
  b.add(snout, "metal", 0xe0aa38);
  const crest = cone(0.004, 0.008, 6);
  tf(crest, [0.012, 0.012, -0.044], [0, 0, 0.6]);
  b.add(crest, "metal", 0xf2c04a);
  const eye = sphere(0.0022, 8, 6);
  tf(eye, [0.022, 0.012, -0.039]);
  b.add(eye, "glaze", 0x1a2a6a);
  return b.done("golden_seahorse");
};

// ---- The Desert Delta: decorations ------------------------------------------------------------

/** A clump of reeds with a few brown seed heads. Variants: green, dry gold, tall and dark. */
const reeds: Model = (variant) => {
  const b = new Builder();
  const r = rand(21 + variant * 5);
  const leaf = [0x6a8a3a, 0xb8a050, 0x4a6a32][variant % 3];
  const tipC = [0xc0c878, 0xe8d490, 0x8aa05a][variant % 3];
  const tall = variant % 3 === 2 ? 1.2 : 1;
  for (let i = 0; i < 11; i++) {
    const a = r() * Math.PI * 2, d = r() * 0.03;
    const h = (0.2 + r() * 0.14) * tall;
    const lean = (r() - 0.5) * 0.06;
    const bx = Math.cos(a) * d, bz = Math.sin(a) * d;
    const g = tube(curve([[bx, 0, bz], [bx + lean * 0.3, h * 0.5, bz], [bx + lean, h, bz + lean * 0.3]]), 8, 4, (t) => 0.0024 * (1 - 0.85 * t));
    b.add(paint(g, (_x, y) => mix(rgb(leaf), rgb(tipC), sat(y / h))), "matte");
  }
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + r(), d = 0.012;
    const h = (0.26 + r() * 0.08) * tall;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    b.add(tube(curve([[x, 0, z], [x * 1.4, h, z * 1.4]]), 4, 4, () => 0.0014), "matte", leaf);
    const head = cyl(0.0055, 0.0055, 0.04, 8);
    tf(head, [x * 1.4, h - 0.03, z * 1.4]);
    b.add(head, "matte", 0x6a3a1e);
  }
  return b.done("reeds");
};

/** A profile with its corners rounded: the same points, joined by a smooth curve. */
function rounded(p: [number, number][], n: number): [number, number][] {
  return new THREE.SplineCurve(p.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(n).map((v) => [Math.max(v.x, 1e-4), v.y]);
}

/** A small cactus: a ribbed column with arms. Variants: two arms, one arm, a flowering barrel. */
const cactus: Model = (variant) => {
  const b = new Builder();
  const green = rgb(0x6fae58), dark = rgb(0x2a6238), spine = rgb(0xfff6dc);
  /** Tufts of spines along the ribs of a column (or an arm: `at`). */
  const spines = (r: number, y0: number, y1: number, step: number, at: [number, number] = [0, 0], ribs = 8) => {
    for (let k = 0; k < ribs; k++) for (let y = y0 + (k % 2) * step * 0.5; y < y1; y += step) {
      const a = (k / ribs) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
      for (const [t, u] of [[0.5, 0.35], [-0.5, 0.2], [0, 0.7]]) {
        const g = cone(0.0006, 0.007, 3); g.translate(0, 0.0035, 0);
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x - z * t, u - 0.3, z + x * t).normalize()));
        g.translate(at[0] + x * r * 1.06, y, at[1] + z * r * 1.06);
        b.add(g, "satin", 0xfff6dc);
      }
    }
  };
  const bloom = (x: number, y: number, z: number, s: number, hex: number) => {
    for (let ring = 0; ring < 2; ring++) for (let k = 0; k < 7; k++) {
      const a = ((k + ring * 0.5) / 7) * Math.PI * 2, g = sphere(1, 6, 4);
      tf(g, [0, 0, 0], [0, 0, 0], [s * 0.3, s * 0.72, s * 0.1]); g.translate(0, s * 0.62, 0); g.rotateX(ring ? 0.45 : 0.95); g.rotateY(a); g.translate(x, y, z);
      b.add(paint(g, (_px, py) => mix(rgb(hex), [1, 0.9, 0.8], sat((py - y) / (s * 1.4)) * 0.35)), "satin");
    }
    b.add(tf(sphere(s * 0.22, 6, 4), [x, y + s * 0.3, z]), "satin", 0xffe27a);
  };
  const ribbed = (g: THREE.BufferGeometry) => {
    warp(g, (v) => { const a = Math.atan2(v.z, v.x); const k = 1 + 0.08 * Math.cos(a * 8); v.x *= k; v.z *= k; });
    return paint(g, (x, y, z) => {
      const a = Math.atan2(z, x);
      let c = mix(dark, green, sat(Math.cos(a * 8) * 0.5 + 0.5));
      if (Math.cos(a * 8) > 0.9 && Math.sin(y * 900) > 0.8) c = spine;
      return c;
    });
  };
  const column = (r0: number, h: number) => lathe(rounded([[r0 * 0.9, 0], [r0, h * 0.1], [r0 * 1.04, h * 0.5], [r0, h * 0.85], [r0 * 0.8, h * 0.95], [r0 * 0.4, h * 0.99], [0.0001, h]], 18), 64);
  if (variant % 3 === 2) {
    // A round barrel with a crown of flowers.
    const g = smoothNormals(ribbed(lathe(rounded([[0.03, 0], [0.042, 0.02], [0.044, 0.05], [0.036, 0.08], [0.018, 0.094], [0.0001, 0.096]], 16), 64)));
    b.add(g, "satin");
    spines(0.043, 0.02, 0.075, 0.014);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      bloom(Math.cos(a) * 0.016, 0.092, Math.sin(a) * 0.016, 0.014, i % 2 ? 0xff4f86 : 0xffc22e);
    }
    return b.done("cactus");
  }
  b.add(smoothNormals(ribbed(column(0.024, 0.31))), "satin");
  spines(0.024, 0.02, 0.3, 0.026);
  bloom(0, 0.306, 0, 0.018, 0xff4f86);
  const arms = variant % 3 === 0 ? [1, -1] : [1];
  for (const s of arms) {
    const h0 = s > 0 ? 0.11 : 0.15, up = s > 0 ? 0.09 : 0.07;
    const arm = tube(curve([[0, h0, 0], [s * 0.04, h0 + 0.01, 0], [s * 0.05, h0 + 0.03, 0], [s * 0.05, h0 + up, 0]]), 14, 12, () => 0.014);
    b.add(paint(arm, (x, y, z) => mix(dark, green, sat(fbm3(x * 90, y * 20, z * 90, 2, 3) * 1.5))), "satin");
    const cap = sphere(0.014, 14, 8);
    tf(cap, [s * 0.05, h0 + up, 0]);
    b.add(paint(cap, () => green), "satin");
    spines(0.014, h0 + 0.035, h0 + up, 0.018, [s * 0.05, 0], 6);
    bloom(s * 0.05, h0 + up + 0.012, 0, 0.012, 0xffc22e);
  }
  return b.done("cactus");
};

/** A terracotta pot. Variants: a round water jar, a tall amphora on its side, a painted bowl. */
const clayPot: Model = (variant) => {
  const b = new Builder();
  const terra = rgb(0xc8643a), pale = rgb(0xe8a070), ink = rgb(0x2a1a14), cream = rgb(0xf4e4c8);
  const band = (g: THREE.BufferGeometry, y0: number, y1: number) => paint(g, (x, y, z) => {
    let c = mix(terra, pale, noise3(x * 150, y * 150, z * 150) * 0.4);
    if (y > y0 && y < y1) c = Math.sin(Math.atan2(z, x) * 12) > 0 ? ink : cream;
    return c;
  });
  if (variant % 3 === 1) {
    const g = lathe(rounded([[0.0001, 0], [0.012, 0.004], [0.04, 0.05], [0.046, 0.09], [0.036, 0.13], [0.014, 0.15], [0.016, 0.17], [0.018, 0.172], [0.015, 0.172]], 36), 36);
    band(g, 0.1, 0.11);
    g.rotateZ(Math.PI / 2 - 0.1);
    tf(g, [0.08, 0.046, 0]);
    b.add(g, "matte");
    for (const s of [-1, 1]) {
      const h = torus(0.012, 0.0028, 6, 12, Math.PI);
      h.rotateY(Math.PI / 2);
      tf(h, [-0.06, 0.046 + s * 0.022, 0]);
      b.add(paint(h, () => terra), "matte");
    }
    return b.done("clay_pot");
  }
  if (variant % 3 === 2) {
    const g = lathe(rounded([[0.0001, 0], [0.03, 0.004], [0.052, 0.022], [0.06, 0.044], [0.056, 0.047], [0.05, 0.03], [0.03, 0.014], [0.0001, 0.011]], 32), 40);
    b.add(band(g, 0.028, 0.036), "glaze");
    return b.done("clay_pot");
  }
  const g = lathe(rounded([[0.0001, 0], [0.03, 0.003], [0.05, 0.04], [0.052, 0.07], [0.04, 0.11], [0.022, 0.13], [0.024, 0.15], [0.028, 0.153], [0.024, 0.153], [0.018, 0.13]], 40), 40);
  b.add(band(g, 0.075, 0.09), "matte");
  return b.done("clay_pot");
};

// ---- The Desert Delta: treasures --------------------------------------------------------------

const potShard: Model = () => {
  const b = new Builder();
  // A curved piece of a jar's wall, lying hollow side down, with the jar's black painted bands.
  const g = surface(14, 8, (u, v) => {
    const a = -0.65 + u * 1.3, R = 0.05;
    const edge = 0.004 * Math.sin(u * 9.1 + v * 4.3);
    return [Math.sin(a) * R, Math.cos(a) * R - R * 0.82 + 0.002, -0.026 + v * 0.05 + edge];
  });
  const terra = rgb(0xc8643a), ink = rgb(0x24160f), pale = rgb(0xe0a078);
  b.add(paint(g, (x, y, z) => {
    let c = mix(terra, pale, noise3(x * 200, y * 200, z * 200) * 0.5);
    if (Math.abs(z - 0.006) < 0.004) c = ink;
    if (Math.abs(z + 0.008) < 0.0015) c = ink;
    return c;
  }), "satin");
  return b.done("pot_shard");
};

const flint: Model = () => {
  const b = new Builder();
  const g = ico(1, 1);
  jitter(g, 0.2, 1.4, 17);
  warp(g, (v) => { v.x *= 0.034; v.y *= 0.014; v.z *= 0.024; });
  tf(g, [0, 0.012, 0]);
  const dark = rgb(0x3a3a40), grey = rgb(0x6a6870), cortex = rgb(0xe8dcc4);
  b.add(paint(g, (x, y, z) => {
    let c = mix(dark, grey, sat(noise3(x * 200, y * 200, z * 200)));
    if (x < -0.018 && y > 0.008) c = cortex;
    return c;
  }), "facetGloss");
  return b.done("flint");
};

const riverSnail: Model = () => {
  const b = new Builder();
  const g = shellSurface({ turns: 3.4, growth: 2.4, coil: 1.05, drop: 1.2, squash: 1 });
  fitTo(g, 0.034);
  const tan = rgb(0xc8a070), brown = rgb(0x5a3a22);
  paint(g, (x, y, z) => mix(tan, brown, sstep(0.3, 0.6, Math.sin(Math.atan2(z, x) * 3 + y * 600))));
  b.add(g, "gloss");
  return b.done("river_snail");
};

const clayWhistle: Model = () => {
  const b = new Builder();
  const terra = rgb(0xd0784a), dot = rgb(0xf4e4c8), ink = rgb(0x2a1a14);
  const body = sphere(0.022, 20, 14);
  warp(body, (v) => { v.x *= 1.35; v.y *= 0.9; });
  tf(body, [0, 0.02, 0]);
  b.add(paint(body, (x, y, z) => (Math.sin(x * 500) * Math.sin(z * 500) > 0.85 && y > 0.022 ? dot : mix(terra, shade(terra, 1.15), noise3(x * 200, y * 200, z * 200) * 0.4))), "matte");
  const head = sphere(0.012, 14, 10);
  tf(head, [0.03, 0.036, 0]);
  b.add(paint(head, () => terra), "matte");
  const beak = cone(0.004, 0.012, 6);
  beak.rotateZ(-Math.PI / 2);
  tf(beak, [0.045, 0.036, 0]);
  b.add(beak, "matte", 0xe8a040);
  const tail = cone(0.009, 0.026, 8);
  tail.rotateZ(Math.PI / 2 + 0.5);
  tf(tail, [-0.036, 0.03, 0]);
  b.add(paint(tail, () => terra), "matte");
  for (const s of [-1, 1]) { const e = sphere(0.0018, 6, 4); tf(e, [0.036, 0.04, s * 0.008]); b.add(e, "matte", 0x1a1410); }
  // The finger holes.
  const hole = cyl(0.0035, 0.0035, 0.002, 10);
  tf(hole, [0, 0.0395, 0]);
  b.add(paint(hole, () => ink), "matte");
  return b.done("clay_whistle");
};

const copperRing: Model = () => {
  const b = new Builder();
  const g = torus(0.012, 0.0028, 8, 28);
  g.rotateX(Math.PI / 2);
  tf(g, [0, 0.0028, 0]);
  const copper = rgb(0xc8703a), verd = rgb(0x5ab0a0);
  b.add(paint(g, (x, y, z) => mix(copper, verd, sstep(0.55, 0.8, noise3(x * 300, y * 300, z * 300)))), "metalWorn");
  return b.done("copper_ring");
};

const turquoise: Model = () => {
  const b = new Builder();
  const g = ico(1, 7);
  jitter(g, 0.18, 1.6, 9);
  jitter(g, 0.05, 5, 3, false);
  warp(g, (v) => { v.x *= 0.026; v.y *= 0.018; v.z *= 0.022; if (v.y < -0.008) v.y = -0.008; });
  tf(g, [0, 0.008, 0]);
  const blue = rgb(0x3ac0b8), sky = rgb(0x7ae0d0), vein = rgb(0x3a2a20);
  b.add(paint(g, (x, y, z) => {
    const v = Math.abs(fbm3(x * 120, y * 120, z * 120, 3, 4) - 0.5);
    return v < 0.035 ? vein : mix(blue, sky, noise3(x * 300, y * 300, z * 300) * 0.6);
  }), "satin");
  return b.done("turquoise");
};

const sunDisc: Model = () => {
  const b = new Builder();
  const disc = cyl(0.026, 0.026, 0.003, 32);
  tf(disc, [0, 0.0015, 0]);
  const gold = rgb(0xf0b840), deep = rgb(0xb07a20);
  b.add(paint(disc, (x, y, z) => {
    const r = Math.hypot(x, z);
    // An engraved ring and a face: two eyes and a smile.
    if (y > 0.0025 && (Math.abs(r - 0.019) < 0.0012 || Math.hypot(x - 0.006, z + 0.005) < 0.0022 || Math.hypot(x + 0.006, z + 0.005) < 0.0022 || (Math.abs(r - 0.009) < 0.001 && z > 0.002))) return deep;
    return gold;
  }), "metal");
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const ray = new THREE.Shape([new THREE.Vector2(-0.004, 0), new THREE.Vector2(0.004, 0), new THREE.Vector2(0, i % 2 ? 0.012 : 0.018)]);
    const g = extrude(ray, 0.0024, 0, 2);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0.0012, -0.025);
    g.rotateY(a);
    b.add(g, "metal", 0xf0b840);
  }
  return b.done("sun_disc");
};

const goldScarab: Model = () => {
  const b = new Builder();
  const gold = 0xe8b040;
  const shell = sphere(0.02, 24, 14);
  warp(shell, (v) => { v.x *= 0.85; v.z *= 1.25; v.y *= 0.55; if (v.y < 0) v.y *= 0.2; });
  tf(shell, [0, 0.004, 0.004]);
  // The line between the wing cases, and a blue inlay.
  b.add(paint(shell, (x, y, z) => (Math.abs(x) < 0.0012 && z > -0.006 ? rgb(0x8a5a10) : z < -0.012 && y > 0.008 ? rgb(0x2a5ab0) : rgb(gold))), "metal");
  const head = sphere(0.009, 14, 10);
  warp(head, (v) => { v.y *= 0.6; v.z *= 0.9; });
  tf(head, [0, 0.005, -0.026]);
  b.add(head, "metal", gold);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    const z = -0.01 + i * 0.012;
    const leg = tube(curve([[s * 0.014, 0.004, z], [s * 0.024, 0.004, z + (i - 1) * 0.004], [s * 0.028, 0.001, z + (i - 1) * 0.008]]), 6, 4, () => 0.0011);
    b.add(leg, "metal", gold);
  }
  return b.done("gold_scarab");
};

export const BEACH2_MODELS: Record<string, Model> = {
  coral_bits: coralBits, urchin, reeds, cactus, clay_pot: clayPot,
  rose_scallop: roseScallop, coral_bead: coralBead, sea_bean: seaBean, turret_shell: turretShell,
  mermaid_purse: mermaidPurse, abalone, coral_comb: coralComb, golden_seahorse: goldenSeahorse,
  pot_shard: potShard, flint, river_snail: riverSnail, clay_whistle: clayWhistle, copper_ring: copperRing,
  turquoise, sun_disc: sunDisc, gold_scarab: goldScarab,
};

/** Looks per kind (variants beyond repeat). */
export const BEACH2_LOOKS = { coral_bits: 3, urchin: 2, reeds: 3, cactus: 3, clay_pot: 3 } as const;

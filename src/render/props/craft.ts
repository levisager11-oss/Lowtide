// Wood, paper, rope, feathers and things people made by hand: driftwood, a plank, the chest,
// a paper boat, a carved fish, a coconut, a rope knot, seaweed, a gull feather, a clay figure,
// a tin soldier and a music box.
import * as THREE from "three";
import {
  Builder, box, canvasTex, cone, curve, cyl, extrude, fbm3, fitTo, jitter, lathe, mix, noise3, paint, rgb,
  sat, shade, sphere, speckle, sstep, surface, texMat, tf, torus, tube, warp, norm,
} from "./kit";

type Model = (variant: number) => THREE.Object3D;
const rand = (seed: number) => { let s = seed * 9301 + 49297; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };

/** Grain along x for wood: light and dark streaks. */
function grain(lo: number, hi: number, freq = 120, seed = 0) {
  const a = rgb(lo), b = rgb(hi);
  return (x: number, y: number, z: number) => {
    const n = fbm3(x * 6, y * freq, z * freq, 3, seed);
    return mix(a, b, sat(Math.sin(n * 18) * 0.5 + 0.5));
  };
}

const driftwood: Model = (variant) => {
  const b = new Builder();
  const r = rand(11 + variant);
  const pts: [number, number, number][] = [];
  for (let i = 0; i <= 5; i++) {
    const t = i / 5;
    pts.push([-0.29 + t * 0.58, 0.04 + Math.sin(t * 3 + variant) * 0.012, Math.sin(t * 2.4 + variant * 1.3) * 0.06]);
  }
  const main = tube(curve(pts), 40, 10, (t) => 0.035 * (1 - 0.55 * t) * (1 + 0.15 * Math.sin(t * 19 + variant)));
  jitter(main, 0.006, 30, variant + 2);
  const silver = grain(0x9c9488, 0xd5cec1, 140, variant);
  b.add(paint(main, (x, y, z) => shade(silver(x, y, z), 0.85 + 0.2 * sstep(0.02, 0.07, y))), "wood");
  // A broken-off side branch and a knot.
  const side = tube(curve([[-0.05, 0.05, 0.02], [0.02, 0.07, 0.09], [0.06, 0.06, 0.15]]), 12, 7, (t) => 0.017 * (1 - 0.6 * t));
  b.add(paint(side, (x, y, z) => silver(x, y, z)), "wood");
  b.add(tf(sphere(0.012, 8, 6), [0.08, 0.065, pts[3][2] + 0.02], [0, 0, 0], [1, 0.6, 1]), "wood", 0x6f6457);
  const grp = b.done("driftwood");
  void r;
  return grp;
};

const plank: Model = () => {
  const b = new Builder();
  const g = norm(new THREE.BoxGeometry(0.74, 0.03, 0.15, 24, 1, 4));
  // Warped and worn at the ends.
  warp(g, (v) => { v.y += Math.pow(Math.abs(v.x) / 0.37, 2) * 0.012 + Math.sin(v.x * 9) * 0.002; if (Math.abs(v.x) > 0.34) v.z *= 0.96; });
  const wood = grain(0x8b6c4a, 0xb5976f, 90, 4);
  const paintCol = rgb(0x5aa39a), paintEdge = rgb(0xe9e0cc);
  b.add(paint(g, (x, y, z) => {
    let c = wood(x, y, z);
    // Peeling seafoam paint on the top.
    const keep = fbm3(x * 9, 0, z * 14, 4, 7);
    if (y > 0.01 && keep > 0.5) c = keep < 0.515 ? paintEdge : shade(paintCol, 0.9 + 0.2 * noise3(x * 80, y, z * 80));
    return c;
  }), "wood");
  tf(g, [0, 0.03, 0]);
  // Two rusty nails and a cross-batten underneath that holds it up a little.
  for (const x of [-0.3, 0.3]) b.add(tf(cyl(0.006, 0.006, 0.004, 8), [x, 0.048, 0.03]), "metalWorn", 0x7a4b2c);
  b.add(paint(tf(box(0.05, 0.03, 0.17), [0.18, 0.015, 0]), grain(0x6d5238, 0x8f6f4d, 80, 2)), "wood");
  return b.done("plank");
};

const chest: Model = () => {
  const b = new Builder();
  const W = 0.3, D = 0.2, H = 0.11;
  const wood = grain(0x6b4429, 0x8f5f38, 60, 9);
  const body = norm(new THREE.BoxGeometry(W, H, D, 6, 3, 4));
  tf(body, [0, H / 2, 0]);
  b.add(paint(body, (x, y, z) => shade(wood(x, y, z), Math.abs(Math.sin(y * 85)) < 0.12 ? 0.6 : 1)), "wood");
  // The rounded lid: half a cylinder along x.
  const lid = norm(new THREE.CylinderGeometry(D / 2, D / 2, W, 20, 1, false, 0, Math.PI));
  tf(lid, [0, H, 0], [0, 0, Math.PI / 2]);
  warp(lid, (v) => { v.y = H + (v.y - H) * 0.7; });
  b.add(paint(lid, (x, y, z) => shade(wood(z, y, x), Math.abs(Math.sin(Math.atan2(y - H, z) * 4)) < 0.1 ? 0.6 : 1)), "wood");
  // Iron bands and a brass lock.
  const iron = 0x3a3634;
  for (const x of [-W * 0.36, W * 0.36]) {
    b.add(tf(box(0.022, H + 0.004, D + 0.006), [x, H / 2, 0]), "metalWorn", iron);
    const band = norm(new THREE.CylinderGeometry(D / 2 + 0.003, D / 2 + 0.003, 0.022, 20, 1, true, 0, Math.PI));
    tf(band, [x, H, 0], [0, 0, Math.PI / 2]);
    warp(band, (v) => { v.y = H + (v.y - H) * 0.7; });
    b.add(band, "metalWorn", iron);
  }
  b.add(tf(box(W + 0.006, 0.014, D + 0.006), [0, H - 0.004, 0]), "metalWorn", iron);
  b.add(tf(box(0.04, 0.05, 0.012), [0, H - 0.01, D / 2 + 0.006]), "metal", 0xc99a3c);
  b.add(tf(cyl(0.005, 0.005, 0.014, 8), [0, H - 0.016, D / 2 + 0.012], [Math.PI / 2, 0, 0]), "matte", 0x1a1410);
  // Rivets.
  for (const x of [-W * 0.36, W * 0.36]) for (const y of [0.02, H - 0.02]) for (const z of [-1, 1]) {
    b.add(tf(sphere(0.004, 6, 4), [x, y, z * (D / 2 + 0.004)]), "metal", 0x55504b);
  }
  return b.done("chest");
};

const paperBoat: Model = () => {
  const b = new Builder();
  // Folded paper: a hull of two slanted sides, two end gussets, and the sail fold in the middle.
  const L = 0.075, Wd = 0.03, Hh = 0.03;
  const tri = (pts: number[][]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts.flat(), 3));
    g.computeVertexNormals();
    return norm(g);
  };
  const quad = (a: number[], b2: number[], c: number[], d: number[]) => tri([a, b2, c, a, c, d]);
  const paper = 0xf4efe3;
  const hull: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    hull.push(quad([-L * 0.62, 0.003, 0], [L * 0.62, 0.003, 0], [L, Hh * 0.7, s * Wd], [-L, Hh * 0.7, s * Wd]));
  }
  for (const s of [-1, 1]) hull.push(tri([[s * L * 0.62, 0.003, 0], [s * L, Hh * 0.7, Wd], [s * L, Hh * 0.7, -Wd]]));
  // The tall middle fold (the "sail").
  for (const s of [-1, 1]) {
    hull.push(tri([[-L * 0.7, Hh * 0.7, s * Wd * 0.25], [L * 0.7, Hh * 0.7, s * Wd * 0.25], [0, Hh * 2.2, 0]]));
  }
  const tex = canvasTex("newsprint", 256, 128, (c, w, h) => {
    c.fillStyle = "#f3eee2"; c.fillRect(0, 0, w, h);
    c.fillStyle = "rgba(60,60,70,0.28)";
    for (let y = 8; y < h; y += 6) for (let x = 6; x < w - 6; x += 2 + ((x * 7 + y) % 9)) { if ((x + y * 3) % 13 > 2) c.fillRect(x, y, 3 + ((x * y) % 7), 2); }
    c.fillStyle = "rgba(60,60,70,0.5)"; c.fillRect(10, 2, 100, 4);
  });
  const m = texMat("paper", { map: tex, roughness: 0.95, side: THREE.DoubleSide });
  for (const g of hull) {
    // Project the newsprint on from the side.
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (2 * L) + 0.5, p.getY(i) / (Hh * 2.2) + p.getZ(i) * 4);
    b.add(g, m);
  }
  void paper;
  return b.done("paper_boat");
};

const woodenFish: Model = () => {
  const b = new Builder();
  // A carved and painted folk-art fish, lying on its side.
  const body = sphere(1, 26, 14);
  warp(body, (v) => {
    const t = (v.x + 1) / 2;
    const w = Math.sin(Math.PI * Math.pow(t, 0.8));
    v.x *= 0.05; v.y *= 0.018 * w + 0.001; v.z *= 0.007 * w + 0.0008;
  });
  const blue = rgb(0x2f6f9e), yellow = rgb(0xf2c14a), red = rgb(0xc8442f), white = rgb(0xf4ede0);
  paint(body, (x, y) => {
    let c = mix(blue, yellow, sstep(-0.004, -0.008, y));
    if (Math.abs(Math.sin(x * 160)) < 0.15 && x > -0.035 && x < 0.03) c = white;
    if (x > 0.033) c = red;
    return c;
  });
  b.add(body, "satin");
  const tail = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(-0.03, 0.02), new THREE.Vector2(-0.024, 0), new THREE.Vector2(-0.03, -0.02)]);
  b.add(tf(extrude(tail, 0.004, 0.001, 2), [-0.045, 0, 0]), "satin", 0xc8442f);
  const fin = new THREE.Shape([new THREE.Vector2(-0.015, 0), new THREE.Vector2(0.01, 0), new THREE.Vector2(-0.01, 0.014)]);
  b.add(tf(extrude(fin, 0.003, 0.0006, 1), [0, 0.016, 0]), "satin", 0xf2c14a);
  for (const s of [-1, 1]) {
    b.add(tf(sphere(0.0045, 8, 6), [0.03, 0.004, s * 0.006]), "gloss", 0xf4ede0);
    b.add(tf(sphere(0.0025, 6, 4), [0.031, 0.004, s * 0.0085]), "gloss", 0x111111);
  }
  const grp = new THREE.Group();
  const inner = b.done("wooden_fish");
  inner.rotation.x = Math.PI / 2;
  inner.position.y = 0.009;
  grp.add(inner);
  return grp;
};

const coconut: Model = () => {
  const b = new Builder();
  const g = sphere(1, 24, 16);
  warp(g, (v) => {
    // Three faint ridges and a pointed end.
    const a = Math.atan2(v.z, v.y);
    const ridge = 1 + 0.06 * Math.pow(Math.abs(Math.cos(a * 1.5)), 6);
    v.y *= ridge; v.z *= ridge;
    v.x *= 1.15 + 0.1 * v.x;
  });
  jitter(g, 0.03, 4, 6);
  fitTo(g, 0.18);
  warp(g, (v) => { v.y *= 0.78; });
  const husk = rgb(0x6b4428), fibre = rgb(0xa77a4c);
  b.add(paint(g, (x, y, z) => mix(husk, fibre, sat(Math.sin(fbm3(x * 20, y * 80, z * 80) * 30) * 0.5 + 0.4))), "matte");
  // The three "eyes" at one end.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    b.add(tf(sphere(0.007, 6, 4), [0.085, 0.07 + Math.sin(a) * 0.012, Math.cos(a) * 0.012]), "matte", 0x2a1a10);
  }
  return b.done("coconut");
};

const ropeKnot: Model = () => {
  const b = new Builder();
  // A trefoil (overhand) knot with two loose ends.
  const pts: [number, number, number][] = [];
  for (let i = 0; i <= 60; i++) {
    const t = (i / 60) * Math.PI * 2;
    pts.push([(Math.sin(t) + 2 * Math.sin(2 * t)) * 0.012, 0.025 + Math.sin(3 * t) * -0.008, (Math.cos(t) - 2 * Math.cos(2 * t)) * 0.012]);
  }
  pts.pop();
  const knot = tube(curve(pts, true), 160, 8, () => 0.0075, false);
  const tan = rgb(0xc9a66b), dark = rgb(0x8c6c3e);
  const twist = (g: THREE.BufferGeometry) => paint(g, (x, y, z, nx, ny, nz, i) => {
    const uv = g.attributes.uv;
    return mix(tan, dark, sat(Math.sin(uv.getX(i) * 520 + uv.getY(i) * Math.PI * 6) * 0.8 + 0.2));
  });
  b.add(twist(knot), "matte");
  for (const s of [-1, 1]) {
    const tail = tube(curve([[s * 0.02, 0.012, 0.02], [s * 0.045, 0.007, 0.04], [s * 0.07, 0.007, 0.035]]), 20, 8, (t) => 0.0075 * (t > 0.92 ? 1.3 : 1));
    b.add(twist(tail), "matte");
  }
  return b.done("rope_knot");
};

const seaweed: Model = (variant) => {
  const b = new Builder();
  const r = rand(8 + variant);
  const olive = rgb([0x5b5a22, 0x3f5a2a, 0x6a4a22][variant % 3]), light = rgb(0x9a8f3a);
  for (let k = 0; k < 4; k++) {
    const a0 = r() * Math.PI * 2, len = 0.12 + r() * 0.1, w = 0.012 + r() * 0.01, ph = r() * 6;
    const g = surface(24, 2, (u, v) => {
      const t = u * len - len * 0.4;
      const wig = Math.sin(u * 5 + ph) * 0.03 * u;
      const x = Math.cos(a0) * t - Math.sin(a0) * wig, z = Math.sin(a0) * t + Math.cos(a0) * wig;
      const ww = (v - 0.5) * w * (1 - 0.6 * u);
      return [x - Math.sin(a0) * ww, 0.004 + 0.004 * Math.sin(u * 9 + v * 2 + ph), z + Math.cos(a0) * ww];
    });
    b.add(paint(g, (x, y, z) => mix(olive, light, sat(noise3(x * 60, y * 60, z * 60) - 0.2))), "gloss");
    // Air bladders along the frond (bladderwrack).
    for (let i = 0; i < 4; i++) {
      const u = 0.25 + i * 0.18, t = u * len - len * 0.4, wig = Math.sin(u * 5 + ph) * 0.03 * u;
      const s = 0.0045 + r() * 0.002;
      b.add(tf(sphere(s, 7, 5), [Math.cos(a0) * t - Math.sin(a0) * wig, 0.006, Math.sin(a0) * t + Math.cos(a0) * wig], [0, -a0, 0], [1.5, 0.8, 1]), "gloss", 0x7a6a24);
    }
  }
  return b.done("seaweed");
};

const gullFeather: Model = () => {
  const b = new Builder();
  const tex = canvasTex("feather", 256, 64, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    // The vane: fine barbs angled from the shaft, grey tip.
    for (let x = 4; x < w - 2; x += 1.5) {
      const t = x / w;
      const half = (h / 2 - 2) * Math.sin(Math.PI * Math.min(1, t * 1.1)) * (t < 0.15 ? t / 0.15 : 1);
      const grey = t > 0.72 ? 90 + (1 - t) * 300 : 238;
      for (const s of [-1, 1]) {
        c.strokeStyle = `rgba(${grey},${grey},${grey + 6},0.9)`;
        c.lineWidth = 1;
        c.beginPath(); c.moveTo(x, h / 2); c.lineTo(x + 7, h / 2 + s * half * (s > 0 ? 1 : 0.7)); c.stroke();
      }
    }
    // Ragged gaps in the vane.
    c.globalCompositeOperation = "destination-out";
    for (const x of [70, 130, 175]) { c.beginPath(); c.moveTo(x, h / 2); c.lineTo(x + 12, 0); c.lineTo(x + 15, 0); c.closePath(); c.fill(); }
  });
  const m = texMat("feather", { map: tex, alphaTest: 0.4, transparent: false, roughness: 0.8, side: THREE.DoubleSide });
  const L = 0.19;
  const vane = surface(20, 2, (u, v) => [(u - 0.5) * L, 0.004 + 0.012 * Math.sin(u * Math.PI) * 0.6 + (v - 0.5) * 0.004, (v - 0.5) * 0.05 + 0.006 * Math.sin(u * 3)]);
  b.add(vane, m);
  const shaft = tube(curve([[-L / 2 - 0.02, 0.002, 0.004], [-L / 4, 0.008, 0.002], [L / 4, 0.01, 0.004], [L / 2, 0.006, 0.006]]), 20, 5, (t) => 0.0018 * (1 - t * 0.7));
  b.add(shaft, "satin", 0xf2eee6);
  return b.done("gull_feather");
};

const clayFigurine: Model = () => {
  const b = new Builder();
  // A small terracotta figure with a round belly and arms folded, painted with white dots.
  const body = lathe([[0.0001, 0], [0.016, 0], [0.02, 0.012], [0.019, 0.03], [0.013, 0.05], [0.008, 0.058], [0.0001, 0.06]], 18);
  const terracotta = rgb(0xb5603a), dark = rgb(0x7f3a22), cream = rgb(0xf1dfc0);
  const dots = (g: THREE.BufferGeometry) => paint(g, (x, y, z) => {
    let c = shade(terracotta, 0.88 + 0.2 * noise3(x * 300, y * 300, z * 300));
    const a = Math.atan2(z, x);
    if (y > 0.018 && y < 0.04 && Math.abs(Math.sin(a * 6)) > 0.93 && Math.abs(Math.sin(y * 400)) > 0.7) c = cream;
    if (Math.abs(y - 0.012) < 0.0015) c = dark;
    return c;
  });
  b.add(dots(body), "matte");
  const head = tf(sphere(0.014, 14, 10), [0, 0.072, 0], [0, 0, 0], [1, 1.1, 0.95]);
  b.add(dots(head), "matte");
  for (const s of [-1, 1]) {
    const arm = tube(curve([[s * 0.016, 0.042, 0], [s * 0.019, 0.03, 0.01], [s * 0.004, 0.027, 0.018]]), 10, 6, () => 0.0045);
    b.add(dots(arm), "matte");
    b.add(tf(sphere(0.0022, 6, 4), [s * 0.005, 0.075, 0.012]), "matte", 0x3a1c10);
  }
  // A little top-knot.
  b.add(tf(sphere(0.006, 8, 6), [0, 0.088, -0.002]), "matte", 0x8f4428);
  return b.done("clay_figurine");
};

const tinSoldier: Model = () => {
  const b = new Builder();
  const red = 0xc8442f, navy = 0x23305a, black = 0x141414, gold = 0xd9aa48, skin = 0xf0c49a, white = 0xf4ede0;
  b.add(tf(cyl(0.017, 0.018, 0.005, 16), [0, 0.0025, 0]), "satin", 0x3f6b3a); // base
  for (const s of [-1, 1]) b.add(tf(cyl(0.0042, 0.0042, 0.03, 8), [s * 0.0048, 0.02, 0]), "satin", navy); // legs
  for (const s of [-1, 1]) b.add(tf(box(0.008, 0.005, 0.011), [s * 0.0048, 0.0075, 0.002]), "satin", black); // boots
  b.add(tf(cyl(0.0095, 0.0105, 0.03, 12), [0, 0.048, 0]), "satin", red); // coat
  b.add(tf(box(0.003, 0.028, 0.0015), [0, 0.048, 0.01]), "satin", white); // cross-belt
  b.add(tf(cyl(0.0108, 0.0108, 0.003, 12), [0, 0.035, 0]), "satin", white); // belt
  for (const s of [-1, 1]) {
    b.add(tf(cyl(0.0035, 0.0035, 0.024, 8), [s * 0.013, 0.05, 0], [0, 0, s * 0.12]), "satin", red); // arms
    b.add(tf(sphere(0.0048, 8, 6), [s * 0.0105, 0.063, 0], [0, 0, 0], [1.3, 0.6, 1]), "metal", gold); // epaulettes
  }
  b.add(tf(sphere(0.0075, 12, 10), [0, 0.072, 0]), "satin", skin); // head
  b.add(tf(cyl(0.0078, 0.0072, 0.02, 12), [0, 0.088, 0]), "satin", black); // shako
  b.add(tf(cyl(0.008, 0.008, 0.002, 12), [0, 0.078, 0.001]), "metal", gold);
  b.add(tf(sphere(0.0028, 6, 4), [0, 0.099, 0.003]), "satin", red); // plume
  for (const s of [-1, 1]) b.add(tf(sphere(0.0011, 4, 3), [s * 0.0028, 0.073, 0.0068]), "matte", black);
  // His musket at his shoulder.
  b.add(tf(cyl(0.0014, 0.0014, 0.05, 6), [0.016, 0.06, 0.004], [0, 0, -0.05]), "metal", 0x3b3b3b);
  b.add(tf(box(0.004, 0.014, 0.003), [0.016, 0.04, 0.004]), "wood", 0x6b4429);
  return b.done("tin_soldier");
};

const musicBox: Model = () => {
  const b = new Builder();
  const W = 0.07, D = 0.05, H = 0.032;
  const wood = grain(0x5c2f1c, 0x7d4529, 150, 5);
  // The box with an inlaid star on the front.
  const shell = norm(new THREE.BoxGeometry(W, H, D, 4, 2, 4));
  tf(shell, [0, H / 2, 0]);
  b.add(paint(shell, (x, y, z) => {
    let c = wood(x, y, z);
    if (z > D / 2 - 0.001 && Math.hypot(x, y - H / 2) < 0.008) c = rgb(0xe8cf98);
    return c;
  }), "glaze");
  // Inside: a red velvet floor, the brass cylinder with its comb, and a tiny dancer.
  b.add(tf(box(W - 0.008, 0.002, D - 0.008), [0, H - 0.003, 0]), "cloth", 0x8e1f2a);
  b.add(tf(cyl(0.007, 0.007, 0.04, 14), [0, H + 0.004, -0.008], [0, 0, Math.PI / 2]), "metal", 0xd2a548);
  b.add(tf(box(0.04, 0.002, 0.012), [0, H + 0.002, 0.008]), "metal", 0xcfd2d6);
  b.add(tf(cyl(0.0012, 0.0012, 0.01, 6), [0.015, H + 0.005, 0.014]), "metal", 0xd2a548);
  const dancer = lathe([[0.0001, 0], [0.006, 0.004], [0.0015, 0.006], [0.0015, 0.012], [0.0025, 0.014], [0.0001, 0.017]], 10);
  b.add(tf(dancer, [0.015, H + 0.01, 0.014]), "glaze", 0xf3c9d2);
  // The lid stands open with a little mirror inside.
  const lid = tf(box(W, 0.006, D), [0, D / 2, 0]);
  paint(lid, (x, y, z) => wood(x, y, z));
  tf(lid, [0, H, -D / 2], [-1.75, 0, 0]);
  b.add(lid, "glaze");
  const mirror = tf(box(W - 0.014, 0.001, D - 0.014), [0, D / 2, 0.0035]);
  tf(mirror, [0, H, -D / 2], [-1.75, 0, 0]);
  b.add(mirror, "metal", 0xe7ecf2);
  // A brass key on the side.
  b.add(tf(cyl(0.0015, 0.0015, 0.008, 6), [W / 2 + 0.004, H / 2, 0], [0, 0, Math.PI / 2]), "metal", 0xd2a548);
  b.add(tf(torus(0.004, 0.0014, 5, 12), [W / 2 + 0.01, H / 2, 0], [0, Math.PI / 2, 0]), "metal", 0xd2a548);
  return b.done("music_box");
};

export const CRAFT_MODELS = {
  driftwood, plank, chest, paper_boat: paperBoat, wooden_fish: woodenFish, coconut, rope_knot: ropeKnot,
  seaweed, gull_feather: gullFeather, clay_figurine: clayFigurine, tin_soldier: tinSoldier, music_box: musicBox,
} satisfies Record<string, Model>;

void cone; void fitTo; void speckle; void jitter;

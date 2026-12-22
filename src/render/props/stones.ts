// Stones, gems and glass: pebbles, rocks, hag stones, rune stones, obsidian, pumice, lava beads,
// olivine, fire opal, amber, sea glass, a fallen star, a dragon's tooth, a glass float, and the
// message in a bottle.
import * as THREE from "three";
import {
  Builder, canvasTex, cyl, cone, curve, extrude, fbm3, fitTo, glowing, ico, jitter, lathe, material, mix, noise3,
  paint, rgb, sat, shade, smoothNormals, sphere, speckle, sstep, texMat, tf, torus, tube, warp, glintSprite,
} from "./kit";

type Model = (variant: number) => THREE.Object3D;
const rand = (seed: number) => { let s = seed * 9301 + 49297; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };

/** A smooth beach stone: a squashed, slightly lumpy egg. */
function stone(rx: number, ry: number, rz: number, seed: number, lump = 0.12): THREE.BufferGeometry {
  const g = sphere(1, 16, 11);
  jitter(g, lump, 1.6, seed);
  warp(g, (v) => { v.x *= rx; v.y *= ry; v.z *= rz; });
  return g;
}

const pebbles: Model = (variant) => {
  const b = new Builder();
  const r = rand(5 + variant * 3);
  const palettes = [
    [0x9a948a, 0xc9c0b0, 0x6f6a64, 0xb4a38c, 0xe0d8c8],
    [0x8b8f94, 0x5d6268, 0xb9bcbe, 0xa39d94, 0x7a7067],
    [0xc2a27e, 0x9c7a5a, 0xe2cfb2, 0x7b6b5d, 0xd9c7a8],
    [0x6d7378, 0xa9a196, 0x4f5156, 0xd0c9bd, 0x8d7f71],
  ][variant % 4];
  const n = 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r() * 0.8;
    const d = i === 0 ? 0 : 0.03 + r() * 0.03;
    const s = 0.011 + r() * 0.012;
    const g = stone(s * (1.1 + r() * 0.5), s * 0.55, s, i + variant * 10, 0.08);
    tf(g, [Math.cos(a) * d, s * 0.45, Math.sin(a) * d], [0, r() * 3, 0]);
    const base = rgb(palettes[i % palettes.length]);
    const vein = r() < 0.35;
    b.add(paint(g, (x, y, z) => {
      let c = shade(base, 0.85 + 0.3 * noise3(x * 300, y * 300, z * 300));
      if (vein && Math.abs(Math.sin((x + z * 0.4) * 500)) < 0.12) c = rgb(0xf2ede4);
      return c;
    }), "satin");
  }
  return b.done("pebbles");
};

const rock: Model = (variant) => {
  const b = new Builder();
  const g = ico(1, 9);
  jitter(g, 0.26, 1.1, 7 + variant);
  // Worn flat faces with soft edges, and a few cracks.
  warp(g, (v) => {
    const r = rand(90 + variant); let k = 1;
    for (let i = 0; i < 9; i++) { const a = r() * 6.28, y = r() * 1.5 - 0.5, q = Math.sqrt(Math.max(0, 1 - y * y)), d = (v.x * Math.cos(a) * q + v.y * y + v.z * Math.sin(a) * q), lim = 0.74 + r() * 0.16; if (d > lim) k = Math.min(k, (lim + (d - lim) * 0.18) / d); }
    v.multiplyScalar(k);
    const c = Math.abs(fbm3(v.x * 1.7 + 3, v.y * 1.7, v.z * 1.7, 2, 31 + variant) - 0.5);
    v.multiplyScalar(1 - 0.07 * sstep(0.05, 0, c));
  });
  jitter(g, 0.035, 5.0, 3 + variant, false);
  warp(g, (v) => {
    v.x *= 0.2; v.z *= 0.17; v.y *= 0.14;
    if (v.y < -0.05) v.y = -0.05 + (v.y + 0.05) * 0.25; // sits flat into the sand
  });
  fitTo(g, 0.42);
  g.computeBoundingBox();
  const hk = 0.24 / g.boundingBox!.max.y;
  warp(g, (v) => { v.y = v.y * hk - 0.015; });
  smoothNormals(g);
  const pal = [[0xa39a8e, 0x7f776e, 0xcfc4b3], [0x8d8e90, 0x66696e, 0xb9bbbd], [0xb09a82, 0x86725f, 0xd6c3a8]][variant % 3].map(rgb);
  const lichen = rgb(0xd9a441), wet = rgb(0x3b3632);
  paint(g, (x, y, z, nx, ny) => {
    let c = mix(pal[0], pal[1], fbm3(x * 14, y * 14, z * 14, 3, 2));
    c = mix(c, pal[2], sat(Math.sin(y * 90 + fbm3(x * 8, y * 8, z * 8) * 6) * 0.5) * 0.5); // strata
    // Lichen on the sunny top, a dark wet band low down where the sea reaches.
    c = mix(c, lichen, sstep(0.72, 0.8, fbm3(x * 30, y * 30, z * 30, 2, 9)) * sstep(0.3, 0.8, ny) * 0.8);
    c = mix(c, wet, sstep(0.05, 0.0, y) * 0.55);
    return c;
  });
  b.add(g, "matte");
  // A few barnacles on the seaward side.
  const r = rand(41 + variant);
  for (let i = 0; i < 7; i++) {
    const a = 1.2 + r() * 0.9, h = 0.02 + r() * 0.05;
    const bg = cone(0.008, 0.007, 7);
    tf(bg, [Math.cos(a) * 0.19, h, Math.sin(a) * 0.16], [Math.PI / 2 - 0.2, 0, -a + Math.PI / 2]);
    b.add(bg, "matte", 0xd8d2c4);
  }
  return b.done("rock");
};

const hagStone: Model = () => {
  const b = new Builder();
  const g = torus(0.031, 0.02, 12, 28);
  jitter(g, 0.004, 40, 3);
  tf(g, [0, 0.012, 0], [Math.PI / 2, 0, 0], [1.05, 1, 0.55]);
  warp(g, (v) => { if (v.y < 0.001) v.y = 0.001 + (v.y - 0.001) * 0.3; });
  const grey = rgb(0xa3a29c), dark = rgb(0x7b7a76), chalk = rgb(0xe7e3da);
  b.add(paint(g, (x, y, z) => {
    let c = mix(grey, dark, fbm3(x * 50, y * 50, z * 50));
    c = mix(c, chalk, sstep(0.72, 0.76, noise3(x * 600, y * 600, z * 600)) * 0.7);
    return c;
  }), "matte");
  return b.done("hag_stone");
};

const runeStone: Model = () => {
  const b = new Builder();
  const g = norm2(new THREE.BoxGeometry(0.085, 0.1, 0.035, 6, 8, 3));
  warp(g, (v) => {
    // Round off the top, taper a little.
    const t = (v.y + 0.05) / 0.1;
    v.x *= 1 - 0.25 * t * t;
    v.z *= 1 - 0.2 * t;
    if (t > 0.75) v.y -= Math.pow(Math.abs(v.x) / 0.04, 2) * 0.015 * (t - 0.75) * 4;
  });
  jitter(g, 0.0025, 45, 9);
  tf(g, [0, 0.048, 0], [-0.12, 0, 0]);
  b.add(paint(g, (x, y, z) => mix(rgb(0x7b7c78), rgb(0x9a9a92), fbm3(x * 60, y * 60, z * 60))), "matte");
  // The runes, painted red-ochre in their carved lines.
  const tex = canvasTex("runes", 128, 160, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.strokeStyle = "#ffffff"; c.lineWidth = 7; c.lineCap = "round";
    const glyphs: number[][][] = [
      [[0, 0, 0, 1], [0, 0.3, 0.6, 0], [0, 0.6, 0.6, 0.3]],
      [[0, 0, 0, 1], [0, 0, 0.6, 0.35], [0.6, 0.35, 0, 0.55], [0, 0.55, 0.6, 1]],
      [[0.3, 0, 0.3, 1], [0, 0.3, 0.6, 0.6], [0.6, 0.3, 0, 0.6]],
    ];
    glyphs.forEach((gl, k) => {
      const ox = 22 + (k % 2) * 46, oy = 14 + k * 46;
      for (const [x0, y0, x1, y1] of gl) { c.beginPath(); c.moveTo(ox + x0 * 34, oy + y0 * 38); c.lineTo(ox + x1 * 34, oy + y1 * 38); c.stroke(); }
    });
  });
  const decal = new THREE.Mesh(
    new THREE.PlaneGeometry(0.06, 0.075),
    material("runes", () => new THREE.MeshStandardMaterial({ color: 0x9c3a22, alphaMap: tex, transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 })),
  );
  decal.position.set(0, 0.05, 0.0195);
  decal.rotation.x = -0.12;
  b.obj(decal);
  return b.done("rune_stone");
};

/** A BoxGeometry with segments, indexed and with our attributes. */
function norm2(g: THREE.BufferGeometry): THREE.BufferGeometry {
  return paint(g, () => [1, 1, 1]);
}

const obsidian: Model = () => {
  const b = new Builder();
  const g = ico(1, 1);
  jitter(g, 0.32, 1.1, 21);
  warp(g, (v) => { v.x *= 0.05; v.y *= 0.035; v.z *= 0.034; });
  fitTo(g, 0.1);
  b.add(paint(g, (x, y, z, nx, ny, nz) => mix(rgb(0x0b0c10), rgb(0x1f2833), sat(nx * 0.5 + 0.5) * 0.6)), "facetGloss");
  return b.done("obsidian");
};

const pumice: Model = () => {
  const b = new Builder();
  const tex = canvasTex("pumice", 256, 128, (c, w, h) => {
    c.fillStyle = "#cfc9bd"; c.fillRect(0, 0, w, h);
    speckle(c, w, h, 0.2, 5);
    const r = rand(77);
    for (let i = 0; i < 420; i++) {
      const x = r() * w, y = r() * h, s = 0.8 + r() * 3.2;
      c.fillStyle = `rgba(70,62,55,${0.35 + r() * 0.45})`;
      c.beginPath(); c.ellipse(x, y, s * 1.4, s, 0, 0, Math.PI * 2); c.fill();
    }
  });
  const bump = canvasTex("pumice-bump", 256, 128, (c, w, h) => {
    c.fillStyle = "#fff"; c.fillRect(0, 0, w, h);
    const r = rand(77);
    for (let i = 0; i < 420; i++) {
      const x = r() * w, y = r() * h, s = 0.8 + r() * 3.2;
      c.fillStyle = "#000"; c.beginPath(); c.ellipse(x, y, s * 1.4, s, 0, 0, Math.PI * 2); c.fill();
    }
  }, false);
  const g = stone(0.06, 0.04, 0.05, 31, 0.2);
  fitTo(g, 0.12);
  b.add(g, texMat("pumice", { map: tex, bumpMap: bump, bumpScale: 2, roughness: 0.97 }));
  return b.done("pumice");
};

const lavaBead: Model = () => {
  const b = new Builder();
  const tex = canvasTex("lava", 128, 64, (c, w, h) => {
    c.fillStyle = "#231a18"; c.fillRect(0, 0, w, h);
    speckle(c, w, h, 0.3, 9);
  });
  const glow = canvasTex("lava-glow", 128, 64, (c, w, h) => {
    c.fillStyle = "#000"; c.fillRect(0, 0, w, h);
    c.strokeStyle = "#ff6a1a"; c.lineWidth = 1.6;
    const r = rand(3);
    for (let i = 0; i < 26; i++) {
      c.beginPath(); let x = r() * w, y = r() * h; c.moveTo(x, y);
      for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 20; y += (r() - 0.5) * 12; c.lineTo(x, y); }
      c.stroke();
    }
  });
  const m = texMat("lava", { map: tex, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 1.6, roughness: 0.8 });
  // Three beads on a bit of twine.
  const xs = [-0.017, 0, 0.017];
  xs.forEach((x, i) => {
    const s = i === 1 ? 0.0105 : 0.0085;
    const g = jitter(sphere(s, 14, 10), 0.0006, 300, i);
    tf(g, [x, s, (i - 1) * 0.004], [0, 0, Math.PI / 2]);
    b.add(g, m);
  });
  b.add(tube(curve([[-0.03, 0.002, -0.012], [-0.017, 0.008, -0.004], [0, 0.01, 0], [0.017, 0.008, 0.004], [0.03, 0.002, 0.014]]), 16, 4, () => 0.0012), "matte", 0x9c7d58);
  return b.done("lava_bead");
};

const olivine: Model = () => {
  const b = new Builder();
  const gem = material("gem:olivine", () => {
    const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.06, flatShading: true, clearcoat: 1, emissive: 0x3d6b0a, emissiveIntensity: 0.35, specularIntensity: 1 });
    m.userData.env = 1.2; m.envMapIntensity = 1.2;
    return m;
  });
  const base = stone(0.03, 0.012, 0.026, 12, 0.25);
  tf(base, [0, 0.008, 0]);
  b.add(paint(base, (x, y, z) => mix(rgb(0x2a2726), rgb(0x45403c), noise3(x * 200, y * 200, z * 200))), "matte");
  const r = rand(19);
  for (let i = 0; i < 6; i++) {
    const h = 0.014 + r() * 0.02, w = 0.0045 + r() * 0.003;
    const prism = cyl(w, w, h, 6);
    const tip = tf(cone(w, w * 1.6, 6), [0, h / 2 + w * 0.8, 0]);
    for (const g of [prism, tip]) {
      tf(g, [(r() - 0.5) * 0.03, 0.014 + h / 2 - 0.004, (r() - 0.5) * 0.026], [(r() - 0.5) * 0.9, r() * 3, (r() - 0.5) * 0.9]);
      b.add(paint(g, (x, y, z) => mix(rgb(0x9bd13a), rgb(0x5f9a1c), noise3(x * 400, y * 400, z * 400))), gem);
    }
  }
  return b.done("olivine");
};

const fireOpal: Model = () => {
  const b = new Builder();
  const m = material("gem:opal", () => {
    const mm = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03, iridescence: 1, iridescenceIOR: 1.6, emissive: 0xff4d00, emissiveIntensity: 0.25 });
    mm.userData.env = 1.2; mm.envMapIntensity = 1.2;
    return mm;
  });
  const matrix = stone(0.033, 0.012, 0.028, 4, 0.3);
  tf(matrix, [0, 0.008, 0]);
  b.add(paint(matrix, (x, y, z) => mix(rgb(0x7d5c45), rgb(0xa58466), fbm3(x * 90, y * 90, z * 90))), "matte");
  const cab = sphere(1, 24, 14);
  warp(cab, (v) => { v.y = Math.max(0, v.y); v.x *= 0.021; v.y *= 0.011; v.z *= 0.016; });
  tf(cab, [0, 0.015, 0]);
  const red = rgb(0xd8290e), orange = rgb(0xff7a12), yellow = rgb(0xffd34d), green = rgb(0x8bd65a);
  b.add(paint(cab, (x, y, z) => {
    const n = fbm3(x * 160, y * 160, z * 160, 3, 8);
    let c = mix(red, orange, sstep(0.3, 0.6, n));
    c = mix(c, yellow, sstep(0.62, 0.72, n));
    c = mix(c, green, sstep(0.78, 0.82, fbm3(x * 300, y * 300, z * 300, 2, 3)) * 0.7);
    return c;
  }), m);
  return b.done("fire_opal");
};

const amber: Model = () => {
  const b = new Builder();
  const m = material("amber", () => {
    const mm = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.25, transparent: true, opacity: 0.88, clearcoat: 1, clearcoatRoughness: 0.15, emissive: 0xc65a00, emissiveIntensity: 0.4 });
    mm.userData.env = 0.8; mm.envMapIntensity = 0.8;
    return mm;
  });
  const g = stone(0.034, 0.02, 0.027, 55, 0.25);
  tf(g, [0, 0.016, 0]);
  b.add(paint(g, (x, y, z) => mix(rgb(0xf2a227), rgb(0xb4550c), fbm3(x * 70, y * 70, z * 70))), m);
  // A tiny trapped insect, just visible inside.
  const bug = tf(sphere(0.003, 6, 4), [0.004, 0.017, 0.002], [0, 0.5, 0], [1.8, 0.7, 1]);
  b.add(bug, "matte", 0x2a1708);
  return b.done("amber");
};

function seaglass(color: number): Model {
  return () => {
    const b = new Builder();
    const g = ico(1, 2);
    jitter(g, 0.25, 1.2, color & 255);
    warp(g, (v) => { v.x *= 0.038; v.y *= 0.01; v.z *= 0.03; });
    tf(g, [0, 0.009, 0]);
    const c0 = rgb(color), c1 = shade(rgb(color), 1.35);
    b.add(paint(g, (x, y, z, nx, ny) => mix(c0, c1, sat(ny) * 0.6 + noise3(x * 200, y * 200, z * 200) * 0.2)), "frost");
    return b.done("seaglass");
  };
}

const starFragment: Model = () => {
  const b = new Builder();
  const m = glowing("star", 0xffcc66, 0.9, 0.25);
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const r = i % 2 ? 0.012 : 0.03;
    pts.push(new THREE.Vector2(Math.sin(a) * r, Math.cos(a) * r));
  }
  const g = extrude(new THREE.Shape(pts), 0.006, 0.004, 1);
  // A tip broke off: it is a fragment.
  warp(g, (v) => { if (v.y > 0.022) v.y = 0.022 + (v.y - 0.022) * 0.2; });
  tf(g, [0, 0.026, 0], [-0.25, 0.3, 0.35]);
  b.add(paint(g, (x, y, z) => mix(rgb(0xfff1c2), rgb(0xffd06b), noise3(x * 200, y * 200, z * 200))), m);
  const grp = b.done("star_fragment");
  const s = glintSprite("glint", 0xfff0c0);
  s.position.set(0.01, 0.05, 0.005);
  grp.add(s);
  grp.userData.glint = 0.5;
  return grp;
};

const dragonTooth: Model = () => {
  const b = new Builder();
  const g = tube(curve([[0, -0.01, 0], [0.004, 0.03, 0], [0.012, 0.065, 0], [0.026, 0.098, 0]]), 24, 12, (t) => 0.016 * Math.pow(1 - t, 0.8) + 0.0006);
  warp(g, (v) => { v.z *= 0.75; });
  const ivory = rgb(0xf1e6cc), root = rgb(0x8f6a45), tip = rgb(0xfffbf0);
  b.add(paint(g, (x, y, z) => {
    let c = mix(root, ivory, sstep(0.0, 0.035, y));
    c = mix(c, tip, sstep(0.07, 0.1, y));
    return shade(c, 0.92 + 0.1 * Math.sin(y * 500 + x * 200));
  }), "satin");
  // A small mound of sand where it sticks in.
  return b.done("dragon_tooth");
};

const glassFloat: Model = () => {
  const b = new Builder();
  const R = 0.066;
  const g = sphere(R, 28, 18);
  tf(g, [0, R + 0.003, 0]);
  b.add(paint(g, (x, y, z) => mix(rgb(0x4fa88a), rgb(0x2b7d78), sat((y - R) / R * 0.5 + 0.5))), "glass");
  // The sealing button of glass, and the rope net around it.
  b.add(tf(sphere(0.012, 10, 6), [0, 2 * R + 0.002, 0], [0, 0, 0], [1, 0.45, 1]), "glass", 0x3f9a82);
  const rope = 0xb9925a;
  for (const lat of [-0.55, 0, 0.55]) {
    const r = R * Math.cos(lat) + 0.002;
    b.add(tf(torus(r, 0.0025, 4, 36), [0, R + 0.003 + Math.sin(lat) * R, 0], [Math.PI / 2, 0, 0]), "matte", rope);
  }
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI;
    b.add(tf(torus(R + 0.002, 0.0022, 4, 40), [0, R + 0.003, 0], [0, a, 0]), "matte", rope);
  }
  // A loop to hang it by.
  b.add(tf(torus(0.012, 0.0028, 5, 16), [0, 2 * R + 0.016, 0]), "matte", rope);
  return b.done("glass_float");
};

const bottle: Model = (variant) => {
  const b = new Builder();
  const tints = [0x6fa77a, 0xa9743f, 0x9ec4c8];
  const prof: [number, number][] = [
    [0.0001, 0], [0.022, 0], [0.026, 0.004], [0.027, 0.012], [0.027, 0.07], [0.024, 0.083], [0.014, 0.094],
    [0.0105, 0.1], [0.0105, 0.124], [0.0125, 0.126], [0.0125, 0.132], [0.0098, 0.134],
  ];
  const glass = lathe(prof, 24);
  const tint = rgb(tints[variant % 3]);
  paint(glass, (x, y) => shade(tint, 0.8 + 0.2 * sstep(0, 0.1, y)));
  const cork = cyl(0.0092, 0.0086, 0.024, 10);
  tf(cork, [0, 0.135, 0]);
  fillMatte(cork, (x, y, z) => mix(rgb(0xb88c5b), rgb(0x8c6640), noise3(x * 400, y * 400, z * 400)));
  // The note inside: a rolled paper tied with a bit of red ribbon.
  const scroll = cyl(0.011, 0.011, 0.07, 12);
  tf(scroll, [0.004, 0.045, 0]);
  fillMatte(scroll, (x, y, z) => mix(rgb(0xf0e2c0), rgb(0xd7c194), sat(Math.sin(Math.atan2(z, x - 0.004) * 3) * 0.5 + 0.5) * 0.5));
  const ribbon = tf(torus(0.0115, 0.0016, 4, 16), [0.004, 0.045, 0], [Math.PI / 2, 0, 0]);
  // Lay it all down on its side.
  for (const [g, f] of [[scroll, "matte"], [ribbon, "matte"], [cork, "matte"], [glass, "glass"]] as const) {
    tf(g, [-0.075, 0.027, 0], [0, 0, -Math.PI / 2 + 0.06]);
    if (g === ribbon) b.add(g, f, 0xc8442f); else b.add(g, f);
  }
  return b.done("bottle");
};

function fillMatte(g: THREE.BufferGeometry, fn: (x: number, y: number, z: number) => number[]): void {
  paint(g, (x, y, z) => fn(x, y, z));
}

export const STONE_MODELS = {
  pebbles, rock, hag_stone: hagStone, rune_stone: runeStone, obsidian, pumice, lava_bead: lavaBead,
  olivine, fire_opal: fireOpal, amber, seaglass_green: seaglass(0x6fbf86), seaglass_blue: seaglass(0x3d6fc4),
  star_fragment: starFragment, dragon_tooth: dragonTooth, glass_float: glassFloat, bottle,
} satisfies Record<string, Model>;

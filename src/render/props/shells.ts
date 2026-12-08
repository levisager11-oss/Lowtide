// Shells and other things the sea grew: scallops, cockles, cowries, conches, snails, mussels,
// sand dollars, starfish, ammonites, coral and pearls.
import * as THREE from "three";
import {
  cone, Builder, canvasTex, fitTo, glintSprite, jitter, lathe, mix, noise3, paint, planarUV, rgb, sat, shade,
  shellSurface, speckle, sphere, sstep, surface, texMat, tf, tube, curve, warp, extrude, fbm3, material,
} from "./kit";

type Model = (variant: number) => THREE.Object3D;

/**
 * A fan-shaped valve (scallop, cockle): hinge at the origin, opening towards +z, ribs running out.
 * spread: opening angle (rad). dome: height. ribs: how many.
 */
function fan(radius: number, spread: number, dome: number, ribs: number, ribDepth: number, scallop: number): THREE.BufferGeometry {
  return surface(64, 16, (u, v) => {
    const a = (u - 0.5) * spread;
    const rib = Math.pow(Math.abs(Math.cos((a / spread) * ribs * Math.PI)), 0.5);
    const r = radius * (0.06 + 0.94 * v) * (1 + scallop * rib * v * v);
    const y = dome * Math.pow(Math.sin(Math.PI * Math.min(v, 1) * 0.92), 0.6) * (1 - 0.45 * Math.pow(Math.abs(a) / (spread / 2), 2)) + ribDepth * rib * Math.sqrt(v);
    return [Math.sin(a) * r, y, Math.cos(a) * r - radius * 0.45];
  });
}

const scallop: Model = (variant) => {
  const b = new Builder();
  const g = fan(0.062, 2.0, 0.018, 9, 0.0026, 0.022);
  const bands = [[rgb(0xff8a3a), rgb(0xffd9a0)], [rgb(0xe8484a), rgb(0xffc0a8)], [rgb(0xf4b02a), rgb(0xfff0c8)]][variant % 3];
  paint(g, (x, y, z) => {
    const r = Math.hypot(x, z + 0.028) / 0.062;
    const a = Math.atan2(x, z + 0.028);
    // Bold growth bands, ribs catching the light paler, a pale hinge.
    const band = Math.sin(r * 18 + noise3(x * 40, 0, z * 40) * 1.2);
    let c = mix(bands[0], bands[1], sstep(-0.2, 0.4, band) * 0.75);
    const rib = Math.pow(Math.abs(Math.cos((a / 2.0) * 9 * Math.PI)), 0.8);
    c = mix(c, bands[1], rib * 0.25 + sat(1 - r * 2.2) * 0.6);
    return c;
  });
  b.add(g, "gloss");
  // The two little "ears" at the hinge.
  for (const s of [-1, 1]) {
    const e = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(s * 0.012, -0.001), new THREE.Vector2(s * 0.011, 0.008), new THREE.Vector2(0, 0.01)]);
    const eg = tf(extrude(e, 0.0025, 0.0008, 2), [0, 0.002, -0.026], [-Math.PI / 2, 0, 0]);
    b.add(paint(eg, () => bands[1]), "satin");
  }
  return b.done("scallop");
};

/**
 * A rounded ribbed valve (cockle): a dome over an oval, with ribs fanning out from the hinge
 * (the umbo) near one edge.
 */
function valve(R: number, dome: number, ribs: number, ribDepth: number): THREE.BufferGeometry {
  return surface(64, 14, (u, v) => {
    const a = u * Math.PI * 2;
    const x = Math.cos(a) * R * v * 1.05, z = Math.sin(a) * R * v * 0.95;
    const fromUmbo = Math.atan2(x, z + R * 0.95);
    const rib = Math.pow(Math.abs(Math.cos(fromUmbo * ribs)), 0.7);
    const shift = (z + R) / (2 * R); // highest near the hinge
    const y = dome * Math.pow(Math.max(0, 1 - v * v), 0.55) * (0.75 + 0.35 * (1 - shift)) + ribDepth * rib * v * (1 - v * 0.3);
    return [x, y, z];
  });
}

const shellSmall: Model = (variant) => {
  const b = new Builder();
  const g = valve(0.045, 0.024, 9, 0.0022);
  const palettes = [[0xf6e4c8, 0xc98b63], [0xf2d6d2, 0xb8706a], [0xeedfc4, 0x8a6a52], [0xf9efe0, 0xd9a35e]];
  const [lo, hi] = palettes[variant % palettes.length].map(rgb);
  paint(g, (x, y, z) => {
    const r = Math.hypot(x, z + 0.043) / 0.09;
    const band = sat(Math.sin(r * 40) * 0.35 + 0.5);
    return shade(mix(lo, hi, band * 0.7 + r * 0.3), 0.92 + 0.12 * noise3(x * 300, y * 300, z * 300));
  });
  // The little beak of the hinge.
  b.add(fitTo(g, 0.09), "satin");
  return b.done("shell_small");
};

const cowrie: Model = () => {
  const b = new Builder();
  const tex = canvasTex("cowrie", 256, 128, (c, w, h) => {
    const grd = c.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, "#f4e7d3"); grd.addColorStop(0.5, "#e3c7a1"); grd.addColorStop(1, "#f4e7d3");
    c.fillStyle = grd; c.fillRect(0, 0, w, h);
    let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 160; i++) {
      const y = h * (0.12 + 0.76 * r()), x = r() * w, rad = 2 + r() * 7 * (1 - Math.abs(y / h - 0.5));
      c.fillStyle = `rgba(${70 + r() * 40},${38 + r() * 20},${20},${0.55 + r() * 0.4})`;
      c.beginPath(); c.ellipse(x, y, rad * 1.3, rad, 0, 0, Math.PI * 2); c.fill();
    }
    // The pale line along the back.
    c.fillStyle = "rgba(250,240,225,0.6)"; c.fillRect(0, h * 0.49, w, 2);
  });
  const m = texMat("cowrie", { map: tex, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05, env: 0.9 });
  const g = sphere(1, 32, 18);
  // Sphere uv: x around y axis. Turn it so the long axis is x and the pattern wraps the back.
  warp(g, (v) => { v.set(v.x, v.y, v.z); });
  tf(g, [0, 0, 0], [0, 0, Math.PI / 2], [1, 1, 1]);
  warp(g, (v) => {
    v.x *= 0.04; v.y *= 0.027; v.z *= 0.03;
    if (v.y < -0.012) v.y = -0.012 - (v.y + 0.012) * 0.15; // a flat belly
  });
  fitTo(g, 0.08);
  b.add(g, m);
  // The toothed mouth underneath, just visible at the edge.
  const slit = tube(curve([[-0.034, 0.002, 0], [0, 0.0005, 0.002], [0.034, 0.002, 0]]), 20, 5, () => 0.0018);
  b.add(slit, "gloss", 0x6a4a35);
  return b.done("cowrie");
};

const conch: Model = () => {
  // A queen conch: a spindle with knobs on the shoulder, a stepped spire, and a flared pink lip.
  const b = new Builder();
  const prof: [number, number][] = [
    [0.0001, 0], [0.008, 0.012], [0.02, 0.03], [0.034, 0.055], [0.046, 0.082], [0.047, 0.09], [0.036, 0.1],
    [0.026, 0.114], [0.018, 0.128], [0.011, 0.142], [0.005, 0.155], [0.0001, 0.164],
  ];
  const spline = new THREE.SplineCurve(prof.map(([r, y]) => new THREE.Vector2(r, y)));
  const body = lathe(spline.getSpacedPoints(80).map((p) => [p.x, p.y] as [number, number]), 56);
  warp(body, (v) => {
    const a = Math.atan2(v.z, v.x);
    const r = Math.hypot(v.x, v.z);
    // Knobs on the shoulder, steps up the spire.
    const knob = Math.pow(Math.max(0, Math.sin(a * 7)), 4) * 0.22 * sstep(0.072, 0.086, v.y) * (1 - sstep(0.09, 0.1, v.y));
    const step = v.y > 0.1 ? 0.06 * Math.max(0, Math.sin(v.y * 230)) : 0;
    const k = 1 + knob + step;
    if (r > 0) { v.x *= k; v.z *= k; }
  });
  const cream = rgb(0xf1dfc2), tan = rgb(0xd0a070), brown = rgb(0xa87348);
  paint(body, (x, y, z) => {
    const a = Math.atan2(z, x);
    let c = mix(cream, tan, sat(Math.sin(y * 160 + a * 2) * 0.5 + 0.35));
    c = mix(c, brown, sstep(0.75, 0.95, noise3(x * 90, y * 90, z * 90)) * 0.5);
    return c;
  });
  b.add(body, "gloss");
  // The flared lip on one side: pale outside, glossy pink inside.
  const lip = surface(16, 10, (u, v) => {
    const a = (u - 0.5) * 1.9;
    const y = 0.012 + v * 0.085;
    const base = 0.03 + 0.016 * Math.sin(Math.PI * v);
    const flare = 0.028 * Math.sin(Math.PI * Math.pow(v, 0.8)) * (1 - Math.abs(u - 0.5) * 0.8);
    const r = base + flare;
    return [Math.cos(a) * r, y + flare * 0.9, Math.sin(a) * r];
  });
  const pink = rgb(0xf29a8a), rose = rgb(0xe57766), pale = rgb(0xfbe3d4);
  paint(lip, (x, y, z) => mix(pale, mix(pink, rose, sat((y - 0.03) * 12)), sstep(0.03, 0.05, Math.hypot(x, z))));
  b.add(lip, "gloss");
  // Blunt spikes on the shoulder.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.3;
    if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.7) continue; // not where the lip is
    const spike = cone(0.008, 0.022, 7);
    tf(spike, [Math.cos(a) * 0.05, 0.094, Math.sin(a) * 0.05], [0, -a, -Math.PI / 2 + 0.45]);
    warp(spike, () => {});
    b.add(paint(spike, (x, y, z) => mix(cream, tan, sat(y * 10 - 0.6))), "gloss");
  }
  const grp = b.done("conch");
  // Lying on its side with the lip turned up a little, so it shows.
  const wrap = new THREE.Group();
  grp.rotation.set(-0.9, 0, -Math.PI / 2 + 0.12);
  grp.position.set(-0.08, 0.04, 0);
  wrap.add(grp);
  return wrap;
};

const moonSnail: Model = () => {
  const b = new Builder();
  const g = shellSurface({ turns: 3.4, growth: 4.2, coil: 0.72, drop: 0.32, squash: 0.95, seg: 110, ring: 20 });
  const cream = rgb(0xece3d4), slate = rgb(0x8d97a8), brown = rgb(0x9a7a62);
  paint(g, (x, y, z, nx, ny, nz, i) => {
    const t = g.attributes.uv.getY(i), phi = g.attributes.uv.getX(i) * Math.PI * 2;
    let c = mix(cream, slate, sstep(0.55, 0.95, Math.sin(phi)) * 0.7);
    c = mix(c, brown, sstep(0.9, 1.0, Math.sin(phi - 0.3)) * 0.4 * (1 - t * 0.3));
    return shade(c, 0.9 + 0.1 * Math.sin(t * 90));
  });
  // Lying on its mouth, the spire tipped up and to the side.
  tf(g, [0, 0, 0], [0, 0, -1.1]);
  b.add(fitTo(g, 0.1), "glaze");
  return b.done("moon_snail");
};

const mussel: Model = () => {
  const b = new Builder();
  const g = sphere(1, 28, 16);
  warp(g, (v) => {
    const t = (v.x + 1) / 2; // 0 pointed end .. 1 round end
    const w = Math.pow(t, 0.55);
    v.x *= 0.05; v.y *= 0.016 * w; v.z *= 0.02 * w;
    v.z += 0.004 * Math.sin(t * Math.PI); // a gentle banana curve
    if (v.y < -0.008) v.y = -0.008;
  });
  const navy = rgb(0x1d2433), blue = rgb(0x3c4f74), brown = rgb(0x5b4636), seam = rgb(0x0e1118);
  paint(g, (x, y, z) => {
    const d = Math.hypot(x + 0.05, z * 2);
    let c = mix(brown, navy, sstep(0.005, 0.03, d));
    c = mix(c, blue, sat(Math.sin(d * 600) * 0.5) * 0.4);
    if (Math.abs(y) < 0.0012) c = seam;
    return c;
  });
  b.add(fitTo(g, 0.1), "gloss");
  return b.done("mussel");
};

const sandDollar: Model = () => {
  const b = new Builder();
  const R = 0.058;
  const tex = canvasTex("sand_dollar", 256, 256, (c, w, h) => {
    c.fillStyle = "#e9dcc4"; c.fillRect(0, 0, w, h);
    speckle(c, w, h, 0.14, 11);
    c.translate(w / 2, h / 2);
    for (let i = 0; i < 5; i++) {
      c.save(); c.rotate((i / 5) * Math.PI * 2);
      // A petal made of two rows of little slits.
      for (let k = 0; k < 2; k++) {
        c.strokeStyle = "rgba(150,120,90,0.75)"; c.lineWidth = 3;
        c.beginPath(); c.ellipse(0, -48, 9 + k * 8, 40, 0, 0, Math.PI * 2); c.stroke();
      }
      c.fillStyle = "rgba(170,140,105,0.35)"; c.beginPath(); c.ellipse(0, -48, 9, 38, 0, 0, Math.PI * 2); c.fill();
      c.restore();
    }
    c.fillStyle = "rgba(140,110,80,0.8)"; c.beginPath(); c.arc(0, 0, 5, 0, Math.PI * 2); c.fill();
    // Five keyhole slots near the rim.
    for (let i = 0; i < 5; i++) {
      const a = (i / 5 + 0.1) * Math.PI * 2;
      c.fillStyle = "rgba(90,70,55,0.7)";
      c.beginPath(); c.ellipse(Math.sin(a) * 92, -Math.cos(a) * 92, 3, 9, a, 0, Math.PI * 2); c.fill();
    }
  });
  const top = new THREE.CircleGeometry(R, 40);
  tf(top, [0, 0, 0], [-Math.PI / 2, 0, 0]);
  warp(top, (v) => { const r = Math.hypot(v.x, v.z) / R; v.y = 0.007 + 0.004 * (1 - r * r); });
  planarUV(top, R * 2);
  b.add(top, texMat("sand_dollar", { map: tex, bumpMap: tex, bumpScale: 0.6, roughness: 0.9 }));
  b.add(lathe([[0.0001, 0], [R * 0.95, 0], [R, 0.003], [R, 0.0071]], 40), "matte", 0xd9c8aa);
  return b.done("sand_dollar");
};

const starfish: Model = (variant) => {
  // A chunky toy starfish: five plump rounded arms, a raised middle, cream bumps along each arm.
  const b = new Builder();
  const R = 0.09, r0 = 0.026, H = 0.018;
  const arm = (a: number) => Math.pow(0.5 + 0.5 * Math.cos(a * 5), 1.5);
  const radius = (a: number) => (r0 + (R - r0) * arm(a)) * (1 + 0.04 * Math.sin(a * 3 + variant));
  const top = surface(120, 9, (u, v) => {
    const a = u * Math.PI * 2;
    const rr = radius(a) * v;
    const y = H * Math.sqrt(Math.max(0, 1 - v * v)) * (0.7 + 0.3 * (1 - (rr / R))) + 0.002;
    // Arms curl up a little at the tips, like one drying in the sun.
    const curl = 0.006 * Math.pow(rr / R, 3) * (1 + Math.sin(a * 2.5 + variant * 2));
    return [Math.sin(a) * rr, y + curl, Math.cos(a) * rr];
  });
  const body = variant % 2 ? rgb(0xf0441e) : rgb(0xff8a24);
  const tip = variant % 2 ? rgb(0xff9a5a) : rgb(0xffc45a);
  const bump = rgb(0xfff0d0);
  paint(top, (x, y, z) => {
    const a = Math.atan2(x, z), rr = Math.hypot(x, z);
    let c = mix(body, tip, sstep(0.45, 1, rr / R));
    // Rows of cream bumps along each arm's ridge.
    const ridge = arm(a);
    const dots = Math.sin(rr * 380) * 0.5 + 0.5;
    c = mix(c, bump, sstep(0.82, 0.95, ridge) * sstep(0.55, 0.85, dots) * sstep(0.02, 0.03, rr));
    // A soft dark ring round the middle and lighter flanks.
    c = mix(c, shade(body, 0.75), sstep(0.012, 0.0, Math.abs(rr - 0.016)) * 0.4);
    return shade(c, 0.94 + 0.12 * fbm3(x * 80, y * 80, z * 80));
  });
  const under = surface(120, 2, (u, v) => {
    const a = u * Math.PI * 2;
    const rr = radius(a) * v;
    return [Math.cos(a) * rr * 0 + Math.sin(a) * rr, 0.002 + 0.006 * Math.pow(rr / R, 3) * (1 + Math.sin(a * 2.5 + variant * 2)), Math.cos(a) * rr];
  });
  paint(under, () => rgb(0xf2c49a));
  b.add(top, "satin").add(under, "matte");
  return b.done("starfish");
};

const ammonite: Model = () => {
  const b = new Builder();
  const g = shellSurface({
    turns: 3.4, growth: 2.1, coil: 2.55, drop: 0, squash: 0.85, seg: 170, ring: 16,
    bump: (t, phi, th) => 1 + 0.12 * Math.pow(Math.max(0, Math.sin(th * 9)), 3) * Math.max(0, Math.cos(phi) * 0.7 + 0.3),
  });
  const ochre = rgb(0xb08a5e), stone = rgb(0x8c8172), shine = rgb(0xd8c2a0);
  paint(g, (x, y, z, nx, ny, nz, i) => {
    const th = g.attributes.uv.getY(i) * 3.4 * Math.PI * 2;
    let c = mix(stone, ochre, fbm3(x * 2.5, y * 2.5, z * 2.5));
    c = mix(c, shine, Math.pow(Math.max(0, Math.sin(th * 9)), 3) * 0.55);
    return c;
  });
  b.add(fitTo(g, 0.16), "satin");
  return b.done("ammonite");
};

const coralBranch: Model = (variant) => {
  const b = new Builder();
  const rnd = (() => { let s = 99 + variant; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const pink = rgb(0xf07a7a), tip = rgb(0xffc6b5);
  const grow = (p: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, depth: number) => {
    const end = p.clone().addScaledVector(dir, len);
    const mid = p.clone().lerp(end, 0.5).add(new THREE.Vector3((rnd() - 0.5) * len * 0.3, (rnd() - 0.3) * len * 0.2, (rnd() - 0.5) * len * 0.3));
    const g = tube(curve([[p.x, p.y, p.z], [mid.x, mid.y, mid.z], [end.x, end.y, end.z]]), 6, 6, (t) => rad * (1 - 0.35 * t));
    b.add(paint(g, (x, y, z) => mix(pink, tip, sat(0.2 + 0.25 * (3 - depth) / 3 + 0.3 * noise3(x * 300, y * 300, z * 300)))), "matte");
    if (depth >= 3) {
      b.add(paint(tf(sphere(rad * 0.75, 6, 5), [end.x, end.y, end.z]), () => tip), "matte");
      return;
    }
    const n = depth === 0 ? 3 : 2;
    for (let k = 0; k < n; k++) {
      const d = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (k - (n - 1) / 2) * 0.9 + (rnd() - 0.5) * 0.4);
      d.y += 0.15 + rnd() * 0.2; d.normalize();
      grow(end, d, len * 0.72, rad * 0.72, depth + 1);
    }
  };
  grow(new THREE.Vector3(-0.06, 0.008, 0), new THREE.Vector3(1, 0.15, 0).normalize(), 0.05, 0.008, 0);
  const grp = b.done("coral_branch");
  return grp;
};

const pearl: Model = () => {
  const b = new Builder();
  const g = jitter(sphere(0.019, 24, 16), 0.0008, 60, 4);
  tf(g, [0, 0.019, 0]);
  b.add(paint(g, (x, y, z) => mix(rgb(0xf6efe6), rgb(0xf3e0ea), noise3(x * 120, y * 120, z * 120))), "pearl");
  // A pinch of sand stuck to it, so it sits.
  return b.done("pearl");
};

const moonPearl: Model = () => {
  const b = new Builder();
  const m = material("moon_pearl", () => {
    const mm = new THREE.MeshPhysicalMaterial({
      vertexColors: true, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05,
      iridescence: 1, iridescenceIOR: 1.4, emissive: 0x6f8fd8, emissiveIntensity: 0.45,
    });
    mm.userData.env = 1; mm.envMapIntensity = 1.2;
    return mm;
  });
  const g = sphere(0.022, 28, 18);
  tf(g, [0, 0.026, 0]);
  b.add(paint(g, (x, y, z) => mix(rgb(0xe9eefc), rgb(0xcfd8f6), noise3(x * 90, y * 90, z * 90))), m);
  // A little silver claw setting it rests in.
  const cup = lathe([[0.0001, 0], [0.012, 0], [0.016, 0.004], [0.017, 0.009], [0.0155, 0.0095], [0.014, 0.005], [0.0001, 0.004]], 20);
  b.add(cup, "metal", 0xd9dde6);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const prong = tube(curve([[Math.cos(a) * 0.015, 0.008, Math.sin(a) * 0.015], [Math.cos(a) * 0.02, 0.02, Math.sin(a) * 0.02], [Math.cos(a) * 0.017, 0.03, Math.sin(a) * 0.017]]), 6, 4, () => 0.0016);
    b.add(prong, "metal", 0xd9dde6);
  }
  const grp = b.done("moon_pearl");
  const s = glintSprite("glint", 0xcfe0ff);
  s.position.set(0.008, 0.04, 0.006);
  grp.add(s);
  grp.userData.legendary = true;
  return grp;
};

export const SHELL_MODELS = {
  scallop, shell_small: shellSmall, cowrie, conch, moon_snail: moonSnail, mussel,
  sand_dollar: sandDollar, starfish, ammonite, coral_branch: coralBranch, pearl, moon_pearl: moonPearl,
} satisfies Record<string, Model>;

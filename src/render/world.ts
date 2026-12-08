// Everything around the plot that isn't sand or sea: dune grass moving in the wind, the
// lifeguard hut, and far scenery that gives the horizon scale (headlands, sea stacks, a
// lighthouse, palms, a smoking volcano).
import * as THREE from "three";
import { HALF } from "../core/constants";
import { beachProfile } from "../core/beachProfile";
import type { BeachId } from "../core/catalog";
import { fbm2, noise2, rng } from "../core/noise";
import type { Look } from "./looks";
import type { Shared } from "./uniforms";
import { BEACH_BACK } from "./terrain";
import { createHut, type Hut } from "./hut";
import { grassFragment, grassVertex, litFragment, litVertex } from "./shaders/lit";

// ---------------------------------------------------------------------------------------------
// Geometry helpers (vertex-coloured, merged per object)

type RGB = [number, number, number];
const C = (hex: number): RGB => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const mixC = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function colored(g: THREE.BufferGeometry, paint: (x: number, y: number, z: number, i: number) => RGB): THREE.BufferGeometry {
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const c = paint(p.getX(i), p.getY(i), p.getZ(i), i);
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
}

function merge(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // Small merge: all non-indexed with position, normal, color.
  const parts = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  let n = 0;
  for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const g of parts) {
    if (!g.attributes.normal) g.computeVertexNormals();
    pos.set(g.attributes.position.array as Float32Array, o * 3);
    nor.set(g.attributes.normal.array as Float32Array, o * 3);
    col.set(g.attributes.color.array as Float32Array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  out.setAttribute("color", new THREE.BufferAttribute(col, 3));
  for (const g of geos) g.dispose();
  return out;
}

// ---------------------------------------------------------------------------------------------
// Scenery pieces

/** A headland: a long ridge with cliffs to the sea, from `root` (inland, far) to `tip`. */
function headland(root: THREE.Vector2, tip: THREE.Vector2, width: number, height: number, seed: number, rock: RGB, top: RGB): THREE.BufferGeometry {
  const NU = 90, NV = 28;
  const dirL = tip.clone().sub(root);
  const len = dirL.length();
  dirL.normalize();
  const dirW = new THREE.Vector2(-dirL.y, dirL.x);
  const g = new THREE.PlaneGeometry(1, 1, NU, NV);
  const p = g.attributes.position;
  const hts: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5, v = p.getY(i) * 2;   // u 0 root .. 1 tip, v -1..1 across
    const taper = 1 - Math.pow(u, 3) * 0.75;
    const w = width * (0.35 + 0.65 * taper) * (1 + (fbm2(u * 6, 1.3, 3, seed) - 0.5) * 0.6);
    const across = Math.abs(v);
    const ridge = Math.pow(Math.max(0, 1 - across), 0.35);   // steep sides: cliffs
    let h = height * (0.35 + 0.65 * taper) * ridge * (0.75 + 0.5 * fbm2(u * 9, v * 3, 4, seed + 3));
    h += (fbm2(u * 40, v * 12, 3, seed + 7) - 0.5) * height * 0.08 * ridge;
    if (across > 0.96) h = -6;
    const x = root.x + dirL.x * u * len + dirW.x * v * w * 0.5;
    const z = root.y + dirL.y * u * len + dirW.y * v * w * 0.5;
    p.setXYZ(i, x, h, z);
    hts.push(h / height);
  }
  g.computeVertexNormals();
  return colored(g, (_x, y, _z, i) => {
    const n = g.attributes.normal.getY(i);
    const flat = THREE.MathUtils.smoothstep(n, 0.55, 0.85);
    const base = mixC(rock, top, flat * THREE.MathUtils.smoothstep(hts[i], 0.15, 0.4));
    return y < 0.5 ? mixC(base, [0.12, 0.12, 0.12], 0.3) : base;
  });
}

function rockGeo(r: number, seed: number, col: RGB): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, 3);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = v.clone().normalize();
    const k = 1 + (noise2(n.x * 3 + seed, n.z * 3 + n.y * 2, seed) - 0.5) * 0.7;
    v.multiplyScalar(k);
    v.y = v.y > 0 ? v.y * 1.6 : v.y * 0.6;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return colored(g, (_x, y) => mixC(col, mixC(col, [0.9, 0.9, 0.85], 0.25), THREE.MathUtils.smoothstep(y, r * 0.8, r * 1.5)));
}

function lighthouse(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const red = C(0xc8442f), white = C(0xf4ede0), dark = C(0x2d3b38);
  const tower = new THREE.CylinderGeometry(2.2, 3.4, 26, 16, 8);
  tower.translate(0, 13, 0);
  parts.push(colored(tower, (_x, y) => (Math.floor(y / 6.5) % 2 ? red : white)));
  const gallery = new THREE.CylinderGeometry(3.2, 3.2, 0.6, 16); gallery.translate(0, 26.3, 0);
  parts.push(colored(gallery, () => dark));
  const roof = new THREE.ConeGeometry(2.2, 2.2, 12); roof.translate(0, 30.3, 0);
  parts.push(colored(roof, () => red));
  const house = new THREE.BoxGeometry(7, 4, 5); house.translate(5.5, 2, 0);
  parts.push(colored(house, () => white));
  const hroof = new THREE.ConeGeometry(4.6, 2.2, 4); hroof.rotateY(Math.PI / 4); hroof.scale(1.1, 1, 0.8); hroof.translate(5.5, 5.1, 0);
  parts.push(colored(hroof, () => red));
  return merge(parts);
}

function palm(height: number, leanX: number, leanZ: number, seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  const parts: THREE.BufferGeometry[] = [];
  const bark = C(0x8a6e4e), barkDark = C(0x5e4a36), leaf = C(0x4f8a34), leafDark = C(0x2f5a22);
  // Trunk: rings along a curve that leans more towards the top.
  const segs = 12;
  const pt = (t: number) => new THREE.Vector3(leanX * height * t * t, height * t, leanZ * height * t * t);
  for (let s = 0; s < segs; s++) {
    const t0 = s / segs, t1 = (s + 1) / segs;
    const a = pt(t0), b = pt(t1);
    const len = a.distanceTo(b);
    const rad0 = 0.2 * (1 - t0 * 0.45), rad1 = 0.2 * (1 - t1 * 0.45);
    const cyl = new THREE.CylinderGeometry(rad1, rad0 * 1.08, len, 9, 1);
    const dir = b.clone().sub(a).normalize();
    cyl.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    cyl.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    parts.push(colored(cyl, (_x, y) => mixC(bark, barkDark, ((y - a.y) / Math.max(1e-3, b.y - a.y)) > 0.75 ? 0.6 : 0.0)));
  }
  const top = pt(1);
  // Fronds: drooping feathers of leaflets.
  const nf = 9;
  for (let f = 0; f < nf; f++) {
    const ang = (f / nf) * Math.PI * 2 + r() * 0.4;
    const L = height * (0.38 + r() * 0.12);
    const droop = 0.9 + r() * 0.6;
    const dx = Math.cos(ang), dz = Math.sin(ang);
    const pos: number[] = [], cols: number[] = [];
    const NS = 10;
    const rach = (t: number) => new THREE.Vector3(top.x + dx * L * t, top.y + 0.35 * L * t - droop * L * t * t * 0.9, top.z + dz * L * t);
    for (let s = 0; s < NS; s++) {
      const t0 = s / NS, t1 = (s + 1) / NS;
      const a = rach(t0), b = rach(t1);
      const wl = L * 0.32 * Math.sin(Math.PI * Math.min(1, t0 * 1.1 + 0.08));
      for (const side of [-1, 1]) {
        const sx = -dz * side, sz = dx * side;
        const tip = new THREE.Vector3(a.x + sx * wl + dx * wl * 0.4, a.y - wl * 0.55, a.z + sz * wl + dz * wl * 0.4);
        pos.push(a.x, a.y, a.z, b.x, b.y, b.z, tip.x, tip.y, tip.z);
        const c1 = mixC(leaf, leafDark, r() * 0.5);
        for (let k = 0; k < 3; k++) cols.push(...c1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
    g.computeVertexNormals();
    parts.push(g);
  }
  // Coconuts.
  for (let k = 0; k < 3; k++) {
    const s = new THREE.SphereGeometry(0.11, 6, 5);
    const a = (k / 3) * Math.PI * 2;
    s.translate(top.x + Math.cos(a) * 0.15, top.y - 0.2, top.z + Math.sin(a) * 0.15);
    parts.push(colored(s, () => C(0x5a4426)));
  }
  return merge(parts);
}

function volcano(height: number, radius: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const rr = radius * (1 - t) + radius * 0.07 * t;
    const y = height * Math.pow(t, 0.75) * (t > 0.96 ? 0.97 : 1);
    pts.push(new THREE.Vector2(rr, y));
  }
  const g = new THREE.LatheGeometry(pts, 48);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(z, x);
    const k = 1 + (noise2(a * 6, y * 0.02, 5) - 0.5) * 0.18 * (1 - y / height);
    p.setXYZ(i, x * k, y, z * k);
  }
  g.computeVertexNormals();
  const ash = C(0x2a2624), rust = C(0x5a3a2e);
  return colored(g, (_x, y) => mixC(ash, rust, THREE.MathUtils.smoothstep(y, height * 0.65, height)));
}

// Smoke from the volcano: soft puffs on camera-facing quads.
const smokeVertex = /* glsl */ `
attribute vec4 iPuff;      // x, y, z offset along the plume, size
varying vec2 vUv;
varying float vAge;
uniform float uTime;
uniform vec2 uWind;
void main() {
  vUv = uv;
  float age = fract(iPuff.w + uTime * 0.012);
  vAge = age;
  vec3 c = iPuff.xyz + vec3(uWind.x, 0.0, uWind.y) * age * 60.0 + vec3(0.0, age * 260.0, 0.0);
  float size = 40.0 + age * 160.0;
  vec4 mv = viewMatrix * modelMatrix * vec4(c, 1.0);
  mv.xy += position.xy * size;
  gl_Position = projectionMatrix * mv;
}
`;
const smokeFragment = /* glsl */ `
varying vec2 vUv;
varying float vAge;
uniform vec3 uColor;
uniform vec3 uLit;
void main() {
  vec2 d = vUv - 0.5;
  float r = length(d);
  float a = smoothstep(0.5, 0.1, r) * (1.0 - vAge) * smoothstep(0.0, 0.1, vAge) * 0.5;
  vec3 col = mix(uColor, uLit, smoothstep(0.3, -0.3, d.y));
  gl_FragColor = vec4(col * a, a);
  #include <colorspace_fragment>
}
`;

// ---------------------------------------------------------------------------------------------

export interface World {
  group: THREE.Group;
  /** Things whose shadows fall on the plot (palms, the hut). */
  casters: THREE.Object3D[];
  hut: Hut;
  build(beach: BeachId, look: Look, q: number): void;
  update(t: number, windX: number, windZ: number, light: { sun: THREE.Color; horizon: THREE.Color; night: number }): void;
  dispose(): void;
}

export function createWorld(u: Shared): World {
  const group = new THREE.Group();
  group.name = "lowtide-world";
  const litU = { ...u, uSway: { value: 0 }, uEmissive: { value: new THREE.Color(0, 0, 0) } };
  const litMat = new THREE.ShaderMaterial({ vertexShader: litVertex, fragmentShader: litFragment, uniforms: litU, side: THREE.DoubleSide });
  const palmU = { ...u, uSway: { value: 1 }, uEmissive: { value: new THREE.Color(0, 0, 0) } };
  const palmMat = new THREE.ShaderMaterial({ vertexShader: litVertex, fragmentShader: litFragment, uniforms: palmU, side: THREE.DoubleSide });
  const lampU = { ...u, uSway: { value: 0 }, uEmissive: { value: new THREE.Color(0, 0, 0) } };
  const lampMat = new THREE.ShaderMaterial({ vertexShader: litVertex, fragmentShader: litFragment, uniforms: lampU });
  const grassU = { ...u, uGrassBase: { value: new THREE.Color() }, uGrassTip: { value: new THREE.Color() } };
  const grassMat = new THREE.ShaderMaterial({ vertexShader: grassVertex, fragmentShader: grassFragment, uniforms: grassU, side: THREE.DoubleSide });
  const smokeU = { uTime: u.uTime, uWind: u.uWind, uColor: { value: new THREE.Color(0x4a4040) }, uLit: { value: new THREE.Color(0xa08070) } };
  const smokeMat = new THREE.ShaderMaterial({
    vertexShader: smokeVertex, fragmentShader: smokeFragment, uniforms: smokeU, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const glowMat = new THREE.SpriteMaterial({ color: 0xffd9a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  {
    // a soft round glow texture
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const x = c.getContext("2d")!;
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.25, "rgba(255,255,255,0.45)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    glowMat.map = new THREE.CanvasTexture(c);
  }

  const hut = createHut();
  const dyn = new THREE.Group();        // rebuilt per beach
  group.add(hut.group, dyn);
  const casters: THREE.Object3D[] = [hut.group];
  let lampGlow: THREE.Sprite | null = null;
  let beam: THREE.Mesh | null = null;
  let craterGlow: THREE.Sprite | null = null;

  function clear(): void {
    for (const o of [...dyn.children]) {
      dyn.remove(o);
      o.traverse((m) => { const mesh = m as THREE.Mesh; if (mesh.geometry) mesh.geometry.dispose(); });
    }
    casters.length = 1;
    lampGlow = null; beam = null; craterGlow = null;
  }

  function add(geo: THREE.BufferGeometry, mat: THREE.Material = litMat, cast = false): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    dyn.add(m);
    if (cast) casters.push(m);
    return m;
  }

  function grass(beach: BeachId, look: Look, q: number): void {
    const count = Math.round([2200, 6000, 11000][q] * look.grass);
    if (count <= 0) return;
    const r = rng(beach.length * 101 + 7);
    const blade = new THREE.BufferGeometry();
    const S = q === 0 ? 3 : 4;
    const pos: number[] = [], idx: number[] = [];
    for (let s = 0; s <= S; s++) {
      const t = s / S;
      if (s < S) { pos.push(-0.5, t, 0, 0.5, t, 0); }
      else pos.push(0, 1, 0);
    }
    for (let s = 0; s < S - 1; s++) { const a = s * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const a = (S - 1) * 2; idx.push(a, a + 1, a + 2);
    blade.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    blade.setIndex(idx);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = blade.index;
    geo.setAttribute("position", blade.attributes.position);
    const iPos = new Float32Array(count * 3), iParams = new Float32Array(count * 4), iTint = new Float32Array(count);
    let n = 0, tries = 0;
    const hutP = hut.group.position;
    while (n < count && tries < count * 6) {
      tries++;
      // Clump centres on the dunes behind the plot and along the back of the beach.
      const cx = (r() * 2 - 1) * 46;
      const cz = BEACH_BACK + 3 + r() * (-HALF - 1.2 - BEACH_BACK - 3);
      const behind = -HALF - cz;   // metres behind the plot's back edge
      const side = Math.max(0, Math.abs(cx) - HALF);
      if (behind < 1.2 && side < 2.5) continue;
      if (behind < 0.6) continue;
      const mask = fbm2(cx * 0.12, cz * 0.12, 3, 77);
      if (mask < 0.42 - Math.min(0.12, behind * 0.01)) continue;
      if (Math.hypot(cx - hutP.x, cz - hutP.z) < 2.6) continue;
      const blades = 6 + Math.floor(r() * 14);
      const tall = 0.35 + r() * 0.45;
      for (let b = 0; b < blades && n < count; b++) {
        const ang = r() * Math.PI * 2, rad = Math.sqrt(r()) * 0.22;
        const x = cx + Math.cos(ang) * rad, z = cz + Math.sin(ang) * rad;
        iPos[n * 3] = x; iPos[n * 3 + 1] = beachProfile(beach, x, z) - 0.02; iPos[n * 3 + 2] = z;
        iParams[n * 4] = ang + (r() - 0.5) * 0.8;
        iParams[n * 4 + 1] = tall * (0.55 + r() * 0.6);
        iParams[n * 4 + 2] = 0.012 + r() * 0.01;
        iParams[n * 4 + 3] = r() * 6.28;
        iTint[n] = r();
        n++;
      }
    }
    geo.setAttribute("iPos", new THREE.InstancedBufferAttribute(iPos, 3));
    geo.setAttribute("iParams", new THREE.InstancedBufferAttribute(iParams, 4));
    geo.setAttribute("iTint", new THREE.InstancedBufferAttribute(iTint, 1));
    geo.instanceCount = n;
    blade.dispose();
    const m = new THREE.Mesh(geo, grassMat);
    m.frustumCulled = false;
    m.name = "dune-grass";
    dyn.add(m);
  }

  return {
    group, casters, hut,
    build(beach, look, q) {
      clear();
      for (const m of [litMat, palmMat, lampMat, grassMat]) { m.defines = { QUALITY: String(q) }; m.needsUpdate = true; }
      grassU.uGrassBase.value.setHex(look.grassBase);
      grassU.uGrassTip.value.setHex(look.grassTip);

      // The hut at the back of the beach, facing the plot.
      const hx = -HALF - 3.4, hz = -HALF - 2.6;
      hut.group.position.set(hx, beachProfile(beach, hx, hz) - 0.05, hz);
      hut.group.rotation.y = 0.5;
      hut.group.updateMatrixWorld(true);
      grass(beach, look, q);

      const dark = beach === "volcanic", nord = beach === "nordic" || beach === "moonlit";
      const rock = dark ? C(0x1d1a19) : nord ? C(0x4e4a46) : C(0x8a7458);
      const top = beach === "lagoon" ? C(0x3f7a34) : dark ? C(0x2e2a26) : nord ? C(0x4f5a3c) : C(0x7a7a48);

      // A headland on one side of the bay (the other side for the volcanic beach).
      const sgn = beach === "volcanic" ? 1 : -1;
      add(headland(new THREE.Vector2(sgn * 1300, 260), new THREE.Vector2(sgn * 330, 700), 360, beach === "nordic" ? 95 : 70, beach.length * 13, rock, top));
      // A long low one far off on the other side.
      add(headland(new THREE.Vector2(-sgn * 1600, 900), new THREE.Vector2(-sgn * 520, 1500), 500, 38, beach.length * 7 + 1, mixC(rock, top, 0.3), top));
      // Sea stacks and rocks at middle distance.
      const rr = rng(beach.length * 3 + 1);
      const stacks: [number, number, number][] = [[-58, 78, 4.5], [-70, 96, 2.6], [-46, 120, 3.2], [64, 140, 5.5], [80, 150, 2.2]];
      for (const [x, z, s] of stacks) {
        const g = rockGeo(s, Math.floor(rr() * 100), rock);
        g.translate(x * (beach === "lagoon" ? 1.6 : 1), -s * 0.5 - 0.4, z);
        add(g);
      }
      // A few rocks on the beach beside the plot.
      for (const [x, z, s] of [[-HALF - 6.5, 1.5, 0.7], [HALF + 7.5, -1.5, 0.9], [HALF + 5.2, 4.5, 0.45]] as const) {
        const g = rockGeo(s, Math.floor(rr() * 100), rock);
        g.translate(x, beachProfile(beach, x, z) - s * 0.35, z);
        add(g);
      }

      if (look.scenery.includes("lighthouse")) {
        const lh = lighthouse();
        const tipX = sgn * 330 + -sgn * 25, tipZ = 690;
        lh.scale(1, 1, 1);
        const m = add(lh);
        m.position.set(tipX, beach === "nordic" ? 40 : 30, tipZ);
        m.updateMatrixWorld();
        const lampG = new THREE.CylinderGeometry(1.6, 1.6, 2.6, 12); lampG.translate(0, 27.9, 0);
        const lamp = add(colored(lampG, () => [1.0, 0.92, 0.7]), lampMat);
        lamp.position.copy(m.position);
        lamp.updateMatrixWorld();
        lampGlow = new THREE.Sprite(glowMat);
        lampGlow.position.set(tipX, m.position.y + 28, tipZ);
        lampGlow.scale.setScalar(26);
        dyn.add(lampGlow);
        const bg = new THREE.ConeGeometry(14, 260, 24, 1, true);
        bg.translate(0, -130, 0); bg.rotateZ(Math.PI / 2);
        const bm = new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
          uniforms: { uK: { value: 0 } },
          vertexShader: `varying float vX; void main(){ vX = position.x; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
          fragmentShader: `varying float vX; uniform float uK; void main(){ float a = uK * smoothstep(260.0, 0.0, vX) * 0.12; gl_FragColor = vec4(vec3(1.0,0.92,0.75)*a, a);} `,
        });
        beam = new THREE.Mesh(bg, bm);
        beam.position.copy(lampGlow.position);
        dyn.add(beam);
      }
      if (look.scenery.includes("palms")) {
        const spots: [number, number, number, number, number][] = [
          [-HALF - 2.4, -3.2, 7.2, 0.28, 0.12], [HALF + 3.6, -5.8, 8.4, -0.18, 0.2], [-HALF - 7.5, -9.5, 9, 0.1, 0.25],
          [HALF + 9, -11, 7.6, -0.2, 0.1], [-24, -14, 8.5, 0.15, 0.1], [27, -16, 9.5, -0.1, 0.15], [-36, -8, 8, 0.2, 0.05], [39, -10, 7, -0.15, 0.1],
        ];
        spots.forEach(([x, z, h, lx, lz], i) => {
          const g = palm(h, lx, lz, 31 + i * 7);
          g.translate(x, beachProfile(beach, x, z) - 0.1, z);
          add(g, palmMat, i < 2);
        });
        // A small far island with palms.
        const isl = new THREE.SphereGeometry(40, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2);
        isl.scale(1.6, 0.12, 1);
        isl.translate(260, -1.5, 520);
        add(colored(isl, (_x, y) => (y > 1.5 ? C(0x3f7a34) : C(0xf0e6cf))));
        for (let k = 0; k < 6; k++) {
          const g = palm(9 + k % 3 * 2, 0.15 * Math.sin(k), 0.1, 90 + k);
          g.translate(230 + k * 11, 2.5, 515 + (k % 2) * 9);
          add(g, palmMat);
        }
      }
      if (look.scenery.includes("volcano")) {
        const g = volcano(320, 900);
        g.translate(-620, -4, 1250);
        add(g);
        const puffs = 14;
        const pg = new THREE.InstancedBufferGeometry();
        const plane = new THREE.PlaneGeometry(1, 1);
        pg.index = plane.index; pg.setAttribute("position", plane.attributes.position); pg.setAttribute("uv", plane.attributes.uv);
        const ip = new Float32Array(puffs * 4);
        for (let k = 0; k < puffs; k++) { ip[k * 4] = (rr() - 0.5) * 20; ip[k * 4 + 1] = 0; ip[k * 4 + 2] = (rr() - 0.5) * 20; ip[k * 4 + 3] = k / puffs; }
        pg.setAttribute("iPuff", new THREE.InstancedBufferAttribute(ip, 4));
        pg.instanceCount = puffs;
        const sm = new THREE.Mesh(pg, smokeMat);
        sm.position.set(-620, 310, 1250);
        sm.frustumCulled = false;
        sm.renderOrder = 3;
        dyn.add(sm);
        craterGlow = new THREE.Sprite(glowMat.clone());
        craterGlow.material.color.setHex(0xff6a2a);
        craterGlow.position.set(-620, 318, 1250);
        craterGlow.scale.set(140, 60, 1);
        dyn.add(craterGlow);
      }
    },
    update(t, wx, wz, light) {
      hut.update(t, wx, wz);
      const night = light.night;
      const dim = Math.max(night, light.sun.r + light.sun.g + light.sun.b < 3 ? 0.5 : 0);
      if (lampGlow) {
        const blink = 0.55 + 0.45 * Math.max(0, Math.sin(t * 1.4));
        lampGlow.material.opacity = dim * blink;
        lampGlow.visible = dim > 0.01;
        lampU.uEmissive.value.setScalar(dim * 6);
      }
      if (beam) {
        beam.rotation.y = t * 0.9;
        (beam.material as THREE.ShaderMaterial).uniforms.uK.value = night;
        beam.visible = night > 0.3;
      }
      if (craterGlow) craterGlow.material.opacity = 0.5 + 0.2 * Math.sin(t * 0.7);
      smokeU.uLit.value.copy(light.horizon).lerp(light.sun.clone().multiplyScalar(0.25), 0.3);
      smokeU.uColor.value.copy(light.horizon).multiplyScalar(0.35);
    },
    dispose() {
      clear();
      hut.dispose();
      for (const m of [litMat, palmMat, lampMat, grassMat, smokeMat, glowMat]) m.dispose();
    },
  };
}

// Sand pieces with an overhang: the arch and the bridge. Molded damp sand, coloured like the
// beach's own sand (shared uniforms follow ctx.env), with grain. As a piece's integrity falls it
// cracks, sags in the middle and loses bits (the shader does all three), until it is gone.
import * as THREE from "three";
import { Builder, box, extrude, fbm3, jitter, paint, tf, warp, norm } from "./kit";

type Model = (variant: number) => THREE.Object3D;

/** Shared by every sand piece: the beach's sand colours (linear). */
export const sandUniforms = {
  uSandDry: { value: new THREE.Color(0.75, 0.62, 0.42) },
  uSandWet: { value: new THREE.Color(0.45, 0.35, 0.22) },
};

const HEAD = /* glsl */ `
uniform float uIntegrity;
uniform float uSpan;
uniform float uSeed;
uniform float uHeight;
uniform float uWaterY;
varying vec3 vSandPos;
varying float vSandWorldY;
float sHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float sNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(sHash(i), sHash(i + vec3(1,0,0)), f.x), mix(sHash(i + vec3(0,1,0)), sHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(sHash(i + vec3(0,0,1)), sHash(i + vec3(1,0,1)), f.x), mix(sHash(i + vec3(0,1,1)), sHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`;

/** Sagging: the middle of the span drops as the piece weakens (feet stay put). */
const SAG = /* glsl */ `
  float sagK = pow(1.0 - uIntegrity, 1.6);
  float sx = clamp(transformed.x / uSpan, -1.0, 1.0);
  float mid = 1.0 - sx * sx;
  transformed.y -= sagK * 0.07 * mid * smoothstep(0.03, 0.15, transformed.y);
  vSandPos = transformed;
  vSandWorldY = (modelMatrix * vec4(transformed, 1.0)).y;
`;

/** Bits missing: chunks that break away as integrity falls, the top first (crenels go early). */
const HOLES = /* glsl */ `
  float lost = 1.0 - uIntegrity;
  float topBias = smoothstep(0.0, uHeight, vSandPos.y) - 0.5;
  float hn = sNoise(vSandPos * 14.0 + uSeed) * 0.6 + sNoise(vSandPos * 45.0 + uSeed) * 0.3 + sNoise(vSandPos * 140.0) * 0.1;
  if (hn < lost * 1.05 - 0.2 + topBias * 0.6 * lost) discard;
`;

function patch(shader: THREE.WebGLProgramParametersWithUniforms, u: Record<string, THREE.IUniform>, color: boolean) {
  Object.assign(shader.uniforms, u);
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\n" + HEAD)
    .replace("#include <begin_vertex>", "#include <begin_vertex>\n" + SAG);
  shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\n" + HEAD + "uniform vec3 uSandDry; uniform vec3 uSandWet;");
  if (color) {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <color_fragment>",
      /* glsl */ `#include <color_fragment>
      ${HOLES}
      // Molded sand, like the packed sand of the plot: a touch darker than dry, wetter at the
      // foot where it wicks water up, and soaked up to the waterline when it stands in water.
      float damp = 0.22 + 0.3 * (1.0 - smoothstep(0.0, 0.05, vSandPos.y));
      float soaked = 1.0 - smoothstep(uWaterY + 0.005, uWaterY + 0.045, vSandWorldY);
      vec3 sand = mix(uSandDry, uSandWet, max(damp, soaked));
      // Grain: gentle, the same calm grain as the beach; thin layers like a cut through a mold.
      float g1 = sHash(floor(vSandPos * 900.0));
      float g2 = sNoise(vSandPos * 160.0);
      float strata = sin(vSandPos.y * 150.0 + sNoise(vSandPos * vec3(4.0, 1.0, 4.0)) * 5.0);
      sand *= 0.95 + 0.08 * g2 + 0.03 * strata + (g1 > 0.95 ? 0.08 : 0.0) - (g1 < 0.03 ? 0.1 : 0.0);
      // Cracks: thin dark lines that appear as it weakens.
      float cn = abs(sNoise(vSandPos * 22.0 + uSeed * 3.0) - 0.5);
      float crack = (1.0 - smoothstep(0.0, 0.025 * lost + 0.002, cn)) * smoothstep(0.08, 0.35, lost);
      sand = mix(sand, uSandWet * 0.35, crack * 0.85);
      // The inside of a broken bit is darker (wet and in shadow).
      if (!gl_FrontFacing) sand = mix(uSandWet, uSandDry, 0.25) * 0.75 * (0.85 + 0.3 * g2);
      diffuseColor.rgb = sand * vColor.rgb;
      `,
    );
  } else {
    shader.fragmentShader = shader.fragmentShader.replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\n" + HOLES);
  }
}

/** One material per piece (its own integrity), sharing one compiled program. */
export function pieceMaterials(seed: number): { mat: THREE.MeshStandardMaterial; depth: THREE.MeshDepthMaterial; integrity: { value: number } } {
  const integrity = { value: 1 };
  const own = { uIntegrity: integrity, uSpan: { value: 0.42 }, uHeight: { value: 0.5 }, uSeed: { value: seed % 97 }, uWaterY: { value: -10 }, ...sandUniforms };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
  mat.userData.waterY = own.uWaterY;
  mat.onBeforeCompile = (s) => patch(s, own, true);
  mat.customProgramCacheKey = () => "sandpiece";
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.onBeforeCompile = (s) => patch(s, own, false);
  depth.customProgramCacheKey = () => "sandpiecedepth";
  mat.userData.span = own.uSpan;
  mat.userData.height = own.uHeight;
  return { mat, depth, integrity };
}

/** Outline points along a polyline, subdivided so the piece can bend. */
function dense(pts: [number, number][], step = 0.02): THREE.Vector2[] {
  const out: THREE.Vector2[] = [];
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length];
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 1e-6) continue; // no doubled points: they upset the triangulation
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = 0; k < n; k++) out.push(new THREE.Vector2(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n));
  }
  return out;
}

/** Hand-molded: soften every surface with a little noise, and shade by ambient occlusion-ish height. */
function handmade(g: THREE.BufferGeometry, seed: number): THREE.BufferGeometry {
  jitter(g, 0.004, 22, seed);
  return paint(g, (x, y, z) => {
    const k = 0.9 + 0.1 * Math.min(1, y / 0.08) + 0.04 * (fbm3(x * 30, y * 30, z * 30, 2, seed) - 0.5);
    return [k, k, k];
  });
}

const arch: Model = () => {
  const b = new Builder();
  const W = 0.42, H = 0.5, D = 0.2, R = 0.2, foot = 0.05;
  // Outline: two feet joined by a round arch, a flat top with three crenels.
  const pts: [number, number][] = [[-W, 0], [-R, 0]];
  for (let i = 0; i <= 16; i++) { const a = Math.PI - (i / 16) * Math.PI; pts.push([Math.cos(a) * R, H * 0.62 - R + Math.sin(a) * R]); }
  pts.push([R, 0], [W, 0]);
  // Crenels along the top: five blocks, the odd ones lower.
  for (let k = 0; k < 5; k++) {
    const x0 = W - (k * 2 * W) / 5, x1 = x0 - (2 * W) / 5, h = k % 2 ? H - 0.055 : H;
    pts.push([x0, h], [x1, h]);
  }
  const shape = new THREE.Shape(dense(pts));
  const g = extrude(shape, D, 0.012, 4);
  warp(g, (v) => { v.x *= 1 - 0.04 * (v.y / H); v.z *= 1 + 0.12 * (1 - v.y / H); }); // wider at the feet
  const pm = pieceMaterials(1);
  b.add(handmade(g, 3), pm.mat);
  void foot;
  return withDepth(b.done("arch"), pm.depth);
};

const bridge: Model = () => {
  const b = new Builder();
  const L = 0.62, H = 0.24, D = 0.26, T = 0.06;
  // A low arch under a deck, with ramps down to the sand at both ends.
  const pts: [number, number][] = [[-L, 0], [-L * 0.62, 0]];
  for (let i = 0; i <= 18; i++) { const a = Math.PI - (i / 18) * Math.PI; pts.push([Math.cos(a) * L * 0.62, Math.sin(a) * (H - T)]); }
  pts.push([L * 0.62, 0], [L, 0], [L * 0.62, H], [-L * 0.62, H]);
  const g = extrude(new THREE.Shape(dense(pts)), D, 0.01, 4);
  const pm = pieceMaterials(2);
  pm.mat.userData.span.value = L;
  b.add(handmade(g, 7), pm.mat);
  // Low parapets along both edges of the deck.
  for (const s of [-1, 1]) {
    const p = norm(new THREE.BoxGeometry(L * 1.2, 0.05, 0.035, 24, 2, 2));
    tf(p, [0, H + 0.022, s * (D / 2 - 0.012)]);
    // Little gaps like crenels.
    warp(p, (v) => { if (v.y > H + 0.03 && Math.sin(v.x * 34) > 0.3) v.y = H + 0.03; });
    b.add(handmade(p, 11 + s), pm.mat);
  }
  return withDepth(b.done("bridge"), pm.depth);
};

function withDepth(g: THREE.Group, depth: THREE.Material): THREE.Group {
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).customDepthMaterial = depth; });
  g.userData.piece = true;
  return g;
}

/** Give a model of a piece its own materials (its own integrity); returns the integrity uniform. */
export function ownPieceMaterials(obj: THREE.Object3D, kind: string, seed: number): { value: number } {
  const pm = pieceMaterials(seed);
  pm.mat.userData.span.value = PIECE_SPAN[kind] ?? 0.42;
  pm.mat.userData.height.value = kind === "bridge" ? 0.3 : 0.5;
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) { m.material = pm.mat; m.customDepthMaterial = pm.depth; }
  });
  obj.userData.waterY = pm.mat.userData.waterY;
  return pm.integrity;
}

export const PIECE_MODELS = { arch, bridge } satisfies Record<string, Model>;
/** Half the span of each piece, for the sag. */
export const PIECE_SPAN: Record<string, number> = { arch: 0.42, bridge: 0.62 };

void box;

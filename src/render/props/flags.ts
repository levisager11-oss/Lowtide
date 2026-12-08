// Flags: the ten designs, painted on canvas, and the cloth material that waves in the wind
// (the waving happens in the vertex shader, so a hundred flags cost nothing on the CPU).
import * as THREE from "three";
import { FLAGS, type FlagId } from "../../core/catalog";
import { canvasTex, material, speckle } from "./kit";

/** Size of the cloth (m). It hangs from the pole at x = 0 and reaches to x = CLOTH_W. */
export const CLOTH_W = 0.25;
export const CLOTH_H = 0.165;

/** Shared by every flag: time and wind strength (m/s). */
export const flagUniforms = { uTime: { value: 0 }, uWind: { value: 3 } };

const W = 256, H = 166;

const red = "#e2341f", white = "#fbf6ea", navy = "#1d3f7a", teal = "#13838a", yellow = "#ffc928", foam = "#7fe0cc", black = "#1d1d1f", orange = "#ff8a1a";

function star(c: CanvasRenderingContext2D, x: number, y: number, r: number, inner = 0.42) {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? r * inner : r;
    c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  c.closePath();
  c.fill();
}

const DESIGNS: Record<FlagId, (c: CanvasRenderingContext2D) => void> = {
  red: (c) => { c.fillStyle = red; c.fillRect(0, 0, W, H); },
  stripes: (c) => {
    for (let i = 0; i < 7; i++) { c.fillStyle = i % 2 ? white : red; c.fillRect(0, (i * H) / 7, W, H / 7 + 1); }
  },
  checker: (c) => {
    for (let i = 0; i < 8; i++) for (let j = 0; j < 5; j++) { c.fillStyle = (i + j) % 2 ? black : white; c.fillRect((i * W) / 8, (j * H) / 5, W / 8 + 1, H / 5 + 1); }
  },
  sun: (c) => {
    c.fillStyle = teal; c.fillRect(0, 0, W, H);
    c.fillStyle = yellow;
    c.save(); c.translate(W * 0.5, H * 0.5);
    for (let i = 0; i < 12; i++) { c.rotate(Math.PI / 6); c.beginPath(); c.moveTo(-8, -34); c.lineTo(0, -62); c.lineTo(8, -34); c.fill(); }
    c.beginPath(); c.arc(0, 0, 30, 0, Math.PI * 2); c.fill();
    c.restore();
  },
  wave: (c) => {
    c.fillStyle = white; c.fillRect(0, 0, W, H);
    c.fillStyle = teal;
    c.beginPath(); c.moveTo(0, H);
    for (let x = 0; x <= W; x += 4) c.lineTo(x, H * 0.55 + Math.sin(x / 26) * 16);
    c.lineTo(W, H); c.fill();
    c.fillStyle = foam;
    c.beginPath(); c.moveTo(0, H);
    for (let x = 0; x <= W; x += 4) c.lineTo(x, H * 0.75 + Math.sin(x / 20 + 1.5) * 10);
    c.lineTo(W, H); c.fill();
    // A curl of foam on the crest.
    c.strokeStyle = white; c.lineWidth = 7; c.beginPath(); c.arc(W * 0.62, H * 0.46, 18, Math.PI * 0.9, Math.PI * 2.1); c.stroke();
  },
  star: (c) => {
    c.fillStyle = navy; c.fillRect(0, 0, W, H);
    c.fillStyle = white; star(c, W * 0.5, H * 0.52, 56);
  },
  crab: (c) => {
    c.fillStyle = yellow; c.fillRect(0, 0, W, H);
    c.fillStyle = red; c.strokeStyle = red; c.lineWidth = 9; c.lineCap = "round";
    const x = W / 2, y = H * 0.58;
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(x + s * 30, y + 4 + k * 10); c.lineTo(x + s * 62, y + 12 + k * 14); c.lineTo(x + s * 70, y + 30 + k * 12); c.stroke(); }
      c.beginPath(); c.moveTo(x + s * 30, y - 10); c.lineTo(x + s * 58, y - 36); c.stroke();
      c.beginPath(); c.arc(x + s * 62, y - 50, 16, s > 0 ? 0.6 : Math.PI - 2.2, s > 0 ? 2.2 + 0.6 : Math.PI + 0.6 - 0.0); c.lineTo(x + s * 62, y - 50); c.fill();
    }
    c.beginPath(); c.ellipse(x, y, 40, 28, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = white;
    for (const s of [-1, 1]) { c.beginPath(); c.arc(x + s * 14, y - 30, 8, 0, Math.PI * 2); c.fill(); }
    c.fillStyle = black;
    for (const s of [-1, 1]) { c.beginPath(); c.arc(x + s * 14, y - 30, 4, 0, Math.PI * 2); c.fill(); }
  },
  skull: (c) => {
    c.fillStyle = black; c.fillRect(0, 0, W, H);
    c.fillStyle = white;
    const x = W / 2, y = H * 0.44;
    c.save(); c.translate(x, y + 10);
    for (const r of [0.6, -0.6]) {
      c.save(); c.rotate(r); c.fillRect(-64, -7, 128, 14);
      for (const s of [-1, 1]) { c.beginPath(); c.arc(s * 64, -7, 9, 0, Math.PI * 2); c.arc(s * 64, 7, 9, 0, Math.PI * 2); c.fill(); }
      c.restore();
    }
    c.restore();
    c.beginPath(); c.arc(x, y - 8, 34, 0, Math.PI * 2); c.fill();
    c.fillRect(x - 20, y + 14, 40, 20);
    c.fillStyle = black;
    for (const s of [-1, 1]) { c.beginPath(); c.arc(x + s * 13, y - 6, 9, 0, Math.PI * 2); c.fill(); }
    c.beginPath(); c.moveTo(x, y + 4); c.lineTo(x - 5, y + 13); c.lineTo(x + 5, y + 13); c.fill();
    for (let k = -2; k <= 2; k++) c.fillRect(x + k * 8 - 1, y + 22, 2, 12);
  },
  rainbow: (c) => {
    const cols = ["#d8423a", orange, yellow, "#5fae5a", "#3b7cc4", "#6a4ea8"];
    cols.forEach((col, i) => { c.fillStyle = col; c.fillRect(0, (i * H) / 6, W, H / 6 + 1); });
  },
  lifeguard: (c) => {
    c.fillStyle = red; c.fillRect(0, 0, W, H / 2);
    c.fillStyle = yellow; c.fillRect(0, H / 2, W, H / 2);
  },
};

/** The cloth texture of a flag design (fabric weave, a stitched hem, a little sun-fade). */
export function flagTexture(id: FlagId): THREE.Texture {
  return canvasTex("flag:" + id, W, H, (c) => {
    DESIGNS[id](c);
    // Weave.
    c.globalAlpha = 0.045;
    c.fillStyle = "#000";
    for (let y = 0; y < H; y += 3) c.fillRect(0, y, W, 1);
    c.fillStyle = "#fff";
    for (let x = 0; x < W; x += 3) c.fillRect(x, 0, 1, H);
    c.globalAlpha = 1;
    speckle(c, W, H, 0.1, id.length);
    // The sleeve round the pole and a stitched hem.
    c.fillStyle = "rgba(0,0,0,0.18)"; c.fillRect(0, 0, 10, H);
    c.strokeStyle = "rgba(255,255,255,0.35)"; c.setLineDash([5, 4]); c.lineWidth = 1.5;
    c.strokeRect(4, 4, W - 8, H - 8);
    // The free end is a little frayed and faded.
    const g = c.createLinearGradient(W * 0.7, 0, W, 0);
    g.addColorStop(0, "rgba(255,240,220,0)"); g.addColorStop(1, "rgba(255,240,220,0.06)");
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  });
}

/** The waving part of the vertex shader: cloth hangs from x = 0 (the pole) to x = CLOTH_W. */
const WAVE = /* glsl */ `
uniform float uTime;
uniform float uWind;
vec3 flagWave(vec3 p, out vec3 nrm) {
  float u = clamp(p.x / ${CLOTH_W.toFixed(4)}, 0.0, 1.0);
  float vv = p.y / ${CLOTH_H.toFixed(4)};
  float ph = modelMatrix[3].x * 3.1 + modelMatrix[3].z * 1.7;
  float k = clamp(uWind / 7.0, 0.25, 1.0);
  float sp = 6.0 + 7.0 * k;
  float amp = (0.016 + 0.022 * k) * (u * 0.85 + u * u * 0.3);
  float w = u * 7.0 - uTime * sp + ph + vv * 1.4;
  float s = sin(w) + 0.3 * sin(w * 2.3 + vv * 3.0 - uTime * 2.0);
  float ds = (cos(w) + 0.69 * cos(w * 2.3 + vv * 3.0 - uTime * 2.0)) * 8.0 / ${CLOTH_W.toFixed(4)};
  p.z += amp * s;
  // In a calm the cloth hangs: the free end droops towards the pole.
  float calm = 1.0 - k;
  p.y -= calm * u * u * 0.08;
  p.x -= calm * u * u * 0.06;
  // The free edge lifts and drops with the wave, so the cloth billows.
  p.y += amp * 0.35 * cos(w * 0.5 + 0.7);
  nrm = normalize(vec3(-amp * ds, 0.0, 1.0));
  return p;
}
`;

function patch(shader: THREE.WebGLProgramParametersWithUniforms, normals: boolean) {
  shader.uniforms.uTime = flagUniforms.uTime;
  shader.uniforms.uWind = flagUniforms.uWind;
  shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\n" + WAVE);
  if (normals) {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <beginnormal_vertex>",
      "vec3 flagN; vec3 flagP = flagWave(position, flagN);\nvec3 objectNormal = flagN;\n#ifdef USE_TANGENT\nvec3 objectTangent = vec3( tangent.xyz );\n#endif",
    );
    shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", "vec3 transformed = flagP;");
  } else {
    shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", "vec3 flagN; vec3 transformed = flagWave(position, flagN);");
  }
}

/** The cloth material for a design (shared). */
export function clothMaterial(id: FlagId): THREE.MeshStandardMaterial {
  return material("cloth:" + id, () => {
    const m = new THREE.MeshStandardMaterial({ map: flagTexture(id), roughness: 0.9, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => patch(s, true);
    m.customProgramCacheKey = () => "flagcloth";
    return m;
  });
}

/** The shadow of the cloth waves along with it. */
export function clothDepthMaterial(): THREE.MeshDepthMaterial {
  return material("cloth:depth", () => {
    const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => patch(s, false);
    m.customProgramCacheKey = () => "flagclothdepth";
    return m;
  });
}

export function flagId(variant: number): FlagId {
  return FLAGS[((variant % FLAGS.length) + FLAGS.length) % FLAGS.length];
}

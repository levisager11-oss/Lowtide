// Small warm lights standing in the scene (a torch by the boardwalk, the hut's lamp, the lanterns
// and torches players placed) that light the sand, the water and the scenery around them once it
// gets dark. Scenery fills `sceneryLights` when it builds a beach; the renderer adds the players'
// lights (LIGHT_THINGS in src/core/catalog.ts), picks the LIGHT_N most relevant each frame and
// hands them to every shader through these uniforms, declared in GLOBALS (shaders/common.ts):
//
//   uniform vec4 uLightPos[8];   // xyz: world position of the flame (m), w: reach on the ground (m); w <= 0: unused
//   uniform vec3 uLightCol[8];   // linear colour times strength right now (flicker and darkness included)
//   uniform float uLightAmt;     // the shared darkness: 0 in bright daylight .. 1 at night (see below)
//
// and a ready-made helper in the LIGHTS chunk (shaders/common.ts), also included with GLOBALS users
// who want it:
//
//   vec3 pointLights(vec3 wp, vec3 N)   // the light arriving at a surface (multiply by albedo)
//
// The falloff is soft (a smooth pool that ends at `radius`), with a little wrap so the pools read
// on the sand's slopes. Strength already follows how dark it is (night, low sun): a lamp in the
// middle of a sunny afternoon adds nothing.
import * as THREE from "three";
import type { Sim } from "../core/contracts";
import { LIGHT_THINGS } from "../core/catalog";
import { TOY } from "../core/constants";

/**
 * How dark it is, shared by everything that lights a flame: 0 in bright daylight .. 1 at night.
 * One rule for the whole picture: night beaches are 1; by day it rises as the sun sinks (from
 * about 33 degrees down), so torches and lanterns are already glowing in golden-hour and sunset
 * light, and burn fully once the sun touches the horizon.
 *
 * The renderer sets it once per frame. It is the very object behind the `uLightAmt` uniform in
 * GLOBALS (shaders/common.ts): shaders that include GLOBALS and take their uniforms from the
 * shared set already have it; anything else can put `uLightAmt: DARKNESS` in its own uniforms or
 * read `DARKNESS.value` in JavaScript. Suggested use: flames visible when > 0.02, their glow
 * (emissive, sprites, light) times the value.
 */
export const DARKNESS = { value: 0 };

/** The darkness rule (see DARKNESS): sunY is the sun's (or moon's) direction's y, night the look's night. */
export function darknessOf(sunY: number, night: number): number {
  const t = Math.min(1, Math.max(0, (0.55 - sunY) / 0.5));
  return Math.max(night, t * t * (3 - 2 * t));
}

export interface GlowLight {
  /** World position of the flame or bulb (m). */
  x: number;
  y: number;
  z: number;
  /** Linear colour. */
  color: THREE.Color;
  /** How far its light reaches on the ground (m). */
  radius: number;
  /** 0..1 strength right now (flicker is the owner's job). */
  power: number;
}

/** Lights that belong to the scenery of the beach on show. Cleared and refilled by createWorld's build(). */
export const sceneryLights: GlowLight[] = [];

/** How many lights the shaders know about. */
export const LIGHT_N = 8;

const LANTERN = new THREE.Color(1.0, 0.62, 0.3);
const TORCH = new THREE.Color(1.0, 0.48, 0.16);

/** Height of the flame above a thing's foot, per kind (times the thing's scale), at toy scale: the
 *  props' life-size models (props/stakes.ts, props/garden.ts) times TOY. Lantern (0.6 m tall): the
 *  candle in its glass (0.25 m); torch: the flame's centre (base 0.505, tip 0.58 m). Heights from the
 *  props' models, life size. */
const FLAME_Y: Record<string, number> = { lantern: 0.25 * TOY, torch: 0.54 * TOY };

interface Cand { x: number; y: number; z: number; r: number; g: number; b: number; radius: number; score: number; }

/**
 * Fill the light uniforms. darkness: 0 day .. 1 night. focus: where the camera looks (lights near it win).
 */
export function updateLights(
  sim: Sim, time: number, darkness: number, focus: THREE.Vector3,
  pos: THREE.Vector4[], col: THREE.Vector3[],
): void {
  const cands: Cand[] = [];
  if (darkness > 0.01) {
    for (const t of sim.things) {
      if (!LIGHT_THINGS.includes(t.kind)) continue;
      if (t.state === "gone" || t.state === "buried") continue;
      const torch = t.kind === "torch";
      const s = t.scale || 1;
      // A fallen light is out.
      const up = t.state === "fallen" ? 0 : 1 - Math.min(1, Math.max(0, (t.tilt - 0.35) / 0.3));
      if (up <= 0.01) continue;
      // Flicker: two slow noises and a quick one, different for each light.
      const ph = t.id * 1.618;
      const fl = torch
        ? 0.82 + 0.1 * Math.sin(time * 7.3 + ph) + 0.06 * Math.sin(time * 13.1 + ph * 2.1) + 0.04 * Math.sin(time * 23.7 + ph * 0.7)
        : 0.93 + 0.04 * Math.sin(time * 3.1 + ph) + 0.03 * Math.sin(time * 8.9 + ph * 1.3);
      const c = torch ? TORCH : LANTERN;
      const k = (torch ? 2.6 : 1.9) * fl * up * s;
      const tiltX = Math.sin(t.tiltDir) * t.tilt * 0.6, tiltZ = Math.cos(t.tiltDir) * t.tilt * 0.6;
      const fy = (FLAME_Y[t.kind] ?? 0.4) * s;
      cands.push({
        x: t.x + tiltX * fy, y: t.y + fy * (1 - t.tilt * 0.5), z: t.z + tiltZ * fy,
        r: c.r * k, g: c.g * k, b: c.b * k, radius: (torch ? 2.6 : 1.9) * TOY * Math.sqrt(s), score: 0,
      });
    }
    for (const l of sceneryLights) {
      if (l.power <= 0) continue;
      cands.push({ x: l.x, y: l.y, z: l.z, r: l.color.r * l.power, g: l.color.g * l.power, b: l.color.b * l.power, radius: l.radius, score: 0 });
    }
  }
  // The most relevant: bright and close to where the camera looks.
  for (const c of cands) {
    const d = Math.hypot(c.x - focus.x, c.z - focus.z);
    c.score = (c.r + c.g + c.b) * c.radius / (1 + d * 0.25);
  }
  cands.sort((a, b) => b.score - a.score);
  for (let i = 0; i < LIGHT_N; i++) {
    const c = cands[i];
    if (!c) { pos[i].set(0, 0, 0, 0); col[i].set(0, 0, 0); continue; }
    pos[i].set(c.x, c.y, c.z, c.radius);
    col[i].set(c.r * darkness, c.g * darkness, c.b * darkness);
  }
}

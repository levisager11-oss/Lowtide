// One set of uniform objects shared by every Lowtide material: updated once per frame, seen by all.
import * as THREE from "three";

const v3 = () => ({ value: new THREE.Vector3() });
const col = () => ({ value: new THREE.Color() });
const num = (v = 0) => ({ value: v });

export function createShared() {
  return {
    uTime: num(),
    uSunDir: { value: new THREE.Vector3(0, 0.2, 1).normalize() },
    uSunColor: col(),
    uZenith: col(),
    uHorizon: col(),
    uGlow: col(),
    uAmbient: col(),
    uBounce: col(),
    uCloudLit: col(),
    uCloudShade: col(),
    uCloudCover: num(0.3),
    uCloudSharp: num(0.5),
    uDiscCos: num(0.9996),
    uDiscIntensity: num(30),
    uDiscColor: col(),
    uNight: num(),
    uStars: num(),
    uBiolum: num(),
    uFogDensity: num(0.004),
    uWind: { value: new THREE.Vector2() },
    uWaterScatter: col(),
    uAbsorb: v3(),
    uFoamColor: col(),
    uSiltColor: col(),
    uSeaLevel: num(-0.42),
    uSwell: num(0.05),
    uFronts: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
    uLanded: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
    uWetLine: num(-0.3),
    // Plot grids.
    uHeight: { value: null as THREE.Texture | null },
    uWater: { value: null as THREE.Texture | null },
    uSilt: { value: null as THREE.Texture | null },
    uSurface: { value: null as THREE.Texture | null },
    uShade: { value: null as THREE.Texture | null },
    uSmooth: { value: null as THREE.Texture | null },
    // Shadows of things.
    uPropShadow: { value: null as THREE.Texture | null },
    uPropShadowMatrix: { value: new THREE.Matrix4() },
    uPropShadowOn: num(0),
    uPropShadowTexel: { value: new THREE.Vector2(1 / 1024, 1 / 1024) },
    // Sand.
    uSandDry: col(),
    uSandDamp: col(),
    uSandWet: col(),
    uSandSpeck: col(),
    uGrain: num(1),
    uGlitter: num(1),
    uGlitterTint: col(),
    uCursor: { value: new THREE.Vector4() },
    uCursorColor: { value: new THREE.Color(1, 1, 1) },
    uHutMin: { value: new THREE.Vector3(1000, 1000, 1000) },
    uHutMax: { value: new THREE.Vector3(1000, 1000, 1000) },
    // Sea.
    uBodyNear: num(30),
    uBodyFar: num(62),
    // Look additions: built sand, the sprinkle of pebbles and shell crumbs, water by depth.
    uSandPacked: col(),
    uPebbles: num(1),
    uPebbleColor: col(),
    uShellColor: col(),
    uWaterShallow: col(),
    uWaterMid: col(),
    uWaterDeep: col(),
    uSeaFar: col(),
    uCaustics: num(1),
    // Warm point lights (see lights.ts).
    uLightPos: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
    uLightCol: { value: Array.from({ length: 8 }, () => new THREE.Vector3()) },
    uLightAmt: num(0),
  };
}

export type Shared = ReturnType<typeof createShared>;

/** Defines for a quality level, for every Lowtide shader. */
export function qualityDefines(q: number): Record<string, string> {
  return { QUALITY: String(q) };
}

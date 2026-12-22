// The scenery's materials, made once and shared by every beach (rebuilt geometry only).
import * as THREE from "three";
import type { Shared } from "../uniforms";
import { blobFragment, blobVertex, lifeFragment, lifeVertex, sceneryFragment, sceneryVertex } from "../shaders/lit";

export interface SceneryMaterials {
  /** Merged static scenery (trees sway by their aMat.x). */
  land: THREE.ShaderMaterial;
  /** Instanced plants, stones on land. */
  plants: THREE.ShaderMaterial;
  /** Instanced sea plants, coral (sway with the swell). */
  sea: THREE.ShaderMaterial;
  /** Flames and bulbs. */
  glow: THREE.ShaderMaterial;
  blob: THREE.ShaderMaterial;
  life: THREE.ShaderMaterial;
  setQuality(q: number): void;
  setEmissive(k: number): void;
  setSeaGlow(c: THREE.Color): void;
  setDay(d: number): void;
  all(): THREE.Material[];
  dispose(): void;
}

export function createSceneryMaterials(u: Shared): SceneryMaterials {
  const common = {};
  const emissive = { value: 0 };
  const day = { value: 1 };
  const make = (defines: Record<string, string>, extra: Record<string, { value: unknown }> = {}) =>
    new THREE.ShaderMaterial({
      vertexShader: sceneryVertex, fragmentShader: sceneryFragment,
      uniforms: { ...u, ...common, uSwayAmp: { value: 1 }, uGlowTint: { value: new THREE.Color(0, 0, 0) }, uEmissive: emissive, ...extra },
      defines: { QUALITY: "1", ...defines }, side: THREE.DoubleSide,
    });
  const land = make({});
  const plants = make({ INSTANCED: "" });
  const sea = make({ INSTANCED: "", SEA: "" });
  // What the shadow pass draws them with: the same shape and sway, no colour (and so no reading of
  // the very shadow map being drawn).
  const depthOf = (m: THREE.ShaderMaterial): THREE.ShaderMaterial => {
    const d = new THREE.ShaderMaterial({
      vertexShader: sceneryVertex, fragmentShader: "void main() { gl_FragColor = vec4(1.0); }",
      uniforms: m.uniforms, defines: { ...m.defines }, side: THREE.DoubleSide, colorWrite: false,
    });
    m.userData.depth = d;
    return d;
  };
  const depths = [land, plants, sea].map(depthOf);
  // Leaves and lace are cut out in the shader: their edges are as smooth as every other edge.
  for (const m of [land, plants, sea]) m.alphaToCoverage = true;
  const glow = make({ EMISSIVE: "" });
  const blob = new THREE.ShaderMaterial({
    vertexShader: blobVertex, fragmentShader: blobFragment, uniforms: { ...u },
    transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const life = new THREE.ShaderMaterial({
    vertexShader: lifeVertex, fragmentShader: lifeFragment, uniforms: { ...u, ...common, uDay: day }, side: THREE.DoubleSide,
    defines: { QUALITY: "1" },
  });
  const mats = [land, plants, sea, glow, blob, life];
  return {
    land, plants, sea, glow, blob, life,
    setQuality(q) { for (const m of mats) { m.defines = { ...m.defines, QUALITY: String(q) }; m.needsUpdate = true; } },
    setEmissive(k) { emissive.value = k; },
    setSeaGlow(c) { (sea.uniforms.uGlowTint.value as THREE.Color).copy(c); },
    setDay(d) { day.value = d; },
    all: () => mats,
    dispose() { for (const m of [...mats, ...depths]) m.dispose(); },
  };
}

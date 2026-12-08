// A tiny environment map made from the scene's own light (sky, low sun, sand below), so metal,
// glass and glazes reflect the beach they lie on. Rebuilt only when the light changes noticeably.
import * as THREE from "three";
import type { RenderEnv } from "../../core/contracts";

export interface EnvMapper {
  texture: THREE.Texture | null;
  /** Rebuild if the light changed; returns true when a new texture was made. */
  update(env: RenderEnv): boolean;
  dispose(): void;
}

export function createEnvMapper(gl: THREE.WebGLRenderer): EnvMapper {
  let rt: THREE.WebGLRenderTarget | null = null;
  let key = "";
  const pm = new THREE.PMREMGenerator(gl);

  const geo = new THREE.SphereGeometry(10, 48, 24);
  const colors = new Float32Array(geo.attributes.position.count * 3);
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }));
  const sun = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const scene = new THREE.Scene();
  scene.add(dome, sun);

  const d = new THREE.Vector3(), c = new THREE.Color(), h = new THREE.Color();

  function build(env: RenderEnv): void {
    const p = geo.attributes.position;
    const sunDir = env.sunDir.clone().normalize();
    for (let i = 0; i < p.count; i++) {
      d.set(p.getX(i), p.getY(i), p.getZ(i)).normalize();
      if (d.y >= 0) {
        // Sky: deeper above, hazy and warm towards the horizon, brighter around the sun.
        h.copy(env.fogColor).lerp(env.sunColor, 0.25);
        c.copy(env.skyColor).lerp(h, Math.pow(1 - d.y, 3));
        const glow = Math.pow(Math.max(0, d.dot(sunDir)), 6);
        c.lerp(env.sunColor, glow * 0.7);
      } else {
        // Sand below, lit by the sun.
        c.copy(env.sandDry).multiplyScalar(0.55).lerp(env.fogColor, Math.pow(1 + d.y, 6) * 0.5);
      }
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    geo.attributes.color.needsUpdate = true;
    sun.position.copy(sunDir).multiplyScalar(8);
    (sun.material as THREE.MeshBasicMaterial).color.copy(env.sunColor).multiplyScalar(8 * (1 - env.night * 0.7));
    const next = pm.fromScene(scene, 0.02);
    rt?.dispose();
    rt = next;
  }

  return {
    get texture() { return rt ? rt.texture : null; },
    update(env) {
      const q = (x: number) => Math.round(x * 20);
      const k = [env.skyColor.r, env.skyColor.g, env.skyColor.b, env.sunColor.r, env.sunColor.g, env.sunColor.b,
        env.sunDir.x, env.sunDir.y, env.sunDir.z, env.sandDry.r, env.night].map(q).join(",");
      if (k === key) return false;
      key = k;
      build(env);
      return true;
    },
    dispose() {
      rt?.dispose();
      pm.dispose();
      geo.dispose();
      (dome.material as THREE.Material).dispose();
      sun.geometry.dispose();
      (sun.material as THREE.Material).dispose();
    },
  };
}

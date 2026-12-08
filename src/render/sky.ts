// The sky dome: a big sphere that follows the camera, drawn first and behind everything.
import * as THREE from "three";
import type { Shared } from "./uniforms";
import { qualityDefines } from "./uniforms";
import { skyFragment, skyVertex } from "./shaders/sky";

export function createSky(u: Shared) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: skyVertex,
    fragmentShader: skyFragment,
    uniforms: u,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    defines: qualityDefines(2),
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(5000, 48, 24), mat);
  mesh.name = "sky";
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return {
    mesh,
    follow(cam: THREE.Camera) { mesh.position.copy(cam.position); mesh.updateMatrixWorld(); },
    setQuality(q: number) { mat.defines = qualityDefines(q); mat.needsUpdate = true; },
    dispose() { mesh.geometry.dispose(); mat.dispose(); },
  };
}

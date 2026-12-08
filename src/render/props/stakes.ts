// Things planted in the sand on a stick: the flag, the lantern, the pinwheel and the parasol.
// Moving parts are named so the prop system can animate them:
//   "vane"  turns to face downwind (flag cloth, pinwheel), "spin" spins with the wind (pinwheel),
//   "swing" sways in the wind (lantern), "flame" flickers.
import * as THREE from "three";
import {
  Builder, cone, curve, cyl, lathe, material, mix, noise3, paint, rgb, sat, sphere, surface, tf, torus, tube, box,
} from "./kit";
import { CLOTH_H, CLOTH_W, clothDepthMaterial, clothMaterial, flagId } from "./flags";
import { flameHalo } from "./garden";

type Model = (variant: number) => THREE.Object3D;

/** A wooden stick from the sand up to `h`, slightly pointed at the bottom. */
function stick(h: number, r: number, hex = 0xd8b98a): THREE.BufferGeometry {
  const g = lathe([[0.0001, -0.03], [r * 0.6, -0.02], [r, 0], [r, h - r], [r * 0.7, h], [0.0001, h + 0.0005]], 8);
  const lo = rgb(hex), hi = rgb(0xe8d2ab);
  return paint(g, (x, y, z) => mix(lo, hi, sat(noise3(x * 200, y * 25, z * 200) * 1.2 - 0.1)));
}

const flag: Model = (variant) => {
  const b = new Builder();
  const H = 0.42;
  // A sturdy painted pole with a gold knob, so the flag reads from the play camera.
  const pole = stick(H, 0.0095, 0xf2e6cc);
  paint(pole, (x, y) => (y < 0.06 ? rgb(0xc8442f) : mix(rgb(0xfbf3e2), rgb(0xe8d6b0), sat(noise3(x * 300, y * 30, 0) * 1.2 - 0.1))));
  b.add(pole, "satin");
  b.add(tf(sphere(0.017, 12, 8), [0, H + 0.01, 0]), "metal", 0xf0b83a);
  b.add(tf(torus(0.0105, 0.0028, 5, 12), [0, H - 0.008, 0], [Math.PI / 2, 0, 0]), "metal", 0xf0b83a);
  const grp = b.done("flag");
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(CLOTH_W, CLOTH_H, 18, 8).translate(CLOTH_W / 2, -CLOTH_H / 2, 0), clothMaterial(flagId(variant)));
  cloth.customDepthMaterial = clothDepthMaterial();
  cloth.castShadow = true;
  cloth.receiveShadow = true;
  cloth.frustumCulled = false;
  cloth.position.set(0.008, H - 0.012, 0);
  const vane = new THREE.Group();
  vane.name = "vane";
  vane.add(cloth);
  grp.add(vane);
  return grp;
};

/** The lantern's glass: it glows by itself once evening comes (the prop system sets the intensity). */
export function lanternGlass(): THREE.MeshStandardMaterial {
  return material("lantern:glass", () => new THREE.MeshStandardMaterial({
    color: 0xfff0cf, roughness: 0.15, transparent: true, opacity: 0.6, emissive: 0xffa040, emissiveIntensity: 0.2, depthWrite: true,
  }));
}
export function flameMaterial(): THREE.MeshBasicMaterial {
  return material("lantern:flame", () => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.6, 0.9) }); m.userData.noRim = true; return m; });
}

const lantern: Model = () => {
  const b = new Builder();
  const H = 0.3;
  b.add(stick(H, 0.006, 0x6b4a2f), "wood");
  // The bent iron arm it hangs from.
  b.add(tube(curve([[0, H - 0.01, 0], [0.01, H + 0.012, 0], [0.04, H + 0.016, 0], [0.055, H + 0.008, 0]]), 12, 5, () => 0.0022), "metal", 0x2e2b29);
  const grp = b.done("lantern");

  // The lantern itself hangs on a pivot so it can swing.
  const swing = new THREE.Group();
  swing.name = "swing";
  swing.position.set(0.055, H + 0.006, 0);
  const lb = new Builder();
  const tin = 0x2f5d6a;
  lb.add(tf(torus(0.006, 0.0015, 5, 12), [0, -0.004, 0]), "metal", tin);
  lb.add(tf(cone(0.03, 0.022, 6), [0, -0.019, 0]), "metalWorn", tin);
  lb.add(tf(cyl(0.031, 0.031, 0.006, 6), [0, -0.031, 0]), "metalWorn", tin);
  lb.add(tf(cyl(0.029, 0.03, 0.008, 6), [0, -0.094, 0]), "metalWorn", tin);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    lb.add(tf(box(0.003, 0.058, 0.003), [Math.cos(a) * 0.027, -0.062, Math.sin(a) * 0.027], [0, -a, 0]), "metalWorn", tin);
  }
  lb.add(tf(cyl(0.007, 0.007, 0.022, 10), [0, -0.08, 0]), "satin", 0xf4ead6); // candle
  const body = lb.done("lanternBody");
  const glass = new THREE.Mesh(tf(cyl(0.026, 0.026, 0.054, 6, true), [0, -0.062, 0]), lanternGlass());
  glass.name = "glass";
  glass.renderOrder = 2;
  // The flame and its glow hang together on one part, which the prop system flickers and lights.
  const flame = new THREE.Group();
  flame.name = "flame";
  flame.position.set(0, -0.07, 0);
  const fm = new THREE.Mesh(tf(sphere(0.005, 8, 6), [0, 0.008, 0], [0, 0, 0], [1, 2.1, 1]), flameMaterial());
  fm.castShadow = false;
  flame.add(fm, flameHalo(0.16));
  body.add(flame, glass);
  swing.add(body);
  grp.add(swing);
  grp.userData.lantern = true;
  return grp;
};

const pinwheel: Model = (variant) => {
  const b = new Builder();
  const H = 0.32;
  b.add(stick(H, 0.0045, 0xf4ede0), "wood");
  const grp = b.done("pinwheel");
  const vane = new THREE.Group();
  vane.name = "vane";
  vane.position.set(0, H, 0.008);
  const spin = new THREE.Group();
  spin.name = "spin";
  // Four blades cut from a square of paper, each with one corner curled into the middle.
  const cols = [[0xc8442f, 0xf6c445, 0x1f5d66, 0xf4ede0], [0xf28c28, 0x8fcfc0, 0xc8442f, 0xf6c445]][variant % 2];
  const S = 0.042;
  const wb = new Builder();
  for (let k = 0; k < 4; k++) {
    const g = surface(10, 8, (u, v) => {
      // A triangle from the centre to two corners of the paper square; the second corner is
      // bent over to the middle, which makes the cupped blade that catches the wind.
      const ax = S, ay = -S, bx = S, by = S;
      let px = (ax + (bx - ax) * v) * u, py = (ay + (by - ay) * v) * u;
      const c = Math.pow(u * v, 1.6);
      px = px * (1 - c * 0.75);
      py = py * (1 - c * 0.55);
      return [px, py, c * 0.028 + u * 0.004];
    });
    tf(g, [0, 0, 0], [0, 0, (k * Math.PI) / 2]);
    const c = rgb(cols[k]);
    wb.add(paint(g, (x, y, z) => mix(c, [1, 1, 1], sat(z * 8))), "cloth");
  }
  wb.add(tf(sphere(0.006, 8, 6), [0, 0, 0.006]), "gloss", 0xf6c445);
  const wheel = wb.done("wheel");
  spin.add(wheel);
  vane.add(spin);
  vane.add(new THREE.Mesh(tf(cyl(0.0015, 0.0015, 0.014, 5), [0, 0, -0.004], [Math.PI / 2, 0, 0]), (wheel.children[0] as THREE.Mesh).material));
  grp.add(vane);
  return grp;
};

const parasol: Model = (variant) => {
  const b = new Builder();
  const H = 0.36, R = 0.17, ribs = 8;
  // Pole with white and red bands.
  const pole = stick(H + 0.02, 0.005, 0xf4ede0);
  paint(pole, (x, y) => (Math.floor(y / 0.04) % 2 ? rgb(0xc8442f) : rgb(0xf4ede0)));
  b.add(pole, "satin");
  const pal = [[0xc8442f, 0xf4ede0], [0x1f5d66, 0xf6c445], [0xf28c28, 0xf4ede0]][variant % 3].map(rgb);
  // The canopy: panels between ribs that sag a little, with a scalloped edge.
  const canopy = surface(ribs * 8, 8, (u, v) => {
    const a = u * Math.PI * 2;
    const inPanel = (u * ribs) % 1;
    const sag = Math.sin(inPanel * Math.PI);
    const r = R * v * (1 - 0.05 * sag * v);
    const y = H + 0.06 * (1 - Math.pow(v, 1.4)) - 0.012 * sag * v - (v > 0.94 ? 0.012 * sag : 0);
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  });
  paint(canopy, (x, y, z) => {
    let a = Math.atan2(z, x); if (a < 0) a += Math.PI * 2;
    return Math.floor((a / (Math.PI * 2)) * ribs) % 2 ? pal[0] : pal[1];
  });
  b.add(canopy, "cloth");
  // Ribs under the canopy and a tassel on top.
  for (let i = 0; i < ribs; i++) {
    const a = (i / ribs) * Math.PI * 2;
    b.add(tube(curve([[0, H - 0.02, 0], [Math.cos(a) * R * 0.5, H + 0.03, Math.sin(a) * R * 0.5], [Math.cos(a) * R * 0.98, H - 0.002, Math.sin(a) * R * 0.98]]), 6, 3, () => 0.0012, false), "matte", 0x5a4a3a);
  }
  b.add(tf(sphere(0.008, 8, 6), [0, H + 0.064, 0]), "gloss", 0xf6c445);
  const grp = b.done("parasol");
  // The canopy sways as a whole.
  grp.userData.sway = true;
  return grp;
};

export const STAKE_MODELS = { flag, lantern, pinwheel, parasol } satisfies Record<string, Model>;

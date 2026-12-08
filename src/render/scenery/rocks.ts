// Faceted boulders with painterly colouring: light warm tops, cool darker undersides, moss or
// lichen on what faces up, barnacles low down where the sea reaches; and basalt columns.
import * as THREE from "three";
import { hash2, noise2 } from "../../core/noise";
import { LOW_TIDE } from "../../core/constants";
import { Geo, M, mix, mul, type RGB } from "./geo";

export interface RockPaint {
  base: RGB;
  top: RGB;
  under: RGB;
  moss?: RGB;
  /** speckles of lichen (on top) */
  lichen?: RGB;
  barnacle?: RGB;
}

/** A boulder `size` across (m), standing on ground at `at` (sunk a little). */
export function boulder(g: Geo, at: THREE.Vector3, size: number, seed: number, p: RockPaint, opts: { tall?: number; yaw?: number; detail?: number; mossy?: number } = {}): void {
  const geo = new THREE.IcosahedronGeometry(0.5, opts.detail ?? 2);
  const pos = geo.attributes.position;
  const tall = opts.tall ?? 0.5;
  const sx = 0.85 + hash2(seed, 1) * 0.4, sz = 0.85 + hash2(seed, 2) * 0.4;
  const v = new THREE.Vector3();
  // displace by direction so seams stay closed
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = v.clone().normalize();
    let k = 1 + (noise2(n.x * 1.8 + seed * 0.37, n.z * 1.8 + n.y * 1.3, seed) - 0.5) * 0.55;
    k += (noise2(n.x * 4.1 + 3, n.y * 4.1 + n.z * 2, seed + 5) - 0.5) * 0.18;
    v.multiplyScalar(k);
    v.x *= sx; v.z *= sz;
    v.y = v.y > 0 ? tall * (1 - Math.exp(-v.y * 3.2)) * 1.1 : v.y * 0.6;
    // flat-ish facets on top: terraces
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  const yaw = opts.yaw ?? hash2(seed, 3) * 6.28;
  const sink = size * 0.18;
  const m = M(at.x, at.y - sink, at.z, 0, yaw, 0, size);
  const hTop = tall * size, mossy = opts.mossy ?? 1;
  g.add(geo, {
    m, flat: true,
    color: (lp, wp, n) => {
      const h = (lp.y + 0.35) / (0.35 + tall);       // 0 bottom .. 1 top
      let c = mix(p.under, p.base, Math.min(1, Math.max(0, h * 1.3)));
      c = mix(c, p.top, Math.max(0, n.y) * Math.min(1, h * 1.2) * 0.85);
      // per-facet variation, a painted look
      const f = hash2(Math.round(n.x * 97 + seed), Math.round(n.z * 89 + n.y * 31), seed);
      c = mul(c, 0.9 + f * 0.2);
      const patch = noise2(wp.x * 3.1, wp.z * 3.1, seed + 9);
      if (p.moss && n.y > 0.62 && patch > 1 - 0.45 * mossy && wp.y > LOW_TIDE + 0.35) c = mix(c, p.moss, 0.85);
      else if (p.lichen && n.y > 0.1 && f > 0.95) c = mix(c, p.lichen, 0.45);
      if (p.barnacle && wp.y < LOW_TIDE + 0.45 && wp.y > LOW_TIDE - 0.6 && f > 0.55) c = mix(c, p.barnacle, 0.55);
      return c;
    },
    mat: (lp) => [0, 0, 0, Math.min(1, 0.35 + (lp.y + 0.35) / (0.35 + tall))],
  });
  void hTop;
}

/** A cluster of hexagonal basalt columns, `r` across. */
export function basalt(g: Geo, at: THREE.Vector3, r: number, seed: number, p: RockPaint, maxH = 1): void {
  const n = 5 + Math.floor(hash2(seed, 9) * 5);
  for (let i = 0; i < n; i++) {
    const a = hash2(seed, i * 3) * Math.PI * 2, d = Math.sqrt(hash2(seed, i * 3 + 1)) * r * 0.5;
    const w = r * (0.16 + hash2(seed, i * 3 + 2) * 0.08);
    const h = maxH * (0.3 + hash2(seed, i * 7) * 0.7) * (1 - d / r * 0.6);
    const cyl = new THREE.CylinderGeometry(w, w * 1.05, h, 6, 1);
    const tilt = (hash2(seed, i * 5) - 0.5) * 0.15;
    g.add(cyl, {
      m: M(at.x + Math.cos(a) * d, at.y + h / 2 - 0.1, at.z + Math.sin(a) * d, tilt, hash2(seed, i) * 1, tilt * 0.5), flat: true,
      color: (lp, _wp, nn) => {
        const t = lp.y / h + 0.5;
        let c = mix(p.under, p.base, t);
        if (nn.y > 0.7) c = p.moss && hash2(seed, i + 40) > 0.5 ? p.moss : p.top;
        return c;
      },
      mat: (lp) => [0, 0, 0, Math.min(1, 0.4 + lp.y / h + 0.5)],
    });
  }
}

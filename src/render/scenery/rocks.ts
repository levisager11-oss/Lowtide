// Boulders worn smooth by the sea, with ledges, hollows and broken corners: light warm tops, cooler
// darker undersides, moss or lichen on what faces up, barnacles where the sea reaches; and basalt
// columns. Cracks, pits and algae come from the material (ROCK in shaders/lit.ts).
import * as THREE from "three";
import { fbm2, hash2, noise2 } from "../../core/noise";
import { LOW_TIDE } from "../../core/constants";
import { Geo, M, mergeVerts, mix, mul, smooth, SURF, type RGB } from "./geo";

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
  const geo = new THREE.IcosahedronGeometry(0.5, opts.detail ?? 3);
  const pos = geo.attributes.position;
  const tall = opts.tall ?? 0.5;
  const sx = 0.85 + hash2(seed, 1) * 0.4, sz = 0.85 + hash2(seed, 2) * 0.4;
  // Planes the block once broke along: what stands out beyond one is worn back towards it.
  const cuts = Array.from({ length: 6 }, (_v, i) => {
    const a = (i / 6) * 6.283 + hash2(seed, 20 + i) * 1.2, up = (hash2(seed, 30 + i) - 0.25) * 1.3;
    return { n: new THREE.Vector3(Math.cos(a), up, Math.sin(a)).normalize(), d: 0.33 + hash2(seed, 40 + i) * 0.13 };
  });
  const v = new THREE.Vector3(), n = new THREE.Vector3();
  // displaced by direction so seams stay closed
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    n.copy(v).normalize();
    let k = 1 + (noise2(n.x * 1.6 + seed * 0.37, n.z * 1.6 + n.y * 1.3, seed) - 0.5) * 0.5;
    k += (fbm2(n.x * 3.7 + 3 + n.y, n.y * 3.7 + n.z * 2.4, 3, seed + 5) - 0.5) * 0.24;
    v.multiplyScalar(k);
    for (const c of cuts) { const o = v.dot(c.n) - c.d; if (o > 0) v.addScaledVector(c.n, -o * 0.82); }
    v.x *= sx; v.z *= sz;
    v.y = v.y > 0 ? tall * (1 - Math.exp(-v.y * 3.2)) * 1.1 : v.y * 0.6;
    // Ledges: the rock lies in beds, softer ones worn in.
    const bed = Math.sin(v.y * 19 + noise2(v.x * 3, v.z * 3, seed) * 3);
    const w = 1 + bed * 0.03 * smooth(0, 0.12, v.y);
    pos.setXYZ(i, v.x * w, v.y, v.z * w);
  }
  const round = mergeVerts(geo);
  round.computeVertexNormals();
  const yaw = opts.yaw ?? hash2(seed, 3) * 6.28;
  const m = M(at.x, at.y - size * 0.18, at.z, 0, yaw, 0, size);
  const mossy = opts.mossy ?? 1;
  g.add(round, {
    m,
    color: (lp, wp, nn) => {
      const h = (lp.y + 0.35) / (0.35 + tall);       // 0 bottom .. 1 top
      let c = mix(p.under, p.base, Math.min(1, Math.max(0, h * 1.5)));
      c = mix(c, p.top, Math.pow(Math.max(0, nn.y), 1.5) * Math.min(1, h * 1.2) * 0.9);
      // beds of slightly different stone
      const bed = Math.sin(lp.y * 19 + noise2(lp.x * 3, lp.z * 3, seed) * 3);
      c = mul(c, 0.95 + 0.1 * bed + (noise2(wp.x * 1.7, wp.z * 1.7 + wp.y, seed + 2) - 0.5) * 0.22);
      const patch = fbm2(wp.x * 1.9, wp.z * 1.9 + wp.y * 0.6, 3, seed + 9);
      if (p.moss && wp.y > LOW_TIDE + 0.45) c = mix(c, p.moss, smooth(0.62 - 0.12 * mossy, 0.72, patch) * smooth(0.45, 0.8, nn.y) * 0.9);
      if (p.lichen) c = mix(c, p.lichen, smooth(0.66, 0.74, fbm2(wp.x * 3.1 + 5, wp.z * 3.1 + wp.y * 2, 3, seed + 4)) * smooth(0.0, 0.3, wp.y - LOW_TIDE - 0.35) * 0.55);
      if (p.barnacle) c = mix(c, p.barnacle, smooth(0.56, 0.66, noise2(wp.x * 9 + wp.y * 5, wp.z * 9, seed + 6)) * smooth(0.5, 0.25, Math.abs(wp.y - LOW_TIDE - 0.05)) * 0.6);
      return c;
    },
    mat: (lp, _wp, nn) => [0, 0, 0, Math.min(1, 0.3 + (lp.y + 0.3) / (0.35 + tall) + Math.max(0, nn.y) * 0.15)], surf: [SURF.ROCK, 1, 1],
  });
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
      m: M(at.x + Math.cos(a) * d, at.y + h / 2 - 0.1, at.z + Math.sin(a) * d, tilt, hash2(seed, i) * 1, tilt * 0.5), flat: true, surf: [SURF.ROCK, 1, 1],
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

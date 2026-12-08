// The lifeguard hut on stilts at the back of the beach: the game's interface is themed as this
// hut, so it is built with care. Hand-painted boards (canvas textures: grain, seams, peeling
// paint, sun-faded tops), a porch with a railing, a propped-up shutter, a ramp, a life ring,
// a chalkboard and a flag on the roof.
import * as THREE from "three";
import { rng } from "../core/noise";

const RED = "#c8442f", WHITE = "#f4ede0", WOOD = "#b48a5a", TEAL = "#1f5d66", ROPE = "#c9a66b";

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return [c, c.getContext("2d")!];
}

/** Boards painted in one colour: seams, grain, nail heads, peeled patches and a sun-faded top. */
function paintedBoards(color: string, opts: { boards?: number; vertical?: boolean; seed?: number; peel?: number; band?: string } = {}): THREE.CanvasTexture {
  const S = 256;
  const [c, x] = canvas(S, S);
  const r = rng(opts.seed ?? 7);
  const boards = opts.boards ?? 6;
  const vertical = opts.vertical ?? false;
  // Bare wood underneath.
  x.fillStyle = WOOD; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 120; i++) {
    x.strokeStyle = `rgba(90,60,30,${0.08 + r() * 0.12})`;
    x.lineWidth = 0.6 + r() * 1.2;
    x.beginPath();
    const p = r() * S;
    if (vertical) { x.moveTo(p, 0); x.bezierCurveTo(p + r() * 6 - 3, S * 0.3, p + r() * 6 - 3, S * 0.7, p + r() * 4 - 2, S); }
    else { x.moveTo(0, p); x.bezierCurveTo(S * 0.3, p + r() * 6 - 3, S * 0.7, p + r() * 6 - 3, S, p + r() * 4 - 2); }
    x.stroke();
  }
  // Paint.
  x.fillStyle = color; x.fillRect(0, 0, S, S);
  if (opts.band) { x.fillStyle = opts.band; x.fillRect(0, S * 0.0, S, S * 0.22); }
  // Brush strokes in the paint.
  for (let i = 0; i < 160; i++) {
    x.fillStyle = r() < 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.045)";
    const p = r() * S, q = r() * S;
    if (vertical) x.fillRect(p, q, 1 + r() * 3, 10 + r() * 50); else x.fillRect(q, p, 10 + r() * 50, 1 + r() * 3);
  }
  // Peeled patches show the wood.
  const peel = opts.peel ?? 1;
  for (let i = 0; i < 14 * peel; i++) {
    const px = r() * S, py = r() * S, rad = 2 + r() * 9;
    x.fillStyle = `rgba(170,130,85,${0.6 + r() * 0.4})`;
    x.beginPath();
    for (let a = 0; a < 7; a++) {
      const ang = (a / 7) * Math.PI * 2, rr = rad * (0.5 + r() * 0.7);
      const fx = px + Math.cos(ang) * rr * (vertical ? 0.6 : 1.6), fy = py + Math.sin(ang) * rr * (vertical ? 1.6 : 0.6);
      if (a === 0) x.moveTo(fx, fy); else x.lineTo(fx, fy);
    }
    x.closePath(); x.fill();
  }
  // Seams between boards, with a light edge.
  for (let b = 1; b < boards; b++) {
    const p = Math.round((b / boards) * S);
    x.fillStyle = "rgba(40,25,15,0.65)";
    if (vertical) x.fillRect(p - 1, 0, 2, S); else x.fillRect(0, p - 1, S, 2);
    x.fillStyle = "rgba(255,255,255,0.18)";
    if (vertical) x.fillRect(p + 1, 0, 1, S); else x.fillRect(0, p + 1, S, 1);
  }
  // Nail heads.
  x.fillStyle = "rgba(60,45,35,0.7)";
  for (let b = 0; b < boards; b++) {
    const p = ((b + 0.5) / boards) * S;
    for (const q of [10, S - 10]) { x.beginPath(); if (vertical) x.arc(p, q, 1.6, 0, 6.3); else x.arc(q, p, 1.6, 0, 6.3); x.fill(); }
  }
  // Sun-bleached: lighter towards the top.
  const g = x.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0, "rgba(255,250,235,0.22)"); g.addColorStop(0.6, "rgba(255,250,235,0.0)"); g.addColorStop(1, "rgba(40,30,20,0.12)");
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function signTexture(): THREE.CanvasTexture {
  const [c, x] = canvas(512, 128);
  x.fillStyle = WHITE; x.fillRect(0, 0, 512, 128);
  x.strokeStyle = RED; x.lineWidth = 10; x.strokeRect(8, 8, 496, 112);
  x.fillStyle = RED;
  x.font = "bold 74px 'Stardos Stencil', 'Alfa Slab One', Impact, sans-serif";
  x.textAlign = "center"; x.textBaseline = "middle";
  x.fillText("LIFEGUARD", 256, 68);
  // weathering
  const r = rng(3);
  for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(244,237,224,${r() * 0.5})`; x.fillRect(r() * 512, r() * 128, 2 + r() * 10, 1 + r() * 3); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function chalkTexture(): THREE.CanvasTexture {
  const [c, x] = canvas(256, 192);
  x.fillStyle = "#2d3b38"; x.fillRect(0, 0, 256, 192);
  x.strokeStyle = "rgba(240,240,230,0.85)"; x.fillStyle = "rgba(240,240,230,0.85)";
  x.font = "34px 'Caveat Brush', 'Patrick Hand', cursive";
  x.fillText("TIDE", 24, 48);
  x.lineWidth = 3;
  x.beginPath(); x.moveTo(20, 120);
  for (let i = 0; i <= 20; i++) x.lineTo(20 + i * 11, 120 - Math.sin(i * 0.6) * 22);
  x.stroke();
  x.fillStyle = "#3f9a52"; x.fillRect(190, 20, 40, 26);
  x.strokeStyle = "#7a5a3a"; x.lineWidth = 12; x.strokeRect(0, 0, 256, 192);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface Hut {
  group: THREE.Group;
  /** World-space box of the cabin, for its shadow on the sand. */
  box: THREE.Box3;
  update(t: number, windX: number, windZ: number): void;
  dispose(): void;
}

export function createHut(): Hut {
  const group = new THREE.Group();
  group.name = "lifeguard-hut";
  const disposables: { dispose(): void }[] = [];
  const mat = (o: THREE.MeshStandardMaterialParameters) => { const m = new THREE.MeshStandardMaterial({ roughness: 0.85, ...o }); disposables.push(m); return m; };
  const tex = <T extends { dispose(): void }>(t: T) => { disposables.push(t); return t; };

  const redWall = mat({ map: tex(paintedBoards(RED, { boards: 7, vertical: true, seed: 11 })) });
  const whiteWall = mat({ map: tex(paintedBoards(WHITE, { boards: 7, vertical: true, seed: 12, peel: 0.6 })) });
  const deckMat = mat({ map: tex(paintedBoards("#9f7a52", { boards: 8, seed: 13, peel: 0 })), roughness: 0.95 });
  const postMat = mat({ map: tex(paintedBoards("#8a6a48", { boards: 1, vertical: true, seed: 14, peel: 0 })), roughness: 0.95 });
  const whiteTrim = mat({ map: tex(paintedBoards(WHITE, { boards: 1, seed: 15, peel: 0.4 })) });
  const redTrim = mat({ map: tex(paintedBoards(RED, { boards: 1, seed: 16, peel: 0.5 })) });
  const roofMat = mat({ map: tex(paintedBoards(RED, { boards: 5, seed: 17, peel: 1.4 })), roughness: 0.8 });
  const glass = mat({ color: 0x1b3238, roughness: 0.15, metalness: 0.1 });
  const ropeMat = mat({ color: ROPE, roughness: 1 });
  const ringRed = mat({ color: RED, roughness: 0.6 });
  const ringWhite = mat({ color: WHITE, roughness: 0.6 });
  const tealMat = mat({ color: TEAL, roughness: 0.7 });
  const signMat = mat({ map: tex(signTexture()), roughness: 0.8 });
  const chalkMat = mat({ map: tex(chalkTexture()), roughness: 0.95 });
  const flagMat = mat({ color: "#f6c445", roughness: 0.9, side: THREE.DoubleSide });
  const flagRed = mat({ color: RED, roughness: 0.9, side: THREE.DoubleSide });

  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    disposables.push(g);
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // ---- Stilts and braces (they go down into the sand).
  const DECK = 1.55;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.13, DECK + 0.9, 0.13, postMat, sx * 1.0, (DECK - 0.9) / 2, sz * 0.92);
  for (const sx of [-1, 1]) {
    box(0.06, 2.0, 0.09, postMat, sx * 1.0, DECK * 0.5, 0, 0.82, 0, 0);
    box(0.06, 2.0, 0.09, postMat, sx * 1.0, DECK * 0.5, 0, -0.82, 0, 0);
  }
  for (const sz of [-1, 1]) box(2.1, 0.08, 0.06, postMat, 0, DECK * 0.45, sz * 0.92);

  // ---- Deck with a porch in front.
  box(2.5, 0.1, 2.35, deckMat, 0, DECK, 0.12);
  box(2.56, 0.14, 0.06, whiteTrim, 0, DECK - 0.02, 1.3);

  // ---- Cabin: red lower boards, white upper boards, white corner posts.
  const CW = 1.8, CD = 1.3, CH = 1.5, cz = -0.32;
  const y0 = DECK + 0.05;
  const lowH = 0.62;
  box(CW, lowH, CD, redWall, 0, y0 + lowH / 2, cz);
  // Upper walls, with the window opening in front (built from pieces).
  const upH = CH - lowH, uy = y0 + lowH + upH / 2;
  box(CW, upH, 0.06, whiteWall, 0, uy, cz - CD / 2 + 0.03);           // back
  box(0.06, upH, CD, whiteWall, -CW / 2 + 0.03, uy, cz);              // left
  box(0.06, upH, CD, whiteWall, CW / 2 - 0.03, uy, cz);               // right
  box(0.32, upH, 0.06, whiteWall, -CW / 2 + 0.16, uy, cz + CD / 2 - 0.03);
  box(0.32, upH, 0.06, whiteWall, CW / 2 - 0.16, uy, cz + CD / 2 - 0.03);
  box(CW - 0.64, 0.12, 0.06, whiteWall, 0, y0 + CH - 0.06, cz + CD / 2 - 0.03);
  box(CW - 0.64, 0.02, 0.05, glass, 0, y0 + lowH + 0.02, cz + CD / 2 - 0.05);
  box(CW - 0.64, upH - 0.12, 0.02, glass, 0, uy - 0.06, cz + CD / 2 - 0.22);  // dark inside
  // Red window frame and sill.
  box(CW - 0.6, 0.06, 0.16, redTrim, 0, y0 + lowH + 0.03, cz + CD / 2 + 0.02);
  for (const s of [-1, 1]) box(0.05, upH - 0.1, 0.08, redTrim, s * (CW / 2 - 0.33), uy - 0.04, cz + CD / 2);
  // The shutter, propped open on two sticks.
  const shutter = box(CW - 0.56, 0.06, 0.62, redTrim, 0, y0 + CH + 0.06, cz + CD / 2 + 0.28, -0.32, 0, 0);
  for (const s of [-1, 1]) box(0.03, 0.55, 0.03, postMat, s * 0.5, y0 + CH - 0.2, cz + CD / 2 + 0.42, 0.5, 0, 0);
  void shutter;
  // Corner posts.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.09, CH, 0.09, whiteTrim, sx * CW / 2, y0 + CH / 2, cz + sz * CD / 2);
  // The sign over the window.
  box(1.1, 0.26, 0.04, signMat, 0, y0 + CH + 0.32, cz + CD / 2 + 0.06);

  // ---- Roof: a gable along x with an overhang, white barge boards.
  const RW = 2.4, RD = 1.0, rise = 0.42, ry = y0 + CH;
  const slope = Math.atan2(rise, RD);
  const slab = Math.hypot(RD, rise);
  box(RW, 0.06, slab + 0.12, roofMat, 0, ry + rise / 2 + 0.03, cz - RD / 2 + 0.02, slope, 0, 0);
  box(RW, 0.06, slab + 0.12, roofMat, 0, ry + rise / 2 + 0.03, cz + RD / 2 - 0.02, -slope, 0, 0);
  box(RW + 0.04, 0.07, 0.07, whiteTrim, 0, ry + rise + 0.06, cz);
  // gable ends
  for (const s of [-1, 1]) {
    const shape = new THREE.Shape();
    shape.moveTo(-CD / 2 - 0.02, 0); shape.lineTo(CD / 2 + 0.02, 0); shape.lineTo(0, rise); shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false });
    disposables.push(g);
    const m = new THREE.Mesh(g, whiteWall);
    m.rotation.y = Math.PI / 2;
    m.position.set(s * (CW / 2) - 0.025, ry, cz);
    m.castShadow = true;
    group.add(m);
  }

  // ---- Railing round the porch and sides.
  const rail = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(x1 - x0, z1 - z0);
    box(0.05, 0.05, len, whiteTrim, (x0 + x1) / 2, DECK + 0.62, (z0 + z1) / 2, 0, ang, 0);
    box(0.04, 0.04, len, whiteTrim, (x0 + x1) / 2, DECK + 0.32, (z0 + z1) / 2, 0, ang, 0);
    const n = Math.max(1, Math.round(len / 0.4));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      box(0.05, 0.6, 0.05, whiteTrim, x0 + (x1 - x0) * t, DECK + 0.33, z0 + (z1 - z0) * t);
    }
  };
  rail(-1.2, 0.4, -1.2, 1.26);
  rail(1.2, 0.4, 1.2, 1.26);
  rail(-0.55, 1.26, 1.2, 1.26);

  // ---- Ramp down to the sand, with cleats.
  const RL = 2.9, rAng = Math.atan2(DECK, RL * 0.92);
  const ramp = new THREE.Group();
  ramp.position.set(-0.88, DECK, 1.28);
  ramp.rotation.x = rAng;
  group.add(ramp);
  const rampMesh = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, RL), deckMat);
  disposables.push(rampMesh.geometry);
  rampMesh.position.z = RL / 2; rampMesh.castShadow = true;
  ramp.add(rampMesh);
  for (let i = 1; i < 9; i++) {
    const cl = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.035, 0.04), postMat);
    disposables.push(cl.geometry);
    cl.position.set(0, 0.045, (i / 9) * RL);
    ramp.add(cl);
  }
  // Rope handrail.
  const ropePts = [new THREE.Vector3(-0.55, DECK + 0.62, 1.26), new THREE.Vector3(-0.6, DECK * 0.55 + 0.6, 2.4), new THREE.Vector3(-0.62, 0.62, 3.95)];
  const ropeGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ropePts), 16, 0.018, 5);
  disposables.push(ropeGeo);
  group.add(new THREE.Mesh(ropeGeo, ropeMat));
  box(0.06, 0.8, 0.06, postMat, -0.62, 0.25, 3.95);

  // ---- Life ring on the side wall: red and white quarters.
  const ring = new THREE.Group();
  for (let q = 0; q < 4; q++) {
    const g = new THREE.TorusGeometry(0.21, 0.065, 8, 10, Math.PI / 2);
    disposables.push(g);
    const m = new THREE.Mesh(g, q % 2 ? ringWhite : ringRed);
    m.rotation.z = (q * Math.PI) / 2;
    m.castShadow = true;
    ring.add(m);
  }
  const ringRope = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.012, 4, 24), ropeMat);
  disposables.push(ringRope.geometry);
  ringRope.scale.setScalar(1.32);
  ring.add(ringRope);
  ring.position.set(CW / 2 + 0.08, y0 + 0.62, cz + 0.05);
  ring.rotation.y = Math.PI / 2;
  group.add(ring);

  // ---- Chalkboard leaning on a stilt, and a teal bench on the porch.
  box(0.62, 0.48, 0.03, chalkMat, 1.25, 0.32, 1.12, -0.18, -0.35, 0);
  box(0.9, 0.05, 0.3, tealMat, 0.45, DECK + 0.3, 0.72);
  for (const s of [-1, 1]) box(0.05, 0.25, 0.26, tealMat, 0.45 + s * 0.38, DECK + 0.17, 0.72);

  // ---- Flagpole on the roof with the red-and-yellow lifeguard flag.
  box(0.035, 1.25, 0.035, whiteTrim, CW / 2 - 0.15, ry + rise + 0.55, cz);
  const flagGeo = new THREE.PlaneGeometry(0.62, 0.38, 12, 4);
  disposables.push(flagGeo);
  const flagY = ry + rise + 0.96;
  const flag = new THREE.Group();
  flag.position.set(CW / 2 - 0.15, flagY, cz);
  group.add(flag);
  // Top half red, bottom half yellow: two meshes sharing the waving geometry.
  const top = new THREE.Mesh(flagGeo, flagRed), bottom = new THREE.Mesh(flagGeo, flagMat);
  top.scale.y = 0.5; top.position.y = 0.095; bottom.scale.y = 0.5; bottom.position.y = -0.095;
  flag.add(top, bottom);
  const flagBase = (flagGeo.attributes.position.array as Float32Array).slice();

  // Everything casts and receives three's shadows if used; the sand gets the cabin's shadow analytically.
  const boxW = new THREE.Box3();
  return {
    group,
    get box() {
      group.updateMatrixWorld(true);
      boxW.makeEmpty();
      const local = new THREE.Box3(new THREE.Vector3(-CW / 2 - 0.3, DECK - 0.05, cz - CD / 2 - 0.3), new THREE.Vector3(CW / 2 + 0.3, ry + rise, cz + CD / 2 + 0.6));
      return boxW.copy(local).applyMatrix4(group.matrixWorld);
    },
    update(t, wx, wz) {
      // The flag flaps: waves travel out from the pole, stronger with the wind.
      const ws = Math.hypot(wx, wz);
      const p = flagGeo.attributes.position.array as Float32Array;
      for (let i = 0; i < p.length; i += 3) {
        const x0 = flagBase[i] + 0.31;
        p[i] = flagBase[i] + 0.31;
        p[i + 2] = Math.sin(x0 * 9 - t * (5 + ws)) * 0.05 * x0 * (0.6 + ws * 0.15);
        p[i + 1] = flagBase[i + 1] - x0 * x0 * Math.max(0, 0.25 - ws * 0.04);
      }
      flagGeo.attributes.position.needsUpdate = true;
      flagGeo.computeVertexNormals();
      flag.rotation.y = Math.atan2(-wz, wx) * 0.9;
    },
    dispose() { for (const d of disposables) d.dispose(); },
  };
}

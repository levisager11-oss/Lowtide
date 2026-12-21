// Every thing's model, by kind. Each family of models lives in its own file; this puts them
// together and keeps one shared prototype per kind and variant (instances are cheap clones that
// share geometry and materials).
import * as THREE from "three";
import { THING_KINDS, type ThingKind } from "../../core/catalog";
import { TOY } from "../../core/constants";
import { Builder, box } from "./kit";
import { SHELL_MODELS } from "./shells";
import { STONE_MODELS } from "./stones";
import { CRAFT_MODELS } from "./craft";
import { METAL_MODELS } from "./metal";
import { STAKE_MODELS } from "./stakes";
import { PIECE_MODELS } from "./sandPieces";
import { GARDEN_LOOKS, GARDEN_MODELS } from "./garden";
import { BEACH2_LOOKS, BEACH2_MODELS } from "./beach2";

type Model = (variant: number) => THREE.Object3D;

const ALL: Partial<Record<ThingKind, Model>> = {
  ...SHELL_MODELS, ...STONE_MODELS, ...CRAFT_MODELS, ...METAL_MODELS, ...STAKE_MODELS, ...PIECE_MODELS, ...GARDEN_MODELS,
  ...(BEACH2_MODELS as Partial<Record<ThingKind, Model>>),
};

/** Kinds that have no model yet (should be none). */
export const MISSING = THING_KINDS.filter((k) => !ALL[k]);

/** Variants that look different; others share a model. */
const LOOKS: Partial<Record<ThingKind, number>> = {
  flag: 10, shell_small: 4, starfish: 2, pebbles: 4, coral_branch: 3, bottle: 3, seaweed: 3, driftwood: 3, rock: 3,
  pinwheel: 2, parasol: 3,
  ...GARDEN_LOOKS,
  ...BEACH2_LOOKS,
};

/** How many different looks a kind has (variants beyond repeat). */
export const looksOf = (kind: ThingKind): number => LOOKS[kind] ?? 1;

const protos = new Map<string, THREE.Object3D>();

function placeholder(): THREE.Object3D {
  return new Builder().add(box(0.06, 0.06, 0.06), "matte", 0xff00ff).done("missing");
}

/** The shared model of a kind (do not change it: clone it). */
export function proto(kind: ThingKind, variant: number): THREE.Object3D {
  const looks = LOOKS[kind] ?? 1;
  const v = ((variant % looks) + looks) % looks;
  const key = kind + ":" + v;
  let p = protos.get(key);
  if (!p) {
    p = (ALL[kind] ?? placeholder)(v);
    p.name = kind;
    p.userData.kind = kind;
    p.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) { o.castShadow = o.castShadow !== false; }
    });
    protos.set(key, p);
  }
  return p;
}

/** A new instance of a thing's model (shares geometry and materials with every other one). */
export function instance(kind: ThingKind, variant: number): THREE.Object3D {
  const o = proto(kind, variant).clone(true);
  // Models are built at life size; the game is a miniature at toy scale (see TOY).
  o.scale.multiplyScalar(TOY);
  return o;
}

export function clearProtos(): void {
  protos.clear();
}

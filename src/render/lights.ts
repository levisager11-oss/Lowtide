// Small warm lights standing in the scene (a torch by the boardwalk, the hut's lamp) that light the
// sand and water around them once it gets dark. Scenery fills this list when it builds a beach;
// the renderer adds the lanterns and torches players placed and hands the nearest ones to the
// sand and water shaders.
import type * as THREE from "three";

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

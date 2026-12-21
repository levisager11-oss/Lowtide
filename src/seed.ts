// Must stay the first import of main.ts: in recording mode (?record=1, see record.ts) every random
// number comes from the seed in the address, also for the modules that keep a reference to
// Math.random when they load. Does nothing for players.

/** A small seeded random number generator. */
export function mulberry32(a: number): () => number {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const query = new URLSearchParams(location.search);
export const recording = query.get("record") === "1";
export const recordSeed = Math.floor(Number(query.get("seed") ?? 1)) || 1;
if (recording) Math.random = mulberry32(recordSeed * 7919 + 13);

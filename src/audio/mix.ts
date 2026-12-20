// Every level in Lowtide's sound, in one place, and what each beach sounds like.
// Levels are linear gains at full sound/music volume. They were set by rendering each sound
// offline and measuring it (dev/audio.analyse.mjs): see the table in that script's output.
import type { BeachId } from "../core/catalog";

export const MIX = {
  /** After the two volume sliders, before the limiter. */
  master: 0.8,
  /** How loud the shared reverb comes back. */
  reverb: 0.5,
  /** Family buses. */
  bus: { sea: 1, amb: 1, sand: 1, fx: 1, reward: 1, ui: 1, music: 1 },

  sea: {
    /** Far wash: the bed under everything (and how much low rumble is in it). */
    wash: 0.4,
    washLow: 0.22,
    washHiss: 0.05,
    /** Rumble of a wave on its way in (power 1, at the plot), and the roar above it. */
    approach: 0.32,
    roar: 1.6,
    /** The hiss of the crest just before it breaks. */
    crest: 0.08,
    /** The break: thump and crash at power 1. */
    breakThump: 0.3,
    breakCrash: 0.2,
    /** Water on the plot (at full flow). */
    rush: 0.13,
    fizz: 0.1,
    drag: 0.2,
    pebbles: 0.25,
  },

  amb: {
    wind: 0.2,
    whistle: 0.018,
    gull: 0.035,
    cricket: 0.02,
    bird: 0.03,
    river: 0.05,
    cicada: 0.012,
    rumble: 0.13,
    steam: 0.05,
  },

  /** Sand under the tools at full amount. */
  sand: {
    scoop: 0.4, pour: 0.12, pat: 0.17, smooth: 0.17, carve: 0.38, level: 0.24,
    trench: 0.26, wall: 0.12, water: 0.09, drip: 0.27, rake: 0.33, finger: 0.42, sieve: 0.2,
  },

  fx: {
    stamp: 0.3, stampNo: 0.33,
    place: 0.3, take: 0.4,
    /** Putting a thing down, by how it behaves. */
    placeBy: { stake: 1.4, heavy: 0.63, log: 0.9, piece: 0.7, light: 2.5, float: 2.5 },
    collapse: 0.5, splash: 0.3,
    flag: 0.3, float: 0.18, stranded: 0.36, buried: 1.35, tink: 0.07,
    crab: 0.2,
  },

  reward: {
    chime: 0.09, bell: 0.135, shells: 0.13, star: 0.042, unlock: 0.08, denied: 0.14, end: 0.1, goal: 0.07,
  },

  ui: { tap: 0.12, tab: 0.1, open: 0.12, close: 0.1, sign: 0.135, chalk: 0.12, buy: 0.16, deny: 0.12 },

  music: { note: 0.3, pad: 0.045, bass: 0.15, pulse: 0.1, send: 0.7 },

  /** Reverb sends (0..1 of the dry level). */
  send: { gull: 0.8, bell: 0.45, chime: 0.5, reward: 0.4, ui: 0.08, fx: 0.12, crack: 0.15 },
} as const;

export type VoiceKind = "marimba" | "kalimba" | "glass" | "celesta" | "lowmallet";

export interface BeachSound {
  sea: {
    /** Overall loudness of the far sea. */
    level: number;
    /** Wash low-pass (Hz) at swell 0 and 1. */
    dark: number;
    bright: number;
    /** Seconds per breath of the far wash. */
    breath: [number, number];
    /** Pebbles rattling in the backwash, 0..1. */
    pebbles: number;
    /** How hard the breaks are, 0..1 (brighter, sharper). */
    hard: number;
  };
  wind: { level: number; gust: number; f: number; whistle: number; low: number };
  /** Gull calls per minute (0: none). */
  gulls: number;
  crickets: boolean;
  volcano: boolean;
  /** Small birds singing in the trees behind the beach (calls per minute; none if left out). */
  birds?: number;
  /** A river babbling past (the delta). */
  river?: boolean;
  /** Cicadas buzzing in the heat. */
  cicadas?: boolean;
  music: {
    /** MIDI note of the key. */
    root: number;
    /** Semitones of the scale the tunes use. */
    scale: number[];
    bpm: number;
    voice: VoiceKind;
    /** Pad chords, semitones from the root (played an octave down). */
    chords: number[][];
    /** The chord a survived tide resolves to. */
    home: number[];
    /** Pad brightness (low-pass Hz). */
    padCut: number;
    /** 0..1: how often a phrase is played instead of a rest. */
    density: number;
  };
}

export const BEACH_SOUND: Record<BeachId, BeachSound> = {
  dunes: {
    sea: { level: 1, dark: 650, bright: 1500, breath: [6, 10], pebbles: 0.1, hard: 0.5 },
    wind: { level: 0.45, gust: 0.5, f: 520, whistle: 0, low: 0.2 },
    gulls: 2.2, crickets: false, volcano: false,
    music: {
      root: 62, scale: [0, 2, 4, 7, 9], bpm: 74, voice: "marimba",
      chords: [[0, 7, 14, 16], [-3, 4, 7, 12], [5, 9, 12, 16], [-5, 2, 7, 11]],
      home: [0, 7, 12, 16, 19], padCut: 900, density: 0.62,
    },
  },
  lagoon: {
    sea: { level: 0.75, dark: 800, bright: 1700, breath: [9, 14], pebbles: 0, hard: 0.2 },
    wind: { level: 0.35, gust: 0.35, f: 650, whistle: 0, low: 0 },
    gulls: 1.5, crickets: false, volcano: false,
    music: {
      root: 65, scale: [0, 2, 4, 7, 9], bpm: 82, voice: "kalimba",
      chords: [[0, 4, 7, 14], [2, 6, 9, 14], [-3, 4, 7, 12], [-1, 2, 7, 11]],
      home: [0, 4, 7, 11, 14], padCut: 1100, density: 0.6,
    },
  },
  nordic: {
    sea: { level: 1.3, dark: 520, bright: 1300, breath: [5, 8], pebbles: 1, hard: 1 },
    wind: { level: 1, gust: 0.9, f: 420, whistle: 1, low: 0.8 },
    gulls: 1.4, crickets: false, volcano: false,
    music: {
      root: 57, scale: [0, 2, 3, 7, 10], bpm: 60, voice: "glass",
      chords: [[0, 7, 14, 15], [-4, 3, 7, 12], [-2, 5, 10, 14], [-5, 2, 7, 10]],
      home: [0, 7, 12, 16, 19], padCut: 700, density: 0.45,
    },
  },
  moonlit: {
    sea: { level: 0.6, dark: 560, bright: 1100, breath: [10, 16], pebbles: 0, hard: 0.1 },
    wind: { level: 0.05, gust: 0.2, f: 400, whistle: 0, low: 0 },
    gulls: 0, crickets: true, volcano: false,
    music: {
      root: 63, scale: [0, 2, 4, 7, 11], bpm: 54, voice: "celesta",
      chords: [[0, 4, 11, 14], [5, 9, 12, 16], [-3, 4, 7, 11], [2, 5, 9, 14]],
      home: [0, 7, 11, 14, 19], padCut: 750, density: 0.4,
    },
  },
  volcanic: {
    sea: { level: 0.95, dark: 500, bright: 1200, breath: [7, 11], pebbles: 0.4, hard: 0.7 },
    wind: { level: 0.25, gust: 0.4, f: 380, whistle: 0, low: 0.3 },
    gulls: 0, crickets: false, volcano: true,
    music: {
      root: 52, scale: [0, 2, 3, 7, 8], bpm: 64, voice: "lowmallet",
      chords: [[0, 7, 14, 15], [-4, 3, 7, 12], [-2, 3, 10, 14], [1, 5, 8, 13]],
      home: [0, 7, 12, 15, 19], padCut: 650, density: 0.5,
    },
  },
  coral: {
    sea: { level: 0.65, dark: 850, bright: 1800, breath: [10, 16], pebbles: 0, hard: 0.1 },
    wind: { level: 0.3, gust: 0.3, f: 680, whistle: 0, low: 0 },
    gulls: 0.8, crickets: false, volcano: false, birds: 3,
    music: {
      root: 67, scale: [0, 2, 4, 6, 7, 9], bpm: 78, voice: "kalimba",
      chords: [[0, 4, 7, 11], [2, 6, 9, 14], [-5, 2, 7, 11], [-3, 4, 9, 12]],
      home: [0, 4, 7, 11, 16], padCut: 1200, density: 0.55,
    },
  },
  delta: {
    sea: { level: 0.85, dark: 620, bright: 1400, breath: [7, 11], pebbles: 0.2, hard: 0.4 },
    wind: { level: 0.4, gust: 0.6, f: 560, whistle: 0, low: 0.15 },
    gulls: 1.2, crickets: false, volcano: false, river: true, cicadas: true,
    music: {
      root: 60, scale: [0, 1, 4, 5, 7, 8, 10], bpm: 68, voice: "marimba",
      chords: [[0, 7, 12, 16], [1, 5, 8, 13], [-2, 5, 10, 13], [0, 4, 7, 10]],
      home: [0, 7, 12, 16, 19], padCut: 800, density: 0.5,
    },
  },
};

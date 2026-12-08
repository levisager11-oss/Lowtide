// Castles as text: the simulation's bytes (sim.save()) with a small header (version, beach,
// time of day, name), squeezed with deflate when that helps, as base64. For save slots, the
// free-build autosave and the gallery. At most 100 000 characters.
import { deflateSync, inflateSync } from "fflate";
import { BEACHES, type BeachId } from "../core/catalog";
import { CASTLE_MAX } from "./tables";

const PREFIX = "LT1";
const VERSION = 1;
const FLAG_DEFLATED = 1;

export interface Castle {
  beach: BeachId;
  /** 0..1, or null for the beach's own light. */
  timeOfDay: number | null;
  name: string;
  /** sim.save() bytes. */
  data: Uint8Array;
}

/** An error with a code the interface knows ("gallery.error.<code>"). */
export class CodedError extends Error {
  constructor(public code: string, message?: string) { super(message ?? code); }
}

// ---- base64 (no Buffer, no btoa needed) ----------------------------------------------------

const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const REV = new Int16Array(128).fill(-1);
for (let i = 0; i < ABC.length; i++) REV[ABC.charCodeAt(i)] = i;
REV["-".charCodeAt(0)] = 62;
REV["_".charCodeAt(0)] = 63;

export function toBase64(bytes: Uint8Array): string {
  let out = "";
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += ABC[n >> 18] + ABC[(n >> 12) & 63] + ABC[(n >> 6) & 63] + ABC[n & 63];
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = bytes[i] << 16;
    out += ABC[n >> 18] + ABC[(n >> 12) & 63] + "==";
  } else if (rest === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    out += ABC[n >> 18] + ABC[(n >> 12) & 63] + ABC[(n >> 6) & 63] + "=";
  }
  return out;
}

export function fromBase64(text: string): Uint8Array {
  const clean = text.replace(/[\s=]/g, "");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0, buf = 0, bits = 0;
  for (let i = 0; i < clean.length; i++) {
    const c = clean.charCodeAt(i);
    const v = c < 128 ? REV[c] : -1;
    if (v < 0) throw new CodedError("error", "castle: not base64");
    buf = (buf << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (buf >> bits) & 255;
    }
  }
  return out.subarray(0, o);
}

// ---- Castles -------------------------------------------------------------------------------

const enc = new TextEncoder();
const dec = new TextDecoder();

/** A castle as text. Throws a CodedError "too_big" when it would be over the limit. */
export function encodeCastle(c: Castle, max = CASTLE_MAX): string {
  let name = enc.encode(c.name.trim().slice(0, 40));
  if (name.length > 160) name = name.subarray(0, 160);
  let body = c.data;
  let flags = 0;
  try {
    const packed = deflateSync(c.data, { level: 9 });
    if (packed.length < c.data.length) { body = packed; flags |= FLAG_DEFLATED; }
  } catch { /* keep it raw */ }
  const head = new Uint8Array(5 + name.length);
  head[0] = VERSION;
  head[1] = flags;
  head[2] = Math.max(0, BEACHES.indexOf(c.beach));
  head[3] = c.timeOfDay === null ? 255 : Math.round(Math.max(0, Math.min(1, c.timeOfDay)) * 200);
  head[4] = name.length;
  head.set(name, 5);
  const all = new Uint8Array(head.length + body.length);
  all.set(head, 0);
  all.set(body, head.length);
  const text = PREFIX + toBase64(all);
  if (text.length > max) throw new CodedError("too_big", `castle: ${text.length} characters`);
  return text;
}

/** A castle from text. Throws a CodedError "error" on anything it can't read. */
export function decodeCastle(text: string): Castle {
  if (typeof text !== "string" || !text.startsWith(PREFIX)) throw new CodedError("error", "castle: not a castle");
  if (text.length > CASTLE_MAX * 1.05) throw new CodedError("too_big");
  const all = fromBase64(text.slice(PREFIX.length));
  if (all.length < 5 || all[0] !== VERSION) throw new CodedError("error", "castle: unknown version");
  const flags = all[1];
  const beach = BEACHES[all[2]];
  if (!beach) throw new CodedError("error", "castle: unknown beach");
  const timeOfDay = all[3] === 255 ? null : Math.min(1, all[3] / 200);
  const nameLen = all[4];
  if (5 + nameLen > all.length) throw new CodedError("error", "castle: cut short");
  const name = dec.decode(all.subarray(5, 5 + nameLen));
  let data = all.slice(5 + nameLen);
  if (flags & FLAG_DEFLATED) {
    try { data = inflateSync(data); } catch { throw new CodedError("error", "castle: broken"); }
  }
  return { beach, timeOfDay, name, data };
}

/** A Blob as a data URL (without FileReader, so it works anywhere). */
export async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return "data:" + (blob.type || "application/octet-stream") + ";base64," + toBase64(bytes);
}

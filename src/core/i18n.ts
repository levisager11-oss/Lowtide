// Texts in English and German. Every module adds its own texts with addTexts() when it loads
// and reads them with t(). German uses „…“ quotes and "ss" instead of "ß", like Toki.

export type Lang = "en" | "de";
export type Texts = Record<string, string>;

const all: Record<Lang, Texts> = { en: {}, de: {} };
const listeners = new Set<(lang: Lang) => void>();
let lang: Lang = "en";

/** Add texts for both languages. Keys are dotted names like "ui.menu.play". */
export function addTexts(en: Texts, de: Texts): void {
  Object.assign(all.en, en);
  Object.assign(all.de, de);
}

/** The text for a key, with {name} places filled from vars. Falls back to English, then the key. */
export function t(key: string, vars?: Record<string, string | number>): string {
  let s = all[lang][key] ?? all.en[key] ?? key;
  if (vars) for (const k in vars) s = s.split("{" + k + "}").join(String(vars[k]));
  return s;
}

/** Whether a text exists (for optional texts like item descriptions). */
export function hasText(key: string): boolean {
  return key in all[lang] || key in all.en;
}

export function getLang(): Lang { return lang; }

export function setLang(next: Lang): void {
  if (next === lang) return;
  lang = next;
  try { document.documentElement.lang = next; } catch { /* no page (tests) */ }
  for (const fn of [...listeners]) fn(next);
}

export function onLang(fn: (lang: Lang) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** The language to start in: the browser's, if it is German. */
export function detectLang(): Lang {
  try { return (navigator.language || "en").toLowerCase().startsWith("de") ? "de" : "en"; } catch { return "en"; }
}

/** Every key that has an English but no German text, or the other way round (for tests). */
export function missingTexts(): string[] {
  const out: string[] = [];
  for (const k in all.en) if (!(k in all.de)) out.push("de:" + k);
  for (const k in all.de) if (!(k in all.en)) out.push("en:" + k);
  return out;
}

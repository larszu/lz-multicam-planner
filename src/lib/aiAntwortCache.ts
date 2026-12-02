// Dieselbe Frage kostet nur einmal (nach cable-planner `aiAntwortCache.ts`).
// „Sony FX9" hat heute denselben Sensor wie vorgestern; die Antwort liegt
// 30 Tage, adressiert ueber Anbieter + Modell + Suchen + Prompt. Das Modell
// gehoert in den Schluessel: wer auf „genau" umstellt, will eine neue
// Antwort und nicht die alte aus dem sparsamen Lauf.

const STORAGE_CACHE = 'multicam-ai-antwort-cache';
const STORAGE_AKTIV = 'multicam-ai-cache-aktiv';
const MAX_EINTRAEGE = 80;
const MAX_ZEICHEN = 20000;
export const HALTBAR_MS = 30 * 24 * 60 * 60 * 1000;

type Inhalt = Record<string, { t: number; v: string }>;

export const cacheAktiv = (): boolean => {
  try { return localStorage.getItem(STORAGE_AKTIV) !== 'aus'; } catch { return true; }
};

export const setCacheAktiv = (aktiv: boolean) => {
  try { localStorage.setItem(STORAGE_AKTIV, aktiv ? 'ein' : 'aus'); } catch { /* egal */ }
};

/** FNV-1a, 32 bit — reicht fuer einen Schluessel und braucht kein Paket. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export const cacheSchluessel = (provider: string, modell: string, suchen: number, prompt: string): string =>
  `${provider}:${modell}:${suchen}:${hash(prompt)}:${prompt.length}`;

function lies(): Inhalt {
  try {
    const roh = localStorage.getItem(STORAGE_CACHE);
    const v: unknown = roh ? JSON.parse(roh) : {};
    return v && typeof v === 'object' ? (v as Inhalt) : {};
  } catch {
    return {};
  }
}

function schreib(inhalt: Inhalt) {
  try { localStorage.setItem(STORAGE_CACHE, JSON.stringify(inhalt)); } catch { /* voll: ohne Cache weiter */ }
}

export function antwortAusCache(schluessel: string, jetzt = Date.now()): string | undefined {
  if (!cacheAktiv()) return undefined;
  const e = lies()[schluessel];
  return e && jetzt - e.t <= HALTBAR_MS ? e.v : undefined;
}

export function antwortInCache(schluessel: string, text: string, jetzt = Date.now()) {
  if (!cacheAktiv() || !text || text.length > MAX_ZEICHEN) return;
  const inhalt = lies();
  inhalt[schluessel] = { t: jetzt, v: text };
  const paare = Object.entries(inhalt).sort((a, b) => a[1].t - b[1].t);
  schreib(Object.fromEntries(paare.slice(Math.max(0, paare.length - MAX_EINTRAEGE))));
}

export const cacheGroesse = (): number => Object.keys(lies()).length;
export const cacheLeeren = () => schreib({});

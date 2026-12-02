// Was eine KI-Abfrage kosten darf — drei Modi statt zwanzig Schalter.
// Uebernommen aus cable-planner `aiModus.ts` / `aiKosten.ts` (#1172), dort
// gemessen: teuer sind nicht die Prompts, sondern Websuchen, deren
// Seiteninhalt bei jedem weiteren Schritt erneut als Eingabe zaehlt. Die
// Hebel in der Reihenfolge ihrer Wirkung: Modell, Anzahl der Suchen,
// Denktiefe. Modell, Suchen und `effort` haengen zusammen; der Nutzer waehlt,
// was ihm die Antwort wert ist, die Werte folgen hier.
//
// Der Modus gilt fuer Claude (Anthropic). Die anderen Anbieter laufen mit
// dem Modell aus Einstellungen → KI und ohne Websuche.

export type AiModus = 'sparsam' | 'ausgewogen' | 'genau';

export const AI_MODI: AiModus[] = ['sparsam', 'ausgewogen', 'genau'];
export const AI_MODUS_VORGABE: AiModus = 'ausgewogen';

export interface AiModusProfil {
  claudeModell: string;
  /** Websuchen je Abfrage (`max_uses`); 0 = ohne Suche. */
  webSuchen: number;
  effort: 'low' | 'medium' | 'high';
  maxTokens: number;
}

export const AI_MODUS_PROFILE: Record<AiModus, AiModusProfil> = {
  sparsam: { claudeModell: 'claude-haiku-5-5', webSuchen: 0, effort: 'low', maxTokens: 4000 },
  ausgewogen: { claudeModell: 'claude-sonnet-5-5', webSuchen: 2, effort: 'low', maxTokens: 8000 },
  genau: { claudeModell: 'claude-opus-5-5', webSuchen: 5, effort: 'high', maxTokens: 16000 },
};

const STORAGE_MODUS = 'multicam-ai-modus';
export const AI_MODUS_EVENT = 'multicam:ai-modus';

export function getAiModus(): AiModus {
  try {
    const v = localStorage.getItem(STORAGE_MODUS);
    if (v && (AI_MODI as string[]).includes(v)) return v as AiModus;
  } catch { /* gesperrter Speicher */ }
  return AI_MODUS_VORGABE;
}

export function setAiModus(modus: AiModus) {
  try { localStorage.setItem(STORAGE_MODUS, modus); } catch { /* gesperrter Speicher */ }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(AI_MODUS_EVENT));
}

// ── Preise ──────────────────────────────────────────────────────────────────
// USD je Mio. Token und je Websuche, Anthropic-Preisliste Stand 2026-11
// (Websuche $10 je 1000). Andere Anbieter: kein Preis — die App nennt dann
// nur die Token, statt zu raten.
interface Preis { ein: number; aus: number; cache: number; suche: number }

export const AI_PREISE: Record<string, Preis> = {
  'claude-haiku-5-5': { ein: 0.1, aus: 0.5, cache: 0.01, suche: 0.01 },
  'claude-sonnet-5-5': { ein: 2, aus: 10, cache: 0.1, suche: 0.01 },
  'claude-opus-5-5': { ein: 4, aus: 20, cache: 0.2, suche: 0.01 },
};

export interface AiVerbrauch {
  modell: string;
  ein: number;
  aus: number;
  cache: number;
  cacheNeu: number;
  suchen: number;
  /** Geschaetzt; fehlt, wenn das Modell keinen Preis in der Tabelle hat. */
  usd?: number;
}

/** Cache-Schreiben kostet bei Anthropic 1,25 x Eingabe. */
export function kostenSchaetzen(v: Omit<AiVerbrauch, 'usd'>): number | undefined {
  const p = AI_PREISE[v.modell];
  if (!p) return undefined;
  return (v.ein / 1e6) * p.ein + (v.aus / 1e6) * p.aus + (v.cache / 1e6) * p.cache + (v.cacheNeu / 1e6) * p.ein * 1.25 + v.suchen * p.suche;
}

const STORAGE_VERBRAUCH = 'multicam-ai-verbrauch';
const MAX_EINTRAEGE = 200;

export function verbuchen(v: Omit<AiVerbrauch, 'usd'>): AiVerbrauch {
  const eintrag: AiVerbrauch = { ...v, usd: kostenSchaetzen(v) };
  try {
    localStorage.setItem(STORAGE_VERBRAUCH, JSON.stringify([...verbrauchListe(), eintrag].slice(-MAX_EINTRAEGE)));
  } catch { /* voll: die Anzeige der letzten Abfrage geht trotzdem */ }
  return eintrag;
}

export function verbrauchListe(): AiVerbrauch[] {
  try {
    const roh = localStorage.getItem(STORAGE_VERBRAUCH);
    const liste: unknown = roh ? JSON.parse(roh) : [];
    return Array.isArray(liste) ? (liste as AiVerbrauch[]) : [];
  } catch {
    return [];
  }
}

export function verbrauchSumme(liste = verbrauchListe()) {
  return {
    abfragen: liste.length,
    suchen: liste.reduce((s, v) => s + v.suchen, 0),
    usd: liste.reduce((s, v) => s + (v.usd ?? 0), 0),
    unvollstaendig: liste.some((v) => v.usd === undefined),
  };
}

export function verbrauchLeeren() {
  try { localStorage.removeItem(STORAGE_VERBRAUCH); } catch { /* egal */ }
}

/** „$0.0043" bzw. „$1.27" — in der Oberflaeche immer mit „ca." davor. */
export const usdFormat = (usd: number): string => (usd >= 1 ? `$${usd.toFixed(2)}` : `$${usd.toFixed(4)}`);

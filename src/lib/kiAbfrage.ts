// Eine KI-Abfrage mit Modus, Antwort-Cache und Kostenbuchung — der Weg, den
// KI-Kamera und KI-Planbearbeitung teilen. Anbieter und Schluessel kommen aus
// Einstellungen → KI; der Modus bestimmt bei Claude Modell, Suchen und
// Denktiefe. Die anderen Anbieter fragen ohne Websuche — die Oberflaeche sagt
// das, statt eine Suche vorzutaeuschen.
import { callText, type AiSettings, type AiUsage } from '../utils/aiProviders';
import { AI_MODUS_PROFILE, getAiModus, verbuchen, type AiModus, type AiVerbrauch } from './aiModus';
import { antwortAusCache, antwortInCache, cacheSchluessel } from './aiAntwortCache';

export interface KiAntwort {
  text: string;
  modell: string;
  /** Aus dem Cache: kostete nichts. */
  ausCache: boolean;
  verbrauch?: AiVerbrauch;
}

/** Was der Modus bei diesem Anbieter tatsaechlich bedeutet. */
export function kiLauf(s: AiSettings, modus: AiModus = getAiModus(), suche = true) {
  const p = AI_MODUS_PROFILE[modus];
  if (s.provider.id !== 'anthropic') return { modell: s.model, suchen: 0, effort: undefined, maxTokens: p.maxTokens, sucheMoeglich: false };
  return { modell: p.claudeModell, suchen: suche ? p.webSuchen : 0, effort: p.effort, maxTokens: p.maxTokens, sucheMoeglich: true };
}

export async function kiFragen(s: AiSettings, prompt: string, opt: { modus?: AiModus; suche?: boolean; neu?: boolean; brauchbar?: (text: string) => boolean } = {}): Promise<KiAntwort> {
  const lauf = kiLauf(s, opt.modus, opt.suche ?? true);
  const schluessel = cacheSchluessel(s.provider.id, lauf.modell, lauf.suchen, prompt);
  const alt = opt.neu ? undefined : antwortAusCache(schluessel);
  if (alt) return { text: alt, modell: lauf.modell, ausCache: true };
  let usage: AiUsage | undefined;
  const text = await callText({ ...s, model: lauf.modell }, prompt, {
    maxTokens: lauf.maxTokens,
    webSearches: lauf.suchen || undefined,
    effort: lauf.effort,
    onUsage: (u) => { usage = u; },
  });
  const verbrauch = usage ? verbuchen({ modell: lauf.modell, ...usage }) : undefined;
  // Nur eine verwertbare Antwort kommt in den Cache — sonst kaeme der Fehler 30 Tage lang wieder.
  if (!opt.brauchbar || opt.brauchbar(text)) antwortInCache(schluessel, text);
  return { text, modell: lauf.modell, ausCache: false, verbrauch };
}

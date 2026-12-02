// Modus-Wahl und Kostenzeile, geteilt von KI-Kamera, KI-Planbearbeitung und
// Einstellungen → KI. Eine Wahl, an jeder Stelle dieselbe.
import { format, useTranslation } from '../../i18n';
import { AI_MODI, usdFormat, type AiModus } from '../../lib/aiModus';
import { useAiModus } from './useAiModus';
import { kiLauf, type KiAntwort } from '../../lib/kiAbfrage';
import type { AiSettings } from '../../utils/aiProviders';

export function KiModusWahl({ ai, suche = true, klein = false }: { ai: AiSettings; suche?: boolean; klein?: boolean }) {
  const { t } = useTranslation();
  const [modus, setModus] = useAiModus();
  const name: Record<AiModus, string> = {
    sparsam: t('ki.mode.sparsam', 'Economical'),
    ausgewogen: t('ki.mode.ausgewogen', 'Balanced'),
    genau: t('ki.mode.genau', 'Thorough'),
  };
  const lauf = kiLauf(ai, modus, suche);
  const hinweis = !lauf.sucheMoeglich
    ? format(t('ki.mode.noSearch', '{provider} answers without web search — check the values.'), { provider: ai.provider.label })
    : lauf.suchen > 0
      ? format(t('ki.mode.withSearch', '{model}, up to {n} web searches'), { model: lauf.modell, n: lauf.suchen })
      : format(t('ki.mode.plain', '{model}, no web search'), { model: lauf.modell });
  return (
    <div className={klein ? 'flex flex-wrap items-center gap-1 text-[10px]' : 'flex flex-wrap items-center gap-2 text-xs'}>
      <div role="radiogroup" aria-label={t('ki.mode.label', 'AI mode')} className="flex rounded-bc-full bg-bc-sunken p-0.5">
        {AI_MODI.map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={modus === m}
            onClick={() => setModus(m)}
            className={`rounded-bc-full ${klein ? 'px-1.5 py-0.5' : 'px-2.5 py-1'} ${modus === m ? 'bg-bc-accent text-bc-accent-text' : 'text-bc-muted hover:text-bc-text-bright'}`}
          >
            {name[m]}
          </button>
        ))}
      </div>
      <span className="text-bc-muted">{hinweis}</span>
    </div>
  );
}

/** „ca. $0.0123 · 2 Suchen" — oder „aus dem Cache, kostenlos". */
export function KiKostenZeile({ antwort }: { antwort: KiAntwort | null }) {
  const { t } = useTranslation();
  if (!antwort) return null;
  let text: string;
  if (antwort.ausCache) text = t('ki.cost.cached', 'From the answer cache — no cost.');
  else if (!antwort.verbrauch) text = '';
  else if (antwort.verbrauch.usd === undefined) text = format(t('ki.cost.tokens', '{in} tokens in, {out} out ({model}, no price on file)'), { in: antwort.verbrauch.ein, out: antwort.verbrauch.aus, model: antwort.modell });
  else text = format(t('ki.cost.usd', 'approx. {usd} · {n} web searches · {model}'), { usd: usdFormat(antwort.verbrauch.usd), n: antwort.verbrauch.suchen, model: antwort.modell });
  return text ? <p className="text-[10px] text-bc-muted">{text}</p> : null;
}

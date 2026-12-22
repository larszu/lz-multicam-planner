// KI-Planbearbeitung: Anweisung → Vorschlag als Vorher/Nachher → „Übernehmen"
// als ein Undo-Schritt oder „Verwerfen". Nichts am Plan aendert sich, bevor
// der Nutzer zustimmt (Muster: cable-planner `KiVorschlagDialog`).
import { useEffect, useState } from 'react';
import { FiLoader, FiX } from 'react-icons/fi';
import { format, useTranslation } from '../../i18n';
import { AiError } from '../../utils/aiProviders';
import { kiFragen, type KiAntwort } from '../../lib/kiAbfrage';
import { kiOpsLesen, kiPlanPrompt, kiUebernehmen, kiVorschau, type KameraFeld, type KiOpsGelesen, type KiVorschau } from '../../lib/kiPlan';
import { sceneOutline } from '../../mcp/werkzeuge';
import { projektMerken } from '../../store/projectSave';
import { useAiSettings } from '../Settings/useAiSettings';
import { aiErrorHint } from '../Settings/aiErrorHint';
import { openSettings } from '../Settings/openSettings';
import { KiKostenZeile, KiModusWahl } from './KiModus';
import { useAiModus } from './useAiModus';

/** `nochDa`: der Vorschlag gilt nur fuer das Projekt, zu dem gefragt wurde. */
type Vorschlag = { gelesen: KiOpsGelesen; vorschau: KiVorschau; nochDa: () => boolean };

export default function KiPlanDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const ai = useAiSettings();
  const [modus] = useAiModus();
  const [anweisung, setAnweisung] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [antwort, setAntwort] = useState<KiAntwort | null>(null);
  const [vorschlag, setVorschlag] = useState<Vorschlag | null>(null);
  useEffect(() => {
    const taste = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  }, [onClose]);

  const feldName: Record<KameraFeld, string> = {
    label: t('ki.plan.field.label', 'Name'),
    body: t('ki.plan.field.body', 'Camera'),
    lens: t('ki.plan.field.lens', 'Lens'),
    x: 'x',
    y: 'y',
    z: t('ki.plan.field.z', 'Height'),
    pan: t('ki.plan.field.pan', 'Pan'),
    tilt: t('ki.plan.field.tilt', 'Tilt'),
    focalLength: t('ki.plan.field.focal', 'Focal length'),
    aperture: t('ki.plan.field.aperture', 'f-stop'),
    focusDistance: t('ki.plan.field.focus', 'Focus'),
    extenderActive: t('ki.plan.field.extender', 'Extender'),
  };

  const vorschlagen = async () => {
    setLaeuft(true);
    setFehler(null);
    setVorschlag(null);
    setAntwort(null);
    const nochDa = projektMerken();
    try {
      const a = await kiFragen(ai, kiPlanPrompt(anweisung, sceneOutline()), {
        modus,
        suche: false,
        brauchbar: (text) => { try { kiOpsLesen(text); return true; } catch { return false; } },
      });
      setAntwort(a);
      if (!nochDa()) return;
      const gelesen = kiOpsLesen(a.text);
      setVorschlag({ gelesen, vorschau: kiVorschau(gelesen.ops), nochDa });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const hint = aiErrorHint(e instanceof AiError ? e.kind : 'other', t);
      setFehler(hint ? `${msg} — ${hint}` : msg);
    } finally {
      setLaeuft(false);
    }
  };

  const abgelehnt = vorschlag
    ? [
        ...vorschlag.gelesen.ungueltig.map((u) => `#${u.index + 1}: ${u.grund}`),
        ...vorschlag.vorschau.schritte.filter((s) => !s.ok).map((s) => `${s.op.op}: ${s.text}`),
      ]
    : [];
  const anwendbar = vorschlag?.vorschau.schritte.some((s) => s.ok) ?? false;

  const uebernehmen = () => {
    if (!vorschlag) return;
    if (vorschlag.nochDa()) kiUebernehmen(vorschlag.vorschau);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[250] flex items-center justify-center bg-bc-scrim p-4">
      <div role="dialog" aria-modal="true" aria-label={t('ki.plan.title', 'Edit plan with AI')} className="bc-dialog flex max-h-full w-full max-w-[560px] flex-col overflow-y-auto">
        <div className="bc-panel-head justify-between">
          <span className="text-lg font-bold text-bc-text-bright">{t('ki.plan.title', 'Edit plan with AI')}</span>
          <button type="button" onClick={onClose} className="grid place-items-center rounded-bc-full text-bc-muted hover:bg-bc-hover hover:text-bc-text-bright" aria-label={t('library.close', 'Close')}>
            <FiX size={16} />
          </button>
        </div>
        <div className="flex flex-col gap-3 px-5 pb-5 pt-2 text-xs text-bc-text">
          {!ai.apiKey ? (
            <>
              <p>{t('ki.plan.noKey', 'Add an AI key in Settings → AI first. The key stays on this device.')}</p>
              <button type="button" className="bc-btn-primary self-start px-3 py-1.5" onClick={() => { onClose(); openSettings('ai'); }}>
                {t('ki.plan.openSettings', 'Open AI settings')}
              </button>
            </>
          ) : (
            <>
              <p>{t('ki.plan.intro', 'Describe the change. You see the result before anything in the plan changes.')}</p>
              <textarea
                value={anweisung}
                onChange={(e) => setAnweisung(e.target.value)}
                rows={3}
                autoFocus
                placeholder={t('ki.plan.placeholder', 'e.g. "Set camera 3 to a medium shot on the speaker" or "Add two PTZ cameras left of the stage"')}
                aria-label={t('ki.plan.instruction', 'Instruction')}
                className="rounded-bc-m border border-bc-border bg-bc-panel-raised px-2 py-1.5 text-bc-text-bright"
                onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && anweisung.trim() && !laeuft) void vorschlagen(); }}
              />
              <KiModusWahl ai={ai} suche={false} />
              <button type="button" className="bc-btn-soft flex items-center gap-1 self-start px-3 py-1.5" disabled={!anweisung.trim() || laeuft} onClick={() => void vorschlagen()}>
                {laeuft && <FiLoader size={13} className="animate-spin" />}
                {laeuft ? t('ki.plan.asking', 'Asking the AI…') : t('ki.plan.propose', 'Get proposal')}
              </button>
              <KiKostenZeile antwort={antwort} />
              {fehler && <p className="break-words text-bc-red-text" role="alert">{fehler}</p>}
            </>
          )}

          {vorschlag && (
            <div className="flex flex-col gap-2" aria-live="polite">
              {vorschlag.gelesen.notiz && <p className="text-bc-muted">{vorschlag.gelesen.notiz}</p>}
              {vorschlag.vorschau.aenderungen.length === 0 && <p>{t('ki.plan.nothing', 'The proposal changes nothing in the plan.')}</p>}
              {vorschlag.vorschau.aenderungen.map((a, i) => (
                <div key={i} className="rounded-bc-m bg-bc-sunken px-3 py-2">
                  <div className="font-semibold text-bc-text-bright">
                    {a.label}
                    {a.neu && <span className="ml-2 rounded-bc-full bg-bc-accent px-1.5 text-[10px] text-bc-accent-text">{t('ki.plan.new', 'new')}</span>}
                  </div>
                  <ul className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 tabular-nums">
                    {a.felder.map((f) => (
                      <li key={f.feld} className="contents">
                        <span className="text-bc-muted">{feldName[f.feld]}</span>
                        <span>{f.vorher !== undefined ? `${f.vorher} → ${f.nachher}` : f.nachher}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {abgelehnt.length > 0 && (
                <div className="text-bc-yellow-text">
                  <p className="font-semibold">{format(t('ki.plan.refused', '{n} step(s) not applicable — they are left out:'), { n: abgelehnt.length })}</p>
                  <ul className="list-disc pl-4">
                    {abgelehnt.map((z, i) => <li key={i} className="break-words">{z}</li>)}
                  </ul>
                </div>
              )}
              <div className="flex items-center gap-2">
                <button type="button" className="bc-btn-primary px-3 py-1.5" disabled={!anwendbar} onClick={uebernehmen}>
                  {t('ki.plan.apply', 'Apply')}
                </button>
                <button type="button" className="bc-btn-soft px-3 py-1.5" onClick={() => setVorschlag(null)}>
                  {t('ki.plan.discard', 'Discard')}
                </button>
                <span className="text-bc-muted">{t('ki.plan.oneStep', 'Applied as one step — Ctrl+Z reverts it.')}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

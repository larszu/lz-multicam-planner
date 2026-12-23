// Updates der installierten App (#325). Pruefen, Laden und Neustarten sind drei
// Schritte mit je einem eigenen Knopf; der Dienst dahinter ist
// `electron/updater.cjs`. Beim Start prueft die App nur: dieser Dialog kommt
// allein, wenn es etwas Neues gibt, „aktuell" und „offline" bleiben still.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FiX } from 'react-icons/fi';
import { useTranslation, format } from '../../i18n';
import { UPDATES_OPEN_EVENT, updatesBridge, type UpdateCheck } from '../../lib/updates';

type Phase = 'checking' | 'result' | 'downloading' | 'ready' | 'restarting' | 'download-failed' | 'install-failed';

function Knopf({ haupt, disabled, onClick, children }: { haupt?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={haupt ? 'bc-btn-primary' : 'bc-btn-soft'} style={{ padding: '8px 16px' }} disabled={disabled} onClick={onClick}>{children}</button>
  );
}

export default function UpdateDialog({ unsaved, onSave }: { unsaved: boolean; onSave: () => void }) {
  const { t, language } = useTranslation();
  const bridge = updatesBridge();
  const [offen, setOffen] = useState(false);
  const [check, setCheck] = useState<UpdateCheck>();
  const [phase, setPhase] = useState<Phase>('checking');
  const [percent, setPercent] = useState(0);
  const [detail, setDetail] = useState<string>();
  /** Zwischen „Herunterladen" und Neustart zeigt der Menueeintrag den Stand, statt neu zu pruefen. */
  const beschaeftigt = useRef(false);

  useEffect(() => {
    if (!bridge) return;
    const zeigen = (r: UpdateCheck) => { setCheck(r); setPhase(r.ready ? 'ready' : 'result'); };
    void bridge.check().then((r) => {
      if (r.state !== 'available') return;
      zeigen(r);
      setOffen(true);
    });
    const auf = () => {
      setOffen(true);
      if (beschaeftigt.current) return;
      setPhase('checking');
      void bridge.check().then(zeigen);
    };
    window.addEventListener(UPDATES_OPEN_EVENT, auf);
    const ab = bridge.onEvent((e) => {
      if (e.kind === 'progress') setPercent(e.percent);
      else { beschaeftigt.current = false; setDetail(e.message); setPhase('install-failed'); setOffen(true); }
    });
    return () => { window.removeEventListener(UPDATES_OPEN_EVENT, auf); ab(); };
  }, [bridge]);

  useEffect(() => {
    if (!offen) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOffen(false); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [offen]);

  if (!bridge || !offen) return null;

  const laden = async () => {
    setPercent(0);
    setDetail(undefined);
    setPhase('downloading');
    beschaeftigt.current = true;
    const r = await bridge.download();
    beschaeftigt.current = false;
    setDetail(r.message);
    setPhase(r.ok ? 'ready' : 'download-failed');
    // Wer ausgeblendet hat, erfaehrt so, dass es weitergehen kann.
    setOffen(true);
  };
  const installieren = async () => {
    setPhase('restarting');
    beschaeftigt.current = true;
    if ((await bridge.install()).ok) return;
    beschaeftigt.current = false;
    setDetail(undefined);
    setPhase('install-failed');
  };
  const zu = () => setOffen(false);
  const version = check?.latest ?? '';

  const releaseSeite = () => { void bridge.openRelease(check?.latest); };
  const spaeter = <Knopf onClick={zu}>{t('updates.later', 'Later')}</Knopf>;
  const schliessen = <Knopf haupt onClick={zu}>{t('updates.close', 'Close')}</Knopf>;

  let titel = t('updates.title', 'Updates');
  let text: ReactNode;
  let knoepfe: ReactNode = schliessen;
  let meldung: string | undefined;

  if (phase === 'checking') {
    text = <p>{t('updates.checking', 'Looking for a newer version …')}</p>;
  } else if (phase === 'downloading') {
    titel = format(t('updates.downloading', 'Loading version {version}'), { version });
    text = (
      <>
        <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={titel} className="h-2 w-full overflow-hidden rounded-bc-full bg-bc-panel-raised">
          <div className="h-full rounded-bc-full bg-bc-accent" style={{ width: `${percent}%` }} />
        </div>
        <p className="mt-3 text-bc-muted">{t('updates.downloadingHint', 'You can keep working. Nothing is installed until you restart.')}</p>
      </>
    );
    knoepfe = <Knopf onClick={zu}>{t('updates.hide', 'Hide')}</Knopf>;
  } else if (phase === 'ready' || phase === 'restarting') {
    titel = format(t('updates.ready', 'Version {version} is ready'), { version });
    text = (
      <>
        <p>{t('updates.readyBody', 'The app closes for the installation and opens again.')}</p>
        {unsaved && <p className="mt-2">{t('updates.readyUnsaved', 'Your project has unsaved changes. Save it first.')}</p>}
      </>
    );
    knoepfe = (
      <>
        {spaeter}
        {unsaved && <Knopf onClick={onSave}>{t('updates.save', 'Save project')}</Knopf>}
        <Knopf haupt disabled={phase === 'restarting'} onClick={installieren}>{t('updates.restart', 'Install and restart')}</Knopf>
      </>
    );
  } else if (phase === 'download-failed') {
    titel = t('updates.downloadFailed', 'The update could not be loaded');
    text = <p>{t('updates.downloadFailedBody', 'Your installed version is unchanged. Try again, or load the installer from the release page.')}</p>;
    meldung = detail;
    knoepfe = <>{spaeter}<Knopf onClick={releaseSeite}>{t('updates.releasePage', 'Open release page')}</Knopf><Knopf haupt onClick={laden}>{t('updates.retry', 'Try again')}</Knopf></>;
  } else if (phase === 'install-failed') {
    titel = t('updates.installFailed', 'The update was not installed');
    text = <p>{t('updates.installFailedBody', 'Your installed version keeps working. Load the installer from the release page and run it yourself.')}</p>;
    meldung = detail;
    knoepfe = <>{spaeter}<Knopf haupt onClick={releaseSeite}>{t('updates.releasePage', 'Open release page')}</Knopf></>;
  } else if (check?.state === 'available') {
    titel = format(t('updates.available', 'Version {version} is available'), { version });
    const datum = check.releaseDate && !Number.isNaN(Date.parse(check.releaseDate))
      ? new Date(check.releaseDate).toLocaleDateString(language) : undefined;
    text = (
      <>
        <p className="text-bc-muted">
          {datum && `${format(t('updates.released', 'Released on {date}.'), { date: datum })} `}
          {format(t('updates.installed', 'You have version {version}.'), { version: check.current })}
        </p>
        {check.notes && (
          <pre className="mt-3 max-h-[30vh] overflow-y-auto whitespace-pre-wrap break-words rounded-bc-m bg-bc-panel-raised font-sans text-xs text-bc-text" style={{ padding: '10px 12px' }}>{check.notes}</pre>
        )}
        {check.manual === 'mac' && <p className="mt-3">{t('updates.manualMac', 'On the Mac the app cannot replace itself. Load the new version from the release page and drag it into your Applications folder. Projects and settings stay.')}</p>}
        {check.manual === 'portable' && <p className="mt-3">{t('updates.manualPortable', 'The portable version cannot replace itself. Load the new file from the release page and start it instead of the old one. Projects and settings stay.')}</p>}
        {check.manual === 'other' && <p className="mt-3">{t('updates.manualOther', 'On this system the app cannot replace itself. Load the new version from the release page.')}</p>}
      </>
    );
    knoepfe = (
      <>
        {spaeter}
        {check.manual
          ? <Knopf haupt onClick={releaseSeite}>{t('updates.releasePage', 'Open release page')}</Knopf>
          : <Knopf haupt onClick={laden}>{t('updates.download', 'Download')}</Knopf>}
      </>
    );
  } else if (check?.state === 'current') {
    titel = t('updates.current', 'You are up to date');
    text = <p>{format(t('updates.installed', 'You have version {version}.'), { version: check.current })}</p>;
  } else if (check?.state === 'offline') {
    titel = t('updates.offline', 'No connection');
    text = <p>{t('updates.offlineBody', 'The app cannot reach GitHub right now. Everything else keeps working; check again later.')}</p>;
  } else if (check?.state === 'unsupported') {
    text = <p>{t('updates.unsupported', 'Updates are checked in the installed app only.')}</p>;
  } else {
    titel = t('updates.failed', 'The check did not work');
    text = <p>{t('updates.failedBody', 'You can look for a newer version on the release page.')}</p>;
    meldung = check?.message;
    knoepfe = <><Knopf onClick={releaseSeite}>{t('updates.releasePage', 'Open release page')}</Knopf>{schliessen}</>;
  }

  return (
    <div
      className="fixed inset-0 z-[250] flex items-center justify-center bg-bc-scrim p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) zu(); }}
    >
      <div role="dialog" aria-modal="true" aria-label={titel} className="bc-dialog flex max-h-full w-full max-w-[480px] flex-col">
        <div className="bc-panel-head justify-between">
          <span className="text-lg font-bold text-bc-text-bright">{titel}</span>
          <button type="button" onClick={zu} className="grid place-items-center rounded-bc-full text-bc-muted hover:bg-bc-hover hover:text-bc-text-bright" aria-label={t('updates.close', 'Close')}>
            <FiX size={16} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto text-[13px] leading-relaxed text-bc-text" style={{ padding: '4px 20px 8px' }} aria-live="polite">
          {text}
          {meldung && <p className="mt-2 break-words text-xs text-bc-muted select-text">{meldung}</p>}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 text-[13px]" style={{ padding: '12px 20px 20px' }}>{knoepfe}</div>
      </div>
    </div>
  );
}

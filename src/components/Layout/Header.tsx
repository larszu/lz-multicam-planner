import { useStore, APP_VERSION, hatZwischenablage, buildProjectFile } from '../../store/useStore';
import { auswahlGroesse, bereinigt } from '../../utils/auswahl';
import { FiCamera, FiBox, FiSliders, FiSave, FiUpload, FiDownload, FiX, FiCheck, FiMap, FiMapPin, FiFileText, FiPlus, FiSettings, FiRotateCcw, FiRotateCw, FiCopy, FiClipboard, FiTrash2, FiSun, FiLink, FiLink2, FiZap } from 'react-icons/fi';
import { gruppenLage } from '../../utils/anordnen';
import { history, useHistoryState } from '../../store/history';
import { toVenueExchange, parseVenueExchange } from '../../utils/venueExchange';
import { cameraListOf, buildAvPlanExport, regieSceneOf } from '../../store/avplanExport';
import { sendRegieScene, useBridgeLive } from '../../store/bridgeLive';
import type { RegieSendResult } from '../../utils/bridgeLive';
import { parseAvPlan } from '../../utils/avplan';
import { lichtplanAusText } from '../../utils/foreignView';
import { useRef, useCallback, useState, useEffect, useMemo, lazy, Suspense } from 'react';
import type { ExportMode } from '../Export/ExportPanel';
import { editModeOf, type EditMode } from '../../types';
import { useTranslation, format } from '../../i18n';
import ZoomControl from './ZoomControl';
import { Menu, MenuItem, MenuSeparator, MenuHeading } from './Menu';
import SettingsDialog from '../Settings/SettingsDialog';
import { OPEN_SETTINGS_EVENT, type SettingsSection } from '../Settings/openSettings';
import { TABS, type TabDef } from './tabs';
import Signet from './Signet';
import ThemaUmschalter from './ThemaUmschalter';

// Die Uebersetzungsfunktion, wie sie `useTranslation` liefert.
type TFn = (key: string, en: string) => string;
import { buildShiftReport, printShiftReport } from '../../utils/shiftReport';
import { shiftReportFingerprint } from '../../utils/documentContent';
import { buildStamp } from '../../utils/documentStamp';
import { openFirstSteps } from './firstStepsEvent';
import { canOpenWithTarget, currentElectronPath, openedFromInput, openProjectWithTarget, reportDocumentState, saveProject, saveProjectAs, useProjectFileState } from '../../store/projectSave';
import { CAMERA_MAP_EVENT } from '../../utils/cameraMap';
import { KAMERA_PDF_EVENT } from '../../utils/kameraBlatt';
import { glbAbmessungen, kartenMassstab, referenzPruefung } from '../../utils/karteScan';
import { aenderungenHtml, planAenderungen, planZusammenfuehren, standAusDatei } from '../../utils/planAenderungen';
import { vorlageLoeschen, vorlageSpeichern, vorlagenLesen } from '../../utils/szenenvorlagen';
import { inventarCsv, kabelCsv, kabelEtiketten, lichtCsv, mikrofonCsv } from '../../utils/crewBerichte';
import { crewKarte, materialCsv, materialliste, zuteilungCsv } from '../../utils/crewLink';
import { kameraBerichtHtml } from '../../utils/kameraBericht';
import { optikPaketErstellen, optikPaketLesen, optikPaketNeu, optikPaketText } from '../../utils/optikPaket';
import { CAMERAS } from '../../data/cameras';
import { LENSES } from '../../data/lenses';
const KiPlanDialog = lazy(() => import('../Ki/KiPlanDialog'));


// Edit-mode slider options (issue #43). Each mode locks everything except its
// own category in the 2D plan; "All" honours each object's manual lock flag.
const getEditModes = (t: TFn): { id: EditMode; label: string; title: string }[] => [
  { id: 'all', label: t('header.editMode.all', 'All'), title: t('header.editMode.all.title', 'Edit everything (respects per-object locks)') },
  { id: 'floorplan', label: t('header.editMode.floorplan', 'Floor plan'), title: t('header.editMode.floorplan.title', 'Edit only the floor plan & walls') },
  { id: 'stage', label: t('header.editMode.stage', 'Stage'), title: t('header.editMode.stage.title', 'Edit only stages') },
  { id: 'objects', label: t('header.editMode.objects', 'Objects'), title: t('header.editMode.objects.title', 'Edit only objects & persons') },
  { id: 'cameras', label: t('header.editMode.cameras', 'Cameras'), title: t('header.editMode.cameras.title', 'Edit only cameras') },
];

type RegieStand = 'waiting' | { ok: true; time: string } | Exclude<RegieSendResult, { ok: true }>;

/** Zweite Zeile von „Szene an die Bridge senden". */
const regieSendNote = (t: TFn, s: RegieStand | null): string => {
  if (s === null) return t('header.regieSend.note', 'Straight to the connected bridge');
  if (s === 'waiting') return t('header.regieSend.waiting', 'Waiting for the bridge…');
  if (s.ok) return format(t('header.regieSend.sent', 'Sent at {time}'), { time: s.time });
  switch (s.reason) {
    case 'offline': return t('header.regieSend.failed', 'Not sent: no connection to the bridge');
    case 'foreign': return t('header.regieSend.foreign', 'Not sent: the bridge takes no scene from this address. Use the desktop app on the computer the bridge runs on, or save “Auto director scene” and open the file in the bridge.');
    case 'refused': return format(t('header.regieSend.refused', 'The bridge did not take the scene: {msg}'), { msg: s.message });
    case 'timeout': return t('header.regieSend.timeout', 'The bridge did not confirm the scene. It needs a version with the auto director.');
  }
};

type HeaderProps = {
  onSelectTab: (tabId: string) => void;
  /** Reiter der Fokusansicht; im Grid gibt es keinen einzelnen aktiven. */
  activeTabId: string | null;
  onSetLayoutMode: (mode: 'focus' | 'grid') => void;
  onApplyPreset: (presetId: string) => void;
  onSaveLayoutPreset: (name: string) => void;
  onDeleteLayoutPreset: (presetId: string) => void;
  onDragNewPanel: (tabId: string, event: DragEvent) => void;
  layoutPresetOptions: { id: string; label: string }[];
  layoutMode: 'focus' | 'grid' | 'custom';
  /** Oeffnet den Lager-/Bestand-Dialog (projektuebergreifend). */
  onOpenInventory: () => void;
};

export default function Header({
  onSelectTab,
  activeTabId,
  onSetLayoutMode,
  onApplyPreset,
  onSaveLayoutPreset,
  onDeleteLayoutPreset,
  onDragNewPanel,
  layoutPresetOptions,
  layoutMode,
  onOpenInventory,
}: HeaderProps) {
  const { t } = useTranslation();
  // Die Reiter tragen ihren i18n-Schluessel in `tabs.ts`; hier wird er
  // eingeloest. Wer keinen hat, steht mit seinem Label fuer sich.
  const beschriftung = (tab: TabDef) => (tab.key ? t(tab.key, tab.label) : tab.label);
  const editModes = useMemo(() => getEditModes(t), [t]);
  const { venue, projectVersion, lastSavedVersion, newProject, editGroups, setEditMode, avForeign, showForeign, toggleShowForeign } = useStore();
  const { canUndo, canRedo } = useHistoryState();
  const ausgewaehlt = useStore((s) => auswahlGroesse(bereinigt(s.auswahl, s.cameras, s.persons)));
  const kannGruppieren = useStore((s) => gruppenLage(s.auswahl.personIds, s.persons).gruppieren);
  const kannAufloesen = useStore((s) => gruppenLage(s.auswahl.personIds, s.persons).aufloesen);
  const modKey = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
  const hasForeignLighting = !!(avForeign.lighting && Array.isArray((avForeign.lighting as { fixtures?: unknown }).fixtures) && (avForeign.lighting as { fixtures: unknown[] }).fixtures.length > 0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const venueInputRef = useRef<HTMLInputElement>(null);
  const avplanInputRef = useRef<HTMLInputElement>(null);
  const lichtplanInputRef = useRef<HTMLInputElement>(null);
  const unsaved = projectVersion !== lastSavedVersion;
  const [savePresetName, setSavePresetName] = useState('');
  const [showSaveInput, setShowSaveInput] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState<SettingsSection | null>(null);
  const [kiPlanOpen, setKiPlanOpen] = useState(false);
  useEffect(() => {
    const oeffnen = (e: Event) => setSettingsOpen((e as CustomEvent<SettingsSection>).detail ?? 'general');
    window.addEventListener(OPEN_SETTINGS_EVENT, oeffnen);
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, oeffnen);
  }, []);
  const saveInputRef = useRef<HTMLInputElement>(null);

  // DIE VIER AUSSENKLICK-EFFEKTE SIND WEG. Preset-, Export-, Austausch- und
  // Edit-Modus-Klappe hatten jede ihren eigenen `useEffect` mit derselben
  // zwoelf Zeilen langen Mechanik - vier Abschriften einer Sache, und die
  // Escape-Taste schloss keine davon. Das kann jetzt `Menu` einmal.
  // Auto-focus the save input when shown
  useEffect(() => {
    if (showSaveInput) saveInputRef.current?.focus();
  }, [showSaveInput]);

  const handleSavePresetSubmit = useCallback(() => {
    if (!savePresetName.trim()) return;
    onSaveLayoutPreset(savePresetName.trim());
    setSavePresetName('');
    setShowSaveInput(false);
  }, [onSaveLayoutPreset, savePresetName]);

  // #199 — Desktop und Browser mit File System Access oeffnen mit Ziel,
  // damit „Speichern" danach ohne Dialog in dieselbe Datei schreibt. Die
  // uebrigen Browser bekommen das klassische Datei-Feld.
  const handleLoad = useCallback(() => {
    // Synchron entscheiden: das Datei-Feld oeffnet nur mit frischer
    // Nutzer-Geste, ein `await` davor kann sie in Firefox/Safari aufbrauchen.
    if (canOpenWithTarget()) void openProjectWithTarget();
    else fileInputRef.current?.click();
  }, []);

  const saveTexts = useMemo(() => ({
    promptName: t('header.saveAs.prompt', 'File name'),
    downloaded: t('header.save.downloaded', 'This browser cannot overwrite files, so {name} was downloaded. Chrome, Edge or the desktop app save in place.'),
    failed: t('header.save.failed', 'Could not save the file. Use Save as… to choose another location.'),
  }), [t]);
  const fileState = useProjectFileState();
  const handleSave = useCallback(() => { void saveProject(saveTexts); }, [saveTexts]);
  const handleSaveAs = useCallback(() => { void saveProjectAs(saveTexts); }, [saveTexts]);

  // Strg/⌘+S und Strg/⌘+Shift+S — auch in Eingabefeldern: dort gibt es kein
  // eigenes Speichern, und der Browser boete sonst an, die SEITE zu sichern.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 's') return;
      e.preventDefault();
      if (e.shiftKey) handleSaveAs(); else handleSave();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleSave, handleSaveAs]);

  // Fenstertitel und (macOS) Dokument-Zustand des Fensters.
  const titleName = [venue.projectNumber?.trim(), fileState.fileName ?? venue.name].filter(Boolean).join(' · ');
  useEffect(() => {
    document.title = `${unsaved ? '● ' : ''}${titleName} — LZ Multicam Planner`;
    reportDocumentState(currentElectronPath(), unsaved);
  }, [titleName, unsaved]);

  const handleFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await openedFromInput(file);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, []);

  // Bedarf 50 — das Uebergabe-Blatt. Der Stempel kommt aus DERSELBEN
  // Ableitung wie der Bericht (`shiftReportFingerprint`), sonst stempelt er
  // etwas anderes, als gedruckt wird — die Regel von ADR-004.
  const handlePrintShift = useCallback(() => {
    const s = useStore.getState();
    const bericht = buildShiftReport(s.cameras);
    const stamp = buildStamp({
      project: s.venue.name,
      current: shiftReportFingerprint(bericht),
      now: new Date(),
    });
    printShiftReport(bericht, s.venue.name, stamp);
  }, []);

  const handleExport = useCallback((mode: ExportMode = 'current') => {
    window.dispatchEvent(new CustomEvent('multicam-export', { detail: { mode } }));
  }, []);

  // ── Venue-Austausch: exportiert den geteilten Raum (Floor-Plan, Waende,
  // Stage, Personen) als neutrale .venue.json, die auch Light-Planner liest.
  const handleExportVenue = useCallback(() => {
    const s = useStore.getState();
    const ex = toVenueExchange({
      venue: s.venue, persons: s.persons, walls: s.walls, backgroundPlan: s.backgroundPlan,
      appVersion: APP_VERSION, exportedAt: new Date().toISOString(),
      // ADR-005 — was MultiCam am eingelesenen Raum nicht modelliert, geht
      // unveraendert wieder mit hinaus.
      stageForeign: s.stageForeign,
      floorPlanForeign: s.floorPlanForeign,
      wallForeign: s.wallForeign,
      personForeign: s.personForeign,
    });
    const blob = new Blob([JSON.stringify(ex, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${s.venue.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.venue.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  // Exportiert die platzierten Kameras als camera-list fuer den Cable-Planner
  // (dort werden sie zu verkabelbaren Equipment-Nodes).
  const handleExportCameras = useCallback(() => {
    const s = useStore.getState();
    const ex = cameraListOf(s, new Date().toISOString());
    const blob = new Blob([JSON.stringify(ex, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${s.venue.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.cameras.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  // Szene fuer die Auto-Regie: als Datei oder direkt an die verbundene Bridge.
  const bridgeVerbunden = useBridgeLive((s) => s.status === 'connected');
  const [regieStand, setRegieStand] = useState<RegieStand | null>(null);
  const handleExportRegie = useCallback(() => {
    const s = useStore.getState();
    const blob = new Blob([JSON.stringify(regieSceneOf(s, new Date().toISOString()), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${s.venue.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.regie.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);
  const handleSendRegie = async () => {
    if (regieStand === 'waiting') return;
    setRegieStand('waiting');
    const antwort = await sendRegieScene(regieSceneOf(useStore.getState(), new Date().toISOString()));
    setRegieStand(antwort.ok ? { ok: true, time: new Date().toLocaleTimeString() } : antwort);
  };

  // ── Gesamtprojekt (.avplan): verlustfrei. MultiCam bearbeitet den cameras-
  // Slot nativ und reicht lighting/cabling 1:1 durch.
  const handleExportAvplan = useCallback(() => {
    const s = useStore.getState();
    const avplan = buildAvPlanExport(s, new Date().toISOString());
    const blob = new Blob([JSON.stringify(avplan, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${s.venue.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.avplan`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const handleImportAvplan = useCallback(() => {
    avplanInputRef.current?.click();
  }, []);

  const handleAvplanFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        useStore.getState().importAvPlan(parseAvPlan(await file.text()));
      } catch (err) {
        alert(format(t('header.import.avplanFailed', '.avplan import failed: {msg}'), { msg: err instanceof Error ? err.message : String(err) }));
      }
    }
    if (avplanInputRef.current) avplanInputRef.current.value = '';
  }, [t]);

  const handleLichtplanFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        useStore.getState().setLichtplan(lichtplanAusText(await file.text()));
      } catch (err) {
        alert(err instanceof Error && err.message === 'json'
          ? t('header.lightPlanImport.notJson', 'This file cannot be read (not JSON).')
          : t('header.lightPlanImport.noFixtures', 'No light plan found: the file has no fixtures. Use a project file from LZ Light Planner (.lightplan.json) or a full project (.avplan).'));
      }
    }
    if (lichtplanInputRef.current) lichtplanInputRef.current.value = '';
  }, [t]);

  const handleImportVenue = useCallback(() => {
    venueInputRef.current?.click();
  }, []);

  const handleVenueFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const ex = parseVenueExchange(await file.text());
        useStore.getState().importVenueExchange(ex);
      } catch (err) {
        alert(format(t('header.import.venueFailed', 'Venue import failed: {msg}'), { msg: err instanceof Error ? err.message : String(err) }));
      }
    }
    if (venueInputRef.current) venueInputRef.current.value = '';
  }, [t]);

  return (
    <>
      {/* ─────────────────────────────────────────────────────────────────
          Die Kopfzeile im Schnitt der Suite (ADR-007 Abschnitt 6):
          40 px hoch · Menues links · Einstellungen rechts aussen.

          NUTZER-AUFTRAG 2026-09-11: „Stelle sicher das in allen repos
          uebergreifend das Einstellungen Menue an der gleichen Stelle ist wie
          im Cable planner und das die obere Menueleiste gleich aufgebaut
          ist" — und, auf Rueckfrage: auch die Menue-INHALTE angleichen.

          WAS SICH GEAENDERT HAT. Vorher standen in dieser einen Zeile: der
          App-Name, vier Modul-Reiter, ein Layout-Umschalter, ein
          Edit-Modus-Menue, ein Preset-Menue, sechs lose Knoepfe (Speichern,
          Oeffnen, Lager, Austausch, Export) und der Zoom. Fuenf verschiedene
          Sorten Bedienung nebeneinander — der Nutzer musste raten, welches
          davon was tut, und auf schmalen Fenstern schob die linke Gruppe die
          rechte aus dem Bild.

          Jetzt: Menues (File · Edit · Tools · View · Help) links, die
          Modul-Reiter in einer EIGENEN Zeile darunter, die Einstellungen als
          letzter Bedienpunkt rechts. Die Reiter sind kein Menue — sie sind
          Modul-Navigation, in der Suite ist das die Rail links, hier eine
          Zeile fuer sich.

          DIE REIHENFOLGE IST DIE DES CABLE PLANNERS und keine Geschmacksfrage:
          `scripts/chrome-parity.mjs` in der Suite misst sie in allen Apps,
          `src/__tests__/kopfzeile.test.ts` in diesem Repo misst dieselbe
          Zusage schon vor dem Vendorieren.
          ───────────────────────────────────────────────────────────────── */}
      <header className="bc-topbar">
        <div className="flex min-w-0 shrink-0 items-center gap-2 text-bc-text-bright">
          <Signet className="mr-1 h-5 w-auto shrink-0" />
          <span className="hidden text-sm font-bold sm:inline">LZ Multicam Planner</span>
          <span className="ml-2 hidden truncate text-xs text-bc-muted lg:inline" title={fileState.fileName ?? undefined}>— {titleName}</span>
          {/* Minimal unsaved-changes indicator (no project-version counter). */}
          {unsaved && (
            <span
              className="shrink-0 rounded-bc-full bg-bc-yellow/15 px-2 py-0.5 text-xs font-medium text-bc-yellow-text sm:ml-2"
              title={t('header.unsaved.title', 'There are unsaved changes — use Save to write a .mcplan file')}
            >
              <span aria-hidden="true" className="sm:hidden">●</span>
              <span className="hidden sm:inline">{t('header.unsaved', '● unsaved')}</span>
            </span>
          )}
          {fileState.notice && (
            <span role="status" className="ml-2 hidden max-w-xs truncate text-xs text-bc-muted md:inline" title={fileState.notice}>
              {fileState.notice}
            </span>
          )}
        </div>

        {/* Die fuenf Menues in EINER Gruppe (B-77) — sie ist es, die auf
            schmalen Fenstern rollt, und nicht die ganze Kopfzeile. Gemessen
            bei 390 px: das Help-Menue endete bei 419 px, die Einstellungen
            bei 463 px. Beides lag ausserhalb des Fensters und war auf einem
            Telefon nicht erreichbar. Die Gruppe darf rollen, weil die
            Klappen seit B-77 am Fenster haengen und nicht mehr in ihr. */}
        <div className="bc-menubar">
        {/* ── File ── */}
        <Menu label={t('app.menu.file', 'File')}>
          {(close) => (
            <>
              <MenuItem
                icon={<FiPlus size={13} />}
                onClick={() => {
                  close();
                  // DIE VERNEINUNG IST DER PUNKT: OK fuehrt aus, Abbrechen
                  // laesst alles stehen. Ein Bestaetigungsdialog, dessen
                  // Abbruch die Tat ausfuehrt, ist schlimmer als gar keiner.
                  if (!window.confirm(t('header.new.confirm', 'New project — the current one is replaced. Continue?'))) return;
                  newProject();
                }}
                note={t('header.new.note', 'Empty venue, no cameras')}
              >
                {t('header.new', 'New project')}
              </MenuItem>
              <MenuItem icon={<FiUpload size={13} />} onClick={() => { close(); handleLoad(); }}>
                {t('header.open', 'Open…')}
              </MenuItem>
              <MenuSeparator />
              <MenuItem
                icon={<FiSave size={13} />}
                onClick={() => { close(); handleSave(); }}
                note={fileState.fileName ? `${fileState.fileName} · ${modKey}+S` : `${modKey}+S`}
              >
                {t('header.save', 'Save')}
              </MenuItem>
              <MenuItem
                icon={<FiSave size={13} />}
                onClick={() => { close(); handleSaveAs(); }}
                note={`${t('header.saveAs.note', 'Always asks for a name and location')} · ${modKey}+Shift+S`}
              >
                {t('header.saveAs', 'Save as…')}
              </MenuItem>

              <MenuSeparator />
              <MenuHeading>{t('header.scene.heading', 'Scene templates')}</MenuHeading>
              <MenuItem
                icon={<FiSave size={13} />}
                onClick={() => {
                  close();
                  const name = prompt(t('header.scene.name', 'Name of the template'));
                  if (!name) return;
                  if (!vorlageSpeichern(localStorage, name, JSON.parse(JSON.stringify(buildProjectFile(useStore.getState()))))) alert(t('header.scene.failed', 'The template could not be saved.'));
                }}
              >
                {t('header.scene.save', 'Save scene as template…')}
              </MenuItem>
              <MenuItem
                icon={<FiTrash2 size={13} />}
                onClick={() => {
                  close();
                  const liste = vorlagenLesen(localStorage);
                  const name = prompt(t('header.scene.deletePrompt', 'Delete which template?'), liste[0]?.name ?? '');
                  const v = liste.find((x) => x.name === name);
                  if (v) vorlageLoeschen(localStorage, v.id);
                }}
                disabled={vorlagenLesen(localStorage).length === 0}
              >
                {t('header.scene.delete', 'Delete a template…')}
              </MenuItem>
              {vorlagenLesen(localStorage).map((v) => (
                <MenuItem
                  key={v.id}
                  icon={<FiUpload size={13} />}
                  onClick={() => {
                    close();
                    if (confirm(format(t('header.scene.apply', 'Replace the open plan with “{name}”?'), { name: v.name }))) useStore.getState().applyProjectFile(v.datei as never);
                  }}
                >
                  {v.name}
                </MenuItem>
              ))}

              <MenuSeparator />
              <MenuHeading>{t('header.exchange.avplanSection', 'Full project (.avplan)')}</MenuHeading>
              <MenuItem icon={<FiBox size={13} />} onClick={() => { close(); handleImportAvplan(); }}>
                {t('header.avplanImport', 'Import combined project…')}
              </MenuItem>
              <MenuItem icon={<FiBox size={13} />} onClick={() => { close(); handleExportAvplan(); }}>
                {t('header.avplanExport', 'Export full project')}
              </MenuItem>

              <MenuHeading>{t('header.exchange.venueSection', 'Venue (.venue.json)')}</MenuHeading>
              <MenuItem icon={<FiMapPin size={13} />} onClick={() => { close(); handleImportVenue(); }}>
                {t('header.venueImport', 'Import venue…')}
              </MenuItem>
              <MenuItem icon={<FiMapPin size={13} />} onClick={() => { close(); handleExportVenue(); }}>
                {t('header.venueExport', 'Export venue')}
              </MenuItem>

              <MenuHeading>{t('header.exchange.cableSection', 'Cable Planner')}</MenuHeading>
              <MenuItem icon={<FiCamera size={13} />} onClick={() => { close(); handleExportCameras(); }}>
                {t('header.camerasExport', 'Export cameras → Cable Planner')}
              </MenuItem>

              <MenuHeading>{t('header.exchange.regieSection', 'LZ Camera Bridge')}</MenuHeading>
              <MenuItem
                icon={<FiDownload size={13} />}
                onClick={() => { close(); handleExportRegie(); }}
                note={t('header.regieExport.note', 'Cameras, people, stages and zones as .regie.json')}
              >
                {t('header.regieExport', 'Auto director scene')}
              </MenuItem>
              {/* Bleibt offen: die zweite Zeile meldet, was die Bridge geantwortet hat. */}
              <MenuItem
                icon={<FiZap size={13} />}
                disabled={!bridgeVerbunden}
                onClick={() => void handleSendRegie()}
                noteError={bridgeVerbunden && regieStand !== null && regieStand !== 'waiting' && !regieStand.ok}
                note={bridgeVerbunden
                  ? regieSendNote(t, regieStand)
                  : t('header.regieSend.off', 'Connect first: Settings → Bridge & mixer')}
              >
                {t('header.regieSend', 'Send scene to the bridge')}
              </MenuItem>

              <MenuHeading>{t('header.exchange.lightSection', 'Light Planner')}</MenuHeading>
              <MenuItem
                icon={<FiSun size={13} />}
                onClick={() => { close(); lichtplanInputRef.current?.click(); }}
                note={t('header.lightPlanImport.note', '.lightplan.json or .avplan — beams in 3D, backlight warning')}
              >
                {t('header.lightPlanImport', 'Import light plan…')}
              </MenuItem>
              {hasForeignLighting && (
                <>
                  <MenuItem
                    icon={<FiSliders size={13} />}
                    checked={showForeign}
                    onClick={() => { close(); toggleShowForeign(); }}
                  >
                    {showForeign ? t('header.foreignLamps.hide', 'Hide foreign lamps') : t('header.foreignLamps.show', 'Show foreign lamps')}
                  </MenuItem>
                  <MenuItem icon={<FiTrash2 size={13} />} onClick={() => { close(); useStore.getState().setLichtplan(undefined); }}>
                    {t('header.lightPlanRemove', 'Remove light plan')}
                  </MenuItem>
                </>
              )}

              <MenuSeparator />
              <MenuHeading>{t('header.export', 'Export')}</MenuHeading>
              <MenuItem
                icon={<FiDownload size={13} />}
                onClick={() => { close(); handleExport('current'); }}
                note={t('header.export.current.desc', 'Selected camera at current focal length')}
              >
                {t('header.export.current', 'Current camera')}
              </MenuItem>
              <MenuItem
                icon={<FiDownload size={13} />}
                onClick={() => { close(); handleExport('all'); }}
                note={t('header.export.all.desc', 'One PNG per camera at its current focal length')}
              >
                {t('header.export.all', 'All cameras')}
              </MenuItem>
              <MenuItem
                icon={<FiDownload size={13} />}
                onClick={() => { close(); handleExport('widetele'); }}
                note={t('header.export.widetele.desc', 'Selected camera at lens min and max focal length')}
              >
                {t('header.export.widetele', 'Current — wide + tele')}
              </MenuItem>
              <MenuItem
                icon={<FiDownload size={13} />}
                onClick={() => { close(); handleExport('all-widetele'); }}
                note={t('header.export.allWidetele.desc', 'Two PNGs per camera (lens min and max)')}
              >
                {t('header.export.allWidetele', 'All — wide + tele')}
              </MenuItem>
              <MenuItem
                icon={<FiFileText size={13} />}
                onClick={() => { close(); window.dispatchEvent(new CustomEvent(KAMERA_PDF_EVENT)); }}
                note={t('header.export.pdf.desc', 'A4: overview plan, then one page per camera with wide and tele pictures')}
              >
                {t('header.export.pdf', 'PDF of all cameras (A4)')}
              </MenuItem>
              <MenuItem
                icon={<FiMap size={13} />}
                onClick={() => {
                  close();
                  const input = document.createElement('input');
                  input.type = 'file';
                  input.accept = 'image/*';
                  input.onchange = async () => {
                    const f = input.files?.[0];
                    if (!f) return;
                    const dataUrl = await new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsDataURL(f); });
                    const img = await new Promise<HTMLImageElement | null>((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = dataUrl; });
                    if (!img) { alert(t('header.map.failed', 'This image cannot be read.')); return; }
                    const m = Number(prompt(t('header.map.meters', 'A distance you know on the map, in metres (scale bar or a measured wall):')));
                    const px = Number(prompt(format(t('header.map.pixels', 'The same distance in image pixels (image is {w} × {h} px):'), { w: img.naturalWidth, h: img.naturalHeight })));
                    const k = kartenMassstab({ x: 0, y: 0 }, { x: px, y: 0 }, m, Number(prompt(t('header.map.north', 'Direction of north in the image, degrees clockwise from up (0 = up):'), '0')) || 0);
                    if (!k) { alert(t('header.map.invalid', 'Distance and pixels must be positive numbers.')); return; }
                    const s = useStore.getState();
                    const breite = img.naturalWidth * k.meterJePixel;
                    const tiefe = img.naturalHeight * k.meterJePixel;
                    const bekannt = Number(prompt(format(t('header.map.check', 'Image covers {w} × {d} m. Known length of a second feature in m (optional, for the check):'), { w: breite.toFixed(1), d: tiefe.toFixed(1) })) || '');
                    const pruef = referenzPruefung(bekannt, breite, null);
                    if (pruef && pruef.urteil !== 'ok' && !confirm(format(t('header.map.deviation', 'The width deviates {p} % from the known length. Use the image anyway?'), { p: (pruef.grundrissProzent ?? 0).toFixed(1) }))) return;
                    s.setBackgroundPlan({
                      dataUrl, scaleX: k.meterJePixel, scaleY: k.meterJePixel, offsetX: 0, offsetY: 0, opacity: 0.6,
                      widthPx: img.naturalWidth, heightPx: img.naturalHeight, rotationDeg: k.nordGrad ? (360 - k.nordGrad) % 360 : undefined,
                      sourceName: f.name, sourceKind: 'image',
                    });
                  };
                  input.click();
                }}
                note={t('header.map.desc', 'Satellite image or site map as background: set scale and north, check against a known length; cameras keep their positions')}
              >
                {t('header.map', 'Map image as background…')}
              </MenuItem>
              <MenuItem
                icon={<FiUpload size={13} />}
                onClick={() => {
                  close();
                  const input = document.createElement('input');
                  input.type = 'file';
                  input.accept = '.glb';
                  input.onchange = async () => {
                    const f = input.files?.[0];
                    if (!f) return;
                    const m = glbAbmessungen(await f.arrayBuffer());
                    if (!m) { alert(t('header.scan.failed', 'This GLB holds no readable room geometry.')); return; }
                    const s = useStore.getState();
                    const bekannt = Number(prompt(format(t('header.scan.reference', 'Scan size {w} × {d} m. Known length of the room (m, optional, for the check):'), { w: m.breiteM.toFixed(2), d: m.tiefeM.toFixed(2) })) || '');
                    const pruef = referenzPruefung(bekannt, s.venue.widthM, m.breiteM);
                    const meldung = [
                      m.transformiert ? t('header.scan.transformed', 'Note: the scan has transformed nodes; the size is that of the raw data.') : '',
                      pruef ? format(t('header.scan.check', 'Check against {k} m: plan {g} %, scan {s} %.'), { k: bekannt, g: (pruef.grundrissProzent ?? 0).toFixed(1), s: (pruef.dreiDProzent ?? 0).toFixed(1) }) : '',
                      format(t('header.scan.apply', 'Set the room to {w} × {d} m? Cameras keep their positions.'), { w: m.breiteM.toFixed(2), d: m.tiefeM.toFixed(2) }),
                    ].filter(Boolean).join('\n');
                    if (confirm(meldung)) s.setVenue({ ...s.venue, widthM: Math.round(m.breiteM * 100) / 100, heightM: Math.round(m.tiefeM * 100) / 100 });
                  };
                  input.click();
                }}
                note={t('header.scan.desc', 'Read the room size from a GLB scan (RoomPlan export) and check it against a known length')}
              >
                {t('header.scan', 'Room from GLB scan…')}
              </MenuItem>
              <MenuItem
                icon={<FiUpload size={13} />}
                onClick={() => {
                  close();
                  const input = document.createElement('input');
                  input.type = 'file';
                  input.accept = '.json,.mcplan,.avplan';
                  input.onchange = async () => {
                    const f = input.files?.[0];
                    if (!f) return;
                    const fremd = standAusDatei(await f.text());
                    if (!fremd) { alert(t('header.changes.failed', 'This file holds no camera list.')); return; }
                    const s = useStore.getState();
                    const z = planZusammenfuehren({ cameras: s.cameras, persons: s.persons }, fremd);
                    const meldung = format(t('header.merge.summary', '{n} new object(s) will be added. {k} object(s) differ and stay as they are here:'), { n: z.hinzugefuegt.length, k: z.konflikte.length })
                      + (z.konflikte.length ? '\n' + z.konflikte.map((k) => `• ${k.name}: ${k.felder.map((x) => `${x.feld} ${x.alt} / ${x.neu}`).join(', ')}`).join('\n') : '');
                    if (z.hinzugefuegt.length > 0 && confirm(meldung)) useStore.setState({ cameras: z.cameras, persons: z.persons, projectVersion: s.projectVersion + 1 });
                    else if (z.hinzugefuegt.length === 0) alert(meldung);
                  };
                  input.click();
                }}
                note={t('header.merge.desc', 'Add what another device created; differing objects stay as they are here and are listed')}
              >
                {t('header.merge', 'Merge another plan file…')}
              </MenuItem>
              <MenuItem
                icon={<FiFileText size={13} />}
                onClick={() => {
                  close();
                  const input = document.createElement('input');
                  input.type = 'file';
                  input.accept = '.json,.mcplan,.avplan';
                  input.onchange = async () => {
                    const f = input.files?.[0];
                    if (!f) return;
                    const alt = standAusDatei(await f.text());
                    if (!alt) { alert(t('header.changes.failed', 'This file holds no camera list.')); return; }
                    const s = useStore.getState();
                    const html = aenderungenHtml(planAenderungen(alt, { cameras: s.cameras, persons: s.persons }), { titel: s.venue.name || 'MultiCam', datum: new Date().toLocaleDateString() });
                    const a = document.createElement('a');
                    a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
                    a.download = 'plan-changes.html';
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                  };
                  input.click();
                }}
                note={t('header.changes.desc', 'Compare the open plan with an older file: what changed, and whom it concerns')}
              >
                {t('header.changes', 'Changes since a file (HTML)')}
              </MenuItem>
              <MenuItem
                icon={<FiDownload size={13} />}
                onClick={() => {
                  close();
                  const s = useStore.getState();
                  if (s.cameras.length === 0) return;
                  const titel = [s.venue.projectNumber?.trim(), s.venue.name || 'MultiCam'].filter(Boolean).join(' · ');
                  const karten = s.cameras.map((_, i) => crewKarte(s.cameras, i, titel, s)!);
                  const datei = (name: string, text: string, typ: string) => {
                    const a = document.createElement('a');
                    a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: typ }));
                    a.download = name;
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                  };
                  datei('kamerazuteilung.csv', zuteilungCsv(karten), 'text/csv');
                  datei('materialliste.csv', materialCsv(materialliste(s.cameras, s)), 'text/csv');
                  datei('crew-karten.json', JSON.stringify(karten, null, 2), 'application/json');
                  datei('kabelkennzeichnung.csv', kabelCsv(kabelEtiketten(s.cameras)), 'text/csv');
                  datei('mikrofone.csv', mikrofonCsv(s.persons), 'text/csv');
                  datei('licht.csv', lichtCsv(s.avForeign?.lighting), 'text/csv');
                  datei('inventar.csv', inventarCsv(materialliste(s.cameras, s), s.persons), 'text/csv');
                }}
                note={t('header.export.crew.desc', 'Assignment, material list, cable labels (both ends), microphones, lights, inventory and a read-only card per camera (CSV, JSON)')}
              >
                {t('header.export.crew', 'Crew sheets')}
              </MenuItem>
              <MenuItem
                icon={<FiUpload size={13} />}
                onClick={() => {
                  close();
                  const input = document.createElement('input');
                  input.type = 'file';
                  input.accept = '.json';
                  input.onchange = async () => {
                    const f = input.files?.[0];
                    if (!f) return;
                    const r = optikPaketLesen(await f.text());
                    if (!r.ok) { alert(r.fehler); return; }
                    const s = useStore.getState();
                    const neu = optikPaketNeu(r.paket, [...CAMERAS, ...s.customCameras], [...LENSES, ...s.customLenses]);
                    if (neu.cameras.length + neu.lenses.length === 0) { alert(t('header.optics.nothing', 'The package holds nothing new.')); return; }
                    if (confirm(format(t('header.optics.confirm', 'Add {c} camera(s) and {l} lens(es) from the package?'), { c: neu.cameras.length, l: neu.lenses.length }))) s.importOptikPaket(neu.cameras, neu.lenses);
                  };
                  input.click();
                }}
                note={t('header.optics.import.desc', 'Add camera bodies and lenses from a package; known ones stay as they are')}
              >
                {t('header.optics.import', 'Import optics package…')}
              </MenuItem>
              <MenuItem
                icon={<FiDownload size={13} />}
                onClick={() => {
                  close();
                  const s = useStore.getState();
                  const text = optikPaketText(optikPaketErstellen([...CAMERAS, ...s.customCameras], [...LENSES, ...s.customLenses]));
                  const a = document.createElement('a');
                  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
                  a.download = 'optik-paket.json';
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                }}
                note={t('header.export.optics.desc', 'Camera bodies and lenses as one versioned JSON package for the other planners')}
              >
                {t('header.export.optics', 'Optics package (JSON)')}
              </MenuItem>
              <MenuItem
                icon={<FiFileText size={13} />}
                onClick={() => {
                  close();
                  const s = useStore.getState();
                  if (s.cameras.length === 0) return;
                  const titel = [s.venue.projectNumber?.trim(), s.venue.name || 'MultiCam'].filter(Boolean).join(' · ');
                  const html = kameraBerichtHtml(s.cameras, s, { titel, datum: new Date().toLocaleDateString(), version: APP_VERSION });
                  const a = document.createElement('a');
                  a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
                  a.download = 'kamerabericht.html';
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                }}
                note={t('header.export.report.desc', 'Branded HTML sheet: body, format, lens, angle, rig and travel of every camera')}
              >
                {t('header.export.report', 'Camera report (HTML)')}
              </MenuItem>
              <MenuItem
                icon={<FiMap size={13} />}
                onClick={() => { close(); window.dispatchEvent(new CustomEvent(CAMERA_MAP_EVENT)); }}
                note={t('header.export.cameraMap.desc', 'Plan with every camera, lens, rig and path — SVG, PNG or PDF')}
              >
                {t('header.export.cameraMap', 'Camera map…')}
              </MenuItem>
              {/* Bedarf 50 — die Schicht-Uebergabe. Sie steht hier und nicht
                  bei den Kamerakarten, weil sie kein Bild ist: ein Blatt ueber
                  ALLE Positionen, das jemand ausdruckt und weiterreicht. */}
              <MenuItem
                icon={<FiDownload size={13} />}
                onClick={() => { close(); handlePrintShift(); }}
                note={t('header.export.shift.desc', 'Paint, panel, faults and findings per position')}
              >
                {t('header.export.shift', 'Print shift handover')}
              </MenuItem>
            </>
          )}
        </Menu>

        {/* ── Edit ── */}
        <Menu label={t('app.menu.edit', 'Edit')}>
          {(close) => (
            <>
              <MenuItem icon={<FiRotateCcw size={13} />} disabled={!canUndo} onClick={() => { close(); history.undo(); }} note={`${modKey}+Z`}>
                {t('app.menu.undo', 'Undo')}
              </MenuItem>
              <MenuItem icon={<FiRotateCw size={13} />} disabled={!canRedo} onClick={() => { close(); history.redo(); }} note={`${modKey}+Shift+Z`}>
                {t('app.menu.redo', 'Redo')}
              </MenuItem>
              <MenuSeparator />
              <MenuItem icon={<FiCopy size={13} />} disabled={ausgewaehlt === 0} onClick={() => { close(); useStore.getState().auswahlKopieren(); }} note={`${modKey}+C`}>
                {t('app.menu.copy', 'Copy')}
              </MenuItem>
              <MenuItem icon={<FiClipboard size={13} />} disabled={!hatZwischenablage()} onClick={() => { close(); useStore.getState().einfuegen(); }} note={`${modKey}+V`}>
                {t('app.menu.paste', 'Paste')}
              </MenuItem>
              <MenuItem icon={<FiTrash2 size={13} />} disabled={ausgewaehlt === 0} onClick={() => { close(); useStore.getState().auswahlLoeschen(); }} note={t('app.menu.deleteKey', 'Del')}>
                {ausgewaehlt > 1 ? format(t('app.menu.deleteSelectionN', 'Delete {n} selected'), { n: ausgewaehlt }) : t('app.menu.deleteSelection', 'Delete selected')}
              </MenuItem>
              <MenuItem icon={<FiLink size={13} />} disabled={!kannGruppieren} onClick={() => { close(); useStore.getState().auswahlGruppieren(); }} note={`${modKey}+G`}>
                {t('app.menu.group', 'Group')}
              </MenuItem>
              <MenuItem icon={<FiLink2 size={13} />} disabled={!kannAufloesen} onClick={() => { close(); useStore.getState().gruppeAufheben(); }} note={`${modKey}+Shift+G`}>
                {t('app.menu.ungroup', 'Ungroup')}
              </MenuItem>
              <MenuSeparator />
              <MenuHeading>{t('header.editMode', 'Edit mode')}</MenuHeading>
              {editModes.map((m) => (
                <MenuItem
                  key={m.id}
                  checked={editModeOf(editGroups) === m.id}
                  onClick={() => { close(); setEditMode(m.id); }}
                  note={m.title}
                >
                  {m.label}
                </MenuItem>
              ))}
            </>
          )}
        </Menu>

        {/* ── Tools ── */}
        <Menu label={t('app.menu.tools', 'Tools')}>
          {(close) => (
            <>
              <MenuItem
                icon={<FiBox size={13} />}
                onClick={() => { close(); onOpenInventory(); }}
                note={t('header.inventory.note', 'Cross-project stock: QR/barcode, cases, shared across apps')}
              >
                {t('header.inventory', 'Inventory / stock…')}
              </MenuItem>
              <MenuItem
                icon={<FiZap size={13} />}
                onClick={() => { close(); setKiPlanOpen(true); }}
                note={t('ki.plan.note', 'Describe a change; you see it before it is applied')}
              >
                {t('ki.plan.open', 'Edit plan with AI…')}
              </MenuItem>
            </>
          )}
        </Menu>
        {kiPlanOpen && <Suspense fallback={null}><KiPlanDialog onClose={() => setKiPlanOpen(false)} /></Suspense>}

        {/* ── View ── */}
        <Menu label={t('app.menu.view', 'View')}>
          {(close) => (
            <>
              <MenuHeading>{t('header.layout', 'Layout')}</MenuHeading>
              <MenuItem
                checked={layoutMode === 'focus'}
                onClick={() => { close(); onSetLayoutMode('focus'); }}
                note={t('header.layout.focus.title', 'Show a single focused panel')}
              >
                {t('header.layout.focus', 'Focus')}
              </MenuItem>
              <MenuItem
                checked={layoutMode === 'grid'}
                onClick={() => { close(); onSetLayoutMode('grid'); }}
                note={t('header.layout.grid.title', 'Show the grid workspace')}
              >
                {t('header.layout.grid', 'Grid')}
              </MenuItem>

              <MenuSeparator />
              <MenuHeading>{t('header.presets.builtIn', 'Built-in')}</MenuHeading>
              <MenuItem onClick={() => { close(); onApplyPreset('focus'); }}>
                {t('header.presets.focus', 'Focus')}
              </MenuItem>
              <MenuItem onClick={() => { close(); onApplyPreset('grid'); }}>
                {t('header.presets.defaultGrid', 'Default grid')}
              </MenuItem>

              {layoutPresetOptions.length > 0 && (
                <>
                  <MenuHeading>{t('header.presets.saved', 'Saved')}</MenuHeading>
                  {layoutPresetOptions.map((preset) => (
                    <div key={preset.id} className="group flex items-center">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => { close(); onApplyPreset(preset.id); }}
                        style={{ padding: '6px 12px' }}
                        className="min-w-0 flex-1 truncate text-left text-xs text-bc-text transition-colors hover:bg-bc-panel-raised hover:text-bc-text-bright"
                      >
                        {preset.label}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); onDeleteLayoutPreset(preset.id); }}
                        style={{ padding: '6px 10px' }}
                        className="text-xs text-bc-muted opacity-0 transition-opacity hover:text-bc-red-text group-hover:opacity-100"
                        title={format(t('header.presets.deleteTitle', 'Delete preset "{label}"'), { label: preset.label })}
                      >
                        <FiX size={12} />
                      </button>
                    </div>
                  ))}
                </>
              )}

              {layoutMode === 'grid' && (
                <>
                  <MenuSeparator />
                  {!showSaveInput ? (
                    <MenuItem icon={<FiSave size={13} />} onClick={() => setShowSaveInput(true)}>
                      {t('header.presets.saveCurrent', 'Save current grid as preset…')}
                    </MenuItem>
                  ) : (
                    <form
                      className="flex items-center gap-1"
                      style={{ padding: '6px 12px' }}
                      onSubmit={(e) => { e.preventDefault(); handleSavePresetSubmit(); close(); }}
                    >
                      <input
                        ref={saveInputRef}
                        type="text"
                        value={savePresetName}
                        onChange={(e) => setSavePresetName(e.target.value)}
                        placeholder={t('header.presets.namePlaceholder', 'Preset name…')}
                        style={{ padding: '4px 8px' }}
                        className="min-w-0 flex-1 border border-bc-border bg-bc-sunken text-xs text-bc-text outline-none placeholder:text-bc-muted focus:border-bc-accent"
                      />
                      <button
                        type="submit"
                        disabled={!savePresetName.trim()}
                        className="text-bc-muted transition-colors hover:text-bc-accent disabled:cursor-not-allowed disabled:opacity-30"
                        title={t('header.presets.save', 'Save preset')}
                      >
                        <FiCheck size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => { setShowSaveInput(false); setSavePresetName(''); }}
                        className="text-bc-muted transition-colors hover:text-bc-red-text"
                        title={t('header.presets.cancel', 'Cancel')}
                      >
                        <FiX size={14} />
                      </button>
                    </form>
                  )}
                </>
              )}
            </>
          )}
        </Menu>

        {/* ── Help ── */}
        <Menu label={t('app.menu.help', 'Help')}>
          {(close) => (
            <>
              <MenuItem onClick={() => { close(); openFirstSteps(); }}>
                {t('firstSteps.title', 'First steps')}
              </MenuItem>
              <MenuItem onClick={() => { close(); setSettingsOpen('general'); }}>
                {t('header.about', 'About LZ Multicam Planner…')}
              </MenuItem>
            </>
          )}
        </Menu>
        </div>

        {/* Rechts aussen, als LETZTER Bedienpunkt der Zeile — dieselbe Stelle
            wie im Cable Planner. Das Wort erst ab breiten Fenstern, darunter
            nur das Zeichen, damit die Zeile auf schmalen nicht bricht. */}
        <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
          <ZoomControl />
          <ThemaUmschalter />
          <button
            type="button"
            onClick={() => setSettingsOpen('general')}
            style={{ padding: '4px 10px' }}
            className="flex items-center gap-1.5 rounded-bc-full text-xs font-medium text-bc-text transition-colors hover:bg-bc-hover hover:text-bc-text-bright"
            title={t('settings.title', 'Settings')}
          >
            <FiSettings size={14} />
            <span className="hidden lg:inline">{t('settings.title', 'Settings')}</span>
          </button>
        </div>

        <input ref={fileInputRef} type="file" accept=".mcplan,.json" className="hidden" onChange={handleFileChange} />
        <input ref={venueInputRef} type="file" accept=".venue.json,.json" className="hidden" onChange={handleVenueFileChange} />
        <input ref={avplanInputRef} type="file" accept=".avplan,.json" className="hidden" onChange={handleAvplanFileChange} />
        <input ref={lichtplanInputRef} type="file" accept=".lightplan.json,.avplan,.json" className="hidden" aria-label={t('header.lightPlanImport', 'Import light plan…')} onChange={handleLichtplanFileChange} />
      </header>

      {/* Die Modul-Reiter — eine EIGENE Zeile, nicht die Menueleiste. Sie
          bleiben ziehbar: im Grid-Modus zieht man einen Reiter in die
          Flaeche und bekommt dort ein Panel. */}
      <nav className="bc-tabbar">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => onSelectTab(tab.id)}
            aria-current={tab.id === activeTabId ? 'page' : undefined}
            draggable={layoutMode === 'grid'}
            onDragStart={(e) => {
              onDragNewPanel(tab.id, e.nativeEvent);
            }}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-bc-full px-3 py-1 text-xs font-medium transition-colors sm:px-3.5 ${
              tab.id === activeTabId
                ? 'bg-bc-accent-soft font-semibold text-bc-text-bright'
                : 'text-bc-muted hover:bg-bc-hover hover:text-bc-text-bright'
            } ${
              layoutMode === 'grid' ? 'cursor-grab active:cursor-grabbing' : ''
            }`}
            title={layoutMode === 'grid' ? format(t('header.tab.dragTitle', 'Drag {label} into the grid'), { label: beschriftung(tab) }) : format(t('header.tab.focusTitle', '{label} in focus view'), { label: beschriftung(tab) })}
          >
            <tab.Icon size={16} />
            <span>{beschriftung(tab)}</span>
          </button>
        ))}
        <span className="ml-auto shrink-0 text-xs text-bc-muted">v{APP_VERSION}</span>
      </nav>

      {settingsOpen && <SettingsDialog initialSection={settingsOpen} onClose={() => setSettingsOpen(null)} />}
    </>
  );
}

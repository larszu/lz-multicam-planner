import { create, type StateCreator } from 'zustand';
import type { VenueCamera, Venue, ViewTab, EditMode, EditGroup, ReferencePerson, BackgroundPlan, Stage, ProjectFile, VenueTemplate, StageObjectType, Lens, Wall, Camera, Shot, Shotlist, RigTake, PtzPreset, DirectorZone, DirectorZoneKind } from '../types';
import { EDIT_GROUPS } from '../types';
import { presetFromCamera, nextPresetNumber } from '../utils/ptzPresets';
import { CAMERAS, CAMERA_COLORS } from '../data/cameras';
import { LENSES, pickInitialMountAndLens } from '../data/lenses';
import { TEMPLATES } from '../data/templates';
import { loadJSON, saveJSON, saveJSONSafe } from '../utils/storage';
import { dedupeIds, maxIdSuffix } from '../utils/idRepair';
import { normaliseCardExtras } from '../utils/cameraCardExtras';
import { normaliseCoverage } from '../utils/lensReach';
import { normalisePaint } from '../utils/paintState';
import { normaliseControlPath } from '../utils/shadingCapability';
import { normaliseControlRoute } from '../utils/steuerweg';
import { normaliseFrameMask } from '../utils/rahmenmaske';
import { normaliseCameraRegie, normaliseRole, zoneFromFrame } from '../utils/regieDaten';
import { getLensAdapter } from '../data/lensAdapters';
import { normaliseMatchGroup } from '../utils/paintRegistry';
import {
  fromVenueExchange,
  mergeOwnVenueDims,
  type VenueExchange,
  type ForeignStageFields,
  type ForeignFloorPlanFields,
  type ForeignWallFields,
  type ForeignPersonFields,
  mergeOwnWallFields,
  mergeOwnPersonFields,
} from '../utils/venueExchange';
import { pickUnknownDomains, type AvPlan } from '../utils/avplan';
import type { AvPlanCamerasSlot } from './avplanExport';
import { newProjectId, isProjectId, legacyProjectId } from '../utils/projectId';
import { pickProjectLibrary, mergeProjectLibrary, readCarriedLibrary } from '../utils/projectLibrary';
import { libraryCameras, libraryLenses, setProjectLibraryEntries } from '../library/registry';
import { translate } from '../i18n';
import type { VenueSeatingBlock } from '../avplan/floorplan';
import { ledWandAendern, type LedVideoWall } from '../utils/ledWand';
import { defaultWallHeight, migrateWallHeights } from '../utils/wallHeight';
import { adoptLegacyShotlists, normaliseShotlists } from './legacyShotlists';
import type { PlanVorschau } from '../lib/planVorschau';
import type { Teilplan } from '../utils/teilplan';
import type { CoverageMode } from '../utils/coverage';
import { neueSitzflaeche, neueVideowand, sitzflaecheAusRahmen, platzFuerPerson, venueAusDatei } from '../utils/raum';
import { zielFolgen } from '../utils/kameraZiel';
import { mitFixierung, type Ansicht3D, type Ansicht3DModus } from '../utils/ansicht3d';
import type { PositionUebernahme } from '../utils/kameraPositionen';
import { rigLimits } from '../utils/rigLimits';
import { ablegen, aufstehen, bereinigt, drehen, einfuegen as kopieEinfuegen, freierStuhl, hinsetzen, istAusgewaehlt, kopiere, leereAuswahl, naechsterKameraName, naechsterName, ohneIdentitaet, sitzendeFolgen, umschalten, type Auswahl, type AuswahlArt, type Zwischenablage } from '../utils/auswahl';
import { ausrichten, gruppeAufloesen, gruppenBereinigen, gruppeVon, gruppieren, mitGruppen, mitSitzenden, verteilen, type Achse, type Ausrichtung, type Positionen, type Punkt } from '../utils/anordnen';

// Injected by Vite from package.json. In a release build that came through
// the GitHub Actions workflow this matches the git release tag exactly,
// because the workflow runs `npm version <tag>` before invoking the build.
export const APP_VERSION = __APP_VERSION__;

/**
 * ADR-005 — Die Nutzlast des nativen Speicherns, als pure Funktion.
 *
 * Herausgezogen, weil genau sie den Verlust verursacht hat und vorher nicht
 * pruefbar war: der bestehende Format-Test baut den Re-Export von Hand aus
 * `loaded.domains` und konnte deshalb nie bemerken, dass die App die
 * Fremd-Domaenen zwischen Speichern und Laden verliert. Was zugesichert wird,
 * muss aufrufbar sein, ohne einen Download auszuloesen.
 */
/** Der Vorgabename einer Projektdatei - einmal formuliert, damit Speichern
 *  und der Vorschlag in Speichern-unter nicht auseinanderlaufen. */
export function defaultProjectFileName(project: { venue: { name: string } }): string {
  return `${project.venue.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.mcplan`;
}

/** Der Weit/Tele-Export stellt eine Kamera kurz um, weil er die Ansichten abbildet. */
let geliehen: { epoche: number; id: string; focalLength: number; leihe: number } | null = null;

export function leiheBrennweite(id: string, focalLength: number): void {
  const s = useStore.getState();
  const cam = s.cameras.find((c) => c.id === id);
  if (!cam) return;
  geliehen = { epoche: s.projectEpoch, id, focalLength: cam.focalLength, leihe: focalLength };
  s.updateCamera(id, { focalLength });
}

/** Steht die geliehene Brennweite noch an der Kamera? Eine Vorlage bringt eine andere mit derselben Id. */
const istGeliehen = (c: VenueCamera, g: typeof geliehen): boolean =>
  !!g && g.epoche === useStore.getState().projectEpoch && c.id === g.id && c.focalLength === g.leihe;

export function gibBrennweiteZurueck(): void {
  const g = geliehen;
  geliehen = null;
  const s = useStore.getState();
  if (s.cameras.some((c) => istGeliehen(c, g))) s.updateCamera(g!.id, { focalLength: g!.focalLength });
}

/** Die Kameras, wie sie eingestellt sind. Wer mitten im Export sichert, legte sonst die geliehene Brennweite ab. */
function ohneLeihe(cameras: VenueCamera[]): VenueCamera[] {
  const g = geliehen;
  if (!cameras.some((c) => istGeliehen(c, g))) return cameras;
  return cameras.map((c) => (istGeliehen(c, g) ? { ...c, focalLength: g!.focalLength } : c));
}

export function buildProjectFile(s: {
  projectVersion: number;
  savedRevision?: number;
  projectId?: string;
  venue: Venue;
  cameras: VenueCamera[];
  persons: ReferencePerson[];
  walls: Wall[];
  backgroundPlan: BackgroundPlan | null;
  avForeign: { lighting?: unknown; cabling?: unknown; unknownDomains?: Record<string, unknown> };
  stageForeign: Record<string, ForeignStageFields>;
  floorPlanForeign: ForeignFloorPlanFields;
  wallForeign: Record<string, ForeignWallFields>;
  personForeign: Record<string, ForeignPersonFields>;
  customCameras?: Camera[];
  customLenses?: Lens[];
  shotlists?: Shotlist[];
}): ProjectFile {
  return {
    formatVersion: 1,
    appVersion: APP_VERSION,
    projectVersion: s.projectVersion,
    revision: s.savedRevision ?? 0,
    ...(s.projectId ? { projectId: s.projectId } : {}),
    savedAt: new Date().toISOString(),
    venue: s.venue,
    cameras: ohneLeihe(s.cameras),
    persons: s.persons,
    walls: s.walls ?? [],
    backgroundPlan: s.backgroundPlan,
    // #200 — immer geschrieben, auch leer: eine Datei MIT dem Feld ist nach
    // #200 gespeichert und bekommt keine alten localStorage-Listen mehr.
    shotlists: s.shotlists ?? [],
    // ADR-005 — Fremd-Domaenen gehoeren in die Datei. Nur schreiben, wenn
    // welche da sind: ein leeres Feld in jeder Datei waere Ballast.
    ...(s.avForeign.lighting !== undefined || s.avForeign.cabling !== undefined
      ? { avForeign: s.avForeign }
      : {}),
    // ADR-005 — dito fuer die Buehnen-Felder, die MultiCam nicht modelliert.
    ...(Object.keys(s.stageForeign ?? {}).length > 0
      ? { stageForeign: s.stageForeign }
      : {}),
    // ADR-005 — dito fuer die Gebaeudeplan-Felder.
    ...(Object.keys(s.floorPlanForeign ?? {}).length > 0
      ? { floorPlanForeign: s.floorPlanForeign }
      : {}),
    ...(Object.keys(s.wallForeign ?? {}).length > 0
      ? { wallForeign: s.wallForeign }
      : {}),
    ...(Object.keys(s.personForeign ?? {}).length > 0
      ? { personForeign: s.personForeign }
      : {}),
    // cable-planner#917 — die benutzten eigenen Kameras/Optiken reisen mit.
    ...pickProjectLibrary(s.cameras, s.customCameras ?? [], s.customLenses ?? [], {
      cameras: libraryCameras(),
      lenses: libraryLenses(),
    }),
  };
}

/** Suite-weite Sprache. Englisch ist bei MultiCam die Quell-Sprache. */
export type Language = 'de' | 'en';

const LANG_KEY = 'multicam-lang';
const OBJECT_LABELS_KEY = 'multicam-2d-object-labels';

/** Neue Gruppenkennung; nur eindeutig muss sie sein. */
let gruppeZaehler = 0;
const gruppeUid = () => `group-${Date.now().toString(36)}-${(gruppeZaehler++).toString(36)}`;
function loadLanguage(): Language {
  try {
    return localStorage.getItem(LANG_KEY) === 'de' ? 'de' : 'en';
  } catch {
    return 'en';
  }
}

export interface AppState {
  // Venue
  venue: Venue;
  setVenue: (v: Venue) => void;

  // Stages
  addStage: (stage?: Partial<Stage>) => void;
  removeStage: (id: string) => void;
  updateStage: (id: string, updates: Partial<Stage>) => void;
  /** Mit Rahmen: die Flaeche fuellt das aufgezogene Rechteck (#248). */
  addSeatingBlock: (standing?: boolean, rahmen?: { minX: number; minY: number; maxX: number; maxY: number }) => void;
  /** Publikumsflaeche im 2D-Plan aufziehen. */
  /** Zone fuer die Auto-Regie, die gerade im 2D-Plan aufgezogen wird. */
  zoneZeichnen: DirectorZoneKind | null;
  setZoneZeichnen: (v: DirectorZoneKind | null) => void;
  addDirectorZone: (kind: DirectorZoneKind, rahmen: { minX: number; minY: number; maxX: number; maxY: number }) => void;
  updateDirectorZone: (id: string, updates: Partial<DirectorZone>) => void;
  removeDirectorZone: (id: string) => void;
  publikumZeichnen: 'seated' | 'standing' | null;
  setPublikumZeichnen: (v: 'seated' | 'standing' | null) => void;
  /** Ausschnitt fuer einen Teilplan im 2D-Plan aufziehen (#248). */
  teilplanZeichnen: boolean;
  setTeilplanZeichnen: (v: boolean) => void;
  /** Teilplan als neues, ungespeichertes Projekt oeffnen. */
  teilplanOeffnen: (t: Teilplan) => void;
  updateSeatingBlock: (id: string, updates: Partial<VenueSeatingBlock>) => void;
  removeSeatingBlock: (id: string) => void;
  addVideoWall: () => void;
  updateVideoWall: (id: string, updates: Partial<LedVideoWall>) => void;
  removeVideoWall: (id: string) => void;

  // Background plan
  backgroundPlan: BackgroundPlan | null;
  setBackgroundPlan: (plan: BackgroundPlan | null) => void;

  // Reference persons / stage objects
  persons: ReferencePerson[];
  addPerson: (x?: number, y?: number) => void;
  addStageObject: (objectType: StageObjectType, x?: number, y?: number) => void;
  removePerson: (id: string) => void;
  duplicatePerson: (id: string) => void;
  updatePerson: (id: string, updates: Partial<ReferencePerson>) => void;
  /** Person an (x, y) ablegen: nahe einem freien Stuhl setzt sie sich darauf (#250). */
  dropPerson: (id: string, x: number, y: number) => void;
  /** Person auf einen Stuhl setzen; `null` laesst sie aufstehen. */
  seatPerson: (id: string, chairId: string | null) => void;

  // Mehrfachauswahl und Zwischenablage (#250) — nicht Teil der Historie.
  auswahl: Auswahl;
  setAuswahl: (a: Auswahl) => void;
  auswahlUmschalten: (art: AuswahlArt, id: string) => void;
  /** Loescht alles Ausgewaehlte, das nicht gesperrt ist — ein Schritt. */
  auswahlLoeschen: () => void;
  /** Setzt Positionen mehrerer Objekte in einem Schritt (Mehrfach-Ziehen). */
  positionenSetzen: (cams: Record<string, { x: number; y: number }>, persons: Record<string, { x: number; y: number }>) => void;
  auswahlKopieren: () => number;
  einfuegen: () => number;
  /** Richtet die Auswahl aus; Gesperrte bleiben stehen und geben die Linie vor (#269). */
  auswahlAusrichten: (wie: Ausrichtung) => void;
  /** Verteilt die Auswahl mit gleichen Abstaenden (ab drei Objekten). */
  auswahlVerteilen: (achse: Achse) => void;
  /** Dreht die ausgewaehlten Personen und Objekte um `deltaDeg`; liefert, wie viele. */
  auswahlDrehen: (deltaDeg: number) => number;
  /** Fasst die ausgewaehlten Personen und Objekte zu einer Gruppe zusammen. */
  auswahlGruppieren: () => void;
  /** Loest die Gruppen der angegebenen (sonst der ausgewaehlten) Personen auf. */
  gruppeAufheben: (personIds?: string[]) => void;

  // Custom lenses
  customLenses: Lens[];
  addCustomLens: (lens: Omit<Lens, 'id' | 'isCustom'>) => string;
  /** Uebernimmt Kameras und Objektive aus einem Optik-Paket (#289) unter ihren eigenen ids; Bekanntes bleibt. */
  importOptikPaket: (cameras: Camera[], lenses: Lens[]) => void;
  removeCustomLens: (id: string) => void;
  updateCustomLens: (id: string, updates: Partial<Omit<Lens, 'id' | 'isCustom'>>) => void;

  // Custom cameras
  customCameras: Camera[];
  addCustomCamera: (camera: Omit<Camera, 'id'>) => string;
  updateCustomCamera: (id: string, updates: Partial<Omit<Camera, 'id'>>) => void;
  removeCustomCamera: (id: string) => void;

  // Cameras placed in venue
  cameras: VenueCamera[];
  favoriteCameraIds: string[];
  favoriteLensIds: string[];
  selectedCameraId: string | null;
  selectCamera: (id: string | null) => void;
  // Program-Bus des Multiview. Preview-Bus ist `selectedCameraId`: was der
  // Mischer vorhaelt, ist dieselbe Kamera, die 2D/3D/Preview gerade zeigen.
  // Nicht im Projekt gespeichert — Schnittzustand, keine Planung.
  programCameraId: string | null;
  setProgramCamera: (id: string | null) => void;
  selectNextCamera: () => void;
  selectPrevCamera: () => void;
  toggleFavoriteCameraId: (id: string) => void;
  toggleFavoriteLensId: (id: string) => void;
  addCamera: (cameraId?: string, lensId?: string) => void;
  removeCamera: (id: string) => void;
  updateCamera: (id: string, updates: Partial<VenueCamera>) => void;
  /**
   * BEDARF 130 — die Quellenliste, wie sie im Empfaenger steht, eingelesen.
   *
   * Sie liegt im Store und NICHT im Projekt: sie ist die Wirklichkeit von
   * heute Nachmittag und keine Planung. Wer sie mit abspeicherte, haette beim
   * naechsten Aufbau einen Abgleich gegen den Zustand von vor drei Wochen —
   * und der saehe gruen aus.
   */
  sourceListText: string;
  setSourceListText: (t: string) => void;
  /**
   * Bedarf 14 — ein Preset aus der AKTUELLEN Stellung der Kamera speichern.
   *
   * Der Zustand wird kopiert und nicht verlinkt: nur so laesst sich spaeter
   * sagen, dass die Kamera seither versetzt wurde. Ein Preset, das auf die
   * aktuellen Werte zeigt, waere per Konstruktion immer aktuell — und als
   * Dokument damit wertlos.
   */
  savePresetFromCamera: (id: string, name: string, segment?: string) => void;
  /** Felder eines Presets aendern (Name, Segment, Nummer). */
  updatePreset: (id: string, number: number, patch: Partial<Pick<PtzPreset, 'name' | 'segment' | 'number'>>) => void;
  /** Ein Preset entfernen. */
  removePreset: (id: string, number: number) => void;
  moveCamera: (id: string, x: number, y: number) => void;
  /** Optik, Hoehe und Ausrichtung zurueck auf die Werte einer neuen Kamera (#232). */
  resetCamera: (id: string) => void;
  /** Positionen aus der Zwischenablage: gleicher Name = verschieben, neuer Name = neue Kamera (#232). */
  positionenUebernehmen: (zeilen: PositionUebernahme[]) => { updated: number; added: number };
  duplicateCamera: (id: string) => void;

  // Walls
  walls: Wall[];
  addWall: (wall?: Partial<Wall>) => void;
  removeWall: (id: string) => void;
  updateWall: (id: string, updates: Partial<Wall>) => void;
  /** When true, wall endpoints magnet to nearby endpoints while drawing/dragging (issue #40). */
  wallSnap: boolean;
  setWallSnap: (v: boolean) => void;

  // Plan-Erkennung: Vorschau (nur im Speicher) und Uebernahme als ein Schritt.
  planVorschau: PlanVorschau | null;
  setPlanVorschau: (v: PlanVorschau | null) => void;
  /** Ausschnitt auf dem 2D-Plan aufziehen. */
  planBereichModus: boolean;
  setPlanBereichModus: (v: boolean) => void;
  /** Planbild im 2D-Plan per Ziehen verschieben (#247); sonst liegt es fest. */
  planAusrichten: boolean;
  setPlanAusrichten: (v: boolean) => void;
  planUebernehmen: (u: {
    waende: Omit<Wall, 'id'>[];
    buehnen: Omit<Stage, 'id'>[];
    backgroundPlan?: BackgroundPlan;
    venueGroesse?: { widthM: number; heightM: number };
  }) => void;

  // View
  activeTab: ViewTab;
  setActiveTab: (tab: ViewTab) => void;
  showAllFov: boolean;
  toggleShowAllFov: () => void;
  /**
   * Das Schaerfeband im Grundriss (#141).
   *
   * Aus, solange niemand es einschaltet: der Sichtkegel beantwortet die
   * haeufigere Frage (was ist im Bild), das Schaerfeband die seltenere (was
   * davon ist scharf). Beides gleichzeitig standardmaessig uebereinander zu
   * legen macht aus zwei Aussagen einen Farbbrei.
   */
  showDof: boolean;
  toggleShowDof: () => void;
  /** Waermekarte der Publikumsabdeckung im 2D-Plan (#221); Vorgabe aus. */
  coverageMode: CoverageMode;
  setCoverageMode: (m: CoverageMode) => void;
  /** Read-only Anzeige der fremden .avplan-Lampen im 2D-Venue. */
  showForeign: boolean;
  toggleShowForeign: () => void;
  /** Namen der Personen und Objekte im 2D-Plan (#269); gilt fuer alle Projekte. */
  showObjectLabels: boolean;
  toggleShowObjectLabels: () => void;

  // Was bearbeitbar ist (#169). Ein Modus (#43) setzt die Gruppen in einem Zug.
  editGroups: EditGroup[];
  toggleEditGroup: (group: EditGroup) => void;
  setEditMode: (mode: EditMode) => void;

  // Layout UI
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (v: boolean) => void;

  // Sprache (suite-weit von der Shell gebrückt, sonst lokal persistiert).
  language: Language;
  setLanguage: (lang: Language) => void;

  // Scale & grid
  pixelsPerMeter: number;
  setPixelsPerMeter: (ppm: number) => void;

  // Templates
  customTemplates: VenueTemplate[];
  hiddenTemplateIds: string[];
  loadTemplate: (templateId: string) => void;
  saveAsTemplate: (name: string, category: VenueTemplate['category']) => void;
  updateTemplate: (id: string, updates: Partial<Pick<VenueTemplate, 'name' | 'category'>>) => void;
  overwriteTemplate: (id: string) => void;
  deleteTemplate: (id: string) => void;
  restoreBuiltInTemplates: () => void;
  clearAll: () => void;

  // ── Shotlist / Storyboard (#62 Punkt 5) ──
  shotlists: Shotlist[];
  activeShotlistId: string | null;
  /** Zuletzt angefahrener Shot — treibt die Markierung im Panel. */
  currentShotId: string | null;
  /**
   * Der letzte Schreibvorgang der HANDGEPFLEGTEN Bibliothek ist an der Quota
   * gescheitert: eigene Kameras, eigene Optiken, eigene Vorlagen.
   *
   * BEFUND (Defektformen-Sweep, Form `zustand-nach-fehler`, Nachlese
   * 2026-09-08). Fuer Shotlisten und fuer das Lager gab es diese Meldung
   * schon; die Bibliothek lief weiter ueber `saveJSON`, dessen `catch` leer
   * ist. Wer eine eigene Kamera anlegt — Sensormasse von Hand aus dem
   * Datenblatt abgetippt —, sah sie in der Liste stehen und beim naechsten
   * Start nicht mehr. Ein Undo dafuer gibt es nicht, und es sind genau die
   * Daten, die niemand ein zweites Mal eintippen will.
   */
  libraryStorageFull: boolean;
  addShotlist: (name?: string) => string;
  removeShotlist: (id: string) => void;
  renameShotlist: (id: string, name: string) => void;
  setActiveShotlist: (id: string | null) => void;
  /** Haengt einen Shot ans Ende der Liste und liefert dessen id. */
  addShot: (shotlistId: string, shot: Omit<Shot, 'id'>) => string;
  updateShot: (shotlistId: string, shotId: string, updates: Partial<Omit<Shot, 'id'>>) => void;
  removeShot: (shotlistId: string, shotId: string) => void;
  /** Verschiebt einen Shot per Index (Drag-Reihenfolge im Panel). */
  moveShot: (shotlistId: string, from: number, to: number) => void;
  setCurrentShotId: (id: string | null) => void;

  // ── Aufgezeichnete Rig-Fahrten (Takes) ──
  rigTakes: RigTake[];
  /** true, wenn der letzte Take nicht in den localStorage gepasst hat. */
  takeStorageFull: boolean;
  addRigTake: (take: Omit<RigTake, 'id'>) => string;
  removeRigTake: (id: string) => void;
  renameRigTake: (id: string, name: string) => void;

  // Project versioning
  /** Stabile Id des Projekts (cable-planner#908) — siehe `utils/projectId.ts`. */
  projectId: string;
  /** Interner Aenderungszaehler fuer „ungespeichert" — keine Anzeige. */
  projectVersion: number;
  lastSavedVersion: number;
  /** Wie oft das Projekt gespeichert wurde (0 = noch nie), siehe utils/projectStand.ts. */
  savedRevision: number;
  /** Zeitpunkt des letzten Speicherns (ISO), `null` wenn unbekannt. */
  savedAt: string | null;
  /**
   * Die letzte automatische Sicherung (`store/autosave.ts`) ist an der
   * localStorage-Quota gescheitert. Nicht fatal — das Projekt steht weiter im
   * Speicher und laesst sich als Datei sichern —, aber gesagt: wer sich auf
   * die Sicherung verlaesst, verliert sonst beim Schliessen still den Stand.
   */
  autosaveStorageFull: boolean;
  hasUnsavedChanges: () => boolean;
  bumpVersion: () => void;
  /** Ohne Namen: der Vorgabename aus Venue und Projektstand. Mit Namen:
   *  Speichern unter. */
  loadProject: (file: File) => Promise<void>;
  /** Wendet ein bereits geparstes ProjectFile auf den Store an (Kern von loadProject). */
  applyProjectFile: (project: ProjectFile) => void;
  /** Zaehlt jedes Oeffnen/Neu. Die Historie (#175) beginnt dann von vorn:
   *  ein Strg+Z soll nicht in das vorher offene Projekt zurueckspringen. */
  projectEpoch: number;
  /** Leeres Projekt — „Datei > Neues Projekt". Setzt GENAU das zurueck, was
   *  auch das Oeffnen einer Datei ersetzt, weil es denselben Weg geht. */
  newProject: () => void;
  /** Importiert ein neutrales Venue-Austauschdokument (ersetzt den geteilten
   *  Venue-Teil: Masse/Waende/Stage/Personen/Floor-Plan). Kameras bleiben. */
  importVenueExchange: (ex: VenueExchange) => void;
  /** Fremde .avplan-Domaenen (lighting/cabling), die MultiCam nicht bearbeitet,
   *  aber beim Export 1:1 wieder mitgibt — damit nichts verloren geht. */
  avForeign: { lighting?: unknown; cabling?: unknown; unknownDomains?: Record<string, unknown> };
  stageForeign: Record<string, ForeignStageFields>;
  floorPlanForeign: ForeignFloorPlanFields;
  wallForeign: Record<string, ForeignWallFields>;
  personForeign: Record<string, ForeignPersonFields>;
  /** ADR-005 — Anzahl der beim letzten Laden reparierten doppelten Ids,
   *  `null` wenn nichts zu reparieren war. Nicht persistiert: das
   *  beschreibt einen Ladevorgang, nicht das Projekt. */
  lastIdRepair: number | null;
  dismissIdRepair: () => void;
  /** cable-planner#917 — was beim letzten Laden aus der mitgebrachten
   *  Bibliothek NICHT uebernommen wurde, `null` wenn alles aufging. Nicht
   *  persistiert, wie `lastIdRepair`: das beschreibt einen Ladevorgang. */
  lastLibraryMerge: { conflicts: string[]; invalid: number } | null;
  dismissLibraryMerge: () => void;
  /** Importiert ein .avplan-Gesamtprojekt: laedt den cameras-Slot nativ,
   *  ueberlagert den geteilten Raum und bewahrt lighting/cabling verlustfrei. */
  importAvPlan: (avplan: AvPlan) => void;
  /** Lichtplan aus lz-light-planner (#234) setzen oder mit `undefined` entfernen; Kamera und Raum bleiben. */
  setLichtplan: (lighting: unknown) => void;

  /**
   * Zuletzt gesehener Blickpunkt der 3D-Ansicht je Modus und der aktive
   * Modus. Hier statt im Zustand der Ansicht, damit ihn der Wechsel zu 2D,
   * ein anderer Reiter oder ein neues Layout nicht loescht. Kein Teil der
   * Projektdatei — der fixierte Ausschnitt (`venue.views3d`) ist es.
   */
  blick3d: Blick3D;
  merkeBlick3D: (patch: Partial<Blick3D>) => void;
  /** Fixiert den Ausschnitt eines Modus im Projekt; `undefined` loest ihn. */
  fixiereAnsicht3D: (modus: Ansicht3DModus, ansicht: Ansicht3D | undefined) => void;
}

export interface Blick3D {
  preset: 'top' | 'perspective' | 'camera';
  /** Der zuletzt benutzte freie Modus — dessen Blickpunkt gilt beim Zurueckkommen. */
  frei: Ansicht3DModus;
  ansicht: Partial<Record<Ansicht3DModus, Ansicht3D>>;
}

export const BLICK3D_START: Blick3D = { preset: 'perspective', frei: 'perspective', ansicht: {} };

let nextId = 1;
/** Eine Nummer hinter allen, die im Plan schon stehen. Hier geprueft und nicht
 *  dort, wo Kameras hineinkommen: Datei und Zusammenfuehren bringen ihre
 *  Ids mit, und ein Weg, der den Zaehler vergisst, vergaebe eine davon neu. */
function uid(prefix = 'cam'): string {
  const { cameras, walls } = useStore.getState();
  nextId = Math.max(nextId, maxIdSuffix([...cameras, ...walls].map((e) => e.id)) + 1);
  return `${prefix}-${nextId++}`;
}

/** Was Rueckgaengig/Wiederherstellen (#175) zuruecksetzt: die Planungsdaten,
 *  nicht Auswahl, Ansicht oder Bibliothek. */
/**
 * Die Mehrfachauswahl als Punkte fuer Ausrichten und Verteilen (#269).
 * Was im Bearbeitungsmodus gerade nicht bearbeitbar ist, zaehlt als gesperrt.
 */
function auswahlPunkte(s: AppState): Punkt[] {
  const a = bereinigt(s.auswahl, s.cameras, s.persons);
  const camsFrei = s.editGroups.includes('cameras');
  const personenFrei = s.editGroups.includes('objects');
  return [
    ...s.cameras.filter((c) => a.cameraIds.includes(c.id)).map((c) => ({ id: `c:${c.id}`, x: c.x, y: c.y, locked: !!c.locked || !camsFrei })),
    ...s.persons.filter((p) => a.personIds.includes(p.id)).map((p) => ({ id: `p:${p.id}`, x: p.x, y: p.y, locked: !!p.locked || !personenFrei })),
  ];
}

/** Setzt die neuen Positionen aus `auswahlPunkte` in einem Schritt. */
function anordnen(s: AppState, neu: Positionen): void {
  const cams: Positionen = {};
  const ps: Positionen = {};
  for (const [k, v] of Object.entries(neu)) (k.startsWith('c:') ? cams : ps)[k.slice(2)] = v;
  if (Object.keys(cams).length + Object.keys(ps).length > 0) s.positionenSetzen(cams, ps);
}

export const HISTORY_KEYS = ['venue', 'cameras', 'persons', 'walls', 'shotlists', 'backgroundPlan', 'avForeign', 'stageForeign', 'floorPlanForeign', 'wallForeign', 'personForeign'] as const;
export type HistorySnapshot = Pick<AppState, (typeof HISTORY_KEYS)[number]>;

export function takeHistorySnapshot(s: AppState): HistorySnapshot {
  return Object.fromEntries(HISTORY_KEYS.map((k) => [k, s[k]])) as HistorySnapshot;
}

/** Setzt einen Stand der Historie ein. Die Id-Zaehler laufen nur vorwaerts:
 *  „Alles loeschen" setzt sie auf 1, und ein Rueckgaengig danach holte sonst
 *  Ids zurueck, die das naechste „Hinzufuegen" noch einmal vergaebe. */
export function restoreHistorySnapshot(snap: HistorySnapshot): void {
  nextId = Math.max(nextId, maxIdSuffix([...snap.cameras.map((c) => c.id), ...snap.walls.map((w) => w.id)]) + 1);
  personId = Math.max(personId, maxIdSuffix(snap.persons.map((p) => p.id)) + 1);
  stageId = Math.max(stageId, maxIdSuffix((snap.venue.stages ?? []).map((st) => st.id)) + 1);
  const { selectedCameraId, activeShotlistId, currentShotId } = useStore.getState();
  const aktiveListe = snap.shotlists.find((l) => l.id === activeShotlistId);
  useStore.setState({
    ...snap,

    ...(selectedCameraId && !snap.cameras.some((c) => c.id === selectedCameraId) ? { selectedCameraId: null } : {}),
    ...(!aktiveListe ? { activeShotlistId: snap.shotlists[0]?.id ?? null, currentShotId: null } : {}),
    ...(aktiveListe && currentShotId && !aktiveListe.shots.some((sh) => sh.id === currentShotId) ? { currentShotId: null } : {}),
  });
}

const CUSTOM_TEMPLATES_KEY = 'multicam-custom-templates';
function loadCustomTemplates(): VenueTemplate[] {
  return loadJSON<VenueTemplate[]>(CUSTOM_TEMPLATES_KEY, []);
}
function saveCustomTemplates(templates: VenueTemplate[]): boolean {
  return saveJSONSafe(CUSTOM_TEMPLATES_KEY, templates);
}

const HIDDEN_TEMPLATES_KEY = 'multicam-hidden-templates';
function loadHiddenTemplateIds(): string[] {
  const parsed = loadJSON<string[]>(HIDDEN_TEMPLATES_KEY, []);
  return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
}
function saveHiddenTemplateIds(ids: string[]): boolean {
  return saveJSONSafe(HIDDEN_TEMPLATES_KEY, ids);
}

const CUSTOM_LENSES_KEY = 'multicam-custom-lenses';
function loadCustomLenses(): Lens[] {
  return loadJSON<Lens[]>(CUSTOM_LENSES_KEY, []);
}
function saveCustomLensesStorage(lenses: Lens[]): boolean {
  return saveJSONSafe(CUSTOM_LENSES_KEY, lenses);
}

const CUSTOM_CAMERAS_KEY = 'multicam-custom-cameras';
function loadCustomCameras(): Camera[] {
  return loadJSON<Camera[]>(CUSTOM_CAMERAS_KEY, []);
}
function saveCustomCamerasStorage(cameras: Camera[]): boolean {
  return saveJSONSafe(CUSTOM_CAMERAS_KEY, cameras);
}

// ── Shotlisten (#62 Punkt 5) ──
// Seit #200 Teil des Projekts; die alten localStorage-Listen uebernimmt
// `legacyShotlists.ts` beim Oeffnen.

/**
 * Id fuer persistierte Entitaeten. `Date.now()` allein reicht nicht: beim
 * schnellen Aufnehmen mehrerer Shots (oder beim Duplizieren) faellt mehr als
 * eine Id in dieselbe Millisekunde. Der Zaehler + Zufallssuffix macht sie
 * eindeutig, auch ueber Sessions hinweg (anders als der reine `uid`-Zaehler,
 * der nach einem Neustart wieder bei 1 beginnt und persistierte Ids treffen
 * wuerde).
 */
let persistentIdCounter = 0;
function persistentId(prefix: string): string {
  persistentIdCounter += 1;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${persistentIdCounter}-${rand}`;
}

const RIG_TAKES_KEY = 'multicam-rig-takes';

function loadRigTakes(): RigTake[] {
  const parsed = loadJSON<RigTake[]>(RIG_TAKES_KEY, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (t): t is RigTake =>
      !!t && typeof t.id === 'string' && typeof t.cameraId === 'string' && Array.isArray(t.samples),
  );
}

const INITIAL_RIG_TAKES: RigTake[] = loadRigTakes();

const FAVORITE_CAMERAS_KEY = 'multicam-favorite-cameras';
const FAVORITE_LENSES_KEY = 'multicam-favorite-lenses';

function loadFavoriteIds(key: string): string[] {
  const parsed = loadJSON<string[]>(key, []);
  return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : [];
}

function saveFavoriteIds(key: string, ids: string[]) {
  saveJSON(key, ids);
}

let stageId = 1;
function stageUid(): string {
  return `stage-${stageId++}`;
}

let personId = 1;
/** Wie `uid`: auch Personen kommen mit eigener Id herein (Zusammenfuehren). */
function personUid(): string {
  personId = Math.max(personId, maxIdSuffix(useStore.getState().persons.map((p) => p.id)) + 1);
  return `person-${personId++}`;
}

/** Was zuletzt kopiert wurde; bleibt ueber Projektwechsel, wie in jedem Programm. */
let zwischenablage: Zwischenablage | null = null;
let einfuegeStufe = 0;
export const hatZwischenablage = () => zwischenablage !== null;

// Object type presets: { height, width, defaultLabel }
// Per-object defaults shared with the renderers in Venue2D / Venue3D / Preview.
// `color` is the accent fall-back when ReferencePerson.color is unset.
export const OBJECT_PRESETS: Record<string, { height: number; width: number; label: string; color: string }> = {
  'person':          { height: 1.8,  width: 0.5,  label: 'Person',     color: '#22c55e' },
  'person-guitar':   { height: 1.8,  width: 0.8,  label: 'Guitarist',  color: '#f97316' },
  'sitting-person':  { height: 1.3,  width: 0.6,  label: 'Seated',     color: '#38bdf8' },
  'drums':           { height: 1.2,  width: 1.5,  label: 'Drums',      color: '#ef4444' },
  'keys':            { height: 1.0,  width: 1.5,  label: 'Keys',       color: '#8b5cf6' },
  'mic-stand':       { height: 1.6,  width: 0.3,  label: 'Mic Stand',  color: '#9ca3af' },
  'chair':           { height: 0.9,  width: 0.5,  label: 'Chair',      color: '#a16207' },
  'table':           { height: 0.75, width: 1.2,  label: 'Table',      color: '#a16207' },
  'lectern':         { height: 1.2,  width: 0.7,  label: 'Lectern',    color: '#7c3aed' },
  'schneetiger':     { height: 1.1,  width: 1.8,  label: 'Schneetiger', color: '#e0f2fe' },
  // Flipchart: Block 70×100 cm auf dem Dreibein, Oberkante 1,90 m.
  'flipchart':       { height: 1.9,  width: 0.7,  label: 'Flipchart',  color: '#64748b' },
  // Pinnwand: Tafel 120×150 cm auf zwei Fuessen, Unterkante 0,45 m.
  'pinboard':        { height: 1.95, width: 1.2,  label: 'Pin board',  color: '#b45309' },
  'custom':          { height: 1.0,  width: 0.5,  label: 'Object',     color: '#f59e0b' },
};

const defaultVenue: Venue = {
  name: 'New Venue',
  widthM: 20,
  heightM: 15,
  stages: [{ id: 'stage-0', x: 7, y: 0.5, width: 6, height: 3, label: 'Stage' }],
};

/** Optik, Hoehe und Ausrichtung einer neuen Kamera — auch Ziel von „Zuruecksetzen". */
function grundstellung(
  lens: Lens | undefined,
  venue: Venue,
  mountType: NonNullable<VenueCamera['mountType']>,
  rigId?: string,
): Pick<VenueCamera, 'z' | 'pan' | 'tilt' | 'focalLength' | 'aperture' | 'focusDistance' | 'extenderActive' | 'useSpeedbooster' | 'trackOffset'> {
  const limits = rigLimits({ mountType, rigId });
  return {
    z: limits.standardHeightM,
    pan: -90,
    tilt: 0,
    focalLength: lens?.focalLengthMin ?? 50,
    aperture: lens?.maxApertureWide ?? 2.8,
    focusDistance: venue.heightM * 0.5,
    extenderActive: 1,
    useSpeedbooster: false,
    trackOffset: limits.travelM > 0 ? 0 : undefined,
  };
}

/** Zeitstempel-Id, die es noch nicht gibt: MCP und KI legen Kamera und
 *  Objektiv in derselben Millisekunde an. */
function freieId(basis: string, vorhanden: { id: string }[]): string {
  let id = basis;
  for (let n = 2; vorhanden.some((e) => e.id === id); n++) id = `${basis}-${n}`;
  return id;
}

/** Der Aufbau des Stores, auch fuer die Sandbox der KI-Vorschau (`src/lib/kiPlan.ts`). */
export const storeInit: StateCreator<AppState> = (set, get) => ({
  venue: defaultVenue,
  sourceListText: '',
  // Kein `projectVersion++`: die eingelesene Liste ist kein Teil des Projekts,
  // und ein Tastendruck darin darf keinen Stand „geaendert" melden.
  setSourceListText: (t) => set({ sourceListText: t }),

  setVenue: (v) => set((s) => ({ venue: v, projectVersion: s.projectVersion + 1 })),

  // ── Stages ──
  addStage: (partial) => {
    set((s) => {
      const newStage: Stage = {
        id: stageUid(),
        x: partial?.x ?? s.venue.widthM / 2 - 3,
        y: partial?.y ?? 0.5,
        width: partial?.width ?? 6,
        height: partial?.height ?? 3,
        label: partial?.label ?? `Stage ${s.venue.stages.length + 1}`,
      };
      return {
        venue: { ...s.venue, stages: [...s.venue.stages, newStage] },
        projectVersion: s.projectVersion + 1,
      };
    });
  },

  removeStage: (id) => {
    set((s) => ({
      venue: { ...s.venue, stages: s.venue.stages.filter((st) => st.id !== id) },
      projectVersion: s.projectVersion + 1,
    }));
  },

  updateStage: (id, updates) => {
    set((s) => {
      const venue = { ...s.venue, stages: s.venue.stages.map((st) => (st.id === id ? { ...st, ...updates } : st)) };
      return { venue, cameras: zielFolgen(s.cameras, { persons: s.persons, venue }), projectVersion: s.projectVersion + 1 };
    });
  },

  // ── Raum: Publikumsflaechen, Videowaende ──
  addSeatingBlock: (standing, rahmen) => set((s) => ({
    venue: {
      ...s.venue,
      seatingBlocks: [...(s.venue.seatingBlocks ?? []), rahmen ? sitzflaecheAusRahmen(s.venue, rahmen, standing) : neueSitzflaeche(s.venue, standing)],
    },
    projectVersion: s.projectVersion + 1,
  })),
  updateSeatingBlock: (id, updates) => set((s) => ({
    venue: { ...s.venue, seatingBlocks: (s.venue.seatingBlocks ?? []).map((b) => (b.id === id ? { ...b, ...updates } : b)) },
    projectVersion: s.projectVersion + 1,
  })),
  removeSeatingBlock: (id) => set((s) => ({
    venue: { ...s.venue, seatingBlocks: (s.venue.seatingBlocks ?? []).filter((b) => b.id !== id) },
    projectVersion: s.projectVersion + 1,
  })),
  addDirectorZone: (kind, rahmen) => set((s) => ({
    venue: { ...s.venue, directorZones: [...(s.venue.directorZones ?? []), zoneFromFrame(kind, rahmen)] },
    projectVersion: s.projectVersion + 1,
  })),
  updateDirectorZone: (id, updates) => set((s) => ({
    venue: { ...s.venue, directorZones: (s.venue.directorZones ?? []).map((z) => (z.id === id ? { ...z, ...updates } : z)) },
    projectVersion: s.projectVersion + 1,
  })),
  removeDirectorZone: (id) => set((s) => {
    const rest = (s.venue.directorZones ?? []).filter((z) => z.id !== id);
    return { venue: { ...s.venue, directorZones: rest.length > 0 ? rest : undefined }, projectVersion: s.projectVersion + 1 };
  }),
  addVideoWall: () => set((s) => ({
    venue: { ...s.venue, videoWalls: [...(s.venue.videoWalls ?? []), neueVideowand(s.venue)] },
    projectVersion: s.projectVersion + 1,
  })),
  updateVideoWall: (id, updates) => set((s) => ({
    venue: { ...s.venue, videoWalls: (s.venue.videoWalls ?? []).map((w) => (w.id === id ? ledWandAendern(w, updates) : w)) },
    projectVersion: s.projectVersion + 1,
  })),
  removeVideoWall: (id) => set((s) => ({
    venue: { ...s.venue, videoWalls: (s.venue.videoWalls ?? []).filter((w) => w.id !== id) },
    projectVersion: s.projectVersion + 1,
  })),

  // ── Background plan ──
  backgroundPlan: null,
  setBackgroundPlan: (plan) => set((s) => ({ backgroundPlan: plan, projectVersion: s.projectVersion + 1 })),

  // ── Reference persons ──
  persons: [],

  addPerson: (x, y) => {
    set((s) => {
      const newPerson: ReferencePerson = {
        id: personUid(),
        x: x ?? platzFuerPerson(s.venue, s.persons.length).x,
        y: y ?? platzFuerPerson(s.venue, s.persons.length).y,
        height: 1.8,
        width: 0.5,
        label: `Person ${s.persons.length + 1}`,
        objectType: 'person',
      };
      return { persons: [...s.persons, newPerson], projectVersion: s.projectVersion + 1 };
    });
  },

  addStageObject: (objectType, x, y) => {
    set((s) => {
      const preset = OBJECT_PRESETS[objectType] ?? OBJECT_PRESETS['custom'];
      const count = s.persons.filter((p) => p.objectType === objectType).length;
      const newObj: ReferencePerson = {
        id: personUid(),
        x: x ?? platzFuerPerson(s.venue, s.persons.length).x,
        y: y ?? platzFuerPerson(s.venue, s.persons.length).y,
        height: preset.height,
        width: preset.width,
        label: `${preset.label} ${count + 1}`,
        objectType,
      };
      // „Sitzend" ohne Ort nimmt den ersten freien Stuhl.
      const stuhl = objectType === 'sitting-person' && x === undefined && y === undefined ? freierStuhl(s.persons) : null;
      return { persons: [...s.persons, stuhl ? { ...newObj, ...hinsetzen(stuhl) } : newObj], projectVersion: s.projectVersion + 1 };
    });
  },

  removePerson: (id) => set((s) => ({
    persons: gruppenBereinigen(s.persons.filter((p) => p.id !== id).map((p) => (p.seatedOn === id ? { ...p, ...aufstehen() } : p))),
    projectVersion: s.projectVersion + 1,
  })),

  duplicatePerson: (id) =>
    set((s) => {
      const src = s.persons.find((p) => p.id === id);
      if (!src) return s;
      // #269 — die Kopie bekommt die naechste freie Nummer statt „copy".
      const { groupId: _g, seatedOn: _s, ...rest } = src;
      const dup: ReferencePerson = {
        ...rest,
        id: personUid(),
        label: naechsterName(src.label, new Set(s.persons.map((p) => p.label))),
        x: Math.min(s.venue.widthM, src.x + 0.5),
        y: Math.min(s.venue.heightM, src.y + 0.5),
        locked: false,
      };
      return { persons: [...s.persons, dup], projectVersion: s.projectVersion + 1 };
    }),

  updatePerson: (id, updates) =>
    set((s) => {
      const alt = s.persons.find((p) => p.id === id);
      if (!alt) return s;
      const neu = { ...alt, ...updates };
      const persons = sitzendeFolgen(s.persons.map((p) => (p.id === id ? neu : p)), alt, neu);
      return { persons, cameras: zielFolgen(s.cameras, { persons, venue: s.venue }), projectVersion: s.projectVersion + 1 };
    }),

  dropPerson: (id, x, y) => {
    const { persons, updatePerson } = get();
    const p = persons.find((q) => q.id === id);
    if (p) updatePerson(id, ablegen(p, x, y, persons));
  },

  seatPerson: (id, chairId) => {
    const { persons, updatePerson } = get();
    const stuhl = chairId ? persons.find((q) => q.id === chairId && q.objectType === 'chair') : undefined;
    if (stuhl) updatePerson(id, hinsetzen(stuhl));
    else updatePerson(id, aufstehen());
  },

  auswahl: leereAuswahl(),
  // Gruppen (#269) werden immer ganz ausgewaehlt.
  setAuswahl: (a) => set((s) => ({ auswahl: mitGruppen(a, s.persons) })),
  auswahlUmschalten: (art, id) =>
    set((s) => {
      let auswahl = umschalten(s.auswahl, art, id);
      const drin = istAusgewaehlt(auswahl, art, id);
      if (art === 'person') {
        const gruppe = gruppeVon(id, s.persons);
        const rest = auswahl.personIds.filter((x) => !gruppe.includes(x));
        auswahl = { ...auswahl, personIds: drin ? [...rest, ...gruppe] : rest };
      }
      return {
        auswahl,
        ...(art === 'camera' && drin ? { selectedCameraId: id } : {}),
      };
    }),

  auswahlLoeschen: () =>
    set((s) => {
      const a = bereinigt(s.auswahl, s.cameras, s.persons);
      const camWeg = new Set(s.cameras.filter((c) => a.cameraIds.includes(c.id) && !c.locked).map((c) => c.id));
      const personWeg = new Set(s.persons.filter((p) => a.personIds.includes(p.id) && !p.locked).map((p) => p.id));
      if (camWeg.size + personWeg.size === 0) return s;
      return {
        cameras: s.cameras.filter((c) => !camWeg.has(c.id)),
        persons: gruppenBereinigen(s.persons
          .filter((p) => !personWeg.has(p.id))
          .map((p) => (p.seatedOn && personWeg.has(p.seatedOn) ? { ...p, ...aufstehen() } : p))),
        auswahl: { cameraIds: a.cameraIds.filter((id) => !camWeg.has(id)), personIds: a.personIds.filter((id) => !personWeg.has(id)) },
        selectedCameraId: s.selectedCameraId && camWeg.has(s.selectedCameraId) ? null : s.selectedCameraId,
        programCameraId: s.programCameraId && camWeg.has(s.programCameraId) ? null : s.programCameraId,
        projectVersion: s.projectVersion + 1,
      };
    }),

  positionenSetzen: (cams, psRoh) =>
    set((s) => {
      // Wer auf einem mitbewegten Stuhl sitzt, geht mit (#269).
      const ps = mitSitzenden(s.persons, psRoh);
      const persons = s.persons.map((p) => (ps[p.id] ? { ...p, ...ps[p.id] } : p));
      return {
        cameras: zielFolgen(s.cameras.map((c) => (cams[c.id] ? { ...c, ...cams[c.id] } : c)), { persons, venue: s.venue }),
        persons,
        projectVersion: s.projectVersion + 1,
      };
    }),

  auswahlKopieren: () => {
    const s = get();
    const clip = kopiere(bereinigt(s.auswahl, s.cameras, s.persons), s.cameras, s.persons);
    const n = clip.cameras.length + clip.persons.length;
    if (n > 0) {
      zwischenablage = clip;
      einfuegeStufe = 0;
    }
    return n;
  },

  einfuegen: () => {
    if (!zwischenablage) return 0;
    const clip = zwischenablage;
    einfuegeStufe += 1;
    const stufe = einfuegeStufe;
    let n = 0;
    set((s) => {
      const neu = kopieEinfuegen(clip, {
        camId: () => uid(),
        personId: personUid,
        stufe,
        breiteM: s.venue.widthM,
        tiefeM: s.venue.heightM,
        kameras: s.cameras,
        farben: CAMERA_COLORS,
        gruppeId: gruppeUid,
      });
      n = neu.cameras.length + neu.persons.length;
      return {
        cameras: [...s.cameras, ...neu.cameras],
        persons: [...s.persons, ...neu.persons],
        auswahl: { cameraIds: neu.cameras.map((c) => c.id), personIds: neu.persons.map((p) => p.id) },
        ...(neu.cameras[0] ? { selectedCameraId: neu.cameras[0].id } : {}),
        projectVersion: s.projectVersion + 1,
      };
    });
    return n;
  },

  auswahlAusrichten: (wie) => {
    const s = get();
    anordnen(s, ausrichten(auswahlPunkte(s), wie));
  },
  auswahlVerteilen: (achse) => {
    const s = get();
    anordnen(s, verteilen(auswahlPunkte(s), achse));
  },

  auswahlDrehen: (deltaDeg) => {
    const s = get();
    const ids = bereinigt(s.auswahl, s.cameras, s.persons).personIds;
    const persons = drehen(s.persons, ids, deltaDeg);
    if (persons === s.persons) return 0;
    set({ persons, cameras: zielFolgen(s.cameras, { persons, venue: s.venue }), projectVersion: s.projectVersion + 1 });
    return ids.length;
  },

  auswahlGruppieren: () =>
    set((s) => {
      const ids = bereinigt(s.auswahl, s.cameras, s.persons).personIds;
      const persons = gruppieren(s.persons, ids, gruppeUid());
      return persons === s.persons ? s : { persons, auswahl: mitGruppen(s.auswahl, persons), projectVersion: s.projectVersion + 1 };
    }),

  gruppeAufheben: (personIds) =>
    set((s) => {
      const persons = gruppeAufloesen(s.persons, personIds ?? s.auswahl.personIds);
      return persons === s.persons ? s : { persons, projectVersion: s.projectVersion + 1 };
    }),

  // ── Custom Lenses ──
  customLenses: loadCustomLenses(),

  importOptikPaket: (cameras, lenses) => {
    set((s) => {
      const camIds = new Set([...s.customCameras.map((c) => c.id)]);
      const lensIds = new Set([...s.customLenses.map((l) => l.id)]);
      const cams = [...s.customCameras, ...cameras.filter((c) => !camIds.has(c.id)).map((c) => ({ ...c, isCustom: true }))];
      const lens = [...s.customLenses, ...lenses.filter((l) => !lensIds.has(l.id)).map((l) => ({ ...l, isCustom: true }))];
      return {
        customCameras: cams,
        customLenses: lens,
        projectVersion: s.projectVersion + 1,
        libraryStorageFull: !(saveCustomCamerasStorage(cams) && saveCustomLensesStorage(lens)),
      };
    });
  },

  addCustomLens: (lens) => {
    const id = freieId(`custom-lens-${Date.now()}`, get().customLenses);
    const full: Lens = { ...lens, id, isCustom: true };
    set((s) => {
      const updated = [...s.customLenses, full];
      return {
        customLenses: updated,
        projectVersion: s.projectVersion + 1,
        libraryStorageFull: !saveCustomLensesStorage(updated),
      };
    });
    return id;
  },

  removeCustomLens: (id) => {
    set((s) => {
      const updated = s.customLenses.filter((l) => l.id !== id);
      return {
        customLenses: updated,
        projectVersion: s.projectVersion + 1,
        libraryStorageFull: !saveCustomLensesStorage(updated),
      };
    });
  },

  updateCustomLens: (id, updates) => {
    set((s) => {
      if (!s.customLenses.some((l) => l.id === id)) return {};
      const updated = s.customLenses.map((l) => (l.id === id ? { ...l, ...updates } : l));
      return {
        customLenses: updated,
        projectVersion: s.projectVersion + 1,
        libraryStorageFull: !saveCustomLensesStorage(updated),
      };
    });
  },

  // ── Custom Cameras ──
  customCameras: loadCustomCameras(),

  addCustomCamera: (camera) => {
    const id = freieId(`custom-cam-${Date.now()}`, get().customCameras);
    const full: Camera = { ...camera, id };
    set((s) => {
      const updated = [...s.customCameras, full];
      return {
        customCameras: updated,
        projectVersion: s.projectVersion + 1,
        libraryStorageFull: !saveCustomCamerasStorage(updated),
      };
    });
    return id;
  },

  updateCustomCamera: (id, updates) => {
    set((s) => {
      const exists = s.customCameras.some((c) => c.id === id);
      if (exists) {
        const updated = s.customCameras.map((c) => (c.id === id ? { ...c, ...updates } : c));
        return {
          customCameras: updated,
          projectVersion: s.projectVersion + 1,
          libraryStorageFull: !saveCustomCamerasStorage(updated),
        };
      }
      // Editing a built-in camera for the first time — create a custom shadow
      // with the same id so getCameraById (which prefers customCameras) returns
      // the modified version from now on. Removing the shadow restores the
      // original built-in.
      const builtin = CAMERAS.find((c) => c.id === id);
      if (!builtin) return s;
      const shadow: Camera = { ...builtin, ...updates };
      const updated = [...s.customCameras, shadow];
      return {
        customCameras: updated,
        projectVersion: s.projectVersion + 1,
        libraryStorageFull: !saveCustomCamerasStorage(updated),
      };
    });
  },

  removeCustomCamera: (id) => {
    set((s) => {
      const updated = s.customCameras.filter((c) => c.id !== id);
      return {
        customCameras: updated,
        projectVersion: s.projectVersion + 1,
        libraryStorageFull: !saveCustomCamerasStorage(updated),
      };
    });
  },

  // ── Cameras ──
  cameras: [],
  favoriteCameraIds: loadFavoriteIds(FAVORITE_CAMERAS_KEY),
  favoriteLensIds: loadFavoriteIds(FAVORITE_LENSES_KEY),
  selectedCameraId: null,
  selectCamera: (id) => set({ selectedCameraId: id }),
  programCameraId: null,
  setProgramCamera: (id) => set({ programCameraId: id }),

  selectNextCamera: () => {
    const { cameras, selectedCameraId } = get();
    if (cameras.length === 0) return;
    const idx = cameras.findIndex((c) => c.id === selectedCameraId);
    const next = cameras[(idx + 1) % cameras.length];
    set({ selectedCameraId: next.id });
  },

  selectPrevCamera: () => {
    const { cameras, selectedCameraId } = get();
    if (cameras.length === 0) return;
    const idx = cameras.findIndex((c) => c.id === selectedCameraId);
    // When no camera is selected (idx === -1), wrap around to the last camera so
    // "previous" feels like stepping backwards from the start of the list.
    const prevIdx = idx < 0 ? cameras.length - 1 : (idx - 1 + cameras.length) % cameras.length;
    set({ selectedCameraId: cameras[prevIdx].id });
  },

  toggleFavoriteCameraId: (id) => {
    set((s) => {
      const favoriteCameraIds = s.favoriteCameraIds.includes(id)
        ? s.favoriteCameraIds.filter((favoriteId) => favoriteId !== id)
        : [...s.favoriteCameraIds, id];
      saveFavoriteIds(FAVORITE_CAMERAS_KEY, favoriteCameraIds);
      return { favoriteCameraIds };
    });
  },

  toggleFavoriteLensId: (id) => {
    set((s) => {
      const favoriteLensIds = s.favoriteLensIds.includes(id)
        ? s.favoriteLensIds.filter((favoriteId) => favoriteId !== id)
        : [...s.favoriteLensIds, id];
      saveFavoriteIds(FAVORITE_LENSES_KEY, favoriteLensIds);
      return { favoriteLensIds };
    });
  },

  addCamera: (cameraId, lensId) => {
    set((s) => {
      const cam = cameraId ? CAMERAS.find((c) => c.id === cameraId) : CAMERAS[0];
      const camDef = cam ?? CAMERAS[0];
      const allLenses = [...LENSES, ...s.customLenses];
      // If a specific lens was requested, honour it. Otherwise pick a default
      // mount + lens combination that's actually usable (e.g. PMW-F5 has zero
      // FZ-native lenses, so we default to PL instead of dropping the user
      // into an empty dropdown).
      let activeMount = camDef.mount;
      let lensDef = lensId ? allLenses.find((l) => l.id === lensId) : undefined;
      if (!lensDef) {
        const pick = pickInitialMountAndLens(camDef.mount, camDef.adaptedMounts, s.customLenses, camDef.id);
        activeMount = pick.mount;
        lensDef = pick.lens ?? allLenses[0];
      }
      const idx = s.cameras.length;
      const newCam: VenueCamera = {
        id: uid(),
        label: naechsterKameraName(s.cameras),
        cameraId: camDef.id,
        lensId: lensDef.id,
        x: s.venue.widthM / 2,
        y: s.venue.heightM * 0.75,
        color: CAMERA_COLORS[idx % CAMERA_COLORS.length],
        sensorModeIndex: camDef.sensorModes && camDef.sensorModes.length > 0 ? 0 : undefined,
        activeMount,
        mountType: 'tripod',
        ...grundstellung(lensDef, s.venue, 'tripod'),
      };
      return { cameras: [...s.cameras, newCam], selectedCameraId: newCam.id, projectVersion: s.projectVersion + 1 };
    });
  },

  removeCamera: (id) =>
    set((s) => ({
      cameras: s.cameras.filter((c) => c.id !== id),
      selectedCameraId: s.selectedCameraId === id ? null : s.selectedCameraId,
      programCameraId: s.programCameraId === id ? null : s.programCameraId,
      projectVersion: s.projectVersion + 1,
    })),

  updateCamera: (id, updates) =>
    set((s) => {
      // Von Hand gedreht: die Kamera folgt dem Ziel nicht mehr (#230).
      const vonHand = ('pan' in updates || 'tilt' in updates) && !('aimFollow' in updates);
      const cameras = s.cameras.map((c) =>
        c.id === id ? { ...c, ...updates, ...(vonHand && c.aimFollow ? { aimFollow: undefined } : {}) } : c,
      );
      return { cameras: zielFolgen(cameras, { persons: s.persons, venue: s.venue }), projectVersion: s.projectVersion + 1 };
    }),

  resetCamera: (id) =>
    set((s) => {
      const c = s.cameras.find((q) => q.id === id);
      if (!c) return s;
      const lens = [...LENSES, ...s.customLenses, ...libraryLenses()].find((l) => l.id === c.lensId);
      const neu: VenueCamera = {
        ...c,
        ...grundstellung(lens, s.venue, c.mountType ?? 'tripod', c.rigId),
        rigRotation: undefined,
        trackLengthM: undefined,
        aimTarget: undefined,
        aimFollow: undefined,
        lockedPersonId: undefined,
        lockedDistance: undefined,
      };
      return { cameras: s.cameras.map((q) => (q.id === id ? neu : q)), projectVersion: s.projectVersion + 1 };
    }),

  positionenUebernehmen: (zeilen) => {
    let updated = 0;
    let added = 0;
    set((s) => {
      const cameras = [...s.cameras];
      const allLenses = [...LENSES, ...s.customLenses, ...libraryLenses()];
      for (const z of zeilen) {
        const i = cameras.findIndex((c) => c.label.trim().toLowerCase() === z.name.trim().toLowerCase());
        const lens = z.lensId ? allLenses.find((l) => l.id === z.lensId) : undefined;
        const patch: Partial<VenueCamera> = {
          x: z.x,
          y: z.y,
          z: z.z,
          ...(z.cameraId ? { cameraId: z.cameraId } : {}),
          ...(lens ? { lensId: lens.id, activeMount: lens.mount, aperture: lens.maxApertureWide } : {}),
          ...(z.mountType ? { mountType: z.mountType, rigId: undefined, trackLengthM: undefined } : {}),
        };
        if (i >= 0) {
          const c = { ...cameras[i], ...patch };
          const l = lens ?? allLenses.find((q) => q.id === c.lensId);
          const f = z.focalLength ?? c.focalLength;
          cameras[i] = { ...c, focalLength: l ? Math.min(l.focalLengthMax, Math.max(l.focalLengthMin, f)) : f };
          updated++;
        } else {
          const camDef = (z.cameraId && [...CAMERAS, ...s.customCameras, ...libraryCameras()].find((c) => c.id === z.cameraId)) || CAMERAS[0];
          const pick = lens ? { mount: lens.mount, lens } : pickInitialMountAndLens(camDef.mount, camDef.adaptedMounts, s.customLenses, camDef.id);
          const l = pick.lens ?? allLenses[0];
          const idx = cameras.length;
          const mountType = z.mountType ?? 'tripod';
          const basis: VenueCamera = {
            id: uid(),
            label: z.name.trim(),
            cameraId: camDef.id,
            lensId: l.id,
            x: z.x,
            y: z.y,
            color: CAMERA_COLORS[idx % CAMERA_COLORS.length],
            sensorModeIndex: camDef.sensorModes && camDef.sensorModes.length > 0 ? 0 : undefined,
            activeMount: pick.mount,
            mountType,
            ...grundstellung(l, s.venue, mountType),
          };
          const f = z.focalLength ?? basis.focalLength;
          cameras.push({ ...basis, z: z.z, focalLength: Math.min(l.focalLengthMax, Math.max(l.focalLengthMin, f)) });
          added++;
        }
      }
      if (updated + added === 0) return s;
      return { cameras: zielFolgen(cameras, { persons: s.persons, venue: s.venue }), projectVersion: s.projectVersion + 1 };
    });
    return { updated, added };
  },

  savePresetFromCamera: (id, name, segment) =>
    set((s) => ({
      cameras: s.cameras.map((c) => {
        if (c.id !== id) return c;
        const presets = c.presets ?? [];
        const neu = presetFromCamera(
          c,
          nextPresetNumber(presets),
          name,
          new Date().toISOString(),
          segment,
        );
        return { ...c, presets: [...presets, neu] };
      }),
      projectVersion: s.projectVersion + 1,
    })),

  updatePreset: (id, number, patch) =>
    set((s) => ({
      cameras: s.cameras.map((c) =>
        c.id === id
          ? { ...c, presets: (c.presets ?? []).map((p) => (p.number === number ? { ...p, ...patch } : p)) }
          : c,
      ),
      projectVersion: s.projectVersion + 1,
    })),

  removePreset: (id, number) =>
    set((s) => ({
      cameras: s.cameras.map((c) =>
        c.id === id ? { ...c, presets: (c.presets ?? []).filter((p) => p.number !== number) } : c,
      ),
      projectVersion: s.projectVersion + 1,
    })),

  moveCamera: (id, x, y) =>
    set((s) => ({
      cameras: zielFolgen(s.cameras.map((c) => (c.id === id ? { ...c, x, y } : c)), { persons: s.persons, venue: s.venue }),
      projectVersion: s.projectVersion + 1,
    })),

  duplicateCamera: (id) => {
    set((s) => {
      const src = s.cameras.find((c) => c.id === id);
      if (!src) return s;
      const idx = s.cameras.length;
      const dup: VenueCamera = {
        ...ohneIdentitaet(src),
        id: uid(),
        label: naechsterKameraName(s.cameras),
        x: src.x + 1,
        y: src.y + 1,
        color: CAMERA_COLORS[idx % CAMERA_COLORS.length],
      };
      return { cameras: [...s.cameras, dup], selectedCameraId: dup.id, projectVersion: s.projectVersion + 1 };
    });
  },

  // ── Walls ──
  walls: [],
  addWall: (wall) => {
    set((s) => {
      const w: Wall = {
        id: uid('wall'),
        x1: wall?.x1 ?? 0,
        y1: wall?.y1 ?? s.venue.heightM / 2,
        x2: wall?.x2 ?? s.venue.widthM,
        y2: wall?.y2 ?? s.venue.heightM / 2,
        ...(wall?.height !== undefined ? { height: wall.height } : {}),
        label: wall?.label ?? `Wall ${s.walls.length + 1}`,
        ...(wall?.kind === 'glass' ? { kind: 'glass' as const } : {}),
      };
      return { walls: [...s.walls, w], projectVersion: s.projectVersion + 1 };
    });
  },
  removeWall: (id) => set((s) => ({ walls: s.walls.filter((w) => w.id !== id), projectVersion: s.projectVersion + 1 })),
  updateWall: (id, updates) => set((s) => ({ walls: s.walls.map((w) => (w.id === id ? { ...w, ...updates } : w)), projectVersion: s.projectVersion + 1 })),
  wallSnap: true,
  setWallSnap: (v) => set({ wallSnap: v }),

  planVorschau: null,
  setPlanVorschau: (v) => set({ planVorschau: v, ...(v ? {} : { planBereichModus: false }) }),
  planBereichModus: false,
  setPlanBereichModus: (v) => set({ planBereichModus: v }),
  planAusrichten: false,
  setPlanAusrichten: (v) => set({ planAusrichten: v }),
  publikumZeichnen: null,
  setPublikumZeichnen: (v) => set({ publikumZeichnen: v, ...(v ? { zoneZeichnen: null } : {}) }),
  zoneZeichnen: null,
  setZoneZeichnen: (v) => set({ zoneZeichnen: v, ...(v ? { publikumZeichnen: null } : {}) }),
  teilplanZeichnen: false,
  setTeilplanZeichnen: (v) => set({ teilplanZeichnen: v }),
  teilplanOeffnen: (t) => {
    get().applyProjectFile({
      formatVersion: 1,
      appVersion: APP_VERSION,
      projectVersion: 0,
      revision: 0,
      projectId: newProjectId(),
      savedAt: new Date().toISOString(),
      venue: t.venue,
      cameras: [],
      persons: t.persons,
      walls: t.walls,
      shotlists: [],
      backgroundPlan: t.backgroundPlan,
    });
    // Noch nie gespeichert: das soll die Kopfzeile sagen, bis es eine Datei gibt.
    set((s) => ({ projectVersion: s.lastSavedVersion + 1 }));
  },
  planUebernehmen: (u) => {
    // Ein `set`: ein Schritt fuer Rueckgaengig.
    set((s) => ({
      walls: [...s.walls, ...u.waende.map((w) => ({ ...w, id: uid('wall') }))],
      venue: {
        ...s.venue,
        ...(u.venueGroesse ?? {}),
        stages: [...s.venue.stages, ...u.buehnen.map((b) => ({ ...b, id: stageUid() }))],
      },
      ...(u.backgroundPlan ? { backgroundPlan: u.backgroundPlan } : {}),
      planVorschau: null,
      planBereichModus: false,
      projectVersion: s.projectVersion + 1,
    }));
  },

  activeTab: '2d',
  setActiveTab: (tab) => set({ activeTab: tab }),

  // ── Shotlist / Storyboard (#62 Punkt 5) ──
  shotlists: [],
  activeShotlistId: null,
  currentShotId: null,
  libraryStorageFull: false,

  addShotlist: (name) => {
    const id = persistentId('shotlist');
    const list: Shotlist = { id, name: name?.trim() || 'Shotlist', shots: [] };
    set((s) => {
      const shotlists = [...s.shotlists, list];
      return { shotlists, activeShotlistId: id, projectVersion: s.projectVersion + 1 };
    });
    return id;
  },

  removeShotlist: (id) =>
    set((s) => {
      const shotlists = s.shotlists.filter((l) => l.id !== id);
      return {
        shotlists,
        activeShotlistId: s.activeShotlistId === id ? (shotlists[0]?.id ?? null) : s.activeShotlistId,
        currentShotId: s.activeShotlistId === id ? null : s.currentShotId,
        projectVersion: s.projectVersion + 1,
      };
    }),

  renameShotlist: (id, name) =>
    set((s) => {
      const shotlists = s.shotlists.map((l) => (l.id === id ? { ...l, name } : l));
      return { shotlists, projectVersion: s.projectVersion + 1 };
    }),

  setActiveShotlist: (id) => set({ activeShotlistId: id, currentShotId: null }),

  addShot: (shotlistId, shot) => {
    const id = persistentId('shot');
    set((s) => {
      const shotlists = s.shotlists.map((l) =>
        l.id === shotlistId ? { ...l, shots: [...l.shots, { ...shot, id }] } : l,
      );
      return { shotlists, currentShotId: id, projectVersion: s.projectVersion + 1 };
    });
    return id;
  },

  updateShot: (shotlistId, shotId, updates) =>
    set((s) => {
      const shotlists = s.shotlists.map((l) =>
        l.id === shotlistId
          ? { ...l, shots: l.shots.map((sh) => (sh.id === shotId ? { ...sh, ...updates } : sh)) }
          : l,
      );
      return { shotlists, projectVersion: s.projectVersion + 1 };
    }),

  removeShot: (shotlistId, shotId) =>
    set((s) => {
      const shotlists = s.shotlists.map((l) =>
        l.id === shotlistId ? { ...l, shots: l.shots.filter((sh) => sh.id !== shotId) } : l,
      );
      return {
        shotlists,
        currentShotId: s.currentShotId === shotId ? null : s.currentShotId,
        projectVersion: s.projectVersion + 1,
      };
    }),

  moveShot: (shotlistId, from, to) =>
    set((s) => {
      const shotlists = s.shotlists.map((l) => {
        if (l.id !== shotlistId) return l;
        // Out-of-range-Indizes ignorieren statt undefined einzuschleusen —
        // ein Drop ausserhalb der Liste darf die Sequenz nicht zerstoeren.
        if (from < 0 || from >= l.shots.length || to < 0 || to >= l.shots.length || from === to) return l;
        const shots = [...l.shots];
        const [moved] = shots.splice(from, 1);
        shots.splice(to, 0, moved);
        return { ...l, shots };
      });
      return { shotlists, projectVersion: s.projectVersion + 1 };
    }),

  rigTakes: INITIAL_RIG_TAKES,
  takeStorageFull: false,

  addRigTake: (take) => {
    const id = persistentId('take');
    set((s) => {
      const rigTakes = [...s.rigTakes, { ...take, id }];
      return { rigTakes, takeStorageFull: !saveJSONSafe(RIG_TAKES_KEY, rigTakes) };
    });
    return id;
  },

  removeRigTake: (id) =>
    set((s) => {
      const rigTakes = s.rigTakes.filter((t) => t.id !== id);
      return { rigTakes, takeStorageFull: !saveJSONSafe(RIG_TAKES_KEY, rigTakes) };
    }),

  renameRigTake: (id, name) =>
    set((s) => {
      const rigTakes = s.rigTakes.map((t) => (t.id === id ? { ...t, name } : t));
      return { rigTakes, takeStorageFull: !saveJSONSafe(RIG_TAKES_KEY, rigTakes) };
    }),

  setCurrentShotId: (id) => set({ currentShotId: id }),
  editGroups: [...EDIT_GROUPS],
  toggleEditGroup: (group) => set((s) => ({
    editGroups: s.editGroups.includes(group)
      ? s.editGroups.filter((g) => g !== group)
      : EDIT_GROUPS.filter((g) => g === group || s.editGroups.includes(g)),
  })),
  setEditMode: (mode) => set({ editGroups: mode === 'all' ? [...EDIT_GROUPS] : [mode] }),
  showAllFov: true,
  toggleShowAllFov: () => set((s) => ({ showAllFov: !s.showAllFov })),
  showDof: false,
  toggleShowDof: () => set((s) => ({ showDof: !s.showDof })),
  coverageMode: 'off',
  setCoverageMode: (m) => set({ coverageMode: m }),
  showForeign: true,
  toggleShowForeign: () => set((s) => ({ showForeign: !s.showForeign })),
  showObjectLabels: loadJSON<boolean>(OBJECT_LABELS_KEY, true) !== false,
  toggleShowObjectLabels: () =>
    set((s) => {
      saveJSON(OBJECT_LABELS_KEY, !s.showObjectLabels);
      return { showObjectLabels: !s.showObjectLabels };
    }),

  sidebarCollapsed: false,
  setSidebarCollapsed: (v) => set({ sidebarCollapsed: v }),

  language: loadLanguage(),
  setLanguage: (lang) => {
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* Storage gesperrt */
    }
    set({ language: lang });
  },

  pixelsPerMeter: 30,
  setPixelsPerMeter: (ppm) => set({ pixelsPerMeter: ppm }),

  customTemplates: loadCustomTemplates(),
  hiddenTemplateIds: loadHiddenTemplateIds(),

  loadTemplate: (templateId) => {
    // Custom shadow takes precedence over the built-in original so an "edited"
    // built-in loads the edited venue/cameras.
    const { customTemplates } = get();
    const tmpl = customTemplates.find((t) => t.id === templateId)
      ?? TEMPLATES.find((t) => t.id === templateId);
    if (!tmpl) return;
    // Die bisherigen Kameras gehen, ihre Nummern werden frei: Shots und Presets
    // haengen an der Id und finden CAM 1 so in der Vorlage wieder.
    nextId = 1;
    stageId = 1;
    personId = 1;
    const cams: VenueCamera[] = tmpl.cameras.map((c) => ({ ...c, id: `cam-${nextId++}`, useSpeedbooster: c.useSpeedbooster ?? false }));
    set((s) => ({
      venue: structuredClone(tmpl.venue),
      cameras: cams,
      selectedCameraId: cams[0]?.id ?? null,
      persons: [],
      walls: [],
      backgroundPlan: null,
      projectVersion: s.projectVersion + 1,
    }));
  },

  saveAsTemplate: (name, category) => {
    const { venue, cameras, customTemplates } = get();
    const tmpl: VenueTemplate = {
      id: `custom-${Date.now()}`,
      name,
      category,
      venue: { ...venue },
      cameras: cameras.map(({ id, ...rest }) => rest),
    };
    const updated = [...customTemplates, tmpl];
    set({ customTemplates: updated, libraryStorageFull: !saveCustomTemplates(updated) });
  },

  // ── Templates: built-in vs custom ──
  // Built-in templates live in src/data/templates.ts (read-only at runtime).
  // To let the user delete/rename/overwrite them as if they were editable, we
  // shadow them: a customTemplates entry with the same id replaces the built-in
  // in the dedup'd list, and a hiddenTemplateIds entry hides a built-in entirely
  // (used when the user deletes one that was never shadowed).
  updateTemplate: (id, updates) => {
    const { customTemplates } = get();
    if (customTemplates.some((t) => t.id === id)) {
      const updated = customTemplates.map((t) => (t.id === id ? { ...t, ...updates } : t));
      set({ customTemplates: updated, libraryStorageFull: !saveCustomTemplates(updated) });
      return;
    }
    // Editing a built-in for the first time — create a custom shadow with the
    // same id so future lookups (loadTemplate, overwriteTemplate, deleteTemplate)
    // find it in customTemplates.
    const original = TEMPLATES.find((t) => t.id === id);
    if (!original) return;
    const shadow: VenueTemplate = { ...original, ...updates };
    const updated = [...customTemplates, shadow];
    set({ customTemplates: updated, libraryStorageFull: !saveCustomTemplates(updated) });
  },

  overwriteTemplate: (id) => {
    const { venue, cameras, customTemplates } = get();
    const camerasStripped = cameras.map(({ id: _id, ...rest }) => rest);
    if (customTemplates.some((t) => t.id === id)) {
      const updated = customTemplates.map((t) =>
        t.id === id ? { ...t, venue: { ...venue }, cameras: camerasStripped } : t,
      );
      set({ customTemplates: updated, libraryStorageFull: !saveCustomTemplates(updated) });
      return;
    }
    // Overwriting a built-in for the first time — create a custom shadow.
    const original = TEMPLATES.find((t) => t.id === id);
    if (!original) return;
    const shadow: VenueTemplate = {
      ...original,
      venue: { ...venue },
      cameras: camerasStripped,
    };
    const updated = [...customTemplates, shadow];
    set({ customTemplates: updated, libraryStorageFull: !saveCustomTemplates(updated) });
  },

  deleteTemplate: (id) => {
    const { customTemplates, hiddenTemplateIds } = get();
    const wasCustom = customTemplates.some((t) => t.id === id);
    const updated = customTemplates.filter((t) => t.id !== id);
    const voll = wasCustom ? !saveCustomTemplates(updated) : false;

    const isStillBuiltIn = TEMPLATES.some((t) => t.id === id);
    // If the underlying id is also a built-in, hide it so it doesn't pop back
    // into the list when the custom shadow is removed.
    if (isStillBuiltIn && !hiddenTemplateIds.includes(id)) {
      const nextHidden = [...hiddenTemplateIds, id];
      const versteckenVoll = !saveHiddenTemplateIds(nextHidden);
      set({
        customTemplates: updated,
        hiddenTemplateIds: nextHidden,
        libraryStorageFull: voll || versteckenVoll,
      });
    } else {
      set({ customTemplates: updated, libraryStorageFull: voll });
    }
  },

  restoreBuiltInTemplates: () => {
    set({ hiddenTemplateIds: [], libraryStorageFull: !saveHiddenTemplateIds([]) });
  },

  clearAll: () => {
    nextId = 1;
    stageId = 1;
    personId = 1;
    set({ venue: defaultVenue, cameras: [], selectedCameraId: null, auswahl: leereAuswahl(), persons: [], walls: [], backgroundPlan: null, projectVersion: 1, lastSavedVersion: 0, savedRevision: 0, savedAt: null });
  },

  // ── Project versioning ──
  projectId: newProjectId(),
  projectVersion: 1,
  lastSavedVersion: 1, // #199 — ein frisches, leeres Projekt ist nicht „ungespeichert" (wie nach „Neu")
  savedRevision: 0,
  savedAt: null,
  autosaveStorageFull: false,
  hasUnsavedChanges: () => {
    const s = get();
    return s.projectVersion !== s.lastSavedVersion;
  },
  bumpVersion: () => set((s) => ({ projectVersion: s.projectVersion + 1 })),

  loadProject: async (file: File) => {
    const text = await file.text();
    const project: ProjectFile = JSON.parse(text);
    get().applyProjectFile(project);
  },

  // ── Neues Projekt (Datei-Menue, 2026-09-11) ──────────────────────────
  //
  // ES GEHT DURCH `applyProjectFile` UND NICHT AN IHM VORBEI. Eine eigene
  // Liste zurueckzusetzender Felder waere die zweite Rechnung: wer spaeter
  // ein Feld ins Projekt aufnimmt, traegt es in den Lade-Pfad ein und
  // vergisst den Neu-Pfad — und „Neues Projekt" liesse still einen Rest des
  // alten stehen. Ein leeres ProjectFile durch denselben Trichter hat dieses
  // Problem nicht.
  //
  // WAS ES NICHT ANFASST: Templates und Sprache. Die haengen an eigenen
  // localStorage-Schluesseln und ueberleben auch das OEFFNEN eines Projekts.
  // Shotlisten gehoeren seit #200 zum Projekt und gehen mit ihm.
  newProject: () => {
    get().applyProjectFile({
      formatVersion: 1,
      appVersion: APP_VERSION,
      projectVersion: 0,
      revision: 0,
      projectId: newProjectId(),
      savedAt: new Date().toISOString(),
      venue: defaultVenue,
      cameras: [],
      persons: [],
      walls: [],
      shotlists: [],
      backgroundPlan: null,
    });
  },

  projectEpoch: 0,

  applyProjectFile: (project: ProjectFile) => {
    if (project.formatVersion !== 1) {
      // KEIN Hook: der Store ist keine Komponente. Die Sprache steht in ihm
      // selbst, also wird sie hier gelesen — `translate` ist genau dafuer die
      // Lookup-Funktion ohne React.
      alert(translate(get().language, 'store.unsupportedFormat', 'Unsupported project file format.'));
      return;
    }
    // Ids der Datei BEHALTEN (#72). Frueher wurden Kamera-Ids neu vergeben und
    // die Zaehler auf 1 gesetzt, waehrend Personen/Buehnen/Waende ihre alten Ids
    // behielten — der naechste "Hinzufuegen"-Klick vergab dann eine Id, die es
    // schon gab, und beide Objekte hingen am selben Datensatz. Ausserdem
    // verlieren neu vergebene Kamera-Ids die Zuordnung von Shots, Takes und
    // Presets. Stattdessen: Dubletten innerhalb der Datei reparieren und die
    // Zaehler hinter die hoechste vergebene Nummer setzen.
    // #269 — Gruppen sind optional; Dateien ohne sie laden wie bisher, eine
    // Gruppe mit nur einem Mitglied faellt weg.
    const loadedPersons = gruppenBereinigen(project.persons.map((p) => ({
      ...p,
      objectType: p.objectType ?? 'person',
      width: p.width ?? 0.5,
      ...normaliseRole(p),
    })));
    // #198 — Dateien vor der Standardhoehe tragen an jeder Wand eine Hoehe.
    const wandHoehen = migrateWallHeights(project.walls ?? [], project.venue?.defaultWallHeightM);
    const loadedWalls = wandHoehen.walls;
    const loadedStages = project.venue?.stages ?? [];

    // Zaehler zuerst hochsetzen, damit die Reparatur unten garantiert freie
    // Nummern zieht. `nextId` bedient Kameras UND Waende.
    nextId = maxIdSuffix([
      ...project.cameras.map((c) => c.id),
      ...loadedWalls.map((w) => w.id),
    ]) + 1;
    personId = maxIdSuffix(loadedPersons.map((p) => p.id)) + 1;
    stageId = maxIdSuffix(loadedStages.map((st) => st.id)) + 1;

    const camerasFixed = dedupeIds(
      project.cameras.map((c) => ({
        ...c,
        useSpeedbooster: c.useSpeedbooster ?? false,
        mountType: c.mountType ?? 'tripod',
        // Bedarfe 59/60/61 — Rigging, Comms und Kit normalisieren. Ein
        // unbekannter Zugangs-Wert und eine Traglast, die keine Zahl ist,
        // fliegen hier raus: beide stuenden sonst auf einem Blatt, nach dem
        // sich jemand auf ein Podest stellt. Leere Bloecke werden ganz
        // weggelassen, statt als `{}` in jeder Projektdatei zu liegen.
        ...normaliseCardExtras(c),
        // Bedarf 58 — der Deckungsauftrag. Eine unlesbare Stufe fliegt ganz
        // raus; eine Motiv-Kennung ohne Motiv BLEIBT, weil sie ein Befund ist
        // und kein Ladefehler.
        ...normaliseCoverage(c),
        // Bedarf 63 — der Bildzustand. Ein leerer Block faellt weg; ein
        // `savedWith` ohne brauchbare Werte ebenso, weil eine halbe
        // Abgleich-Angabe eine Pruefung vortaeuschte, die nicht stattfand.
        ...normalisePaint(c),
        // Bedarf 48 — der Fernsteuerweg. Ein unbekannter Wert fliegt raus
        // statt durchzurutschen: `shadingVerdict` schlaege sonst in einer
        // Tabelle nach, die ihn nicht kennt, und die Karte behauptete eine
        // Kann-Liste aus `undefined`.
        ...normaliseControlPath(c),
        ...normaliseControlRoute(c),
        ...normaliseFrameMask(c),
        // Auto-Regie: unbekannte Bedienung faellt weg, dann gilt die abgeleitete.
        ...normaliseCameraRegie(c),
        lensAdapterId: getLensAdapter(c.lensAdapterId)?.id,
        // Bedarf 47 — die Abgleich-Gruppe. Ein leerer Name faellt weg statt
        // als `''` eine Gruppe zu bilden, in der jede Position ohne Gruppe
        // laege — und die dann reihenweise „nicht abgleichbar" meldete.
        ...normaliseMatchGroup(c),
      })),
      () => uid(),
    );
    const personsFixed = dedupeIds(loadedPersons, personUid);
    const wallsFixed = dedupeIds(loadedWalls, () => uid('wall'));
    const stagesFixed = dedupeIds(loadedStages, stageUid);
    const cameras = camerasFixed.items;
    // #200 — Shotlisten reisen mit dem Projekt. Eine Datei von vor #200 hat
    // das Feld nicht; sie bekommt die alten globalen Listen, die zu ihren
    // Kameras passen.
    const shotlists = Array.isArray(project.shotlists)
      ? normaliseShotlists(project.shotlists)
      : adoptLegacyShotlists(new Set(cameras.map((c) => c.id)));

    // cable-planner#917 — die mitgebrachten eigenen Kameras/Optiken. Nur
    // geschrieben, wenn etwas hinzukam: sonst setzte jedes Oeffnen die
    // Speicher-voll-Meldung der Bibliothek zurueck, ohne geschrieben zu haben.
    const bibliothek = mergeProjectLibrary(
      { customCameras: get().customCameras, customLenses: get().customLenses },
      project,
    );
    // Mitgebrachte Eintraege der Geraetebibliothek: nur Lueckenfueller, der
    // Cache bleibt, wie er ist. Jede Datei ersetzt die der vorigen.
    const mitgebracht = readCarriedLibrary(project);
    setProjectLibraryEntries(mitgebracht);
    let bibliothekVoll = get().libraryStorageFull;
    if (bibliothek.addedCameras > 0 || bibliothek.addedLenses > 0) {
      const kamerasOk = bibliothek.addedCameras === 0 || saveCustomCamerasStorage(bibliothek.customCameras);
      const optikenOk = bibliothek.addedLenses === 0 || saveCustomLensesStorage(bibliothek.customLenses);
      bibliothekVoll = !(kamerasOk && optikenOk);
    }

    let bgPlan = project.backgroundPlan;
    if (bgPlan && 'scale' in bgPlan && !('scaleX' in bgPlan)) {
      const legacy = bgPlan as BackgroundPlan & { scale?: number };
      const s = legacy.scale ?? 1;
      const { scale: _, ...rest } = legacy;
      bgPlan = { ...rest, scaleX: s, scaleY: s };
    }
    set({
      venue: { ...venueAusDatei(project.venue, stagesFixed.items), defaultWallHeightM: wandHoehen.defaultWallHeightM },
      cameras,
      persons: personsFixed.items,
      backgroundPlan: bgPlan,
      selectedCameraId: cameras[0]?.id ?? null,
      walls: wallsFixed.items,
      shotlists,
      activeShotlistId: shotlists[0]?.id ?? null,
      currentShotId: null,
      projectVersion: project.projectVersion,
      lastSavedVersion: project.projectVersion,
      savedRevision: Number.isInteger(project.revision) && project.revision! > 0 ? project.revision! : 0,
      savedAt: project.revision === 0 ? null : project.savedAt ?? null,
      projectEpoch: get().projectEpoch + 1,
      auswahl: leereAuswahl(),
      // Der Blickpunkt gehoert zur vorigen Halle; das neue Projekt beginnt
      // in seinem fixierten Ausschnitt oder der Startansicht.
      blick3d: BLICK3D_START,
      // Eine Datei ohne Id (vor cable-planner#908 gespeichert) bekommt hier
      // ihre — und behaelt sie ab dem naechsten Speichern.
      projectId: isProjectId(project.projectId) ? project.projectId : legacyProjectId(project),
      // ADR-005 — was die Datei an fremden Domaenen mitbringt, kommt zurueck in
      // den Store, damit der naechste .avplan-Export es wieder mitgibt. Eine
      // Datei ohne sie setzt zurueck: sonst leckten die Domaenen des zuletzt
      // geoeffneten Projekts in das naechste.
      avForeign: project.avForeign ?? {},
      // Wie avForeign: eine Datei ohne das Feld setzt zurueck, sonst leckten
      // die Buehnen-Hoehen des zuletzt geoeffneten Projekts ins naechste.
      stageForeign: project.stageForeign ?? {},
      floorPlanForeign: project.floorPlanForeign ?? {},
      wallForeign: project.wallForeign ?? {},
      personForeign: project.personForeign ?? {},
      // ADR-005, Regel 3 — die Reparatur wird gesagt.
      //
      // `dedupeIds` vergibt fuer jede doppelte Id eine frische. Das ist richtig
      // (siehe idRepair), aber nicht folgenlos: der Modulkopf dort haelt fest,
      // dass Shots, Takes und Presets an `VenueCamera.id` haengen und der
      // Fokus-Lock an `ReferencePerson.id`. Bekommt die ZWEITE Kamera einer
      // doppelten Id eine neue, zeigen deren Shots ab jetzt auf die erste.
      //
      // `DedupeResult.repaired` zaehlt genau das — und wurde bisher von keiner
      // Zeile ausserhalb der Tests gelesen. Der Zaehler war da, die Meldung
      // fehlte. Als Kanal, nicht als Dialog: ein Store kennt kein `alert`
      // (das gibt es im Test- und Server-Kontext nicht) und keine Sprache.
      lastIdRepair:
        camerasFixed.repaired + personsFixed.repaired +
          wallsFixed.repaired + stagesFixed.repaired || null,
      customCameras: bibliothek.customCameras,
      customLenses: bibliothek.customLenses,
      libraryStorageFull: bibliothekVoll,
      lastLibraryMerge:
        bibliothek.conflicts.length > 0 || bibliothek.invalid + mitgebracht.invalid > 0
          ? { conflicts: bibliothek.conflicts, invalid: bibliothek.invalid + mitgebracht.invalid }
          : null,
    });

  },

  importVenueExchange: (ex) => {
    // ADR-005, Regel 2 — die Projektion ist fuer Existenz und Geometrie
    // kanonisch, traegt aber MultiCams Wand-Muster nicht. Ohne die
    // Zusammenfuehrung loeschte jeder Venue-Import sie.
    const r = mergeOwnVenueDims(
      mergeOwnPersonFields(
        mergeOwnWallFields(fromVenueExchange(ex), { walls: get().walls }),
        { persons: get().persons },
      ),
      { widthM: get().venue.widthM, heightM: get().venue.heightM },
    );
    // Wie beim Laden eines Plans (#72): der Austausch bringt fremde Ids mit,
    // die Zaehler muessen dahinter stehen, sonst kollidiert das naechste neue
    // Objekt mit einem importierten.
    nextId = Math.max(nextId, maxIdSuffix(r.walls.map((w) => w.id)) + 1);
    personId = Math.max(personId, maxIdSuffix(r.persons.map((p) => p.id)) + 1);
    stageId = Math.max(stageId, maxIdSuffix((r.venue.stages ?? []).map((st) => st.id)) + 1);
    // #198 — der Austausch kennt nur absolute Hoehen; Wände auf der
    // Standardhoehe des Projekts folgen ihr danach weiter.
    const standard = defaultWallHeight(get().venue);
    const importWalls = migrateWallHeights(r.walls, standard).walls;
    set((s) => ({
      // Die Regie-Zonen kennt der Austausch nicht; sie bleiben wie die Kameras.
      venue: { ...r.venue, defaultWallHeightM: standard, directorZones: s.venue.directorZones },
      persons: r.persons,
      walls: importWalls,
      backgroundPlan: r.backgroundPlan,
      stageForeign: r.stageForeign,
      floorPlanForeign: r.floorPlanForeign,
      wallForeign: r.wallForeign,
      personForeign: r.personForeign,
      projectVersion: s.projectVersion + 1,
    }));
  },

  avForeign: {},
  stageForeign: {},
  floorPlanForeign: {},
  wallForeign: {},
  personForeign: {},
  lastIdRepair: null,
  dismissIdRepair: () => set({ lastIdRepair: null }),
  lastLibraryMerge: null,
  dismissLibraryMerge: () => set({ lastLibraryMerge: null }),
  blick3d: BLICK3D_START,
  merkeBlick3D: (patch) => set((s) => ({ blick3d: { ...s.blick3d, ...patch } })),
  fixiereAnsicht3D: (modus, ansicht) => set((s) => ({
    venue: { ...s.venue, views3d: mitFixierung(s.venue.views3d, modus, ansicht) },
    projectVersion: s.projectVersion + 1,
  })),
  setLichtplan: (lighting) => set((s) => ({ avForeign: { ...s.avForeign, lighting }, showForeign: true })),
  importAvPlan: (avplan) => {
    const slot = avplan.domains.cameras as AvPlanCamerasSlot | undefined;
    if (slot) {
      // Die Kamera-Liste im Slot ist ABGELEITET und wird bei jedem Export
      // neu erzeugt. Sie gehoert nicht ins Projekt: mitgeschleppt, stuende
      // beim naechsten Speichern eine Liste im .mcplan, die schon beim
      // naechsten Verschieben einer Kamera nicht mehr stimmt.
      const { cameraList: _abgeleitet, ...projekt } = slot;
      get().applyProjectFile(projekt);
    }
    // Geteilten Raum kanonisch aus der .avplan ueberlagern.
    get().importVenueExchange({
      kind: 'venue-exchange', formatVersion: 1, app: avplan.app,
      appVersion: avplan.appVersion, exportedAt: avplan.exportedAt, venue: avplan.venue,
    });
    // ADR-005 — auch die Slots mitnehmen, die dieses Format gar nicht
    // benennt. Vorher endeten sie hier: die Datei wurde angenommen, der
    // fremde Inhalt war weg.
    set({
      avForeign: {
        lighting: avplan.domains.lighting,
        cabling: avplan.domains.cabling,
        unknownDomains: pickUnknownDomains(avplan),
      },
    });
  },
});

export const useStore = create<AppState>()(storeInit);

// #199 — „ungespeichert" haengt an `projectVersion`. Rueckgaengig/
// Wiederherstellen und jede Aktion, die das Hochzaehlen vergisst, aenderten
// das Projekt, ohne dass es danach als ungespeichert galt: Speichern,
// Strg+Z, Schliessen — weg. Dieses Netz zaehlt fuer sie mit. Oeffnen und Neu
// (`projectEpoch`) setzen die Version bewusst selbst und bleiben aussen vor.
useStore.subscribe((s, prev) => {
  if (s.projectEpoch !== prev.projectEpoch || s.projectVersion !== prev.projectVersion) return;
  if (HISTORY_KEYS.some((k) => s[k] !== prev[k])) useStore.setState({ projectVersion: s.projectVersion + 1 });
});

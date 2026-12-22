// ───────────────────────────────────────────────────────────────────────────
// `avplan-regie` v1 — die Szene fuer die Auto-Regie der LZ Camera Bridge.
//
// Die Kamera-Liste (`camera-list`) sagt, welche Kamera wo steht. Eine Regie
// braucht mehr: wer auf der Buehne was macht, wohin er schaut, wer die Kamera
// bedient, wie weit ihr Rig faehrt, welche Bereiche tabu sind. Diese Datei
// ergaenzt die Liste und wird ueber die Kamera-Id zugeordnet.
//
// Koordinaten wie im Plan: Meter, x von links, y von oben, z ab Boden;
// Richtungen in Grad, 0 = +x, 90 = +y.
//
// REGEL: Was der Plan nicht weiss, fehlt. Ein Vorgabewert, der wie eine
// Messung aussieht, waere schlimmer als eine Luecke. Deshalb steht hier z. B.
// kein `minFocusM` (der Katalog fuehrt keine Naheinstellgrenze) und kein
// `signals` (das weiss der Cable Planner).
//
// Gerechnet wird hier nichts neu: Sensor, Extender, Fahrweg und Bodenhoehe
// kommen aus denselben Funktionen wie Anzeige und Vorschau.
// Vertrag: __tests__/regieContract.test.ts.
// ───────────────────────────────────────────────────────────────────────────
import { getEffectiveSensor } from '../data/cameras';
import type {
  Camera, CameraDrive, CameraMountType, DirectorZoneKind, Lens, ReferencePerson, Stage, StageObjectType, SubjectRole, Venue, VenueCamera,
} from '../types';
import { effectiveCameraPos } from './camera';
import { wegBereinigt } from './personWeg';
import { driveOf } from './regieDaten';
import { rigLimits } from './rigLimits';
import { isOnStage, stageTopZ } from './stageBody';
import { pathPolyline, rigToPlan } from './travelPath';

export const REGIE_SCENE_KIND = 'avplan-regie';
export const REGIE_SCENE_VERSION = 1;

export type SubjectKind = SubjectRole | 'lectern' | 'table' | 'screen' | 'audience' | 'object';

export interface ScenePoint {
  x: number;
  y: number;
}
export interface SceneEnvelope {
  zMin?: number;
  zMax?: number;
  path?: ScenePoint[];
  armM?: number;
}
export interface SceneCamera {
  id: string; // wie in camera-list
  label: string;
  mount?: CameraMountType;
  drive?: CameraDrive;
  operator?: string;
  wireless?: boolean;
  x?: number;
  y?: number;
  z?: number;
  pan?: number;
  tilt?: number;
  focalMinMm?: number; // Extender eingerechnet
  focalMaxMm?: number;
  sensorWidthMm?: number; // aktive Breite nach Crop, Konverter und Entzerrung
  minFocusM?: number;
  envelope?: SceneEnvelope;
  bridgeNumber?: number; // Kameranummer der Bridge, nur wenn eingetragen
  headZero?: number; // Raumrichtung bei Kopf-Pan 0, nur wenn eine eigene Rig-Richtung eingetragen ist
}
export interface SceneSubject {
  id: string;
  label: string;
  kind: SubjectKind;
  x: number;
  y: number;
  floorZ?: number;
  heightM?: number;
  widthM?: number;
  facingDeg?: number;
  mobile?: boolean;
  weight?: number;
}
export interface SceneStage {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  elevationM?: number;
}
export interface SceneZone {
  id: string;
  label: string;
  kind: DirectorZoneKind;
  polygon: ScenePoint[];
  dwellS?: number;
  cueId?: string;
}
export interface RegieSceneFile {
  kind: typeof REGIE_SCENE_KIND;
  formatVersion: typeof REGIE_SCENE_VERSION;
  app: string;
  appVersion: string;
  exportedAt: string;
  projectId?: string;
  cameras?: SceneCamera[];
  subjects?: SceneSubject[];
  stages?: SceneStage[];
  zones?: SceneZone[];
}

const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined);
/** Endliche Zahl auf Millimeter bzw. Tausendstelgrad; sonst nichts. */
const zahl = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1000) / 1000 + 0 : undefined;
const positiv = (v: unknown): number | undefined => {
  const n = zahl(v);
  return n !== undefined && n > 0 ? n : undefined;
};
const grad = (v: unknown): number | undefined => {
  const n = zahl(v);
  return n === undefined ? undefined : zahl(((n % 360) + 360) % 360);
};
function nurBekannt<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

/** Rigs, deren Hoehe man waehrend der Show faehrt. Ein Stativ oder Fernkopf wird
 *  dafuer umgebaut — sein Bereich waere der Regie als Fahrt verkauft. */
const FAEHRT_HOEHE = new Set<CameraMountType>([
  'pedestal', 'jib', 'technocrane', 'dolly', 'cablecam', 'drone', 'scissorlift', 'gimbal', 'handheld', 'steadicam',
]);
/** Rigs, deren Strecke im Plan immer eine gelegte ist. Bei allen anderen
 *  (Drohne, Steadicam, Fahrzeug …) ist die Vorgabe nur eine Reichweite. */
const HAT_STRECKE = new Set<CameraMountType>(['dolly', 'slider', 'jib', 'technocrane']);
const BOGEN_SCHRITTE = 8;
/** Bei diesen Rigs ist `rigRotation` die Richtung von Schiene, Seil oder Chassis, nicht die des Kopfs. */
const RIG_RICHTUNG_IST_WEG = new Set<CameraMountType>(['dolly', 'slider', 'jib', 'technocrane', 'cablecam']);

function reichweite(cam: VenueCamera): SceneEnvelope | undefined {
  if (!cam.mountType) return undefined;
  const l = rigLimits(cam);
  const geplant = HAT_STRECKE.has(l.type) || l.trackIsCustom || !!l.rig || !!cam.travelShape;
  const path = geplant ? pathPolyline(l, BOGEN_SCHRITTE).map((p) => {
    const q = rigToPlan(cam, p);
    return { x: Math.round(q.x * 100) / 100 + 0, y: Math.round(q.y * 100) / 100 + 0 };
  }) : [];
  const hoehe = FAEHRT_HOEHE.has(l.type);
  const e = nurBekannt<SceneEnvelope>({
    zMin: hoehe ? zahl(l.minHeightM) : undefined,
    zMax: hoehe ? zahl(l.maxHeightM) : undefined,
    path: path.length > 1 ? path : undefined,
    armM: positiv(l.armLengthM) ?? (l.pathShape === 'swing' ? positiv(cam.travelRadiusM) : undefined),
  });
  return Object.keys(e).length > 0 ? e : undefined;
}

function kamera(c: VenueCamera, def: Camera | undefined, lens: Lens | undefined): SceneCamera {
  // Der Kopf, nicht die Parkposition: so zeigen es Plan und Vorschau.
  const pos = effectiveCameraPos(c);
  const ext = positiv(c.extenderActive) ?? 1;
  const sensor = def && lens
    ? getEffectiveSensor(def, lens, c.useSpeedbooster, c.sensorModeIndex, c.activeMount, c.lensAdapterId)
    : undefined;
  // Ohne Rig und ohne bekannten Body gibt es nichts abzuleiten.
  const drive = c.drive ?? (c.mountType || def ? driveOf(c, def?.type) : undefined);
  return nurBekannt<SceneCamera>({
    id: c.id,
    label: text(c.label) ?? c.id,
    mount: c.mountType,
    drive,
    operator: text(c.crew?.bediener),
    wireless: c.wireless ? true : undefined,
    x: zahl(pos.x), y: zahl(pos.y), z: zahl(c.z),
    pan: zahl(c.pan), tilt: zahl(c.tilt),
    focalMinMm: lens ? positiv(lens.focalLengthMin * ext) : undefined,
    focalMaxMm: lens ? positiv(lens.focalLengthMax * ext) : undefined,
    // Wie `computeFov`: die entzerrte Breite traegt den horizontalen Bildwinkel.
    sensorWidthMm: sensor ? positiv(sensor.widthMm * (lens?.squeeze ?? 1)) : undefined,
    envelope: reichweite(c),
    // Nur das eingetragene Feld: aus Namen und Reihenfolge raet die Bridge selbst.
    bridgeNumber: positiv(c.bridgeCameraNumber),
    headZero: drive === 'remote' && !(c.mountType && RIG_RICHTUNG_IST_WEG.has(c.mountType)) ? zahl(c.rigRotation) : undefined,
  });
}

const ART: Record<StageObjectType, SubjectKind | null> = {
  person: 'person',
  'sitting-person': 'person',
  'person-guitar': 'guitar',
  // Im Plan ein Mensch, der am Mikrofon singt (utils/personGestalt).
  'mic-stand': 'singer',
  drums: 'drums',
  keys: 'keys',
  lectern: 'lectern',
  table: 'table',
  flipchart: 'object',
  pinboard: 'object',
  schneetiger: 'object',
  custom: 'object',
  // Ein leerer Stuhl ist kein Motiv; wer darauf sitzt, steht selbst in der Liste.
  chair: null,
};

/** Bodenhoehe unter (x, y); nichts, wenn dort eine Buehne ohne Hoehenangabe liegt. */
function boden(stages: Stage[], x: number, y: number): number | undefined {
  const darunter = stages.filter((s) => isOnStage(s, x, y));
  if (darunter.some((s) => s.elevationM === undefined)) return undefined;
  return zahl(darunter.reduce((z, s) => Math.max(z, stageTopZ(s)), 0));
}

function motiv(p: ReferencePerson, stages: Stage[]): SceneSubject | null {
  const kind = p.role ?? ART[p.objectType] ?? null;
  const x = zahl(p.x);
  const y = zahl(p.y);
  if (!kind || x === undefined || y === undefined) return null;
  return nurBekannt<SceneSubject>({
    id: p.id,
    label: text(p.label) ?? p.id,
    kind,
    x, y,
    floorZ: boden(stages, x, y),
    heightM: positiv(p.height),
    widthM: positiv(p.width),
    facingDeg: grad(p.facingDeg),
    mobile: wegBereinigt(p.weg).length > 1 ? true : undefined,
  });
}

/** Name wie eingetragen, sonst die Art, bei mehreren durchnummeriert — eine Id sagt an der Regie niemandem etwas. */
const name = (label: string | undefined, ersatz: string, i: number, n: number) => text(label) ?? (n > 1 ? `${ersatz} ${i + 1}` : ersatz);
const ZONEN_NAME: Record<DirectorZoneKind, string> = { trigger: 'Trigger zone', noShow: 'Never show', keepOut: 'No rigs' };

/** Publikumsflaechen und Videowaende sind Motive wie die Menschen auf der Buehne. */
function flaechen(venue: Venue): SceneSubject[] {
  const blocks = venue.seatingBlocks ?? [];
  const walls = venue.videoWalls ?? [];
  return [
    ...blocks.map((b, i) => nurBekannt<SceneSubject>({
      id: b.id, label: name(b.label, 'Audience', i, blocks.length), kind: 'audience',
      x: zahl(b.x) ?? 0, y: zahl(b.y) ?? 0,
      floorZ: zahl(b.baseHeightM),
      widthM: positiv(b.width),
      facingDeg: grad((b.rotationDeg ?? 0) - 90),
    })),
    ...walls.map((w, i) => nurBekannt<SceneSubject>({
      id: w.id, label: name(w.label, 'Screen', i, walls.length), kind: 'screen',
      x: zahl(w.x) ?? 0, y: zahl(w.y) ?? 0,
      // Die Unterkante: dort beginnt das Bild.
      floorZ: zahl(w.bottomM),
      heightM: positiv(w.heightM),
      widthM: positiv(w.widthM),
      facingDeg: grad((w.rotationDeg ?? 0) + 90),
    })),
  ];
}

export interface RegieSource {
  cameras: VenueCamera[];
  persons: ReferencePerson[];
  venue: Venue;
}

/**
 * Der Plan als Szene. Die vier Abschnitte stehen immer da, auch leer: der
 * Planer kennt sie vollstaendig, und nach dem Loeschen der letzten Zone soll
 * drueben keine alte stehen bleiben.
 */
export function toRegieScene(
  src: RegieSource,
  resolveCamera: (cameraId: string) => Camera | undefined,
  resolveLens: (lensId: string) => Lens | undefined,
  meta: { appVersion: string; exportedAt: string; projectId?: string },
): RegieSceneFile {
  const { venue } = src;
  return nurBekannt<RegieSceneFile>({
    kind: REGIE_SCENE_KIND,
    formatVersion: REGIE_SCENE_VERSION,
    app: 'multicam-planner',
    appVersion: meta.appVersion,
    exportedAt: meta.exportedAt,
    projectId: text(meta.projectId),
    cameras: src.cameras.map((c) => kamera(c, resolveCamera(c.cameraId), resolveLens(c.lensId))),
    subjects: [
      ...src.persons.map((p) => motiv(p, venue.stages)).filter((s): s is SceneSubject => s !== null),
      ...flaechen(venue),
    ],
    stages: venue.stages.map((s) => nurBekannt<SceneStage>({
      id: s.id,
      label: text(s.label) ?? s.id,
      x: zahl(Math.min(s.x, s.x + s.width)) ?? 0,
      y: zahl(Math.min(s.y, s.y + s.height)) ?? 0,
      w: zahl(Math.abs(s.width)) ?? 0,
      h: zahl(Math.abs(s.height)) ?? 0,
      elevationM: zahl(s.elevationM),
    })),
    zones: (venue.directorZones ?? []).map((z, i, alle) => ({
      id: z.id,
      label: name(z.label, ZONEN_NAME[z.kind], i, alle.length),
      kind: z.kind,
      polygon: [[0, 0], [1, 0], [1, 1], [0, 1]].map(([fx, fy]) => ({ x: zahl(z.x + fx * z.width) ?? 0, y: zahl(z.y + fy * z.height) ?? 0 })),
    })),
  });
}

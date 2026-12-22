// ───────────────────────────────────────────────────────────────────────────
// Drift-Guard fuer `avplan-regie` v1 — die Szene, die der Planer an die
// Auto-Regie der LZ Camera Bridge gibt. Muster wie cameraListContract.test.ts:
// Feldnamen und erlaubte Werte sind eingefroren.
//
// !!! Wer das Format bewusst aendert: REGIE_SCENE_VERSION erhoehen, den
//     Leser nachziehen, die Listen hier und die Beispieldatei anpassen.
// ───────────────────────────────────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import src from '../utils/regieExport.ts?raw';
import beispielText from './fixtures/avplan-regie-v1.example.json?raw';
import { interfaceKeys } from './support/interfaceKeys';
import { REGIE_BEISPIEL } from './support/regieBeispiel';
import { getCameraById, getEffectiveSensor } from '../data/cameras';
import { getLensById } from '../data/lenses';
import { computeFov, horizontalFov } from '../utils/fov';
import { REGIE_SCENE_KIND, REGIE_SCENE_VERSION, toRegieScene, type RegieSource } from '../utils/regieExport';
import { applyUpdates } from '../utils/bridgeLive';
import { DRIVES, SUBJECT_ROLES, ZONE_KINDS } from '../utils/regieDaten';
import { MOUNT_TYPE_LABELS } from '../types';

const CONTRACT = {
  kind: 'avplan-regie',
  version: 1,
  fileKeys: ['app', 'appVersion', 'cameras', 'exportedAt', 'formatVersion', 'kind', 'projectId', 'stages', 'subjects', 'zones'],
  cameraKeys: ['bridgeNumber', 'drive', 'envelope', 'focalMaxMm', 'focalMinMm', 'headZero', 'id', 'label', 'minFocusM', 'mount', 'operator', 'pan', 'sensorWidthMm', 'tilt', 'wireless', 'x', 'y', 'z'],
  envelopeKeys: ['armM', 'path', 'zMax', 'zMin'],
  subjectKeys: ['facingDeg', 'floorZ', 'heightM', 'id', 'kind', 'label', 'mobile', 'weight', 'widthM', 'x', 'y'],
  stageKeys: ['elevationM', 'h', 'id', 'label', 'w', 'x', 'y'],
  zoneKeys: ['cueId', 'dwellS', 'id', 'kind', 'label', 'polygon'],
  mounts: ['tripod', 'hihat', 'pedestal', 'jib', 'technocrane', 'dolly', 'slider', 'cablecam', 'drone', 'scissorlift', 'remotehead', 'carmount', 'rickshaw', 'gimbal', 'handheld', 'steadicam', 'fixed'],
  drives: ['remote', 'operator', 'static'],
  subjectKinds: ['person', 'singer', 'speaker', 'choir', 'band', 'drums', 'keys', 'guitar', 'bass', 'strings', 'brass', 'woodwind', 'percussion', 'conductor', 'dj', 'lectern', 'table', 'screen', 'audience', 'object'],
  zoneKinds: ['trigger', 'noShow', 'keepOut'],
} as const;

const meta = { appVersion: '4.17.0', exportedAt: '2026-12-22T12:00:00.000Z' };
const szene = (q: RegieSource & { projectId?: string }) =>
  toRegieScene(q, (id) => getCameraById(id, []), (id) => getLensById(id, []), { ...meta, projectId: q.projectId });
const S = szene(REGIE_BEISPIEL);
const kam = (id: string) => S.cameras!.find((c) => c.id === id)!;
const motiv = (id: string) => S.subjects!.find((x) => x.id === id);

describe('avplan-regie Wire-Contract (Drift-Guard)', () => {
  it('Kennung, Version und Feldnamen sind eingefroren', () => {
    expect(REGIE_SCENE_KIND).toBe(CONTRACT.kind);
    expect(REGIE_SCENE_VERSION).toBe(CONTRACT.version);
    expect(interfaceKeys(src, 'RegieSceneFile')).toEqual(CONTRACT.fileKeys);
    expect(interfaceKeys(src, 'SceneCamera')).toEqual(CONTRACT.cameraKeys);
    expect(interfaceKeys(src, 'SceneEnvelope')).toEqual(CONTRACT.envelopeKeys);
    expect(interfaceKeys(src, 'SceneSubject')).toEqual(CONTRACT.subjectKeys);
    expect(interfaceKeys(src, 'SceneStage')).toEqual(CONTRACT.stageKeys);
    expect(interfaceKeys(src, 'SceneZone')).toEqual(CONTRACT.zoneKeys);
  });

  it('jeder Wert, den der Planer schreiben kann, steht im Vertrag', () => {
    expect(Object.keys(MOUNT_TYPE_LABELS).sort()).toEqual([...CONTRACT.mounts].sort());
    expect([...DRIVES].sort()).toEqual([...CONTRACT.drives].sort());
    expect([...ZONE_KINDS].sort()).toEqual([...CONTRACT.zoneKinds].sort());
    for (const r of SUBJECT_ROLES) expect(CONTRACT.subjectKinds).toContain(r);
    for (const x of S.subjects!) expect(CONTRACT.subjectKinds).toContain(x.kind);
  });

  it('die Beispieldatei ist genau das, was der Exporter schreibt', () => {
    expect(JSON.parse(beispielText)).toEqual(JSON.parse(JSON.stringify(S)));
  });

  it('kein Feld steht mit undefined, null oder NaN in der Datei', () => {
    const pruefe = (v: unknown): void => {
      expect(v).not.toBeUndefined();
      expect(v).not.toBeNull();
      if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
      if (typeof v === 'object') Object.values(v as object).forEach(pruefe);
    };
    pruefe(S);
  });
});

describe('Kameras', () => {
  it('Bedienung: eigene Angabe vor Ableitung', () => {
    expect(Object.fromEntries(S.cameras!.map((c) => [c.id, c.drive]))).toEqual({
      'cam-1': 'operator', // Stativ
      'cam-2': 'remote', // PTZ-Body, starr montiert
      'cam-3': 'operator',
      'cam-4': 'operator',
      'cam-5': 'operator',
      'cam-6': 'remote', // von Hand gesetzt
      'cam-7': 'static', // starr, kein PTZ
    });
  });

  it('Brennweite und Sensor ergeben den Bildwinkel der Anzeige, auch mit Extender und Anamorphot', () => {
    const c = REGIE_BEISPIEL.cameras[0];
    const def = getCameraById(c.cameraId, [])!;
    for (const lens of [getLensById(c.lensId, [])!, { ...getLensById(c.lensId, [])!, squeeze: 1.8 }]) {
      const k = toRegieScene({ ...REGIE_BEISPIEL, cameras: [c] }, () => def, () => lens, meta).cameras![0];
      const sensor = getEffectiveSensor(def, lens, c.useSpeedbooster, c.sensorModeIndex, c.activeMount, c.lensAdapterId);
      expect(c.extenderActive).toBe(2);
      expect(horizontalFov(k.sensorWidthMm!, k.focalMinMm!)).toBeCloseTo(computeFov(sensor, lens.focalLengthMin, 1, 2, lens.squeeze ?? 1).horizontalDeg, 2);
      expect(horizontalFov(k.sensorWidthMm!, k.focalMaxMm!)).toBeCloseTo(computeFov(sensor, lens.focalLengthMax, 1, 2, lens.squeeze ?? 1).horizontalDeg, 2);
    }
  });

  it('Unbekanntes fehlt: Body, Objektiv, Naheinstellgrenze', () => {
    for (const feld of ['focalMinMm', 'focalMaxMm', 'sensorWidthMm', 'envelope', 'operator', 'wireless']) expect(kam('cam-7')).not.toHaveProperty(feld);
    for (const c of S.cameras!) expect(c).not.toHaveProperty('minFocusM');
  });

  it('Reichweite nur, wo das Rig waehrend der Show faehrt', () => {
    expect(kam('cam-1').envelope).toBeUndefined(); // Stativ
    expect(kam('cam-6').envelope).toEqual({ zMin: 0.6, zMax: 1.8 }); // Pumpe
    expect(kam('cam-5').envelope).toEqual({ zMin: 1, zMax: 1.9 }); // Hand: kein erfundener Weg
    expect(kam('cam-3').envelope!.path).toEqual([{ x: 6, y: 9 }, { x: 14, y: 9 }]);
    const jib = kam('cam-4').envelope!;
    expect(jib.armM).toBe(5);
    expect(jib.path).toHaveLength(9);
    // Die Parkposition liegt in der Mitte des Schwenks.
    expect(jib.path![4]).toEqual({ x: 17, y: 10 });
  });

  it('die Position ist der Kopf auf der Schiene, wie im Plan', () => {
    expect(kam('cam-3')).toMatchObject({ x: 12, y: 9 });
  });

  it('Bridge-Nummer nur, wenn sie eingetragen ist', () => {
    const nr = (over: object) => szene({ ...REGIE_BEISPIEL, cameras: [{ ...REGIE_BEISPIEL.cameras[0], ...over }] }).cameras![0].bridgeNumber;
    expect(nr({})).toBeUndefined(); // „CAM 1“ bleibt ein Name
    expect(nr({ bridgeCameraNumber: 5 })).toBe(5);
  });

  it('Nullrichtung: nur bei Fernkoepfen mit eigener Rig-Richtung, nie die einer Schiene', () => {
    const k = (over: object) => szene({ ...REGIE_BEISPIEL, cameras: [{ ...REGIE_BEISPIEL.cameras[1], ...over }] }).cameras![0];
    expect(k({})).not.toHaveProperty('headZero');
    expect(k({ rigRotation: -90 })).toMatchObject({ headZero: -90, pan: -30 }); // die geplante Ansicht bleibt
    expect(k({ rigRotation: 0, mountType: 'dolly', drive: 'remote' })).not.toHaveProperty('headZero');
    expect(k({ rigRotation: 0, drive: 'operator' })).not.toHaveProperty('headZero');
  });

  it('nach „Apply“ zeigt der Kopf weiter auf dieselbe Nullrichtung', () => {
    const c = REGIE_BEISPIEL.cameras[1], live = { pose: { pan: 40, tilt: -10 } };
    const danach = { ...c, ...applyUpdates(c, live) };
    expect(danach).toMatchObject({ pan: 10, rigRotation: -30 });
    expect(szene({ ...REGIE_BEISPIEL, cameras: [danach] }).cameras![0]).toMatchObject({ headZero: -30, pan: 10 });
    // Zweimal dieselbe Pose ist zweimal dieselbe Richtung.
    expect(applyUpdates(danach, live)).toMatchObject({ pan: 10, rigRotation: -30 });
  });

  it('eine Drohne ohne geplante Strecke bekommt keine', () => {
    const c = { ...REGIE_BEISPIEL.cameras[0], mountType: 'drone' as const };
    const weg = (over: object) => szene({ ...REGIE_BEISPIEL, cameras: [{ ...c, ...over }] }).cameras![0].envelope?.path;
    expect(weg({})).toBeUndefined();
    expect(weg({ trackLengthM: 30 })).toHaveLength(2);
  });
});

describe('Motive, Buehnen, Zonen', () => {
  it('Rolle vor Objekttyp; leere Stuehle sind kein Motiv', () => {
    expect(motiv('person-1')).toMatchObject({ kind: 'singer', mobile: true });
    expect(motiv('person-2')).toMatchObject({ kind: 'guitar', facingDeg: 90 });
    expect(motiv('person-3')).toMatchObject({ kind: 'bass', facingDeg: 90 });
    expect(motiv('person-4')!.kind).toBe('drums');
    expect(motiv('person-7')).toBeUndefined();
  });

  it('Bodenhoehe von der Buehne; ohne Hoehenangabe der Buehne fehlt sie', () => {
    expect(motiv('person-4')!.floorZ).toBe(1);
    expect(motiv('person-8')!.floorZ).toBe(0);
    expect(motiv('person-5')).not.toHaveProperty('floorZ');
    expect(S.stages!.find((s) => s.id === 'stage-2')).not.toHaveProperty('elevationM');
  });

  it('Blickrichtung und Bewegung nur, wenn der Plan sie kennt', () => {
    expect(motiv('person-1')).not.toHaveProperty('facingDeg');
    expect(motiv('person-2')).not.toHaveProperty('mobile');
  });

  it('Publikum und Videowand zeigen in ihre Blickrichtung', () => {
    expect(motiv('seat-1')).toMatchObject({ kind: 'audience', facingDeg: 270, widthM: 14 }); // zur Buehne oben
    expect(motiv('wall-1')).toMatchObject({ kind: 'screen', facingDeg: 90, floorZ: 2, heightM: 3.4 }); // zum Publikum
  });

  it('leere Abschnitte stehen als leere Liste da, damit Geloeschtes drueben verschwindet', () => {
    const leer = szene({ venue: { name: 'x', widthM: 5, heightM: 5, stages: [] }, cameras: [], persons: [] });
    expect(leer).toMatchObject({ cameras: [], subjects: [], stages: [], zones: [] });
    expect(leer).not.toHaveProperty('projectId');
  });
});

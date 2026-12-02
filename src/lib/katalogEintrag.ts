// Eigene Kamera und eigenes Objektiv: EINE Pruefung fuer Formular, KI und
// MCP. Vorher prueften Formular und Objektiv-Feld je fuer sich (Name da,
// Sensormasse > 0); ein zweiter Weg mit eigener Regel liefe auseinander.
//
// Die Sensormasse treiben die Bildwinkelrechnung — darum wird hier lieber
// abgelehnt als still ein Ersatzwert eingesetzt.
import { useStore } from '../store/useStore';
import type { Camera, Lens, LensImageCircle, SensorSize } from '../types';

export const KAMERA_TYPEN: Camera['type'][] = ['broadcast', 'cinema', 'ptz', 'mirrorless', 'camcorder', 'eng'];
const BILDKREISE: LensImageCircle[] = ['FF', 'S35', 'APSC', 'MFT', '2/3', '1', 'MF', 'integrated'];

export type KameraNeu = Omit<Camera, 'id'>;
export type ObjektivNeu = Omit<Lens, 'id' | 'isCustom'>;
export type Pruefung<T> = { ok: true; wert: T } | { ok: false; fehler: string[] };

/** Crop gegen die Vollformat-Diagonale 43,267 mm. */
export function cropFaktor(w: number, h: number): number {
  return w > 0 && h > 0 ? 43.267 / Math.sqrt(w * w + h * h) : 1;
}

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const zahl = (v: unknown): number | undefined => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
};
const istUrl = (v: string) => /^https?:\/\/\S+$/i.test(v);

function sensorAus(roh: unknown, wo: string, fehler: string[]): SensorSize | undefined {
  const r = (roh ?? {}) as Record<string, unknown>;
  const w = zahl(r.widthMm);
  const h = zahl(r.heightMm);
  // Groesser als Mittelformat (54 x 41) gibt es als Videokamera nicht; kleiner
  // als 1 mm ist ein Tippfehler in Zoll statt Millimeter.
  if (w === undefined || h === undefined || w < 1 || h < 1 || w > 60 || h > 50) {
    fehler.push(`${wo}: widthMm and heightMm must be millimetres (1–60 × 1–50)`);
    return undefined;
  }
  const pw = zahl(r.pixelsW);
  const ph = zahl(r.pixelsH);
  return {
    name: text(r.name) || `${w}×${h}mm`,
    widthMm: w,
    heightMm: h,
    cropFactor: cropFaktor(w, h),
    ...(pw && ph && pw > 0 && ph > 0 ? { pixelsW: Math.round(pw), pixelsH: Math.round(ph) } : {}),
  };
}

/** Belege: als Liste `[{field, value, source}]` oder schon als Feld -> Beleg. */
export function belegeAus(roh: unknown): Camera['specSource'] {
  const liste = Array.isArray(roh)
    ? roh
    : roh && typeof roh === 'object'
      ? Object.entries(roh as Record<string, { value?: unknown; source?: unknown }>).map(([field, e]) => ({ field, ...e }))
      : [];
  const paare = liste
    .filter((e): e is { field: string; value?: unknown; source: string } => !!e && typeof e.field === 'string' && typeof e.source === 'string' && e.source.trim() !== '')
    .map((e) => [e.field, { value: String(e.value ?? ''), source: e.source.trim() }] as const);
  return paare.length > 0 ? Object.fromEntries(paare) : undefined;
}

export function pruefeKamera(roh: unknown): Pruefung<KameraNeu> {
  const r = (roh ?? {}) as Record<string, unknown>;
  const fehler: string[] = [];
  const manufacturer = text(r.manufacturer);
  const model = text(r.model);
  if (!manufacturer) fehler.push('manufacturer is required');
  if (!model) fehler.push('model is required');
  const sensor = sensorAus(r.sensor, 'sensor', fehler);
  const mount = text(r.mount);
  if (!mount) fehler.push('mount is required (e.g. B4, EF, PL, E, MFT, RF, L, FZ, integrated)');
  const typRoh = text(r.type);
  if (typRoh && !(KAMERA_TYPEN as string[]).includes(typRoh)) fehler.push(`type must be one of ${KAMERA_TYPEN.join(', ')}`);
  const sensorModes: SensorSize[] = [];
  if (Array.isArray(r.sensorModes)) r.sensorModes.forEach((m, i) => {
    const s = sensorAus(m, `sensorModes[${i}]`, fehler);
    if (s) sensorModes.push(s);
  });
  const url = text(r.manufacturerUrl);
  if (url && !istUrl(url)) fehler.push('manufacturerUrl must be an http(s) URL');
  if (fehler.length > 0 || !sensor) return { ok: false, fehler };
  const adapted = Array.isArray(r.adaptedMounts)
    ? [...new Set(r.adaptedMounts.map(text).filter((m) => m && m !== mount && m !== 'integrated'))]
    : [];
  const typ = (typRoh || (mount === 'integrated' ? 'ptz' : 'cinema')) as Camera['type'];
  return {
    ok: true,
    wert: {
      manufacturer,
      model,
      sensor,
      mount,
      ...(adapted.length > 0 ? { adaptedMounts: adapted } : {}),
      resolutions: Array.isArray(r.resolutions) && r.resolutions.every((x) => typeof x === 'string') && r.resolutions.length > 0 ? (r.resolutions as string[]) : ['HD'],
      type: typ,
      ...(sensorModes.length > 0 ? { sensorModes } : {}),
      ...(url ? { manufacturerUrl: url } : {}),
      ...(belegeAus(r.specSource ?? r.verification) ? { specSource: belegeAus(r.specSource ?? r.verification) } : {}),
    },
  };
}

export function pruefeObjektiv(roh: unknown, eingebaut = false): Pruefung<ObjektivNeu> {
  const r = (roh ?? {}) as Record<string, unknown>;
  const fehler: string[] = [];
  const manufacturer = text(r.manufacturer);
  const model = text(r.model);
  if (!manufacturer) fehler.push('manufacturer is required');
  if (!model) fehler.push('model is required');
  const min = zahl(r.focalLengthMin);
  const max = zahl(r.focalLengthMax) ?? min;
  if (min === undefined || min <= 0 || min > 2000) fehler.push('focalLengthMin must be millimetres (> 0)');
  else if (max === undefined || max < min || max > 4000) fehler.push('focalLengthMax must be ≥ focalLengthMin');
  const wide = zahl(r.maxApertureWide);
  if (wide === undefined || wide < 0.7 || wide > 32) fehler.push('maxApertureWide must be an f-number (0.7–32)');
  const tele = zahl(r.maxApertureTele);
  if (tele !== undefined && wide !== undefined && (tele < wide || tele > 64)) fehler.push('maxApertureTele must be ≥ maxApertureWide');
  const mount = eingebaut ? 'integrated' : text(r.mount);
  if (!mount) fehler.push('mount is required');
  const kreis = text(r.imageCircle);
  if (kreis && !(BILDKREISE as string[]).includes(kreis)) fehler.push(`imageCircle must be one of ${BILDKREISE.join(', ')}`);
  const url = text(r.manufacturerUrl);
  if (url && !istUrl(url)) fehler.push('manufacturerUrl must be an http(s) URL');
  const ext = Array.isArray(r.extenderFactors) ? r.extenderFactors.map(zahl).filter((x): x is number => x !== undefined && x > 1 && x <= 4) : [];
  if (fehler.length > 0 || min === undefined || max === undefined || wide === undefined) return { ok: false, fehler };
  const typRoh = text(r.type);
  const type: Lens['type'] = mount === 'integrated' ? 'integrated' : typRoh === 'prime' || typRoh === 'zoom' ? typRoh : min === max ? 'prime' : 'zoom';
  const fuer = Array.isArray(r.forCameraIds) ? r.forCameraIds.map(text).filter(Boolean) : [];
  return {
    ok: true,
    wert: {
      manufacturer,
      model,
      focalLengthMin: min,
      focalLengthMax: max,
      maxApertureWide: wide,
      ...(tele !== undefined ? { maxApertureTele: tele } : {}),
      mount,
      type,
      ...(kreis ? { imageCircle: kreis as LensImageCircle } : {}),
      ...(ext.length > 0 ? { extenderFactors: [1, ...ext] } : {}),
      ...(url ? { manufacturerUrl: url } : {}),
      ...(fuer.length > 0 ? { forCameraIds: fuer } : {}),
    },
  };
}

/** Gibt es dieses Modell schon als eigenen Eintrag? */
export function eigeneKameraGleich(k: { manufacturer: string; model: string }): Camera | undefined {
  const n = (s: string) => s.trim().toLowerCase();
  return useStore.getState().customCameras.find((c) => n(c.manufacturer) === n(k.manufacturer) && n(c.model) === n(k.model));
}

/**
 * Body und, bei Mount `integrated`, die eingebaute Optik in einem Zug. Die
 * Optik gehoert genau zu dieser Kamera (`forCameraIds`) — sonst boete der
 * Planer sie jeder anderen PTZ an (#158).
 */
export function kameraMitOptikAnlegen(kamera: KameraNeu, optik?: ObjektivNeu): { cameraId: string; lensId?: string } {
  const s = useStore.getState();
  const cameraId = s.addCustomCamera(kamera);
  if (!optik || kamera.mount !== 'integrated') return { cameraId };
  const lensId = useStore.getState().addCustomLens({ ...optik, mount: 'integrated', type: 'integrated', forCameraIds: [cameraId] });
  return { cameraId, lensId };
}

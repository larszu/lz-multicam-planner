// Die Angaben fuer die Auto-Regie am Plan: Bedienung und Funk an der Kamera,
// Rolle an der Person, Zonen im Raum. Alles optional; ohne Angabe leitet der
// Planer ab, was er sicher weiss, und schweigt zum Rest.
import type { CameraDrive, DirectorZone, DirectorZoneKind, ReferencePerson, StageObjectType, SubjectRole, VenueCamera } from '../types';

export const DRIVES: readonly CameraDrive[] = ['remote', 'operator', 'static'];

export const SUBJECT_ROLES: readonly SubjectRole[] = [
  'person', 'speaker', 'singer', 'choir', 'band', 'guitar', 'bass', 'drums',
  'percussion', 'keys', 'strings', 'brass', 'woodwind', 'conductor', 'dj',
];

export const ZONE_KINDS: readonly DirectorZoneKind[] = ['trigger', 'noShow', 'keepOut'];

const istEines = <T extends string>(liste: readonly T[], v: unknown): v is T => liste.includes(v as T);

/** Bedienung ohne eigene Angabe: Fernkopf oder PTZ-Body → fern, starr montiert → niemand, sonst ein Mensch. */
export function derivedDrive(cam: Pick<VenueCamera, 'mountType'>, bodyType?: string): CameraDrive {
  if (cam.mountType === 'remotehead' || bodyType === 'ptz') return 'remote';
  return cam.mountType === 'fixed' ? 'static' : 'operator';
}

/** Bedienung der Kamera: die eigene Angabe, sonst die abgeleitete. */
export function driveOf(cam: Pick<VenueCamera, 'mountType' | 'drive'>, bodyType?: string): CameraDrive {
  return cam.drive ?? derivedDrive(cam, bodyType);
}

/** Objekttypen, die eine Rolle tragen koennen. Moebel und Tafeln sind, was sie sind. */
const OHNE_ROLLE = new Set<StageObjectType>(['chair', 'table', 'lectern', 'flipchart', 'pinboard']);
export const canHaveRole = (p: Pick<ReferencePerson, 'objectType'>): boolean => !OHNE_ROLLE.has(p.objectType);

// ── Einlesen: unbekannte Werte fallen weg statt durchzurutschen ──

export function normaliseCameraRegie(raw: unknown): Pick<VenueCamera, 'drive' | 'wireless'> {
  const c = (raw ?? {}) as { drive?: unknown; wireless?: unknown };
  return {
    drive: istEines(DRIVES, c.drive) ? c.drive : undefined,
    wireless: c.wireless === true ? true : undefined,
  };
}

export function normaliseRole(raw: unknown): Pick<ReferencePerson, 'role'> {
  const role = (raw as { role?: unknown } | null)?.role;
  return { role: istEines(SUBJECT_ROLES, role) ? role : undefined };
}

export function zonesFromFile(raw: unknown): DirectorZone[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const ids = new Set<string>();
  const out: DirectorZone[] = [];
  for (const z of raw as Partial<DirectorZone>[]) {
    if (!z || typeof z.id !== 'string' || !z.id || ids.has(z.id) || !istEines(ZONE_KINDS, z.kind)) continue;
    const { x, y, width, height } = z;
    if (![x, y, width, height].every((v) => typeof v === 'number' && Number.isFinite(v))) continue;
    if (width! <= 0 || height! <= 0) continue;
    ids.add(z.id);
    out.push({ id: z.id, label: typeof z.label === 'string' ? z.label : '', kind: z.kind, x: x!, y: y!, width: width!, height: height! });
  }
  return out.length > 0 ? out : undefined;
}

// ── Neue Zone ──

/** Bedeutungsfarben im 2D-Plan, in beiden Themen gleich. */
export const ZONEN_FARBE: Record<DirectorZoneKind, string> = { trigger: '#22c55e', noShow: '#ef4444', keepOut: '#f59e0b' };

let zaehler = 0;
const r1 = (v: number) => Math.round(v * 10) / 10;

export function zoneFromFrame(kind: DirectorZoneKind, r: { minX: number; minY: number; maxX: number; maxY: number }): DirectorZone {
  zaehler += 1;
  return {
    id: `zone-${Date.now().toString(36)}-${zaehler}`,
    label: '',
    kind,
    x: r1(r.minX),
    y: r1(r.minY),
    width: Math.max(0.5, r1(r.maxX - r.minX)),
    height: Math.max(0.5, r1(r.maxY - r.minY)),
  };
}

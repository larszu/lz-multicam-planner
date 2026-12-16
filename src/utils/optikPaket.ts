// Optik- und Kamerakatalog als versioniertes JSON-Paket (#289).
//
// Der Planer bleibt Eigentuemer von Kamerakoerpern und Objektiven; andere
// Planer der Suite bekommen sie als Paket und rechnen mit denselben Daten.
// Rein, ohne Store/DOM: erstellen, serialisieren, pruefend einlesen.
import type { Camera, Lens } from '../types';

export const OPTIK_PAKET_FORMAT = 'lz-optik-paket';
export const OPTIK_PAKET_VERSION = 1;

export interface OptikPaket {
  format: typeof OPTIK_PAKET_FORMAT;
  version: number;
  erzeugt: string;
  quelle: string;
  cameras: Camera[];
  lenses: Lens[];
}

export function optikPaketErstellen(cameras: readonly Camera[], lenses: readonly Lens[], quelle = 'lz-multicam-planner', erzeugt = new Date().toISOString()): OptikPaket {
  return { format: OPTIK_PAKET_FORMAT, version: OPTIK_PAKET_VERSION, erzeugt, quelle, cameras: [...cameras], lenses: [...lenses] };
}

export const optikPaketText = (p: OptikPaket) => JSON.stringify(p, null, 2);

export type OptikPaketErgebnis = { ok: true; paket: OptikPaket } | { ok: false; fehler: string };

const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown) => typeof v === 'string' && v.length > 0;

/** Liest ein Paket aus Text; prueft Format, Version und die Pflichtfelder jedes Eintrags. */
export function optikPaketLesen(text: string): OptikPaketErgebnis {
  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    return { ok: false, fehler: 'Keine gueltige JSON-Datei.' };
  }
  const p = j as Partial<OptikPaket> | null;
  if (!p || p.format !== OPTIK_PAKET_FORMAT) return { ok: false, fehler: 'Kein Optik-Paket.' };
  if (!num(p.version) || (p.version as number) > OPTIK_PAKET_VERSION) return { ok: false, fehler: 'Paketversion zu neu oder unlesbar.' };
  if (!Array.isArray(p.cameras) || !Array.isArray(p.lenses)) return { ok: false, fehler: 'Kameras oder Objektive fehlen.' };
  const ids = new Set<string>();
  for (const c of p.cameras as Camera[]) {
    if (!c || !str(c.id) || !str(c.model) || !c.sensor || !num(c.sensor.widthMm) || !num(c.sensor.heightMm)) return { ok: false, fehler: `Kamera ungueltig: ${String(c?.id ?? '?')}` };
    if (ids.has('c' + c.id)) return { ok: false, fehler: `Kamera doppelt: ${c.id}` };
    ids.add('c' + c.id);
  }
  for (const l of p.lenses as Lens[]) {
    if (!l || !str(l.id) || !str(l.model) || !num(l.focalLengthMin) || !num(l.focalLengthMax) || l.focalLengthMax < l.focalLengthMin) return { ok: false, fehler: `Objektiv ungueltig: ${String(l?.id ?? '?')}` };
    if (ids.has('l' + l.id)) return { ok: false, fehler: `Objektiv doppelt: ${l.id}` };
    ids.add('l' + l.id);
  }
  return { ok: true, paket: p as OptikPaket };
}

/** Eintraege des Pakets, die dem Bestand fehlen (nach id) — fuer das Zusammenfuehren. */
export function optikPaketNeu(paket: OptikPaket, vorhandeneCams: readonly Camera[], vorhandeneLenses: readonly Lens[]): { cameras: Camera[]; lenses: Lens[] } {
  const c = new Set(vorhandeneCams.map((x) => x.id));
  const l = new Set(vorhandeneLenses.map((x) => x.id));
  return { cameras: paket.cameras.filter((x) => !c.has(x.id)), lenses: paket.lenses.filter((x) => !l.has(x.id)) };
}

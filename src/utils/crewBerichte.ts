// Weitere Berichte aus demselben Planstand (#290): Kabelkennzeichnung mit
// beiden Enden, Mikrofon-, Licht- und Inventarbericht als CSV. Rein, ohne DOM.
import type { ReferencePerson, VenueCamera } from '../types';
import { foreignFixturesFrom } from './foreignView';
import { materialliste, type MaterialZeile } from './crewLink';

const csvFeld = (v: string | number) => {
  const s = String(v);
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (kopf: string[], zeilen: (string | number)[][]) => [kopf.join(';'), ...zeilen.map((z) => z.map(csvFeld).join(';'))].join('\n');

/** Signalwege, die jede Kamera bekommt; Gegenstelle ist der Bildmischer-/Regieplatz. */
export const KABEL_SIGNALE = [
  { kuerzel: 'VID', name: 'Video' },
  { kuerzel: 'TLY', name: 'Tally' },
  { kuerzel: 'ICM', name: 'Intercom' },
] as const;

export interface KabelEtikett { kabel: string; endeA: string; endeB: string }

/**
 * Kabelkennzeichnung mit zwei Enden je Strecke: Ende A traegt Kamera und Ziel,
 * Ende B Ziel und Kamera, beide dieselbe Kennung `K<nr>-<Signal>`.
 */
export function kabelEtiketten(cams: readonly VenueCamera[], gegenstelle = 'Regie'): KabelEtikett[] {
  const out: KabelEtikett[] = [];
  cams.forEach((c, i) => {
    for (const s of KABEL_SIGNALE) {
      const kabel = `K${i + 1}-${s.kuerzel}`;
      out.push({ kabel, endeA: `${kabel} ${c.label} → ${gegenstelle}`, endeB: `${kabel} ${gegenstelle} ← ${c.label}` });
    }
  });
  return out;
}

export const kabelCsv = (e: readonly KabelEtikett[]) => csv(['Kabel', 'Ende A (Kamera)', 'Ende B (Gegenstelle)'], e.map((x) => [x.kabel, x.endeA, x.endeB]));

/** Mikrofonstative aus dem Plan: Nummer, Name, Ort. */
export function mikrofonCsv(persons: readonly ReferencePerson[]): string {
  const mics = persons.filter((p) => p.objectType === 'mic-stand');
  return csv(['Nr', 'Name', 'X m', 'Y m'], mics.map((p, i) => [i + 1, p.label, Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100]));
}

/** Lampen des Lichtplans (fremde Domaene), gezaehlt nach Typ. */
export function lichtCsv(lighting: unknown): string {
  const zaehl = new Map<string, number>();
  for (const f of foreignFixturesFrom(lighting)) zaehl.set(f.name ?? '?', (zaehl.get(f.name ?? '?') ?? 0) + 1);
  return csv(['Lampe', 'Anzahl'], [...zaehl.entries()].map(([n, a]) => [n, a]));
}

/** Inventarbericht: Kameratechnik aus der Materialliste plus Mikrofonstative. */
export function inventarCsv(material: readonly MaterialZeile[], persons: readonly ReferencePerson[]): string {
  const mics = persons.filter((p) => p.objectType === 'mic-stand').length;
  const zeilen = material.map((z) => [z.art, z.name, z.anzahl]);
  if (mics) zeilen.push(['Mikrofon', 'Mikrofonstativ', mics]);
  return csv(['Art', 'Name', 'Anzahl'], zeilen);
}

export { materialliste };

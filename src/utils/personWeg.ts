// Laufwege von Personen fuer die Durchlaufprobe (#291). Ein Weg ist eine
// Liste von Wegpunkten mit Zeit; dazwischen wird linear gelaufen, vor dem
// ersten und nach dem letzten bleibt die Person stehen. Rein, ohne Store.
import type { PersonWegpunkt, ReferencePerson } from '../types';

/** Wegpunkte nach Zeit sortiert, ungueltige entfernt. */
export function wegBereinigt(weg: readonly PersonWegpunkt[] | undefined): PersonWegpunkt[] {
  return (weg ?? [])
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.x) && Number.isFinite(p.y) && p.t >= 0)
    .slice()
    .sort((a, b) => a.t - b.t);
}

/** Ort der Person zur Probenzeit t, oder `null`, wenn sie keinen Weg hat. */
export function personAnZeit(weg: readonly PersonWegpunkt[] | undefined, t: number): { x: number; y: number } | null {
  const w = wegBereinigt(weg);
  if (w.length === 0) return null;
  if (t <= w[0].t) return { x: w[0].x, y: w[0].y };
  const last = w[w.length - 1];
  if (t >= last.t) return { x: last.x, y: last.y };
  for (let i = 1; i < w.length; i++) {
    if (t <= w[i].t) {
      const a = w[i - 1];
      const b = w[i];
      const f = b.t === a.t ? 1 : (t - a.t) / (b.t - a.t);
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    }
  }
  return { x: last.x, y: last.y };
}

/** Aenderungen (`id`, neuer Ort) aller Personen mit Weg, die zur Zeit t nicht schon dort stehen. */
export function personenAnZeit(persons: readonly ReferencePerson[], t: number): { id: string; x: number; y: number }[] {
  const out: { id: string; x: number; y: number }[] = [];
  for (const p of persons) {
    const o = personAnZeit(p.weg, t);
    if (o && (Math.abs(o.x - p.x) > 1e-6 || Math.abs(o.y - p.y) > 1e-6)) out.push({ id: p.id, ...o });
  }
  return out;
}

/** Neuer Wegpunkt am aktuellen Ort, 5 s nach dem letzten (oder bei 0). */
export function wegpunktDazu(p: Pick<ReferencePerson, 'x' | 'y' | 'weg'>, t?: number): PersonWegpunkt[] {
  const w = wegBereinigt(p.weg);
  const zeit = t ?? (w.length ? w[w.length - 1].t + 5 : 0);
  return [...w, { t: zeit, x: p.x, y: p.y }];
}

// Ausrichten, Verteilen und Gruppieren der Mehrfachauswahl (#269).
//
// Rein: der Store ruft hier hinein, damit sich alles ohne Oberflaeche pruefen
// laesst. Gerechnet wird auf den Mittelpunkten (x, y in Plan-Metern) — das
// ist der Punkt, an dem ein Stuhl oder eine Person im Plan steht.
import type { ReferencePerson } from '../types';
import type { Auswahl } from './auswahl';

export type Ausrichtung = 'left' | 'right' | 'top' | 'bottom' | 'centerH' | 'centerV';
export type Achse = 'x' | 'y';

export interface Punkt {
  id: string;
  x: number;
  y: number;
  locked?: boolean;
}

export type Positionen = Record<string, { x: number; y: number }>;

const GLEICH = 1e-9;

function spanne(items: Punkt[], achse: Achse): { min: number; max: number } {
  const werte = items.map((p) => p[achse]);
  return { min: Math.min(...werte), max: Math.max(...werte) };
}

/**
 * Neue Positionen fuer `wie` — nur fuer Objekte, die sich bewegen.
 *
 * Gesperrte bleiben stehen. Ist eines dabei, gibt es die Linie vor: es kann
 * nicht nachruecken, also richten sich die anderen nach ihm.
 */
export function ausrichten(items: Punkt[], wie: Ausrichtung): Positionen {
  if (items.length < 2) return {};
  const gesperrt = items.filter((p) => p.locked);
  const bezug = gesperrt.length ? gesperrt : items;
  const achse: Achse = wie === 'left' || wie === 'right' || wie === 'centerH' ? 'x' : 'y';
  const { min, max } = spanne(bezug, achse);
  const ziel = wie === 'left' || wie === 'top' ? min : wie === 'right' || wie === 'bottom' ? max : (min + max) / 2;
  const out: Positionen = {};
  for (const p of items) {
    if (p.locked || Math.abs(p[achse] - ziel) < GLEICH) continue;
    out[p.id] = achse === 'x' ? { x: ziel, y: p.y } : { x: p.x, y: ziel };
  }
  return out;
}

/**
 * Gleiche Abstaende entlang `achse`: das erste und das letzte Objekt bleiben,
 * die dazwischen ruecken auf gleiche Schritte. Gesperrte behalten ihren Platz.
 * Unter drei Objekten gibt es nichts zu verteilen.
 */
export function verteilen(items: Punkt[], achse: Achse): Positionen {
  if (items.length < 3) return {};
  const sortiert = items.map((p, i) => ({ p, i })).sort((a, b) => a.p[achse] - b.p[achse] || a.i - b.i).map((e) => e.p);
  const { min, max } = spanne(items, achse);
  const schritt = (max - min) / (sortiert.length - 1);
  const out: Positionen = {};
  sortiert.forEach((p, i) => {
    const ziel = min + schritt * i;
    if (p.locked || Math.abs(p[achse] - ziel) < GLEICH) return;
    out[p.id] = achse === 'x' ? { x: ziel, y: p.y } : { x: p.x, y: ziel };
  });
  return out;
}

/**
 * Wer auf einem bewegten Stuhl sitzt, geht um denselben Weg mit — ausser er
 * wird selbst schon gesetzt oder ist gesperrt.
 */
export function mitSitzenden(persons: ReferencePerson[], ps: Positionen): Positionen {
  const out: Positionen = { ...ps };
  for (const p of persons) {
    if (!p.seatedOn || p.locked || out[p.id]) continue;
    const stuhl = persons.find((s) => s.id === p.seatedOn);
    const ziel = stuhl ? ps[stuhl.id] : undefined;
    if (!stuhl || !ziel) continue;
    out[p.id] = { x: p.x + ziel.x - stuhl.x, y: p.y + ziel.y - stuhl.y };
  }
  return out;
}

// ── Gruppen ─────────────────────────────────────────────────────────────────

/** Alle Mitglieder der Gruppen, aus denen etwas ausgewaehlt ist, kommen dazu. */
export function mitGruppen(a: Auswahl, persons: ReferencePerson[]): Auswahl {
  const gruppen = new Set(persons.filter((p) => p.groupId && a.personIds.includes(p.id)).map((p) => p.groupId));
  if (gruppen.size === 0) return a;
  const dazu = persons.filter((p) => p.groupId && gruppen.has(p.groupId) && !a.personIds.includes(p.id)).map((p) => p.id);
  return dazu.length ? { ...a, personIds: [...a.personIds, ...dazu] } : a;
}

/** Die Ids der Gruppe von `id` — oder nur `id`, wenn es zu keiner gehoert. */
export function gruppeVon(id: string, persons: ReferencePerson[]): string[] {
  const g = persons.find((p) => p.id === id)?.groupId;
  return g ? persons.filter((p) => p.groupId === g).map((p) => p.id) : [id];
}

/** Gruppen mit weniger als zwei Mitgliedern gibt es nicht; leere Kennungen auch nicht. */
export function gruppenBereinigen(persons: ReferencePerson[]): ReferencePerson[] {
  const zahl = new Map<string, number>();
  for (const p of persons) if (typeof p.groupId === 'string' && p.groupId) zahl.set(p.groupId, (zahl.get(p.groupId) ?? 0) + 1);
  let geaendert = false;
  const out = persons.map((p) => {
    if (p.groupId === undefined) return p;
    if (typeof p.groupId === 'string' && (zahl.get(p.groupId) ?? 0) >= 2) return p;
    geaendert = true;
    const { groupId: _g, ...rest } = p;
    return rest as ReferencePerson;
  });
  return geaendert ? out : persons;
}

/** Fasst `ids` zu einer Gruppe zusammen; bisherige Gruppen gehen darin auf. */
export function gruppieren(persons: ReferencePerson[], ids: string[], gruppeId: string): ReferencePerson[] {
  const drin = new Set(ids);
  if (persons.filter((p) => drin.has(p.id)).length < 2) return persons;
  return gruppenBereinigen(persons.map((p) => (drin.has(p.id) ? { ...p, groupId: gruppeId } : p)));
}

/** Loest jede Gruppe auf, zu der eines von `ids` gehoert. */
export function gruppeAufloesen(persons: ReferencePerson[], ids: string[]): ReferencePerson[] {
  const gruppen = new Set(persons.filter((p) => p.groupId && ids.includes(p.id)).map((p) => p.groupId));
  if (gruppen.size === 0) return persons;
  return persons.map((p) => {
    if (!p.groupId || !gruppen.has(p.groupId)) return p;
    const { groupId: _g, ...rest } = p;
    return rest as ReferencePerson;
  });
}

/** Was das Kontextmenue anbieten kann. */
export function gruppenLage(personIds: string[], persons: ReferencePerson[]): { gruppieren: boolean; aufloesen: boolean } {
  const gewaehlt = persons.filter((p) => personIds.includes(p.id));
  const gruppen = new Set(gewaehlt.map((p) => p.groupId ?? `ohne:${p.id}`));
  return {
    gruppieren: gewaehlt.length >= 2 && gruppen.size > 1,
    aufloesen: gewaehlt.some((p) => p.groupId),
  };
}

/**
 * Eingefuegte Kopien bilden eigene Gruppen: wer zusammen in einer Gruppe war,
 * bleibt zusammen, aber nicht mit dem Original.
 */
export function gruppenNeuVergeben(persons: ReferencePerson[], neueId: () => string): ReferencePerson[] {
  const neu = new Map<string, string>();
  return gruppenBereinigen(
    persons.map((p) => {
      if (!p.groupId) return p;
      if (!neu.has(p.groupId)) neu.set(p.groupId, neueId());
      return { ...p, groupId: neu.get(p.groupId)! };
    }),
  );
}

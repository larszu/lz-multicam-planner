// Mehrfachauswahl, Zwischenablage und Sitzplaetze im Plan (#250).
//
// Rein: die Store-Aktionen und der 2D-Plan rufen nur hier hinein, damit
// Auswahl, Kopieren und Hinsetzen ohne Oberflaeche pruefbar sind.
import type { ReferencePerson, VenueCamera } from '../types';
import { SITZFLAECHE_M } from './personGestalt';
import { gruppenNeuVergeben } from './anordnen';
import { bridgeNumberFor, mixerInputFor } from './bridgeLive';

export interface Auswahl {
  cameraIds: string[];
  personIds: string[];
}

export type AuswahlArt = 'camera' | 'person';

export const leereAuswahl = (): Auswahl => ({ cameraIds: [], personIds: [] });

export const auswahlGroesse = (a: Auswahl) => a.cameraIds.length + a.personIds.length;

export const istAusgewaehlt = (a: Auswahl, art: AuswahlArt, id: string) =>
  (art === 'camera' ? a.cameraIds : a.personIds).includes(id);

/** Nimmt ein Objekt in die Auswahl auf oder heraus (Shift/Cmd-Klick). */
export function umschalten(a: Auswahl, art: AuswahlArt, id: string): Auswahl {
  const liste = art === 'camera' ? a.cameraIds : a.personIds;
  const neu = liste.includes(id) ? liste.filter((x) => x !== id) : [...liste, id];
  return art === 'camera' ? { ...a, cameraIds: neu } : { ...a, personIds: neu };
}

export const vereinige = (a: Auswahl, b: Auswahl): Auswahl => ({
  cameraIds: [...new Set([...a.cameraIds, ...b.cameraIds])],
  personIds: [...new Set([...a.personIds, ...b.personIds])],
});

/** Nur, was es noch gibt — nach Rueckgaengig oder Loeschen von anderswo. */
export function bereinigt(a: Auswahl, cameras: { id: string }[], persons: { id: string }[]): Auswahl {
  const c = new Set(cameras.map((x) => x.id));
  const p = new Set(persons.map((x) => x.id));
  return { cameraIds: a.cameraIds.filter((id) => c.has(id)), personIds: a.personIds.filter((id) => p.has(id)) };
}

export interface Rahmen {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function rahmenAus(a: { x: number; y: number }, b: { x: number; y: number }): Rahmen {
  return { minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) };
}

const drin = (r: Rahmen, x: number, y: number) => x >= r.minX && x <= r.maxX && y >= r.minY && y <= r.maxY;

/** Alles, was im aufgezogenen Rahmen liegt (Plan-Meter). */
export function imRahmen(
  r: Rahmen,
  cameras: { id: string; x: number; y: number }[],
  persons: { id: string; x: number; y: number }[],
): Auswahl {
  return {
    cameraIds: cameras.filter((c) => drin(r, c.x, c.y)).map((c) => c.id),
    personIds: persons.filter((p) => drin(r, p.x, p.y)).map((p) => p.id),
  };
}

export interface Zwischenablage {
  cameras: VenueCamera[];
  persons: ReferencePerson[];
  /**
   * Namen der Personen und Objekte im Plan beim Kopieren, ergaenzt um jede
   * eingefuegte Kopie — daraus vergibt `einfuegen` die naechste freie Nummer
   * (#269: kopierte Stuehle trugen die Nummer des Originals).
   */
  namen?: Set<string>;
}

export function kopiere(a: Auswahl, cameras: VenueCamera[], persons: ReferencePerson[]): Zwischenablage {
  const klon = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
  return {
    cameras: cameras.filter((c) => a.cameraIds.includes(c.id)).map(klon),
    persons: persons.filter((p) => a.personIds.includes(p.id)).map(klon),
    namen: new Set(persons.map((p) => p.label)),
  };
}

/**
 * Naechster freier Name zu `name`: „Chair 3" wird zu „Chair n+1", wobei n die
 * hoechste vergebene Nummer mit demselben Stamm ist. Ohne Nummer am Ende
 * bekommt der Name eine (`Lectern` → `Lectern 2`). Der neue Name kommt in
 * `vergeben`, damit mehrere Kopien hintereinander verschiedene Nummern tragen.
 */
export function naechsterName(name: string, vergeben: Set<string>): string {
  const nummer = /^(.*?)\s*(\d+)$/;
  const m = nummer.exec(name.trim());
  const stamm = (m ? m[1] : name.trim()).trim();
  let hoechste = m ? Number(m[2]) : 1;
  for (const v of vergeben) {
    const w = nummer.exec(v.trim());
    if (w && w[1].trim() === stamm) hoechste = Math.max(hoechste, Number(w[2]));
  }
  const neu = `${stamm} ${hoechste + 1}`;
  vergeben.add(neu);
  return neu;
}

/**
 * Name einer neuen Kamera: `CAM n`, eins ueber der hoechsten vergebenen
 * Nummer. Nach der Anzahl allein hiesse sie nach einem Loeschen wie eine, die
 * noch im Plan steht. Unter die Anzahl geht es nie: eine Kamera ohne Nummer im
 * Namen zaehlt an der Bridge mit ihrer Position in der Liste. Uebersprungen
 * wird, was dort schon eine andere belegt („Kran 3", Bridge-Kamera 3,
 * Mischereingang 3): `CAM 3` laege sonst auf demselben Eingang.
 */
export function naechsterKameraName(kameras: readonly Nummeriert[]): string {
  const nummern = kameras.map((c) => Number(/^\s*(?:cam|camera|kamera)\W*(\d+)/i.exec(c.label)?.[1] ?? 0));
  const belegt = new Set(kameras.flatMap((c, i) => [bridgeNumberFor(c, i), mixerInputFor(c, i)]));
  let n = Math.max(kameras.length, ...nummern) + 1;
  while (belegt.has(n)) n++;
  return `CAM ${n}`;
}
type Nummeriert = Pick<VenueCamera, 'label' | 'bridgeCameraNumber' | 'mixerInput'>;

/** Was eine Kopie nicht mitnimmt: Bridge-Kamera, Mischereingang, Geraete-Identitaet und Sperre gehoeren dem Original. */
export function ohneIdentitaet(c: VenueCamera): VenueCamera {
  const { bridgeCameraNumber: _b, mixerInput: _m, source: _s, lastSourceIndex: _l, ...rest } = c;
  return { ...rest, locked: false };
}

/** Versatz je Einfuegen; jedes weitere Einfuegen rueckt eine Stufe weiter. */
export const EINFUEGE_VERSATZ_M = 1;

export interface EinfuegeKontext {
  camId: () => string;
  personId: () => string;
  /** Wie oft schon eingefuegt wurde, 1 beim ersten Mal. */
  stufe: number;
  breiteM: number;
  tiefeM: number;
  /** Kameras im Plan — fuer Name und Farbe der neuen. */
  kameras: readonly Nummeriert[];
  farben: readonly string[];
  /** Neue Gruppenkennung fuer mitkopierte Gruppen; ohne sie fallen Gruppen weg. */
  gruppeId?: () => string;
}

/**
 * Eine Kopie der Zwischenablage mit frischen Ids, um `stufe` Meter versetzt.
 * Kameras heissen wie neu angelegte (`CAM n`), damit die Nummer zur Bridge
 * passt; Sperre, Bridge-Kamera, Mischereingang und Geraete-Identitaet gehoeren
 * dem Original und gehen nicht mit. Verweise innerhalb der Kopie (Fokus auf
 * eine mitkopierte Person, Sitz auf einem mitkopierten Stuhl) zeigen auf die
 * Kopien.
 */
export function einfuegen(clip: Zwischenablage, k: EinfuegeKontext): { cameras: VenueCamera[]; persons: ReferencePerson[] } {
  const d = EINFUEGE_VERSATZ_M * k.stufe;
  const x = (v: number) => Math.max(0, Math.min(k.breiteM, v + d));
  const y = (v: number) => Math.max(0, Math.min(k.tiefeM, v + d));
  const neueId = new Map(clip.persons.map((p) => [p.id, k.personId()]));
  const imPlan = [...k.kameras];
  const cameras = clip.cameras.map((c): VenueCamera => {
    const farbe = k.farben[imPlan.length % k.farben.length];
    const label = naechsterKameraName(imPlan);
    imPlan.push({ label });
    const fokus = c.lockedPersonId ? neueId.get(c.lockedPersonId) : undefined;
    return {
      ...ohneIdentitaet(c),
      id: k.camId(),
      label,
      color: farbe,
      x: x(c.x),
      y: y(c.y),
      ...(fokus ? { lockedPersonId: fokus } : {}),
    };
  });
  const persons = clip.persons.map((p) => {
    const stuhl = p.seatedOn ? neueId.get(p.seatedOn) : undefined;
    const label = clip.namen ? naechsterName(p.label, clip.namen) : p.label;
    const kopie: ReferencePerson = { ...p, id: neueId.get(p.id)!, label, x: x(p.x), y: y(p.y), locked: false };
    if (stuhl) kopie.seatedOn = stuhl;
    else delete kopie.seatedOn;
    if (!k.gruppeId) delete kopie.groupId;
    return kopie;
  });
  return { cameras, persons: k.gruppeId ? gruppenNeuVergeben(persons, k.gruppeId) : persons };
}

// ── Sitzplaetze ─────────────────────────────────────────────────────────────

/** Typen, die sich auf einen Stuhl setzen lassen. */
export const SITZT_AUF_STUHL = new Set<ReferencePerson['objectType']>(['person', 'sitting-person']);

/** Wie nah eine Person am Stuhl abgelegt werden muss, um sich zu setzen. */
export const SITZ_FANG_M = 0.6;

/** Blickrichtung eines Stuhls ohne eigene Angabe: zur Plan-Unterkante (+y). */
export const STUHL_BLICK_DEG = 90;

/** Hoehe der Sitzflaeche eines Stuhls — die Haelfte seiner Gesamthoehe. */
export const sitzhoeheVon = (stuhl: Pick<ReferencePerson, 'height'>) => Math.round(stuhl.height * 0.5 * 100) / 100;

/** Hoehe einer sitzenden Person, deren Sitzflaeche bei `sitz` liegt (Norm 1,3 m bei 0,45 m). */
export const sitzendeHoehe = (sitz: number) => Math.round((1.3 * sitz) / SITZFLAECHE_M * 100) / 100;

export const blickVon = (p: Pick<ReferencePerson, 'facingDeg'>) => p.facingDeg ?? STUHL_BLICK_DEG;

/** Blickrichtung auf 0–360° (eine Nachkommastelle). */
export const normalisiereBlick = (deg: number) => Math.round((((deg % 360) + 360) % 360) * 10) / 10 % 360;

/** Schritt der Taste R (Shift+R zurueck). */
export const DREH_SCHRITT_DEG = 15;

/**
 * Dreht Personen und Objekte um ihre eigene Hochachse. Wer auf einem Stuhl
 * sitzt, der mitgedreht wird, dreht mit dem Stuhl und nicht noch einmal
 * selbst.
 */
export function drehen(persons: ReferencePerson[], ids: readonly string[], deltaDeg: number): ReferencePerson[] {
  const gewaehlt = new Set(ids);
  let out = persons;
  for (const id of ids) {
    const alt = out.find((p) => p.id === id);
    if (!alt || alt.locked) continue;
    if (alt.seatedOn && gewaehlt.has(alt.seatedOn)) continue;
    const neu = { ...alt, facingDeg: normalisiereBlick(blickVon(alt) + deltaDeg) };
    out = sitzendeFolgen(out.map((p) => (p.id === id ? neu : p)), alt, neu);
  }
  return out;
}

/** Der freie Stuhl, auf den `person` an (x, y) faellt — oder null. */
export function stuhlBei(person: Pick<ReferencePerson, 'id' | 'objectType'>, x: number, y: number, persons: ReferencePerson[]): ReferencePerson | null {
  if (!SITZT_AUF_STUHL.has(person.objectType)) return null;
  let best: ReferencePerson | null = null;
  let bestD = Infinity;
  for (const s of persons) {
    if (s.objectType !== 'chair' || s.id === person.id) continue;
    if (besetzt(s.id, persons, person.id)) continue;
    const d = Math.hypot(s.x - x, s.y - y);
    if (d <= Math.max(SITZ_FANG_M, s.width) && d < bestD) {
      best = s;
      bestD = d;
    }
  }
  return best;
}

const besetzt = (stuhlId: string, persons: ReferencePerson[], ausser?: string) =>
  persons.some((o) => o.id !== ausser && o.seatedOn === stuhlId);

/** Der erste Stuhl, auf dem noch niemand sitzt. */
export const freierStuhl = (persons: ReferencePerson[]): ReferencePerson | null =>
  persons.find((s) => s.objectType === 'chair' && !besetzt(s.id, persons)) ?? null;

/** Was sich an der Person aendert, wenn sie sich auf `stuhl` setzt. */
export function hinsetzen(stuhl: ReferencePerson): Partial<ReferencePerson> {
  const sitz = sitzhoeheVon(stuhl);
  return {
    x: stuhl.x,
    y: stuhl.y,
    objectType: 'sitting-person',
    height: sitzendeHoehe(sitz),
    seatedOn: stuhl.id,
    seatHeight: sitz,
    facingDeg: blickVon(stuhl),
  };
}

/** Steht die Person auf, faellt der Bezug zum Stuhl weg; sie blickt wieder zu den Kameras. */
export const aufstehen = (): Partial<ReferencePerson> => ({ seatedOn: undefined, seatHeight: undefined, facingDeg: undefined });

/**
 * Wohin eine Person kommt, die auf (x, y) abgelegt wird: auf einen freien
 * Stuhl in der Naehe, oder — war sie auf einem und ist weg — wieder stehend
 * frei im Raum.
 */
export function ablegen(person: ReferencePerson, x: number, y: number, persons: ReferencePerson[]): Partial<ReferencePerson> {
  const stuhl = stuhlBei(person, x, y, persons);
  if (stuhl) return hinsetzen(stuhl);
  return person.seatedOn ? { x, y, ...aufstehen() } : { x, y };
}

/**
 * Personen, die auf einem bewegten oder gedrehten Stuhl sitzen, gehen mit.
 * `alt` ist der Stuhl vorher, `neu` nachher.
 */
export function sitzendeFolgen(persons: ReferencePerson[], alt: ReferencePerson, neu: ReferencePerson): ReferencePerson[] {
  if (alt.objectType !== 'chair') return persons;
  const dx = neu.x - alt.x;
  const dy = neu.y - alt.y;
  const blick = blickVon(neu);
  const sitz = sitzhoeheVon(neu);
  let geaendert = false;
  const out = persons.map((p) => {
    if (p.seatedOn !== alt.id || p.id === alt.id) return p;
    geaendert = true;
    return { ...p, x: p.x + dx, y: p.y + dy, facingDeg: blick, seatHeight: sitz, height: sitzendeHoehe(sitz) };
  });
  return geaendert ? out : persons;
}

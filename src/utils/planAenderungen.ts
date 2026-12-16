// Änderungsprotokoll zwischen zwei Planständen (#293), lokal ohne Server.
// Vergleicht Kameras und Personen nach id und nennt je Feld alt und neu.
// Die Abstimmungsansicht (HTML) listet danach, wer von der Änderung
// betroffen ist (Bediener der Kamera).
import type { ReferencePerson, VenueCamera } from '../types';

export type Aenderungsart = 'neu' | 'entfernt' | 'geändert';

export interface FeldAenderung { feld: string; alt: string; neu: string }

export interface Aenderung {
  objekt: 'Kamera' | 'Person';
  id: string;
  name: string;
  art: Aenderungsart;
  felder: FeldAenderung[];
  /** Bediener der Kamera, falls zugeteilt: wer die Meldung lesen muss. */
  betroffen?: string;
}

interface Staende { cameras: readonly VenueCamera[]; persons: readonly ReferencePerson[] }

const KAMERA_FELDER: (keyof VenueCamera)[] = ['notes', 'label', 'x', 'y', 'z', 'pan', 'tilt', 'focalLength', 'aperture', 'focusDistance', 'cameraId', 'lensId', 'mountType', 'trackOffset'];
const PERSON_FELDER: (keyof ReferencePerson)[] = ['label', 'x', 'y', 'height', 'objectType', 'notiz'];

const wert = (v: unknown): string => (typeof v === 'number' ? String(Math.round(v * 100) / 100) : v === undefined || v === null ? '–' : String(v));

function felderVergleich<T extends object>(alt: T, neu: T, felder: (keyof T)[]): FeldAenderung[] {
  const out: FeldAenderung[] = [];
  for (const f of felder) {
    const a = wert(alt[f]);
    const n = wert(neu[f]);
    if (a !== n) out.push({ feld: String(f), alt: a, neu: n });
  }
  return out;
}

function vergleiche<T extends { id: string }>(
  objekt: Aenderung['objekt'], alt: readonly T[], neu: readonly T[], felder: (keyof T)[], name: (o: T) => string, betroffen?: (o: T) => string | undefined,
): Aenderung[] {
  const out: Aenderung[] = [];
  const am = new Map(alt.map((o) => [o.id, o]));
  const nm = new Map(neu.map((o) => [o.id, o]));
  for (const n of neu) {
    const a = am.get(n.id);
    if (!a) { out.push({ objekt, id: n.id, name: name(n), art: 'neu', felder: [], betroffen: betroffen?.(n) }); continue; }
    const f = felderVergleich(a, n, felder);
    if (f.length) out.push({ objekt, id: n.id, name: name(n), art: 'geändert', felder: f, betroffen: betroffen?.(n) });
  }
  for (const a of alt) if (!nm.has(a.id)) out.push({ objekt, id: a.id, name: name(a), art: 'entfernt', felder: [], betroffen: betroffen?.(a) });
  return out;
}

export function planAenderungen(alt: Staende, neu: Staende): Aenderung[] {
  return [
    ...vergleiche('Kamera', alt.cameras, neu.cameras, KAMERA_FELDER, (c) => c.label, (c) => c.crew?.bediener),
    ...vergleiche('Person', alt.persons, neu.persons, PERSON_FELDER, (p) => p.label),
  ];
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Abstimmungsansicht: eine HTML-Seite, die Änderungen nach betroffener Person gruppiert zeigt. */
export function aenderungenHtml(liste: readonly Aenderung[], kopf: { titel: string; datum: string }): string {
  const zeilen = liste.map((a) => {
    const d = a.art === 'geändert' ? a.felder.map((f) => `${esc(f.feld)}: ${esc(f.alt)} → ${esc(f.neu)}`).join('; ') : '';
    return `<tr><td>${a.objekt}</td><td>${esc(a.name)}</td><td>${a.art}</td><td>${esc(a.betroffen ?? '')}</td><td>${d}</td></tr>`;
  });
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${esc(kopf.titel)}</title>
<style>body{font-family:'Public Sans',system-ui,sans-serif;color:#16181D;margin:32px}header{border-bottom:3px solid #1D324F;margin-bottom:16px}h1{margin:0 0 8px;font-size:22px}table{border-collapse:collapse;width:100%;font-size:13px}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #E3E3DF}th{color:#5F636B}</style></head><body>
<header><div>Lars Zumpe Medienproduktion</div><h1>${esc(kopf.titel)}</h1><div>Planänderungen · ${esc(kopf.datum)} · ${liste.length} Änderung(en)</div></header>
<table><thead><tr><th>Objekt</th><th>Name</th><th>Art</th><th>Betrifft</th><th>Änderung</th></tr></thead><tbody>${zeilen.join('\n') || '<tr><td colspan="5">Keine Änderungen.</td></tr>'}</tbody></table></body></html>`;
}

/** Plan aus einer Projektdatei (.mcplan/.json oder .avplan); `null`, wenn keine Kameraliste darin steht. */
export function standAusDatei(text: string): Staende | null {
  try {
    const j = JSON.parse(text) as { cameras?: VenueCamera[]; persons?: ReferencePerson[]; domains?: { cameras?: { cameras?: VenueCamera[]; persons?: ReferencePerson[] } } };
    const q = Array.isArray(j.cameras) ? j : j.domains?.cameras;
    return q && Array.isArray(q.cameras) ? { cameras: q.cameras, persons: q.persons ?? [] } : null;
  } catch {
    return null;
  }
}

export interface Zusammenfuehrung {
  cameras: VenueCamera[];
  persons: ReferencePerson[];
  /** Objekte, die nur in der fremden Datei standen und hinzugekommen sind. */
  hinzugefuegt: Aenderung[];
  /** Objekte in beiden Staenden mit unterschiedlichen Werten: der lokale Stand bleibt, nichts wird still ueberschrieben. */
  konflikte: Aenderung[];
}

/**
 * Fuehrt einen fremden Planstand (z. B. von einem zweiten Geraet nach einer
 * Offlinephase) lokal ein: Neues kommt dazu, Gleiches bleibt, Abweichendes
 * wird als Konflikt gemeldet und NICHT ueberschrieben.
 */
export function planZusammenfuehren(lokal: Staende, fremd: Staende): Zusammenfuehrung {
  const lokalIds = new Set([...lokal.cameras.map((c) => c.id), ...lokal.persons.map((p) => p.id)]);
  const diff = planAenderungen(lokal, fremd);
  const hinzugefuegt = diff.filter((a) => a.art === 'neu');
  const konflikte = diff.filter((a) => a.art === 'geändert' && lokalIds.has(a.id));
  const neueIds = new Set(hinzugefuegt.map((a) => a.id));
  return {
    cameras: [...lokal.cameras, ...fremd.cameras.filter((c) => neueIds.has(c.id))],
    persons: [...lokal.persons, ...fremd.persons.filter((p) => neueIds.has(p.id))],
    hinzugefuegt,
    konflikte,
  };
}

// Crew-Link und Materialliste (#290). Ohne Server: der Link ist ein
// URL-Fragment mit dem Stand EINER Kamera (nur lesen), die Materialliste
// fasst alle Kameras als CSV, JSON und HTML zusammen. Rein, ohne DOM.
import type { Camera, Lens, VenueCamera } from '../types';
import { kameraBildwinkel } from './bildwinkel';

export const CREW_FORMAT = 'lz-crew-karte';

export interface CrewKarte {
  format: typeof CREW_FORMAT;
  version: 1;
  projekt: string;
  /** Planstand, an dem die Karte erzeugt wurde (fuer „ist das noch aktuell?"). */
  stand: string;
  nummer: number;
  kamera: string;
  kapitel?: string;
  bediener?: string;
  body: string;
  objektiv: string;
  brennweiteMm: number;
  hGrad: number;
  vGrad: number;
  rig: string;
  x: number;
  y: number;
  hoeheM: number;
  pan: number;
  tilt: number;
  zubehoer: string[];
}

type Katalog = { customCameras: Camera[]; customLenses: Lens[] };

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Kleiner, stabiler Fingerabdruck des Plans fuer „Stand"; aendert sich bei jeder Positions-/Optikaenderung. */
export function planStand(cams: readonly VenueCamera[]): string {
  let h = 2166136261;
  const s = cams.map((c) => [c.id, c.x, c.y, c.z, c.pan, c.tilt, c.focalLength, c.lensId, c.cameraId, c.crew?.bediener, c.crew?.kapitel, (c.crew?.zubehoer ?? []).join('|')].join(',')).join(';');
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function crewKarte(cams: readonly VenueCamera[], index: number, projekt: string, katalog: Katalog): CrewKarte | null {
  const cam = cams[index];
  if (!cam) return null;
  const bw = kameraBildwinkel(cam, katalog);
  return {
    format: CREW_FORMAT,
    version: 1,
    projekt,
    stand: planStand(cams),
    nummer: index + 1,
    kamera: cam.label,
    kapitel: cam.crew?.kapitel || undefined,
    bediener: cam.crew?.bediener || undefined,
    body: bw ? `${bw.camDef.manufacturer} ${bw.camDef.model}` : '?',
    objektiv: bw ? `${bw.lensDef.manufacturer} ${bw.lensDef.model}` : '?',
    brennweiteMm: r2(cam.focalLength),
    hGrad: bw ? r2(bw.hDeg) : 0,
    vGrad: bw ? r2(bw.vDeg) : 0,
    rig: cam.mountType ?? 'tripod',
    x: r2(cam.x),
    y: r2(cam.y),
    hoeheM: r2(cam.z),
    pan: r2(cam.pan),
    tilt: r2(cam.tilt),
    zubehoer: cam.crew?.zubehoer ?? [],
  };
}

const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s: string) => {
  const p = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(p + '='.repeat((4 - (p.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

/** `#crew=…` — liest sich ohne Server, die Daten stehen im Link selbst. */
export function crewLinkFragment(k: CrewKarte): string {
  return `#crew=${b64(JSON.stringify(k))}`;
}

export function crewLinkLesen(fragment: string): CrewKarte | null {
  const m = /^#?crew=([A-Za-z0-9_-]+)$/.exec(fragment.trim());
  if (!m) return null;
  try {
    const k = JSON.parse(unb64(m[1])) as CrewKarte;
    return k && k.format === CREW_FORMAT && k.version === 1 && typeof k.kamera === 'string' ? k : null;
  } catch {
    return null;
  }
}

/** Ist die Karte noch die aktuelle? Vergleich mit dem Stand des heutigen Plans. */
export const crewKarteAktuell = (k: CrewKarte, cams: readonly VenueCamera[]) => k.stand === planStand(cams);

export interface MaterialZeile { art: 'Body' | 'Objektiv' | 'Rig' | 'Zubehör'; name: string; anzahl: number; kameras: number[] }

/** Materialliste aus demselben Stand: gleiches Teil wird gezaehlt, die Kameranummern stehen dabei. */
export function materialliste(cams: readonly VenueCamera[], katalog: Katalog): MaterialZeile[] {
  const map = new Map<string, MaterialZeile>();
  const add = (art: MaterialZeile['art'], name: string, nr: number) => {
    const k = art + '\u0000' + name;
    const z = map.get(k) ?? { art, name, anzahl: 0, kameras: [] };
    z.anzahl++;
    z.kameras.push(nr);
    map.set(k, z);
  };
  cams.forEach((cam, i) => {
    const bw = kameraBildwinkel(cam, katalog);
    add('Body', bw ? `${bw.camDef.manufacturer} ${bw.camDef.model}` : '?', i + 1);
    add('Objektiv', bw ? `${bw.lensDef.manufacturer} ${bw.lensDef.model}` : '?', i + 1);
    add('Rig', cam.mountType ?? 'tripod', i + 1);
    for (const z of cam.crew?.zubehoer ?? []) add('Zubehör', z, i + 1);
  });
  return [...map.values()];
}

const csvFeld = (v: string | number) => {
  const s = String(v);
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function materialCsv(zeilen: readonly MaterialZeile[]): string {
  return ['Art;Name;Anzahl;Kameras', ...zeilen.map((z) => [z.art, z.name, z.anzahl, z.kameras.join(',')].map(csvFeld).join(';'))].join('\n');
}

export function zuteilungCsv(karten: readonly CrewKarte[]): string {
  const kopf = 'Nr;Kamera;Kapitel;Bediener;Body;Objektiv;Brennweite mm;H Grad;V Grad;Rig;X m;Y m;Höhe m;Zubehör';
  return [kopf, ...karten.map((k) => [k.nummer, k.kamera, k.kapitel ?? '', k.bediener ?? '', k.body, k.objektiv, k.brennweiteMm, k.hGrad, k.vGrad, k.rig, k.x, k.y, k.hoeheM, k.zubehoer.join(', ')].map(csvFeld).join(';'))].join('\n');
}

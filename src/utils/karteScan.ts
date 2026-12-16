// Drehort aus Karte oder Raumscan vorbereiten (#292). Rein, ohne Store/DOM.
//
// - Kartenbild: Maßstab (Meter je Pixel) aus einer Strecke bekannter Länge,
//   Nordrichtung als Drehung des Bildes gegenüber dem Plan.
// - Referenzprüfung: eine bekannte Raumlänge gegen die im Grundriss und in
//   3D gemessene Länge.
// - GLB: Abmessungen eines Raumscans (RoomPlan-Export, Scan-Apps) aus den
//   Positionsgrenzen der Meshes, ohne die Datei zu laden oder zu rendern.

export interface KartenMassstab {
  /** Meter je Bildpixel. */
  meterJePixel: number;
  /** Drehung des Bildes im Plan in Grad: Norden im Bild zeigt im Plan nach (-y) um diesen Winkel gedreht. */
  nordGrad: number;
}

/**
 * Maßstab aus einer Strecke im Bild (zwei Pixelpunkte) und ihrer Länge in
 * Metern. `nordImBildGrad`: Richtung von Norden im Bild, 0 = oben, im
 * Uhrzeigersinn. `null` bei unbrauchbaren Eingaben.
 */
export function kartenMassstab(
  a: { x: number; y: number },
  b: { x: number; y: number },
  meter: number,
  nordImBildGrad = 0,
): KartenMassstab | null {
  const px = Math.hypot(b.x - a.x, b.y - a.y);
  if (!(px >= 1) || !(meter > 0) || !Number.isFinite(nordImBildGrad)) return null;
  return { meterJePixel: meter / px, nordGrad: ((nordImBildGrad % 360) + 360) % 360 };
}

/** Bildpunkt (Pixel) → Planpunkt (Meter) mit Ursprung `o` und Drehung nach Norden. */
export function bildZuPlan(
  p: { x: number; y: number },
  k: KartenMassstab,
  ursprungPx: { x: number; y: number } = { x: 0, y: 0 },
): { x: number; y: number } {
  const w = (-k.nordGrad * Math.PI) / 180;
  const dx = (p.x - ursprungPx.x) * k.meterJePixel;
  const dy = (p.y - ursprungPx.y) * k.meterJePixel;
  return { x: dx * Math.cos(w) - dy * Math.sin(w), y: dx * Math.sin(w) + dy * Math.cos(w) };
}

export type Abweichung = 'ok' | 'warn' | 'bad';

export interface Referenzpruefung {
  grundrissProzent: number | null;
  dreiDProzent: number | null;
  urteil: Abweichung;
}

const urteilFuer = (p: number): Abweichung => (Math.abs(p) <= 2 ? 'ok' : Math.abs(p) <= 5 ? 'warn' : 'bad');

/** Bekannte Raumlänge gegen Grundriss- und 3D-Messung (Abweichung in Prozent der bekannten Länge). */
export function referenzPruefung(bekanntM: number, grundrissM: number | null, dreiDM: number | null): Referenzpruefung | null {
  if (!(bekanntM > 0)) return null;
  const proz = (v: number | null) => (v === null || !Number.isFinite(v) ? null : ((v - bekanntM) / bekanntM) * 100);
  const g = proz(grundrissM);
  const d = proz(dreiDM);
  const alle = [g, d].filter((v): v is number => v !== null);
  if (alle.length === 0) return null;
  const rang = { ok: 0, warn: 1, bad: 2 } as const;
  const urteil = alle.map(urteilFuer).reduce<Abweichung>((m, u) => (rang[u] > rang[m] ? u : m), 'ok');
  return { grundrissProzent: g, dreiDProzent: d, urteil };
}

export interface ScanMasse {
  /** Breite (x), Höhe (y), Tiefe (z) in Metern, glTF-Achsen (y oben). */
  breiteM: number;
  hoeheM: number;
  tiefeM: number;
  /** Knoten mit Drehung/Skalierung/Verschiebung gefunden: Maße sind dann nur die der Rohdaten. */
  transformiert: boolean;
}

/** Maße einer GLB-Datei aus den POSITION-Grenzen der Meshes; `null`, wenn keine lesbar sind. */
export function glbAbmessungen(daten: ArrayBuffer): ScanMasse | null {
  const dv = new DataView(daten);
  if (daten.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67) return null;
  const jsonLen = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== 0x4e4f534a || 20 + jsonLen > daten.byteLength) return null;
  let json: {
    accessors?: { min?: number[]; max?: number[] }[];
    meshes?: { primitives?: { attributes?: { POSITION?: number } }[] }[];
    nodes?: { rotation?: number[]; scale?: number[]; translation?: number[]; matrix?: number[] }[];
  };
  try {
    json = JSON.parse(new TextDecoder().decode(new Uint8Array(daten, 20, jsonLen)));
  } catch {
    return null;
  }
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const m of json.meshes ?? []) {
    for (const pr of m.primitives ?? []) {
      const acc = json.accessors?.[pr.attributes?.POSITION ?? -1];
      if (!acc?.min || !acc.max || acc.min.length < 3 || acc.max.length < 3) continue;
      for (let i = 0; i < 3; i++) {
        lo[i] = Math.min(lo[i], acc.min[i]);
        hi[i] = Math.max(hi[i], acc.max[i]);
      }
    }
  }
  if (!lo.every(Number.isFinite) || !hi.every(Number.isFinite)) return null;
  const transformiert = (json.nodes ?? []).some((n) => n.rotation || n.scale || n.translation || n.matrix);
  return { breiteM: hi[0] - lo[0], hoeheM: hi[1] - lo[1], tiefeM: hi[2] - lo[2], transformiert };
}

// Bildausschnitt ueber die Fahrt (#294): haelt eine Kamera auf einer Schiene,
// einem Bogen oder einem Kranschwenk eine Person im Visier, aendert sich mit
// dem Abstand der Ausschnitt. Ohne DOM, damit es testbar bleibt.
import type { SensorSize, VenueCamera } from '../types';
import { effectiveCameraPos } from './camera';
import { computeFov } from './fov';
import { PERSON_HEIGHT_M, shotSize, type ShotSize, type ZielPunkt } from './kameraZiel';
import { rigLimits } from './rigLimits';

export interface FahrtProbe {
  /** Fahrweg-Offset der Probe (m, 0 = Parkposition). */
  offsetM: number;
  distanceM: number;
  widthM: number;
  heightM: number;
  size: ShotSize;
  /** Anteil der Bildhoehe, den eine 1,70-m-Person einnimmt (1 = fuellt das Bild). */
  personAnteil: number;
}

export interface FahrtErgebnis {
  proben: FahrtProbe[];
  /** Kleinster und groesster Personenanteil entlang der Fahrt. */
  minAnteil: number;
  maxAnteil: number;
  /** Auf der Fahrt wird die Person angeschnitten (Anteil ueber 1). */
  angeschnitten: boolean;
  /** Die Person wird auf der Fahrt winzig (Anteil unter 0,15). */
  zuKlein: boolean;
}

/**
 * Proben von -Fahrweg bis +Fahrweg gegen einen Zielpunkt. `null`, wenn die
 * Montage keinen Fahrweg hat. Die Kamera zeigt dabei immer auf das Ziel (wie
 * beim Fixieren auf eine Person), die Brennweite bleibt.
 */
export function fahrtAusschnitt(
  cam: VenueCamera,
  sensor: SensorSize,
  squeeze: number | undefined,
  punkt: ZielPunkt,
  schritte = 9,
): FahrtErgebnis | null {
  const travel = rigLimits(cam).travelM;
  if (!(travel > 0) || schritte < 2) return null;
  const proben: FahrtProbe[] = [];
  for (let i = 0; i < schritte; i++) {
    const offsetM = -travel + (2 * travel * i) / (schritte - 1);
    const pos = effectiveCameraPos({ ...cam, trackOffset: offsetM });
    const distanceM = Math.hypot(punkt.x - pos.x, punkt.y - pos.y, punkt.z - cam.z);
    const fov = computeFov(sensor, cam.focalLength, distanceM, cam.extenderActive, squeeze ?? 1);
    proben.push({
      offsetM,
      distanceM,
      widthM: fov.imageWidthAtDistance,
      heightM: fov.imageHeightAtDistance,
      size: shotSize(fov.imageHeightAtDistance),
      personAnteil: PERSON_HEIGHT_M / fov.imageHeightAtDistance,
    });
  }
  const anteile = proben.map((p) => p.personAnteil);
  const minAnteil = Math.min(...anteile);
  const maxAnteil = Math.max(...anteile);
  return { proben, minAnteil, maxAnteil, angeschnitten: maxAnteil > 1, zuKlein: minAnteil < 0.15 };
}

// Inhalt eines Kamerablatts im A4-PDF: welche Bilder (Weit, aktuell, Tele)
// mit welchen Winkeln. Ohne DOM, damit es testbar bleibt; gezeichnet wird in
// components/Export/KameraPdf.
import type { Camera, Lens, VenueCamera } from '../types';
import { kameraBildwinkel } from './bildwinkel';

/** Menue → PDF-Export (components/Export/KameraPdf). */
export const KAMERA_PDF_EVENT = 'multicam-camera-pdf';

export type StufenArt = 'wide' | 'current' | 'tele' | 'fixed';

export interface BlattStufe {
  art: StufenArt;
  /** Brennweite am Objektiv (ohne Extender), mm. */
  focalLength: number;
  hDeg: number;
  vDeg: number;
  /** Bildbreite in Fokusentfernung, m. */
  breiteM: number;
}

/** Unterschied, ab dem die aktuelle Brennweite ein eigenes Bild bekommt (mm). */
const GLEICH_MM = 0.05;

/**
 * Die Bilder eines Kamerablatts: Weit- und Teleende der Optik und die
 * aktuelle Brennweite, wenn sie an keinem Ende steht. Eine Festbrennweite hat
 * nur ein Bild. `null`, wenn Kamera oder Optik nicht im Katalog sind.
 */
export function blattStufen(
  cam: VenueCamera,
  katalog: { customCameras: Camera[]; customLenses: Lens[] },
): { stufen: BlattStufe[]; camDef: Camera; lensDef: Lens } | null {
  const jetzt = kameraBildwinkel(cam, katalog);
  if (!jetzt) return null;
  const { camDef, lensDef } = jetzt;
  const stufe = (art: StufenArt, focalLength: number): BlattStufe => {
    const bw = kameraBildwinkel({ ...cam, focalLength }, katalog)!;
    return { art, focalLength, hDeg: bw.hDeg, vDeg: bw.vDeg, breiteM: bw.fov.imageWidthAtDistance };
  };
  const min = lensDef.focalLengthMin;
  const max = lensDef.focalLengthMax;
  if (!(max - min > GLEICH_MM)) return { stufen: [stufe('fixed', cam.focalLength)], camDef, lensDef };
  const stufen = [stufe('wide', min)];
  if (Math.abs(cam.focalLength - min) > GLEICH_MM && Math.abs(cam.focalLength - max) > GLEICH_MM) {
    stufen.push(stufe('current', cam.focalLength));
  }
  stufen.push(stufe('tele', max));
  return { stufen, camDef, lensDef };
}

/**
 * Hoehe eines Vorschaubilds auf der Seite: `n` Bilder teilen sich `verfuegbar`
 * Pixel samt Beschriftung und Abstand; breiter als `maxBreite` wird keins.
 */
export function bildGroesse(n: number, verfuegbar: number, maxBreite: number, beschriftung = 40, abstand = 18): { w: number; h: number } {
  const h = Math.max(60, Math.floor(verfuegbar / Math.max(1, n) - beschriftung - abstand));
  const w = Math.min(maxBreite, Math.floor((h * 16) / 9));
  return { w, h: Math.round((w * 9) / 16) };
}

/**
 * Schwenk und Neige fuer das PDF-Bild einer Stufe: die der Kamera plus der
 * Versatz fuer Weit oder Tele (#286). `aktuell` und `fixed` bleiben unveraendert.
 */
export function stufenBlick(cam: Pick<VenueCamera, 'pan' | 'tilt' | 'pdfAusschnitt'>, art: StufenArt): { pan: number; tilt: number } {
  const v = art === 'wide' || art === 'tele' ? cam.pdfAusschnitt?.[art] : undefined;
  return { pan: cam.pan + (v?.pan ?? 0), tilt: cam.tilt + (v?.tilt ?? 0) };
}

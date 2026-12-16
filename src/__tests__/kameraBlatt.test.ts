import { describe, expect, it } from 'vitest';
import { bildGroesse, blattStufen, stufenBlick } from '../utils/kameraBlatt';
import type { VenueCamera } from '../types';

const katalog = { customCameras: [], customLenses: [] };
const kamera = (lensId: string, focalLength: number) =>
  ({ cameraId: 'sony-hdc-3500', lensId, focalLength, focusDistance: 10, extenderActive: 1 }) as unknown as VenueCamera;

describe('Kamerablatt im A4-PDF', () => {
  it('Zoom: Weit- und Teleende, dazu die aktuelle Brennweite dazwischen', () => {
    const b = blattStufen(kamera('fuj-ua80x9', 120), katalog)!;
    expect(b.stufen.map((s) => s.art)).toEqual(['wide', 'current', 'tele']);
    expect(b.stufen[0].focalLength).toBe(b.lensDef.focalLengthMin);
    expect(b.stufen[2].focalLength).toBe(b.lensDef.focalLengthMax);
    // Weit sieht mehr als Tele, die Bildbreite schrumpft mit.
    expect(b.stufen[0].hDeg).toBeGreaterThan(b.stufen[1].hDeg);
    expect(b.stufen[1].hDeg).toBeGreaterThan(b.stufen[2].hDeg);
    expect(b.stufen[0].breiteM).toBeGreaterThan(b.stufen[2].breiteM);
  });

  it('steht die Optik an einem Ende, gibt es kein doppeltes Bild', () => {
    const b = blattStufen(kamera('fuj-ua80x9', 9), katalog)!;
    expect(b.stufen.map((s) => s.art)).toEqual(['wide', 'tele']);
  });

  it('Festbrennweite: ein Bild', () => {
    const b = blattStufen({ ...kamera('sony-fe-24gm', 24), cameraId: 'sony-fr7' }, katalog)!;
    expect(b.stufen.map((s) => s.art)).toEqual(['fixed']);
  });

  it('unbekannte Kamera oder Optik: kein Blatt', () => {
    expect(blattStufen(kamera('gibt-es-nicht', 50), katalog)).toBeNull();
  });

  it('Bilder passen samt Beschriftung auf die Seite, 16:9, nie breiter als erlaubt', () => {
    for (const n of [1, 2, 3]) {
      const { w, h } = bildGroesse(n, 1200, 1100);
      expect(n * (h + 40 + 18)).toBeLessThanOrEqual(1200 + 1);
      expect(w).toBeLessThanOrEqual(1100);
      expect(Math.abs(w / h - 16 / 9)).toBeLessThan(0.02);
    }
  });

  it('PDF-Ausschnitt: Versatz nur fuer Weit und Tele (#286)', () => {
    const c = { pan: 10, tilt: -5, pdfAusschnitt: { wide: { pan: 3, tilt: -2 } } };
    expect(stufenBlick(c, 'wide')).toEqual({ pan: 13, tilt: -7 });
    expect(stufenBlick(c, 'tele')).toEqual({ pan: 10, tilt: -5 });
    expect(stufenBlick(c, 'current')).toEqual({ pan: 10, tilt: -5 });
  });
});

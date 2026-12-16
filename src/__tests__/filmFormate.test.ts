import { describe, expect, it } from 'vitest';
import { SENSORS } from '../data/cameras';
import { computeFov } from '../utils/fov';

describe('Analoge Aufnahmeformate (#294)', () => {
  const film = Object.entries(SENSORS).filter(([k]) => k.startsWith('FILM_'));
  it('16 mm bis IMAX sind vorhanden und wachsen mit dem Format', () => {
    const keys = film.map(([k]) => k);
    for (const k of ['FILM_16', 'FILM_S16', 'FILM_35_ACADEMY', 'FILM_65', 'FILM_IMAX']) expect(keys).toContain(k);
    expect(SENSORS.FILM_IMAX.widthMm).toBeGreaterThan(SENSORS.FILM_65.widthMm);
    expect(SENSORS.FILM_65.widthMm).toBeGreaterThan(SENSORS.FILM_35_ACADEMY.widthMm);
    expect(SENSORS.FILM_35_ACADEMY.widthMm).toBeGreaterThan(SENSORS.FILM_16.widthMm);
  });
  it('Cropfaktor passt zur Diagonale (Vollformat 43,27 mm)', () => {
    for (const [, s] of film) expect(Math.abs(s.cropFactor - 43.27 / Math.hypot(s.widthMm, s.heightMm))).toBeLessThan(0.01);
  });
  it('gleiche Brennweite: groesseres Format, weiterer Winkel', () => {
    const w = (s: keyof typeof SENSORS) => computeFov(SENSORS[s], 50, 10).horizontalDeg;
    expect(w('FILM_IMAX')).toBeGreaterThan(w('FILM_65'));
    expect(w('FILM_65')).toBeGreaterThan(w('FILM_16'));
  });
});

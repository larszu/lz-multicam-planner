import { describe, expect, it } from 'vitest';
import { fahrtAusschnitt } from '../utils/fahrtAusschnitt';
import { kameraBerichtHtml } from '../utils/kameraBericht';
import { SENSORS } from '../data/cameras';
import type { VenueCamera } from '../types';

const dolly = { x: 0, y: 0, z: 1.4, pan: 0, tilt: 0, focalLength: 50, extenderActive: 1, mountType: 'dolly', cameraId: 'sony-hdc-3500', lensId: 'fuj-ua80x9', focusDistance: 5 } as unknown as VenueCamera;

describe('Fahrt und Bericht (#294)', () => {
  it('Dolly auf eine Person zu: Anteil waechst, Person wird angeschnitten', () => {
    const r = fahrtAusschnitt({ ...dolly, rigRotation: 0 }, SENSORS.S35, 1, { x: 4, y: 0, z: 0.85 })!;
    expect(r.proben).toHaveLength(9);
    expect(r.proben[0].distanceM).toBeGreaterThan(r.proben[8].distanceM);
    expect(r.maxAnteil).toBeGreaterThan(r.minAnteil);
    expect(r.angeschnitten).toBe(r.maxAnteil > 1);
  });
  it('ohne Fahrweg: null', () => {
    expect(fahrtAusschnitt({ ...dolly, mountType: 'fixed' } as VenueCamera, SENSORS.S35, 1, { x: 4, y: 0, z: 1 })).toBeNull();
  });
  it('Bericht traegt Marke, Titel und maskiert Text', () => {
    const h = kameraBerichtHtml([{ ...dolly, label: 'A<1>' }], { customCameras: [], customLenses: [] }, { titel: 'Set', datum: '1.1.', version: '1' });
    expect(h).toContain('Lars Zumpe Medienproduktion');
    expect(h).toContain('A&lt;1&gt;');
    expect(h).toContain('Sony HDC-3500');
  });
});

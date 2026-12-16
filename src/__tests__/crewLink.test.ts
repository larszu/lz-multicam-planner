import { describe, expect, it } from 'vitest';
import { crewKarte, crewKarteAktuell, crewLinkFragment, crewLinkLesen, materialCsv, materialliste, planStand, zuteilungCsv } from '../utils/crewLink';
import type { VenueCamera } from '../types';

const k = { customCameras: [], customLenses: [] };
const cam = (id: string, extra: Partial<VenueCamera> = {}) =>
  ({ id, label: `Kamera ${id}`, x: 1, y: 2, z: 1.4, pan: 10, tilt: -3, focalLength: 50, extenderActive: 1, mountType: 'tripod', cameraId: 'sony-hdc-3500', lensId: 'fuj-ua80x9', focusDistance: 5, ...extra }) as unknown as VenueCamera;

describe('Crew-Link (#290)', () => {
  const cams = [cam('a', { crew: { bediener: 'Max', kapitel: 'Akt 1', zubehoer: ['Sonnenblende', 'Zoomgriff'] } }), cam('b')];
  it('Karte traegt Optik, Winkel, Position und Zuteilung', () => {
    const c = crewKarte(cams, 0, 'Set', k)!;
    expect(c.bediener).toBe('Max');
    expect(c.body).toContain('HDC-3500');
    expect(c.hGrad).toBeGreaterThan(0);
    expect(crewKarte(cams, 5, 'Set', k)).toBeNull();
  });
  it('Link geht ohne Server hin und zurueck, auch mit Umlauten', () => {
    const c = crewKarte([cam('a', { label: 'Kamera Ü', crew: { bediener: 'Jörg' } })], 0, 'Fête', k)!;
    expect(crewLinkLesen(crewLinkFragment(c))).toEqual(c);
    expect(crewLinkLesen('#crew=kaputt!')).toBeNull();
    expect(crewLinkLesen('#x=1')).toBeNull();
  });
  it('Stand erkennt Umplanung', () => {
    const c = crewKarte(cams, 0, 'Set', k)!;
    expect(crewKarteAktuell(c, cams)).toBe(true);
    expect(crewKarteAktuell(c, [{ ...cams[0], x: 9 }, cams[1]])).toBe(false);
    expect(planStand(cams)).toBe(planStand([...cams]));
  });
  it('Materialliste zaehlt gleiche Teile und nennt die Kameras', () => {
    const m = materialliste(cams, k);
    const body = m.find((z) => z.art === 'Body')!;
    expect(body.anzahl).toBe(2);
    expect(body.kameras).toEqual([1, 2]);
    expect(m.some((z) => z.art === 'Zubehör' && z.name === 'Zoomgriff')).toBe(true);
    expect(materialCsv(m).split('\n')[0]).toBe('Art;Name;Anzahl;Kameras');
    expect(zuteilungCsv([crewKarte(cams, 0, 'Set', k)!]).split('\n')).toHaveLength(2);
  });
});

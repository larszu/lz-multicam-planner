import { describe, expect, it } from 'vitest';
import { aenderungenHtml, planAenderungen, standAusDatei } from '../utils/planAenderungen';
import type { ReferencePerson, VenueCamera } from '../types';

const cam = (id: string, extra: Partial<VenueCamera> = {}) => ({ id, label: id, x: 1, y: 1, z: 1.4, pan: 0, tilt: 0, focalLength: 50, ...extra }) as unknown as VenueCamera;
const person = (id: string, x = 0) => ({ id, label: id, x, y: 0, height: 1.8, objectType: 'person' }) as unknown as ReferencePerson;

describe('Planänderungen (#293)', () => {
  const alt = { cameras: [cam('a', { crew: { bediener: 'Max' } }), cam('b')], persons: [person('p')] };
  it('erkennt neu, entfernt, geändert mit Feldern und betroffenem Bediener', () => {
    const neu = { cameras: [cam('a', { x: 3, crew: { bediener: 'Max' } }), cam('c')], persons: [person('p', 2)] };
    const l = planAenderungen(alt, neu);
    const a = l.find((x) => x.id === 'a')!;
    expect(a.art).toBe('geändert');
    expect(a.felder).toEqual([{ feld: 'x', alt: '1', neu: '3' }]);
    expect(a.betroffen).toBe('Max');
    expect(l.find((x) => x.id === 'b')!.art).toBe('entfernt');
    expect(l.find((x) => x.id === 'c')!.art).toBe('neu');
    expect(l.find((x) => x.id === 'p')!.felder[0].feld).toBe('x');
  });
  it('gleicher Stand: keine Änderungen', () => {
    expect(planAenderungen(alt, alt)).toEqual([]);
    expect(aenderungenHtml([], { titel: 'T', datum: 'd' })).toContain('Keine Änderungen');
  });
  it('HTML maskiert Namen', () => {
    const l = planAenderungen({ cameras: [], persons: [] }, { cameras: [cam('x', { label: '<b>' })], persons: [] });
    expect(aenderungenHtml(l, { titel: 'T', datum: 'd' })).toContain('&lt;b&gt;');
  });
  it('liest Projekt und .avplan, sonst null', () => {
    expect(standAusDatei(JSON.stringify({ cameras: [cam('a')] }))!.cameras).toHaveLength(1);
    expect(standAusDatei(JSON.stringify({ domains: { cameras: { cameras: [cam('a')] } } }))!.cameras).toHaveLength(1);
    expect(standAusDatei('{"x":1}')).toBeNull();
    expect(standAusDatei('{')).toBeNull();
  });
});

import { planZusammenfuehren } from '../utils/planAenderungen';

describe('Zusammenführen ohne stilles Überschreiben (#293)', () => {
  const a = (id: string, extra: Partial<VenueCamera> = {}) => ({ id, label: id, x: 1, y: 1, z: 1, pan: 0, tilt: 0, focalLength: 50, ...extra }) as unknown as VenueCamera;
  it('Neues kommt dazu, Abweichendes bleibt lokal und wird gemeldet', () => {
    const lokal = { cameras: [a('1'), a('2', { x: 5 })], persons: [] };
    const fremd = { cameras: [a('2', { x: 9 }), a('3')], persons: [] };
    const z = planZusammenfuehren(lokal, fremd);
    expect(z.cameras.map((c) => c.id)).toEqual(['1', '2', '3']);
    expect(z.cameras.find((c) => c.id === '2')!.x).toBe(5);
    expect(z.konflikte.map((k) => k.id)).toEqual(['2']);
    expect(z.hinzugefuegt.map((k) => k.id)).toEqual(['3']);
  });
  it('gleicher Stand: nichts zu tun', () => {
    const s = { cameras: [a('1')], persons: [] };
    const z = planZusammenfuehren(s, s);
    expect(z.konflikte).toEqual([]);
    expect(z.hinzugefuegt).toEqual([]);
  });
});

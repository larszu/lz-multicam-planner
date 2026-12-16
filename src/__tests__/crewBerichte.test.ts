import { describe, expect, it } from 'vitest';
import { inventarCsv, kabelCsv, kabelEtiketten, lichtCsv, mikrofonCsv } from '../utils/crewBerichte';
import type { ReferencePerson, VenueCamera } from '../types';

const cams = [{ id: 'a', label: 'Kamera A' }, { id: 'b', label: 'Kamera B' }] as unknown as VenueCamera[];
const mic = (id: string, x: number) => ({ id, label: `Mic ${id}`, x, y: 1, objectType: 'mic-stand' }) as unknown as ReferencePerson;

describe('Weitere Crew-Berichte (#290)', () => {
  it('Kabel: je Kamera drei Strecken, beide Enden mit derselben Kennung', () => {
    const e = kabelEtiketten(cams);
    expect(e).toHaveLength(6);
    expect(e[0].kabel).toBe('K1-VID');
    expect(e[0].endeA.startsWith('K1-VID')).toBe(true);
    expect(e[0].endeB.startsWith('K1-VID')).toBe(true);
    expect(kabelCsv(e).split('\n')).toHaveLength(7);
  });
  it('Mikrofone und Inventar', () => {
    const ps = [mic('1', 2), { ...mic('2', 3), objectType: 'person' } as ReferencePerson];
    expect(mikrofonCsv(ps).split('\n')).toHaveLength(2);
    expect(inventarCsv([{ art: 'Body', name: 'X', anzahl: 2, kameras: [1, 2] }], ps)).toContain('Mikrofonstativ;1');
  });
  it('Licht zaehlt nach Typ, ohne Lichtplan nur die Kopfzeile', () => {
    const l = { fixtures: [{ x: 1, y: 1, fixture: { name: 'Par' } }, { x: 2, y: 1, fixture: { name: 'Par' } }, { x: 3, y: 1, fixture: { name: 'Spot' } }] };
    expect(lichtCsv(l)).toContain('Par;2');
    expect(lichtCsv(null)).toBe('Lampe;Anzahl');
  });
});

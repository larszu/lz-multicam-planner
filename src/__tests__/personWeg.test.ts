import { describe, expect, it } from 'vitest';
import { personAnZeit, personenAnZeit, wegpunktDazu } from '../utils/personWeg';
import type { ReferencePerson } from '../types';

const weg = [{ t: 0, x: 0, y: 0 }, { t: 10, x: 10, y: 4 }];

describe('Personenwege (#291)', () => {
  it('linear dazwischen, davor und danach stehend', () => {
    expect(personAnZeit(weg, 5)).toEqual({ x: 5, y: 2 });
    expect(personAnZeit(weg, -1)).toEqual({ x: 0, y: 0 });
    expect(personAnZeit(weg, 99)).toEqual({ x: 10, y: 4 });
    expect(personAnZeit(undefined, 3)).toBeNull();
  });
  it('unsortierte und ungueltige Punkte werden bereinigt', () => {
    expect(personAnZeit([{ t: 10, x: 10, y: 0 }, { t: NaN, x: 1, y: 1 }, { t: 0, x: 0, y: 0 }], 5)).toEqual({ x: 5, y: 0 });
  });
  it('liefert nur Personen, die sich bewegen muessen', () => {
    const ps = [{ id: 'a', x: 0, y: 0, weg }, { id: 'b', x: 1, y: 1 }, { id: 'c', x: 5, y: 2, weg }] as unknown as ReferencePerson[];
    expect(personenAnZeit(ps, 5)).toEqual([{ id: 'a', x: 5, y: 2 }]);
  });
  it('neuer Wegpunkt 5 s nach dem letzten', () => {
    expect(wegpunktDazu({ x: 1, y: 2 }).map((p) => p.t)).toEqual([0]);
    expect(wegpunktDazu({ x: 1, y: 2, weg }).map((p) => p.t)).toEqual([0, 10, 15]);
  });
});

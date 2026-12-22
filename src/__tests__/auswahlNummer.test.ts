import { describe, expect, it } from 'vitest';
import { useStore } from '../store/useStore';
import type { ReferencePerson, VenueCamera } from '../types';
import { einfuegen, kopiere, naechsterKameraName, naechsterName } from '../utils/auswahl';

// #269 — kopierte Stuehle trugen dieselbe Nummer wie das Original.
const stuhl = (id: string, label: string): ReferencePerson =>
  ({ id, label, x: 1, y: 1, height: 0.9, width: 0.5, objectType: 'chair' }) as ReferencePerson;

describe('Nummern beim Kopieren (#269)', () => {
  it('kopierte Stühle bekommen die nächste freie Nummer, auch beim zweiten Einfügen', () => {
    const plan = [stuhl('s1', 'Chair 1'), stuhl('s2', 'Chair 2')];
    const clip = kopiere({ cameraIds: [], personIds: ['s1', 's2'] }, [], plan);
    let n = 0;
    const ctx = { camId: () => 'c', personId: () => `p${n++}`, stufe: 1, breiteM: 20, tiefeM: 20, kameraNamen: [], farben: ['#fff'] };
    expect(einfuegen(clip, ctx).persons.map((p) => p.label)).toEqual(['Chair 3', 'Chair 4']);
    expect(einfuegen(clip, { ...ctx, stufe: 2 }).persons.map((p) => p.label)).toEqual(['Chair 5', 'Chair 6']);
  });

  it('zählt je Stamm weiter und hängt sonst eine Nummer an', () => {
    expect(naechsterName('Chair 1', new Set(['Chair 1', 'Chair 7', 'Table 9']))).toBe('Chair 8');
    expect(naechsterName('Lectern', new Set(['Lectern']))).toBe('Lectern 2');
  });
});

// Nach Loeschen von CAM 2 hiess die naechste Kamera wieder wie CAM 3.
describe('Name einer neuen Kamera', () => {
  it('liegt über der höchsten vergebenen Nummer', () => {
    expect(naechsterKameraName([])).toBe('CAM 1');
    expect(naechsterKameraName(['CAM 1', 'CAM 2'])).toBe('CAM 3');
    expect(naechsterKameraName(['CAM 1', 'CAM 3'])).toBe('CAM 4');
    expect(naechsterKameraName(['cam-7 Ersatz', 'Kamera 2'])).toBe('CAM 8');
  });

  it('andere Zahlen im Namen zählen nicht, die Zahl der Kameras schon', () => {
    expect(naechsterKameraName(['Sony HDC-5500'])).toBe('CAM 2');
    expect(naechsterKameraName(['Totale', 'Kran'])).toBe('CAM 3');
  });

  it('mehrere eingefügte Kameras bekommen verschiedene Namen', () => {
    const cam = (id: string, label: string) => ({ id, label, x: 1, y: 1, z: 1.5 }) as VenueCamera;
    const plan = [cam('a', 'CAM 1'), cam('c', 'CAM 3')];
    const clip = kopiere({ cameraIds: ['a', 'c'], personIds: [] }, plan, []);
    const ctx = { camId: () => 'x', personId: () => 'p', stufe: 1, breiteM: 20, tiefeM: 20, kameraNamen: plan.map((c) => c.label), farben: ['#fff'] };
    expect(einfuegen(clip, ctx).cameras.map((c) => c.label)).toEqual(['CAM 4', 'CAM 5']);
  });

  it('Anlegen, Duplizieren und Einfügen im Plan ergeben keinen Namen zweimal', () => {
    const s = () => useStore.getState();
    useStore.setState({ cameras: [] });
    s().addCamera();
    s().addCamera();
    s().addCamera();
    s().removeCamera(s().cameras[1].id);
    s().addCamera();
    s().duplicateCamera(s().cameras[0].id);
    expect(s().cameras.map((c) => c.label)).toEqual(['CAM 1', 'CAM 3', 'CAM 4', 'CAM 5']);
  });
});

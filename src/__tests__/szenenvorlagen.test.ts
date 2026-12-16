import { describe, expect, it } from 'vitest';
import { vorlageLoeschen, vorlageSpeichern, vorlagenLesen } from '../utils/szenenvorlagen';

const speicher = (): Storage => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } as unknown as Storage;
};

describe('Szenenvorlagen (#291)', () => {
  it('speichern, ersetzen gleichnamiger, lesen, loeschen', () => {
    const s = speicher();
    expect(vorlagenLesen(s)).toEqual([]);
    vorlageSpeichern(s, 'Probe', { a: 1 });
    vorlageSpeichern(s, 'Probe', { a: 2 });
    const l = vorlagenLesen<{ a: number }>(s);
    expect(l).toHaveLength(1);
    expect(l[0].datei.a).toBe(2);
    expect(vorlageLoeschen(s, l[0].id)).toEqual([]);
  });
  it('leerer Name und kaputter Speicher', () => {
    const s = speicher();
    expect(vorlageSpeichern(s, '  ', {})).toBeNull();
    s.setItem('multicam-scene-templates', '{kaputt');
    expect(vorlagenLesen(s)).toEqual([]);
  });
});

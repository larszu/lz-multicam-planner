import { describe, expect, it } from 'vitest';
import { CAMERAS } from '../data/cameras';
import { LENSES } from '../data/lenses';
import { optikPaketErstellen, optikPaketLesen, optikPaketNeu, optikPaketText } from '../utils/optikPaket';

describe('Optik-Paket (#289)', () => {
  const paket = optikPaketErstellen(CAMERAS, LENSES, 'test', '2026-12-16T00:00:00Z');
  it('Hin und zurueck: der ganze Katalog bleibt gleich', () => {
    const r = optikPaketLesen(optikPaketText(paket));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.paket.cameras).toHaveLength(CAMERAS.length);
      expect(r.paket.lenses.map((l) => l.id)).toEqual(LENSES.map((l) => l.id));
      expect(r.paket.cameras[0]).toEqual(JSON.parse(JSON.stringify(CAMERAS[0])));
    }
  });
  it('lehnt Fremdes, zu neue Versionen und kaputte Eintraege ab', () => {
    expect(optikPaketLesen('{').ok).toBe(false);
    expect(optikPaketLesen('{"format":"x"}').ok).toBe(false);
    expect(optikPaketLesen(JSON.stringify({ ...paket, version: 99 })).ok).toBe(false);
    expect(optikPaketLesen(JSON.stringify({ ...paket, lenses: [{ id: 'a', model: 'b', focalLengthMin: 50, focalLengthMax: 20 }] })).ok).toBe(false);
    expect(optikPaketLesen(JSON.stringify({ ...paket, cameras: [CAMERAS[0], CAMERAS[0]] })).ok).toBe(false);
  });
  it('Zusammenfuehren nennt nur Fehlendes', () => {
    const n = optikPaketNeu(paket, CAMERAS.slice(1), LENSES);
    expect(n.cameras.map((c) => c.id)).toEqual([CAMERAS[0].id]);
    expect(n.lenses).toHaveLength(0);
  });
});

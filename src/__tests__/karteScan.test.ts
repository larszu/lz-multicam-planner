import { describe, expect, it } from 'vitest';
import { bildZuPlan, glbAbmessungen, kartenMassstab, referenzPruefung } from '../utils/karteScan';

function glb(json: object): ArrayBuffer {
  const bytes = new TextEncoder().encode(JSON.stringify(json));
  const pad = (4 - (bytes.length % 4)) % 4;
  const len = bytes.length + pad;
  const buf = new ArrayBuffer(20 + len);
  const dv = new DataView(buf);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, 20 + len, true);
  dv.setUint32(12, len, true);
  dv.setUint32(16, 0x4e4f534a, true);
  new Uint8Array(buf, 20).set(bytes);
  new Uint8Array(buf, 20 + bytes.length, pad).fill(0x20);
  return buf;
}

describe('Karte und Raumscan (#292)', () => {
  it('Massstab aus Strecke bekannter Laenge', () => {
    const k = kartenMassstab({ x: 0, y: 0 }, { x: 300, y: 400 }, 50)!;
    expect(k.meterJePixel).toBeCloseTo(0.1);
    expect(kartenMassstab({ x: 1, y: 1 }, { x: 1, y: 1 }, 5)).toBeNull();
  });
  it('Nordrichtung dreht das Bild in den Plan', () => {
    const k = kartenMassstab({ x: 0, y: 0 }, { x: 100, y: 0 }, 10, 90)!;
    const p = bildZuPlan({ x: 100, y: 0 }, k);
    expect(p.x).toBeCloseTo(0);
    expect(Math.abs(p.y)).toBeCloseTo(10);
  });
  it('Referenzpruefung: Urteil nach der groessten Abweichung', () => {
    expect(referenzPruefung(10, 10.1, 10.0)!.urteil).toBe('ok');
    expect(referenzPruefung(10, 10.3, null)!.urteil).toBe('warn');
    expect(referenzPruefung(10, 10.1, 11)!.urteil).toBe('bad');
    expect(referenzPruefung(0, 1, 1)).toBeNull();
    expect(referenzPruefung(10, null, null)).toBeNull();
  });
  it('GLB: Massse aus POSITION-Grenzen, Transformationen werden gemeldet', () => {
    const base = {
      accessors: [{ min: [0, 0, 0], max: [6, 2.5, 4] }, { min: [-1, 0, 0], max: [5, 2.5, 4.5] }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }, { primitives: [{ attributes: { POSITION: 1 } }] }],
    };
    const m = glbAbmessungen(glb(base))!;
    expect(m.breiteM).toBeCloseTo(7);
    expect(m.hoeheM).toBeCloseTo(2.5);
    expect(m.tiefeM).toBeCloseTo(4.5);
    expect(m.transformiert).toBe(false);
    expect(glbAbmessungen(glb({ ...base, nodes: [{ scale: [2, 2, 2] }] }))!.transformiert).toBe(true);
    expect(glbAbmessungen(new ArrayBuffer(8))).toBeNull();
  });
});

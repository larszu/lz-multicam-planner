import { describe, it, expect } from 'vitest';
import { ebeneAlsWaende, ebenenListe, gedrehteLage, ohneEbenen, winkelNorm } from '../lib/planBearbeiten';
import { fromVenueExchange } from '../utils/venueExchange';
import { alsHintergrundPlan, dxfMeterBreite } from '../lib/hintergrundPlan';
import type { VektorZeichnung } from '../avplan/floorplan';

const plan = { widthPx: 2000, heightPx: 1000, scaleX: 0.01, scaleY: 0.01, offsetX: 2, offsetY: 3 };

describe('turning the floor plan', () => {
  it('a quarter turn swaps the sides and keeps the centre', () => {
    const l = gedrehteLage(plan, 90);
    expect(l.widthPx).toBe(1000);
    expect(l.heightPx).toBe(2000);
    expect(l.offsetX + (l.widthPx * l.scale) / 2).toBeCloseTo(2 + 10);
    expect(l.offsetY + (l.heightPx * l.scale) / 2).toBeCloseTo(3 + 5);
  });

  it('an odd angle grows the bounding box and never exceeds the pixel cap', () => {
    const l = gedrehteLage(plan, 30, 2000);
    expect(l.widthPx * l.scale).toBeCloseTo(20 * Math.cos(Math.PI / 6) + 10 * 0.5);
    expect(Math.max(l.widthPx, l.heightPx)).toBeLessThanOrEqual(2000);
  });

  it('normalises angles', () => {
    expect(winkelNorm(-90)).toBe(270);
    expect(winkelNorm(450)).toBe(90);
  });
});

describe('DXF layers and scale', () => {
  const z: VektorZeichnung = {
    quelle: 'dxf', breite: 40000, hoehe: 20000, meterJeEinheit: 0.001, texte: [],
    pfade: [
      { teile: [[{ x: 0, y: 0 }, { x: 1, y: 1 }]], zu: [false], kurve: false, gefuellt: false, gezogen: true, breite: 0, ebene: 'WALLS' },
      { teile: [[{ x: 0, y: 0 }, { x: 2, y: 2 }]], zu: [false], kurve: false, gefuellt: false, gezogen: true, breite: 0, ebene: 'WALLS' },
      { teile: [[{ x: 0, y: 0 }, { x: 3, y: 3 }]], zu: [false], kurve: false, gefuellt: false, gezogen: true, breite: 0, ebene: 'FURNITURE' },
    ],
  };

  it('lists the layers with their line count', () => {
    expect(ebenenListe(z)).toEqual([{ name: 'FURNITURE', linien: 1 }, { name: 'WALLS', linien: 2 }]);
  });

  it('hides layers without changing the drawing extent', () => {
    const ohne = ohneEbenen(z, ['FURNITURE']);
    expect(ohne.pfade).toHaveLength(2);
    expect(ohne.breite).toBe(z.breite);
    expect(ohneEbenen(z, [])).toBe(z);
  });

  it('a DXF with units lands at its real size', () => {
    expect(dxfMeterBreite(z)).toBe(40);
    expect(dxfMeterBreite({ ...z, meterJeEinheit: undefined })).toBeUndefined();
    const bg = alsHintergrundPlan({ src: 'x', name: 'a.dxf', naturalWidth: 3000, naturalHeight: 1500, art: 'bild', seiten: 1, seite: 0 }, 20, 40);
    expect(bg.widthPx * bg.scaleX).toBeCloseTo(40);
  });
});

describe('DXF layer lines as walls (#223)', () => {
  const linie = (pkte: [number, number][], ebene: string, extra: Partial<VektorZeichnung['pfade'][number]> = {}) => ({
    teile: [pkte.map(([x, y]) => ({ x, y }))], zu: [false], kurve: false, gefuellt: false, gezogen: true, breite: 0, ebene, ...extra,
  });
  // 20 m x 10 m in Millimetern, Ursprung bei 1000/500.
  const z: VektorZeichnung = {
    quelle: 'dxf', breite: 20000, hoehe: 10000, minX: 1000, minY: 500, meterJeEinheit: 0.001, texte: [],
    pfade: [
      linie([[1000, 500], [21000, 500], [21000, 10500]], 'WAENDE'),
      linie([[21000, 500], [1000, 500]], 'WAENDE'), // dieselbe Strecke rueckwaerts
      linie([[5000, 5000], [5100, 5000]], 'WAENDE'), // 10 cm: Bemassungsstrich
      linie([[2000, 2000], [3000, 3000]], 'WAENDE', { kurve: true }), // Tuerschwenk
      linie([[1000, 10500], [21000, 10500]], 'MOEBEL'),
    ],
  };
  // 1000 px breit, 2 cm je Pixel, bei 2 m / 3 m im Venue.
  const plan = { widthPx: 1000, heightPx: 500, scaleX: 0.02, scaleY: 0.02, offsetX: 2, offsetY: 3 };

  it('turns the straight lines of one layer into walls where the plan lies', () => {
    expect(ebeneAlsWaende(z, 'WAENDE', plan)).toEqual([
      { x1: 2, y1: 3, x2: 22, y2: 3, label: 'WAENDE' },
      { x1: 22, y1: 3, x2: 22, y2: 13, label: 'WAENDE' },
    ]);
  });

  it('follows the plan when it was moved or scaled', () => {
    const [w] = ebeneAlsWaende(z, 'WAENDE', { ...plan, scaleX: 0.01, scaleY: 0.01, offsetX: 0, offsetY: 0 });
    expect(w).toMatchObject({ x1: 0, y1: 0, x2: 10, y2: 0 });
  });

  it('leaves other layers, curves and short ticks out', () => {
    expect(ebeneAlsWaende(z, 'MOEBEL', plan)).toHaveLength(1);
    expect(ebeneAlsWaende(z, 'NICHTDA', plan)).toEqual([]);
    expect(ebeneAlsWaende({ ...z, breite: 0 }, 'WAENDE', plan)).toEqual([]);
  });
});

describe('floor plan source survives the exchange import (#223)', () => {
  it('keeps the file name and kind', () => {
    const r = fromVenueExchange({
      kind: 'venue-exchange', formatVersion: 1, app: 'light-planner', appVersion: '1', exportedAt: '',
      venue: {
        name: 'Halle', widthM: 20, heightM: 10, persons: [], walls: [], stageObjects: [],
        floorPlan: { src: 'data:x', naturalWidth: 100, naturalHeight: 50, widthMeters: 20, heightMeters: 10, offsetX: 0, offsetY: 0, opacity: 0.3, kind: 'pdf', name: 'halle.pdf' },
      },
    } as unknown as Parameters<typeof fromVenueExchange>[0]);
    expect(r.backgroundPlan).toMatchObject({ sourceName: 'halle.pdf', sourceKind: 'pdf', scaleX: 0.2 });
  });
});

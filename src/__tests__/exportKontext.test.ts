// #268: Export lieferte schwarze Bilder und hinterliess eine tote 3D-Ansicht;
// Kameras ohne Katalogeintrag fielen still heraus.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KontextWache, istLeeresBild, kontextWeg } from '../components/Render3D/kontextVerlust';
import { exportBericht } from '../utils/exportBericht';
import { spaltenMassstab } from '../utils/exportSpalten';

describe('spaltenMassstab (Daten-Kachel laeuft nicht mehr in die Fusszeile)', () => {
  it('passende Spalten bleiben in Originalgroesse', () => {
    expect(spaltenMassstab(300, 400, 439, 479)).toBe(1);
  });
  it('zu hohe oder zu breite Spalten werden auf den Platz verkleinert', () => {
    expect(spaltenMassstab(300, 700, 439, 479)).toBeCloseTo(479 / 700);
    expect(spaltenMassstab(600, 300, 450, 479)).toBeCloseTo(0.75);
  });
  it('nie kleiner als das Minimum, leere Spalte bleibt 1', () => {
    expect(spaltenMassstab(300, 5000, 439, 479)).toBe(0.55);
    expect(spaltenMassstab(0, 0, 439, 479)).toBe(1);
  });
});

const t = (_key: string, en: string) => en;
const verlust = () => new Event('webglcontextlost', { cancelable: true });

describe('KontextWache', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('verhindert den Standard (sonst kommt der Kontext nie zurueck) und baut nach Rueckgabe neu auf', () => {
    const ziel = new EventTarget();
    const neu = vi.fn();
    const w = new KontextWache(ziel, neu, 1500);
    const e = verlust();
    ziel.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(w.istVerloren).toBe(true);
    expect(neu).not.toHaveBeenCalled();
    ziel.dispatchEvent(new Event('webglcontextrestored'));
    expect(neu).toHaveBeenCalledTimes(1);
    // Spaeterer Zeitablauf baut nicht ein zweites Mal auf.
    vi.advanceTimersByTime(5000);
    expect(neu).toHaveBeenCalledTimes(1);
  });

  it('baut spaetestens nach der Wartezeit neu auf, auch ohne Rueckgabe', () => {
    const ziel = new EventTarget();
    const neu = vi.fn();
    new KontextWache(ziel, neu, 1500);
    ziel.dispatchEvent(verlust());
    vi.advanceTimersByTime(1499);
    expect(neu).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(neu).toHaveBeenCalledTimes(1);
  });

  it('reagiert nach dem Abmelden auf nichts mehr', () => {
    const ziel = new EventTarget();
    const neu = vi.fn();
    const w = new KontextWache(ziel, neu, 100);
    w.abmelden();
    ziel.dispatchEvent(verlust());
    vi.advanceTimersByTime(1000);
    expect(neu).not.toHaveBeenCalled();
  });

  it('Rueckgabe ohne vorherigen Verlust baut nicht neu auf', () => {
    const ziel = new EventTarget();
    const neu = vi.fn();
    new KontextWache(ziel, neu);
    ziel.dispatchEvent(new Event('webglcontextrestored'));
    expect(neu).not.toHaveBeenCalled();
  });
});

describe('kontextWeg', () => {
  it('liest isContextLost und wertet einen werfenden Renderer als weg', () => {
    expect(kontextWeg({ getContext: () => ({ isContextLost: () => false }) })).toBe(false);
    expect(kontextWeg({ getContext: () => ({ isContextLost: () => true }) })).toBe(true);
    expect(kontextWeg({ getContext: () => { throw new Error('weg'); } })).toBe(true);
  });
});

describe('istLeeresBild', () => {
  it('erkennt durchsichtige und schwarze Kopien als leer', () => {
    expect(istLeeresBild(new Uint8ClampedArray(64))).toBe(true);
    const schwarz = new Uint8ClampedArray(64);
    for (let i = 3; i < 64; i += 4) schwarz[i] = 255;
    expect(istLeeresBild(schwarz)).toBe(true);
  });
  it('ein einziges sichtbares Pixel reicht fuer „nicht leer"', () => {
    const px = new Uint8ClampedArray(64);
    for (let i = 3; i < 64; i += 4) px[i] = 255;
    px[40] = 30;
    expect(istLeeresBild(px)).toBe(false);
  });
});

describe('exportBericht', () => {
  it('meldet nichts, wenn alles vollstaendig ist', () => {
    expect(exportBericht([{ label: 'CAM 1', ergebnis: { ok: true, fehlend: [] } }], t)).toBeNull();
    expect(exportBericht([], t)).toBeNull();
  });

  it('nennt uebersprungene Kameras mit Grund statt sie still fallen zu lassen', () => {
    const m = exportBericht([
      { label: 'CAM 1', ergebnis: { ok: true, fehlend: [] } },
      { label: 'CAM 2', ergebnis: { ok: false, grund: 'camera' } },
      { label: 'CAM 3', ergebnis: { ok: false, grund: 'lens' } },
    ], t)!;
    expect(m).toContain('Not exported (2):');
    expect(m).toContain('CAM 2: camera model not in the catalog');
    expect(m).toContain('CAM 3: lens not in the catalog');
    expect(m).not.toContain('CAM 1');
  });

  it('nennt fehlende Kacheln und gibt beim 3D-Bild den Hinweis auf den Kontext', () => {
    const m = exportBericht([{ label: 'CAM 1 (wide_8mm)', ergebnis: { ok: true, fehlend: ['3d'] } }], t)!;
    expect(m).toContain('CAM 1 (wide_8mm): 3D view');
    expect(m).toContain('WebGL context');
    const nur2d = exportBericht([{ label: 'CAM 1', ergebnis: { ok: true, fehlend: ['2d'] } }], t)!;
    expect(nur2d).not.toContain('WebGL');
  });
});

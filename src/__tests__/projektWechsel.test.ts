// ───────────────────────────────────────────────────────────────────────────
// Ein anderes Projekt wird geoeffnet, waehrend hier noch ein PDF rechnet, ein
// Export laeuft oder eine Kamerafahrt spielt. Kamera-Ids gibt es in jedem
// Projekt: was danach ankommt, landete sonst bei der gleichnamigen Kamera.
// ───────────────────────────────────────────────────────────────────────────
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COALESCE_MS, history } from '../store/history';
import { beiProjektwechsel, projektMerken } from '../store/projectSave';
import { buildProjectFile, gibBrennweiteZurueck, leiheBrennweite, useStore } from '../store/useStore';
import type { ProjectFile } from '../types';

const s = () => useStore.getState();
const oeffne = (teile: Partial<ProjectFile> = {}) =>
  s().applyProjectFile({ ...buildProjectFile(s()), ...teile } as ProjectFile);

beforeEach(() => s().newProject());

describe('projektMerken', () => {
  it('bleibt gueltig, solange nur bearbeitet wird', () => {
    const nochDa = projektMerken();
    s().addCamera();
    s().setVenue({ ...s().venue, name: 'Stadthalle' });
    expect(nochDa()).toBe(true);
  });

  it.each([
    ['einer Datei', () => oeffne()],
    ['einem neuen Projekt', () => s().newProject()],
  ])('gilt nicht mehr nach %s', (_, wechsel) => {
    const nochDa = projektMerken();
    wechsel();
    expect(nochDa()).toBe(false);
  });
});

describe('beiProjektwechsel', () => {
  it('meldet sich nur beim Wechsel, und nach dem Abmelden gar nicht', () => {
    const f = vi.fn();
    const ab = beiProjektwechsel(f);
    s().addCamera();
    expect(f).not.toHaveBeenCalled();
    oeffne();
    expect(f).toHaveBeenCalledTimes(1);
    ab();
    oeffne();
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe('Neue Ids', () => {
  it('gehen an Kameras vorbei, die am Zaehler vorbei in den Plan kamen', () => {
    s().addCamera();
    const [c] = s().cameras;
    // Zusammenfuehren setzt die Kameras direkt und bringt fremde Ids mit.
    const naechste = `cam-${Number(c.id.replace('cam-', '')) + 1}`;
    useStore.setState({ cameras: [c, { ...c, id: naechste }] });
    s().addCamera();
    const ids = s().cameras.map((k) => k.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('Die Brennweite, die sich der Weit/Tele-Export leiht', () => {
  it('steht nie in dem, was gesichert wird, und trifft kein anderes Projekt', () => {
    s().addCamera();
    const { id, focalLength } = s().cameras[0];
    const gesichert = () => buildProjectFile(s()).cameras[0].focalLength;
    leiheBrennweite(id, focalLength + 11);
    expect([s().cameras[0].focalLength, gesichert()]).toEqual([focalLength + 11, focalLength]);
    gibBrennweiteZurueck();
    expect([s().cameras[0].focalLength, gesichert()]).toEqual([focalLength, focalLength]);

    leiheBrennweite(id, focalLength + 11);
    const b = buildProjectFile(s());
    s().applyProjectFile({ ...b, cameras: [{ ...b.cameras[0], focalLength: focalLength + 5 }] });
    expect(gesichert()).toBe(focalLength + 5);
    gibBrennweiteZurueck();
    expect(s().cameras[0].focalLength).toBe(focalLength + 5);
  });

  it('verstellt keine Kamera, die mitten im Export aus einer Vorlage kam', () => {
    s().addCamera();
    const { id, focalLength } = s().cameras[0];
    leiheBrennweite(id, focalLength + 11);
    useStore.setState({ cameras: [{ ...s().cameras[0], focalLength: focalLength + 5 }] });
    expect(buildProjectFile(s()).cameras[0].focalLength).toBe(focalLength + 5);
    gibBrennweiteZurueck();
    expect(s().cameras[0].focalLength).toBe(focalLength + 5);
  });

  it('ist kein Schritt fuer „Rueckgaengig“', () => {
    vi.useFakeTimers();
    const stop = history.start();
    try {
      s().addCamera();
      vi.advanceTimersByTime(COALESCE_MS + 1);
      const { id, focalLength } = s().cameras[0];
      history.ohneEintrag(() => leiheBrennweite(id, focalLength + 11));
      vi.advanceTimersByTime(COALESCE_MS + 1);
      history.ohneEintrag(gibBrennweiteZurueck);
      expect(s().cameras[0].focalLength).toBe(focalLength);
      history.undo();
      expect(s().cameras).toHaveLength(0);
      history.redo();
      expect(s().cameras[0].focalLength).toBe(focalLength);
    } finally {
      stop();
      vi.useRealTimers();
    }
  });
});

// ───────────────────────────────────────────────────────────────────────────
// Ein anderes Projekt wird geoeffnet, waehrend hier noch ein PDF rechnet, ein
// Export laeuft oder eine Kamerafahrt spielt. Kamera-Ids gibt es in jedem
// Projekt: was danach ankommt, landete sonst bei der gleichnamigen Kamera.
// ───────────────────────────────────────────────────────────────────────────
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { beiProjektwechsel, projektMerken } from '../store/projectSave';
import { buildProjectFile, useStore } from '../store/useStore';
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

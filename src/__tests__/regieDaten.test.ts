import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { REGIE_BEISPIEL } from './support/regieBeispiel';
import type { ProjectFile } from '../types';

class Sockel {
  static OPEN = 1;
  static letzter: Sockel | null = null;
  readyState = 1;
  gesendet: string[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: unknown = null;
  onerror: unknown = null;
  url: string;
  constructor(url: string) { this.url = url; Sockel.letzter = this; }
  send(t: string) { this.gesendet.push(t); }
  close() { this.readyState = 3; }
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  vi.stubGlobal('WebSocket', Sockel);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const laden = async () => {
  const { useStore, buildProjectFile } = await import('../store/useStore');
  const { history } = await import('../store/history');
  const { buildAvPlanExport, regieSceneOf } = await import('../store/avplanExport');
  const { parseAvPlan } = await import('../utils/avplan');
  const { toVenueExchange } = await import('../utils/venueExchange');
  return { useStore, buildProjectFile, history, buildAvPlanExport, regieSceneOf, parseAvPlan, toVenueExchange };
};

const plan = (over: Partial<ProjectFile> = {}): ProjectFile => ({
  formatVersion: 1, appVersion: '4.17.0', projectVersion: 1, savedAt: '2026-12-22T12:00:00.000Z',
  walls: [], backgroundPlan: null, ...structuredClone(REGIE_BEISPIEL), ...over,
});
const JETZT = '2026-12-22T12:00:00.000Z';

describe('Angaben fuer die Auto-Regie im Projekt', () => {
  it('ueberstehen Speichern und Laden', async () => {
    const { useStore, buildProjectFile, regieSceneOf } = await laden();
    useStore.getState().applyProjectFile(plan());
    const vorher = regieSceneOf(useStore.getState(), JETZT);
    useStore.getState().applyProjectFile(JSON.parse(JSON.stringify(buildProjectFile(useStore.getState()))));
    expect(regieSceneOf(useStore.getState(), JETZT)).toEqual(vorher);
    expect(vorher.zones).toHaveLength(3);
  });

  it('eine aeltere Datei ohne die Felder laedt wie bisher', async () => {
    const { useStore } = await laden();
    const p = plan();
    delete p.venue.directorZones;
    p.cameras.forEach((c) => { delete c.drive; delete c.wireless; });
    p.persons.forEach((x) => { delete x.role; });
    useStore.getState().applyProjectFile(p);
    const s = useStore.getState();
    expect(s.venue.directorZones).toBeUndefined();
    expect(s.cameras.every((c) => c.drive === undefined && c.wireless === undefined)).toBe(true);
    expect(s.persons.every((x) => x.role === undefined)).toBe(true);
  });

  it('unbekannte Werte fallen beim Laden weg', async () => {
    const { useStore } = await laden();
    const p = plan();
    Object.assign(p.cameras[0], { drive: 'robot', wireless: 'yes' });
    Object.assign(p.persons[0], { role: 'juggler' });
    const gut = p.venue.directorZones![0];
    p.venue.directorZones = [gut, { ...gut }, { ...gut, id: 'b', kind: 'x' }, { ...gut, id: 'c', width: 0 }, null] as never;
    useStore.getState().applyProjectFile(p);
    const s = useStore.getState();
    expect(s.cameras[0].drive).toBeUndefined();
    expect(s.cameras[0].wireless).toBeUndefined();
    expect(s.persons[0].role).toBeUndefined();
    expect(s.venue.directorZones).toEqual([gut]);
  });

  it('gehen beim .avplan- und beim Raum-Import nicht verloren', async () => {
    const { useStore, buildAvPlanExport, regieSceneOf, parseAvPlan, toVenueExchange } = await laden();
    useStore.getState().applyProjectFile(plan());
    const datei = JSON.stringify(buildAvPlanExport(useStore.getState(), JETZT));
    const rollen = () => useStore.getState().persons.map((p) => p.role);
    const vorher = rollen();
    useStore.getState().applyProjectFile(plan({ venue: { name: 'x', widthM: 5, heightM: 5, stages: [] }, cameras: [], persons: [] }));
    useStore.getState().importAvPlan(parseAvPlan(datei));
    expect(rollen()).toEqual(vorher);
    expect(regieSceneOf(useStore.getState(), JETZT).zones).toHaveLength(3);
    const s = useStore.getState();
    s.importVenueExchange(toVenueExchange({ venue: s.venue, persons: s.persons, walls: s.walls, backgroundPlan: s.backgroundPlan, appVersion: '1', exportedAt: JETZT }));
    expect(rollen()).toEqual(vorher);
    expect(useStore.getState().venue.directorZones).toHaveLength(3);
  });

  it('Zone anlegen, aendern, loeschen — jeder Schritt laesst sich zuruecknehmen', async () => {
    const { useStore, history } = await laden();
    history.start();
    const z = () => useStore.getState().venue.directorZones;
    useStore.getState().addDirectorZone('noShow', { minX: 1, minY: 2, maxX: 4.04, maxY: 6 });
    vi.advanceTimersByTime(1000);
    expect(z()).toMatchObject([{ kind: 'noShow', x: 1, y: 2, width: 3, height: 4 }]);
    const id = z()![0].id;
    useStore.getState().updateDirectorZone(id, { label: 'Backstage' });
    vi.advanceTimersByTime(1000);
    useStore.getState().removeDirectorZone(id);
    vi.advanceTimersByTime(1000);
    expect(z()).toBeUndefined();
    history.undo();
    expect(z()![0].label).toBe('Backstage');
    history.undo();
    history.undo();
    expect(z()).toBeUndefined();
  });

  it('der Teilplan nimmt seine Zonen mit und verschiebt sie', async () => {
    const { teilplanAus } = await import('../utils/teilplan');
    const backgroundPlan = { dataUrl: '', scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0, opacity: 1, widthPx: 20, heightPx: 24 };
    const t = teilplanAus({ ...REGIE_BEISPIEL, walls: [], backgroundPlan }, { minX: 4, minY: 0, maxX: 15, maxY: 8 }, { px: { x: 4, y: 0, breite: 11, hoehe: 8 }, dx: -3, dy: 1 }, '', 'T');
    expect(t.venue.directorZones).toMatchObject([{ id: 'zone-1', x: 2, y: 5 }]);
  });
});

describe('Szene an die Bridge', () => {
  const verbunden = async () => {
    const { useStore, regieSceneOf } = await laden();
    const { REGIE_ANTWORT_MS, sendRegieScene, useBridgeLive } = await import('../store/bridgeLive');
    useStore.getState().applyProjectFile(plan());
    const szene = regieSceneOf(useStore.getState(), JETZT);
    const ohne = await sendRegieScene(szene);
    useBridgeLive.getState().setEnabled(true);
    const ws = Sockel.letzter!;
    ws.onopen!();
    const sagt = (m: unknown) => (ws.onmessage as (e: { data: string }) => void)({ data: JSON.stringify(m) });
    let ergebnis: unknown = 'offen';
    const senden = () => { void sendRegieScene(szene).then((r) => { ergebnis = r; }); };
    const stand = async () => { await vi.advanceTimersByTimeAsync(0); return ergebnis; };
    return { szene, ohne, ws, sagt, senden, stand, REGIE_ANTWORT_MS, trennen: () => useBridgeLive.getState().setEnabled(false) };
  };

  it('schickt regieImport und meldet erst Erfolg, wenn die Bridge mit dieser Szene arbeitet', async () => {
    const b = await verbunden();
    expect(b.ohne).toEqual({ ok: false, reason: 'offline' });
    b.senden();
    expect(JSON.parse(b.ws.gesendet[b.ws.gesendet.length - 1])).toEqual({ type: 'regieImport', plan: JSON.parse(JSON.stringify(b.szene)) });
    expect(await b.stand()).toBe('offen');
    b.sagt({ type: 'regie', config: {}, scene: { ...b.szene, exportedAt: '2026-01-01T00:00:00.000Z' } });
    b.sagt({ type: 'regie', config: {}, scene: null });
    b.sagt({ type: 'error', message: 'Camera 3 is not connected', cameraNumber: 3 });
    expect(await b.stand()).toBe('offen');
    b.sagt({ type: 'regie', config: {}, scene: b.szene });
    expect(await b.stand()).toEqual({ ok: true });
    b.trennen();
  });

  it('eine Absage der Bridge ist ein Fehler, der Grund steht dabei', async () => {
    const b = await verbunden();
    b.senden();
    b.sagt({ type: 'error', message: 'Auto director: Scene format 2 is not known here.' });
    expect(await b.stand()).toEqual({ ok: false, reason: 'refused', message: 'Scene format 2 is not known here.' });
    b.senden();
    b.sagt({ type: 'error', message: 'Auto director: this page comes from another address than the bridge.' });
    expect(await b.stand()).toEqual({ ok: false, reason: 'foreign' });
    b.trennen();
  });

  it('ohne Antwort endet das Warten, Fehler anderer Geräte sind kein Grund der Absage', async () => {
    const b = await verbunden();
    b.senden();
    await vi.advanceTimersByTimeAsync(b.REGIE_ANTWORT_MS - 1);
    expect(await b.stand()).toBe('offen');
    await vi.advanceTimersByTimeAsync(1);
    expect(await b.stand()).toEqual({ ok: false, reason: 'timeout' });
    b.senden();
    b.sagt({ type: 'error', message: 'connect ECONNREFUSED 127.0.0.1:4455', switcherNumber: 1 });
    b.sagt({ type: 'error', message: 'Control surface: not found' });
    await vi.advanceTimersByTimeAsync(b.REGIE_ANTWORT_MS);
    expect(await b.stand()).toEqual({ ok: false, reason: 'timeout' });
    b.trennen();
  });

  it('bricht die Verbindung ab, wird das nicht als gesendet gemeldet', async () => {
    const b = await verbunden();
    b.senden();
    b.ws.readyState = 3;
    b.ws.onclose!();
    expect(await b.stand()).toEqual({ ok: false, reason: 'offline' });
    b.trennen();
  });
});

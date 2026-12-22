import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { ReferencePerson } from '../types';
import { ausrichten, gruppeAufloesen, gruppenBereinigen, gruppenLage, gruppieren, mitGruppen, mitSitzenden, verteilen } from '../utils/anordnen';
import { einfuegen, kopiere } from '../utils/auswahl';

// #269 — Ausrichten, Verteilen, Gruppieren, Duplizieren mit Nummer.
const person = (id: string, x: number, y: number, over: Partial<ReferencePerson> = {}): ReferencePerson => ({
  id, x, y, height: 0.9, width: 0.5, label: id, objectType: 'chair', ...over,
});

describe('Ausrichten (rein)', () => {
  const punkte = [
    { id: 'a', x: 1, y: 5 },
    { id: 'b', x: 4, y: 2 },
    { id: 'c', x: 3, y: 8 },
  ];

  it('richtet links, rechts, oben, unten und mittig aus', () => {
    expect(ausrichten(punkte, 'left')).toEqual({ b: { x: 1, y: 2 }, c: { x: 1, y: 8 } });
    expect(ausrichten(punkte, 'right')).toEqual({ a: { x: 4, y: 5 }, c: { x: 4, y: 8 } });
    expect(ausrichten(punkte, 'top')).toEqual({ a: { x: 1, y: 2 }, c: { x: 3, y: 2 } });
    expect(ausrichten(punkte, 'bottom')).toEqual({ a: { x: 1, y: 8 }, b: { x: 4, y: 8 } });
    expect(ausrichten(punkte, 'centerH')).toEqual({ a: { x: 2.5, y: 5 }, b: { x: 2.5, y: 2 }, c: { x: 2.5, y: 8 } });
    expect(ausrichten(punkte, 'centerV')).toEqual({ b: { x: 4, y: 5 }, c: { x: 3, y: 5 } });
  });

  it('gesperrte bleiben stehen und geben die Linie vor', () => {
    const mitSperre = punkte.map((p) => (p.id === 'c' ? { ...p, locked: true } : p));
    expect(ausrichten(mitSperre, 'left')).toEqual({ a: { x: 3, y: 5 }, b: { x: 3, y: 2 } });
  });

  it('ein einzelnes Objekt richtet nichts aus', () => {
    expect(ausrichten([punkte[0]], 'left')).toEqual({});
  });
});

describe('Verteilen (rein)', () => {
  it('Erstes und letztes bleiben, die dazwischen bekommen gleiche Abstände', () => {
    const out = verteilen([{ id: 'a', x: 0, y: 1 }, { id: 'b', x: 1, y: 2 }, { id: 'c', x: 10, y: 3 }, { id: 'd', x: 2, y: 4 }], 'x');
    expect(out).toEqual({ b: { x: 10 / 3, y: 2 }, d: { x: 20 / 3, y: 4 } });
  });

  it('senkrecht genauso; Gesperrte behalten ihren Platz', () => {
    const out = verteilen([{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 0, y: 1, locked: true }, { id: 'c', x: 0, y: 2.5 }, { id: 'd', x: 0, y: 9 }], 'y');
    expect(out).toEqual({ c: { x: 0, y: 6 } });
  });

  it('unter drei Objekten gibt es nichts zu verteilen', () => {
    expect(verteilen([{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 5, y: 0 }], 'x')).toEqual({});
  });
});

describe('Sitzende gehen mit (rein)', () => {
  it('wer auf einem bewegten Stuhl sitzt, rückt um denselben Weg', () => {
    const plan = [person('s1', 1, 1), person('p1', 1, 1, { objectType: 'sitting-person', seatedOn: 's1' })];
    expect(mitSitzenden(plan, { s1: { x: 3, y: 2 } })).toEqual({ s1: { x: 3, y: 2 }, p1: { x: 3, y: 2 } });
  });
});

describe('Gruppen (rein)', () => {
  const plan = () => [person('a', 0, 0), person('b', 1, 0), person('c', 2, 0)];

  it('Gruppieren, Auswahl erweitern, Auflösen', () => {
    const g = gruppieren(plan(), ['a', 'b'], 'g1');
    expect(g.map((p) => p.groupId)).toEqual(['g1', 'g1', undefined]);
    expect(mitGruppen({ cameraIds: [], personIds: ['a'] }, g).personIds).toEqual(['a', 'b']);
    expect(gruppenLage(['a', 'b'], g)).toEqual({ gruppieren: false, aufloesen: true });
    expect(gruppenLage(['a', 'b', 'c'], g)).toEqual({ gruppieren: true, aufloesen: true });
    expect(gruppeAufloesen(g, ['b']).every((p) => p.groupId === undefined)).toBe(true);
  });

  it('ein Objekt allein bildet keine Gruppe; Reste werden bereinigt', () => {
    expect(gruppieren(plan(), ['a'], 'g1')).toEqual(plan());
    const rest = gruppenBereinigen([person('a', 0, 0, { groupId: 'g1' }), person('b', 0, 0)]);
    expect(rest[0].groupId).toBeUndefined();
  });

  it('eingefügte Kopien bilden eine eigene Gruppe', () => {
    const g = gruppieren(plan(), ['a', 'b'], 'g1');
    const clip = kopiere({ cameraIds: [], personIds: ['a', 'b'] }, [], g);
    let n = 0;
    const neu = einfuegen(clip, {
      camId: () => 'cam', personId: () => `n${n++}`, stufe: 1, breiteM: 20, tiefeM: 20, kameraNamen: [], farben: ['#fff'],
      gruppeId: () => 'g2',
    });
    expect(neu.persons.map((p) => p.groupId)).toEqual(['g2', 'g2']);
  });
});

// ── Store: Duplizieren, Gruppen, Rückgängig ─────────────────────────────────
const speicher: Record<string, string> = {};

beforeEach(() => {
  for (const key of Object.keys(speicher)) delete speicher[key];
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => speicher[key] ?? null,
    setItem: (key: string, value: string) => { speicher[key] = value; },
    removeItem: (key: string) => { delete speicher[key]; },
  });
});

async function frisch() {
  const store = await import('../store/useStore');
  const h = await import('../store/history');
  h.history.start();
  const spaeter = () => vi.advanceTimersByTime(h.COALESCE_MS + 1);
  return { useStore: store.useStore, buildProjectFile: store.buildProjectFile, history: h.history, spaeter };
}

describe('Store (#269)', () => {
  it('Duplizieren vergibt die nächste freie Nummer statt „copy"', async () => {
    const { useStore } = await frisch();
    useStore.getState().addStageObject('chair', 1, 1);
    useStore.getState().addStageObject('chair', 2, 1);
    const erster = useStore.getState().persons[0];
    useStore.getState().duplicatePerson(erster.id);
    expect(useStore.getState().persons.map((p) => p.label)).toEqual(['Chair 1', 'Chair 2', 'Chair 3']);
  });

  it('Gruppe: ein Klick wählt alle, Ausrichten bewegt alle, Rückgängig macht es zurück', async () => {
    const { useStore, history, spaeter } = await frisch();
    const s = () => useStore.getState();
    s().addStageObject('chair', 1, 1);
    s().addStageObject('chair', 3, 2);
    s().addStageObject('chair', 5, 4);
    const [a, b, c] = s().persons.map((p) => p.id);
    spaeter();
    s().setAuswahl({ cameraIds: [], personIds: [a, b] });
    s().auswahlGruppieren();
    spaeter();
    s().setAuswahl({ cameraIds: [], personIds: [a] });
    expect(s().auswahl.personIds.sort()).toEqual([a, b].sort());

    s().setAuswahl({ cameraIds: [], personIds: [a, c] });
    expect(s().auswahl.personIds).toHaveLength(3);
    s().auswahlAusrichten('top');
    expect(s().persons.map((p) => p.y)).toEqual([1, 1, 1]);
    spaeter();
    history.undo();
    expect(s().persons.map((p) => p.y)).toEqual([1, 2, 4]);
    history.undo();
    expect(s().persons.every((p) => !p.groupId)).toBe(true);
  });

  it('Gruppen stehen in der Projektdatei und laden wieder; alte Dateien laden wie bisher', async () => {
    const { useStore, buildProjectFile } = await frisch();
    const s = () => useStore.getState();
    s().addStageObject('chair', 1, 1);
    s().addStageObject('chair', 2, 1);
    s().setAuswahl({ cameraIds: [], personIds: s().persons.map((p) => p.id) });
    s().auswahlGruppieren();
    const datei = JSON.parse(JSON.stringify(buildProjectFile(s())));
    s().applyProjectFile(datei);
    const g = s().persons.map((p) => p.groupId);
    expect(g[0]).toBeTruthy();
    expect(g[1]).toBe(g[0]);

    const alt = JSON.parse(JSON.stringify(datei));
    for (const p of alt.persons) delete p.groupId;
    alt.persons[0].groupId = 'nur-einer';
    s().applyProjectFile(alt);
    expect(s().persons.every((p) => p.groupId === undefined)).toBe(true);
  });
});

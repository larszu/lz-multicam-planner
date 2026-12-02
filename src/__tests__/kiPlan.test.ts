import { describe, it, expect, beforeEach, vi } from 'vitest';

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
  const k = await import('../lib/kiPlan');
  const stop = h.history.start();
  return { useStore: store.useStore, history: h.history, ...k, stop };
}

describe('KI-Planbearbeitung: Anweisung → Vorschau → ein Undo-Schritt', () => {
  it('liest flache und verschachtelte Argumente, listet Unbrauchbares statt es zu raten', async () => {
    const { kiOpsLesen } = await frisch();
    const g = kiOpsLesen('```json\n{"operations":[{"op":"move_camera","cameraId":"CAM 1","pan":10},{"op":"set_lens","args":{"cameraId":"CAM 1","focalLength":50}},{"op":"delete_everything"},"x"],"note":"ok"}\n```');
    expect(g.ops).toEqual([
      { op: 'move_camera', args: { cameraId: 'CAM 1', pan: 10 } },
      { op: 'set_lens', args: { cameraId: 'CAM 1', focalLength: 50 } },
    ]);
    expect(g.ungueltig.map((u) => u.index)).toEqual([2, 3]);
    expect(g.notiz).toBe('ok');
    expect(() => kiOpsLesen('{"foo":1}')).toThrow(/operations/);
  });

  it('der Prompt traegt Szene, Anweisung und nur die erlaubten Werkzeuge', async () => {
    const { kiPlanPrompt, KI_OPS } = await frisch();
    const p = kiPlanPrompt('  Halbtotale auf den Sprecher ', 'Venue "X" 20×10 m');
    expect(p).toContain('Venue "X" 20×10 m');
    expect(p.trimEnd().endsWith('Halbtotale auf den Sprecher')).toBe(true);
    for (const op of KI_OPS) expect(p).toContain(`- ${op} {`);
    expect(p).not.toMatch(/undo|render_/);
  });

  it('die Vorschau rechnet in einer Kopie — der echte Plan bleibt unberuehrt', async () => {
    const { useStore, history, kiVorschau } = await frisch();
    useStore.getState().addCamera();
    useStore.getState().addPerson(10, 5);
    vi.advanceTimersByTime(1000);
    const vorher = useStore.getState();
    const undoVorher = history.canUndo();
    const p = vorher.persons[0];

    const v = kiVorschau([
      { op: 'frame_shot', args: { cameraId: 'CAM 1', targetId: p.id, framing: 'medium' } },
      { op: 'place_camera', args: { x: 2, y: 3, label: 'PTZ links' } },
      { op: 'aim_at', args: { cameraId: 'PTZ links', targetId: p.id } },
      { op: 'move_camera', args: { cameraId: 'gibts nicht', pan: 3 } },
    ]);

    expect(useStore.getState().cameras).toBe(vorher.cameras);
    expect(useStore.getState().projectVersion).toBe(vorher.projectVersion);
    expect(history.canUndo()).toBe(undoVorher);

    expect(v.schritte.map((s) => s.ok)).toEqual([true, true, true, false]);
    expect(v.schritte[3].text).toMatch(/no camera/);
    const neu = v.aenderungen.find((a) => a.neu)!;
    expect(neu.label).toBe('PTZ links');
    const alt = v.aenderungen.find((a) => !a.neu)!;
    expect(alt.label).toBe('CAM 1');
    expect(alt.felder.map((f) => f.feld)).toContain('focalLength');
    expect(alt.felder.every((f) => f.vorher !== undefined && f.vorher !== f.nachher)).toBe(true);
  });

  it('Uebernehmen wendet nur die gelungenen Schritte an, als EIN Undo-Schritt', async () => {
    const { useStore, history, kiVorschau, kiUebernehmen } = await frisch();
    useStore.getState().addCamera();
    useStore.getState().addPerson(10, 5);
    vi.advanceTimersByTime(1000);
    const vorher = useStore.getState().cameras;
    const p = useStore.getState().persons[0];

    const v = kiVorschau([
      { op: 'place_camera', args: { x: 2, y: 3, label: 'PTZ links' } },
      { op: 'place_camera', args: { x: 2, y: 6, label: 'PTZ links 2' } },
      { op: 'set_lens', args: { cameraId: 'CAM 1', focalLength: 99999 } },
      { op: 'frame_shot', args: { cameraId: 'CAM 1', targetId: p.id, framing: 'close' } },
    ]);
    expect(v.schritte.map((s) => s.ok)).toEqual([true, true, false, true]);

    const r = kiUebernehmen(v);
    expect(r.every((s) => s.ok)).toBe(true);
    const nach = useStore.getState().cameras;
    expect(nach.map((c) => c.label)).toEqual(['CAM 1', 'PTZ links', 'PTZ links 2']);
    expect(nach[0].aimTarget).toEqual({ kind: 'person', id: p.id });

    history.undo();
    expect(useStore.getState().cameras).toEqual(vorher);
    history.redo();
    expect(useStore.getState().cameras.map((c) => c.label)).toEqual(['CAM 1', 'PTZ links', 'PTZ links 2']);
  });
});

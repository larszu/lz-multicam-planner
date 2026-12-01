import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CUE_SECONDS,
  MIN_CUE_SECONDS,
  buildRehearsalTimeline,
  cueIndexAt,
  cueSeconds,
  formatClock,
  rehearsalStateAt,
  repositionWarnings,
  stepCueTime,
} from '../utils/rehearsal';
import type { Shot, ShotState } from '../types';

// Durchlaufprobe (#270): reine Ablauf-Logik — Cue zur Zeit t, PGM/PVW,
// Vor/Zurueck und die Umbauzeit off air.

const state = (pan = 0): ShotState => ({
  x: 0, y: 0, z: 1.5, pan, tilt: 0, focalLength: 35, aperture: 2.8, focusDistance: 5, trackOffset: 0,
});
const shot = (id: string, cameraId: string, cue?: number, pan = 0): Shot => ({
  id, name: id, cameraId, state: state(pan), transition: 'off', cueSeconds: cue,
});

describe('cueSeconds', () => {
  it('nimmt ohne Angabe die Standardzeit', () => {
    expect(cueSeconds({})).toBe(DEFAULT_CUE_SECONDS);
    expect(cueSeconds({ cueSeconds: Number.NaN })).toBe(DEFAULT_CUE_SECONDS);
  });
  it('begrenzt nach unten', () => {
    expect(cueSeconds({ cueSeconds: 0 })).toBe(MIN_CUE_SECONDS);
    expect(cueSeconds({ cueSeconds: 12 })).toBe(12);
  });
});

describe('buildRehearsalTimeline', () => {
  const tl = buildRehearsalTimeline([shot('a', 'c1', 4), shot('b', 'c2', 6), shot('c', 'c2'), shot('d', 'c1', 2)]);
  it('reiht die Cues lueckenlos', () => {
    expect(tl.cues.map((c) => [c.start, c.end])).toEqual([[0, 4], [4, 10], [10, 15], [15, 17]]);
    expect(tl.total).toBe(17);
  });
  it('erkennt Fahrten on air bei gleicher Kamera', () => {
    expect(tl.cues.map((c) => c.onAirMove)).toEqual([false, false, true, false]);
  });
  it('ist leer ohne Shots', () => {
    expect(buildRehearsalTimeline([])).toEqual({ cues: [], total: 0 });
  });
});

describe('rehearsalStateAt', () => {
  const tl = buildRehearsalTimeline([shot('a', 'c1', 4), shot('b', 'c2', 6), shot('c', 'c2'), shot('d', 'c1', 2)]);
  it('legt den laufenden Cue auf PGM und die naechste andere Kamera auf PVW', () => {
    const s = rehearsalStateAt(tl, 1);
    expect(s).toMatchObject({ cueIndex: 0, programId: 'c1', previewId: 'c2', previewShotId: 'b', done: false });
    expect(s.cueRemaining).toBe(3);
  });
  it('ueberspringt beim Preview Cues derselben Kamera', () => {
    expect(rehearsalStateAt(tl, 5)).toMatchObject({ cueIndex: 1, programId: 'c2', previewId: 'c1', previewShotId: 'd' });
  });
  it('schaltet genau an der Cue-Grenze', () => {
    expect(cueIndexAt(tl, 3.999)).toBe(0);
    expect(cueIndexAt(tl, 4)).toBe(1);
  });
  it('hat beim letzten Cue keine Preview und meldet das Ende', () => {
    expect(rehearsalStateAt(tl, 16)).toMatchObject({ cueIndex: 3, programId: 'c1', previewId: null });
    expect(rehearsalStateAt(tl, 17).done).toBe(true);
    expect(rehearsalStateAt(tl, 99)).toMatchObject({ cueIndex: 3, done: true, cueRemaining: 0 });
  });
  it('liefert nichts vor dem Start oder ohne Cues', () => {
    expect(rehearsalStateAt(tl, -1).programId).toBeNull();
    expect(rehearsalStateAt(buildRehearsalTimeline([]), 0)).toMatchObject({ cueIndex: -1, done: true });
  });
});

describe('stepCueTime', () => {
  const tl = buildRehearsalTimeline([shot('a', 'c1', 4), shot('b', 'c2', 6), shot('c', 'c3')]);
  it('springt an den Anfang des naechsten oder vorigen Cues', () => {
    expect(stepCueTime(tl, 5, 1)).toBe(10);
    expect(stepCueTime(tl, 5, -1)).toBe(0);
  });
  it('bleibt in der Liste', () => {
    expect(stepCueTime(tl, 0, -1)).toBe(0);
    expect(stepCueTime(tl, 12, 1)).toBe(10);
    expect(stepCueTime(buildRehearsalTimeline([]), 3, 1)).toBe(0);
  });
});

describe('repositionWarnings', () => {
  // 1 s pro Grad Schwenk: leicht nachzurechnen.
  const need = (s: Shot, from: ShotState) => Math.abs(s.state.pan - from.pan);
  it('meldet eine Kamera, die off air zu wenig Zeit zum Umbauen hat', () => {
    const shots = [shot('a', 'c1', 4, 0), shot('b', 'c2', 3), shot('c', 'c1', 4, 10)];
    const tl = buildRehearsalTimeline(shots);
    expect(repositionWarnings(shots, tl, need)).toEqual([{ cueIndex: 2, cameraId: 'c1', available: 3, need: 10 }]);
  });
  it('schweigt, wenn die Zeit reicht, beim ersten Auftreten und bei Fahrten on air', () => {
    const shots = [shot('a', 'c1', 4, 0), shot('b', 'c1', 4, 90), shot('c', 'c2', 20), shot('d', 'c1', 4, 100)];
    expect(repositionWarnings(shots, buildRehearsalTimeline(shots), need)).toEqual([]);
  });
});

describe('formatClock', () => {
  it('zeigt mm:ss', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(65.9)).toBe('01:05');
    expect(formatClock(-3)).toBe('00:00');
  });
});

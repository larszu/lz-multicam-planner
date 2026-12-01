// Virtuelle Durchlaufprobe (#270).
//
// Die Shotlist wird als Ablauf gelesen: jeder Shot ist ein Cue, der fuer seine
// Standzeit auf Program liegt. Die naechste andere Kamera steht derweil auf
// Preview und richtet sich dort ein. Folgen zwei Cues auf derselben Kamera,
// faehrt sie on air (wie am Mischer: kein Schnitt, nur die Fahrt).
//
// Rein (kein Store, kein DOM): welcher Cue zur Zeit t laeuft, was auf PGM und
// PVW liegt und wo eine Kamera zu wenig Zeit zum Umbauen hat.
import type { Shot, ShotState } from '../types';

/** Standzeit eines Cues ohne eigene Angabe. */
export const DEFAULT_CUE_SECONDS = 5;
export const MIN_CUE_SECONDS = 0.5;
export const MAX_CUE_SECONDS = 600;

/** Standzeit des Shots in Sekunden, begrenzt auf einen sinnvollen Bereich. */
export function cueSeconds(shot: Pick<Shot, 'cueSeconds'>): number {
  const v = shot.cueSeconds;
  if (typeof v !== 'number' || !Number.isFinite(v)) return DEFAULT_CUE_SECONDS;
  return Math.max(MIN_CUE_SECONDS, Math.min(MAX_CUE_SECONDS, v));
}

export interface RehearsalCue {
  index: number;
  shotId: string;
  cameraId: string;
  start: number;
  end: number;
  /** Gleiche Kamera wie der Cue davor: Fahrt on air statt Schnitt. */
  onAirMove: boolean;
}

export interface RehearsalTimeline {
  cues: RehearsalCue[];
  total: number;
}

export function buildRehearsalTimeline(shots: readonly Shot[]): RehearsalTimeline {
  const cues: RehearsalCue[] = [];
  let t = 0;
  shots.forEach((shot, index) => {
    const d = cueSeconds(shot);
    const prev = cues[cues.length - 1];
    cues.push({
      index,
      shotId: shot.id,
      cameraId: shot.cameraId,
      start: t,
      end: t + d,
      onAirMove: !!prev && prev.cameraId === shot.cameraId,
    });
    t += d;
  });
  return { cues, total: t };
}

/** Cue, der zur Zeit t laeuft; -1 vor dem Start oder bei leerer Liste. Nach dem Ende der letzte. */
export function cueIndexAt(tl: RehearsalTimeline, t: number): number {
  if (tl.cues.length === 0 || !Number.isFinite(t) || t < 0) return -1;
  for (let i = 0; i < tl.cues.length; i++) {
    if (t < tl.cues[i].end) return i;
  }
  return tl.cues.length - 1;
}

/** Naechster Cue nach `index` mit einer anderen Kamera als dieser — das ist Preview. */
export function nextOtherCameraCue(tl: RehearsalTimeline, index: number): RehearsalCue | null {
  const cur = tl.cues[index];
  if (!cur) return null;
  for (let i = index + 1; i < tl.cues.length; i++) {
    if (tl.cues[i].cameraId !== cur.cameraId) return tl.cues[i];
  }
  return null;
}

export interface RehearsalState {
  cueIndex: number;
  programId: string | null;
  previewId: string | null;
  /** Shot, auf den die Preview-Kamera sich einrichtet. */
  previewShotId: string | null;
  cueElapsed: number;
  cueRemaining: number;
  done: boolean;
}

export function rehearsalStateAt(tl: RehearsalTimeline, t: number): RehearsalState {
  const i = cueIndexAt(tl, t);
  if (i < 0) {
    return { cueIndex: -1, programId: null, previewId: null, previewShotId: null, cueElapsed: 0, cueRemaining: 0, done: tl.cues.length === 0 };
  }
  const cue = tl.cues[i];
  const next = nextOtherCameraCue(tl, i);
  const elapsed = Math.min(cue.end - cue.start, Math.max(0, t - cue.start));
  return {
    cueIndex: i,
    programId: cue.cameraId,
    previewId: next?.cameraId ?? null,
    previewShotId: next?.shotId ?? null,
    cueElapsed: elapsed,
    cueRemaining: Math.max(0, cue.end - t),
    done: t >= tl.total,
  };
}

/** Zeitpunkt fuer Vor/Zurueck: Anfang des Ziel-Cues, begrenzt auf die Liste. */
export function stepCueTime(tl: RehearsalTimeline, t: number, dir: 1 | -1): number {
  if (tl.cues.length === 0) return 0;
  const i = cueIndexAt(tl, Math.max(0, t));
  const target = Math.max(0, Math.min(tl.cues.length - 1, (i < 0 ? 0 : i) + dir));
  return tl.cues[target].start;
}

export interface RepositionWarning {
  /** Cue, vor dem die Kamera nicht rechtzeitig steht. */
  cueIndex: number;
  cameraId: string;
  /** Zeit off air zwischen ihrem letzten und diesem Cue. */
  available: number;
  /** Mindestdauer der Fahrt auf diesem Rig. */
  need: number;
}

/**
 * Wo eine Kamera zwischen zwei ihrer Cues off air nicht rechtzeitig umbauen
 * kann. Das erste Auftreten zaehlt nicht: dorthin steht die Kamera vor der
 * Show. Folgecues on air pruefen die Fahrtzeit am Shot, nicht hier.
 * `need` liefert die Mindestdauer der Fahrt vom einen zum anderen Zustand.
 */
export function repositionWarnings(
  shots: readonly Shot[],
  tl: RehearsalTimeline,
  need: (shot: Shot, from: ShotState) => number,
): RepositionWarning[] {
  const out: RepositionWarning[] = [];
  const lastOnAir = new Map<string, number>();
  tl.cues.forEach((cue, i) => {
    const prevIdx = lastOnAir.get(cue.cameraId);
    if (prevIdx !== undefined && !cue.onAirMove) {
      const available = cue.start - tl.cues[prevIdx].end;
      const n = need(shots[i], shots[prevIdx].state);
      if (n > available + 1e-9) out.push({ cueIndex: i, cameraId: cue.cameraId, available, need: n });
    }
    lastOnAir.set(cue.cameraId, i);
  });
  return out;
}

/** mm:ss für die Anzeige. */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

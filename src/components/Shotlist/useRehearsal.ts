import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { beiProjektwechsel } from '../../store/projectSave';
import { useStore } from '../../store/useStore';
import { runCameraTransition, transitionSeconds } from '../../utils/cameraTransition';
import { feasibleDurationRounded, profileForMount } from '../../utils/motionProfile';
import {
  buildRehearsalTimeline,
  rehearsalStateAt,
  repositionWarnings,
  stepCueTime,
  type RepositionWarning,
} from '../../utils/rehearsal';
import { personenAnZeit } from '../../utils/personWeg';
import { shotTargetFromState } from '../../utils/shot';
import type { Shot } from '../../types';

/**
 * Durchlaufprobe (#270) fuer das Shotlist-Panel. Die Uhr laeuft hier, was zur
 * Zeit t gilt, rechnet `utils/rehearsal`. Geschaltet wird ueber denselben
 * Weg wie mit der Multiview: Program = `programCameraId`, Preview = gewaehlte
 * Kamera — so folgen Multiview, 3D-Tally und Preview ohne eigenen Code.
 */
export function useRehearsal(shots: readonly Shot[]) {
  const [armed, setActive] = useState(false);
  // Ohne Shots gibt es nichts zu proben; die Uhr haelt dann von selbst an.
  const active = armed && shots.length > 0;
  const [running, setRunning] = useState(false);
  // Anzeige-Zeit; die echte Uhr steht in Refs, damit nicht jedes Frame rendert.
  const [time, setTime] = useState(0);

  const timeline = useMemo(() => buildRehearsalTimeline(shots), [shots]);
  const tlRef = useRef(timeline);
  const shotsRef = useRef(shots);
  useEffect(() => {
    tlRef.current = timeline;
    shotsRef.current = shots;
  }, [timeline, shots]);

  const baseRef = useRef(0);
  const startRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const cueRef = useRef(-1);
  const pvwShotRef = useRef<string | null>(null);
  // Laufende Fahrten je Kamera: PGM und PVW koennen gleichzeitig fahren.
  const moves = useRef(new Map<string, () => void>());

  const cancelMove = useCallback((camId: string) => {
    moves.current.get(camId)?.();
    moves.current.delete(camId);
  }, []);
  const cancelAll = useCallback(() => {
    moves.current.forEach((c) => c());
    moves.current.clear();
  }, []);

  const moveTo = useCallback((shot: Shot, seconds: number) => {
    const st = useStore.getState();
    const from = st.cameras.find((c) => c.id === shot.cameraId);
    if (!from) return;
    cancelMove(shot.cameraId);
    const cancel = runCameraTransition({
      from,
      to: shotTargetFromState(shot.state),
      seconds,
      profile: profileForMount(shot.motionStyle ?? from.mountType),
      apply: (patch) => useStore.getState().updateCamera(shot.cameraId, patch),
      onDone: () => moves.current.delete(shot.cameraId),
    });
    if (seconds > 0) moves.current.set(shot.cameraId, cancel);
  }, [cancelMove]);

  /** Setzt PGM/PVW und startet die Fahrten, sobald ein anderer Cue dran ist. */
  const apply = useCallback((t: number, force = false) => {
    const tl = tlRef.current;
    const list = shotsRef.current;
    const s = rehearsalStateAt(tl, t);
    if (s.cueIndex < 0) return s;
    const st = useStore.getState();
    // Personen laufen ihren Weg zur Probenzeit; Kameras folgen ihrem Ziel selbst (aimFollow).
    for (const o of personenAnZeit(st.persons, t)) st.updatePerson(o.id, { x: o.x, y: o.y });
    if (force || s.cueIndex !== cueRef.current) {
      cueRef.current = s.cueIndex;
      const cue = tl.cues[s.cueIndex];
      const shot = list[s.cueIndex];
      st.setCurrentShotId(shot.id);
      st.setProgramCamera(cue.cameraId);
      // Gleiche Kamera wie davor: die Fahrt laeuft on air. Sonst hat sie sich
      // auf Preview eingerichtet; reichte die Zeit nicht, steht sie jetzt —
      // das meldet die Warnung im Panel.
      if (cue.onAirMove && !force) moveTo(shot, transitionSeconds(shot.transition, shot.transitionSeconds));
      else moveTo(shot, 0);
    }
    if (force || s.previewShotId !== pvwShotRef.current) {
      pvwShotRef.current = s.previewShotId;
      const next = list.find((x) => x.id === s.previewShotId);
      if (next) {
        if (st.selectedCameraId !== next.cameraId) st.selectCamera(next.cameraId);
        moveTo(next, transitionSeconds(next.transition, next.transitionSeconds));
      }
    }
    return s;
  }, [moveTo]);

  const stopClock = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (startRef.current !== null) baseRef.current += (performance.now() - startRef.current) / 1000;
    startRef.current = null;
    setRunning(false);
  }, []);

  // Der Takt ruft sich ueber den Ref, damit `tick` sich nicht selbst braucht.
  const tickRef = useRef<() => void>(() => {});
  const tick = useCallback(() => {
    if (startRef.current === null) return;
    const t = baseRef.current + (performance.now() - startRef.current) / 1000;
    const s = apply(t);
    // Viertelsekunden reichen fuer die Anzeige.
    setTime((prev) => (Math.floor(prev * 4) === Math.floor(t * 4) ? prev : t));
    if (s.done) {
      stopClock();
      baseRef.current = tlRef.current.total;
      setTime(tlRef.current.total);
      return;
    }
    rafRef.current = requestAnimationFrame(() => tickRef.current());
  }, [apply, stopClock]);
  useEffect(() => { tickRef.current = tick; }, [tick]);

  const seek = useCallback((t: number) => {
    const clamped = Math.max(0, Math.min(t, tlRef.current.total));
    baseRef.current = clamped;
    if (startRef.current !== null) startRef.current = performance.now();
    setTime(clamped);
    apply(clamped, true);
  }, [apply]);

  const play = useCallback(() => {
    if (tlRef.current.cues.length === 0) return;
    // Am Ende von vorn.
    if (baseRef.current >= tlRef.current.total) seek(0);
    else if (cueRef.current < 0) apply(baseRef.current, true);
    startRef.current = performance.now();
    setRunning(true);
    rafRef.current = requestAnimationFrame(() => tickRef.current());
  }, [apply, seek]);

  const start = useCallback(() => {
    setActive(true);
    cueRef.current = -1;
    pvwShotRef.current = null;
    baseRef.current = 0;
    setTime(0);
    apply(0, true);
  }, [apply]);

  const exit = useCallback(() => {
    stopClock();
    cancelAll();
    setActive(false);
    baseRef.current = 0;
    cueRef.current = -1;
    pvwShotRef.current = null;
    setTime(0);
  }, [cancelAll, stopClock]);

  const step = useCallback((dir: 1 | -1) => {
    const now = startRef.current === null
      ? baseRef.current
      : baseRef.current + (performance.now() - startRef.current) / 1000;
    seek(stepCueTime(tlRef.current, now, dir));
  }, [seek]);

  useEffect(() => beiProjektwechsel(exit), [exit]);
  // Beim Aushaengen nichts im Store weiterlaufen lassen.
  useEffect(() => () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    moves.current.forEach((c) => c());
    moves.current.clear();
  }, []);


  const cameras = useStore((s) => s.cameras);
  const warnings: RepositionWarning[] = useMemo(() => {
    if (!active) return [];
    return repositionWarnings(shots, timeline, (shot, from) => {
      const cam = cameras.find((c) => c.id === shot.cameraId);
      if (!cam) return 0;
      const profile = profileForMount(shot.motionStyle ?? cam.mountType);
      return feasibleDurationRounded(profile, { ...cam, ...from }, shot.state);
    });
  }, [active, cameras, shots, timeline]);

  const seekCue = useCallback((i: number) => {
    const cue = tlRef.current.cues[i];
    if (cue) seek(cue.start);
  }, [seek]);

  const state = rehearsalStateAt(timeline, active ? time : -1);
  return { active, running, time, timeline, state, warnings, start, exit, play, pause: stopClock, step, seekCue };
}

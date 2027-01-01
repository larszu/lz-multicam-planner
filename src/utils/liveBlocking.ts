// Read-only optical rehearsal analysis. Uses exactly the preview's pinhole and
// output mask, not a second approximation; no store, device or network writes.
import { sightlineConflicts, type SightlineInput } from './sightline';
import type { Camera, Lens, ReferencePerson, Stage, VenueCamera } from '../types';
import { kameraBildwinkel, kameraProjektion, type KameraBildwinkel } from './bildwinkel';
import { horizontalFov } from './fov';
import { effectiveCameraPos } from './camera';
import { groundHeightAt } from './stageBody';
import { maskenRechteck, maskenVerhaeltnis } from './rahmenmaske';
import { rigLimits } from './rigLimits';
import { personAnZeit, wegBereinigt } from './personWeg';
import { driveOf } from './regieDaten';

export interface BlockingScene {
  walls?: SightlineInput['walls']; defaultWallHeightM?: number;
  cameras: VenueCamera[]; persons: ReferencePerson[]; stages: Stage[];
  customCameras: Camera[]; customLenses: Lens[];
}
export interface BlockingFrame { headX: number; headY: number; height: number; headVisible: boolean }
export interface BlockingReference { cameraId: string; cameraLabel: string; subjectId: string; frame: BlockingFrame }
export type BlockingIssue = 'obstructed' | 'missing-camera' | 'missing-subject' | 'unavailable-optics' | 'out-of-frame' | 'composition' | 'size';
export interface BlockingSuggestion { focusDistance?: number; z?: number; pan: number; tilt: number; focalLength: number; frame: BlockingFrame }
export interface BlockingResult { reference: BlockingReference; current: BlockingFrame | null; issues: BlockingIssue[]; suggestion: BlockingSuggestion | null; fixed: boolean }
const W = 1600, H = 900;
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));
const wrap = (x: number) => ((x + 180) % 360 + 360) % 360 - 180;
const finite = (...v: number[]) => v.every(Number.isFinite);

/** Head centre (projection of top of the reference silhouette), and full
 * figure span relative to the actual output mask. Feet may deliberately crop.
 * This is a geometric reference, not a pixel-based face or occlusion detector. */
export function blockingFrame(cam: VenueCamera, subject: ReferencePerson, scene: BlockingScene): BlockingFrame | null {
  const optics = kameraBildwinkel(cam, scene);
  return optics ? projectFrame(cam, subject, scene, optics) : null;
}

function projectFrame(cam: VenueCamera, subject: ReferencePerson, scene: BlockingScene, optics: KameraBildwinkel): BlockingFrame | null {
  if (!['person', 'person-guitar', 'sitting-person'].includes(subject.objectType)) return null;
  if (!finite(cam.x, cam.y, cam.z, cam.pan, cam.tilt, cam.focalLength, cam.extenderActive, subject.x, subject.y, subject.height) || cam.focalLength <= 0 || cam.extenderActive <= 0 || subject.height <= 0) return null;
  // Reuse the resolved sensor/lens for the search; only focal length changes.
  const hDeg = horizontalFov(optics.sensor.widthMm * (optics.lensDef.squeeze ?? 1), cam.focalLength * cam.extenderActive);
  if (!finite(hDeg) || hDeg <= 0 || hDeg >= 180) return null;
  const pos = effectiveCameraPos(cam);
  const projection = kameraProjektion({ ...pos, z: cam.z, pan: cam.pan, tilt: cam.tilt }, hDeg, W, H);
  const ground = groundHeightAt(scene.stages, subject.x, subject.y);
  const head = projection.zuKamera(subject.x, subject.y, ground + subject.height);
  const foot = projection.zuKamera(subject.x, subject.y, ground);
  if (head.z <= 0.1 || foot.z <= 0.1) return null;
  const h = projection.zuBild(head), f = projection.zuBild(foot);
  const rect = cam.frameMask ? maskenRechteck(W, H, maskenVerhaeltnis(cam.frameMask)) : { x: 0, y: 0, w: W, h: H };
  const headX = (h.sx - rect.x) / rect.w, headY = (h.sy - rect.y) / rect.h;
  const height = Math.abs(f.sy - h.sy) / rect.h;
  if (!finite(headX, headY, height) || height <= 0.0001) return null;
  return { headX, headY, height, headVisible: headX >= 0 && headX <= 1 && headY >= 0 && headY <= 1 };
}

/** Explicit chosen person is the fallback only; per-camera coverage/aim
 * assignments take precedence, preserving other cameras' responsibilities. */
export function captureBlocking(scene: BlockingScene, fallbackSubjectId: string): BlockingReference[] {
  return scene.cameras.flatMap((cam) => {
    const subjectId = cam.coverage?.subjectId ?? (cam.aimTarget?.kind === 'person' ? cam.aimTarget.id : undefined) ?? cam.lockedPersonId ?? fallbackSubjectId;
    const p = scene.persons.find((s) => s.id === subjectId);
    const frame = p && blockingFrame(cam, p, scene);
    return frame?.headVisible ? [{ cameraId: cam.id, cameraLabel: cam.label, subjectId, frame }] : [];
  });
}

function issuesFor(ref: BlockingFrame, now: BlockingFrame): BlockingIssue[] {
  const out: BlockingIssue[] = [];
  if (!now.headVisible) out.push('out-of-frame');
  if (Math.abs(now.headX - ref.headX) > 0.08 || Math.abs(now.headY - ref.headY) > 0.08) out.push('composition');
  if (Math.abs(Math.log(now.height / ref.height)) > Math.log(1.2)) out.push('size');
  return out;
}

// Search a bounded optical pose only, never relocate or steer a physical rig.
// Compare image error from actual projector; lens range and preview's tilt
// range constrain every alternative. Do not promise actual motor limits.
function suggest(cam: VenueCamera, p: ReferencePerson, scene: BlockingScene, ref: BlockingFrame): BlockingSuggestion | null {
  const o = kameraBildwinkel(cam, scene);
  if (!o || cam.locked || driveOf(cam, o.camDef.type) === 'static' || (cam.trackOffset && cam.rigRotation === undefined)) return null;
  const min = o.lensDef.focalLengthMin, max = o.lensDef.focalLengthMax;
  if (!finite(min, max) || min <= 0 || max < min) return null;
  const pos = effectiveCameraPos(cam);
  const dx = p.x - pos.x, dy = p.y - pos.y;
  if (Math.hypot(dx, dy) < 0.1) return null;
  const dz = groundHeightAt(scene.stages, p.x, p.y) + p.height - cam.z;
  const centrePan = Math.atan2(dy, dx) * 180 / Math.PI;
  const centreTilt = Math.atan2(dz, Math.hypot(dx, dy)) * 180 / Math.PI;
  type Candidate = { pan: number; tilt: number; focalLength: number; score: number; frame: BlockingFrame | null };
  const evaluate = (pan: number, tilt: number, focalLength: number): Candidate => {
    pan = wrap(pan); tilt = clamp(tilt, -90, 45); focalLength = clamp(focalLength, min, max);
    const frame = projectFrame({ ...cam, pan, tilt, focalLength }, p, scene, o);
    const error = frame ? (frame.headX - ref.headX) ** 2 + (frame.headY - ref.headY) ** 2 + 0.25 * Math.log(frame.height / ref.height) ** 2 + (frame.headVisible ? 0 : 1) : Infinity;
    // Tiny preference for minimal optical adjustments when fits are equivalent.
    return { pan, tilt, focalLength, frame, score: error + 0.00001 * (wrap(pan - cam.pan) ** 2 + (tilt - cam.tilt) ** 2) / 25 };
  };
  let best = evaluate(cam.pan, cam.tilt, cam.focalLength);
  const initial = evaluate(centrePan, centreTilt, cam.focalLength);
  if (initial.score < best.score) best = initial;
  if (initial.frame) {
    const resized = evaluate(centrePan, centreTilt, cam.focalLength * ref.height / initial.frame.height);
    if (resized.score < best.score) best = resized;
  }
  for (const step of [12, 6, 3, 1, 0.3, 0.1]) {
    for (let i = 0; i < 8; i++) {
      const candidates = [evaluate(best.pan + step, best.tilt, best.focalLength), evaluate(best.pan - step, best.tilt, best.focalLength),
        evaluate(best.pan, best.tilt + step, best.focalLength), evaluate(best.pan, best.tilt - step, best.focalLength),
        evaluate(best.pan, best.tilt, best.focalLength * (1 + step / 40)), evaluate(best.pan, best.tilt, best.focalLength / (1 + step / 40))];
      const next = candidates.reduce((a, b) => b.score < a.score ? b : a, best);
      if (next === best) break;
      best = next;
    }
  }
  // Recheck the values a human will see, not an unrounded hidden candidate.
  const final = evaluate(Math.round(best.pan * 10) / 10, Math.round(best.tilt * 10) / 10, Math.round(best.focalLength * 10) / 10);
  if (!final.frame || issuesFor(ref, final.frame).length) return null;
  return { pan: final.pan, tilt: final.tilt, focalLength: final.focalLength, frame: final.frame };
}

export function blockingTimes(scene: BlockingScene): number[] {
  return [...new Set(scene.persons.flatMap(p => wegBereinigt(p.weg).map(w => w.t)))].sort((a,b) => a-b);
}

export function blockingAt(scene: BlockingScene, t: number): BlockingScene {
  return { ...scene, persons: scene.persons.map(p => {
    const point = personAnZeit(p.weg, t);
    return point ? { ...p, ...point } : p;
  }) };
}

export function assessBlocking(references: BlockingReference[], scene: BlockingScene): BlockingResult[] {
  return references.map((reference) => {
    const cam = scene.cameras.find((c) => c.id === reference.cameraId);
    const subject = scene.persons.find((p) => p.id === reference.subjectId);
    const problem = !cam ? 'missing-camera' : !subject ? 'missing-subject' : null;
    if (problem || !cam || !subject) return { reference, current: null, issues: [problem ?? 'missing-subject'], suggestion: null, fixed: !!cam?.locked };
    const optics = kameraBildwinkel(cam, scene);
    const fixed = !!cam.locked || (optics ? driveOf(cam, optics.camDef.type) === 'static' : false);
    const current = blockingFrame(cam, subject, scene);
    const issues: BlockingIssue[] = current ? issuesFor(reference.frame, current) : [optics ? 'out-of-frame' : 'unavailable-optics'];
    const obstructed = (camera: VenueCamera) => sightlineConflicts({
      cameras: [camera], walls: scene.walls ?? [], stages: scene.stages,
      defaultWallHeightM: scene.defaultWallHeightM,
      persons: scene.persons.filter(p => p.id !== subject.id).map(p => ({
        ...p, height: groundHeightAt(scene.stages, p.x, p.y) + p.height,
      })),
      targetFor: () => ({ x: subject.x, y: subject.y, z: groundHeightAt(scene.stages, subject.x, subject.y) + subject.height * 0.94 }),
    }).length > 0;
    const blocked = obstructed(cam);
    if (blocked) issues.unshift('obstructed');
    let suggestion = issues.length && !blocked && !fixed && optics ? suggest(cam, subject, scene, reference.frame) : null;
    // Only propose a small vertical correction on an adjustable support.
    if (blocked && !fixed && optics && ['tripod', 'pedestal'].includes(cam.mountType ?? 'tripod')) {
      const limits = rigLimits(cam);
      if (!cam.rigId || limits.rig) {
        for (let cm = 5; cm <= 30; cm += 5) {
          const z = Math.round((cam.z + cm / 100) * 1000) / 1000;
          if (z < limits.minHeightM || z > limits.maxHeightM) continue;
          const raised = { ...cam, z };
          if (obstructed(raised)) continue;
          const pose = suggest(raised, subject, scene, reference.frame);
          if (pose) { suggestion = { ...pose, z }; break; }
        }
      }
    }
    if (suggestion && cam.lockedDistance == null && !cam.lockedPersonId) {
      const pos = effectiveCameraPos(cam);
      const eye = groundHeightAt(scene.stages, subject.x, subject.y) + subject.height * 0.94;
      const distance = Math.hypot(subject.x - pos.x, subject.y - pos.y, eye - (suggestion.z ?? cam.z));
      suggestion.focusDistance = Math.max(0.1, Math.round(distance * 100) / 100);
    }
    return { reference, current, issues, suggestion, fixed };
  });
}

/** Other assigned shots that still show this subject at the selected time.
 * This is a coverage check, never a request to cut or repurpose a camera. */
export function coveringShots(results: BlockingResult[], shot: BlockingResult): BlockingReference[] {
  return results.filter(r =>
    r.reference.subjectId === shot.reference.subjectId &&
    r.reference.cameraId !== shot.reference.cameraId &&
    r.current?.headVisible && !r.issues.includes('obstructed')
  ).map(r => r.reference);
}

/** Shared by the preview renderer and the confirmed plan edit. */
export function blockingPatch(s: BlockingSuggestion): Partial<VenueCamera> {
  const { pan, tilt, focalLength, z, focusDistance } = s;
  return { pan, tilt, focalLength, ...(z == null ? {} : { z }), ...(focusDistance == null ? {} : { focusDistance }) };
}

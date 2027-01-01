import { describe, expect, it } from 'vitest';
import type { Camera, Lens, ReferencePerson, VenueCamera } from '../types';
import { assessBlocking, blockingFrame, captureBlocking, type BlockingScene } from '../utils/liveBlocking';
const body: Camera = { id: 'synthetic-camera', manufacturer: 'Synthetic', model: '36mm sensor', sensor: { name: 'FF', widthMm: 36, heightMm: 24, cropFactor: 1 }, mount: 'PL', resolutions: ['HD'], type: 'cinema' };
const lens: Lens = { id: 'synthetic-lens', manufacturer: 'Synthetic', model: '20–100', focalLengthMin: 20, focalLengthMax: 100, maxApertureWide: 4, mount: 'PL', type: 'zoom' };
const camera = (id: string, focalLength: number, patch: Partial<VenueCamera> = {}): VenueCamera => ({ id, label: id, cameraId: body.id, lensId: lens.id, x: 0, y: 0, z: 1.65, pan: 0, tilt: 0, aperture: 4, focusDistance: 10, focalLength, extenderActive: 1, color: '#ffffff', ...patch });
const person = (id: string, x: number, y: number): ReferencePerson => ({ id, x, y, label: id, height: 1.8, width: 0.5, objectType: 'person' });
const a = person('host', 10, 0), b = person('other', 10, 4);
const scene = (cameras: VenueCamera[], persons = [a,b]): BlockingScene => ({ cameras, persons, stages: [], customCameras: [body], customLenses: [lens] });

describe('live blocking stage rehearsal', () => {
  it('flags only moved assignments and provides an optical result without mutating cameras', () => {
    const cams = [camera('wide', 20), camera('close', 60), camera('fixed', 80, { locked: true }), camera('other', 45, { pan: Math.atan2(4,10)*180/Math.PI, aimTarget: { kind: 'person', id: b.id } })];
    const before = scene(cams), references = captureBlocking(before, a.id);
    expect(references).toHaveLength(4);
    expect(assessBlocking(references, before).every(r => !r.issues.length)).toBe(true);
    const moved = scene(cams.map(c => c.id === 'close' ? { ...c, x: 1.2 } : c), [{ ...a, y: -3 }, b]);
    const original = structuredClone(moved);
    const findings = assessBlocking(references, moved);
    expect(findings.map(r => [r.reference.cameraId, r.issues.length > 0])).toEqual([['wide', true], ['close', true], ['fixed', true], ['other', false]]);
    expect(findings[2].fixed).toBe(true);
    expect(findings[2].suggestion).toBeNull();
    expect(findings[1].suggestion).not.toBeNull();
    const p = findings[1].suggestion!;
    expect(p.focalLength).toBeGreaterThanOrEqual(20);
    expect(p.focalLength).toBeLessThanOrEqual(100);
    expect(p.frame.headVisible).toBe(true);
    expect(moved).toEqual(original);
    expect(assessBlocking(references, moved)).toEqual(findings);
  });
  it('uses the output mask and elevated stage, and excludes unframed or behind-camera subjects', () => {
    const c = camera('cam', 50), target = person('target', 10, 1.8);
    const s = scene([c],[target]);
    expect(blockingFrame(c,target,s)?.headVisible).toBe(true);
    expect(blockingFrame({ ...c, frameMask:'9:16' },target,s)?.headVisible).toBe(false);
    expect(captureBlocking(scene([{ ...c, frameMask:'9:16' }],[target]),target.id)).toEqual([]);
    const higher = { ...s, stages: [{ id:'stage', label:'Platform', x:8, y:0, width:4, height:4, elevationM:1 }] };
    expect(blockingFrame(c,target,higher)!.headY).toBeLessThan(blockingFrame(c,target,s)!.headY);
    expect(blockingFrame(c,person('behind',-5,0),s)).toBeNull();
  });
  it('reports deleted camera or subject and missing optics without proposing changes', () => {
    const c = camera('cam',50), s = scene([c]);
    const refs = captureBlocking(s,a.id);
    expect(assessBlocking(refs,scene([]))[0]).toMatchObject({ issues:['missing-camera'], suggestion:null });
    expect(assessBlocking(refs,scene([c],[]))[0]).toMatchObject({ issues:['missing-subject'], suggestion:null });
    expect(assessBlocking(refs,scene([{ ...c, lensId:'missing' }]))[0]).toMatchObject({ issues:['unavailable-optics'], suggestion:null });
  });
  it('does not silently relocate inherited rail orientation or static cameras', () => {
    const c = camera('cam',50,{ trackOffset:1, mountType:'dolly' });
    const s = scene([c]); const refs = captureBlocking(s,a.id);
    const moved = scene([c],[{...a,y:5}]);
    expect(assessBlocking(refs,moved)[0].issues.length).toBeGreaterThan(0);
    expect(assessBlocking(refs,moved)[0].suggestion).toBeNull();
    expect(assessBlocking(refs,scene([{...c,drive:'static'}],[{...a,y:5}]))[0]).toMatchObject({ fixed:true,suggestion:null });
  });
});

it('rejects optical adjustments through a tall obstruction but clears low objects', () => {
  const cams = [camera('close', 60)];
  const refs = captureBlocking(scene(cams), a.id);
  const moved = { ...a, y: -3 };
  const check = (height: number) => assessBlocking(refs, scene(cams, [moved, { ...person('block', 5, -1.5), height }]))[0];
  expect(check(2).issues).toContain('obstructed');
  expect(check(2).suggestion).toBeNull();
  expect(check(1).suggestion).not.toBeNull();
});

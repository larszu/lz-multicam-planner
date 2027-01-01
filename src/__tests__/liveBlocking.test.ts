import { describe, expect, it } from 'vitest';
import type { Camera, Lens, ReferencePerson, VenueCamera } from '../types';
import { blockingPatch, coveringShots, blockingTimes, blockingAt, assessBlocking, blockingFrame, captureBlocking, type BlockingScene } from '../utils/liveBlocking';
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

it('previews all subjects at shared waypoint times without editing the plan', () => {
  const s = scene([camera('cam', 50)], [
    { ...a, weg: [{ t: 10, x: 10, y: -4 }, { t: 0, x: 10, y: 0 }] },
    { ...b, weg: [{ t: 5, x: 8, y: 4 }] },
  ]);
  expect(blockingTimes(s)).toEqual([0,5,10]);
  expect(blockingAt(s,5).persons.map(p => p.y)).toEqual([-2,4]);
  expect(s.persons[0].y).toBe(0);
});

it('raises a tripod only within its limits and only with a clear new sightline', () => {
  const c = camera('tripod', 50);
  const refs = captureBlocking(scene([c]), a.id);
  const check = (cam: VenueCamera, height: number) => assessBlocking(refs, scene([cam], [a, { ...person('screen',5,0), height }]))[0];
  const raised = check(c, 1.72).suggestion!;
  expect(raised.z).toBe(1.75);
  expect(check({ ...c, z: raised.z! }, 1.72).issues).not.toContain('obstructed');
  expect(check({ ...c, locked: true }, 1.72).suggestion).toBeNull();
  expect(check({ ...c, z: 2.2 }, 1.96).suggestion).toBeNull();
});

it('only reports alternate coverage with a visible and unobstructed head', () => {
  const cams = [camera('close',100), camera('wide',20), camera('blocked',20,{ y: 2 })];
  const refs = captureBlocking(scene(cams),a.id);
  const moved = scene(cams,[{ ...a,y:-3 }, { ...person('screen',5,-0.5),height:3 }]);
  const results = assessBlocking(refs,moved);
  expect(results[0].issues).toContain('out-of-frame');
  expect(coveringShots(results,results[0]).map(r => r.cameraId)).toEqual(['wide']);
});

it('uses the same focus preview and plan patch while preserving focus locks', () => {
  const proposal = (patch: Partial<VenueCamera>) => {
    const cams = [camera('cam', 50, patch)];
    return blockingPatch(assessBlocking(captureBlocking(scene(cams), a.id), scene(cams, [{ ...a, y: -3 }]))[0].suggestion!);
  };
  expect(proposal({}).focusDistance).toBeCloseTo(Math.hypot(10,3), 2);
  expect(proposal({ lockedDistance: 10 })).not.toHaveProperty('focusDistance');
  expect(proposal({ lockedPersonId: a.id })).not.toHaveProperty('focusDistance');
  expect(proposal({})).not.toHaveProperty('frame');
});

// Testprojekt fuer `avplan-regie`: eine kleine Konzertbuehne, frei erfunden.
// Jede Regel des Exporters kommt darin vor. Die Datei, die daraus entsteht,
// liegt als Beispiel in `fixtures/avplan-regie-v1.example.json`.
import type { ReferencePerson, Venue, VenueCamera } from '../../types';

const cam = (id: string, label: string, over: Partial<VenueCamera>): VenueCamera => ({
  id, label, cameraId: 'sony-hdc-3500', lensId: 'fuj-ua18x7.6', x: 10, y: 20, z: 1.6, pan: -90, tilt: 0,
  focalLength: 30, aperture: 2.8, focusDistance: 10, color: '#ef4444', extenderActive: 1, useSpeedbooster: false, ...over,
});
const person = (id: string, label: string, over: Partial<ReferencePerson>): ReferencePerson => ({
  id, label, x: 10, y: 3, height: 1.8, width: 0.5, objectType: 'person', ...over,
});

export const REGIE_BEISPIEL: { projectId: string; venue: Venue; cameras: VenueCamera[]; persons: ReferencePerson[] } = {
  projectId: 'beispiel-konzert',
  venue: {
    name: 'Example Hall', widthM: 20, heightM: 24,
    stages: [
      { id: 'stage-1', label: 'Main stage', x: 4, y: 1, width: 12, height: 6, elevationM: 1 },
      { id: 'stage-2', label: 'B-Stage', x: 8, y: 12, width: 4, height: 3 },
    ],
    seatingBlocks: [{ id: 'seat-1', label: 'Stalls', x: 10, y: 14, width: 14, rows: 8, rowSpacingM: 0.9, rotationDeg: 0 }],
    videoWalls: [{ id: 'wall-1', x: 10, y: 1.2, widthM: 6, heightM: 3.4, bottomM: 2, rotationDeg: 0 }],
    directorZones: [
      { id: 'zone-1', label: 'Lectern', kind: 'trigger', x: 5, y: 4, width: 2, height: 2 },
      { id: 'zone-2', label: 'Backstage', kind: 'noShow', x: 0, y: 0, width: 4, height: 6 },
      { id: 'zone-3', label: '', kind: 'keepOut', x: 16, y: 8, width: 3, height: 6 },
    ],
  },
  cameras: [
    cam('cam-1', 'CAM 1', { mountType: 'tripod', extenderActive: 2, crew: { bediener: 'Operator A' } }),
    cam('cam-2', 'CAM 2', { mountType: 'fixed', cameraId: 'sony-fr7', lensId: 'sony-28-135', x: 4.5, y: 7.5, z: 2.4, pan: -30, tilt: -4 }),
    cam('cam-3', 'CAM 3', { mountType: 'dolly', x: 10, y: 9, z: 1.2, rigRotation: 0, trackLengthM: 8, trackOffset: 2 }),
    cam('cam-4', 'CAM 4', { mountType: 'jib', x: 17, y: 10, z: 3, pan: -140, travelShape: 'swing', travelRadiusM: 5, swingDeg: 120 }),
    cam('cam-5', 'CAM 5', { mountType: 'handheld', wireless: true, x: 6, y: 8, pan: -60 }),
    cam('cam-6', 'CAM 6', { mountType: 'pedestal', drive: 'remote', x: 13, y: 16 }),
    cam('cam-7', 'CAM 7', { mountType: 'fixed', x: 10, y: 23, z: 4, tilt: -8, cameraId: 'unknown-body', lensId: 'unknown-lens' }),
  ],
  persons: [
    person('person-1', 'Lead', { role: 'singer', x: 10, y: 5, weg: [{ t: 0, x: 10, y: 5 }, { t: 8, x: 13, y: 5 }] }),
    person('person-2', 'Guitar', { objectType: 'person-guitar', x: 7, y: 4.5, width: 0.8, facingDeg: 90 }),
    person('person-3', 'Bass', { role: 'bass', x: 13, y: 4.5, facingDeg: -270 }),
    person('person-4', 'Drums', { objectType: 'drums', x: 10, y: 2.5, height: 1.2, width: 1.5 }),
    person('person-5', 'Host', { role: 'speaker', x: 10, y: 13 }),
    person('person-6', 'Lectern', { objectType: 'lectern', x: 6, y: 5, height: 1.2, width: 0.7 }),
    person('person-7', 'Chair', { objectType: 'chair', x: 14, y: 10 }),
    person('person-8', 'Visitor', { x: 3, y: 20 }),
  ],
};

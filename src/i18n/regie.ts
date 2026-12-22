/**
 * Bedienung, Rolle und Zone in der Sprache des Nutzers. Schalter statt
 * Tabelle, damit die Schluessel literal dastehen und ein neuer Wert ohne
 * Uebersetzung beim Bauen auffaellt (wie `mount.ts`).
 */
import type { CameraDrive, DirectorZoneKind, SubjectRole } from '../types';

type T = (key: string, en: string) => string;

export function driveLabel(t: T, d: CameraDrive): string {
  switch (d) {
    case 'remote': return t('regie.drive.remote', 'Remote');
    case 'operator': return t('regie.drive.operator', 'Operator');
    case 'static': return t('regie.drive.static', 'Fixed');
  }
}

export function roleLabel(t: T, r: SubjectRole): string {
  switch (r) {
    case 'person': return t('regie.role.person', 'Person');
    case 'speaker': return t('regie.role.speaker', 'Speaker');
    case 'singer': return t('regie.role.singer', 'Singer');
    case 'choir': return t('regie.role.choir', 'Choir');
    case 'band': return t('regie.role.band', 'Band');
    case 'guitar': return t('regie.role.guitar', 'Guitar');
    case 'bass': return t('regie.role.bass', 'Bass');
    case 'drums': return t('regie.role.drums', 'Drums');
    case 'percussion': return t('regie.role.percussion', 'Percussion');
    case 'keys': return t('regie.role.keys', 'Keys');
    case 'strings': return t('regie.role.strings', 'Strings');
    case 'brass': return t('regie.role.brass', 'Brass');
    case 'woodwind': return t('regie.role.woodwind', 'Woodwind');
    case 'conductor': return t('regie.role.conductor', 'Conductor');
    case 'dj': return t('regie.role.dj', 'DJ');
  }
}

export function zoneKindLabel(t: T, k: DirectorZoneKind): string {
  switch (k) {
    case 'trigger': return t('regie.zone.trigger', 'Trigger zone');
    case 'noShow': return t('regie.zone.noShow', 'Never show');
    case 'keepOut': return t('regie.zone.keepOut', 'No rigs');
  }
}

export function zoneKindHint(t: T, k: DirectorZoneKind): string {
  switch (k) {
    case 'trigger': return t('regie.zone.trigger.hint', 'Somebody stepping in calls a shot, for example at the lectern.');
    case 'noShow': return t('regie.zone.noShow.hint', 'Never on air, for example backstage or the technical area.');
    case 'keepOut': return t('regie.zone.keepOut.hint', 'Dollies, cranes and pedestals stay out.');
  }
}

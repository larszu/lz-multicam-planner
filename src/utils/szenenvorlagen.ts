// Wiederverwendbare Szenenvorlagen (#291): ein Planstand (Raum, Kameras,
// Personen, Shotlisten ...) unter einem Namen im Browser/der App ablegen und
// spaeter wieder aufrufen. Die Liste ist reine Datenpflege; gespeichert wird
// ueber ein `Storage`-Objekt, damit sie ohne DOM testbar bleibt.

export const SZENEN_KEY = 'multicam-scene-templates';

export interface Szenenvorlage<T = unknown> { id: string; name: string; erstellt: string; datei: T }

export function vorlagenLesen<T = unknown>(storage: Pick<Storage, 'getItem'>): Szenenvorlage<T>[] {
  try {
    const j = JSON.parse(storage.getItem(SZENEN_KEY) ?? '[]');
    return Array.isArray(j) ? j.filter((v) => v && typeof v.id === 'string' && typeof v.name === 'string' && 'datei' in v) : [];
  } catch {
    return [];
  }
}

/** Legt eine Vorlage an oder ersetzt die gleichnamige. Gibt die neue Liste zurueck; `null`, wenn der Speicher voll ist. */
export function vorlageSpeichern<T>(storage: Pick<Storage, 'getItem' | 'setItem'>, name: string, datei: T, jetzt = new Date().toISOString()): Szenenvorlage<T>[] | null {
  const n = name.trim();
  if (!n) return null;
  const liste = vorlagenLesen<T>(storage).filter((v) => v.name !== n);
  liste.push({ id: `sv-${Date.now().toString(36)}-${liste.length}`, name: n, erstellt: jetzt, datei });
  try {
    storage.setItem(SZENEN_KEY, JSON.stringify(liste));
    return liste;
  } catch {
    return null;
  }
}

export function vorlageLoeschen(storage: Pick<Storage, 'getItem' | 'setItem'>, id: string): Szenenvorlage[] {
  const liste = vorlagenLesen(storage).filter((v) => v.id !== id);
  storage.setItem(SZENEN_KEY, JSON.stringify(liste));
  return liste;
}

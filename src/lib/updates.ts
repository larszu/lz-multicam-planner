// Die Bruecke zum Update-Dienst im Hauptprozess (`electron/updater.cjs`, #325).
// Im Browser und auf dem iPad gibt es sie nicht: dort liefert die Webseite bzw.
// der App Store die neue Fassung.

export interface UpdateCheck {
  state: 'available' | 'current' | 'offline' | 'failed' | 'unsupported';
  current: string;
  latest?: string;
  releaseDate?: string;
  notes?: string;
  /** Die App kann sich hier nicht selbst ersetzen; der Grund bestimmt den Hinweis. */
  manual?: 'mac' | 'portable' | 'other';
  /** Diese Version ist schon geladen und geprueft. */
  ready?: boolean;
  message?: string;
}

export type UpdateEvent =
  | { kind: 'progress'; percent: number }
  | { kind: 'install-failed'; message?: string };

export interface UpdatesBridge {
  check: () => Promise<UpdateCheck>;
  download: () => Promise<{ ok: boolean; message?: string }>;
  install: () => Promise<{ ok: boolean }>;
  openRelease: (version?: string) => Promise<boolean>;
  onEvent: (cb: (e: UpdateEvent) => void) => () => void;
}

export const updatesBridge = (): UpdatesBridge | undefined =>
  (globalThis as { multicamUpdates?: UpdatesBridge }).multicamUpdates;

/** Oeffnet den Update-Dialog aus dem Hilfe-Menue. */
export const UPDATES_OPEN_EVENT = 'multicam:updates';
export const openUpdates = () => window.dispatchEvent(new Event(UPDATES_OPEN_EVENT));

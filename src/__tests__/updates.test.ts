/// <reference types="node" />
// Updates nur nach Zustimmung (#325). Gefahren wird der echte Dienst
// (`electron/updater.cjs`) gegen einen nachgebauten electron-updater, ohne Netz.
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { updates as de } from '../i18n/de/updates';
// @ts-expect-error — Skript ohne Typen
import { manifestMaengel } from '../../scripts/release-manifest.mjs';

const { createUpdates, isNewer, notesText, releaseUrl } = createRequire(import.meta.url)('../../electron/updater.cjs');
const lies = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

interface Wunsch { ohneErgebnis?: boolean; version?: string; fehler?: Error; ladefehler?: Error; platform?: string; portable?: boolean; packaged?: boolean }

function baue(w: Wunsch = {}) {
  const rufe: string[] = [];
  const ereignisse: { kind: string; percent?: number; message?: string }[] = [];
  const geoeffnet: string[] = [];
  const updater = Object.assign(new EventEmitter(), {
    autoDownload: true,
    autoInstallOnAppQuit: true,
    allowDowngrade: true,
    checkForUpdates: async () => {
      rufe.push('check');
      if (w.fehler) throw w.fehler;
      if (w.ohneErgebnis) return null;
      return { updateInfo: { version: w.version ?? '9.9.0', releaseDate: '2027-01-05T08:00:00Z', releaseNotes: '<h2>Neu</h2><ul><li>A &amp; B</li></ul>' } };
    },
    downloadUpdate: async () => {
      rufe.push('download');
      updater.emit('download-progress', { percent: 41.7 });
      if (w.ladefehler) throw w.ladefehler;
      return [];
    },
    quitAndInstall: () => { rufe.push('install'); },
  });
  const u = createUpdates({
    loadUpdater: () => updater,
    app: { isPackaged: w.packaged ?? true, getVersion: () => '4.17.1' },
    shell: { openExternal: async (url: string) => { geoeffnet.push(url); } },
    platform: w.platform ?? 'win32',
    portable: w.portable ?? false,
    send: (e: { kind: string }) => ereignisse.push(e),
    watchdogMs: 5,
  });
  return { u, updater, rufe, ereignisse, geoeffnet };
}

describe('Updates in drei Schritten', () => {
  it('laedt nichts ohne Pruefung und installiert nichts ohne Laden', async () => {
    const { u, updater, rufe, ereignisse } = baue();
    expect(await u.download()).toEqual({ ok: false });
    expect(u.install()).toEqual({ ok: false });
    expect(rufe).toEqual([]);

    expect(await u.check()).toMatchObject({ state: 'available', latest: '9.9.0', notes: 'Neu\n• A & B' });
    expect(rufe).toEqual(['check']);
    expect([updater.autoDownload, updater.autoInstallOnAppQuit, updater.allowDowngrade]).toEqual([false, false, false]);
    expect(u.install()).toEqual({ ok: false });

    // Zwei Klicks laden einmal.
    expect(await Promise.all([u.download(), u.download()])).toEqual([{ ok: true }, { ok: true }]);
    expect(rufe).toEqual(['check', 'download']);
    expect(ereignisse).toEqual([{ kind: 'progress', percent: 42 }]);
    expect((await u.check()).ready).toBe(true);

    expect(u.install()).toEqual({ ok: true });
    // Die App laeuft hier weiter — genau dann muss sie es sagen.
    await vi.waitFor(() => expect(ereignisse[ereignisse.length - 1]).toEqual({ kind: 'install-failed' }));
    expect(rufe[rufe.length - 1]).toBe('install');
  });

  it.each([['darwin', false, 'mac'], ['win32', true, 'portable'], ['linux', false, 'other']])(
    '%s (portable: %s) nennt nur den Weg von Hand',
    async (platform, portable, grund) => {
      const { u, rufe } = baue({ platform, portable });
      expect((await u.check()).manual).toBe(grund);
      expect(await u.download()).toEqual({ ok: false });
      expect(rufe).toEqual(['check']);
    },
  );
});

describe('Was schiefgeht, wird gesagt', () => {
  it('unterscheidet offline, Fehler, aktuell und nicht installiert', async () => {
    expect((await baue({ fehler: new Error('net::ERR_INTERNET_DISCONNECTED') }).u.check()).state).toBe('offline');
    expect((await baue({ fehler: Object.assign(new Error('getaddrinfo'), { code: 'ENOTFOUND' }) }).u.check()).state).toBe('offline');
    expect(await baue({ fehler: new Error('Cannot find latest.yml\nStapel') }).u.check())
      .toEqual({ state: 'failed', current: '4.17.1', message: 'Cannot find latest.yml' });
    expect(await baue({ version: '4.17.1' }).u.check()).toEqual({ state: 'current', current: '4.17.1' });
    expect((await baue({ version: '4.16.9' }).u.check()).state).toBe('current');
    // electron-updater hat nicht nachgesehen: das ist nicht „aktuell“.
    expect((await baue({ ohneErgebnis: true, platform: 'linux' }).u.check()).state).toBe('failed');
    const dev = baue({ packaged: false });
    expect((await dev.u.check()).state).toBe('unsupported');
    expect(dev.rufe).toEqual([]);
  });

  it('installiert keine Datei, deren SHA-512 abweicht', async () => {
    const { u } = baue({ ladefehler: new Error('sha512 checksum mismatch') });
    await u.check();
    expect(await u.download()).toEqual({ ok: false, message: 'sha512 checksum mismatch' });
    expect(u.install()).toEqual({ ok: false });
  });

  it('behaelt den genauen Grund, wenn der Installer scheitert', async () => {
    const { u, updater, ereignisse } = baue();
    await u.check();
    await u.download();
    updater.quitAndInstall = () => { updater.emit('error', new Error('EACCES')); };
    u.install();
    await new Promise((r) => { setTimeout(r, 60); });
    expect(ereignisse.filter((e) => e.kind === 'install-failed')).toEqual([{ kind: 'install-failed', message: 'EACCES' }]);
  });
});

describe('Versionen, Texte und Adresse', () => {
  it('ordnet Versionen und kuerzt die Aenderungen', () => {
    expect(isNewer('4.10.0', '4.9.9') && isNewer('5.0.0', '5.0.0-beta.2') && isNewer('5.0.0-beta.10', '5.0.0-beta.2')).toBe(true);
    expect(isNewer('4.4.0', '4.4.0') || isNewer('5.0.0-beta.1', '5.0.0') || isNewer('neu', '4.4.0')).toBe(false);
    expect(notesText('x'.repeat(5000)).length).toBeLessThan(1210);
    expect(notesText(null)).toBe('');
  });

  it('laesst sich keine fremde Adresse unterschieben', async () => {
    const { u, geoeffnet } = baue();
    const basis = 'https://github.com/larszu/lz-multicam-planner/releases';
    await u.openRelease('4.18.0');
    await u.openRelease('../../../boese');
    await u.openRelease({ toString: () => 'x' });
    expect(geoeffnet).toEqual([`${basis}/tag/v4.18.0`, `${basis}/latest`, `${basis}/latest`]);
    expect(releaseUrl(undefined)).toBe(`${basis}/latest`);
  });
});

describe('Manifest im Release', () => {
  let ordner: string;
  beforeEach(() => { ordner = mkdtempSync(path.join(tmpdir(), 'mc-manifest-')); });
  afterEach(() => rmSync(ordner, { recursive: true, force: true }));

  it('passt zu den gebauten Dateien oder haelt den Release an', () => {
    const inhalt = Buffer.from('Installer');
    const sha = createHash('sha512').update(inhalt).digest('base64');
    const pruefe = (version = '4.18.0', name = 'latest.yml'): string => manifestMaengel(ordner, version, name).join('\n');
    const schreibe = (sha512: string, url = 'LZ-Setup.exe') => writeFileSync(path.join(ordner, 'latest.yml'),
      `version: 4.18.0\nfiles:\n  - url: ${url}\n    sha512: ${sha512}\n    size: ${inhalt.length}\nreleaseDate: '2027-01-05T08:00:00.000Z'\n`);
    writeFileSync(path.join(ordner, 'LZ-Setup.exe'), inhalt);
    schreibe(sha);
    expect(pruefe()).toBe('');
    expect(pruefe('4.19.0')).toMatch(/nennt Version/);
    expect(pruefe('4.18.0', 'latest-mac.yml')).toMatch(/fehlt/);
    schreibe(createHash('sha512').update('anders').digest('base64'));
    expect(pruefe()).toMatch(/SHA-512/);
    schreibe(sha, '../LZ-Setup.exe');
    expect(pruefe()).toMatch(/unerwarteter Dateiname/);
    // Der Fehler bis v4.18.0: das Manifest nennt Bindestriche, die Datei traegt Leerzeichen.
    writeFileSync(path.join(ordner, 'LZ Alt Setup.exe'), inhalt);
    schreibe(sha, 'LZ-Alt-Setup.exe');
    expect(pruefe()).toMatch(/LZ-Alt-Setup\.exe fehlt/);
  });
});

describe('Verdrahtung', () => {
  it('verbindet Hauptprozess, Preload und Release', () => {
    const main = lies('../../electron/main.cjs');
    const preload = lies('../../electron/preload.cjs');
    for (const kanal of ['updates:check', 'updates:download', 'updates:install', 'updates:open-release']) {
      expect(main).toContain(`ipcMain.handle('${kanal}'`);
      expect(preload).toContain(`ipcRenderer.invoke('${kanal}'`);
    }
    const pkg = JSON.parse(lies('../../package.json'));
    expect(pkg.dependencies['electron-updater']).toBeTruthy();
    expect(pkg.build.publish[0].repo).toBe('lz-multicam-planner');
    // GitHub macht aus Leerzeichen Punkte, electron-builder schreibt Bindestriche ins Manifest.
    for (const ziel of ['nsis', 'portable', 'mac', 'linux']) expect(pkg.build[ziel].artifactName).not.toMatch(/\s|productName/);
    expect(lies('../../.github/workflows/release.yml')).toContain('node scripts/release-manifest.mjs release');
  });

  it('hat jeden Text auch auf Deutsch', () => {
    const quelle = lies('../components/Layout/UpdateDialog.tsx') + lies('../components/Layout/Header.tsx');
    const keys = new Set([...quelle.matchAll(/t\('(updates\.\w+)'/g)].map((m) => m[1]));
    expect([...keys].sort()).toEqual(Object.keys(de).sort());
  });
});

it('verwirft eine alte Installationsfreigabe nach Versionswechsel oder Offline-Prüfung', async () => {
  const w: Wunsch = {};
  const { u } = baue(w);
  await u.check();
  await u.download();
  w.version = '10.0.0';
  expect((await u.check()).ready).toBeUndefined();
  expect(u.install()).toEqual({ ok: false });
  await u.download();
  w.fehler = new Error('ENOTFOUND');
  await u.check();
  expect(u.install()).toEqual({ ok: false });
  expect(await u.download()).toEqual({ ok: false });
});

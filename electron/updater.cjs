// ───────────────────────────────────────────────────────────────────────────
// Updates nur nach Zustimmung (#325).
//
// Pruefen, Laden und Installieren sind DREI Aufrufe, und jeder kommt aus einem
// Klick (die Pruefung beim Start ausgenommen, sie laedt nichts). Kein stiller
// Download, keine Installation beim Beenden, die niemand bestellt hat.
//
// Zwei Wege:
//  - Windows-Installer: electron-updater laedt den Installer, vergleicht ihn
//    mit der SHA-512 aus `latest.yml` und startet ihn auf Wunsch.
//  - Mac, Linux und Windows portable: die App ersetzt sich dort nicht selbst.
//    Auf dem Mac geht das nur, wenn die laufende und die neue Fassung mit
//    Developer ID signiert sind; dieser Weg ist noch nicht gebaut. Die App
//    nennt die neue Version und oeffnet auf Wunsch die Release-Seite.
//
// OFFEN in #325: `latest.yml` selbst ist nicht signiert. Die SHA-512 schuetzt
// vor beschaedigten und vertauschten Dateien, nicht vor einem uebernommenen
// GitHub-Konto.
//
// Die Abhaengigkeiten kommen als Parameter herein, damit der Test `updates.test.ts` den
// Ablauf ohne Electron und ohne Netz faehrt.
// ───────────────────────────────────────────────────────────────────────────
'use strict';

const RELEASES = 'https://github.com/larszu/lz-multicam-planner/releases';
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
/** So lange nach „Neu starten" muss die App beendet sein; sonst hat der Installer aufgegeben. */
const QUIT_WATCHDOG_MS = 20000;

/** Ist `a` neuer als `b`? Vorabversionen zaehlen vor der fertigen Fassung. */
function isNewer(a, b) {
  if (!SEMVER.test(a) || !SEMVER.test(b)) return false;
  const teile = (v) => {
    const i = v.indexOf('-');
    return { zahlen: (i < 0 ? v : v.slice(0, i)).split('.').map(Number), vorab: i < 0 ? null : v.slice(i + 1) };
  };
  const x = teile(a);
  const y = teile(b);
  for (let i = 0; i < 3; i += 1) {
    if (x.zahlen[i] !== y.zahlen[i]) return x.zahlen[i] > y.zahlen[i];
  }
  if (x.vorab === y.vorab) return false;
  if (x.vorab === null) return true;
  if (y.vorab === null) return false;
  return x.vorab.localeCompare(y.vorab, 'en', { numeric: true }) > 0;
}

/** Die Adresse baut die App selbst; aus dem Netz kommt hoechstens eine gueltige Versionsnummer hinein. */
const releaseUrl = (version) =>
  typeof version === 'string' && SEMVER.test(version) ? `${RELEASES}/tag/v${version}` : `${RELEASES}/latest`;

/** GitHub liefert die Aenderungen als HTML; der Dialog zeigt reinen Text. */
function notesText(notes, max = 1200) {
  const roh = Array.isArray(notes) ? notes.map((n) => (n && n.note) || '').join('\n') : String(notes || '');
  const text = roh
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<br\s*\/?>|<\/(p|h\d|ul|ol|div)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

const OFFLINE = /ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ERR_NETWORK_CHANGED|ERR_CONNECTION_|ERR_ADDRESS_UNREACHABLE|ERR_TIMED_OUT|ENOTFOUND|EAI_AGAIN|ENETUNREACH|ECONNREFUSED|ECONNRESET|ETIMEDOUT/;

const fehlerText = (err) => String((err && err.message) || err).split('\n')[0].slice(0, 300);

/**
 * @param {object} d
 * @param {() => object} d.loadUpdater  liefert den `autoUpdater` (erst bei Bedarf geladen)
 * @param {{ isPackaged: boolean, getVersion: () => string }} d.app
 * @param {{ openExternal: (url: string) => Promise<void> }} d.shell
 * @param {string} d.platform
 * @param {boolean} d.portable
 * @param {(ereignis: object) => void} d.send
 */
function createUpdates({ loadUpdater, app, shell, platform, portable, send, watchdogMs = QUIT_WATCHDOG_MS }) {
  let updater = null;
  /** Version, die geprueft wurde und sich laden laesst / die geladen und geprueft ist. */
  let angeboten = null;
  let prueft = false;
  let geladen = null;
  /** „Neu starten" wurde gewaehlt. */
  let installiert = false;
  /** Der laufende Ladevorgang; ein zweiter Klick haengt sich an, statt neu zu laden. */
  let laedt = null;
  /** Ein Fehlschlag je Versuch reicht: der Waechter soll keine genauere Meldung ueberschreiben. */
  let gemeldet = false;

  const manual = platform === 'win32' ? (portable ? 'portable' : null) : platform === 'darwin' ? 'mac' : 'other';

  const gescheitert = (err) => {
    if (gemeldet) return;
    gemeldet = true;
    installiert = false;
    send({ kind: 'install-failed', ...(err ? { message: fehlerText(err) } : {}) });
  };

  const holen = () => {
    if (updater) return updater;
    updater = loadUpdater();
    updater.autoDownload = false;
    updater.autoInstallOnAppQuit = false;
    updater.allowDowngrade = false;
    updater.on('download-progress', (p) => send({ kind: 'progress', percent: Math.round(p.percent) }));
    // Ohne Zuhoerer wuerfe Node den Fehler als unbehandelte Ausnahme.
    updater.on('error', (err) => { if (installiert) gescheitert(err); });
    return updater;
  };

  return {
    async check() {
      const current = app.getVersion();
      if (!app.isPackaged) return { state: 'unsupported', current };
      if (prueft || laedt || installiert) return { state: "failed", current };
      prueft = true;
      angeboten = null;
      try {
        const result = await holen().checkForUpdates();
        // `null` heisst: electron-updater hat gar nicht nachgesehen (etwa ein
        // entpacktes AppImage). Das ist kein „aktuell".
        if (!result || !result.updateInfo) return { state: 'failed', current };
        const info = result.updateInfo;
        if (!isNewer(info.version, current)) return { state: 'current', current };
        if (!manual) angeboten = info.version;
        return {
          state: 'available',
          current,
          latest: info.version,
          releaseDate: info.releaseDate,
          notes: notesText(info.releaseNotes),
          ...(manual ? { manual } : {}),
          ...(geladen === info.version ? { ready: true } : {}),
        };
      } catch (err) {
        const message = fehlerText(err);
        return { state: OFFLINE.test(`${(err && err.code) || ''} ${message}`) ? 'offline' : 'failed', current, message };
      } finally {
        prueft = false;
        if (geladen !== angeboten) geladen = null;
      }
    },

    async download() {
      if (!angeboten) return { ok: false };
      if (geladen === angeboten) return { ok: true };
      const version = angeboten;
      // electron-updater vergleicht die Datei mit der SHA-512 des Manifests und
      // wirft bei Abweichung; installiert ist dann noch nichts.
      if (!laedt) {
        laedt = Promise.resolve(holen().downloadUpdate())
          .then(() => { geladen = version; return { ok: true }; })
          .catch((err) => ({ ok: false, message: fehlerText(err) }))
          .finally(() => { laedt = null; });
      }
      return laedt;
    },

    install() {
      if (!geladen || geladen !== angeboten || installiert) return { ok: false };
      installiert = true;
      gemeldet = false;
      setImmediate(() => {
        try {
          updater.quitAndInstall();
        } catch (err) {
          gescheitert(err);
          return;
        }
        // Laeuft die App danach noch, hat der Installer still aufgegeben.
        setTimeout(() => gescheitert(null), watchdogMs).unref();
      });
      return { ok: true };
    },

    async openRelease(version) {
      await shell.openExternal(releaseUrl(version));
      return true;
    },
  };
}

module.exports = { createUpdates, isNewer, notesText, releaseUrl };

const { app, BrowserWindow, shell, session, ipcMain, safeStorage, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { registerAtem, closeAtem } = require('./atem.cjs');
const { registerMcp, stopMcp } = require('./mcp.cjs');
const { createUpdates } = require('./updater.cjs');

// productName changed from "MultiCam Planner" to "LZ Multicam Planner"; Electron
// derives userData from it. Pin the old folder so the stored device-library
// token and Chromium storage (projects, layouts, library cache) stay put.
if (app.isPackaged) app.setPath('userData', path.join(app.getPath('appData'), 'MultiCam Planner'));

// GPU-Wahl (Windows-Bericht: NVIDIA in den Windows-Grafikeinstellungen
// gewaehlt, die App lief trotzdem auf der Intel UHD und ruckelte).
// - force_high_performance_gpu: Chromium fordert auf Rechnern mit zwei GPUs
//   die leistungsstarke an (macOS: diskrete GPU; Windows: ANGLE/D3D11 mit
//   High-Performance-Praeferenz).
// - use-angle=d3d11: auf Windows das D3D11-Backend fest, kein stilles
//   Ausweichen auf D3D9/WARP, das immer die Standard-GPU nimmt.
// Muss vor `ready` stehen; danach wirken Schalter nicht mehr.
app.commandLine.appendSwitch('force_high_performance_gpu');
if (process.platform === 'win32') app.commandLine.appendSwitch('use-angle', 'd3d11');

// Diagnose fuer die Einstellungen: welche GPU Chromium sieht und benutzt,
// und welche EXE Windows in den Grafikeinstellungen braucht. Die portable
// Fassung laeuft aus einem entpackten Ordner in %TEMP%; der Pfad der
// gestarteten Datei steht in PORTABLE_EXECUTABLE_FILE.
ipcMain.handle('gpu-info:get', async () => {
  let basic = null;
  try { basic = await app.getGPUInfo('basic'); } catch { /* GPU-Prozess nicht bereit */ }
  let featureStatus = null;
  try { featureStatus = app.getGPUFeatureStatus(); } catch { /* vor ready */ }
  return {
    platform: process.platform,
    execPath: process.execPath,
    portableExecutable: process.env.PORTABLE_EXECUTABLE_FILE || null,
    switches: { forceHighPerformanceGpu: app.commandLine.hasSwitch('force_high_performance_gpu'), useAngle: app.commandLine.getSwitchValue('use-angle') || null },
    gpuDevice: Array.isArray(basic?.gpuDevice) ? basic.gpuDevice.map((d) => ({
      vendorId: d.vendorId, deviceId: d.deviceId, active: !!d.active,
      vendorString: d.vendorString || null, deviceString: d.deviceString || null, driverVersion: d.driverVersion || null,
    })) : [],
    webgl: featureStatus ? featureStatus.webgl : null,
  };
});

// Anmelde-Token der Geraetebibliothek (devices.zumpelars.de). Verschluesselt
// mit dem Schluesselbund des Betriebssystems; ohne Schluesselbund nur im
// Speicher dieser Sitzung — nie im Klartext auf der Platte. Der Inhalt wird
// nirgends geloggt.
const tokenFile = () => path.join(app.getPath('userData'), 'device-library-token.bin');
let sessionToken = null;

ipcMain.handle('device-library-token:get', () => {
  if (sessionToken !== null) return sessionToken;
  try {
    if (!safeStorage.isEncryptionAvailable()) return null;
    return safeStorage.decryptString(fs.readFileSync(tokenFile()));
  } catch {
    return null;
  }
});

ipcMain.handle('device-library-token:set', (_event, value) => {
  sessionToken = String(value);
  try {
    if (!safeStorage.isEncryptionAvailable()) return false;
    fs.writeFileSync(tokenFile(), safeStorage.encryptString(sessionToken), { mode: 0o600 });
    sessionToken = null;
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('device-library-token:clear', () => {
  sessionToken = null;
  try { fs.unlinkSync(tokenFile()); } catch { /* war nicht da */ }
});

// Projektdatei (#199). Geschrieben wird nur in Pfade, die der Nutzer in
// dieser Sitzung selbst in einem Dialog gewaehlt hat — der Renderer kann
// sonst keinen beliebigen Pfad ueberschreiben lassen.
const approvedPaths = new Set();
const PROJECT_FILTERS = [{ name: 'LZ Multicam Planner', extensions: ['mcplan'] }, { name: 'JSON', extensions: ['json'] }];
const lastDir = () => {
  const last = [...approvedPaths].pop();
  return last ? path.dirname(last) : app.getPath('documents');
};

const { textMitProjektNummer } = require('./lzmProjektMarker.cjs');

ipcMain.handle('project-file:save-as', async (event, defaultName, text) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const safeName = path.basename(String(defaultName || 'project.mcplan'));
  const r = await dialog.showSaveDialog(win, {
    defaultPath: path.join(lastDir(), safeName),
    filters: PROJECT_FILTERS,
  });
  if (r.canceled || !r.filePath) return null;
  const filePath = /\.(mcplan|json)$/i.test(r.filePath) ? r.filePath : `${r.filePath}.mcplan`;
  const m = textMitProjektNummer(String(text), filePath);
  await fs.promises.writeFile(filePath, m.text, 'utf8');
  approvedPaths.add(filePath);
  return { path: filePath, name: path.basename(filePath), projectNumber: m.projectNumber };
});

ipcMain.handle('project-file:write', async (_event, filePath, text) => {
  if (!approvedPaths.has(filePath)) return false;
  try {
    // Erst daneben schreiben, dann umbenennen: ein Abbruch mitten im
    // Schreiben laesst die alte Datei heil.
    const tmp = `${filePath}.tmp-${process.pid}`;
    await fs.promises.writeFile(tmp, textMitProjektNummer(String(text), filePath).text, 'utf8');
    await fs.promises.rename(tmp, filePath);
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('project-file:open', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: PROJECT_FILTERS, defaultPath: lastDir() });
  if (r.canceled || !r.filePaths[0]) return null;
  const filePath = r.filePaths[0];
  const text = textMitProjektNummer(await fs.promises.readFile(filePath, 'utf8'), filePath).text;
  approvedPaths.add(filePath);
  return { path: filePath, name: path.basename(filePath), text };
});

ipcMain.on('project-file:document-state', (event, state) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || process.platform !== 'darwin') return;
  win.setDocumentEdited(!!state.edited);
  win.setRepresentedFilename(state.path && approvedPaths.has(state.path) ? state.path : '');
});

// Updates (#325): pruefen, laden, installieren — jeder Schritt ein eigener
// Aufruf aus dem Dialog. `electron-updater` wird erst bei der ersten Pruefung geladen.
const updates = createUpdates({
  loadUpdater: () => require('electron-updater').autoUpdater,
  app,
  shell,
  platform: process.platform,
  portable: !!process.env.PORTABLE_EXECUTABLE_FILE,
  send: (ereignis) => {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send('updates:event', ereignis);
    }
  },
});
ipcMain.handle('updates:check', () => updates.check());
ipcMain.handle('updates:download', () => updates.download());
ipcMain.handle('updates:install', () => updates.install());
ipcMain.handle('updates:open-release', (_event, version) => updates.openRelease(version));

registerAtem();
registerMcp();
app.on('before-quit', () => { void closeAtem(); stopMcp(); });

const ALLOWED_EXTERNAL_PROTOCOLS = ['https:', 'mailto:'];

function createMainWindow() {
  const mainWindow = new BrowserWindow({
    width: 1600,
    height: 960,
    minWidth: 1200,
    minHeight: 720,
    autoHideMenuBar: true,
    backgroundColor: '#0f1117',
    // Running-app window / taskbar icon. In the packaged app `build/` is NOT
    // inside the asar (it's not in build.files), so the dev path would resolve
    // to nothing and the app would fall back to the default Electron icon.
    // electron-builder's extraResources copies build/icon.png to
    // <resources>/icon.png, so point there when packaged.
    icon: app.isPackaged
      ? path.join(process.resourcesPath, 'icon.png')
      : path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
  mainWindow.loadFile(indexPath);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (ALLOWED_EXTERNAL_PROTOCOLS.includes(parsed.protocol)) {
        shell.openExternal(url);
      }
    } catch { /* malformed URL — ignore */ }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault();
    }
  });

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        // img/media https: — Bild oder Video per URL als Inhalt einer LED-Wand (#213).
        'Content-Security-Policy': [
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
          "img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; connect-src 'self' https://generativelanguage.googleapis.com https://api.openai.com https://api.anthropic.com https://api.mistral.ai https://api.x.ai https://devices.zumpelars.de ws://localhost:9700 ws://127.0.0.1:9700 data:; " +
          "font-src 'self' data:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
        ],
      },
    });
  });
}

app.whenReady().then(() => {
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
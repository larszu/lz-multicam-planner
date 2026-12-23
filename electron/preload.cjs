// Bruecken zwischen Renderer und Hauptprozess: das Anmelde-Token der
// Geraetebibliothek im Schluesselbund (safeStorage), die Projektdatei (#199:
// Dialoge und Schreiben in eine vom Nutzer gewaehlte Datei), die
// GPU-Auskunft fuer die Einstellungen, ein ATEM ohne Bridge (atem.cjs) und die
// Updates (updater.cjs). Der Renderer bleibt sandboxed und ohne
// Node.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('multicamSecureStore', {
  get: () => ipcRenderer.invoke('device-library-token:get'),
  set: (value) => ipcRenderer.invoke('device-library-token:set', String(value)),
  clear: () => ipcRenderer.invoke('device-library-token:clear'),
});

contextBridge.exposeInMainWorld('multicamProjectFile', {
  saveAs: (defaultName, text) => ipcRenderer.invoke('project-file:save-as', String(defaultName), String(text)),
  write: (filePath, text) => ipcRenderer.invoke('project-file:write', String(filePath), String(text)),
  open: () => ipcRenderer.invoke('project-file:open'),
  setDocumentState: (state) => ipcRenderer.send('project-file:document-state', {
    path: state && typeof state.path === 'string' ? state.path : null,
    edited: !!(state && state.edited),
  }),
});

contextBridge.exposeInMainWorld('multicamGpu', {
  info: () => ipcRenderer.invoke('gpu-info:get'),
});

contextBridge.exposeInMainWorld('multicamUpdates', {
  check: () => ipcRenderer.invoke('updates:check'),
  download: () => ipcRenderer.invoke('updates:download'),
  install: () => ipcRenderer.invoke('updates:install'),
  openRelease: (version) => ipcRenderer.invoke('updates:open-release', version),
  onEvent: (cb) => {
    const h = (_e, ereignis) => cb(ereignis);
    ipcRenderer.on('updates:event', h);
    return () => ipcRenderer.removeListener('updates:event', h);
  },
});

contextBridge.exposeInMainWorld('multicamAtem', {
  connect: (host) => ipcRenderer.invoke('atem:connect', String(host)),
  disconnect: () => ipcRenderer.invoke('atem:disconnect'),
  command: (cmd, source) => ipcRenderer.invoke('atem:command', String(cmd), source === undefined ? undefined : Number(source)),
  onState: (cb) => {
    const h = (_e, state) => cb(state);
    ipcRenderer.on('atem:state', h);
    return () => ipcRenderer.removeListener('atem:state', h);
  },
});

contextBridge.exposeInMainWorld('multicamMcp', {
  status: () => ipcRenderer.invoke('mcp:status'),
  set: (wunsch) => ipcRenderer.invoke('mcp:set', {
    enabled: !!(wunsch && wunsch.enabled),
    writeAllowed: !!(wunsch && wunsch.writeAllowed),
  }),
  token: () => ipcRenderer.invoke('mcp:token'),
  serve: (handler) => {
    const h = async (_e, msg) => {
      let result;
      try {
        result = await handler(String(msg.name), msg.args && typeof msg.args === 'object' ? msg.args : {});
      } catch (err) {
        result = { text: String((err && err.message) || err), isError: true };
      }
      ipcRenderer.send('mcp:reply', { id: msg.id, result });
    };
    ipcRenderer.on('mcp:call', h);
    ipcRenderer.send('mcp:ready');
    return () => ipcRenderer.removeListener('mcp:call', h);
  },
});

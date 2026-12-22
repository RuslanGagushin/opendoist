const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('otNative', {
  platform: process.platform,
  request: (env) => ipcRenderer.invoke('ot:request', env),
  // The session, encrypted by the system. Read once at start, before anything is shown.
  loadSession: () => ipcRenderer.sendSync('ot:session:load'),
  saveSession: (value) => ipcRenderer.sendSync('ot:session:save', value),
  // Reminders of the coming days, shown as system notifications by the main process.
  setReminders: (items, active) => ipcRenderer.send('ot:reminders', items, active),
  onNotifyAction: (cb) => {
    const h = (_e, a) => cb(a);
    ipcRenderer.on('ot:notify-action', h);
    return () => ipcRenderer.removeListener('ot:notify-action', h);
  },
  getSettings: () => ipcRenderer.invoke('ot:settings'),
  setSettings: (patch) => ipcRenderer.invoke('ot:settings:set', patch),
  // Updates from the GitHub releases of the project (installed app only).
  getUpdateState: () => ipcRenderer.invoke('ot:update:state'),
  checkForUpdates: () => ipcRenderer.invoke('ot:update:check'),
  downloadUpdate: () => ipcRenderer.invoke('ot:update:download'),
  installUpdate: () => ipcRenderer.invoke('ot:update:install'),
  // A long-lived response (the server's live channel), read by the main process.
  streamOpen: (id, env) => ipcRenderer.send('ot:stream:open', id, env),
  streamClose: (id) => ipcRenderer.send('ot:stream:close', id),
  onStream: (cb) => {
    const h = (_e, m) => cb(m);
    ipcRenderer.on('ot:stream', h);
    return () => ipcRenderer.removeListener('ot:stream', h);
  },
  onUpdate: (cb) => {
    const h = (_e, s) => cb(s);
    ipcRenderer.on('ot:update', h);
    return () => ipcRenderer.removeListener('ot:update', h);
  },
});

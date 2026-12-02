const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('otNative', {
  platform: process.platform,
  request: (env) => ipcRenderer.invoke('ot:request', env),
  // Reminders of the coming days, shown as system notifications by the main process.
  setReminders: (items) => ipcRenderer.send('ot:reminders', items),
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
  onUpdate: (cb) => {
    const h = (_e, s) => cb(s);
    ipcRenderer.on('ot:update', h);
    return () => ipcRenderer.removeListener('ot:update', h);
  },
});

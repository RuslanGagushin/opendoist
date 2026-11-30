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
});

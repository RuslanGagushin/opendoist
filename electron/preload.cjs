const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('otNative', {
  platform: process.platform,
  request: (env) => ipcRenderer.invoke('ot:request', env),
});

const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('mat', {
  readContext: () => ipcRenderer.invoke('context:read'),
  startLocal: () => ipcRenderer.invoke('local:start'),
  startDeploy: (values) => ipcRenderer.invoke('deploy:start', values),
  onLog: (cb) => ipcRenderer.on('log', (_e, s) => cb(s)),
});

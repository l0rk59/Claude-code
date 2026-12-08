// The few native features the page may use: saving files, opening links.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('beatcrewNative', {
  platform: process.platform,
  saveFile: (name, data) => ipcRenderer.invoke('save-file', name, data),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
});

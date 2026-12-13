const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('linkArenaDesktop', {
  getInfo: () => ipcRenderer.invoke('platform:getInfo'),
  save: (payload) => ipcRenderer.invoke('platform:save', payload),
  load: () => ipcRenderer.invoke('platform:load'),
  toggleFullscreen: () => ipcRenderer.invoke('platform:toggleFullscreen'),
  quit: () => ipcRenderer.invoke('platform:quit'),
});

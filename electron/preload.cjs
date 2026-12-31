const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('steamAPI', {
  getInfo: () => ipcRenderer.invoke('steam:info'),
  unlockAchievement: (id) => ipcRenderer.invoke('steam:unlockAchievement', id),
  setRichPresence: (key, value) => ipcRenderer.invoke('steam:setRichPresence', key, value),
  cloudWrite: (jsonText) => ipcRenderer.invoke('steam:cloudWrite', jsonText),
  cloudRead: () => ipcRenderer.invoke('steam:cloudRead'),
});

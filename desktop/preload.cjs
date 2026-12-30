'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pmaxDesktop', {
  isDesktopApp: true,
  platform: process.platform,
  getInfo: () => ipcRenderer.invoke('pmax:get-info'),
  checkForUpdates: () => ipcRenderer.invoke('pmax:check-updates'),
  installUpdate: () => ipcRenderer.invoke('pmax:install-update'),
  onUpdateStatus: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('pmax:update-status', listener);
    return () => ipcRenderer.removeListener('pmax:update-status', listener);
  },
});

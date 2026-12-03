'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('formisBridge', Object.freeze({
  bootstrap: () => ipcRenderer.invoke('app:bootstrap'),
  saveWebAppUrl: (url) => ipcRenderer.invoke('config:saveUrl', String(url || '')),
  invoke: (action, payload) => ipcRenderer.invoke('api:invoke', String(action || ''), payload || {}),
  openExternal: (url) => ipcRenderer.invoke('app:openExternal', String(url || '')),
  copyText: (text) => ipcRenderer.invoke('app:copyText', String(text || '')),
  onWindowFocus: (callback) => {
    if (typeof callback !== 'function') {
      return () => {};
    }
    const listener = (_event, focused) => callback(Boolean(focused));
    ipcRenderer.on('window:focus', listener);
    return () => ipcRenderer.removeListener('window:focus', listener);
  },
  onSessionExpired: (callback) => {
    if (typeof callback !== 'function') {
      return () => {};
    }
    const listener = () => callback();
    ipcRenderer.on('session:expired', listener);
    return () => ipcRenderer.removeListener('session:expired', listener);
  }
}));

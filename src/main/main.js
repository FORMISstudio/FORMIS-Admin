'use strict';

const path = require('node:path');
const {
  app,
  BrowserWindow,
  ipcMain,
  safeStorage,
  shell,
  clipboard,
  session
} = require('electron');
const { createStorageManager } = require('./storage.js');
const { createApiDispatcher } = require('./apiClient.js');
const { validateHttpsExternalUrl } = require('../shared/hashing.js');

const CSP_HEADER = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'"
].join('; ');

let mainWindow = null;
let storage = null;
let apiDispatcher = null;
let expiryTimer = null;

function enforceSessionSecurity() {
  const defaultSession = session.defaultSession;

  defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });

  defaultSession.setPermissionCheckHandler(() => false);

  defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: Object.assign({}, details.responseHeaders, {
        'Content-Security-Policy': [CSP_HEADER]
      })
    });
  });

  defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const url = String(details.url || '');
    const allowedLocal = url.startsWith('file://') || url.startsWith('devtools://');
    callback({ cancel: !allowedLocal });
  });
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1080,
    minHeight: 680,
    backgroundColor: '#050505',
    title: 'FORMIS Admin',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '../../build/icon.png'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      spellcheck: false
    }
  });

  mainWindow.setMenuBarVisibility(false);

  mainWindow.once('ready-to-show', () => {
    if (mainWindow) {
      mainWindow.show();
    }
  });

  mainWindow.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (validateHttpsExternalUrl(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('focus', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:focus', true);
    }
  });

  mainWindow.on('blur', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:focus', false);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
}

function startSessionWatchdog() {
  if (expiryTimer) {
    clearInterval(expiryTimer);
  }
  let hadSession = Boolean(storage.loadSession());
  expiryTimer = setInterval(() => {
    const active = Boolean(storage.loadSession());
    if (hadSession && !active && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('session:expired');
    }
    hadSession = active;
  }, 15000);
}

function registerIpcHandlers() {
  ipcMain.handle('app:bootstrap', () => {
    const config = storage.readConfig();
    const sessionState = storage.getPublicSessionState();
    return {
      webAppUrl: config.webAppUrl,
      session: sessionState,
      encryptionAvailable: safeStorage.isEncryptionAvailable(),
      version: app.getVersion()
    };
  });

  ipcMain.handle('config:saveUrl', (_event, rawUrl) => {
    try {
      const saved = storage.writeConfig({ webAppUrl: rawUrl });
      return { ok: true, webAppUrl: saved.webAppUrl };
    } catch (err) {
      return { ok: false, message: err.message || 'Invalid URL.' };
    }
  });

  ipcMain.handle('api:invoke', async (_event, action, payload) => {
    return apiDispatcher.invokeAction(String(action || ''), payload || {});
  });

  ipcMain.handle('app:openExternal', async (_event, rawUrl) => {
    if (!validateHttpsExternalUrl(rawUrl)) {
      return { ok: false, message: 'Only https:// links can be opened externally.' };
    }
    await shell.openExternal(String(rawUrl));
    return { ok: true };
  });

  ipcMain.handle('app:copyText', (_event, text) => {
    clipboard.writeText(String(text === undefined || text === null ? '' : text));
    return { ok: true };
  });
}

app.whenReady().then(() => {
  storage = createStorageManager(app, safeStorage);
  apiDispatcher = createApiDispatcher(storage);
  enforceSessionSecurity();
  registerIpcHandlers();
  createMainWindow();
  startSessionWatchdog();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (expiryTimer) {
    clearInterval(expiryTimer);
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

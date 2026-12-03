'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { validateAppsScriptUrl } = require('../shared/hashing.js');

function createStorageManager(app, safeStorage) {
  let volatileSession = null;

  function getConfigPath() {
    return path.join(app.getPath('userData'), 'config.json');
  }

  function getSessionPath() {
    return path.join(app.getPath('userData'), 'session.bin');
  }

  function readConfig() {
    try {
      const file = getConfigPath();
      if (!fs.existsSync(file)) {
        return { webAppUrl: '' };
      }
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      const check = validateAppsScriptUrl(parsed && parsed.webAppUrl);
      return { webAppUrl: check.valid ? check.normalized : '' };
    } catch {
      return { webAppUrl: '' };
    }
  }

  function writeConfig(nextConfig) {
    const check = validateAppsScriptUrl(nextConfig && nextConfig.webAppUrl);
    if (!check.valid) {
      throw new Error(check.message || 'Invalid Apps Script Web App URL.');
    }
    const payload = { webAppUrl: check.normalized };
    const file = getConfigPath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(payload, null, 2), 'utf8');
    return payload;
  }

  function saveSession(sessionData) {
    if (!sessionData || !sessionData.token) {
      clearSession();
      return;
    }
    const record = {
      token: String(sessionData.token),
      admin: {
        username: String((sessionData.admin && sessionData.admin.username) || ''),
        role: String((sessionData.admin && sessionData.admin.role) || 'admin')
      },
      expiresAt: String(sessionData.expiresAt || '')
    };
    volatileSession = record;
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      const encrypted = safeStorage.encryptString(JSON.stringify(record));
      const file = getSessionPath();
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, encrypted);
    }
  }

  function loadSession() {
    let record = volatileSession;
    if (!record) {
      try {
        const file = getSessionPath();
        if (fs.existsSync(file) && safeStorage && safeStorage.isEncryptionAvailable()) {
          const encrypted = fs.readFileSync(file);
          const decrypted = safeStorage.decryptString(encrypted);
          record = JSON.parse(decrypted);
          volatileSession = record;
        }
      } catch {
        clearSession();
        return null;
      }
    }
    if (!record || !record.token) {
      return null;
    }
    const expiresMs = Date.parse(String(record.expiresAt || ''));
    if (!expiresMs || expiresMs <= Date.now()) {
      clearSession();
      return null;
    }
    return record;
  }

  function clearSession() {
    volatileSession = null;
    try {
      const file = getSessionPath();
      if (fs.existsSync(file)) {
        fs.unlinkSync(file);
      }
    } catch {
      return;
    }
  }

  function getPublicSessionState() {
    const session = loadSession();
    if (!session) {
      return { authenticated: false, admin: null, expiresAt: null };
    }
    return {
      authenticated: true,
      admin: session.admin,
      expiresAt: session.expiresAt
    };
  }

  return {
    readConfig,
    writeConfig,
    saveSession,
    loadSession,
    clearSession,
    getPublicSessionState
  };
}

module.exports = { createStorageManager };

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createStorageManager } = require('../src/main/storage.js');
const { createApiDispatcher } = require('../src/main/apiClient.js');

function createMockEnv() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'formis-test-'));
  const mockApp = {
    getPath: () => tempDir
  };
  const mockSafeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (plain) => Buffer.from('ENC:' + Buffer.from(plain, 'utf8').toString('base64'), 'utf8'),
    decryptString: (buf) => {
      const str = buf.toString('utf8');
      assert.equal(str.startsWith('ENC:'), true);
      return Buffer.from(str.slice(4), 'base64').toString('utf8');
    }
  };
  return { tempDir, mockApp, mockSafeStorage };
}

test('storage manager persists only validated Web App URL in config.json and encrypts session token', () => {
  const { tempDir, mockApp, mockSafeStorage } = createMockEnv();
  const storage = createStorageManager(mockApp, mockSafeStorage);

  assert.throws(() => {
    storage.writeConfig({ webAppUrl: 'http://script.google.com/macros/s/abc/exec' });
  });

  const saved = storage.writeConfig({
    webAppUrl: 'https://script.google.com/macros/s/AKfycbTest123/exec'
  });
  assert.equal(saved.webAppUrl, 'https://script.google.com/macros/s/AKfycbTest123/exec');

  const rawConfigOnDisk = JSON.parse(fs.readFileSync(path.join(tempDir, 'config.json'), 'utf8'));
  assert.deepEqual(Object.keys(rawConfigOnDisk), ['webAppUrl']);

  const futureIso = new Date(Date.now() + 3600 * 1000).toISOString();
  storage.saveSession({
    token: 'a'.repeat(64),
    admin: { username: 'owner', role: 'owner' },
    expiresAt: futureIso
  });

  const rawSessionBytes = fs.readFileSync(path.join(tempDir, 'session.bin'), 'utf8');
  assert.equal(rawSessionBytes.includes('a'.repeat(64)), false);
  assert.equal(rawSessionBytes.startsWith('ENC:'), true);

  const storageReloaded = createStorageManager(mockApp, mockSafeStorage);
  const loaded = storageReloaded.loadSession();
  assert.equal(loaded.token, 'a'.repeat(64));
  assert.equal(loaded.admin.username, 'owner');

  const publicState = storageReloaded.getPublicSessionState();
  assert.equal(publicState.authenticated, true);
  assert.equal('token' in publicState, false);

  fs.rmSync(tempDir, { recursive: true, force: true });
});

test('storage manager automatically purges expired sessions', () => {
  const { tempDir, mockApp, mockSafeStorage } = createMockEnv();
  const storage = createStorageManager(mockApp, mockSafeStorage);

  const pastIso = new Date(Date.now() - 5000).toISOString();
  storage.saveSession({
    token: 'b'.repeat(64),
    admin: { username: 'admin1', role: 'admin' },
    expiresAt: pastIso
  });

  assert.equal(storage.loadSession(), null);
  assert.equal(fs.existsSync(path.join(tempDir, 'session.bin')), false);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

test('api dispatcher blocks unpermitted actions and requires valid session for admin endpoints', async () => {
  const { tempDir, mockApp, mockSafeStorage } = createMockEnv();
  const storage = createStorageManager(mockApp, mockSafeStorage);
  storage.writeConfig({ webAppUrl: 'https://script.google.com/macros/s/AKfycbTest123/exec' });

  const dispatcher = createApiDispatcher(storage);

  const forbidden = await dispatcher.invokeAction('arbitrary.action', {});
  assert.equal(forbidden.ok, false);
  assert.equal(forbidden.errorCode, 'FORBIDDEN_ACTION');

  const unauth = await dispatcher.invokeAction('orders.list', {});
  assert.equal(unauth.ok, false);
  assert.equal(unauth.errorCode, 'UNAUTHORIZED');

  fs.rmSync(tempDir, { recursive: true, force: true });
});

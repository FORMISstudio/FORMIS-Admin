'use strict';

const { validateAppsScriptUrl } = require('../shared/hashing.js');

const ALLOWED_ACTIONS = new Set([
  'login',
  'verify',
  'logout',
  'dashboard.stats',
  'orders.list',
  'orders.update',
  'orders.create',
  'orders.delete',
  'tickets.list',
  'tickets.reply',
  'table.list',
  'table.update',
  'table.insert',
  'table.delete',
  'log.list'
]);

const PUBLIC_ACTIONS = new Set(['login', 'verify']);

async function postToAppsScript(webAppUrl, bodyObject) {
  const urlCheck = validateAppsScriptUrl(webAppUrl);
  if (!urlCheck.valid || !urlCheck.normalized) {
    return {
      ok: false,
      errorCode: 'MISSING_URL',
      message: urlCheck.message || 'Configure the Apps Script Web App URL in Settings first.'
    };
  }

  let response;
  try {
    response = await fetch(urlCheck.normalized, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
        'Accept': 'application/json'
      },
      body: JSON.stringify(bodyObject),
      signal: AbortSignal.timeout(55000)
    });
  } catch (err) {
    const timedOut = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return {
      ok: false,
      errorCode: timedOut ? 'NETWORK_TIMEOUT' : 'NETWORK_OFFLINE',
      message: timedOut
        ? 'Request timed out waiting for Google Apps Script.'
        : 'Network unreachable. Your unsaved edits are preserved locally.'
    };
  }

  const rawText = await response.text();
  if (!response.ok) {
    return {
      ok: false,
      errorCode: 'HTTP_ERROR',
      message: 'Backend returned HTTP ' + response.status + '.'
    };
  }

  try {
    return JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      errorCode: 'INVALID_JSON',
      message: 'Apps Script returned a non-JSON page. Check deployment permissions (Anyone with URL).'
    };
  }
}

function createApiDispatcher(storage) {
  async function invokeAction(action, payload = {}) {
    if (!ALLOWED_ACTIONS.has(action)) {
      return { ok: false, errorCode: 'FORBIDDEN_ACTION', message: 'Action is not permitted.' };
    }

    const config = storage.readConfig();
    if (!config.webAppUrl) {
      if (action === 'logout') {
        storage.clearSession();
        return { ok: true };
      }
      return {
        ok: false,
        errorCode: 'MISSING_URL',
        message: 'Set your Google Apps Script Web App URL before connecting.'
      };
    }

    const requestBody = Object.assign({}, payload, { action });

    if (!PUBLIC_ACTIONS.has(action)) {
      const session = storage.loadSession();
      if (!session) {
        if (action === 'logout') {
          return { ok: true };
        }
        return {
          ok: false,
          errorCode: 'UNAUTHORIZED',
          message: 'Your session has expired. Please sign in again.'
        };
      }
      requestBody.token = session.token;
    }

    const result = await postToAppsScript(config.webAppUrl, requestBody);

    if (action === 'verify' && result && result.ok && result.token) {
      storage.saveSession({
        token: result.token,
        admin: result.admin,
        expiresAt: result.expiresAt
      });
      const sanitized = Object.assign({}, result);
      delete sanitized.token;
      return sanitized;
    }

    if (action === 'logout') {
      storage.clearSession();
      return { ok: true };
    }

    if (result && result.errorCode === 'UNAUTHORIZED') {
      storage.clearSession();
    }

    return result;
  }

  return { invokeAction };
}

module.exports = { createApiDispatcher };

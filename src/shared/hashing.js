'use strict';

const crypto = require('node:crypto');

const DEFAULT_HASH_ROUNDS = 10000;

function sha256Hex(input) {
  return crypto.createHash('sha256').update(String(input), 'utf8').digest('hex');
}

function hashSecret(secret, salt, rounds = DEFAULT_HASH_ROUNDS) {
  if (!salt || !secret) {
    throw new Error('Both secret and salt are required.');
  }
  if (!Number.isInteger(rounds) || rounds < 1) {
    throw new Error('Hash rounds must be a positive integer.');
  }
  let current = String(salt) + ':' + String(secret);
  for (let i = 0; i < rounds; i++) {
    current = sha256Hex(current + ':' + i);
  }
  return current;
}

function timingSafeEqualStrings(left, right) {
  const a = String(left || '');
  const b = String(right || '');
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifySecret(secret, salt, expectedHash, rounds = DEFAULT_HASH_ROUNDS) {
  if (!secret || !salt || !expectedHash) {
    return false;
  }
  const computed = hashSecret(secret, salt, rounds);
  return timingSafeEqualStrings(computed, String(expectedHash).trim());
}

function generateSaltHex(byteLength = 16) {
  return crypto.randomBytes(byteLength).toString('hex');
}

function generateSessionTokenHex(byteLength = 32) {
  return crypto.randomBytes(byteLength).toString('hex');
}

function hashSessionToken(rawToken) {
  return sha256Hex(String(rawToken || '').trim());
}

function validateHttpsExternalUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function validateAppsScriptUrl(rawUrl) {
  if (!rawUrl || String(rawUrl).trim() === '') {
    return { valid: true, normalized: '' };
  }
  try {
    const parsed = new URL(String(rawUrl).trim());
    if (parsed.protocol !== 'https:') {
      return { valid: false, message: 'Apps Script Web App URL must use https://' };
    }
    const allowedHost =
      parsed.hostname === 'script.google.com' ||
      parsed.hostname === 'script.googleusercontent.com';
    if (!allowedHost) {
      return { valid: false, message: 'URL host must be script.google.com' };
    }
    return { valid: true, normalized: parsed.toString() };
  } catch {
    return { valid: false, message: 'Enter a valid HTTPS URL.' };
  }
}

module.exports = {
  DEFAULT_HASH_ROUNDS,
  sha256Hex,
  hashSecret,
  timingSafeEqualStrings,
  verifySecret,
  generateSaltHex,
  generateSessionTokenHex,
  hashSessionToken,
  validateHttpsExternalUrl,
  validateAppsScriptUrl
};

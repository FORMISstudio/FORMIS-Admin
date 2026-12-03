'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const domain = require('../src/renderer/js/domain.js');
const hashing = require('../src/shared/hashing.js');

test('deposit calculation: 40% of USD rounded up for non-RU orders', () => {
  const fin = domain.calculateOrderFinancials({
    usd: 249,
    rub: 24000,
    country: 'US',
    paid: false,
    'deposit-paid': false,
    stage: 'Received'
  });

  assert.equal(fin.isRu, false);
  assert.equal(fin.currency, 'USD');
  assert.equal(fin.depositAmount, 100);
  assert.equal(fin.postDepositBalance, 149);
  assert.equal(fin.remainingBalance, 249);
  assert.equal(fin.downloadUnlocked, false);
});

test('deposit calculation: 50% of RUB rounded up for RU orders', () => {
  const fin = domain.calculateOrderFinancials({
    usd: 150,
    rub: 15001,
    country: 'ru',
    paid: false,
    'deposit-paid': true,
    stage: 'In progress'
  });

  assert.equal(fin.isRu, true);
  assert.equal(fin.currency, 'RUB');
  assert.equal(fin.depositAmount, 7501);
  assert.equal(fin.remainingBalance, 7500);
  assert.equal(fin.isRemainingDue, false);
});

test('remaining balance and download unlock rules across Done and paid states', () => {
  const awaitingBalance = domain.calculateOrderFinancials({
    usd: 500,
    rub: 48000,
    country: 'DE',
    paid: false,
    'deposit-paid': true,
    stage: 'Done'
  });
  assert.equal(awaitingBalance.depositAmount, 200);
  assert.equal(awaitingBalance.remainingBalance, 300);
  assert.equal(awaitingBalance.isRemainingDue, true);
  assert.equal(awaitingBalance.downloadUnlocked, false);

  const paidInProgress = domain.calculateOrderFinancials({
    usd: 500,
    rub: 48000,
    country: 'DE',
    paid: true,
    'deposit-paid': true,
    stage: 'Review'
  });
  assert.equal(paidInProgress.remainingBalance, 0);
  assert.equal(paidInProgress.downloadUnlocked, false);

  const paidAndDone = domain.calculateOrderFinancials({
    usd: 500,
    rub: 48000,
    country: 'DE',
    paid: true,
    'deposit-paid': true,
    stage: 'Done'
  });
  assert.equal(paidAndDone.remainingBalance, 0);
  assert.equal(paidAndDone.isRemainingDue, false);
  assert.equal(paidAndDone.downloadUnlocked, true);
});

test('deposit-paid transition advances Received order to In progress', () => {
  const res = domain.computeDepositTransition({ stage: 'Received', 'deposit-paid': false }, true);
  assert.deepEqual(res, { nextStage: 'In progress', autoAdvanced: true });

  const alreadyInReview = domain.computeDepositTransition({ stage: 'Review', 'deposit-paid': false }, true);
  assert.deepEqual(alreadyInReview, { nextStage: 'Review', autoAdvanced: false });
});

test('order lifecycle flags 2-day reminder and 5-day cancellation on unpaid Received orders', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');

  const remindOrder = domain.evaluateOrderLifecycle({
    stage: 'Received',
    paid: false,
    'deposit-paid': false,
    created: '2026-12-07T10:00:00Z',
    reminded: ''
  }, now);
  assert.equal(remindOrder.shouldRemind, true);
  assert.equal(remindOrder.shouldCancel, false);

  const cancelOrder = domain.evaluateOrderLifecycle({
    stage: 'Received',
    paid: false,
    'deposit-paid': false,
    created: '2026-12-04T10:00:00Z',
    reminded: '2026-12-06T12:00:00Z'
  }, now);
  assert.equal(cancelOrder.shouldRemind, false);
  assert.equal(cancelOrder.shouldCancel, true);
});

test('conflict detection catches stale old values and passes matching baselines', () => {
  const serverRow = {
    order: 'FM-1001',
    stage: 'Review',
    paid: false,
    usd: 400,
    cert: 'line-a\r\nline-b'
  };

  const cleanChanges = {
    stage: { old: 'Review', new: 'Done' },
    cert: { old: 'line-a\nline-b', new: 'line-a\nline-b\nline-c' }
  };
  const noConflict = domain.detectRowConflicts('orders', serverRow, cleanChanges);
  assert.equal(noConflict.hasConflict, false);
  assert.equal(noConflict.conflicts.length, 0);

  const staleChanges = {
    stage: { old: 'In progress', new: 'Done' },
    usd: { old: 350, new: 450 }
  };
  const conflict = domain.detectRowConflicts('orders', serverRow, staleChanges);
  assert.equal(conflict.hasConflict, true);
  assert.equal(conflict.conflicts.length, 2);
  assert.equal(conflict.conflicts[0].column, 'stage');
  assert.equal(conflict.conflicts[0].currentValue, 'Review');
  assert.equal(conflict.conflicts[1].column, 'usd');
});

test('buildRecordKey uses natural keys and buildDiffChanges isolates modified columns', () => {
  assert.equal(domain.buildRecordKey('orders', { order: 'FM-900' }), 'FM-900');
  assert.equal(domain.buildRecordKey('tickets', { ticket: 'TK-42' }), 'TK-42');
  assert.equal(
    domain.buildRecordKey('methods', { countries: 'RU, BY', method: 'sbp' }),
    'RU, BY::sbp'
  );
  assert.equal(domain.buildRecordKey('promos', { code: 'WINTER25' }), 'WINTER25');

  const diff = domain.buildDiffChanges(
    'orders',
    { stage: 'Received', usd: 200, country: 'us', paid: false },
    { stage: 'In progress', usd: '200', country: 'us', paid: false }
  );
  assert.deepEqual(diff, {
    stage: { old: 'Received', new: 'In progress' }
  });
});

test('table validation enforces numeric usd/rub/discount and uppercase country codes', () => {
  const invalidPromo = domain.validateTableRow('promos', { code: 'TEST', discount: 'abc' });
  assert.equal(invalidPromo.valid, false);

  const validMethod = domain.validateTableRow('methods', {
    countries: 'US, EU',
    method: 'card',
    title: 'Bank Card'
  });
  assert.equal(validMethod.valid, true);

  const invalidOrder = domain.validateTableRow('orders', {
    order: 'FM-1',
    stage: 'UnknownStage',
    usd: 100,
    rub: 9000,
    country: 'USA123'
  });
  assert.equal(invalidOrder.valid, false);
  assert.equal(invalidOrder.errors.length, 2);
});

test('hashing helpers produce deterministic salted multi-round SHA-256 digests and verify safely', () => {
  const saltA = hashing.generateSaltHex(16);
  const saltB = hashing.generateSaltHex(16);
  assert.equal(saltA.length, 32);
  assert.notEqual(saltA, saltB);

  const digest1 = hashing.hashSecret('CorrectHorseBatteryStaple!', saltA, 500);
  const digest2 = hashing.hashSecret('CorrectHorseBatteryStaple!', saltA, 500);
  const digestDifferentSalt = hashing.hashSecret('CorrectHorseBatteryStaple!', saltB, 500);

  assert.equal(digest1.length, 64);
  assert.equal(digest1, digest2);
  assert.notEqual(digest1, digestDifferentSalt);
  assert.equal(hashing.verifySecret('CorrectHorseBatteryStaple!', saltA, digest1, 500), true);
  assert.equal(hashing.verifySecret('WrongPassword', saltA, digest1, 500), false);

  const sessionToken = hashing.generateSessionTokenHex(32);
  assert.equal(sessionToken.length, 64);
  assert.equal(hashing.hashSessionToken(sessionToken).length, 64);
  assert.notEqual(hashing.hashSessionToken(sessionToken), sessionToken);
});

test('URL validators enforce strict https external links and Google Apps Script endpoint host', () => {
  assert.equal(hashing.validateHttpsExternalUrl('https://formis.space/pay/?order=FM-1'), true);
  assert.equal(hashing.validateHttpsExternalUrl('http://formis.space'), false);
  assert.equal(hashing.validateHttpsExternalUrl('javascript:alert(1)'), false);
  assert.equal(hashing.validateHttpsExternalUrl('file:///C:/Windows/win.ini'), false);

  assert.equal(
    hashing.validateAppsScriptUrl('https://script.google.com/macros/s/AKfycbx123/exec').valid,
    true
  );
  assert.equal(hashing.validateAppsScriptUrl('https://evil.example.com/exec').valid, false);
});

test('filterValidRecords strips empty checkbox rows and phantom cleared rows in Orders and Tickets', () => {
  const rawOrders = [
    { order: '', username: '', paid: false, 'deposit-paid': false, stage: 'Received', usd: 0, rub: 0 },
    { order: '   ', username: '', paid: false, 'deposit-paid': false, stage: '', usd: 0, rub: 0 },
    { order: 'FM-GHOST', username: '', amount: '', usd: 0, rub: 0, payment: '', cert: '', 'download-code': '', created: '' },
    { order: 'FM-REAL', username: '@client', amount: 'Landing Page', usd: 350, rub: 32000, stage: 'Received', paid: false, 'deposit-paid': false }
  ];

  const validOrders = domain.filterValidRecords('orders', rawOrders);
  assert.equal(validOrders.length, 1);
  assert.equal(validOrders[0].order, 'FM-REAL');
  assert.equal(validOrders[0]._key, 'FM-REAL');

  const stats = domain.computeDashboardStats(validOrders, [{ ticket: '', reply: '' }]);
  assert.equal(stats.awaitingDeposit, 1);
});

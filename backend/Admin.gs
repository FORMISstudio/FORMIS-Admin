const ADMIN_CONSTANTS = {
  HASH_ROUNDS: 1200,
  LEGACY_HASH_ROUNDS: 10000,
  OTP_HASH_ROUNDS: 200,
  FAST_SALT_PREFIX: 'r1200$',
  CHALLENGE_TTL_SECONDS: 120,
  CHALLENGE_MAX_ATTEMPTS: 3,
  SESSION_TTL_SECONDS: 21600,
  MAX_FAILED_ATTEMPTS: 5,
  LOCKOUT_MINUTES: 15,
  RATE_LIMIT_WINDOW_SECONDS: 60,
  RATE_LIMIT_MAX_ATTEMPTS: 10,
  DEFAULT_LOGIN_MODE: 'telegram_otp'
};

const ORDER_STAGES = ['Received', 'In progress', 'Review', 'Done', 'Cancelled'];

const TABLE_SPECS = {
  orders: {
    property: 'ORDERS_SHEET_ID',
    preferredSheetName: 'Orders',
    columns: [
      'order', 'username', 'amount', 'usd', 'rub', 'payment',
      'paid', 'deposit-paid', 'stage', 'payment-type', 'cert',
      'download-code', 'country', 'created', 'reminded'
    ],
    writable: [
      'username', 'amount', 'usd', 'rub', 'payment',
      'paid', 'deposit-paid', 'stage', 'payment-type', 'cert',
      'download-code', 'country', 'reminded'
    ],
    booleans: ['paid', 'deposit-paid'],
    numbers: ['usd', 'rub'],
    keyColumns: ['order']
  },
  tickets: {
    property: 'TICKETS_SHEET_ID',
    preferredSheetName: 'Tickets',
    columns: ['ticket', 'type', 'message', 'reply', 'created'],
    writable: ['reply'],
    booleans: [],
    numbers: [],
    keyColumns: ['ticket']
  },
  pricing: {
    property: 'PRICING_SHEET_ID',
    preferredSheetName: 'Pricing',
    columns: ['title', 'description', 'price', 'type', 'usd', 'rub'],
    writable: ['title', 'description', 'price', 'type', 'usd', 'rub'],
    booleans: [],
    numbers: ['usd', 'rub'],
    keyColumns: ['title', 'type']
  },
  methods: {
    property: 'METHODS_SHEET_ID',
    preferredSheetName: 'Methods',
    columns: ['countries', 'method', 'title', 'details', 'steps', 'note'],
    writable: ['countries', 'method', 'title', 'details', 'steps', 'note'],
    booleans: [],
    numbers: [],
    keyColumns: ['countries', 'method']
  },
  promos: {
    property: 'PROMOS_SHEET_ID',
    preferredSheetName: 'Promos',
    columns: ['code', 'discount'],
    writable: ['code', 'discount'],
    booleans: [],
    numbers: ['discount'],
    keyColumns: ['code']
  },
  reviews: {
    property: 'REVIEWS_SHEET_ID',
    preferredSheetName: 'Reviews',
    columns: ['username', 'review', 'link'],
    writable: ['username', 'review', 'link'],
    booleans: [],
    numbers: [],
    keyColumns: ['username', 'link', 'review']
  },
  works: {
    property: 'WORKS_SHEET_ID',
    preferredSheetName: 'Works',
    columns: ['title', 'link'],
    writable: ['title', 'link'],
    booleans: [],
    numbers: [],
    keyColumns: ['title', 'link']
  },
  guides: {
    property: 'GUIDES_SHEET_ID',
    preferredSheetName: 'Guides',
    columns: ['title', 'text'],
    writable: ['title', 'text'],
    booleans: [],
    numbers: [],
    keyColumns: ['title']
  },
  admins: {
    property: 'ADMINS_SHEET_ID',
    preferredSheetName: 'Admins',
    columns: [
      'username', 'password-hash', 'salt', 'role',
      'telegram-chat-id', 'active', 'failed', 'locked-until',
      'pin-hash', 'pin-salt'
    ],
    writable: [],
    booleans: ['active'],
    numbers: ['failed'],
    keyColumns: ['username']
  },
  log: {
    property: 'LOG_SHEET_ID',
    preferredSheetName: 'Log',
    columns: ['time', 'admin', 'action', 'table', 'key', 'column', 'old', 'new'],
    writable: [],
    booleans: [],
    numbers: [],
    keyColumns: []
  }
};

const CONTENT_TABLES = ['pricing', 'methods', 'promos', 'reviews', 'works', 'guides'];

const ADMIN_ACTIONS = [
  'login',
  'logout',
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
  'log.list',
  'dashboard.stats'
];

function isAdminRequest(payload) {
  if (!payload || typeof payload.action !== 'string') {
    return false;
  }
  if (payload.action === 'verify') {
    return Boolean(payload.challengeId);
  }
  return ADMIN_ACTIONS.indexOf(payload.action) !== -1;
}

function handleAdminPost(payload) {
  try {
    const action = String((payload && payload.action) || '');
    if (action === 'login') {
      return adminReply(handleAdminLogin(payload));
    }
    if (action === 'verify') {
      return adminReply(handleAdminVerify(payload));
    }
    if (action === 'logout') {
      return adminReply(handleAdminLogout(payload));
    }
    const session = requireAdminSession(payload && payload.token);
    if (!session) {
      return adminReply({
        ok: false,
        errorCode: 'UNAUTHORIZED',
        message: 'Session expired or invalid. Please sign in again.'
      });
    }
    return adminReply(dispatchAuthenticatedAction(action, payload, session));
  } catch (err) {
    return adminReply({
      ok: false,
      errorCode: 'SERVER_ERROR',
      message: err && err.message ? String(err.message) : 'Unexpected server error.'
    });
  }
}

function dispatchAuthenticatedAction(action, payload, session) {
  switch (action) {
    case 'dashboard.stats':
      return handleDashboardStats();
    case 'orders.list':
      return handleOrdersList();
    case 'orders.update':
      return handleOrdersUpdate(payload, session);
    case 'orders.create':
      return handleOrdersCreate(payload, session);
    case 'orders.delete':
      return handleOrdersDelete(payload, session);
    case 'tickets.list':
      return handleTicketsList();
    case 'tickets.reply':
      return handleTicketsReply(payload, session);
    case 'table.list':
      return handleContentList(payload);
    case 'table.update':
      return handleContentUpdate(payload, session);
    case 'table.insert':
      return handleContentInsert(payload, session);
    case 'table.delete':
      return handleContentDelete(payload, session);
    case 'log.list':
      return handleLogList(payload);
    default:
      return { ok: false, errorCode: 'UNKNOWN_ACTION', message: 'Unsupported admin action.' };
  }
}

function adminReply(body) {
  if (typeof jsonResponse === 'function') {
    return jsonResponse(body);
  }
  return ContentService
    .createTextOutput(JSON.stringify(body))
    .setMimeType(ContentService.MimeType.JSON);
}

function getScriptProp(key) {
  return PropertiesService.getScriptProperties().getProperty(key) || '';
}

function getLoginMode() {
  const raw = String(getScriptProp('LOGIN_MODE') || '').trim().toLowerCase();
  return raw === 'pin' ? 'pin' : ADMIN_CONSTANTS.DEFAULT_LOGIN_MODE;
}

function bytesToHex(bytes) {
  const parts = [];
  for (let i = 0; i < bytes.length; i++) {
    const unsigned = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    parts.push((unsigned < 16 ? '0' : '') + unsigned.toString(16));
  }
  return parts.join('');
}

function sha256Hex(input) {
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    input,
    Utilities.Charset.UTF_8
  );
  return bytesToHex(digest);
}

function hashSecret(secret, salt, rounds) {
  const totalRounds = rounds || ADMIN_CONSTANTS.HASH_ROUNDS;
  let current = String(salt) + ':' + String(secret);
  for (let i = 0; i < totalRounds; i++) {
    current = sha256Hex(current + ':' + i);
  }
  return current;
}

function parseStoredSalt(rawSalt) {
  const text = String(rawSalt || '').trim();
  const prefix = ADMIN_CONSTANTS.FAST_SALT_PREFIX;
  if (text.indexOf(prefix) === 0) {
    return { salt: text.slice(prefix.length), rounds: ADMIN_CONSTANTS.HASH_ROUNDS, isFast: true };
  }
  return { salt: text, rounds: ADMIN_CONSTANTS.LEGACY_HASH_ROUNDS, isFast: false };
}

function timingSafeEqual(a, b) {
  const left = String(a || '');
  const right = String(b || '');
  if (left.length !== right.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < left.length; i++) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
}

function verifyStoredSecret(secret, rawSalt, expectedHash) {
  const parsed = parseStoredSalt(rawSalt);
  if (!parsed.salt || !expectedHash) {
    return { valid: false, needsUpgrade: false };
  }
  const computed = hashSecret(secret, parsed.salt, parsed.rounds);
  const valid = timingSafeEqual(computed, String(expectedHash || '').trim());
  return { valid: valid, needsUpgrade: valid && !parsed.isFast };
}

function generateRandomHex(byteLength) {
  const chunks = [];
  while (chunks.join('').length < byteLength * 2) {
    const seed = Utilities.getUuid() + ':' + new Date().getTime() + ':' + Math.random();
    chunks.push(sha256Hex(seed));
  }
  return chunks.join('').slice(0, byteLength * 2);
}

function generateNumericOtp() {
  const hex = generateRandomHex(4);
  const num = parseInt(hex, 16) % 10000;
  return ('0000' + String(num)).slice(-4);
}

function generateDownloadCodeValue() {
  if (typeof randomCode === 'function') {
    return String(randomCode(10));
  }
  return generateRandomHex(5).toUpperCase();
}

function checkAccountRateLimit(username) {
  const cache = CacheService.getScriptCache();
  const key = 'rl:' + sha256Hex(String(username).toLowerCase());
  const current = Number(cache.get(key) || '0');
  if (current >= ADMIN_CONSTANTS.RATE_LIMIT_MAX_ATTEMPTS) {
    return false;
  }
  cache.put(key, String(current + 1), ADMIN_CONSTANTS.RATE_LIMIT_WINDOW_SECONDS);
  return true;
}

function handleAdminLogin(payload) {
  const username = String((payload && payload.username) || '').trim();
  const password = String((payload && payload.password) || '');
  if (!username || !password) {
    return { ok: false, errorCode: 'INVALID_INPUT', message: 'Username and password are required.' };
  }
  if (!checkAccountRateLimit(username)) {
    return { ok: false, errorCode: 'RATE_LIMITED', message: 'Too many attempts. Wait one minute and retry.' };
  }

  return withScriptLock(function () {
    const table = readTableBySpec(TABLE_SPECS.admins);
    const match = findAdminByUsername(table, username);
    if (!match) {
      hashSecret(password, 'dummy-salt');
      return { ok: false, errorCode: 'INVALID_CREDENTIALS', message: 'Invalid username or password.' };
    }

    const admin = match.record;
    if (!toBooleanValue(admin['active'])) {
      return { ok: false, errorCode: 'ACCOUNT_DISABLED', message: 'This administrator account is inactive.' };
    }

    const lockedUntilMs = parseDateMs(admin['locked-until']);
    if (lockedUntilMs > Date.now()) {
      const minutesLeft = Math.max(1, Math.ceil((lockedUntilMs - Date.now()) / 60000));
      return {
        ok: false,
        errorCode: 'ACCOUNT_LOCKED',
        message: 'Account locked. Try again in ' + minutesLeft + ' min.'
      };
    }

    const check = verifyStoredSecret(password, admin['salt'], admin['password-hash']);
    if (!check.valid) {
      recordFailedLoginAttempt(table, match, username, 'login.failed');
      return { ok: false, errorCode: 'INVALID_CREDENTIALS', message: 'Invalid username or password.' };
    }

    if (check.needsUpgrade) {
      const fastRawSalt = generateRandomHex(16);
      const fastHash = hashSecret(password, fastRawSalt, ADMIN_CONSTANTS.HASH_ROUNDS);
      writeCellByColumn(table, match.sheetRow, 'salt', ADMIN_CONSTANTS.FAST_SALT_PREFIX + fastRawSalt);
      writeCellByColumn(table, match.sheetRow, 'password-hash', fastHash);
    }

    return issueLoginChallenge(admin);
  });
}

function issueLoginChallenge(admin) {
  const mode = getLoginMode();
  const challengeId = generateRandomHex(24);
  const expiresAt = Date.now() + ADMIN_CONSTANTS.CHALLENGE_TTL_SECONDS * 1000;
  const challengeData = {
    username: String(admin['username']).trim(),
    role: normalizeAdminRole(admin['role']),
    mode: mode,
    attempts: 0,
    expiresAt: expiresAt
  };

  if (mode === 'pin') {
    if (!String(admin['pin-hash'] || '').trim() || !String(admin['pin-salt'] || '').trim()) {
      return {
        ok: false,
        errorCode: 'PIN_NOT_CONFIGURED',
        message: 'Static PIN is not configured for this administrator.'
      };
    }
  } else {
    const chatId = String(admin['telegram-chat-id'] || '').trim();
    if (!chatId) {
      return {
        ok: false,
        errorCode: 'TELEGRAM_NOT_CONFIGURED',
        message: 'Telegram chat ID is missing for this administrator.'
      };
    }
    const otp = generateNumericOtp();
    const otpSalt = generateRandomHex(8);
    challengeData.codeSalt = otpSalt;
    challengeData.codeHash = hashSecret(otp, otpSalt, ADMIN_CONSTANTS.OTP_HASH_ROUNDS);
    sendTelegramDirect(
      chatId,
      '<b>FORMIS Admin</b>\nVerification code: <code>' + safeEscapeHtml(otp) + '</code>\nExpires in 2 minutes.'
    );
  }

  CacheService.getScriptCache().put(
    'chal:' + challengeId,
    JSON.stringify(challengeData),
    ADMIN_CONSTANTS.CHALLENGE_TTL_SECONDS
  );

  return {
    ok: true,
    challengeId: challengeId,
    mode: mode,
    expiresIn: ADMIN_CONSTANTS.CHALLENGE_TTL_SECONDS
  };
}

function handleAdminVerify(payload) {
  const challengeId = String((payload && payload.challengeId) || '').trim();
  const code = String((payload && payload.code) || '').trim();
  if (!challengeId || !/^\d{4}$/.test(code)) {
    return { ok: false, errorCode: 'INVALID_CODE', message: 'Enter the 4-digit verification code.' };
  }

  const cache = CacheService.getScriptCache();
  const cacheKey = 'chal:' + challengeId;
  const rawChallenge = cache.get(cacheKey);
  if (!rawChallenge) {
    return { ok: false, errorCode: 'CHALLENGE_EXPIRED', message: 'Verification code expired. Sign in again.' };
  }

  const challenge = JSON.parse(rawChallenge);
  if (Date.now() > Number(challenge.expiresAt || 0)) {
    cache.remove(cacheKey);
    return { ok: false, errorCode: 'CHALLENGE_EXPIRED', message: 'Verification code expired. Sign in again.' };
  }

  if (!checkAccountRateLimit(challenge.username)) {
    return { ok: false, errorCode: 'RATE_LIMITED', message: 'Too many attempts. Wait one minute and retry.' };
  }

  return withScriptLock(function () {
    const table = readTableBySpec(TABLE_SPECS.admins);
    const match = findAdminByUsername(table, challenge.username);
    if (!match || !toBooleanValue(match.record['active'])) {
      cache.remove(cacheKey);
      return { ok: false, errorCode: 'ACCOUNT_DISABLED', message: 'Administrator account is unavailable.' };
    }

    const lockedUntilMs = parseDateMs(match.record['locked-until']);
    if (lockedUntilMs > Date.now()) {
      cache.remove(cacheKey);
      return { ok: false, errorCode: 'ACCOUNT_LOCKED', message: 'Account is temporarily locked.' };
    }

    const codeValid = verifyChallengeCode(challenge, match.record, code);
    if (!codeValid) {
      return handleFailedChallengeCode(cache, cacheKey, challenge, table, match);
    }

    cache.remove(cacheKey);
    clearFailedLoginState(table, match);
    const session = createAdminSession(challenge.username, normalizeAdminRole(match.record['role']));
    appendAuditEntry(challenge.username, 'login.success', 'admins', challenge.username, 'session', '', 'issued');
    return {
      ok: true,
      token: session.token,
      expiresAt: session.expiresAt,
      admin: {
        username: challenge.username,
        role: normalizeAdminRole(match.record['role'])
      }
    };
  });
}

function verifyChallengeCode(challenge, adminRecord, code) {
  if (challenge.mode === 'pin') {
    const check = verifyStoredSecret(code, adminRecord['pin-salt'], adminRecord['pin-hash']);
    return check.valid;
  }
  const computed = hashSecret(code, challenge.codeSalt, ADMIN_CONSTANTS.OTP_HASH_ROUNDS);
  return timingSafeEqual(computed, challenge.codeHash);
}

function handleFailedChallengeCode(cache, cacheKey, challenge, table, match) {
  challenge.attempts = Number(challenge.attempts || 0) + 1;
  const locked = recordFailedLoginAttempt(table, match, challenge.username, 'verify.failed');
  if (locked || challenge.attempts >= ADMIN_CONSTANTS.CHALLENGE_MAX_ATTEMPTS) {
    cache.remove(cacheKey);
    return {
      ok: false,
      errorCode: locked ? 'ACCOUNT_LOCKED' : 'CHALLENGE_VOID',
      message: locked
        ? 'Account locked for 15 minutes after 5 failed attempts.'
        : 'Maximum code attempts reached. Sign in again.'
    };
  }
  const remainingSeconds = Math.max(1, Math.floor((challenge.expiresAt - Date.now()) / 1000));
  cache.put(cacheKey, JSON.stringify(challenge), remainingSeconds);
  const attemptsLeft = ADMIN_CONSTANTS.CHALLENGE_MAX_ATTEMPTS - challenge.attempts;
  return {
    ok: false,
    errorCode: 'INVALID_CODE',
    message: 'Incorrect code. ' + attemptsLeft + ' attempt(s) remaining.'
  };
}

function recordFailedLoginAttempt(table, match, username, actionName) {
  const previousFailed = Number(match.record['failed'] || 0);
  const nextFailed = previousFailed + 1;
  writeCellByColumn(table, match.sheetRow, 'failed', nextFailed);
  if (nextFailed >= ADMIN_CONSTANTS.MAX_FAILED_ATTEMPTS) {
    const lockedUntil = new Date(Date.now() + ADMIN_CONSTANTS.LOCKOUT_MINUTES * 60000).toISOString();
    writeCellByColumn(table, match.sheetRow, 'locked-until', lockedUntil);
    appendAuditEntry(username, 'login.locked', 'admins', username, 'locked-until', '', lockedUntil);
    return true;
  }
  appendAuditEntry(username, actionName, 'admins', username, 'failed', String(previousFailed), String(nextFailed));
  return false;
}

function clearFailedLoginState(table, match) {
  if (Number(match.record['failed'] || 0) !== 0) {
    writeCellByColumn(table, match.sheetRow, 'failed', 0);
  }
  if (String(match.record['locked-until'] || '').trim() !== '') {
    writeCellByColumn(table, match.sheetRow, 'locked-until', '');
  }
}

function createAdminSession(username, role) {
  const token = generateRandomHex(32);
  const tokenHash = sha256Hex(token);
  const expiresAt = new Date(Date.now() + ADMIN_CONSTANTS.SESSION_TTL_SECONDS * 1000).toISOString();
  const sessionRecord = {
    username: username,
    role: role,
    expiresAt: expiresAt
  };
  CacheService.getScriptCache().put(
    'sess:' + tokenHash,
    JSON.stringify(sessionRecord),
    ADMIN_CONSTANTS.SESSION_TTL_SECONDS
  );
  return { token: token, expiresAt: expiresAt };
}

function requireAdminSession(token) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken || cleanToken.length < 32) {
    return null;
  }
  const raw = CacheService.getScriptCache().get('sess:' + sha256Hex(cleanToken));
  if (!raw) {
    return null;
  }
  const session = JSON.parse(raw);
  if (parseDateMs(session.expiresAt) <= Date.now()) {
    CacheService.getScriptCache().remove('sess:' + sha256Hex(cleanToken));
    return null;
  }
  return session;
}

function handleAdminLogout(payload) {
  const cleanToken = String((payload && payload.token) || '').trim();
  if (cleanToken) {
    const session = requireAdminSession(cleanToken);
    CacheService.getScriptCache().remove('sess:' + sha256Hex(cleanToken));
    if (session) {
      appendAuditEntry(session.username, 'logout', 'admins', session.username, 'session', 'active', 'revoked');
    }
  }
  return { ok: true };
}

function handleDashboardStats() {
  const orders = listRecords(TABLE_SPECS.orders);
  const tickets = listRecords(TABLE_SPECS.tickets);
  const now = new Date();
  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth();

  let awaitingDeposit = 0;
  let inProgress = 0;
  let awaitingFinalPayment = 0;
  let doneThisMonth = 0;
  const actionOrders = [];

  for (let i = 0; i < orders.length; i++) {
    const order = orders[i];
    const stage = String(order['stage'] || 'Received').trim();
    const paid = toBooleanValue(order['paid']);
    const depositPaid = toBooleanValue(order['deposit-paid']);
    const ageDays = computeAgeDays(order['created'], now);

    if (stage === 'Received' && !depositPaid && !paid) {
      awaitingDeposit++;
      if (ageDays >= 5) {
        actionOrders.push(buildActionOrder(order, 'cancel_due', 'Unpaid 5+ days — ready to cancel'));
      } else if (ageDays >= 2 && !String(order['reminded'] || '').trim()) {
        actionOrders.push(buildActionOrder(order, 'remind_due', 'Unpaid 2+ days — send deposit reminder'));
      } else {
        actionOrders.push(buildActionOrder(order, 'awaiting_deposit', 'Awaiting deposit payment'));
      }
    }

    if (stage === 'In progress' || stage === 'Review') {
      inProgress++;
      if (stage === 'Review') {
        actionOrders.push(buildActionOrder(order, 'in_review', 'In client review'));
      }
    }

    if (stage === 'Done' && !paid) {
      awaitingFinalPayment++;
      actionOrders.push(buildActionOrder(order, 'awaiting_balance', 'Done — awaiting final balance'));
    }

    if (stage === 'Done' && paid && !String(order['download-code'] || '').trim()) {
      actionOrders.push(buildActionOrder(order, 'missing_code', 'Paid & Done — generate download code'));
    }

    if (stage === 'Done' && isInYearMonth(order['created'], currentYear, currentMonth)) {
      doneThisMonth++;
    }
  }

  let openTickets = 0;
  for (let t = 0; t < tickets.length; t++) {
    if (!String(tickets[t]['reply'] || '').trim()) {
      openTickets++;
    }
  }

  return {
    ok: true,
    counters: {
      awaitingDeposit: awaitingDeposit,
      inProgress: inProgress,
      awaitingFinalPayment: awaitingFinalPayment,
      doneThisMonth: doneThisMonth,
      openTickets: openTickets
    },
    actionOrders: actionOrders.slice(0, 25),
    serverTime: now.toISOString()
  };
}

function buildActionOrder(order, reasonCode, reasonLabel) {
  return {
    _key: order._key,
    order: order['order'],
    username: order['username'],
    stage: order['stage'],
    usd: order['usd'],
    rub: order['rub'],
    country: order['country'],
    paid: order['paid'],
    'deposit-paid': order['deposit-paid'],
    created: order['created'],
    reasonCode: reasonCode,
    reasonLabel: reasonLabel
  };
}

function handleOrdersList() {
  return {
    ok: true,
    rows: listRecords(TABLE_SPECS.orders),
    serverTime: new Date().toISOString()
  };
}

function handleOrdersUpdate(payload, session) {
  const key = String((payload && payload.key) || '').trim();
  const rawChanges = (payload && payload.changes) || {};
  if (!key || !isPlainObject(rawChanges) || Object.keys(rawChanges).length === 0) {
    return { ok: false, errorCode: 'INVALID_INPUT', message: 'Order key and changes are required.' };
  }

  return withScriptLock(function () {
    const spec = TABLE_SPECS.orders;
    const table = readTableBySpec(spec);
    const match = findRowByKey(table, spec, key);
    if (match.error) {
      return match.error;
    }

    const validationError = validateChangesForSpec(spec, rawChanges);
    if (validationError) {
      return validationError;
    }

    const changes = cloneChanges(rawChanges);
    let depositJustPaid = false;

    if (Object.prototype.hasOwnProperty.call(changes, 'deposit-paid')) {
      const wasDepositPaid = toBooleanValue(match.record['deposit-paid']);
      const nextDepositPaid = toBooleanValue(changes['deposit-paid'].new);
      if (!wasDepositPaid && nextDepositPaid) {
        depositJustPaid = true;
        const currentStage = String(match.record['stage'] || 'Received').trim();
        if (currentStage === 'Received' && !Object.prototype.hasOwnProperty.call(changes, 'stage')) {
          changes['stage'] = {
            old: match.record['stage'],
            new: 'In progress'
          };
        }
      }
    }

    const conflictResult = detectRowConflicts(spec, match.record, changes);
    if (conflictResult) {
      return conflictResult;
    }

    const updatedRecord = applyRowChanges(table, spec, match, changes, session.username, 'orders.update', 'orders');
    if (depositJustPaid && updatedRecord['stage'] === 'In progress') {
      notifyOrderDepositPaid(updatedRecord, session.username);
    }

    return { ok: true, row: updatedRecord };
  });
}

function handleOrdersCreate(payload, session) {
  const recordInput = (payload && payload.row) || {};
  return withScriptLock(function () {
    const spec = TABLE_SPECS.orders;
    const table = readTableBySpec(spec);
    const orderId = String(recordInput['order'] || '').trim() || generateUniqueOrderId(table, spec);
    const existing = findRowByKey(table, spec, orderId);
    if (!existing.error || existing.error.errorCode !== 'NOT_FOUND') {
      return { ok: false, errorCode: 'DUPLICATE_KEY', message: 'Order ID already exists: ' + orderId };
    }

    const stage = String(recordInput['stage'] || 'Received').trim();
    if (ORDER_STAGES.indexOf(stage) === -1) {
      return { ok: false, errorCode: 'VALIDATION_ERROR', message: 'Invalid order stage.' };
    }

    const country = String(recordInput['country'] || '').trim().toUpperCase();
    const usd = sanitizeNumberValue(recordInput['usd']);
    const rub = sanitizeNumberValue(recordInput['rub']);
    if (usd === null || rub === null) {
      return { ok: false, errorCode: 'VALIDATION_ERROR', message: 'USD and RUB must be valid numbers.' };
    }

    const createdIso = String(recordInput['created'] || '').trim() || new Date().toISOString();
    const newRecord = {
      'order': orderId,
      'username': String(recordInput['username'] || '').trim(),
      'amount': String(recordInput['amount'] || '').trim(),
      'usd': usd,
      'rub': rub,
      'payment': String(recordInput['payment'] || '').trim(),
      'paid': toBooleanValue(recordInput['paid']),
      'deposit-paid': toBooleanValue(recordInput['deposit-paid']),
      'stage': stage,
      'payment-type': String(recordInput['payment-type'] || '').trim(),
      'cert': String(recordInput['cert'] || ''),
      'download-code': String(recordInput['download-code'] || '').trim(),
      'country': country,
      'created': createdIso,
      'reminded': String(recordInput['reminded'] || '').trim()
    };

    if (newRecord['deposit-paid'] && newRecord['stage'] === 'Received') {
      newRecord['stage'] = 'In progress';
    }

    appendRecordToSheet(table, spec, newRecord);
    newRecord._key = buildRecordKey(spec, newRecord);
    appendAuditEntry(session.username, 'orders.create', 'orders', newRecord._key, '*', '', JSON.stringify(newRecord));

    if (newRecord['deposit-paid'] && newRecord['stage'] === 'In progress') {
      notifyOrderDepositPaid(newRecord, session.username);
    }

    return { ok: true, row: newRecord };
  });
}

function handleOrdersDelete(payload, session) {
  const key = String((payload && payload.key) || '').trim();
  if (!key) {
    return { ok: false, errorCode: 'INVALID_INPUT', message: 'Order key is required.' };
  }
  return withScriptLock(function () {
    const spec = TABLE_SPECS.orders;
    const table = readTableBySpec(spec);
    const match = findRowByKey(table, spec, key);
    if (match.error) {
      return match.error;
    }
    table.sheet.deleteRow(match.sheetRow);
    appendAuditEntry(session.username, 'orders.delete', 'orders', key, '*', JSON.stringify(match.record), '');
    return { ok: true, deletedKey: key };
  });
}

function generateUniqueOrderId(table, spec) {
  for (let i = 0; i < 10; i++) {
    const candidate = 'FM-' + generateRandomHex(3).toUpperCase();
    const found = findRowByKey(table, spec, candidate);
    if (found.error && found.error.errorCode === 'NOT_FOUND') {
      return candidate;
    }
  }
  return 'FM-' + Date.now();
}

function notifyOrderDepositPaid(order, adminUsername) {
  const message =
    '<b>Deposit Confirmed</b>\n' +
    'Order: <code>' + safeEscapeHtml(order['order']) + '</code>\n' +
    'Client: ' + safeEscapeHtml(order['username'] || '—') + '\n' +
    'Stage: Received → In progress\n' +
    'Confirmed by: ' + safeEscapeHtml(adminUsername);
  if (typeof sendTelegram === 'function') {
    sendTelegram(message);
    return;
  }
  const defaultChat = getScriptProp('CHAT_ID');
  if (defaultChat) {
    sendTelegramDirect(defaultChat, message);
  }
}

function handleTicketsList() {
  return {
    ok: true,
    rows: listRecords(TABLE_SPECS.tickets),
    serverTime: new Date().toISOString()
  };
}

function handleTicketsReply(payload, session) {
  const key = String((payload && payload.key) || '').trim();
  const changes = (payload && payload.changes) || {};
  if (!key || !changes.reply) {
    return { ok: false, errorCode: 'INVALID_INPUT', message: 'Ticket key and reply change are required.' };
  }

  return withScriptLock(function () {
    const spec = TABLE_SPECS.tickets;
    const table = readTableBySpec(spec);
    const match = findRowByKey(table, spec, key);
    if (match.error) {
      return match.error;
    }

    const validationError = validateChangesForSpec(spec, changes);
    if (validationError) {
      return validationError;
    }

    const conflictResult = detectRowConflicts(spec, match.record, changes);
    if (conflictResult) {
      return conflictResult;
    }

    const updated = applyRowChanges(table, spec, match, changes, session.username, 'tickets.reply', 'tickets');
    return { ok: true, row: updated };
  });
}

function getContentSpec(tableName) {
  const clean = String(tableName || '').trim().toLowerCase();
  if (CONTENT_TABLES.indexOf(clean) === -1) {
    return null;
  }
  return { name: clean, spec: TABLE_SPECS[clean] };
}

function handleContentList(payload) {
  const target = getContentSpec(payload && payload.table);
  if (!target) {
    return { ok: false, errorCode: 'INVALID_TABLE', message: 'Unsupported content table.' };
  }
  return {
    ok: true,
    table: target.name,
    rows: listRecords(target.spec),
    serverTime: new Date().toISOString()
  };
}

function handleContentUpdate(payload, session) {
  const target = getContentSpec(payload && payload.table);
  if (!target) {
    return { ok: false, errorCode: 'INVALID_TABLE', message: 'Unsupported content table.' };
  }
  const key = String((payload && payload.key) || '').trim();
  const changes = (payload && payload.changes) || {};
  if (!key || !isPlainObject(changes) || Object.keys(changes).length === 0) {
    return { ok: false, errorCode: 'INVALID_INPUT', message: 'Row key and changes are required.' };
  }

  return withScriptLock(function () {
    const table = readTableBySpec(target.spec);
    const match = findRowByKey(table, target.spec, key);
    if (match.error) {
      return match.error;
    }

    const validationError = validateChangesForSpec(target.spec, changes);
    if (validationError) {
      return validationError;
    }

    const conflictResult = detectRowConflicts(target.spec, match.record, changes);
    if (conflictResult) {
      return conflictResult;
    }

    const nextPreview = Object.assign({}, match.record);
    const cols = Object.keys(changes);
    for (let i = 0; i < cols.length; i++) {
      nextPreview[cols[i]] = normalizeWriteValue(target.spec, cols[i], changes[cols[i]].new);
    }
    const nextKey = buildRecordKey(target.spec, nextPreview);
    if (!nextKey) {
      return { ok: false, errorCode: 'VALIDATION_ERROR', message: 'Key fields cannot be empty.' };
    }
    if (nextKey !== key) {
      const collision = findRowByKey(table, target.spec, nextKey);
      if (!collision.error || collision.error.errorCode !== 'NOT_FOUND') {
        return { ok: false, errorCode: 'DUPLICATE_KEY', message: 'Another row already uses key: ' + nextKey };
      }
    }

    const updated = applyRowChanges(table, target.spec, match, changes, session.username, 'table.update', target.name);
    return { ok: true, row: updated };
  });
}

function handleContentInsert(payload, session) {
  const target = getContentSpec(payload && payload.table);
  if (!target) {
    return { ok: false, errorCode: 'INVALID_TABLE', message: 'Unsupported content table.' };
  }
  const rowInput = (payload && payload.row) || {};

  return withScriptLock(function () {
    const table = readTableBySpec(target.spec);
    const record = {};
    for (let i = 0; i < target.spec.columns.length; i++) {
      const col = target.spec.columns[i];
      const check = validateColumnValue(target.spec, col, rowInput[col]);
      if (check) {
        return check;
      }
      record[col] = normalizeWriteValue(target.spec, col, rowInput[col]);
    }

    const newKey = buildRecordKey(target.spec, record);
    if (!newKey) {
      return { ok: false, errorCode: 'VALIDATION_ERROR', message: 'Primary key fields cannot be empty.' };
    }

    const existing = findRowByKey(table, target.spec, newKey);
    if (!existing.error || existing.error.errorCode !== 'NOT_FOUND') {
      return { ok: false, errorCode: 'DUPLICATE_KEY', message: 'Row with this key already exists.' };
    }

    appendRecordToSheet(table, target.spec, record);
    record._key = newKey;
    appendAuditEntry(session.username, 'table.insert', target.name, newKey, '*', '', JSON.stringify(record));
    return { ok: true, row: record };
  });
}

function handleContentDelete(payload, session) {
  const target = getContentSpec(payload && payload.table);
  if (!target) {
    return { ok: false, errorCode: 'INVALID_TABLE', message: 'Unsupported content table.' };
  }
  const key = String((payload && payload.key) || '').trim();
  if (!key) {
    return { ok: false, errorCode: 'INVALID_INPUT', message: 'Row key is required.' };
  }

  return withScriptLock(function () {
    const table = readTableBySpec(target.spec);
    const match = findRowByKey(table, target.spec, key);
    if (match.error) {
      return match.error;
    }

    table.sheet.deleteRow(match.sheetRow);
    appendAuditEntry(session.username, 'table.delete', target.name, key, '*', JSON.stringify(match.record), '');
    return { ok: true, deletedKey: key };
  });
}

function handleLogList(payload) {
  const limit = Math.min(Math.max(Number((payload && payload.limit) || 300), 1), 1000);
  const filterAdmin = String((payload && payload.admin) || '').trim().toLowerCase();
  const filterTable = String((payload && payload.table) || '').trim().toLowerCase();
  const filterAction = String((payload && payload.action) || '').trim().toLowerCase();
  const filterQuery = String((payload && payload.query) || '').trim().toLowerCase();

  const allRows = listRecords(TABLE_SPECS.log);
  const matched = [];
  for (let i = allRows.length - 1; i >= 0; i--) {
    const item = allRows[i];
    if (filterAdmin && String(item.admin || '').toLowerCase() !== filterAdmin) {
      continue;
    }
    if (filterTable && String(item.table || '').toLowerCase() !== filterTable) {
      continue;
    }
    if (filterAction && String(item.action || '').toLowerCase() !== filterAction) {
      continue;
    }
    if (filterQuery) {
      const hay = [item.admin, item.action, item.table, item.key, item.column, item.old, item.new]
        .join(' ')
        .toLowerCase();
      if (hay.indexOf(filterQuery) === -1) {
        continue;
      }
    }
    matched.push(item);
    if (matched.length >= limit) {
      break;
    }
  }

  return {
    ok: true,
    rows: matched,
    serverTime: new Date().toISOString()
  };
}

function openSheetForSpec(spec) {
  if (spec.property === 'ORDERS_SHEET_ID' && typeof readOrders === 'function') {
    const existingOrders = readOrders();
    if (existingOrders && existingOrders.sheet) {
      return existingOrders.sheet;
    }
  }
  const sheetId = getScriptProp(spec.property);
  if (!sheetId) {
    throw new Error('Missing Script Property: ' + spec.property);
  }
  const spreadsheet = SpreadsheetApp.openById(sheetId);
  const byName = spec.preferredSheetName ? spreadsheet.getSheetByName(spec.preferredSheetName) : null;
  const sheet = byName || spreadsheet.getSheets()[0];
  if (!sheet) {
    throw new Error('No worksheet found for ' + spec.property);
  }
  return sheet;
}

function ensureSheetHeaders(sheet, spec) {
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(spec.columns);
  }
}

function readTableBySpec(spec) {
  const sheet = openSheetForSpec(spec);
  ensureSheetHeaders(sheet, spec);
  const values = sheet.getDataRange().getValues();
  const headerRow = values[0] || [];
  const columnIndexByLower = {};
  for (let c = 0; c < headerRow.length; c++) {
    const cleanHeader = String(headerRow[c] || '').trim().toLowerCase();
    if (cleanHeader && columnIndexByLower[cleanHeader] === undefined) {
      columnIndexByLower[cleanHeader] = c;
    }
  }
  return {
    sheet: sheet,
    values: values,
    columns: columnIndexByLower
  };
}

function rowValuesToRecord(table, spec, rowArray) {
  const record = {};
  for (let i = 0; i < spec.columns.length; i++) {
    const col = spec.columns[i];
    const colIdx = table.columns[col.toLowerCase()];
    const rawVal = colIdx !== undefined ? rowArray[colIdx] : '';
    record[col] = formatCellForRead(spec, col, rawVal);
  }
  if (spec.keyColumns.length > 0) {
    record._key = buildRecordKey(spec, record);
  }
  return record;
}

function formatCellForRead(spec, col, value) {
  if (spec.booleans.indexOf(col) !== -1) {
    return toBooleanValue(value);
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (spec.numbers.indexOf(col) !== -1) {
    if (value === '' || value === null || value === undefined) {
      return 0;
    }
    const num = Number(value);
    return isNaN(num) ? 0 : num;
  }
  return value === null || value === undefined ? '' : String(value);
}

function listRecords(spec) {
  const table = readTableBySpec(spec);
  const records = [];
  for (let r = 1; r < table.values.length; r++) {
    const row = table.values[r];
    if (isBlankRow(row)) {
      continue;
    }
    const record = rowValuesToRecord(table, spec, row);
    if (!isMeaningfulRecord(spec, record)) {
      continue;
    }
    records.push(record);
  }
  return records;
}

function isBlankRow(row) {
  for (let i = 0; i < row.length; i++) {
    const cell = row[i];
    if (cell === null || cell === undefined || cell === false || cell === '') {
      continue;
    }
    if (String(cell).trim() !== '') {
      return false;
    }
  }
  return true;
}

function isMeaningfulRecord(spec, record) {
  if (!spec || !record) {
    return false;
  }
  if (spec === TABLE_SPECS.orders) {
    const orderId = String(record['order'] || '').trim();
    if (!orderId) {
      return false;
    }
    const hasDetails =
      String(record['username'] || '').trim() !== '' ||
      String(record['amount'] || '').trim() !== '' ||
      Number(record['usd'] || 0) > 0 ||
      Number(record['rub'] || 0) > 0 ||
      String(record['payment'] || '').trim() !== '' ||
      String(record['cert'] || '').trim() !== '' ||
      String(record['download-code'] || '').trim() !== '' ||
      String(record['created'] || '').trim() !== '';
    return hasDetails;
  }
  if (spec === TABLE_SPECS.tickets) {
    return String(record['ticket'] || '').trim() !== '';
  }
  if (spec === TABLE_SPECS.methods) {
    return String(record['method'] || '').trim() !== '' && String(record['countries'] || '').trim() !== '';
  }
  if (spec === TABLE_SPECS.pricing || spec === TABLE_SPECS.works || spec === TABLE_SPECS.guides) {
    return String(record['title'] || '').trim() !== '';
  }
  if (spec === TABLE_SPECS.promos) {
    return String(record['code'] || '').trim() !== '';
  }
  if (spec === TABLE_SPECS.reviews) {
    return String(record['username'] || '').trim() !== '' || String(record['review'] || '').trim() !== '';
  }
  if (spec.keyColumns && spec.keyColumns.length > 0) {
    return Boolean(record._key);
  }
  return true;
}

function buildRecordKey(spec, record) {
  if (!spec.keyColumns || spec.keyColumns.length === 0) {
    return '';
  }
  const parts = [];
  for (let i = 0; i < spec.keyColumns.length; i++) {
    const col = spec.keyColumns[i];
    parts.push(String(record[col] === undefined || record[col] === null ? '' : record[col]).trim());
  }
  if (parts.every(function (part) { return part === ''; })) {
    return '';
  }
  return parts.join('::');
}

function findRowByKey(table, spec, targetKey) {
  const normalizedTarget = String(targetKey || '').trim();
  if (!normalizedTarget) {
    return {
      error: {
        ok: false,
        errorCode: 'NOT_FOUND',
        message: 'Empty record key.'
      }
    };
  }
  const matches = [];
  for (let r = 1; r < table.values.length; r++) {
    if (isBlankRow(table.values[r])) {
      continue;
    }
    const record = rowValuesToRecord(table, spec, table.values[r]);
    if (!isMeaningfulRecord(spec, record)) {
      continue;
    }
    if (record._key === normalizedTarget) {
      matches.push({ sheetRow: r + 1, record: record });
    }
  }
  if (matches.length === 0) {
    return {
      error: {
        ok: false,
        errorCode: 'NOT_FOUND',
        message: 'Record not found for key: ' + normalizedTarget
      }
    };
  }
  if (matches.length > 1) {
    return {
      error: {
        ok: false,
        errorCode: 'AMBIGUOUS_KEY',
        message: 'Multiple sheet rows share key: ' + normalizedTarget
      }
    };
  }
  return matches[0];
}

function findAdminByUsername(table, username) {
  const target = String(username || '').trim().toLowerCase();
  for (let r = 1; r < table.values.length; r++) {
    if (isBlankRow(table.values[r])) {
      continue;
    }
    const record = rowValuesToRecord(table, TABLE_SPECS.admins, table.values[r]);
    if (String(record['username'] || '').trim().toLowerCase() === target) {
      return { sheetRow: r + 1, record: record };
    }
  }
  return null;
}

function validateChangesForSpec(spec, changes) {
  const cols = Object.keys(changes);
  for (let i = 0; i < cols.length; i++) {
    const col = cols[i];
    if (spec.writable.indexOf(col) === -1) {
      return {
        ok: false,
        errorCode: 'FORBIDDEN_COLUMN',
        message: 'Column is not editable: ' + col
      };
    }
    const entry = changes[col];
    if (!isPlainObject(entry) || !Object.prototype.hasOwnProperty.call(entry, 'old') || !Object.prototype.hasOwnProperty.call(entry, 'new')) {
      return {
        ok: false,
        errorCode: 'INVALID_CHANGE_SHAPE',
        message: 'Invalid change payload for column: ' + col
      };
    }
    const valError = validateColumnValue(spec, col, entry.new);
    if (valError) {
      return valError;
    }
  }
  return null;
}

function validateColumnValue(spec, col, value) {
  if (spec.numbers.indexOf(col) !== -1) {
    const parsed = sanitizeNumberValue(value);
    if (parsed === null) {
      return {
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        message: 'Column "' + col + '" must be a valid number.'
      };
    }
  }
  if (col === 'stage' && ORDER_STAGES.indexOf(String(value || '').trim()) === -1) {
    return {
      ok: false,
      errorCode: 'VALIDATION_ERROR',
      message: 'Invalid stage value: ' + value
    };
  }
  if (col === 'country') {
    const code = String(value || '').trim().toUpperCase();
    if (code && !/^[A-Z]{2,3}$/.test(code)) {
      return {
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        message: 'Country must be a 2-3 letter ISO code.'
      };
    }
  }
  if (col === 'countries') {
    const list = String(value || '').trim().toUpperCase();
    if (!list || !/^[A-Z0-9,*_\-\s]+$/.test(list)) {
      return {
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        message: 'Countries must contain valid uppercase country codes.'
      };
    }
  }
  return null;
}

function detectRowConflicts(spec, currentRecord, changes) {
  const conflicts = [];
  const cols = Object.keys(changes);
  for (let i = 0; i < cols.length; i++) {
    const col = cols[i];
    const currentComparable = normalizeComparable(spec, col, currentRecord[col]);
    const expectedComparable = normalizeComparable(spec, col, changes[col].old);
    if (currentComparable !== expectedComparable) {
      conflicts.push({
        column: col,
        expectedOld: changes[col].old,
        currentValue: currentRecord[col],
        attemptedNew: changes[col].new
      });
    }
  }
  if (conflicts.length === 0) {
    return null;
  }
  return {
    ok: false,
    errorCode: 'CONFLICT',
    message: 'Row was modified elsewhere. Review conflicts before saving.',
    conflicts: conflicts,
    currentRow: currentRecord
  };
}

function normalizeComparable(spec, col, value) {
  if (spec.booleans.indexOf(col) !== -1) {
    return toBooleanValue(value) ? 'true' : 'false';
  }
  if (spec.numbers.indexOf(col) !== -1) {
    const num = sanitizeNumberValue(value);
    return num === null ? 'NaN' : String(num);
  }
  return String(value === null || value === undefined ? '' : value).replace(/\r\n/g, '\n');
}

function normalizeWriteValue(spec, col, value) {
  if (spec.booleans.indexOf(col) !== -1) {
    return toBooleanValue(value);
  }
  if (spec.numbers.indexOf(col) !== -1) {
    const num = sanitizeNumberValue(value);
    return num === null ? 0 : num;
  }
  if (col === 'country' || col === 'countries') {
    return String(value === null || value === undefined ? '' : value).trim().toUpperCase();
  }
  if (col === 'cert' || col === 'steps' || col === 'text' || col === 'reply' || col === 'details' || col === 'note' || col === 'review' || col === 'description') {
    return String(value === null || value === undefined ? '' : value).replace(/\r\n/g, '\n');
  }
  return String(value === null || value === undefined ? '' : value).trim();
}

function applyRowChanges(table, spec, match, changes, adminUsername, actionName, tableName) {
  const updated = Object.assign({}, match.record);
  const cols = Object.keys(changes);
  for (let i = 0; i < cols.length; i++) {
    const col = cols[i];
    const oldVal = match.record[col];
    const newVal = normalizeWriteValue(spec, col, changes[col].new);
    writeCellByColumn(table, match.sheetRow, col, newVal);
    updated[col] = newVal;
    appendAuditEntry(adminUsername, actionName, tableName, match.record._key, col, String(oldVal), String(newVal));
  }
  updated._key = buildRecordKey(spec, updated);
  return updated;
}

function writeCellByColumn(table, sheetRow, columnName, value) {
  let colIdx = table.columns[columnName.toLowerCase()];
  if (colIdx === undefined) {
    const nextCol = table.sheet.getLastColumn() + 1;
    table.sheet.getRange(1, nextCol).setValue(columnName);
    colIdx = nextCol - 1;
    table.columns[columnName.toLowerCase()] = colIdx;
  }
  table.sheet.getRange(sheetRow, colIdx + 1).setValue(value);
}

function appendRecordToSheet(table, spec, record) {
  const width = Math.max(table.sheet.getLastColumn(), spec.columns.length);
  const rowArray = new Array(width).fill('');
  for (let i = 0; i < spec.columns.length; i++) {
    const col = spec.columns[i];
    let colIdx = table.columns[col.toLowerCase()];
    if (colIdx === undefined) {
      colIdx = rowArray.length;
      table.sheet.getRange(1, colIdx + 1).setValue(col);
      table.columns[col.toLowerCase()] = colIdx;
      rowArray.push('');
    }
    rowArray[colIdx] = record[col];
  }
  for (let r = 1; r < table.values.length; r++) {
    if (isBlankRow(table.values[r])) {
      table.sheet.getRange(r + 1, 1, 1, rowArray.length).setValues([rowArray]);
      return;
    }
  }
  table.sheet.appendRow(rowArray);
}

function appendAuditEntry(adminUsername, action, tableName, key, column, oldVal, newVal) {
  try {
    const logTable = readTableBySpec(TABLE_SPECS.log);
    const entry = {
      'time': new Date().toISOString(),
      'admin': String(adminUsername || ''),
      'action': String(action || ''),
      'table': String(tableName || ''),
      'key': String(key || ''),
      'column': String(column || ''),
      'old': String(oldVal === undefined || oldVal === null ? '' : oldVal),
      'new': String(newVal === undefined || newVal === null ? '' : newVal)
    };
    appendRecordToSheet(logTable, TABLE_SPECS.log, entry);
  } catch (err) {
    Logger.log('Audit write error: ' + (err && err.message ? err.message : err));
  }
}

function sendTelegramDirect(chatId, htmlText) {
  const botToken = getScriptProp('BOT_TOKEN');
  if (!botToken) {
    throw new Error('Missing BOT_TOKEN Script Property.');
  }
  const url = 'https://api.telegram.org/bot' + botToken + '/sendMessage';
  const response = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    payload: JSON.stringify({
      chat_id: String(chatId),
      text: htmlText,
      parse_mode: 'HTML'
    })
  });
  if (response.getResponseCode() >= 400) {
    throw new Error('Failed to deliver Telegram verification code.');
  }
}

function safeEscapeHtml(value) {
  if (typeof escapeHtml === 'function') {
    return escapeHtml(String(value || ''));
  }
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function withScriptLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function toBooleanValue(value) {
  if (value === true || value === 1) {
    return true;
  }
  const str = String(value || '').trim().toLowerCase();
  return str === 'true' || str === '1' || str === 'yes';
}

function sanitizeNumberValue(value) {
  if (value === '' || value === null || value === undefined) {
    return 0;
  }
  if (typeof value === 'boolean') {
    return null;
  }
  const num = Number(value);
  return isFinite(num) ? num : null;
}

function normalizeAdminRole(role) {
  return String(role || '').trim().toLowerCase() === 'owner' ? 'owner' : 'admin';
}

function parseDateMs(value) {
  if (!value) {
    return 0;
  }
  const parsed = Date.parse(String(value));
  return isNaN(parsed) ? 0 : parsed;
}

function computeAgeDays(createdValue, nowDate) {
  const createdMs = parseDateMs(createdValue);
  if (!createdMs) {
    return 0;
  }
  return (nowDate.getTime() - createdMs) / 86400000;
}

function isInYearMonth(dateValue, year, month) {
  const ms = parseDateMs(dateValue);
  if (!ms) {
    return false;
  }
  const dt = new Date(ms);
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month;
}

function isPlainObject(obj) {
  return Boolean(obj) && typeof obj === 'object' && !Array.isArray(obj);
}

function cloneChanges(changes) {
  const copy = {};
  const keys = Object.keys(changes);
  for (let i = 0; i < keys.length; i++) {
    copy[keys[i]] = {
      old: changes[keys[i]].old,
      new: changes[keys[i]].new
    };
  }
  return copy;
}

function upsertAdminAccount(options) {
  const username = String((options && options.username) || '').trim();
  const password = String((options && options.password) || '');
  const role = normalizeAdminRole(options && options.role);
  const telegramChatId = String((options && options.telegramChatId) || '').trim();
  const staticPin = String((options && options.pin) || '').trim();

  if (!username || password.length < 8) {
    throw new Error('Username is required and password must be at least 8 characters.');
  }
  if (staticPin && !/^\d{4}$/.test(staticPin)) {
    throw new Error('Optional PIN must be exactly 4 digits.');
  }

  return withScriptLock(function () {
    const spec = TABLE_SPECS.admins;
    const table = readTableBySpec(spec);
    const rawSalt = generateRandomHex(16);
    const passwordHash = hashSecret(password, rawSalt, ADMIN_CONSTANTS.HASH_ROUNDS);
    const rawPinSalt = staticPin ? generateRandomHex(16) : '';
    const pinHash = staticPin ? hashSecret(staticPin, rawPinSalt, ADMIN_CONSTANTS.HASH_ROUNDS) : '';

    const record = {
      'username': username,
      'password-hash': passwordHash,
      'salt': ADMIN_CONSTANTS.FAST_SALT_PREFIX + rawSalt,
      'role': role,
      'telegram-chat-id': telegramChatId,
      'active': true,
      'failed': 0,
      'locked-until': '',
      'pin-hash': pinHash,
      'pin-salt': rawPinSalt ? ADMIN_CONSTANTS.FAST_SALT_PREFIX + rawPinSalt : ''
    };

    const existing = findAdminByUsername(table, username);
    if (existing) {
      const cols = spec.columns;
      for (let i = 0; i < cols.length; i++) {
        writeCellByColumn(table, existing.sheetRow, cols[i], record[cols[i]]);
      }
    } else {
      appendRecordToSheet(table, spec, record);
    }

    appendAuditEntry('editor', 'admin.upsert', 'admins', username, '*', '', 'role=' + role);
    return { username: username, role: role };
  });
}

function createFirstAdminFromEditor() {
  const props = PropertiesService.getScriptProperties();
  const username = props.getProperty('BOOTSTRAP_ADMIN_USER') || 'owner';
  const password = props.getProperty('BOOTSTRAP_ADMIN_PASSWORD') || '';
  const telegramChatId = props.getProperty('BOOTSTRAP_ADMIN_CHAT_ID') || props.getProperty('CHAT_ID') || '';
  const pin = props.getProperty('BOOTSTRAP_ADMIN_PIN') || '';

  if (!password) {
    throw new Error('Set temporary Script Property BOOTSTRAP_ADMIN_PASSWORD, run createFirstAdminFromEditor(), then delete BOOTSTRAP_ADMIN_PASSWORD.');
  }

  const created = upsertAdminAccount({
    username: username,
    password: password,
    role: 'owner',
    telegramChatId: telegramChatId,
    pin: pin
  });

  props.deleteProperty('BOOTSTRAP_ADMIN_PASSWORD');
  props.deleteProperty('BOOTSTRAP_ADMIN_PIN');
  Logger.log('Created admin account: ' + JSON.stringify(created));
}

function runReceivedOrdersSweep() {
  return withScriptLock(function () {
    const spec = TABLE_SPECS.orders;
    const table = readTableBySpec(spec);
    const now = new Date();
    let remindedCount = 0;
    let cancelledCount = 0;

    for (let r = 1; r < table.values.length; r++) {
      if (isBlankRow(table.values[r])) {
        continue;
      }
      const record = rowValuesToRecord(table, spec, table.values[r]);
      if (!isMeaningfulRecord(spec, record)) {
        continue;
      }
      if (record['stage'] !== 'Received' || toBooleanValue(record['paid']) || toBooleanValue(record['deposit-paid'])) {
        continue;
      }
      const ageDays = computeAgeDays(record['created'], now);
      if (ageDays >= 5) {
        writeCellByColumn(table, r + 1, 'stage', 'Cancelled');
        appendAuditEntry('system', 'orders.auto_cancel', 'orders', record._key, 'stage', 'Received', 'Cancelled');
        cancelledCount++;
      } else if (ageDays >= 2 && !String(record['reminded'] || '').trim()) {
        const stamp = now.toISOString();
        writeCellByColumn(table, r + 1, 'reminded', stamp);
        appendAuditEntry('system', 'orders.auto_remind', 'orders', record._key, 'reminded', '', stamp);
        remindedCount++;
      }
    }

    return { remindedCount: remindedCount, cancelledCount: cancelledCount };
  });
}

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FormisDomain = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const ORDER_STAGES = ['Received', 'In progress', 'Review', 'Done', 'Cancelled'];

  const TABLE_SCHEMAS = {
    orders: {
      label: 'Orders',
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
      multiline: ['cert'],
      uppercase: ['country'],
      keyColumns: ['order']
    },
    tickets: {
      label: 'Tickets',
      columns: ['ticket', 'type', 'message', 'reply', 'created'],
      writable: ['reply'],
      booleans: [],
      numbers: [],
      multiline: ['message', 'reply'],
      uppercase: [],
      keyColumns: ['ticket']
    },
    pricing: {
      label: 'Pricing',
      columns: ['title', 'description', 'price', 'type', 'usd', 'rub'],
      writable: ['title', 'description', 'price', 'type', 'usd', 'rub'],
      booleans: [],
      numbers: ['usd', 'rub'],
      multiline: ['description'],
      uppercase: [],
      keyColumns: ['title', 'type']
    },
    methods: {
      label: 'Methods',
      columns: ['countries', 'method', 'title', 'details', 'steps', 'note'],
      writable: ['countries', 'method', 'title', 'details', 'steps', 'note'],
      booleans: [],
      numbers: [],
      multiline: ['steps', 'details', 'note'],
      uppercase: ['countries'],
      keyColumns: ['countries', 'method']
    },
    promos: {
      label: 'Promos',
      columns: ['code', 'discount'],
      writable: ['code', 'discount'],
      booleans: [],
      numbers: ['discount'],
      multiline: [],
      uppercase: ['code'],
      keyColumns: ['code']
    },
    reviews: {
      label: 'Reviews',
      columns: ['username', 'review', 'link'],
      writable: ['username', 'review', 'link'],
      booleans: [],
      numbers: [],
      multiline: ['review'],
      uppercase: [],
      keyColumns: ['username', 'link', 'review']
    },
    works: {
      label: 'Works',
      columns: ['title', 'link'],
      writable: ['title', 'link'],
      booleans: [],
      numbers: [],
      multiline: [],
      uppercase: [],
      keyColumns: ['title', 'link']
    },
    guides: {
      label: 'Guides',
      columns: ['title', 'text'],
      writable: ['title', 'text'],
      booleans: [],
      numbers: [],
      multiline: ['text'],
      uppercase: [],
      keyColumns: ['title']
    }
  };

  function toBoolean(value) {
    if (value === true || value === 1) {
      return true;
    }
    const clean = String(value === null || value === undefined ? '' : value).trim().toLowerCase();
    return clean === 'true' || clean === '1' || clean === 'yes';
  }

  function parseNumberStrict(value) {
    if (value === '' || value === null || value === undefined) {
      return 0;
    }
    if (typeof value === 'boolean') {
      return null;
    }
    if (typeof value === 'string' && value.trim() === '') {
      return 0;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function calculateOrderFinancials(order) {
    const safeOrder = order || {};
    const country = String(safeOrder.country || '').trim().toUpperCase();
    const isRu = country === 'RU';
    const usdTotal = Math.max(0, Number(safeOrder.usd) || 0);
    const rubTotal = Math.max(0, Number(safeOrder.rub) || 0);
    const depositUsd = Math.ceil(usdTotal * 0.4);
    const depositRub = Math.ceil(rubTotal * 0.5);

    const total = isRu ? rubTotal : usdTotal;
    const depositRate = isRu ? 0.5 : 0.4;
    const depositAmount = isRu ? depositRub : depositUsd;
    const postDepositBalance = Math.max(0, total - depositAmount);

    const paid = toBoolean(safeOrder.paid);
    const depositPaid = toBoolean(safeOrder['deposit-paid']);
    const stage = String(safeOrder.stage || 'Received').trim();

    let remainingBalance = total;
    if (paid) {
      remainingBalance = 0;
    } else if (depositPaid) {
      remainingBalance = postDepositBalance;
    }

    return {
      isRu: isRu,
      currency: isRu ? 'RUB' : 'USD',
      symbol: isRu ? '₽' : '$',
      usdTotal: usdTotal,
      rubTotal: rubTotal,
      depositUsd: depositUsd,
      depositRub: depositRub,
      total: total,
      depositRate: depositRate,
      depositAmount: depositAmount,
      postDepositBalance: postDepositBalance,
      remainingBalance: remainingBalance,
      isRemainingDue: stage === 'Done' && !paid,
      downloadUnlocked: paid && stage === 'Done'
    };
  }

  function computeDepositTransition(order, nextDepositPaid) {
    const wasPaid = toBoolean(order && order['deposit-paid']);
    const willBePaid = toBoolean(nextDepositPaid);
    const currentStage = String((order && order.stage) || 'Received').trim();
    if (!wasPaid && willBePaid && currentStage === 'Received') {
      return { nextStage: 'In progress', autoAdvanced: true };
    }
    return { nextStage: currentStage, autoAdvanced: false };
  }

  function evaluateOrderLifecycle(order, referenceTimeMs) {
    const nowMs = referenceTimeMs || Date.now();
    const stage = String((order && order.stage) || 'Received').trim();
    const paid = toBoolean(order && order.paid);
    const depositPaid = toBoolean(order && order['deposit-paid']);
    const createdMs = Date.parse(String((order && order.created) || '')) || 0;
    const ageDays = createdMs > 0 ? (nowMs - createdMs) / 86400000 : 0;
    const reminded = Boolean(String((order && order.reminded) || '').trim());

    const unpaidReceived = stage === 'Received' && !paid && !depositPaid;
    const shouldCancel = unpaidReceived && ageDays >= 5;
    const shouldRemind = unpaidReceived && !shouldCancel && ageDays >= 2 && !reminded;

    return {
      ageDays: ageDays,
      unpaidReceived: unpaidReceived,
      shouldRemind: shouldRemind,
      shouldCancel: shouldCancel
    };
  }

  function buildOrderPayLink(orderId) {
    const clean = String(orderId || '').trim();
    if (!clean) {
      return '';
    }
    return 'https://formis.space/pay/?order=' + encodeURIComponent(clean);
  }

  function buildOrderDownloadLink(orderId, downloadCode) {
    const cleanOrder = String(orderId || '').trim();
    const cleanCode = String(downloadCode || '').trim();
    if (!cleanOrder || !cleanCode) {
      return '';
    }
    return (
      'https://formis.space/?order=' +
      encodeURIComponent(cleanOrder) +
      '&code=' +
      encodeURIComponent(cleanCode)
    );
  }

  function parseCertificateLines(certText) {
    return String(certText || '')
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map(function (line) {
        return line.trim();
      })
      .filter(Boolean);
  }

  function buildRecordKey(tableName, record) {
    const schema = TABLE_SCHEMAS[tableName];
    if (!schema || !schema.keyColumns || schema.keyColumns.length === 0) {
      return '';
    }
    const parts = schema.keyColumns.map(function (col) {
      const raw = record && record[col] !== undefined && record[col] !== null ? record[col] : '';
      return String(raw).trim();
    });
    if (parts.every(function (p) { return p === ''; })) {
      return '';
    }
    return parts.join('::');
  }

  function normalizeComparableValue(schema, column, value) {
    if (schema.booleans.indexOf(column) !== -1) {
      return toBoolean(value) ? 'true' : 'false';
    }
    if (schema.numbers.indexOf(column) !== -1) {
      const parsed = parseNumberStrict(value);
      return parsed === null ? 'NaN' : String(parsed);
    }
    return String(value === null || value === undefined ? '' : value).replace(/\r\n/g, '\n');
  }

  function normalizeFieldValue(tableName, column, value) {
    const schema = TABLE_SCHEMAS[tableName];
    if (!schema) {
      return value;
    }
    if (schema.booleans.indexOf(column) !== -1) {
      return toBoolean(value);
    }
    if (schema.numbers.indexOf(column) !== -1) {
      const parsed = parseNumberStrict(value);
      return parsed === null ? value : parsed;
    }
    const text = String(value === null || value === undefined ? '' : value).replace(/\r\n/g, '\n');
    if (schema.uppercase.indexOf(column) !== -1) {
      return text.trim().toUpperCase();
    }
    if (schema.multiline.indexOf(column) !== -1) {
      return text;
    }
    return text.trim();
  }

  function buildDiffChanges(tableName, baselineRecord, draftRecord) {
    const schema = TABLE_SCHEMAS[tableName];
    if (!schema) {
      return {};
    }
    const changes = {};
    schema.writable.forEach(function (col) {
      if (!Object.prototype.hasOwnProperty.call(draftRecord, col)) {
        return;
      }
      const oldVal = baselineRecord ? baselineRecord[col] : '';
      const rawDraftVal = draftRecord[col];
      if (normalizeComparableValue(schema, col, oldVal) === normalizeComparableValue(schema, col, rawDraftVal)) {
        return;
      }
      const newVal = normalizeFieldValue(tableName, col, rawDraftVal);
      if (normalizeComparableValue(schema, col, oldVal) !== normalizeComparableValue(schema, col, newVal)) {
        changes[col] = {
          old: oldVal,
          new: newVal
        };
      }
    });
    return changes;
  }

  function detectRowConflicts(tableName, currentServerRow, changes) {
    const schema = TABLE_SCHEMAS[tableName];
    if (!schema || !changes) {
      return { hasConflict: false, conflicts: [] };
    }
    const conflicts = [];
    Object.keys(changes).forEach(function (col) {
      const entry = changes[col];
      const serverComparable = normalizeComparableValue(schema, col, currentServerRow ? currentServerRow[col] : '');
      const expectedComparable = normalizeComparableValue(schema, col, entry.old);
      if (serverComparable !== expectedComparable) {
        conflicts.push({
          column: col,
          expectedOld: entry.old,
          currentValue: currentServerRow ? currentServerRow[col] : '',
          attemptedNew: entry.new
        });
      }
    });
    return {
      hasConflict: conflicts.length > 0,
      conflicts: conflicts
    };
  }

  function validateTableRow(tableName, row) {
    const schema = TABLE_SCHEMAS[tableName];
    if (!schema) {
      return { valid: false, errors: ['Unknown table: ' + tableName] };
    }
    const errors = [];
    schema.numbers.forEach(function (col) {
      if (row[col] !== undefined && parseNumberStrict(row[col]) === null) {
        errors.push('Field "' + col + '" must be a valid number.');
      }
      if (col === 'discount') {
        const discountVal = parseNumberStrict(row[col]);
        if (discountVal !== null && (discountVal < 0 || discountVal > 100)) {
          errors.push('Discount must be between 0 and 100.');
        }
      }
    });

    if (tableName === 'orders') {
      const stage = String(row.stage || 'Received').trim();
      if (ORDER_STAGES.indexOf(stage) === -1) {
        errors.push('Invalid stage: ' + stage);
      }
      const country = String(row.country || '').trim().toUpperCase();
      if (country && !/^[A-Z]{2,3}$/.test(country)) {
        errors.push('Country must be an uppercase 2-3 letter code (e.g. US, RU, DE).');
      }
    }

    if (tableName === 'methods') {
      const countries = String(row.countries || '').trim().toUpperCase();
      if (!countries || !/^[A-Z0-9,*_\-\s]+$/.test(countries)) {
        errors.push('Countries must contain valid uppercase codes (e.g. RU or US, EU).');
      }
    }

    const key = buildRecordKey(tableName, row);
    if (!key && tableName !== 'orders') {
      errors.push('Required identifier field(s) (' + schema.keyColumns.join(', ') + ') cannot be empty.');
    }

    return {
      valid: errors.length === 0,
      errors: errors
    };
  }

  function computeDashboardStats(orders, tickets, referenceDate) {
    const now = referenceDate instanceof Date ? referenceDate : new Date();
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth();

    let awaitingDeposit = 0;
    let inProgress = 0;
    let awaitingFinalPayment = 0;
    let doneThisMonth = 0;

    (orders || []).forEach(function (order) {
      const stage = String(order.stage || 'Received').trim();
      const paid = toBoolean(order.paid);
      const depositPaid = toBoolean(order['deposit-paid']);
      if (stage === 'Received' && !depositPaid && !paid) {
        awaitingDeposit++;
      }
      if (stage === 'In progress' || stage === 'Review') {
        inProgress++;
      }
      if (stage === 'Done' && !paid) {
        awaitingFinalPayment++;
      }
      if (stage === 'Done') {
        const ms = Date.parse(String(order.created || ''));
        if (!Number.isNaN(ms)) {
          const dt = new Date(ms);
          if (dt.getUTCFullYear() === year && dt.getUTCMonth() === month) {
            doneThisMonth++;
          }
        }
      }
    });

    let openTickets = 0;
    (tickets || []).forEach(function (ticket) {
      if (!String(ticket.reply || '').trim()) {
        openTickets++;
      }
    });

    return {
      awaitingDeposit: awaitingDeposit,
      inProgress: inProgress,
      awaitingFinalPayment: awaitingFinalPayment,
      doneThisMonth: doneThisMonth,
      openTickets: openTickets
    };
  }

  function buildClientMessage(order, templateType) {
    const fin = calculateOrderFinancials(order);
    const orderId = String(order.order || '').trim();
    const payLink = buildOrderPayLink(orderId);
    const dlLink = buildOrderDownloadLink(orderId, order['download-code']);
    const amountFormatted = fin.symbol + fin.depositAmount + (fin.isRu ? ' RUB' : ' USD');
    const balanceFormatted = fin.symbol + fin.remainingBalance + (fin.isRu ? ' RUB' : ' USD');

    switch (templateType) {
      case 'deposit_request':
        return (
          'Hello! Your FORMIS order ' + orderId + ' has been received.\n' +
          'Deposit required to start production: ' + amountFormatted + '.\n' +
          'Payment page: ' + payLink
        );
      case 'deposit_reminder':
        return (
          'Friendly reminder regarding your FORMIS order ' + orderId + '.\n' +
          'To keep the slot active, please complete the deposit (' + amountFormatted + '): ' + payLink
        );
      case 'in_review':
        return (
          'Update on FORMIS order ' + orderId + ': your project preview is ready for review.\n' +
          'Let us know your feedback or approval so we can prepare final delivery.'
        );
      case 'final_payment':
        return (
          'Your FORMIS order ' + orderId + ' is complete!\n' +
          'Remaining balance to unlock download: ' + balanceFormatted + '.\n' +
          'Complete payment here: ' + payLink
        );
      case 'delivery_ready':
        return (
          'Thank you! Payment for FORMIS order ' + orderId + ' is confirmed.\n' +
          (dlLink ? 'Download link: ' + dlLink : 'Your files are ready for delivery.')
        );
      default:
        return 'FORMIS order ' + orderId + ' — ' + payLink;
    }
  }

  function isValidSheetRecord(tableName, record) {
    if (!record || typeof record !== 'object') {
      return false;
    }
    if (tableName === 'orders') {
      const orderId = String(record.order || '').trim();
      if (!orderId) {
        return false;
      }
      return (
        String(record.username || '').trim() !== '' ||
        String(record.amount || '').trim() !== '' ||
        Number(record.usd || 0) > 0 ||
        Number(record.rub || 0) > 0 ||
        String(record.payment || '').trim() !== '' ||
        String(record.cert || '').trim() !== '' ||
        String(record['download-code'] || '').trim() !== '' ||
        String(record.created || '').trim() !== ''
      );
    }
    if (tableName === 'tickets') {
      return String(record.ticket || '').trim() !== '';
    }
    if (tableName === 'methods') {
      return String(record.method || '').trim() !== '' && String(record.countries || '').trim() !== '';
    }
    if (tableName === 'pricing' || tableName === 'works' || tableName === 'guides') {
      return String(record.title || '').trim() !== '';
    }
    if (tableName === 'promos') {
      return String(record.code || '').trim() !== '';
    }
    if (tableName === 'reviews') {
      return String(record.username || '').trim() !== '' || String(record.review || '').trim() !== '';
    }
    const key = buildRecordKey(tableName, record);
    return Boolean(key);
  }

  function filterValidRecords(tableName, rows) {
    if (!Array.isArray(rows)) {
      return [];
    }
    return rows
      .filter(function (row) {
        return isValidSheetRecord(tableName, row);
      })
      .map(function (row) {
        if (!row._key) {
          const copy = Object.assign({}, row);
          copy._key = buildRecordKey(tableName, copy);
          return copy;
        }
        return row;
      });
  }

  return {
    ORDER_STAGES: ORDER_STAGES,
    TABLE_SCHEMAS: TABLE_SCHEMAS,
    toBoolean: toBoolean,
    parseNumberStrict: parseNumberStrict,
    calculateOrderFinancials: calculateOrderFinancials,
    computeDepositTransition: computeDepositTransition,
    evaluateOrderLifecycle: evaluateOrderLifecycle,
    buildOrderPayLink: buildOrderPayLink,
    buildOrderDownloadLink: buildOrderDownloadLink,
    parseCertificateLines: parseCertificateLines,
    buildRecordKey: buildRecordKey,
    normalizeComparableValue: normalizeComparableValue,
    normalizeFieldValue: normalizeFieldValue,
    buildDiffChanges: buildDiffChanges,
    detectRowConflicts: detectRowConflicts,
    validateTableRow: validateTableRow,
    computeDashboardStats: computeDashboardStats,
    buildClientMessage: buildClientMessage,
    isValidSheetRecord: isValidSheetRecord,
    filterValidRecords: filterValidRecords
  };
});

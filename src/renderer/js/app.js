(function () {
  'use strict';

  const UI = window.FormisUI;
  const Domain = window.FormisDomain;
  const OrdersViews = window.FormisOrdersViews;
  const SecondaryViews = window.FormisSecondaryViews;
  const { state } = UI;

  let activeChallenge = null;
  let challengeCountdownTimer = null;
  let autoRefreshTimer = null;

  function setLoginError(message) {
    const banner = document.getElementById('login-error');
    if (!message) {
      banner.hidden = true;
      banner.textContent = '';
      return;
    }
    banner.textContent = message;
    banner.hidden = false;
  }

  function resetToLoginStep1(errorMessage) {
    activeChallenge = null;
    if (challengeCountdownTimer) {
      clearInterval(challengeCountdownTimer);
      challengeCountdownTimer = null;
    }
    document.getElementById('login-step1-form').hidden = false;
    document.getElementById('login-step2-form').hidden = true;
    document.getElementById('login-otp-code').value = '';
    setLoginError(errorMessage || '');
  }

  function startChallengeCountdown(seconds) {
    if (challengeCountdownTimer) {
      clearInterval(challengeCountdownTimer);
    }
    const expiresMs = Date.now() + seconds * 1000;
    const timerNode = document.getElementById('login-challenge-timer');

    const tick = () => {
      const leftSec = Math.max(0, Math.ceil((expiresMs - Date.now()) / 1000));
      const mm = String(Math.floor(leftSec / 60)).padStart(2, '0');
      const ss = String(leftSec % 60).padStart(2, '0');
      timerNode.textContent = mm + ':' + ss + ' remaining';
      if (leftSec <= 0) {
        resetToLoginStep1('Verification window expired. Please sign in again.');
      }
    };

    tick();
    challengeCountdownTimer = setInterval(tick, 1000);
  }

  function showAuthenticatedWorkspace() {
    document.getElementById('login-shell').hidden = true;
    document.getElementById('app-shell').hidden = false;
    document.getElementById('sidebar-username').textContent = (state.admin && state.admin.username) || 'admin';
    const roleNode = document.getElementById('sidebar-role');
    const role = (state.admin && state.admin.role) || 'admin';
    roleNode.textContent = role;
    roleNode.className = 'badge ' + (role === 'owner' ? 'ok' : 'muted-badge');
    UI.updateDraftHint();
    renderCurrentRoute();
  }

  function showLoginScreen(reasonMessage) {
    lastRenderedRoute = '';
    state.authenticated = false;
    state.admin = null;
    state.expiresAt = null;
    UI.closeDrawer();
    UI.closeModal();
    document.getElementById('app-shell').hidden = true;
    document.getElementById('login-shell').hidden = false;
    document.getElementById('login-password').value = '';
    resetToLoginStep1(reasonMessage || '');
  }

  function updateSidebarIndicators() {
    const stats = Domain.computeDashboardStats(state.orders, state.tickets, new Date());
    const ordersBadge = document.getElementById('nav-badge-orders');
    const ticketsBadge = document.getElementById('nav-badge-tickets');
    const mobOrdersBadge = document.getElementById('mob-badge-orders');
    const mobTicketsBadge = document.getElementById('mob-badge-tickets');

    const activeOrdersCount = (stats.awaitingDeposit || 0) + (stats.inProgress || 0) + (stats.awaitingFinalPayment || 0);
    ordersBadge.textContent = String(activeOrdersCount);
    ordersBadge.hidden = activeOrdersCount === 0;
    if (mobOrdersBadge) {
      mobOrdersBadge.textContent = String(activeOrdersCount);
      mobOrdersBadge.hidden = activeOrdersCount === 0;
    }

    ticketsBadge.textContent = String(stats.openTickets || 0);
    ticketsBadge.hidden = (stats.openTickets || 0) === 0;
    if (mobTicketsBadge) {
      mobTicketsBadge.textContent = String(stats.openTickets || 0);
      mobTicketsBadge.hidden = (stats.openTickets || 0) === 0;
    }

    const dot = document.getElementById('sidebar-sync-dot');
    const mobDot = document.getElementById('mobile-sync-dot');
    const text = document.getElementById('sidebar-sync-text');

    if (state.syncing) {
      dot.className = 'sync-dot syncing';
      if (mobDot) {
        mobDot.className = 'sync-dot syncing';
      }
      text.textContent = 'Syncing...';
    } else if (state.offline) {
      dot.className = 'sync-dot offline';
      if (mobDot) {
        mobDot.className = 'sync-dot offline';
      }
      text.textContent = 'Offline — edits kept';
    } else if (state.lastSyncedAt) {
      dot.className = 'sync-dot';
      if (mobDot) {
        mobDot.className = 'sync-dot';
      }
      text.textContent = 'Synced ' + UI.formatTimeShort(state.lastSyncedAt);
    } else {
      dot.className = 'sync-dot';
      if (mobDot) {
        mobDot.className = 'sync-dot';
      }
      text.textContent = 'Ready';
    }
  }

  async function callApi(action, payload, options) {
    const opts = options || {};
    const res = await window.formisBridge.invoke(action, payload || {});
    if (res && res.errorCode === 'UNAUTHORIZED') {
      showLoginScreen('Session expired. Please sign in again.');
      return res;
    }
    if (res && (res.errorCode === 'NETWORK_OFFLINE' || res.errorCode === 'NETWORK_TIMEOUT')) {
      state.offline = true;
      updateSidebarIndicators();
      if (!opts.silent) {
        UI.showToast(res.message || 'Network error.', 'error', {
          onRetry: opts.onRetry
        });
      }
      return res;
    }
    if (res && res.ok) {
      state.offline = false;
      updateSidebarIndicators();
    } else if (res && !res.ok && res.errorCode !== 'CONFLICT' && !opts.silent) {
      UI.showToast(res.message || 'Request failed.', 'error', {
        onRetry: opts.onRetry
      });
    }
    return res;
  }

  function isTypingInMainPane() {
    const active = document.activeElement;
    const pane = document.getElementById('main-pane');
    if (!active || !pane || !pane.contains(active)) {
      return false;
    }
    const tag = active.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  const actions = {
    navigate(route) {
      state.route = route;
      document.querySelectorAll('.nav-btn, .mobile-tab-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.route === route);
      });
      renderCurrentRoute();
    },

    async syncAll(manual) {
      if (!state.authenticated || state.syncing) {
        return;
      }
      state.syncing = true;
      updateSidebarIndicators();

      const [ordersRes, ticketsRes] = await Promise.all([
        callApi('orders.list', {}, { silent: !manual, onRetry: () => actions.syncAll(true) }),
        callApi('tickets.list', {}, { silent: true })
      ]);

      state.syncing = false;
      if (!state.authenticated) {
        return;
      }

      const signatureBefore = JSON.stringify([state.orders, state.tickets]);
      let anyOk = false;
      if (ordersRes && ordersRes.ok && Array.isArray(ordersRes.rows)) {
        state.orders = Domain.filterValidRecords('orders', ordersRes.rows);
        anyOk = true;
      }
      if (ticketsRes && ticketsRes.ok && Array.isArray(ticketsRes.rows)) {
        state.tickets = Domain.filterValidRecords('tickets', ticketsRes.rows);
        anyOk = true;
      }
      state.dashboardStats = Domain.computeDashboardStats(state.orders, state.tickets, new Date());
      const dataChanged = signatureBefore !== JSON.stringify([state.orders, state.tickets]);

      if (anyOk) {
        state.lastSyncedAt = new Date();
        state.offline = false;
      }

      if (state.route === 'content') {
        await actions.loadContentTable(state.contentState.activeTable, false);
      } else if (state.route === 'log' && manual) {
        await actions.reloadLogs();
      }

      updateSidebarIndicators();
      if (manual || (dataChanged && !isTypingInMainPane())) {
        renderCurrentRoute();
      }
      if (manual && anyOk) {
        UI.showToast('Synchronized with Google Sheets.', 'ok');
      }
    },

    replaceLocalOrder(updatedOrder) {
      const idx = state.orders.findIndex((o) => o._key === updatedOrder._key);
      if (idx !== -1) {
        state.orders[idx] = updatedOrder;
      } else {
        state.orders.unshift(updatedOrder);
      }
      updateSidebarIndicators();
      renderCurrentRoute();
    },

    replaceLocalTicket(updatedTicket) {
      const idx = state.tickets.findIndex((t) => t._key === updatedTicket._key);
      if (idx !== -1) {
        state.tickets[idx] = updatedTicket;
      }
      updateSidebarIndicators();
    },

    replaceLocalContentRow(tableName, oldKey, updatedRow) {
      const list = state.contentRows[tableName] || [];
      const idx = list.findIndex((r) => r._key === oldKey);
      if (idx !== -1) {
        list[idx] = updatedRow;
      }
      if (state.route === 'content') {
        renderCurrentRoute();
      }
    },

    async updateOrderInline(order, changes) {
      const retry = () => actions.updateOrderInline(order, changes);
      const res = await callApi('orders.update', { key: order._key, changes }, { onRetry: retry });
      if (res && res.ok && res.row) {
        actions.replaceLocalOrder(res.row);
        UI.showToast('Updated order ' + order.order + '.', 'ok');
      } else if (res && res.errorCode === 'CONFLICT') {
        UI.showConflictModal(res, (serverRow) => {
          if (serverRow) {
            actions.replaceLocalOrder(serverRow);
            UI.showToast('Reloaded latest order state from Google Sheets.', 'ok');
          }
        });
      }
      return res;
    },

    async saveOrderDrawer(key, changes, retryFn) {
      const res = await callApi('orders.update', { key, changes }, { onRetry: retryFn });
      if (res && res.ok && res.row) {
        actions.replaceLocalOrder(res.row);
        UI.showToast('Saved order ' + res.row.order + '.', 'ok');
      }
      return res;
    },

    async createManualOrder(row, retryFn) {
      const res = await callApi('orders.create', { row }, { onRetry: retryFn });
      if (res && res.ok && res.row) {
        state.orders.unshift(res.row);
        updateSidebarIndicators();
        renderCurrentRoute();
        UI.showToast('Created order ' + res.row.order + '.', 'ok');
      }
      return res;
    },

    async deleteOrder(key) {
      const res = await callApi('orders.delete', { key }, { onRetry: () => actions.deleteOrder(key) });
      if (res && res.ok) {
        state.orders = state.orders.filter((o) => o._key !== key);
        updateSidebarIndicators();
        renderCurrentRoute();
        UI.showToast('Deleted order ' + key + '.', 'ok');
      }
      return res;
    },

    async reloadTickets() {
      const res = await callApi('tickets.list', {}, { onRetry: () => actions.reloadTickets() });
      if (res && res.ok && Array.isArray(res.rows)) {
        state.tickets = Domain.filterValidRecords('tickets', res.rows);
        state.lastSyncedAt = new Date();
        updateSidebarIndicators();
        renderCurrentRoute();
      }
    },

    async saveTicketReply(key, changes, retryFn) {
      const res = await callApi('tickets.reply', { key, changes }, { onRetry: retryFn });
      if (res && res.ok && res.row) {
        actions.replaceLocalTicket(res.row);
        UI.showToast('Saved reply for ticket ' + res.row.ticket + '.', 'ok');
      }
      return res;
    },

    async loadContentTable(tableName, notify) {
      const res = await callApi(
        'table.list',
        { table: tableName },
        { onRetry: () => actions.loadContentTable(tableName, true) }
      );
      if (res && res.ok && Array.isArray(res.rows)) {
        state.contentRows[tableName] = Domain.filterValidRecords(tableName, res.rows);
        state.contentLoaded[tableName] = true;
        if (state.route === 'content' && state.contentState.activeTable === tableName) {
          renderCurrentRoute();
        }
        if (notify) {
          UI.showToast('Reloaded ' + Domain.TABLE_SCHEMAS[tableName].label + '.', 'ok');
        }
      }
    },

    async insertContentRow(tableName, row, retryFn) {
      const res = await callApi('table.insert', { table: tableName, row }, { onRetry: retryFn });
      if (res && res.ok && res.row) {
        state.contentRows[tableName] = (state.contentRows[tableName] || []).concat([res.row]);
        renderCurrentRoute();
        UI.showToast('Inserted row into ' + Domain.TABLE_SCHEMAS[tableName].label + '.', 'ok');
      }
      return res;
    },

    async updateContentRow(tableName, oldKey, changes, retryFn) {
      const res = await callApi('table.update', { table: tableName, key: oldKey, changes }, { onRetry: retryFn });
      if (res && res.ok && res.row) {
        actions.replaceLocalContentRow(tableName, oldKey, res.row);
        UI.showToast('Saved ' + Domain.TABLE_SCHEMAS[tableName].label + ' changes.', 'ok');
      }
      return res;
    },

    async deleteContentRow(tableName, key) {
      const res = await callApi(
        'table.delete',
        { table: tableName, key },
        { onRetry: () => actions.deleteContentRow(tableName, key) }
      );
      if (res && res.ok) {
        state.contentRows[tableName] = (state.contentRows[tableName] || []).filter((r) => r._key !== key);
        renderCurrentRoute();
        UI.showToast('Deleted row from ' + Domain.TABLE_SCHEMAS[tableName].label + '.', 'ok');
      }
      return res;
    },

    async reloadLogs() {
      const res = await callApi('log.list', { limit: 350 }, { onRetry: () => actions.reloadLogs() });
      if (res && res.ok && Array.isArray(res.rows)) {
        state.logs = res.rows;
        if (state.route === 'log') {
          renderCurrentRoute();
        }
      }
    },

    async logout() {
      await window.formisBridge.invoke('logout', {});
      UI.clearAllDrafts();
      showLoginScreen('');
      UI.showToast('Signed out.', 'ok');
    }
  };

  let lastRenderedRoute = '';

  function renderCurrentRoute() {
    const main = document.getElementById('main-pane');
    if (!main || !state.authenticated) {
      return;
    }
    const routeChanged = lastRenderedRoute !== state.route;
    const previousScroll = routeChanged ? 0 : main.scrollTop;
    main.classList.toggle('is-static', !routeChanged);
    lastRenderedRoute = state.route;
    switch (state.route) {
      case 'dashboard':
        OrdersViews.renderDashboardView(main, actions);
        break;
      case 'orders':
        OrdersViews.renderOrdersView(main, actions);
        break;
      case 'tickets':
        SecondaryViews.renderTicketsView(main, actions);
        break;
      case 'content':
        SecondaryViews.renderContentView(main, actions);
        break;
      case 'log':
        SecondaryViews.renderLogView(main, actions);
        break;
      case 'settings':
        SecondaryViews.renderSettingsView(main, actions);
        break;
      default:
        OrdersViews.renderDashboardView(main, actions);
    }
    main.scrollTop = previousScroll;
  }

  function wireStaticEvents() {
    document.querySelectorAll('.nav-btn, .mobile-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        actions.navigate(btn.dataset.route);
      });
    });

    const mobRefreshBtn = document.getElementById('mobile-refresh-btn');
    if (mobRefreshBtn) {
      mobRefreshBtn.addEventListener('click', () => {
        actions.syncAll(true);
      });
    }

    document.getElementById('sidebar-refresh-btn').addEventListener('click', () => {
      actions.syncAll(true);
    });

    document.getElementById('sidebar-logout-btn').addEventListener('click', () => {
      actions.logout();
    });

    document.getElementById('drawer-close-btn').addEventListener('click', () => {
      UI.closeDrawer();
    });

    document.getElementById('drawer-backdrop').addEventListener('click', () => {
      UI.closeDrawer();
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const modalBackdrop = document.getElementById('modal-backdrop');
        if (modalBackdrop && !modalBackdrop.hidden) {
          UI.closeModal();
          return;
        }
        if (state.activeDrawer) {
          UI.closeDrawer();
        }
      }
    });

    document.getElementById('login-toggle-endpoint-btn').addEventListener('click', () => {
      const box = document.getElementById('login-endpoint-box');
      box.hidden = !box.hidden;
      if (!box.hidden) {
        document.getElementById('login-webapp-url').value = state.webAppUrl || '';
      }
    });

    document.getElementById('login-endpoint-box').addEventListener('submit', async (e) => {
      e.preventDefault();
      const rawUrl = document.getElementById('login-webapp-url').value;
      const res = await window.formisBridge.saveWebAppUrl(rawUrl);
      if (!res || !res.ok) {
        setLoginError((res && res.message) || 'Invalid URL.');
        return;
      }
      state.webAppUrl = res.webAppUrl;
      document.getElementById('login-endpoint-box').hidden = true;
      setLoginError('');
      UI.showToast('Saved Apps Script endpoint URL.', 'ok');
    });

    document.getElementById('login-step1-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      setLoginError('');
      const submitBtn = document.getElementById('login-submit-btn');
      const username = document.getElementById('login-username').value.trim();
      const password = document.getElementById('login-password').value;

      if (!state.webAppUrl) {
        document.getElementById('login-endpoint-box').hidden = false;
        setLoginError('Configure your Apps Script Web App URL first.');
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Verifying...';
      const res = await window.formisBridge.invoke('login', { username, password });
      submitBtn.disabled = false;
      submitBtn.textContent = 'Continue';

      if (!res || !res.ok) {
        setLoginError((res && res.message) || 'Sign-in failed.');
        return;
      }

      activeChallenge = {
        challengeId: res.challengeId,
        mode: res.mode || 'telegram_otp'
      };

      const caption = document.getElementById('login-challenge-caption');
      caption.textContent = activeChallenge.mode === 'pin'
        ? 'Enter your static 4-digit administrator PIN.'
        : 'Enter the 4-digit one-time code sent to your Telegram.';

      document.getElementById('login-step1-form').hidden = true;
      document.getElementById('login-step2-form').hidden = false;
      startChallengeCountdown(Number(res.expiresIn) || 120);
      document.getElementById('login-otp-code').focus();
    });

    document.getElementById('login-back-btn').addEventListener('click', () => {
      resetToLoginStep1('');
    });

    document.getElementById('login-step2-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!activeChallenge) {
        resetToLoginStep1('Challenge missing. Sign in again.');
        return;
      }
      setLoginError('');
      const verifyBtn = document.getElementById('login-verify-btn');
      const code = document.getElementById('login-otp-code').value.trim();

      verifyBtn.disabled = true;
      verifyBtn.textContent = 'Checking Code...';
      const res = await window.formisBridge.invoke('verify', {
        challengeId: activeChallenge.challengeId,
        code
      });
      verifyBtn.disabled = false;
      verifyBtn.textContent = 'Verify & Enter';

      if (!res || !res.ok) {
        if (
          res &&
          (res.errorCode === 'CHALLENGE_EXPIRED' ||
            res.errorCode === 'CHALLENGE_VOID' ||
            res.errorCode === 'ACCOUNT_LOCKED')
        ) {
          resetToLoginStep1(res.message);
        } else {
          setLoginError((res && res.message) || 'Invalid verification code.');
        }
        return;
      }

      if (challengeCountdownTimer) {
        clearInterval(challengeCountdownTimer);
        challengeCountdownTimer = null;
      }
      document.getElementById('login-password').value = '';
      document.getElementById('login-otp-code').value = '';

      state.authenticated = true;
      state.admin = res.admin;
      state.expiresAt = res.expiresAt;
      showAuthenticatedWorkspace();
      actions.syncAll(false);
    });

    window.formisBridge.onWindowFocus((focused) => {
      state.windowFocused = focused;
    });

    window.addEventListener('focus', () => {
      state.windowFocused = true;
    });

    window.addEventListener('blur', () => {
      state.windowFocused = false;
    });

    window.formisBridge.onSessionExpired(() => {
      if (state.authenticated) {
        showLoginScreen('Your 6-hour session expired. Please sign in again.');
      }
    });
  }

  function startAutoRefreshLoop() {
    if (autoRefreshTimer) {
      clearInterval(autoRefreshTimer);
    }
    autoRefreshTimer = setInterval(() => {
      if (state.authenticated && state.windowFocused && !state.syncing) {
        actions.syncAll(false);
      }
    }, 30000);
  }

  async function bootstrapApp() {
    wireStaticEvents();
    startAutoRefreshLoop();

    const boot = await window.formisBridge.bootstrap();
    state.version = boot.version || '1.0.0';
    state.webAppUrl = boot.webAppUrl || '';
    state.encryptionAvailable = Boolean(boot.encryptionAvailable);

    if (!state.webAppUrl) {
      document.getElementById('login-endpoint-box').hidden = false;
    }

    if (boot.session && boot.session.authenticated) {
      state.authenticated = true;
      state.admin = boot.session.admin;
      state.expiresAt = boot.session.expiresAt;
      showAuthenticatedWorkspace();
      actions.syncAll(false);
    } else {
      showLoginScreen('');
    }
  }

  bootstrapApp();
})();

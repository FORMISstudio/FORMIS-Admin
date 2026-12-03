(function (root) {
  'use strict';

  const DRAFT_STORAGE_KEY = 'formis_unsaved_drafts_v1';

  const state = {
    version: '1.0.0',
    webAppUrl: '',
    encryptionAvailable: true,
    authenticated: false,
    admin: null,
    expiresAt: null,
    route: 'dashboard',
    windowFocused: true,
    syncing: false,
    offline: false,
    lastSyncedAt: null,
    dashboardStats: null,
    orders: [],
    tickets: [],
    contentRows: {
      pricing: [],
      methods: [],
      promos: [],
      reviews: [],
      works: [],
      guides: []
    },
    contentLoaded: {},
    logs: [],
    ordersFilter: {
      query: '',
      stage: 'all',
      paid: 'all',
      deposit: 'all',
      country: 'all',
      sortBy: 'created',
      sortDir: 'desc',
      page: 1,
      pageSize: 25
    },
    ticketsFilter: {
      status: 'all',
      query: '',
      selectedKey: ''
    },
    contentState: {
      activeTable: 'pricing',
      query: ''
    },
    logFilter: {
      query: '',
      table: '',
      action: '',
      admin: ''
    },
    activeDrawer: null
  };

  function loadDraftMap() {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  let draftMap = loadDraftMap();

  function persistDraftMap() {
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draftMap));
    } catch {
      return;
    }
    updateDraftHint();
  }

  function setDraft(scopeKey, value) {
    draftMap[scopeKey] = value;
    persistDraftMap();
  }

  function getDraft(scopeKey) {
    return draftMap[scopeKey] || null;
  }

  function clearDraft(scopeKey) {
    if (Object.prototype.hasOwnProperty.call(draftMap, scopeKey)) {
      delete draftMap[scopeKey];
      persistDraftMap();
    }
  }

  function clearAllDrafts() {
    draftMap = {};
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      return;
    }
    updateDraftHint();
  }

  function countDrafts() {
    return Object.keys(draftMap).length;
  }

  function updateDraftHint() {
    const node = document.getElementById('sidebar-draft-hint');
    if (!node) {
      return;
    }
    const total = countDrafts();
    node.textContent = total > 0 ? total + ' unsaved local draft(s)' : 'Encrypted session';
  }

  function el(tag, props, children) {
    const node = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach((key) => {
        const val = props[key];
        if (val === undefined || val === null || val === false) {
          return;
        }
        if (key === 'className') {
          node.className = val;
        } else if (key === 'text') {
          node.textContent = String(val);
        } else if (key === 'checked') {
          node.checked = Boolean(val);
        } else if (key === 'selected') {
          node.selected = Boolean(val);
          if (val) {
            node.setAttribute('selected', '');
          }
        } else if (key === 'disabled') {
          node.disabled = Boolean(val);
        } else if (key === 'hidden') {
          node.hidden = Boolean(val);
        } else if (key === 'value') {
          node.value = String(val);
        } else if (key.startsWith('on') && typeof val === 'function') {
          node.addEventListener(key.slice(2).toLowerCase(), val);
        } else if (key === 'dataset' && typeof val === 'object') {
          Object.keys(val).forEach((dk) => {
            node.dataset[dk] = String(val[dk]);
          });
        } else {
          node.setAttribute(key, String(val));
        }
      });
    }
    appendChildren(node, children);
    return node;
  }

  function appendChildren(parent, children) {
    if (children === undefined || children === null || children === false) {
      return;
    }
    if (Array.isArray(children)) {
      children.forEach((child) => appendChildren(parent, child));
      return;
    }
    if (children instanceof Node) {
      parent.appendChild(children);
      return;
    }
    parent.appendChild(document.createTextNode(String(children)));
  }

  function clearElement(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function formatDateTime(value) {
    if (!value) {
      return '—';
    }
    const ms = Date.parse(String(value));
    if (Number.isNaN(ms)) {
      return String(value);
    }
    const dt = new Date(ms);
    return dt.toLocaleString('en-GB', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function formatDateShort(value) {
    const ms = Date.parse(String(value || ''));
    if (Number.isNaN(ms)) {
      return '—';
    }
    return new Date(ms).toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function formatTimeShort(dateObj) {
    if (!dateObj) {
      return 'Never';
    }
    return dateObj.toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  }

  function generateRandomCode(length) {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = new Uint8Array(length || 10);
    crypto.getRandomValues(bytes);
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
      out += alphabet[bytes[i] % alphabet.length];
    }
    return out;
  }

  function stageBadgeVariant(stage) {
    switch (String(stage || '')) {
      case 'Done':
        return 'ok';
      case 'In progress':
      case 'Review':
        return 'warn';
      case 'Cancelled':
        return 'error';
      default:
        return 'muted-badge';
    }
  }

  function showToast(message, variant, options) {
    const stack = document.getElementById('toast-stack');
    if (!stack) {
      return;
    }
    const opts = options || {};
    const toastNode = el('div', { className: 'toast ' + (variant || 'ok') }, [
      el('div', { className: 'toast-msg', text: message }),
      el('div', { className: 'toolbar-group' }, [
        opts.onRetry
          ? el('button', {
              className: 'btn btn-sm',
              type: 'button',
              text: opts.retryLabel || 'Retry',
              onClick: () => {
                toastNode.remove();
                opts.onRetry();
              }
            })
          : null,
        el('button', {
          className: 'btn btn-ghost btn-sm',
          type: 'button',
          text: 'Dismiss',
          onClick: () => toastNode.remove()
        })
      ])
    ]);
    stack.appendChild(toastNode);
    const timeoutMs = opts.onRetry ? 9000 : 4200;
    setTimeout(() => {
      if (toastNode.isConnected) {
        toastNode.remove();
      }
    }, timeoutMs);
  }

  function openModal(config) {
    const backdrop = document.getElementById('modal-backdrop');
    const titleNode = document.getElementById('modal-title');
    const bodyNode = document.getElementById('modal-body');
    const actionsNode = document.getElementById('modal-actions');

    titleNode.textContent = config.title || 'Confirm';
    clearElement(bodyNode);
    clearElement(actionsNode);

    appendChildren(bodyNode, config.bodyNodes || []);
    (config.actions || []).forEach((act) => {
      actionsNode.appendChild(
        el('button', {
          className: 'btn ' + (act.variant || 'btn-ghost'),
          type: 'button',
          text: act.label,
          onClick: () => {
            closeModal();
            if (typeof act.onClick === 'function') {
              act.onClick();
            }
          }
        })
      );
    });

    backdrop.hidden = false;
  }

  function closeModal() {
    const backdrop = document.getElementById('modal-backdrop');
    if (backdrop) {
      backdrop.hidden = true;
    }
  }

  function confirmDialog(options) {
    return new Promise((resolve) => {
      openModal({
        title: options.title || 'Confirm Change',
        bodyNodes: [
          el('p', { className: 'muted', text: options.message || '' }),
          options.detailNode || null
        ],
        actions: [
          {
            label: options.cancelLabel || 'Cancel',
            variant: 'btn-ghost',
            onClick: () => resolve(false)
          },
          {
            label: options.confirmLabel || 'Confirm',
            variant: options.danger ? 'btn-danger' : 'btn-primary',
            onClick: () => resolve(true)
          }
        ]
      });
    });
  }

  function showConflictModal(conflictResponse, onReloadServerValue) {
    const conflicts = (conflictResponse && conflictResponse.conflicts) || [];
    const items = conflicts.map((item) =>
      el('div', { className: 'conflict-item' }, [
        el('div', { className: 'mono', text: 'Column: ' + item.column }),
        el('div', { className: 'muted', text: 'Expected baseline: ' + String(item.expectedOld) }),
        el('div', { text: 'Current sheet value: ' + String(item.currentValue) }),
        el('div', { className: 'muted', text: 'Your unsaved edit: ' + String(item.attemptedNew) })
      ])
    );

    openModal({
      title: 'Sheet Conflict Detected',
      bodyNodes: [
        el('p', {
          className: 'muted',
          text: 'This record was updated in Google Sheets since you loaded it. Your unsaved draft is still safe.'
        }),
        el('div', { className: 'form-stack' }, items)
      ],
      actions: [
        {
          label: 'Keep My Draft',
          variant: 'btn-ghost'
        },
        {
          label: 'Reload Sheet Value',
          variant: 'btn-primary',
          onClick: () => {
            if (typeof onReloadServerValue === 'function') {
              onReloadServerValue(conflictResponse.currentRow);
            }
          }
        }
      ]
    });
  }

  function openDrawer(options) {
    const backdrop = document.getElementById('drawer-backdrop');
    const drawer = document.getElementById('detail-drawer');
    const titleNode = document.getElementById('drawer-title');
    const subNode = document.getElementById('drawer-subtitle');
    const bodyNode = document.getElementById('drawer-body');
    const footerNode = document.getElementById('drawer-footer');

    state.activeDrawer = options.id || 'drawer';
    titleNode.textContent = options.title || 'Details';
    subNode.textContent = options.subtitle || '';
    clearElement(bodyNode);
    clearElement(footerNode);

    appendChildren(bodyNode, options.bodyNodes || []);
    appendChildren(footerNode, options.footerNodes || []);

    backdrop.hidden = false;
    drawer.hidden = false;
  }

  function closeDrawer() {
    const backdrop = document.getElementById('drawer-backdrop');
    const drawer = document.getElementById('detail-drawer');
    state.activeDrawer = null;
    if (backdrop) {
      backdrop.hidden = true;
    }
    if (drawer) {
      drawer.hidden = true;
    }
  }

  async function copyToClipboard(text, label) {
    await window.formisBridge.copyText(String(text || ''));
    showToast((label || 'Copied') + ' to clipboard.', 'ok');
  }

  async function openExternalSafe(url) {
    const res = await window.formisBridge.openExternal(String(url || ''));
    if (!res || !res.ok) {
      showToast((res && res.message) || 'Blocked non-HTTPS link.', 'error');
    }
  }

  root.FormisUI = {
    state,
    el,
    clearElement,
    setDraft,
    getDraft,
    clearDraft,
    clearAllDrafts,
    updateDraftHint,
    formatDateTime,
    formatDateShort,
    formatTimeShort,
    generateRandomCode,
    stageBadgeVariant,
    showToast,
    openModal,
    closeModal,
    confirmDialog,
    showConflictModal,
    openDrawer,
    closeDrawer,
    copyToClipboard,
    openExternalSafe
  };
})(window);

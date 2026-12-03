(function (root) {
  'use strict';

  const UI = root.FormisUI;
  const Domain = root.FormisDomain;
  const { el, state } = UI;

  function buildDashboardActionItems() {
    const nowMs = Date.now();
    const items = [];

    state.orders.forEach((order) => {
      if (!Domain.isValidSheetRecord('orders', order)) {
        return;
      }
      const stage = String(order.stage || 'Received').trim();
      const paid = Domain.toBoolean(order.paid);
      const depositPaid = Domain.toBoolean(order['deposit-paid']);
      const life = Domain.evaluateOrderLifecycle(order, nowMs);

      if (life.shouldCancel) {
        items.push({ order, badge: 'error', label: '5d+ unpaid · cancel due', priority: 1 });
      } else if (life.shouldRemind) {
        items.push({ order, badge: 'warn', label: '2d+ unpaid · reminder due', priority: 2 });
      } else if (stage === 'Done' && !paid) {
        items.push({ order, badge: 'warn', label: 'Done · awaiting balance', priority: 3 });
      } else if (stage === 'Done' && paid && !String(order['download-code'] || '').trim()) {
        items.push({ order, badge: 'warn', label: 'Paid & Done · no code', priority: 4 });
      } else if (stage === 'Review') {
        items.push({ order, badge: 'muted-badge', label: 'In client review', priority: 5 });
      } else if (stage === 'Received' && !depositPaid && !paid) {
        items.push({ order, badge: 'muted-badge', label: 'Awaiting deposit', priority: 6 });
      }
    });

    items.sort((a, b) => a.priority - b.priority);
    return items.slice(0, 18);
  }

  function renderEmptyBox(message, loading) {
    return el('div', { className: 'empty-state' }, [
      el('div', { className: loading ? 'loader-square' : 'empty-ornament' }),
      el('div', { text: message })
    ]);
  }

  function renderDashboardView(container, actions) {
    UI.clearElement(container);
    const stats = Domain.computeDashboardStats(state.orders, state.tickets, new Date());

    const header = el('div', { className: 'page-header animate-enter' }, [
      el('div', null, [
        el('div', { className: 'page-kicker', text: 'formis.space · Studio Overview' }),
        el('h1', { className: 'page-title', text: 'Dashboard' }),
        el('p', { className: 'page-subtitle', text: 'Orders pipeline, deposits, final balances, and client tickets' })
      ]),
      el('div', { className: 'header-actions' }, [
        el('button', {
          className: 'btn',
          type: 'button',
          text: 'Sync Now',
          onClick: () => actions.syncAll(true)
        }),
        el('button', {
          className: 'btn btn-primary',
          type: 'button',
          text: '+ New Order',
          onClick: () => openCreateOrderDrawer(actions)
        })
      ])
    ]);

    const statDefs = [
      {
        label: 'Awaiting deposit',
        value: stats.awaitingDeposit || 0,
        tone: (stats.awaitingDeposit || 0) > 0 ? 'warn' : '',
        square: false,
        stagger: 'stagger-1',
        onClick: () => {
          state.ordersFilter.stage = 'Received';
          state.ordersFilter.deposit = 'unpaid';
          state.ordersFilter.paid = 'all';
          state.ordersFilter.page = 1;
          actions.navigate('orders');
        }
      },
      {
        label: 'In progress',
        value: stats.inProgress || 0,
        tone: '',
        square: true,
        stagger: 'stagger-2',
        onClick: () => {
          state.ordersFilter.stage = 'In progress';
          state.ordersFilter.deposit = 'all';
          state.ordersFilter.paid = 'all';
          state.ordersFilter.page = 1;
          actions.navigate('orders');
        }
      },
      {
        label: 'Awaiting final payment',
        value: stats.awaitingFinalPayment || 0,
        tone: (stats.awaitingFinalPayment || 0) > 0 ? 'warn' : '',
        square: false,
        stagger: 'stagger-3',
        onClick: () => {
          state.ordersFilter.stage = 'Done';
          state.ordersFilter.paid = 'unpaid';
          state.ordersFilter.deposit = 'all';
          state.ordersFilter.page = 1;
          actions.navigate('orders');
        }
      },
      {
        label: 'Done this month',
        value: stats.doneThisMonth || 0,
        tone: (stats.doneThisMonth || 0) > 0 ? 'ok' : '',
        square: true,
        stagger: 'stagger-4',
        onClick: () => {
          state.ordersFilter.stage = 'Done';
          state.ordersFilter.paid = 'all';
          state.ordersFilter.deposit = 'all';
          state.ordersFilter.page = 1;
          actions.navigate('orders');
        }
      },
      {
        label: 'Open tickets',
        value: stats.openTickets || 0,
        tone: (stats.openTickets || 0) > 0 ? 'warn' : 'ok',
        square: false,
        stagger: 'stagger-5',
        onClick: () => {
          state.ticketsFilter.status = 'unread';
          actions.navigate('tickets');
        }
      }
    ];

    const statsGrid = el(
      'div',
      { className: 'stats-grid' },
      statDefs.map((item) =>
        el('div', { className: 'tile-card stat-card ' + item.stagger, onClick: item.onClick }, [
          el('span', {
            className: 'tile-shape ' + (item.square ? 'tile-shape--square' : 'tile-shape--circle')
          }),
          el('div', { className: 'stat-label', text: item.label }),
          el('div', { className: 'stat-value ' + item.tone, text: String(item.value) })
        ])
      )
    );

    const actionItems = buildDashboardActionItems();
    const actionListNode = state.syncing && !state.lastSyncedAt
      ? renderEmptyBox('Synchronizing with Google Sheets...', true)
      : actionItems.length === 0
        ? renderEmptyBox('Everything is clear. No orders need immediate attention.', false)
        : el(
            'div',
            { className: 'action-list' },
            actionItems.map((entry) => {
              const fin = Domain.calculateOrderFinancials(entry.order);
              return el(
                'div',
                {
                  className: 'action-row',
                  onClick: () => openOrderDetailDrawer(entry.order, actions)
                },
                [
                  el('div', null, [
                    el('div', { className: 'toolbar-group' }, [
                      el('span', { className: 'mono', text: entry.order.order }),
                      el('span', { text: entry.order.username || 'Client' }),
                      el('span', { className: 'badge ' + entry.badge, text: entry.label })
                    ]),
                    el('div', {
                      className: 'page-subtitle',
                      text:
                        'Total ' + fin.symbol + fin.total + ' · Deposit ' + fin.symbol + fin.depositAmount +
                        ' · ' + UI.formatDateTime(entry.order.created)
                    })
                  ]),
                  el('button', {
                    className: 'btn btn-sm',
                    type: 'button',
                    text: 'Open',
                    onClick: (ev) => {
                      ev.stopPropagation();
                      openOrderDetailDrawer(entry.order, actions);
                    }
                  })
                ]
              );
            })
          );

    const makeQuickTile = (title, sub, square, onClick) =>
      el('button', { className: 'pay-tile', type: 'button', onClick }, [
        el('span', null, [
          el('span', { className: 'pay-tile-title', text: title }),
          el('span', { className: 'pay-tile-sub', text: sub })
        ]),
        el('span', { className: 'pay-tile-shape' + (square ? ' square' : '') })
      ]);

    const quickStack = el('div', { className: 'quick-actions-list stagger-3' }, [
      makeQuickTile('Create manual order', 'Add a custom project directly to Sheets', true, () =>
        openCreateOrderDrawer(actions)
      ),
      makeQuickTile(
        'Support inbox (' + (stats.openTickets || 0) + ' open)',
        'Read client requests and send replies',
        false,
        () => {
          state.ticketsFilter.status = 'unread';
          actions.navigate('tickets');
        }
      ),
      makeQuickTile('Site content & pricing', 'Edit packages, promos, reviews, and works', true, () =>
        actions.navigate('content')
      ),
      makeQuickTile('Open formis.space ↗', 'Launch live studio website in browser', false, () =>
        UI.openExternalSafe('https://formis.space')
      )
    ]);

    const columns = el('div', { className: 'dashboard-columns' }, [
      el('div', { className: 'card card-hover-line stagger-2' }, [
        el('div', { className: 'section-heading' }, [
          el('span', { text: 'Orders needing action' }),
          el('span', { className: 'badge muted-badge', text: String(actionItems.length) })
        ]),
        actionListNode
      ]),
      quickStack
    ]);

    container.appendChild(header);
    container.appendChild(statsGrid);
    container.appendChild(columns);
  }

  function getFilteredSortedOrders() {
    const f = state.ordersFilter;
    const q = f.query.trim().toLowerCase();

    const filtered = state.orders.filter((order) => {
      if (!Domain.isValidSheetRecord('orders', order)) {
        return false;
      }
      if (f.stage !== 'all' && String(order.stage || '') !== f.stage) {
        return false;
      }
      const isPaid = Domain.toBoolean(order.paid);
      if (f.paid === 'paid' && !isPaid) {
        return false;
      }
      if (f.paid === 'unpaid' && isPaid) {
        return false;
      }
      const isDep = Domain.toBoolean(order['deposit-paid']);
      if (f.deposit === 'paid' && !isDep) {
        return false;
      }
      if (f.deposit === 'unpaid' && isDep) {
        return false;
      }
      if (f.country !== 'all' && String(order.country || '').toUpperCase() !== f.country) {
        return false;
      }
      if (q) {
        const hay = [
          order.order,
          order.username,
          order.amount,
          order.payment,
          order['payment-type'],
          order.country,
          order['download-code'],
          order.cert
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) {
          return false;
        }
      }
      return true;
    });

    const dir = f.sortDir === 'asc' ? 1 : -1;
    filtered.sort((a, b) => {
      const col = f.sortBy;
      if (col === 'usd' || col === 'rub') {
        return ((Number(a[col]) || 0) - (Number(b[col]) || 0)) * dir;
      }
      if (col === 'created') {
        const ma = Date.parse(String(a.created || '')) || 0;
        const mb = Date.parse(String(b.created || '')) || 0;
        return (ma - mb) * dir;
      }
      return String(a[col] || '').localeCompare(String(b[col] || '')) * dir;
    });

    return filtered;
  }

  function collectDistinctCountries() {
    const set = new Set();
    state.orders.forEach((o) => {
      const c = String(o.country || '').trim().toUpperCase();
      if (c) {
        set.add(c);
      }
    });
    return Array.from(set).sort();
  }

  function renderOrdersView(container, actions) {
    UI.clearElement(container);
    const f = state.ordersFilter;

    const header = el('div', { className: 'page-header animate-enter' }, [
      el('div', null, [
        el('div', { className: 'page-kicker', text: 'Ledger · ' + state.orders.length + ' total' }),
        el('h1', { className: 'page-title', text: 'Orders' }),
        el('p', { className: 'page-subtitle', text: 'Manage stages, deposits, balances, certificates, and delivery links' })
      ]),
      el('div', { className: 'header-actions' }, [
        el('button', {
          className: 'btn btn-ghost',
          type: 'button',
          text: 'Reset Filters',
          onClick: () => {
            Object.assign(state.ordersFilter, {
              query: '',
              stage: 'all',
              paid: 'all',
              deposit: 'all',
              country: 'all',
              page: 1
            });
            renderOrdersView(container, actions);
          }
        }),
        el('button', {
          className: 'btn btn-primary',
          type: 'button',
          text: '+ Create Order',
          onClick: () => openCreateOrderDrawer(actions)
        })
      ])
    ]);

    const tableMount = el('div', { className: 'stagger-2' });
    const paginationMount = el('div', { className: 'pagination-bar stagger-3' });

    const refreshTableOnly = () => {
      renderOrdersTableSection(tableMount, paginationMount, actions, refreshTableOnly);
    };

    const searchInput = el('input', {
      className: 'input search-input',
      type: 'search',
      placeholder: 'Search order ID, @client, package, code...',
      value: f.query,
      onInput: (e) => {
        f.query = e.target.value;
        f.page = 1;
        refreshTableOnly();
      }
    });

    const stageSelect = el(
      'select',
      {
        className: 'select-inline',
        onChange: (e) => {
          f.stage = e.target.value;
          f.page = 1;
          refreshTableOnly();
        }
      },
      [
        el('option', { value: 'all', text: 'Stage: All', selected: f.stage === 'all' }),
        ...Domain.ORDER_STAGES.map((st) => el('option', { value: st, text: st, selected: f.stage === st }))
      ]
    );

    const depositSelect = el(
      'select',
      {
        className: 'select-inline',
        onChange: (e) => {
          f.deposit = e.target.value;
          f.page = 1;
          refreshTableOnly();
        }
      },
      [
        el('option', { value: 'all', text: 'Deposit: All', selected: f.deposit === 'all' }),
        el('option', { value: 'paid', text: 'Deposit: Paid', selected: f.deposit === 'paid' }),
        el('option', { value: 'unpaid', text: 'Deposit: Unpaid', selected: f.deposit === 'unpaid' })
      ]
    );

    const paidSelect = el(
      'select',
      {
        className: 'select-inline',
        onChange: (e) => {
          f.paid = e.target.value;
          f.page = 1;
          refreshTableOnly();
        }
      },
      [
        el('option', { value: 'all', text: 'Balance: All', selected: f.paid === 'all' }),
        el('option', { value: 'paid', text: 'Paid in full', selected: f.paid === 'paid' }),
        el('option', { value: 'unpaid', text: 'Unpaid', selected: f.paid === 'unpaid' })
      ]
    );

    const countries = collectDistinctCountries();
    const countrySelect = el(
      'select',
      {
        className: 'select-inline',
        onChange: (e) => {
          f.country = e.target.value;
          f.page = 1;
          refreshTableOnly();
        }
      },
      [
        el('option', { value: 'all', text: 'Country: All', selected: f.country === 'all' }),
        ...countries.map((c) => el('option', { value: c, text: c, selected: f.country === c }))
      ]
    );

    const toolbar = el('div', { className: 'toolbar stagger-1' }, [
      el('div', { className: 'toolbar-group' }, [searchInput]),
      el('div', { className: 'toolbar-group' }, [stageSelect, depositSelect, paidSelect, countrySelect])
    ]);

    container.appendChild(header);
    container.appendChild(toolbar);
    container.appendChild(tableMount);
    container.appendChild(paginationMount);

    refreshTableOnly();
  }

  function renderOrdersTableSection(tableMount, paginationMount, actions, refreshTableOnly) {
    UI.clearElement(tableMount);
    UI.clearElement(paginationMount);

    const f = state.ordersFilter;
    const allFiltered = getFilteredSortedOrders();
    const totalPages = Math.max(1, Math.ceil(allFiltered.length / f.pageSize));
    if (f.page > totalPages) {
      f.page = totalPages;
    }
    const startIdx = (f.page - 1) * f.pageSize;
    const pageRows = allFiltered.slice(startIdx, startIdx + f.pageSize);

    const makeSortableTh = (label, colKey) => {
      const active = f.sortBy === colKey;
      const arrow = active ? (f.sortDir === 'asc' ? ' ↑' : ' ↓') : '';
      return el('th', {
        className: 'sortable',
        text: label + arrow,
        onClick: () => {
          if (f.sortBy === colKey) {
            f.sortDir = f.sortDir === 'asc' ? 'desc' : 'asc';
          } else {
            f.sortBy = colKey;
            f.sortDir = 'desc';
          }
          refreshTableOnly();
        }
      });
    };

    const thead = el('thead', null, [
      el('tr', null, [
        makeSortableTh('Order', 'order'),
        makeSortableTh('Client', 'username'),
        makeSortableTh('Total', 'usd'),
        el('th', { text: 'Dep / Rem' }),
        makeSortableTh('Country', 'country'),
        makeSortableTh('Stage', 'stage'),
        el('th', { text: 'Deposit' }),
        el('th', { text: 'Paid' }),
        makeSortableTh('Created', 'created'),
        el('th', { text: 'Link' })
      ])
    ]);

    const tbody = el(
      'tbody',
      null,
      pageRows.length === 0
        ? [
            el('tr', null, [
              el('td', { colspan: '10' }, [
                renderEmptyBox(
                  state.orders.length === 0
                    ? 'No orders in your sheet yet. Create one or wait for a client submission.'
                    : 'No orders match the selected filters.',
                  false
                )
              ])
            ])
          ]
        : pageRows.map((order) => buildOrderTableRow(order, actions))
    );

    tableMount.appendChild(
      el('div', { className: 'table-wrap' }, [
        el('table', { className: 'data-table' }, [thead, tbody])
      ])
    );

    paginationMount.appendChild(
      el('span', {
        text:
          (allFiltered.length === 0 ? '0' : (startIdx + 1) + '–' + Math.min(startIdx + f.pageSize, allFiltered.length)) +
          ' of ' + allFiltered.length
      })
    );

    paginationMount.appendChild(
      el('div', { className: 'toolbar-group' }, [
        el('button', {
          className: 'btn btn-ghost btn-sm',
          type: 'button',
          text: 'Prev',
          disabled: f.page <= 1,
          onClick: () => {
            f.page--;
            refreshTableOnly();
          }
        }),
        el('span', { text: f.page + ' / ' + totalPages }),
        el('button', {
          className: 'btn btn-ghost btn-sm',
          type: 'button',
          text: 'Next',
          disabled: f.page >= totalPages,
          onClick: () => {
            f.page++;
            refreshTableOnly();
          }
        })
      ])
    );
  }

  function buildOrderTableRow(order, actions) {
    const fin = Domain.calculateOrderFinancials(order);
    const hasDraft = Boolean(UI.getDraft('order:' + order._key));

    const stageDropdown = el(
      'select',
      {
        className: 'select-inline',
        onClick: (ev) => ev.stopPropagation(),
        onChange: async (ev) => {
          const nextStage = ev.target.value;
          if (nextStage === order.stage) {
            return;
          }
          await actions.updateOrderInline(order, {
            stage: { old: order.stage, new: nextStage }
          });
        }
      },
      Domain.ORDER_STAGES.map((st) =>
        el('option', { value: st, text: st, selected: String(order.stage) === st })
      )
    );

    const depositCheckbox = el('input', {
      className: 'checkbox-toggle',
      type: 'checkbox',
      checked: Domain.toBoolean(order['deposit-paid']),
      onClick: async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const nextVal = !Domain.toBoolean(order['deposit-paid']);
        const transition = Domain.computeDepositTransition(order, nextVal);
        const detailText = nextVal
          ? 'Deposit is ' + fin.symbol + fin.depositAmount + ' (' + (fin.isRu ? '50% RUB' : '40% USD') + ' rounded up).' +
            (transition.autoAdvanced ? ' Stage will advance from Received to In progress and notify Telegram.' : '')
          : 'Uncheck deposit-paid status for order ' + order.order + '?';

        const ok = await UI.confirmDialog({
          title: nextVal ? 'Confirm deposit payment' : 'Revert deposit status',
          message: detailText,
          confirmLabel: nextVal ? 'Confirm Deposit' : 'Uncheck'
        });
        if (!ok) {
          return;
        }
        await actions.updateOrderInline(order, {
          'deposit-paid': { old: Domain.toBoolean(order['deposit-paid']), new: nextVal }
        });
      }
    });

    const paidCheckbox = el('input', {
      className: 'checkbox-toggle',
      type: 'checkbox',
      checked: Domain.toBoolean(order.paid),
      onClick: async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const nextVal = !Domain.toBoolean(order.paid);
        const msg = nextVal
          ? 'Confirm full payment for ' + order.order + ' (' + fin.symbol + fin.total + ')? ' +
            (order.stage === 'Done' ? 'Download unlocks immediately.' : 'Download unlocks once stage is Done.')
          : 'Mark order ' + order.order + ' as unpaid? Download will lock.';

        const ok = await UI.confirmDialog({
          title: nextVal ? 'Confirm full payment' : 'Revert payment',
          message: msg,
          confirmLabel: nextVal ? 'Mark Paid' : 'Mark Unpaid'
        });
        if (!ok) {
          return;
        }
        await actions.updateOrderInline(order, {
          paid: { old: Domain.toBoolean(order.paid), new: nextVal }
        });
      }
    });

    const payLink = Domain.buildOrderPayLink(order.order);

    return el(
      'tr',
      {
        className: 'row-clickable',
        onClick: () => openOrderDetailDrawer(order, actions)
      },
      [
        el('td', { 'data-label': 'Order' }, [
          el('div', { className: 'toolbar-group' }, [
            el('span', { className: 'mono', text: order.order }),
            hasDraft ? el('span', { className: 'badge warn', text: 'Draft' }) : null
          ])
        ]),
        el('td', { 'data-label': 'Client', text: order.username || '—' }),
        el('td', { 'data-label': 'Total', className: 'mono', text: '$' + (Number(order.usd) || 0) + ' · ' + (Number(order.rub) || 0) + '₽' }),
        el('td', {
          'data-label': 'Dep / Rem',
          className: 'mono muted',
          text: fin.symbol + fin.depositAmount + ' / ' + fin.symbol + fin.remainingBalance
        }),
        el('td', { 'data-label': 'Country', className: 'mono', text: order.country || '—' }),
        el('td', { 'data-label': 'Stage' }, [stageDropdown]),
        el('td', { 'data-label': 'Deposit' }, [depositCheckbox]),
        el('td', { 'data-label': 'Paid' }, [paidCheckbox]),
        el('td', { 'data-label': 'Created', className: 'muted mono', text: UI.formatDateShort(order.created) }),
        el('td', { 'data-label': 'Pay Link' }, [
          el('button', {
            className: 'btn btn-ghost btn-sm',
            type: 'button',
            text: 'Copy',
            onClick: (ev) => {
              ev.stopPropagation();
              UI.copyToClipboard(payLink, 'Order payment link');
            }
          })
        ])
      ]
    );
  }

  function openOrderDetailDrawer(baselineOrder, actions) {
    const scopeKey = 'order:' + baselineOrder._key;
    let baseline = Object.assign({}, baselineOrder);
    let draft = Object.assign({}, baselineOrder, UI.getDraft(scopeKey) || {});

    const renderDrawerContents = () => {
      const fin = Domain.calculateOrderFinancials(draft);
      const payUrl = Domain.buildOrderPayLink(draft.order);
      const dlUrl = Domain.buildOrderDownloadLink(draft.order, draft['download-code']);
      const certLines = Domain.parseCertificateLines(draft.cert);
      const linearStages = ['Received', 'In progress', 'Review', 'Done'];
      const currentIdx = linearStages.indexOf(draft.stage);

      const persistLocal = () => {
        const diff = Domain.buildDiffChanges('orders', baseline, draft);
        if (Object.keys(diff).length > 0) {
          UI.setDraft(scopeKey, draft);
        } else {
          UI.clearDraft(scopeKey);
        }
      };

      const stepBar = el(
        'div',
        { className: 'stage-steps' },
        linearStages.map((st, idx) => {
          const cls = draft.stage === 'Cancelled'
            ? ''
            : idx < currentIdx
              ? ' done'
              : idx === currentIdx
                ? ' active'
                : '';
          return el(
            'button',
            {
              className: 'stage-step-btn' + cls,
              type: 'button',
              onClick: () => {
                draft.stage = st;
                persistLocal();
                renderDrawerContents();
              }
            },
            [el('span', { text: '0' + (idx + 1) + ' ' + st })]
          );
        })
      );

      const statusHeader = el('div', { className: 'toolbar' }, [
        el('div', { className: 'toolbar-group' }, [
          el('span', { className: 'badge ' + UI.stageBadgeVariant(draft.stage), text: draft.stage }),
          fin.downloadUnlocked
            ? el('span', { className: 'badge ok', text: 'Download Unlocked' })
            : el('span', { className: 'badge muted-badge', text: 'Download Locked' }),
          UI.getDraft(scopeKey) ? el('span', { className: 'badge warn', text: 'Unsaved Draft' }) : null
        ]),
        draft.stage !== 'Cancelled'
          ? el('button', {
              className: 'btn btn-ghost btn-sm',
              type: 'button',
              text: 'Cancel Order',
              onClick: () => {
                draft.stage = 'Cancelled';
                persistLocal();
                renderDrawerContents();
              }
            })
          : null
      ]);

      const receiptLedger = el('div', { className: 'receipt-ledger' }, [
        el('div', { className: 'receipt-row' }, [
          el('span', { className: 'receipt-key', text: 'Total (' + fin.currency + ')' }),
          el('span', { className: 'receipt-val big', text: fin.symbol + fin.total })
        ]),
        el('div', { className: 'receipt-row' }, [
          el('span', { className: 'receipt-key', text: 'Deposit (' + Math.round(fin.depositRate * 100) + '% rounded up)' }),
          el('span', { className: 'receipt-val', text: fin.symbol + fin.depositAmount })
        ]),
        el('div', { className: 'receipt-row' }, [
          el('span', { className: 'receipt-key', text: 'Remaining balance' }),
          el('span', { className: 'receipt-val', text: fin.symbol + fin.remainingBalance })
        ]),
        el('div', { className: 'receipt-row' }, [
          el('span', { className: 'receipt-key', text: 'Created' }),
          el('span', { className: 'receipt-val muted', text: UI.formatDateTime(draft.created) })
        ])
      ]);

      const linksBox = el('div', { className: 'panel-box' }, [
        el('div', { className: 'field-label', text: 'Payment & Download Links' }),
        el('div', { className: 'detail-copy-row' }, [
          el('div', { className: 'detail-copy-val', text: payUrl }),
          el('button', {
            className: 'detail-copy-btn',
            type: 'button',
            text: 'Copy',
            onClick: () => UI.copyToClipboard(payUrl, 'Payment link')
          }),
          el('button', {
            className: 'detail-copy-btn',
            type: 'button',
            text: 'Open ↗',
            onClick: () => UI.openExternalSafe(payUrl)
          })
        ]),
        el('div', { className: 'detail-copy-row' }, [
          el('div', {
            className: 'detail-copy-val',
            text: dlUrl || 'Generate a download code to build delivery URL'
          }),
          el('button', {
            className: 'detail-copy-btn',
            type: 'button',
            text: 'Generate',
            onClick: () => {
              draft['download-code'] = UI.generateRandomCode(10);
              persistLocal();
              renderDrawerContents();
            }
          }),
          el('button', {
            className: 'detail-copy-btn',
            type: 'button',
            disabled: !dlUrl,
            text: 'Copy',
            onClick: () => UI.copyToClipboard(dlUrl, 'Download link')
          })
        ])
      ]);

      const bindInput = (col, inputEl) => {
        inputEl.addEventListener('input', () => {
          draft[col] = inputEl.type === 'checkbox' ? inputEl.checked : inputEl.value;
          persistLocal();
        });
        return inputEl;
      };

      const formFields = el('div', { className: 'form-stack' }, [
        el('div', { className: 'field-row-2' }, [
          el('div', { className: 'field' }, [
            el('label', { className: 'field-label', text: 'Client Username' }),
            bindInput('username', el('input', { className: 'input', type: 'text', value: draft.username || '' }))
          ]),
          el('div', { className: 'field' }, [
            el('label', { className: 'field-label', text: 'Package / Amount' }),
            bindInput('amount', el('input', { className: 'input', type: 'text', value: draft.amount || '' }))
          ])
        ]),
        el('div', { className: 'field-row-3' }, [
          el('div', { className: 'field' }, [
            el('label', { className: 'field-label', text: 'USD' }),
            bindInput('usd', el('input', {
              className: 'input mono',
              type: 'number',
              step: 'any',
              value: draft.usd,
              onChange: () => renderDrawerContents()
            }))
          ]),
          el('div', { className: 'field' }, [
            el('label', { className: 'field-label', text: 'RUB' }),
            bindInput('rub', el('input', {
              className: 'input mono',
              type: 'number',
              step: 'any',
              value: draft.rub,
              onChange: () => renderDrawerContents()
            }))
          ]),
          el('div', { className: 'field' }, [
            el('label', { className: 'field-label', text: 'Country' }),
            bindInput('country', el('input', {
              className: 'input mono',
              type: 'text',
              maxlength: '3',
              value: draft.country || '',
              onChange: () => renderDrawerContents()
            }))
          ])
        ]),
        el('div', { className: 'field-row-3' }, [
          el('div', { className: 'field' }, [
            el('label', { className: 'field-label', text: 'Stage' }),
            el(
              'select',
              {
                className: 'select',
                onChange: (e) => {
                  draft.stage = e.target.value;
                  persistLocal();
                  renderDrawerContents();
                }
              },
              Domain.ORDER_STAGES.map((st) => el('option', { value: st, text: st, selected: draft.stage === st }))
            )
          ]),
          el('div', { className: 'field' }, [
            el('label', { className: 'field-label', text: 'Payment Method' }),
            bindInput('payment', el('input', { className: 'input', type: 'text', value: draft.payment || '' }))
          ]),
          el('div', { className: 'field' }, [
            el('label', { className: 'field-label', text: 'Payment Type' }),
            bindInput('payment-type', el('input', { className: 'input', type: 'text', value: draft['payment-type'] || '' }))
          ])
        ]),
        el('div', { className: 'field-row-2' }, [
          el('label', { className: 'panel-box inline-check-row' }, [
            el('input', {
              className: 'checkbox-toggle',
              type: 'checkbox',
              checked: Domain.toBoolean(draft['deposit-paid']),
              onChange: (e) => {
                const next = e.target.checked;
                const tr = Domain.computeDepositTransition(draft, next);
                draft['deposit-paid'] = next;
                if (tr.autoAdvanced) {
                  draft.stage = tr.nextStage;
                }
                persistLocal();
                renderDrawerContents();
              }
            }),
            el('span', { text: 'Deposit paid' })
          ]),
          el('label', { className: 'panel-box inline-check-row' }, [
            el('input', {
              className: 'checkbox-toggle',
              type: 'checkbox',
              checked: Domain.toBoolean(draft.paid),
              onChange: (e) => {
                draft.paid = e.target.checked;
                persistLocal();
                renderDrawerContents();
              }
            }),
            el('span', { text: 'Paid in full' })
          ])
        ]),
        el('div', { className: 'field-row-2' }, [
          el('div', { className: 'field' }, [
            el('label', { className: 'field-label', text: 'Download Code' }),
            bindInput('download-code', el('input', { className: 'input mono', type: 'text', value: draft['download-code'] || '' }))
          ]),
          el('div', { className: 'field' }, [
            el('label', { className: 'field-label', text: 'Reminded' }),
            bindInput('reminded', el('input', { className: 'input mono', type: 'text', value: draft.reminded || '' }))
          ])
        ])
      ]);

      const newCertInput = el('input', {
        className: 'input mono',
        type: 'text',
        placeholder: 'Add certificate / credential line...'
      });

      const certPanel = el('div', { className: 'panel-box' }, [
        el('div', { className: 'field-label', text: 'Certificates (' + certLines.length + ')' }),
        certLines.length > 0
          ? el(
              'div',
              { className: 'cert-list' },
              certLines.map((line, idx) =>
                el('div', { className: 'cert-item' }, [
                  el('span', { className: 'cert-item-text', text: line }),
                  el('div', { className: 'toolbar-group' }, [
                    el('button', {
                      className: 'btn btn-ghost btn-sm',
                      type: 'button',
                      text: 'Copy',
                      onClick: () => UI.copyToClipboard(line, 'Certificate line')
                    }),
                    el('button', {
                      className: 'btn btn-danger btn-sm',
                      type: 'button',
                      text: '×',
                      onClick: () => {
                        draft.cert = certLines.filter((_, i) => i !== idx).join('\n');
                        persistLocal();
                        renderDrawerContents();
                      }
                    })
                  ])
                ])
              )
            )
          : el('div', { className: 'muted', text: 'No certificate lines attached.' }),
        el('div', { className: 'toolbar-group' }, [
          newCertInput,
          el('button', {
            className: 'btn btn-sm',
            type: 'button',
            text: '+ Add',
            onClick: () => {
              const v = newCertInput.value.trim();
              if (!v) {
                return;
              }
              draft.cert = certLines.concat([v]).join('\n');
              persistLocal();
              renderDrawerContents();
            }
          })
        ]),
        el('textarea', {
          className: 'textarea mono',
          placeholder: 'Multiline certificate value...',
          value: draft.cert || '',
          onChange: (e) => {
            draft.cert = e.target.value;
            persistLocal();
            renderDrawerContents();
          },
          onInput: (e) => {
            draft.cert = e.target.value;
            persistLocal();
          }
        })
      ]);

      let selectedTemplate = draft.stage === 'Done' && Domain.toBoolean(draft.paid)
        ? 'delivery_ready'
        : draft.stage === 'Done'
          ? 'final_payment'
          : draft.stage === 'Review'
            ? 'in_review'
            : 'deposit_request';

      const messageArea = el('textarea', {
        className: 'textarea',
        value: Domain.buildClientMessage(draft, selectedTemplate)
      });

      const templateSelect = el(
        'select',
        {
          className: 'select',
          onChange: (e) => {
            selectedTemplate = e.target.value;
            messageArea.value = Domain.buildClientMessage(draft, selectedTemplate);
          }
        },
        [
          el('option', { value: 'deposit_request', text: 'Deposit Request', selected: selectedTemplate === 'deposit_request' }),
          el('option', { value: 'deposit_reminder', text: '2-Day Deposit Reminder', selected: selectedTemplate === 'deposit_reminder' }),
          el('option', { value: 'in_review', text: 'Preview Ready for Review', selected: selectedTemplate === 'in_review' }),
          el('option', { value: 'final_payment', text: 'Final Balance Due', selected: selectedTemplate === 'final_payment' }),
          el('option', { value: 'delivery_ready', text: 'Delivery & Download Link', selected: selectedTemplate === 'delivery_ready' })
        ]
      );

      const cleanHandle = String(draft.username || '').trim().replace(/^@/, '');

      const clientMsgPanel = el('div', { className: 'panel-box' }, [
        el('div', { className: 'field-label', text: 'Client Telegram Message' }),
        templateSelect,
        messageArea,
        el('div', { className: 'toolbar-group' }, [
          el('button', {
            className: 'btn btn-sm',
            type: 'button',
            text: 'Copy Message',
            onClick: () => UI.copyToClipboard(messageArea.value, 'Telegram message')
          }),
          /^[A-Za-z0-9_]{4,32}$/.test(cleanHandle)
            ? el('button', {
                className: 'btn btn-ghost btn-sm',
                type: 'button',
                text: 'Open @' + cleanHandle + ' ↗',
                onClick: () => UI.openExternalSafe('https://t.me/' + cleanHandle)
              })
            : null
        ])
      ]);

      const saveOrderChanges = async () => {
        const check = Domain.validateTableRow('orders', draft);
        if (!check.valid) {
          UI.showToast(check.errors[0], 'error');
          return;
        }
        const changes = Domain.buildDiffChanges('orders', baseline, draft);
        if (Object.keys(changes).length === 0) {
          UI.showToast('No unsaved changes.', 'muted-badge');
          return;
        }
        const result = await actions.saveOrderDrawer(baseline._key, changes, saveOrderChanges);
        if (result && result.ok && result.row) {
          UI.clearDraft(scopeKey);
          baseline = Object.assign({}, result.row);
          draft = Object.assign({}, result.row);
          renderDrawerContents();
        } else if (result && result.errorCode === 'CONFLICT') {
          UI.showConflictModal(result, (serverRow) => {
            if (serverRow) {
              UI.clearDraft(scopeKey);
              actions.replaceLocalOrder(serverRow);
              baseline = Object.assign({}, serverRow);
              draft = Object.assign({}, serverRow);
              renderDrawerContents();
              UI.showToast('Reloaded latest order state from Google Sheets.', 'ok');
            }
          });
        }
      };

      UI.openDrawer({
        id: scopeKey,
        title: 'Order ' + draft.order,
        subtitle: draft.username || 'Client order details',
        bodyNodes: [stepBar, statusHeader, receiptLedger, linksBox, formFields, certPanel, clientMsgPanel],
        footerNodes: [
          el('div', { className: 'toolbar-group' }, [
            el('button', {
              className: 'btn btn-danger btn-sm',
              type: 'button',
              text: 'Delete',
              onClick: async () => {
                const ok = await UI.confirmDialog({
                  title: 'Delete order ' + baseline.order,
                  message: 'Permanently delete this order row from Google Sheets?',
                  confirmLabel: 'Delete Order',
                  danger: true
                });
                if (ok) {
                  await actions.deleteOrder(baseline._key);
                  UI.clearDraft(scopeKey);
                  UI.closeDrawer();
                }
              }
            }),
            el('button', {
              className: 'btn btn-ghost btn-sm',
              type: 'button',
              text: 'Reset',
              onClick: () => {
                UI.clearDraft(scopeKey);
                draft = Object.assign({}, baseline);
                renderDrawerContents();
              }
            })
          ]),
          el('button', {
            className: 'btn btn-primary',
            type: 'button',
            text: 'Save Changes',
            onClick: saveOrderChanges
          })
        ]
      });
    };

    renderDrawerContents();
  }

  function openCreateOrderDrawer(actions) {
    const scopeKey = 'order:__create__';
    const draft = Object.assign(
      {
        order: '',
        username: '',
        amount: '',
        usd: 0,
        rub: 0,
        country: 'US',
        payment: '',
        'payment-type': '',
        stage: 'Received',
        'deposit-paid': false,
        paid: false,
        cert: '',
        'download-code': ''
      },
      UI.getDraft(scopeKey) || {}
    );

    const renderCreate = () => {
      const fin = Domain.calculateOrderFinancials(draft);
      const saveLocal = () => UI.setDraft(scopeKey, draft);

      const bind = (col, node) => {
        node.addEventListener('input', () => {
          draft[col] = node.type === 'checkbox' ? node.checked : node.value;
          saveLocal();
        });
        return node;
      };

      const submitCreate = async () => {
        const check = Domain.validateTableRow('orders', draft);
        if (!check.valid) {
          UI.showToast(check.errors[0], 'error');
          return;
        }
        const normalized = {};
        Domain.TABLE_SCHEMAS.orders.columns.forEach((col) => {
          if (draft[col] !== undefined) {
            normalized[col] = Domain.normalizeFieldValue('orders', col, draft[col]);
          }
        });
        const res = await actions.createManualOrder(normalized, submitCreate);
        if (res && res.ok) {
          UI.clearDraft(scopeKey);
          UI.closeDrawer();
        }
      };

      UI.openDrawer({
        id: scopeKey,
        title: 'New manual order',
        subtitle: 'Writes directly to the first free row in Orders',
        bodyNodes: [
          el('div', { className: 'kv-grid' }, [
            el('div', { className: 'kv-item' }, [
              el('div', { className: 'kv-label', text: 'Deposit' }),
              el('div', { className: 'kv-value', text: fin.symbol + fin.depositAmount })
            ]),
            el('div', { className: 'kv-item' }, [
              el('div', { className: 'kv-label', text: 'Balance' }),
              el('div', { className: 'kv-value', text: fin.symbol + fin.postDepositBalance })
            ]),
            el('div', { className: 'kv-item' }, [
              el('div', { className: 'kv-label', text: 'Rule' }),
              el('div', { className: 'kv-value', text: fin.isRu ? '50% RUB' : '40% USD' })
            ])
          ]),
          el('div', { className: 'form-stack' }, [
            el('div', { className: 'field-row-2' }, [
              el('div', { className: 'field' }, [
                el('label', { className: 'field-label', text: 'Order ID (auto if blank)' }),
                bind('order', el('input', { className: 'input mono', type: 'text', placeholder: 'FM-XXXXXX', value: draft.order }))
              ]),
              el('div', { className: 'field' }, [
                el('label', { className: 'field-label', text: 'Client Username' }),
                bind('username', el('input', { className: 'input', type: 'text', placeholder: '@username', value: draft.username }))
              ])
            ]),
            el('div', { className: 'field' }, [
              el('label', { className: 'field-label', text: 'Project / Package' }),
              bind('amount', el('input', { className: 'input', type: 'text', placeholder: 'Landing page', value: draft.amount }))
            ]),
            el('div', { className: 'field-row-3' }, [
              el('div', { className: 'field' }, [
                el('label', { className: 'field-label', text: 'USD' }),
                bind('usd', el('input', {
                  className: 'input mono',
                  type: 'number',
                  step: 'any',
                  value: draft.usd,
                  onChange: () => renderCreate()
                }))
              ]),
              el('div', { className: 'field' }, [
                el('label', { className: 'field-label', text: 'RUB' }),
                bind('rub', el('input', {
                  className: 'input mono',
                  type: 'number',
                  step: 'any',
                  value: draft.rub,
                  onChange: () => renderCreate()
                }))
              ]),
              el('div', { className: 'field' }, [
                el('label', { className: 'field-label', text: 'Country' }),
                bind('country', el('input', {
                  className: 'input mono',
                  type: 'text',
                  maxlength: '3',
                  value: draft.country,
                  onChange: () => renderCreate()
                }))
              ])
            ]),
            el('div', { className: 'field-row-2' }, [
              el('div', { className: 'field' }, [
                el('label', { className: 'field-label', text: 'Payment Method' }),
                bind('payment', el('input', { className: 'input', type: 'text', value: draft.payment }))
              ]),
              el('div', { className: 'field' }, [
                el('label', { className: 'field-label', text: 'Payment Type' }),
                bind('payment-type', el('input', { className: 'input', type: 'text', value: draft['payment-type'] }))
              ])
            ]),
            el('div', { className: 'field' }, [
              el('label', { className: 'field-label', text: 'Certificates / Notes' }),
              bind('cert', el('textarea', { className: 'textarea mono', value: draft.cert }))
            ])
          ])
        ],
        footerNodes: [
          el('button', {
            className: 'btn btn-ghost',
            type: 'button',
            text: 'Discard',
            onClick: () => {
              UI.clearDraft(scopeKey);
              UI.closeDrawer();
            }
          }),
          el('button', {
            className: 'btn btn-primary',
            type: 'button',
            text: 'Create Order',
            onClick: submitCreate
          })
        ]
      });
    };

    renderCreate();
  }

  root.FormisOrdersViews = {
    renderDashboardView,
    renderOrdersView,
    openOrderDetailDrawer,
    openCreateOrderDrawer
  };
})(window);

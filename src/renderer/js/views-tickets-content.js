(function (root) {
  'use strict';

  const UI = root.FormisUI;
  const Domain = root.FormisDomain;
  const { el, state } = UI;

  const TICKET_TEMPLATES = [
    {
      label: 'Acknowledge',
      body: 'Hello! We received your request and our team is reviewing it now. We will follow up shortly.'
    },
    {
      label: 'Payment Check',
      body: 'Thank you for reaching out. Please share your order ID or payment receipt reference so we can verify it immediately.'
    },
    {
      label: 'Download Help',
      body: 'Downloads unlock automatically once your order stage is Done and the full balance is marked Paid. Let us know if you need your link re-sent.'
    },
    {
      label: 'Certificate Note',
      body: 'Your updated certificate details have been attached to your order record. Please refresh your order page and test again.'
    },
    {
      label: 'Resolved',
      body: 'This issue has been resolved on our side. Please let us know if everything works smoothly now!'
    }
  ];

  const CONTENT_TABS = ['pricing', 'methods', 'promos', 'reviews', 'works', 'guides'];

  function getFilteredTickets() {
    const tf = state.ticketsFilter;
    const q = tf.query.trim().toLowerCase();

    const list = state.tickets.filter((t) => {
      const answered = Boolean(String(t.reply || '').trim());
      if (tf.status === 'unread' && answered) {
        return false;
      }
      if (tf.status === 'answered' && !answered) {
        return false;
      }
      if (q) {
        const hay = [t.ticket, t.type, t.message, t.reply].join(' ').toLowerCase();
        if (!hay.includes(q)) {
          return false;
        }
      }
      return true;
    });

    list.sort((a, b) => {
      const aOpen = !String(a.reply || '').trim() ? 0 : 1;
      const bOpen = !String(b.reply || '').trim() ? 0 : 1;
      if (aOpen !== bOpen) {
        return aOpen - bOpen;
      }
      const ma = Date.parse(String(a.created || '')) || 0;
      const mb = Date.parse(String(b.created || '')) || 0;
      return mb - ma;
    });

    return list;
  }

  function renderTicketsView(container, actions) {
    UI.clearElement(container);
    const tf = state.ticketsFilter;

    const header = el('div', { className: 'page-header animate-enter' }, [
      el('div', null, [
        el('div', { className: 'page-kicker', text: 'Support · ' + state.tickets.length + ' total' }),
        el('h1', { className: 'page-title', text: 'Tickets' }),
        el('p', { className: 'page-subtitle', text: 'Client inquiries from formis.space with conflict-safe replies' })
      ]),
      el('div', { className: 'header-actions' }, [
        el('button', {
          className: 'btn',
          type: 'button',
          text: 'Refresh Tickets',
          onClick: () => actions.reloadTickets()
        })
      ])
    ]);

    const bodyMount = el('div', { className: 'tickets-layout animate-enter' });

    const refreshTicketsArea = () => {
      renderTicketsWorkspace(bodyMount, actions, refreshTicketsArea);
    };

    const statusTabs = el(
      'div',
      { className: 'tabs-row' },
      [
        { id: 'all', label: 'All' },
        { id: 'unread', label: 'Unread' },
        { id: 'answered', label: 'Answered' }
      ].map((tab) =>
        el('button', {
          className: 'tab-pill' + (tf.status === tab.id ? ' active' : ''),
          type: 'button',
          text: tab.label,
          onClick: () => {
            tf.status = tab.id;
            renderTicketsView(container, actions);
          }
        })
      )
    );

    const searchBox = el('input', {
      className: 'input search-input',
      type: 'search',
      placeholder: 'Search ticket ID, type, or message...',
      value: tf.query,
      onInput: (e) => {
        tf.query = e.target.value;
        refreshTicketsArea();
      }
    });

    const toolbar = el('div', { className: 'toolbar animate-enter' }, [statusTabs, searchBox]);

    container.appendChild(header);
    container.appendChild(toolbar);
    container.appendChild(bodyMount);

    refreshTicketsArea();
  }

  function renderTicketsWorkspace(bodyMount, actions, refreshTicketsArea) {
    UI.clearElement(bodyMount);
    const filtered = getFilteredTickets();
    const tf = state.ticketsFilter;

    if (!tf.selectedKey && filtered.length > 0) {
      tf.selectedKey = filtered[0]._key;
    }

    const selected =
      state.tickets.find((t) => t._key === tf.selectedKey) ||
      filtered[0] ||
      null;

    if (selected) {
      tf.selectedKey = selected._key;
    }

    const listColumn = el(
      'div',
      { className: 'ticket-list' },
      filtered.length === 0
        ? [el('div', { className: 'card empty-state', text: 'No tickets match this filter.' })]
        : filtered.map((ticket) => {
            const answered = Boolean(String(ticket.reply || '').trim());
            const hasDraft = Boolean(UI.getDraft('ticket:' + ticket._key));
            return el(
              'div',
              {
                className: 'ticket-item' + (selected && selected._key === ticket._key ? ' active' : ''),
                onClick: () => {
                  tf.selectedKey = ticket._key;
                  refreshTicketsArea();
                }
              },
              [
                el('div', { className: 'toolbar' }, [
                  el('div', { className: 'toolbar-group' }, [
                    el('span', { className: 'mono', text: ticket.ticket }),
                    ticket.type ? el('span', { className: 'badge muted-badge', text: ticket.type }) : null
                  ]),
                  el('div', { className: 'toolbar-group' }, [
                    hasDraft ? el('span', { className: 'badge warn', text: 'Draft' }) : null,
                    el('span', {
                      className: 'badge ' + (answered ? 'ok' : 'warn'),
                      text: answered ? 'Answered' : 'Unread'
                    })
                  ])
                ]),
                el('div', { className: 'ticket-snippet', text: ticket.message || 'Empty message' }),
                el('div', { className: 'page-subtitle', text: UI.formatDateTime(ticket.created) })
              ]
            );
          })
    );

    const detailColumn = selected
      ? buildTicketConversationCard(selected, actions, refreshTicketsArea)
      : el('div', { className: 'card empty-state', text: 'Select a ticket from the inbox to read and reply.' });

    bodyMount.appendChild(listColumn);
    bodyMount.appendChild(detailColumn);
  }

  function buildTicketConversationCard(ticket, actions, refreshTicketsArea) {
    const scopeKey = 'ticket:' + ticket._key;
    const savedDraft = UI.getDraft(scopeKey);
    const baselineReply = String(ticket.reply || '');
    const initialReply = savedDraft !== null ? String(savedDraft.reply || '') : baselineReply;
    const answered = Boolean(baselineReply.trim());

    const replyInput = el('textarea', {
      className: 'textarea textarea-lg',
      placeholder: 'Write your response to the client...',
      value: initialReply,
      onInput: (e) => {
        if (e.target.value !== baselineReply) {
          UI.setDraft(scopeKey, { reply: e.target.value });
        } else {
          UI.clearDraft(scopeKey);
        }
      }
    });

    const submitReply = async () => {
      const nextReply = replyInput.value.replace(/\r\n/g, '\n').trim();
      if (nextReply === baselineReply.replace(/\r\n/g, '\n').trim()) {
        UI.showToast('Reply matches the saved cell value.', 'muted-badge');
        return;
      }
      const res = await actions.saveTicketReply(
        ticket._key,
        { reply: { old: ticket.reply || '', new: nextReply } },
        submitReply
      );
      if (res && res.ok && res.row) {
        UI.clearDraft(scopeKey);
        refreshTicketsArea();
      } else if (res && res.errorCode === 'CONFLICT') {
        UI.showConflictModal(res, (serverRow) => {
          if (serverRow) {
            UI.clearDraft(scopeKey);
            actions.replaceLocalTicket(serverRow);
            refreshTicketsArea();
            UI.showToast('Reloaded latest ticket reply from sheet.', 'ok');
          }
        });
      }
    };

    return el('div', { className: 'card card-hover-line form-stack' }, [
      el('div', { className: 'toolbar' }, [
        el('div', { className: 'toolbar-group' }, [
          el('h3', { className: 'mono', text: 'Ticket ' + ticket.ticket }),
          ticket.type ? el('span', { className: 'badge muted-badge', text: ticket.type }) : null,
          el('span', { className: 'badge ' + (answered ? 'ok' : 'warn'), text: answered ? 'Answered' : 'Unread' })
        ]),
        el('span', { className: 'muted mono', text: UI.formatDateTime(ticket.created) })
      ]),
      el('div', { className: 'field' }, [
        el('div', { className: 'field-label', text: 'Client Message' }),
        el('div', { className: 'message-bubble selectable', text: ticket.message || '—' })
      ]),
      answered
        ? el('div', { className: 'field' }, [
            el('div', { className: 'field-label', text: 'Current Saved Reply' }),
            el('div', { className: 'message-bubble admin-reply selectable', text: baselineReply })
          ])
        : null,
      el('div', { className: 'field' }, [
        el('div', { className: 'field-label', text: 'Quick Reply Templates' }),
        el(
          'div',
          { className: 'template-chips' },
          TICKET_TEMPLATES.map((tpl) =>
            el('button', {
              className: 'chip-btn',
              type: 'button',
              text: tpl.label,
              onClick: () => {
                replyInput.value = tpl.body;
                UI.setDraft(scopeKey, { reply: tpl.body });
              }
            })
          )
        )
      ]),
      el('div', { className: 'field' }, [
        el('label', { className: 'field-label', text: 'Reply Cell Editor' }),
        replyInput
      ]),
      el('div', { className: 'toolbar' }, [
        el('button', {
          className: 'btn btn-ghost btn-sm',
          type: 'button',
          text: 'Revert to Saved',
          onClick: () => {
            UI.clearDraft(scopeKey);
            replyInput.value = baselineReply;
          }
        }),
        el('button', {
          className: 'btn btn-primary',
          type: 'button',
          text: answered ? 'Update Reply' : 'Send Reply',
          onClick: submitReply
        })
      ])
    ]);
  }

  function renderContentView(container, actions) {
    UI.clearElement(container);
    const cs = state.contentState;
    const activeTable = cs.activeTable;
    const schema = Domain.TABLE_SCHEMAS[activeTable];

    if (!state.contentLoaded[activeTable]) {
      actions.loadContentTable(activeTable);
    }

    const header = el('div', { className: 'page-header animate-enter' }, [
      el('div', null, [
        el('div', { className: 'page-kicker', text: 'Public Sheets · formis.space' }),
        el('h1', { className: 'page-title', text: 'Content' }),
        el('p', { className: 'page-subtitle', text: 'Manage Pricing, Methods, Promos, Reviews, Works, and Guides' })
      ]),
      el('div', { className: 'header-actions' }, [
        el('button', {
          className: 'btn',
          type: 'button',
          text: 'Reload ' + schema.label,
          onClick: () => actions.loadContentTable(activeTable, true)
        }),
        el('button', {
          className: 'btn btn-primary',
          type: 'button',
          text: '+ Add ' + schema.label + ' Row',
          onClick: () => openContentRowDrawer(activeTable, null, actions)
        })
      ])
    ]);

    const tabPills = el(
      'div',
      { className: 'tabs-row' },
      CONTENT_TABS.map((tbl) =>
        el('button', {
          className: 'tab-pill' + (activeTable === tbl ? ' active' : ''),
          type: 'button',
          text: Domain.TABLE_SCHEMAS[tbl].label,
          onClick: () => {
            cs.activeTable = tbl;
            cs.query = '';
            renderContentView(container, actions);
          }
        })
      )
    );

    const gridMount = el('div', { className: 'animate-enter' });

    const refreshGridOnly = () => {
      renderContentGrid(gridMount, activeTable, actions);
    };

    const searchBox = el('input', {
      className: 'input search-input',
      type: 'search',
      placeholder: 'Filter ' + schema.label.toLowerCase() + ' rows...',
      value: cs.query,
      onInput: (e) => {
        cs.query = e.target.value;
        refreshGridOnly();
      }
    });

    const toolbar = el('div', { className: 'toolbar animate-enter' }, [tabPills, searchBox]);

    container.appendChild(header);
    container.appendChild(toolbar);
    container.appendChild(gridMount);

    refreshGridOnly();
  }

  function renderContentGrid(gridMount, tableName, actions) {
    UI.clearElement(gridMount);
    const schema = Domain.TABLE_SCHEMAS[tableName];
    const rows = state.contentRows[tableName] || [];
    const q = state.contentState.query.trim().toLowerCase();

    const filtered = rows.filter((row) => {
      if (!q) {
        return true;
      }
      return schema.columns.some((col) => String(row[col] || '').toLowerCase().includes(q));
    });

    const thead = el('thead', null, [
      el('tr', null, [
        ...schema.columns.map((col) => el('th', { text: col })),
        el('th', { text: 'Actions' })
      ])
    ]);

    const tbody = el(
      'tbody',
      null,
      filtered.length === 0
        ? [
            el('tr', null, [
              el('td', {
                colspan: String(schema.columns.length + 1),
                className: 'empty-state',
                text: state.contentLoaded[tableName]
                  ? 'No rows in ' + schema.label + '.'
                  : 'Loading ' + schema.label + ' from Google Sheets...'
              })
            ])
          ]
        : filtered.map((row) => {
            const isMonoCol = (col) =>
              schema.numbers.includes(col) || schema.uppercase.includes(col) || col === 'link';
            return el(
              'tr',
              {
                className: 'row-clickable',
                onClick: () => openContentRowDrawer(tableName, row, actions)
              },
              [
                ...schema.columns.map((col) => {
                  const textVal = String(row[col] === undefined || row[col] === null ? '' : row[col]);
                  const singleLine = textVal.replace(/\s*\n\s*/g, ' ↵ ');
                  return el('td', {
                    'data-label': col,
                    className: 'truncate-cell' + (isMonoCol(col) ? ' mono' : ''),
                    title: textVal,
                    text: singleLine || '—'
                  });
                }),
                el('td', { 'data-label': 'Actions' }, [
                  el('div', { className: 'toolbar-group' }, [
                    el('button', {
                      className: 'btn btn-sm',
                      type: 'button',
                      text: 'Edit',
                      onClick: (ev) => {
                        ev.stopPropagation();
                        openContentRowDrawer(tableName, row, actions);
                      }
                    }),
                    el('button', {
                      className: 'btn btn-danger btn-sm',
                      type: 'button',
                      text: 'Delete',
                      onClick: async (ev) => {
                        ev.stopPropagation();
                        const ok = await UI.confirmDialog({
                          title: 'Delete ' + schema.label + ' Row',
                          message: 'Delete row with key "' + row._key + '" permanently from Google Sheets?',
                          confirmLabel: 'Delete Row',
                          danger: true
                        });
                        if (ok) {
                          await actions.deleteContentRow(tableName, row._key);
                        }
                      }
                    })
                  ])
                ])
              ]
            );
          })
    );

    gridMount.appendChild(
      el('div', { className: 'table-wrap' }, [
        el('table', { className: 'data-table' }, [thead, tbody])
      ])
    );
  }

  function openContentRowDrawer(tableName, existingRow, actions) {
    const schema = Domain.TABLE_SCHEMAS[tableName];
    const isCreate = !existingRow;
    const scopeKey = isCreate
      ? 'content:' + tableName + ':__new__'
      : 'content:' + tableName + ':' + existingRow._key;

    let baseline = existingRow ? Object.assign({}, existingRow) : null;
    const emptySeed = {};
    schema.columns.forEach((c) => {
      emptySeed[c] = schema.numbers.includes(c) ? 0 : '';
    });
    let draft = Object.assign({}, emptySeed, baseline || {}, UI.getDraft(scopeKey) || {});

    const renderForm = () => {
      const saveDraftState = () => {
        if (isCreate) {
          UI.setDraft(scopeKey, draft);
        } else {
          const diff = Domain.buildDiffChanges(tableName, baseline, draft);
          if (Object.keys(diff).length > 0) {
            UI.setDraft(scopeKey, draft);
          } else {
            UI.clearDraft(scopeKey);
          }
        }
      };

      const fieldNodes = schema.columns.map((col) => {
        const isNumber = schema.numbers.includes(col);
        const isMultiline = schema.multiline.includes(col);
        const isUpper = schema.uppercase.includes(col);
        const isKey = schema.keyColumns.includes(col);

        const labelHint = [
          isKey ? 'Key' : '',
          isNumber ? 'Number' : '',
          isUpper ? 'Uppercase' : '',
          isMultiline ? 'Multiline' : ''
        ].filter(Boolean).join(' · ');

        let control;
        if (isMultiline) {
          control = el('textarea', {
            className: 'textarea textarea-lg' + (col === 'steps' ? ' mono' : ''),
            value: draft[col] || '',
            onInput: (e) => {
              draft[col] = e.target.value;
              saveDraftState();
            }
          });
        } else {
          control = el('input', {
            className: 'input' + (isNumber || isUpper || col === 'link' ? ' mono' : ''),
            type: isNumber ? 'number' : 'text',
            step: isNumber ? 'any' : undefined,
            value: draft[col],
            onInput: (e) => {
              draft[col] = e.target.value;
              saveDraftState();
            }
          });
        }

        return el('div', { className: 'field' }, [
          el('label', { className: 'field-label' }, [
            el('span', { text: col }),
            labelHint ? el('span', { className: 'mono muted', text: labelHint }) : null
          ]),
          control
        ]);
      });

      const saveRow = async () => {
        const normalizedDraft = {};
        schema.columns.forEach((col) => {
          normalizedDraft[col] = Domain.normalizeFieldValue(tableName, col, draft[col]);
        });

        const check = Domain.validateTableRow(tableName, normalizedDraft);
        if (!check.valid) {
          UI.showToast(check.errors[0], 'error');
          return;
        }

        if (isCreate) {
          const res = await actions.insertContentRow(tableName, normalizedDraft, saveRow);
          if (res && res.ok) {
            UI.clearDraft(scopeKey);
            UI.closeDrawer();
          }
          return;
        }

        const changes = Domain.buildDiffChanges(tableName, baseline, normalizedDraft);
        if (Object.keys(changes).length === 0) {
          UI.showToast('No changes to save.', 'muted-badge');
          return;
        }

        const res = await actions.updateContentRow(tableName, baseline._key, changes, saveRow);
        if (res && res.ok && res.row) {
          UI.clearDraft(scopeKey);
          UI.closeDrawer();
        } else if (res && res.errorCode === 'CONFLICT') {
          UI.showConflictModal(res, (serverRow) => {
            if (serverRow) {
              UI.clearDraft(scopeKey);
              actions.replaceLocalContentRow(tableName, baseline._key, serverRow);
              baseline = Object.assign({}, serverRow);
              draft = Object.assign({}, serverRow);
              renderForm();
              UI.showToast('Reloaded latest row from Google Sheets.', 'ok');
            }
          });
        }
      };

      UI.openDrawer({
        id: scopeKey,
        title: (isCreate ? 'New ' : 'Edit ') + schema.label + ' Row',
        subtitle: isCreate ? 'Key columns: ' + schema.keyColumns.join(' + ') : 'Key: ' + baseline._key,
        bodyNodes: [el('div', { className: 'form-stack' }, fieldNodes)],
        footerNodes: [
          el('button', {
            className: 'btn btn-ghost',
            type: 'button',
            text: isCreate ? 'Cancel' : 'Reset Edits',
            onClick: () => {
              UI.clearDraft(scopeKey);
              if (isCreate) {
                UI.closeDrawer();
              } else {
                draft = Object.assign({}, baseline);
                renderForm();
              }
            }
          }),
          el('button', {
            className: 'btn btn-primary',
            type: 'button',
            text: isCreate ? 'Insert Row' : 'Save Changes',
            onClick: saveRow
          })
        ]
      });
    };

    renderForm();
  }

  function renderLogView(container, actions) {
    UI.clearElement(container);
    const lf = state.logFilter;

    if (state.logs.length === 0) {
      actions.reloadLogs();
    }

    const header = el('div', { className: 'page-header animate-enter' }, [
      el('div', null, [
        el('div', { className: 'page-kicker', text: 'Security · Immutable Trail' }),
        el('h1', { className: 'page-title', text: 'Audit Log' }),
        el('p', { className: 'page-subtitle', text: 'Every administrative login, update, insertion, and deletion' })
      ]),
      el('div', { className: 'header-actions' }, [
        el('button', {
          className: 'btn',
          type: 'button',
          text: 'Refresh Log',
          onClick: () => actions.reloadLogs()
        })
      ])
    ]);

    const tableMount = el('div', { className: 'animate-enter' });

    const renderLogRows = () => {
      UI.clearElement(tableMount);
      const q = lf.query.trim().toLowerCase();
      const tbl = lf.table.trim().toLowerCase();
      const act = lf.action.trim().toLowerCase();
      const adm = lf.admin.trim().toLowerCase();

      const filtered = state.logs.filter((item) => {
        if (tbl && String(item.table || '').toLowerCase() !== tbl) {
          return false;
        }
        if (act && !String(item.action || '').toLowerCase().includes(act)) {
          return false;
        }
        if (adm && !String(item.admin || '').toLowerCase().includes(adm)) {
          return false;
        }
        if (q) {
          const hay = [item.time, item.admin, item.action, item.table, item.key, item.column, item.old, item.new]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) {
            return false;
          }
        }
        return true;
      });

      const thead = el('thead', null, [
        el('tr', null, [
          el('th', { text: 'Time' }),
          el('th', { text: 'Admin' }),
          el('th', { text: 'Action' }),
          el('th', { text: 'Table' }),
          el('th', { text: 'Key' }),
          el('th', { text: 'Column' }),
          el('th', { text: 'Old → New' })
        ])
      ]);

      const tbody = el(
        'tbody',
        null,
        filtered.length === 0
          ? [el('tr', null, [el('td', { colspan: '7', className: 'empty-state', text: 'No matching audit entries.' })])]
          : filtered.slice(0, 300).map((entry) =>
              el('tr', null, [
                el('td', { 'data-label': 'Time', className: 'mono muted', text: UI.formatDateTime(entry.time) }),
                el('td', { 'data-label': 'Admin', className: 'mono', text: entry.admin || '—' }),
                el('td', { 'data-label': 'Action' }, [el('span', { className: 'badge muted-badge mono', text: entry.action || '—' })]),
                el('td', { 'data-label': 'Table', className: 'mono', text: entry.table || '—' }),
                el('td', { 'data-label': 'Key', className: 'mono truncate-cell', text: entry.key || '—' }),
                el('td', { 'data-label': 'Column', className: 'mono', text: entry.column || '—' }),
                el('td', {
                  'data-label': 'Old → New',
                  className: 'mono truncate-cell',
                  title: String(entry.old || '') + ' → ' + String(entry.new || ''),
                  text: (entry.old || '∅') + ' → ' + (entry.new || '∅')
                })
              ])
            )
      );

      tableMount.appendChild(
        el('div', { className: 'table-wrap' }, [
          el('table', { className: 'data-table' }, [thead, tbody])
        ])
      );
    };

    const toolbar = el('div', { className: 'toolbar animate-enter' }, [
      el('div', { className: 'toolbar-group' }, [
        el('input', {
          className: 'input search-input',
          type: 'search',
          placeholder: 'Search key, old/new value...',
          value: lf.query,
          onInput: (e) => {
            lf.query = e.target.value;
            renderLogRows();
          }
        })
      ]),
      el('div', { className: 'toolbar-group' }, [
        el(
          'select',
          {
            className: 'select',
            onChange: (e) => {
              lf.table = e.target.value;
              renderLogRows();
            }
          },
          [
            el('option', { value: '', text: 'All Tables', selected: lf.table === '' }),
            ...['orders', 'tickets', 'pricing', 'methods', 'promos', 'reviews', 'works', 'guides', 'admins'].map((t) =>
              el('option', { value: t, text: t, selected: lf.table === t })
            )
          ]
        ),
        el('input', {
          className: 'input',
          type: 'text',
          placeholder: 'Action filter...',
          value: lf.action,
          onInput: (e) => {
            lf.action = e.target.value;
            renderLogRows();
          }
        }),
        el('input', {
          className: 'input',
          type: 'text',
          placeholder: 'Admin filter...',
          value: lf.admin,
          onInput: (e) => {
            lf.admin = e.target.value;
            renderLogRows();
          }
        })
      ])
    ]);

    container.appendChild(header);
    container.appendChild(toolbar);
    container.appendChild(tableMount);

    renderLogRows();
  }

  function renderSettingsView(container, actions) {
    UI.clearElement(container);

    const urlInput = el('input', {
      className: 'input mono',
      type: 'url',
      placeholder: 'https://script.google.com/macros/s/.../exec',
      value: state.webAppUrl || ''
    });

    const endpointCard = el('div', { className: 'card card-hover-line form-stack animate-enter' }, [
      el('h3', { className: 'section-heading', text: 'Google Apps Script Backend' }),
      el('div', { className: 'field' }, [
        el('label', { className: 'field-label', text: 'Web App Deployment URL (/exec)' }),
        urlInput
      ]),
      el('p', {
        className: 'page-subtitle',
        text: 'Stored locally in userData/config.json. Google credentials never leave Google Apps Script.'
      }),
      el('div', { className: 'toolbar-group' }, [
        el('button', {
          className: 'btn btn-primary',
          type: 'button',
          text: 'Save Endpoint & Sync',
          onClick: async () => {
            const res = await window.formisBridge.saveWebAppUrl(urlInput.value);
            if (!res || !res.ok) {
              UI.showToast((res && res.message) || 'Invalid URL.', 'error');
              return;
            }
            state.webAppUrl = res.webAppUrl;
            UI.showToast('Saved Apps Script endpoint URL.', 'ok');
            actions.syncAll(true);
          }
        })
      ])
    ]);

    const syncCard = el('div', { className: 'card card-hover-line form-stack animate-enter' }, [
      el('h3', { className: 'section-heading', text: 'Synchronization' }),
      el('div', { className: 'kv-grid' }, [
        el('div', { className: 'kv-item' }, [
          el('div', { className: 'kv-label', text: 'Last Synced' }),
          el('div', { className: 'kv-value mono', text: UI.formatTimeShort(state.lastSyncedAt) })
        ]),
        el('div', { className: 'kv-item' }, [
          el('div', { className: 'kv-label', text: 'Auto-Refresh Interval' }),
          el('div', { className: 'kv-value', text: '30s (While Focused)' })
        ]),
        el('div', { className: 'kv-item' }, [
          el('div', { className: 'kv-label', text: 'Connection Status' }),
          el('div', {
            className: 'kv-value',
            text: state.offline ? 'Offline' : 'Connected'
          })
        ])
      ]),
      el('div', { className: 'toolbar-group' }, [
        el('button', {
          className: 'btn',
          type: 'button',
          text: 'Manual Refresh Now',
          onClick: () => actions.syncAll(true)
        })
      ])
    ]);

    const sessionCard = el('div', { className: 'card card-hover-line form-stack animate-enter' }, [
      el('h3', { className: 'section-heading', text: 'Administrator Session & Security' }),
      el('div', { className: 'kv-grid' }, [
        el('div', { className: 'kv-item' }, [
          el('div', { className: 'kv-label', text: 'Signed In As' }),
          el('div', { className: 'kv-value', text: (state.admin && state.admin.username) || '—' })
        ]),
        el('div', { className: 'kv-item' }, [
          el('div', { className: 'kv-label', text: 'Role' }),
          el('div', { className: 'kv-value', text: (state.admin && state.admin.role) || 'admin' })
        ]),
        el('div', { className: 'kv-item' }, [
          el('div', { className: 'kv-label', text: 'Session Expires' }),
          el('div', { className: 'kv-value mono', text: UI.formatDateTime(state.expiresAt) })
        ])
      ]),
      el('p', {
        className: 'page-subtitle',
        text: state.encryptionAvailable
          ? (window.formisBridge && window.formisBridge.isIOS
              ? 'Session token is encrypted in iOS Keychain (ThisDeviceOnly) and isolated inside native Swift.'
              : 'Session token is encrypted with Windows DPAPI via Electron safeStorage and isolated inside the main process.')
          : 'OS encryption unavailable — token is held in volatile memory only.'
      }),
      el('div', { className: 'toolbar-group' }, [
        el('button', {
          className: 'btn btn-danger',
          type: 'button',
          text: 'Log Out Now',
          onClick: () => actions.logout()
        })
      ])
    ]);

    container.appendChild(
      el('div', { className: 'page-header animate-enter' }, [
        el('div', null, [
          el('div', { className: 'page-kicker', text: 'System · Configuration' }),
          el('h1', { className: 'page-title', text: 'Settings' }),
          el('p', { className: 'page-subtitle', text: 'Endpoint configuration, sync state, and session controls' })
        ])
      ])
    );
    container.appendChild(endpointCard);
    container.appendChild(syncCard);
    container.appendChild(sessionCard);
  }

  root.FormisSecondaryViews = {
    renderTicketsView,
    renderContentView,
    renderLogView,
    renderSettingsView
  };
})(window);

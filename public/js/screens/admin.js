/* ==========================================================================
   KILOBILL ADMIN, DYNAMIC PRICE LIST, EXECUTIVE REPORTS & AI ASSISTANT
   Registers: 'price-list', 'reports', 'users', 'audit-log', 'ai-assistant'
   ========================================================================== */
(function (global) {
  'use strict';

  const KB = () => global.KiloBill;
  const KC = () => global.KiloCharts;

  function isoDaysAgo(days) {
    const d = new Date(Date.now() - days * 86400000);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function safePrettyJson(val) {
    if (val === null || val === undefined || val === '') return '— (none)';
    if (typeof val === 'object') return JSON.stringify(val, null, 2);
    try {
      return JSON.stringify(JSON.parse(String(val)), null, 2);
    } catch (_) {
      return String(val);
    }
  }

  const MINI_TREND_ICON = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"></polyline><polyline points="16 7 22 7 22 13"></polyline></svg>';

  function formatSpecsSafe(item) {
    const kb = KB();
    if (kb && typeof kb.fmtSteelSpecs === 'function') {
      return kb.fmtSteelSpecs(item);
    }
    return 'Standard Steel Spec';
  }

  function getUnitPrice(p) {
    return Number(p?.UnitPrice ?? p?.unitPrice ?? p?.PricePerKg ?? p?.pricePerKg ?? 0);
  }

  function getNextUnitPrice(p) {
    const v = p?.NextUnitPrice ?? p?.NextPricePerKg;
    return v !== null && v !== undefined && v !== '' ? Number(v) : null;
  }

  function getStockQty(p) {
    return Number(p?.StockQty ?? p?.stockQty ?? p?.StockKg ?? p?.stockKg ?? 0);
  }

  function computePriceDelta(currentRate, prevRate) {
    const cur = Number(currentRate);
    const prev = Number(prevRate);
    if (!Number.isFinite(cur) || !Number.isFinite(prev) || prev <= 0) {
      return { hasPrev: false, diff: 0, pct: 0, dir: 'flat', label: 'Initial rate' };
    }
    const diff = cur - prev;
    const pct = (diff / prev) * 100;
    const dir = diff > 0.004 ? 'up' : diff < -0.004 ? 'down' : 'flat';
    const sign = diff > 0.004 ? '+' : diff < -0.004 ? '-' : '';
    const peso = KB().fmtPeso(Math.abs(diff));
    const pctStr = `${sign}${Math.abs(pct).toFixed(1)}%`;
    return {
      hasPrev: true,
      diff,
      pct,
      dir,
      label: dir === 'flat' ? 'No change (0.0%)' : `${sign}${peso} (${pctStr})`
    };
  }

  /* ==========================================================================
     SCREEN 6: DYNAMIC PRICE LIST ('price-list')
     Admin / Management: Full Approve & Override | Billing Clerk: View Only
     ========================================================================== */
  async function renderPriceListScreen(container, params) {
    const kb = KB();
    const kc = KC();
    const isAdmin = kb.hasRole('Admin / Management');

    const state = {
      tab: (params && params.tab === 'overrides' && isAdmin) ? 'overrides' : 'current',
      prices: [],
      history: [],
      selectedItemId: (params && params.openId) ? Number(params.openId) : null,
      search: '',
      unitFilter: 'all',
      uninvoicedOrders: []
    };

    container.innerHTML = `
      <div id="price-list-screen">
        <div class="kpi-grid" id="pl-kpis"></div>

        <div class="tabs" id="pl-tabs">
          <button type="button" class="tab-btn ${state.tab === 'current' ? 'active' : ''}" data-tab="current">
            Active Price List &amp; Trend
          </button>
          ${isAdmin ? `
            <button type="button" class="tab-btn ${state.tab === 'overrides' ? 'active' : ''}" data-tab="overrides">
              Override Price on Uninvoiced Orders
            </button>
          ` : ''}
        </div>

        <div id="pl-tab-body"></div>
      </div>
    `;

    const kpisEl = container.querySelector('#pl-kpis');
    const bodyEl = container.querySelector('#pl-tab-body');

    container.querySelectorAll('#pl-tabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.tab = btn.getAttribute('data-tab');
        container.querySelectorAll('#pl-tabs .tab-btn').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
        renderActiveTab();
      });
    });

    async function loadPrices() {
      const res = await kb.api('GET', '/prices/current');
      state.prices = Array.isArray(res) ? res : (res.prices || []);
      const exists = state.prices.some((p) => Number(p.ItemID) === Number(state.selectedItemId));
      if (!exists && state.prices.length) {
        state.selectedItemId = state.prices[0].ItemID;
      }
      renderKpis();
    }

    function renderKpis() {
      const list = state.prices;
      const count = list.length;
      const pieceItems = list.filter((p) => kb.isPieceUnit(p));
      const kgItems = list.filter((p) => !kb.isPieceUnit(p));
      const avgPiece = pieceItems.length
        ? pieceItems.reduce((s, p) => s + getUnitPrice(p), 0) / pieceItems.length
        : 0;
      const avgKg = kgItems.length
        ? kgItems.reduce((s, p) => s + getUnitPrice(p), 0) / kgItems.length
        : 0;
      const scheduled = list.filter((p) => getNextUnitPrice(p) !== null).length;

      kpisEl.innerHTML = `
        <div class="kpi-card accent-navy">
          <div class="kpi-label">Active Priced SKUs</div>
          <div class="kpi-value num">${count}</div>
          <div class="kpi-sub"><span>${pieceItems.length} Piece (pipes) · ${kgItems.length} Kg (scrap)</span></div>
        </div>
        <div class="kpi-card accent-copper">
          <div class="kpi-label">Avg Pipe Rate / pc</div>
          <div class="kpi-value num">${kb.fmtPeso(avgPiece)}</div>
          <div class="kpi-sub"><span>Scrap / Bulk avg: ${kb.fmtPeso(avgKg)} / kg</span></div>
        </div>
        <div class="kpi-card accent-info">
          <div class="kpi-label">Scheduled Weekly Changes</div>
          <div class="kpi-value num">${scheduled}</div>
          <div class="kpi-sub"><span>Future effective dates queued</span></div>
        </div>
        <div class="kpi-card accent-${isAdmin ? 'success' : 'warning'}">
          <div class="kpi-label">Pricing Policy</div>
          <div class="kpi-value" style="font-size:16px;margin-top:7px;">12% VAT-Inclusive</div>
          <div class="kpi-sub"><span>Weekly Price List · Sales Manager / Admin Approval</span></div>
        </div>
      `;
    }

    function openApprovePriceModal(preselectedItemId) {
      if (!isAdmin) return;
      const initItem = state.prices.find((p) => Number(p.ItemID) === Number(preselectedItemId)) || state.prices[0];
      const initIsPc = kb.isPieceUnit(initItem);
      const optionsHtml = state.prices.map((p) => `
        <option value="${p.ItemID}" ${Number(initItem?.ItemID) === Number(p.ItemID) ? 'selected' : ''}>
          [${kb.getBillingUnit(p)}] ${kb.esc(p.ItemCode)} — ${kb.esc(p.ItemName)} (Current: ${kb.fmtUnitPrice(getUnitPrice(p), p)})
        </option>
      `).join('');

      kb.openModal({
        title: 'Approve New Weekly Steel Price (12% VAT-Inclusive)',
        subtitle: 'Publishes a new versioned weekly rate · Sales Manager / Admin Approval',
        size: 'md',
        bodyHtml: `
          <form id="approve-price-form" class="form-grid" novalidate>
            <div class="form-group">
              <label class="form-label" for="ap-item">Steel Item <span class="req">*</span></label>
              <select id="ap-item" class="form-control" required>${optionsHtml}</select>
            </div>
            <div class="form-grid-2">
              <div class="form-group">
                <label class="form-label" id="ap-price-lbl" for="ap-price">Approved Unit Price (${initIsPc ? '₱ / pc' : '₱ / kg'} · VAT-Inc) <span class="req">*</span></label>
                <input id="ap-price" type="number" step="0.01" min="0.01" class="form-control num" placeholder="${initItem ? 'Current: ' + getUnitPrice(initItem).toFixed(2) : 'e.g. 1650.00'}" required />
              </div>
              <div class="form-group">
                <label class="form-label" for="ap-date">Effective Date <span class="req">*</span></label>
                <input id="ap-date" type="date" class="form-control" value="${kb.todayISO()}" required />
              </div>
            </div>
            <div id="ap-error" class="alert alert-danger hidden"></div>
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
          <button type="button" class="btn btn-primary" id="ap-save-btn">Approve &amp; Publish Price</button>
        `,
        onMount: (modalEl) => {
          const formEl = modalEl.querySelector('#approve-price-form');
          const itemSel = modalEl.querySelector('#ap-item');
          const priceLbl = modalEl.querySelector('#ap-price-lbl');
          const priceInp = modalEl.querySelector('#ap-price');
          const syncPlaceholder = () => {
            const found = state.prices.find((p) => Number(p.ItemID) === Number(itemSel.value));
            if (found) {
              const isPc = kb.isPieceUnit(found);
              if (priceLbl) priceLbl.innerHTML = `Approved Unit Price (${isPc ? '₱ / pc' : '₱ / kg'} · VAT-Inc) <span class="req">*</span>`;
              if (!priceInp.value) {
                priceInp.placeholder = `Current: ${getUnitPrice(found).toFixed(2)}`;
              }
            }
          };
          syncPlaceholder();
          itemSel.addEventListener('change', syncPlaceholder);

          const saveBtn = modalEl.querySelector('#ap-save-btn');
          const errEl = modalEl.querySelector('#ap-error');
          const doSave = async () => {
            errEl.classList.add('hidden');
            const itemId = Number(itemSel.value);
            const unitPrice = Number(priceInp.value);
            const effectiveDate = modalEl.querySelector('#ap-date').value;

            if (!itemId || !Number.isFinite(unitPrice) || unitPrice <= 0 || !effectiveDate) {
              errEl.textContent = 'Please select an item, enter a valid price greater than ₱0.00, and choose an effective date.';
              errEl.classList.remove('hidden');
              return;
            }

            saveBtn.disabled = true;
            try {
              await kb.api('POST', '/prices', {
                itemId,
                unitPrice,
                effectiveDate
              });
              kb.closeModal();
              kb.toast('New weekly VAT-inclusive unit price approved and logged.', 'success');
              state.selectedItemId = itemId;
              await loadPrices();
              await renderActiveTab();
            } catch (err) {
              errEl.textContent = err.message;
              errEl.classList.remove('hidden');
              saveBtn.disabled = false;
            }
          };

          saveBtn.addEventListener('click', doSave);
          if (formEl) {
            formEl.addEventListener('submit', (ev) => {
              ev.preventDefault();
              doSave();
            });
          }
        }
      });
    }

    function buildHistoryLedgerRowsHtml(history, fallbackItem) {
      if (!history.length) {
        return `<tr><td colspan="6" class="text-center text-muted" style="padding:22px;">No price history entries recorded for this steel item.</td></tr>`;
      }
      // history is ordered newest -> oldest, so previous entry is history[idx + 1]
      return history.map((h, idx) => {
        const curRate = getUnitPrice(h);
        const prev = history[idx + 1];
        const delta = prev ? computePriceDelta(curRate, getUnitPrice(prev)) : { hasPrev: false, dir: 'flat', label: 'Base rate' };
        const unitRef = h.BillingUnit ? h : fallbackItem;
        const statusHtml = h.IsCurrent
          ? kb.statusBadge('Active')
          : h.IsScheduled
            ? '<span class="badge badge-info">Scheduled</span>'
            : '<span class="badge badge-neutral">Historical</span>';
        return `
          <tr class="${h.IsCurrent ? 'row-highlight' : ''}">
            <td class="num font-bold text-navy">${kb.fmtUnitPrice(curRate, unitRef)}</td>
            <td><span class="delta-pill ${delta.dir}">${kb.esc(delta.label)}</span></td>
            <td class="num">${kb.fmtDate(h.EffectiveDate)}</td>
            <td>${kb.esc(h.ApprovedByName || '—')}</td>
            <td class="text-xs text-muted num">${kb.fmtDateTime(h.CreatedAt)}</td>
            <td>${statusHtml}</td>
          </tr>
        `;
      }).join('');
    }

    async function fetchItemHistory(itemId) {
      const res = await kb.api('GET', `/prices/history?itemId=${encodeURIComponent(itemId)}`);
      return {
        history: Array.isArray(res.history) ? res.history : [],
        trend: Array.isArray(res.trend) ? res.trend : []
      };
    }

    function renderTrendIntoInlineCard(itemId, history, trend) {
      const chartBox = bodyEl.querySelector('#pl-history-chart');
      const histTbody = bodyEl.querySelector('#pl-history-tbody');
      const inlineMeta = bodyEl.querySelector('#pl-inline-trend-meta');
      if (!chartBox || !histTbody) return;

      const item = state.prices.find((p) => Number(p.ItemID) === Number(itemId));
      const unitSuffix = kb.unitPerLabel(item);
      const activeIdx = history.findIndex((h) => h.IsCurrent);
      const curRow = activeIdx >= 0 ? history[activeIdx] : history[0];
      const prevRow = activeIdx >= 0 ? history[activeIdx + 1] : history[1];
      const delta = curRow && prevRow ? computePriceDelta(getUnitPrice(curRow), getUnitPrice(prevRow)) : null;

      if (inlineMeta && item) {
        inlineMeta.innerHTML = `
          <span><strong>${kb.esc(item.ItemCode)}</strong> ${kb.unitBadge(item)} · ${kb.esc(item.ItemName)} (${kb.esc(formatSpecsSafe(item))})</span>
          <span class="flex items-center gap-2">
            <strong class="text-navy num">${kb.fmtUnitPrice(getUnitPrice(item), item)}</strong>
            ${delta ? `<span class="delta-pill ${delta.dir}">${kb.esc(delta.label)}</span>` : '<span class="delta-pill flat">Initial Rate</span>'}
          </span>
        `;
      }

      kc.renderLineAreaChart(chartBox, {
        labels: trend.map((t) => kb.fmtDate(t.effectiveDate || t.EffectiveDate)),
        series: [
          {
            name: item ? `${item.ItemCode} Approved Rate (₱${unitSuffix})` : `Unit Price (₱${unitSuffix})`,
            values: trend.map((t) => getUnitPrice(t)),
            color: '#C86D1F'
          }
        ],
        valuePrefix: '₱',
        valueSuffix: unitSuffix,
        tightY: true,
        height: 225
      });

      histTbody.innerHTML = buildHistoryLedgerRowsHtml(history, item);
    }

    async function loadAndRenderPriceHistory(itemId) {
      const chartBox = bodyEl.querySelector('#pl-history-chart');
      const histTbody = bodyEl.querySelector('#pl-history-tbody');
      if (!chartBox || !histTbody) return;

      chartBox.innerHTML = `<div class="loading-box"><div class="spinner"></div><span>Loading price history...</span></div>`;
      try {
        const { history, trend } = await fetchItemHistory(itemId);
        renderTrendIntoInlineCard(itemId, history, trend);
      } catch (err) {
        chartBox.innerHTML = `<div class="alert alert-danger">${kb.esc(err.message)}</div>`;
      }
    }

    /* ---------- Crisp Price History Trend Modal ---------- */
    async function openPriceTrendModal(itemId) {
      const item = state.prices.find((p) => Number(p.ItemID) === Number(itemId));
      const unitSuffix = kb.unitPerLabel(item);
      const itemTitle = item ? `${item.ItemCode} — ${item.ItemName}` : `Steel Item #${itemId}`;
      const itemSub = item
        ? `${item.CategoryName || 'Steel Catalog'} · ${kb.getBillingUnit(item)} · ${formatSpecsSafe(item)} · Stock: ${kb.fmtQty(getStockQty(item), item)}`
        : 'Historical Unit Price Movement & Weekly Approved Revision Ledger';

      kb.openModal({
        title: `Price History Trend — ${itemTitle}`,
        subtitle: itemSub,
        size: 'lg',
        bodyHtml: `
          <div id="pl-modal-trend-root">
            <div class="loading-box"><div class="spinner"></div><span>Loading historical price chart &amp; ledger...</span></div>
          </div>
        `,
        footerHtml: `
          ${isAdmin ? `<button type="button" class="btn btn-primary" id="pl-modal-new-price">+ Approve New Price</button>` : ''}
          <button type="button" class="btn btn-secondary" data-modal-close>Close</button>
        `,
        onMount: async (modalEl) => {
          const newPriceBtn = modalEl.querySelector('#pl-modal-new-price');
          if (newPriceBtn) {
            newPriceBtn.addEventListener('click', () => {
              kb.closeModal();
              openApprovePriceModal(itemId);
            });
          }

          const root = modalEl.querySelector('#pl-modal-trend-root');
          try {
            const { history, trend } = await fetchItemHistory(itemId);
            // Also keep the inline Historical Price Trend card below the table in sync
            renderTrendIntoInlineCard(itemId, history, trend);

            const rates = history.map((h) => getUnitPrice(h)).filter((v) => v > 0);
            const activeIdx = history.findIndex((h) => h.IsCurrent);
            const activeRow = activeIdx >= 0 ? history[activeIdx] : history[0];
            const prevRow = activeIdx >= 0 ? history[activeIdx + 1] : history[1];
            const delta = activeRow && prevRow
              ? computePriceDelta(getUnitPrice(activeRow), getUnitPrice(prevRow))
              : { hasPrev: false, dir: 'flat', label: 'Initial Approved Rate' };
            const minRate = rates.length ? Math.min(...rates) : 0;
            const maxRate = rates.length ? Math.max(...rates) : 0;
            const nextRate = getNextUnitPrice(item);

            root.innerHTML = `
              <div class="trend-summary-strip">
                <div class="trend-stat-box">
                  <div class="trend-stat-label">Active Rate (12% VAT-Inc)</div>
                  <div class="trend-stat-value text-navy">${kb.fmtPeso(activeRow ? getUnitPrice(activeRow) : getUnitPrice(item))}<span style="font-size:12px;font-weight:600;">${unitSuffix}</span></div>
                  <div class="trend-stat-sub">Eff. ${kb.fmtDate(activeRow ? activeRow.EffectiveDate : item && item.EffectiveDate)}</div>
                </div>
                <div class="trend-stat-box">
                  <div class="trend-stat-label">Change vs. Previous</div>
                  <div class="trend-stat-value" style="margin-top:6px;">
                    <span class="delta-pill ${delta.dir}">${kb.esc(delta.label)}</span>
                  </div>
                  <div class="trend-stat-sub">${prevRow ? `Prev: ${kb.fmtUnitPrice(getUnitPrice(prevRow), item)} (${kb.fmtDate(prevRow.EffectiveDate)})` : 'First recorded price'}</div>
                </div>
                <div class="trend-stat-box">
                  <div class="trend-stat-label">Historical Price Range</div>
                  <div class="trend-stat-value" style="font-size:14.5px;margin-top:5px;">${kb.fmtPeso(minRate)} – ${kb.fmtPeso(maxRate)}</div>
                  <div class="trend-stat-sub">Low to Peak (${unitSuffix})</div>
                </div>
                <div class="trend-stat-box">
                  <div class="trend-stat-label">Weekly Revisions</div>
                  <div class="trend-stat-value">${history.length}</div>
                  <div class="trend-stat-sub">${nextRate !== null ? `Next: ${kb.fmtPeso(nextRate)} (${kb.fmtDate(item.NextEffectiveDate)})` : 'No future rate queued'}</div>
                </div>
              </div>

              <div class="card" style="margin-bottom:16px;">
                <div class="card-header" style="padding:12px 16px;">
                  <div>
                    <div class="card-title" style="font-size:14px;">Unit Price Trend Chart (₱${unitSuffix} · 12% VAT-Inclusive)</div>
                    <div class="card-subtitle">Hover over any date point to inspect exact weekly approved rates</div>
                  </div>
                  ${item && item.IsLowStock ? '<span class="badge badge-warning">Low Stock Alert</span>' : ''}
                </div>
                <div class="card-body" style="padding:14px 16px;">
                  <div id="pl-modal-chart"></div>
                </div>
              </div>

              <div class="card" style="margin-bottom:0;">
                <div class="card-header" style="padding:12px 16px;">
                  <div>
                    <div class="card-title" style="font-size:14px;">Complete Historical Price Ledger (${history.length})</div>
                    <div class="card-subtitle">Versioned historical weekly rate revisions</div>
                  </div>
                </div>
                <div class="card-body no-pad">
                  <div class="table-wrap" style="max-height:240px;overflow-y:auto;">
                    <table class="data-table">
                      <thead>
                        <tr>
                          <th>Unit Price (₱${unitSuffix})</th>
                          <th>Delta</th>
                          <th>Effective Date</th>
                          <th>Approved By</th>
                          <th>Recorded At</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>${buildHistoryLedgerRowsHtml(history, item)}</tbody>
                    </table>
                  </div>
                </div>
              </div>
            `;

            kc.renderLineAreaChart(root.querySelector('#pl-modal-chart'), {
              labels: trend.map((t) => kb.fmtDate(t.effectiveDate || t.EffectiveDate)),
              series: [
                {
                  name: item ? `${item.ItemCode} Rate (₱${unitSuffix})` : `Approved Rate (₱${unitSuffix})`,
                  values: trend.map((t) => getUnitPrice(t)),
                  color: '#C86D1F'
                }
              ],
              valuePrefix: '₱',
              valueSuffix: unitSuffix,
              tightY: true,
              height: 235
            });
          } catch (err) {
            root.innerHTML = `<div class="alert alert-danger">${kb.esc(err.message)}</div>`;
          }
        }
      });
    }

    async function renderCurrentTab() {
      bodyEl.innerHTML = `
        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">Active Approved Price List (12% VAT-Inclusive)</div>
              <div class="card-subtitle">Weekly Price List · Sales Manager / Admin Approval · Automatically applied to Orders &amp; POS</div>
            </div>
            <div class="toolbar-group">
              <input type="text" id="pl-search" class="search-input" placeholder="Search code, name, size, category..." value="${kb.esc(state.search)}" />
              <div class="filter-pills" id="pl-unit-pills">
                ${['all', 'Piece', 'Kg'].map((u) => `
                  <button type="button" class="pill-btn ${state.unitFilter === u ? 'active' : ''}" data-unit="${u}">${u === 'all' ? 'All' : u}</button>
                `).join('')}
              </div>
              ${isAdmin ? `<button type="button" class="btn btn-primary" id="pl-approve-btn">+ Approve New Price</button>` : ''}
            </div>
          </div>
          <div class="card-body no-pad">
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Steel Item</th>
                    <th>Unit</th>
                    <th>Category &amp; Mayer Steel Specs</th>
                    <th class="text-right">Stock Qty</th>
                    <th class="text-right">Unit Price (VAT-Inc)</th>
                    <th>Effective Date</th>
                    <th>Approved By</th>
                    <th class="text-right">Action</th>
                  </tr>
                </thead>
                <tbody id="pl-current-tbody"></tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="card" id="pl-inline-trend-card">
          <div class="card-header">
            <div>
              <div class="card-title">Historical Price Trend (Weekly VAT-Inclusive Rates)</div>
              <div class="card-subtitle">Inline comparison preview — or click <strong>View Trend</strong> on any row above for the detailed Trend Modal</div>
            </div>
            <div class="toolbar-group">
              <label for="pl-trend-item" class="form-label" style="margin:0;">Steel Item:</label>
              <select id="pl-trend-item" class="form-control" style="min-width:260px;width:auto;">
                ${state.prices.map((p) => `
                  <option value="${p.ItemID}" ${Number(state.selectedItemId) === Number(p.ItemID) ? 'selected' : ''}>
                    [${kb.getBillingUnit(p)}] ${kb.esc(p.ItemCode)} — ${kb.esc(p.ItemName)}
                  </option>
                `).join('')}
              </select>
              <button type="button" class="btn btn-outline btn-sm" id="pl-open-trend-modal-btn">${MINI_TREND_ICON} Open Modal</button>
            </div>
          </div>
          <div class="card-body">
            <div id="pl-inline-trend-meta" class="chart-summary-bar"></div>
            <div id="pl-history-chart" class="mb-3"></div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Approved Unit Price</th>
                    <th>Delta</th>
                    <th>Effective Date</th>
                    <th>Approved By</th>
                    <th>Recorded At</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody id="pl-history-tbody"></tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      const renderCurrentRows = () => {
        const q = state.search.trim().toLowerCase();
        const filtered = state.prices.filter((p) => {
          if (state.unitFilter !== 'all' && kb.getBillingUnit(p) !== state.unitFilter) return false;
          if (!q) return true;
          return `${p.ItemCode || ''} ${p.ItemName || ''} ${p.CategoryName || ''} ${p.NominalSize || ''} ${p.ScheduleGauge || ''}`.toLowerCase().includes(q);
        });
        const tbody = bodyEl.querySelector('#pl-current-tbody');
        if (!filtered.length) {
          tbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted" style="padding:26px;">No matching priced steel items found.</td></tr>`;
          return;
        }
        tbody.innerHTML = filtered.map((p) => {
          const isSel = Number(state.selectedItemId) === Number(p.ItemID);
          const rate = getUnitPrice(p);
          const nextRate = getNextUnitPrice(p);
          return `
            <tr class="${isSel ? 'row-highlight' : ''}">
              <td>
                <div class="font-semibold text-navy">${kb.esc(p.ItemCode)}</div>
                <div class="text-xs text-muted">${kb.esc(p.ItemName)}</div>
              </td>
              <td>${kb.unitBadge(p)}</td>
              <td>
                <div>${kb.esc(p.CategoryName || '—')}</div>
                <div class="text-xs text-muted num">${kb.esc(formatSpecsSafe(p))}</div>
              </td>
              <td class="text-right num">
                <div>${kb.fmtQty(getStockQty(p), p)}</div>
                ${p.IsLowStock ? '<span class="badge badge-warning" style="font-size:10px;padding:1px 6px;">Low Stock</span>' : ''}
              </td>
              <td class="text-right num">
                <div class="font-bold text-navy" style="font-size:15px;">${kb.fmtUnitPrice(rate, p)}</div>
                ${nextRate !== null ? `<div class="text-xs text-copper">Next: ${kb.fmtUnitPrice(nextRate, p)} (${kb.fmtDate(p.NextEffectiveDate)})</div>` : ''}
              </td>
              <td class="num">${kb.fmtDate(p.EffectiveDate)}</td>
              <td>${kb.esc(p.ApprovedByName || '—')}</td>
              <td class="text-right">
                <div class="action-btns">
                  <button type="button" class="btn btn-outline btn-xs" data-view-trend="${p.ItemID}" title="Open price history chart and ledger modal">
                    ${MINI_TREND_ICON} View Trend
                  </button>
                  ${isAdmin ? `<button type="button" class="btn btn-primary btn-xs" data-update-price="${p.ItemID}" title="Quick-update approved unit rate for ${kb.esc(p.ItemCode)}">Update Rate</button>` : ''}
                </div>
              </td>
            </tr>
          `;
        }).join('');

        tbody.querySelectorAll('[data-view-trend]').forEach((b) => {
          b.addEventListener('click', () => {
            const targetId = Number(b.getAttribute('data-view-trend'));
            state.selectedItemId = targetId;
            const sel = bodyEl.querySelector('#pl-trend-item');
            if (sel) sel.value = String(targetId);
            renderCurrentRows();
            openPriceTrendModal(targetId);
          });
        });
        tbody.querySelectorAll('[data-update-price]').forEach((b) => {
          b.addEventListener('click', () => {
            openApprovePriceModal(Number(b.getAttribute('data-update-price')));
          });
        });
      };

      renderCurrentRows();

      const searchInp = bodyEl.querySelector('#pl-search');
      if (searchInp) {
        searchInp.addEventListener('input', () => {
          state.search = searchInp.value;
          renderCurrentRows();
        });
      }

      const unitPills = bodyEl.querySelector('#pl-unit-pills');
      if (unitPills) {
        unitPills.addEventListener('click', (ev) => {
          const btn = ev.target.closest('button[data-unit]');
          if (!btn) return;
          state.unitFilter = btn.getAttribute('data-unit');
          unitPills.querySelectorAll('.pill-btn').forEach((b) => b.classList.toggle('active', b === btn));
          renderCurrentRows();
        });
      }

      const approveBtn = bodyEl.querySelector('#pl-approve-btn');
      if (approveBtn) approveBtn.addEventListener('click', () => openApprovePriceModal(state.selectedItemId));

      const openModalBtn = bodyEl.querySelector('#pl-open-trend-modal-btn');
      if (openModalBtn) {
        openModalBtn.addEventListener('click', () => {
          if (state.selectedItemId) openPriceTrendModal(state.selectedItemId);
        });
      }

      const trendSel = bodyEl.querySelector('#pl-trend-item');
      if (trendSel) {
        trendSel.addEventListener('change', () => {
          state.selectedItemId = Number(trendSel.value);
          renderCurrentRows();
          loadAndRenderPriceHistory(state.selectedItemId);
        });
      }

      if (state.selectedItemId) {
        await loadAndRenderPriceHistory(state.selectedItemId);
      }
    }

    async function renderOverridesTab() {
      bodyEl.innerHTML = `<div class="loading-box"><div class="spinner"></div><span>Loading uninvoiced customer orders...</span></div>`;
      const res = await kb.api('GET', '/prices/uninvoiced-orders');
      const orders = Array.isArray(res.orders) ? res.orders : [];

      if (!orders.length) {
        bodyEl.innerHTML = `
          <div class="card">
            <div class="card-body empty-state">
              <div class="empty-state-title">No Uninvoiced Orders Available for Override</div>
              <div class="empty-state-desc">All non-cancelled customer orders have already been invoiced.</div>
            </div>
          </div>
        `;
        return;
      }

      bodyEl.innerHTML = `
        ${orders.map((o) => `
          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">
                  <span class="mono">${kb.esc(o.OrderNo)}</span>
                  <span>— ${kb.esc(o.CustomerName)}</span>
                  ${kb.statusBadge(o.Status)}
                </div>
                <div class="card-subtitle">Order Date: ${kb.fmtDate(o.OrderDate)} · ${kb.esc(o.FulfillmentType)} · Customer Code: ${kb.esc(o.CustomerCode)}</div>
              </div>
            </div>
            <div class="card-body no-pad">
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Steel Item</th>
                      <th class="text-right">Ordered Qty</th>
                      <th>Current Applied Rate</th>
                      <th>Select Approved Price Override</th>
                      <th class="text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${(o.items || []).map((it) => {
                      const disc = Number(it.DiscountPct || 0);
                      const unitRate = getUnitPrice(it);
                      return `
                        <tr>
                          <td>
                            <div class="font-semibold text-navy">${kb.esc(it.ItemCode)} ${kb.unitBadge(it)}</div>
                            <div class="text-xs text-muted">${kb.esc(it.ItemName)}</div>
                          </td>
                          <td class="text-right num">${kb.fmtQty(it.OrderedQty ?? it.OrderedKg, it)}</td>
                          <td>
                            <div class="font-bold num text-navy">${kb.fmtUnitPrice(unitRate, it)}</div>
                            ${disc > 0 ? `<div class="text-xs text-copper">Disc ${disc}% &rarr; Net ${kb.fmtUnitPrice(it.NetUnitPrice ?? (unitRate * (1 - disc / 100)), it)}</div>` : ''}
                            <div class="text-xs text-muted">
                              Eff. ${kb.fmtDate(it.PriceEffectiveDate)}
                              ${it.PriceSelectedByName ? ` · <span class="text-copper font-semibold">Overridden by ${kb.esc(it.PriceSelectedByName)}</span>` : ' · Auto-applied'}
                            </div>
                          </td>
                          <td>
                            <select class="form-control override-price-select" data-order="${o.OrderID}" data-item="${it.OrderItemID}">
                              ${(it.availablePrices || []).map((opt) => `
                                <option value="${opt.PriceID}" ${Number(opt.PriceID) === Number(it.PriceID) ? 'selected' : ''}>
                                  ${kb.fmtUnitPrice(getUnitPrice(opt), it)} — Eff. ${kb.fmtDate(opt.EffectiveDate)} (${kb.esc(opt.ApprovedByName)})
                                </option>
                              `).join('')}
                            </select>
                          </td>
                          <td class="text-right">
                            <div class="action-btns">
                              <button type="button" class="btn btn-primary btn-sm btn-apply-override"
                                      data-order="${o.OrderID}" data-item="${it.OrderItemID}" data-current="${it.PriceID}">
                                Apply Override
                              </button>
                            </div>
                          </td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        `).join('')}
      `;

      bodyEl.querySelectorAll('.btn-apply-override').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const orderId = btn.getAttribute('data-order');
          const orderItemId = btn.getAttribute('data-item');
          const currentPriceId = Number(btn.getAttribute('data-current'));
          const sel = bodyEl.querySelector(`.override-price-select[data-order="${orderId}"][data-item="${orderItemId}"]`);
          const newPriceId = Number(sel && sel.value);
          if (!newPriceId) return;

          if (newPriceId === currentPriceId) {
            kb.toast('That approved price is already applied to this order line. Select a different rate to override.', 'info');
            return;
          }

          btn.disabled = true;
          try {
            await kb.api('PATCH', `/orders/${orderId}/items/${orderItemId}/override-price`, {
              priceId: newPriceId
            });
            kb.toast('Order item price overridden and logged.', 'success');
            await renderOverridesTab();
          } catch (err) {
            kb.toast(err.message, 'error');
            btn.disabled = false;
          }
        });
      });
    }

    async function renderActiveTab() {
      if (state.tab === 'overrides' && isAdmin) {
        await renderOverridesTab();
      } else {
        await renderCurrentTab();
      }
    }

    await loadPrices();
    await renderActiveTab();
  }

  /* ==========================================================================
     EXECUTIVE REPORTS ('reports') — Admin / Management
     Tab 1: Daily Sales Report | Tab 2: Inventory Summary | Tab 3: Daily Stock Report
     ========================================================================== */
  async function renderReportsScreen(container, params) {
    const kb = KB();
    const kc = KC();
    const todayIso = kb.todayISO();

    const state = {
      tab: (params && params.tab === 'inventory') ? 'inventory'
        : (params && (params.tab === 'daily-report' || params.tab === 'daily-stock')) ? 'daily-report'
        : 'daily-sales',
      from: isoDaysAgo(180),
      to: todayIso,
      activePreset: 180,
      salesData: null,
      invData: null,
      dailyReportState: {
        from: `${todayIso.slice(0, 8)}01`,
        to: todayIso,
        preset: 'mtd',
        unit: 'all',
        q: '',
        data: null
      }
    };

    container.innerHTML = `
      <div id="reports-screen">
        <div class="tabs" id="rep-tabs">
          <button type="button" class="tab-btn ${state.tab === 'daily-sales' ? 'active' : ''}" data-tab="daily-sales">
            Daily Sales Report (Invoiced + POS)
          </button>
          <button type="button" class="tab-btn ${state.tab === 'inventory' ? 'active' : ''}" data-tab="inventory">
            Inventory Summary &amp; Reorder Report
          </button>
          <button type="button" class="tab-btn ${state.tab === 'daily-report' ? 'active' : ''}" data-tab="daily-report">
            Daily Stock Report
          </button>
        </div>
        <div id="rep-tab-body"></div>
      </div>
    `;

    const bodyEl = container.querySelector('#rep-tab-body');
    container.querySelectorAll('#rep-tabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.tab = btn.getAttribute('data-tab');
        container.querySelectorAll('#rep-tabs .tab-btn').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
        renderTab();
      });
    });

    async function renderDailySalesTab() {
      bodyEl.innerHTML = `
        <div class="card">
          <div class="card-body">
            <div class="toolbar" style="margin-bottom:0;">
              <div class="toolbar-group">
                <label class="form-label" style="margin:0;">From:</label>
                <input type="date" id="rep-from" class="form-control" style="width:auto;" value="${kb.esc(state.from)}" />
                <label class="form-label" style="margin:0;">To:</label>
                <input type="date" id="rep-to" class="form-control" style="width:auto;" value="${kb.esc(state.to)}" />
                <button type="button" class="btn btn-navy btn-sm" id="rep-apply-btn">Generate Report</button>
                <div class="filter-pills">
                  <button type="button" class="pill-btn ${state.activePreset === 30 ? 'active' : ''}" data-preset="30">30d</button>
                  <button type="button" class="pill-btn ${state.activePreset === 90 ? 'active' : ''}" data-preset="90">90d</button>
                  <button type="button" class="pill-btn ${state.activePreset === 180 ? 'active' : ''}" data-preset="180">180d</button>
                </div>
              </div>
              <div class="toolbar-group">
                <button type="button" class="btn btn-outline btn-sm" id="rep-sales-csv">Export CSV</button>
                <button type="button" class="btn btn-primary btn-sm" id="rep-sales-print">Print Report</button>
              </div>
            </div>
          </div>
        </div>
        <div id="rep-sales-content"><div class="loading-box"><div class="spinner"></div><span>Computing daily sales report...</span></div></div>
      `;

      const contentEl = bodyEl.querySelector('#rep-sales-content');

      async function loadSales() {
        if (state.from && state.to && state.from > state.to) {
          kb.toast('From date cannot be later than To date.', 'warning');
          contentEl.innerHTML = `<div class="alert alert-danger"><strong>Invalid Date Range:</strong> From date (${kb.esc(state.from)}) cannot be later than To date (${kb.esc(state.to)}).</div>`;
          return;
        }
        contentEl.innerHTML = `<div class="loading-box"><div class="spinner"></div><span>Loading daily sales...</span></div>`;
        let data;
        try {
          data = await kb.api(
            'GET',
            `/reports/daily-sales?from=${encodeURIComponent(state.from)}&to=${encodeURIComponent(state.to)}`
          );
        } catch (err) {
          contentEl.innerHTML = `<div class="alert alert-danger">${kb.esc(err.message)}</div>`;
          return;
        }
        state.salesData = data;
        const s = data.summary || {};
        const dailySeries = Array.isArray(data.dailySeries) ? data.dailySeries : [];
        const paymentMethods = Array.isArray(data.paymentMethods) ? data.paymentMethods : [];
        const rows = Array.isArray(data.rows) ? data.rows : [];

        contentEl.innerHTML = `
          <div class="kpi-grid">
            <div class="kpi-card accent-copper">
              <div class="kpi-label">Combined Gross Sales</div>
              <div class="kpi-value num">${kb.fmtPeso(s.combinedGrossSales)}</div>
              <div class="kpi-sub">${s.transactionCount || 0} total transactions</div>
            </div>
            <div class="kpi-card accent-navy">
              <div class="kpi-label">Order Invoices</div>
              <div class="kpi-value num">${kb.fmtPeso(s.invoicedSalesTotal)}</div>
              <div class="kpi-sub">${s.invoiceCount || 0} BIR order invoice(s)</div>
            </div>
            <div class="kpi-card accent-success">
              <div class="kpi-label">POS Counter Sales</div>
              <div class="kpi-value num">${kb.fmtPeso(s.posSalesTotal)}</div>
              <div class="kpi-sub">${s.posSaleCount || 0} walk-in POS sales invoice(s)</div>
            </div>
            <div class="kpi-card accent-info">
              <div class="kpi-label">BIR VAT Included (12%)</div>
              <div class="kpi-value num">${kb.fmtPeso(s.totalVAT)}</div>
              <div class="kpi-sub">1% EWT: ${kb.fmtPeso(s.totalWithholdingTax || 0)} · ${kb.fmtDate(state.from)} – ${kb.fmtDate(state.to)}</div>
            </div>
          </div>

          <div class="charts-grid">
            <div class="card">
              <div class="card-header">
                <div>
                  <div class="card-title">Daily Revenue Trend</div>
                  <div class="card-subtitle">Order Invoices vs. POS Counter Sales (₱ PHP)</div>
                </div>
              </div>
              <div class="card-body"><div id="rep-chart-sales-trend"></div></div>
            </div>

            <div class="card">
              <div class="card-header">
                <div>
                  <div class="card-title">Sales Mix by Payment Method</div>
                  <div class="card-subtitle">Distribution across billing and POS channels</div>
                </div>
              </div>
              <div class="card-body"><div id="rep-chart-sales-methods"></div></div>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Itemized Sales Ledger (${rows.length})</div>
                <div class="card-subtitle">Combined order invoices and walk-in POS sales invoices</div>
              </div>
            </div>
            <div class="card-body no-pad">
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Channel</th>
                      <th>Reference / DR No.</th>
                      <th>Customer</th>
                      <th>Payment Method</th>
                      <th class="text-right">Vatable Sales</th>
                      <th class="text-right">VAT (Inc.)</th>
                      <th class="text-right">1% EWT</th>
                      <th class="text-right">Total (VAT-Inc)</th>
                      <th>Staff</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${rows.length ? rows.map((r) => `
                      <tr>
                        <td>${kb.fmtDate(r.SaleDate)}</td>
                        <td>${kb.statusBadge(r.Channel === 'POS Sale' ? 'Sale' : 'Invoiced')}</td>
                        <td>
                          <div class="mono font-semibold text-navy">${kb.esc(r.ReferenceNo)}</div>
                          ${r.DeliveryReceiptNo ? `<div class="text-xs text-muted num">DR: ${kb.esc(r.DeliveryReceiptNo)}</div>` : ''}
                        </td>
                        <td>${kb.esc(r.CustomerName)}</td>
                        <td>${kb.esc(r.PaymentMethod)}</td>
                        <td class="text-right num">${kb.fmtPeso(r.Subtotal)}</td>
                        <td class="text-right num">${kb.fmtPeso(r.VATAmount)}</td>
                        <td class="text-right num">${kb.fmtPeso(r.WithholdingTax || 0)}</td>
                        <td class="text-right num font-bold text-navy">${kb.fmtPeso(r.TotalAmount)}</td>
                        <td>${kb.esc(r.HandledBy)}</td>
                      </tr>
                    `).join('') : `<tr><td colspan="10" class="text-center text-muted" style="padding:28px;">No sales records in this date range.</td></tr>`}
                  </tbody>
                  ${rows.length ? `
                    <tfoot>
                      <tr>
                        <td colspan="6" class="text-right">GRAND TOTAL (${rows.length} transactions)</td>
                        <td class="text-right num">${kb.fmtPeso(s.totalVAT)}</td>
                        <td class="text-right num">${kb.fmtPeso(s.totalWithholdingTax || 0)}</td>
                        <td class="text-right num">${kb.fmtPeso(s.combinedGrossSales)}</td>
                        <td></td>
                      </tr>
                    </tfoot>
                  ` : ''}
                </table>
              </div>
            </div>
          </div>
        `;

        kc.renderLineAreaChart(contentEl.querySelector('#rep-chart-sales-trend'), {
          labels: dailySeries.map((d) => d.label || d.date),
          series: [
            { name: 'Order Invoices', values: dailySeries.map((d) => d.invoiced), color: '#1B365D' },
            { name: 'POS Sales', values: dailySeries.map((d) => d.pos), color: '#C86D1F' }
          ],
          valuePrefix: '₱',
          height: 235
        });

        kc.renderDonutChart(contentEl.querySelector('#rep-chart-sales-methods'), {
          items: paymentMethods.map((m, i) => ({
            label: m.label,
            value: m.amount,
            color: ['#1B365D', '#C86D1F', '#0F766E', '#2563EB', '#D97706', '#7C3AED', '#475569'][i % 7]
          })),
          centerLabel: 'Gross Sales',
          valuePrefix: '₱',
          size: 184
        });
      }

      bodyEl.querySelector('#rep-apply-btn').addEventListener('click', () => {
        state.from = bodyEl.querySelector('#rep-from').value || state.from;
        state.to = bodyEl.querySelector('#rep-to').value || state.to;
        state.activePreset = null;
        bodyEl.querySelectorAll('[data-preset]').forEach((p) => p.classList.remove('active'));
        loadSales();
      });

      bodyEl.querySelectorAll('[data-preset]').forEach((b) => {
        b.addEventListener('click', () => {
          const days = Number(b.getAttribute('data-preset'));
          state.activePreset = days;
          state.from = isoDaysAgo(days);
          state.to = kb.todayISO();
          bodyEl.querySelector('#rep-from').value = state.from;
          bodyEl.querySelector('#rep-to').value = state.to;
          bodyEl.querySelectorAll('[data-preset]').forEach((p) =>
            p.classList.toggle('active', Number(p.getAttribute('data-preset')) === days)
          );
          loadSales();
        });
      });

      bodyEl.querySelector('#rep-sales-csv').addEventListener('click', () => {
        if (!state.salesData) {
          kb.toast('Report data is still loading.', 'info');
          return;
        }
        const rows = state.salesData.rows || [];
        kb.downloadCsv(
          `KiloBill_DailySales_${state.from}_to_${state.to}.csv`,
          ['Date', 'Channel', 'ReferenceNo', 'DeliveryReceiptNo', 'DRDate', 'Customer', 'PaymentMethod', 'VatableSales (₱)', 'ChargesTotal (₱)', 'VATRate (%)', 'VATAmount (₱)', 'WithholdingTax (₱)', 'TotalAmount (₱)', 'HandledBy'],
          rows.map((r) => [
            String(r.SaleDate || '').slice(0, 10),
            r.Channel,
            r.ReferenceNo,
            r.DeliveryReceiptNo || '',
            r.DRDate ? String(r.DRDate).slice(0, 10) : '',
            r.CustomerName,
            r.PaymentMethod,
            Number(r.Subtotal || 0).toFixed(2),
            Number(r.ChargesTotal || 0).toFixed(2),
            Number(r.VATRate || 0).toFixed(2),
            Number(r.VATAmount || 0).toFixed(2),
            Number(r.WithholdingTax || 0).toFixed(2),
            Number(r.TotalAmount || 0).toFixed(2),
            r.HandledBy
          ])
        );
        kb.toast(`Daily Sales Report CSV downloaded (${rows.length} row${rows.length === 1 ? '' : 's'}).`, 'success');
      });

      bodyEl.querySelector('#rep-sales-print').addEventListener('click', () => {
        const data = state.salesData;
        if (!data) return;
        const s = data.summary || {};
        const rows = data.rows || [];
        const html = `
          <div class="print-doc">
            ${kb.buildCompanyHeaderHtml('Daily Sales Summary Report', `${kb.fmtDate(state.from)} — ${kb.fmtDate(state.to)}`, `<div class="text-xs text-muted">Generated: ${kb.fmtDateTime(new Date().toISOString())}</div>`)}
            <div class="print-meta-grid">
              <div class="print-box">
                <div><strong>Combined Gross Sales:</strong> <span class="num">${kb.fmtPeso(s.combinedGrossSales)}</span></div>
                <div><strong>Order Invoices:</strong> <span class="num">${kb.fmtPeso(s.invoicedSalesTotal)}</span> (${s.invoiceCount || 0})</div>
              </div>
              <div class="print-box">
                <div><strong>POS Counter Sales:</strong> <span class="num">${kb.fmtPeso(s.posSalesTotal)}</span> (${s.posSaleCount || 0})</div>
                <div><strong>Total VAT Collected:</strong> <span class="num">${kb.fmtPeso(s.totalVAT)}</span></div>
              </div>
            </div>
            <table class="print-table">
              <thead>
                <tr><th>Date</th><th>Channel</th><th>Ref No.</th><th>Customer</th><th>Method</th><th class="text-right">VAT</th><th class="text-right">Total</th></tr>
              </thead>
              <tbody>
                ${rows.map((r) => `
                  <tr>
                    <td>${kb.fmtDate(r.SaleDate)}</td>
                    <td>${kb.esc(r.Channel)}</td>
                    <td class="mono">${kb.esc(r.ReferenceNo)}</td>
                    <td>${kb.esc(r.CustomerName)}</td>
                    <td>${kb.esc(r.PaymentMethod)}</td>
                    <td class="text-right num">${kb.fmtPeso(r.VATAmount)}</td>
                    <td class="text-right num">${kb.fmtPeso(r.TotalAmount)}</td>
                  </tr>
                `).join('')}
              </tbody>
              <tfoot>
                <tr>
                  <td colspan="5" class="text-right"><strong>GRAND TOTAL (${rows.length} transactions)</strong></td>
                  <td class="text-right num"><strong>${kb.fmtPeso(s.totalVAT)}</strong></td>
                  <td class="text-right num"><strong>${kb.fmtPeso(s.combinedGrossSales)}</strong></td>
                </tr>
              </tfoot>
            </table>
          </div>
        `;
        kb.printHtml(`KiloBill Daily Sales Report (${state.from} to ${state.to})`, html, 'a4');
      });

      await loadSales();
    }

    async function renderInventorySummaryTab() {
      bodyEl.innerHTML = `<div class="loading-box"><div class="spinner"></div><span>Generating inventory summary report...</span></div>`;
      const data = await kb.api('GET', '/reports/inventory-summary');
      state.invData = data;
      const s = data.summary || {};
      const items = Array.isArray(data.items) ? data.items : [];
      const lowAlerts = Array.isArray(data.lowStockAlerts) ? data.lowStockAlerts : [];
      const stockChart = Array.isArray(data.stockChart) ? data.stockChart : [];
      const movSummary = Array.isArray(data.movementSummary) ? data.movementSummary : [];
      const recentMov = Array.isArray(data.recentMovements) ? data.recentMovements : [];

      bodyEl.innerHTML = `
        <div class="toolbar">
          <div class="text-muted small">Live FIFO inventory valuation &amp; reorder threshold monitoring</div>
          <div class="toolbar-group">
            <button type="button" class="btn btn-outline btn-sm" id="rep-inv-csv">Export CSV</button>
            <button type="button" class="btn btn-primary btn-sm" id="rep-inv-print">Print Summary</button>
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi-card accent-navy">
            <div class="kpi-label">Active Steel Items</div>
            <div class="kpi-value num">${s.totalActiveItems || 0}</div>
            <div class="kpi-sub">${s.pieceItemCount || 0} Piece · ${s.kgItemCount || 0} Kg · ${s.activeBatchCount || 0} FIFO batches</div>
          </div>
          <div class="kpi-card accent-copper">
            <div class="kpi-label">Pipes in Stock</div>
            <div class="kpi-value num">${kb.fmtQty(s.totalStockPieces || 0, 'Piece')}</div>
            <div class="kpi-sub">Scrap / Bulk: ${kb.fmtQty(s.totalStockKg || 0, 'Kg')}</div>
          </div>
          <div class="kpi-card accent-${s.lowStockCount > 0 ? 'danger' : 'success'}">
            <div class="kpi-label">Low-Stock Reorder Alerts</div>
            <div class="kpi-value num">${s.lowStockCount || 0}</div>
            <div class="kpi-sub">At or below ReorderLevel</div>
          </div>
          <div class="kpi-card accent-success">
            <div class="kpi-label">Estimated Stock Value</div>
            <div class="kpi-value num">${kb.fmtPeso(s.estimatedInventoryValue)}</div>
            <div class="kpi-sub">StockQty × active VAT-inc UnitPrice</div>
          </div>
        </div>

        <div class="grid-asymmetric">
          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Stock Level vs. Reorder Threshold (pcs / kg)</div>
                <div class="card-subtitle">Pipes in pcs · Scrap/Bulk in kg · Crimson bars indicate low stock</div>
              </div>
            </div>
            <div class="card-body"><div id="rep-chart-inv-stock"></div></div>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Movement Activity Summary</div>
                <div class="card-subtitle">Cumulative stock movements by type (mixed pcs/kg)</div>
              </div>
            </div>
            <div class="card-body no-pad">
              <div class="table-wrap">
                <table class="data-table">
                  <thead><tr><th>Type</th><th class="text-right">Count</th><th class="text-right">Net Units</th></tr></thead>
                  <tbody>
                    ${movSummary.length ? movSummary.map((m) => {
                      const netQ = Number(m.NetQuantity ?? m.NetQuantityKg ?? 0);
                      return `
                        <tr>
                          <td>${kb.statusBadge(m.MovementType)}</td>
                          <td class="text-right num">${m.MovementCount}</td>
                          <td class="text-right num font-semibold ${netQ < 0 ? 'text-danger' : 'text-success'}">
                            ${netQ > 0 ? '+' : ''}${kb.fmtNum(netQ, Number.isInteger(netQ) ? 0 : 2)}
                          </td>
                        </tr>
                      `;
                    }).join('') : `<tr><td colspan="3" class="text-center text-muted" style="padding:20px;">No movements recorded.</td></tr>`}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">Active Steel Stock &amp; Reorder Watchlist (${items.length})</div>
              <div class="card-subtitle">${lowAlerts.length} item(s) currently flagged Low Stock</div>
            </div>
          </div>
          <div class="card-body no-pad">
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Steel Item</th>
                    <th>Unit</th>
                    <th>Category &amp; Specs</th>
                    <th class="text-right">Stock Qty</th>
                    <th class="text-right">Reorder Level</th>
                    <th class="text-center">Batches</th>
                    <th class="text-right">Unit Price</th>
                    <th class="text-right">Est. Value</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  ${items.map((it) => `
                    <tr class="${it.StockStatus === 'Low Stock' ? 'row-low-stock' : ''}">
                      <td>
                        <div class="font-semibold text-navy">${kb.esc(it.ItemCode)}</div>
                        <div class="text-xs text-muted">${kb.esc(it.ItemName)}</div>
                      </td>
                      <td>${kb.unitBadge(it)}</td>
                      <td>
                        <div>${kb.esc(it.CategoryName)}</div>
                        <div class="text-xs text-muted num">${kb.esc(formatSpecsSafe(it))}</div>
                      </td>
                      <td class="text-right num font-bold ${it.StockStatus === 'Low Stock' ? 'text-danger' : ''}">${kb.fmtQty(getStockQty(it), it)}</td>
                      <td class="text-right num">${kb.fmtQty(it.ReorderLevel ?? it.ReorderLevelKg, it)}</td>
                      <td class="text-center num">${it.ActiveBatchCount || 0}</td>
                      <td class="text-right num">${kb.fmtUnitPrice(it.CurrentUnitPrice ?? it.CurrentPricePerKg, it)}</td>
                      <td class="text-right num font-semibold">${kb.fmtPeso(it.EstimatedStockValue)}</td>
                      <td>${kb.statusBadge(it.StockStatus)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">Recent Inventory Movements</div>
              <div class="card-subtitle">Latest 50 Receive, Produce, Release, Sale &amp; Adjust ledger entries</div>
            </div>
          </div>
          <div class="card-body no-pad">
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Type</th>
                    <th>Steel Item</th>
                    <th>FIFO Batch</th>
                    <th class="text-right">Qty Delta</th>
                    <th>Ref / Reason</th>
                    <th>Staff</th>
                  </tr>
                </thead>
                <tbody>
                  ${recentMov.slice(0, 25).map((m) => `
                    <tr>
                      <td class="text-xs">${kb.fmtDateTime(m.MovedAt)}</td>
                      <td>${kb.statusBadge(m.MovementType)}</td>
                      <td>
                        <span class="font-semibold">${kb.esc(m.ItemCode)}</span> ${kb.unitBadge(m)}
                        <div class="text-xs text-muted">${kb.esc(m.ItemName)}</div>
                      </td>
                      <td class="mono text-xs">${kb.esc(m.BatchNo || '—')}</td>
                      <td class="text-right num font-semibold ${Number(m.QuantityKg) < 0 ? 'text-danger' : 'text-success'}">
                        ${Number(m.QuantityKg) > 0 ? '+' : '-'}${kb.fmtQty(Math.abs(Number(m.QuantityKg || 0)), m)}
                      </td>
                      <td class="text-xs">${kb.esc(m.ReferenceNo || '')}${m.Reason ? ` — ${kb.esc(m.Reason)}` : ''}</td>
                      <td>${kb.esc(m.MovedByName)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      kc.renderBarChart(bodyEl.querySelector('#rep-chart-inv-stock'), {
        items: stockChart.map((x) => ({
          label: x.code,
          sublabel: x.name,
          value: Number(x.stockQty ?? x.StockQty ?? x.stockKg ?? 0),
          threshold: Number(x.reorderLevel ?? x.ReorderLevel ?? x.reorderLevelKg ?? 0),
          suffix: x.unitLabel ? ' ' + String(x.unitLabel).trim() : (kb.isPieceUnit(x) ? ' pcs' : ' kg')
        })),
        horizontal: true,
        height: Math.max(250, stockChart.length * 42 + 44)
      });

      bodyEl.querySelector('#rep-inv-csv').addEventListener('click', () => {
        kb.downloadCsv(
          `KiloBill_InventorySummary_${kb.todayISO()}.csv`,
          ['ItemCode', 'ItemName', 'BillingUnit', 'Category', 'Specs', 'StockQty', 'ReorderLevel', 'Status', 'ActiveBatches', 'UnitPrice (₱)', 'EstimatedStockValue (₱)'],
          items.map((it) => [
            it.ItemCode,
            it.ItemName,
            kb.getBillingUnit(it),
            it.CategoryName,
            formatSpecsSafe(it),
            kb.fmtQtyPlain(getStockQty(it), it),
            kb.fmtQtyPlain(it.ReorderLevel ?? it.ReorderLevelKg, it),
            it.StockStatus,
            it.ActiveBatchCount || 0,
            Number(it.CurrentUnitPrice ?? it.CurrentPricePerKg ?? 0).toFixed(2),
            Number(it.EstimatedStockValue || 0).toFixed(2)
          ])
        );
        kb.toast(`Inventory Summary CSV downloaded (${items.length} item${items.length === 1 ? '' : 's'}).`, 'success');
      });

      bodyEl.querySelector('#rep-inv-print').addEventListener('click', () => {
        const html = `
          <div class="print-doc">
            ${kb.buildCompanyHeaderHtml('Inventory Summary Report', kb.fmtDate(kb.todayISO()), `<div class="text-xs text-muted">Active SKUs: ${s.totalActiveItems || 0} · Low Stock: ${s.lowStockCount || 0}</div>`)}
            <div class="print-meta-grid">
              <div class="print-box">
                <div><strong>Pipes in Stock:</strong> <span class="num">${kb.fmtQty(s.totalStockPieces || 0, 'Piece')}</span></div>
                <div><strong>Scrap / Bulk Stock:</strong> <span class="num">${kb.fmtQty(s.totalStockKg || 0, 'Kg')}</span> · <strong>Batches:</strong> ${s.activeBatchCount || 0}</div>
              </div>
              <div class="print-box">
                <div><strong>Estimated Inventory Value:</strong> <span class="num">${kb.fmtPeso(s.estimatedInventoryValue)}</span></div>
                <div><strong>Low-Stock Alerts:</strong> ${s.lowStockCount || 0} item(s)</div>
              </div>
            </div>
            <table class="print-table">
              <thead>
                <tr><th>Code</th><th>Steel Item</th><th>Unit</th><th>Category</th><th class="text-right">Stock</th><th class="text-right">Reorder</th><th class="text-right">Est. Value</th><th>Status</th></tr>
              </thead>
              <tbody>
                ${items.map((it) => `
                  <tr>
                    <td class="mono">${kb.esc(it.ItemCode)}</td>
                    <td>${kb.esc(it.ItemName)}</td>
                    <td>${kb.getBillingUnit(it)}</td>
                    <td>${kb.esc(it.CategoryName)}</td>
                    <td class="text-right num">${kb.fmtQty(getStockQty(it), it)}</td>
                    <td class="text-right num">${kb.fmtQty(it.ReorderLevel ?? it.ReorderLevelKg, it)}</td>
                    <td class="text-right num">${kb.fmtPeso(it.EstimatedStockValue)}</td>
                    <td>${kb.esc(it.StockStatus)}</td>
                  </tr>
                `).join('')}
              </tbody>
              <tfoot>
                <tr>
                  <td colspan="4" class="text-right"><strong>TOTAL (${items.length} active SKUs)</strong></td>
                  <td colspan="2" class="text-right num"><strong>${kb.fmtQty(s.totalStockPieces || 0, 'Piece')} / ${kb.fmtQty(s.totalStockKg || 0, 'Kg')}</strong></td>
                  <td class="text-right num"><strong>${kb.fmtPeso(s.estimatedInventoryValue)}</strong></td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        `;
        kb.printHtml(`KiloBill Inventory Summary (${kb.todayISO()})`, html, 'a4');
      });
    }

    async function renderTab() {
      if (state.tab === 'inventory') {
        await renderInventorySummaryTab();
      } else if (state.tab === 'daily-report') {
        if (typeof kb.mountDailyStockReport === 'function') {
          kb.mountDailyStockReport(bodyEl, { state: state.dailyReportState });
        } else {
          bodyEl.innerHTML = `<div class="alert alert-danger">Daily Stock Report module is unavailable.</div>`;
        }
      } else {
        await renderDailySalesTab();
      }
    }

    await renderTab();
  }

  /* ==========================================================================
     SCREEN 12A: USER ACCOUNTS ('users') — Admin / Management
     ========================================================================== */
  async function renderUsersScreen(container) {
    const kb = KB();
    const me = kb.getUser() || {};
    let users = [];
    let roles = [];
    let searchText = '';
    let roleFilter = '';

    container.innerHTML = `
      <div id="users-screen">
        <div class="kpi-grid" id="usr-kpis"></div>
        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">Staff User Accounts &amp; 4-Role RBAC</div>
              <div class="card-subtitle">PBKDF2-SHA512 salted password hashing · Mandatory first-login password change</div>
            </div>
            <div class="toolbar-group">
              <input type="text" id="usr-search" class="search-input" placeholder="Search staff name or username..." />
              <select id="usr-role-filter" class="form-control" style="width:auto;min-width:170px;">
                <option value="">All Roles</option>
              </select>
              <button type="button" class="btn btn-primary" id="usr-create-btn">+ Create User Account</button>
            </div>
          </div>
          <div class="card-body no-pad">
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Staff Name</th>
                    <th>Username</th>
                    <th>Assigned Role</th>
                    <th>Account Status</th>
                    <th>Password Policy</th>
                    <th>Last Login</th>
                    <th class="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody id="usr-tbody">
                  <tr><td colspan="7" class="text-center text-muted" style="padding:26px;">Loading staff accounts...</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;

    const kpisEl = container.querySelector('#usr-kpis');
    const tbody = container.querySelector('#usr-tbody');
    const searchInp = container.querySelector('#usr-search');
    const roleFilterSel = container.querySelector('#usr-role-filter');

    async function loadUsers() {
      const [uRes, rRes] = await Promise.all([
        kb.api('GET', '/users'),
        roles.length ? Promise.resolve(roles) : kb.api('GET', '/roles')
      ]);
      users = Array.isArray(uRes) ? uRes : (uRes.users || []);
      roles = Array.isArray(rRes) ? rRes : (rRes.roles || []);
      if (roleFilterSel && roleFilterSel.options.length <= 1 && roles.length) {
        roleFilterSel.innerHTML = `<option value="">All Roles</option>` +
          roles.map((r) => `<option value="${kb.esc(r.RoleName)}">${kb.esc(r.RoleName)}</option>`).join('');
        roleFilterSel.value = roleFilter;
      }
      renderAll();
    }

    function renderAll() {
      const activeCount = users.filter((u) => u.IsActive).length;
      const mustChangeCount = users.filter((u) => u.MustChangePassword).length;

      kpisEl.innerHTML = `
        <div class="kpi-card accent-navy">
          <div class="kpi-label">Total Staff Accounts</div>
          <div class="kpi-value num">${users.length}</div>
          <div class="kpi-sub"><span>Across ${roles.length || 4} system roles</span></div>
        </div>
        <div class="kpi-card accent-success">
          <div class="kpi-label">Active Accounts</div>
          <div class="kpi-value num">${activeCount}</div>
          <div class="kpi-sub"><span>${users.length - activeCount} deactivated</span></div>
        </div>
        <div class="kpi-card accent-copper">
          <div class="kpi-label">Pending Password Change</div>
          <div class="kpi-value num">${mustChangeCount}</div>
          <div class="kpi-sub"><span>Temporary credentials active</span></div>
        </div>
      `;

      const q = searchText.trim().toLowerCase();
      const filtered = users.filter((u) => {
        const matchRole = !roleFilter || u.RoleName === roleFilter;
        const matchQ = !q ||
          String(u.FullName || '').toLowerCase().includes(q) ||
          String(u.Username || '').toLowerCase().includes(q) ||
          String(u.RoleName || '').toLowerCase().includes(q);
        return matchRole && matchQ;
      });

      if (!filtered.length) {
        tbody.innerHTML = `<tr><td colspan="7" class="text-center text-muted" style="padding:26px;">No staff accounts match your filter.</td></tr>`;
        return;
      }

      tbody.innerHTML = filtered.map((u) => {
        const isSelf = Number(u.UserID) === Number(me.userId);
        return `
          <tr>
            <td>
              <div class="font-semibold text-navy">${kb.esc(u.FullName)} ${isSelf ? '<span class="badge badge-info" style="font-size:10px;padding:1px 6px;">You</span>' : ''}</div>
              <div class="text-xs text-muted">Created ${kb.fmtDate(u.CreatedAt)}</div>
            </td>
            <td class="mono">${kb.esc(u.Username)}</td>
            <td>${kb.roleBadge(u.RoleName)}</td>
            <td>${kb.statusBadge(u.IsActive ? 'Active' : 'Inactive')}</td>
            <td>
              ${u.MustChangePassword
                ? '<span class="badge badge-warning">Must Change on Login</span>'
                : '<span class="badge badge-success">Personal Password Set</span>'}
            </td>
            <td class="text-xs text-muted num">${u.LastLoginAt ? kb.fmtDateTime(u.LastLoginAt) : 'Never signed in'}</td>
            <td class="text-right">
              <div class="action-btns">
                <button type="button" class="btn btn-outline btn-xs" data-reset-user="${u.UserID}" ${isSelf ? 'disabled title="Use Change Password in the topbar to update your own password"' : ''}>Reset Password</button>
                <button type="button" class="btn ${u.IsActive ? 'btn-danger-outline' : 'btn-success'} btn-xs"
                        data-toggle-user="${u.UserID}" ${isSelf ? 'disabled title="Cannot deactivate your own account"' : ''}>
                  ${u.IsActive ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            </td>
          </tr>
        `;
      }).join('');

      tbody.querySelectorAll('[data-reset-user]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const target = users.find((x) => Number(x.UserID) === Number(btn.getAttribute('data-reset-user')));
          if (target) openResetPasswordModal(target);
        });
      });

      tbody.querySelectorAll('[data-toggle-user]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const target = users.find((x) => Number(x.UserID) === Number(btn.getAttribute('data-toggle-user')));
          if (!target) return;
          btn.disabled = true;
          try {
            await kb.api('PATCH', `/users/${target.UserID}/status`, { isActive: !target.IsActive });
            kb.toast(`${target.Username} is now ${!target.IsActive ? 'Active' : 'Inactive'}.`, 'success');
            await loadUsers();
          } catch (err) {
            kb.toast(err.message, 'error');
            btn.disabled = false;
          }
        });
      });
    }

    function openCreateUserModal() {
      kb.openModal({
        title: 'Create New Staff Account',
        subtitle: 'Creates a role-scoped user with mandatory password update on first login',
        size: 'md',
        bodyHtml: `
          <form id="create-user-form" class="form-grid" novalidate>
            <div class="form-group">
              <label class="form-label" for="cu-fullname">Full Name <span class="req">*</span></label>
              <input id="cu-fullname" type="text" class="form-control" placeholder="e.g. Marco A. Dela Cruz" required />
            </div>
            <div class="form-grid-2">
              <div class="form-group">
                <label class="form-label" for="cu-username">Username <span class="req">*</span></label>
                <input id="cu-username" type="text" class="form-control" placeholder="e.g. mdelacruz" required />
              </div>
              <div class="form-group">
                <label class="form-label" for="cu-role">Role <span class="req">*</span></label>
                <select id="cu-role" class="form-control" required>
                  ${roles.map((r) => `<option value="${r.RoleID}">${kb.esc(r.RoleName)}</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="form-group">
              <label class="form-label" for="cu-pwd">Temporary Password (min 8 characters) <span class="req">*</span></label>
              <input id="cu-pwd" type="text" class="form-control mono" placeholder="e.g. TempPass@2026" minlength="8" required />
            </div>
            <div id="cu-err" class="alert alert-danger hidden"></div>
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
          <button type="button" class="btn btn-primary" id="cu-save-btn">Create Account</button>
        `,
        onMount: (modalEl) => {
          const formEl = modalEl.querySelector('#create-user-form');
          const saveBtn = modalEl.querySelector('#cu-save-btn');
          const errEl = modalEl.querySelector('#cu-err');
          const doCreate = async () => {
            errEl.classList.add('hidden');
            const fullName = modalEl.querySelector('#cu-fullname').value.trim();
            const username = modalEl.querySelector('#cu-username').value.trim();
            const roleId = Number(modalEl.querySelector('#cu-role').value);
            const tempPassword = modalEl.querySelector('#cu-pwd').value;

            if (!fullName || !username || !roleId || tempPassword.length < 8) {
              errEl.textContent = 'Complete all fields and provide a temporary password of at least 8 characters.';
              errEl.classList.remove('hidden');
              return;
            }

            saveBtn.disabled = true;
            try {
              await kb.api('POST', '/users', { fullName, username, roleId, tempPassword });
              kb.closeModal();
              kb.toast(`Created user "${username}" (must change password on first login).`, 'success');
              await loadUsers();
            } catch (err) {
              errEl.textContent = err.message;
              errEl.classList.remove('hidden');
              saveBtn.disabled = false;
            }
          };
          saveBtn.addEventListener('click', doCreate);
          if (formEl) {
            formEl.addEventListener('submit', (ev) => {
              ev.preventDefault();
              doCreate();
            });
          }
        }
      });
    }

    function openResetPasswordModal(targetUser) {
      kb.openModal({
        title: `Reset Password — ${targetUser.FullName}`,
        subtitle: `Username: ${targetUser.Username} · Role: ${targetUser.RoleName}`,
        size: 'sm',
        bodyHtml: `
          <form id="reset-pwd-form" class="form-grid" novalidate>
            <div class="alert alert-warning" style="margin-bottom:0;">
              <div>
                Resetting password for <strong>${kb.esc(targetUser.Username)}</strong> immediately signs out active sessions and requires a password change on next login.
              </div>
            </div>
            <div class="form-group">
              <label class="form-label" for="rp-temp">New Temporary Password (min 8 chars) <span class="req">*</span></label>
              <input id="rp-temp" type="text" class="form-control mono" placeholder="e.g. Reset@2026" minlength="8" required />
            </div>
            <div id="rp-err" class="alert alert-danger hidden"></div>
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
          <button type="button" class="btn btn-primary" id="rp-save-btn">Reset Password</button>
        `,
        onMount: (modalEl) => {
          const formEl = modalEl.querySelector('#reset-pwd-form');
          const btn = modalEl.querySelector('#rp-save-btn');
          const errEl = modalEl.querySelector('#rp-err');
          const doReset = async () => {
            errEl.classList.add('hidden');
            const tempPassword = modalEl.querySelector('#rp-temp').value;
            if (tempPassword.length < 8) {
              errEl.textContent = 'Temporary password must be at least 8 characters long.';
              errEl.classList.remove('hidden');
              return;
            }
            btn.disabled = true;
            try {
              await kb.api('POST', `/users/${targetUser.UserID}/reset-password`, { tempPassword });
              kb.closeModal();
              kb.toast(`Password reset for ${targetUser.Username}.`, 'success');
              await loadUsers();
            } catch (err) {
              errEl.textContent = err.message;
              errEl.classList.remove('hidden');
              btn.disabled = false;
            }
          };
          btn.addEventListener('click', doReset);
          if (formEl) {
            formEl.addEventListener('submit', (ev) => {
              ev.preventDefault();
              doReset();
            });
          }
        }
      });
    }

    searchInp.addEventListener('input', () => {
      searchText = searchInp.value;
      renderAll();
    });
    roleFilterSel.addEventListener('change', () => {
      roleFilter = roleFilterSel.value;
      renderAll();
    });
    container.querySelector('#usr-create-btn').addEventListener('click', openCreateUserModal);
    await loadUsers();
  }

  /* ==========================================================================
     SCREEN 12B: IMMUTABLE AUDIT LOG ('audit-log') — Admin / Management
     ========================================================================== */
  async function renderAuditLogScreen(container) {
    const kb = KB();
    const state = {
      tableName: '',
      actionType: '',
      from: '',
      to: '',
      q: '',
      logs: []
    };

    const tables = [
      'UserAccount', 'Customer', 'SteelItem', 'ItemCategory', 'PriceList',
      'CustomerOrder', 'OrderItem', 'WarehouseRelease', 'ReleaseItem',
      'Invoice', 'Payment', 'BillingDispute', 'AdjustmentMemo', 'Sale',
      'StockBatch', 'InventoryMovement'
    ];

    container.innerHTML = `
      <div id="audit-log-screen">
        <div class="card">
          <div class="card-header">
            <div class="toolbar-group">
              <select id="aud-table" class="form-control" style="width:auto;min-width:165px;">
                <option value="">All Tables</option>
                ${tables.map((t) => `<option value="${t}">${t}</option>`).join('')}
              </select>
              <select id="aud-action" class="form-control" style="width:auto;">
                <option value="">All Actions</option>
                <option value="Insert">Insert</option>
                <option value="Update">Update</option>
                <option value="Delete">Delete</option>
              </select>
              <input type="date" id="aud-from" class="form-control" style="width:auto;" title="From date" />
              <input type="date" id="aud-to" class="form-control" style="width:auto;" title="To date" />
              <input type="text" id="aud-q" class="search-input" placeholder="Search staff or payload..." />
              <button type="button" class="btn btn-navy btn-sm" id="aud-filter-btn">Filter</button>
              <button type="button" class="btn btn-ghost btn-sm" id="aud-reset-btn">Reset</button>
            </div>
            <button type="button" class="btn btn-outline btn-sm" id="aud-csv-btn">Export CSV</button>
          </div>
          <div class="card-body no-pad">
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Timestamp</th>
                    <th>User &amp; Role</th>
                    <th>Table</th>
                    <th>Record ID</th>
                    <th>Action</th>
                    <th>Change Details</th>
                    <th class="text-right">Before / After Diff</th>
                  </tr>
                </thead>
                <tbody id="aud-tbody">
                  <tr><td colspan="8" class="text-center text-muted" style="padding:28px;">Loading audit ledger...</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;

    const tbody = container.querySelector('#aud-tbody');

    function openAuditDiffModal(row) {
      const oldJson = safePrettyJson(row.OldValue);
      const newJson = safePrettyJson(row.NewValue);
      kb.openModal({
        title: `Audit Record #${row.AuditID} — ${row.TableName} (#${row.RecordID})`,
        subtitle: `${row.ActionType} by ${row.FullName} (${row.Username} · ${row.RoleName}) on ${kb.fmtDateTime(row.ChangedAt)}`,
        size: 'lg',
        bodyHtml: `
          <div class="trend-summary-strip" style="grid-template-columns:repeat(3,minmax(0,1fr));">
            <div class="trend-stat-box">
              <div class="trend-stat-label">Target Table &amp; Record</div>
              <div class="trend-stat-value mono" style="font-size:14px;">${kb.esc(row.TableName)} #${row.RecordID}</div>
            </div>
            <div class="trend-stat-box">
              <div class="trend-stat-label">Action Type</div>
              <div class="trend-stat-value" style="margin-top:5px;">${kb.statusBadge(row.ActionType)}</div>
            </div>
            <div class="trend-stat-box">
              <div class="trend-stat-label">Actor</div>
              <div class="trend-stat-value" style="font-size:14px;">${kb.esc(row.FullName)}</div>
              <div class="trend-stat-sub">${kb.esc(row.RoleName)}</div>
            </div>
          </div>
          <div class="diff-grid">
            <div>
              <div class="diff-panel-label">Old Value (Before)</div>
              <div class="diff-panel" style="max-height:360px;">${kb.esc(oldJson)}</div>
            </div>
            <div>
              <div class="diff-panel-label">New Value (After)</div>
              <div class="diff-panel" style="max-height:360px;">${kb.esc(newJson)}</div>
            </div>
          </div>
        `,
        footerHtml: `
          <button type="button" class="btn btn-outline btn-sm" id="aud-copy-diff-btn">Copy JSON Diff</button>
          <button type="button" class="btn btn-secondary" data-modal-close>Close</button>
        `,
        onMount: (modalEl) => {
          const copyBtn = modalEl.querySelector('#aud-copy-diff-btn');
          if (copyBtn) {
            copyBtn.addEventListener('click', () => {
              const payload = JSON.stringify({
                AuditID: row.AuditID,
                ChangedAt: row.ChangedAt,
                Actor: `${row.FullName} (${row.Username})`,
                TableName: row.TableName,
                RecordID: row.RecordID,
                ActionType: row.ActionType,
                OldValue: row.OldValue,
                NewValue: row.NewValue
              }, null, 2);
              if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(payload)
                  .then(() => kb.toast('Audit JSON copied to clipboard.', 'success'))
                  .catch(() => kb.toast('Clipboard copy unavailable in this browser context.', 'info'));
              } else {
                kb.toast('Clipboard copy unavailable in this browser context.', 'info');
              }
            });
          }
        }
      });
    }

    function summarizeAuditRow(row) {
      const tryParse = (v) => {
        if (!v) return null;
        if (typeof v === 'object') return v;
        try { return JSON.parse(String(v)); } catch (_) { return null; }
      };
      const oldObj = tryParse(row.OldValue);
      const newObj = tryParse(row.NewValue);
      const act = String(row.ActionType || '').toLowerCase();

      if (act === 'update' && oldObj && newObj) {
        const changes = [];
        const keys = Array.from(new Set([...Object.keys(oldObj), ...Object.keys(newObj)]));
        for (const k of keys) {
          if (['PasswordHash', 'CreatedAt', 'LastLoginAt'].includes(k)) continue;
          const ov = oldObj[k];
          const nv = newObj[k];
          if (JSON.stringify(ov) !== JSON.stringify(nv)) {
            changes.push(`${k}: ${ov ?? '—'} → ${nv ?? '—'}`);
          }
          if (changes.length >= 3) break;
        }
        if (changes.length) return changes.join(' · ');
      }
      const src = newObj || oldObj;
      if (src && typeof src === 'object') {
        const parts = [];
        const pickKeys = ['OrderNo', 'InvoiceNo', 'DeliveryReceiptNo', 'MemoNo', 'ReceiptNo', 'BatchNo', 'CustomerName', 'Username', 'ItemCode', 'BillingUnit', 'UnitPrice', 'PricePerKg', 'StockQty', 'OrderedQty', 'DiscountPct', 'DRDate', 'TotalAmount', 'Amount', 'AmountReceived', 'WithholdingTax', 'QuantityKg', 'Status', 'Action', 'Reason', 'IsActive', 'MustChangePassword'];
        for (const k of pickKeys) {
          if (src[k] !== undefined && src[k] !== null && src[k] !== '') {
            const val = typeof src[k] === 'object' ? JSON.stringify(src[k]) : String(src[k]);
            parts.push(`${k}: ${val.length > 42 ? val.slice(0, 42) + '…' : val}`);
            if (parts.length >= 3) break;
          }
        }
        if (parts.length) return parts.join(' · ');
      }
      return `${row.ActionType} on ${row.TableName} #${row.RecordID}`;
    }

    async function loadLogs() {
      if (state.from && state.to && state.from > state.to) {
        kb.toast('From date cannot be later than To date.', 'warning');
        tbody.innerHTML = `<tr><td colspan="8" class="text-center text-danger" style="padding:24px;">Invalid date range: From date cannot be later than To date.</td></tr>`;
        return;
      }
      tbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted" style="padding:24px;">Loading...</td></tr>`;
      const qs = new URLSearchParams();
      if (state.tableName) qs.set('tableName', state.tableName);
      if (state.actionType) qs.set('actionType', state.actionType);
      if (state.from) qs.set('from', state.from);
      if (state.to) qs.set('to', state.to);
      if (state.q.trim()) qs.set('q', state.q.trim());

      let res;
      try {
        res = await kb.api('GET', `/audit-logs?${qs.toString()}`);
      } catch (err) {
        tbody.innerHTML = `<tr><td colspan="8" class="text-center text-danger" style="padding:24px;">${kb.esc(err.message)}</td></tr>`;
        return;
      }
      state.logs = Array.isArray(res) ? res : (res.logs || []);

      if (!state.logs.length) {
        tbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted" style="padding:28px;">No audit records match your filters.</td></tr>`;
        return;
      }

      tbody.innerHTML = state.logs.map((row) => `
        <tr>
          <td class="mono text-muted">#${row.AuditID}</td>
          <td class="text-xs num">${kb.fmtDateTime(row.ChangedAt)}</td>
          <td>
            <div class="font-semibold text-navy">${kb.esc(row.FullName)}</div>
            <div class="text-xs text-muted">${kb.esc(row.Username)} · ${kb.esc(row.RoleName)}</div>
          </td>
          <td class="mono font-semibold text-navy">${kb.esc(row.TableName)}</td>
          <td class="mono num">#${row.RecordID}</td>
          <td>${kb.statusBadge(row.ActionType)}</td>
          <td class="text-xs" style="max-width:300px;color:#334155;">${kb.esc(summarizeAuditRow(row))}</td>
          <td class="text-right">
            <div class="action-btns">
              <button type="button" class="btn btn-outline btn-xs" data-view-diff="${row.AuditID}">View JSON Diff</button>
            </div>
          </td>
        </tr>
      `).join('');

      tbody.querySelectorAll('[data-view-diff]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = Number(btn.getAttribute('data-view-diff'));
          const found = state.logs.find((r) => Number(r.AuditID) === id);
          if (found) openAuditDiffModal(found);
        });
      });
    }

    const applyFilters = () => {
      state.tableName = container.querySelector('#aud-table').value;
      state.actionType = container.querySelector('#aud-action').value;
      state.from = container.querySelector('#aud-from').value;
      state.to = container.querySelector('#aud-to').value;
      state.q = container.querySelector('#aud-q').value;
      loadLogs();
    };

    container.querySelector('#aud-filter-btn').addEventListener('click', applyFilters);
    container.querySelector('#aud-table').addEventListener('change', applyFilters);
    container.querySelector('#aud-action').addEventListener('change', applyFilters);

    container.querySelector('#aud-reset-btn').addEventListener('click', () => {
      container.querySelector('#aud-table').value = '';
      container.querySelector('#aud-action').value = '';
      container.querySelector('#aud-from').value = '';
      container.querySelector('#aud-to').value = '';
      container.querySelector('#aud-q').value = '';
      applyFilters();
    });

    container.querySelector('#aud-q').addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        applyFilters();
      }
    });

    container.querySelector('#aud-csv-btn').addEventListener('click', () => {
      kb.downloadCsv(
        `KiloBill_AuditLog_${kb.todayISO()}.csv`,
        ['AuditID', 'ChangedAt', 'Username', 'FullName', 'RoleName', 'TableName', 'RecordID', 'ActionType', 'OldValue', 'NewValue'],
        state.logs.map((r) => [
          r.AuditID, r.ChangedAt, r.Username, r.FullName, r.RoleName,
          r.TableName, r.RecordID, r.ActionType, r.OldValue || '', r.NewValue || ''
        ])
      );
      kb.toast(`Audit Log CSV exported (${state.logs.length} row${state.logs.length === 1 ? '' : 's'}).`, 'success');
    });

    await loadLogs();
  }

  /* ==========================================================================
     SCREEN 12C: BILINGUAL AI BILLING ASSISTANT ('ai-assistant') — All 4 Roles
     ========================================================================== */
  async function renderAIAssistantScreen(container, params) {
    const kb = KB();
    const user = kb.getUser() || {};
    const roleName = user.roleName || user.RoleName || 'Staff';

    const state = {
      starters: [],
      allowedViews: [],
      mode: 'offline-bilingual',
      liveAiConfigured: false,
      provider: null,
      model: null,
      queryMode: 'smart',
      sessionTokensUsed: 0,
      sessionGroqCalls: 0,
      history: [],
      exchanges: [],
      activeHistoryId: null,
      isAsking: false,
      loadingHistoryId: null
    };

    function formatProviderLabel(provider) {
      const p = String(provider || '').trim().toLowerCase();
      if (p === 'groq') return 'Groq';
      if (p === 'openai') return 'OpenAI';
      if (p === 'gemini') return 'Gemini';
      return 'Live AI';
    }

    function formatEngineMetaTag(res) {
      const eng = String(res && res.engine ? res.engine : 'offline').trim().toLowerCase();
      if ((res && res.fromHistory) || eng === 'history') {
        return `<span class="badge ai-history-badge" title="Loaded from Query History without calling external AI or creating a duplicate log entry">From History &middot; 0 tokens</span>`;
      }
      const tokens = Number(res && res.tokensUsed ? res.tokensUsed : 0);
      const cached = Boolean(res && res.cached);
      if (eng !== 'offline') {
        const label = `${formatProviderLabel(eng)} AI`;
        if (cached) {
          return `<span class="badge" style="background:#ECFEFF;color:#0E7490;border:1px solid #A5F3FC;font-size:11px;font-weight:600;" title="Served from 5-minute response cache (0 tokens consumed)">${kb.esc(label)} &middot; Cached (0 tokens)</span>`;
        }
        return `<span class="badge" style="background:#EEF2FF;color:#3730A3;border:1px solid #C7D2FE;font-size:11px;font-weight:600;" title="Live ${kb.esc(label)} response${res && res.model ? ` (${kb.esc(res.model)})` : ''}">${kb.esc(label)} &middot; ${tokens.toLocaleString('en-PH')} tokens</span>`;
      }
      return `<span class="badge" style="background:var(--surface);color:var(--muted);border:1px solid var(--border);font-size:11px;font-weight:600;" title="Handled locally at 0 external API tokens">Local Engine &middot; 0 tokens</span>`;
    }

    function resolveRowNavigation(linkTarget, row) {
      if (!linkTarget || !linkTarget.type || !linkTarget.idField) return null;
      const recId = row[linkTarget.idField];
      if (recId === undefined || recId === null) return null;

      const t = linkTarget.type;
      if (t === 'invoice') {
        if (kb.hasRole('Billing Clerk')) return { screen: 'invoices', params: { openId: recId, highlightId: recId } };
        if (kb.hasRole('Accounting Staff')) return { screen: 'receivables', params: { openId: recId, highlightId: recId } };
        if (kb.hasRole('Admin / Management')) return { screen: 'reports', params: { tab: 'daily-sales' } };
        return null;
      }
      if (t === 'order') {
        if (kb.hasRole('Billing Clerk')) return { screen: 'orders', params: { openId: recId, highlightId: recId } };
        if (kb.hasRole('Admin / Management')) return { screen: 'price-list', params: { tab: 'overrides', openId: recId } };
        return null;
      }
      if (t === 'customer') {
        if (kb.hasRole('Billing Clerk', 'Accounting Staff')) return { screen: 'customers', params: { openId: recId, highlightId: recId } };
        if (kb.hasRole('Admin / Management')) return { screen: 'reports', params: { tab: 'daily-sales' } };
        return null;
      }
      if (t === 'item') {
        if (kb.hasRole('Warehouse Staff', 'Admin / Management')) return { screen: 'inventory', params: { openId: recId, highlightId: recId } };
        if (kb.hasRole('Billing Clerk')) return { screen: 'price-list', params: { openId: recId } };
        return null;
      }
      if (t === 'dispute') {
        if (kb.hasRole('Billing Clerk', 'Accounting Staff', 'Admin / Management')) return { screen: 'disputes', params: { openId: recId, highlightId: recId } };
        return null;
      }
      if (t === 'sale') {
        if (kb.hasRole('Billing Clerk')) return { screen: 'pos', params: { openId: recId, highlightId: recId } };
        if (kb.hasRole('Admin / Management')) return { screen: 'reports', params: { tab: 'daily-sales' } };
        return null;
      }
      return null;
    }

    const AI_HEADER_LABELS = {
      itemcode: 'Item Code',
      itemname: 'Item Name',
      categoryname: 'Category',
      billingunit: 'Unit',
      nominalsize: 'Size',
      schedulegauge: 'Schedule / Gauge',
      endtype: 'End Type',
      lengthm: 'Length',
      standardweightkg: 'Std. Wt (kg/pc)',
      stockqty: 'Stock Qty',
      reorderlevel: 'Reorder Level',
      stockstatus: 'Status',
      activebatchcount: 'Batches',
      oldestactivebatchno: 'Oldest Batch',
      oldestactivebatchremainingqty: 'Batch Rem.',
      oldestactivebatchdate: 'Batch Date',
      pendingorderqty: 'Pending Qty',
      currentunitprice: 'Unit Price',
      unitprice: 'Unit Price',
      estimatedstockvalue: 'Est. Stock Value',
      customercode: 'Code',
      customername: 'Customer',
      customerdisplayname: 'Customer',
      walkincustomername: 'Walk-In Buyer',
      salesmanname: 'Salesman',
      deliveryaddress: 'Delivery Address',
      invoiceno: 'Invoice No.',
      orderno: 'Order No.',
      receiptno: 'Counter SI No.',
      deliveryreceiptno: 'DR No.',
      batchno: 'Batch No.',
      invoicedate: 'Invoice Date',
      drdate: 'DR Date',
      duedate: 'Due Date',
      orderdate: 'Order Date',
      saledate: 'Sale Date',
      paymentdate: 'Payment Date',
      effectivedate: 'Effective Date',
      invoicecount: 'Invoices',
      linecount: 'Lines',
      releasecount: 'DRs',
      paymentcount: 'Payments',
      opendisputecount: 'Open Disputes',
      totalinvoiced: 'Total Invoiced',
      totalpaid: 'Total Paid',
      paidtotal: 'Paid Total',
      totalremainingbalance: 'Remaining Balance',
      remainingbalance: 'Remaining Balance',
      totalamount: 'Total Amount',
      subtotal: 'Vatable Sales',
      vatamount: '12% VAT',
      vatrate: 'VAT %',
      withholdingtax: '1% EWT',
      withholdingtotal: 'Total EWT',
      invoicewithholdingtax: 'Invoice EWT',
      creditmemototal: 'Credit Memos',
      debitmemototal: 'Debit Memos',
      amountreceived: 'Amount Paid',
      daysoverdue: 'Days Overdue',
      paymentstatus: 'Status',
      orderstatus: 'Status',
      disputestatus: 'Status',
      batchstatus: 'Status',
      agingbucket: 'Aging Bucket',
      paymentmethod: 'Payment Method',
      fulfillmenttype: 'Fulfillment',
      credittermdays: 'Terms (d)',
      creditlimit: 'Credit Limit',
      isvat_exempt: 'VAT Exempt',
      isvatexempt: 'VAT Exempt',
      quantitykg: 'Batch Qty',
      remainingkg: 'Remaining',
      consumedkg: 'Consumed',
      sourcetype: 'Source'
    };

    const AI_HIDDEN_PK_COLS = new Set([
      'itemid', 'customerid', 'invoiceid', 'orderid', 'saleid', 'disputeid', 'batchid', 'paymentid', 'releaseid', 'categoryid', 'priceid'
    ]);

    function formatAiHeader(col) {
      const k = String(col || '').trim().toLowerCase();
      if (AI_HEADER_LABELS[k]) return AI_HEADER_LABELS[k];
      return String(col || '')
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/_/g, ' ')
        .replace(/\b\w/g, (m) => m.toUpperCase());
    }

    function aiCellClass(col) {
      const c = String(col || '').toLowerCase();
      if (/(itemname|customername|customerdisplayname|categoryname|description|deliveryaddress|reason)/.test(c)) {
        return 'ai-col-wide';
      }
      return 'ai-col-nowrap';
    }

    function formatAiCell(col, val, row) {
      const c = String(col).toLowerCase();
      if (val === null || val === undefined || val === '') {
        if (c === 'creditlimit') {
          return '<span class="badge badge-info" style="font-size:10.5px;padding:1px 6px;">No Fixed Limit</span>';
        }
        return '<span class="text-muted">—</span>';
      }
      const rowUnit = row && (row.BillingUnit || row.billingUnit) ? (row.BillingUnit || row.billingUnit) : null;
      if (c === 'billingunit') {
        return kb.unitBadge(val);
      }
      if (typeof val === 'number') {
        if (/unitprice|priceperkg/i.test(c)) {
          return `<span class="num font-semibold text-navy">${rowUnit ? kb.fmtUnitPrice(val, rowUnit) : kb.fmtPeso(val)}</span>`;
        }
        if (/discountpct|pct$/i.test(c)) {
          return `<span class="num">${kb.fmtNum(val, 2)}%</span>`;
        }
        if (
          /(amount|total|balance|price|subtotal|vat|ewt|withholding|credit|debit|value|limit|bucket|received|tendered|change|invoiced|paid)/i.test(c) &&
          !/(count|days|kg|qty|rate|pct)$/i.test(c) &&
          !AI_HIDDEN_PK_COLS.has(c)
        ) {
          return `<span class="num font-semibold">${kb.fmtPeso(val)}</span>`;
        }
        if (/stockqty|reorderlevel|orderedqty|remainingqty|batchremainingqty|pendingorderqty|quantity$/i.test(c)) {
          return `<span class="num">${rowUnit ? kb.fmtQty(val, rowUnit) : kb.fmtNum(val, Number.isInteger(val) ? 0 : 2)}</span>`;
        }
        if (/kg$/i.test(c) || c.includes('weight')) {
          return `<span class="num">${rowUnit && c !== 'standardweightkg' ? kb.fmtQty(val, rowUnit) : kb.fmtKg(val)}</span>`;
        }
        if (/rate$/i.test(c)) {
          return `<span class="num">${kb.fmtNum(val, 2)}%</span>`;
        }
        if (/mm$/i.test(c)) {
          return `<span class="num">${kb.fmtNum(val, 2)} mm</span>`;
        }
        if (/lengthm$/i.test(c)) {
          return `<span class="num">${kb.fmtNum(val, 2)} m</span>`;
        }
        return `<span class="num">${kb.fmtNum(val, Number.isInteger(val) ? 0 : 2)}</span>`;
      }
      if (/(status|bucket|type|paymentmethod)$/i.test(c) && String(val).length <= 24) {
        return kb.statusBadge(val);
      }
      if (/date|at$/i.test(c) && /^\d{4}-\d{2}-\d{2}/.test(String(val))) {
        return String(val).includes('T') && String(val).length > 10 && !String(val).endsWith('00:00:00.000Z')
          ? kb.fmtDateTime(val)
          : kb.fmtDate(String(val).slice(0, 10));
      }
      return kb.esc(val);
    }

    const ROLE_STARTERS = {
      'Billing Clerk': [
        'Paano gumawa ng Sales Invoice?',
        'Magkano ang 2 inch GI pipe?',
        'Sino pa ang may utang na lampas 30 days?',
        'Show unverified warehouse releases',
        'Saan makikita ang price list?'
      ],
      'Accounting Staff': [
        'Paano mag-record ng bayad at EWT?',
        'Sino pa ang may utang na lampas 30 days?',
        'Show receivables aging breakdown by bucket',
        'Show open billing disputes'
      ],
      'Warehouse Staff': [
        'Paano mag-submit ng Warehouse Release?',
        'Which steel items are low on stock?',
        'May stock pa ba ng 4 inch black iron?',
        'Show pending orders waiting for release'
      ],
      'Admin / Management': [
        'Paano mag-update ng weekly price list?',
        'Show top overdue customers',
        'Magkano ang benta sa POS?',
        'Which steel items are low on stock?'
      ]
    };

    const SCREEN_ALIAS = {
      releases: 'verify-quantity',
      'verify-releases': 'verify-quantity',
      verify: 'verify-quantity',
      invoicing: 'invoices',
      prices: 'price-list',
      pricelist: 'price-list',
      audit: 'audit-log',
      auditlog: 'audit-log',
      ai: 'ai-assistant'
    };

    function normalizeNavScreen(screenId) {
      const raw = String(screenId || '').trim();
      if (!raw) return 'dashboard';
      return SCREEN_ALIAS[raw.toLowerCase()] || raw;
    }

    function formatAiAnswerHtml(rawText) {
      const text = String(rawText || '').trim();
      if (!text) return '';
      const applyInlineBold = (escapedStr) =>
        escapedStr.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

      const lines = text.split(/\r?\n/);
      const htmlParts = [];
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        const stepMatch = line.match(/^(\d+\.)\s+(.*)$/);
        if (stepMatch) {
          htmlParts.push(
            `<div class="ai-answer-step"><span class="ai-step-marker">${kb.esc(stepMatch[1])}</span><span>${applyInlineBold(kb.esc(stepMatch[2]))}</span></div>`
          );
          continue;
        }
        const bulletMatch = line.match(/^[-•*]\s+(.*)$/);
        if (bulletMatch) {
          htmlParts.push(
            `<div class="ai-answer-step"><span class="ai-step-marker">&bull;</span><span>${applyInlineBold(kb.esc(bulletMatch[1]))}</span></div>`
          );
          continue;
        }
        htmlParts.push(`<div class="ai-answer-line">${applyInlineBold(kb.esc(line))}</div>`);
      }
      return htmlParts.join('');
    }

    const EMPTY_FEED_HTML = `
      <div class="card">
        <div class="card-body empty-state">
          <div class="empty-state-title">Ask KiloBill AI Assistant</div>
          <div class="empty-state-desc">Click any suggested prompt above or type your own question in <strong>English</strong>, <strong>Filipino</strong>, or <strong>Taglish</strong> for step-by-step navigation help or live pricing, stock, order, and receivables lookup.</div>
        </div>
      </div>
    `;

    container.innerHTML = `
      <div id="ai-assistant-screen">
        <div class="ai-banner">
          <div class="ai-banner-top">
            <div>
              <div style="font-size:18px;font-weight:800;margin-bottom:3px;">AI Billing &amp; Operations Assistant</div>
              <div style="font-size:13px;color:#DBE5F1;">Ask how to use any module or look up live pricing, stock, and receivables in <strong>English</strong>, <strong>Filipino</strong>, or <strong>Taglish</strong>.</div>
            </div>
            <div class="flex flex-wrap gap-2 items-center">
              <span class="ai-readonly-badge">
                <span class="status-dot-live"></span>
                Read-Only &middot; ${kb.esc(roleName)}
              </span>
              <span id="ai-views-count" class="badge badge-navy" style="background:rgba(255,255,255,0.14);color:#FFF;border-color:rgba(255,255,255,0.22);">Loading scope...</span>
              <button type="button" id="ai-clear-btn" class="btn welcome-btn-ghost btn-xs" title="Clear current conversation">Clear / New Chat</button>
            </div>
          </div>
          <div id="ai-engine-bar" style="width:100%;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding-top:10px;border-top:1px solid rgba(255,255,255,0.14);">
            <div class="flex flex-wrap gap-2 items-center">
              <span id="ai-engine-pill" class="badge" style="background:rgba(255,255,255,0.14);color:#F8FAFC;border:1px solid rgba(255,255,255,0.22);font-size:11.5px;font-weight:600;padding:4px 10px;">Built-In Offline Engine</span>
              <span id="ai-session-tokens-pill" class="badge" style="display:none;background:rgba(15,23,42,0.28);color:#E2E8F0;border:1px solid rgba(255,255,255,0.18);font-size:11.5px;font-weight:600;padding:4px 10px;">Session: 0 tokens</span>
            </div>
            <div id="ai-mode-toggle" style="display:none;align-items:center;gap:4px;background:rgba(15,23,42,0.3);border:1px solid rgba(255,255,255,0.2);border-radius:999px;padding:3px;">
              <button type="button" data-ai-mode="smart" style="border:none;border-radius:999px;padding:4px 11px;font-size:11.5px;font-weight:600;cursor:pointer;transition:all 0.14s ease;" title="Handles common questions locally at 0 tokens and uses live AI for complex or open-ended queries">Smart Token-Saver</button>
              <button type="button" data-ai-mode="live" style="border:none;border-radius:999px;padding:4px 11px;font-size:11.5px;font-weight:600;cursor:pointer;transition:all 0.14s ease;" title="Routes natural-language questions directly to live AI with automatic offline fallback">Live Groq Demo</button>
            </div>
          </div>
        </div>

        <div class="ai-layout">
          <div style="min-width:0;">
            <div class="ai-starters" id="ai-starters-wrap"></div>

            <form id="ai-query-form" class="ai-input-bar">
              <input id="ai-question-input" type="text" placeholder="Ask a question in English, Filipino, or Taglish (e.g. &quot;Paano gumawa ng Sales Invoice?&quot; or &quot;Magkano ang 2 inch GI pipe?&quot;)..." autocomplete="off" />
              <button type="submit" id="ai-submit-btn" class="btn btn-primary">Ask KiloBill AI</button>
            </form>

            <div id="ai-feed" class="ai-feed">${EMPTY_FEED_HTML}</div>
          </div>

          <div class="card ai-history-card">
            <div class="card-header">
              <div>
                <div class="card-title">Query History</div>
                <div class="card-subtitle">Click any entry to view (0 tokens)</div>
              </div>
              <button type="button" class="btn btn-ghost btn-xs" id="ai-hist-refresh">Refresh</button>
            </div>
            <div class="card-body no-pad" id="ai-history-list">
              <div class="notif-empty">Loading history...</div>
            </div>
          </div>
        </div>
      </div>
    `;

    const startersEl = container.querySelector('#ai-starters-wrap');
    const viewsBadge = container.querySelector('#ai-views-count');
    const enginePill = container.querySelector('#ai-engine-pill');
    const sessionTokensPill = container.querySelector('#ai-session-tokens-pill');
    const modeToggleEl = container.querySelector('#ai-mode-toggle');
    const inputEl = container.querySelector('#ai-question-input');
    const submitBtn = container.querySelector('#ai-submit-btn');
    const clearBtn = container.querySelector('#ai-clear-btn');
    const feedEl = container.querySelector('#ai-feed');
    const histEl = container.querySelector('#ai-history-list');

    function renderEngineStatusBar() {
      if (state.liveAiConfigured) {
        const providerLbl = formatProviderLabel(state.provider);
        const modelText = state.model ? ` (${state.model})` : '';
        enginePill.innerHTML = `<span class="status-dot-live" style="margin-right:6px;"></span>Live AI: ${kb.esc(providerLbl)}${kb.esc(modelText)}`;
        enginePill.style.background = 'rgba(34,197,94,0.18)';
        enginePill.style.borderColor = 'rgba(74,222,128,0.45)';
        enginePill.style.color = '#DCFCE7';
        enginePill.title = `Schema-only live AI connected via ${providerLbl}${modelText} with automatic offline fallback`;

        sessionTokensPill.style.display = 'inline-flex';
        sessionTokensPill.textContent = `Session: ${Number(state.sessionTokensUsed || 0).toLocaleString('en-PH')} tokens`;
        sessionTokensPill.title = `${Number(state.sessionGroqCalls || 0)} live AI call(s) this server session (5-minute cache active)`;

        modeToggleEl.style.display = 'inline-flex';
        const liveBtn = modeToggleEl.querySelector('[data-ai-mode="live"]');
        if (liveBtn) {
          liveBtn.textContent = `Live ${providerLbl} Demo`;
        }
        modeToggleEl.querySelectorAll('[data-ai-mode]').forEach((btn) => {
          const isActive = btn.getAttribute('data-ai-mode') === state.queryMode;
          if (isActive) {
            btn.style.background = state.queryMode === 'live' ? '#C86D1F' : '#FFFFFF';
            btn.style.color = state.queryMode === 'live' ? '#FFFFFF' : '#1B365D';
            btn.style.boxShadow = '0 1px 3px rgba(15,23,42,0.25)';
          } else {
            btn.style.background = 'transparent';
            btn.style.color = '#DBE5F1';
            btn.style.boxShadow = 'none';
          }
        });
      } else {
        enginePill.textContent = 'Built-In Offline Engine';
        enginePill.style.background = 'rgba(255,255,255,0.14)';
        enginePill.style.borderColor = 'rgba(255,255,255,0.22)';
        enginePill.style.color = '#F8FAFC';
        enginePill.title = 'Running locally with built-in English, Filipino, and Taglish assistant (0 external tokens)';
        sessionTokensPill.style.display = 'none';
        modeToggleEl.style.display = 'none';
      }
    }

    modeToggleEl.querySelectorAll('[data-ai-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.getAttribute('data-ai-mode');
        if (nextMode !== 'smart' && nextMode !== 'live') return;
        state.queryMode = nextMode;
        renderEngineStatusBar();
      });
    });

    function setAskingBusy(busy) {
      state.isAsking = Boolean(busy);
      submitBtn.disabled = state.isAsking;
      inputEl.disabled = state.isAsking;
      submitBtn.textContent = state.isAsking ? 'Running...' : 'Ask KiloBill AI';
      startersEl.querySelectorAll('.ai-starter-chip').forEach((chip) => {
        chip.disabled = state.isAsking;
      });
    }

    async function loadStartersAndHistory() {
      const [sRes, hRes] = await Promise.all([
        kb.api('GET', '/ai/starters'),
        kb.api('GET', '/ai/history')
      ]);
      const curatedStarters = ROLE_STARTERS[roleName];
      state.starters = (curatedStarters && curatedStarters.length)
        ? curatedStarters
        : ((sRes && sRes.starters) || []);
      state.allowedViews = (sRes && sRes.allowedViews) || [];
      state.mode = (sRes && sRes.mode) || 'offline-bilingual';
      state.liveAiConfigured = Boolean(sRes && sRes.liveAiConfigured);
      state.provider = (sRes && sRes.provider) || null;
      state.model = (sRes && sRes.model) || null;
      state.sessionTokensUsed = Number((sRes && sRes.sessionTokensUsed) || 0);
      state.sessionGroqCalls = Number((sRes && sRes.sessionGroqCalls) || 0);
      state.history = Array.isArray(hRes) ? hRes : (hRes.history || []);

      viewsBadge.textContent = `${state.allowedViews.length} Authorized Data Views`;
      viewsBadge.title = state.allowedViews.join(', ');
      renderEngineStatusBar();

      startersEl.innerHTML = state.starters.map((q) => `
        <button type="button" class="ai-starter-chip" data-starter="${kb.esc(q)}">${kb.esc(q)}</button>
      `).join('');

      startersEl.querySelectorAll('.ai-starter-chip').forEach((chip) => {
        chip.addEventListener('click', () => {
          if (state.isAsking) return;
          const q = chip.getAttribute('data-starter');
          inputEl.value = q;
          runQuery(q);
        });
      });

      renderHistory();
    }

    function renderHistory() {
      if (!state.history.length) {
        histEl.innerHTML = `<div class="notif-empty">No past queries recorded yet.</div>`;
        return;
      }
      histEl.innerHTML = state.history.slice(0, 20).map((h) => {
        const qid = Number(h.QueryID || 0);
        const rowCnt = Number(h.ResultRowCount ?? 0);
        const hasSql = Boolean(h.HasSql ?? (h.GeneratedSQL && !/^--/.test(String(h.GeneratedSQL).trim())));
        const isActive = state.activeHistoryId !== null && Number(state.activeHistoryId) === qid;
        const isLoading = state.loadingHistoryId !== null && Number(state.loadingHistoryId) === qid;
        const statusHtml = !h.WasExecuted
          ? '<span class="text-danger font-semibold">Blocked / Refused</span>'
          : rowCnt > 0
            ? `<span class="text-success font-semibold">${rowCnt} row${rowCnt === 1 ? '' : 's'}</span>`
            : hasSql
              ? '<span class="text-success font-semibold">0 rows</span>'
              : '<span class="text-navy font-semibold">Answered</span>';
        return `
          <div class="ai-history-item ${isActive ? 'active' : ''} ${isLoading ? 'is-loading' : ''}" data-query-id="${qid}" title="Click to view this past query result (0 tokens, no duplicate log)">
            <div class="ai-history-q">${kb.esc(h.QuestionText)}</div>
            <div class="ai-history-meta">
              <span>${statusHtml}</span>
              <span>${kb.fmtDateTime(h.AskedAt)}</span>
            </div>
          </div>
        `;
      }).join('');

      histEl.querySelectorAll('.ai-history-item').forEach((item) => {
        item.addEventListener('click', () => {
          const qid = Number(item.getAttribute('data-query-id'));
          if (qid > 0) viewHistoryItem(qid);
        });
      });
    }

    async function viewHistoryItem(queryId) {
      const id = Number(queryId);
      if (!id || state.isAsking || state.loadingHistoryId) return;

      state.loadingHistoryId = id;
      state.activeHistoryId = id;
      renderHistory();

      try {
        const res = await kb.api('GET', `/ai/history/${encodeURIComponent(id)}`);
        if (typeof res.sessionTokensUsed === 'number') state.sessionTokensUsed = res.sessionTokensUsed;
        if (typeof res.sessionGroqCalls === 'number') state.sessionGroqCalls = res.sessionGroqCalls;
        if (typeof res.liveAiConfigured === 'boolean') state.liveAiConfigured = res.liveAiConfigured;
        if (res.provider !== undefined) state.provider = res.provider;
        renderEngineStatusBar();

        const resolvedQuestion = String(res.question || '').trim() ||
          ((state.history.find((h) => Number(h.QueryID) === id) || {}).QuestionText || '');

        // Replace any previous history viewer card or matching queryId card — NEVER stack duplicates
        state.exchanges = state.exchanges.filter(
          (ex) => !ex.fromHistory && Number(ex.queryId || 0) !== id
        );
        state.exchanges.unshift({
          queryId: Number(res.queryId || id),
          question: resolvedQuestion,
          result: { ...res, fromHistory: true },
          at: res.askedAt || new Date().toISOString(),
          fromHistory: true
        });
        renderExchanges();

        const topCard = feedEl.querySelector('.ai-exchange-history');
        if (topCard && typeof topCard.scrollIntoView === 'function') {
          topCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      } catch (err) {
        kb.toast(err.message || 'Unable to load query history entry.', 'error');
      } finally {
        state.loadingHistoryId = null;
        renderHistory();
      }
    }

    function renderExchanges() {
      if (!state.exchanges.length) {
        feedEl.innerHTML = EMPTY_FEED_HTML;
        return;
      }
      feedEl.innerHTML = state.exchanges.map((ex, exIdx) => {
        const res = ex.result || {};
        const rows = Array.isArray(res.rows) ? res.rows : [];
        const allCols = Array.isArray(res.columns) ? res.columns : (rows.length ? Object.keys(rows[0]) : []);
        const filteredCols = allCols.filter((c) => !AI_HIDDEN_PK_COLS.has(String(c || '').toLowerCase()));
        const cols = filteredCols.length ? filteredCols : allCols;
        const answerText = res.answer || res.summary || '';
        const rawSql = String(res.sql || res.generatedSql || '').trim();
        const isGreeting = res.responseType === 'greeting';
        const isNavOnly = res.responseType === 'navigation' || /^--\s*NAVIGATION/i.test(rawSql);
        const isExecuted = Boolean(res.wasExecuted ?? res.executed);
        const isFromHistory = Boolean(
          ex.fromHistory || res.fromHistory || String(res.engine || '').toLowerCase() === 'history'
        );
        const hasRealSql = Boolean(rawSql && !isNavOnly && !isGreeting && !/^--/.test(rawSql));
        const navActions = Array.isArray(res.navigationActions)
          ? res.navigationActions.filter((a) => a && a.screen)
          : [];
        const canLink = Boolean(
          rows.length && res.linkTarget && res.linkTarget.type && resolveRowNavigation(res.linkTarget, rows[0])
        );

        const headerBadgeHtml = res.blocked
          ? kb.statusBadge('Blocked')
          : isGreeting
            ? '<span class="badge badge-info">Assistant</span>'
            : isNavOnly
              ? '<span class="badge badge-navy">System Guide</span>'
              : isExecuted
                ? `<span class="badge badge-success">${rows.length} row${rows.length === 1 ? '' : 's'}</span>`
                : '<span class="badge badge-warning">Not Executed</span>';

        const engineMetaHtml = formatEngineMetaTag(res);

        return `
          <div class="ai-exchange ${isFromHistory ? 'ai-exchange-history' : ''}" data-query-id="${ex.queryId || ''}">
            <div class="ai-q-header">
              <div class="ai-q-text">"${kb.esc(ex.question)}"</div>
              <div class="flex flex-wrap items-center gap-2">${engineMetaHtml}${headerBadgeHtml}</div>
            </div>
            <div class="ai-a-body">
              <div class="ai-summary ${res.blocked ? 'blocked' : ''}">
                ${formatAiAnswerHtml(answerText)}
              </div>

              ${navActions.length ? `
                <div class="ai-nav-actions">
                  ${navActions.map((act, actIdx) => {
                    const rawLbl = String(act.label || act.screen || 'Open Screen').trim();
                    const hasArrow = /[→\u2192]$/.test(rawLbl);
                    return `
                      <button type="button" class="btn btn-primary btn-sm ai-nav-action-btn"
                              data-ex="${exIdx}" data-act="${actIdx}" data-nav-screen="${kb.esc(act.screen)}">
                        ${kb.esc(rawLbl)}${hasArrow ? '' : ' &rarr;'}
                      </button>
                    `;
                  }).join('')}
                </div>
              ` : ''}

              ${hasRealSql ? `
                <details class="ai-sql-details">
                  <summary>View Validated SELECT SQL</summary>
                  <pre class="ai-sql-code">${kb.esc(rawSql)}</pre>
                </details>
              ` : ''}

              ${rows.length ? `
                ${canLink ? `<div class="text-xs text-copper mb-1 font-semibold">Tip: Click any row below to open that ${kb.esc(res.linkTarget.type)} record.</div>` : ''}
                <div class="table-wrap ai-result-table-wrap">
                  <table class="data-table">
                    <thead>
                      <tr>${cols.map((c) => `<th>${kb.esc(formatAiHeader(c))}</th>`).join('')}</tr>
                    </thead>
                    <tbody>
                      ${rows.map((r, rIdx) => `
                        <tr class="${canLink ? 'row-clickable' : ''}" data-ex="${exIdx}" data-row="${rIdx}">
                          ${cols.map((c) => `<td class="${aiCellClass(c)}">${formatAiCell(c, r[c], r)}</td>`).join('')}
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>
                </div>
              ` : ''}

              ${isFromHistory ? `
                <div class="ai-history-footer-bar">
                  <span class="text-xs text-muted">Originally asked ${kb.fmtDateTime(res.askedAt || ex.at)}</span>
                  <button type="button" class="btn btn-ghost btn-xs ai-rerun-btn" data-ex="${exIdx}" title="Run this question again as a fresh query">Re-run New Query</button>
                </div>
              ` : ''}
            </div>
          </div>
        `;
      }).join('');

      // Wire clickable AI navigation action buttons
      feedEl.querySelectorAll('.ai-nav-action-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ex = state.exchanges[Number(btn.getAttribute('data-ex'))];
          const act = ex && ex.result && Array.isArray(ex.result.navigationActions)
            ? ex.result.navigationActions[Number(btn.getAttribute('data-act'))]
            : null;
          const targetScreen = normalizeNavScreen((act && act.screen) || btn.getAttribute('data-nav-screen'));
          const navParams = (act && act.params && typeof act.params === 'object') ? act.params : {};
          if (targetScreen) {
            kb.navigateTo(targetScreen, navParams);
          }
        });
      });

      // Wire explicit Re-run New Query button on history cards
      feedEl.querySelectorAll('.ai-rerun-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (state.isAsking) return;
          const ex = state.exchanges[Number(btn.getAttribute('data-ex'))];
          if (!ex || !ex.question) return;
          inputEl.value = ex.question;
          runQuery(ex.question);
        });
      });

      // Wire row click-through navigation
      feedEl.querySelectorAll('tr.row-clickable').forEach((tr) => {
        tr.addEventListener('click', () => {
          const ex = state.exchanges[Number(tr.getAttribute('data-ex'))];
          const row = ex && ex.result && ex.result.rows[Number(tr.getAttribute('data-row'))];
          if (!ex || !row) return;
          const nav = resolveRowNavigation(ex.result.linkTarget, row);
          if (nav) {
            kb.navigateTo(nav.screen, nav.params);
          }
        });
      });
    }

    async function runQuery(question) {
      if (state.isAsking) return;
      const q = String(question || '').trim();
      if (!q) return;

      setAskingBusy(true);
      try {
        const payload = { question: q, mode: state.liveAiConfigured ? state.queryMode : 'smart' };
        const res = await kb.api('POST', '/ai/query', payload);
        if (typeof res.sessionTokensUsed === 'number') state.sessionTokensUsed = res.sessionTokensUsed;
        if (typeof res.sessionGroqCalls === 'number') state.sessionGroqCalls = res.sessionGroqCalls;
        if (typeof res.liveAiConfigured === 'boolean') state.liveAiConfigured = res.liveAiConfigured;
        if (res.provider !== undefined) state.provider = res.provider;
        if (res.liveAiConfigured && res.model) state.model = res.model;
        renderEngineStatusBar();
        const newQid = res.queryId ? Number(res.queryId) : null;
        state.activeHistoryId = newQid;
        state.exchanges.unshift({
          queryId: newQid,
          question: q,
          result: res,
          at: new Date().toISOString(),
          fromHistory: false
        });
        renderExchanges();
        // Refresh history sidebar in background
        kb.api('GET', '/ai/history').then((h) => {
          state.history = Array.isArray(h) ? h : (h.history || []);
          renderHistory();
        }).catch(() => {});
      } catch (err) {
        kb.toast(err.message, 'error');
      } finally {
        setAskingBusy(false);
      }
    }

    container.querySelector('#ai-query-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      if (state.isAsking) return;
      runQuery(inputEl.value);
    });

    clearBtn.addEventListener('click', () => {
      state.exchanges = [];
      state.activeHistoryId = null;
      inputEl.value = '';
      renderExchanges();
      renderHistory();
      inputEl.focus();
      kb.toast('Started a fresh AI conversation.', 'info');
    });

    container.querySelector('#ai-hist-refresh').addEventListener('click', () => {
      kb.api('GET', '/ai/history').then((h) => {
        state.history = Array.isArray(h) ? h : (h.history || []);
        renderHistory();
      }).catch(() => {});
    });

    await loadStartersAndHistory();

    // Auto-execute prompt if navigated from a Dashboard KPI or Notification click-through
    if (params && params.prompt) {
      inputEl.value = String(params.prompt);
      await runQuery(String(params.prompt));
    }
  }

  /* ---------- Register All 5 Admin & AI Screens ---------- */
  KB().registerScreen('price-list', renderPriceListScreen);
  KB().registerScreen('reports', renderReportsScreen);
  KB().registerScreen('users', renderUsersScreen);
  KB().registerScreen('audit-log', renderAuditLogScreen);
  KB().registerScreen('ai-assistant', renderAIAssistantScreen);
})(window);

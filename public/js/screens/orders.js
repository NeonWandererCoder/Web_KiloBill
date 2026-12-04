/* ============================================================================
   KiloBill — Screen 4 (Orders & Fulfillment) & Screen 5 (Verify Released Qty)
   File: public/js/screens/orders.js
   Registers: 'orders' and 'verify-quantity'
   ============================================================================ */
(function () {
  'use strict';

  const KB = () => window.KiloBill;

  function todayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function formatSpecs(item) {
    if (!item) return 'Standard Steel Spec';
    const parts = [];
    const od = item.OuterDiameterMm != null ? Number(item.OuterDiameterMm) : null;
    const wall = item.WallThicknessMm != null ? Number(item.WallThicknessMm) : null;
    const len = item.LengthM != null ? Number(item.LengthM) : null;
    if (od != null && od > 0) parts.push(`OD ${od}mm`);
    if (wall != null && wall > 0) parts.push(`${od != null && od > 0 ? 'W' : 'Thickness'} ${wall}mm`);
    if (len != null && len > 0) parts.push(`L ${len}m`);
    return parts.length ? parts.join(' × ') : 'Standard Steel Spec';
  }

  function renderWorkflowStepper(activeStep) {
    const steps = [
      { num: 1, label: 'Customer Order' },
      { num: 2, label: 'Warehouse Release (FIFO)' },
      { num: 3, label: 'Verify Weight' },
      { num: 4, label: 'Immutable Invoice' },
      { num: 5, label: 'Payment & Aging' }
    ];
    return `
      <div class="workflow-stepper" aria-label="Order-to-Cash Workflow">
        ${steps.map((s, idx) => {
          const cls = s.num < activeStep ? 'is-done' : s.num === activeStep ? 'is-active' : '';
          return `
            ${idx > 0 ? '<span class="workflow-step-sep">&rarr;</span>' : ''}
            <div class="workflow-step ${cls}">
              <span class="step-num">${s.num < activeStep ? '&#10003;' : s.num}</span>
              <span>${s.label}</span>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  /* ==========================================================================
     SCREEN 4: ORDERS & FULFILLMENT ('orders')
     ========================================================================== */
  function renderOrdersScreen(container, params) {
    const kb = KB();
    const isBilling = kb.hasRole('Billing Clerk');
    const state = {
      status: 'All',
      q: '',
      orders: []
    };

    const statuses = ['All', 'Pending', 'Released', 'Verified', 'Confirmed', 'Invoiced', 'Cancelled'];

    container.innerHTML = `
      <div class="screen-section" id="orders-screen">
        <div class="screen-guide-bar">
          <div class="screen-guide-text">
            <strong>Customer Orders &amp; Fulfillment:</strong>
            Create delivery or pickup orders using approved per-kg steel prices (locked by Order Date), check live FIFO stock availability &amp; customer credit exposure, confirm delivery/pickup, and advance verified orders straight to BIR invoicing.
          </div>
          <div class="screen-guide-badges">
            <span class="req-pill">REQ007–REQ013</span>
            <span class="req-pill copper">Step 1 of 5</span>
          </div>
        </div>

        ${renderWorkflowStepper(1)}

        <div class="kpi-grid" id="orders-kpis"></div>

        <div class="card">
          <div class="card-header">
            <div class="toolbar-group">
              <input type="text" id="orders-search" class="search-input" placeholder="Search order no, customer, invoice..." style="min-width:230px;" />
              <div class="filter-pills" id="orders-status-pills">
                ${statuses.map((st) => `
                  <button class="pill-btn ${st === 'All' ? 'active' : ''}" data-status="${st}">${st}</button>
                `).join('')}
              </div>
            </div>
            <div>
              ${isBilling
                ? `<button class="btn btn-primary" id="btn-new-order">+ New Customer Order</button>`
                : `<span class="badge badge-info">Read-Only View</span>`}
            </div>
          </div>

          <div class="card-body no-pad">
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Order No</th>
                    <th>Order Date</th>
                    <th>Customer</th>
                    <th>Fulfillment</th>
                    <th class="text-right">Lines / Total Kg</th>
                    <th class="text-right">Est. Total</th>
                    <th>Status</th>
                    <th class="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody id="orders-tbody">
                  <tr><td colspan="8" style="text-align:center;padding:28px;color:#64748B;">Loading orders...</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;

    const kpiEl = container.querySelector('#orders-kpis');
    const tbody = container.querySelector('#orders-tbody');
    const searchInput = container.querySelector('#orders-search');
    const pillsWrap = container.querySelector('#orders-status-pills');

    async function loadOrders() {
      try {
        const qs = new URLSearchParams();
        if (state.status !== 'All') qs.set('status', state.status);
        if (state.q.trim()) qs.set('q', state.q.trim());
        const res = await kb.api('GET', `/orders?${qs.toString()}`);
        state.orders = Array.isArray(res) ? res : (res.orders || res.data || []);
        renderKpis();
        renderTable();
      } catch (err) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:24px;color:#DC2626;">${kb.esc(err.message)}</td></tr>`;
        kb.toast(err.message, 'error');
      }
    }

    function renderKpis() {
      const list = state.orders;
      const countBy = (st) => list.filter((o) => o.Status === st).length;
      const readyToInvoice = countBy('Verified') + countBy('Confirmed');
      const totalKg = list.filter((o) => o.Status !== 'Cancelled').reduce((s, o) => s + (Number(o.TotalOrderedKg) || 0), 0);

      kpiEl.innerHTML = `
        <div class="kpi-card">
          <div class="kpi-label">Orders Shown</div>
          <div class="kpi-value num">${list.length}</div>
          <div class="kpi-sub">${kb.fmtKg(totalKg)} active demand</div>
        </div>
        <div class="kpi-card accent-copper">
          <div class="kpi-label">Pending Warehouse Release</div>
          <div class="kpi-value num">${countBy('Pending')}</div>
          <div class="kpi-sub">Awaiting FIFO stock release</div>
        </div>
        <div class="kpi-card accent-warning">
          <div class="kpi-label">Released (Needs Verification)</div>
          <div class="kpi-value num">${countBy('Released')}</div>
          <div class="kpi-sub">Compare DR kg vs reported kg</div>
        </div>
        <div class="kpi-card accent-success">
          <div class="kpi-label">Ready to Invoice</div>
          <div class="kpi-value num">${readyToInvoice}</div>
          <div class="kpi-sub">Verified / Confirmed orders</div>
        </div>
      `;
    }

    function renderTable() {
      if (!state.orders.length) {
        tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state"><div class="empty-state-title">No customer orders found</div><div class="empty-state-desc">Adjust your search or status filter above.</div></div></td></tr>`;
        return;
      }
      tbody.innerHTML = state.orders.map((o) => {
        const hasFlagged = Number(o.FlaggedMismatchCount || 0) > 0;
        return `
          <tr data-id="${o.OrderID}" class="${hasFlagged ? 'row-flagged' : ''}">
            <td>
              <span class="num order-open-link" data-id="${o.OrderID}" style="font-weight:700;color:#1B365D;cursor:pointer;">
                ${kb.esc(o.OrderNo)}
              </span>
              ${o.InvoiceNo ? `<div class="text-xs text-muted num">Inv: ${kb.esc(o.InvoiceNo)}</div>` : ''}
            </td>
            <td class="num">${kb.fmtDate(o.OrderDate)}</td>
            <td>
              <div class="font-semibold">${kb.esc(o.CustomerName)}</div>
              <div class="text-xs text-muted num">${kb.esc(o.CustomerCode || '')}</div>
            </td>
            <td><span class="badge badge-neutral">${kb.esc(o.FulfillmentType)}</span></td>
            <td class="text-right">
              <div class="num font-semibold">${kb.fmtKg(o.TotalOrderedKg || 0)}</div>
              <div class="text-xs text-muted">${Number(o.ItemCount || o.LineCount || 0)} line(s)</div>
            </td>
            <td class="num text-right font-semibold">${kb.fmtPeso(o.EstimatedTotal ?? o.EstimatedSubtotal ?? 0)}</td>
            <td>
              ${kb.statusBadge(o.Status)}
              ${hasFlagged ? `<div class="mt-1"><span class="badge badge-danger" style="font-size:10px;">${o.FlaggedMismatchCount} Weight Flag</span></div>` : ''}
            </td>
            <td class="text-right">
              <div class="action-btns">
                <button class="btn btn-sm btn-secondary btn-view-order" data-id="${o.OrderID}">View</button>
                ${isBilling && o.Status === 'Released'
                  ? `<button class="btn btn-sm btn-primary btn-goto-verify" data-id="${o.OrderID}">Verify</button>` : ''}
                ${isBilling && (o.Status === 'Verified' || o.Status === 'Confirmed')
                  ? `<button class="btn btn-sm btn-primary btn-goto-invoice" data-id="${o.OrderID}">Invoice</button>` : ''}
                ${isBilling && o.Status === 'Pending'
                  ? `<button class="btn btn-sm btn-danger btn-cancel-order" data-id="${o.OrderID}" data-no="${kb.esc(o.OrderNo)}">Cancel</button>` : ''}
              </div>
            </td>
          </tr>
        `;
      }).join('');
    }

    async function openOrderDetailModal(orderId) {
      kb.openModal({
        title: 'Customer Order Details',
        size: 'lg',
        bodyHtml: '<div class="loading-box"><div class="spinner"></div><span>Loading order details...</span></div>'
      });
      try {
        const data = await kb.api('GET', `/orders/${orderId}`);
        const o = data.order || data;
        const items = data.items || o.items || [];
        const releases = data.releases || (data.release ? [data.release] : (o.releases || []));
        const invoiceId = data.invoiceId ?? o.InvoiceID ?? null;
        const invoiceNo = data.invoiceNo ?? o.InvoiceNo ?? null;

        const estSub = items.reduce((s, it) => s + (Number(it.OrderedKg) * Number(it.PricePerKg || 0)), 0);
        const vatRate = o.IsVATExempt ? 0 : 12;
        const estVat = Math.round(estSub * vatRate) / 100;
        const estTotal = estSub + estVat;

        const bodyHtml = `
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;margin-bottom:16px;">
            <div class="card" style="padding:12px;background:#F8FAFC;margin:0;">
              <div class="text-xs text-muted">Order &amp; Fulfillment</div>
              <div style="font-weight:700;font-size:16px;color:#1B365D;margin-top:4px;" class="num">${kb.esc(o.OrderNo)}</div>
              <div class="text-xs" style="margin-top:4px;">Date: <span class="num">${kb.fmtDate(o.OrderDate)}</span> &bull; ${kb.esc(o.FulfillmentType)}</div>
              <div style="margin-top:6px;">${kb.statusBadge(o.Status)}</div>
              ${o.ConfirmedAt ? `<div class="text-xs text-muted" style="margin-top:4px;">Confirmed: ${kb.fmtDateTime(o.ConfirmedAt)}</div>` : ''}
            </div>
            <div class="card" style="padding:12px;background:#F8FAFC;margin:0;">
              <div class="text-xs text-muted">Customer</div>
              <div style="font-weight:700;margin-top:4px;">${kb.esc(o.CustomerName)}</div>
              <div class="text-xs num">${kb.esc(o.CustomerCode || '')}</div>
              <div class="text-xs" style="margin-top:4px;">
                Terms: <strong>${Number(o.CreditTermDays || 0) === 0 ? 'Cash (0d)' : `${o.CreditTermDays} Days`}</strong> &bull;
                ${o.IsVATExempt ? '0% VAT-Exempt' : '12% BIR VAT'}
              </div>
            </div>
            <div class="card" style="padding:12px;background:#F8FAFC;margin:0;">
              <div class="text-xs text-muted">Order Estimate</div>
              <div class="num" style="font-weight:700;font-size:17px;color:#1B365D;margin-top:4px;">${kb.fmtPeso(estTotal)}</div>
              <div class="text-xs text-muted num">Subtotal ${kb.fmtPeso(estSub)} + ${vatRate}% VAT ${kb.fmtPeso(estVat)}</div>
              ${invoiceId ? `
                <div style="margin-top:6px;">
                  <button class="btn btn-sm btn-secondary" id="btn-open-linked-inv" data-inv="${invoiceId}">
                    Linked Invoice: ${kb.esc(invoiceNo || '#' + invoiceId)}
                  </button>
                </div>
              ` : ''}
            </div>
          </div>

          <h4 style="margin:0 0 8px;color:#1B365D;font-size:14px;">Ordered Steel Items</h4>
          <div class="table-wrap" style="margin-bottom:16px;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Steel Item &amp; Catalog Specs</th>
                  <th class="text-right">Ordered Kg</th>
                  <th class="text-right">Current Stock</th>
                  <th class="text-right">Approved Price/kg</th>
                  <th class="text-right">Est. Line Total</th>
                </tr>
              </thead>
              <tbody>
                ${items.map((it) => {
                  const lineEst = Number(it.OrderedKg) * Number(it.PricePerKg || 0);
                  const lowStock = Number(it.StockKg ?? 0) < Number(it.OrderedKg);
                  return `
                    <tr>
                      <td>
                        <div class="font-semibold">${kb.esc(it.ItemCode)} — ${kb.esc(it.ItemName)}</div>
                        <div class="text-xs text-muted">${kb.esc(formatSpecs(it))}</div>
                      </td>
                      <td class="num text-right font-semibold">${kb.fmtKg(it.OrderedKg)}</td>
                      <td class="text-right">
                        <div class="num">${kb.fmtKg(it.StockKg ?? 0)}</div>
                        ${o.Status === 'Pending'
                          ? (lowStock
                              ? '<span class="badge badge-warning" style="font-size:10px;">Requires Production</span>'
                              : '<span class="badge badge-success" style="font-size:10px;">In Stock</span>')
                          : ''}
                      </td>
                      <td class="text-right">
                        <div class="num">${kb.fmtPeso(it.PricePerKg)}</div>
                        ${(it.IsPriceOverridden)
                          ? `<span class="badge badge-info" style="font-size:10px;">Admin Override${it.PriceSelectedByName ? ': ' + kb.esc(it.PriceSelectedByName) : ''}</span>`
                          : `<span class="text-xs text-muted">Eff. ${kb.fmtDate(it.PriceEffectiveDate || it.EffectiveDate)}</span>`}
                      </td>
                      <td class="num text-right font-semibold">${kb.fmtPeso(lineEst)}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>

          ${releases.length ? `
            <h4 style="margin:0 0 8px;color:#1B365D;font-size:14px;">Warehouse Release &amp; Quantity Verification</h4>
            ${releases.map((rel) => {
              const rItems = rel.items || [];
              return `
                <div class="card" style="padding:12px;background:#F8FAFC;margin-bottom:10px;">
                  <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px;font-size:13px;">
                    <div><strong>DR No:</strong> <span class="num">${kb.esc(rel.DeliveryReceiptNo || 'N/A')}</span></div>
                    <div><strong>Released:</strong> <span class="num">${kb.fmtDateTime(rel.ReleaseDate)}</span> by ${kb.esc(rel.ReleasedByName || 'Warehouse')}</div>
                  </div>
                  <div class="table-wrap">
                    <table class="data-table">
                      <thead>
                        <tr>
                          <th>Item</th>
                          <th>Batch</th>
                          <th class="text-right">Reported Kg</th>
                          <th class="text-right">DR Kg</th>
                          <th class="text-right">Verified Kg</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${rItems.map((ri) => `
                          <tr>
                            <td>${kb.esc(ri.ItemCode || '')} ${kb.esc(ri.ItemName || '')}</td>
                            <td class="num">${kb.esc(ri.BatchNo || '—')}</td>
                            <td class="num text-right">${kb.fmtKg(ri.ReportedKg)}</td>
                            <td class="num text-right">${ri.DeliveryReceiptKg != null ? kb.fmtKg(ri.DeliveryReceiptKg) : '—'}</td>
                            <td class="num text-right font-semibold">${ri.VerifiedKg != null ? kb.fmtKg(ri.VerifiedKg) : '—'}</td>
                            <td>
                              ${ri.IsFlagged
                                ? kb.statusBadge('Flagged')
                                : ri.VerifiedKg != null
                                  ? kb.statusBadge('Verified')
                                  : kb.statusBadge('Pending')}
                            </td>
                          </tr>
                        `).join('')}
                      </tbody>
                    </table>
                  </div>
                </div>
              `;
            }).join('')}
          ` : ''}
        `;

        const canConfirm = isBilling && ((o.Status === 'Released' && !o.ConfirmedAt) || o.Status === 'Verified');
        const canCancel = isBilling && o.Status === 'Pending';
        const canInvoice = isBilling && (o.Status === 'Verified' || o.Status === 'Confirmed') && !invoiceId;

        const footerHtml = `
          ${isBilling && o.Status === 'Released' ? `<button class="btn btn-secondary" id="btn-detail-verify">Open Quantity Verification</button>` : ''}
          ${canConfirm ? `<button class="btn btn-success" id="btn-detail-confirm">Confirm ${kb.esc(o.FulfillmentType)}</button>` : ''}
          ${canInvoice ? `<button class="btn btn-primary" id="btn-detail-invoice">Proceed to Issue Invoice &rarr;</button>` : ''}
          ${canCancel ? `<button class="btn btn-danger" id="btn-detail-cancel">Cancel Order</button>` : ''}
          <button class="btn btn-secondary" onclick="window.KiloBill.closeModal()">Close</button>
        `;

        kb.openModal({
          title: `Order ${o.OrderNo} — ${o.CustomerName}`,
          size: 'lg',
          bodyHtml,
          footerHtml,
          onMount: (modalEl) => {
            const invBtn = modalEl.querySelector('#btn-open-linked-inv');
            if (invBtn) {
              invBtn.addEventListener('click', () => {
                kb.closeModal();
                kb.navigateTo('invoices', { openId: Number(invBtn.dataset.inv) });
              });
            }
            const verifyBtn = modalEl.querySelector('#btn-detail-verify');
            if (verifyBtn) {
              verifyBtn.addEventListener('click', () => {
                kb.closeModal();
                kb.navigateTo('verify-quantity', { orderId: o.OrderID });
              });
            }
            const confirmBtn = modalEl.querySelector('#btn-detail-confirm');
            if (confirmBtn) {
              confirmBtn.addEventListener('click', async () => {
                confirmBtn.disabled = true;
                try {
                  const res = await kb.api('PATCH', `/orders/${o.OrderID}/confirm`);
                  kb.toast(res.message || `Confirmed ${o.FulfillmentType.toLowerCase()} for ${o.OrderNo}.`, 'success');
                  kb.closeModal();
                  await loadOrders();
                } catch (err) {
                  kb.toast(err.message, 'error');
                  confirmBtn.disabled = false;
                }
              });
            }
            const issueBtn = modalEl.querySelector('#btn-detail-invoice');
            if (issueBtn) {
              issueBtn.addEventListener('click', () => {
                kb.closeModal();
                kb.navigateTo('invoices', { prepareOrderId: o.OrderID });
              });
            }
            const cancelBtn = modalEl.querySelector('#btn-detail-cancel');
            if (cancelBtn) {
              cancelBtn.addEventListener('click', async () => {
                if (!window.confirm(`Cancel Pending order ${o.OrderNo}? This cannot be undone.`)) return;
                cancelBtn.disabled = true;
                try {
                  await kb.api('PATCH', `/orders/${o.OrderID}/cancel`);
                  kb.toast(`Order ${o.OrderNo} cancelled.`, 'success');
                  kb.closeModal();
                  await loadOrders();
                } catch (err) {
                  kb.toast(err.message, 'error');
                  cancelBtn.disabled = false;
                }
              });
            }
          }
        });
      } catch (err) {
        kb.closeModal();
        kb.toast(err.message, 'error');
      }
    }

    async function openNewOrderModal() {
      kb.openModal({
        title: 'New Customer Order',
        size: 'xl',
        bodyHtml: '<div class="loading-box"><div class="spinner"></div><span>Loading customers and approved steel catalog...</span></div>'
      });

      try {
        const [custRes, priceRes] = await Promise.all([
          kb.api('GET', '/customers?active=1'),
          kb.api('GET', '/prices/current')
        ]);
        const customers = Array.isArray(custRes) ? custRes : (custRes.customers || custRes.data || []);
        const catalog = Array.isArray(priceRes) ? priceRes : (priceRes.prices || priceRes.items || priceRes.data || []);

        if (!customers.length || !catalog.length) {
          kb.closeModal();
          kb.toast('Active customers and approved priced steel items are required to create an order.', 'warning');
          return;
        }

        const lines = [{ itemId: catalog[0].ItemID, orderedKg: 100 }];

        const bodyHtml = `
          <div style="display:grid;grid-template-columns:2fr 1fr 1fr;gap:14px;margin-bottom:14px;">
            <div class="form-group">
              <label>Customer <span class="req">*</span></label>
              <select id="no-customer" class="form-control">
                <option value="">-- Select Customer --</option>
                ${customers.map((c) => `
                  <option value="${c.CustomerID}">${kb.esc(c.CustomerCode)} — ${kb.esc(c.CustomerName)}</option>
                `).join('')}
              </select>
            </div>
            <div class="form-group">
              <label>Order Date <span class="req">*</span></label>
              <input type="date" id="no-date" class="form-control num" value="${todayIso()}" />
            </div>
            <div class="form-group">
              <label>Fulfillment Type <span class="req">*</span></label>
              <select id="no-fulfillment" class="form-control">
                <option value="Delivery">Delivery</option>
                <option value="Pickup">Pickup</option>
              </select>
            </div>
          </div>

          <div id="no-customer-banner" style="margin-bottom:14px;"></div>
          <div id="no-credit-warning" style="margin-bottom:14px;"></div>

          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <h4 style="margin:0;color:#1B365D;font-size:14px;">Order Line Items (Read-Only Catalog Specs &amp; Approved Prices)</h4>
            <button type="button" class="btn btn-sm btn-secondary" id="btn-add-order-line">+ Add Steel Item</button>
          </div>

          <div class="table-wrap" style="margin-bottom:16px;">
            <table class="data-table">
              <thead>
                <tr>
                  <th style="min-width:240px;">Steel Item</th>
                  <th>Catalog Specs (Read-Only)</th>
                  <th class="text-right">Approved Rate</th>
                  <th class="text-right" style="width:140px;">Ordered Kg</th>
                  <th>Live Stock Check</th>
                  <th class="text-right">Est. Line Total</th>
                  <th></th>
                </tr>
              </thead>
              <tbody id="no-lines-tbody"></tbody>
            </table>
          </div>

          <div id="no-summary" style="display:flex;justify-content:flex-end;"></div>
        `;

        kb.openModal({
          title: 'Create New Customer Order',
          size: 'xl',
          bodyHtml,
          footerHtml: `
            <button class="btn btn-secondary" onclick="window.KiloBill.closeModal()">Cancel</button>
            <button class="btn btn-primary" id="btn-submit-order">Create Customer Order</button>
          `,
          onMount: (modalEl) => {
            const custSel = modalEl.querySelector('#no-customer');
            const dateInp = modalEl.querySelector('#no-date');
            const fulfillSel = modalEl.querySelector('#no-fulfillment');
            const custBanner = modalEl.querySelector('#no-customer-banner');
            const creditWarnEl = modalEl.querySelector('#no-credit-warning');
            const linesTbody = modalEl.querySelector('#no-lines-tbody');
            const summaryEl = modalEl.querySelector('#no-summary');
            const submitBtn = modalEl.querySelector('#btn-submit-order');

            const getSelectedCustomer = () => customers.find((c) => Number(c.CustomerID) === Number(custSel.value)) || null;
            const getCatalogItem = (itemId) => catalog.find((it) => Number(it.ItemID) === Number(itemId)) || null;

            function updateTotalsAndCreditWarning() {
              const cust = getSelectedCustomer();
              const subtotal = lines.reduce((s, l) => {
                const it = getCatalogItem(l.itemId);
                return s + Math.round((Number(l.orderedKg) || 0) * Number(it?.PricePerKg || 0) * 100) / 100;
              }, 0);
              const vatRate = cust?.IsVATExempt ? 0 : 12;
              const vatAmt = Math.round(subtotal * vatRate) / 100;
              const grandTotal = Math.round((subtotal + vatAmt) * 100) / 100;
              const totalKg = lines.reduce((s, l) => s + (Number(l.orderedKg) || 0), 0);

              summaryEl.innerHTML = `
                <div class="pos-summary-box" style="min-width:310px;">
                  <div class="pos-total-row">
                    <span class="text-muted">Total Ordered Weight</span>
                    <strong class="num">${kb.fmtKg(totalKg)}</strong>
                  </div>
                  <div class="pos-total-row">
                    <span class="text-muted">Estimated Subtotal</span>
                    <span class="num">${kb.fmtPeso(subtotal)}</span>
                  </div>
                  <div class="pos-total-row">
                    <span class="text-muted">Estimated BIR VAT (${vatRate}%)</span>
                    <span class="num">${kb.fmtPeso(vatAmt)}</span>
                  </div>
                  <div class="pos-total-row grand" style="font-size:16px;">
                    <span>Estimated Total</span>
                    <span class="num text-copper">${kb.fmtPeso(grandTotal)}</span>
                  </div>
                </div>
              `;

              if (cust) {
                const limit = Number(cust.CreditLimit || 0);
                const unpaid = Number(cust.CurrentUnpaidBalance || 0);
                const projected = Math.round((unpaid + grandTotal) * 100) / 100;
                const exceeded = (limit > 0 && projected > limit)
                  || (Number(cust.CreditTermDays || 0) > 0 && limit === 0 && projected > 0);
                if (exceeded) {
                  creditWarnEl.innerHTML = `
                    <div class="alert alert-danger" style="font-size:13px;">
                      <strong>Credit Limit Exceeded Warning (REQ004):</strong>
                      Unpaid balance (<span class="num">${kb.fmtPeso(unpaid)}</span>)
                      + this order (<span class="num">${kb.fmtPeso(grandTotal)}</span>)
                      = <strong class="num">${kb.fmtPeso(projected)}</strong>,
                      exceeding the approved credit limit of <strong class="num">${kb.fmtPeso(limit)}</strong>
                      by <strong class="num">${kb.fmtPeso(projected - limit)}</strong>.
                    </div>
                  `;
                } else {
                  creditWarnEl.innerHTML = '';
                }
              } else {
                creditWarnEl.innerHTML = '';
              }
            }

            function renderLinesAndTotals() {
              const cust = getSelectedCustomer();

              if (cust) {
                const unpaid = Number(cust.CurrentUnpaidBalance || 0);
                const limit = Number(cust.CreditLimit || 0);
                custBanner.innerHTML = `
                  <div style="display:flex;flex-wrap:wrap;gap:16px;align-items:center;padding:10px 14px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;font-size:13px;">
                    <div><strong>Terms:</strong> ${Number(cust.CreditTermDays) === 0 ? 'Cash (0d)' : `${cust.CreditTermDays} Days`}</div>
                    <div><strong>VAT:</strong> ${cust.IsVATExempt ? '<span class="badge badge-warning">0% VAT-Exempt</span>' : '<span class="badge badge-info">12% BIR VAT</span>'}</div>
                    <div><strong>Current Unpaid:</strong> <span class="num font-bold text-navy">${kb.fmtPeso(unpaid)}</span></div>
                    <div><strong>Credit Limit:</strong> <span class="num font-bold">${limit > 0 ? kb.fmtPeso(limit) : 'Cash Only'}</span></div>
                  </div>
                `;
              } else {
                custBanner.innerHTML = '';
              }

              linesTbody.innerHTML = lines.map((line, idx) => {
                const item = getCatalogItem(line.itemId);
                const qty = Number(line.orderedKg) || 0;
                const rate = Number(item?.PricePerKg || 0);
                const stock = Number(item?.StockKg || 0);
                const lineTotal = Math.round(qty * rate * 100) / 100;
                const enough = stock >= qty && qty > 0;
                const stockBadge = qty <= 0
                  ? '<span class="badge badge-neutral">Enter kg</span>'
                  : enough
                    ? `<span class="badge badge-success">In Stock (${kb.fmtKg(stock)})</span>`
                    : `<span class="badge badge-warning">Requires Production (Avail: ${kb.fmtKg(stock)})</span>`;

                return `
                  <tr data-idx="${idx}">
                    <td>
                      <select class="form-control no-item-sel" data-idx="${idx}">
                        ${catalog.map((it) => `
                          <option value="${it.ItemID}" ${Number(it.ItemID) === Number(line.itemId) ? 'selected' : ''}>
                            ${kb.esc(it.ItemCode)} — ${kb.esc(it.ItemName)}
                          </option>
                        `).join('')}
                      </select>
                    </td>
                    <td class="text-xs text-muted">${item ? kb.esc(formatSpecs(item)) : '—'}</td>
                    <td class="num text-right font-semibold">${kb.fmtPeso(rate)}/kg</td>
                    <td>
                      <input type="number" class="form-control num no-qty-inp" data-idx="${idx}"
                        step="0.001" min="0.001" value="${line.orderedKg}" style="text-align:right;" />
                    </td>
                    <td>${stockBadge}</td>
                    <td class="num text-right font-semibold">${kb.fmtPeso(lineTotal)}</td>
                    <td class="text-center">
                      ${lines.length > 1 ? `<button type="button" class="btn btn-sm btn-danger-outline no-del-line" data-idx="${idx}">&times;</button>` : ''}
                    </td>
                  </tr>
                `;
              }).join('');

              updateTotalsAndCreditWarning();
            }

            custSel.addEventListener('change', renderLinesAndTotals);

            modalEl.querySelector('#btn-add-order-line').addEventListener('click', () => {
              const usedIds = new Set(lines.map((l) => Number(l.itemId)));
              const nextItem = catalog.find((it) => !usedIds.has(Number(it.ItemID))) || catalog[0];
              lines.push({ itemId: nextItem.ItemID, orderedKg: 100 });
              renderLinesAndTotals();
            });

            linesTbody.addEventListener('change', (e) => {
              const sel = e.target.closest('.no-item-sel');
              if (sel) {
                lines[Number(sel.dataset.idx)].itemId = Number(sel.value);
                renderLinesAndTotals();
              }
            });

            linesTbody.addEventListener('input', (e) => {
              const inp = e.target.closest('.no-qty-inp');
              if (!inp) return;
              const idx = Number(inp.dataset.idx);
              lines[idx].orderedKg = parseFloat(inp.value) || 0;
              const tr = inp.closest('tr');
              const item = getCatalogItem(lines[idx].itemId);
              const qty = lines[idx].orderedKg;
              const rate = Number(item?.PricePerKg || 0);
              const stock = Number(item?.StockKg || 0);
              const lineTotal = Math.round(qty * rate * 100) / 100;
              const tds = tr.querySelectorAll('td');
              if (tds[4]) {
                tds[4].innerHTML = qty <= 0
                  ? '<span class="badge badge-neutral">Enter kg</span>'
                  : stock >= qty
                    ? `<span class="badge badge-success">In Stock (${kb.fmtKg(stock)})</span>`
                    : `<span class="badge badge-warning">Requires Production (Avail: ${kb.fmtKg(stock)})</span>`;
              }
              if (tds[5]) tds[5].textContent = kb.fmtPeso(lineTotal);
              updateTotalsAndCreditWarning();
            });

            linesTbody.addEventListener('click', (e) => {
              const del = e.target.closest('.no-del-line');
              if (del && lines.length > 1) {
                lines.splice(Number(del.dataset.idx), 1);
                renderLinesAndTotals();
              }
            });

            submitBtn.addEventListener('click', async () => {
              const customerId = Number(custSel.value);
              if (!customerId) {
                kb.toast('Please select a customer.', 'warning');
                return;
              }
              const validItems = lines
                .filter((l) => Number(l.itemId) > 0 && Number(l.orderedKg) > 0)
                .map((l) => ({ itemId: Number(l.itemId), orderedKg: Number(l.orderedKg) }));
              if (!validItems.length || validItems.length !== lines.length) {
                kb.toast('All order lines must have a valid steel item and positive kg weight.', 'warning');
                return;
              }

              submitBtn.disabled = true;
              try {
                const res = await kb.api('POST', '/orders', {
                  customerId,
                  orderDate: dateInp.value || todayIso(),
                  fulfillmentType: fulfillSel.value,
                  items: validItems
                });
                const orderNo = res.order?.OrderNo || res.OrderNo || 'New order';
                if (res.creditWarning?.exceeded) {
                  kb.toast(`${orderNo} created — NOTE: Customer credit limit exceeded!`, 'warning');
                } else {
                  kb.toast(`Order ${orderNo} created successfully.`, 'success');
                }
                kb.closeModal();
                await loadOrders();
              } catch (err) {
                kb.toast(err.message, 'error');
                submitBtn.disabled = false;
              }
            });

            renderLinesAndTotals();
          }
        });
      } catch (err) {
        kb.closeModal();
        kb.toast(err.message, 'error');
      }
    }

    // Event bindings
    let timer = null;
    searchInput.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        state.q = searchInput.value;
        loadOrders();
      }, 220);
    });

    pillsWrap.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-status]');
      if (!btn) return;
      state.status = btn.dataset.status;
      pillsWrap.querySelectorAll('.pill-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      loadOrders();
    });

    const newBtn = container.querySelector('#btn-new-order');
    if (newBtn) newBtn.addEventListener('click', openNewOrderModal);

    tbody.addEventListener('click', async (e) => {
      const viewBtn = e.target.closest('.btn-view-order, .order-open-link');
      if (viewBtn) {
        openOrderDetailModal(Number(viewBtn.dataset.id));
        return;
      }
      const verifyBtn = e.target.closest('.btn-goto-verify');
      if (verifyBtn) {
        kb.navigateTo('verify-quantity', { orderId: Number(verifyBtn.dataset.id) });
        return;
      }
      const invBtn = e.target.closest('.btn-goto-invoice');
      if (invBtn) {
        kb.navigateTo('invoices', { prepareOrderId: Number(invBtn.dataset.id) });
        return;
      }
      const cancelBtn = e.target.closest('.btn-cancel-order');
      if (cancelBtn) {
        const id = Number(cancelBtn.dataset.id);
        const no = cancelBtn.dataset.no;
        if (!window.confirm(`Cancel Pending order ${no}?`)) return;
        try {
          await kb.api('PATCH', `/orders/${id}/cancel`);
          kb.toast(`Order ${no} cancelled.`, 'success');
          await loadOrders();
        } catch (err) {
          kb.toast(err.message, 'error');
        }
      }
    });

    loadOrders().then(() => {
      const targetId = Number(params?.openId || params?.highlightId);
      if (targetId) openOrderDetailModal(targetId);
    });
  }

  /* ==========================================================================
     SCREEN 5: VERIFY RELEASED QUANTITY ('verify-quantity')
     ========================================================================== */
  function renderVerifyQuantityScreen(container, params) {
    const kb = KB();
    const isBilling = kb.hasRole('Billing Clerk');
    const state = {
      filter: 'all',
      releases: []
    };

    container.innerHTML = `
      <div class="screen-section" id="verify-screen">
        <div class="screen-guide-bar guide-copper">
          <div class="screen-guide-text">
            <strong>Verify Released Steel Quantities:</strong>
            Reconcile <strong>Warehouse Reported kg</strong> against the signed <strong>Delivery Receipt (DR) kg</strong> before invoicing. Exact matches lock automatically; discrepancies raise a <code>WeightMismatch</code> alert and block invoicing until confirmed.
          </div>
          <div class="screen-guide-badges">
            <span class="req-pill">REQ015–REQ019</span>
            <span class="req-pill copper">Step 3 of 5</span>
          </div>
        </div>

        ${renderWorkflowStepper(3)}

        <div class="info-callout">
          <div class="info-callout-icon">&#8505;</div>
          <div class="info-callout-body">
            <div class="info-callout-title">How Saving Verification Works (3-Way Reconciliation Gate)</div>
            <strong>1. Exact Match (DR kg = Reported kg):</strong> Clicking <em>Save Verification</em> locks <code>VerifiedKg</code> and unlocks the <strong>Proceed to Issue Invoice &rarr;</strong> button.<br />
            <strong>2. Weight Mismatch (DR kg &ne; Reported kg):</strong> Leave <em>Final Verified Kg</em> blank to flag the variance &amp; alert Billing/Warehouse (blocking invoicing per REQ019), or enter the warehouse-confirmed kg in <em>Final Verified Kg</em> to resolve &amp; proceed.
          </div>
        </div>

        <div class="kpi-grid" id="verify-kpis"></div>

        <div class="card" style="margin-bottom:16px;">
          <div class="card-header">
            <div>
              <div class="card-title">Warehouse Release vs. Delivery Receipt Comparison</div>
              <div class="card-subtitle">Ordered kg &rarr; Warehouse Reported kg &rarr; Delivery Receipt kg &rarr; Final Verified kg</div>
            </div>
            <div class="filter-pills" id="verify-filter-pills">
              <button class="pill-btn active" data-filter="all">All Releases</button>
              <button class="pill-btn" data-filter="pending">Needs Action</button>
              <button class="pill-btn" data-filter="flagged">Flagged Mismatches</button>
              <button class="pill-btn" data-filter="verified">Verified</button>
            </div>
          </div>
        </div>

        <div id="verify-cards-wrap" style="display:flex;flex-direction:column;gap:16px;">
          <div class="card"><div class="loading-box"><div class="spinner"></div><span>Loading warehouse releases...</span></div></div>
        </div>
      </div>
    `;

    const kpiEl = container.querySelector('#verify-kpis');
    const cardsWrap = container.querySelector('#verify-cards-wrap');
    const pillsWrap = container.querySelector('#verify-filter-pills');

    function classifyRelease(rel) {
      const items = rel.items || [];
      const hasFlagged = items.some((it) => Boolean(it.IsFlagged));
      const allVerified = items.length > 0 && items.every((it) => it.VerifiedKg != null && !it.IsFlagged);
      return { hasFlagged, allVerified, pending: !allVerified };
    }

    async function loadReleases() {
      try {
        const res = await kb.api('GET', '/releases');
        state.releases = Array.isArray(res) ? res : (res.releases || res.data || []);
        renderKpis();
        renderCards();
      } catch (err) {
        cardsWrap.innerHTML = `<div class="alert alert-danger">${kb.esc(err.message)}</div>`;
        kb.toast(err.message, 'error');
      }
    }

    function renderKpis() {
      let pendingCount = 0;
      let flaggedItemsCount = 0;
      let readyInvoiceCount = 0;

      state.releases.forEach((rel) => {
        const items = rel.items || [];
        const { hasFlagged, allVerified } = classifyRelease(rel);
        flaggedItemsCount += items.filter((i) => Boolean(i.IsFlagged)).length;
        if (!allVerified && !hasFlagged) pendingCount++;
        if (allVerified && (rel.OrderStatus === 'Verified' || rel.OrderStatus === 'Confirmed')) readyInvoiceCount++;
      });

      kpiEl.innerHTML = `
        <div class="kpi-card accent-copper">
          <div class="kpi-label">Pending Verification</div>
          <div class="kpi-value num">${pendingCount}</div>
          <div class="kpi-sub">Awaiting DR kg entry</div>
        </div>
        <div class="kpi-card ${flaggedItemsCount > 0 ? 'accent-danger' : 'accent-success'}">
          <div class="kpi-label">Flagged Weight Mismatches</div>
          <div class="kpi-value num">${flaggedItemsCount}</div>
          <div class="kpi-sub">Requires warehouse confirmation</div>
        </div>
        <div class="kpi-card accent-success">
          <div class="kpi-label">Verified Ready for Invoicing</div>
          <div class="kpi-value num">${readyInvoiceCount}</div>
          <div class="kpi-sub">Cleared to issue BIR invoice</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Releases Tracked</div>
          <div class="kpi-value num">${state.releases.length}</div>
          <div class="kpi-sub">FIFO-deducted warehouse dispatches</div>
        </div>
      `;
    }

    function renderVarianceBadge(reported, drVal, verVal, isFlagged) {
      if (drVal === '' || drVal === null || Number.isNaN(Number(drVal))) {
        return '<span class="badge badge-neutral">Awaiting DR kg</span>';
      }
      const diff = Number((Number(drVal) - Number(reported)).toFixed(3));
      if (isFlagged && (verVal === '' || verVal === null)) {
        return `<span class="variance-badge is-mismatch">Mismatch: ${diff >= 0 ? '+' : ''}${kb.fmtNum(diff, 3)} kg &#9888;</span>`;
      }
      if (Math.abs(diff) < 0.0005) {
        return '<span class="variance-badge is-match">Exact Match &#10003;</span>';
      }
      if (verVal !== '' && verVal !== null && !isFlagged) {
        return `<span class="variance-badge is-match">Verified: ${kb.fmtNum(verVal, 3)} kg &#10003;</span><div class="text-xs text-muted mt-1">DR vs Reported: ${diff > 0 ? '+' : ''}${kb.fmtNum(diff, 3)} kg</div>`;
      }
      return `<span class="variance-badge is-mismatch">Mismatch: ${diff > 0 ? '+' : ''}${kb.fmtNum(diff, 3)} kg &#9888;</span>`;
    }

    function renderCards() {
      const highlightOrderId = Number(params?.orderId || 0);
      const highlightReleaseId = Number(params?.openId || params?.releaseId || 0);

      const filtered = state.releases.filter((rel) => {
        const c = classifyRelease(rel);
        if (state.filter === 'pending') return c.pending;
        if (state.filter === 'flagged') return c.hasFlagged;
        if (state.filter === 'verified') return c.allVerified;
        return true;
      });

      if (!filtered.length) {
        cardsWrap.innerHTML = `<div class="card"><div class="empty-state"><div class="empty-state-title">No warehouse releases match this filter</div><div class="empty-state-desc">Try switching the filter pills above.</div></div></div>`;
        return;
      }

      cardsWrap.innerHTML = filtered.map((rel) => {
        const items = rel.items || [];
        const { hasFlagged, allVerified } = classifyRelease(rel);
        const isInvoiced = rel.OrderStatus === 'Invoiced';
        const isHighlighted = (highlightOrderId && Number(rel.OrderID) === highlightOrderId)
          || (highlightReleaseId && Number(rel.ReleaseID) === highlightReleaseId);
        const borderStyle = hasFlagged
          ? 'border-left:4px solid #DC2626;'
          : allVerified
            ? 'border-left:4px solid #0F766E;'
            : 'border-left:4px solid #C86D1F;';
        const highlightBox = isHighlighted ? 'box-shadow:0 0 0 2px #C86D1F;' : '';

        return `
          <div class="card verify-release-card" data-release-id="${rel.ReleaseID}" data-order-id="${rel.OrderID}" style="${borderStyle}${highlightBox}">
            <div class="card-header">
              <div>
                <div class="flex items-center gap-2 flex-wrap">
                  <strong class="num" style="font-size:15.5px;color:#1B365D;">${kb.esc(rel.OrderNo)}</strong>
                  <span>&mdash; ${kb.esc(rel.CustomerName)}</span>
                  ${kb.statusBadge(rel.OrderStatus || 'Released')}
                  ${hasFlagged ? '<span class="badge badge-danger">Weight Mismatch Flagged</span>' : ''}
                  ${allVerified ? '<span class="badge badge-success">All Lines Verified &#10003;</span>' : ''}
                </div>
                <div class="text-xs text-muted mt-1">
                  DR No: <strong class="num">${kb.esc(rel.DeliveryReceiptNo || 'Not Provided')}</strong>
                  &bull; Released: <span class="num">${kb.fmtDateTime(rel.ReleaseDate)}</span>
                  &bull; By: ${kb.esc(rel.ReleasedByName || 'Warehouse Staff')}
                </div>
              </div>
              <div class="action-btns">
                ${isBilling && !isInvoiced && !allVerified ? `
                  <button type="button" class="btn btn-sm btn-secondary btn-match-all-card" title="Copy Warehouse Reported kg to DR kg for all items in this release">Match All = Reported</button>
                ` : ''}
                ${allVerified && !isInvoiced && isBilling ? `
                  <button type="button" class="btn btn-success btn-proceed-invoice" data-order-id="${rel.OrderID}">
                    Proceed to Issue Invoice &rarr;
                  </button>
                ` : ''}
                ${isInvoiced ? `<span class="badge badge-info">Already Invoiced${rel.InvoiceNo ? ' (' + kb.esc(rel.InvoiceNo) + ')' : ''}</span>` : ''}
              </div>
            </div>

            <div class="card-body no-pad">
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Steel Item &amp; FIFO Batch</th>
                      <th class="text-right">Ordered kg</th>
                      <th class="text-right">Warehouse Reported kg</th>
                      <th class="text-right" style="width:185px;">Delivery Receipt kg</th>
                      <th>Variance Comparison</th>
                      <th class="text-right" style="width:190px;">Final Verified kg</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${items.map((it) => {
                      const reported = Number(it.ReportedKg);
                      const drVal = it.DeliveryReceiptKg != null ? Number(it.DeliveryReceiptKg) : '';
                      const verVal = it.VerifiedKg != null ? Number(it.VerifiedKg) : '';
                      const isFlagged = Boolean(it.IsFlagged);
                      const locked = !isBilling || isInvoiced;
                      const deltaHtml = renderVarianceBadge(reported, drVal, verVal, isFlagged);

                      return `
                        <tr class="verify-item-row ${isFlagged ? 'row-flagged' : ''}" data-ri-id="${it.ReleaseItemID}" data-reported="${reported}" data-flagged="${isFlagged ? '1' : '0'}">
                          <td>
                            <div class="font-semibold text-navy">${kb.esc(it.ItemCode)} — ${kb.esc(it.ItemName)}</div>
                            <div class="text-xs text-muted">${kb.esc(formatSpecs(it))} &bull; Batch: <span class="num">${kb.esc(it.BatchNo || '—')}</span></div>
                          </td>
                          <td class="num text-right">${kb.fmtKg(it.OrderedKg || 0)}</td>
                          <td class="num text-right font-bold text-navy">${kb.fmtKg(reported)}</td>
                          <td>
                            <div class="flex gap-1 items-center">
                              <input type="number" class="form-control num inp-dr-kg" step="0.001" min="0.001"
                                value="${drVal !== '' ? drVal.toFixed(3) : ''}" placeholder="${reported.toFixed(3)}"
                                style="text-align:right;font-weight:600;" ${locked ? 'disabled' : ''} />
                              ${!locked ? `<button type="button" class="btn btn-xs btn-secondary btn-match-reported" title="Set DR kg equal to Warehouse Reported kg">=</button>` : ''}
                            </div>
                          </td>
                          <td class="delta-cell">${deltaHtml}</td>
                          <td>
                            <input type="number" class="form-control num inp-ver-kg" step="0.001" min="0.001"
                              value="${verVal !== '' ? verVal.toFixed(3) : ''}"
                              placeholder="${isFlagged ? 'Warehouse-confirmed kg' : 'Auto when matched'}"
                              style="text-align:right;font-weight:700;${isFlagged ? 'border-color:#DC2626;background:#FEF2F2;' : ''}"
                              ${locked ? 'disabled' : ''} />
                            ${isFlagged && !locked ? `<div class="text-xs" style="color:#B91C1C;margin-top:2px;">Enter confirmed kg after warehouse check</div>` : ''}
                          </td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              </div>

              ${isBilling && !isInvoiced ? `
                <div class="card-footer" style="flex-wrap:wrap;">
                  <div class="text-xs text-muted">
                    Saving checks all rows above: exact matches lock <strong>Final Verified Kg</strong>; mismatches without a confirmed weight raise a <strong>WeightMismatch</strong> alert.
                  </div>
                  <div class="action-btns">
                    <button type="button" class="btn btn-primary btn-submit-verify" data-release-id="${rel.ReleaseID}">
                      Save Verification
                    </button>
                  </div>
                </div>
              ` : ''}
            </div>
          </div>
        `;
      }).join('');

      if (highlightOrderId || highlightReleaseId) {
        const hlCard = cardsWrap.querySelector(
          highlightReleaseId
            ? `.verify-release-card[data-release-id="${highlightReleaseId}"]`
            : `.verify-release-card[data-order-id="${highlightOrderId}"]`
        );
        if (hlCard) hlCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }

    pillsWrap.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-filter]');
      if (!btn) return;
      state.filter = btn.dataset.filter;
      pillsWrap.querySelectorAll('.pill-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      renderCards();
    });

    cardsWrap.addEventListener('click', async (e) => {
      const matchAllBtn = e.target.closest('.btn-match-all-card');
      if (matchAllBtn) {
        const card = matchAllBtn.closest('.verify-release-card');
        card.querySelectorAll('.verify-item-row').forEach((row) => {
          const reported = Number(row.dataset.reported);
          const drInp = row.querySelector('.inp-dr-kg');
          const verInp = row.querySelector('.inp-ver-kg');
          if (!drInp.disabled) {
            drInp.value = reported.toFixed(3);
            verInp.value = reported.toFixed(3);
            row.querySelector('.delta-cell').innerHTML = '<span class="variance-badge is-match">Exact Match &#10003;</span>';
            verInp.style.borderColor = '';
            verInp.style.background = '';
          }
        });
        kb.toast('Matched all DR weights to Warehouse Reported weights. Click "Save Verification" to lock.', 'info');
        return;
      }

      const matchBtn = e.target.closest('.btn-match-reported');
      if (matchBtn) {
        const row = matchBtn.closest('.verify-item-row');
        const reported = Number(row.dataset.reported);
        const drInp = row.querySelector('.inp-dr-kg');
        const verInp = row.querySelector('.inp-ver-kg');
        drInp.value = reported.toFixed(3);
        verInp.value = reported.toFixed(3);
        row.querySelector('.delta-cell').innerHTML = '<span class="variance-badge is-match">Exact Match &#10003;</span>';
        verInp.style.borderColor = '';
        verInp.style.background = '';
        return;
      }

      const proceedBtn = e.target.closest('.btn-proceed-invoice');
      if (proceedBtn) {
        kb.navigateTo('invoices', { prepareOrderId: Number(proceedBtn.dataset.orderId) });
        return;
      }

      const saveBtn = e.target.closest('.btn-submit-verify');
      if (saveBtn) {
        const card = saveBtn.closest('.verify-release-card');
        const releaseId = Number(saveBtn.dataset.releaseId);
        const rows = Array.from(card.querySelectorAll('.verify-item-row'));
        const payloadItems = [];

        for (const row of rows) {
          const releaseItemId = Number(row.dataset.riId);
          const drRaw = row.querySelector('.inp-dr-kg').value.trim();
          const verRaw = row.querySelector('.inp-ver-kg').value.trim();
          if (!drRaw) {
            kb.toast('Please enter Delivery Receipt Kg for all items in this release.', 'warning');
            return;
          }
          const deliveryReceiptKg = Number(drRaw);
          if (!(deliveryReceiptKg > 0)) {
            kb.toast('Delivery Receipt Kg must be greater than 0.', 'warning');
            return;
          }
          const itemPayload = { releaseItemId, deliveryReceiptKg };
          if (verRaw !== '') {
            const verifiedKg = Number(verRaw);
            if (!(verifiedKg > 0)) {
              kb.toast('Final Verified Kg must be greater than 0.', 'warning');
              return;
            }
            const reported = Number(row.dataset.reported);
            if (reported > 0 && Math.abs(verifiedKg - reported) / reported > 0.25) {
              const proceed = window.confirm(
                `Sanity Check: Final Verified Weight (${verifiedKg.toFixed(3)} kg) differs by more than 25% from Warehouse Reported Weight (${reported.toFixed(3)} kg).\n\nNote: Enter the FULL final billed weight in kg (e.g. ${reported.toFixed(3)}), NOT the difference.\n\nSave ${verifiedKg.toFixed(3)} kg anyway?`
              );
              if (!proceed) return;
            }
            itemPayload.verifiedKg = verifiedKg;
          }
          payloadItems.push(itemPayload);
        }

        saveBtn.disabled = true;
        try {
          const res = await kb.api('PUT', `/releases/${releaseId}/verify`, { items: payloadItems });
          if (typeof kb.refreshNotifications === 'function') kb.refreshNotifications();
          const flaggedAny = Boolean(res.anyFlagged || res.mismatchesCreated > 0 || res.hasMismatch || (res.items || []).some((i) => i.IsFlagged));
          if (flaggedAny) {
            kb.toast('Weight mismatch flagged! A WeightMismatch notification has been raised.', 'warning');
          } else {
            kb.toast('Released quantities verified! Order is ready for BIR invoicing.', 'success');
          }
          await loadReleases();
        } catch (err) {
          kb.toast(err.message, 'error');
          saveBtn.disabled = false;
        }
      }
    });

    cardsWrap.addEventListener('input', (e) => {
      const drInp = e.target.closest('.inp-dr-kg');
      if (!drInp) return;
      const row = drInp.closest('.verify-item-row');
      const reported = Number(row.dataset.reported);
      const val = parseFloat(drInp.value);
      const deltaCell = row.querySelector('.delta-cell');
      const verInp = row.querySelector('.inp-ver-kg');

      if (Number.isNaN(val) || val <= 0) {
        deltaCell.innerHTML = '<span class="badge badge-neutral">Enter DR kg</span>';
        return;
      }
      const diff = Number((val - reported).toFixed(3));
      if (Math.abs(diff) < 0.0005) {
        deltaCell.innerHTML = '<span class="variance-badge is-match">Exact Match &#10003;</span>';
        verInp.value = reported.toFixed(3);
        verInp.style.borderColor = '';
        verInp.style.background = '';
      } else {
        deltaCell.innerHTML = `<span class="variance-badge is-mismatch">Mismatch: ${diff > 0 ? '+' : ''}${kb.fmtNum(diff, 3)} kg &#9888;</span>`;
        if (Math.abs(Number(verInp.value) - reported) < 0.0005) verInp.value = '';
        verInp.style.borderColor = '#DC2626';
        verInp.style.background = '#FEF2F2';
      }
    });

    loadReleases();
  }

  window.KiloBill.registerScreen('orders', renderOrdersScreen);
  window.KiloBill.registerScreen('verify-quantity', renderVerifyQuantityScreen);
})();

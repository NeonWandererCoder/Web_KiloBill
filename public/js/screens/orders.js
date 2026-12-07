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
    const kb = KB();
    return kb && typeof kb.fmtSteelSpecs === 'function' ? kb.fmtSteelSpecs(item) : 'Standard Steel Spec';
  }

  function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  function itemUnitPrice(it) {
    return Number(it?.UnitPrice ?? it?.PricePerKg ?? 0);
  }

  function itemStockQty(it) {
    return Number(it?.StockQty ?? it?.StockKg ?? 0);
  }

  function renderWorkflowStepper(activeStep) {
    const steps = [
      { num: 1, label: 'Customer Order' },
      { num: 2, label: 'Warehouse Release (DR)' },
      { num: 3, label: 'Verify DR Qty' },
      { num: 4, label: 'VAT-Inc Invoice (Per DR)' },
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
            <strong>Customer Orders, Negotiated Discounts &amp; Partial Deliveries:</strong>
            Create dual-unit orders (<code>Piece</code> pipes &amp; <code>Kg</code> scrap) with weekly 12% VAT-inclusive rates, line-level negotiated discounts (V5/S5), live FIFO stock checks, and multi-DR partial delivery tracking (V15).
          </div>
          <div class="screen-guide-badges">
            <span class="req-pill">V5 · V8 · V15</span>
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
                    <th class="text-right">Lines / DR Progress</th>
                    <th class="text-right">Est. Total (VAT-Inc)</th>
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
      const readyToInvoice = list.filter((o) =>
        o.Status !== 'Cancelled' && (
          o.Status === 'Verified' || o.Status === 'Confirmed' ||
          (Number(o.ReleaseCount || 0) > Number(o.InvoicedReleaseCount || 0) && o.AllReleaseItemsVerified)
        )
      ).length;
      const activeTotalEst = list.filter((o) => o.Status !== 'Cancelled').reduce((s, o) => s + Number(o.EstimatedTotal ?? 0), 0);

      kpiEl.innerHTML = `
        <div class="kpi-card">
          <div class="kpi-label">Orders Shown</div>
          <div class="kpi-value num">${list.length}</div>
          <div class="kpi-sub">Active est: ${kb.fmtPeso(activeTotalEst)}</div>
        </div>
        <div class="kpi-card accent-copper">
          <div class="kpi-label">Pending Warehouse Release</div>
          <div class="kpi-value num">${countBy('Pending')}</div>
          <div class="kpi-sub">Awaiting FIFO stock release</div>
        </div>
        <div class="kpi-card accent-warning">
          <div class="kpi-label">Released (Needs Verification)</div>
          <div class="kpi-value num">${countBy('Released')}</div>
          <div class="kpi-sub">Compare DR qty vs reported qty</div>
        </div>
        <div class="kpi-card accent-success">
          <div class="kpi-label">Ready to Invoice</div>
          <div class="kpi-value num">${readyToInvoice}</div>
          <div class="kpi-sub">Verified DR(s) awaiting billing</div>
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
        const relCnt = Number(o.ReleaseCount || 0);
        const invRelCnt = Number(o.InvoicedReleaseCount || 0);
        const avgDisc = Number(o.AvgDiscountPct || 0);
        const hasUninvoicedVerified = o.Status !== 'Cancelled' && (
          o.Status === 'Verified' || o.Status === 'Confirmed' ||
          (relCnt > invRelCnt && o.AllReleaseItemsVerified)
        );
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
              <div class="num font-semibold">${Number(o.ItemCount || o.LineCount || 0)} line(s)</div>
              <div class="text-xs text-muted">
                ${relCnt > 0 ? `${relCnt} DR${relCnt > 1 ? 's' : ''} (${invRelCnt} inv.)` : 'No DR yet'}
                ${avgDisc > 0 ? ` · <span class="text-copper">${avgDisc.toFixed(1)}% avg disc</span>` : ''}
              </div>
            </td>
            <td class="num text-right font-semibold">${kb.fmtPeso(o.EstimatedTotal ?? o.EstimatedSubtotal ?? 0)}</td>
            <td>
              ${kb.statusBadge(o.Status)}
              ${relCnt > 1 && invRelCnt > 0 && invRelCnt < relCnt ? `<div class="mt-1"><span class="badge badge-warning" style="font-size:10px;">Partial Billing (${invRelCnt}/${relCnt} DR)</span></div>` : ''}
              ${hasFlagged ? `<div class="mt-1"><span class="badge badge-danger" style="font-size:10px;">${o.FlaggedMismatchCount} Qty/Wt Flag</span></div>` : ''}
            </td>
            <td class="text-right">
              <div class="action-btns">
                <button class="btn btn-sm btn-secondary btn-view-order" data-id="${o.OrderID}">View</button>
                ${isBilling && (o.Status === 'Released' || hasFlagged)
                  ? `<button class="btn btn-sm btn-primary btn-goto-verify" data-id="${o.OrderID}">Verify</button>` : ''}
                ${isBilling && hasUninvoicedVerified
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
        size: 'xl',
        bodyHtml: '<div class="loading-box"><div class="spinner"></div><span>Loading order details...</span></div>'
      });
      try {
        const data = await kb.api('GET', `/orders/${orderId}`);
        const o = data.order || data;
        const items = data.items || o.items || [];
        const releases = data.releases || (data.release ? [data.release] : (o.releases || []));
        const invoices = data.invoices || [];

        const grossEst = round2(items.reduce((s, it) => {
          if (it.EstimatedLineTotal != null) return s + Number(it.EstimatedLineTotal);
          const qty = Number(it.OrderedQty ?? it.OrderedKg ?? 0);
          const disc = Number(it.DiscountPct || 0);
          const netRate = round2(itemUnitPrice(it) * (1 - disc / 100));
          return s + round2(qty * netRate);
        }, 0));
        const vat = kb.computeVatInclusive(grossEst, Boolean(o.IsVATExempt));
        const readyReleases = releases.filter((r) => Boolean(r.allVerified) && !Boolean(r.IsInvoiced || r.InvoiceID));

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
                ${o.IsVATExempt ? 'VAT-Exempt (Govt / Exempt)' : '12% VAT-Inclusive'}
              </div>
              <div class="text-xs text-muted mt-1">Credit Limit: <strong>${kb.fmtCreditLimit(o.CreditLimit)}</strong></div>
            </div>
            <div class="card" style="padding:12px;background:#F8FAFC;margin:0;">
              <div class="text-xs text-muted">Order Estimate (12% VAT-Inclusive)</div>
              <div class="num" style="font-weight:700;font-size:17px;color:#1B365D;margin-top:4px;">${kb.fmtPeso(vat.totalAmount)}</div>
              <div class="text-xs text-muted num">
                ${vat.vatRate === 0
                  ? 'VAT-Exempt: ₱0.00 VAT'
                  : `Vatable ${kb.fmtPeso(vat.vatableSales)} · 12% VAT Inc. ${kb.fmtPeso(vat.vatAmount)}`}
              </div>
              ${invoices.length ? `
                <div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:5px;">
                  ${invoices.map((inv) => `
                    <button type="button" class="btn btn-xs btn-secondary btn-open-linked-inv" data-inv="${inv.InvoiceID}">
                      ${kb.esc(inv.InvoiceNo)}${inv.DeliveryReceiptNo ? ` (${kb.esc(inv.DeliveryReceiptNo)})` : ''}
                    </button>
                  `).join('')}
                </div>
              ` : ''}
            </div>
          </div>

          <h4 style="margin:0 0 8px;color:#1B365D;font-size:14px;">Ordered Steel Items</h4>
          <div class="table-wrap" style="margin-bottom:16px;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Steel Item &amp; Mayer Steel Specs</th>
                  <th>Unit</th>
                  <th class="text-right">Ordered / Sent</th>
                  <th class="text-right">Current Stock</th>
                  <th class="text-right">List Price &amp; Disc %</th>
                  <th class="text-right">Est. Line Total</th>
                </tr>
              </thead>
              <tbody>
                ${items.map((it) => {
                  const qty = Number(it.OrderedQty ?? it.OrderedKg ?? 0);
                  const sent = Number(it.ReleasedQty || 0);
                  const disc = Number(it.DiscountPct || 0);
                  const listRate = itemUnitPrice(it);
                  const netRate = it.NetUnitPrice != null ? Number(it.NetUnitPrice) : round2(listRate * (1 - disc / 100));
                  const lineEst = it.EstimatedLineTotal != null ? Number(it.EstimatedLineTotal) : round2(qty * netRate);
                  const lowStock = itemStockQty(it) < qty;
                  return `
                    <tr>
                      <td>
                        <div class="font-semibold">${kb.esc(it.ItemCode)} — ${kb.esc(it.ItemName)}</div>
                        <div class="text-xs text-muted">${kb.esc(formatSpecs(it))}</div>
                      </td>
                      <td>${kb.unitBadge(it)}</td>
                      <td class="num text-right">
                        <div class="font-semibold">${kb.fmtQty(qty, it)}</div>
                        ${sent > 0 ? `<div class="text-xs text-muted">Released: ${kb.fmtQty(sent, it)}</div>` : ''}
                      </td>
                      <td class="text-right">
                        <div class="num">${kb.fmtQty(itemStockQty(it), it)}</div>
                        ${o.Status === 'Pending'
                          ? (lowStock
                              ? '<span class="badge badge-warning" style="font-size:10px;">Requires Production</span>'
                              : '<span class="badge badge-success" style="font-size:10px;">In Stock</span>')
                          : ''}
                      </td>
                      <td class="text-right">
                        <div class="num">${kb.fmtUnitPrice(listRate, it)}</div>
                        ${disc > 0 ? `<div class="text-xs font-semibold text-copper">-${disc.toFixed(1)}% &rarr; ${kb.fmtUnitPrice(netRate, it)}</div>` : ''}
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
            <h4 style="margin:0 0 8px;color:#1B365D;font-size:14px;">Delivery Receipts / Partial Warehouse Releases (${releases.length} DR${releases.length === 1 ? '' : 's'})</h4>
            ${releases.map((rel, relIdx) => {
              const rItems = rel.items || [];
              const relInvoiced = Boolean(rel.IsInvoiced || rel.InvoiceID);
              return `
                <div class="card" style="padding:12px;background:#F8FAFC;margin-bottom:10px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;font-size:13px;">
                    <div class="flex items-center gap-2 flex-wrap">
                      <strong>DR #${relIdx + 1}:</strong> <span class="num font-bold text-navy">${kb.esc(rel.DeliveryReceiptNo || 'DR-' + rel.ReleaseID)}</span>
                      <span class="text-xs text-muted">DR Date: <strong class="num">${kb.fmtDate(rel.DRDate || rel.ReleaseDate)}</strong> · By ${kb.esc(rel.ReleasedByName || 'Warehouse')}</span>
                      ${rel.verificationStatus ? kb.statusBadge(rel.verificationStatus) : ''}
                    </div>
                    <div class="action-btns">
                      ${relInvoiced
                        ? `<button type="button" class="btn btn-xs btn-secondary btn-open-linked-inv" data-inv="${rel.InvoiceID}">Invoiced: ${kb.esc(rel.InvoiceNo || '#' + rel.InvoiceID)}</button>`
                        : rel.allVerified && isBilling && o.Status !== 'Cancelled'
                          ? `<button type="button" class="btn btn-xs btn-primary btn-invoice-dr" data-rel="${rel.ReleaseID}">Issue Invoice for DR &rarr;</button>`
                          : isBilling && o.Status !== 'Cancelled'
                            ? `<button type="button" class="btn btn-xs btn-outline btn-verify-dr" data-rel="${rel.ReleaseID}">Verify DR</button>`
                            : ''}
                    </div>
                  </div>
                  <div class="table-wrap">
                    <table class="data-table">
                      <thead>
                        <tr>
                          <th>Item</th>
                          <th>Unit</th>
                          <th>Batch</th>
                          <th class="text-right">Reported</th>
                          <th class="text-right">DR Qty</th>
                          <th class="text-right">Verified</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${rItems.map((ri) => `
                          <tr>
                            <td>${kb.esc(ri.ItemCode || '')} ${kb.esc(ri.ItemName || '')}</td>
                            <td>${kb.unitBadge(ri)}</td>
                            <td class="num">${kb.esc(ri.BatchNo || '—')}</td>
                            <td class="num text-right">${kb.fmtQty(ri.ReportedKg, ri)}</td>
                            <td class="num text-right">${ri.DeliveryReceiptKg != null ? kb.fmtQty(ri.DeliveryReceiptKg, ri) : '—'}</td>
                            <td class="num text-right font-semibold">${ri.VerifiedKg != null ? kb.fmtQty(ri.VerifiedKg, ri) : '—'}</td>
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
        const canInvoice = isBilling && readyReleases.length > 0 && o.Status !== 'Cancelled';

        const footerHtml = `
          ${isBilling && o.Status === 'Released' ? `<button class="btn btn-secondary" id="btn-detail-verify">Open Quantity Verification</button>` : ''}
          ${canConfirm ? `<button class="btn btn-success" id="btn-detail-confirm">Confirm ${kb.esc(o.FulfillmentType)}</button>` : ''}
          ${canInvoice ? `<button class="btn btn-primary" id="btn-detail-invoice">Proceed to Issue Invoice (${readyReleases.length} DR) &rarr;</button>` : ''}
          ${canCancel ? `<button class="btn btn-danger" id="btn-detail-cancel">Cancel Order</button>` : ''}
          <button class="btn btn-secondary" onclick="window.KiloBill.closeModal()">Close</button>
        `;

        kb.openModal({
          title: `Order ${o.OrderNo} — ${o.CustomerName}`,
          size: 'xl',
          bodyHtml,
          footerHtml,
          onMount: (modalEl) => {
            modalEl.querySelectorAll('.btn-open-linked-inv').forEach((invBtn) => {
              invBtn.addEventListener('click', () => {
                kb.closeModal();
                kb.navigateTo('invoices', { openId: Number(invBtn.dataset.inv) });
              });
            });
            modalEl.querySelectorAll('.btn-invoice-dr').forEach((btn) => {
              btn.addEventListener('click', () => {
                kb.closeModal();
                kb.navigateTo('invoices', { prepareReleaseId: Number(btn.dataset.rel) });
              });
            });
            modalEl.querySelectorAll('.btn-verify-dr').forEach((btn) => {
              btn.addEventListener('click', () => {
                kb.closeModal();
                kb.navigateTo('verify-quantity', { openId: Number(btn.dataset.rel) });
              });
            });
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
                if (readyReleases.length === 1) {
                  kb.navigateTo('invoices', { prepareReleaseId: readyReleases[0].ReleaseID });
                } else {
                  kb.navigateTo('invoices', { prepareOrderId: o.OrderID });
                }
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
        bodyHtml: '<div class="loading-box"><div class="spinner"></div><span>Loading customers and approved Mayer Steel catalog...</span></div>'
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

        const firstItem = catalog[0];
        const lines = [{
          itemId: firstItem.ItemID,
          orderedQty: kb.isPieceUnit(firstItem) ? 20 : 250,
          discountPct: 0
        }];

        const bodyHtml = `
          <div style="display:grid;grid-template-columns:2fr 1fr 1fr;gap:14px;margin-bottom:14px;">
            <div class="form-group">
              <label>Customer <span class="req">*</span></label>
              <select id="no-customer" class="form-control">
                <option value="">-- Select Customer --</option>
                ${customers.map((c) => `
                  <option value="${c.CustomerID}">${kb.esc(c.CustomerCode)} — ${kb.esc(c.CustomerName)}${c.IsVATExempt ? ' [VAT-Exempt]' : ''}</option>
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
            <h4 style="margin:0;color:#1B365D;font-size:14px;">Order Line Items (12% VAT-Inclusive Weekly List · Negotiated Discount % per V5/S5)</h4>
            <button type="button" class="btn btn-sm btn-secondary" id="btn-add-order-line">+ Add Steel Item</button>
          </div>

          <div class="table-wrap" style="margin-bottom:16px;">
            <table class="data-table">
              <thead>
                <tr>
                  <th style="min-width:250px;">Steel Item (Piece / Kg)</th>
                  <th>Mayer Steel Specs</th>
                  <th class="text-right">List Price</th>
                  <th class="text-right" style="width:125px;">Qty / Weight</th>
                  <th class="text-right" style="width:105px;">Discount %</th>
                  <th>Live Stock</th>
                  <th class="text-right">Net Total</th>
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

            function calcLine(l) {
              const item = getCatalogItem(l.itemId);
              const qty = Math.max(0, Number(l.orderedQty) || 0);
              const disc = Math.min(100, Math.max(0, Number(l.discountPct) || 0));
              const listRate = itemUnitPrice(item);
              const netRate = round2(listRate * (1 - disc / 100));
              const lineTotal = round2(qty * netRate);
              return { item, qty, disc, listRate, netRate, lineTotal };
            }

            function updateTotalsAndCreditWarning() {
              const cust = getSelectedCustomer();
              let grossTotal = 0;
              let totalPieces = 0;
              let totalKg = 0;
              lines.forEach((l) => {
                const c = calcLine(l);
                grossTotal = round2(grossTotal + c.lineTotal);
                if (kb.isPieceUnit(c.item)) totalPieces += c.qty;
                else totalKg += c.qty;
              });
              const vat = kb.computeVatInclusive(grossTotal, Boolean(cust?.IsVATExempt));
              const qtySummaryParts = [];
              if (totalPieces > 0) qtySummaryParts.push(kb.fmtQty(totalPieces, 'Piece'));
              if (totalKg > 0) qtySummaryParts.push(kb.fmtQty(totalKg, 'Kg'));

              summaryEl.innerHTML = `
                <div class="pos-summary-box" style="min-width:340px;">
                  <div class="pos-total-row">
                    <span class="text-muted">Total Ordered Qty</span>
                    <strong class="num">${qtySummaryParts.length ? qtySummaryParts.join(' + ') : '0'}</strong>
                  </div>
                  <div class="pos-total-row">
                    <span class="text-muted">${vat.vatRate === 0 ? 'VAT-Exempt Sales' : 'Vatable Sales (Net of 12% VAT)'}</span>
                    <span class="num">${kb.fmtPeso(vat.vatableSales)}</span>
                  </div>
                  <div class="pos-total-row">
                    <span class="text-muted">${vat.vatRate === 0 ? 'BIR VAT (0% — VAT-Exempt)' : '12% VAT Included'}</span>
                    <span class="num">${kb.fmtPeso(vat.vatAmount)}</span>
                  </div>
                  <div class="pos-total-row grand" style="font-size:16px;">
                    <span>Est. Order Total (${vat.vatRate === 0 ? 'VAT-Exempt' : 'VAT-Inc'})</span>
                    <span class="num text-copper">${kb.fmtPeso(vat.totalAmount)}</span>
                  </div>
                </div>
              `;

              if (cust) {
                const hasLimit = cust.CreditLimit !== null && cust.CreditLimit !== undefined && cust.CreditLimit !== '' && Number(cust.CreditLimit) > 0;
                const limit = hasLimit ? Number(cust.CreditLimit) : null;
                const unpaid = Number(cust.CurrentUnpaidBalance || 0);
                const projected = round2(unpaid + vat.totalAmount);
                const exceeded = hasLimit && projected > limit;
                if (exceeded) {
                  creditWarnEl.innerHTML = `
                    <div class="alert alert-danger" style="font-size:13px;">
                      <strong>Credit Limit Exceeded Warning (REQ004):</strong>
                      Unpaid balance (<span class="num">${kb.fmtPeso(unpaid)}</span>)
                      + this order (<span class="num">${kb.fmtPeso(vat.totalAmount)}</span>)
                      = <strong class="num">${kb.fmtPeso(projected)}</strong>,
                      exceeding the optional credit limit of <strong class="num">${kb.fmtPeso(limit)}</strong>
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
                const hasNullLimit = cust.CreditLimit === null || cust.CreditLimit === undefined || cust.CreditLimit === '';
                custBanner.innerHTML = `
                  <div style="display:flex;flex-wrap:wrap;gap:16px;align-items:center;padding:10px 14px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;font-size:13px;">
                    <div><strong>Terms:</strong> ${Number(cust.CreditTermDays) === 0 ? 'Cash (0d)' : `${cust.CreditTermDays} Days`}</div>
                    <div><strong>VAT:</strong> ${cust.IsVATExempt ? '<span class="badge badge-warning">VAT-Exempt (Govt / Exempt)</span>' : '<span class="badge badge-info">12% VAT-Inclusive</span>'}</div>
                    <div><strong>Current Unpaid:</strong> <span class="num font-bold text-navy">${kb.fmtPeso(unpaid)}</span></div>
                    <div><strong>Credit Limit:</strong> ${hasNullLimit ? '<span class="badge badge-info">No Fixed Limit</span>' : `<span class="num font-bold">${kb.fmtPeso(cust.CreditLimit)}</span>`}</div>
                  </div>
                `;
              } else {
                custBanner.innerHTML = '';
              }

              linesTbody.innerHTML = lines.map((line, idx) => {
                const c = calcLine(line);
                const item = c.item;
                const isPc = kb.isPieceUnit(item);
                const stock = itemStockQty(item);
                const enough = stock >= c.qty && c.qty > 0;
                const stockBadge = c.qty <= 0
                  ? `<span class="badge badge-neutral">Enter ${isPc ? 'pcs' : 'kg'}</span>`
                  : enough
                    ? `<span class="badge badge-success">In Stock (${kb.fmtQty(stock, item)})</span>`
                    : `<span class="badge badge-warning">Req. Production (Avail: ${kb.fmtQty(stock, item)})</span>`;

                return `
                  <tr data-idx="${idx}">
                    <td>
                      <select class="form-control no-item-sel" data-idx="${idx}">
                        ${catalog.map((it) => `
                          <option value="${it.ItemID}" ${Number(it.ItemID) === Number(line.itemId) ? 'selected' : ''}>
                            [${kb.getBillingUnit(it)}] ${kb.esc(it.ItemCode)} — ${kb.esc(it.ItemName)} (${kb.fmtQty(itemStockQty(it), it)} · ${kb.fmtUnitPrice(itemUnitPrice(it), it)})
                          </option>
                        `).join('')}
                      </select>
                    </td>
                    <td>
                      <div>${kb.unitBadge(item)}</div>
                      <div class="text-xs text-muted mt-1">${item ? kb.esc(formatSpecs(item)) : '—'}</div>
                    </td>
                    <td class="num text-right font-semibold">
                      <div>${kb.fmtUnitPrice(c.listRate, item)}</div>
                      ${c.disc > 0 ? `<div class="text-xs text-copper">Net ${kb.fmtUnitPrice(c.netRate, item)}</div>` : ''}
                    </td>
                    <td>
                      <div class="text-xs text-muted text-right mb-1">${isPc ? 'Qty (pcs)' : 'Weight (kg)'}</div>
                      <input type="number" class="form-control num no-qty-inp" data-idx="${idx}"
                        step="${isPc ? '1' : '0.001'}" min="${isPc ? '1' : '0.001'}" value="${line.orderedQty}" style="text-align:right;" />
                    </td>
                    <td>
                      <div class="text-xs text-muted text-right mb-1">Disc %</div>
                      <input type="number" class="form-control num no-disc-inp" data-idx="${idx}"
                        step="0.5" min="0" max="100" value="${line.discountPct}" style="text-align:right;" />
                    </td>
                    <td class="no-stock-cell">${stockBadge}</td>
                    <td class="num text-right font-semibold no-total-cell">${kb.fmtPeso(c.lineTotal)}</td>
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
              lines.push({
                itemId: nextItem.ItemID,
                orderedQty: kb.isPieceUnit(nextItem) ? 20 : 250,
                discountPct: 0
              });
              renderLinesAndTotals();
            });

            linesTbody.addEventListener('change', (e) => {
              const sel = e.target.closest('.no-item-sel');
              if (sel) {
                const idx = Number(sel.dataset.idx);
                const nextItem = getCatalogItem(sel.value);
                lines[idx].itemId = Number(sel.value);
                if (nextItem) {
                  lines[idx].orderedQty = kb.isPieceUnit(nextItem) ? 20 : 250;
                }
                renderLinesAndTotals();
              }
            });

            linesTbody.addEventListener('input', (e) => {
              const qtyInp = e.target.closest('.no-qty-inp');
              const discInp = e.target.closest('.no-disc-inp');
              if (!qtyInp && !discInp) return;
              const idx = Number((qtyInp || discInp).dataset.idx);
              if (qtyInp) lines[idx].orderedQty = parseFloat(qtyInp.value) || 0;
              if (discInp) lines[idx].discountPct = Math.min(100, Math.max(0, parseFloat(discInp.value) || 0));

              const tr = (qtyInp || discInp).closest('tr');
              const c = calcLine(lines[idx]);
              const isPc = kb.isPieceUnit(c.item);
              const stock = itemStockQty(c.item);
              const stockCell = tr.querySelector('.no-stock-cell');
              const totalCell = tr.querySelector('.no-total-cell');
              if (stockCell) {
                stockCell.innerHTML = c.qty <= 0
                  ? `<span class="badge badge-neutral">Enter ${isPc ? 'pcs' : 'kg'}</span>`
                  : stock >= c.qty
                    ? `<span class="badge badge-success">In Stock (${kb.fmtQty(stock, c.item)})</span>`
                    : `<span class="badge badge-warning">Req. Production (Avail: ${kb.fmtQty(stock, c.item)})</span>`;
              }
              if (totalCell) totalCell.textContent = kb.fmtPeso(c.lineTotal);
              const rateTd = tr.children[2];
              if (rateTd) {
                rateTd.innerHTML = `<div>${kb.fmtUnitPrice(c.listRate, c.item)}</div>${c.disc > 0 ? `<div class="text-xs text-copper">Net ${kb.fmtUnitPrice(c.netRate, c.item)}</div>` : ''}`;
              }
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
                .filter((l) => Number(l.itemId) > 0 && Number(l.orderedQty) > 0)
                .map((l) => ({
                  itemId: Number(l.itemId),
                  orderedQty: Number(l.orderedQty),
                  discountPct: Math.min(100, Math.max(0, Number(l.discountPct) || 0))
                }));
              if (!validItems.length || validItems.length !== lines.length) {
                kb.toast('All order lines must have a valid steel item and positive quantity/weight.', 'warning');
                return;
              }
              if (validItems.some((l) => l.discountPct < 0 || l.discountPct > 100)) {
                kb.toast('Negotiated Discount % must be between 0% and 100%.', 'warning');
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
            <strong>Verify Released Steel Quantities (Per Delivery Receipt):</strong>
            Reconcile <strong>Warehouse Reported qty</strong> (<code>pcs</code> / <code>kg</code>) against the signed <strong>Delivery Receipt (DR)</strong> before invoicing each DR (V15). Exact matches lock automatically; discrepancies raise a <code>WeightMismatch</code> alert and block invoicing until confirmed.
          </div>
          <div class="screen-guide-badges">
            <span class="req-pill">REQ015–REQ019 · V15</span>
            <span class="req-pill copper">Step 3 of 5</span>
          </div>
        </div>

        ${renderWorkflowStepper(3)}

        <div class="info-callout">
          <div class="info-callout-icon">&#8505;</div>
          <div class="info-callout-body">
            <div class="info-callout-title">How Saving Verification Works (3-Way DR Reconciliation Gate)</div>
            <strong>1. Exact Match (DR Qty = Reported Qty):</strong> Clicking <em>Save Verification</em> locks <code>Verified</code> qty and unlocks <strong>Issue Invoice for DR &rarr;</strong>.<br />
            <strong>2. Qty/Weight Mismatch (DR &ne; Reported):</strong> Leave <em>Final Verified</em> blank to flag the variance &amp; alert Billing (blocking invoicing per REQ019), or enter the warehouse-confirmed qty to resolve &amp; proceed.
          </div>
        </div>

        <div class="kpi-grid" id="verify-kpis"></div>

        <div class="card" style="margin-bottom:16px;">
          <div class="card-header">
            <div>
              <div class="card-title">Warehouse Release vs. Delivery Receipt Comparison</div>
              <div class="card-subtitle">Ordered &rarr; Warehouse Reported &rarr; Delivery Receipt (DR) &rarr; Final Verified (unit-aware pcs / kg)</div>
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
        const isDrInvoiced = Boolean(rel.IsInvoiced || rel.InvoiceID);
        flaggedItemsCount += items.filter((i) => Boolean(i.IsFlagged)).length;
        if (!allVerified && !hasFlagged) pendingCount++;
        if (allVerified && !isDrInvoiced && rel.OrderStatus !== 'Cancelled') readyInvoiceCount++;
      });

      kpiEl.innerHTML = `
        <div class="kpi-card accent-copper">
          <div class="kpi-label">Pending Verification</div>
          <div class="kpi-value num">${pendingCount}</div>
          <div class="kpi-sub">Awaiting DR qty entry</div>
        </div>
        <div class="kpi-card ${flaggedItemsCount > 0 ? 'accent-danger' : 'accent-success'}">
          <div class="kpi-label">Flagged Qty/Weight Mismatches</div>
          <div class="kpi-value num">${flaggedItemsCount}</div>
          <div class="kpi-sub">Requires warehouse confirmation</div>
        </div>
        <div class="kpi-card accent-success">
          <div class="kpi-label">Verified DRs Ready to Invoice</div>
          <div class="kpi-value num">${readyInvoiceCount}</div>
          <div class="kpi-sub">1 Sales Invoice per DR (V15)</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Releases Tracked</div>
          <div class="kpi-value num">${state.releases.length}</div>
          <div class="kpi-sub">FIFO-deducted warehouse dispatches</div>
        </div>
      `;
    }

    function fmtInputQty(val, unitOrItem) {
      if (val === '' || val === null || val === undefined || Number.isNaN(Number(val))) return '';
      return kb.isPieceUnit(unitOrItem)
        ? (Math.abs(Number(val) - Math.round(Number(val))) < 0.0005 ? String(Math.round(Number(val))) : String(Number(val)))
        : Number(val).toFixed(3);
    }

    function renderVarianceBadge(reported, drVal, verVal, isFlagged, unitOrItem) {
      const u = kb.unitShort(unitOrItem);
      const dec = kb.isPieceUnit(unitOrItem) ? 0 : 3;
      if (drVal === '' || drVal === null || Number.isNaN(Number(drVal))) {
        return `<span class="badge badge-neutral">Awaiting DR ${u}</span>`;
      }
      const diff = Number((Number(drVal) - Number(reported)).toFixed(3));
      const diffFmt = `${diff > 0 ? '+' : ''}${kb.fmtNum(diff, dec)} ${u}`;
      if (isFlagged && (verVal === '' || verVal === null)) {
        return `<span class="variance-badge is-mismatch">Mismatch: ${diffFmt} &#9888;</span>`;
      }
      if (Math.abs(diff) < 0.0005) {
        return '<span class="variance-badge is-match">Exact Match &#10003;</span>';
      }
      if (verVal !== '' && verVal !== null && !isFlagged) {
        return `<span class="variance-badge is-match">Verified: ${kb.fmtQty(verVal, unitOrItem)} &#10003;</span><div class="text-xs text-muted mt-1">DR vs Reported: ${diffFmt}</div>`;
      }
      return `<span class="variance-badge is-mismatch">Mismatch: ${diffFmt} &#9888;</span>`;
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
        const isDrInvoiced = Boolean(rel.IsInvoiced || rel.InvoiceID);
        const isHighlighted = (highlightOrderId && Number(rel.OrderID) === highlightOrderId)
          || (highlightReleaseId && Number(rel.ReleaseID) === highlightReleaseId);
        const borderStyle = hasFlagged
          ? 'border-left:4px solid #DC2626;'
          : isDrInvoiced
            ? 'border-left:4px solid #1B365D;'
            : allVerified
              ? 'border-left:4px solid #0F766E;'
              : 'border-left:4px solid #C86D1F;';
        const highlightBox = isHighlighted ? 'box-shadow:0 0 0 2px #C86D1F;' : '';

        return `
          <div class="card verify-release-card" data-release-id="${rel.ReleaseID}" data-order-id="${rel.OrderID}" style="${borderStyle}${highlightBox}">
            <div class="card-header">
              <div>
                <div class="flex items-center gap-2 flex-wrap">
                  <strong class="num" style="font-size:15.5px;color:#1B365D;">${kb.esc(rel.DeliveryReceiptNo || 'DR #' + rel.ReleaseID)}</strong>
                  <span class="badge badge-navy">${kb.esc(rel.OrderNo)}</span>
                  <span>&mdash; ${kb.esc(rel.CustomerName)}</span>
                  ${hasFlagged ? '<span class="badge badge-danger">Mismatch Flagged</span>' : ''}
                  ${isDrInvoiced
                    ? `<button type="button" class="btn btn-xs btn-secondary btn-open-dr-inv" data-inv-id="${rel.InvoiceID}">Invoiced: ${kb.esc(rel.InvoiceNo || '#' + rel.InvoiceID)}</button>`
                    : allVerified
                      ? '<span class="badge badge-success">Verified · Ready to Invoice &#10003;</span>'
                      : '<span class="badge badge-warning">Pending Verification</span>'}
                </div>
                <div class="text-xs text-muted mt-1">
                  DR Date: <strong class="num">${kb.fmtDate(rel.DRDate || rel.ReleaseDate)}</strong>
                  &bull; Released: <span class="num">${kb.fmtDateTime(rel.ReleaseDate)}</span>
                  &bull; By: ${kb.esc(rel.ReleasedByName || 'Warehouse Staff')}
                </div>
              </div>
              <div class="action-btns">
                ${isBilling && !isDrInvoiced && !allVerified ? `
                  <button type="button" class="btn btn-sm btn-secondary btn-match-all-card" title="Copy Warehouse Reported qty to DR qty for all items in this release">Match All = Reported</button>
                ` : ''}
                ${allVerified && !isDrInvoiced && isBilling && rel.OrderStatus !== 'Cancelled' ? `
                  <button type="button" class="btn btn-success btn-proceed-invoice" data-release-id="${rel.ReleaseID}" data-order-id="${rel.OrderID}">
                    Issue Invoice for DR &rarr;
                  </button>
                ` : ''}
              </div>
            </div>

            <div class="card-body no-pad">
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Steel Item &amp; FIFO Batch</th>
                      <th>Unit</th>
                      <th class="text-right">Ordered</th>
                      <th class="text-right">Warehouse Reported</th>
                      <th class="text-right" style="width:185px;">Delivery Receipt Qty</th>
                      <th>Variance Comparison</th>
                      <th class="text-right" style="width:190px;">Final Verified Qty</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${items.map((it) => {
                      const isPc = kb.isPieceUnit(it);
                      const unit = kb.getBillingUnit(it);
                      const reported = Number(it.ReportedKg);
                      const drVal = it.DeliveryReceiptKg != null ? Number(it.DeliveryReceiptKg) : '';
                      const verVal = it.VerifiedKg != null ? Number(it.VerifiedKg) : '';
                      const isFlagged = Boolean(it.IsFlagged);
                      const locked = !isBilling || isDrInvoiced;
                      const deltaHtml = renderVarianceBadge(reported, drVal, verVal, isFlagged, it);

                      return `
                        <tr class="verify-item-row ${isFlagged ? 'row-flagged' : ''}" data-ri-id="${it.ReleaseItemID}" data-unit="${unit}" data-reported="${reported}" data-flagged="${isFlagged ? '1' : '0'}">
                          <td>
                            <div class="font-semibold text-navy">${kb.esc(it.ItemCode)} — ${kb.esc(it.ItemName)}</div>
                            <div class="text-xs text-muted">${kb.esc(formatSpecs(it))} &bull; Batch: <span class="num">${kb.esc(it.BatchNo || '—')}</span></div>
                          </td>
                          <td>${kb.unitBadge(it)}</td>
                          <td class="num text-right">${kb.fmtQty(it.OrderedQty ?? it.OrderedKg ?? 0, it)}</td>
                          <td class="num text-right font-bold text-navy">${kb.fmtQty(reported, it)}</td>
                          <td>
                            <div class="flex gap-1 items-center">
                              <input type="number" class="form-control num inp-dr-kg"
                                step="${isPc ? '1' : '0.001'}" min="${isPc ? '1' : '0.001'}"
                                value="${fmtInputQty(drVal, it)}" placeholder="${fmtInputQty(reported, it)}"
                                style="text-align:right;font-weight:600;" ${locked ? 'disabled' : ''} />
                              ${!locked ? `<button type="button" class="btn btn-xs btn-secondary btn-match-reported" title="Set DR qty equal to Warehouse Reported qty">=</button>` : ''}
                            </div>
                          </td>
                          <td class="delta-cell">${deltaHtml}</td>
                          <td>
                            <input type="number" class="form-control num inp-ver-kg"
                              step="${isPc ? '1' : '0.001'}" min="${isPc ? '1' : '0.001'}"
                              value="${fmtInputQty(verVal, it)}"
                              placeholder="${isFlagged ? 'Warehouse-confirmed ' + kb.unitShort(it) : 'Auto when matched'}"
                              style="text-align:right;font-weight:700;${isFlagged ? 'border-color:#DC2626;background:#FEF2F2;' : ''}"
                              ${locked ? 'disabled' : ''} />
                            ${isFlagged && !locked ? `<div class="text-xs" style="color:#B91C1C;margin-top:2px;">Enter confirmed ${kb.unitShort(it)} after warehouse check</div>` : ''}
                          </td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              </div>

              ${isBilling && !isDrInvoiced ? `
                <div class="card-footer" style="flex-wrap:wrap;">
                  <div class="text-xs text-muted">
                    Saving checks all rows above: exact matches lock <strong>Final Verified Qty</strong>; mismatches without a confirmed qty raise a <strong>WeightMismatch</strong> alert.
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
      const openInvBtn = e.target.closest('.btn-open-dr-inv');
      if (openInvBtn && openInvBtn.dataset.invId) {
        kb.navigateTo('invoices', { openId: Number(openInvBtn.dataset.invId) });
        return;
      }

      const matchAllBtn = e.target.closest('.btn-match-all-card');
      if (matchAllBtn) {
        const card = matchAllBtn.closest('.verify-release-card');
        card.querySelectorAll('.verify-item-row').forEach((row) => {
          const reported = Number(row.dataset.reported);
          const unit = row.dataset.unit || 'Kg';
          const drInp = row.querySelector('.inp-dr-kg');
          const verInp = row.querySelector('.inp-ver-kg');
          if (!drInp.disabled) {
            const f = fmtInputQty(reported, unit);
            drInp.value = f;
            verInp.value = f;
            row.querySelector('.delta-cell').innerHTML = '<span class="variance-badge is-match">Exact Match &#10003;</span>';
            verInp.style.borderColor = '';
            verInp.style.background = '';
          }
        });
        kb.toast('Matched all DR quantities to Warehouse Reported quantities. Click "Save Verification" to lock.', 'info');
        return;
      }

      const matchBtn = e.target.closest('.btn-match-reported');
      if (matchBtn) {
        const row = matchBtn.closest('.verify-item-row');
        const reported = Number(row.dataset.reported);
        const unit = row.dataset.unit || 'Kg';
        const drInp = row.querySelector('.inp-dr-kg');
        const verInp = row.querySelector('.inp-ver-kg');
        const f = fmtInputQty(reported, unit);
        drInp.value = f;
        verInp.value = f;
        row.querySelector('.delta-cell').innerHTML = '<span class="variance-badge is-match">Exact Match &#10003;</span>';
        verInp.style.borderColor = '';
        verInp.style.background = '';
        return;
      }

      const proceedBtn = e.target.closest('.btn-proceed-invoice');
      if (proceedBtn) {
        kb.navigateTo('invoices', {
          prepareReleaseId: Number(proceedBtn.dataset.releaseId),
          prepareOrderId: Number(proceedBtn.dataset.orderId)
        });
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
          const unit = row.dataset.unit || 'Kg';
          const drRaw = row.querySelector('.inp-dr-kg').value.trim();
          const verRaw = row.querySelector('.inp-ver-kg').value.trim();
          if (!drRaw) {
            kb.toast('Please enter Delivery Receipt Qty for all items in this release.', 'warning');
            return;
          }
          const deliveryReceiptQty = Number(drRaw);
          if (!(deliveryReceiptQty > 0)) {
            kb.toast('Delivery Receipt Qty must be greater than 0.', 'warning');
            return;
          }
          const itemPayload = { releaseItemId, deliveryReceiptQty };
          if (verRaw !== '') {
            const verifiedQty = Number(verRaw);
            if (!(verifiedQty > 0)) {
              kb.toast('Final Verified Qty must be greater than 0.', 'warning');
              return;
            }
            const reported = Number(row.dataset.reported);
            if (reported > 0 && Math.abs(verifiedQty - reported) / reported > 0.25) {
              const proceed = window.confirm(
                `Sanity Check: Final Verified Qty (${kb.fmtQty(verifiedQty, unit)}) differs by more than 25% from Warehouse Reported Qty (${kb.fmtQty(reported, unit)}).\n\nNote: Enter the FULL final billed qty, NOT the difference.\n\nSave ${kb.fmtQty(verifiedQty, unit)} anyway?`
              );
              if (!proceed) return;
            }
            itemPayload.verifiedQty = verifiedQty;
          }
          payloadItems.push(itemPayload);
        }

        saveBtn.disabled = true;
        try {
          const res = await kb.api('PUT', `/releases/${releaseId}/verify`, { items: payloadItems });
          if (typeof kb.refreshNotifications === 'function') kb.refreshNotifications();
          const flaggedAny = Boolean(res.anyFlagged || res.mismatchesCreated > 0 || res.hasMismatch || (res.items || []).some((i) => i.IsFlagged));
          if (flaggedAny) {
            kb.toast('Qty/weight mismatch flagged! A WeightMismatch notification has been raised.', 'warning');
          } else {
            kb.toast('Delivery Receipt quantities verified! This DR is ready for BIR invoicing.', 'success');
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
      const unit = row.dataset.unit || 'Kg';
      const u = kb.unitShort(unit);
      const dec = kb.isPieceUnit(unit) ? 0 : 3;
      const val = parseFloat(drInp.value);
      const deltaCell = row.querySelector('.delta-cell');
      const verInp = row.querySelector('.inp-ver-kg');

      if (Number.isNaN(val) || val <= 0) {
        deltaCell.innerHTML = `<span class="badge badge-neutral">Enter DR ${u}</span>`;
        return;
      }
      const diff = Number((val - reported).toFixed(3));
      if (Math.abs(diff) < 0.0005) {
        deltaCell.innerHTML = '<span class="variance-badge is-match">Exact Match &#10003;</span>';
        verInp.value = fmtInputQty(reported, unit);
        verInp.style.borderColor = '';
        verInp.style.background = '';
      } else {
        deltaCell.innerHTML = `<span class="variance-badge is-mismatch">Mismatch: ${diff > 0 ? '+' : ''}${kb.fmtNum(diff, dec)} ${u} &#9888;</span>`;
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

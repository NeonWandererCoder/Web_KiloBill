/* ============================================================================
   KiloBill — Screen 7 (Issue & Print Invoice) & Screen 9 (Disputes & Memos)
   File: public/js/screens/invoicing.js
   Registers: 'invoices' and 'disputes'
   ============================================================================ */
(function () {
  'use strict';

  const KB = () => window.KiloBill;

  function todayIso() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function addDaysIso(isoDate, days) {
    const base = new Date(`${isoDate || todayIso()}T00:00:00`);
    if (Number.isNaN(base.getTime())) return isoDate || todayIso();
    base.setDate(base.getDate() + (Number(days) || 0));
    return `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(base.getDate()).padStart(2, '0')}`;
  }

  function formatSpecs(line) {
    const parts = [];
    if (line.OuterDiameterMm != null) parts.push(`OD ${Number(line.OuterDiameterMm)}mm`);
    if (line.WallThicknessMm != null) parts.push(`W ${Number(line.WallThicknessMm)}mm`);
    if (line.LengthM != null) parts.push(`L ${Number(line.LengthM)}m`);
    return parts.length ? parts.join(' × ') : '—';
  }

  function buildPrintableBirInvoiceHtml(detail) {
    const kb = KB();
    const inv = detail.invoice || detail;
    const lines = detail.lines || inv.lines || [];
    const charges = detail.charges || inv.charges || [];
    const vatRate = Number(inv.VATRate ?? 12);
    const isExempt = vatRate === 0;
    const subtotal = Number(inv.Subtotal || 0);
    const chargesTotal = Number(inv.ChargesTotal || 0);
    const taxableBase = subtotal + chargesTotal;
    const vatAmt = Number(inv.VATAmount || 0);
    const grandTotal = Number(inv.TotalAmount || 0);
    const sourceText = inv.OrderNo
      ? `Customer Order ${inv.OrderNo}`
      : inv.ReceiptNo
        ? `POS Credit Sale ${inv.ReceiptNo}`
        : inv.OrderID
          ? `Order #${inv.OrderID}`
          : `POS Sale #${inv.SaleID}`;

    return `
      <div class="bir-invoice-doc" style="font-family:'Segoe UI',system-ui,sans-serif;color:#0F172A;max-width:780px;margin:0 auto;padding:24px;background:#FFF;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #1B365D;padding-bottom:14px;margin-bottom:16px;">
          <div>
            <div style="font-size:20px;font-weight:800;color:#1B365D;letter-spacing:0.3px;">MAYER STEEL PIPE CORPORATION</div>
            <div style="font-size:12px;color:#475569;margin-top:2px;">Valenzuela City, Metro Manila, Philippines</div>
            <div style="font-size:11px;color:#64748B;">VAT Reg. TIN: 000-412-889-000 &bull; Steel Pipe Manufacturing &amp; Distribution</div>
          </div>
          <div style="text-align:right;">
            <div style="display:inline-block;background:#1B365D;color:#FFF;padding:4px 12px;border-radius:4px;font-size:12px;font-weight:700;letter-spacing:1px;">SALES INVOICE</div>
            <div style="font-size:18px;font-weight:800;color:#C86D1F;margin-top:6px;font-variant-numeric:tabular-nums;">${kb.esc(inv.InvoiceNo)}</div>
            <div style="font-size:11px;color:#475569;">Date Issued: <strong>${kb.fmtDate(inv.InvoiceDate)}</strong></div>
            <div style="font-size:11px;color:#475569;">Due Date: <strong>${kb.fmtDate(inv.DueDate)}</strong></div>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1.4fr 1fr;gap:14px;margin-bottom:16px;padding:12px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px;font-size:12px;">
          <div>
            <div style="font-size:10px;text-transform:uppercase;color:#64748B;font-weight:700;">Sold To</div>
            <div style="font-size:14px;font-weight:700;color:#1B365D;margin-top:2px;">${kb.esc(inv.CustomerName)}</div>
            <div style="color:#334155;margin-top:2px;">${kb.esc(inv.Address || inv.CustomerAddress || 'Valenzuela / Metro Manila, Philippines')}</div>
            <div style="color:#334155;margin-top:2px;">TIN: <strong>${kb.esc(inv.TIN || 'N/A')}</strong> &bull; Code: <strong>${kb.esc(inv.CustomerCode || '')}</strong></div>
          </div>
          <div style="border-left:1px solid #CBD5E1;padding-left:12px;">
            <div style="font-size:10px;text-transform:uppercase;color:#64748B;font-weight:700;">Billing Reference</div>
            <div style="margin-top:3px;">Source: <strong>${kb.esc(sourceText)}</strong></div>
            <div style="margin-top:2px;">VAT Class: <strong>${isExempt ? 'VAT-Exempt (0%)' : 'VATable (12% BIR VAT)'}</strong></div>
            <div style="margin-top:2px;">Issued By: <strong>${kb.esc(inv.IssuedByName || 'Billing Department')}</strong></div>
          </div>
        </div>

        <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:14px;">
          <thead>
            <tr style="background:#1B365D;color:#FFF;">
              <th style="padding:8px;text-align:left;">Item Description</th>
              <th style="padding:8px;text-align:left;">Specifications</th>
              <th style="padding:8px;text-align:right;">Verified Qty (kg)</th>
              <th style="padding:8px;text-align:right;">Unit Price / kg</th>
              <th style="padding:8px;text-align:right;">Amount (₱)</th>
            </tr>
          </thead>
          <tbody>
            ${lines.map((ln) => `
              <tr style="border-bottom:1px solid #E2E8F0;">
                <td style="padding:8px;">
                  <strong>${kb.esc(ln.ItemCode || '')}</strong> ${kb.esc(ln.ItemName || '')}
                </td>
                <td style="padding:8px;color:#475569;">${kb.esc(formatSpecs(ln))}</td>
                <td style="padding:8px;text-align:right;font-variant-numeric:tabular-nums;">${kb.fmtNum(ln.QuantityKg, 3)}</td>
                <td style="padding:8px;text-align:right;font-variant-numeric:tabular-nums;">${kb.fmtPeso(ln.PricePerKg)}</td>
                <td style="padding:8px;text-align:right;font-weight:600;font-variant-numeric:tabular-nums;">${kb.fmtPeso(ln.LineTotal)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        ${charges.length ? `
          <div style="margin-bottom:14px;">
            <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#1B365D;margin-bottom:6px;">Additional Charges</div>
            <table style="width:100%;border-collapse:collapse;font-size:12px;">
              <tbody>
                ${charges.map((ch) => `
                  <tr style="border-bottom:1px solid #E2E8F0;">
                    <td style="padding:6px 8px;width:140px;"><strong>${kb.esc(ch.ChargeType)}</strong></td>
                    <td style="padding:6px 8px;color:#475569;">${kb.esc(ch.Description || 'Standard charge')}</td>
                    <td style="padding:6px 8px;text-align:right;font-weight:600;font-variant-numeric:tabular-nums;">${kb.fmtPeso(ch.Amount)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : ''}

        <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:16px;margin-top:16px;">
          <div style="flex:1;font-size:11px;color:#475569;padding:10px;border:1px dashed #94A3B8;border-radius:6px;background:#FFFDF9;">
            <div style="font-weight:700;color:#1B365D;margin-bottom:3px;">IMMUTABILITY &amp; BIR COMPLIANCE NOTICE</div>
            This Sales Invoice is an immutable official record of Mayer Steel Pipe Corporation.
            Once issued, amounts and line items cannot be altered or deleted.
            Authorized billing corrections are processed exclusively via official Credit or Debit Memos.
          </div>
          <div style="min-width:265px;border:1px solid #CBD5E1;border-radius:6px;padding:10px 14px;font-size:12px;background:#F8FAFC;">
            <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
              <span>Items Subtotal:</span><span style="font-variant-numeric:tabular-nums;">${kb.fmtPeso(subtotal)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
              <span>Additional Charges:</span><span style="font-variant-numeric:tabular-nums;">${kb.fmtPeso(chargesTotal)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;margin-bottom:4px;border-top:1px solid #E2E8F0;padding-top:4px;">
              <span>${isExempt ? 'VAT-Exempt Sales:' : 'VATable Sales:'}</span>
              <span style="font-variant-numeric:tabular-nums;">${kb.fmtPeso(taxableBase)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;margin-bottom:6px;">
              <span>BIR VAT (${vatRate.toFixed(0)}%):</span>
              <span style="font-variant-numeric:tabular-nums;">${kb.fmtPeso(vatAmt)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:15px;font-weight:800;color:#1B365D;border-top:2px solid #1B365D;padding-top:6px;">
              <span>TOTAL AMOUNT DUE:</span>
              <span style="font-variant-numeric:tabular-nums;color:#C86D1F;">${kb.fmtPeso(grandTotal)}</span>
            </div>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:24px;margin-top:34px;font-size:11px;text-align:center;color:#475569;">
          <div>
            <div style="border-bottom:1px solid #475569;height:24px;margin-bottom:4px;"></div>
            <div>Prepared By (Billing Clerk)</div>
          </div>
          <div>
            <div style="border-bottom:1px solid #475569;height:24px;margin-bottom:4px;"></div>
            <div>Authorized Signatory</div>
          </div>
          <div>
            <div style="border-bottom:1px solid #475569;height:24px;margin-bottom:4px;"></div>
            <div>Received By (Customer Signature)</div>
          </div>
        </div>
      </div>
    `;
  }

  /* ==========================================================================
     SCREEN 7: ISSUE & PRINT INVOICE ('invoices')
     ========================================================================== */
  function renderInvoicesScreen(container, params) {
    const kb = KB();
    const isBilling = kb.hasRole('Billing Clerk');
    const state = {
      tab: isBilling ? 'ready' : 'issued',
      statusFilter: 'All',
      q: '',
      readyOrders: [],
      invoices: []
    };

    if (params?.openId) state.tab = 'issued';
    if (params?.prepareOrderId && isBilling) state.tab = 'ready';

    container.innerHTML = `
      <div class="screen-section" id="invoices-screen">
        <div class="kpi-grid" id="inv-kpis"></div>

        <div class="tabs" id="inv-tabs">
          ${isBilling ? `<button class="tab-btn ${state.tab === 'ready' ? 'active' : ''}" data-tab="ready">Ready to Invoice (Verified Orders)</button>` : ''}
          <button class="tab-btn ${state.tab === 'issued' ? 'active' : ''}" data-tab="issued">Issued Invoices (Immutable)</button>
        </div>

        <div class="card">
          <div class="card-header" id="inv-issued-controls" style="display:${state.tab === 'issued' ? 'flex' : 'none'};">
            <div class="toolbar-group">
              <input type="text" id="inv-search" class="search-input" placeholder="Search invoice no, customer, order..." style="min-width:240px;" />
              <select id="inv-status-filter" class="form-control" style="width:auto;">
                <option value="All">All Statuses</option>
                <option value="Open">Open (Unpaid/Partial/Overdue)</option>
                <option value="Unpaid">Unpaid</option>
                <option value="Partially Paid">Partially Paid</option>
                <option value="Overdue">Overdue</option>
                <option value="Paid">Paid</option>
              </select>
            </div>
            <span class="badge badge-navy">BIR-Compliant Immutable Ledger</span>
          </div>

          <div class="card-body no-pad" id="inv-tab-body">
            <div class="loading-box"><div class="spinner"></div><span>Loading invoicing data...</span></div>
          </div>
        </div>
      </div>
    `;

    const kpiEl = container.querySelector('#inv-kpis');
    const tabsWrap = container.querySelector('#inv-tabs');
    const tabBody = container.querySelector('#inv-tab-body');
    const issuedControls = container.querySelector('#inv-issued-controls');
    const searchInp = container.querySelector('#inv-search');
    const statusSel = container.querySelector('#inv-status-filter');

    async function loadAll() {
      try {
        const qs = new URLSearchParams();
        if (state.statusFilter !== 'All') qs.set('status', state.statusFilter);
        if (state.q.trim()) qs.set('q', state.q.trim());

        const reqs = [kb.api('GET', `/invoices?${qs.toString()}`)];
        if (isBilling) reqs.push(kb.api('GET', '/invoices/ready-orders'));
        const [invRes, readyRes] = await Promise.all(reqs);

        state.invoices = Array.isArray(invRes) ? invRes : (invRes.invoices || invRes.data || []);
        state.readyOrders = readyRes ? (Array.isArray(readyRes) ? readyRes : (readyRes.orders || readyRes.data || [])) : [];

        renderKpis();
        renderActiveTab();
      } catch (err) {
        tabBody.innerHTML = `<div style="padding:24px;text-align:center;color:#DC2626;">${kb.esc(err.message)}</div>`;
        kb.toast(err.message, 'error');
      }
    }

    function renderKpis() {
      const totalIssued = state.invoices.length;
      const totalBilled = state.invoices.reduce((s, i) => s + Number(i.TotalAmount || 0), 0);
      const totalRemaining = state.invoices.reduce((s, i) => s + Math.max(0, Number(i.RemainingBalance || 0)), 0);
      const overdueCount = state.invoices.filter((i) => i.PaymentStatus === 'Overdue').length;

      kpiEl.innerHTML = `
        ${isBilling ? `
          <div class="kpi-card">
            <div class="kpi-label">Ready to Invoice</div>
            <div class="kpi-value num" style="color:#C86D1F;">${state.readyOrders.length}</div>
            <div class="kpi-sub">Verified orders awaiting billing</div>
          </div>
        ` : ''}
        <div class="kpi-card">
          <div class="kpi-label">Issued Invoices</div>
          <div class="kpi-value num">${totalIssued}</div>
          <div class="kpi-sub">Immutable BIR records</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Billed Amount</div>
          <div class="kpi-value num">${kb.fmtPeso(totalBilled)}</div>
          <div class="kpi-sub">Inclusive of charges &amp; VAT</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Outstanding Balance</div>
          <div class="kpi-value num" style="color:${overdueCount > 0 ? '#DC2626' : '#1B365D'};">${kb.fmtPeso(totalRemaining)}</div>
          <div class="kpi-sub">${overdueCount} overdue invoice(s)</div>
        </div>
      `;
    }

    function renderActiveTab() {
      issuedControls.style.display = state.tab === 'issued' ? 'flex' : 'none';
      tabsWrap.querySelectorAll('.tab-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.tab === state.tab);
      });

      if (state.tab === 'ready' && isBilling) {
        if (!state.readyOrders.length) {
          tabBody.innerHTML = `
            <div style="padding:36px;text-align:center;color:#64748B;">
              <div style="font-weight:600;color:#1B365D;margin-bottom:6px;">No verified orders waiting for invoicing.</div>
              <div class="text-xs">Orders appear here once Warehouse Release weights are verified without flagged mismatches (REQ019).</div>
            </div>`;
          return;
        }

        tabBody.innerHTML = `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Order No</th>
                  <th>Customer</th>
                  <th>Terms &amp; VAT</th>
                  <th>Status</th>
                  <th style="text-align:right;">Verified Kg</th>
                  <th style="text-align:right;">Verified Subtotal</th>
                  <th style="text-align:right;">Action</th>
                </tr>
              </thead>
              <tbody>
                ${state.readyOrders.map((ord) => {
                  const lines = ord.lines || ord.items || [];
                  const totalKg = lines.reduce((s, l) => s + Number(l.VerifiedKg || 0), 0);
                  const sub = lines.reduce((s, l) => s + (Number(l.VerifiedKg || 0) * Number(l.PricePerKg || 0)), 0);
                  return `
                    <tr>
                      <td class="num" style="font-weight:700;color:#1B365D;">${kb.esc(ord.OrderNo)}</td>
                      <td>
                        <div style="font-weight:600;">${kb.esc(ord.CustomerName)}</div>
                        <div class="text-xs text-muted num">${kb.esc(ord.CustomerCode || '')} &bull; Order ${kb.fmtDate(ord.OrderDate)}</div>
                      </td>
                      <td>
                        <span class="badge badge-info">${Number(ord.CreditTermDays || 0) === 0 ? 'Cash (0d)' : `${ord.CreditTermDays}d`}</span>
                        ${ord.IsVATExempt ? '<span class="badge badge-warning">VAT-Exempt</span>' : '<span class="badge badge-neutral">12% VAT</span>'}
                      </td>
                      <td>${kb.statusBadge(ord.Status)}</td>
                      <td class="num" style="text-align:right;font-weight:600;">${kb.fmtKg(totalKg)}</td>
                      <td class="num" style="text-align:right;font-weight:600;">${kb.fmtPeso(sub)}</td>
                      <td style="text-align:right;">
                        <button class="btn btn-sm btn-primary btn-prepare-inv" data-order-id="${ord.OrderID}">
                          Prepare &amp; Issue Invoice
                        </button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `;
      } else {
        if (!state.invoices.length) {
          tabBody.innerHTML = `<div style="padding:32px;text-align:center;color:#64748B;">No issued invoices match your filter.</div>`;
          return;
        }
        tabBody.innerHTML = `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Invoice No</th>
                  <th>Customer</th>
                  <th>Source</th>
                  <th>Issued / Due</th>
                  <th style="text-align:right;">Total Amount</th>
                  <th style="text-align:right;">Remaining</th>
                  <th>Status</th>
                  <th style="text-align:right;">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${state.invoices.map((inv) => `
                  <tr>
                    <td>
                      <span class="num inv-open-link" data-id="${inv.InvoiceID}" style="font-weight:700;color:#1B365D;cursor:pointer;">
                        ${kb.esc(inv.InvoiceNo)}
                      </span>
                    </td>
                    <td>
                      <div style="font-weight:600;">${kb.esc(inv.CustomerName)}</div>
                      <div class="text-xs text-muted num">${kb.esc(inv.CustomerCode || '')}</div>
                    </td>
                    <td>
                      ${inv.OrderID
                        ? '<span class="badge badge-info">Customer Order</span>'
                        : '<span class="badge badge-neutral">POS Credit</span>'}
                    </td>
                    <td class="num text-xs">
                      <div>Issued: ${kb.fmtDate(inv.InvoiceDate)}</div>
                      <div style="color:${inv.DaysOverdue > 0 ? '#DC2626' : '#64748B'};">
                        Due: ${kb.fmtDate(inv.DueDate)}${inv.DaysOverdue > 0 ? ` (${inv.DaysOverdue}d late)` : ''}
                      </div>
                    </td>
                    <td class="num" style="text-align:right;font-weight:600;">${kb.fmtPeso(inv.TotalAmount)}</td>
                    <td class="num" style="text-align:right;font-weight:700;color:${Number(inv.RemainingBalance) > 0 ? '#1B365D' : '#059669'};">
                      ${kb.fmtPeso(Math.max(0, Number(inv.RemainingBalance || 0)))}
                    </td>
                    <td>${kb.statusBadge(inv.PaymentStatus)}</td>
                    <td style="text-align:right;white-space:nowrap;">
                      <button class="btn btn-sm btn-secondary btn-view-inv" data-id="${inv.InvoiceID}">View / Print</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `;
      }
    }

    async function openInvoicePrintModal(invoiceId) {
      kb.openModal({
        title: 'Sales Invoice (Immutable)',
        size: 'xl',
        bodyHtml: '<div style="padding:24px;text-align:center;color:#64748B;">Loading BIR Sales Invoice...</div>'
      });
      try {
        const detail = await kb.api('GET', `/invoices/${invoiceId}`);
        const inv = detail.invoice || detail;
        const payments = detail.payments || [];
        const memos = detail.memos || [];
        const printableHtml = buildPrintableBirInvoiceHtml(detail);

        const ledgerBanner = `
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;padding:10px 14px;background:#F1F5F9;border:1px solid #CBD5E1;border-radius:8px;margin-bottom:14px;font-size:13px;">
            <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;">
              ${kb.statusBadge(inv.PaymentStatus)}
              <span>Paid: <strong class="num">${kb.fmtPeso(inv.PaidTotal || 0)}</strong></span>
              <span>EWT: <strong class="num">${kb.fmtPeso(inv.WithholdingTotal || 0)}</strong></span>
              ${Number(inv.CreditMemoTotal || 0) > 0 ? `<span style="color:#059669;">Credit Memos: <strong class="num">-${kb.fmtPeso(inv.CreditMemoTotal)}</strong></span>` : ''}
              ${Number(inv.DebitMemoTotal || 0) > 0 ? `<span style="color:#B45309;">Debit Memos: <strong class="num">+${kb.fmtPeso(inv.DebitMemoTotal)}</strong></span>` : ''}
            </div>
            <div>
              Remaining Balance: <strong class="num" style="font-size:15px;color:#1B365D;">${kb.fmtPeso(Math.max(0, Number(inv.RemainingBalance || 0)))}</strong>
            </div>
          </div>
        `;

        const extraHistory = (payments.length || memos.length) ? `
          <div style="margin-top:16px;padding-top:12px;border-top:1px solid #E2E8F0;display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px;">
            <div>
              <h4 style="margin:0 0 6px;font-size:13px;color:#1B365D;">Recorded Payments (${payments.length})</h4>
              ${payments.length ? `
                <table class="data-table">
                  <thead><tr><th>Date</th><th>Method</th><th style="text-align:right;">Cash/Bank</th><th style="text-align:right;">EWT</th></tr></thead>
                  <tbody>
                    ${payments.map((p) => `
                      <tr>
                        <td class="num">${kb.fmtDate(p.PaymentDate)}</td>
                        <td>${kb.esc(p.PaymentMethod)}</td>
                        <td class="num" style="text-align:right;">${kb.fmtPeso(p.AmountReceived)}</td>
                        <td class="num" style="text-align:right;">${kb.fmtPeso(p.WithholdingTax)}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              ` : '<div class="text-xs text-muted">No payments recorded yet.</div>'}
            </div>
            <div>
              <h4 style="margin:0 0 6px;font-size:13px;color:#1B365D;">Adjustment Memos (${memos.length})</h4>
              ${memos.length ? `
                <table class="data-table">
                  <thead><tr><th>Memo No</th><th>Type</th><th style="text-align:right;">Amount</th><th>Reason</th></tr></thead>
                  <tbody>
                    ${memos.map((m) => `
                      <tr>
                        <td class="num">${kb.esc(m.MemoNo)}</td>
                        <td><span class="badge ${m.MemoType === 'Credit' ? 'badge-success' : 'badge-warning'}">${kb.esc(m.MemoType)}</span></td>
                        <td class="num" style="text-align:right;">${m.MemoType === 'Credit' ? '-' : '+'}${kb.fmtPeso(m.Amount)}</td>
                        <td class="text-xs">${kb.esc(m.Reason)}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              ` : '<div class="text-xs text-muted">No credit or debit memos issued.</div>'}
            </div>
          </div>
        ` : '';

        kb.openModal({
          title: `BIR Sales Invoice — ${inv.InvoiceNo}`,
          size: 'xl',
          bodyHtml: `
            ${ledgerBanner}
            <div style="border:1px solid #CBD5E1;border-radius:8px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.06);">
              ${printableHtml}
            </div>
            ${extraHistory}
          `,
          footerHtml: `
            <button class="btn btn-primary" id="btn-print-bir-inv">Print BIR Sales Invoice (A4)</button>
            <button class="btn btn-secondary" onclick="window.KiloBill.closeModal()">Close</button>
          `,
          onMount: (modalEl) => {
            modalEl.querySelector('#btn-print-bir-inv').addEventListener('click', () => {
              kb.printHtml(`Sales Invoice ${inv.InvoiceNo}`, printableHtml, 'a4');
            });
          }
        });
      } catch (err) {
        kb.closeModal();
        kb.toast(err.message, 'error');
      }
    }

    function openPrepareInvoiceModal(order) {
      const lines = order.lines || order.items || [];
      const charges = [];
      const vatRate = order.IsVATExempt ? 0 : 12;
      const creditDays = Number(order.CreditTermDays || 0);

      const subtotal = lines.reduce((s, l) => {
        const lt = Math.round(Number(l.VerifiedKg) * Number(l.PricePerKg) * 100) / 100;
        return s + lt;
      }, 0);

      const bodyHtml = `
        <div class="alert alert-warning" style="margin-bottom:14px;font-size:13px;">
          <strong>Immutable Document Warning (REQ032):</strong> Once issued, this invoice and its line items cannot be edited or deleted.
          Post-issuance adjustments require an official Credit or Debit Memo.
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-bottom:16px;">
          <div class="card" style="padding:12px;background:#F8FAFC;">
            <div class="text-xs text-muted">Verified Order</div>
            <div class="num" style="font-weight:700;font-size:15px;color:#1B365D;margin-top:3px;">${kb.esc(order.OrderNo)}</div>
            <div class="text-xs">${kb.esc(order.CustomerName)} (${kb.esc(order.CustomerCode || '')})</div>
          </div>
          <div class="form-group" style="margin:0;">
            <label>Invoice Date <span style="color:#DC2626;">*</span></label>
            <input type="date" id="prep-inv-date" class="form-control num" value="${todayIso()}" />
          </div>
          <div class="card" style="padding:12px;background:#F8FAFC;">
            <div class="text-xs text-muted">Auto-Computed Due Date (${creditDays === 0 ? 'Cash' : `${creditDays}d`})</div>
            <div id="prep-due-date" class="num" style="font-weight:700;font-size:15px;color:#C86D1F;margin-top:3px;">${kb.fmtDate(addDaysIso(todayIso(), creditDays))}</div>
            <div class="text-xs">${vatRate === 0 ? 'VAT-Exempt (0%)' : 'Standard 12% BIR VAT'}</div>
          </div>
        </div>

        <h4 style="margin:0 0 8px;color:#1B365D;font-size:14px;">Locked Verified Lines (VerifiedKg &times; Approved PricePerKg)</h4>
        <div class="table-wrap" style="margin-bottom:16px;">
          <table class="data-table">
            <thead>
              <tr>
                <th>Steel Item</th>
                <th>Specs</th>
                <th style="text-align:right;">Verified Kg</th>
                <th style="text-align:right;">Approved Price/kg</th>
                <th style="text-align:right;">Line Total</th>
              </tr>
            </thead>
            <tbody>
              ${lines.map((l) => {
                const lt = Math.round(Number(l.VerifiedKg) * Number(l.PricePerKg) * 100) / 100;
                return `
                  <tr>
                    <td><strong>${kb.esc(l.ItemCode)}</strong> — ${kb.esc(l.ItemName)}</td>
                    <td class="text-xs text-muted">${kb.esc(formatSpecs(l))}</td>
                    <td class="num" style="text-align:right;font-weight:600;">${kb.fmtKg(l.VerifiedKg)}</td>
                    <td class="num" style="text-align:right;">${kb.fmtPeso(l.PricePerKg)}</td>
                    <td class="num" style="text-align:right;font-weight:700;">${kb.fmtPeso(lt)}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <h4 style="margin:0;color:#1B365D;font-size:14px;">Additional Charges (Optional — REQ026)</h4>
          <button type="button" class="btn btn-sm btn-secondary" id="btn-add-charge">+ Add Charge</button>
        </div>
        <div id="prep-charges-wrap" style="margin-bottom:16px;"></div>

        <div id="prep-totals-wrap" style="display:flex;justify-content:flex-end;"></div>
      `;

      kb.openModal({
        title: `Prepare & Issue Invoice — ${order.OrderNo}`,
        size: 'xl',
        bodyHtml,
        footerHtml: `
          <button class="btn btn-secondary" onclick="window.KiloBill.closeModal()">Cancel</button>
          <button class="btn btn-primary" id="btn-confirm-issue-inv">Issue Immutable Invoice</button>
        `,
        onMount: (modalEl) => {
          const dateInp = modalEl.querySelector('#prep-inv-date');
          const dueEl = modalEl.querySelector('#prep-due-date');
          const chargesWrap = modalEl.querySelector('#prep-charges-wrap');
          const totalsWrap = modalEl.querySelector('#prep-totals-wrap');
          const issueBtn = modalEl.querySelector('#btn-confirm-issue-inv');

          function renderTotals() {
            const chargesTotal = charges.reduce((s, c) => s + (Number(c.amount) || 0), 0);
            const taxable = subtotal + chargesTotal;
            const vatAmt = Math.round(taxable * vatRate) / 100;
            const grandTotal = taxable + vatAmt;

            totalsWrap.innerHTML = `
              <div style="min-width:320px;background:#F8FAFC;border:1px solid #CBD5E1;border-radius:8px;padding:12px 16px;font-size:13px;">
                <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
                  <span class="text-muted">Verified Items Subtotal</span>
                  <span class="num">${kb.fmtPeso(subtotal)}</span>
                </div>
                <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
                  <span class="text-muted">Additional Charges</span>
                  <span class="num">${kb.fmtPeso(chargesTotal)}</span>
                </div>
                <div style="display:flex;justify-content:space-between;margin-bottom:6px;">
                  <span class="text-muted">BIR VAT (${vatRate}%)</span>
                  <span class="num">${kb.fmtPeso(vatAmt)}</span>
                </div>
                <div style="display:flex;justify-content:space-between;font-size:17px;font-weight:800;color:#1B365D;border-top:2px solid #1B365D;padding-top:6px;">
                  <span>Grand Total</span>
                  <span class="num" style="color:#C86D1F;">${kb.fmtPeso(grandTotal)}</span>
                </div>
              </div>
            `;
          }

          function renderCharges() {
            if (!charges.length) {
              chargesWrap.innerHTML = `<div class="text-xs text-muted" style="padding:10px;background:#F8FAFC;border:1px dashed #CBD5E1;border-radius:6px;">No additional charges. Click "+ Add Charge" for delivery, handling, or service fees.</div>`;
              renderTotals();
              return;
            }
            chargesWrap.innerHTML = `
              <table class="data-table">
                <thead>
                  <tr>
                    <th style="width:160px;">Charge Type</th>
                    <th>Description</th>
                    <th style="width:160px;text-align:right;">Amount (₱)</th>
                    <th style="width:46px;"></th>
                  </tr>
                </thead>
                <tbody>
                  ${charges.map((ch, idx) => `
                    <tr>
                      <td>
                        <select class="form-control ch-type" data-idx="${idx}">
                          ${['Delivery', 'Handling', 'Service', 'Other'].map((t) => `
                            <option value="${t}" ${ch.chargeType === t ? 'selected' : ''}>${t}</option>
                          `).join('')}
                        </select>
                      </td>
                      <td>
                        <input type="text" class="form-control ch-desc" data-idx="${idx}" maxlength="150"
                          value="${kb.esc(ch.description)}" placeholder="e.g. Truck delivery to Bulacan site" />
                      </td>
                      <td>
                        <input type="number" class="form-control num ch-amt" data-idx="${idx}" step="0.01" min="0.01"
                          value="${ch.amount}" style="text-align:right;" />
                      </td>
                      <td style="text-align:center;">
                        <button type="button" class="btn btn-sm btn-danger ch-del" data-idx="${idx}">&times;</button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            `;
            renderTotals();
          }

          dateInp.addEventListener('change', () => {
            dueEl.textContent = kb.fmtDate(addDaysIso(dateInp.value, creditDays));
          });

          modalEl.querySelector('#btn-add-charge').addEventListener('click', () => {
            charges.push({ chargeType: 'Delivery', description: '', amount: 1500 });
            renderCharges();
          });

          chargesWrap.addEventListener('change', (e) => {
            const typeSel = e.target.closest('.ch-type');
            if (typeSel) charges[Number(typeSel.dataset.idx)].chargeType = typeSel.value;
          });

          chargesWrap.addEventListener('input', (e) => {
            const descInp = e.target.closest('.ch-desc');
            if (descInp) charges[Number(descInp.dataset.idx)].description = descInp.value;
            const amtInp = e.target.closest('.ch-amt');
            if (amtInp) {
              charges[Number(amtInp.dataset.idx)].amount = parseFloat(amtInp.value) || 0;
              renderTotals();
            }
          });

          chargesWrap.addEventListener('click', (e) => {
            const del = e.target.closest('.ch-del');
            if (del) {
              charges.splice(Number(del.dataset.idx), 1);
              renderCharges();
            }
          });

          issueBtn.addEventListener('click', async () => {
            const cleanCharges = charges
              .filter((c) => Number(c.amount) > 0)
              .map((c) => ({
                chargeType: c.chargeType,
                description: c.description.trim() || null,
                amount: Number(c.amount)
              }));
            if (charges.some((c) => !(Number(c.amount) > 0))) {
              kb.toast('All additional charges must have an amount greater than 0.', 'warning');
              return;
            }
            issueBtn.disabled = true;
            try {
              const res = await kb.api('POST', '/invoices', {
                orderId: order.OrderID,
                invoiceDate: dateInp.value || todayIso(),
                charges: cleanCharges
              });
              const newId = res.invoice?.InvoiceID || res.InvoiceID;
              const newNo = res.invoice?.InvoiceNo || res.InvoiceNo || 'Invoice';
              kb.toast(`Immutable invoice ${newNo} issued successfully!`, 'success');
              state.tab = 'issued';
              await loadAll();
              if (newId) openInvoicePrintModal(newId);
              else kb.closeModal();
            } catch (err) {
              kb.toast(err.message, 'error');
              issueBtn.disabled = false;
            }
          });

          renderCharges();
        }
      });
    }

    // Event bindings
    tabsWrap.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-tab]');
      if (!btn) return;
      state.tab = btn.dataset.tab;
      renderActiveTab();
    });

    let searchTimer = null;
    searchInp.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.q = searchInp.value;
        loadAll();
      }, 220);
    });

    statusSel.addEventListener('change', () => {
      state.statusFilter = statusSel.value;
      loadAll();
    });

    tabBody.addEventListener('click', (e) => {
      const prepBtn = e.target.closest('.btn-prepare-inv');
      if (prepBtn) {
        const ord = state.readyOrders.find((o) => Number(o.OrderID) === Number(prepBtn.dataset.orderId));
        if (ord) openPrepareInvoiceModal(ord);
        return;
      }
      const viewBtn = e.target.closest('.btn-view-inv, .inv-open-link');
      if (viewBtn) {
        openInvoicePrintModal(Number(viewBtn.dataset.id));
      }
    });

    loadAll().then(() => {
      if (params?.openId) {
        openInvoicePrintModal(Number(params.openId));
      } else if (params?.prepareOrderId && isBilling) {
        const ord = state.readyOrders.find((o) => Number(o.OrderID) === Number(params.prepareOrderId));
        if (ord) openPrepareInvoiceModal(ord);
      }
    });
  }

  /* ==========================================================================
     SCREEN 9: BILLING DISPUTES & ADJUSTMENT MEMOS ('disputes')
     ========================================================================== */
  function renderDisputesScreen(container, params) {
    const kb = KB();
    const isBilling = kb.hasRole('Billing Clerk');
    const state = {
      tab: params?.tab === 'memos' ? 'memos' : 'disputes',
      statusFilter: 'All',
      disputes: [],
      memos: [],
      invoices: []
    };

    container.innerHTML = `
      <div class="screen-section" id="disputes-screen">
        <div class="kpi-grid" id="disp-kpis"></div>

        <div class="tabs" id="disp-tabs">
          <button class="tab-btn ${state.tab === 'disputes' ? 'active' : ''}" data-tab="disputes">Billing Disputes</button>
          <button class="tab-btn ${state.tab === 'memos' ? 'active' : ''}" data-tab="memos">Credit &amp; Debit Memos</button>
        </div>

        <div class="card">
          <div class="card-header">
            <div class="toolbar-group">
              <div class="filter-pills" id="disp-filter-wrap" style="display:${state.tab === 'disputes' ? 'flex' : 'none'};">
                <button class="pill-btn active" data-status="All">All</button>
                <button class="pill-btn" data-status="Open">Open</button>
                <button class="pill-btn" data-status="Resolved">Resolved</button>
              </div>
              <div id="disp-memo-caption" class="card-title" style="display:${state.tab === 'memos' ? 'block' : 'none'};">
                Issued Credit &amp; Debit Adjustment Memos
              </div>
            </div>
            <div class="toolbar-group">
              ${isBilling ? `
                <button class="btn btn-secondary" id="btn-file-dispute">+ File Dispute</button>
                <button class="btn btn-primary" id="btn-issue-memo">+ Issue Credit / Debit Memo</button>
              ` : `<span class="badge badge-info">Read-Only View</span>`}
            </div>
          </div>

          <div class="card-body no-pad" id="disp-tab-body">
            <div class="loading-box"><div class="spinner"></div><span>Loading disputes &amp; adjustment memos...</span></div>
          </div>
        </div>
      </div>
    `;

    const kpiEl = container.querySelector('#disp-kpis');
    const tabsWrap = container.querySelector('#disp-tabs');
    const filterWrap = container.querySelector('#disp-filter-wrap');
    const tabBody = container.querySelector('#disp-tab-body');

    async function loadAll() {
      try {
        const [dRes, mRes, iRes] = await Promise.all([
          kb.api('GET', '/disputes'),
          kb.api('GET', '/memos'),
          kb.api('GET', '/invoices')
        ]);
        state.disputes = Array.isArray(dRes) ? dRes : (dRes.disputes || dRes.data || []);
        state.memos = Array.isArray(mRes) ? mRes : (mRes.memos || mRes.data || []);
        state.invoices = Array.isArray(iRes) ? iRes : (iRes.invoices || iRes.data || []);

        renderKpis();
        renderActiveTab();
      } catch (err) {
        tabBody.innerHTML = `<div style="padding:24px;text-align:center;color:#DC2626;">${kb.esc(err.message)}</div>`;
        kb.toast(err.message, 'error');
      }
    }

    function renderKpis() {
      const openCount = state.disputes.filter((d) => d.Status === 'Open').length;
      const resolvedCount = state.disputes.filter((d) => d.Status === 'Resolved').length;
      const creditTotal = state.memos.filter((m) => m.MemoType === 'Credit').reduce((s, m) => s + Number(m.Amount || 0), 0);
      const debitTotal = state.memos.filter((m) => m.MemoType === 'Debit').reduce((s, m) => s + Number(m.Amount || 0), 0);

      kpiEl.innerHTML = `
        <div class="kpi-card">
          <div class="kpi-label">Open Disputes</div>
          <div class="kpi-value num" style="color:${openCount > 0 ? '#DC2626' : '#059669'};">${openCount}</div>
          <div class="kpi-sub">Requires billing resolution</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Resolved Disputes</div>
          <div class="kpi-value num">${resolvedCount}</div>
          <div class="kpi-sub">Audited &amp; closed</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Credit Memos</div>
          <div class="kpi-value num" style="color:#059669;">-${kb.fmtPeso(creditTotal)}</div>
          <div class="kpi-sub">Reduces customer balances</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Debit Memos</div>
          <div class="kpi-value num" style="color:#C86D1F;">+${kb.fmtPeso(debitTotal)}</div>
          <div class="kpi-sub">Increases customer balances</div>
        </div>
      `;
    }

    function renderActiveTab() {
      filterWrap.style.display = state.tab === 'disputes' ? 'flex' : 'none';
      const memoCaption = container.querySelector('#disp-memo-caption');
      if (memoCaption) memoCaption.style.display = state.tab === 'memos' ? 'block' : 'none';
      tabsWrap.querySelectorAll('.tab-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.tab === state.tab);
      });

      const highlightId = Number(params?.openId || params?.highlightId || 0);

      if (state.tab === 'disputes') {
        const list = state.disputes.filter((d) => state.statusFilter === 'All' || d.Status === state.statusFilter);
        if (!list.length) {
          tabBody.innerHTML = `<div style="padding:32px;text-align:center;color:#64748B;">No billing disputes match this filter.</div>`;
          return;
        }
        tabBody.innerHTML = `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Dispute #</th>
                  <th>Invoice &amp; Customer</th>
                  <th>Type</th>
                  <th>Description</th>
                  <th>Filed / Resolved</th>
                  <th>Status</th>
                  <th style="text-align:right;">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${list.map((d) => {
                  const isHl = highlightId && Number(d.DisputeID) === highlightId;
                  return `
                    <tr style="${isHl ? 'background:#FFF4EB;outline:2px solid #C86D1F;' : ''}">
                      <td class="num" style="font-weight:700;color:#1B365D;">DSP-${String(d.DisputeID).padStart(4, '0')}</td>
                      <td>
                        <div class="num" style="font-weight:600;">${kb.esc(d.InvoiceNo)}</div>
                        <div class="text-xs text-muted">${kb.esc(d.CustomerName)}</div>
                      </td>
                      <td><span class="badge ${d.DisputeType === 'Price' ? 'badge-warning' : 'badge-info'}">${kb.esc(d.DisputeType)}</span></td>
                      <td style="max-width:300px;font-size:13px;">
                        <div>${kb.esc(d.Description)}</div>
                        ${Array.isArray(d.memos) && d.memos.length ? `
                          <div class="flex gap-1 flex-wrap mt-1">
                            ${d.memos.map((m) => `<span class="badge ${m.MemoType === 'Credit' ? 'badge-success' : 'badge-warning'}" style="font-size:10px;">${kb.esc(m.MemoNo)} (${m.MemoType === 'Credit' ? '-' : '+'}${kb.fmtPeso(m.Amount)})</span>`).join('')}
                          </div>
                        ` : ''}
                      </td>
                      <td class="num text-xs">
                        <div>Filed: ${kb.fmtDate(d.DateFiled)}</div>
                        ${d.DateResolved ? `<div style="color:#059669;">Resolved: ${kb.fmtDate(d.DateResolved)}</div>` : ''}
                      </td>
                      <td>${kb.statusBadge(d.Status)}</td>
                      <td style="text-align:right;white-space:nowrap;">
                        ${isBilling && d.Status === 'Open' ? `
                          <button class="btn btn-sm btn-primary btn-resolve-disp" data-id="${d.DisputeID}">Resolve</button>
                        ` : ''}
                        ${isBilling ? `
                          <button class="btn btn-sm btn-secondary btn-memo-from-disp" data-disp-id="${d.DisputeID}" data-inv-id="${d.InvoiceID}">
                            Issue Memo
                          </button>
                        ` : '<span class="text-xs text-muted">—</span>'}
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `;
      } else {
        if (!state.memos.length) {
          tabBody.innerHTML = `<div style="padding:32px;text-align:center;color:#64748B;">No credit or debit memos have been issued yet.</div>`;
          return;
        }
        tabBody.innerHTML = `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Memo No</th>
                  <th>Type</th>
                  <th>Invoice &amp; Customer</th>
                  <th>Linked Dispute</th>
                  <th>Issue Date</th>
                  <th style="text-align:right;">Amount</th>
                  <th>Reason</th>
                  <th>Issued By</th>
                </tr>
              </thead>
              <tbody>
                ${state.memos.map((m) => `
                  <tr>
                    <td class="num" style="font-weight:700;color:#1B365D;">${kb.esc(m.MemoNo)}</td>
                    <td>
                      <span class="badge ${m.MemoType === 'Credit' ? 'badge-success' : 'badge-warning'}">
                        ${m.MemoType === 'Credit' ? 'Credit (-)' : 'Debit (+)'}
                      </span>
                    </td>
                    <td>
                      <div class="num" style="font-weight:600;">${kb.esc(m.InvoiceNo)}</div>
                      <div class="text-xs text-muted">${kb.esc(m.CustomerName)}</div>
                    </td>
                    <td class="num text-xs">${m.DisputeID ? `DSP-${String(m.DisputeID).padStart(4, '0')}` : '—'}</td>
                    <td class="num">${kb.fmtDate(m.IssueDate)}</td>
                    <td class="num" style="text-align:right;font-weight:700;color:${m.MemoType === 'Credit' ? '#059669' : '#B45309'};">
                      ${m.MemoType === 'Credit' ? '-' : '+'}${kb.fmtPeso(m.Amount)}
                    </td>
                    <td style="max-width:260px;font-size:13px;">${kb.esc(m.Reason)}</td>
                    <td class="text-xs">${kb.esc(m.IssuedByName || 'Billing Clerk')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `;
      }
    }

    function openFileDisputeModal() {
      const bodyHtml = `
        <form id="dispute-form" style="display:flex;flex-direction:column;gap:14px;">
          <div class="form-group">
            <label>Invoice <span style="color:#DC2626;">*</span></label>
            <select name="invoiceId" class="form-control" required>
              <option value="">-- Select Issued Invoice --</option>
              ${state.invoices.map((inv) => `
                <option value="${inv.InvoiceID}">
                  ${kb.esc(inv.InvoiceNo)} — ${kb.esc(inv.CustomerName)} (Total: ${kb.fmtPeso(inv.TotalAmount)} | Bal: ${kb.fmtPeso(inv.RemainingBalance)})
                </option>
              `).join('')}
            </select>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
            <div class="form-group">
              <label>Dispute Category <span style="color:#DC2626;">*</span></label>
              <select name="disputeType" class="form-control" required>
                <option value="Quantity">Quantity (Weight Discrepancy)</option>
                <option value="Price">Price (Rate / Charge Discrepancy)</option>
              </select>
            </div>
            <div class="form-group">
              <label>Date Filed <span style="color:#DC2626;">*</span></label>
              <input type="date" name="dateFiled" class="form-control num" value="${todayIso()}" required />
            </div>
          </div>
          <div class="form-group">
            <label>Dispute Description <span style="color:#DC2626;">*</span></label>
            <textarea name="description" class="form-control" rows="4" maxlength="500" required
              placeholder="Describe the customer's quantity or pricing claim clearly..."></textarea>
          </div>
        </form>
      `;

      kb.openModal({
        title: 'File Billing Dispute (REQ040)',
        size: 'md',
        bodyHtml,
        footerHtml: `
          <button class="btn btn-secondary" onclick="window.KiloBill.closeModal()">Cancel</button>
          <button class="btn btn-primary" id="btn-save-dispute">Submit Dispute</button>
        `,
        onMount: (modalEl) => {
          const form = modalEl.querySelector('#dispute-form');
          const saveBtn = modalEl.querySelector('#btn-save-dispute');
          saveBtn.addEventListener('click', async () => {
            if (!form.reportValidity()) return;
            const fd = new FormData(form);
            saveBtn.disabled = true;
            try {
              await kb.api('POST', '/disputes', {
                invoiceId: Number(fd.get('invoiceId')),
                disputeType: fd.get('disputeType'),
                description: (fd.get('description') || '').trim(),
                dateFiled: fd.get('dateFiled') || todayIso()
              });
              kb.toast('Billing dispute filed successfully.', 'success');
              kb.closeModal();
              state.tab = 'disputes';
              await loadAll();
            } catch (err) {
              kb.toast(err.message, 'error');
              saveBtn.disabled = false;
            }
          });
        }
      });
    }

    function openIssueMemoModal(presetInvoiceId = null, presetDisputeId = null) {
      const bodyHtml = `
        <form id="memo-form" style="display:flex;flex-direction:column;gap:14px;">
          <div class="form-group">
            <label>Target Invoice <span style="color:#DC2626;">*</span></label>
            <select id="memo-inv-sel" name="invoiceId" class="form-control" required>
              <option value="">-- Select Issued Invoice --</option>
              ${state.invoices.map((inv) => `
                <option value="${inv.InvoiceID}" ${Number(inv.InvoiceID) === Number(presetInvoiceId) ? 'selected' : ''}>
                  ${kb.esc(inv.InvoiceNo)} — ${kb.esc(inv.CustomerName)} (Bal: ${kb.fmtPeso(inv.RemainingBalance)})
                </option>
              `).join('')}
            </select>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
            <div class="form-group">
              <label>Memo Type <span style="color:#DC2626;">*</span></label>
              <select id="memo-type-sel" name="memoType" class="form-control" required>
                <option value="Credit">Credit Memo (Reduces Balance)</option>
                <option value="Debit">Debit Memo (Increases Balance)</option>
              </select>
            </div>
            <div class="form-group">
              <label>Linked Dispute (Optional)</label>
              <select id="memo-disp-sel" name="disputeId" class="form-control">
                <option value="">None (Standalone Adjustment)</option>
              </select>
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
            <div class="form-group">
              <label>Adjustment Amount (₱ PHP) <span style="color:#DC2626;">*</span></label>
              <input type="number" id="memo-amt-inp" name="amount" class="form-control num" step="0.01" min="0.01" required placeholder="0.00" />
            </div>
            <div class="form-group">
              <label>Issue Date <span style="color:#DC2626;">*</span></label>
              <input type="date" name="issueDate" class="form-control num" value="${todayIso()}" required />
            </div>
          </div>

          <div id="memo-impact-preview"></div>

          <div class="form-group">
            <label>Mandatory Reason / Justification <span style="color:#DC2626;">*</span></label>
            <textarea name="reason" class="form-control" rows="3" maxlength="255" required
              placeholder="Explain why this Credit or Debit Memo is being issued..."></textarea>
          </div>
        </form>
      `;

      kb.openModal({
        title: 'Issue Credit / Debit Adjustment Memo (REQ042)',
        size: 'md',
        bodyHtml,
        footerHtml: `
          <button class="btn btn-secondary" onclick="window.KiloBill.closeModal()">Cancel</button>
          <button class="btn btn-primary" id="btn-save-memo">Issue Memo</button>
        `,
        onMount: (modalEl) => {
          const form = modalEl.querySelector('#memo-form');
          const invSel = modalEl.querySelector('#memo-inv-sel');
          const dispSel = modalEl.querySelector('#memo-disp-sel');
          const typeSel = modalEl.querySelector('#memo-type-sel');
          const amtInp = modalEl.querySelector('#memo-amt-inp');
          const previewEl = modalEl.querySelector('#memo-impact-preview');
          const saveBtn = modalEl.querySelector('#btn-save-memo');

          function refreshDisputeOptions() {
            const invId = Number(invSel.value);
            const matching = state.disputes.filter((d) => Number(d.InvoiceID) === invId);
            dispSel.innerHTML = `<option value="">None (Standalone Adjustment)</option>` + matching.map((d) => `
              <option value="${d.DisputeID}" ${Number(d.DisputeID) === Number(presetDisputeId) ? 'selected' : ''}>
                DSP-${String(d.DisputeID).padStart(4, '0')} (${kb.esc(d.DisputeType)} — ${kb.esc(d.Status)})
              </option>
            `).join('');
          }

          function refreshImpact() {
            const inv = state.invoices.find((i) => Number(i.InvoiceID) === Number(invSel.value));
            const amt = parseFloat(amtInp.value) || 0;
            if (!inv) {
              previewEl.innerHTML = '';
              return;
            }
            const cur = Number(inv.RemainingBalance || 0);
            const isCredit = typeSel.value === 'Credit';
            const projected = isCredit ? cur - amt : cur + amt;
            previewEl.innerHTML = `
              <div style="padding:10px 14px;background:#F8FAFC;border:1px solid #CBD5E1;border-radius:8px;font-size:13px;">
                <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
                  <span class="text-muted">Current Live Balance (${kb.esc(inv.InvoiceNo)})</span>
                  <strong class="num">${kb.fmtPeso(cur)}</strong>
                </div>
                <div style="display:flex;justify-content:space-between;margin-bottom:4px;color:${isCredit ? '#059669' : '#B45309'};">
                  <span>${isCredit ? 'Credit Memo Deduction' : 'Debit Memo Addition'}</span>
                  <strong class="num">${isCredit ? '-' : '+'}${kb.fmtPeso(amt)}</strong>
                </div>
                <div style="display:flex;justify-content:space-between;border-top:1px solid #CBD5E1;padding-top:4px;font-weight:700;color:#1B365D;">
                  <span>Projected New Balance</span>
                  <span class="num">${kb.fmtPeso(projected)}</span>
                </div>
              </div>
            `;
          }

          invSel.addEventListener('change', () => {
            refreshDisputeOptions();
            refreshImpact();
          });
          typeSel.addEventListener('change', refreshImpact);
          amtInp.addEventListener('input', refreshImpact);

          refreshDisputeOptions();
          refreshImpact();

          saveBtn.addEventListener('click', async () => {
            if (!form.reportValidity()) return;
            const fd = new FormData(form);
            const reason = (fd.get('reason') || '').trim();
            if (!reason) {
              kb.toast('Reason is required.', 'warning');
              return;
            }
            saveBtn.disabled = true;
            try {
              const res = await kb.api('POST', '/memos', {
                invoiceId: Number(fd.get('invoiceId')),
                disputeId: fd.get('disputeId') ? Number(fd.get('disputeId')) : null,
                memoType: fd.get('memoType'),
                amount: Number(fd.get('amount')),
                reason,
                issueDate: fd.get('issueDate') || todayIso()
              });
              const memoNo = res.memo?.MemoNo || res.MemoNo || 'Adjustment Memo';
              kb.toast(`${memoNo} issued — live invoice balance updated immediately.`, 'success');
              kb.closeModal();
              state.tab = 'memos';
              await loadAll();
            } catch (err) {
              kb.toast(err.message, 'error');
              saveBtn.disabled = false;
            }
          });
        }
      });
    }

    // Event bindings
    tabsWrap.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-tab]');
      if (!btn) return;
      state.tab = btn.dataset.tab;
      renderActiveTab();
    });

    filterWrap.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-status]');
      if (!btn) return;
      state.statusFilter = btn.dataset.status;
      filterWrap.querySelectorAll('.pill-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      renderActiveTab();
    });

    const fileBtn = container.querySelector('#btn-file-dispute');
    if (fileBtn) fileBtn.addEventListener('click', openFileDisputeModal);

    const memoBtn = container.querySelector('#btn-issue-memo');
    if (memoBtn) memoBtn.addEventListener('click', () => openIssueMemoModal());

    tabBody.addEventListener('click', async (e) => {
      const resBtn = e.target.closest('.btn-resolve-disp');
      if (resBtn) {
        const id = Number(resBtn.dataset.id);
        if (!window.confirm('Mark this billing dispute as Resolved?')) return;
        try {
          await kb.api('PATCH', `/disputes/${id}/resolve`, { dateResolved: todayIso() });
          kb.toast('Dispute marked as Resolved.', 'success');
          await loadAll();
        } catch (err) {
          kb.toast(err.message, 'error');
        }
        return;
      }
      const fromDispBtn = e.target.closest('.btn-memo-from-disp');
      if (fromDispBtn) {
        openIssueMemoModal(Number(fromDispBtn.dataset.invId), Number(fromDispBtn.dataset.dispId));
      }
    });

    loadAll();
  }

  window.KiloBill.registerScreen('invoices', renderInvoicesScreen);
  window.KiloBill.registerScreen('disputes', renderDisputesScreen);
})();

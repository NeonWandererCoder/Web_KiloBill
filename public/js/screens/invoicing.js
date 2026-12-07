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
    const kb = KB();
    return kb && typeof kb.fmtSteelSpecs === 'function' ? kb.fmtSteelSpecs(line) : 'Standard Steel Spec';
  }

  function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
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

  function summarizeLineUnits(lines) {
    const kb = KB();
    let pcs = 0;
    let kg = 0;
    (lines || []).forEach((ln) => {
      const q = Number(ln.Quantity ?? ln.VerifiedKg ?? ln.QuantityKg ?? 0);
      if (kb.isPieceUnit(ln)) pcs += q;
      else kg += q;
    });
    const parts = [];
    if (pcs > 0) parts.push(kb.fmtQty(pcs, 'Piece'));
    if (kg > 0) parts.push(kb.fmtQty(kg, 'Kg'));
    return parts.length ? parts.join(' + ') : '0';
  }

  function buildPrintableBirInvoiceHtml(detail) {
    const kb = KB();
    const inv = detail.invoice || detail;
    const lines = detail.lines || inv.lines || [];
    const charges = detail.charges || inv.charges || [];
    const vatRate = Number(inv.VATRate ?? 12);
    const isExempt = vatRate === 0;
    const vatableSales = Number(inv.Subtotal || 0);
    const chargesTotal = Number(inv.ChargesTotal || 0);
    const vatAmt = Number(inv.VATAmount || 0);
    const grandTotal = Number(inv.TotalAmount || 0);
    const invoiceEwt = Number(inv.InvoiceWithholdingTax ?? inv.WithholdingTax ?? 0);
    const netCollectible = Math.max(0, round2(grandTotal - invoiceEwt));
    const itemsGross = round2(lines.reduce((s, ln) => s + Number(ln.LineTotal || 0), 0));
    const qtySummary = summarizeLineUnits(lines);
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
            <div style="font-size:11px;color:#64748B;">VAT Reg. TIN: 000-418-290-000 &bull; Steel Pipe Manufacturing &amp; Distribution</div>
          </div>
          <div style="text-align:right;">
            <div style="display:inline-block;background:#1B365D;color:#FFF;padding:4px 12px;border-radius:4px;font-size:12px;font-weight:700;letter-spacing:1px;">SALES INVOICE</div>
            <div style="font-size:18px;font-weight:800;color:#C86D1F;margin-top:6px;font-variant-numeric:tabular-nums;">${kb.esc(inv.InvoiceNo)}</div>
            <div style="font-size:11px;color:#475569;">Invoice Date: <strong>${kb.fmtDate(inv.InvoiceDate)}</strong></div>
            ${inv.DRDate ? `<div style="font-size:11px;color:#475569;">DR Date: <strong>${kb.fmtDate(inv.DRDate)}</strong></div>` : ''}
            <div style="font-size:11px;color:#475569;">Due Date: <strong style="color:#1B365D;">${kb.fmtDate(inv.DueDate)}</strong></div>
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
            ${inv.DeliveryReceiptNo ? `<div style="margin-top:2px;">DR No: <strong style="font-variant-numeric:tabular-nums;">${kb.esc(inv.DeliveryReceiptNo)}</strong>${inv.DRDate ? ` (${kb.fmtDate(inv.DRDate)})` : ''}</div>` : ''}
            <div style="margin-top:2px;">VAT Class: <strong>${isExempt ? '0% VAT-Exempt (Govt / Exempt)' : '12% VAT-Inclusive (BIR)'}</strong></div>
            <div style="margin-top:2px;">Issued By: <strong>${kb.esc(inv.IssuedByName || 'Billing Department')}</strong></div>
          </div>
        </div>

        <table style="width:100%;border-collapse:collapse;font-size:11.5px;margin-bottom:14px;">
          <thead>
            <tr style="background:#1B365D;color:#FFF;">
              <th style="padding:8px;text-align:left;">Item Description</th>
              <th style="padding:8px;text-align:left;">Mayer Steel Specs</th>
              <th style="padding:8px;text-align:right;">Verified Qty</th>
              <th style="padding:8px;text-align:right;">Disc %</th>
              <th style="padding:8px;text-align:right;">Unit Price</th>
              <th style="padding:8px;text-align:right;">Amount (₱)</th>
            </tr>
          </thead>
          <tbody>
            ${lines.map((ln) => {
              const qty = Number(ln.Quantity ?? ln.QuantityKg ?? 0);
              const unitPrice = Number(ln.UnitPrice ?? ln.PricePerKg ?? 0);
              const discPct = Number(ln.DiscountPct || 0);
              return `
                <tr style="border-bottom:1px solid #E2E8F0;">
                  <td style="padding:8px;">
                    <strong>${kb.esc(ln.ItemCode || '')}</strong> ${kb.esc(ln.ItemName || '')}
                    <div style="font-size:10px;color:#64748B;">Unit: ${kb.getBillingUnit(ln)}${ln.BatchNo ? ' · Batch ' + kb.esc(ln.BatchNo) : ''}</div>
                  </td>
                  <td style="padding:8px;color:#475569;">${kb.esc(formatSpecs(ln))}</td>
                  <td style="padding:8px;text-align:right;font-variant-numeric:tabular-nums;">${kb.fmtQty(qty, ln)}</td>
                  <td style="padding:8px;text-align:right;font-variant-numeric:tabular-nums;">${discPct > 0 ? discPct.toFixed(1) + '%' : '—'}</td>
                  <td style="padding:8px;text-align:right;font-variant-numeric:tabular-nums;">${kb.fmtUnitPrice(unitPrice, ln)}</td>
                  <td style="padding:8px;text-align:right;font-weight:600;font-variant-numeric:tabular-nums;">${kb.fmtPeso(ln.LineTotal)}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>

        ${charges.length ? `
          <div style="margin-bottom:14px;">
            <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#1B365D;margin-bottom:6px;">Optional Additional Charges</div>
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
            This Sales Invoice is an immutable official record of Mayer Steel Pipe Corporation (protected by SQL trigger <code>trg_Invoice_PreventUpdate</code>).
            Prices are 12% VAT-inclusive (unless VAT-Exempt). Once issued, line items cannot be altered or deleted; post-invoice Credit/Debit Memos require Accounting / Management approval (V14).
          </div>
          <div style="min-width:295px;border:1px solid #CBD5E1;border-radius:6px;padding:10px 14px;font-size:12px;background:#F8FAFC;">
            <div style="display:flex;justify-content:space-between;margin-bottom:4px;color:#475569;">
              <span>Total Verified Qty:</span><strong style="font-variant-numeric:tabular-nums;">${kb.esc(qtySummary)}</strong>
            </div>
            ${chargesTotal > 0 ? `
              <div style="display:flex;justify-content:space-between;margin-bottom:3px;color:#475569;">
                <span>Lines Gross:</span><span style="font-variant-numeric:tabular-nums;">${kb.fmtPeso(itemsGross)}</span>
              </div>
              <div style="display:flex;justify-content:space-between;margin-bottom:4px;color:#475569;">
                <span>Optional Charges:</span><span style="font-variant-numeric:tabular-nums;">${kb.fmtPeso(chargesTotal)}</span>
              </div>
            ` : ''}
            <div style="display:flex;justify-content:space-between;margin-bottom:4px;border-top:1px solid #E2E8F0;padding-top:4px;">
              <span>${isExempt ? 'VAT-Exempt Sales:' : 'Vatable Sales (Net of 12% VAT):'}</span>
              <span style="font-variant-numeric:tabular-nums;">${kb.fmtPeso(vatableSales)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;margin-bottom:6px;">
              <span>${isExempt ? 'BIR VAT (0% — VAT-Exempt):' : '12% VAT Included:'}</span>
              <span style="font-variant-numeric:tabular-nums;">${kb.fmtPeso(vatAmt)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:14.5px;font-weight:800;color:#1B365D;border-top:2px solid #1B365D;padding-top:6px;">
              <span>INVOICE TOTAL (${isExempt ? 'VAT-Exempt' : 'VAT-Inc'}):</span>
              <span style="font-variant-numeric:tabular-nums;color:#C86D1F;">${kb.fmtPeso(grandTotal)}</span>
            </div>
            ${invoiceEwt > 0 ? `
              <div style="display:flex;justify-content:space-between;margin-top:5px;color:#0F766E;font-weight:600;">
                <span>Less: 1% EWT (BIR Form 2307):</span>
                <span style="font-variant-numeric:tabular-nums;">-${kb.fmtPeso(invoiceEwt)}</span>
              </div>
              <div style="display:flex;justify-content:space-between;font-size:14px;font-weight:800;color:#0F766E;border-top:1px dashed #94A3B8;margin-top:4px;padding-top:5px;">
                <span>NET COLLECTIBLE AMOUNT:</span>
                <span style="font-variant-numeric:tabular-nums;">${kb.fmtPeso(netCollectible)}</span>
              </div>
            ` : ''}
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

  async function openInvoiceDetailModalShared(invoiceId) {
    const kb = KB();
    const canViewDisputes = kb.hasRole('Billing Clerk', 'Accounting Staff', 'Admin / Management');
    kb.openModal({
      title: 'Sales Invoice (Immutable)',
      size: 'xl',
      bodyHtml: '<div class="loading-box"><div class="spinner"></div><span>Loading BIR Sales Invoice...</span></div>'
    });
    try {
      const detail = await kb.api('GET', `/invoices/${invoiceId}`);
      const inv = detail.invoice || detail;
      const payments = detail.payments || [];
      const memos = detail.memos || [];
      const printableHtml = buildPrintableBirInvoiceHtml(detail);
      const invEwt = Number(inv.InvoiceWithholdingTax ?? inv.WithholdingTax ?? 0);
      const payEwt = Number(inv.PaymentWithholdingTotal || 0);
      const totalEwt = Number(inv.WithholdingTotal ?? (invEwt + payEwt));

      const ledgerBanner = `
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;padding:11px 14px;background:#F1F5F9;border:1px solid #CBD5E1;border-radius:8px;margin-bottom:14px;font-size:13px;">
          <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;">
            ${kb.statusBadge(inv.PaymentStatus)}
            <span>Paid: <strong class="num">${kb.fmtPeso(inv.PaidTotal || 0)}</strong></span>
            <span>Total EWT: <strong class="num">${kb.fmtPeso(totalEwt)}</strong>${(invEwt > 0 || payEwt > 0) ? ` <span class="text-xs text-muted">(Inv ${kb.fmtPeso(invEwt)} + Pay ${kb.fmtPeso(payEwt)})</span>` : ''}</span>
            ${Number(inv.CreditMemoTotal || 0) > 0 ? `<span style="color:#0F766E;">Credit Memos: <strong class="num">-${kb.fmtPeso(inv.CreditMemoTotal)}</strong></span>` : ''}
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
              <div class="table-wrap">
                <table class="data-table">
                  <thead><tr><th>Date</th><th>Method</th><th class="text-right">Received</th><th class="text-right">Pay EWT</th></tr></thead>
                  <tbody>
                    ${payments.map((p) => `
                      <tr>
                        <td class="num">${kb.fmtDate(p.PaymentDate)}</td>
                        <td>${kb.esc(p.PaymentMethod)}</td>
                        <td class="num text-right">${kb.fmtPeso(p.AmountReceived)}</td>
                        <td class="num text-right">${kb.fmtPeso(p.WithholdingTax)}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            ` : '<div class="text-xs text-muted">No payments recorded yet.</div>'}
          </div>
          <div>
            <h4 style="margin:0 0 6px;font-size:13px;color:#1B365D;">Adjustment Memos (${memos.length})</h4>
            ${memos.length ? `
              <div class="table-wrap">
                <table class="data-table">
                  <thead><tr><th>Memo No</th><th>Type</th><th class="text-right">Amount</th><th>Reason</th></tr></thead>
                  <tbody>
                    ${memos.map((m) => `
                      <tr>
                        <td class="num">${kb.esc(m.MemoNo)}</td>
                        <td><span class="badge ${m.MemoType === 'Credit' ? 'badge-success' : 'badge-copper'}">${kb.esc(m.MemoType)}</span></td>
                        <td class="num text-right">${m.MemoType === 'Credit' ? '-' : '+'}${kb.fmtPeso(m.Amount)}</td>
                        <td class="text-xs">${kb.esc(m.Reason)}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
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
          ${canViewDisputes ? `<button class="btn btn-outline" id="btn-inv-goto-disputes">Disputes &amp; Memos</button>` : ''}
          <button class="btn btn-primary" id="btn-print-bir-inv">Print BIR Sales Invoice (A4)</button>
          <button class="btn btn-secondary" onclick="window.KiloBill.closeModal()">Close</button>
        `,
        onMount: (modalEl) => {
          const dispJump = modalEl.querySelector('#btn-inv-goto-disputes');
          if (dispJump) {
            dispJump.addEventListener('click', () => {
              kb.closeModal();
              kb.navigateTo('disputes');
            });
          }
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
      readyReleases: [],
      invoices: []
    };

    if (params?.openId) state.tab = 'issued';
    if ((params?.prepareReleaseId || params?.prepareOrderId) && isBilling) state.tab = 'ready';

    container.innerHTML = `
      <div class="screen-section" id="invoices-screen">
        <div class="screen-guide-bar">
          <div class="screen-guide-text">
            <strong>BIR Sales Invoicing (1 Invoice per Verified DR · 12% VAT-Inclusive · 1% EWT):</strong>
            Issue immutable sales invoices per verified Delivery Receipt (partial-delivery billing per V15), auto-computing <strong>Due Date = DR Date + Credit Terms</strong> (V16), extracting <strong>12% VAT-Inclusive</strong> (V8), and recording optional <strong>1% EWT Goods (BIR Form 2307)</strong> (V11).
          </div>
          <div class="screen-guide-badges">
            <span class="req-pill">V8 · V11 · V15 · V16</span>
            <span class="req-pill copper">Step 4 of 5</span>
          </div>
        </div>

        ${renderWorkflowStepper(4)}

        <div class="kpi-grid" id="inv-kpis"></div>

        <div class="tabs" id="inv-tabs">
          ${isBilling ? `<button class="tab-btn ${state.tab === 'ready' ? 'active' : ''}" data-tab="ready" id="tab-inv-ready">Ready to Invoice (Verified DRs)</button>` : ''}
          <button class="tab-btn ${state.tab === 'issued' ? 'active' : ''}" data-tab="issued">Issued Invoices (Immutable)</button>
        </div>

        <div class="card">
          <div class="card-header" id="inv-issued-controls" style="display:${state.tab === 'issued' ? 'flex' : 'none'};">
            <div class="toolbar-group">
              <input type="text" id="inv-search" class="search-input" placeholder="Search invoice no, DR no, customer, order..." style="min-width:250px;" />
              <select id="inv-status-filter" class="form-control" style="width:auto;">
                <option value="All">All Statuses</option>
                <option value="Open">Open (Unpaid/Partial/Overdue)</option>
                <option value="Unpaid">Unpaid</option>
                <option value="Partially Paid">Partially Paid</option>
                <option value="Overdue">Overdue</option>
                <option value="Paid">Paid</option>
              </select>
            </div>
            <span class="badge badge-navy">BIR 12% VAT-Inclusive · Immutable Ledger</span>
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
        if (isBilling) reqs.push(kb.api('GET', '/invoices/ready-to-invoice'));
        const [invRes, readyRes] = await Promise.all(reqs);

        state.invoices = Array.isArray(invRes) ? invRes : (invRes.invoices || invRes.data || []);
        state.readyReleases = readyRes ? (Array.isArray(readyRes) ? readyRes : (readyRes.releases || readyRes.orders || readyRes.data || [])) : [];

        const readyTabBtn = container.querySelector('#tab-inv-ready');
        if (readyTabBtn) {
          readyTabBtn.innerHTML = state.readyReleases.length > 0
            ? `Ready to Invoice (DRs) <span class="badge badge-copper" style="margin-left:6px;padding:1px 7px;font-size:10.5px;">${state.readyReleases.length}</span>`
            : 'Ready to Invoice (Verified DRs)';
        }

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
          <div class="kpi-card accent-copper">
            <div class="kpi-label">Verified DRs Ready</div>
            <div class="kpi-value num">${state.readyReleases.length}</div>
            <div class="kpi-sub">1 Sales Invoice per DR (V15)</div>
          </div>
        ` : ''}
        <div class="kpi-card">
          <div class="kpi-label">Issued Invoices</div>
          <div class="kpi-value num">${totalIssued}</div>
          <div class="kpi-sub">Immutable BIR records</div>
        </div>
        <div class="kpi-card accent-success">
          <div class="kpi-label">Total Billed (VAT-Inc)</div>
          <div class="kpi-value num">${kb.fmtPeso(totalBilled)}</div>
          <div class="kpi-sub">12% VAT-inclusive gross sales</div>
        </div>
        <div class="kpi-card ${overdueCount > 0 ? 'accent-danger' : ''}">
          <div class="kpi-label">Outstanding Balance</div>
          <div class="kpi-value num">${kb.fmtPeso(totalRemaining)}</div>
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
        if (!state.readyReleases.length) {
          tabBody.innerHTML = `
            <div class="empty-state">
              <div class="empty-state-title">No verified Delivery Receipts waiting for invoicing</div>
              <div class="empty-state-desc">Delivery Receipts appear here once Warehouse Releases are verified without flagged mismatches (REQ019 · V15).</div>
            </div>`;
          return;
        }

        tabBody.innerHTML = `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Delivery Receipt (DR)</th>
                  <th>Order &amp; Customer</th>
                  <th>DR Date &rarr; Due Date</th>
                  <th>VAT Class</th>
                  <th class="text-right">Verified Qty</th>
                  <th class="text-right">Gross Total (VAT-Inc)</th>
                  <th class="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                ${state.readyReleases.map((rel) => {
                  const lines = rel.lines || rel.items || [];
                  const gross = rel.GrossTotal != null
                    ? Number(rel.GrossTotal)
                    : round2(lines.reduce((s, l) => s + Number(l.LineTotal || (Number(l.Quantity ?? l.VerifiedKg ?? 0) * Number(l.UnitPrice ?? l.PricePerKg ?? 0))), 0));
                  const drDateStr = String(rel.DRDate || rel.ReleaseDate || todayIso()).slice(0, 10);
                  const dueDateStr = rel.SuggestedDueDate || addDaysIso(drDateStr, rel.CreditTermDays);
                  const isPartialOrder = Number(rel.TotalReleasesOnOrder || 1) > 1;
                  return `
                    <tr>
                      <td>
                        <div class="num font-bold text-navy">${kb.esc(rel.DeliveryReceiptNo || 'DR #' + rel.ReleaseID)}</div>
                        ${isPartialOrder ? `<span class="badge badge-copper" style="font-size:10px;padding:1px 6px;">Partial DR (${rel.TotalReleasesOnOrder} DRs on Order)</span>` : `<span class="text-xs text-muted">Full DR</span>`}
                      </td>
                      <td>
                        <div class="font-semibold">${kb.esc(rel.CustomerName)}</div>
                        <div class="text-xs text-muted num">${kb.esc(rel.OrderNo)} &bull; ${kb.esc(rel.CustomerCode || '')}</div>
                      </td>
                      <td class="num text-xs">
                        <div>DR: <strong>${kb.fmtDate(drDateStr)}</strong></div>
                        <div class="text-copper font-semibold">Due: ${kb.fmtDate(dueDateStr)} (${Number(rel.CreditTermDays || 0) === 0 ? 'Cash' : `${rel.CreditTermDays}d`})</div>
                      </td>
                      <td>
                        ${rel.IsVATExempt
                          ? '<span class="badge badge-warning">VAT-Exempt (Govt / Exempt)</span>'
                          : '<span class="badge badge-info">12% VAT-Inclusive</span>'}
                      </td>
                      <td class="num text-right font-semibold">${kb.esc(summarizeLineUnits(lines))}</td>
                      <td class="num text-right font-bold text-navy">${kb.fmtPeso(gross)}</td>
                      <td class="text-right">
                        <div class="action-btns">
                          <button class="btn btn-sm btn-primary btn-prepare-inv" data-release-id="${rel.ReleaseID}">
                            Prepare &amp; Issue Invoice
                          </button>
                        </div>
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
          tabBody.innerHTML = `<div class="empty-state"><div class="empty-state-title">No issued invoices match your filter</div><div class="empty-state-desc">Try clearing the search query or selecting All Statuses.</div></div>`;
          return;
        }
        tabBody.innerHTML = `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Invoice No</th>
                  <th>Customer</th>
                  <th>Source / DR No</th>
                  <th>DR / Issued / Due</th>
                  <th class="text-right">Total (VAT-Inc)</th>
                  <th class="text-right">Remaining</th>
                  <th>Status</th>
                  <th class="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${state.invoices.map((inv) => {
                  const invEwt = Number(inv.InvoiceWithholdingTax || 0);
                  return `
                    <tr class="${inv.PaymentStatus === 'Overdue' ? 'row-flagged' : ''}">
                      <td>
                        <span class="num inv-open-link" data-id="${inv.InvoiceID}" style="font-weight:700;color:#1B365D;cursor:pointer;">
                          ${kb.esc(inv.InvoiceNo)}
                        </span>
                      </td>
                      <td>
                        <div class="font-semibold">${kb.esc(inv.CustomerName)}</div>
                        <div class="text-xs text-muted num">${kb.esc(inv.CustomerCode || '')}</div>
                      </td>
                      <td>
                        ${inv.OrderID
                          ? '<span class="badge badge-info">Order DR</span>'
                          : '<span class="badge badge-copper">POS Credit</span>'}
                        <div class="text-xs text-muted num mt-1">
                          ${inv.DeliveryReceiptNo ? `<strong>${kb.esc(inv.DeliveryReceiptNo)}</strong> · ` : ''}${kb.esc(inv.OrderNo || inv.ReceiptNo || '')}
                        </div>
                      </td>
                      <td class="num text-xs">
                        ${inv.DRDate ? `<div>DR: ${kb.fmtDate(inv.DRDate)}</div>` : ''}
                        <div>Inv: ${kb.fmtDate(inv.InvoiceDate)}</div>
                        <div style="color:${Number(inv.DaysOverdue) > 0 ? '#DC2626' : '#475569'};font-weight:${Number(inv.DaysOverdue) > 0 ? '600' : '400'};">
                          Due: ${kb.fmtDate(inv.DueDate)}${Number(inv.DaysOverdue) > 0 ? ` (${inv.DaysOverdue}d late)` : ''}
                        </div>
                      </td>
                      <td class="num text-right">
                        <div class="font-semibold">${kb.fmtPeso(inv.TotalAmount)}</div>
                        ${invEwt > 0 ? `<div class="text-xs text-success">EWT: -${kb.fmtPeso(invEwt)}</div>` : ''}
                      </td>
                      <td class="num text-right font-bold" style="color:${Number(inv.RemainingBalance) > 0 ? '#1B365D' : '#0F766E'};">
                        ${kb.fmtPeso(Math.max(0, Number(inv.RemainingBalance || 0)))}
                      </td>
                      <td>${kb.statusBadge(inv.PaymentStatus)}</td>
                      <td class="text-right">
                        <div class="action-btns">
                          <button class="btn btn-sm btn-secondary btn-view-inv" data-id="${inv.InvoiceID}">View / Print</button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `;
      }
    }

    function openPrepareInvoiceModal(rel) {
      const lines = rel.lines || rel.items || [];
      const charges = [];
      const isVatExempt = Boolean(rel.IsVATExempt);
      const creditDays = Number(rel.CreditTermDays || 0);
      const drDateStr = String(rel.DRDate || rel.ReleaseDate || todayIso()).slice(0, 10);
      const dueDateStr = rel.SuggestedDueDate || addDaysIso(drDateStr, creditDays);
      const linesGross = round2(lines.reduce((s, l) => {
        const lt = l.LineTotal != null
          ? Number(l.LineTotal)
          : round2(Number(l.Quantity ?? l.VerifiedKg ?? 0) * Number(l.UnitPrice ?? l.PricePerKg ?? 0));
        return s + lt;
      }, 0));

      const bodyHtml = `
        <div class="info-callout callout-amber" style="margin-bottom:14px;">
          <div class="info-callout-icon">&#9888;</div>
          <div class="info-callout-body">
            <div class="info-callout-title">Immutable Sales Invoice per Delivery Receipt (V15 · REQ032)</div>
            This issues 1 immutable Sales Invoice for <strong>${kb.esc(rel.DeliveryReceiptNo || 'DR #' + rel.ReleaseID)}</strong> (Order ${kb.esc(rel.OrderNo)}). Once issued, line items cannot be altered or deleted; post-invoice Credit/Debit Memos require Accounting / Management approval (V14).
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-bottom:16px;">
          <div class="card" style="padding:12px;background:#F8FAFC;margin:0;">
            <div class="text-xs text-muted">Verified Delivery Receipt</div>
            <div class="num" style="font-weight:700;font-size:15px;color:#1B365D;margin-top:3px;">${kb.esc(rel.DeliveryReceiptNo || 'DR #' + rel.ReleaseID)}</div>
            <div class="text-xs">${kb.esc(rel.OrderNo)} &bull; ${kb.esc(rel.CustomerName)}</div>
          </div>
          <div class="card" style="padding:12px;background:#F8FAFC;margin:0;">
            <div class="text-xs text-muted">DR Date &rarr; Auto Due Date (${creditDays === 0 ? 'Cash' : `${creditDays}d`} · V16)</div>
            <div class="num" style="font-weight:700;font-size:14.5px;color:#C86D1F;margin-top:3px;">
              ${kb.fmtDate(drDateStr)} &rarr; ${kb.fmtDate(dueDateStr)}
            </div>
            <div class="text-xs">${isVatExempt ? 'VAT-Exempt (Government / Exempt)' : '12% VAT-Inclusive Pricing (V8)'}</div>
          </div>
          <div class="form-group" style="margin:0;">
            <label for="prep-inv-date">Invoice Issue Date <span class="req">*</span></label>
            <input type="date" id="prep-inv-date" class="form-control num" value="${todayIso()}" />
            <div class="form-hint">Due Date is locked to DR Date + Terms (V16).</div>
          </div>
        </div>

        <h4 style="margin:0 0 8px;color:#1B365D;font-size:14px;">Locked Verified DR Lines (Verified Qty &times; Net Discounted Unit Price)</h4>
        <div class="table-wrap" style="margin-bottom:16px;">
          <table class="data-table">
            <thead>
              <tr>
                <th>Steel Item &amp; Mayer Steel Specs</th>
                <th>Unit</th>
                <th class="text-right">Verified Qty</th>
                <th class="text-right">List Price</th>
                <th class="text-right">Disc %</th>
                <th class="text-right">Net Price</th>
                <th class="text-right">Line Total</th>
              </tr>
            </thead>
            <tbody>
              ${lines.map((l) => {
                const qty = Number(l.Quantity ?? l.VerifiedKg ?? 0);
                const listRate = Number(l.ListUnitPrice ?? l.UnitPrice ?? l.PricePerKg ?? 0);
                const netRate = Number(l.UnitPrice ?? l.PricePerKg ?? 0);
                const disc = Number(l.DiscountPct || 0);
                const lt = l.LineTotal != null ? Number(l.LineTotal) : round2(qty * netRate);
                return `
                  <tr>
                    <td>
                      <div class="font-semibold"><strong>${kb.esc(l.ItemCode)}</strong> — ${kb.esc(l.ItemName)}</div>
                      <div class="text-xs text-muted">${kb.esc(formatSpecs(l))}</div>
                    </td>
                    <td>${kb.unitBadge(l)}</td>
                    <td class="num text-right font-semibold">${kb.fmtQty(qty, l)}</td>
                    <td class="num text-right text-muted">${kb.fmtUnitPrice(listRate, l)}</td>
                    <td class="num text-right">${disc > 0 ? `<span class="badge badge-copper" style="font-size:10.5px;">-${disc.toFixed(1)}%</span>` : '—'}</td>
                    <td class="num text-right font-semibold">${kb.fmtUnitPrice(netRate, l)}</td>
                    <td class="num text-right font-bold">${kb.fmtPeso(lt)}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>

        <details style="margin-bottom:16px;padding:10px 14px;background:#F8FAFC;border:1px dashed #CBD5E1;border-radius:8px;">
          <summary style="cursor:pointer;font-weight:700;color:#1B365D;font-size:13px;">
            Optional Additional Charges <span class="text-muted font-normal" style="font-weight:400;">(Usually included in Mayer Steel VAT-inclusive price per V9)</span>
          </summary>
          <div style="margin-top:10px;">
            <div style="display:flex;justify-content:flex-end;margin-bottom:8px;">
              <button type="button" class="btn btn-sm btn-secondary" id="btn-add-charge">+ Add Optional Charge</button>
            </div>
            <div id="prep-charges-wrap"></div>
          </div>
        </details>

        <div style="display:grid;grid-template-columns:1fr minmax(320px,380px);gap:16px;align-items:start;">
          <div class="card" style="padding:14px;background:#F8FAFC;margin:0;border:1px solid #CBD8EB;">
            <div class="font-bold text-navy mb-2" style="font-size:13.5px;">Withholding Tax / 1% EWT (Goods — BIR Form 2307 · V11)</div>
            <label class="checkbox-row mb-2" style="font-size:13px;">
              <input type="checkbox" id="prep-apply-ewt" />
              <span><strong>Apply 1% EWT (Goods)</strong> computed on Vatable Sales</span>
            </label>
            <div class="form-group" style="margin-bottom:6px;">
              <label for="prep-ewt-amt" class="text-xs">1% EWT Amount (₱ PHP — editable when applied)</label>
              <input type="number" id="prep-ewt-amt" class="form-control num" step="0.01" min="0" value="0.00" disabled />
            </div>
            <div class="form-hint">Per BIR rules, 1% EWT for goods is computed on Vatable Sales (Net of 12% VAT) and deducted from the Invoice Total to show Net Collectible Amount.</div>
          </div>

          <div id="prep-totals-wrap"></div>
        </div>
      `;

      kb.openModal({
        title: `Prepare & Issue BIR Sales Invoice — ${rel.DeliveryReceiptNo || rel.OrderNo}`,
        size: 'xl',
        bodyHtml,
        footerHtml: `
          <button class="btn btn-secondary" onclick="window.KiloBill.closeModal()">Cancel</button>
          <button class="btn btn-primary" id="btn-confirm-issue-inv">Issue Immutable Invoice</button>
        `,
        onMount: (modalEl) => {
          const dateInp = modalEl.querySelector('#prep-inv-date');
          const chargesWrap = modalEl.querySelector('#prep-charges-wrap');
          const ewtChk = modalEl.querySelector('#prep-apply-ewt');
          const ewtInp = modalEl.querySelector('#prep-ewt-amt');
          const totalsWrap = modalEl.querySelector('#prep-totals-wrap');
          const issueBtn = modalEl.querySelector('#btn-confirm-issue-inv');
          let ewtCustomEdited = false;

          function getCurrentCalc() {
            const chargesTotal = round2(charges.reduce((s, c) => s + (Number(c.amount) || 0), 0));
            const grossTotal = round2(linesGross + chargesTotal);
            const vat = kb.computeVatInclusive(grossTotal, isVatExempt);
            const autoEwt1Pct = round2(vat.vatableSales * 0.01);
            if (ewtChk.checked && !ewtCustomEdited) {
              ewtInp.value = autoEwt1Pct.toFixed(2);
            }
            const ewtAmt = ewtChk.checked ? Math.max(0, round2(parseFloat(ewtInp.value) || 0)) : 0;
            const netCollectible = Math.max(0, round2(vat.totalAmount - ewtAmt));
            return { chargesTotal, grossTotal, vat, autoEwt1Pct, ewtAmt, netCollectible };
          }

          function renderTotals() {
            const { chargesTotal, vat, ewtAmt, netCollectible } = getCurrentCalc();

            totalsWrap.innerHTML = `
              <div class="pos-summary-box">
                ${chargesTotal > 0 ? `
                  <div class="pos-total-row">
                    <span class="text-muted">Verified Lines Gross</span>
                    <span class="num">${kb.fmtPeso(linesGross)}</span>
                  </div>
                  <div class="pos-total-row">
                    <span class="text-muted">Optional Charges</span>
                    <span class="num">${kb.fmtPeso(chargesTotal)}</span>
                  </div>
                ` : ''}
                <div class="pos-total-row">
                  <span class="text-muted">${isVatExempt ? 'VAT-Exempt Sales' : 'Vatable Sales (Total / 1.12)'}</span>
                  <span class="num">${kb.fmtPeso(vat.vatableSales)}</span>
                </div>
                <div class="pos-total-row">
                  <span class="text-muted">${isVatExempt ? 'BIR VAT (0% — VAT-Exempt)' : '12% VAT Included'}</span>
                  <span class="num">${kb.fmtPeso(vat.vatAmount)}</span>
                </div>
                <div class="pos-total-row grand" style="font-size:16px;">
                  <span>Invoice Total (${isVatExempt ? 'VAT-Exempt' : 'VAT-Inc'})</span>
                  <span class="num text-navy">${kb.fmtPeso(vat.totalAmount)}</span>
                </div>
                <div class="pos-total-row" style="color:${ewtAmt > 0 ? '#0F766E' : 'var(--muted)'};">
                  <span>Less: 1% EWT (BIR Form 2307)</span>
                  <span class="num font-semibold">${ewtAmt > 0 ? '-' + kb.fmtPeso(ewtAmt) : '₱0.00'}</span>
                </div>
                <div class="pos-total-row" style="border-top:1px dashed #94A3B8;margin-top:4px;padding-top:7px;font-size:16px;font-weight:800;">
                  <span class="text-navy">Net Collectible Amount</span>
                  <span class="num text-copper">${kb.fmtPeso(netCollectible)}</span>
                </div>
              </div>
            `;
          }

          function renderCharges() {
            if (!charges.length) {
              chargesWrap.innerHTML = `<div class="text-xs text-muted">No extra charges added (standard Mayer Steel VAT-inclusive pricing applies).</div>`;
              renderTotals();
              return;
            }
            chargesWrap.innerHTML = `
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th style="width:150px;">Charge Type</th>
                      <th>Description</th>
                      <th class="text-right" style="width:140px;">Amount (₱)</th>
                      <th style="width:42px;"></th>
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
                            value="${kb.esc(ch.description)}" placeholder="e.g. Special crane unloading fee" />
                        </td>
                        <td>
                          <input type="number" class="form-control num ch-amt" data-idx="${idx}" step="0.01" min="0.01"
                            value="${ch.amount}" style="text-align:right;" />
                        </td>
                        <td class="text-center">
                          <button type="button" class="btn btn-sm btn-danger-outline ch-del" data-idx="${idx}">&times;</button>
                        </td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            `;
            renderTotals();
          }

          ewtChk.addEventListener('change', () => {
            ewtCustomEdited = false;
            ewtInp.disabled = !ewtChk.checked;
            if (!ewtChk.checked) {
              ewtInp.value = '0.00';
            }
            renderTotals();
          });

          ewtInp.addEventListener('input', () => {
            ewtCustomEdited = true;
            renderTotals();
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
            const calc = getCurrentCalc();
            if (calc.ewtAmt > calc.vat.totalAmount) {
              kb.toast('Withholding Tax (EWT) cannot exceed Invoice Total.', 'warning');
              return;
            }

            issueBtn.disabled = true;
            try {
              const res = await kb.api('POST', '/invoices', {
                releaseId: rel.ReleaseID,
                orderId: rel.OrderID,
                invoiceDate: dateInp.value || todayIso(),
                charges: cleanCharges,
                applyEwt: ewtChk.checked,
                withholdingTax: ewtChk.checked ? calc.ewtAmt : 0
              });
              const newId = res.invoice?.InvoiceID || res.InvoiceID;
              const newNo = res.invoice?.InvoiceNo || res.InvoiceNo || 'Invoice';
              kb.toast(`Immutable invoice ${newNo} issued for ${rel.DeliveryReceiptNo || 'DR'}!`, 'success');
              state.tab = 'issued';
              await loadAll();
              if (newId) openInvoiceDetailModalShared(newId);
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
        const rel = state.readyReleases.find((r) => Number(r.ReleaseID) === Number(prepBtn.dataset.releaseId));
        if (rel) openPrepareInvoiceModal(rel);
        return;
      }
      const viewBtn = e.target.closest('.btn-view-inv, .inv-open-link');
      if (viewBtn) {
        openInvoiceDetailModalShared(Number(viewBtn.dataset.id));
      }
    });

    loadAll().then(() => {
      if (params?.openId) {
        openInvoiceDetailModalShared(Number(params.openId));
      } else if (params?.prepareReleaseId && isBilling) {
        const rel = state.readyReleases.find((r) => Number(r.ReleaseID) === Number(params.prepareReleaseId));
        if (rel) openPrepareInvoiceModal(rel);
      } else if (params?.prepareOrderId && isBilling) {
        const rel = state.readyReleases.find((r) => Number(r.OrderID) === Number(params.prepareOrderId));
        if (rel) openPrepareInvoiceModal(rel);
      }
    });
  }

  /* ==========================================================================
     SCREEN 9: BILLING DISPUTES & ADJUSTMENT MEMOS ('disputes')
     ========================================================================== */
  function renderDisputesScreen(container, params) {
    const kb = KB();
    const canFileDispute = kb.hasRole('Billing Clerk', 'Accounting Staff', 'Admin / Management');
    const canResolveAndMemo = kb.hasRole('Accounting Staff', 'Admin / Management');
    const isBillingOnly = kb.hasRole('Billing Clerk') && !canResolveAndMemo;
    const state = {
      tab: params?.tab === 'memos' ? 'memos' : 'disputes',
      statusFilter: 'All',
      disputes: [],
      memos: [],
      invoices: []
    };

    container.innerHTML = `
      <div class="screen-section" id="disputes-screen">
        <div class="screen-guide-bar guide-copper">
          <div class="screen-guide-text">
            <strong>Billing Disputes &amp; Credit/Debit Adjustment Memos (V14 RBAC):</strong>
            Log customer Quantity or Price disputes against immutable invoices. Per Mayer Steel policy (V14), <strong>Billing Clerks log dispute intake</strong> while <strong>Accounting Staff &amp; Admin / Management</strong> resolve disputes and issue auditable Credit (&minus;₱) or Debit (+₱) Memos.
          </div>
          <div class="screen-guide-badges">
            <span class="req-pill">V14 · Accounting / Admin Approval</span>
            <span class="req-pill copper">REQ032 · REQ040–REQ043</span>
          </div>
        </div>

        <div class="info-callout ${isBillingOnly ? 'callout-amber' : 'callout-copper'}">
          <div class="info-callout-icon">&#9878;</div>
          <div class="info-callout-body">
            <div class="info-callout-title">${isBillingOnly ? 'Mayer Steel Segregation of Duties Policy (V14)' : 'Why Memos Instead of Editing Invoices?'}</div>
            ${isBillingOnly
              ? 'Post-invoice Credit/Debit Memos are approved &amp; issued by <strong>Accounting / Management</strong> per Mayer Steel policy (V14). As Billing Clerk, you may view disputes/memos and log new customer dispute intake via <strong>+ File Dispute</strong>.'
              : 'Issued invoices are <strong>immutable</strong> (blocked by SQL trigger <code>trg_Invoice_PreventUpdate</code> — REQ032). Accounting Staff &amp; Admin / Management resolve Open disputes and issue <strong>Credit Memos (&minus;₱)</strong> or <strong>Debit Memos (+₱)</strong> which update <code>vw_InvoiceBalance</code> automatically.'}
          </div>
        </div>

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
              ${canFileDispute ? `<button class="btn btn-secondary" id="btn-file-dispute">+ File Dispute</button>` : ''}
              ${canResolveAndMemo
                ? `<button class="btn btn-primary" id="btn-issue-memo">+ Issue Credit / Debit Memo</button>`
                : `<span class="badge badge-warning">Memo Approval: Accounting / Admin Only (V14)</span>`}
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
        <div class="kpi-card ${openCount > 0 ? 'accent-danger' : 'accent-success'}">
          <div class="kpi-label">Open Disputes</div>
          <div class="kpi-value num">${openCount}</div>
          <div class="kpi-sub">Requires billing resolution</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Resolved Disputes</div>
          <div class="kpi-value num">${resolvedCount}</div>
          <div class="kpi-sub">Audited &amp; closed</div>
        </div>
        <div class="kpi-card accent-success">
          <div class="kpi-label">Total Credit Memos (&minus;₱)</div>
          <div class="kpi-value num">-${kb.fmtPeso(creditTotal)}</div>
          <div class="kpi-sub">Lowers customer balances</div>
        </div>
        <div class="kpi-card accent-copper">
          <div class="kpi-label">Total Debit Memos (+₱)</div>
          <div class="kpi-value num">+${kb.fmtPeso(debitTotal)}</div>
          <div class="kpi-sub">Raises customer balances</div>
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
          tabBody.innerHTML = `<div class="empty-state"><div class="empty-state-title">No billing disputes match this filter</div><div class="empty-state-desc">Try switching the status filter pills above.</div></div>`;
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
                  <th class="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${list.map((d) => {
                  const isHl = highlightId && Number(d.DisputeID) === highlightId;
                  return `
                    <tr class="${isHl ? 'row-highlight' : ''}">
                      <td class="num font-bold text-navy">DSP-${String(d.DisputeID).padStart(4, '0')}</td>
                      <td>
                        <button type="button" class="btn-link num btn-jump-disp-inv" data-inv-id="${d.InvoiceID}">${kb.esc(d.InvoiceNo)}</button>
                        <div class="text-xs text-muted">${kb.esc(d.CustomerName)}</div>
                      </td>
                      <td><span class="badge ${d.DisputeType === 'Price' ? 'badge-warning' : 'badge-info'}">${kb.esc(d.DisputeType)}</span></td>
                      <td style="max-width:300px;font-size:13px;">
                        <div>${kb.esc(d.Description)}</div>
                        ${Array.isArray(d.memos) && d.memos.length ? `
                          <div class="flex gap-1 flex-wrap mt-1">
                            ${d.memos.map((m) => `<span class="badge ${m.MemoType === 'Credit' ? 'badge-success' : 'badge-copper'}" style="font-size:10px;">${kb.esc(m.MemoNo)} (${m.MemoType === 'Credit' ? '-' : '+'}${kb.fmtPeso(m.Amount)})</span>`).join('')}
                          </div>
                        ` : ''}
                      </td>
                      <td class="num text-xs">
                        <div>Filed: ${kb.fmtDate(d.DateFiled)}</div>
                        ${d.DateResolved ? `<div style="color:#0F766E;">Resolved: ${kb.fmtDate(d.DateResolved)}</div>` : ''}
                      </td>
                      <td>${kb.statusBadge(d.Status)}</td>
                      <td class="text-right">
                        <div class="action-btns">
                          ${canResolveAndMemo && d.Status === 'Open' ? `
                            <button class="btn btn-sm btn-success btn-resolve-disp" data-id="${d.DisputeID}" data-filed="${kb.esc(String(d.DateFiled || '').slice(0, 10))}">Resolve</button>
                          ` : ''}
                          ${canResolveAndMemo ? `
                            <button class="btn btn-sm btn-primary btn-memo-from-disp" data-disp-id="${d.DisputeID}" data-inv-id="${d.InvoiceID}">
                              Issue Memo
                            </button>
                          ` : `<span class="text-xs text-muted">${d.Status === 'Open' ? 'Accounting / Admin Action' : 'Closed'}</span>`}
                        </div>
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
          tabBody.innerHTML = `<div class="empty-state"><div class="empty-state-title">No adjustment memos issued yet</div><div class="empty-state-desc">Credit and Debit Memos issued for immutable invoices will appear here.</div></div>`;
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
                  <th class="text-right">Amount</th>
                  <th>Reason</th>
                  <th>Issued By</th>
                </tr>
              </thead>
              <tbody>
                ${state.memos.map((m) => `
                  <tr>
                    <td class="num font-bold text-navy">${kb.esc(m.MemoNo)}</td>
                    <td>
                      <span class="badge ${m.MemoType === 'Credit' ? 'badge-success' : 'badge-copper'}">
                        ${m.MemoType === 'Credit' ? 'Credit (&minus;₱)' : 'Debit (+₱)'}
                      </span>
                    </td>
                    <td>
                      <button type="button" class="btn-link num btn-jump-disp-inv" data-inv-id="${m.InvoiceID}">${kb.esc(m.InvoiceNo)}</button>
                      <div class="text-xs text-muted">${kb.esc(m.CustomerName)}</div>
                    </td>
                    <td class="num text-xs">${m.DisputeID ? `DSP-${String(m.DisputeID).padStart(4, '0')}` : 'Standalone'}</td>
                    <td class="num">${kb.fmtDate(m.IssueDate)}</td>
                    <td class="num text-right font-bold" style="color:${m.MemoType === 'Credit' ? '#0F766E' : '#C86D1F'};">
                      ${m.MemoType === 'Credit' ? '-' : '+'}${kb.fmtPeso(m.Amount)}
                    </td>
                    <td style="max-width:260px;font-size:13px;">${kb.esc(m.Reason)}</td>
                    <td class="text-xs">${kb.esc(m.IssuedByName || 'Accounting / Admin')}</td>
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
            <label>Target Issued Invoice <span class="req">*</span></label>
            <select name="invoiceId" class="form-control" required>
              <option value="">-- Select Issued Invoice --</option>
              ${state.invoices.map((inv) => `
                <option value="${inv.InvoiceID}">
                  ${kb.esc(inv.InvoiceNo)} — ${kb.esc(inv.CustomerName)} (Total: ${kb.fmtPeso(inv.TotalAmount)} | Bal: ${kb.fmtPeso(inv.RemainingBalance)})
                </option>
              `).join('')}
            </select>
          </div>
          <div class="form-grid-2">
            <div class="form-group">
              <label>Dispute Category <span class="req">*</span></label>
              <select name="disputeType" class="form-control" required>
                <option value="Quantity">Quantity (Weight Discrepancy)</option>
                <option value="Price">Price (Rate / Charge Discrepancy)</option>
              </select>
            </div>
            <div class="form-group">
              <label>Date Filed <span class="req">*</span></label>
              <input type="date" name="dateFiled" class="form-control num" value="${todayIso()}" required />
            </div>
          </div>
          <div class="form-group">
            <label>Dispute Description <span class="req">*</span></label>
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
      // Auto-select first open invoice (or first invoice) when opening standalone so live Balance Impact Preview works immediately
      const defaultInvId = presetInvoiceId
        || (state.invoices.find((i) => Number(i.RemainingBalance || 0) > 0) || state.invoices[0])?.InvoiceID
        || '';

      const bodyHtml = `
        <div class="info-callout" style="margin-bottom:14px;">
          <div class="info-callout-icon">&#8505;</div>
          <div class="info-callout-body">
            <strong>Credit Memo (&minus;₱)</strong> reduces the customer's open invoice balance.
            <strong>Debit Memo (+₱)</strong> increases the balance for underbilled steel weight or missed charges.
          </div>
        </div>

        <form id="memo-form" style="display:flex;flex-direction:column;gap:14px;">
          <div class="form-group">
            <label for="memo-inv-sel">Target Invoice <span class="req">*</span></label>
            <select id="memo-inv-sel" name="invoiceId" class="form-control" required>
              <option value="">-- Select Issued Invoice --</option>
              ${state.invoices.map((inv) => `
                <option value="${inv.InvoiceID}" ${Number(inv.InvoiceID) === Number(defaultInvId) ? 'selected' : ''}>
                  ${kb.esc(inv.InvoiceNo)} — ${kb.esc(inv.CustomerName)} (Bal: ${kb.fmtPeso(inv.RemainingBalance)})
                </option>
              `).join('')}
            </select>
          </div>

          <div class="form-grid-2">
            <div class="form-group">
              <label for="memo-type-sel">Memo Type <span class="req">*</span></label>
              <select id="memo-type-sel" name="memoType" class="form-control" required>
                <option value="Credit">Credit Memo (&minus;₱ Lowers Balance)</option>
                <option value="Debit">Debit Memo (+₱ Raises Balance)</option>
              </select>
            </div>
            <div class="form-group">
              <label for="memo-disp-sel">Linked Dispute (Optional)</label>
              <select id="memo-disp-sel" name="disputeId" class="form-control">
                <option value="">None (Standalone Adjustment)</option>
              </select>
            </div>
          </div>

          <div class="form-grid-2">
            <div class="form-group">
              <label for="memo-amt-inp">Adjustment Amount (₱ PHP) <span class="req">*</span></label>
              <input type="number" id="memo-amt-inp" name="amount" class="form-control num" step="0.01" min="0.01" required placeholder="e.g. 2500.00" />
            </div>
            <div class="form-group">
              <label>Issue Date <span class="req">*</span></label>
              <input type="date" name="issueDate" class="form-control num" value="${todayIso()}" required />
            </div>
          </div>

          <div id="memo-impact-preview"></div>

          <div class="form-group">
            <label>Mandatory Reason / Justification <span class="req">*</span></label>
            <textarea name="reason" class="form-control" rows="3" maxlength="255" required
              placeholder="Explain why this Credit or Debit Memo is being issued..."></textarea>
          </div>
        </form>
      `;

      kb.openModal({
        title: 'Issue Credit / Debit Adjustment Memo (REQ042)',
        size: 'lg',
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
            const amt = Math.max(0, parseFloat(amtInp.value) || 0);
            if (!inv) {
              previewEl.innerHTML = `
                <div class="balance-preview-box">
                  <div class="balance-preview-col">
                    <div class="balance-preview-label">Current Remaining Balance</div>
                    <div class="balance-preview-value num">—</div>
                    <div class="balance-preview-sub">Select an invoice above</div>
                  </div>
                  <div class="balance-preview-col">
                    <div class="balance-preview-label">Memo Adjustment</div>
                    <div class="balance-preview-value num">₱0.00</div>
                    <div class="balance-preview-sub">Credit (&minus;) or Debit (+)</div>
                  </div>
                  <div class="balance-preview-col is-highlight">
                    <div class="balance-preview-label">Projected New Balance</div>
                    <div class="balance-preview-value num">—</div>
                    <div class="balance-preview-sub">Live vw_InvoiceBalance preview</div>
                  </div>
                </div>
              `;
              return;
            }
            const cur = Number(inv.RemainingBalance || 0);
            const isCredit = typeSel.value === 'Credit';
            const projected = Math.round((isCredit ? cur - amt : cur + amt) * 100) / 100;
            const exceedsCur = isCredit && amt > cur + 0.005;

            previewEl.innerHTML = `
              <div class="balance-preview-box">
                <div class="balance-preview-col">
                  <div class="balance-preview-label">Current Remaining Balance</div>
                  <div class="balance-preview-value num">${kb.fmtPeso(cur)}</div>
                  <div class="balance-preview-sub">${kb.esc(inv.InvoiceNo)} &bull; vw_InvoiceBalance</div>
                </div>
                <div class="balance-preview-col">
                  <div class="balance-preview-label">${isCredit ? 'Credit Memo (&minus;₱)' : 'Debit Memo (+₱)'}</div>
                  <div class="balance-preview-value num ${isCredit ? 'is-credit' : 'is-debit'}">
                    ${isCredit ? '&minus;' : '+'}${kb.fmtPeso(amt)}
                  </div>
                  <div class="balance-preview-sub">${isCredit ? 'Lowers balance' : 'Raises balance'}</div>
                </div>
                <div class="balance-preview-col is-highlight">
                  <div class="balance-preview-label">Projected New Balance</div>
                  <div class="balance-preview-value num ${exceedsCur ? 'is-credit' : projected <= 0.01 ? 'is-credit' : ''}">
                    ${kb.fmtPeso(projected)}
                  </div>
                  <div class="balance-preview-sub">
                    ${exceedsCur
                      ? 'Credit exceeds open balance (credit surplus)'
                      : projected <= 0.01
                        ? 'Clears invoice balance to Paid'
                        : 'Updated live upon issuance'}
                  </div>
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
      const jumpInvBtn = e.target.closest('.btn-jump-disp-inv');
      if (jumpInvBtn && jumpInvBtn.dataset.invId) {
        const invId = Number(jumpInvBtn.dataset.invId);
        if (kb.hasRole('Billing Clerk')) {
          kb.navigateTo('invoices', { openId: invId });
        } else {
          openInvoiceDetailModalShared(invId);
        }
        return;
      }
      const resBtn = e.target.closest('.btn-resolve-disp');
      if (resBtn) {
        const id = Number(resBtn.dataset.id);
        const filedDate = resBtn.dataset.filed || '';
        if (!window.confirm('Mark this billing dispute as Resolved?')) return;
        const today = todayIso();
        const payload = filedDate && today < filedDate ? { dateResolved: filedDate } : { dateResolved: today };
        try {
          await kb.api('PATCH', `/disputes/${id}/resolve`, payload);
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

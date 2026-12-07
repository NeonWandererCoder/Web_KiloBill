/* ============================================================================
   KiloBill — Screen 8: Receivables, Payments & EWT, Aging Report & SOA
   File: public/js/screens/receivables.js
   Registers: 'receivables'
   RBAC: Accounting Staff (full Payments + Aging + SOA);
         Admin / Management (read-only Receivables + Aging + SOA);
         Billing Clerk (read-only Unpaid/Overdue + Aging — no Record Payment!)
   ============================================================================ */
(function () {
  'use strict';

  const KB = () => window.KiloBill;
  const KC = () => window.KiloCharts;

  const BUCKET_COLORS = {
    'Current': '#0F766E',
    '1-30 Days': '#1B365D',
    '31-60 Days': '#D97706',
    '61-90 Days': '#C86D1F',
    '90+ Days': '#DC2626',
    'Over 90 Days': '#DC2626'
  };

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

  function buildPrintableAgingHtml(customerRows, totals) {
    const kb = KB();
    const header = kb.buildCompanyHeaderHtml(
      'RECEIVABLES AGING REPORT',
      `As of ${kb.fmtDate(kb.todayISO())}`,
      `<div class="print-company-meta">Generated: ${kb.fmtDateTime(new Date().toISOString())}</div>`
    );

    return `
      <div class="print-doc" style="padding:18px;">
        ${header}
        <table class="print-table">
          <thead>
            <tr>
              <th>Customer</th>
              <th class="text-right">Current</th>
              <th class="text-right">1–30 Days</th>
              <th class="text-right">31–60 Days</th>
              <th class="text-right">61–90 Days</th>
              <th class="text-right">Over 90 Days</th>
              <th class="text-right">Total Open</th>
            </tr>
          </thead>
          <tbody>
            ${customerRows.map((c) => `
              <tr>
                <td><strong>${kb.esc(c.CustomerName)}</strong> <span class="text-muted">(${kb.esc(c.CustomerCode || '')})</span></td>
                <td class="num text-right">${kb.fmtPeso(c.CurrentBucket)}</td>
                <td class="num text-right">${kb.fmtPeso(c.Bucket1To30)}</td>
                <td class="num text-right">${kb.fmtPeso(c.Bucket31To60)}</td>
                <td class="num text-right">${kb.fmtPeso(c.Bucket61To90)}</td>
                <td class="num text-right">${kb.fmtPeso(c.BucketOver90)}</td>
                <td class="num text-right"><strong>${kb.fmtPeso(c.TotalOpen)}</strong></td>
              </tr>
            `).join('')}
          </tbody>
          <tfoot>
            <tr style="background:#EEF3F9;font-weight:700;">
              <td>GRAND TOTAL</td>
              <td class="num text-right">${kb.fmtPeso(totals.CurrentBucket)}</td>
              <td class="num text-right">${kb.fmtPeso(totals.Bucket1To30)}</td>
              <td class="num text-right">${kb.fmtPeso(totals.Bucket31To60)}</td>
              <td class="num text-right">${kb.fmtPeso(totals.Bucket61To90)}</td>
              <td class="num text-right">${kb.fmtPeso(totals.BucketOver90)}</td>
              <td class="num text-right">${kb.fmtPeso(totals.TotalOpen)}</td>
            </tr>
          </tfoot>
        </table>
        <div class="print-signatures">
          <div><div class="print-sig-line">Prepared By (Accounting)</div></div>
          <div><div class="print-sig-line">Reviewed By (Finance)</div></div>
          <div><div class="print-sig-line">Approved By (Management)</div></div>
        </div>
      </div>
    `;
  }

  function buildPrintableSoaHtml(soa) {
    const kb = KB();
    const cust = soa.customer || {};
    const invoices = soa.invoices || [];
    const payments = soa.payments || [];
    const memos = soa.memos || [];
    const aging = soa.aging || soa.agingSummary || {};
    const summary = soa.summary || {};
    const totalDue = Number(
      summary.totalOutstanding
      ?? aging.totalOutstanding
      ?? soa.totalOutstanding
      ?? soa.totalBalance
      ?? invoices.reduce((s, i) => s + Math.max(0, Number(i.RemainingBalance || 0)), 0)
    );
    const totalBilled = Number(summary.totalInvoiced ?? invoices.reduce((s, i) => s + Number(i.TotalAmount || 0), 0));
    const totalPaid = Number(summary.totalPaid ?? invoices.reduce((s, i) => s + Number(i.PaidTotal || 0), 0));
    const totalEwt = Number(summary.totalWithholding ?? invoices.reduce((s, i) => s + Number(i.WithholdingTotal || 0), 0));
    const totalInvEwt = Number(summary.totalInvoiceWithholding ?? invoices.reduce((s, i) => s + Number(i.InvoiceWithholdingTax || 0), 0));
    const totalPayEwt = Number(summary.totalPaymentWithholding ?? invoices.reduce((s, i) => s + Number(i.PaymentWithholdingTotal || 0), 0));

    const header = kb.buildCompanyHeaderHtml(
      'STATEMENT OF ACCOUNT',
      `SOA-${cust.CustomerCode || cust.CustomerID || ''}`,
      `<div class="print-company-meta">Statement Date: <strong>${kb.fmtDate(kb.todayISO())}</strong></div>`
    );

    return `
      <div class="print-doc" style="padding:20px;">
        ${header}
        <div class="print-meta-grid">
          <div class="print-box">
            <div class="text-xs text-muted font-bold" style="text-transform:uppercase;">Account Holder</div>
            <div style="font-size:15px;font-weight:700;color:#1B365D;margin-top:3px;">${kb.esc(cust.CustomerName || '—')}</div>
            <div class="text-sm">${kb.esc(cust.Address || 'Valenzuela / Metro Manila, Philippines')}</div>
            <div class="text-xs text-muted mt-1">
              Code: <strong>${kb.esc(cust.CustomerCode || '—')}</strong> &bull;
              TIN: <strong>${kb.esc(cust.TIN || 'N/A')}</strong> &bull;
              Contact: ${kb.esc(cust.ContactPerson || '—')} (${kb.esc(cust.ContactNumber || '—')})
            </div>
          </div>
          <div class="print-box" style="display:flex;flex-direction:column;justify-content:space-between;">
            <div>
              <div class="text-xs text-muted font-bold" style="text-transform:uppercase;">Account Summary</div>
              <div class="text-sm mt-1">Credit Terms: <strong>${Number(cust.CreditTermDays || 0) === 0 ? 'Cash (0d)' : `${cust.CreditTermDays} Days`}</strong> &bull; Limit: <strong class="num">${kb.fmtCreditLimit(cust.CreditLimit)}</strong></div>
              <div class="text-xs text-muted num mt-1">Billed: ${kb.fmtPeso(totalBilled)} &bull; Paid: ${kb.fmtPeso(totalPaid)} &bull; EWT: ${kb.fmtPeso(totalEwt)}${(totalInvEwt > 0 || totalPayEwt > 0) ? ` (Inv ${kb.fmtPeso(totalInvEwt)} + Pay ${kb.fmtPeso(totalPayEwt)})` : ''}</div>
            </div>
            <div style="margin-top:8px;padding-top:8px;border-top:1px solid #CBD5E1;display:flex;justify-content:space-between;align-items:baseline;">
              <span class="text-xs font-bold" style="text-transform:uppercase;color:#1B365D;">Total Outstanding</span>
              <span class="num" style="font-size:19px;font-weight:800;color:${totalDue > 0 ? '#C86D1F' : '#0F766E'};">${kb.fmtPeso(totalDue)}</span>
            </div>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-bottom:16px;">
          ${[
            ['Current', aging.current ?? aging.CurrentBucket ?? 0, '#0F766E'],
            ['1–30 Days', aging.days1to30 ?? aging.days1To30 ?? aging.Bucket1To30 ?? 0, '#1B365D'],
            ['31–60 Days', aging.days31to60 ?? aging.days31To60 ?? aging.Bucket31To60 ?? 0, '#D97706'],
            ['61–90 Days', aging.days61to90 ?? aging.days61To90 ?? aging.Bucket61To90 ?? 0, '#C86D1F'],
            ['Over 90 Days', aging.over90 ?? aging.BucketOver90 ?? 0, '#DC2626']
          ].map(([lbl, val, col]) => `
            <div style="border:1px solid #CBD5E1;border-top:3px solid ${col};border-radius:6px;padding:8px 10px;text-align:center;">
              <div class="text-xs text-muted font-semibold">${lbl}</div>
              <div class="num font-bold" style="font-size:13.5px;color:${col};margin-top:3px;">${kb.fmtPeso(val)}</div>
            </div>
          `).join('')}
        </div>

        <div class="font-bold text-navy mb-1" style="font-size:13px;">Invoices &amp; Open Balances (${invoices.length})</div>
        <table class="print-table">
          <thead>
            <tr>
              <th>Invoice No</th>
              <th>Issued</th>
              <th>Due Date</th>
              <th class="text-right">Billed</th>
              <th class="text-right">Paid</th>
              <th class="text-right">EWT</th>
              <th class="text-right">Memos (Net)</th>
              <th class="text-right">Remaining</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            ${invoices.length ? invoices.map((inv) => {
              const netMemo = Number(inv.DebitMemoTotal || 0) - Number(inv.CreditMemoTotal || 0);
              return `
                <tr>
                  <td class="num font-semibold">${kb.esc(inv.InvoiceNo)}${inv.DeliveryReceiptNo ? `<div style="font-size:10px;color:#64748B;">DR: ${kb.esc(inv.DeliveryReceiptNo)}</div>` : ''}</td>
                  <td class="num">${kb.fmtDate(inv.InvoiceDate)}</td>
                  <td class="num">${kb.fmtDate(inv.DueDate)}</td>
                  <td class="num text-right">${kb.fmtPeso(inv.TotalAmount)}</td>
                  <td class="num text-right">${kb.fmtPeso(inv.PaidTotal || 0)}</td>
                  <td class="num text-right">${kb.fmtPeso(inv.WithholdingTotal || 0)}</td>
                  <td class="num text-right">${netMemo === 0 ? '₱0.00' : (netMemo > 0 ? '+' : '') + kb.fmtPeso(netMemo)}</td>
                  <td class="num text-right font-bold">${kb.fmtPeso(Math.max(0, Number(inv.RemainingBalance || 0)))}</td>
                  <td>${kb.esc(inv.PaymentStatus)}</td>
                </tr>
              `;
            }).join('') : '<tr><td colspan="9" class="text-center text-muted">No invoices on record for this customer.</td></tr>'}
          </tbody>
        </table>

        ${payments.length ? `
          <div class="font-bold text-navy mb-1 mt-3" style="font-size:13px;">Recorded Payments &amp; Withholding Tax (${payments.length})</div>
          <table class="print-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Invoice No</th>
                <th>Method</th>
                <th>Reference</th>
                <th class="text-right">Amount Received</th>
                <th class="text-right">EWT Withheld</th>
                <th class="text-right">Total Applied</th>
              </tr>
            </thead>
            <tbody>
              ${payments.map((p) => {
                const applied = Number(p.AmountReceived || 0) + Number(p.WithholdingTax || 0);
                return `
                  <tr>
                    <td class="num">${kb.fmtDate(p.PaymentDate)}</td>
                    <td class="num">${kb.esc(p.InvoiceNo || ('#' + p.InvoiceID))}</td>
                    <td>${kb.esc(p.PaymentMethod)}</td>
                    <td class="num">${kb.esc(p.ReferenceNo || '—')}</td>
                    <td class="num text-right">${kb.fmtPeso(p.AmountReceived)}</td>
                    <td class="num text-right">${kb.fmtPeso(p.WithholdingTax)}</td>
                    <td class="num text-right font-semibold">${kb.fmtPeso(applied)}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        ` : ''}

        ${memos.length ? `
          <div class="font-bold text-navy mb-1 mt-3" style="font-size:13px;">Credit &amp; Debit Adjustment Memos (${memos.length})</div>
          <table class="print-table">
            <thead>
              <tr>
                <th>Memo No</th>
                <th>Date</th>
                <th>Invoice No</th>
                <th>Type</th>
                <th>Reason</th>
                <th class="text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${memos.map((m) => `
                <tr>
                  <td class="num">${kb.esc(m.MemoNo)}</td>
                  <td class="num">${kb.fmtDate(m.IssueDate)}</td>
                  <td class="num">${kb.esc(m.InvoiceNo || '')}</td>
                  <td>${kb.esc(m.MemoType)}</td>
                  <td>${kb.esc(m.Reason)}</td>
                  <td class="num text-right font-semibold">${m.MemoType === 'Credit' ? '-' : '+'}${kb.fmtPeso(m.Amount)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        ` : ''}

        <div class="print-signatures">
          <div><div class="print-sig-line">Prepared By (Accounting)</div></div>
          <div><div class="print-sig-line">Verified By (Controller)</div></div>
          <div><div class="print-sig-line">Acknowledged By (Customer)</div></div>
        </div>
      </div>
    `;
  }

  function renderReceivablesScreen(container, params) {
    const kb = KB();
    const isAccounting = kb.hasRole('Accounting Staff');
    const canSeeSoa = kb.hasRole('Accounting Staff', 'Admin / Management');

    const state = {
      tab: (params?.tab === 'soa' && canSeeSoa) ? 'soa' : (params?.tab === 'aging' ? 'aging' : 'invoices'),
      statusFilter: 'Open',
      q: '',
      invoices: [],
      agingData: null,
      agingViewMode: 'customers',
      customers: [],
      selectedCustomerId: Number(params?.customerId || 0),
      soaData: null
    };

    container.innerHTML = `
      <div class="screen-section" id="receivables-screen">
        <div class="screen-guide-bar guide-success">
          <div class="screen-guide-text">
            <strong>Receivables, 6-Channel Payments, EWT &amp; Aging:</strong>
            Track live open balances from <code>vw_InvoiceBalance</code> (including Invoice EWT + Payment EWT), record settlements across <strong>Cash, Dated Check, PDC, Bank Transfer, GCash/Maya &amp; Other</strong> (V17/S4), analyze 5-bucket Aging, and print Customer SOAs.
          </div>
          <div class="screen-guide-badges">
            <span class="req-pill success">V11 · V17 · S4</span>
            <span class="req-pill copper">Step 5 of 5</span>
          </div>
        </div>

        ${renderWorkflowStepper(5)}

        <div class="kpi-grid" id="rec-kpis"></div>

        <div class="tabs" id="rec-tabs">
          <button class="tab-btn ${state.tab === 'invoices' ? 'active' : ''}" data-tab="invoices">Unpaid &amp; Overdue Receivables</button>
          <button class="tab-btn ${state.tab === 'aging' ? 'active' : ''}" data-tab="aging">Receivables Aging Report</button>
          ${canSeeSoa ? `<button class="tab-btn ${state.tab === 'soa' ? 'active' : ''}" data-tab="soa">Customer Statement of Account (SOA)</button>` : ''}
        </div>

        <div id="rec-tab-content">
          <div class="loading-box"><div class="spinner"></div><span>Loading receivables...</span></div>
        </div>
      </div>
    `;

    const kpiEl = container.querySelector('#rec-kpis');
    const tabsEl = container.querySelector('#rec-tabs');
    const contentEl = container.querySelector('#rec-tab-content');

    async function loadInvoicesData() {
      const qs = new URLSearchParams();
      if (state.statusFilter !== 'All') qs.set('status', state.statusFilter);
      if (state.q.trim()) qs.set('q', state.q.trim());
      const res = await kb.api('GET', `/invoices?${qs.toString()}`);
      state.invoices = Array.isArray(res) ? res : (res.invoices || res.data || []);
    }

    async function loadKpisFromAllInvoices() {
      try {
        const allRes = await kb.api('GET', '/invoices');
        const all = Array.isArray(allRes) ? allRes : (allRes.invoices || allRes.data || []);
        const totalOpen = all.reduce((s, i) => s + Math.max(0, Number(i.RemainingBalance || 0)), 0);
        const overdueList = all.filter((i) => i.PaymentStatus === 'Overdue');
        const overdueTotal = overdueList.reduce((s, i) => s + Math.max(0, Number(i.RemainingBalance || 0)), 0);
        const collected = all.reduce((s, i) => s + Number(i.PaidTotal || 0), 0);
        const ewt = all.reduce((s, i) => s + Number(i.WithholdingTotal || 0), 0);

        kpiEl.innerHTML = `
          <div class="kpi-card">
            <div class="kpi-label">Total Open Receivables</div>
            <div class="kpi-value num">${kb.fmtPeso(totalOpen)}</div>
            <div class="kpi-sub">${all.filter((i) => Number(i.RemainingBalance) > 0).length} open invoice(s)</div>
          </div>
          <div class="kpi-card accent-danger">
            <div class="kpi-label">Overdue Receivables</div>
            <div class="kpi-value num">${kb.fmtPeso(overdueTotal)}</div>
            <div class="kpi-sub">${overdueList.length} past due date</div>
          </div>
          <div class="kpi-card accent-success">
            <div class="kpi-label">Total Collected (Cash/Bank)</div>
            <div class="kpi-value num">${kb.fmtPeso(collected)}</div>
            <div class="kpi-sub">Recorded customer settlements</div>
          </div>
          <div class="kpi-card accent-copper">
            <div class="kpi-label">Total EWT Withheld</div>
            <div class="kpi-value num">${kb.fmtPeso(ewt)}</div>
            <div class="kpi-sub">BIR Form 2307 credit total</div>
          </div>
        `;
      } catch (err) {
        kb.toast(err.message, 'error');
      }
    }

    async function openRecordPaymentModal(inv) {
      const rem = Math.max(0, Number(inv.RemainingBalance || 0));
      const invEwt = Number(inv.InvoiceWithholdingTax || 0);
      const payEwtPrior = Number(inv.PaymentWithholdingTotal || 0);
      const totalEwtPrior = Number(inv.WithholdingTotal ?? (invEwt + payEwtPrior));
      // Subtotal in v2 is already VatableSales (Net of 12% VAT)
      const preVatBase = Number(inv.Subtotal || 0);
      const ewt1 = Math.round(preVatBase * 0.01 * 100) / 100;
      const ewt2 = Math.round(preVatBase * 0.02 * 100) / 100;

      const bodyHtml = `
        <div class="card" style="padding:14px;background:var(--surface-alt);margin-bottom:14px;">
          <div class="flex justify-between items-center flex-wrap gap-2">
            <div>
              <div class="text-xs text-muted">Target Invoice${inv.DeliveryReceiptNo ? ` · DR ${kb.esc(inv.DeliveryReceiptNo)}` : ''}</div>
              <div class="font-bold text-navy num" style="font-size:15px;">${kb.esc(inv.InvoiceNo)} — ${kb.esc(inv.CustomerName)}</div>
              <div class="text-xs text-muted">Due: <span class="num">${kb.fmtDate(inv.DueDate)}</span> &bull; ${kb.statusBadge(inv.PaymentStatus)}</div>
            </div>
            <div class="text-right">
              <div class="text-xs text-muted">Live Remaining Balance</div>
              <div class="num font-bold" style="font-size:20px;color:var(--copper);">${kb.fmtPeso(rem)}</div>
              <div class="text-xs text-muted num">
                Billed: ${kb.fmtPeso(inv.TotalAmount)} &bull; Paid: ${kb.fmtPeso(inv.PaidTotal || 0)}
              </div>
              <div class="text-xs text-muted num">
                Inv EWT: <strong>${kb.fmtPeso(invEwt)}</strong> + Pay EWT: <strong>${kb.fmtPeso(payEwtPrior)}</strong> = Total EWT: <strong>${kb.fmtPeso(totalEwtPrior)}</strong>
              </div>
            </div>
          </div>
        </div>

        ${invEwt > 0 ? `
          <div class="alert alert-info" style="font-size:12.5px;margin-bottom:12px;">
            <strong>Invoice EWT Already Applied (V11):</strong>
            This invoice already has <strong class="num">${kb.fmtPeso(invEwt)}</strong> in 1% EWT deducted on issuance (already reflected in Remaining Balance above). Leave Payment EWT at <strong>₱0.00</strong> unless additional withholding tax is deducted on collection.
          </div>
        ` : ''}

        <form id="pay-form" class="form-grid-2">
          <div class="form-group">
            <label>Payment Date <span class="req">*</span></label>
            <input type="date" name="paymentDate" class="form-control num" value="${kb.todayISO()}" required />
          </div>
          <div class="form-group">
            <label>Payment Method (V17 / S4) <span class="req">*</span></label>
            <select id="pay-method-sel" name="paymentMethod" class="form-control" required>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Cash">Cash</option>
              <option value="Dated Check">Dated Check</option>
              <option value="PDC">PDC (Post-Dated Check)</option>
              <option value="GCash/Maya">GCash/Maya</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div class="form-group">
            <label for="pay-amt">Amount Received (₱) <span class="req">*</span></label>
            <input type="number" id="pay-amt" name="amountReceived" class="form-control num" step="0.01" min="0"
              value="${rem.toFixed(2)}" required />
            <div class="flex gap-1 mt-1 flex-wrap">
              <button type="button" class="btn btn-xs btn-secondary" id="btn-pay-full">Full Balance</button>
              <button type="button" class="btn btn-xs btn-secondary" id="btn-pay-half">50% Partial</button>
            </div>
          </div>

          <div class="form-group">
            <label for="pay-ewt">Payment EWT Withheld (₱) <span class="text-muted text-xs">(BIR Form 2307)</span></label>
            <input type="number" id="pay-ewt" name="withholdingTax" class="form-control num" step="0.01" min="0" value="0.00" />
            <div class="flex gap-1 mt-1 flex-wrap">
              <button type="button" class="btn btn-xs btn-outline" id="btn-ewt-1"
                title="BIR 1% EWT for goods computed on Vatable Sales (${kb.fmtPeso(preVatBase)})">
                1% Goods (${kb.fmtPeso(ewt1)})
              </button>
              <button type="button" class="btn btn-xs btn-outline" id="btn-ewt-2"
                title="BIR 2% EWT for services computed on Vatable Sales (${kb.fmtPeso(preVatBase)})">
                2% Services (${kb.fmtPeso(ewt2)})
              </button>
              <button type="button" class="btn btn-xs btn-ghost" id="btn-ewt-clear" title="Clear Payment EWT back to ₱0.00">₱0</button>
            </div>
            <div class="form-hint">Computed on Vatable Sales (${kb.fmtPeso(preVatBase)}); both Amount Received + Payment EWT reduce Remaining Balance.</div>
          </div>

          <div class="form-group" style="grid-column:span 2;">
            <label id="pay-ref-lbl">Reference No. (Bank Ref / Check No / PDC Maturity / GCash Ref / 2307)</label>
            <input type="text" id="pay-ref-inp" name="referenceNo" class="form-control" maxlength="50" placeholder="e.g. BDO-2026-08812 / CHK-004921 / GCASH-992104" />
          </div>
        </form>

        <div id="pay-live-preview" class="mt-3"></div>
      `;

      kb.openModal({
        title: `Record Payment & EWT — ${inv.InvoiceNo}`,
        size: 'lg',
        bodyHtml,
        footerHtml: `
          <button class="btn btn-secondary" onclick="window.KiloBill.closeModal()">Cancel</button>
          <button class="btn btn-primary" id="btn-save-payment">Record Payment</button>
        `,
        onMount: (modalEl) => {
          const form = modalEl.querySelector('#pay-form');
          const methodSel = modalEl.querySelector('#pay-method-sel');
          const refInp = modalEl.querySelector('#pay-ref-inp');
          const amtInp = modalEl.querySelector('#pay-amt');
          const ewtInp = modalEl.querySelector('#pay-ewt');
          const previewEl = modalEl.querySelector('#pay-live-preview');
          const saveBtn = modalEl.querySelector('#btn-save-payment');

          const refPlaceholders = {
            'Bank Transfer': 'e.g. BDO-2026-08812 / BPI Instapay Ref',
            'Cash': 'e.g. Cash Receipt / CR-2026-0115 (optional)',
            'Dated Check': 'e.g. BPI CHK-004921 (Dated Check)',
            'PDC': 'e.g. MBTC PDC-008312 · Due 2027-01-15',
            'GCash/Maya': 'e.g. GCASH-1029384756 / MAYA-882104',
            'Other': 'e.g. Remittance / Wire / Offsetting Ref'
          };
          methodSel.addEventListener('change', () => {
            refInp.placeholder = refPlaceholders[methodSel.value] || refPlaceholders['Other'];
          });

          function updatePreview() {
            const amt = Math.max(0, parseFloat(amtInp.value) || 0);
            const ewt = Math.max(0, parseFloat(ewtInp.value) || 0);
            const applied = Math.round((amt + ewt) * 100) / 100;
            const newBal = Math.round((rem - applied) * 100) / 100;
            const over = applied > rem + 0.01;

            previewEl.innerHTML = `
              <div class="balance-preview-box">
                <div class="balance-preview-col">
                  <div class="balance-preview-label">Current Balance</div>
                  <div class="balance-preview-value num">${kb.fmtPeso(rem)}</div>
                  <div class="balance-preview-sub">${kb.esc(inv.InvoiceNo)}</div>
                </div>
                <div class="balance-preview-col">
                  <div class="balance-preview-label">Cash/Bank + EWT Applied</div>
                  <div class="balance-preview-value num ${over ? 'is-danger' : 'is-credit'}">&minus;${kb.fmtPeso(applied)}</div>
                  <div class="balance-preview-sub">Cash/Bank ${kb.fmtPeso(amt)} + EWT ${kb.fmtPeso(ewt)}</div>
                </div>
                <div class="balance-preview-col is-highlight">
                  <div class="balance-preview-label">New Remaining Balance</div>
                  <div class="balance-preview-value num ${over ? 'is-danger' : newBal <= 0.01 ? 'is-credit' : ''}">
                    ${kb.fmtPeso(Math.max(0, newBal))}
                  </div>
                  <div class="balance-preview-sub">
                    ${over
                      ? `Exceeds balance by ${kb.fmtPeso(applied - rem)}`
                      : newBal <= 0.01
                        ? 'PAID IN FULL &#10003;'
                        : 'Partially Paid'}
                  </div>
                </div>
              </div>
              ${over ? `<div class="alert alert-danger mt-2" style="margin-bottom:0;font-size:12.5px;"><strong>Overpayment Blocked:</strong> Total Applied (${kb.fmtPeso(applied)}) cannot exceed Remaining Balance (${kb.fmtPeso(rem)}).</div>` : ''}
            `;
            saveBtn.disabled = over || applied <= 0;
          }

          modalEl.querySelector('#btn-pay-full').addEventListener('click', () => {
            const ewt = parseFloat(ewtInp.value) || 0;
            amtInp.value = Math.max(0, rem - ewt).toFixed(2);
            updatePreview();
          });
          modalEl.querySelector('#btn-pay-half').addEventListener('click', () => {
            amtInp.value = (rem / 2).toFixed(2);
            ewtInp.value = '0.00';
            updatePreview();
          });
          modalEl.querySelector('#btn-ewt-1').addEventListener('click', () => {
            const useEwt = Math.min(ewt1, rem);
            ewtInp.value = useEwt.toFixed(2);
            amtInp.value = Math.max(0, rem - useEwt).toFixed(2);
            updatePreview();
          });
          modalEl.querySelector('#btn-ewt-2').addEventListener('click', () => {
            const useEwt = Math.min(ewt2, rem);
            ewtInp.value = useEwt.toFixed(2);
            amtInp.value = Math.max(0, rem - useEwt).toFixed(2);
            updatePreview();
          });
          modalEl.querySelector('#btn-ewt-clear').addEventListener('click', () => {
            ewtInp.value = '0.00';
            amtInp.value = rem.toFixed(2);
            updatePreview();
          });

          amtInp.addEventListener('input', updatePreview);
          ewtInp.addEventListener('input', updatePreview);
          updatePreview();

          saveBtn.addEventListener('click', async () => {
            if (!form.reportValidity()) return;
            const fd = new FormData(form);
            const amountReceived = Number(fd.get('amountReceived')) || 0;
            const withholdingTax = Number(fd.get('withholdingTax')) || 0;
            if (amountReceived + withholdingTax <= 0) {
              kb.toast('Amount Received + EWT must be greater than 0.', 'warning');
              return;
            }
            saveBtn.disabled = true;
            try {
              await kb.api('POST', '/payments', {
                invoiceId: inv.InvoiceID,
                paymentDate: fd.get('paymentDate') || kb.todayISO(),
                amountReceived,
                withholdingTax,
                paymentMethod: fd.get('paymentMethod'),
                referenceNo: (fd.get('referenceNo') || '').trim() || null
              });
              kb.toast(`Payment of ${kb.fmtPeso(amountReceived + withholdingTax)} recorded for ${inv.InvoiceNo}.`, 'success');
              kb.closeModal();
              if (typeof kb.refreshNotifications === 'function') kb.refreshNotifications();
              await Promise.all([loadKpisFromAllInvoices(), renderActiveTab()]);
            } catch (err) {
              kb.toast(err.message, 'error');
              saveBtn.disabled = false;
            }
          });
        }
      });
    }

    async function renderInvoicesTab() {
      const statuses = [
        { value: 'Open', label: 'All Unpaid', tip: 'Shows Overdue, Partially Paid & Unpaid invoices (excludes fully Paid)' },
        { value: 'Overdue', label: 'Overdue', tip: 'Past due date with remaining balance > ₱0' },
        { value: 'Partially Paid', label: 'Partially Paid', tip: 'Partial payments or credits applied, balance still remaining' },
        { value: 'Unpaid', label: 'Unpaid', tip: 'Not yet past due with zero payments applied' },
        { value: 'Paid', label: 'Paid', tip: 'Fully settled invoices (₱0.00 remaining)' },
        { value: 'All', label: 'All Invoices', tip: 'Includes every invoice (Paid + Unpaid history)' }
      ];
      contentEl.innerHTML = `
        <div class="card">
          <div class="card-header">
            <div class="toolbar-group">
              <input type="text" id="rec-search" class="search-input" value="${kb.esc(state.q)}" placeholder="Search invoice no, customer..." />
              <div class="filter-pills" id="rec-status-pills">
                ${statuses.map((st) => `
                  <button class="pill-btn ${state.statusFilter === st.value ? 'active' : ''}" data-status="${st.value}" title="${kb.esc(st.tip)}">${st.label}</button>
                `).join('')}
              </div>
            </div>
            <div>
              ${isAccounting
                ? `<span class="badge badge-success">Accounting Settlement Enabled</span>`
                : `<span class="badge badge-info">View-Only Receivables (REQ092)</span>`}
            </div>
          </div>
          <div class="card-body no-pad">
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Invoice &amp; Customer</th>
                    <th>Due Date</th>
                    <th class="text-right">Total Billed</th>
                    <th class="text-right">Paid</th>
                    <th class="text-right">EWT</th>
                    <th class="text-right">Memos</th>
                    <th class="text-right">Remaining</th>
                    <th>Status</th>
                    <th class="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody id="rec-inv-tbody">
                  <tr><td colspan="9"><div class="loading-box"><div class="spinner"></div><span>Loading receivables ledger...</span></div></td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      const tbody = contentEl.querySelector('#rec-inv-tbody');
      const searchInp = contentEl.querySelector('#rec-search');
      const pillsWrap = contentEl.querySelector('#rec-status-pills');

      async function reloadRows() {
        tbody.innerHTML = `<tr><td colspan="9"><div class="loading-box" style="padding:24px;"><div class="spinner"></div><span>Refreshing receivables...</span></div></td></tr>`;
        try {
          await loadInvoicesData();
        } catch (err) {
          tbody.innerHTML = `<tr><td colspan="9" style="padding:20px;color:#DC2626;text-align:center;">${kb.esc(err.message)}</td></tr>`;
          return;
        }

        tbody.innerHTML = state.invoices.length ? state.invoices.map((inv) => {
          const rem = Math.max(0, Number(inv.RemainingBalance || 0));
          const credit = Number(inv.CreditMemoTotal || 0);
          const debit = Number(inv.DebitMemoTotal || 0);
          const netMemo = debit - credit;
          const invEwt = Number(inv.InvoiceWithholdingTax || 0);
          const payEwt = Number(inv.PaymentWithholdingTotal || 0);
          const totalEwt = Number(inv.WithholdingTotal ?? (invEwt + payEwt));
          return `
            <tr class="${inv.PaymentStatus === 'Overdue' ? 'row-flagged' : ''}">
              <td>
                <button type="button" class="btn-link num font-bold btn-rec-jump-inv" data-inv-id="${inv.InvoiceID}">${kb.esc(inv.InvoiceNo)}</button>
                <div class="text-xs text-muted">${kb.esc(inv.CustomerName)}${inv.DeliveryReceiptNo ? ` · DR ${kb.esc(inv.DeliveryReceiptNo)}` : ''}</div>
              </td>
              <td class="num">
                <div>${kb.fmtDate(inv.DueDate)}</div>
                ${Number(inv.DaysOverdue) > 0
                  ? `<span class="badge badge-danger" style="font-size:10px;padding:1px 6px;">${inv.DaysOverdue}d overdue</span>`
                  : `<span class="text-xs text-muted">${inv.DRDate ? 'DR ' + kb.fmtDate(inv.DRDate) : 'Issued ' + kb.fmtDate(inv.InvoiceDate)}</span>`}
              </td>
              <td class="num text-right">${kb.fmtPeso(inv.TotalAmount)}</td>
              <td class="num text-right text-success">${kb.fmtPeso(inv.PaidTotal || 0)}</td>
              <td class="num text-right">
                <div>${kb.fmtPeso(totalEwt)}</div>
                ${(invEwt > 0 || payEwt > 0) ? `<div class="text-xs text-muted">Inv ${kb.fmtPeso(invEwt)} + Pay ${kb.fmtPeso(payEwt)}</div>` : ''}
              </td>
              <td class="num text-right">
                ${netMemo === 0 ? '<span class="text-muted">₱0.00</span>'
                  : `<span style="color:${netMemo < 0 ? '#0F766E' : '#C86D1F'};">${netMemo > 0 ? '+' : ''}${kb.fmtPeso(netMemo)}</span>`}
              </td>
              <td class="num text-right font-bold" style="color:${rem > 0 ? '#1B365D' : '#0F766E'};">${kb.fmtPeso(rem)}</td>
              <td>${kb.statusBadge(inv.PaymentStatus)}</td>
              <td class="text-right">
                <div class="action-btns">
                  ${isAccounting && rem > 0 ? `
                    <button class="btn btn-sm btn-primary btn-record-pay" data-id="${inv.InvoiceID}">Record Payment</button>
                  ` : ''}
                  ${canSeeSoa ? `
                    <button class="btn btn-sm btn-secondary btn-jump-soa" data-cust="${inv.CustomerID}">SOA</button>
                  ` : ''}
                </div>
              </td>
            </tr>
          `;
        }).join('') : `<tr><td colspan="9"><div class="empty-state"><div class="empty-state-title">No invoices found</div><div class="empty-state-desc">Try switching the status filter above.</div></div></td></tr>`;
      }

      let tmr = null;
      searchInp.addEventListener('input', () => {
        clearTimeout(tmr);
        tmr = setTimeout(() => {
          state.q = searchInp.value;
          reloadRows();
        }, 240);
      });

      pillsWrap.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-status]');
        if (!btn) return;
        state.statusFilter = btn.dataset.status;
        pillsWrap.querySelectorAll('.pill-btn').forEach((b) => b.classList.toggle('active', b === btn));
        reloadRows();
      });

      tbody.addEventListener('click', (e) => {
        const invBtn = e.target.closest('.btn-rec-jump-inv');
        if (invBtn && invBtn.dataset.invId) {
          const invId = Number(invBtn.dataset.invId);
          if (kb.hasRole('Billing Clerk')) {
            kb.navigateTo('invoices', { openId: invId });
          } else {
            // Accounting / Admin quick invoice ledger preview modal
            const invObj = state.invoices.find((i) => Number(i.InvoiceID) === invId);
            kb.openModal({
              title: `Invoice Summary — ${invObj?.InvoiceNo || '#' + invId}`,
              size: 'md',
              bodyHtml: '<div class="loading-box"><div class="spinner"></div><span>Loading invoice ledger...</span></div>'
            });
            kb.api('GET', `/invoices/${invId}`).then((d) => {
              const iv = d.invoice || d;
              const lns = d.lines || [];
              const invEwt = Number(iv.InvoiceWithholdingTax || 0);
              const payEwt = Number(iv.PaymentWithholdingTotal || 0);
              kb.openModal({
                title: `Invoice Ledger — ${iv.InvoiceNo}`,
                subtitle: `${iv.CustomerName}${iv.DeliveryReceiptNo ? ' · DR ' + iv.DeliveryReceiptNo : ''} · Due ${kb.fmtDate(iv.DueDate)}`,
                size: 'lg',
                bodyHtml: `
                  <div class="balance-preview-box" style="margin-top:0;">
                    <div class="balance-preview-col">
                      <div class="balance-preview-label">Invoice Total (${Number(iv.VATRate) === 0 ? 'VAT-Exempt' : '12% VAT-Inc'})</div>
                      <div class="balance-preview-value num">${kb.fmtPeso(iv.TotalAmount)}</div>
                      <div class="balance-preview-sub">Vatable ${kb.fmtPeso(iv.Subtotal)} · VAT ${kb.fmtPeso(iv.VATAmount)}</div>
                    </div>
                    <div class="balance-preview-col">
                      <div class="balance-preview-label">Paid + EWT Applied</div>
                      <div class="balance-preview-value num is-credit">${kb.fmtPeso(Number(iv.PaidTotal || 0) + Number(iv.WithholdingTotal || 0))}</div>
                      <div class="balance-preview-sub">Paid ${kb.fmtPeso(iv.PaidTotal || 0)} · Inv EWT ${kb.fmtPeso(invEwt)} · Pay EWT ${kb.fmtPeso(payEwt)}</div>
                    </div>
                    <div class="balance-preview-col is-highlight">
                      <div class="balance-preview-label">Remaining Balance</div>
                      <div class="balance-preview-value num">${kb.fmtPeso(Math.max(0, Number(iv.RemainingBalance || 0)))}</div>
                      <div class="balance-preview-sub">${kb.esc(iv.PaymentStatus)}</div>
                    </div>
                  </div>
                  <div class="table-wrap">
                    <table class="data-table">
                      <thead><tr><th>Steel Item</th><th>Unit</th><th class="text-right">Qty</th><th class="text-right">Unit Price</th><th class="text-right">Line Total</th></tr></thead>
                      <tbody>
                        ${lns.map((ln) => `
                          <tr>
                            <td><strong>${kb.esc(ln.ItemCode)}</strong> — ${kb.esc(ln.ItemName)}</td>
                            <td>${kb.unitBadge(ln)}</td>
                            <td class="num text-right">${kb.fmtQty(ln.Quantity ?? ln.QuantityKg, ln)}</td>
                            <td class="num text-right">${kb.fmtUnitPrice(ln.UnitPrice ?? ln.PricePerKg, ln)}</td>
                            <td class="num text-right font-semibold">${kb.fmtPeso(ln.LineTotal)}</td>
                          </tr>
                        `).join('')}
                      </tbody>
                    </table>
                  </div>
                `,
                footerHtml: `
                  ${isAccounting && Number(iv.RemainingBalance || 0) > 0 ? `<button class="btn btn-primary" id="btn-quick-inv-pay">Record Payment</button>` : ''}
                  <button class="btn btn-secondary" onclick="window.KiloBill.closeModal()">Close</button>
                `,
                onMount: (mEl) => {
                  const pBtn = mEl.querySelector('#btn-quick-inv-pay');
                  if (pBtn) pBtn.addEventListener('click', () => openRecordPaymentModal(iv));
                }
              });
            }).catch((err) => {
              kb.closeModal();
              kb.toast(err.message, 'error');
            });
          }
          return;
        }
        const payBtn = e.target.closest('.btn-record-pay');
        if (payBtn) {
          const inv = state.invoices.find((i) => Number(i.InvoiceID) === Number(payBtn.dataset.id));
          if (inv) openRecordPaymentModal(inv);
          return;
        }
        const soaBtn = e.target.closest('.btn-jump-soa');
        if (soaBtn) {
          state.selectedCustomerId = Number(soaBtn.dataset.cust);
          state.tab = 'soa';
          updateTabButtons();
          renderActiveTab();
        }
      });

      await reloadRows();
    }

    async function renderAgingTab() {
      contentEl.innerHTML = `<div class="loading-box"><div class="spinner"></div><span>Building Receivables Aging Report &amp; graphs...</span></div>`;
      try {
        const res = await kb.api('GET', '/receivables/aging');
        state.agingData = res;
      } catch (err) {
        contentEl.innerHTML = `<div class="alert alert-danger">${kb.esc(err.message)}</div>`;
        return;
      }

      const rawRows = state.agingData.invoices || state.agingData.rows || (Array.isArray(state.agingData) ? state.agingData : []);

      // Build clean per-customer aggregation
      const custMap = new Map();
      rawRows.forEach((r) => {
        const cid = r.CustomerID;
        if (!custMap.has(cid)) {
          custMap.set(cid, {
            CustomerID: cid,
            CustomerCode: r.CustomerCode || '',
            CustomerName: r.CustomerName || 'Unknown',
            CreditTermDays: Number(r.CreditTermDays || 0),
            CreditLimit: (r.CreditLimit !== null && r.CreditLimit !== undefined && r.CreditLimit !== '') ? Number(r.CreditLimit) : null,
            CurrentBucket: 0,
            Bucket1To30: 0,
            Bucket31To60: 0,
            Bucket61To90: 0,
            BucketOver90: 0,
            TotalOpen: 0,
            InvoiceCount: 0
          });
        }
        const c = custMap.get(cid);
        c.CurrentBucket += Number(r.CurrentBucket || 0);
        c.Bucket1To30 += Number(r.Bucket1To30 || 0);
        c.Bucket31To60 += Number(r.Bucket31To60 || 0);
        c.Bucket61To90 += Number(r.Bucket61To90 || 0);
        c.BucketOver90 += Number(r.BucketOver90 || 0);
        c.TotalOpen += Number(r.RemainingBalance || 0);
        c.InvoiceCount += 1;
      });

      const customerRows = Array.from(custMap.values()).sort((a, b) => b.TotalOpen - a.TotalOpen);
      const totals = customerRows.reduce((acc, c) => {
        acc.CurrentBucket += c.CurrentBucket;
        acc.Bucket1To30 += c.Bucket1To30;
        acc.Bucket31To60 += c.Bucket31To60;
        acc.Bucket61To90 += c.Bucket61To90;
        acc.BucketOver90 += c.BucketOver90;
        acc.TotalOpen += c.TotalOpen;
        return acc;
      }, { CurrentBucket: 0, Bucket1To30: 0, Bucket31To60: 0, Bucket61To90: 0, BucketOver90: 0, TotalOpen: 0 });

      contentEl.innerHTML = `
        <div class="charts-grid">
          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Receivables Aging Buckets</div>
                <div class="card-subtitle">Open balances distributed by days past due</div>
              </div>
            </div>
            <div class="card-body">
              <div id="aging-donut-chart"></div>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Top Customer Receivables vs. Credit Limit</div>
                <div class="card-subtitle">Dashed copper marker indicates customer credit limit</div>
              </div>
            </div>
            <div class="card-body">
              <div id="aging-customers-bar"></div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div class="toolbar-group">
              <div class="card-title">5-Bucket Aging Schedule</div>
              <div class="filter-pills" id="aging-mode-pills">
                <button class="pill-btn ${state.agingViewMode === 'customers' ? 'active' : ''}" data-mode="customers">By Customer (${customerRows.length})</button>
                <button class="pill-btn ${state.agingViewMode === 'invoices' ? 'active' : ''}" data-mode="invoices">By Invoice (${rawRows.length})</button>
              </div>
            </div>
            <div class="toolbar-group">
              <button class="btn btn-sm btn-secondary" id="btn-export-aging-csv">Export CSV</button>
              <button class="btn btn-sm btn-primary" id="btn-print-aging">Print Aging Report</button>
            </div>
          </div>
          <div class="card-body no-pad" id="aging-table-wrap"></div>
        </div>
      `;

      // Render both graphs via window.KiloCharts with non-clipping heights
      const kc = KC();
      if (kc) {
        kc.renderDonutChart(contentEl.querySelector('#aging-donut-chart'), {
          items: [
            { label: 'Current', value: totals.CurrentBucket, color: BUCKET_COLORS['Current'] },
            { label: '1–30 Days', value: totals.Bucket1To30, color: BUCKET_COLORS['1-30 Days'] },
            { label: '31–60 Days', value: totals.Bucket31To60, color: BUCKET_COLORS['31-60 Days'] },
            { label: '61–90 Days', value: totals.Bucket61To90, color: BUCKET_COLORS['61-90 Days'] },
            { label: 'Over 90 Days', value: totals.BucketOver90, color: BUCKET_COLORS['Over 90 Days'] }
          ],
          centerLabel: 'Open A/R',
          valuePrefix: '₱',
          size: 186
        });

        const topCust = customerRows.slice(0, 8);
        kc.renderBarChart(contentEl.querySelector('#aging-customers-bar'), {
          items: topCust.map((c) => ({
            label: c.CustomerName,
            sublabel: c.CreditLimit === null ? `${c.CustomerCode} · No Fixed Limit` : c.CustomerCode,
            value: c.TotalOpen,
            threshold: (c.CreditLimit !== null && c.CreditLimit > 0) ? c.CreditLimit : null,
            color: (c.CreditLimit !== null && c.CreditLimit > 0 && c.TotalOpen > c.CreditLimit) ? '#DC2626' : '#1B365D'
          })),
          valuePrefix: '₱',
          horizontal: true,
          height: Math.max(220, topCust.length * 40)
        });
      }

      const tableWrap = contentEl.querySelector('#aging-table-wrap');
      function renderAgingTable() {
        if (state.agingViewMode === 'customers') {
          tableWrap.innerHTML = `
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Terms</th>
                    <th class="text-right">Current</th>
                    <th class="text-right">1–30 Days</th>
                    <th class="text-right">31–60 Days</th>
                    <th class="text-right">61–90 Days</th>
                    <th class="text-right">Over 90 Days</th>
                    <th class="text-right">Total Open</th>
                    ${canSeeSoa ? '<th class="text-right">SOA</th>' : ''}
                  </tr>
                </thead>
                <tbody>
                  ${customerRows.length ? customerRows.map((c) => `
                    <tr>
                      <td>
                        <div class="font-semibold text-navy">${kb.esc(c.CustomerName)}</div>
                        <div class="text-xs text-muted num">${kb.esc(c.CustomerCode)} &bull; ${c.InvoiceCount} open invoice(s)</div>
                      </td>
                      <td><span class="badge badge-neutral">${c.CreditTermDays === 0 ? 'Cash' : `${c.CreditTermDays}d`}</span></td>
                      <td class="num text-right">${kb.fmtPeso(c.CurrentBucket)}</td>
                      <td class="num text-right">${kb.fmtPeso(c.Bucket1To30)}</td>
                      <td class="num text-right" style="color:${c.Bucket31To60 > 0 ? '#B45309' : ''};">${kb.fmtPeso(c.Bucket31To60)}</td>
                      <td class="num text-right" style="color:${c.Bucket61To90 > 0 ? '#C86D1F' : ''};">${kb.fmtPeso(c.Bucket61To90)}</td>
                      <td class="num text-right font-semibold" style="color:${c.BucketOver90 > 0 ? '#DC2626' : ''};">${kb.fmtPeso(c.BucketOver90)}</td>
                      <td class="num text-right font-bold text-navy">${kb.fmtPeso(c.TotalOpen)}</td>
                      ${canSeeSoa ? `<td class="text-right"><div class="action-btns"><button class="btn btn-xs btn-secondary btn-aging-soa" data-cust="${c.CustomerID}">View SOA</button></div></td>` : ''}
                    </tr>
                  `).join('') : `<tr><td colspan="${canSeeSoa ? 9 : 8}"><div class="empty-state">No open receivables.</div></td></tr>`}
                </tbody>
                ${customerRows.length ? `
                  <tfoot>
                    <tr>
                      <td colspan="2">GRAND TOTAL</td>
                      <td class="num text-right">${kb.fmtPeso(totals.CurrentBucket)}</td>
                      <td class="num text-right">${kb.fmtPeso(totals.Bucket1To30)}</td>
                      <td class="num text-right">${kb.fmtPeso(totals.Bucket31To60)}</td>
                      <td class="num text-right">${kb.fmtPeso(totals.Bucket61To90)}</td>
                      <td class="num text-right">${kb.fmtPeso(totals.BucketOver90)}</td>
                      <td class="num text-right">${kb.fmtPeso(totals.TotalOpen)}</td>
                      ${canSeeSoa ? '<td></td>' : ''}
                    </tr>
                  </tfoot>
                ` : ''}
              </table>
            </div>
          `;
        } else {
          tableWrap.innerHTML = `
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Invoice No</th>
                    <th>Customer</th>
                    <th>Invoice Date</th>
                    <th>Due Date</th>
                    <th class="text-right">Days Overdue</th>
                    <th>Aging Bucket</th>
                    <th class="text-right">Open Balance</th>
                  </tr>
                </thead>
                <tbody>
                  ${rawRows.length ? rawRows.map((r) => `
                    <tr class="${Number(r.DaysOverdue) > 60 ? 'row-flagged' : ''}">
                      <td class="num font-bold text-navy">${kb.esc(r.InvoiceNo)}</td>
                      <td>${kb.esc(r.CustomerName)}</td>
                      <td class="num">${kb.fmtDate(r.InvoiceDate)}</td>
                      <td class="num">${kb.fmtDate(r.DueDate)}</td>
                      <td class="num text-right font-semibold" style="color:${Number(r.DaysOverdue) > 0 ? '#DC2626' : '#0F766E'};">${Number(r.DaysOverdue || 0)}</td>
                      <td><span class="badge ${Number(r.DaysOverdue) > 60 ? 'badge-danger' : Number(r.DaysOverdue) > 0 ? 'badge-warning' : 'badge-success'}">${kb.esc(r.AgingBucket)}</span></td>
                      <td class="num text-right font-bold">${kb.fmtPeso(r.RemainingBalance)}</td>
                    </tr>
                  `).join('') : '<tr><td colspan="7"><div class="empty-state">No open receivables.</div></td></tr>'}
                </tbody>
              </table>
            </div>
          `;
        }
      }

      renderAgingTable();

      contentEl.querySelector('#aging-mode-pills').addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-mode]');
        if (!btn) return;
        state.agingViewMode = btn.dataset.mode;
        contentEl.querySelectorAll('#aging-mode-pills .pill-btn').forEach((b) => b.classList.toggle('active', b === btn));
        renderAgingTable();
      });

      tableWrap.addEventListener('click', (e) => {
        const btn = e.target.closest('.btn-aging-soa');
        if (btn) {
          state.selectedCustomerId = Number(btn.dataset.cust);
          state.tab = 'soa';
          updateTabButtons();
          renderActiveTab();
        }
      });

      contentEl.querySelector('#btn-print-aging').addEventListener('click', () => {
        kb.printHtml('KiloBill Receivables Aging Report', buildPrintableAgingHtml(customerRows, totals), 'a4');
      });

      contentEl.querySelector('#btn-export-aging-csv').addEventListener('click', () => {
        kb.downloadCsv(
          `KiloBill_Receivables_Aging_${kb.todayISO()}.csv`,
          ['CustomerCode', 'CustomerName', 'CreditTermDays', 'Current', '1-30 Days', '31-60 Days', '61-90 Days', 'Over 90 Days', 'Total Open'],
          customerRows.map((c) => [
            c.CustomerCode, c.CustomerName, c.CreditTermDays,
            c.CurrentBucket.toFixed(2), c.Bucket1To30.toFixed(2), c.Bucket31To60.toFixed(2),
            c.Bucket61To90.toFixed(2), c.BucketOver90.toFixed(2), c.TotalOpen.toFixed(2)
          ])
        );
        kb.toast('Receivables Aging CSV exported (Excel UTF-8 BOM ready).', 'success');
      });
    }

    async function renderSoaTab() {
      contentEl.innerHTML = `<div class="loading-box"><div class="spinner"></div><span>Loading customer list for Statement of Account...</span></div>`;
      try {
        if (!state.customers.length) {
          const cRes = await kb.api('GET', '/customers?active=all');
          state.customers = Array.isArray(cRes) ? cRes : (cRes.customers || cRes.data || []);
        }
        if (!state.selectedCustomerId && state.customers.length) {
          const withBal = state.customers.find((c) => Number(c.CurrentUnpaidBalance || 0) > 0);
          state.selectedCustomerId = (withBal || state.customers[0]).CustomerID;
        }
      } catch (err) {
        contentEl.innerHTML = `<div class="alert alert-danger">${kb.esc(err.message)}</div>`;
        return;
      }

      contentEl.innerHTML = `
        <div class="card">
          <div class="card-header">
            <div class="toolbar-group">
              <label for="soa-cust-select" class="font-semibold text-navy">Select Customer:</label>
              <select id="soa-cust-select" class="form-control" style="min-width:300px;width:auto;">
                ${state.customers.map((c) => `
                  <option value="${c.CustomerID}" ${Number(c.CustomerID) === Number(state.selectedCustomerId) ? 'selected' : ''}>
                    ${kb.esc(c.CustomerCode)} — ${kb.esc(c.CustomerName)} (${kb.fmtPeso(c.CurrentUnpaidBalance || 0)} open)
                  </option>
                `).join('')}
              </select>
            </div>
            <div class="toolbar-group">
              <button class="btn btn-primary" id="btn-print-soa" disabled>Print / Export PDF</button>
            </div>
          </div>
          <div class="card-body" id="soa-preview-wrap">
            <div class="loading-box"><div class="spinner"></div><span>Generating Statement of Account...</span></div>
          </div>
        </div>
      `;

      const sel = contentEl.querySelector('#soa-cust-select');
      const previewWrap = contentEl.querySelector('#soa-preview-wrap');
      const printBtn = contentEl.querySelector('#btn-print-soa');

      async function loadSoa(custId) {
        if (!custId) {
          previewWrap.innerHTML = `<div class="empty-state">Select a customer to generate a Statement of Account.</div>`;
          printBtn.disabled = true;
          return;
        }
        previewWrap.innerHTML = `<div class="loading-box"><div class="spinner"></div><span>Loading Statement of Account...</span></div>`;
        printBtn.disabled = true;
        try {
          const soa = await kb.api('GET', `/receivables/soa/${custId}`);
          state.soaData = soa;
          const html = buildPrintableSoaHtml(soa);
          previewWrap.innerHTML = `<div style="border:1px solid var(--border-strong);border-radius:8px;overflow:hidden;background:#FFFFFF;">${html}</div>`;
          printBtn.disabled = false;
          printBtn.onclick = () => {
            const name = soa.customer?.CustomerCode || custId;
            kb.printHtml(`Statement of Account - ${name}`, html, 'a4');
          };
        } catch (err) {
          previewWrap.innerHTML = `<div class="alert alert-danger">${kb.esc(err.message)}</div>`;
        }
      }

      sel.addEventListener('change', () => {
        state.selectedCustomerId = Number(sel.value);
        loadSoa(state.selectedCustomerId);
      });

      await loadSoa(state.selectedCustomerId);
    }

    function updateTabButtons() {
      tabsEl.querySelectorAll('.tab-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.tab === state.tab);
      });
    }

    async function renderActiveTab() {
      if (state.tab === 'invoices') await renderInvoicesTab();
      else if (state.tab === 'aging') await renderAgingTab();
      else if (state.tab === 'soa' && canSeeSoa) await renderSoaTab();
    }

    tabsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.tab-btn');
      if (!btn) return;
      state.tab = btn.dataset.tab;
      updateTabButtons();
      renderActiveTab();
    });

    loadKpisFromAllInvoices();
    renderActiveTab();
  }

  window.KiloBill.registerScreen('receivables', renderReceivablesScreen);
})();

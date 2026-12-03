/* ============================================================================
   KiloBill — Screen 10: Point of Sale (POS) & Official Receipt Printing
   File: public/js/screens/pos.js
   Registers: 'pos'
   Features: 2-column POS counter, Manual + Optional Web Serial API Digital
             Scale (REQ045/REQ075) + Simulate Scale Read demo button, Auto VAT
             switch, Credit Limit warning, Cash Change / Check / Bank / Credit
             auto-invoice, FIFO atomic stock deduction, Printable Receipt.
   ============================================================================ */
(function () {
  'use strict';

  const KB = () => window.KiloBill;

  function formatSpecs(it) {
    const parts = [];
    if (it.OuterDiameterMm != null) parts.push(`OD ${Number(it.OuterDiameterMm)}mm`);
    if (it.WallThicknessMm != null) parts.push(`W ${Number(it.WallThicknessMm)}mm`);
    if (it.LengthM != null) parts.push(`L ${Number(it.LengthM)}m`);
    return parts.length ? parts.join(' × ') : 'Standard';
  }

  function buildOfficialReceiptHtml(detail) {
    const kb = KB();
    const sale = detail.sale || detail;
    const items = detail.items || sale.items || [];
    const createdInv = detail.createdInvoice
      || detail.linkedInvoice
      || (sale.LinkedInvoiceNo ? { InvoiceNo: sale.LinkedInvoiceNo, DueDate: sale.LinkedInvoiceDueDate } : null)
      || (sale.InvoiceNo ? { InvoiceNo: sale.InvoiceNo, DueDate: sale.DueDate } : null);
    const custTin = sale.CustomerTIN || sale.TIN || '';
    const vatRate = Number(sale.VATRate ?? 12);
    const isExempt = vatRate === 0;
    const totalKg = items.reduce((s, i) => s + Number(i.WeightKg || 0), 0);

    return `
      <div class="pos-receipt-doc" style="font-family:'Cascadia Code','Consolas',monospace,sans-serif;color:#0F172A;max-width:360px;margin:0 auto;padding:16px;background:#FFF;">
        <div style="text-align:center;border-bottom:2px dashed #334155;padding-bottom:10px;margin-bottom:10px;">
          <div style="font-size:15px;font-weight:800;color:#1B365D;font-family:var(--font-sans);">MAYER STEEL PIPE CORP.</div>
          <div style="font-size:11px;color:#475569;">Valenzuela City, Metro Manila, PH</div>
          <div style="font-size:10.5px;color:#64748B;">VAT Reg. TIN: 000-418-290-000</div>
          <div style="margin-top:6px;font-size:13px;font-weight:800;letter-spacing:1px;">OFFICIAL RECEIPT</div>
          <div style="font-size:14px;font-weight:700;color:#C86D1F;">${kb.esc(sale.ReceiptNo)}</div>
        </div>

        <div style="font-size:11.5px;margin-bottom:10px;line-height:1.5;">
          <div><strong>Date:</strong> ${kb.fmtDateTime(sale.SaleDate)}</div>
          <div><strong>Cashier:</strong> ${kb.esc(sale.ProcessedByName || kb.getUser()?.fullName || 'Billing Clerk')}</div>
          <div><strong>Customer:</strong> ${kb.esc(sale.CustomerName || 'Walk-in Cash Customer')}</div>
          ${sale.CustomerCode && sale.CustomerCode !== 'WALK-IN' ? `<div><strong>Code / TIN:</strong> ${kb.esc(sale.CustomerCode)}${custTin ? ' / ' + kb.esc(custTin) : ''}</div>` : ''}
          <div><strong>Payment:</strong> ${kb.esc(sale.PaymentMethod)}${sale.PaymentReference ? ' (' + kb.esc(sale.PaymentReference) + ')' : ''}</div>
          ${createdInv?.InvoiceNo ? `<div style="color:#1B365D;font-weight:700;"><strong>Credit Invoice:</strong> ${kb.esc(createdInv.InvoiceNo)}${createdInv.DueDate ? ' (Due ' + kb.fmtDate(createdInv.DueDate) + ')' : ''}</div>` : ''}
        </div>

        <table style="width:100%;border-collapse:collapse;font-size:11px;border-top:1px dashed #334155;border-bottom:1px dashed #334155;margin-bottom:10px;">
          <thead>
            <tr>
              <th style="text-align:left;padding:5px 2px;">Item</th>
              <th style="text-align:right;padding:5px 2px;">Kg</th>
              <th style="text-align:right;padding:5px 2px;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${items.map((it) => `
              <tr>
                <td style="padding:4px 2px;">
                  <div style="font-weight:700;">${kb.esc(it.ItemCode || '')} ${kb.esc(it.ItemName || '')}</div>
                  <div style="font-size:10px;color:#64748B;">@ ${kb.fmtPeso(it.PricePerKg)}/kg${it.BatchNo ? ' · ' + kb.esc(it.BatchNo) : ''}</div>
                </td>
                <td style="text-align:right;padding:4px 2px;vertical-align:top;">${kb.fmtNum(it.WeightKg, 3)}</td>
                <td style="text-align:right;padding:4px 2px;vertical-align:top;font-weight:700;">${kb.fmtPeso(it.LineTotal)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div style="font-size:11.5px;line-height:1.6;">
          <div style="display:flex;justify-content:space-between;">
            <span>Total Weight:</span><span>${kb.fmtKg(totalKg)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;">
            <span>${isExempt ? 'VAT-Exempt Sales:' : 'VATable Sales:'}</span><span>${kb.fmtPeso(sale.Subtotal)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;">
            <span>BIR VAT (${vatRate.toFixed(0)}%):</span><span>${kb.fmtPeso(sale.VATAmount)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:15px;font-weight:800;border-top:2px solid #1B365D;margin-top:6px;padding-top:6px;color:#1B365D;">
            <span>TOTAL:</span><span>${kb.fmtPeso(sale.TotalAmount)}</span>
          </div>
          ${sale.PaymentMethod === 'Cash' && sale.AmountTendered != null ? `
            <div style="display:flex;justify-content:space-between;margin-top:4px;">
              <span>Cash Tendered:</span><span>${kb.fmtPeso(sale.AmountTendered)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;font-weight:700;color:#0F766E;">
              <span>Change:</span><span>${kb.fmtPeso(sale.ChangeAmount || 0)}</span>
            </div>
          ` : ''}
        </div>

        <div style="text-align:center;margin-top:14px;padding-top:10px;border-top:1px dashed #334155;font-size:10px;color:#64748B;">
          <div>FIFO Stock Deducted Automatically · KiloBill POS</div>
          <div>Thank you for your business with Mayer Steel Pipe Corp.!</div>
        </div>
      </div>
    `;
  }

  function renderPosScreen(container, params) {
    const kb = KB();
    const isBilling = kb.hasRole('Billing Clerk');

    const state = {
      tab: (params?.openId || !isBilling) ? 'history' : 'counter',
      catalog: [],
      customers: [],
      sales: [],
      cart: [],
      selectedItemId: null,
      customerId: '',
      paymentMethod: 'Cash',
      paymentReference: '',
      amountTendered: '',
      scalePort: null,
      scaleReader: null,
      scaleReading: false
    };

    container.innerHTML = `
      <div class="screen-section" id="pos-screen">
        <div class="tabs" id="pos-tabs">
          ${isBilling ? `<button class="tab-btn ${state.tab === 'counter' ? 'active' : ''}" data-tab="counter">POS Counter &amp; Scale</button>` : ''}
          <button class="tab-btn ${state.tab === 'history' ? 'active' : ''}" data-tab="history">Recent POS Sales &amp; Reprint Receipt</button>
        </div>
        <div id="pos-body">
          <div class="loading-box"><div class="spinner"></div><span>Loading Point of Sale...</span></div>
        </div>
      </div>
    `;

    const tabsEl = container.querySelector('#pos-tabs');
    const bodyEl = container.querySelector('#pos-body');

    async function disconnectScale() {
      state.scaleReading = false;
      try {
        if (state.scaleReader) {
          await state.scaleReader.cancel();
          state.scaleReader.releaseLock();
        }
      } catch (_) { /* ignore */ }
      try {
        if (state.scalePort) await state.scalePort.close();
      } catch (_) { /* ignore */ }
      state.scaleReader = null;
      state.scalePort = null;
    }

    async function loadData() {
      const reqs = [
        kb.api('GET', '/prices/current'),
        kb.api('GET', '/customers?active=1'),
        kb.api('GET', '/pos/sales')
      ];
      const [priceRes, custRes, salesRes] = await Promise.all(reqs);
      state.catalog = Array.isArray(priceRes) ? priceRes : (priceRes.prices || priceRes.items || priceRes.data || []);
      state.customers = Array.isArray(custRes) ? custRes : (custRes.customers || custRes.data || []);
      state.sales = Array.isArray(salesRes) ? salesRes : (salesRes.sales || salesRes.data || []);
      if (!state.selectedItemId && state.catalog.length) {
        const inStock = state.catalog.find((i) => Number(i.StockKg || 0) > 0);
        state.selectedItemId = (inStock || state.catalog[0]).ItemID;
      }
    }

    async function openReceiptModal(saleId, preloadedDetail = null) {
      let detail = preloadedDetail;
      if (!detail) {
        kb.openModal({
          title: 'POS Official Receipt',
          size: 'md',
          bodyHtml: '<div class="loading-box"><div class="spinner"></div><span>Loading receipt...</span></div>'
        });
        try {
          detail = await kb.api('GET', `/pos/sales/${saleId}`);
        } catch (err) {
          kb.closeModal();
          kb.toast(err.message, 'error');
          return;
        }
      }

      const sale = detail.sale || detail;
      const createdInv = detail.createdInvoice
        || detail.linkedInvoice
        || (sale.LinkedInvoiceNo ? { InvoiceID: sale.LinkedInvoiceID, InvoiceNo: sale.LinkedInvoiceNo, DueDate: sale.LinkedInvoiceDueDate } : null)
        || (sale.InvoiceID ? { InvoiceID: sale.InvoiceID, InvoiceNo: sale.InvoiceNo, DueDate: sale.DueDate } : null);
      const receiptHtml = buildOfficialReceiptHtml(detail);

      kb.openModal({
        title: `Official Receipt — ${sale.ReceiptNo}`,
        size: 'md',
        bodyHtml: `
          ${createdInv?.InvoiceNo ? `
            <div class="alert alert-info" style="font-size:12.5px;">
              <strong>Credit POS Auto-Invoice Created (REQ049):</strong>
              Immutable invoice <strong class="num">${kb.esc(createdInv.InvoiceNo)}</strong> has been automatically linked to this Credit sale.
            </div>
          ` : ''}
          <div style="border:1px solid var(--border-strong);border-radius:10px;padding:12px;background:#F8FAFC;">
            ${receiptHtml}
          </div>
        `,
        footerHtml: `
          <button class="btn btn-primary" id="btn-print-pos-receipt">Print Thermal Receipt</button>
          <button class="btn btn-secondary" id="btn-print-pos-a4">Print A4 Copy</button>
          <button class="btn btn-outline" onclick="window.KiloBill.closeModal()">Close</button>
        `,
        onMount: (modalEl) => {
          modalEl.querySelector('#btn-print-pos-receipt').addEventListener('click', () => {
            kb.printHtml(`Receipt ${sale.ReceiptNo}`, receiptHtml, 'receipt');
          });
          modalEl.querySelector('#btn-print-pos-a4').addEventListener('click', () => {
            kb.printHtml(`Receipt ${sale.ReceiptNo}`, receiptHtml, 'a4');
          });
        }
      });
    }

    function getCartTotals() {
      const cust = state.customers.find((c) => Number(c.CustomerID) === Number(state.customerId)) || null;
      const subtotal = state.cart.reduce((s, c) => s + Math.round(Number(c.weightKg) * Number(c.pricePerKg) * 100) / 100, 0);
      const vatRate = cust?.IsVATExempt ? 0 : 12;
      const vatAmount = Math.round(subtotal * vatRate) / 100;
      const totalAmount = Math.round((subtotal + vatAmount) * 100) / 100;
      const totalKg = state.cart.reduce((s, c) => s + Number(c.weightKg || 0), 0);
      return { cust, subtotal, vatRate, vatAmount, totalAmount, totalKg };
    }

    function renderCounterTab() {
      const selectedItem = state.catalog.find((i) => Number(i.ItemID) === Number(state.selectedItemId)) || state.catalog[0] || null;
      const serialSupported = typeof navigator !== 'undefined' && 'serial' in navigator;
      const { cust, subtotal, vatRate, vatAmount, totalAmount, totalKg } = getCartTotals();

      const cashTendered = parseFloat(state.amountTendered);
      const hasTender = !Number.isNaN(cashTendered) && state.amountTendered !== '';
      const changeAmt = hasTender ? Math.round((cashTendered - totalAmount) * 100) / 100 : 0;
      const creditExceeds = state.paymentMethod === 'Credit' && cust && Number(cust.CreditLimit) > 0
        && (Number(cust.CurrentUnpaidBalance || 0) + totalAmount) > Number(cust.CreditLimit);

      bodyEl.innerHTML = `
        <div class="pos-layout">
          <!-- LEFT COLUMN: Item Picker, Scale & Cart -->
          <div>
            <div class="card">
              <div class="card-header">
                <div>
                  <div class="card-title">1. Select Steel Item &amp; Capture Weight</div>
                  <div class="card-subtitle">Active approved per-kg pricing &bull; FIFO stock deduction upon checkout</div>
                </div>
                <div class="toolbar-group">
                  <button type="button" class="btn btn-sm ${state.scaleReading ? 'btn-success' : 'btn-outline'}" id="btn-pos-serial">
                    ${state.scaleReading ? 'USB Scale Connected (Disconnect)' : 'Connect USB Scale (Web Serial)'}
                  </button>
                  <button type="button" class="btn btn-sm btn-secondary" id="btn-pos-sim-scale" title="Simulate a live digital scale reading for demo">
                    Simulate Scale Read
                  </button>
                </div>
              </div>
              <div class="card-body">
                ${!serialSupported ? `
                  <div class="alert alert-info" style="font-size:12px;padding:8px 12px;margin-bottom:12px;">
                    Web Serial API requires Chromium (Chrome/Edge) on localhost or HTTPS. Manual kg entry &amp; Simulate Scale Read work on all browsers (REQ075).
                  </div>
                ` : ''}

                <div class="form-grid-2" style="align-items:end;">
                  <div class="form-group">
                    <label>Steel Item (Catalog)</label>
                    <select id="pos-item-sel" class="form-control">
                      ${state.catalog.map((it) => `
                        <option value="${it.ItemID}" ${Number(it.ItemID) === Number(selectedItem?.ItemID) ? 'selected' : ''}>
                          ${kb.esc(it.ItemCode)} — ${kb.esc(it.ItemName)} (${kb.fmtKg(it.StockKg)} avail)
                        </option>
                      `).join('')}
                    </select>
                  </div>

                  <div class="form-group">
                    <label>Weight (kg — 3 decimal places)</label>
                    <div class="flex gap-1">
                      <input type="number" id="pos-weight-inp" class="form-control num" step="0.001" min="0.001"
                        placeholder="0.000" style="font-size:16px;font-weight:700;text-align:right;" />
                      <button type="button" class="btn btn-primary" id="btn-pos-add-cart">+ Add</button>
                    </div>
                  </div>
                </div>

                ${selectedItem ? `
                  <div style="margin-top:12px;padding:10px 14px;background:var(--surface-alt);border:1px solid var(--border);border-radius:8px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;font-size:12.5px;">
                    <div>
                      <span class="text-muted">Specs:</span> <strong>${kb.esc(formatSpecs(selectedItem))}</strong>
                    </div>
                    <div>
                      <span class="text-muted">Approved Rate:</span> <strong class="num text-navy">${kb.fmtPeso(selectedItem.PricePerKg)}/kg</strong>
                    </div>
                    <div>
                      <span class="text-muted">Available FIFO Stock:</span>
                      <strong class="num" style="color:${Number(selectedItem.StockKg) <= Number(selectedItem.ReorderLevelKg) ? '#DC2626' : '#0F766E'};">
                        ${kb.fmtKg(selectedItem.StockKg)}
                      </strong>
                    </div>
                    <div id="pos-live-line-preview" class="num font-bold text-copper"></div>
                  </div>
                ` : ''}
              </div>
            </div>

            <div class="card">
              <div class="card-header">
                <div class="card-title">2. Counter Cart (${state.cart.length} item${state.cart.length === 1 ? '' : 's'} &bull; <span class="num">${kb.fmtKg(totalKg)}</span>)</div>
                ${state.cart.length ? `<button type="button" class="btn btn-xs btn-danger-outline" id="btn-pos-clear-cart">Clear Cart</button>` : ''}
              </div>
              <div class="card-body no-pad">
                <div class="table-wrap">
                  <table class="data-table">
                    <thead>
                      <tr>
                        <th>Steel Item</th>
                        <th class="text-right" style="width:130px;">Weight (kg)</th>
                        <th class="text-right">Rate/kg</th>
                        <th class="text-right">Line Total</th>
                        <th style="width:44px;"></th>
                      </tr>
                    </thead>
                    <tbody id="pos-cart-tbody">
                      ${state.cart.length ? state.cart.map((c, idx) => {
                        const lineTotal = Math.round(Number(c.weightKg) * Number(c.pricePerKg) * 100) / 100;
                        return `
                          <tr>
                            <td>
                              <div class="font-semibold text-navy">${kb.esc(c.itemCode)} — ${kb.esc(c.itemName)}</div>
                              <div class="text-xs text-muted">${kb.esc(c.specs)} &bull; Stock: <span class="num">${kb.fmtKg(c.stockKg)}</span></div>
                            </td>
                            <td>
                              <input type="number" class="form-control num pos-cart-qty" data-idx="${idx}"
                                step="0.001" min="0.001" max="${c.stockKg}" value="${Number(c.weightKg).toFixed(3)}" style="text-align:right;" />
                            </td>
                            <td class="num text-right">${kb.fmtPeso(c.pricePerKg)}</td>
                            <td class="num text-right font-bold">${kb.fmtPeso(lineTotal)}</td>
                            <td class="text-center">
                              <button type="button" class="btn btn-xs btn-danger-outline pos-cart-del" data-idx="${idx}">&times;</button>
                            </td>
                          </tr>
                        `;
                      }).join('') : `
                        <tr>
                          <td colspan="5">
                            <div class="empty-state" style="padding:28px;">
                              <div class="empty-state-title">Cart is empty</div>
                              <div class="empty-state-desc">Select a steel item, enter or capture weight (kg), and click + Add.</div>
                            </div>
                          </td>
                        </tr>
                      `}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          <!-- RIGHT COLUMN: Customer, Payment & Checkout -->
          <div class="card" style="position:sticky;top:82px;">
            <div class="card-header">
              <div class="card-title">3. Customer &amp; Settlement</div>
              <span class="badge ${vatRate === 0 ? 'badge-warning' : 'badge-info'}">${vatRate === 0 ? 'VAT-Exempt (0%)' : '12% BIR VAT'}</span>
            </div>
            <div class="card-body">
              <div class="form-group mb-3">
                <label>Customer ${state.paymentMethod === 'Credit' ? '<span class="req">* (Required for Credit)</span>' : '(Optional — blank = Walk-in)'}</label>
                <select id="pos-cust-sel" class="form-control">
                  <option value="">Walk-in Cash Customer (12% VAT)</option>
                  ${state.customers.map((c) => `
                    <option value="${c.CustomerID}" ${String(c.CustomerID) === String(state.customerId) ? 'selected' : ''}>
                      ${kb.esc(c.CustomerCode)} — ${kb.esc(c.CustomerName)}${c.IsVATExempt ? ' [VAT-Exempt]' : ''}
                    </option>
                  `).join('')}
                </select>
                ${cust ? `
                  <div class="text-xs text-muted mt-1">
                    Terms: <strong>${Number(cust.CreditTermDays) === 0 ? 'Cash (0d)' : `${cust.CreditTermDays}d`}</strong> &bull;
                    Unpaid: <strong class="num">${kb.fmtPeso(cust.CurrentUnpaidBalance || 0)}</strong> &bull;
                    Limit: <strong class="num">${kb.fmtPeso(cust.CreditLimit || 0)}</strong>
                  </div>
                ` : ''}
              </div>

              <div class="form-group mb-3">
                <label>Payment Method</label>
                <div class="filter-pills" id="pos-method-pills">
                  ${['Cash', 'Check', 'Bank Transfer', 'Credit'].map((m) => `
                    <button type="button" class="pill-btn ${state.paymentMethod === m ? 'active' : ''}" data-method="${m}">${m}</button>
                  `).join('')}
                </div>
              </div>

              ${state.paymentMethod === 'Cash' ? `
                <div class="form-group mb-3">
                  <label>Cash Amount Tendered (₱) <span class="req">*</span></label>
                  <input type="number" id="pos-tendered" class="form-control num" step="0.01" min="0"
                    value="${kb.esc(state.amountTendered)}" placeholder="${totalAmount.toFixed(2)}"
                    style="font-size:17px;font-weight:700;text-align:right;" />
                  <div class="flex gap-1 mt-1 flex-wrap">
                    <button type="button" class="btn btn-xs btn-secondary pos-quick-cash" data-mode="exact">Exact</button>
                    <button type="button" class="btn btn-xs btn-secondary pos-quick-cash" data-mode="round1000">Round ₱1k</button>
                    <button type="button" class="btn btn-xs btn-secondary pos-quick-cash" data-add="1000">+₱1,000</button>
                    <button type="button" class="btn btn-xs btn-secondary pos-quick-cash" data-add="5000">+₱5,000</button>
                  </div>
                  <div id="pos-change-box" class="mt-2" style="padding:10px 12px;border-radius:8px;background:${hasTender && changeAmt < 0 ? 'var(--danger-bg)' : 'var(--success-bg)'};border:1px solid ${hasTender && changeAmt < 0 ? 'var(--danger-border)' : 'var(--success-border)'};display:flex;justify-content:space-between;align-items:center;">
                    <span class="font-semibold text-sm">${hasTender && changeAmt < 0 ? 'Short by' : 'Change Due'}</span>
                    <strong class="num" style="font-size:17px;color:${hasTender && changeAmt < 0 ? '#DC2626' : '#0F766E'};">
                      ${hasTender ? kb.fmtPeso(Math.abs(changeAmt)) : '₱0.00'}
                    </strong>
                  </div>
                </div>
              ` : ''}

              ${(state.paymentMethod === 'Check' || state.paymentMethod === 'Bank Transfer') ? `
                <div class="form-group mb-3">
                  <label>${state.paymentMethod === 'Check' ? 'Check Number / Bank' : 'Bank Transfer Reference No.'} <span class="req">*</span></label>
                  <input type="text" id="pos-ref-inp" class="form-control" maxlength="50"
                    value="${kb.esc(state.paymentReference)}" placeholder="e.g. BPI-2026-44109 / CHK-9012" />
                </div>
              ` : ''}

              ${state.paymentMethod === 'Credit' ? `
                <div class="alert alert-info" style="font-size:12.5px;">
                  <strong>Auto-Invoice on Credit Sale (REQ049):</strong>
                  ${cust
                    ? `Automatically creates an immutable unpaid Invoice linked via SaleID, due in <strong>${Number(cust.CreditTermDays || 0)} days</strong>.`
                    : `Please select a registered customer above to process a Credit sale.`}
                </div>
                ${creditExceeds ? `
                  <div class="alert alert-danger" style="font-size:12.5px;">
                    <strong>Credit Limit Warning (REQ004):</strong>
                    Projected balance <strong class="num">${kb.fmtPeso(Number(cust.CurrentUnpaidBalance || 0) + totalAmount)}</strong>
                    exceeds limit <strong class="num">${kb.fmtPeso(cust.CreditLimit)}</strong>!
                  </div>
                ` : ''}
              ` : ''}

              <div class="pos-summary-box mb-3">
                <div class="pos-total-row">
                  <span class="text-muted">Total Weight</span>
                  <strong class="num">${kb.fmtKg(totalKg)}</strong>
                </div>
                <div class="pos-total-row">
                  <span class="text-muted">Subtotal</span>
                  <span class="num">${kb.fmtPeso(subtotal)}</span>
                </div>
                <div class="pos-total-row">
                  <span class="text-muted">BIR VAT (${vatRate}%)</span>
                  <span class="num">${kb.fmtPeso(vatAmount)}</span>
                </div>
                <div class="pos-total-row grand">
                  <span>GRAND TOTAL</span>
                  <span class="num text-copper">${kb.fmtPeso(totalAmount)}</span>
                </div>
              </div>

              <button type="button" class="btn btn-primary btn-lg btn-block" id="btn-pos-checkout"
                ${!state.cart.length ? 'disabled' : ''}>
                Complete Sale &amp; Print Official Receipt
              </button>
            </div>
          </div>
        </div>
      `;

      // Bind counter events
      const itemSel = bodyEl.querySelector('#pos-item-sel');
      const weightInp = bodyEl.querySelector('#pos-weight-inp');
      const livePreview = bodyEl.querySelector('#pos-live-line-preview');

      function updateLinePreview() {
        if (!livePreview || !selectedItem) return;
        const w = parseFloat(weightInp.value) || 0;
        livePreview.textContent = w > 0 ? `Est: ${kb.fmtPeso(w * Number(selectedItem.PricePerKg || 0))}` : '';
      }

      if (itemSel) {
        itemSel.addEventListener('change', () => {
          state.selectedItemId = Number(itemSel.value);
          renderCounterTab();
        });
      }

      if (weightInp) {
        weightInp.addEventListener('input', updateLinePreview);
        weightInp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            bodyEl.querySelector('#btn-pos-add-cart').click();
          }
        });
      }

      const addCartBtn = bodyEl.querySelector('#btn-pos-add-cart');
      if (addCartBtn && selectedItem) {
        addCartBtn.addEventListener('click', () => {
          const w = parseFloat(weightInp.value);
          if (!(w > 0)) {
            kb.toast('Enter a positive weight in kg.', 'warning');
            weightInp.focus();
            return;
          }
          const avail = Number(selectedItem.StockKg || 0);
          const existing = state.cart.find((c) => Number(c.itemId) === Number(selectedItem.ItemID));
          const nextWeight = (existing ? existing.weightKg : 0) + w;
          if (nextWeight > avail + 0.0005) {
            kb.toast(`Insufficient FIFO stock for ${selectedItem.ItemCode}. Available: ${kb.fmtKg(avail)}`, 'error');
            return;
          }
          if (existing) {
            existing.weightKg = Number(nextWeight.toFixed(3));
          } else {
            state.cart.push({
              itemId: selectedItem.ItemID,
              itemCode: selectedItem.ItemCode,
              itemName: selectedItem.ItemName,
              specs: formatSpecs(selectedItem),
              pricePerKg: Number(selectedItem.PricePerKg),
              stockKg: avail,
              weightKg: Number(w.toFixed(3))
            });
          }
          renderCounterTab();
        });
      }

      // Web Serial Scale button
      const serialBtn = bodyEl.querySelector('#btn-pos-serial');
      if (serialBtn) {
        serialBtn.addEventListener('click', async () => {
          if (state.scaleReading) {
            await disconnectScale();
            kb.toast('USB scale disconnected.', 'info');
            renderCounterTab();
            return;
          }
          if (!('serial' in navigator)) {
            kb.toast('Web Serial API is not supported in this browser. Use manual entry or Simulate Scale Read.', 'warning');
            return;
          }
          try {
            const port = await navigator.serial.requestPort();
            await port.open({ baudRate: 9600 });
            state.scalePort = port;
            state.scaleReading = true;
            kb.toast('USB Digital Scale connected! Reading live weights...', 'success');
            renderCounterTab();

            const decoder = new TextDecoderStream();
            port.readable.pipeTo(decoder.writable).catch(() => {});
            const reader = decoder.readable.getReader();
            state.scaleReader = reader;
            let buffer = '';

            (async function readLoop() {
              try {
                while (state.scaleReading) {
                  const { value, done } = await reader.read();
                  if (done) break;
                  buffer += value;
                  const parts = buffer.split(/[\r\n]+/);
                  buffer = parts.pop() || '';
                  for (const line of parts) {
                    const match = line.match(/([0-9]+(?:\.[0-9]+)?)/);
                    if (match) {
                      const kg = parseFloat(match[1]);
                      if (kg > 0) {
                        const inp = bodyEl.querySelector('#pos-weight-inp');
                        if (inp) {
                          inp.value = kg.toFixed(3);
                          inp.dispatchEvent(new Event('input'));
                        }
                      }
                    }
                  }
                }
              } catch (_) {
                // Port closed
              }
            })();
          } catch (err) {
            if (err && err.name !== 'NotFoundError') {
              kb.toast(`Scale connection error: ${err.message}`, 'error');
            }
          }
        });
      }

      // Simulate Scale Read demo button
      const simBtn = bodyEl.querySelector('#btn-pos-sim-scale');
      if (simBtn && selectedItem) {
        simBtn.addEventListener('click', () => {
          const maxSafe = Math.min(180, Math.max(5, Number(selectedItem.StockKg || 0) * 0.25));
          const simulated = Number((12 + Math.random() * Math.max(5, maxSafe - 12)).toFixed(3));
          weightInp.value = simulated.toFixed(3);
          updateLinePreview();
          kb.toast(`Simulated scale capture: ${kb.fmtKg(simulated)}`, 'info');
        });
      }

      const clearBtn = bodyEl.querySelector('#btn-pos-clear-cart');
      if (clearBtn) {
        clearBtn.addEventListener('click', () => {
          state.cart = [];
          state.amountTendered = '';
          renderCounterTab();
        });
      }

      bodyEl.querySelector('#pos-cart-tbody').addEventListener('change', (e) => {
        const qInp = e.target.closest('.pos-cart-qty');
        if (!qInp) return;
        const idx = Number(qInp.dataset.idx);
        const val = parseFloat(qInp.value);
        if (!(val > 0)) {
          kb.toast('Weight must be greater than 0.', 'warning');
          renderCounterTab();
          return;
        }
        if (val > state.cart[idx].stockKg + 0.0005) {
          kb.toast(`Exceeds available stock (${kb.fmtKg(state.cart[idx].stockKg)}).`, 'error');
          renderCounterTab();
          return;
        }
        state.cart[idx].weightKg = Number(val.toFixed(3));
        renderCounterTab();
      });

      bodyEl.querySelector('#pos-cart-tbody').addEventListener('click', (e) => {
        const del = e.target.closest('.pos-cart-del');
        if (del) {
          state.cart.splice(Number(del.dataset.idx), 1);
          renderCounterTab();
        }
      });

      bodyEl.querySelector('#pos-cust-sel').addEventListener('change', (e) => {
        state.customerId = e.target.value;
        renderCounterTab();
      });

      bodyEl.querySelector('#pos-method-pills').addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-method]');
        if (!btn) return;
        state.paymentMethod = btn.dataset.method;
        renderCounterTab();
      });

      const tenderInp = bodyEl.querySelector('#pos-tendered');
      if (tenderInp) {
        tenderInp.addEventListener('input', () => {
          state.amountTendered = tenderInp.value;
          const tVal = parseFloat(state.amountTendered);
          const changeBox = bodyEl.querySelector('#pos-change-box');
          if (changeBox) {
            const valid = !Number.isNaN(tVal) && state.amountTendered !== '';
            const chg = valid ? Math.round((tVal - totalAmount) * 100) / 100 : 0;
            const short = valid && chg < 0;
            changeBox.style.background = short ? 'var(--danger-bg)' : 'var(--success-bg)';
            changeBox.style.borderColor = short ? 'var(--danger-border)' : 'var(--success-border)';
            changeBox.innerHTML = `
              <span class="font-semibold text-sm">${short ? 'Short by' : 'Change Due'}</span>
              <strong class="num" style="font-size:17px;color:${short ? '#DC2626' : '#0F766E'};">
                ${valid ? kb.fmtPeso(Math.abs(chg)) : '₱0.00'}
              </strong>
            `;
          }
        });
      }

      bodyEl.querySelectorAll('.pos-quick-cash').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (btn.dataset.mode === 'exact') {
            state.amountTendered = totalAmount.toFixed(2);
          } else if (btn.dataset.mode === 'round1000') {
            state.amountTendered = (Math.ceil(totalAmount / 1000) * 1000).toFixed(2);
          } else if (btn.dataset.add) {
            const cur = parseFloat(state.amountTendered) || 0;
            state.amountTendered = (cur + Number(btn.dataset.add)).toFixed(2);
          }
          renderCounterTab();
        });
      });

      const refInp = bodyEl.querySelector('#pos-ref-inp');
      if (refInp) {
        refInp.addEventListener('input', () => {
          state.paymentReference = refInp.value;
        });
      }

      const checkoutBtn = bodyEl.querySelector('#btn-pos-checkout');
      checkoutBtn.addEventListener('click', async () => {
        if (!state.cart.length) return;
        if (state.paymentMethod === 'Credit' && !state.customerId) {
          kb.toast('Please select a registered customer for a Credit sale.', 'warning');
          return;
        }
        if (state.paymentMethod === 'Cash') {
          const tVal = parseFloat(state.amountTendered);
          if (Number.isNaN(tVal) || tVal < totalAmount - 0.001) {
            kb.toast(`Cash tendered must be at least ${kb.fmtPeso(totalAmount)}.`, 'warning');
            return;
          }
        }
        if ((state.paymentMethod === 'Check' || state.paymentMethod === 'Bank Transfer') && !state.paymentReference.trim()) {
          kb.toast(`Please enter a reference number for ${state.paymentMethod}.`, 'warning');
          return;
        }

        checkoutBtn.disabled = true;
        try {
          const payload = {
            customerId: state.customerId ? Number(state.customerId) : null,
            paymentMethod: state.paymentMethod,
            paymentReference: state.paymentReference.trim() || null,
            amountTendered: state.paymentMethod === 'Cash' ? Number(state.amountTendered) : null,
            items: state.cart.map((c) => ({ itemId: Number(c.itemId), weightKg: Number(c.weightKg) }))
          };
          const res = await kb.api('POST', '/pos/sales', payload);
          const recNo = res.sale?.ReceiptNo || res.ReceiptNo || 'POS Sale';
          if (res.creditWarning?.exceeded) {
            kb.toast(`${recNo} completed — NOTE: Customer credit limit exceeded!`, 'warning');
          } else {
            kb.toast(`Sale ${recNo} completed & FIFO stock deducted!`, 'success');
          }
          if (typeof kb.refreshNotifications === 'function') kb.refreshNotifications();

          // Reset cart & reload catalog/sales
          state.cart = [];
          state.amountTendered = '';
          state.paymentReference = '';
          await loadData();
          renderCounterTab();
          openReceiptModal(res.sale?.SaleID || res.SaleID, res);
        } catch (err) {
          kb.toast(err.message, 'error');
          checkoutBtn.disabled = false;
        }
      });
    }

    function renderHistoryTab() {
      bodyEl.innerHTML = `
        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">Recent Point of Sale Transactions (${state.sales.length})</div>
              <div class="card-subtitle">All POS transactions deduct FIFO stock atomically; Credit sales auto-generate invoices</div>
            </div>
          </div>
          <div class="card-body no-pad">
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Receipt No</th>
                    <th>Sale Date &amp; Time</th>
                    <th>Customer</th>
                    <th>Payment Method</th>
                    <th>Linked Invoice</th>
                    <th class="text-right">Total Amount</th>
                    <th class="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody id="pos-sales-tbody">
                  ${state.sales.length ? state.sales.map((s) => `
                    <tr>
                      <td class="num font-bold text-navy">${kb.esc(s.ReceiptNo)}</td>
                      <td class="num">${kb.fmtDateTime(s.SaleDate)}</td>
                      <td>
                        <div class="font-semibold">${kb.esc(s.CustomerName || 'Walk-in Cash Customer')}</div>
                        <div class="text-xs text-muted">Cashier: ${kb.esc(s.ProcessedByName || '—')}</div>
                      </td>
                      <td>
                        ${kb.statusBadge(s.PaymentMethod)}
                        ${s.PaymentReference ? `<div class="text-xs text-muted num mt-1">${kb.esc(s.PaymentReference)}</div>` : ''}
                      </td>
                      <td>
                        ${(s.LinkedInvoiceNo || s.InvoiceNo)
                          ? `<span class="badge badge-navy num">${kb.esc(s.LinkedInvoiceNo || s.InvoiceNo)}</span>`
                          : '<span class="text-xs text-muted">—</span>'}
                      </td>
                      <td class="num text-right font-bold text-navy">${kb.fmtPeso(s.TotalAmount)}</td>
                      <td class="text-right">
                        <button class="btn btn-sm btn-secondary btn-reprint-pos" data-id="${s.SaleID}">View / Reprint</button>
                      </td>
                    </tr>
                  `).join('') : '<tr><td colspan="7"><div class="empty-state">No POS sales recorded yet.</div></td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      bodyEl.querySelector('#pos-sales-tbody').addEventListener('click', (e) => {
        const btn = e.target.closest('.btn-reprint-pos');
        if (btn) openReceiptModal(Number(btn.dataset.id));
      });
    }

    function renderActiveTab() {
      tabsEl.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === state.tab));
      if (state.tab === 'counter' && isBilling) renderCounterTab();
      else renderHistoryTab();
    }

    tabsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.tab-btn');
      if (!btn) return;
      state.tab = btn.dataset.tab;
      renderActiveTab();
    });

    loadData().then(() => {
      renderActiveTab();
      const targetId = Number(params?.openId || params?.highlightId);
      if (targetId) openReceiptModal(targetId);
    }).catch((err) => {
      bodyEl.innerHTML = `<div class="alert alert-danger">${kb.esc(err.message)}</div>`;
      kb.toast(err.message, 'error');
    });
  }

  window.KiloBill.registerScreen('pos', renderPosScreen);
})();

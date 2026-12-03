/* ============================================================================
   KiloBill — Screen 10: Point of Sale (POS) & Official Receipt Printing
   File: public/js/screens/pos.js
   Registers: 'pos'
   Features: 2-column POS counter, Weighing Input Panel with Manual entry
             (REQ075) + Web Serial API Digital Scale (REQ045) + Simulate Scale
             Read demo mode, Auto VAT switch, Credit Limit warning, Cash Change
             / Check / Bank / Credit auto-invoice, FIFO atomic stock deduction,
             Printable Thermal & A4 Official Receipt.
   ============================================================================ */
(function () {
  'use strict';

  const KB = () => window.KiloBill;

  function formatSpecs(it) {
    if (!it) return 'Standard Steel Spec';
    const parts = [];
    const od = it.OuterDiameterMm != null ? Number(it.OuterDiameterMm) : null;
    const wall = it.WallThicknessMm != null ? Number(it.WallThicknessMm) : null;
    const len = it.LengthM != null ? Number(it.LengthM) : null;
    if (od != null && od > 0) parts.push(`OD ${od}mm`);
    if (wall != null && wall > 0) parts.push(`${od != null && od > 0 ? 'W' : 'Thickness'} ${wall}mm`);
    if (len != null && len > 0) parts.push(`L ${len}m`);
    return parts.length ? parts.join(' × ') : 'Standard Steel Spec';
  }

  function triggerPulse(el) {
    if (!el) return;
    el.classList.remove('pulse-highlight');
    void el.offsetWidth; // force reflow so repeated clicks always animate
    el.classList.add('pulse-highlight');
    setTimeout(() => {
      el.classList.remove('pulse-highlight');
    }, 1250);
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
          <div>FIFO Stock Deducted Automatically &middot; KiloBill POS</div>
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
      weightInput: '',
      customerId: '',
      paymentMethod: 'Cash',
      paymentReference: '',
      amountTendered: '',
      scalePort: null,
      scaleReader: null,
      scaleReading: false,
      scaleStatusText: 'Manual Entry Ready — Type kg, connect USB scale, or click Simulate Scale Read',
      scaleStatusTone: 'idle', // 'idle' | 'connected' | 'simulated' | 'warning'
      historySearch: '',
      historyMethod: 'All'
    };

    container.innerHTML = `
      <div class="screen-section" id="pos-screen">
        <div class="screen-guide-bar guide-copper">
          <div class="screen-guide-text">
            <strong>Point of Sale &amp; Digital Scale:</strong>
            Weigh steel items by the kilo (manual entry, USB Web Serial scale, or demo simulator), apply approved per-kg pricing with automatic 12% / 0% BIR VAT switching, deduct oldest FIFO batches atomically, and print thermal or A4 receipts.
          </div>
          <div class="screen-guide-badges">
            <span class="req-pill">REQ044–REQ050</span>
            <span class="req-pill copper">REQ075 Scale</span>
          </div>
        </div>

        <div class="tabs" id="pos-tabs">
          ${isBilling ? `<button class="tab-btn ${state.tab === 'counter' ? 'active' : ''}" data-tab="counter">POS Counter &amp; Weighing Scale</button>` : ''}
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

    function getCartWeightForItem(itemId) {
      const found = state.cart.find((c) => Number(c.itemId) === Number(itemId));
      return found ? Number(found.weightKg || 0) : 0;
    }

    function pickBestInStockItem() {
      const withRoom = state.catalog.find((i) => (Number(i.StockKg || 0) - getCartWeightForItem(i.ItemID)) > 0.01);
      if (withRoom) return withRoom;
      const anyStock = state.catalog.find((i) => Number(i.StockKg || 0) > 0);
      return anyStock || state.catalog[0] || null;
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
        const best = pickBestInStockItem();
        if (best) state.selectedItemId = best.ItemID;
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
          ${createdInv?.InvoiceID ? `<button class="btn btn-outline" id="btn-pos-open-inv">View Linked Invoice</button>` : ''}
          <button class="btn btn-primary" id="btn-print-pos-receipt">Print Thermal Receipt</button>
          <button class="btn btn-secondary" id="btn-print-pos-a4">Print A4 Copy</button>
          <button class="btn btn-outline" onclick="window.KiloBill.closeModal()">Close</button>
        `,
        onMount: (modalEl) => {
          const invBtn = modalEl.querySelector('#btn-pos-open-inv');
          if (invBtn && createdInv?.InvoiceID) {
            invBtn.addEventListener('click', () => {
              kb.closeModal();
              kb.navigateTo('invoices', { openId: Number(createdInv.InvoiceID) });
            });
          }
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

    function scalePillStyle(tone) {
      if (tone === 'connected') return 'is-connected';
      if (tone === 'simulated') return 'is-simulated';
      if (tone === 'warning') return 'is-warning';
      return '';
    }

    function openWebSerialUnsupportedModal(onUseSimulate) {
      kb.openModal({
        title: 'USB Digital Scale (Web Serial API)',
        size: 'md',
        bodyHtml: `
          <div class="info-callout callout-amber" style="margin-bottom:14px;">
            <div class="info-callout-icon">&#9888;</div>
            <div class="info-callout-body">
              <div class="info-callout-title">Browser Compatibility Notice (REQ045 / REQ075)</div>
              Direct USB / RS-232 digital weighing scale connections use the browser's <strong>Web Serial API</strong>, which is only available in <strong>Google Chrome or Microsoft Edge</strong> over <code>localhost</code> or <code>HTTPS</code>.
            </div>
          </div>
          <p class="text-sm" style="color:var(--text-secondary);margin-bottom:10px;">
            You are currently running in an environment where <code>navigator.serial</code> is unavailable (for example, Firefox or a plain HTTP LAN IP).
          </p>
          <ul class="text-sm" style="color:var(--text-secondary);padding-left:20px;margin:0;line-height:1.6;">
            <li><strong>Primary Entry (Always Active):</strong> Type the weighed kilograms directly in the <em>Weight (kg)</em> box (REQ075).</li>
            <li><strong>Defense Demo Mode:</strong> Click <strong>Use Simulate Scale Read</strong> below to test instant 3-decimal scale capture without physical hardware.</li>
          </ul>
        `,
        footerHtml: `
          <button type="button" class="btn btn-secondary" onclick="window.KiloBill.closeModal()">Close (Use Manual Entry)</button>
          <button type="button" class="btn btn-primary" id="btn-modal-use-sim">Use Simulate Scale Read</button>
        `,
        onMount: (modalEl) => {
          modalEl.querySelector('#btn-modal-use-sim').addEventListener('click', () => {
            kb.closeModal();
            if (typeof onUseSimulate === 'function') onUseSimulate();
          });
        }
      });
    }

    function renderCounterTab() {
      let selectedItem = state.catalog.find((i) => Number(i.ItemID) === Number(state.selectedItemId)) || null;
      if (!selectedItem && state.catalog.length) {
        selectedItem = pickBestInStockItem();
        state.selectedItemId = selectedItem ? selectedItem.ItemID : null;
      }

      const { cust, subtotal, vatRate, vatAmount, totalAmount, totalKg } = getCartTotals();

      const cashTendered = parseFloat(state.amountTendered);
      const hasTender = !Number.isNaN(cashTendered) && state.amountTendered !== '';
      const changeAmt = hasTender ? Math.round((cashTendered - totalAmount) * 100) / 100 : 0;
      const creditLimitVal = Number(cust?.CreditLimit || 0);
      const currentUnpaidVal = Number(cust?.CurrentUnpaidBalance || 0);
      const projectedCreditVal = Math.round((currentUnpaidVal + totalAmount) * 100) / 100;
      const creditExceeds = state.paymentMethod === 'Credit' && cust && totalAmount > 0
        && ((creditLimitVal > 0 && projectedCreditVal > creditLimitVal) || creditLimitVal === 0);

      bodyEl.innerHTML = `
        <div class="pos-layout">
          <!-- LEFT COLUMN: Item Picker, Weighing Scale Panel & Cart -->
          <div>
            <div class="card">
              <div class="card-header">
                <div>
                  <div class="card-title">1. Select Steel Item &amp; Capture Weight</div>
                  <div class="card-subtitle">Active approved per-kg pricing &bull; Oldest FIFO batches deducted automatically at checkout</div>
                </div>
              </div>
              <div class="card-body">
                <div class="scale-panel mb-3">
                  <div class="scale-panel-header">
                    <div class="scale-panel-title">Weighing Input Panel (Digital Scale / Manual kg)</div>
                    <div id="pos-scale-status" class="scale-status-pill ${scalePillStyle(state.scaleStatusTone)}">
                      ${kb.esc(state.scaleStatusText)}
                    </div>
                  </div>
                  <div class="scale-panel-help">
                    Enter weight manually in kg (primary — REQ075), connect a physical USB/RS-232 digital scale via Web Serial API, or click <strong>Simulate Scale Read</strong> to demo live scale capture without hardware.
                  </div>
                  <div class="scale-panel-actions">
                    <button type="button" class="btn btn-sm ${state.scaleReading ? 'btn-success' : 'btn-outline'}" id="btn-pos-serial">
                      ${state.scaleReading ? 'USB Scale Connected (Disconnect)' : 'Connect USB Scale (Web Serial)'}
                    </button>
                    <button type="button" class="btn btn-sm btn-primary" id="btn-pos-sim-scale" title="Populate a realistic 3-decimal steel weight without physical hardware">
                      Simulate Scale Read
                    </button>
                  </div>
                </div>

                <div class="form-grid-2" style="align-items:end;">
                  <div class="form-group">
                    <label for="pos-item-sel">Steel Item (Approved Price Catalog)</label>
                    <select id="pos-item-sel" class="form-control">
                      ${state.catalog.length ? state.catalog.map((it) => `
                        <option value="${it.ItemID}" ${Number(it.ItemID) === Number(selectedItem?.ItemID) ? 'selected' : ''}>
                          ${kb.esc(it.ItemCode)} — ${kb.esc(it.ItemName)} (${kb.fmtKg(it.StockKg)} avail)
                        </option>
                      `).join('') : '<option value="">No priced steel items available</option>'}
                    </select>
                  </div>

                  <div class="form-group">
                    <label for="pos-weight-inp">Weight (kg — 3 decimal places)</label>
                    <div class="flex gap-1">
                      <input type="number" id="pos-weight-inp" class="form-control num" step="0.001" min="0.001"
                        value="${kb.esc(state.weightInput)}"
                        placeholder="0.000" style="font-size:16px;font-weight:700;text-align:right;" />
                      <button type="button" class="btn btn-primary" id="btn-pos-add-cart">+ Add to Cart</button>
                    </div>
                  </div>
                </div>

                <div id="pos-selected-item-strip" style="margin-top:12px;padding:11px 14px;background:var(--surface-alt);border:1px solid var(--border);border-radius:8px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;font-size:12.5px;">
                  ${selectedItem ? `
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
                  ` : '<span class="text-muted">No priced steel items loaded.</span>'}
                </div>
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
                        <th class="text-right" style="width:135px;">Weight (kg)</th>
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
                              <button type="button" class="btn btn-xs btn-danger-outline pos-cart-del" data-idx="${idx}" title="Remove from cart">&times;</button>
                            </td>
                          </tr>
                        `;
                      }).join('') : `
                        <tr>
                          <td colspan="5">
                            <div class="empty-state" style="padding:28px;">
                              <div class="empty-state-title">Cart is empty</div>
                              <div class="empty-state-desc">Select a steel item, enter or simulate a scale reading (kg), and click <strong>+ Add to Cart</strong>.</div>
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
              <span class="badge ${vatRate === 0 ? 'badge-warning' : 'badge-info'}">${vatRate === 0 ? '0% VAT-Exempt' : '12% BIR VAT'}</span>
            </div>
            <div class="card-body">
              <div class="form-group mb-3">
                <label for="pos-cust-sel">Customer ${state.paymentMethod === 'Credit' ? '<span class="req">* (Required for Credit)</span>' : '(Optional — blank = Walk-in)'}</label>
                <select id="pos-cust-sel" class="form-control">
                  <option value="">Walk-in Cash Customer (12% BIR VAT)</option>
                  ${state.customers.map((c) => `
                    <option value="${c.CustomerID}" ${String(c.CustomerID) === String(state.customerId) ? 'selected' : ''}>
                      ${kb.esc(c.CustomerCode)} — ${kb.esc(c.CustomerName)}${c.IsVATExempt ? ' [0% VAT-Exempt]' : ''}
                    </option>
                  `).join('')}
                </select>
                ${cust ? `
                  <div class="text-xs text-muted mt-1">
                    Terms: <strong>${Number(cust.CreditTermDays) === 0 ? 'Cash (0d)' : `${cust.CreditTermDays}d`}</strong> &bull;
                    Unpaid: <strong class="num">${kb.fmtPeso(cust.CurrentUnpaidBalance || 0)}</strong> &bull;
                    Limit: <strong class="num">${Number(cust.CreditLimit || 0) > 0 ? kb.fmtPeso(cust.CreditLimit) : 'Cash Only (₱0.00)'}</strong>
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
                  <label for="pos-tendered">Cash Amount Tendered (₱) <span class="req">*</span></label>
                  <input type="number" id="pos-tendered" class="form-control num" step="0.01" min="0"
                    value="${kb.esc(state.amountTendered)}" placeholder="${totalAmount.toFixed(2)}"
                    style="font-size:17px;font-weight:700;text-align:right;" />
                  <div class="flex gap-1 mt-1 flex-wrap">
                    <button type="button" class="btn btn-xs btn-secondary pos-quick-cash" data-mode="exact" ${totalAmount <= 0 ? 'disabled' : ''}>Exact</button>
                    <button type="button" class="btn btn-xs btn-secondary pos-quick-cash" data-mode="round1000" ${totalAmount <= 0 ? 'disabled' : ''}>Round ₱1k</button>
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
                  <label for="pos-ref-inp">${state.paymentMethod === 'Check' ? 'Check Number / Bank' : 'Bank Transfer Reference No.'} <span class="req">*</span></label>
                  <input type="text" id="pos-ref-inp" class="form-control" maxlength="50"
                    value="${kb.esc(state.paymentReference)}" placeholder="e.g. BPI-2026-44109 / CHK-9012" />
                </div>
              ` : ''}

              ${state.paymentMethod === 'Credit' ? `
                <div class="alert alert-info" style="font-size:12.5px;">
                  <strong>Auto-Invoice on Credit Sale (REQ049):</strong>
                  ${cust
                    ? `Automatically creates an immutable unpaid Invoice linked via <code>SaleID</code>, due in <strong>${Number(cust.CreditTermDays || 0)} days</strong>.`
                    : `Please select a registered customer above to process a Credit sale.`}
                </div>
                ${creditExceeds ? `
                  <div class="alert alert-danger" style="font-size:12.5px;">
                    <strong>Credit Limit Warning (REQ004):</strong>
                    Projected balance <strong class="num">${kb.fmtPeso(projectedCreditVal)}</strong>
                    exceeds approved limit <strong class="num">${kb.fmtPeso(creditLimitVal)}</strong>!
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
      const statusPillEl = bodyEl.querySelector('#pos-scale-status');

      function getCurrentItem() {
        return state.catalog.find((i) => Number(i.ItemID) === Number(state.selectedItemId)) || null;
      }

      function setScaleStatus(text, tone) {
        state.scaleStatusText = text;
        state.scaleStatusTone = tone || 'idle';
        if (statusPillEl) {
          statusPillEl.className = `scale-status-pill ${scalePillStyle(state.scaleStatusTone)}`;
          statusPillEl.textContent = text;
        }
      }

      function updateLinePreview() {
        const curItem = getCurrentItem();
        const livePreview = bodyEl.querySelector('#pos-live-line-preview');
        if (!livePreview || !curItem) return;
        const w = parseFloat(weightInp.value) || 0;
        if (w > 0) {
          const est = Math.round(w * Number(curItem.PricePerKg || 0) * 100) / 100;
          livePreview.textContent = `Est. Line Total: ${kb.fmtPeso(est)}`;
        } else {
          livePreview.textContent = '';
        }
      }

      function updateSelectedItemStrip() {
        const curItem = getCurrentItem();
        const strip = bodyEl.querySelector('#pos-selected-item-strip');
        if (!strip) return;
        if (!curItem) {
          strip.innerHTML = '<span class="text-muted">No priced steel items loaded.</span>';
          return;
        }
        strip.innerHTML = `
          <div>
            <span class="text-muted">Specs:</span> <strong>${kb.esc(formatSpecs(curItem))}</strong>
          </div>
          <div>
            <span class="text-muted">Approved Rate:</span> <strong class="num text-navy">${kb.fmtPeso(curItem.PricePerKg)}/kg</strong>
          </div>
          <div>
            <span class="text-muted">Available FIFO Stock:</span>
            <strong class="num" style="color:${Number(curItem.StockKg) <= Number(curItem.ReorderLevelKg) ? '#DC2626' : '#0F766E'};">
              ${kb.fmtKg(curItem.StockKg)}
            </strong>
          </div>
          <div id="pos-live-line-preview" class="num font-bold text-copper"></div>
        `;
        updateLinePreview();
      }

      updateLinePreview();

      if (itemSel) {
        itemSel.addEventListener('change', () => {
          state.selectedItemId = Number(itemSel.value);
          updateSelectedItemStrip();
        });
      }

      if (weightInp) {
        weightInp.addEventListener('input', () => {
          state.weightInput = weightInp.value;
          updateLinePreview();
        });
        weightInp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            const addBtn = bodyEl.querySelector('#btn-pos-add-cart');
            if (addBtn) addBtn.click();
          }
        });
      }

      function runSimulateScaleRead() {
        if (!state.catalog.length) {
          kb.toast('No priced steel items found in catalog.', 'warning');
          return;
        }
        let target = getCurrentItem();
        let remainingRoom = target ? (Number(target.StockKg || 0) - getCartWeightForItem(target.ItemID)) : 0;
        let autoSwitched = false;

        if (!target || remainingRoom <= 0.01) {
          const fallback = pickBestInStockItem();
          if (fallback) {
            target = fallback;
            state.selectedItemId = fallback.ItemID;
            remainingRoom = Math.max(0, Number(fallback.StockKg || 0) - getCartWeightForItem(fallback.ItemID));
            if (itemSel) itemSel.value = String(fallback.ItemID);
            updateSelectedItemStrip();
            autoSwitched = true;
          }
        }

        const safeCap = remainingRoom > 0.05 ? Math.min(185, Math.max(15, remainingRoom * 0.35)) : 125.450;
        const lowBound = Math.min(25, safeCap * 0.45);
        const rawWeight = lowBound + Math.random() * Math.max(2, safeCap - lowBound);
        const simulated = Number(Math.min(remainingRoom > 0.01 ? remainingRoom : 185, Math.max(0.5, rawWeight)).toFixed(3));

        state.weightInput = simulated.toFixed(3);
        if (weightInp) {
          weightInp.value = state.weightInput;
          triggerPulse(weightInp);
        }

        const estTotal = Math.round(simulated * Number(target?.PricePerKg || 0) * 100) / 100;
        setScaleStatus(`Simulated Scale Reading: ${simulated.toFixed(3)} kg — Ready to Add to Cart`, 'simulated');
        triggerPulse(statusPillEl);
        updateLinePreview();

        const itemLabel = target ? `${target.ItemCode} (${kb.fmtPeso(estTotal)})` : 'selected steel item';
        kb.toast(
          `${autoSwitched ? 'Auto-selected in-stock item · ' : ''}Simulated scale captured ${kb.fmtKg(simulated)} for ${itemLabel}. Click "+ Add to Cart".`,
          'success'
        );
      }

      // Simulate Scale Read demo button — ALWAYS works immediately!
      const simBtn = bodyEl.querySelector('#btn-pos-sim-scale');
      if (simBtn) {
        simBtn.addEventListener('click', runSimulateScaleRead);
      }

      // Add to Cart button
      const addCartBtn = bodyEl.querySelector('#btn-pos-add-cart');
      if (addCartBtn) {
        addCartBtn.addEventListener('click', () => {
          const curItem = getCurrentItem();
          if (!curItem) {
            kb.toast('Please select a steel item first.', 'warning');
            return;
          }
          const w = parseFloat(weightInp.value);
          if (!(w > 0)) {
            kb.toast('Enter a positive weight in kg (or click Simulate Scale Read).', 'warning');
            weightInp.focus();
            return;
          }
          const avail = Number(curItem.StockKg || 0);
          const existing = state.cart.find((c) => Number(c.itemId) === Number(curItem.ItemID));
          const nextWeight = (existing ? existing.weightKg : 0) + w;
          if (nextWeight > avail + 0.0005) {
            kb.toast(`Insufficient FIFO stock for ${curItem.ItemCode}. Available: ${kb.fmtKg(avail)}`, 'error');
            return;
          }
          if (existing) {
            existing.weightKg = Number(nextWeight.toFixed(3));
          } else {
            state.cart.push({
              itemId: curItem.ItemID,
              itemCode: curItem.ItemCode,
              itemName: curItem.ItemName,
              specs: formatSpecs(curItem),
              pricePerKg: Number(curItem.PricePerKg),
              stockKg: avail,
              weightKg: Number(w.toFixed(3))
            });
          }
          state.weightInput = '';
          if (!state.scaleReading) {
            state.scaleStatusText = `Added ${kb.fmtKg(w)} of ${curItem.ItemCode} to cart — Ready for next weigh-in`;
            state.scaleStatusTone = 'idle';
          }
          renderCounterTab();
        });
      }

      // Web Serial USB Scale button
      const serialBtn = bodyEl.querySelector('#btn-pos-serial');
      if (serialBtn) {
        serialBtn.addEventListener('click', async () => {
          if (state.scaleReading) {
            await disconnectScale();
            state.scaleStatusText = 'USB Scale disconnected — Manual entry or Simulate Scale Read ready';
            state.scaleStatusTone = 'idle';
            kb.toast('USB digital scale disconnected.', 'info');
            renderCounterTab();
            return;
          }
          if (typeof navigator === 'undefined' || !('serial' in navigator)) {
            setScaleStatus('Web Serial requires Chrome/Edge on localhost or HTTPS — Use Manual Entry or Simulate Scale Read', 'warning');
            openWebSerialUnsupportedModal(runSimulateScaleRead);
            return;
          }
          try {
            setScaleStatus('Opening browser USB/Serial port picker...', 'idle');
            const port = await navigator.serial.requestPort();
            await port.open({ baudRate: 9600 });
            state.scalePort = port;
            state.scaleReading = true;
            state.scaleStatusText = 'Connected to USB Scale — Waiting for weight...';
            state.scaleStatusTone = 'connected';
            kb.toast('USB Digital Scale connected! Waiting for live scale reading...', 'success');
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
                        state.weightInput = kg.toFixed(3);
                        state.scaleStatusText = `Live USB Scale Reading: ${kg.toFixed(3)} kg — Ready to Add to Cart`;
                        state.scaleStatusTone = 'connected';
                        const inp = bodyEl.querySelector('#pos-weight-inp');
                        const pill = bodyEl.querySelector('#pos-scale-status');
                        if (inp) {
                          inp.value = kg.toFixed(3);
                          triggerPulse(inp);
                          inp.dispatchEvent(new Event('input'));
                        }
                        if (pill) {
                          pill.className = 'scale-status-pill is-connected';
                          pill.textContent = state.scaleStatusText;
                          triggerPulse(pill);
                        }
                      }
                    }
                  }
                }
              } catch (_) {
                // Port closed or disconnected cleanly
              }
            })();
          } catch (err) {
            const errName = err?.name || '';
            if (errName === 'NotFoundError' || errName === 'AbortError') {
              setScaleStatus('No physical USB scale selected — Manual entry or Simulate Scale Read ready', 'warning');
              kb.toast(
                "No physical USB weighing scale detected/selected. You can type the weight manually or click 'Simulate Scale Read' for defense demo mode.",
                'info'
              );
            } else {
              setScaleStatus('USB scale port unavailable — Use Manual Entry or Simulate Scale Read', 'warning');
              kb.toast(
                "Could not open USB serial port (device may be busy or permissions declined). Use manual kg entry or click 'Simulate Scale Read'.",
                'warning'
              );
            }
          }
        });
      }

      const clearBtn = bodyEl.querySelector('#btn-pos-clear-cart');
      if (clearBtn) {
        clearBtn.addEventListener('click', () => {
          state.cart = [];
          state.amountTendered = '';
          kb.toast('Counter cart cleared.', 'info');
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
            if (totalAmount <= 0) return;
            state.amountTendered = totalAmount.toFixed(2);
          } else if (btn.dataset.mode === 'round1000') {
            if (totalAmount <= 0) return;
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
          state.weightInput = '';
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
      const methods = ['All', 'Cash', 'Check', 'Bank Transfer', 'Credit'];
      bodyEl.innerHTML = `
        <div class="card">
          <div class="card-header">
            <div class="toolbar-group">
              <input type="text" id="pos-hist-search" class="search-input" value="${kb.esc(state.historySearch)}" placeholder="Search receipt no, customer, invoice..." />
              <div class="filter-pills" id="pos-hist-methods">
                ${methods.map((m) => `
                  <button type="button" class="pill-btn ${state.historyMethod === m ? 'active' : ''}" data-method="${m}">${m}</button>
                `).join('')}
              </div>
            </div>
            <div class="text-xs text-muted" id="pos-hist-count"></div>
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
                <tbody id="pos-sales-tbody"></tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      const tbody = bodyEl.querySelector('#pos-sales-tbody');
      const countEl = bodyEl.querySelector('#pos-hist-count');
      const searchInp = bodyEl.querySelector('#pos-hist-search');
      const methodWrap = bodyEl.querySelector('#pos-hist-methods');

      function renderHistoryRows() {
        const q = state.historySearch.trim().toLowerCase();
        const filtered = state.sales.filter((s) => {
          if (state.historyMethod !== 'All' && s.PaymentMethod !== state.historyMethod) return false;
          if (q && !`${s.ReceiptNo || ''} ${s.CustomerName || ''} ${s.LinkedInvoiceNo || s.InvoiceNo || ''}`.toLowerCase().includes(q)) return false;
          return true;
        });
        countEl.textContent = `${filtered.length} of ${state.sales.length} transaction(s)`;

        tbody.innerHTML = filtered.length ? filtered.map((s) => `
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
                ? `<button type="button" class="btn-link num btn-jump-pos-inv" data-inv-id="${s.LinkedInvoiceID || s.InvoiceID || ''}">${kb.esc(s.LinkedInvoiceNo || s.InvoiceNo)}</button>`
                : '<span class="text-xs text-muted">—</span>'}
            </td>
            <td class="num text-right font-bold text-navy">${kb.fmtPeso(s.TotalAmount)}</td>
            <td class="text-right">
              <div class="action-btns">
                <button type="button" class="btn btn-sm btn-secondary btn-reprint-pos" data-id="${s.SaleID}">View / Reprint</button>
              </div>
            </td>
          </tr>
        `).join('') : '<tr><td colspan="7"><div class="empty-state">No POS sales match this filter.</div></td></tr>';
      }

      searchInp.addEventListener('input', () => {
        state.historySearch = searchInp.value;
        renderHistoryRows();
      });

      methodWrap.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-method]');
        if (!btn) return;
        state.historyMethod = btn.dataset.method;
        methodWrap.querySelectorAll('.pill-btn').forEach((b) => b.classList.toggle('active', b === btn));
        renderHistoryRows();
      });

      tbody.addEventListener('click', (e) => {
        const btn = e.target.closest('.btn-reprint-pos');
        if (btn) {
          openReceiptModal(Number(btn.dataset.id));
          return;
        }
        const invBtn = e.target.closest('.btn-jump-pos-inv');
        if (invBtn && invBtn.dataset.invId) {
          kb.navigateTo('invoices', { openId: Number(invBtn.dataset.invId) });
        }
      });

      renderHistoryRows();
    }

    function renderActiveTab() {
      tabsEl.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === state.tab));
      if (state.tab === 'counter' && isBilling) renderCounterTab();
      else renderHistoryTab();
    }

    tabsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.tab-btn');
      if (!btn) return;
      if (btn.dataset.tab !== 'counter' && state.scaleReading) {
        disconnectScale();
      }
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

/* ============================================================================
   KiloBill — Screen 10: Point of Sale (POS) & Counter Sales Invoice Printing
   File: public/js/screens/pos.js
   Registers: 'pos'
   Mayer Steel Pipe Corporation:
   - Dual-unit POS counter: Per-Piece Steel Pipes (pcs) & Per-Kg Scrap/Bulk (kg)
   - USB Web Serial Digital Scale + Simulate Scale/Qty helper
   - 12% VAT-Inclusive pricing with 0% VAT-Exempt Gov't auto-switch
   - Optional 1% EWT (Goods — BIR Form 2307) deduction
   - All 7 POS payment methods: Cash, Dated Check, PDC, Bank Transfer,
     GCash/Maya, Credit (Auto-Invoice), Other
   - Walk-In Customer Name & Salesman / Agent capture on Counter Sales Invoice
   - Printable Thermal & A4 BIR Sales Invoice
   ============================================================================ */
(function () {
  'use strict';

  const KB = () => window.KiloBill;

  const POS_PAYMENT_METHODS = [
    'Cash',
    'Dated Check',
    'PDC',
    'Bank Transfer',
    'GCash/Maya',
    'Credit',
    'Other'
  ];

  const REF_CONFIG = {
    'Dated Check': { label: 'Check Number / Bank', placeholder: 'e.g. BDO CHK-004821', required: true },
    PDC: { label: 'Post-Dated Check No. / Maturity Date', placeholder: 'e.g. BPI PDC-2026-0915 (Due +30d)', required: true },
    'Bank Transfer': { label: 'Bank Transfer Reference No.', placeholder: 'e.g. BPI-2026-44109 / InstaPay Ref', required: true },
    'GCash/Maya': { label: 'GCash / Maya Reference No.', placeholder: 'e.g. GCASH-9012847561', required: true },
    Other: { label: 'Payment Reference / Notes (Optional)', placeholder: 'e.g. Manager approval / voucher ref', required: false }
  };

  function getItemUnit(it) {
    return KB().getBillingUnit(it);
  }

  function getItemStock(it) {
    return Number(it?.StockQty ?? it?.StockKg ?? 0);
  }

  function getItemReorder(it) {
    return Number(it?.ReorderLevel ?? it?.ReorderLevelKg ?? 0);
  }

  function getItemPrice(it) {
    return Number(it?.UnitPrice ?? it?.PricePerKg ?? 0);
  }

  function formatDualQtySummary(rows, qtyKey) {
    const kb = KB();
    let totalPcs = 0;
    let totalKg = 0;
    (rows || []).forEach((r) => {
      const q = Number(r[qtyKey] ?? r.quantity ?? r.Quantity ?? r.WeightKg ?? 0);
      const unit = kb.getBillingUnit(r.billingUnit || r.BillingUnit || r);
      if (kb.isPieceUnit(unit)) totalPcs += q;
      else totalKg += q;
    });
    const parts = [];
    if (totalPcs > 0) parts.push(kb.fmtQty(totalPcs, 'Piece'));
    if (totalKg > 0) parts.push(kb.fmtQty(totalKg, 'Kg'));
    return parts.length ? parts.join(' + ') : '0 items';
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

  function buildPosSalesInvoiceHtml(detail) {
    const kb = KB();
    const sale = detail.sale || detail;
    const items = detail.items || sale.items || [];
    const createdInv = detail.createdInvoice
      || detail.linkedInvoice
      || (sale.LinkedInvoiceNo ? { InvoiceNo: sale.LinkedInvoiceNo, DueDate: sale.LinkedInvoiceDueDate } : null)
      || (sale.InvoiceNo ? { InvoiceNo: sale.InvoiceNo, DueDate: sale.DueDate } : null);
    const custTin = (sale.CustomerTIN || sale.TIN || '').trim();
    const custAddress = (sale.CustomerAddress || sale.Address || '').trim();
    const customerDisplay = sale.CustomerDisplayName || sale.CustomerName || sale.WalkInCustomerName || 'Walk-In Customer';
    const salesmanDisplay = sale.SalesmanName && String(sale.SalesmanName).trim() ? String(sale.SalesmanName).trim() : '';
    const vatRate = Number(sale.VATRate ?? 12);
    const isExempt = vatRate === 0;
    const totalAmount = Number(sale.TotalAmount || 0);
    const ewtAmount = Number(sale.WithholdingTax || 0);
    const netDue = Math.max(0, Math.round((totalAmount - ewtAmount) * 100) / 100);
    const qtySummary = formatDualQtySummary(items, 'Quantity');

    return `
      <div class="pos-receipt-doc" style="font-family:'Cascadia Code','Consolas',monospace,sans-serif;color:#0F172A;max-width:400px;margin:0 auto;padding:16px;background:#FFF;">
        <div style="text-align:center;border-bottom:2px dashed #334155;padding-bottom:10px;margin-bottom:10px;">
          <div style="font-size:15px;font-weight:800;color:#1B365D;font-family:var(--font-sans);">MAYER STEEL PIPE CORPORATION</div>
          <div style="font-size:10.5px;color:#475569;margin-top:2px;">333 T. Santiago St., Bo. Lingunan, Valenzuela City</div>
          <div style="font-size:10.5px;color:#64748B;">VAT Reg. TIN: 000-418-290-000</div>
          <div style="margin-top:7px;display:inline-block;background:#1B365D;color:#FFF;padding:3px 12px;border-radius:4px;font-size:12.5px;font-weight:800;letter-spacing:1.2px;font-family:var(--font-sans);">SALES INVOICE</div>
          <div style="font-size:14px;font-weight:700;color:#C86D1F;margin-top:4px;">${kb.esc(sale.ReceiptNo)}</div>
        </div>

        <div style="font-size:11.5px;margin-bottom:10px;line-height:1.55;">
          <div><strong>Date:</strong> ${kb.fmtDateTime(sale.SaleDate)}</div>
          <div><strong>Customer Name:</strong> <strong style="color:#1B365D;">${kb.esc(customerDisplay)}</strong></div>
          <div><strong>TIN:</strong> ${custTin ? kb.esc(custTin) : '<span style="color:#94A3B8;">______________________</span>'}</div>
          <div><strong>Address:</strong> ${custAddress ? kb.esc(custAddress) : '<span style="color:#94A3B8;">______________________</span>'}</div>
          ${salesmanDisplay ? `<div><strong>Salesman / Agent:</strong> ${kb.esc(salesmanDisplay)}</div>` : ''}
          <div><strong>Payment Method:</strong> ${kb.esc(sale.PaymentMethod)}${sale.PaymentReference ? ' (' + kb.esc(sale.PaymentReference) + ')' : ''}</div>
          ${createdInv?.InvoiceNo ? `<div style="color:#1B365D;font-weight:700;"><strong>Credit Invoice:</strong> ${kb.esc(createdInv.InvoiceNo)}${createdInv.DueDate ? ' (Due ' + kb.fmtDate(createdInv.DueDate) + ')' : ''}</div>` : ''}
        </div>

        <table style="width:100%;border-collapse:collapse;font-size:11px;border-top:1px dashed #334155;border-bottom:1px dashed #334155;margin-bottom:10px;">
          <thead>
            <tr>
              <th style="text-align:left;padding:5px 2px;">Item</th>
              <th style="text-align:right;padding:5px 2px;">Qty</th>
              <th style="text-align:right;padding:5px 2px;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${items.map((it) => {
              const unit = kb.getBillingUnit(it);
              const qty = Number(it.Quantity ?? it.WeightKg ?? 0);
              const rate = Number(it.UnitPrice ?? it.PricePerKg ?? 0);
              const specs = kb.fmtSteelSpecs(it);
              return `
                <tr>
                  <td style="padding:4px 2px;">
                    <div style="font-weight:700;">${kb.esc(it.ItemCode || '')} ${kb.esc(it.ItemName || '')}</div>
                    ${specs && specs !== 'Standard Steel Spec' ? `<div style="font-size:9.5px;color:#475569;">${kb.esc(specs)}</div>` : ''}
                    <div style="font-size:10px;color:#64748B;">@ ${kb.fmtUnitPrice(rate, unit)}${it.BatchNo ? ' · ' + kb.esc(it.BatchNo) : ''}</div>
                  </td>
                  <td style="text-align:right;padding:4px 2px;vertical-align:top;white-space:nowrap;">${kb.fmtQty(qty, unit)}</td>
                  <td style="text-align:right;padding:4px 2px;vertical-align:top;font-weight:700;white-space:nowrap;">${kb.fmtPeso(it.LineTotal)}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>

        <div style="font-size:11.5px;line-height:1.6;">
          <div style="display:flex;justify-content:space-between;">
            <span>Total Qty:</span><span>${kb.esc(qtySummary)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;">
            <span>${isExempt ? 'VAT-Exempt Sales (0%):' : 'Vatable Sales (Net of 12% VAT):'}</span><span>${kb.fmtPeso(sale.Subtotal)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;">
            <span>${isExempt ? 'BIR VAT (0% — Exempt):' : '12% VAT Included:'}</span><span>${kb.fmtPeso(sale.VATAmount)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:${ewtAmount > 0 ? '12.5px' : '15px'};font-weight:800;border-top:2px solid #1B365D;margin-top:6px;padding-top:6px;color:#1B365D;">
            <span>${isExempt ? 'TOTAL (VAT-EXEMPT):' : 'TOTAL (12% VAT-INCL.):'}</span><span>${kb.fmtPeso(totalAmount)}</span>
          </div>
          ${ewtAmount > 0 ? `
            <div style="display:flex;justify-content:space-between;color:#9A3412;">
              <span>Less: 1% EWT (BIR Form 2307):</span><span>-${kb.fmtPeso(ewtAmount)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:15px;font-weight:800;border-top:1px dashed #334155;margin-top:4px;padding-top:5px;color:#1B365D;">
              <span>NET COLLECTIBLE / DUE:</span><span>${kb.fmtPeso(netDue)}</span>
            </div>
          ` : ''}
          ${sale.PaymentMethod === 'Cash' && sale.AmountTendered != null ? `
            <div style="display:flex;justify-content:space-between;margin-top:4px;">
              <span>Cash Tendered:</span><span>${kb.fmtPeso(sale.AmountTendered)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;font-weight:700;color:#0F766E;">
              <span>Change:</span><span>${kb.fmtPeso(sale.ChangeAmount || 0)}</span>
            </div>
          ` : ''}
        </div>

        <div style="margin-top:18px;padding-top:10px;border-top:1px dashed #334155;font-size:10.5px;text-align:center;color:#334155;font-family:var(--font-sans);">
          <div style="max-width:240px;margin:0 auto;">
            <div style="border-bottom:1px solid #475569;height:26px;margin-bottom:4px;"></div>
            <div style="font-weight:700;color:#1B365D;">Received By</div>
            <div style="font-size:9.5px;color:#64748B;">(Customer Printed Name &amp; Signature)</div>
          </div>
        </div>

        <div style="text-align:center;margin-top:10px;font-size:10px;color:#64748B;font-family:var(--font-sans);">
          <div>Thank you for your business with Mayer Steel Pipe Corporation!</div>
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
      qtyInput: '',
      customerId: '',
      walkInCustomerName: '',
      walkInCustomerTin: '',
      walkInCustomerAddress: '',
      salesmanName: '',
      paymentMethod: 'Cash',
      paymentReference: '',
      amountTendered: '',
      applyEwt: false,
      ewtManual: null, // null = auto 1% of Vatable Sales
      scalePort: null,
      scaleReader: null,
      scaleReading: false,
      scaleStatusText: 'Ready — Enter piece count or kg weight, connect USB scale (for Kg items), or click Simulate',
      scaleStatusTone: 'idle', // 'idle' | 'connected' | 'simulated' | 'warning'
      historySearch: '',
      historyMethod: 'All'
    };

    container.innerHTML = `
      <div class="screen-section" id="pos-screen">
        <div class="tabs" id="pos-tabs">
          ${isBilling ? `<button class="tab-btn ${state.tab === 'counter' ? 'active' : ''}" data-tab="counter">POS Counter (Pipes &amp; Scale)</button>` : ''}
          <button class="tab-btn ${state.tab === 'history' ? 'active' : ''}" data-tab="history">Recent POS Sales &amp; Reprint Sales Invoice</button>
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

    function getCartQtyForItem(itemId) {
      const found = state.cart.find((c) => Number(c.itemId) === Number(itemId));
      return found ? Number(found.quantity || 0) : 0;
    }

    function pickBestInStockItem(preferUnit) {
      const pool = preferUnit
        ? state.catalog.filter((i) => getItemUnit(i) === preferUnit)
        : state.catalog;
      const withRoom = pool.find((i) => {
        const minNeed = kb.isPieceUnit(getItemUnit(i)) ? 1 : 0.01;
        return (getItemStock(i) - getCartQtyForItem(i.ItemID)) >= minNeed;
      });
      if (withRoom) return withRoom;
      const anyStock = pool.find((i) => getItemStock(i) > 0);
      return anyStock || pool[0] || state.catalog[0] || null;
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

    async function openSalesInvoiceModal(saleId, preloadedDetail = null) {
      let detail = preloadedDetail;
      if (!detail) {
        kb.openModal({
          title: 'Counter Sales Invoice',
          size: 'md',
          bodyHtml: '<div class="loading-box"><div class="spinner"></div><span>Loading Sales Invoice...</span></div>'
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
      const salesInvoiceHtml = buildPosSalesInvoiceHtml(detail);

      kb.openModal({
        title: `Counter Sales Invoice — ${sale.ReceiptNo}`,
        size: 'md',
        bodyHtml: `
          ${createdInv?.InvoiceNo ? `
            <div class="alert alert-info" style="font-size:12.5px;">
              <strong>Credit POS Auto-Invoice Created:</strong>
              Immutable invoice <strong class="num">${kb.esc(createdInv.InvoiceNo)}</strong> has been automatically linked to this Credit sale.
            </div>
          ` : ''}
          <div style="border:1px solid var(--border-strong);border-radius:10px;padding:12px;background:#F8FAFC;">
            ${salesInvoiceHtml}
          </div>
        `,
        footerHtml: `
          ${createdInv?.InvoiceID ? `<button class="btn btn-outline" id="btn-pos-open-inv">View Linked Invoice</button>` : ''}
          <button class="btn btn-primary" id="btn-print-pos-receipt">Print Thermal Sales Invoice</button>
          <button class="btn btn-secondary" id="btn-print-pos-a4">Print A4 Sales Invoice</button>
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
            kb.printHtml(`Sales Invoice ${sale.ReceiptNo}`, salesInvoiceHtml, 'receipt');
          });
          modalEl.querySelector('#btn-print-pos-a4').addEventListener('click', () => {
            kb.printHtml(`Sales Invoice ${sale.ReceiptNo}`, salesInvoiceHtml, 'a4');
          });
        }
      });
    }

    function getCartTotals() {
      const cust = state.customers.find((c) => Number(c.CustomerID) === Number(state.customerId)) || null;
      const isExempt = Boolean(cust?.IsVATExempt);
      const grossTotal = Math.round(
        state.cart.reduce((s, c) => s + Math.round(Number(c.quantity) * Number(c.unitPrice) * 100) / 100, 0) * 100
      ) / 100;
      const vat = kb.computeVatInclusive(grossTotal, isExempt);
      const autoEwt = Math.round(vat.vatableSales * 0.01 * 100) / 100;
      const ewtAmount = state.applyEwt
        ? (state.ewtManual !== null
          ? Math.round(Math.min(vat.totalAmount, Math.max(0, Number(state.ewtManual) || 0)) * 100) / 100
          : autoEwt)
        : 0;
      const netDue = Math.max(0, Math.round((vat.totalAmount - ewtAmount) * 100) / 100);
      const qtySummary = formatDualQtySummary(state.cart, 'quantity');
      return {
        cust,
        isExempt,
        vatableSales: vat.vatableSales,
        vatRate: vat.vatRate,
        vatAmount: vat.vatAmount,
        totalAmount: vat.totalAmount,
        autoEwt,
        ewtAmount,
        netDue,
        qtySummary
      };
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
          <div class="alert alert-warning" style="margin-bottom:14px;">
            <div>
              <strong>Browser Compatibility Notice</strong><br />
              Direct USB / RS-232 digital weighing scale connections use the browser's <strong>Web Serial API</strong>, which is only available in <strong>Google Chrome or Microsoft Edge</strong> over <code>localhost</code> or <code>HTTPS</code>.
            </div>
          </div>
          <p class="text-sm" style="color:var(--text-secondary);margin-bottom:10px;">
            You are currently running in an environment where <code>navigator.serial</code> is unavailable (for example, Firefox or a plain HTTP LAN IP).
          </p>
          <ul class="text-sm" style="color:var(--text-secondary);padding-left:20px;margin:0;line-height:1.6;">
            <li><strong>Primary Entry (Always Active):</strong> Type piece count (for pipes) or weighed kilograms (for Kg scrap/bulk) directly in the input box.</li>
            <li><strong>Demo Mode:</strong> Click <strong>Use Simulate Scale Read</strong> below to test instant scale capture without physical hardware.</li>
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

      const selUnit = selectedItem ? getItemUnit(selectedItem) : 'Piece';
      const selIsPiece = kb.isPieceUnit(selUnit);
      const hasKgCatalog = state.catalog.some((i) => !kb.isPieceUnit(getItemUnit(i)));
      const pieceItems = state.catalog.filter((i) => kb.isPieceUnit(getItemUnit(i)));
      const kgItems = state.catalog.filter((i) => !kb.isPieceUnit(getItemUnit(i)));

      const totals = getCartTotals();
      const {
        cust,
        isExempt,
        vatableSales,
        vatRate,
        vatAmount,
        totalAmount,
        autoEwt,
        ewtAmount,
        netDue,
        qtySummary
      } = totals;

      const cashTendered = parseFloat(state.amountTendered);
      const hasTender = !Number.isNaN(cashTendered) && state.amountTendered !== '';
      const changeAmt = hasTender ? Math.round((cashTendered - netDue) * 100) / 100 : 0;

      // Nullable CreditLimit — only enforce/warn when a positive fixed limit is set
      const hasFixedLimit = cust && cust.CreditLimit != null && cust.CreditLimit !== '' && Number(cust.CreditLimit) > 0;
      const creditLimitVal = hasFixedLimit ? Number(cust.CreditLimit) : null;
      const currentUnpaidVal = Number(cust?.CurrentUnpaidBalance || 0);
      const projectedCreditVal = Math.round((currentUnpaidVal + totalAmount) * 100) / 100;
      const creditExceeds = state.paymentMethod === 'Credit' && hasFixedLimit && totalAmount > 0
        && projectedCreditVal > creditLimitVal;

      const refCfg = REF_CONFIG[state.paymentMethod] || null;

      function renderItemOption(it) {
        const u = getItemUnit(it);
        const st = getItemStock(it);
        const pr = getItemPrice(it);
        return `
          <option value="${it.ItemID}" ${Number(it.ItemID) === Number(selectedItem?.ItemID) ? 'selected' : ''}>
            [${kb.esc(u)}] ${kb.esc(it.ItemCode)} — ${kb.esc(it.ItemName)} (${kb.fmtQty(st, u)} avail · ${kb.fmtUnitPrice(pr, u)})
          </option>
        `;
      }

      bodyEl.innerHTML = `
        <div class="pos-layout">
          <!-- LEFT COLUMN: Item Picker, Dual-Unit / Scale Panel & Cart -->
          <div>
            <div class="card">
              <div class="card-header">
                <div>
                  <div class="card-title">1. Select Product &amp; Enter Quantity / Weight</div>
                  <div class="card-subtitle">Approved 12% VAT-inclusive weekly pricing (per Piece or per Kg) &bull; FIFO stock deducted at checkout</div>
                </div>
                ${selectedItem ? kb.unitBadge(selUnit) : ''}
              </div>
              <div class="card-body">
                <div class="form-grid-2" style="align-items:end;">
                  <div class="form-group">
                    <label for="pos-item-sel">Steel Product (Active Price Catalog)</label>
                    <select id="pos-item-sel" class="form-control">
                      ${state.catalog.length ? `
                        ${pieceItems.length ? `<optgroup label="Per-Piece Steel Pipes (pcs)">${pieceItems.map(renderItemOption).join('')}</optgroup>` : ''}
                        ${kgItems.length ? `<optgroup label="Per-Kg Scrap &amp; Bulk Steel (kg)">${kgItems.map(renderItemOption).join('')}</optgroup>` : ''}
                      ` : '<option value="">No priced steel items available</option>'}
                    </select>
                  </div>

                  <div class="form-group">
                    <label for="pos-weight-inp" id="pos-qty-label">
                      ${selIsPiece ? 'Quantity (pcs — whole pieces)' : 'Weight (kg — 3 decimal places)'}
                    </label>
                    <div class="flex gap-1">
                      <input type="number" id="pos-weight-inp" class="form-control num"
                        step="${selIsPiece ? '1' : '0.001'}" min="${selIsPiece ? '1' : '0.001'}"
                        value="${kb.esc(state.qtyInput)}"
                        placeholder="${selIsPiece ? '1' : '0.000'}" style="font-size:16px;font-weight:700;text-align:right;" />
                      <button type="button" class="btn btn-primary" id="btn-pos-add-cart">+ Add to Cart</button>
                    </div>
                  </div>
                </div>

                ${selIsPiece ? `
                  <div class="flex gap-1 mt-2 flex-wrap" style="align-items:center;">
                    <span class="text-xs text-muted">Quick pcs:</span>
                    ${[1, 5, 10, 20, 50].map((n) => `
                      <button type="button" class="btn btn-xs btn-secondary pos-quick-pcs" data-pcs="${n}">+${n} pcs</button>
                    `).join('')}
                  </div>
                ` : ''}

                <div id="pos-selected-item-strip" style="margin-top:12px;padding:11px 14px;background:var(--surface-alt);border:1px solid var(--border);border-radius:8px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;font-size:12.5px;">
                  ${selectedItem ? `
                    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                      ${kb.unitBadge(selUnit)}
                      <span class="text-muted">Specs:</span> <strong>${kb.esc(kb.fmtSteelSpecs(selectedItem))}</strong>
                    </div>
                    <div>
                      <span class="text-muted">Approved Rate:</span>
                      <strong class="num text-navy">${kb.fmtUnitPrice(getItemPrice(selectedItem), selUnit)}</strong>
                      <span class="text-xs text-muted">(VAT-Incl.)</span>
                    </div>
                    <div>
                      <span class="text-muted">Available Stock:</span>
                      <strong class="num" style="color:${getItemStock(selectedItem) <= getItemReorder(selectedItem) ? '#DC2626' : '#0F766E'};">
                        ${kb.fmtQty(getItemStock(selectedItem), selUnit)}
                      </strong>
                    </div>
                    <div id="pos-live-line-preview" class="num font-bold text-copper"></div>
                  ` : '<span class="text-muted">No priced steel items loaded.</span>'}
                </div>

                <div class="scale-panel mt-3">
                  <div class="scale-panel-header">
                    <div class="scale-panel-title">
                      ${selIsPiece
                        ? 'Digital Scale Helper (Per-Kg Scrap / Optional Weight Check)'
                        : 'Weighing Input Panel (USB Digital Scale / Manual Kg)'}
                    </div>
                    <div id="pos-scale-status" class="scale-status-pill ${scalePillStyle(state.scaleStatusTone)}">
                      ${kb.esc(state.scaleStatusText)}
                    </div>
                  </div>
                  <div class="scale-panel-help">
                    ${selIsPiece
                      ? `<strong>Per-Piece finished pipe selected:</strong> enter piece count above or click <strong>Simulate Quick Qty</strong>. USB Web Serial digital scale capture is designed for <strong>Per-Kg scrap &amp; reclassified off-spec steel</strong> items${selectedItem?.StandardWeightKg ? ` (standard weight: <strong>${kb.fmtNum(selectedItem.StandardWeightKg, 2)} kg/pc</strong>)` : ''}.`
                      : `<strong>Per-Kg scrap steel selected:</strong> type weight manually in kg (includes offcuts &amp; rusted/QA-rejected pipes reclassified to scrap), connect a USB/RS-232 digital scale via Web Serial API, or click <strong>Simulate Scale Read</strong>.`}
                  </div>
                  <div class="scale-panel-actions">
                    <button type="button" class="btn btn-sm ${state.scaleReading ? 'btn-success' : 'btn-outline'}" id="btn-pos-serial">
                      ${state.scaleReading ? 'USB Scale Connected (Disconnect)' : 'Connect USB Scale (Web Serial)'}
                    </button>
                    <button type="button" class="btn btn-sm btn-primary" id="btn-pos-sim-scale" title="${selIsPiece ? 'Populate a sample piece count for this pipe' : 'Populate a realistic 3-decimal steel weight without physical hardware'}">
                      ${selIsPiece ? 'Simulate Quick Qty (pcs)' : 'Simulate Scale Read (kg)'}
                    </button>
                    ${selIsPiece && hasKgCatalog ? `
                      <button type="button" class="btn btn-sm btn-secondary" id="btn-pos-switch-kg" title="Switch item selector to a per-kg scrap/bulk item for scale weighing">
                        Switch to Scrap (Kg)
                      </button>
                    ` : ''}
                  </div>
                </div>
              </div>
            </div>

            <div class="card">
              <div class="card-header">
                <div class="card-title">2. Counter Cart (${state.cart.length} item${state.cart.length === 1 ? '' : 's'} &bull; <span class="num">${kb.esc(qtySummary)}</span>)</div>
                ${state.cart.length ? `<button type="button" class="btn btn-xs btn-danger-outline" id="btn-pos-clear-cart">Clear Cart</button>` : ''}
              </div>
              <div class="card-body no-pad">
                <div class="table-wrap">
                  <table class="data-table">
                    <thead>
                      <tr>
                        <th>Steel Product</th>
                        <th class="text-right" style="width:145px;">Qty / Weight</th>
                        <th class="text-right">Unit Rate</th>
                        <th class="text-right">Line Total</th>
                        <th style="width:44px;"></th>
                      </tr>
                    </thead>
                    <tbody id="pos-cart-tbody">
                      ${state.cart.length ? state.cart.map((c, idx) => {
                        const isP = kb.isPieceUnit(c.billingUnit);
                        const lineTotal = Math.round(Number(c.quantity) * Number(c.unitPrice) * 100) / 100;
                        return `
                          <tr>
                            <td>
                              <div class="font-semibold text-navy">
                                ${kb.esc(c.itemCode)} — ${kb.esc(c.itemName)} ${kb.unitBadge(c.billingUnit)}
                              </div>
                              <div class="text-xs text-muted">${kb.esc(c.specs)} &bull; Stock: <span class="num">${kb.fmtQty(c.stockQty, c.billingUnit)}</span></div>
                            </td>
                            <td>
                              <div class="flex gap-1" style="align-items:center;">
                                <input type="number" class="form-control num pos-cart-qty" data-idx="${idx}"
                                  step="${isP ? '1' : '0.001'}" min="${isP ? '1' : '0.001'}" max="${c.stockQty}"
                                  value="${isP ? Math.round(Number(c.quantity)) : Number(c.quantity).toFixed(3)}" style="text-align:right;" />
                                <span class="text-xs text-muted" style="min-width:24px;">${kb.unitShort(c.billingUnit)}</span>
                              </div>
                            </td>
                            <td class="num text-right">${kb.fmtUnitPrice(c.unitPrice, c.billingUnit)}</td>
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
                              <div class="empty-state-desc">Select a per-piece steel pipe or per-kg scrap item, enter qty/weight (or simulate), and click <strong>+ Add to Cart</strong>.</div>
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

          <!-- RIGHT COLUMN: Customer, Payment, VAT/EWT & Checkout -->
          <div class="card" style="position:sticky;top:82px;">
            <div class="card-header">
              <div class="card-title">3. Customer &amp; Settlement</div>
              <span class="badge ${isExempt ? 'badge-warning' : 'badge-info'}">${isExempt ? '0% VAT-Exempt' : '12% VAT-Incl.'}</span>
            </div>
            <div class="card-body">
              <div class="form-group mb-3">
                <label for="pos-cust-sel">Customer ${state.paymentMethod === 'Credit' ? '<span class="req">* (Required for Credit)</span>' : '(Optional — blank = Walk-In)'}</label>
                <select id="pos-cust-sel" class="form-control">
                  <option value="">Walk-In Customer (12% VAT-Inclusive)</option>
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
                    Limit: <strong class="num">${kb.esc(kb.fmtCreditLimit(cust.CreditLimit))}</strong>
                  </div>
                ` : ''}
              </div>

              ${!state.customerId ? `
                <div class="form-group mb-2">
                  <label for="pos-walkin-name">Customer Name (for Sales Invoice)</label>
                  <input type="text" id="pos-walkin-name" class="form-control" maxlength="150"
                    value="${kb.esc(state.walkInCustomerName)}"
                    placeholder="Enter customer name for printed Sales Invoice" />
                </div>
                <div class="form-grid-2 mb-3">
                  <div class="form-group" style="margin-bottom:0;">
                    <label for="pos-walkin-tin">TIN Number <span class="text-muted text-xs">(Optional)</span></label>
                    <input type="text" id="pos-walkin-tin" class="form-control num" maxlength="30"
                      value="${kb.esc(state.walkInCustomerTin)}"
                      placeholder="e.g. 123-456-789-000" />
                  </div>
                  <div class="form-group" style="margin-bottom:0;">
                    <label for="pos-walkin-address">Address <span class="text-muted text-xs">(Optional)</span></label>
                    <input type="text" id="pos-walkin-address" class="form-control" maxlength="255"
                      value="${kb.esc(state.walkInCustomerAddress)}"
                      placeholder="Customer address" />
                  </div>
                </div>
              ` : `
                <div class="mb-3" style="padding:8px 11px;background:var(--surface-alt);border:1px solid var(--border);border-radius:8px;font-size:12px;line-height:1.5;">
                  <div><span class="text-muted">TIN:</span> <strong class="num">${kb.esc(cust?.TIN || '—')}</strong></div>
                  <div><span class="text-muted">Address:</span> <strong>${kb.esc(cust?.Address || '—')}</strong></div>
                </div>
              `}

              <div class="form-group mb-3">
                <label for="pos-salesman-name">Salesman / Agent <span class="text-muted text-xs">(Optional)</span></label>
                <input type="text" id="pos-salesman-name" class="form-control" maxlength="100"
                  value="${kb.esc(state.salesmanName)}"
                  placeholder="e.g. Carlo M. Dela Cruz" />
              </div>

              <div class="form-group mb-3">
                <label>Payment Method</label>
                <div class="filter-pills" id="pos-method-pills">
                  ${POS_PAYMENT_METHODS.map((m) => `
                    <button type="button" class="pill-btn ${state.paymentMethod === m ? 'active' : ''}" data-method="${m}">${m}</button>
                  `).join('')}
                </div>
              </div>

              <div class="form-group mb-3" style="padding:9px 11px;background:var(--surface-alt);border:1px solid var(--border);border-radius:8px;">
                <label style="display:flex;align-items:center;gap:8px;margin:0;cursor:pointer;font-size:12.5px;font-weight:600;color:var(--navy);">
                  <input type="checkbox" id="pos-ewt-check" ${state.applyEwt ? 'checked' : ''} />
                  <span>Apply 1% EWT (Goods — BIR Form 2307)</span>
                </label>
                ${state.applyEwt ? `
                  <div class="flex gap-2 mt-2" style="align-items:center;">
                    <label for="pos-ewt-amt" class="text-xs text-muted" style="margin:0;white-space:nowrap;">EWT Amount (₱):</label>
                    <input type="number" id="pos-ewt-amt" class="form-control num" step="0.01" min="0" max="${totalAmount.toFixed(2)}"
                      value="${ewtAmount.toFixed(2)}" style="text-align:right;height:32px;font-weight:700;" />
                    <button type="button" class="btn btn-xs btn-secondary" id="btn-pos-ewt-auto" title="Reset to 1% of Vatable Sales">1% Auto</button>
                  </div>
                  <div class="text-xs text-muted mt-1">
                    Computed at 1% of ${isExempt ? 'VAT-Exempt Sales' : 'Vatable Sales (Net of 12% VAT)'}: <strong class="num">${kb.fmtPeso(autoEwt)}</strong>
                  </div>
                ` : `
                  <div class="text-xs text-muted mt-1">Optional for BIR Top Withholding Agents providing Form 2307.</div>
                `}
              </div>

              ${state.paymentMethod === 'Cash' ? `
                <div class="form-group mb-3">
                  <label for="pos-tendered">Cash Amount Tendered (₱) <span class="req">*</span></label>
                  <input type="number" id="pos-tendered" class="form-control num" step="0.01" min="0"
                    value="${kb.esc(state.amountTendered)}" placeholder="${netDue.toFixed(2)}"
                    style="font-size:17px;font-weight:700;text-align:right;" />
                  <div class="flex gap-1 mt-1 flex-wrap">
                    <button type="button" class="btn btn-xs btn-secondary pos-quick-cash" data-mode="exact" ${netDue <= 0 ? 'disabled' : ''}>Exact</button>
                    <button type="button" class="btn btn-xs btn-secondary pos-quick-cash" data-mode="round1000" ${netDue <= 0 ? 'disabled' : ''}>Round ₱1k</button>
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

              ${refCfg ? `
                <div class="form-group mb-3">
                  <label for="pos-ref-inp">${kb.esc(refCfg.label)} ${refCfg.required ? '<span class="req">*</span>' : ''}</label>
                  <input type="text" id="pos-ref-inp" class="form-control" maxlength="80"
                    value="${kb.esc(state.paymentReference)}" placeholder="${kb.esc(refCfg.placeholder)}" />
                </div>
              ` : ''}

              ${state.paymentMethod === 'Credit' ? `
                <div class="alert alert-info" style="font-size:12.5px;">
                  <strong>Auto-Invoice on Credit Sale:</strong>
                  ${cust
                    ? `Automatically creates an immutable unpaid Sales Invoice due in <strong>${Number(cust.CreditTermDays || 0)} days</strong>.`
                    : `Please select a registered customer above to process a Credit sale.`}
                </div>
                ${creditExceeds ? `
                  <div class="alert alert-danger" style="font-size:12.5px;">
                    <strong>Credit Limit Warning:</strong>
                    Projected balance <strong class="num">${kb.fmtPeso(projectedCreditVal)}</strong>
                    exceeds fixed limit <strong class="num">${kb.fmtPeso(creditLimitVal)}</strong>!
                  </div>
                ` : ''}
              ` : ''}

              <div class="pos-summary-box mb-3">
                <div class="pos-total-row">
                  <span class="text-muted">Cart Quantity</span>
                  <strong class="num">${kb.esc(qtySummary)}</strong>
                </div>
                <div class="pos-total-row">
                  <span class="text-muted">${isExempt ? 'VAT-Exempt Sales (0%)' : 'Vatable Sales (Net of 12% VAT)'}</span>
                  <span class="num">${kb.fmtPeso(vatableSales)}</span>
                </div>
                <div class="pos-total-row">
                  <span class="text-muted">${isExempt ? 'BIR VAT (0% — Exempt)' : '12% VAT Included'}</span>
                  <span class="num">${kb.fmtPeso(vatAmount)}</span>
                </div>
                ${ewtAmount > 0 ? `
                  <div class="pos-total-row" style="border-top:1px dashed var(--border-strong);padding-top:6px;margin-top:4px;">
                    <span class="font-semibold">${isExempt ? 'Invoice Total (VAT-Exempt)' : 'Invoice Total (VAT-Inclusive)'}</span>
                    <strong class="num text-navy">${kb.fmtPeso(totalAmount)}</strong>
                  </div>
                  <div class="pos-total-row" style="color:#9A3412;">
                    <span>Less: 1% EWT (BIR Form 2307)</span>
                    <strong class="num">-${kb.fmtPeso(ewtAmount)}</strong>
                  </div>
                  <div class="pos-total-row grand">
                    <span>NET COLLECTIBLE / DUE</span>
                    <span class="num text-copper">${kb.fmtPeso(netDue)}</span>
                  </div>
                ` : `
                  <div class="pos-total-row grand">
                    <span>${isExempt ? 'TOTAL (VAT-EXEMPT)' : 'TOTAL (12% VAT-INCL.)'}</span>
                    <span class="num text-copper">${kb.fmtPeso(totalAmount)}</span>
                  </div>
                `}
              </div>

              <button type="button" class="btn btn-primary btn-lg btn-block" id="btn-pos-checkout"
                ${!state.cart.length ? 'disabled' : ''}>
                Complete Sale &amp; Print Sales Invoice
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
        const q = parseFloat(weightInp.value) || 0;
        if (q > 0) {
          const est = Math.round(q * getItemPrice(curItem) * 100) / 100;
          const unit = getItemUnit(curItem);
          const estWeightNote = kb.isPieceUnit(unit) && Number(curItem.StandardWeightKg || 0) > 0
            ? ` (~${kb.fmtNum(q * Number(curItem.StandardWeightKg), 1)} kg)`
            : '';
          livePreview.textContent = `Est. Line Total: ${kb.fmtPeso(est)}${estWeightNote}`;
        } else {
          livePreview.textContent = '';
        }
      }

      updateLinePreview();

      if (itemSel) {
        itemSel.addEventListener('change', () => {
          state.selectedItemId = Number(itemSel.value);
          state.qtyInput = '';
          renderCounterTab();
        });
      }

      const switchKgBtn = bodyEl.querySelector('#btn-pos-switch-kg');
      if (switchKgBtn) {
        switchKgBtn.addEventListener('click', () => {
          const kgItem = pickBestInStockItem('Kg');
          if (kgItem) {
            state.selectedItemId = kgItem.ItemID;
            state.qtyInput = '';
            renderCounterTab();
          }
        });
      }

      bodyEl.querySelectorAll('.pos-quick-pcs').forEach((btn) => {
        btn.addEventListener('click', () => {
          const add = Number(btn.dataset.pcs || 0);
          const cur = Math.max(0, Math.round(parseFloat(weightInp.value) || 0));
          const next = cur + add;
          state.qtyInput = String(next);
          if (weightInp) {
            weightInp.value = state.qtyInput;
            triggerPulse(weightInp);
          }
          updateLinePreview();
        });
      });

      if (weightInp) {
        weightInp.addEventListener('input', () => {
          state.qtyInput = weightInp.value;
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
        let unit = target ? getItemUnit(target) : 'Piece';
        let isPiece = kb.isPieceUnit(unit);
        let remainingRoom = target ? (getItemStock(target) - getCartQtyForItem(target.ItemID)) : 0;
        let autoSwitched = false;

        if (!target || remainingRoom < (isPiece ? 1 : 0.01)) {
          const fallback = pickBestInStockItem();
          if (fallback) {
            target = fallback;
            state.selectedItemId = fallback.ItemID;
            unit = getItemUnit(fallback);
            isPiece = kb.isPieceUnit(unit);
            remainingRoom = Math.max(0, getItemStock(fallback) - getCartQtyForItem(fallback.ItemID));
            autoSwitched = true;
          }
        }

        let simulated;
        if (isPiece) {
          const maxPcs = Math.max(1, Math.min(25, Math.floor(remainingRoom > 0 ? remainingRoom * 0.25 : 10)));
          const minPcs = Math.min(3, maxPcs);
          simulated = Math.max(1, Math.floor(minPcs + Math.random() * Math.max(1, maxPcs - minPcs + 1)));
          state.qtyInput = String(simulated);
        } else {
          const safeCap = remainingRoom > 0.05 ? Math.min(185, Math.max(15, remainingRoom * 0.35)) : 125.450;
          const lowBound = Math.min(25, safeCap * 0.45);
          const rawWeight = lowBound + Math.random() * Math.max(2, safeCap - lowBound);
          simulated = Number(Math.min(remainingRoom > 0.01 ? remainingRoom : 185, Math.max(0.5, rawWeight)).toFixed(3));
          state.qtyInput = simulated.toFixed(3);
        }

        const estTotal = Math.round(simulated * getItemPrice(target) * 100) / 100;
        const stdWt = isPiece && Number(target?.StandardWeightKg || 0) > 0
          ? ` (~${kb.fmtNum(simulated * Number(target.StandardWeightKg), 1)} kg)`
          : '';
        state.scaleStatusText = isPiece
          ? `Simulated Quick Qty: ${kb.fmtQty(simulated, 'Piece')}${stdWt} — Ready to Add to Cart`
          : `Simulated Scale Reading: ${kb.fmtQty(simulated, 'Kg')} — Ready to Add to Cart`;
        state.scaleStatusTone = 'simulated';

        if (autoSwitched) {
          renderCounterTab();
        } else {
          if (weightInp) {
            weightInp.value = state.qtyInput;
            triggerPulse(weightInp);
          }
          setScaleStatus(state.scaleStatusText, 'simulated');
          triggerPulse(statusPillEl);
          updateLinePreview();
        }

        const itemLabel = target ? `${target.ItemCode} (${kb.fmtPeso(estTotal)})` : 'selected item';
        kb.toast(
          `${autoSwitched ? 'Auto-selected in-stock item · ' : ''}Captured ${kb.fmtQty(simulated, unit)} for ${itemLabel}. Click "+ Add to Cart".`,
          'success'
        );
      }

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
            kb.toast('Please select a steel product first.', 'warning');
            return;
          }
          const unit = getItemUnit(curItem);
          const isPiece = kb.isPieceUnit(unit);
          const q = parseFloat(weightInp.value);
          if (!(q > 0)) {
            kb.toast(
              isPiece
                ? 'Enter a positive whole piece count (e.g. 5 pcs).'
                : 'Enter a positive weight in kg (or click Simulate Scale Read).',
              'warning'
            );
            weightInp.focus();
            return;
          }
          if (isPiece && !Number.isInteger(q)) {
            kb.toast('Per-piece steel pipes require whole number quantities (no decimals).', 'warning');
            weightInp.focus();
            return;
          }
          const avail = getItemStock(curItem);
          const existing = state.cart.find((c) => Number(c.itemId) === Number(curItem.ItemID));
          const nextQty = (existing ? existing.quantity : 0) + q;
          if (nextQty > avail + 0.0005) {
            kb.toast(`Insufficient FIFO stock for ${curItem.ItemCode}. Available: ${kb.fmtQty(avail, unit)}`, 'error');
            return;
          }
          const cleanQty = isPiece ? Math.round(nextQty) : Number(nextQty.toFixed(3));
          if (existing) {
            existing.quantity = cleanQty;
          } else {
            state.cart.push({
              itemId: curItem.ItemID,
              itemCode: curItem.ItemCode,
              itemName: curItem.ItemName,
              billingUnit: unit,
              specs: kb.fmtSteelSpecs(curItem),
              unitPrice: getItemPrice(curItem),
              stockQty: avail,
              quantity: isPiece ? Math.round(q) : Number(q.toFixed(3))
            });
          }
          state.qtyInput = '';
          if (!state.scaleReading) {
            state.scaleStatusText = `Added ${kb.fmtQty(q, unit)} of ${curItem.ItemCode} to cart — Ready for next item`;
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
            state.scaleStatusText = 'USB Scale disconnected — Manual entry or Simulate ready';
            state.scaleStatusTone = 'idle';
            kb.toast('USB digital scale disconnected.', 'info');
            renderCounterTab();
            return;
          }
          if (typeof navigator === 'undefined' || !('serial' in navigator)) {
            setScaleStatus('Web Serial requires Chrome/Edge on localhost or HTTPS — Use Manual Entry or Simulate', 'warning');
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
                        const cur = getCurrentItem();
                        const curIsPiece = cur && kb.isPieceUnit(getItemUnit(cur));
                        if (curIsPiece) {
                          state.scaleStatusText = `Live Scale Check: ${kg.toFixed(3)} kg (switch to a Kg item to bill by weight)`;
                        } else {
                          state.qtyInput = kg.toFixed(3);
                          state.scaleStatusText = `Live USB Scale Reading: ${kg.toFixed(3)} kg — Ready to Add to Cart`;
                          const inp = bodyEl.querySelector('#pos-weight-inp');
                          if (inp) {
                            inp.value = kg.toFixed(3);
                            triggerPulse(inp);
                            inp.dispatchEvent(new Event('input'));
                          }
                        }
                        state.scaleStatusTone = 'connected';
                        const pill = bodyEl.querySelector('#pos-scale-status');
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
              setScaleStatus('No physical USB scale selected — Manual entry or Simulate ready', 'warning');
              kb.toast(
                "No physical USB weighing scale detected/selected. Type qty/weight manually or click 'Simulate'.",
                'info'
              );
            } else {
              setScaleStatus('USB scale port unavailable — Use Manual Entry or Simulate', 'warning');
              kb.toast(
                "Could not open USB serial port (device may be busy or permissions declined). Use manual entry or click 'Simulate'.",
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
          state.ewtManual = null;
          kb.toast('Counter cart cleared.', 'info');
          renderCounterTab();
        });
      }

      bodyEl.querySelector('#pos-cart-tbody').addEventListener('change', (e) => {
        const qInp = e.target.closest('.pos-cart-qty');
        if (!qInp) return;
        const idx = Number(qInp.dataset.idx);
        const line = state.cart[idx];
        if (!line) return;
        const isPiece = kb.isPieceUnit(line.billingUnit);
        const val = parseFloat(qInp.value);
        if (!(val > 0)) {
          kb.toast('Quantity must be greater than 0.', 'warning');
          renderCounterTab();
          return;
        }
        if (isPiece && !Number.isInteger(val)) {
          kb.toast('Per-piece items require whole numbers.', 'warning');
          renderCounterTab();
          return;
        }
        if (val > line.stockQty + 0.0005) {
          kb.toast(`Exceeds available stock (${kb.fmtQty(line.stockQty, line.billingUnit)}).`, 'error');
          renderCounterTab();
          return;
        }
        line.quantity = isPiece ? Math.round(val) : Number(val.toFixed(3));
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
        state.ewtManual = null;
        renderCounterTab();
      });

      const walkInNameInp = bodyEl.querySelector('#pos-walkin-name');
      if (walkInNameInp) {
        walkInNameInp.addEventListener('input', () => {
          state.walkInCustomerName = walkInNameInp.value;
        });
      }

      const walkInTinInp = bodyEl.querySelector('#pos-walkin-tin');
      if (walkInTinInp) {
        walkInTinInp.addEventListener('input', () => {
          state.walkInCustomerTin = walkInTinInp.value;
        });
      }

      const walkInAddrInp = bodyEl.querySelector('#pos-walkin-address');
      if (walkInAddrInp) {
        walkInAddrInp.addEventListener('input', () => {
          state.walkInCustomerAddress = walkInAddrInp.value;
        });
      }

      const salesmanNameInp = bodyEl.querySelector('#pos-salesman-name');
      if (salesmanNameInp) {
        salesmanNameInp.addEventListener('input', () => {
          state.salesmanName = salesmanNameInp.value;
        });
      }

      bodyEl.querySelector('#pos-method-pills').addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-method]');
        if (!btn) return;
        state.paymentMethod = btn.dataset.method;
        renderCounterTab();
      });

      const ewtChk = bodyEl.querySelector('#pos-ewt-check');
      if (ewtChk) {
        ewtChk.addEventListener('change', () => {
          state.applyEwt = ewtChk.checked;
          if (!state.applyEwt) state.ewtManual = null;
          renderCounterTab();
        });
      }

      const ewtInp = bodyEl.querySelector('#pos-ewt-amt');
      if (ewtInp) {
        ewtInp.addEventListener('change', () => {
          const v = parseFloat(ewtInp.value);
          state.ewtManual = Number.isFinite(v) && v >= 0 ? Math.min(totalAmount, Math.round(v * 100) / 100) : 0;
          renderCounterTab();
        });
      }

      const ewtAutoBtn = bodyEl.querySelector('#btn-pos-ewt-auto');
      if (ewtAutoBtn) {
        ewtAutoBtn.addEventListener('click', () => {
          state.ewtManual = null;
          renderCounterTab();
        });
      }

      const tenderInp = bodyEl.querySelector('#pos-tendered');
      if (tenderInp) {
        tenderInp.addEventListener('input', () => {
          state.amountTendered = tenderInp.value;
          const tVal = parseFloat(state.amountTendered);
          const changeBox = bodyEl.querySelector('#pos-change-box');
          if (changeBox) {
            const valid = !Number.isNaN(tVal) && state.amountTendered !== '';
            const chg = valid ? Math.round((tVal - netDue) * 100) / 100 : 0;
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
            if (netDue <= 0) return;
            state.amountTendered = netDue.toFixed(2);
          } else if (btn.dataset.mode === 'round1000') {
            if (netDue <= 0) return;
            state.amountTendered = (Math.ceil(netDue / 1000) * 1000).toFixed(2);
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
        const latestTotals = getCartTotals();
        if (state.paymentMethod === 'Credit' && !state.customerId) {
          kb.toast('Please select a registered customer for a Credit sale.', 'warning');
          return;
        }
        if (state.paymentMethod === 'Cash') {
          const tVal = parseFloat(state.amountTendered);
          if (Number.isNaN(tVal) || tVal < latestTotals.netDue - 0.001) {
            kb.toast(`Cash tendered must be at least ${kb.fmtPeso(latestTotals.netDue)}.`, 'warning');
            return;
          }
        }
        const curRefCfg = REF_CONFIG[state.paymentMethod];
        if (curRefCfg && curRefCfg.required && !state.paymentReference.trim()) {
          kb.toast(`Please enter a reference number for ${state.paymentMethod}.`, 'warning');
          return;
        }

        checkoutBtn.disabled = true;
        try {
          const payload = {
            customerId: state.customerId ? Number(state.customerId) : null,
            walkInCustomerName: !state.customerId ? (state.walkInCustomerName.trim() || null) : null,
            walkInCustomerTin: !state.customerId ? (state.walkInCustomerTin.trim() || null) : null,
            walkInCustomerAddress: !state.customerId ? (state.walkInCustomerAddress.trim() || null) : null,
            salesmanName: state.salesmanName.trim() || null,
            paymentMethod: state.paymentMethod,
            paymentReference: state.paymentReference.trim() || null,
            amountTendered: state.paymentMethod === 'Cash' ? Number(state.amountTendered) : null,
            applyEwt: Boolean(state.applyEwt),
            withholdingTax: latestTotals.ewtAmount,
            items: state.cart.map((c) => ({ itemId: Number(c.itemId), quantity: Number(c.quantity) }))
          };
          const res = await kb.api('POST', '/pos/sales', payload);
          const recNo = res.sale?.ReceiptNo || res.ReceiptNo || 'POS Sale';
          if (res.creditWarning?.exceeded) {
            kb.toast(`${recNo} completed — NOTE: Customer fixed credit limit exceeded!`, 'warning');
          } else {
            kb.toast(`Sales Invoice ${recNo} issued & FIFO stock deducted!`, 'success');
          }
          if (typeof kb.refreshNotifications === 'function') kb.refreshNotifications();

          // Reset cart & reload catalog/sales
          state.cart = [];
          state.walkInCustomerName = '';
          state.walkInCustomerTin = '';
          state.walkInCustomerAddress = '';
          state.salesmanName = '';
          state.amountTendered = '';
          state.paymentReference = '';
          state.qtyInput = '';
          state.applyEwt = false;
          state.ewtManual = null;
          await loadData();
          renderCounterTab();
          openSalesInvoiceModal(res.sale?.SaleID || res.SaleID, res);
        } catch (err) {
          kb.toast(err.message, 'error');
          checkoutBtn.disabled = false;
        }
      });
    }

    function renderHistoryTab() {
      const methods = ['All', ...POS_PAYMENT_METHODS];
      bodyEl.innerHTML = `
        <div class="card">
          <div class="card-header">
            <div class="toolbar-group">
              <input type="text" id="pos-hist-search" class="search-input" value="${kb.esc(state.historySearch)}" placeholder="Search sales invoice no, customer, salesman..." />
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
                    <th>Sales Invoice No</th>
                    <th>Sale Date &amp; Time</th>
                    <th>Customer</th>
                    <th>Payment Method</th>
                    <th>Linked Invoice</th>
                    <th class="text-right">Total (VAT-Incl.)</th>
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
          if (q && !`${s.ReceiptNo || ''} ${s.CustomerDisplayName || ''} ${s.CustomerName || ''} ${s.WalkInCustomerName || ''} ${s.SalesmanName || ''} ${s.LinkedInvoiceNo || s.InvoiceNo || ''}`.toLowerCase().includes(q)) return false;
          return true;
        });
        countEl.textContent = `${filtered.length} of ${state.sales.length} transaction(s)`;

        tbody.innerHTML = filtered.length ? filtered.map((s) => {
          const ewt = Number(s.WithholdingTax || 0);
          const net = Math.max(0, Number(s.TotalAmount || 0) - ewt);
          const custDisp = s.CustomerDisplayName || s.CustomerName || s.WalkInCustomerName || 'Walk-In Customer';
          return `
            <tr>
              <td class="num font-bold text-navy">${kb.esc(s.ReceiptNo)}</td>
              <td class="num">${kb.fmtDateTime(s.SaleDate)}</td>
              <td>
                <div class="font-semibold">${kb.esc(custDisp)}</div>
                <div class="text-xs text-muted">Cashier: ${kb.esc(s.ProcessedByName || '—')}${s.SalesmanName ? ` &bull; Salesman: ${kb.esc(s.SalesmanName)}` : ''}</div>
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
              <td class="num text-right">
                <div class="font-bold text-navy">${kb.fmtPeso(s.TotalAmount)}</div>
                ${ewt > 0 ? `<div class="text-xs" style="color:#9A3412;">EWT -${kb.fmtPeso(ewt)} · Net ${kb.fmtPeso(net)}</div>` : ''}
              </td>
              <td class="text-right">
                <div class="action-btns">
                  <button type="button" class="btn btn-sm btn-secondary btn-reprint-pos" data-id="${s.SaleID}">Reprint Sales Invoice</button>
                </div>
              </td>
            </tr>
          `;
        }).join('') : '<tr><td colspan="7"><div class="empty-state">No POS sales match this filter.</div></td></tr>';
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
          openSalesInvoiceModal(Number(btn.dataset.id));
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
      if (targetId) openSalesInvoiceModal(targetId);
    }).catch((err) => {
      bodyEl.innerHTML = `<div class="alert alert-danger">${kb.esc(err.message)}</div>`;
      kb.toast(err.message, 'error');
    });
  }

  window.KiloBill.registerScreen('pos', renderPosScreen);
})();

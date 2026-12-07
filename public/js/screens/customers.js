/* ============================================================================
   KiloBill — Screen 3: Customers Management (public/js/screens/customers.js)
   Registers screen: 'customers'
   Features: Search, Active/Inactive filter, Live Credit Utilization bars,
             Add/Edit Customer (0/15/30/60d terms, VAT-Exempt), Deactivate/
             Reactivate, Customer Detail Modal (openId deep-link), CSV Import
             + Sample CSV Template download.
   ============================================================================ */
(function () {
  'use strict';

  const KB = () => window.KiloBill;

  function fmtTerms(days) {
    const d = Number(days) || 0;
    return d === 0 ? 'Cash (0d)' : `${d} Days`;
  }

  function parseCsvRows(text) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    const cleaned = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

    for (let i = 0; i < cleaned.length; i++) {
      const ch = cleaned[i];
      if (inQuotes) {
        if (ch === '"' && cleaned[i + 1] === '"') {
          field += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ',') {
          row.push(field.trim());
          field = '';
        } else if (ch === '\n') {
          row.push(field.trim());
          if (row.some((cell) => cell !== '')) rows.push(row);
          row = [];
          field = '';
        } else {
          field += ch;
        }
      }
    }
    if (field !== '' || row.length > 0) {
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) rows.push(row);
    }
    return rows;
  }

  function mapCsvToCustomers(csvText) {
    const raw = parseCsvRows(csvText);
    if (raw.length < 2) return { items: [], errors: ['CSV must include a header row and at least one customer row.'] };

    const headers = raw[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
    const colIndex = (candidates) => {
      for (const c of candidates) {
        const idx = headers.indexOf(c);
        if (idx !== -1) return idx;
      }
      return -1;
    };

    const idxCode = colIndex(['customercode', 'code']);
    const idxName = colIndex(['customername', 'name', 'company', 'companyname']);
    const idxContact = colIndex(['contactperson', 'contact']);
    const idxPhone = colIndex(['contactnumber', 'phone', 'mobile', 'tel']);
    const idxEmail = colIndex(['email', 'emailaddress']);
    const idxAddress = colIndex(['address', 'location']);
    const idxTin = colIndex(['tin', 'taxid']);
    const idxTerms = colIndex(['credittermdays', 'terms', 'creditterms', 'termdays']);
    const idxLimit = colIndex(['creditlimit', 'limit']);
    const idxVat = colIndex(['isvatexempt', 'vatexempt', 'vat']);

    if (idxName === -1) {
      return { items: [], errors: ['Missing required column header: CustomerName (or Name).'] };
    }

    const items = [];
    const errors = [];
    const allowedTerms = [0, 15, 30, 60];

    for (let r = 1; r < raw.length; r++) {
      const cols = raw[r];
      const get = (idx) => (idx >= 0 && idx < cols.length ? cols[idx].trim() : '');
      const name = get(idxName);
      if (!name) {
        errors.push(`Row ${r + 1}: CustomerName is empty.`);
        continue;
      }

      const rawTerms = get(idxTerms);
      const creditTermDays = rawTerms === '' ? 0 : parseInt(rawTerms.replace(/[^0-9]/g, ''), 10);
      if (!allowedTerms.includes(creditTermDays)) {
        errors.push(`Row ${r + 1} (${name}): CreditTermDays "${rawTerms}" is invalid (must be 0, 15, 30, or 60).`);
        continue;
      }

      const rawLimit = get(idxLimit).replace(/[₱,\s]/g, '');
      const creditLimit = rawLimit === '' ? null : parseFloat(rawLimit);
      if (creditLimit !== null && (Number.isNaN(creditLimit) || creditLimit < 0)) {
        errors.push(`Row ${r + 1} (${name}): CreditLimit "${get(idxLimit)}" must be blank or >= 0.`);
        continue;
      }

      const rawVat = get(idxVat).toLowerCase();
      const isVATExempt = ['1', 'true', 'yes', 'exempt', 'vat-exempt', 'y'].includes(rawVat);

      items.push({
        CustomerCode: get(idxCode) || undefined,
        CustomerName: name,
        ContactPerson: get(idxContact) || null,
        ContactNumber: get(idxPhone) || null,
        Email: get(idxEmail) || null,
        Address: get(idxAddress) || null,
        TIN: get(idxTin) || null,
        CreditTermDays: creditTermDays,
        CreditLimit: creditLimit,
        IsVATExempt: isVATExempt
      });
    }

    return { items, errors };
  }

  function renderCreditBar(unpaid, limit) {
    const kb = KB();
    const bal = Math.max(0, Number(unpaid) || 0);
    if (limit === null || limit === undefined || limit === '') {
      return `
        <div class="credit-cell" style="min-width:190px;">
          <div class="flex justify-between items-center gap-1">
            <span class="num font-semibold text-navy">${kb.fmtPeso(bal)}</span>
            <span class="badge badge-info" style="font-size:10px;padding:1px 6px;">No Fixed Limit</span>
          </div>
          <div class="text-muted text-xs mt-1">Open account (limit optional · V18)</div>
        </div>`;
    }
    const lim = Math.max(0, Number(limit) || 0);
    if (lim <= 0) {
      return `
        <div class="credit-cell" style="min-width:190px;">
          <div class="flex justify-between items-center gap-1">
            <span class="num font-semibold text-navy">${kb.fmtPeso(bal)}</span>
            <span class="badge badge-neutral" style="font-size:10px;padding:1px 6px;">Cash Only</span>
          </div>
          <div class="text-muted text-xs num mt-1">Limit: ₱0.00 (No Credit Line)</div>
        </div>`;
    }
    const pct = Math.min(100, Math.round((bal / lim) * 100));
    const actualPct = Math.round((bal / lim) * 100);
    const fillCls = bal > lim || actualPct >= 90 ? 'danger' : actualPct >= 75 ? 'warning' : 'success';
    const warnTag = bal > lim
      ? `<span class="badge badge-danger" style="font-size:10px;padding:1px 6px;">OVER (${actualPct}%)</span>`
      : actualPct >= 90
        ? `<span class="badge badge-warning" style="font-size:10px;padding:1px 6px;">${actualPct}% Near</span>`
        : `<span class="text-muted text-xs num font-semibold">${actualPct}%</span>`;

    return `
      <div class="credit-cell" style="min-width:205px;">
        <div class="flex justify-between items-center gap-1 mb-1">
          <span class="num text-xs">
            <strong style="color:${bal > lim || actualPct >= 90 ? '#DC2626' : 'var(--navy)'};">${kb.fmtPeso(bal)}</strong>
            <span class="text-muted"> / ${kb.fmtPeso(lim)}</span>
          </span>
          ${warnTag}
        </div>
        <div class="progress-bar">
          <div class="progress-fill ${fillCls}" style="width:${pct}%;"></div>
        </div>
      </div>`;
  }

  function renderCustomerScreen(container, params) {
    const kb = KB();
    const canEdit = kb.hasRole('Billing Clerk');
    const state = {
      q: '',
      active: 'all',
      customers: [],
      loading: true
    };

    container.innerHTML = `
      <div class="screen-section" id="customers-screen">
        <div class="screen-guide-bar">
          <div class="screen-guide-text">
            <strong>Customer Master &amp; Credit Exposure:</strong>
            Maintain Mayer Steel buyers (hardware, contractors, government &amp; walk-in individuals), credit terms (Cash / 15 / 30 / 60 days), optional credit limits (<em>blank = No Fixed Limit</em> per V18), BIR VAT-Exempt classification (V10), and bulk Excel/CSV import.
          </div>
          <div class="screen-guide-badges">
            <span class="req-pill">V10 · V18 · S3</span>
            <span class="req-pill copper">REQ076 CSV Import</span>
          </div>
        </div>

        <div class="kpi-grid" id="cust-kpis"></div>

        <div class="card">
          <div class="card-header">
            <div class="toolbar-group">
              <input type="text" id="cust-search" class="search-input" placeholder="Search code, name, contact, TIN..." style="min-width:260px;" />
              <div class="filter-pills" id="cust-active-pills">
                <button class="pill-btn active" data-active="all">All</button>
                <button class="pill-btn" data-active="1">Active</button>
                <button class="pill-btn" data-active="0">Inactive</button>
              </div>
            </div>
            <div class="toolbar-group">
              ${canEdit ? `
                <button class="btn btn-secondary" id="btn-import-csv">Import CSV</button>
                <button class="btn btn-primary" id="btn-add-customer">+ Add Customer</button>
              ` : `<span class="badge badge-info">Read-Only View</span>`}
            </div>
          </div>
          <div class="card-body no-pad">
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Contact &amp; TIN</th>
                    <th>Credit Terms</th>
                    <th>Credit Utilization (Used / Limit)</th>
                    <th>VAT Classification</th>
                    <th>Status</th>
                    <th class="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody id="cust-tbody">
                  <tr><td colspan="7" style="text-align:center;padding:28px;color:#64748B;">Loading customers...</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;

    const kpiEl = container.querySelector('#cust-kpis');
    const tbody = container.querySelector('#cust-tbody');
    const searchInput = container.querySelector('#cust-search');
    const pillsWrap = container.querySelector('#cust-active-pills');

    async function loadCustomers() {
      state.loading = true;
      try {
        const qs = new URLSearchParams();
        if (state.q.trim()) qs.set('q', state.q.trim());
        qs.set('active', state.active);
        const res = await kb.api('GET', `/customers?${qs.toString()}`);
        state.customers = Array.isArray(res) ? res : (res.customers || res.data || []);
        renderKpis();
        renderTable();
      } catch (err) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:24px;color:#DC2626;">${kb.esc(err.message)}</td></tr>`;
        kb.toast(err.message, 'error');
      } finally {
        state.loading = false;
      }
    }

    function renderKpis() {
      const list = state.customers;
      const total = list.length;
      const activeCount = list.filter((c) => Boolean(c.IsActive)).length;
      const totalUnpaid = list.reduce((s, c) => s + (Number(c.CurrentUnpaidBalance) || 0), 0);
      const noLimitCount = list.filter((c) => c.CreditLimit === null || c.CreditLimit === undefined || c.CreditLimit === '').length;
      const nearLimitCount = list.filter((c) => {
        if (c.CreditLimit === null || c.CreditLimit === undefined || c.CreditLimit === '') return false;
        const lim = Number(c.CreditLimit) || 0;
        const bal = Number(c.CurrentUnpaidBalance) || 0;
        return lim > 0 && bal / lim >= 0.9;
      }).length;
      const vatExemptCount = list.filter((c) => Boolean(c.IsVATExempt)).length;

      kpiEl.innerHTML = `
        <div class="kpi-card">
          <div class="kpi-label">Total Customers</div>
          <div class="kpi-value num">${total}</div>
          <div class="kpi-sub">${activeCount} active &bull; ${noLimitCount} no fixed limit</div>
        </div>
        <div class="kpi-card accent-copper">
          <div class="kpi-label">Total Unpaid Exposure</div>
          <div class="kpi-value num">${kb.fmtPeso(totalUnpaid)}</div>
          <div class="kpi-sub">Live from vw_InvoiceBalance</div>
        </div>
        <div class="kpi-card ${nearLimitCount > 0 ? 'accent-danger' : 'accent-success'}">
          <div class="kpi-label">Near / Over Credit Limit</div>
          <div class="kpi-value num">${nearLimitCount}</div>
          <div class="kpi-sub">&ge; 90% of fixed limit (optional)</div>
        </div>
        <div class="kpi-card accent-info">
          <div class="kpi-label">VAT-Exempt Accounts</div>
          <div class="kpi-value num">${vatExemptCount}</div>
          <div class="kpi-sub">Government Project / Exempt (0% VAT)</div>
        </div>
      `;
    }

    function renderTable() {
      if (!state.customers.length) {
        tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state"><div class="empty-state-title">No customers match your filter</div><div class="empty-state-desc">Try clearing the search query or switching Active/Inactive filters.</div></div></td></tr>`;
        return;
      }

      tbody.innerHTML = state.customers.map((c) => {
        const active = Boolean(c.IsActive);
        const vatExempt = Boolean(c.IsVATExempt);
        return `
          <tr data-id="${c.CustomerID}">
            <td>
              <div class="font-semibold text-navy cust-open-link" data-id="${c.CustomerID}" style="cursor:pointer;">
                ${kb.esc(c.CustomerName)}
              </div>
              <div class="text-muted text-xs num">${kb.esc(c.CustomerCode)} ${c.Address ? '&bull; ' + kb.esc(c.Address) : ''}</div>
            </td>
            <td>
              <div>${kb.esc(c.ContactPerson || '—')}</div>
              <div class="text-muted text-xs">${kb.esc(c.ContactNumber || 'No phone')}${c.TIN ? ' &bull; TIN: ' + kb.esc(c.TIN) : ''}</div>
            </td>
            <td>
              <span class="badge ${Number(c.CreditTermDays) === 0 ? 'badge-neutral' : 'badge-navy'}">${kb.esc(fmtTerms(c.CreditTermDays))}</span>
            </td>
            <td>${renderCreditBar(c.CurrentUnpaidBalance, c.CreditLimit)}</td>
            <td>
              ${vatExempt
                ? '<span class="badge badge-warning">VAT-Exempt (Govt / Exempt)</span>'
                : '<span class="badge badge-info">12% VAT-Inclusive</span>'}
            </td>
            <td>${kb.statusBadge(active ? 'Active' : 'Inactive')}</td>
            <td class="text-right">
              <div class="action-btns">
                <button class="btn btn-sm btn-secondary btn-view-cust" data-id="${c.CustomerID}">View</button>
                ${canEdit ? `
                  <button class="btn btn-sm btn-secondary btn-edit-cust" data-id="${c.CustomerID}">Edit</button>
                  <button class="btn btn-sm ${active ? 'btn-danger-outline' : 'btn-success'} btn-toggle-cust" data-id="${c.CustomerID}" data-active="${active ? '1' : '0'}">
                    ${active ? 'Deactivate' : 'Reactivate'}
                  </button>
                ` : ''}
              </div>
            </td>
          </tr>
        `;
      }).join('');
    }

    async function openDetailModal(customerId) {
      kb.openModal({
        title: 'Customer Profile & Account History',
        size: 'lg',
        bodyHtml: '<div class="loading-box"><div class="spinner"></div><span>Loading customer profile...</span></div>'
      });
      try {
        const data = await kb.api('GET', `/customers/${customerId}`);
        const c = data.customer || data;
        const orders = data.recentOrders || data.orders || [];
        const invoices = data.recentInvoices || data.invoices || [];
        const unpaid = Number(c.CurrentUnpaidBalance ?? data.currentUnpaidBalance ?? 0);
        const hasFixedLimit = c.CreditLimit !== null && c.CreditLimit !== undefined && c.CreditLimit !== '';
        const limitNum = hasFixedLimit ? Number(c.CreditLimit) : null;
        const canSeeSoa = kb.hasRole('Accounting Staff', 'Admin / Management');

        const bodyHtml = `
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;margin-bottom:18px;">
            <div class="card" style="padding:14px;background:#F8FAFC;margin:0;">
              <div class="text-xs text-muted">Customer Identity</div>
              <div style="font-weight:700;font-size:16px;color:#1B365D;margin-top:4px;">${kb.esc(c.CustomerName)}</div>
              <div class="text-xs num" style="margin-top:2px;">Code: <strong>${kb.esc(c.CustomerCode)}</strong> &bull; TIN: ${kb.esc(c.TIN || 'N/A')}</div>
              <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;">
                ${kb.statusBadge(c.IsActive ? 'Active' : 'Inactive')}
                <span class="badge ${c.IsVATExempt ? 'badge-warning' : 'badge-info'}">${c.IsVATExempt ? 'VAT-Exempt (Government Project / Exempt)' : '12% VAT-Inclusive'}</span>
                <span class="badge badge-navy">${kb.esc(fmtTerms(c.CreditTermDays))}</span>
              </div>
            </div>
            <div class="card" style="padding:14px;background:#F8FAFC;margin:0;">
              <div class="text-xs text-muted">Contact Information</div>
              <div style="margin-top:4px;font-weight:600;">${kb.esc(c.ContactPerson || '—')}</div>
              <div class="text-xs" style="margin-top:3px;">Tel/Mobile: ${kb.esc(c.ContactNumber || '—')}</div>
              <div class="text-xs">Email: ${kb.esc(c.Email || '—')}</div>
              <div class="text-xs text-muted" style="margin-top:4px;">${kb.esc(c.Address || 'No address on file')}</div>
            </div>
            <div class="card" style="padding:14px;background:#F8FAFC;margin:0;">
              <div class="text-xs text-muted">Credit Exposure</div>
              <div style="margin-top:6px;">${renderCreditBar(unpaid, c.CreditLimit)}</div>
              ${hasFixedLimit && limitNum > 0 && unpaid > limitNum ? `
                <div class="alert alert-danger" style="margin-top:8px;margin-bottom:0;padding:6px 10px;font-size:12px;">
                  Credit limit exceeded by ${kb.fmtPeso(unpaid - limitNum)}
                </div>
              ` : ''}
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1fr;gap:16px;">
            <div>
              <h4 style="margin:0 0 8px;color:#1B365D;font-size:14px;">Recent Invoices (${invoices.length})</h4>
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Invoice No</th>
                      <th>Date</th>
                      <th>Due Date</th>
                      <th class="text-right">Total</th>
                      <th class="text-right">Remaining</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${invoices.length ? invoices.map((inv) => `
                      <tr>
                        <td><button type="button" class="btn-link num btn-cust-jump-inv" data-inv-id="${inv.InvoiceID}">${kb.esc(inv.InvoiceNo)}</button></td>
                        <td class="num">${kb.fmtDate(inv.InvoiceDate)}</td>
                        <td class="num">${kb.fmtDate(inv.DueDate)}</td>
                        <td class="num text-right">${kb.fmtPeso(inv.TotalAmount)}</td>
                        <td class="num text-right font-semibold">${kb.fmtPeso(Math.max(0, Number(inv.RemainingBalance || 0)))}</td>
                        <td>${kb.statusBadge(inv.PaymentStatus)}</td>
                      </tr>
                    `).join('') : '<tr><td colspan="6" style="text-align:center;color:#64748B;padding:14px;">No invoices yet.</td></tr>'}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h4 style="margin:0 0 8px;color:#1B365D;font-size:14px;">Recent Customer Orders (${orders.length})</h4>
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Order No</th>
                      <th>Date</th>
                      <th>Fulfillment</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${orders.length ? orders.map((o) => `
                      <tr>
                        <td><button type="button" class="btn-link num btn-cust-jump-ord" data-ord-id="${o.OrderID}">${kb.esc(o.OrderNo)}</button></td>
                        <td class="num">${kb.fmtDate(o.OrderDate)}</td>
                        <td>${kb.esc(o.FulfillmentType)}</td>
                        <td>${kb.statusBadge(o.Status)}</td>
                      </tr>
                    `).join('') : '<tr><td colspan="4" style="text-align:center;color:#64748B;padding:14px;">No orders yet.</td></tr>'}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        `;

        const footerHtml = `
          ${canSeeSoa ? `<button class="btn btn-secondary" id="btn-cust-soa">View Statement of Account</button>` : ''}
          ${canEdit ? `<button class="btn btn-primary" id="btn-cust-detail-edit">Edit Customer</button>` : ''}
          <button class="btn btn-secondary" onclick="window.KiloBill.closeModal()">Close</button>
        `;

        kb.openModal({
          title: `${c.CustomerCode} — ${c.CustomerName}`,
          size: 'lg',
          bodyHtml,
          footerHtml,
          onMount: (modalEl) => {
            modalEl.querySelectorAll('.btn-cust-jump-inv').forEach((btn) => {
              btn.addEventListener('click', () => {
                kb.closeModal();
                kb.navigateTo('invoices', { openId: Number(btn.dataset.invId) });
              });
            });
            modalEl.querySelectorAll('.btn-cust-jump-ord').forEach((btn) => {
              btn.addEventListener('click', () => {
                kb.closeModal();
                kb.navigateTo('orders', { openId: Number(btn.dataset.ordId) });
              });
            });
            const soaBtn = modalEl.querySelector('#btn-cust-soa');
            if (soaBtn) {
              soaBtn.addEventListener('click', () => {
                kb.closeModal();
                kb.navigateTo('receivables', { tab: 'soa', customerId: c.CustomerID });
              });
            }
            const editBtn = modalEl.querySelector('#btn-cust-detail-edit');
            if (editBtn) {
              editBtn.addEventListener('click', () => openFormModal(c));
            }
          }
        });
      } catch (err) {
        kb.closeModal();
        kb.toast(err.message, 'error');
      }
    }

    function openFormModal(existing = null) {
      const isEdit = Boolean(existing);
      const bodyHtml = `
        <form id="cust-form" class="form-grid-2">
          <div class="form-group">
            <label>Customer Code ${isEdit ? '' : '<span class="text-muted text-xs">(blank = auto-generate)</span>'}</label>
            <input type="text" name="CustomerCode" class="form-control" maxlength="20"
              value="${kb.esc(existing?.CustomerCode || '')}" placeholder="e.g. CUST-0007" ${isEdit ? 'readonly' : ''} />
          </div>
          <div class="form-group">
            <label>Customer / Company Name <span class="req">*</span></label>
            <input type="text" name="CustomerName" class="form-control" maxlength="150" required
              value="${kb.esc(existing?.CustomerName || '')}" placeholder="e.g. Valenzuela Steel Hardware Corp." />
          </div>
          <div class="form-group">
            <label>Contact Person</label>
            <input type="text" name="ContactPerson" class="form-control" maxlength="100"
              value="${kb.esc(existing?.ContactPerson || '')}" placeholder="Full name" />
          </div>
          <div class="form-group">
            <label>Contact Number</label>
            <input type="text" name="ContactNumber" class="form-control" maxlength="20"
              value="${kb.esc(existing?.ContactNumber || '')}" placeholder="0917-xxx-xxxx" />
          </div>
          <div class="form-group">
            <label>Email Address</label>
            <input type="email" name="Email" class="form-control" maxlength="100"
              value="${kb.esc(existing?.Email || '')}" placeholder="purchasing@company.ph" />
          </div>
          <div class="form-group">
            <label>TIN (BIR Tax ID)</label>
            <input type="text" name="TIN" class="form-control" maxlength="20"
              value="${kb.esc(existing?.TIN || '')}" placeholder="000-123-456-000" />
          </div>
          <div class="form-group" style="grid-column:span 2;">
            <label>Business Address</label>
            <input type="text" name="Address" class="form-control" maxlength="255"
              value="${kb.esc(existing?.Address || '')}" placeholder="Street, Barangay, City, Province" />
          </div>
          <div class="form-group">
            <label>Credit Terms <span class="req">*</span></label>
            <select name="CreditTermDays" class="form-control" required>
              <option value="0" ${Number(existing?.CreditTermDays ?? 0) === 0 ? 'selected' : ''}>Cash (0 Days)</option>
              <option value="15" ${Number(existing?.CreditTermDays) === 15 ? 'selected' : ''}>15 Days</option>
              <option value="30" ${Number(existing?.CreditTermDays) === 30 ? 'selected' : ''}>30 Days</option>
              <option value="60" ${Number(existing?.CreditTermDays) === 60 ? 'selected' : ''}>60 Days</option>
            </select>
          </div>
          <div class="form-group">
            <label>Credit Limit (₱ PHP) <span class="text-muted text-xs">(Optional)</span></label>
            <input type="number" name="CreditLimit" class="form-control num" step="0.01" min="0"
              placeholder="Leave blank for No Fixed Limit"
              value="${existing && existing.CreditLimit !== null && existing.CreditLimit !== undefined && existing.CreditLimit !== '' ? Number(existing.CreditLimit).toFixed(2) : ''}" />
            <div class="form-hint">Leave blank for No Fixed Limit (V18).</div>
          </div>
          <div class="form-group" style="grid-column:span 2;display:flex;align-items:center;gap:10px;padding:10px 12px;background:#FFF4EB;border:1px solid #F3D1B0;border-radius:8px;flex-direction:row;">
            <input type="checkbox" id="chk-vat-exempt" name="IsVATExempt" ${existing?.IsVATExempt ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--copper);" />
            <label for="chk-vat-exempt" style="margin:0;cursor:pointer;">
              <strong>VAT-Exempt (Government Project / Exempt)</strong>
              <span class="text-muted text-xs" style="display:block;">Check for Government projects or BIR VAT-exempt clients (0% VAT per V10). Unchecked uses 12% VAT-inclusive pricing (V8).</span>
            </label>
          </div>
        </form>
      `;

      kb.openModal({
        title: isEdit ? `Edit Customer — ${existing.CustomerCode}` : 'Add New Customer',
        size: 'md',
        bodyHtml,
        footerHtml: `
          <button class="btn btn-secondary" onclick="window.KiloBill.closeModal()">Cancel</button>
          <button class="btn btn-primary" id="btn-save-customer">${isEdit ? 'Save Changes' : 'Create Customer'}</button>
        `,
        onMount: (modalEl) => {
          const form = modalEl.querySelector('#cust-form');
          const saveBtn = modalEl.querySelector('#btn-save-customer');
          saveBtn.addEventListener('click', async () => {
            if (!form.reportValidity()) return;
            const fd = new FormData(form);
            const rawLimit = (fd.get('CreditLimit') || '').trim();
            const parsedLimit = rawLimit === '' ? null : Number(rawLimit);
            const payload = {
              CustomerCode: (fd.get('CustomerCode') || '').trim() || undefined,
              CustomerName: (fd.get('CustomerName') || '').trim(),
              ContactPerson: (fd.get('ContactPerson') || '').trim() || null,
              ContactNumber: (fd.get('ContactNumber') || '').trim() || null,
              Email: (fd.get('Email') || '').trim() || null,
              Address: (fd.get('Address') || '').trim() || null,
              TIN: (fd.get('TIN') || '').trim() || null,
              CreditTermDays: Number(fd.get('CreditTermDays')),
              CreditLimit: parsedLimit,
              IsVATExempt: modalEl.querySelector('#chk-vat-exempt').checked
            };
            saveBtn.disabled = true;
            try {
              if (isEdit) {
                await kb.api('PUT', `/customers/${existing.CustomerID}`, payload);
                kb.toast(`Updated customer ${payload.CustomerName}`, 'success');
              } else {
                await kb.api('POST', '/customers', payload);
                kb.toast(`Created customer ${payload.CustomerName}`, 'success');
              }
              kb.closeModal();
              await loadCustomers();
            } catch (err) {
              kb.toast(err.message, 'error');
              saveBtn.disabled = false;
            }
          });
        }
      });
    }

    function openImportCsvModal() {
      let parsedItems = [];
      const templateHeaders = [
        'CustomerCode', 'CustomerName', 'ContactPerson', 'ContactNumber',
        'Email', 'Address', 'TIN', 'CreditTermDays', 'CreditLimit', 'IsVATExempt'
      ];
      const templateRows = [
        ['', 'North Luzon Pipe & Hardware Inc.', 'Engr. Paolo Cruz', '0917-555-0191', 'paolo@northluzonpipe.ph', 'McArthur Hwy, Meycauayan, Bulacan', '234-567-890-000', '30', '', '0'],
        ['', 'DPWH Region III Infrastructure Project', 'Engr. Maria Elena Bautista', '0918-555-0144', 'ap@dpwh-r3.gov.ph', 'San Fernando, Pampanga', '456-789-012-000', '60', '600000', '1']
      ];
      const sampleCsv = [
        templateHeaders.join(','),
        ',North Luzon Pipe & Hardware Inc.,Engr. Paolo Cruz,0917-555-0191,paolo@northluzonpipe.ph,"McArthur Hwy, Meycauayan, Bulacan",234-567-890-000,30,,0',
        ',DPWH Region III Infrastructure Project,Engr. Maria Elena Bautista,0918-555-0144,ap@dpwh-r3.gov.ph,"San Fernando, Pampanga",456-789-012-000,60,600000,1'
      ].join('\n');

      const bodyHtml = `
        <div style="display:flex;flex-direction:column;gap:14px;">
          <div class="info-callout" style="margin:0;">
            <div class="info-callout-icon">&#8505;</div>
            <div class="info-callout-body">
              <div class="info-callout-title">Bulk Customer Import (REQ076)</div>
              Upload an Excel-exported <code>.csv</code> file or paste CSV rows below. Allowed <strong>CreditTermDays</strong>: <code>0</code>, <code>15</code>, <code>30</code>, or <code>60</code>. Leave <strong>CustomerCode</strong> blank to auto-generate sequentially.
            </div>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
            <input type="file" id="csv-file-input" accept=".csv,text/csv" class="form-control" style="max-width:300px;" />
            <div class="action-btns">
              <button type="button" class="btn btn-sm btn-outline" id="btn-download-sample-csv">Download Sample Template (.csv)</button>
              <button type="button" class="btn btn-sm btn-secondary" id="btn-load-sample-csv">Load Sample Rows</button>
            </div>
          </div>
          <div class="form-group">
            <label>CSV Content</label>
            <textarea id="csv-textarea" class="form-control" rows="5" placeholder="CustomerCode,CustomerName,ContactPerson,ContactNumber,Email,Address,TIN,CreditTermDays,CreditLimit,IsVATExempt"></textarea>
          </div>
          <div id="csv-errors"></div>
          <div id="csv-preview"></div>
        </div>
      `;

      kb.openModal({
        title: 'Import Customers from CSV (REQ076)',
        size: 'lg',
        bodyHtml,
        footerHtml: `
          <button class="btn btn-secondary" onclick="window.KiloBill.closeModal()">Cancel</button>
          <button class="btn btn-primary" id="btn-submit-csv" disabled>Import 0 Customers</button>
        `,
        onMount: (modalEl) => {
          const fileInput = modalEl.querySelector('#csv-file-input');
          const textarea = modalEl.querySelector('#csv-textarea');
          const errorsEl = modalEl.querySelector('#csv-errors');
          const previewEl = modalEl.querySelector('#csv-preview');
          const submitBtn = modalEl.querySelector('#btn-submit-csv');

          function refreshPreview() {
            const text = textarea.value.trim();
            if (!text) {
              parsedItems = [];
              errorsEl.innerHTML = '';
              previewEl.innerHTML = '';
              submitBtn.disabled = true;
              submitBtn.textContent = 'Import 0 Customers';
              return;
            }
            const { items, errors } = mapCsvToCustomers(text);
            parsedItems = items;

            errorsEl.innerHTML = errors.length
              ? `<div class="alert alert-warning" style="font-size:12px;margin:0;"><strong>Validation Notes:</strong><ul style="margin:6px 0 0 18px;">${errors.map((e) => `<li>${kb.esc(e)}</li>`).join('')}</ul></div>`
              : '';

            previewEl.innerHTML = items.length ? `
              <div class="text-xs text-muted" style="margin-bottom:6px;">Preview (${items.length} valid row${items.length > 1 ? 's' : ''}):</div>
              <div class="table-wrap" style="max-height:210px;overflow:auto;">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Customer Name</th>
                      <th>TIN</th>
                      <th>Terms</th>
                      <th class="text-right">Credit Limit</th>
                      <th>VAT</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${items.map((c) => `
                      <tr>
                        <td class="num">${kb.esc(c.CustomerCode || 'Auto')}</td>
                        <td><strong>${kb.esc(c.CustomerName)}</strong></td>
                        <td class="num">${kb.esc(c.TIN || '—')}</td>
                        <td>${kb.esc(fmtTerms(c.CreditTermDays))}</td>
                        <td class="num text-right">${c.CreditLimit === null ? '<span class="badge badge-info">No Fixed Limit</span>' : kb.fmtPeso(c.CreditLimit)}</td>
                        <td>${c.IsVATExempt ? '<span class="badge badge-warning">VAT-Exempt (Govt / Exempt)</span>' : '<span class="badge badge-info">12% VAT-Inc</span>'}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            ` : '';

            submitBtn.disabled = items.length === 0;
            submitBtn.textContent = `Import ${items.length} Customer${items.length === 1 ? '' : 's'}`;
          }

          fileInput.addEventListener('change', (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => {
              textarea.value = String(reader.result || '');
              refreshPreview();
            };
            reader.readAsText(file);
          });

          textarea.addEventListener('input', refreshPreview);

          modalEl.querySelector('#btn-download-sample-csv').addEventListener('click', () => {
            kb.downloadCsv('KiloBill_Customer_Import_Template.csv', templateHeaders, templateRows);
            kb.toast('Sample CSV template downloaded.', 'success');
          });

          modalEl.querySelector('#btn-load-sample-csv').addEventListener('click', () => {
            textarea.value = sampleCsv;
            refreshPreview();
          });

          submitBtn.addEventListener('click', async () => {
            if (!parsedItems.length) return;
            submitBtn.disabled = true;
            try {
              const res = await kb.api('POST', '/customers/import', { customers: parsedItems });
              const count = res.importedCount ?? res.inserted ?? parsedItems.length;
              const skipped = Number(res.skippedCount || 0);
              if (skipped > 0) {
                kb.toast(`Imported ${count} customer(s); skipped ${skipped} duplicate/invalid row(s).`, 'warning');
              } else {
                kb.toast(`Imported ${count} customer record(s) successfully.`, 'success');
              }
              kb.closeModal();
              await loadCustomers();
            } catch (err) {
              kb.toast(err.message, 'error');
              submitBtn.disabled = false;
            }
          });
        }
      });
    }

    // Event wiring
    let searchTimer = null;
    searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.q = searchInput.value;
        loadCustomers();
      }, 220);
    });

    pillsWrap.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-active]');
      if (!btn) return;
      state.active = btn.dataset.active;
      pillsWrap.querySelectorAll('.pill-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      loadCustomers();
    });

    const addBtn = container.querySelector('#btn-add-customer');
    if (addBtn) addBtn.addEventListener('click', () => openFormModal(null));

    const importBtn = container.querySelector('#btn-import-csv');
    if (importBtn) importBtn.addEventListener('click', openImportCsvModal);

    tbody.addEventListener('click', async (e) => {
      const viewBtn = e.target.closest('.btn-view-cust, .cust-open-link');
      if (viewBtn) {
        openDetailModal(Number(viewBtn.dataset.id));
        return;
      }
      const editBtn = e.target.closest('.btn-edit-cust');
      if (editBtn) {
        const cust = state.customers.find((c) => c.CustomerID === Number(editBtn.dataset.id));
        if (cust) openFormModal(cust);
        return;
      }
      const toggleBtn = e.target.closest('.btn-toggle-cust');
      if (toggleBtn) {
        const id = Number(toggleBtn.dataset.id);
        const currentlyActive = toggleBtn.dataset.active === '1';
        const cust = state.customers.find((c) => c.CustomerID === id);
        const actionWord = currentlyActive ? 'deactivate' : 'reactivate';
        if (!window.confirm(`Are you sure you want to ${actionWord} "${cust?.CustomerName || 'this customer'}"? Transaction history will be preserved.`)) {
          return;
        }
        try {
          await kb.api('PATCH', `/customers/${id}/status`, { isActive: !currentlyActive, IsActive: !currentlyActive });
          kb.toast(`Customer ${currentlyActive ? 'deactivated' : 'reactivated'}.`, 'success');
          await loadCustomers();
        } catch (err) {
          kb.toast(err.message, 'error');
        }
      }
    });

    loadCustomers().then(() => {
      const targetId = Number(params?.openId || params?.highlightId);
      if (targetId) {
        openDetailModal(targetId);
      }
    });
  }

  window.KiloBill.registerScreen('customers', renderCustomerScreen);
})();

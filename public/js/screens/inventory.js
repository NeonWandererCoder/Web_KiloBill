/* ============================================================================
   KiloBill — Screen 11: Inventory, FIFO Batches, Releases & Adjustments
   File: public/js/screens/inventory.js
   Registers: 'inventory'
   RBAC: Warehouse Staff (full CRUD, Stock-In, Warehouse Release, Adjustments);
         Admin / Management (read-only Inventory & FIFO view).
   ============================================================================ */
(function () {
  'use strict';

  const KB = () => window.KiloBill;
  const KC = () => window.KiloCharts;

  function formatSpecs(it) {
    const kb = KB();
    return kb && typeof kb.fmtSteelSpecs === 'function' ? kb.fmtSteelSpecs(it) : 'Standard Steel Spec';
  }

  function itemStock(it) {
    return Number(it?.StockQty ?? it?.StockKg ?? 0);
  }

  function itemReorder(it) {
    return Number(it?.ReorderLevel ?? it?.ReorderLevelKg ?? 0);
  }

  function itemPrice(it) {
    return it?.UnitPrice ?? it?.PricePerKg ?? null;
  }

  function triggerPulse(el) {
    if (!el) return;
    el.classList.remove('pulse-highlight');
    void el.offsetWidth;
    el.classList.add('pulse-highlight');
    setTimeout(() => {
      el.classList.remove('pulse-highlight');
    }, 1250);
  }

  /* ==========================================================================
     SHARED MAYER STEEL DAILY STOCK REPORT MODULE
     Used in Inventory -> Daily Stock Report (Warehouse & Admin)
     AND Reports -> Daily Stock Report (Admin / Management)
     ========================================================================== */
  const PRINTER_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>';
  const DOWNLOAD_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>';

  function dsrIsoDaysAgo(days) {
    const d = new Date(Date.now() - days * 86400000);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function dsrFirstOfMonthIso() {
    const kb = KB();
    const today = kb.todayISO();
    return `${today.slice(0, 8)}01`;
  }

  function dsrFormatUpperLongDate(iso) {
    if (!iso) return '';
    const m = String(iso).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(iso);
    if (isNaN(d.getTime())) return String(iso).toUpperCase();
    return d.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    }).toUpperCase();
  }

  function dsrBuildSpecLine(row) {
    const parts = [];
    if (row.NominalSize && String(row.NominalSize).trim()) parts.push(String(row.NominalSize).trim());
    if (row.ScheduleGauge && String(row.ScheduleGauge).trim()) parts.push(String(row.ScheduleGauge).trim());
    if (row.LengthM !== null && row.LengthM !== undefined && Number(row.LengthM) > 0) {
      parts.push(`${Number(row.LengthM).toFixed(2)}m`);
    }
    return parts.length ? parts.join(' · ') : formatSpecs(row);
  }

  function dsrFmtCellNum(val, billingUnit) {
    const kb = KB();
    return kb.fmtQtyPlain(Number(val || 0), billingUnit);
  }

  function dsrFmtCsvNum(val, billingUnit) {
    const n = Number(val || 0);
    if (KB().isPieceUnit(billingUnit)) {
      return Math.abs(n - Math.round(n)) < 0.0005 ? String(Math.round(n)) : n.toFixed(3);
    }
    return n.toFixed(3);
  }

  function dsrUnitLabel(billingUnit) {
    return KB().isPieceUnit(billingUnit) ? 'pcs' : 'kg';
  }

  function dsrBuildPrintHtml(data, opts) {
    const kb = KB();
    const rows = Array.isArray(data.rows) ? data.rows : [];
    const totals = data.totals || {};
    const pieceTot = totals.piece || { count: 0, beginning: 0, production: 0, returnIn: 0, outgoing: 0, ending: 0 };
    const kgTot = totals.kg || { count: 0, beginning: 0, production: 0, returnIn: 0, outgoing: 0, ending: 0 };
    const unitFilter = (opts && opts.unit) || data.unit || 'all';
    const searchQ = (opts && opts.q) || data.query || '';

    const reportDateUpper = dsrFormatUpperLongDate(data.toDate);
    const sameDay = data.fromDate === data.toDate;
    const periodLine = sameDay
      ? reportDateUpper
      : `${reportDateUpper}`;
    const periodSub = sameDay
      ? ''
      : `PERIOD COVERED: ${dsrFormatUpperLongDate(data.fromDate)} TO ${dsrFormatUpperLongDate(data.toDate)}`;

    const scopeParts = [];
    if (unitFilter === 'Piece') scopeParts.push('Finished Pipes (Pieces)');
    else if (unitFilter === 'Kg') scopeParts.push('Scrap & Bulk Steel (Kg)');
    if (searchQ) scopeParts.push(`Filter: "${searchQ}"`);

    const user = kb.getUser() || {};
    const preparedName = data.preparedBy || user.fullName || 'Warehouse Staff';
    const preparedRole = data.preparedByRole || user.roleName || 'Warehouse Staff';

    const showPieceTotal = unitFilter === 'Piece' || (unitFilter === 'all' && pieceTot.count > 0);
    const showKgTotal = unitFilter === 'Kg' || (unitFilter === 'all' && kgTot.count > 0);

    const fmtPrintVal = (val, unit, dashIfZero) => {
      const n = Number(val || 0);
      if (dashIfZero && Math.abs(n) < 0.0005) return '<span style="color:#94A3B8;">—</span>';
      return `${dsrFmtCellNum(n, unit)} <span style="font-size:9px;color:#475569;">${dsrUnitLabel(unit)}</span>`;
    };

    const bodyRowsHtml = rows.length
      ? rows.map((r) => {
          const specText = dsrBuildSpecLine(r);
          const u = r.BillingUnit;
          const adjNote = Number(r.OutgoingAdjust || 0) > 0
            ? `<div style="font-size:8.5px;color:#64748B;">(incl. ${dsrFmtCellNum(r.OutgoingAdjust, u)} adj.)</div>`
            : '';
          return `
            <tr>
              <td>
                <div style="font-weight:700;color:#0F172A;">${kb.esc(r.ItemCode)} &mdash; ${kb.esc(r.ItemName)}</div>
                <div style="font-size:9.5px;color:#475569;">${kb.esc(specText)} &middot; ${kb.esc(r.CategoryName || '')}</div>
              </td>
              <td class="dsr-p-num">${fmtPrintVal(r.BeginningBalance, u, false)}</td>
              <td class="dsr-p-num">${fmtPrintVal(r.IncomingProduction, u, true)}</td>
              <td class="dsr-p-num">${fmtPrintVal(r.IncomingReturn, u, true)}</td>
              <td class="dsr-p-num">${fmtPrintVal(r.OutgoingDelivery, u, true)}${adjNote}</td>
              <td class="dsr-p-num" style="font-weight:700;color:#1B365D;">${fmtPrintVal(r.EndingBalance, u, false)}</td>
            </tr>
          `;
        }).join('')
      : `<tr><td colspan="6" style="text-align:center;padding:18px;color:#64748B;">No active steel items found for the selected filter.</td></tr>`;

    const buildTotalRow = (label, t, unit) => `
      <tr class="dsr-p-total-row">
        <td style="font-weight:800;text-transform:uppercase;letter-spacing:0.03em;">${kb.esc(label)} <span style="font-weight:500;color:#475569;font-size:9.5px;">(${t.count} SKU${t.count === 1 ? '' : 's'})</span></td>
        <td class="dsr-p-num"><strong>${dsrFmtCellNum(t.beginning, unit)} ${dsrUnitLabel(unit)}</strong></td>
        <td class="dsr-p-num"><strong>${dsrFmtCellNum(t.production, unit)} ${dsrUnitLabel(unit)}</strong></td>
        <td class="dsr-p-num"><strong>${dsrFmtCellNum(t.returnIn, unit)} ${dsrUnitLabel(unit)}</strong></td>
        <td class="dsr-p-num"><strong>${dsrFmtCellNum(t.outgoing, unit)} ${dsrUnitLabel(unit)}</strong></td>
        <td class="dsr-p-num" style="color:#1B365D;"><strong>${dsrFmtCellNum(t.ending, unit)} ${dsrUnitLabel(unit)}</strong></td>
      </tr>
    `;

    return `
      <div class="print-doc dsr-print-root">
        <style>
          .dsr-print-root { font-family: "Segoe UI", Arial, sans-serif; color: #0F172A; }
          .dsr-p-masthead { text-align: center; border-bottom: 2.5px solid #1B365D; padding-bottom: 10px; margin-bottom: 12px; }
          .dsr-p-company { font-size: 19px; font-weight: 800; color: #1B365D; letter-spacing: 0.05em; }
          .dsr-p-addr { font-size: 11px; color: #334155; margin-top: 2px; }
          .dsr-p-title { font-size: 14.5px; font-weight: 800; color: #0F172A; letter-spacing: 0.09em; margin-top: 8px; text-transform: uppercase; }
          .dsr-p-date { font-size: 12px; font-weight: 700; color: #C86D1F; letter-spacing: 0.04em; margin-top: 3px; }
          .dsr-p-sub { font-size: 10px; color: #475569; margin-top: 2px; font-weight: 600; }
          .dsr-p-table { width: 100%; border-collapse: collapse; font-size: 10.5px; margin-top: 6px; }
          .dsr-p-table th {
            background: #1B365D !important;
            color: #FFFFFF !important;
            border: 1px solid #1B365D;
            padding: 6px 7px;
            font-size: 9.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.03em;
            text-align: center;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .dsr-p-table th.dsr-p-subhdr {
            background: #274978 !important;
            font-size: 9px;
          }
          .dsr-p-table td {
            border: 1px solid #94A3B8;
            padding: 5.5px 7px;
            vertical-align: middle;
            line-height: 1.3;
          }
          .dsr-p-table tbody tr:nth-child(even) { background: #F8FAFC; }
          .dsr-p-num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
          .dsr-p-total-row td {
            background: #EEF3F9 !important;
            border-top: 2px solid #1B365D !important;
            border-bottom: 1.5px solid #1B365D !important;
            padding: 7px 7px;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .dsr-p-sigs {
            display: flex;
            justify-content: space-between;
            align-items: flex-end;
            gap: 40px;
            margin-top: 28px;
            page-break-inside: avoid;
          }
          .dsr-p-sig-col { width: 250px; font-size: 11px; }
          .dsr-p-sig-label { font-weight: 600; color: #334155; margin-bottom: 30px; }
          .dsr-p-sig-line { border-top: 1px solid #0F172A; padding-top: 5px; font-weight: 700; color: #0F172A; }
          .dsr-p-sig-role { font-size: 10px; color: #475569; margin-top: 1px; }
          .dsr-p-foot {
            margin-top: 14px;
            padding-top: 6px;
            border-top: 1px dashed #CBD5E1;
            display: flex;
            justify-content: space-between;
            font-size: 9px;
            color: #64748B;
          }
        </style>

        <div class="dsr-p-masthead">
          <div class="dsr-p-company">MAYER STEEL PIPE CORP.</div>
          <div class="dsr-p-addr">333 T. Santiago St., Bo. Lingunan, Valenzuela City</div>
          <div class="dsr-p-title">DAILY STOCK REPORT</div>
          <div class="dsr-p-date">${kb.esc(periodLine)}</div>
          ${periodSub ? `<div class="dsr-p-sub">${kb.esc(periodSub)}</div>` : ''}
          ${scopeParts.length ? `<div class="dsr-p-sub">${kb.esc(scopeParts.join(' · '))}</div>` : ''}
        </div>

        <table class="dsr-p-table">
          <thead>
            <tr>
              <th rowspan="2" style="text-align:left;width:38%;">ITEM / DESCRIPTION</th>
              <th rowspan="2" style="width:13%;">BEGINNING BALANCE<br /><span style="font-weight:500;font-size:8.5px;opacity:0.9;">(${kb.esc(kb.fmtDate(data.fromDate))})</span></th>
              <th colspan="2" style="width:22%;">INCOMING</th>
              <th colspan="1" style="width:13%;">OUTGOING</th>
              <th rowspan="2" style="width:14%;">ENDING BALANCE<br /><span style="font-weight:500;font-size:8.5px;opacity:0.9;">(${kb.esc(kb.fmtDate(data.toDate))})</span></th>
            </tr>
            <tr>
              <th class="dsr-p-subhdr">PRODUCTION</th>
              <th class="dsr-p-subhdr">RETURN</th>
              <th class="dsr-p-subhdr">DELIVERY</th>
            </tr>
          </thead>
          <tbody>
            ${bodyRowsHtml}
          </tbody>
          ${rows.length ? `
            <tfoot>
              ${showPieceTotal ? buildTotalRow('TOTAL (PIECES)', pieceTot, 'Piece') : ''}
              ${showKgTotal ? buildTotalRow('TOTAL (SCRAP KG)', kgTot, 'Kg') : ''}
            </tfoot>
          ` : ''}
        </table>

        <div class="dsr-p-sigs">
          <div class="dsr-p-sig-col">
            <div class="dsr-p-sig-label">Prepared by:</div>
            <div class="dsr-p-sig-line">${kb.esc(preparedName)} (${kb.esc(preparedRole)})</div>
            <div class="dsr-p-sig-role">Signature over Printed Name</div>
          </div>
          <div class="dsr-p-sig-col">
            <div class="dsr-p-sig-label">Checked / Noted by:</div>
            <div class="dsr-p-sig-line">&nbsp;</div>
            <div class="dsr-p-sig-role">Warehouse Supervisor / Operations Manager</div>
          </div>
        </div>

        <div class="dsr-p-foot">
          <span>Formula: Ending Balance = Beginning Balance + Production + Return &minus; Delivery</span>
          <span>Generated via KiloBill &middot; ${kb.esc(kb.fmtDateTime(new Date().toISOString()))}</span>
        </div>
      </div>
    `;
  }

  function mountDailyStockReport(targetEl, options) {
    const kb = KB();
    const opts = options && typeof options === 'object' ? options : {};
    const st = opts.state || {
      from: dsrFirstOfMonthIso(),
      to: kb.todayISO(),
      preset: 'mtd',
      unit: 'all',
      q: '',
      data: null
    };
    if (!st.from) st.from = dsrFirstOfMonthIso();
    if (!st.to) st.to = kb.todayISO();
    if (!st.unit) st.unit = 'all';
    if (st.q === undefined || st.q === null) st.q = '';

    targetEl.innerHTML = `
      <div class="dsr-module">
        <style>
          .dsr-table thead th {
            position: static;
            border: 1px solid var(--border-strong);
            padding: 9px 12px;
            vertical-align: middle;
          }
          .dsr-table thead tr.dsr-hdr-top th {
            background: #1B365D;
            color: #FFFFFF;
            border-color: #2A4B7C;
            font-size: 11px;
            letter-spacing: 0.045em;
          }
          .dsr-table thead tr.dsr-hdr-sub th {
            background: #EAF0F7;
            color: #1B365D;
            font-size: 10.5px;
            padding: 7px 12px;
          }
          .dsr-table thead th .dsr-th-date {
            display: block;
            font-size: 10px;
            font-weight: 500;
            opacity: 0.85;
            margin-top: 2px;
            text-transform: none;
            letter-spacing: 0;
          }
          .dsr-table tbody td {
            border-right: 1px solid #EEF2F7;
          }
          .dsr-table tbody td:last-child {
            border-right: none;
          }
          .dsr-table tfoot tr.dsr-total-piece td {
            background: #EDF3FA;
            border-top: 2px solid #1B365D;
            color: #1B365D;
          }
          .dsr-table tfoot tr.dsr-total-kg td {
            background: #FDF4EB;
            border-top: 1.5px solid #C86D1F;
            color: #9A4D0D;
          }
          .dsr-unit-tag {
            font-size: 11px;
            font-weight: 500;
            color: var(--muted);
            margin-left: 2px;
          }
          .dsr-card-footer {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 10px;
            padding: 12px 18px;
            background: #F8FAFC;
            border-top: 1px solid var(--border);
            font-size: 12px;
            color: var(--text-secondary);
          }
        </style>

        <div class="card">
          <div class="card-body" style="padding:14px 18px;">
            <div class="toolbar" style="margin-bottom:10px;">
              <div class="toolbar-group">
                <label class="form-label" for="dsr-from" style="margin:0;">From:</label>
                <input type="date" id="dsr-from" class="form-control" style="width:auto;" value="${kb.esc(st.from)}" />
                <label class="form-label" for="dsr-to" style="margin:0;">To:</label>
                <input type="date" id="dsr-to" class="form-control" style="width:auto;" value="${kb.esc(st.to)}" />
                <button type="button" class="btn btn-navy btn-sm" id="dsr-apply-btn">Generate</button>
                <div class="filter-pills" id="dsr-preset-pills">
                  <button type="button" class="pill-btn ${st.preset === 'today' ? 'active' : ''}" data-preset="today">Today</button>
                  <button type="button" class="pill-btn ${st.preset === 'mtd' ? 'active' : ''}" data-preset="mtd">Month-to-Date</button>
                  <button type="button" class="pill-btn ${st.preset === '30d' ? 'active' : ''}" data-preset="30d">Last 30 Days</button>
                </div>
              </div>
              <div class="toolbar-group">
                <button type="button" class="btn btn-outline btn-sm" id="dsr-csv-btn">${DOWNLOAD_ICON_SVG} Export CSV</button>
                <button type="button" class="btn btn-primary btn-sm" id="dsr-print-btn">${PRINTER_ICON_SVG} Print Daily Stock Report</button>
              </div>
            </div>

            <div class="toolbar" style="margin-bottom:0;padding-top:10px;border-top:1px solid var(--border);">
              <div class="toolbar-group">
                <div class="filter-pills" id="dsr-unit-pills">
                  <button type="button" class="pill-btn ${st.unit === 'all' ? 'active' : ''}" data-unit="all">All</button>
                  <button type="button" class="pill-btn ${st.unit === 'Piece' ? 'active' : ''}" data-unit="Piece">Finished Pipes (pcs)</button>
                  <button type="button" class="pill-btn ${st.unit === 'Kg' ? 'active' : ''}" data-unit="Kg">Scrap Steel (kg)</button>
                </div>
                <input type="text" id="dsr-search" class="search-input" style="min-width:250px;" value="${kb.esc(st.q)}" placeholder="Search item code, pipe name, size, schedule..." />
              </div>
              <div class="text-xs text-muted" id="dsr-scope-label"></div>
            </div>
          </div>
        </div>

        <div id="dsr-content">
          <div class="loading-box"><div class="spinner"></div><span>Computing Daily Stock Report from live movement ledger...</span></div>
        </div>
      </div>
    `;

    const fromInp = targetEl.querySelector('#dsr-from');
    const toInp = targetEl.querySelector('#dsr-to');
    const applyBtn = targetEl.querySelector('#dsr-apply-btn');
    const presetPills = targetEl.querySelector('#dsr-preset-pills');
    const unitPills = targetEl.querySelector('#dsr-unit-pills');
    const searchInp = targetEl.querySelector('#dsr-search');
    const scopeLbl = targetEl.querySelector('#dsr-scope-label');
    const csvBtn = targetEl.querySelector('#dsr-csv-btn');
    const printBtn = targetEl.querySelector('#dsr-print-btn');
    const contentEl = targetEl.querySelector('#dsr-content');

    let reqSeq = 0;
    let searchTimer = null;

    function syncPresetActive() {
      presetPills.querySelectorAll('.pill-btn').forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-preset') === st.preset);
      });
    }

    function syncUnitActive() {
      unitPills.querySelectorAll('.pill-btn').forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-unit') === st.unit);
      });
    }

    async function loadReport() {
      if (st.from && st.to && st.from > st.to) {
        contentEl.innerHTML = `<div class="alert alert-danger">From Date (${kb.esc(st.from)}) cannot be later than To Date (${kb.esc(st.to)}).</div>`;
        return;
      }

      const mySeq = ++reqSeq;
      contentEl.innerHTML = `<div class="loading-box"><div class="spinner"></div><span>Loading Daily Stock Report (${kb.esc(kb.fmtDate(st.from))} &ndash; ${kb.esc(kb.fmtDate(st.to))})...</span></div>`;

      try {
        const qs = new URLSearchParams();
        if (st.from) qs.set('from', st.from);
        if (st.to) qs.set('to', st.to);
        if (st.unit && st.unit !== 'all') qs.set('unit', st.unit);
        if (st.q && st.q.trim()) qs.set('q', st.q.trim());

        const data = await kb.api('GET', `/inventory/daily-stock-report?${qs.toString()}`);
        if (mySeq !== reqSeq) return;
        st.data = data;
        renderReportData(data);
      } catch (err) {
        if (mySeq !== reqSeq) return;
        contentEl.innerHTML = `<div class="alert alert-danger">${kb.esc(err.message)}</div>`;
        kb.toast(err.message, 'error');
      }
    }

    function renderReportData(data) {
      const rows = Array.isArray(data.rows) ? data.rows : [];
      const totals = data.totals || {};
      const pieceTot = totals.piece || { count: 0, beginning: 0, production: 0, returnIn: 0, outgoing: 0, ending: 0, movementCount: 0 };
      const kgTot = totals.kg || { count: 0, beginning: 0, production: 0, returnIn: 0, outgoing: 0, ending: 0, movementCount: 0 };

      const totalMovements = Number(pieceTot.movementCount || 0) + Number(kgTot.movementCount || 0);
      const sameDay = data.fromDate === data.toDate;
      const periodText = sameDay
        ? kb.fmtDate(data.toDate)
        : `${kb.fmtDate(data.fromDate)} – ${kb.fmtDate(data.toDate)}`;

      if (scopeLbl) {
        scopeLbl.textContent = `${rows.length} active SKU${rows.length === 1 ? '' : 's'} · ${periodText}`;
      }

      const showPieceTotal = st.unit === 'Piece' || (st.unit === 'all' && pieceTot.count > 0);
      const showKgTotal = st.unit === 'Kg' || (st.unit === 'all' && kgTot.count > 0);

      const fmtValHtml = (val, unit, optsCell) => {
        const n = Number(val || 0);
        const o = optsCell || {};
        if (o.mutedZero && Math.abs(n) < 0.0005) {
          return '<span class="text-muted">0</span>';
        }
        const numStr = dsrFmtCellNum(n, unit);
        const uLbl = dsrUnitLabel(unit);
        const colorStyle = o.color ? ` style="color:${o.color};"` : '';
        const prefix = o.prefix && n > 0 ? o.prefix : '';
        return `<span class="num ${o.bold ? 'font-bold' : 'font-semibold'}"${colorStyle}>${prefix}${numStr}</span><span class="dsr-unit-tag">${uLbl}</span>`;
      };

      const renderFooterRow = (label, t, unit, rowCls) => `
        <tr class="${rowCls}">
          <td>
            <strong>${kb.esc(label)}</strong>
            <span class="text-xs text-muted" style="font-weight:500;margin-left:6px;">(${t.count} SKU${t.count === 1 ? '' : 's'})</span>
          </td>
          <td class="text-right num">${dsrFmtCellNum(t.beginning, unit)} <span class="dsr-unit-tag">${dsrUnitLabel(unit)}</span></td>
          <td class="text-right num" style="color:#0F766E;">${t.production > 0 ? '+' : ''}${dsrFmtCellNum(t.production, unit)} <span class="dsr-unit-tag">${dsrUnitLabel(unit)}</span></td>
          <td class="text-right num" style="color:#0F766E;">${t.returnIn > 0 ? '+' : ''}${dsrFmtCellNum(t.returnIn, unit)} <span class="dsr-unit-tag">${dsrUnitLabel(unit)}</span></td>
          <td class="text-right num" style="color:#B91C1C;">${t.outgoing > 0 ? '-' : ''}${dsrFmtCellNum(t.outgoing, unit)} <span class="dsr-unit-tag">${dsrUnitLabel(unit)}</span></td>
          <td class="text-right num"><strong>${dsrFmtCellNum(t.ending, unit)}</strong> <span class="dsr-unit-tag">${dsrUnitLabel(unit)}</span></td>
        </tr>
      `;

      const user = kb.getUser() || {};
      const preparedBy = data.preparedBy || user.fullName || 'Staff';
      const preparedByRole = data.preparedByRole || user.roleName || '';

      contentEl.innerHTML = `
        <div class="kpi-grid">
          <div class="kpi-card accent-navy">
            <div class="kpi-label">Items Shown</div>
            <div class="kpi-value num">${rows.length}</div>
            <div class="kpi-sub">${pieceTot.count} Finished Pipe${pieceTot.count === 1 ? '' : 's'} &bull; ${kgTot.count} Scrap SKU${kgTot.count === 1 ? '' : 's'}</div>
          </div>
          <div class="kpi-card accent-copper">
            <div class="kpi-label">Total Pipes Ending Stock</div>
            <div class="kpi-value num">${kb.fmtQty(pieceTot.ending, 'Piece')}</div>
            <div class="kpi-sub">Beg ${dsrFmtCellNum(pieceTot.beginning, 'Piece')} &middot; +In ${dsrFmtCellNum(pieceTot.production + pieceTot.returnIn, 'Piece')} &middot; -Out ${dsrFmtCellNum(pieceTot.outgoing, 'Piece')} pcs</div>
          </div>
          <div class="kpi-card accent-info">
            <div class="kpi-label">Total Scrap Ending Stock</div>
            <div class="kpi-value num">${kb.fmtQty(kgTot.ending, 'Kg')}</div>
            <div class="kpi-sub">Beg ${dsrFmtCellNum(kgTot.beginning, 'Kg')} &middot; +In ${dsrFmtCellNum(kgTot.production + kgTot.returnIn, 'Kg')} &middot; -Out ${dsrFmtCellNum(kgTot.outgoing, 'Kg')} kg</div>
          </div>
          <div class="kpi-card accent-success">
            <div class="kpi-label">Period Movements</div>
            <div class="kpi-value num">${totalMovements}</div>
            <div class="kpi-sub">${kb.esc(periodText)}</div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">MAYER STEEL PIPE CORP. &mdash; Daily Stock Report</div>
              <div class="card-subtitle">333 T. Santiago St., Bo. Lingunan, Valenzuela City &bull; Report Date: <strong>${kb.esc(dsrFormatUpperLongDate(data.toDate))}</strong>${sameDay ? '' : ` (Period: ${kb.esc(periodText)})`}</div>
            </div>
            <div class="toolbar-group">
              <span class="badge badge-navy">Prepared by: ${kb.esc(preparedBy)}</span>
            </div>
          </div>
          <div class="card-body no-pad">
            <div class="table-wrap">
              <table class="data-table dsr-table">
                <thead>
                  <tr class="dsr-hdr-top">
                    <th rowspan="2" style="text-align:left;min-width:270px;">ITEM / DESCRIPTION</th>
                    <th rowspan="2" class="text-right" style="min-width:125px;">
                      BEGINNING BALANCE
                      <span class="dsr-th-date">(${kb.esc(kb.fmtDate(data.fromDate))})</span>
                    </th>
                    <th colspan="2" class="text-center">INCOMING</th>
                    <th colspan="1" class="text-center">OUTGOING</th>
                    <th rowspan="2" class="text-right" style="min-width:125px;">
                      ENDING BALANCE
                      <span class="dsr-th-date">(${kb.esc(kb.fmtDate(data.toDate))})</span>
                    </th>
                  </tr>
                  <tr class="dsr-hdr-sub">
                    <th class="text-right" style="min-width:115px;" title="Production output and received stock-in batches">PRODUCTION</th>
                    <th class="text-right" style="min-width:115px;" title="Positive stock adjustments, customer returns, and reclassified scrap">RETURN</th>
                    <th class="text-right" style="min-width:125px;" title="Warehouse deliveries/releases, POS counter sales, and outgoing adjustments">DELIVERY</th>
                  </tr>
                </thead>
                <tbody>
                  ${rows.length ? rows.map((r) => {
                    const u = r.BillingUnit;
                    const specText = dsrBuildSpecLine(r);
                    const isLow = Number(r.EndingBalance) <= Number(r.ReorderLevel);
                    const outRel = Number(r.OutgoingReleaseSale || 0);
                    const outAdj = Number(r.OutgoingAdjust || 0);
                    const outTip = Number(r.OutgoingDelivery || 0) > 0
                      ? `Deliveries & POS Sales: ${dsrFmtCellNum(outRel, u)} ${dsrUnitLabel(u)} | Outgoing Adjustments / QA Write-offs: ${dsrFmtCellNum(outAdj, u)} ${dsrUnitLabel(u)}`
                      : 'No outgoing deliveries or adjustments in this period';
                    const retTip = Number(r.IncomingReturn || 0) > 0
                      ? `Positive adjustment / reclassified stock: +${dsrFmtCellNum(r.IncomingReturn, u)} ${dsrUnitLabel(u)}`
                      : 'No returns or positive adjustments in this period';
                    const prodTip = Number(r.IncomingProduction || 0) > 0
                      ? `Produced / Received stock-in: +${dsrFmtCellNum(r.IncomingProduction, u)} ${dsrUnitLabel(u)}`
                      : 'No production or stock-in batches in this period';

                    return `
                      <tr class="${isLow ? 'row-low-stock' : ''}">
                        <td>
                          <div class="flex items-center gap-2 flex-wrap">
                            <span class="font-bold text-navy">${kb.esc(r.ItemCode)}</span>
                            ${kb.unitBadge(u)}
                            ${isLow ? '<span class="badge badge-warning" style="font-size:10px;padding:1px 6px;">Low Stock</span>' : ''}
                          </div>
                          <div class="text-sm font-semibold" style="margin-top:2px;">${kb.esc(r.ItemName)}</div>
                          <div class="text-xs text-muted">${kb.esc(specText)} &middot; ${kb.esc(r.CategoryName || '')}</div>
                        </td>
                        <td class="text-right">${fmtValHtml(r.BeginningBalance, u)}</td>
                        <td class="text-right" title="${kb.esc(prodTip)}">
                          ${fmtValHtml(r.IncomingProduction, u, { mutedZero: true, color: '#0F766E', prefix: '+' })}
                        </td>
                        <td class="text-right" title="${kb.esc(retTip)}">
                          ${fmtValHtml(r.IncomingReturn, u, { mutedZero: true, color: '#0F766E', prefix: '+' })}
                        </td>
                        <td class="text-right" title="${kb.esc(outTip)}">
                          <div>${fmtValHtml(r.OutgoingDelivery, u, { mutedZero: true, color: '#DC2626', prefix: '-' })}</div>
                          ${outAdj > 0 ? `<div class="text-xs text-muted" style="font-size:10.5px;">incl. ${dsrFmtCellNum(outAdj, u)} adj.</div>` : ''}
                        </td>
                        <td class="text-right">
                          ${fmtValHtml(r.EndingBalance, u, { bold: true, color: isLow ? '#DC2626' : '#1B365D' })}
                        </td>
                      </tr>
                    `;
                  }).join('') : `
                    <tr>
                      <td colspan="6"><div class="empty-state">No active steel items match your current filter.</div></td>
                    </tr>
                  `}
                </tbody>
                ${rows.length ? `
                  <tfoot>
                    ${showPieceTotal ? renderFooterRow('TOTAL (PIECES)', pieceTot, 'Piece', 'dsr-total-piece') : ''}
                    ${showKgTotal ? renderFooterRow('TOTAL (SCRAP KG)', kgTot, 'Kg', 'dsr-total-kg') : ''}
                  </tfoot>
                ` : ''}
              </table>
            </div>
          </div>
          <div class="dsr-card-footer">
            <div><strong>Prepared by:</strong> ${kb.esc(preparedBy)}${preparedByRole ? ` (${kb.esc(preparedByRole)})` : ''}</div>
            <div class="text-muted">Computed live from FIFO warehouse movement ledger &bull; Beginning + Production + Return &minus; Delivery = Ending Balance</div>
          </div>
        </div>
      `;
    }

    function applyDateInputs() {
      st.from = fromInp.value || st.from;
      st.to = toInp.value || st.to;
      st.preset = null;
      syncPresetActive();
      loadReport();
    }

    applyBtn.addEventListener('click', applyDateInputs);
    fromInp.addEventListener('change', applyDateInputs);
    toInp.addEventListener('change', applyDateInputs);

    presetPills.addEventListener('click', (ev) => {
      const btn = ev.target.closest('button[data-preset]');
      if (!btn) return;
      const preset = btn.getAttribute('data-preset');
      const today = kb.todayISO();
      st.preset = preset;
      st.to = today;
      if (preset === 'today') {
        st.from = today;
      } else if (preset === 'mtd') {
        st.from = dsrFirstOfMonthIso();
      } else if (preset === '30d') {
        st.from = dsrIsoDaysAgo(30);
      }
      fromInp.value = st.from;
      toInp.value = st.to;
      syncPresetActive();
      loadReport();
    });

    unitPills.addEventListener('click', (ev) => {
      const btn = ev.target.closest('button[data-unit]');
      if (!btn) return;
      st.unit = btn.getAttribute('data-unit');
      syncUnitActive();
      loadReport();
    });

    searchInp.addEventListener('input', () => {
      st.q = searchInp.value;
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        loadReport();
      }, 250);
    });

    csvBtn.addEventListener('click', () => {
      if (!st.data) {
        kb.toast('Daily Stock Report is still loading.', 'info');
        return;
      }
      const data = st.data;
      const rows = Array.isArray(data.rows) ? data.rows : [];
      const totals = data.totals || {};
      const pieceTot = totals.piece || { count: 0, beginning: 0, production: 0, returnIn: 0, outgoing: 0, outgoingReleaseSale: 0, outgoingAdjust: 0, ending: 0 };
      const kgTot = totals.kg || { count: 0, beginning: 0, production: 0, returnIn: 0, outgoing: 0, outgoingReleaseSale: 0, outgoingAdjust: 0, ending: 0 };

      const csvRows = rows.map((r) => [
        r.ItemCode,
        r.ItemName,
        r.CategoryName || '',
        r.BillingUnit,
        dsrBuildSpecLine(r),
        dsrFmtCsvNum(r.BeginningBalance, r.BillingUnit),
        dsrFmtCsvNum(r.IncomingProduction, r.BillingUnit),
        dsrFmtCsvNum(r.IncomingReturn, r.BillingUnit),
        dsrFmtCsvNum(r.OutgoingDelivery, r.BillingUnit),
        dsrFmtCsvNum(r.OutgoingReleaseSale, r.BillingUnit),
        dsrFmtCsvNum(r.OutgoingAdjust, r.BillingUnit),
        dsrFmtCsvNum(r.EndingBalance, r.BillingUnit),
        dsrFmtCsvNum(r.ReorderLevel, r.BillingUnit),
        r.IsLowStock ? 'Low Stock' : 'In Stock'
      ]);

      const showPieceTotal = st.unit === 'Piece' || (st.unit === 'all' && pieceTot.count > 0);
      const showKgTotal = st.unit === 'Kg' || (st.unit === 'all' && kgTot.count > 0);

      if (showPieceTotal) {
        csvRows.push([
          'TOTAL (PIECES)',
          `${pieceTot.count} Finished Pipe SKU(s)`,
          '',
          'Piece',
          '',
          dsrFmtCsvNum(pieceTot.beginning, 'Piece'),
          dsrFmtCsvNum(pieceTot.production, 'Piece'),
          dsrFmtCsvNum(pieceTot.returnIn, 'Piece'),
          dsrFmtCsvNum(pieceTot.outgoing, 'Piece'),
          dsrFmtCsvNum(pieceTot.outgoingReleaseSale, 'Piece'),
          dsrFmtCsvNum(pieceTot.outgoingAdjust, 'Piece'),
          dsrFmtCsvNum(pieceTot.ending, 'Piece'),
          '',
          ''
        ]);
      }
      if (showKgTotal) {
        csvRows.push([
          'TOTAL (SCRAP KG)',
          `${kgTot.count} Scrap Steel SKU(s)`,
          '',
          'Kg',
          '',
          dsrFmtCsvNum(kgTot.beginning, 'Kg'),
          dsrFmtCsvNum(kgTot.production, 'Kg'),
          dsrFmtCsvNum(kgTot.returnIn, 'Kg'),
          dsrFmtCsvNum(kgTot.outgoing, 'Kg'),
          dsrFmtCsvNum(kgTot.outgoingReleaseSale, 'Kg'),
          dsrFmtCsvNum(kgTot.outgoingAdjust, 'Kg'),
          dsrFmtCsvNum(kgTot.ending, 'Kg'),
          '',
          ''
        ]);
      }

      kb.downloadCsv(
        `MayerSteel_DailyStockReport_${data.fromDate}_to_${data.toDate}.csv`,
        [
          'Item Code',
          'Item / Description',
          'Category',
          'Unit',
          'Size / Specs',
          `Beginning Balance (${data.fromDate})`,
          'Incoming Production',
          'Incoming Return / Reclassified',
          'Outgoing Delivery / POS / Adj',
          'Outgoing Releases & POS',
          'Outgoing Adjustments',
          `Ending Balance (${data.toDate})`,
          'Reorder Level',
          'Stock Status'
        ],
        csvRows
      );
      kb.toast(`Daily Stock Report CSV downloaded (${rows.length} item${rows.length === 1 ? '' : 's'}).`, 'success');
    });

    printBtn.addEventListener('click', () => {
      if (!st.data) {
        kb.toast('Daily Stock Report is still loading.', 'info');
        return;
      }
      const html = dsrBuildPrintHtml(st.data, { unit: st.unit, q: st.q });
      kb.printHtml(`Mayer Steel Pipe Corp. - Daily Stock Report (${st.data.toDate})`, html, 'a4');
    });

    loadReport();
    return { reload: loadReport, state: st };
  }

  window.KiloBill.mountDailyStockReport = mountDailyStockReport;

  function renderInventoryScreen(container, params) {
    const kb = KB();
    const isWarehouse = kb.hasRole('Warehouse Staff');

    const state = {
      tab: (params?.tab === 'releases' && isWarehouse) ? 'releases'
        : params?.tab === 'batches' ? 'batches'
        : params?.tab === 'movements' ? 'movements'
        : params?.tab === 'daily-report' ? 'daily-report'
        : 'items',
      categories: [],
      items: [],
      batches: [],
      pendingOrders: [],
      movements: [],
      itemSearch: '',
      itemCategoryFilter: 'all',
      itemUnitFilter: 'all',
      lowStockOnly: false,
      batchItemFilter: 'all',
      batchActiveOnly: true,
      movItemFilter: 'all',
      movTypeFilter: 'all',
      dailyReportState: {
        from: dsrFirstOfMonthIso(),
        to: kb.todayISO(),
        preset: 'mtd',
        unit: 'all',
        q: '',
        data: null
      }
    };

    container.innerHTML = `
      <div class="screen-section" id="inventory-screen">
        <div class="kpi-grid" id="invt-kpis"></div>
        <div id="invt-lowstock-banner"></div>

        <div class="card" id="invt-chart-card">
          <div class="card-header">
            <div>
              <div class="card-title">Steel Inventory Levels vs. Reorder Threshold</div>
              <div class="card-subtitle">Finished steel pipes in pcs &bull; Scrap &amp; reclassified off-spec steel in kg &bull; Crimson bars indicate items at or below reorder threshold</div>
            </div>
            <div class="toolbar-group">
              ${isWarehouse ? `
                <button class="btn btn-sm btn-primary" id="btn-top-stockin">+ Stock In (Batch)</button>
                <button class="btn btn-sm btn-secondary" id="btn-top-adjust">Record Adjustment</button>
              ` : `<span class="badge badge-info">Read-Only Inventory View</span>`}
            </div>
          </div>
          <div class="card-body">
            <div id="invt-stock-chart"></div>
          </div>
        </div>

        <div class="tabs" id="invt-tabs">
          <button class="tab-btn ${state.tab === 'items' ? 'active' : ''}" data-tab="items">Steel Items &amp; Categories</button>
          <button class="tab-btn ${state.tab === 'batches' ? 'active' : ''}" data-tab="batches">FIFO Stock Batches &amp; Stock In</button>
          ${isWarehouse ? `<button class="tab-btn ${state.tab === 'releases' ? 'active' : ''}" data-tab="releases" id="tab-btn-releases">Submit Warehouse Release</button>` : ''}
          <button class="tab-btn ${state.tab === 'movements' ? 'active' : ''}" data-tab="movements">Stock Adjustments &amp; Ledger</button>
          <button class="tab-btn ${state.tab === 'daily-report' ? 'active' : ''}" data-tab="daily-report">Daily Stock Report</button>
        </div>

        <div id="invt-tab-body">
          <div class="loading-box"><div class="spinner"></div><span>Loading warehouse inventory...</span></div>
        </div>
      </div>
    `;

    const kpiEl = container.querySelector('#invt-kpis');
    const bannerEl = container.querySelector('#invt-lowstock-banner');
    const chartEl = container.querySelector('#invt-stock-chart');
    const tabsEl = container.querySelector('#invt-tabs');
    const tabBody = container.querySelector('#invt-tab-body');

    async function loadAllData() {
      const reqs = [
        kb.api('GET', '/inventory/categories'),
        kb.api('GET', '/inventory/items'),
        kb.api('GET', '/inventory/batches'),
        kb.api('GET', '/inventory/movements')
      ];
      if (isWarehouse) reqs.push(kb.api('GET', '/releases/pending-orders'));

      const [catRes, itemRes, batchRes, movRes, pendRes] = await Promise.all(reqs);
      state.categories = Array.isArray(catRes) ? catRes : (catRes.categories || catRes.data || []);
      state.items = Array.isArray(itemRes) ? itemRes : (itemRes.items || itemRes.data || []);
      state.batches = Array.isArray(batchRes) ? batchRes : (batchRes.batches || batchRes.data || []);
      state.movements = Array.isArray(movRes) ? movRes : (movRes.movements || movRes.data || []);
      state.pendingOrders = pendRes ? (Array.isArray(pendRes) ? pendRes : (pendRes.orders || pendRes.data || [])) : [];

      const relTabBtn = container.querySelector('#tab-btn-releases');
      if (relTabBtn) {
        relTabBtn.innerHTML = state.pendingOrders.length > 0
          ? `Submit Warehouse Release <span class="badge badge-copper" style="margin-left:6px;padding:1px 7px;font-size:10.5px;">${state.pendingOrders.length}</span>`
          : 'Submit Warehouse Release';
      }

      renderTopOverview();
      renderActiveTab();
    }

    function renderTopOverview() {
      const activeItems = state.items.filter((i) => Boolean(i.IsActive));
      const pieceItems = activeItems.filter((i) => kb.isPieceUnit(i));
      const kgItems = activeItems.filter((i) => !kb.isPieceUnit(i));
      const totalStockPieces = pieceItems.reduce((s, i) => s + itemStock(i), 0);
      const totalStockKg = kgItems.reduce((s, i) => s + itemStock(i), 0);
      const lowItems = activeItems.filter((i) => itemStock(i) <= itemReorder(i));
      const activeBatches = state.batches.filter((b) => Number(b.RemainingKg || 0) > 0);

      kpiEl.innerHTML = `
        <div class="kpi-card">
          <div class="kpi-label">Active Steel SKUs</div>
          <div class="kpi-value num">${activeItems.length}</div>
          <div class="kpi-sub">${pieceItems.length} Piece &bull; ${kgItems.length} Kg &bull; ${state.categories.length} categories</div>
        </div>
        <div class="kpi-card accent-copper">
          <div class="kpi-label">Pipes in Stock</div>
          <div class="kpi-value num">${kb.fmtQty(totalStockPieces, 'Piece')}</div>
          <div class="kpi-sub">Scrap / Bulk: ${kb.fmtQty(totalStockKg, 'Kg')}</div>
        </div>
        <div class="kpi-card accent-success">
          <div class="kpi-label">Active FIFO Batches</div>
          <div class="kpi-value num">${activeBatches.length}</div>
          <div class="kpi-sub">${state.batches.length} total recorded</div>
        </div>
        <div class="kpi-card ${lowItems.length > 0 ? 'accent-danger' : 'accent-success'}">
          <div class="kpi-label">Low-Stock Alerts</div>
          <div class="kpi-value num">${lowItems.length}</div>
          <div class="kpi-sub">${lowItems.length > 0 ? 'At or below reorder threshold' : 'All items above reorder level'}</div>
        </div>
      `;

      if (lowItems.length > 0) {
        bannerEl.innerHTML = `
          <div class="alert alert-warning" style="justify-content:space-between;align-items:center;flex-wrap:wrap;">
            <div>
              <strong>Low-Stock Alert (${lowItems.length} item${lowItems.length === 1 ? '' : 's'}):</strong>
              ${lowItems.map((i) => `<span class="badge badge-danger" style="margin:2px 4px;">${kb.esc(i.ItemCode)}: ${kb.fmtQty(itemStock(i), i)} / ${kb.fmtQty(itemReorder(i), i)}</span>`).join('')}
            </div>
            ${isWarehouse ? `<button class="btn btn-xs btn-primary" id="btn-banner-stockin">Receive / Produce Stock</button>` : ''}
          </div>
        `;
        const bBtn = bannerEl.querySelector('#btn-banner-stockin');
        if (bBtn) bBtn.addEventListener('click', () => openStockInModal(lowItems[0].ItemID));
      } else {
        bannerEl.innerHTML = '';
      }

      const kc = KC();
      if (kc) {
        const sortedForChart = [...activeItems]
          .sort((a, b) => {
            const aLow = itemStock(a) <= itemReorder(a) ? 0 : 1;
            const bLow = itemStock(b) <= itemReorder(b) ? 0 : 1;
            if (aLow !== bLow) return aLow - bLow;
            const aRatio = itemReorder(a) > 0 ? itemStock(a) / itemReorder(a) : 999;
            const bRatio = itemReorder(b) > 0 ? itemStock(b) / itemReorder(b) : 999;
            return aRatio - bRatio;
          })
          .slice(0, 12);

        kc.renderBarChart(chartEl, {
          items: sortedForChart.map((it) => ({
            label: it.ItemCode,
            sublabel: it.ItemName,
            value: itemStock(it),
            threshold: itemReorder(it),
            suffix: kb.isPieceUnit(it) ? ' pcs' : ' kg'
          })),
          horizontal: true,
          height: Math.max(240, sortedForChart.length * 40 + 40)
        });
      }
    }

    function openItemFormModal(existing = null) {
      const isEdit = Boolean(existing);
      const initUnit = kb.getBillingUnit(existing || 'Piece');
      const isInitPiece = initUnit === 'Piece';
      const bodyHtml = `
        <form id="inv-item-form" class="form-grid-2">
          <div class="form-group">
            <label>Category <span class="req">*</span></label>
            <select name="categoryId" class="form-control" required>
              ${state.categories.map((c) => `
                <option value="${c.CategoryID}" ${Number(existing?.CategoryID) === Number(c.CategoryID) ? 'selected' : ''}>
                  ${kb.esc(c.CategoryName)}
                </option>
              `).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Billing Unit <span class="req">*</span></label>
            <select id="item-unit-sel" name="billingUnit" class="form-control" required>
              <option value="Piece" ${initUnit === 'Piece' ? 'selected' : ''}>Piece (Pipes / Tubes — billed per pc)</option>
              <option value="Kg" ${initUnit === 'Kg' ? 'selected' : ''}>Kg (Scrap / Bulk Steel — billed per kg)</option>
            </select>
          </div>
          <div class="form-group">
            <label>Item Code <span class="req">*</span></label>
            <input type="text" name="itemCode" class="form-control" maxlength="30" required
              value="${kb.esc(existing?.ItemCode || '')}" placeholder="e.g. GFT-020-S20" />
          </div>
          <div class="form-group">
            <label>Nominal Size</label>
            <input type="text" name="nominalSize" class="form-control" maxlength="20"
              value="${kb.esc(existing?.NominalSize || '')}" placeholder='e.g. 2" (50 mm) or Assorted' />
          </div>
          <div class="form-group" style="grid-column:span 2;">
            <label>Item Name <span class="req">*</span></label>
            <input type="text" name="itemName" class="form-control" maxlength="100" required
              value="${kb.esc(existing?.ItemName || '')}" placeholder='e.g. 2" (50mm) Galvanized Fence Tube Sch. 20' />
          </div>
          <div class="form-group">
            <label>Schedule / Gauge</label>
            <input type="text" name="scheduleGauge" list="dl-sch-gauge" class="form-control" maxlength="30"
              value="${kb.esc(existing?.ScheduleGauge || '')}" placeholder="e.g. Sch. 20 / Heavy Gauge Sch. 40" />
            <datalist id="dl-sch-gauge">
              <option value="Sch. 20"></option>
              <option value="Light Gauge Sch. 40"></option>
              <option value="Heavy Gauge Sch. 40"></option>
              <option value="Bulk / Scrap"></option>
              <option value="Bulk / Coils"></option>
            </datalist>
          </div>
          <div class="form-group">
            <label>End Type</label>
            <input type="text" name="endType" list="dl-end-type" class="form-control" maxlength="25"
              value="${kb.esc(existing?.EndType || '')}" placeholder="e.g. Plain End Only / w/o Coupling" />
            <datalist id="dl-end-type">
              <option value="Plain End Only"></option>
              <option value="w/o Coupling"></option>
              <option value="Threaded w/ Coupling"></option>
              <option value="N/A"></option>
            </datalist>
          </div>
          <div class="form-group">
            <label>Standard Length (m)</label>
            <input type="number" name="lengthM" class="form-control num" step="0.01" min="0.01"
              value="${existing?.LengthM != null ? Number(existing.LengthM) : (isEdit ? '' : '6.00')}" placeholder="e.g. 6.00" />
          </div>
          <div class="form-group">
            <label>Standard Weight (kg / pc)</label>
            <input type="number" name="standardWeightKg" class="form-control num" step="0.001" min="0.001"
              value="${existing?.StandardWeightKg != null ? Number(existing.StandardWeightKg) : ''}" placeholder="e.g. 18.200" />
          </div>
          <div class="form-group" style="grid-column:span 2;">
            <label id="item-reorder-lbl">Reorder Level (${isInitPiece ? 'pcs' : 'kg'}) <span class="req">*</span></label>
            <input type="number" id="item-reorder-inp" name="reorderLevel" class="form-control num"
              step="${isInitPiece ? '1' : '0.001'}" min="0" required
              value="${existing ? (isInitPiece ? Math.round(itemReorder(existing)) : itemReorder(existing).toFixed(3)) : (isInitPiece ? '50' : '500.000')}" />
          </div>
          ${isEdit ? `
            <div class="form-group" style="grid-column:span 2;">
              <label class="checkbox-row">
                <input type="checkbox" id="chk-item-active" ${existing.IsActive ? 'checked' : ''} />
                <span>Item is Active in Catalog</span>
              </label>
              <div class="form-hint">Current Stock (${kb.fmtQty(itemStock(existing), existing)}) updates automatically via Stock In, Releases, Sales, or Stock Adjustments.</div>
            </div>
          ` : `
            <div class="form-hint" style="grid-column:span 2;">
              New steel items start at <strong>0</strong> stock. Use <strong>Stock In (Receive / Produce)</strong> to record the initial FIFO batch in its assigned Billing Unit.
            </div>
          `}
        </form>
      `;

      kb.openModal({
        title: isEdit ? `Edit Steel Item — ${existing.ItemCode}` : 'Add New Mayer Steel Item',
        size: 'md',
        bodyHtml,
        footerHtml: `
          <button class="btn btn-secondary" onclick="window.KiloBill.closeModal()">Cancel</button>
          <button class="btn btn-primary" id="btn-save-item">${isEdit ? 'Save Changes' : 'Create Item'}</button>
        `,
        onMount: (modalEl) => {
          const form = modalEl.querySelector('#inv-item-form');
          const unitSel = modalEl.querySelector('#item-unit-sel');
          const reorderLbl = modalEl.querySelector('#item-reorder-lbl');
          const reorderInp = modalEl.querySelector('#item-reorder-inp');
          const saveBtn = modalEl.querySelector('#btn-save-item');

          unitSel.addEventListener('change', () => {
            const isPc = unitSel.value === 'Piece';
            reorderLbl.innerHTML = `Reorder Level (${isPc ? 'pcs' : 'kg'}) <span class="req">*</span>`;
            reorderInp.step = isPc ? '1' : '0.001';
          });

          saveBtn.addEventListener('click', async () => {
            if (!form.reportValidity()) return;
            const fd = new FormData(form);
            const numOrNull = (key) => {
              const v = (fd.get(key) || '').trim();
              return v === '' ? null : Number(v);
            };
            const strOrNull = (key) => {
              const v = (fd.get(key) || '').trim();
              return v === '' ? null : v;
            };
            const payload = {
              categoryId: Number(fd.get('categoryId')),
              itemCode: (fd.get('itemCode') || '').trim(),
              itemName: (fd.get('itemName') || '').trim(),
              billingUnit: fd.get('billingUnit') || 'Piece',
              nominalSize: strOrNull('nominalSize'),
              scheduleGauge: strOrNull('scheduleGauge'),
              endType: strOrNull('endType'),
              lengthM: numOrNull('lengthM'),
              standardWeightKg: numOrNull('standardWeightKg'),
              reorderLevel: Number(fd.get('reorderLevel')) || 0
            };
            if (isEdit) payload.isActive = modalEl.querySelector('#chk-item-active').checked;

            saveBtn.disabled = true;
            try {
              if (isEdit) {
                await kb.api('PUT', `/inventory/items/${existing.ItemID}`, payload);
                kb.toast(`Updated steel item ${payload.itemCode}.`, 'success');
              } else {
                await kb.api('POST', '/inventory/items', payload);
                kb.toast(`Added steel item ${payload.itemCode}.`, 'success');
              }
              kb.closeModal();
              await loadAllData();
            } catch (err) {
              kb.toast(err.message, 'error');
              saveBtn.disabled = false;
            }
          });
        }
      });
    }

    function openCategoriesModal() {
      const renderModalBody = () => `
        <div class="flex gap-2 mb-3">
          <input type="text" id="new-cat-name" class="form-control" maxlength="50" placeholder="New category name (e.g. Seamless Steel Pipes)" />
          <button type="button" class="btn btn-primary" id="btn-add-cat">+ Add</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Category Name</th>
                <th class="text-right">SKUs</th>
                <th class="text-right">Total Stock</th>
                <th class="text-right">Action</th>
              </tr>
            </thead>
            <tbody id="cat-modal-tbody">
              ${state.categories.map((c) => {
                const pcs = Number(c.TotalStockPieces || 0);
                const kgs = Number(c.TotalStockKg || 0);
                const stockParts = [];
                if (pcs > 0) stockParts.push(kb.fmtQty(pcs, 'Piece'));
                if (kgs > 0) stockParts.push(kb.fmtQty(kgs, 'Kg'));
                const stockStr = stockParts.length ? stockParts.join(' · ') : '0';
                return `
                  <tr>
                    <td>
                      <input type="text" class="form-control cat-edit-inp" data-id="${c.CategoryID}" maxlength="50" value="${kb.esc(c.CategoryName)}" />
                    </td>
                    <td class="num text-right">${Number(c.ItemCount || 0)}</td>
                    <td class="num text-right">${kb.esc(stockStr)}</td>
                    <td class="text-right">
                      <button type="button" class="btn btn-sm btn-secondary btn-save-cat" data-id="${c.CategoryID}">Rename</button>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;

      kb.openModal({
        title: 'Manage Steel Item Categories',
        size: 'md',
        bodyHtml: renderModalBody(),
        footerHtml: `<button class="btn btn-secondary" onclick="window.KiloBill.closeModal()">Done</button>`,
        onMount: (modalEl) => {
          const newInp = modalEl.querySelector('#new-cat-name');
          const addBtn = modalEl.querySelector('#btn-add-cat');

          async function handleAddCat() {
            const name = newInp.value.trim();
            if (!name) {
              kb.toast('Enter a category name first.', 'warning');
              newInp.focus();
              return;
            }
            addBtn.disabled = true;
            try {
              await kb.api('POST', '/inventory/categories', { categoryName: name });
              kb.toast(`Category "${name}" added.`, 'success');
              await loadAllData();
              openCategoriesModal();
            } catch (err) {
              kb.toast(err.message, 'error');
              addBtn.disabled = false;
            }
          }

          addBtn.addEventListener('click', handleAddCat);
          newInp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAddCat();
            }
          });

          modalEl.querySelector('#cat-modal-tbody').addEventListener('click', async (e) => {
            const btn = e.target.closest('.btn-save-cat');
            if (!btn) return;
            const id = Number(btn.dataset.id);
            const inp = modalEl.querySelector(`.cat-edit-inp[data-id="${id}"]`);
            const name = inp.value.trim();
            if (!name) {
              kb.toast('Category name cannot be blank.', 'warning');
              return;
            }
            btn.disabled = true;
            try {
              await kb.api('PUT', `/inventory/categories/${id}`, { categoryName: name });
              kb.toast(`Category renamed to "${name}".`, 'success');
              await loadAllData();
              btn.disabled = false;
            } catch (err) {
              kb.toast(err.message, 'error');
              btn.disabled = false;
            }
          });
        }
      });
    }

    function openStockInModal(presetItemId = null) {
      const activeItems = state.items.filter((i) => Boolean(i.IsActive));
      const initItem = activeItems.find((i) => Number(i.ItemID) === Number(presetItemId)) || activeItems[0];
      const initIsPiece = kb.isPieceUnit(initItem);

      const bodyHtml = `
        <form id="stockin-form" class="form-grid-2">
          <div class="form-group" style="grid-column:span 2;">
            <label>Steel Item <span class="req">*</span></label>
            <select id="si-item-sel" name="itemId" class="form-control" required>
              ${activeItems.map((it) => `
                <option value="${it.ItemID}" ${Number(it.ItemID) === Number(initItem?.ItemID) ? 'selected' : ''}>
                  [${kb.getBillingUnit(it)}] ${kb.esc(it.ItemCode)} — ${kb.esc(it.ItemName)} (Current: ${kb.fmtQty(itemStock(it), it)})
                </option>
              `).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Source Type <span class="req">*</span></label>
            <select id="si-source-sel" name="sourceType" class="form-control" required>
              <option value="Produced" ${initIsPiece ? 'selected' : ''}>Produced (Finished Pipes / Mill Production)</option>
              <option value="Received" ${!initIsPiece ? 'selected' : ''}>Received (Supplier / Yard Delivery)</option>
            </select>
          </div>
          <div class="form-group">
            <label id="si-qty-lbl">${initIsPiece ? 'Quantity (pcs)' : 'Weight (kg — 3 decimals)'} <span class="req">*</span></label>
            <input type="number" id="si-qty-inp" name="quantity" class="form-control num"
              step="${initIsPiece ? '1' : '0.001'}" min="${initIsPiece ? '1' : '0.001'}" required
              placeholder="${initIsPiece ? 'e.g. 50' : 'e.g. 1500.000'}" />
          </div>
          <div class="form-group">
            <label>Reference No. (PO / Mill Lot)</label>
            <input type="text" name="referenceNo" class="form-control" maxlength="30" placeholder="e.g. MILL-2026-0142" />
          </div>
          <div class="form-group">
            <label>Notes / Remarks</label>
            <input type="text" name="reason" class="form-control" maxlength="255" placeholder="Optional mill production or receiving notes" />
          </div>
          <div class="form-hint" style="grid-column:span 2;">
            Finished steel pipes are normally stocked via <strong>Produced</strong> (<code>pcs</code>). Weighed steel scrap &amp; offcuts are stocked in <code>kg</code> and sold per kilo in Orders or POS.
          </div>
        </form>
      `;

      kb.openModal({
        title: 'Stock In — Receive / Produce FIFO Batch',
        size: 'md',
        bodyHtml,
        footerHtml: `
          <button class="btn btn-secondary" onclick="window.KiloBill.closeModal()">Cancel</button>
          <button class="btn btn-primary" id="btn-submit-stockin">Record Stock In</button>
        `,
        onMount: (modalEl) => {
          const form = modalEl.querySelector('#stockin-form');
          const itemSel = modalEl.querySelector('#si-item-sel');
          const sourceSel = modalEl.querySelector('#si-source-sel');
          const qtyLbl = modalEl.querySelector('#si-qty-lbl');
          const qtyInp = modalEl.querySelector('#si-qty-inp');
          const saveBtn = modalEl.querySelector('#btn-submit-stockin');

          function syncUnit() {
            const it = activeItems.find((i) => Number(i.ItemID) === Number(itemSel.value));
            const isPc = kb.isPieceUnit(it);
            qtyLbl.innerHTML = `${isPc ? 'Quantity (pcs)' : 'Weight (kg — 3 decimals)'} <span class="req">*</span>`;
            qtyInp.step = isPc ? '1' : '0.001';
            qtyInp.min = isPc ? '1' : '0.001';
            qtyInp.placeholder = isPc ? 'e.g. 50' : 'e.g. 1500.000';
            if (sourceSel) sourceSel.value = isPc ? 'Produced' : 'Received';
          }
          itemSel.addEventListener('change', syncUnit);

          saveBtn.addEventListener('click', async () => {
            if (!form.reportValidity()) return;
            const fd = new FormData(form);
            const selectedItem = activeItems.find((i) => Number(i.ItemID) === Number(fd.get('itemId')));
            const qtyVal = Number(fd.get('quantity'));
            if (kb.isPieceUnit(selectedItem) && !Number.isInteger(qtyVal)) {
              kb.toast(`Stock-In quantity for Piece-billed item "${selectedItem?.ItemCode || ''}" must be a whole number of pieces.`, 'warning');
              return;
            }
            saveBtn.disabled = true;
            try {
              const res = await kb.api('POST', '/inventory/stock-in', {
                itemId: Number(fd.get('itemId')),
                sourceType: fd.get('sourceType'),
                quantity: qtyVal,
                referenceNo: (fd.get('referenceNo') || '').trim() || null,
                reason: (fd.get('reason') || '').trim() || null
              });
              const batchNo = res.batch?.BatchNo || res.BatchNo || 'New Batch';
              kb.toast(`FIFO Batch ${batchNo} created (+${kb.fmtQty(qtyVal, selectedItem)})!`, 'success');
              if (typeof kb.refreshNotifications === 'function') kb.refreshNotifications();
              kb.closeModal();
              state.tab = 'batches';
              await loadAllData();
            } catch (err) {
              kb.toast(err.message, 'error');
              saveBtn.disabled = false;
            }
          });
        }
      });
    }

    function openAdjustModal(presetItemId = null) {
      const activeItems = state.items.filter((i) => Boolean(i.IsActive));
      const scrapItems = activeItems.filter((i) => !kb.isPieceUnit(i));
      const defaultItemId = presetItemId || activeItems[0]?.ItemID || '';
      const reasonPresets = [
        'Rusted / Failed QA — Reclassified to Scrap',
        'Transit damage / customer return rejected',
        'Physical inventory cycle count variance'
      ];

      function suggestScrapItemId(pipeItem) {
        if (!scrapItems.length) return '';
        const code = String(pipeItem?.ItemCode || '').toUpperCase();
        const name = String(pipeItem?.ItemName || '').toUpperCase();
        const isGalv = code.startsWith('GFT') || code.startsWith('GI') || name.includes('GALVANIZED') || name.includes('G.I.');
        const match = scrapItems.find((s) => {
          const sc = String(s.ItemCode || '').toUpperCase();
          return isGalv ? sc.includes('GI') : sc.includes('BLK');
        });
        return String((match || scrapItems[0]).ItemID);
      }

      const bodyHtml = `
        <form id="adjust-form" class="form-grid-2">
          <div class="form-group" style="grid-column:span 2;">
            <label>Steel Item <span class="req">*</span></label>
            <select id="adj-item-sel" name="itemId" class="form-control" required>
              ${activeItems.map((it) => `
                <option value="${it.ItemID}" ${Number(it.ItemID) === Number(defaultItemId) ? 'selected' : ''}>
                  [${kb.getBillingUnit(it)}] ${kb.esc(it.ItemCode)} — ${kb.esc(it.ItemName)} (Current: ${kb.fmtQty(itemStock(it), it)})
                </option>
              `).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Adjustment Direction <span class="req">*</span></label>
            <select id="adj-dir-sel" class="form-control">
              <option value="-1">Deduct Stock (−) — Rusted / Failed QA / Shrinkage</option>
              <option value="1">Add Stock (+) — Physical Count Surplus</option>
            </select>
          </div>
          <div class="form-group">
            <label id="adj-mag-lbl">Magnitude <span class="req">*</span></label>
            <input type="number" id="adj-mag-inp" class="form-control num" step="1" min="0.001" required placeholder="0" />
          </div>
          <div class="form-group" style="grid-column:span 2;">
            <label>Target FIFO Batch (Optional — defaults to oldest active batch)</label>
            <select id="adj-batch-sel" name="batchId" class="form-control">
              <option value="">Auto-select active FIFO batch</option>
            </select>
          </div>

          ${scrapItems.length ? `
            <div id="adj-scrap-box" style="grid-column:span 2;border:1px solid var(--border-strong);border-radius:8px;padding:10px 12px;background:#F8FAFC;">
              <label class="checkbox-row" style="margin-bottom:0;font-weight:600;color:#1B365D;">
                <input type="checkbox" id="adj-reclassify-chk" />
                <span>Downgrade &amp; Reclassify Rejected Pipes into Scrap Steel (Kg FIFO Batch)</span>
              </label>
              <div class="form-hint" style="margin-top:3px;">
                Use when finished pipes rust, dent, or fail QA: deducts pieces from the pipe SKU and logs the weighed steel as a new sellable Scrap Steel (<code>kg</code>) batch in one audited step.
              </div>
              <div id="adj-scrap-fields" class="form-grid-2" style="margin-top:10px;display:none;">
                <div class="form-group" style="margin-bottom:0;">
                  <label for="adj-scrap-item">Target Scrap Steel SKU (Kg) <span class="req">*</span></label>
                  <select id="adj-scrap-item" class="form-control">
                    ${scrapItems.map((s) => `
                      <option value="${s.ItemID}">
                        ${kb.esc(s.ItemCode)} — ${kb.esc(s.ItemName)} (Stock: ${kb.fmtQty(itemStock(s), s)})
                      </option>
                    `).join('')}
                  </select>
                </div>
                <div class="form-group" style="margin-bottom:0;">
                  <label for="adj-scrap-kg">Weighed Scrap Weight (kg) <span class="req">*</span></label>
                  <input type="number" id="adj-scrap-kg" class="form-control num" step="0.001" min="0.001" placeholder="e.g. 87.500" />
                  <div id="adj-scrap-est-hint" class="form-hint"></div>
                </div>
              </div>
            </div>
          ` : ''}

          <div id="adj-preview" style="grid-column:span 2;"></div>
          <div class="form-group" style="grid-column:span 2;">
            <label>Mandatory Adjustment Reason <span class="req">*</span></label>
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px;">
              ${reasonPresets.map((p) => `
                <button type="button" class="btn btn-xs btn-outline adj-reason-preset" data-preset="${kb.esc(p)}">${kb.esc(p)}</button>
              `).join('')}
            </div>
            <textarea id="adj-reason-inp" name="reason" class="form-control" rows="3" maxlength="255" required
              placeholder="e.g. Rusted / Failed QA — Reclassified to Scrap"></textarea>
          </div>
        </form>
      `;

      kb.openModal({
        title: 'Record Stock Adjustment',
        size: 'md',
        bodyHtml,
        footerHtml: `
          <button class="btn btn-secondary" onclick="window.KiloBill.closeModal()">Cancel</button>
          <button class="btn btn-primary" id="btn-submit-adjust">Submit Adjustment</button>
        `,
        onMount: (modalEl) => {
          const form = modalEl.querySelector('#adjust-form');
          const itemSel = modalEl.querySelector('#adj-item-sel');
          const dirSel = modalEl.querySelector('#adj-dir-sel');
          const magLbl = modalEl.querySelector('#adj-mag-lbl');
          const magInp = modalEl.querySelector('#adj-mag-inp');
          const batchSel = modalEl.querySelector('#adj-batch-sel');
          const scrapBox = modalEl.querySelector('#adj-scrap-box');
          const reclassifyChk = modalEl.querySelector('#adj-reclassify-chk');
          const scrapFields = modalEl.querySelector('#adj-scrap-fields');
          const scrapItemSel = modalEl.querySelector('#adj-scrap-item');
          const scrapKgInp = modalEl.querySelector('#adj-scrap-kg');
          const scrapEstHint = modalEl.querySelector('#adj-scrap-est-hint');
          const reasonInp = modalEl.querySelector('#adj-reason-inp');
          const previewEl = modalEl.querySelector('#adj-preview');
          const saveBtn = modalEl.querySelector('#btn-submit-adjust');
          let scrapKgManuallyEdited = false;

          modalEl.querySelectorAll('.adj-reason-preset').forEach((btn) => {
            btn.addEventListener('click', () => {
              const preset = btn.dataset.preset || '';
              reasonInp.value = preset;
              const item = state.items.find((i) => Number(i.ItemID) === Number(itemSel.value));
              if (preset.toLowerCase().includes('reclassified to scrap') && reclassifyChk && kb.isPieceUnit(item) && Number(dirSel.value) < 0) {
                reclassifyChk.checked = true;
                scrapKgManuallyEdited = false;
                refreshBatchesAndPreview();
              }
            });
          });

          if (scrapKgInp) {
            scrapKgInp.addEventListener('input', () => {
              scrapKgManuallyEdited = true;
              refreshBatchesAndPreview();
            });
          }

          if (reclassifyChk) {
            reclassifyChk.addEventListener('change', () => {
              if (reclassifyChk.checked && !reasonInp.value.trim()) {
                reasonInp.value = 'Rusted / Failed QA — Reclassified to Scrap';
              }
              scrapKgManuallyEdited = false;
              refreshBatchesAndPreview();
            });
          }

          if (scrapItemSel) {
            scrapItemSel.addEventListener('change', refreshBatchesAndPreview);
          }

          function refreshBatchesAndPreview(itemChanged = false) {
            const itemId = Number(itemSel.value);
            const item = state.items.find((i) => Number(i.ItemID) === itemId);
            const isPc = kb.isPieceUnit(item);
            const dir = Number(dirSel.value);
            const uLabel = kb.unitShort(item);
            magLbl.innerHTML = `Magnitude (${uLabel}) <span class="req">*</span>`;
            magInp.step = isPc ? '1' : '0.001';
            magInp.min = isPc ? '1' : '0.001';
            magInp.placeholder = isPc ? 'e.g. 5' : '0.000';

            const canReclassify = isPc && dir < 0 && Boolean(scrapBox);
            if (scrapBox) {
              scrapBox.style.display = canReclassify ? '' : 'none';
              if (!canReclassify && reclassifyChk) reclassifyChk.checked = false;
              if (canReclassify && itemChanged && scrapItemSel) {
                scrapItemSel.value = suggestScrapItemId(item);
                scrapKgManuallyEdited = false;
              }
            }

            const isReclassifying = canReclassify && Boolean(reclassifyChk?.checked);
            if (scrapFields) scrapFields.style.display = isReclassifying ? '' : 'none';
            if (scrapKgInp) scrapKgInp.required = isReclassifying;

            const matchingBatches = state.batches.filter((b) => Number(b.ItemID) === itemId && Number(b.RemainingKg) > 0);
            const prevVal = batchSel.value;
            batchSel.innerHTML = `<option value="">Auto-select active FIFO batch</option>` + matchingBatches.map((b, i) => `
              <option value="${b.BatchID}" ${String(b.BatchID) === prevVal ? 'selected' : ''}>
                ${i === 0 ? '[#1 Oldest] ' : ''}${kb.esc(b.BatchNo)} (Rem: ${kb.fmtQty(b.RemainingKg, item)} · ${kb.fmtDate(b.DateRecorded)})
              </option>
            `).join('');

            const curStock = itemStock(item);
            const mag = parseFloat(magInp.value) || 0;
            const delta = dir * mag;
            const nextStock = Number((curStock + delta).toFixed(3));

            if (isReclassifying && scrapKgInp) {
              const stdWt = Number(item?.StandardWeightKg || 0);
              const estKg = stdWt > 0 && mag > 0 ? Number((mag * stdWt).toFixed(3)) : 0;
              if (!scrapKgManuallyEdited && estKg > 0) {
                scrapKgInp.value = estKg.toFixed(3);
              }
              if (scrapEstHint) {
                scrapEstHint.textContent = stdWt > 0
                  ? `Ref. standard weight: ${stdWt.toFixed(3)} kg/pc${estKg > 0 ? ` (est. ${estKg.toFixed(3)} kg — edit with actual scale reading)` : ''}`
                  : 'Enter actual floor/truck scale weight in kg.';
              }
            }

            const selectedBatch = batchSel.value
              ? matchingBatches.find((b) => Number(b.BatchID) === Number(batchSel.value))
              : null;
            const batchShort = dir < 0 && selectedBatch && mag > Number(selectedBatch.RemainingKg || 0) + 0.0005;
            const scrapWtVal = isReclassifying ? (parseFloat(scrapKgInp?.value) || 0) : 0;
            const scrapErr = isReclassifying && scrapWtVal <= 0;
            const negErr = nextStock < 0 || batchShort || scrapErr;

            const targetScrap = isReclassifying
              ? scrapItems.find((s) => Number(s.ItemID) === Number(scrapItemSel?.value))
              : null;

            previewEl.innerHTML = `
              <div class="balance-preview-box">
                <div class="balance-preview-col">
                  <div class="balance-preview-label">Current Stock</div>
                  <div class="balance-preview-value num">${kb.fmtQty(curStock, item)}</div>
                  <div class="balance-preview-sub">${kb.esc(item?.ItemCode || '')} · ${kb.getBillingUnit(item)}</div>
                </div>
                <div class="balance-preview-col">
                  <div class="balance-preview-label">${delta >= 0 ? 'Stock Addition' : 'Stock Deduction'}</div>
                  <div class="balance-preview-value num ${delta >= 0 ? 'is-credit' : 'is-danger'}">${delta >= 0 ? '+' : '-'}${kb.fmtQty(Math.abs(delta), item)}</div>
                  <div class="balance-preview-sub">${selectedBatch ? kb.esc(selectedBatch.BatchNo) : 'FIFO Auto-Batch'}</div>
                </div>
                <div class="balance-preview-col is-highlight">
                  <div class="balance-preview-label">${isReclassifying && targetScrap ? `New ${targetScrap.ItemCode} Scrap` : 'Projected New Stock'}</div>
                  ${isReclassifying && targetScrap ? `
                    <div class="balance-preview-value num is-credit">+${kb.fmtQty(scrapWtVal, 'Kg')}</div>
                    <div class="balance-preview-sub">${kb.esc(item?.ItemCode || '')} -> ${kb.fmtQty(Math.max(0, nextStock), item)} · Scrap -> ${kb.fmtQty(itemStock(targetScrap) + scrapWtVal, 'Kg')}</div>
                  ` : `
                    <div class="balance-preview-value num ${negErr ? 'is-danger' : ''}">${kb.fmtQty(Math.max(0, nextStock), item)}</div>
                    <div class="balance-preview-sub">
                      ${batchShort
                        ? `Exceeds batch rem (${kb.fmtQty(selectedBatch.RemainingKg, item)})`
                        : nextStock < 0
                          ? `Cannot drop below 0 ${uLabel}`
                          : nextStock <= itemReorder(item)
                            ? 'At/below reorder level'
                            : 'Healthy stock'}
                    </div>
                  `}
                </div>
              </div>
            `;
            saveBtn.disabled = negErr;
          }

          itemSel.addEventListener('change', () => refreshBatchesAndPreview(true));
          dirSel.addEventListener('change', () => refreshBatchesAndPreview(false));
          batchSel.addEventListener('change', () => refreshBatchesAndPreview(false));
          magInp.addEventListener('input', () => {
            scrapKgManuallyEdited = false;
            refreshBatchesAndPreview(false);
          });
          refreshBatchesAndPreview(true);

          saveBtn.addEventListener('click', async () => {
            if (!form.reportValidity()) return;
            const fd = new FormData(form);
            const reason = (fd.get('reason') || '').trim();
            if (!reason) {
              kb.toast('A non-empty adjustment reason is mandatory.', 'warning');
              return;
            }
            const signedQty = Number(dirSel.value) * Number(magInp.value);
            if (!signedQty) {
              kb.toast('Adjustment quantity must be non-zero.', 'warning');
              return;
            }
            const item = state.items.find((i) => Number(i.ItemID) === Number(itemSel.value));
            if (kb.isPieceUnit(item) && !Number.isInteger(signedQty)) {
              kb.toast(`Adjustment quantity for Piece-billed item "${item?.ItemCode || ''}" must be a whole number of pieces.`, 'warning');
              return;
            }
            const isReclassifying = Boolean(reclassifyChk?.checked) && kb.isPieceUnit(item) && signedQty < 0;
            const payload = {
              itemId: Number(itemSel.value),
              batchId: batchSel.value ? Number(batchSel.value) : null,
              quantity: Number(signedQty.toFixed(3)),
              reason
            };
            if (isReclassifying) {
              const scrapWt = Number(parseFloat(scrapKgInp?.value || '0').toFixed(3));
              if (!scrapWt || scrapWt <= 0) {
                kb.toast('Enter the weighed scrap weight (kg) to create the Scrap Steel FIFO batch.', 'warning');
                return;
              }
              payload.reclassifyToScrapItemId = Number(scrapItemSel.value);
              payload.scrapWeightKg = scrapWt;
            }

            saveBtn.disabled = true;
            try {
              const res = await kb.api('POST', '/inventory/adjust', payload);
              if (res?.scrapReclassification?.batch?.BatchNo) {
                const sc = res.scrapReclassification;
                kb.toast(
                  `Deducted ${kb.fmtQty(Math.abs(signedQty), item)} from ${item.ItemCode} & created Scrap FIFO Batch ${sc.batch.BatchNo} (+${kb.fmtQty(sc.weightKg, 'Kg')} ${sc.itemCode}).`,
                  'success'
                );
              } else {
                kb.toast(`Stock adjustment (${signedQty > 0 ? '+' : '-'}${kb.fmtQty(Math.abs(signedQty), item)}) recorded.`, 'success');
              }
              if (typeof kb.refreshNotifications === 'function') kb.refreshNotifications();
              kb.closeModal();
              state.tab = 'movements';
              await loadAllData();
            } catch (err) {
              kb.toast(err.message, 'error');
              saveBtn.disabled = false;
            }
          });
        }
      });
    }

    function openReleaseModal(order) {
      const allItems = order.items || [];
      const items = allItems.filter((it) => Number(it.RemainingQty ?? it.OrderedQty ?? 0) > 0.0005);
      const hasKgItem = items.some((it) => !kb.isPieceUnit(it));
      const allZeroStock = items.length === 0 || items.every((it) => itemStock(it) <= 0);
      let relScalePort = null;
      let relScaleReader = null;
      let relScaleConnected = false;

      async function disconnectRelScale() {
        relScaleConnected = false;
        try {
          if (relScaleReader) {
            await relScaleReader.cancel();
            relScaleReader.releaseLock();
          }
        } catch (_) { /* ignore */ }
        try {
          if (relScalePort) await relScalePort.close();
        } catch (_) { /* ignore */ }
        relScaleReader = null;
        relScalePort = null;
      }

      const bodyHtml = `
        <div class="form-grid-3 mb-3">
          <div class="form-group">
            <label>Order &amp; Customer</label>
            <input type="text" class="form-control" readonly value="${kb.esc(order.OrderNo)} — ${kb.esc(order.CustomerName)}" />
          </div>
          <div class="form-group">
            <label for="rel-dr-no">Delivery Receipt No. (DR No.)</label>
            <input type="text" id="rel-dr-no" class="form-control num" maxlength="20" placeholder="e.g. DR-2026-0010" />
          </div>
          <div class="form-group">
            <label for="rel-dr-date">DR Date</label>
            <input type="date" id="rel-dr-date" class="form-control num" value="${kb.todayISO()}" />
          </div>
        </div>

        <div class="scale-panel mb-3">
          <div class="scale-panel-header">
            <div class="scale-panel-title">${hasKgItem ? 'Warehouse Scale & Quantity Capture Panel' : 'Warehouse Quantity Capture Panel (Piece-Billed Items · Optional Scale)'}</div>
            <div id="rel-scale-status" class="scale-status-pill">Manual Entry Ready — Enter qty (${hasKgItem ? 'pcs / kg' : 'pcs'}) or click Simulate</div>
          </div>
          <div class="scale-panel-help">
            Enter actual dispatched pieces (<code>pcs</code>) or weighed kilograms (<code>kg</code>). Digital USB/RS-232 Web Serial scale capture is available for <strong>Kg</strong> bulk/scrap lines (or optional weight checks).
          </div>
          <div class="scale-panel-actions">
            <select id="rel-scale-target" class="form-control" style="width:auto;min-width:230px;padding:6px 10px;font-size:12.5px;">
              ${items.map((it) => {
                const rem = Number(it.RemainingQty ?? it.OrderedQty ?? 0);
                return `<option value="${it.OrderItemID}">[${kb.getBillingUnit(it)}] ${kb.esc(it.ItemCode)} (Rem ${kb.fmtQty(rem, it)})</option>`;
              }).join('')}
            </select>
            <button type="button" class="btn btn-sm btn-outline" id="btn-rel-serial">Connect USB Scale (Web Serial)</button>
            <button type="button" class="btn btn-sm btn-primary" id="btn-rel-sim-scale">Simulate Scale Read</button>
          </div>
          <div id="rel-serial-fallback" style="margin-top:10px;display:none;"></div>
        </div>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Steel Item</th>
                <th>Unit</th>
                <th class="text-right">Remaining / Ordered</th>
                <th class="text-right">Available FIFO Stock</th>
                <th class="text-right" style="width:235px;">Dispatch Qty (0 = skip)</th>
                <th>vs. Remaining</th>
              </tr>
            </thead>
            <tbody id="rel-modal-tbody">
              ${items.map((it) => {
                const isPc = kb.isPieceUnit(it);
                const avail = itemStock(it);
                const ordered = Number(it.OrderedQty ?? it.OrderedKg ?? 0);
                const remaining = Number(it.RemainingQty ?? ordered);
                const short = avail < remaining;
                const maxDispatch = Math.min(remaining, avail);
                const initVal = avail > 0 ? maxDispatch : 0;
                const diff = Number((initVal - remaining).toFixed(3));
                const varBadge = avail <= 0
                  ? '<span class="badge badge-danger">Out of Stock</span>'
                  : Math.abs(diff) < 0.0005
                    ? '<span class="variance-badge is-match">Full Dispatch &#10003;</span>'
                    : `<span class="badge badge-warning">Partial (${kb.fmtQty(initVal, it)} of ${kb.fmtQty(remaining, it)})</span>`;
                return `
                  <tr data-oi-id="${it.OrderItemID}" data-code="${kb.esc(it.ItemCode)}" data-unit="${kb.getBillingUnit(it)}" data-ordered="${ordered}" data-remaining="${remaining}" data-avail="${avail}">
                    <td>
                      <div class="font-semibold text-navy">${kb.esc(it.ItemCode)} — ${kb.esc(it.ItemName)}</div>
                      <div class="text-xs text-muted">${kb.esc(formatSpecs(it))}</div>
                      ${short ? `<span class="badge badge-warning" style="font-size:10px;margin-top:3px;">${avail <= 0 ? 'Out of Stock — Stock In Required' : 'Partial Dispatch Available'}</span>` : ''}
                    </td>
                    <td>${kb.unitBadge(it)}</td>
                    <td class="num text-right">
                      <div class="font-semibold">${kb.fmtQty(remaining, it)}</div>
                      ${Number(it.ReleasedQty || 0) > 0 ? `<div class="text-xs text-muted">of ${kb.fmtQty(ordered, it)} (${kb.fmtQty(it.ReleasedQty, it)} sent)</div>` : ''}
                    </td>
                    <td class="num text-right" style="color:${short ? '#DC2626' : '#0F766E'};font-weight:600;">${kb.fmtQty(avail, it)}</td>
                    <td>
                      <div class="flex gap-1">
                        <input type="number" class="form-control num rel-reported-inp"
                          step="${isPc ? '1' : '0.001'}" min="0" max="${maxDispatch}"
                          value="${isPc ? Math.round(initVal) : initVal.toFixed(3)}"
                          style="text-align:right;font-weight:700;" ${avail <= 0 ? 'disabled' : ''} />
                        <button type="button" class="btn btn-xs btn-secondary rel-sim-scale" title="Simulate capture for this item" ${avail <= 0 ? 'disabled' : ''}>Sim</button>
                      </div>
                    </td>
                    <td class="rel-var-cell">${varBadge}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;

      kb.openModal({
        title: `Submit Warehouse Release — ${order.OrderNo}${order.isPartialFollowUp ? ' (Follow-Up Partial DR)' : ''}`,
        size: 'xl',
        bodyHtml,
        footerHtml: `
          <button class="btn btn-secondary" id="btn-rel-cancel">Cancel</button>
          <button class="btn btn-primary" id="btn-confirm-release" ${allZeroStock ? 'disabled' : ''}>Submit Release &amp; Deduct FIFO</button>
        `,
        onMount: (modalEl) => {
          const drInp = modalEl.querySelector('#rel-dr-no');
          const drDateInp = modalEl.querySelector('#rel-dr-date');
          const tbody = modalEl.querySelector('#rel-modal-tbody');
          const targetSel = modalEl.querySelector('#rel-scale-target');
          const statusPill = modalEl.querySelector('#rel-scale-status');
          const serialBtn = modalEl.querySelector('#btn-rel-serial');
          const topSimBtn = modalEl.querySelector('#btn-rel-sim-scale');
          const cancelBtn = modalEl.querySelector('#btn-rel-cancel');
          const submitBtn = modalEl.querySelector('#btn-confirm-release');

          function setRelScaleStatus(text, modCls) {
            if (!statusPill) return;
            statusPill.className = `scale-status-pill${modCls ? ' ' + modCls : ''}`;
            statusPill.textContent = text;
          }

          function updateRowVariance(tr) {
            const remaining = Number(tr.dataset.remaining || 0);
            const avail = Number(tr.dataset.avail || 0);
            const unit = tr.dataset.unit || 'Kg';
            const inp = tr.querySelector('.rel-reported-inp');
            const varCell = tr.querySelector('.rel-var-cell');
            if (!varCell) return;
            const val = parseFloat(inp.value);
            if (avail <= 0) {
              varCell.innerHTML = '<span class="badge badge-danger">Out of Stock</span>';
              return;
            }
            if (Number.isNaN(val) || val === 0) {
              varCell.innerHTML = '<span class="badge badge-neutral">Omitted (0)</span>';
              return;
            }
            if (val < 0) {
              varCell.innerHTML = '<span class="badge badge-danger">Invalid</span>';
              return;
            }
            if (val > avail + 0.0005) {
              varCell.innerHTML = '<span class="badge badge-danger">Exceeds Stock</span>';
              return;
            }
            if (val > remaining + 0.001) {
              varCell.innerHTML = '<span class="badge badge-danger">Exceeds Remaining</span>';
              return;
            }
            const diff = Number((val - remaining).toFixed(3));
            if (Math.abs(diff) < 0.0005) {
              varCell.innerHTML = '<span class="variance-badge is-match">Full Dispatch &#10003;</span>';
            } else {
              varCell.innerHTML = `<span class="badge badge-warning">Partial (${kb.fmtQty(val, unit)} of ${kb.fmtQty(remaining, unit)})</span>`;
            }
          }

          function simulateForRow(tr) {
            if (!tr) return;
            const avail = Number(tr.dataset.avail || 0);
            const remaining = Number(tr.dataset.remaining || 0);
            const unit = tr.dataset.unit || 'Kg';
            const isPc = unit === 'Piece';
            const code = tr.dataset.code || 'Steel Item';
            const inp = tr.querySelector('.rel-reported-inp');
            if (avail <= 0) {
              kb.toast(`${code} is out of stock — record Stock-In first.`, 'warning');
              return;
            }
            if (targetSel) targetSel.value = tr.dataset.oiId;
            const cap = Math.min(remaining, avail);
            let val;
            if (isPc) {
              val = Math.max(1, Math.min(Math.floor(cap), Math.round(cap)));
              inp.value = String(val);
            } else {
              const offsetFactor = Math.random() < 0.3 ? 0 : -(Math.random() * 0.02);
              const jitter = Number((cap * (1 + offsetFactor)).toFixed(3));
              val = Math.max(0.001, Math.min(cap, jitter));
              inp.value = val.toFixed(3);
            }
            triggerPulse(inp);
            updateRowVariance(tr);

            const labelQty = kb.fmtQty(val, unit);
            setRelScaleStatus(`Simulated Capture (${code}): ${labelQty}`, 'is-simulated');
            triggerPulse(statusPill);
            kb.toast(`Simulated capture for ${code}: ${labelQty}.`, 'success');
          }

          cancelBtn.addEventListener('click', async () => {
            await disconnectRelScale();
            kb.closeModal();
          });

          const closeBtnX = modalEl.querySelector('[data-modal-close]');
          if (closeBtnX) {
            closeBtnX.addEventListener('click', () => { disconnectRelScale(); });
          }

          topSimBtn.addEventListener('click', () => {
            const targetId = targetSel ? targetSel.value : '';
            const tr = tbody.querySelector(`tr[data-oi-id="${targetId}"]`) || tbody.querySelector('tr');
            simulateForRow(tr);
          });

          serialBtn.addEventListener('click', async () => {
            if (relScaleConnected) {
              await disconnectRelScale();
              serialBtn.className = 'btn btn-sm btn-outline';
              serialBtn.textContent = 'Connect USB Scale (Web Serial)';
              setRelScaleStatus('USB Scale disconnected — Manual entry or Simulate ready', '');
              kb.toast('USB scale disconnected.', 'info');
              return;
            }
            if (typeof navigator === 'undefined' || !('serial' in navigator)) {
              setRelScaleStatus('Web Serial requires Chrome/Edge over localhost or HTTPS — Use Manual Entry or Simulate', 'is-warning');
              const fbEl = modalEl.querySelector('#rel-serial-fallback');
              if (fbEl) {
                fbEl.style.display = 'block';
                fbEl.innerHTML = `
                  <div class="alert alert-warning" style="margin:0;align-items:center;justify-content:space-between;flex-wrap:wrap;">
                    <div style="flex:1;min-width:240px;">
                      <strong>Web Serial Unavailable in This Browser / Connection</strong><br />
                      Physical USB scales require Chrome or Edge over <code>localhost</code> or <code>HTTPS</code>. Enter qty manually or use demo mode:
                    </div>
                    <button type="button" class="btn btn-sm btn-primary" id="btn-rel-fallback-sim">Use Simulate Read</button>
                  </div>
                `;
                fbEl.querySelector('#btn-rel-fallback-sim').addEventListener('click', () => {
                  fbEl.style.display = 'none';
                  topSimBtn.click();
                });
              }
              kb.toast("Web Serial API requires Chrome or Edge over localhost/HTTPS. Click 'Simulate Scale Read' to demo capture.", 'info');
              return;
            }
            try {
              setRelScaleStatus('Opening browser USB/Serial port picker...', '');
              const port = await navigator.serial.requestPort();
              await port.open({ baudRate: 9600 });
              relScalePort = port;
              relScaleConnected = true;
              serialBtn.className = 'btn btn-sm btn-success';
              serialBtn.textContent = 'USB Scale Connected (Disconnect)';
              setRelScaleStatus('Connected to USB Scale — Waiting for weight...', 'is-connected');
              kb.toast('USB Digital Scale connected for Warehouse Release!', 'success');

              const decoder = new TextDecoderStream();
              port.readable.pipeTo(decoder.writable).catch(() => {});
              const reader = decoder.readable.getReader();
              relScaleReader = reader;
              let buf = '';

              (async function readLoop() {
                try {
                  while (relScaleConnected) {
                    const { value, done } = await reader.read();
                    if (done) break;
                    buf += value;
                    const parts = buf.split(/[\r\n]+/);
                    buf = parts.pop() || '';
                    for (const line of parts) {
                      const m = line.match(/([0-9]+(?:\.[0-9]+)?)/);
                      if (m) {
                        const val = parseFloat(m[1]);
                        if (val > 0) {
                          const tId = targetSel ? targetSel.value : '';
                          const row = tbody.querySelector(`tr[data-oi-id="${tId}"]`) || tbody.querySelector('tr');
                          if (row) {
                            const inp = row.querySelector('.rel-reported-inp');
                            if (inp && !inp.disabled) {
                              const unit = row.dataset.unit || 'Kg';
                              inp.value = unit === 'Piece' ? String(Math.round(val)) : val.toFixed(3);
                              triggerPulse(inp);
                              updateRowVariance(row);
                              setRelScaleStatus(`Live USB Scale Reading (${row.dataset.code}): ${kb.fmtQty(val, unit)}`, 'is-connected');
                              triggerPulse(statusPill);
                            }
                          }
                        }
                      }
                    }
                  }
                } catch (_) { /* closed */ }
              })();
            } catch (err) {
              const errName = err?.name || '';
              if (errName === 'NotFoundError' || errName === 'AbortError') {
                setRelScaleStatus('No physical USB scale selected — Manual entry or Simulate ready', 'is-warning');
                kb.toast("No physical USB weighing scale detected/selected. Type qty manually or click 'Simulate Scale Read'.", 'info');
              } else {
                setRelScaleStatus('USB scale port unavailable — Use Manual Entry or Simulate', 'is-warning');
                kb.toast("Could not open USB serial port. Use manual entry or click 'Simulate Scale Read'.", 'warning');
              }
            }
          });

          tbody.addEventListener('click', (e) => {
            const simBtn = e.target.closest('.rel-sim-scale');
            if (!simBtn) return;
            simulateForRow(simBtn.closest('tr'));
          });

          tbody.addEventListener('focusin', (e) => {
            const inp = e.target.closest('.rel-reported-inp');
            if (inp && targetSel) {
              const tr = inp.closest('tr');
              if (tr) targetSel.value = tr.dataset.oiId;
            }
          });

          tbody.addEventListener('input', (e) => {
            const inp = e.target.closest('.rel-reported-inp');
            if (inp) updateRowVariance(inp.closest('tr'));
          });

          submitBtn.addEventListener('click', async () => {
            const rows = Array.from(tbody.querySelectorAll('tr'));
            const releaseItems = [];
            for (const tr of rows) {
              const orderItemId = Number(tr.dataset.oiId);
              const avail = Number(tr.dataset.avail);
              const remaining = Number(tr.dataset.remaining);
              const unit = tr.dataset.unit || 'Kg';
              const inp = tr.querySelector('.rel-reported-inp');
              if (inp.disabled) continue;
              const reportedQty = Number(inp.value);
              if (!reportedQty || reportedQty === 0) continue; // omitted in this partial DR
              if (reportedQty < 0) {
                kb.toast('Dispatch quantities cannot be negative.', 'warning');
                return;
              }
              if (unit === 'Piece' && !Number.isInteger(reportedQty)) {
                kb.toast('Dispatch quantity for Piece-billed steel pipes must be a whole number.', 'warning');
                return;
              }
              if (reportedQty > avail + 0.0005) {
                kb.toast(`Dispatch qty (${kb.fmtQty(reportedQty, unit)}) exceeds available FIFO stock (${kb.fmtQty(avail, unit)}).`, 'error');
                return;
              }
              if (reportedQty > remaining + 0.001) {
                kb.toast(`Dispatch qty (${kb.fmtQty(reportedQty, unit)}) exceeds remaining order qty (${kb.fmtQty(remaining, unit)}).`, 'error');
                return;
              }
              releaseItems.push({ orderItemId, reportedQty });
            }

            if (!releaseItems.length) {
              kb.toast('Enter a positive dispatch quantity for at least one line item.', 'warning');
              return;
            }

            submitBtn.disabled = true;
            try {
              const res = await kb.api('POST', '/releases', {
                orderId: order.OrderID,
                deliveryReceiptNo: drInp.value.trim() || null,
                releaseDate: drDateInp?.value || undefined,
                items: releaseItems
              });
              await disconnectRelScale();
              kb.toast(`Warehouse release submitted for ${order.OrderNo}!`, 'success');
              if (typeof kb.refreshNotifications === 'function') kb.refreshNotifications();
              kb.closeModal();
              await loadAllData();

              // Display FIFO batches consumed trace modal
              const consumed = res.fifoDeductions || res.fifoTrace || res.batchesConsumed || res.items || [];
              if (consumed.length) {
                const traceRows = [];
                consumed.forEach((entry) => {
                  const unit = entry.billingUnit || entry.BillingUnit || 'Kg';
                  if (Array.isArray(entry.batches)) {
                    entry.batches.forEach((b) => traceRows.push({
                      item: entry.itemCode || entry.ItemCode || `Item #${entry.itemId || ''}`,
                      unit,
                      batchNo: b.BatchNo,
                      deducted: b.DeductedKg,
                      remaining: b.NewRemainingKg
                    }));
                  } else if (entry.BatchNo) {
                    traceRows.push({
                      item: entry.ItemCode || `OrderItem #${entry.OrderItemID || ''}`,
                      unit,
                      batchNo: entry.BatchNo,
                      deducted: entry.DeductedKg ?? entry.ReportedKg,
                      remaining: entry.NewRemainingKg
                    });
                  }
                });
                if (traceRows.length) {
                  kb.openModal({
                    title: `FIFO Deduction Trace — ${order.OrderNo}`,
                    size: 'md',
                    bodyHtml: `
                      <div class="alert alert-success" style="margin-bottom:14px;">
                        <div>
                          <strong>FIFO Stock Deduction Completed</strong><br />
                          Oldest active batches were deducted in FIFO order. DR <strong>${kb.esc(res.release?.DeliveryReceiptNo || order.OrderNo)}</strong> is now ready for Billing Quantity Verification.
                        </div>
                      </div>
                      <div class="table-wrap">
                        <table class="data-table">
                          <thead><tr><th>Item</th><th>Batch No</th><th class="text-right">Deducted</th><th class="text-right">New Remaining</th></tr></thead>
                          <tbody>
                            ${traceRows.map((r) => `
                              <tr>
                                <td class="font-semibold">${kb.esc(r.item)}</td>
                                <td class="num font-bold text-navy">${kb.esc(r.batchNo)}</td>
                                <td class="num text-right text-danger font-semibold">-${kb.fmtQty(r.deducted, r.unit)}</td>
                                <td class="num text-right">${r.remaining != null ? kb.fmtQty(r.remaining, r.unit) : '—'}</td>
                              </tr>
                            `).join('')}
                          </tbody>
                        </table>
                      </div>
                    `,
                    footerHtml: `<button class="btn btn-primary" onclick="window.KiloBill.closeModal()">Done</button>`
                  });
                }
              }
            } catch (err) {
              kb.toast(err.message, 'error');
              submitBtn.disabled = false;
            }
          });
        }
      });
    }

    function renderItemsTab() {
      const highlightId = Number(params?.openId || params?.highlightId || 0);

      tabBody.innerHTML = `
        <div class="card">
          <div class="card-header">
            <div class="toolbar-group">
              <input type="text" id="inv-item-search" class="search-input" value="${kb.esc(state.itemSearch)}" placeholder="Search item code, name, or category..." />
              <select id="inv-cat-filter" class="form-control" style="width:auto;">
                <option value="all">All Categories</option>
                ${state.categories.map((c) => `
                  <option value="${c.CategoryID}" ${String(state.itemCategoryFilter) === String(c.CategoryID) ? 'selected' : ''}>${kb.esc(c.CategoryName)}</option>
                `).join('')}
              </select>
              <div class="filter-pills" id="inv-unit-pills">
                ${['all', 'Piece', 'Kg'].map((u) => `
                  <button type="button" class="pill-btn ${state.itemUnitFilter === u ? 'active' : ''}" data-unit="${u}">${u === 'all' ? 'All Units' : u}</button>
                `).join('')}
              </div>
              <label class="checkbox-row" style="font-size:12.5px;">
                <input type="checkbox" id="inv-lowstock-only" ${state.lowStockOnly ? 'checked' : ''} />
                <span>Low Stock Only</span>
              </label>
            </div>
            <div class="toolbar-group">
              <span class="text-xs text-muted" id="inv-items-count"></span>
              ${isWarehouse ? `
                <button class="btn btn-sm btn-secondary" id="btn-manage-cats">Manage Categories</button>
                <button class="btn btn-sm btn-primary" id="btn-add-item">+ Add Steel Item</button>
              ` : ''}
            </div>
          </div>
          <div class="card-body no-pad">
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Steel Item</th>
                    <th>Unit</th>
                    <th>Category</th>
                    <th>Mayer Steel Specs</th>
                    <th class="text-right">Unit Price (VAT-Inc)</th>
                    <th class="text-right">Stock Qty</th>
                    <th class="text-right">Reorder Level</th>
                    <th>Status</th>
                    ${isWarehouse ? '<th class="text-right">Actions</th>' : ''}
                  </tr>
                </thead>
                <tbody id="inv-items-tbody"></tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      const tbody = tabBody.querySelector('#inv-items-tbody');
      const countEl = tabBody.querySelector('#inv-items-count');

      function renderItemRows() {
        const q = state.itemSearch.trim().toLowerCase();
        const filtered = state.items.filter((it) => {
          if (state.itemCategoryFilter !== 'all' && Number(it.CategoryID) !== Number(state.itemCategoryFilter)) return false;
          if (state.itemUnitFilter !== 'all' && kb.getBillingUnit(it) !== state.itemUnitFilter) return false;
          if (state.lowStockOnly && !(Boolean(it.IsActive) && itemStock(it) <= itemReorder(it))) return false;
          if (q && !`${it.ItemCode} ${it.ItemName} ${it.CategoryName || ''} ${it.NominalSize || ''} ${it.ScheduleGauge || ''}`.toLowerCase().includes(q)) return false;
          return true;
        });

        countEl.textContent = `${filtered.length} of ${state.items.length} SKU(s)`;

        tbody.innerHTML = filtered.length ? filtered.map((it) => {
          const stk = itemStock(it);
          const reo = itemReorder(it);
          const prc = itemPrice(it);
          const isLow = Boolean(it.IsActive) && stk <= reo;
          const isHl = highlightId && Number(it.ItemID) === highlightId;
          return `
            <tr class="${isHl ? 'row-highlight' : (isLow ? 'row-low-stock' : '')}" data-id="${it.ItemID}">
              <td>
                <div class="font-bold text-navy">${kb.esc(it.ItemCode)}</div>
                <div class="text-sm">${kb.esc(it.ItemName)}</div>
              </td>
              <td>${kb.unitBadge(it)}</td>
              <td><span class="badge badge-neutral">${kb.esc(it.CategoryName || '')}</span></td>
              <td class="text-xs text-muted">${kb.esc(formatSpecs(it))}</td>
              <td class="num text-right">${prc != null ? kb.fmtUnitPrice(prc, it) : '<span class="text-muted">Unpriced</span>'}</td>
              <td class="num text-right font-bold" style="color:${isLow ? '#DC2626' : '#1B365D'};">${kb.fmtQty(stk, it)}</td>
              <td class="num text-right text-muted">${kb.fmtQty(reo, it)}</td>
              <td>
                ${!it.IsActive ? kb.statusBadge('Inactive') : isLow ? kb.statusBadge('Low Stock') : kb.statusBadge('In Stock')}
              </td>
              ${isWarehouse ? `
                <td class="text-right">
                  <div class="action-btns">
                    <button class="btn btn-xs btn-primary btn-row-stockin" data-id="${it.ItemID}">+ Stock In</button>
                    <button class="btn btn-xs btn-secondary btn-row-edit" data-id="${it.ItemID}">Edit</button>
                  </div>
                </td>
              ` : ''}
            </tr>
          `;
        }).join('') : `<tr><td colspan="${isWarehouse ? 9 : 8}"><div class="empty-state">No steel items match your filter.</div></td></tr>`;
      }

      tabBody.querySelector('#inv-item-search').addEventListener('input', (e) => {
        state.itemSearch = e.target.value;
        renderItemRows();
      });
      tabBody.querySelector('#inv-cat-filter').addEventListener('change', (e) => {
        state.itemCategoryFilter = e.target.value;
        renderItemRows();
      });
      tabBody.querySelector('#inv-unit-pills').addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-unit]');
        if (!btn) return;
        state.itemUnitFilter = btn.dataset.unit;
        tabBody.querySelectorAll('#inv-unit-pills .pill-btn').forEach((b) => b.classList.toggle('active', b === btn));
        renderItemRows();
      });
      tabBody.querySelector('#inv-lowstock-only').addEventListener('change', (e) => {
        state.lowStockOnly = e.target.checked;
        renderItemRows();
      });
      const addItemBtn = tabBody.querySelector('#btn-add-item');
      if (addItemBtn) addItemBtn.addEventListener('click', () => openItemFormModal(null));
      const catBtn = tabBody.querySelector('#btn-manage-cats');
      if (catBtn) catBtn.addEventListener('click', openCategoriesModal);

      tbody.addEventListener('click', (e) => {
        const siBtn = e.target.closest('.btn-row-stockin');
        if (siBtn) { openStockInModal(Number(siBtn.dataset.id)); return; }
        const edBtn = e.target.closest('.btn-row-edit');
        if (edBtn) {
          const item = state.items.find((i) => Number(i.ItemID) === Number(edBtn.dataset.id));
          if (item) openItemFormModal(item);
        }
      });

      renderItemRows();

      if (highlightId) {
        const hlRow = tabBody.querySelector(`tr[data-id="${highlightId}"]`);
        if (hlRow) hlRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }

    function renderBatchesTab() {
      // Compute true per-item FIFO queue rank among active batches (DateRecorded ASC, BatchID ASC)
      const fifoRankByBatchId = new Map();
      const counterByItem = new Map();
      const sortedActive = [...state.batches]
        .filter((b) => Number(b.RemainingKg || 0) > 0)
        .sort((a, b) => {
          const dDiff = new Date(a.DateRecorded).getTime() - new Date(b.DateRecorded).getTime();
          return dDiff !== 0 ? dDiff : Number(a.BatchID) - Number(b.BatchID);
        });
      sortedActive.forEach((b) => {
        const nextRank = (counterByItem.get(b.ItemID) || 0) + 1;
        counterByItem.set(b.ItemID, nextRank);
        fifoRankByBatchId.set(b.BatchID, nextRank);
      });

      const filtered = state.batches.filter((b) => {
        if (state.batchItemFilter !== 'all' && Number(b.ItemID) !== Number(state.batchItemFilter)) return false;
        if (state.batchActiveOnly && !(Number(b.RemainingKg) > 0)) return false;
        return true;
      });

      tabBody.innerHTML = `
        <div class="card">
          <div class="card-header">
            <div class="toolbar-group">
              <select id="batch-item-filter" class="form-control" style="width:auto;min-width:240px;">
                <option value="all">All Steel Items</option>
                ${state.items.map((it) => `
                  <option value="${it.ItemID}" ${String(state.batchItemFilter) === String(it.ItemID) ? 'selected' : ''}>
                    ${kb.esc(it.ItemCode)} — ${kb.esc(it.ItemName)}
                  </option>
                `).join('')}
              </select>
              <label class="checkbox-row" style="font-size:12.5px;">
                <input type="checkbox" id="batch-active-only" ${state.batchActiveOnly ? 'checked' : ''} />
                <span>Active Batches Only (Remaining &gt; 0)</span>
              </label>
            </div>
            <div class="toolbar-group">
              ${isWarehouse ? `<button class="btn btn-sm btn-primary" id="btn-tab-stockin">+ Stock In (Auto-Batch)</button>` : ''}
            </div>
          </div>
          <div class="card-body no-pad">
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>FIFO Queue Priority</th>
                    <th>Batch No</th>
                    <th>Steel Item</th>
                    <th>Source</th>
                    <th>Date Recorded</th>
                    <th style="min-width:210px;">Remaining vs. Original Qty</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  ${filtered.length ? filtered.map((b) => {
                    const qty = Number(b.QuantityKg || 0);
                    const rem = Number(b.RemainingKg || 0);
                    const pct = qty > 0 ? Math.round((rem / qty) * 100) : 0;
                    const fillCls = rem <= 0 ? 'danger' : pct <= 25 ? 'warning' : 'success';
                    const rank = fifoRankByBatchId.get(b.BatchID) || null;
                    const fifoBadge = rank === 1
                      ? '<span class="fifo-first-badge">#1 Oldest — Deducted First</span>'
                      : rank
                        ? `<span class="badge badge-navy">#${rank} in FIFO Queue</span>`
                        : '<span class="text-muted text-xs">—</span>';

                    return `
                      <tr>
                        <td class="num">${fifoBadge}</td>
                        <td class="num font-bold text-navy">${kb.esc(b.BatchNo)}</td>
                        <td>
                          <div class="font-semibold">${kb.esc(b.ItemCode || '')} — ${kb.esc(b.ItemName || '')}</div>
                          <div class="mt-1">${kb.unitBadge(b)}</div>
                        </td>
                        <td>${kb.statusBadge(b.SourceType)}</td>
                        <td class="num text-xs">${kb.fmtDateTime(b.DateRecorded)}</td>
                        <td>
                          <div class="flex justify-between text-xs num mb-1">
                            <strong>${kb.fmtQty(rem, b)}</strong>
                            <span class="text-muted">of ${kb.fmtQty(qty, b)} (${pct}%)</span>
                          </div>
                          <div class="progress-bar">
                            <div class="progress-fill ${fillCls}" style="width:${pct}%;"></div>
                          </div>
                        </td>
                        <td>${rem > 0 ? '<span class="badge badge-success">Available</span>' : '<span class="badge badge-neutral">Depleted</span>'}</td>
                      </tr>
                    `;
                  }).join('') : '<tr><td colspan="7"><div class="empty-state">No FIFO stock batches match this filter.</div></td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      tabBody.querySelector('#batch-item-filter').addEventListener('change', (e) => {
        state.batchItemFilter = e.target.value;
        renderBatchesTab();
      });
      tabBody.querySelector('#batch-active-only').addEventListener('change', (e) => {
        state.batchActiveOnly = e.target.checked;
        renderBatchesTab();
      });
      const siBtn = tabBody.querySelector('#btn-tab-stockin');
      if (siBtn) siBtn.addEventListener('click', () => openStockInModal());
    }

    function renderReleasesTab() {
      if (!state.pendingOrders.length) {
        tabBody.innerHTML = `
          <div class="card">
            <div class="empty-state">
              <div class="empty-state-title">No Pending Orders Awaiting Release</div>
              <div class="empty-state-desc">New orders placed by Billing Clerks will appear here for FIFO warehouse release.</div>
            </div>
          </div>
        `;
        return;
      }

      tabBody.innerHTML = state.pendingOrders.map((ord) => {
        const items = ord.items || [];
        const remItems = items.filter((i) => Number(i.RemainingQty ?? i.OrderedQty ?? 0) > 0.0005);
        const allInStock = ord.allInStock !== undefined
          ? Boolean(ord.allInStock)
          : remItems.every((i) => itemStock(i) >= Number(i.RemainingQty ?? i.OrderedQty ?? 0));
        return `
          <div class="card" style="border-left:4px solid ${allInStock ? '#0F766E' : '#D97706'};">
            <div class="card-header">
              <div>
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="card-title num">${kb.esc(ord.OrderNo)}</span>
                  <span>&mdash; ${kb.esc(ord.CustomerName)}</span>
                  <span class="badge badge-neutral">${kb.esc(ord.FulfillmentType)}</span>
                  ${ord.isPartialFollowUp ? `<span class="badge badge-copper">Partial Follow-Up (${ord.ExistingReleaseCount} DR sent)</span>` : ''}
                  ${allInStock
                    ? '<span class="badge badge-success">Stock Sufficient</span>'
                    : '<span class="badge badge-warning">Partial / Requires Production</span>'}
                </div>
                <div class="card-subtitle">Order Date: <span class="num">${kb.fmtDate(ord.OrderDate)}</span></div>
              </div>
              <button class="btn btn-primary btn-open-release" data-order-id="${ord.OrderID}">
                ${ord.isPartialFollowUp ? 'Submit Follow-Up Release (DR)' : 'Dispatch & Submit Release (FIFO)'}
              </button>
            </div>
            <div class="card-body no-pad">
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Steel Item</th>
                      <th>Unit</th>
                      <th>Specifications</th>
                      <th class="text-right">Ordered</th>
                      <th class="text-right">Remaining</th>
                      <th class="text-right">Available FIFO Stock</th>
                      <th>Availability</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${items.map((it) => {
                      const ordered = Number(it.OrderedQty ?? it.OrderedKg ?? 0);
                      const remaining = Number(it.RemainingQty ?? ordered);
                      const avail = itemStock(it);
                      const ok = avail >= remaining;
                      return `
                        <tr>
                          <td class="font-semibold">${kb.esc(it.ItemCode)} — ${kb.esc(it.ItemName)}</td>
                          <td>${kb.unitBadge(it)}</td>
                          <td class="text-xs text-muted">${kb.esc(formatSpecs(it))}</td>
                          <td class="num text-right">${kb.fmtQty(ordered, it)}</td>
                          <td class="num text-right font-semibold">${kb.fmtQty(remaining, it)}</td>
                          <td class="num text-right">${kb.fmtQty(avail, it)}</td>
                          <td>${remaining <= 0.0005 ? '<span class="badge badge-info">Fully Sent</span>' : ok ? '<span class="badge badge-success">Ready</span>' : '<span class="badge badge-danger">Short Stock</span>'}</td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        `;
      }).join('');

      tabBody.querySelectorAll('.btn-open-release').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ord = state.pendingOrders.find((o) => Number(o.OrderID) === Number(btn.dataset.orderId));
          if (ord) openReleaseModal(ord);
        });
      });
    }

    function renderMovementsTab() {
      const filtered = state.movements.filter((m) => {
        if (state.movItemFilter !== 'all' && Number(m.ItemID) !== Number(state.movItemFilter)) return false;
        if (state.movTypeFilter !== 'all' && m.MovementType !== state.movTypeFilter) return false;
        return true;
      });

      tabBody.innerHTML = `
        <div class="card">
          <div class="card-header">
            <div class="toolbar-group">
              <select id="mov-item-filter" class="form-control" style="width:auto;min-width:220px;">
                <option value="all">All Steel Items</option>
                ${state.items.map((it) => `
                  <option value="${it.ItemID}" ${String(state.movItemFilter) === String(it.ItemID) ? 'selected' : ''}>
                    ${kb.esc(it.ItemCode)} — ${kb.esc(it.ItemName)}
                  </option>
                `).join('')}
              </select>
              <select id="mov-type-filter" class="form-control" style="width:auto;">
                <option value="all">All Movement Types</option>
                ${['Receive', 'Produce', 'Release', 'Sale', 'Adjust'].map((t) => `
                  <option value="${t}" ${state.movTypeFilter === t ? 'selected' : ''}>${t}</option>
                `).join('')}
              </select>
            </div>
            <div class="toolbar-group">
              ${isWarehouse ? `<button class="btn btn-sm btn-primary" id="btn-tab-adjust">+ Record Stock Adjustment</button>` : ''}
            </div>
          </div>
          <div class="card-body no-pad">
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Date &amp; Time</th>
                    <th>Type</th>
                    <th>Steel Item</th>
                    <th>FIFO Batch</th>
                    <th class="text-right">Quantity Delta</th>
                    <th>Reference</th>
                    <th>Reason</th>
                    <th>Staff</th>
                  </tr>
                </thead>
                <tbody>
                  ${filtered.length ? filtered.map((m) => {
                    const qty = Number(m.QuantityKg || 0);
                    return `
                      <tr>
                        <td class="num text-xs">${kb.fmtDateTime(m.MovedAt)}</td>
                        <td>${kb.statusBadge(m.MovementType)}</td>
                        <td>
                          <div class="font-semibold">${kb.esc(m.ItemCode || '')} ${kb.esc(m.ItemName || '')}</div>
                          <div>${kb.unitBadge(m)}</div>
                        </td>
                        <td class="num text-xs">${kb.esc(m.BatchNo || '—')}</td>
                        <td class="num text-right font-bold" style="color:${qty >= 0 ? '#0F766E' : '#DC2626'};">
                          ${qty > 0 ? '+' : '-'}${kb.fmtQty(Math.abs(qty), m)}
                        </td>
                        <td class="num text-xs">${kb.esc(m.ReferenceNo || '—')}</td>
                        <td class="text-xs" style="max-width:240px;">${kb.esc(m.Reason || '—')}</td>
                        <td class="text-xs">${kb.esc(m.MovedByName || '—')}</td>
                      </tr>
                    `;
                  }).join('') : '<tr><td colspan="8"><div class="empty-state">No inventory movements match this filter.</div></td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      tabBody.querySelector('#mov-item-filter').addEventListener('change', (e) => {
        state.movItemFilter = e.target.value;
        renderMovementsTab();
      });
      tabBody.querySelector('#mov-type-filter').addEventListener('change', (e) => {
        state.movTypeFilter = e.target.value;
        renderMovementsTab();
      });
      const adjBtn = tabBody.querySelector('#btn-tab-adjust');
      if (adjBtn) adjBtn.addEventListener('click', () => openAdjustModal());
    }

    function renderDailyReportTab() {
      mountDailyStockReport(tabBody, { state: state.dailyReportState });
    }

    function renderActiveTab() {
      tabsEl.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === state.tab));
      if (state.tab === 'items') renderItemsTab();
      else if (state.tab === 'batches') renderBatchesTab();
      else if (state.tab === 'releases' && isWarehouse) renderReleasesTab();
      else if (state.tab === 'daily-report') renderDailyReportTab();
      else renderMovementsTab();
    }

    // Wire top buttons & tabs
    const topSi = container.querySelector('#btn-top-stockin');
    if (topSi) topSi.addEventListener('click', () => openStockInModal());
    const topAdj = container.querySelector('#btn-top-adjust');
    if (topAdj) topAdj.addEventListener('click', () => openAdjustModal());

    tabsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.tab-btn');
      if (!btn) return;
      state.tab = btn.dataset.tab;
      renderActiveTab();
    });

    loadAllData().catch((err) => {
      tabBody.innerHTML = `<div class="alert alert-danger">${kb.esc(err.message)}</div>`;
      kb.toast(err.message, 'error');
    });
  }

  window.KiloBill.registerScreen('inventory', renderInventoryScreen);
})();

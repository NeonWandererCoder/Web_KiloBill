/* ==========================================================================
   KILOBILL SHARED FRONTEND API & UI HELPERS (window.KiloBill)
   Zero-dependency, XSS-safe, LAN offline-ready
   ========================================================================== */
(function (global) {
  'use strict';

  const STORAGE_TOKEN_KEY = 'kilobill_token';
  const STORAGE_USER_KEY = 'kilobill_user';

  const screenRegistry = new Map();
  let _onUnauthorized = null;
  let _onActivity = null;
  let _navigateHandler = null;
  let _refreshNotifHandler = null;
  let _modalEscHandler = null;

  /* ---------- Session Storage ---------- */
  function getToken() {
    try {
      return localStorage.getItem(STORAGE_TOKEN_KEY) || '';
    } catch (_) {
      return '';
    }
  }

  function getUser() {
    try {
      const raw = localStorage.getItem(STORAGE_USER_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }

  function setSession(token, user) {
    try {
      if (token) localStorage.setItem(STORAGE_TOKEN_KEY, token);
      if (user) localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(user));
    } catch (_) {
      // Ignore storage quota issues
    }
  }

  function clearSession() {
    try {
      localStorage.removeItem(STORAGE_TOKEN_KEY);
      localStorage.removeItem(STORAGE_USER_KEY);
    } catch (_) {
      // Ignore
    }
  }

  function hasRole(...roles) {
    const user = getUser();
    if (!user) return false;
    const roleName = user.roleName || user.RoleName || '';
    return roles.includes(roleName);
  }

  /* ---------- Backend Mode Detection (Live Express/SQL vs Static Preview) ---------- */
  const nativeFetch = typeof global.fetch === 'function' ? global.fetch.bind(global) : null;
  let _backendMode = null; // null | 'live' | 'static'
  let _detectPromise = null;

  function hasDemoEngine() {
    return Boolean(global.KiloDemoAPI && typeof global.KiloDemoAPI.handle === 'function');
  }

  async function detectBackendMode() {
    if (_backendMode !== null) return _backendMode;
    if (!hasDemoEngine()) {
      _backendMode = 'live';
      return _backendMode;
    }
    if (_detectPromise) return _detectPromise;

    _detectPromise = (async () => {
      if (!nativeFetch) {
        _backendMode = 'static';
        return _backendMode;
      }

      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 2500) : null;

      try {
        const res = await nativeFetch('/api/health', {
          method: 'GET',
          headers: { 'Accept': 'application/json' },
          cache: 'no-store',
          signal: controller ? controller.signal : undefined
        });

        const ct = (res.headers && res.headers.get('content-type')) || '';
        if (ct.toLowerCase().includes('application/json')) {
          const data = await res.json().catch(() => null);
          if (res.ok && data && data.status === 'ok') {
            _backendMode = 'live';
            return _backendMode;
          }
          // Preserve live mode if local Express server responded with structured JSON DB error (503)
          if (res.status === 503 && data && data.status === 'error') {
            _backendMode = 'live';
            return _backendMode;
          }
        }

        _backendMode = 'static';
        return _backendMode;
      } catch (_) {
        _backendMode = 'static';
        return _backendMode;
      } finally {
        if (timer) clearTimeout(timer);
      }
    })();

    return _detectPromise;
  }

  // Trigger single non-blocking health probe on boot
  detectBackendMode();

  // Transparently intercept direct fetch('/api/...') calls (e.g. logout in app.js) ONLY in static preview mode
  if (nativeFetch) {
    global.fetch = async function kiloBillFetch(input, init) {
      const reqUrl = typeof input === 'string' ? input : (input && input.url) || '';
      const isApiPath = reqUrl === '/api' || reqUrl.startsWith('/api/');
      const isHealthPath = reqUrl === '/api/health' || reqUrl.startsWith('/api/health?');

      if (isApiPath && !isHealthPath && hasDemoEngine()) {
        const mode = await detectBackendMode();
        if (mode === 'static') {
          const method = String(
            (init && init.method) || (typeof input === 'object' && input && input.method) || 'GET'
          ).toUpperCase();
          let bodyObj = null;
          if (init && typeof init.body === 'string' && init.body) {
            try {
              bodyObj = JSON.parse(init.body);
            } catch (_) {
              bodyObj = null;
            }
          }
          let reqToken = getToken();
          if (init && init.headers) {
            const authVal =
              init.headers.Authorization ||
              init.headers.authorization ||
              (typeof init.headers.get === 'function' ? init.headers.get('Authorization') : '');
            if (typeof authVal === 'string' && authVal.startsWith('Bearer ')) {
              reqToken = authVal.slice(7).trim();
            }
          }
          const demoRes = await Promise.resolve(global.KiloDemoAPI.handle(method, reqUrl, bodyObj, reqToken));
          const status = Number(demoRes && demoRes.status) || 200;
          const payload = demoRes && demoRes.data !== undefined ? demoRes.data : {};
          return new Response(JSON.stringify(payload), {
            status: status,
            headers: { 'Content-Type': 'application/json' }
          });
        }
      }
      return nativeFetch(input, init);
    };
  }

  function getBackendMode() {
    return _backendMode;
  }

  function isStaticPreview() {
    return _backendMode === 'static';
  }

  /* ---------- API Client ---------- */
  function normalizeApiPath(path) {
    if (!path) return '/api';
    if (path.startsWith('http://') || path.startsWith('https://')) return path;
    if (path.startsWith('/api/')) return path;
    if (path === '/api') return path;
    return '/api' + (path.startsWith('/') ? path : '/' + path);
  }

  async function api(method, path, body, options) {
    const upperMethod = String(method || 'GET').toUpperCase();
    const url = normalizeApiPath(path);
    const optsArg = options && typeof options === 'object' ? options : {};
    const token = getToken();

    // Check once on boot whether a live Express + SQL Server backend is reachable
    const mode = await detectBackendMode();
    if (mode === 'static' && hasDemoEngine()) {
      const demoRes = await Promise.resolve(global.KiloDemoAPI.handle(upperMethod, url, body, token));
      const status = Number(demoRes && demoRes.status) || 200;
      const data = demoRes ? demoRes.data : null;

      if (status === 401) {
        const isLoginEndpoint = url.includes('/api/auth/login');
        const code = (data && data.code) || '';
        const msg = (data && (data.error || data.message)) ||
          (code === 'SESSION_EXPIRED'
            ? 'Your session expired after 15 minutes of inactivity. Please sign in again.'
            : 'Authentication required. Please sign in.');

        if (!isLoginEndpoint) {
          clearSession();
          if (typeof _onUnauthorized === 'function') {
            _onUnauthorized(msg, code);
          }
        }
        const err = new Error(msg);
        err.status = 401;
        err.code = code;
        err.data = data;
        throw err;
      }

      if (status < 200 || status >= 300) {
        const errMsg = (data && (data.error || data.message)) || ('Request failed (HTTP ' + status + ')');
        const err = new Error(errMsg);
        err.status = status;
        err.data = data;
        throw err;
      }

      if (token && typeof _onActivity === 'function' && !optsArg.background && !optsArg.silent && !url.includes('/api/auth/logout')) {
        _onActivity();
      }

      return data;
    }

    const headers = {
      'Accept': 'application/json'
    };

    if (token) {
      headers['Authorization'] = 'Bearer ' + token;
    }

    const opts = {
      method: upperMethod,
      headers: headers
    };

    if (body !== undefined && body !== null && upperMethod !== 'GET' && upperMethod !== 'HEAD') {
      headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }

    let res;
    try {
      res = await nativeFetch(url, opts);
    } catch (networkErr) {
      throw new Error('Cannot reach KiloBill server. Check LAN/server connection.');
    }

    const contentType = res.headers.get('content-type') || '';
    let data = null;
    if (contentType.includes('application/json')) {
      try {
        data = await res.json();
      } catch (_) {
        data = null;
      }
    } else {
      const txt = await res.text().catch(() => '');
      data = txt ? { message: txt } : null;
    }

    if (res.status === 401) {
      const isLoginEndpoint = url.includes('/api/auth/login');
      const code = (data && data.code) || '';
      const msg = (data && (data.error || data.message)) ||
        (code === 'SESSION_EXPIRED'
          ? 'Your session expired after 15 minutes of inactivity. Please sign in again.'
          : 'Authentication required. Please sign in.');

      if (!isLoginEndpoint) {
        clearSession();
        if (typeof _onUnauthorized === 'function') {
          _onUnauthorized(msg, code);
        }
      }
      const err = new Error(msg);
      err.status = 401;
      err.code = code;
      err.data = data;
      throw err;
    }

    if (!res.ok) {
      const errMsg = (data && (data.error || data.message)) || ('Request failed (HTTP ' + res.status + ')');
      const err = new Error(errMsg);
      err.status = res.status;
      err.data = data;
      throw err;
    }

    // Track user activity only on successful user-initiated authenticated requests (skip background polling)
    if (token && typeof _onActivity === 'function' && !optsArg.background && !optsArg.silent && !url.includes('/api/auth/logout')) {
      _onActivity();
    }

    return data;
  }

  /* ---------- Formatting Utilities ---------- */
  function esc(val) {
    if (val === null || val === undefined) return '';
    return String(val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toNumber(n) {
    if (n === null || n === undefined || n === '') return 0;
    const parsed = Number(n);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function fmtNum(num, dec) {
    const decimals = typeof dec === 'number' ? dec : 2;
    const val = toNumber(num);
    return val.toLocaleString('en-PH', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  }

  function fmtPeso(num) {
    const val = toNumber(num);
    const neg = val < 0;
    const formatted = Math.abs(val).toLocaleString('en-PH', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
    return (neg ? '-₱' : '₱') + formatted;
  }

  function fmtKg(num) {
    const val = toNumber(num);
    return val.toLocaleString('en-PH', {
      minimumFractionDigits: 3,
      maximumFractionDigits: 3
    }) + ' kg';
  }

  function getBillingUnit(unitOrItem) {
    if (unitOrItem && typeof unitOrItem === 'object') {
      const u = unitOrItem.BillingUnit ?? unitOrItem.billingUnit ?? unitOrItem.unit ?? '';
      return String(u).toLowerCase().startsWith('p') ? 'Piece' : 'Kg';
    }
    const s = String(unitOrItem || '').trim().toLowerCase();
    return (s === 'piece' || s === 'pieces' || s === 'pc' || s === 'pcs') ? 'Piece' : 'Kg';
  }

  function isPieceUnit(unitOrItem) {
    return getBillingUnit(unitOrItem) === 'Piece';
  }

  function unitShort(unitOrItem) {
    return isPieceUnit(unitOrItem) ? 'pcs' : 'kg';
  }

  function unitPerLabel(unitOrItem) {
    return isPieceUnit(unitOrItem) ? '/pc' : '/kg';
  }

  function unitBadge(unitOrItem) {
    const piece = isPieceUnit(unitOrItem);
    return piece
      ? '<span class="badge badge-navy" style="font-size:10.5px;padding:1px 7px;">Piece</span>'
      : '<span class="badge badge-copper" style="font-size:10.5px;padding:1px 7px;">Kg</span>';
  }

  function fmtQtyPlain(num, unitOrItem) {
    const val = toNumber(num);
    if (isPieceUnit(unitOrItem)) {
      if (Math.abs(val - Math.round(val)) < 0.0005) {
        return Math.round(val).toLocaleString('en-PH');
      }
      return Number(val.toFixed(3)).toLocaleString('en-PH', { maximumFractionDigits: 3 });
    }
    return val.toLocaleString('en-PH', {
      minimumFractionDigits: 3,
      maximumFractionDigits: 3
    });
  }

  function fmtQty(num, unitOrItem) {
    return `${fmtQtyPlain(num, unitOrItem)} ${unitShort(unitOrItem)}`;
  }

  function fmtUnitPrice(num, unitOrItem) {
    return `${fmtPeso(num)} / ${isPieceUnit(unitOrItem) ? 'pc' : 'kg'}`;
  }

  function fmtCreditLimit(limit) {
    if (limit === null || limit === undefined || limit === '') return 'No Fixed Limit';
    return fmtPeso(limit);
  }

  function computeVatInclusive(grossAmount, isVatExempt) {
    const gross = Math.round((toNumber(grossAmount) + Number.EPSILON) * 100) / 100;
    if (isVatExempt) {
      return {
        gross,
        vatableSales: gross,
        subtotal: gross,
        vatRate: 0,
        vatAmount: 0,
        totalAmount: gross
      };
    }
    const subtotal = Math.round(((gross / 1.12) + Number.EPSILON) * 100) / 100;
    const vatAmount = Math.round(((gross - subtotal) + Number.EPSILON) * 100) / 100;
    return {
      gross,
      vatableSales: subtotal,
      subtotal,
      vatRate: 12,
      vatAmount,
      totalAmount: gross
    };
  }

  function fmtSteelSpecs(item) {
    if (!item || typeof item !== 'object') return 'Standard Steel Spec';
    const nom = item.NominalSize ?? item.nominalSize;
    const sch = item.ScheduleGauge ?? item.scheduleGauge;
    const end = item.EndType ?? item.endType;
    const len = item.LengthM ?? item.lengthM;
    const stdWt = item.StandardWeightKg ?? item.standardWeightKg;

    const parts = [];
    if (nom && String(nom).trim()) parts.push(String(nom).trim());
    if (sch && String(sch).trim()) parts.push(String(sch).trim());
    if (end && String(end).trim() && String(end).trim().toUpperCase() !== 'N/A') parts.push(String(end).trim());
    if (len !== null && len !== undefined && len !== '' && Number(len) > 0) parts.push(`${fmtNum(len, 2)}m`);
    if (stdWt !== null && stdWt !== undefined && stdWt !== '' && Number(stdWt) > 0) parts.push(`${fmtNum(stdWt, 1)} kg/pc`);

    if (parts.length) return parts.join(' · ');

    // Legacy fallback if older dimension fields are present
    const od = item.OuterDiameterMm ?? item.outerDiameterMm;
    const wt = item.WallThicknessMm ?? item.wallThicknessMm;
    const hasOd = od !== null && od !== undefined && od !== '' && Number(od) > 0;
    const hasWt = wt !== null && wt !== undefined && wt !== '' && Number(wt) > 0;
    if (hasOd && hasWt) return `OD ${fmtNum(od, 1)}mm × ${fmtNum(wt, 2)}mm`;
    if (hasOd) return `OD ${fmtNum(od, 1)}mm`;
    if (hasWt) return `Thickness ${fmtNum(wt, 2)}mm`;
    return 'Standard Steel Spec';
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    const str = String(iso).trim();
    // Avoid UTC timezone shift on YYYY-MM-DD date-only strings
    const dateOnlyMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    let d;
    if (dateOnlyMatch) {
      d = new Date(Number(dateOnlyMatch[1]), Number(dateOnlyMatch[2]) - 1, Number(dateOnlyMatch[3]));
    } else {
      d = new Date(str);
    }
    if (isNaN(d.getTime())) return esc(str);
    return d.toLocaleDateString('en-PH', {
      year: 'numeric',
      month: 'short',
      day: '2-digit'
    });
  }

  function fmtDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return esc(String(iso));
    return d.toLocaleString('en-PH', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function todayISO() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  /* ---------- Status & Role Badges ---------- */
  function statusBadge(status) {
    const raw = status === null || status === undefined ? '' : String(status).trim();
    if (!raw) return '<span class="badge badge-neutral">—</span>';
    const key = raw.toLowerCase();

    let cls = 'badge-neutral';
    if (['paid', 'in stock', 'active', 'resolved', 'verified', 'match', 'receive', 'received', 'produce', 'produced', 'insert', 'completed'].includes(key)) {
      cls = 'badge-success';
    } else if (['overdue', 'flagged', 'mismatch', 'weightmismatch', 'quantitymismatch', 'cancelled', 'canceled', 'inactive', 'delete', 'blocked', 'out of stock', 'overdueinvoice'].includes(key)) {
      cls = 'badge-danger';
    } else if (['partially paid', 'partial', 'partially invoiced', 'partially released', 'low stock', 'lowstock', 'requires production', 'open', 'pending', 'adjust', 'warning', 'pdc'].includes(key)) {
      cls = 'badge-warning';
    } else if (['released', 'confirmed', 'invoiced', 'order invoice', 'unpaid', 'check', 'dated check', 'bank transfer', 'update', 'delivery', 'piece'].includes(key)) {
      cls = 'badge-navy';
    } else if (['credit', 'credit memo', 'debit', 'debit memo', 'pickup', 'vat-exempt', 'sale', 'pos sale', 'release', 'kg', 'other'].includes(key)) {
      cls = 'badge-copper';
    } else if (['cash', 'gcash/maya', '12% vat', '12% vat-inclusive', 'no fixed limit', 'info', 'scheduled'].includes(key)) {
      cls = 'badge-info';
    }

    const displayMap = {
      'lowstock': 'Low Stock',
      'weightmismatch': 'Qty/Weight Mismatch',
      'quantitymismatch': 'Qty/Weight Mismatch',
      'overdueinvoice': 'Overdue Invoice'
    };
    const label = displayMap[key] || raw;
    return `<span class="badge ${cls}">${esc(label)}</span>`;
  }

  function roleBadge(roleName) {
    const r = String(roleName || '');
    let cls = 'role-warehouse';
    if (r.includes('Admin')) cls = 'role-admin';
    else if (r.includes('Billing')) cls = 'role-billing';
    else if (r.includes('Accounting')) cls = 'role-accounting';
    else if (r.includes('Warehouse')) cls = 'role-warehouse';
    return `<span class="role-badge ${cls}">${esc(r || 'Staff')}</span>`;
  }

  /* ---------- Toast Notifications ---------- */
  function toast(message, type) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const t = type || 'success';
    const el = document.createElement('div');
    el.className = 'toast toast-' + t;
    el.innerHTML = `
      <div class="toast-msg">${esc(message)}</div>
      <button type="button" class="toast-close" aria-label="Dismiss">&times;</button>
    `;

    const dismiss = () => {
      if (el.parentNode) el.parentNode.removeChild(el);
    };
    el.querySelector('.toast-close').addEventListener('click', dismiss);
    container.appendChild(el);
    setTimeout(dismiss, t === 'error' ? 6000 : 4200);
  }

  /* ---------- Modal System ---------- */
  function hideAnyChartTooltip() {
    const tip = document.getElementById('chart-tooltip');
    if (tip) tip.classList.add('hidden');
  }

  function closeModal() {
    hideAnyChartTooltip();
    const root = document.getElementById('modal-root');
    if (!root) return;
    root.classList.add('hidden');
    root.innerHTML = '';
    if (_modalEscHandler) {
      document.removeEventListener('keydown', _modalEscHandler);
      _modalEscHandler = null;
    }
  }

  function openModal(opts) {
    hideAnyChartTooltip();
    const root = document.getElementById('modal-root');
    if (!root) return null;

    const title = (opts && opts.title) || 'Details';
    const subtitle = (opts && opts.subtitle) || '';
    const bodyHtml = (opts && opts.bodyHtml) || '';
    const footerHtml = (opts && opts.footerHtml) || '';
    const size = (opts && opts.size) || 'md';
    const onMount = opts && opts.onMount;

    root.innerHTML = `
      <div class="modal modal-${esc(size)}" role="document">
        <div class="modal-header">
          <div>
            <div class="modal-title">${esc(title)}</div>
            ${subtitle ? `<div class="modal-subtitle">${esc(subtitle)}</div>` : ''}
          </div>
          <button type="button" class="modal-close" data-modal-close aria-label="Close modal">&times;</button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
        ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
      </div>
    `;
    root.classList.remove('hidden');

    root.querySelectorAll('[data-modal-close]').forEach((btn) => {
      btn.addEventListener('click', closeModal);
    });

    root.onclick = function (ev) {
      if (ev.target === root) closeModal();
    };

    if (_modalEscHandler) {
      document.removeEventListener('keydown', _modalEscHandler);
    }
    _modalEscHandler = function (ev) {
      if (ev.key === 'Escape') closeModal();
    };
    document.addEventListener('keydown', _modalEscHandler);

    const modalEl = root.querySelector('.modal');
    if (typeof onMount === 'function') {
      try {
        onMount(modalEl, closeModal);
      } catch (err) {
        console.error('Modal onMount error:', err);
      }
    }
    return modalEl;
  }

  /* ---------- Print Engine ---------- */
  function printHtml(title, bodyHtml, mode) {
    const printArea = document.getElementById('print-area');
    if (!printArea) {
      window.print();
      return;
    }

    const prevTitle = document.title;
    const printMode = mode === 'receipt' ? 'receipt' : 'a4';
    if (title) document.title = title;

    document.body.classList.toggle('print-receipt', printMode === 'receipt');
    printArea.innerHTML = bodyHtml || '';

    const cleanup = () => {
      document.title = prevTitle;
      document.body.classList.remove('print-receipt');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);

    setTimeout(() => {
      window.print();
      // Fallback cleanup in case afterprint doesn't fire
      setTimeout(cleanup, 1200);
    }, 60);
  }

  function buildCompanyHeaderHtml(docTitle, docNo, extraHtml) {
    return `
      <div class="print-header">
        <div>
          <div class="print-company-name">MAYER STEEL PIPE CORPORATION</div>
          <div class="print-company-meta">333 T. Santiago St., Bo. Lingunan, Valenzuela City, Metro Manila</div>
          <div class="print-company-meta">VAT Reg. TIN: 000-418-290-000 &middot; Steel Pipe Manufacturing &amp; Distribution</div>
        </div>
        <div class="print-doc-badge">
          <div class="print-doc-title">${esc(docTitle)}</div>
          ${docNo ? `<div class="print-doc-no num">${esc(docNo)}</div>` : ''}
          ${extraHtml || ''}
        </div>
      </div>
    `;
  }

  /* ---------- CSV Export Utility ---------- */
  function downloadCsv(filename, headers, rows) {
    const escapeCell = (v) => {
      const s = v === null || v === undefined ? '' : String(v);
      if (/[",\n\r]/.test(s)) {
        return '"' + s.replace(/"/g, '""') + '"';
      }
      return s;
    };

    const lines = [];
    if (Array.isArray(headers) && headers.length) {
      lines.push(headers.map(escapeCell).join(','));
    }
    (rows || []).forEach((row) => {
      lines.push(row.map(escapeCell).join(','));
    });

    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'kilobill-export.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ---------- Screen Registry & App Bridges ---------- */
  function registerScreen(screenId, renderFn) {
    if (!screenId || typeof renderFn !== 'function') return;
    screenRegistry.set(screenId, renderFn);
  }

  function getScreen(screenId) {
    return screenRegistry.get(screenId) || null;
  }

  function getRegisteredScreenIds() {
    return Array.from(screenRegistry.keys());
  }

  function navigateTo(screenId, params) {
    if (typeof _navigateHandler === 'function') {
      return _navigateHandler(screenId, params || {});
    }
    return null;
  }

  function refreshNotifications() {
    if (typeof _refreshNotifHandler === 'function') {
      return _refreshNotifHandler();
    }
    return Promise.resolve();
  }

  function _bindAppHooks(hooks) {
    if (!hooks) return;
    if (hooks.onUnauthorized) _onUnauthorized = hooks.onUnauthorized;
    if (hooks.onActivity) _onActivity = hooks.onActivity;
    if (hooks.navigateTo) _navigateHandler = hooks.navigateTo;
    if (hooks.refreshNotifications) _refreshNotifHandler = hooks.refreshNotifications;
  }

  global.KiloBill = {
    api,
    detectBackendMode,
    getBackendMode,
    isStaticPreview,
    getToken,
    getUser,
    hasRole,
    setSession,
    clearSession,
    fmtPeso,
    fmtKg,
    getBillingUnit,
    isPieceUnit,
    unitShort,
    unitPerLabel,
    unitBadge,
    fmtQtyPlain,
    fmtQty,
    fmtUnitPrice,
    fmtCreditLimit,
    computeVatInclusive,
    fmtSteelSpecs,
    fmtNum,
    fmtDate,
    fmtDateTime,
    todayISO,
    esc,
    statusBadge,
    roleBadge,
    toast,
    openModal,
    closeModal,
    printHtml,
    buildCompanyHeaderHtml,
    downloadCsv,
    navigateTo,
    navigate: navigateTo,
    refreshNotifications,
    registerScreen,
    getScreen,
    getRegisteredScreenIds,
    _bindAppHooks
  };
})(window);

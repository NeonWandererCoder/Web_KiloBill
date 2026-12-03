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

  /* ---------- API Client ---------- */
  function normalizeApiPath(path) {
    if (!path) return '/api';
    if (path.startsWith('http://') || path.startsWith('https://')) return path;
    if (path.startsWith('/api/')) return path;
    if (path === '/api') return path;
    return '/api' + (path.startsWith('/') ? path : '/' + path);
  }

  async function api(method, path, body) {
    const upperMethod = String(method || 'GET').toUpperCase();
    const url = normalizeApiPath(path);
    const headers = {
      'Accept': 'application/json'
    };

    const token = getToken();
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
      res = await fetch(url, opts);
    } catch (networkErr) {
      throw new Error('Cannot reach KiloBill server. Check LAN/server connection.');
    }

    // Track user activity on authenticated calls
    if (token && typeof _onActivity === 'function' && !url.includes('/api/auth/logout')) {
      _onActivity();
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
    } else if (['overdue', 'flagged', 'mismatch', 'weightmismatch', 'cancelled', 'canceled', 'inactive', 'delete', 'blocked', 'out of stock', 'overdueinvoice'].includes(key)) {
      cls = 'badge-danger';
    } else if (['partially paid', 'partial', 'low stock', 'lowstock', 'requires production', 'open', 'pending', 'adjust', 'warning'].includes(key)) {
      cls = 'badge-warning';
    } else if (['released', 'confirmed', 'invoiced', 'unpaid', 'check', 'bank transfer', 'update', 'delivery'].includes(key)) {
      cls = 'badge-navy';
    } else if (['credit', 'credit memo', 'debit', 'debit memo', 'pickup', 'vat-exempt', 'sale', 'release'].includes(key)) {
      cls = 'badge-copper';
    } else if (['cash', '12% vat', 'info'].includes(key)) {
      cls = 'badge-info';
    }

    const displayMap = {
      'lowstock': 'Low Stock',
      'weightmismatch': 'Weight Mismatch',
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
  function closeModal() {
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
    const root = document.getElementById('modal-root');
    if (!root) return null;

    const title = (opts && opts.title) || 'Details';
    const bodyHtml = (opts && opts.bodyHtml) || '';
    const footerHtml = (opts && opts.footerHtml) || '';
    const size = (opts && opts.size) || 'md';
    const onMount = opts && opts.onMount;

    root.innerHTML = `
      <div class="modal modal-${esc(size)}" role="document">
        <div class="modal-header">
          <div class="modal-title">${esc(title)}</div>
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

  /* ---------- Print Engine (REQ081) ---------- */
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
          <div class="print-company-meta">Valenzuela City, Metro Manila, Philippines</div>
          <div class="print-company-meta">KiloBill Enterprise Billing &amp; Inventory System · VAT Reg. TIN: 000-418-290-000</div>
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
    getToken,
    getUser,
    hasRole,
    setSession,
    clearSession,
    fmtPeso,
    fmtKg,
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
    refreshNotifications,
    registerScreen,
    getScreen,
    getRegisteredScreenIds,
    _bindAppHooks
  };
})(window);

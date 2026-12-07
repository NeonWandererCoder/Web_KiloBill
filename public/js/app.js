/* ==========================================================================
   KILOBILL CORE APPLICATION SHELL, AUTH, NAVIGATION & ROLE DASHBOARD
   Mayer Steel Pipe Corporation · Valenzuela City, Philippines
   ========================================================================== */
(function (global) {
  'use strict';

  const KB = () => global.KiloBill;
  const KC = () => global.KiloCharts;

  const INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes
  const WARNING_THRESHOLD_MS = 60 * 1000;       // 60 seconds warning

  let currentScreenId = 'dashboard';
  let lastActivityAt = Date.now();
  let inactivityInterval = null;
  let notifPollInterval = null;
  let warningShown = false;
  let cachedNotifications = [];

  /* ---------- Crisp Inline SVG Icons ---------- */
  const ICONS = {
    dashboard: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1"></rect><rect x="14" y="3" width="7" height="5" rx="1"></rect><rect x="14" y="12" width="7" height="9" rx="1"></rect><rect x="3" y="16" width="7" height="5" rx="1"></rect></svg>',
    customers: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>',
    orders: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>',
    verify: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>',
    prices: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline><polyline points="17 6 23 6 23 12"></polyline></svg>',
    invoices: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"></rect><line x1="7" y1="9" x2="17" y2="9"></line><line x1="7" y1="13" x2="13" y2="13"></line><line x1="7" y1="17" x2="11" y2="17"></line></svg>',
    receivables: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>',
    disputes: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
    pos: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"></rect><line x1="2" y1="10" x2="22" y2="10"></line><line x1="6" y1="15" x2="10" y2="15"></line></svg>',
    inventory: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>',
    reports: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>',
    users: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>',
    audit: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>',
    ai: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>'
  };

  /* ---------- Exact 4-Role Sidebar & Screen Definitions ---------- */
  const ROLES = {
    ADMIN: 'Admin / Management',
    BILLING: 'Billing Clerk',
    ACCOUNTING: 'Accounting Staff',
    WAREHOUSE: 'Warehouse Staff'
  };

  const ALL_ROLES = [ROLES.ADMIN, ROLES.BILLING, ROLES.ACCOUNTING, ROLES.WAREHOUSE];

  const NAV_SECTIONS = [
    {
      label: 'OVERVIEW',
      items: [
        {
          id: 'dashboard',
          label: 'Dashboard',
          subtitle: 'Live operational KPIs, graphs, and role alerts',
          icon: ICONS.dashboard,
          roles: ALL_ROLES
        }
      ]
    },
    {
      label: 'SALES & BILLING',
      items: [
        {
          id: 'customers',
          label: 'Customers',
          subtitle: 'Customer directory, optional credit limits, VAT-exempt status & CSV import',
          icon: ICONS.customers,
          roles: [ROLES.BILLING, ROLES.ACCOUNTING]
        },
        {
          id: 'orders',
          label: 'Customer Orders',
          subtitle: 'Dual-unit orders (Piece/Kg), negotiated discounts & partial deliveries',
          icon: ICONS.orders,
          roles: [ROLES.BILLING]
        },
        {
          id: 'verify-quantity',
          label: 'Verify Releases',
          subtitle: 'Reconcile warehouse quantities against Delivery Receipts (DR)',
          icon: ICONS.verify,
          roles: [ROLES.BILLING]
        },
        {
          id: 'invoices',
          label: 'Issue & Print Invoices',
          subtitle: 'BIR 12% VAT-inclusive invoicing per DR, Due Date & 1% EWT',
          icon: ICONS.invoices,
          roles: [ROLES.BILLING]
        },
        {
          id: 'pos',
          label: 'Point of Sale (POS)',
          subtitle: 'Walk-in counter sales (pipes & scrap), scale & official receipts',
          icon: ICONS.pos,
          roles: [ROLES.BILLING]
        },
        {
          id: 'price-list',
          label: 'Dynamic Price List',
          subtitle: 'Weekly 12% VAT-inclusive price list (per pc / kg), trends & overrides',
          icon: ICONS.prices,
          roles: [ROLES.ADMIN, ROLES.BILLING]
        }
      ]
    },
    {
      label: 'RECEIVABLES',
      items: [
        {
          id: 'receivables',
          label: 'Receivables & Aging',
          subtitle: '6 payment methods, BIR Form 2307 EWT, aging report & SOA',
          icon: ICONS.receivables,
          roles: [ROLES.ACCOUNTING, ROLES.BILLING]
        },
        {
          id: 'disputes',
          label: 'Disputes & Memos',
          subtitle: 'Dispute intake & Accounting/Admin Credit or Debit Memos (V14)',
          icon: ICONS.disputes,
          roles: [ROLES.BILLING, ROLES.ACCOUNTING, ROLES.ADMIN]
        }
      ]
    },
    {
      label: 'INVENTORY & WAREHOUSE',
      items: [
        {
          id: 'inventory',
          label: 'Inventory & FIFO',
          subtitle: 'Mayer Steel catalog (Piece/Kg), FIFO batches, partial releases & adjustments',
          icon: ICONS.inventory,
          roles: [ROLES.WAREHOUSE, ROLES.ADMIN]
        },
        {
          id: 'reports',
          label: 'Executive Reports',
          subtitle: 'Daily sales analytics, inventory summary & CSV exports',
          icon: ICONS.reports,
          roles: [ROLES.ADMIN]
        }
      ]
    },
    {
      label: 'ADMINISTRATION',
      items: [
        {
          id: 'users',
          label: 'User Accounts',
          subtitle: 'Staff accounts, 4-role access control & password resets',
          icon: ICONS.users,
          roles: [ROLES.ADMIN]
        },
        {
          id: 'audit-log',
          label: 'Audit Log',
          subtitle: 'Immutable ledger of inserts, updates & sensitive overrides',
          icon: ICONS.audit,
          roles: [ROLES.ADMIN]
        }
      ]
    },
    {
      label: 'AI ASSISTANT',
      items: [
        {
          id: 'ai-assistant',
          label: 'AI Billing Assistant',
          subtitle: 'Bilingual English / Filipino / Taglish read-only SQL analytics',
          icon: ICONS.ai,
          roles: ALL_ROLES
        }
      ]
    }
  ];

  const SCREEN_META = {};
  NAV_SECTIONS.forEach((sec) => {
    sec.items.forEach((it) => {
      SCREEN_META[it.id] = it;
    });
  });

  function userCanAccess(screenId) {
    const meta = SCREEN_META[screenId];
    if (!meta) return false;
    return KB().hasRole(...meta.roles);
  }

  /* ---------- View Switching (Login / ForcePwd / Shell) ---------- */
  function showOnlyView(viewId) {
    ['login-view', 'force-pwd-view', 'app-shell'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle('hidden', id !== viewId);
    });
  }

  function showLoginScreen(bannerMessage) {
    stopTimers();
    KB().closeModal();
    showOnlyView('login-view');
    const pwdInput = document.getElementById('login-password');
    if (pwdInput) {
      pwdInput.value = '';
      pwdInput.type = 'password';
    }
    const toggleBtn = document.getElementById('toggle-login-pwd');
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-label', 'Show password');
      toggleBtn.setAttribute('title', 'Show password');
      toggleBtn.setAttribute('aria-pressed', 'false');
      const eyeOpen = toggleBtn.querySelector('.icon-eye-open');
      const eyeClosed = toggleBtn.querySelector('.icon-eye-closed');
      if (eyeOpen) eyeOpen.classList.remove('hidden');
      if (eyeClosed) eyeClosed.classList.add('hidden');
    }
    const alertEl = document.getElementById('login-alert');
    if (alertEl) {
      if (bannerMessage) {
        alertEl.textContent = bannerMessage;
        alertEl.classList.remove('hidden');
      } else {
        alertEl.textContent = '';
        alertEl.classList.add('hidden');
      }
    }
    const userInput = document.getElementById('login-username');
    if (userInput) setTimeout(() => userInput.focus(), 50);
  }

  function showForcePasswordScreen(user) {
    stopTimers();
    KB().closeModal();
    showOnlyView('force-pwd-view');
    const lbl = document.getElementById('force-pwd-user-label');
    if (lbl && user) {
      lbl.textContent = `Signed in as ${user.fullName || user.username} (${user.roleName}). You must set a personal password before accessing KiloBill.`;
    }
    const alertEl = document.getElementById('force-pwd-alert');
    if (alertEl) alertEl.classList.add('hidden');
    const form = document.getElementById('force-pwd-form');
    if (form) form.reset();
  }

  /* ---------- 15-Minute Inactivity Timer (REQ094) ---------- */
  function resetActivity() {
    lastActivityAt = Date.now();
    warningShown = false;
    const pill = document.getElementById('inactivity-pill');
    if (pill) pill.classList.remove('warning');
    const timerEl = document.getElementById('inactivity-timer');
    if (timerEl) timerEl.textContent = formatCountdown(INACTIVITY_TIMEOUT_MS);
  }

  function formatCountdown(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    return String(min).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
  }

  function startTimers() {
    stopTimers();
    resetActivity();

    inactivityInterval = setInterval(() => {
      const elapsed = Date.now() - lastActivityAt;
      const remaining = INACTIVITY_TIMEOUT_MS - elapsed;
      const timerEl = document.getElementById('inactivity-timer');
      const pillEl = document.getElementById('inactivity-pill');

      if (timerEl) timerEl.textContent = formatCountdown(remaining);

      if (remaining <= WARNING_THRESHOLD_MS && remaining > 0) {
        if (pillEl) pillEl.classList.add('warning');
        if (!warningShown) {
          warningShown = true;
          KB().toast('Inactivity warning: Your session will automatically sign out in 60 seconds.', 'warning');
        }
      } else if (remaining <= 0) {
        handleLogout('Session automatically signed out after 15 minutes of inactivity.');
      }
    }, 1000);

    notifPollInterval = setInterval(() => {
      if (KB().getToken()) {
        refreshNotifications({ background: true });
      }
    }, 60000);
  }

  function stopTimers() {
    if (inactivityInterval) {
      clearInterval(inactivityInterval);
      inactivityInterval = null;
    }
    if (notifPollInterval) {
      clearInterval(notifPollInterval);
      notifPollInterval = null;
    }
  }

  /* ---------- Notifications Bell & Click-Through ---------- */
  async function refreshNotifications(opts) {
    if (!KB().getToken()) return [];
    const isBackground = Boolean(opts && opts.background);
    try {
      const res = await KB().api('GET', '/notifications', null, { background: isBackground });
      const list = Array.isArray(res) ? res : (res.notifications || res.data || []);
      cachedNotifications = list;
      renderNotificationDropdown();
      return list;
    } catch (_) {
      return cachedNotifications;
    }
  }

  function resolveNotificationTarget(n) {
    const type = String(n.NotificationType || n.notificationType || '');
    if (type === 'LowStock') {
      if (userCanAccess('inventory')) return { screen: 'inventory', params: { openId: n.ItemID || n.itemId } };
      if (userCanAccess('reports')) return { screen: 'reports', params: { tab: 'inventory' } };
      if (userCanAccess('price-list')) return { screen: 'price-list', params: { openId: n.ItemID || n.itemId } };
    }
    if (type === 'WeightMismatch') {
      if (userCanAccess('verify-quantity')) return { screen: 'verify-quantity', params: { openId: n.ReleaseID || n.releaseId } };
      if (userCanAccess('ai-assistant')) return { screen: 'ai-assistant', params: { prompt: 'Show flagged weight mismatches' } };
    }
    if (type === 'OverdueInvoice') {
      if (userCanAccess('receivables')) return { screen: 'receivables', params: {} };
      if (userCanAccess('ai-assistant')) return { screen: 'ai-assistant', params: { prompt: 'Sino pa ang may utang na lampas 30 days?' } };
    }
    return { screen: 'dashboard', params: {} };
  }

  async function markNotificationReadAndNavigate(notifId) {
    const n = cachedNotifications.find((x) => Number(x.NotificationID || x.notificationId) === Number(notifId));
    if (n && !(n.IsRead || n.isRead)) {
      try {
        await KB().api('PATCH', `/notifications/${notifId}/read`);
        n.IsRead = true;
        n.isRead = true;
        renderNotificationDropdown();
      } catch (_) {
        // Non-blocking
      }
    }
    const dropdown = document.getElementById('notif-dropdown');
    if (dropdown) dropdown.classList.add('hidden');
    if (n) {
      const target = resolveNotificationTarget(n);
      navigateTo(target.screen, target.params);
    }
  }

  function renderNotificationDropdown() {
    const badgeEl = document.getElementById('notif-badge');
    const listEl = document.getElementById('notif-list');
    if (!badgeEl || !listEl) return;

    const unreadCount = cachedNotifications.filter((n) => !(n.IsRead || n.isRead)).length;
    if (unreadCount > 0) {
      badgeEl.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
      badgeEl.classList.remove('hidden');
    } else {
      badgeEl.classList.add('hidden');
    }

    if (!cachedNotifications.length) {
      listEl.innerHTML = `<div class="notif-empty">All caught up — no notifications for your role.</div>`;
      return;
    }

    listEl.innerHTML = cachedNotifications.slice(0, 20).map((n) => {
      const id = n.NotificationID || n.notificationId;
      const isRead = Boolean(n.IsRead || n.isRead);
      const type = n.NotificationType || n.notificationType || 'Alert';
      const msg = n.Message || n.message || '';
      const created = n.CreatedAt || n.createdAt;
      return `
        <div class="notif-item ${isRead ? '' : 'unread'}" data-notif-id="${KB().esc(id)}">
          <span class="notif-item-dot"></span>
          <div class="notif-item-body">
            <div class="notif-item-msg">${KB().esc(msg)}</div>
            <div class="notif-item-meta">
              ${KB().statusBadge(type)}
              <span>${KB().fmtDateTime(created)}</span>
            </div>
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('.notif-item').forEach((row) => {
      row.addEventListener('click', () => {
        markNotificationReadAndNavigate(row.getAttribute('data-notif-id'));
      });
    });
  }

  /* ---------- Sidebar Builder & Navigation ---------- */
  function buildSidebar() {
    const nav = document.getElementById('sidebar-nav');
    if (!nav) return;

    let html = '';
    NAV_SECTIONS.forEach((section) => {
      const visible = section.items.filter((it) => KB().hasRole(...it.roles));
      if (!visible.length) return;
      html += `<div class="nav-section-label">${KB().esc(section.label)}</div>`;
      visible.forEach((it) => {
        const activeCls = it.id === currentScreenId ? ' active' : '';
        html += `
          <button type="button" class="nav-item${activeCls}" data-screen="${KB().esc(it.id)}">
            ${it.icon}
            <span>${KB().esc(it.label)}</span>
          </button>
        `;
      });
    });

    nav.innerHTML = html;
    nav.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeMobileSidebar();
        navigateTo(btn.getAttribute('data-screen'));
      });
    });
  }

  function updateTopbarUser(user) {
    const nameEl = document.getElementById('topbar-user-name');
    const roleEl = document.getElementById('topbar-role-badge');
    if (!user) return;
    if (nameEl) nameEl.textContent = user.fullName || user.FullName || user.username || 'Staff';
    if (roleEl) {
      const roleName = user.roleName || user.RoleName || '';
      roleEl.outerHTML = KB().roleBadge(roleName).replace('<span class="role-badge', '<span id="topbar-role-badge" class="role-badge');
    }
  }

  function closeMobileSidebar() {
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    if (sidebar) sidebar.classList.remove('open');
    if (backdrop) backdrop.classList.add('hidden');
  }

  async function navigateTo(screenId, params) {
    const targetId = screenId || 'dashboard';
    if (!userCanAccess(targetId)) {
      KB().toast('You do not have permission to open that module for your role.', 'warning');
      return;
    }

    const tip = document.getElementById('chart-tooltip');
    if (tip) tip.classList.add('hidden');

    currentScreenId = targetId;
    const meta = SCREEN_META[targetId] || { label: targetId, subtitle: '' };

    const titleEl = document.getElementById('topbar-title');
    const subEl = document.getElementById('topbar-subtitle');
    if (titleEl) titleEl.textContent = meta.label;
    if (subEl) subEl.textContent = meta.subtitle;

    document.querySelectorAll('#sidebar-nav .nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-screen') === targetId);
    });

    const container = document.getElementById('screen-container');
    if (!container) return;

    try {
      window.scrollTo({ top: 0, behavior: 'auto' });
    } catch (_) {
      window.scrollTo(0, 0);
    }

    const renderFn = KB().getScreen(targetId);
    if (!renderFn) {
      container.innerHTML = `
        <div class="card">
          <div class="card-body empty-state">
            <div class="empty-state-title">Screen "${KB().esc(targetId)}" not registered</div>
            <div class="empty-state-desc">Ensure the corresponding screen script loaded properly.</div>
          </div>
        </div>
      `;
      return;
    }

    container.innerHTML = `<div class="loading-box"><div class="spinner"></div><span>Loading ${KB().esc(meta.label)}...</span></div>`;
    try {
      await renderFn(container, params || {});
    } catch (err) {
      console.error('Screen render error [' + targetId + ']:', err);
      container.innerHTML = `
        <div class="card">
          <div class="card-body">
            <div class="alert alert-danger">
              <div>
                <strong>Unable to load ${KB().esc(meta.label)}</strong><br />
                <span>${KB().esc(err.message || 'Unexpected error occurred.')}</span>
              </div>
            </div>
            <button type="button" class="btn btn-primary btn-sm" id="retry-screen-btn">Retry</button>
          </div>
        </div>
      `;
      const retryBtn = container.querySelector('#retry-screen-btn');
      if (retryBtn) retryBtn.addEventListener('click', () => navigateTo(targetId, params));
    }
  }

  /* ---------- Self-Service Change Password Modal (REQ065) ---------- */
  function openChangePasswordModal() {
    KB().openModal({
      title: 'Change Password',
      size: 'sm',
      bodyHtml: `
        <form id="self-pwd-form" class="form-grid" novalidate>
          <div id="self-pwd-err" class="alert alert-danger hidden"></div>
          <div class="form-group">
            <label class="form-label" for="self-cur-pwd">Current Password <span class="req">*</span></label>
            <div class="password-input-wrap">
              <input id="self-cur-pwd" type="password" class="form-control" required autocomplete="current-password" />
              <button type="button" class="password-toggle-btn" data-toggle-pwd="self-cur-pwd" aria-label="Show password" aria-pressed="false" title="Show password">
                <svg class="icon-eye-open" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                <svg class="icon-eye-closed hidden" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>
              </button>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label" for="self-new-pwd">New Password (min 8 chars) <span class="req">*</span></label>
            <div class="password-input-wrap">
              <input id="self-new-pwd" type="password" class="form-control" required minlength="8" autocomplete="new-password" />
              <button type="button" class="password-toggle-btn" data-toggle-pwd="self-new-pwd" aria-label="Show password" aria-pressed="false" title="Show password">
                <svg class="icon-eye-open" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                <svg class="icon-eye-closed hidden" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>
              </button>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label" for="self-cnf-pwd">Confirm New Password <span class="req">*</span></label>
            <div class="password-input-wrap">
              <input id="self-cnf-pwd" type="password" class="form-control" required minlength="8" autocomplete="new-password" />
              <button type="button" class="password-toggle-btn" data-toggle-pwd="self-cnf-pwd" aria-label="Show password" aria-pressed="false" title="Show password">
                <svg class="icon-eye-open" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                <svg class="icon-eye-closed hidden" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>
              </button>
            </div>
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
        <button type="button" class="btn btn-primary" id="self-pwd-save-btn">Update Password</button>
      `,
      onMount: (modalEl) => {
        const formEl = modalEl.querySelector('#self-pwd-form');
        const saveBtn = modalEl.querySelector('#self-pwd-save-btn');
        const errEl = modalEl.querySelector('#self-pwd-err');
        const submitHandler = async () => {
          const cur = modalEl.querySelector('#self-cur-pwd').value;
          const nw = modalEl.querySelector('#self-new-pwd').value;
          const cnf = modalEl.querySelector('#self-cnf-pwd').value;
          errEl.classList.add('hidden');

          if (!cur || !nw) {
            errEl.textContent = 'Please complete all password fields.';
            errEl.classList.remove('hidden');
            return;
          }
          if (nw.length < 8) {
            errEl.textContent = 'New password must be at least 8 characters long.';
            errEl.classList.remove('hidden');
            return;
          }
          if (nw === cur) {
            errEl.textContent = 'New password must be different from your current password.';
            errEl.classList.remove('hidden');
            return;
          }
          if (nw !== cnf) {
            errEl.textContent = 'New password and confirmation do not match.';
            errEl.classList.remove('hidden');
            return;
          }

          saveBtn.disabled = true;
          try {
            await KB().api('POST', '/auth/change-password', {
              currentPassword: cur,
              newPassword: nw
            });
            KB().closeModal();
            KB().toast('Password updated successfully.', 'success');
          } catch (err) {
            errEl.textContent = err.message;
            errEl.classList.remove('hidden');
            saveBtn.disabled = false;
          }
        };
        saveBtn.addEventListener('click', submitHandler);
        if (formEl) {
          formEl.addEventListener('submit', (ev) => {
            ev.preventDefault();
            submitHandler();
          });
        }
      }
    });
  }

  /* ---------- Auth Actions ---------- */
  async function enterAppShell(user) {
    if (user && (user.mustChangePassword || user.MustChangePassword)) {
      showForcePasswordScreen(user);
      return;
    }
    showOnlyView('app-shell');
    updateTopbarUser(user);
    buildSidebar();
    startTimers();
    await refreshNotifications();
    await navigateTo('dashboard');
  }

  async function handleLogout(reasonMessage) {
    const token = KB().getToken();
    stopTimers();
    if (token) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { 'Authorization': 'Bearer ' + token }
        });
      } catch (_) {
        // Ignore logout network error
      }
    }
    KB().clearSession();
    cachedNotifications = [];
    showLoginScreen(reasonMessage || '');
    if (!reasonMessage) {
      KB().toast('Signed out cleanly.', 'info');
    }
  }

  /* ==========================================================================
     SCREEN 2: ROLE-FILTERED DASHBOARD ('dashboard')
     ========================================================================== */
  function getTimeGreeting() {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 18) return 'Good afternoon';
    return 'Good evening';
  }

  function formatFullTodayDate() {
    return new Date().toLocaleDateString('en-PH', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  }

  function getKpiIcon(key, accent) {
    const k = String(key || '').toLowerCase();
    if (k.includes('overdue') || k.includes('mismatch') || k.includes('dispute')) return ICONS.disputes;
    if (k.includes('sales') || k.includes('revenue')) return ICONS.reports;
    if (k.includes('stock') || k.includes('batch')) return ICONS.inventory;
    if (k.includes('order')) return ICONS.orders;
    if (k.includes('invoice') || k.includes('ready')) return ICONS.invoices;
    if (k.includes('receivable') || k.includes('collect') || k.includes('ewt')) return ICONS.receivables;
    if (accent === 'danger' || accent === 'warning') return ICONS.disputes;
    return ICONS.dashboard;
  }

  function resolveKpiDrillTarget(k, role) {
    const rawTarget = k.targetScreen || null;
    if (rawTarget && userCanAccess(rawTarget)) {
      return { screen: rawTarget, params: {} };
    }
    // Role-safe intelligent drill-downs (e.g., Admin clicking Receivables/Disputes KPIs)
    const key = String(k.key || '').toLowerCase();
    if (role === ROLES.ADMIN) {
      if (key.includes('overdue')) {
        return { screen: 'ai-assistant', params: { prompt: 'Sino pa ang may utang na lampas 30 days?' } };
      }
      if (key.includes('receivable')) {
        return { screen: 'ai-assistant', params: { prompt: 'Show receivables aging summary by bucket' } };
      }
      if (key.includes('mismatch') || key.includes('dispute')) {
        return { screen: 'ai-assistant', params: { prompt: 'Show flagged weight mismatches and open disputes' } };
      }
      return { screen: 'reports', params: {} };
    }
    return null;
  }

  function buildWelcomeBannerHtml(user, role) {
    const kb = KB();
    const staffName = user.fullName || user.FullName || user.username || 'Staff';
    const todayStr = formatFullTodayDate();

    let roleSummary = 'Monitor live Mayer Steel Pipe Corporation operations and billing metrics.';
    let quickButtons = [];

    if (role === ROLES.ADMIN) {
      roleSummary = 'Executive oversight of weekly VAT-inclusive pricing, dual-unit FIFO inventory, Disputes & Memos approval (V14), and immutable audit controls.';
      quickButtons = [
        { label: 'Dynamic Price List', screen: 'price-list', primary: true },
        { label: 'Disputes & Memos', screen: 'disputes', primary: false },
        { label: 'Executive Reports', screen: 'reports', primary: false }
      ];
    } else if (role === ROLES.BILLING) {
      roleSummary = 'Manage dual-unit customer orders (per-piece pipes & per-kg scrap), negotiated discounts, partial DR verification, 12% VAT-inclusive invoicing & POS.';
      quickButtons = [
        { label: '+ New Customer Order', screen: 'orders', primary: true },
        { label: 'Open POS Counter', screen: 'pos', primary: false },
        { label: 'Issue BIR Invoice', screen: 'invoices', primary: false }
      ];
    } else if (role === ROLES.ACCOUNTING) {
      roleSummary = 'Track receivables aging, post payments across 6 channels with BIR Form 2307 1% EWT, resolve disputes & issue Credit/Debit Memos, and print SOAs.';
      quickButtons = [
        { label: 'Record Payment & EWT', screen: 'receivables', primary: true },
        { label: 'Disputes & Memos', screen: 'disputes', primary: false },
        { label: 'Ask AI Assistant', screen: 'ai-assistant', primary: false }
      ];
    } else {
      roleSummary = 'Control Mayer Steel dual-unit catalog (Piece & Kg), receive/produce FIFO batches, dispatch partial DR releases, and monitor unit-aware reorder levels.';
      quickButtons = [
        { label: 'Stock In / FIFO Batches', screen: 'inventory', primary: true },
        { label: 'Ask Warehouse AI', screen: 'ai-assistant', primary: false }
      ];
    }

    return `
      <section class="welcome-banner" aria-label="Workspace Welcome">
        <div class="welcome-left">
          <div class="welcome-eyebrow">
            <span class="welcome-org-tag">MAYER STEEL PIPE CORPORATION</span>
            <span>·</span>
            <span>${kb.esc(todayStr)}</span>
          </div>
          <h2 class="welcome-heading">${kb.esc(getTimeGreeting())}, ${kb.esc(staffName)}!</h2>
          <div class="welcome-sub">${kb.esc(roleSummary)}</div>
        </div>
        <div class="welcome-actions">
          ${quickButtons.map((b) => `
            <button type="button" class="btn ${b.primary ? 'welcome-btn-primary' : 'welcome-btn-ghost'} btn-sm" data-nav="${kb.esc(b.screen)}">
              ${kb.esc(b.label)}
            </button>
          `).join('')}
        </div>
      </section>
    `;
  }

  function normalizeDashboardKpis(data, role) {
    const kb = KB();
    const raw = data && data.kpis;
    if (Array.isArray(raw) && raw.length) {
      const toneMap = {
        navy: 'navy',
        copper: 'copper',
        emerald: 'success',
        success: 'success',
        crimson: 'danger',
        danger: 'danger',
        amber: 'warning',
        warning: 'warning',
        info: 'info'
      };
      return raw.map((k) => {
        let displayVal = k.value;
        if (k.format === 'peso' || k.type === 'peso' || k.currency) {
          displayVal = kb.fmtPeso(k.value);
        } else if (k.format === 'pcs' || k.type === 'pcs') {
          displayVal = kb.fmtQty(k.value, 'Piece');
        } else if (k.format === 'kg' || k.type === 'kg') {
          displayVal = kb.fmtQty(k.value, 'Kg');
        } else if (typeof k.value === 'number') {
          displayVal = kb.fmtNum(k.value, 0);
        }
        const accent = toneMap[k.tone || k.accent] || 'navy';
        return {
          key: k.key || '',
          label: k.label || k.title || 'Metric',
          value: displayVal,
          sub: k.subtext || k.sub || k.sublabel || k.subtitle || '',
          accent,
          icon: getKpiIcon(k.key, accent),
          drill: resolveKpiDrillTarget(k, role)
        };
      });
    }

    const obj = (raw && typeof raw === 'object') ? raw : {};
    const cards = [];

    if (role === ROLES.ADMIN) {
      cards.push(
        { key: 'sales', label: "Today's Revenue", value: kb.fmtPeso(obj.todaySales ?? obj.todaysSales ?? obj.totalSales ?? 0), sub: 'Invoiced + POS counter sales', accent: 'copper', targetScreen: 'reports' },
        { key: 'receivables', label: 'Total Receivables', value: kb.fmtPeso(obj.totalReceivables ?? obj.openReceivables ?? 0), sub: `${obj.unpaidInvoicesCount ?? obj.openInvoices ?? 0} open invoice(s)`, accent: 'navy', targetScreen: 'receivables' },
        { key: 'overdue', label: 'Overdue Invoices', value: kb.fmtPeso(obj.overdueAmount ?? obj.overdueReceivables ?? 0), sub: `${obj.overdueInvoices ?? obj.overdueCount ?? 0} overdue account(s)`, accent: 'danger', targetScreen: 'receivables' },
        { key: 'stock', label: 'Pipes in Stock', value: obj.totalStockPieces !== undefined ? kb.fmtQty(obj.totalStockPieces, 'Piece') : kb.fmtQty(obj.totalStockKg ?? 0, 'Kg'), sub: `${obj.lowStockItems ?? obj.lowStockCount ?? 0} item(s) at/below reorder`, accent: (obj.lowStockItems || obj.lowStockCount) ? 'warning' : 'success', targetScreen: 'inventory' }
      );
      if (obj.pendingOrders !== undefined) {
        cards.push({ key: 'orders', label: 'Pending Orders', value: kb.fmtNum(obj.pendingOrders, 0), sub: `${obj.flaggedMismatches ?? 0} weight mismatch(es)`, accent: 'info', targetScreen: 'reports' });
      }
    } else if (role === ROLES.BILLING) {
      cards.push(
        { key: 'orders', label: 'Pending Orders', value: kb.fmtNum(obj.pendingOrders ?? 0, 0), sub: 'Awaiting warehouse release', accent: 'navy', targetScreen: 'orders' },
        { key: 'mismatch', label: 'Flagged Mismatches', value: kb.fmtNum(obj.flaggedMismatches ?? 0, 0), sub: 'Requires weight verification', accent: (obj.flaggedMismatches > 0) ? 'danger' : 'success', targetScreen: 'verify-quantity' },
        { key: 'ready', label: 'Ready to Invoice', value: kb.fmtNum(obj.readyToInvoice ?? obj.verifiedOrders ?? 0, 0), sub: 'Verified releases awaiting BIR invoice', accent: 'copper', targetScreen: 'invoices' },
        { key: 'sales', label: "Today's POS & Billing", value: kb.fmtPeso(obj.todaySales ?? obj.todaysSales ?? 0), sub: `${obj.openDisputes ?? 0} open dispute(s)`, accent: 'success', targetScreen: 'pos' }
      );
    } else if (role === ROLES.ACCOUNTING) {
      cards.push(
        { key: 'receivables', label: 'Total Receivables', value: kb.fmtPeso(obj.totalReceivables ?? obj.openReceivables ?? 0), sub: `${obj.openInvoices ?? obj.unpaidInvoicesCount ?? 0} unpaid/partial invoices`, accent: 'navy', targetScreen: 'receivables' },
        { key: 'overdue', label: 'Overdue Receivables', value: kb.fmtPeso(obj.overdueAmount ?? obj.overdueReceivables ?? 0), sub: `${obj.overdueInvoices ?? obj.overdueCount ?? 0} invoice(s) past due`, accent: 'danger', targetScreen: 'receivables' },
        { key: 'collected', label: 'Payments Collected', value: kb.fmtPeso(obj.paymentsCollected ?? obj.totalCollected ?? obj.monthCollections ?? 0), sub: 'Recorded receipts', accent: 'success', targetScreen: 'receivables' },
        { key: 'ewt', label: 'Withholding Tax (EWT)', value: kb.fmtPeso(obj.totalWithholdingTax ?? obj.totalEwt ?? 0), sub: 'Cumulative BIR Form 2307', accent: 'copper', targetScreen: 'receivables' }
      );
    } else {
      cards.push(
        { key: 'stock', label: 'Pipes in Stock', value: obj.totalStockPieces !== undefined ? kb.fmtQty(obj.totalStockPieces, 'Piece') : kb.fmtQty(obj.totalStockKg ?? 0, 'Kg'), sub: `${obj.activeItems ?? obj.totalItems ?? 0} active steel pipe & scrap SKUs`, accent: 'navy', targetScreen: 'inventory' },
        { key: 'lowstock', label: 'Low-Stock Alerts', value: kb.fmtNum(obj.lowStockItems ?? obj.lowStockCount ?? 0, 0), sub: 'At or below reorder level', accent: (obj.lowStockItems || obj.lowStockCount) ? 'danger' : 'success', targetScreen: 'inventory' },
        { key: 'batches', label: 'Active FIFO Batches', value: kb.fmtNum(obj.activeBatches ?? 0, 0), sub: 'Oldest-first stock lots', accent: 'copper', targetScreen: 'inventory' },
        { key: 'orders', label: 'Pending Releases', value: kb.fmtNum(obj.pendingOrders ?? obj.pendingReleases ?? 0, 0), sub: 'Orders awaiting dispatch', accent: 'info', targetScreen: 'inventory' }
      );
    }
    return cards.map((c) => ({
      ...c,
      icon: getKpiIcon(c.key, c.accent),
      drill: resolveKpiDrillTarget(c, role)
    }));
  }

  async function renderDashboardScreen(container) {
    const kb = KB();
    const kc = KC();
    const user = kb.getUser() || {};
    const role = user.roleName || user.RoleName || '';

    const data = await kb.api('GET', '/dashboard');
    const charts = (data && data.charts) || {};
    const kpiCards = normalizeDashboardKpis(data, role);
    const notifs = Array.isArray(data && data.notifications) ? data.notifications : cachedNotifications;

    // Build role-tailored chart cards layout
    let mainGridHtml = '';
    if (role === ROLES.ADMIN) {
      mainGridHtml = `
        <div class="charts-grid">
          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Sales Revenue Trend</div>
                <div class="card-subtitle">Daily invoiced sales vs. POS counter revenue (₱ PHP)</div>
              </div>
              <button type="button" class="btn btn-outline btn-xs" data-nav="reports">Full Report</button>
            </div>
            <div class="card-body"><div id="dash-chart-sales"></div></div>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Receivables Aging Breakdown</div>
                <div class="card-subtitle">Live outstanding balances by age bucket</div>
              </div>
              <button type="button" class="btn btn-outline btn-xs" data-nav="ai-assistant">Ask AI</button>
            </div>
            <div class="card-body"><div id="dash-chart-aging"></div></div>
          </div>
        </div>

        <div class="grid-asymmetric">
          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Steel Stock vs. Reorder Level</div>
                <div class="card-subtitle">Active Mayer Steel items (pipes in pcs, scrap in kg · dashed line = reorder threshold)</div>
              </div>
              <button type="button" class="btn btn-outline btn-xs" data-nav="inventory">Inspect FIFO</button>
            </div>
            <div class="card-body"><div id="dash-chart-stock"></div></div>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Live Operational Alerts</div>
                <div class="card-subtitle">Click any alert to open the source module</div>
              </div>
            </div>
            <div class="card-body no-pad" id="dash-notifs-panel"></div>
          </div>
        </div>
      `;
    } else if (role === ROLES.BILLING) {
      mainGridHtml = `
        <div class="charts-grid">
          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Sales Revenue Trend</div>
                <div class="card-subtitle">Recent daily invoiced and POS counter sales</div>
              </div>
            </div>
            <div class="card-body"><div id="dash-chart-sales"></div></div>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Receivables Status Overview</div>
                <div class="card-subtitle">Live unpaid and overdue customer balances</div>
              </div>
              <button type="button" class="btn btn-outline btn-xs" data-nav="receivables">View Invoices</button>
            </div>
            <div class="card-body"><div id="dash-chart-aging"></div></div>
          </div>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Quick Billing Actions</div>
                <div class="card-subtitle">Jump straight into daily counter &amp; invoicing workflows</div>
              </div>
            </div>
            <div class="card-body">
              <div class="quick-actions-grid">
                <button type="button" class="quick-action-tile" data-nav="orders">
                  <span class="quick-action-title">+ New Customer Order</span>
                  <span class="quick-action-desc">Dual-unit order (Piece/Kg) with negotiated discount</span>
                </button>
                <button type="button" class="quick-action-tile" data-nav="pos">
                  <span class="quick-action-title">Open POS Counter</span>
                  <span class="quick-action-desc">Walk-in pipe &amp; scrap sale with Official Receipt</span>
                </button>
                <button type="button" class="quick-action-tile" data-nav="verify-quantity">
                  <span class="quick-action-title">Verify Warehouse Release</span>
                  <span class="quick-action-desc">Reconcile DR quantities &amp; resolve mismatches</span>
                </button>
                <button type="button" class="quick-action-tile" data-nav="invoices">
                  <span class="quick-action-title">Issue BIR Invoice (Per DR)</span>
                  <span class="quick-action-desc">12% VAT-inclusive billing with optional 1% EWT</span>
                </button>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Billing Role Alerts</div>
                <div class="card-subtitle">Weight mismatches &amp; overdue notices</div>
              </div>
            </div>
            <div class="card-body no-pad" id="dash-notifs-panel"></div>
          </div>
        </div>
      `;
    } else if (role === ROLES.ACCOUNTING) {
      mainGridHtml = `
        <div class="charts-grid">
          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Receivables Aging Distribution</div>
                <div class="card-subtitle">Current vs. overdue receivables across 5 buckets</div>
              </div>
              <button type="button" class="btn btn-outline btn-xs" data-nav="receivables">Aging &amp; SOA</button>
            </div>
            <div class="card-body"><div id="dash-chart-aging"></div></div>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Collections by Payment Method</div>
                <div class="card-subtitle">Cash, Dated Check, PDC, Bank Transfer, GCash/Maya, Credit &amp; Other</div>
              </div>
            </div>
            <div class="card-body"><div id="dash-chart-methods"></div></div>
          </div>
        </div>

        <div class="grid-asymmetric">
          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Aging Buckets Comparison (₱ PHP)</div>
                <div class="card-subtitle">Outstanding balance exposure by days overdue</div>
              </div>
              <button type="button" class="btn btn-primary btn-xs" data-nav="receivables">Record Payment</button>
            </div>
            <div class="card-body"><div id="dash-chart-overdue-bar"></div></div>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Accounting Alerts</div>
                <div class="card-subtitle">Overdue accounts requiring follow-up</div>
              </div>
            </div>
            <div class="card-body no-pad" id="dash-notifs-panel"></div>
          </div>
        </div>
      `;
    } else {
      // Warehouse Staff
      mainGridHtml = `
        <div class="grid-asymmetric">
          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Steel Stock vs. Reorder Level (pcs / kg)</div>
                <div class="card-subtitle">Pipes in pcs · Scrap in kg · Items at/below reorder highlighted in red</div>
              </div>
              <button type="button" class="btn btn-primary btn-xs" data-nav="inventory">Manage Inventory</button>
            </div>
            <div class="card-body"><div id="dash-chart-stock"></div></div>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Warehouse Quick Actions</div>
                <div class="card-subtitle">Daily FIFO stock operations</div>
              </div>
            </div>
            <div class="card-body">
              <div class="quick-actions-grid">
                <button type="button" class="quick-action-tile" data-nav="inventory">
                  <span class="quick-action-title">+ Stock In (FIFO)</span>
                  <span class="quick-action-desc">Receive or produce new steel batch</span>
                </button>
                <button type="button" class="quick-action-tile" data-nav="inventory">
                  <span class="quick-action-title">Submit Release</span>
                  <span class="quick-action-desc">Deduct oldest FIFO lots for pending orders</span>
                </button>
                <button type="button" class="quick-action-tile" data-nav="inventory">
                  <span class="quick-action-title">Stock Adjustment</span>
                  <span class="quick-action-desc">Log reasoned inventory corrections</span>
                </button>
                <button type="button" class="quick-action-tile" data-nav="ai-assistant">
                  <span class="quick-action-title">Ask Warehouse AI</span>
                  <span class="quick-action-desc">"Anong bakal ang mababa na ang stock?"</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Low-Stock Watchlist</div>
                <div class="card-subtitle">Steel items requiring replenishment or production</div>
              </div>
            </div>
            <div class="card-body no-pad" id="dash-lowstock-panel"></div>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">Warehouse Alerts</div>
                <div class="card-subtitle">Live LowStock notifications</div>
              </div>
            </div>
            <div class="card-body no-pad" id="dash-notifs-panel"></div>
          </div>
        </div>
      `;
    }

    container.innerHTML = `
      ${buildWelcomeBannerHtml(user, role)}
      <div class="kpi-grid">
        ${kpiCards.map((c, idx) => {
          const clickable = Boolean(c.drill && c.drill.screen);
          const targetLabel = clickable && SCREEN_META[c.drill.screen] ? SCREEN_META[c.drill.screen].label : '';
          return `
            <div class="kpi-card accent-${kb.esc(c.accent)} ${clickable ? 'is-clickable' : ''}"
                 ${clickable ? `data-kpi-idx="${idx}" role="button" tabindex="0" title="Open ${kb.esc(targetLabel)}"` : ''}>
              <div class="kpi-card-row">
                <div class="kpi-content">
                  <div class="kpi-label">${kb.esc(c.label)}</div>
                  <div class="kpi-value num">${kb.esc(String(c.value))}</div>
                </div>
                <div class="kpi-icon" aria-hidden="true">${c.icon || ICONS.dashboard}</div>
              </div>
              <div class="kpi-sub">
                <span>${kb.esc(c.sub || '')}</span>
                ${clickable ? `<span class="kpi-drill-hint">Open &rarr;</span>` : ''}
              </div>
            </div>
          `;
        }).join('')}
      </div>
      ${mainGridHtml}
    `;

    // Wire KPI card drill-downs (click & Enter/Space keyboard access)
    container.querySelectorAll('[data-kpi-idx]').forEach((cardEl) => {
      const trigger = () => {
        const card = kpiCards[Number(cardEl.getAttribute('data-kpi-idx'))];
        if (card && card.drill && card.drill.screen) {
          navigateTo(card.drill.screen, card.drill.params || {});
        }
      };
      cardEl.addEventListener('click', trigger);
      cardEl.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          trigger();
        }
      });
    });

    // Wire quick navigation buttons
    container.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => navigateTo(btn.getAttribute('data-nav')));
    });

    // Render Sales Trend Chart
    const salesEl = container.querySelector('#dash-chart-sales');
    if (salesEl) {
      const trend = Array.isArray(charts.salesTrend) ? charts.salesTrend : [];
      const totalInvoiced = trend.reduce((s, r) => s + Number(r.invoiced ?? r.Invoiced ?? 0), 0);
      const totalPos = trend.reduce((s, r) => s + Number(r.pos ?? r.POS ?? 0), 0);
      kc.renderLineAreaChart(salesEl, {
        labels: trend.map((r) => r.label || r.date || r.SaleDate || ''),
        series: [
          { name: 'Invoiced Sales', values: trend.map((r) => Number(r.invoiced ?? r.Invoiced ?? 0)), color: '#1B365D' },
          { name: 'POS Sales', values: trend.map((r) => Number(r.pos ?? r.POS ?? 0)), color: '#C86D1F' }
        ],
        valuePrefix: '₱',
        height: 235,
        summaryHtml: trend.length
          ? `<span>Period Total (${trend.length} active day${trend.length === 1 ? '' : 's'}): <strong class="num">${kb.fmtPeso(totalInvoiced + totalPos)}</strong></span>
             <span class="text-xs text-muted">Invoiced <strong class="num">${kb.fmtPeso(totalInvoiced)}</strong> · POS <strong class="num">${kb.fmtPeso(totalPos)}</strong></span>`
          : ''
      });
    }

    // Render Aging Donut Chart
    const agingEl = container.querySelector('#dash-chart-aging');
    const agingRaw = Array.isArray(charts.agingBuckets) ? charts.agingBuckets : [];
    const agingColors = ['#0F766E', '#1B365D', '#D97706', '#C86D1F', '#DC2626'];
    if (agingEl) {
      const openArTotal = agingRaw.reduce((s, b) => s + Number(b.amount ?? b.total ?? b.Amount ?? 0), 0);
      const openArCount = agingRaw.reduce((s, b) => s + Number(b.count ?? 0), 0);
      kc.renderDonutChart(agingEl, {
        items: agingRaw.map((b, i) => ({
          label: b.label || b.bucket || b.AgingBucket || ('Bucket ' + (i + 1)),
          value: Number(b.amount ?? b.total ?? b.Amount ?? 0),
          color: agingColors[i % agingColors.length]
        })),
        centerLabel: 'Open AR',
        valuePrefix: '₱',
        size: 184,
        summaryHtml: openArTotal > 0
          ? `<span>Open Balance: <strong class="num">${kb.fmtPeso(openArTotal)}</strong></span>
             <span class="text-xs text-muted"><strong class="num">${openArCount}</strong> open invoice${openArCount === 1 ? '' : 's'}</span>`
          : ''
      });
    }

    // Render Payment Methods Donut Chart (Accounting)
    const methodsEl = container.querySelector('#dash-chart-methods');
    if (methodsEl) {
      const mRaw = Array.isArray(charts.paymentMethods) ? charts.paymentMethods : [];
      const mTotal = mRaw.reduce((s, m) => s + Number(m.amount ?? m.total ?? m.Amount ?? 0), 0);
      const methodPalette = ['#1B365D', '#C86D1F', '#0F766E', '#2563EB', '#D97706', '#7C3AED', '#475569'];
      kc.renderDonutChart(methodsEl, {
        items: mRaw.map((m, i) => ({
          label: m.label || m.method || m.PaymentMethod || ('Method ' + (i + 1)),
          value: Number(m.amount ?? m.total ?? m.Amount ?? 0),
          color: methodPalette[i % methodPalette.length]
        })),
        centerLabel: 'Collected',
        valuePrefix: '₱',
        size: 184,
        summaryHtml: mTotal > 0
          ? `<span>Total Posted: <strong class="num">${kb.fmtPeso(mTotal)}</strong></span>
             <span class="text-xs text-muted">${mRaw.length} payment channel${mRaw.length === 1 ? '' : 's'}</span>`
          : ''
      });
    }

    // Render Overdue / Customer Receivables Bar Chart (Accounting)
    const overdueBarEl = container.querySelector('#dash-chart-overdue-bar');
    if (overdueBarEl) {
      const custRec = Array.isArray(charts.customerReceivables) ? charts.customerReceivables : [];
      if (custRec.length) {
        kc.renderBarChart(overdueBarEl, {
          items: custRec.map((c) => ({
            label: c.label || c.CustomerName || c.code || '',
            sublabel: `${c.count || 0} open · Overdue ${kb.fmtPeso(c.overdueAmount || 0)}`,
            value: Number(c.amount || 0),
            color: Number(c.overdueAmount || 0) > 0 ? '#C86D1F' : '#1B365D'
          })),
          valuePrefix: '₱',
          horizontal: true,
          height: 230
        });
      } else {
        kc.renderBarChart(overdueBarEl, {
          items: agingRaw.map((b, i) => ({
            label: b.label || b.bucket || b.AgingBucket || '',
            sublabel: b.count !== undefined ? `${b.count} invoice(s)` : '',
            value: Number(b.amount ?? b.total ?? b.Amount ?? 0),
            color: agingColors[i % agingColors.length]
          })),
          valuePrefix: '₱',
          horizontal: true,
          height: 220
        });
      }
    }

    // Render Stock vs. Reorder Level Bar Chart (Admin & Warehouse)
    const stockEl = container.querySelector('#dash-chart-stock');
    const stockRaw = Array.isArray(charts.stockLevels) ? charts.stockLevels : [];
    const getStockVal = (s) => Number(s.stockQty ?? s.StockQty ?? s.stockKg ?? s.StockKg ?? 0);
    const getReorderVal = (s) => Number(s.reorderLevel ?? s.ReorderLevel ?? s.reorderLevelKg ?? s.ReorderLevelKg ?? 0);
    const getUnitSuffix = (s) => {
      if (s.unitLabel) return ' ' + String(s.unitLabel).trim();
      return kb.isPieceUnit(s) ? ' pcs' : ' kg';
    };
    if (stockEl) {
      const lowCnt = stockRaw.filter((s) => getStockVal(s) <= getReorderVal(s)).length;
      kc.renderBarChart(stockEl, {
        items: stockRaw.map((s) => ({
          label: s.code || s.ItemCode || s.name || s.ItemName || '',
          sublabel: s.name || s.ItemName || '',
          value: getStockVal(s),
          threshold: getReorderVal(s),
          suffix: getUnitSuffix(s)
        })),
        horizontal: true,
        height: Math.max(260, stockRaw.length * 42 + 44),
        summaryHtml: stockRaw.length
          ? `<span>Showing <strong>${stockRaw.length}</strong> priority SKUs (lowest stock ratio first · pcs &amp; kg)</span>
             <span class="${lowCnt > 0 ? 'text-danger font-bold' : 'text-success font-semibold'}">${lowCnt > 0 ? `${lowCnt} at/below reorder level` : 'All shown items healthy'}</span>`
          : ''
      });
    }

    // Render Warehouse Low-Stock Watchlist
    const lowStockEl = container.querySelector('#dash-lowstock-panel');
    if (lowStockEl) {
      const lowItems = stockRaw.filter((s) => getStockVal(s) <= getReorderVal(s));
      if (!lowItems.length) {
        lowStockEl.innerHTML = `<div class="empty-state"><div class="empty-state-title">All steel items are above reorder level</div><div class="empty-state-desc">No immediate replenishment needed.</div></div>`;
      } else {
        lowStockEl.innerHTML = `
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Steel Item</th><th>Unit</th><th class="text-right">Stock</th><th class="text-right">Reorder</th></tr></thead>
              <tbody>
                ${lowItems.map((s) => `
                  <tr class="row-low-stock row-clickable" data-open-item="${kb.esc(s.itemId || s.ItemID || '')}">
                    <td>
                      <div class="font-semibold">${kb.esc(s.code || s.ItemCode)}</div>
                      <div class="text-xs text-muted">${kb.esc(s.name || s.ItemName)}</div>
                    </td>
                    <td>${kb.unitBadge(s)}</td>
                    <td class="text-right num font-bold text-danger">${kb.fmtQty(getStockVal(s), s)}</td>
                    <td class="text-right num">${kb.fmtQty(getReorderVal(s), s)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `;
        lowStockEl.querySelectorAll('[data-open-item]').forEach((tr) => {
          tr.addEventListener('click', () => navigateTo('inventory', { openId: tr.getAttribute('data-open-item') }));
        });
      }
    }

    // Render Live Role Notifications Panel
    const notifsEl = container.querySelector('#dash-notifs-panel');
    if (notifsEl) {
      if (!notifs.length) {
        notifsEl.innerHTML = `<div class="empty-state"><div class="empty-state-title">No active alerts</div><div class="empty-state-desc">Your role queue is clear.</div></div>`;
      } else {
        notifsEl.innerHTML = notifs.slice(0, 8).map((n) => {
          const id = n.NotificationID || n.notificationId;
          const isRead = Boolean(n.IsRead || n.isRead);
          const type = n.NotificationType || n.notificationType || 'Alert';
          const msg = n.Message || n.message || '';
          const created = n.CreatedAt || n.createdAt;
          return `
            <div class="notif-item ${isRead ? '' : 'unread'}" data-dash-notif="${kb.esc(id)}">
              <span class="notif-item-dot"></span>
              <div class="notif-item-body">
                <div class="notif-item-msg">${kb.esc(msg)}</div>
                <div class="notif-item-meta">
                  ${kb.statusBadge(type)}
                  <span>${kb.fmtDateTime(created)}</span>
                </div>
              </div>
            </div>
          `;
        }).join('');

        notifsEl.querySelectorAll('[data-dash-notif]').forEach((row) => {
          row.addEventListener('click', () => {
            markNotificationReadAndNavigate(row.getAttribute('data-dash-notif'));
          });
        });
      }
    }
  }

  /* ---------- Bootstrap & DOM Listeners ---------- */
  function bindGlobalEvents() {
    const kb = KB();

    // Wire api.js hooks
    kb._bindAppHooks({
      onUnauthorized: (msg) => {
        showLoginScreen(msg || 'Session expired. Please sign in again.');
      },
      onActivity: resetActivity,
      navigateTo: navigateTo,
      refreshNotifications: refreshNotifications
    });

    // Register dashboard screen
    kb.registerScreen('dashboard', renderDashboardScreen);

    // Login Form
    const loginForm = document.getElementById('login-form');
    if (loginForm) {
      loginForm.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const username = (document.getElementById('login-username').value || '').trim();
        const password = document.getElementById('login-password').value || '';
        const alertEl = document.getElementById('login-alert');
        const btn = document.getElementById('login-submit-btn');

        alertEl.classList.add('hidden');
        if (!username || !password) {
          alertEl.textContent = 'Please enter both username and password.';
          alertEl.classList.remove('hidden');
          return;
        }

        btn.disabled = true;
        btn.textContent = 'Signing in...';
        try {
          const res = await kb.api('POST', '/auth/login', { username, password });
          kb.setSession(res.token, res.user);
          kb.toast(`Welcome back, ${res.user.fullName || res.user.username}!`, 'success');
          await enterAppShell(res.user);
        } catch (err) {
          alertEl.textContent = err.message || 'Invalid username or password.';
          alertEl.classList.remove('hidden');
        } finally {
          btn.disabled = false;
          btn.textContent = 'Sign In to KiloBill';
        }
      });
    }

    // Show / Hide password toggle (Login + Force Password Change + Change Password modal)
    function bindPasswordToggleButton(btn, inputEl) {
      if (!btn || !inputEl) return;
      const showPlain = inputEl.type === 'password';
      inputEl.type = showPlain ? 'text' : 'password';
      btn.setAttribute('aria-label', showPlain ? 'Hide password' : 'Show password');
      btn.setAttribute('title', showPlain ? 'Hide password' : 'Show password');
      btn.setAttribute('aria-pressed', String(showPlain));
      const eyeOpen = btn.querySelector('.icon-eye-open');
      const eyeClosed = btn.querySelector('.icon-eye-closed');
      if (eyeOpen) eyeOpen.classList.toggle('hidden', showPlain);
      if (eyeClosed) eyeClosed.classList.toggle('hidden', !showPlain);
    }

    const togglePwdBtn = document.getElementById('toggle-login-pwd');
    const loginPwdInput = document.getElementById('login-password');
    if (togglePwdBtn && loginPwdInput) {
      togglePwdBtn.addEventListener('click', () => bindPasswordToggleButton(togglePwdBtn, loginPwdInput));
    }
    document.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-toggle-pwd]');
      if (!btn) return;
      const targetInput = document.getElementById(btn.getAttribute('data-toggle-pwd'));
      bindPasswordToggleButton(btn, targetInput);
    });

    // Force Password Change Form
    const forceForm = document.getElementById('force-pwd-form');
    if (forceForm) {
      forceForm.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const cur = document.getElementById('force-current-pwd').value;
        const nw = document.getElementById('force-new-pwd').value;
        const cnf = document.getElementById('force-confirm-pwd').value;
        const alertEl = document.getElementById('force-pwd-alert');
        const btn = document.getElementById('force-pwd-submit-btn');

        alertEl.classList.add('hidden');
        if (!cur) {
          alertEl.textContent = 'Please enter your current or temporary password.';
          alertEl.classList.remove('hidden');
          return;
        }
        if (nw.length < 8) {
          alertEl.textContent = 'New password must be at least 8 characters long.';
          alertEl.classList.remove('hidden');
          return;
        }
        if (nw === cur) {
          alertEl.textContent = 'New password must be different from your temporary password.';
          alertEl.classList.remove('hidden');
          return;
        }
        if (nw !== cnf) {
          alertEl.textContent = 'New password and confirmation do not match.';
          alertEl.classList.remove('hidden');
          return;
        }

        btn.disabled = true;
        try {
          await kb.api('POST', '/auth/change-password', {
            currentPassword: cur,
            newPassword: nw
          });
          const user = kb.getUser() || {};
          user.mustChangePassword = false;
          user.MustChangePassword = false;
          kb.setSession(kb.getToken(), user);
          kb.toast('Password updated! Welcome to KiloBill.', 'success');
          await enterAppShell(user);
        } catch (err) {
          alertEl.textContent = err.message || 'Unable to update password.';
          alertEl.classList.remove('hidden');
        } finally {
          btn.disabled = false;
        }
      });
    }

    const forceLogoutBtn = document.getElementById('force-pwd-logout-btn');
    if (forceLogoutBtn) forceLogoutBtn.addEventListener('click', () => handleLogout());

    // Topbar buttons
    const logoutBtn = document.getElementById('topbar-logout-btn');
    if (logoutBtn) logoutBtn.addEventListener('click', () => handleLogout());

    const pwdBtn = document.getElementById('topbar-pwd-btn');
    if (pwdBtn) pwdBtn.addEventListener('click', openChangePasswordModal);

    // Notifications bell popover
    const bellBtn = document.getElementById('notif-bell-btn');
    const dropdown = document.getElementById('notif-dropdown');
    const notifWrap = document.getElementById('notif-wrap');
    if (bellBtn && dropdown) {
      bellBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const willOpen = dropdown.classList.contains('hidden');
        dropdown.classList.toggle('hidden', !willOpen);
        if (willOpen) refreshNotifications();
      });
      document.addEventListener('click', (ev) => {
        if (notifWrap && !notifWrap.contains(ev.target)) {
          dropdown.classList.add('hidden');
        }
      });
    }

    const notifRefreshBtn = document.getElementById('notif-refresh-btn');
    if (notifRefreshBtn) notifRefreshBtn.addEventListener('click', () => refreshNotifications());

    const notifReadAllBtn = document.getElementById('notif-readall-btn');
    if (notifReadAllBtn) {
      notifReadAllBtn.addEventListener('click', async () => {
        try {
          await kb.api('PATCH', '/notifications/read-all');
          await refreshNotifications();
          kb.toast('All notifications marked as read.', 'info');
        } catch (err) {
          kb.toast(err.message, 'error');
        }
      });
    }

    // Desktop collapsible & Mobile slide-over sidebar toggle
    const toggleSidebarBtn = document.getElementById('sidebar-toggle-btn');
    const closeSidebarBtn = document.getElementById('sidebar-close-btn');
    const sidebarBackdrop = document.getElementById('sidebar-backdrop');
    const sidebar = document.getElementById('sidebar');
    const appShell = document.getElementById('app-shell');
    if (toggleSidebarBtn && sidebar && sidebarBackdrop) {
      toggleSidebarBtn.addEventListener('click', () => {
        const isMobile = window.innerWidth <= 960;
        if (isMobile) {
          const opening = !sidebar.classList.contains('open');
          sidebar.classList.toggle('open', opening);
          sidebarBackdrop.classList.toggle('hidden', !opening);
          toggleSidebarBtn.setAttribute('aria-expanded', String(opening));
        } else if (appShell) {
          const collapsed = appShell.classList.toggle('sidebar-collapsed');
          toggleSidebarBtn.setAttribute('aria-expanded', String(!collapsed));
        }
      });
    }
    if (closeSidebarBtn) closeSidebarBtn.addEventListener('click', closeMobileSidebar);
    if (sidebarBackdrop) sidebarBackdrop.addEventListener('click', closeMobileSidebar);

    // Client-side deliberate user activity listeners for 15-min inactivity timer (REQ094)
    ['mousedown', 'keydown', 'touchstart', 'input', 'submit'].forEach((evtName) => {
      document.addEventListener(evtName, () => {
        if (kb.getToken()) resetActivity();
      }, { passive: true });
    });
  }

  async function initApp() {
    bindGlobalEvents();
    const kb = KB();
    const token = kb.getToken();

    if (!token) {
      showLoginScreen();
      return;
    }

    try {
      const res = await kb.api('GET', '/auth/me');
      const user = (res && res.user) || kb.getUser();
      if (!user) {
        kb.clearSession();
        showLoginScreen();
        return;
      }
      kb.setSession(token, user);
      await enterAppShell(user);
    } catch (_) {
      kb.clearSession();
      showLoginScreen();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
})(window);

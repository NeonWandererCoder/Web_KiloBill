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
    if (!it) return 'Standard Spec';
    const parts = [];
    const od = it.OuterDiameterMm != null ? Number(it.OuterDiameterMm) : null;
    const wall = it.WallThicknessMm != null ? Number(it.WallThicknessMm) : null;
    const len = it.LengthM != null ? Number(it.LengthM) : null;
    if (od != null && od > 0) parts.push(`OD ${od}mm`);
    if (wall != null && wall > 0) parts.push(`${od != null && od > 0 ? 'W' : 'Thickness'} ${wall}mm`);
    if (len != null && len > 0) parts.push(`L ${len}m`);
    return parts.length ? parts.join(' × ') : 'Standard Spec';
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

  function renderInventoryScreen(container, params) {
    const kb = KB();
    const isWarehouse = kb.hasRole('Warehouse Staff');

    const state = {
      tab: (params?.tab === 'releases' && isWarehouse) ? 'releases'
        : params?.tab === 'batches' ? 'batches'
        : params?.tab === 'movements' ? 'movements'
        : 'items',
      categories: [],
      items: [],
      batches: [],
      pendingOrders: [],
      movements: [],
      itemSearch: '',
      itemCategoryFilter: 'all',
      lowStockOnly: false,
      batchItemFilter: 'all',
      batchActiveOnly: true,
      movItemFilter: 'all',
      movTypeFilter: 'all'
    };

    container.innerHTML = `
      <div class="screen-section" id="inventory-screen">
        <div class="screen-guide-bar guide-copper">
          <div class="screen-guide-text">
            <strong>FIFO Warehouse &amp; Batch Control:</strong>
            Every Stock-In creates a chronological <code>StockBatch</code>. On Warehouse Release or POS Sale, <code>sp_DeductStockFIFO</code> deducts the oldest active batch first, while SQL trigger <code>trg_InventoryMovement_UpdateStock</code> syncs <code>StockKg</code> and raises <code>LowStock</code> alerts automatically.
          </div>
          <div class="screen-guide-badges">
            <span class="req-pill">REQ052–REQ061</span>
            <span class="req-pill copper">FIFO Automated</span>
          </div>
        </div>

        <div class="kpi-grid" id="invt-kpis"></div>
        <div id="invt-lowstock-banner"></div>

        <div class="card" id="invt-chart-card">
          <div class="card-header">
            <div>
              <div class="card-title">Steel Inventory Levels vs. Reorder Threshold</div>
              <div class="card-subtitle">Active steel items (kg) &bull; Crimson bars indicate items at or below reorder threshold</div>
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
      const totalStockKg = activeItems.reduce((s, i) => s + Number(i.StockKg || 0), 0);
      const lowItems = activeItems.filter((i) => Number(i.StockKg || 0) <= Number(i.ReorderLevelKg || 0));
      const activeBatches = state.batches.filter((b) => Number(b.RemainingKg || 0) > 0);

      kpiEl.innerHTML = `
        <div class="kpi-card">
          <div class="kpi-label">Active Steel SKUs</div>
          <div class="kpi-value num">${activeItems.length}</div>
          <div class="kpi-sub">${state.categories.length} categories</div>
        </div>
        <div class="kpi-card accent-copper">
          <div class="kpi-label">Total Warehouse Stock</div>
          <div class="kpi-value num">${kb.fmtKg(totalStockKg)}</div>
          <div class="kpi-sub">Synced with FIFO batches</div>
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
              ${lowItems.map((i) => `<span class="badge badge-danger" style="margin:2px 4px;">${kb.esc(i.ItemCode)}: ${kb.fmtKg(i.StockKg)} / ${kb.fmtKg(i.ReorderLevelKg)}</span>`).join('')}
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
            const aLow = Number(a.StockKg) <= Number(a.ReorderLevelKg) ? 0 : 1;
            const bLow = Number(b.StockKg) <= Number(b.ReorderLevelKg) ? 0 : 1;
            if (aLow !== bLow) return aLow - bLow;
            return Number(a.StockKg) - Number(b.StockKg);
          })
          .slice(0, 10);

        kc.renderBarChart(chartEl, {
          items: sortedForChart.map((it) => ({
            label: it.ItemCode,
            sublabel: it.ItemName,
            value: Number(it.StockKg || 0),
            threshold: Number(it.ReorderLevelKg || 0)
          })),
          valueSuffix: 'kg',
          horizontal: true,
          height: Math.max(220, sortedForChart.length * 38)
        });
      }
    }

    function openItemFormModal(existing = null) {
      const isEdit = Boolean(existing);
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
            <label>Item Code <span class="req">*</span></label>
            <input type="text" name="itemCode" class="form-control" maxlength="30" required
              value="${kb.esc(existing?.ItemCode || '')}" placeholder="e.g. BSP-200-S40" />
          </div>
          <div class="form-group" style="grid-column:span 2;">
            <label>Item Name <span class="req">*</span></label>
            <input type="text" name="itemName" class="form-control" maxlength="100" required
              value="${kb.esc(existing?.ItemName || '')}" placeholder="e.g. 2&quot; Sch 40 Black Steel Pipe" />
          </div>
          <div class="form-group">
            <label>Outer Diameter (mm) <span class="text-muted text-xs">(Optional for Plates/Fittings)</span></label>
            <input type="number" name="outerDiameterMm" class="form-control num" step="0.01" min="0.01"
              value="${existing?.OuterDiameterMm != null ? Number(existing.OuterDiameterMm) : ''}" placeholder="e.g. 60.30" />
          </div>
          <div class="form-group">
            <label>Wall / Plate Thickness (mm)</label>
            <input type="number" name="wallThicknessMm" class="form-control num" step="0.01" min="0.01"
              value="${existing?.WallThicknessMm != null ? Number(existing.WallThicknessMm) : ''}" placeholder="e.g. 3.91" />
          </div>
          <div class="form-group">
            <label>Standard Length (m)</label>
            <input type="number" name="lengthM" class="form-control num" step="0.01" min="0.01"
              value="${existing?.LengthM != null ? Number(existing.LengthM) : ''}" placeholder="e.g. 6.00" />
          </div>
          <div class="form-group">
            <label>Reorder Threshold (kg) <span class="req">*</span></label>
            <input type="number" name="reorderLevelKg" class="form-control num" step="0.001" min="0" required
              value="${existing ? Number(existing.ReorderLevelKg).toFixed(3) : '500.000'}" />
          </div>
          ${isEdit ? `
            <div class="form-group" style="grid-column:span 2;">
              <label class="checkbox-row">
                <input type="checkbox" id="chk-item-active" ${existing.IsActive ? 'checked' : ''} />
                <span>Item is Active in Catalog</span>
              </label>
              <div class="form-hint">Current Stock (${kb.fmtKg(existing.StockKg)}) is trigger-maintained and can only change via Stock In, Releases, Sales, or Reasoned Adjustments.</div>
            </div>
          ` : `
            <div class="info-callout" style="grid-column:span 2;margin:0;">
              <div class="info-callout-icon">&#8505;</div>
              <div class="info-callout-body">
                New steel items start at <strong>0.000 kg</strong>. Use <strong>Stock In (Receive / Produce)</strong> to record the initial FIFO batch.
              </div>
            </div>
          `}
        </form>
      `;

      kb.openModal({
        title: isEdit ? `Edit Steel Item — ${existing.ItemCode}` : 'Add New Steel Item',
        size: 'md',
        bodyHtml,
        footerHtml: `
          <button class="btn btn-secondary" onclick="window.KiloBill.closeModal()">Cancel</button>
          <button class="btn btn-primary" id="btn-save-item">${isEdit ? 'Save Changes' : 'Create Item'}</button>
        `,
        onMount: (modalEl) => {
          const form = modalEl.querySelector('#inv-item-form');
          const saveBtn = modalEl.querySelector('#btn-save-item');
          saveBtn.addEventListener('click', async () => {
            if (!form.reportValidity()) return;
            const fd = new FormData(form);
            const numOrNull = (key) => {
              const v = (fd.get(key) || '').trim();
              return v === '' ? null : Number(v);
            };
            const payload = {
              categoryId: Number(fd.get('categoryId')),
              itemCode: (fd.get('itemCode') || '').trim(),
              itemName: (fd.get('itemName') || '').trim(),
              outerDiameterMm: numOrNull('outerDiameterMm'),
              wallThicknessMm: numOrNull('wallThicknessMm'),
              lengthM: numOrNull('lengthM'),
              reorderLevelKg: Number(fd.get('reorderLevelKg')) || 0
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
              ${state.categories.map((c) => `
                <tr>
                  <td>
                    <input type="text" class="form-control cat-edit-inp" data-id="${c.CategoryID}" maxlength="50" value="${kb.esc(c.CategoryName)}" />
                  </td>
                  <td class="num text-right">${Number(c.ItemCount || 0)}</td>
                  <td class="num text-right">${kb.fmtKg(c.TotalStockKg || 0)}</td>
                  <td class="text-right">
                    <button type="button" class="btn btn-sm btn-secondary btn-save-cat" data-id="${c.CategoryID}">Rename</button>
                  </td>
                </tr>
              `).join('')}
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
      const bodyHtml = `
        <div class="info-callout callout-success" style="margin-bottom:14px;">
          <div class="info-callout-icon">&#9881;</div>
          <div class="info-callout-body">
            <div class="info-callout-title">Automatic FIFO Batch Creation (REQ053–REQ055)</div>
            Stock-In generates a sequential <code>StockBatch</code> (<code>B-YYYY-NNNN</code>) and logs a positive <code>InventoryMovement</code>, automatically updating <code>SteelItem.StockKg</code> via SQL trigger.
          </div>
        </div>
        <form id="stockin-form" class="form-grid-2">
          <div class="form-group" style="grid-column:span 2;">
            <label>Steel Item <span class="req">*</span></label>
            <select name="itemId" class="form-control" required>
              ${activeItems.map((it) => `
                <option value="${it.ItemID}" ${Number(it.ItemID) === Number(presetItemId) ? 'selected' : ''}>
                  ${kb.esc(it.ItemCode)} — ${kb.esc(it.ItemName)} (Current: ${kb.fmtKg(it.StockKg)})
                </option>
              `).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Source Type <span class="req">*</span></label>
            <select name="sourceType" class="form-control" required>
              <option value="Received">Received (Supplier Delivery)</option>
              <option value="Produced">Produced (Mill Production)</option>
            </select>
          </div>
          <div class="form-group">
            <label>Quantity (kg — 3 decimals) <span class="req">*</span></label>
            <input type="number" name="quantityKg" class="form-control num" step="0.001" min="0.001" required placeholder="e.g. 1500.000" />
          </div>
          <div class="form-group">
            <label>Reference No. (PO / Mill Lot)</label>
            <input type="text" name="referenceNo" class="form-control" maxlength="30" placeholder="e.g. PO-2026-0142" />
          </div>
          <div class="form-group">
            <label>Notes / Remarks</label>
            <input type="text" name="reason" class="form-control" maxlength="255" placeholder="Optional receiving notes" />
          </div>
        </form>
      `;

      kb.openModal({
        title: 'Stock In — Auto-Generate FIFO Batch (REQ053–REQ055)',
        size: 'md',
        bodyHtml,
        footerHtml: `
          <button class="btn btn-secondary" onclick="window.KiloBill.closeModal()">Cancel</button>
          <button class="btn btn-primary" id="btn-submit-stockin">Record Stock In</button>
        `,
        onMount: (modalEl) => {
          const form = modalEl.querySelector('#stockin-form');
          const saveBtn = modalEl.querySelector('#btn-submit-stockin');
          saveBtn.addEventListener('click', async () => {
            if (!form.reportValidity()) return;
            const fd = new FormData(form);
            saveBtn.disabled = true;
            try {
              const res = await kb.api('POST', '/inventory/stock-in', {
                itemId: Number(fd.get('itemId')),
                sourceType: fd.get('sourceType'),
                quantityKg: Number(fd.get('quantityKg')),
                referenceNo: (fd.get('referenceNo') || '').trim() || null,
                reason: (fd.get('reason') || '').trim() || null
              });
              const batchNo = res.batch?.BatchNo || res.BatchNo || 'New Batch';
              kb.toast(`FIFO Batch ${batchNo} created (+${kb.fmtKg(fd.get('quantityKg'))})!`, 'success');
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
      const defaultItemId = presetItemId || activeItems[0]?.ItemID || '';

      const bodyHtml = `
        <div class="info-callout callout-amber" style="margin-bottom:14px;">
          <div class="info-callout-icon">&#9888;</div>
          <div class="info-callout-body">
            <div class="info-callout-title">Audit Compliance (REQ060)</div>
            Stock adjustments require a mandatory non-empty reason (enforced by SQL CHECK constraint) and are permanently logged in <code>InventoryMovement</code> and <code>AuditLog</code>.
          </div>
        </div>
        <form id="adjust-form" class="form-grid-2">
          <div class="form-group" style="grid-column:span 2;">
            <label>Steel Item <span class="req">*</span></label>
            <select id="adj-item-sel" name="itemId" class="form-control" required>
              ${activeItems.map((it) => `
                <option value="${it.ItemID}" ${Number(it.ItemID) === Number(defaultItemId) ? 'selected' : ''}>
                  ${kb.esc(it.ItemCode)} — ${kb.esc(it.ItemName)} (Current: ${kb.fmtKg(it.StockKg)})
                </option>
              `).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Adjustment Direction <span class="req">*</span></label>
            <select id="adj-dir-sel" class="form-control">
              <option value="-1">Deduct Stock (- kg) — Shrinkage / Scrap / Damage</option>
              <option value="1">Add Stock (+ kg) — Physical Count Surplus</option>
            </select>
          </div>
          <div class="form-group">
            <label>Magnitude (kg) <span class="req">*</span></label>
            <input type="number" id="adj-mag-inp" class="form-control num" step="0.001" min="0.001" required placeholder="0.000" />
          </div>
          <div class="form-group" style="grid-column:span 2;">
            <label>Target FIFO Batch (Optional — defaults to oldest active batch)</label>
            <select id="adj-batch-sel" name="batchId" class="form-control">
              <option value="">Auto-select active FIFO batch</option>
            </select>
          </div>
          <div id="adj-preview" style="grid-column:span 2;"></div>
          <div class="form-group" style="grid-column:span 2;">
            <label>Mandatory Adjustment Reason <span class="req">*</span></label>
            <textarea name="reason" class="form-control" rows="3" maxlength="255" required
              placeholder="e.g. Monthly cycle count variance — rusted pipe ends trimmed during QA inspection"></textarea>
          </div>
        </form>
      `;

      kb.openModal({
        title: 'Record Reasoned Stock Adjustment (REQ060)',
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
          const magInp = modalEl.querySelector('#adj-mag-inp');
          const batchSel = modalEl.querySelector('#adj-batch-sel');
          const previewEl = modalEl.querySelector('#adj-preview');
          const saveBtn = modalEl.querySelector('#btn-submit-adjust');

          function refreshBatchesAndPreview() {
            const itemId = Number(itemSel.value);
            const item = state.items.find((i) => Number(i.ItemID) === itemId);
            const matchingBatches = state.batches.filter((b) => Number(b.ItemID) === itemId && Number(b.RemainingKg) > 0);
            const prevVal = batchSel.value;
            batchSel.innerHTML = `<option value="">Auto-select active FIFO batch</option>` + matchingBatches.map((b, i) => `
              <option value="${b.BatchID}" ${String(b.BatchID) === prevVal ? 'selected' : ''}>
                ${i === 0 ? '[#1 Oldest] ' : ''}${kb.esc(b.BatchNo)} (Rem: ${kb.fmtKg(b.RemainingKg)} · ${kb.fmtDate(b.DateRecorded)})
              </option>
            `).join('');

            const curStock = Number(item?.StockKg || 0);
            const dir = Number(dirSel.value);
            const mag = parseFloat(magInp.value) || 0;
            const delta = dir * mag;
            const nextStock = Number((curStock + delta).toFixed(3));

            const selectedBatch = batchSel.value
              ? matchingBatches.find((b) => Number(b.BatchID) === Number(batchSel.value))
              : null;
            const batchShort = dir < 0 && selectedBatch && mag > Number(selectedBatch.RemainingKg || 0) + 0.0005;
            const negErr = nextStock < 0 || batchShort;

            previewEl.innerHTML = `
              <div class="balance-preview-box">
                <div class="balance-preview-col">
                  <div class="balance-preview-label">Current Stock</div>
                  <div class="balance-preview-value num">${kb.fmtKg(curStock)}</div>
                  <div class="balance-preview-sub">${kb.esc(item?.ItemCode || '')}</div>
                </div>
                <div class="balance-preview-col">
                  <div class="balance-preview-label">${delta >= 0 ? 'Stock Addition' : 'Stock Deduction'}</div>
                  <div class="balance-preview-value num ${delta >= 0 ? 'is-credit' : 'is-danger'}">${delta >= 0 ? '+' : ''}${kb.fmtKg(delta)}</div>
                  <div class="balance-preview-sub">${selectedBatch ? kb.esc(selectedBatch.BatchNo) : 'FIFO Auto-Batch'}</div>
                </div>
                <div class="balance-preview-col is-highlight">
                  <div class="balance-preview-label">Projected New Stock</div>
                  <div class="balance-preview-value num ${negErr ? 'is-danger' : ''}">${kb.fmtKg(Math.max(0, nextStock))}</div>
                  <div class="balance-preview-sub">
                    ${batchShort
                      ? `Exceeds batch rem (${kb.fmtKg(selectedBatch.RemainingKg)})`
                      : nextStock < 0
                        ? 'Cannot drop below 0.000 kg'
                        : nextStock <= Number(item?.ReorderLevelKg || 0)
                          ? 'At/below reorder level'
                          : 'Healthy stock'}
                  </div>
                </div>
              </div>
            `;
            saveBtn.disabled = negErr;
          }

          itemSel.addEventListener('change', refreshBatchesAndPreview);
          dirSel.addEventListener('change', refreshBatchesAndPreview);
          batchSel.addEventListener('change', refreshBatchesAndPreview);
          magInp.addEventListener('input', refreshBatchesAndPreview);
          refreshBatchesAndPreview();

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
            saveBtn.disabled = true;
            try {
              await kb.api('POST', '/inventory/adjust', {
                itemId: Number(itemSel.value),
                batchId: batchSel.value ? Number(batchSel.value) : null,
                quantityKg: Number(signedQty.toFixed(3)),
                reason
              });
              kb.toast(`Stock adjustment (${signedQty > 0 ? '+' : ''}${kb.fmtKg(signedQty)}) recorded.`, 'success');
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
      const items = order.items || [];
      const hasZeroStockItem = items.some((it) => Number(it.StockKg || 0) <= 0);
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
        <div class="info-callout" style="margin-bottom:14px;">
          <div class="info-callout-icon">&#9881;</div>
          <div class="info-callout-body">
            <div class="info-callout-title">FIFO Warehouse Release (REQ014 &bull; sp_DeductStockFIFO)</div>
            Submitting this release calls <code>dbo.sp_DeductStockFIFO</code> atomically for each item (oldest active <code>StockBatch</code> first) and advances <strong>${kb.esc(order.OrderNo)}</strong> to <strong>Released</strong> for Billing verification.
          </div>
        </div>

        <div class="form-grid-2 mb-3">
          <div class="form-group">
            <label>Order &amp; Customer</label>
            <input type="text" class="form-control" readonly value="${kb.esc(order.OrderNo)} — ${kb.esc(order.CustomerName)} (${kb.esc(order.FulfillmentType)})" />
          </div>
          <div class="form-group">
            <label for="rel-dr-no">Delivery Receipt No. (DR No.)</label>
            <input type="text" id="rel-dr-no" class="form-control num" maxlength="20" placeholder="e.g. DR-2026-0010" />
          </div>
        </div>

        <div class="scale-panel mb-3">
          <div class="scale-panel-header">
            <div class="scale-panel-title">Warehouse Scale Weighing Panel</div>
            <div id="rel-scale-status" class="scale-status-pill">Manual Entry Ready — Select an item or click Simulate Scale Read</div>
          </div>
          <div class="scale-panel-help">
            Enter weight manually in kg (primary — REQ075), connect a physical USB/RS-232 digital scale via Web Serial API, or click <strong>Simulate Scale Read</strong> to demo live scale capture without hardware.
          </div>
          <div class="scale-panel-actions">
            <select id="rel-scale-target" class="form-control" style="width:auto;min-width:210px;padding:6px 10px;font-size:12.5px;">
              ${items.map((it) => `
                <option value="${it.OrderItemID}">Target: ${kb.esc(it.ItemCode)} (Ordered ${kb.fmtKg(it.OrderedKg)})</option>
              `).join('')}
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
                <th class="text-right">Ordered Kg</th>
                <th class="text-right">Available FIFO Stock</th>
                <th class="text-right" style="width:240px;">Actual Reported Kg (Scale)</th>
                <th>vs. Ordered</th>
              </tr>
            </thead>
            <tbody id="rel-modal-tbody">
              ${items.map((it) => {
                const avail = Number(it.StockKg || 0);
                const ordered = Number(it.OrderedKg || 0);
                const short = avail < ordered;
                const initVal = avail > 0 ? Math.min(ordered, avail) : 0;
                const diff = Number((initVal - ordered).toFixed(3));
                const varBadge = avail <= 0
                  ? '<span class="badge badge-danger">Out of Stock</span>'
                  : Math.abs(diff) < 0.0005
                    ? '<span class="variance-badge is-match">Exact Match &#10003;</span>'
                    : `<span class="variance-badge is-mismatch">${diff > 0 ? '+' : ''}${kb.fmtNum(diff, 3)} kg</span>`;
                return `
                  <tr data-oi-id="${it.OrderItemID}" data-code="${kb.esc(it.ItemCode)}" data-ordered="${ordered}" data-avail="${avail}">
                    <td>
                      <div class="font-semibold text-navy">${kb.esc(it.ItemCode)} — ${kb.esc(it.ItemName)}</div>
                      <div class="text-xs text-muted">${kb.esc(formatSpecs(it))}</div>
                      ${short ? `<span class="badge badge-danger" style="font-size:10px;margin-top:3px;">${avail <= 0 ? 'Out of Stock — Stock In Required' : 'Insufficient Stock for Full Order'}</span>` : ''}
                    </td>
                    <td class="num text-right font-semibold">${kb.fmtKg(ordered)}</td>
                    <td class="num text-right" style="color:${short ? '#DC2626' : '#0F766E'};font-weight:600;">${kb.fmtKg(avail)}</td>
                    <td>
                      <div class="flex gap-1">
                        <input type="number" class="form-control num rel-reported-inp" step="0.001" min="0.001" max="${avail}"
                          value="${initVal.toFixed(3)}" style="text-align:right;font-weight:700;" ${avail <= 0 ? 'disabled' : ''} />
                        <button type="button" class="btn btn-xs btn-secondary rel-sim-scale" title="Simulate digital scale reading for this item" ${avail <= 0 ? 'disabled' : ''}>Simulate</button>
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
        title: `Submit Warehouse Release — ${order.OrderNo}`,
        size: 'xl',
        bodyHtml,
        footerHtml: `
          <button class="btn btn-secondary" id="btn-rel-cancel">Cancel</button>
          <button class="btn btn-primary" id="btn-confirm-release" ${hasZeroStockItem ? 'disabled' : ''}>Submit Release &amp; Deduct FIFO</button>
        `,
        onMount: (modalEl) => {
          const drInp = modalEl.querySelector('#rel-dr-no');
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
            const ordered = Number(tr.dataset.ordered || 0);
            const avail = Number(tr.dataset.avail || 0);
            const inp = tr.querySelector('.rel-reported-inp');
            const varCell = tr.querySelector('.rel-var-cell');
            if (!varCell) return;
            const val = parseFloat(inp.value);
            if (avail <= 0) {
              varCell.innerHTML = '<span class="badge badge-danger">Out of Stock</span>';
              return;
            }
            if (!(val > 0)) {
              varCell.innerHTML = '<span class="badge badge-neutral">Enter kg</span>';
              return;
            }
            if (val > avail + 0.0005) {
              varCell.innerHTML = '<span class="badge badge-danger">Exceeds Stock</span>';
              return;
            }
            const diff = Number((val - ordered).toFixed(3));
            if (Math.abs(diff) < 0.0005) {
              varCell.innerHTML = '<span class="variance-badge is-match">Exact Match &#10003;</span>';
            } else {
              varCell.innerHTML = `<span class="variance-badge is-mismatch">${diff > 0 ? '+' : ''}${kb.fmtNum(diff, 3)} kg &#9888;</span>`;
            }
          }

          function simulateForRow(tr) {
            if (!tr) return;
            const avail = Number(tr.dataset.avail || 0);
            const ordered = Number(tr.dataset.ordered || 0);
            const code = tr.dataset.code || 'Steel Item';
            const inp = tr.querySelector('.rel-reported-inp');
            if (avail <= 0) {
              kb.toast(`${code} is out of stock — record Stock-In first.`, 'warning');
              return;
            }
            if (targetSel) targetSel.value = tr.dataset.oiId;
            // Realistic scale capture near OrderedKg (±0.8% variance, occasionally exact)
            const base = Math.min(ordered, avail);
            const offsetFactor = Math.random() < 0.25 ? 0 : (Math.random() - 0.5) * 0.016;
            const jitter = Number((base * (1 + offsetFactor)).toFixed(3));
            const val = Math.max(0.001, Math.min(avail, jitter));
            inp.value = val.toFixed(3);
            triggerPulse(inp);
            updateRowVariance(tr);

            const diff = Number((val - ordered).toFixed(3));
            const diffNote = Math.abs(diff) < 0.0005 ? 'Exact Match with Ordered' : `${diff > 0 ? '+' : ''}${diff.toFixed(3)} kg vs Ordered`;
            setRelScaleStatus(`Simulated Scale Reading (${code}): ${val.toFixed(3)} kg — ${diffNote}`, 'is-simulated');
            triggerPulse(statusPill);
            kb.toast(`Simulated scale reading for ${code}: ${kb.fmtKg(val)} (${diffNote}).`, 'success');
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
              setRelScaleStatus('USB Scale disconnected — Manual entry or Simulate Scale Read ready', '');
              kb.toast('USB scale disconnected.', 'info');
              return;
            }
            if (typeof navigator === 'undefined' || !('serial' in navigator)) {
              setRelScaleStatus('Web Serial requires Chrome/Edge over localhost or HTTPS — Use Manual Entry or Simulate Scale Read', 'is-warning');
              const fbEl = modalEl.querySelector('#rel-serial-fallback');
              if (fbEl) {
                fbEl.style.display = 'block';
                fbEl.innerHTML = `
                  <div class="info-callout callout-amber" style="margin:0;align-items:center;justify-content:space-between;flex-wrap:wrap;">
                    <div class="info-callout-body" style="flex:1;min-width:240px;">
                      <div class="info-callout-title">Web Serial Unavailable in This Browser / Connection</div>
                      Physical USB scales require Chrome or Edge over <code>localhost</code> or <code>HTTPS</code>. Enter kg manually or use demo mode:
                    </div>
                    <button type="button" class="btn btn-sm btn-primary" id="btn-rel-fallback-sim">Use Simulate Scale Read</button>
                  </div>
                `;
                fbEl.querySelector('#btn-rel-fallback-sim').addEventListener('click', () => {
                  fbEl.style.display = 'none';
                  topSimBtn.click();
                });
              }
              kb.toast("Web Serial API requires Chrome or Edge over localhost/HTTPS. Click 'Simulate Scale Read' to demo scale capture without hardware.", 'info');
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
                        const kg = parseFloat(m[1]);
                        if (kg > 0) {
                          const tId = targetSel ? targetSel.value : '';
                          const row = tbody.querySelector(`tr[data-oi-id="${tId}"]`) || tbody.querySelector('tr');
                          if (row) {
                            const inp = row.querySelector('.rel-reported-inp');
                            if (inp && !inp.disabled) {
                              inp.value = kg.toFixed(3);
                              triggerPulse(inp);
                              updateRowVariance(row);
                              setRelScaleStatus(`Live USB Scale Reading (${row.dataset.code}): ${kg.toFixed(3)} kg`, 'is-connected');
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
                setRelScaleStatus('No physical USB scale selected — Manual entry or Simulate Scale Read ready', 'is-warning');
                kb.toast("No physical USB weighing scale detected/selected. You can type the weight manually or click 'Simulate Scale Read' for defense demo mode.", 'info');
              } else {
                setRelScaleStatus('USB scale port unavailable — Use Manual Entry or Simulate Scale Read', 'is-warning');
                kb.toast("Could not open USB serial port. Use manual kg entry or click 'Simulate Scale Read'.", 'warning');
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
              const reportedKg = Number(tr.querySelector('.rel-reported-inp').value);
              if (!(reportedKg > 0)) {
                kb.toast('All items must have a positive Reported Kg.', 'warning');
                return;
              }
              if (reportedKg > avail + 0.0005) {
                kb.toast(`Reported Kg (${kb.fmtKg(reportedKg)}) exceeds available FIFO stock (${kb.fmtKg(avail)}).`, 'error');
                return;
              }
              releaseItems.push({ orderItemId, reportedKg });
            }

            submitBtn.disabled = true;
            try {
              const res = await kb.api('POST', '/releases', {
                orderId: order.OrderID,
                deliveryReceiptNo: drInp.value.trim() || null,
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
                  if (Array.isArray(entry.batches)) {
                    entry.batches.forEach((b) => traceRows.push({
                      item: entry.itemCode || entry.ItemCode || `Item #${entry.itemId || ''}`,
                      batchNo: b.BatchNo,
                      deducted: b.DeductedKg,
                      remaining: b.NewRemainingKg
                    }));
                  } else if (entry.BatchNo) {
                    traceRows.push({
                      item: entry.ItemCode || `OrderItem #${entry.OrderItemID || ''}`,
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
                      <div class="info-callout callout-success" style="margin-bottom:14px;">
                        <div class="info-callout-icon">&#10003;</div>
                        <div class="info-callout-body">
                          <div class="info-callout-title">sp_DeductStockFIFO Completed</div>
                          Oldest active batches were deducted in strict FIFO order. Order <strong>${kb.esc(order.OrderNo)}</strong> is now ready for Billing Quantity Verification.
                        </div>
                      </div>
                      <div class="table-wrap">
                        <table class="data-table">
                          <thead><tr><th>Item</th><th>Batch No</th><th class="text-right">Deducted Kg</th><th class="text-right">New Remaining</th></tr></thead>
                          <tbody>
                            ${traceRows.map((r) => `
                              <tr>
                                <td class="font-semibold">${kb.esc(r.item)}</td>
                                <td class="num font-bold text-navy">${kb.esc(r.batchNo)}</td>
                                <td class="num text-right text-danger font-semibold">-${kb.fmtKg(r.deducted)}</td>
                                <td class="num text-right">${r.remaining != null ? kb.fmtKg(r.remaining) : '—'}</td>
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
                    <th>Category</th>
                    <th>Specifications</th>
                    <th class="text-right">Price / kg</th>
                    <th class="text-right">Stock (kg)</th>
                    <th class="text-right">Reorder Level</th>
                    <th>Stock Status</th>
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
          if (state.lowStockOnly && !(Number(it.StockKg) <= Number(it.ReorderLevelKg))) return false;
          if (q && !`${it.ItemCode} ${it.ItemName} ${it.CategoryName || ''}`.toLowerCase().includes(q)) return false;
          return true;
        });

        countEl.textContent = `${filtered.length} of ${state.items.length} SKU(s)`;

        tbody.innerHTML = filtered.length ? filtered.map((it) => {
          const isLow = Boolean(it.IsActive) && Number(it.StockKg) <= Number(it.ReorderLevelKg);
          const isHl = highlightId && Number(it.ItemID) === highlightId;
          return `
            <tr class="${isHl ? 'row-highlight' : (isLow ? 'row-low-stock' : '')}" data-id="${it.ItemID}">
              <td>
                <div class="font-bold text-navy">${kb.esc(it.ItemCode)}</div>
                <div class="text-sm">${kb.esc(it.ItemName)}</div>
              </td>
              <td><span class="badge badge-neutral">${kb.esc(it.CategoryName || '')}</span></td>
              <td class="text-xs text-muted">${kb.esc(formatSpecs(it))}</td>
              <td class="num text-right">${it.PricePerKg != null ? kb.fmtPeso(it.PricePerKg) : '<span class="text-muted">Unpriced</span>'}</td>
              <td class="num text-right font-bold" style="color:${isLow ? '#DC2626' : '#1B365D'};">${kb.fmtKg(it.StockKg)}</td>
              <td class="num text-right text-muted">${kb.fmtKg(it.ReorderLevelKg)}</td>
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
        }).join('') : `<tr><td colspan="${isWarehouse ? 8 : 7}"><div class="empty-state">No steel items match your filter.</div></td></tr>`;
      }

      tabBody.querySelector('#inv-item-search').addEventListener('input', (e) => {
        state.itemSearch = e.target.value;
        renderItemRows();
      });
      tabBody.querySelector('#inv-cat-filter').addEventListener('change', (e) => {
        state.itemCategoryFilter = e.target.value;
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
                        </td>
                        <td>${kb.statusBadge(b.SourceType)}</td>
                        <td class="num text-xs">${kb.fmtDateTime(b.DateRecorded)}</td>
                        <td>
                          <div class="flex justify-between text-xs num mb-1">
                            <strong>${kb.fmtKg(rem)}</strong>
                            <span class="text-muted">of ${kb.fmtKg(qty)} (${pct}%)</span>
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
        const allInStock = items.every((i) => Number(i.StockKg || 0) >= Number(i.OrderedKg || 0));
        return `
          <div class="card" style="border-left:4px solid ${allInStock ? '#0F766E' : '#D97706'};">
            <div class="card-header">
              <div>
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="card-title num">${kb.esc(ord.OrderNo)}</span>
                  <span>&mdash; ${kb.esc(ord.CustomerName)}</span>
                  <span class="badge badge-neutral">${kb.esc(ord.FulfillmentType)}</span>
                  ${allInStock
                    ? '<span class="badge badge-success">Stock Sufficient</span>'
                    : '<span class="badge badge-warning">Partial / Requires Production</span>'}
                </div>
                <div class="card-subtitle">Order Date: <span class="num">${kb.fmtDate(ord.OrderDate)}</span></div>
              </div>
              <button class="btn btn-primary btn-open-release" data-order-id="${ord.OrderID}">
                Weigh &amp; Submit Release (FIFO)
              </button>
            </div>
            <div class="card-body no-pad">
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Steel Item</th>
                      <th>Specifications</th>
                      <th class="text-right">Ordered Kg</th>
                      <th class="text-right">Available FIFO Stock</th>
                      <th>Availability</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${items.map((it) => {
                      const ok = Number(it.StockKg || 0) >= Number(it.OrderedKg || 0);
                      return `
                        <tr>
                          <td class="font-semibold">${kb.esc(it.ItemCode)} — ${kb.esc(it.ItemName)}</td>
                          <td class="text-xs text-muted">${kb.esc(formatSpecs(it))}</td>
                          <td class="num text-right font-semibold">${kb.fmtKg(it.OrderedKg)}</td>
                          <td class="num text-right">${kb.fmtKg(it.StockKg)}</td>
                          <td>${ok ? '<span class="badge badge-success">Ready</span>' : '<span class="badge badge-danger">Short Stock</span>'}</td>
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
                    <th>Batch No</th>
                    <th class="text-right">Quantity Delta (kg)</th>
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
                        <td class="font-semibold">${kb.esc(m.ItemCode || '')} ${kb.esc(m.ItemName || '')}</td>
                        <td class="num text-xs">${kb.esc(m.BatchNo || '—')}</td>
                        <td class="num text-right font-bold" style="color:${qty >= 0 ? '#0F766E' : '#DC2626'};">
                          ${qty > 0 ? '+' : ''}${kb.fmtKg(qty)}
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

    function renderActiveTab() {
      tabsEl.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === state.tab));
      if (state.tab === 'items') renderItemsTab();
      else if (state.tab === 'batches') renderBatchesTab();
      else if (state.tab === 'releases' && isWarehouse) renderReleasesTab();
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

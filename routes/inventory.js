'use strict';

const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const ALLOWED_SOURCE_TYPES = new Set(['Received', 'Produced']);
const ALLOWED_BILLING_UNITS = new Set(['Piece', 'Kg']);

function unitLabel(billingUnit) {
  return billingUnit === 'Piece' ? 'pcs' : 'kg';
}

function pick(obj, ...keys) {
  for (const k of keys) {
    if (obj && obj[k] !== undefined) return obj[k];
  }
  return undefined;
}

function cleanStr(val, maxLen) {
  if (val === undefined || val === null) return null;
  const s = String(val).trim();
  if (!s) return null;
  return maxLen ? s.slice(0, maxLen) : s;
}

function parseOptionalPositiveNum(val, fieldName, decimals = 2) {
  if (val === undefined || val === null || String(val).trim() === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) {
    const err = new Error(`${fieldName} must be greater than 0.`);
    err.statusCode = 400;
    throw err;
  }
  const factor = Math.pow(10, decimals);
  return Math.round((n + Number.EPSILON) * factor) / factor;
}

function round3(n) {
  return Math.round((Number(n) + Number.EPSILON) * 1000) / 1000;
}

function parseBool(val, defaultVal = true) {
  if (val === undefined || val === null || val === '') return defaultVal;
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  const s = String(val).trim().toLowerCase();
  if (['1', 'true', 'yes'].includes(s)) return true;
  if (['0', 'false', 'no'].includes(s)) return false;
  return defaultVal;
}

function todayIsoDate() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function firstOfMonthIsoDate() {
  const today = todayIsoDate();
  return `${today.slice(0, 8)}01`;
}

function isValidIsoDate(val) {
  if (typeof val !== 'string') return false;
  const m = val.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

function getSqlErrorNumber(err) {
  return (
    err?.number ??
    err?.originalError?.info?.number ??
    err?.precedingErrors?.[0]?.number ??
    null
  );
}

function handleError(res, err, fallbackMsg) {
  const num = getSqlErrorNumber(err);
  if (num === 2627 || num === 2601) {
    return res.status(409).json({ error: 'Duplicate code or name already exists.' });
  }
  if (num === 50020 || num === 547) {
    return res.status(400).json({ error: err.message || 'Constraint validation failed.' });
  }
  if (err.statusCode) {
    return res.status(err.statusCode).json({ error: err.message });
  }
  console.error('[routes/inventory]', err);
  return res.status(500).json({ error: fallbackMsg || 'Internal server error.' });
}

async function generateBatchNo(tx) {
  const year = todayIsoDate().slice(0, 4);
  const prefix = `B-${year}-`;
  const res = await tx.query(
    `
    SELECT ISNULL(MAX(
      CASE
        WHEN BatchNo LIKE @Prefix + N'%' THEN TRY_CAST(SUBSTRING(BatchNo, LEN(@Prefix) + 1, 10) AS INT)
        ELSE NULL
      END
    ), 0) AS MaxSeq
    FROM dbo.StockBatch WITH (UPDLOCK, HOLDLOCK)
    `,
    { Prefix: prefix }
  );
  let seq = Number(res.recordset[0]?.MaxSeq || 0) + 1;
  while (true) {
    const candidate = `${prefix}${String(seq).padStart(4, '0')}`;
    const exists = await tx.query(
      `SELECT 1 AS ExistsFlag FROM dbo.StockBatch WHERE BatchNo = @BatchNo`,
      { BatchNo: candidate }
    );
    if (!exists.recordset.length) return candidate;
    seq += 1;
  }
}

async function generateAdjustRefNo(tx) {
  const year = todayIsoDate().slice(0, 4);
  const prefix = `ADJ-${year}-`;
  const res = await tx.query(
    `
    SELECT ISNULL(MAX(
      CASE
        WHEN ReferenceNo LIKE @Prefix + N'%' THEN TRY_CAST(SUBSTRING(ReferenceNo, LEN(@Prefix) + 1, 10) AS INT)
        ELSE NULL
      END
    ), 0) AS MaxSeq
    FROM dbo.InventoryMovement WITH (UPDLOCK, HOLDLOCK)
    `,
    { Prefix: prefix }
  );
  const seq = Number(res.recordset[0]?.MaxSeq || 0) + 1;
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

// ============================================================================
// CATEGORIES
// ============================================================================

// GET /api/inventory/categories (All authenticated roles)
router.get('/categories', requireAuth, async (req, res) => {
  try {
    const result = await db.query(`
      SELECT
        c.CategoryID,
        c.CategoryName,
        COUNT(s.ItemID) AS ItemCount,
        CAST(ISNULL(SUM(s.StockQty), 0) AS DECIMAL(12,3)) AS TotalStockQty,
        CAST(ISNULL(SUM(CASE WHEN s.BillingUnit = N'Piece' THEN s.StockQty ELSE 0 END), 0) AS DECIMAL(12,3)) AS TotalStockPieces,
        CAST(ISNULL(SUM(CASE WHEN s.BillingUnit = N'Kg' THEN s.StockQty ELSE 0 END), 0) AS DECIMAL(12,3)) AS TotalStockKg
      FROM dbo.ItemCategory AS c
      LEFT JOIN dbo.SteelItem AS s ON s.CategoryID = c.CategoryID
      GROUP BY c.CategoryID, c.CategoryName
      ORDER BY c.CategoryName ASC
    `);
    return res.json({ categories: result.recordset });
  } catch (err) {
    return handleError(res, err, 'Failed to load item categories.');
  }
});

// POST /api/inventory/categories (Warehouse Staff ONLY)
router.post(
  '/categories',
  requireAuth,
  requireRole('Warehouse Staff'),
  async (req, res) => {
    try {
      const categoryName = cleanStr(pick(req.body, 'categoryName', 'CategoryName'), 50);
      if (!categoryName) {
        return res.status(400).json({ error: 'CategoryName is required.' });
      }

      const created = await db.withTransaction(async (tx) => {
        const insRes = await tx.query(
          `
          INSERT INTO dbo.ItemCategory (CategoryName)
          OUTPUT INSERTED.*
          VALUES (@CategoryName)
          `,
          { CategoryName: categoryName }
        );
        const row = insRes.recordset[0];

        await db.logAudit(
          {
            userId: req.user.userId,
            tableName: 'ItemCategory',
            recordId: row.CategoryID,
            actionType: 'Insert',
            oldValue: null,
            newValue: row,
          },
          tx
        );

        return row;
      });

      return res.status(201).json({ category: created });
    } catch (err) {
      return handleError(res, err, 'Failed to create item category.');
    }
  }
);

// PUT /api/inventory/categories/:id (Warehouse Staff ONLY)
router.put(
  '/categories/:id',
  requireAuth,
  requireRole('Warehouse Staff'),
  async (req, res) => {
    try {
      const categoryId = Number(req.params.id);
      const categoryName = cleanStr(pick(req.body, 'categoryName', 'CategoryName'), 50);
      if (!Number.isInteger(categoryId) || categoryId <= 0) {
        return res.status(400).json({ error: 'Invalid category ID.' });
      }
      if (!categoryName) {
        return res.status(400).json({ error: 'CategoryName is required.' });
      }

      const updated = await db.withTransaction(async (tx) => {
        const oldRes = await tx.query(
          `SELECT * FROM dbo.ItemCategory WHERE CategoryID = @CategoryID`,
          { CategoryID: categoryId }
        );
        if (!oldRes.recordset.length) {
          const err = new Error('Item category not found.');
          err.statusCode = 404;
          throw err;
        }
        const oldRow = oldRes.recordset[0];

        const updRes = await tx.query(
          `
          UPDATE dbo.ItemCategory
          SET CategoryName = @CategoryName
          OUTPUT INSERTED.*
          WHERE CategoryID = @CategoryID
          `,
          { CategoryID: categoryId, CategoryName: categoryName }
        );
        const newRow = updRes.recordset[0];

        await db.logAudit(
          {
            userId: req.user.userId,
            tableName: 'ItemCategory',
            recordId: categoryId,
            actionType: 'Update',
            oldValue: oldRow,
            newValue: newRow,
          },
          tx
        );

        return newRow;
      });

      return res.json({ category: updated });
    } catch (err) {
      return handleError(res, err, 'Failed to update item category.');
    }
  }
);

// ============================================================================
// STEEL ITEMS
// ============================================================================

// GET /api/inventory/items (All authenticated roles)
router.get('/items', requireAuth, async (req, res) => {
  try {
    const q = cleanStr(req.query.q, 100);
    const categoryId = req.query.categoryId ? Number(req.query.categoryId) : null;
    const billingUnitRaw = cleanStr(req.query.billingUnit, 10);
    const billingUnit =
      billingUnitRaw && ALLOWED_BILLING_UNITS.has(billingUnitRaw) ? billingUnitRaw : null;
    const activeParam = String(req.query.active ?? 'all').trim().toLowerCase();
    const lowStockOnly = req.query.lowStock === '1' || req.query.lowStock === 'true';

    let activeFilter = null;
    if (activeParam === '1' || activeParam === 'true') activeFilter = 1;
    else if (activeParam === '0' || activeParam === 'false') activeFilter = 0;

    const result = await db.query(
      `
      WITH BatchStats AS (
        SELECT
          ItemID,
          COUNT(CASE WHEN RemainingKg > 0 THEN 1 END) AS ActiveBatchCount,
          MIN(CASE WHEN RemainingKg > 0 THEN DateRecorded END) AS OldestBatchDate
        FROM dbo.StockBatch
        GROUP BY ItemID
      )
      SELECT
        s.ItemID,
        s.CategoryID,
        c.CategoryName,
        s.ItemCode,
        s.ItemName,
        s.BillingUnit,
        s.NominalSize,
        s.ScheduleGauge,
        s.EndType,
        s.LengthM,
        s.StandardWeightKg,
        s.StockQty,
        s.ReorderLevel,
        s.IsActive,
        CASE WHEN s.IsActive = 1 AND s.StockQty <= s.ReorderLevel THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS IsLowStock,
        cp.PriceID,
        cp.UnitPrice,
        cp.EffectiveDate AS PriceEffectiveDate,
        ISNULL(bs.ActiveBatchCount, 0) AS ActiveBatchCount,
        bs.OldestBatchDate
      FROM dbo.SteelItem AS s
      INNER JOIN dbo.ItemCategory AS c ON c.CategoryID = s.CategoryID
      LEFT JOIN dbo.vw_CurrentPriceList AS cp ON cp.ItemID = s.ItemID
      LEFT JOIN BatchStats AS bs ON bs.ItemID = s.ItemID
      WHERE (@CategoryID IS NULL OR s.CategoryID = @CategoryID)
        AND (@BillingUnit IS NULL OR s.BillingUnit = @BillingUnit)
        AND (@ActiveFilter IS NULL OR s.IsActive = @ActiveFilter)
        AND (@LowStockOnly = 0 OR (s.IsActive = 1 AND s.StockQty <= s.ReorderLevel))
        AND (
          @Query IS NULL
          OR s.ItemCode LIKE N'%' + @Query + N'%'
          OR s.ItemName LIKE N'%' + @Query + N'%'
          OR c.CategoryName LIKE N'%' + @Query + N'%'
          OR s.NominalSize LIKE N'%' + @Query + N'%'
          OR s.ScheduleGauge LIKE N'%' + @Query + N'%'
        )
      ORDER BY s.IsActive DESC, c.CategoryName ASC, s.ItemCode ASC
      `,
      {
        CategoryID: Number.isInteger(categoryId) && categoryId > 0 ? categoryId : null,
        BillingUnit: billingUnit,
        ActiveFilter: activeFilter,
        LowStockOnly: lowStockOnly ? 1 : 0,
        Query: q,
      }
    );

    const items = result.recordset;
    const summary = {
      totalItems: items.length,
      activeItems: items.filter((i) => i.IsActive).length,
      pieceItems: items.filter((i) => i.BillingUnit === 'Piece').length,
      kgItems: items.filter((i) => i.BillingUnit === 'Kg').length,
      lowStockCount: items.filter((i) => i.IsLowStock).length,
      totalStockPieces: round3(
        items.filter((i) => i.BillingUnit === 'Piece').reduce((s, i) => s + Number(i.StockQty || 0), 0)
      ),
      totalStockKg: round3(
        items.filter((i) => i.BillingUnit === 'Kg').reduce((s, i) => s + Number(i.StockQty || 0), 0)
      ),
      totalStockQty: round3(items.reduce((s, i) => s + Number(i.StockQty || 0), 0)),
      totalActiveBatches: items.reduce((s, i) => s + Number(i.ActiveBatchCount || 0), 0),
    };

    return res.json({ items, summary });
  } catch (err) {
    return handleError(res, err, 'Failed to load steel items.');
  }
});

// POST /api/inventory/items (Warehouse Staff ONLY — REQ052)
router.post(
  '/items',
  requireAuth,
  requireRole('Warehouse Staff'),
  async (req, res) => {
    try {
      const categoryId = Number(pick(req.body, 'categoryId', 'CategoryID'));
      const itemCode = cleanStr(pick(req.body, 'itemCode', 'ItemCode'), 30);
      const itemName = cleanStr(pick(req.body, 'itemName', 'ItemName'), 150);
      const rawBillingUnit = cleanStr(pick(req.body, 'billingUnit', 'BillingUnit'), 10);
      const billingUnit = rawBillingUnit || 'Piece';
      const nominalSize = cleanStr(pick(req.body, 'nominalSize', 'NominalSize'), 20);
      const scheduleGauge = cleanStr(pick(req.body, 'scheduleGauge', 'ScheduleGauge'), 30);
      const endType = cleanStr(pick(req.body, 'endType', 'EndType'), 25);
      const lengthM = parseOptionalPositiveNum(pick(req.body, 'lengthM', 'LengthM'), 'LengthM', 2);
      const standardWeightKg = parseOptionalPositiveNum(
        pick(req.body, 'standardWeightKg', 'StandardWeightKg'),
        'StandardWeightKg',
        3
      );
      const rawReorder = pick(req.body, 'reorderLevel', 'ReorderLevel', 'reorderLevelKg', 'ReorderLevelKg');
      const reorderLevel =
        rawReorder === undefined || rawReorder === null || String(rawReorder).trim() === ''
          ? 0
          : round3(Number(rawReorder));

      if (!Number.isInteger(categoryId) || categoryId <= 0) {
        return res.status(400).json({ error: 'Valid categoryId is required.' });
      }
      if (!itemCode) {
        return res.status(400).json({ error: 'ItemCode is required.' });
      }
      if (!itemName) {
        return res.status(400).json({ error: 'ItemName is required.' });
      }
      if (!ALLOWED_BILLING_UNITS.has(billingUnit)) {
        return res.status(400).json({ error: 'BillingUnit must be Piece or Kg.' });
      }
      if (!Number.isFinite(reorderLevel) || reorderLevel < 0) {
        return res.status(400).json({ error: 'ReorderLevel must be >= 0.' });
      }

      const created = await db.withTransaction(async (tx) => {
        const catRes = await tx.query(
          `SELECT CategoryID, CategoryName FROM dbo.ItemCategory WHERE CategoryID = @CategoryID`,
          { CategoryID: categoryId }
        );
        if (!catRes.recordset.length) {
          const err = new Error('Selected category not found.');
          err.statusCode = 404;
          throw err;
        }

        const insRes = await tx.query(
          `
          INSERT INTO dbo.SteelItem (
            CategoryID, ItemCode, ItemName, BillingUnit,
            NominalSize, ScheduleGauge, EndType, LengthM, StandardWeightKg,
            StockQty, ReorderLevel, IsActive
          )
          OUTPUT INSERTED.*
          VALUES (
            @CategoryID, @ItemCode, @ItemName, @BillingUnit,
            @NominalSize, @ScheduleGauge, @EndType,
            CAST(@LengthM AS DECIMAL(6,2)),
            CAST(@StandardWeightKg AS DECIMAL(10,3)),
            CAST(0.000 AS DECIMAL(12,3)),
            CAST(@ReorderLevel AS DECIMAL(12,3)),
            1
          )
          `,
          {
            CategoryID: categoryId,
            ItemCode: itemCode,
            ItemName: itemName,
            BillingUnit: billingUnit,
            NominalSize: nominalSize,
            ScheduleGauge: scheduleGauge,
            EndType: endType,
            LengthM: lengthM,
            StandardWeightKg: standardWeightKg,
            ReorderLevel: reorderLevel,
          }
        );
        const item = insRes.recordset[0];

        await db.logAudit(
          {
            userId: req.user.userId,
            tableName: 'SteelItem',
            recordId: item.ItemID,
            actionType: 'Insert',
            oldValue: null,
            newValue: item,
          },
          tx
        );

        return { ...item, CategoryName: catRes.recordset[0].CategoryName };
      });

      return res.status(201).json({ item: created });
    } catch (err) {
      return handleError(res, err, 'Failed to create steel item.');
    }
  }
);

// PUT /api/inventory/items/:id (Warehouse Staff ONLY — REQ052; StockQty is NEVER direct-edited!)
router.put(
  '/items/:id',
  requireAuth,
  requireRole('Warehouse Staff'),
  async (req, res) => {
    try {
      const itemId = Number(req.params.id);
      if (!Number.isInteger(itemId) || itemId <= 0) {
        return res.status(400).json({ error: 'Invalid item ID.' });
      }

      const categoryId = Number(pick(req.body, 'categoryId', 'CategoryID'));
      const itemCode = cleanStr(pick(req.body, 'itemCode', 'ItemCode'), 30);
      const itemName = cleanStr(pick(req.body, 'itemName', 'ItemName'), 150);
      const rawBillingUnit = cleanStr(pick(req.body, 'billingUnit', 'BillingUnit'), 10);
      const nominalSize = cleanStr(pick(req.body, 'nominalSize', 'NominalSize'), 20);
      const scheduleGauge = cleanStr(pick(req.body, 'scheduleGauge', 'ScheduleGauge'), 30);
      const endType = cleanStr(pick(req.body, 'endType', 'EndType'), 25);
      const lengthM = parseOptionalPositiveNum(pick(req.body, 'lengthM', 'LengthM'), 'LengthM', 2);
      const standardWeightKg = parseOptionalPositiveNum(
        pick(req.body, 'standardWeightKg', 'StandardWeightKg'),
        'StandardWeightKg',
        3
      );
      const rawReorder = pick(req.body, 'reorderLevel', 'ReorderLevel', 'reorderLevelKg', 'ReorderLevelKg');
      const reorderLevel =
        rawReorder === undefined || rawReorder === null || String(rawReorder).trim() === ''
          ? 0
          : round3(Number(rawReorder));
      const rawActive = pick(req.body, 'isActive', 'IsActive');

      if (!Number.isInteger(categoryId) || categoryId <= 0) {
        return res.status(400).json({ error: 'Valid categoryId is required.' });
      }
      if (!itemCode) {
        return res.status(400).json({ error: 'ItemCode is required.' });
      }
      if (!itemName) {
        return res.status(400).json({ error: 'ItemName is required.' });
      }
      if (rawBillingUnit && !ALLOWED_BILLING_UNITS.has(rawBillingUnit)) {
        return res.status(400).json({ error: 'BillingUnit must be Piece or Kg.' });
      }
      if (!Number.isFinite(reorderLevel) || reorderLevel < 0) {
        return res.status(400).json({ error: 'ReorderLevel must be >= 0.' });
      }

      const updated = await db.withTransaction(async (tx) => {
        const oldRes = await tx.query(
          `SELECT * FROM dbo.SteelItem WHERE ItemID = @ItemID`,
          { ItemID: itemId }
        );
        if (!oldRes.recordset.length) {
          const err = new Error('Steel item not found.');
          err.statusCode = 404;
          throw err;
        }
        const oldRow = oldRes.recordset[0];

        const catRes = await tx.query(
          `SELECT CategoryID, CategoryName FROM dbo.ItemCategory WHERE CategoryID = @CategoryID`,
          { CategoryID: categoryId }
        );
        if (!catRes.recordset.length) {
          const err = new Error('Selected category not found.');
          err.statusCode = 404;
          throw err;
        }

        const nextBillingUnit = rawBillingUnit || oldRow.BillingUnit;
        const nextActive =
          rawActive === undefined ? (oldRow.IsActive ? 1 : 0) : (parseBool(rawActive, true) ? 1 : 0);

        const updRes = await tx.query(
          `
          UPDATE dbo.SteelItem
          SET
            CategoryID = @CategoryID,
            ItemCode = @ItemCode,
            ItemName = @ItemName,
            BillingUnit = @BillingUnit,
            NominalSize = @NominalSize,
            ScheduleGauge = @ScheduleGauge,
            EndType = @EndType,
            LengthM = CAST(@LengthM AS DECIMAL(6,2)),
            StandardWeightKg = CAST(@StandardWeightKg AS DECIMAL(10,3)),
            ReorderLevel = CAST(@ReorderLevel AS DECIMAL(12,3)),
            IsActive = @IsActive
          OUTPUT INSERTED.*
          WHERE ItemID = @ItemID
          `,
          {
            ItemID: itemId,
            CategoryID: categoryId,
            ItemCode: itemCode,
            ItemName: itemName,
            BillingUnit: nextBillingUnit,
            NominalSize: nominalSize,
            ScheduleGauge: scheduleGauge,
            EndType: endType,
            LengthM: lengthM,
            StandardWeightKg: standardWeightKg,
            ReorderLevel: reorderLevel,
            IsActive: nextActive,
          }
        );
        const newRow = updRes.recordset[0];

        await db.logAudit(
          {
            userId: req.user.userId,
            tableName: 'SteelItem',
            recordId: itemId,
            actionType: 'Update',
            oldValue: oldRow,
            newValue: newRow,
          },
          tx
        );

        return { ...newRow, CategoryName: catRes.recordset[0].CategoryName };
      });

      return res.json({ item: updated });
    } catch (err) {
      return handleError(res, err, 'Failed to update steel item.');
    }
  }
);

// ============================================================================
// FIFO STOCK BATCHES, STOCK-IN, ADJUSTMENTS & LEDGER
// ============================================================================

// GET /api/inventory/batches (All authenticated roles — FIFO DateRecorded ASC)
router.get('/batches', requireAuth, async (req, res) => {
  try {
    const itemId = req.query.itemId ? Number(req.query.itemId) : null;
    const activeOnly = req.query.activeOnly === '1' || req.query.activeOnly === 'true';

    const result = await db.query(
      `
      SELECT
        b.BatchID,
        b.ItemID,
        s.ItemCode,
        s.ItemName,
        s.BillingUnit,
        s.NominalSize,
        s.ScheduleGauge,
        c.CategoryName,
        b.BatchNo,
        b.SourceType,
        b.QuantityKg,
        b.RemainingKg,
        CAST(b.QuantityKg - b.RemainingKg AS DECIMAL(12,3)) AS ConsumedKg,
        CASE WHEN b.RemainingKg > 0 THEN N'Active' ELSE N'Depleted' END AS BatchStatus,
        b.DateRecorded
      FROM dbo.StockBatch AS b
      INNER JOIN dbo.SteelItem AS s ON s.ItemID = b.ItemID
      INNER JOIN dbo.ItemCategory AS c ON c.CategoryID = s.CategoryID
      WHERE (@ItemID IS NULL OR b.ItemID = @ItemID)
        AND (@ActiveOnly = 0 OR b.RemainingKg > 0)
      ORDER BY b.DateRecorded ASC, b.BatchID ASC
      `,
      {
        ItemID: Number.isInteger(itemId) && itemId > 0 ? itemId : null,
        ActiveOnly: activeOnly ? 1 : 0,
      }
    );

    return res.json({ batches: result.recordset });
  } catch (err) {
    return handleError(res, err, 'Failed to load FIFO stock batches.');
  }
});

// POST /api/inventory/stock-in (Warehouse Staff ONLY — REQ053–REQ055)
router.post(
  '/stock-in',
  requireAuth,
  requireRole('Warehouse Staff'),
  async (req, res) => {
    try {
      const itemId = Number(pick(req.body, 'itemId', 'ItemID'));
      const sourceType = cleanStr(pick(req.body, 'sourceType', 'SourceType'), 10);
      const quantity = round3(
        Number(pick(req.body, 'quantity', 'Quantity', 'quantityQty', 'quantityKg', 'QuantityKg'))
      );
      const referenceNo = cleanStr(pick(req.body, 'referenceNo', 'ReferenceNo'), 30);
      const reason = cleanStr(pick(req.body, 'reason', 'Reason'), 255);

      if (!Number.isInteger(itemId) || itemId <= 0) {
        return res.status(400).json({ error: 'Valid itemId is required.' });
      }
      if (!ALLOWED_SOURCE_TYPES.has(sourceType)) {
        return res.status(400).json({ error: 'SourceType must be Received or Produced.' });
      }
      if (!Number.isFinite(quantity) || quantity <= 0) {
        return res.status(400).json({ error: 'Quantity must be greater than 0.' });
      }

      const movementType = sourceType === 'Received' ? 'Receive' : 'Produce';

      const result = await db.withTransaction(async (tx) => {
        const itemRes = await tx.query(
          `SELECT ItemID, ItemCode, ItemName, BillingUnit, StockQty, ReorderLevel, IsActive FROM dbo.SteelItem WITH (UPDLOCK, ROWLOCK) WHERE ItemID = @ItemID`,
          { ItemID: itemId }
        );
        if (!itemRes.recordset.length) {
          const err = new Error('Steel item not found.');
          err.statusCode = 404;
          throw err;
        }
        const item = itemRes.recordset[0];
        if (!item.IsActive) {
          const err = new Error(`Steel item ${item.ItemCode} is inactive.`);
          err.statusCode = 400;
          throw err;
        }
        if (item.BillingUnit === 'Piece' && Math.abs(quantity - Math.round(quantity)) > 0.0001) {
          const err = new Error(
            `${item.ItemCode} (${item.ItemName}) is billed per Piece and requires a whole-number stock-in quantity.`
          );
          err.statusCode = 400;
          throw err;
        }

        const batchNo = await generateBatchNo(tx);

        const batchInsert = await tx.query(
          `
          INSERT INTO dbo.StockBatch (ItemID, BatchNo, SourceType, QuantityKg, RemainingKg)
          OUTPUT INSERTED.*
          VALUES (
            @ItemID, @BatchNo, @SourceType,
            CAST(@Quantity AS DECIMAL(12,3)),
            CAST(@Quantity AS DECIMAL(12,3))
          )
          `,
          {
            ItemID: itemId,
            BatchNo: batchNo,
            SourceType: sourceType,
            Quantity: quantity,
          }
        );
        const batch = batchInsert.recordset[0];

        // Trigger trg_InventoryMovement_UpdateStock updates SteelItem.StockQty atomically!
        const movInsert = await tx.query(
          `
          INSERT INTO dbo.InventoryMovement (
            ItemID, BatchID, MovementType, QuantityKg, Reason, ReferenceNo, MovedBy
          )
          VALUES (
            @ItemID, @BatchID, @MovementType,
            CAST(@Quantity AS DECIMAL(12,3)),
            @Reason,
            @ReferenceNo,
            @MovedBy
          );
          SELECT * FROM dbo.InventoryMovement WHERE MovementID = SCOPE_IDENTITY();
          `,
          {
            ItemID: itemId,
            BatchID: batch.BatchID,
            MovementType: movementType,
            Quantity: quantity,
            Reason: reason,
            ReferenceNo: referenceNo || batchNo,
            MovedBy: req.user.userId,
          }
        );
        const movement = movInsert.recordset[0];

        const updatedItemRes = await tx.query(
          `SELECT StockQty, ReorderLevel FROM dbo.SteelItem WHERE ItemID = @ItemID`,
          { ItemID: itemId }
        );
        const updatedStockQty = Number(updatedItemRes.recordset[0]?.StockQty || 0);

        // If stock is now safely above reorder level, clear unread LowStock alerts for this item
        if (updatedStockQty > Number(item.ReorderLevel)) {
          await tx.query(
            `
            UPDATE dbo.[Notification]
            SET IsRead = 1
            WHERE NotificationType = N'LowStock'
              AND ItemID = @ItemID
              AND IsRead = 0
            `,
            { ItemID: itemId }
          );
        }

        await db.logAudit(
          {
            userId: req.user.userId,
            tableName: 'StockBatch',
            recordId: batch.BatchID,
            actionType: 'Insert',
            oldValue: { ItemCode: item.ItemCode, BillingUnit: item.BillingUnit, StockQty: Number(item.StockQty) },
            newValue: {
              BatchID: batch.BatchID,
              BatchNo: batch.BatchNo,
              ItemCode: item.ItemCode,
              BillingUnit: item.BillingUnit,
              SourceType: sourceType,
              MovementType: movementType,
              Quantity: quantity,
              ReferenceNo: referenceNo || batchNo,
              NewStockQty: updatedStockQty,
            },
          },
          tx
        );

        return {
          batch: { ...batch, ItemCode: item.ItemCode, ItemName: item.ItemName, BillingUnit: item.BillingUnit },
          movement,
          billingUnit: item.BillingUnit,
          updatedStockQty,
          updatedStockKg: updatedStockQty,
        };
      });

      return res.status(201).json(result);
    } catch (err) {
      return handleError(res, err, 'Failed to record stock-in batch.');
    }
  }
);

// POST /api/inventory/adjust (Warehouse Staff ONLY — REQ060, REQ091)
router.post(
  '/adjust',
  requireAuth,
  requireRole('Warehouse Staff'),
  async (req, res) => {
    try {
      const itemId = Number(pick(req.body, 'itemId', 'ItemID'));
      const rawBatchId = pick(req.body, 'batchId', 'BatchID');
      const batchId =
        rawBatchId === undefined || rawBatchId === null || String(rawBatchId).trim() === ''
          ? null
          : Number(rawBatchId);
      const quantity = round3(
        Number(pick(req.body, 'quantity', 'Quantity', 'quantityQty', 'quantityKg', 'QuantityKg'))
      );
      const reason = cleanStr(pick(req.body, 'reason', 'Reason'), 255);
      const referenceNo = cleanStr(pick(req.body, 'referenceNo', 'ReferenceNo'), 30);
      const rawScrapItemId = pick(
        req.body,
        'reclassifyToScrapItemId',
        'scrapItemId',
        'ScrapItemID'
      );
      const reclassifyToScrapItemId =
        rawScrapItemId === undefined || rawScrapItemId === null || String(rawScrapItemId).trim() === ''
          ? null
          : Number(rawScrapItemId);
      const rawScrapWeightKg = pick(
        req.body,
        'scrapWeightKg',
        'reclassifyScrapWeightKg',
        'ScrapWeightKg'
      );
      const scrapWeightKg =
        rawScrapWeightKg === undefined || rawScrapWeightKg === null || String(rawScrapWeightKg).trim() === ''
          ? null
          : round3(Number(rawScrapWeightKg));

      if (!Number.isInteger(itemId) || itemId <= 0) {
        return res.status(400).json({ error: 'Valid itemId is required.' });
      }
      if (batchId !== null && (!Number.isInteger(batchId) || batchId <= 0)) {
        return res.status(400).json({ error: 'Invalid batchId.' });
      }
      if (!Number.isFinite(quantity) || quantity === 0) {
        return res.status(400).json({ error: 'Quantity must be a non-zero number.' });
      }
      if (!reason) {
        return res.status(400).json({ error: 'A mandatory Reason is required for stock adjustments.' });
      }
      if (reclassifyToScrapItemId !== null) {
        if (!Number.isInteger(reclassifyToScrapItemId) || reclassifyToScrapItemId <= 0) {
          return res.status(400).json({ error: 'Valid scrap steel item is required for reclassification.' });
        }
        if (quantity >= 0) {
          return res.status(400).json({ error: 'Scrap reclassification applies only to negative (stock-out) pipe adjustments.' });
        }
        if (!Number.isFinite(scrapWeightKg) || scrapWeightKg <= 0) {
          return res.status(400).json({ error: 'Weighed scrap weight (kg) must be greater than 0.' });
        }
      }

      const result = await db.withTransaction(async (tx) => {
        const itemRes = await tx.query(
          `SELECT ItemID, ItemCode, ItemName, BillingUnit, StandardWeightKg, StockQty, ReorderLevel FROM dbo.SteelItem WITH (UPDLOCK, ROWLOCK) WHERE ItemID = @ItemID`,
          { ItemID: itemId }
        );
        if (!itemRes.recordset.length) {
          const err = new Error('Steel item not found.');
          err.statusCode = 404;
          throw err;
        }
        const item = itemRes.recordset[0];
        if (item.BillingUnit === 'Piece' && Math.abs(quantity - Math.round(quantity)) > 0.0001) {
          const err = new Error(
            `${item.ItemCode} (${item.ItemName}) is billed per Piece and requires a whole-number adjustment quantity.`
          );
          err.statusCode = 400;
          throw err;
        }
        const unit = unitLabel(item.BillingUnit);
        const movements = [];

        let scrapTargetItem = null;
        if (reclassifyToScrapItemId !== null) {
          if (item.BillingUnit !== 'Piece') {
            const err = new Error('Only Piece-billed finished steel pipes can be reclassified into Scrap Steel (Kg).');
            err.statusCode = 400;
            throw err;
          }
          const scrapRes = await tx.query(
            `SELECT ItemID, ItemCode, ItemName, BillingUnit, StockQty, ReorderLevel, IsActive FROM dbo.SteelItem WITH (UPDLOCK, ROWLOCK) WHERE ItemID = @ScrapItemID`,
            { ScrapItemID: reclassifyToScrapItemId }
          );
          if (!scrapRes.recordset.length) {
            const err = new Error('Target Scrap Steel item not found.');
            err.statusCode = 404;
            throw err;
          }
          scrapTargetItem = scrapRes.recordset[0];
          if (!scrapTargetItem.IsActive || scrapTargetItem.BillingUnit !== 'Kg') {
            const err = new Error('Target Scrap Steel item must be an active Kg-billed scrap SKU.');
            err.statusCode = 400;
            throw err;
          }
        }

        const effectiveRefNo =
          referenceNo || (scrapTargetItem ? await generateAdjustRefNo(tx) : null);
        const pipeReason = scrapTargetItem
          ? cleanStr(
              `${reason} (${round3(-quantity)} pcs -> ${scrapWeightKg.toFixed(3)} kg ${scrapTargetItem.ItemCode})`,
              255
            )
          : reason;

        if (quantity < 0) {
          const absQty = round3(-quantity);

          if (batchId !== null) {
            const bRes = await tx.query(
              `SELECT * FROM dbo.StockBatch WITH (UPDLOCK, ROWLOCK) WHERE BatchID = @BatchID`,
              { BatchID: batchId }
            );
            if (!bRes.recordset.length) {
              const err = new Error('Selected stock batch not found.');
              err.statusCode = 404;
              throw err;
            }
            const b = bRes.recordset[0];
            if (Number(b.ItemID) !== itemId) {
              const err = new Error('Selected stock batch does not belong to this steel item.');
              err.statusCode = 400;
              throw err;
            }
            if (Number(b.RemainingKg) + 0.0001 < absQty) {
              const err = new Error(
                `Insufficient remaining quantity in batch ${b.BatchNo} (Available: ${Number(b.RemainingKg).toFixed(item.BillingUnit === 'Piece' ? 0 : 3)} ${unit}).`
              );
              err.statusCode = 400;
              throw err;
            }

            await tx.query(
              `UPDATE dbo.StockBatch SET RemainingKg = RemainingKg - CAST(@AbsQty AS DECIMAL(12,3)) WHERE BatchID = @BatchID`,
              { AbsQty: absQty, BatchID: batchId }
            );

            const mRes = await tx.query(
              `
              INSERT INTO dbo.InventoryMovement (
                ItemID, BatchID, MovementType, QuantityKg, Reason, ReferenceNo, MovedBy
              )
              VALUES (
                @ItemID, @BatchID, N'Adjust', CAST(@Qty AS DECIMAL(12,3)), @Reason, @ReferenceNo, @MovedBy
              );
              SELECT * FROM dbo.InventoryMovement WHERE MovementID = SCOPE_IDENTITY();
              `,
              {
                ItemID: itemId,
                BatchID: batchId,
                Qty: -absQty,
                Reason: pipeReason,
                ReferenceNo: effectiveRefNo || b.BatchNo,
                MovedBy: req.user.userId,
              }
            );
            movements.push(mRes.recordset[0]);
          } else {
            // Deduct across oldest active FIFO batches to keep StockQty == SUM(RemainingKg)
            const activeRes = await tx.query(
              `
              SELECT BatchID, BatchNo, RemainingKg
              FROM dbo.StockBatch WITH (UPDLOCK, ROWLOCK)
              WHERE ItemID = @ItemID AND RemainingKg > 0
              ORDER BY DateRecorded ASC, BatchID ASC
              `,
              { ItemID: itemId }
            );
            const activeBatches = activeRes.recordset;
            const totalAvail = round3(
              activeBatches.reduce((s, b) => s + Number(b.RemainingKg || 0), 0)
            );
            if (totalAvail + 0.0001 < absQty) {
              const err = new Error(
                `Adjustment rejected: only ${totalAvail.toFixed(item.BillingUnit === 'Piece' ? 0 : 3)} ${unit} available across active batches for ${item.ItemCode}.`
              );
              err.statusCode = 400;
              throw err;
            }

            let left = absQty;
            for (const b of activeBatches) {
              if (left <= 0) break;
              const avail = Number(b.RemainingKg);
              const deduct = round3(Math.min(avail, left));
              await tx.query(
                `UPDATE dbo.StockBatch SET RemainingKg = RemainingKg - CAST(@Deduct AS DECIMAL(12,3)) WHERE BatchID = @BatchID`,
                { Deduct: deduct, BatchID: b.BatchID }
              );
              const mRes = await tx.query(
                `
                INSERT INTO dbo.InventoryMovement (
                  ItemID, BatchID, MovementType, QuantityKg, Reason, ReferenceNo, MovedBy
                )
                VALUES (
                  @ItemID, @BatchID, N'Adjust', CAST(@Qty AS DECIMAL(12,3)), @Reason, @ReferenceNo, @MovedBy
                );
                SELECT * FROM dbo.InventoryMovement WHERE MovementID = SCOPE_IDENTITY();
                `,
                {
                  ItemID: itemId,
                  BatchID: b.BatchID,
                  Qty: -deduct,
                  Reason: pipeReason,
                  ReferenceNo: effectiveRefNo || b.BatchNo,
                  MovedBy: req.user.userId,
                }
              );
              movements.push(mRes.recordset[0]);
              left = round3(left - deduct);
            }
          }
        } else {
          // Positive adjustment (+quantity): keep RemainingKg <= QuantityKg and StockQty == SUM(RemainingKg)
          let targetBatchId = batchId;
          let targetBatchNo = null;

          if (targetBatchId !== null) {
            const bRes = await tx.query(
              `SELECT * FROM dbo.StockBatch WITH (UPDLOCK, ROWLOCK) WHERE BatchID = @BatchID`,
              { BatchID: targetBatchId }
            );
            if (!bRes.recordset.length) {
              const err = new Error('Selected stock batch not found.');
              err.statusCode = 404;
              throw err;
            }
            const b = bRes.recordset[0];
            if (Number(b.ItemID) !== itemId) {
              const err = new Error('Selected stock batch does not belong to this steel item.');
              err.statusCode = 400;
              throw err;
            }
            targetBatchNo = b.BatchNo;

            const newRemaining = round3(Number(b.RemainingKg) + quantity);
            const newQuantity = Math.max(Number(b.QuantityKg), newRemaining);

            await tx.query(
              `
              UPDATE dbo.StockBatch
              SET
                QuantityKg = CAST(@NewQty AS DECIMAL(12,3)),
                RemainingKg = CAST(@NewRem AS DECIMAL(12,3))
              WHERE BatchID = @BatchID
              `,
              {
                BatchID: targetBatchId,
                NewQty: newQuantity,
                NewRem: newRemaining,
              }
            );
          } else {
            // Create a new adjustment batch so FIFO chronology & RemainingKg <= QuantityKg remain pristine
            targetBatchNo = await generateBatchNo(tx);
            const bIns = await tx.query(
              `
              INSERT INTO dbo.StockBatch (ItemID, BatchNo, SourceType, QuantityKg, RemainingKg)
              OUTPUT INSERTED.*
              VALUES (
                @ItemID, @BatchNo, N'Received',
                CAST(@Qty AS DECIMAL(12,3)),
                CAST(@Qty AS DECIMAL(12,3))
              )
              `,
              {
                ItemID: itemId,
                BatchNo: targetBatchNo,
                Qty: quantity,
              }
            );
            targetBatchId = bIns.recordset[0].BatchID;
          }

          const mRes = await tx.query(
            `
            INSERT INTO dbo.InventoryMovement (
              ItemID, BatchID, MovementType, QuantityKg, Reason, ReferenceNo, MovedBy
            )
            VALUES (
              @ItemID, @BatchID, N'Adjust', CAST(@Qty AS DECIMAL(12,3)), @Reason, @ReferenceNo, @MovedBy
            );
            SELECT * FROM dbo.InventoryMovement WHERE MovementID = SCOPE_IDENTITY();
            `,
            {
              ItemID: itemId,
              BatchID: targetBatchId,
              Qty: quantity,
              Reason: reason,
              ReferenceNo: referenceNo || targetBatchNo,
              MovedBy: req.user.userId,
            }
          );
          movements.push(mRes.recordset[0]);
        }

        let scrapReclassification = null;
        if (scrapTargetItem && scrapWeightKg > 0) {
          const scrapBatchNo = await generateBatchNo(tx);
          const scrapBatchIns = await tx.query(
            `
            INSERT INTO dbo.StockBatch (ItemID, BatchNo, SourceType, QuantityKg, RemainingKg)
            OUTPUT INSERTED.*
            VALUES (
              @ScrapItemID, @BatchNo, N'Produced',
              CAST(@ScrapWeightKg AS DECIMAL(12,3)),
              CAST(@ScrapWeightKg AS DECIMAL(12,3))
            )
            `,
            {
              ScrapItemID: scrapTargetItem.ItemID,
              BatchNo: scrapBatchNo,
              ScrapWeightKg: scrapWeightKg,
            }
          );
          const scrapBatch = scrapBatchIns.recordset[0];
          const scrapReason = cleanStr(
            `Reclassified from ${item.ItemCode} (${round3(-quantity)} pcs) — ${reason}`,
            255
          );
          const scrapMovRes = await tx.query(
            `
            INSERT INTO dbo.InventoryMovement (
              ItemID, BatchID, MovementType, QuantityKg, Reason, ReferenceNo, MovedBy
            )
            VALUES (
              @ScrapItemID, @BatchID, N'Adjust', CAST(@Qty AS DECIMAL(12,3)), @Reason, @ReferenceNo, @MovedBy
            );
            SELECT * FROM dbo.InventoryMovement WHERE MovementID = SCOPE_IDENTITY();
            `,
            {
              ScrapItemID: scrapTargetItem.ItemID,
              BatchID: scrapBatch.BatchID,
              Qty: scrapWeightKg,
              Reason: scrapReason,
              ReferenceNo: effectiveRefNo || scrapBatchNo,
              MovedBy: req.user.userId,
            }
          );
          const scrapMovement = scrapMovRes.recordset[0];

          const scrapUpdRes = await tx.query(
            `SELECT StockQty, ReorderLevel FROM dbo.SteelItem WHERE ItemID = @ScrapItemID`,
            { ScrapItemID: scrapTargetItem.ItemID }
          );
          const scrapUpdatedStockQty = Number(scrapUpdRes.recordset[0]?.StockQty || 0);
          if (scrapUpdatedStockQty > Number(scrapTargetItem.ReorderLevel)) {
            await tx.query(
              `
              UPDATE dbo.[Notification]
              SET IsRead = 1
              WHERE NotificationType = N'LowStock'
                AND ItemID = @ScrapItemID
                AND IsRead = 0
              `,
              { ScrapItemID: scrapTargetItem.ItemID }
            );
          }

          await db.logAudit(
            {
              userId: req.user.userId,
              tableName: 'StockBatch',
              recordId: scrapBatch.BatchID,
              actionType: 'Insert',
              oldValue: {
                ItemCode: scrapTargetItem.ItemCode,
                BillingUnit: scrapTargetItem.BillingUnit,
                StockQty: Number(scrapTargetItem.StockQty),
              },
              newValue: {
                BatchID: scrapBatch.BatchID,
                BatchNo: scrapBatch.BatchNo,
                ItemCode: scrapTargetItem.ItemCode,
                BillingUnit: 'Kg',
                SourceType: 'Produced',
                MovementType: 'Adjust',
                QuantityKg: scrapWeightKg,
                ReclassifiedFromItem: item.ItemCode,
                ReclassifiedPieces: round3(-quantity),
                ReferenceNo: effectiveRefNo || scrapBatchNo,
                Reason: scrapReason,
                NewStockQty: scrapUpdatedStockQty,
              },
            },
            tx
          );

          scrapReclassification = {
            batch: {
              ...scrapBatch,
              ItemCode: scrapTargetItem.ItemCode,
              ItemName: scrapTargetItem.ItemName,
              BillingUnit: 'Kg',
            },
            movement: scrapMovement,
            itemId: scrapTargetItem.ItemID,
            itemCode: scrapTargetItem.ItemCode,
            itemName: scrapTargetItem.ItemName,
            weightKg: scrapWeightKg,
            updatedStockQty: scrapUpdatedStockQty,
            referenceNo: effectiveRefNo || scrapBatchNo,
          };
        }

        const updatedItemRes = await tx.query(
          `SELECT StockQty, ReorderLevel FROM dbo.SteelItem WHERE ItemID = @ItemID`,
          { ItemID: itemId }
        );
        const updatedStockQty = Number(updatedItemRes.recordset[0]?.StockQty || 0);

        if (updatedStockQty > Number(item.ReorderLevel)) {
          await tx.query(
            `
            UPDATE dbo.[Notification]
            SET IsRead = 1
            WHERE NotificationType = N'LowStock'
              AND ItemID = @ItemID
              AND IsRead = 0
            `,
            { ItemID: itemId }
          );
        }

        await db.logAudit(
          {
            userId: req.user.userId,
            tableName: 'InventoryMovement',
            recordId: movements[0].MovementID,
            actionType: 'Insert',
            oldValue: { ItemCode: item.ItemCode, BillingUnit: item.BillingUnit, StockQty: Number(item.StockQty) },
            newValue: {
              MovementType: 'Adjust',
              ReferenceNo: effectiveRefNo || movements[0].ReferenceNo,
              ItemCode: item.ItemCode,
              BillingUnit: item.BillingUnit,
              Quantity: quantity,
              Reason: pipeReason,
              NewStockQty: updatedStockQty,
              MovementIDs: movements.map((m) => m.MovementID),
              ...(scrapReclassification
                ? {
                    ReclassifiedToScrap: scrapReclassification.itemCode,
                    ScrapBatchNo: scrapReclassification.batch.BatchNo,
                    ScrapWeightKg: scrapReclassification.weightKg,
                  }
                : {}),
            },
          },
          tx
        );

        return {
          movements,
          billingUnit: item.BillingUnit,
          updatedStockQty,
          updatedStockKg: updatedStockQty,
          itemCode: item.ItemCode,
          scrapReclassification,
        };
      });

      return res.status(201).json(result);
    } catch (err) {
      return handleError(res, err, 'Failed to record stock adjustment.');
    }
  }
);

// GET /api/inventory/movements (Warehouse Staff, Admin / Management)
router.get(
  '/movements',
  requireAuth,
  requireRole('Warehouse Staff', 'Admin / Management'),
  async (req, res) => {
    try {
      const itemId = req.query.itemId ? Number(req.query.itemId) : null;
      const typeRaw = cleanStr(req.query.movementType, 15);
      const movementType = typeRaw && typeRaw.toLowerCase() !== 'all' ? typeRaw : null;
      const q = cleanStr(req.query.q, 100);
      const limit = Math.min(Math.max(Number(req.query.limit) || 200, 1), 1000);

      const result = await db.query(
        `
        SELECT TOP (@Limit)
          m.MovementID,
          m.ItemID,
          s.ItemCode,
          s.ItemName,
          s.BillingUnit,
          s.NominalSize,
          s.ScheduleGauge,
          c.CategoryName,
          m.BatchID,
          b.BatchNo,
          m.MovementType,
          m.QuantityKg,
          m.Reason,
          m.ReferenceNo,
          m.MovedBy,
          u.FullName AS MovedByName,
          m.MovedAt
        FROM dbo.InventoryMovement AS m
        INNER JOIN dbo.SteelItem AS s ON s.ItemID = m.ItemID
        INNER JOIN dbo.ItemCategory AS c ON c.CategoryID = s.CategoryID
        LEFT JOIN dbo.StockBatch AS b ON b.BatchID = m.BatchID
        INNER JOIN dbo.UserAccount AS u ON u.UserID = m.MovedBy
        WHERE (@ItemID IS NULL OR m.ItemID = @ItemID)
          AND (@MovementType IS NULL OR m.MovementType = @MovementType)
          AND (
            @Query IS NULL
            OR s.ItemCode LIKE N'%' + @Query + N'%'
            OR s.ItemName LIKE N'%' + @Query + N'%'
            OR b.BatchNo LIKE N'%' + @Query + N'%'
            OR m.ReferenceNo LIKE N'%' + @Query + N'%'
            OR m.Reason LIKE N'%' + @Query + N'%'
          )
        ORDER BY m.MovedAt DESC, m.MovementID DESC
        `,
        {
          Limit: limit,
          ItemID: Number.isInteger(itemId) && itemId > 0 ? itemId : null,
          MovementType: movementType,
          Query: q,
        }
      );

      return res.json({ movements: result.recordset });
    } catch (err) {
      return handleError(res, err, 'Failed to load inventory movement ledger.');
    }
  }
);

// ============================================================================
// DAILY STOCK REPORT (Mayer Steel Pipe Corp. Real Paper Form Roll-Forward)
// ============================================================================

// GET /api/inventory/daily-stock-report (Warehouse Staff, Admin / Management)
router.get(
  '/daily-stock-report',
  requireAuth,
  requireRole('Warehouse Staff', 'Admin / Management'),
  async (req, res) => {
    try {
      const fromRaw = cleanStr(req.query.from, 20);
      const toRaw = cleanStr(req.query.to, 20);
      const fromDate = fromRaw || firstOfMonthIsoDate();
      const toDate = toRaw || todayIsoDate();

      if (!isValidIsoDate(fromDate)) {
        return res.status(400).json({ error: 'Invalid "from" date. Expected YYYY-MM-DD.' });
      }
      if (!isValidIsoDate(toDate)) {
        return res.status(400).json({ error: 'Invalid "to" date. Expected YYYY-MM-DD.' });
      }
      if (fromDate > toDate) {
        return res.status(400).json({ error: 'From date cannot be later than To date.' });
      }

      const unitRaw = cleanStr(req.query.unit, 20);
      let unitFilter = null;
      if (unitRaw) {
        const lower = unitRaw.toLowerCase();
        if (lower === 'all') {
          unitFilter = null;
        } else if (lower === 'piece' || lower === 'pieces' || lower === 'pc' || lower === 'pcs') {
          unitFilter = 'Piece';
        } else if (lower === 'kg' || lower === 'kgs') {
          unitFilter = 'Kg';
        } else {
          return res.status(400).json({ error: 'Invalid unit filter. Allowed values: all, Piece, Kg.' });
        }
      }

      const q = cleanStr(req.query.q, 100);

      const result = await db.query(
        `
        DECLARE @FromTs DATETIME2 = CAST(CONVERT(DATE, @FromDate, 23) AS DATETIME2);
        DECLARE @ToExclTs DATETIME2 = DATEADD(DAY, 1, CAST(CONVERT(DATE, @ToDate, 23) AS DATETIME2));

        WITH MovementRollup AS (
          SELECT
            m.ItemID,
            CAST(ISNULL(SUM(
              CASE
                WHEN m.MovedAt < @FromTs
                  THEN m.QuantityKg
                ELSE 0
              END
            ), 0) AS DECIMAL(14,3)) AS BeginningBalance,
            CAST(ISNULL(SUM(
              CASE
                WHEN m.MovedAt >= @FromTs
                 AND m.MovedAt < @ToExclTs
                 AND m.MovementType IN (N'Produce', N'Receive')
                  THEN m.QuantityKg
                ELSE 0
              END
            ), 0) AS DECIMAL(14,3)) AS IncomingProduction,
            CAST(ISNULL(SUM(
              CASE
                WHEN m.MovedAt >= @FromTs
                 AND m.MovedAt < @ToExclTs
                 AND m.MovementType = N'Adjust'
                 AND m.QuantityKg > 0
                  THEN m.QuantityKg
                ELSE 0
              END
            ), 0) AS DECIMAL(14,3)) AS IncomingReturn,
            CAST(ISNULL(SUM(
              CASE
                WHEN m.MovedAt >= @FromTs
                 AND m.MovedAt < @ToExclTs
                 AND (
                   m.MovementType IN (N'Release', N'Sale')
                   OR (m.MovementType = N'Adjust' AND m.QuantityKg < 0)
                 )
                  THEN ABS(m.QuantityKg)
                ELSE 0
              END
            ), 0) AS DECIMAL(14,3)) AS OutgoingDelivery,
            CAST(ISNULL(SUM(
              CASE
                WHEN m.MovedAt >= @FromTs
                 AND m.MovedAt < @ToExclTs
                 AND m.MovementType IN (N'Release', N'Sale')
                  THEN ABS(m.QuantityKg)
                ELSE 0
              END
            ), 0) AS DECIMAL(14,3)) AS OutgoingReleaseSale,
            CAST(ISNULL(SUM(
              CASE
                WHEN m.MovedAt >= @FromTs
                 AND m.MovedAt < @ToExclTs
                 AND m.MovementType = N'Adjust'
                 AND m.QuantityKg < 0
                  THEN ABS(m.QuantityKg)
                ELSE 0
              END
            ), 0) AS DECIMAL(14,3)) AS OutgoingAdjust,
            SUM(
              CASE
                WHEN m.MovedAt >= @FromTs
                 AND m.MovedAt < @ToExclTs
                  THEN 1
                ELSE 0
              END
            ) AS PeriodMovementCount
          FROM dbo.InventoryMovement AS m
          GROUP BY m.ItemID
        )
        SELECT
          s.ItemID,
          s.ItemCode,
          s.ItemName,
          s.CategoryID,
          c.CategoryName,
          s.BillingUnit,
          s.NominalSize,
          s.ScheduleGauge,
          s.EndType,
          s.LengthM,
          s.StandardWeightKg,
          CAST(s.StockQty AS DECIMAL(14,3)) AS StockQty,
          CAST(s.ReorderLevel AS DECIMAL(14,3)) AS ReorderLevel,
          CAST(ISNULL(mr.BeginningBalance, 0) AS DECIMAL(14,3)) AS BeginningBalance,
          CAST(ISNULL(mr.IncomingProduction, 0) AS DECIMAL(14,3)) AS IncomingProduction,
          CAST(ISNULL(mr.IncomingReturn, 0) AS DECIMAL(14,3)) AS IncomingReturn,
          CAST(ISNULL(mr.OutgoingDelivery, 0) AS DECIMAL(14,3)) AS OutgoingDelivery,
          CAST(ISNULL(mr.OutgoingReleaseSale, 0) AS DECIMAL(14,3)) AS OutgoingReleaseSale,
          CAST(ISNULL(mr.OutgoingAdjust, 0) AS DECIMAL(14,3)) AS OutgoingAdjust,
          ISNULL(mr.PeriodMovementCount, 0) AS PeriodMovementCount,
          CAST(
            ISNULL(mr.BeginningBalance, 0)
            + ISNULL(mr.IncomingProduction, 0)
            + ISNULL(mr.IncomingReturn, 0)
            - ISNULL(mr.OutgoingDelivery, 0)
            AS DECIMAL(14,3)
          ) AS EndingBalance
        FROM dbo.SteelItem AS s
        INNER JOIN dbo.ItemCategory AS c ON c.CategoryID = s.CategoryID
        LEFT JOIN MovementRollup AS mr ON mr.ItemID = s.ItemID
        WHERE s.IsActive = 1
          AND (@Unit IS NULL OR s.BillingUnit = @Unit)
          AND (
            @Query IS NULL
            OR s.ItemCode LIKE N'%' + @Query + N'%'
            OR s.ItemName LIKE N'%' + @Query + N'%'
            OR c.CategoryName LIKE N'%' + @Query + N'%'
            OR ISNULL(s.NominalSize, N'') LIKE N'%' + @Query + N'%'
            OR ISNULL(s.ScheduleGauge, N'') LIKE N'%' + @Query + N'%'
          )
        ORDER BY
          CASE WHEN s.BillingUnit = N'Piece' THEN 0 ELSE 1 END ASC,
          c.CategoryName ASC,
          s.ItemCode ASC;
        `,
        {
          FromDate: fromDate,
          ToDate: toDate,
          Unit: unitFilter,
          Query: q,
        }
      );

      const pieceTotals = {
        count: 0,
        beginning: 0,
        production: 0,
        returnIn: 0,
        outgoing: 0,
        outgoingReleaseSale: 0,
        outgoingAdjust: 0,
        ending: 0,
        movementCount: 0,
      };
      const kgTotals = {
        count: 0,
        beginning: 0,
        production: 0,
        returnIn: 0,
        outgoing: 0,
        outgoingReleaseSale: 0,
        outgoingAdjust: 0,
        ending: 0,
        movementCount: 0,
      };

      const rows = (result.recordset || []).map((r) => {
        const beginning = round3(r.BeginningBalance || 0);
        const production = round3(r.IncomingProduction || 0);
        const returnIn = round3(r.IncomingReturn || 0);
        const outgoing = round3(r.OutgoingDelivery || 0);
        const outgoingReleaseSale = round3(r.OutgoingReleaseSale || 0);
        const outgoingAdjust = round3(r.OutgoingAdjust || 0);
        const ending = round3(beginning + production + returnIn - outgoing);
        const stockQty = round3(r.StockQty || 0);
        const reorderLevel = round3(r.ReorderLevel || 0);
        const movementCount = Number(r.PeriodMovementCount || 0);

        const bucket = r.BillingUnit === 'Piece' ? pieceTotals : kgTotals;
        bucket.count += 1;
        bucket.beginning += beginning;
        bucket.production += production;
        bucket.returnIn += returnIn;
        bucket.outgoing += outgoing;
        bucket.outgoingReleaseSale += outgoingReleaseSale;
        bucket.outgoingAdjust += outgoingAdjust;
        bucket.ending += ending;
        bucket.movementCount += movementCount;

        return {
          ItemID: Number(r.ItemID),
          ItemCode: r.ItemCode,
          ItemName: r.ItemName,
          CategoryID: Number(r.CategoryID),
          CategoryName: r.CategoryName,
          BillingUnit: r.BillingUnit,
          NominalSize: r.NominalSize,
          ScheduleGauge: r.ScheduleGauge,
          EndType: r.EndType,
          LengthM: r.LengthM !== null && r.LengthM !== undefined ? Number(r.LengthM) : null,
          StandardWeightKg: r.StandardWeightKg !== null && r.StandardWeightKg !== undefined ? Number(r.StandardWeightKg) : null,
          StockQty: stockQty,
          ReorderLevel: reorderLevel,
          IsLowStock: stockQty <= reorderLevel,
          BeginningBalance: beginning,
          IncomingProduction: production,
          IncomingReturn: returnIn,
          OutgoingDelivery: outgoing,
          OutgoingReleaseSale: outgoingReleaseSale,
          OutgoingAdjust: outgoingAdjust,
          EndingBalance: ending,
          PeriodMovementCount: movementCount,
        };
      });

      const finalizeTotals = (t) => ({
        count: t.count,
        beginning: round3(t.beginning),
        production: round3(t.production),
        returnIn: round3(t.returnIn),
        outgoing: round3(t.outgoing),
        outgoingReleaseSale: round3(t.outgoingReleaseSale),
        outgoingAdjust: round3(t.outgoingAdjust),
        ending: round3(t.ending),
        movementCount: t.movementCount,
      });

      return res.json({
        fromDate,
        toDate,
        unit: unitFilter || 'all',
        query: q || '',
        preparedBy: req.user.fullName,
        preparedByRole: req.user.roleName,
        rows,
        totals: {
          piece: finalizeTotals(pieceTotals),
          kg: finalizeTotals(kgTotals),
        },
      });
    } catch (err) {
      return handleError(res, err, 'Failed to generate daily stock report.');
    }
  }
);

module.exports = router;

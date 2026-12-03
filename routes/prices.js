'use strict';

const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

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

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function todayIsoDate() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function handleError(res, err, fallbackMsg) {
  if (err.statusCode) {
    return res.status(err.statusCode).json({ error: err.message });
  }
  console.error('[routes/prices]', err);
  return res.status(500).json({ error: fallbackMsg || 'Internal server error.' });
}

// GET /api/prices/current (All authenticated roles)
router.get('/current', requireAuth, async (req, res) => {
  try {
    const q = cleanStr(req.query.q, 100);
    const categoryId = req.query.categoryId ? Number(req.query.categoryId) : null;

    const result = await db.query(
      `
      WITH FuturePrice AS (
        SELECT
          p.ItemID,
          p.PriceID AS NextPriceID,
          p.PricePerKg AS NextPricePerKg,
          p.EffectiveDate AS NextEffectiveDate,
          ROW_NUMBER() OVER (PARTITION BY p.ItemID ORDER BY p.EffectiveDate ASC, p.PriceID DESC) AS rn
        FROM dbo.PriceList AS p
        WHERE p.EffectiveDate > CAST(GETDATE() AS DATE)
      )
      SELECT
        cp.ItemID,
        cp.ItemCode,
        cp.ItemName,
        cp.CategoryID,
        cp.CategoryName,
        cp.OuterDiameterMm,
        cp.WallThicknessMm,
        cp.LengthM,
        cp.StockKg,
        cp.ReorderLevelKg,
        CASE WHEN cp.StockKg <= cp.ReorderLevelKg THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS IsLowStock,
        cp.PriceID,
        cp.PricePerKg,
        cp.EffectiveDate,
        cp.ApprovedBy,
        cp.ApprovedByName,
        cp.PriceCreatedAt,
        fp.NextPriceID,
        fp.NextPricePerKg,
        fp.NextEffectiveDate
      FROM dbo.vw_CurrentPriceList AS cp
      LEFT JOIN FuturePrice AS fp ON fp.ItemID = cp.ItemID AND fp.rn = 1
      WHERE (@CategoryID IS NULL OR cp.CategoryID = @CategoryID)
        AND (
          @Query IS NULL
          OR cp.ItemCode LIKE N'%' + @Query + N'%'
          OR cp.ItemName LIKE N'%' + @Query + N'%'
          OR cp.CategoryName LIKE N'%' + @Query + N'%'
        )
      ORDER BY cp.CategoryName ASC, cp.ItemCode ASC
      `,
      {
        CategoryID: Number.isInteger(categoryId) && categoryId > 0 ? categoryId : null,
        Query: q,
      }
    );

    return res.json({ prices: result.recordset });
  } catch (err) {
    return handleError(res, err, 'Failed to load current price list.');
  }
});

// GET /api/prices/history (Admin / Management, Billing Clerk)
router.get(
  '/history',
  requireAuth,
  requireRole('Admin / Management', 'Billing Clerk'),
  async (req, res) => {
    try {
      const itemId = req.query.itemId ? Number(req.query.itemId) : null;

      const result = await db.query(
        `
        SELECT
          p.PriceID,
          p.ItemID,
          s.ItemCode,
          s.ItemName,
          c.CategoryName,
          p.PricePerKg,
          p.EffectiveDate,
          p.ApprovedBy,
          u.FullName AS ApprovedByName,
          p.CreatedAt,
          CASE WHEN cp.PriceID = p.PriceID THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS IsCurrent,
          CASE WHEN p.EffectiveDate > CAST(GETDATE() AS DATE) THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS IsScheduled
        FROM dbo.PriceList AS p
        INNER JOIN dbo.SteelItem AS s ON s.ItemID = p.ItemID
        INNER JOIN dbo.ItemCategory AS c ON c.CategoryID = s.CategoryID
        INNER JOIN dbo.UserAccount AS u ON u.UserID = p.ApprovedBy
        LEFT JOIN dbo.vw_CurrentPriceList AS cp ON cp.ItemID = p.ItemID
        WHERE (@ItemID IS NULL OR p.ItemID = @ItemID)
        ORDER BY p.EffectiveDate DESC, p.CreatedAt DESC, p.PriceID DESC
        `,
        {
          ItemID: Number.isInteger(itemId) && itemId > 0 ? itemId : null,
        }
      );

      const history = result.recordset;
      const trend = [...history]
        .reverse()
        .map((r) => ({
          priceId: r.PriceID,
          itemId: r.ItemID,
          itemCode: r.ItemCode,
          effectiveDate: r.EffectiveDate,
          pricePerKg: Number(r.PricePerKg),
          approvedByName: r.ApprovedByName,
        }));

      return res.json({ history, trend });
    } catch (err) {
      return handleError(res, err, 'Failed to load price history.');
    }
  }
);

// POST /api/prices (Admin / Management ONLY — REQ020, REQ021, REQ090)
router.post(
  '/',
  requireAuth,
  requireRole('Admin / Management'),
  async (req, res) => {
    try {
      const itemId = Number(pick(req.body, 'itemId', 'ItemID'));
      const pricePerKg = round2(Number(pick(req.body, 'pricePerKg', 'PricePerKg')));
      const effectiveDate =
        cleanStr(pick(req.body, 'effectiveDate', 'EffectiveDate'), 10) || todayIsoDate();

      if (!Number.isInteger(itemId) || itemId <= 0) {
        return res.status(400).json({ error: 'Valid itemId is required.' });
      }
      if (!Number.isFinite(pricePerKg) || pricePerKg <= 0) {
        return res.status(400).json({ error: 'PricePerKg must be greater than 0.' });
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) {
        return res.status(400).json({ error: 'EffectiveDate must be in YYYY-MM-DD format.' });
      }

      const created = await db.withTransaction(async (tx) => {
        const itemRes = await tx.query(
          `SELECT ItemID, ItemCode, ItemName FROM dbo.SteelItem WHERE ItemID = @ItemID`,
          { ItemID: itemId }
        );
        if (!itemRes.recordset.length) {
          const err = new Error('Steel item not found.');
          err.statusCode = 404;
          throw err;
        }
        const item = itemRes.recordset[0];

        const prevRes = await tx.query(
          `
          SELECT TOP (1) PriceID, PricePerKg, EffectiveDate
          FROM dbo.PriceList
          WHERE ItemID = @ItemID
          ORDER BY EffectiveDate DESC, CreatedAt DESC, PriceID DESC
          `,
          { ItemID: itemId }
        );
        const prevPrice = prevRes.recordset[0] || null;

        const insRes = await tx.query(
          `
          INSERT INTO dbo.PriceList (ItemID, PricePerKg, EffectiveDate, ApprovedBy)
          OUTPUT INSERTED.*
          VALUES (@ItemID, CAST(@PricePerKg AS DECIMAL(10,2)), CAST(@EffectiveDate AS DATE), @ApprovedBy)
          `,
          {
            ItemID: itemId,
            PricePerKg: pricePerKg,
            EffectiveDate: effectiveDate,
            ApprovedBy: req.user.userId,
          }
        );
        const row = insRes.recordset[0];

        await db.logAudit(
          {
            userId: req.user.userId,
            tableName: 'PriceList',
            recordId: row.PriceID,
            actionType: 'Insert',
            oldValue: prevPrice
              ? {
                  ItemCode: item.ItemCode,
                  PreviousPriceID: prevPrice.PriceID,
                  PreviousPricePerKg: Number(prevPrice.PricePerKg),
                  PreviousEffectiveDate: prevPrice.EffectiveDate,
                }
              : null,
            newValue: {
              PriceID: row.PriceID,
              ItemID: item.ItemID,
              ItemCode: item.ItemCode,
              ItemName: item.ItemName,
              PricePerKg: Number(row.PricePerKg),
              EffectiveDate: effectiveDate,
            },
          },
          tx
        );

        return {
          ...row,
          ItemCode: item.ItemCode,
          ItemName: item.ItemName,
          ApprovedByName: req.user.fullName,
        };
      });

      return res.status(201).json({ price: created });
    } catch (err) {
      return handleError(res, err, 'Failed to approve new price.');
    }
  }
);

// GET /api/prices/uninvoiced-orders (Admin / Management ONLY — REQ023)
router.get(
  '/uninvoiced-orders',
  requireAuth,
  requireRole('Admin / Management'),
  async (req, res) => {
    try {
      const [ordersRes, itemsRes, pricesRes] = await Promise.all([
        db.query(`
          SELECT
            o.OrderID,
            o.OrderNo,
            o.OrderDate,
            o.FulfillmentType,
            o.[Status],
            o.CustomerID,
            c.CustomerCode,
            c.CustomerName
          FROM dbo.CustomerOrder AS o
          INNER JOIN dbo.Customer AS c ON c.CustomerID = o.CustomerID
          LEFT JOIN dbo.Invoice AS inv ON inv.OrderID = o.OrderID
          WHERE o.[Status] NOT IN (N'Invoiced', N'Cancelled')
            AND inv.InvoiceID IS NULL
          ORDER BY o.OrderDate DESC, o.OrderID DESC
        `),
        db.query(`
          SELECT
            oi.OrderItemID,
            oi.OrderID,
            oi.ItemID,
            s.ItemCode,
            s.ItemName,
            oi.OrderedKg,
            oi.PriceID,
            p.PricePerKg,
            p.EffectiveDate AS PriceEffectiveDate,
            oi.PriceSelectedBy,
            u.FullName AS PriceSelectedByName,
            r.RoleName AS PriceSelectedByRole
          FROM dbo.OrderItem AS oi
          INNER JOIN dbo.CustomerOrder AS o ON o.OrderID = oi.OrderID
          INNER JOIN dbo.SteelItem AS s ON s.ItemID = oi.ItemID
          INNER JOIN dbo.PriceList AS p ON p.PriceID = oi.PriceID
          LEFT JOIN dbo.UserAccount AS u ON u.UserID = oi.PriceSelectedBy
          LEFT JOIN dbo.[Role] AS r ON r.RoleID = u.RoleID
          LEFT JOIN dbo.Invoice AS inv ON inv.OrderID = o.OrderID
          WHERE o.[Status] NOT IN (N'Invoiced', N'Cancelled')
            AND inv.InvoiceID IS NULL
          ORDER BY oi.OrderID DESC, oi.OrderItemID ASC
        `),
        db.query(`
          SELECT
            p.PriceID,
            p.ItemID,
            p.PricePerKg,
            p.EffectiveDate,
            u.FullName AS ApprovedByName
          FROM dbo.PriceList AS p
          INNER JOIN dbo.UserAccount AS u ON u.UserID = p.ApprovedBy
          ORDER BY p.ItemID ASC, p.EffectiveDate DESC, p.CreatedAt DESC, p.PriceID DESC
        `),
      ]);

      const priceOptionsByItem = new Map();
      for (const p of pricesRes.recordset) {
        if (!priceOptionsByItem.has(p.ItemID)) priceOptionsByItem.set(p.ItemID, []);
        priceOptionsByItem.get(p.ItemID).push(p);
      }

      const itemsByOrder = new Map();
      for (const it of itemsRes.recordset) {
        if (!itemsByOrder.has(it.OrderID)) itemsByOrder.set(it.OrderID, []);
        itemsByOrder.get(it.OrderID).push({
          ...it,
          availablePrices: priceOptionsByItem.get(it.ItemID) || [],
        });
      }

      const orders = ordersRes.recordset.map((o) => ({
        ...o,
        items: itemsByOrder.get(o.OrderID) || [],
      }));

      return res.json({ orders });
    } catch (err) {
      return handleError(res, err, 'Failed to load uninvoiced orders for price override.');
    }
  }
);

module.exports = router;

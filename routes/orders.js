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

function round3(n) {
  return Math.round((Number(n) + Number.EPSILON) * 1000) / 1000;
}

function todayIsoDate() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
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
    return res.status(409).json({ error: 'Duplicate order number conflict. Please retry.' });
  }
  if (num === 547) {
    return res.status(400).json({ error: err.message || 'Constraint validation failed.' });
  }
  if (err.statusCode) {
    return res.status(err.statusCode).json({ error: err.message });
  }
  console.error('[routes/orders]', err);
  return res.status(500).json({ error: fallbackMsg || 'Internal server error.' });
}

async function generateOrderNo(tx, orderDateStr) {
  const year = String(orderDateStr || todayIsoDate()).slice(0, 4);
  const prefix = `ORD-${year}-`;
  const res = await tx.query(
    `
    SELECT ISNULL(MAX(
      CASE
        WHEN OrderNo LIKE @Prefix + N'%' THEN TRY_CAST(SUBSTRING(OrderNo, LEN(@Prefix) + 1, 10) AS INT)
        ELSE NULL
      END
    ), 0) AS MaxSeq
    FROM dbo.CustomerOrder WITH (UPDLOCK, HOLDLOCK)
    `,
    { Prefix: prefix }
  );
  let seq = Number(res.recordset[0]?.MaxSeq || 0) + 1;
  while (true) {
    const candidate = `${prefix}${String(seq).padStart(4, '0')}`;
    const exists = await tx.query(
      `SELECT 1 AS ExistsFlag FROM dbo.CustomerOrder WHERE OrderNo = @OrderNo`,
      { OrderNo: candidate }
    );
    if (!exists.recordset.length) return candidate;
    seq += 1;
  }
}

// GET /api/orders
router.get(
  '/',
  requireAuth,
  requireRole('Billing Clerk', 'Warehouse Staff', 'Admin / Management'),
  async (req, res) => {
    try {
      const statusRaw = cleanStr(req.query.status, 20);
      const status = statusRaw && statusRaw.toLowerCase() !== 'all' ? statusRaw : null;
      const q = cleanStr(req.query.q, 100);
      const customerId = req.query.customerId ? Number(req.query.customerId) : null;

      const result = await db.query(
        `
        WITH OrderAgg AS (
          SELECT
            oi.OrderID,
            COUNT(*) AS ItemCount,
            CAST(SUM(oi.OrderedKg) AS DECIMAL(12,3)) AS TotalOrderedKg,
            CAST(SUM(ROUND(oi.OrderedKg * p.PricePerKg, 2)) AS DECIMAL(14,2)) AS EstimatedSubtotal
          FROM dbo.OrderItem AS oi
          INNER JOIN dbo.PriceList AS p ON p.PriceID = oi.PriceID
          GROUP BY oi.OrderID
        ),
        ReleaseAgg AS (
          SELECT
            wr.OrderID,
            COUNT(DISTINCT wr.ReleaseID) AS ReleaseCount,
            COUNT(ri.ReleaseItemID) AS ReleaseItemCount,
            CAST(ISNULL(SUM(ri.ReportedKg), 0) AS DECIMAL(12,3)) AS TotalReportedKg,
            CAST(ISNULL(SUM(ri.VerifiedKg), 0) AS DECIMAL(12,3)) AS TotalVerifiedKg,
            SUM(CASE WHEN ri.IsFlagged = 1 THEN 1 ELSE 0 END) AS FlaggedMismatchCount,
            SUM(CASE WHEN ri.VerifiedKg IS NOT NULL AND ri.IsFlagged = 0 THEN 1 ELSE 0 END) AS VerifiedItemCount
          FROM dbo.WarehouseRelease AS wr
          LEFT JOIN dbo.ReleaseItem AS ri ON ri.ReleaseID = wr.ReleaseID
          GROUP BY wr.OrderID
        )
        SELECT
          o.OrderID,
          o.OrderNo,
          o.CustomerID,
          c.CustomerCode,
          c.CustomerName,
          c.CreditTermDays,
          c.CreditLimit,
          c.IsVATExempt,
          o.OrderDate,
          o.FulfillmentType,
          o.[Status],
          o.CreatedBy,
          u.FullName AS CreatedByName,
          o.ConfirmedAt,
          ISNULL(oa.ItemCount, 0) AS ItemCount,
          ISNULL(oa.TotalOrderedKg, CAST(0.000 AS DECIMAL(12,3))) AS TotalOrderedKg,
          ISNULL(oa.EstimatedSubtotal, CAST(0.00 AS DECIMAL(14,2))) AS EstimatedSubtotal,
          CAST(ROUND(ISNULL(oa.EstimatedSubtotal, 0) * CASE WHEN c.IsVATExempt = 1 THEN 0.00 ELSE 0.12 END, 2) AS DECIMAL(14,2)) AS EstimatedVAT,
          CAST(
            ISNULL(oa.EstimatedSubtotal, 0)
            + ROUND(ISNULL(oa.EstimatedSubtotal, 0) * CASE WHEN c.IsVATExempt = 1 THEN 0.00 ELSE 0.12 END, 2)
            AS DECIMAL(14,2)
          ) AS EstimatedTotal,
          ISNULL(ra.ReleaseCount, 0) AS ReleaseCount,
          ISNULL(ra.TotalReportedKg, CAST(0.000 AS DECIMAL(12,3))) AS TotalReportedKg,
          ISNULL(ra.TotalVerifiedKg, CAST(0.000 AS DECIMAL(12,3))) AS TotalVerifiedKg,
          ISNULL(ra.FlaggedMismatchCount, 0) AS FlaggedMismatchCount,
          CASE
            WHEN ISNULL(ra.ReleaseItemCount, 0) > 0
             AND ISNULL(ra.VerifiedItemCount, 0) = ISNULL(ra.ReleaseItemCount, 0)
             AND ISNULL(ra.FlaggedMismatchCount, 0) = 0
            THEN CAST(1 AS BIT)
            ELSE CAST(0 AS BIT)
          END AS AllReleaseItemsVerified,
          inv.InvoiceID,
          inv.InvoiceNo
        FROM dbo.CustomerOrder AS o
        INNER JOIN dbo.Customer AS c ON c.CustomerID = o.CustomerID
        INNER JOIN dbo.UserAccount AS u ON u.UserID = o.CreatedBy
        LEFT JOIN OrderAgg AS oa ON oa.OrderID = o.OrderID
        LEFT JOIN ReleaseAgg AS ra ON ra.OrderID = o.OrderID
        LEFT JOIN dbo.Invoice AS inv ON inv.OrderID = o.OrderID
        WHERE (@Status IS NULL OR o.[Status] = @Status)
          AND (@CustomerID IS NULL OR o.CustomerID = @CustomerID)
          AND (
            @Query IS NULL
            OR o.OrderNo LIKE N'%' + @Query + N'%'
            OR c.CustomerName LIKE N'%' + @Query + N'%'
            OR c.CustomerCode LIKE N'%' + @Query + N'%'
            OR inv.InvoiceNo LIKE N'%' + @Query + N'%'
          )
        ORDER BY o.OrderDate DESC, o.OrderID DESC
        `,
        {
          Status: status,
          CustomerID: Number.isInteger(customerId) && customerId > 0 ? customerId : null,
          Query: q,
        }
      );

      const orders = result.recordset;
      const counts = {
        all: orders.length,
        Pending: orders.filter((o) => o.Status === 'Pending').length,
        Released: orders.filter((o) => o.Status === 'Released').length,
        Verified: orders.filter((o) => o.Status === 'Verified').length,
        Confirmed: orders.filter((o) => o.Status === 'Confirmed').length,
        Invoiced: orders.filter((o) => o.Status === 'Invoiced').length,
        Cancelled: orders.filter((o) => o.Status === 'Cancelled').length,
      };

      return res.json({ orders, counts });
    } catch (err) {
      return handleError(res, err, 'Failed to load orders.');
    }
  }
);

// GET /api/orders/:id
router.get(
  '/:id',
  requireAuth,
  requireRole('Billing Clerk', 'Warehouse Staff', 'Admin / Management'),
  async (req, res) => {
    try {
      const orderId = Number(req.params.id);
      if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ error: 'Invalid order ID.' });
      }

      const orderRes = await db.query(
        `
        WITH CustBal AS (
          SELECT
            CustomerID,
            CAST(SUM(CASE WHEN RemainingBalance > 0 THEN RemainingBalance ELSE 0.00 END) AS DECIMAL(14,2)) AS CurrentUnpaidBalance
          FROM dbo.vw_InvoiceBalance
          GROUP BY CustomerID
        )
        SELECT
          o.OrderID,
          o.OrderNo,
          o.CustomerID,
          c.CustomerCode,
          c.CustomerName,
          c.ContactPerson,
          c.ContactNumber,
          c.[Address],
          c.TIN,
          c.CreditTermDays,
          c.CreditLimit,
          c.IsVATExempt,
          ISNULL(cb.CurrentUnpaidBalance, CAST(0.00 AS DECIMAL(14,2))) AS CustomerUnpaidBalance,
          o.OrderDate,
          o.FulfillmentType,
          o.[Status],
          o.CreatedBy,
          u.FullName AS CreatedByName,
          o.ConfirmedAt,
          inv.InvoiceID,
          inv.InvoiceNo,
          inv.TotalAmount AS InvoiceTotalAmount,
          inv.RemainingBalance AS InvoiceRemainingBalance,
          inv.PaymentStatus AS InvoicePaymentStatus
        FROM dbo.CustomerOrder AS o
        INNER JOIN dbo.Customer AS c ON c.CustomerID = o.CustomerID
        INNER JOIN dbo.UserAccount AS u ON u.UserID = o.CreatedBy
        LEFT JOIN CustBal AS cb ON cb.CustomerID = c.CustomerID
        LEFT JOIN dbo.vw_InvoiceBalance AS inv ON inv.OrderID = o.OrderID
        WHERE o.OrderID = @OrderID
        `,
        { OrderID: orderId }
      );

      if (!orderRes.recordset.length) {
        return res.status(404).json({ error: 'Order not found.' });
      }
      const order = orderRes.recordset[0];

      const [itemsRes, releasesRes, releaseItemsRes] = await Promise.all([
        db.query(
          `
          SELECT
            oi.OrderItemID,
            oi.OrderID,
            oi.ItemID,
            s.ItemCode,
            s.ItemName,
            cat.CategoryName,
            s.OuterDiameterMm,
            s.WallThicknessMm,
            s.LengthM,
            s.StockKg,
            s.ReorderLevelKg,
            oi.OrderedKg,
            oi.PriceID,
            p.PricePerKg,
            p.EffectiveDate AS PriceEffectiveDate,
            pa.FullName AS PriceApprovedByName,
            oi.PriceSelectedBy,
            ps.FullName AS PriceSelectedByName,
            psr.RoleName AS PriceSelectedByRole,
            CASE WHEN psr.RoleName = N'Admin / Management' THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS IsPriceOverridden,
            CAST(ROUND(oi.OrderedKg * p.PricePerKg, 2) AS DECIMAL(14,2)) AS EstimatedLineTotal,
            CASE WHEN s.StockKg >= oi.OrderedKg THEN N'In Stock' ELSE N'Requires Production' END AS StockAvailability
          FROM dbo.OrderItem AS oi
          INNER JOIN dbo.SteelItem AS s ON s.ItemID = oi.ItemID
          INNER JOIN dbo.ItemCategory AS cat ON cat.CategoryID = s.CategoryID
          INNER JOIN dbo.PriceList AS p ON p.PriceID = oi.PriceID
          INNER JOIN dbo.UserAccount AS pa ON pa.UserID = p.ApprovedBy
          LEFT JOIN dbo.UserAccount AS ps ON ps.UserID = oi.PriceSelectedBy
          LEFT JOIN dbo.[Role] AS psr ON psr.RoleID = ps.RoleID
          WHERE oi.OrderID = @OrderID
          ORDER BY oi.OrderItemID ASC
          `,
          { OrderID: orderId }
        ),
        db.query(
          `
          SELECT
            wr.ReleaseID,
            wr.OrderID,
            wr.ReleaseDate,
            wr.DeliveryReceiptNo,
            wr.ReleasedBy,
            u.FullName AS ReleasedByName
          FROM dbo.WarehouseRelease AS wr
          INNER JOIN dbo.UserAccount AS u ON u.UserID = wr.ReleasedBy
          WHERE wr.OrderID = @OrderID
          ORDER BY wr.ReleaseDate ASC, wr.ReleaseID ASC
          `,
          { OrderID: orderId }
        ),
        db.query(
          `
          SELECT
            ri.ReleaseItemID,
            ri.ReleaseID,
            ri.OrderItemID,
            oi.ItemID,
            s.ItemCode,
            s.ItemName,
            oi.OrderedKg,
            ri.BatchID,
            sb.BatchNo,
            ri.ReportedKg,
            ri.DeliveryReceiptKg,
            ri.VerifiedKg,
            ri.IsFlagged
          FROM dbo.ReleaseItem AS ri
          INNER JOIN dbo.WarehouseRelease AS wr ON wr.ReleaseID = ri.ReleaseID
          INNER JOIN dbo.OrderItem AS oi ON oi.OrderItemID = ri.OrderItemID
          INNER JOIN dbo.SteelItem AS s ON s.ItemID = oi.ItemID
          LEFT JOIN dbo.StockBatch AS sb ON sb.BatchID = ri.BatchID
          WHERE wr.OrderID = @OrderID
          ORDER BY ri.ReleaseID ASC, ri.ReleaseItemID ASC
          `,
          { OrderID: orderId }
        ),
      ]);

      const relItemMap = new Map();
      for (const ri of releaseItemsRes.recordset) {
        if (!relItemMap.has(ri.ReleaseID)) relItemMap.set(ri.ReleaseID, []);
        relItemMap.get(ri.ReleaseID).push(ri);
      }

      const releases = releasesRes.recordset.map((r) => ({
        ...r,
        items: relItemMap.get(r.ReleaseID) || [],
      }));

      const items = itemsRes.recordset;
      const estimatedSubtotal = round2(
        items.reduce((sum, it) => sum + Number(it.EstimatedLineTotal || 0), 0)
      );
      const vatRate = order.IsVATExempt ? 0 : 12;
      const estimatedVAT = round2((estimatedSubtotal * vatRate) / 100);
      const estimatedTotal = round2(estimatedSubtotal + estimatedVAT);

      return res.json({
        order: {
          ...order,
          EstimatedSubtotal: estimatedSubtotal,
          VATRate: vatRate,
          EstimatedVAT: estimatedVAT,
          EstimatedTotal: estimatedTotal,
        },
        items,
        releases,
      });
    } catch (err) {
      return handleError(res, err, 'Failed to load order details.');
    }
  }
);

// POST /api/orders
router.post(
  '/',
  requireAuth,
  requireRole('Billing Clerk'),
  async (req, res) => {
    try {
      const customerId = Number(pick(req.body, 'customerId', 'CustomerID'));
      const fulfillmentType = cleanStr(pick(req.body, 'fulfillmentType', 'FulfillmentType'), 10);
      const orderDate = cleanStr(pick(req.body, 'orderDate', 'OrderDate'), 10) || todayIsoDate();
      const rawItems = pick(req.body, 'items', 'Items');

      if (!Number.isInteger(customerId) || customerId <= 0) {
        return res.status(400).json({ error: 'Valid customerId is required.' });
      }
      if (!['Delivery', 'Pickup'].includes(fulfillmentType)) {
        return res.status(400).json({ error: 'FulfillmentType must be Delivery or Pickup.' });
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(orderDate)) {
        return res.status(400).json({ error: 'OrderDate must be in YYYY-MM-DD format.' });
      }
      if (!Array.isArray(rawItems) || rawItems.length === 0) {
        return res.status(400).json({ error: 'At least one steel item is required.' });
      }

      const normalizedItems = rawItems.map((it, idx) => {
        const itemId = Number(pick(it, 'itemId', 'ItemID'));
        const orderedKg = round3(Number(pick(it, 'orderedKg', 'OrderedKg')));
        if (!Number.isInteger(itemId) || itemId <= 0) {
          const err = new Error(`Line ${idx + 1}: valid itemId is required.`);
          err.statusCode = 400;
          throw err;
        }
        if (!Number.isFinite(orderedKg) || orderedKg <= 0) {
          const err = new Error(`Line ${idx + 1}: orderedKg must be greater than 0.`);
          err.statusCode = 400;
          throw err;
        }
        return { itemId, orderedKg };
      });

      const payload = await db.withTransaction(async (tx) => {
        const custRes = await tx.query(
          `SELECT * FROM dbo.Customer WHERE CustomerID = @CustomerID`,
          { CustomerID: customerId }
        );
        if (!custRes.recordset.length) {
          const err = new Error('Customer not found.');
          err.statusCode = 404;
          throw err;
        }
        const customer = custRes.recordset[0];
        if (!customer.IsActive) {
          const err = new Error('Cannot create order for an inactive customer.');
          err.statusCode = 400;
          throw err;
        }

        // Resolve steel items & active approved price as of OrderDate (REQ022)
        const resolvedLines = [];
        for (const line of normalizedItems) {
          const itemRes = await tx.query(
            `SELECT ItemID, ItemCode, ItemName, StockKg, ReorderLevelKg, IsActive FROM dbo.SteelItem WHERE ItemID = @ItemID`,
            { ItemID: line.itemId }
          );
          if (!itemRes.recordset.length) {
            const err = new Error(`Steel item ID ${line.itemId} not found.`);
            err.statusCode = 404;
            throw err;
          }
          const item = itemRes.recordset[0];
          if (!item.IsActive) {
            const err = new Error(`Steel item ${item.ItemCode} is inactive.`);
            err.statusCode = 400;
            throw err;
          }

          const priceRes = await tx.query(
            `
            SELECT TOP (1) PriceID, PricePerKg, EffectiveDate
            FROM dbo.PriceList
            WHERE ItemID = @ItemID
              AND EffectiveDate <= CAST(@OrderDate AS DATE)
            ORDER BY EffectiveDate DESC, CreatedAt DESC, PriceID DESC
            `,
            { ItemID: line.itemId, OrderDate: orderDate }
          );
          if (!priceRes.recordset.length) {
            const err = new Error(
              `No approved price found for ${item.ItemCode} (${item.ItemName}) on or before ${orderDate}.`
            );
            err.statusCode = 400;
            throw err;
          }
          const price = priceRes.recordset[0];
          const lineTotal = round2(line.orderedKg * Number(price.PricePerKg));

          resolvedLines.push({
            itemId: item.ItemID,
            itemCode: item.ItemCode,
            itemName: item.ItemName,
            stockKg: Number(item.StockKg),
            orderedKg: line.orderedKg,
            priceId: price.PriceID,
            pricePerKg: Number(price.PricePerKg),
            effectiveDate: price.EffectiveDate,
            lineTotal,
            stockAvailability: Number(item.StockKg) >= line.orderedKg ? 'In Stock' : 'Requires Production',
          });
        }

        // Live unpaid balance & credit limit check (REQ004)
        const balRes = await tx.query(
          `
          SELECT CAST(ISNULL(SUM(CASE WHEN RemainingBalance > 0 THEN RemainingBalance ELSE 0.00 END), 0.00) AS DECIMAL(14,2)) AS CurrentUnpaid
          FROM dbo.vw_InvoiceBalance
          WHERE CustomerID = @CustomerID
          `,
          { CustomerID: customerId }
        );
        const currentUnpaid = round2(Number(balRes.recordset[0]?.CurrentUnpaid || 0));
        const estimatedSubtotal = round2(resolvedLines.reduce((acc, l) => acc + l.lineTotal, 0));
        const vatRate = customer.IsVATExempt ? 0 : 12;
        const estimatedVAT = round2((estimatedSubtotal * vatRate) / 100);
        const orderEstimate = round2(estimatedSubtotal + estimatedVAT);
        const projectedTotal = round2(currentUnpaid + orderEstimate);
        const creditLimit = round2(Number(customer.CreditLimit || 0));
        const exceeded =
          (creditLimit > 0 && projectedTotal > creditLimit) ||
          (Number(customer.CreditTermDays) > 0 && creditLimit === 0 && projectedTotal > 0);

        const orderNo = await generateOrderNo(tx, orderDate);

        const orderInsert = await tx.query(
          `
          INSERT INTO dbo.CustomerOrder (OrderNo, CustomerID, OrderDate, FulfillmentType, [Status], CreatedBy, ConfirmedAt)
          OUTPUT INSERTED.*
          VALUES (@OrderNo, @CustomerID, CAST(@OrderDate AS DATE), @FulfillmentType, N'Pending', @CreatedBy, NULL)
          `,
          {
            OrderNo: orderNo,
            CustomerID: customerId,
            OrderDate: orderDate,
            FulfillmentType: fulfillmentType,
            CreatedBy: req.user.userId,
          }
        );
        const order = orderInsert.recordset[0];

        const insertedItems = [];
        for (const l of resolvedLines) {
          const oiRes = await tx.query(
            `
            INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedKg, PriceID, PriceSelectedBy)
            OUTPUT INSERTED.*
            VALUES (@OrderID, @ItemID, CAST(@OrderedKg AS DECIMAL(12,3)), @PriceID, @PriceSelectedBy)
            `,
            {
              OrderID: order.OrderID,
              ItemID: l.itemId,
              OrderedKg: l.orderedKg,
              PriceID: l.priceId,
              PriceSelectedBy: req.user.userId,
            }
          );
          insertedItems.push({
            ...oiRes.recordset[0],
            ItemCode: l.itemCode,
            ItemName: l.itemName,
            PricePerKg: l.pricePerKg,
            EstimatedLineTotal: l.lineTotal,
            StockKg: l.stockKg,
            StockAvailability: l.stockAvailability,
          });
        }

        const creditWarning = {
          exceeded,
          currentUnpaid,
          orderEstimate,
          projectedTotal,
          creditLimit,
          message: exceeded
            ? `Warning: Projected balance (PHP ${projectedTotal.toLocaleString('en-PH', { minimumFractionDigits: 2 })}) exceeds credit limit (PHP ${creditLimit.toLocaleString('en-PH', { minimumFractionDigits: 2 })}).`
            : null,
        };

        await db.logAudit(
          {
            userId: req.user.userId,
            tableName: 'CustomerOrder',
            recordId: order.OrderID,
            actionType: 'Insert',
            oldValue: null,
            newValue: {
              OrderNo: order.OrderNo,
              CustomerID: order.CustomerID,
              FulfillmentType: order.FulfillmentType,
              OrderDate: orderDate,
              ItemCount: insertedItems.length,
              OrderEstimate: orderEstimate,
              CreditLimitExceeded: exceeded,
            },
          },
          tx
        );

        return {
          order: {
            ...order,
            CustomerCode: customer.CustomerCode,
            CustomerName: customer.CustomerName,
            EstimatedSubtotal: estimatedSubtotal,
            VATRate: vatRate,
            EstimatedVAT: estimatedVAT,
            EstimatedTotal: orderEstimate,
          },
          items: insertedItems,
          creditWarning,
        };
      });

      return res.status(201).json(payload);
    } catch (err) {
      return handleError(res, err, 'Failed to create customer order.');
    }
  }
);

// PATCH /api/orders/:id/confirm (REQ012)
router.patch(
  '/:id/confirm',
  requireAuth,
  requireRole('Billing Clerk'),
  async (req, res) => {
    try {
      const orderId = Number(req.params.id);
      if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ error: 'Invalid order ID.' });
      }

      const result = await db.withTransaction(async (tx) => {
        const orderRes = await tx.query(
          `SELECT * FROM dbo.CustomerOrder WHERE OrderID = @OrderID`,
          { OrderID: orderId }
        );
        if (!orderRes.recordset.length) {
          const err = new Error('Order not found.');
          err.statusCode = 404;
          throw err;
        }
        const order = orderRes.recordset[0];

        if (!['Released', 'Verified'].includes(order.Status)) {
          const err = new Error(
            `Only Released or Verified orders can be confirmed. Current status is ${order.Status}.`
          );
          err.statusCode = 400;
          throw err;
        }

        const relStatsRes = await tx.query(
          `
          SELECT
            COUNT(ri.ReleaseItemID) AS TotalItems,
            SUM(CASE WHEN ri.VerifiedKg IS NOT NULL AND ri.IsFlagged = 0 THEN 1 ELSE 0 END) AS VerifiedItems,
            SUM(CASE WHEN ri.IsFlagged = 1 THEN 1 ELSE 0 END) AS FlaggedItems
          FROM dbo.WarehouseRelease AS wr
          INNER JOIN dbo.ReleaseItem AS ri ON ri.ReleaseID = wr.ReleaseID
          WHERE wr.OrderID = @OrderID
          `,
          { OrderID: orderId }
        );
        const stats = relStatsRes.recordset[0];
        const totalItems = Number(stats?.TotalItems || 0);
        const verifiedItems = Number(stats?.VerifiedItems || 0);
        const flaggedItems = Number(stats?.FlaggedItems || 0);
        const allVerified = totalItems > 0 && verifiedItems === totalItems && flaggedItems === 0;

        const nextStatus = allVerified ? 'Confirmed' : order.Status;

        const updateRes = await tx.query(
          `
          UPDATE dbo.CustomerOrder
          SET
            ConfirmedAt = ISNULL(ConfirmedAt, SYSDATETIME()),
            [Status] = @NextStatus
          OUTPUT INSERTED.*
          WHERE OrderID = @OrderID
          `,
          { OrderID: orderId, NextStatus: nextStatus }
        );
        const updated = updateRes.recordset[0];

        await db.logAudit(
          {
            userId: req.user.userId,
            tableName: 'CustomerOrder',
            recordId: orderId,
            actionType: 'Update',
            oldValue: { Status: order.Status, ConfirmedAt: order.ConfirmedAt },
            newValue: { Status: updated.Status, ConfirmedAt: updated.ConfirmedAt },
          },
          tx
        );

        return {
          order: updated,
          allVerified,
          message: allVerified
            ? 'Delivery/pickup confirmed. Order is ready for invoicing.'
            : 'Delivery/pickup timestamp recorded. Complete weight verification before invoicing.',
        };
      });

      return res.json(result);
    } catch (err) {
      return handleError(res, err, 'Failed to confirm order delivery/pickup.');
    }
  }
);

// PATCH /api/orders/:id/cancel (REQ013)
router.patch(
  '/:id/cancel',
  requireAuth,
  requireRole('Billing Clerk'),
  async (req, res) => {
    try {
      const orderId = Number(req.params.id);
      if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ error: 'Invalid order ID.' });
      }

      const updated = await db.withTransaction(async (tx) => {
        const orderRes = await tx.query(
          `SELECT * FROM dbo.CustomerOrder WHERE OrderID = @OrderID`,
          { OrderID: orderId }
        );
        if (!orderRes.recordset.length) {
          const err = new Error('Order not found.');
          err.statusCode = 404;
          throw err;
        }
        const order = orderRes.recordset[0];

        if (order.Status !== 'Pending') {
          const err = new Error(
            `Order ${order.OrderNo} cannot be cancelled because it is already ${order.Status} (REQ013).`
          );
          err.statusCode = 400;
          throw err;
        }

        const relCheck = await tx.query(
          `SELECT TOP (1) ReleaseID FROM dbo.WarehouseRelease WHERE OrderID = @OrderID`,
          { OrderID: orderId }
        );
        if (relCheck.recordset.length) {
          const err = new Error('Order already has a warehouse release and cannot be cancelled.');
          err.statusCode = 400;
          throw err;
        }

        const invCheck = await tx.query(
          `SELECT TOP (1) InvoiceID FROM dbo.Invoice WHERE OrderID = @OrderID`,
          { OrderID: orderId }
        );
        if (invCheck.recordset.length) {
          const err = new Error('Order is already invoiced and cannot be cancelled.');
          err.statusCode = 400;
          throw err;
        }

        const updateRes = await tx.query(
          `
          UPDATE dbo.CustomerOrder
          SET [Status] = N'Cancelled'
          OUTPUT INSERTED.*
          WHERE OrderID = @OrderID
          `,
          { OrderID: orderId }
        );
        const newRow = updateRes.recordset[0];

        await db.logAudit(
          {
            userId: req.user.userId,
            tableName: 'CustomerOrder',
            recordId: orderId,
            actionType: 'Update',
            oldValue: { OrderNo: order.OrderNo, Status: order.Status },
            newValue: { OrderNo: newRow.OrderNo, Status: newRow.Status },
          },
          tx
        );

        return newRow;
      });

      return res.json({ order: updated });
    } catch (err) {
      return handleError(res, err, 'Failed to cancel order.');
    }
  }
);

// PATCH /api/orders/:id/items/:orderItemId/override-price (Admin / Management ONLY — REQ023)
router.patch(
  '/:id/items/:orderItemId/override-price',
  requireAuth,
  requireRole('Admin / Management'),
  async (req, res) => {
    try {
      const orderId = Number(req.params.id);
      const orderItemId = Number(req.params.orderItemId);
      const newPriceId = Number(pick(req.body, 'priceId', 'PriceID'));

      if (!Number.isInteger(orderId) || orderId <= 0 || !Number.isInteger(orderItemId) || orderItemId <= 0) {
        return res.status(400).json({ error: 'Valid order ID and order item ID are required.' });
      }
      if (!Number.isInteger(newPriceId) || newPriceId <= 0) {
        return res.status(400).json({ error: 'Valid priceId is required.' });
      }

      const result = await db.withTransaction(async (tx) => {
        const orderRes = await tx.query(
          `
          SELECT o.*, inv.InvoiceID
          FROM dbo.CustomerOrder AS o
          LEFT JOIN dbo.Invoice AS inv ON inv.OrderID = o.OrderID
          WHERE o.OrderID = @OrderID
          `,
          { OrderID: orderId }
        );
        if (!orderRes.recordset.length) {
          const err = new Error('Order not found.');
          err.statusCode = 404;
          throw err;
        }
        const order = orderRes.recordset[0];
        if (order.Status === 'Invoiced' || order.InvoiceID) {
          const err = new Error('Cannot override price on an already invoiced order.');
          err.statusCode = 400;
          throw err;
        }
        if (order.Status === 'Cancelled') {
          const err = new Error('Cannot override price on a cancelled order.');
          err.statusCode = 400;
          throw err;
        }

        const itemRes = await tx.query(
          `
          SELECT oi.*, p.PricePerKg AS OldPricePerKg, p.EffectiveDate AS OldEffectiveDate, s.ItemCode
          FROM dbo.OrderItem AS oi
          INNER JOIN dbo.PriceList AS p ON p.PriceID = oi.PriceID
          INNER JOIN dbo.SteelItem AS s ON s.ItemID = oi.ItemID
          WHERE oi.OrderItemID = @OrderItemID AND oi.OrderID = @OrderID
          `,
          { OrderItemID: orderItemId, OrderID: orderId }
        );
        if (!itemRes.recordset.length) {
          const err = new Error('Order item not found on this order.');
          err.statusCode = 404;
          throw err;
        }
        const orderItem = itemRes.recordset[0];

        const priceRes = await tx.query(
          `SELECT * FROM dbo.PriceList WHERE PriceID = @PriceID`,
          { PriceID: newPriceId }
        );
        if (!priceRes.recordset.length) {
          const err = new Error('Selected approved price entry not found.');
          err.statusCode = 404;
          throw err;
        }
        const newPrice = priceRes.recordset[0];
        if (Number(newPrice.ItemID) !== Number(orderItem.ItemID)) {
          const err = new Error('Selected PriceID does not belong to this order item.');
          err.statusCode = 400;
          throw err;
        }

        const updateRes = await tx.query(
          `
          UPDATE dbo.OrderItem
          SET PriceID = @PriceID, PriceSelectedBy = @PriceSelectedBy
          OUTPUT INSERTED.*
          WHERE OrderItemID = @OrderItemID
          `,
          {
            PriceID: newPriceId,
            PriceSelectedBy: req.user.userId,
            OrderItemID: orderItemId,
          }
        );

        await db.logAudit(
          {
            userId: req.user.userId,
            tableName: 'OrderItem',
            recordId: orderItemId,
            actionType: 'Update',
            oldValue: {
              OrderNo: order.OrderNo,
              ItemCode: orderItem.ItemCode,
              PriceID: orderItem.PriceID,
              PricePerKg: Number(orderItem.OldPricePerKg),
              PriceSelectedBy: orderItem.PriceSelectedBy,
            },
            newValue: {
              OrderNo: order.OrderNo,
              ItemCode: orderItem.ItemCode,
              PriceID: newPrice.PriceID,
              PricePerKg: Number(newPrice.PricePerKg),
              PriceSelectedBy: req.user.userId,
            },
          },
          tx
        );

        return {
          orderItem: {
            ...updateRes.recordset[0],
            PricePerKg: Number(newPrice.PricePerKg),
            EffectiveDate: newPrice.EffectiveDate,
          },
          oldPrice: { PriceID: orderItem.PriceID, PricePerKg: Number(orderItem.OldPricePerKg) },
          newPrice: { PriceID: newPrice.PriceID, PricePerKg: Number(newPrice.PricePerKg) },
        };
      });

      return res.json(result);
    } catch (err) {
      return handleError(res, err, 'Failed to override order item price.');
    }
  }
);

module.exports = router;

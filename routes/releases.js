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

function round3(n) {
  return Math.round((Number(n) + Number.EPSILON) * 1000) / 1000;
}

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function unitLabel(billingUnit) {
  return billingUnit === 'Piece' ? 'pcs' : 'kg';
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
  if (num === 50001 || num === 50002 || num === 50003 || num === 50004 || num === 50005 || num === 50020) {
    return res.status(400).json({ error: err.message });
  }
  if (num === 547) {
    return res.status(400).json({ error: err.message || 'Constraint validation failed.' });
  }
  if (err.statusCode) {
    return res.status(err.statusCode).json({ error: err.message });
  }
  console.error('[routes/releases]', err);
  return res.status(500).json({ error: fallbackMsg || 'Internal server error.' });
}

// GET /api/releases
router.get(
  '/',
  requireAuth,
  requireRole('Warehouse Staff', 'Billing Clerk', 'Admin / Management'),
  async (req, res) => {
    try {
      const q = cleanStr(req.query.q, 100);
      const statusFilter = cleanStr(req.query.status, 30)?.toLowerCase() || 'all';
      const orderId = req.query.orderId ? Number(req.query.orderId) : null;

      const releasesRes = await db.query(
        `
        SELECT
          wr.ReleaseID,
          wr.OrderID,
          o.OrderNo,
          o.OrderDate,
          o.FulfillmentType,
          o.[Status] AS OrderStatus,
          o.ConfirmedAt,
          o.CustomerID,
          c.CustomerCode,
          c.CustomerName,
          c.CreditTermDays,
          c.IsVATExempt,
          wr.ReleaseDate,
          CAST(wr.ReleaseDate AS DATE) AS DRDate,
          wr.DeliveryReceiptNo,
          wr.ReleasedBy,
          u.FullName AS ReleasedByName,
          inv.InvoiceID,
          inv.InvoiceNo,
          CASE WHEN inv.InvoiceID IS NOT NULL THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS IsInvoiced
        FROM dbo.WarehouseRelease AS wr
        INNER JOIN dbo.CustomerOrder AS o ON o.OrderID = wr.OrderID
        INNER JOIN dbo.Customer AS c ON c.CustomerID = o.CustomerID
        INNER JOIN dbo.UserAccount AS u ON u.UserID = wr.ReleasedBy
        LEFT JOIN dbo.Invoice AS inv ON inv.ReleaseID = wr.ReleaseID
        WHERE (@OrderID IS NULL OR wr.OrderID = @OrderID)
          AND (
            @Query IS NULL
            OR o.OrderNo LIKE N'%' + @Query + N'%'
            OR wr.DeliveryReceiptNo LIKE N'%' + @Query + N'%'
            OR c.CustomerName LIKE N'%' + @Query + N'%'
            OR c.CustomerCode LIKE N'%' + @Query + N'%'
            OR inv.InvoiceNo LIKE N'%' + @Query + N'%'
          )
        ORDER BY wr.ReleaseDate DESC, wr.ReleaseID DESC
        `,
        {
          OrderID: Number.isInteger(orderId) && orderId > 0 ? orderId : null,
          Query: q,
        }
      );

      const releaseRows = releasesRes.recordset;
      if (!releaseRows.length) {
        return res.json({
          releases: [],
          summary: {
            total: 0,
            pendingVerification: 0,
            flaggedMismatches: 0,
            verifiedReady: 0,
            invoicedCount: 0,
          },
        });
      }

      const itemsRes = await db.query(
        `
        SELECT
          ri.ReleaseItemID,
          ri.ReleaseID,
          ri.OrderItemID,
          oi.ItemID,
          s.ItemCode,
          s.ItemName,
          s.BillingUnit,
          s.NominalSize,
          s.ScheduleGauge,
          s.EndType,
          s.LengthM,
          s.StandardWeightKg,
          oi.OrderedQty,
          oi.DiscountPct,
          p.PriceID,
          p.UnitPrice,
          CAST(ROUND(p.UnitPrice * (1.0 - (oi.DiscountPct / 100.0)), 2) AS DECIMAL(10,2)) AS NetUnitPrice,
          ri.BatchID,
          sb.BatchNo,
          ri.ReportedKg,
          ri.DeliveryReceiptKg,
          ri.VerifiedKg,
          ri.IsFlagged
        FROM dbo.ReleaseItem AS ri
        INNER JOIN dbo.OrderItem AS oi ON oi.OrderItemID = ri.OrderItemID
        INNER JOIN dbo.SteelItem AS s ON s.ItemID = oi.ItemID
        INNER JOIN dbo.PriceList AS p ON p.PriceID = oi.PriceID
        LEFT JOIN dbo.StockBatch AS sb ON sb.BatchID = ri.BatchID
        ORDER BY ri.ReleaseID ASC, ri.ReleaseItemID ASC
        `
      );

      const itemsByRelease = new Map();
      for (const item of itemsRes.recordset) {
        if (!itemsByRelease.has(item.ReleaseID)) itemsByRelease.set(item.ReleaseID, []);
        itemsByRelease.get(item.ReleaseID).push(item);
      }

      const enriched = releaseRows.map((rel) => {
        const items = itemsByRelease.get(rel.ReleaseID) || [];
        const totalItems = items.length;
        const flaggedCount = items.filter((i) => i.IsFlagged).length;
        const verifiedCount = items.filter((i) => i.VerifiedKg !== null && !i.IsFlagged).length;
        const pendingCount = totalItems - verifiedCount - flaggedCount;

        let verificationStatus = 'Pending Verification';
        if (flaggedCount > 0) {
          verificationStatus = 'Flagged';
        } else if (totalItems > 0 && verifiedCount === totalItems) {
          verificationStatus = 'Verified';
        }

        const totalOrderedQty = round3(items.reduce((s, i) => s + Number(i.OrderedQty || 0), 0));
        const totalReportedQty = round3(items.reduce((s, i) => s + Number(i.ReportedKg || 0), 0));
        const totalDeliveryReceiptQty = round3(
          items.reduce((s, i) => s + Number(i.DeliveryReceiptKg || 0), 0)
        );
        const totalVerifiedQty = round3(items.reduce((s, i) => s + Number(i.VerifiedKg || 0), 0));

        return {
          ...rel,
          items,
          verificationSummary: {
            totalItems,
            verifiedCount,
            flaggedCount,
            pendingCount,
            verificationStatus,
            allVerified: totalItems > 0 && verifiedCount === totalItems && flaggedCount === 0,
            isInvoiced: Boolean(rel.InvoiceID),
            totalOrderedQty,
            totalReportedQty,
            totalDeliveryReceiptQty,
            totalVerifiedQty,
            totalOrderedKg: totalOrderedQty,
            totalReportedKg: totalReportedQty,
            totalDeliveryReceiptKg: totalDeliveryReceiptQty,
            totalVerifiedKg: totalVerifiedQty,
          },
        };
      });

      const summary = {
        total: enriched.length,
        pendingVerification: enriched.filter(
          (r) => r.verificationSummary.verificationStatus === 'Pending Verification'
        ).length,
        flaggedMismatches: enriched.filter(
          (r) => r.verificationSummary.verificationStatus === 'Flagged'
        ).length,
        verifiedReady: enriched.filter(
          (r) => r.verificationSummary.allVerified && !r.InvoiceID && r.OrderStatus !== 'Cancelled'
        ).length,
        invoicedCount: enriched.filter((r) => Boolean(r.InvoiceID)).length,
      };

      const filtered = enriched.filter((r) => {
        if (statusFilter === 'all') return true;
        if (statusFilter === 'pending') return r.verificationSummary.verificationStatus === 'Pending Verification';
        if (statusFilter === 'flagged') return r.verificationSummary.verificationStatus === 'Flagged';
        if (statusFilter === 'verified') return r.verificationSummary.verificationStatus === 'Verified';
        return true;
      });

      return res.json({ releases: filtered, summary });
    } catch (err) {
      return handleError(res, err, 'Failed to load warehouse releases.');
    }
  }
);

// GET /api/releases/pending-orders (Warehouse Staff ONLY — supports partial deliveries V15)
router.get(
  '/pending-orders',
  requireAuth,
  requireRole('Warehouse Staff'),
  async (req, res) => {
    try {
      const ordersRes = await db.query(
        `
        WITH ReleasedPerOrderItem AS (
          SELECT
            ri.OrderItemID,
            CAST(ISNULL(SUM(ri.ReportedKg), 0) AS DECIMAL(12,3)) AS ReleasedQty
          FROM dbo.ReleaseItem AS ri
          GROUP BY ri.OrderItemID
        ),
        OrdersWithRemaining AS (
          SELECT DISTINCT oi.OrderID
          FROM dbo.OrderItem AS oi
          LEFT JOIN ReleasedPerOrderItem AS r ON r.OrderItemID = oi.OrderItemID
          WHERE oi.OrderedQty - ISNULL(r.ReleasedQty, 0) > 0.0005
        ),
        ReleaseCounts AS (
          SELECT OrderID, COUNT(*) AS ExistingReleaseCount
          FROM dbo.WarehouseRelease
          GROUP BY OrderID
        )
        SELECT
          o.OrderID,
          o.OrderNo,
          o.OrderDate,
          o.FulfillmentType,
          o.[Status],
          o.CustomerID,
          c.CustomerCode,
          c.CustomerName,
          u.FullName AS CreatedByName,
          ISNULL(rc.ExistingReleaseCount, 0) AS ExistingReleaseCount
        FROM dbo.CustomerOrder AS o
        INNER JOIN OrdersWithRemaining AS owr ON owr.OrderID = o.OrderID
        INNER JOIN dbo.Customer AS c ON c.CustomerID = o.CustomerID
        INNER JOIN dbo.UserAccount AS u ON u.UserID = o.CreatedBy
        LEFT JOIN ReleaseCounts AS rc ON rc.OrderID = o.OrderID
        WHERE o.[Status] NOT IN (N'Invoiced', N'Cancelled')
        ORDER BY o.OrderDate ASC, o.OrderID ASC
        `
      );

      const orders = ordersRes.recordset;
      if (!orders.length) {
        return res.json({ orders: [] });
      }

      const itemsRes = await db.query(
        `
        WITH ReleasedPerOrderItem AS (
          SELECT
            ri.OrderItemID,
            CAST(ISNULL(SUM(ri.ReportedKg), 0) AS DECIMAL(12,3)) AS ReleasedQty
          FROM dbo.ReleaseItem AS ri
          GROUP BY ri.OrderItemID
        )
        SELECT
          oi.OrderItemID,
          oi.OrderID,
          oi.ItemID,
          s.ItemCode,
          s.ItemName,
          cat.CategoryName,
          s.BillingUnit,
          s.NominalSize,
          s.ScheduleGauge,
          s.EndType,
          s.LengthM,
          s.StandardWeightKg,
          s.StockQty,
          s.ReorderLevel,
          oi.OrderedQty,
          oi.DiscountPct,
          ISNULL(r.ReleasedQty, CAST(0.000 AS DECIMAL(12,3))) AS ReleasedQty,
          CAST(
            CASE
              WHEN oi.OrderedQty - ISNULL(r.ReleasedQty, 0) > 0
              THEN oi.OrderedQty - ISNULL(r.ReleasedQty, 0)
              ELSE 0.000
            END
            AS DECIMAL(12,3)
          ) AS RemainingQty,
          CASE
            WHEN s.StockQty >= (
              CASE WHEN oi.OrderedQty - ISNULL(r.ReleasedQty, 0) > 0 THEN oi.OrderedQty - ISNULL(r.ReleasedQty, 0) ELSE 0 END
            )
            THEN CAST(1 AS BIT)
            ELSE CAST(0 AS BIT)
          END AS HasSufficientStock
        FROM dbo.OrderItem AS oi
        INNER JOIN dbo.CustomerOrder AS o ON o.OrderID = oi.OrderID
        INNER JOIN dbo.SteelItem AS s ON s.ItemID = oi.ItemID
        INNER JOIN dbo.ItemCategory AS cat ON cat.CategoryID = s.CategoryID
        LEFT JOIN ReleasedPerOrderItem AS r ON r.OrderItemID = oi.OrderItemID
        WHERE o.[Status] NOT IN (N'Invoiced', N'Cancelled')
        ORDER BY oi.OrderID ASC, oi.OrderItemID ASC
        `
      );

      const itemsByOrder = new Map();
      for (const it of itemsRes.recordset) {
        if (!itemsByOrder.has(it.OrderID)) itemsByOrder.set(it.OrderID, []);
        itemsByOrder.get(it.OrderID).push(it);
      }

      const hydrated = orders.map((o) => {
        const items = itemsByOrder.get(o.OrderID) || [];
        const remainingItems = items.filter((it) => Number(it.RemainingQty) > 0.0005);
        return {
          ...o,
          isPartialFollowUp: Number(o.ExistingReleaseCount || 0) > 0,
          items,
          totalOrderedQty: round3(items.reduce((acc, it) => acc + Number(it.OrderedQty || 0), 0)),
          totalRemainingQty: round3(items.reduce((acc, it) => acc + Number(it.RemainingQty || 0), 0)),
          allInStock: remainingItems.length > 0 && remainingItems.every((it) => Boolean(it.HasSufficientStock)),
        };
      });

      return res.json({ orders: hydrated });
    } catch (err) {
      return handleError(res, err, 'Failed to load pending orders for warehouse release.');
    }
  }
);

// POST /api/releases (Warehouse Staff ONLY — REQ014, REQ091, V15 Partial Deliveries)
router.post(
  '/',
  requireAuth,
  requireRole('Warehouse Staff'),
  async (req, res) => {
    try {
      const orderId = Number(pick(req.body, 'orderId', 'OrderID'));
      const deliveryReceiptNo = cleanStr(pick(req.body, 'deliveryReceiptNo', 'DeliveryReceiptNo'), 20);
      const rawReleaseDate = cleanStr(pick(req.body, 'releaseDate', 'ReleaseDate', 'drDate', 'DRDate'), 30);
      const rawItems = pick(req.body, 'items', 'Items');

      if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ error: 'Valid orderId is required.' });
      }
      if (rawReleaseDate && !/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?)?/.test(rawReleaseDate)) {
        return res.status(400).json({ error: 'ReleaseDate must be in YYYY-MM-DD (or ISO datetime) format.' });
      }
      if (!Array.isArray(rawItems) || rawItems.length === 0) {
        return res.status(400).json({ error: 'Release items with reportedQty are required.' });
      }

      const submittedMap = new Map();
      for (const it of rawItems) {
        const orderItemId = Number(pick(it, 'orderItemId', 'OrderItemID'));
        const reportedQty = round3(
          Number(pick(it, 'reportedQty', 'ReportedQty', 'quantity', 'Quantity', 'reportedKg', 'ReportedKg'))
        );
        if (!Number.isInteger(orderItemId) || orderItemId <= 0) {
          return res.status(400).json({ error: 'Each release item requires a valid orderItemId.' });
        }
        if (!Number.isFinite(reportedQty) || reportedQty <= 0) {
          return res.status(400).json({ error: 'Each release item requires reportedQty > 0.' });
        }
        if (submittedMap.has(orderItemId)) {
          return res.status(400).json({ error: `Duplicate orderItemId ${orderItemId} in release payload.` });
        }
        submittedMap.set(orderItemId, reportedQty);
      }

      const result = await db.withTransaction(async (tx) => {
        const orderRes = await tx.query(
          `
          SELECT OrderID, OrderNo, CustomerID, [Status]
          FROM dbo.CustomerOrder WITH (UPDLOCK, ROWLOCK)
          WHERE OrderID = @OrderID
          `,
          { OrderID: orderId }
        );
        if (!orderRes.recordset.length) {
          const err = new Error('Order not found.');
          err.statusCode = 404;
          throw err;
        }
        const order = orderRes.recordset[0];
        if (order.Status === 'Cancelled' || order.Status === 'Invoiced') {
          const err = new Error(`Order ${order.OrderNo} is ${order.Status} and cannot accept new releases.`);
          err.statusCode = 400;
          throw err;
        }

        const orderItemsRes = await tx.query(
          `
          WITH ReleasedPerOrderItem AS (
            SELECT
              ri.OrderItemID,
              CAST(ISNULL(SUM(ri.ReportedKg), 0) AS DECIMAL(12,3)) AS AlreadyReleasedQty
            FROM dbo.ReleaseItem AS ri
            INNER JOIN dbo.WarehouseRelease AS wr ON wr.ReleaseID = ri.ReleaseID
            WHERE wr.OrderID = @OrderID
            GROUP BY ri.OrderItemID
          )
          SELECT
            oi.OrderItemID,
            oi.ItemID,
            oi.OrderedQty,
            ISNULL(r.AlreadyReleasedQty, CAST(0.000 AS DECIMAL(12,3))) AS AlreadyReleasedQty,
            s.ItemCode,
            s.ItemName,
            s.BillingUnit
          FROM dbo.OrderItem AS oi
          INNER JOIN dbo.SteelItem AS s ON s.ItemID = oi.ItemID
          LEFT JOIN ReleasedPerOrderItem AS r ON r.OrderItemID = oi.OrderItemID
          WHERE oi.OrderID = @OrderID
          ORDER BY oi.OrderItemID ASC
          `,
          { OrderID: orderId }
        );
        const orderItems = orderItemsRes.recordset;
        if (!orderItems.length) {
          const err = new Error('Order has no line items.');
          err.statusCode = 400;
          throw err;
        }

        const orderItemMap = new Map(orderItems.map((oi) => [Number(oi.OrderItemID), oi]));
        for (const [oiId, qty] of submittedMap.entries()) {
          const oi = orderItemMap.get(oiId);
          if (!oi) {
            const err = new Error(`OrderItemID ${oiId} does not belong to Order ${order.OrderNo}.`);
            err.statusCode = 400;
            throw err;
          }
          if (oi.BillingUnit === 'Piece' && Math.abs(qty - Math.round(qty)) > 0.0001) {
            const err = new Error(
              `${oi.ItemCode} is billed per Piece and requires a whole-number release quantity.`
            );
            err.statusCode = 400;
            throw err;
          }
          const remaining = round3(Number(oi.OrderedQty) - Number(oi.AlreadyReleasedQty));
          if (remaining <= 0.0005) {
            const err = new Error(
              `${oi.ItemCode} on Order ${order.OrderNo} has already been fully released (${Number(oi.AlreadyReleasedQty)} ${unitLabel(oi.BillingUnit)}).`
            );
            err.statusCode = 400;
            throw err;
          }
          if (qty > remaining + 0.001) {
            const err = new Error(
              `Release quantity (${qty} ${unitLabel(oi.BillingUnit)}) exceeds remaining unreleased quantity (${remaining} ${unitLabel(oi.BillingUnit)}) for ${oi.ItemCode} on Order ${order.OrderNo}.`
            );
            err.statusCode = 400;
            throw err;
          }
        }

        const relInsert = rawReleaseDate
          ? await tx.query(
              `
              INSERT INTO dbo.WarehouseRelease (OrderID, ReleaseDate, DeliveryReceiptNo, ReleasedBy)
              OUTPUT INSERTED.*, CAST(INSERTED.ReleaseDate AS DATE) AS DRDate
              VALUES (@OrderID, CAST(@ReleaseDate AS DATETIME2), @DeliveryReceiptNo, @ReleasedBy)
              `,
              {
                OrderID: orderId,
                ReleaseDate: rawReleaseDate,
                DeliveryReceiptNo: deliveryReceiptNo,
                ReleasedBy: req.user.userId,
              }
            )
          : await tx.query(
              `
              INSERT INTO dbo.WarehouseRelease (OrderID, DeliveryReceiptNo, ReleasedBy)
              OUTPUT INSERTED.*, CAST(INSERTED.ReleaseDate AS DATE) AS DRDate
              VALUES (@OrderID, @DeliveryReceiptNo, @ReleasedBy)
              `,
              {
                OrderID: orderId,
                DeliveryReceiptNo: deliveryReceiptNo,
                ReleasedBy: req.user.userId,
              }
            );
        const release = relInsert.recordset[0];

        const refNo = (deliveryReceiptNo || order.OrderNo).slice(0, 30);
        const createdItems = [];
        const fifoDeductions = [];

        for (const [oiId, reportedQty] of submittedMap.entries()) {
          const oi = orderItemMap.get(oiId);
          const fifo = await tx.execFIFO({
            itemId: oi.ItemID,
            quantityKg: reportedQty,
            movementType: 'Release',
            referenceNo: refNo,
            movedBy: req.user.userId,
          });

          const riInsert = await tx.query(
            `
            INSERT INTO dbo.ReleaseItem (
              ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged
            )
            OUTPUT INSERTED.*
            VALUES (
              @ReleaseID, @OrderItemID, @BatchID, CAST(@ReportedKg AS DECIMAL(12,3)), NULL, NULL, 0
            )
            `,
            {
              ReleaseID: release.ReleaseID,
              OrderItemID: oi.OrderItemID,
              BatchID: fifo.primaryBatchId,
              ReportedKg: reportedQty,
            }
          );

          createdItems.push({
            ...riInsert.recordset[0],
            ItemID: oi.ItemID,
            ItemCode: oi.ItemCode,
            ItemName: oi.ItemName,
            BillingUnit: oi.BillingUnit,
            OrderedQty: Number(oi.OrderedQty),
            fifoBatches: fifo.batches || [],
          });
          fifoDeductions.push({
            orderItemId: oi.OrderItemID,
            itemId: oi.ItemID,
            itemCode: oi.ItemCode,
            billingUnit: oi.BillingUnit,
            reportedQty,
            primaryBatchId: fifo.primaryBatchId,
            batches: fifo.batches || [],
          });
        }

        const prevStatus = order.Status;
        await tx.query(
          `UPDATE dbo.CustomerOrder SET [Status] = N'Released' WHERE OrderID = @OrderID`,
          { OrderID: orderId }
        );

        await db.logAudit(
          {
            userId: req.user.userId,
            tableName: 'WarehouseRelease',
            recordId: release.ReleaseID,
            actionType: 'Insert',
            oldValue: { OrderID: orderId, OrderStatus: prevStatus },
            newValue: {
              ReleaseID: release.ReleaseID,
              OrderID: orderId,
              OrderNo: order.OrderNo,
              DeliveryReceiptNo: deliveryReceiptNo,
              OrderStatus: 'Released',
              Items: fifoDeductions,
            },
          },
          tx
        );

        return {
          release: {
            ...release,
            OrderNo: order.OrderNo,
            OrderStatus: 'Released',
          },
          items: createdItems,
          fifoDeductions,
        };
      });

      return res.status(201).json(result);
    } catch (err) {
      return handleError(res, err, 'Failed to submit warehouse release.');
    }
  }
);

// PUT /api/releases/:id/verify (Billing Clerk ONLY — REQ015–REQ018)
router.put(
  '/:id/verify',
  requireAuth,
  requireRole('Billing Clerk'),
  async (req, res) => {
    try {
      const releaseId = Number(req.params.id);
      if (!Number.isInteger(releaseId) || releaseId <= 0) {
        return res.status(400).json({ error: 'Invalid release ID.' });
      }

      const rawItems = pick(req.body, 'items', 'Items');
      if (!Array.isArray(rawItems) || rawItems.length === 0) {
        return res.status(400).json({ error: 'At least one release item verification entry is required.' });
      }

      const result = await db.withTransaction(async (tx) => {
        const relRes = await tx.query(
          `
          SELECT
            wr.ReleaseID,
            wr.OrderID,
            wr.DeliveryReceiptNo,
            o.OrderNo,
            o.[Status] AS OrderStatus,
            o.ConfirmedAt,
            inv.InvoiceID
          FROM dbo.WarehouseRelease AS wr
          INNER JOIN dbo.CustomerOrder AS o ON o.OrderID = wr.OrderID
          LEFT JOIN dbo.Invoice AS inv ON inv.ReleaseID = wr.ReleaseID
          WHERE wr.ReleaseID = @ReleaseID
          `,
          { ReleaseID: releaseId }
        );
        if (!relRes.recordset.length) {
          const err = new Error('Warehouse release not found.');
          err.statusCode = 404;
          throw err;
        }
        const release = relRes.recordset[0];
        if (release.InvoiceID) {
          const err = new Error('Cannot verify or modify quantities for an already invoiced delivery receipt.');
          err.statusCode = 400;
          throw err;
        }
        if (release.OrderStatus === 'Cancelled') {
          const err = new Error('Cannot verify quantities for a cancelled order.');
          err.statusCode = 400;
          throw err;
        }

        const existingItemsRes = await tx.query(
          `
          SELECT
            ri.*,
            oi.ItemID,
            s.ItemCode,
            s.ItemName,
            s.BillingUnit
          FROM dbo.ReleaseItem AS ri
          INNER JOIN dbo.OrderItem AS oi ON oi.OrderItemID = ri.OrderItemID
          INNER JOIN dbo.SteelItem AS s ON s.ItemID = oi.ItemID
          WHERE ri.ReleaseID = @ReleaseID
          `,
          { ReleaseID: releaseId }
        );
        const existingMap = new Map(
          existingItemsRes.recordset.map((r) => [Number(r.ReleaseItemID), r])
        );

        const roleRes = await tx.query(
          `SELECT RoleID FROM dbo.[Role] WHERE RoleName = N'Billing Clerk'`
        );
        const billingRoleId = roleRes.recordset[0]?.RoleID || null;

        const auditBefore = [];
        const auditAfter = [];
        let mismatchesCreated = 0;

        for (const entry of rawItems) {
          const releaseItemId = Number(pick(entry, 'releaseItemId', 'ReleaseItemID'));
          const existing = existingMap.get(releaseItemId);
          if (!existing) {
            const err = new Error(`ReleaseItemID ${releaseItemId} does not belong to ReleaseID ${releaseId}.`);
            err.statusCode = 400;
            throw err;
          }

          const rawDrQty = pick(
            entry,
            'deliveryReceiptQty',
            'DeliveryReceiptQty',
            'deliveryReceiptKg',
            'DeliveryReceiptKg'
          );
          const drQty = round3(Number(rawDrQty));
          if (!Number.isFinite(drQty) || drQty <= 0) {
            const err = new Error(`ReleaseItemID ${releaseItemId}: deliveryReceiptQty must be > 0.`);
            err.statusCode = 400;
            throw err;
          }

          const rawVerified = pick(entry, 'verifiedQty', 'VerifiedQty', 'verifiedKg', 'VerifiedKg');
          const hasExplicitVerified =
            rawVerified !== undefined && rawVerified !== null && String(rawVerified).trim() !== '';
          const explicitVerifiedQty = hasExplicitVerified ? round3(Number(rawVerified)) : null;

          if (hasExplicitVerified && (!Number.isFinite(explicitVerifiedQty) || explicitVerifiedQty <= 0)) {
            const err = new Error(`ReleaseItemID ${releaseItemId}: verifiedQty must be > 0 when provided.`);
            err.statusCode = 400;
            throw err;
          }
          if (existing.BillingUnit === 'Piece') {
            if (Math.abs(drQty - Math.round(drQty)) > 0.0001) {
              const err = new Error(
                `${existing.ItemCode} is billed per Piece and requires a whole-number Delivery Receipt quantity.`
              );
              err.statusCode = 400;
              throw err;
            }
            if (hasExplicitVerified && Math.abs(explicitVerifiedQty - Math.round(explicitVerifiedQty)) > 0.0001) {
              const err = new Error(
                `${existing.ItemCode} is billed per Piece and requires a whole-number Verified quantity.`
              );
              err.statusCode = 400;
              throw err;
            }
          }

          const reportedQty = round3(Number(existing.ReportedKg));
          const isExactMatch = Math.abs(drQty - reportedQty) < 0.0005;
          const unit = unitLabel(existing.BillingUnit);
          const dec = existing.BillingUnit === 'Piece' ? 0 : 3;

          let nextVerifiedQty = null;
          let nextIsFlagged = 0;

          if (isExactMatch && !hasExplicitVerified) {
            // Exact match -> auto-verified (REQ018)
            nextVerifiedQty = reportedQty;
            nextIsFlagged = 0;
          } else if (isExactMatch && hasExplicitVerified) {
            nextVerifiedQty = explicitVerifiedQty;
            nextIsFlagged = 0;
          } else if (!isExactMatch && !hasExplicitVerified) {
            // Mismatch without final confirmation -> flag & notify Billing Clerk (REQ016)
            nextVerifiedQty = null;
            nextIsFlagged = 1;
            mismatchesCreated += 1;

            if (billingRoleId) {
              const variance = round3(drQty - reportedQty);
              const sign = variance > 0 ? '+' : '';
              const drLabel = release.DeliveryReceiptNo || release.OrderNo;
              const msg = `Qty/weight mismatch flagged on ${drLabel} (${release.OrderNo}): Reported ${reportedQty.toFixed(dec)} ${unit} vs DR ${drQty.toFixed(dec)} ${unit} (${sign}${variance.toFixed(dec)} ${unit}) for ${existing.ItemCode}.`.slice(
                0,
                255
              );

              await tx.query(
                `
                INSERT INTO dbo.[Notification] (RoleID, NotificationType, ItemID, ReleaseID, [Message], IsRead)
                VALUES (@RoleID, N'WeightMismatch', @ItemID, @ReleaseID, @Message, 0)
                `,
                {
                  RoleID: billingRoleId,
                  ItemID: existing.ItemID,
                  ReleaseID: releaseId,
                  Message: msg,
                }
              );
            }
          } else {
            // Mismatch resolved after warehouse confirmation -> accept final VerifiedKg (REQ017)
            nextVerifiedQty = explicitVerifiedQty;
            nextIsFlagged = 0;
          }

          auditBefore.push({
            ReleaseItemID: releaseItemId,
            BillingUnit: existing.BillingUnit,
            ReportedKg: reportedQty,
            DeliveryReceiptKg: existing.DeliveryReceiptKg,
            VerifiedKg: existing.VerifiedKg,
            IsFlagged: Boolean(existing.IsFlagged),
          });

          await tx.query(
            `
            UPDATE dbo.ReleaseItem
            SET
              DeliveryReceiptKg = CAST(@DeliveryReceiptKg AS DECIMAL(12,3)),
              VerifiedKg = CAST(@VerifiedKg AS DECIMAL(12,3)),
              IsFlagged = @IsFlagged
            WHERE ReleaseItemID = @ReleaseItemID
            `,
            {
              ReleaseItemID: releaseItemId,
              DeliveryReceiptKg: drQty,
              VerifiedKg: nextVerifiedQty,
              IsFlagged: nextIsFlagged,
            }
          );

          // If resolved, clear unread WeightMismatch notifications for this item/release
          if (nextIsFlagged === 0 && nextVerifiedQty !== null) {
            await tx.query(
              `
              UPDATE dbo.[Notification]
              SET IsRead = 1
              WHERE NotificationType = N'WeightMismatch'
                AND ReleaseID = @ReleaseID
                AND ItemID = @ItemID
                AND IsRead = 0
              `,
              { ReleaseID: releaseId, ItemID: existing.ItemID }
            );
          }

          auditAfter.push({
            ReleaseItemID: releaseItemId,
            BillingUnit: existing.BillingUnit,
            ReportedKg: reportedQty,
            DeliveryReceiptKg: drQty,
            VerifiedKg: nextVerifiedQty,
            IsFlagged: Boolean(nextIsFlagged),
          });
        }

        // Re-check all ReleaseItems for this Order & this Release
        const updatedItemsRes = await tx.query(
          `
          SELECT
            ri.ReleaseItemID,
            ri.ReleaseID,
            ri.OrderItemID,
            oi.ItemID,
            s.ItemCode,
            s.ItemName,
            s.BillingUnit,
            s.NominalSize,
            s.ScheduleGauge,
            oi.OrderedQty,
            oi.DiscountPct,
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
          ORDER BY ri.ReleaseItemID ASC
          `,
          { OrderID: release.OrderID }
        );

        const allOrderReleaseItems = updatedItemsRes.recordset;
        const thisReleaseItems = allOrderReleaseItems.filter((i) => Number(i.ReleaseID) === releaseId);
        const thisReleaseAnyFlagged = thisReleaseItems.some((i) => Boolean(i.IsFlagged));
        const thisReleaseAllVerified =
          thisReleaseItems.length > 0 &&
          thisReleaseItems.every((i) => i.VerifiedKg !== null && !i.IsFlagged);

        const allOrderReleasesVerified =
          allOrderReleaseItems.length > 0 &&
          allOrderReleaseItems.every((i) => i.VerifiedKg !== null && !i.IsFlagged);

        let nextOrderStatus = release.OrderStatus;
        if (allOrderReleasesVerified && release.OrderStatus === 'Released') {
          nextOrderStatus = release.ConfirmedAt ? 'Confirmed' : 'Verified';
          await tx.query(
            `UPDATE dbo.CustomerOrder SET [Status] = @Status WHERE OrderID = @OrderID`,
            { Status: nextOrderStatus, OrderID: release.OrderID }
          );
        }

        await db.logAudit(
          {
            userId: req.user.userId,
            tableName: 'WarehouseRelease',
            recordId: releaseId,
            actionType: 'Update',
            oldValue: { OrderStatus: release.OrderStatus, Items: auditBefore },
            newValue: { OrderStatus: nextOrderStatus, Items: auditAfter },
          },
          tx
        );

        return {
          releaseId,
          orderId: release.OrderID,
          orderNo: release.OrderNo,
          orderStatus: nextOrderStatus,
          allVerified: thisReleaseAllVerified,
          allOrderReleasesVerified,
          anyFlagged: thisReleaseAnyFlagged,
          mismatchesCreated,
          items: thisReleaseItems,
        };
      });

      return res.json(result);
    } catch (err) {
      return handleError(res, err, 'Failed to verify warehouse release weights.');
    }
  }
);

module.exports = router;

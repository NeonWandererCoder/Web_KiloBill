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
          wr.ReleaseDate,
          wr.DeliveryReceiptNo,
          wr.ReleasedBy,
          u.FullName AS ReleasedByName,
          inv.InvoiceID,
          inv.InvoiceNo
        FROM dbo.WarehouseRelease AS wr
        INNER JOIN dbo.CustomerOrder AS o ON o.OrderID = wr.OrderID
        INNER JOIN dbo.Customer AS c ON c.CustomerID = o.CustomerID
        INNER JOIN dbo.UserAccount AS u ON u.UserID = wr.ReleasedBy
        LEFT JOIN dbo.Invoice AS inv ON inv.OrderID = o.OrderID
        WHERE (@OrderID IS NULL OR wr.OrderID = @OrderID)
          AND (
            @Query IS NULL
            OR o.OrderNo LIKE N'%' + @Query + N'%'
            OR wr.DeliveryReceiptNo LIKE N'%' + @Query + N'%'
            OR c.CustomerName LIKE N'%' + @Query + N'%'
            OR c.CustomerCode LIKE N'%' + @Query + N'%'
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
          s.OuterDiameterMm,
          s.WallThicknessMm,
          s.LengthM,
          oi.OrderedKg,
          p.PriceID,
          p.PricePerKg,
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
            totalOrderedKg: round3(items.reduce((s, i) => s + Number(i.OrderedKg || 0), 0)),
            totalReportedKg: round3(items.reduce((s, i) => s + Number(i.ReportedKg || 0), 0)),
            totalDeliveryReceiptKg: round3(items.reduce((s, i) => s + Number(i.DeliveryReceiptKg || 0), 0)),
            totalVerifiedKg: round3(items.reduce((s, i) => s + Number(i.VerifiedKg || 0), 0)),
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

// GET /api/releases/pending-orders (Warehouse Staff ONLY)
router.get(
  '/pending-orders',
  requireAuth,
  requireRole('Warehouse Staff'),
  async (req, res) => {
    try {
      const ordersRes = await db.query(
        `
        SELECT
          o.OrderID,
          o.OrderNo,
          o.OrderDate,
          o.FulfillmentType,
          o.[Status],
          o.CustomerID,
          c.CustomerCode,
          c.CustomerName,
          u.FullName AS CreatedByName
        FROM dbo.CustomerOrder AS o
        INNER JOIN dbo.Customer AS c ON c.CustomerID = o.CustomerID
        INNER JOIN dbo.UserAccount AS u ON u.UserID = o.CreatedBy
        WHERE o.[Status] = N'Pending'
        ORDER BY o.OrderDate ASC, o.OrderID ASC
        `
      );

      const orders = ordersRes.recordset;
      if (!orders.length) {
        return res.json({ orders: [] });
      }

      const itemsRes = await db.query(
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
          CASE WHEN s.StockKg >= oi.OrderedKg THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS HasSufficientStock
        FROM dbo.OrderItem AS oi
        INNER JOIN dbo.CustomerOrder AS o ON o.OrderID = oi.OrderID
        INNER JOIN dbo.SteelItem AS s ON s.ItemID = oi.ItemID
        INNER JOIN dbo.ItemCategory AS cat ON cat.CategoryID = s.CategoryID
        WHERE o.[Status] = N'Pending'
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
        return {
          ...o,
          items,
          totalOrderedKg: round3(items.reduce((acc, it) => acc + Number(it.OrderedKg || 0), 0)),
          allInStock: items.length > 0 && items.every((it) => Boolean(it.HasSufficientStock)),
        };
      });

      return res.json({ orders: hydrated });
    } catch (err) {
      return handleError(res, err, 'Failed to load pending orders for warehouse release.');
    }
  }
);

// POST /api/releases (Warehouse Staff ONLY — REQ014, REQ091)
router.post(
  '/',
  requireAuth,
  requireRole('Warehouse Staff'),
  async (req, res) => {
    try {
      const orderId = Number(pick(req.body, 'orderId', 'OrderID'));
      const deliveryReceiptNo = cleanStr(pick(req.body, 'deliveryReceiptNo', 'DeliveryReceiptNo'), 20);
      const rawItems = pick(req.body, 'items', 'Items');

      if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ error: 'Valid orderId is required.' });
      }
      if (!Array.isArray(rawItems) || rawItems.length === 0) {
        return res.status(400).json({ error: 'Release items with reportedKg are required.' });
      }

      const submittedMap = new Map();
      for (const it of rawItems) {
        const orderItemId = Number(pick(it, 'orderItemId', 'OrderItemID'));
        const reportedKg = round3(Number(pick(it, 'reportedKg', 'ReportedKg')));
        if (!Number.isInteger(orderItemId) || orderItemId <= 0) {
          return res.status(400).json({ error: 'Each release item requires a valid orderItemId.' });
        }
        if (!Number.isFinite(reportedKg) || reportedKg <= 0) {
          return res.status(400).json({ error: 'Each release item requires reportedKg > 0.' });
        }
        if (submittedMap.has(orderItemId)) {
          return res.status(400).json({ error: `Duplicate orderItemId ${orderItemId} in release payload.` });
        }
        submittedMap.set(orderItemId, reportedKg);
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
        if (order.Status !== 'Pending') {
          const err = new Error(`Order ${order.OrderNo} is ${order.Status} and cannot be released again.`);
          err.statusCode = 400;
          throw err;
        }

        const orderItemsRes = await tx.query(
          `
          SELECT oi.OrderItemID, oi.ItemID, oi.OrderedKg, s.ItemCode, s.ItemName
          FROM dbo.OrderItem AS oi
          INNER JOIN dbo.SteelItem AS s ON s.ItemID = oi.ItemID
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

        const validOrderItemIds = new Set(orderItems.map((oi) => Number(oi.OrderItemID)));
        for (const key of submittedMap.keys()) {
          if (!validOrderItemIds.has(key)) {
            const err = new Error(`OrderItemID ${key} does not belong to Order ${order.OrderNo}.`);
            err.statusCode = 400;
            throw err;
          }
        }
        if (submittedMap.size !== orderItems.length) {
          const err = new Error('All order items must be included in the warehouse release report.');
          err.statusCode = 400;
          throw err;
        }

        const relInsert = await tx.query(
          `
          INSERT INTO dbo.WarehouseRelease (OrderID, DeliveryReceiptNo, ReleasedBy)
          OUTPUT INSERTED.*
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

        for (const oi of orderItems) {
          const reportedKg = submittedMap.get(Number(oi.OrderItemID));
          const fifo = await tx.execFIFO({
            itemId: oi.ItemID,
            quantityKg: reportedKg,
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
              ReportedKg: reportedKg,
            }
          );

          createdItems.push({
            ...riInsert.recordset[0],
            ItemID: oi.ItemID,
            ItemCode: oi.ItemCode,
            ItemName: oi.ItemName,
            OrderedKg: Number(oi.OrderedKg),
            fifoBatches: fifo.batches || [],
          });
          fifoDeductions.push({
            orderItemId: oi.OrderItemID,
            itemId: oi.ItemID,
            itemCode: oi.ItemCode,
            reportedKg,
            primaryBatchId: fifo.primaryBatchId,
            batches: fifo.batches || [],
          });
        }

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
            oldValue: { OrderID: orderId, OrderStatus: 'Pending' },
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
          LEFT JOIN dbo.Invoice AS inv ON inv.OrderID = o.OrderID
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
        if (release.OrderStatus === 'Invoiced' || release.InvoiceID) {
          const err = new Error('Cannot verify or modify weights for an already invoiced order.');
          err.statusCode = 400;
          throw err;
        }
        if (release.OrderStatus === 'Cancelled') {
          const err = new Error('Cannot verify weights for a cancelled order.');
          err.statusCode = 400;
          throw err;
        }

        const existingItemsRes = await tx.query(
          `
          SELECT
            ri.*,
            oi.ItemID,
            s.ItemCode,
            s.ItemName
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

          const rawDrKg = pick(entry, 'deliveryReceiptKg', 'DeliveryReceiptKg');
          const drKg = round3(Number(rawDrKg));
          if (!Number.isFinite(drKg) || drKg <= 0) {
            const err = new Error(`ReleaseItemID ${releaseItemId}: deliveryReceiptKg must be > 0.`);
            err.statusCode = 400;
            throw err;
          }

          const rawVerified = pick(entry, 'verifiedKg', 'VerifiedKg');
          const hasExplicitVerified =
            rawVerified !== undefined && rawVerified !== null && String(rawVerified).trim() !== '';
          const explicitVerifiedKg = hasExplicitVerified ? round3(Number(rawVerified)) : null;

          if (hasExplicitVerified && (!Number.isFinite(explicitVerifiedKg) || explicitVerifiedKg <= 0)) {
            const err = new Error(`ReleaseItemID ${releaseItemId}: verifiedKg must be > 0 when provided.`);
            err.statusCode = 400;
            throw err;
          }

          const reportedKg = round3(Number(existing.ReportedKg));
          const isExactMatch = Math.abs(drKg - reportedKg) < 0.0005;

          let nextVerifiedKg = null;
          let nextIsFlagged = 0;

          if (isExactMatch && !hasExplicitVerified) {
            // Exact match -> auto-verified (REQ018)
            nextVerifiedKg = reportedKg;
            nextIsFlagged = 0;
          } else if (isExactMatch && hasExplicitVerified) {
            nextVerifiedKg = explicitVerifiedKg;
            nextIsFlagged = 0;
          } else if (!isExactMatch && !hasExplicitVerified) {
            // Mismatch without final confirmation -> flag & notify Billing Clerk (REQ016)
            nextVerifiedKg = null;
            nextIsFlagged = 1;
            mismatchesCreated += 1;

            if (billingRoleId) {
              const variance = round3(drKg - reportedKg);
              const sign = variance > 0 ? '+' : '';
              const drLabel = release.DeliveryReceiptNo || release.OrderNo;
              const msg = `Weight mismatch flagged on ${drLabel} (${release.OrderNo}): Reported ${reportedKg.toFixed(3)} kg vs Delivery Receipt ${drKg.toFixed(3)} kg (${sign}${variance.toFixed(3)} kg) for ${existing.ItemCode}.`.slice(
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
            nextVerifiedKg = explicitVerifiedKg;
            nextIsFlagged = 0;
          }

          auditBefore.push({
            ReleaseItemID: releaseItemId,
            ReportedKg: reportedKg,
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
              DeliveryReceiptKg: drKg,
              VerifiedKg: nextVerifiedKg,
              IsFlagged: nextIsFlagged,
            }
          );

          // If resolved, clear unread WeightMismatch notifications for this item/release
          if (nextIsFlagged === 0 && nextVerifiedKg !== null) {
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
            ReportedKg: reportedKg,
            DeliveryReceiptKg: drKg,
            VerifiedKg: nextVerifiedKg,
            IsFlagged: Boolean(nextIsFlagged),
          });
        }

        // Re-check all ReleaseItems for this Order
        const updatedItemsRes = await tx.query(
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
          ORDER BY ri.ReleaseItemID ASC
          `,
          { OrderID: release.OrderID }
        );

        const allOrderReleaseItems = updatedItemsRes.recordset;
        const anyFlagged = allOrderReleaseItems.some((i) => Boolean(i.IsFlagged));
        const allVerified =
          allOrderReleaseItems.length > 0 &&
          allOrderReleaseItems.every((i) => i.VerifiedKg !== null && !i.IsFlagged);

        let nextOrderStatus = release.OrderStatus;
        if (allVerified && release.OrderStatus === 'Released') {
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
          allVerified,
          anyFlagged,
          mismatchesCreated,
          items: allOrderReleaseItems.filter((i) => Number(i.ReleaseID) === releaseId),
        };
      });

      return res.json(result);
    } catch (err) {
      return handleError(res, err, 'Failed to verify warehouse release weights.');
    }
  }
);

module.exports = router;

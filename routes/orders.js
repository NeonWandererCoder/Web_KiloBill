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
            CAST(SUM(oi.OrderedQty) AS DECIMAL(12,3)) AS TotalOrderedQty,
            CAST(AVG(oi.DiscountPct) AS DECIMAL(5,2)) AS AvgDiscountPct,
            CAST(
              SUM(ROUND(oi.OrderedQty * ROUND(p.UnitPrice * (1.0 - (oi.DiscountPct / 100.0)), 2), 2))
              AS DECIMAL(14,2)
            ) AS EstimatedGross
          FROM dbo.OrderItem AS oi
          INNER JOIN dbo.PriceList AS p ON p.PriceID = oi.PriceID
          GROUP BY oi.OrderID
        ),
        ReleaseAgg AS (
          SELECT
            wr.OrderID,
            COUNT(DISTINCT wr.ReleaseID) AS ReleaseCount,
            COUNT(DISTINCT inv.InvoiceID) AS InvoicedReleaseCount,
            COUNT(ri.ReleaseItemID) AS ReleaseItemCount,
            CAST(ISNULL(SUM(ri.ReportedKg), 0) AS DECIMAL(12,3)) AS TotalReportedQty,
            CAST(ISNULL(SUM(ri.VerifiedKg), 0) AS DECIMAL(12,3)) AS TotalVerifiedQty,
            SUM(CASE WHEN ri.IsFlagged = 1 THEN 1 ELSE 0 END) AS FlaggedMismatchCount,
            SUM(CASE WHEN ri.VerifiedKg IS NOT NULL AND ri.IsFlagged = 0 THEN 1 ELSE 0 END) AS VerifiedItemCount
          FROM dbo.WarehouseRelease AS wr
          LEFT JOIN dbo.ReleaseItem AS ri ON ri.ReleaseID = wr.ReleaseID
          LEFT JOIN dbo.Invoice AS inv ON inv.ReleaseID = wr.ReleaseID
          GROUP BY wr.OrderID
        ),
        InvoiceAgg AS (
          SELECT
            OrderID,
            COUNT(*) AS InvoiceCount,
            STRING_AGG(CAST(InvoiceNo AS NVARCHAR(MAX)), N', ') WITHIN GROUP (ORDER BY InvoiceID ASC) AS InvoiceNos,
            MAX(InvoiceID) AS LatestInvoiceID,
            CAST(ISNULL(SUM(TotalAmount), 0) AS DECIMAL(14,2)) AS TotalInvoicedAmount
          FROM dbo.Invoice
          WHERE OrderID IS NOT NULL
          GROUP BY OrderID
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
          o.DeliveryAddress,
          o.SalesmanName,
          o.CreatedBy,
          u.FullName AS CreatedByName,
          o.ConfirmedAt,
          ISNULL(oa.ItemCount, 0) AS ItemCount,
          ISNULL(oa.TotalOrderedQty, CAST(0.000 AS DECIMAL(12,3))) AS TotalOrderedQty,
          ISNULL(oa.AvgDiscountPct, CAST(0.00 AS DECIMAL(5,2))) AS AvgDiscountPct,
          CASE
            WHEN c.IsVATExempt = 1 THEN ISNULL(oa.EstimatedGross, CAST(0.00 AS DECIMAL(14,2)))
            ELSE CAST(ROUND(ISNULL(oa.EstimatedGross, 0.00) / 1.12, 2) AS DECIMAL(14,2))
          END AS EstimatedSubtotal,
          CASE
            WHEN c.IsVATExempt = 1 THEN CAST(0.00 AS DECIMAL(14,2))
            ELSE CAST(ISNULL(oa.EstimatedGross, 0.00) - ROUND(ISNULL(oa.EstimatedGross, 0.00) / 1.12, 2) AS DECIMAL(14,2))
          END AS EstimatedVAT,
          ISNULL(oa.EstimatedGross, CAST(0.00 AS DECIMAL(14,2))) AS EstimatedTotal,
          ISNULL(ra.ReleaseCount, 0) AS ReleaseCount,
          ISNULL(ra.InvoicedReleaseCount, 0) AS InvoicedReleaseCount,
          ISNULL(ra.TotalReportedQty, CAST(0.000 AS DECIMAL(12,3))) AS TotalReportedQty,
          ISNULL(ra.TotalVerifiedQty, CAST(0.000 AS DECIMAL(12,3))) AS TotalVerifiedQty,
          ISNULL(ra.FlaggedMismatchCount, 0) AS FlaggedMismatchCount,
          CASE
            WHEN ISNULL(ra.ReleaseItemCount, 0) > 0
             AND ISNULL(ra.VerifiedItemCount, 0) = ISNULL(ra.ReleaseItemCount, 0)
             AND ISNULL(ra.FlaggedMismatchCount, 0) = 0
            THEN CAST(1 AS BIT)
            ELSE CAST(0 AS BIT)
          END AS AllReleaseItemsVerified,
          ISNULL(ia.InvoiceCount, 0) AS InvoiceCount,
          ia.LatestInvoiceID AS InvoiceID,
          ia.InvoiceNos AS InvoiceNo,
          ISNULL(ia.TotalInvoicedAmount, CAST(0.00 AS DECIMAL(14,2))) AS TotalInvoicedAmount
        FROM dbo.CustomerOrder AS o
        INNER JOIN dbo.Customer AS c ON c.CustomerID = o.CustomerID
        INNER JOIN dbo.UserAccount AS u ON u.UserID = o.CreatedBy
        LEFT JOIN OrderAgg AS oa ON oa.OrderID = o.OrderID
        LEFT JOIN ReleaseAgg AS ra ON ra.OrderID = o.OrderID
        LEFT JOIN InvoiceAgg AS ia ON ia.OrderID = o.OrderID
        WHERE (@Status IS NULL OR o.[Status] = @Status)
          AND (@CustomerID IS NULL OR o.CustomerID = @CustomerID)
          AND (
            @Query IS NULL
            OR o.OrderNo LIKE N'%' + @Query + N'%'
            OR c.CustomerName LIKE N'%' + @Query + N'%'
            OR c.CustomerCode LIKE N'%' + @Query + N'%'
            OR ia.InvoiceNos LIKE N'%' + @Query + N'%'
            OR o.DeliveryAddress LIKE N'%' + @Query + N'%'
            OR o.SalesmanName LIKE N'%' + @Query + N'%'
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
          o.DeliveryAddress,
          o.SalesmanName,
          o.CreatedBy,
          u.FullName AS CreatedByName,
          o.ConfirmedAt
        FROM dbo.CustomerOrder AS o
        INNER JOIN dbo.Customer AS c ON c.CustomerID = o.CustomerID
        INNER JOIN dbo.UserAccount AS u ON u.UserID = o.CreatedBy
        LEFT JOIN CustBal AS cb ON cb.CustomerID = c.CustomerID
        WHERE o.OrderID = @OrderID
        `,
        { OrderID: orderId }
      );

      if (!orderRes.recordset.length) {
        return res.status(404).json({ error: 'Order not found.' });
      }
      const order = orderRes.recordset[0];

      const [itemsRes, releasesRes, releaseItemsRes, invoicesRes] = await Promise.all([
        db.query(
          `
          WITH ReleasedByOrderItem AS (
            SELECT
              ri.OrderItemID,
              CAST(ISNULL(SUM(ri.ReportedKg), 0) AS DECIMAL(12,3)) AS ReleasedQty,
              CAST(ISNULL(SUM(ISNULL(ri.VerifiedKg, 0)), 0) AS DECIMAL(12,3)) AS VerifiedQty
            FROM dbo.ReleaseItem AS ri
            INNER JOIN dbo.WarehouseRelease AS wr ON wr.ReleaseID = ri.ReleaseID
            WHERE wr.OrderID = @OrderID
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
            ISNULL(rbi.ReleasedQty, CAST(0.000 AS DECIMAL(12,3))) AS ReleasedQty,
            ISNULL(rbi.VerifiedQty, CAST(0.000 AS DECIMAL(12,3))) AS VerifiedQty,
            CAST(
              CASE
                WHEN oi.OrderedQty - ISNULL(rbi.ReleasedQty, 0) > 0
                THEN oi.OrderedQty - ISNULL(rbi.ReleasedQty, 0)
                ELSE 0.000
              END
              AS DECIMAL(12,3)
            ) AS RemainingToReleaseQty,
            oi.PriceID,
            p.UnitPrice,
            CAST(ROUND(p.UnitPrice * (1.0 - (oi.DiscountPct / 100.0)), 2) AS DECIMAL(10,2)) AS NetUnitPrice,
            p.EffectiveDate AS PriceEffectiveDate,
            pa.FullName AS PriceApprovedByName,
            oi.PriceSelectedBy,
            ps.FullName AS PriceSelectedByName,
            psr.RoleName AS PriceSelectedByRole,
            CASE WHEN psr.RoleName = N'Admin / Management' THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS IsPriceOverridden,
            CAST(
              ROUND(oi.OrderedQty * ROUND(p.UnitPrice * (1.0 - (oi.DiscountPct / 100.0)), 2), 2)
              AS DECIMAL(14,2)
            ) AS EstimatedLineTotal,
            CASE WHEN s.StockQty >= oi.OrderedQty THEN N'In Stock' ELSE N'Requires Production' END AS StockAvailability
          FROM dbo.OrderItem AS oi
          INNER JOIN dbo.SteelItem AS s ON s.ItemID = oi.ItemID
          INNER JOIN dbo.ItemCategory AS cat ON cat.CategoryID = s.CategoryID
          INNER JOIN dbo.PriceList AS p ON p.PriceID = oi.PriceID
          INNER JOIN dbo.UserAccount AS pa ON pa.UserID = p.ApprovedBy
          LEFT JOIN dbo.UserAccount AS ps ON ps.UserID = oi.PriceSelectedBy
          LEFT JOIN dbo.[Role] AS psr ON psr.RoleID = ps.RoleID
          LEFT JOIN ReleasedByOrderItem AS rbi ON rbi.OrderItemID = oi.OrderItemID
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
            CAST(wr.ReleaseDate AS DATE) AS DRDate,
            wr.DeliveryReceiptNo,
            wr.ReleasedBy,
            u.FullName AS ReleasedByName,
            inv.InvoiceID,
            inv.InvoiceNo,
            CASE WHEN inv.InvoiceID IS NOT NULL THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS IsInvoiced
          FROM dbo.WarehouseRelease AS wr
          INNER JOIN dbo.UserAccount AS u ON u.UserID = wr.ReleasedBy
          LEFT JOIN dbo.Invoice AS inv ON inv.ReleaseID = wr.ReleaseID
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
          ORDER BY ri.ReleaseID ASC, ri.ReleaseItemID ASC
          `,
          { OrderID: orderId }
        ),
        db.query(
          `
          SELECT
            InvoiceID,
            InvoiceNo,
            ReleaseID,
            DeliveryReceiptNo,
            DRDate,
            InvoiceDate,
            DueDate,
            DeliveryAddress,
            SalesmanName,
            Subtotal,
            ChargesTotal,
            VATRate,
            VATAmount,
            TotalAmount,
            InvoiceWithholdingTax,
            WithholdingTotal,
            RemainingBalance,
            PaymentStatus
          FROM dbo.vw_InvoiceBalance
          WHERE OrderID = @OrderID
          ORDER BY InvoiceDate ASC, InvoiceID ASC
          `,
          { OrderID: orderId }
        ),
      ]);

      const relItemMap = new Map();
      for (const ri of releaseItemsRes.recordset) {
        if (!relItemMap.has(ri.ReleaseID)) relItemMap.set(ri.ReleaseID, []);
        relItemMap.get(ri.ReleaseID).push(ri);
      }

      const releases = releasesRes.recordset.map((r) => {
        const rItems = relItemMap.get(r.ReleaseID) || [];
        const flaggedCount = rItems.filter((i) => i.IsFlagged).length;
        const verifiedCount = rItems.filter((i) => i.VerifiedKg !== null && !i.IsFlagged).length;
        let verificationStatus = 'Pending Verification';
        if (flaggedCount > 0) verificationStatus = 'Flagged';
        else if (rItems.length > 0 && verifiedCount === rItems.length) verificationStatus = 'Verified';

        return {
          ...r,
          verificationStatus,
          allVerified: rItems.length > 0 && verifiedCount === rItems.length && flaggedCount === 0,
          items: rItems,
        };
      });

      const items = itemsRes.recordset;
      const invoices = invoicesRes.recordset;
      const estimatedTotal = round2(
        items.reduce((sum, it) => sum + Number(it.EstimatedLineTotal || 0), 0)
      );
      const vatRate = order.IsVATExempt ? 0 : 12;
      const estimatedSubtotal = vatRate > 0 ? round2(estimatedTotal / 1.12) : estimatedTotal;
      const estimatedVAT = round2(estimatedTotal - estimatedSubtotal);

      const latestInv = invoices.length ? invoices[invoices.length - 1] : null;

      return res.json({
        order: {
          ...order,
          InvoiceCount: invoices.length,
          InvoiceID: latestInv ? latestInv.InvoiceID : null,
          InvoiceNo: invoices.length ? invoices.map((i) => i.InvoiceNo).join(', ') : null,
          InvoiceTotalAmount: round2(invoices.reduce((s, i) => s + Number(i.TotalAmount || 0), 0)),
          InvoiceRemainingBalance: round2(invoices.reduce((s, i) => s + Number(i.RemainingBalance || 0), 0)),
          InvoicePaymentStatus: latestInv ? latestInv.PaymentStatus : null,
          EstimatedSubtotal: estimatedSubtotal,
          VATRate: vatRate,
          EstimatedVAT: estimatedVAT,
          EstimatedTotal: estimatedTotal,
        },
        items,
        releases,
        invoices,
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
      const deliveryAddress = cleanStr(pick(req.body, 'deliveryAddress', 'DeliveryAddress'), 255);
      const salesmanName = cleanStr(pick(req.body, 'salesmanName', 'SalesmanName'), 100);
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
        const orderedQty = round3(
          Number(pick(it, 'orderedQty', 'OrderedQty', 'quantity', 'Quantity', 'orderedKg', 'OrderedKg'))
        );
        const rawDiscount = pick(it, 'discountPct', 'DiscountPct');
        const discountPct =
          rawDiscount === undefined || rawDiscount === null || String(rawDiscount).trim() === ''
            ? 0
            : round2(Number(rawDiscount));

        if (!Number.isInteger(itemId) || itemId <= 0) {
          const err = new Error(`Line ${idx + 1}: valid itemId is required.`);
          err.statusCode = 400;
          throw err;
        }
        if (!Number.isFinite(orderedQty) || orderedQty <= 0) {
          const err = new Error(`Line ${idx + 1}: orderedQty must be greater than 0.`);
          err.statusCode = 400;
          throw err;
        }
        if (!Number.isFinite(discountPct) || discountPct < 0 || discountPct > 100) {
          const err = new Error(`Line ${idx + 1}: discountPct must be between 0 and 100.`);
          err.statusCode = 400;
          throw err;
        }
        return { itemId, orderedQty, discountPct };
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

        // Resolve steel items & active approved price as of OrderDate (REQ022, V5/S5, V8)
        const resolvedLines = [];
        for (const line of normalizedItems) {
          const itemRes = await tx.query(
            `
            SELECT
              ItemID, ItemCode, ItemName, BillingUnit,
              NominalSize, ScheduleGauge, EndType, LengthM, StandardWeightKg,
              StockQty, ReorderLevel, IsActive
            FROM dbo.SteelItem
            WHERE ItemID = @ItemID
            `,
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
          if (item.BillingUnit === 'Piece' && Math.abs(line.orderedQty - Math.round(line.orderedQty)) > 0.0001) {
            const err = new Error(
              `${item.ItemCode} (${item.ItemName}) is billed per Piece and requires a whole-number quantity.`
            );
            err.statusCode = 400;
            throw err;
          }

          const priceRes = await tx.query(
            `
            SELECT TOP (1) PriceID, UnitPrice, EffectiveDate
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
          const unitPrice = Number(price.UnitPrice);
          const netUnitPrice = round2(unitPrice * (1 - line.discountPct / 100));
          const lineTotal = round2(line.orderedQty * netUnitPrice);

          resolvedLines.push({
            itemId: item.ItemID,
            itemCode: item.ItemCode,
            itemName: item.ItemName,
            billingUnit: item.BillingUnit,
            nominalSize: item.NominalSize,
            scheduleGauge: item.ScheduleGauge,
            endType: item.EndType,
            lengthM: item.LengthM,
            standardWeightKg: item.StandardWeightKg,
            stockQty: Number(item.StockQty),
            orderedQty: line.orderedQty,
            discountPct: line.discountPct,
            priceId: price.PriceID,
            unitPrice,
            netUnitPrice,
            effectiveDate: price.EffectiveDate,
            lineTotal,
            stockAvailability: Number(item.StockQty) >= line.orderedQty ? 'In Stock' : 'Requires Production',
          });
        }

        // Live unpaid balance & optional credit limit check (V18: triggers ONLY when CreditLimit IS NOT NULL AND CreditLimit > 0)
        const balRes = await tx.query(
          `
          SELECT CAST(ISNULL(SUM(CASE WHEN RemainingBalance > 0 THEN RemainingBalance ELSE 0.00 END), 0.00) AS DECIMAL(14,2)) AS CurrentUnpaid
          FROM dbo.vw_InvoiceBalance
          WHERE CustomerID = @CustomerID
          `,
          { CustomerID: customerId }
        );
        const currentUnpaid = round2(Number(balRes.recordset[0]?.CurrentUnpaid || 0));
        // V8: PriceList.UnitPrice is 12% VAT-Inclusive
        const orderEstimate = round2(resolvedLines.reduce((acc, l) => acc + l.lineTotal, 0));
        const vatRate = customer.IsVATExempt ? 0 : 12;
        const estimatedSubtotal = vatRate > 0 ? round2(orderEstimate / 1.12) : orderEstimate;
        const estimatedVAT = round2(orderEstimate - estimatedSubtotal);
        const projectedTotal = round2(currentUnpaid + orderEstimate);

        const hasCreditLimit =
          customer.CreditLimit !== null &&
          customer.CreditLimit !== undefined &&
          Number(customer.CreditLimit) > 0;
        const creditLimit = hasCreditLimit ? round2(Number(customer.CreditLimit)) : null;
        const exceeded = hasCreditLimit && projectedTotal > creditLimit;

        const orderNo = await generateOrderNo(tx, orderDate);

        const orderInsert = await tx.query(
          `
          INSERT INTO dbo.CustomerOrder (
            OrderNo, CustomerID, OrderDate, FulfillmentType, [Status],
            DeliveryAddress, SalesmanName, CreatedBy, ConfirmedAt
          )
          OUTPUT INSERTED.*
          VALUES (
            @OrderNo, @CustomerID, CAST(@OrderDate AS DATE), @FulfillmentType, N'Pending',
            @DeliveryAddress, @SalesmanName, @CreatedBy, NULL
          )
          `,
          {
            OrderNo: orderNo,
            CustomerID: customerId,
            OrderDate: orderDate,
            FulfillmentType: fulfillmentType,
            DeliveryAddress: deliveryAddress,
            SalesmanName: salesmanName,
            CreatedBy: req.user.userId,
          }
        );
        const order = orderInsert.recordset[0];

        const insertedItems = [];
        for (const l of resolvedLines) {
          const oiRes = await tx.query(
            `
            INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedQty, DiscountPct, PriceID, PriceSelectedBy)
            OUTPUT INSERTED.*
            VALUES (
              @OrderID,
              @ItemID,
              CAST(@OrderedQty AS DECIMAL(12,3)),
              CAST(@DiscountPct AS DECIMAL(5,2)),
              @PriceID,
              @PriceSelectedBy
            )
            `,
            {
              OrderID: order.OrderID,
              ItemID: l.itemId,
              OrderedQty: l.orderedQty,
              DiscountPct: l.discountPct,
              PriceID: l.priceId,
              PriceSelectedBy: req.user.userId,
            }
          );
          insertedItems.push({
            ...oiRes.recordset[0],
            ItemCode: l.itemCode,
            ItemName: l.itemName,
            BillingUnit: l.billingUnit,
            NominalSize: l.nominalSize,
            ScheduleGauge: l.scheduleGauge,
            EndType: l.endType,
            LengthM: l.lengthM,
            StandardWeightKg: l.standardWeightKg,
            UnitPrice: l.unitPrice,
            NetUnitPrice: l.netUnitPrice,
            EstimatedLineTotal: l.lineTotal,
            StockQty: l.stockQty,
            StockAvailability: l.stockAvailability,
          });
        }

        const creditWarning = {
          exceeded,
          hasCreditLimit,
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
              DeliveryAddress: order.DeliveryAddress,
              SalesmanName: order.SalesmanName,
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
            `Order ${order.OrderNo} cannot be cancelled because it is already ${order.Status}.`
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
          SELECT
            o.*,
            (SELECT TOP (1) InvoiceID FROM dbo.Invoice WHERE OrderID = o.OrderID) AS ExistingInvoiceID
          FROM dbo.CustomerOrder AS o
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
        if (order.Status === 'Invoiced' || order.ExistingInvoiceID) {
          const err = new Error('Cannot override price on an order that already has an issued invoice.');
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
          SELECT oi.*, p.UnitPrice AS OldUnitPrice, p.EffectiveDate AS OldEffectiveDate, s.ItemCode, s.BillingUnit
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
              UnitPrice: Number(orderItem.OldUnitPrice),
              PriceSelectedBy: orderItem.PriceSelectedBy,
            },
            newValue: {
              OrderNo: order.OrderNo,
              ItemCode: orderItem.ItemCode,
              PriceID: newPrice.PriceID,
              UnitPrice: Number(newPrice.UnitPrice),
              PriceSelectedBy: req.user.userId,
            },
          },
          tx
        );

        const netUnitPrice = round2(
          Number(newPrice.UnitPrice) * (1 - Number(orderItem.DiscountPct || 0) / 100)
        );

        return {
          orderItem: {
            ...updateRes.recordset[0],
            BillingUnit: orderItem.BillingUnit,
            UnitPrice: Number(newPrice.UnitPrice),
            NetUnitPrice: netUnitPrice,
            EffectiveDate: newPrice.EffectiveDate,
          },
          oldPrice: { PriceID: orderItem.PriceID, UnitPrice: Number(orderItem.OldUnitPrice) },
          newPrice: { PriceID: newPrice.PriceID, UnitPrice: Number(newPrice.UnitPrice) },
        };
      });

      return res.json(result);
    } catch (err) {
      return handleError(res, err, 'Failed to override order item price.');
    }
  }
);

module.exports = router;

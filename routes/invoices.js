'use strict';

const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const ALLOWED_CHARGE_TYPES = new Set(['Delivery', 'Handling', 'Service', 'Other']);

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
    return res.status(409).json({ error: 'This order or sale has already been invoiced.' });
  }
  if (num === 50010 || num === 50011) {
    return res.status(403).json({
      error: 'Issued invoices are immutable (REQ032). Issue a Credit or Debit Memo instead.',
    });
  }
  if (num === 547) {
    return res.status(400).json({ error: err.message || 'Constraint validation failed.' });
  }
  if (err.statusCode) {
    return res.status(err.statusCode).json({ error: err.message });
  }
  console.error('[routes/invoices]', err);
  return res.status(500).json({ error: fallbackMsg || 'Internal server error.' });
}

async function generateInvoiceNo(tx, invoiceDateStr) {
  const year = String(invoiceDateStr || todayIsoDate()).slice(0, 4);
  const prefix = `INV-${year}-`;
  const res = await tx.query(
    `
    SELECT ISNULL(MAX(
      CASE
        WHEN InvoiceNo LIKE @Prefix + N'%' THEN TRY_CAST(SUBSTRING(InvoiceNo, LEN(@Prefix) + 1, 10) AS INT)
        ELSE NULL
      END
    ), 0) AS MaxSeq
    FROM dbo.Invoice WITH (UPDLOCK, HOLDLOCK)
    `,
    { Prefix: prefix }
  );
  let seq = Number(res.recordset[0]?.MaxSeq || 0) + 1;
  while (true) {
    const candidate = `${prefix}${String(seq).padStart(4, '0')}`;
    const exists = await tx.query(
      `SELECT 1 AS ExistsFlag FROM dbo.Invoice WHERE InvoiceNo = @InvoiceNo`,
      { InvoiceNo: candidate }
    );
    if (!exists.recordset.length) return candidate;
    seq += 1;
  }
}

// GET /api/invoices
router.get(
  '/',
  requireAuth,
  requireRole('Billing Clerk', 'Accounting Staff', 'Admin / Management'),
  async (req, res) => {
    try {
      const statusRaw = cleanStr(req.query.status, 30);
      const statusNorm = statusRaw ? statusRaw.toLowerCase() : 'all';
      const customerId = req.query.customerId ? Number(req.query.customerId) : null;
      const q = cleanStr(req.query.q, 100);

      let exactStatus = null;
      let openOnly = 0;
      if (statusNorm === 'open') {
        openOnly = 1;
      } else if (statusNorm !== 'all') {
        const statusMap = {
          unpaid: 'Unpaid',
          'partially paid': 'Partially Paid',
          paid: 'Paid',
          overdue: 'Overdue',
        };
        exactStatus = statusMap[statusNorm] || statusRaw;
      }

      const result = await db.query(
        `
        SELECT
          b.InvoiceID,
          b.InvoiceNo,
          b.CustomerID,
          b.CustomerCode,
          b.CustomerName,
          b.TIN,
          c.CreditTermDays,
          c.IsVATExempt,
          b.OrderID,
          o.OrderNo,
          b.SaleID,
          s.ReceiptNo,
          CASE WHEN b.OrderID IS NOT NULL THEN N'CustomerOrder' ELSE N'POS Credit Sale' END AS SourceType,
          COALESCE(o.OrderNo, s.ReceiptNo) AS SourceReferenceNo,
          b.InvoiceDate,
          b.DueDate,
          b.Subtotal,
          b.ChargesTotal,
          b.VATRate,
          b.VATAmount,
          b.TotalAmount,
          b.PaidTotal,
          b.WithholdingTotal,
          b.CreditMemoTotal,
          b.DebitMemoTotal,
          b.RemainingBalance,
          b.DaysOverdue,
          b.PaymentStatus,
          b.IssuedBy,
          u.FullName AS IssuedByName
        FROM dbo.vw_InvoiceBalance AS b
        INNER JOIN dbo.Customer AS c ON c.CustomerID = b.CustomerID
        INNER JOIN dbo.UserAccount AS u ON u.UserID = b.IssuedBy
        LEFT JOIN dbo.CustomerOrder AS o ON o.OrderID = b.OrderID
        LEFT JOIN dbo.Sale AS s ON s.SaleID = b.SaleID
        WHERE (@CustomerID IS NULL OR b.CustomerID = @CustomerID)
          AND (@OpenOnly = 0 OR b.RemainingBalance > 0)
          AND (@ExactStatus IS NULL OR b.PaymentStatus = @ExactStatus)
          AND (
            @Query IS NULL
            OR b.InvoiceNo LIKE N'%' + @Query + N'%'
            OR b.CustomerName LIKE N'%' + @Query + N'%'
            OR b.CustomerCode LIKE N'%' + @Query + N'%'
            OR o.OrderNo LIKE N'%' + @Query + N'%'
            OR s.ReceiptNo LIKE N'%' + @Query + N'%'
          )
        ORDER BY b.DueDate ASC, b.InvoiceID DESC
        `,
        {
          CustomerID: Number.isInteger(customerId) && customerId > 0 ? customerId : null,
          OpenOnly: openOnly,
          ExactStatus: exactStatus,
          Query: q,
        }
      );

      const invoices = result.recordset;
      const summary = {
        count: invoices.length,
        openCount: invoices.filter((i) => Number(i.RemainingBalance) > 0).length,
        overdueCount: invoices.filter((i) => i.PaymentStatus === 'Overdue').length,
        totalInvoiced: round2(invoices.reduce((s, i) => s + Number(i.TotalAmount || 0), 0)),
        totalPaid: round2(invoices.reduce((s, i) => s + Number(i.PaidTotal || 0), 0)),
        totalWithholding: round2(invoices.reduce((s, i) => s + Number(i.WithholdingTotal || 0), 0)),
        totalCreditMemos: round2(invoices.reduce((s, i) => s + Number(i.CreditMemoTotal || 0), 0)),
        totalDebitMemos: round2(invoices.reduce((s, i) => s + Number(i.DebitMemoTotal || 0), 0)),
        totalReceivables: round2(
          invoices.reduce((s, i) => s + Math.max(0, Number(i.RemainingBalance || 0)), 0)
        ),
        overdueAmount: round2(
          invoices
            .filter((i) => i.PaymentStatus === 'Overdue')
            .reduce((s, i) => s + Math.max(0, Number(i.RemainingBalance || 0)), 0)
        ),
      };

      return res.json({ invoices, summary });
    } catch (err) {
      return handleError(res, err, 'Failed to load invoices.');
    }
  }
);

// GET /api/invoices/ready-orders (Billing Clerk ONLY)
router.get(
  '/ready-orders',
  requireAuth,
  requireRole('Billing Clerk'),
  async (req, res) => {
    try {
      const ordersRes = await db.query(`
        WITH ReleaseVerification AS (
          SELECT
            wr.OrderID,
            MAX(wr.DeliveryReceiptNo) AS DeliveryReceiptNo,
            MAX(wr.ReleaseDate) AS ReleaseDate,
            COUNT(ri.ReleaseItemID) AS ReleaseItemCount,
            SUM(CASE WHEN ri.VerifiedKg IS NOT NULL AND ri.IsFlagged = 0 THEN 1 ELSE 0 END) AS VerifiedCount,
            SUM(CASE WHEN ri.IsFlagged = 1 THEN 1 ELSE 0 END) AS FlaggedCount
          FROM dbo.WarehouseRelease AS wr
          INNER JOIN dbo.ReleaseItem AS ri ON ri.ReleaseID = wr.ReleaseID
          GROUP BY wr.OrderID
        )
        SELECT
          o.OrderID,
          o.OrderNo,
          o.OrderDate,
          o.FulfillmentType,
          o.[Status],
          o.ConfirmedAt,
          o.CustomerID,
          c.CustomerCode,
          c.CustomerName,
          c.[Address] AS CustomerAddress,
          c.TIN AS CustomerTIN,
          c.CreditTermDays,
          c.CreditLimit,
          c.IsVATExempt,
          rv.DeliveryReceiptNo,
          rv.ReleaseDate
        FROM dbo.CustomerOrder AS o
        INNER JOIN dbo.Customer AS c ON c.CustomerID = o.CustomerID
        INNER JOIN ReleaseVerification AS rv ON rv.OrderID = o.OrderID
        LEFT JOIN dbo.Invoice AS inv ON inv.OrderID = o.OrderID
        WHERE o.[Status] IN (N'Verified', N'Confirmed')
          AND inv.InvoiceID IS NULL
          AND rv.ReleaseItemCount > 0
          AND rv.VerifiedCount = rv.ReleaseItemCount
          AND rv.FlaggedCount = 0
        ORDER BY o.OrderDate ASC, o.OrderID ASC
      `);

      const orders = ordersRes.recordset;
      if (!orders.length) {
        return res.json({ orders: [] });
      }

      const linesRes = await db.query(`
        SELECT
          wr.OrderID,
          ri.ReleaseItemID,
          ri.OrderItemID,
          oi.ItemID,
          s.ItemCode,
          s.ItemName,
          cat.CategoryName,
          s.OuterDiameterMm,
          s.WallThicknessMm,
          s.LengthM,
          ri.BatchID,
          sb.BatchNo,
          oi.OrderedKg,
          ri.ReportedKg,
          ri.DeliveryReceiptKg,
          ri.VerifiedKg,
          oi.PriceID,
          p.PricePerKg,
          p.EffectiveDate AS PriceEffectiveDate,
          CAST(ROUND(ri.VerifiedKg * p.PricePerKg, 2) AS DECIMAL(14,2)) AS LineTotal
        FROM dbo.ReleaseItem AS ri
        INNER JOIN dbo.WarehouseRelease AS wr ON wr.ReleaseID = ri.ReleaseID
        INNER JOIN dbo.CustomerOrder AS o ON o.OrderID = wr.OrderID
        INNER JOIN dbo.OrderItem AS oi ON oi.OrderItemID = ri.OrderItemID
        INNER JOIN dbo.SteelItem AS s ON s.ItemID = oi.ItemID
        INNER JOIN dbo.ItemCategory AS cat ON cat.CategoryID = s.CategoryID
        INNER JOIN dbo.PriceList AS p ON p.PriceID = oi.PriceID
        LEFT JOIN dbo.StockBatch AS sb ON sb.BatchID = ri.BatchID
        LEFT JOIN dbo.Invoice AS inv ON inv.OrderID = o.OrderID
        WHERE o.[Status] IN (N'Verified', N'Confirmed')
          AND inv.InvoiceID IS NULL
          AND ri.VerifiedKg IS NOT NULL
          AND ri.IsFlagged = 0
        ORDER BY wr.OrderID ASC, ri.ReleaseItemID ASC
      `);

      const linesByOrder = new Map();
      for (const l of linesRes.recordset) {
        if (!linesByOrder.has(l.OrderID)) linesByOrder.set(l.OrderID, []);
        linesByOrder.get(l.OrderID).push(l);
      }

      const readyOrders = orders.map((o) => {
        const lines = linesByOrder.get(o.OrderID) || [];
        const subtotal = round2(lines.reduce((s, l) => s + Number(l.LineTotal || 0), 0));
        const vatRate = o.IsVATExempt ? 0 : 12;
        const vatAmount = round2((subtotal * vatRate) / 100);
        const totalAmount = round2(subtotal + vatAmount);
        return {
          ...o,
          lines,
          Subtotal: subtotal,
          VATRate: vatRate,
          VATAmount: vatAmount,
          TotalAmount: totalAmount,
        };
      });

      return res.json({ orders: readyOrders });
    } catch (err) {
      return handleError(res, err, 'Failed to load orders ready for invoicing.');
    }
  }
);

// GET /api/invoices/:id
router.get(
  '/:id',
  requireAuth,
  requireRole('Billing Clerk', 'Accounting Staff', 'Admin / Management'),
  async (req, res) => {
    try {
      const invoiceId = Number(req.params.id);
      if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
        return res.status(400).json({ error: 'Invalid invoice ID.' });
      }

      const invRes = await db.query(
        `
        SELECT
          b.*,
          c.ContactPerson,
          c.ContactNumber,
          c.Email AS CustomerEmail,
          c.[Address] AS CustomerAddress,
          c.CreditTermDays,
          c.CreditLimit,
          c.IsVATExempt,
          o.OrderNo,
          o.OrderDate,
          o.FulfillmentType,
          s.ReceiptNo,
          s.SaleDate,
          s.PaymentMethod AS SalePaymentMethod,
          CASE WHEN b.OrderID IS NOT NULL THEN N'CustomerOrder' ELSE N'POS Credit Sale' END AS SourceType,
          COALESCE(o.OrderNo, s.ReceiptNo) AS SourceReferenceNo,
          (SELECT TOP (1) wr.DeliveryReceiptNo FROM dbo.WarehouseRelease AS wr WHERE wr.OrderID = b.OrderID ORDER BY wr.ReleaseID DESC) AS DeliveryReceiptNo,
          u.FullName AS IssuedByName
        FROM dbo.vw_InvoiceBalance AS b
        INNER JOIN dbo.Customer AS c ON c.CustomerID = b.CustomerID
        INNER JOIN dbo.UserAccount AS u ON u.UserID = b.IssuedBy
        LEFT JOIN dbo.CustomerOrder AS o ON o.OrderID = b.OrderID
        LEFT JOIN dbo.Sale AS s ON s.SaleID = b.SaleID
        WHERE b.InvoiceID = @InvoiceID
        `,
        { InvoiceID: invoiceId }
      );

      if (!invRes.recordset.length) {
        return res.status(404).json({ error: 'Invoice not found.' });
      }

      const [linesRes, chargesRes, paymentsRes, memosRes, disputesRes] = await Promise.all([
        db.query(
          `
          SELECT
            il.InvoiceLineID,
            il.InvoiceID,
            il.ItemID,
            s.ItemCode,
            s.ItemName,
            cat.CategoryName,
            s.OuterDiameterMm,
            s.WallThicknessMm,
            s.LengthM,
            il.ReleaseItemID,
            ri.BatchID,
            sb.BatchNo,
            ri.ReportedKg,
            ri.DeliveryReceiptKg,
            ri.VerifiedKg,
            il.PriceID,
            p.EffectiveDate AS PriceEffectiveDate,
            il.QuantityKg,
            il.PricePerKg,
            il.LineTotal
          FROM dbo.InvoiceLine AS il
          INNER JOIN dbo.SteelItem AS s ON s.ItemID = il.ItemID
          INNER JOIN dbo.ItemCategory AS cat ON cat.CategoryID = s.CategoryID
          INNER JOIN dbo.PriceList AS p ON p.PriceID = il.PriceID
          LEFT JOIN dbo.ReleaseItem AS ri ON ri.ReleaseItemID = il.ReleaseItemID
          LEFT JOIN dbo.StockBatch AS sb ON sb.BatchID = ri.BatchID
          WHERE il.InvoiceID = @InvoiceID
          ORDER BY il.InvoiceLineID ASC
          `,
          { InvoiceID: invoiceId }
        ),
        db.query(
          `
          SELECT ChargeID, InvoiceID, ChargeType, [Description], Amount
          FROM dbo.InvoiceCharge
          WHERE InvoiceID = @InvoiceID
          ORDER BY ChargeID ASC
          `,
          { InvoiceID: invoiceId }
        ),
        db.query(
          `
          SELECT
            p.PaymentID,
            p.InvoiceID,
            p.PaymentDate,
            p.AmountReceived,
            p.WithholdingTax,
            CAST(p.AmountReceived + p.WithholdingTax AS DECIMAL(14,2)) AS TotalApplied,
            p.PaymentMethod,
            p.ReferenceNo,
            p.RecordedBy,
            u.FullName AS RecordedByName
          FROM dbo.Payment AS p
          INNER JOIN dbo.UserAccount AS u ON u.UserID = p.RecordedBy
          WHERE p.InvoiceID = @InvoiceID
          ORDER BY p.PaymentDate DESC, p.PaymentID DESC
          `,
          { InvoiceID: invoiceId }
        ),
        db.query(
          `
          SELECT
            m.MemoID,
            m.MemoNo,
            m.InvoiceID,
            m.DisputeID,
            m.MemoType,
            m.Amount,
            m.Reason,
            m.IssueDate,
            m.IssuedBy,
            u.FullName AS IssuedByName
          FROM dbo.AdjustmentMemo AS m
          INNER JOIN dbo.UserAccount AS u ON u.UserID = m.IssuedBy
          WHERE m.InvoiceID = @InvoiceID
          ORDER BY m.IssueDate DESC, m.MemoID DESC
          `,
          { InvoiceID: invoiceId }
        ),
        db.query(
          `
          SELECT
            d.DisputeID,
            d.InvoiceID,
            d.DisputeType,
            d.[Description],
            d.[Status],
            d.DateFiled,
            d.DateResolved,
            d.RecordedBy,
            u.FullName AS RecordedByName
          FROM dbo.BillingDispute AS d
          INNER JOIN dbo.UserAccount AS u ON u.UserID = d.RecordedBy
          WHERE d.InvoiceID = @InvoiceID
          ORDER BY d.DateFiled DESC, d.DisputeID DESC
          `,
          { InvoiceID: invoiceId }
        ),
      ]);

      return res.json({
        invoice: invRes.recordset[0],
        lines: linesRes.recordset,
        charges: chargesRes.recordset,
        payments: paymentsRes.recordset,
        memos: memosRes.recordset,
        disputes: disputesRes.recordset,
      });
    } catch (err) {
      return handleError(res, err, 'Failed to load invoice detail.');
    }
  }
);

// POST /api/invoices (Billing Clerk ONLY — REQ019, REQ025–REQ032, REQ092)
router.post(
  '/',
  requireAuth,
  requireRole('Billing Clerk'),
  async (req, res) => {
    try {
      const orderId = Number(pick(req.body, 'orderId', 'OrderID'));
      const invoiceDate =
        cleanStr(pick(req.body, 'invoiceDate', 'InvoiceDate'), 10) || todayIsoDate();
      const rawCharges = pick(req.body, 'charges', 'Charges') || [];

      if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ error: 'Valid orderId is required.' });
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate)) {
        return res.status(400).json({ error: 'InvoiceDate must be in YYYY-MM-DD format.' });
      }
      if (!Array.isArray(rawCharges)) {
        return res.status(400).json({ error: 'charges must be an array.' });
      }

      const charges = rawCharges
        .filter((c) => c && (pick(c, 'amount', 'Amount') !== '' && pick(c, 'amount', 'Amount') !== null && pick(c, 'amount', 'Amount') !== undefined))
        .map((c, idx) => {
          const chargeType = cleanStr(pick(c, 'chargeType', 'ChargeType'), 15);
          const description = cleanStr(pick(c, 'description', 'Description'), 150);
          const amount = round2(Number(pick(c, 'amount', 'Amount')));
          if (!ALLOWED_CHARGE_TYPES.has(chargeType)) {
            const err = new Error(
              `Charge ${idx + 1}: chargeType must be Delivery, Handling, Service, or Other.`
            );
            err.statusCode = 400;
            throw err;
          }
          if (!Number.isFinite(amount) || amount <= 0) {
            const err = new Error(`Charge ${idx + 1}: amount must be greater than 0.`);
            err.statusCode = 400;
            throw err;
          }
          return { chargeType, description, amount };
        });

      const created = await db.withTransaction(async (tx) => {
        const orderRes = await tx.query(
          `
          SELECT
            o.OrderID,
            o.OrderNo,
            o.CustomerID,
            o.[Status],
            c.CustomerCode,
            c.CustomerName,
            c.CreditTermDays,
            c.IsVATExempt,
            inv.InvoiceID AS ExistingInvoiceID
          FROM dbo.CustomerOrder AS o WITH (UPDLOCK, ROWLOCK)
          INNER JOIN dbo.Customer AS c ON c.CustomerID = o.CustomerID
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
        if (order.ExistingInvoiceID || order.Status === 'Invoiced') {
          const err = new Error(`Order ${order.OrderNo} has already been invoiced.`);
          err.statusCode = 409;
          throw err;
        }
        if (order.Status === 'Cancelled') {
          const err = new Error(`Order ${order.OrderNo} is cancelled and cannot be invoiced.`);
          err.statusCode = 400;
          throw err;
        }
        if (order.Status === 'Pending') {
          const err = new Error(`Order ${order.OrderNo} has not been released by Warehouse Staff yet.`);
          err.statusCode = 400;
          throw err;
        }

        // Strict verification gate (REQ019): every OrderItem must have a verified, unflagged ReleaseItem
        const orderItemsCountRes = await tx.query(
          `SELECT COUNT(*) AS TotalOrderItems FROM dbo.OrderItem WHERE OrderID = @OrderID`,
          { OrderID: orderId }
        );
        const totalOrderItems = Number(orderItemsCountRes.recordset[0]?.TotalOrderItems || 0);

        const releaseItemsRes = await tx.query(
          `
          SELECT
            ri.ReleaseItemID,
            ri.OrderItemID,
            oi.ItemID,
            s.ItemCode,
            s.ItemName,
            ri.VerifiedKg,
            ri.IsFlagged,
            oi.PriceID,
            p.PricePerKg
          FROM dbo.ReleaseItem AS ri
          INNER JOIN dbo.WarehouseRelease AS wr ON wr.ReleaseID = ri.ReleaseID
          INNER JOIN dbo.OrderItem AS oi ON oi.OrderItemID = ri.OrderItemID
          INNER JOIN dbo.SteelItem AS s ON s.ItemID = oi.ItemID
          INNER JOIN dbo.PriceList AS p ON p.PriceID = oi.PriceID
          WHERE wr.OrderID = @OrderID
          ORDER BY ri.ReleaseItemID ASC
          `,
          { OrderID: orderId }
        );
        const releaseItems = releaseItemsRes.recordset;

        if (!releaseItems.length) {
          const err = new Error(
            'Cannot issue invoice: no warehouse release items exist for this order (REQ019).'
          );
          err.statusCode = 400;
          throw err;
        }

        const flagged = releaseItems.filter((ri) => Boolean(ri.IsFlagged));
        if (flagged.length) {
          const err = new Error(
            `Cannot issue invoice: ${flagged.length} item(s) have unresolved weight mismatches (REQ019).`
          );
          err.statusCode = 400;
          throw err;
        }

        const unverified = releaseItems.filter((ri) => ri.VerifiedKg === null || Number(ri.VerifiedKg) <= 0);
        if (unverified.length) {
          const err = new Error(
            `Cannot issue invoice: ${unverified.length} item(s) still need weight verification (REQ019).`
          );
          err.statusCode = 400;
          throw err;
        }

        const coveredOrderItems = new Set(releaseItems.map((ri) => Number(ri.OrderItemID)));
        if (coveredOrderItems.size < totalOrderItems) {
          const err = new Error(
            'Cannot issue invoice: not all order items have verified warehouse release records.'
          );
          err.statusCode = 400;
          throw err;
        }

        const linePayloads = releaseItems.map((ri) => {
          const qtyKg = Number(ri.VerifiedKg);
          const pricePerKg = Number(ri.PricePerKg);
          const lineTotal = round2(qtyKg * pricePerKg);
          return {
            itemId: ri.ItemID,
            itemCode: ri.ItemCode,
            itemName: ri.ItemName,
            releaseItemId: ri.ReleaseItemID,
            priceId: ri.PriceID,
            quantityKg: qtyKg,
            pricePerKg,
            lineTotal,
          };
        });

        const subtotal = round2(linePayloads.reduce((s, l) => s + l.lineTotal, 0));
        const chargesTotal = round2(charges.reduce((s, c) => s + c.amount, 0));
        const vatRate = order.IsVATExempt ? 0.0 : 12.0;
        const vatAmount = round2(((subtotal + chargesTotal) * vatRate) / 100);
        const totalAmount = round2(subtotal + chargesTotal + vatAmount);

        const invoiceNo = await generateInvoiceNo(tx, invoiceDate);

        const invInsert = await tx.query(
          `
          INSERT INTO dbo.Invoice (
            InvoiceNo, CustomerID, OrderID, SaleID, InvoiceDate, DueDate,
            Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, IssuedBy
          )
          OUTPUT INSERTED.*
          VALUES (
            @InvoiceNo,
            @CustomerID,
            @OrderID,
            NULL,
            CAST(@InvoiceDate AS DATE),
            DATEADD(DAY, @CreditTermDays, CAST(@InvoiceDate AS DATE)),
            CAST(@Subtotal AS DECIMAL(14,2)),
            CAST(@ChargesTotal AS DECIMAL(14,2)),
            CAST(@VATRate AS DECIMAL(5,2)),
            CAST(@VATAmount AS DECIMAL(14,2)),
            CAST(@TotalAmount AS DECIMAL(14,2)),
            @IssuedBy
          )
          `,
          {
            InvoiceNo: invoiceNo,
            CustomerID: order.CustomerID,
            OrderID: orderId,
            InvoiceDate: invoiceDate,
            CreditTermDays: Number(order.CreditTermDays || 0),
            Subtotal: subtotal,
            ChargesTotal: chargesTotal,
            VATRate: vatRate,
            VATAmount: vatAmount,
            TotalAmount: totalAmount,
            IssuedBy: req.user.userId,
          }
        );
        const insertedInv = invInsert.recordset[0];

        const insertedLines = [];
        for (const l of linePayloads) {
          const lineRes = await tx.query(
            `
            INSERT INTO dbo.InvoiceLine (
              InvoiceID, ItemID, ReleaseItemID, PriceID, QuantityKg, PricePerKg, LineTotal
            )
            OUTPUT INSERTED.*
            VALUES (
              @InvoiceID, @ItemID, @ReleaseItemID, @PriceID,
              CAST(@QuantityKg AS DECIMAL(12,3)),
              CAST(@PricePerKg AS DECIMAL(10,2)),
              CAST(@LineTotal AS DECIMAL(14,2))
            )
            `,
            {
              InvoiceID: insertedInv.InvoiceID,
              ItemID: l.itemId,
              ReleaseItemID: l.releaseItemId,
              PriceID: l.priceId,
              QuantityKg: l.quantityKg,
              PricePerKg: l.pricePerKg,
              LineTotal: l.lineTotal,
            }
          );
          insertedLines.push({
            ...lineRes.recordset[0],
            ItemCode: l.itemCode,
            ItemName: l.itemName,
          });
        }

        const insertedCharges = [];
        for (const c of charges) {
          const chRes = await tx.query(
            `
            INSERT INTO dbo.InvoiceCharge (InvoiceID, ChargeType, [Description], Amount)
            OUTPUT INSERTED.*
            VALUES (@InvoiceID, @ChargeType, @Description, CAST(@Amount AS DECIMAL(14,2)))
            `,
            {
              InvoiceID: insertedInv.InvoiceID,
              ChargeType: c.chargeType,
              Description: c.description,
              Amount: c.amount,
            }
          );
          insertedCharges.push(chRes.recordset[0]);
        }

        await tx.query(
          `UPDATE dbo.CustomerOrder SET [Status] = N'Invoiced' WHERE OrderID = @OrderID`,
          { OrderID: orderId }
        );

        await db.logAudit(
          {
            userId: req.user.userId,
            tableName: 'Invoice',
            recordId: insertedInv.InvoiceID,
            actionType: 'Insert',
            oldValue: { OrderID: orderId, OrderStatus: order.Status },
            newValue: {
              InvoiceID: insertedInv.InvoiceID,
              InvoiceNo: insertedInv.InvoiceNo,
              OrderNo: order.OrderNo,
              CustomerCode: order.CustomerCode,
              Subtotal: subtotal,
              ChargesTotal: chargesTotal,
              VATRate: vatRate,
              VATAmount: vatAmount,
              TotalAmount: totalAmount,
              OrderStatus: 'Invoiced',
            },
          },
          tx
        );

        const viewRes = await tx.query(
          `SELECT * FROM dbo.vw_InvoiceBalance WHERE InvoiceID = @InvoiceID`,
          { InvoiceID: insertedInv.InvoiceID }
        );

        return {
          invoice: {
            ...(viewRes.recordset[0] || insertedInv),
            OrderNo: order.OrderNo,
            IssuedByName: req.user.fullName,
          },
          lines: insertedLines,
          charges: insertedCharges,
        };
      });

      return res.status(201).json(created);
    } catch (err) {
      return handleError(res, err, 'Failed to issue invoice.');
    }
  }
);

// Explicit immutability defense-in-depth alongside SQL trg_Invoice_PreventUpdate (REQ032)
const rejectImmutable = (req, res) =>
  res.status(403).json({
    error: 'Issued invoices are immutable (REQ032). Issue a Credit or Debit Memo instead.',
  });

router.put('/:id', requireAuth, rejectImmutable);
router.patch('/:id', requireAuth, rejectImmutable);
router.delete('/:id', requireAuth, rejectImmutable);

module.exports = router;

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

function parseBool(val, defaultVal = false) {
  if (val === undefined || val === null || val === '') return defaultVal;
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  const s = String(val).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y'].includes(s)) return true;
  if (['0', 'false', 'no', 'n'].includes(s)) return false;
  return defaultVal;
}

/**
 * Compute 12% VAT-Inclusive breakdown (V8, V10):
 * Gross = LineTotalSum + ChargesTotal.
 * If VAT-exempt: VATRate = 0, Subtotal = Gross, VATAmount = 0, TotalAmount = Gross.
 * Else: VATRate = 12, Subtotal (VatableSales) = ROUND(Gross / 1.12, 2), VATAmount = ROUND(Gross - Subtotal, 2), TotalAmount = Gross.
 */
function computeVatInclusive(grossAmount, isVatExempt) {
  const gross = round2(grossAmount);
  if (isVatExempt) {
    return {
      vatRate: 0.0,
      subtotal: gross,
      vatAmount: 0.0,
      totalAmount: gross,
    };
  }
  const subtotal = round2(gross / 1.12);
  const vatAmount = round2(gross - subtotal);
  return {
    vatRate: 12.0,
    subtotal,
    vatAmount,
    totalAmount: gross,
  };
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
    return res.status(409).json({ error: 'This delivery receipt or sale has already been invoiced.' });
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
          c.CreditLimit,
          c.IsVATExempt,
          b.OrderID,
          o.OrderNo,
          b.ReleaseID,
          b.DeliveryReceiptNo,
          b.DRDate,
          b.SaleID,
          s.ReceiptNo,
          CASE WHEN b.OrderID IS NOT NULL THEN N'CustomerOrder' ELSE N'POS Credit Sale' END AS SourceType,
          COALESCE(b.DeliveryReceiptNo, o.OrderNo, s.ReceiptNo) AS SourceReferenceNo,
          b.InvoiceDate,
          b.DueDate,
          b.DeliveryAddress,
          b.SalesmanName,
          b.Subtotal,
          b.ChargesTotal,
          b.VATRate,
          b.VATAmount,
          b.TotalAmount,
          b.InvoiceWithholdingTax,
          b.PaymentWithholdingTotal,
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
            OR b.DeliveryReceiptNo LIKE N'%' + @Query + N'%'
            OR o.OrderNo LIKE N'%' + @Query + N'%'
            OR s.ReceiptNo LIKE N'%' + @Query + N'%'
            OR b.DeliveryAddress LIKE N'%' + @Query + N'%'
            OR b.SalesmanName LIKE N'%' + @Query + N'%'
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
        totalInvoiceWithholding: round2(
          invoices.reduce((s, i) => s + Number(i.InvoiceWithholdingTax || 0), 0)
        ),
        totalPaymentWithholding: round2(
          invoices.reduce((s, i) => s + Number(i.PaymentWithholdingTotal || 0), 0)
        ),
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

// Shared handler for GET /api/invoices/ready-to-invoice (and legacy alias /ready-orders)
// V15: Returns verified, uninvoiced WarehouseReleases (1 Sales Invoice per DR)
async function handleReadyToInvoice(req, res) {
  try {
    const releasesRes = await db.query(`
      WITH ReleaseVerification AS (
        SELECT
          wr.ReleaseID,
          COUNT(ri.ReleaseItemID) AS ReleaseItemCount,
          SUM(CASE WHEN ri.VerifiedKg IS NOT NULL AND ri.VerifiedKg > 0 AND ri.IsFlagged = 0 THEN 1 ELSE 0 END) AS VerifiedCount,
          SUM(CASE WHEN ri.IsFlagged = 1 THEN 1 ELSE 0 END) AS FlaggedCount
        FROM dbo.WarehouseRelease AS wr
        INNER JOIN dbo.ReleaseItem AS ri ON ri.ReleaseID = wr.ReleaseID
        GROUP BY wr.ReleaseID
      ),
      OrderReleaseTotals AS (
        SELECT
          OrderID,
          COUNT(*) AS TotalReleasesOnOrder
        FROM dbo.WarehouseRelease
        GROUP BY OrderID
      )
      SELECT
        wr.ReleaseID,
        wr.DeliveryReceiptNo,
        wr.ReleaseDate,
        CONVERT(VARCHAR(10), CAST(wr.ReleaseDate AS DATE), 23) AS DRDate,
        CONVERT(VARCHAR(10), DATEADD(DAY, c.CreditTermDays, CAST(wr.ReleaseDate AS DATE)), 23) AS SuggestedDueDate,
        wr.ReleasedBy,
        ru.FullName AS ReleasedByName,
        o.OrderID,
        o.OrderNo,
        o.OrderDate,
        o.FulfillmentType,
        o.[Status],
        o.[Status] AS OrderStatus,
        o.DeliveryAddress,
        o.SalesmanName,
        o.ConfirmedAt,
        o.CustomerID,
        c.CustomerCode,
        c.CustomerName,
        c.[Address] AS CustomerAddress,
        c.TIN AS CustomerTIN,
        c.CreditTermDays,
        c.CreditLimit,
        c.IsVATExempt,
        ISNULL(ort.TotalReleasesOnOrder, 1) AS TotalReleasesOnOrder
      FROM dbo.WarehouseRelease AS wr
      INNER JOIN dbo.CustomerOrder AS o ON o.OrderID = wr.OrderID
      INNER JOIN dbo.Customer AS c ON c.CustomerID = o.CustomerID
      INNER JOIN dbo.UserAccount AS ru ON ru.UserID = wr.ReleasedBy
      INNER JOIN ReleaseVerification AS rv ON rv.ReleaseID = wr.ReleaseID
      LEFT JOIN OrderReleaseTotals AS ort ON ort.OrderID = o.OrderID
      LEFT JOIN dbo.Invoice AS inv ON inv.ReleaseID = wr.ReleaseID
      WHERE o.[Status] <> N'Cancelled'
        AND inv.InvoiceID IS NULL
        AND rv.ReleaseItemCount > 0
        AND rv.VerifiedCount = rv.ReleaseItemCount
        AND rv.FlaggedCount = 0
      ORDER BY CAST(wr.ReleaseDate AS DATE) ASC, wr.ReleaseID ASC
    `);

    const releases = releasesRes.recordset;
    if (!releases.length) {
      return res.json({ releases: [], orders: [] });
    }

    const linesRes = await db.query(`
      SELECT
        wr.ReleaseID,
        wr.OrderID,
        ri.ReleaseItemID,
        ri.OrderItemID,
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
        ri.BatchID,
        sb.BatchNo,
        oi.OrderedQty,
        oi.DiscountPct,
        ri.ReportedKg,
        ri.DeliveryReceiptKg,
        ri.VerifiedKg,
        ri.VerifiedKg AS Quantity,
        oi.PriceID,
        p.UnitPrice AS ListUnitPrice,
        CAST(ROUND(p.UnitPrice * (1.0 - (oi.DiscountPct / 100.0)), 2) AS DECIMAL(10,2)) AS UnitPrice,
        p.EffectiveDate AS PriceEffectiveDate,
        CAST(
          ROUND(ri.VerifiedKg * ROUND(p.UnitPrice * (1.0 - (oi.DiscountPct / 100.0)), 2), 2)
          AS DECIMAL(14,2)
        ) AS LineTotal
      FROM dbo.ReleaseItem AS ri
      INNER JOIN dbo.WarehouseRelease AS wr ON wr.ReleaseID = ri.ReleaseID
      INNER JOIN dbo.CustomerOrder AS o ON o.OrderID = wr.OrderID
      INNER JOIN dbo.OrderItem AS oi ON oi.OrderItemID = ri.OrderItemID
      INNER JOIN dbo.SteelItem AS s ON s.ItemID = oi.ItemID
      INNER JOIN dbo.ItemCategory AS cat ON cat.CategoryID = s.CategoryID
      INNER JOIN dbo.PriceList AS p ON p.PriceID = oi.PriceID
      LEFT JOIN dbo.StockBatch AS sb ON sb.BatchID = ri.BatchID
      LEFT JOIN dbo.Invoice AS inv ON inv.ReleaseID = wr.ReleaseID
      WHERE o.[Status] <> N'Cancelled'
        AND inv.InvoiceID IS NULL
        AND ri.VerifiedKg IS NOT NULL
        AND ri.VerifiedKg > 0
        AND ri.IsFlagged = 0
      ORDER BY wr.ReleaseID ASC, ri.ReleaseItemID ASC
    `);

    const linesByRelease = new Map();
    for (const l of linesRes.recordset) {
      if (!linesByRelease.has(l.ReleaseID)) linesByRelease.set(l.ReleaseID, []);
      linesByRelease.get(l.ReleaseID).push(l);
    }

    const readyReleases = releases.map((r) => {
      const lines = linesByRelease.get(r.ReleaseID) || [];
      const grossTotal = round2(lines.reduce((s, l) => s + Number(l.LineTotal || 0), 0));
      const vat = computeVatInclusive(grossTotal, Boolean(r.IsVATExempt));
      const suggestedEwt1Pct = round2(vat.subtotal * 0.01);
      const netCollectibleWithEwt = round2(vat.totalAmount - suggestedEwt1Pct);

      return {
        ...r,
        lines,
        items: lines,
        GrossTotal: grossTotal,
        Subtotal: vat.subtotal,
        VatableSales: vat.subtotal,
        VATRate: vat.vatRate,
        VATAmount: vat.vatAmount,
        TotalAmount: vat.totalAmount,
        SuggestedEWT1Pct: suggestedEwt1Pct,
        NetCollectibleWithEWT: netCollectibleWithEwt,
      };
    });

    return res.json({ releases: readyReleases, orders: readyReleases });
  } catch (err) {
    return handleError(res, err, 'Failed to load verified delivery receipts ready for invoicing.');
  }
}

// GET /api/invoices/ready-to-invoice (Billing Clerk, Admin / Management)
router.get(
  '/ready-to-invoice',
  requireAuth,
  requireRole('Billing Clerk', 'Admin / Management'),
  handleReadyToInvoice
);

// GET /api/invoices/ready-orders (backward-compatible alias)
router.get(
  '/ready-orders',
  requireAuth,
  requireRole('Billing Clerk', 'Admin / Management'),
  handleReadyToInvoice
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
          wr.ReleaseDate,
          s.ReceiptNo,
          s.SaleDate,
          s.PaymentMethod AS SalePaymentMethod,
          CASE WHEN b.OrderID IS NOT NULL THEN N'CustomerOrder' ELSE N'POS Credit Sale' END AS SourceType,
          COALESCE(b.DeliveryReceiptNo, o.OrderNo, s.ReceiptNo) AS SourceReferenceNo,
          u.FullName AS IssuedByName
        FROM dbo.vw_InvoiceBalance AS b
        INNER JOIN dbo.Customer AS c ON c.CustomerID = b.CustomerID
        INNER JOIN dbo.UserAccount AS u ON u.UserID = b.IssuedBy
        LEFT JOIN dbo.CustomerOrder AS o ON o.OrderID = b.OrderID
        LEFT JOIN dbo.WarehouseRelease AS wr ON wr.ReleaseID = b.ReleaseID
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
            s.BillingUnit,
            s.NominalSize,
            s.ScheduleGauge,
            s.EndType,
            s.LengthM,
            s.StandardWeightKg,
            il.ReleaseItemID,
            ri.BatchID,
            sb.BatchNo,
            ri.ReportedKg,
            ri.DeliveryReceiptKg,
            ri.VerifiedKg,
            ISNULL(oi.DiscountPct, CAST(0.00 AS DECIMAL(5,2))) AS DiscountPct,
            il.PriceID,
            p.UnitPrice AS ListUnitPrice,
            p.EffectiveDate AS PriceEffectiveDate,
            il.Quantity,
            il.UnitPrice,
            il.LineTotal
          FROM dbo.InvoiceLine AS il
          INNER JOIN dbo.SteelItem AS s ON s.ItemID = il.ItemID
          INNER JOIN dbo.ItemCategory AS cat ON cat.CategoryID = s.CategoryID
          INNER JOIN dbo.PriceList AS p ON p.PriceID = il.PriceID
          LEFT JOIN dbo.ReleaseItem AS ri ON ri.ReleaseItemID = il.ReleaseItemID
          LEFT JOIN dbo.OrderItem AS oi ON oi.OrderItemID = ri.OrderItemID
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

// POST /api/invoices (Billing Clerk ONLY — V8 VAT-Inclusive, V11 1% EWT, V15 1 Invoice per DR, V16 DueDate from DRDate)
router.post(
  '/',
  requireAuth,
  requireRole('Billing Clerk'),
  async (req, res) => {
    try {
      const rawReleaseId = pick(req.body, 'releaseId', 'ReleaseID');
      const rawOrderId = pick(req.body, 'orderId', 'OrderID');
      const requestedReleaseId =
        rawReleaseId !== undefined && rawReleaseId !== null && String(rawReleaseId).trim() !== ''
          ? Number(rawReleaseId)
          : null;
      const requestedOrderId =
        rawOrderId !== undefined && rawOrderId !== null && String(rawOrderId).trim() !== ''
          ? Number(rawOrderId)
          : null;

      const invoiceDate =
        cleanStr(pick(req.body, 'invoiceDate', 'InvoiceDate'), 10) || todayIsoDate();
      const rawDeliveryAddress = pick(req.body, 'deliveryAddress', 'DeliveryAddress');
      const rawSalesmanName = pick(req.body, 'salesmanName', 'SalesmanName');
      const rawCharges = pick(req.body, 'charges', 'Charges') || [];
      const applyEwt = parseBool(pick(req.body, 'applyEwt', 'applyEWT', 'ApplyEWT'), false);
      const rawWht = pick(req.body, 'withholdingTax', 'WithholdingTax');
      const hasExplicitWht =
        rawWht !== undefined && rawWht !== null && String(rawWht).trim() !== '';
      const explicitWht = hasExplicitWht ? round2(Number(rawWht)) : null;

      if (requestedReleaseId === null && requestedOrderId === null) {
        return res.status(400).json({ error: 'Either releaseId or orderId is required.' });
      }
      if (requestedReleaseId !== null && (!Number.isInteger(requestedReleaseId) || requestedReleaseId <= 0)) {
        return res.status(400).json({ error: 'Invalid releaseId.' });
      }
      if (requestedOrderId !== null && (!Number.isInteger(requestedOrderId) || requestedOrderId <= 0)) {
        return res.status(400).json({ error: 'Invalid orderId.' });
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate)) {
        return res.status(400).json({ error: 'InvoiceDate must be in YYYY-MM-DD format.' });
      }
      if (!Array.isArray(rawCharges)) {
        return res.status(400).json({ error: 'charges must be an array.' });
      }
      if (hasExplicitWht && (!Number.isFinite(explicitWht) || explicitWht < 0)) {
        return res.status(400).json({ error: 'WithholdingTax must be a non-negative number.' });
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
        // Resolve target ReleaseID (directly via releaseId, or single verified uninvoiced DR for orderId)
        let targetReleaseId = requestedReleaseId;

        if (targetReleaseId === null) {
          const orderCheck = await tx.query(
            `SELECT OrderID, OrderNo, [Status] FROM dbo.CustomerOrder WITH (UPDLOCK, ROWLOCK) WHERE OrderID = @OrderID`,
            { OrderID: requestedOrderId }
          );
          if (!orderCheck.recordset.length) {
            const err = new Error('Order not found.');
            err.statusCode = 404;
            throw err;
          }
          const ordRow = orderCheck.recordset[0];
          if (ordRow.Status === 'Cancelled') {
            const err = new Error(`Order ${ordRow.OrderNo} is cancelled and cannot be invoiced.`);
            err.statusCode = 400;
            throw err;
          }
          if (ordRow.Status === 'Pending') {
            const err = new Error(`Order ${ordRow.OrderNo} has not been released by Warehouse Staff yet.`);
            err.statusCode = 400;
            throw err;
          }

          const relCandidates = await tx.query(
            `
            SELECT
              wr.ReleaseID,
              wr.DeliveryReceiptNo,
              inv.InvoiceID AS ExistingInvoiceID,
              COUNT(ri.ReleaseItemID) AS ItemCount,
              SUM(CASE WHEN ri.VerifiedKg IS NOT NULL AND ri.VerifiedKg > 0 AND ri.IsFlagged = 0 THEN 1 ELSE 0 END) AS VerifiedCount,
              SUM(CASE WHEN ri.IsFlagged = 1 THEN 1 ELSE 0 END) AS FlaggedCount
            FROM dbo.WarehouseRelease AS wr
            LEFT JOIN dbo.ReleaseItem AS ri ON ri.ReleaseID = wr.ReleaseID
            LEFT JOIN dbo.Invoice AS inv ON inv.ReleaseID = wr.ReleaseID
            WHERE wr.OrderID = @OrderID
            GROUP BY wr.ReleaseID, wr.DeliveryReceiptNo, inv.InvoiceID
            ORDER BY wr.ReleaseID ASC
            `,
            { OrderID: requestedOrderId }
          );
          const allRels = relCandidates.recordset;
          if (!allRels.length) {
            const err = new Error(
              'Cannot issue invoice: no warehouse release exists for this order (REQ019).'
            );
            err.statusCode = 400;
            throw err;
          }

          const uninvoicedRels = allRels.filter((r) => !r.ExistingInvoiceID);
          if (!uninvoicedRels.length) {
            const err = new Error(`All delivery receipts for Order ${ordRow.OrderNo} have already been invoiced.`);
            err.statusCode = 409;
            throw err;
          }

          const verifiedUninvoiced = uninvoicedRels.filter(
            (r) =>
              Number(r.ItemCount) > 0 &&
              Number(r.VerifiedCount) === Number(r.ItemCount) &&
              Number(r.FlaggedCount) === 0
          );

          if (verifiedUninvoiced.length > 1) {
            const err = new Error(
              `Order ${ordRow.OrderNo} has ${verifiedUninvoiced.length} verified uninvoiced delivery receipts. Specify releaseId to invoice one DR at a time (V15).`
            );
            err.statusCode = 400;
            throw err;
          }
          if (verifiedUninvoiced.length === 0) {
            const anyFlagged = uninvoicedRels.some((r) => Number(r.FlaggedCount) > 0);
            const err = new Error(
              anyFlagged
                ? 'Cannot issue invoice: unresolved quantity/weight mismatches exist on this order (REQ019).'
                : 'Cannot issue invoice: warehouse release still requires quantity/weight verification (REQ019).'
            );
            err.statusCode = 400;
            throw err;
          }

          targetReleaseId = Number(verifiedUninvoiced[0].ReleaseID);
        }

        // Lock target WarehouseRelease & parent CustomerOrder
        const relHeaderRes = await tx.query(
          `
          SELECT
            wr.ReleaseID,
            wr.OrderID,
            wr.DeliveryReceiptNo,
            wr.ReleaseDate,
            CONVERT(VARCHAR(10), CAST(wr.ReleaseDate AS DATE), 23) AS DRDateStr,
            o.OrderNo,
            o.CustomerID,
            o.[Status] AS OrderStatus,
            o.DeliveryAddress AS OrderDeliveryAddress,
            o.SalesmanName AS OrderSalesmanName,
            c.CustomerCode,
            c.CustomerName,
            c.CreditTermDays,
            c.IsVATExempt,
            inv.InvoiceID AS ExistingInvoiceID
          FROM dbo.WarehouseRelease AS wr WITH (UPDLOCK, ROWLOCK)
          INNER JOIN dbo.CustomerOrder AS o WITH (UPDLOCK, ROWLOCK) ON o.OrderID = wr.OrderID
          INNER JOIN dbo.Customer AS c ON c.CustomerID = o.CustomerID
          LEFT JOIN dbo.Invoice AS inv ON inv.ReleaseID = wr.ReleaseID
          WHERE wr.ReleaseID = @ReleaseID
          `,
          { ReleaseID: targetReleaseId }
        );

        if (!relHeaderRes.recordset.length) {
          const err = new Error('Warehouse release (Delivery Receipt) not found.');
          err.statusCode = 404;
          throw err;
        }
        const relHeader = relHeaderRes.recordset[0];
        const orderId = Number(relHeader.OrderID);

        if (requestedOrderId !== null && requestedOrderId !== orderId) {
          const err = new Error(`ReleaseID ${targetReleaseId} does not belong to OrderID ${requestedOrderId}.`);
          err.statusCode = 400;
          throw err;
        }
        if (relHeader.ExistingInvoiceID) {
          const err = new Error(
            `Delivery Receipt ${relHeader.DeliveryReceiptNo || '#' + targetReleaseId} has already been invoiced.`
          );
          err.statusCode = 409;
          throw err;
        }
        if (relHeader.OrderStatus === 'Cancelled') {
          const err = new Error(`Order ${relHeader.OrderNo} is cancelled and cannot be invoiced.`);
          err.statusCode = 400;
          throw err;
        }

        // Strict verification gate (REQ019): every ReleaseItem on THIS DR must be verified and unflagged
        const releaseItemsRes = await tx.query(
          `
          SELECT
            ri.ReleaseItemID,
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
            oi.DiscountPct,
            ri.VerifiedKg,
            ri.IsFlagged,
            oi.PriceID,
            p.UnitPrice AS ListUnitPrice
          FROM dbo.ReleaseItem AS ri
          INNER JOIN dbo.OrderItem AS oi ON oi.OrderItemID = ri.OrderItemID
          INNER JOIN dbo.SteelItem AS s ON s.ItemID = oi.ItemID
          INNER JOIN dbo.PriceList AS p ON p.PriceID = oi.PriceID
          WHERE ri.ReleaseID = @ReleaseID
          ORDER BY ri.ReleaseItemID ASC
          `,
          { ReleaseID: targetReleaseId }
        );
        const releaseItems = releaseItemsRes.recordset;

        if (!releaseItems.length) {
          const err = new Error(
            'Cannot issue invoice: no release items exist for this delivery receipt (REQ019).'
          );
          err.statusCode = 400;
          throw err;
        }

        const flagged = releaseItems.filter((ri) => Boolean(ri.IsFlagged));
        if (flagged.length) {
          const err = new Error(
            `Cannot issue invoice: ${flagged.length} item(s) have unresolved quantity/weight mismatches (REQ019).`
          );
          err.statusCode = 400;
          throw err;
        }

        const unverified = releaseItems.filter((ri) => ri.VerifiedKg === null || Number(ri.VerifiedKg) <= 0);
        if (unverified.length) {
          const err = new Error(
            `Cannot issue invoice: ${unverified.length} item(s) still need quantity/weight verification (REQ019).`
          );
          err.statusCode = 400;
          throw err;
        }

        const linePayloads = releaseItems.map((ri) => {
          const quantity = Number(ri.VerifiedKg);
          const discountPct = Number(ri.DiscountPct || 0);
          const listUnitPrice = Number(ri.ListUnitPrice);
          const unitPrice = round2(listUnitPrice * (1 - discountPct / 100));
          const lineTotal = round2(quantity * unitPrice);
          return {
            itemId: ri.ItemID,
            itemCode: ri.ItemCode,
            itemName: ri.ItemName,
            billingUnit: ri.BillingUnit,
            nominalSize: ri.NominalSize,
            scheduleGauge: ri.ScheduleGauge,
            endType: ri.EndType,
            lengthM: ri.LengthM,
            standardWeightKg: ri.StandardWeightKg,
            discountPct,
            listUnitPrice,
            releaseItemId: ri.ReleaseItemID,
            priceId: ri.PriceID,
            quantity,
            unitPrice,
            lineTotal,
          };
        });

        const linesGross = round2(linePayloads.reduce((s, l) => s + l.lineTotal, 0));
        const chargesTotal = round2(charges.reduce((s, c) => s + c.amount, 0));
        const grossTotal = round2(linesGross + chargesTotal);

        // V8 / V10: 12% VAT-Inclusive extraction (or 0% for VAT-Exempt)
        const vat = computeVatInclusive(grossTotal, Boolean(relHeader.IsVATExempt));

        // V11: Optional 1% EWT (Goods) computed on VatableSales (Subtotal) per BIR rules
        const withholdingTax = hasExplicitWht
          ? explicitWht
          : applyEwt
          ? round2(vat.subtotal * 0.01)
          : 0.0;

        if (withholdingTax > vat.totalAmount) {
          const err = new Error(
            `WithholdingTax (PHP ${withholdingTax.toFixed(2)}) cannot exceed Invoice TotalAmount (PHP ${vat.totalAmount.toFixed(2)}).`
          );
          err.statusCode = 400;
          throw err;
        }

        const drDateStr = relHeader.DRDateStr;
        const invoiceNo = await generateInvoiceNo(tx, invoiceDate);
        const deliveryAddress =
          rawDeliveryAddress !== undefined && rawDeliveryAddress !== null
            ? cleanStr(rawDeliveryAddress, 255)
            : relHeader.OrderDeliveryAddress || null;
        const salesmanName =
          rawSalesmanName !== undefined && rawSalesmanName !== null
            ? cleanStr(rawSalesmanName, 100)
            : relHeader.OrderSalesmanName || null;

        // V16: DueDate = DATEADD(DAY, CreditTermDays, DRDate)
        const invInsert = await tx.query(
          `
          INSERT INTO dbo.Invoice (
            InvoiceNo, CustomerID, OrderID, ReleaseID, SaleID,
            DRDate, InvoiceDate, DueDate, DeliveryAddress, SalesmanName,
            Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, WithholdingTax, IssuedBy
          )
          OUTPUT INSERTED.*
          VALUES (
            @InvoiceNo,
            @CustomerID,
            @OrderID,
            @ReleaseID,
            NULL,
            CAST(@DRDate AS DATE),
            CAST(@InvoiceDate AS DATE),
            DATEADD(DAY, @CreditTermDays, CAST(@DRDate AS DATE)),
            @DeliveryAddress,
            @SalesmanName,
            CAST(@Subtotal AS DECIMAL(14,2)),
            CAST(@ChargesTotal AS DECIMAL(14,2)),
            CAST(@VATRate AS DECIMAL(5,2)),
            CAST(@VATAmount AS DECIMAL(14,2)),
            CAST(@TotalAmount AS DECIMAL(14,2)),
            CAST(@WithholdingTax AS DECIMAL(14,2)),
            @IssuedBy
          )
          `,
          {
            InvoiceNo: invoiceNo,
            CustomerID: relHeader.CustomerID,
            OrderID: orderId,
            ReleaseID: targetReleaseId,
            DRDate: drDateStr,
            InvoiceDate: invoiceDate,
            CreditTermDays: Number(relHeader.CreditTermDays || 0),
            DeliveryAddress: deliveryAddress,
            SalesmanName: salesmanName,
            Subtotal: vat.subtotal,
            ChargesTotal: chargesTotal,
            VATRate: vat.vatRate,
            VATAmount: vat.vatAmount,
            TotalAmount: vat.totalAmount,
            WithholdingTax: withholdingTax,
            IssuedBy: req.user.userId,
          }
        );
        const insertedInv = invInsert.recordset[0];

        const insertedLines = [];
        for (const l of linePayloads) {
          const lineRes = await tx.query(
            `
            INSERT INTO dbo.InvoiceLine (
              InvoiceID, ItemID, ReleaseItemID, PriceID, Quantity, UnitPrice, LineTotal
            )
            OUTPUT INSERTED.*
            VALUES (
              @InvoiceID, @ItemID, @ReleaseItemID, @PriceID,
              CAST(@Quantity AS DECIMAL(12,3)),
              CAST(@UnitPrice AS DECIMAL(10,2)),
              CAST(@LineTotal AS DECIMAL(14,2))
            )
            `,
            {
              InvoiceID: insertedInv.InvoiceID,
              ItemID: l.itemId,
              ReleaseItemID: l.releaseItemId,
              PriceID: l.priceId,
              Quantity: l.quantity,
              UnitPrice: l.unitPrice,
              LineTotal: l.lineTotal,
            }
          );
          insertedLines.push({
            ...lineRes.recordset[0],
            ItemCode: l.itemCode,
            ItemName: l.itemName,
            BillingUnit: l.billingUnit,
            NominalSize: l.nominalSize,
            ScheduleGauge: l.scheduleGauge,
            DiscountPct: l.discountPct,
            ListUnitPrice: l.listUnitPrice,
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

        // V15: Update Order status to 'Invoiced' ONLY when all releases are invoiced AND full order qty is covered
        const completionRes = await tx.query(
          `
          WITH RelPerItem AS (
            SELECT
              ri.OrderItemID,
              CAST(ISNULL(SUM(ri.ReportedKg), 0) AS DECIMAL(12,3)) AS ReleasedQty
            FROM dbo.ReleaseItem AS ri
            INNER JOIN dbo.WarehouseRelease AS wr ON wr.ReleaseID = ri.ReleaseID
            WHERE wr.OrderID = @OrderID
            GROUP BY ri.OrderItemID
          )
          SELECT
            (
              SELECT COUNT(*)
              FROM dbo.WarehouseRelease AS wr
              LEFT JOIN dbo.Invoice AS i ON i.ReleaseID = wr.ReleaseID
              WHERE wr.OrderID = @OrderID AND i.InvoiceID IS NULL
            ) AS UninvoicedReleaseCount,
            (
              SELECT COUNT(*)
              FROM dbo.OrderItem AS oi
              INNER JOIN dbo.SteelItem AS s ON s.ItemID = oi.ItemID
              LEFT JOIN RelPerItem AS r ON r.OrderItemID = oi.OrderItemID
              WHERE oi.OrderID = @OrderID
                AND (
                  (s.BillingUnit = N'Piece' AND ISNULL(r.ReleasedQty, 0) + 0.001 < oi.OrderedQty)
                  OR (s.BillingUnit = N'Kg' AND ISNULL(r.ReleasedQty, 0) < oi.OrderedQty * 0.95)
                )
            ) AS UncoveredItemCount
          `,
          { OrderID: orderId }
        );
        const comp = completionRes.recordset[0] || {};
        const isOrderFullyInvoiced =
          Number(comp.UninvoicedReleaseCount || 0) === 0 &&
          Number(comp.UncoveredItemCount || 0) === 0;

        const nextOrderStatus = isOrderFullyInvoiced ? 'Invoiced' : relHeader.OrderStatus;
        if (isOrderFullyInvoiced) {
          await tx.query(
            `UPDATE dbo.CustomerOrder SET [Status] = N'Invoiced' WHERE OrderID = @OrderID`,
            { OrderID: orderId }
          );
        }

        await db.logAudit(
          {
            userId: req.user.userId,
            tableName: 'Invoice',
            recordId: insertedInv.InvoiceID,
            actionType: 'Insert',
            oldValue: { OrderID: orderId, ReleaseID: targetReleaseId, OrderStatus: relHeader.OrderStatus },
            newValue: {
              InvoiceID: insertedInv.InvoiceID,
              InvoiceNo: insertedInv.InvoiceNo,
              OrderNo: relHeader.OrderNo,
              ReleaseID: targetReleaseId,
              DeliveryReceiptNo: relHeader.DeliveryReceiptNo,
              DRDate: drDateStr,
              DeliveryAddress: deliveryAddress,
              SalesmanName: salesmanName,
              CustomerCode: relHeader.CustomerCode,
              Subtotal: vat.subtotal,
              ChargesTotal: chargesTotal,
              VATRate: vat.vatRate,
              VATAmount: vat.vatAmount,
              TotalAmount: vat.totalAmount,
              WithholdingTax: withholdingTax,
              OrderStatus: nextOrderStatus,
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
            OrderNo: relHeader.OrderNo,
            IssuedByName: req.user.fullName,
          },
          lines: insertedLines,
          charges: insertedCharges,
          orderStatus: nextOrderStatus,
          isOrderFullyInvoiced,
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

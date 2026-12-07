'use strict';

const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const ALLOWED_METHODS = new Set([
  'Cash',
  'Dated Check',
  'PDC',
  'Bank Transfer',
  'GCash/Maya',
  'Other',
]);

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
  if (num === 547) {
    return res.status(400).json({ error: err.message || 'Constraint validation failed.' });
  }
  if (err.statusCode) {
    return res.status(err.statusCode).json({ error: err.message });
  }
  console.error('[routes/payments]', err);
  return res.status(500).json({ error: fallbackMsg || 'Internal server error.' });
}

// GET /api/payments
router.get(
  '/payments',
  requireAuth,
  requireRole('Accounting Staff', 'Admin / Management', 'Billing Clerk'),
  async (req, res) => {
    try {
      const invoiceId = req.query.invoiceId ? Number(req.query.invoiceId) : null;
      const customerId = req.query.customerId ? Number(req.query.customerId) : null;
      const methodRaw = cleanStr(req.query.paymentMethod, 25);
      const paymentMethod = methodRaw && methodRaw.toLowerCase() !== 'all' ? methodRaw : null;
      const q = cleanStr(req.query.q, 100);
      const fromDate = cleanStr(req.query.from, 10);
      const toDate = cleanStr(req.query.to, 10);

      const result = await db.query(
        `
        SELECT
          p.PaymentID,
          p.InvoiceID,
          i.InvoiceNo,
          i.ReleaseID,
          i.DRDate,
          i.WithholdingTax AS InvoiceWithholdingTax,
          i.CustomerID,
          c.CustomerCode,
          c.CustomerName,
          p.PaymentDate,
          p.AmountReceived,
          p.WithholdingTax,
          CAST(p.AmountReceived + p.WithholdingTax AS DECIMAL(14,2)) AS TotalApplied,
          p.PaymentMethod,
          p.ReferenceNo,
          p.RecordedBy,
          u.FullName AS RecordedByName
        FROM dbo.Payment AS p
        INNER JOIN dbo.Invoice AS i ON i.InvoiceID = p.InvoiceID
        INNER JOIN dbo.Customer AS c ON c.CustomerID = i.CustomerID
        INNER JOIN dbo.UserAccount AS u ON u.UserID = p.RecordedBy
        WHERE (@InvoiceID IS NULL OR p.InvoiceID = @InvoiceID)
          AND (@CustomerID IS NULL OR i.CustomerID = @CustomerID)
          AND (@PaymentMethod IS NULL OR p.PaymentMethod = @PaymentMethod)
          AND (@FromDate IS NULL OR p.PaymentDate >= CAST(@FromDate AS DATE))
          AND (@ToDate IS NULL OR p.PaymentDate <= CAST(@ToDate AS DATE))
          AND (
            @Query IS NULL
            OR i.InvoiceNo LIKE N'%' + @Query + N'%'
            OR c.CustomerName LIKE N'%' + @Query + N'%'
            OR c.CustomerCode LIKE N'%' + @Query + N'%'
            OR p.ReferenceNo LIKE N'%' + @Query + N'%'
          )
        ORDER BY p.PaymentDate DESC, p.PaymentID DESC
        `,
        {
          InvoiceID: Number.isInteger(invoiceId) && invoiceId > 0 ? invoiceId : null,
          CustomerID: Number.isInteger(customerId) && customerId > 0 ? customerId : null,
          PaymentMethod: paymentMethod,
          FromDate: fromDate && /^\d{4}-\d{2}-\d{2}$/.test(fromDate) ? fromDate : null,
          ToDate: toDate && /^\d{4}-\d{2}-\d{2}$/.test(toDate) ? toDate : null,
          Query: q,
        }
      );

      const payments = result.recordset;
      const summary = {
        count: payments.length,
        totalReceived: round2(payments.reduce((s, p) => s + Number(p.AmountReceived || 0), 0)),
        totalWithholding: round2(payments.reduce((s, p) => s + Number(p.WithholdingTax || 0), 0)),
        totalApplied: round2(payments.reduce((s, p) => s + Number(p.TotalApplied || 0), 0)),
      };

      return res.json({ payments, summary });
    } catch (err) {
      return handleError(res, err, 'Failed to load payments.');
    }
  }
);

// POST /api/payments (Accounting Staff ONLY — REQ033, REQ034, REQ092)
router.post(
  '/payments',
  requireAuth,
  requireRole('Accounting Staff'),
  async (req, res) => {
    try {
      const invoiceId = Number(pick(req.body, 'invoiceId', 'InvoiceID'));
      const paymentDate =
        cleanStr(pick(req.body, 'paymentDate', 'PaymentDate'), 10) || todayIsoDate();
      const rawAmount = pick(req.body, 'amountReceived', 'AmountReceived');
      const rawWht = pick(req.body, 'withholdingTax', 'WithholdingTax');
      const amountReceived =
        rawAmount === undefined || rawAmount === null || rawAmount === '' ? 0 : round2(Number(rawAmount));
      const withholdingTax =
        rawWht === undefined || rawWht === null || rawWht === '' ? 0 : round2(Number(rawWht));
      const paymentMethod = cleanStr(pick(req.body, 'paymentMethod', 'PaymentMethod'), 25);
      const referenceNo = cleanStr(pick(req.body, 'referenceNo', 'ReferenceNo'), 50);

      if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
        return res.status(400).json({ error: 'Valid invoiceId is required.' });
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentDate)) {
        return res.status(400).json({ error: 'PaymentDate must be in YYYY-MM-DD format.' });
      }
      if (!Number.isFinite(amountReceived) || amountReceived < 0) {
        return res.status(400).json({ error: 'AmountReceived must be a non-negative number.' });
      }
      if (!Number.isFinite(withholdingTax) || withholdingTax < 0) {
        return res.status(400).json({ error: 'WithholdingTax must be a non-negative number.' });
      }
      const totalApplied = round2(amountReceived + withholdingTax);
      if (totalApplied <= 0) {
        return res
          .status(400)
          .json({ error: 'AmountReceived + WithholdingTax must be greater than 0.' });
      }
      if (!ALLOWED_METHODS.has(paymentMethod)) {
        return res.status(400).json({
          error:
            'PaymentMethod must be Cash, Dated Check, PDC, Bank Transfer, GCash/Maya, or Other.',
        });
      }

      const result = await db.withTransaction(async (tx) => {
        // Lock Invoice row to serialize concurrent payments
        const lockRes = await tx.query(
          `SELECT InvoiceID, InvoiceNo FROM dbo.Invoice WITH (UPDLOCK, ROWLOCK) WHERE InvoiceID = @InvoiceID`,
          { InvoiceID: invoiceId }
        );
        if (!lockRes.recordset.length) {
          const err = new Error('Invoice not found.');
          err.statusCode = 404;
          throw err;
        }

        const balRes = await tx.query(
          `SELECT * FROM dbo.vw_InvoiceBalance WHERE InvoiceID = @InvoiceID`,
          { InvoiceID: invoiceId }
        );
        const currentInv = balRes.recordset[0];
        const remaining = round2(Number(currentInv.RemainingBalance || 0));

        if (remaining <= 0) {
          const err = new Error(`Invoice ${currentInv.InvoiceNo} is already fully paid.`);
          err.statusCode = 400;
          throw err;
        }
        if (totalApplied > round2(remaining + 0.01)) {
          const err = new Error(
            `Total applied (PHP ${totalApplied.toFixed(2)}) exceeds remaining balance (PHP ${remaining.toFixed(2)}) on ${currentInv.InvoiceNo}.`
          );
          err.statusCode = 400;
          throw err;
        }

        const payInsert = await tx.query(
          `
          INSERT INTO dbo.Payment (
            InvoiceID, PaymentDate, AmountReceived, WithholdingTax,
            PaymentMethod, ReferenceNo, RecordedBy
          )
          OUTPUT INSERTED.*
          VALUES (
            @InvoiceID,
            CAST(@PaymentDate AS DATE),
            CAST(@AmountReceived AS DECIMAL(14,2)),
            CAST(@WithholdingTax AS DECIMAL(14,2)),
            @PaymentMethod,
            @ReferenceNo,
            @RecordedBy
          )
          `,
          {
            InvoiceID: invoiceId,
            PaymentDate: paymentDate,
            AmountReceived: amountReceived,
            WithholdingTax: withholdingTax,
            PaymentMethod: paymentMethod,
            ReferenceNo: referenceNo,
            RecordedBy: req.user.userId,
          }
        );
        const payment = payInsert.recordset[0];

        const updatedRes = await tx.query(
          `SELECT * FROM dbo.vw_InvoiceBalance WHERE InvoiceID = @InvoiceID`,
          { InvoiceID: invoiceId }
        );
        const updatedInv = updatedRes.recordset[0];

        await db.logAudit(
          {
            userId: req.user.userId,
            tableName: 'Payment',
            recordId: payment.PaymentID,
            actionType: 'Insert',
            oldValue: {
              InvoiceNo: currentInv.InvoiceNo,
              RemainingBalance: remaining,
              PaymentStatus: currentInv.PaymentStatus,
            },
            newValue: {
              PaymentID: payment.PaymentID,
              InvoiceID: invoiceId,
              InvoiceNo: currentInv.InvoiceNo,
              PaymentDate: paymentDate,
              AmountReceived: amountReceived,
              WithholdingTax: withholdingTax,
              PaymentMethod: paymentMethod,
              ReferenceNo: referenceNo,
              NewRemainingBalance: Number(updatedInv.RemainingBalance),
              NewPaymentStatus: updatedInv.PaymentStatus,
            },
          },
          tx
        );

        return {
          payment: {
            ...payment,
            InvoiceNo: currentInv.InvoiceNo,
            CustomerName: currentInv.CustomerName,
            TotalApplied: totalApplied,
            RecordedByName: req.user.fullName,
          },
          invoice: updatedInv,
        };
      });

      return res.status(201).json(result);
    } catch (err) {
      return handleError(res, err, 'Failed to record payment.');
    }
  }
);

// GET /api/receivables/aging (Accounting Staff, Admin / Management, Billing Clerk)
router.get(
  '/receivables/aging',
  requireAuth,
  requireRole('Accounting Staff', 'Admin / Management', 'Billing Clerk'),
  async (req, res) => {
    try {
      const customerId = req.query.customerId ? Number(req.query.customerId) : null;

      const result = await db.query(
        `
        SELECT
          CustomerID,
          CustomerCode,
          CustomerName,
          CreditTermDays,
          CreditLimit,
          IsVATExempt,
          InvoiceID,
          InvoiceNo,
          ReleaseID,
          DeliveryReceiptNo,
          DRDate,
          InvoiceDate,
          DueDate,
          TotalAmount,
          InvoiceWithholdingTax,
          WithholdingTotal,
          RemainingBalance,
          DaysOverdue,
          PaymentStatus,
          AgingBucket,
          CurrentBucket,
          Bucket1To30,
          Bucket31To60,
          Bucket61To90,
          BucketOver90
        FROM dbo.vw_ReceivablesAging
        WHERE (@CustomerID IS NULL OR CustomerID = @CustomerID)
        ORDER BY DaysOverdue DESC, DueDate ASC, InvoiceID ASC
        `,
        {
          CustomerID: Number.isInteger(customerId) && customerId > 0 ? customerId : null,
        }
      );

      const rows = result.recordset;

      const bucketDefs = [
        { key: 'current', label: 'Current', field: 'CurrentBucket', sqlBucket: 'Current' },
        { key: '1-30', label: '1-30 Days', field: 'Bucket1To30', sqlBucket: '1-30 Days' },
        { key: '31-60', label: '31-60 Days', field: 'Bucket31To60', sqlBucket: '31-60 Days' },
        { key: '61-90', label: '61-90 Days', field: 'Bucket61To90', sqlBucket: '61-90 Days' },
        { key: 'over90', label: 'Over 90 Days', field: 'BucketOver90', sqlBucket: '90+ Days' },
      ];

      const buckets = bucketDefs.map((b) => {
        const matching = rows.filter((r) => r.AgingBucket === b.sqlBucket);
        const amount = round2(rows.reduce((s, r) => s + Number(r[b.field] || 0), 0));
        return {
          key: b.key,
          label: b.label,
          sqlBucket: b.sqlBucket,
          amount,
          count: matching.length,
        };
      });

      const custMap = new Map();
      for (const r of rows) {
        if (!custMap.has(r.CustomerID)) {
          custMap.set(r.CustomerID, {
            CustomerID: r.CustomerID,
            CustomerCode: r.CustomerCode,
            CustomerName: r.CustomerName,
            CreditTermDays: r.CreditTermDays,
            CreditLimit:
              r.CreditLimit === null || r.CreditLimit === undefined
                ? null
                : Number(r.CreditLimit),
            IsVATExempt: Boolean(r.IsVATExempt),
            invoiceCount: 0,
            current: 0,
            days1to30: 0,
            days31to60: 0,
            days61to90: 0,
            over90: 0,
            totalBalance: 0,
            maxDaysOverdue: 0,
          });
        }
        const entry = custMap.get(r.CustomerID);
        entry.invoiceCount += 1;
        entry.current = round2(entry.current + Number(r.CurrentBucket || 0));
        entry.days1to30 = round2(entry.days1to30 + Number(r.Bucket1To30 || 0));
        entry.days31to60 = round2(entry.days31to60 + Number(r.Bucket31To60 || 0));
        entry.days61to90 = round2(entry.days61to90 + Number(r.Bucket61To90 || 0));
        entry.over90 = round2(entry.over90 + Number(r.BucketOver90 || 0));
        entry.totalBalance = round2(entry.totalBalance + Number(r.RemainingBalance || 0));
        entry.maxDaysOverdue = Math.max(entry.maxDaysOverdue, Number(r.DaysOverdue || 0));
      }

      const customers = Array.from(custMap.values()).sort((a, b) => b.totalBalance - a.totalBalance);

      const totals = {
        totalReceivables: round2(rows.reduce((s, r) => s + Number(r.RemainingBalance || 0), 0)),
        current: buckets[0].amount,
        days1to30: buckets[1].amount,
        days31to60: buckets[2].amount,
        days61to90: buckets[3].amount,
        over90: buckets[4].amount,
        overdueTotal: round2(buckets[1].amount + buckets[2].amount + buckets[3].amount + buckets[4].amount),
        invoiceCount: rows.length,
        customerCount: customers.length,
      };

      return res.json({
        generatedAt: new Date().toISOString(),
        rows,
        buckets,
        totals,
        customers,
      });
    } catch (err) {
      return handleError(res, err, 'Failed to generate receivables aging report.');
    }
  }
);

// GET /api/receivables/soa/:customerId (Accounting Staff, Admin / Management — REQ039)
router.get(
  '/receivables/soa/:customerId',
  requireAuth,
  requireRole('Accounting Staff', 'Admin / Management'),
  async (req, res) => {
    try {
      const customerId = Number(req.params.customerId);
      if (!Number.isInteger(customerId) || customerId <= 0) {
        return res.status(400).json({ error: 'Valid customerId is required.' });
      }

      const custRes = await db.query(
        `SELECT * FROM dbo.Customer WHERE CustomerID = @CustomerID`,
        { CustomerID: customerId }
      );
      if (!custRes.recordset.length) {
        return res.status(404).json({ error: 'Customer not found.' });
      }
      const customer = custRes.recordset[0];

      const [invoicesRes, paymentsRes, memosRes, agingRes] = await Promise.all([
        db.query(
          `
          SELECT
            b.*,
            COALESCE(o.OrderNo, s.ReceiptNo) AS SourceReferenceNo,
            CASE WHEN b.OrderID IS NOT NULL THEN N'CustomerOrder' ELSE N'POS Credit Sale' END AS SourceType
          FROM dbo.vw_InvoiceBalance AS b
          LEFT JOIN dbo.CustomerOrder AS o ON o.OrderID = b.OrderID
          LEFT JOIN dbo.Sale AS s ON s.SaleID = b.SaleID
          WHERE b.CustomerID = @CustomerID
          ORDER BY b.InvoiceDate ASC, b.InvoiceID ASC
          `,
          { CustomerID: customerId }
        ),
        db.query(
          `
          SELECT
            p.PaymentID,
            p.InvoiceID,
            i.InvoiceNo,
            p.PaymentDate,
            p.AmountReceived,
            p.WithholdingTax,
            CAST(p.AmountReceived + p.WithholdingTax AS DECIMAL(14,2)) AS TotalApplied,
            p.PaymentMethod,
            p.ReferenceNo,
            u.FullName AS RecordedByName
          FROM dbo.Payment AS p
          INNER JOIN dbo.Invoice AS i ON i.InvoiceID = p.InvoiceID
          INNER JOIN dbo.UserAccount AS u ON u.UserID = p.RecordedBy
          WHERE i.CustomerID = @CustomerID
          ORDER BY p.PaymentDate ASC, p.PaymentID ASC
          `,
          { CustomerID: customerId }
        ),
        db.query(
          `
          SELECT
            m.MemoID,
            m.MemoNo,
            m.InvoiceID,
            i.InvoiceNo,
            m.DisputeID,
            m.MemoType,
            m.Amount,
            m.Reason,
            m.IssueDate,
            u.FullName AS IssuedByName
          FROM dbo.AdjustmentMemo AS m
          INNER JOIN dbo.Invoice AS i ON i.InvoiceID = m.InvoiceID
          INNER JOIN dbo.UserAccount AS u ON u.UserID = m.IssuedBy
          WHERE i.CustomerID = @CustomerID
          ORDER BY m.IssueDate ASC, m.MemoID ASC
          `,
          { CustomerID: customerId }
        ),
        db.query(
          `
          SELECT
            CAST(ISNULL(SUM(CurrentBucket), 0) AS DECIMAL(14,2)) AS CurrentBucket,
            CAST(ISNULL(SUM(Bucket1To30), 0) AS DECIMAL(14,2)) AS Bucket1To30,
            CAST(ISNULL(SUM(Bucket31To60), 0) AS DECIMAL(14,2)) AS Bucket31To60,
            CAST(ISNULL(SUM(Bucket61To90), 0) AS DECIMAL(14,2)) AS Bucket61To90,
            CAST(ISNULL(SUM(BucketOver90), 0) AS DECIMAL(14,2)) AS BucketOver90,
            CAST(ISNULL(SUM(RemainingBalance), 0) AS DECIMAL(14,2)) AS TotalOutstanding
          FROM dbo.vw_ReceivablesAging
          WHERE CustomerID = @CustomerID
          `,
          { CustomerID: customerId }
        ),
      ]);

      const invoices = invoicesRes.recordset;
      const payments = paymentsRes.recordset;
      const memos = memosRes.recordset;
      const ag = agingRes.recordset[0] || {};

      const aging = {
        current: round2(Number(ag.CurrentBucket || 0)),
        days1to30: round2(Number(ag.Bucket1To30 || 0)),
        days31to60: round2(Number(ag.Bucket31To60 || 0)),
        days61to90: round2(Number(ag.Bucket61To90 || 0)),
        days1To30: round2(Number(ag.Bucket1To30 || 0)),
        days31To60: round2(Number(ag.Bucket31To60 || 0)),
        days61To90: round2(Number(ag.Bucket61To90 || 0)),
        over90: round2(Number(ag.BucketOver90 || 0)),
        CurrentBucket: round2(Number(ag.CurrentBucket || 0)),
        Bucket1To30: round2(Number(ag.Bucket1To30 || 0)),
        Bucket31To60: round2(Number(ag.Bucket31To60 || 0)),
        Bucket61To90: round2(Number(ag.Bucket61To90 || 0)),
        BucketOver90: round2(Number(ag.BucketOver90 || 0)),
        totalOutstanding: round2(Number(ag.TotalOutstanding || 0)),
      };

      const summary = {
        invoiceCount: invoices.length,
        openInvoiceCount: invoices.filter((i) => Number(i.RemainingBalance) > 0).length,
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
        totalOutstanding: aging.totalOutstanding,
        overdueAmount: round2(aging.days1to30 + aging.days31to60 + aging.days61to90 + aging.over90),
      };

      return res.json({
        generatedAt: new Date().toISOString(),
        customer,
        invoices,
        payments,
        memos,
        aging,
        totalOutstanding: aging.totalOutstanding,
        summary,
      });
    } catch (err) {
      return handleError(res, err, 'Failed to generate customer Statement of Account.');
    }
  }
);

module.exports = router;

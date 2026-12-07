'use strict';

const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const ALLOWED_DISPUTE_TYPES = new Set(['Quantity', 'Price']);
const ALLOWED_MEMO_TYPES = new Set(['Credit', 'Debit']);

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

function toIsoDate(val) {
  if (!val) return null;
  if (val instanceof Date) {
    return val.toISOString().slice(0, 10);
  }
  return String(val).slice(0, 10);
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
    return res.status(409).json({ error: 'Memo number conflict. Please retry.' });
  }
  if (num === 547) {
    return res.status(400).json({ error: err.message || 'Constraint validation failed.' });
  }
  if (err.statusCode) {
    return res.status(err.statusCode).json({ error: err.message });
  }
  console.error('[routes/disputes]', err);
  return res.status(500).json({ error: fallbackMsg || 'Internal server error.' });
}

async function generateMemoNo(tx, memoType, issueDateStr) {
  const year = String(issueDateStr || todayIsoDate()).slice(0, 4);
  const typePrefix = memoType === 'Credit' ? 'CM' : 'DM';
  const prefix = `${typePrefix}-${year}-`;

  const res = await tx.query(
    `
    SELECT ISNULL(MAX(
      CASE
        WHEN MemoNo LIKE @Prefix + N'%' THEN TRY_CAST(SUBSTRING(MemoNo, LEN(@Prefix) + 1, 10) AS INT)
        ELSE NULL
      END
    ), 0) AS MaxSeq
    FROM dbo.AdjustmentMemo WITH (UPDLOCK, HOLDLOCK)
    `,
    { Prefix: prefix }
  );

  let seq = Number(res.recordset[0]?.MaxSeq || 0) + 1;
  while (true) {
    const candidate = `${prefix}${String(seq).padStart(4, '0')}`;
    const exists = await tx.query(
      `SELECT 1 AS ExistsFlag FROM dbo.AdjustmentMemo WHERE MemoNo = @MemoNo`,
      { MemoNo: candidate }
    );
    if (!exists.recordset.length) return candidate;
    seq += 1;
  }
}

// GET /api/disputes
router.get(
  '/disputes',
  requireAuth,
  requireRole('Billing Clerk', 'Accounting Staff', 'Admin / Management'),
  async (req, res) => {
    try {
      const statusRaw = cleanStr(req.query.status, 20);
      const status = statusRaw && statusRaw.toLowerCase() !== 'all' ? statusRaw : null;
      const invoiceId = req.query.invoiceId ? Number(req.query.invoiceId) : null;
      const q = cleanStr(req.query.q, 100);

      const [disputesRes, memosRes] = await Promise.all([
        db.query(
          `
          SELECT
            d.DisputeID,
            d.InvoiceID,
            b.InvoiceNo,
            b.DeliveryReceiptNo,
            b.CustomerID,
            b.CustomerCode,
            b.CustomerName,
            b.TotalAmount AS InvoiceTotalAmount,
            b.InvoiceWithholdingTax,
            b.WithholdingTotal,
            b.RemainingBalance AS InvoiceRemainingBalance,
            b.PaymentStatus AS InvoicePaymentStatus,
            d.DisputeType,
            d.[Description],
            d.[Status],
            d.DateFiled,
            d.DateResolved,
            d.RecordedBy,
            u.FullName AS RecordedByName
          FROM dbo.BillingDispute AS d
          INNER JOIN dbo.vw_InvoiceBalance AS b ON b.InvoiceID = d.InvoiceID
          INNER JOIN dbo.UserAccount AS u ON u.UserID = d.RecordedBy
          WHERE (@Status IS NULL OR d.[Status] = @Status)
            AND (@InvoiceID IS NULL OR d.InvoiceID = @InvoiceID)
            AND (
              @Query IS NULL
              OR b.InvoiceNo LIKE N'%' + @Query + N'%'
              OR b.CustomerName LIKE N'%' + @Query + N'%'
              OR b.CustomerCode LIKE N'%' + @Query + N'%'
              OR d.[Description] LIKE N'%' + @Query + N'%'
            )
          ORDER BY
            CASE WHEN d.[Status] = N'Open' THEN 0 ELSE 1 END ASC,
            d.DateFiled DESC,
            d.DisputeID DESC
          `,
          {
            Status: status,
            InvoiceID: Number.isInteger(invoiceId) && invoiceId > 0 ? invoiceId : null,
            Query: q,
          }
        ),
        db.query(`
          SELECT
            m.MemoID,
            m.MemoNo,
            m.InvoiceID,
            m.DisputeID,
            m.MemoType,
            m.Amount,
            m.Reason,
            m.IssueDate,
            u.FullName AS IssuedByName
          FROM dbo.AdjustmentMemo AS m
          INNER JOIN dbo.UserAccount AS u ON u.UserID = m.IssuedBy
          WHERE m.DisputeID IS NOT NULL
          ORDER BY m.IssueDate DESC, m.MemoID DESC
        `),
      ]);

      const memosByDispute = new Map();
      for (const m of memosRes.recordset) {
        if (!memosByDispute.has(m.DisputeID)) memosByDispute.set(m.DisputeID, []);
        memosByDispute.get(m.DisputeID).push(m);
      }

      const disputes = disputesRes.recordset.map((d) => ({
        ...d,
        memos: memosByDispute.get(d.DisputeID) || [],
      }));

      const summary = {
        total: disputes.length,
        openCount: disputes.filter((d) => d.Status === 'Open').length,
        resolvedCount: disputes.filter((d) => d.Status === 'Resolved').length,
      };

      return res.json({ disputes, summary });
    } catch (err) {
      return handleError(res, err, 'Failed to load billing disputes.');
    }
  }
);

// POST /api/disputes (Intake logging: Billing Clerk, Accounting Staff, Admin / Management — V14)
router.post(
  '/disputes',
  requireAuth,
  requireRole('Billing Clerk', 'Accounting Staff', 'Admin / Management'),
  async (req, res) => {
    try {
      const invoiceId = Number(pick(req.body, 'invoiceId', 'InvoiceID'));
      const disputeType = cleanStr(pick(req.body, 'disputeType', 'DisputeType'), 10);
      const description = cleanStr(pick(req.body, 'description', 'Description'), 500);
      const dateFiled = cleanStr(pick(req.body, 'dateFiled', 'DateFiled'), 10) || todayIsoDate();

      if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
        return res.status(400).json({ error: 'Valid invoiceId is required.' });
      }
      if (!ALLOWED_DISPUTE_TYPES.has(disputeType)) {
        return res.status(400).json({ error: 'DisputeType must be Quantity or Price.' });
      }
      if (!description) {
        return res.status(400).json({ error: 'Dispute description is required.' });
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateFiled)) {
        return res.status(400).json({ error: 'DateFiled must be in YYYY-MM-DD format.' });
      }

      const created = await db.withTransaction(async (tx) => {
        const invRes = await tx.query(
          `SELECT InvoiceID, InvoiceNo, CustomerName FROM dbo.vw_InvoiceBalance WHERE InvoiceID = @InvoiceID`,
          { InvoiceID: invoiceId }
        );
        if (!invRes.recordset.length) {
          const err = new Error('Invoice not found.');
          err.statusCode = 404;
          throw err;
        }
        const inv = invRes.recordset[0];

        const insRes = await tx.query(
          `
          INSERT INTO dbo.BillingDispute (
            InvoiceID, DisputeType, [Description], [Status], DateFiled, DateResolved, RecordedBy
          )
          OUTPUT INSERTED.*
          VALUES (
            @InvoiceID, @DisputeType, @Description, N'Open', CAST(@DateFiled AS DATE), NULL, @RecordedBy
          )
          `,
          {
            InvoiceID: invoiceId,
            DisputeType: disputeType,
            Description: description,
            DateFiled: dateFiled,
            RecordedBy: req.user.userId,
          }
        );
        const dispute = insRes.recordset[0];

        await db.logAudit(
          {
            userId: req.user.userId,
            tableName: 'BillingDispute',
            recordId: dispute.DisputeID,
            actionType: 'Insert',
            oldValue: null,
            newValue: {
              DisputeID: dispute.DisputeID,
              InvoiceNo: inv.InvoiceNo,
              DisputeType: disputeType,
              DateFiled: dateFiled,
              Description: description,
            },
          },
          tx
        );

        return {
          ...dispute,
          InvoiceNo: inv.InvoiceNo,
          CustomerName: inv.CustomerName,
          RecordedByName: req.user.fullName,
          memos: [],
        };
      });

      return res.status(201).json({ dispute: created });
    } catch (err) {
      return handleError(res, err, 'Failed to file billing dispute.');
    }
  }
);

// PATCH /api/disputes/:id/resolve (Accounting Staff & Admin / Management ONLY — V14 RBAC; Billing Clerk 403)
router.patch(
  '/disputes/:id/resolve',
  requireAuth,
  requireRole('Accounting Staff', 'Admin / Management'),
  async (req, res) => {
    try {
      const disputeId = Number(req.params.id);
      if (!Number.isInteger(disputeId) || disputeId <= 0) {
        return res.status(400).json({ error: 'Invalid dispute ID.' });
      }

      const rawDateResolved = cleanStr(pick(req.body, 'dateResolved', 'DateResolved'), 10);
      if (rawDateResolved && !/^\d{4}-\d{2}-\d{2}$/.test(rawDateResolved)) {
        return res.status(400).json({ error: 'DateResolved must be in YYYY-MM-DD format.' });
      }

      const updated = await db.withTransaction(async (tx) => {
        const existingRes = await tx.query(
          `
          SELECT d.*, i.InvoiceNo
          FROM dbo.BillingDispute AS d
          INNER JOIN dbo.Invoice AS i ON i.InvoiceID = d.InvoiceID
          WHERE d.DisputeID = @DisputeID
          `,
          { DisputeID: disputeId }
        );
        if (!existingRes.recordset.length) {
          const err = new Error('Billing dispute not found.');
          err.statusCode = 404;
          throw err;
        }
        const existing = existingRes.recordset[0];
        if (existing.Status === 'Resolved') {
          const err = new Error('This billing dispute is already resolved.');
          err.statusCode = 400;
          throw err;
        }

        const filedDate = toIsoDate(existing.DateFiled);
        let dateResolved = rawDateResolved || todayIsoDate();
        if (!rawDateResolved && filedDate && dateResolved < filedDate) {
          dateResolved = filedDate;
        }
        if (filedDate && dateResolved < filedDate) {
          const err = new Error(`DateResolved (${dateResolved}) cannot be earlier than DateFiled (${filedDate}).`);
          err.statusCode = 400;
          throw err;
        }

        const updRes = await tx.query(
          `
          UPDATE dbo.BillingDispute
          SET [Status] = N'Resolved', DateResolved = CAST(@DateResolved AS DATE)
          OUTPUT INSERTED.*
          WHERE DisputeID = @DisputeID
          `,
          { DisputeID: disputeId, DateResolved: dateResolved }
        );
        const resolved = updRes.recordset[0];

        await db.logAudit(
          {
            userId: req.user.userId,
            tableName: 'BillingDispute',
            recordId: disputeId,
            actionType: 'Update',
            oldValue: {
              InvoiceNo: existing.InvoiceNo,
              Status: existing.Status,
              DateResolved: existing.DateResolved,
            },
            newValue: {
              InvoiceNo: existing.InvoiceNo,
              Status: resolved.Status,
              DateResolved: dateResolved,
            },
          },
          tx
        );

        return { ...resolved, InvoiceNo: existing.InvoiceNo };
      });

      return res.json({ dispute: updated });
    } catch (err) {
      return handleError(res, err, 'Failed to resolve billing dispute.');
    }
  }
);

// GET /api/memos
router.get(
  '/memos',
  requireAuth,
  requireRole('Billing Clerk', 'Accounting Staff', 'Admin / Management'),
  async (req, res) => {
    try {
      const typeRaw = cleanStr(req.query.memoType, 10);
      const memoType = typeRaw && typeRaw.toLowerCase() !== 'all' ? typeRaw : null;
      const invoiceId = req.query.invoiceId ? Number(req.query.invoiceId) : null;
      const q = cleanStr(req.query.q, 100);

      const result = await db.query(
        `
        SELECT
          m.MemoID,
          m.MemoNo,
          m.InvoiceID,
          b.InvoiceNo,
          b.DeliveryReceiptNo,
          b.CustomerID,
          b.CustomerCode,
          b.CustomerName,
          b.TotalAmount AS InvoiceTotalAmount,
          b.InvoiceWithholdingTax,
          b.WithholdingTotal,
          b.RemainingBalance AS InvoiceRemainingBalance,
          b.PaymentStatus AS InvoicePaymentStatus,
          m.DisputeID,
          d.DisputeType,
          d.[Status] AS DisputeStatus,
          m.MemoType,
          m.Amount,
          m.Reason,
          m.IssueDate,
          m.IssuedBy,
          u.FullName AS IssuedByName
        FROM dbo.AdjustmentMemo AS m
        INNER JOIN dbo.vw_InvoiceBalance AS b ON b.InvoiceID = m.InvoiceID
        INNER JOIN dbo.UserAccount AS u ON u.UserID = m.IssuedBy
        LEFT JOIN dbo.BillingDispute AS d ON d.DisputeID = m.DisputeID
        WHERE (@MemoType IS NULL OR m.MemoType = @MemoType)
          AND (@InvoiceID IS NULL OR m.InvoiceID = @InvoiceID)
          AND (
            @Query IS NULL
            OR m.MemoNo LIKE N'%' + @Query + N'%'
            OR b.InvoiceNo LIKE N'%' + @Query + N'%'
            OR b.CustomerName LIKE N'%' + @Query + N'%'
            OR m.Reason LIKE N'%' + @Query + N'%'
          )
        ORDER BY m.IssueDate DESC, m.MemoID DESC
        `,
        {
          MemoType: memoType,
          InvoiceID: Number.isInteger(invoiceId) && invoiceId > 0 ? invoiceId : null,
          Query: q,
        }
      );

      const memos = result.recordset;
      const credits = memos.filter((m) => m.MemoType === 'Credit');
      const debits = memos.filter((m) => m.MemoType === 'Debit');

      return res.json({
        memos,
        summary: {
          total: memos.length,
          creditCount: credits.length,
          debitCount: debits.length,
          totalCreditAmount: round2(credits.reduce((s, m) => s + Number(m.Amount || 0), 0)),
          totalDebitAmount: round2(debits.reduce((s, m) => s + Number(m.Amount || 0), 0)),
        },
      });
    } catch (err) {
      return handleError(res, err, 'Failed to load adjustment memos.');
    }
  }
);

// POST /api/memos (Accounting Staff & Admin / Management ONLY — V14 RBAC; Billing Clerk 403)
router.post(
  '/memos',
  requireAuth,
  requireRole('Accounting Staff', 'Admin / Management'),
  async (req, res) => {
    try {
      const invoiceId = Number(pick(req.body, 'invoiceId', 'InvoiceID'));
      const rawDisputeId = pick(req.body, 'disputeId', 'DisputeID');
      const disputeId =
        rawDisputeId === undefined || rawDisputeId === null || rawDisputeId === ''
          ? null
          : Number(rawDisputeId);
      const memoType = cleanStr(pick(req.body, 'memoType', 'MemoType'), 6);
      const amount = round2(Number(pick(req.body, 'amount', 'Amount')));
      const reason = cleanStr(pick(req.body, 'reason', 'Reason'), 255);
      const issueDate = cleanStr(pick(req.body, 'issueDate', 'IssueDate'), 10) || todayIsoDate();

      if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
        return res.status(400).json({ error: 'Valid invoiceId is required.' });
      }
      if (disputeId !== null && (!Number.isInteger(disputeId) || disputeId <= 0)) {
        return res.status(400).json({ error: 'Invalid disputeId.' });
      }
      if (!ALLOWED_MEMO_TYPES.has(memoType)) {
        return res.status(400).json({ error: 'MemoType must be Credit or Debit.' });
      }
      if (!Number.isFinite(amount) || amount <= 0) {
        return res.status(400).json({ error: 'Amount must be greater than 0.' });
      }
      if (!reason) {
        return res.status(400).json({ error: 'A clear Reason is required for every Credit/Debit Memo.' });
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(issueDate)) {
        return res.status(400).json({ error: 'IssueDate must be in YYYY-MM-DD format.' });
      }

      const result = await db.withTransaction(async (tx) => {
        const invRes = await tx.query(
          `SELECT * FROM dbo.vw_InvoiceBalance WHERE InvoiceID = @InvoiceID`,
          { InvoiceID: invoiceId }
        );
        if (!invRes.recordset.length) {
          const err = new Error('Invoice not found.');
          err.statusCode = 404;
          throw err;
        }
        const beforeInv = invRes.recordset[0];

        if (disputeId !== null) {
          const dispRes = await tx.query(
            `SELECT DisputeID, InvoiceID FROM dbo.BillingDispute WHERE DisputeID = @DisputeID`,
            { DisputeID: disputeId }
          );
          if (!dispRes.recordset.length) {
            const err = new Error('Referenced billing dispute not found.');
            err.statusCode = 404;
            throw err;
          }
          if (Number(dispRes.recordset[0].InvoiceID) !== invoiceId) {
            const err = new Error('Referenced billing dispute does not belong to the selected invoice.');
            err.statusCode = 400;
            throw err;
          }
        }

        const memoNo = await generateMemoNo(tx, memoType, issueDate);

        const insRes = await tx.query(
          `
          INSERT INTO dbo.AdjustmentMemo (
            MemoNo, InvoiceID, DisputeID, MemoType, Amount, Reason, IssueDate, IssuedBy
          )
          OUTPUT INSERTED.*
          VALUES (
            @MemoNo, @InvoiceID, @DisputeID, @MemoType,
            CAST(@Amount AS DECIMAL(14,2)),
            @Reason,
            CAST(@IssueDate AS DATE),
            @IssuedBy
          )
          `,
          {
            MemoNo: memoNo,
            InvoiceID: invoiceId,
            DisputeID: disputeId,
            MemoType: memoType,
            Amount: amount,
            Reason: reason,
            IssueDate: issueDate,
            IssuedBy: req.user.userId,
          }
        );
        const memo = insRes.recordset[0];

        const afterRes = await tx.query(
          `SELECT * FROM dbo.vw_InvoiceBalance WHERE InvoiceID = @InvoiceID`,
          { InvoiceID: invoiceId }
        );
        const afterInv = afterRes.recordset[0];

        await db.logAudit(
          {
            userId: req.user.userId,
            tableName: 'AdjustmentMemo',
            recordId: memo.MemoID,
            actionType: 'Insert',
            oldValue: {
              InvoiceNo: beforeInv.InvoiceNo,
              RemainingBalance: Number(beforeInv.RemainingBalance),
              PaymentStatus: beforeInv.PaymentStatus,
            },
            newValue: {
              MemoID: memo.MemoID,
              MemoNo: memo.MemoNo,
              InvoiceNo: beforeInv.InvoiceNo,
              DisputeID: disputeId,
              MemoType: memoType,
              Amount: amount,
              Reason: reason,
              NewRemainingBalance: Number(afterInv.RemainingBalance),
              NewPaymentStatus: afterInv.PaymentStatus,
            },
          },
          tx
        );

        return {
          memo: {
            ...memo,
            InvoiceNo: beforeInv.InvoiceNo,
            CustomerName: beforeInv.CustomerName,
            IssuedByName: req.user.fullName,
          },
          invoice: afterInv,
        };
      });

      return res.status(201).json(result);
    } catch (err) {
      return handleError(res, err, 'Failed to issue adjustment memo.');
    }
  }
);

module.exports = router;

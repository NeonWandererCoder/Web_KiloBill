'use strict';

const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const ALLOWED_TERMS = new Set([0, 15, 30, 60]);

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

function parseBool(val, defaultVal = false) {
  if (val === undefined || val === null || val === '') return defaultVal;
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  const s = String(val).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'exempt'].includes(s)) return true;
  if (['0', 'false', 'no', 'n'].includes(s)) return false;
  return defaultVal;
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
    return res.status(409).json({ error: 'A customer with this Customer Code already exists.' });
  }
  if (num === 547) {
    return res.status(400).json({ error: err.message || 'Constraint validation failed.' });
  }
  if (err.statusCode) {
    return res.status(err.statusCode).json({ error: err.message });
  }
  console.error('[routes/customers]', err);
  return res.status(500).json({ error: fallbackMsg || 'Internal server error.' });
}

async function generateCustomerCode(tx) {
  const res = await tx.query(`
    SELECT ISNULL(MAX(
      CASE
        WHEN CustomerCode LIKE N'CUST-%' THEN TRY_CAST(SUBSTRING(CustomerCode, 6, 15) AS INT)
        WHEN CustomerCode LIKE N'C-%'    THEN TRY_CAST(SUBSTRING(CustomerCode, 3, 15) AS INT)
        ELSE NULL
      END
    ), 0) AS MaxSeq
    FROM dbo.Customer WITH (UPDLOCK, HOLDLOCK)
  `);
  let seq = Number(res.recordset[0]?.MaxSeq || 0) + 1;
  while (true) {
    const candidate = `CUST-${String(seq).padStart(4, '0')}`;
    const check = await tx.query(
      `SELECT 1 AS ExistsFlag FROM dbo.Customer WHERE CustomerCode = @Code`,
      { Code: candidate }
    );
    if (!check.recordset.length) return candidate;
    seq += 1;
  }
}

function validateCustomerInput(body, isUpdate = false) {
  const customerCode = cleanStr(pick(body, 'customerCode', 'CustomerCode'), 20);
  const customerName = cleanStr(pick(body, 'customerName', 'CustomerName'), 150);
  const contactPerson = cleanStr(pick(body, 'contactPerson', 'ContactPerson'), 100);
  const contactNumber = cleanStr(pick(body, 'contactNumber', 'ContactNumber'), 30);
  const email = cleanStr(pick(body, 'email', 'Email'), 100);
  const address = cleanStr(pick(body, 'address', 'Address'), 255);
  const tin = cleanStr(pick(body, 'tin', 'TIN'), 30);

  const rawTerms = pick(body, 'creditTermDays', 'CreditTermDays');
  const creditTermDays = rawTerms === undefined || rawTerms === null || rawTerms === '' ? 0 : Number(rawTerms);

  // V18: CreditLimit is optional / nullable (NULL or '' -> NULL in SQL; no forced 0 limit)
  const rawLimit = pick(body, 'creditLimit', 'CreditLimit');
  let creditLimit = null;
  if (rawLimit !== undefined && rawLimit !== null && String(rawLimit).trim() !== '') {
    const parsedLimit = Number(rawLimit);
    if (!Number.isFinite(parsedLimit) || parsedLimit < 0) {
      const err = new Error('CreditLimit must be a non-negative number or left blank for no fixed limit.');
      err.statusCode = 400;
      throw err;
    }
    creditLimit = Math.round(parsedLimit * 100) / 100;
  }

  const rawVat = pick(body, 'isVATExempt', 'isVatExempt', 'IsVATExempt');
  const isVATExempt = parseBool(rawVat, false);

  const rawActive = pick(body, 'isActive', 'IsActive');
  const isActive = rawActive === undefined ? undefined : parseBool(rawActive, true);

  if (!customerName) {
    const err = new Error('Customer name is required.');
    err.statusCode = 400;
    throw err;
  }
  if (!Number.isInteger(creditTermDays) || !ALLOWED_TERMS.has(creditTermDays)) {
    const err = new Error('CreditTermDays must be 0, 15, 30, or 60.');
    err.statusCode = 400;
    throw err;
  }
  if (isUpdate && customerCode !== null && customerCode.length > 20) {
    const err = new Error('CustomerCode must be at most 20 characters.');
    err.statusCode = 400;
    throw err;
  }

  return {
    customerCode,
    customerName,
    contactPerson,
    contactNumber,
    email,
    address,
    tin,
    creditTermDays,
    creditLimit,
    isVATExempt: isVATExempt ? 1 : 0,
    isActive: isActive === undefined ? undefined : (isActive ? 1 : 0),
  };
}

// GET /api/customers
router.get(
  '/',
  requireAuth,
  requireRole('Billing Clerk', 'Accounting Staff', 'Admin / Management'),
  async (req, res) => {
    try {
      const q = cleanStr(req.query.q, 100);
      const activeParam = String(req.query.active ?? 'all').trim().toLowerCase();

      let activeFilter = null;
      if (activeParam === '1' || activeParam === 'true' || activeParam === 'active') {
        activeFilter = 1;
      } else if (activeParam === '0' || activeParam === 'false' || activeParam === 'inactive') {
        activeFilter = 0;
      }

      const result = await db.query(
        `
        WITH BalanceAgg AS (
          SELECT
            CustomerID,
            CAST(SUM(CASE WHEN RemainingBalance > 0 THEN RemainingBalance ELSE 0.00 END) AS DECIMAL(14,2)) AS CurrentUnpaidBalance,
            CAST(SUM(CASE WHEN RemainingBalance > 0 AND DaysOverdue > 0 THEN RemainingBalance ELSE 0.00 END) AS DECIMAL(14,2)) AS OverdueBalance,
            SUM(CASE WHEN RemainingBalance > 0 THEN 1 ELSE 0 END) AS OpenInvoiceCount,
            SUM(CASE WHEN RemainingBalance > 0 AND DaysOverdue > 0 THEN 1 ELSE 0 END) AS OverdueInvoiceCount
          FROM dbo.vw_InvoiceBalance
          GROUP BY CustomerID
        )
        SELECT
          c.CustomerID,
          c.CustomerCode,
          c.CustomerName,
          c.ContactPerson,
          c.ContactNumber,
          c.Email,
          c.[Address],
          c.TIN,
          c.CreditTermDays,
          c.CreditLimit,
          c.IsVATExempt,
          c.IsActive,
          ISNULL(ba.CurrentUnpaidBalance, CAST(0.00 AS DECIMAL(14,2))) AS CurrentUnpaidBalance,
          ISNULL(ba.OverdueBalance, CAST(0.00 AS DECIMAL(14,2))) AS OverdueBalance,
          ISNULL(ba.OpenInvoiceCount, 0) AS OpenInvoiceCount,
          ISNULL(ba.OverdueInvoiceCount, 0) AS OverdueInvoiceCount
        FROM dbo.Customer AS c
        LEFT JOIN BalanceAgg AS ba ON ba.CustomerID = c.CustomerID
        WHERE (@ActiveFilter IS NULL OR c.IsActive = @ActiveFilter)
          AND (
            @Query IS NULL
            OR c.CustomerCode LIKE N'%' + @Query + N'%'
            OR c.CustomerName LIKE N'%' + @Query + N'%'
            OR c.ContactPerson LIKE N'%' + @Query + N'%'
            OR c.TIN LIKE N'%' + @Query + N'%'
            OR c.Email LIKE N'%' + @Query + N'%'
          )
        ORDER BY c.IsActive DESC, c.CustomerName ASC
        `,
        {
          ActiveFilter: activeFilter,
          Query: q,
        }
      );

      const customers = result.recordset;
      const summary = {
        total: customers.length,
        activeCount: customers.filter((c) => c.IsActive).length,
        inactiveCount: customers.filter((c) => !c.IsActive).length,
        vatExemptCount: customers.filter((c) => c.IsVATExempt).length,
        noFixedLimitCount: customers.filter((c) => c.CreditLimit === null || c.CreditLimit === undefined).length,
        totalUnpaidBalance: Number(
          customers.reduce((acc, c) => acc + Number(c.CurrentUnpaidBalance || 0), 0).toFixed(2)
        ),
        totalOverdueBalance: Number(
          customers.reduce((acc, c) => acc + Number(c.OverdueBalance || 0), 0).toFixed(2)
        ),
      };

      return res.json({ customers, summary });
    } catch (err) {
      return handleError(res, err, 'Failed to load customers.');
    }
  }
);

// GET /api/customers/:id
router.get(
  '/:id',
  requireAuth,
  requireRole('Billing Clerk', 'Accounting Staff', 'Admin / Management'),
  async (req, res) => {
    try {
      const customerId = Number(req.params.id);
      if (!Number.isInteger(customerId) || customerId <= 0) {
        return res.status(400).json({ error: 'Invalid customer ID.' });
      }

      const custRes = await db.query(
        `
        WITH BalanceAgg AS (
          SELECT
            CustomerID,
            CAST(SUM(CASE WHEN RemainingBalance > 0 THEN RemainingBalance ELSE 0.00 END) AS DECIMAL(14,2)) AS CurrentUnpaidBalance,
            CAST(SUM(CASE WHEN RemainingBalance > 0 AND DaysOverdue > 0 THEN RemainingBalance ELSE 0.00 END) AS DECIMAL(14,2)) AS OverdueBalance,
            SUM(CASE WHEN RemainingBalance > 0 THEN 1 ELSE 0 END) AS OpenInvoiceCount,
            COUNT(*) AS TotalInvoiceCount
          FROM dbo.vw_InvoiceBalance
          WHERE CustomerID = @CustomerID
          GROUP BY CustomerID
        )
        SELECT
          c.CustomerID,
          c.CustomerCode,
          c.CustomerName,
          c.ContactPerson,
          c.ContactNumber,
          c.Email,
          c.[Address],
          c.TIN,
          c.CreditTermDays,
          c.CreditLimit,
          c.IsVATExempt,
          c.IsActive,
          ISNULL(ba.CurrentUnpaidBalance, CAST(0.00 AS DECIMAL(14,2))) AS CurrentUnpaidBalance,
          ISNULL(ba.OverdueBalance, CAST(0.00 AS DECIMAL(14,2))) AS OverdueBalance,
          ISNULL(ba.OpenInvoiceCount, 0) AS OpenInvoiceCount,
          ISNULL(ba.TotalInvoiceCount, 0) AS TotalInvoiceCount
        FROM dbo.Customer AS c
        LEFT JOIN BalanceAgg AS ba ON ba.CustomerID = c.CustomerID
        WHERE c.CustomerID = @CustomerID
        `,
        { CustomerID: customerId }
      );

      if (!custRes.recordset.length) {
        return res.status(404).json({ error: 'Customer not found.' });
      }

      const [ordersRes, invoicesRes] = await Promise.all([
        db.query(
          `
          WITH OrderItemsAgg AS (
            SELECT
              oi.OrderID,
              COUNT(*) AS ItemCount,
              CAST(ISNULL(SUM(oi.OrderedQty), 0) AS DECIMAL(12,3)) AS TotalOrderedQty,
              CAST(
                ISNULL(
                  SUM(ROUND(oi.OrderedQty * ROUND(p.UnitPrice * (1.0 - (oi.DiscountPct / 100.0)), 2), 2)),
                  0
                )
                AS DECIMAL(14,2)
              ) AS EstimatedTotal
            FROM dbo.OrderItem AS oi
            INNER JOIN dbo.PriceList AS p ON p.PriceID = oi.PriceID
            GROUP BY oi.OrderID
          ),
          OrderInvAgg AS (
            SELECT
              OrderID,
              COUNT(*) AS InvoiceCount,
              STRING_AGG(CAST(InvoiceNo AS NVARCHAR(MAX)), N', ') WITHIN GROUP (ORDER BY InvoiceID ASC) AS InvoiceNos,
              MAX(InvoiceID) AS LatestInvoiceID
            FROM dbo.Invoice
            WHERE OrderID IS NOT NULL
            GROUP BY OrderID
          )
          SELECT TOP (20)
            o.OrderID,
            o.OrderNo,
            o.OrderDate,
            o.FulfillmentType,
            o.[Status],
            o.ConfirmedAt,
            ISNULL(oia.ItemCount, 0) AS ItemCount,
            ISNULL(oia.TotalOrderedQty, CAST(0.000 AS DECIMAL(12,3))) AS TotalOrderedQty,
            ISNULL(oia.EstimatedTotal, CAST(0.00 AS DECIMAL(14,2))) AS EstimatedTotal,
            ISNULL(inv.InvoiceCount, 0) AS InvoiceCount,
            inv.LatestInvoiceID AS InvoiceID,
            inv.InvoiceNos AS InvoiceNo
          FROM dbo.CustomerOrder AS o
          LEFT JOIN OrderItemsAgg AS oia ON oia.OrderID = o.OrderID
          LEFT JOIN OrderInvAgg AS inv ON inv.OrderID = o.OrderID
          WHERE o.CustomerID = @CustomerID
          ORDER BY o.OrderDate DESC, o.OrderID DESC
          `,
          { CustomerID: customerId }
        ),
        db.query(
          `
          SELECT TOP (20)
            InvoiceID,
            InvoiceNo,
            OrderID,
            ReleaseID,
            DeliveryReceiptNo,
            SaleID,
            DRDate,
            InvoiceDate,
            DueDate,
            Subtotal,
            ChargesTotal,
            VATRate,
            VATAmount,
            TotalAmount,
            InvoiceWithholdingTax,
            PaymentWithholdingTotal,
            PaidTotal,
            WithholdingTotal,
            CreditMemoTotal,
            DebitMemoTotal,
            RemainingBalance,
            DaysOverdue,
            PaymentStatus
          FROM dbo.vw_InvoiceBalance
          WHERE CustomerID = @CustomerID
          ORDER BY InvoiceDate DESC, InvoiceID DESC
          `,
          { CustomerID: customerId }
        ),
      ]);

      return res.json({
        customer: custRes.recordset[0],
        orders: ordersRes.recordset,
        invoices: invoicesRes.recordset,
      });
    } catch (err) {
      return handleError(res, err, 'Failed to load customer details.');
    }
  }
);

// POST /api/customers
router.post(
  '/',
  requireAuth,
  requireRole('Billing Clerk'),
  async (req, res) => {
    try {
      const data = validateCustomerInput(req.body, false);

      const created = await db.withTransaction(async (tx) => {
        const customerCode = data.customerCode || (await generateCustomerCode(tx));

        const insertRes = await tx.query(
          `
          INSERT INTO dbo.Customer (
            CustomerCode, CustomerName, ContactPerson, ContactNumber, Email,
            [Address], TIN, CreditTermDays, CreditLimit, IsVATExempt, IsActive
          )
          OUTPUT INSERTED.*
          VALUES (
            @CustomerCode, @CustomerName, @ContactPerson, @ContactNumber, @Email,
            @Address, @TIN, @CreditTermDays, CAST(@CreditLimit AS DECIMAL(14,2)),
            @IsVATExempt, 1
          )
          `,
          {
            CustomerCode: customerCode,
            CustomerName: data.customerName,
            ContactPerson: data.contactPerson,
            ContactNumber: data.contactNumber,
            Email: data.email,
            Address: data.address,
            TIN: data.tin,
            CreditTermDays: data.creditTermDays,
            CreditLimit: { type: db.sql.Decimal(14, 2), value: data.creditLimit },
            IsVATExempt: data.isVATExempt,
          }
        );

        const row = insertRes.recordset[0];
        await db.logAudit(
          {
            userId: req.user.userId,
            tableName: 'Customer',
            recordId: row.CustomerID,
            actionType: 'Insert',
            oldValue: null,
            newValue: row,
          },
          tx
        );

        return row;
      });

      return res.status(201).json({
        customer: {
          ...created,
          CurrentUnpaidBalance: 0,
          OverdueBalance: 0,
          OpenInvoiceCount: 0,
        },
      });
    } catch (err) {
      return handleError(res, err, 'Failed to create customer.');
    }
  }
);

// PUT /api/customers/:id
router.put(
  '/:id',
  requireAuth,
  requireRole('Billing Clerk'),
  async (req, res) => {
    try {
      const customerId = Number(req.params.id);
      if (!Number.isInteger(customerId) || customerId <= 0) {
        return res.status(400).json({ error: 'Invalid customer ID.' });
      }

      const data = validateCustomerInput(req.body, true);

      const updated = await db.withTransaction(async (tx) => {
        const existingRes = await tx.query(
          `SELECT * FROM dbo.Customer WHERE CustomerID = @CustomerID`,
          { CustomerID: customerId }
        );
        if (!existingRes.recordset.length) {
          const err = new Error('Customer not found.');
          err.statusCode = 404;
          throw err;
        }
        const oldRow = existingRes.recordset[0];

        const nextCode = data.customerCode || oldRow.CustomerCode;
        const nextActive = data.isActive === undefined ? (oldRow.IsActive ? 1 : 0) : data.isActive;

        const updateRes = await tx.query(
          `
          UPDATE dbo.Customer
          SET
            CustomerCode = @CustomerCode,
            CustomerName = @CustomerName,
            ContactPerson = @ContactPerson,
            ContactNumber = @ContactNumber,
            Email = @Email,
            [Address] = @Address,
            TIN = @TIN,
            CreditTermDays = @CreditTermDays,
            CreditLimit = CAST(@CreditLimit AS DECIMAL(14,2)),
            IsVATExempt = @IsVATExempt,
            IsActive = @IsActive
          OUTPUT INSERTED.*
          WHERE CustomerID = @CustomerID
          `,
          {
            CustomerID: customerId,
            CustomerCode: nextCode,
            CustomerName: data.customerName,
            ContactPerson: data.contactPerson,
            ContactNumber: data.contactNumber,
            Email: data.email,
            Address: data.address,
            TIN: data.tin,
            CreditTermDays: data.creditTermDays,
            CreditLimit: { type: db.sql.Decimal(14, 2), value: data.creditLimit },
            IsVATExempt: data.isVATExempt,
            IsActive: nextActive,
          }
        );

        const newRow = updateRes.recordset[0];
        await db.logAudit(
          {
            userId: req.user.userId,
            tableName: 'Customer',
            recordId: customerId,
            actionType: 'Update',
            oldValue: oldRow,
            newValue: newRow,
          },
          tx
        );

        return newRow;
      });

      return res.json({ customer: updated });
    } catch (err) {
      return handleError(res, err, 'Failed to update customer.');
    }
  }
);

// PATCH /api/customers/:id/status
router.patch(
  '/:id/status',
  requireAuth,
  requireRole('Billing Clerk'),
  async (req, res) => {
    try {
      const customerId = Number(req.params.id);
      if (!Number.isInteger(customerId) || customerId <= 0) {
        return res.status(400).json({ error: 'Invalid customer ID.' });
      }

      const updated = await db.withTransaction(async (tx) => {
        const existingRes = await tx.query(
          `SELECT * FROM dbo.Customer WHERE CustomerID = @CustomerID`,
          { CustomerID: customerId }
        );
        if (!existingRes.recordset.length) {
          const err = new Error('Customer not found.');
          err.statusCode = 404;
          throw err;
        }
        const oldRow = existingRes.recordset[0];
        const rawActive = pick(req.body, 'isActive', 'IsActive');
        const nextActive =
          rawActive === undefined ? (oldRow.IsActive ? 0 : 1) : (parseBool(rawActive, true) ? 1 : 0);

        const updateRes = await tx.query(
          `
          UPDATE dbo.Customer
          SET IsActive = @IsActive
          OUTPUT INSERTED.*
          WHERE CustomerID = @CustomerID
          `,
          { CustomerID: customerId, IsActive: nextActive }
        );

        const newRow = updateRes.recordset[0];
        await db.logAudit(
          {
            userId: req.user.userId,
            tableName: 'Customer',
            recordId: customerId,
            actionType: 'Update',
            oldValue: { CustomerCode: oldRow.CustomerCode, IsActive: Boolean(oldRow.IsActive) },
            newValue: { CustomerCode: newRow.CustomerCode, IsActive: Boolean(newRow.IsActive) },
          },
          tx
        );

        return newRow;
      });

      return res.json({ customer: updated });
    } catch (err) {
      return handleError(res, err, 'Failed to update customer status.');
    }
  }
);

// POST /api/customers/import (REQ076 - bulk CSV/JSON import)
router.post(
  '/import',
  requireAuth,
  requireRole('Billing Clerk'),
  async (req, res) => {
    try {
      const rows = Array.isArray(req.body) ? req.body : req.body?.customers;
      if (!Array.isArray(rows) || rows.length === 0) {
        return res.status(400).json({ error: 'Provide a non-empty array of customers to import.' });
      }
      if (rows.length > 500) {
        return res.status(400).json({ error: 'Bulk import is limited to 500 rows per request.' });
      }

      const result = await db.withTransaction(async (tx) => {
        const imported = [];
        const errors = [];

        for (let i = 0; i < rows.length; i += 1) {
          const raw = rows[i];
          const rowNum = i + 1;
          try {
            const data = validateCustomerInput(raw, false);
            let customerCode = data.customerCode;

            if (customerCode) {
              const dup = await tx.query(
                `SELECT CustomerID FROM dbo.Customer WHERE CustomerCode = @Code`,
                { Code: customerCode }
              );
              if (dup.recordset.length) {
                errors.push({ row: rowNum, customerCode, customerName: data.customerName, error: 'Duplicate CustomerCode skipped.' });
                continue;
              }
            } else {
              customerCode = await generateCustomerCode(tx);
            }

            const insertRes = await tx.query(
              `
              INSERT INTO dbo.Customer (
                CustomerCode, CustomerName, ContactPerson, ContactNumber, Email,
                [Address], TIN, CreditTermDays, CreditLimit, IsVATExempt, IsActive
              )
              OUTPUT INSERTED.*
              VALUES (
                @CustomerCode, @CustomerName, @ContactPerson, @ContactNumber, @Email,
                @Address, @TIN, @CreditTermDays, CAST(@CreditLimit AS DECIMAL(14,2)),
                @IsVATExempt, @IsActive
              )
              `,
              {
                CustomerCode: customerCode,
                CustomerName: data.customerName,
                ContactPerson: data.contactPerson,
                ContactNumber: data.contactNumber,
                Email: data.email,
                Address: data.address,
                TIN: data.tin,
                CreditTermDays: data.creditTermDays,
                CreditLimit: data.creditLimit,
                IsVATExempt: data.isVATExempt,
                IsActive: data.isActive === undefined ? 1 : data.isActive,
              }
            );

            const inserted = insertRes.recordset[0];
            await db.logAudit(
              {
                userId: req.user.userId,
                tableName: 'Customer',
                recordId: inserted.CustomerID,
                actionType: 'Insert',
                oldValue: null,
                newValue: { ...inserted, importSource: 'CSV_BULK_IMPORT' },
              },
              tx
            );
            imported.push(inserted);
          } catch (rowErr) {
            errors.push({
              row: rowNum,
              customerName: raw?.customerName || raw?.CustomerName || '',
              error: rowErr.message || 'Invalid customer record.',
            });
          }
        }

        return {
          importedCount: imported.length,
          skippedCount: errors.length,
          imported,
          errors,
        };
      });

      return res.status(201).json(result);
    } catch (err) {
      return handleError(res, err, 'Failed to import customers.');
    }
  }
);

module.exports = router;

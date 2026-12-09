'use strict';

const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const ALLOWED_PAYMENT_METHODS = new Set([
  'Cash',
  'Dated Check',
  'PDC',
  'Bank Transfer',
  'GCash/Maya',
  'Credit',
  'Other',
]);

function parseBool(val, defaultVal = false) {
  if (val === undefined || val === null || val === '') return defaultVal;
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  const s = String(val).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y'].includes(s)) return true;
  if (['0', 'false', 'no', 'n'].includes(s)) return false;
  return defaultVal;
}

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
  if (num === 50001 || num === 50002 || num === 50003 || num === 50004 || num === 50005 || num === 50020) {
    return res.status(400).json({ error: err.message });
  }
  if (num === 2627 || num === 2601) {
    return res.status(409).json({ error: 'Receipt or invoice number conflict. Please retry.' });
  }
  if (num === 547) {
    return res.status(400).json({ error: err.message || 'Constraint validation failed.' });
  }
  if (err.statusCode) {
    return res.status(err.statusCode).json({ error: err.message });
  }
  console.error('[routes/pos]', err);
  return res.status(500).json({ error: fallbackMsg || 'Internal server error.' });
}

async function generateReceiptNo(tx) {
  const year = todayIsoDate().slice(0, 4);
  const prefix = `SI-POS-${year}-`;
  const res = await tx.query(
    `
    SELECT ISNULL(MAX(
      CASE
        WHEN ReceiptNo LIKE @Prefix + N'%' THEN TRY_CAST(SUBSTRING(ReceiptNo, LEN(@Prefix) + 1, 10) AS INT)
        ELSE NULL
      END
    ), 0) AS MaxSeq
    FROM dbo.Sale WITH (UPDLOCK, HOLDLOCK)
    `,
    { Prefix: prefix }
  );
  let seq = Number(res.recordset[0]?.MaxSeq || 0) + 1;
  while (true) {
    const candidate = `${prefix}${String(seq).padStart(4, '0')}`;
    const exists = await tx.query(
      `SELECT 1 AS ExistsFlag FROM dbo.Sale WHERE ReceiptNo = @ReceiptNo`,
      { ReceiptNo: candidate }
    );
    if (!exists.recordset.length) return candidate;
    seq += 1;
  }
}

async function generateInvoiceNo(tx) {
  const year = todayIsoDate().slice(0, 4);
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

// GET /api/pos/sales
router.get(
  '/sales',
  requireAuth,
  requireRole('Billing Clerk', 'Admin / Management'),
  async (req, res) => {
    try {
      const q = cleanStr(req.query.q, 100);
      const paymentMethodRaw = cleanStr(req.query.paymentMethod, 25);
      const paymentMethod =
        paymentMethodRaw && paymentMethodRaw.toLowerCase() !== 'all' ? paymentMethodRaw : null;
      const fromDate = cleanStr(req.query.from, 10);
      const toDate = cleanStr(req.query.to, 10);

      const result = await db.query(
        `
        WITH SaleAgg AS (
          SELECT
            SaleID,
            COUNT(*) AS ItemCount,
            CAST(SUM(WeightKg) AS DECIMAL(12,3)) AS TotalQty
          FROM dbo.SaleItem
          GROUP BY SaleID
        )
        SELECT
          s.SaleID,
          s.ReceiptNo,
          s.CustomerID,
          ISNULL(c.CustomerCode, N'WALK-IN') AS CustomerCode,
          COALESCE(c.CustomerName, s.WalkInCustomerName, N'Walk-In Customer') AS CustomerName,
          s.WalkInCustomerName,
          COALESCE(c.CustomerName, s.WalkInCustomerName, N'Walk-In Customer') AS CustomerDisplayName,
          s.SalesmanName,
          s.SaleDate,
          s.PaymentMethod,
          s.PaymentReference,
          s.Subtotal,
          s.VATRate,
          s.VATAmount,
          s.TotalAmount,
          s.WithholdingTax,
          CAST(s.TotalAmount - s.WithholdingTax AS DECIMAL(14,2)) AS NetDue,
          s.AmountTendered,
          s.ChangeAmount,
          s.ProcessedBy,
          u.FullName AS ProcessedByName,
          ISNULL(sa.ItemCount, 0) AS ItemCount,
          ISNULL(sa.TotalQty, CAST(0.000 AS DECIMAL(12,3))) AS TotalQty,
          ISNULL(sa.TotalQty, CAST(0.000 AS DECIMAL(12,3))) AS TotalWeightKg,
          inv.InvoiceID AS LinkedInvoiceID,
          inv.InvoiceNo AS LinkedInvoiceNo
        FROM dbo.Sale AS s
        LEFT JOIN dbo.Customer AS c ON c.CustomerID = s.CustomerID
        INNER JOIN dbo.UserAccount AS u ON u.UserID = s.ProcessedBy
        LEFT JOIN SaleAgg AS sa ON sa.SaleID = s.SaleID
        LEFT JOIN dbo.Invoice AS inv ON inv.SaleID = s.SaleID
        WHERE (@PaymentMethod IS NULL OR s.PaymentMethod = @PaymentMethod)
          AND (@FromDate IS NULL OR CAST(s.SaleDate AS DATE) >= CAST(@FromDate AS DATE))
          AND (@ToDate IS NULL OR CAST(s.SaleDate AS DATE) <= CAST(@ToDate AS DATE))
          AND (
            @Query IS NULL
            OR s.ReceiptNo LIKE N'%' + @Query + N'%'
            OR c.CustomerName LIKE N'%' + @Query + N'%'
            OR c.CustomerCode LIKE N'%' + @Query + N'%'
            OR s.WalkInCustomerName LIKE N'%' + @Query + N'%'
            OR s.SalesmanName LIKE N'%' + @Query + N'%'
            OR inv.InvoiceNo LIKE N'%' + @Query + N'%'
          )
        ORDER BY s.SaleDate DESC, s.SaleID DESC
        `,
        {
          PaymentMethod: paymentMethod,
          FromDate: fromDate && /^\d{4}-\d{2}-\d{2}$/.test(fromDate) ? fromDate : null,
          ToDate: toDate && /^\d{4}-\d{2}-\d{2}$/.test(toDate) ? toDate : null,
          Query: q,
        }
      );

      const sales = result.recordset;
      const summary = {
        count: sales.length,
        totalAmount: round2(sales.reduce((acc, s) => acc + Number(s.TotalAmount || 0), 0)),
        totalWithholding: round2(sales.reduce((acc, s) => acc + Number(s.WithholdingTax || 0), 0)),
        totalQty: round3(sales.reduce((acc, s) => acc + Number(s.TotalQty || 0), 0)),
        totalWeightKg: round3(sales.reduce((acc, s) => acc + Number(s.TotalQty || 0), 0)),
        cashCount: sales.filter((s) => s.PaymentMethod === 'Cash').length,
        creditCount: sales.filter((s) => s.PaymentMethod === 'Credit').length,
      };

      return res.json({ sales, summary });
    } catch (err) {
      return handleError(res, err, 'Failed to load POS sales.');
    }
  }
);

// GET /api/pos/sales/:id
router.get(
  '/sales/:id',
  requireAuth,
  requireRole('Billing Clerk', 'Admin / Management'),
  async (req, res) => {
    try {
      const saleId = Number(req.params.id);
      if (!Number.isInteger(saleId) || saleId <= 0) {
        return res.status(400).json({ error: 'Invalid sale ID.' });
      }

      const saleRes = await db.query(
        `
        SELECT
          s.*,
          ISNULL(c.CustomerCode, N'WALK-IN') AS CustomerCode,
          COALESCE(c.CustomerName, s.WalkInCustomerName, N'Walk-In Customer') AS CustomerName,
          COALESCE(c.CustomerName, s.WalkInCustomerName, N'Walk-In Customer') AS CustomerDisplayName,
          c.[Address] AS CustomerAddress,
          c.TIN AS CustomerTIN,
          c.TIN AS TIN,
          c.CreditTermDays,
          ISNULL(c.IsVATExempt, CAST(0 AS BIT)) AS IsVATExempt,
          u.FullName AS ProcessedByName,
          inv.InvoiceID AS LinkedInvoiceID,
          inv.InvoiceNo AS LinkedInvoiceNo,
          inv.InvoiceNo AS InvoiceNo,
          inv.DueDate AS LinkedInvoiceDueDate,
          inv.DueDate AS DueDate,
          inv.RemainingBalance AS LinkedInvoiceRemainingBalance,
          inv.PaymentStatus AS LinkedInvoicePaymentStatus
        FROM dbo.Sale AS s
        LEFT JOIN dbo.Customer AS c ON c.CustomerID = s.CustomerID
        INNER JOIN dbo.UserAccount AS u ON u.UserID = s.ProcessedBy
        LEFT JOIN dbo.vw_InvoiceBalance AS inv ON inv.SaleID = s.SaleID
        WHERE s.SaleID = @SaleID
        `,
        { SaleID: saleId }
      );

      if (!saleRes.recordset.length) {
        return res.status(404).json({ error: 'POS sale not found.' });
      }

      const itemsRes = await db.query(
        `
        SELECT
          si.SaleItemID,
          si.SaleID,
          si.ItemID,
          st.ItemCode,
          st.ItemName,
          cat.CategoryName,
          st.BillingUnit,
          st.NominalSize,
          st.ScheduleGauge,
          st.EndType,
          st.LengthM,
          st.StandardWeightKg,
          si.BatchID,
          sb.BatchNo,
          si.PriceID,
          si.WeightKg,
          si.WeightKg AS Quantity,
          si.UnitPrice,
          si.LineTotal
        FROM dbo.SaleItem AS si
        INNER JOIN dbo.SteelItem AS st ON st.ItemID = si.ItemID
        INNER JOIN dbo.ItemCategory AS cat ON cat.CategoryID = st.CategoryID
        LEFT JOIN dbo.StockBatch AS sb ON sb.BatchID = si.BatchID
        WHERE si.SaleID = @SaleID
        ORDER BY si.SaleItemID ASC
        `,
        { SaleID: saleId }
      );

      const sale = saleRes.recordset[0];
      if (!sale.CustomerID) {
        const auditRes = await db.query(
          `
          SELECT TOP 1 NewValue
          FROM dbo.AuditLog
          WHERE TableName = N'Sale' AND RecordID = @SaleID AND ActionType = N'Insert'
          ORDER BY AuditID DESC
          `,
          { SaleID: saleId }
        );
        if (auditRes.recordset.length && auditRes.recordset[0].NewValue) {
          try {
            const parsed = JSON.parse(auditRes.recordset[0].NewValue);
            if (!sale.CustomerTIN && parsed.WalkInCustomerTIN) {
              sale.CustomerTIN = parsed.WalkInCustomerTIN;
              sale.TIN = parsed.WalkInCustomerTIN;
            }
            if (!sale.CustomerAddress && parsed.WalkInCustomerAddress) {
              sale.CustomerAddress = parsed.WalkInCustomerAddress;
            }
          } catch (_) {
            // ignore malformed JSON
          }
        }
      }
      const linkedInvoice = sale.LinkedInvoiceID
        ? {
            InvoiceID: sale.LinkedInvoiceID,
            InvoiceNo: sale.LinkedInvoiceNo,
            DueDate: sale.LinkedInvoiceDueDate,
            RemainingBalance: sale.LinkedInvoiceRemainingBalance,
            PaymentStatus: sale.LinkedInvoicePaymentStatus,
          }
        : null;

      return res.json({
        sale,
        items: itemsRes.recordset,
        linkedInvoice,
        createdInvoice: linkedInvoice,
      });
    } catch (err) {
      return handleError(res, err, 'Failed to load POS sale receipt.');
    }
  }
);

// POST /api/pos/sales (Billing Clerk ONLY — V8 VAT-Inclusive, V11 1% EWT, V17/S4 Payment Methods, Dual-Unit)
router.post(
  '/sales',
  requireAuth,
  requireRole('Billing Clerk'),
  async (req, res) => {
    try {
      const rawCustomerId = pick(req.body, 'customerId', 'CustomerID');
      const customerId =
        rawCustomerId === undefined || rawCustomerId === null || rawCustomerId === ''
          ? null
          : Number(rawCustomerId);
      const paymentMethod = cleanStr(pick(req.body, 'paymentMethod', 'PaymentMethod'), 25);
      const paymentReference = cleanStr(pick(req.body, 'paymentReference', 'PaymentReference'), 50);
      const walkInCustomerName = cleanStr(pick(req.body, 'walkInCustomerName', 'WalkInCustomerName'), 150);
      const walkInCustomerTin = cleanStr(
        pick(req.body, 'walkInCustomerTin', 'WalkInCustomerTIN', 'customerTin', 'TIN'),
        30
      );
      const walkInCustomerAddress = cleanStr(
        pick(req.body, 'walkInCustomerAddress', 'WalkInCustomerAddress', 'customerAddress', 'Address'),
        255
      );
      const salesmanName = cleanStr(pick(req.body, 'salesmanName', 'SalesmanName'), 100);
      const rawAmountTendered = pick(req.body, 'amountTendered', 'AmountTendered');
      const applyEwt = parseBool(pick(req.body, 'applyEwt', 'applyEWT', 'ApplyEWT'), false);
      const rawWht = pick(req.body, 'withholdingTax', 'WithholdingTax');
      const hasExplicitWht =
        rawWht !== undefined && rawWht !== null && String(rawWht).trim() !== '';
      const explicitWht = hasExplicitWht ? round2(Number(rawWht)) : null;
      const rawItems = pick(req.body, 'items', 'Items');

      if (!ALLOWED_PAYMENT_METHODS.has(paymentMethod)) {
        return res.status(400).json({
          error:
            'PaymentMethod must be Cash, Dated Check, PDC, Bank Transfer, GCash/Maya, Credit, or Other.',
        });
      }
      if (customerId !== null && (!Number.isInteger(customerId) || customerId <= 0)) {
        return res.status(400).json({ error: 'Invalid customerId.' });
      }
      if (paymentMethod === 'Credit' && !customerId) {
        return res.status(400).json({ error: 'A registered customer is required for Credit POS sales.' });
      }
      if (hasExplicitWht && (!Number.isFinite(explicitWht) || explicitWht < 0)) {
        return res.status(400).json({ error: 'WithholdingTax must be a non-negative number.' });
      }
      if (!Array.isArray(rawItems) || rawItems.length === 0) {
        return res.status(400).json({ error: 'At least one steel item is required for a POS sale.' });
      }

      const normalizedItems = rawItems.map((it, idx) => {
        const itemId = Number(pick(it, 'itemId', 'ItemID'));
        const qty = round3(
          Number(pick(it, 'quantity', 'Quantity', 'qty', 'Qty', 'weightKg', 'WeightKg'))
        );
        if (!Number.isInteger(itemId) || itemId <= 0) {
          const err = new Error(`Cart line ${idx + 1}: valid itemId is required.`);
          err.statusCode = 400;
          throw err;
        }
        if (!Number.isFinite(qty) || qty <= 0) {
          const err = new Error(`Cart line ${idx + 1}: quantity must be greater than 0.`);
          err.statusCode = 400;
          throw err;
        }
        return { itemId, qty };
      });

      const payload = await db.withTransaction(async (tx) => {
        let customer = null;
        if (customerId) {
          const custRes = await tx.query(
            `SELECT * FROM dbo.Customer WHERE CustomerID = @CustomerID`,
            { CustomerID: customerId }
          );
          if (!custRes.recordset.length) {
            const err = new Error('Selected customer not found.');
            err.statusCode = 404;
            throw err;
          }
          customer = custRes.recordset[0];
          if (!customer.IsActive) {
            const err = new Error('Selected customer account is inactive.');
            err.statusCode = 400;
            throw err;
          }
        }

        // Resolve active approved VAT-inclusive prices from vw_CurrentPriceList
        const resolvedLines = [];
        for (const line of normalizedItems) {
          const priceRes = await tx.query(
            `
            SELECT
              ItemID, ItemCode, ItemName, CategoryName,
              BillingUnit, NominalSize, ScheduleGauge, EndType, LengthM, StandardWeightKg,
              StockQty, PriceID, UnitPrice
            FROM dbo.vw_CurrentPriceList
            WHERE ItemID = @ItemID
            `,
            { ItemID: line.itemId }
          );
          if (!priceRes.recordset.length) {
            const err = new Error(
              `Item ID ${line.itemId} is inactive or has no current approved price.`
            );
            err.statusCode = 400;
            throw err;
          }
          const item = priceRes.recordset[0];
          if (item.BillingUnit === 'Piece' && Math.abs(line.qty - Math.round(line.qty)) > 0.0001) {
            const err = new Error(
              `${item.ItemCode} (${item.ItemName}) is billed per Piece and requires a whole-number quantity.`
            );
            err.statusCode = 400;
            throw err;
          }
          const unitPrice = Number(item.UnitPrice);
          const lineTotal = round2(line.qty * unitPrice);

          resolvedLines.push({
            itemId: item.ItemID,
            itemCode: item.ItemCode,
            itemName: item.ItemName,
            categoryName: item.CategoryName,
            billingUnit: item.BillingUnit,
            nominalSize: item.NominalSize,
            scheduleGauge: item.ScheduleGauge,
            endType: item.EndType,
            lengthM: item.LengthM,
            standardWeightKg: item.StandardWeightKg,
            priceId: item.PriceID,
            qty: line.qty,
            unitPrice,
            lineTotal,
          });
        }

        // V8 / V10: 12% VAT-Inclusive calculation (0% for VAT-exempt customer)
        const grossTotal = round2(resolvedLines.reduce((s, l) => s + l.lineTotal, 0));
        const vat = computeVatInclusive(grossTotal, Boolean(customer && customer.IsVATExempt));

        // V11: Optional 1% EWT (Goods) computed on VatableSales (Subtotal)
        const withholdingTax = hasExplicitWht
          ? explicitWht
          : applyEwt
          ? round2(vat.subtotal * 0.01)
          : 0.0;

        if (withholdingTax > vat.totalAmount) {
          const err = new Error(
            `WithholdingTax (PHP ${withholdingTax.toFixed(2)}) cannot exceed Total Amount (PHP ${vat.totalAmount.toFixed(2)}).`
          );
          err.statusCode = 400;
          throw err;
        }

        const netDue = round2(vat.totalAmount - withholdingTax);

        let amountTendered = null;
        let changeAmount = null;
        if (paymentMethod === 'Cash') {
          const parsedTender = Number(rawAmountTendered);
          if (!Number.isFinite(parsedTender) || parsedTender < netDue - 0.001) {
            const err = new Error(
              `Amount tendered (PHP ${Number.isFinite(parsedTender) ? parsedTender.toFixed(2) : '0.00'}) must be at least Net Due (PHP ${netDue.toFixed(2)}).`
            );
            err.statusCode = 400;
            throw err;
          }
          amountTendered = round2(parsedTender);
          changeAmount = Math.max(0, round2(amountTendered - netDue));
        }

        // V18: Credit limit warning triggers ONLY when CreditLimit IS NOT NULL AND CreditLimit > 0
        let creditWarning = null;
        if (paymentMethod === 'Credit' && customer) {
          const balRes = await tx.query(
            `
            SELECT CAST(ISNULL(SUM(CASE WHEN RemainingBalance > 0 THEN RemainingBalance ELSE 0.00 END), 0.00) AS DECIMAL(14,2)) AS CurrentUnpaid
            FROM dbo.vw_InvoiceBalance
            WHERE CustomerID = @CustomerID
            `,
            { CustomerID: customer.CustomerID }
          );
          const currentUnpaid = round2(Number(balRes.recordset[0]?.CurrentUnpaid || 0));
          const projectedTotal = round2(currentUnpaid + netDue);
          const hasCreditLimit =
            customer.CreditLimit !== null &&
            customer.CreditLimit !== undefined &&
            Number(customer.CreditLimit) > 0;
          const creditLimit = hasCreditLimit ? round2(Number(customer.CreditLimit)) : null;
          const exceeded = hasCreditLimit && projectedTotal > creditLimit;

          creditWarning = {
            exceeded,
            hasCreditLimit,
            currentUnpaid,
            saleTotal: vat.totalAmount,
            netDue,
            projectedTotal,
            creditLimit,
            message: exceeded
              ? `Credit limit exceeded: Projected balance PHP ${projectedTotal.toFixed(2)} exceeds limit PHP ${creditLimit.toFixed(2)}.`
              : null,
          };
        }

        const receiptNo = await generateReceiptNo(tx);
        const effectiveWalkInName = customer ? null : walkInCustomerName;
        const customerDisplayName = customer
          ? customer.CustomerName
          : effectiveWalkInName || 'Walk-In Customer';

        const saleInsert = await tx.query(
          `
          INSERT INTO dbo.Sale (
            ReceiptNo, CustomerID, WalkInCustomerName, SalesmanName,
            PaymentMethod, PaymentReference,
            Subtotal, VATRate, VATAmount, TotalAmount, WithholdingTax,
            AmountTendered, ChangeAmount, ProcessedBy
          )
          OUTPUT INSERTED.*, CONVERT(VARCHAR(10), CAST(INSERTED.SaleDate AS DATE), 23) AS SaleDateStr
          VALUES (
            @ReceiptNo, @CustomerID, @WalkInCustomerName, @SalesmanName,
            @PaymentMethod, @PaymentReference,
            CAST(@Subtotal AS DECIMAL(14,2)),
            CAST(@VATRate AS DECIMAL(5,2)),
            CAST(@VATAmount AS DECIMAL(14,2)),
            CAST(@TotalAmount AS DECIMAL(14,2)),
            CAST(@WithholdingTax AS DECIMAL(14,2)),
            CAST(@AmountTendered AS DECIMAL(14,2)),
            CAST(@ChangeAmount AS DECIMAL(14,2)),
            @ProcessedBy
          )
          `,
          {
            ReceiptNo: receiptNo,
            CustomerID: customer ? customer.CustomerID : null,
            WalkInCustomerName: effectiveWalkInName,
            SalesmanName: salesmanName,
            PaymentMethod: paymentMethod,
            PaymentReference: paymentReference,
            Subtotal: vat.subtotal,
            VATRate: vat.vatRate,
            VATAmount: vat.vatAmount,
            TotalAmount: vat.totalAmount,
            WithholdingTax: withholdingTax,
            AmountTendered: amountTendered,
            ChangeAmount: changeAmount,
            ProcessedBy: req.user.userId,
          }
        );
        const sale = saleInsert.recordset[0];
        const saleDateStr = sale.SaleDateStr || todayIsoDate();

        const insertedItems = [];
        for (const l of resolvedLines) {
          const fifo = await tx.execFIFO({
            itemId: l.itemId,
            quantityKg: l.qty,
            movementType: 'Sale',
            referenceNo: receiptNo,
            movedBy: req.user.userId,
          });

          const siRes = await tx.query(
            `
            INSERT INTO dbo.SaleItem (
              SaleID, ItemID, BatchID, PriceID, WeightKg, UnitPrice, LineTotal
            )
            OUTPUT INSERTED.*
            VALUES (
              @SaleID, @ItemID, @BatchID, @PriceID,
              CAST(@WeightKg AS DECIMAL(12,3)),
              CAST(@UnitPrice AS DECIMAL(10,2)),
              CAST(@LineTotal AS DECIMAL(14,2))
            )
            `,
            {
              SaleID: sale.SaleID,
              ItemID: l.itemId,
              BatchID: fifo.primaryBatchId,
              PriceID: l.priceId,
              WeightKg: l.qty,
              UnitPrice: l.unitPrice,
              LineTotal: l.lineTotal,
            }
          );

          const primaryBatch = (fifo.batches || []).find(
            (b) => Number(b.BatchID) === Number(fifo.primaryBatchId)
          );

          insertedItems.push({
            ...siRes.recordset[0],
            Quantity: l.qty,
            ItemCode: l.itemCode,
            ItemName: l.itemName,
            CategoryName: l.categoryName,
            BillingUnit: l.billingUnit,
            NominalSize: l.nominalSize,
            ScheduleGauge: l.scheduleGauge,
            EndType: l.endType,
            LengthM: l.lengthM,
            StandardWeightKg: l.standardWeightKg,
            BatchNo: primaryBatch?.BatchNo || null,
            fifoBatches: fifo.batches || [],
          });
        }

        // CRITICAL (REQ049 & CK_Invoice_SourceXOR): Credit POS sales automatically issue an Invoice (OrderID=NULL, ReleaseID=NULL, SaleID=sale.SaleID)
        let createdInvoice = null;
        if (paymentMethod === 'Credit' && customer) {
          const invoiceNo = await generateInvoiceNo(tx);
          const invRes = await tx.query(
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
              NULL,
              NULL,
              @SaleID,
              NULL,
              CAST(@SaleDate AS DATE),
              DATEADD(DAY, @CreditTermDays, CAST(@SaleDate AS DATE)),
              NULL,
              @SalesmanName,
              CAST(@Subtotal AS DECIMAL(14,2)),
              CAST(0.00 AS DECIMAL(14,2)),
              CAST(@VATRate AS DECIMAL(5,2)),
              CAST(@VATAmount AS DECIMAL(14,2)),
              CAST(@TotalAmount AS DECIMAL(14,2)),
              CAST(@WithholdingTax AS DECIMAL(14,2)),
              @IssuedBy
            )
            `,
            {
              InvoiceNo: invoiceNo,
              CustomerID: customer.CustomerID,
              SaleID: sale.SaleID,
              SaleDate: saleDateStr,
              CreditTermDays: Number(customer.CreditTermDays || 0),
              SalesmanName: salesmanName,
              Subtotal: vat.subtotal,
              VATRate: vat.vatRate,
              VATAmount: vat.vatAmount,
              TotalAmount: vat.totalAmount,
              WithholdingTax: withholdingTax,
              IssuedBy: req.user.userId,
            }
          );
          const inv = invRes.recordset[0];

          for (const l of resolvedLines) {
            await tx.query(
              `
              INSERT INTO dbo.InvoiceLine (
                InvoiceID, ItemID, ReleaseItemID, PriceID, Quantity, UnitPrice, LineTotal
              )
              VALUES (
                @InvoiceID, @ItemID, NULL, @PriceID,
                CAST(@Quantity AS DECIMAL(12,3)),
                CAST(@UnitPrice AS DECIMAL(10,2)),
                CAST(@LineTotal AS DECIMAL(14,2))
              )
              `,
              {
                InvoiceID: inv.InvoiceID,
                ItemID: l.itemId,
                PriceID: l.priceId,
                Quantity: l.qty,
                UnitPrice: l.unitPrice,
                LineTotal: l.lineTotal,
              }
            );
          }

          await db.logAudit(
            {
              userId: req.user.userId,
              tableName: 'Invoice',
              recordId: inv.InvoiceID,
              actionType: 'Insert',
              oldValue: null,
              newValue: {
                InvoiceID: inv.InvoiceID,
                InvoiceNo: inv.InvoiceNo,
                SaleID: sale.SaleID,
                ReceiptNo: sale.ReceiptNo,
                CustomerCode: customer.CustomerCode,
                TotalAmount: vat.totalAmount,
                WithholdingTax: withholdingTax,
              },
            },
            tx
          );

          createdInvoice = inv;
        }

        await db.logAudit(
          {
            userId: req.user.userId,
            tableName: 'Sale',
            recordId: sale.SaleID,
            actionType: 'Insert',
            oldValue: null,
            newValue: {
              SaleID: sale.SaleID,
              ReceiptNo: sale.ReceiptNo,
              CustomerID: sale.CustomerID,
              WalkInCustomerName: effectiveWalkInName,
              WalkInCustomerTIN: customer ? null : walkInCustomerTin,
              WalkInCustomerAddress: customer ? null : walkInCustomerAddress,
              SalesmanName: salesmanName,
              PaymentMethod: paymentMethod,
              TotalAmount: vat.totalAmount,
              WithholdingTax: withholdingTax,
              ItemCount: insertedItems.length,
              LinkedInvoiceNo: createdInvoice?.InvoiceNo || null,
            },
          },
          tx
        );

        const resolvedCustomerAddress = customer ? customer.Address : walkInCustomerAddress;
        const resolvedCustomerTin = customer ? customer.TIN : walkInCustomerTin;

        return {
          sale: {
            ...sale,
            NetDue: netDue,
            CustomerCode: customer ? customer.CustomerCode : 'WALK-IN',
            CustomerName: customerDisplayName,
            CustomerDisplayName: customerDisplayName,
            WalkInCustomerName: effectiveWalkInName,
            SalesmanName: salesmanName,
            CustomerAddress: resolvedCustomerAddress,
            CustomerTIN: resolvedCustomerTin,
            TIN: resolvedCustomerTin,
            IsVATExempt: Boolean(customer && customer.IsVATExempt),
            ProcessedByName: req.user.fullName,
            LinkedInvoiceID: createdInvoice?.InvoiceID || null,
            LinkedInvoiceNo: createdInvoice?.InvoiceNo || null,
            InvoiceNo: createdInvoice?.InvoiceNo || null,
            DueDate: createdInvoice?.DueDate || null,
          },
          items: insertedItems,
          createdInvoice,
          creditWarning,
        };
      });

      return res.status(201).json(payload);
    } catch (err) {
      return handleError(res, err, 'Failed to process POS sale.');
    }
  }
);

module.exports = router;

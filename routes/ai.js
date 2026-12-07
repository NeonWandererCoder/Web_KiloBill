const express = require('express');
const db = require('../db');
const { ROLES, requireAuth } = require('../middleware/auth');

const router = express.Router();

// ============================================================================
// ROLE-SCOPED VIEW WHITELIST (Aligned 100% with KiloBill_Database.sql Section 5)
// ============================================================================
const ROLE_ALLOWED_VIEWS = {
  [ROLES.ADMIN]: [
    'vw_AI_Admin',
    'vw_AI_Invoices',
    'vw_AI_Orders',
    'vw_AI_Sales',
    'vw_AI_Payments',
    'vw_AI_Disputes',
    'vw_AI_Inventory',
    'vw_AI_StockBatches',
    'vw_CurrentPriceList',
    'vw_ReceivablesAging',
    'vw_InvoiceBalance',
  ],
  [ROLES.BILLING]: [
    'vw_AI_Billing',
    'vw_AI_Orders',
    'vw_AI_Invoices',
    'vw_AI_Sales',
    'vw_AI_Inventory',
    'vw_CurrentPriceList',
    'vw_InvoiceBalance',
  ],
  [ROLES.ACCOUNTING]: [
    'vw_AI_Accounting',
    'vw_AI_Invoices',
    'vw_AI_Payments',
    'vw_AI_Disputes',
    'vw_ReceivablesAging',
    'vw_InvoiceBalance',
  ],
  [ROLES.WAREHOUSE]: [
    'vw_AI_Warehouse',
    'vw_AI_Inventory',
    'vw_AI_StockBatches',
  ],
};

// Schema-only metadata (NEVER contains database rows — REQ097, Client-Validated v2)
const VIEW_SCHEMAS = {
  vw_AI_Admin:
    'InvoiceID, InvoiceNo, CustomerID, CustomerCode, CustomerName, CreditTermDays, CreditLimit, IsVATExempt, SourceType, SourceReferenceNo, ReleaseID, DeliveryReceiptNo, DRDate, InvoiceDate, DueDate, Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, InvoiceWithholdingTax, PaymentWithholdingTotal, PaidTotal, WithholdingTotal, CreditMemoTotal, DebitMemoTotal, RemainingBalance, DaysOverdue, PaymentStatus, AgingBucket, OpenDisputeCount, IssuedByName',
  vw_AI_Billing:
    'OrderID, OrderNo, OrderDate, FulfillmentType, OrderStatus, ConfirmedAt, CustomerCode, CustomerName, CreditTermDays, IsVATExempt, LineCount, TotalOrderedQty, AvgDiscountPct, EstimatedSubtotal, ReleaseCount, TotalReportedQty, TotalDeliveryReceiptQty, TotalVerifiedQty, FlaggedMismatchCount, InvoiceCount, InvoiceNo, InvoicedTotalAmount, InvoiceRemainingBalance, InvoicePaymentStatus',
  vw_AI_Accounting:
    'InvoiceID, InvoiceNo, CustomerID, CustomerCode, CustomerName, TIN, CreditTermDays, CreditLimit, IsVATExempt, ReleaseID, DeliveryReceiptNo, DRDate, InvoiceDate, DueDate, Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, InvoiceWithholdingTax, PaymentWithholdingTotal, PaidTotal, WithholdingTotal, CreditMemoTotal, DebitMemoTotal, RemainingBalance, DaysOverdue, PaymentStatus, AgingBucket, CurrentBucket, Bucket1To30, Bucket31To60, Bucket61To90, BucketOver90, PaymentCount, LastPaymentDate, OpenDisputeCount',
  vw_AI_Warehouse:
    'ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, EndType, LengthM, StandardWeightKg, StockQty, ReorderLevel, IsLowStock, StockStatus, ActiveBatchCount, OldestActiveBatchNo, OldestActiveBatchRemainingQty, OldestActiveBatchDate, PendingOrderQty, IsActive',
  vw_AI_Invoices:
    'InvoiceID, InvoiceNo, CustomerID, CustomerCode, CustomerName, TIN, SourceType, SourceReferenceNo, ReleaseID, DeliveryReceiptNo, DRDate, InvoiceDate, DueDate, Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, InvoiceWithholdingTax, PaymentWithholdingTotal, PaidTotal, WithholdingTotal, CreditMemoTotal, DebitMemoTotal, RemainingBalance, DaysOverdue, PaymentStatus, OpenDisputeCount, TotalDisputeCount, IssuedByName',
  vw_AI_Orders:
    'OrderID, OrderNo, OrderDate, FulfillmentType, OrderStatus, ConfirmedAt, CustomerID, CustomerCode, CustomerName, CreditTermDays, CreditLimit, IsVATExempt, CreatedByName, LineCount, TotalOrderedQty, AvgDiscountPct, EstimatedSubtotal, ReleaseCount, TotalReportedQty, TotalDeliveryReceiptQty, TotalVerifiedQty, FlaggedMismatchCount, InvoiceCount, InvoiceNo',
  vw_AI_Sales:
    'SaleID, ReceiptNo, SaleDate, CustomerID, CustomerCode, CustomerName, PaymentMethod, PaymentReference, LineCount, TotalQty, Subtotal, VATRate, VATAmount, WithholdingTax, TotalAmount, AmountTendered, ChangeAmount, ProcessedByName, LinkedInvoiceNo',
  vw_AI_Payments:
    'PaymentID, PaymentDate, InvoiceID, InvoiceNo, CustomerID, CustomerCode, CustomerName, AmountReceived, WithholdingTax, TotalApplied, PaymentMethod, ReferenceNo, RecordedByName',
  vw_AI_Disputes:
    'DisputeID, InvoiceID, InvoiceNo, CustomerID, CustomerCode, CustomerName, DisputeType, Description, DisputeStatus, DateFiled, DateResolved, LinkedMemoCount, CreditMemoTotal, DebitMemoTotal, RecordedByName',
  vw_AI_Inventory:
    'ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, EndType, LengthM, StandardWeightKg, StockQty, ReorderLevel, StockStatus, ActiveBatchCount, OldestActiveBatchDate, TotalBatchRemainingQty, CurrentUnitPrice, EstimatedStockValue, IsActive',
  vw_AI_StockBatches:
    'BatchID, BatchNo, ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, SourceType, QuantityKg, RemainingKg, ConsumedKg, DateRecorded, BatchStatus',
  vw_CurrentPriceList:
    'ItemID, ItemCode, ItemName, CategoryID, CategoryName, BillingUnit, NominalSize, ScheduleGauge, EndType, LengthM, StandardWeightKg, StockQty, ReorderLevel, PriceID, UnitPrice, EffectiveDate, ApprovedBy, ApprovedByName, PriceCreatedAt',
  vw_ReceivablesAging:
    'CustomerID, CustomerCode, CustomerName, CreditTermDays, CreditLimit, IsVATExempt, InvoiceID, InvoiceNo, ReleaseID, DeliveryReceiptNo, DRDate, InvoiceDate, DueDate, TotalAmount, InvoiceWithholdingTax, WithholdingTotal, RemainingBalance, DaysOverdue, PaymentStatus, AgingBucket, CurrentBucket, Bucket1To30, Bucket31To60, Bucket61To90, BucketOver90',
  vw_InvoiceBalance:
    'InvoiceID, InvoiceNo, CustomerID, CustomerCode, CustomerName, TIN, OrderID, ReleaseID, DeliveryReceiptNo, SaleID, DRDate, InvoiceDate, DueDate, Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, InvoiceWithholdingTax, PaymentWithholdingTotal, PaidTotal, WithholdingTotal, CreditMemoTotal, DebitMemoTotal, RemainingBalance, DaysOverdue, PaymentStatus, IssuedBy',
};

const ROLE_STARTERS = {
  [ROLES.ADMIN]: [
    'Sino pa ang may utang na lampas 30 days?',
    'Show receivables aging summary by bucket',
    'Anong bakal o tubo ang mababa na ang stock?',
    'Magkano ang benta sa POS at invoices?',
    'Show flagged quantity mismatches and open disputes',
    'List VAT-exempt government project invoices',
  ],
  [ROLES.BILLING]: [
    'Show pending orders awaiting warehouse release',
    'May mga flagged mismatch ba ngayon?',
    'Anong presyo ng mga bakal at tubo ngayon? (Current VAT-inclusive prices)',
    'Show unpaid and overdue customer invoices',
    'Magkano ang benta sa POS sales?',
    'Anong bakal o tubo ang mababa na ang stock?',
  ],
  [ROLES.ACCOUNTING]: [
    'Sino pa ang may utang na lampas 30 days?',
    'Show receivables aging breakdown by bucket',
    'List payments recorded with BIR 2307 EWT (withholding tax)',
    'Show all open billing disputes',
    'Sino ang mga customer na may unpaid balance?',
    'Show invoices overdue by more than 60 days',
  ],
  [ROLES.WAREHOUSE]: [
    'Anong bakal o tubo ang mababa na ang stock?',
    'Show active FIFO stock batches (oldest first)',
    'Aling mga steel item ang may pending orders?',
    'Show current stock levels for all pipes and scrap',
    'Which FIFO batches still have remaining stock?',
  ],
};

// ============================================================================
// STRICT SQL SECURITY VALIDATOR (REQ096)
// ============================================================================
const FORBIDDEN_SQL_REGEX =
  /\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|EXEC|EXECUTE|MERGE|TRUNCATE|GRANT|REVOKE|DENY|INTO|WAITFOR|SHUTDOWN|REVERT|BULK|OPENROWSET|OPENQUERY|DBCC|BACKUP|RESTORE|USE|DECLARE|SET)\b|\b(XP_|SP_)[A-Z0-9_]*/i;

const MALICIOUS_QUESTION_REGEX =
  /\b(DELETE\s+FROM|DROP\s+TABLE|DROP\s+DATABASE|DROP\s+VIEW|TRUNCATE\s+TABLE|ALTER\s+TABLE|INSERT\s+INTO|UPDATE\s+\w+\s+SET|EXEC\s+|EXECUTE\s+|XP_CMDSHELL|SP_DEDUCTSTOCKFIFO|PASSWORDHASH|USERACCOUNT|SYS\.TABLES|UNION\s+SELECT)\b|--|\/\*/i;

function stripSqlStringLiterals(sqlText) {
  return sqlText.replace(/N?'([^']|'')*'/g, "''");
}

function validateReadOnlySql(rawSql, roleName) {
  const allowedViews = (ROLE_ALLOWED_VIEWS[roleName] || []).map((v) => v.toLowerCase());
  const allowedSet = new Set(allowedViews);

  if (typeof rawSql !== 'string' || !rawSql.trim()) {
    return { valid: false, reason: 'No SQL query was generated.' };
  }

  let sqlText = rawSql.trim();
  // Strip single trailing semicolon if present
  sqlText = sqlText.replace(/;\s*$/, '').trim();

  // 1. Must start with SELECT
  if (!/^SELECT\b/i.test(sqlText)) {
    return { valid: false, reason: 'Only read-only SELECT queries are permitted.' };
  }

  // 2. Reject comments
  if (sqlText.includes('--') || sqlText.includes('/*') || sqlText.includes('*/')) {
    return { valid: false, reason: 'SQL comments are prohibited.' };
  }

  // 3. Reject multiple statements
  const stripped = stripSqlStringLiterals(sqlText);
  if (stripped.includes(';')) {
    return { valid: false, reason: 'Multiple SQL statements are prohibited.' };
  }

  // 4. Reject forbidden DML/DDL/procedure keywords
  const forbiddenMatch = stripped.match(FORBIDDEN_SQL_REGEX);
  if (forbiddenMatch) {
    return {
      valid: false,
      reason: `Forbidden SQL keyword detected: "${forbiddenMatch[0].toUpperCase()}". Only read-only SELECT queries are allowed.`,
    };
  }

  // 5. Reject system catalogs
  if (/\b(SYS|INFORMATION_SCHEMA|MASTER|MSDB|TEMPDB)\s*\./i.test(stripped)) {
    return { valid: false, reason: 'System catalog access is prohibited.' };
  }

  // 6. Validate every referenced FROM / JOIN object against role whitelist
  const refRegex = /\b(?:FROM|JOIN)\s+(?:\[?([A-Za-z0-9_]+)\]?\.)?\[?([A-Za-z0-9_]+)\]?/gi;
  const referencedViews = [];
  let match;
  while ((match = refRegex.exec(stripped)) !== null) {
    const schemaName = match[1] ? match[1].toLowerCase() : 'dbo';
    const objName = match[2];
    if (schemaName !== 'dbo') {
      return {
        valid: false,
        reason: `Schema "${match[1]}" is not authorized. Only dbo role-scoped views are permitted.`,
      };
    }
    referencedViews.push(objName);
    if (!allowedSet.has(objName.toLowerCase())) {
      return {
        valid: false,
        reason: `View or table "${objName}" is outside the authorized scope for role "${roleName}".`,
      };
    }
  }

  if (referencedViews.length === 0) {
    return {
      valid: false,
      reason: 'Query must reference at least one authorized KiloBill read-only view.',
    };
  }

  return { valid: true, sql: sqlText, referencedViews };
}

// ============================================================================
// LANGUAGE HELPER & BILINGUAL INTENT MATCHER (English / Filipino / Taglish)
// ============================================================================
function isTaglish(text) {
  return /\b(sino|magkano|anong|ano|aling|ilan|utang|benta|bakal|ngayon|lampas|lagpas|mababa|bayad|presyo|kliyente|tubo|timbang|hindi|meron|mayroon|mga|kulang|paubos|luma|reklamo)\b/i.test(
    text
  );
}

function extractDaysThreshold(text) {
  const m = text.match(/(?:lampas|lagpas|over|more\s+than|above|greater\s+than|>|>=)\s*(\d+)\s*(?:days?|araw)?/i);
  if (m) return Math.max(0, Math.min(3650, parseInt(m[1], 10)));
  const m2 = text.match(/(\d+)\s*\+?\s*(?:days?|araw)\s*(?:overdue|past\s*due|late|lampas)/i);
  if (m2) return Math.max(0, Math.min(3650, parseInt(m2[1], 10)));
  return null;
}

function fmtPhp(val) {
  return `₱${Number(val || 0).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtKg(val) {
  return `${Number(val || 0).toLocaleString('en-PH', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  })} kg`;
}

function fmtPcs(val) {
  return `${Number(val || 0).toLocaleString('en-PH', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })} pcs`;
}

function fmtDualUnitSummary(rows, qtyField) {
  const pcsTotal = rows
    .filter((r) => r.BillingUnit === 'Piece')
    .reduce((s, r) => s + Number(r[qtyField] || 0), 0);
  const kgTotal = rows
    .filter((r) => r.BillingUnit === 'Kg')
    .reduce((s, r) => s + Number(r[qtyField] || 0), 0);
  const parts = [];
  if (pcsTotal > 0) parts.push(fmtPcs(pcsTotal));
  if (kgTotal > 0) parts.push(fmtKg(kgTotal));
  if (!parts.length) return '0 units';
  return parts.join(' + ');
}

function hasView(roleName, viewName) {
  return (ROLE_ALLOWED_VIEWS[roleName] || []).includes(viewName);
}

function resolveBuiltInIntent(question, roleName) {
  const q = question.toLowerCase();
  const tl = isTaglish(question);

  // Domain checks for role-scoped refusals (so Warehouse never sees financials, etc.)
  const asksFinancial =
    /\b(invoice|utang|receivable|overdue|aging|ageing|payment|bayad|ewt|withholding|2307|dispute|reklamo|memo|benta|sales|revenue|kita|pos|price|presyo|halaga|magkano|credit\s*limit)\b/i.test(
      q
    );
  const asksWarehouseOnly = /\b(batch|batches|fifo|lot)\b/i.test(q);
  const asksInventory =
    /\b(stock|inventory|imbentaryo|bakal|steel|pipe|tubo|reorder|low[\s-]?stock|mababa|paubos|kulang)\b/i.test(
      q
    );

  if (roleName === ROLES.WAREHOUSE && asksFinancial && !asksInventory && !asksWarehouseOnly) {
    return {
      refused: true,
      summary: tl
        ? 'Paumanhin, ang Warehouse Staff role ay limitado lamang sa inventory, low-stock alerts, FIFO batches, at pending order quantities. Hindi maaring tingnan ang invoices, receivables, presyo, o sales revenue.'
        : 'Access restricted: Your Warehouse Staff role can only query steel inventory, low-stock alerts, FIFO stock batches, and pending fulfillment quantities. Invoices, receivables, pricing, and sales data are outside your role scope.',
    };
  }

  if (roleName === ROLES.ACCOUNTING && (asksWarehouseOnly || asksInventory) && !asksFinancial) {
    return {
      refused: true,
      summary: tl
        ? 'Paumanhin, ang Accounting Staff role ay naka-scope lamang sa invoices, receivables aging, payments/EWT, at billing disputes. Hindi sakop ang warehouse stock o FIFO batches.'
        : 'Access restricted: Your Accounting Staff role is scoped to invoices, receivables aging, payments/EWT, and billing disputes. Warehouse inventory and FIFO batch views are outside your role scope.',
    };
  }

  // 1. Flagged quantity/weight mismatches (Admin, Billing)
  if (/\b(mismatch|flagged|discrepancy|variance|magkaiba|hindi\s+tugma|timbang)\b/i.test(q)) {
    if (!hasView(roleName, 'vw_AI_Orders')) {
      return {
        refused: true,
        summary: `Quantity/weight mismatch verification views are restricted to Billing Clerk and Admin / Management roles (your role: ${roleName}).`,
      };
    }
    return {
      sql: `SELECT TOP (50) OrderID, OrderNo, OrderDate, CustomerName, OrderStatus, TotalOrderedQty, TotalReportedQty, TotalDeliveryReceiptQty, TotalVerifiedQty, FlaggedMismatchCount FROM dbo.vw_AI_Orders WHERE FlaggedMismatchCount > 0 ORDER BY OrderDate DESC`,
      linkTarget: { type: 'order', idField: 'OrderID' },
      summarize: (rows) =>
        rows.length === 0
          ? tl
            ? 'Walang naka-flag na quantity/weight mismatch sa ngayon.'
            : 'There are currently no flagged quantity/weight mismatches.'
          : tl
          ? `May ${rows.length} order na may naka-flag na quantity/weight mismatch. I-click ang row para buksan ang order.`
          : `Found ${rows.length} order(s) with flagged quantity/weight mismatches. Click any row to inspect the order.`,
    };
  }

  // 2. Low-stock items / Reorder alerts (Admin, Billing, Warehouse)
  if (/\b(low[\s-]?stock|mababa|kulang|paubos|ubos|reorder|restock|kritikal)\b/i.test(q)) {
    if (!hasView(roleName, 'vw_AI_Warehouse') && !hasView(roleName, 'vw_AI_Inventory')) {
      return {
        refused: true,
        summary: `Inventory views are not authorized for role "${roleName}".`,
      };
    }
    const useWarehouseView = roleName === ROLES.WAREHOUSE;
    return {
      sql: useWarehouseView
        ? `SELECT TOP (50) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, StockQty, ReorderLevel, StockStatus, ActiveBatchCount, OldestActiveBatchNo, PendingOrderQty FROM dbo.vw_AI_Warehouse WHERE IsLowStock = 1 AND IsActive = 1 ORDER BY StockQty ASC`
        : `SELECT TOP (50) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, StockQty, ReorderLevel, StockStatus, ActiveBatchCount, CurrentUnitPrice FROM dbo.vw_AI_Inventory WHERE StockStatus = N'Low Stock' AND IsActive = 1 ORDER BY StockQty ASC`,
      linkTarget: { type: 'item', idField: 'ItemID' },
      summarize: (rows) =>
        rows.length === 0
          ? tl
            ? 'Magandang balita — lahat ng active na bakal at tubo ay nasa ibabaw ng reorder level.'
            : 'All active steel items are currently above their reorder levels.'
          : tl
          ? `May ${rows.length} steel item na mababa na ang stock (${fmtDualUnitSummary(rows, 'StockQty')}). I-click ang row para tingnan sa Inventory.`
          : `Found ${rows.length} steel item(s) at or below reorder level (${fmtDualUnitSummary(rows, 'StockQty')}). Click any row to open the item in Inventory.`,
    };
  }

  // 3. FIFO Stock Batches (Admin, Warehouse)
  if (/\b(fifo|batch|batches|oldest|pinakaluma|luma|remaining\s+kilo|remaining\s+kg|remaining\s+stock|lot)\b/i.test(q)) {
    if (!hasView(roleName, 'vw_AI_StockBatches')) {
      return {
        refused: true,
        summary: `FIFO Stock Batch views are restricted to Warehouse Staff and Admin / Management (your role: ${roleName}).`,
      };
    }
    const showAll = /\b(all|lahat|depleted|ubos)\b/i.test(q);
    return {
      sql: showAll
        ? `SELECT TOP (50) BatchID, BatchNo, ItemID, ItemCode, ItemName, BillingUnit, NominalSize, SourceType, QuantityKg, RemainingKg, ConsumedKg, DateRecorded, BatchStatus FROM dbo.vw_AI_StockBatches ORDER BY DateRecorded ASC, BatchID ASC`
        : `SELECT TOP (50) BatchID, BatchNo, ItemID, ItemCode, ItemName, BillingUnit, NominalSize, SourceType, QuantityKg, RemainingKg, ConsumedKg, DateRecorded, BatchStatus FROM dbo.vw_AI_StockBatches WHERE RemainingKg > 0 ORDER BY DateRecorded ASC, BatchID ASC`,
      linkTarget: { type: 'item', idField: 'ItemID' },
      summarize: (rows) => {
        const totals = fmtDualUnitSummary(rows, 'RemainingKg');
        return tl
          ? `May ${rows.length} FIFO batch (pinakaluma muna) na may kabuuang ${totals} remaining stock.`
          : `Showing ${rows.length} FIFO stock batch(es) ordered oldest-first with ${totals} total remaining stock.`;
      },
    };
  }

  // 4. Billing Disputes (Admin, Accounting)
  if (/\b(dispute|disputes|reklamo|complaint)\b/i.test(q)) {
    if (!hasView(roleName, 'vw_AI_Disputes')) {
      return {
        refused: true,
        summary: `Billing dispute query views are restricted to Accounting Staff and Admin / Management (your role: ${roleName}).`,
      };
    }
    const onlyOpen = /\b(open|bukas|unresolved|pending|active)\b/i.test(q);
    return {
      sql: onlyOpen
        ? `SELECT TOP (50) DisputeID, InvoiceID, InvoiceNo, CustomerName, DisputeType, [Description], DisputeStatus, DateFiled, LinkedMemoCount, CreditMemoTotal, DebitMemoTotal FROM dbo.vw_AI_Disputes WHERE DisputeStatus = N'Open' ORDER BY DateFiled DESC`
        : `SELECT TOP (50) DisputeID, InvoiceID, InvoiceNo, CustomerName, DisputeType, [Description], DisputeStatus, DateFiled, DateResolved, LinkedMemoCount, CreditMemoTotal, DebitMemoTotal FROM dbo.vw_AI_Disputes ORDER BY DateFiled DESC`,
      linkTarget: { type: 'dispute', idField: 'DisputeID' },
      summarize: (rows) =>
        rows.length === 0
          ? tl
            ? 'Walang nahanap na billing dispute.'
            : 'No matching billing disputes were found.'
          : tl
          ? `May ${rows.length} billing dispute na nahanap. I-click ang row para buksan.`
          : `Found ${rows.length} billing dispute(s). Click any row to inspect details.`,
    };
  }

  // 5. Payments & BIR 2307 EWT (Admin, Accounting)
  if (/\b(payment|payments|ewt|withholding|2307|collection|collections|nakolekta|binayaran|nagbayad)\b/i.test(q)) {
    if (!hasView(roleName, 'vw_AI_Payments')) {
      return {
        refused: true,
        summary: `Payment and EWT collection views are restricted to Accounting Staff and Admin / Management (your role: ${roleName}).`,
      };
    }
    const ewtOnly = /\b(ewt|withholding|2307)\b/i.test(q);
    return {
      sql: ewtOnly
        ? `SELECT TOP (50) PaymentID, PaymentDate, InvoiceID, InvoiceNo, CustomerName, AmountReceived, WithholdingTax, TotalApplied, PaymentMethod, ReferenceNo, RecordedByName FROM dbo.vw_AI_Payments WHERE WithholdingTax > 0 ORDER BY PaymentDate DESC, PaymentID DESC`
        : `SELECT TOP (50) PaymentID, PaymentDate, InvoiceID, InvoiceNo, CustomerName, AmountReceived, WithholdingTax, TotalApplied, PaymentMethod, ReferenceNo, RecordedByName FROM dbo.vw_AI_Payments ORDER BY PaymentDate DESC, PaymentID DESC`,
      linkTarget: { type: 'invoice', idField: 'InvoiceID' },
      summarize: (rows) => {
        const cashSum = rows.reduce((s, r) => s + Number(r.AmountReceived || 0), 0);
        const ewtSum = rows.reduce((s, r) => s + Number(r.WithholdingTax || 0), 0);
        return tl
          ? `May ${rows.length} payment record — kabuuang natanggap: ${fmtPhp(cashSum)}, kabuuang EWT (BIR 2307): ${fmtPhp(ewtSum)}.`
          : `Found ${rows.length} payment record(s) totaling ${fmtPhp(cashSum)} received plus ${fmtPhp(ewtSum)} in BIR 2307 withholding tax.`;
      },
    };
  }

  // 6. Receivables Aging Breakdown by Bucket (Admin, Accounting)
  if (/\b(aging|ageing|bucket|buckets)\b/i.test(q)) {
    if (!hasView(roleName, 'vw_ReceivablesAging')) {
      return {
        refused: true,
        summary: `Receivables aging report views are restricted to Accounting Staff and Admin / Management (your role: ${roleName}).`,
      };
    }
    return {
      sql: `SELECT AgingBucket, COUNT(*) AS InvoiceCount, SUM(RemainingBalance) AS TotalRemainingBalance FROM dbo.vw_ReceivablesAging GROUP BY AgingBucket ORDER BY TotalRemainingBalance DESC`,
      linkTarget: { type: null, idField: null },
      summarize: (rows) => {
        const total = rows.reduce((s, r) => s + Number(r.TotalRemainingBalance || 0), 0);
        return tl
          ? `Receivables aging summary sa ${rows.length} bucket — kabuuang open balance: ${fmtPhp(total)}.`
          : `Receivables aging breakdown across ${rows.length} active bucket(s), totaling ${fmtPhp(total)} in open receivables.`;
      },
    };
  }

  // 7. Overdue Invoices / Utang na lampas N days (Admin, Accounting, Billing)
  const daysThreshold = extractDaysThreshold(q);
  if (
    daysThreshold !== null ||
    /\b(overdue|past\s*due|lampas|lagpas|delinquent|late\s+invoice|late\s+payment)\b/i.test(q)
  ) {
    if (!hasView(roleName, 'vw_AI_Invoices')) {
      return {
        refused: true,
        summary: `Overdue invoice views are not authorized for role "${roleName}".`,
      };
    }
    const minDays = daysThreshold !== null ? daysThreshold : 0;
    const useAging = hasView(roleName, 'vw_ReceivablesAging');
    return {
      sql: useAging
        ? `SELECT TOP (50) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerID, CustomerName, DRDate, DueDate, TotalAmount, WithholdingTotal, RemainingBalance, DaysOverdue, AgingBucket, PaymentStatus FROM dbo.vw_ReceivablesAging WHERE DaysOverdue > ${minDays} ORDER BY DaysOverdue DESC, RemainingBalance DESC`
        : `SELECT TOP (50) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerID, CustomerName, DRDate, DueDate, TotalAmount, WithholdingTotal, RemainingBalance, DaysOverdue, PaymentStatus FROM dbo.vw_AI_Invoices WHERE RemainingBalance > 0 AND DaysOverdue > ${minDays} ORDER BY DaysOverdue DESC, RemainingBalance DESC`,
      linkTarget: { type: 'invoice', idField: 'InvoiceID' },
      summarize: (rows) => {
        const totalBal = rows.reduce((s, r) => s + Number(r.RemainingBalance || 0), 0);
        if (rows.length === 0) {
          return tl
            ? `Walang invoice na lampas ${minDays} araw na overdue.`
            : `No invoices found overdue by more than ${minDays} day(s).`;
        }
        return tl
          ? `May ${rows.length} overdue invoice${minDays > 0 ? ` na lampas ${minDays} araw` : ''} na may kabuuang balance na ${fmtPhp(totalBal)}. I-click ang row para buksan ang invoice.`
          : `Found ${rows.length} overdue invoice(s)${minDays > 0 ? ` past ${minDays} days` : ''} with a combined remaining balance of ${fmtPhp(totalBal)}. Click any row to open the invoice.`;
      },
    };
  }

  // 8. Unpaid Balances / Sino may utang / Open Receivables (Admin, Accounting, Billing)
  if (
    /\b(utang|unpaid|receivable|receivables|balanse|balance|collectible|hindi\s+pa\s+bayad|bayarin|partially\s+paid|open\s+invoice)\b/i.test(
      q
    )
  ) {
    if (!hasView(roleName, 'vw_AI_Invoices')) {
      return {
        refused: true,
        summary: `Receivables and unpaid balance views are not authorized for role "${roleName}".`,
      };
    }
    return {
      sql: `SELECT TOP (50) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerID, CustomerName, DRDate, InvoiceDate, DueDate, TotalAmount, InvoiceWithholdingTax, PaidTotal, WithholdingTotal, RemainingBalance, DaysOverdue, PaymentStatus FROM dbo.vw_AI_Invoices WHERE RemainingBalance > 0 ORDER BY DaysOverdue DESC, RemainingBalance DESC`,
      linkTarget: { type: 'invoice', idField: 'InvoiceID' },
      summarize: (rows) => {
        const totalBal = rows.reduce((s, r) => s + Number(r.RemainingBalance || 0), 0);
        return tl
          ? `May ${rows.length} invoice na may natitirang balanse (utang) — kabuuang balance: ${fmtPhp(totalBal)}.`
          : `Found ${rows.length} open invoice(s) with a total unpaid balance of ${fmtPhp(totalBal)}. Click any row to open the invoice.`;
      },
    };
  }

  // 9. Current Steel Price List (Admin, Billing)
  if (/\b(price|prices|pricelist|price\s+list|presyo|halaga|per\s+kilo|per\s+kg|per\s+piece|per\s+pc|rate)\b/i.test(q)) {
    if (!hasView(roleName, 'vw_CurrentPriceList')) {
      return {
        refused: true,
        summary: `Approved Price List views are restricted to Admin / Management and Billing Clerk (your role: ${roleName}).`,
      };
    }
    return {
      sql: `SELECT TOP (50) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, EndType, UnitPrice, EffectiveDate, StockQty, ApprovedByName FROM dbo.vw_CurrentPriceList ORDER BY CategoryName ASC, ItemCode ASC`,
      linkTarget: { type: 'item', idField: 'ItemID' },
      summarize: (rows) =>
        tl
          ? `Narito ang kasalukuyang aprubadong 12% VAT-inclusive unit prices (per Piece / per Kg) para sa ${rows.length} aktibong produkto ng Mayer Steel.`
          : `Showing current approved 12% VAT-inclusive unit prices (per Piece / per Kg) for ${rows.length} active Mayer Steel product(s).`,
    };
  }

  // 10. Pending / Customer Orders (Admin, Billing, Warehouse)
  if (/\b(order|orders|pending|confirmed|verified|released|delivery|pickup|for\s+release|ready\s+to\s+invoice)\b/i.test(q)) {
    if (roleName === ROLES.WAREHOUSE) {
      return {
        sql: `SELECT TOP (50) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, StockQty, ReorderLevel, PendingOrderQty, ActiveBatchCount, OldestActiveBatchNo FROM dbo.vw_AI_Warehouse WHERE PendingOrderQty > 0 ORDER BY PendingOrderQty DESC`,
        linkTarget: { type: 'item', idField: 'ItemID' },
        summarize: (rows) => {
          const totals = fmtDualUnitSummary(rows, 'PendingOrderQty');
          return tl
            ? `May ${rows.length} steel item na may pending order — kabuuang irerelease: ${totals}.`
            : `Found ${rows.length} steel item(s) with pending customer orders totaling ${totals}.`;
        },
      };
    }
    if (!hasView(roleName, 'vw_AI_Orders')) {
      return {
        refused: true,
        summary: `Customer order pipeline views are restricted to Billing Clerk and Admin / Management (your role: ${roleName}).`,
      };
    }
    let whereClause = '';
    if (/\bpending\b/i.test(q)) whereClause = `WHERE OrderStatus = N'Pending'`;
    else if (/\breleased\b/i.test(q)) whereClause = `WHERE OrderStatus = N'Released'`;
    else if (/\bready\s+to\s+invoice\b/i.test(q))
      whereClause = `WHERE OrderStatus IN (N'Verified', N'Confirmed')`;
    else if (/\bverified\b/i.test(q)) whereClause = `WHERE OrderStatus = N'Verified'`;
    else if (/\bconfirmed\b/i.test(q)) whereClause = `WHERE OrderStatus = N'Confirmed'`;

    return {
      sql: `SELECT TOP (50) OrderID, OrderNo, OrderDate, CustomerName, FulfillmentType, OrderStatus, TotalOrderedQty, AvgDiscountPct, EstimatedSubtotal, ReleaseCount, TotalVerifiedQty, FlaggedMismatchCount, InvoiceCount, InvoiceNo FROM dbo.vw_AI_Orders ${whereClause} ORDER BY OrderDate DESC, OrderID DESC`,
      linkTarget: { type: 'order', idField: 'OrderID' },
      summarize: (rows) =>
        tl
          ? `May ${rows.length} customer order na nahanap. I-click ang row para buksan ang order.`
          : `Found ${rows.length} matching customer order(s). Click any row to open the order details.`,
    };
  }

  // 11. POS Sales & Revenue (Admin, Billing)
  if (/\b(benta|sales|sale|pos|walk[\s-]?in|receipt|kita|revenue|magkano)\b/i.test(q)) {
    if (!hasView(roleName, 'vw_AI_Sales')) {
      return {
        refused: true,
        summary: `Sales and POS views are restricted to Billing Clerk and Admin / Management (your role: ${roleName}).`,
      };
    }
    const wantsToday = /\b(today|ngayon)\b/i.test(q);
    if (wantsToday && !/\bpos\b/i.test(q)) {
      return {
        sql: `SELECT TOP (50) SaleID, ReceiptNo, SaleDate, CustomerName, PaymentMethod, TotalQty, Subtotal, VATAmount, WithholdingTax, TotalAmount, LinkedInvoiceNo FROM dbo.vw_AI_Sales WHERE CAST(SaleDate AS DATE) >= DATEADD(DAY, -30, CAST(GETDATE() AS DATE)) ORDER BY SaleDate DESC`,
        linkTarget: { type: 'sale', idField: 'SaleID' },
        summarize: (rows) => {
          const todayStr = new Date().toISOString().slice(0, 10);
          const todayTotal = rows
            .filter((r) => String(r.SaleDate || '').slice(0, 10) === todayStr)
            .reduce((s, r) => s + Number(r.TotalAmount || 0), 0);
          const recentTotal = rows.reduce((s, r) => s + Number(r.TotalAmount || 0), 0);
          return tl
            ? `Benta ngayong araw: ${fmtPhp(todayTotal)}. Kabuuang POS sales sa nakaraang 30 araw (${rows.length} transaksyon): ${fmtPhp(recentTotal)}.`
            : `Today's POS sales: ${fmtPhp(todayTotal)}. Recent 30-day POS sales across ${rows.length} transaction(s): ${fmtPhp(recentTotal)}.`;
        },
      };
    }
    return {
      sql: `SELECT TOP (50) SaleID, ReceiptNo, SaleDate, CustomerName, PaymentMethod, TotalQty, Subtotal, VATAmount, WithholdingTax, TotalAmount, LinkedInvoiceNo FROM dbo.vw_AI_Sales ORDER BY SaleDate DESC, SaleID DESC`,
      linkTarget: { type: 'sale', idField: 'SaleID' },
      summarize: (rows) => {
        const total = rows.reduce((s, r) => s + Number(r.TotalAmount || 0), 0);
        return tl
          ? `May ${rows.length} POS sale record na may kabuuang benta na ${fmtPhp(total)} (VAT-inclusive).`
          : `Showing ${rows.length} POS sale record(s) totaling ${fmtPhp(total)} (VAT-inclusive).`;
      },
    };
  }

  // 12. Top Customers / VAT-Exempt Government Projects (Admin, Accounting, Billing)
  if (/\b(top\s+customer|customers?|kliyente|clients?|government|dpwh|peza|vat[\s-]?exempt)\b/i.test(q)) {
    if (!hasView(roleName, 'vw_AI_Invoices')) {
      return {
        refused: true,
        summary: `Customer billing summary views are not authorized for role "${roleName}".`,
      };
    }
    const vatExemptOnly = /\b(government|dpwh|peza|vat[\s-]?exempt)\b/i.test(q);
    if (vatExemptOnly && hasView(roleName, 'vw_AI_Admin')) {
      return {
        sql: `SELECT TOP (50) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerID, CustomerCode, CustomerName, VATRate, TotalAmount, InvoiceWithholdingTax, RemainingBalance, PaymentStatus FROM dbo.vw_AI_Admin WHERE IsVATExempt = 1 ORDER BY InvoiceDate DESC`,
        linkTarget: { type: 'invoice', idField: 'InvoiceID' },
        summarize: (rows) =>
          `Found ${rows.length} VAT-Exempt (Government / Exempt) invoice record(s). Click any row to inspect.`,
      };
    }
    return {
      sql: `SELECT TOP (25) CustomerID, CustomerCode, CustomerName, COUNT(*) AS InvoiceCount, SUM(TotalAmount) AS TotalInvoiced, SUM(PaidTotal) AS TotalPaid, SUM(RemainingBalance) AS TotalRemainingBalance FROM dbo.vw_AI_Invoices GROUP BY CustomerID, CustomerCode, CustomerName ORDER BY TotalInvoiced DESC`,
      linkTarget: { type: 'customer', idField: 'CustomerID' },
      summarize: (rows) => {
        const total = rows.reduce((s, r) => s + Number(r.TotalInvoiced || 0), 0);
        return tl
          ? `Narito ang ${rows.length} customer na naka-rank ayon sa kabuuang invoice (${fmtPhp(total)}).`
          : `Showing ${rows.length} customer(s) ranked by total invoiced volume (${fmtPhp(total)}). Click any row to open customer details.`;
      },
    };
  }

  // 13. General Steel Inventory / Stock Levels (Admin, Billing, Warehouse)
  if (asksInventory) {
    const useWarehouseView = roleName === ROLES.WAREHOUSE;
    return {
      sql: useWarehouseView
        ? `SELECT TOP (50) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, EndType, LengthM, StandardWeightKg, StockQty, ReorderLevel, StockStatus, ActiveBatchCount, OldestActiveBatchNo FROM dbo.vw_AI_Warehouse WHERE IsActive = 1 ORDER BY StockQty ASC`
        : `SELECT TOP (50) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, StockQty, ReorderLevel, StockStatus, ActiveBatchCount, CurrentUnitPrice, EstimatedStockValue FROM dbo.vw_AI_Inventory WHERE IsActive = 1 ORDER BY StockQty ASC`,
      linkTarget: { type: 'item', idField: 'ItemID' },
      summarize: (rows) => {
        const totals = fmtDualUnitSummary(rows, 'StockQty');
        return tl
          ? `May ${rows.length} aktibong steel item sa imbentaryo na may kabuuang stock na ${totals}.`
          : `Showing ${rows.length} active steel item(s) totaling ${totals} on hand.`;
      },
    };
  }

  // 14. General Invoices (Admin, Accounting, Billing)
  if (/\b(invoice|invoices|resibo|bill|billing|singil)\b/i.test(q)) {
    if (!hasView(roleName, 'vw_AI_Invoices')) {
      return {
        refused: true,
        summary: `Invoice query views are not authorized for role "${roleName}".`,
      };
    }
    return {
      sql: `SELECT TOP (50) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerID, CustomerName, DRDate, InvoiceDate, DueDate, TotalAmount, InvoiceWithholdingTax, PaidTotal, RemainingBalance, DaysOverdue, PaymentStatus FROM dbo.vw_AI_Invoices ORDER BY InvoiceDate DESC, InvoiceID DESC`,
      linkTarget: { type: 'invoice', idField: 'InvoiceID' },
      summarize: (rows) => {
        const total = rows.reduce((s, r) => s + Number(r.TotalAmount || 0), 0);
        return tl
          ? `Narito ang ${rows.length} invoice (kabuuang halaga: ${fmtPhp(total)}). I-click ang row para buksan.`
          : `Showing ${rows.length} invoice(s) totaling ${fmtPhp(total)}. Click any row to open the invoice.`;
      },
    };
  }

  return null;
}

// ============================================================================
// OPTIONAL EXTERNAL SCHEMA-ONLY LLM SQL GENERATOR (REQ097 — ZERO ROWS SENT!)
// ============================================================================
async function generateSqlViaExternalLLM(question, roleName) {
  const apiKey = (process.env.AI_API_KEY || '').trim();
  const provider = (process.env.AI_PROVIDER || '').trim().toLowerCase();
  if (!apiKey || !provider) return null;

  const allowedViews = ROLE_ALLOWED_VIEWS[roleName] || [];
  const schemaText = allowedViews
    .map((v) => `- dbo.${v} (${VIEW_SCHEMAS[v] || ''})`)
    .join('\n');

  const systemPrompt = [
    'You are a T-SQL query generator for KiloBill (SQL Server).',
    'Output ONLY a single valid T-SQL SELECT statement with TOP (50) and NO markdown fences, NO comments, and NO semicolons.',
    `The user role is "${roleName}". You MUST ONLY query these exact dbo views:`,
    schemaText,
    'If the question cannot be answered using ONLY these views, reply with the exact token: UNSUPPORTED',
  ].join('\n');

  try {
    let rawText = '';
    if (provider === 'openai') {
      const model = process.env.AI_MODEL || 'gpt-4o-mini';
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: question },
          ],
        }),
      });
      if (!resp.ok) return null;
      const data = await resp.json();
      rawText = data.choices?.[0]?.message?.content || '';
    } else if (provider === 'gemini') {
      const model = process.env.AI_MODEL || 'gemini-2.0-flash';
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\nQuestion: ${question}` }] }],
            generationConfig: { temperature: 0 },
          }),
        }
      );
      if (!resp.ok) return null;
      const data = await resp.json();
      rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    } else {
      return null;
    }

    const cleaned = rawText
      .replace(/```sql/gi, '')
      .replace(/```/g, '')
      .trim();
    if (!cleaned || cleaned.toUpperCase() === 'UNSUPPORTED') return null;
    return cleaned;
  } catch (_) {
    return null;
  }
}

function inferLinkTargetFromColumns(columns) {
  const colSet = new Set(columns);
  if (colSet.has('DisputeID')) return { type: 'dispute', idField: 'DisputeID' };
  if (colSet.has('InvoiceID')) return { type: 'invoice', idField: 'InvoiceID' };
  if (colSet.has('OrderID')) return { type: 'order', idField: 'OrderID' };
  if (colSet.has('SaleID')) return { type: 'sale', idField: 'SaleID' };
  if (colSet.has('ItemID')) return { type: 'item', idField: 'ItemID' };
  if (colSet.has('CustomerID')) return { type: 'customer', idField: 'CustomerID' };
  return { type: null, idField: null };
}

async function insertQueryLog({ userId, questionText, generatedSql, wasExecuted, resultRowCount }) {
  const res = await db.query(
    `
    INSERT INTO dbo.AIQueryLog (UserID, QuestionText, GeneratedSQL, WasExecuted, ResultRowCount)
    OUTPUT INSERTED.QueryID, INSERTED.AskedAt
    VALUES (@userId, @questionText, @generatedSql, @wasExecuted, @resultRowCount);
    `,
    {
      userId,
      questionText: String(questionText).slice(0, 500),
      generatedSql: generatedSql != null ? String(generatedSql) : null,
      wasExecuted: Boolean(wasExecuted),
      resultRowCount:
        resultRowCount !== undefined && resultRowCount !== null ? Number(resultRowCount) : null,
    }
  );
  return res.recordset[0] || {};
}

// ============================================================================
// ROUTES
// ============================================================================

// GET /api/ai/starters
router.get('/starters', requireAuth, (req, res) => {
  const role = req.user.roleName;
  return res.json({
    role,
    allowedViews: ROLE_ALLOWED_VIEWS[role] || [],
    starters: ROLE_STARTERS[role] || [],
    mode: process.env.AI_API_KEY && process.env.AI_PROVIDER ? 'hybrid-llm' : 'offline-bilingual',
  });
});

// GET /api/ai/history
router.get('/history', requireAuth, async (req, res, next) => {
  try {
    const isAdmin = req.user.roleName === ROLES.ADMIN;
    const result = await db.query(
      isAdmin
        ? `
          SELECT TOP (50)
            q.QueryID, q.UserID, u.Username, u.FullName, r.RoleName,
            q.QuestionText, q.GeneratedSQL, q.WasExecuted, q.ResultRowCount, q.AskedAt
          FROM dbo.AIQueryLog AS q
          INNER JOIN dbo.UserAccount AS u ON u.UserID = q.UserID
          INNER JOIN dbo.[Role] AS r ON r.RoleID = u.RoleID
          ORDER BY q.AskedAt DESC, q.QueryID DESC;
        `
        : `
          SELECT TOP (30)
            q.QueryID, q.UserID, u.Username, u.FullName, r.RoleName,
            q.QuestionText, q.GeneratedSQL, q.WasExecuted, q.ResultRowCount, q.AskedAt
          FROM dbo.AIQueryLog AS q
          INNER JOIN dbo.UserAccount AS u ON u.UserID = q.UserID
          INNER JOIN dbo.[Role] AS r ON r.RoleID = u.RoleID
          WHERE q.UserID = @userId
          ORDER BY q.AskedAt DESC, q.QueryID DESC;
        `,
      { userId: req.user.userId }
    );
    return res.json(result.recordset || []);
  } catch (err) {
    return next(err);
  }
});

// POST /api/ai/query
router.post('/query', requireAuth, async (req, res, next) => {
  try {
    const question = String(req.body?.question || '').trim();
    const roleName = req.user.roleName;

    if (!question) {
      return res.status(400).json({ error: 'Please enter a question in English, Filipino, or Taglish.' });
    }

    // Step 1: Immediate prompt-level SQL injection / write-attempt block (REQ096)
    if (MALICIOUS_QUESTION_REGEX.test(question)) {
      const logEntry = await insertQueryLog({
        userId: req.user.userId,
        questionText: question,
        generatedSql: null,
        wasExecuted: false,
        resultRowCount: null,
      });

      return res.json({
        queryId: logEntry.QueryID,
        blocked: true,
        wasExecuted: false,
        summary:
          'Security Guardrail Blocked: The KiloBill AI Assistant runs strictly read-only SELECT queries via kilobill_ai_readonly on role-authorized views. Write, delete, schema, or credential access requests are denied and logged.',
        sql: null,
        columns: [],
        rows: [],
        linkTarget: { type: null, idField: null },
      });
    }

    // Step 2: Built-in bilingual English / Filipino / Taglish intent resolution
    let candidateSql = null;
    let linkTarget = { type: null, idField: null };
    let summarizeFn = null;

    const intent = resolveBuiltInIntent(question, roleName);
    if (intent && intent.refused) {
      const logEntry = await insertQueryLog({
        userId: req.user.userId,
        questionText: question,
        generatedSql: null,
        wasExecuted: false,
        resultRowCount: null,
      });
      return res.json({
        queryId: logEntry.QueryID,
        blocked: true,
        wasExecuted: false,
        summary: intent.summary,
        sql: null,
        columns: [],
        rows: [],
        linkTarget: { type: null, idField: null },
      });
    }

    if (intent && intent.sql) {
      candidateSql = intent.sql;
      linkTarget = intent.linkTarget || { type: null, idField: null };
      summarizeFn = intent.summarize;
    } else {
      // Optional external schema-only LLM fallback (REQ097)
      const llmSql = await generateSqlViaExternalLLM(question, roleName);
      if (llmSql) {
        candidateSql = llmSql;
      }
    }

    // Honest refusal when question cannot be safely mapped (REQ071)
    if (!candidateSql) {
      const logEntry = await insertQueryLog({
        userId: req.user.userId,
        questionText: question,
        generatedSql: null,
        wasExecuted: false,
        resultRowCount: null,
      });
      const tl = isTaglish(question);
      return res.json({
        queryId: logEntry.QueryID,
        blocked: false,
        wasExecuted: false,
        summary: tl
          ? `Paumanhin, hindi ko matukoy ang eksaktong read-only query para sa tanong na iyon sa ilalim ng role mo (${roleName}). Subukan ang isa sa mga starter question sa ibaba.`
          : `I could not safely map that question to an authorized read-only query for your role (${roleName}). Try one of the suggested starter questions for your role.`,
        sql: null,
        columns: [],
        rows: [],
        linkTarget: { type: null, idField: null },
      });
    }

    // Step 3: Strict SQL Validator before execution (REQ096)
    const validation = validateReadOnlySql(candidateSql, roleName);
    if (!validation.valid) {
      const logEntry = await insertQueryLog({
        userId: req.user.userId,
        questionText: question,
        generatedSql: candidateSql,
        wasExecuted: false,
        resultRowCount: null,
      });
      return res.json({
        queryId: logEntry.QueryID,
        blocked: true,
        wasExecuted: false,
        summary: `Query blocked by SQL security validator: ${validation.reason}`,
        sql: null,
        columns: [],
        rows: [],
        linkTarget: { type: null, idField: null },
      });
    }

    // Step 4: Execute strictly under kilobill_ai_readonly permissions
    const rows = await db.executeAIReadOnly(validation.sql);
    const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
    if (!linkTarget.type && columns.length > 0) {
      linkTarget = inferLinkTargetFromColumns(columns);
    }

    const logEntry = await insertQueryLog({
      userId: req.user.userId,
      questionText: question,
      generatedSql: validation.sql,
      wasExecuted: true,
      resultRowCount: rows.length,
    });

    const summary = summarizeFn
      ? summarizeFn(rows)
      : rows.length === 0
      ? 'Query executed cleanly and returned 0 matching records.'
      : `Query executed cleanly under kilobill_ai_readonly and returned ${rows.length} record(s).`;

    return res.json({
      queryId: logEntry.QueryID,
      blocked: false,
      wasExecuted: true,
      summary,
      sql: validation.sql,
      columns,
      rows,
      rowCount: rows.length,
      linkTarget,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;

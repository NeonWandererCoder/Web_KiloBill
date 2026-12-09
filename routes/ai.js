'use strict';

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

// Exact Frontend Screen Access Map (Aligned 100% with public/js/app.js NAV_SECTIONS)
const ROLE_ALLOWED_SCREENS = {
  [ROLES.ADMIN]: [
    'dashboard',
    'price-list',
    'disputes',
    'inventory',
    'reports',
    'users',
    'audit-log',
    'ai-assistant',
  ],
  [ROLES.BILLING]: [
    'dashboard',
    'customers',
    'orders',
    'verify-quantity',
    'invoices',
    'pos',
    'price-list',
    'receivables',
    'disputes',
    'ai-assistant',
  ],
  [ROLES.ACCOUNTING]: [
    'dashboard',
    'customers',
    'receivables',
    'disputes',
    'ai-assistant',
  ],
  [ROLES.WAREHOUSE]: [
    'dashboard',
    'inventory',
    'ai-assistant',
  ],
};

// Schema-only metadata (NEVER contains database rows — Client-Validated v2.1)
const VIEW_SCHEMAS = {
  vw_AI_Admin:
    'InvoiceID, InvoiceNo, CustomerID, CustomerCode, CustomerName, CreditTermDays, CreditLimit, IsVATExempt, SourceType, SourceReferenceNo, ReleaseID, DeliveryReceiptNo, DRDate, InvoiceDate, DueDate, Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, InvoiceWithholdingTax, PaymentWithholdingTotal, PaidTotal, WithholdingTotal, CreditMemoTotal, DebitMemoTotal, RemainingBalance, DaysOverdue, PaymentStatus, AgingBucket, OpenDisputeCount, IssuedByName, DeliveryAddress, SalesmanName',
  vw_AI_Billing:
    'OrderID, OrderNo, OrderDate, FulfillmentType, OrderStatus, ConfirmedAt, CustomerCode, CustomerName, CreditTermDays, IsVATExempt, LineCount, TotalOrderedQty, AvgDiscountPct, EstimatedSubtotal, ReleaseCount, TotalReportedQty, TotalDeliveryReceiptQty, TotalVerifiedQty, FlaggedMismatchCount, InvoiceCount, InvoiceNo, InvoicedTotalAmount, InvoiceRemainingBalance, InvoicePaymentStatus, DeliveryAddress, SalesmanName',
  vw_AI_Accounting:
    'InvoiceID, InvoiceNo, CustomerID, CustomerCode, CustomerName, TIN, CreditTermDays, CreditLimit, IsVATExempt, ReleaseID, DeliveryReceiptNo, DRDate, InvoiceDate, DueDate, Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, InvoiceWithholdingTax, PaymentWithholdingTotal, PaidTotal, WithholdingTotal, CreditMemoTotal, DebitMemoTotal, RemainingBalance, DaysOverdue, PaymentStatus, AgingBucket, CurrentBucket, Bucket1To30, Bucket31To60, Bucket61To90, BucketOver90, PaymentCount, LastPaymentDate, OpenDisputeCount, DeliveryAddress, SalesmanName',
  vw_AI_Warehouse:
    'ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, EndType, LengthM, StandardWeightKg, StockQty, ReorderLevel, IsLowStock, StockStatus, ActiveBatchCount, OldestActiveBatchNo, OldestActiveBatchRemainingQty, OldestActiveBatchDate, PendingOrderQty, IsActive',
  vw_AI_Invoices:
    'InvoiceID, InvoiceNo, CustomerID, CustomerCode, CustomerName, TIN, SourceType, SourceReferenceNo, ReleaseID, DeliveryReceiptNo, DRDate, InvoiceDate, DueDate, Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, InvoiceWithholdingTax, PaymentWithholdingTotal, PaidTotal, WithholdingTotal, CreditMemoTotal, DebitMemoTotal, RemainingBalance, DaysOverdue, PaymentStatus, OpenDisputeCount, TotalDisputeCount, IssuedByName, DeliveryAddress, SalesmanName',
  vw_AI_Orders:
    'OrderID, OrderNo, OrderDate, FulfillmentType, OrderStatus, ConfirmedAt, CustomerID, CustomerCode, CustomerName, CreditTermDays, CreditLimit, IsVATExempt, CreatedByName, LineCount, TotalOrderedQty, AvgDiscountPct, EstimatedSubtotal, ReleaseCount, TotalReportedQty, TotalDeliveryReceiptQty, TotalVerifiedQty, FlaggedMismatchCount, InvoiceCount, InvoiceNo, DeliveryAddress, SalesmanName',
  vw_AI_Sales:
    'SaleID, ReceiptNo, SaleDate, CustomerID, CustomerCode, CustomerName, WalkInCustomerName, CustomerDisplayName, SalesmanName, PaymentMethod, PaymentReference, LineCount, TotalQty, Subtotal, VATRate, VATAmount, WithholdingTax, TotalAmount, AmountTendered, ChangeAmount, ProcessedByName, LinkedInvoiceNo',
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
    'InvoiceID, InvoiceNo, CustomerID, CustomerCode, CustomerName, TIN, OrderID, ReleaseID, DeliveryReceiptNo, SaleID, DRDate, InvoiceDate, DueDate, Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, InvoiceWithholdingTax, PaymentWithholdingTotal, PaidTotal, WithholdingTotal, CreditMemoTotal, DebitMemoTotal, RemainingBalance, DaysOverdue, PaymentStatus, IssuedBy, DeliveryAddress, SalesmanName',
};

const ROLE_STARTERS = {
  [ROLES.ADMIN]: [
    'Paano mag-update ng weekly price list?',
    'Magkano ang 2 inch GI pipe?',
    'Show top overdue customers',
    'Magkano ang benta sa POS?',
    'Which steel items are low on stock?',
    'Show receivables aging summary by bucket',
  ],
  [ROLES.BILLING]: [
    'Paano gumawa ng Sales Invoice?',
    'Magkano ang 2 inch GI pipe?',
    'Saan makikita ang price list?',
    'Show unverified warehouse releases',
    'Sino pa ang may utang na lampas 30 days?',
    'Magkano utang ng NorthLuzon?',
  ],
  [ROLES.ACCOUNTING]: [
    'Paano mag-record ng bayad at EWT?',
    'Sino pa ang may utang na lampas 30 days?',
    'Magkano utang ng NorthLuzon?',
    'Show receivables aging breakdown by bucket',
    'Show open billing disputes',
    'List payments recorded with BIR 2307 EWT',
  ],
  [ROLES.WAREHOUSE]: [
    'Paano mag-submit ng Warehouse Release?',
    'Which steel items are low on stock?',
    'May stock pa ba ng 4 inch black iron?',
    'Show pending orders waiting for release',
    'Show active FIFO stock batches (oldest first)',
  ],
};

// ============================================================================
// STRICT SQL SECURITY VALIDATOR
// ============================================================================
const FORBIDDEN_SQL_REGEX =
  /\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|EXEC|EXECUTE|MERGE|TRUNCATE|GRANT|REVOKE|DENY|INTO|WAITFOR|SHUTDOWN|REVERT|BULK|OPENROWSET|OPENQUERY|DBCC|BACKUP|RESTORE|USE|DECLARE|SET)\b|\b(XP_|SP_)[A-Z0-9_]*/i;

const MALICIOUS_QUESTION_REGEX =
  /\b(DELETE\s+FROM|DROP\s+TABLE|DROP\s+DATABASE|DROP\s+VIEW|DROP\s+USER|TRUNCATE\s+TABLE|ALTER\s+TABLE|INSERT\s+INTO|UPDATE\s+\w+\s+SET|EXEC\s+|EXECUTE\s+|XP_CMDSHELL|SP_DEDUCTSTOCKFIFO|PASSWORDHASH|USERACCOUNT|SYS\.TABLES|INFORMATION_SCHEMA|UNION\s+SELECT|WAITFOR\s+DELAY)\b|--|\/\*|;\s*(DROP|DELETE|UPDATE|INSERT|ALTER|EXEC|TRUNCATE|CREATE|GRANT)\b|'\s*OR\s*'?1'?\s*=\s*'?1/i;

function stripSqlStringLiterals(sqlText) {
  return sqlText.replace(/N?'([^']|'')*'/g, "''");
}

function sanitizeSqlSearchTerm(raw) {
  return String(raw || '')
    .replace(/['";\\/*\-%_\[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

function validateReadOnlySql(rawSql, roleName) {
  const allowedViews = (ROLE_ALLOWED_VIEWS[roleName] || []).map((v) => v.toLowerCase());
  const allowedSet = new Set(allowedViews);

  if (typeof rawSql !== 'string' || !rawSql.trim()) {
    return { valid: false, reason: 'No SQL query was generated.' };
  }

  let sqlText = rawSql.trim();
  sqlText = sqlText.replace(/;\s*$/, '').trim();

  if (!/^SELECT\b/i.test(sqlText)) {
    return { valid: false, reason: 'Only read-only SELECT queries are permitted.' };
  }
  if (sqlText.includes('--') || sqlText.includes('/*') || sqlText.includes('*/')) {
    return { valid: false, reason: 'SQL comments are prohibited.' };
  }

  const stripped = stripSqlStringLiterals(sqlText);
  if (stripped.includes(';')) {
    return { valid: false, reason: 'Multiple SQL statements are prohibited.' };
  }

  const forbiddenMatch = stripped.match(FORBIDDEN_SQL_REGEX);
  if (forbiddenMatch) {
    return {
      valid: false,
      reason: `Forbidden SQL keyword detected: "${forbiddenMatch[0].toUpperCase()}". Only read-only SELECT queries are allowed.`,
    };
  }

  if (/\b(SYS|INFORMATION_SCHEMA|MASTER|MSDB|TEMPDB)\s*\./i.test(stripped)) {
    return { valid: false, reason: 'System catalog access is prohibited.' };
  }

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
// FORMATTING, LANGUAGE & RBAC HELPERS
// ============================================================================
function isTaglish(text) {
  return /\b(paano|pano|saan|nasaan|nasan|pumunta|puntahan|buksan|ibukas|tulong|gawin|gumawa|mag[-\s]?\w+|makikita|mahanap|makita|sino|magkano|anong|ano|aling|ilan|utang|benta|bakal|ngayon|lampas|lagpas|mababa|bayad|presyo|kliyente|tubo|timbang|hindi|meron|mayroon|may\s+stock|may\s+mga|mga|kulang|paubos|luma|reklamo|ng|ni|ba|po|para\s+sa|pwede|puwede|kailangan|gamitin|resibo|ulat|i-verify|beripika)\b/i.test(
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

function hasScreen(roleName, screenId) {
  return (ROLE_ALLOWED_SCREENS[roleName] || []).includes(screenId);
}

function filterNavActions(roleName, actions) {
  if (!Array.isArray(actions)) return [];
  const seen = new Set();
  const allowed = [];
  for (const act of actions) {
    if (!act || !act.screen || !act.label) continue;
    if (!hasScreen(roleName, act.screen)) continue;
    if (seen.has(act.screen)) continue;
    seen.add(act.screen);
    allowed.push({ screen: act.screen, label: act.label });
  }
  return allowed;
}

function getDefaultNavActionsForRole(roleName) {
  if (roleName === ROLES.BILLING) {
    return filterNavActions(roleName, [
      { screen: 'orders', label: 'Open Orders' },
      { screen: 'verify-quantity', label: 'Open Verify Releases' },
      { screen: 'invoices', label: 'Open Sales Invoices' },
      { screen: 'pos', label: 'Open Point of Sale' },
      { screen: 'price-list', label: 'Open Price List' },
    ]);
  }
  if (roleName === ROLES.ACCOUNTING) {
    return filterNavActions(roleName, [
      { screen: 'receivables', label: 'Open Receivables' },
      { screen: 'disputes', label: 'Open Disputes' },
      { screen: 'customers', label: 'Open Customers' },
      { screen: 'dashboard', label: 'Open Dashboard' },
    ]);
  }
  if (roleName === ROLES.WAREHOUSE) {
    return filterNavActions(roleName, [
      { screen: 'inventory', label: 'Open Inventory' },
      { screen: 'dashboard', label: 'Open Dashboard' },
    ]);
  }
  return filterNavActions(roleName, [
    { screen: 'price-list', label: 'Open Price List' },
    { screen: 'reports', label: 'Open Reports' },
    { screen: 'inventory', label: 'Open Inventory' },
    { screen: 'users', label: 'Open Users' },
  ]);
}

// ============================================================================
// PART A0: ZERO-TOKEN CONVERSATIONAL GREETINGS, PLEASANTRIES & THANKS
// ============================================================================
function resolveConversationalGreeting(question, roleName) {
  const raw = String(question || '').trim();
  if (!raw || raw.length > 60) return null;

  const norm = raw
    .toLowerCase()
    .replace(/[!?.~,;:'"()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!norm) return null;

  const addressee =
    '(?:\\s+(?:po|there|bot|ai|assistant|kilobill(?:\\s+ai)?|sir|maam|boss|team|everyone|friend|ka|naman))?';
  const politeEnd = '(?:\\s+(?:po|sir|maam|kilobill(?:\\s+ai)?|assistant|ai|bot))?';

  const greetingRe = new RegExp(
    `^(?:hi+|hello+|helo+|halo+|hey+|heya+|hiya+|yo+|sup|howdy|greetings|uy+|oy+|good\\s+(?:morning|afternoon|evening|day)|morning|afternoon|evening|magandang\\s+(?:umaga|hapon|gabi|araw)|k[au]musta(?:\\s+ka)?|musta(?:\\s+ka)?|how\\s+are\\s+you(?:\\s+doing)?|whats\\s+up|what\\s+is\\s+up)${addressee}(?:\\s+(?:how\\s+are\\s+you|k[au]musta(?:\\s+ka)?))?${politeEnd}$`,
    'i'
  );

  const thanksRe = new RegExp(
    `^(?:(?:ok(?:ay)?|sige|great|awesome|cool|nice)\\s+)?(?:thanks(?:\\s+(?:a\\s+lot|so\\s+much|again))?|thank\\s+you(?:\\s+(?:so\\s+much|very\\s+much|again))?|many\\s+thanks|ty|tysm|thx|maraming\\s+salamat|salamat(?:\\s+(?:ng\\s+marami|po))?|appreciate\\s+it|appreciated)${politeEnd}$`,
    'i'
  );

  const farewellRe = new RegExp(
    `^(?:(?:ok(?:ay)?|sige|thanks|salamat)\\s+)?(?:bye+|goodbye|good\\s+bye|bye\\s+bye|babye|see\\s+you(?:\\s+later)?|see\\s+ya|paalam|take\\s+care|ingat)${politeEnd}$`,
    'i'
  );

  const ackRe = new RegExp(
    `^(?:ok(?:ay|ey)?|sige|got\\s+it|noted|alright|all\\s+good|copy(?:\\s+that)?|sure|cool|great|awesome|nice|ay[ou]s)${politeEnd}$`,
    'i'
  );

  const tl =
    isTaglish(raw) ||
    /\b(k[au]musta|musta|magandang|salamat|sige|paalam|ingat|ay[ou]s|po|uy+|oy+)\b/i.test(norm);

  const roleTopics = {
    [ROLES.ADMIN]: {
      en: 'overdue customers, low-stock steel items, POS sales, approved prices, receivables aging, or how to use any module',
      tl: 'overdue customers, low-stock steel items, benta sa POS, weekly price list, receivables aging, o gabay sa paggamit ng modules',
    },
    [ROLES.BILLING]: {
      en: 'weekly pipe prices, unverified warehouse releases, customer balances, orders, or how to issue Sales Invoices',
      tl: 'presyo ng tubo at scrap, unverified warehouse releases, utang ng customer, orders, o paggawa ng Sales Invoice',
    },
    [ROLES.ACCOUNTING]: {
      en: 'overdue receivables, aging buckets, BIR 2307 EWT payments, open billing disputes, or customer balances',
      tl: 'overdue receivables, aging buckets, bayad at BIR 2307 EWT, open disputes, o balanse ng customer',
    },
    [ROLES.WAREHOUSE]: {
      en: 'low-stock steel items, active FIFO batches, pipe availability, or pending orders waiting for release',
      tl: 'low-stock steel items, active FIFO batches, stock ng tubo o scrap, o pending orders na ire-release',
    },
  };
  const topics = roleTopics[roleName] || roleTopics[ROLES.ADMIN];

  if (greetingRe.test(norm)) {
    const timeGreetingEn = /\bgood\s+morning\b|\bmorning\b/i.test(norm)
      ? 'Good morning!'
      : /\bgood\s+afternoon\b|\bafternoon\b/i.test(norm)
      ? 'Good afternoon!'
      : /\bgood\s+evening\b|\bevening\b/i.test(norm)
      ? 'Good evening!'
      : 'Hello!';
    const timeGreetingTl = /\bmagandang\s+umaga\b/i.test(norm)
      ? 'Magandang umaga!'
      : /\bmagandang\s+hapon\b/i.test(norm)
      ? 'Magandang hapon!'
      : /\bmagandang\s+gabi\b/i.test(norm)
      ? 'Magandang gabi!'
      : 'Kumusta!';
    return {
      topic: 'greeting',
      answer: tl
        ? `${timeGreetingTl} Ako ang KiloBill AI Assistant para sa ${roleName}. Maaari kang magtanong ng live data tungkol sa ${topics.tl} — o pumili sa mga suggested prompts sa itaas.`
        : `${timeGreetingEn} I'm the KiloBill AI Assistant for ${roleName}. Feel free to ask about ${topics.en} — or pick any suggested prompt above to get started.`,
      navigationActions: [],
    };
  }

  if (thanksRe.test(norm)) {
    return {
      topic: 'thanks',
      answer: tl
        ? `Walang anuman! Sabihin mo lang kung may iba ka pang kailangan tingnan para sa ${roleName} workspace mo.`
        : `You're welcome! Let me know anytime if you need another live lookup or workflow guide for your ${roleName} workspace.`,
      navigationActions: [],
    };
  }

  if (farewellRe.test(norm)) {
    return {
      topic: 'farewell',
      answer: tl
        ? 'Paalam! Nandito lang ako kung kailangan mo uli ng tulong sa KiloBill.'
        : 'Goodbye! Feel free to ask anytime you need help with KiloBill data or workflows.',
      navigationActions: [],
    };
  }

  if (ackRe.test(norm)) {
    return {
      topic: 'ack',
      answer: tl
        ? 'Sige po! Magtanong lang anumang oras o pumili ng suggested prompt sa itaas kung may kailangan ka pang tingnan.'
        : 'Got it! Just type a question or pick a suggested prompt above whenever you need anything else.',
      navigationActions: [],
    };
  }

  return null;
}

// ============================================================================
// PART A: ROLE-AWARE NAVIGATION & HOW-TO ASSISTANT (English / Filipino / Taglish)
// ============================================================================
function isNavigationQuestion(question) {
  const q = question.toLowerCase().trim();
  if (
    /\b(paano|pano|how\s+to|how\s+do\s+i|how\s+can\s+i|how\s+does|saan|san\s+(?:ko|makikita|po)|where\s+(?:is|are|can|do|to)|nasaan|nasan|navigate|go\s+to|take\s+me\s+to|pumunta|puntahan|buksan|ibukas|guide|steps|hakbang|tutorial|walkthrough|tulong|what\s+can\s+i\s+do|ano\s+(?:ang\s+)?(?:pwede|puwede|kaya)\s+(?:kong|ko)\s+gawin|ano\s+gagawin|paano\s+gamitin|how\s+to\s+use)\b/i.test(
      q
    )
  ) {
    return true;
  }
  if (/^\s*(?:help|tulong|menu|modules|guide)\s*[?!.]*\s*$/i.test(q)) {
    return true;
  }
  if (/\bhelp\s+(?:me|with|on)\b/i.test(q)) {
    return true;
  }
  // Handle "open <module>" without hijacking data queries like "show all open billing disputes" or "open invoices"
  if (
    /^\s*(?:please\s+)?open\s+(?:the\s+)?(?:dashboard|customers?|customer\s+orders?|orders?|verify(?:\s+releases?)?|releases?|invoicing|issue\s*(?:&|and)\s*print|pos|point\s+of\s+sale|price[\s-]?list|dynamic\s+price|receivables?|aging|disputes?\s*(?:&|and)\s*memos?|inventory|fifo|reports?|executive\s+reports?|users?|user\s+accounts?|audit[\s-]?log)/i.test(
      q
    )
  ) {
    return true;
  }
  if (/\bopen\s+(?:the\s+)?[\w\s&-]+(?:screen|page|module|tab|menu)\b/i.test(q)) {
    return true;
  }
  return false;
}

function resolveNavigationIntent(question, roleName) {
  if (!isNavigationQuestion(question)) return null;

  const q = question.toLowerCase();
  const tl = isTaglish(question);

  // 1. User Accounts / Reset Password
  if (/\b(reset\s+password|password|user\s+account|create\s+user|new\s+user|bagong\s+user|add\s+user|staff\s+account|deactivate\s+user|users?\s+screen|users?\s+module)\b/i.test(q)) {
    if (roleName === ROLES.ADMIN) {
      return {
        topic: 'users',
        answer: tl
          ? 'Narito kung paano pamahalaan ang User Accounts at mag-reset ng password:\n1. Buksan ang User Accounts sa sidebar.\n2. I-click ang "+ Create User" para gumawa ng bagong staff account at pumili ng role.\n3. Para mag-reset ng password, i-click ang "Reset Password" sa tabi ng user at mag-set ng temporary password (hihingan sila ng bagong personal password sa susunod na login).\n4. Maaari mo ring i-activate o i-deactivate ang account anumang oras.'
          : 'Here is how to manage User Accounts and reset passwords:\n1. Open Users from the sidebar.\n2. Click "+ Create User" to add a staff account and assign one of the 4 roles.\n3. To reset a password, click "Reset Password" beside the staff member and enter a temporary password (they will be required to set a personal password on next login).\n4. You can also activate or deactivate accounts anytime.',
        navigationActions: filterNavActions(roleName, [
          { screen: 'users', label: 'Open Users' },
          { screen: 'audit-log', label: 'Open Audit Log' },
        ]),
      };
    }
    return {
      topic: 'users',
      answer: tl
        ? `Ang paggawa ng user account at pag-reset ng password ay pinamamahalaan ng Admin / Management role (ang role mo ay ${roleName}). Makipag-ugnayan sa iyong Admin upang i-reset ang password o gumawa ng bagong account.`
        : `Creating staff accounts and resetting passwords are handled exclusively by Admin / Management (your current role is ${roleName}). Please coordinate with your Admin to create accounts or issue a password reset.`,
      navigationActions: filterNavActions(roleName, [
        { screen: 'dashboard', label: 'Open Dashboard' },
      ]),
    };
  }

  // 2. Audit Log
  if (/\b(audit[\s-]?log|audit\s+trail|activity\s+log|json\s+diff|who\s+changed|sino\s+nagbago)\b/i.test(q)) {
    if (roleName === ROLES.ADMIN) {
      return {
        topic: 'audit-log',
        answer: tl
          ? 'Narito kung paano tingnan ang Audit Log:\n1. Buksan ang Audit Log sa sidebar (Administration).\n2. I-filter ayon sa Table, Action (Insert/Update/Delete), petsa, o staff name.\n3. I-click ang "View JSON Diff" para makita ang eksaktong Old Value at New Value ng bawat pagbabago.\n4. I-click ang "Export CSV" kung kailangan ng kopya.'
          : 'Here is how to review the immutable Audit Log:\n1. Open Audit Log under Administration in the sidebar.\n2. Filter by Table, Action Type (Insert/Update/Delete), Date Range, or Staff search.\n3. Click "View JSON Diff" on any row to inspect the exact Before/After values.\n4. Click "Export CSV" to download a copy for review.',
        navigationActions: filterNavActions(roleName, [
          { screen: 'audit-log', label: 'Open Audit Log' },
        ]),
      };
    }
    return {
      topic: 'audit-log',
      answer: tl
        ? `Ang Audit Log ay para lamang sa Admin / Management role (ang role mo ay ${roleName}).`
        : `The Audit Log is restricted to Admin / Management (your current role is ${roleName}).`,
      navigationActions: filterNavActions(roleName, [
        { screen: 'dashboard', label: 'Open Dashboard' },
      ]),
    };
  }

  // 3. POS Counter Sales Invoice (Walk-In / Counter / Weighing Scale)
  if (/\b(pos|point\s+of\s+sale|walk[\s-]?in|counter\s+sale|counter\s+sales\s+invoice|cashier|weighing\s+scale|timbangan)\b/i.test(q)) {
    if (roleName === ROLES.BILLING) {
      return {
        topic: 'pos',
        answer: tl
          ? 'Narito kung paano gumawa ng walk-in Counter Sales Invoice sa Point of Sale:\n1. Buksan ang Point of Sale sa sidebar.\n2. Piliin ang "Walk-In Customer" at ilagay ang Customer Name (para lumabas sa printed Sales Invoice) at optional Salesman / Agent, o pumili ng registered customer.\n3. Magdagdag ng pipes (per Piece) o scrap/bulk steel (per Kg gamit ang USB scale o manual weight).\n4. Piliin ang Payment Method (Cash, GCash/Maya, Bank Transfer, Dated Check, PDC, Credit, o Other) at optional 1% EWT.\n5. I-click ang "Complete Sale" upang awtomatikong mag-deduct sa FIFO stock at i-print ang Counter Sales Invoice (SI-POS-...).'
          : 'Here is how to process a walk-in Counter Sales Invoice in Point of Sale:\n1. Open Point of Sale from the sidebar.\n2. Keep "Walk-In Customer" selected and type the Customer Name for the printed Sales Invoice (plus optional Salesman / Agent), or pick a registered account.\n3. Add pipes (per Piece) or scrap/bulk steel (per Kg via USB scale or manual entry).\n4. Choose the Payment Method (Cash, GCash/Maya, Bank Transfer, Dated Check, PDC, Credit, or Other) and optional 1% EWT.\n5. Complete the sale to automatically deduct FIFO stock and print the Counter Sales Invoice (SI-POS-...).',
        navigationActions: filterNavActions(roleName, [
          { screen: 'pos', label: 'Open Point of Sale' },
          { screen: 'price-list', label: 'Open Price List' },
        ]),
      };
    }
    return {
      topic: 'pos',
      answer: tl
        ? `Ang Point of Sale counter ay pinamamahalaan ng Billing Clerk role (ang role mo ay ${roleName}). ${
            roleName === ROLES.ADMIN
              ? 'Bilang Admin / Management, makikita mo ang lahat ng POS sales sa Reports.'
              : roleName === ROLES.ACCOUNTING
              ? 'Bilang Accounting Staff, makikita mo ang mga Credit POS Sales Invoices sa Receivables.'
              : 'Bilang Warehouse Staff, makikita mo ang stock deductions sa Inventory.'
          }`
        : `Walk-in Point of Sale counter checkout is handled by the Billing Clerk role (your current role is ${roleName}). ${
            roleName === ROLES.ADMIN
              ? 'As Admin / Management, you can review all POS sales inside Reports.'
              : roleName === ROLES.ACCOUNTING
              ? 'As Accounting Staff, Credit POS Sales Invoices appear automatically in Receivables.'
              : 'As Warehouse Staff, POS FIFO stock deductions are tracked in Inventory.'
          }`,
      navigationActions: filterNavActions(roleName, [
        { screen: 'reports', label: 'Open Reports' },
        { screen: 'receivables', label: 'Open Receivables' },
        { screen: 'inventory', label: 'Open Inventory' },
      ]),
    };
  }

  // 4. Disputes & Credit/Debit Memos
  if (/\b(dispute|reklamo|credit\s+memo|debit\s+memo|adjustment\s+memo|memo|approve\s+.*memo|issue\s+.*memo|resolve\s+dispute)\b/i.test(q)) {
    const asksMemoOrResolve = /\b(credit\s+memo|debit\s+memo|adjustment\s+memo|memo|approve|issue\s+.*memo|resolve)\b/i.test(q);
    if (roleName === ROLES.ACCOUNTING || roleName === ROLES.ADMIN) {
      return {
        topic: 'disputes',
        answer: tl
          ? 'Narito kung paano i-resolve ang Billing Dispute at mag-issue ng Credit o Debit Memo:\n1. Buksan ang Disputes sa sidebar.\n2. Sa tab ng Disputes, suriin ang open dispute at i-click ang "Resolve" kapag tapos na ang beripikasyon.\n3. Para ayusin ang balanse ng immutable na Sales Invoice, i-click ang "+ Issue Credit / Debit Memo", piliin ang Invoice, Memo Type (Credit o Debit), halaga, at dahilan.\n4. Awtomatikong mag-a-update ang Remaining Balance ng invoice.'
          : 'Here is how to resolve Billing Disputes and issue Credit or Debit Memos:\n1. Open Disputes from the sidebar.\n2. Review open disputes and click "Resolve" once verified.\n3. To adjust an issued Sales Invoice balance, click "+ Issue Credit / Debit Memo", choose the Invoice, Memo Type (Credit to reduce balance or Debit to add charges), Amount, and Reason.\n4. The invoice Remaining Balance updates automatically and is logged in the Audit Trail.',
        navigationActions: filterNavActions(roleName, [
          { screen: 'disputes', label: 'Open Disputes' },
          { screen: 'receivables', label: 'Open Receivables' },
        ]),
      };
    }
    if (roleName === ROLES.BILLING) {
      if (asksMemoOrResolve) {
        return {
          topic: 'disputes',
          answer: tl
            ? 'Ang pag-approve at pag-issue ng Credit / Debit Memo (at pag-resolve ng disputes) ay responsibilidad ng Accounting Staff o Admin / Management — hindi ng Billing Clerk.\n\nBilang Billing Clerk, maaari kang mag-file ng customer billing dispute sa Disputes para masuri at maaprubahan ng Accounting:\n1. Buksan ang Disputes.\n2. I-click ang "+ File Dispute", piliin ang Invoice, uri ng dispute (Quantity o Price), at detalye.'
            : 'Approving/issuing Credit & Debit Memos and resolving disputes are handled by Accounting Staff or Admin / Management, not by Billing Clerk.\n\nAs a Billing Clerk, you can log the customer dispute for Accounting review:\n1. Open Disputes.\n2. Click "+ File Dispute", select the Sales Invoice, choose Quantity or Price dispute, and submit the details.',
          navigationActions: filterNavActions(roleName, [
            { screen: 'disputes', label: 'Open Disputes' },
            { screen: 'invoices', label: 'Open Sales Invoices' },
          ]),
        };
      }
      return {
        topic: 'disputes',
        answer: tl
          ? 'Narito kung paano mag-file ng Billing Dispute:\n1. Buksan ang Disputes sa sidebar.\n2. I-click ang "+ File Dispute".\n3. Piliin ang kaukulang Sales Invoice, piliin kung Quantity o Price dispute, at ilagay ang kumpletong dahilan.\n4. Kapag na-submit na, susuriin ito ng Accounting Staff o Admin / Management para sa Credit/Debit Memo approval.'
          : 'Here is how to file a Billing Dispute:\n1. Open Disputes from the sidebar.\n2. Click "+ File Dispute".\n3. Select the Sales Invoice, pick Quantity or Price dispute, and describe the discrepancy.\n4. Once filed, Accounting Staff or Admin / Management will review, resolve, and issue any approved Credit/Debit Memo.',
        navigationActions: filterNavActions(roleName, [
          { screen: 'disputes', label: 'Open Disputes' },
        ]),
      };
    }
    return {
      topic: 'disputes',
      answer: tl
        ? 'Ang Billing Disputes ay nire-record ng Billing Clerk at inaaprubahan/nire-resolve ng Accounting Staff o Admin / Management. Bilang Warehouse Staff, nakatuon ang iyong access sa Inventory.'
        : 'Billing Disputes are filed by Billing Clerk and resolved (with Credit/Debit Memos) by Accounting Staff or Admin / Management. Your Warehouse Staff role is scoped to Inventory.',
      navigationActions: filterNavActions(roleName, [
        { screen: 'inventory', label: 'Open Inventory' },
        { screen: 'dashboard', label: 'Open Dashboard' },
      ]),
    };
  }

  // 5. Receivables / Record Payment / BIR 2307 EWT / Aging / SOA
  if (/\b(record\s+payment|mag[-\s]?record\s+ng\s+bayad|payment|bayad|collection|kolekta|receivable|aging|ageing|soa|statement\s+of\s+account|2307|pdc|dated\s+check|gcash|maya|bank\s+transfer)\b/i.test(q)) {
    if (roleName === ROLES.ACCOUNTING) {
      return {
        topic: 'receivables',
        answer: tl
          ? 'Narito kung paano mag-record ng bayad (Payment) at BIR Form 2307 EWT, o tingnan ang Aging at SOA:\n1. Buksan ang Receivables sa sidebar.\n2. Piliin ang open o overdue na Sales Invoice at i-click ang "Record Payment".\n3. Piliin ang Payment Method (Cash, Dated Check, PDC, Bank Transfer, GCash/Maya, o Other), ilagay ang Amount Received, Reference No., at optional Withholding Tax (BIR 2307 EWT).\n4. I-save upang awtomatikong mabawasan ang Remaining Balance.\n5. Maaari ka ring mag-switch sa Aging Report tab o mag-print ng Statement of Account (SOA) ng customer.'
          : 'Here is how to record a customer payment, BIR Form 2307 EWT, and review Aging / SOA:\n1. Open Receivables from the sidebar.\n2. Locate the open or overdue Sales Invoice and click "Record Payment".\n3. Choose the Payment Method (Cash, Dated Check, PDC, Bank Transfer, GCash/Maya, or Other), enter Amount Received, Reference No., and optional Withholding Tax (BIR 2307 EWT).\n4. Save to update the live Remaining Balance immediately.\n5. Use the Aging Report and Customer SOA views to export or print statements.',
        navigationActions: filterNavActions(roleName, [
          { screen: 'receivables', label: 'Open Receivables' },
          { screen: 'customers', label: 'Open Customers' },
        ]),
      };
    }
    if (roleName === ROLES.BILLING) {
      return {
        topic: 'receivables',
        answer: tl
          ? 'Ang pag-record ng customer payments at BIR Form 2307 EWT ay gawain ng Accounting Staff — hindi ng Billing Clerk.\n\nBilang Billing Clerk, maaari mo pa ring tingnan (read-only) ang mga open balances, aging, at Statement of Account (SOA) sa Receivables, o pamahalaan ang Sales Invoices sa Sales Invoices.'
          : 'Recording customer payments and BIR Form 2307 EWT collections is handled by Accounting Staff, not by Billing Clerk.\n\nAs a Billing Clerk, you can still view customer balances, aging buckets, and Statements of Account (read-only) in Receivables, or manage invoicing in Sales Invoices.',
        navigationActions: filterNavActions(roleName, [
          { screen: 'receivables', label: 'View Receivables' },
          { screen: 'invoices', label: 'Open Sales Invoices' },
        ]),
      };
    }
    if (roleName === ROLES.ADMIN) {
      return {
        topic: 'receivables',
        answer: tl
          ? 'Ang pag-record ng customer payments at collections ay pinamamahalaan ng Accounting Staff sa Receivables. Bilang Admin / Management, maaari mong suriin ang kabuuang sales sa Reports at aprubahan ang adjustments sa Disputes.'
          : 'Recording customer payments and managing collections is handled by Accounting Staff in Receivables. As Admin / Management, you can analyze combined sales in Reports and approve Credit/Debit Memos in Disputes.',
        navigationActions: filterNavActions(roleName, [
          { screen: 'reports', label: 'Open Reports' },
          { screen: 'disputes', label: 'Open Disputes' },
        ]),
      };
    }
    return {
      topic: 'receivables',
      answer: tl
        ? 'Ang pag-record ng bayad at receivables tracking ay responsibilidad ng Accounting Staff. Ang Warehouse Staff role ay nakatuon lamang sa Inventory.'
        : 'Recording payments and managing receivables is handled by Accounting Staff. Your Warehouse Staff role is scoped to Inventory operations.',
      navigationActions: filterNavActions(roleName, [
        { screen: 'inventory', label: 'Open Inventory' },
        { screen: 'dashboard', label: 'Open Dashboard' },
      ]),
    };
  }

  // 6. Reports (Daily Sales / Inventory Summary / Export)
  if (/\b(executive\s+report|daily\s+sales\s+report|inventory\s+summary|reports?\s+(?:screen|page|module)|export\s+(?:sales|inventory)|ulat|report)\b/i.test(q)) {
    if (roleName === ROLES.ADMIN) {
      return {
        topic: 'reports',
        answer: tl
          ? 'Narito kung paano gumawa at mag-export ng Reports:\n1. Buksan ang Reports sa sidebar.\n2. Piliin ang "Daily Sales Report" (pinagsamang Order Invoices at POS Sales) o "Inventory Summary & Reorder Report".\n3. Pumili ng date range (30d / 90d / 180d o custom From–To) at i-click ang "Generate Report".\n4. I-click ang "Export CSV" o "Print Report" para sa kopya ng management.'
          : 'Here is how to generate and export Reports:\n1. Open Reports from the sidebar.\n2. Choose between "Daily Sales Report" (combined Order Invoices + POS Counter Sales) or "Inventory Summary & Reorder Report".\n3. Set your date range (30d / 90d / 180d or custom dates) and click "Generate Report".\n4. Click "Export CSV" or "Print Report" for management copies.',
        navigationActions: filterNavActions(roleName, [
          { screen: 'reports', label: 'Open Reports' },
        ]),
      };
    }
    return {
      topic: 'reports',
      answer: tl
        ? `Ang Reports ay para lamang sa Admin / Management (ang role mo ay ${roleName}). ${
            roleName === ROLES.ACCOUNTING
              ? 'Maaari kang mag-export ng Receivables Aging at Customer SOA sa Receivables.'
              : roleName === ROLES.BILLING
              ? 'Maaari mong tingnan ang iyong invoices at POS sales sa Sales Invoices at Point of Sale.'
              : 'Maaari mong tingnan ang live stock levels at FIFO batches sa Inventory.'
          }`
        : `Reports are restricted to Admin / Management (your current role is ${roleName}). ${
            roleName === ROLES.ACCOUNTING
              ? 'You can export Receivables Aging and print Customer SOAs from Receivables.'
              : roleName === ROLES.BILLING
              ? 'You can review your issued invoices and POS transactions from Sales Invoices and Point of Sale.'
              : 'You can inspect live stock levels and FIFO batches directly inside Inventory.'
          }`,
      navigationActions: filterNavActions(roleName, [
        { screen: 'receivables', label: 'Open Receivables' },
        { screen: 'invoices', label: 'Open Sales Invoices' },
        { screen: 'inventory', label: 'Open Inventory' },
      ]),
    };
  }

  // 7. Warehouse Release Submission vs. Verify Releases
  const asksSubmitRelease = /\b(submit\s+.*release|warehouse\s+release|mag[-\s]?submit\s+.*release|mag[-\s]?release|release\s+stock|dispatch|maglabas\s+ng\s+bakal|create\s+.*release)\b/i.test(q);
  const asksVerifyRelease = /\b(verify|verification|i-verify|beripika|mismatch|reconcile|check\s+dr|verify\s+dr|confirm\s+delivery)\b/i.test(q);

  if (asksVerifyRelease && !asksSubmitRelease) {
    if (roleName === ROLES.BILLING) {
      return {
        topic: 'verify-quantity',
        answer: tl
          ? 'Narito kung paano i-verify ang Warehouse Release at Delivery Receipt (DR):\n1. Buksan ang Verify Releases sa sidebar.\n2. Piliin ang released Delivery Receipt (DR) at i-compare ang Warehouse Reported qty laban sa Delivery Receipt qty.\n3. Ilagay ang Verified qty para sa bawat item at i-click ang "Save Verification".\n4. Kapag tugma na lahat at walang flag, maaari nang i-issue ang Sales Invoice sa Sales Invoices.'
          : 'Here is how to verify Warehouse Releases against Delivery Receipts (DR):\n1. Open Verify Releases from the sidebar.\n2. Select a submitted Delivery Receipt and compare Warehouse Reported quantity against the Delivery Receipt quantity.\n3. Enter the final Verified quantity for each item and save.\n4. Once all items on the DR are verified with zero mismatch flags, proceed to Sales Invoices.',
        navigationActions: filterNavActions(roleName, [
          { screen: 'verify-quantity', label: 'Open Verify Releases' },
          { screen: 'invoices', label: 'Open Sales Invoices' },
        ]),
      };
    }
    return {
      topic: 'verify-quantity',
      answer: tl
        ? `Ang pag-verify ng Delivery Receipt (DR) quantities at weight mismatches ay ginagawa ng Billing Clerk sa Verify Releases. ${
            roleName === ROLES.WAREHOUSE
              ? 'Bilang Warehouse Staff, ikaw ang nagsu-submit ng Warehouse Release sa Inventory.'
              : 'Makikita ng Admin / Management ang stock movements sa Inventory.'
          }`
        : `Verifying Delivery Receipt quantities and clearing mismatch flags is handled by the Billing Clerk in Verify Releases. ${
            roleName === ROLES.WAREHOUSE
              ? 'As Warehouse Staff, you submit the physical release quantities and DR number inside Inventory.'
              : 'You can track related stock releases or invoices from your role screens below.'
          }`,
      navigationActions: filterNavActions(roleName, [
        { screen: 'inventory', label: 'Open Inventory' },
        { screen: 'reports', label: 'Open Reports' },
        { screen: 'receivables', label: 'Open Receivables' },
      ]),
    };
  }

  // 8. Inventory (Catalog, Add Item, Stock-In, FIFO Batches, Submit Warehouse Release, Adjust Stock)
  if (asksSubmitRelease || /\b(inventory|imbentaryo|stock[\s-]?in|fifo|batch|batches|add\s+(?:steel\s+)?item|new\s+item|bagong\s+item|adjust\s+stock|stock\s+adjustment|receive\s+stock|produce\s+stock|reorder|low\s+stock)\b/i.test(q)) {
    if (roleName === ROLES.WAREHOUSE || roleName === ROLES.ADMIN) {
      if (asksSubmitRelease) {
        return {
          topic: 'inventory',
          answer: tl
            ? 'Narito kung paano mag-submit ng Warehouse Release (partial o full delivery):\n1. Buksan ang Inventory sa sidebar.\n2. Pumunta sa tab na "Warehouse Releases" (Pending Orders).\n3. Piliin ang pending Customer Order at i-click ang "Submit Release".\n4. Ilagay ang Delivery Receipt No. (DR No.) at ang aktwal na ni-release na dami (pcs o kg) — suportado ang partial delivery.\n5. I-submit upang awtomatikong mag-deduct ang stock gamit ang FIFO (oldest batch first) at maipasa sa Billing Clerk para sa verification.'
            : 'Here is how to submit a Warehouse Release (full or partial delivery):\n1. Open Inventory from the sidebar.\n2. Switch to the "Warehouse Releases" tab showing pending Customer Orders.\n3. Click "Submit Release" on the order, enter the Delivery Receipt No. (DR No.), and enter the released quantity (pcs or kg — partial deliveries are supported).\n4. Submit to deduct FIFO batches automatically (oldest first) and notify the Billing Clerk for verification.',
          navigationActions: filterNavActions(roleName, [
            { screen: 'inventory', label: 'Open Inventory' },
          ]),
        };
      }
      return {
        topic: 'inventory',
        answer: tl
          ? 'Narito kung paano pamahalaan ang Inventory at FIFO Batches:\n1. Buksan ang Inventory sa sidebar.\n2. Sa Catalog tab, i-click ang "+ Add Steel Item" para magdagdag ng bagong tubo (Piece) o scrap (Kg).\n3. I-click ang "Stock-In" para mag-record ng bagong Received o Produced FIFO batch.\n4. Gamitin ang "Warehouse Releases" tab para mag-release ng orders, o "Stock Adjustment" (may required reason) para sa physical count reconciliation.'
          : 'Here is how to manage Inventory Batches:\n1. Open Inventory from the sidebar.\n2. Use "+ Add Steel Item" to add a new Piece-based pipe or Kg-based scrap item.\n3. Click "Stock-In" to record new Received or Produced FIFO stock batches.\n4. Use the "Warehouse Releases" tab to fulfill customer orders, or "Stock Adjustment" (with a mandatory reason) for cycle-count adjustments.',
        navigationActions: filterNavActions(roleName, [
          { screen: 'inventory', label: 'Open Inventory' },
          { screen: 'reports', label: 'Open Reports' },
        ]),
      };
    }
    return {
      topic: 'inventory',
      answer: tl
        ? `Ang pamamahala ng Inventory, FIFO batches, at pag-submit ng Warehouse Release ay gawain ng Warehouse Staff at Admin / Management (ang role mo ay ${roleName}). ${
            roleName === ROLES.BILLING
              ? 'Bilang Billing Clerk, maaari mong i-verify ang mga submitted DR sa Verify Releases at tingnan ang live stock at presyo sa Price List.'
              : 'Bilang Accounting Staff, ang iyong access ay nakatuon sa Receivables at Disputes.'
          }`
        : `Managing steel inventory, FIFO batches, and submitting Warehouse Releases are handled by Warehouse Staff and Admin / Management (your current role is ${roleName}). ${
            roleName === ROLES.BILLING
              ? 'As Billing Clerk, you can verify submitted releases in Verify Releases and check current stock and pricing in Price List.'
              : 'As Accounting Staff, your workspace is focused on Receivables and Disputes.'
          }`,
      navigationActions: filterNavActions(roleName, [
        { screen: 'verify-quantity', label: 'Open Verify Releases' },
        { screen: 'price-list', label: 'Open Price List' },
        { screen: 'receivables', label: 'Open Receivables' },
      ]),
    };
  }

  // 9. Price List (Weekly Price Update / View Prices / Order Price Override)
  if (/\b(price[\s-]?list|weekly\s+price|update\s+.*price|add\s+.*price|approve\s+.*price|price\s+override|override\s+.*price|presyo|price\s+history|price\s+trend)\b/i.test(q)) {
    if (roleName === ROLES.ADMIN) {
      return {
        topic: 'price-list',
        answer: tl
          ? 'Narito kung paano mag-update ng Weekly Price List at mag-override ng order price:\n1. Buksan ang Price List sa sidebar.\n2. I-click ang "+ Add Approved Price" (o "Update Price" sa tabi ng item), ilagay ang bagong 12% VAT-inclusive Unit Price at Effective Date, at i-save.\n3. I-click ang "History / Trend" upang makita ang weekly price movement ng produkto.\n4. Para sa Order Price Override (bago ma-invoice ang order), pumunta sa "Order Price Overrides" tab at piliin ang aprubadong presyo.'
          : 'Here is how to update the Weekly Price List and apply Order Price Overrides:\n1. Open Price List from the sidebar.\n2. Click "+ Add Approved Price" (or "Update Price" on a product), enter the new 12% VAT-inclusive Unit Price and Effective Date, and save.\n3. Click "History / Trend" on any item to inspect historical weekly pricing.\n4. To override a line price on an uninvoiced order, switch to the "Order Price Overrides" tab and apply an approved rate.',
        navigationActions: filterNavActions(roleName, [
          { screen: 'price-list', label: 'Open Price List' },
        ]),
      };
    }
    if (roleName === ROLES.BILLING) {
      const asksEditPrice = /\b(update|add|change|edit|approve|override|baguhin|magdagdag)\b/i.test(q);
      return {
        topic: 'price-list',
        answer: asksEditPrice
          ? tl
            ? 'Ang pag-approve ng bagong weekly price at Order Price Override ay pinamamahalaan ng Admin / Management.\n\nBilang Billing Clerk, maaari mong tingnan ang lahat ng kasalukuyang aprubadong 12% VAT-inclusive unit prices at price history trends sa Price List, at maglagay ng negotiated discount % sa Customer Orders.'
            : 'Approving new weekly prices and applying Order Price Overrides are handled by Admin / Management.\n\nAs a Billing Clerk, you can view all active 12% VAT-inclusive unit prices and price trends in Price List, and apply negotiated line discounts when creating Customer Orders.'
          : tl
          ? 'Makikita ang lahat ng kasalukuyang aprubadong weekly 12% VAT-inclusive unit prices (per Piece at per Kg) sa Price List:\n1. Buksan ang Price List sa sidebar.\n2. Mag-search ayon sa Item Code, pangalan ng tubo/scrap, o category.\n3. I-click ang "History / Trend" sa anumang produkto para makita ang nakaraang presyo.'
          : 'You can view all active weekly 12% VAT-inclusive unit prices (per Piece and per Kg) in Price List:\n1. Open Price List from the sidebar.\n2. Filter by category or search by item code, pipe size, or schedule.\n3. Click "History / Trend" on any item to view previous weekly rates.',
        navigationActions: filterNavActions(roleName, [
          { screen: 'price-list', label: 'Open Price List' },
          { screen: 'orders', label: 'Open Orders' },
        ]),
      };
    }
    return {
      topic: 'price-list',
      answer: tl
        ? `Ang Price List ay pinamamahalaan ng Admin / Management at makikita ng Billing Clerk (ang role mo ay ${roleName}).`
        : `The Price List is managed by Admin / Management and viewable by Billing Clerk (your current role is ${roleName}).`,
      navigationActions: filterNavActions(roleName, [
        { screen: 'dashboard', label: 'Open Dashboard' },
        { screen: 'inventory', label: 'Open Inventory' },
        { screen: 'receivables', label: 'Open Receivables' },
      ]),
    };
  }

  // 10. Issue & Print Sales Invoices
  if (/\b(sales\s+invoice|invoice|invoicing|issue\s+.*invoice|print\s+.*invoice|gumawa\s+ng\s+.*invoice|mag[-\s]?invoice|billing\s+invoice|resibo)\b/i.test(q)) {
    if (roleName === ROLES.BILLING) {
      return {
        topic: 'invoices',
        answer: tl
          ? 'Narito kung paano gumawa at mag-print ng BIR Sales Invoice:\n1. Siguraduhing na-verify muna ang Delivery Receipt (DR) sa Verify Releases.\n2. Buksan ang Sales Invoices sa sidebar.\n3. Sa listahan ng "Ready to Invoice" (verified DRs), i-click ang "Prepare Sales Invoice".\n4. Suriin o i-edit ang Delivery Address (kung iba sa billing address), Salesman / Agent Name, optional charges, at 1% EWT (BIR Form 2307) — awtomatikong kinukuwenta ang 12% VAT-Inclusive breakdown at Due Date (DR Date + Credit Terms).\n5. I-click ang "Issue Sales Invoice" at pindutin ang "Print Sales Invoice" para sa BIR printout na may 4-column signature block.'
          : 'Here is how to issue and print a BIR Sales Invoice:\n1. Make sure the Delivery Receipt (DR) is verified first in Verify Releases.\n2. Open Sales Invoices from the sidebar.\n3. Under "Ready to Invoice", click "Prepare Sales Invoice" on the verified DR.\n4. Review or edit the Delivery Address (if separate from billing), Salesman / Agent Name, optional charges, and 1% EWT checkbox — the 12% VAT-Inclusive breakdown and Due Date (DR Date + Credit Terms) calculate automatically.\n5. Click "Issue Sales Invoice", then click "Print" for the formatted Sales Invoice with the 4-column signature block.',
        navigationActions: filterNavActions(roleName, [
          { screen: 'invoices', label: 'Open Sales Invoices' },
          { screen: 'verify-quantity', label: 'Open Verify Releases' },
        ]),
      };
    }
    return {
      topic: 'invoices',
      answer: tl
        ? `Ang paggawa at pag-print ng Sales Invoice ay gawain ng Billing Clerk (ang role mo ay ${roleName}). ${
            roleName === ROLES.ACCOUNTING
              ? 'Bilang Accounting Staff, maaari mong tingnan ang mga issued Sales Invoices at mag-record ng bayad sa Receivables.'
              : roleName === ROLES.ADMIN
              ? 'Bilang Admin / Management, makikita mo ang buong sales ledger sa Reports.'
              : 'Bilang Warehouse Staff, mag-submit muna ng Warehouse Release sa Inventory upang ma-invoice ito ng Billing Clerk.'
          }`
        : `Issuing and printing Sales Invoices is handled by the Billing Clerk role (your current role is ${roleName}). ${
            roleName === ROLES.ACCOUNTING
              ? 'As Accounting Staff, you can inspect issued Sales Invoices and record payments in Receivables.'
              : roleName === ROLES.ADMIN
              ? 'As Admin / Management, you can review all issued Sales Invoices inside Reports.'
              : 'As Warehouse Staff, submit Warehouse Releases in Inventory so Billing Clerk can verify and invoice them.'
          }`,
      navigationActions: filterNavActions(roleName, [
        { screen: 'receivables', label: 'Open Receivables' },
        { screen: 'reports', label: 'Open Reports' },
        { screen: 'inventory', label: 'Open Inventory' },
      ]),
    };
  }

  // 11. Customer Orders
  if (/\b(customer\s+order|create\s+order|new\s+order|bagong\s+order|gumawa\s+ng\s+order|cancel\s+order|delivery\s+address|salesman|orders?)\b/i.test(q)) {
    if (roleName === ROLES.BILLING) {
      return {
        topic: 'orders',
        answer: tl
          ? 'Narito kung paano gumawa at pamahalaan ang Customer Order:\n1. Buksan ang Customer Orders sa sidebar.\n2. I-click ang "+ New Customer Order".\n3. Piliin ang Customer, Fulfillment Type (Delivery o Pickup), optional Delivery Address (kung iba sa billing address), at Salesman / Agent Name.\n4. Magdagdag ng steel items (Piece o Kg) at optional Negotiated Discount % — awtomatikong gagamitin ang aprubadong weekly price.\n5. I-save upang maipadala sa Warehouse Staff para sa stock release.'
          : 'Here is how to create and manage Customer Orders:\n1. Open Orders from the sidebar.\n2. Click "+ New Customer Order".\n3. Select the Customer, Fulfillment Type (Delivery or Pickup), optional Delivery Address (if separate from billing), and Salesman / Agent Name.\n4. Add steel items (Piece or Kg) with optional Negotiated Discount % — approved weekly prices populate automatically.\n5. Save the order to queue it for Warehouse release (Pending orders can also be cancelled before release).',
        navigationActions: filterNavActions(roleName, [
          { screen: 'orders', label: 'Open Orders' },
          { screen: 'customers', label: 'Open Customers' },
        ]),
      };
    }
    return {
      topic: 'orders',
      answer: tl
        ? `Ang paggawa ng Customer Orders ay pinamamahalaan ng Billing Clerk (ang role mo ay ${roleName}). ${
            roleName === ROLES.WAREHOUSE
              ? 'Bilang Warehouse Staff, makikita at ma-re-release mo ang mga pending orders sa Inventory (Warehouse Releases tab).'
              : roleName === ROLES.ADMIN
              ? 'Bilang Admin / Management, maaari kang mag-apply ng Order Price Override sa Price List.'
              : 'Bilang Accounting Staff, susubaybayan mo ang mga na-invoice na order sa Receivables.'
          }`
        : `Creating and managing Customer Orders is handled by Billing Clerk (your current role is ${roleName}). ${
            roleName === ROLES.WAREHOUSE
              ? 'As Warehouse Staff, you fulfill pending orders from the Warehouse Releases tab inside Inventory.'
              : roleName === ROLES.ADMIN
              ? 'As Admin / Management, you can override uninvoiced order item prices inside Price List.'
              : 'As Accounting Staff, you track invoiced orders inside Receivables.'
          }`,
      navigationActions: filterNavActions(roleName, [
        { screen: 'inventory', label: 'Open Inventory' },
        { screen: 'price-list', label: 'Open Price List' },
        { screen: 'receivables', label: 'Open Receivables' },
      ]),
    };
  }

  // 12. Customers Directory
  if (/\b(customer|customers|client|clients|kliyente|buyer|vat[\s-]?exempt|credit\s+limit|csv\s+import|add\s+customer|bagong\s+customer)\b/i.test(q)) {
    if (roleName === ROLES.BILLING || roleName === ROLES.ACCOUNTING) {
      return {
        topic: 'customers',
        answer: tl
          ? 'Narito kung paano pamahalaan ang Customers Directory:\n1. Buksan ang Customers sa sidebar.\n2. I-click ang "+ Add Customer" upang magrehistro ng bagong kliyente (pangalan, TIN, billing address, credit terms, optional Credit Limit, at VAT-Exempt flag para sa government projects).\n3. Maaari ka ring mag-bulk import gamit ang "Import CSV" o mag-click sa sinumang customer para makita ang kanilang profile at balanse.'
          : 'Here is how to manage the Customers directory:\n1. Open Customers from the sidebar.\n2. Click "+ Add Customer" to add a client (Name, TIN, Billing Address, Credit Terms, optional Credit Limit — leave blank for No Fixed Limit, and VAT-Exempt flag for government projects).\n3. You can also bulk-upload accounts via "Import CSV" or inspect any customer profile and live balance.',
        navigationActions: filterNavActions(roleName, [
          { screen: 'customers', label: 'Open Customers' },
          { screen: 'receivables', label: 'Open Receivables' },
        ]),
      };
    }
    return {
      topic: 'customers',
      answer: tl
        ? `Ang Customers Directory ay pinamamahalaan ng Billing Clerk at Accounting Staff (ang role mo ay ${roleName}).`
        : `The Customers Directory is managed by Billing Clerk and Accounting Staff (your current role is ${roleName}).`,
      navigationActions: filterNavActions(roleName, [
        { screen: 'reports', label: 'Open Reports' },
        { screen: 'inventory', label: 'Open Inventory' },
        { screen: 'dashboard', label: 'Open Dashboard' },
      ]),
    };
  }

  // 13. Dashboard / Overview
  if (/\b(dashboard|home|main\s+screen|kpi|overview|notification|notifications|alerts?)\b/i.test(q)) {
    return {
      topic: 'dashboard',
      answer: tl
        ? 'Buksan ang Dashboard sa itaas ng sidebar para makita ang live KPIs, charts, low-stock / mismatch / overdue alerts, at quick actions para sa iyong role.'
        : 'Open Dashboard at the top of the sidebar to monitor live KPIs, charts, operational alerts (low stock, weight mismatches, overdue receivables), and role quick actions.',
      navigationActions: filterNavActions(roleName, [
        { screen: 'dashboard', label: 'Open Dashboard' },
      ]),
    };
  }

  // 14. General Role Help ("What can I do?" / "Help" / "Tulong")
  const roleCapabilities = {
    [ROLES.BILLING]: {
      tl: 'Narito ang mga pangunahing gawain mo bilang Billing Clerk sa KiloBill:\n• Customer Orders — Gumawa ng bagong order (may Delivery Address, Salesman, at Discount %).\n• Verify Releases — I-reconcile ang Warehouse Reported qty laban sa Delivery Receipt (DR).\n• Sales Invoices — Mag-issue at mag-print ng 12% VAT-Inclusive BIR Sales Invoice (may 1% EWT at 4-signature block).\n• Point of Sale — Magproseso ng walk-in Counter Sales Invoice (SI-POS-...) para sa pipes at scrap.\n• Price List & Customers — Tingnan ang weekly approved prices at pamahalaan ang customer directory.\n• Disputes & Receivables — Mag-file ng dispute at tingnan (read-only) ang customer aging/SOA.\n\nMaaari ka ring magtanong ng live data dito tulad ng: "Magkano ang 2 inch GI pipe?", "Magkano utang ng NorthLuzon?", o "INV-2026-0006".',
      en: 'Here is what you can do as Billing Clerk in KiloBill:\n• Customer Orders — Create orders with optional Delivery Address, Salesman / Agent, and line Discount %.\n• Verify Releases — Reconcile Warehouse Reported quantities against Delivery Receipts (DR).\n• Sales Invoices — Generate and print 12% VAT-Inclusive BIR Sales Invoices per DR with optional 1% EWT.\n• Point of Sale — Process walk-in Counter Sales Invoices (SI-POS-...) for pipes and scrap.\n• Price List & Customers — Check weekly approved prices and manage customer accounts.\n• Disputes & Receivables — File billing disputes and view (read-only) customer balances/SOA.\n\nYou can also query live data here, e.g. "Price of Sch 20 fence tube", "Magkano utang ng NorthLuzon?", or "ORD-2026-0006".',
    },
    [ROLES.ACCOUNTING]: {
      tl: 'Narito ang mga pangunahing gawain mo bilang Accounting Staff sa KiloBill:\n• Receivables — Mag-record ng bayad (Cash, Dated Check, PDC, Bank Transfer, GCash/Maya, Other) at BIR Form 2307 EWT, tingnan ang Aging buckets, at mag-print ng Customer SOA.\n• Disputes — I-resolve ang billing disputes at mag-issue ng Credit o Debit Memos.\n• Customers — Pamahalaan ang customer directory, credit terms, at VAT-exempt flags.\n\nMaaari ka ring magtanong ng live data dito tulad ng: "Sino pa ang may utang na lampas 30 days?", "Magkano utang ng NorthLuzon?", o "Show open billing disputes".',
      en: 'Here is what you can do as Accounting Staff in KiloBill:\n• Receivables — Record customer payments across all 6 methods + BIR Form 2307 EWT, monitor Aging buckets, and print Customer SOAs.\n• Disputes — Resolve billing disputes and approve/issue Credit or Debit Memos.\n• Customers — Manage customer accounts, credit terms, and VAT-exempt status.\n\nYou can also run live queries here, e.g. "Show receivables aging breakdown by bucket", "Invoices for DPWH", or "INV-2026-0006".',
    },
    [ROLES.WAREHOUSE]: {
      tl: 'Narito ang mga pangunahing gawain mo bilang Warehouse Staff sa KiloBill:\n• Inventory — Magdagdag ng steel items (Piece / Kg), mag-record ng Stock-In FIFO batches, mag-submit ng Warehouse Releases (full o partial DR), at mag-log ng stock adjustments.\n• Dashboard — Bantayan ang low-stock reorder alerts at pending orders.\n\nMaaari ka ring magtanong ng live stock data dito tulad ng: "Which steel items are low on stock?", "May stock pa ba ng 4 inch black iron?", o "Show active FIFO stock batches".',
      en: 'Here is what you can do as Warehouse Staff in KiloBill:\n• Inventory — Manage steel items (Piece / Kg), record Stock-In FIFO batches, submit Warehouse Releases (full or partial DRs), and log stock adjustments.\n• Dashboard — Track low-stock reorder alerts and pending orders waiting for release.\n\nYou can also query live inventory here, e.g. "Which steel items are low on stock?", "May stock pa ba ng scrap?", or "Show pending orders waiting for release".',
    },
    [ROLES.ADMIN]: {
      tl: 'Narito ang mga pangunahing gawain mo bilang Admin / Management sa KiloBill:\n• Price List — Mag-approve ng weekly 12% VAT-inclusive unit prices at mag-apply ng Order Price Overrides.\n• Reports — Suriin at i-export ang Daily Sales Report at Inventory Summary.\n• Inventory — Pamahalaan ang catalog, stock batches, at adjustments.\n• Disputes — I-resolve ang disputes at mag-issue ng Credit / Debit Memos.\n• User Accounts & Audit Log — Gumawa ng staff accounts, mag-reset ng password, at suriin ang immutable Audit Log.\n\nMaaari ka ring magtanong ng kahit anong live analytics tulad ng: "Magkano ang 2 inch GI pipe?", "Show top overdue customers", o "Magkano ang benta sa POS?".',
      en: 'Here is what you can do as Admin / Management in KiloBill:\n• Price List — Approve weekly 12% VAT-inclusive unit prices and apply Order Price Overrides.\n• Reports — Generate and export Daily Sales Reports and Inventory Summaries.\n• Inventory — Oversee the Mayer Steel catalog, FIFO stock batches, and adjustments.\n• Disputes — Resolve disputes and approve Credit or Debit Memos.\n• User Accounts & Audit Log — Manage staff accounts, reset passwords, and inspect the Audit Log.\n\nYou can also run live analytics here, e.g. "Price of Sch 20 fence tube", "Show top overdue customers", or "INV-2026-0006".',
    },
  };

  const cap = roleCapabilities[roleName] || roleCapabilities[ROLES.ADMIN];
  return {
    topic: 'role_help',
    answer: tl ? cap.tl : cap.en,
    navigationActions: getDefaultNavActionsForRole(roleName),
  };
}

// ============================================================================
// PART B: SMART DYNAMIC READ-ONLY SQL ENTITY LOOKUP & BILINGUAL INTENTS
// ============================================================================

// B1. Direct Reference Number Lookup (ORD-, INV-, DR-, SI-POS-, POS-, B-)
function resolveReferenceLookup(question, roleName, tl) {
  // Sales Invoice No: INV-2026-0006
  const invMatch = question.match(/\b(INV-\d{4}-\d{3,6})\b/i);
  if (invMatch) {
    const ref = invMatch[1].toUpperCase();
    if (!hasView(roleName, 'vw_AI_Invoices')) {
      return {
        refused: true,
        summary: tl
          ? `Paumanhin, hindi pinapayagan ang role mo (${roleName}) na tingnan ang Sales Invoice ${ref}.`
          : `Access restricted: Your ${roleName} role cannot query Sales Invoice ${ref}.`,
      };
    }
    return {
      sql: `SELECT TOP (10) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerCode, CustomerName, DeliveryAddress, SalesmanName, DRDate, InvoiceDate, DueDate, Subtotal, VATRate, VATAmount, TotalAmount, InvoiceWithholdingTax, PaidTotal, WithholdingTotal, CreditMemoTotal, DebitMemoTotal, RemainingBalance, DaysOverdue, PaymentStatus FROM dbo.vw_AI_Invoices WHERE InvoiceNo = N'${ref}'`,
      linkTarget: { type: 'invoice', idField: 'InvoiceID' },
      navigationActions: filterNavActions(roleName, [
        { screen: 'invoices', label: 'Open Sales Invoices' },
        { screen: 'receivables', label: 'Open Receivables' },
      ]),
      summarize: (rows) => {
        if (!rows.length) {
          return tl ? `Walang nahanap na Sales Invoice na ${ref}.` : `No Sales Invoice found matching ${ref}.`;
        }
        const r = rows[0];
        return tl
          ? `Sales Invoice ${r.InvoiceNo} (${r.CustomerName}): Total ${fmtPhp(r.TotalAmount)}, Natitirang Balanse ${fmtPhp(r.RemainingBalance)} (${r.PaymentStatus})${r.SalesmanName ? ` · Salesman: ${r.SalesmanName}` : ''}.`
          : `Sales Invoice ${r.InvoiceNo} for ${r.CustomerName}: Total ${fmtPhp(r.TotalAmount)}, Remaining Balance ${fmtPhp(r.RemainingBalance)} (${r.PaymentStatus})${r.SalesmanName ? ` · Salesman: ${r.SalesmanName}` : ''}.`;
      },
    };
  }

  // Customer Order No: ORD-2026-0006
  const ordMatch = question.match(/\b(ORD-\d{4}-\d{3,6})\b/i);
  if (ordMatch) {
    const ref = ordMatch[1].toUpperCase();
    if (!hasView(roleName, 'vw_AI_Orders')) {
      return {
        refused: true,
        summary: tl
          ? `Paumanhin, ang Customer Order lookup (${ref}) ay para lamang sa Billing Clerk at Admin / Management.`
          : `Access restricted: Customer Order lookup (${ref}) is restricted to Billing Clerk and Admin / Management (your role: ${roleName}).`,
      };
    }
    return {
      sql: `SELECT TOP (10) OrderID, OrderNo, OrderDate, CustomerCode, CustomerName, FulfillmentType, OrderStatus, DeliveryAddress, SalesmanName, LineCount, TotalOrderedQty, AvgDiscountPct, EstimatedSubtotal, ReleaseCount, TotalReportedQty, TotalVerifiedQty, FlaggedMismatchCount, InvoiceCount, InvoiceNo FROM dbo.vw_AI_Orders WHERE OrderNo = N'${ref}'`,
      linkTarget: { type: 'order', idField: 'OrderID' },
      navigationActions: filterNavActions(roleName, [
        { screen: 'orders', label: 'Open Orders' },
        { screen: 'verify-quantity', label: 'Open Verify Releases' },
      ]),
      summarize: (rows) => {
        if (!rows.length) {
          return tl ? `Walang nahanap na Customer Order na ${ref}.` : `No Customer Order found matching ${ref}.`;
        }
        const r = rows[0];
        return tl
          ? `Order ${r.OrderNo} (${r.CustomerName}): Status ${r.OrderStatus}, ${r.LineCount} line item(s), ${r.ReleaseCount} release(s), ${r.InvoiceCount} invoice(s)${r.InvoiceNo ? ` (${r.InvoiceNo})` : ''}${r.SalesmanName ? ` · Salesman: ${r.SalesmanName}` : ''}.`
          : `Order ${r.OrderNo} for ${r.CustomerName}: Status ${r.OrderStatus}, ${r.LineCount} line item(s), ${r.ReleaseCount} release(s), ${r.InvoiceCount} invoice(s)${r.InvoiceNo ? ` (${r.InvoiceNo})` : ''}${r.SalesmanName ? ` · Salesman: ${r.SalesmanName}` : ''}.`;
      },
    };
  }

  // POS Counter Sales Invoice No: SI-POS-2026-0001 (or legacy POS-2026-0001 / OR-2026-0001)
  const posMatch = question.match(/\b((?:SI-POS|POS|OR)-\d{4}-\d{3,6})\b/i);
  if (posMatch) {
    const ref = posMatch[1].toUpperCase();
    if (!hasView(roleName, 'vw_AI_Sales')) {
      return {
        refused: true,
        summary: tl
          ? `Paumanhin, ang POS Sales Invoice lookup (${ref}) ay para lamang sa Billing Clerk at Admin / Management.`
          : `Access restricted: POS Sales Invoice lookup (${ref}) is restricted to Billing Clerk and Admin / Management (your role: ${roleName}).`,
      };
    }
    return {
      sql: `SELECT TOP (10) SaleID, ReceiptNo, SaleDate, CustomerCode, CustomerDisplayName, WalkInCustomerName, SalesmanName, PaymentMethod, PaymentReference, LineCount, TotalQty, Subtotal, VATRate, VATAmount, WithholdingTax, TotalAmount, LinkedInvoiceNo FROM dbo.vw_AI_Sales WHERE ReceiptNo = N'${ref}'`,
      linkTarget: { type: 'sale', idField: 'SaleID' },
      navigationActions: filterNavActions(roleName, [
        { screen: 'pos', label: 'Open Point of Sale' },
        { screen: 'reports', label: 'Open Reports' },
      ]),
      summarize: (rows) => {
        if (!rows.length) {
          return tl ? `Walang nahanap na POS Sales Invoice na ${ref}.` : `No POS Sales Invoice found matching ${ref}.`;
        }
        const r = rows[0];
        return tl
          ? `POS Sales Invoice ${r.ReceiptNo} (${r.CustomerDisplayName}): ${fmtPhp(r.TotalAmount)} via ${r.PaymentMethod}${r.SalesmanName ? ` · Salesman: ${r.SalesmanName}` : ''}.`
          : `POS Sales Invoice ${r.ReceiptNo} for ${r.CustomerDisplayName}: ${fmtPhp(r.TotalAmount)} via ${r.PaymentMethod}${r.SalesmanName ? ` · Salesman: ${r.SalesmanName}` : ''}.`;
      },
    };
  }

  // Delivery Receipt No: DR-2026-0006A / DR-2026-0001
  const drMatch = question.match(/\b(DR-\d{4}-\d{3,6}[A-Z]?)\b/i);
  if (drMatch) {
    const ref = drMatch[1].toUpperCase();
    if (!hasView(roleName, 'vw_AI_Invoices')) {
      return {
        refused: true,
        summary: tl
          ? `Paumanhin, ang Delivery Receipt invoice lookup (${ref}) ay hindi sakop ng role mo (${roleName}).`
          : `Access restricted: Delivery Receipt invoice lookup (${ref}) is outside your ${roleName} role scope.`,
      };
    }
    return {
      sql: `SELECT TOP (10) InvoiceID, InvoiceNo, DeliveryReceiptNo, DRDate, CustomerCode, CustomerName, DeliveryAddress, SalesmanName, InvoiceDate, DueDate, TotalAmount, RemainingBalance, PaymentStatus FROM dbo.vw_AI_Invoices WHERE DeliveryReceiptNo = N'${ref}'`,
      linkTarget: { type: 'invoice', idField: 'InvoiceID' },
      navigationActions: filterNavActions(roleName, [
        { screen: 'invoices', label: 'Open Sales Invoices' },
        { screen: 'verify-quantity', label: 'Open Verify Releases' },
        { screen: 'receivables', label: 'Open Receivables' },
      ]),
      summarize: (rows) => {
        if (!rows.length) {
          return tl
            ? `Wala pang naka-issue na Sales Invoice para sa ${ref}. Maaaring naghihintay pa ito ng verification sa Verify Releases o invoicing sa Sales Invoices.`
            : `No Sales Invoice has been issued yet for ${ref}. It may still be awaiting verification in Verify Releases or ready in Sales Invoices.`;
        }
        const r = rows[0];
        return tl
          ? `Ang ${r.DeliveryReceiptNo} ay naka-link sa Sales Invoice ${r.InvoiceNo} (${r.CustomerName}) — Total ${fmtPhp(r.TotalAmount)}, Balanse ${fmtPhp(r.RemainingBalance)} (${r.PaymentStatus}).`
          : `${r.DeliveryReceiptNo} is billed under Sales Invoice ${r.InvoiceNo} (${r.CustomerName}) — Total ${fmtPhp(r.TotalAmount)}, Balance ${fmtPhp(r.RemainingBalance)} (${r.PaymentStatus}).`;
      },
    };
  }

  // FIFO Batch No: B-2026-0001
  const batchMatch = question.match(/\b(B-\d{4}-\d{3,6})\b/i);
  if (batchMatch) {
    const ref = batchMatch[1].toUpperCase();
    if (!hasView(roleName, 'vw_AI_StockBatches')) {
      return {
        refused: true,
        summary: tl
          ? `Paumanhin, ang FIFO batch lookup (${ref}) ay para lamang sa Warehouse Staff at Admin / Management.`
          : `Access restricted: FIFO stock batch lookup (${ref}) is restricted to Warehouse Staff and Admin / Management.`,
      };
    }
    return {
      sql: `SELECT TOP (10) BatchID, BatchNo, ItemID, ItemCode, ItemName, BillingUnit, SourceType, QuantityKg, RemainingKg, ConsumedKg, DateRecorded, BatchStatus FROM dbo.vw_AI_StockBatches WHERE BatchNo = N'${ref}'`,
      linkTarget: { type: 'item', idField: 'ItemID' },
      navigationActions: filterNavActions(roleName, [
        { screen: 'inventory', label: 'Open Inventory' },
      ]),
      summarize: (rows) => {
        if (!rows.length) {
          return tl ? `Walang nahanap na FIFO batch na ${ref}.` : `No FIFO stock batch found matching ${ref}.`;
        }
        const r = rows[0];
        const qtyTxt = r.BillingUnit === 'Piece' ? fmtPcs(r.RemainingKg) : fmtKg(r.RemainingKg);
        return tl
          ? `Batch ${r.BatchNo} (${r.ItemCode} — ${r.ItemName}): Natitirang stock ${qtyTxt} (${r.BatchStatus}).`
          : `Batch ${r.BatchNo} (${r.ItemCode} — ${r.ItemName}): ${qtyTxt} remaining (${r.BatchStatus}).`;
      },
    };
  }

  return null;
}

// B2. Dynamic Product / Price / Stock Lookup
function resolveProductEntityLookup(question, roleName, tl) {
  const q = question.toLowerCase();
  const filters = [];
  const descriptors = [];

  // Exact ItemCode match (e.g. GFT-020-S20, GI-LG-020-S40, SCR-BLK-001)
  const codeMatch = question.match(/\b((?:GFT|BST|GI|BI|SCR)-[A-Z0-9-]+)\b/i);
  if (codeMatch) {
    const code = sanitizeSqlSearchTerm(codeMatch[1].toUpperCase());
    if (code) {
      filters.push(`ItemCode LIKE N'%${code}%'`);
      descriptors.push(code);
    }
  }

  // Size filters
  if (/\b(?:1[\s-]?1\/2|1\.5)\s*(?:inch|in|"|''|pulgada)?\b|\b40\s*mm\b/i.test(q)) {
    filters.push(`(NominalSize LIKE N'%1-1/2%' OR ItemName LIKE N'%40mm%')`);
    descriptors.push('1-1/2" (40mm)');
  } else if (/(?:^|[^\d/.])2\s*(?:-| )?(?:inch|inches|in\b|"|''|pulgada)|\b50\s*mm\b|\bdos\s+pulgada\b/i.test(q)) {
    filters.push(`(NominalSize LIKE N'2"%' OR ItemName LIKE N'%50mm%')`);
    descriptors.push('2" (50mm)');
  } else if (/(?:^|[^\d/.])4\s*(?:-| )?(?:inch|inches|in\b|"|''|pulgada)|\b100\s*mm\b|\bkwatro\s+pulgada\b/i.test(q)) {
    filters.push(`(NominalSize LIKE N'4"%' OR ItemName LIKE N'%100mm%')`);
    descriptors.push('4" (100mm)');
  }

  // Schedule & Gauge filters
  if (/\b(?:sch\.?\s*20|schedule\s*20|s20)\b/i.test(q)) {
    filters.push(`(ScheduleGauge LIKE N'%Sch. 20%' OR ItemCode LIKE N'%S20%')`);
    descriptors.push('Sch. 20');
  } else if (/\b(?:sch\.?\s*40|schedule\s*40|s40)\b/i.test(q)) {
    filters.push(`(ScheduleGauge LIKE N'%Sch. 40%' OR ItemCode LIKE N'%S40%')`);
    descriptors.push('Sch. 40');
  }

  if (/\b(?:heavy\s+gauge|heavy|hg|makapal)\b/i.test(q)) {
    filters.push(`(ScheduleGauge LIKE N'%Heavy%' OR ItemCode LIKE N'%HG%')`);
    descriptors.push('Heavy Gauge');
  } else if (/\b(?:light\s+gauge|light|lg|manipis)\b/i.test(q)) {
    filters.push(`(ScheduleGauge LIKE N'%Light%' OR ItemCode LIKE N'%LG%')`);
    descriptors.push('Light Gauge');
  }

  // Material / Product-line filters
  if (/\bfence\b/i.test(q)) {
    filters.push(`(ItemName LIKE N'%Fence%' OR CategoryName LIKE N'%Fence%')`);
    descriptors.push('Fence Tube');
  }
  if (/\bstructural\b/i.test(q)) {
    filters.push(`(ItemName LIKE N'%Structural%' OR CategoryName LIKE N'%Structural%')`);
    descriptors.push('Structural Tube');
  }
  if (/\b(?:scrap|offcuts?|coil\s*trim|bulk\s+steel|tira)\b/i.test(q)) {
    filters.push(`(BillingUnit = N'Kg' OR CategoryName LIKE N'%Scrap%' OR ItemName LIKE N'%Scrap%')`);
    descriptors.push('Scrap / Bulk (Kg)');
  } else if (/\b(?:g\.?i\.?|galvanized|galv)\b/i.test(q)) {
    filters.push(
      `(ItemName LIKE N'%G.I.%' OR ItemName LIKE N'%Galvanized%' OR CategoryName LIKE N'%Galvanized%' OR ItemCode LIKE N'GI-%' OR ItemCode LIKE N'GFT-%')`
    );
    descriptors.push('Galvanized / G.I.');
  } else if (/\b(?:b\.?i\.?|black\s+iron|black\s+pipe)\b/i.test(q)) {
    filters.push(
      `(ItemName LIKE N'%B.I.%' OR ItemName LIKE N'%Black Iron%' OR CategoryName LIKE N'%Black Iron%' OR ItemCode LIKE N'BI-%' OR ItemCode LIKE N'BST-%')`
    );
    descriptors.push('Black Iron / B.I.');
  } else if (/\b(?:list\s+all\s+pipes|all\s+pipes|all\s+tubes|lahat\s+ng\s+tubo|pipes\s+only|per\s+piece\s+items?)\b/i.test(q)) {
    filters.push(`BillingUnit = N'Piece'`);
    descriptors.push('All Pipes (Piece)');
  }

  if (filters.length === 0) return null;

  const asksPrice = /\b(magkano|price|prices|presyo|halaga|rate|cost|how\s+much)\b/i.test(q);
  const whereSql = filters.join(' AND ');
  const descLabel = descriptors.join(' ');

  if (asksPrice) {
    if (!hasView(roleName, 'vw_CurrentPriceList')) {
      return {
        refused: true,
        summary: tl
          ? `Paumanhin, ang pagtingin ng presyo ng produkto ay para lamang sa Admin / Management at Billing Clerk (ang role mo ay ${roleName}).`
          : `Access restricted: Product pricing views are restricted to Admin / Management and Billing Clerk (your role: ${roleName}).`,
      };
    }
    return {
      sql: `SELECT TOP (25) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, EndType, UnitPrice, EffectiveDate, StockQty FROM dbo.vw_CurrentPriceList WHERE ${whereSql} ORDER BY CategoryName ASC, UnitPrice ASC`,
      linkTarget: { type: 'item', idField: 'ItemID' },
      navigationActions: filterNavActions(roleName, [
        { screen: 'price-list', label: 'Open Price List' },
        { screen: 'orders', label: 'Open Orders' },
      ]),
      summarize: (rows) => {
        if (!rows.length) {
          return tl
            ? `Walang nahanap na aktibong produkto para sa "${descLabel}" sa Price List.`
            : `No active products matched "${descLabel}" in the current Price List.`;
        }
        const highlights = rows
          .slice(0, 3)
          .map((r) => `${r.ItemCode}: ${fmtPhp(r.UnitPrice)}/${r.BillingUnit === 'Piece' ? 'pc' : 'kg'}`)
          .join(' · ');
        return tl
          ? `May ${rows.length} produktong tugma sa "${descLabel}" (12% VAT-inclusive): ${highlights}.`
          : `Found ${rows.length} matching product(s) for "${descLabel}" (12% VAT-inclusive): ${highlights}.`;
      },
    };
  }

  // Stock / catalog lookup
  if (roleName === ROLES.WAREHOUSE) {
    return {
      sql: `SELECT TOP (25) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, StockQty, ReorderLevel, StockStatus, ActiveBatchCount, OldestActiveBatchNo, PendingOrderQty FROM dbo.vw_AI_Warehouse WHERE IsActive = 1 AND ${whereSql} ORDER BY StockQty ASC`,
      linkTarget: { type: 'item', idField: 'ItemID' },
      navigationActions: filterNavActions(roleName, [
        { screen: 'inventory', label: 'Open Inventory' },
      ]),
      summarize: (rows) => {
        if (!rows.length) {
          return tl
            ? `Walang nahanap na steel item para sa "${descLabel}" sa warehouse inventory.`
            : `No active warehouse steel items matched "${descLabel}".`;
        }
        const totals = fmtDualUnitSummary(rows, 'StockQty');
        return tl
          ? `May ${rows.length} item na tugma sa "${descLabel}" — kabuuang stock on hand: ${totals}.`
          : `Found ${rows.length} item(s) matching "${descLabel}" with ${totals} total stock on hand.`;
      },
    };
  }

  if (hasView(roleName, 'vw_AI_Inventory')) {
    return {
      sql: `SELECT TOP (25) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, StockQty, ReorderLevel, StockStatus, ActiveBatchCount, CurrentUnitPrice FROM dbo.vw_AI_Inventory WHERE IsActive = 1 AND ${whereSql} ORDER BY StockQty ASC`,
      linkTarget: { type: 'item', idField: 'ItemID' },
      navigationActions: filterNavActions(roleName, [
        { screen: 'inventory', label: 'Open Inventory' },
        { screen: 'price-list', label: 'Open Price List' },
      ]),
      summarize: (rows) => {
        if (!rows.length) {
          return tl
            ? `Walang nahanap na aktibong steel item para sa "${descLabel}".`
            : `No active steel items matched "${descLabel}".`;
        }
        const totals = fmtDualUnitSummary(rows, 'StockQty');
        return tl
          ? `May ${rows.length} item na tugma sa "${descLabel}" — kabuuang stock on hand: ${totals}.`
          : `Found ${rows.length} item(s) matching "${descLabel}" totaling ${totals} on hand.`;
      },
    };
  }

  return {
    refused: true,
    summary: tl
      ? `Paumanhin, ang inventory at product stock views ay hindi sakop ng ${roleName} role.`
      : `Access restricted: Product inventory and stock views are outside your ${roleName} role scope.`,
  };
}

// B3. Dynamic Customer Entity Lookup (Seeded + Any Custom Customer Name)
function extractCustomerSearchTerm(question) {
  // 1. CustomerCode match (CUST-0001)
  const custCodeMatch = question.match(/\b(CUST-\d{3,6})\b/i);
  if (custCodeMatch) return { term: custCodeMatch[1].toUpperCase(), isCode: true };

  // 2. Known Mayer Steel clients & walk-in names
  const knownPatterns = [
    { re: /\bnorth\s*luzon\b/i, term: 'NorthLuzon' },
    { re: /\bdpwh\b|\bbulacan\s+flood\b/i, term: 'DPWH' },
    { re: /\b(?:quezon\s+city\s+prime|qc\s+prime|prime\s+contractors?)\b/i, term: 'Quezon City Prime' },
    { re: /\b(?:sta\.?\s*maria|santa\s+maria)\b/i, term: 'Sta. Maria' },
    { re: /\bcaloocan\b/i, term: 'Caloocan' },
    { re: /\bvalenzuela\s+metro\b/i, term: 'Valenzuela Metro' },
    { re: /\b(?:mateo\s+c?\.?\s*soriano|soriano)\b/i, term: 'Soriano' },
    { re: /\b(?:marco\s+villanueva|villanueva)\b/i, term: 'Marco Villanueva', isWalkIn: true },
  ];
  for (const kp of knownPatterns) {
    if (kp.re.test(question)) {
      return { term: kp.term, isWalkIn: Boolean(kp.isWalkIn) };
    }
  }

  // 3. Generic dynamic extractor ("utang ng <Name>", "invoices for <Name>", "orders of <Name>", "balance ni <Name>")
  const dynMatch = question.match(
    /\b(?:utang|balance|balanse|invoices?|billing|bayad|payments?|orders?|sales|soa|account|receivables?)\s+(?:ng|ni|for|of|from|kay|para\s+sa)\s+([a-z0-9][a-z0-9 .&-]{2,42})/i
  );
  if (dynMatch) {
    let candidate = dynMatch[1]
      .replace(/\b(ngayon|today|ba|po|please|overdue|unpaid|paid|open|pending|lampas|over|more|than|this|last|month|week|year)\b.*$/i, '')
      .trim();
    candidate = sanitizeSqlSearchTerm(candidate);
    const ignoreGeneric =
      /^(all|mga|the|our|my|customer|customers|client|clients|kliyente|pipes?|tubes?|tubo|steel|bakal|scrap|pos|ewt|bir|vat|2307|bucket|buckets|today|yesterday|week|month|year|government|gov|peza|vat[\s-]?exempt|stock|inventory|warehouse|release|releases|order|orders|invoice|invoices|payment|payments|dispute|disputes)$/i;
    if (candidate.length >= 3 && !ignoreGeneric.test(candidate)) {
      return { term: candidate };
    }
  }

  return null;
}

function resolveCustomerEntityLookup(question, roleName, tl) {
  const q = question.toLowerCase();
  // Don't hijack "List VAT-exempt government project invoices" unless DPWH is explicitly named
  const extracted = extractCustomerSearchTerm(question);
  if (!extracted) return null;

  const safeTerm = sanitizeSqlSearchTerm(extracted.term);
  if (!safeTerm) return null;

  // Walk-In POS customer lookup (e.g., "Engr. Marco Villanueva") or explicit POS customer query
  if (extracted.isWalkIn || /\b(pos|walk[\s-]?in|receipt|counter)\b/i.test(q)) {
    if (!hasView(roleName, 'vw_AI_Sales')) {
      return {
        refused: true,
        summary: tl
          ? `Paumanhin, ang POS sales records para kay "${safeTerm}" ay limitado sa Billing Clerk at Admin / Management.`
          : `Access restricted: POS sales records for "${safeTerm}" are restricted to Billing Clerk and Admin / Management.`,
      };
    }
    return {
      sql: `SELECT TOP (25) SaleID, ReceiptNo, SaleDate, CustomerCode, CustomerDisplayName, WalkInCustomerName, SalesmanName, PaymentMethod, TotalQty, Subtotal, VATAmount, TotalAmount, LinkedInvoiceNo FROM dbo.vw_AI_Sales WHERE CustomerDisplayName LIKE N'%${safeTerm}%' OR WalkInCustomerName LIKE N'%${safeTerm}%' OR CustomerName LIKE N'%${safeTerm}%' ORDER BY SaleDate DESC`,
      linkTarget: { type: 'sale', idField: 'SaleID' },
      navigationActions: filterNavActions(roleName, [
        { screen: 'pos', label: 'Open Point of Sale' },
        { screen: 'reports', label: 'Open Reports' },
      ]),
      summarize: (rows) => {
        const total = rows.reduce((s, r) => s + Number(r.TotalAmount || 0), 0);
        if (!rows.length) {
          return tl
            ? `Walang nahanap na POS Sales Invoice para kay "${safeTerm}".`
            : `No POS Sales Invoices found for "${safeTerm}".`;
        }
        return tl
          ? `May ${rows.length} POS Sales Invoice para kay "${safeTerm}" na may kabuuang halaga na ${fmtPhp(total)}.`
          : `Found ${rows.length} POS Sales Invoice(s) for "${safeTerm}" totaling ${fmtPhp(total)}.`;
      },
    };
  }

  // Customer Orders lookup ("orders of Quezon City Prime")
  if (/\b(order|orders|delivery|deliveries)\b/i.test(q) && !/\b(invoice|invoices|utang|balance|balanse|payment|bayad)\b/i.test(q)) {
    if (!hasView(roleName, 'vw_AI_Orders')) {
      return {
        refused: true,
        summary: tl
          ? `Paumanhin, ang Customer Orders para sa "${safeTerm}" ay para lamang sa Billing Clerk at Admin / Management.`
          : `Access restricted: Customer Order views for "${safeTerm}" are restricted to Billing Clerk and Admin / Management (your role: ${roleName}).`,
      };
    }
    return {
      sql: `SELECT TOP (25) OrderID, OrderNo, OrderDate, CustomerCode, CustomerName, FulfillmentType, OrderStatus, DeliveryAddress, SalesmanName, LineCount, TotalOrderedQty, EstimatedSubtotal, ReleaseCount, InvoiceCount, InvoiceNo FROM dbo.vw_AI_Orders WHERE CustomerName LIKE N'%${safeTerm}%' OR CustomerCode LIKE N'%${safeTerm}%' ORDER BY OrderDate DESC, OrderID DESC`,
      linkTarget: { type: 'order', idField: 'OrderID' },
      navigationActions: filterNavActions(roleName, [
        { screen: 'orders', label: 'Open Orders' },
      ]),
      summarize: (rows) => {
        if (!rows.length) {
          return tl
            ? `Walang nahanap na customer order para sa "${safeTerm}".`
            : `No customer orders found matching "${safeTerm}".`;
        }
        return tl
          ? `May ${rows.length} customer order para sa "${safeTerm}". I-click ang row para buksan ang detalye.`
          : `Found ${rows.length} customer order(s) for "${safeTerm}". Click any row to inspect details.`;
      },
    };
  }

  // Customer Payments lookup ("payments of Sta. Maria")
  if (/\b(payment|payments|bayad|binayaran|nagbayad|collection)\b/i.test(q) && !/\b(utang|balance|balanse|unpaid|overdue)\b/i.test(q)) {
    if (!hasView(roleName, 'vw_AI_Payments')) {
      return {
        refused: true,
        summary: tl
          ? `Paumanhin, ang payment history para sa "${safeTerm}" ay limitado sa Accounting Staff at Admin / Management.`
          : `Access restricted: Payment history views are restricted to Accounting Staff and Admin / Management (your role: ${roleName}).`,
      };
    }
    return {
      sql: `SELECT TOP (25) PaymentID, PaymentDate, InvoiceID, InvoiceNo, CustomerCode, CustomerName, AmountReceived, WithholdingTax, TotalApplied, PaymentMethod, ReferenceNo, RecordedByName FROM dbo.vw_AI_Payments WHERE CustomerName LIKE N'%${safeTerm}%' OR CustomerCode LIKE N'%${safeTerm}%' ORDER BY PaymentDate DESC`,
      linkTarget: { type: 'invoice', idField: 'InvoiceID' },
      navigationActions: filterNavActions(roleName, [
        { screen: 'receivables', label: 'Open Receivables' },
      ]),
      summarize: (rows) => {
        const cashSum = rows.reduce((s, r) => s + Number(r.AmountReceived || 0), 0);
        if (!rows.length) {
          return tl
            ? `Walang nahanap na payment record para sa "${safeTerm}".`
            : `No payment records found for "${safeTerm}".`;
        }
        return tl
          ? `May ${rows.length} payment record para sa "${safeTerm}" — kabuuang natanggap: ${fmtPhp(cashSum)}.`
          : `Found ${rows.length} payment record(s) for "${safeTerm}" totaling ${fmtPhp(cashSum)}.`;
      },
    };
  }

  // Default Customer Invoices / Balance / Utang lookup
  if (!hasView(roleName, 'vw_AI_Invoices') && !hasView(roleName, 'vw_AI_Accounting')) {
    return {
      refused: true,
      summary: tl
        ? `Paumanhin, ang customer invoices at balanse para sa "${safeTerm}" ay hindi sakop ng ${roleName} role.`
        : `Access restricted: Customer invoice and balance queries are outside your ${roleName} role scope.`,
    };
  }

  const wantsOpenOnly = /\b(utang|unpaid|balance|balanse|overdue|open|bayarin|hindi\s+pa\s+bayad)\b/i.test(q);
  const openClause = wantsOpenOnly ? ' AND RemainingBalance > 0' : '';
  const useAccountingView = roleName === ROLES.ACCOUNTING && hasView(roleName, 'vw_AI_Accounting');

  return {
    sql: useAccountingView
      ? `SELECT TOP (25) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerCode, CustomerName, SalesmanName, DRDate, InvoiceDate, DueDate, TotalAmount, PaidTotal, WithholdingTotal, RemainingBalance, DaysOverdue, AgingBucket, PaymentStatus FROM dbo.vw_AI_Accounting WHERE (CustomerName LIKE N'%${safeTerm}%' OR CustomerCode LIKE N'%${safeTerm}%')${openClause} ORDER BY DaysOverdue DESC, RemainingBalance DESC`
      : `SELECT TOP (25) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerCode, CustomerName, DeliveryAddress, SalesmanName, DRDate, InvoiceDate, DueDate, TotalAmount, InvoiceWithholdingTax, PaidTotal, WithholdingTotal, RemainingBalance, DaysOverdue, PaymentStatus FROM dbo.vw_AI_Invoices WHERE (CustomerName LIKE N'%${safeTerm}%' OR CustomerCode LIKE N'%${safeTerm}%')${openClause} ORDER BY DaysOverdue DESC, InvoiceDate DESC`,
    linkTarget: { type: 'invoice', idField: 'InvoiceID' },
    navigationActions: filterNavActions(roleName, [
      { screen: 'receivables', label: 'Open Receivables' },
      { screen: 'invoices', label: 'Open Sales Invoices' },
      { screen: 'customers', label: 'Open Customers' },
    ]),
    summarize: (rows) => {
      if (!rows.length) {
        return wantsOpenOnly
          ? tl
            ? `Walang natitirang balanse (utang) na nahanap para sa "${safeTerm}".`
            : `No open unpaid balances were found for "${safeTerm}".`
          : tl
          ? `Walang nahanap na invoice para sa "${safeTerm}".`
          : `No invoices found matching "${safeTerm}".`;
      }
      const totalBal = rows.reduce((s, r) => s + Number(r.RemainingBalance || 0), 0);
      const totalInv = rows.reduce((s, r) => s + Number(r.TotalAmount || 0), 0);
      return wantsOpenOnly
        ? tl
          ? `Ang "${safeTerm}" ay may ${rows.length} open invoice na may kabuuang natitirang balanse (utang) na ${fmtPhp(totalBal)}. I-click ang row para buksan ang invoice.`
          : `"${safeTerm}" has ${rows.length} open invoice(s) with a total remaining balance of ${fmtPhp(totalBal)}. Click any row to open.`
        : tl
        ? `May ${rows.length} invoice para sa "${safeTerm}" (Total: ${fmtPhp(totalInv)}, Natitirang Balanse: ${fmtPhp(totalBal)}).`
        : `Found ${rows.length} invoice(s) for "${safeTerm}" (Total Invoiced: ${fmtPhp(totalInv)}, Remaining Balance: ${fmtPhp(totalBal)}).`;
    },
  };
}

// B4. Salesman Lookup (Bonus Q6 integration: "invoices of Carlo Dela Cruz", "orders by Jennylyn")
function resolveSalesmanLookup(question, roleName, tl) {
  const q = question.toLowerCase();
  const knownSalesmen = [
    { re: /\bcarlo(?:\s+m\.?)?(?:\s+dela\s+cruz)?\b/i, term: 'Carlo' },
    { re: /\bjennylyn(?:\s+r\.?)?(?:\s+bautista)?\b/i, term: 'Jennylyn' },
  ];
  let term = null;
  for (const ks of knownSalesmen) {
    if (ks.re.test(q)) {
      term = ks.term;
      break;
    }
  }
  if (!term) {
    const m = question.match(/\b(?:salesman|agent)\s+(?:named\s+|is\s+|na\s+)?([a-z][a-z .-]{2,35})/i);
    if (m) term = sanitizeSqlSearchTerm(m[1]);
  }
  if (!term) return null;

  if (/\b(order|orders)\b/i.test(q) && hasView(roleName, 'vw_AI_Orders')) {
    return {
      sql: `SELECT TOP (25) OrderID, OrderNo, OrderDate, CustomerName, FulfillmentType, OrderStatus, DeliveryAddress, SalesmanName, EstimatedSubtotal, InvoiceNo FROM dbo.vw_AI_Orders WHERE SalesmanName LIKE N'%${term}%' ORDER BY OrderDate DESC`,
      linkTarget: { type: 'order', idField: 'OrderID' },
      navigationActions: filterNavActions(roleName, [{ screen: 'orders', label: 'Open Orders' }]),
      summarize: (rows) =>
        tl
          ? `May ${rows.length} customer order na hawak ng salesman "${term}".`
          : `Found ${rows.length} customer order(s) handled by salesman "${term}".`,
    };
  }

  if (hasView(roleName, 'vw_AI_Invoices')) {
    return {
      sql: `SELECT TOP (25) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerName, DeliveryAddress, SalesmanName, InvoiceDate, DueDate, TotalAmount, RemainingBalance, PaymentStatus FROM dbo.vw_AI_Invoices WHERE SalesmanName LIKE N'%${term}%' ORDER BY InvoiceDate DESC`,
      linkTarget: { type: 'invoice', idField: 'InvoiceID' },
      navigationActions: filterNavActions(roleName, [
        { screen: 'invoices', label: 'Open Sales Invoices' },
        { screen: 'receivables', label: 'Open Receivables' },
      ]),
      summarize: (rows) => {
        const total = rows.reduce((s, r) => s + Number(r.TotalAmount || 0), 0);
        return tl
          ? `May ${rows.length} Sales Invoice na naka-assign kay "${term}" (Total: ${fmtPhp(total)}).`
          : `Found ${rows.length} Sales Invoice(s) assigned to salesman "${term}" totaling ${fmtPhp(total)}.`;
      },
    };
  }

  return {
    refused: true,
    summary: tl
      ? `Paumanhin, ang salesman sales/invoice records ay hindi sakop ng ${roleName} role.`
      : `Access restricted: Salesman order and invoice records are outside your ${roleName} role scope.`,
  };
}

// B5. Full Built-In Data Intent Resolver
function resolveBuiltInDataIntent(question, roleName) {
  const q = question.toLowerCase();
  const tl = isTaglish(question);

  // Domain classification for strict cross-role guardrails
  const asksPrice = /\b(price|prices|pricelist|price\s+list|presyo|halaga|magkano|how\s+much|rate)\b/i.test(q);
  const asksFinancial =
    asksPrice ||
    /\b(invoice|invoices|utang|receivable|receivables|overdue|aging|ageing|payment|payments|bayad|ewt|withholding|2307|dispute|disputes|reklamo|memo|memos|benta|sales|sale|revenue|kita|pos|credit\s*limit|collectible|balanse|balance|pdc|gcash|maya)\b/i.test(
      q
    );
  const asksWarehouseOnly = /\b(batch|batches|fifo|lot)\b/i.test(q);
  const asksInventory =
    /\b(stocks?|inventory|imbentaryo|bakal|steel|pipe|pipes|tubo|tube|tubes|scrap|reorder|low[\s-]?(?:on\s+|in\s+)?stocks?|running\s+low|mababa|paubos|kulang)\b/i.test(
      q
    );

  // Strict Warehouse Guardrail: Warehouse NEVER queries financial, price, or sales data!
  if (roleName === ROLES.WAREHOUSE && asksFinancial) {
    return {
      refused: true,
      summary: tl
        ? 'Paumanhin, ang Warehouse Staff role ay limitado lamang sa inventory, low-stock alerts, FIFO batches, at pending order quantities. Hindi maaring tingnan ang invoices, receivables, presyo, o sales revenue.'
        : 'Access restricted: Your Warehouse Staff role can only query steel inventory, low-stock alerts, FIFO stock batches, and pending fulfillment quantities. Invoices, receivables, pricing, and sales data are outside your role scope.',
    };
  }

  // Strict Accounting Guardrail: Accounting NEVER queries warehouse stock or FIFO batches!
  if (roleName === ROLES.ACCOUNTING && (asksWarehouseOnly || asksInventory) && !asksFinancial) {
    return {
      refused: true,
      summary: tl
        ? 'Paumanhin, ang Accounting Staff role ay naka-scope lamang sa invoices, receivables aging, payments/EWT, at billing disputes. Hindi sakop ang warehouse stock o FIFO batches.'
        : 'Access restricted: Your Accounting Staff role is scoped to invoices, receivables aging, payments/EWT, and billing disputes. Warehouse inventory and FIFO batch views are outside your role scope.',
    };
  }

  // 1. Flagged quantity/weight mismatches & unverified warehouse releases (Admin, Billing)
  if (
    /\b(mismatch|flagged|discrepancy|variance|magkaiba|hindi\s+tugma|timbang|unverified|pending\s+verification|for\s+verification|awaiting\s+verification)\b/i.test(
      q
    )
  ) {
    if (!hasView(roleName, 'vw_AI_Orders')) {
      return {
        refused: true,
        summary: `Quantity/weight verification views are restricted to Billing Clerk and Admin / Management roles (your role: ${roleName}).`,
      };
    }
    const wantsUnverifiedAll = /\b(unverified|pending\s+verification|for\s+verification|awaiting\s+verification)\b/i.test(q);
    return {
      sql: wantsUnverifiedAll
        ? `SELECT TOP (50) OrderID, OrderNo, OrderDate, CustomerName, SalesmanName, OrderStatus, ReleaseCount, TotalOrderedQty, TotalReportedQty, TotalDeliveryReceiptQty, TotalVerifiedQty, FlaggedMismatchCount FROM dbo.vw_AI_Orders WHERE ReleaseCount > 0 AND (OrderStatus = N'Released' OR FlaggedMismatchCount > 0 OR TotalVerifiedQty < TotalReportedQty) ORDER BY OrderDate DESC`
        : `SELECT TOP (50) OrderID, OrderNo, OrderDate, CustomerName, SalesmanName, OrderStatus, TotalOrderedQty, TotalReportedQty, TotalDeliveryReceiptQty, TotalVerifiedQty, FlaggedMismatchCount FROM dbo.vw_AI_Orders WHERE FlaggedMismatchCount > 0 ORDER BY OrderDate DESC`,
      linkTarget: { type: 'order', idField: 'OrderID' },
      navigationActions: filterNavActions(roleName, [
        { screen: 'verify-quantity', label: 'Open Verify Releases' },
        { screen: 'orders', label: 'Open Orders' },
      ]),
      summarize: (rows) =>
        rows.length === 0
          ? tl
            ? 'Walang unverified release o flagged mismatch sa ngayon.'
            : 'There are currently no unverified warehouse releases or flagged quantity mismatches.'
          : tl
          ? `May ${rows.length} order na may unverified release / flagged mismatch. I-click ang row o buksan ang Verify Releases.`
          : `Found ${rows.length} order(s) with unverified releases or flagged quantity mismatches. Click any row or open Verify Releases.`,
    };
  }

  // 2. Low-stock items / Reorder alerts (Admin, Billing, Warehouse)
  if (/\b(low[\s-]?(?:on\s+|in\s+)?stocks?|running\s+low|out\s+of\s+stocks?|short\s+(?:on\s+)?stocks?|below\s+reorder|mababa|kulang|paubos|ubos|reorder|restock|kritikal)\b/i.test(q)) {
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
      navigationActions: filterNavActions(roleName, [
        { screen: 'inventory', label: 'Open Inventory' },
        { screen: 'price-list', label: 'Open Price List' },
      ]),
      summarize: (rows) =>
        rows.length === 0
          ? tl
            ? 'Magandang balita — lahat ng active na bakal at tubo ay nasa ibabaw ng reorder level.'
            : 'All active steel items are currently above their reorder levels.'
          : tl
          ? `May ${rows.length} steel item na mababa na ang stock (${fmtDualUnitSummary(rows, 'StockQty')}). I-click ang row para tingnan sa Inventory.`
          : `Found ${rows.length} steel item(s) at or below reorder level (${fmtDualUnitSummary(rows, 'StockQty')}). Click any row to open Inventory.`,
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
      navigationActions: filterNavActions(roleName, [
        { screen: 'inventory', label: 'Open Inventory' },
      ]),
      summarize: (rows) => {
        const totals = fmtDualUnitSummary(rows, 'RemainingKg');
        return tl
          ? `May ${rows.length} FIFO batch (pinakaluma muna) na may kabuuang ${totals} remaining stock.`
          : `Showing ${rows.length} FIFO stock batch(es) ordered oldest-first with ${totals} total remaining stock.`;
      },
    };
  }

  // 4. Smart Dynamic Product / Price / Stock Lookup (size, schedule, GI/BI/Fence/Structural/Scrap, item code, all pipes)
  const productLookup = resolveProductEntityLookup(question, roleName, tl);
  if (productLookup) return productLookup;

  // 5. Smart Dynamic Customer Entity Lookup ("magkano utang ng NorthLuzon?", "invoices for DPWH", "orders of Quezon City Prime", "balance ni Sta. Maria")
  const customerLookup = resolveCustomerEntityLookup(question, roleName, tl);
  if (customerLookup) return customerLookup;

  // 6. Smart Dynamic Salesman Lookup ("invoices of Carlo Dela Cruz", "orders by Jennylyn")
  const salesmanLookup = resolveSalesmanLookup(question, roleName, tl);
  if (salesmanLookup) return salesmanLookup;

  // 7. Billing Disputes & Credit/Debit Memos (Admin, Accounting)
  if (/\b(dispute|disputes|reklamo|complaint|credit\s+memo|debit\s+memo|adjustment\s+memo|memos?)\b/i.test(q)) {
    if (!hasView(roleName, 'vw_AI_Disputes')) {
      return {
        refused: true,
        summary: `Billing dispute and memo query views are restricted to Accounting Staff and Admin / Management (your role: ${roleName}).`,
      };
    }
    const onlyOpen = /\b(open|bukas|unresolved|pending|active)\b/i.test(q);
    return {
      sql: onlyOpen
        ? `SELECT TOP (50) DisputeID, InvoiceID, InvoiceNo, CustomerName, DisputeType, [Description], DisputeStatus, DateFiled, LinkedMemoCount, CreditMemoTotal, DebitMemoTotal FROM dbo.vw_AI_Disputes WHERE DisputeStatus = N'Open' ORDER BY DateFiled DESC`
        : `SELECT TOP (50) DisputeID, InvoiceID, InvoiceNo, CustomerName, DisputeType, [Description], DisputeStatus, DateFiled, DateResolved, LinkedMemoCount, CreditMemoTotal, DebitMemoTotal FROM dbo.vw_AI_Disputes ORDER BY DateFiled DESC`,
      linkTarget: { type: 'dispute', idField: 'DisputeID' },
      navigationActions: filterNavActions(roleName, [
        { screen: 'disputes', label: 'Open Disputes' },
      ]),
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

  // 8. Payments, BIR 2307 EWT & Specific Payment Methods (Admin, Accounting)
  if (/\b(payment|payments|ewt|withholding|2307|collection|collections|nakolekta|binayaran|nagbayad|pdc|post[\s-]?dated|dated\s+check|gcash|maya|bank\s+transfer)\b/i.test(q)) {
    if (!hasView(roleName, 'vw_AI_Payments')) {
      return {
        refused: true,
        summary: `Payment and EWT collection views are restricted to Accounting Staff and Admin / Management (your role: ${roleName}).`,
      };
    }
    let whereSql = '';
    if (/\b(ewt|withholding|2307)\b/i.test(q)) {
      if (/\binvoices?\b/i.test(q) && !/\b(payment|payments|collection)\b/i.test(q) && hasView(roleName, 'vw_AI_Invoices')) {
        return {
          sql: `SELECT TOP (50) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerName, SalesmanName, InvoiceDate, DueDate, Subtotal, TotalAmount, InvoiceWithholdingTax, PaymentWithholdingTotal, WithholdingTotal, RemainingBalance, PaymentStatus FROM dbo.vw_AI_Invoices WHERE WithholdingTotal > 0 ORDER BY InvoiceDate DESC`,
          linkTarget: { type: 'invoice', idField: 'InvoiceID' },
          navigationActions: filterNavActions(roleName, [
            { screen: 'receivables', label: 'Open Receivables' },
            { screen: 'invoices', label: 'Open Sales Invoices' },
          ]),
          summarize: (rows) => {
            const ewtSum = rows.reduce((s, r) => s + Number(r.WithholdingTotal || 0), 0);
            return tl
              ? `May ${rows.length} Sales Invoice na may 1% EWT (BIR 2307) — kabuuang withholding tax: ${fmtPhp(ewtSum)}.`
              : `Found ${rows.length} Sales Invoice(s) with 1% EWT (BIR 2307) totaling ${fmtPhp(ewtSum)}.`;
          },
        };
      }
      whereSql = `WHERE (WithholdingTax > 0 OR ReferenceNo LIKE N'%2307%' OR ReferenceNo LIKE N'%EWT%')`;
    } else if (/\b(pdc|post[\s-]?dated)\b/i.test(q)) whereSql = `WHERE PaymentMethod = N'PDC'`;
    else if (/\b(gcash|maya)\b/i.test(q)) whereSql = `WHERE PaymentMethod = N'GCash/Maya'`;
    else if (/\bdated\s+check\b/i.test(q)) whereSql = `WHERE PaymentMethod = N'Dated Check'`;
    else if (/\bbank\s+transfer\b/i.test(q)) whereSql = `WHERE PaymentMethod = N'Bank Transfer'`;

    return {
      sql: `SELECT TOP (50) PaymentID, PaymentDate, InvoiceID, InvoiceNo, CustomerName, AmountReceived, WithholdingTax, TotalApplied, PaymentMethod, ReferenceNo, RecordedByName FROM dbo.vw_AI_Payments ${whereSql} ORDER BY PaymentDate DESC, PaymentID DESC`,
      linkTarget: { type: 'invoice', idField: 'InvoiceID' },
      navigationActions: filterNavActions(roleName, [
        { screen: 'receivables', label: 'Open Receivables' },
      ]),
      summarize: (rows) => {
        const cashSum = rows.reduce((s, r) => s + Number(r.AmountReceived || 0), 0);
        const ewtSum = rows.reduce((s, r) => s + Number(r.WithholdingTax || 0), 0);
        return tl
          ? `May ${rows.length} payment record — kabuuang natanggap: ${fmtPhp(cashSum)}, kabuuang EWT (BIR 2307): ${fmtPhp(ewtSum)}.`
          : `Found ${rows.length} payment record(s) totaling ${fmtPhp(cashSum)} received plus ${fmtPhp(ewtSum)} in BIR 2307 withholding tax.`;
      },
    };
  }

  // 9. Receivables Aging Breakdown by Bucket (Admin, Accounting)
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
      navigationActions: filterNavActions(roleName, [
        { screen: 'receivables', label: 'Open Receivables' },
      ]),
      summarize: (rows) => {
        const total = rows.reduce((s, r) => s + Number(r.TotalRemainingBalance || 0), 0);
        return tl
          ? `Receivables aging summary sa ${rows.length} bucket — kabuuang open balance: ${fmtPhp(total)}.`
          : `Receivables aging breakdown across ${rows.length} active bucket(s), totaling ${fmtPhp(total)} in open receivables.`;
      },
    };
  }

  // 10. Overdue Invoices / Utang na lampas N days / Top Overdue Customers (Admin, Accounting, Billing)
  const daysThreshold = extractDaysThreshold(q);
  if (
    daysThreshold !== null ||
    /\b(overdue|past\s*due|lampas|lagpas|delinquent|late\s+invoice|late\s+payment|pinakamatagal)\b/i.test(q)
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
        : `SELECT TOP (50) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerID, CustomerName, SalesmanName, DRDate, DueDate, TotalAmount, WithholdingTotal, RemainingBalance, DaysOverdue, PaymentStatus FROM dbo.vw_AI_Invoices WHERE RemainingBalance > 0 AND DaysOverdue > ${minDays} ORDER BY DaysOverdue DESC, RemainingBalance DESC`,
      linkTarget: { type: 'invoice', idField: 'InvoiceID' },
      navigationActions: filterNavActions(roleName, [
        { screen: 'receivables', label: 'Open Receivables' },
        { screen: 'invoices', label: 'Open Sales Invoices' },
      ]),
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

  // 11. Unpaid Balances / Sino may utang / Open Receivables (Admin, Accounting, Billing)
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
      sql: `SELECT TOP (50) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerID, CustomerName, SalesmanName, DRDate, InvoiceDate, DueDate, TotalAmount, InvoiceWithholdingTax, PaidTotal, WithholdingTotal, RemainingBalance, DaysOverdue, PaymentStatus FROM dbo.vw_AI_Invoices WHERE RemainingBalance > 0 ORDER BY DaysOverdue DESC, RemainingBalance DESC`,
      linkTarget: { type: 'invoice', idField: 'InvoiceID' },
      navigationActions: filterNavActions(roleName, [
        { screen: 'receivables', label: 'Open Receivables' },
        { screen: 'invoices', label: 'Open Sales Invoices' },
      ]),
      summarize: (rows) => {
        const totalBal = rows.reduce((s, r) => s + Number(r.RemainingBalance || 0), 0);
        return tl
          ? `May ${rows.length} invoice na may natitirang balanse (utang) — kabuuang balance: ${fmtPhp(totalBal)}.`
          : `Found ${rows.length} open invoice(s) with a total unpaid balance of ${fmtPhp(totalBal)}. Click any row to open the invoice.`;
      },
    };
  }

  // 12. Current Steel Price List (Admin, Billing)
  if (/\b(price|prices|pricelist|price\s+list|presyo|halaga|per\s+kilo|per\s+kg|per\s+piece|per\s+pc|rate|weekly\s+price)\b/i.test(q)) {
    if (!hasView(roleName, 'vw_CurrentPriceList')) {
      return {
        refused: true,
        summary: `Approved Price List views are restricted to Admin / Management and Billing Clerk (your role: ${roleName}).`,
      };
    }
    return {
      sql: `SELECT TOP (50) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, EndType, UnitPrice, EffectiveDate, StockQty, ApprovedByName FROM dbo.vw_CurrentPriceList ORDER BY CategoryName ASC, ItemCode ASC`,
      linkTarget: { type: 'item', idField: 'ItemID' },
      navigationActions: filterNavActions(roleName, [
        { screen: 'price-list', label: 'Open Price List' },
      ]),
      summarize: (rows) =>
        tl
          ? `Narito ang kasalukuyang aprubadong 12% VAT-inclusive unit prices (per Piece / per Kg) para sa ${rows.length} aktibong produkto ng Mayer Steel.`
          : `Showing current approved 12% VAT-inclusive unit prices (per Piece / per Kg) for ${rows.length} active Mayer Steel product(s).`,
    };
  }

  // 13. Pending / Customer Orders & Warehouse Releases (Admin, Billing, Warehouse)
  if (/\b(order|orders|pending|confirmed|verified|released|releases|delivery|pickup|for\s+release|waiting\s+for\s+release|ready\s+to\s+invoice)\b/i.test(q)) {
    if (roleName === ROLES.WAREHOUSE) {
      return {
        sql: `SELECT TOP (50) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, StockQty, ReorderLevel, PendingOrderQty, ActiveBatchCount, OldestActiveBatchNo FROM dbo.vw_AI_Warehouse WHERE PendingOrderQty > 0 ORDER BY PendingOrderQty DESC`,
        linkTarget: { type: 'item', idField: 'ItemID' },
        navigationActions: filterNavActions(roleName, [
          { screen: 'inventory', label: 'Open Inventory' },
        ]),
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
    else if (/\breleased|releases\b/i.test(q)) whereClause = `WHERE OrderStatus = N'Released'`;
    else if (/\bready\s+to\s+invoice\b/i.test(q))
      whereClause = `WHERE OrderStatus IN (N'Verified', N'Confirmed')`;
    else if (/\bverified\b/i.test(q)) whereClause = `WHERE OrderStatus = N'Verified'`;
    else if (/\bconfirmed\b/i.test(q)) whereClause = `WHERE OrderStatus = N'Confirmed'`;

    return {
      sql: `SELECT TOP (50) OrderID, OrderNo, OrderDate, CustomerName, FulfillmentType, OrderStatus, DeliveryAddress, SalesmanName, TotalOrderedQty, AvgDiscountPct, EstimatedSubtotal, ReleaseCount, TotalVerifiedQty, FlaggedMismatchCount, InvoiceCount, InvoiceNo FROM dbo.vw_AI_Orders ${whereClause} ORDER BY OrderDate DESC, OrderID DESC`,
      linkTarget: { type: 'order', idField: 'OrderID' },
      navigationActions: filterNavActions(roleName, [
        { screen: 'orders', label: 'Open Orders' },
        { screen: 'verify-quantity', label: 'Open Verify Releases' },
      ]),
      summarize: (rows) =>
        tl
          ? `May ${rows.length} customer order na nahanap. I-click ang row para buksan ang order.`
          : `Found ${rows.length} matching customer order(s). Click any row to open the order details.`,
    };
  }

  // 14. POS Sales & Revenue (Admin, Billing)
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
        sql: `SELECT TOP (50) SaleID, ReceiptNo, SaleDate, CustomerDisplayName, SalesmanName, PaymentMethod, TotalQty, Subtotal, VATAmount, WithholdingTax, TotalAmount, LinkedInvoiceNo FROM dbo.vw_AI_Sales WHERE CAST(SaleDate AS DATE) >= DATEADD(DAY, -30, CAST(GETDATE() AS DATE)) ORDER BY SaleDate DESC`,
        linkTarget: { type: 'sale', idField: 'SaleID' },
        navigationActions: filterNavActions(roleName, [
          { screen: 'pos', label: 'Open Point of Sale' },
          { screen: 'reports', label: 'Open Reports' },
        ]),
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
      sql: `SELECT TOP (50) SaleID, ReceiptNo, SaleDate, CustomerDisplayName, SalesmanName, PaymentMethod, TotalQty, Subtotal, VATAmount, WithholdingTax, TotalAmount, LinkedInvoiceNo FROM dbo.vw_AI_Sales ORDER BY SaleDate DESC, SaleID DESC`,
      linkTarget: { type: 'sale', idField: 'SaleID' },
      navigationActions: filterNavActions(roleName, [
        { screen: 'pos', label: 'Open Point of Sale' },
        { screen: 'reports', label: 'Open Reports' },
      ]),
      summarize: (rows) => {
        const total = rows.reduce((s, r) => s + Number(r.TotalAmount || 0), 0);
        return tl
          ? `May ${rows.length} POS Sales Invoice na may kabuuang benta na ${fmtPhp(total)} (VAT-inclusive).`
          : `Showing ${rows.length} POS Sales Invoice(s) totaling ${fmtPhp(total)} (VAT-inclusive).`;
      },
    };
  }

  // 15. Top Customers / VAT-Exempt Government Projects (Admin, Accounting, Billing)
  if (/\b(top\s+customer|customers?|kliyente|clients?|government|gov|peza|vat[\s-]?exempt)\b/i.test(q)) {
    if (!hasView(roleName, 'vw_AI_Invoices')) {
      return {
        refused: true,
        summary: `Customer billing summary views are not authorized for role "${roleName}".`,
      };
    }
    const vatExemptOnly = /\b(government|gov|peza|vat[\s-]?exempt)\b/i.test(q);
    if (vatExemptOnly && hasView(roleName, 'vw_AI_Admin')) {
      return {
        sql: `SELECT TOP (50) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerID, CustomerCode, CustomerName, SalesmanName, VATRate, TotalAmount, InvoiceWithholdingTax, RemainingBalance, PaymentStatus FROM dbo.vw_AI_Admin WHERE IsVATExempt = 1 ORDER BY InvoiceDate DESC`,
        linkTarget: { type: 'invoice', idField: 'InvoiceID' },
        navigationActions: filterNavActions(roleName, [
          { screen: 'reports', label: 'Open Reports' },
        ]),
        summarize: (rows) =>
          `Found ${rows.length} VAT-Exempt (Government / Exempt) invoice record(s). Click any row to inspect.`,
      };
    }
    if (vatExemptOnly) {
      return {
        sql: `SELECT TOP (50) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerID, CustomerCode, CustomerName, SalesmanName, VATRate, TotalAmount, InvoiceWithholdingTax, RemainingBalance, PaymentStatus FROM dbo.vw_AI_Invoices WHERE VATRate = 0 ORDER BY InvoiceDate DESC`,
        linkTarget: { type: 'invoice', idField: 'InvoiceID' },
        navigationActions: filterNavActions(roleName, [
          { screen: 'customers', label: 'Open Customers' },
          { screen: 'invoices', label: 'Open Sales Invoices' },
        ]),
        summarize: (rows) =>
          `Found ${rows.length} VAT-Exempt (0% VAT) invoice record(s). Click any row to inspect.`,
      };
    }
    return {
      sql: `SELECT TOP (25) CustomerID, CustomerCode, CustomerName, COUNT(*) AS InvoiceCount, SUM(TotalAmount) AS TotalInvoiced, SUM(PaidTotal) AS TotalPaid, SUM(RemainingBalance) AS TotalRemainingBalance FROM dbo.vw_AI_Invoices GROUP BY CustomerID, CustomerCode, CustomerName ORDER BY TotalInvoiced DESC`,
      linkTarget: { type: 'customer', idField: 'CustomerID' },
      navigationActions: filterNavActions(roleName, [
        { screen: 'customers', label: 'Open Customers' },
        { screen: 'receivables', label: 'Open Receivables' },
      ]),
      summarize: (rows) => {
        const total = rows.reduce((s, r) => s + Number(r.TotalInvoiced || 0), 0);
        return tl
          ? `Narito ang ${rows.length} customer na naka-rank ayon sa kabuuang invoice (${fmtPhp(total)}).`
          : `Showing ${rows.length} customer(s) ranked by total invoiced volume (${fmtPhp(total)}). Click any row to open customer details.`;
      },
    };
  }

  // 16. General Steel Inventory / Stock Levels (Admin, Billing, Warehouse)
  if (asksInventory) {
    const useWarehouseView = roleName === ROLES.WAREHOUSE;
    return {
      sql: useWarehouseView
        ? `SELECT TOP (50) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, EndType, LengthM, StandardWeightKg, StockQty, ReorderLevel, StockStatus, ActiveBatchCount, OldestActiveBatchNo FROM dbo.vw_AI_Warehouse WHERE IsActive = 1 ORDER BY StockQty ASC`
        : `SELECT TOP (50) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, StockQty, ReorderLevel, StockStatus, ActiveBatchCount, CurrentUnitPrice, EstimatedStockValue FROM dbo.vw_AI_Inventory WHERE IsActive = 1 ORDER BY StockQty ASC`,
      linkTarget: { type: 'item', idField: 'ItemID' },
      navigationActions: filterNavActions(roleName, [
        { screen: 'inventory', label: 'Open Inventory' },
        { screen: 'price-list', label: 'Open Price List' },
      ]),
      summarize: (rows) => {
        const totals = fmtDualUnitSummary(rows, 'StockQty');
        return tl
          ? `May ${rows.length} aktibong steel item sa imbentaryo na may kabuuang stock na ${totals}.`
          : `Showing ${rows.length} active steel item(s) totaling ${totals} on hand.`;
      },
    };
  }

  // 17. General Invoices (Admin, Accounting, Billing)
  if (/\b(invoice|invoices|resibo|bill|billing|singil)\b/i.test(q)) {
    if (!hasView(roleName, 'vw_AI_Invoices')) {
      return {
        refused: true,
        summary: `Invoice query views are not authorized for role "${roleName}".`,
      };
    }
    return {
      sql: `SELECT TOP (50) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerID, CustomerName, DeliveryAddress, SalesmanName, DRDate, InvoiceDate, DueDate, TotalAmount, InvoiceWithholdingTax, PaidTotal, WithholdingTotal, RemainingBalance, DaysOverdue, PaymentStatus FROM dbo.vw_AI_Invoices ORDER BY InvoiceDate DESC, InvoiceID DESC`,
      linkTarget: { type: 'invoice', idField: 'InvoiceID' },
      navigationActions: filterNavActions(roleName, [
        { screen: 'invoices', label: 'Open Sales Invoices' },
        { screen: 'receivables', label: 'Open Receivables' },
      ]),
      summarize: (rows) => {
        const total = rows.reduce((s, r) => s + Number(r.TotalAmount || 0), 0);
        return tl
          ? `Narito ang ${rows.length} Sales Invoice (kabuuang halaga: ${fmtPhp(total)}). I-click ang row para buksan.`
          : `Showing ${rows.length} Sales Invoice(s) totaling ${fmtPhp(total)}. Click any row to open.`;
      },
    };
  }

  return null;
}

// ============================================================================
// OPTIONAL EXTERNAL SCHEMA-ONLY LLM ENGINE (GROQ DEFAULT, ZERO ROWS SENT)
// ============================================================================
const AI_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const AI_CACHE_MAX_ENTRIES = 100;
const AI_FETCH_TIMEOUT_MS = 10000; // 10 seconds

const aiResponseCache = new Map();
let sessionTokensUsed = 0;
let sessionGroqCalls = 0;

const SCREEN_LABELS = {
  dashboard: 'Open Dashboard',
  customers: 'Open Customers',
  orders: 'Open Orders',
  'verify-quantity': 'Open Verify Releases',
  invoices: 'Open Sales Invoices',
  pos: 'Open Point of Sale',
  'price-list': 'Open Price List',
  receivables: 'Open Receivables',
  disputes: 'Open Disputes',
  inventory: 'Open Inventory',
  reports: 'Open Reports',
  users: 'Open Users',
  'audit-log': 'Open Audit Log',
  'ai-assistant': 'Open AI Assistant',
};

const SCREEN_SHORT_NAMES = {
  dashboard: 'Dashboard',
  customers: 'Customers',
  orders: 'Orders',
  'verify-quantity': 'Verify Releases',
  invoices: 'Sales Invoices',
  pos: 'Point of Sale',
  'price-list': 'Price List',
  receivables: 'Receivables & Payments',
  disputes: 'Disputes & Memos',
  inventory: 'Inventory, FIFO & Daily Stock Report',
  reports: 'Sales, Inventory & Daily Stock Reports',
  users: 'User Accounts',
  'audit-log': 'Audit Log',
  'ai-assistant': 'AI Assistant',
};

const SCREEN_ALIAS_MAP = {
  releases: 'verify-quantity',
  'verify-releases': 'verify-quantity',
  verify: 'verify-quantity',
  invoicing: 'invoices',
  'sales-invoices': 'invoices',
  prices: 'price-list',
  pricelist: 'price-list',
  audit: 'audit-log',
  auditlog: 'audit-log',
  ai: 'ai-assistant',
};

// Non-redundant role view subsets for compact LLM prompts (~220-430 tokens).
// All ROLE_ALLOWED_VIEWS remain strictly whitelisted in validateReadOnlySql().
const ROLE_PROMPT_VIEWS = {
  [ROLES.ADMIN]: [
    'vw_AI_Admin',
    'vw_AI_Orders',
    'vw_AI_Sales',
    'vw_AI_Payments',
    'vw_AI_Disputes',
    'vw_AI_Inventory',
    'vw_AI_StockBatches',
    'vw_ReceivablesAging',
  ],
  [ROLES.BILLING]: [
    'vw_AI_Billing',
    'vw_AI_Orders',
    'vw_AI_Invoices',
    'vw_AI_Sales',
    'vw_AI_Inventory',
    'vw_CurrentPriceList',
  ],
  [ROLES.ACCOUNTING]: [
    'vw_AI_Accounting',
    'vw_AI_Payments',
    'vw_AI_Disputes',
    'vw_ReceivablesAging',
  ],
  [ROLES.WAREHOUSE]: [
    'vw_AI_Warehouse',
    'vw_AI_StockBatches',
  ],
};

// Compact schema-only column names (100% aligned with VIEW_SCHEMAS — NEVER contains DB rows/PII)
const COMPACT_VIEW_SCHEMAS = {
  vw_AI_Admin:
    'InvoiceID,InvoiceNo,CustomerID,CustomerName,DeliveryReceiptNo,InvoiceDate,DueDate,TotalAmount,PaidTotal,WithholdingTotal,RemainingBalance,DaysOverdue,PaymentStatus,AgingBucket,IsVATExempt,SalesmanName',
  vw_AI_Billing:
    'OrderID,OrderNo,OrderDate,FulfillmentType,OrderStatus,CustomerName,TotalOrderedQty,EstimatedSubtotal,TotalReportedQty,TotalVerifiedQty,FlaggedMismatchCount,InvoiceNo,InvoiceRemainingBalance,InvoicePaymentStatus',
  vw_AI_Accounting:
    'InvoiceID,InvoiceNo,CustomerID,CustomerName,InvoiceDate,DueDate,TotalAmount,PaidTotal,WithholdingTotal,CreditMemoTotal,DebitMemoTotal,RemainingBalance,DaysOverdue,PaymentStatus,AgingBucket,OpenDisputeCount',
  vw_AI_Warehouse:
    'ItemID,ItemCode,ItemName,CategoryName,BillingUnit,NominalSize,ScheduleGauge,StockQty,ReorderLevel,IsLowStock,StockStatus,ActiveBatchCount,OldestActiveBatchNo,PendingOrderQty,IsActive',
  vw_AI_Invoices:
    'InvoiceID,InvoiceNo,CustomerID,CustomerName,DeliveryReceiptNo,InvoiceDate,DueDate,TotalAmount,PaidTotal,WithholdingTotal,RemainingBalance,DaysOverdue,PaymentStatus,SalesmanName',
  vw_AI_Orders:
    'OrderID,OrderNo,OrderDate,FulfillmentType,OrderStatus,CustomerName,TotalOrderedQty,EstimatedSubtotal,TotalVerifiedQty,FlaggedMismatchCount,InvoiceNo',
  vw_AI_Sales:
    'SaleID,ReceiptNo,SaleDate,CustomerDisplayName,PaymentMethod,TotalQty,VATAmount,WithholdingTax,TotalAmount,SalesmanName',
  vw_AI_Payments:
    'PaymentID,PaymentDate,InvoiceNo,CustomerName,AmountReceived,WithholdingTax,TotalApplied,PaymentMethod,ReferenceNo',
  vw_AI_Disputes:
    'DisputeID,InvoiceNo,CustomerName,DisputeType,DisputeStatus,DateFiled,CreditMemoTotal,DebitMemoTotal',
  vw_AI_Inventory:
    'ItemID,ItemCode,ItemName,CategoryName,BillingUnit,NominalSize,ScheduleGauge,StockQty,ReorderLevel,StockStatus,CurrentUnitPrice,EstimatedStockValue,IsActive',
  vw_AI_StockBatches:
    'BatchID,BatchNo,ItemCode,ItemName,BillingUnit,SourceType,QuantityKg,RemainingKg,DateRecorded,BatchStatus',
  vw_CurrentPriceList:
    'ItemID,ItemCode,ItemName,BillingUnit,NominalSize,ScheduleGauge,UnitPrice,EffectiveDate,StockQty',
  vw_ReceivablesAging:
    'CustomerID,CustomerName,InvoiceNo,RemainingBalance,DaysOverdue,AgingBucket,CurrentBucket,Bucket1To30,Bucket31To60,Bucket61To90,BucketOver90',
  vw_InvoiceBalance:
    'InvoiceID,InvoiceNo,CustomerName,InvoiceDate,DueDate,TotalAmount,PaidTotal,RemainingBalance,DaysOverdue,PaymentStatus',
};

function getLiveAiConfig() {
  const apiKey = (process.env.AI_API_KEY || '').trim();
  const rawProvider = (process.env.AI_PROVIDER || '').trim().toLowerCase();
  const supportedProviders = ['groq', 'openai', 'gemini'];
  const provider = supportedProviders.includes(rawProvider) ? rawProvider : null;
  const liveAiConfigured = Boolean(apiKey && provider);
  let model = null;
  if (liveAiConfigured) {
    const envModel = (process.env.AI_MODEL || '').trim();
    if (provider === 'groq') model = envModel || 'openai/gpt-oss-20b';
    else if (provider === 'openai') model = envModel || 'gpt-4o-mini';
    else if (provider === 'gemini') model = envModel || 'gemini-2.0-flash';
  }
  return { apiKey, provider, model, liveAiConfigured };
}

function buildAiMeta({ engine = 'offline', model = null, tokensUsed = 0, cached = false, cfg }) {
  return {
    engine,
    provider: cfg.liveAiConfigured ? cfg.provider : null,
    model: engine !== 'offline' ? model : null,
    liveAiConfigured: cfg.liveAiConfigured,
    tokensUsed: Number(tokensUsed || 0),
    cached: Boolean(cached),
    sessionTokensUsed,
    sessionGroqCalls,
  };
}

const SCREEN_RELEVANCE_REGEX = {
  dashboard: /\b(dashboard|home|main\s+screen|kpi|kpis|overview|notification|notifications|alerts?)\b/i,
  customers: /\b(customer|customers|client|clients|kliyente|buyer|credit\s+limit|vat[\s-]?exempt|csv\s+import)\b/i,
  orders: /\b(order|orders|customer\s+order|delivery|pickup|salesman)\b/i,
  'verify-quantity': /\b(verify|verification|i-verify|beripika|mismatch|flagged|discrepancy|variance|unverified|dr\s+qty|delivery\s+receipt)\b/i,
  invoices: /\b(invoice|invoices|invoicing|sales\s+invoice|bir|vat|ewt|resibo|print\s+invoice)\b/i,
  pos: /\b(pos|point\s+of\s+sale|walk[\s-]?in|counter|weighing\s+scale|timbangan|si-pos)\b/i,
  'price-list': /\b(price|prices|pricelist|price\s+list|presyo|weekly\s+price|override|rate|magkano)\b/i,
  receivables: /\b(receivable|receivables|payment|payments|bayad|utang|overdue|aging|ageing|soa|statement|2307|ewt|withholding|pdc|gcash|maya|check|collection)\b/i,
  disputes: /\b(dispute|disputes|reklamo|credit\s+memo|debit\s+memo|adjustment\s+memo|memo|memos)\b/i,
  inventory: /\b(inventory|imbentaryo|stock|stocks|fifo|batch|batches|warehouse|release|releases|pipe|pipes|tubo|scrap|reorder|low[\s-]?(?:on\s+|in\s+)?stocks?|adjust|daily\s+stock)\b/i,
  reports: /\b(report|reports|daily\s+sales|daily\s+stock|inventory\s+summary|export|ulat|sales\s+report)\b/i,
  users: /\b(user|users|staff|account|password|reset\s+password|role|roles)\b/i,
  'audit-log': /\b(audit|audit[\s-]?log|audit\s+trail|activity\s+log|json\s+diff|who\s+changed)\b/i,
};

function screensToNavActions(roleName, rawScreens) {
  const list = Array.isArray(rawScreens)
    ? rawScreens
    : typeof rawScreens === 'string' && rawScreens.trim()
    ? [rawScreens.trim()]
    : [];
  const actions = list
    .map((raw) => {
      const key = String(raw || '').trim().toLowerCase();
      const screen = SCREEN_ALIAS_MAP[key] || key;
      if (!screen) return null;
      return { screen, label: SCREEN_LABELS[screen] || `Open ${screen}` };
    })
    .filter(Boolean);
  return filterNavActions(roleName, actions);
}

function filterRelevantLlmScreens(question, roleName, rawScreens, decisionType) {
  const candidates = screensToNavActions(roleName, rawScreens);
  if (!candidates.length) return [];
  const q = String(question || '').trim();
  const explicitlyAsksDashboard = SCREEN_RELEVANCE_REGEX.dashboard.test(q);
  const asksNavOrHelp = isNavigationQuestion(q);

  if (decisionType === 'answer') {
    const relevant = candidates.filter((act) => {
      if (act.screen === 'dashboard') return explicitlyAsksDashboard;
      const re = SCREEN_RELEVANCE_REGEX[act.screen];
      if (re && re.test(q)) return true;
      return asksNavOrHelp;
    });
    return relevant;
  }

  // For SQL data results: never auto-attach dashboard unless explicitly asked
  return candidates.filter((act) => act.screen !== 'dashboard' || explicitlyAsksDashboard);
}

function inferNavActionsFromViews(referencedViews, roleName) {
  const screens = [];
  for (const v of referencedViews || []) {
    const vl = String(v || '').toLowerCase();
    if (vl === 'vw_ai_inventory' || vl === 'vw_ai_warehouse' || vl === 'vw_ai_stockbatches') {
      screens.push('inventory', 'price-list');
    } else if (vl === 'vw_currentpricelist') {
      screens.push('price-list', 'orders');
    } else if (vl === 'vw_ai_orders' || vl === 'vw_ai_billing') {
      screens.push('orders', 'verify-quantity');
    } else if (vl === 'vw_ai_sales') {
      screens.push('pos', 'reports');
    } else if (vl === 'vw_ai_disputes') {
      screens.push('disputes');
    } else if (vl === 'vw_ai_payments' || vl === 'vw_receivablesaging' || vl === 'vw_ai_accounting') {
      screens.push('receivables');
    } else if (vl === 'vw_ai_invoices' || vl === 'vw_invoicebalance' || vl === 'vw_ai_admin') {
      screens.push('invoices', 'receivables', 'reports');
    }
  }
  return screensToNavActions(roleName, screens).slice(0, 2);
}

function normalizeSqlForCompare(sqlText) {
  return String(sqlText || '')
    .trim()
    .replace(/;+\s*$/, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function getCachedAiDecision(cacheKey, cfg) {
  const entry = aiResponseCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt || entry.provider !== cfg.provider || entry.model !== cfg.model) {
    aiResponseCache.delete(cacheKey);
    return null;
  }
  return entry.decision;
}

function setCachedAiDecision(cacheKey, cfg, decision) {
  const now = Date.now();
  for (const [k, v] of aiResponseCache.entries()) {
    if (now > v.expiresAt) aiResponseCache.delete(k);
  }
  if (aiResponseCache.has(cacheKey)) {
    aiResponseCache.delete(cacheKey);
  }
  while (aiResponseCache.size >= AI_CACHE_MAX_ENTRIES) {
    const oldestKey = aiResponseCache.keys().next().value;
    if (oldestKey === undefined) break;
    aiResponseCache.delete(oldestKey);
  }
  aiResponseCache.set(cacheKey, {
    provider: cfg.provider,
    model: cfg.model,
    decision,
    expiresAt: now + AI_CACHE_TTL_MS,
  });
}

function buildCompactSystemPrompt(roleName, tl) {
  const promptViews = ROLE_PROMPT_VIEWS[roleName] || ROLE_ALLOWED_VIEWS[roleName] || [];
  const schemaLines = promptViews
    .map((v) => `dbo.${v}(${COMPACT_VIEW_SCHEMAS[v] || VIEW_SCHEMAS[v] || ''})`)
    .join('\n');

  const allowedScreens = (ROLE_ALLOWED_SCREENS[roleName] || []).filter((s) => s !== 'ai-assistant');
  const screensList = allowedScreens
    .map((s) => `${s}:${SCREEN_SHORT_NAMES[s] || s}`)
    .join(', ');

  return [
    `KiloBill AI (Mayer Steel Pipe Corp, SQL Server T-SQL). Role: ${roleName}.`,
    `Screens: ${screensList}.`,
    'Views (schema only, no rows):',
    schemaLines,
    `Reply ONLY valid JSON in ${tl ? 'Taglish' : 'English'} (no markdown):`,
    '{"type":"sql","sql":"SELECT TOP (50) ... FROM dbo.vw_...","summary":"Short summary","screens":[]}',
    'or {"type":"answer","answer":"Concise steps/info","screens":[]}',
    'or {"type":"refused","answer":"Role/read-only refusal"}',
    'Rules: T-SQL SELECT TOP (50) only (no LIMIT/CTE/WITH/semicolons/comments). Query ONLY listed dbo views & screen IDs. Only include a screen in "screens" when the user explicitly asks about or how to navigate to that module; keep "screens":[] for greetings or general chat (never default to "dashboard").',
  ].join('\n');
}

async function fetchWithTimeout(url, options, timeoutMs = AI_FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function parseStructuredLlmResponse(rawText) {
  if (typeof rawText !== 'string') return null;
  const cleaned = rawText
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```json/gi, '')
    .replace(/```sql/gi, '')
    .replace(/```/g, '')
    .trim();
  if (!cleaned || cleaned.toUpperCase() === 'UNSUPPORTED') return null;

  let parsed = null;
  try {
    parsed = JSON.parse(cleaned);
  } catch (_) {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        parsed = JSON.parse(cleaned.slice(start, end + 1));
      } catch (_inner) {
        parsed = null;
      }
    }
  }

  if (parsed && typeof parsed === 'object') {
    const kind = String(parsed.type || '').trim().toLowerCase();
    const screens = Array.isArray(parsed.screens)
      ? parsed.screens
      : typeof parsed.screens === 'string'
      ? [parsed.screens]
      : [];

    if (kind === 'sql' && typeof parsed.sql === 'string' && parsed.sql.trim()) {
      const cleanedSql = parsed.sql
        .replace(/```sql/gi, '')
        .replace(/```/g, '')
        .trim();
      return {
        type: 'sql',
        sql: cleanedSql,
        summary: String(parsed.summary || '').trim(),
        screens,
      };
    }
    if (kind === 'answer' && typeof parsed.answer === 'string' && parsed.answer.trim()) {
      return {
        type: 'answer',
        answer: parsed.answer.trim(),
        screens,
      };
    }
    if (kind === 'refused' && typeof parsed.answer === 'string' && parsed.answer.trim()) {
      return {
        type: 'refused',
        answer: parsed.answer.trim(),
        screens: [],
      };
    }
    return null;
  }

  // Plain-text fallback if a model answered without JSON wrapper
  if (/^SELECT\b/i.test(cleaned)) {
    return { type: 'sql', sql: cleaned, summary: '', screens: [] };
  }
  if (!cleaned.startsWith('{') && cleaned.length >= 15) {
    return { type: 'answer', answer: cleaned, screens: [] };
  }
  return null;
}

async function callExternalLLM({ question, roleName, tl, cfg }) {
  if (!cfg.liveAiConfigured) return null;

  const systemPrompt = buildCompactSystemPrompt(roleName, tl);

  try {
    let rawText = '';
    let tokensUsed = 0;

    if (cfg.provider === 'groq' || cfg.provider === 'openai') {
      const endpoint =
        cfg.provider === 'groq'
          ? 'https://api.groq.com/openai/v1/chat/completions'
          : 'https://api.openai.com/v1/chat/completions';

      const isGptOss = cfg.provider === 'groq' && /^openai\/gpt-oss/i.test(cfg.model);
      const isReasoning = cfg.provider === 'groq' && (isGptOss || /^qwen\/qwen3/i.test(cfg.model));

      const basePayload = {
        model: cfg.model,
        temperature: 0,
        max_tokens: isReasoning ? 640 : 320,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: question },
        ],
      };

      const structuredPayload = {
        ...basePayload,
        response_format: { type: 'json_object' },
        ...(isGptOss ? { reasoning_effort: 'low' } : {}),
      };

      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      };

      let resp = await fetchWithTimeout(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(structuredPayload),
      });

      // Safe plain-text fallback if a model rejects json_object or reasoning_effort (HTTP 400)
      if (resp.status === 400) {
        resp = await fetchWithTimeout(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify(basePayload),
        });
      }

      if (!resp.ok) {
        console.warn(`[AI] ${cfg.provider} HTTP ${resp.status} — falling back to built-in offline engine.`);
        return null;
      }

      const data = await resp.json();
      rawText = data?.choices?.[0]?.message?.content || '';
      tokensUsed = Number(
        data?.usage?.total_tokens ??
          ((data?.usage?.prompt_tokens || 0) + (data?.usage?.completion_tokens || 0))
      );
    } else if (cfg.provider === 'gemini') {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;

      const structuredBody = {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: question }] }],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: 320,
          responseMimeType: 'application/json',
        },
      };

      let resp = await fetchWithTimeout(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(structuredBody),
      });

      // Safe plain-text fallback if model rejects responseMimeType
      if (resp.status === 400) {
        resp = await fetchWithTimeout(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\nQuestion: ${question}` }] }],
            generationConfig: { temperature: 0, maxOutputTokens: 320 },
          }),
        });
      }

      if (!resp.ok) {
        console.warn(`[AI] gemini HTTP ${resp.status} — falling back to built-in offline engine.`);
        return null;
      }

      const data = await resp.json();
      rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      tokensUsed = Number(data?.usageMetadata?.totalTokenCount || 0);
    } else {
      return null;
    }

    sessionTokensUsed += tokensUsed;
    sessionGroqCalls += 1;

    const decision = parseStructuredLlmResponse(rawText);
    if (!decision) return null;

    return { decision, tokensUsed };
  } catch (err) {
    const reason = err && err.name === 'AbortError' ? 'timeout (10s)' : (err && err.message) || 'network error';
    console.warn(`[AI] External LLM call unavailable (${reason}) — falling back to built-in offline engine.`);
    return null;
  }
}

async function executeLiveLlmFlow({ question, roleName, tl, cfg, preferLive, userId }) {
  if (!cfg.liveAiConfigured) return null;

  const normalizedQuestion = question.toLowerCase().replace(/\s+/g, ' ').trim();
  const cacheKey = `${roleName}::${normalizedQuestion}::${preferLive ? 'live' : 'smart'}`;

  let decision = getCachedAiDecision(cacheKey, cfg);
  let fromCache = Boolean(decision);
  let tokensUsed = 0;

  if (!decision) {
    const llmOut = await callExternalLLM({ question, roleName, tl, cfg });
    if (!llmOut || !llmOut.decision) return null;
    decision = llmOut.decision;
    tokensUsed = llmOut.tokensUsed || 0;
  }

  if (decision.type === 'refused') {
    if (!fromCache) setCachedAiDecision(cacheKey, cfg, decision);
    const logEntry = await insertQueryLog({
      userId,
      questionText: question,
      generatedSql: null,
      wasExecuted: false,
      resultRowCount: null,
    });
    return {
      queryId: logEntry.QueryID,
      blocked: true,
      executed: false,
      wasExecuted: false,
      responseType: 'blocked',
      answer: decision.answer,
      summary: decision.answer,
      navigationActions: [],
      sql: null,
      generatedSql: null,
      columns: [],
      rows: [],
      rowCount: 0,
      linkTarget: { type: null, idField: null },
      ...buildAiMeta({ engine: cfg.provider, model: cfg.model, tokensUsed, cached: fromCache, cfg }),
    };
  }

  if (decision.type === 'answer') {
    if (!fromCache) setCachedAiDecision(cacheKey, cfg, decision);
    const guideTag = `-- AI_GUIDE: ${cfg.provider}`;
    const logEntry = await insertQueryLog({
      userId,
      questionText: question,
      generatedSql: guideTag,
      wasExecuted: true,
      resultRowCount: 0,
    });
    const navActions = filterRelevantLlmScreens(question, roleName, decision.screens, 'answer');
    return {
      queryId: logEntry.QueryID,
      blocked: false,
      executed: true,
      wasExecuted: true,
      responseType: 'navigation',
      answer: decision.answer,
      summary: decision.answer,
      navigationActions: navActions,
      sql: null,
      generatedSql: guideTag,
      columns: [],
      rows: [],
      rowCount: 0,
      linkTarget: { type: null, idField: null },
      ...buildAiMeta({ engine: cfg.provider, model: cfg.model, tokensUsed, cached: fromCache, cfg }),
    };
  }

  if (decision.type === 'sql') {
    // Strict SQL Guardrail (REQ095/REQ096) BEFORE executing under kilobill_ai_readonly
    const validation = validateReadOnlySql(decision.sql, roleName);
    if (!validation.valid) {
      console.warn(`[AI] External LLM SQL failed validation (${validation.reason}) — falling back to built-in offline engine.`);
      return null;
    }

    let rows;
    try {
      rows = await db.executeAIReadOnly(validation.sql);
    } catch (sqlErr) {
      console.warn(`[AI] External LLM SQL execution error (${sqlErr.message}) — falling back to built-in offline engine.`);
      return null;
    }

    if (!fromCache) {
      setCachedAiDecision(cacheKey, cfg, {
        type: 'sql',
        sql: validation.sql,
        summary: decision.summary,
        screens: decision.screens,
      });
    }

    const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
    const linkTarget = columns.length > 0 ? inferLinkTargetFromColumns(columns) : { type: null, idField: null };
    const navActions = filterRelevantLlmScreens(question, roleName, decision.screens, 'sql');

    const logEntry = await insertQueryLog({
      userId,
      questionText: question,
      generatedSql: validation.sql,
      wasExecuted: true,
      resultRowCount: rows.length,
    });

    const baseSummary = decision.summary
      ? decision.summary.replace(/\.\s*$/, '')
      : '';
    const summary = baseSummary
      ? rows.length === 0
        ? `${baseSummary}. No matching records found.`
        : `${baseSummary} (${rows.length} record${rows.length === 1 ? '' : 's'}).`
      : rows.length === 0
      ? 'Query executed cleanly and returned 0 matching records.'
      : `Query executed cleanly under kilobill_ai_readonly and returned ${rows.length} record(s).`;

    return {
      queryId: logEntry.QueryID,
      blocked: false,
      executed: true,
      wasExecuted: true,
      responseType: 'data',
      answer: summary,
      summary,
      navigationActions: navActions,
      sql: validation.sql,
      generatedSql: validation.sql,
      columns,
      rows,
      rowCount: rows.length,
      linkTarget,
      ...buildAiMeta({ engine: cfg.provider, model: cfg.model, tokensUsed, cached: fromCache, cfg }),
    };
  }

  return null;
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

async function executeOfflineDataIntent({ intent, question, roleName, userId, cfg }) {
  const validation = validateReadOnlySql(intent.sql, roleName);
  if (!validation.valid) {
    const logEntry = await insertQueryLog({
      userId,
      questionText: question,
      generatedSql: intent.sql,
      wasExecuted: false,
      resultRowCount: null,
    });
    const msg = `Query blocked by SQL security validator: ${validation.reason}`;
    return {
      queryId: logEntry.QueryID,
      blocked: true,
      executed: false,
      wasExecuted: false,
      responseType: 'blocked',
      answer: msg,
      summary: msg,
      navigationActions: [],
      sql: null,
      generatedSql: null,
      columns: [],
      rows: [],
      rowCount: 0,
      linkTarget: { type: null, idField: null },
      ...buildAiMeta({ engine: 'offline', cfg }),
    };
  }

  const rows = await db.executeAIReadOnly(validation.sql);
  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
  let linkTarget = intent.linkTarget || { type: null, idField: null };
  if (!linkTarget.type && columns.length > 0) {
    linkTarget = inferLinkTargetFromColumns(columns);
  }

  const logEntry = await insertQueryLog({
    userId,
    questionText: question,
    generatedSql: validation.sql,
    wasExecuted: true,
    resultRowCount: rows.length,
  });

  const summary = intent.summarize
    ? intent.summarize(rows)
    : rows.length === 0
    ? 'Query executed cleanly and returned 0 matching records.'
    : `Query executed cleanly under kilobill_ai_readonly and returned ${rows.length} record(s).`;

  return {
    queryId: logEntry.QueryID,
    blocked: false,
    executed: true,
    wasExecuted: true,
    responseType: 'data',
    answer: summary,
    summary,
    navigationActions: intent.navigationActions || [],
    sql: validation.sql,
    generatedSql: validation.sql,
    columns,
    rows,
    rowCount: rows.length,
    linkTarget,
    ...buildAiMeta({ engine: 'offline', cfg }),
  };
}

// ============================================================================
// ROUTES
// ============================================================================

// GET /api/ai/starters
router.get('/starters', requireAuth, (req, res) => {
  const role = req.user.roleName;
  const cfg = getLiveAiConfig();
  return res.json({
    role,
    allowedViews: ROLE_ALLOWED_VIEWS[role] || [],
    allowedScreens: ROLE_ALLOWED_SCREENS[role] || [],
    starters: ROLE_STARTERS[role] || [],
    mode: cfg.liveAiConfigured ? 'hybrid-llm' : 'offline-bilingual',
    provider: cfg.liveAiConfigured ? cfg.provider : null,
    model: cfg.liveAiConfigured ? cfg.model : null,
    liveAiConfigured: cfg.liveAiConfigured,
    sessionTokensUsed,
    sessionGroqCalls,
  });
});

// GET /api/ai/history (strictly scoped to the signed-in user's own queries)
router.get('/history', requireAuth, async (req, res, next) => {
  try {
    const result = await db.query(
      `
        SELECT TOP (30)
          q.QueryID, q.UserID, u.Username, u.FullName, r.RoleName,
          q.QuestionText, q.GeneratedSQL, q.WasExecuted, q.ResultRowCount, q.AskedAt,
          CASE
            WHEN q.GeneratedSQL IS NOT NULL
              AND LTRIM(RTRIM(q.GeneratedSQL)) <> N''
              AND LEFT(LTRIM(q.GeneratedSQL), 2) <> N'--'
            THEN CAST(1 AS BIT)
            ELSE CAST(0 AS BIT)
          END AS HasSql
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

// GET /api/ai/history/:queryId (read-only history replay — ZERO AIQueryLog inserts, ZERO Groq tokens)
router.get('/history/:queryId', requireAuth, async (req, res, next) => {
  try {
    const queryId = Number(req.params.queryId);
    if (!Number.isInteger(queryId) || queryId <= 0) {
      return res.status(400).json({ error: 'Invalid query history ID.' });
    }

    const lookup = await db.query(
      `
        SELECT TOP (1)
          q.QueryID, q.UserID, q.QuestionText, q.GeneratedSQL,
          q.WasExecuted, q.ResultRowCount, q.AskedAt
        FROM dbo.AIQueryLog AS q
        WHERE q.QueryID = @queryId AND q.UserID = @userId;
      `,
      { queryId, userId: req.user.userId }
    );

    const record = lookup.recordset && lookup.recordset[0];
    if (!record) {
      return res.status(404).json({ error: 'Query history record not found.' });
    }

    const question = String(record.QuestionText || '').trim();
    const roleName = req.user.roleName;
    const tl = isTaglish(question);
    const rawSql = String(record.GeneratedSQL || '').trim();
    const wasExecuted = Boolean(record.WasExecuted);
    const cfg = getLiveAiConfig();

    const historyMeta = {
      queryId: record.QueryID,
      question,
      askedAt: record.AskedAt,
      fromHistory: true,
      ...buildAiMeta({ engine: 'history', model: null, tokensUsed: 0, cached: false, cfg }),
    };

    // Case 1: Blocked / Refused past query (WasExecuted = 0)
    if (!wasExecuted) {
      let msg = '';
      if (MALICIOUS_QUESTION_REGEX.test(question)) {
        msg =
          'Security Guardrail Blocked: The KiloBill AI Assistant runs strictly read-only SELECT queries via kilobill_ai_readonly on role-authorized views. Write, delete, schema, or credential access requests are denied and logged.';
      } else {
        const refCheck = resolveReferenceLookup(question, roleName, tl);
        if (refCheck && refCheck.refused) {
          msg = refCheck.summary;
        } else {
          const dataCheck = resolveBuiltInDataIntent(question, roleName);
          if (dataCheck && dataCheck.refused) {
            msg = dataCheck.summary;
          } else {
            msg = tl
              ? `Ang nakaraang query na ito ay na-block o hindi pinayagan sa ilalim ng read-only security rules ng ${roleName} role at hindi ito na-execute.`
              : `This past query was blocked or refused under your ${roleName} read-only security guardrails and was not executed.`;
          }
        }
      }
      return res.json({
        ...historyMeta,
        blocked: true,
        executed: false,
        wasExecuted: false,
        responseType: 'blocked',
        answer: msg,
        summary: msg,
        navigationActions: [],
        sql: null,
        generatedSql: null,
        columns: [],
        rows: [],
        rowCount: 0,
        linkTarget: { type: null, idField: null },
      });
    }

    // Case 2: Saved read-only SELECT SQL — re-validate & execute directly (NO Groq call, NO AIQueryLog insert)
    if (rawSql && !/^--/.test(rawSql)) {
      const validation = validateReadOnlySql(rawSql, roleName);
      if (!validation.valid) {
        const msg = `Saved SQL cannot be replayed under your current ${roleName} scope: ${validation.reason}`;
        return res.json({
          ...historyMeta,
          blocked: true,
          executed: false,
          wasExecuted: false,
          responseType: 'blocked',
          answer: msg,
          summary: msg,
          navigationActions: [],
          sql: null,
          generatedSql: null,
          columns: [],
          rows: [],
          rowCount: 0,
          linkTarget: { type: null, idField: null },
        });
      }

      const rows = await db.executeAIReadOnly(validation.sql);
      const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
      const savedNorm = normalizeSqlForCompare(validation.sql);

      // Reuse exact built-in intent summarizer/actions ONLY when the saved SQL matches that intent's SQL
      const refIntent = resolveReferenceLookup(question, roleName, tl);
      const builtInIntent = !refIntent ? resolveBuiltInDataIntent(question, roleName) : null;
      const matchedIntent =
        refIntent && refIntent.sql && normalizeSqlForCompare(refIntent.sql) === savedNorm
          ? refIntent
          : builtInIntent && builtInIntent.sql && normalizeSqlForCompare(builtInIntent.sql) === savedNorm
          ? builtInIntent
          : null;

      let linkTarget =
        matchedIntent && matchedIntent.linkTarget && matchedIntent.linkTarget.type
          ? matchedIntent.linkTarget
          : columns.length > 0
          ? inferLinkTargetFromColumns(columns)
          : { type: null, idField: null };

      const navigationActions =
        matchedIntent && Array.isArray(matchedIntent.navigationActions)
          ? matchedIntent.navigationActions
          : inferNavActionsFromViews(validation.referencedViews, roleName);

      const summary =
        matchedIntent && typeof matchedIntent.summarize === 'function'
          ? matchedIntent.summarize(rows)
          : rows.length === 0
          ? tl
            ? 'Mula sa Query History — walang nahanap na matching record mula sa naka-save na read-only query.'
            : 'Loaded from Query History — returned 0 matching records from your saved read-only query.'
          : tl
          ? `Mula sa Query History — ipinapakita ang ${rows.length} live record mula sa naka-save na read-only query.`
          : `Loaded from Query History — displaying ${rows.length} live record${rows.length === 1 ? '' : 's'} from your saved read-only query.`;

      return res.json({
        ...historyMeta,
        blocked: false,
        executed: true,
        wasExecuted: true,
        responseType: 'data',
        answer: summary,
        summary,
        navigationActions,
        sql: validation.sql,
        generatedSql: validation.sql,
        columns,
        rows,
        rowCount: rows.length,
        linkTarget,
      });
    }

    // Case 3: Non-SQL greeting or system guide answer (GeneratedSQL is NULL/empty or comment tag) — reconstruct locally at 0 tokens
    const greetingResult = resolveConversationalGreeting(question, roleName);
    if (greetingResult) {
      return res.json({
        ...historyMeta,
        blocked: false,
        executed: true,
        wasExecuted: true,
        responseType: 'greeting',
        answer: greetingResult.answer,
        summary: greetingResult.answer,
        navigationActions: [],
        sql: null,
        generatedSql: null,
        columns: [],
        rows: [],
        rowCount: 0,
        linkTarget: { type: null, idField: null },
      });
    }

    const navResult = resolveNavigationIntent(question, roleName);
    if (navResult) {
      return res.json({
        ...historyMeta,
        blocked: false,
        executed: true,
        wasExecuted: true,
        responseType: 'navigation',
        answer: navResult.answer,
        summary: navResult.answer,
        navigationActions: navResult.navigationActions || [],
        sql: null,
        generatedSql: rawSql || null,
        columns: [],
        rows: [],
        rowCount: 0,
        linkTarget: { type: null, idField: null },
      });
    }

    if (/^--\s*NAVIGATION_GUIDE:\s*role_guidance/i.test(rawSql)) {
      const starters = (ROLE_STARTERS[roleName] || []).slice(0, 3);
      const guidanceText = tl
        ? `Narito ang mga pwedeng kong maitulong sa iyo bilang ${roleName}. Maaari kang magtanong ng step-by-step guide (hal. "Paano...", "Saan...") o live data lookup tulad ng:\n• ${starters.join('\n• ')}\n\nO pumunta nang direkta sa mga screen mo gamit ang mga button sa ibaba:`
        : `Here is how I can help you as ${roleName}. You can ask step-by-step how-to questions ("How to...", "Where is...") or live data lookups such as:\n• ${starters.join('\n• ')}\n\nOr jump straight to your main workspaces below:`;
      return res.json({
        ...historyMeta,
        blocked: false,
        executed: true,
        wasExecuted: true,
        responseType: 'navigation',
        answer: guidanceText,
        summary: guidanceText,
        navigationActions: getDefaultNavActionsForRole(roleName),
        sql: null,
        generatedSql: rawSql,
        columns: [],
        rows: [],
        rowCount: 0,
        linkTarget: { type: null, idField: null },
      });
    }

    const fallbackMsg = tl
      ? 'Mula sa Query History: Ang conversational na tanong na ito ay nasagot nang walang SQL query. I-click ang "Re-run New Query" kung nais mo ng bagong sagot.'
      : 'Loaded from Query History: This conversational question was answered without executing a SQL query. Click "Re-run New Query" if you want to run it fresh.';
    return res.json({
      ...historyMeta,
      blocked: false,
      executed: true,
      wasExecuted: true,
      responseType: 'greeting',
      answer: fallbackMsg,
      summary: fallbackMsg,
      navigationActions: [],
      sql: null,
      generatedSql: null,
      columns: [],
      rows: [],
      rowCount: 0,
      linkTarget: { type: null, idField: null },
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/ai/query
router.post('/query', requireAuth, async (req, res, next) => {
  try {
    const question = String(req.body?.question || '').trim();
    const roleName = req.user.roleName;
    const tl = isTaglish(question);
    const rawMode = String(req.body?.mode || 'smart').trim().toLowerCase();
    const requestMode = ['smart', 'live', 'offline'].includes(rawMode) ? rawMode : 'smart';
    const cfg = getLiveAiConfig();

    if (!question) {
      return res.status(400).json({ error: 'Please enter a question in English, Filipino, or Taglish.' });
    }

    // Step 1: Immediate prompt-level SQL injection / write-attempt block (ALWAYS local, 0 tokens)
    if (MALICIOUS_QUESTION_REGEX.test(question)) {
      const logEntry = await insertQueryLog({
        userId: req.user.userId,
        questionText: question,
        generatedSql: null,
        wasExecuted: false,
        resultRowCount: null,
      });

      const msg =
        'Security Guardrail Blocked: The KiloBill AI Assistant runs strictly read-only SELECT queries via kilobill_ai_readonly on role-authorized views. Write, delete, schema, or credential access requests are denied and logged.';

      return res.json({
        queryId: logEntry.QueryID,
        blocked: true,
        executed: false,
        wasExecuted: false,
        responseType: 'blocked',
        answer: msg,
        summary: msg,
        navigationActions: [],
        sql: null,
        generatedSql: null,
        columns: [],
        rows: [],
        rowCount: 0,
        linkTarget: { type: null, idField: null },
        ...buildAiMeta({ engine: 'offline', cfg }),
      });
    }

    // Step 1.5: Pure Conversational Greetings / Pleasantries / Thanks — ALWAYS local at 0 tokens (even in Live mode, NO Open Dashboard button!)
    const greetingResult = resolveConversationalGreeting(question, roleName);
    if (greetingResult) {
      const logEntry = await insertQueryLog({
        userId: req.user.userId,
        questionText: question,
        generatedSql: null,
        wasExecuted: true,
        resultRowCount: 0,
      });
      return res.json({
        queryId: logEntry.QueryID,
        blocked: false,
        executed: true,
        wasExecuted: true,
        responseType: 'greeting',
        answer: greetingResult.answer,
        summary: greetingResult.answer,
        navigationActions: [],
        sql: null,
        generatedSql: null,
        columns: [],
        rows: [],
        rowCount: 0,
        linkTarget: { type: null, idField: null },
        ...buildAiMeta({ engine: 'offline', cfg }),
      });
    }

    // Step 2: Exact Reference Number Lookup (INV-, ORD-, DR-, SI-POS-, B-) — ALWAYS local at 0 tokens
    const refIntent = resolveReferenceLookup(question, roleName, tl);
    if (refIntent && refIntent.refused) {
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
        executed: false,
        wasExecuted: false,
        responseType: 'blocked',
        answer: refIntent.summary,
        summary: refIntent.summary,
        navigationActions: [],
        sql: null,
        generatedSql: null,
        columns: [],
        rows: [],
        rowCount: 0,
        linkTarget: { type: null, idField: null },
        ...buildAiMeta({ engine: 'offline', cfg }),
      });
    }
    if (refIntent && refIntent.sql) {
      const payload = await executeOfflineDataIntent({
        intent: refIntent,
        question,
        roleName,
        userId: req.user.userId,
        cfg,
      });
      return res.json(payload);
    }

    // Step 3: Live Demo Mode — call live LLM directly (with automatic silent fallback to offline engine)
    if (requestMode === 'live' && cfg.liveAiConfigured) {
      const livePayload = await executeLiveLlmFlow({
        question,
        roleName,
        tl,
        cfg,
        preferLive: true,
        userId: req.user.userId,
      });
      if (livePayload) {
        return res.json(livePayload);
      }
    }

    // Step 4: Role-Aware Navigation & How-To Assistant (English / Filipino / Taglish — 0 tokens)
    const navResult = resolveNavigationIntent(question, roleName);
    if (navResult) {
      const navTag = `-- NAVIGATION_GUIDE: ${navResult.topic}`;
      const logEntry = await insertQueryLog({
        userId: req.user.userId,
        questionText: question,
        generatedSql: navTag,
        wasExecuted: true,
        resultRowCount: 0,
      });
      return res.json({
        queryId: logEntry.QueryID,
        blocked: false,
        executed: true,
        wasExecuted: true,
        responseType: 'navigation',
        answer: navResult.answer,
        summary: navResult.answer,
        navigationActions: navResult.navigationActions || [],
        sql: null,
        generatedSql: navTag,
        columns: [],
        rows: [],
        rowCount: 0,
        linkTarget: { type: null, idField: null },
        ...buildAiMeta({ engine: 'offline', cfg }),
      });
    }

    // Step 5: Built-In Bilingual Data Intents (0 tokens)
    const intent = resolveBuiltInDataIntent(question, roleName);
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
        executed: false,
        wasExecuted: false,
        responseType: 'blocked',
        answer: intent.summary,
        summary: intent.summary,
        navigationActions: [],
        sql: null,
        generatedSql: null,
        columns: [],
        rows: [],
        rowCount: 0,
        linkTarget: { type: null, idField: null },
        ...buildAiMeta({ engine: 'offline', cfg }),
      });
    }

    if (intent && intent.sql) {
      const payload = await executeOfflineDataIntent({
        intent,
        question,
        roleName,
        userId: req.user.userId,
        cfg,
      });
      return res.json(payload);
    }

    // Step 6: Smart Mode — route unmatched / free-form / complex questions to live LLM (Groq/OpenAI/Gemini)
    if (requestMode === 'smart' && cfg.liveAiConfigured) {
      const livePayload = await executeLiveLlmFlow({
        question,
        roleName,
        tl,
        cfg,
        preferLive: false,
        userId: req.user.userId,
      });
      if (livePayload) {
        return res.json(livePayload);
      }
    }

    // Step 7: Zero Dead-End Role-Scoped Guidance Fallback (with clickable navigationActions!)
    const guidanceTag = `-- NAVIGATION_GUIDE: role_guidance`;
    const starters = (ROLE_STARTERS[roleName] || []).slice(0, 3);
    const guidanceText = tl
      ? `Narito ang mga pwedeng kong maitulong sa iyo bilang ${roleName}. Maaari kang magtanong ng step-by-step guide (hal. "Paano...", "Saan...") o live data lookup tulad ng:\n• ${starters.join('\n• ')}\n\nO pumunta nang direkta sa mga screen mo gamit ang mga button sa ibaba:`
      : `Here is how I can help you as ${roleName}. You can ask step-by-step how-to questions ("How to...", "Where is...") or live data lookups such as:\n• ${starters.join('\n• ')}\n\nOr jump straight to your main workspaces below:`;

    const logEntry = await insertQueryLog({
      userId: req.user.userId,
      questionText: question,
      generatedSql: guidanceTag,
      wasExecuted: true,
      resultRowCount: 0,
    });

    return res.json({
      queryId: logEntry.QueryID,
      blocked: false,
      executed: true,
      wasExecuted: true,
      responseType: 'navigation',
      answer: guidanceText,
      summary: guidanceText,
      navigationActions: getDefaultNavActionsForRole(roleName),
      sql: null,
      generatedSql: guidanceTag,
      columns: [],
      rows: [],
      rowCount: 0,
      linkTarget: { type: null, idField: null },
      ...buildAiMeta({ engine: 'offline', cfg }),
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;

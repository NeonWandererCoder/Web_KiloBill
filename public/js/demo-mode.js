/* ==========================================================================
   KILOBILL STATIC PREVIEW ENGINE v2 (window.KiloDemoAPI)
   Activates ONLY when hosted statically (e.g., Netlify) without a reachable
   Node.js + SQL Server backend. Stays 100% dormant when running server.js!
   Mirrors Mayer Steel Pipe Corporation's Client-Validated v2 KiloBillDB:
   - 23 tables, 12 real Mayer Steel items (10 Piece pipes + 2 Kg scrap)
   - Dual-unit billing (Piece/Kg), weekly VAT-inclusive PriceList.UnitPrice
   - OrderItem.OrderedQty + DiscountPct, Partial-Delivery DR Invoicing (V15)
   - DueDate = DRDate + CreditTermDays (V16), 12% VAT-Inclusive (V8) & 1% EWT (V11)
   - 6 PaymentMethods + Credit POS, Nullable CreditLimit (V18), V14 RBAC
   - FIFO batch deduction, live vw_InvoiceBalance / Aging, & Read-Only Bilingual AI
   ========================================================================== */
(function (global) {
  'use strict';

  const STATE_KEY = 'kilobill_static_preview_v2';
  const SESSION_KEY = 'kilobill_static_sessions_v2';
  const IDLE_MS = 15 * 60 * 1000;

  const ROLES = {
    ADMIN: 'Admin / Management',
    BILLING: 'Billing Clerk',
    ACCOUNTING: 'Accounting Staff',
    WAREHOUSE: 'Warehouse Staff'
  };

  const ALLOWED_BILLING_UNITS = new Set(['Piece', 'Kg']);
  const ALLOWED_SOURCE_TYPES = new Set(['Received', 'Produced']);
  const ALLOWED_TERMS = new Set([0, 15, 30, 60]);
  const ALLOWED_CHARGE_TYPES = new Set(['Delivery', 'Handling', 'Service', 'Other']);
  const ALLOWED_PAYMENT_METHODS = new Set([
    'Cash',
    'Dated Check',
    'PDC',
    'Bank Transfer',
    'GCash/Maya',
    'Other'
  ]);
  const ALLOWED_POS_PAYMENT_METHODS = new Set([
    'Cash',
    'Dated Check',
    'PDC',
    'Bank Transfer',
    'GCash/Maya',
    'Credit',
    'Other'
  ]);
  const ALLOWED_DISPUTE_TYPES = new Set(['Quantity', 'Price']);
  const ALLOWED_MEMO_TYPES = new Set(['Credit', 'Debit']);

  // Seeded account credentials (stored in-memory for static preview only)
  const SEED_PASSWORDS = {
    admin: 'Admin@2026',
    billing: 'Billing@2026',
    accounting: 'Accounting@2026',
    warehouse: 'Warehouse@2026'
  };

  const SEED_DATA = {"Role":[{"RoleID":3,"RoleName":"Accounting Staff"},{"RoleID":1,"RoleName":"Admin / Management"},{"RoleID":2,"RoleName":"Billing Clerk"},{"RoleID":4,"RoleName":"Warehouse Staff"}],"UserAccount":[{"UserID":1,"RoleID":1,"FullName":"Roberto M. Mendoza","Username":"admin","IsActive":true,"MustChangePassword":false,"CreatedAt":"2026-05-21T19:49:48.959Z","LastLoginAt":"2026-12-07T17:49:48.959Z"},{"UserID":2,"RoleID":2,"FullName":"Clarissa D. Santos","Username":"billing","IsActive":true,"MustChangePassword":false,"CreatedAt":"2026-05-26T19:49:48.959Z","LastLoginAt":"2026-12-07T18:49:48.959Z"},{"UserID":3,"RoleID":3,"FullName":"Marisol V. Reyes","Username":"accounting","IsActive":true,"MustChangePassword":false,"CreatedAt":"2026-05-26T19:49:48.959Z","LastLoginAt":"2026-12-07T16:49:48.959Z"},{"UserID":4,"RoleID":4,"FullName":"Danilo R. Villanueva","Username":"warehouse","IsActive":true,"MustChangePassword":false,"CreatedAt":"2026-05-31T19:49:48.959Z","LastLoginAt":"2026-12-07T18:49:48.959Z"}],"ItemCategory":[{"CategoryID":2,"CategoryName":"B.I. Structural Tube (Sch. 20)"},{"CategoryID":4,"CategoryName":"Black Iron (B.I.) Pipes (Sch. 40)"},{"CategoryID":1,"CategoryName":"Galvanized Fence Tube (Sch. 20)"},{"CategoryID":3,"CategoryName":"Galvanized Iron (G.I.) Tubes (Sch. 40)"},{"CategoryID":5,"CategoryName":"Steel Scrap & Bulk Steel"}],"SteelItem":[{"ItemID":1,"CategoryID":1,"ItemCode":"GFT-020-S20","ItemName":"2\" (50mm) Galvanized Fence Tube Sch. 20","BillingUnit":"Piece","NominalSize":"2\" (50 mm)","ScheduleGauge":"Sch. 20","EndType":"Plain End Only","LengthM":6,"StandardWeightKg":18.2,"StockQty":220,"ReorderLevel":60,"IsActive":true},{"ItemID":2,"CategoryID":1,"ItemCode":"GFT-040-S20","ItemName":"4\" (100mm) Galvanized Fence Tube Sch. 20","BillingUnit":"Piece","NominalSize":"4\" (100 mm)","ScheduleGauge":"Sch. 20","EndType":"Plain End Only","LengthM":6,"StandardWeightKg":45.6,"StockQty":170,"ReorderLevel":40,"IsActive":true},{"ItemID":3,"CategoryID":2,"ItemCode":"BST-020-S20","ItemName":"2\" (50mm) B.I. Structural Tube Sch. 20","BillingUnit":"Piece","NominalSize":"2\" (50 mm)","ScheduleGauge":"Sch. 20","EndType":"Plain End Only","LengthM":6,"StandardWeightKg":17.5,"StockQty":200,"ReorderLevel":70,"IsActive":true},{"ItemID":4,"CategoryID":2,"ItemCode":"BST-040-S20","ItemName":"4\" (100mm) B.I. Structural Tube Sch. 20","BillingUnit":"Piece","NominalSize":"4\" (100 mm)","ScheduleGauge":"Sch. 20","EndType":"Plain End Only","LengthM":6,"StandardWeightKg":44,"StockQty":125,"ReorderLevel":45,"IsActive":true},{"ItemID":5,"CategoryID":3,"ItemCode":"GI-LG-015-S40","ItemName":"1-1/2\" (40mm) G.I. Tube Light Gauge Sch. 40","BillingUnit":"Piece","NominalSize":"1-1/2\" (40 mm)","ScheduleGauge":"Light Gauge Sch. 40","EndType":"w/o Coupling","LengthM":6,"StandardWeightKg":20.1,"StockQty":55,"ReorderLevel":80,"IsActive":true},{"ItemID":6,"CategoryID":3,"ItemCode":"GI-LG-020-S40","ItemName":"2\" (50mm) G.I. Tube Light Gauge Sch. 40","BillingUnit":"Piece","NominalSize":"2\" (50 mm)","ScheduleGauge":"Light Gauge Sch. 40","EndType":"w/o Coupling","LengthM":6,"StandardWeightKg":26.8,"StockQty":198,"ReorderLevel":60,"IsActive":true},{"ItemID":7,"CategoryID":3,"ItemCode":"GI-HG-040-S40","ItemName":"4\" (100mm) G.I. Tube Heavy Gauge Sch. 40","BillingUnit":"Piece","NominalSize":"4\" (100 mm)","ScheduleGauge":"Heavy Gauge Sch. 40","EndType":"w/o Coupling","LengthM":6,"StandardWeightKg":96.4,"StockQty":80,"ReorderLevel":35,"IsActive":true},{"ItemID":8,"CategoryID":4,"ItemCode":"BI-LG-020-S40","ItemName":"2\" (50mm) B.I. Pipe Light Gauge Sch. 40","BillingUnit":"Piece","NominalSize":"2\" (50 mm)","ScheduleGauge":"Light Gauge Sch. 40","EndType":"w/o Coupling","LengthM":6,"StandardWeightKg":25.5,"StockQty":140,"ReorderLevel":65,"IsActive":true},{"ItemID":9,"CategoryID":4,"ItemCode":"BI-HG-020-S40","ItemName":"2\" (50mm) B.I. Pipe Heavy Gauge Sch. 40","BillingUnit":"Piece","NominalSize":"2\" (50 mm)","ScheduleGauge":"Heavy Gauge Sch. 40","EndType":"w/o Coupling","LengthM":6,"StandardWeightKg":32.6,"StockQty":170,"ReorderLevel":55,"IsActive":true},{"ItemID":10,"CategoryID":4,"ItemCode":"BI-HG-040-S40","ItemName":"4\" (100mm) B.I. Pipe Heavy Gauge Sch. 40","BillingUnit":"Piece","NominalSize":"4\" (100 mm)","ScheduleGauge":"Heavy Gauge Sch. 40","EndType":"w/o Coupling","LengthM":6,"StandardWeightKg":93.8,"StockQty":70,"ReorderLevel":30,"IsActive":true},{"ItemID":11,"CategoryID":5,"ItemCode":"SCR-BLK-001","ItemName":"Assorted Black Iron Pipe Offcuts & Scrap","BillingUnit":"Kg","NominalSize":"Assorted","ScheduleGauge":"Bulk / Scrap","EndType":"N/A","LengthM":null,"StandardWeightKg":null,"StockQty":2304.5,"ReorderLevel":500,"IsActive":true},{"ItemID":12,"CategoryID":5,"ItemCode":"SCR-GI-002","ItemName":"Galvanized Steel Coil Trim & Bulk Scrap","BillingUnit":"Kg","NominalSize":"Assorted","ScheduleGauge":"Bulk / Coils","EndType":"N/A","LengthM":null,"StandardWeightKg":null,"StockQty":330,"ReorderLevel":400,"IsActive":true}],"PriceList":[{"PriceID":23,"ItemID":1,"UnitPrice":1630,"EffectiveDate":"2026-11-30T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-30T19:49:48.959Z"},{"PriceID":14,"ItemID":1,"UnitPrice":1615,"EffectiveDate":"2026-11-23T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-23T19:49:48.959Z"},{"PriceID":13,"ItemID":1,"UnitPrice":1595,"EffectiveDate":"2026-11-16T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-16T19:49:48.959Z"},{"PriceID":1,"ItemID":1,"UnitPrice":1560,"EffectiveDate":"2026-07-10T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-09T19:49:48.959Z"},{"PriceID":24,"ItemID":2,"UnitPrice":4320,"EffectiveDate":"2026-11-30T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-30T19:49:48.959Z"},{"PriceID":15,"ItemID":2,"UnitPrice":4250,"EffectiveDate":"2026-11-23T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-23T19:49:48.959Z"},{"PriceID":2,"ItemID":2,"UnitPrice":4180,"EffectiveDate":"2026-07-10T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-09T19:49:48.959Z"},{"PriceID":25,"ItemID":3,"UnitPrice":1198,"EffectiveDate":"2026-11-30T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-30T19:49:48.959Z"},{"PriceID":16,"ItemID":3,"UnitPrice":1175,"EffectiveDate":"2026-11-23T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-23T19:49:48.959Z"},{"PriceID":3,"ItemID":3,"UnitPrice":1140,"EffectiveDate":"2026-07-10T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-09T19:49:48.959Z"},{"PriceID":26,"ItemID":4,"UnitPrice":3250,"EffectiveDate":"2026-11-30T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-30T19:49:48.959Z"},{"PriceID":4,"ItemID":4,"UnitPrice":3150,"EffectiveDate":"2026-07-10T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-09T19:49:48.959Z"},{"PriceID":27,"ItemID":5,"UnitPrice":1540,"EffectiveDate":"2026-11-30T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-30T19:49:48.959Z"},{"PriceID":17,"ItemID":5,"UnitPrice":1510,"EffectiveDate":"2026-11-23T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-23T19:49:48.959Z"},{"PriceID":5,"ItemID":5,"UnitPrice":1480,"EffectiveDate":"2026-07-10T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-09T19:49:48.959Z"},{"PriceID":28,"ItemID":6,"UnitPrice":2095,"EffectiveDate":"2026-11-30T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-30T19:49:48.959Z"},{"PriceID":18,"ItemID":6,"UnitPrice":2045,"EffectiveDate":"2026-11-23T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-23T19:49:48.959Z"},{"PriceID":6,"ItemID":6,"UnitPrice":1995,"EffectiveDate":"2026-07-10T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-09T19:49:48.959Z"},{"PriceID":29,"ItemID":7,"UnitPrice":6249,"EffectiveDate":"2026-11-30T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-30T19:49:48.959Z"},{"PriceID":19,"ItemID":7,"UnitPrice":6150,"EffectiveDate":"2026-11-23T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-23T19:49:48.959Z"},{"PriceID":7,"ItemID":7,"UnitPrice":6050,"EffectiveDate":"2026-07-10T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-09T19:49:48.959Z"},{"PriceID":30,"ItemID":8,"UnitPrice":1550,"EffectiveDate":"2026-11-30T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-30T19:49:48.959Z"},{"PriceID":8,"ItemID":8,"UnitPrice":1490,"EffectiveDate":"2026-07-10T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-09T19:49:48.959Z"},{"PriceID":31,"ItemID":9,"UnitPrice":1570,"EffectiveDate":"2026-11-30T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-30T19:49:48.959Z"},{"PriceID":9,"ItemID":9,"UnitPrice":1510,"EffectiveDate":"2026-07-10T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-09T19:49:48.959Z"},{"PriceID":32,"ItemID":10,"UnitPrice":4999,"EffectiveDate":"2026-11-30T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-30T19:49:48.959Z"},{"PriceID":20,"ItemID":10,"UnitPrice":4910,"EffectiveDate":"2026-11-23T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-23T19:49:48.959Z"},{"PriceID":10,"ItemID":10,"UnitPrice":4820,"EffectiveDate":"2026-07-10T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-09T19:49:48.959Z"},{"PriceID":33,"ItemID":11,"UnitPrice":48,"EffectiveDate":"2026-11-30T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-30T19:49:48.959Z"},{"PriceID":21,"ItemID":11,"UnitPrice":46,"EffectiveDate":"2026-11-23T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-23T19:49:48.959Z"},{"PriceID":11,"ItemID":11,"UnitPrice":44,"EffectiveDate":"2026-07-10T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-09T19:49:48.959Z"},{"PriceID":34,"ItemID":12,"UnitPrice":54,"EffectiveDate":"2026-11-30T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-30T19:49:48.959Z"},{"PriceID":22,"ItemID":12,"UnitPrice":52,"EffectiveDate":"2026-11-23T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-23T19:49:48.959Z"},{"PriceID":12,"ItemID":12,"UnitPrice":50,"EffectiveDate":"2026-07-10T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-09T19:49:48.959Z"}],"Customer":[{"CustomerID":1,"CustomerCode":"CUST-0001","CustomerName":"Valenzuela Metro Hardware & Steel Trading","ContactPerson":"Arnel P. Bautista","ContactNumber":"+63 917 512 4081","Email":"purchasing@valenzuelametro.ph","Address":"88 MacArthur Hwy, Karuhatan, Valenzuela City","TIN":"214-882-310-000","CreditTermDays":0,"CreditLimit":null,"IsVATExempt":false,"IsActive":true},{"CustomerID":2,"CustomerCode":"CUST-0002","CustomerName":"NorthLuzon Builders & Industrial Corp.","ContactPerson":"Engr. Ramon T. Aquino","ContactNumber":"+63 917 624 8819","Email":"procurement@northluzonbuild.ph","Address":"Lot 14 Sterling Industrial Park, Meycauayan, Bulacan","TIN":"402-119-745-000","CreditTermDays":15,"CreditLimit":1000000,"IsVATExempt":false,"IsActive":true},{"CustomerID":3,"CustomerCode":"CUST-0003","CustomerName":"Sta. Maria Steel & Hardware Supply Inc.","ContactPerson":"Teresita L. Navarro","ContactNumber":"+63 918 335 7920","Email":"ap@stamariasteelsupply.ph","Address":"Brgy. Pulong Buhangin, Sta. Maria, Bulacan","TIN":"319-554-608-000","CreditTermDays":30,"CreditLimit":null,"IsVATExempt":false,"IsActive":true},{"CustomerID":4,"CustomerCode":"CUST-0004","CustomerName":"Caloocan Infrastructure & Piping Corp.","ContactPerson":"Victorino G. Delos Reyes","ContactNumber":"+63 917 801 4456","Email":"finance@caloocanpiping.ph","Address":"421 Rizal Ave Ext, Grace Park, Caloocan City","TIN":"198-741-223-000","CreditTermDays":30,"CreditLimit":2500000,"IsVATExempt":false,"IsActive":true},{"CustomerID":5,"CustomerCode":"CUST-0005","CustomerName":"DPWH Region III — Bulacan Flood Control Project","ContactPerson":"Engr. Lourdes M. Pascual","ContactNumber":"+63 917 944 1205","Email":"procurement@dpwh-r3bulacan.gov.ph","Address":"Tikay, Malolos City, Bulacan (Gov. VAT-Exempt)","TIN":"000-708-412-000","CreditTermDays":60,"CreditLimit":null,"IsVATExempt":true,"IsActive":true},{"CustomerID":6,"CustomerCode":"CUST-0006","CustomerName":"Quezon City Prime Contractors Inc.","ContactPerson":"Engr. Eduardo S. Tan","ContactNumber":"+63 917 770 3314","Email":"billing@qcprimecontractors.ph","Address":"115 Mindanao Ave, Project 6, Quezon City","TIN":"275-409-512-000","CreditTermDays":60,"CreditLimit":3000000,"IsVATExempt":false,"IsActive":true},{"CustomerID":7,"CustomerCode":"CUST-0007","CustomerName":"Engr. Mateo C. Soriano (Individual Buyer)","ContactPerson":"Mateo C. Soriano","ContactNumber":"+63 917 402 8891","Email":"mateo.soriano@gmail.com","Address":"24 Maysan Rd, Brgy. Maysan, Valenzuela City","TIN":"451-320-118-000","CreditTermDays":0,"CreditLimit":null,"IsVATExempt":false,"IsActive":true}],"CustomerOrder":[{"OrderID":1,"OrderNo":"ORD-2026-0001","CustomerID":3,"OrderDate":"2026-10-06T00:00:00.000Z","FulfillmentType":"Delivery","Status":"Invoiced","CreatedBy":2,"ConfirmedAt":"2026-10-08T19:49:48.959Z"},{"OrderID":2,"OrderNo":"ORD-2026-0002","CustomerID":4,"OrderDate":"2026-07-20T00:00:00.000Z","FulfillmentType":"Delivery","Status":"Invoiced","CreatedBy":2,"ConfirmedAt":"2026-07-22T19:49:48.959Z"},{"OrderID":3,"OrderNo":"ORD-2026-0003","CustomerID":5,"OrderDate":"2026-07-25T00:00:00.000Z","FulfillmentType":"Delivery","Status":"Invoiced","CreatedBy":2,"ConfirmedAt":"2026-07-27T19:49:48.959Z"},{"OrderID":4,"OrderNo":"ORD-2026-0004","CustomerID":3,"OrderDate":"2026-09-22T00:00:00.000Z","FulfillmentType":"Delivery","Status":"Invoiced","CreatedBy":2,"ConfirmedAt":"2026-09-24T19:49:48.959Z"},{"OrderID":5,"OrderNo":"ORD-2026-0005","CustomerID":2,"OrderDate":"2026-11-08T00:00:00.000Z","FulfillmentType":"Pickup","Status":"Invoiced","CreatedBy":2,"ConfirmedAt":"2026-11-10T19:49:48.959Z"},{"OrderID":6,"OrderNo":"ORD-2026-0006","CustomerID":6,"OrderDate":"2026-11-20T00:00:00.000Z","FulfillmentType":"Delivery","Status":"Confirmed","CreatedBy":2,"ConfirmedAt":"2026-11-22T19:49:48.959Z"},{"OrderID":7,"OrderNo":"ORD-2026-0007","CustomerID":4,"OrderDate":"2026-12-03T00:00:00.000Z","FulfillmentType":"Delivery","Status":"Confirmed","CreatedBy":2,"ConfirmedAt":"2026-12-05T19:49:48.959Z"},{"OrderID":8,"OrderNo":"ORD-2026-0008","CustomerID":6,"OrderDate":"2026-12-04T00:00:00.000Z","FulfillmentType":"Pickup","Status":"Verified","CreatedBy":2,"ConfirmedAt":null},{"OrderID":9,"OrderNo":"ORD-2026-0009","CustomerID":2,"OrderDate":"2026-12-05T00:00:00.000Z","FulfillmentType":"Delivery","Status":"Released","CreatedBy":2,"ConfirmedAt":null},{"OrderID":10,"OrderNo":"ORD-2026-0010","CustomerID":3,"OrderDate":"2026-12-07T00:00:00.000Z","FulfillmentType":"Delivery","Status":"Pending","CreatedBy":2,"ConfirmedAt":null}],"OrderItem":[{"OrderItemID":1,"OrderID":1,"ItemID":1,"OrderedQty":100,"DiscountPct":0,"PriceID":1,"PriceSelectedBy":2},{"OrderItemID":2,"OrderID":2,"ItemID":1,"OrderedQty":60,"DiscountPct":5,"PriceID":1,"PriceSelectedBy":2},{"OrderItemID":3,"OrderID":2,"ItemID":2,"OrderedQty":30,"DiscountPct":0,"PriceID":2,"PriceSelectedBy":2},{"OrderItemID":4,"OrderID":3,"ItemID":7,"OrderedQty":40,"DiscountPct":0,"PriceID":7,"PriceSelectedBy":2},{"OrderItemID":5,"OrderID":4,"ItemID":6,"OrderedQty":60,"DiscountPct":2,"PriceID":6,"PriceSelectedBy":2},{"OrderItemID":6,"OrderID":4,"ItemID":3,"OrderedQty":50,"DiscountPct":0,"PriceID":3,"PriceSelectedBy":2},{"OrderItemID":7,"OrderID":5,"ItemID":5,"OrderedQty":65,"DiscountPct":0,"PriceID":27,"PriceSelectedBy":2},{"OrderItemID":8,"OrderID":6,"ItemID":8,"OrderedQty":80,"DiscountPct":3,"PriceID":30,"PriceSelectedBy":2},{"OrderItemID":9,"OrderID":6,"ItemID":10,"OrderedQty":40,"DiscountPct":3,"PriceID":32,"PriceSelectedBy":2},{"OrderItemID":10,"OrderID":7,"ItemID":4,"OrderedQty":35,"DiscountPct":2.5,"PriceID":26,"PriceSelectedBy":2},{"OrderItemID":11,"OrderID":8,"ItemID":11,"OrderedQty":450,"DiscountPct":0,"PriceID":33,"PriceSelectedBy":2},{"OrderItemID":12,"OrderID":9,"ItemID":6,"OrderedQty":40,"DiscountPct":0,"PriceID":28,"PriceSelectedBy":2},{"OrderItemID":13,"OrderID":10,"ItemID":1,"OrderedQty":50,"DiscountPct":3,"PriceID":23,"PriceSelectedBy":2},{"OrderItemID":14,"OrderID":10,"ItemID":9,"OrderedQty":40,"DiscountPct":0,"PriceID":31,"PriceSelectedBy":2}],"StockBatch":[{"BatchID":1,"ItemID":1,"BatchNo":"B-2026-0001","SourceType":"Produced","QuantityKg":120,"RemainingKg":0,"DateRecorded":"2026-07-10T19:49:48.959Z"},{"BatchID":2,"ItemID":1,"BatchNo":"B-2026-0002","SourceType":"Produced","QuantityKg":180,"RemainingKg":120,"DateRecorded":"2026-10-23T19:49:48.959Z"},{"BatchID":3,"ItemID":2,"BatchNo":"B-2026-0003","SourceType":"Produced","QuantityKg":80,"RemainingKg":50,"DateRecorded":"2026-07-15T19:49:48.959Z"},{"BatchID":4,"ItemID":2,"BatchNo":"B-2026-0004","SourceType":"Produced","QuantityKg":120,"RemainingKg":120,"DateRecorded":"2026-10-28T19:49:48.959Z"},{"BatchID":5,"ItemID":3,"BatchNo":"B-2026-0005","SourceType":"Produced","QuantityKg":250,"RemainingKg":200,"DateRecorded":"2026-07-20T19:49:48.959Z"},{"BatchID":6,"ItemID":4,"BatchNo":"B-2026-0006","SourceType":"Produced","QuantityKg":160,"RemainingKg":125,"DateRecorded":"2026-08-19T19:49:48.959Z"},{"BatchID":7,"ItemID":5,"BatchNo":"B-2026-0007","SourceType":"Produced","QuantityKg":120,"RemainingKg":55,"DateRecorded":"2026-08-24T19:49:48.959Z"},{"BatchID":8,"ItemID":6,"BatchNo":"B-2026-0008","SourceType":"Produced","QuantityKg":150,"RemainingKg":48,"DateRecorded":"2026-08-29T19:49:48.959Z"},{"BatchID":9,"ItemID":6,"BatchNo":"B-2026-0009","SourceType":"Produced","QuantityKg":150,"RemainingKg":150,"DateRecorded":"2026-11-07T19:49:48.959Z"},{"BatchID":10,"ItemID":7,"BatchNo":"B-2026-0010","SourceType":"Produced","QuantityKg":120,"RemainingKg":80,"DateRecorded":"2026-09-03T19:49:48.959Z"},{"BatchID":11,"ItemID":8,"BatchNo":"B-2026-0011","SourceType":"Produced","QuantityKg":220,"RemainingKg":140,"DateRecorded":"2026-09-08T19:49:48.959Z"},{"BatchID":12,"ItemID":9,"BatchNo":"B-2026-0012","SourceType":"Produced","QuantityKg":180,"RemainingKg":170,"DateRecorded":"2026-09-13T19:49:48.959Z"},{"BatchID":13,"ItemID":10,"BatchNo":"B-2026-0013","SourceType":"Produced","QuantityKg":110,"RemainingKg":70,"DateRecorded":"2026-09-18T19:49:48.959Z"},{"BatchID":14,"ItemID":11,"BatchNo":"B-2026-0014","SourceType":"Received","QuantityKg":1800,"RemainingKg":1104.5,"DateRecorded":"2026-09-23T19:49:48.959Z"},{"BatchID":15,"ItemID":1,"BatchNo":"B-2026-0015","SourceType":"Produced","QuantityKg":100,"RemainingKg":100,"DateRecorded":"2026-11-27T19:49:48.959Z"},{"BatchID":16,"ItemID":11,"BatchNo":"B-2026-0016","SourceType":"Produced","QuantityKg":1200,"RemainingKg":1200,"DateRecorded":"2026-11-12T19:49:48.959Z"},{"BatchID":17,"ItemID":12,"BatchNo":"B-2026-0017","SourceType":"Produced","QuantityKg":680,"RemainingKg":330,"DateRecorded":"2026-10-08T19:49:48.959Z"}],"InventoryMovement":[{"MovementID":1,"ItemID":1,"BatchID":1,"MovementType":"Produce","QuantityKg":120,"Reason":null,"ReferenceNo":"B-2026-0001","MovedBy":4,"MovedAt":"2026-07-10T19:49:48.959Z"},{"MovementID":2,"ItemID":1,"BatchID":2,"MovementType":"Produce","QuantityKg":180,"Reason":null,"ReferenceNo":"B-2026-0002","MovedBy":4,"MovedAt":"2026-10-23T19:49:48.959Z"},{"MovementID":3,"ItemID":2,"BatchID":3,"MovementType":"Produce","QuantityKg":80,"Reason":null,"ReferenceNo":"B-2026-0003","MovedBy":4,"MovedAt":"2026-07-15T19:49:48.959Z"},{"MovementID":4,"ItemID":2,"BatchID":4,"MovementType":"Produce","QuantityKg":120,"Reason":null,"ReferenceNo":"B-2026-0004","MovedBy":4,"MovedAt":"2026-10-28T19:49:48.959Z"},{"MovementID":5,"ItemID":3,"BatchID":5,"MovementType":"Produce","QuantityKg":250,"Reason":null,"ReferenceNo":"B-2026-0005","MovedBy":4,"MovedAt":"2026-07-20T19:49:48.959Z"},{"MovementID":6,"ItemID":4,"BatchID":6,"MovementType":"Produce","QuantityKg":160,"Reason":null,"ReferenceNo":"B-2026-0006","MovedBy":4,"MovedAt":"2026-08-19T19:49:48.959Z"},{"MovementID":7,"ItemID":5,"BatchID":7,"MovementType":"Produce","QuantityKg":120,"Reason":null,"ReferenceNo":"B-2026-0007","MovedBy":4,"MovedAt":"2026-08-24T19:49:48.959Z"},{"MovementID":8,"ItemID":6,"BatchID":8,"MovementType":"Produce","QuantityKg":150,"Reason":null,"ReferenceNo":"B-2026-0008","MovedBy":4,"MovedAt":"2026-08-29T19:49:48.959Z"},{"MovementID":9,"ItemID":6,"BatchID":9,"MovementType":"Produce","QuantityKg":150,"Reason":null,"ReferenceNo":"B-2026-0009","MovedBy":4,"MovedAt":"2026-11-07T19:49:48.959Z"},{"MovementID":10,"ItemID":7,"BatchID":10,"MovementType":"Produce","QuantityKg":120,"Reason":null,"ReferenceNo":"B-2026-0010","MovedBy":4,"MovedAt":"2026-09-03T19:49:48.959Z"},{"MovementID":11,"ItemID":8,"BatchID":11,"MovementType":"Produce","QuantityKg":220,"Reason":null,"ReferenceNo":"B-2026-0011","MovedBy":4,"MovedAt":"2026-09-08T19:49:48.959Z"},{"MovementID":12,"ItemID":9,"BatchID":12,"MovementType":"Produce","QuantityKg":180,"Reason":null,"ReferenceNo":"B-2026-0012","MovedBy":4,"MovedAt":"2026-09-13T19:49:48.959Z"},{"MovementID":13,"ItemID":10,"BatchID":13,"MovementType":"Produce","QuantityKg":110,"Reason":null,"ReferenceNo":"B-2026-0013","MovedBy":4,"MovedAt":"2026-09-18T19:49:48.959Z"},{"MovementID":14,"ItemID":11,"BatchID":14,"MovementType":"Receive","QuantityKg":1800,"Reason":null,"ReferenceNo":"B-2026-0014","MovedBy":4,"MovedAt":"2026-09-23T19:49:48.959Z"},{"MovementID":15,"ItemID":1,"BatchID":15,"MovementType":"Produce","QuantityKg":100,"Reason":null,"ReferenceNo":"B-2026-0015","MovedBy":4,"MovedAt":"2026-11-27T19:49:48.959Z"},{"MovementID":16,"ItemID":11,"BatchID":16,"MovementType":"Produce","QuantityKg":1200,"Reason":null,"ReferenceNo":"B-2026-0016","MovedBy":4,"MovedAt":"2026-11-12T19:49:48.959Z"},{"MovementID":17,"ItemID":12,"BatchID":17,"MovementType":"Produce","QuantityKg":680,"Reason":null,"ReferenceNo":"B-2026-0017","MovedBy":4,"MovedAt":"2026-10-08T19:49:48.959Z"},{"MovementID":18,"ItemID":11,"BatchID":14,"MovementType":"Adjust","QuantityKg":-45.5,"Reason":"Physical cycle count reconciliation - scrap yard weighbridge variance","ReferenceNo":"ADJ-2026-0001","MovedBy":4,"MovedAt":"2026-11-17T19:49:48.959Z"},{"MovementID":19,"ItemID":1,"BatchID":1,"MovementType":"Release","QuantityKg":-100,"Reason":null,"ReferenceNo":"DR-2026-0001","MovedBy":4,"MovedAt":"2026-12-07T19:49:49.069Z"},{"MovementID":20,"ItemID":1,"BatchID":1,"MovementType":"Release","QuantityKg":-20,"Reason":null,"ReferenceNo":"DR-2026-0002","MovedBy":4,"MovedAt":"2026-12-07T19:49:49.074Z"},{"MovementID":21,"ItemID":1,"BatchID":2,"MovementType":"Release","QuantityKg":-40,"Reason":null,"ReferenceNo":"DR-2026-0002","MovedBy":4,"MovedAt":"2026-12-07T19:49:49.074Z"},{"MovementID":22,"ItemID":2,"BatchID":3,"MovementType":"Release","QuantityKg":-30,"Reason":null,"ReferenceNo":"DR-2026-0002","MovedBy":4,"MovedAt":"2026-12-07T19:49:49.075Z"},{"MovementID":23,"ItemID":7,"BatchID":10,"MovementType":"Release","QuantityKg":-40,"Reason":null,"ReferenceNo":"DR-2026-0003","MovedBy":4,"MovedAt":"2026-12-07T19:49:49.077Z"},{"MovementID":24,"ItemID":6,"BatchID":8,"MovementType":"Release","QuantityKg":-60,"Reason":null,"ReferenceNo":"DR-2026-0004","MovedBy":4,"MovedAt":"2026-12-07T19:49:49.079Z"},{"MovementID":25,"ItemID":3,"BatchID":5,"MovementType":"Release","QuantityKg":-50,"Reason":null,"ReferenceNo":"DR-2026-0004","MovedBy":4,"MovedAt":"2026-12-07T19:49:49.081Z"},{"MovementID":26,"ItemID":5,"BatchID":7,"MovementType":"Release","QuantityKg":-65,"Reason":null,"ReferenceNo":"DR-2026-0005","MovedBy":4,"MovedAt":"2026-12-07T19:49:49.083Z"},{"MovementID":27,"ItemID":8,"BatchID":11,"MovementType":"Release","QuantityKg":-50,"Reason":null,"ReferenceNo":"DR-2026-0006A","MovedBy":4,"MovedAt":"2026-12-07T19:49:49.086Z"},{"MovementID":28,"ItemID":10,"BatchID":13,"MovementType":"Release","QuantityKg":-20,"Reason":null,"ReferenceNo":"DR-2026-0006A","MovedBy":4,"MovedAt":"2026-12-07T19:49:49.104Z"},{"MovementID":29,"ItemID":8,"BatchID":11,"MovementType":"Release","QuantityKg":-30,"Reason":null,"ReferenceNo":"DR-2026-0006B","MovedBy":4,"MovedAt":"2026-12-07T19:49:49.105Z"},{"MovementID":30,"ItemID":10,"BatchID":13,"MovementType":"Release","QuantityKg":-20,"Reason":null,"ReferenceNo":"DR-2026-0006B","MovedBy":4,"MovedAt":"2026-12-07T19:49:49.107Z"},{"MovementID":31,"ItemID":4,"BatchID":6,"MovementType":"Release","QuantityKg":-35,"Reason":null,"ReferenceNo":"DR-2026-0007","MovedBy":4,"MovedAt":"2026-12-07T19:49:49.109Z"},{"MovementID":32,"ItemID":11,"BatchID":14,"MovementType":"Release","QuantityKg":-450,"Reason":null,"ReferenceNo":"DR-2026-0008","MovedBy":4,"MovedAt":"2026-12-07T19:49:49.111Z"},{"MovementID":33,"ItemID":6,"BatchID":8,"MovementType":"Release","QuantityKg":-42,"Reason":null,"ReferenceNo":"DR-2026-0009","MovedBy":4,"MovedAt":"2026-12-07T19:49:49.113Z"},{"MovementID":34,"ItemID":9,"BatchID":12,"MovementType":"Sale","QuantityKg":-10,"Reason":null,"ReferenceNo":"POS-2026-0001","MovedBy":2,"MovedAt":"2026-12-07T19:49:49.117Z"},{"MovementID":35,"ItemID":12,"BatchID":17,"MovementType":"Sale","QuantityKg":-350,"Reason":null,"ReferenceNo":"POS-2026-0002","MovedBy":2,"MovedAt":"2026-12-07T19:49:49.119Z"},{"MovementID":36,"ItemID":1,"BatchID":2,"MovementType":"Sale","QuantityKg":-20,"Reason":null,"ReferenceNo":"POS-2026-0003","MovedBy":2,"MovedAt":"2026-12-07T19:49:49.164Z"},{"MovementID":37,"ItemID":11,"BatchID":14,"MovementType":"Sale","QuantityKg":-200,"Reason":null,"ReferenceNo":"POS-2026-0003","MovedBy":2,"MovedAt":"2026-12-07T19:49:49.167Z"}],"WarehouseRelease":[{"ReleaseID":1,"OrderID":1,"ReleaseDate":"2026-10-07T19:49:48.959Z","DeliveryReceiptNo":"DR-2026-0001","ReleasedBy":4},{"ReleaseID":2,"OrderID":2,"ReleaseDate":"2026-07-21T19:49:48.959Z","DeliveryReceiptNo":"DR-2026-0002","ReleasedBy":4},{"ReleaseID":3,"OrderID":3,"ReleaseDate":"2026-07-26T19:49:48.959Z","DeliveryReceiptNo":"DR-2026-0003","ReleasedBy":4},{"ReleaseID":4,"OrderID":4,"ReleaseDate":"2026-09-23T19:49:48.959Z","DeliveryReceiptNo":"DR-2026-0004","ReleasedBy":4},{"ReleaseID":5,"OrderID":5,"ReleaseDate":"2026-11-09T19:49:48.959Z","DeliveryReceiptNo":"DR-2026-0005","ReleasedBy":4},{"ReleaseID":6,"OrderID":6,"ReleaseDate":"2026-11-21T19:49:48.959Z","DeliveryReceiptNo":"DR-2026-0006A","ReleasedBy":4},{"ReleaseID":7,"OrderID":6,"ReleaseDate":"2026-12-04T19:49:48.959Z","DeliveryReceiptNo":"DR-2026-0006B","ReleasedBy":4},{"ReleaseID":8,"OrderID":7,"ReleaseDate":"2026-12-04T19:49:48.959Z","DeliveryReceiptNo":"DR-2026-0007","ReleasedBy":4},{"ReleaseID":9,"OrderID":8,"ReleaseDate":"2026-12-05T19:49:48.959Z","DeliveryReceiptNo":"DR-2026-0008","ReleasedBy":4},{"ReleaseID":10,"OrderID":9,"ReleaseDate":"2026-12-06T19:49:48.959Z","DeliveryReceiptNo":"DR-2026-0009","ReleasedBy":4}],"ReleaseItem":[{"ReleaseItemID":1,"ReleaseID":1,"OrderItemID":1,"BatchID":1,"ReportedKg":100,"DeliveryReceiptKg":100,"VerifiedKg":100,"IsFlagged":false},{"ReleaseItemID":2,"ReleaseID":2,"OrderItemID":2,"BatchID":1,"ReportedKg":60,"DeliveryReceiptKg":60,"VerifiedKg":60,"IsFlagged":false},{"ReleaseItemID":3,"ReleaseID":2,"OrderItemID":3,"BatchID":3,"ReportedKg":30,"DeliveryReceiptKg":30,"VerifiedKg":30,"IsFlagged":false},{"ReleaseItemID":4,"ReleaseID":3,"OrderItemID":4,"BatchID":10,"ReportedKg":40,"DeliveryReceiptKg":40,"VerifiedKg":40,"IsFlagged":false},{"ReleaseItemID":5,"ReleaseID":4,"OrderItemID":5,"BatchID":8,"ReportedKg":60,"DeliveryReceiptKg":60,"VerifiedKg":60,"IsFlagged":false},{"ReleaseItemID":6,"ReleaseID":4,"OrderItemID":6,"BatchID":5,"ReportedKg":50,"DeliveryReceiptKg":50,"VerifiedKg":50,"IsFlagged":false},{"ReleaseItemID":7,"ReleaseID":5,"OrderItemID":7,"BatchID":7,"ReportedKg":65,"DeliveryReceiptKg":65,"VerifiedKg":65,"IsFlagged":false},{"ReleaseItemID":8,"ReleaseID":6,"OrderItemID":8,"BatchID":11,"ReportedKg":50,"DeliveryReceiptKg":50,"VerifiedKg":50,"IsFlagged":false},{"ReleaseItemID":9,"ReleaseID":6,"OrderItemID":9,"BatchID":13,"ReportedKg":20,"DeliveryReceiptKg":20,"VerifiedKg":20,"IsFlagged":false},{"ReleaseItemID":10,"ReleaseID":7,"OrderItemID":8,"BatchID":11,"ReportedKg":30,"DeliveryReceiptKg":30,"VerifiedKg":30,"IsFlagged":false},{"ReleaseItemID":11,"ReleaseID":7,"OrderItemID":9,"BatchID":13,"ReportedKg":20,"DeliveryReceiptKg":20,"VerifiedKg":20,"IsFlagged":false},{"ReleaseItemID":12,"ReleaseID":8,"OrderItemID":10,"BatchID":6,"ReportedKg":35,"DeliveryReceiptKg":35,"VerifiedKg":35,"IsFlagged":false},{"ReleaseItemID":13,"ReleaseID":9,"OrderItemID":11,"BatchID":14,"ReportedKg":450,"DeliveryReceiptKg":450,"VerifiedKg":450,"IsFlagged":false},{"ReleaseItemID":14,"ReleaseID":10,"OrderItemID":12,"BatchID":8,"ReportedKg":42,"DeliveryReceiptKg":40,"VerifiedKg":null,"IsFlagged":true}],"Sale":[{"SaleID":1,"ReceiptNo":"POS-2026-0001","CustomerID":7,"SaleDate":"2026-11-29T19:49:48.959Z","PaymentMethod":"Cash","PaymentReference":null,"Subtotal":14017.86,"VATRate":12,"VATAmount":1682.14,"TotalAmount":15700,"WithholdingTax":0,"AmountTendered":16000,"ChangeAmount":300,"ProcessedBy":2},{"SaleID":2,"ReceiptNo":"POS-2026-0002","CustomerID":1,"SaleDate":"2026-12-01T19:49:48.959Z","PaymentMethod":"GCash/Maya","PaymentReference":"GCASH-2026-883412","Subtotal":16875,"VATRate":12,"VATAmount":2025,"TotalAmount":18900,"WithholdingTax":0,"AmountTendered":18900,"ChangeAmount":0,"ProcessedBy":2},{"SaleID":3,"ReceiptNo":"POS-2026-0003","CustomerID":2,"SaleDate":"2026-12-02T19:49:48.959Z","PaymentMethod":"Credit","PaymentReference":"CR-AUTH-2026-03","Subtotal":37678.57,"VATRate":12,"VATAmount":4521.43,"TotalAmount":42200,"WithholdingTax":376.79,"AmountTendered":null,"ChangeAmount":null,"ProcessedBy":2}],"SaleItem":[{"SaleItemID":1,"SaleID":1,"ItemID":9,"BatchID":12,"PriceID":31,"WeightKg":10,"UnitPrice":1570,"LineTotal":15700},{"SaleItemID":2,"SaleID":2,"ItemID":12,"BatchID":17,"PriceID":34,"WeightKg":350,"UnitPrice":54,"LineTotal":18900},{"SaleItemID":3,"SaleID":3,"ItemID":1,"BatchID":2,"PriceID":23,"WeightKg":20,"UnitPrice":1630,"LineTotal":32600},{"SaleItemID":4,"SaleID":3,"ItemID":11,"BatchID":14,"PriceID":33,"WeightKg":200,"UnitPrice":48,"LineTotal":9600}],"Invoice":[{"InvoiceID":1,"InvoiceNo":"INV-2026-0001","CustomerID":3,"OrderID":1,"ReleaseID":1,"SaleID":null,"DRDate":"2026-10-07T00:00:00.000Z","InvoiceDate":"2026-10-08T00:00:00.000Z","DueDate":"2026-11-06T00:00:00.000Z","Subtotal":139285.71,"ChargesTotal":0,"VATRate":12,"VATAmount":16714.29,"TotalAmount":156000,"WithholdingTax":1392.86,"IssuedBy":2},{"InvoiceID":2,"InvoiceNo":"INV-2026-0002","CustomerID":4,"OrderID":2,"ReleaseID":2,"SaleID":null,"DRDate":"2026-07-21T00:00:00.000Z","InvoiceDate":"2026-07-22T00:00:00.000Z","DueDate":"2026-08-20T00:00:00.000Z","Subtotal":193589.29,"ChargesTotal":2500,"VATRate":12,"VATAmount":23230.71,"TotalAmount":216820,"WithholdingTax":0,"IssuedBy":2},{"InvoiceID":3,"InvoiceNo":"INV-2026-0003","CustomerID":5,"OrderID":3,"ReleaseID":3,"SaleID":null,"DRDate":"2026-07-26T00:00:00.000Z","InvoiceDate":"2026-07-27T00:00:00.000Z","DueDate":"2026-09-24T00:00:00.000Z","Subtotal":242000,"ChargesTotal":0,"VATRate":0,"VATAmount":0,"TotalAmount":242000,"WithholdingTax":2420,"IssuedBy":2},{"InvoiceID":4,"InvoiceNo":"INV-2026-0004","CustomerID":3,"OrderID":4,"ReleaseID":4,"SaleID":null,"DRDate":"2026-09-23T00:00:00.000Z","InvoiceDate":"2026-09-24T00:00:00.000Z","DueDate":"2026-10-23T00:00:00.000Z","Subtotal":155630.36,"ChargesTotal":0,"VATRate":12,"VATAmount":18675.64,"TotalAmount":174306,"WithholdingTax":0,"IssuedBy":2},{"InvoiceID":5,"InvoiceNo":"INV-2026-0005","CustomerID":2,"OrderID":5,"ReleaseID":5,"SaleID":null,"DRDate":"2026-11-09T00:00:00.000Z","InvoiceDate":"2026-11-10T00:00:00.000Z","DueDate":"2026-11-24T00:00:00.000Z","Subtotal":90982.14,"ChargesTotal":1800,"VATRate":12,"VATAmount":10917.86,"TotalAmount":101900,"WithholdingTax":0,"IssuedBy":2},{"InvoiceID":6,"InvoiceNo":"INV-2026-0006","CustomerID":6,"OrderID":6,"ReleaseID":6,"SaleID":null,"DRDate":"2026-11-21T00:00:00.000Z","InvoiceDate":"2026-11-22T00:00:00.000Z","DueDate":"2027-01-20T00:00:00.000Z","Subtotal":153710.36,"ChargesTotal":0,"VATRate":12,"VATAmount":18445.24,"TotalAmount":172155.6,"WithholdingTax":1537.1,"IssuedBy":2},{"InvoiceID":7,"InvoiceNo":"INV-2026-0007","CustomerID":2,"OrderID":null,"ReleaseID":null,"SaleID":3,"DRDate":null,"InvoiceDate":"2026-12-02T00:00:00.000Z","DueDate":"2026-12-17T00:00:00.000Z","Subtotal":37678.57,"ChargesTotal":0,"VATRate":12,"VATAmount":4521.43,"TotalAmount":42200,"WithholdingTax":376.79,"IssuedBy":2}],"InvoiceLine":[{"InvoiceLineID":1,"InvoiceID":1,"ItemID":1,"ReleaseItemID":1,"PriceID":1,"Quantity":100,"UnitPrice":1560,"LineTotal":156000},{"InvoiceLineID":2,"InvoiceID":2,"ItemID":1,"ReleaseItemID":2,"PriceID":1,"Quantity":60,"UnitPrice":1482,"LineTotal":88920},{"InvoiceLineID":3,"InvoiceID":2,"ItemID":2,"ReleaseItemID":3,"PriceID":2,"Quantity":30,"UnitPrice":4180,"LineTotal":125400},{"InvoiceLineID":4,"InvoiceID":3,"ItemID":7,"ReleaseItemID":4,"PriceID":7,"Quantity":40,"UnitPrice":6050,"LineTotal":242000},{"InvoiceLineID":5,"InvoiceID":4,"ItemID":6,"ReleaseItemID":5,"PriceID":6,"Quantity":60,"UnitPrice":1955.1,"LineTotal":117306},{"InvoiceLineID":6,"InvoiceID":4,"ItemID":3,"ReleaseItemID":6,"PriceID":3,"Quantity":50,"UnitPrice":1140,"LineTotal":57000},{"InvoiceLineID":7,"InvoiceID":5,"ItemID":5,"ReleaseItemID":7,"PriceID":27,"Quantity":65,"UnitPrice":1540,"LineTotal":100100},{"InvoiceLineID":8,"InvoiceID":6,"ItemID":8,"ReleaseItemID":8,"PriceID":30,"Quantity":50,"UnitPrice":1503.5,"LineTotal":75175},{"InvoiceLineID":9,"InvoiceID":6,"ItemID":10,"ReleaseItemID":9,"PriceID":32,"Quantity":20,"UnitPrice":4849.03,"LineTotal":96980.6},{"InvoiceLineID":10,"InvoiceID":7,"ItemID":1,"ReleaseItemID":null,"PriceID":23,"Quantity":20,"UnitPrice":1630,"LineTotal":32600},{"InvoiceLineID":11,"InvoiceID":7,"ItemID":11,"ReleaseItemID":null,"PriceID":33,"Quantity":200,"UnitPrice":48,"LineTotal":9600}],"InvoiceCharge":[{"ChargeID":1,"InvoiceID":2,"ChargeType":"Handling","Description":"Overhead crane loading and steel bundle strapping","Amount":2500},{"ChargeID":2,"InvoiceID":5,"ChargeType":"Service","Description":"Custom pipe end threading and beveling","Amount":1800}],"Payment":[{"PaymentID":1,"InvoiceID":1,"PaymentDate":"2026-11-02T00:00:00.000Z","AmountReceived":154607.14,"WithholdingTax":0,"PaymentMethod":"Bank Transfer","ReferenceNo":"BDO-TR-88412 / BIR2307-0411","RecordedBy":3},{"PaymentID":2,"InvoiceID":2,"PaymentDate":"2026-08-29T00:00:00.000Z","AmountReceived":65000,"WithholdingTax":0,"PaymentMethod":"Dated Check","ReferenceNo":"MBTC-DCHK-44102","RecordedBy":3},{"PaymentID":3,"InvoiceID":3,"PaymentDate":"2026-09-18T00:00:00.000Z","AmountReceived":100000,"WithholdingTax":0,"PaymentMethod":"PDC","ReferenceNo":"LBP-PDC-77219","RecordedBy":3},{"PaymentID":4,"InvoiceID":4,"PaymentDate":"2026-10-18T00:00:00.000Z","AmountReceived":40000,"WithholdingTax":0,"PaymentMethod":"GCash/Maya","ReferenceNo":"MAYA-REF-902341","RecordedBy":3},{"PaymentID":5,"InvoiceID":5,"PaymentDate":"2026-11-19T00:00:00.000Z","AmountReceived":25000,"WithholdingTax":0,"PaymentMethod":"Cash","ReferenceNo":"OR-CASH-2026-0118","RecordedBy":3},{"PaymentID":6,"InvoiceID":6,"PaymentDate":"2026-12-02T00:00:00.000Z","AmountReceived":80000,"WithholdingTax":0,"PaymentMethod":"Other","ReferenceNo":"BPI-MC-99301 / BIR2307-0589","RecordedBy":3}],"BillingDispute":[{"DisputeID":1,"InvoiceID":3,"DisputeType":"Quantity","Description":"DPWH site engineer rejected 2 pcs of 4\" Heavy Gauge G.I. Tube due to transit galvanizing scrape (2 pcs x PHP 6,050.00 = PHP 12,100.00 verified on return slip).","Status":"Resolved","DateFiled":"2026-08-09T00:00:00.000Z","DateResolved":"2026-08-14T00:00:00.000Z","RecordedBy":2},{"DisputeID":2,"InvoiceID":4,"DisputeType":"Price","Description":"Customer requests 4% negotiated dealer discount instead of applied 2% discount on GI-LG-020-S40; logged by Billing Clerk and awaiting Accounting / Management review.","Status":"Open","DateFiled":"2026-11-17T00:00:00.000Z","DateResolved":null,"RecordedBy":2}],"AdjustmentMemo":[{"MemoID":1,"MemoNo":"CM-2026-0001","InvoiceID":3,"DisputeID":1,"MemoType":"Credit","Amount":12100,"Reason":"Approved Accounting credit for 2 pcs rejected 4\" G.I. Heavy Gauge Tube on INV-2026-0003 (DPWH VAT-Exempt).","IssueDate":"2026-08-14T00:00:00.000Z","IssuedBy":3},{"MemoID":2,"MemoNo":"DM-2026-0001","InvoiceID":5,"DisputeID":null,"MemoType":"Debit","Amount":1500,"Reason":"Additional overtime crane staging fee requested during customer yard pickup.","IssueDate":"2026-11-15T00:00:00.000Z","IssuedBy":3}],"Notification":[{"NotificationID":2,"RoleID":2,"NotificationType":"WeightMismatch","ItemID":6,"ReleaseID":10,"Message":"Quantity mismatch flagged on DR-2026-0009 (ORD-2026-0009): Reported 42 pcs vs Delivery Receipt 40 pcs (-2 pcs variance) for GI-LG-020-S40.","IsRead":false,"CreatedAt":"2026-12-07T01:49:48.959Z"},{"NotificationID":4,"RoleID":3,"NotificationType":"OverdueInvoice","ItemID":null,"ReleaseID":null,"Message":"Overdue receivables alert: INV-2026-0002 (Caloocan Infrastructure & Piping Corp.) has PHP 151,820.00 past due by more than 90 days.","IsRead":false,"CreatedAt":"2026-12-07T13:49:48.959Z"},{"NotificationID":3,"RoleID":4,"NotificationType":"LowStock","ItemID":12,"ReleaseID":null,"Message":"Low stock alert: SCR-GI-002 (Galvanized Steel Coil Trim & Bulk Scrap) is at 330.000 kg (reorder level: 400.000 kg).","IsRead":false,"CreatedAt":"2026-12-07T19:49:49.119Z"},{"NotificationID":1,"RoleID":4,"NotificationType":"LowStock","ItemID":5,"ReleaseID":null,"Message":"Low stock alert: GI-LG-015-S40 (1-1/2\" (40mm) G.I. Tube Light Gauge Sch. 40) is at 55 pcs (reorder level: 80 pcs).","IsRead":false,"CreatedAt":"2026-12-07T19:49:49.083Z"}],"AuditLog":[{"AuditID":1,"UserID":1,"TableName":"PriceList","RecordID":23,"ActionType":"Insert","OldValue":null,"NewValue":"{\"ItemCode\":\"GFT-020-S20\",\"UnitPrice\":1630.00,\"BillingUnit\":\"Piece\",\"VATInclusive\":true}","ChangedAt":"2026-11-30T19:49:48.959Z"},{"AuditID":2,"UserID":4,"TableName":"InventoryMovement","RecordID":18,"ActionType":"Insert","OldValue":null,"NewValue":"{\"MovementType\":\"Adjust\",\"BatchNo\":\"B-2026-0014\",\"QuantityKg\":-45.500,\"BillingUnit\":\"Kg\",\"Reason\":\"Physical cycle count reconciliation - scrap yard weighbridge variance\"}","ChangedAt":"2026-11-17T19:49:48.959Z"},{"AuditID":3,"UserID":2,"TableName":"CustomerOrder","RecordID":6,"ActionType":"Update","OldValue":"{\"Status\":\"Verified\"}","NewValue":"{\"Status\":\"Confirmed\",\"PartialDRs\":[\"DR-2026-0006A\",\"DR-2026-0006B\"]}","ChangedAt":"2026-11-22T19:49:48.959Z"},{"AuditID":4,"UserID":3,"TableName":"AdjustmentMemo","RecordID":1,"ActionType":"Insert","OldValue":null,"NewValue":"{\"MemoNo\":\"CM-2026-0001\",\"MemoType\":\"Credit\",\"Amount\":12100.00,\"ApprovedByRole\":\"Accounting Staff\"}","ChangedAt":"2026-08-14T19:49:48.959Z"}],"AIQueryLog":[{"QueryID":1,"UserID":1,"QuestionText":"Show all overdue invoices grouped by aging bucket and total remaining balance.","GeneratedSQL":"SELECT AgingBucket, COUNT(*) AS InvoiceCount, SUM(RemainingBalance) AS TotalBalance FROM dbo.vw_ReceivablesAging WHERE DaysOverdue > 0 GROUP BY AgingBucket ORDER BY TotalBalance DESC;","WasExecuted":true,"ResultRowCount":4,"AskedAt":"2026-12-07T14:49:48.959Z"},{"QueryID":2,"UserID":4,"QuestionText":"Which steel pipes or scrap items are currently at or below their reorder level?","GeneratedSQL":"SELECT ItemCode, ItemName, BillingUnit, StockQty, ReorderLevel, OldestActiveBatchNo FROM dbo.vw_AI_Warehouse WHERE IsLowStock = 1 ORDER BY StockQty ASC;","WasExecuted":true,"ResultRowCount":2,"AskedAt":"2026-12-07T16:49:48.959Z"},{"QueryID":3,"UserID":3,"QuestionText":"List customers with open billing disputes and their current remaining balances.","GeneratedSQL":"SELECT CustomerName, InvoiceNo, RemainingBalance, DaysOverdue, OpenDisputeCount FROM dbo.vw_AI_Accounting WHERE OpenDisputeCount > 0 ORDER BY DaysOverdue DESC;","WasExecuted":true,"ResultRowCount":1,"AskedAt":"2026-12-07T18:49:48.959Z"},{"QueryID":4,"UserID":4,"QuestionText":"Show me total invoice revenue and payment collections by customer.","GeneratedSQL":null,"WasExecuted":false,"ResultRowCount":null,"AskedAt":"2026-12-07T19:19:48.959Z"}]};

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function round2(n) {
    return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
  }

  function round3(n) {
    return Math.round((Number(n || 0) + Number.EPSILON) * 1000) / 1000;
  }

  function unitLabel(billingUnit) {
    return billingUnit === 'Piece' ? 'pcs' : 'kg';
  }

  function parseBool(val, defaultVal) {
    if (val === undefined || val === null || val === '') return Boolean(defaultVal);
    if (typeof val === 'boolean') return val;
    if (typeof val === 'number') return val !== 0;
    const s = String(val).trim().toLowerCase();
    if (['1', 'true', 'yes', 'y', 'exempt'].includes(s)) return true;
    if (['0', 'false', 'no', 'n'].includes(s)) return false;
    return Boolean(defaultVal);
  }

  function cleanStr(val, maxLen) {
    if (val === undefined || val === null) return null;
    const s = String(val).trim();
    if (!s) return null;
    return maxLen ? s.slice(0, maxLen) : s;
  }

  function computeVatInclusive(grossAmount, isVatExempt) {
    const gross = round2(grossAmount);
    if (isVatExempt) {
      return { vatRate: 0.0, subtotal: gross, vatAmount: 0.0, totalAmount: gross };
    }
    const subtotal = round2(gross / 1.12);
    const vatAmount = round2(gross - subtotal);
    return { vatRate: 12.0, subtotal, vatAmount, totalAmount: gross };
  }

  function todayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function toIsoDate(val) {
    if (!val) return '';
    if (val instanceof Date) return val.toISOString().slice(0, 10);
    return String(val).slice(0, 10);
  }

  function formatShortDate(dateVal) {
    if (!dateVal) return '';
    const str = toIsoDate(dateVal);
    const parts = str.split('-').map(Number);
    if (parts.length !== 3) return str;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return (months[parts[1] - 1] || '') + ' ' + parts[2];
  }

  function addDaysIso(isoDate, days) {
    const base = String(isoDate || todayIso()).slice(0, 10);
    const parts = base.split('-').map(Number);
    const d = new Date(parts[0], parts[1] - 1, parts[2] + Number(days || 0));
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function daysBetween(olderIso, newerIso) {
    const a = String(olderIso || '').slice(0, 10).split('-').map(Number);
    const b = String(newerIso || '').slice(0, 10).split('-').map(Number);
    if (a.length !== 3 || b.length !== 3) return 0;
    const da = Date.UTC(a[0], a[1] - 1, a[2]);
    const db = Date.UTC(b[0], b[1] - 1, b[2]);
    return Math.floor((db - da) / 86400000);
  }

  function pick(obj, ...keys) {
    for (const k of keys) {
      if (obj && obj[k] !== undefined) return obj[k];
    }
    return undefined;
  }

  function nextId(arr, key) {
    return arr.reduce((mx, r) => Math.max(mx, Number(r[key] || 0)), 0) + 1;
  }

  function nextSeqCode(arr, field, prefix) {
    let maxSeq = 0;
    for (const r of arr) {
      const val = String(r[field] || '');
      if (val.startsWith(prefix)) {
        const n = parseInt(val.slice(prefix.length), 10);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    }
    return prefix + String(maxSeq + 1).padStart(4, '0');
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          parsed &&
          parsed.Role &&
          Array.isArray(parsed.SteelItem) &&
          parsed.SteelItem.length > 0 &&
          parsed.SteelItem[0].BillingUnit !== undefined &&
          parsed.Invoice
        ) {
          return parsed;
        }
      }
    } catch (_) {}
    const fresh = clone(SEED_DATA);
    fresh._passwords = clone(SEED_PASSWORDS);
    saveState(fresh);
    return fresh;
  }

  function saveState(st) {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(st));
    } catch (_) {}
  }

  function loadSessions() {
    try {
      return JSON.parse(localStorage.getItem(SESSION_KEY) || '{}') || {};
    } catch (_) {
      return {};
    }
  }

  function saveSessions(map) {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(map));
    } catch (_) {}
  }

  function resp(status, data) {
    return { status, data };
  }

  function parseUrl(rawUrl) {
    const clean = String(rawUrl || '');
    const qIdx = clean.indexOf('?');
    const path = (qIdx >= 0 ? clean.slice(0, qIdx) : clean).replace(/\/+$/, '') || '/';
    const query = {};
    if (qIdx >= 0) {
      const sp = new URLSearchParams(clean.slice(qIdx + 1));
      sp.forEach((v, k) => { query[k] = v; });
    }
    return { path, query };
  }

  /* ---------- Virtual SQL Views & Helpers (Client-Validated v2) ---------- */
  function getRoleName(st, roleId) {
    const r = st.Role.find((x) => Number(x.RoleID) === Number(roleId));
    return r ? r.RoleName : '';
  }

  function getUserName(st, userId) {
    const u = st.UserAccount.find((x) => Number(x.UserID) === Number(userId));
    return u ? u.FullName : '';
  }

  function getActivePriceForDate(st, itemId, asOfIso) {
    const d = String(asOfIso || todayIso()).slice(0, 10);
    const list = st.PriceList
      .filter((p) => Number(p.ItemID) === Number(itemId) && toIsoDate(p.EffectiveDate) <= d)
      .sort((a, b) => {
        const dc = toIsoDate(b.EffectiveDate).localeCompare(toIsoDate(a.EffectiveDate));
        if (dc !== 0) return dc;
        const cc = String(b.CreatedAt || '').localeCompare(String(a.CreatedAt || ''));
        return cc !== 0 ? cc : Number(b.PriceID) - Number(a.PriceID);
      });
    return list[0] || null;
  }

  function getCurrentPriceList(st) {
    const today = todayIso();
    return st.SteelItem
      .filter((s) => s.IsActive)
      .map((s) => {
        const cat = st.ItemCategory.find((c) => c.CategoryID === s.CategoryID);
        const cur = getActivePriceForDate(st, s.ItemID, today);
        const fut = st.PriceList
          .filter((p) => p.ItemID === s.ItemID && toIsoDate(p.EffectiveDate) > today)
          .sort((a, b) => toIsoDate(a.EffectiveDate).localeCompare(toIsoDate(b.EffectiveDate)) || b.PriceID - a.PriceID)[0] || null;
        return {
          ItemID: s.ItemID,
          ItemCode: s.ItemCode,
          ItemName: s.ItemName,
          CategoryID: s.CategoryID,
          CategoryName: cat ? cat.CategoryName : '',
          BillingUnit: s.BillingUnit,
          NominalSize: s.NominalSize,
          ScheduleGauge: s.ScheduleGauge,
          EndType: s.EndType,
          LengthM: s.LengthM,
          StandardWeightKg: s.StandardWeightKg,
          StockQty: Number(s.StockQty),
          ReorderLevel: Number(s.ReorderLevel),
          IsLowStock: Number(s.StockQty) <= Number(s.ReorderLevel),
          PriceID: cur ? cur.PriceID : null,
          UnitPrice: cur ? Number(cur.UnitPrice) : 0,
          EffectiveDate: cur ? cur.EffectiveDate : null,
          ApprovedBy: cur ? cur.ApprovedBy : null,
          ApprovedByName: cur ? getUserName(st, cur.ApprovedBy) : '',
          PriceCreatedAt: cur ? cur.CreatedAt : null,
          NextPriceID: fut ? fut.PriceID : null,
          NextUnitPrice: fut ? Number(fut.UnitPrice) : null,
          NextEffectiveDate: fut ? fut.EffectiveDate : null
        };
      })
      .filter((x) => x.PriceID !== null)
      .sort((a, b) => a.CategoryName.localeCompare(b.CategoryName) || a.ItemCode.localeCompare(b.ItemCode));
  }

  function computeInvoiceBalance(st, inv) {
    const today = todayIso();
    const cust = st.Customer.find((c) => c.CustomerID === inv.CustomerID) || {};
    const ord = inv.OrderID ? st.CustomerOrder.find((o) => o.OrderID === inv.OrderID) : null;
    const rel = inv.ReleaseID ? st.WarehouseRelease.find((w) => w.ReleaseID === inv.ReleaseID) : null;
    const sale = inv.SaleID ? st.Sale.find((s) => s.SaleID === inv.SaleID) : null;

    const pays = st.Payment.filter((p) => p.InvoiceID === inv.InvoiceID);
    const memos = st.AdjustmentMemo.filter((m) => m.InvoiceID === inv.InvoiceID);

    const PaidTotal = round2(pays.reduce((s, p) => s + Number(p.AmountReceived || 0), 0));
    const InvoiceWithholdingTax = round2(Number(inv.WithholdingTax || 0));
    const PaymentWithholdingTotal = round2(pays.reduce((s, p) => s + Number(p.WithholdingTax || 0), 0));
    const WithholdingTotal = round2(InvoiceWithholdingTax + PaymentWithholdingTotal);
    const CreditMemoTotal = round2(memos.filter((m) => m.MemoType === 'Credit').reduce((s, m) => s + Number(m.Amount || 0), 0));
    const DebitMemoTotal = round2(memos.filter((m) => m.MemoType === 'Debit').reduce((s, m) => s + Number(m.Amount || 0), 0));
    const RemainingBalance = round2(Number(inv.TotalAmount) - PaidTotal - WithholdingTotal - CreditMemoTotal + DebitMemoTotal);
    const dueIso = toIsoDate(inv.DueDate);
    const DaysOverdue = RemainingBalance > 0 && today > dueIso ? Math.max(0, daysBetween(dueIso, today)) : 0;

    let PaymentStatus = 'Unpaid';
    if (RemainingBalance <= 0) PaymentStatus = 'Paid';
    else if (DaysOverdue > 0) PaymentStatus = 'Overdue';
    else if (PaidTotal + PaymentWithholdingTotal + CreditMemoTotal > 0) PaymentStatus = 'Partially Paid';

    const creditLimitVal =
      cust.CreditLimit === null || cust.CreditLimit === undefined ? null : Number(cust.CreditLimit);
    const deliveryReceiptNo = rel ? rel.DeliveryReceiptNo : null;

    return {
      ...inv,
      CustomerCode: cust.CustomerCode || '',
      CustomerName: cust.CustomerName || '',
      ContactPerson: cust.ContactPerson || null,
      ContactNumber: cust.ContactNumber || null,
      CustomerEmail: cust.Email || null,
      CustomerAddress: cust.Address || '',
      TIN: cust.TIN || '',
      CustomerTIN: cust.TIN || '',
      CreditTermDays: Number(cust.CreditTermDays || 0),
      CreditLimit: creditLimitVal,
      IsVATExempt: Boolean(cust.IsVATExempt),
      IssuedByName: getUserName(st, inv.IssuedBy),
      OrderNo: ord ? ord.OrderNo : null,
      OrderDate: ord ? ord.OrderDate : null,
      FulfillmentType: ord ? ord.FulfillmentType : null,
      DeliveryReceiptNo: deliveryReceiptNo,
      ReleaseDate: rel ? rel.ReleaseDate : null,
      DRDate: inv.DRDate || (rel ? toIsoDate(rel.ReleaseDate) : null),
      ReceiptNo: sale ? sale.ReceiptNo : null,
      SaleDate: sale ? sale.SaleDate : null,
      SalePaymentMethod: sale ? sale.PaymentMethod : null,
      SourceReferenceNo: deliveryReceiptNo || (ord ? ord.OrderNo : (sale ? sale.ReceiptNo : null)),
      SourceType: inv.OrderID ? 'CustomerOrder' : 'POS Credit Sale',
      InvoiceWithholdingTax,
      PaymentWithholdingTotal,
      PaidTotal,
      WithholdingTotal,
      CreditMemoTotal,
      DebitMemoTotal,
      RemainingBalance,
      DaysOverdue,
      PaymentStatus
    };
  }

  function getAllInvoiceBalances(st) {
    return st.Invoice.map((i) => computeInvoiceBalance(st, i));
  }

  function getReceivablesAgingRows(st, customerId) {
    return getAllInvoiceBalances(st)
      .filter((b) => b.RemainingBalance > 0 && (!customerId || Number(b.CustomerID) === Number(customerId)))
      .map((b) => {
        const d = b.DaysOverdue;
        let AgingBucket = 'Current';
        if (d >= 1 && d <= 30) AgingBucket = '1-30 Days';
        else if (d >= 31 && d <= 60) AgingBucket = '31-60 Days';
        else if (d >= 61 && d <= 90) AgingBucket = '61-90 Days';
        else if (d > 90) AgingBucket = '90+ Days';
        return {
          CustomerID: b.CustomerID,
          CustomerCode: b.CustomerCode,
          CustomerName: b.CustomerName,
          CreditTermDays: b.CreditTermDays,
          CreditLimit: b.CreditLimit,
          IsVATExempt: Boolean(b.IsVATExempt),
          InvoiceID: b.InvoiceID,
          InvoiceNo: b.InvoiceNo,
          ReleaseID: b.ReleaseID || null,
          DeliveryReceiptNo: b.DeliveryReceiptNo || null,
          DRDate: b.DRDate || null,
          InvoiceDate: b.InvoiceDate,
          DueDate: b.DueDate,
          TotalAmount: Number(b.TotalAmount),
          InvoiceWithholdingTax: b.InvoiceWithholdingTax,
          WithholdingTotal: b.WithholdingTotal,
          RemainingBalance: b.RemainingBalance,
          DaysOverdue: d,
          PaymentStatus: b.PaymentStatus,
          AgingBucket,
          CurrentBucket: AgingBucket === 'Current' ? b.RemainingBalance : 0,
          Bucket1To30: AgingBucket === '1-30 Days' ? b.RemainingBalance : 0,
          Bucket31To60: AgingBucket === '31-60 Days' ? b.RemainingBalance : 0,
          Bucket61To90: AgingBucket === '61-90 Days' ? b.RemainingBalance : 0,
          BucketOver90: AgingBucket === '90+ Days' ? b.RemainingBalance : 0
        };
      })
      .sort((a, b) => b.DaysOverdue - a.DaysOverdue || toIsoDate(a.DueDate).localeCompare(toIsoDate(b.DueDate)) || a.InvoiceID - b.InvoiceID);
  }

  function logAudit(st, userId, tableName, recordId, actionType, oldValue, newValue) {
    st.AuditLog.push({
      AuditID: nextId(st.AuditLog, 'AuditID'),
      UserID: userId,
      TableName: tableName,
      RecordID: Number(recordId || 0),
      ActionType: actionType,
      OldValue: oldValue ? (typeof oldValue === 'string' ? oldValue : JSON.stringify(oldValue)) : null,
      NewValue: newValue ? (typeof newValue === 'string' ? newValue : JSON.stringify(newValue)) : null,
      ChangedAt: new Date().toISOString()
    });
  }

  function syncItemStockAndAlert(st, itemId, deltaQty) {
    const item = st.SteelItem.find((s) => Number(s.ItemID) === Number(itemId));
    if (!item) return;
    const nextStock = round3(Number(item.StockQty) + Number(deltaQty));
    if (nextStock < 0) throw new Error('Insufficient stock for ' + item.ItemCode + '.');
    item.StockQty = nextStock;
    const unit = unitLabel(item.BillingUnit);
    const dec = item.BillingUnit === 'Piece' ? 0 : 3;
    if (item.StockQty <= Number(item.ReorderLevel)) {
      const whRole = st.Role.find((r) => r.RoleName === ROLES.WAREHOUSE);
      const existsUnread = st.Notification.some(
        (n) => n.NotificationType === 'LowStock' && Number(n.ItemID) === Number(itemId) && !n.IsRead
      );
      if (whRole && !existsUnread) {
        st.Notification.push({
          NotificationID: nextId(st.Notification, 'NotificationID'),
          RoleID: whRole.RoleID,
          NotificationType: 'LowStock',
          ItemID: item.ItemID,
          ReleaseID: null,
          Message: 'Low stock alert: ' + item.ItemCode + ' (' + item.ItemName + ') is at ' + item.StockQty.toFixed(dec) + ' ' + unit + ' (Reorder Level: ' + Number(item.ReorderLevel).toFixed(dec) + ' ' + unit + ').',
          IsRead: false,
          CreatedAt: new Date().toISOString()
        });
      }
    } else {
      st.Notification.forEach((n) => {
        if (n.NotificationType === 'LowStock' && Number(n.ItemID) === Number(itemId) && !n.IsRead) {
          n.IsRead = true;
        }
      });
    }
  }

  function execFIFO(st, { itemId, quantityKg, movementType, referenceNo, movedBy }) {
    const qty = round3(quantityKg);
    if (qty <= 0) throw new Error('Quantity must be greater than zero.');
    const item = st.SteelItem.find((x) => Number(x.ItemID) === Number(itemId));
    const unit = item ? unitLabel(item.BillingUnit) : 'kg';
    const dec = item && item.BillingUnit === 'Piece' ? 0 : 3;

    const batches = st.StockBatch
      .filter((b) => Number(b.ItemID) === Number(itemId) && Number(b.RemainingKg) > 0)
      .sort((a, b) => String(a.DateRecorded).localeCompare(String(b.DateRecorded)) || a.BatchID - b.BatchID);
    const totalAvail = round3(batches.reduce((s, b) => s + Number(b.RemainingKg), 0));
    if (totalAvail + 0.0001 < qty) {
      throw new Error('Insufficient FIFO stock for ' + (item ? item.ItemCode : 'Item #' + itemId) + '. Available: ' + totalAvail.toFixed(dec) + ' ' + unit + ', Requested: ' + qty.toFixed(dec) + ' ' + unit + '.');
    }
    let rem = qty;
    let primaryBatchId = null;
    const trace = [];
    for (const b of batches) {
      if (rem <= 0) break;
      const take = round3(Math.min(Number(b.RemainingKg), rem));
      b.RemainingKg = round3(Number(b.RemainingKg) - take);
      rem = round3(rem - take);
      if (primaryBatchId === null) primaryBatchId = b.BatchID;
      st.InventoryMovement.push({
        MovementID: nextId(st.InventoryMovement, 'MovementID'),
        ItemID: Number(itemId),
        BatchID: b.BatchID,
        MovementType: movementType,
        QuantityKg: -take,
        Reason: 'FIFO ' + movementType + ' (' + (referenceNo || '') + ')',
        ReferenceNo: referenceNo || null,
        MovedBy: movedBy,
        MovedAt: new Date().toISOString()
      });
      syncItemStockAndAlert(st, itemId, -take);
      trace.push({ BatchID: b.BatchID, BatchNo: b.BatchNo, DeductedKg: take, NewRemainingKg: b.RemainingKg });
    }
    return { primaryBatchId, batches: trace };
  }

  function getReadyToInvoiceReleases(st) {
    const invoicedReleaseIds = new Set(st.Invoice.filter((i) => i.ReleaseID).map((i) => Number(i.ReleaseID)));
    const orderReleaseCounts = new Map();
    for (const wr of st.WarehouseRelease) {
      orderReleaseCounts.set(wr.OrderID, (orderReleaseCounts.get(wr.OrderID) || 0) + 1);
    }

    const readyReleases = [];
    for (const wr of st.WarehouseRelease) {
      if (invoicedReleaseIds.has(Number(wr.ReleaseID))) continue;
      const o = st.CustomerOrder.find((x) => x.OrderID === wr.OrderID);
      if (!o || o.Status === 'Cancelled') continue;
      const relItems = st.ReleaseItem.filter((ri) => ri.ReleaseID === wr.ReleaseID);
      if (!relItems.length) continue;
      const allVerified = relItems.every((ri) => ri.VerifiedKg !== null && Number(ri.VerifiedKg) > 0 && !ri.IsFlagged);
      if (!allVerified) continue;

      const c = st.Customer.find((x) => x.CustomerID === o.CustomerID) || {};
      const drDateStr = toIsoDate(wr.ReleaseDate);
      const suggestedDueDate = addDaysIso(drDateStr, c.CreditTermDays || 0);
      const lines = relItems.map((ri) => {
        const oi = st.OrderItem.find((x) => x.OrderItemID === ri.OrderItemID) || {};
        const s = st.SteelItem.find((x) => x.ItemID === oi.ItemID) || {};
        const cat = st.ItemCategory.find((x) => x.CategoryID === s.CategoryID) || {};
        const p = st.PriceList.find((x) => x.PriceID === oi.PriceID) || {};
        const sb = ri.BatchID ? st.StockBatch.find((x) => x.BatchID === ri.BatchID) : null;
        const discountPct = Number(oi.DiscountPct || 0);
        const listUnitPrice = Number(p.UnitPrice || 0);
        const netUnitPrice = round2(listUnitPrice * (1 - discountPct / 100));
        const qty = Number(ri.VerifiedKg || 0);
        const lineTotal = round2(qty * netUnitPrice);
        return {
          ReleaseID: wr.ReleaseID,
          OrderID: o.OrderID,
          ReleaseItemID: ri.ReleaseItemID,
          OrderItemID: ri.OrderItemID,
          ItemID: oi.ItemID,
          ItemCode: s.ItemCode || '',
          ItemName: s.ItemName || '',
          CategoryName: cat.CategoryName || '',
          BillingUnit: s.BillingUnit || 'Piece',
          NominalSize: s.NominalSize || null,
          ScheduleGauge: s.ScheduleGauge || null,
          EndType: s.EndType || null,
          LengthM: s.LengthM || null,
          StandardWeightKg: s.StandardWeightKg || null,
          BatchID: ri.BatchID,
          BatchNo: sb ? sb.BatchNo : null,
          OrderedQty: Number(oi.OrderedQty || 0),
          DiscountPct: discountPct,
          ReportedKg: Number(ri.ReportedKg || 0),
          DeliveryReceiptKg: Number(ri.DeliveryReceiptKg || 0),
          VerifiedKg: qty,
          Quantity: qty,
          PriceID: oi.PriceID,
          ListUnitPrice: listUnitPrice,
          UnitPrice: netUnitPrice,
          PriceEffectiveDate: p.EffectiveDate || null,
          LineTotal: lineTotal
        };
      });

      const grossTotal = round2(lines.reduce((s, l) => s + l.LineTotal, 0));
      const vat = computeVatInclusive(grossTotal, Boolean(c.IsVATExempt));
      const suggestedEwt1Pct = round2(vat.subtotal * 0.01);
      const netCollectibleWithEwt = round2(vat.totalAmount - suggestedEwt1Pct);

      readyReleases.push({
        ReleaseID: wr.ReleaseID,
        DeliveryReceiptNo: wr.DeliveryReceiptNo,
        ReleaseDate: wr.ReleaseDate,
        DRDate: drDateStr,
        SuggestedDueDate: suggestedDueDate,
        ReleasedBy: wr.ReleasedBy,
        ReleasedByName: getUserName(st, wr.ReleasedBy),
        OrderID: o.OrderID,
        OrderNo: o.OrderNo,
        OrderDate: o.OrderDate,
        FulfillmentType: o.FulfillmentType,
        Status: o.Status,
        OrderStatus: o.Status,
        ConfirmedAt: o.ConfirmedAt,
        CustomerID: o.CustomerID,
        CustomerCode: c.CustomerCode || '',
        CustomerName: c.CustomerName || '',
        CustomerAddress: c.Address || '',
        CustomerTIN: c.TIN || '',
        CreditTermDays: Number(c.CreditTermDays || 0),
        CreditLimit: c.CreditLimit === null || c.CreditLimit === undefined ? null : Number(c.CreditLimit),
        IsVATExempt: Boolean(c.IsVATExempt),
        TotalReleasesOnOrder: orderReleaseCounts.get(o.OrderID) || 1,
        lines,
        items: lines,
        GrossTotal: grossTotal,
        Subtotal: vat.subtotal,
        VatableSales: vat.subtotal,
        VATRate: vat.vatRate,
        VATAmount: vat.vatAmount,
        TotalAmount: vat.totalAmount,
        SuggestedEWT1Pct: suggestedEwt1Pct,
        NetCollectibleWithEWT: netCollectibleWithEwt
      });
    }

    return readyReleases.sort((a, b) => a.DRDate.localeCompare(b.DRDate) || a.ReleaseID - b.ReleaseID);
  }

  /* ---------- Session & Auth ---------- */
  function getAuthUser(st, token, path) {
    if (!token) return { error: resp(401, { error: 'Authentication required. Please sign in.' }) };
    const sessions = loadSessions();
    const sess = sessions[token];
    if (!sess) return { error: resp(401, { error: 'Invalid or expired session. Please sign in again.' }) };
    if (Date.now() - Number(sess.lastActivityAt || 0) > IDLE_MS) {
      delete sessions[token];
      saveSessions(sessions);
      return { error: resp(401, { error: 'Session expired due to 15 minutes of inactivity.', code: 'SESSION_EXPIRED' }) };
    }
    const u = st.UserAccount.find((x) => Number(x.UserID) === Number(sess.userId));
    if (!u || !u.IsActive) return { error: resp(401, { error: 'Account is deactivated or not found.' }) };
    if (u.MustChangePassword && !['/api/auth/me', '/api/auth/change-password', '/api/auth/logout'].includes(path)) {
      return { error: resp(403, { error: 'Password change required before accessing modules.', code: 'MUST_CHANGE_PASSWORD' }) };
    }
    if (!path.startsWith('/api/notifications')) {
      sess.lastActivityAt = Date.now();
      saveSessions(sessions);
    }
    return {
      user: {
        userId: u.UserID,
        username: u.Username,
        fullName: u.FullName,
        roleId: u.RoleID,
        roleName: getRoleName(st, u.RoleID),
        mustChangePassword: Boolean(u.MustChangePassword)
      },
      session: sess
    };
  }

  function requireRoles(user, allowed) {
    if (!allowed.includes(user.roleName)) {
      return resp(403, { error: 'Access denied for role: ' + user.roleName + '.' });
    }
    return null;
  }

  /* ---------- Bilingual AI Assistant Engine (v2 Mirrors routes/ai.js) ---------- */
  const ROLE_ALLOWED_VIEWS = {
    [ROLES.ADMIN]: [
      'vw_AI_Admin', 'vw_AI_Invoices', 'vw_AI_Orders', 'vw_AI_Sales', 'vw_AI_Payments',
      'vw_AI_Disputes', 'vw_AI_Inventory', 'vw_AI_StockBatches', 'vw_CurrentPriceList',
      'vw_ReceivablesAging', 'vw_InvoiceBalance'
    ],
    [ROLES.BILLING]: [
      'vw_AI_Billing', 'vw_AI_Orders', 'vw_AI_Invoices', 'vw_AI_Sales',
      'vw_AI_Inventory', 'vw_CurrentPriceList', 'vw_InvoiceBalance'
    ],
    [ROLES.ACCOUNTING]: [
      'vw_AI_Accounting', 'vw_AI_Invoices', 'vw_AI_Payments', 'vw_AI_Disputes',
      'vw_ReceivablesAging', 'vw_InvoiceBalance'
    ],
    [ROLES.WAREHOUSE]: [
      'vw_AI_Warehouse', 'vw_AI_Inventory', 'vw_AI_StockBatches'
    ]
  };

  const AI_STARTERS = {
    [ROLES.ADMIN]: [
      'Sino pa ang may utang na lampas 30 days?',
      'Show receivables aging summary by bucket',
      'Anong bakal o tubo ang mababa na ang stock?',
      'Magkano ang benta sa POS at invoices?',
      'Show flagged quantity mismatches and open disputes',
      'List VAT-exempt government project invoices'
    ],
    [ROLES.BILLING]: [
      'Show pending orders awaiting warehouse release',
      'May mga flagged mismatch ba ngayon?',
      'Anong presyo ng mga bakal at tubo ngayon? (Current VAT-inclusive prices)',
      'Show unpaid and overdue customer invoices',
      'Magkano ang benta sa POS sales?',
      'Anong bakal o tubo ang mababa na ang stock?'
    ],
    [ROLES.ACCOUNTING]: [
      'Sino pa ang may utang na lampas 30 days?',
      'Show receivables aging breakdown by bucket',
      'List payments recorded with BIR 2307 EWT (withholding tax)',
      'Show all open billing disputes',
      'Sino ang mga customer na may unpaid balance?',
      'Show invoices overdue by more than 60 days'
    ],
    [ROLES.WAREHOUSE]: [
      'Anong bakal o tubo ang mababa na ang stock?',
      'Show active FIFO stock batches (oldest first)',
      'Aling mga steel item ang may pending orders?',
      'Show current stock levels for all pipes and scrap',
      'Which FIFO batches still have remaining stock?'
    ]
  };

  function isTaglish(text) {
    return /\b(sino|magkano|anong|ano|aling|ilan|utang|benta|bakal|ngayon|lampas|lagpas|mababa|bayad|presyo|kliyente|tubo|timbang|hindi|meron|mayroon|mga|kulang|paubos|luma|reklamo)\b/i.test(text);
  }

  function extractDaysThreshold(text) {
    const m = text.match(/(?:lampas|lagpas|over|more\s+than|above|greater\s+than|>|>=)\s*(\d+)\s*(?:days?|araw)?/i);
    if (m) return Math.max(0, Math.min(3650, parseInt(m[1], 10)));
    const m2 = text.match(/(\d+)\s*\+?\s*(?:days?|araw)\s*(?:overdue|past\s*due|late|lampas)/i);
    if (m2) return Math.max(0, Math.min(3650, parseInt(m2[1], 10)));
    return null;
  }

  function fmtPhp(val) {
    return '₱' + Number(val || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function fmtDualUnitSummary(rows, qtyField) {
    const pcsTotal = rows.filter((r) => r.BillingUnit === 'Piece').reduce((s, r) => s + Number(r[qtyField] || 0), 0);
    const kgTotal = rows.filter((r) => r.BillingUnit === 'Kg').reduce((s, r) => s + Number(r[qtyField] || 0), 0);
    const parts = [];
    if (pcsTotal > 0) parts.push(pcsTotal.toLocaleString('en-PH', { maximumFractionDigits: 0 }) + ' pcs');
    if (kgTotal > 0) parts.push(kgTotal.toLocaleString('en-PH', { minimumFractionDigits: 3, maximumFractionDigits: 3 }) + ' kg');
    return parts.length ? parts.join(' + ') : '0 units';
  }

  function aiHasView(roleName, viewName) {
    return (ROLE_ALLOWED_VIEWS[roleName] || []).includes(viewName);
  }

  function logAIQuery(st, userId, questionText, sql, wasExecuted, rowCount) {
    const qid = nextId(st.AIQueryLog, 'QueryID');
    st.AIQueryLog.push({
      QueryID: qid,
      UserID: userId,
      QuestionText: String(questionText || '').slice(0, 500),
      GeneratedSQL: sql || null,
      WasExecuted: Boolean(wasExecuted),
      ResultRowCount: rowCount !== undefined && rowCount !== null ? Number(rowCount) : null,
      AskedAt: new Date().toISOString()
    });
    saveState(st);
    return qid;
  }

  function handleAIQuery(st, user, question) {
    const q = String(question || '').trim();
    if (!q) return resp(400, { error: 'Please enter a question in English, Filipino, or Taglish.' });
    const ql = q.toLowerCase();
    const tl = isTaglish(q);
    const role = user.roleName;

    // REQ096: Reject non-SELECT / dangerous SQL keywords & base table probes
    const forbidden = /\b(insert|update|delete|drop|alter|create|exec|execute|merge|truncate|grant|revoke|deny|waitfor|shutdown|revert|dbcc|xp_|sp_)\b|--|\/\*|;\s*\w/i;
    const baseTableProbe = /\b(dbo\.)?(useraccount|passwordhash|auditlog|sys\.tables|union\s+select)\b/i;
    if (forbidden.test(q) || baseTableProbe.test(q)) {
      const queryId = logAIQuery(st, user.userId, q, null, false, null);
      return resp(200, {
        queryId,
        wasExecuted: false,
        blocked: true,
        summary: 'Security Guardrail Blocked: The KiloBill AI Assistant runs strictly read-only SELECT queries via kilobill_ai_readonly on role-authorized views. Write, delete, schema, or credential access requests are denied and logged.',
        sql: null,
        columns: [],
        rows: [],
        linkTarget: { type: null, idField: null }
      });
    }

    const asksFinancial = /\b(invoice|utang|receivable|overdue|aging|ageing|payment|bayad|ewt|withholding|2307|dispute|reklamo|memo|benta|sales|revenue|kita|pos|price|presyo|halaga|magkano|credit\s*limit)\b/i.test(ql);
    const asksWarehouseOnly = /\b(batch|batches|fifo|lot)\b/i.test(ql);
    const asksInventory = /\b(stock|inventory|imbentaryo|bakal|steel|pipe|tubo|reorder|low[\s-]?stock|mababa|paubos|kulang)\b/i.test(ql);

    const refuse = (summary) => {
      const queryId = logAIQuery(st, user.userId, q, null, false, null);
      return resp(200, { queryId, blocked: true, wasExecuted: false, summary, sql: null, columns: [], rows: [], linkTarget: { type: null, idField: null } });
    };

    if (role === ROLES.WAREHOUSE && asksFinancial && !asksInventory && !asksWarehouseOnly) {
      return refuse(
        tl
          ? 'Paumanhin, ang Warehouse Staff role ay limitado lamang sa inventory, low-stock alerts, FIFO batches, at pending order quantities. Hindi maaring tingnan ang invoices, receivables, presyo, o sales revenue.'
          : 'Access restricted: Your Warehouse Staff role can only query steel inventory, low-stock alerts, FIFO stock batches, and pending fulfillment quantities. Invoices, receivables, pricing, and sales data are outside your role scope.'
      );
    }

    if (role === ROLES.ACCOUNTING && (asksWarehouseOnly || asksInventory) && !asksFinancial) {
      return refuse(
        tl
          ? 'Paumanhin, ang Accounting Staff role ay naka-scope lamang sa invoices, receivables aging, payments/EWT, at billing disputes. Hindi sakop ang warehouse stock o FIFO batches.'
          : 'Access restricted: Your Accounting Staff role is scoped to invoices, receivables aging, payments/EWT, and billing disputes. Warehouse inventory and FIFO batch views are outside your role scope.'
      );
    }

    let sql = '';
    let rows = [];
    let summary = '';
    let linkTarget = { type: null, idField: null };

    // 1. Flagged quantity/weight mismatches
    if (/\b(mismatch|flagged|discrepancy|variance|magkaiba|hindi\s+tugma|timbang)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_AI_Orders')) {
        return refuse('Quantity/weight mismatch verification views are restricted to Billing Clerk and Admin / Management roles (your role: ' + role + ').');
      }
      const orderIdsWithFlags = new Set();
      for (const ri of st.ReleaseItem) {
        if (ri.IsFlagged) {
          const wr = st.WarehouseRelease.find((w) => w.ReleaseID === ri.ReleaseID);
          if (wr) orderIdsWithFlags.add(wr.OrderID);
        }
      }
      rows = st.CustomerOrder
        .filter((o) => orderIdsWithFlags.has(o.OrderID))
        .map((o) => {
          const c = st.Customer.find((x) => x.CustomerID === o.CustomerID) || {};
          const oItems = st.OrderItem.filter((oi) => oi.OrderID === o.OrderID);
          const rels = st.WarehouseRelease.filter((w) => w.OrderID === o.OrderID);
          const relItems = st.ReleaseItem.filter((ri) => rels.some((w) => w.ReleaseID === ri.ReleaseID));
          return {
            OrderID: o.OrderID,
            OrderNo: o.OrderNo,
            OrderDate: toIsoDate(o.OrderDate),
            CustomerName: c.CustomerName || '',
            OrderStatus: o.Status,
            TotalOrderedQty: round3(oItems.reduce((s, x) => s + Number(x.OrderedQty || 0), 0)),
            TotalReportedQty: round3(relItems.reduce((s, x) => s + Number(x.ReportedKg || 0), 0)),
            TotalDeliveryReceiptQty: round3(relItems.reduce((s, x) => s + Number(x.DeliveryReceiptKg || 0), 0)),
            TotalVerifiedQty: round3(relItems.reduce((s, x) => s + Number(x.VerifiedKg || 0), 0)),
            FlaggedMismatchCount: relItems.filter((x) => x.IsFlagged).length
          };
        })
        .sort((a, b) => b.OrderDate.localeCompare(a.OrderDate));
      sql = 'SELECT TOP (50) OrderID, OrderNo, OrderDate, CustomerName, OrderStatus, TotalOrderedQty, TotalReportedQty, TotalDeliveryReceiptQty, TotalVerifiedQty, FlaggedMismatchCount FROM dbo.vw_AI_Orders WHERE FlaggedMismatchCount > 0 ORDER BY OrderDate DESC';
      summary = rows.length === 0
        ? (tl ? 'Walang naka-flag na quantity/weight mismatch sa ngayon.' : 'There are currently no flagged quantity/weight mismatches.')
        : (tl ? 'May ' + rows.length + ' order na may naka-flag na quantity/weight mismatch. I-click ang row para buksan ang order.' : 'Found ' + rows.length + ' order(s) with flagged quantity/weight mismatches. Click any row to inspect the order.');
      linkTarget = { type: 'order', idField: 'OrderID' };
    } else if (/\b(low[\s-]?stock|mababa|kulang|paubos|ubos|reorder|restock|kritikal)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_AI_Warehouse') && !aiHasView(role, 'vw_AI_Inventory')) {
        return refuse('Inventory views are not authorized for role "' + role + '".');
      }
      const useWarehouseView = role === ROLES.WAREHOUSE;
      const today = todayIso();
      const pendingOrderIds = new Set(st.CustomerOrder.filter((o) => o.Status === 'Pending').map((o) => o.OrderID));
      rows = st.SteelItem
        .filter((s) => s.IsActive && Number(s.StockQty) <= Number(s.ReorderLevel))
        .sort((a, b) => Number(a.StockQty) - Number(b.StockQty))
        .map((s) => {
          const cat = st.ItemCategory.find((c) => c.CategoryID === s.CategoryID) || {};
          const activeB = st.StockBatch.filter((x) => x.ItemID === s.ItemID && Number(x.RemainingKg) > 0)
            .sort((a, b) => String(a.DateRecorded).localeCompare(String(b.DateRecorded)));
          if (useWarehouseView) {
            const pendQty = round3(st.OrderItem.filter((oi) => oi.ItemID === s.ItemID && pendingOrderIds.has(oi.OrderID)).reduce((sum, oi) => sum + Number(oi.OrderedQty || 0), 0));
            return {
              ItemID: s.ItemID, ItemCode: s.ItemCode, ItemName: s.ItemName, CategoryName: cat.CategoryName || '',
              BillingUnit: s.BillingUnit, NominalSize: s.NominalSize, ScheduleGauge: s.ScheduleGauge,
              StockQty: Number(s.StockQty), ReorderLevel: Number(s.ReorderLevel), StockStatus: 'Low Stock',
              ActiveBatchCount: activeB.length, OldestActiveBatchNo: activeB[0] ? activeB[0].BatchNo : null, PendingOrderQty: pendQty
            };
          }
          const pr = getActivePriceForDate(st, s.ItemID, today);
          return {
            ItemID: s.ItemID, ItemCode: s.ItemCode, ItemName: s.ItemName, CategoryName: cat.CategoryName || '',
            BillingUnit: s.BillingUnit, NominalSize: s.NominalSize, ScheduleGauge: s.ScheduleGauge,
            StockQty: Number(s.StockQty), ReorderLevel: Number(s.ReorderLevel), StockStatus: 'Low Stock',
            ActiveBatchCount: activeB.length, CurrentUnitPrice: pr ? Number(pr.UnitPrice) : 0
          };
        });
      sql = useWarehouseView
        ? 'SELECT TOP (50) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, StockQty, ReorderLevel, StockStatus, ActiveBatchCount, OldestActiveBatchNo, PendingOrderQty FROM dbo.vw_AI_Warehouse WHERE IsLowStock = 1 AND IsActive = 1 ORDER BY StockQty ASC'
        : "SELECT TOP (50) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, StockQty, ReorderLevel, StockStatus, ActiveBatchCount, CurrentUnitPrice FROM dbo.vw_AI_Inventory WHERE StockStatus = N'Low Stock' AND IsActive = 1 ORDER BY StockQty ASC";
      summary = rows.length === 0
        ? (tl ? 'Magandang balita — lahat ng active na bakal at tubo ay nasa ibabaw ng reorder level.' : 'All active steel items are currently above their reorder levels.')
        : (tl ? 'May ' + rows.length + ' steel item na mababa na ang stock (' + fmtDualUnitSummary(rows, 'StockQty') + '). I-click ang row para tingnan sa Inventory.' : 'Found ' + rows.length + ' steel item(s) at or below reorder level (' + fmtDualUnitSummary(rows, 'StockQty') + '). Click any row to open the item in Inventory.');
      linkTarget = { type: 'item', idField: 'ItemID' };
    } else if (/\b(fifo|batch|batches|oldest|pinakaluma|luma|remaining\s+kilo|remaining\s+kg|remaining\s+stock|lot)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_AI_StockBatches')) {
        return refuse('FIFO Stock Batch views are restricted to Warehouse Staff and Admin / Management (your role: ' + role + ').');
      }
      const showAll = /\b(all|lahat|depleted|ubos)\b/i.test(ql);
      rows = st.StockBatch
        .filter((b) => showAll || Number(b.RemainingKg) > 0)
        .sort((a, b) => String(a.DateRecorded).localeCompare(String(b.DateRecorded)) || a.BatchID - b.BatchID)
        .map((b) => {
          const it = st.SteelItem.find((s) => s.ItemID === b.ItemID) || {};
          return {
            BatchID: b.BatchID, BatchNo: b.BatchNo, ItemID: b.ItemID, ItemCode: it.ItemCode || '', ItemName: it.ItemName || '',
            BillingUnit: it.BillingUnit || 'Piece', NominalSize: it.NominalSize || null, SourceType: b.SourceType,
            QuantityKg: Number(b.QuantityKg), RemainingKg: Number(b.RemainingKg),
            ConsumedKg: round3(Number(b.QuantityKg) - Number(b.RemainingKg)),
            DateRecorded: toIsoDate(b.DateRecorded), BatchStatus: Number(b.RemainingKg) > 0 ? 'Active' : 'Depleted'
          };
        });
      sql = showAll
        ? 'SELECT TOP (50) BatchID, BatchNo, ItemID, ItemCode, ItemName, BillingUnit, NominalSize, SourceType, QuantityKg, RemainingKg, ConsumedKg, DateRecorded, BatchStatus FROM dbo.vw_AI_StockBatches ORDER BY DateRecorded ASC, BatchID ASC'
        : 'SELECT TOP (50) BatchID, BatchNo, ItemID, ItemCode, ItemName, BillingUnit, NominalSize, SourceType, QuantityKg, RemainingKg, ConsumedKg, DateRecorded, BatchStatus FROM dbo.vw_AI_StockBatches WHERE RemainingKg > 0 ORDER BY DateRecorded ASC, BatchID ASC';
      summary = tl
        ? 'May ' + rows.length + ' FIFO batch (pinakaluma muna) na may kabuuang ' + fmtDualUnitSummary(rows, 'RemainingKg') + ' remaining stock.'
        : 'Showing ' + rows.length + ' FIFO stock batch(es) ordered oldest-first with ' + fmtDualUnitSummary(rows, 'RemainingKg') + ' total remaining stock.';
      linkTarget = { type: 'item', idField: 'ItemID' };
    } else if (/\b(dispute|disputes|reklamo|complaint)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_AI_Disputes')) {
        return refuse('Billing dispute query views are restricted to Accounting Staff and Admin / Management (your role: ' + role + ').');
      }
      const onlyOpen = /\b(open|bukas|unresolved|pending|active)\b/i.test(ql);
      rows = st.BillingDispute
        .filter((d) => !onlyOpen || d.Status === 'Open')
        .sort((a, b) => toIsoDate(b.DateFiled).localeCompare(toIsoDate(a.DateFiled)) || b.DisputeID - a.DisputeID)
        .map((d) => {
          const inv = st.Invoice.find((i) => i.InvoiceID === d.InvoiceID) || {};
          const c = st.Customer.find((x) => x.CustomerID === inv.CustomerID) || {};
          const ms = st.AdjustmentMemo.filter((x) => x.DisputeID === d.DisputeID);
          return {
            DisputeID: d.DisputeID, InvoiceID: d.InvoiceID, InvoiceNo: inv.InvoiceNo || '', CustomerName: c.CustomerName || '',
            DisputeType: d.DisputeType, Description: d.Description, DisputeStatus: d.Status,
            DateFiled: toIsoDate(d.DateFiled), DateResolved: d.DateResolved ? toIsoDate(d.DateResolved) : null,
            LinkedMemoCount: ms.length,
            CreditMemoTotal: round2(ms.filter((x) => x.MemoType === 'Credit').reduce((s, x) => s + Number(x.Amount || 0), 0)),
            DebitMemoTotal: round2(ms.filter((x) => x.MemoType === 'Debit').reduce((s, x) => s + Number(x.Amount || 0), 0))
          };
        });
      sql = onlyOpen
        ? "SELECT TOP (50) DisputeID, InvoiceID, InvoiceNo, CustomerName, DisputeType, [Description], DisputeStatus, DateFiled, LinkedMemoCount, CreditMemoTotal, DebitMemoTotal FROM dbo.vw_AI_Disputes WHERE DisputeStatus = N'Open' ORDER BY DateFiled DESC"
        : 'SELECT TOP (50) DisputeID, InvoiceID, InvoiceNo, CustomerName, DisputeType, [Description], DisputeStatus, DateFiled, DateResolved, LinkedMemoCount, CreditMemoTotal, DebitMemoTotal FROM dbo.vw_AI_Disputes ORDER BY DateFiled DESC';
      summary = rows.length === 0
        ? (tl ? 'Walang nahanap na billing dispute.' : 'No matching billing disputes were found.')
        : (tl ? 'May ' + rows.length + ' billing dispute na nahanap. I-click ang row para buksan.' : 'Found ' + rows.length + ' billing dispute(s). Click any row to inspect details.');
      linkTarget = { type: 'dispute', idField: 'DisputeID' };
    } else if (/\b(payment|payments|ewt|withholding|2307|collection|collections|nakolekta|binayaran|nagbayad)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_AI_Payments')) {
        return refuse('Payment and EWT collection views are restricted to Accounting Staff and Admin / Management (your role: ' + role + ').');
      }
      const ewtOnly = /\b(ewt|withholding|2307)\b/i.test(ql);
      rows = st.Payment
        .filter((p) => !ewtOnly || Number(p.WithholdingTax || 0) > 0)
        .sort((a, b) => toIsoDate(b.PaymentDate).localeCompare(toIsoDate(a.PaymentDate)) || b.PaymentID - a.PaymentID)
        .map((p) => {
          const inv = st.Invoice.find((i) => i.InvoiceID === p.InvoiceID) || {};
          const c = st.Customer.find((x) => x.CustomerID === inv.CustomerID) || {};
          return {
            PaymentID: p.PaymentID, PaymentDate: toIsoDate(p.PaymentDate), InvoiceID: p.InvoiceID, InvoiceNo: inv.InvoiceNo || '',
            CustomerName: c.CustomerName || '', AmountReceived: Number(p.AmountReceived), WithholdingTax: Number(p.WithholdingTax),
            TotalApplied: round2(Number(p.AmountReceived) + Number(p.WithholdingTax)),
            PaymentMethod: p.PaymentMethod, ReferenceNo: p.ReferenceNo, RecordedByName: getUserName(st, p.RecordedBy)
          };
        });
      sql = ewtOnly
        ? 'SELECT TOP (50) PaymentID, PaymentDate, InvoiceID, InvoiceNo, CustomerName, AmountReceived, WithholdingTax, TotalApplied, PaymentMethod, ReferenceNo, RecordedByName FROM dbo.vw_AI_Payments WHERE WithholdingTax > 0 ORDER BY PaymentDate DESC, PaymentID DESC'
        : 'SELECT TOP (50) PaymentID, PaymentDate, InvoiceID, InvoiceNo, CustomerName, AmountReceived, WithholdingTax, TotalApplied, PaymentMethod, ReferenceNo, RecordedByName FROM dbo.vw_AI_Payments ORDER BY PaymentDate DESC, PaymentID DESC';
      const cashSum = rows.reduce((s, r) => s + r.AmountReceived, 0);
      const ewtSum = rows.reduce((s, r) => s + r.WithholdingTax, 0);
      summary = tl
        ? 'May ' + rows.length + ' payment record — kabuuang natanggap: ' + fmtPhp(cashSum) + ', kabuuang EWT (BIR 2307): ' + fmtPhp(ewtSum) + '.'
        : 'Found ' + rows.length + ' payment record(s) totaling ' + fmtPhp(cashSum) + ' received plus ' + fmtPhp(ewtSum) + ' in BIR 2307 withholding tax.';
      linkTarget = { type: 'invoice', idField: 'InvoiceID' };
    } else if (/\b(aging|ageing|bucket|buckets)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_ReceivablesAging')) {
        return refuse('Receivables aging report views are restricted to Accounting Staff and Admin / Management (your role: ' + role + ').');
      }
      const aging = getReceivablesAgingRows(st);
      const map = new Map();
      for (const r of aging) {
        if (!map.has(r.AgingBucket)) map.set(r.AgingBucket, { AgingBucket: r.AgingBucket, InvoiceCount: 0, TotalRemainingBalance: 0 });
        const e = map.get(r.AgingBucket);
        e.InvoiceCount += 1;
        e.TotalRemainingBalance = round2(e.TotalRemainingBalance + r.RemainingBalance);
      }
      rows = Array.from(map.values()).sort((a, b) => b.TotalRemainingBalance - a.TotalRemainingBalance);
      sql = 'SELECT AgingBucket, COUNT(*) AS InvoiceCount, SUM(RemainingBalance) AS TotalRemainingBalance FROM dbo.vw_ReceivablesAging GROUP BY AgingBucket ORDER BY TotalRemainingBalance DESC';
      const total = round2(rows.reduce((s, r) => s + r.TotalRemainingBalance, 0));
      summary = tl
        ? 'Receivables aging summary sa ' + rows.length + ' bucket — kabuuang open balance: ' + fmtPhp(total) + '.'
        : 'Receivables aging breakdown across ' + rows.length + ' active bucket(s), totaling ' + fmtPhp(total) + ' in open receivables.';
    } else if (extractDaysThreshold(ql) !== null || /\b(overdue|past\s*due|lampas|lagpas|delinquent|late\s+invoice|late\s+payment)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_AI_Invoices')) {
        return refuse('Overdue invoice views are not authorized for role "' + role + '".');
      }
      const dt = extractDaysThreshold(ql);
      const minDays = dt !== null ? dt : 0;
      const useAging = aiHasView(role, 'vw_ReceivablesAging');
      const sourceRows = useAging ? getReceivablesAgingRows(st) : getAllInvoiceBalances(st).filter((b) => b.RemainingBalance > 0);
      rows = sourceRows
        .filter((b) => b.DaysOverdue > minDays)
        .sort((a, b) => b.DaysOverdue - a.DaysOverdue || b.RemainingBalance - a.RemainingBalance)
        .map((b) => {
          const base = {
            InvoiceID: b.InvoiceID, InvoiceNo: b.InvoiceNo, DeliveryReceiptNo: b.DeliveryReceiptNo || null,
            CustomerID: b.CustomerID, CustomerName: b.CustomerName, DRDate: b.DRDate ? toIsoDate(b.DRDate) : null,
            DueDate: toIsoDate(b.DueDate), TotalAmount: Number(b.TotalAmount), WithholdingTotal: b.WithholdingTotal,
            RemainingBalance: b.RemainingBalance, DaysOverdue: b.DaysOverdue
          };
          if (useAging) base.AgingBucket = b.AgingBucket;
          base.PaymentStatus = b.PaymentStatus;
          return base;
        });
      sql = useAging
        ? 'SELECT TOP (50) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerID, CustomerName, DRDate, DueDate, TotalAmount, WithholdingTotal, RemainingBalance, DaysOverdue, AgingBucket, PaymentStatus FROM dbo.vw_ReceivablesAging WHERE DaysOverdue > ' + minDays + ' ORDER BY DaysOverdue DESC, RemainingBalance DESC'
        : 'SELECT TOP (50) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerID, CustomerName, DRDate, DueDate, TotalAmount, WithholdingTotal, RemainingBalance, DaysOverdue, PaymentStatus FROM dbo.vw_AI_Invoices WHERE RemainingBalance > 0 AND DaysOverdue > ' + minDays + ' ORDER BY DaysOverdue DESC, RemainingBalance DESC';
      const totalBal = round2(rows.reduce((s, r) => s + r.RemainingBalance, 0));
      summary = rows.length === 0
        ? (tl ? 'Walang invoice na lampas ' + minDays + ' araw na overdue.' : 'No invoices found overdue by more than ' + minDays + ' day(s).')
        : (tl ? 'May ' + rows.length + ' overdue invoice' + (minDays > 0 ? ' na lampas ' + minDays + ' araw' : '') + ' na may kabuuang balance na ' + fmtPhp(totalBal) + '. I-click ang row para buksan ang invoice.' : 'Found ' + rows.length + ' overdue invoice(s)' + (minDays > 0 ? ' past ' + minDays + ' days' : '') + ' with a combined remaining balance of ' + fmtPhp(totalBal) + '. Click any row to open the invoice.');
      linkTarget = { type: 'invoice', idField: 'InvoiceID' };
    } else if (/\b(utang|unpaid|receivable|receivables|balanse|balance|collectible|hindi\s+pa\s+bayad|bayarin|partially\s+paid|open\s+invoice)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_AI_Invoices')) {
        return refuse('Receivables and unpaid balance views are not authorized for role "' + role + '".');
      }
      rows = getAllInvoiceBalances(st)
        .filter((b) => b.RemainingBalance > 0)
        .sort((a, b) => b.DaysOverdue - a.DaysOverdue || b.RemainingBalance - a.RemainingBalance)
        .map((b) => ({
          InvoiceID: b.InvoiceID, InvoiceNo: b.InvoiceNo, DeliveryReceiptNo: b.DeliveryReceiptNo || null,
          CustomerID: b.CustomerID, CustomerName: b.CustomerName, DRDate: b.DRDate ? toIsoDate(b.DRDate) : null,
          InvoiceDate: toIsoDate(b.InvoiceDate), DueDate: toIsoDate(b.DueDate), TotalAmount: Number(b.TotalAmount),
          InvoiceWithholdingTax: b.InvoiceWithholdingTax, PaidTotal: b.PaidTotal, WithholdingTotal: b.WithholdingTotal,
          RemainingBalance: b.RemainingBalance, DaysOverdue: b.DaysOverdue, PaymentStatus: b.PaymentStatus
        }));
      sql = 'SELECT TOP (50) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerID, CustomerName, DRDate, InvoiceDate, DueDate, TotalAmount, InvoiceWithholdingTax, PaidTotal, WithholdingTotal, RemainingBalance, DaysOverdue, PaymentStatus FROM dbo.vw_AI_Invoices WHERE RemainingBalance > 0 ORDER BY DaysOverdue DESC, RemainingBalance DESC';
      const totalBal = round2(rows.reduce((s, r) => s + r.RemainingBalance, 0));
      summary = tl
        ? 'May ' + rows.length + ' invoice na may natitirang balanse (utang) — kabuuang balance: ' + fmtPhp(totalBal) + '.'
        : 'Found ' + rows.length + ' open invoice(s) with a total unpaid balance of ' + fmtPhp(totalBal) + '. Click any row to open the invoice.';
      linkTarget = { type: 'invoice', idField: 'InvoiceID' };
    } else if (/\b(price|prices|pricelist|price\s+list|presyo|halaga|per\s+kilo|per\s+kg|per\s+piece|per\s+pc|rate)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_CurrentPriceList')) {
        return refuse('Approved Price List views are restricted to Admin / Management and Billing Clerk (your role: ' + role + ').');
      }
      rows = getCurrentPriceList(st).map((p) => ({
        ItemID: p.ItemID, ItemCode: p.ItemCode, ItemName: p.ItemName, CategoryName: p.CategoryName,
        BillingUnit: p.BillingUnit, NominalSize: p.NominalSize, ScheduleGauge: p.ScheduleGauge, EndType: p.EndType,
        UnitPrice: p.UnitPrice, EffectiveDate: toIsoDate(p.EffectiveDate), StockQty: p.StockQty, ApprovedByName: p.ApprovedByName
      }));
      sql = 'SELECT TOP (50) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, EndType, UnitPrice, EffectiveDate, StockQty, ApprovedByName FROM dbo.vw_CurrentPriceList ORDER BY CategoryName ASC, ItemCode ASC';
      summary = tl
        ? 'Narito ang kasalukuyang aprubadong 12% VAT-inclusive unit prices (per Piece / per Kg) para sa ' + rows.length + ' aktibong produkto ng Mayer Steel.'
        : 'Showing current approved 12% VAT-inclusive unit prices (per Piece / per Kg) for ' + rows.length + ' active Mayer Steel product(s).';
      linkTarget = { type: 'item', idField: 'ItemID' };
    } else if (/\b(order|orders|pending|confirmed|verified|released|delivery|pickup|for\s+release|ready\s+to\s+invoice)\b/i.test(ql)) {
      if (role === ROLES.WAREHOUSE) {
        const pendingOrderIds = new Set(st.CustomerOrder.filter((o) => o.Status === 'Pending').map((o) => o.OrderID));
        rows = st.SteelItem
          .filter((s) => s.IsActive)
          .map((s) => {
            const cat = st.ItemCategory.find((c) => c.CategoryID === s.CategoryID) || {};
            const activeB = st.StockBatch.filter((x) => x.ItemID === s.ItemID && Number(x.RemainingKg) > 0)
              .sort((a, b) => String(a.DateRecorded).localeCompare(String(b.DateRecorded)));
            const pendQty = round3(st.OrderItem.filter((oi) => oi.ItemID === s.ItemID && pendingOrderIds.has(oi.OrderID)).reduce((sum, oi) => sum + Number(oi.OrderedQty || 0), 0));
            return {
              ItemID: s.ItemID, ItemCode: s.ItemCode, ItemName: s.ItemName, CategoryName: cat.CategoryName || '',
              BillingUnit: s.BillingUnit, NominalSize: s.NominalSize, StockQty: Number(s.StockQty),
              ReorderLevel: Number(s.ReorderLevel), PendingOrderQty: pendQty, ActiveBatchCount: activeB.length,
              OldestActiveBatchNo: activeB[0] ? activeB[0].BatchNo : null
            };
          })
          .filter((x) => x.PendingOrderQty > 0)
          .sort((a, b) => b.PendingOrderQty - a.PendingOrderQty);
        sql = 'SELECT TOP (50) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, StockQty, ReorderLevel, PendingOrderQty, ActiveBatchCount, OldestActiveBatchNo FROM dbo.vw_AI_Warehouse WHERE PendingOrderQty > 0 ORDER BY PendingOrderQty DESC';
        summary = tl
          ? 'May ' + rows.length + ' steel item na may pending order — kabuuang irerelease: ' + fmtDualUnitSummary(rows, 'PendingOrderQty') + '.'
          : 'Found ' + rows.length + ' steel item(s) with pending customer orders totaling ' + fmtDualUnitSummary(rows, 'PendingOrderQty') + '.';
        linkTarget = { type: 'item', idField: 'ItemID' };
      } else {
        if (!aiHasView(role, 'vw_AI_Orders')) {
          return refuse('Customer order pipeline views are restricted to Billing Clerk and Admin / Management (your role: ' + role + ').');
        }
        let statusFilter = null;
        let whereClause = '';
        if (/\bpending\b/i.test(ql)) { statusFilter = ['Pending']; whereClause = "WHERE OrderStatus = N'Pending'"; }
        else if (/\breleased\b/i.test(ql)) { statusFilter = ['Released']; whereClause = "WHERE OrderStatus = N'Released'"; }
        else if (/\bready\s+to\s+invoice\b/i.test(ql)) { statusFilter = ['Verified', 'Confirmed']; whereClause = "WHERE OrderStatus IN (N'Verified', N'Confirmed')"; }
        else if (/\bverified\b/i.test(ql)) { statusFilter = ['Verified']; whereClause = "WHERE OrderStatus = N'Verified'"; }
        else if (/\bconfirmed\b/i.test(ql)) { statusFilter = ['Confirmed']; whereClause = "WHERE OrderStatus = N'Confirmed'"; }

        rows = st.CustomerOrder
          .filter((o) => !statusFilter || statusFilter.includes(o.Status))
          .sort((a, b) => toIsoDate(b.OrderDate).localeCompare(toIsoDate(a.OrderDate)) || b.OrderID - a.OrderID)
          .map((o) => {
            const c = st.Customer.find((x) => x.CustomerID === o.CustomerID) || {};
            const oItems = st.OrderItem.filter((oi) => oi.OrderID === o.OrderID);
            const rels = st.WarehouseRelease.filter((w) => w.OrderID === o.OrderID);
            const relItems = st.ReleaseItem.filter((ri) => rels.some((w) => w.ReleaseID === ri.ReleaseID));
            const invs = st.Invoice.filter((i) => i.OrderID === o.OrderID);
            const estGross = round2(oItems.reduce((sum, oi) => {
              const p = st.PriceList.find((x) => x.PriceID === oi.PriceID);
              const net = round2(Number(p ? p.UnitPrice : 0) * (1 - Number(oi.DiscountPct || 0) / 100));
              return sum + round2(Number(oi.OrderedQty || 0) * net);
            }, 0));
            return {
              OrderID: o.OrderID, OrderNo: o.OrderNo, OrderDate: toIsoDate(o.OrderDate),
              CustomerName: c.CustomerName || '', FulfillmentType: o.FulfillmentType, OrderStatus: o.Status,
              TotalOrderedQty: round3(oItems.reduce((s, x) => s + Number(x.OrderedQty || 0), 0)),
              AvgDiscountPct: oItems.length ? round2(oItems.reduce((s, x) => s + Number(x.DiscountPct || 0), 0) / oItems.length) : 0,
              EstimatedSubtotal: estGross,
              ReleaseCount: rels.length,
              TotalVerifiedQty: round3(relItems.reduce((s, x) => s + Number(x.VerifiedKg || 0), 0)),
              FlaggedMismatchCount: relItems.filter((x) => x.IsFlagged).length,
              InvoiceCount: invs.length,
              InvoiceNo: invs.length ? invs.map((i) => i.InvoiceNo).join(', ') : null
            };
          });
        sql = 'SELECT TOP (50) OrderID, OrderNo, OrderDate, CustomerName, FulfillmentType, OrderStatus, TotalOrderedQty, AvgDiscountPct, EstimatedSubtotal, ReleaseCount, TotalVerifiedQty, FlaggedMismatchCount, InvoiceCount, InvoiceNo FROM dbo.vw_AI_Orders ' + whereClause + ' ORDER BY OrderDate DESC, OrderID DESC';
        summary = tl
          ? 'May ' + rows.length + ' customer order na nahanap. I-click ang row para buksan ang order.'
          : 'Found ' + rows.length + ' matching customer order(s). Click any row to open the order details.';
        linkTarget = { type: 'order', idField: 'OrderID' };
      }
    } else if (/\b(benta|sales|sale|pos|walk[\s-]?in|receipt|kita|revenue|magkano)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_AI_Sales')) {
        return refuse('Sales and POS views are restricted to Billing Clerk and Admin / Management (your role: ' + role + ').');
      }
      rows = st.Sale
        .sort((a, b) => String(b.SaleDate).localeCompare(String(a.SaleDate)) || b.SaleID - a.SaleID)
        .map((s) => {
          const c = s.CustomerID ? st.Customer.find((x) => x.CustomerID === s.CustomerID) : null;
          const items = st.SaleItem.filter((si) => si.SaleID === s.SaleID);
          const inv = st.Invoice.find((i) => i.SaleID === s.SaleID);
          return {
            SaleID: s.SaleID, ReceiptNo: s.ReceiptNo, SaleDate: toIsoDate(s.SaleDate),
            CustomerName: c ? c.CustomerName : 'Walk-In Customer', PaymentMethod: s.PaymentMethod,
            TotalQty: round3(items.reduce((sum, x) => sum + Number(x.WeightKg || 0), 0)),
            Subtotal: Number(s.Subtotal), VATAmount: Number(s.VATAmount),
            WithholdingTax: Number(s.WithholdingTax || 0), TotalAmount: Number(s.TotalAmount),
            LinkedInvoiceNo: inv ? inv.InvoiceNo : null
          };
        });
      sql = 'SELECT TOP (50) SaleID, ReceiptNo, SaleDate, CustomerName, PaymentMethod, TotalQty, Subtotal, VATAmount, WithholdingTax, TotalAmount, LinkedInvoiceNo FROM dbo.vw_AI_Sales ORDER BY SaleDate DESC, SaleID DESC';
      const total = round2(rows.reduce((s, r) => s + r.TotalAmount, 0));
      summary = tl
        ? 'May ' + rows.length + ' POS sale record na may kabuuang benta na ' + fmtPhp(total) + ' (VAT-inclusive).'
        : 'Showing ' + rows.length + ' POS sale record(s) totaling ' + fmtPhp(total) + ' (VAT-inclusive).';
      linkTarget = { type: 'sale', idField: 'SaleID' };
    } else if (/\b(top\s+customer|customers?|kliyente|clients?|government|dpwh|peza|vat[\s-]?exempt)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_AI_Invoices')) {
        return refuse('Customer billing summary views are not authorized for role "' + role + '".');
      }
      const vatExemptOnly = /\b(government|dpwh|peza|vat[\s-]?exempt)\b/i.test(ql);
      const balances = getAllInvoiceBalances(st);
      if (vatExemptOnly && aiHasView(role, 'vw_AI_Admin')) {
        rows = balances
          .filter((b) => b.IsVATExempt)
          .sort((a, b) => toIsoDate(b.InvoiceDate).localeCompare(toIsoDate(a.InvoiceDate)))
          .map((b) => ({
            InvoiceID: b.InvoiceID, InvoiceNo: b.InvoiceNo, DeliveryReceiptNo: b.DeliveryReceiptNo || null,
            CustomerID: b.CustomerID, CustomerCode: b.CustomerCode, CustomerName: b.CustomerName,
            VATRate: Number(b.VATRate), TotalAmount: Number(b.TotalAmount),
            InvoiceWithholdingTax: b.InvoiceWithholdingTax, RemainingBalance: b.RemainingBalance, PaymentStatus: b.PaymentStatus
          }));
        sql = 'SELECT TOP (50) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerID, CustomerCode, CustomerName, VATRate, TotalAmount, InvoiceWithholdingTax, RemainingBalance, PaymentStatus FROM dbo.vw_AI_Admin WHERE IsVATExempt = 1 ORDER BY InvoiceDate DESC';
        summary = 'Found ' + rows.length + ' VAT-Exempt (Government / Exempt) invoice record(s). Click any row to inspect.';
        linkTarget = { type: 'invoice', idField: 'InvoiceID' };
      } else {
        const custMap = new Map();
        for (const b of balances) {
          if (!custMap.has(b.CustomerID)) {
            custMap.set(b.CustomerID, {
              CustomerID: b.CustomerID, CustomerCode: b.CustomerCode, CustomerName: b.CustomerName,
              InvoiceCount: 0, TotalInvoiced: 0, TotalPaid: 0, TotalRemainingBalance: 0
            });
          }
          const e = custMap.get(b.CustomerID);
          e.InvoiceCount += 1;
          e.TotalInvoiced = round2(e.TotalInvoiced + Number(b.TotalAmount));
          e.TotalPaid = round2(e.TotalPaid + b.PaidTotal);
          e.TotalRemainingBalance = round2(e.TotalRemainingBalance + b.RemainingBalance);
        }
        rows = Array.from(custMap.values()).sort((a, b) => b.TotalInvoiced - a.TotalInvoiced);
        sql = 'SELECT TOP (25) CustomerID, CustomerCode, CustomerName, COUNT(*) AS InvoiceCount, SUM(TotalAmount) AS TotalInvoiced, SUM(PaidTotal) AS TotalPaid, SUM(RemainingBalance) AS TotalRemainingBalance FROM dbo.vw_AI_Invoices GROUP BY CustomerID, CustomerCode, CustomerName ORDER BY TotalInvoiced DESC';
        const total = round2(rows.reduce((s, r) => s + r.TotalInvoiced, 0));
        summary = tl
          ? 'Narito ang ' + rows.length + ' customer na naka-rank ayon sa kabuuang invoice (' + fmtPhp(total) + ').'
          : 'Showing ' + rows.length + ' customer(s) ranked by total invoiced volume (' + fmtPhp(total) + '). Click any row to open customer details.';
        linkTarget = { type: 'customer', idField: 'CustomerID' };
      }
    } else if (asksInventory) {
      const useWarehouseView = role === ROLES.WAREHOUSE;
      const today = todayIso();
      rows = st.SteelItem
        .filter((s) => s.IsActive)
        .sort((a, b) => Number(a.StockQty) - Number(b.StockQty))
        .map((s) => {
          const cat = st.ItemCategory.find((c) => c.CategoryID === s.CategoryID) || {};
          const activeB = st.StockBatch.filter((x) => x.ItemID === s.ItemID && Number(x.RemainingKg) > 0)
            .sort((a, b) => String(a.DateRecorded).localeCompare(String(b.DateRecorded)));
          const status = Number(s.StockQty) <= Number(s.ReorderLevel) ? 'Low Stock' : 'In Stock';
          if (useWarehouseView) {
            return {
              ItemID: s.ItemID, ItemCode: s.ItemCode, ItemName: s.ItemName, CategoryName: cat.CategoryName || '',
              BillingUnit: s.BillingUnit, NominalSize: s.NominalSize, ScheduleGauge: s.ScheduleGauge,
              EndType: s.EndType, LengthM: s.LengthM, StandardWeightKg: s.StandardWeightKg,
              StockQty: Number(s.StockQty), ReorderLevel: Number(s.ReorderLevel), StockStatus: status,
              ActiveBatchCount: activeB.length, OldestActiveBatchNo: activeB[0] ? activeB[0].BatchNo : null
            };
          }
          const pr = getActivePriceForDate(st, s.ItemID, today);
          const rate = pr ? Number(pr.UnitPrice) : 0;
          return {
            ItemID: s.ItemID, ItemCode: s.ItemCode, ItemName: s.ItemName, CategoryName: cat.CategoryName || '',
            BillingUnit: s.BillingUnit, NominalSize: s.NominalSize, ScheduleGauge: s.ScheduleGauge,
            StockQty: Number(s.StockQty), ReorderLevel: Number(s.ReorderLevel), StockStatus: status,
            ActiveBatchCount: activeB.length, CurrentUnitPrice: rate, EstimatedStockValue: round2(Number(s.StockQty) * rate)
          };
        });
      sql = useWarehouseView
        ? 'SELECT TOP (50) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, EndType, LengthM, StandardWeightKg, StockQty, ReorderLevel, StockStatus, ActiveBatchCount, OldestActiveBatchNo FROM dbo.vw_AI_Warehouse WHERE IsActive = 1 ORDER BY StockQty ASC'
        : 'SELECT TOP (50) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, StockQty, ReorderLevel, StockStatus, ActiveBatchCount, CurrentUnitPrice, EstimatedStockValue FROM dbo.vw_AI_Inventory WHERE IsActive = 1 ORDER BY StockQty ASC';
      summary = tl
        ? 'May ' + rows.length + ' aktibong steel item sa imbentaryo na may kabuuang stock na ' + fmtDualUnitSummary(rows, 'StockQty') + '.'
        : 'Showing ' + rows.length + ' active steel item(s) totaling ' + fmtDualUnitSummary(rows, 'StockQty') + ' on hand.';
      linkTarget = { type: 'item', idField: 'ItemID' };
    } else if (/\b(invoice|invoices|resibo|bill|billing|singil)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_AI_Invoices')) {
        return refuse('Invoice query views are not authorized for role "' + role + '".');
      }
      rows = getAllInvoiceBalances(st)
        .sort((a, b) => toIsoDate(b.InvoiceDate).localeCompare(toIsoDate(a.InvoiceDate)) || b.InvoiceID - a.InvoiceID)
        .map((b) => ({
          InvoiceID: b.InvoiceID, InvoiceNo: b.InvoiceNo, DeliveryReceiptNo: b.DeliveryReceiptNo || null,
          CustomerID: b.CustomerID, CustomerName: b.CustomerName, DRDate: b.DRDate ? toIsoDate(b.DRDate) : null,
          InvoiceDate: toIsoDate(b.InvoiceDate), DueDate: toIsoDate(b.DueDate), TotalAmount: Number(b.TotalAmount),
          InvoiceWithholdingTax: b.InvoiceWithholdingTax, PaidTotal: b.PaidTotal,
          RemainingBalance: b.RemainingBalance, DaysOverdue: b.DaysOverdue, PaymentStatus: b.PaymentStatus
        }));
      sql = 'SELECT TOP (50) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerID, CustomerName, DRDate, InvoiceDate, DueDate, TotalAmount, InvoiceWithholdingTax, PaidTotal, RemainingBalance, DaysOverdue, PaymentStatus FROM dbo.vw_AI_Invoices ORDER BY InvoiceDate DESC, InvoiceID DESC';
      const total = round2(rows.reduce((s, r) => s + r.TotalAmount, 0));
      summary = tl
        ? 'Narito ang ' + rows.length + ' invoice (kabuuang halaga: ' + fmtPhp(total) + '). I-click ang row para buksan.'
        : 'Showing ' + rows.length + ' invoice(s) totaling ' + fmtPhp(total) + '. Click any row to open the invoice.';
      linkTarget = { type: 'invoice', idField: 'InvoiceID' };
    } else {
      const queryId = logAIQuery(st, user.userId, q, null, false, null);
      return resp(200, {
        queryId,
        blocked: false,
        wasExecuted: false,
        summary: tl
          ? 'Paumanhin, hindi ko matukoy ang eksaktong read-only query para sa tanong na iyon sa ilalim ng role mo (' + role + '). Subukan ang isa sa mga starter question sa ibaba.'
          : 'I could not safely map that question to an authorized read-only query for your role (' + role + '). Try one of the suggested starter questions for your role.',
        sql: null,
        columns: [],
        rows: [],
        linkTarget: { type: null, idField: null }
      });
    }

    const queryId = logAIQuery(st, user.userId, q, sql, true, rows.length);
    const columns = rows.length ? Object.keys(rows[0]) : [];
    return resp(200, { queryId, blocked: false, wasExecuted: true, summary, sql, columns, rows, rowCount: rows.length, linkTarget });
  }

  /* ---------- Main Request Dispatcher ---------- */
  function handle(method, rawUrl, body, token) {
    const m = String(method || 'GET').toUpperCase();
    const { path, query } = parseUrl(rawUrl);
    const st = loadState();
    const b = body && typeof body === 'object' ? body : {};

    try {
      // Public Auth endpoints
      if (m === 'POST' && path === '/api/auth/login') {
        const username = String(b.username || '').trim().toLowerCase();
        const password = String(b.password || '');
        const u = st.UserAccount.find((x) => String(x.Username).toLowerCase() === username);
        const expected = st._passwords && u ? st._passwords[u.Username] : null;
        if (!u || !expected || expected !== password) {
          return resp(401, { error: 'Invalid username or password.' });
        }
        if (!u.IsActive) {
          return resp(403, { error: 'This account has been deactivated. Contact Admin / Management.' });
        }
        u.LastLoginAt = new Date().toISOString();
        saveState(st);
        const newToken = 'kb_static_' + Math.random().toString(36).slice(2) + '_' + Date.now().toString(36);
        const sessions = loadSessions();
        sessions[newToken] = { userId: u.UserID, createdAt: Date.now(), lastActivityAt: Date.now() };
        saveSessions(sessions);
        return resp(200, {
          token: newToken,
          timeoutMinutes: 15,
          user: {
            userId: u.UserID,
            username: u.Username,
            fullName: u.FullName,
            roleId: u.RoleID,
            roleName: getRoleName(st, u.RoleID),
            mustChangePassword: Boolean(u.MustChangePassword)
          }
        });
      }

      if (m === 'POST' && path === '/api/auth/logout') {
        if (token) {
          const sessions = loadSessions();
          delete sessions[token];
          saveSessions(sessions);
        }
        return resp(200, { message: 'Logged out successfully.' });
      }

      // Authenticated endpoints
      const auth = getAuthUser(st, token, path);
      if (auth.error) return auth.error;
      const user = auth.user;

      if (m === 'GET' && path === '/api/auth/me') {
        return resp(200, { user, expiresAt: new Date(auth.session.lastActivityAt + IDLE_MS).toISOString(), timeoutMinutes: 15 });
      }

      if (m === 'POST' && path === '/api/auth/change-password') {
        const cur = String(b.currentPassword || '');
        const nextPwd = String(b.newPassword || '');
        const u = st.UserAccount.find((x) => x.UserID === user.userId);
        if (!st._passwords || st._passwords[u.Username] !== cur) {
          return resp(400, { error: 'Current password is incorrect.' });
        }
        if (nextPwd.length < 8) {
          return resp(400, { error: 'New password must be at least 8 characters long.' });
        }
        st._passwords[u.Username] = nextPwd;
        u.MustChangePassword = false;
        logAudit(st, user.userId, 'UserAccount', u.UserID, 'Update', { MustChangePassword: true }, { MustChangePassword: false });
        saveState(st);
        return resp(200, {
          message: 'Password updated successfully.',
          user: { ...user, mustChangePassword: false }
        });
      }

      /* ---------- NOTIFICATIONS ---------- */
      if (m === 'GET' && path === '/api/notifications') {
        const list = st.Notification
          .filter((n) => user.roleName === ROLES.ADMIN || Number(n.RoleID) === Number(user.roleId))
          .map((n) => ({ ...n, RoleName: getRoleName(st, n.RoleID) }))
          .sort((a, b) => Number(a.IsRead) - Number(b.IsRead) || String(b.CreatedAt).localeCompare(String(a.CreatedAt)));
        return resp(200, { unreadCount: list.filter((n) => !n.IsRead).length, notifications: list });
      }

      if (m === 'PATCH' && path === '/api/notifications/read-all') {
        st.Notification.forEach((n) => {
          if (user.roleName === ROLES.ADMIN || Number(n.RoleID) === Number(user.roleId)) n.IsRead = true;
        });
        saveState(st);
        return resp(200, { message: 'All notifications marked as read.' });
      }

      let match;
      if (m === 'PATCH' && (match = path.match(/^\/api\/notifications\/(\d+)\/read$/))) {
        const nid = Number(match[1]);
        const n = st.Notification.find((x) => x.NotificationID === nid);
        if (!n) return resp(404, { error: 'Notification not found.' });
        if (user.roleName !== ROLES.ADMIN && Number(n.RoleID) !== Number(user.roleId)) {
          return resp(403, { error: 'You cannot modify notifications for another role.' });
        }
        n.IsRead = true;
        saveState(st);
        return resp(200, { NotificationID: nid, IsRead: true });
      }

      /* ---------- DASHBOARD ---------- */
      if (m === 'GET' && path === '/api/dashboard') {
        const today = todayIso();
        const thirtyDaysAgo = addDaysIso(today, -30);
        const balances = getAllInvoiceBalances(st);
        const aging = getReceivablesAgingRows(st);
        const totalRec = round2(balances.reduce((s, x) => s + Math.max(0, x.RemainingBalance), 0));
        const openInvoiceCount = balances.filter((x) => x.RemainingBalance > 0).length;
        const overdueInvs = balances.filter((x) => x.PaymentStatus === 'Overdue');
        const overdueAmt = round2(overdueInvs.reduce((s, x) => s + x.RemainingBalance, 0));
        const totalCollected = round2(balances.reduce((s, x) => s + x.PaidTotal, 0));
        const totalEWT = round2(balances.reduce((s, x) => s + x.WithholdingTotal, 0));
        const openDisputes = st.BillingDispute.filter((d) => d.Status === 'Open').length;

        const activeItems = st.SteelItem.filter((s) => s.IsActive);
        const totalStockPieces = round3(activeItems.filter((i) => i.BillingUnit === 'Piece').reduce((s, i) => s + Number(i.StockQty || 0), 0));
        const totalStockKg = round3(activeItems.filter((i) => i.BillingUnit === 'Kg').reduce((s, i) => s + Number(i.StockQty || 0), 0));
        const lowStockCount = activeItems.filter((i) => Number(i.StockQty) <= Number(i.ReorderLevel)).length;
        const activeBatches = st.StockBatch.filter((x) => Number(x.RemainingKg) > 0).length;

        const pendingOrders = st.CustomerOrder.filter((o) => o.Status === 'Pending').length;
        const releasedOrders = st.CustomerOrder.filter((o) => o.Status === 'Released').length;
        const flaggedCount = st.ReleaseItem.filter((ri) => ri.IsFlagged).length;
        const readyReleasesCount = getReadyToInvoiceReleases(st).length;

        const todaySales = round2(
          st.Invoice.filter((i) => i.OrderID && toIsoDate(i.InvoiceDate) === today).reduce((s, i) => s + Number(i.TotalAmount || 0), 0) +
          st.Sale.filter((x) => toIsoDate(x.SaleDate) === today).reduce((s, x) => s + Number(x.TotalAmount || 0), 0)
        );
        const sales30d = round2(
          st.Invoice.filter((i) => i.OrderID && toIsoDate(i.InvoiceDate) >= thirtyDaysAgo).reduce((s, i) => s + Number(i.TotalAmount || 0), 0) +
          st.Sale.filter((x) => toIsoDate(x.SaleDate) >= thirtyDaysAgo).reduce((s, x) => s + Number(x.TotalAmount || 0), 0)
        );

        let kpis = [];
        if (user.roleName === ROLES.ADMIN) {
          kpis = [
            { key: 'totalReceivables', label: 'Total Receivables', value: totalRec, format: 'peso', subtext: openInvoiceCount + ' open invoice(s)', tone: 'navy', targetScreen: 'receivables' },
            { key: 'overdueInvoices', label: 'Overdue Receivables', value: overdueAmt, format: 'peso', subtext: overdueInvs.length + ' overdue invoice(s)', tone: overdueInvs.length ? 'crimson' : 'emerald', targetScreen: 'receivables' },
            { key: 'sales30d', label: '30-Day Gross Sales', value: sales30d, format: 'peso', subtext: 'Today: ' + fmtPhp(todaySales), tone: 'copper', targetScreen: 'reports' },
            { key: 'totalStockPipes', label: 'Pipes in Stock', value: totalStockPieces, format: 'pcs', subtext: totalStockKg.toLocaleString('en-PH', { maximumFractionDigits: 1 }) + ' kg scrap • ' + activeBatches + ' FIFO batches', tone: 'navy', targetScreen: 'inventory' },
            { key: 'lowStockItems', label: 'Low-Stock Alerts', value: lowStockCount, format: 'number', subtext: 'Out of ' + activeItems.length + ' active items', tone: lowStockCount ? 'amber' : 'emerald', targetScreen: 'inventory' },
            { key: 'flaggedMismatches', label: 'Flagged Mismatches & Disputes', value: flaggedCount + openDisputes, format: 'number', subtext: flaggedCount + ' weight • ' + openDisputes + ' open dispute', tone: (flaggedCount + openDisputes) ? 'crimson' : 'emerald', targetScreen: 'disputes' }
          ];
        } else if (user.roleName === ROLES.BILLING) {
          kpis = [
            { key: 'pendingOrders', label: 'Pending Orders', value: pendingOrders, format: 'number', subtext: 'Awaiting warehouse release', tone: 'navy', targetScreen: 'orders' },
            { key: 'flaggedMismatches', label: 'Flagged Qty/Weight Mismatches', value: flaggedCount, format: 'number', subtext: releasedOrders + ' release(s) pending verification', tone: flaggedCount ? 'crimson' : 'emerald', targetScreen: 'verify-quantity' },
            { key: 'readyToInvoice', label: 'Ready to Invoice (DRs)', value: readyReleasesCount, format: 'number', subtext: 'Verified uninvoiced delivery receipt(s)', tone: 'copper', targetScreen: 'invoices' },
            { key: 'sales30d', label: '30-Day Gross Sales', value: sales30d, format: 'peso', subtext: 'Today: ' + fmtPhp(todaySales), tone: 'emerald', targetScreen: 'pos' },
            { key: 'overdueInvoices', label: 'Overdue Invoices', value: overdueInvs.length, format: 'number', subtext: fmtPhp(overdueAmt) + ' past due', tone: overdueInvs.length ? 'amber' : 'emerald', targetScreen: 'receivables' }
          ];
        } else if (user.roleName === ROLES.ACCOUNTING) {
          kpis = [
            { key: 'totalReceivables', label: 'Total Open Receivables', value: totalRec, format: 'peso', subtext: openInvoiceCount + ' unpaid/partial invoice(s)', tone: 'navy', targetScreen: 'receivables' },
            { key: 'overdueAmount', label: 'Overdue Balance', value: overdueAmt, format: 'peso', subtext: overdueInvs.length + ' overdue invoice(s)', tone: overdueInvs.length ? 'crimson' : 'emerald', targetScreen: 'receivables' },
            { key: 'totalCollected', label: 'Total Collections Posted', value: totalCollected, format: 'peso', subtext: 'Cash, Check, PDC, Bank, GCash/Maya & Other', tone: 'emerald', targetScreen: 'receivables' },
            { key: 'totalEWT', label: 'Total Withholding Tax (EWT)', value: totalEWT, format: 'peso', subtext: 'BIR Form 2307 credits applied', tone: 'copper', targetScreen: 'receivables' },
            { key: 'openDisputes', label: 'Open Billing Disputes', value: openDisputes, format: 'number', subtext: st.BillingDispute.length + ' total recorded disputes', tone: openDisputes ? 'amber' : 'emerald', targetScreen: 'disputes' }
          ];
        } else {
          kpis = [
            { key: 'totalStockPipes', label: 'Pipes in Stock', value: totalStockPieces, format: 'pcs', subtext: totalStockKg.toLocaleString('en-PH', { maximumFractionDigits: 1 }) + ' kg scrap across ' + activeItems.length + ' items', tone: 'navy', targetScreen: 'inventory' },
            { key: 'lowStockItems', label: 'Low-Stock Items', value: lowStockCount, format: 'number', subtext: 'At or below reorder level', tone: lowStockCount ? 'crimson' : 'emerald', targetScreen: 'inventory' },
            { key: 'activeBatches', label: 'Active FIFO Batches', value: activeBatches, format: 'number', subtext: 'Oldest-first stock queues', tone: 'copper', targetScreen: 'inventory' },
            { key: 'pendingOrders', label: 'Pending Orders to Release', value: pendingOrders, format: 'number', subtext: 'Ready for warehouse dispatch', tone: 'amber', targetScreen: 'inventory' },
            { key: 'flaggedMismatches', label: 'Weight Mismatches', value: flaggedCount, format: 'number', subtext: 'Awaiting billing reconciliation', tone: flaggedCount ? 'crimson' : 'emerald', targetScreen: 'inventory' }
          ];
        }

        const charts = {};
        if (user.roleName === ROLES.ADMIN || user.roleName === ROLES.BILLING) {
          const dateMap = new Map();
          for (const i of st.Invoice) {
            if (!i.OrderID) continue;
            const d = toIsoDate(i.InvoiceDate);
            if (!dateMap.has(d)) dateMap.set(d, { date: d, label: formatShortDate(d), invoiced: 0, pos: 0, total: 0 });
            const e = dateMap.get(d);
            e.invoiced = round2(e.invoiced + Number(i.TotalAmount));
            e.total = round2(e.invoiced + e.pos);
          }
          for (const s of st.Sale) {
            const d = toIsoDate(s.SaleDate);
            if (!dateMap.has(d)) dateMap.set(d, { date: d, label: formatShortDate(d), invoiced: 0, pos: 0, total: 0 });
            const e = dateMap.get(d);
            e.pos = round2(e.pos + Number(s.TotalAmount));
            e.total = round2(e.invoiced + e.pos);
          }
          charts.salesTrend = Array.from(dateMap.values()).sort((a, b) => a.date.localeCompare(b.date)).slice(-14);
        }

        if ([ROLES.ADMIN, ROLES.ACCOUNTING, ROLES.BILLING].includes(user.roleName)) {
          const bucketOrder = ['Current', '1-30 Days', '31-60 Days', '61-90 Days', '90+ Days'];
          charts.agingBuckets = bucketOrder.map((lbl) => {
            const mRows = aging.filter((r) => r.AgingBucket === lbl);
            return { label: lbl, amount: round2(mRows.reduce((s, r) => s + r.RemainingBalance, 0)), count: mRows.length };
          });
        }

        if (user.roleName === ROLES.ADMIN || user.roleName === ROLES.ACCOUNTING) {
          const custRecMap = new Map();
          for (const r of aging) {
            if (!custRecMap.has(r.CustomerID)) {
              custRecMap.set(r.CustomerID, { customerId: r.CustomerID, code: r.CustomerCode, label: r.CustomerName, amount: 0, overdueAmount: 0, count: 0 });
            }
            const e = custRecMap.get(r.CustomerID);
            e.amount = round2(e.amount + r.RemainingBalance);
            if (r.DaysOverdue > 0) e.overdueAmount = round2(e.overdueAmount + r.RemainingBalance);
            e.count += 1;
          }
          charts.customerReceivables = Array.from(custRecMap.values()).sort((a, b) => b.amount - a.amount).slice(0, 8);

          const pmMap = new Map();
          for (const p of st.Payment) {
            if (!pmMap.has(p.PaymentMethod)) pmMap.set(p.PaymentMethod, { label: p.PaymentMethod, amount: 0, count: 0 });
            const e = pmMap.get(p.PaymentMethod);
            e.amount = round2(e.amount + Number(p.AmountReceived));
            e.count += 1;
          }
          for (const s of st.Sale) {
            if (!pmMap.has(s.PaymentMethod)) pmMap.set(s.PaymentMethod, { label: s.PaymentMethod, amount: 0, count: 0 });
            const e = pmMap.get(s.PaymentMethod);
            e.amount = round2(e.amount + Number(s.TotalAmount));
            e.count += 1;
          }
          charts.paymentMethods = Array.from(pmMap.values()).sort((a, b) => b.amount - a.amount);
        }

        if ([ROLES.ADMIN, ROLES.WAREHOUSE, ROLES.BILLING].includes(user.roleName)) {
          charts.stockLevels = activeItems
            .map((s) => ({
              itemId: s.ItemID,
              code: s.ItemCode,
              name: s.ItemName,
              billingUnit: s.BillingUnit,
              unitLabel: unitLabel(s.BillingUnit),
              stockQty: Number(s.StockQty),
              reorderLevel: Number(s.ReorderLevel),
              isLowStock: Number(s.StockQty) <= Number(s.ReorderLevel),
              _ratio: Number(s.ReorderLevel) > 0 ? Number(s.StockQty) / Number(s.ReorderLevel) : 999
            }))
            .sort((a, b) => a._ratio - b._ratio || a.stockQty - b.stockQty)
            .slice(0, 8)
            .map(({ _ratio, ...rest }) => rest);
        }

        let recentActivity = [];
        if (user.roleName === ROLES.ADMIN) {
          recentActivity = st.AuditLog.slice(-8).reverse().map((a) => {
            const u = st.UserAccount.find((x) => x.UserID === a.UserID) || {};
            return { ...a, ActorName: u.FullName || '', ActorRole: getRoleName(st, u.RoleID), FullName: u.FullName || '' };
          });
        } else if (user.roleName === ROLES.BILLING) {
          recentActivity = [...st.CustomerOrder]
            .sort((a, b) => toIsoDate(b.OrderDate).localeCompare(toIsoDate(a.OrderDate)) || b.OrderID - a.OrderID)
            .slice(0, 8)
            .map((o) => {
              const c = st.Customer.find((x) => x.CustomerID === o.CustomerID) || {};
              return { OrderID: o.OrderID, OrderNo: o.OrderNo, OrderDate: o.OrderDate, Status: o.Status, FulfillmentType: o.FulfillmentType, CustomerName: c.CustomerName || '' };
            });
        } else if (user.roleName === ROLES.ACCOUNTING) {
          recentActivity = [...st.Payment]
            .sort((a, b) => toIsoDate(b.PaymentDate).localeCompare(toIsoDate(a.PaymentDate)) || b.PaymentID - a.PaymentID)
            .slice(0, 8)
            .map((p) => {
              const i = st.Invoice.find((x) => x.InvoiceID === p.InvoiceID) || {};
              const c = st.Customer.find((x) => x.CustomerID === i.CustomerID) || {};
              return { PaymentID: p.PaymentID, PaymentDate: p.PaymentDate, AmountReceived: Number(p.AmountReceived), WithholdingTax: Number(p.WithholdingTax), PaymentMethod: p.PaymentMethod, InvoiceID: i.InvoiceID, InvoiceNo: i.InvoiceNo || '', CustomerName: c.CustomerName || '' };
            });
        } else {
          recentActivity = [...st.InventoryMovement]
            .sort((a, b) => String(b.MovedAt).localeCompare(String(a.MovedAt)) || b.MovementID - a.MovementID)
            .slice(0, 8)
            .map((mv) => {
              const s = st.SteelItem.find((x) => x.ItemID === mv.ItemID) || {};
              const sb = mv.BatchID ? st.StockBatch.find((x) => x.BatchID === mv.BatchID) : null;
              return { MovementID: mv.MovementID, MovementType: mv.MovementType, QuantityKg: Number(mv.QuantityKg), ReferenceNo: mv.ReferenceNo, MovedAt: mv.MovedAt, ItemID: mv.ItemID, ItemCode: s.ItemCode || '', ItemName: s.ItemName || '', BillingUnit: s.BillingUnit || 'Piece', BatchNo: sb ? sb.BatchNo : null };
            });
        }

        const notifications = st.Notification
          .filter((n) => user.roleName === ROLES.ADMIN || Number(n.RoleID) === Number(user.roleId))
          .map((n) => ({ ...n, RoleName: getRoleName(st, n.RoleID) }))
          .sort((a, b) => Number(a.IsRead) - Number(b.IsRead) || String(b.CreatedAt).localeCompare(String(a.CreatedAt)))
          .slice(0, 15);

        return resp(200, {
          role: user.roleName,
          kpis,
          notifications,
          unreadCount: notifications.filter((n) => !n.IsRead).length,
          charts,
          recentActivity
        });
      }

      /* ---------- CUSTOMERS ---------- */
      if (m === 'GET' && path === '/api/customers') {
        const deny = requireRoles(user, [ROLES.BILLING, ROLES.ACCOUNTING, ROLES.ADMIN]);
        if (deny) return deny;
        const balances = getAllInvoiceBalances(st);
        const q = String(query.q || '').trim().toLowerCase();
        const activeFilter = String(query.active || 'all').toLowerCase();
        const customers = st.Customer
          .filter((c) => {
            if (['1', 'true', 'active'].includes(activeFilter)) { if (!c.IsActive) return false; }
            else if (['0', 'false', 'inactive'].includes(activeFilter)) { if (c.IsActive) return false; }
            if (q && !(String(c.CustomerCode).toLowerCase().includes(q) || String(c.CustomerName).toLowerCase().includes(q) || String(c.ContactPerson || '').toLowerCase().includes(q) || String(c.TIN || '').toLowerCase().includes(q) || String(c.Email || '').toLowerCase().includes(q))) return false;
            return true;
          })
          .map((c) => {
            const cInvs = balances.filter((i) => i.CustomerID === c.CustomerID);
            const unpaid = round2(cInvs.filter((i) => i.RemainingBalance > 0).reduce((s, i) => s + i.RemainingBalance, 0));
            const overdueBal = round2(cInvs.filter((i) => i.RemainingBalance > 0 && i.DaysOverdue > 0).reduce((s, i) => s + i.RemainingBalance, 0));
            return {
              ...c,
              CreditLimit: c.CreditLimit === null || c.CreditLimit === undefined ? null : Number(c.CreditLimit),
              CurrentUnpaidBalance: unpaid,
              OverdueBalance: overdueBal,
              OpenInvoiceCount: cInvs.filter((i) => i.RemainingBalance > 0).length,
              OverdueInvoiceCount: cInvs.filter((i) => i.RemainingBalance > 0 && i.DaysOverdue > 0).length
            };
          })
          .sort((a, b) => Number(b.IsActive) - Number(a.IsActive) || a.CustomerName.localeCompare(b.CustomerName));

        const activeCount = customers.filter((c) => c.IsActive).length;
        const vatExemptCount = customers.filter((c) => c.IsVATExempt).length;
        const totalUnpaidBalance = round2(customers.reduce((s, c) => s + c.CurrentUnpaidBalance, 0));
        const summary = {
          total: customers.length,
          activeCount,
          inactiveCount: customers.length - activeCount,
          vatExemptCount,
          noFixedLimitCount: customers.filter((c) => c.CreditLimit === null || c.CreditLimit === undefined).length,
          totalUnpaidBalance,
          totalOverdueBalance: round2(customers.reduce((s, c) => s + c.OverdueBalance, 0)),
          // Legacy aliases
          active: activeCount,
          vatExempt: vatExemptCount,
          totalUnpaid: totalUnpaidBalance
        };
        return resp(200, { customers, summary });
      }

      if (m === 'GET' && (match = path.match(/^\/api\/customers\/(\d+)$/))) {
        const deny = requireRoles(user, [ROLES.BILLING, ROLES.ACCOUNTING, ROLES.ADMIN]);
        if (deny) return deny;
        const cid = Number(match[1]);
        const c = st.Customer.find((x) => x.CustomerID === cid);
        if (!c) return resp(404, { error: 'Customer not found.' });
        const invs = getAllInvoiceBalances(st)
          .filter((i) => i.CustomerID === cid)
          .sort((a, b) => toIsoDate(b.InvoiceDate).localeCompare(toIsoDate(a.InvoiceDate)) || b.InvoiceID - a.InvoiceID);
        const ords = st.CustomerOrder
          .filter((o) => o.CustomerID === cid)
          .sort((a, b) => toIsoDate(b.OrderDate).localeCompare(toIsoDate(a.OrderDate)) || b.OrderID - a.OrderID)
          .map((o) => {
            const oItems = st.OrderItem.filter((oi) => oi.OrderID === o.OrderID);
            const oInvs = st.Invoice.filter((i) => i.OrderID === o.OrderID).sort((a, b) => a.InvoiceID - b.InvoiceID);
            const estTotal = round2(oItems.reduce((sum, oi) => {
              const p = st.PriceList.find((x) => x.PriceID === oi.PriceID);
              const net = round2(Number(p ? p.UnitPrice : 0) * (1 - Number(oi.DiscountPct || 0) / 100));
              return sum + round2(Number(oi.OrderedQty || 0) * net);
            }, 0));
            return {
              ...o,
              ItemCount: oItems.length,
              TotalOrderedQty: round3(oItems.reduce((s, x) => s + Number(x.OrderedQty || 0), 0)),
              EstimatedTotal: estTotal,
              InvoiceCount: oInvs.length,
              InvoiceID: oInvs.length ? oInvs[oInvs.length - 1].InvoiceID : null,
              InvoiceNo: oInvs.length ? oInvs.map((i) => i.InvoiceNo).join(', ') : null
            };
          });
        const unpaid = round2(invs.filter((i) => i.RemainingBalance > 0).reduce((s, i) => s + i.RemainingBalance, 0));
        const overdueBal = round2(invs.filter((i) => i.RemainingBalance > 0 && i.DaysOverdue > 0).reduce((s, i) => s + i.RemainingBalance, 0));
        const orders = ords.slice(0, 20);
        const invoices = invs.slice(0, 20);
        return resp(200, {
          customer: {
            ...c,
            CreditLimit: c.CreditLimit === null || c.CreditLimit === undefined ? null : Number(c.CreditLimit),
            CurrentUnpaidBalance: unpaid,
            OverdueBalance: overdueBal,
            OpenInvoiceCount: invs.filter((i) => i.RemainingBalance > 0).length,
            TotalInvoiceCount: invs.length
          },
          orders,
          invoices,
          recentOrders: orders,
          recentInvoices: invoices
        });
      }

      if (m === 'POST' && path === '/api/customers') {
        const deny = requireRoles(user, [ROLES.BILLING]);
        if (deny) return deny;
        const name = cleanStr(pick(b, 'CustomerName', 'customerName'), 150);
        if (!name) return resp(400, { error: 'Customer name is required.' });
        const rawTerms = pick(b, 'CreditTermDays', 'creditTermDays');
        const terms = rawTerms === undefined || rawTerms === null || rawTerms === '' ? 0 : Number(rawTerms);
        if (!ALLOWED_TERMS.has(terms)) return resp(400, { error: 'CreditTermDays must be 0, 15, 30, or 60.' });
        const rawLim = pick(b, 'CreditLimit', 'creditLimit');
        let creditLimit = null;
        if (rawLim !== undefined && rawLim !== null && String(rawLim).trim() !== '') {
          const parsed = Number(rawLim);
          if (!Number.isFinite(parsed) || parsed < 0) return resp(400, { error: 'CreditLimit must be a non-negative number or left blank for no fixed limit.' });
          creditLimit = round2(parsed);
        }
        const code = cleanStr(pick(b, 'CustomerCode', 'customerCode'), 20) || nextSeqCode(st.Customer, 'CustomerCode', 'CUST-');
        if (st.Customer.some((x) => x.CustomerCode.toLowerCase() === code.toLowerCase())) {
          return resp(409, { error: 'A customer with this Customer Code already exists.' });
        }
        const created = {
          CustomerID: nextId(st.Customer, 'CustomerID'),
          CustomerCode: code,
          CustomerName: name,
          ContactPerson: cleanStr(pick(b, 'ContactPerson', 'contactPerson'), 100),
          ContactNumber: cleanStr(pick(b, 'ContactNumber', 'contactNumber'), 30),
          Email: cleanStr(pick(b, 'Email', 'email'), 100),
          Address: cleanStr(pick(b, 'Address', 'address'), 255),
          TIN: cleanStr(pick(b, 'TIN', 'tin'), 30),
          CreditTermDays: terms,
          CreditLimit: creditLimit,
          IsVATExempt: parseBool(pick(b, 'IsVATExempt', 'isVATExempt', 'isVatExempt'), false),
          IsActive: true
        };
        st.Customer.push(created);
        logAudit(st, user.userId, 'Customer', created.CustomerID, 'Insert', null, created);
        saveState(st);
        return resp(201, { customer: { ...created, CurrentUnpaidBalance: 0, OverdueBalance: 0, OpenInvoiceCount: 0 } });
      }

      if (m === 'PUT' && (match = path.match(/^\/api\/customers\/(\d+)$/))) {
        const deny = requireRoles(user, [ROLES.BILLING]);
        if (deny) return deny;
        const cid = Number(match[1]);
        const c = st.Customer.find((x) => x.CustomerID === cid);
        if (!c) return resp(404, { error: 'Customer not found.' });
        const old = clone(c);
        const name = cleanStr(pick(b, 'CustomerName', 'customerName'), 150);
        if (name) c.CustomerName = name;
        const code = cleanStr(pick(b, 'CustomerCode', 'customerCode'), 20);
        if (code) c.CustomerCode = code;
        if (pick(b, 'ContactPerson', 'contactPerson') !== undefined) c.ContactPerson = cleanStr(pick(b, 'ContactPerson', 'contactPerson'), 100);
        if (pick(b, 'ContactNumber', 'contactNumber') !== undefined) c.ContactNumber = cleanStr(pick(b, 'ContactNumber', 'contactNumber'), 30);
        if (pick(b, 'Email', 'email') !== undefined) c.Email = cleanStr(pick(b, 'Email', 'email'), 100);
        if (pick(b, 'Address', 'address') !== undefined) c.Address = cleanStr(pick(b, 'Address', 'address'), 255);
        if (pick(b, 'TIN', 'tin') !== undefined) c.TIN = cleanStr(pick(b, 'TIN', 'tin'), 30);
        const terms = pick(b, 'CreditTermDays', 'creditTermDays');
        if (terms !== undefined) {
          const t = Number(terms);
          if (!ALLOWED_TERMS.has(t)) return resp(400, { error: 'CreditTermDays must be 0, 15, 30, or 60.' });
          c.CreditTermDays = t;
        }
        const rawLim = pick(b, 'CreditLimit', 'creditLimit');
        if (rawLim !== undefined) {
          if (rawLim === null || String(rawLim).trim() === '') {
            c.CreditLimit = null;
          } else {
            const parsed = Number(rawLim);
            if (!Number.isFinite(parsed) || parsed < 0) return resp(400, { error: 'CreditLimit must be a non-negative number or left blank.' });
            c.CreditLimit = round2(parsed);
          }
        }
        const vatEx = pick(b, 'IsVATExempt', 'isVATExempt', 'isVatExempt');
        if (vatEx !== undefined) c.IsVATExempt = parseBool(vatEx, false);
        const activeVal = pick(b, 'IsActive', 'isActive');
        if (activeVal !== undefined) c.IsActive = parseBool(activeVal, true);
        logAudit(st, user.userId, 'Customer', c.CustomerID, 'Update', old, c);
        saveState(st);
        return resp(200, { customer: c });
      }

      if (m === 'PATCH' && (match = path.match(/^\/api\/customers\/(\d+)\/status$/))) {
        const deny = requireRoles(user, [ROLES.BILLING]);
        if (deny) return deny;
        const cid = Number(match[1]);
        const c = st.Customer.find((x) => x.CustomerID === cid);
        if (!c) return resp(404, { error: 'Customer not found.' });
        const oldActive = c.IsActive;
        const nextActive = pick(b, 'IsActive', 'isActive');
        c.IsActive = nextActive !== undefined ? parseBool(nextActive, true) : !c.IsActive;
        logAudit(st, user.userId, 'Customer', c.CustomerID, 'Update', { CustomerCode: c.CustomerCode, IsActive: oldActive }, { CustomerCode: c.CustomerCode, IsActive: c.IsActive });
        saveState(st);
        return resp(200, { customer: c });
      }

      if (m === 'POST' && path === '/api/customers/import') {
        const deny = requireRoles(user, [ROLES.BILLING]);
        if (deny) return deny;
        const rows = Array.isArray(b.customers) ? b.customers : (Array.isArray(b) ? b : []);
        if (!rows.length) return resp(400, { error: 'Provide a non-empty array of customers to import.' });
        const imported = [];
        const errors = [];
        rows.forEach((r, idx) => {
          const name = cleanStr(pick(r, 'CustomerName', 'customerName'), 150);
          if (!name) { errors.push({ row: idx + 1, customerName: '', error: 'Customer name is required.' }); return; }
          const code = cleanStr(pick(r, 'CustomerCode', 'customerCode'), 20) || nextSeqCode(st.Customer, 'CustomerCode', 'CUST-');
          if (st.Customer.some((x) => x.CustomerCode.toLowerCase() === code.toLowerCase())) {
            errors.push({ row: idx + 1, customerCode: code, customerName: name, error: 'Duplicate CustomerCode skipped.' });
            return;
          }
          const rawTerms = Number(pick(r, 'CreditTermDays', 'creditTermDays') || 0);
          const terms = ALLOWED_TERMS.has(rawTerms) ? rawTerms : 0;
          const rawLim = pick(r, 'CreditLimit', 'creditLimit');
          const creditLimit = rawLim === undefined || rawLim === null || String(rawLim).trim() === '' ? null : round2(Number(rawLim));
          const created = {
            CustomerID: nextId(st.Customer, 'CustomerID'),
            CustomerCode: code,
            CustomerName: name,
            ContactPerson: cleanStr(pick(r, 'ContactPerson', 'contactPerson'), 100),
            ContactNumber: cleanStr(pick(r, 'ContactNumber', 'contactNumber'), 30),
            Email: cleanStr(pick(r, 'Email', 'email'), 100),
            Address: cleanStr(pick(r, 'Address', 'address'), 255),
            TIN: cleanStr(pick(r, 'TIN', 'tin'), 30),
            CreditTermDays: terms,
            CreditLimit: creditLimit,
            IsVATExempt: parseBool(pick(r, 'IsVATExempt', 'isVATExempt', 'isVatExempt'), false),
            IsActive: true
          };
          st.Customer.push(created);
          imported.push(created);
        });
        saveState(st);
        return resp(201, { importedCount: imported.length, skippedCount: errors.length, imported, errors });
      }

      /* ---------- PRICES ---------- */
      if (m === 'GET' && path === '/api/prices/current') {
        const q = String(query.q || '').trim().toLowerCase();
        const catId = query.categoryId ? Number(query.categoryId) : null;
        const unitFilter = query.billingUnit && ALLOWED_BILLING_UNITS.has(query.billingUnit) ? query.billingUnit : null;
        const prices = getCurrentPriceList(st).filter((p) => {
          if (catId && p.CategoryID !== catId) return false;
          if (unitFilter && p.BillingUnit !== unitFilter) return false;
          if (q && !(p.ItemCode.toLowerCase().includes(q) || p.ItemName.toLowerCase().includes(q) || p.CategoryName.toLowerCase().includes(q) || String(p.NominalSize || '').toLowerCase().includes(q) || String(p.ScheduleGauge || '').toLowerCase().includes(q))) return false;
          return true;
        });
        return resp(200, { prices });
      }

      if (m === 'GET' && path === '/api/prices/history') {
        const deny = requireRoles(user, [ROLES.ADMIN, ROLES.BILLING]);
        if (deny) return deny;
        const itemId = query.itemId ? Number(query.itemId) : null;
        const today = todayIso();
        const currentByItem = new Map();
        for (const cp of getCurrentPriceList(st)) currentByItem.set(cp.ItemID, cp.PriceID);

        const history = st.PriceList
          .filter((p) => !itemId || Number(p.ItemID) === itemId)
          .map((p) => {
            const it = st.SteelItem.find((s) => s.ItemID === p.ItemID) || {};
            const cat = st.ItemCategory.find((c) => c.CategoryID === it.CategoryID) || {};
            return {
              ...p,
              ItemCode: it.ItemCode || '',
              ItemName: it.ItemName || '',
              BillingUnit: it.BillingUnit || 'Piece',
              NominalSize: it.NominalSize || null,
              ScheduleGauge: it.ScheduleGauge || null,
              CategoryName: cat.CategoryName || '',
              ApprovedByName: getUserName(st, p.ApprovedBy),
              IsCurrent: currentByItem.get(p.ItemID) === p.PriceID,
              IsScheduled: toIsoDate(p.EffectiveDate) > today
            };
          })
          .sort((a, b) => toIsoDate(b.EffectiveDate).localeCompare(toIsoDate(a.EffectiveDate)) || String(b.CreatedAt || '').localeCompare(String(a.CreatedAt || '')) || b.PriceID - a.PriceID);

        const trend = [...history].reverse().map((h) => ({
          priceId: h.PriceID,
          itemId: h.ItemID,
          itemCode: h.ItemCode,
          billingUnit: h.BillingUnit,
          effectiveDate: toIsoDate(h.EffectiveDate),
          unitPrice: Number(h.UnitPrice),
          approvedByName: h.ApprovedByName
        }));
        return resp(200, { history, trend });
      }

      if (m === 'POST' && path === '/api/prices') {
        const deny = requireRoles(user, [ROLES.ADMIN]);
        if (deny) return deny;
        const itemId = Number(pick(b, 'ItemID', 'itemId'));
        const unitPrice = round2(Number(pick(b, 'UnitPrice', 'unitPrice', 'PricePerKg', 'pricePerKg')));
        const effDate = cleanStr(pick(b, 'EffectiveDate', 'effectiveDate'), 10) || todayIso();
        if (!itemId || !Number.isFinite(unitPrice) || unitPrice <= 0) return resp(400, { error: 'Valid itemId and UnitPrice > 0 required.' });
        const item = st.SteelItem.find((s) => s.ItemID === itemId);
        if (!item) return resp(404, { error: 'Steel item not found.' });
        const created = {
          PriceID: nextId(st.PriceList, 'PriceID'),
          ItemID: itemId,
          UnitPrice: unitPrice,
          EffectiveDate: effDate,
          ApprovedBy: user.userId,
          CreatedAt: new Date().toISOString()
        };
        st.PriceList.push(created);
        logAudit(st, user.userId, 'PriceList', created.PriceID, 'Insert', null, { ...created, ItemCode: item.ItemCode, BillingUnit: item.BillingUnit });
        saveState(st);
        return resp(201, { price: { ...created, ItemCode: item.ItemCode, ItemName: item.ItemName, BillingUnit: item.BillingUnit, ApprovedByName: user.fullName } });
      }

      if (m === 'GET' && path === '/api/prices/uninvoiced-orders') {
        const deny = requireRoles(user, [ROLES.ADMIN]);
        if (deny) return deny;
        const invoicedOrderIds = new Set(st.Invoice.filter((i) => i.OrderID).map((i) => i.OrderID));
        const orders = st.CustomerOrder
          .filter((o) => !['Invoiced', 'Cancelled'].includes(o.Status) && !invoicedOrderIds.has(o.OrderID))
          .sort((a, b) => toIsoDate(b.OrderDate).localeCompare(toIsoDate(a.OrderDate)) || b.OrderID - a.OrderID)
          .map((o) => {
            const c = st.Customer.find((x) => x.CustomerID === o.CustomerID) || {};
            const items = st.OrderItem.filter((oi) => oi.OrderID === o.OrderID).map((oi) => {
              const s = st.SteelItem.find((x) => x.ItemID === oi.ItemID) || {};
              const p = st.PriceList.find((x) => x.PriceID === oi.PriceID) || {};
              const selU = oi.PriceSelectedBy ? st.UserAccount.find((x) => x.UserID === oi.PriceSelectedBy) : null;
              const availablePrices = st.PriceList
                .filter((x) => x.ItemID === oi.ItemID)
                .map((x) => ({ ...x, ApprovedByName: getUserName(st, x.ApprovedBy) }))
                .sort((a, b) => toIsoDate(b.EffectiveDate).localeCompare(toIsoDate(a.EffectiveDate)) || b.PriceID - a.PriceID);
              const unitPrice = Number(p.UnitPrice || 0);
              const discountPct = Number(oi.DiscountPct || 0);
              return {
                ...oi,
                ItemCode: s.ItemCode || '',
                ItemName: s.ItemName || '',
                BillingUnit: s.BillingUnit || 'Piece',
                NominalSize: s.NominalSize || null,
                ScheduleGauge: s.ScheduleGauge || null,
                UnitPrice: unitPrice,
                NetUnitPrice: round2(unitPrice * (1 - discountPct / 100)),
                PriceEffectiveDate: p.EffectiveDate,
                PriceSelectedByName: selU ? selU.FullName : null,
                PriceSelectedByRole: selU ? getRoleName(st, selU.RoleID) : null,
                availablePrices
              };
            });
            return { ...o, CustomerCode: c.CustomerCode || '', CustomerName: c.CustomerName || '', items };
          });
        return resp(200, { orders });
      }

      /* ---------- ORDERS ---------- */
      if (m === 'GET' && path === '/api/orders') {
        const deny = requireRoles(user, [ROLES.BILLING, ROLES.WAREHOUSE, ROLES.ADMIN]);
        if (deny) return deny;
        const q = String(query.q || '').trim().toLowerCase();
        const statusFilter = query.status && query.status.toLowerCase() !== 'all' ? query.status : null;
        const cid = query.customerId ? Number(query.customerId) : null;

        const allOrders = st.CustomerOrder.map((o) => {
          const c = st.Customer.find((x) => x.CustomerID === o.CustomerID) || {};
          const oItems = st.OrderItem.filter((oi) => oi.OrderID === o.OrderID);
          const estGross = round2(oItems.reduce((sum, oi) => {
            const p = st.PriceList.find((x) => x.PriceID === oi.PriceID);
            const net = round2(Number(p ? p.UnitPrice : 0) * (1 - Number(oi.DiscountPct || 0) / 100));
            return sum + round2(Number(oi.OrderedQty || 0) * net);
          }, 0));
          const vat = computeVatInclusive(estGross, Boolean(c.IsVATExempt));
          const rels = st.WarehouseRelease.filter((wr) => wr.OrderID === o.OrderID);
          const relItems = st.ReleaseItem.filter((ri) => rels.some((wr) => wr.ReleaseID === ri.ReleaseID));
          const invs = st.Invoice.filter((i) => i.OrderID === o.OrderID).sort((a, b) => a.InvoiceID - b.InvoiceID);
          const invRelSet = new Set(invs.filter((i) => i.ReleaseID).map((i) => i.ReleaseID));

          return {
            ...o,
            CustomerCode: c.CustomerCode || '',
            CustomerName: c.CustomerName || '',
            CreditTermDays: Number(c.CreditTermDays || 0),
            CreditLimit: c.CreditLimit === null || c.CreditLimit === undefined ? null : Number(c.CreditLimit),
            IsVATExempt: Boolean(c.IsVATExempt),
            CreatedByName: getUserName(st, o.CreatedBy),
            ItemCount: oItems.length,
            TotalOrderedQty: round3(oItems.reduce((s, x) => s + Number(x.OrderedQty || 0), 0)),
            AvgDiscountPct: oItems.length ? round2(oItems.reduce((s, x) => s + Number(x.DiscountPct || 0), 0) / oItems.length) : 0,
            EstimatedSubtotal: vat.subtotal,
            EstimatedVAT: vat.vatAmount,
            EstimatedTotal: vat.totalAmount,
            ReleaseCount: rels.length,
            InvoicedReleaseCount: rels.filter((wr) => invRelSet.has(wr.ReleaseID)).length,
            TotalReportedQty: round3(relItems.reduce((s, x) => s + Number(x.ReportedKg || 0), 0)),
            TotalVerifiedQty: round3(relItems.reduce((s, x) => s + Number(x.VerifiedKg || 0), 0)),
            FlaggedMismatchCount: relItems.filter((x) => x.IsFlagged).length,
            AllReleaseItemsVerified: relItems.length > 0 && relItems.every((x) => x.VerifiedKg !== null && !x.IsFlagged),
            InvoiceCount: invs.length,
            InvoiceID: invs.length ? invs[invs.length - 1].InvoiceID : null,
            InvoiceNo: invs.length ? invs.map((i) => i.InvoiceNo).join(', ') : null,
            TotalInvoicedAmount: round2(invs.reduce((s, i) => s + Number(i.TotalAmount || 0), 0))
          };
        }).sort((a, b) => toIsoDate(b.OrderDate).localeCompare(toIsoDate(a.OrderDate)) || b.OrderID - a.OrderID);

        const orders = allOrders.filter((o) => {
          if (statusFilter && o.Status !== statusFilter) return false;
          if (cid && o.CustomerID !== cid) return false;
          if (q && !(o.OrderNo.toLowerCase().includes(q) || o.CustomerName.toLowerCase().includes(q) || o.CustomerCode.toLowerCase().includes(q) || String(o.InvoiceNo || '').toLowerCase().includes(q))) return false;
          return true;
        });
        const counts = {
          all: orders.length,
          Pending: orders.filter((o) => o.Status === 'Pending').length,
          Released: orders.filter((o) => o.Status === 'Released').length,
          Verified: orders.filter((o) => o.Status === 'Verified').length,
          Confirmed: orders.filter((o) => o.Status === 'Confirmed').length,
          Invoiced: orders.filter((o) => o.Status === 'Invoiced').length,
          Cancelled: orders.filter((o) => o.Status === 'Cancelled').length
        };
        return resp(200, { orders, counts });
      }

      if (m === 'GET' && (match = path.match(/^\/api\/orders\/(\d+)$/))) {
        const deny = requireRoles(user, [ROLES.BILLING, ROLES.WAREHOUSE, ROLES.ADMIN]);
        if (deny) return deny;
        const oid = Number(match[1]);
        const o = st.CustomerOrder.find((x) => x.OrderID === oid);
        if (!o) return resp(404, { error: 'Order not found.' });
        const c = st.Customer.find((x) => x.CustomerID === o.CustomerID) || {};
        const custUnpaid = round2(getAllInvoiceBalances(st).filter((i) => i.CustomerID === o.CustomerID && i.RemainingBalance > 0).reduce((s, i) => s + i.RemainingBalance, 0));

        const relsForOrder = st.WarehouseRelease.filter((wr) => wr.OrderID === oid).sort((a, b) => String(a.ReleaseDate).localeCompare(String(b.ReleaseDate)) || a.ReleaseID - b.ReleaseID);
        const relItemsForOrder = st.ReleaseItem.filter((ri) => relsForOrder.some((wr) => wr.ReleaseID === ri.ReleaseID));

        const items = st.OrderItem.filter((oi) => oi.OrderID === oid).map((oi) => {
          const s = st.SteelItem.find((x) => x.ItemID === oi.ItemID) || {};
          const cat = st.ItemCategory.find((x) => x.CategoryID === s.CategoryID) || {};
          const p = st.PriceList.find((x) => x.PriceID === oi.PriceID) || {};
          const selUser = oi.PriceSelectedBy ? st.UserAccount.find((x) => x.UserID === oi.PriceSelectedBy) : null;
          const selRole = selUser ? getRoleName(st, selUser.RoleID) : null;
          const relForOi = relItemsForOrder.filter((ri) => ri.OrderItemID === oi.OrderItemID);
          const releasedQty = round3(relForOi.reduce((sum, x) => sum + Number(x.ReportedKg || 0), 0));
          const verifiedQty = round3(relForOi.reduce((sum, x) => sum + Number(x.VerifiedKg || 0), 0));
          const remainingToReleaseQty = round3(Math.max(0, Number(oi.OrderedQty || 0) - releasedQty));
          const unitPrice = Number(p.UnitPrice || 0);
          const discountPct = Number(oi.DiscountPct || 0);
          const netUnitPrice = round2(unitPrice * (1 - discountPct / 100));
          const estLineTotal = round2(Number(oi.OrderedQty || 0) * netUnitPrice);

          return {
            ...oi,
            ItemCode: s.ItemCode || '',
            ItemName: s.ItemName || '',
            CategoryName: cat.CategoryName || '',
            BillingUnit: s.BillingUnit || 'Piece',
            NominalSize: s.NominalSize || null,
            ScheduleGauge: s.ScheduleGauge || null,
            EndType: s.EndType || null,
            LengthM: s.LengthM || null,
            StandardWeightKg: s.StandardWeightKg || null,
            StockQty: Number(s.StockQty || 0),
            ReorderLevel: Number(s.ReorderLevel || 0),
            ReleasedQty: releasedQty,
            VerifiedQty: verifiedQty,
            RemainingToReleaseQty: remainingToReleaseQty,
            UnitPrice: unitPrice,
            NetUnitPrice: netUnitPrice,
            PriceEffectiveDate: p.EffectiveDate,
            PriceApprovedByName: getUserName(st, p.ApprovedBy),
            PriceSelectedByName: selUser ? selUser.FullName : null,
            PriceSelectedByRole: selRole,
            IsPriceOverridden: selRole === ROLES.ADMIN,
            EstimatedLineTotal: estLineTotal,
            StockAvailability: Number(s.StockQty || 0) >= Number(oi.OrderedQty || 0) ? 'In Stock' : 'Requires Production'
          };
        });

        const releases = relsForOrder.map((wr) => {
          const inv = st.Invoice.find((i) => i.ReleaseID === wr.ReleaseID);
          const rItems = st.ReleaseItem.filter((ri) => ri.ReleaseID === wr.ReleaseID).map((ri) => {
            const oi = items.find((x) => x.OrderItemID === ri.OrderItemID) || {};
            const sb = ri.BatchID ? st.StockBatch.find((x) => x.BatchID === ri.BatchID) : null;
            return {
              ...ri,
              ItemID: oi.ItemID,
              ItemCode: oi.ItemCode || '',
              ItemName: oi.ItemName || '',
              BillingUnit: oi.BillingUnit || 'Piece',
              NominalSize: oi.NominalSize || null,
              ScheduleGauge: oi.ScheduleGauge || null,
              OrderedQty: oi.OrderedQty || 0,
              DiscountPct: oi.DiscountPct || 0,
              BatchNo: sb ? sb.BatchNo : null
            };
          });
          const flaggedCount = rItems.filter((i) => i.IsFlagged).length;
          const verifiedCount = rItems.filter((i) => i.VerifiedKg !== null && !i.IsFlagged).length;
          let verificationStatus = 'Pending Verification';
          if (flaggedCount > 0) verificationStatus = 'Flagged';
          else if (rItems.length > 0 && verifiedCount === rItems.length) verificationStatus = 'Verified';

          return {
            ...wr,
            DRDate: toIsoDate(wr.ReleaseDate),
            ReleasedByName: getUserName(st, wr.ReleasedBy),
            InvoiceID: inv ? inv.InvoiceID : null,
            InvoiceNo: inv ? inv.InvoiceNo : null,
            IsInvoiced: Boolean(inv),
            verificationStatus,
            allVerified: rItems.length > 0 && verifiedCount === rItems.length && flaggedCount === 0,
            items: rItems
          };
        });

        const invoices = st.Invoice
          .filter((i) => i.OrderID === oid)
          .sort((a, b) => toIsoDate(a.InvoiceDate).localeCompare(toIsoDate(b.InvoiceDate)) || a.InvoiceID - b.InvoiceID)
          .map((i) => computeInvoiceBalance(st, i));

        const estTotal = round2(items.reduce((sum, it) => sum + it.EstimatedLineTotal, 0));
        const vat = computeVatInclusive(estTotal, Boolean(c.IsVATExempt));
        const latestInv = invoices.length ? invoices[invoices.length - 1] : null;

        return resp(200, {
          order: {
            ...o,
            CustomerCode: c.CustomerCode || '',
            CustomerName: c.CustomerName || '',
            ContactPerson: c.ContactPerson || null,
            ContactNumber: c.ContactNumber || null,
            Address: c.Address || '',
            CustomerAddress: c.Address || '',
            TIN: c.TIN || '',
            CustomerTIN: c.TIN || '',
            CreditTermDays: Number(c.CreditTermDays || 0),
            CreditLimit: c.CreditLimit === null || c.CreditLimit === undefined ? null : Number(c.CreditLimit),
            IsVATExempt: Boolean(c.IsVATExempt),
            CustomerUnpaidBalance: custUnpaid,
            CreatedByName: getUserName(st, o.CreatedBy),
            InvoiceCount: invoices.length,
            InvoiceID: latestInv ? latestInv.InvoiceID : null,
            InvoiceNo: invoices.length ? invoices.map((i) => i.InvoiceNo).join(', ') : null,
            InvoiceTotalAmount: round2(invoices.reduce((s, i) => s + Number(i.TotalAmount || 0), 0)),
            InvoiceRemainingBalance: round2(invoices.reduce((s, i) => s + Number(i.RemainingBalance || 0), 0)),
            InvoicePaymentStatus: latestInv ? latestInv.PaymentStatus : null,
            EstimatedSubtotal: vat.subtotal,
            VATRate: vat.vatRate,
            EstimatedVAT: vat.vatAmount,
            EstimatedTotal: vat.totalAmount
          },
          items,
          releases,
          invoices
        });
      }

      if (m === 'POST' && path === '/api/orders') {
        const deny = requireRoles(user, [ROLES.BILLING]);
        if (deny) return deny;
        const cid = Number(pick(b, 'CustomerID', 'customerId'));
        const cust = st.Customer.find((x) => x.CustomerID === cid && x.IsActive);
        if (!cust) return resp(400, { error: 'Active customer is required.' });
        const orderDate = cleanStr(pick(b, 'OrderDate', 'orderDate'), 10) || todayIso();
        const fulfillmentType = cleanStr(pick(b, 'FulfillmentType', 'fulfillmentType'), 10) || 'Delivery';
        if (!['Delivery', 'Pickup'].includes(fulfillmentType)) {
          return resp(400, { error: 'FulfillmentType must be Delivery or Pickup.' });
        }
        const itemsIn = Array.isArray(pick(b, 'items', 'Items')) ? pick(b, 'items', 'Items') : [];
        if (!itemsIn.length) return resp(400, { error: 'At least one steel item is required.' });

        const resolvedLines = [];
        for (const it of itemsIn) {
          const itemId = Number(pick(it, 'ItemID', 'itemId'));
          const qty = round3(Number(pick(it, 'OrderedQty', 'orderedQty', 'quantity', 'Quantity', 'OrderedKg', 'orderedKg')));
          const rawDisc = pick(it, 'DiscountPct', 'discountPct');
          const discountPct = rawDisc === undefined || rawDisc === null || String(rawDisc).trim() === '' ? 0 : round2(Number(rawDisc));
          if (!Number.isFinite(qty) || qty <= 0) return resp(400, { error: 'orderedQty must be greater than 0.' });
          if (!Number.isFinite(discountPct) || discountPct < 0 || discountPct > 100) return resp(400, { error: 'discountPct must be between 0 and 100.' });
          const steelItem = st.SteelItem.find((x) => x.ItemID === itemId && x.IsActive);
          if (!steelItem) return resp(400, { error: 'Active steel item not found for ItemID ' + itemId + '.' });
          const price = getActivePriceForDate(st, itemId, orderDate);
          if (!price) return resp(400, { error: 'No approved price found for ' + steelItem.ItemCode + ' on or before ' + orderDate + '.' });
          const unitPrice = Number(price.UnitPrice);
          const netUnitPrice = round2(unitPrice * (1 - discountPct / 100));
          const lineTotal = round2(qty * netUnitPrice);
          resolvedLines.push({ steelItem, qty, discountPct, price, unitPrice, netUnitPrice, lineTotal });
        }

        const orderId = nextId(st.CustomerOrder, 'OrderID');
        const orderNo = nextSeqCode(st.CustomerOrder, 'OrderNo', 'ORD-' + orderDate.slice(0, 4) + '-');
        const order = {
          OrderID: orderId,
          OrderNo: orderNo,
          CustomerID: cid,
          OrderDate: orderDate,
          FulfillmentType: fulfillmentType,
          Status: 'Pending',
          CreatedBy: user.userId,
          ConfirmedAt: null
        };
        st.CustomerOrder.push(order);

        const createdItems = [];
        for (const l of resolvedLines) {
          const oi = {
            OrderItemID: nextId(st.OrderItem, 'OrderItemID'),
            OrderID: orderId,
            ItemID: l.steelItem.ItemID,
            OrderedQty: l.qty,
            DiscountPct: l.discountPct,
            PriceID: l.price.PriceID,
            PriceSelectedBy: user.userId
          };
          st.OrderItem.push(oi);
          createdItems.push({
            ...oi,
            ItemCode: l.steelItem.ItemCode,
            ItemName: l.steelItem.ItemName,
            BillingUnit: l.steelItem.BillingUnit,
            NominalSize: l.steelItem.NominalSize,
            ScheduleGauge: l.steelItem.ScheduleGauge,
            EndType: l.steelItem.EndType,
            LengthM: l.steelItem.LengthM,
            StandardWeightKg: l.steelItem.StandardWeightKg,
            UnitPrice: l.unitPrice,
            NetUnitPrice: l.netUnitPrice,
            EstimatedLineTotal: l.lineTotal,
            StockQty: Number(l.steelItem.StockQty),
            StockAvailability: Number(l.steelItem.StockQty) >= l.qty ? 'In Stock' : 'Requires Production'
          });
        }

        const orderEstimate = round2(resolvedLines.reduce((sum, l) => sum + l.lineTotal, 0));
        const vat = computeVatInclusive(orderEstimate, Boolean(cust.IsVATExempt));
        const currentUnpaid = round2(getAllInvoiceBalances(st).filter((i) => i.CustomerID === cid && i.RemainingBalance > 0).reduce((s, i) => s + i.RemainingBalance, 0));
        const projectedTotal = round2(currentUnpaid + orderEstimate);
        const hasCreditLimit = cust.CreditLimit !== null && cust.CreditLimit !== undefined && Number(cust.CreditLimit) > 0;
        const creditLimit = hasCreditLimit ? round2(Number(cust.CreditLimit)) : null;
        const exceeded = hasCreditLimit && projectedTotal > creditLimit;

        const creditWarning = {
          exceeded,
          hasCreditLimit,
          currentUnpaid,
          orderEstimate,
          projectedTotal,
          creditLimit,
          message: exceeded
            ? 'Warning: Projected balance (PHP ' + projectedTotal.toLocaleString('en-PH', { minimumFractionDigits: 2 }) + ') exceeds credit limit (PHP ' + creditLimit.toLocaleString('en-PH', { minimumFractionDigits: 2 }) + ').'
            : null
        };
        logAudit(st, user.userId, 'CustomerOrder', orderId, 'Insert', null, { OrderNo: orderNo, CustomerID: cid, OrderEstimate: orderEstimate, CreditLimitExceeded: exceeded });
        saveState(st);
        return resp(201, {
          order: {
            ...order,
            CustomerCode: cust.CustomerCode,
            CustomerName: cust.CustomerName,
            EstimatedSubtotal: vat.subtotal,
            VATRate: vat.vatRate,
            EstimatedVAT: vat.vatAmount,
            EstimatedTotal: vat.totalAmount
          },
          items: createdItems,
          creditWarning
        });
      }

      if (m === 'PATCH' && (match = path.match(/^\/api\/orders\/(\d+)\/confirm$/))) {
        const deny = requireRoles(user, [ROLES.BILLING]);
        if (deny) return deny;
        const oid = Number(match[1]);
        const o = st.CustomerOrder.find((x) => x.OrderID === oid);
        if (!o) return resp(404, { error: 'Order not found.' });
        if (!['Released', 'Verified'].includes(o.Status)) return resp(400, { error: 'Only Released or Verified orders can be confirmed.' });
        const rels = st.WarehouseRelease.filter((wr) => wr.OrderID === oid);
        const relItems = st.ReleaseItem.filter((ri) => rels.some((wr) => wr.ReleaseID === ri.ReleaseID));
        const allVerified = relItems.length > 0 && relItems.every((ri) => ri.VerifiedKg !== null && !ri.IsFlagged);
        o.ConfirmedAt = o.ConfirmedAt || new Date().toISOString();
        if (allVerified) o.Status = 'Confirmed';
        logAudit(st, user.userId, 'CustomerOrder', oid, 'Update', null, { Status: o.Status, ConfirmedAt: o.ConfirmedAt });
        saveState(st);
        return resp(200, {
          order: o,
          allVerified,
          message: allVerified
            ? 'Delivery/pickup confirmed. Order is ready for invoicing.'
            : 'Delivery/pickup timestamp recorded. Complete weight verification before invoicing.'
        });
      }

      if (m === 'PATCH' && (match = path.match(/^\/api\/orders\/(\d+)\/cancel$/))) {
        const deny = requireRoles(user, [ROLES.BILLING]);
        if (deny) return deny;
        const oid = Number(match[1]);
        const o = st.CustomerOrder.find((x) => x.OrderID === oid);
        if (!o) return resp(404, { error: 'Order not found.' });
        if (o.Status !== 'Pending') return resp(400, { error: 'Only Pending orders can be cancelled before warehouse release (REQ013).' });
        if (st.WarehouseRelease.some((wr) => wr.OrderID === oid)) return resp(400, { error: 'Order already has a warehouse release and cannot be cancelled.' });
        if (st.Invoice.some((i) => i.OrderID === oid)) return resp(400, { error: 'Order is already invoiced and cannot be cancelled.' });
        o.Status = 'Cancelled';
        logAudit(st, user.userId, 'CustomerOrder', oid, 'Update', { Status: 'Pending' }, { Status: 'Cancelled' });
        saveState(st);
        return resp(200, { order: o });
      }

      if (m === 'PATCH' && (match = path.match(/^\/api\/orders\/(\d+)\/items\/(\d+)\/override-price$/))) {
        const deny = requireRoles(user, [ROLES.ADMIN]);
        if (deny) return deny;
        const oid = Number(match[1]);
        const oiId = Number(match[2]);
        const o = st.CustomerOrder.find((x) => x.OrderID === oid);
        if (!o) return resp(404, { error: 'Order not found.' });
        if (o.Status === 'Invoiced' || st.Invoice.some((i) => i.OrderID === oid)) {
          return resp(400, { error: 'Cannot override price on an order that already has an issued invoice.' });
        }
        if (o.Status === 'Cancelled') return resp(400, { error: 'Cannot override price on a cancelled order.' });
        const oi = st.OrderItem.find((x) => x.OrderItemID === oiId && x.OrderID === oid);
        if (!oi) return resp(404, { error: 'Order item not found on this order.' });
        const newPriceId = Number(pick(b, 'PriceID', 'priceId'));
        const pr = st.PriceList.find((x) => x.PriceID === newPriceId && x.ItemID === oi.ItemID);
        if (!pr) return resp(400, { error: 'Selected PriceID does not belong to this order item.' });
        const oldPr = st.PriceList.find((x) => x.PriceID === oi.PriceID) || {};
        const steelItem = st.SteelItem.find((x) => x.ItemID === oi.ItemID) || {};
        oi.PriceID = newPriceId;
        oi.PriceSelectedBy = user.userId;
        const netUnitPrice = round2(Number(pr.UnitPrice) * (1 - Number(oi.DiscountPct || 0) / 100));
        logAudit(st, user.userId, 'OrderItem', oiId, 'Update', { PriceID: oldPr.PriceID, UnitPrice: Number(oldPr.UnitPrice || 0) }, { PriceID: newPriceId, UnitPrice: Number(pr.UnitPrice), PriceSelectedBy: user.userId });
        saveState(st);
        return resp(200, {
          orderItem: { ...oi, BillingUnit: steelItem.BillingUnit || 'Piece', UnitPrice: Number(pr.UnitPrice), NetUnitPrice: netUnitPrice, EffectiveDate: pr.EffectiveDate },
          oldPrice: { PriceID: oldPr.PriceID, UnitPrice: Number(oldPr.UnitPrice || 0) },
          newPrice: { PriceID: pr.PriceID, UnitPrice: Number(pr.UnitPrice) },
          appliedPrice: pr
        });
      }

      /* ---------- RELEASES & VERIFY QUANTITY (V15 Partial Deliveries) ---------- */
      if (m === 'GET' && path === '/api/releases') {
        const deny = requireRoles(user, [ROLES.WAREHOUSE, ROLES.BILLING, ROLES.ADMIN]);
        if (deny) return deny;
        const q = String(query.q || '').trim().toLowerCase();
        const statusFilter = String(query.status || 'all').toLowerCase();
        const oidFilter = query.orderId ? Number(query.orderId) : null;

        const enriched = st.WarehouseRelease
          .filter((wr) => !oidFilter || wr.OrderID === oidFilter)
          .map((wr) => {
            const o = st.CustomerOrder.find((x) => x.OrderID === wr.OrderID) || {};
            const c = st.Customer.find((x) => x.CustomerID === o.CustomerID) || {};
            const inv = st.Invoice.find((x) => x.ReleaseID === wr.ReleaseID);
            const items = st.ReleaseItem.filter((ri) => ri.ReleaseID === wr.ReleaseID).map((ri) => {
              const oi = st.OrderItem.find((x) => x.OrderItemID === ri.OrderItemID) || {};
              const s = st.SteelItem.find((x) => x.ItemID === oi.ItemID) || {};
              const p = st.PriceList.find((x) => x.PriceID === oi.PriceID) || {};
              const sb = ri.BatchID ? st.StockBatch.find((x) => x.BatchID === ri.BatchID) : null;
              const unitPrice = Number(p.UnitPrice || 0);
              const disc = Number(oi.DiscountPct || 0);
              return {
                ...ri,
                ItemID: oi.ItemID,
                ItemCode: s.ItemCode || '',
                ItemName: s.ItemName || '',
                BillingUnit: s.BillingUnit || 'Piece',
                NominalSize: s.NominalSize || null,
                ScheduleGauge: s.ScheduleGauge || null,
                EndType: s.EndType || null,
                LengthM: s.LengthM || null,
                StandardWeightKg: s.StandardWeightKg || null,
                OrderedQty: Number(oi.OrderedQty || 0),
                DiscountPct: disc,
                PriceID: oi.PriceID,
                UnitPrice: unitPrice,
                NetUnitPrice: round2(unitPrice * (1 - disc / 100)),
                BatchNo: sb ? sb.BatchNo : null
              };
            });
            const totalItems = items.length;
            const flaggedCount = items.filter((x) => x.IsFlagged).length;
            const verifiedCount = items.filter((x) => x.VerifiedKg !== null && !x.IsFlagged).length;
            const pendingCount = totalItems - verifiedCount - flaggedCount;
            let verificationStatus = 'Pending Verification';
            if (flaggedCount > 0) verificationStatus = 'Flagged';
            else if (totalItems > 0 && verifiedCount === totalItems) verificationStatus = 'Verified';

            const totalOrderedQty = round3(items.reduce((s, i) => s + Number(i.OrderedQty || 0), 0));
            const totalReportedQty = round3(items.reduce((s, i) => s + Number(i.ReportedKg || 0), 0));
            const totalDeliveryReceiptQty = round3(items.reduce((s, i) => s + Number(i.DeliveryReceiptKg || 0), 0));
            const totalVerifiedQty = round3(items.reduce((s, i) => s + Number(i.VerifiedKg || 0), 0));
            const allVerified = totalItems > 0 && verifiedCount === totalItems && flaggedCount === 0;

            return {
              ...wr,
              DRDate: toIsoDate(wr.ReleaseDate),
              OrderNo: o.OrderNo || '',
              OrderDate: o.OrderDate,
              OrderStatus: o.Status || '',
              FulfillmentType: o.FulfillmentType || '',
              ConfirmedAt: o.ConfirmedAt || null,
              CustomerID: o.CustomerID,
              CustomerCode: c.CustomerCode || '',
              CustomerName: c.CustomerName || '',
              CreditTermDays: Number(c.CreditTermDays || 0),
              IsVATExempt: Boolean(c.IsVATExempt),
              ReleasedByName: getUserName(st, wr.ReleasedBy),
              InvoiceID: inv ? inv.InvoiceID : null,
              InvoiceNo: inv ? inv.InvoiceNo : null,
              IsInvoiced: Boolean(inv),
              items,
              ItemCount: totalItems,
              VerifiedCount: verifiedCount,
              FlaggedCount: flaggedCount,
              AllVerified: allVerified,
              verificationSummary: {
                totalItems,
                verifiedCount,
                flaggedCount,
                pendingCount,
                verificationStatus,
                allVerified,
                isInvoiced: Boolean(inv),
                totalOrderedQty,
                totalReportedQty,
                totalDeliveryReceiptQty,
                totalVerifiedQty,
                totalOrderedKg: totalOrderedQty,
                totalReportedKg: totalReportedQty,
                totalDeliveryReceiptKg: totalDeliveryReceiptQty,
                totalVerifiedKg: totalVerifiedQty
              }
            };
          })
          .filter((r) => {
            if (q && !(r.OrderNo.toLowerCase().includes(q) || String(r.DeliveryReceiptNo || '').toLowerCase().includes(q) || r.CustomerName.toLowerCase().includes(q) || r.CustomerCode.toLowerCase().includes(q) || String(r.InvoiceNo || '').toLowerCase().includes(q))) return false;
            return true;
          })
          .sort((a, b) => String(b.ReleaseDate).localeCompare(String(a.ReleaseDate)) || b.ReleaseID - a.ReleaseID);

        const summary = {
          total: enriched.length,
          pendingVerification: enriched.filter((r) => r.verificationSummary.verificationStatus === 'Pending Verification').length,
          flaggedMismatches: enriched.filter((r) => r.verificationSummary.verificationStatus === 'Flagged').length,
          flagged: enriched.filter((r) => r.verificationSummary.verificationStatus === 'Flagged').length,
          verifiedReady: enriched.filter((r) => r.verificationSummary.allVerified && !r.InvoiceID && r.OrderStatus !== 'Cancelled').length,
          invoicedCount: enriched.filter((r) => Boolean(r.InvoiceID)).length
        };

        const filtered = enriched.filter((r) => {
          if (statusFilter === 'all') return true;
          if (statusFilter === 'pending') return r.verificationSummary.verificationStatus === 'Pending Verification';
          if (statusFilter === 'flagged') return r.verificationSummary.verificationStatus === 'Flagged';
          if (statusFilter === 'verified') return r.verificationSummary.verificationStatus === 'Verified';
          return true;
        });
        return resp(200, { releases: filtered, summary });
      }

      if (m === 'GET' && path === '/api/releases/pending-orders') {
        const deny = requireRoles(user, [ROLES.WAREHOUSE]);
        if (deny) return deny;
        const orders = st.CustomerOrder
          .filter((o) => !['Invoiced', 'Cancelled'].includes(o.Status))
          .map((o) => {
            const c = st.Customer.find((x) => x.CustomerID === o.CustomerID) || {};
            const existingRelCount = st.WarehouseRelease.filter((wr) => wr.OrderID === o.OrderID).length;
            const items = st.OrderItem.filter((oi) => oi.OrderID === o.OrderID).map((oi) => {
              const s = st.SteelItem.find((x) => x.ItemID === oi.ItemID) || {};
              const cat = st.ItemCategory.find((x) => x.CategoryID === s.CategoryID) || {};
              const releasedQty = round3(st.ReleaseItem.filter((ri) => ri.OrderItemID === oi.OrderItemID).reduce((sum, x) => sum + Number(x.ReportedKg || 0), 0));
              const remainingQty = round3(Math.max(0, Number(oi.OrderedQty || 0) - releasedQty));
              return {
                ...oi,
                ItemCode: s.ItemCode || '',
                ItemName: s.ItemName || '',
                CategoryName: cat.CategoryName || '',
                BillingUnit: s.BillingUnit || 'Piece',
                NominalSize: s.NominalSize || null,
                ScheduleGauge: s.ScheduleGauge || null,
                EndType: s.EndType || null,
                LengthM: s.LengthM || null,
                StandardWeightKg: s.StandardWeightKg || null,
                StockQty: Number(s.StockQty || 0),
                ReorderLevel: Number(s.ReorderLevel || 0),
                ReleasedQty: releasedQty,
                RemainingQty: remainingQty,
                HasSufficientStock: Number(s.StockQty || 0) >= remainingQty
              };
            });
            const remainingItems = items.filter((it) => it.RemainingQty > 0.0005);
            if (!remainingItems.length) return null;
            return {
              ...o,
              CustomerCode: c.CustomerCode || '',
              CustomerName: c.CustomerName || '',
              CreatedByName: getUserName(st, o.CreatedBy),
              ExistingReleaseCount: existingRelCount,
              isPartialFollowUp: existingRelCount > 0,
              items,
              totalOrderedQty: round3(items.reduce((acc, it) => acc + Number(it.OrderedQty || 0), 0)),
              totalRemainingQty: round3(items.reduce((acc, it) => acc + it.RemainingQty, 0)),
              allInStock: remainingItems.every((it) => it.HasSufficientStock)
            };
          })
          .filter(Boolean)
          .sort((a, b) => toIsoDate(a.OrderDate).localeCompare(toIsoDate(b.OrderDate)) || a.OrderID - b.OrderID);
        return resp(200, { orders });
      }

      if (m === 'POST' && path === '/api/releases') {
        const deny = requireRoles(user, [ROLES.WAREHOUSE]);
        if (deny) return deny;
        const orderId = Number(pick(b, 'OrderID', 'orderId'));
        const drNo = cleanStr(pick(b, 'DeliveryReceiptNo', 'deliveryReceiptNo'), 20);
        const rawReleaseDate = cleanStr(pick(b, 'ReleaseDate', 'releaseDate', 'DRDate', 'drDate'), 30);
        const itemsIn = Array.isArray(pick(b, 'items', 'Items')) ? pick(b, 'items', 'Items') : [];
        const order = st.CustomerOrder.find((o) => o.OrderID === orderId);
        if (!order) return resp(404, { error: 'Order not found.' });
        if (order.Status === 'Cancelled' || order.Status === 'Invoiced') {
          return resp(400, { error: 'Order ' + order.OrderNo + ' is ' + order.Status + ' and cannot accept new releases.' });
        }
        if (!itemsIn.length) return resp(400, { error: 'Release items with reportedQty are required.' });

        const orderItems = st.OrderItem.filter((oi) => oi.OrderID === orderId);
        const orderItemMap = new Map(orderItems.map((oi) => [Number(oi.OrderItemID), oi]));
        const submitted = [];
        const seenOi = new Set();
        for (const it of itemsIn) {
          const oiId = Number(pick(it, 'OrderItemID', 'orderItemId'));
          const reportedQty = round3(Number(pick(it, 'ReportedQty', 'reportedQty', 'quantity', 'Quantity', 'ReportedKg', 'reportedKg')));
          const oi = orderItemMap.get(oiId);
          if (!oi) return resp(400, { error: 'OrderItemID ' + oiId + ' does not belong to Order ' + order.OrderNo + '.' });
          if (seenOi.has(oiId)) return resp(400, { error: 'Duplicate orderItemId ' + oiId + ' in release payload.' });
          if (!Number.isFinite(reportedQty) || reportedQty <= 0) return resp(400, { error: 'Each release item requires reportedQty > 0.' });
          seenOi.add(oiId);
          const alreadyRel = round3(st.ReleaseItem.filter((ri) => ri.OrderItemID === oiId).reduce((sum, x) => sum + Number(x.ReportedKg || 0), 0));
          const remaining = round3(Number(oi.OrderedQty) - alreadyRel);
          const s = st.SteelItem.find((x) => x.ItemID === oi.ItemID) || {};
          if (remaining <= 0.0005) {
            return resp(400, { error: (s.ItemCode || 'Item') + ' on Order ' + order.OrderNo + ' has already been fully released.' });
          }
          if (reportedQty > remaining + 0.001) {
            return resp(400, { error: 'Release quantity (' + reportedQty + ' ' + unitLabel(s.BillingUnit) + ') exceeds remaining unreleased quantity (' + remaining + ' ' + unitLabel(s.BillingUnit) + ') for ' + (s.ItemCode || 'Item') + '.' });
          }
          submitted.push({ oi, s, reportedQty });
        }

        const releaseId = nextId(st.WarehouseRelease, 'ReleaseID');
        const releaseDateIso = rawReleaseDate
          ? (rawReleaseDate.length === 10 ? rawReleaseDate + 'T00:00:00.000Z' : rawReleaseDate)
          : new Date().toISOString();
        const release = {
          ReleaseID: releaseId,
          OrderID: orderId,
          ReleaseDate: releaseDateIso,
          DeliveryReceiptNo: drNo,
          ReleasedBy: user.userId
        };

        const refNo = (drNo || order.OrderNo).slice(0, 30);
        const createdItems = [];
        const fifoDeductions = [];
        for (const entry of submitted) {
          const fifo = execFIFO(st, {
            itemId: entry.oi.ItemID,
            quantityKg: entry.reportedQty,
            movementType: 'Release',
            referenceNo: refNo,
            movedBy: user.userId
          });
          const ri = {
            ReleaseItemID: nextId(st.ReleaseItem, 'ReleaseItemID'),
            ReleaseID: releaseId,
            OrderItemID: entry.oi.OrderItemID,
            BatchID: fifo.primaryBatchId,
            ReportedKg: entry.reportedQty,
            DeliveryReceiptKg: null,
            VerifiedKg: null,
            IsFlagged: false
          };
          st.ReleaseItem.push(ri);
          createdItems.push({
            ...ri,
            ItemID: entry.oi.ItemID,
            ItemCode: entry.s.ItemCode || '',
            ItemName: entry.s.ItemName || '',
            BillingUnit: entry.s.BillingUnit || 'Piece',
            OrderedQty: Number(entry.oi.OrderedQty),
            fifoBatches: fifo.batches
          });
          fifoDeductions.push({
            orderItemId: entry.oi.OrderItemID,
            itemId: entry.oi.ItemID,
            itemCode: entry.s.ItemCode || '',
            billingUnit: entry.s.BillingUnit || 'Piece',
            reportedQty: entry.reportedQty,
            primaryBatchId: fifo.primaryBatchId,
            batches: fifo.batches
          });
        }

        const prevStatus = order.Status;
        order.Status = 'Released';
        st.WarehouseRelease.push(release);
        logAudit(st, user.userId, 'WarehouseRelease', releaseId, 'Insert', { OrderID: orderId, OrderStatus: prevStatus }, { ReleaseID: releaseId, OrderNo: order.OrderNo, DeliveryReceiptNo: drNo, OrderStatus: 'Released' });
        saveState(st);
        return resp(201, {
          release: { ...release, DRDate: toIsoDate(releaseDateIso), OrderNo: order.OrderNo, OrderStatus: 'Released' },
          items: createdItems,
          fifoDeductions
        });
      }

      if (m === 'PUT' && (match = path.match(/^\/api\/releases\/(\d+)\/verify$/))) {
        const deny = requireRoles(user, [ROLES.BILLING]);
        if (deny) return deny;
        const releaseId = Number(match[1]);
        const wr = st.WarehouseRelease.find((x) => x.ReleaseID === releaseId);
        if (!wr) return resp(404, { error: 'Warehouse release not found.' });
        const order = st.CustomerOrder.find((o) => o.OrderID === wr.OrderID);
        if (st.Invoice.some((i) => i.ReleaseID === releaseId)) {
          return resp(400, { error: 'Cannot verify or modify quantities for an already invoiced delivery receipt.' });
        }
        if (order && order.Status === 'Cancelled') {
          return resp(400, { error: 'Cannot verify quantities for a cancelled order.' });
        }

        const itemsIn = Array.isArray(pick(b, 'items', 'Items')) ? pick(b, 'items', 'Items') : [];
        if (!itemsIn.length) return resp(400, { error: 'At least one release item verification entry is required.' });

        const billingRole = st.Role.find((r) => r.RoleName === ROLES.BILLING);
        let mismatchesCreated = 0;

        for (const entry of itemsIn) {
          const riId = Number(pick(entry, 'ReleaseItemID', 'releaseItemId'));
          const ri = st.ReleaseItem.find((x) => x.ReleaseItemID === riId && x.ReleaseID === releaseId);
          if (!ri) return resp(400, { error: 'ReleaseItemID ' + riId + ' does not belong to ReleaseID ' + releaseId + '.' });
          const drQty = round3(Number(pick(entry, 'DeliveryReceiptQty', 'deliveryReceiptQty', 'DeliveryReceiptKg', 'deliveryReceiptKg')));
          if (!Number.isFinite(drQty) || drQty <= 0) return resp(400, { error: 'deliveryReceiptQty must be > 0.' });
          const rawVer = pick(entry, 'VerifiedQty', 'verifiedQty', 'VerifiedKg', 'verifiedKg');
          const hasExplicit = rawVer !== undefined && rawVer !== null && String(rawVer).trim() !== '';
          const explicitVer = hasExplicit ? round3(Number(rawVer)) : null;
          if (hasExplicit && (!Number.isFinite(explicitVer) || explicitVer <= 0)) {
            return resp(400, { error: 'verifiedQty must be > 0 when provided.' });
          }

          const oi = st.OrderItem.find((x) => x.OrderItemID === ri.OrderItemID) || {};
          const s = st.SteelItem.find((x) => x.ItemID === oi.ItemID) || {};
          const unit = unitLabel(s.BillingUnit);
          const dec = s.BillingUnit === 'Piece' ? 0 : 3;
          const reportedQty = round3(Number(ri.ReportedKg));
          const isExactMatch = Math.abs(drQty - reportedQty) < 0.0005;

          ri.DeliveryReceiptKg = drQty;
          if (isExactMatch && !hasExplicit) {
            ri.VerifiedKg = reportedQty;
            ri.IsFlagged = false;
          } else if (isExactMatch && hasExplicit) {
            ri.VerifiedKg = explicitVer;
            ri.IsFlagged = false;
          } else if (!isExactMatch && !hasExplicit) {
            ri.VerifiedKg = null;
            ri.IsFlagged = true;
            mismatchesCreated += 1;
            if (billingRole) {
              const variance = round3(drQty - reportedQty);
              const sign = variance > 0 ? '+' : '';
              st.Notification.push({
                NotificationID: nextId(st.Notification, 'NotificationID'),
                RoleID: billingRole.RoleID,
                NotificationType: 'WeightMismatch',
                ItemID: oi.ItemID || null,
                ReleaseID: releaseId,
                Message: ('Qty/weight mismatch flagged on ' + (wr.DeliveryReceiptNo || (order ? order.OrderNo : '#' + releaseId)) + ': Reported ' + reportedQty.toFixed(dec) + ' ' + unit + ' vs DR ' + drQty.toFixed(dec) + ' ' + unit + ' (' + sign + variance.toFixed(dec) + ' ' + unit + ') for ' + (s.ItemCode || '') + '.').slice(0, 255),
                IsRead: false,
                CreatedAt: new Date().toISOString()
              });
            }
          } else {
            ri.VerifiedKg = explicitVer;
            ri.IsFlagged = false;
          }

          if (!ri.IsFlagged && ri.VerifiedKg !== null) {
            st.Notification.forEach((n) => {
              if (n.NotificationType === 'WeightMismatch' && n.ReleaseID === releaseId && (!oi.ItemID || n.ItemID === oi.ItemID) && !n.IsRead) {
                n.IsRead = true;
              }
            });
          }
        }

        const orderRelIds = new Set(st.WarehouseRelease.filter((w) => w.OrderID === wr.OrderID).map((w) => w.ReleaseID));
        const allOrderRelItems = st.ReleaseItem.filter((x) => orderRelIds.has(x.ReleaseID));
        const thisRelItems = allOrderRelItems.filter((x) => x.ReleaseID === releaseId);
        const thisReleaseAnyFlagged = thisRelItems.some((x) => Boolean(x.IsFlagged));
        const thisReleaseAllVerified = thisRelItems.length > 0 && thisRelItems.every((x) => x.VerifiedKg !== null && !x.IsFlagged);
        const allOrderReleasesVerified = allOrderRelItems.length > 0 && allOrderRelItems.every((x) => x.VerifiedKg !== null && !x.IsFlagged);

        if (allOrderReleasesVerified && order && order.Status === 'Released') {
          order.Status = order.ConfirmedAt ? 'Confirmed' : 'Verified';
        }
        logAudit(st, user.userId, 'WarehouseRelease', releaseId, 'Update', null, { allVerified: thisReleaseAllVerified, mismatchesCreated, orderStatus: order ? order.Status : null });
        saveState(st);

        const hydratedItems = thisRelItems.map((ri) => {
          const oi = st.OrderItem.find((x) => x.OrderItemID === ri.OrderItemID) || {};
          const s = st.SteelItem.find((x) => x.ItemID === oi.ItemID) || {};
          const sb = ri.BatchID ? st.StockBatch.find((x) => x.BatchID === ri.BatchID) : null;
          return {
            ...ri,
            ItemID: oi.ItemID,
            ItemCode: s.ItemCode || '',
            ItemName: s.ItemName || '',
            BillingUnit: s.BillingUnit || 'Piece',
            NominalSize: s.NominalSize || null,
            ScheduleGauge: s.ScheduleGauge || null,
            OrderedQty: Number(oi.OrderedQty || 0),
            DiscountPct: Number(oi.DiscountPct || 0),
            BatchNo: sb ? sb.BatchNo : null
          };
        });

        return resp(200, {
          releaseId,
          orderId: wr.OrderID,
          orderNo: order ? order.OrderNo : '',
          orderStatus: order ? order.Status : null,
          allVerified: thisReleaseAllVerified,
          allOrderReleasesVerified,
          anyFlagged: thisReleaseAnyFlagged,
          mismatchesCreated,
          mismatchCount: mismatchesCreated,
          items: hydratedItems
        });
      }

      /* ---------- INVOICES (V8 VAT-Inc, V11 1% EWT, V15 Partial DR, V16 DueDate=DRDate+Terms) ---------- */
      if (m === 'GET' && (path === '/api/invoices/ready-to-invoice' || path === '/api/invoices/ready-orders')) {
        const deny = requireRoles(user, [ROLES.BILLING, ROLES.ADMIN]);
        if (deny) return deny;
        const readyReleases = getReadyToInvoiceReleases(st);
        return resp(200, { releases: readyReleases, orders: readyReleases });
      }

      if (m === 'GET' && path === '/api/invoices') {
        const deny = requireRoles(user, [ROLES.BILLING, ROLES.ACCOUNTING, ROLES.ADMIN]);
        if (deny) return deny;
        const q = String(query.q || '').trim().toLowerCase();
        const stFilter = String(query.status || '').trim();
        const stNorm = stFilter.toLowerCase();
        const cid = query.customerId ? Number(query.customerId) : null;
        const statusMap = { unpaid: 'Unpaid', 'partially paid': 'Partially Paid', paid: 'Paid', overdue: 'Overdue' };
        const exactStatus = stNorm && stNorm !== 'all' && stNorm !== 'open' ? (statusMap[stNorm] || stFilter) : null;

        const invoices = getAllInvoiceBalances(st)
          .filter((i) => {
            if (cid && i.CustomerID !== cid) return false;
            if (stNorm === 'open' && i.RemainingBalance <= 0) return false;
            else if (exactStatus && i.PaymentStatus !== exactStatus) return false;
            if (q && !(i.InvoiceNo.toLowerCase().includes(q) || i.CustomerName.toLowerCase().includes(q) || i.CustomerCode.toLowerCase().includes(q) || String(i.DeliveryReceiptNo || '').toLowerCase().includes(q) || String(i.OrderNo || '').toLowerCase().includes(q) || String(i.ReceiptNo || '').toLowerCase().includes(q))) return false;
            return true;
          })
          .sort((a, b) => toIsoDate(a.DueDate).localeCompare(toIsoDate(b.DueDate)) || b.InvoiceID - a.InvoiceID);

        const summary = {
          count: invoices.length,
          openCount: invoices.filter((i) => i.RemainingBalance > 0).length,
          overdueCount: invoices.filter((i) => i.PaymentStatus === 'Overdue').length,
          totalInvoiced: round2(invoices.reduce((s, i) => s + Number(i.TotalAmount), 0)),
          totalPaid: round2(invoices.reduce((s, i) => s + i.PaidTotal, 0)),
          totalInvoiceWithholding: round2(invoices.reduce((s, i) => s + i.InvoiceWithholdingTax, 0)),
          totalPaymentWithholding: round2(invoices.reduce((s, i) => s + i.PaymentWithholdingTotal, 0)),
          totalWithholding: round2(invoices.reduce((s, i) => s + i.WithholdingTotal, 0)),
          totalCreditMemos: round2(invoices.reduce((s, i) => s + i.CreditMemoTotal, 0)),
          totalDebitMemos: round2(invoices.reduce((s, i) => s + i.DebitMemoTotal, 0)),
          totalReceivables: round2(invoices.reduce((s, i) => s + Math.max(0, i.RemainingBalance), 0)),
          overdueAmount: round2(invoices.filter((i) => i.PaymentStatus === 'Overdue').reduce((s, i) => s + Math.max(0, i.RemainingBalance), 0))
        };
        return resp(200, { invoices, summary });
      }

      if (m === 'GET' && (match = path.match(/^\/api\/invoices\/(\d+)$/))) {
        const deny = requireRoles(user, [ROLES.BILLING, ROLES.ACCOUNTING, ROLES.ADMIN]);
        if (deny) return deny;
        const iid = Number(match[1]);
        const inv = st.Invoice.find((x) => x.InvoiceID === iid);
        if (!inv) return resp(404, { error: 'Invoice not found.' });
        const invoice = computeInvoiceBalance(st, inv);
        const lines = st.InvoiceLine.filter((l) => l.InvoiceID === iid).map((l) => {
          const s = st.SteelItem.find((x) => x.ItemID === l.ItemID) || {};
          const cat = st.ItemCategory.find((x) => x.CategoryID === s.CategoryID) || {};
          const p = st.PriceList.find((x) => x.PriceID === l.PriceID) || {};
          const ri = l.ReleaseItemID ? st.ReleaseItem.find((x) => x.ReleaseItemID === l.ReleaseItemID) : null;
          const oi = ri ? st.OrderItem.find((x) => x.OrderItemID === ri.OrderItemID) : null;
          const sb = ri && ri.BatchID ? st.StockBatch.find((x) => x.BatchID === ri.BatchID) : null;
          return {
            ...l,
            ItemCode: s.ItemCode || '',
            ItemName: s.ItemName || '',
            CategoryName: cat.CategoryName || '',
            BillingUnit: s.BillingUnit || 'Piece',
            NominalSize: s.NominalSize || null,
            ScheduleGauge: s.ScheduleGauge || null,
            EndType: s.EndType || null,
            LengthM: s.LengthM || null,
            StandardWeightKg: s.StandardWeightKg || null,
            BatchID: ri ? ri.BatchID : null,
            BatchNo: sb ? sb.BatchNo : null,
            ReportedKg: ri ? ri.ReportedKg : null,
            DeliveryReceiptKg: ri ? ri.DeliveryReceiptKg : null,
            VerifiedKg: ri ? ri.VerifiedKg : null,
            DiscountPct: oi ? Number(oi.DiscountPct || 0) : 0,
            ListUnitPrice: Number(p.UnitPrice || l.UnitPrice),
            PriceEffectiveDate: p.EffectiveDate || null
          };
        });
        const charges = st.InvoiceCharge.filter((c) => c.InvoiceID === iid);
        const payments = st.Payment.filter((p) => p.InvoiceID === iid)
          .sort((a, b) => toIsoDate(b.PaymentDate).localeCompare(toIsoDate(a.PaymentDate)) || b.PaymentID - a.PaymentID)
          .map((p) => ({
            ...p,
            TotalApplied: round2(Number(p.AmountReceived) + Number(p.WithholdingTax)),
            RecordedByName: getUserName(st, p.RecordedBy)
          }));
        const memos = st.AdjustmentMemo.filter((x) => x.InvoiceID === iid)
          .sort((a, b) => toIsoDate(b.IssueDate).localeCompare(toIsoDate(a.IssueDate)) || b.MemoID - a.MemoID)
          .map((x) => ({ ...x, IssuedByName: getUserName(st, x.IssuedBy) }));
        const disputes = st.BillingDispute.filter((d) => d.InvoiceID === iid)
          .sort((a, b) => toIsoDate(b.DateFiled).localeCompare(toIsoDate(a.DateFiled)) || b.DisputeID - a.DisputeID)
          .map((d) => ({ ...d, RecordedByName: getUserName(st, d.RecordedBy) }));
        return resp(200, { invoice, lines, charges, payments, memos, disputes });
      }

      if (m === 'POST' && path === '/api/invoices') {
        const deny = requireRoles(user, [ROLES.BILLING]);
        if (deny) return deny;
        const rawReleaseId = pick(b, 'ReleaseID', 'releaseId');
        const rawOrderId = pick(b, 'OrderID', 'orderId');
        const reqRelId = rawReleaseId !== undefined && rawReleaseId !== null && String(rawReleaseId).trim() !== '' ? Number(rawReleaseId) : null;
        const reqOrdId = rawOrderId !== undefined && rawOrderId !== null && String(rawOrderId).trim() !== '' ? Number(rawOrderId) : null;
        if (reqRelId === null && reqOrdId === null) return resp(400, { error: 'Either releaseId or orderId is required.' });

        let targetReleaseId = reqRelId;
        if (targetReleaseId === null) {
          const ord = st.CustomerOrder.find((o) => o.OrderID === reqOrdId);
          if (!ord) return resp(404, { error: 'Order not found.' });
          if (ord.Status === 'Cancelled') return resp(400, { error: 'Order ' + ord.OrderNo + ' is cancelled and cannot be invoiced.' });
          if (ord.Status === 'Pending') return resp(400, { error: 'Order ' + ord.OrderNo + ' has not been released by Warehouse Staff yet.' });

          const rels = st.WarehouseRelease.filter((wr) => wr.OrderID === reqOrdId);
          if (!rels.length) return resp(400, { error: 'Cannot issue invoice: no warehouse release exists for this order (REQ019).' });
          const uninvoicedRels = rels.filter((wr) => !st.Invoice.some((i) => i.ReleaseID === wr.ReleaseID));
          if (!uninvoicedRels.length) return resp(409, { error: 'All delivery receipts for Order ' + ord.OrderNo + ' have already been invoiced.' });

          const verifiedUninvoiced = uninvoicedRels.filter((wr) => {
            const ris = st.ReleaseItem.filter((ri) => ri.ReleaseID === wr.ReleaseID);
            return ris.length > 0 && ris.every((ri) => ri.VerifiedKg !== null && Number(ri.VerifiedKg) > 0 && !ri.IsFlagged);
          });
          if (verifiedUninvoiced.length > 1) {
            return resp(400, { error: 'Order ' + ord.OrderNo + ' has ' + verifiedUninvoiced.length + ' verified uninvoiced delivery receipts. Specify releaseId to invoice one DR at a time (V15).' });
          }
          if (verifiedUninvoiced.length === 0) {
            return resp(400, { error: 'Cannot issue invoice: warehouse release still requires quantity/weight verification with zero flags (REQ019).' });
          }
          targetReleaseId = verifiedUninvoiced[0].ReleaseID;
        }

        const wr = st.WarehouseRelease.find((x) => x.ReleaseID === targetReleaseId);
        if (!wr) return resp(404, { error: 'Warehouse release (Delivery Receipt) not found.' });
        const order = st.CustomerOrder.find((o) => o.OrderID === wr.OrderID);
        if (!order) return resp(404, { error: 'Parent order not found.' });
        if (reqOrdId !== null && reqOrdId !== order.OrderID) return resp(400, { error: 'ReleaseID does not belong to OrderID.' });
        if (st.Invoice.some((i) => i.ReleaseID === targetReleaseId)) {
          return resp(409, { error: 'Delivery Receipt ' + (wr.DeliveryReceiptNo || '#' + targetReleaseId) + ' has already been invoiced.' });
        }
        if (order.Status === 'Cancelled') return resp(400, { error: 'Order ' + order.OrderNo + ' is cancelled.' });

        const relItems = st.ReleaseItem.filter((ri) => ri.ReleaseID === targetReleaseId);
        if (!relItems.length || relItems.some((ri) => ri.VerifiedKg === null || Number(ri.VerifiedKg) <= 0 || ri.IsFlagged)) {
          return resp(400, { error: 'All release items on this DR must have verified quantities with zero flags before invoicing (REQ019).' });
        }

        const cust = st.Customer.find((c) => c.CustomerID === order.CustomerID);
        const invoiceDate = cleanStr(pick(b, 'InvoiceDate', 'invoiceDate'), 10) || todayIso();
        const drDateStr = toIsoDate(wr.ReleaseDate);
        const dueDate = addDaysIso(drDateStr, cust.CreditTermDays || 0);
        const rawCharges = Array.isArray(pick(b, 'charges', 'Charges')) ? pick(b, 'charges', 'Charges') : [];
        const applyEwt = parseBool(pick(b, 'applyEwt', 'applyEWT', 'ApplyEWT'), false);
        const rawWht = pick(b, 'withholdingTax', 'WithholdingTax');
        const hasExplicitWht = rawWht !== undefined && rawWht !== null && String(rawWht).trim() !== '';
        const explicitWht = hasExplicitWht ? round2(Number(rawWht)) : null;
        if (hasExplicitWht && (!Number.isFinite(explicitWht) || explicitWht < 0)) {
          return resp(400, { error: 'WithholdingTax must be a non-negative number.' });
        }

        const invoiceId = nextId(st.Invoice, 'InvoiceID');
        const invoiceNo = nextSeqCode(st.Invoice, 'InvoiceNo', 'INV-' + invoiceDate.slice(0, 4) + '-');
        const createdLines = [];
        let linesGross = 0;

        for (const ri of relItems) {
          const oi = st.OrderItem.find((x) => x.OrderItemID === ri.OrderItemID);
          const pr = st.PriceList.find((x) => x.PriceID === oi.PriceID);
          const s = st.SteelItem.find((x) => x.ItemID === oi.ItemID) || {};
          const discountPct = Number(oi.DiscountPct || 0);
          const listUnitPrice = Number(pr.UnitPrice);
          const unitPrice = round2(listUnitPrice * (1 - discountPct / 100));
          const quantity = Number(ri.VerifiedKg);
          const lt = round2(quantity * unitPrice);
          linesGross = round2(linesGross + lt);

          const line = {
            InvoiceLineID: nextId(st.InvoiceLine, 'InvoiceLineID'),
            InvoiceID: invoiceId,
            ItemID: oi.ItemID,
            ReleaseItemID: ri.ReleaseItemID,
            PriceID: oi.PriceID,
            Quantity: quantity,
            UnitPrice: unitPrice,
            LineTotal: lt
          };
          st.InvoiceLine.push(line);
          createdLines.push({
            ...line,
            ItemCode: s.ItemCode || '',
            ItemName: s.ItemName || '',
            BillingUnit: s.BillingUnit || 'Piece',
            NominalSize: s.NominalSize || null,
            ScheduleGauge: s.ScheduleGauge || null,
            DiscountPct: discountPct,
            ListUnitPrice: listUnitPrice
          });
        }

        const createdCharges = [];
        let chargesTotal = 0;
        for (const ch of rawCharges) {
          const rawAmt = pick(ch, 'Amount', 'amount');
          if (rawAmt === undefined || rawAmt === null || rawAmt === '') continue;
          const amt = round2(Number(rawAmt));
          if (!Number.isFinite(amt) || amt <= 0) continue;
          const ct = cleanStr(pick(ch, 'ChargeType', 'chargeType'), 15) || 'Other';
          if (!ALLOWED_CHARGE_TYPES.has(ct)) return resp(400, { error: 'ChargeType must be Delivery, Handling, Service, or Other.' });
          chargesTotal = round2(chargesTotal + amt);
          const chObj = {
            ChargeID: nextId(st.InvoiceCharge, 'ChargeID'),
            InvoiceID: invoiceId,
            ChargeType: ct,
            Description: cleanStr(pick(ch, 'Description', 'description'), 150),
            Amount: amt
          };
          st.InvoiceCharge.push(chObj);
          createdCharges.push(chObj);
        }

        const grossTotal = round2(linesGross + chargesTotal);
        const vat = computeVatInclusive(grossTotal, Boolean(cust.IsVATExempt));
        const withholdingTax = hasExplicitWht ? explicitWht : (applyEwt ? round2(vat.subtotal * 0.01) : 0.0);
        if (withholdingTax > vat.totalAmount) {
          return resp(400, { error: 'WithholdingTax cannot exceed Invoice TotalAmount.' });
        }

        const inv = {
          InvoiceID: invoiceId,
          InvoiceNo: invoiceNo,
          CustomerID: order.CustomerID,
          OrderID: order.OrderID,
          ReleaseID: targetReleaseId,
          SaleID: null,
          DRDate: drDateStr,
          InvoiceDate: invoiceDate,
          DueDate: dueDate,
          Subtotal: vat.subtotal,
          ChargesTotal: chargesTotal,
          VATRate: vat.vatRate,
          VATAmount: vat.vatAmount,
          TotalAmount: vat.totalAmount,
          WithholdingTax: withholdingTax,
          IssuedBy: user.userId
        };
        st.Invoice.push(inv);

        // V15: Mark Order as 'Invoiced' ONLY when all releases are invoiced AND full order qty is covered
        const orderRels = st.WarehouseRelease.filter((w) => w.OrderID === order.OrderID);
        const uninvoicedRelCount = orderRels.filter((w) => !st.Invoice.some((i) => i.ReleaseID === w.ReleaseID)).length;
        const uncoveredItems = st.OrderItem.filter((oi) => oi.OrderID === order.OrderID).filter((oi) => {
          const s = st.SteelItem.find((x) => x.ItemID === oi.ItemID) || {};
          const relQty = round3(st.ReleaseItem.filter((ri) => ri.OrderItemID === oi.OrderItemID).reduce((sum, x) => sum + Number(x.ReportedKg || 0), 0));
          return s.BillingUnit === 'Kg' ? relQty < Number(oi.OrderedQty) * 0.95 : relQty + 0.001 < Number(oi.OrderedQty);
        }).length;
        const isOrderFullyInvoiced = uninvoicedRelCount === 0 && uncoveredItems === 0;
        const nextOrderStatus = isOrderFullyInvoiced ? 'Invoiced' : order.Status;
        if (isOrderFullyInvoiced) order.Status = 'Invoiced';

        logAudit(st, user.userId, 'Invoice', invoiceId, 'Insert', { OrderID: order.OrderID, ReleaseID: targetReleaseId }, { ...inv, OrderStatus: nextOrderStatus });
        saveState(st);
        return resp(201, {
          invoice: computeInvoiceBalance(st, inv),
          lines: createdLines,
          charges: createdCharges,
          orderStatus: nextOrderStatus,
          isOrderFullyInvoiced
        });
      }

      if ((m === 'PUT' || m === 'PATCH' || m === 'DELETE') && /^\/api\/invoices\/\d+$/.test(path)) {
        return resp(403, { error: 'Issued invoices are immutable (REQ032 / trg_Invoice_PreventUpdate). Issue a Credit or Debit Memo instead.' });
      }

      /* ---------- PAYMENTS, AGING & SOA ---------- */
      if (m === 'GET' && path === '/api/payments') {
        const deny = requireRoles(user, [ROLES.ACCOUNTING, ROLES.ADMIN, ROLES.BILLING]);
        if (deny) return deny;
        const invFilter = query.invoiceId ? Number(query.invoiceId) : null;
        const custFilter = query.customerId ? Number(query.customerId) : null;
        const pmFilter = query.paymentMethod && query.paymentMethod.toLowerCase() !== 'all' ? query.paymentMethod : null;
        const fromDate = cleanStr(query.from, 10);
        const toDate = cleanStr(query.to, 10);
        const q = String(query.q || '').trim().toLowerCase();

        const payments = st.Payment.map((p) => {
          const inv = st.Invoice.find((i) => i.InvoiceID === p.InvoiceID) || {};
          const c = st.Customer.find((x) => x.CustomerID === inv.CustomerID) || {};
          return {
            ...p,
            InvoiceNo: inv.InvoiceNo || '',
            ReleaseID: inv.ReleaseID || null,
            DRDate: inv.DRDate || null,
            InvoiceWithholdingTax: Number(inv.WithholdingTax || 0),
            CustomerID: inv.CustomerID,
            CustomerCode: c.CustomerCode || '',
            CustomerName: c.CustomerName || '',
            TotalApplied: round2(Number(p.AmountReceived) + Number(p.WithholdingTax)),
            RecordedByName: getUserName(st, p.RecordedBy)
          };
        })
          .filter((p) => {
            if (invFilter && p.InvoiceID !== invFilter) return false;
            if (custFilter && p.CustomerID !== custFilter) return false;
            if (pmFilter && p.PaymentMethod !== pmFilter) return false;
            if (fromDate && toIsoDate(p.PaymentDate) < fromDate) return false;
            if (toDate && toIsoDate(p.PaymentDate) > toDate) return false;
            if (q && !(p.InvoiceNo.toLowerCase().includes(q) || p.CustomerName.toLowerCase().includes(q) || p.CustomerCode.toLowerCase().includes(q) || String(p.ReferenceNo || '').toLowerCase().includes(q))) return false;
            return true;
          })
          .sort((a, b) => toIsoDate(b.PaymentDate).localeCompare(toIsoDate(a.PaymentDate)) || b.PaymentID - a.PaymentID);

        return resp(200, {
          payments,
          summary: {
            count: payments.length,
            totalReceived: round2(payments.reduce((s, p) => s + Number(p.AmountReceived), 0)),
            totalWithholding: round2(payments.reduce((s, p) => s + Number(p.WithholdingTax), 0)),
            totalApplied: round2(payments.reduce((s, p) => s + Number(p.TotalApplied), 0))
          }
        });
      }

      if (m === 'POST' && path === '/api/payments') {
        const deny = requireRoles(user, [ROLES.ACCOUNTING]);
        if (deny) return deny;
        const iid = Number(pick(b, 'InvoiceID', 'invoiceId'));
        const inv = st.Invoice.find((x) => x.InvoiceID === iid);
        if (!inv) return resp(404, { error: 'Invoice not found.' });
        const curBal = computeInvoiceBalance(st, inv);
        if (curBal.RemainingBalance <= 0) return resp(400, { error: 'Invoice ' + curBal.InvoiceNo + ' is already fully paid.' });

        const amt = round2(Number(pick(b, 'AmountReceived', 'amountReceived') || 0));
        const ewt = round2(Number(pick(b, 'WithholdingTax', 'withholdingTax') || 0));
        const pm = cleanStr(pick(b, 'PaymentMethod', 'paymentMethod'), 25) || 'Cash';
        if (!ALLOWED_PAYMENT_METHODS.has(pm)) {
          return resp(400, { error: 'PaymentMethod must be Cash, Dated Check, PDC, Bank Transfer, GCash/Maya, or Other.' });
        }
        if (!Number.isFinite(amt) || amt < 0 || !Number.isFinite(ewt) || ewt < 0) {
          return resp(400, { error: 'AmountReceived and WithholdingTax must be non-negative.' });
        }
        const totalApplied = round2(amt + ewt);
        if (totalApplied <= 0) return resp(400, { error: 'AmountReceived + WithholdingTax must be greater than 0.' });
        if (totalApplied > round2(curBal.RemainingBalance + 0.01)) {
          return resp(400, { error: 'Total applied (PHP ' + totalApplied.toFixed(2) + ') exceeds remaining balance (PHP ' + curBal.RemainingBalance.toFixed(2) + ') on ' + curBal.InvoiceNo + '.' });
        }
        const pay = {
          PaymentID: nextId(st.Payment, 'PaymentID'),
          InvoiceID: iid,
          PaymentDate: cleanStr(pick(b, 'PaymentDate', 'paymentDate'), 10) || todayIso(),
          AmountReceived: amt,
          WithholdingTax: ewt,
          PaymentMethod: pm,
          ReferenceNo: cleanStr(pick(b, 'ReferenceNo', 'referenceNo'), 50),
          RecordedBy: user.userId
        };
        st.Payment.push(pay);
        const updatedInv = computeInvoiceBalance(st, inv);
        logAudit(st, user.userId, 'Payment', pay.PaymentID, 'Insert', { RemainingBalance: curBal.RemainingBalance }, { ...pay, NewRemainingBalance: updatedInv.RemainingBalance });
        saveState(st);
        return resp(201, {
          payment: { ...pay, InvoiceNo: curBal.InvoiceNo, CustomerName: curBal.CustomerName, TotalApplied: totalApplied, RecordedByName: user.fullName },
          invoice: updatedInv
        });
      }

      if (m === 'GET' && path === '/api/receivables/aging') {
        const deny = requireRoles(user, [ROLES.ACCOUNTING, ROLES.ADMIN, ROLES.BILLING]);
        if (deny) return deny;
        const rows = getReceivablesAgingRows(st, query.customerId ? Number(query.customerId) : null);
        const bucketDefs = [
          { key: 'current', label: 'Current', field: 'CurrentBucket', sqlBucket: 'Current' },
          { key: '1-30', label: '1-30 Days', field: 'Bucket1To30', sqlBucket: '1-30 Days' },
          { key: '31-60', label: '31-60 Days', field: 'Bucket31To60', sqlBucket: '31-60 Days' },
          { key: '61-90', label: '61-90 Days', field: 'Bucket61To90', sqlBucket: '61-90 Days' },
          { key: 'over90', label: 'Over 90 Days', field: 'BucketOver90', sqlBucket: '90+ Days' }
        ];
        const buckets = bucketDefs.map((bd) => ({
          key: bd.key,
          label: bd.label,
          sqlBucket: bd.sqlBucket,
          amount: round2(rows.reduce((s, r) => s + Number(r[bd.field] || 0), 0)),
          count: rows.filter((r) => r.AgingBucket === bd.sqlBucket).length
        }));
        const custMap = new Map();
        for (const r of rows) {
          if (!custMap.has(r.CustomerID)) {
            custMap.set(r.CustomerID, {
              CustomerID: r.CustomerID,
              CustomerCode: r.CustomerCode,
              CustomerName: r.CustomerName,
              CreditTermDays: r.CreditTermDays,
              CreditLimit: r.CreditLimit === null || r.CreditLimit === undefined ? null : Number(r.CreditLimit),
              IsVATExempt: Boolean(r.IsVATExempt),
              invoiceCount: 0, current: 0, days1to30: 0, days31to60: 0, days61to90: 0, over90: 0, totalBalance: 0, maxDaysOverdue: 0
            });
          }
          const e = custMap.get(r.CustomerID);
          e.invoiceCount += 1;
          e.current = round2(e.current + r.CurrentBucket);
          e.days1to30 = round2(e.days1to30 + r.Bucket1To30);
          e.days31to60 = round2(e.days31to60 + r.Bucket31To60);
          e.days61to90 = round2(e.days61to90 + r.Bucket61To90);
          e.over90 = round2(e.over90 + r.BucketOver90);
          e.totalBalance = round2(e.totalBalance + r.RemainingBalance);
          e.maxDaysOverdue = Math.max(e.maxDaysOverdue, r.DaysOverdue);
        }
        const customers = Array.from(custMap.values()).sort((a, b) => b.totalBalance - a.totalBalance);
        const totals = {
          totalReceivables: round2(rows.reduce((s, r) => s + r.RemainingBalance, 0)),
          current: buckets[0].amount,
          days1to30: buckets[1].amount,
          days31to60: buckets[2].amount,
          days61to90: buckets[3].amount,
          over90: buckets[4].amount,
          overdueTotal: round2(buckets[1].amount + buckets[2].amount + buckets[3].amount + buckets[4].amount),
          invoiceCount: rows.length,
          customerCount: customers.length
        };
        return resp(200, { generatedAt: new Date().toISOString(), rows, buckets, totals, customers });
      }

      if (m === 'GET' && (match = path.match(/^\/api\/receivables\/soa\/(\d+)$/))) {
        const deny = requireRoles(user, [ROLES.ACCOUNTING, ROLES.ADMIN]);
        if (deny) return deny;
        const cid = Number(match[1]);
        const customer = st.Customer.find((x) => x.CustomerID === cid);
        if (!customer) return resp(404, { error: 'Customer not found.' });
        const invoices = getAllInvoiceBalances(st)
          .filter((i) => i.CustomerID === cid)
          .sort((a, b) => toIsoDate(a.InvoiceDate).localeCompare(toIsoDate(b.InvoiceDate)) || a.InvoiceID - b.InvoiceID);
        const invIds = new Set(invoices.map((i) => i.InvoiceID));
        const payments = st.Payment.filter((p) => invIds.has(p.InvoiceID))
          .sort((a, b) => toIsoDate(a.PaymentDate).localeCompare(toIsoDate(b.PaymentDate)) || a.PaymentID - b.PaymentID)
          .map((p) => {
            const i = invoices.find((x) => x.InvoiceID === p.InvoiceID) || {};
            return { ...p, InvoiceNo: i.InvoiceNo || '', TotalApplied: round2(Number(p.AmountReceived) + Number(p.WithholdingTax)), RecordedByName: getUserName(st, p.RecordedBy) };
          });
        const memos = st.AdjustmentMemo.filter((x) => invIds.has(x.InvoiceID))
          .sort((a, b) => toIsoDate(a.IssueDate).localeCompare(toIsoDate(b.IssueDate)) || a.MemoID - b.MemoID)
          .map((x) => {
            const i = invoices.find((y) => y.InvoiceID === x.InvoiceID) || {};
            return { ...x, InvoiceNo: i.InvoiceNo || '', IssuedByName: getUserName(st, x.IssuedBy) };
          });
        const aRows = getReceivablesAgingRows(st, cid);
        const curB = round2(aRows.reduce((s, r) => s + r.CurrentBucket, 0));
        const b1 = round2(aRows.reduce((s, r) => s + r.Bucket1To30, 0));
        const b2 = round2(aRows.reduce((s, r) => s + r.Bucket31To60, 0));
        const b3 = round2(aRows.reduce((s, r) => s + r.Bucket61To90, 0));
        const b4 = round2(aRows.reduce((s, r) => s + r.BucketOver90, 0));
        const totalOut = round2(aRows.reduce((s, r) => s + r.RemainingBalance, 0));
        const aging = {
          current: curB, days1to30: b1, days31to60: b2, days61to90: b3,
          days1To30: b1, days31To60: b2, days61To90: b3, over90: b4,
          CurrentBucket: curB, Bucket1To30: b1, Bucket31To60: b2, Bucket61To90: b3, BucketOver90: b4,
          totalOutstanding: totalOut
        };
        const summary = {
          invoiceCount: invoices.length,
          openInvoiceCount: invoices.filter((i) => i.RemainingBalance > 0).length,
          totalInvoiced: round2(invoices.reduce((s, i) => s + Number(i.TotalAmount), 0)),
          totalPaid: round2(invoices.reduce((s, i) => s + i.PaidTotal, 0)),
          totalInvoiceWithholding: round2(invoices.reduce((s, i) => s + i.InvoiceWithholdingTax, 0)),
          totalPaymentWithholding: round2(invoices.reduce((s, i) => s + i.PaymentWithholdingTotal, 0)),
          totalWithholding: round2(invoices.reduce((s, i) => s + i.WithholdingTotal, 0)),
          totalCreditMemos: round2(invoices.reduce((s, i) => s + i.CreditMemoTotal, 0)),
          totalDebitMemos: round2(invoices.reduce((s, i) => s + i.DebitMemoTotal, 0)),
          totalOutstanding: totalOut,
          overdueAmount: round2(b1 + b2 + b3 + b4)
        };
        return resp(200, { generatedAt: new Date().toISOString(), customer, invoices, payments, memos, aging, totalOutstanding: totalOut, summary });
      }

      /* ---------- DISPUTES & MEMOS (V14 RBAC!) ---------- */
      if (m === 'GET' && path === '/api/disputes') {
        const deny = requireRoles(user, [ROLES.BILLING, ROLES.ACCOUNTING, ROLES.ADMIN]);
        if (deny) return deny;
        const stFilter = query.status && query.status.toLowerCase() !== 'all' ? query.status : null;
        const invFilter = query.invoiceId ? Number(query.invoiceId) : null;
        const q = String(query.q || '').trim().toLowerCase();

        const disputes = st.BillingDispute.map((d) => {
          const inv = st.Invoice.find((i) => i.InvoiceID === d.InvoiceID);
          const bal = inv ? computeInvoiceBalance(st, inv) : {};
          const linkedMemos = st.AdjustmentMemo
            .filter((x) => x.DisputeID === d.DisputeID)
            .map((x) => ({ ...x, IssuedByName: getUserName(st, x.IssuedBy) }));
          return {
            ...d,
            InvoiceNo: bal.InvoiceNo || '',
            DeliveryReceiptNo: bal.DeliveryReceiptNo || null,
            CustomerID: bal.CustomerID,
            CustomerCode: bal.CustomerCode || '',
            CustomerName: bal.CustomerName || '',
            InvoiceTotalAmount: bal.TotalAmount || 0,
            InvoiceWithholdingTax: bal.InvoiceWithholdingTax || 0,
            WithholdingTotal: bal.WithholdingTotal || 0,
            InvoiceRemainingBalance: bal.RemainingBalance || 0,
            InvoicePaymentStatus: bal.PaymentStatus || '',
            RecordedByName: getUserName(st, d.RecordedBy),
            MemoCount: linkedMemos.length,
            memos: linkedMemos
          };
        })
          .filter((d) => {
            if (stFilter && d.Status !== stFilter) return false;
            if (invFilter && d.InvoiceID !== invFilter) return false;
            if (q && !(d.InvoiceNo.toLowerCase().includes(q) || d.CustomerName.toLowerCase().includes(q) || d.CustomerCode.toLowerCase().includes(q) || String(d.Description || '').toLowerCase().includes(q))) return false;
            return true;
          })
          .sort((a, b) => (a.Status === 'Open' ? 0 : 1) - (b.Status === 'Open' ? 0 : 1) || toIsoDate(b.DateFiled).localeCompare(toIsoDate(a.DateFiled)) || b.DisputeID - a.DisputeID);

        const openCount = disputes.filter((d) => d.Status === 'Open').length;
        const resolvedCount = disputes.filter((d) => d.Status === 'Resolved').length;
        return resp(200, {
          disputes,
          summary: { total: disputes.length, openCount, resolvedCount, open: openCount, resolved: resolvedCount }
        });
      }

      // V14: Intake logging allowed for Billing Clerk, Accounting Staff, Admin / Management
      if (m === 'POST' && path === '/api/disputes') {
        const deny = requireRoles(user, [ROLES.BILLING, ROLES.ACCOUNTING, ROLES.ADMIN]);
        if (deny) return deny;
        const iid = Number(pick(b, 'InvoiceID', 'invoiceId'));
        const inv = st.Invoice.find((i) => i.InvoiceID === iid);
        if (!inv) return resp(404, { error: 'Invoice not found.' });
        const dtype = cleanStr(pick(b, 'DisputeType', 'disputeType'), 10) || 'Quantity';
        if (!ALLOWED_DISPUTE_TYPES.has(dtype)) return resp(400, { error: 'DisputeType must be Quantity or Price.' });
        const desc = cleanStr(pick(b, 'Description', 'description'), 500);
        if (!desc) return resp(400, { error: 'Dispute description is required.' });
        const bal = computeInvoiceBalance(st, inv);
        const created = {
          DisputeID: nextId(st.BillingDispute, 'DisputeID'),
          InvoiceID: iid,
          DisputeType: dtype,
          Description: desc,
          Status: 'Open',
          DateFiled: cleanStr(pick(b, 'DateFiled', 'dateFiled'), 10) || todayIso(),
          DateResolved: null,
          RecordedBy: user.userId
        };
        st.BillingDispute.push(created);
        logAudit(st, user.userId, 'BillingDispute', created.DisputeID, 'Insert', null, created);
        saveState(st);
        return resp(201, {
          dispute: { ...created, InvoiceNo: bal.InvoiceNo, CustomerName: bal.CustomerName, RecordedByName: user.fullName, memos: [] }
        });
      }

      // V14 RBAC: Accounting Staff & Admin / Management ONLY (Billing Clerk gets 403 Forbidden!)
      if (m === 'PATCH' && (match = path.match(/^\/api\/disputes\/(\d+)\/resolve$/))) {
        const deny = requireRoles(user, [ROLES.ACCOUNTING, ROLES.ADMIN]);
        if (deny) return deny;
        const did = Number(match[1]);
        const d = st.BillingDispute.find((x) => x.DisputeID === did);
        if (!d) return resp(404, { error: 'Billing dispute not found.' });
        if (d.Status === 'Resolved') return resp(400, { error: 'This billing dispute is already resolved.' });
        const filedDate = toIsoDate(d.DateFiled);
        const rawResolved = cleanStr(pick(b, 'DateResolved', 'dateResolved'), 10);
        let dateResolved = rawResolved || todayIso();
        if (!rawResolved && filedDate && dateResolved < filedDate) dateResolved = filedDate;
        if (filedDate && dateResolved < filedDate) {
          return resp(400, { error: 'DateResolved (' + dateResolved + ') cannot be earlier than DateFiled (' + filedDate + ').' });
        }
        d.Status = 'Resolved';
        d.DateResolved = dateResolved;
        const inv = st.Invoice.find((i) => i.InvoiceID === d.InvoiceID) || {};
        logAudit(st, user.userId, 'BillingDispute', did, 'Update', { Status: 'Open' }, { Status: 'Resolved', DateResolved: dateResolved });
        saveState(st);
        return resp(200, { dispute: { ...d, InvoiceNo: inv.InvoiceNo || '' } });
      }

      if (m === 'GET' && path === '/api/memos') {
        const deny = requireRoles(user, [ROLES.BILLING, ROLES.ACCOUNTING, ROLES.ADMIN]);
        if (deny) return deny;
        const typeFilter = query.memoType && query.memoType.toLowerCase() !== 'all' ? query.memoType : null;
        const invFilter = query.invoiceId ? Number(query.invoiceId) : null;
        const q = String(query.q || '').trim().toLowerCase();

        const memos = st.AdjustmentMemo.map((x) => {
          const inv = st.Invoice.find((i) => i.InvoiceID === x.InvoiceID);
          const bal = inv ? computeInvoiceBalance(st, inv) : {};
          const disp = x.DisputeID ? st.BillingDispute.find((d) => d.DisputeID === x.DisputeID) : null;
          return {
            ...x,
            InvoiceNo: bal.InvoiceNo || '',
            DeliveryReceiptNo: bal.DeliveryReceiptNo || null,
            CustomerID: bal.CustomerID,
            CustomerCode: bal.CustomerCode || '',
            CustomerName: bal.CustomerName || '',
            InvoiceTotalAmount: bal.TotalAmount || 0,
            InvoiceWithholdingTax: bal.InvoiceWithholdingTax || 0,
            WithholdingTotal: bal.WithholdingTotal || 0,
            InvoiceRemainingBalance: bal.RemainingBalance || 0,
            InvoicePaymentStatus: bal.PaymentStatus || '',
            DisputeType: disp ? disp.DisputeType : null,
            DisputeStatus: disp ? disp.Status : null,
            IssuedByName: getUserName(st, x.IssuedBy)
          };
        })
          .filter((x) => {
            if (typeFilter && x.MemoType !== typeFilter) return false;
            if (invFilter && x.InvoiceID !== invFilter) return false;
            if (q && !(x.MemoNo.toLowerCase().includes(q) || x.InvoiceNo.toLowerCase().includes(q) || x.CustomerName.toLowerCase().includes(q) || String(x.Reason || '').toLowerCase().includes(q))) return false;
            return true;
          })
          .sort((a, b) => toIsoDate(b.IssueDate).localeCompare(toIsoDate(a.IssueDate)) || b.MemoID - a.MemoID);

        const credits = memos.filter((x) => x.MemoType === 'Credit');
        const debits = memos.filter((x) => x.MemoType === 'Debit');
        const totalCreditAmount = round2(credits.reduce((s, x) => s + Number(x.Amount), 0));
        const totalDebitAmount = round2(debits.reduce((s, x) => s + Number(x.Amount), 0));
        return resp(200, {
          memos,
          summary: {
            total: memos.length,
            creditCount: credits.length,
            debitCount: debits.length,
            totalCreditAmount,
            totalDebitAmount,
            creditTotal: totalCreditAmount,
            debitTotal: totalDebitAmount
          }
        });
      }

      // V14 RBAC: Accounting Staff & Admin / Management ONLY (Billing Clerk gets 403 Forbidden!)
      if (m === 'POST' && path === '/api/memos') {
        const deny = requireRoles(user, [ROLES.ACCOUNTING, ROLES.ADMIN]);
        if (deny) return deny;
        const iid = Number(pick(b, 'InvoiceID', 'invoiceId'));
        const inv = st.Invoice.find((i) => i.InvoiceID === iid);
        if (!inv) return resp(404, { error: 'Invoice not found.' });
        const memoType = cleanStr(pick(b, 'MemoType', 'memoType'), 6);
        if (!ALLOWED_MEMO_TYPES.has(memoType)) return resp(400, { error: 'MemoType must be Credit or Debit.' });
        const amt = round2(Number(pick(b, 'Amount', 'amount')));
        const reason = cleanStr(pick(b, 'Reason', 'reason'), 255);
        if (!Number.isFinite(amt) || amt <= 0 || !reason) return resp(400, { error: 'Valid amount > 0 and clear reason are required.' });
        const rawDisp = pick(b, 'DisputeID', 'disputeId');
        const disputeId = rawDisp !== undefined && rawDisp !== null && String(rawDisp).trim() !== '' ? Number(rawDisp) : null;
        if (disputeId !== null) {
          const disp = st.BillingDispute.find((d) => d.DisputeID === disputeId);
          if (!disp) return resp(404, { error: 'Referenced billing dispute not found.' });
          if (disp.InvoiceID !== iid) return resp(400, { error: 'Referenced billing dispute does not belong to the selected invoice.' });
        }
        const issueDate = cleanStr(pick(b, 'IssueDate', 'issueDate'), 10) || todayIso();
        const prefix = (memoType === 'Credit' ? 'CM-' : 'DM-') + issueDate.slice(0, 4) + '-';
        const beforeInv = computeInvoiceBalance(st, inv);
        const memo = {
          MemoID: nextId(st.AdjustmentMemo, 'MemoID'),
          MemoNo: nextSeqCode(st.AdjustmentMemo, 'MemoNo', prefix),
          InvoiceID: iid,
          DisputeID: disputeId,
          MemoType: memoType,
          Amount: amt,
          Reason: reason,
          IssueDate: issueDate,
          IssuedBy: user.userId
        };
        st.AdjustmentMemo.push(memo);
        const updatedInvoice = computeInvoiceBalance(st, inv);
        logAudit(st, user.userId, 'AdjustmentMemo', memo.MemoID, 'Insert', { RemainingBalance: beforeInv.RemainingBalance }, { ...memo, NewRemainingBalance: updatedInvoice.RemainingBalance });
        saveState(st);
        return resp(201, {
          memo: { ...memo, InvoiceNo: beforeInv.InvoiceNo, CustomerName: beforeInv.CustomerName, IssuedByName: user.fullName },
          invoice: updatedInvoice
        });
      }

      /* ---------- POINT OF SALE (POS — Dual-Unit, VAT-Inclusive, 1% EWT, 7 Methods) ---------- */
      if (m === 'GET' && path === '/api/pos/sales') {
        const deny = requireRoles(user, [ROLES.BILLING, ROLES.ADMIN]);
        if (deny) return deny;
        const q = String(query.q || '').trim().toLowerCase();
        const pmFilter = query.paymentMethod && query.paymentMethod.toLowerCase() !== 'all' ? query.paymentMethod : null;
        const fromDate = cleanStr(query.from, 10);
        const toDate = cleanStr(query.to, 10);

        const sales = st.Sale.map((s) => {
          const c = s.CustomerID ? st.Customer.find((x) => x.CustomerID === s.CustomerID) : null;
          const items = st.SaleItem.filter((si) => si.SaleID === s.SaleID);
          const inv = st.Invoice.find((i) => i.SaleID === s.SaleID);
          const totalQty = round3(items.reduce((sum, x) => sum + Number(x.WeightKg || 0), 0));
          const wht = round2(Number(s.WithholdingTax || 0));
          return {
            ...s,
            WithholdingTax: wht,
            NetDue: round2(Number(s.TotalAmount) - wht),
            CustomerCode: c ? c.CustomerCode : 'WALK-IN',
            CustomerName: c ? c.CustomerName : 'Walk-In Customer',
            ProcessedByName: getUserName(st, s.ProcessedBy),
            ItemCount: items.length,
            TotalQty: totalQty,
            TotalWeightKg: totalQty,
            LinkedInvoiceID: inv ? inv.InvoiceID : null,
            LinkedInvoiceNo: inv ? inv.InvoiceNo : null
          };
        })
          .filter((s) => {
            if (pmFilter && s.PaymentMethod !== pmFilter) return false;
            if (fromDate && toIsoDate(s.SaleDate) < fromDate) return false;
            if (toDate && toIsoDate(s.SaleDate) > toDate) return false;
            if (q && !(s.ReceiptNo.toLowerCase().includes(q) || s.CustomerName.toLowerCase().includes(q) || s.CustomerCode.toLowerCase().includes(q) || String(s.LinkedInvoiceNo || '').toLowerCase().includes(q))) return false;
            return true;
          })
          .sort((a, b) => String(b.SaleDate).localeCompare(String(a.SaleDate)) || b.SaleID - a.SaleID);

        const totalQty = round3(sales.reduce((sum, s) => sum + s.TotalQty, 0));
        return resp(200, {
          sales,
          summary: {
            count: sales.length,
            totalAmount: round2(sales.reduce((sum, s) => sum + Number(s.TotalAmount), 0)),
            totalWithholding: round2(sales.reduce((sum, s) => sum + Number(s.WithholdingTax || 0), 0)),
            totalQty,
            totalWeightKg: totalQty,
            cashCount: sales.filter((s) => s.PaymentMethod === 'Cash').length,
            creditCount: sales.filter((s) => s.PaymentMethod === 'Credit').length
          }
        });
      }

      if (m === 'GET' && (match = path.match(/^\/api\/pos\/sales\/(\d+)$/))) {
        const deny = requireRoles(user, [ROLES.BILLING, ROLES.ADMIN]);
        if (deny) return deny;
        const sid = Number(match[1]);
        const s = st.Sale.find((x) => x.SaleID === sid);
        if (!s) return resp(404, { error: 'POS sale not found.' });
        const c = s.CustomerID ? st.Customer.find((x) => x.CustomerID === s.CustomerID) : null;
        const inv = st.Invoice.find((i) => i.SaleID === sid);
        const invBal = inv ? computeInvoiceBalance(st, inv) : null;
        const items = st.SaleItem.filter((si) => si.SaleID === sid).map((si) => {
          const it = st.SteelItem.find((x) => x.ItemID === si.ItemID) || {};
          const cat = st.ItemCategory.find((x) => x.CategoryID === it.CategoryID) || {};
          const sb = si.BatchID ? st.StockBatch.find((x) => x.BatchID === si.BatchID) : null;
          return {
            ...si,
            Quantity: Number(si.WeightKg),
            ItemCode: it.ItemCode || '',
            ItemName: it.ItemName || '',
            CategoryName: cat.CategoryName || '',
            BillingUnit: it.BillingUnit || 'Piece',
            NominalSize: it.NominalSize || null,
            ScheduleGauge: it.ScheduleGauge || null,
            EndType: it.EndType || null,
            LengthM: it.LengthM || null,
            StandardWeightKg: it.StandardWeightKg || null,
            BatchNo: sb ? sb.BatchNo : null
          };
        });
        const wht = round2(Number(s.WithholdingTax || 0));
        return resp(200, {
          sale: {
            ...s,
            WithholdingTax: wht,
            NetDue: round2(Number(s.TotalAmount) - wht),
            CustomerCode: c ? c.CustomerCode : 'WALK-IN',
            CustomerName: c ? c.CustomerName : 'Walk-In Customer',
            CustomerAddress: c ? c.Address : null,
            CustomerTIN: c ? c.TIN : null,
            TIN: c ? c.TIN : null,
            CreditTermDays: c ? c.CreditTermDays : 0,
            IsVATExempt: c ? Boolean(c.IsVATExempt) : false,
            ProcessedByName: getUserName(st, s.ProcessedBy),
            LinkedInvoiceID: invBal ? invBal.InvoiceID : null,
            LinkedInvoiceNo: invBal ? invBal.InvoiceNo : null,
            InvoiceNo: invBal ? invBal.InvoiceNo : null,
            LinkedInvoiceDueDate: invBal ? invBal.DueDate : null,
            DueDate: invBal ? invBal.DueDate : null,
            LinkedInvoiceRemainingBalance: invBal ? invBal.RemainingBalance : null,
            LinkedInvoicePaymentStatus: invBal ? invBal.PaymentStatus : null
          },
          items,
          linkedInvoice: invBal,
          createdInvoice: invBal
        });
      }

      if (m === 'POST' && path === '/api/pos/sales') {
        const deny = requireRoles(user, [ROLES.BILLING]);
        if (deny) return deny;
        const paymentMethod = cleanStr(pick(b, 'PaymentMethod', 'paymentMethod'), 25) || 'Cash';
        if (!ALLOWED_POS_PAYMENT_METHODS.has(paymentMethod)) {
          return resp(400, { error: 'PaymentMethod must be Cash, Dated Check, PDC, Bank Transfer, GCash/Maya, Credit, or Other.' });
        }
        const rawCid = pick(b, 'CustomerID', 'customerId');
        const cid = rawCid !== undefined && rawCid !== null && String(rawCid).trim() !== '' ? Number(rawCid) : null;
        const cust = cid ? st.Customer.find((c) => c.CustomerID === cid && c.IsActive) : null;
        if (cid && !cust) return resp(400, { error: 'Selected active customer not found.' });
        if (paymentMethod === 'Credit' && !cust) return resp(400, { error: 'A registered active customer is required for Credit POS sales.' });
        const itemsIn = Array.isArray(pick(b, 'items', 'Items')) ? pick(b, 'items', 'Items') : [];
        if (!itemsIn.length) return resp(400, { error: 'At least one steel item is required for a POS sale.' });

        const applyEwt = parseBool(pick(b, 'applyEwt', 'applyEWT', 'ApplyEWT'), false);
        const rawWht = pick(b, 'withholdingTax', 'WithholdingTax');
        const hasExplicitWht = rawWht !== undefined && rawWht !== null && String(rawWht).trim() !== '';
        const explicitWht = hasExplicitWht ? round2(Number(rawWht)) : null;
        if (hasExplicitWht && (!Number.isFinite(explicitWht) || explicitWht < 0)) {
          return resp(400, { error: 'WithholdingTax must be a non-negative number.' });
        }

        const today = todayIso();
        const resolved = [];
        for (const it of itemsIn) {
          const itemId = Number(pick(it, 'ItemID', 'itemId'));
          const qty = round3(Number(pick(it, 'quantity', 'Quantity', 'qty', 'Qty', 'WeightKg', 'weightKg')));
          if (!Number.isFinite(qty) || qty <= 0) return resp(400, { error: 'Cart item quantity must be greater than 0.' });
          const steelItem = st.SteelItem.find((x) => x.ItemID === itemId && x.IsActive);
          const pr = getActivePriceForDate(st, itemId, today);
          if (!steelItem || !pr) return resp(400, { error: 'Item ID ' + itemId + ' is inactive or has no current approved price.' });
          const cat = st.ItemCategory.find((x) => x.CategoryID === steelItem.CategoryID) || {};
          const unitPrice = Number(pr.UnitPrice);
          resolved.push({ steelItem, cat, qty, pr, unitPrice, lineTotal: round2(qty * unitPrice) });
        }

        const grossTotal = round2(resolved.reduce((s, r) => s + r.lineTotal, 0));
        const vat = computeVatInclusive(grossTotal, Boolean(cust && cust.IsVATExempt));
        const withholdingTax = hasExplicitWht ? explicitWht : (applyEwt ? round2(vat.subtotal * 0.01) : 0.0);
        if (withholdingTax > vat.totalAmount) return resp(400, { error: 'WithholdingTax cannot exceed Total Amount.' });
        const netDue = round2(vat.totalAmount - withholdingTax);

        let tendered = null;
        let change = null;
        if (paymentMethod === 'Cash') {
          tendered = round2(Number(pick(b, 'AmountTendered', 'amountTendered')));
          if (!Number.isFinite(tendered) || tendered < netDue - 0.001) {
            return resp(400, { error: 'Amount tendered must be at least Net Due (PHP ' + netDue.toFixed(2) + ').' });
          }
          change = Math.max(0, round2(tendered - netDue));
        }

        const saleId = nextId(st.Sale, 'SaleID');
        const receiptNo = nextSeqCode(st.Sale, 'ReceiptNo', 'OR-' + today.slice(0, 4) + '-');
        const sale = {
          SaleID: saleId,
          ReceiptNo: receiptNo,
          CustomerID: cid,
          SaleDate: new Date().toISOString(),
          PaymentMethod: paymentMethod,
          PaymentReference: cleanStr(pick(b, 'PaymentReference', 'paymentReference'), 50),
          Subtotal: vat.subtotal,
          VATRate: vat.vatRate,
          VATAmount: vat.vatAmount,
          TotalAmount: vat.totalAmount,
          WithholdingTax: withholdingTax,
          AmountTendered: tendered,
          ChangeAmount: change,
          ProcessedBy: user.userId
        };

        const createdItems = [];
        for (const r of resolved) {
          const fifo = execFIFO(st, { itemId: r.steelItem.ItemID, quantityKg: r.qty, movementType: 'Sale', referenceNo: receiptNo, movedBy: user.userId });
          const primaryB = fifo.batches.find((x) => Number(x.BatchID) === Number(fifo.primaryBatchId));
          const si = {
            SaleItemID: nextId(st.SaleItem, 'SaleItemID'),
            SaleID: saleId,
            ItemID: r.steelItem.ItemID,
            BatchID: fifo.primaryBatchId,
            PriceID: r.pr.PriceID,
            WeightKg: r.qty,
            UnitPrice: r.unitPrice,
            LineTotal: r.lineTotal
          };
          st.SaleItem.push(si);
          createdItems.push({
            ...si,
            Quantity: r.qty,
            ItemCode: r.steelItem.ItemCode,
            ItemName: r.steelItem.ItemName,
            CategoryName: r.cat.CategoryName || '',
            BillingUnit: r.steelItem.BillingUnit,
            NominalSize: r.steelItem.NominalSize,
            ScheduleGauge: r.steelItem.ScheduleGauge,
            EndType: r.steelItem.EndType,
            LengthM: r.steelItem.LengthM,
            StandardWeightKg: r.steelItem.StandardWeightKg,
            BatchNo: primaryB ? primaryB.BatchNo : null,
            fifoBatches: fifo.batches
          });
        }
        st.Sale.push(sale);

        let createdInvoice = null;
        let creditWarning = null;
        if (paymentMethod === 'Credit' && cust) {
          const currentUnpaid = round2(getAllInvoiceBalances(st).filter((i) => i.CustomerID === cust.CustomerID && i.RemainingBalance > 0).reduce((s, i) => s + i.RemainingBalance, 0));
          const projected = round2(currentUnpaid + netDue);
          const hasCreditLimit = cust.CreditLimit !== null && cust.CreditLimit !== undefined && Number(cust.CreditLimit) > 0;
          const creditLimit = hasCreditLimit ? round2(Number(cust.CreditLimit)) : null;
          const exceeded = hasCreditLimit && projected > creditLimit;
          creditWarning = {
            exceeded,
            hasCreditLimit,
            currentUnpaid,
            saleTotal: vat.totalAmount,
            netDue,
            projectedTotal: projected,
            creditLimit,
            message: exceeded ? 'Credit limit exceeded: Projected balance PHP ' + projected.toFixed(2) + ' exceeds limit PHP ' + creditLimit.toFixed(2) + '.' : null
          };

          const invId = nextId(st.Invoice, 'InvoiceID');
          const invNo = nextSeqCode(st.Invoice, 'InvoiceNo', 'INV-' + today.slice(0, 4) + '-');
          const inv = {
            InvoiceID: invId,
            InvoiceNo: invNo,
            CustomerID: cust.CustomerID,
            OrderID: null,
            ReleaseID: null,
            SaleID: saleId,
            DRDate: null,
            InvoiceDate: today,
            DueDate: addDaysIso(today, cust.CreditTermDays || 0),
            Subtotal: vat.subtotal,
            ChargesTotal: 0,
            VATRate: vat.vatRate,
            VATAmount: vat.vatAmount,
            TotalAmount: vat.totalAmount,
            WithholdingTax: withholdingTax,
            IssuedBy: user.userId
          };
          st.Invoice.push(inv);
          for (const si of createdItems) {
            st.InvoiceLine.push({
              InvoiceLineID: nextId(st.InvoiceLine, 'InvoiceLineID'),
              InvoiceID: invId,
              ItemID: si.ItemID,
              ReleaseItemID: null,
              PriceID: si.PriceID,
              Quantity: si.WeightKg,
              UnitPrice: si.UnitPrice,
              LineTotal: si.LineTotal
            });
          }
          createdInvoice = computeInvoiceBalance(st, inv);
        }

        logAudit(st, user.userId, 'Sale', saleId, 'Insert', null, { sale, createdInvoice: createdInvoice ? createdInvoice.InvoiceNo : null });
        saveState(st);
        return resp(201, {
          sale: {
            ...sale,
            NetDue: netDue,
            CustomerCode: cust ? cust.CustomerCode : 'WALK-IN',
            CustomerName: cust ? cust.CustomerName : 'Walk-In Customer',
            CustomerAddress: cust ? cust.Address : null,
            CustomerTIN: cust ? cust.TIN : null,
            TIN: cust ? cust.TIN : null,
            IsVATExempt: Boolean(cust && cust.IsVATExempt),
            ProcessedByName: user.fullName,
            LinkedInvoiceID: createdInvoice ? createdInvoice.InvoiceID : null,
            LinkedInvoiceNo: createdInvoice ? createdInvoice.InvoiceNo : null,
            InvoiceNo: createdInvoice ? createdInvoice.InvoiceNo : null,
            DueDate: createdInvoice ? createdInvoice.DueDate : null
          },
          items: createdItems,
          createdInvoice,
          creditWarning
        });
      }

      /* ---------- INVENTORY & FIFO BATCHES (Dual-Unit Piece/Kg) ---------- */
      if (m === 'GET' && path === '/api/inventory/categories') {
        const categories = st.ItemCategory.map((c) => {
          const catItems = st.SteelItem.filter((s) => s.CategoryID === c.CategoryID);
          return {
            ...c,
            ItemCount: catItems.length,
            TotalStockQty: round3(catItems.reduce((s, i) => s + Number(i.StockQty || 0), 0)),
            TotalStockPieces: round3(catItems.filter((i) => i.BillingUnit === 'Piece').reduce((s, i) => s + Number(i.StockQty || 0), 0)),
            TotalStockKg: round3(catItems.filter((i) => i.BillingUnit === 'Kg').reduce((s, i) => s + Number(i.StockQty || 0), 0))
          };
        }).sort((a, b) => a.CategoryName.localeCompare(b.CategoryName));
        return resp(200, { categories });
      }

      if (m === 'POST' && path === '/api/inventory/categories') {
        const deny = requireRoles(user, [ROLES.WAREHOUSE]);
        if (deny) return deny;
        const name = cleanStr(pick(b, 'CategoryName', 'categoryName'), 50);
        if (!name) return resp(400, { error: 'CategoryName is required.' });
        if (st.ItemCategory.some((c) => c.CategoryName.toLowerCase() === name.toLowerCase())) {
          return resp(409, { error: 'Duplicate category name already exists.' });
        }
        const cat = { CategoryID: nextId(st.ItemCategory, 'CategoryID'), CategoryName: name };
        st.ItemCategory.push(cat);
        logAudit(st, user.userId, 'ItemCategory', cat.CategoryID, 'Insert', null, cat);
        saveState(st);
        return resp(201, { category: cat });
      }

      if (m === 'PUT' && (match = path.match(/^\/api\/inventory\/categories\/(\d+)$/))) {
        const deny = requireRoles(user, [ROLES.WAREHOUSE]);
        if (deny) return deny;
        const cid = Number(match[1]);
        const cat = st.ItemCategory.find((x) => x.CategoryID === cid);
        if (!cat) return resp(404, { error: 'Item category not found.' });
        const name = cleanStr(pick(b, 'CategoryName', 'categoryName'), 50);
        if (!name) return resp(400, { error: 'CategoryName is required.' });
        const old = clone(cat);
        cat.CategoryName = name;
        logAudit(st, user.userId, 'ItemCategory', cid, 'Update', old, cat);
        saveState(st);
        return resp(200, { category: cat });
      }

      if (m === 'GET' && path === '/api/inventory/items') {
        const today = todayIso();
        const q = String(query.q || '').trim().toLowerCase();
        const catId = query.categoryId ? Number(query.categoryId) : null;
        const unitFilter = query.billingUnit && ALLOWED_BILLING_UNITS.has(query.billingUnit) ? query.billingUnit : null;
        const activeParam = String(query.active || 'all').toLowerCase();
        const lowOnly = query.lowStock === '1' || query.lowStock === 'true';

        const items = st.SteelItem.map((s) => {
          const cat = st.ItemCategory.find((c) => c.CategoryID === s.CategoryID) || {};
          const pr = getActivePriceForDate(st, s.ItemID, today);
          const activeBatches = st.StockBatch
            .filter((x) => x.ItemID === s.ItemID && Number(x.RemainingKg) > 0)
            .sort((a, b) => String(a.DateRecorded).localeCompare(String(b.DateRecorded)));
          const isLow = Boolean(s.IsActive) && Number(s.StockQty) <= Number(s.ReorderLevel);
          return {
            ...s,
            CategoryName: cat.CategoryName || '',
            IsLowStock: isLow,
            PriceID: pr ? pr.PriceID : null,
            UnitPrice: pr ? Number(pr.UnitPrice) : null,
            PriceEffectiveDate: pr ? pr.EffectiveDate : null,
            ActiveBatchCount: activeBatches.length,
            OldestBatchDate: activeBatches[0] ? activeBatches[0].DateRecorded : null
          };
        })
          .filter((i) => {
            if (catId && i.CategoryID !== catId) return false;
            if (unitFilter && i.BillingUnit !== unitFilter) return false;
            if (['1', 'true'].includes(activeParam) && !i.IsActive) return false;
            if (['0', 'false'].includes(activeParam) && i.IsActive) return false;
            if (lowOnly && !i.IsLowStock) return false;
            if (q && !(i.ItemCode.toLowerCase().includes(q) || i.ItemName.toLowerCase().includes(q) || i.CategoryName.toLowerCase().includes(q) || String(i.NominalSize || '').toLowerCase().includes(q) || String(i.ScheduleGauge || '').toLowerCase().includes(q))) return false;
            return true;
          })
          .sort((a, b) => Number(b.IsActive) - Number(a.IsActive) || a.CategoryName.localeCompare(b.CategoryName) || a.ItemCode.localeCompare(b.ItemCode));

        const summary = {
          totalItems: items.length,
          activeItems: items.filter((i) => i.IsActive).length,
          pieceItems: items.filter((i) => i.BillingUnit === 'Piece').length,
          kgItems: items.filter((i) => i.BillingUnit === 'Kg').length,
          lowStockCount: items.filter((i) => i.IsLowStock).length,
          totalStockPieces: round3(items.filter((i) => i.BillingUnit === 'Piece').reduce((s, i) => s + Number(i.StockQty || 0), 0)),
          totalStockKg: round3(items.filter((i) => i.BillingUnit === 'Kg').reduce((s, i) => s + Number(i.StockQty || 0), 0)),
          totalStockQty: round3(items.reduce((s, i) => s + Number(i.StockQty || 0), 0)),
          totalActiveBatches: items.reduce((s, i) => s + Number(i.ActiveBatchCount || 0), 0)
        };
        return resp(200, { items, summary });
      }

      if (m === 'POST' && path === '/api/inventory/items') {
        const deny = requireRoles(user, [ROLES.WAREHOUSE]);
        if (deny) return deny;
        const categoryId = Number(pick(b, 'CategoryID', 'categoryId'));
        const cat = st.ItemCategory.find((c) => c.CategoryID === categoryId);
        if (!cat) return resp(404, { error: 'Selected category not found.' });
        const itemCode = cleanStr(pick(b, 'ItemCode', 'itemCode'), 30);
        const itemName = cleanStr(pick(b, 'ItemName', 'itemName'), 150);
        const billingUnit = cleanStr(pick(b, 'BillingUnit', 'billingUnit'), 10) || 'Piece';
        if (!itemCode || !itemName) return resp(400, { error: 'ItemCode and ItemName are required.' });
        if (!ALLOWED_BILLING_UNITS.has(billingUnit)) return resp(400, { error: 'BillingUnit must be Piece or Kg.' });
        if (st.SteelItem.some((x) => x.ItemCode.toLowerCase() === itemCode.toLowerCase())) {
          return resp(409, { error: 'Duplicate ItemCode already exists.' });
        }
        const rawLen = pick(b, 'LengthM', 'lengthM');
        const rawStdW = pick(b, 'StandardWeightKg', 'standardWeightKg');
        const rawReorder = pick(b, 'ReorderLevel', 'reorderLevel', 'ReorderLevelKg', 'reorderLevelKg');
        const item = {
          ItemID: nextId(st.SteelItem, 'ItemID'),
          CategoryID: categoryId,
          ItemCode: itemCode,
          ItemName: itemName,
          BillingUnit: billingUnit,
          NominalSize: cleanStr(pick(b, 'NominalSize', 'nominalSize'), 20),
          ScheduleGauge: cleanStr(pick(b, 'ScheduleGauge', 'scheduleGauge'), 30),
          EndType: cleanStr(pick(b, 'EndType', 'endType'), 25),
          LengthM: rawLen !== undefined && rawLen !== null && String(rawLen).trim() !== '' ? round2(Number(rawLen)) : null,
          StandardWeightKg: rawStdW !== undefined && rawStdW !== null && String(rawStdW).trim() !== '' ? round3(Number(rawStdW)) : null,
          StockQty: 0,
          ReorderLevel: rawReorder !== undefined && rawReorder !== null && String(rawReorder).trim() !== '' ? round3(Number(rawReorder)) : 0,
          IsActive: true
        };
        st.SteelItem.push(item);
        logAudit(st, user.userId, 'SteelItem', item.ItemID, 'Insert', null, item);
        saveState(st);
        return resp(201, { item: { ...item, CategoryName: cat.CategoryName } });
      }

      if (m === 'PUT' && (match = path.match(/^\/api\/inventory\/items\/(\d+)$/))) {
        const deny = requireRoles(user, [ROLES.WAREHOUSE]);
        if (deny) return deny;
        const id = Number(match[1]);
        const s = st.SteelItem.find((x) => x.ItemID === id);
        if (!s) return resp(404, { error: 'Steel item not found.' });
        const old = clone(s);
        if (pick(b, 'CategoryID', 'categoryId') !== undefined) s.CategoryID = Number(pick(b, 'CategoryID', 'categoryId'));
        if (pick(b, 'ItemCode', 'itemCode') !== undefined) s.ItemCode = cleanStr(pick(b, 'ItemCode', 'itemCode'), 30) || s.ItemCode;
        if (pick(b, 'ItemName', 'itemName') !== undefined) s.ItemName = cleanStr(pick(b, 'ItemName', 'itemName'), 150) || s.ItemName;
        const rawBu = cleanStr(pick(b, 'BillingUnit', 'billingUnit'), 10);
        if (rawBu) {
          if (!ALLOWED_BILLING_UNITS.has(rawBu)) return resp(400, { error: 'BillingUnit must be Piece or Kg.' });
          s.BillingUnit = rawBu;
        }
        if (pick(b, 'NominalSize', 'nominalSize') !== undefined) s.NominalSize = cleanStr(pick(b, 'NominalSize', 'nominalSize'), 20);
        if (pick(b, 'ScheduleGauge', 'scheduleGauge') !== undefined) s.ScheduleGauge = cleanStr(pick(b, 'ScheduleGauge', 'scheduleGauge'), 30);
        if (pick(b, 'EndType', 'endType') !== undefined) s.EndType = cleanStr(pick(b, 'EndType', 'endType'), 25);
        if (pick(b, 'LengthM', 'lengthM') !== undefined) {
          const v = pick(b, 'LengthM', 'lengthM');
          s.LengthM = v !== null && String(v).trim() !== '' ? round2(Number(v)) : null;
        }
        if (pick(b, 'StandardWeightKg', 'standardWeightKg') !== undefined) {
          const v = pick(b, 'StandardWeightKg', 'standardWeightKg');
          s.StandardWeightKg = v !== null && String(v).trim() !== '' ? round3(Number(v)) : null;
        }
        const rawReorder = pick(b, 'ReorderLevel', 'reorderLevel', 'ReorderLevelKg', 'reorderLevelKg');
        if (rawReorder !== undefined) s.ReorderLevel = round3(Number(rawReorder || 0));
        if (pick(b, 'IsActive', 'isActive') !== undefined) s.IsActive = parseBool(pick(b, 'IsActive', 'isActive'), true);
        const cat = st.ItemCategory.find((c) => c.CategoryID === s.CategoryID) || {};
        logAudit(st, user.userId, 'SteelItem', id, 'Update', old, s);
        saveState(st);
        return resp(200, { item: { ...s, CategoryName: cat.CategoryName || '' } });
      }

      if (m === 'GET' && path === '/api/inventory/batches') {
        const itemId = query.itemId ? Number(query.itemId) : null;
        const activeOnly = query.activeOnly === '1' || query.activeOnly === 'true';
        const batches = st.StockBatch
          .filter((x) => (!itemId || x.ItemID === itemId) && (!activeOnly || Number(x.RemainingKg) > 0))
          .map((x) => {
            const s = st.SteelItem.find((i) => i.ItemID === x.ItemID) || {};
            const cat = st.ItemCategory.find((c) => c.CategoryID === s.CategoryID) || {};
            return {
              ...x,
              ItemCode: s.ItemCode || '',
              ItemName: s.ItemName || '',
              BillingUnit: s.BillingUnit || 'Piece',
              NominalSize: s.NominalSize || null,
              ScheduleGauge: s.ScheduleGauge || null,
              CategoryName: cat.CategoryName || '',
              ConsumedKg: round3(Number(x.QuantityKg) - Number(x.RemainingKg)),
              BatchStatus: Number(x.RemainingKg) > 0 ? 'Active' : 'Depleted'
            };
          })
          .sort((a, b) => String(a.DateRecorded).localeCompare(String(b.DateRecorded)) || a.BatchID - b.BatchID);
        return resp(200, { batches });
      }

      if (m === 'POST' && path === '/api/inventory/stock-in') {
        const deny = requireRoles(user, [ROLES.WAREHOUSE]);
        if (deny) return deny;
        const itemId = Number(pick(b, 'ItemID', 'itemId'));
        const sourceType = cleanStr(pick(b, 'SourceType', 'sourceType'), 10);
        const qty = round3(Number(pick(b, 'quantity', 'Quantity', 'quantityQty', 'QuantityKg', 'quantityKg')));
        if (!ALLOWED_SOURCE_TYPES.has(sourceType)) return resp(400, { error: 'SourceType must be Received or Produced.' });
        if (!itemId || !Number.isFinite(qty) || qty <= 0) return resp(400, { error: 'Valid itemId and quantity > 0 are required.' });
        const item = st.SteelItem.find((x) => x.ItemID === itemId);
        if (!item) return resp(404, { error: 'Steel item not found.' });
        if (!item.IsActive) return resp(400, { error: 'Steel item ' + item.ItemCode + ' is inactive.' });

        const batchNo = nextSeqCode(st.StockBatch, 'BatchNo', 'B-' + todayIso().slice(0, 4) + '-');
        const batch = {
          BatchID: nextId(st.StockBatch, 'BatchID'),
          ItemID: itemId,
          BatchNo: batchNo,
          SourceType: sourceType,
          QuantityKg: qty,
          RemainingKg: qty,
          DateRecorded: new Date().toISOString()
        };
        st.StockBatch.push(batch);
        const movement = {
          MovementID: nextId(st.InventoryMovement, 'MovementID'),
          ItemID: itemId,
          BatchID: batch.BatchID,
          MovementType: sourceType === 'Received' ? 'Receive' : 'Produce',
          QuantityKg: qty,
          Reason: cleanStr(pick(b, 'Reason', 'reason'), 255) || ('Stock ' + sourceType),
          ReferenceNo: cleanStr(pick(b, 'ReferenceNo', 'referenceNo'), 30) || batchNo,
          MovedBy: user.userId,
          MovedAt: new Date().toISOString()
        };
        st.InventoryMovement.push(movement);
        syncItemStockAndAlert(st, itemId, qty);
        logAudit(st, user.userId, 'StockBatch', batch.BatchID, 'Insert', null, { ...batch, ItemCode: item.ItemCode, BillingUnit: item.BillingUnit, NewStockQty: item.StockQty });
        saveState(st);
        return resp(201, {
          batch: { ...batch, ItemCode: item.ItemCode, ItemName: item.ItemName, BillingUnit: item.BillingUnit },
          movement,
          billingUnit: item.BillingUnit,
          updatedStockQty: item.StockQty,
          updatedStockKg: item.StockQty
        });
      }

      if (m === 'POST' && path === '/api/inventory/adjust') {
        const deny = requireRoles(user, [ROLES.WAREHOUSE]);
        if (deny) return deny;
        const itemId = Number(pick(b, 'ItemID', 'itemId'));
        const qty = round3(Number(pick(b, 'quantity', 'Quantity', 'quantityQty', 'QuantityKg', 'quantityKg')));
        const reason = cleanStr(pick(b, 'Reason', 'reason'), 255);
        if (!itemId || !Number.isFinite(qty) || qty === 0 || !reason) {
          return resp(400, { error: 'Item, non-zero adjustment quantity, and mandatory reason are required (REQ060).' });
        }
        const item = st.SteelItem.find((x) => x.ItemID === itemId);
        if (!item) return resp(404, { error: 'Steel item not found.' });
        const rawBatchId = pick(b, 'BatchID', 'batchId');
        const batchId = rawBatchId !== undefined && rawBatchId !== null && String(rawBatchId).trim() !== '' ? Number(rawBatchId) : null;
        const refNoInput = cleanStr(pick(b, 'ReferenceNo', 'referenceNo'), 30);
        const createdMovements = [];

        if (qty < 0) {
          const need = round3(-qty);
          const candidateBatches = batchId !== null
            ? st.StockBatch.filter((x) => x.BatchID === batchId && x.ItemID === itemId)
            : st.StockBatch.filter((x) => x.ItemID === itemId && Number(x.RemainingKg) > 0).sort((a, b) => String(a.DateRecorded).localeCompare(String(b.DateRecorded)) || a.BatchID - b.BatchID);
          if (batchId !== null && !candidateBatches.length) return resp(404, { error: 'Selected stock batch not found for this item.' });
          const avail = round3(candidateBatches.reduce((s, x) => s + Number(x.RemainingKg), 0));
          if (avail + 0.0001 < need) return resp(400, { error: 'Negative adjustment exceeds available batch stock (' + avail + ' ' + unitLabel(item.BillingUnit) + ').' });
          let rem = need;
          for (const cb of candidateBatches) {
            if (rem <= 0) break;
            const take = round3(Math.min(Number(cb.RemainingKg), rem));
            cb.RemainingKg = round3(Number(cb.RemainingKg) - take);
            rem = round3(rem - take);
            const mv = {
              MovementID: nextId(st.InventoryMovement, 'MovementID'),
              ItemID: itemId,
              BatchID: cb.BatchID,
              MovementType: 'Adjust',
              QuantityKg: -take,
              Reason: reason,
              ReferenceNo: refNoInput || cb.BatchNo,
              MovedBy: user.userId,
              MovedAt: new Date().toISOString()
            };
            st.InventoryMovement.push(mv);
            createdMovements.push(mv);
          }
        } else {
          let targetBatch = null;
          if (batchId !== null) {
            targetBatch = st.StockBatch.find((x) => x.BatchID === batchId && x.ItemID === itemId);
            if (!targetBatch) return resp(404, { error: 'Selected stock batch not found for this item.' });
            targetBatch.RemainingKg = round3(Number(targetBatch.RemainingKg) + qty);
            targetBatch.QuantityKg = Math.max(Number(targetBatch.QuantityKg), targetBatch.RemainingKg);
          } else {
            const bNo = nextSeqCode(st.StockBatch, 'BatchNo', 'B-' + todayIso().slice(0, 4) + '-');
            targetBatch = {
              BatchID: nextId(st.StockBatch, 'BatchID'),
              ItemID: itemId,
              BatchNo: bNo,
              SourceType: 'Received',
              QuantityKg: qty,
              RemainingKg: qty,
              DateRecorded: new Date().toISOString()
            };
            st.StockBatch.push(targetBatch);
          }
          const mv = {
            MovementID: nextId(st.InventoryMovement, 'MovementID'),
            ItemID: itemId,
            BatchID: targetBatch.BatchID,
            MovementType: 'Adjust',
            QuantityKg: qty,
            Reason: reason,
            ReferenceNo: refNoInput || targetBatch.BatchNo,
            MovedBy: user.userId,
            MovedAt: new Date().toISOString()
          };
          st.InventoryMovement.push(mv);
          createdMovements.push(mv);
        }

        syncItemStockAndAlert(st, itemId, qty);
        logAudit(st, user.userId, 'InventoryMovement', createdMovements[0].MovementID, 'Insert', null, { ItemCode: item.ItemCode, Quantity: qty, Reason: reason, NewStockQty: item.StockQty });
        saveState(st);
        return resp(201, {
          movements: createdMovements,
          movement: createdMovements[0],
          billingUnit: item.BillingUnit,
          updatedStockQty: item.StockQty,
          updatedStockKg: item.StockQty,
          itemCode: item.ItemCode
        });
      }

      if (m === 'GET' && path === '/api/inventory/movements') {
        const deny = requireRoles(user, [ROLES.WAREHOUSE, ROLES.ADMIN]);
        if (deny) return deny;
        const itemId = query.itemId ? Number(query.itemId) : null;
        const typeFilter = query.movementType && query.movementType.toLowerCase() !== 'all' ? query.movementType : null;
        const q = String(query.q || '').trim().toLowerCase();
        const limit = Math.min(Math.max(Number(query.limit) || 200, 1), 1000);

        const movements = st.InventoryMovement.map((mv) => {
          const s = st.SteelItem.find((i) => i.ItemID === mv.ItemID) || {};
          const cat = st.ItemCategory.find((c) => c.CategoryID === s.CategoryID) || {};
          const sb = mv.BatchID ? st.StockBatch.find((x) => x.BatchID === mv.BatchID) : null;
          return {
            ...mv,
            ItemCode: s.ItemCode || '',
            ItemName: s.ItemName || '',
            BillingUnit: s.BillingUnit || 'Piece',
            NominalSize: s.NominalSize || null,
            ScheduleGauge: s.ScheduleGauge || null,
            CategoryName: cat.CategoryName || '',
            BatchNo: sb ? sb.BatchNo : null,
            MovedByName: getUserName(st, mv.MovedBy)
          };
        })
          .filter((mv) => {
            if (itemId && mv.ItemID !== itemId) return false;
            if (typeFilter && mv.MovementType !== typeFilter) return false;
            if (q && !(mv.ItemCode.toLowerCase().includes(q) || mv.ItemName.toLowerCase().includes(q) || String(mv.BatchNo || '').toLowerCase().includes(q) || String(mv.ReferenceNo || '').toLowerCase().includes(q) || String(mv.Reason || '').toLowerCase().includes(q))) return false;
            return true;
          })
          .sort((a, b) => String(b.MovedAt).localeCompare(String(a.MovedAt)) || b.MovementID - a.MovementID)
          .slice(0, limit);
        return resp(200, { movements });
      }

      /* ---------- USERS, ROLES, AUDIT LOG & EXECUTIVE REPORTS ---------- */
      if (m === 'GET' && path === '/api/roles') {
        const deny = requireRoles(user, [ROLES.ADMIN]);
        if (deny) return deny;
        return resp(200, st.Role);
      }

      if (m === 'GET' && path === '/api/users') {
        const deny = requireRoles(user, [ROLES.ADMIN]);
        if (deny) return deny;
        return resp(200, st.UserAccount.map((u) => ({ ...u, RoleName: getRoleName(st, u.RoleID) })));
      }

      if (m === 'POST' && path === '/api/users') {
        const deny = requireRoles(user, [ROLES.ADMIN]);
        if (deny) return deny;
        const username = String(pick(b, 'Username', 'username') || '').trim();
        const fullName = String(pick(b, 'FullName', 'fullName') || '').trim();
        const roleId = Number(pick(b, 'RoleID', 'roleId'));
        const tempPassword = String(pick(b, 'TempPassword', 'tempPassword', 'password') || '');
        if (!username || !fullName || !roleId || tempPassword.length < 8) {
          return resp(400, { error: 'Full name, username, role, and temporary password (>= 8 chars) are required.' });
        }
        if (st.UserAccount.some((u) => u.Username.toLowerCase() === username.toLowerCase())) {
          return resp(409, { error: 'Username already exists.' });
        }
        const created = {
          UserID: nextId(st.UserAccount, 'UserID'),
          RoleID: roleId,
          FullName: fullName,
          Username: username,
          IsActive: true,
          MustChangePassword: true,
          CreatedAt: new Date().toISOString(),
          LastLoginAt: null
        };
        st.UserAccount.push(created);
        st._passwords[username] = tempPassword;
        logAudit(st, user.userId, 'UserAccount', created.UserID, 'Insert', null, created);
        saveState(st);
        return resp(201, { ...created, RoleName: getRoleName(st, roleId) });
      }

      if (m === 'PATCH' && (match = path.match(/^\/api\/users\/(\d+)\/status$/))) {
        const deny = requireRoles(user, [ROLES.ADMIN]);
        if (deny) return deny;
        const uid = Number(match[1]);
        if (uid === user.userId) return resp(400, { error: 'You cannot deactivate your own active account.' });
        const u = st.UserAccount.find((x) => x.UserID === uid);
        if (!u) return resp(404, { error: 'User not found.' });
        const oldActive = u.IsActive;
        u.IsActive = pick(b, 'IsActive', 'isActive') !== undefined ? Boolean(pick(b, 'IsActive', 'isActive')) : !u.IsActive;
        logAudit(st, user.userId, 'UserAccount', uid, 'Update', { IsActive: oldActive }, { IsActive: u.IsActive });
        saveState(st);
        return resp(200, { UserID: uid, Username: u.Username, FullName: u.FullName, RoleName: getRoleName(st, u.RoleID), IsActive: u.IsActive, user: { ...u, RoleName: getRoleName(st, u.RoleID) } });
      }

      if (m === 'POST' && (match = path.match(/^\/api\/users\/(\d+)\/reset-password$/))) {
        const deny = requireRoles(user, [ROLES.ADMIN]);
        if (deny) return deny;
        const uid = Number(match[1]);
        const u = st.UserAccount.find((x) => x.UserID === uid);
        if (!u) return resp(404, { error: 'User not found.' });
        const tempPassword = String(pick(b, 'TempPassword', 'tempPassword', 'newPassword', 'password') || '');
        if (tempPassword.length < 8) return resp(400, { error: 'Temporary password must be at least 8 characters.' });
        st._passwords[u.Username] = tempPassword;
        u.MustChangePassword = true;
        logAudit(st, user.userId, 'UserAccount', uid, 'Update', null, { MustChangePassword: true, Action: 'PasswordReset' });
        saveState(st);
        return resp(200, { message: 'Password reset for ' + u.Username + '. User must change password on next login.', UserID: uid, MustChangePassword: true });
      }

      if (m === 'GET' && path === '/api/audit-logs') {
        const deny = requireRoles(user, [ROLES.ADMIN]);
        if (deny) return deny;
        const tn = String(query.tableName || '').trim().toLowerCase();
        const at = String(query.actionType || '').trim().toLowerCase();
        const uid = query.userId ? Number(query.userId) : null;
        const fromDate = cleanStr(query.from, 10);
        const toDate = cleanStr(query.to, 10);
        const q = String(query.q || '').trim().toLowerCase();
        const limit = Math.min(500, Math.max(1, Number(query.limit) || 200));
        const list = st.AuditLog
          .map((a) => {
            const u = st.UserAccount.find((x) => x.UserID === a.UserID) || {};
            return { ...a, Username: u.Username || '', FullName: u.FullName || '', RoleName: getRoleName(st, u.RoleID) };
          })
          .filter((a) => {
            if (tn && a.TableName.toLowerCase() !== tn) return false;
            if (at && a.ActionType.toLowerCase() !== at) return false;
            if (uid && a.UserID !== uid) return false;
            if (fromDate && toIsoDate(a.ChangedAt) < fromDate) return false;
            if (toDate && toIsoDate(a.ChangedAt) > toDate) return false;
            if (q && !(a.TableName.toLowerCase().includes(q) || a.FullName.toLowerCase().includes(q) || a.Username.toLowerCase().includes(q) || String(a.OldValue || '').toLowerCase().includes(q) || String(a.NewValue || '').toLowerCase().includes(q))) return false;
            return true;
          })
          .sort((a, b) => String(b.ChangedAt).localeCompare(String(a.ChangedAt)) || b.AuditID - a.AuditID)
          .slice(0, limit);
        return resp(200, list);
      }

      if (m === 'GET' && path === '/api/reports/daily-sales') {
        const deny = requireRoles(user, [ROLES.ADMIN]);
        if (deny) return deny;
        const today = todayIso();
        const from = String(query.from || addDaysIso(today, -180)).slice(0, 10);
        const to = String(query.to || today).slice(0, 10);
        const dMap = new Map();
        const mMap = new Map();
        const rows = [];

        for (const i of st.Invoice) {
          if (!i.OrderID) continue;
          const d = toIsoDate(i.InvoiceDate);
          if (d < from || d > to) continue;
          const c = st.Customer.find((x) => x.CustomerID === i.CustomerID) || {};
          const wr = i.ReleaseID ? st.WarehouseRelease.find((w) => w.ReleaseID === i.ReleaseID) : null;
          if (!dMap.has(d)) dMap.set(d, { date: d, label: formatShortDate(d), invoiced: 0, pos: 0, total: 0, vat: 0, ewt: 0, invoiceCount: 0, posCount: 0 });
          const e = dMap.get(d);
          e.invoiced = round2(e.invoiced + Number(i.TotalAmount));
          e.total = round2(e.invoiced + e.pos);
          e.vat = round2(e.vat + Number(i.VATAmount));
          e.ewt = round2(e.ewt + Number(i.WithholdingTax || 0));
          e.invoiceCount += 1;
          const pmKey = 'Invoiced (Order Credit)';
          if (!mMap.has(pmKey)) mMap.set(pmKey, { label: pmKey, amount: 0, count: 0 });
          mMap.get(pmKey).amount = round2(mMap.get(pmKey).amount + Number(i.TotalAmount));
          mMap.get(pmKey).count += 1;
          rows.push({
            Channel: 'Order Invoice',
            RecordID: i.InvoiceID,
            ReferenceNo: i.InvoiceNo,
            DeliveryReceiptNo: wr ? wr.DeliveryReceiptNo : null,
            DRDate: i.DRDate || (wr ? toIsoDate(wr.ReleaseDate) : null),
            SaleDate: d,
            CustomerName: c.CustomerName || '',
            PaymentMethod: 'Credit / Terms',
            Subtotal: Number(i.Subtotal),
            ChargesTotal: Number(i.ChargesTotal),
            VATRate: Number(i.VATRate),
            VATAmount: Number(i.VATAmount),
            WithholdingTax: Number(i.WithholdingTax || 0),
            TotalAmount: Number(i.TotalAmount),
            HandledBy: getUserName(st, i.IssuedBy)
          });
        }
        for (const s of st.Sale) {
          const d = toIsoDate(s.SaleDate);
          if (d < from || d > to) continue;
          const c = s.CustomerID ? st.Customer.find((x) => x.CustomerID === s.CustomerID) : null;
          if (!dMap.has(d)) dMap.set(d, { date: d, label: formatShortDate(d), invoiced: 0, pos: 0, total: 0, vat: 0, ewt: 0, invoiceCount: 0, posCount: 0 });
          const e = dMap.get(d);
          e.pos = round2(e.pos + Number(s.TotalAmount));
          e.total = round2(e.invoiced + e.pos);
          e.vat = round2(e.vat + Number(s.VATAmount));
          e.ewt = round2(e.ewt + Number(s.WithholdingTax || 0));
          e.posCount += 1;
          const ml = 'POS ' + s.PaymentMethod;
          if (!mMap.has(ml)) mMap.set(ml, { label: ml, amount: 0, count: 0 });
          mMap.get(ml).amount = round2(mMap.get(ml).amount + Number(s.TotalAmount));
          mMap.get(ml).count += 1;
          rows.push({
            Channel: 'POS Sale',
            RecordID: s.SaleID,
            ReferenceNo: s.ReceiptNo,
            DeliveryReceiptNo: null,
            DRDate: null,
            SaleDate: d,
            CustomerName: c ? c.CustomerName : 'Walk-In Customer',
            PaymentMethod: s.PaymentMethod,
            Subtotal: Number(s.Subtotal),
            ChargesTotal: 0,
            VATRate: Number(s.VATRate),
            VATAmount: Number(s.VATAmount),
            WithholdingTax: Number(s.WithholdingTax || 0),
            TotalAmount: Number(s.TotalAmount),
            HandledBy: getUserName(st, s.ProcessedBy)
          });
        }
        const dailySeries = Array.from(dMap.values()).sort((a, b) => a.date.localeCompare(b.date));
        const paymentMethods = Array.from(mMap.values()).sort((a, b) => b.amount - a.amount);
        const invoicedSalesTotal = round2(dailySeries.reduce((s, x) => s + x.invoiced, 0));
        const posSalesTotal = round2(dailySeries.reduce((s, x) => s + x.pos, 0));
        const invoiceCount = dailySeries.reduce((s, x) => s + x.invoiceCount, 0);
        const posSaleCount = dailySeries.reduce((s, x) => s + x.posCount, 0);
        return resp(200, {
          range: { from, to },
          from,
          to,
          summary: {
            invoicedSalesTotal,
            posSalesTotal,
            combinedGrossSales: round2(invoicedSalesTotal + posSalesTotal),
            totalVAT: round2(dailySeries.reduce((s, x) => s + x.vat, 0)),
            totalWithholdingTax: round2(dailySeries.reduce((s, x) => s + x.ewt, 0)),
            invoiceCount,
            posSaleCount,
            transactionCount: invoiceCount + posSaleCount
          },
          dailySeries,
          paymentMethods,
          rows: rows.sort((a, b) => b.SaleDate.localeCompare(a.SaleDate) || b.ReferenceNo.localeCompare(a.ReferenceNo))
        });
      }

      if (m === 'GET' && path === '/api/reports/inventory-summary') {
        const deny = requireRoles(user, [ROLES.ADMIN, ROLES.WAREHOUSE]);
        if (deny) return deny;
        const today = todayIso();
        const items = st.SteelItem.filter((s) => s.IsActive).map((s) => {
          const cat = st.ItemCategory.find((c) => c.CategoryID === s.CategoryID) || {};
          const pr = getActivePriceForDate(st, s.ItemID, today);
          const activeB = st.StockBatch.filter((x) => x.ItemID === s.ItemID && Number(x.RemainingKg) > 0)
            .sort((a, b) => String(a.DateRecorded).localeCompare(String(b.DateRecorded)));
          const rate = pr ? Number(pr.UnitPrice) : 0;
          const isLow = Number(s.StockQty) <= Number(s.ReorderLevel);
          return {
            ...s,
            CategoryName: cat.CategoryName || '',
            StockStatus: isLow ? 'Low Stock' : 'In Stock',
            IsLowStock: isLow,
            ActiveBatchCount: activeB.length,
            OldestActiveBatchDate: activeB[0] ? activeB[0].DateRecorded : null,
            TotalBatchRemainingQty: round3(activeB.reduce((sum, x) => sum + Number(x.RemainingKg), 0)),
            CurrentUnitPrice: rate,
            EstimatedStockValue: round2(Number(s.StockQty) * rate)
          };
        }).sort((a, b) => (a.IsLowStock === b.IsLowStock ? a.ItemCode.localeCompare(b.ItemCode) : (a.IsLowStock ? -1 : 1)));

        const lowStockAlerts = items.filter((i) => i.StockStatus === 'Low Stock');
        const totalStockPieces = round3(items.filter((i) => i.BillingUnit === 'Piece').reduce((s, i) => s + Number(i.StockQty), 0));
        const totalStockKg = round3(items.filter((i) => i.BillingUnit === 'Kg').reduce((s, i) => s + Number(i.StockQty), 0));
        const activeBatchCount = items.reduce((s, i) => s + i.ActiveBatchCount, 0);
        const estimatedInventoryValue = round2(items.reduce((s, i) => s + i.EstimatedStockValue, 0));

        const movMap = new Map();
        for (const mv of st.InventoryMovement) {
          if (!movMap.has(mv.MovementType)) {
            movMap.set(mv.MovementType, { MovementType: mv.MovementType, MovementCount: 0, NetQuantity: 0, AbsQuantity: 0 });
          }
          const e = movMap.get(mv.MovementType);
          e.MovementCount += 1;
          e.NetQuantity = round3(e.NetQuantity + Number(mv.QuantityKg || 0));
          e.AbsQuantity = round3(e.AbsQuantity + Math.abs(Number(mv.QuantityKg || 0)));
        }
        const movementSummary = Array.from(movMap.values()).sort((a, b) => b.MovementCount - a.MovementCount);

        const recentMovements = st.InventoryMovement.slice(-50).reverse().map((mv) => {
          const s = st.SteelItem.find((i) => i.ItemID === mv.ItemID) || {};
          const sb = mv.BatchID ? st.StockBatch.find((x) => x.BatchID === mv.BatchID) : null;
          return { ...mv, ItemCode: s.ItemCode || '', ItemName: s.ItemName || '', BillingUnit: s.BillingUnit || 'Piece', BatchNo: sb ? sb.BatchNo : null, MovedByName: getUserName(st, mv.MovedBy) };
        });

        return resp(200, {
          summary: {
            totalActiveItems: items.length,
            totalItems: items.length,
            pieceItemCount: items.filter((i) => i.BillingUnit === 'Piece').length,
            kgItemCount: items.filter((i) => i.BillingUnit === 'Kg').length,
            lowStockCount: lowStockAlerts.length,
            totalStockPieces,
            totalStockKg,
            activeBatchCount,
            estimatedInventoryValue,
            totalStockValue: estimatedInventoryValue
          },
          items,
          lowStockAlerts,
          stockChart: items.map((i) => ({
            itemId: i.ItemID,
            code: i.ItemCode,
            name: i.ItemName,
            billingUnit: i.BillingUnit,
            unitLabel: unitLabel(i.BillingUnit),
            stockQty: Number(i.StockQty || 0),
            reorderLevel: Number(i.ReorderLevel || 0),
            isLowStock: i.StockStatus === 'Low Stock'
          })),
          movementSummary,
          recentMovements
        });
      }

      /* ---------- AI ASSISTANT ---------- */
      if (m === 'GET' && path === '/api/ai/starters') {
        return resp(200, {
          role: user.roleName,
          allowedViews: ROLE_ALLOWED_VIEWS[user.roleName] || [],
          starters: AI_STARTERS[user.roleName] || AI_STARTERS[ROLES.ADMIN],
          mode: 'static-bilingual'
        });
      }

      if (m === 'GET' && path === '/api/ai/history') {
        const list = st.AIQueryLog
          .filter((x) => user.roleName === ROLES.ADMIN || x.UserID === user.userId)
          .map((x) => {
            const u = st.UserAccount.find((a) => a.UserID === x.UserID) || {};
            return { ...x, Username: u.Username || '', FullName: u.FullName || '', RoleName: getRoleName(st, u.RoleID) };
          })
          .sort((a, b) => String(b.AskedAt).localeCompare(String(a.AskedAt)) || b.QueryID - a.QueryID)
          .slice(0, user.roleName === ROLES.ADMIN ? 50 : 30);
        return resp(200, list);
      }

      if (m === 'POST' && path === '/api/ai/query') {
        return handleAIQuery(st, user, pick(b, 'question', 'QuestionText'));
      }

      return resp(404, { error: 'Unknown API route: ' + m + ' ' + path });
    } catch (err) {
      return resp(400, { error: err.message || 'Request failed.' });
    }
  }

  function resetDemoState() {
    try {
      localStorage.removeItem(STATE_KEY);
      localStorage.removeItem(SESSION_KEY);
    } catch (_) {}
  }

  global.KiloDemoAPI = { handle, resetDemoState };
})(window);

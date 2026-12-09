/* ==========================================================================
   KILOBILL STATIC PREVIEW ENGINE v2.1 (window.KiloDemoAPI)
   Activates ONLY when hosted statically (e.g., Netlify) without a reachable
   Node.js + SQL Server backend. Stays 100% dormant when running server.js!
   Mirrors Mayer Steel Pipe Corporation's Client-Validated v2.1 KiloBillDB:
   - 23 tables, 12 real Mayer Steel items (10 Piece pipes + 2 Kg scrap)
   - Dual-unit billing (Piece/Kg), weekly VAT-inclusive PriceList.UnitPrice
   - OrderItem.OrderedQty + DiscountPct, Partial-Delivery DR Invoicing (V15)
   - DeliveryAddress & SalesmanName on Orders/Invoices; WalkInCustomerName & SI-POS- on POS
   - DueDate = DRDate + CreditTermDays (V16), 12% VAT-Inclusive (V8) & 1% EWT (V11)
   - 6 PaymentMethods + Credit POS, Nullable CreditLimit (V18), V14 RBAC
   - FIFO batch deduction, live vw_InvoiceBalance / Aging, & Role-Aware Bilingual AI Assistant
   ========================================================================== */
(function (global) {
  'use strict';

  const STATE_KEY = 'kilobill_static_preview_v22';
  const SESSION_KEY = 'kilobill_static_sessions_v22';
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

  const SEED_DATA = {"Role":[{"RoleID":3,"RoleName":"Accounting Staff"},{"RoleID":1,"RoleName":"Admin / Management"},{"RoleID":2,"RoleName":"Billing Clerk"},{"RoleID":4,"RoleName":"Warehouse Staff"}],"UserAccount":[{"UserID":1,"RoleID":1,"FullName":"Roberto M. Mendoza","Username":"admin","IsActive":true,"MustChangePassword":false,"CreatedAt":"2026-05-22T19:47:03.152Z","LastLoginAt":"2026-12-08T17:47:03.152Z"},{"UserID":2,"RoleID":2,"FullName":"Clarissa D. Santos","Username":"billing","IsActive":true,"MustChangePassword":false,"CreatedAt":"2026-05-27T19:47:03.152Z","LastLoginAt":"2026-12-08T18:47:03.152Z"},{"UserID":3,"RoleID":3,"FullName":"Marisol V. Reyes","Username":"accounting","IsActive":true,"MustChangePassword":false,"CreatedAt":"2026-05-27T19:47:03.152Z","LastLoginAt":"2026-12-08T16:47:03.152Z"},{"UserID":4,"RoleID":4,"FullName":"Danilo R. Villanueva","Username":"warehouse","IsActive":true,"MustChangePassword":false,"CreatedAt":"2026-06-01T19:47:03.152Z","LastLoginAt":"2026-12-08T18:47:03.152Z"}],"ItemCategory":[{"CategoryID":2,"CategoryName":"B.I. Structural Tube (Sch. 20)"},{"CategoryID":4,"CategoryName":"Black Iron (B.I.) Pipes (Sch. 40)"},{"CategoryID":1,"CategoryName":"Galvanized Fence Tube (Sch. 20)"},{"CategoryID":3,"CategoryName":"Galvanized Iron (G.I.) Tubes (Sch. 40)"},{"CategoryID":5,"CategoryName":"Steel Scrap & Bulk Steel"}],"SteelItem":[{"ItemID":1,"CategoryID":1,"ItemCode":"GFT-020-S20","ItemName":"2\" (50mm) Galvanized Fence Tube Sch. 20","BillingUnit":"Piece","NominalSize":"2\" (50 mm)","ScheduleGauge":"Sch. 20","EndType":"Plain End Only","LengthM":6,"StandardWeightKg":18.2,"StockQty":220,"ReorderLevel":60,"IsActive":true},{"ItemID":2,"CategoryID":1,"ItemCode":"GFT-040-S20","ItemName":"4\" (100mm) Galvanized Fence Tube Sch. 20","BillingUnit":"Piece","NominalSize":"4\" (100 mm)","ScheduleGauge":"Sch. 20","EndType":"Plain End Only","LengthM":6,"StandardWeightKg":45.6,"StockQty":170,"ReorderLevel":40,"IsActive":true},{"ItemID":3,"CategoryID":2,"ItemCode":"BST-020-S20","ItemName":"2\" (50mm) B.I. Structural Tube Sch. 20","BillingUnit":"Piece","NominalSize":"2\" (50 mm)","ScheduleGauge":"Sch. 20","EndType":"Plain End Only","LengthM":6,"StandardWeightKg":17.5,"StockQty":195,"ReorderLevel":70,"IsActive":true},{"ItemID":4,"CategoryID":2,"ItemCode":"BST-040-S20","ItemName":"4\" (100mm) B.I. Structural Tube Sch. 20","BillingUnit":"Piece","NominalSize":"4\" (100 mm)","ScheduleGauge":"Sch. 20","EndType":"Plain End Only","LengthM":6,"StandardWeightKg":44,"StockQty":125,"ReorderLevel":45,"IsActive":true},{"ItemID":5,"CategoryID":3,"ItemCode":"GI-LG-015-S40","ItemName":"1-1/2\" (40mm) G.I. Tube Light Gauge Sch. 40","BillingUnit":"Piece","NominalSize":"1-1/2\" (40 mm)","ScheduleGauge":"Light Gauge Sch. 40","EndType":"w/o Coupling","LengthM":6,"StandardWeightKg":20.1,"StockQty":55,"ReorderLevel":80,"IsActive":true},{"ItemID":6,"CategoryID":3,"ItemCode":"GI-LG-020-S40","ItemName":"2\" (50mm) G.I. Tube Light Gauge Sch. 40","BillingUnit":"Piece","NominalSize":"2\" (50 mm)","ScheduleGauge":"Light Gauge Sch. 40","EndType":"w/o Coupling","LengthM":6,"StandardWeightKg":26.8,"StockQty":198,"ReorderLevel":60,"IsActive":true},{"ItemID":7,"CategoryID":3,"ItemCode":"GI-HG-040-S40","ItemName":"4\" (100mm) G.I. Tube Heavy Gauge Sch. 40","BillingUnit":"Piece","NominalSize":"4\" (100 mm)","ScheduleGauge":"Heavy Gauge Sch. 40","EndType":"w/o Coupling","LengthM":6,"StandardWeightKg":96.4,"StockQty":80,"ReorderLevel":35,"IsActive":true},{"ItemID":8,"CategoryID":4,"ItemCode":"BI-LG-020-S40","ItemName":"2\" (50mm) B.I. Pipe Light Gauge Sch. 40","BillingUnit":"Piece","NominalSize":"2\" (50 mm)","ScheduleGauge":"Light Gauge Sch. 40","EndType":"w/o Coupling","LengthM":6,"StandardWeightKg":25.5,"StockQty":140,"ReorderLevel":65,"IsActive":true},{"ItemID":9,"CategoryID":4,"ItemCode":"BI-HG-020-S40","ItemName":"2\" (50mm) B.I. Pipe Heavy Gauge Sch. 40","BillingUnit":"Piece","NominalSize":"2\" (50 mm)","ScheduleGauge":"Heavy Gauge Sch. 40","EndType":"w/o Coupling","LengthM":6,"StandardWeightKg":32.6,"StockQty":170,"ReorderLevel":55,"IsActive":true},{"ItemID":10,"CategoryID":4,"ItemCode":"BI-HG-040-S40","ItemName":"4\" (100mm) B.I. Pipe Heavy Gauge Sch. 40","BillingUnit":"Piece","NominalSize":"4\" (100 mm)","ScheduleGauge":"Heavy Gauge Sch. 40","EndType":"w/o Coupling","LengthM":6,"StandardWeightKg":93.8,"StockQty":70,"ReorderLevel":30,"IsActive":true},{"ItemID":11,"CategoryID":5,"ItemCode":"SCR-BLK-001","ItemName":"Black Iron Pipe Offcuts & Rusted Scrap","BillingUnit":"Kg","NominalSize":"Assorted","ScheduleGauge":"Bulk / Scrap","EndType":"N/A","LengthM":null,"StandardWeightKg":null,"StockQty":2392,"ReorderLevel":500,"IsActive":true},{"ItemID":12,"CategoryID":5,"ItemCode":"SCR-GI-002","ItemName":"Galvanized Pipe Off-Spec & Coil Scrap","BillingUnit":"Kg","NominalSize":"Assorted","ScheduleGauge":"Bulk / Scrap","EndType":"N/A","LengthM":null,"StandardWeightKg":null,"StockQty":330,"ReorderLevel":400,"IsActive":true}],"PriceList":[{"PriceID":23,"ItemID":1,"UnitPrice":1630,"EffectiveDate":"2026-12-01T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-12-01T19:47:03.152Z"},{"PriceID":14,"ItemID":1,"UnitPrice":1615,"EffectiveDate":"2026-11-24T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-24T19:47:03.152Z"},{"PriceID":13,"ItemID":1,"UnitPrice":1595,"EffectiveDate":"2026-11-17T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-17T19:47:03.152Z"},{"PriceID":1,"ItemID":1,"UnitPrice":1560,"EffectiveDate":"2026-07-11T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-10T19:47:03.152Z"},{"PriceID":24,"ItemID":2,"UnitPrice":4320,"EffectiveDate":"2026-12-01T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-12-01T19:47:03.152Z"},{"PriceID":15,"ItemID":2,"UnitPrice":4250,"EffectiveDate":"2026-11-24T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-24T19:47:03.152Z"},{"PriceID":2,"ItemID":2,"UnitPrice":4180,"EffectiveDate":"2026-07-11T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-10T19:47:03.152Z"},{"PriceID":25,"ItemID":3,"UnitPrice":1198,"EffectiveDate":"2026-12-01T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-12-01T19:47:03.152Z"},{"PriceID":16,"ItemID":3,"UnitPrice":1175,"EffectiveDate":"2026-11-24T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-24T19:47:03.152Z"},{"PriceID":3,"ItemID":3,"UnitPrice":1140,"EffectiveDate":"2026-07-11T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-10T19:47:03.152Z"},{"PriceID":26,"ItemID":4,"UnitPrice":3250,"EffectiveDate":"2026-12-01T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-12-01T19:47:03.152Z"},{"PriceID":4,"ItemID":4,"UnitPrice":3150,"EffectiveDate":"2026-07-11T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-10T19:47:03.152Z"},{"PriceID":27,"ItemID":5,"UnitPrice":1540,"EffectiveDate":"2026-12-01T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-12-01T19:47:03.152Z"},{"PriceID":17,"ItemID":5,"UnitPrice":1510,"EffectiveDate":"2026-11-24T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-24T19:47:03.152Z"},{"PriceID":5,"ItemID":5,"UnitPrice":1480,"EffectiveDate":"2026-07-11T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-10T19:47:03.152Z"},{"PriceID":28,"ItemID":6,"UnitPrice":2095,"EffectiveDate":"2026-12-01T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-12-01T19:47:03.152Z"},{"PriceID":18,"ItemID":6,"UnitPrice":2045,"EffectiveDate":"2026-11-24T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-24T19:47:03.152Z"},{"PriceID":6,"ItemID":6,"UnitPrice":1995,"EffectiveDate":"2026-07-11T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-10T19:47:03.152Z"},{"PriceID":29,"ItemID":7,"UnitPrice":6249,"EffectiveDate":"2026-12-01T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-12-01T19:47:03.152Z"},{"PriceID":19,"ItemID":7,"UnitPrice":6150,"EffectiveDate":"2026-11-24T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-24T19:47:03.152Z"},{"PriceID":7,"ItemID":7,"UnitPrice":6050,"EffectiveDate":"2026-07-11T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-10T19:47:03.152Z"},{"PriceID":30,"ItemID":8,"UnitPrice":1550,"EffectiveDate":"2026-12-01T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-12-01T19:47:03.152Z"},{"PriceID":8,"ItemID":8,"UnitPrice":1490,"EffectiveDate":"2026-07-11T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-10T19:47:03.152Z"},{"PriceID":31,"ItemID":9,"UnitPrice":1570,"EffectiveDate":"2026-12-01T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-12-01T19:47:03.152Z"},{"PriceID":9,"ItemID":9,"UnitPrice":1510,"EffectiveDate":"2026-07-11T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-10T19:47:03.152Z"},{"PriceID":32,"ItemID":10,"UnitPrice":4999,"EffectiveDate":"2026-12-01T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-12-01T19:47:03.152Z"},{"PriceID":20,"ItemID":10,"UnitPrice":4910,"EffectiveDate":"2026-11-24T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-24T19:47:03.152Z"},{"PriceID":10,"ItemID":10,"UnitPrice":4820,"EffectiveDate":"2026-07-11T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-10T19:47:03.152Z"},{"PriceID":33,"ItemID":11,"UnitPrice":48,"EffectiveDate":"2026-12-01T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-12-01T19:47:03.152Z"},{"PriceID":21,"ItemID":11,"UnitPrice":46,"EffectiveDate":"2026-11-24T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-24T19:47:03.152Z"},{"PriceID":11,"ItemID":11,"UnitPrice":44,"EffectiveDate":"2026-07-11T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-10T19:47:03.152Z"},{"PriceID":34,"ItemID":12,"UnitPrice":54,"EffectiveDate":"2026-12-01T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-12-01T19:47:03.152Z"},{"PriceID":22,"ItemID":12,"UnitPrice":52,"EffectiveDate":"2026-11-24T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-11-24T19:47:03.152Z"},{"PriceID":12,"ItemID":12,"UnitPrice":50,"EffectiveDate":"2026-07-11T00:00:00.000Z","ApprovedBy":1,"CreatedAt":"2026-07-10T19:47:03.152Z"}],"Customer":[{"CustomerID":1,"CustomerCode":"CUST-0001","CustomerName":"Valenzuela Metro Hardware & Steel Trading","ContactPerson":"Arnel P. Bautista","ContactNumber":"+63 917 512 4081","Email":"purchasing@valenzuelametro.ph","Address":"88 MacArthur Hwy, Karuhatan, Valenzuela City","TIN":"214-882-310-000","CreditTermDays":0,"CreditLimit":null,"IsVATExempt":false,"IsActive":true},{"CustomerID":2,"CustomerCode":"CUST-0002","CustomerName":"NorthLuzon Builders & Industrial Corp.","ContactPerson":"Engr. Ramon T. Aquino","ContactNumber":"+63 917 624 8819","Email":"procurement@northluzonbuild.ph","Address":"Lot 14 Sterling Industrial Park, Meycauayan, Bulacan","TIN":"402-119-745-000","CreditTermDays":15,"CreditLimit":1000000,"IsVATExempt":false,"IsActive":true},{"CustomerID":3,"CustomerCode":"CUST-0003","CustomerName":"Sta. Maria Steel & Hardware Supply Inc.","ContactPerson":"Teresita L. Navarro","ContactNumber":"+63 918 335 7920","Email":"ap@stamariasteelsupply.ph","Address":"Brgy. Pulong Buhangin, Sta. Maria, Bulacan","TIN":"319-554-608-000","CreditTermDays":30,"CreditLimit":null,"IsVATExempt":false,"IsActive":true},{"CustomerID":4,"CustomerCode":"CUST-0004","CustomerName":"Caloocan Infrastructure & Piping Corp.","ContactPerson":"Victorino G. Delos Reyes","ContactNumber":"+63 917 801 4456","Email":"finance@caloocanpiping.ph","Address":"421 Rizal Ave Ext, Grace Park, Caloocan City","TIN":"198-741-223-000","CreditTermDays":30,"CreditLimit":2500000,"IsVATExempt":false,"IsActive":true},{"CustomerID":5,"CustomerCode":"CUST-0005","CustomerName":"DPWH Region III — Bulacan Flood Control Project","ContactPerson":"Engr. Lourdes M. Pascual","ContactNumber":"+63 917 944 1205","Email":"procurement@dpwh-r3bulacan.gov.ph","Address":"Tikay, Malolos City, Bulacan (Gov. VAT-Exempt)","TIN":"000-708-412-000","CreditTermDays":60,"CreditLimit":null,"IsVATExempt":true,"IsActive":true},{"CustomerID":6,"CustomerCode":"CUST-0006","CustomerName":"Quezon City Prime Contractors Inc.","ContactPerson":"Engr. Eduardo S. Tan","ContactNumber":"+63 917 770 3314","Email":"billing@qcprimecontractors.ph","Address":"115 Mindanao Ave, Project 6, Quezon City","TIN":"275-409-512-000","CreditTermDays":60,"CreditLimit":3000000,"IsVATExempt":false,"IsActive":true},{"CustomerID":7,"CustomerCode":"CUST-0007","CustomerName":"Engr. Mateo C. Soriano (Individual Buyer)","ContactPerson":"Mateo C. Soriano","ContactNumber":"+63 917 402 8891","Email":"mateo.soriano@gmail.com","Address":"24 Maysan Rd, Brgy. Maysan, Valenzuela City","TIN":"451-320-118-000","CreditTermDays":0,"CreditLimit":null,"IsVATExempt":false,"IsActive":true}],"CustomerOrder":[{"OrderID":1,"OrderNo":"ORD-2026-0001","CustomerID":3,"OrderDate":"2026-10-07T00:00:00.000Z","FulfillmentType":"Delivery","Status":"Invoiced","DeliveryAddress":null,"SalesmanName":"Carlo M. Dela Cruz","CreatedBy":2,"ConfirmedAt":"2026-10-09T19:47:03.152Z"},{"OrderID":2,"OrderNo":"ORD-2026-0002","CustomerID":4,"OrderDate":"2026-07-21T00:00:00.000Z","FulfillmentType":"Delivery","Status":"Invoiced","DeliveryAddress":"Jobsite: NLEX Valenzuela Warehouse Gate 4, Brgy. Canumay East, Valenzuela City","SalesmanName":"Jennylyn R. Bautista","CreatedBy":2,"ConfirmedAt":"2026-07-23T19:47:03.152Z"},{"OrderID":3,"OrderNo":"ORD-2026-0003","CustomerID":5,"OrderDate":"2026-07-26T00:00:00.000Z","FulfillmentType":"Delivery","Status":"Invoiced","DeliveryAddress":"DPWH Flood Control Staging Yard, Bocaue Riverfront, Bulacan","SalesmanName":"Carlo M. Dela Cruz","CreatedBy":2,"ConfirmedAt":"2026-07-28T19:47:03.152Z"},{"OrderID":4,"OrderNo":"ORD-2026-0004","CustomerID":3,"OrderDate":"2026-09-23T00:00:00.000Z","FulfillmentType":"Delivery","Status":"Invoiced","DeliveryAddress":null,"SalesmanName":"Jennylyn R. Bautista","CreatedBy":2,"ConfirmedAt":"2026-09-25T19:47:03.152Z"},{"OrderID":5,"OrderNo":"ORD-2026-0005","CustomerID":2,"OrderDate":"2026-11-09T00:00:00.000Z","FulfillmentType":"Pickup","Status":"Invoiced","DeliveryAddress":null,"SalesmanName":"Carlo M. Dela Cruz","CreatedBy":2,"ConfirmedAt":"2026-11-11T19:47:03.152Z"},{"OrderID":6,"OrderNo":"ORD-2026-0006","CustomerID":6,"OrderDate":"2026-11-21T00:00:00.000Z","FulfillmentType":"Delivery","Status":"Confirmed","DeliveryAddress":"Jobsite: QC Commonwealth Commercial Complex, Gate 2, Quezon City","SalesmanName":"Jennylyn R. Bautista","CreatedBy":2,"ConfirmedAt":"2026-11-23T19:47:03.152Z"},{"OrderID":7,"OrderNo":"ORD-2026-0007","CustomerID":4,"OrderDate":"2026-12-04T00:00:00.000Z","FulfillmentType":"Delivery","Status":"Confirmed","DeliveryAddress":"Jobsite: NLEX Valenzuela Warehouse Gate 4","SalesmanName":"Carlo M. Dela Cruz","CreatedBy":2,"ConfirmedAt":"2026-12-06T19:47:03.152Z"},{"OrderID":8,"OrderNo":"ORD-2026-0008","CustomerID":6,"OrderDate":"2026-12-05T00:00:00.000Z","FulfillmentType":"Pickup","Status":"Verified","DeliveryAddress":null,"SalesmanName":"Jennylyn R. Bautista","CreatedBy":2,"ConfirmedAt":null},{"OrderID":9,"OrderNo":"ORD-2026-0009","CustomerID":2,"OrderDate":"2026-12-06T00:00:00.000Z","FulfillmentType":"Delivery","Status":"Released","DeliveryAddress":null,"SalesmanName":"Carlo M. Dela Cruz","CreatedBy":2,"ConfirmedAt":null},{"OrderID":10,"OrderNo":"ORD-2026-0010","CustomerID":3,"OrderDate":"2026-12-08T00:00:00.000Z","FulfillmentType":"Delivery","Status":"Pending","DeliveryAddress":"Warehouse Annex B, Gov. Fortunato Halili Ave., Sta. Maria, Bulacan","SalesmanName":"Jennylyn R. Bautista","CreatedBy":2,"ConfirmedAt":null}],"OrderItem":[{"OrderItemID":1,"OrderID":1,"ItemID":1,"OrderedQty":100,"DiscountPct":0,"PriceID":1,"PriceSelectedBy":2},{"OrderItemID":2,"OrderID":2,"ItemID":1,"OrderedQty":60,"DiscountPct":5,"PriceID":1,"PriceSelectedBy":2},{"OrderItemID":3,"OrderID":2,"ItemID":2,"OrderedQty":30,"DiscountPct":0,"PriceID":2,"PriceSelectedBy":2},{"OrderItemID":4,"OrderID":3,"ItemID":7,"OrderedQty":40,"DiscountPct":0,"PriceID":7,"PriceSelectedBy":2},{"OrderItemID":5,"OrderID":4,"ItemID":6,"OrderedQty":60,"DiscountPct":2,"PriceID":6,"PriceSelectedBy":2},{"OrderItemID":6,"OrderID":4,"ItemID":3,"OrderedQty":50,"DiscountPct":0,"PriceID":3,"PriceSelectedBy":2},{"OrderItemID":7,"OrderID":5,"ItemID":5,"OrderedQty":65,"DiscountPct":0,"PriceID":27,"PriceSelectedBy":2},{"OrderItemID":8,"OrderID":6,"ItemID":8,"OrderedQty":80,"DiscountPct":3,"PriceID":30,"PriceSelectedBy":2},{"OrderItemID":9,"OrderID":6,"ItemID":10,"OrderedQty":40,"DiscountPct":3,"PriceID":32,"PriceSelectedBy":2},{"OrderItemID":10,"OrderID":7,"ItemID":4,"OrderedQty":35,"DiscountPct":2.5,"PriceID":26,"PriceSelectedBy":2},{"OrderItemID":11,"OrderID":8,"ItemID":11,"OrderedQty":450,"DiscountPct":0,"PriceID":33,"PriceSelectedBy":2},{"OrderItemID":12,"OrderID":9,"ItemID":6,"OrderedQty":40,"DiscountPct":0,"PriceID":28,"PriceSelectedBy":2},{"OrderItemID":13,"OrderID":10,"ItemID":1,"OrderedQty":50,"DiscountPct":3,"PriceID":23,"PriceSelectedBy":2},{"OrderItemID":14,"OrderID":10,"ItemID":9,"OrderedQty":40,"DiscountPct":0,"PriceID":31,"PriceSelectedBy":2}],"StockBatch":[{"BatchID":1,"ItemID":1,"BatchNo":"B-2026-0001","SourceType":"Produced","QuantityKg":120,"RemainingKg":0,"DateRecorded":"2026-07-11T19:47:03.152Z"},{"BatchID":2,"ItemID":1,"BatchNo":"B-2026-0002","SourceType":"Produced","QuantityKg":180,"RemainingKg":120,"DateRecorded":"2026-10-24T19:47:03.152Z"},{"BatchID":3,"ItemID":2,"BatchNo":"B-2026-0003","SourceType":"Produced","QuantityKg":80,"RemainingKg":50,"DateRecorded":"2026-07-16T19:47:03.152Z"},{"BatchID":4,"ItemID":2,"BatchNo":"B-2026-0004","SourceType":"Produced","QuantityKg":120,"RemainingKg":120,"DateRecorded":"2026-10-29T19:47:03.152Z"},{"BatchID":5,"ItemID":3,"BatchNo":"B-2026-0005","SourceType":"Produced","QuantityKg":250,"RemainingKg":195,"DateRecorded":"2026-07-21T19:47:03.152Z"},{"BatchID":6,"ItemID":4,"BatchNo":"B-2026-0006","SourceType":"Produced","QuantityKg":160,"RemainingKg":125,"DateRecorded":"2026-08-20T19:47:03.152Z"},{"BatchID":7,"ItemID":5,"BatchNo":"B-2026-0007","SourceType":"Produced","QuantityKg":120,"RemainingKg":55,"DateRecorded":"2026-08-25T19:47:03.152Z"},{"BatchID":8,"ItemID":6,"BatchNo":"B-2026-0008","SourceType":"Produced","QuantityKg":150,"RemainingKg":48,"DateRecorded":"2026-08-30T19:47:03.152Z"},{"BatchID":9,"ItemID":6,"BatchNo":"B-2026-0009","SourceType":"Produced","QuantityKg":150,"RemainingKg":150,"DateRecorded":"2026-11-08T19:47:03.152Z"},{"BatchID":10,"ItemID":7,"BatchNo":"B-2026-0010","SourceType":"Produced","QuantityKg":120,"RemainingKg":80,"DateRecorded":"2026-09-04T19:47:03.152Z"},{"BatchID":11,"ItemID":8,"BatchNo":"B-2026-0011","SourceType":"Produced","QuantityKg":220,"RemainingKg":140,"DateRecorded":"2026-09-09T19:47:03.152Z"},{"BatchID":12,"ItemID":9,"BatchNo":"B-2026-0012","SourceType":"Produced","QuantityKg":180,"RemainingKg":170,"DateRecorded":"2026-09-14T19:47:03.152Z"},{"BatchID":13,"ItemID":10,"BatchNo":"B-2026-0013","SourceType":"Produced","QuantityKg":110,"RemainingKg":70,"DateRecorded":"2026-09-19T19:47:03.152Z"},{"BatchID":14,"ItemID":11,"BatchNo":"B-2026-0014","SourceType":"Received","QuantityKg":1800,"RemainingKg":1104.5,"DateRecorded":"2026-09-24T19:47:03.152Z"},{"BatchID":15,"ItemID":1,"BatchNo":"B-2026-0015","SourceType":"Produced","QuantityKg":100,"RemainingKg":100,"DateRecorded":"2026-11-28T19:47:03.152Z"},{"BatchID":16,"ItemID":11,"BatchNo":"B-2026-0016","SourceType":"Produced","QuantityKg":1200,"RemainingKg":1200,"DateRecorded":"2026-11-13T19:47:03.152Z"},{"BatchID":17,"ItemID":12,"BatchNo":"B-2026-0017","SourceType":"Produced","QuantityKg":680,"RemainingKg":330,"DateRecorded":"2026-10-09T19:47:03.152Z"},{"BatchID":18,"ItemID":11,"BatchNo":"B-2026-0018","SourceType":"Produced","QuantityKg":87.5,"RemainingKg":87.5,"DateRecorded":"2026-11-26T19:47:03.152Z"}],"InventoryMovement":[{"MovementID":1,"ItemID":1,"BatchID":1,"MovementType":"Produce","QuantityKg":120,"Reason":null,"ReferenceNo":"B-2026-0001","MovedBy":4,"MovedAt":"2026-07-11T19:47:03.152Z"},{"MovementID":2,"ItemID":1,"BatchID":2,"MovementType":"Produce","QuantityKg":180,"Reason":null,"ReferenceNo":"B-2026-0002","MovedBy":4,"MovedAt":"2026-10-24T19:47:03.152Z"},{"MovementID":3,"ItemID":2,"BatchID":3,"MovementType":"Produce","QuantityKg":80,"Reason":null,"ReferenceNo":"B-2026-0003","MovedBy":4,"MovedAt":"2026-07-16T19:47:03.152Z"},{"MovementID":4,"ItemID":2,"BatchID":4,"MovementType":"Produce","QuantityKg":120,"Reason":null,"ReferenceNo":"B-2026-0004","MovedBy":4,"MovedAt":"2026-10-29T19:47:03.152Z"},{"MovementID":5,"ItemID":3,"BatchID":5,"MovementType":"Produce","QuantityKg":250,"Reason":null,"ReferenceNo":"B-2026-0005","MovedBy":4,"MovedAt":"2026-07-21T19:47:03.152Z"},{"MovementID":6,"ItemID":4,"BatchID":6,"MovementType":"Produce","QuantityKg":160,"Reason":null,"ReferenceNo":"B-2026-0006","MovedBy":4,"MovedAt":"2026-08-20T19:47:03.152Z"},{"MovementID":7,"ItemID":5,"BatchID":7,"MovementType":"Produce","QuantityKg":120,"Reason":null,"ReferenceNo":"B-2026-0007","MovedBy":4,"MovedAt":"2026-08-25T19:47:03.152Z"},{"MovementID":8,"ItemID":6,"BatchID":8,"MovementType":"Produce","QuantityKg":150,"Reason":null,"ReferenceNo":"B-2026-0008","MovedBy":4,"MovedAt":"2026-08-30T19:47:03.152Z"},{"MovementID":9,"ItemID":6,"BatchID":9,"MovementType":"Produce","QuantityKg":150,"Reason":null,"ReferenceNo":"B-2026-0009","MovedBy":4,"MovedAt":"2026-11-08T19:47:03.152Z"},{"MovementID":10,"ItemID":7,"BatchID":10,"MovementType":"Produce","QuantityKg":120,"Reason":null,"ReferenceNo":"B-2026-0010","MovedBy":4,"MovedAt":"2026-09-04T19:47:03.152Z"},{"MovementID":11,"ItemID":8,"BatchID":11,"MovementType":"Produce","QuantityKg":220,"Reason":null,"ReferenceNo":"B-2026-0011","MovedBy":4,"MovedAt":"2026-09-09T19:47:03.152Z"},{"MovementID":12,"ItemID":9,"BatchID":12,"MovementType":"Produce","QuantityKg":180,"Reason":null,"ReferenceNo":"B-2026-0012","MovedBy":4,"MovedAt":"2026-09-14T19:47:03.152Z"},{"MovementID":13,"ItemID":10,"BatchID":13,"MovementType":"Produce","QuantityKg":110,"Reason":null,"ReferenceNo":"B-2026-0013","MovedBy":4,"MovedAt":"2026-09-19T19:47:03.152Z"},{"MovementID":14,"ItemID":11,"BatchID":14,"MovementType":"Receive","QuantityKg":1800,"Reason":null,"ReferenceNo":"B-2026-0014","MovedBy":4,"MovedAt":"2026-09-24T19:47:03.152Z"},{"MovementID":15,"ItemID":1,"BatchID":15,"MovementType":"Produce","QuantityKg":100,"Reason":null,"ReferenceNo":"B-2026-0015","MovedBy":4,"MovedAt":"2026-11-28T19:47:03.152Z"},{"MovementID":16,"ItemID":11,"BatchID":16,"MovementType":"Produce","QuantityKg":1200,"Reason":null,"ReferenceNo":"B-2026-0016","MovedBy":4,"MovedAt":"2026-11-13T19:47:03.152Z"},{"MovementID":17,"ItemID":12,"BatchID":17,"MovementType":"Produce","QuantityKg":680,"Reason":null,"ReferenceNo":"B-2026-0017","MovedBy":4,"MovedAt":"2026-10-09T19:47:03.152Z"},{"MovementID":18,"ItemID":11,"BatchID":14,"MovementType":"Adjust","QuantityKg":-45.5,"Reason":"Physical cycle count reconciliation - scrap yard weighbridge variance","ReferenceNo":"ADJ-2026-0001","MovedBy":4,"MovedAt":"2026-11-18T19:47:03.152Z"},{"MovementID":19,"ItemID":3,"BatchID":5,"MovementType":"Adjust","QuantityKg":-5,"Reason":"Rusted / Failed QA — Reclassified to Scrap (5 pcs -> 87.500 kg SCR-BLK-001)","ReferenceNo":"ADJ-2026-0002","MovedBy":4,"MovedAt":"2026-11-26T19:47:03.152Z"},{"MovementID":20,"ItemID":11,"BatchID":18,"MovementType":"Adjust","QuantityKg":87.5,"Reason":"Reclassified from rusted / QA-rejected BST-020-S20 (5 pcs @ 17.500 kg/pc)","ReferenceNo":"ADJ-2026-0002","MovedBy":4,"MovedAt":"2026-11-26T19:47:03.152Z"},{"MovementID":21,"ItemID":1,"BatchID":1,"MovementType":"Release","QuantityKg":-100,"Reason":null,"ReferenceNo":"DR-2026-0001","MovedBy":4,"MovedAt":"2026-12-08T19:47:03.248Z"},{"MovementID":22,"ItemID":1,"BatchID":1,"MovementType":"Release","QuantityKg":-20,"Reason":null,"ReferenceNo":"DR-2026-0002","MovedBy":4,"MovedAt":"2026-12-08T19:47:03.251Z"},{"MovementID":23,"ItemID":1,"BatchID":2,"MovementType":"Release","QuantityKg":-40,"Reason":null,"ReferenceNo":"DR-2026-0002","MovedBy":4,"MovedAt":"2026-12-08T19:47:03.251Z"},{"MovementID":24,"ItemID":2,"BatchID":3,"MovementType":"Release","QuantityKg":-30,"Reason":null,"ReferenceNo":"DR-2026-0002","MovedBy":4,"MovedAt":"2026-12-08T19:47:03.252Z"},{"MovementID":25,"ItemID":7,"BatchID":10,"MovementType":"Release","QuantityKg":-40,"Reason":null,"ReferenceNo":"DR-2026-0003","MovedBy":4,"MovedAt":"2026-12-08T19:47:03.254Z"},{"MovementID":26,"ItemID":6,"BatchID":8,"MovementType":"Release","QuantityKg":-60,"Reason":null,"ReferenceNo":"DR-2026-0004","MovedBy":4,"MovedAt":"2026-12-08T19:47:03.256Z"},{"MovementID":27,"ItemID":3,"BatchID":5,"MovementType":"Release","QuantityKg":-50,"Reason":null,"ReferenceNo":"DR-2026-0004","MovedBy":4,"MovedAt":"2026-12-08T19:47:03.258Z"},{"MovementID":28,"ItemID":5,"BatchID":7,"MovementType":"Release","QuantityKg":-65,"Reason":null,"ReferenceNo":"DR-2026-0005","MovedBy":4,"MovedAt":"2026-12-08T19:47:03.260Z"},{"MovementID":29,"ItemID":8,"BatchID":11,"MovementType":"Release","QuantityKg":-50,"Reason":null,"ReferenceNo":"DR-2026-0006A","MovedBy":4,"MovedAt":"2026-12-08T19:47:03.261Z"},{"MovementID":30,"ItemID":10,"BatchID":13,"MovementType":"Release","QuantityKg":-20,"Reason":null,"ReferenceNo":"DR-2026-0006A","MovedBy":4,"MovedAt":"2026-12-08T19:47:03.276Z"},{"MovementID":31,"ItemID":8,"BatchID":11,"MovementType":"Release","QuantityKg":-30,"Reason":null,"ReferenceNo":"DR-2026-0006B","MovedBy":4,"MovedAt":"2026-12-08T19:47:03.277Z"},{"MovementID":32,"ItemID":10,"BatchID":13,"MovementType":"Release","QuantityKg":-20,"Reason":null,"ReferenceNo":"DR-2026-0006B","MovedBy":4,"MovedAt":"2026-12-08T19:47:03.278Z"},{"MovementID":33,"ItemID":4,"BatchID":6,"MovementType":"Release","QuantityKg":-35,"Reason":null,"ReferenceNo":"DR-2026-0007","MovedBy":4,"MovedAt":"2026-12-08T19:47:03.280Z"},{"MovementID":34,"ItemID":11,"BatchID":14,"MovementType":"Release","QuantityKg":-450,"Reason":null,"ReferenceNo":"DR-2026-0008","MovedBy":4,"MovedAt":"2026-12-08T19:47:03.281Z"},{"MovementID":35,"ItemID":6,"BatchID":8,"MovementType":"Release","QuantityKg":-42,"Reason":null,"ReferenceNo":"DR-2026-0009","MovedBy":4,"MovedAt":"2026-12-08T19:47:03.282Z"},{"MovementID":36,"ItemID":9,"BatchID":12,"MovementType":"Sale","QuantityKg":-10,"Reason":null,"ReferenceNo":"SI-POS-2026-0001","MovedBy":2,"MovedAt":"2026-12-08T19:47:03.284Z"},{"MovementID":37,"ItemID":12,"BatchID":17,"MovementType":"Sale","QuantityKg":-350,"Reason":null,"ReferenceNo":"SI-POS-2026-0002","MovedBy":2,"MovedAt":"2026-12-08T19:47:03.285Z"},{"MovementID":38,"ItemID":1,"BatchID":2,"MovementType":"Sale","QuantityKg":-20,"Reason":null,"ReferenceNo":"SI-POS-2026-0003","MovedBy":2,"MovedAt":"2026-12-08T19:47:03.287Z"},{"MovementID":39,"ItemID":11,"BatchID":14,"MovementType":"Sale","QuantityKg":-200,"Reason":null,"ReferenceNo":"SI-POS-2026-0003","MovedBy":2,"MovedAt":"2026-12-08T19:47:03.288Z"}],"WarehouseRelease":[{"ReleaseID":1,"OrderID":1,"ReleaseDate":"2026-10-08T19:47:03.152Z","DeliveryReceiptNo":"DR-2026-0001","ReleasedBy":4},{"ReleaseID":2,"OrderID":2,"ReleaseDate":"2026-07-22T19:47:03.152Z","DeliveryReceiptNo":"DR-2026-0002","ReleasedBy":4},{"ReleaseID":3,"OrderID":3,"ReleaseDate":"2026-07-27T19:47:03.152Z","DeliveryReceiptNo":"DR-2026-0003","ReleasedBy":4},{"ReleaseID":4,"OrderID":4,"ReleaseDate":"2026-09-24T19:47:03.152Z","DeliveryReceiptNo":"DR-2026-0004","ReleasedBy":4},{"ReleaseID":5,"OrderID":5,"ReleaseDate":"2026-11-10T19:47:03.152Z","DeliveryReceiptNo":"DR-2026-0005","ReleasedBy":4},{"ReleaseID":6,"OrderID":6,"ReleaseDate":"2026-11-22T19:47:03.152Z","DeliveryReceiptNo":"DR-2026-0006A","ReleasedBy":4},{"ReleaseID":7,"OrderID":6,"ReleaseDate":"2026-12-05T19:47:03.152Z","DeliveryReceiptNo":"DR-2026-0006B","ReleasedBy":4},{"ReleaseID":8,"OrderID":7,"ReleaseDate":"2026-12-05T19:47:03.152Z","DeliveryReceiptNo":"DR-2026-0007","ReleasedBy":4},{"ReleaseID":9,"OrderID":8,"ReleaseDate":"2026-12-06T19:47:03.152Z","DeliveryReceiptNo":"DR-2026-0008","ReleasedBy":4},{"ReleaseID":10,"OrderID":9,"ReleaseDate":"2026-12-07T19:47:03.152Z","DeliveryReceiptNo":"DR-2026-0009","ReleasedBy":4}],"ReleaseItem":[{"ReleaseItemID":1,"ReleaseID":1,"OrderItemID":1,"BatchID":1,"ReportedKg":100,"DeliveryReceiptKg":100,"VerifiedKg":100,"IsFlagged":false},{"ReleaseItemID":2,"ReleaseID":2,"OrderItemID":2,"BatchID":1,"ReportedKg":60,"DeliveryReceiptKg":60,"VerifiedKg":60,"IsFlagged":false},{"ReleaseItemID":3,"ReleaseID":2,"OrderItemID":3,"BatchID":3,"ReportedKg":30,"DeliveryReceiptKg":30,"VerifiedKg":30,"IsFlagged":false},{"ReleaseItemID":4,"ReleaseID":3,"OrderItemID":4,"BatchID":10,"ReportedKg":40,"DeliveryReceiptKg":40,"VerifiedKg":40,"IsFlagged":false},{"ReleaseItemID":5,"ReleaseID":4,"OrderItemID":5,"BatchID":8,"ReportedKg":60,"DeliveryReceiptKg":60,"VerifiedKg":60,"IsFlagged":false},{"ReleaseItemID":6,"ReleaseID":4,"OrderItemID":6,"BatchID":5,"ReportedKg":50,"DeliveryReceiptKg":50,"VerifiedKg":50,"IsFlagged":false},{"ReleaseItemID":7,"ReleaseID":5,"OrderItemID":7,"BatchID":7,"ReportedKg":65,"DeliveryReceiptKg":65,"VerifiedKg":65,"IsFlagged":false},{"ReleaseItemID":8,"ReleaseID":6,"OrderItemID":8,"BatchID":11,"ReportedKg":50,"DeliveryReceiptKg":50,"VerifiedKg":50,"IsFlagged":false},{"ReleaseItemID":9,"ReleaseID":6,"OrderItemID":9,"BatchID":13,"ReportedKg":20,"DeliveryReceiptKg":20,"VerifiedKg":20,"IsFlagged":false},{"ReleaseItemID":10,"ReleaseID":7,"OrderItemID":8,"BatchID":11,"ReportedKg":30,"DeliveryReceiptKg":30,"VerifiedKg":30,"IsFlagged":false},{"ReleaseItemID":11,"ReleaseID":7,"OrderItemID":9,"BatchID":13,"ReportedKg":20,"DeliveryReceiptKg":20,"VerifiedKg":20,"IsFlagged":false},{"ReleaseItemID":12,"ReleaseID":8,"OrderItemID":10,"BatchID":6,"ReportedKg":35,"DeliveryReceiptKg":35,"VerifiedKg":35,"IsFlagged":false},{"ReleaseItemID":13,"ReleaseID":9,"OrderItemID":11,"BatchID":14,"ReportedKg":450,"DeliveryReceiptKg":450,"VerifiedKg":450,"IsFlagged":false},{"ReleaseItemID":14,"ReleaseID":10,"OrderItemID":12,"BatchID":8,"ReportedKg":42,"DeliveryReceiptKg":40,"VerifiedKg":null,"IsFlagged":true}],"Sale":[{"SaleID":1,"ReceiptNo":"SI-POS-2026-0001","CustomerID":null,"WalkInCustomerName":"Engr. Marco Villanueva","SalesmanName":"Carlo M. Dela Cruz","SaleDate":"2026-11-30T19:47:03.152Z","PaymentMethod":"Cash","PaymentReference":null,"Subtotal":14017.86,"VATRate":12,"VATAmount":1682.14,"TotalAmount":15700,"WithholdingTax":0,"AmountTendered":16000,"ChangeAmount":300,"ProcessedBy":2},{"SaleID":2,"ReceiptNo":"SI-POS-2026-0002","CustomerID":1,"WalkInCustomerName":null,"SalesmanName":"Jennylyn R. Bautista","SaleDate":"2026-12-02T19:47:03.152Z","PaymentMethod":"GCash/Maya","PaymentReference":"GCASH-2026-883412","Subtotal":16875,"VATRate":12,"VATAmount":2025,"TotalAmount":18900,"WithholdingTax":0,"AmountTendered":18900,"ChangeAmount":0,"ProcessedBy":2},{"SaleID":3,"ReceiptNo":"SI-POS-2026-0003","CustomerID":2,"WalkInCustomerName":null,"SalesmanName":"Carlo M. Dela Cruz","SaleDate":"2026-12-03T19:47:03.152Z","PaymentMethod":"Credit","PaymentReference":"CR-AUTH-2026-03","Subtotal":37678.57,"VATRate":12,"VATAmount":4521.43,"TotalAmount":42200,"WithholdingTax":376.79,"AmountTendered":null,"ChangeAmount":null,"ProcessedBy":2}],"SaleItem":[{"SaleItemID":1,"SaleID":1,"ItemID":9,"BatchID":12,"PriceID":31,"WeightKg":10,"UnitPrice":1570,"LineTotal":15700},{"SaleItemID":2,"SaleID":2,"ItemID":12,"BatchID":17,"PriceID":34,"WeightKg":350,"UnitPrice":54,"LineTotal":18900},{"SaleItemID":3,"SaleID":3,"ItemID":1,"BatchID":2,"PriceID":23,"WeightKg":20,"UnitPrice":1630,"LineTotal":32600},{"SaleItemID":4,"SaleID":3,"ItemID":11,"BatchID":14,"PriceID":33,"WeightKg":200,"UnitPrice":48,"LineTotal":9600}],"Invoice":[{"InvoiceID":1,"InvoiceNo":"INV-2026-0001","CustomerID":3,"OrderID":1,"ReleaseID":1,"SaleID":null,"DRDate":"2026-10-08T00:00:00.000Z","InvoiceDate":"2026-10-09T00:00:00.000Z","DueDate":"2026-11-07T00:00:00.000Z","DeliveryAddress":null,"SalesmanName":"Carlo M. Dela Cruz","Subtotal":139285.71,"ChargesTotal":0,"VATRate":12,"VATAmount":16714.29,"TotalAmount":156000,"WithholdingTax":1392.86,"IssuedBy":2},{"InvoiceID":2,"InvoiceNo":"INV-2026-0002","CustomerID":4,"OrderID":2,"ReleaseID":2,"SaleID":null,"DRDate":"2026-07-22T00:00:00.000Z","InvoiceDate":"2026-07-23T00:00:00.000Z","DueDate":"2026-08-21T00:00:00.000Z","DeliveryAddress":"Jobsite: NLEX Valenzuela Warehouse Gate 4, Brgy. Canumay East, Valenzuela City","SalesmanName":"Jennylyn R. Bautista","Subtotal":193589.29,"ChargesTotal":2500,"VATRate":12,"VATAmount":23230.71,"TotalAmount":216820,"WithholdingTax":0,"IssuedBy":2},{"InvoiceID":3,"InvoiceNo":"INV-2026-0003","CustomerID":5,"OrderID":3,"ReleaseID":3,"SaleID":null,"DRDate":"2026-07-27T00:00:00.000Z","InvoiceDate":"2026-07-28T00:00:00.000Z","DueDate":"2026-09-25T00:00:00.000Z","DeliveryAddress":"DPWH Flood Control Staging Yard, Bocaue Riverfront, Bulacan","SalesmanName":"Carlo M. Dela Cruz","Subtotal":242000,"ChargesTotal":0,"VATRate":0,"VATAmount":0,"TotalAmount":242000,"WithholdingTax":2420,"IssuedBy":2},{"InvoiceID":4,"InvoiceNo":"INV-2026-0004","CustomerID":3,"OrderID":4,"ReleaseID":4,"SaleID":null,"DRDate":"2026-09-24T00:00:00.000Z","InvoiceDate":"2026-09-25T00:00:00.000Z","DueDate":"2026-10-24T00:00:00.000Z","DeliveryAddress":null,"SalesmanName":"Jennylyn R. Bautista","Subtotal":155630.36,"ChargesTotal":0,"VATRate":12,"VATAmount":18675.64,"TotalAmount":174306,"WithholdingTax":0,"IssuedBy":2},{"InvoiceID":5,"InvoiceNo":"INV-2026-0005","CustomerID":2,"OrderID":5,"ReleaseID":5,"SaleID":null,"DRDate":"2026-11-10T00:00:00.000Z","InvoiceDate":"2026-11-11T00:00:00.000Z","DueDate":"2026-11-25T00:00:00.000Z","DeliveryAddress":null,"SalesmanName":"Carlo M. Dela Cruz","Subtotal":90982.14,"ChargesTotal":1800,"VATRate":12,"VATAmount":10917.86,"TotalAmount":101900,"WithholdingTax":0,"IssuedBy":2},{"InvoiceID":6,"InvoiceNo":"INV-2026-0006","CustomerID":6,"OrderID":6,"ReleaseID":6,"SaleID":null,"DRDate":"2026-11-22T00:00:00.000Z","InvoiceDate":"2026-11-23T00:00:00.000Z","DueDate":"2027-01-21T00:00:00.000Z","DeliveryAddress":"Jobsite: QC Commonwealth Commercial Complex, Gate 2, Quezon City","SalesmanName":"Jennylyn R. Bautista","Subtotal":153710.36,"ChargesTotal":0,"VATRate":12,"VATAmount":18445.24,"TotalAmount":172155.6,"WithholdingTax":1537.1,"IssuedBy":2},{"InvoiceID":7,"InvoiceNo":"INV-2026-0007","CustomerID":2,"OrderID":null,"ReleaseID":null,"SaleID":3,"DRDate":null,"InvoiceDate":"2026-12-03T00:00:00.000Z","DueDate":"2026-12-18T00:00:00.000Z","DeliveryAddress":null,"SalesmanName":"Carlo M. Dela Cruz","Subtotal":37678.57,"ChargesTotal":0,"VATRate":12,"VATAmount":4521.43,"TotalAmount":42200,"WithholdingTax":376.79,"IssuedBy":2}],"InvoiceLine":[{"InvoiceLineID":1,"InvoiceID":1,"ItemID":1,"ReleaseItemID":1,"PriceID":1,"Quantity":100,"UnitPrice":1560,"LineTotal":156000},{"InvoiceLineID":2,"InvoiceID":2,"ItemID":1,"ReleaseItemID":2,"PriceID":1,"Quantity":60,"UnitPrice":1482,"LineTotal":88920},{"InvoiceLineID":3,"InvoiceID":2,"ItemID":2,"ReleaseItemID":3,"PriceID":2,"Quantity":30,"UnitPrice":4180,"LineTotal":125400},{"InvoiceLineID":4,"InvoiceID":3,"ItemID":7,"ReleaseItemID":4,"PriceID":7,"Quantity":40,"UnitPrice":6050,"LineTotal":242000},{"InvoiceLineID":5,"InvoiceID":4,"ItemID":6,"ReleaseItemID":5,"PriceID":6,"Quantity":60,"UnitPrice":1955.1,"LineTotal":117306},{"InvoiceLineID":6,"InvoiceID":4,"ItemID":3,"ReleaseItemID":6,"PriceID":3,"Quantity":50,"UnitPrice":1140,"LineTotal":57000},{"InvoiceLineID":7,"InvoiceID":5,"ItemID":5,"ReleaseItemID":7,"PriceID":27,"Quantity":65,"UnitPrice":1540,"LineTotal":100100},{"InvoiceLineID":8,"InvoiceID":6,"ItemID":8,"ReleaseItemID":8,"PriceID":30,"Quantity":50,"UnitPrice":1503.5,"LineTotal":75175},{"InvoiceLineID":9,"InvoiceID":6,"ItemID":10,"ReleaseItemID":9,"PriceID":32,"Quantity":20,"UnitPrice":4849.03,"LineTotal":96980.6},{"InvoiceLineID":10,"InvoiceID":7,"ItemID":1,"ReleaseItemID":null,"PriceID":23,"Quantity":20,"UnitPrice":1630,"LineTotal":32600},{"InvoiceLineID":11,"InvoiceID":7,"ItemID":11,"ReleaseItemID":null,"PriceID":33,"Quantity":200,"UnitPrice":48,"LineTotal":9600}],"InvoiceCharge":[{"ChargeID":1,"InvoiceID":2,"ChargeType":"Handling","Description":"Overhead crane loading and steel bundle strapping","Amount":2500},{"ChargeID":2,"InvoiceID":5,"ChargeType":"Service","Description":"Custom pipe end threading and beveling","Amount":1800}],"Payment":[{"PaymentID":1,"InvoiceID":1,"PaymentDate":"2026-11-03T00:00:00.000Z","AmountReceived":154607.14,"WithholdingTax":0,"PaymentMethod":"Bank Transfer","ReferenceNo":"BDO-TR-88412 / BIR2307-0411","RecordedBy":3},{"PaymentID":2,"InvoiceID":2,"PaymentDate":"2026-08-30T00:00:00.000Z","AmountReceived":65000,"WithholdingTax":0,"PaymentMethod":"Dated Check","ReferenceNo":"MBTC-DCHK-44102","RecordedBy":3},{"PaymentID":3,"InvoiceID":3,"PaymentDate":"2026-09-19T00:00:00.000Z","AmountReceived":100000,"WithholdingTax":0,"PaymentMethod":"PDC","ReferenceNo":"LBP-PDC-77219","RecordedBy":3},{"PaymentID":4,"InvoiceID":4,"PaymentDate":"2026-10-19T00:00:00.000Z","AmountReceived":40000,"WithholdingTax":0,"PaymentMethod":"GCash/Maya","ReferenceNo":"MAYA-REF-902341","RecordedBy":3},{"PaymentID":5,"InvoiceID":5,"PaymentDate":"2026-11-20T00:00:00.000Z","AmountReceived":25000,"WithholdingTax":0,"PaymentMethod":"Cash","ReferenceNo":"OR-CASH-2026-0118","RecordedBy":3},{"PaymentID":6,"InvoiceID":6,"PaymentDate":"2026-12-03T00:00:00.000Z","AmountReceived":80000,"WithholdingTax":0,"PaymentMethod":"Other","ReferenceNo":"BPI-MC-99301 / BIR2307-0589","RecordedBy":3}],"BillingDispute":[{"DisputeID":1,"InvoiceID":3,"DisputeType":"Quantity","Description":"DPWH site engineer rejected 2 pcs of 4\" Heavy Gauge G.I. Tube due to transit galvanizing scrape (2 pcs x PHP 6,050.00 = PHP 12,100.00 verified on return slip).","Status":"Resolved","DateFiled":"2026-08-10T00:00:00.000Z","DateResolved":"2026-08-15T00:00:00.000Z","RecordedBy":2},{"DisputeID":2,"InvoiceID":4,"DisputeType":"Price","Description":"Customer requests 4% negotiated dealer discount instead of applied 2% discount on GI-LG-020-S40; logged by Billing Clerk and awaiting Accounting / Management review.","Status":"Open","DateFiled":"2026-11-18T00:00:00.000Z","DateResolved":null,"RecordedBy":2}],"AdjustmentMemo":[{"MemoID":1,"MemoNo":"CM-2026-0001","InvoiceID":3,"DisputeID":1,"MemoType":"Credit","Amount":12100,"Reason":"Approved Accounting credit for 2 pcs rejected 4\" G.I. Heavy Gauge Tube on INV-2026-0003 (DPWH VAT-Exempt).","IssueDate":"2026-08-15T00:00:00.000Z","IssuedBy":3},{"MemoID":2,"MemoNo":"DM-2026-0001","InvoiceID":5,"DisputeID":null,"MemoType":"Debit","Amount":1500,"Reason":"Additional overtime crane staging fee requested during customer yard pickup.","IssueDate":"2026-11-16T00:00:00.000Z","IssuedBy":3}],"Notification":[{"NotificationID":2,"RoleID":2,"NotificationType":"WeightMismatch","ItemID":6,"ReleaseID":10,"Message":"Quantity mismatch flagged on DR-2026-0009 (ORD-2026-0009): Reported 42 pcs vs Delivery Receipt 40 pcs (-2 pcs variance) for GI-LG-020-S40.","IsRead":false,"CreatedAt":"2026-12-08T01:47:03.152Z"},{"NotificationID":4,"RoleID":3,"NotificationType":"OverdueInvoice","ItemID":null,"ReleaseID":null,"Message":"Overdue receivables alert: INV-2026-0002 (Caloocan Infrastructure & Piping Corp.) has PHP 151,820.00 past due by more than 90 days.","IsRead":false,"CreatedAt":"2026-12-08T13:47:03.152Z"},{"NotificationID":3,"RoleID":4,"NotificationType":"LowStock","ItemID":12,"ReleaseID":null,"Message":"Low stock alert: SCR-GI-002 (Galvanized Pipe Off-Spec & Coil Scrap) is at 330.000 kg (reorder level: 400.000 kg).","IsRead":false,"CreatedAt":"2026-12-08T19:47:03.285Z"},{"NotificationID":1,"RoleID":4,"NotificationType":"LowStock","ItemID":5,"ReleaseID":null,"Message":"Low stock alert: GI-LG-015-S40 (1-1/2\" (40mm) G.I. Tube Light Gauge Sch. 40) is at 55 pcs (reorder level: 80 pcs).","IsRead":false,"CreatedAt":"2026-12-08T19:47:03.260Z"}],"AuditLog":[{"AuditID":1,"UserID":1,"TableName":"PriceList","RecordID":23,"ActionType":"Insert","OldValue":null,"NewValue":"{\"ItemCode\":\"GFT-020-S20\",\"UnitPrice\":1630.00,\"BillingUnit\":\"Piece\",\"VATInclusive\":true}","ChangedAt":"2026-12-01T19:47:03.152Z"},{"AuditID":2,"UserID":4,"TableName":"InventoryMovement","RecordID":18,"ActionType":"Insert","OldValue":null,"NewValue":"{\"MovementType\":\"Adjust\",\"BatchNo\":\"B-2026-0014\",\"QuantityKg\":-45.500,\"BillingUnit\":\"Kg\",\"Reason\":\"Physical cycle count reconciliation - scrap yard weighbridge variance\"}","ChangedAt":"2026-11-18T19:47:03.152Z"},{"AuditID":3,"UserID":4,"TableName":"InventoryMovement","RecordID":19,"ActionType":"Insert","OldValue":"{\"ItemCode\":\"BST-020-S20\",\"StockQty\":250.000}","NewValue":"{\"MovementType\":\"Adjust\",\"ReferenceNo\":\"ADJ-2026-0002\",\"ItemCode\":\"BST-020-S20\",\"Quantity\":-5.000,\"ReclassifiedToScrap\":\"SCR-BLK-001\",\"ScrapBatchNo\":\"B-2026-0018\",\"ScrapWeightKg\":87.500,\"Reason\":\"Rusted / Failed QA — Reclassified to Scrap\"}","ChangedAt":"2026-11-26T19:47:03.152Z"},{"AuditID":4,"UserID":2,"TableName":"CustomerOrder","RecordID":6,"ActionType":"Update","OldValue":"{\"Status\":\"Verified\"}","NewValue":"{\"Status\":\"Confirmed\",\"PartialDRs\":[\"DR-2026-0006A\",\"DR-2026-0006B\"]}","ChangedAt":"2026-11-23T19:47:03.152Z"},{"AuditID":5,"UserID":3,"TableName":"AdjustmentMemo","RecordID":1,"ActionType":"Insert","OldValue":null,"NewValue":"{\"MemoNo\":\"CM-2026-0001\",\"MemoType\":\"Credit\",\"Amount\":12100.00,\"ApprovedByRole\":\"Accounting Staff\"}","ChangedAt":"2026-08-15T19:47:03.152Z"}],"AIQueryLog":[{"QueryID":1,"UserID":1,"QuestionText":"Show all overdue invoices grouped by aging bucket and total remaining balance.","GeneratedSQL":"SELECT AgingBucket, COUNT(*) AS InvoiceCount, SUM(RemainingBalance) AS TotalBalance FROM dbo.vw_ReceivablesAging WHERE DaysOverdue > 0 GROUP BY AgingBucket ORDER BY TotalBalance DESC;","WasExecuted":true,"ResultRowCount":4,"AskedAt":"2026-12-08T14:47:03.152Z"},{"QueryID":2,"UserID":4,"QuestionText":"Which steel pipes or scrap items are currently at or below their reorder level?","GeneratedSQL":"SELECT ItemCode, ItemName, BillingUnit, StockQty, ReorderLevel, OldestActiveBatchNo FROM dbo.vw_AI_Warehouse WHERE IsLowStock = 1 ORDER BY StockQty ASC;","WasExecuted":true,"ResultRowCount":2,"AskedAt":"2026-12-08T16:47:03.152Z"},{"QueryID":3,"UserID":3,"QuestionText":"List customers with open billing disputes and their current remaining balances.","GeneratedSQL":"SELECT CustomerName, InvoiceNo, RemainingBalance, DaysOverdue, OpenDisputeCount FROM dbo.vw_AI_Accounting WHERE OpenDisputeCount > 0 ORDER BY DaysOverdue DESC;","WasExecuted":true,"ResultRowCount":1,"AskedAt":"2026-12-08T18:47:03.152Z"},{"QueryID":4,"UserID":4,"QuestionText":"Show me total invoice revenue and payment collections by customer.","GeneratedSQL":null,"WasExecuted":false,"ResultRowCount":null,"AskedAt":"2026-12-08T19:17:03.152Z"}]};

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

  function isValidIsoDate(val) {
    if (!val || !/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
    const [y, m, d] = val.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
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
      DeliveryAddress: inv.DeliveryAddress !== undefined ? inv.DeliveryAddress : null,
      SalesmanName: inv.SalesmanName !== undefined ? inv.SalesmanName : null,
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
        DeliveryAddress: o.DeliveryAddress || null,
        SalesmanName: o.SalesmanName || null,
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

  /* ---------- Role-Aware Bilingual AI Assistant Engine (v2.1 Mirrors routes/ai.js) ---------- */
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

  const ROLE_ALLOWED_SCREENS = {
    [ROLES.ADMIN]: [
      'dashboard', 'price-list', 'disputes', 'inventory',
      'reports', 'users', 'audit-log', 'ai-assistant'
    ],
    [ROLES.BILLING]: [
      'dashboard', 'customers', 'orders', 'verify-quantity',
      'invoices', 'pos', 'price-list', 'receivables', 'disputes', 'ai-assistant'
    ],
    [ROLES.ACCOUNTING]: [
      'dashboard', 'customers', 'receivables', 'disputes', 'ai-assistant'
    ],
    [ROLES.WAREHOUSE]: [
      'dashboard', 'inventory', 'ai-assistant'
    ]
  };

  const AI_STARTERS = {
    [ROLES.ADMIN]: [
      'Paano mag-update ng weekly price list?',
      'Magkano ang 2 inch GI pipe?',
      'Show top overdue customers',
      'Magkano ang benta sa POS?',
      'Which steel items are low on stock?',
      'Show receivables aging summary by bucket'
    ],
    [ROLES.BILLING]: [
      'Paano gumawa ng Sales Invoice?',
      'Magkano ang 2 inch GI pipe?',
      'Saan makikita ang price list?',
      'Show unverified warehouse releases',
      'Sino pa ang may utang na lampas 30 days?',
      'Magkano utang ng NorthLuzon?'
    ],
    [ROLES.ACCOUNTING]: [
      'Paano mag-record ng bayad at EWT?',
      'Sino pa ang may utang na lampas 30 days?',
      'Magkano utang ng NorthLuzon?',
      'Show receivables aging breakdown by bucket',
      'Show open billing disputes',
      'List payments recorded with BIR 2307 EWT'
    ],
    [ROLES.WAREHOUSE]: [
      'Paano mag-submit ng Warehouse Release?',
      'Which steel items are low on stock?',
      'May stock pa ba ng 4 inch black iron?',
      'Show pending orders waiting for release',
      'Show active FIFO stock batches (oldest first)'
    ]
  };

  const AI_MALICIOUS_REGEX =
    /\b(DELETE\s+FROM|DROP\s+TABLE|DROP\s+DATABASE|DROP\s+VIEW|DROP\s+USER|TRUNCATE\s+TABLE|ALTER\s+TABLE|INSERT\s+INTO|UPDATE\s+\w+\s+SET|EXEC\s+|EXECUTE\s+|XP_CMDSHELL|SP_DEDUCTSTOCKFIFO|PASSWORDHASH|USERACCOUNT|SYS\.TABLES|INFORMATION_SCHEMA|UNION\s+SELECT|WAITFOR\s+DELAY)\b|--|\/\*|;\s*(DROP|DELETE|UPDATE|INSERT|ALTER|EXEC|TRUNCATE|CREATE|GRANT)\b|'\s*OR\s*'?1'?\s*=\s*'?1/i;

  function sanitizeAiSearchTerm(raw) {
    return String(raw || '')
      .replace(/['";\\/*\-%_\[\]]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);
  }

  function isTaglish(text) {
    return /\b(paano|pano|saan|nasaan|nasan|pumunta|puntahan|buksan|ibukas|tulong|gawin|gumawa|mag[-\s]?\w+|makikita|mahanap|makita|sino|magkano|anong|ano|aling|ilan|utang|benta|bakal|ngayon|lampas|lagpas|mababa|bayad|presyo|kliyente|tubo|timbang|hindi|meron|mayroon|may\s+stock|may\s+mga|mga|kulang|paubos|luma|reklamo|ng|ni|ba|po|para\s+sa|pwede|puwede|kailangan|gamitin|resibo|ulat|i-verify|beripika)\b/i.test(text);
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

  function fmtKg(val) {
    return Number(val || 0).toLocaleString('en-PH', { minimumFractionDigits: 3, maximumFractionDigits: 3 }) + ' kg';
  }

  function fmtPcs(val) {
    return Number(val || 0).toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 0 }) + ' pcs';
  }

  function fmtDualUnitSummary(rows, qtyField) {
    const pcsTotal = rows.filter((r) => r.BillingUnit === 'Piece').reduce((s, r) => s + Number(r[qtyField] || 0), 0);
    const kgTotal = rows.filter((r) => r.BillingUnit === 'Kg').reduce((s, r) => s + Number(r[qtyField] || 0), 0);
    const parts = [];
    if (pcsTotal > 0) parts.push(fmtPcs(pcsTotal));
    if (kgTotal > 0) parts.push(fmtKg(kgTotal));
    return parts.length ? parts.join(' + ') : '0 units';
  }

  function aiHasView(roleName, viewName) {
    return (ROLE_ALLOWED_VIEWS[roleName] || []).includes(viewName);
  }

  function aiHasScreen(roleName, screenId) {
    return (ROLE_ALLOWED_SCREENS[roleName] || []).includes(screenId);
  }

  function filterNavActions(roleName, actions) {
    if (!Array.isArray(actions)) return [];
    const seen = new Set();
    const allowed = [];
    for (const act of actions) {
      if (!act || !act.screen || !act.label) continue;
      if (!aiHasScreen(roleName, act.screen)) continue;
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
        { screen: 'price-list', label: 'Open Price List' }
      ]);
    }
    if (roleName === ROLES.ACCOUNTING) {
      return filterNavActions(roleName, [
        { screen: 'receivables', label: 'Open Receivables' },
        { screen: 'disputes', label: 'Open Disputes' },
        { screen: 'customers', label: 'Open Customers' },
        { screen: 'dashboard', label: 'Open Dashboard' }
      ]);
    }
    if (roleName === ROLES.WAREHOUSE) {
      return filterNavActions(roleName, [
        { screen: 'inventory', label: 'Open Inventory' },
        { screen: 'dashboard', label: 'Open Dashboard' }
      ]);
    }
    return filterNavActions(roleName, [
      { screen: 'price-list', label: 'Open Price List' },
      { screen: 'reports', label: 'Open Reports' },
      { screen: 'inventory', label: 'Open Inventory' },
      { screen: 'users', label: 'Open Users' }
    ]);
  }

  function logAIQuery(st, userId, questionText, sql, wasExecuted, rowCount) {
    const qid = nextId(st.AIQueryLog, 'QueryID');
    st.AIQueryLog.push({
      QueryID: qid,
      UserID: userId,
      QuestionText: String(questionText || '').slice(0, 500),
      GeneratedSQL: sql != null ? String(sql) : null,
      WasExecuted: Boolean(wasExecuted),
      ResultRowCount: rowCount !== undefined && rowCount !== null ? Number(rowCount) : null,
      AskedAt: new Date().toISOString()
    });
    saveState(st);
    return qid;
  }

  function resolveConversationalGreeting(question, roleName) {
    const raw = String(question || '').trim();
    if (!raw || raw.length > 60) return null;

    const norm = raw
      .toLowerCase()
      .replace(/[!?.~,;:'"()]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!norm) return null;

    const greetingRe = /^(?:hi+|hello+|helo+|halo+|hey+|heya+|hiya+|yo+|sup|howdy|greetings|uy+|oy+|good\s+(?:morning|afternoon|evening|day)|morning|afternoon|evening|magandang\s+(?:umaga|hapon|gabi|araw)|k[au]musta(?:\s+ka)?|musta(?:\s+ka)?|how\s+are\s+you(?:\s+doing)?|whats\s+up|what\s+is\s+up)(?:\s+(?:po|there|bot|ai|assistant|kilobill(?:\s+ai)?|sir|maam|boss|team|everyone|friend|ka|naman))?(?:\s+(?:how\s+are\s+you|k[au]musta(?:\s+ka)?))?(?:\s+(?:po|sir|maam|kilobill(?:\s+ai)?|assistant|ai|bot))?$/i;

    const thanksRe = /^(?:(?:ok(?:ay)?|sige|great|awesome|cool|nice)\s+)?(?:thanks(?:\s+(?:a\s+lot|so\s+much|again))?|thank\s+you(?:\s+(?:so\s+much|very\s+much|again))?|many\s+thanks|ty|tysm|thx|maraming\s+salamat|salamat(?:\s+(?:ng\s+marami|po))?|appreciate\s+it|appreciated)(?:\s+(?:po|sir|maam|kilobill(?:\s+ai)?|assistant|ai|bot))?$/i;

    const farewellRe = /^(?:(?:ok(?:ay)?|sige|thanks|salamat)\s+)?(?:bye+|goodbye|good\s+bye|bye\s+bye|babye|see\s+you(?:\s+later)?|see\s+ya|paalam|take\s+care|ingat)(?:\s+(?:po|sir|maam|kilobill(?:\s+ai)?|assistant|ai|bot))?$/i;

    const ackRe = /^(?:ok(?:ay|ey)?|sige|got\s+it|noted|alright|all\s+good|copy(?:\s+that)?|sure|cool|great|awesome|nice|ay[ou]s)(?:\s+(?:po|sir|maam|kilobill(?:\s+ai)?|assistant|ai|bot))?$/i;

    const tl = isTaglish(raw) || /\b(k[au]musta|musta|magandang|salamat|sige|paalam|ingat|ay[ou]s|po|uy+|oy+)\b/i.test(norm);

    const roleTopics = {
      [ROLES.ADMIN]: {
        en: 'overdue customers, low-stock steel items, POS sales, approved prices, receivables aging, or how to use any module',
        tl: 'overdue customers, low-stock steel items, benta sa POS, weekly price list, receivables aging, o gabay sa paggamit ng modules'
      },
      [ROLES.BILLING]: {
        en: 'weekly pipe prices, unverified warehouse releases, customer balances, orders, or how to issue Sales Invoices',
        tl: 'presyo ng tubo at scrap, unverified warehouse releases, utang ng customer, orders, o paggawa ng Sales Invoice'
      },
      [ROLES.ACCOUNTING]: {
        en: 'overdue receivables, aging buckets, BIR 2307 EWT payments, open billing disputes, or customer balances',
        tl: 'overdue receivables, aging buckets, bayad at BIR 2307 EWT, open disputes, o balanse ng customer'
      },
      [ROLES.WAREHOUSE]: {
        en: 'low-stock steel items, active FIFO batches, pipe availability, or pending orders waiting for release',
        tl: 'low-stock steel items, active FIFO batches, stock ng tubo o scrap, o pending orders na ire-release'
      }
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
          ? timeGreetingTl + ' Ako ang KiloBill AI Assistant para sa ' + roleName + '. Maaari kang magtanong ng live data tungkol sa ' + topics.tl + ' — o pumili sa mga suggested prompts sa itaas.'
          : timeGreetingEn + " I'm the KiloBill AI Assistant for " + roleName + '. Feel free to ask about ' + topics.en + ' — or pick any suggested prompt above to get started.',
        navigationActions: []
      };
    }

    if (thanksRe.test(norm)) {
      return {
        topic: 'thanks',
        answer: tl
          ? 'Walang anuman! Sabihin mo lang kung may iba ka pang kailangan tingnan para sa ' + roleName + ' workspace mo.'
          : "You're welcome! Let me know anytime if you need another live lookup or workflow guide for your " + roleName + ' workspace.',
        navigationActions: []
      };
    }

    if (farewellRe.test(norm)) {
      return {
        topic: 'farewell',
        answer: tl
          ? 'Paalam! Nandito lang ako kung kailangan mo uli ng tulong sa KiloBill.'
          : 'Goodbye! Feel free to ask anytime you need help with KiloBill data or workflows.',
        navigationActions: []
      };
    }

    if (ackRe.test(norm)) {
      return {
        topic: 'ack',
        answer: tl
          ? 'Sige po! Magtanong lang anumang oras o pumili ng suggested prompt sa itaas kung may kailangan ka pang tingnan.'
          : 'Got it! Just type a question or pick a suggested prompt above whenever you need anything else.',
        navigationActions: []
      };
    }

    return null;
  }

  function isNavigationQuestion(question) {
    const q = String(question || '').toLowerCase().trim();
    if (/\b(paano|pano|how\s+to|how\s+do\s+i|how\s+can\s+i|how\s+does|saan|san\s+(?:ko|makikita|po)|where\s+(?:is|are|can|do|to)|nasaan|nasan|navigate|go\s+to|take\s+me\s+to|pumunta|puntahan|buksan|ibukas|guide|steps|hakbang|tutorial|walkthrough|tulong|what\s+can\s+i\s+do|ano\s+(?:ang\s+)?(?:pwede|puwede|kaya)\s+(?:kong|ko)\s+gawin|ano\s+gagawin|paano\s+gamitin|how\s+to\s+use)\b/i.test(q)) {
      return true;
    }
    if (/^\s*(?:help|tulong|menu|modules|guide)\s*[?!.]*\s*$/i.test(q)) return true;
    if (/\bhelp\s+(?:me|with|on)\b/i.test(q)) return true;
    if (/^\s*(?:please\s+)?open\s+(?:the\s+)?(?:dashboard|customers?|customer\s+orders?|orders?|verify(?:\s+releases?)?|releases?|invoicing|issue\s*(?:&|and)\s*print|pos|point\s+of\s+sale|price[\s-]?list|dynamic\s+price|receivables?|aging|disputes?\s*(?:&|and)\s*memos?|inventory|fifo|reports?|executive\s+reports?|users?|user\s+accounts?|audit[\s-]?log)/i.test(q)) {
      return true;
    }
    if (/\bopen\s+(?:the\s+)?[\w\s&-]+(?:screen|page|module|tab|menu)\b/i.test(q)) return true;
    return false;
  }

  function resolveNavigationIntent(question, roleName) {
    if (!isNavigationQuestion(question)) return null;
    const q = String(question || '').toLowerCase();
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
            { screen: 'audit-log', label: 'Open Audit Log' }
          ])
        };
      }
      return {
        topic: 'users',
        answer: tl
          ? 'Ang paggawa ng user account at pag-reset ng password ay pinamamahalaan ng Admin / Management role (ang role mo ay ' + roleName + '). Makipag-ugnayan sa iyong Admin upang i-reset ang password o gumawa ng bagong account.'
          : 'Creating staff accounts and resetting passwords are handled exclusively by Admin / Management (your current role is ' + roleName + '). Please coordinate with your Admin to create accounts or issue a password reset.',
        navigationActions: filterNavActions(roleName, [{ screen: 'dashboard', label: 'Open Dashboard' }])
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
          navigationActions: filterNavActions(roleName, [{ screen: 'audit-log', label: 'Open Audit Log' }])
        };
      }
      return {
        topic: 'audit-log',
        answer: tl
          ? 'Ang Audit Log ay para lamang sa Admin / Management role (ang role mo ay ' + roleName + ').'
          : 'The Audit Log is restricted to Admin / Management (your current role is ' + roleName + ').',
        navigationActions: filterNavActions(roleName, [{ screen: 'dashboard', label: 'Open Dashboard' }])
      };
    }

    // 3. POS Counter Sales Invoice
    if (/\b(pos|point\s+of\s+sale|walk[\s-]?in|counter\s+sale|counter\s+sales\s+invoice|cashier|weighing\s+scale|timbangan)\b/i.test(q)) {
      if (roleName === ROLES.BILLING) {
        return {
          topic: 'pos',
          answer: tl
            ? 'Narito kung paano gumawa ng walk-in Counter Sales Invoice sa Point of Sale:\n1. Buksan ang Point of Sale sa sidebar.\n2. Piliin ang "Walk-In Customer" at ilagay ang Customer Name (para lumabas sa printed Sales Invoice) at optional Salesman / Agent, o pumili ng registered customer.\n3. Magdagdag ng pipes (per Piece) o scrap/bulk steel (per Kg gamit ang USB scale o manual weight).\n4. Piliin ang Payment Method (Cash, GCash/Maya, Bank Transfer, Dated Check, PDC, Credit, o Other) at optional 1% EWT.\n5. I-click ang "Complete Sale" upang awtomatikong mag-deduct sa FIFO stock at i-print ang Counter Sales Invoice (SI-POS-...).'
            : 'Here is how to process a walk-in Counter Sales Invoice in Point of Sale:\n1. Open Point of Sale from the sidebar.\n2. Keep "Walk-In Customer" selected and type the Customer Name for the printed Sales Invoice (plus optional Salesman / Agent), or pick a registered account.\n3. Add pipes (per Piece) or scrap/bulk steel (per Kg via USB scale or manual entry).\n4. Choose the Payment Method (Cash, GCash/Maya, Bank Transfer, Dated Check, PDC, Credit, or Other) and optional 1% EWT.\n5. Complete the sale to automatically deduct FIFO stock and print the Counter Sales Invoice (SI-POS-...).',
          navigationActions: filterNavActions(roleName, [
            { screen: 'pos', label: 'Open Point of Sale' },
            { screen: 'price-list', label: 'Open Price List' }
          ])
        };
      }
      const extraTl = roleName === ROLES.ADMIN
        ? 'Bilang Admin / Management, makikita mo ang lahat ng POS sales sa Reports.'
        : roleName === ROLES.ACCOUNTING
        ? 'Bilang Accounting Staff, makikita mo ang mga Credit POS Sales Invoices sa Receivables.'
        : 'Bilang Warehouse Staff, makikita mo ang stock deductions sa Inventory.';
      const extraEn = roleName === ROLES.ADMIN
        ? 'As Admin / Management, you can review all POS sales inside Reports.'
        : roleName === ROLES.ACCOUNTING
        ? 'As Accounting Staff, Credit POS Sales Invoices appear automatically in Receivables.'
        : 'As Warehouse Staff, POS FIFO stock deductions are tracked in Inventory.';
      return {
        topic: 'pos',
        answer: tl
          ? 'Ang Point of Sale counter ay pinamamahalaan ng Billing Clerk role (ang role mo ay ' + roleName + '). ' + extraTl
          : 'Walk-in Point of Sale counter checkout is handled by the Billing Clerk role (your current role is ' + roleName + '). ' + extraEn,
        navigationActions: filterNavActions(roleName, [
          { screen: 'reports', label: 'Open Reports' },
          { screen: 'receivables', label: 'Open Receivables' },
          { screen: 'inventory', label: 'Open Inventory' }
        ])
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
            { screen: 'receivables', label: 'Open Receivables' }
          ])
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
              { screen: 'invoices', label: 'Open Sales Invoices' }
            ])
          };
        }
        return {
          topic: 'disputes',
          answer: tl
            ? 'Narito kung paano mag-file ng Billing Dispute:\n1. Buksan ang Disputes sa sidebar.\n2. I-click ang "+ File Dispute".\n3. Piliin ang kaukulang Sales Invoice, piliin kung Quantity o Price dispute, at ilagay ang kumpletong dahilan.\n4. Kapag na-submit na, susuriin ito ng Accounting Staff o Admin / Management para sa Credit/Debit Memo approval.'
            : 'Here is how to file a Billing Dispute:\n1. Open Disputes from the sidebar.\n2. Click "+ File Dispute".\n3. Select the Sales Invoice, pick Quantity or Price dispute, and describe the discrepancy.\n4. Once filed, Accounting Staff or Admin / Management will review, resolve, and issue any approved Credit/Debit Memo.',
          navigationActions: filterNavActions(roleName, [{ screen: 'disputes', label: 'Open Disputes' }])
        };
      }
      return {
        topic: 'disputes',
        answer: tl
          ? 'Ang Billing Disputes ay nire-record ng Billing Clerk at inaaprubahan/nire-resolve ng Accounting Staff o Admin / Management. Bilang Warehouse Staff, nakatuon ang iyong access sa Inventory.'
          : 'Billing Disputes are filed by Billing Clerk and resolved (with Credit/Debit Memos) by Accounting Staff or Admin / Management. Your Warehouse Staff role is scoped to Inventory.',
        navigationActions: filterNavActions(roleName, [
          { screen: 'inventory', label: 'Open Inventory' },
          { screen: 'dashboard', label: 'Open Dashboard' }
        ])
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
            { screen: 'customers', label: 'Open Customers' }
          ])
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
            { screen: 'invoices', label: 'Open Sales Invoices' }
          ])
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
            { screen: 'disputes', label: 'Open Disputes' }
          ])
        };
      }
      return {
        topic: 'receivables',
        answer: tl
          ? 'Ang pag-record ng bayad at receivables tracking ay responsibilidad ng Accounting Staff. Ang Warehouse Staff role ay nakatuon lamang sa Inventory.'
          : 'Recording payments and managing receivables is handled by Accounting Staff. Your Warehouse Staff role is scoped to Inventory operations.',
        navigationActions: filterNavActions(roleName, [
          { screen: 'inventory', label: 'Open Inventory' },
          { screen: 'dashboard', label: 'Open Dashboard' }
        ])
      };
    }

    // 6. Reports
    if (/\b(executive\s+report|daily\s+sales\s+report|inventory\s+summary|reports?\s+(?:screen|page|module)|export\s+(?:sales|inventory)|ulat|report)\b/i.test(q)) {
      if (roleName === ROLES.ADMIN) {
        return {
          topic: 'reports',
          answer: tl
            ? 'Narito kung paano gumawa at mag-export ng Reports:\n1. Buksan ang Reports sa sidebar.\n2. Piliin ang "Daily Sales Report" (pinagsamang Order Invoices at POS Sales) o "Inventory Summary & Reorder Report".\n3. Pumili ng date range (30d / 90d / 180d o custom From–To) at i-click ang "Generate Report".\n4. I-click ang "Export CSV" o "Print Report" para sa kopya ng management.'
            : 'Here is how to generate and export Reports:\n1. Open Reports from the sidebar.\n2. Choose between "Daily Sales Report" (combined Order Invoices + POS Counter Sales) or "Inventory Summary & Reorder Report".\n3. Set your date range (30d / 90d / 180d or custom dates) and click "Generate Report".\n4. Click "Export CSV" or "Print Report" for management copies.',
          navigationActions: filterNavActions(roleName, [{ screen: 'reports', label: 'Open Reports' }])
        };
      }
      const extraTl = roleName === ROLES.ACCOUNTING
        ? 'Maaari kang mag-export ng Receivables Aging at Customer SOA sa Receivables.'
        : roleName === ROLES.BILLING
        ? 'Maaari mong tingnan ang iyong invoices at POS sales sa Sales Invoices at Point of Sale.'
        : 'Maaari mong tingnan ang live stock levels at FIFO batches sa Inventory.';
      const extraEn = roleName === ROLES.ACCOUNTING
        ? 'You can export Receivables Aging and print Customer SOAs from Receivables.'
        : roleName === ROLES.BILLING
        ? 'You can review your issued invoices and POS transactions from Sales Invoices and Point of Sale.'
        : 'You can inspect live stock levels and FIFO batches directly inside Inventory.';
      return {
        topic: 'reports',
        answer: tl
          ? 'Ang Reports ay para lamang sa Admin / Management (ang role mo ay ' + roleName + '). ' + extraTl
          : 'Reports are restricted to Admin / Management (your current role is ' + roleName + '). ' + extraEn,
        navigationActions: filterNavActions(roleName, [
          { screen: 'receivables', label: 'Open Receivables' },
          { screen: 'invoices', label: 'Open Sales Invoices' },
          { screen: 'inventory', label: 'Open Inventory' }
        ])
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
            { screen: 'invoices', label: 'Open Sales Invoices' }
          ])
        };
      }
      return {
        topic: 'verify-quantity',
        answer: tl
          ? 'Ang pag-verify ng Delivery Receipt (DR) quantities at weight mismatches ay ginagawa ng Billing Clerk sa Verify Releases. ' + (roleName === ROLES.WAREHOUSE ? 'Bilang Warehouse Staff, ikaw ang nagsu-submit ng Warehouse Release sa Inventory.' : 'Makikita ng Admin / Management ang stock movements sa Inventory.')
          : 'Verifying Delivery Receipt quantities and clearing mismatch flags is handled by the Billing Clerk in Verify Releases. ' + (roleName === ROLES.WAREHOUSE ? 'As Warehouse Staff, you submit the physical release quantities and DR number inside Inventory.' : 'You can track related stock releases or invoices from your role screens below.'),
        navigationActions: filterNavActions(roleName, [
          { screen: 'inventory', label: 'Open Inventory' },
          { screen: 'reports', label: 'Open Reports' },
          { screen: 'receivables', label: 'Open Receivables' }
        ])
      };
    }

    // 8. Inventory
    if (asksSubmitRelease || /\b(inventory|imbentaryo|stock[\s-]?in|fifo|batch|batches|add\s+(?:steel\s+)?item|new\s+item|bagong\s+item|adjust\s+stock|stock\s+adjustment|receive\s+stock|produce\s+stock|reorder|low\s+stock)\b/i.test(q)) {
      if (roleName === ROLES.WAREHOUSE || roleName === ROLES.ADMIN) {
        if (asksSubmitRelease) {
          return {
            topic: 'inventory',
            answer: tl
              ? 'Narito kung paano mag-submit ng Warehouse Release (partial o full delivery):\n1. Buksan ang Inventory sa sidebar.\n2. Pumunta sa tab na "Warehouse Releases" (Pending Orders).\n3. Piliin ang pending Customer Order at i-click ang "Submit Release".\n4. Ilagay ang Delivery Receipt No. (DR No.) at ang aktwal na ni-release na dami (pcs o kg) — suportado ang partial delivery.\n5. I-submit upang awtomatikong mag-deduct ang stock gamit ang FIFO (oldest batch first) at maipasa sa Billing Clerk para sa verification.'
              : 'Here is how to submit a Warehouse Release (full or partial delivery):\n1. Open Inventory from the sidebar.\n2. Switch to the "Warehouse Releases" tab showing pending Customer Orders.\n3. Click "Submit Release" on the order, enter the Delivery Receipt No. (DR No.), and enter the released quantity (pcs or kg — partial deliveries are supported).\n4. Submit to deduct FIFO batches automatically (oldest first) and notify the Billing Clerk for verification.',
            navigationActions: filterNavActions(roleName, [{ screen: 'inventory', label: 'Open Inventory' }])
          };
        }
        return {
          topic: 'inventory',
          answer: tl
            ? 'Narito kung paano pamahalaan ang Inventory at FIFO Batches:\n1. Buksan ang Inventory sa sidebar.\n2. Sa Catalog tab, i-click ang "+ Add Steel Item" para magdagdag ng bagong tubo (Piece) o scrap (Kg).\n3. I-click ang "Stock-In" para mag-record ng bagong Received o Produced FIFO batch.\n4. Gamitin ang "Warehouse Releases" tab para mag-release ng orders, o "Stock Adjustment" (may required reason) para sa physical count reconciliation.'
            : 'Here is how to manage Inventory Batches:\n1. Open Inventory from the sidebar.\n2. Use "+ Add Steel Item" to add a new Piece-based pipe or Kg-based scrap item.\n3. Click "Stock-In" to record new Received or Produced FIFO stock batches.\n4. Use the "Warehouse Releases" tab to fulfill customer orders, or "Stock Adjustment" (with a mandatory reason) for cycle-count adjustments.',
          navigationActions: filterNavActions(roleName, [
            { screen: 'inventory', label: 'Open Inventory' },
            { screen: 'reports', label: 'Open Reports' }
          ])
        };
      }
      return {
        topic: 'inventory',
        answer: tl
          ? 'Ang pamamahala ng Inventory, FIFO batches, at pag-submit ng Warehouse Release ay gawain ng Warehouse Staff at Admin / Management (ang role mo ay ' + roleName + '). ' + (roleName === ROLES.BILLING ? 'Bilang Billing Clerk, maaari mong i-verify ang mga submitted DR sa Verify Releases at tingnan ang live stock at presyo sa Price List.' : 'Bilang Accounting Staff, ang iyong access ay nakatuon sa Receivables at Disputes.')
          : 'Managing steel inventory, FIFO batches, and submitting Warehouse Releases are handled by Warehouse Staff and Admin / Management (your current role is ' + roleName + '). ' + (roleName === ROLES.BILLING ? 'As Billing Clerk, you can verify submitted releases in Verify Releases and check current stock and pricing in Price List.' : 'As Accounting Staff, your workspace is focused on Receivables and Disputes.'),
        navigationActions: filterNavActions(roleName, [
          { screen: 'verify-quantity', label: 'Open Verify Releases' },
          { screen: 'price-list', label: 'Open Price List' },
          { screen: 'receivables', label: 'Open Receivables' }
        ])
      };
    }

    // 9. Price List
    if (/\b(price[\s-]?list|weekly\s+price|update\s+.*price|add\s+.*price|approve\s+.*price|price\s+override|override\s+.*price|presyo|price\s+history|price\s+trend)\b/i.test(q)) {
      if (roleName === ROLES.ADMIN) {
        return {
          topic: 'price-list',
          answer: tl
            ? 'Narito kung paano mag-update ng Weekly Price List at mag-override ng order price:\n1. Buksan ang Price List sa sidebar.\n2. I-click ang "+ Add Approved Price" (o "Update Price" sa tabi ng item), ilagay ang bagong 12% VAT-inclusive Unit Price at Effective Date, at i-save.\n3. I-click ang "History / Trend" upang makita ang weekly price movement ng produkto.\n4. Para sa Order Price Override (bago ma-invoice ang order), pumunta sa "Order Price Overrides" tab at piliin ang aprubadong presyo.'
            : 'Here is how to update the Weekly Price List and apply Order Price Overrides:\n1. Open Price List from the sidebar.\n2. Click "+ Add Approved Price" (or "Update Price" on a product), enter the new 12% VAT-inclusive Unit Price and Effective Date, and save.\n3. Click "History / Trend" on any item to inspect historical weekly pricing.\n4. To override a line price on an uninvoiced order, switch to the "Order Price Overrides" tab and apply an approved rate.',
          navigationActions: filterNavActions(roleName, [{ screen: 'price-list', label: 'Open Price List' }])
        };
      }
      if (roleName === ROLES.BILLING) {
        const asksEditPrice = /\b(update|add|change|edit|approve|override|baguhin|magdagdag)\b/i.test(q);
        return {
          topic: 'price-list',
          answer: asksEditPrice
            ? (tl
              ? 'Ang pag-approve ng bagong weekly price at Order Price Override ay pinamamahalaan ng Admin / Management.\n\nBilang Billing Clerk, maaari mong tingnan ang lahat ng kasalukuyang aprubadong 12% VAT-inclusive unit prices at price history trends sa Price List, at maglagay ng negotiated discount % sa Customer Orders.'
              : 'Approving new weekly prices and applying Order Price Overrides are handled by Admin / Management.\n\nAs a Billing Clerk, you can view all active 12% VAT-inclusive unit prices and price trends in Price List, and apply negotiated line discounts when creating Customer Orders.')
            : (tl
              ? 'Makikita ang lahat ng kasalukuyang aprubadong weekly 12% VAT-inclusive unit prices (per Piece at per Kg) sa Price List:\n1. Buksan ang Price List sa sidebar.\n2. Mag-search ayon sa Item Code, pangalan ng tubo/scrap, o category.\n3. I-click ang "History / Trend" sa anumang produkto para makita ang nakaraang presyo.'
              : 'You can view all active weekly 12% VAT-inclusive unit prices (per Piece and per Kg) in Price List:\n1. Open Price List from the sidebar.\n2. Filter by category or search by item code, pipe size, or schedule.\n3. Click "History / Trend" on any item to view previous weekly rates.'),
          navigationActions: filterNavActions(roleName, [
            { screen: 'price-list', label: 'Open Price List' },
            { screen: 'orders', label: 'Open Orders' }
          ])
        };
      }
      return {
        topic: 'price-list',
        answer: tl
          ? 'Ang Price List ay pinamamahalaan ng Admin / Management at makikita ng Billing Clerk (ang role mo ay ' + roleName + ').'
          : 'The Price List is managed by Admin / Management and viewable by Billing Clerk (your current role is ' + roleName + ').',
        navigationActions: filterNavActions(roleName, [
          { screen: 'dashboard', label: 'Open Dashboard' },
          { screen: 'inventory', label: 'Open Inventory' },
          { screen: 'receivables', label: 'Open Receivables' }
        ])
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
            { screen: 'verify-quantity', label: 'Open Verify Releases' }
          ])
        };
      }
      const extraTl = roleName === ROLES.ACCOUNTING
        ? 'Bilang Accounting Staff, maaari mong tingnan ang mga issued Sales Invoices at mag-record ng bayad sa Receivables.'
        : roleName === ROLES.ADMIN
        ? 'Bilang Admin / Management, makikita mo ang buong sales ledger sa Reports.'
        : 'Bilang Warehouse Staff, mag-submit muna ng Warehouse Release sa Inventory upang ma-invoice ito ng Billing Clerk.';
      const extraEn = roleName === ROLES.ACCOUNTING
        ? 'As Accounting Staff, you can inspect issued Sales Invoices and record payments in Receivables.'
        : roleName === ROLES.ADMIN
        ? 'As Admin / Management, you can review all issued Sales Invoices inside Reports.'
        : 'As Warehouse Staff, submit Warehouse Releases in Inventory so Billing Clerk can verify and invoice them.';
      return {
        topic: 'invoices',
        answer: tl
          ? 'Ang paggawa at pag-print ng Sales Invoice ay gawain ng Billing Clerk (ang role mo ay ' + roleName + '). ' + extraTl
          : 'Issuing and printing Sales Invoices is handled by the Billing Clerk role (your current role is ' + roleName + '). ' + extraEn,
        navigationActions: filterNavActions(roleName, [
          { screen: 'receivables', label: 'Open Receivables' },
          { screen: 'reports', label: 'Open Reports' },
          { screen: 'inventory', label: 'Open Inventory' }
        ])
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
            { screen: 'customers', label: 'Open Customers' }
          ])
        };
      }
      const extraTl = roleName === ROLES.WAREHOUSE
        ? 'Bilang Warehouse Staff, makikita at ma-re-release mo ang mga pending orders sa Inventory (Warehouse Releases tab).'
        : roleName === ROLES.ADMIN
        ? 'Bilang Admin / Management, maaari kang mag-apply ng Order Price Override sa Price List.'
        : 'Bilang Accounting Staff, susubaybayan mo ang mga na-invoice na order sa Receivables.';
      const extraEn = roleName === ROLES.WAREHOUSE
        ? 'As Warehouse Staff, you fulfill pending orders from the Warehouse Releases tab inside Inventory.'
        : roleName === ROLES.ADMIN
        ? 'As Admin / Management, you can override uninvoiced order item prices inside Price List.'
        : 'As Accounting Staff, you track invoiced orders inside Receivables.';
      return {
        topic: 'orders',
        answer: tl
          ? 'Ang paggawa ng Customer Orders ay pinamamahalaan ng Billing Clerk (ang role mo ay ' + roleName + '). ' + extraTl
          : 'Creating and managing Customer Orders is handled by Billing Clerk (your current role is ' + roleName + '). ' + extraEn,
        navigationActions: filterNavActions(roleName, [
          { screen: 'inventory', label: 'Open Inventory' },
          { screen: 'price-list', label: 'Open Price List' },
          { screen: 'receivables', label: 'Open Receivables' }
        ])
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
            { screen: 'receivables', label: 'Open Receivables' }
          ])
        };
      }
      return {
        topic: 'customers',
        answer: tl
          ? 'Ang Customers Directory ay pinamamahalaan ng Billing Clerk at Accounting Staff (ang role mo ay ' + roleName + ').'
          : 'The Customers Directory is managed by Billing Clerk and Accounting Staff (your current role is ' + roleName + ').',
        navigationActions: filterNavActions(roleName, [
          { screen: 'reports', label: 'Open Reports' },
          { screen: 'inventory', label: 'Open Inventory' },
          { screen: 'dashboard', label: 'Open Dashboard' }
        ])
      };
    }

    // 13. Dashboard / Overview
    if (/\b(dashboard|home|main\s+screen|kpi|overview|notification|notifications|alerts?)\b/i.test(q)) {
      return {
        topic: 'dashboard',
        answer: tl
          ? 'Buksan ang Dashboard sa itaas ng sidebar para makita ang live KPIs, charts, low-stock / mismatch / overdue alerts, at quick actions para sa iyong role.'
          : 'Open Dashboard at the top of the sidebar to monitor live KPIs, charts, operational alerts (low stock, weight mismatches, overdue receivables), and role quick actions.',
        navigationActions: filterNavActions(roleName, [{ screen: 'dashboard', label: 'Open Dashboard' }])
      };
    }

    // 14. General Role Help
    const roleCapabilities = {
      [ROLES.BILLING]: {
        tl: 'Narito ang mga pangunahing gawain mo bilang Billing Clerk sa KiloBill:\n• Customer Orders — Gumawa ng bagong order (may Delivery Address, Salesman, at Discount %).\n• Verify Releases — I-reconcile ang Warehouse Reported qty laban sa Delivery Receipt (DR).\n• Sales Invoices — Mag-issue at mag-print ng 12% VAT-Inclusive BIR Sales Invoice (may 1% EWT at 4-signature block).\n• Point of Sale — Magproseso ng walk-in Counter Sales Invoice (SI-POS-...) para sa pipes at scrap.\n• Price List & Customers — Tingnan ang weekly approved prices at pamahalaan ang customer directory.\n• Disputes & Receivables — Mag-file ng dispute at tingnan (read-only) ang customer aging/SOA.\n\nMaaari ka ring magtanong ng live data dito tulad ng: "Magkano ang 2 inch GI pipe?", "Magkano utang ng NorthLuzon?", o "INV-2026-0006".',
        en: 'Here is what you can do as Billing Clerk in KiloBill:\n• Customer Orders — Create orders with optional Delivery Address, Salesman / Agent, and line Discount %.\n• Verify Releases — Reconcile Warehouse Reported quantities against Delivery Receipts (DR).\n• Sales Invoices — Generate and print 12% VAT-Inclusive BIR Sales Invoices per DR with optional 1% EWT.\n• Point of Sale — Process walk-in Counter Sales Invoices (SI-POS-...) for pipes and scrap.\n• Price List & Customers — Check weekly approved prices and manage customer accounts.\n• Disputes & Receivables — File billing disputes and view (read-only) customer balances/SOA.\n\nYou can also query live data here, e.g. "Price of Sch 20 fence tube", "Magkano utang ng NorthLuzon?", or "ORD-2026-0006".'
      },
      [ROLES.ACCOUNTING]: {
        tl: 'Narito ang mga pangunahing gawain mo bilang Accounting Staff sa KiloBill:\n• Receivables — Mag-record ng bayad (Cash, Dated Check, PDC, Bank Transfer, GCash/Maya, Other) at BIR Form 2307 EWT, tingnan ang Aging buckets, at mag-print ng Customer SOA.\n• Disputes — I-resolve ang billing disputes at mag-issue ng Credit o Debit Memos.\n• Customers — Pamahalaan ang customer directory, credit terms, at VAT-exempt flags.\n\nMaaari ka ring magtanong ng live data dito tulad ng: "Sino pa ang may utang na lampas 30 days?", "Magkano utang ng NorthLuzon?", o "Show open billing disputes".',
        en: 'Here is what you can do as Accounting Staff in KiloBill:\n• Receivables — Record customer payments across all 6 methods + BIR Form 2307 EWT, monitor Aging buckets, and print Customer SOAs.\n• Disputes — Resolve billing disputes and approve/issue Credit or Debit Memos.\n• Customers — Manage customer accounts, credit terms, and VAT-exempt status.\n\nYou can also run live queries here, e.g. "Show receivables aging breakdown by bucket", "Invoices for DPWH", or "INV-2026-0006".'
      },
      [ROLES.WAREHOUSE]: {
        tl: 'Narito ang mga pangunahing gawain mo bilang Warehouse Staff sa KiloBill:\n• Inventory — Magdagdag ng steel items (Piece / Kg), mag-record ng Stock-In FIFO batches, mag-submit ng Warehouse Releases (full o partial DR), at mag-log ng stock adjustments.\n• Dashboard — Bantayan ang low-stock reorder alerts at pending orders.\n\nMaaari ka ring magtanong ng live stock data dito tulad ng: "Which steel items are low on stock?", "May stock pa ba ng 4 inch black iron?", o "Show active FIFO stock batches".',
        en: 'Here is what you can do as Warehouse Staff in KiloBill:\n• Inventory — Manage steel items (Piece / Kg), record Stock-In FIFO batches, submit Warehouse Releases (full or partial DRs), and log stock adjustments.\n• Dashboard — Track low-stock reorder alerts and pending orders waiting for release.\n\nYou can also query live inventory here, e.g. "Which steel items are low on stock?", "May stock pa ba ng scrap?", or "Show pending orders waiting for release".'
      },
      [ROLES.ADMIN]: {
        tl: 'Narito ang mga pangunahing gawain mo bilang Admin / Management sa KiloBill:\n• Price List — Mag-approve ng weekly 12% VAT-inclusive unit prices at mag-apply ng Order Price Overrides.\n• Reports — Suriin at i-export ang Daily Sales Report at Inventory Summary.\n• Inventory — Pamahalaan ang catalog, stock batches, at adjustments.\n• Disputes — I-resolve ang disputes at mag-issue ng Credit / Debit Memos.\n• User Accounts & Audit Log — Gumawa ng staff accounts, mag-reset ng password, at suriin ang immutable Audit Log.\n\nMaaari ka ring magtanong ng kahit anong live analytics tulad ng: "Magkano ang 2 inch GI pipe?", "Show top overdue customers", o "Magkano ang benta sa POS?".',
        en: 'Here is what you can do as Admin / Management in KiloBill:\n• Price List — Approve weekly 12% VAT-inclusive unit prices and apply Order Price Overrides.\n• Reports — Generate and export Daily Sales Reports and Inventory Summaries.\n• Inventory — Oversee the Mayer Steel catalog, FIFO stock batches, and adjustments.\n• Disputes — Resolve disputes and approve Credit or Debit Memos.\n• User Accounts & Audit Log — Manage staff accounts, reset passwords, and inspect the Audit Log.\n\nYou can also run live analytics here, e.g. "Price of Sch 20 fence tube", "Show top overdue customers", or "INV-2026-0006".'
      }
    };
    const cap = roleCapabilities[roleName] || roleCapabilities[ROLES.ADMIN];
    return {
      topic: 'role_help',
      answer: tl ? cap.tl : cap.en,
      navigationActions: getDefaultNavActionsForRole(roleName)
    };
  }

  /* ---------- Virtual AI View Builders (In-Memory Parity with vw_AI_*) ---------- */
  function buildAiOrdersRows(st) {
    return st.CustomerOrder.map((o) => {
      const c = st.Customer.find((x) => x.CustomerID === o.CustomerID) || {};
      const oItems = st.OrderItem.filter((oi) => oi.OrderID === o.OrderID);
      const rels = st.WarehouseRelease.filter((w) => w.OrderID === o.OrderID);
      const relItems = st.ReleaseItem.filter((ri) => rels.some((w) => w.ReleaseID === ri.ReleaseID));
      const invs = st.Invoice.filter((i) => i.OrderID === o.OrderID).sort((a, b) => a.InvoiceID - b.InvoiceID);
      const estGross = round2(oItems.reduce((sum, oi) => {
        const p = st.PriceList.find((x) => x.PriceID === oi.PriceID);
        const net = round2(Number(p ? p.UnitPrice : 0) * (1 - Number(oi.DiscountPct || 0) / 100));
        return sum + round2(Number(oi.OrderedQty || 0) * net);
      }, 0));
      return {
        OrderID: o.OrderID,
        OrderNo: o.OrderNo,
        OrderDate: toIsoDate(o.OrderDate),
        CustomerID: o.CustomerID,
        CustomerCode: c.CustomerCode || '',
        CustomerName: c.CustomerName || '',
        FulfillmentType: o.FulfillmentType,
        OrderStatus: o.Status,
        DeliveryAddress: o.DeliveryAddress || null,
        SalesmanName: o.SalesmanName || null,
        LineCount: oItems.length,
        TotalOrderedQty: round3(oItems.reduce((s, x) => s + Number(x.OrderedQty || 0), 0)),
        AvgDiscountPct: oItems.length ? round2(oItems.reduce((s, x) => s + Number(x.DiscountPct || 0), 0) / oItems.length) : 0,
        EstimatedSubtotal: estGross,
        ReleaseCount: rels.length,
        TotalReportedQty: round3(relItems.reduce((s, x) => s + Number(x.ReportedKg || 0), 0)),
        TotalDeliveryReceiptQty: round3(relItems.reduce((s, x) => s + Number(x.DeliveryReceiptKg || 0), 0)),
        TotalVerifiedQty: round3(relItems.reduce((s, x) => s + Number(x.VerifiedKg || 0), 0)),
        FlaggedMismatchCount: relItems.filter((x) => x.IsFlagged).length,
        InvoiceCount: invs.length,
        InvoiceNo: invs.length ? invs.map((i) => i.InvoiceNo).join(', ') : null
      };
    });
  }

  function buildAiSalesRows(st) {
    return st.Sale.map((s) => {
      const c = s.CustomerID ? st.Customer.find((x) => x.CustomerID === s.CustomerID) : null;
      const items = st.SaleItem.filter((si) => si.SaleID === s.SaleID);
      const inv = st.Invoice.find((i) => i.SaleID === s.SaleID);
      const dispName = c ? c.CustomerName : (s.WalkInCustomerName || 'Walk-In Customer');
      return {
        SaleID: s.SaleID,
        ReceiptNo: s.ReceiptNo,
        SaleDate: toIsoDate(s.SaleDate),
        CustomerCode: c ? c.CustomerCode : 'WALK-IN',
        CustomerName: dispName,
        WalkInCustomerName: s.WalkInCustomerName || null,
        CustomerDisplayName: dispName,
        SalesmanName: s.SalesmanName || null,
        PaymentMethod: s.PaymentMethod,
        PaymentReference: s.PaymentReference || null,
        LineCount: items.length,
        TotalQty: round3(items.reduce((sum, x) => sum + Number(x.WeightKg || 0), 0)),
        Subtotal: Number(s.Subtotal),
        VATRate: Number(s.VATRate),
        VATAmount: Number(s.VATAmount),
        WithholdingTax: Number(s.WithholdingTax || 0),
        TotalAmount: Number(s.TotalAmount),
        LinkedInvoiceNo: inv ? inv.InvoiceNo : null
      };
    });
  }

  function buildAiInventoryRows(st, useWarehouseView) {
    const today = todayIso();
    const pendingOrderIds = new Set(st.CustomerOrder.filter((o) => o.Status === 'Pending').map((o) => o.OrderID));
    return st.SteelItem.filter((s) => s.IsActive).map((s) => {
      const cat = st.ItemCategory.find((c) => c.CategoryID === s.CategoryID) || {};
      const activeB = st.StockBatch.filter((x) => x.ItemID === s.ItemID && Number(x.RemainingKg) > 0)
        .sort((a, b) => String(a.DateRecorded).localeCompare(String(b.DateRecorded)) || a.BatchID - b.BatchID);
      const isLow = Number(s.StockQty) <= Number(s.ReorderLevel);
      const status = isLow ? 'Low Stock' : 'In Stock';
      if (useWarehouseView) {
        const pendQty = round3(st.OrderItem.filter((oi) => oi.ItemID === s.ItemID && pendingOrderIds.has(oi.OrderID)).reduce((sum, oi) => sum + Number(oi.OrderedQty || 0), 0));
        return {
          ItemID: s.ItemID, ItemCode: s.ItemCode, ItemName: s.ItemName, CategoryName: cat.CategoryName || '',
          BillingUnit: s.BillingUnit, NominalSize: s.NominalSize || null, ScheduleGauge: s.ScheduleGauge || null,
          EndType: s.EndType || null, LengthM: s.LengthM || null, StandardWeightKg: s.StandardWeightKg || null,
          StockQty: Number(s.StockQty), ReorderLevel: Number(s.ReorderLevel), IsLowStock: isLow,
          StockStatus: status, ActiveBatchCount: activeB.length,
          OldestActiveBatchNo: activeB[0] ? activeB[0].BatchNo : null, PendingOrderQty: pendQty
        };
      }
      const pr = getActivePriceForDate(st, s.ItemID, today);
      const rate = pr ? Number(pr.UnitPrice) : 0;
      return {
        ItemID: s.ItemID, ItemCode: s.ItemCode, ItemName: s.ItemName, CategoryName: cat.CategoryName || '',
        BillingUnit: s.BillingUnit, NominalSize: s.NominalSize || null, ScheduleGauge: s.ScheduleGauge || null,
        EndType: s.EndType || null, StockQty: Number(s.StockQty), ReorderLevel: Number(s.ReorderLevel),
        IsLowStock: isLow, StockStatus: status, ActiveBatchCount: activeB.length,
        CurrentUnitPrice: rate, EstimatedStockValue: round2(Number(s.StockQty) * rate)
      };
    });
  }

  function extractAiCustomerSearchTerm(question) {
    const custCodeMatch = question.match(/\b(CUST-\d{3,6})\b/i);
    if (custCodeMatch) return { term: custCodeMatch[1].toUpperCase(), isCode: true };

    const knownPatterns = [
      { re: /\bnorth\s*luzon\b/i, term: 'NorthLuzon' },
      { re: /\bdpwh\b|\bbulacan\s+flood\b/i, term: 'DPWH' },
      { re: /\b(?:quezon\s+city\s+prime|qc\s+prime|prime\s+contractors?)\b/i, term: 'Quezon City Prime' },
      { re: /\b(?:sta\.?\s*maria|santa\s+maria)\b/i, term: 'Sta. Maria' },
      { re: /\bcaloocan\b/i, term: 'Caloocan' },
      { re: /\bvalenzuela\s+metro\b/i, term: 'Valenzuela Metro' },
      { re: /\b(?:mateo\s+c?\.?\s*soriano|soriano)\b/i, term: 'Soriano' },
      { re: /\b(?:marco\s+villanueva|villanueva)\b/i, term: 'Marco Villanueva', isWalkIn: true }
    ];
    for (const kp of knownPatterns) {
      if (kp.re.test(question)) return { term: kp.term, isWalkIn: Boolean(kp.isWalkIn) };
    }

    const dynMatch = question.match(/\b(?:utang|balance|balanse|invoices?|billing|bayad|payments?|orders?|sales|soa|account|receivables?)\s+(?:ng|ni|for|of|from|kay|para\s+sa)\s+([a-z0-9][a-z0-9 .&-]{2,42})/i);
    if (dynMatch) {
      let candidate = dynMatch[1]
        .replace(/\b(ngayon|today|ba|po|please|overdue|unpaid|paid|open|pending|lampas|over|more|than|this|last|month|week|year)\b.*$/i, '')
        .trim();
      candidate = sanitizeAiSearchTerm(candidate);
      const ignoreGeneric = /^(all|mga|the|our|my|customer|customers|client|clients|kliyente|pipes?|tubes?|tubo|steel|bakal|scrap|pos|ewt|bir|vat|2307|bucket|buckets|today|yesterday|week|month|year|government|gov|peza|vat[\s-]?exempt|stock|inventory|warehouse|release|releases|order|orders|invoice|invoices|payment|payments|dispute|disputes|salesman|agent|carlo|carlo\s+dela\s+cruz|carlo\s+m\.?\s+dela\s+cruz|jennylyn|jennylyn\s+bautista|jennylyn\s+r\.?\s+bautista)$/i;
      if (candidate.length >= 3 && !ignoreGeneric.test(candidate)) {
        return { term: candidate };
      }
    }
    return null;
  }

  function handleAIQuery(st, user, question, opts) {
    const q = String(question || '').trim();
    if (!q) return resp(400, { error: 'Please enter a question in English, Filipino, or Taglish.' });
    const ql = q.toLowerCase();
    const tl = isTaglish(q);
    const role = user.roleName;
    const skipLog = Boolean(opts && opts.skipLog);
    const fromHistory = Boolean(opts && opts.fromHistory);
    const historyRecord = (opts && opts.historyRecord) || null;

    const offlineAiMeta = {
      engine: fromHistory ? 'history' : 'offline',
      provider: null,
      model: null,
      liveAiConfigured: false,
      tokensUsed: 0,
      cached: false,
      sessionTokensUsed: 0,
      sessionGroqCalls: 0,
      ...(fromHistory
        ? {
          fromHistory: true,
          question: q,
          askedAt: historyRecord ? historyRecord.AskedAt : new Date().toISOString()
        }
        : {})
    };

    const respondBlocked = (msg) => {
      const queryId = skipLog
        ? (historyRecord ? historyRecord.QueryID : null)
        : logAIQuery(st, user.userId, q, null, false, null);
      return resp(200, {
        queryId,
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
        ...offlineAiMeta
      });
    };

    const respondGreeting = (answer) => {
      const queryId = skipLog
        ? (historyRecord ? historyRecord.QueryID : null)
        : logAIQuery(st, user.userId, q, null, true, 0);
      return resp(200, {
        queryId,
        blocked: false,
        executed: true,
        wasExecuted: true,
        responseType: 'greeting',
        answer,
        summary: answer,
        navigationActions: [],
        sql: null,
        generatedSql: null,
        columns: [],
        rows: [],
        rowCount: 0,
        linkTarget: { type: null, idField: null },
        ...offlineAiMeta
      });
    };

    const respondNav = (topic, answer, navActions) => {
      const navTag = '-- NAVIGATION_GUIDE: ' + topic;
      const queryId = skipLog
        ? (historyRecord ? historyRecord.QueryID : null)
        : logAIQuery(st, user.userId, q, navTag, true, 0);
      return resp(200, {
        queryId,
        blocked: false,
        executed: true,
        wasExecuted: true,
        responseType: 'navigation',
        answer,
        summary: answer,
        navigationActions: navActions || [],
        sql: null,
        generatedSql: navTag,
        columns: [],
        rows: [],
        rowCount: 0,
        linkTarget: { type: null, idField: null },
        ...offlineAiMeta
      });
    };

    const respondData = (sql, rows, summary, linkTarget, navActions) => {
      const limited = rows.slice(0, 50);
      const queryId = skipLog
        ? (historyRecord ? historyRecord.QueryID : null)
        : logAIQuery(st, user.userId, q, sql, true, limited.length);
      const columns = limited.length ? Object.keys(limited[0]) : [];
      return resp(200, {
        queryId,
        blocked: false,
        executed: true,
        wasExecuted: true,
        responseType: 'data',
        answer: summary,
        summary,
        navigationActions: navActions || [],
        sql,
        generatedSql: sql,
        columns,
        rows: limited,
        rowCount: limited.length,
        linkTarget: linkTarget || { type: null, idField: null },
        ...offlineAiMeta
      });
    };

    // Step 1: Immediate SQLi / write-attempt / base-table probe guardrail
    if (AI_MALICIOUS_REGEX.test(q)) {
      return respondBlocked(
        'Security Guardrail Blocked: The KiloBill AI Assistant runs strictly read-only SELECT queries via kilobill_ai_readonly on role-authorized views. Write, delete, schema, or credential access requests are denied and logged.'
      );
    }

    // Step 1.5: Pure Conversational Greetings / Pleasantries / Thanks (0 tokens, NO Open Dashboard button)
    const greetingResult = resolveConversationalGreeting(q, role);
    if (greetingResult) {
      return respondGreeting(greetingResult.answer);
    }

    // Step 2: Direct Reference Number Lookup (INV-, ORD-, SI-POS-, DR-, B-)
    const invMatch = q.match(/\b(INV-\d{4}-\d{3,6})\b/i);
    if (invMatch) {
      const ref = invMatch[1].toUpperCase();
      if (!aiHasView(role, 'vw_AI_Invoices')) {
        return respondBlocked(tl
          ? 'Paumanhin, hindi pinapayagan ang role mo (' + role + ') na tingnan ang Sales Invoice ' + ref + '.'
          : 'Access restricted: Your ' + role + ' role cannot query Sales Invoice ' + ref + '.');
      }
      const rows = getAllInvoiceBalances(st)
        .filter((b) => String(b.InvoiceNo || '').toUpperCase() === ref)
        .map((b) => ({
          InvoiceID: b.InvoiceID, InvoiceNo: b.InvoiceNo, DeliveryReceiptNo: b.DeliveryReceiptNo || null,
          CustomerCode: b.CustomerCode, CustomerName: b.CustomerName,
          DeliveryAddress: b.DeliveryAddress || null, SalesmanName: b.SalesmanName || null,
          DRDate: b.DRDate ? toIsoDate(b.DRDate) : null, InvoiceDate: toIsoDate(b.InvoiceDate), DueDate: toIsoDate(b.DueDate),
          Subtotal: Number(b.Subtotal), VATRate: Number(b.VATRate), VATAmount: Number(b.VATAmount),
          TotalAmount: Number(b.TotalAmount), InvoiceWithholdingTax: b.InvoiceWithholdingTax,
          PaidTotal: b.PaidTotal, WithholdingTotal: b.WithholdingTotal, CreditMemoTotal: b.CreditMemoTotal,
          DebitMemoTotal: b.DebitMemoTotal, RemainingBalance: b.RemainingBalance,
          DaysOverdue: b.DaysOverdue, PaymentStatus: b.PaymentStatus
        }));
      const sql = "SELECT TOP (10) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerCode, CustomerName, DeliveryAddress, SalesmanName, DRDate, InvoiceDate, DueDate, Subtotal, VATRate, VATAmount, TotalAmount, InvoiceWithholdingTax, PaidTotal, WithholdingTotal, CreditMemoTotal, DebitMemoTotal, RemainingBalance, DaysOverdue, PaymentStatus FROM dbo.vw_AI_Invoices WHERE InvoiceNo = N'" + ref + "'";
      const r = rows[0];
      const summary = !rows.length
        ? (tl ? 'Walang nahanap na Sales Invoice na ' + ref + '.' : 'No Sales Invoice found matching ' + ref + '.')
        : (tl
          ? 'Sales Invoice ' + r.InvoiceNo + ' (' + r.CustomerName + '): Total ' + fmtPhp(r.TotalAmount) + ', Natitirang Balanse ' + fmtPhp(r.RemainingBalance) + ' (' + r.PaymentStatus + ')' + (r.SalesmanName ? ' · Salesman: ' + r.SalesmanName : '') + '.'
          : 'Sales Invoice ' + r.InvoiceNo + ' for ' + r.CustomerName + ': Total ' + fmtPhp(r.TotalAmount) + ', Remaining Balance ' + fmtPhp(r.RemainingBalance) + ' (' + r.PaymentStatus + ')' + (r.SalesmanName ? ' · Salesman: ' + r.SalesmanName : '') + '.');
      return respondData(sql, rows, summary, { type: 'invoice', idField: 'InvoiceID' }, filterNavActions(role, [
        { screen: 'invoices', label: 'Open Sales Invoices' },
        { screen: 'receivables', label: 'Open Receivables' }
      ]));
    }

    const ordMatch = q.match(/\b(ORD-\d{4}-\d{3,6})\b/i);
    if (ordMatch) {
      const ref = ordMatch[1].toUpperCase();
      if (!aiHasView(role, 'vw_AI_Orders')) {
        return respondBlocked(tl
          ? 'Paumanhin, ang Customer Order lookup (' + ref + ') ay para lamang sa Billing Clerk at Admin / Management.'
          : 'Access restricted: Customer Order lookup (' + ref + ') is restricted to Billing Clerk and Admin / Management (your role: ' + role + ').');
      }
      const rows = buildAiOrdersRows(st)
        .filter((o) => String(o.OrderNo || '').toUpperCase() === ref)
        .map((o) => ({
          OrderID: o.OrderID, OrderNo: o.OrderNo, OrderDate: o.OrderDate, CustomerCode: o.CustomerCode,
          CustomerName: o.CustomerName, FulfillmentType: o.FulfillmentType, OrderStatus: o.OrderStatus,
          DeliveryAddress: o.DeliveryAddress, SalesmanName: o.SalesmanName, LineCount: o.LineCount,
          TotalOrderedQty: o.TotalOrderedQty, AvgDiscountPct: o.AvgDiscountPct, EstimatedSubtotal: o.EstimatedSubtotal,
          ReleaseCount: o.ReleaseCount, TotalReportedQty: o.TotalReportedQty, TotalVerifiedQty: o.TotalVerifiedQty,
          FlaggedMismatchCount: o.FlaggedMismatchCount, InvoiceCount: o.InvoiceCount, InvoiceNo: o.InvoiceNo
        }));
      const sql = "SELECT TOP (10) OrderID, OrderNo, OrderDate, CustomerCode, CustomerName, FulfillmentType, OrderStatus, DeliveryAddress, SalesmanName, LineCount, TotalOrderedQty, AvgDiscountPct, EstimatedSubtotal, ReleaseCount, TotalReportedQty, TotalVerifiedQty, FlaggedMismatchCount, InvoiceCount, InvoiceNo FROM dbo.vw_AI_Orders WHERE OrderNo = N'" + ref + "'";
      const r = rows[0];
      const summary = !rows.length
        ? (tl ? 'Walang nahanap na Customer Order na ' + ref + '.' : 'No Customer Order found matching ' + ref + '.')
        : (tl
          ? 'Order ' + r.OrderNo + ' (' + r.CustomerName + '): Status ' + r.OrderStatus + ', ' + r.LineCount + ' line item(s), ' + r.ReleaseCount + ' release(s), ' + r.InvoiceCount + ' invoice(s)' + (r.InvoiceNo ? ' (' + r.InvoiceNo + ')' : '') + (r.SalesmanName ? ' · Salesman: ' + r.SalesmanName : '') + '.'
          : 'Order ' + r.OrderNo + ' for ' + r.CustomerName + ': Status ' + r.OrderStatus + ', ' + r.LineCount + ' line item(s), ' + r.ReleaseCount + ' release(s), ' + r.InvoiceCount + ' invoice(s)' + (r.InvoiceNo ? ' (' + r.InvoiceNo + ')' : '') + (r.SalesmanName ? ' · Salesman: ' + r.SalesmanName : '') + '.');
      return respondData(sql, rows, summary, { type: 'order', idField: 'OrderID' }, filterNavActions(role, [
        { screen: 'orders', label: 'Open Orders' },
        { screen: 'verify-quantity', label: 'Open Verify Releases' }
      ]));
    }

    const posMatch = q.match(/\b((?:SI-POS|POS|OR)-\d{4}-\d{3,6})\b/i);
    if (posMatch) {
      const ref = posMatch[1].toUpperCase();
      if (!aiHasView(role, 'vw_AI_Sales')) {
        return respondBlocked(tl
          ? 'Paumanhin, ang POS Sales Invoice lookup (' + ref + ') ay para lamang sa Billing Clerk at Admin / Management.'
          : 'Access restricted: POS Sales Invoice lookup (' + ref + ') is restricted to Billing Clerk and Admin / Management (your role: ' + role + ').');
      }
      const rows = buildAiSalesRows(st)
        .filter((s) => String(s.ReceiptNo || '').toUpperCase() === ref)
        .map((s) => ({
          SaleID: s.SaleID, ReceiptNo: s.ReceiptNo, SaleDate: s.SaleDate, CustomerCode: s.CustomerCode,
          CustomerDisplayName: s.CustomerDisplayName, WalkInCustomerName: s.WalkInCustomerName,
          SalesmanName: s.SalesmanName, PaymentMethod: s.PaymentMethod, PaymentReference: s.PaymentReference,
          LineCount: s.LineCount, TotalQty: s.TotalQty, Subtotal: s.Subtotal, VATRate: s.VATRate,
          VATAmount: s.VATAmount, WithholdingTax: s.WithholdingTax, TotalAmount: s.TotalAmount,
          LinkedInvoiceNo: s.LinkedInvoiceNo
        }));
      const sql = "SELECT TOP (10) SaleID, ReceiptNo, SaleDate, CustomerCode, CustomerDisplayName, WalkInCustomerName, SalesmanName, PaymentMethod, PaymentReference, LineCount, TotalQty, Subtotal, VATRate, VATAmount, WithholdingTax, TotalAmount, LinkedInvoiceNo FROM dbo.vw_AI_Sales WHERE ReceiptNo = N'" + ref + "'";
      const r = rows[0];
      const summary = !rows.length
        ? (tl ? 'Walang nahanap na POS Sales Invoice na ' + ref + '.' : 'No POS Sales Invoice found matching ' + ref + '.')
        : (tl
          ? 'POS Sales Invoice ' + r.ReceiptNo + ' (' + r.CustomerDisplayName + '): ' + fmtPhp(r.TotalAmount) + ' via ' + r.PaymentMethod + (r.SalesmanName ? ' · Salesman: ' + r.SalesmanName : '') + '.'
          : 'POS Sales Invoice ' + r.ReceiptNo + ' for ' + r.CustomerDisplayName + ': ' + fmtPhp(r.TotalAmount) + ' via ' + r.PaymentMethod + (r.SalesmanName ? ' · Salesman: ' + r.SalesmanName : '') + '.');
      return respondData(sql, rows, summary, { type: 'sale', idField: 'SaleID' }, filterNavActions(role, [
        { screen: 'pos', label: 'Open Point of Sale' },
        { screen: 'reports', label: 'Open Reports' }
      ]));
    }

    const drMatch = q.match(/\b(DR-\d{4}-\d{3,6}[A-Z]?)\b/i);
    if (drMatch) {
      const ref = drMatch[1].toUpperCase();
      if (!aiHasView(role, 'vw_AI_Invoices')) {
        return respondBlocked(tl
          ? 'Paumanhin, ang Delivery Receipt invoice lookup (' + ref + ') ay hindi sakop ng role mo (' + role + ').'
          : 'Access restricted: Delivery Receipt invoice lookup (' + ref + ') is outside your ' + role + ' role scope.');
      }
      const rows = getAllInvoiceBalances(st)
        .filter((b) => String(b.DeliveryReceiptNo || '').toUpperCase() === ref)
        .map((b) => ({
          InvoiceID: b.InvoiceID, InvoiceNo: b.InvoiceNo, DeliveryReceiptNo: b.DeliveryReceiptNo,
          DRDate: b.DRDate ? toIsoDate(b.DRDate) : null, CustomerCode: b.CustomerCode, CustomerName: b.CustomerName,
          DeliveryAddress: b.DeliveryAddress || null, SalesmanName: b.SalesmanName || null,
          InvoiceDate: toIsoDate(b.InvoiceDate), DueDate: toIsoDate(b.DueDate),
          TotalAmount: Number(b.TotalAmount), RemainingBalance: b.RemainingBalance, PaymentStatus: b.PaymentStatus
        }));
      const sql = "SELECT TOP (10) InvoiceID, InvoiceNo, DeliveryReceiptNo, DRDate, CustomerCode, CustomerName, DeliveryAddress, SalesmanName, InvoiceDate, DueDate, TotalAmount, RemainingBalance, PaymentStatus FROM dbo.vw_AI_Invoices WHERE DeliveryReceiptNo = N'" + ref + "'";
      const r = rows[0];
      const summary = !rows.length
        ? (tl
          ? 'Wala pang naka-issue na Sales Invoice para sa ' + ref + '. Maaaring naghihintay pa ito ng verification sa Verify Releases o invoicing sa Sales Invoices.'
          : 'No Sales Invoice has been issued yet for ' + ref + '. It may still be awaiting verification in Verify Releases or ready in Sales Invoices.')
        : (tl
          ? 'Ang ' + r.DeliveryReceiptNo + ' ay naka-link sa Sales Invoice ' + r.InvoiceNo + ' (' + r.CustomerName + ') — Total ' + fmtPhp(r.TotalAmount) + ', Balanse ' + fmtPhp(r.RemainingBalance) + ' (' + r.PaymentStatus + ').'
          : r.DeliveryReceiptNo + ' is billed under Sales Invoice ' + r.InvoiceNo + ' (' + r.CustomerName + ') — Total ' + fmtPhp(r.TotalAmount) + ', Balance ' + fmtPhp(r.RemainingBalance) + ' (' + r.PaymentStatus + ').');
      return respondData(sql, rows, summary, { type: 'invoice', idField: 'InvoiceID' }, filterNavActions(role, [
        { screen: 'invoices', label: 'Open Sales Invoices' },
        { screen: 'verify-quantity', label: 'Open Verify Releases' },
        { screen: 'receivables', label: 'Open Receivables' }
      ]));
    }

    const batchMatch = q.match(/\b(B-\d{4}-\d{3,6})\b/i);
    if (batchMatch) {
      const ref = batchMatch[1].toUpperCase();
      if (!aiHasView(role, 'vw_AI_StockBatches')) {
        return respondBlocked(tl
          ? 'Paumanhin, ang FIFO batch lookup (' + ref + ') ay para lamang sa Warehouse Staff at Admin / Management.'
          : 'Access restricted: FIFO stock batch lookup (' + ref + ') is restricted to Warehouse Staff and Admin / Management.');
      }
      const rows = st.StockBatch
        .filter((b) => String(b.BatchNo || '').toUpperCase() === ref)
        .map((b) => {
          const it = st.SteelItem.find((s) => s.ItemID === b.ItemID) || {};
          return {
            BatchID: b.BatchID, BatchNo: b.BatchNo, ItemID: b.ItemID, ItemCode: it.ItemCode || '',
            ItemName: it.ItemName || '', BillingUnit: it.BillingUnit || 'Piece', SourceType: b.SourceType,
            QuantityKg: Number(b.QuantityKg), RemainingKg: Number(b.RemainingKg),
            ConsumedKg: round3(Number(b.QuantityKg) - Number(b.RemainingKg)),
            DateRecorded: toIsoDate(b.DateRecorded), BatchStatus: Number(b.RemainingKg) > 0 ? 'Active' : 'Depleted'
          };
        });
      const sql = "SELECT TOP (10) BatchID, BatchNo, ItemID, ItemCode, ItemName, BillingUnit, SourceType, QuantityKg, RemainingKg, ConsumedKg, DateRecorded, BatchStatus FROM dbo.vw_AI_StockBatches WHERE BatchNo = N'" + ref + "'";
      const r = rows[0];
      const summary = !rows.length
        ? (tl ? 'Walang nahanap na FIFO batch na ' + ref + '.' : 'No FIFO stock batch found matching ' + ref + '.')
        : (tl
          ? 'Batch ' + r.BatchNo + ' (' + r.ItemCode + ' — ' + r.ItemName + '): Natitirang stock ' + (r.BillingUnit === 'Piece' ? fmtPcs(r.RemainingKg) : fmtKg(r.RemainingKg)) + ' (' + r.BatchStatus + ').'
          : 'Batch ' + r.BatchNo + ' (' + r.ItemCode + ' — ' + r.ItemName + '): ' + (r.BillingUnit === 'Piece' ? fmtPcs(r.RemainingKg) : fmtKg(r.RemainingKg)) + ' remaining (' + r.BatchStatus + ').');
      return respondData(sql, rows, summary, { type: 'item', idField: 'ItemID' }, filterNavActions(role, [
        { screen: 'inventory', label: 'Open Inventory' }
      ]));
    }

    // Step 3: Role-Aware Navigation & How-To Assistant (English / Filipino / Taglish)
    const navResult = resolveNavigationIntent(q, role);
    if (navResult) {
      return respondNav(navResult.topic, navResult.answer, navResult.navigationActions);
    }

    // Step 4: Cross-role domain guardrails
    const asksPrice = /\b(price|prices|pricelist|price\s+list|presyo|halaga|magkano|how\s+much|rate)\b/i.test(ql);
    const asksFinancial = asksPrice || /\b(invoice|invoices|utang|receivable|receivables|overdue|aging|ageing|payment|payments|bayad|ewt|withholding|2307|dispute|disputes|reklamo|memo|memos|benta|sales|sale|revenue|kita|pos|credit\s*limit|collectible|balanse|balance|pdc|gcash|maya)\b/i.test(ql);
    const asksWarehouseOnly = /\b(batch|batches|fifo|lot)\b/i.test(ql);
    const asksInventory = /\b(stocks?|inventory|imbentaryo|bakal|steel|pipe|pipes|tubo|tube|tubes|scrap|reorder|low[\s-]?(?:on\s+|in\s+)?stocks?|running\s+low|mababa|paubos|kulang)\b/i.test(ql);

    if (role === ROLES.WAREHOUSE && asksFinancial) {
      return respondBlocked(tl
        ? 'Paumanhin, ang Warehouse Staff role ay limitado lamang sa inventory, low-stock alerts, FIFO batches, at pending order quantities. Hindi maaring tingnan ang invoices, receivables, presyo, o sales revenue.'
        : 'Access restricted: Your Warehouse Staff role can only query steel inventory, low-stock alerts, FIFO stock batches, and pending fulfillment quantities. Invoices, receivables, pricing, and sales data are outside your role scope.');
    }

    if (role === ROLES.ACCOUNTING && (asksWarehouseOnly || asksInventory) && !asksFinancial) {
      return respondBlocked(tl
        ? 'Paumanhin, ang Accounting Staff role ay naka-scope lamang sa invoices, receivables aging, payments/EWT, at billing disputes. Hindi sakop ang warehouse stock o FIFO batches.'
        : 'Access restricted: Your Accounting Staff role is scoped to invoices, receivables aging, payments/EWT, and billing disputes. Warehouse inventory and FIFO batch views are outside your role scope.');
    }

    // Step 5.1: Flagged quantity/weight mismatches & unverified warehouse releases
    if (/\b(mismatch|flagged|discrepancy|variance|magkaiba|hindi\s+tugma|timbang|unverified|pending\s+verification|for\s+verification|awaiting\s+verification)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_AI_Orders')) {
        return respondBlocked('Quantity/weight verification views are restricted to Billing Clerk and Admin / Management roles (your role: ' + role + ').');
      }
      const wantsUnverifiedAll = /\b(unverified|pending\s+verification|for\s+verification|awaiting\s+verification)\b/i.test(ql);
      const rows = buildAiOrdersRows(st)
        .filter((o) => wantsUnverifiedAll
          ? (o.ReleaseCount > 0 && (o.OrderStatus === 'Released' || o.FlaggedMismatchCount > 0 || o.TotalVerifiedQty < o.TotalReportedQty))
          : o.FlaggedMismatchCount > 0)
        .sort((a, b) => b.OrderDate.localeCompare(a.OrderDate))
        .map((o) => wantsUnverifiedAll
          ? {
            OrderID: o.OrderID, OrderNo: o.OrderNo, OrderDate: o.OrderDate, CustomerName: o.CustomerName,
            SalesmanName: o.SalesmanName, OrderStatus: o.OrderStatus, ReleaseCount: o.ReleaseCount,
            TotalOrderedQty: o.TotalOrderedQty, TotalReportedQty: o.TotalReportedQty,
            TotalDeliveryReceiptQty: o.TotalDeliveryReceiptQty, TotalVerifiedQty: o.TotalVerifiedQty,
            FlaggedMismatchCount: o.FlaggedMismatchCount
          }
          : {
            OrderID: o.OrderID, OrderNo: o.OrderNo, OrderDate: o.OrderDate, CustomerName: o.CustomerName,
            SalesmanName: o.SalesmanName, OrderStatus: o.OrderStatus, TotalOrderedQty: o.TotalOrderedQty,
            TotalReportedQty: o.TotalReportedQty, TotalDeliveryReceiptQty: o.TotalDeliveryReceiptQty,
            TotalVerifiedQty: o.TotalVerifiedQty, FlaggedMismatchCount: o.FlaggedMismatchCount
          });
      const sql = wantsUnverifiedAll
        ? "SELECT TOP (50) OrderID, OrderNo, OrderDate, CustomerName, SalesmanName, OrderStatus, ReleaseCount, TotalOrderedQty, TotalReportedQty, TotalDeliveryReceiptQty, TotalVerifiedQty, FlaggedMismatchCount FROM dbo.vw_AI_Orders WHERE ReleaseCount > 0 AND (OrderStatus = N'Released' OR FlaggedMismatchCount > 0 OR TotalVerifiedQty < TotalReportedQty) ORDER BY OrderDate DESC"
        : 'SELECT TOP (50) OrderID, OrderNo, OrderDate, CustomerName, SalesmanName, OrderStatus, TotalOrderedQty, TotalReportedQty, TotalDeliveryReceiptQty, TotalVerifiedQty, FlaggedMismatchCount FROM dbo.vw_AI_Orders WHERE FlaggedMismatchCount > 0 ORDER BY OrderDate DESC';
      const summary = rows.length === 0
        ? (tl ? 'Walang unverified release o flagged mismatch sa ngayon.' : 'There are currently no unverified warehouse releases or flagged quantity mismatches.')
        : (tl ? 'May ' + rows.length + ' order na may unverified release / flagged mismatch. I-click ang row o buksan ang Verify Releases.' : 'Found ' + rows.length + ' order(s) with unverified releases or flagged quantity mismatches. Click any row or open Verify Releases.');
      return respondData(sql, rows, summary, { type: 'order', idField: 'OrderID' }, filterNavActions(role, [
        { screen: 'verify-quantity', label: 'Open Verify Releases' },
        { screen: 'orders', label: 'Open Orders' }
      ]));
    }

    // Step 5.2: Low-stock items / Reorder alerts
    if (/\b(low[\s-]?(?:on\s+|in\s+)?stocks?|running\s+low|out\s+of\s+stocks?|short\s+(?:on\s+)?stocks?|below\s+reorder|mababa|kulang|paubos|ubos|reorder|restock|kritikal)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_AI_Warehouse') && !aiHasView(role, 'vw_AI_Inventory')) {
        return respondBlocked('Inventory views are not authorized for role "' + role + '".');
      }
      const useWarehouseView = role === ROLES.WAREHOUSE;
      const rows = buildAiInventoryRows(st, useWarehouseView)
        .filter((x) => x.IsLowStock)
        .sort((a, b) => a.StockQty - b.StockQty)
        .map((x) => useWarehouseView
          ? {
            ItemID: x.ItemID, ItemCode: x.ItemCode, ItemName: x.ItemName, CategoryName: x.CategoryName,
            BillingUnit: x.BillingUnit, NominalSize: x.NominalSize, ScheduleGauge: x.ScheduleGauge,
            StockQty: x.StockQty, ReorderLevel: x.ReorderLevel, StockStatus: x.StockStatus,
            ActiveBatchCount: x.ActiveBatchCount, OldestActiveBatchNo: x.OldestActiveBatchNo, PendingOrderQty: x.PendingOrderQty
          }
          : {
            ItemID: x.ItemID, ItemCode: x.ItemCode, ItemName: x.ItemName, CategoryName: x.CategoryName,
            BillingUnit: x.BillingUnit, NominalSize: x.NominalSize, ScheduleGauge: x.ScheduleGauge,
            StockQty: x.StockQty, ReorderLevel: x.ReorderLevel, StockStatus: x.StockStatus,
            ActiveBatchCount: x.ActiveBatchCount, CurrentUnitPrice: x.CurrentUnitPrice
          });
      const sql = useWarehouseView
        ? 'SELECT TOP (50) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, StockQty, ReorderLevel, StockStatus, ActiveBatchCount, OldestActiveBatchNo, PendingOrderQty FROM dbo.vw_AI_Warehouse WHERE IsLowStock = 1 AND IsActive = 1 ORDER BY StockQty ASC'
        : "SELECT TOP (50) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, StockQty, ReorderLevel, StockStatus, ActiveBatchCount, CurrentUnitPrice FROM dbo.vw_AI_Inventory WHERE StockStatus = N'Low Stock' AND IsActive = 1 ORDER BY StockQty ASC";
      const summary = rows.length === 0
        ? (tl ? 'Magandang balita — lahat ng active na bakal at tubo ay nasa ibabaw ng reorder level.' : 'All active steel items are currently above their reorder levels.')
        : (tl ? 'May ' + rows.length + ' steel item na mababa na ang stock (' + fmtDualUnitSummary(rows, 'StockQty') + '). I-click ang row para tingnan sa Inventory.' : 'Found ' + rows.length + ' steel item(s) at or below reorder level (' + fmtDualUnitSummary(rows, 'StockQty') + '). Click any row to open Inventory.');
      return respondData(sql, rows, summary, { type: 'item', idField: 'ItemID' }, filterNavActions(role, [
        { screen: 'inventory', label: 'Open Inventory' },
        { screen: 'price-list', label: 'Open Price List' }
      ]));
    }

    // Step 5.3: FIFO Stock Batches
    if (/\b(fifo|batch|batches|oldest|pinakaluma|luma|remaining\s+kilo|remaining\s+kg|remaining\s+stock|lot)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_AI_StockBatches')) {
        return respondBlocked('FIFO Stock Batch views are restricted to Warehouse Staff and Admin / Management (your role: ' + role + ').');
      }
      const showAll = /\b(all|lahat|depleted|ubos)\b/i.test(ql);
      const rows = st.StockBatch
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
      const sql = showAll
        ? 'SELECT TOP (50) BatchID, BatchNo, ItemID, ItemCode, ItemName, BillingUnit, NominalSize, SourceType, QuantityKg, RemainingKg, ConsumedKg, DateRecorded, BatchStatus FROM dbo.vw_AI_StockBatches ORDER BY DateRecorded ASC, BatchID ASC'
        : 'SELECT TOP (50) BatchID, BatchNo, ItemID, ItemCode, ItemName, BillingUnit, NominalSize, SourceType, QuantityKg, RemainingKg, ConsumedKg, DateRecorded, BatchStatus FROM dbo.vw_AI_StockBatches WHERE RemainingKg > 0 ORDER BY DateRecorded ASC, BatchID ASC';
      const summary = tl
        ? 'May ' + rows.length + ' FIFO batch (pinakaluma muna) na may kabuuang ' + fmtDualUnitSummary(rows, 'RemainingKg') + ' remaining stock.'
        : 'Showing ' + rows.length + ' FIFO stock batch(es) ordered oldest-first with ' + fmtDualUnitSummary(rows, 'RemainingKg') + ' total remaining stock.';
      return respondData(sql, rows, summary, { type: 'item', idField: 'ItemID' }, filterNavActions(role, [
        { screen: 'inventory', label: 'Open Inventory' }
      ]));
    }

    // Step 5.4: Smart Dynamic Product / Price / Stock Lookup
    const prodPredicates = [];
    const prodWhereParts = [];
    const prodDescriptors = [];
    const codeMatch = q.match(/\b((?:GFT|BST|GI|BI|SCR)-[A-Z0-9-]+)\b/i);
    if (codeMatch) {
      const code = sanitizeAiSearchTerm(codeMatch[1].toUpperCase());
      if (code) {
        prodPredicates.push((x) => String(x.ItemCode || '').toUpperCase().includes(code));
        prodWhereParts.push("ItemCode LIKE N'%" + code + "%'");
        prodDescriptors.push(code);
      }
    }
    if (/\b(?:1[\s-]?1\/2|1\.5)\s*(?:inch|in|"|''|pulgada)?\b|\b40\s*mm\b/i.test(ql)) {
      prodPredicates.push((x) => String(x.NominalSize || '').includes('1-1/2') || String(x.ItemName || '').toLowerCase().includes('40mm'));
      prodWhereParts.push("(NominalSize LIKE N'%1-1/2%' OR ItemName LIKE N'%40mm%')");
      prodDescriptors.push('1-1/2" (40mm)');
    } else if (/(?:^|[^\d/.])2\s*(?:-| )?(?:inch|inches|in\b|"|''|pulgada)|\b50\s*mm\b|\bdos\s+pulgada\b/i.test(ql)) {
      prodPredicates.push((x) => String(x.NominalSize || '').startsWith('2"') || String(x.ItemName || '').toLowerCase().includes('50mm'));
      prodWhereParts.push("(NominalSize LIKE N'2\"%' OR ItemName LIKE N'%50mm%')");
      prodDescriptors.push('2" (50mm)');
    } else if (/(?:^|[^\d/.])4\s*(?:-| )?(?:inch|inches|in\b|"|''|pulgada)|\b100\s*mm\b|\bkwatro\s+pulgada\b/i.test(ql)) {
      prodPredicates.push((x) => String(x.NominalSize || '').startsWith('4"') || String(x.ItemName || '').toLowerCase().includes('100mm'));
      prodWhereParts.push("(NominalSize LIKE N'4\"%' OR ItemName LIKE N'%100mm%')");
      prodDescriptors.push('4" (100mm)');
    }
    if (/\b(?:sch\.?\s*20|schedule\s*20|s20)\b/i.test(ql)) {
      prodPredicates.push((x) => String(x.ScheduleGauge || '').toLowerCase().includes('sch. 20') || String(x.ItemCode || '').toUpperCase().includes('S20'));
      prodWhereParts.push("(ScheduleGauge LIKE N'%Sch. 20%' OR ItemCode LIKE N'%S20%')");
      prodDescriptors.push('Sch. 20');
    } else if (/\b(?:sch\.?\s*40|schedule\s*40|s40)\b/i.test(ql)) {
      prodPredicates.push((x) => String(x.ScheduleGauge || '').toLowerCase().includes('sch. 40') || String(x.ItemCode || '').toUpperCase().includes('S40'));
      prodWhereParts.push("(ScheduleGauge LIKE N'%Sch. 40%' OR ItemCode LIKE N'%S40%')");
      prodDescriptors.push('Sch. 40');
    }
    if (/\b(?:heavy\s+gauge|heavy|hg|makapal)\b/i.test(ql)) {
      prodPredicates.push((x) => String(x.ScheduleGauge || '').toLowerCase().includes('heavy') || String(x.ItemCode || '').toUpperCase().includes('HG'));
      prodWhereParts.push("(ScheduleGauge LIKE N'%Heavy%' OR ItemCode LIKE N'%HG%')");
      prodDescriptors.push('Heavy Gauge');
    } else if (/\b(?:light\s+gauge|light|lg|manipis)\b/i.test(ql)) {
      prodPredicates.push((x) => String(x.ScheduleGauge || '').toLowerCase().includes('light') || String(x.ItemCode || '').toUpperCase().includes('LG'));
      prodWhereParts.push("(ScheduleGauge LIKE N'%Light%' OR ItemCode LIKE N'%LG%')");
      prodDescriptors.push('Light Gauge');
    }
    if (/\bfence\b/i.test(ql)) {
      prodPredicates.push((x) => String(x.ItemName || '').toLowerCase().includes('fence') || String(x.CategoryName || '').toLowerCase().includes('fence'));
      prodWhereParts.push("(ItemName LIKE N'%Fence%' OR CategoryName LIKE N'%Fence%')");
      prodDescriptors.push('Fence Tube');
    }
    if (/\bstructural\b/i.test(ql)) {
      prodPredicates.push((x) => String(x.ItemName || '').toLowerCase().includes('structural') || String(x.CategoryName || '').toLowerCase().includes('structural'));
      prodWhereParts.push("(ItemName LIKE N'%Structural%' OR CategoryName LIKE N'%Structural%')");
      prodDescriptors.push('Structural Tube');
    }
    if (/\b(?:scrap|offcuts?|coil\s*trim|bulk\s+steel|tira)\b/i.test(ql)) {
      prodPredicates.push((x) => x.BillingUnit === 'Kg' || String(x.CategoryName || '').toLowerCase().includes('scrap') || String(x.ItemName || '').toLowerCase().includes('scrap'));
      prodWhereParts.push("(BillingUnit = N'Kg' OR CategoryName LIKE N'%Scrap%' OR ItemName LIKE N'%Scrap%')");
      prodDescriptors.push('Scrap / Bulk (Kg)');
    } else if (/\b(?:g\.?i\.?|galvanized|galv)\b/i.test(ql)) {
      prodPredicates.push((x) => {
        const n = String(x.ItemName || '').toLowerCase();
        const c = String(x.CategoryName || '').toLowerCase();
        const ic = String(x.ItemCode || '').toUpperCase();
        return n.includes('g.i.') || n.includes('galvanized') || c.includes('galvanized') || ic.startsWith('GI-') || ic.startsWith('GFT-');
      });
      prodWhereParts.push("(ItemName LIKE N'%G.I.%' OR ItemName LIKE N'%Galvanized%' OR CategoryName LIKE N'%Galvanized%' OR ItemCode LIKE N'GI-%' OR ItemCode LIKE N'GFT-%')");
      prodDescriptors.push('Galvanized / G.I.');
    } else if (/\b(?:b\.?i\.?|black\s+iron|black\s+pipe)\b/i.test(ql)) {
      prodPredicates.push((x) => {
        const n = String(x.ItemName || '').toLowerCase();
        const c = String(x.CategoryName || '').toLowerCase();
        const ic = String(x.ItemCode || '').toUpperCase();
        return n.includes('b.i.') || n.includes('black iron') || c.includes('black iron') || ic.startsWith('BI-') || ic.startsWith('BST-');
      });
      prodWhereParts.push("(ItemName LIKE N'%B.I.%' OR ItemName LIKE N'%Black Iron%' OR CategoryName LIKE N'%Black Iron%' OR ItemCode LIKE N'BI-%' OR ItemCode LIKE N'BST-%')");
      prodDescriptors.push('Black Iron / B.I.');
    } else if (/\b(?:list\s+all\s+pipes|all\s+pipes|all\s+tubes|lahat\s+ng\s+tubo|pipes\s+only|per\s+piece\s+items?)\b/i.test(ql)) {
      prodPredicates.push((x) => x.BillingUnit === 'Piece');
      prodWhereParts.push("BillingUnit = N'Piece'");
      prodDescriptors.push('All Pipes (Piece)');
    }

    if (prodPredicates.length > 0) {
      const whereSql = prodWhereParts.join(' AND ');
      const descLabel = prodDescriptors.join(' ');
      if (asksPrice) {
        if (!aiHasView(role, 'vw_CurrentPriceList')) {
          return respondBlocked(tl
            ? 'Paumanhin, ang pagtingin ng presyo ng produkto ay para lamang sa Admin / Management at Billing Clerk (ang role mo ay ' + role + ').'
            : 'Access restricted: Product pricing views are restricted to Admin / Management and Billing Clerk (your role: ' + role + ').');
        }
        const rows = getCurrentPriceList(st)
          .filter((x) => prodPredicates.every((fn) => fn(x)))
          .sort((a, b) => a.CategoryName.localeCompare(b.CategoryName) || a.UnitPrice - b.UnitPrice)
          .map((p) => ({
            ItemID: p.ItemID, ItemCode: p.ItemCode, ItemName: p.ItemName, CategoryName: p.CategoryName,
            BillingUnit: p.BillingUnit, NominalSize: p.NominalSize, ScheduleGauge: p.ScheduleGauge,
            EndType: p.EndType, UnitPrice: p.UnitPrice, EffectiveDate: toIsoDate(p.EffectiveDate), StockQty: p.StockQty
          }));
        const sql = 'SELECT TOP (25) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, EndType, UnitPrice, EffectiveDate, StockQty FROM dbo.vw_CurrentPriceList WHERE ' + whereSql + ' ORDER BY CategoryName ASC, UnitPrice ASC';
        const highlights = rows.slice(0, 3).map((r) => r.ItemCode + ': ' + fmtPhp(r.UnitPrice) + '/' + (r.BillingUnit === 'Piece' ? 'pc' : 'kg')).join(' · ');
        const summary = !rows.length
          ? (tl ? 'Walang nahanap na aktibong produkto para sa "' + descLabel + '" sa Price List.' : 'No active products matched "' + descLabel + '" in the current Price List.')
          : (tl ? 'May ' + rows.length + ' produktong tugma sa "' + descLabel + '" (12% VAT-inclusive): ' + highlights + '.' : 'Found ' + rows.length + ' matching product(s) for "' + descLabel + '" (12% VAT-inclusive): ' + highlights + '.');
        return respondData(sql, rows, summary, { type: 'item', idField: 'ItemID' }, filterNavActions(role, [
          { screen: 'price-list', label: 'Open Price List' },
          { screen: 'orders', label: 'Open Orders' }
        ]));
      }
      if (role === ROLES.WAREHOUSE) {
        const rows = buildAiInventoryRows(st, true)
          .filter((x) => prodPredicates.every((fn) => fn(x)))
          .sort((a, b) => a.StockQty - b.StockQty)
          .map((x) => ({
            ItemID: x.ItemID, ItemCode: x.ItemCode, ItemName: x.ItemName, CategoryName: x.CategoryName,
            BillingUnit: x.BillingUnit, NominalSize: x.NominalSize, ScheduleGauge: x.ScheduleGauge,
            StockQty: x.StockQty, ReorderLevel: x.ReorderLevel, StockStatus: x.StockStatus,
            ActiveBatchCount: x.ActiveBatchCount, OldestActiveBatchNo: x.OldestActiveBatchNo, PendingOrderQty: x.PendingOrderQty
          }));
        const sql = 'SELECT TOP (25) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, StockQty, ReorderLevel, StockStatus, ActiveBatchCount, OldestActiveBatchNo, PendingOrderQty FROM dbo.vw_AI_Warehouse WHERE IsActive = 1 AND ' + whereSql + ' ORDER BY StockQty ASC';
        const summary = !rows.length
          ? (tl ? 'Walang nahanap na steel item para sa "' + descLabel + '" sa warehouse inventory.' : 'No active warehouse steel items matched "' + descLabel + '".')
          : (tl ? 'May ' + rows.length + ' item na tugma sa "' + descLabel + '" — kabuuang stock on hand: ' + fmtDualUnitSummary(rows, 'StockQty') + '.' : 'Found ' + rows.length + ' item(s) matching "' + descLabel + '" with ' + fmtDualUnitSummary(rows, 'StockQty') + ' total stock on hand.');
        return respondData(sql, rows, summary, { type: 'item', idField: 'ItemID' }, filterNavActions(role, [
          { screen: 'inventory', label: 'Open Inventory' }
        ]));
      }
      if (aiHasView(role, 'vw_AI_Inventory')) {
        const rows = buildAiInventoryRows(st, false)
          .filter((x) => prodPredicates.every((fn) => fn(x)))
          .sort((a, b) => a.StockQty - b.StockQty)
          .map((x) => ({
            ItemID: x.ItemID, ItemCode: x.ItemCode, ItemName: x.ItemName, CategoryName: x.CategoryName,
            BillingUnit: x.BillingUnit, NominalSize: x.NominalSize, ScheduleGauge: x.ScheduleGauge,
            StockQty: x.StockQty, ReorderLevel: x.ReorderLevel, StockStatus: x.StockStatus,
            ActiveBatchCount: x.ActiveBatchCount, CurrentUnitPrice: x.CurrentUnitPrice
          }));
        const sql = 'SELECT TOP (25) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, StockQty, ReorderLevel, StockStatus, ActiveBatchCount, CurrentUnitPrice FROM dbo.vw_AI_Inventory WHERE IsActive = 1 AND ' + whereSql + ' ORDER BY StockQty ASC';
        const summary = !rows.length
          ? (tl ? 'Walang nahanap na aktibong steel item para sa "' + descLabel + '".' : 'No active steel items matched "' + descLabel + '".')
          : (tl ? 'May ' + rows.length + ' item na tugma sa "' + descLabel + '" — kabuuang stock on hand: ' + fmtDualUnitSummary(rows, 'StockQty') + '.' : 'Found ' + rows.length + ' item(s) matching "' + descLabel + '" totaling ' + fmtDualUnitSummary(rows, 'StockQty') + ' on hand.');
        return respondData(sql, rows, summary, { type: 'item', idField: 'ItemID' }, filterNavActions(role, [
          { screen: 'inventory', label: 'Open Inventory' },
          { screen: 'price-list', label: 'Open Price List' }
        ]));
      }
      return respondBlocked(tl
        ? 'Paumanhin, ang inventory at product stock views ay hindi sakop ng ' + role + ' role.'
        : 'Access restricted: Product inventory and stock views are outside your ' + role + ' role scope.');
    }

    // Step 5.5: Smart Dynamic Customer Entity Lookup
    const custExtracted = extractAiCustomerSearchTerm(q);
    if (custExtracted) {
      const safeTerm = sanitizeAiSearchTerm(custExtracted.term);
      const termLow = safeTerm.toLowerCase();
      if (custExtracted.isWalkIn || /\b(pos|walk[\s-]?in|receipt|counter)\b/i.test(ql)) {
        if (!aiHasView(role, 'vw_AI_Sales')) {
          return respondBlocked(tl
            ? 'Paumanhin, ang POS sales records para kay "' + safeTerm + '" ay limitado sa Billing Clerk at Admin / Management.'
            : 'Access restricted: POS sales records for "' + safeTerm + '" are restricted to Billing Clerk and Admin / Management.');
        }
        const rows = buildAiSalesRows(st)
          .filter((s) => String(s.CustomerDisplayName || '').toLowerCase().includes(termLow) || String(s.WalkInCustomerName || '').toLowerCase().includes(termLow) || String(s.CustomerName || '').toLowerCase().includes(termLow))
          .sort((a, b) => b.SaleDate.localeCompare(a.SaleDate) || b.SaleID - a.SaleID)
          .map((s) => ({
            SaleID: s.SaleID, ReceiptNo: s.ReceiptNo, SaleDate: s.SaleDate, CustomerCode: s.CustomerCode,
            CustomerDisplayName: s.CustomerDisplayName, WalkInCustomerName: s.WalkInCustomerName,
            SalesmanName: s.SalesmanName, PaymentMethod: s.PaymentMethod, TotalQty: s.TotalQty,
            Subtotal: s.Subtotal, VATAmount: s.VATAmount, TotalAmount: s.TotalAmount, LinkedInvoiceNo: s.LinkedInvoiceNo
          }));
        const sql = "SELECT TOP (25) SaleID, ReceiptNo, SaleDate, CustomerCode, CustomerDisplayName, WalkInCustomerName, SalesmanName, PaymentMethod, TotalQty, Subtotal, VATAmount, TotalAmount, LinkedInvoiceNo FROM dbo.vw_AI_Sales WHERE CustomerDisplayName LIKE N'%" + safeTerm + "%' OR WalkInCustomerName LIKE N'%" + safeTerm + "%' OR CustomerName LIKE N'%" + safeTerm + "%' ORDER BY SaleDate DESC";
        const total = round2(rows.reduce((s, r) => s + r.TotalAmount, 0));
        const summary = !rows.length
          ? (tl ? 'Walang nahanap na POS Sales Invoice para kay "' + safeTerm + '".' : 'No POS Sales Invoices found for "' + safeTerm + '".')
          : (tl ? 'May ' + rows.length + ' POS Sales Invoice para kay "' + safeTerm + '" na may kabuuang halaga na ' + fmtPhp(total) + '.' : 'Found ' + rows.length + ' POS Sales Invoice(s) for "' + safeTerm + '" totaling ' + fmtPhp(total) + '.');
        return respondData(sql, rows, summary, { type: 'sale', idField: 'SaleID' }, filterNavActions(role, [
          { screen: 'pos', label: 'Open Point of Sale' },
          { screen: 'reports', label: 'Open Reports' }
        ]));
      }
      if (/\b(order|orders|delivery|deliveries)\b/i.test(ql) && !/\b(invoice|invoices|utang|balance|balanse|payment|bayad)\b/i.test(ql)) {
        if (!aiHasView(role, 'vw_AI_Orders')) {
          return respondBlocked(tl
            ? 'Paumanhin, ang Customer Orders para sa "' + safeTerm + '" ay para lamang sa Billing Clerk at Admin / Management.'
            : 'Access restricted: Customer Order views for "' + safeTerm + '" are restricted to Billing Clerk and Admin / Management (your role: ' + role + ').');
        }
        const rows = buildAiOrdersRows(st)
          .filter((o) => String(o.CustomerName || '').toLowerCase().includes(termLow) || String(o.CustomerCode || '').toLowerCase().includes(termLow))
          .sort((a, b) => b.OrderDate.localeCompare(a.OrderDate) || b.OrderID - a.OrderID)
          .map((o) => ({
            OrderID: o.OrderID, OrderNo: o.OrderNo, OrderDate: o.OrderDate, CustomerCode: o.CustomerCode,
            CustomerName: o.CustomerName, FulfillmentType: o.FulfillmentType, OrderStatus: o.OrderStatus,
            DeliveryAddress: o.DeliveryAddress, SalesmanName: o.SalesmanName, LineCount: o.LineCount,
            TotalOrderedQty: o.TotalOrderedQty, EstimatedSubtotal: o.EstimatedSubtotal,
            ReleaseCount: o.ReleaseCount, InvoiceCount: o.InvoiceCount, InvoiceNo: o.InvoiceNo
          }));
        const sql = "SELECT TOP (25) OrderID, OrderNo, OrderDate, CustomerCode, CustomerName, FulfillmentType, OrderStatus, DeliveryAddress, SalesmanName, LineCount, TotalOrderedQty, EstimatedSubtotal, ReleaseCount, InvoiceCount, InvoiceNo FROM dbo.vw_AI_Orders WHERE CustomerName LIKE N'%" + safeTerm + "%' OR CustomerCode LIKE N'%" + safeTerm + "%' ORDER BY OrderDate DESC, OrderID DESC";
        const summary = !rows.length
          ? (tl ? 'Walang nahanap na customer order para sa "' + safeTerm + '".' : 'No customer orders found matching "' + safeTerm + '".')
          : (tl ? 'May ' + rows.length + ' customer order para sa "' + safeTerm + '". I-click ang row para buksan ang detalye.' : 'Found ' + rows.length + ' customer order(s) for "' + safeTerm + '". Click any row to inspect details.');
        return respondData(sql, rows, summary, { type: 'order', idField: 'OrderID' }, filterNavActions(role, [
          { screen: 'orders', label: 'Open Orders' }
        ]));
      }
      if (/\b(payment|payments|bayad|binayaran|nagbayad|collection)\b/i.test(ql) && !/\b(utang|balance|balanse|unpaid|overdue)\b/i.test(ql)) {
        if (!aiHasView(role, 'vw_AI_Payments')) {
          return respondBlocked(tl
            ? 'Paumanhin, ang payment history para sa "' + safeTerm + '" ay limitado sa Accounting Staff at Admin / Management.'
            : 'Access restricted: Payment history views are restricted to Accounting Staff and Admin / Management (your role: ' + role + ').');
        }
        const rows = st.Payment
          .map((p) => {
            const inv = st.Invoice.find((i) => i.InvoiceID === p.InvoiceID) || {};
            const c = st.Customer.find((x) => x.CustomerID === inv.CustomerID) || {};
            return {
              PaymentID: p.PaymentID, PaymentDate: toIsoDate(p.PaymentDate), InvoiceID: p.InvoiceID, InvoiceNo: inv.InvoiceNo || '',
              CustomerCode: c.CustomerCode || '', CustomerName: c.CustomerName || '',
              AmountReceived: Number(p.AmountReceived), WithholdingTax: Number(p.WithholdingTax),
              TotalApplied: round2(Number(p.AmountReceived) + Number(p.WithholdingTax)),
              PaymentMethod: p.PaymentMethod, ReferenceNo: p.ReferenceNo, RecordedByName: getUserName(st, p.RecordedBy)
            };
          })
          .filter((p) => p.CustomerName.toLowerCase().includes(termLow) || p.CustomerCode.toLowerCase().includes(termLow))
          .sort((a, b) => b.PaymentDate.localeCompare(a.PaymentDate));
        const sql = "SELECT TOP (25) PaymentID, PaymentDate, InvoiceID, InvoiceNo, CustomerCode, CustomerName, AmountReceived, WithholdingTax, TotalApplied, PaymentMethod, ReferenceNo, RecordedByName FROM dbo.vw_AI_Payments WHERE CustomerName LIKE N'%" + safeTerm + "%' OR CustomerCode LIKE N'%" + safeTerm + "%' ORDER BY PaymentDate DESC";
        const cashSum = round2(rows.reduce((s, r) => s + r.AmountReceived, 0));
        const summary = !rows.length
          ? (tl ? 'Walang nahanap na payment record para sa "' + safeTerm + '".' : 'No payment records found for "' + safeTerm + '".')
          : (tl ? 'May ' + rows.length + ' payment record para sa "' + safeTerm + '" — kabuuang natanggap: ' + fmtPhp(cashSum) + '.' : 'Found ' + rows.length + ' payment record(s) for "' + safeTerm + '" totaling ' + fmtPhp(cashSum) + '.');
        return respondData(sql, rows, summary, { type: 'invoice', idField: 'InvoiceID' }, filterNavActions(role, [
          { screen: 'receivables', label: 'Open Receivables' }
        ]));
      }
      if (!aiHasView(role, 'vw_AI_Invoices') && !aiHasView(role, 'vw_AI_Accounting')) {
        return respondBlocked(tl
          ? 'Paumanhin, ang customer invoices at balanse para sa "' + safeTerm + '" ay hindi sakop ng ' + role + ' role.'
          : 'Access restricted: Customer invoice and balance queries are outside your ' + role + ' role scope.');
      }
      const wantsOpenOnly = /\b(utang|unpaid|balance|balanse|overdue|open|bayarin|hindi\s+pa\s+bayad)\b/i.test(ql);
      const useAccountingView = role === ROLES.ACCOUNTING && aiHasView(role, 'vw_AI_Accounting');
      const rows = getAllInvoiceBalances(st)
        .filter((b) => (b.CustomerName.toLowerCase().includes(termLow) || b.CustomerCode.toLowerCase().includes(termLow)) && (!wantsOpenOnly || b.RemainingBalance > 0))
        .sort((a, b) => b.DaysOverdue - a.DaysOverdue || b.RemainingBalance - a.RemainingBalance)
        .map((b) => {
          const d = b.DaysOverdue;
          let bucket = 'Current';
          if (d >= 1 && d <= 30) bucket = '1-30 Days';
          else if (d >= 31 && d <= 60) bucket = '31-60 Days';
          else if (d >= 61 && d <= 90) bucket = '61-90 Days';
          else if (d > 90) bucket = '90+ Days';
          return useAccountingView
            ? {
              InvoiceID: b.InvoiceID, InvoiceNo: b.InvoiceNo, DeliveryReceiptNo: b.DeliveryReceiptNo || null,
              CustomerCode: b.CustomerCode, CustomerName: b.CustomerName, SalesmanName: b.SalesmanName || null,
              DRDate: b.DRDate ? toIsoDate(b.DRDate) : null, InvoiceDate: toIsoDate(b.InvoiceDate), DueDate: toIsoDate(b.DueDate),
              TotalAmount: Number(b.TotalAmount), PaidTotal: b.PaidTotal, WithholdingTotal: b.WithholdingTotal,
              RemainingBalance: b.RemainingBalance, DaysOverdue: b.DaysOverdue, AgingBucket: bucket, PaymentStatus: b.PaymentStatus
            }
            : {
              InvoiceID: b.InvoiceID, InvoiceNo: b.InvoiceNo, DeliveryReceiptNo: b.DeliveryReceiptNo || null,
              CustomerCode: b.CustomerCode, CustomerName: b.CustomerName, DeliveryAddress: b.DeliveryAddress || null,
              SalesmanName: b.SalesmanName || null, DRDate: b.DRDate ? toIsoDate(b.DRDate) : null,
              InvoiceDate: toIsoDate(b.InvoiceDate), DueDate: toIsoDate(b.DueDate), TotalAmount: Number(b.TotalAmount),
              InvoiceWithholdingTax: b.InvoiceWithholdingTax, PaidTotal: b.PaidTotal, WithholdingTotal: b.WithholdingTotal,
              RemainingBalance: b.RemainingBalance, DaysOverdue: b.DaysOverdue, PaymentStatus: b.PaymentStatus
            };
        });
      const openClause = wantsOpenOnly ? ' AND RemainingBalance > 0' : '';
      const sql = useAccountingView
        ? "SELECT TOP (25) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerCode, CustomerName, SalesmanName, DRDate, InvoiceDate, DueDate, TotalAmount, PaidTotal, WithholdingTotal, RemainingBalance, DaysOverdue, AgingBucket, PaymentStatus FROM dbo.vw_AI_Accounting WHERE (CustomerName LIKE N'%" + safeTerm + "%' OR CustomerCode LIKE N'%" + safeTerm + "%')" + openClause + ' ORDER BY DaysOverdue DESC, RemainingBalance DESC'
        : "SELECT TOP (25) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerCode, CustomerName, DeliveryAddress, SalesmanName, DRDate, InvoiceDate, DueDate, TotalAmount, InvoiceWithholdingTax, PaidTotal, WithholdingTotal, RemainingBalance, DaysOverdue, PaymentStatus FROM dbo.vw_AI_Invoices WHERE (CustomerName LIKE N'%" + safeTerm + "%' OR CustomerCode LIKE N'%" + safeTerm + "%')" + openClause + ' ORDER BY DaysOverdue DESC, InvoiceDate DESC';
      const totalBal = round2(rows.reduce((s, r) => s + r.RemainingBalance, 0));
      const totalInv = round2(rows.reduce((s, r) => s + r.TotalAmount, 0));
      const summary = !rows.length
        ? (wantsOpenOnly
          ? (tl ? 'Walang natitirang balanse (utang) na nahanap para sa "' + safeTerm + '".' : 'No open unpaid balances were found for "' + safeTerm + '".')
          : (tl ? 'Walang nahanap na invoice para sa "' + safeTerm + '".' : 'No invoices found matching "' + safeTerm + '".'))
        : (wantsOpenOnly
          ? (tl ? 'Ang "' + safeTerm + '" ay may ' + rows.length + ' open invoice na may kabuuang natitirang balanse (utang) na ' + fmtPhp(totalBal) + '. I-click ang row para buksan ang invoice.' : '"' + safeTerm + '" has ' + rows.length + ' open invoice(s) with a total remaining balance of ' + fmtPhp(totalBal) + '. Click any row to open.')
          : (tl ? 'May ' + rows.length + ' invoice para sa "' + safeTerm + '" (Total: ' + fmtPhp(totalInv) + ', Natitirang Balanse: ' + fmtPhp(totalBal) + ').' : 'Found ' + rows.length + ' invoice(s) for "' + safeTerm + '" (Total Invoiced: ' + fmtPhp(totalInv) + ', Remaining Balance: ' + fmtPhp(totalBal) + ').'));
      return respondData(sql, rows, summary, { type: 'invoice', idField: 'InvoiceID' }, filterNavActions(role, [
        { screen: 'receivables', label: 'Open Receivables' },
        { screen: 'invoices', label: 'Open Sales Invoices' },
        { screen: 'customers', label: 'Open Customers' }
      ]));
    }

    // Step 5.6: Smart Dynamic Salesman Lookup
    let salesmanTerm = null;
    if (/\bcarlo(?:\s+m\.?)?(?:\s+dela\s+cruz)?\b/i.test(ql)) salesmanTerm = 'Carlo';
    else if (/\bjennylyn(?:\s+r\.?)?(?:\s+bautista)?\b/i.test(ql)) salesmanTerm = 'Jennylyn';
    else {
      const sm = q.match(/\b(?:salesman|agent)\s+(?:named\s+|is\s+|na\s+)?([a-z][a-z .-]{2,35})/i);
      if (sm) salesmanTerm = sanitizeAiSearchTerm(sm[1]);
    }
    if (salesmanTerm) {
      const smLow = salesmanTerm.toLowerCase();
      if (/\b(order|orders)\b/i.test(ql) && aiHasView(role, 'vw_AI_Orders')) {
        const rows = buildAiOrdersRows(st)
          .filter((o) => String(o.SalesmanName || '').toLowerCase().includes(smLow))
          .sort((a, b) => b.OrderDate.localeCompare(a.OrderDate))
          .map((o) => ({
            OrderID: o.OrderID, OrderNo: o.OrderNo, OrderDate: o.OrderDate, CustomerName: o.CustomerName,
            FulfillmentType: o.FulfillmentType, OrderStatus: o.OrderStatus, DeliveryAddress: o.DeliveryAddress,
            SalesmanName: o.SalesmanName, EstimatedSubtotal: o.EstimatedSubtotal, InvoiceNo: o.InvoiceNo
          }));
        const sql = "SELECT TOP (25) OrderID, OrderNo, OrderDate, CustomerName, FulfillmentType, OrderStatus, DeliveryAddress, SalesmanName, EstimatedSubtotal, InvoiceNo FROM dbo.vw_AI_Orders WHERE SalesmanName LIKE N'%" + salesmanTerm + "%' ORDER BY OrderDate DESC";
        const summary = tl ? 'May ' + rows.length + ' customer order na hawak ng salesman "' + salesmanTerm + '".' : 'Found ' + rows.length + ' customer order(s) handled by salesman "' + salesmanTerm + '".';
        return respondData(sql, rows, summary, { type: 'order', idField: 'OrderID' }, filterNavActions(role, [{ screen: 'orders', label: 'Open Orders' }]));
      }
      if (aiHasView(role, 'vw_AI_Invoices')) {
        const rows = getAllInvoiceBalances(st)
          .filter((b) => String(b.SalesmanName || '').toLowerCase().includes(smLow))
          .sort((a, b) => toIsoDate(b.InvoiceDate).localeCompare(toIsoDate(a.InvoiceDate)))
          .map((b) => ({
            InvoiceID: b.InvoiceID, InvoiceNo: b.InvoiceNo, DeliveryReceiptNo: b.DeliveryReceiptNo || null,
            CustomerName: b.CustomerName, DeliveryAddress: b.DeliveryAddress || null, SalesmanName: b.SalesmanName,
            InvoiceDate: toIsoDate(b.InvoiceDate), DueDate: toIsoDate(b.DueDate), TotalAmount: Number(b.TotalAmount),
            RemainingBalance: b.RemainingBalance, PaymentStatus: b.PaymentStatus
          }));
        const sql = "SELECT TOP (25) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerName, DeliveryAddress, SalesmanName, InvoiceDate, DueDate, TotalAmount, RemainingBalance, PaymentStatus FROM dbo.vw_AI_Invoices WHERE SalesmanName LIKE N'%" + salesmanTerm + "%' ORDER BY InvoiceDate DESC";
        const total = round2(rows.reduce((s, r) => s + r.TotalAmount, 0));
        const summary = tl ? 'May ' + rows.length + ' Sales Invoice na naka-assign kay "' + salesmanTerm + '" (Total: ' + fmtPhp(total) + ').' : 'Found ' + rows.length + ' Sales Invoice(s) assigned to salesman "' + salesmanTerm + '" totaling ' + fmtPhp(total) + '.';
        return respondData(sql, rows, summary, { type: 'invoice', idField: 'InvoiceID' }, filterNavActions(role, [
          { screen: 'invoices', label: 'Open Sales Invoices' },
          { screen: 'receivables', label: 'Open Receivables' }
        ]));
      }
      return respondBlocked(tl
        ? 'Paumanhin, ang salesman sales/invoice records ay hindi sakop ng ' + role + ' role.'
        : 'Access restricted: Salesman order and invoice records are outside your ' + role + ' role scope.');
    }

    // Step 5.7: Billing Disputes
    if (/\b(dispute|disputes|reklamo|complaint|credit\s+memo|debit\s+memo|adjustment\s+memo|memos?)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_AI_Disputes')) {
        return respondBlocked('Billing dispute and memo query views are restricted to Accounting Staff and Admin / Management (your role: ' + role + ').');
      }
      const onlyOpen = /\b(open|bukas|unresolved|pending|active)\b/i.test(ql);
      const rows = st.BillingDispute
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
      const sql = onlyOpen
        ? "SELECT TOP (50) DisputeID, InvoiceID, InvoiceNo, CustomerName, DisputeType, [Description], DisputeStatus, DateFiled, LinkedMemoCount, CreditMemoTotal, DebitMemoTotal FROM dbo.vw_AI_Disputes WHERE DisputeStatus = N'Open' ORDER BY DateFiled DESC"
        : 'SELECT TOP (50) DisputeID, InvoiceID, InvoiceNo, CustomerName, DisputeType, [Description], DisputeStatus, DateFiled, DateResolved, LinkedMemoCount, CreditMemoTotal, DebitMemoTotal FROM dbo.vw_AI_Disputes ORDER BY DateFiled DESC';
      const summary = rows.length === 0
        ? (tl ? 'Walang nahanap na billing dispute.' : 'No matching billing disputes were found.')
        : (tl ? 'May ' + rows.length + ' billing dispute na nahanap. I-click ang row para buksan.' : 'Found ' + rows.length + ' billing dispute(s). Click any row to inspect details.');
      return respondData(sql, rows, summary, { type: 'dispute', idField: 'DisputeID' }, filterNavActions(role, [
        { screen: 'disputes', label: 'Open Disputes' }
      ]));
    }

    // Step 5.8: Payments, BIR 2307 EWT & Payment Methods
    if (/\b(payment|payments|ewt|withholding|2307|collection|collections|nakolekta|binayaran|nagbayad|pdc|post[\s-]?dated|dated\s+check|gcash|maya|bank\s+transfer)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_AI_Payments')) {
        return respondBlocked('Payment and EWT collection views are restricted to Accounting Staff and Admin / Management (your role: ' + role + ').');
      }
      if (/\b(ewt|withholding|2307)\b/i.test(ql) && /\binvoices?\b/i.test(ql) && !/\b(payment|payments|collection)\b/i.test(ql) && aiHasView(role, 'vw_AI_Invoices')) {
        const rows = getAllInvoiceBalances(st)
          .filter((b) => b.WithholdingTotal > 0)
          .sort((a, b) => toIsoDate(b.InvoiceDate).localeCompare(toIsoDate(a.InvoiceDate)))
          .map((b) => ({
            InvoiceID: b.InvoiceID, InvoiceNo: b.InvoiceNo, DeliveryReceiptNo: b.DeliveryReceiptNo || null,
            CustomerName: b.CustomerName, SalesmanName: b.SalesmanName || null, InvoiceDate: toIsoDate(b.InvoiceDate),
            DueDate: toIsoDate(b.DueDate), Subtotal: Number(b.Subtotal), TotalAmount: Number(b.TotalAmount),
            InvoiceWithholdingTax: b.InvoiceWithholdingTax, PaymentWithholdingTotal: b.PaymentWithholdingTotal,
            WithholdingTotal: b.WithholdingTotal, RemainingBalance: b.RemainingBalance, PaymentStatus: b.PaymentStatus
          }));
        const sql = 'SELECT TOP (50) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerName, SalesmanName, InvoiceDate, DueDate, Subtotal, TotalAmount, InvoiceWithholdingTax, PaymentWithholdingTotal, WithholdingTotal, RemainingBalance, PaymentStatus FROM dbo.vw_AI_Invoices WHERE WithholdingTotal > 0 ORDER BY InvoiceDate DESC';
        const ewtSum = round2(rows.reduce((s, r) => s + r.WithholdingTotal, 0));
        const summary = tl
          ? 'May ' + rows.length + ' Sales Invoice na may 1% EWT (BIR 2307) — kabuuang withholding tax: ' + fmtPhp(ewtSum) + '.'
          : 'Found ' + rows.length + ' Sales Invoice(s) with 1% EWT (BIR 2307) totaling ' + fmtPhp(ewtSum) + '.';
        return respondData(sql, rows, summary, { type: 'invoice', idField: 'InvoiceID' }, filterNavActions(role, [
          { screen: 'receivables', label: 'Open Receivables' },
          { screen: 'invoices', label: 'Open Sales Invoices' }
        ]));
      }

      let whereSql = '';
      let pmFilterFn = () => true;
      if (/\b(ewt|withholding|2307)\b/i.test(ql)) {
        whereSql = "WHERE (WithholdingTax > 0 OR ReferenceNo LIKE N'%2307%' OR ReferenceNo LIKE N'%EWT%')";
        pmFilterFn = (p) => Number(p.WithholdingTax || 0) > 0 || /2307|ewt/i.test(String(p.ReferenceNo || ''));
      } else if (/\b(pdc|post[\s-]?dated)\b/i.test(ql)) {
        whereSql = "WHERE PaymentMethod = N'PDC'";
        pmFilterFn = (p) => p.PaymentMethod === 'PDC';
      } else if (/\b(gcash|maya)\b/i.test(ql)) {
        whereSql = "WHERE PaymentMethod = N'GCash/Maya'";
        pmFilterFn = (p) => p.PaymentMethod === 'GCash/Maya';
      } else if (/\bdated\s+check\b/i.test(ql)) {
        whereSql = "WHERE PaymentMethod = N'Dated Check'";
        pmFilterFn = (p) => p.PaymentMethod === 'Dated Check';
      } else if (/\bbank\s+transfer\b/i.test(ql)) {
        whereSql = "WHERE PaymentMethod = N'Bank Transfer'";
        pmFilterFn = (p) => p.PaymentMethod === 'Bank Transfer';
      }

      const rows = st.Payment
        .filter(pmFilterFn)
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
      const sql = 'SELECT TOP (50) PaymentID, PaymentDate, InvoiceID, InvoiceNo, CustomerName, AmountReceived, WithholdingTax, TotalApplied, PaymentMethod, ReferenceNo, RecordedByName FROM dbo.vw_AI_Payments ' + whereSql + ' ORDER BY PaymentDate DESC, PaymentID DESC';
      const cashSum = round2(rows.reduce((s, r) => s + r.AmountReceived, 0));
      const ewtSum = round2(rows.reduce((s, r) => s + r.WithholdingTax, 0));
      const summary = tl
        ? 'May ' + rows.length + ' payment record — kabuuang natanggap: ' + fmtPhp(cashSum) + ', kabuuang EWT (BIR 2307): ' + fmtPhp(ewtSum) + '.'
        : 'Found ' + rows.length + ' payment record(s) totaling ' + fmtPhp(cashSum) + ' received plus ' + fmtPhp(ewtSum) + ' in BIR 2307 withholding tax.';
      return respondData(sql, rows, summary, { type: 'invoice', idField: 'InvoiceID' }, filterNavActions(role, [
        { screen: 'receivables', label: 'Open Receivables' }
      ]));
    }

    // Step 5.9: Receivables Aging Breakdown by Bucket
    if (/\b(aging|ageing|bucket|buckets)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_ReceivablesAging')) {
        return respondBlocked('Receivables aging report views are restricted to Accounting Staff and Admin / Management (your role: ' + role + ').');
      }
      const aging = getReceivablesAgingRows(st);
      const map = new Map();
      for (const r of aging) {
        if (!map.has(r.AgingBucket)) map.set(r.AgingBucket, { AgingBucket: r.AgingBucket, InvoiceCount: 0, TotalRemainingBalance: 0 });
        const e = map.get(r.AgingBucket);
        e.InvoiceCount += 1;
        e.TotalRemainingBalance = round2(e.TotalRemainingBalance + r.RemainingBalance);
      }
      const rows = Array.from(map.values()).sort((a, b) => b.TotalRemainingBalance - a.TotalRemainingBalance);
      const sql = 'SELECT AgingBucket, COUNT(*) AS InvoiceCount, SUM(RemainingBalance) AS TotalRemainingBalance FROM dbo.vw_ReceivablesAging GROUP BY AgingBucket ORDER BY TotalRemainingBalance DESC';
      const total = round2(rows.reduce((s, r) => s + r.TotalRemainingBalance, 0));
      const summary = tl
        ? 'Receivables aging summary sa ' + rows.length + ' bucket — kabuuang open balance: ' + fmtPhp(total) + '.'
        : 'Receivables aging breakdown across ' + rows.length + ' active bucket(s), totaling ' + fmtPhp(total) + ' in open receivables.';
      return respondData(sql, rows, summary, { type: null, idField: null }, filterNavActions(role, [
        { screen: 'receivables', label: 'Open Receivables' }
      ]));
    }

    // Step 5.10: Overdue Invoices / Utang na lampas N days
    const dt = extractDaysThreshold(ql);
    if (dt !== null || /\b(overdue|past\s*due|lampas|lagpas|delinquent|late\s+invoice|late\s+payment|pinakamatagal)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_AI_Invoices')) {
        return respondBlocked('Overdue invoice views are not authorized for role "' + role + '".');
      }
      const minDays = dt !== null ? dt : 0;
      const useAging = aiHasView(role, 'vw_ReceivablesAging');
      const sourceRows = useAging ? getReceivablesAgingRows(st) : getAllInvoiceBalances(st).filter((b) => b.RemainingBalance > 0);
      const rows = sourceRows
        .filter((b) => b.DaysOverdue > minDays)
        .sort((a, b) => b.DaysOverdue - a.DaysOverdue || b.RemainingBalance - a.RemainingBalance)
        .map((b) => {
          if (useAging) {
            return {
              InvoiceID: b.InvoiceID, InvoiceNo: b.InvoiceNo, DeliveryReceiptNo: b.DeliveryReceiptNo || null,
              CustomerID: b.CustomerID, CustomerName: b.CustomerName, DRDate: b.DRDate ? toIsoDate(b.DRDate) : null,
              DueDate: toIsoDate(b.DueDate), TotalAmount: Number(b.TotalAmount), WithholdingTotal: b.WithholdingTotal,
              RemainingBalance: b.RemainingBalance, DaysOverdue: b.DaysOverdue, AgingBucket: b.AgingBucket, PaymentStatus: b.PaymentStatus
            };
          }
          return {
            InvoiceID: b.InvoiceID, InvoiceNo: b.InvoiceNo, DeliveryReceiptNo: b.DeliveryReceiptNo || null,
            CustomerID: b.CustomerID, CustomerName: b.CustomerName, SalesmanName: b.SalesmanName || null,
            DRDate: b.DRDate ? toIsoDate(b.DRDate) : null, DueDate: toIsoDate(b.DueDate),
            TotalAmount: Number(b.TotalAmount), WithholdingTotal: b.WithholdingTotal,
            RemainingBalance: b.RemainingBalance, DaysOverdue: b.DaysOverdue, PaymentStatus: b.PaymentStatus
          };
        });
      const sql = useAging
        ? 'SELECT TOP (50) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerID, CustomerName, DRDate, DueDate, TotalAmount, WithholdingTotal, RemainingBalance, DaysOverdue, AgingBucket, PaymentStatus FROM dbo.vw_ReceivablesAging WHERE DaysOverdue > ' + minDays + ' ORDER BY DaysOverdue DESC, RemainingBalance DESC'
        : 'SELECT TOP (50) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerID, CustomerName, SalesmanName, DRDate, DueDate, TotalAmount, WithholdingTotal, RemainingBalance, DaysOverdue, PaymentStatus FROM dbo.vw_AI_Invoices WHERE RemainingBalance > 0 AND DaysOverdue > ' + minDays + ' ORDER BY DaysOverdue DESC, RemainingBalance DESC';
      const totalBal = round2(rows.reduce((s, r) => s + r.RemainingBalance, 0));
      const summary = rows.length === 0
        ? (tl ? 'Walang invoice na lampas ' + minDays + ' araw na overdue.' : 'No invoices found overdue by more than ' + minDays + ' day(s).')
        : (tl ? 'May ' + rows.length + ' overdue invoice' + (minDays > 0 ? ' na lampas ' + minDays + ' araw' : '') + ' na may kabuuang balance na ' + fmtPhp(totalBal) + '. I-click ang row para buksan ang invoice.' : 'Found ' + rows.length + ' overdue invoice(s)' + (minDays > 0 ? ' past ' + minDays + ' days' : '') + ' with a combined remaining balance of ' + fmtPhp(totalBal) + '. Click any row to open the invoice.');
      return respondData(sql, rows, summary, { type: 'invoice', idField: 'InvoiceID' }, filterNavActions(role, [
        { screen: 'receivables', label: 'Open Receivables' },
        { screen: 'invoices', label: 'Open Sales Invoices' }
      ]));
    }

    // Step 5.11: Unpaid Balances / Open Receivables
    if (/\b(utang|unpaid|receivable|receivables|balanse|balance|collectible|hindi\s+pa\s+bayad|bayarin|partially\s+paid|open\s+invoice)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_AI_Invoices')) {
        return respondBlocked('Receivables and unpaid balance views are not authorized for role "' + role + '".');
      }
      const rows = getAllInvoiceBalances(st)
        .filter((b) => b.RemainingBalance > 0)
        .sort((a, b) => b.DaysOverdue - a.DaysOverdue || b.RemainingBalance - a.RemainingBalance)
        .map((b) => ({
          InvoiceID: b.InvoiceID, InvoiceNo: b.InvoiceNo, DeliveryReceiptNo: b.DeliveryReceiptNo || null,
          CustomerID: b.CustomerID, CustomerName: b.CustomerName, SalesmanName: b.SalesmanName || null,
          DRDate: b.DRDate ? toIsoDate(b.DRDate) : null, InvoiceDate: toIsoDate(b.InvoiceDate), DueDate: toIsoDate(b.DueDate),
          TotalAmount: Number(b.TotalAmount), InvoiceWithholdingTax: b.InvoiceWithholdingTax, PaidTotal: b.PaidTotal,
          WithholdingTotal: b.WithholdingTotal, RemainingBalance: b.RemainingBalance, DaysOverdue: b.DaysOverdue, PaymentStatus: b.PaymentStatus
        }));
      const sql = 'SELECT TOP (50) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerID, CustomerName, SalesmanName, DRDate, InvoiceDate, DueDate, TotalAmount, InvoiceWithholdingTax, PaidTotal, WithholdingTotal, RemainingBalance, DaysOverdue, PaymentStatus FROM dbo.vw_AI_Invoices WHERE RemainingBalance > 0 ORDER BY DaysOverdue DESC, RemainingBalance DESC';
      const totalBal = round2(rows.reduce((s, r) => s + r.RemainingBalance, 0));
      const summary = tl
        ? 'May ' + rows.length + ' invoice na may natitirang balanse (utang) — kabuuang balance: ' + fmtPhp(totalBal) + '.'
        : 'Found ' + rows.length + ' open invoice(s) with a total unpaid balance of ' + fmtPhp(totalBal) + '. Click any row to open the invoice.';
      return respondData(sql, rows, summary, { type: 'invoice', idField: 'InvoiceID' }, filterNavActions(role, [
        { screen: 'receivables', label: 'Open Receivables' },
        { screen: 'invoices', label: 'Open Sales Invoices' }
      ]));
    }

    // Step 5.12: Current Steel Price List
    if (/\b(price|prices|pricelist|price\s+list|presyo|halaga|per\s+kilo|per\s+kg|per\s+piece|per\s+pc|rate|weekly\s+price)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_CurrentPriceList')) {
        return respondBlocked('Approved Price List views are restricted to Admin / Management and Billing Clerk (your role: ' + role + ').');
      }
      const rows = getCurrentPriceList(st).map((p) => ({
        ItemID: p.ItemID, ItemCode: p.ItemCode, ItemName: p.ItemName, CategoryName: p.CategoryName,
        BillingUnit: p.BillingUnit, NominalSize: p.NominalSize, ScheduleGauge: p.ScheduleGauge, EndType: p.EndType,
        UnitPrice: p.UnitPrice, EffectiveDate: toIsoDate(p.EffectiveDate), StockQty: p.StockQty, ApprovedByName: p.ApprovedByName
      }));
      const sql = 'SELECT TOP (50) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, EndType, UnitPrice, EffectiveDate, StockQty, ApprovedByName FROM dbo.vw_CurrentPriceList ORDER BY CategoryName ASC, ItemCode ASC';
      const summary = tl
        ? 'Narito ang kasalukuyang aprubadong 12% VAT-inclusive unit prices (per Piece / per Kg) para sa ' + rows.length + ' aktibong produkto ng Mayer Steel.'
        : 'Showing current approved 12% VAT-inclusive unit prices (per Piece / per Kg) for ' + rows.length + ' active Mayer Steel product(s).';
      return respondData(sql, rows, summary, { type: 'item', idField: 'ItemID' }, filterNavActions(role, [
        { screen: 'price-list', label: 'Open Price List' }
      ]));
    }

    // Step 5.13: Pending / Customer Orders & Warehouse Releases
    if (/\b(order|orders|pending|confirmed|verified|released|releases|delivery|pickup|for\s+release|waiting\s+for\s+release|ready\s+to\s+invoice)\b/i.test(ql)) {
      if (role === ROLES.WAREHOUSE) {
        const rows = buildAiInventoryRows(st, true)
          .filter((x) => x.PendingOrderQty > 0)
          .sort((a, b) => b.PendingOrderQty - a.PendingOrderQty)
          .map((x) => ({
            ItemID: x.ItemID, ItemCode: x.ItemCode, ItemName: x.ItemName, CategoryName: x.CategoryName,
            BillingUnit: x.BillingUnit, NominalSize: x.NominalSize, StockQty: x.StockQty, ReorderLevel: x.ReorderLevel,
            PendingOrderQty: x.PendingOrderQty, ActiveBatchCount: x.ActiveBatchCount, OldestActiveBatchNo: x.OldestActiveBatchNo
          }));
        const sql = 'SELECT TOP (50) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, StockQty, ReorderLevel, PendingOrderQty, ActiveBatchCount, OldestActiveBatchNo FROM dbo.vw_AI_Warehouse WHERE PendingOrderQty > 0 ORDER BY PendingOrderQty DESC';
        const summary = tl
          ? 'May ' + rows.length + ' steel item na may pending order — kabuuang irerelease: ' + fmtDualUnitSummary(rows, 'PendingOrderQty') + '.'
          : 'Found ' + rows.length + ' steel item(s) with pending customer orders totaling ' + fmtDualUnitSummary(rows, 'PendingOrderQty') + '.';
        return respondData(sql, rows, summary, { type: 'item', idField: 'ItemID' }, filterNavActions(role, [
          { screen: 'inventory', label: 'Open Inventory' }
        ]));
      }
      if (!aiHasView(role, 'vw_AI_Orders')) {
        return respondBlocked('Customer order pipeline views are restricted to Billing Clerk and Admin / Management (your role: ' + role + ').');
      }
      let statusFilter = null;
      let whereClause = '';
      if (/\bpending\b/i.test(ql)) { statusFilter = ['Pending']; whereClause = "WHERE OrderStatus = N'Pending'"; }
      else if (/\breleased|releases\b/i.test(ql)) { statusFilter = ['Released']; whereClause = "WHERE OrderStatus = N'Released'"; }
      else if (/\bready\s+to\s+invoice\b/i.test(ql)) { statusFilter = ['Verified', 'Confirmed']; whereClause = "WHERE OrderStatus IN (N'Verified', N'Confirmed')"; }
      else if (/\bverified\b/i.test(ql)) { statusFilter = ['Verified']; whereClause = "WHERE OrderStatus = N'Verified'"; }
      else if (/\bconfirmed\b/i.test(ql)) { statusFilter = ['Confirmed']; whereClause = "WHERE OrderStatus = N'Confirmed'"; }

      const rows = buildAiOrdersRows(st)
        .filter((o) => !statusFilter || statusFilter.includes(o.OrderStatus))
        .sort((a, b) => b.OrderDate.localeCompare(a.OrderDate) || b.OrderID - a.OrderID)
        .map((o) => ({
          OrderID: o.OrderID, OrderNo: o.OrderNo, OrderDate: o.OrderDate, CustomerName: o.CustomerName,
          FulfillmentType: o.FulfillmentType, OrderStatus: o.OrderStatus, DeliveryAddress: o.DeliveryAddress,
          SalesmanName: o.SalesmanName, TotalOrderedQty: o.TotalOrderedQty, AvgDiscountPct: o.AvgDiscountPct,
          EstimatedSubtotal: o.EstimatedSubtotal, ReleaseCount: o.ReleaseCount, TotalVerifiedQty: o.TotalVerifiedQty,
          FlaggedMismatchCount: o.FlaggedMismatchCount, InvoiceCount: o.InvoiceCount, InvoiceNo: o.InvoiceNo
        }));
      const sql = 'SELECT TOP (50) OrderID, OrderNo, OrderDate, CustomerName, FulfillmentType, OrderStatus, DeliveryAddress, SalesmanName, TotalOrderedQty, AvgDiscountPct, EstimatedSubtotal, ReleaseCount, TotalVerifiedQty, FlaggedMismatchCount, InvoiceCount, InvoiceNo FROM dbo.vw_AI_Orders ' + whereClause + ' ORDER BY OrderDate DESC, OrderID DESC';
      const summary = tl
        ? 'May ' + rows.length + ' customer order na nahanap. I-click ang row para buksan ang order.'
        : 'Found ' + rows.length + ' matching customer order(s). Click any row to open the order details.';
      return respondData(sql, rows, summary, { type: 'order', idField: 'OrderID' }, filterNavActions(role, [
        { screen: 'orders', label: 'Open Orders' },
        { screen: 'verify-quantity', label: 'Open Verify Releases' }
      ]));
    }

    // Step 5.14: POS Sales & Revenue
    if (/\b(benta|sales|sale|pos|walk[\s-]?in|receipt|kita|revenue|magkano)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_AI_Sales')) {
        return respondBlocked('Sales and POS views are restricted to Billing Clerk and Admin / Management (your role: ' + role + ').');
      }
      const wantsToday = /\b(today|ngayon)\b/i.test(ql);
      const todayStr = todayIso();
      const cutoff30 = addDaysIso(todayStr, -30);
      const allSales = buildAiSalesRows(st)
        .sort((a, b) => b.SaleDate.localeCompare(a.SaleDate) || b.SaleID - a.SaleID);
      if (wantsToday && !/\bpos\b/i.test(ql)) {
        const rows = allSales.filter((s) => s.SaleDate >= cutoff30).map((s) => ({
          SaleID: s.SaleID, ReceiptNo: s.ReceiptNo, SaleDate: s.SaleDate, CustomerDisplayName: s.CustomerDisplayName,
          SalesmanName: s.SalesmanName, PaymentMethod: s.PaymentMethod, TotalQty: s.TotalQty, Subtotal: s.Subtotal,
          VATAmount: s.VATAmount, WithholdingTax: s.WithholdingTax, TotalAmount: s.TotalAmount, LinkedInvoiceNo: s.LinkedInvoiceNo
        }));
        const todayTotal = round2(rows.filter((r) => r.SaleDate === todayStr).reduce((s, r) => s + r.TotalAmount, 0));
        const recentTotal = round2(rows.reduce((s, r) => s + r.TotalAmount, 0));
        const sql = 'SELECT TOP (50) SaleID, ReceiptNo, SaleDate, CustomerDisplayName, SalesmanName, PaymentMethod, TotalQty, Subtotal, VATAmount, WithholdingTax, TotalAmount, LinkedInvoiceNo FROM dbo.vw_AI_Sales WHERE CAST(SaleDate AS DATE) >= DATEADD(DAY, -30, CAST(GETDATE() AS DATE)) ORDER BY SaleDate DESC';
        const summary = tl
          ? 'Benta ngayong araw: ' + fmtPhp(todayTotal) + '. Kabuuang POS sales sa nakaraang 30 araw (' + rows.length + ' transaksyon): ' + fmtPhp(recentTotal) + '.'
          : "Today's POS sales: " + fmtPhp(todayTotal) + '. Recent 30-day POS sales across ' + rows.length + ' transaction(s): ' + fmtPhp(recentTotal) + '.';
        return respondData(sql, rows, summary, { type: 'sale', idField: 'SaleID' }, filterNavActions(role, [
          { screen: 'pos', label: 'Open Point of Sale' },
          { screen: 'reports', label: 'Open Reports' }
        ]));
      }
      const rows = allSales.map((s) => ({
        SaleID: s.SaleID, ReceiptNo: s.ReceiptNo, SaleDate: s.SaleDate, CustomerDisplayName: s.CustomerDisplayName,
        SalesmanName: s.SalesmanName, PaymentMethod: s.PaymentMethod, TotalQty: s.TotalQty, Subtotal: s.Subtotal,
        VATAmount: s.VATAmount, WithholdingTax: s.WithholdingTax, TotalAmount: s.TotalAmount, LinkedInvoiceNo: s.LinkedInvoiceNo
      }));
      const sql = 'SELECT TOP (50) SaleID, ReceiptNo, SaleDate, CustomerDisplayName, SalesmanName, PaymentMethod, TotalQty, Subtotal, VATAmount, WithholdingTax, TotalAmount, LinkedInvoiceNo FROM dbo.vw_AI_Sales ORDER BY SaleDate DESC, SaleID DESC';
      const total = round2(rows.reduce((s, r) => s + r.TotalAmount, 0));
      const summary = tl
        ? 'May ' + rows.length + ' POS Sales Invoice na may kabuuang benta na ' + fmtPhp(total) + ' (VAT-inclusive).'
        : 'Showing ' + rows.length + ' POS Sales Invoice(s) totaling ' + fmtPhp(total) + ' (VAT-inclusive).';
      return respondData(sql, rows, summary, { type: 'sale', idField: 'SaleID' }, filterNavActions(role, [
        { screen: 'pos', label: 'Open Point of Sale' },
        { screen: 'reports', label: 'Open Reports' }
      ]));
    }

    // Step 5.15: Top Customers / VAT-Exempt Government Projects
    if (/\b(top\s+customer|customers?|kliyente|clients?|government|gov|peza|vat[\s-]?exempt)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_AI_Invoices')) {
        return respondBlocked('Customer billing summary views are not authorized for role "' + role + '".');
      }
      const vatExemptOnly = /\b(government|gov|peza|vat[\s-]?exempt)\b/i.test(ql);
      const balances = getAllInvoiceBalances(st);
      if (vatExemptOnly) {
        const useAdminView = aiHasView(role, 'vw_AI_Admin');
        const rows = balances
          .filter((b) => useAdminView ? b.IsVATExempt : Number(b.VATRate) === 0)
          .sort((a, b) => toIsoDate(b.InvoiceDate).localeCompare(toIsoDate(a.InvoiceDate)))
          .map((b) => ({
            InvoiceID: b.InvoiceID, InvoiceNo: b.InvoiceNo, DeliveryReceiptNo: b.DeliveryReceiptNo || null,
            CustomerID: b.CustomerID, CustomerCode: b.CustomerCode, CustomerName: b.CustomerName,
            SalesmanName: b.SalesmanName || null, VATRate: Number(b.VATRate), TotalAmount: Number(b.TotalAmount),
            InvoiceWithholdingTax: b.InvoiceWithholdingTax, RemainingBalance: b.RemainingBalance, PaymentStatus: b.PaymentStatus
          }));
        const sql = useAdminView
          ? 'SELECT TOP (50) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerID, CustomerCode, CustomerName, SalesmanName, VATRate, TotalAmount, InvoiceWithholdingTax, RemainingBalance, PaymentStatus FROM dbo.vw_AI_Admin WHERE IsVATExempt = 1 ORDER BY InvoiceDate DESC'
          : 'SELECT TOP (50) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerID, CustomerCode, CustomerName, SalesmanName, VATRate, TotalAmount, InvoiceWithholdingTax, RemainingBalance, PaymentStatus FROM dbo.vw_AI_Invoices WHERE VATRate = 0 ORDER BY InvoiceDate DESC';
        const summary = useAdminView
          ? 'Found ' + rows.length + ' VAT-Exempt (Government / Exempt) invoice record(s). Click any row to inspect.'
          : 'Found ' + rows.length + ' VAT-Exempt (0% VAT) invoice record(s). Click any row to inspect.';
        return respondData(sql, rows, summary, { type: 'invoice', idField: 'InvoiceID' }, filterNavActions(role, [
          { screen: 'reports', label: 'Open Reports' },
          { screen: 'customers', label: 'Open Customers' },
          { screen: 'invoices', label: 'Open Sales Invoices' }
        ]));
      }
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
      const rows = Array.from(custMap.values()).sort((a, b) => b.TotalInvoiced - a.TotalInvoiced);
      const sql = 'SELECT TOP (25) CustomerID, CustomerCode, CustomerName, COUNT(*) AS InvoiceCount, SUM(TotalAmount) AS TotalInvoiced, SUM(PaidTotal) AS TotalPaid, SUM(RemainingBalance) AS TotalRemainingBalance FROM dbo.vw_AI_Invoices GROUP BY CustomerID, CustomerCode, CustomerName ORDER BY TotalInvoiced DESC';
      const total = round2(rows.reduce((s, r) => s + r.TotalInvoiced, 0));
      const summary = tl
        ? 'Narito ang ' + rows.length + ' customer na naka-rank ayon sa kabuuang invoice (' + fmtPhp(total) + ').'
        : 'Showing ' + rows.length + ' customer(s) ranked by total invoiced volume (' + fmtPhp(total) + '). Click any row to open customer details.';
      return respondData(sql, rows, summary, { type: 'customer', idField: 'CustomerID' }, filterNavActions(role, [
        { screen: 'customers', label: 'Open Customers' },
        { screen: 'receivables', label: 'Open Receivables' }
      ]));
    }

    // Step 5.16: General Steel Inventory / Stock Levels
    if (asksInventory) {
      const useWarehouseView = role === ROLES.WAREHOUSE;
      const rows = buildAiInventoryRows(st, useWarehouseView)
        .sort((a, b) => a.StockQty - b.StockQty)
        .map((x) => useWarehouseView
          ? {
            ItemID: x.ItemID, ItemCode: x.ItemCode, ItemName: x.ItemName, CategoryName: x.CategoryName,
            BillingUnit: x.BillingUnit, NominalSize: x.NominalSize, ScheduleGauge: x.ScheduleGauge,
            EndType: x.EndType, LengthM: x.LengthM, StandardWeightKg: x.StandardWeightKg,
            StockQty: x.StockQty, ReorderLevel: x.ReorderLevel, StockStatus: x.StockStatus,
            ActiveBatchCount: x.ActiveBatchCount, OldestActiveBatchNo: x.OldestActiveBatchNo
          }
          : {
            ItemID: x.ItemID, ItemCode: x.ItemCode, ItemName: x.ItemName, CategoryName: x.CategoryName,
            BillingUnit: x.BillingUnit, NominalSize: x.NominalSize, ScheduleGauge: x.ScheduleGauge,
            StockQty: x.StockQty, ReorderLevel: x.ReorderLevel, StockStatus: x.StockStatus,
            ActiveBatchCount: x.ActiveBatchCount, CurrentUnitPrice: x.CurrentUnitPrice, EstimatedStockValue: x.EstimatedStockValue
          });
      const sql = useWarehouseView
        ? 'SELECT TOP (50) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, EndType, LengthM, StandardWeightKg, StockQty, ReorderLevel, StockStatus, ActiveBatchCount, OldestActiveBatchNo FROM dbo.vw_AI_Warehouse WHERE IsActive = 1 ORDER BY StockQty ASC'
        : 'SELECT TOP (50) ItemID, ItemCode, ItemName, CategoryName, BillingUnit, NominalSize, ScheduleGauge, StockQty, ReorderLevel, StockStatus, ActiveBatchCount, CurrentUnitPrice, EstimatedStockValue FROM dbo.vw_AI_Inventory WHERE IsActive = 1 ORDER BY StockQty ASC';
      const summary = tl
        ? 'May ' + rows.length + ' aktibong steel item sa imbentaryo na may kabuuang stock na ' + fmtDualUnitSummary(rows, 'StockQty') + '.'
        : 'Showing ' + rows.length + ' active steel item(s) totaling ' + fmtDualUnitSummary(rows, 'StockQty') + ' on hand.';
      return respondData(sql, rows, summary, { type: 'item', idField: 'ItemID' }, filterNavActions(role, [
        { screen: 'inventory', label: 'Open Inventory' },
        { screen: 'price-list', label: 'Open Price List' }
      ]));
    }

    // Step 5.17: General Invoices
    if (/\b(invoice|invoices|resibo|bill|billing|singil)\b/i.test(ql)) {
      if (!aiHasView(role, 'vw_AI_Invoices')) {
        return respondBlocked('Invoice query views are not authorized for role "' + role + '".');
      }
      const rows = getAllInvoiceBalances(st)
        .sort((a, b) => toIsoDate(b.InvoiceDate).localeCompare(toIsoDate(a.InvoiceDate)) || b.InvoiceID - a.InvoiceID)
        .map((b) => ({
          InvoiceID: b.InvoiceID, InvoiceNo: b.InvoiceNo, DeliveryReceiptNo: b.DeliveryReceiptNo || null,
          CustomerID: b.CustomerID, CustomerName: b.CustomerName, DeliveryAddress: b.DeliveryAddress || null,
          SalesmanName: b.SalesmanName || null, DRDate: b.DRDate ? toIsoDate(b.DRDate) : null,
          InvoiceDate: toIsoDate(b.InvoiceDate), DueDate: toIsoDate(b.DueDate), TotalAmount: Number(b.TotalAmount),
          InvoiceWithholdingTax: b.InvoiceWithholdingTax, PaidTotal: b.PaidTotal, WithholdingTotal: b.WithholdingTotal,
          RemainingBalance: b.RemainingBalance, DaysOverdue: b.DaysOverdue, PaymentStatus: b.PaymentStatus
        }));
      const sql = 'SELECT TOP (50) InvoiceID, InvoiceNo, DeliveryReceiptNo, CustomerID, CustomerName, DeliveryAddress, SalesmanName, DRDate, InvoiceDate, DueDate, TotalAmount, InvoiceWithholdingTax, PaidTotal, WithholdingTotal, RemainingBalance, DaysOverdue, PaymentStatus FROM dbo.vw_AI_Invoices ORDER BY InvoiceDate DESC, InvoiceID DESC';
      const total = round2(rows.reduce((s, r) => s + r.TotalAmount, 0));
      const summary = tl
        ? 'Narito ang ' + rows.length + ' Sales Invoice (kabuuang halaga: ' + fmtPhp(total) + '). I-click ang row para buksan.'
        : 'Showing ' + rows.length + ' Sales Invoice(s) totaling ' + fmtPhp(total) + '. Click any row to open.';
      return respondData(sql, rows, summary, { type: 'invoice', idField: 'InvoiceID' }, filterNavActions(role, [
        { screen: 'invoices', label: 'Open Sales Invoices' },
        { screen: 'receivables', label: 'Open Receivables' }
      ]));
    }

    // Step 6: Zero Dead-End Role-Scoped Guidance Fallback
    const starters = (AI_STARTERS[role] || AI_STARTERS[ROLES.ADMIN]).slice(0, 3);
    const guidanceText = tl
      ? 'Narito ang mga pwedeng kong maitulong sa iyo bilang ' + role + '. Maaari kang magtanong ng step-by-step guide (hal. "Paano...", "Saan...") o live data lookup tulad ng:\n• ' + starters.join('\n• ') + '\n\nO pumunta nang direkta sa mga screen mo gamit ang mga button sa ibaba:'
      : 'Here is how I can help you as ' + role + '. You can ask step-by-step how-to questions ("How to...", "Where is...") or live data lookups such as:\n• ' + starters.join('\n• ') + '\n\nOr jump straight to your main workspaces below:';
    return respondNav('role_guidance', guidanceText, getDefaultNavActionsForRole(role));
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
          if (q && !(o.OrderNo.toLowerCase().includes(q) || o.CustomerName.toLowerCase().includes(q) || o.CustomerCode.toLowerCase().includes(q) || String(o.InvoiceNo || '').toLowerCase().includes(q) || String(o.DeliveryAddress || '').toLowerCase().includes(q) || String(o.SalesmanName || '').toLowerCase().includes(q))) return false;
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
        const deliveryAddress = cleanStr(pick(b, 'DeliveryAddress', 'deliveryAddress'), 255);
        const salesmanName = cleanStr(pick(b, 'SalesmanName', 'salesmanName'), 100);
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
          if (steelItem.BillingUnit === 'Piece' && !Number.isInteger(qty)) {
            return resp(400, { error: 'Quantity for Piece-billed item "' + steelItem.ItemCode + '" must be a whole number of pieces.' });
          }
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
          DeliveryAddress: deliveryAddress,
          SalesmanName: salesmanName,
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
        logAudit(st, user.userId, 'CustomerOrder', orderId, 'Insert', null, { OrderNo: orderNo, CustomerID: cid, DeliveryAddress: deliveryAddress, SalesmanName: salesmanName, OrderEstimate: orderEstimate, CreditLimitExceeded: exceeded });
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
        if (o.Status !== 'Pending') return resp(400, { error: 'Only Pending orders can be cancelled before warehouse release.' });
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
          if (s.BillingUnit === 'Piece' && !Number.isInteger(reportedQty)) {
            return resp(400, { error: 'Release quantity for Piece-billed item "' + (s.ItemCode || 'Item') + '" must be a whole number of pieces.' });
          }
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
          if (s.BillingUnit === 'Piece' && !Number.isInteger(drQty)) {
            return resp(400, { error: 'Delivery Receipt quantity for Piece-billed item "' + (s.ItemCode || 'Item') + '" must be a whole number of pieces.' });
          }
          if (hasExplicit && s.BillingUnit === 'Piece' && !Number.isInteger(explicitVer)) {
            return resp(400, { error: 'Verified quantity for Piece-billed item "' + (s.ItemCode || 'Item') + '" must be a whole number of pieces.' });
          }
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
          if (s.BillingUnit === 'Piece' && !Number.isInteger(drQty)) {
            return resp(400, { error: 'Delivery Receipt quantity for Piece-billed item "' + (s.ItemCode || 'Item') + '" must be a whole number of pieces.' });
          }
          if (hasExplicit && s.BillingUnit === 'Piece' && !Number.isInteger(explicitVer)) {
            return resp(400, { error: 'Verified quantity for Piece-billed item "' + (s.ItemCode || 'Item') + '" must be a whole number of pieces.' });
          }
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
            if (q && !(i.InvoiceNo.toLowerCase().includes(q) || i.CustomerName.toLowerCase().includes(q) || i.CustomerCode.toLowerCase().includes(q) || String(i.DeliveryReceiptNo || '').toLowerCase().includes(q) || String(i.OrderNo || '').toLowerCase().includes(q) || String(i.ReceiptNo || '').toLowerCase().includes(q) || String(i.DeliveryAddress || '').toLowerCase().includes(q) || String(i.SalesmanName || '').toLowerCase().includes(q))) return false;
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
          if (!rels.length) return resp(400, { error: 'Cannot issue invoice: no warehouse release exists for this order.' });
          const uninvoicedRels = rels.filter((wr) => !st.Invoice.some((i) => i.ReleaseID === wr.ReleaseID));
          if (!uninvoicedRels.length) return resp(409, { error: 'All delivery receipts for Order ' + ord.OrderNo + ' have already been invoiced.' });

          const verifiedUninvoiced = uninvoicedRels.filter((wr) => {
            const ris = st.ReleaseItem.filter((ri) => ri.ReleaseID === wr.ReleaseID);
            return ris.length > 0 && ris.every((ri) => ri.VerifiedKg !== null && Number(ri.VerifiedKg) > 0 && !ri.IsFlagged);
          });
          if (verifiedUninvoiced.length > 1) {
            return resp(400, { error: 'Order ' + ord.OrderNo + ' has ' + verifiedUninvoiced.length + ' verified uninvoiced delivery receipts. Specify releaseId to invoice one DR at a time.' });
          }
          if (verifiedUninvoiced.length === 0) {
            return resp(400, { error: 'Cannot issue invoice: warehouse release still requires quantity/weight verification with zero flags.' });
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
          return resp(400, { error: 'All release items on this DR must have verified quantities with zero flags before invoicing.' });
        }

        const cust = st.Customer.find((c) => c.CustomerID === order.CustomerID);
        const invoiceDate = cleanStr(pick(b, 'InvoiceDate', 'invoiceDate'), 10) || todayIso();
        const rawDeliveryAddress = pick(b, 'deliveryAddress', 'DeliveryAddress');
        const rawSalesmanName = pick(b, 'salesmanName', 'SalesmanName');
        const deliveryAddress = rawDeliveryAddress !== undefined && rawDeliveryAddress !== null
          ? cleanStr(rawDeliveryAddress, 255)
          : (order.DeliveryAddress || null);
        const salesmanName = rawSalesmanName !== undefined && rawSalesmanName !== null
          ? cleanStr(rawSalesmanName, 100)
          : (order.SalesmanName || null);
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
          DeliveryAddress: deliveryAddress,
          SalesmanName: salesmanName,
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
        return resp(403, { error: 'Issued invoices are immutable and cannot be modified or deleted. Issue a Credit or Debit Memo instead.' });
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
        if (fromDate && !isValidIsoDate(fromDate)) {
          return resp(400, { error: 'Invalid "from" date. Use YYYY-MM-DD.' });
        }
        if (toDate && !isValidIsoDate(toDate)) {
          return resp(400, { error: 'Invalid "to" date. Use YYYY-MM-DD.' });
        }
        if (fromDate && toDate && fromDate > toDate) {
          return resp(400, { error: 'Start date ("from") cannot be later than end date ("to").' });
        }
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
        if (totalApplied > curBal.RemainingBalance + 0.001) {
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
        if (fromDate && !isValidIsoDate(fromDate)) {
          return resp(400, { error: 'Invalid "from" date. Use YYYY-MM-DD.' });
        }
        if (toDate && !isValidIsoDate(toDate)) {
          return resp(400, { error: 'Invalid "to" date. Use YYYY-MM-DD.' });
        }
        if (fromDate && toDate && fromDate > toDate) {
          return resp(400, { error: 'Start date ("from") cannot be later than end date ("to").' });
        }

        const sales = st.Sale.map((s) => {
          const c = s.CustomerID ? st.Customer.find((x) => x.CustomerID === s.CustomerID) : null;
          const items = st.SaleItem.filter((si) => si.SaleID === s.SaleID);
          const inv = st.Invoice.find((i) => i.SaleID === s.SaleID);
          const totalQty = round3(items.reduce((sum, x) => sum + Number(x.WeightKg || 0), 0));
          const wht = round2(Number(s.WithholdingTax || 0));
          const customerDisplayName = c ? c.CustomerName : (s.WalkInCustomerName || 'Walk-In Customer');
          return {
            ...s,
            WalkInCustomerName: s.WalkInCustomerName || null,
            SalesmanName: s.SalesmanName || null,
            WithholdingTax: wht,
            NetDue: round2(Number(s.TotalAmount) - wht),
            CustomerCode: c ? c.CustomerCode : 'WALK-IN',
            CustomerName: customerDisplayName,
            CustomerDisplayName: customerDisplayName,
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
            if (q && !(s.ReceiptNo.toLowerCase().includes(q) || s.CustomerName.toLowerCase().includes(q) || s.CustomerCode.toLowerCase().includes(q) || String(s.WalkInCustomerName || '').toLowerCase().includes(q) || String(s.SalesmanName || '').toLowerCase().includes(q) || String(s.LinkedInvoiceNo || '').toLowerCase().includes(q))) return false;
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
        const customerDisplayName = c ? c.CustomerName : (s.WalkInCustomerName || 'Walk-In Customer');
        const resolvedAddress = c ? c.Address : (s.WalkInCustomerAddress || null);
        const resolvedTin = c ? c.TIN : (s.WalkInCustomerTIN || null);
        return resp(200, {
          sale: {
            ...s,
            WalkInCustomerName: s.WalkInCustomerName || null,
            SalesmanName: s.SalesmanName || null,
            WithholdingTax: wht,
            NetDue: round2(Number(s.TotalAmount) - wht),
            CustomerCode: c ? c.CustomerCode : 'WALK-IN',
            CustomerName: customerDisplayName,
            CustomerDisplayName: customerDisplayName,
            CustomerAddress: resolvedAddress,
            CustomerTIN: resolvedTin,
            TIN: resolvedTin,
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
          if (steelItem.BillingUnit === 'Piece' && !Number.isInteger(qty)) {
            return resp(400, { error: 'Quantity for Piece-billed item "' + steelItem.ItemCode + '" must be a whole number of pieces.' });
          }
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
        const receiptNo = nextSeqCode(st.Sale, 'ReceiptNo', 'SI-POS-' + today.slice(0, 4) + '-');
        const walkInCustomerName = cleanStr(pick(b, 'walkInCustomerName', 'WalkInCustomerName'), 150);
        const salesmanName = cleanStr(pick(b, 'salesmanName', 'SalesmanName'), 100);
        const effectiveWalkInName = cust ? null : walkInCustomerName;
        const customerDisplayName = cust ? cust.CustomerName : (effectiveWalkInName || 'Walk-In Customer');
        const sale = {
          SaleID: saleId,
          ReceiptNo: receiptNo,
          CustomerID: cid,
          WalkInCustomerName: effectiveWalkInName,
          SalesmanName: salesmanName,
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
            DeliveryAddress: null,
            SalesmanName: salesmanName,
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

        const walkInCustomerTin = cleanStr(pick(b, 'walkInCustomerTin', 'WalkInCustomerTIN', 'customerTin', 'TIN'), 30);
        const walkInCustomerAddress = cleanStr(pick(b, 'walkInCustomerAddress', 'WalkInCustomerAddress', 'customerAddress', 'Address'), 255);
        if (!cust) {
          sale.WalkInCustomerTIN = walkInCustomerTin;
          sale.WalkInCustomerAddress = walkInCustomerAddress;
        }
        logAudit(st, user.userId, 'Sale', saleId, 'Insert', null, { sale, WalkInCustomerTIN: cust ? null : walkInCustomerTin, WalkInCustomerAddress: cust ? null : walkInCustomerAddress, createdInvoice: createdInvoice ? createdInvoice.InvoiceNo : null });
        saveState(st);
        return resp(201, {
          sale: {
            ...sale,
            NetDue: netDue,
            CustomerCode: cust ? cust.CustomerCode : 'WALK-IN',
            CustomerName: customerDisplayName,
            CustomerDisplayName: customerDisplayName,
            WalkInCustomerName: effectiveWalkInName,
            SalesmanName: salesmanName,
            CustomerAddress: cust ? cust.Address : walkInCustomerAddress,
            CustomerTIN: cust ? cust.TIN : walkInCustomerTin,
            TIN: cust ? cust.TIN : walkInCustomerTin,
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
        if (item.BillingUnit === 'Piece' && !Number.isInteger(qty)) {
          return resp(400, { error: 'Stock-In quantity for Piece-billed item "' + item.ItemCode + '" must be a whole number of pieces.' });
        }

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
          return resp(400, { error: 'Item, non-zero adjustment quantity, and mandatory reason are required.' });
        }
        const item = st.SteelItem.find((x) => x.ItemID === itemId);
        if (!item) return resp(404, { error: 'Steel item not found.' });
        if (item.BillingUnit === 'Piece' && !Number.isInteger(qty)) {
          return resp(400, { error: 'Adjustment quantity for Piece-billed item "' + item.ItemCode + '" must be a whole number of pieces.' });
        }
        const rawBatchId = pick(b, 'BatchID', 'batchId');
        const batchId = rawBatchId !== undefined && rawBatchId !== null && String(rawBatchId).trim() !== '' ? Number(rawBatchId) : null;
        const refNoInput = cleanStr(pick(b, 'ReferenceNo', 'referenceNo'), 30);
        const rawScrapId = pick(b, 'reclassifyToScrapItemId', 'scrapItemId', 'ScrapItemID');
        const scrapItemId = rawScrapId !== undefined && rawScrapId !== null && String(rawScrapId).trim() !== '' ? Number(rawScrapId) : null;
        const rawScrapKg = pick(b, 'scrapWeightKg', 'reclassifyScrapWeightKg', 'ScrapWeightKg');
        const scrapWeightKg = rawScrapKg !== undefined && rawScrapKg !== null && String(rawScrapKg).trim() !== '' ? round3(Number(rawScrapKg)) : null;

        let scrapTargetItem = null;
        if (scrapItemId !== null) {
          if (qty >= 0) return resp(400, { error: 'Scrap reclassification applies only to negative (stock-out) pipe adjustments.' });
          if (item.BillingUnit !== 'Piece') return resp(400, { error: 'Only Piece-billed finished steel pipes can be reclassified into Scrap Steel (Kg).' });
          if (!Number.isFinite(scrapWeightKg) || scrapWeightKg <= 0) return resp(400, { error: 'Weighed scrap weight (kg) must be greater than 0.' });
          scrapTargetItem = st.SteelItem.find((x) => x.ItemID === scrapItemId && x.IsActive && x.BillingUnit === 'Kg');
          if (!scrapTargetItem) return resp(400, { error: 'Target Scrap Steel item must be an active Kg-billed scrap SKU.' });
        }

        const effectiveRefNo = refNoInput || (scrapTargetItem ? nextSeqCode(st.InventoryMovement, 'ReferenceNo', 'ADJ-' + todayIso().slice(0, 4) + '-') : null);
        const pipeReason = scrapTargetItem
          ? cleanStr(reason + ' (' + round3(-qty) + ' pcs -> ' + scrapWeightKg.toFixed(3) + ' kg ' + scrapTargetItem.ItemCode + ')', 255)
          : reason;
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
              Reason: pipeReason,
              ReferenceNo: effectiveRefNo || cb.BatchNo,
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

        let scrapReclassification = null;
        if (scrapTargetItem && scrapWeightKg > 0) {
          const scrapBatchNo = nextSeqCode(st.StockBatch, 'BatchNo', 'B-' + todayIso().slice(0, 4) + '-');
          const scrapBatch = {
            BatchID: nextId(st.StockBatch, 'BatchID'),
            ItemID: scrapTargetItem.ItemID,
            BatchNo: scrapBatchNo,
            SourceType: 'Produced',
            QuantityKg: scrapWeightKg,
            RemainingKg: scrapWeightKg,
            DateRecorded: new Date().toISOString()
          };
          st.StockBatch.push(scrapBatch);
          const scrapReason = cleanStr('Reclassified from ' + item.ItemCode + ' (' + round3(-qty) + ' pcs) — ' + reason, 255);
          const scrapMv = {
            MovementID: nextId(st.InventoryMovement, 'MovementID'),
            ItemID: scrapTargetItem.ItemID,
            BatchID: scrapBatch.BatchID,
            MovementType: 'Adjust',
            QuantityKg: scrapWeightKg,
            Reason: scrapReason,
            ReferenceNo: effectiveRefNo || scrapBatchNo,
            MovedBy: user.userId,
            MovedAt: new Date().toISOString()
          };
          st.InventoryMovement.push(scrapMv);
          syncItemStockAndAlert(st, scrapTargetItem.ItemID, scrapWeightKg);
          logAudit(st, user.userId, 'StockBatch', scrapBatch.BatchID, 'Insert', null, {
            BatchNo: scrapBatchNo,
            ItemCode: scrapTargetItem.ItemCode,
            BillingUnit: 'Kg',
            QuantityKg: scrapWeightKg,
            ReclassifiedFromItem: item.ItemCode,
            ReclassifiedPieces: round3(-qty),
            ReferenceNo: effectiveRefNo || scrapBatchNo,
            Reason: scrapReason,
            NewStockQty: scrapTargetItem.StockQty
          });
          scrapReclassification = {
            batch: { ...scrapBatch, ItemCode: scrapTargetItem.ItemCode, ItemName: scrapTargetItem.ItemName, BillingUnit: 'Kg' },
            movement: scrapMv,
            itemId: scrapTargetItem.ItemID,
            itemCode: scrapTargetItem.ItemCode,
            itemName: scrapTargetItem.ItemName,
            weightKg: scrapWeightKg,
            updatedStockQty: scrapTargetItem.StockQty,
            referenceNo: effectiveRefNo || scrapBatchNo
          };
        }

        logAudit(st, user.userId, 'InventoryMovement', createdMovements[0].MovementID, 'Insert', null, {
          ItemCode: item.ItemCode,
          Quantity: qty,
          Reason: pipeReason,
          NewStockQty: item.StockQty,
          ...(scrapReclassification ? { ReclassifiedToScrap: scrapReclassification.itemCode, ScrapBatchNo: scrapReclassification.batch.BatchNo, ScrapWeightKg: scrapReclassification.weightKg } : {})
        });
        saveState(st);
        return resp(201, {
          movements: createdMovements,
          movement: createdMovements[0],
          billingUnit: item.BillingUnit,
          updatedStockQty: item.StockQty,
          updatedStockKg: item.StockQty,
          itemCode: item.ItemCode,
          scrapReclassification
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

      if (m === 'GET' && path === '/api/inventory/daily-stock-report') {
        const deny = requireRoles(user, [ROLES.WAREHOUSE, ROLES.ADMIN]);
        if (deny) return deny;

        const isValidIsoDate = (str) => {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
          const parts = str.split('-').map(Number);
          const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
          return dt.getUTCFullYear() === parts[0] && dt.getUTCMonth() === parts[1] - 1 && dt.getUTCDate() === parts[2];
        };

        const today = todayIso();
        const fromRaw = cleanStr(query.from, 20);
        const toRaw = cleanStr(query.to, 20);
        const fromDate = fromRaw || (today.slice(0, 8) + '01');
        const toDate = toRaw || today;

        if (!isValidIsoDate(fromDate)) {
          return resp(400, { error: 'Invalid "from" date. Expected YYYY-MM-DD.' });
        }
        if (!isValidIsoDate(toDate)) {
          return resp(400, { error: 'Invalid "to" date. Expected YYYY-MM-DD.' });
        }
        if (fromDate > toDate) {
          return resp(400, { error: 'From date cannot be later than To date.' });
        }

        const unitRaw = cleanStr(query.unit, 20);
        let unitFilter = null;
        if (unitRaw) {
          const lower = unitRaw.toLowerCase();
          if (lower === 'all') {
            unitFilter = null;
          } else if (lower === 'piece' || lower === 'pieces' || lower === 'pc' || lower === 'pcs') {
            unitFilter = 'Piece';
          } else if (lower === 'kg' || lower === 'kgs') {
            unitFilter = 'Kg';
          } else {
            return resp(400, { error: 'Invalid unit filter. Allowed values: all, Piece, Kg.' });
          }
        }

        const qRaw = cleanStr(query.q, 100);
        const qLow = qRaw ? qRaw.toLowerCase() : '';

        const rollupByItem = new Map();
        for (const mv of st.InventoryMovement) {
          const itemId = Number(mv.ItemID);
          if (!rollupByItem.has(itemId)) {
            rollupByItem.set(itemId, {
              beginning: 0,
              production: 0,
              returnIn: 0,
              outgoing: 0,
              outgoingReleaseSale: 0,
              outgoingAdjust: 0,
              movementCount: 0
            });
          }
          const r = rollupByItem.get(itemId);
          const mvDate = toIsoDate(mv.MovedAt);
          const qty = Number(mv.QuantityKg || 0);
          const type = mv.MovementType;

          if (mvDate < fromDate) {
            r.beginning += qty;
          } else if (mvDate >= fromDate && mvDate <= toDate) {
            r.movementCount += 1;
            if (type === 'Produce' || type === 'Receive') {
              r.production += qty;
            } else if (type === 'Adjust' && qty > 0) {
              r.returnIn += qty;
            } else if (type === 'Release' || type === 'Sale') {
              const absQty = Math.abs(qty);
              r.outgoing += absQty;
              r.outgoingReleaseSale += absQty;
            } else if (type === 'Adjust' && qty < 0) {
              const absQty = Math.abs(qty);
              r.outgoing += absQty;
              r.outgoingAdjust += absQty;
            }
          }
        }

        const pieceTotals = {
          count: 0,
          beginning: 0,
          production: 0,
          returnIn: 0,
          outgoing: 0,
          outgoingReleaseSale: 0,
          outgoingAdjust: 0,
          ending: 0,
          movementCount: 0
        };
        const kgTotals = {
          count: 0,
          beginning: 0,
          production: 0,
          returnIn: 0,
          outgoing: 0,
          outgoingReleaseSale: 0,
          outgoingAdjust: 0,
          ending: 0,
          movementCount: 0
        };

        const rows = st.SteelItem
          .filter((s) => {
            if (!s.IsActive) return false;
            if (unitFilter && s.BillingUnit !== unitFilter) return false;
            if (qLow) {
              const cat = st.ItemCategory.find((c) => c.CategoryID === s.CategoryID) || {};
              const hay = [
                s.ItemCode || '',
                s.ItemName || '',
                cat.CategoryName || '',
                s.NominalSize || '',
                s.ScheduleGauge || ''
              ].join(' ').toLowerCase();
              if (!hay.includes(qLow)) return false;
            }
            return true;
          })
          .map((s) => {
            const cat = st.ItemCategory.find((c) => c.CategoryID === s.CategoryID) || {};
            const mr = rollupByItem.get(Number(s.ItemID)) || {
              beginning: 0,
              production: 0,
              returnIn: 0,
              outgoing: 0,
              outgoingReleaseSale: 0,
              outgoingAdjust: 0,
              movementCount: 0
            };
            const beginning = round3(mr.beginning);
            const production = round3(mr.production);
            const returnIn = round3(mr.returnIn);
            const outgoing = round3(mr.outgoing);
            const outgoingReleaseSale = round3(mr.outgoingReleaseSale);
            const outgoingAdjust = round3(mr.outgoingAdjust);
            const ending = round3(beginning + production + returnIn - outgoing);
            const stockQty = round3(Number(s.StockQty || 0));
            const reorderLevel = round3(Number(s.ReorderLevel || 0));
            const movementCount = Number(mr.movementCount || 0);

            return {
              ItemID: Number(s.ItemID),
              ItemCode: s.ItemCode,
              ItemName: s.ItemName,
              CategoryID: Number(s.CategoryID),
              CategoryName: cat.CategoryName || '',
              BillingUnit: s.BillingUnit,
              NominalSize: s.NominalSize || null,
              ScheduleGauge: s.ScheduleGauge || null,
              EndType: s.EndType || null,
              LengthM: s.LengthM !== null && s.LengthM !== undefined ? Number(s.LengthM) : null,
              StandardWeightKg: s.StandardWeightKg !== null && s.StandardWeightKg !== undefined ? Number(s.StandardWeightKg) : null,
              StockQty: stockQty,
              ReorderLevel: reorderLevel,
              IsLowStock: stockQty <= reorderLevel,
              BeginningBalance: beginning,
              IncomingProduction: production,
              IncomingReturn: returnIn,
              OutgoingDelivery: outgoing,
              OutgoingReleaseSale: outgoingReleaseSale,
              OutgoingAdjust: outgoingAdjust,
              EndingBalance: ending,
              PeriodMovementCount: movementCount
            };
          })
          .sort((a, b) => {
            const ua = a.BillingUnit === 'Piece' ? 0 : 1;
            const ub = b.BillingUnit === 'Piece' ? 0 : 1;
            if (ua !== ub) return ua - ub;
            const cc = a.CategoryName.localeCompare(b.CategoryName);
            if (cc !== 0) return cc;
            return a.ItemCode.localeCompare(b.ItemCode);
          });

        for (const r of rows) {
          const bucket = r.BillingUnit === 'Piece' ? pieceTotals : kgTotals;
          bucket.count += 1;
          bucket.beginning += r.BeginningBalance;
          bucket.production += r.IncomingProduction;
          bucket.returnIn += r.IncomingReturn;
          bucket.outgoing += r.OutgoingDelivery;
          bucket.outgoingReleaseSale += r.OutgoingReleaseSale;
          bucket.outgoingAdjust += r.OutgoingAdjust;
          bucket.ending += r.EndingBalance;
          bucket.movementCount += r.PeriodMovementCount;
        }

        const finalizeTotals = (t) => ({
          count: t.count,
          beginning: round3(t.beginning),
          production: round3(t.production),
          returnIn: round3(t.returnIn),
          outgoing: round3(t.outgoing),
          outgoingReleaseSale: round3(t.outgoingReleaseSale),
          outgoingAdjust: round3(t.outgoingAdjust),
          ending: round3(t.ending),
          movementCount: t.movementCount
        });

        return resp(200, {
          fromDate,
          toDate,
          unit: unitFilter || 'all',
          query: qRaw || '',
          preparedBy: user.fullName,
          preparedByRole: user.roleName,
          rows,
          totals: {
            piece: finalizeTotals(pieceTotals),
            kg: finalizeTotals(kgTotals)
          }
        });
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
        if (uid === user.userId) {
          return resp(400, { error: 'You cannot force-reset your own account password. Use Change Password instead.' });
        }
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
        if (fromDate && !isValidIsoDate(fromDate)) {
          return resp(400, { error: 'Invalid "from" date. Use YYYY-MM-DD.' });
        }
        if (toDate && !isValidIsoDate(toDate)) {
          return resp(400, { error: 'Invalid "to" date. Use YYYY-MM-DD.' });
        }
        if (fromDate && toDate && fromDate > toDate) {
          return resp(400, { error: 'Start date ("from") cannot be later than end date ("to").' });
        }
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
        const from = String(query.from || addDaysIso(today, -180)).trim();
        const to = String(query.to || today).trim();
        if (!isValidIsoDate(from) || !isValidIsoDate(to)) {
          return resp(400, { error: 'Invalid date range. Both "from" and "to" must be valid YYYY-MM-DD dates.' });
        }
        if (from > to) {
          return resp(400, { error: 'Start date ("from") cannot be later than end date ("to").' });
        }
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
            CustomerName: c ? c.CustomerName : (s.WalkInCustomerName || 'Walk-In Customer'),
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
          allowedScreens: ROLE_ALLOWED_SCREENS[user.roleName] || [],
          starters: AI_STARTERS[user.roleName] || AI_STARTERS[ROLES.ADMIN],
          mode: 'offline-bilingual',
          provider: null,
          model: null,
          liveAiConfigured: false,
          sessionTokensUsed: 0,
          sessionGroqCalls: 0
        });
      }

      if (m === 'GET' && path === '/api/ai/history') {
        const list = st.AIQueryLog
          .filter((x) => Number(x.UserID) === Number(user.userId))
          .map((x) => {
            const u = st.UserAccount.find((a) => a.UserID === x.UserID) || {};
            const rawSql = String(x.GeneratedSQL || '').trim();
            return {
              ...x,
              HasSql: Boolean(rawSql && !/^--/.test(rawSql)),
              Username: u.Username || '',
              FullName: u.FullName || '',
              RoleName: getRoleName(st, u.RoleID)
            };
          })
          .sort((a, b) => String(b.AskedAt).localeCompare(String(a.AskedAt)) || b.QueryID - a.QueryID)
          .slice(0, 30);
        return resp(200, list);
      }

      if (m === 'GET' && (match = path.match(/^\/api\/ai\/history\/(\d+)$/))) {
        const qid = Number(match[1]);
        const entry = st.AIQueryLog.find(
          (x) => Number(x.QueryID) === qid && Number(x.UserID) === Number(user.userId)
        );
        if (!entry) {
          return resp(404, { error: 'Query history record not found.' });
        }
        if (!entry.WasExecuted) {
          const replayBlocked = handleAIQuery(st, user, entry.QuestionText, {
            skipLog: true,
            fromHistory: true,
            historyRecord: entry
          });
          if (replayBlocked && replayBlocked.data && replayBlocked.data.blocked) {
            return replayBlocked;
          }
          const fallbackBlockedMsg =
            'This past query was blocked or refused under your ' + user.roleName + ' read-only security guardrails and was not executed.';
          return resp(200, {
            queryId: entry.QueryID,
            question: entry.QuestionText,
            askedAt: entry.AskedAt,
            fromHistory: true,
            blocked: true,
            executed: false,
            wasExecuted: false,
            responseType: 'blocked',
            answer: fallbackBlockedMsg,
            summary: fallbackBlockedMsg,
            navigationActions: [],
            sql: null,
            generatedSql: null,
            columns: [],
            rows: [],
            rowCount: 0,
            linkTarget: { type: null, idField: null },
            engine: 'history',
            provider: null,
            model: null,
            liveAiConfigured: false,
            tokensUsed: 0,
            cached: false,
            sessionTokensUsed: 0,
            sessionGroqCalls: 0
          });
        }
        return handleAIQuery(st, user, entry.QuestionText, {
          skipLog: true,
          fromHistory: true,
          historyRecord: entry
        });
      }

      if (m === 'GET' && path.startsWith('/api/ai/history/')) {
        return resp(400, { error: 'Invalid query history ID.' });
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

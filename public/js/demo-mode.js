/* ==========================================================================
   KILOBILL STATIC PREVIEW ENGINE (window.KiloDemoAPI)
   Activates ONLY when hosted statically (e.g., Netlify) without a reachable
   Node.js + SQL Server backend. Stays 100% dormant when running server.js!
   Mirrors Mayer Steel Pipe Corporation's KiloBillDB (23 tables, 4-role RBAC,
   FIFO batch deduction, live vw_InvoiceBalance / Aging, & Read-Only AI).
   ========================================================================== */
(function (global) {
  'use strict';

  const STATE_KEY = 'kilobill_static_preview_v1';
  const SESSION_KEY = 'kilobill_static_sessions_v1';
  const IDLE_MS = 15 * 60 * 1000;

  const ROLES = {
    ADMIN: 'Admin / Management',
    BILLING: 'Billing Clerk',
    ACCOUNTING: 'Accounting Staff',
    WAREHOUSE: 'Warehouse Staff'
  };

  // Seeded account credentials (stored in-memory for static preview only)
  const SEED_PASSWORDS = {
    admin: 'Admin@2026',
    billing: 'Billing@2026',
    accounting: 'Accounting@2026',
    warehouse: 'Warehouse@2026'
  };

  const SEED_DATA = {
  "Role": [
    {
      "RoleID": 3,
      "RoleName": "Accounting Staff"
    },
    {
      "RoleID": 1,
      "RoleName": "Admin / Management"
    },
    {
      "RoleID": 2,
      "RoleName": "Billing Clerk"
    },
    {
      "RoleID": 4,
      "RoleName": "Warehouse Staff"
    }
  ],
  "UserAccount": [
    {
      "UserID": 1,
      "RoleID": 1,
      "FullName": "Roberto M. Mendoza",
      "Username": "admin",
      "IsActive": true,
      "MustChangePassword": false,
      "CreatedAt": "2026-05-17T15:04:56.347Z",
      "LastLoginAt": "2026-12-03T20:42:45.223Z"
    },
    {
      "UserID": 2,
      "RoleID": 2,
      "FullName": "Clarissa D. Santos",
      "Username": "billing",
      "IsActive": true,
      "MustChangePassword": false,
      "CreatedAt": "2026-05-22T15:04:56.347Z",
      "LastLoginAt": "2026-12-03T20:22:58.300Z"
    },
    {
      "UserID": 3,
      "RoleID": 3,
      "FullName": "Marisol V. Reyes",
      "Username": "accounting",
      "IsActive": true,
      "MustChangePassword": false,
      "CreatedAt": "2026-05-22T15:04:56.347Z",
      "LastLoginAt": "2026-12-03T20:23:37.711Z"
    },
    {
      "UserID": 4,
      "RoleID": 4,
      "FullName": "Danilo R. Villanueva",
      "Username": "warehouse",
      "IsActive": true,
      "MustChangePassword": false,
      "CreatedAt": "2026-05-27T15:04:56.347Z",
      "LastLoginAt": "2026-12-03T20:23:29.601Z"
    }
  ],
  "ItemCategory": [
    {
      "CategoryID": 1,
      "CategoryName": "Black Steel Pipes"
    },
    {
      "CategoryID": 2,
      "CategoryName": "Galvanized Iron (GI) Pipes"
    },
    {
      "CategoryID": 4,
      "CategoryName": "Steel Plates & Fittings"
    },
    {
      "CategoryID": 3,
      "CategoryName": "Structural Steel Tubing"
    }
  ],
  "SteelItem": [
    {
      "ItemID": 1,
      "CategoryID": 1,
      "ItemCode": "BSP-020-S40",
      "ItemName": "2\" Sch 40 Black Steel Pipe (ERW)",
      "OuterDiameterMm": 60.3,
      "WallThicknessMm": 3.91,
      "LengthM": 6,
      "StockKg": 5200,
      "ReorderLevelKg": 2000,
      "IsActive": true
    },
    {
      "ItemID": 2,
      "CategoryID": 1,
      "ItemCode": "BSP-040-S40",
      "ItemName": "4\" Sch 40 Black Steel Pipe (ERW)",
      "OuterDiameterMm": 114.3,
      "WallThicknessMm": 6.02,
      "LengthM": 6,
      "StockKg": 6300,
      "ReorderLevelKg": 2500,
      "IsActive": true
    },
    {
      "ItemID": 3,
      "CategoryID": 1,
      "ItemCode": "BSP-060-S40",
      "ItemName": "6\" Sch 40 Black Steel Pipe (Seamless)",
      "OuterDiameterMm": 168.3,
      "WallThicknessMm": 7.11,
      "LengthM": 6,
      "StockKg": 4000,
      "ReorderLevelKg": 3000,
      "IsActive": true
    },
    {
      "ItemID": 4,
      "CategoryID": 2,
      "ItemCode": "GIP-015-S40",
      "ItemName": "1-1/2\" Sch 40 Galvanized Iron Pipe",
      "OuterDiameterMm": 48.3,
      "WallThicknessMm": 3.68,
      "LengthM": 6,
      "StockKg": 1250,
      "ReorderLevelKg": 1500,
      "IsActive": true
    },
    {
      "ItemID": 5,
      "CategoryID": 2,
      "ItemCode": "GIP-020-S40",
      "ItemName": "2\" Sch 40 Galvanized Iron Pipe",
      "OuterDiameterMm": 60.3,
      "WallThicknessMm": 3.91,
      "LengthM": 6,
      "StockKg": 3780,
      "ReorderLevelKg": 2000,
      "IsActive": true
    },
    {
      "ItemID": 6,
      "CategoryID": 2,
      "ItemCode": "GIP-040-S40",
      "ItemName": "4\" Sch 40 Galvanized Iron Pipe",
      "OuterDiameterMm": 114.3,
      "WallThicknessMm": 6.02,
      "LengthM": 6,
      "StockKg": 4300,
      "ReorderLevelKg": 2000,
      "IsActive": true
    },
    {
      "ItemID": 7,
      "CategoryID": 3,
      "ItemCode": "SST-075-30",
      "ItemName": "75x75mm Square Structural Steel Tube",
      "OuterDiameterMm": 75,
      "WallThicknessMm": 3,
      "LengthM": 6,
      "StockKg": 4000,
      "ReorderLevelKg": 1800,
      "IsActive": true
    },
    {
      "ItemID": 8,
      "CategoryID": 3,
      "ItemCode": "SST-100-40",
      "ItemName": "100x100mm Square Structural Steel Tube",
      "OuterDiameterMm": 100,
      "WallThicknessMm": 4,
      "LengthM": 6,
      "StockKg": 4200,
      "ReorderLevelKg": 2200,
      "IsActive": true
    },
    {
      "ItemID": 9,
      "CategoryID": 4,
      "ItemCode": "SPF-MS-100",
      "ItemName": "Mild Steel Checkered Plate 10mm (Cut Strip)",
      "OuterDiameterMm": 150,
      "WallThicknessMm": 10,
      "LengthM": 6,
      "StockKg": 2975,
      "ReorderLevelKg": 1200,
      "IsActive": true
    },
    {
      "ItemID": 10,
      "CategoryID": 4,
      "ItemCode": "SPF-FL-040",
      "ItemName": "4\" Carbon Steel Weld-Neck Flange Set",
      "OuterDiameterMm": 114.3,
      "WallThicknessMm": 8.56,
      "LengthM": 0.5,
      "StockKg": 650,
      "ReorderLevelKg": 800,
      "IsActive": true
    }
  ],
  "PriceList": [
    {
      "PriceID": 6,
      "ItemID": 1,
      "PricePerKg": 65,
      "EffectiveDate": "2026-11-03T00:00:00.000Z",
      "ApprovedBy": 1,
      "CreatedAt": "2026-11-02T15:04:56.347Z"
    },
    {
      "PriceID": 1,
      "ItemID": 1,
      "PricePerKg": 62.5,
      "EffectiveDate": "2026-06-06T00:00:00.000Z",
      "ApprovedBy": 1,
      "CreatedAt": "2026-06-05T15:04:56.347Z"
    },
    {
      "PriceID": 7,
      "ItemID": 2,
      "PricePerKg": 68.5,
      "EffectiveDate": "2026-11-03T00:00:00.000Z",
      "ApprovedBy": 1,
      "CreatedAt": "2026-11-02T15:04:56.347Z"
    },
    {
      "PriceID": 2,
      "ItemID": 2,
      "PricePerKg": 66,
      "EffectiveDate": "2026-06-06T00:00:00.000Z",
      "ApprovedBy": 1,
      "CreatedAt": "2026-06-05T15:04:56.347Z"
    },
    {
      "PriceID": 8,
      "ItemID": 3,
      "PricePerKg": 74,
      "EffectiveDate": "2026-11-03T00:00:00.000Z",
      "ApprovedBy": 1,
      "CreatedAt": "2026-11-02T15:04:56.347Z"
    },
    {
      "PriceID": 3,
      "ItemID": 3,
      "PricePerKg": 71,
      "EffectiveDate": "2026-06-06T00:00:00.000Z",
      "ApprovedBy": 1,
      "CreatedAt": "2026-06-05T15:04:56.347Z"
    },
    {
      "PriceID": 9,
      "ItemID": 4,
      "PricePerKg": 78,
      "EffectiveDate": "2026-11-03T00:00:00.000Z",
      "ApprovedBy": 1,
      "CreatedAt": "2026-11-02T15:04:56.347Z"
    },
    {
      "PriceID": 4,
      "ItemID": 4,
      "PricePerKg": 75,
      "EffectiveDate": "2026-06-06T00:00:00.000Z",
      "ApprovedBy": 1,
      "CreatedAt": "2026-06-05T15:04:56.347Z"
    },
    {
      "PriceID": 10,
      "ItemID": 5,
      "PricePerKg": 80,
      "EffectiveDate": "2026-11-03T00:00:00.000Z",
      "ApprovedBy": 1,
      "CreatedAt": "2026-11-02T15:04:56.347Z"
    },
    {
      "PriceID": 5,
      "ItemID": 5,
      "PricePerKg": 76.5,
      "EffectiveDate": "2026-06-06T00:00:00.000Z",
      "ApprovedBy": 1,
      "CreatedAt": "2026-06-05T15:04:56.347Z"
    },
    {
      "PriceID": 11,
      "ItemID": 6,
      "PricePerKg": 82.5,
      "EffectiveDate": "2026-06-06T00:00:00.000Z",
      "ApprovedBy": 1,
      "CreatedAt": "2026-06-05T15:04:56.347Z"
    },
    {
      "PriceID": 12,
      "ItemID": 7,
      "PricePerKg": 64,
      "EffectiveDate": "2026-06-06T00:00:00.000Z",
      "ApprovedBy": 1,
      "CreatedAt": "2026-06-05T15:04:56.347Z"
    },
    {
      "PriceID": 13,
      "ItemID": 8,
      "PricePerKg": 67.5,
      "EffectiveDate": "2026-06-06T00:00:00.000Z",
      "ApprovedBy": 1,
      "CreatedAt": "2026-06-05T15:04:56.347Z"
    },
    {
      "PriceID": 14,
      "ItemID": 9,
      "PricePerKg": 58,
      "EffectiveDate": "2026-06-06T00:00:00.000Z",
      "ApprovedBy": 1,
      "CreatedAt": "2026-06-05T15:04:56.347Z"
    },
    {
      "PriceID": 15,
      "ItemID": 10,
      "PricePerKg": 95,
      "EffectiveDate": "2026-06-06T00:00:00.000Z",
      "ApprovedBy": 1,
      "CreatedAt": "2026-06-05T15:04:56.347Z"
    }
  ],
  "Customer": [
    {
      "CustomerID": 1,
      "CustomerCode": "CUST-0001",
      "CustomerName": "Valenzuela Metro Hardware & Steel Trading",
      "ContactPerson": "Arnel P. Bautista",
      "ContactNumber": "+63 917 512 4081",
      "Email": "purchasing@valenzuelametro.ph",
      "Address": "88 MacArthur Hwy, Karuhatan, Valenzuela City",
      "TIN": "214-882-310-000",
      "CreditTermDays": 0,
      "CreditLimit": 0,
      "IsVATExempt": false,
      "IsActive": true
    },
    {
      "CustomerID": 2,
      "CustomerCode": "CUST-0002",
      "CustomerName": "NorthLuzon Builders & Industrial Corp.",
      "ContactPerson": "Engr. Ramon T. Aquino",
      "ContactNumber": "+63 917 624 8819",
      "Email": "procurement@northluzonbuild.ph",
      "Address": "Lot 14 Sterling Industrial Park, Meycauayan, Bulacan",
      "TIN": "402-119-745-000",
      "CreditTermDays": 15,
      "CreditLimit": 750000,
      "IsVATExempt": false,
      "IsActive": true
    },
    {
      "CustomerID": 3,
      "CustomerCode": "CUST-0003",
      "CustomerName": "Sta. Maria Steel Fabricators Inc.",
      "ContactPerson": "Teresita L. Navarro",
      "ContactNumber": "+63 918 335 7920",
      "Email": "ap@stamariasteelfab.ph",
      "Address": "Brgy. Pulong Buhangin, Sta. Maria, Bulacan",
      "TIN": "319-554-608-000",
      "CreditTermDays": 30,
      "CreditLimit": 1500000,
      "IsVATExempt": false,
      "IsActive": true
    },
    {
      "CustomerID": 4,
      "CustomerCode": "CUST-0004",
      "CustomerName": "Caloocan Infrastructure & Piping Corp.",
      "ContactPerson": "Victorino G. Delos Reyes",
      "ContactNumber": "+63 917 801 4456",
      "Email": "finance@caloocanpiping.ph",
      "Address": "421 Rizal Ave Ext, Grace Park, Caloocan City",
      "TIN": "198-741-223-000",
      "CreditTermDays": 30,
      "CreditLimit": 2000000,
      "IsVATExempt": false,
      "IsActive": true
    },
    {
      "CustomerID": 5,
      "CustomerCode": "CUST-0005",
      "CustomerName": "Clark EcoZone Manufacturing & Export Corp.",
      "ContactPerson": "Grace Anne C. Lim",
      "ContactNumber": "+63 917 944 1205",
      "Email": "supplychain@clarkecozone.ph",
      "Address": "Bldg 7 Clark Freeport Zone, Pampanga (PEZA Reg.)",
      "TIN": "512-630-889-000",
      "CreditTermDays": 60,
      "CreditLimit": 3000000,
      "IsVATExempt": true,
      "IsActive": true
    },
    {
      "CustomerID": 6,
      "CustomerCode": "CUST-0006",
      "CustomerName": "Quezon City Prime Contractors Inc.",
      "ContactPerson": "Engr. Eduardo S. Tan",
      "ContactNumber": "+63 917 770 3314",
      "Email": "billing@qcprimecontractors.ph",
      "Address": "115 Mindanao Ave, Project 6, Quezon City",
      "TIN": "275-409-512-000",
      "CreditTermDays": 60,
      "CreditLimit": 2500000,
      "IsVATExempt": false,
      "IsActive": true
    }
  ],
  "CustomerOrder": [
    {
      "OrderID": 1,
      "OrderNo": "ORD-2026-0001",
      "CustomerID": 3,
      "OrderDate": "2026-10-02T00:00:00.000Z",
      "FulfillmentType": "Delivery",
      "Status": "Invoiced",
      "CreatedBy": 2,
      "ConfirmedAt": "2026-10-04T15:04:56.347Z"
    },
    {
      "OrderID": 2,
      "OrderNo": "ORD-2026-0002",
      "CustomerID": 4,
      "OrderDate": "2026-07-16T00:00:00.000Z",
      "FulfillmentType": "Delivery",
      "Status": "Invoiced",
      "CreatedBy": 2,
      "ConfirmedAt": "2026-07-18T15:04:56.347Z"
    },
    {
      "OrderID": 3,
      "OrderNo": "ORD-2026-0003",
      "CustomerID": 5,
      "OrderDate": "2026-07-21T00:00:00.000Z",
      "FulfillmentType": "Delivery",
      "Status": "Invoiced",
      "CreatedBy": 2,
      "ConfirmedAt": "2026-07-23T15:04:56.347Z"
    },
    {
      "OrderID": 4,
      "OrderNo": "ORD-2026-0004",
      "CustomerID": 3,
      "OrderDate": "2026-09-18T00:00:00.000Z",
      "FulfillmentType": "Delivery",
      "Status": "Invoiced",
      "CreatedBy": 2,
      "ConfirmedAt": "2026-09-20T15:04:56.347Z"
    },
    {
      "OrderID": 5,
      "OrderNo": "ORD-2026-0005",
      "CustomerID": 2,
      "OrderDate": "2026-11-04T00:00:00.000Z",
      "FulfillmentType": "Pickup",
      "Status": "Invoiced",
      "CreatedBy": 2,
      "ConfirmedAt": "2026-11-06T15:04:56.347Z"
    },
    {
      "OrderID": 6,
      "OrderNo": "ORD-2026-0006",
      "CustomerID": 6,
      "OrderDate": "2026-11-16T00:00:00.000Z",
      "FulfillmentType": "Delivery",
      "Status": "Invoiced",
      "CreatedBy": 2,
      "ConfirmedAt": "2026-11-18T15:04:56.347Z"
    },
    {
      "OrderID": 7,
      "OrderNo": "ORD-2026-0007",
      "CustomerID": 4,
      "OrderDate": "2026-11-29T00:00:00.000Z",
      "FulfillmentType": "Delivery",
      "Status": "Confirmed",
      "CreatedBy": 2,
      "ConfirmedAt": "2026-12-01T15:04:56.347Z"
    },
    {
      "OrderID": 8,
      "OrderNo": "ORD-2026-0008",
      "CustomerID": 6,
      "OrderDate": "2026-11-30T00:00:00.000Z",
      "FulfillmentType": "Pickup",
      "Status": "Verified",
      "CreatedBy": 2,
      "ConfirmedAt": null
    },
    {
      "OrderID": 9,
      "OrderNo": "ORD-2026-0009",
      "CustomerID": 2,
      "OrderDate": "2026-12-01T00:00:00.000Z",
      "FulfillmentType": "Delivery",
      "Status": "Released",
      "CreatedBy": 2,
      "ConfirmedAt": null
    },
    {
      "OrderID": 10,
      "OrderNo": "ORD-2026-0010",
      "CustomerID": 3,
      "OrderDate": "2026-12-03T00:00:00.000Z",
      "FulfillmentType": "Delivery",
      "Status": "Pending",
      "CreatedBy": 2,
      "ConfirmedAt": null
    }
  ],
  "OrderItem": [
    {
      "OrderItemID": 1,
      "OrderID": 1,
      "ItemID": 1,
      "OrderedKg": 2000,
      "PriceID": 1,
      "PriceSelectedBy": 2
    },
    {
      "OrderItemID": 2,
      "OrderID": 2,
      "ItemID": 1,
      "OrderedKg": 1500,
      "PriceID": 1,
      "PriceSelectedBy": 2
    },
    {
      "OrderItemID": 3,
      "OrderID": 2,
      "ItemID": 2,
      "OrderedKg": 1000,
      "PriceID": 2,
      "PriceSelectedBy": 2
    },
    {
      "OrderItemID": 4,
      "OrderID": 3,
      "ItemID": 3,
      "OrderedKg": 2000,
      "PriceID": 3,
      "PriceSelectedBy": 2
    },
    {
      "OrderItemID": 5,
      "OrderID": 4,
      "ItemID": 5,
      "OrderedKg": 1200,
      "PriceID": 5,
      "PriceSelectedBy": 2
    },
    {
      "OrderItemID": 6,
      "OrderID": 4,
      "ItemID": 7,
      "OrderedKg": 800,
      "PriceID": 12,
      "PriceSelectedBy": 2
    },
    {
      "OrderItemID": 7,
      "OrderID": 5,
      "ItemID": 4,
      "OrderedKg": 950,
      "PriceID": 9,
      "PriceSelectedBy": 2
    },
    {
      "OrderItemID": 8,
      "OrderID": 6,
      "ItemID": 6,
      "OrderedKg": 1200,
      "PriceID": 11,
      "PriceSelectedBy": 2
    },
    {
      "OrderItemID": 9,
      "OrderID": 6,
      "ItemID": 8,
      "OrderedKg": 1000,
      "PriceID": 13,
      "PriceSelectedBy": 2
    },
    {
      "OrderItemID": 10,
      "OrderID": 7,
      "ItemID": 2,
      "OrderedKg": 1200,
      "PriceID": 7,
      "PriceSelectedBy": 2
    },
    {
      "OrderItemID": 11,
      "OrderID": 8,
      "ItemID": 9,
      "OrderedKg": 600,
      "PriceID": 14,
      "PriceSelectedBy": 2
    },
    {
      "OrderItemID": 12,
      "OrderID": 9,
      "ItemID": 5,
      "OrderedKg": 1000,
      "PriceID": 10,
      "PriceSelectedBy": 2
    },
    {
      "OrderItemID": 13,
      "OrderID": 10,
      "ItemID": 1,
      "OrderedKg": 1500,
      "PriceID": 6,
      "PriceSelectedBy": 2
    },
    {
      "OrderItemID": 14,
      "OrderID": 10,
      "ItemID": 7,
      "OrderedKg": 500,
      "PriceID": 12,
      "PriceSelectedBy": 2
    }
  ],
  "StockBatch": [
    {
      "BatchID": 1,
      "ItemID": 1,
      "BatchNo": "B-2026-0001",
      "SourceType": "Produced",
      "QuantityKg": 3000,
      "RemainingKg": 0,
      "DateRecorded": "2026-07-06T15:04:56.347Z"
    },
    {
      "BatchID": 2,
      "ItemID": 1,
      "BatchNo": "B-2026-0002",
      "SourceType": "Produced",
      "QuantityKg": 4500,
      "RemainingKg": 3200,
      "DateRecorded": "2026-10-19T15:04:56.347Z"
    },
    {
      "BatchID": 3,
      "ItemID": 2,
      "BatchNo": "B-2026-0003",
      "SourceType": "Produced",
      "QuantityKg": 3500,
      "RemainingKg": 1300,
      "DateRecorded": "2026-07-11T15:04:56.347Z"
    },
    {
      "BatchID": 4,
      "ItemID": 2,
      "BatchNo": "B-2026-0004",
      "SourceType": "Produced",
      "QuantityKg": 5000,
      "RemainingKg": 5000,
      "DateRecorded": "2026-10-24T15:04:56.347Z"
    },
    {
      "BatchID": 5,
      "ItemID": 3,
      "BatchNo": "B-2026-0005",
      "SourceType": "Received",
      "QuantityKg": 6000,
      "RemainingKg": 4000,
      "DateRecorded": "2026-07-16T15:04:56.347Z"
    },
    {
      "BatchID": 6,
      "ItemID": 4,
      "BatchNo": "B-2026-0006",
      "SourceType": "Received",
      "QuantityKg": 2200,
      "RemainingKg": 1250,
      "DateRecorded": "2026-08-15T15:04:56.347Z"
    },
    {
      "BatchID": 7,
      "ItemID": 5,
      "BatchNo": "B-2026-0007",
      "SourceType": "Produced",
      "QuantityKg": 2500,
      "RemainingKg": 280,
      "DateRecorded": "2026-08-20T15:04:56.347Z"
    },
    {
      "BatchID": 8,
      "ItemID": 5,
      "BatchNo": "B-2026-0008",
      "SourceType": "Produced",
      "QuantityKg": 3500,
      "RemainingKg": 3500,
      "DateRecorded": "2026-11-03T15:04:56.347Z"
    },
    {
      "BatchID": 9,
      "ItemID": 6,
      "BatchNo": "B-2026-0009",
      "SourceType": "Received",
      "QuantityKg": 5500,
      "RemainingKg": 4300,
      "DateRecorded": "2026-08-30T15:04:56.347Z"
    },
    {
      "BatchID": 10,
      "ItemID": 7,
      "BatchNo": "B-2026-0010",
      "SourceType": "Produced",
      "QuantityKg": 4800,
      "RemainingKg": 4000,
      "DateRecorded": "2026-09-04T15:04:56.347Z"
    },
    {
      "BatchID": 11,
      "ItemID": 8,
      "BatchNo": "B-2026-0011",
      "SourceType": "Produced",
      "QuantityKg": 5200,
      "RemainingKg": 4200,
      "DateRecorded": "2026-09-09T15:04:56.347Z"
    },
    {
      "BatchID": 12,
      "ItemID": 9,
      "BatchNo": "B-2026-0012",
      "SourceType": "Received",
      "QuantityKg": 3600,
      "RemainingKg": 2975,
      "DateRecorded": "2026-09-14T15:04:56.347Z"
    },
    {
      "BatchID": 13,
      "ItemID": 10,
      "BatchNo": "B-2026-0013",
      "SourceType": "Received",
      "QuantityKg": 1100,
      "RemainingKg": 650,
      "DateRecorded": "2026-09-19T15:04:56.347Z"
    },
    {
      "BatchID": 14,
      "ItemID": 1,
      "BatchNo": "B-2026-0014",
      "SourceType": "Received",
      "QuantityKg": 2000,
      "RemainingKg": 2000,
      "DateRecorded": "2026-11-23T15:04:56.347Z"
    }
  ],
  "InventoryMovement": [
    {
      "MovementID": 1,
      "ItemID": 1,
      "BatchID": 1,
      "MovementType": "Produce",
      "QuantityKg": 3000,
      "Reason": null,
      "ReferenceNo": "B-2026-0001",
      "MovedBy": 4,
      "MovedAt": "2026-07-06T15:04:56.347Z"
    },
    {
      "MovementID": 2,
      "ItemID": 1,
      "BatchID": 2,
      "MovementType": "Produce",
      "QuantityKg": 4500,
      "Reason": null,
      "ReferenceNo": "B-2026-0002",
      "MovedBy": 4,
      "MovedAt": "2026-10-19T15:04:56.347Z"
    },
    {
      "MovementID": 3,
      "ItemID": 2,
      "BatchID": 3,
      "MovementType": "Produce",
      "QuantityKg": 3500,
      "Reason": null,
      "ReferenceNo": "B-2026-0003",
      "MovedBy": 4,
      "MovedAt": "2026-07-11T15:04:56.347Z"
    },
    {
      "MovementID": 4,
      "ItemID": 2,
      "BatchID": 4,
      "MovementType": "Produce",
      "QuantityKg": 5000,
      "Reason": null,
      "ReferenceNo": "B-2026-0004",
      "MovedBy": 4,
      "MovedAt": "2026-10-24T15:04:56.347Z"
    },
    {
      "MovementID": 5,
      "ItemID": 3,
      "BatchID": 5,
      "MovementType": "Receive",
      "QuantityKg": 6000,
      "Reason": null,
      "ReferenceNo": "B-2026-0005",
      "MovedBy": 4,
      "MovedAt": "2026-07-16T15:04:56.347Z"
    },
    {
      "MovementID": 6,
      "ItemID": 4,
      "BatchID": 6,
      "MovementType": "Receive",
      "QuantityKg": 2200,
      "Reason": null,
      "ReferenceNo": "B-2026-0006",
      "MovedBy": 4,
      "MovedAt": "2026-08-15T15:04:56.347Z"
    },
    {
      "MovementID": 7,
      "ItemID": 5,
      "BatchID": 7,
      "MovementType": "Produce",
      "QuantityKg": 2500,
      "Reason": null,
      "ReferenceNo": "B-2026-0007",
      "MovedBy": 4,
      "MovedAt": "2026-08-20T15:04:56.347Z"
    },
    {
      "MovementID": 8,
      "ItemID": 5,
      "BatchID": 8,
      "MovementType": "Produce",
      "QuantityKg": 3500,
      "Reason": null,
      "ReferenceNo": "B-2026-0008",
      "MovedBy": 4,
      "MovedAt": "2026-11-03T15:04:56.347Z"
    },
    {
      "MovementID": 9,
      "ItemID": 6,
      "BatchID": 9,
      "MovementType": "Receive",
      "QuantityKg": 5500,
      "Reason": null,
      "ReferenceNo": "B-2026-0009",
      "MovedBy": 4,
      "MovedAt": "2026-08-30T15:04:56.347Z"
    },
    {
      "MovementID": 10,
      "ItemID": 7,
      "BatchID": 10,
      "MovementType": "Produce",
      "QuantityKg": 4800,
      "Reason": null,
      "ReferenceNo": "B-2026-0010",
      "MovedBy": 4,
      "MovedAt": "2026-09-04T15:04:56.347Z"
    },
    {
      "MovementID": 11,
      "ItemID": 8,
      "BatchID": 11,
      "MovementType": "Produce",
      "QuantityKg": 5200,
      "Reason": null,
      "ReferenceNo": "B-2026-0011",
      "MovedBy": 4,
      "MovedAt": "2026-09-09T15:04:56.347Z"
    },
    {
      "MovementID": 12,
      "ItemID": 9,
      "BatchID": 12,
      "MovementType": "Receive",
      "QuantityKg": 3600,
      "Reason": null,
      "ReferenceNo": "B-2026-0012",
      "MovedBy": 4,
      "MovedAt": "2026-09-14T15:04:56.347Z"
    },
    {
      "MovementID": 13,
      "ItemID": 10,
      "BatchID": 13,
      "MovementType": "Receive",
      "QuantityKg": 1100,
      "Reason": null,
      "ReferenceNo": "B-2026-0013",
      "MovedBy": 4,
      "MovedAt": "2026-09-19T15:04:56.347Z"
    },
    {
      "MovementID": 14,
      "ItemID": 1,
      "BatchID": 14,
      "MovementType": "Receive",
      "QuantityKg": 2000,
      "Reason": null,
      "ReferenceNo": "B-2026-0014",
      "MovedBy": 4,
      "MovedAt": "2026-11-23T15:04:56.347Z"
    },
    {
      "MovementID": 15,
      "ItemID": 9,
      "BatchID": 12,
      "MovementType": "Adjust",
      "QuantityKg": -25,
      "Reason": "Physical cycle count reconciliation - edge trim scrap variance",
      "ReferenceNo": "ADJ-2026-0001",
      "MovedBy": 4,
      "MovedAt": "2026-11-13T15:04:56.347Z"
    },
    {
      "MovementID": 16,
      "ItemID": 1,
      "BatchID": 1,
      "MovementType": "Release",
      "QuantityKg": -2000,
      "Reason": null,
      "ReferenceNo": "DR-2026-0001",
      "MovedBy": 4,
      "MovedAt": "2026-12-03T15:04:56.457Z"
    },
    {
      "MovementID": 17,
      "ItemID": 1,
      "BatchID": 1,
      "MovementType": "Release",
      "QuantityKg": -1000,
      "Reason": null,
      "ReferenceNo": "DR-2026-0002",
      "MovedBy": 4,
      "MovedAt": "2026-12-03T15:04:56.463Z"
    },
    {
      "MovementID": 18,
      "ItemID": 1,
      "BatchID": 2,
      "MovementType": "Release",
      "QuantityKg": -500,
      "Reason": null,
      "ReferenceNo": "DR-2026-0002",
      "MovedBy": 4,
      "MovedAt": "2026-12-03T15:04:56.463Z"
    },
    {
      "MovementID": 19,
      "ItemID": 2,
      "BatchID": 3,
      "MovementType": "Release",
      "QuantityKg": -1000,
      "Reason": null,
      "ReferenceNo": "DR-2026-0002",
      "MovedBy": 4,
      "MovedAt": "2026-12-03T15:04:56.464Z"
    },
    {
      "MovementID": 20,
      "ItemID": 3,
      "BatchID": 5,
      "MovementType": "Release",
      "QuantityKg": -2000,
      "Reason": null,
      "ReferenceNo": "DR-2026-0003",
      "MovedBy": 4,
      "MovedAt": "2026-12-03T15:04:56.466Z"
    },
    {
      "MovementID": 21,
      "ItemID": 5,
      "BatchID": 7,
      "MovementType": "Release",
      "QuantityKg": -1200,
      "Reason": null,
      "ReferenceNo": "DR-2026-0004",
      "MovedBy": 4,
      "MovedAt": "2026-12-03T15:04:56.469Z"
    },
    {
      "MovementID": 22,
      "ItemID": 7,
      "BatchID": 10,
      "MovementType": "Release",
      "QuantityKg": -800,
      "Reason": null,
      "ReferenceNo": "DR-2026-0004",
      "MovedBy": 4,
      "MovedAt": "2026-12-03T15:04:56.470Z"
    },
    {
      "MovementID": 23,
      "ItemID": 4,
      "BatchID": 6,
      "MovementType": "Release",
      "QuantityKg": -950,
      "Reason": null,
      "ReferenceNo": "DR-2026-0005",
      "MovedBy": 4,
      "MovedAt": "2026-12-03T15:04:56.473Z"
    },
    {
      "MovementID": 24,
      "ItemID": 6,
      "BatchID": 9,
      "MovementType": "Release",
      "QuantityKg": -1200,
      "Reason": null,
      "ReferenceNo": "DR-2026-0006",
      "MovedBy": 4,
      "MovedAt": "2026-12-03T15:04:56.476Z"
    },
    {
      "MovementID": 25,
      "ItemID": 8,
      "BatchID": 11,
      "MovementType": "Release",
      "QuantityKg": -1000,
      "Reason": null,
      "ReferenceNo": "DR-2026-0006",
      "MovedBy": 4,
      "MovedAt": "2026-12-03T15:04:56.497Z"
    },
    {
      "MovementID": 26,
      "ItemID": 2,
      "BatchID": 3,
      "MovementType": "Release",
      "QuantityKg": -1200,
      "Reason": null,
      "ReferenceNo": "DR-2026-0007",
      "MovedBy": 4,
      "MovedAt": "2026-12-03T15:04:56.499Z"
    },
    {
      "MovementID": 27,
      "ItemID": 9,
      "BatchID": 12,
      "MovementType": "Release",
      "QuantityKg": -600,
      "Reason": null,
      "ReferenceNo": "DR-2026-0008",
      "MovedBy": 4,
      "MovedAt": "2026-12-03T15:04:56.501Z"
    },
    {
      "MovementID": 28,
      "ItemID": 5,
      "BatchID": 7,
      "MovementType": "Release",
      "QuantityKg": -1020,
      "Reason": null,
      "ReferenceNo": "DR-2026-0009",
      "MovedBy": 4,
      "MovedAt": "2026-12-03T15:04:56.504Z"
    },
    {
      "MovementID": 29,
      "ItemID": 10,
      "BatchID": 13,
      "MovementType": "Sale",
      "QuantityKg": -450,
      "Reason": null,
      "ReferenceNo": "POS-2026-0001",
      "MovedBy": 2,
      "MovedAt": "2026-12-03T15:04:56.506Z"
    },
    {
      "MovementID": 30,
      "ItemID": 1,
      "BatchID": 2,
      "MovementType": "Sale",
      "QuantityKg": -800,
      "Reason": null,
      "ReferenceNo": "POS-2026-0002",
      "MovedBy": 2,
      "MovedAt": "2026-12-03T15:04:56.507Z"
    }
  ],
  "WarehouseRelease": [
    {
      "ReleaseID": 1,
      "OrderID": 1,
      "ReleaseDate": "2026-10-03T15:04:56.347Z",
      "DeliveryReceiptNo": "DR-2026-0001",
      "ReleasedBy": 4
    },
    {
      "ReleaseID": 2,
      "OrderID": 2,
      "ReleaseDate": "2026-07-17T15:04:56.347Z",
      "DeliveryReceiptNo": "DR-2026-0002",
      "ReleasedBy": 4
    },
    {
      "ReleaseID": 3,
      "OrderID": 3,
      "ReleaseDate": "2026-07-22T15:04:56.347Z",
      "DeliveryReceiptNo": "DR-2026-0003",
      "ReleasedBy": 4
    },
    {
      "ReleaseID": 4,
      "OrderID": 4,
      "ReleaseDate": "2026-09-19T15:04:56.347Z",
      "DeliveryReceiptNo": "DR-2026-0004",
      "ReleasedBy": 4
    },
    {
      "ReleaseID": 5,
      "OrderID": 5,
      "ReleaseDate": "2026-11-05T15:04:56.347Z",
      "DeliveryReceiptNo": "DR-2026-0005",
      "ReleasedBy": 4
    },
    {
      "ReleaseID": 6,
      "OrderID": 6,
      "ReleaseDate": "2026-11-17T15:04:56.347Z",
      "DeliveryReceiptNo": "DR-2026-0006",
      "ReleasedBy": 4
    },
    {
      "ReleaseID": 7,
      "OrderID": 7,
      "ReleaseDate": "2026-11-30T15:04:56.347Z",
      "DeliveryReceiptNo": "DR-2026-0007",
      "ReleasedBy": 4
    },
    {
      "ReleaseID": 8,
      "OrderID": 8,
      "ReleaseDate": "2026-12-01T15:04:56.347Z",
      "DeliveryReceiptNo": "DR-2026-0008",
      "ReleasedBy": 4
    },
    {
      "ReleaseID": 9,
      "OrderID": 9,
      "ReleaseDate": "2026-12-02T15:04:56.347Z",
      "DeliveryReceiptNo": "DR-2026-0009",
      "ReleasedBy": 4
    }
  ],
  "ReleaseItem": [
    {
      "ReleaseItemID": 1,
      "ReleaseID": 1,
      "OrderItemID": 1,
      "BatchID": 1,
      "ReportedKg": 2000,
      "DeliveryReceiptKg": 2000,
      "VerifiedKg": 2000,
      "IsFlagged": false
    },
    {
      "ReleaseItemID": 2,
      "ReleaseID": 2,
      "OrderItemID": 2,
      "BatchID": 1,
      "ReportedKg": 1500,
      "DeliveryReceiptKg": 1500,
      "VerifiedKg": 1500,
      "IsFlagged": false
    },
    {
      "ReleaseItemID": 3,
      "ReleaseID": 2,
      "OrderItemID": 3,
      "BatchID": 3,
      "ReportedKg": 1000,
      "DeliveryReceiptKg": 1000,
      "VerifiedKg": 1000,
      "IsFlagged": false
    },
    {
      "ReleaseItemID": 4,
      "ReleaseID": 3,
      "OrderItemID": 4,
      "BatchID": 5,
      "ReportedKg": 2000,
      "DeliveryReceiptKg": 2000,
      "VerifiedKg": 2000,
      "IsFlagged": false
    },
    {
      "ReleaseItemID": 5,
      "ReleaseID": 4,
      "OrderItemID": 5,
      "BatchID": 7,
      "ReportedKg": 1200,
      "DeliveryReceiptKg": 1200,
      "VerifiedKg": 1200,
      "IsFlagged": false
    },
    {
      "ReleaseItemID": 6,
      "ReleaseID": 4,
      "OrderItemID": 6,
      "BatchID": 10,
      "ReportedKg": 800,
      "DeliveryReceiptKg": 800,
      "VerifiedKg": 800,
      "IsFlagged": false
    },
    {
      "ReleaseItemID": 7,
      "ReleaseID": 5,
      "OrderItemID": 7,
      "BatchID": 6,
      "ReportedKg": 950,
      "DeliveryReceiptKg": 950,
      "VerifiedKg": 950,
      "IsFlagged": false
    },
    {
      "ReleaseItemID": 8,
      "ReleaseID": 6,
      "OrderItemID": 8,
      "BatchID": 9,
      "ReportedKg": 1200,
      "DeliveryReceiptKg": 1200,
      "VerifiedKg": 1200,
      "IsFlagged": false
    },
    {
      "ReleaseItemID": 9,
      "ReleaseID": 6,
      "OrderItemID": 9,
      "BatchID": 11,
      "ReportedKg": 1000,
      "DeliveryReceiptKg": 1000,
      "VerifiedKg": 1000,
      "IsFlagged": false
    },
    {
      "ReleaseItemID": 10,
      "ReleaseID": 7,
      "OrderItemID": 10,
      "BatchID": 3,
      "ReportedKg": 1200,
      "DeliveryReceiptKg": 1200,
      "VerifiedKg": 1200,
      "IsFlagged": false
    },
    {
      "ReleaseItemID": 11,
      "ReleaseID": 8,
      "OrderItemID": 11,
      "BatchID": 12,
      "ReportedKg": 600,
      "DeliveryReceiptKg": 600,
      "VerifiedKg": 600,
      "IsFlagged": false
    },
    {
      "ReleaseItemID": 12,
      "ReleaseID": 9,
      "OrderItemID": 12,
      "BatchID": 7,
      "ReportedKg": 1020,
      "DeliveryReceiptKg": 985.5,
      "VerifiedKg": null,
      "IsFlagged": true
    }
  ],
  "Sale": [
    {
      "SaleID": 1,
      "ReceiptNo": "POS-2026-0001",
      "CustomerID": 1,
      "SaleDate": "2026-11-27T15:04:56.347Z",
      "PaymentMethod": "Cash",
      "PaymentReference": null,
      "Subtotal": 42750,
      "VATRate": 12,
      "VATAmount": 5130,
      "TotalAmount": 47880,
      "AmountTendered": 48000,
      "ChangeAmount": 120,
      "ProcessedBy": 2
    },
    {
      "SaleID": 2,
      "ReceiptNo": "POS-2026-0002",
      "CustomerID": 2,
      "SaleDate": "2026-11-28T15:04:56.347Z",
      "PaymentMethod": "Credit",
      "PaymentReference": "CR-AUTH-2026-02",
      "Subtotal": 52000,
      "VATRate": 12,
      "VATAmount": 6240,
      "TotalAmount": 58240,
      "AmountTendered": null,
      "ChangeAmount": null,
      "ProcessedBy": 2
    }
  ],
  "SaleItem": [
    {
      "SaleItemID": 1,
      "SaleID": 1,
      "ItemID": 10,
      "BatchID": 13,
      "PriceID": 15,
      "WeightKg": 450,
      "PricePerKg": 95,
      "LineTotal": 42750
    },
    {
      "SaleItemID": 2,
      "SaleID": 2,
      "ItemID": 1,
      "BatchID": 2,
      "PriceID": 6,
      "WeightKg": 800,
      "PricePerKg": 65,
      "LineTotal": 52000
    }
  ],
  "Invoice": [
    {
      "InvoiceID": 1,
      "InvoiceNo": "INV-2026-0001",
      "CustomerID": 3,
      "OrderID": 1,
      "SaleID": null,
      "InvoiceDate": "2026-10-04T00:00:00.000Z",
      "DueDate": "2026-11-03T00:00:00.000Z",
      "Subtotal": 125000,
      "ChargesTotal": 3500,
      "VATRate": 12,
      "VATAmount": 15420,
      "TotalAmount": 143920,
      "IssuedBy": 2
    },
    {
      "InvoiceID": 2,
      "InvoiceNo": "INV-2026-0002",
      "CustomerID": 4,
      "OrderID": 2,
      "SaleID": null,
      "InvoiceDate": "2026-07-18T00:00:00.000Z",
      "DueDate": "2026-08-17T00:00:00.000Z",
      "Subtotal": 159750,
      "ChargesTotal": 2250,
      "VATRate": 12,
      "VATAmount": 19440,
      "TotalAmount": 181440,
      "IssuedBy": 2
    },
    {
      "InvoiceID": 3,
      "InvoiceNo": "INV-2026-0003",
      "CustomerID": 5,
      "OrderID": 3,
      "SaleID": null,
      "InvoiceDate": "2026-07-23T00:00:00.000Z",
      "DueDate": "2026-09-21T00:00:00.000Z",
      "Subtotal": 142000,
      "ChargesTotal": 8000,
      "VATRate": 0,
      "VATAmount": 0,
      "TotalAmount": 150000,
      "IssuedBy": 2
    },
    {
      "InvoiceID": 4,
      "InvoiceNo": "INV-2026-0004",
      "CustomerID": 3,
      "OrderID": 4,
      "SaleID": null,
      "InvoiceDate": "2026-09-20T00:00:00.000Z",
      "DueDate": "2026-10-20T00:00:00.000Z",
      "Subtotal": 143000,
      "ChargesTotal": 2000,
      "VATRate": 12,
      "VATAmount": 17400,
      "TotalAmount": 162400,
      "IssuedBy": 2
    },
    {
      "InvoiceID": 5,
      "InvoiceNo": "INV-2026-0005",
      "CustomerID": 2,
      "OrderID": 5,
      "SaleID": null,
      "InvoiceDate": "2026-11-06T00:00:00.000Z",
      "DueDate": "2026-11-21T00:00:00.000Z",
      "Subtotal": 74100,
      "ChargesTotal": 1900,
      "VATRate": 12,
      "VATAmount": 9120,
      "TotalAmount": 85120,
      "IssuedBy": 2
    },
    {
      "InvoiceID": 6,
      "InvoiceNo": "INV-2026-0006",
      "CustomerID": 6,
      "OrderID": 6,
      "SaleID": null,
      "InvoiceDate": "2026-11-18T00:00:00.000Z",
      "DueDate": "2027-01-17T00:00:00.000Z",
      "Subtotal": 166500,
      "ChargesTotal": 4500,
      "VATRate": 12,
      "VATAmount": 20520,
      "TotalAmount": 191520,
      "IssuedBy": 2
    },
    {
      "InvoiceID": 7,
      "InvoiceNo": "INV-2026-0007",
      "CustomerID": 2,
      "OrderID": null,
      "SaleID": 2,
      "InvoiceDate": "2026-11-28T00:00:00.000Z",
      "DueDate": "2026-12-13T00:00:00.000Z",
      "Subtotal": 52000,
      "ChargesTotal": 0,
      "VATRate": 12,
      "VATAmount": 6240,
      "TotalAmount": 58240,
      "IssuedBy": 2
    }
  ],
  "InvoiceLine": [
    {
      "InvoiceLineID": 1,
      "InvoiceID": 1,
      "ItemID": 1,
      "ReleaseItemID": 1,
      "PriceID": 1,
      "QuantityKg": 2000,
      "PricePerKg": 62.5,
      "LineTotal": 125000
    },
    {
      "InvoiceLineID": 2,
      "InvoiceID": 2,
      "ItemID": 1,
      "ReleaseItemID": 2,
      "PriceID": 1,
      "QuantityKg": 1500,
      "PricePerKg": 62.5,
      "LineTotal": 93750
    },
    {
      "InvoiceLineID": 3,
      "InvoiceID": 2,
      "ItemID": 2,
      "ReleaseItemID": 3,
      "PriceID": 2,
      "QuantityKg": 1000,
      "PricePerKg": 66,
      "LineTotal": 66000
    },
    {
      "InvoiceLineID": 4,
      "InvoiceID": 3,
      "ItemID": 3,
      "ReleaseItemID": 4,
      "PriceID": 3,
      "QuantityKg": 2000,
      "PricePerKg": 71,
      "LineTotal": 142000
    },
    {
      "InvoiceLineID": 5,
      "InvoiceID": 4,
      "ItemID": 5,
      "ReleaseItemID": 5,
      "PriceID": 5,
      "QuantityKg": 1200,
      "PricePerKg": 76.5,
      "LineTotal": 91800
    },
    {
      "InvoiceLineID": 6,
      "InvoiceID": 4,
      "ItemID": 7,
      "ReleaseItemID": 6,
      "PriceID": 12,
      "QuantityKg": 800,
      "PricePerKg": 64,
      "LineTotal": 51200
    },
    {
      "InvoiceLineID": 7,
      "InvoiceID": 5,
      "ItemID": 4,
      "ReleaseItemID": 7,
      "PriceID": 9,
      "QuantityKg": 950,
      "PricePerKg": 78,
      "LineTotal": 74100
    },
    {
      "InvoiceLineID": 8,
      "InvoiceID": 6,
      "ItemID": 6,
      "ReleaseItemID": 8,
      "PriceID": 11,
      "QuantityKg": 1200,
      "PricePerKg": 82.5,
      "LineTotal": 99000
    },
    {
      "InvoiceLineID": 9,
      "InvoiceID": 6,
      "ItemID": 8,
      "ReleaseItemID": 9,
      "PriceID": 13,
      "QuantityKg": 1000,
      "PricePerKg": 67.5,
      "LineTotal": 67500
    },
    {
      "InvoiceLineID": 10,
      "InvoiceID": 7,
      "ItemID": 1,
      "ReleaseItemID": null,
      "PriceID": 6,
      "QuantityKg": 800,
      "PricePerKg": 65,
      "LineTotal": 52000
    }
  ],
  "InvoiceCharge": [
    {
      "ChargeID": 1,
      "InvoiceID": 1,
      "ChargeType": "Delivery",
      "Description": "Trucking delivery to Sta. Maria, Bulacan",
      "Amount": 3500
    },
    {
      "ChargeID": 2,
      "InvoiceID": 2,
      "ChargeType": "Handling",
      "Description": "Overhead crane loading and steel strapping",
      "Amount": 2250
    },
    {
      "ChargeID": 3,
      "InvoiceID": 3,
      "ChargeType": "Delivery",
      "Description": "Flatbed delivery to Clark Freeport Zone, Pampanga",
      "Amount": 8000
    },
    {
      "ChargeID": 4,
      "InvoiceID": 4,
      "ChargeType": "Delivery",
      "Description": "Standard delivery to Sta. Maria fabrication yard",
      "Amount": 2000
    },
    {
      "ChargeID": 5,
      "InvoiceID": 5,
      "ChargeType": "Service",
      "Description": "Custom pipe end beveling and threading",
      "Amount": 1900
    },
    {
      "ChargeID": 6,
      "InvoiceID": 6,
      "ChargeType": "Delivery",
      "Description": "10-wheeler flatbed delivery to Quezon City job site",
      "Amount": 4500
    }
  ],
  "Payment": [
    {
      "PaymentID": 1,
      "InvoiceID": 1,
      "PaymentDate": "2026-10-29T00:00:00.000Z",
      "AmountReceived": 142635,
      "WithholdingTax": 1285,
      "PaymentMethod": "Bank Transfer",
      "ReferenceNo": "BDO-TR-88412 / BIR2307-0411",
      "RecordedBy": 3
    },
    {
      "PaymentID": 2,
      "InvoiceID": 2,
      "PaymentDate": "2026-08-25T00:00:00.000Z",
      "AmountReceived": 50000,
      "WithholdingTax": 0,
      "PaymentMethod": "Check",
      "ReferenceNo": "MBTC-CHK-44102",
      "RecordedBy": 3
    },
    {
      "PaymentID": 3,
      "InvoiceID": 6,
      "PaymentDate": "2026-11-28T00:00:00.000Z",
      "AmountReceived": 90000,
      "WithholdingTax": 1710,
      "PaymentMethod": "Bank Transfer",
      "ReferenceNo": "BPI-FT-99301 / BIR2307-0589",
      "RecordedBy": 3
    }
  ],
  "BillingDispute": [
    {
      "DisputeID": 1,
      "InvoiceID": 3,
      "DisputeType": "Quantity",
      "Description": "Customer weighbridge recorded 1,950.000 kg vs invoiced 2,000.000 kg (50.000 kg shortage confirmed against Clark Freeport gate scale slip).",
      "Status": "Resolved",
      "DateFiled": "2026-08-05T00:00:00.000Z",
      "DateResolved": "2026-08-10T00:00:00.000Z",
      "RecordedBy": 3
    },
    {
      "DisputeID": 2,
      "InvoiceID": 4,
      "DisputeType": "Price",
      "Description": "Customer claims agreed verbal discount of PHP 1.50/kg on 2\" Sch 40 GI Pipe; escalated to Admin / Management for price list verification.",
      "Status": "Open",
      "DateFiled": "2026-11-13T00:00:00.000Z",
      "DateResolved": null,
      "RecordedBy": 3
    }
  ],
  "AdjustmentMemo": [
    {
      "MemoID": 1,
      "MemoNo": "CM-2026-0001",
      "InvoiceID": 3,
      "DisputeID": 1,
      "MemoType": "Credit",
      "Amount": 3550,
      "Reason": "Approved credit for verified 50.000 kg delivery shortage on INV-2026-0003 (PEZA VAT-Exempt).",
      "IssueDate": "2026-08-10T00:00:00.000Z",
      "IssuedBy": 3
    },
    {
      "MemoID": 2,
      "MemoNo": "DM-2026-0001",
      "InvoiceID": 5,
      "DisputeID": null,
      "MemoType": "Debit",
      "Amount": 1500,
      "Reason": "Additional overtime crane staging requested during customer pickup.",
      "IssueDate": "2026-11-11T00:00:00.000Z",
      "IssuedBy": 3
    }
  ],
  "Notification": [
    {
      "NotificationID": 2,
      "RoleID": 2,
      "NotificationType": "WeightMismatch",
      "ItemID": 5,
      "ReleaseID": 9,
      "Message": "Weight mismatch flagged on DR-2026-0009 (ORD-2026-0009): Reported 1,020.000 kg vs Delivery Receipt 985.500 kg (-34.500 kg variance) for GIP-020-S40.",
      "IsRead": false,
      "CreatedAt": "2026-12-02T21:04:56.347Z"
    },
    {
      "NotificationID": 4,
      "RoleID": 3,
      "NotificationType": "OverdueInvoice",
      "ItemID": null,
      "ReleaseID": null,
      "Message": "Overdue receivables alert: INV-2026-0002 (Caloocan Infrastructure & Piping Corp.) has PHP 131,440.00 past due by more than 90 days.",
      "IsRead": false,
      "CreatedAt": "2026-12-03T09:04:56.347Z"
    },
    {
      "NotificationID": 3,
      "RoleID": 4,
      "NotificationType": "LowStock",
      "ItemID": 10,
      "ReleaseID": null,
      "Message": "Low stock alert: SPF-FL-040 (4\" Carbon Steel Weld-Neck Flange Set) is at 650.000 kg (reorder level: 800.000 kg).",
      "IsRead": false,
      "CreatedAt": "2026-12-03T15:04:56.506Z"
    },
    {
      "NotificationID": 1,
      "RoleID": 4,
      "NotificationType": "LowStock",
      "ItemID": 4,
      "ReleaseID": null,
      "Message": "Low stock alert: GIP-015-S40 (1-1/2\" Sch 40 Galvanized Iron Pipe) is at 1250.000 kg (reorder level: 1500.000 kg).",
      "IsRead": false,
      "CreatedAt": "2026-12-03T15:04:56.473Z"
    }
  ],
  "AuditLog": [
    {
      "AuditID": 1,
      "UserID": 1,
      "TableName": "PriceList",
      "RecordID": 6,
      "ActionType": "Insert",
      "OldValue": null,
      "NewValue": "{\"ItemCode\":\"BSP-020-S40\",\"PricePerKg\":65.00}",
      "ChangedAt": "2026-11-02T15:04:56.347Z"
    },
    {
      "AuditID": 2,
      "UserID": 4,
      "TableName": "InventoryMovement",
      "RecordID": 15,
      "ActionType": "Insert",
      "OldValue": null,
      "NewValue": "{\"MovementType\":\"Adjust\",\"BatchNo\":\"B-2026-0012\",\"QuantityKg\":-25.000,\"Reason\":\"Physical cycle count reconciliation - edge trim scrap variance\"}",
      "ChangedAt": "2026-11-13T15:04:56.347Z"
    },
    {
      "AuditID": 3,
      "UserID": 2,
      "TableName": "CustomerOrder",
      "RecordID": 6,
      "ActionType": "Update",
      "OldValue": "{\"Status\":\"Verified\"}",
      "NewValue": "{\"Status\":\"Confirmed\"}",
      "ChangedAt": "2026-11-18T15:04:56.347Z"
    },
    {
      "AuditID": 4,
      "UserID": 3,
      "TableName": "AdjustmentMemo",
      "RecordID": 1,
      "ActionType": "Insert",
      "OldValue": null,
      "NewValue": "{\"MemoNo\":\"CM-2026-0001\",\"MemoType\":\"Credit\",\"Amount\":3550.00}",
      "ChangedAt": "2026-08-10T15:04:56.347Z"
    }
  ],
  "AIQueryLog": [
    {
      "QueryID": 1,
      "UserID": 1,
      "QuestionText": "Show all overdue invoices grouped by aging bucket and total remaining balance.",
      "GeneratedSQL": "SELECT AgingBucket, COUNT(*) AS InvoiceCount, SUM(RemainingBalance) AS TotalBalance FROM dbo.vw_ReceivablesAging WHERE DaysOverdue > 0 GROUP BY AgingBucket ORDER BY TotalBalance DESC;",
      "WasExecuted": true,
      "ResultRowCount": 4,
      "AskedAt": "2026-12-03T10:04:56.347Z"
    },
    {
      "QueryID": 2,
      "UserID": 4,
      "QuestionText": "Which steel pipe items are currently at or below their reorder level?",
      "GeneratedSQL": "SELECT ItemCode, ItemName, StockKg, ReorderLevelKg, OldestActiveBatchNo FROM dbo.vw_AI_Warehouse WHERE IsLowStock = 1 ORDER BY StockKg ASC;",
      "WasExecuted": true,
      "ResultRowCount": 2,
      "AskedAt": "2026-12-03T12:04:56.347Z"
    },
    {
      "QueryID": 3,
      "UserID": 3,
      "QuestionText": "List customers with open billing disputes and their current remaining balances.",
      "GeneratedSQL": "SELECT CustomerName, InvoiceNo, RemainingBalance, DaysOverdue, OpenDisputeCount FROM dbo.vw_AI_Accounting WHERE OpenDisputeCount > 0 ORDER BY DaysOverdue DESC;",
      "WasExecuted": true,
      "ResultRowCount": 1,
      "AskedAt": "2026-12-03T14:04:56.347Z"
    },
    {
      "QueryID": 4,
      "UserID": 4,
      "QuestionText": "Show me total invoice revenue and payment collections by customer.",
      "GeneratedSQL": null,
      "WasExecuted": false,
      "ResultRowCount": null,
      "AskedAt": "2026-12-03T14:34:56.347Z"
    },
    {
      "QueryID": 1005,
      "UserID": 2,
      "QuestionText": "Show pending orders awaiting warehouse release",
      "GeneratedSQL": "SELECT TOP (50) OrderID, OrderNo, OrderDate, CustomerName, FulfillmentType, OrderStatus, TotalOrderedKg, EstimatedSubtotal, TotalVerifiedKg, FlaggedMismatchCount, InvoiceNo FROM dbo.vw_AI_Orders WHERE OrderStatus = N'Pending' ORDER BY OrderDate DESC, OrderID DESC",
      "WasExecuted": true,
      "ResultRowCount": 1,
      "AskedAt": "2026-12-03T20:21:34.956Z"
    },
    {
      "QueryID": 2005,
      "UserID": 2,
      "QuestionText": "Show pending orders awaiting warehouse release",
      "GeneratedSQL": "SELECT TOP (50) OrderID, OrderNo, OrderDate, CustomerName, FulfillmentType, OrderStatus, TotalOrderedKg, EstimatedSubtotal, TotalVerifiedKg, FlaggedMismatchCount, InvoiceNo FROM dbo.vw_AI_Orders WHERE OrderStatus = N'Pending' ORDER BY OrderDate DESC, OrderID DESC",
      "WasExecuted": true,
      "ResultRowCount": 1,
      "AskedAt": "2026-12-03T20:23:13.168Z"
    },
    {
      "QueryID": 3005,
      "UserID": 1,
      "QuestionText": "Sino pa ang may utang na lampas 30 days?",
      "GeneratedSQL": "SELECT TOP (50) InvoiceID, InvoiceNo, CustomerID, CustomerName, DueDate, TotalAmount, RemainingBalance, DaysOverdue, AgingBucket, PaymentStatus FROM dbo.vw_ReceivablesAging WHERE DaysOverdue > 30 ORDER BY DaysOverdue DESC, RemainingBalance DESC",
      "WasExecuted": true,
      "ResultRowCount": 3,
      "AskedAt": "2026-12-03T20:26:11.297Z"
    }
  ]
};

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function round2(n) {
    return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
  }

  function round3(n) {
    return Math.round((Number(n || 0) + Number.EPSILON) * 1000) / 1000;
  }

  function todayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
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
        if (parsed && parsed.Role && parsed.SteelItem && parsed.Invoice) return parsed;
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

  /* ---------- Virtual SQL Views & Helpers ---------- */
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
      .filter((p) => Number(p.ItemID) === Number(itemId) && String(p.EffectiveDate).slice(0, 10) <= d)
      .sort((a, b) => {
        const dc = String(b.EffectiveDate).slice(0, 10).localeCompare(String(a.EffectiveDate).slice(0, 10));
        return dc !== 0 ? dc : Number(b.PriceID) - Number(a.PriceID);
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
          .filter((p) => p.ItemID === s.ItemID && String(p.EffectiveDate).slice(0, 10) > today)
          .sort((a, b) => String(a.EffectiveDate).localeCompare(String(b.EffectiveDate)))[0] || null;
        return {
          ItemID: s.ItemID,
          ItemCode: s.ItemCode,
          ItemName: s.ItemName,
          CategoryID: s.CategoryID,
          CategoryName: cat ? cat.CategoryName : '',
          OuterDiameterMm: s.OuterDiameterMm,
          WallThicknessMm: s.WallThicknessMm,
          LengthM: s.LengthM,
          StockKg: Number(s.StockKg),
          ReorderLevelKg: Number(s.ReorderLevelKg),
          IsLowStock: Number(s.StockKg) <= Number(s.ReorderLevelKg),
          PriceID: cur ? cur.PriceID : null,
          PricePerKg: cur ? Number(cur.PricePerKg) : 0,
          EffectiveDate: cur ? cur.EffectiveDate : null,
          ApprovedBy: cur ? cur.ApprovedBy : null,
          ApprovedByName: cur ? getUserName(st, cur.ApprovedBy) : '',
          PriceCreatedAt: cur ? cur.CreatedAt : null,
          NextPriceID: fut ? fut.PriceID : null,
          NextPricePerKg: fut ? Number(fut.PricePerKg) : null,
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
    const sale = inv.SaleID ? st.Sale.find((s) => s.SaleID === inv.SaleID) : null;

    const pays = st.Payment.filter((p) => p.InvoiceID === inv.InvoiceID);
    const memos = st.AdjustmentMemo.filter((m) => m.InvoiceID === inv.InvoiceID);

    const PaidTotal = round2(pays.reduce((s, p) => s + Number(p.AmountReceived || 0), 0));
    const WithholdingTotal = round2(pays.reduce((s, p) => s + Number(p.WithholdingTax || 0), 0));
    const CreditMemoTotal = round2(memos.filter((m) => m.MemoType === 'Credit').reduce((s, m) => s + Number(m.Amount || 0), 0));
    const DebitMemoTotal = round2(memos.filter((m) => m.MemoType === 'Debit').reduce((s, m) => s + Number(m.Amount || 0), 0));
    const RemainingBalance = round2(Number(inv.TotalAmount) + DebitMemoTotal - CreditMemoTotal - PaidTotal - WithholdingTotal);
    const dueIso = String(inv.DueDate).slice(0, 10);
    const DaysOverdue = RemainingBalance > 0 && today > dueIso ? Math.max(0, daysBetween(dueIso, today)) : 0;
    let PaymentStatus = 'Unpaid';
    if (RemainingBalance <= 0) PaymentStatus = 'Paid';
    else if (DaysOverdue > 0) PaymentStatus = 'Overdue';
    else if (PaidTotal + WithholdingTotal + CreditMemoTotal > 0) PaymentStatus = 'Partially Paid';

    return {
      ...inv,
      CustomerCode: cust.CustomerCode || '',
      CustomerName: cust.CustomerName || '',
      CustomerAddress: cust.Address || '',
      TIN: cust.TIN || '',
      CustomerTIN: cust.TIN || '',
      CreditTermDays: Number(cust.CreditTermDays || 0),
      CreditLimit: Number(cust.CreditLimit || 0),
      IsVATExempt: Boolean(cust.IsVATExempt),
      IssuedByName: getUserName(st, inv.IssuedBy),
      OrderNo: ord ? ord.OrderNo : null,
      ReceiptNo: sale ? sale.ReceiptNo : null,
      SourceReferenceNo: ord ? ord.OrderNo : (sale ? sale.ReceiptNo : null),
      SourceType: inv.OrderID ? 'CustomerOrder' : 'POS Credit Sale',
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
          InvoiceID: b.InvoiceID,
          InvoiceNo: b.InvoiceNo,
          InvoiceDate: b.InvoiceDate,
          DueDate: b.DueDate,
          TotalAmount: b.TotalAmount,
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
      .sort((a, b) => b.DaysOverdue - a.DaysOverdue || String(a.DueDate).localeCompare(String(b.DueDate)));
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

  function syncItemStockAndAlert(st, itemId, deltaKg) {
    const item = st.SteelItem.find((s) => Number(s.ItemID) === Number(itemId));
    if (!item) return;
    const nextStock = round3(Number(item.StockKg) + Number(deltaKg));
    if (nextStock < 0) throw new Error('Insufficient stock for ' + item.ItemCode + '.');
    item.StockKg = nextStock;
    if (item.StockKg <= Number(item.ReorderLevelKg)) {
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
          Message: 'Low stock alert: ' + item.ItemCode + ' (' + item.ItemName + ') is at ' + item.StockKg.toFixed(3) + ' kg (Reorder Level: ' + Number(item.ReorderLevelKg).toFixed(3) + ' kg).',
          IsRead: false,
          CreatedAt: new Date().toISOString()
        });
      }
    }
  }

  function execFIFO(st, { itemId, quantityKg, movementType, referenceNo, movedBy }) {
    const qty = round3(quantityKg);
    if (qty <= 0) throw new Error('Quantity must be greater than zero.');
    const batches = st.StockBatch
      .filter((b) => Number(b.ItemID) === Number(itemId) && Number(b.RemainingKg) > 0)
      .sort((a, b) => String(a.DateRecorded).localeCompare(String(b.DateRecorded)) || a.BatchID - b.BatchID);
    const totalAvail = round3(batches.reduce((s, b) => s + Number(b.RemainingKg), 0));
    if (totalAvail < qty) {
      const item = st.SteelItem.find((x) => x.ItemID === Number(itemId));
      throw new Error('Insufficient FIFO stock for ' + (item ? item.ItemCode : 'Item #' + itemId) + '. Available: ' + totalAvail.toFixed(3) + ' kg, Requested: ' + qty.toFixed(3) + ' kg.');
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

  /* ---------- Bilingual AI Assistant Engine ---------- */
  const AI_STARTERS = {
    [ROLES.ADMIN]: [
      'Sino pa ang may utang na lampas 30 days?',
      'Show all overdue invoices',
      'Anong bakal ang mababa na ang stock?',
      'Magkano ang kabuuang benta sa POS?',
      'Show open billing disputes',
      'Show current approved steel prices'
    ],
    [ROLES.BILLING]: [
      'Show pending orders waiting for release',
      'Sino ang may unpaid o overdue na invoice?',
      'Anong mga order ang may weight mismatch?',
      'Show current steel prices per kilo',
      'Magkano ang benta sa POS?',
      'Show open billing disputes'
    ],
    [ROLES.ACCOUNTING]: [
      'Sino pa ang may utang na lampas 30 days?',
      'Show all overdue invoices',
      'Show receivables aging summary by bucket',
      'Show recent payments with withholding tax (EWT)',
      'Show open billing disputes and credit memos'
    ],
    [ROLES.WAREHOUSE]: [
      'Anong bakal ang mababa na ang stock?',
      'Show all active FIFO stock batches oldest first',
      'Show current steel inventory levels',
      'Which steel items are below reorder level?'
    ]
  };

  function handleAIQuery(st, user, question) {
    const q = String(question || '').trim();
    if (!q) return resp(400, { error: 'Please enter a question.' });
    const ql = q.toLowerCase();

    // REQ096: Reject non-SELECT / dangerous SQL keywords
    const forbidden = /\b(insert|update|delete|drop|alter|create|exec|execute|merge|truncate|grant|revoke|deny|xp_|sp_)\b|--|\/\*|;\s*\w/i;
    const baseTableProbe = /\b(dbo\.)?(useraccount|passwordhash|auditlog)\b/i;
    if (forbidden.test(q) || baseTableProbe.test(q)) {
      st.AIQueryLog.push({
        QueryID: nextId(st.AIQueryLog, 'QueryID'),
        UserID: user.userId,
        QuestionText: q.slice(0, 500),
        GeneratedSQL: null,
        WasExecuted: false,
        ResultRowCount: null,
        AskedAt: new Date().toISOString()
      });
      saveState(st);
      return resp(200, {
        wasExecuted: false,
        blocked: true,
        summary: 'Security Guard (REQ095/REQ096): Only read-only SELECT queries over your role-permitted views (via kilobill_ai_readonly) are allowed. Write operations, DDL, and restricted base tables are blocked and logged.',
        sql: null,
        columns: [],
        rows: [],
        linkTarget: null
      });
    }

    const role = user.roleName;
    const canSee = {
      invoices: [ROLES.ADMIN, ROLES.BILLING, ROLES.ACCOUNTING].includes(role),
      orders: [ROLES.ADMIN, ROLES.BILLING].includes(role),
      pos: [ROLES.ADMIN, ROLES.BILLING].includes(role),
      payments: [ROLES.ADMIN, ROLES.ACCOUNTING].includes(role),
      disputes: [ROLES.ADMIN, ROLES.BILLING, ROLES.ACCOUNTING].includes(role),
      inventory: [ROLES.ADMIN, ROLES.BILLING, ROLES.WAREHOUSE].includes(role),
      batches: [ROLES.ADMIN, ROLES.WAREHOUSE].includes(role),
      prices: [ROLES.ADMIN, ROLES.BILLING, ROLES.WAREHOUSE].includes(role)
    };

    let sql = '';
    let rows = [];
    let summary = '';
    let linkTarget = null;

    if (/(utang|lampas|overdue|30 days|60 days|90 days|aging|receivable|unpaid|hindi pa bayad|balanse)/i.test(ql)) {
      if (!canSee.invoices) {
        return resp(200, {
          wasExecuted: false,
          summary: 'Your role (' + role + ') does not have access to invoice or receivables views. Try asking about steel stock levels or FIFO batches.',
          sql: null, columns: [], rows: [], linkTarget: null
        });
      }
      const balances = getAllInvoiceBalances(st);
      if (/(aging|bucket)/i.test(ql)) {
        const aging = getReceivablesAgingRows(st);
        const map = new Map();
        for (const r of aging) {
          if (!map.has(r.AgingBucket)) map.set(r.AgingBucket, { AgingBucket: r.AgingBucket, InvoiceCount: 0, TotalBalance: 0 });
          const e = map.get(r.AgingBucket);
          e.InvoiceCount += 1;
          e.TotalBalance = round2(e.TotalBalance + r.RemainingBalance);
        }
        rows = Array.from(map.values());
        sql = 'SELECT AgingBucket, COUNT(*) AS InvoiceCount, SUM(RemainingBalance) AS TotalBalance FROM dbo.vw_ReceivablesAging GROUP BY AgingBucket;';
        const tot = round2(rows.reduce((s, r) => s + r.TotalBalance, 0));
        summary = 'Found ' + aging.length + ' open receivable invoice(s) totaling ₱' + tot.toLocaleString('en-PH', { minimumFractionDigits: 2 }) + ' across ' + rows.length + ' aging bucket(s).';
      } else {
        const minDays = /30/.test(ql) ? 30 : (/60/.test(ql) ? 60 : (/90/.test(ql) ? 90 : (/(overdue|lampas)/i.test(ql) ? 1 : 0)));
        const filtered = balances
          .filter((b) => b.RemainingBalance > 0 && b.DaysOverdue >= minDays)
          .sort((a, b) => b.DaysOverdue - a.DaysOverdue);
        rows = filtered.map((b) => ({
          InvoiceID: b.InvoiceID,
          InvoiceNo: b.InvoiceNo,
          CustomerName: b.CustomerName,
          DueDate: String(b.DueDate).slice(0, 10),
          RemainingBalance: b.RemainingBalance,
          DaysOverdue: b.DaysOverdue,
          PaymentStatus: b.PaymentStatus
        }));
        sql = 'SELECT InvoiceID, InvoiceNo, CustomerName, DueDate, RemainingBalance, DaysOverdue, PaymentStatus FROM dbo.vw_InvoiceBalance WHERE RemainingBalance > 0' + (minDays > 0 ? ' AND DaysOverdue >= ' + minDays : '') + ' ORDER BY DaysOverdue DESC;';
        const tot = round2(rows.reduce((s, r) => s + r.RemainingBalance, 0));
        summary = rows.length
          ? 'Found ' + rows.length + ' invoice(s) matching your receivables query with total remaining balance of ₱' + tot.toLocaleString('en-PH', { minimumFractionDigits: 2 }) + '. Click any row to open the invoice.'
          : 'No unpaid/overdue invoices matched that criteria.';
        linkTarget = { type: 'invoice', idField: 'InvoiceID' };
      }
    } else if (/(low stock|mababa|kulang|reorder|ubos)/i.test(ql)) {
      if (!canSee.inventory) {
        return resp(200, { wasExecuted: false, summary: 'Your role (' + role + ') does not have access to inventory views.', sql: null, columns: [], rows: [], linkTarget: null });
      }
      const low = st.SteelItem.filter((s) => s.IsActive && Number(s.StockKg) <= Number(s.ReorderLevelKg));
      rows = low.map((s) => ({
        ItemID: s.ItemID,
        ItemCode: s.ItemCode,
        ItemName: s.ItemName,
        StockKg: Number(s.StockKg),
        ReorderLevelKg: Number(s.ReorderLevelKg),
        StockStatus: 'Low Stock'
      }));
      sql = 'SELECT ItemID, ItemCode, ItemName, StockKg, ReorderLevelKg, StockStatus FROM dbo.vw_AI_Inventory WHERE StockKg <= ReorderLevelKg ORDER BY StockKg ASC;';
      summary = rows.length
        ? 'Alert: ' + rows.length + ' steel item(s) are currently at or below their reorder level in kilograms.'
        : 'All active steel items are currently above their reorder levels.';
      linkTarget = { type: 'item', idField: 'ItemID' };
    } else if (/(batch|fifo|pinakaluma|oldest)/i.test(ql)) {
      if (!canSee.batches) {
        return resp(200, { wasExecuted: false, summary: 'FIFO batch lookup is restricted to Warehouse Staff and Admin / Management.', sql: null, columns: [], rows: [], linkTarget: null });
      }
      const active = st.StockBatch
        .filter((b) => Number(b.RemainingKg) > 0)
        .sort((a, b) => String(a.DateRecorded).localeCompare(String(b.DateRecorded)));
      rows = active.map((b) => {
        const it = st.SteelItem.find((s) => s.ItemID === b.ItemID) || {};
        return {
          BatchID: b.BatchID,
          ItemID: b.ItemID,
          BatchNo: b.BatchNo,
          ItemCode: it.ItemCode || '',
          ItemName: it.ItemName || '',
          SourceType: b.SourceType,
          RemainingKg: Number(b.RemainingKg),
          DateRecorded: String(b.DateRecorded).slice(0, 10)
        };
      });
      sql = 'SELECT BatchID, ItemID, BatchNo, ItemCode, ItemName, SourceType, RemainingKg, DateRecorded FROM dbo.vw_AI_StockBatches WHERE RemainingKg > 0 ORDER BY DateRecorded ASC;';
      summary = 'Showing ' + rows.length + ' active FIFO batch(es) ordered oldest-first (DateRecorded ASC).';
      linkTarget = { type: 'item', idField: 'ItemID' };
    } else if (/(stock|inventory|bakal|pipe|catalog)/i.test(ql)) {
      if (!canSee.inventory) {
        return resp(200, { wasExecuted: false, summary: 'Your role (' + role + ') does not have access to inventory views.', sql: null, columns: [], rows: [], linkTarget: null });
      }
      rows = st.SteelItem.filter((s) => s.IsActive).map((s) => ({
        ItemID: s.ItemID,
        ItemCode: s.ItemCode,
        ItemName: s.ItemName,
        StockKg: Number(s.StockKg),
        ReorderLevelKg: Number(s.ReorderLevelKg),
        StockStatus: Number(s.StockKg) <= Number(s.ReorderLevelKg) ? 'Low Stock' : 'In Stock'
      }));
      sql = 'SELECT ItemID, ItemCode, ItemName, StockKg, ReorderLevelKg, StockStatus FROM dbo.vw_AI_Inventory ORDER BY ItemCode ASC;';
      const totKg = round3(rows.reduce((s, r) => s + r.StockKg, 0));
      summary = 'Total active steel inventory across ' + rows.length + ' item(s) is ' + totKg.toLocaleString('en-PH', { minimumFractionDigits: 3 }) + ' kg.';
      linkTarget = { type: 'item', idField: 'ItemID' };
    } else if (/(price|presyo|rate|per kilo)/i.test(ql)) {
      const prices = getCurrentPriceList(st);
      rows = prices.map((p) => ({
        ItemID: p.ItemID,
        ItemCode: p.ItemCode,
        ItemName: p.ItemName,
        PricePerKg: p.PricePerKg,
        EffectiveDate: String(p.EffectiveDate).slice(0, 10),
        ApprovedByName: p.ApprovedByName
      }));
      sql = 'SELECT ItemID, ItemCode, ItemName, PricePerKg, EffectiveDate, ApprovedByName FROM dbo.vw_CurrentPriceList ORDER BY ItemCode ASC;';
      summary = 'Showing ' + rows.length + ' active approved per-kilo steel price(s) from vw_CurrentPriceList.';
      linkTarget = { type: 'item', idField: 'ItemID' };
    } else if (/(mismatch|discrepancy|flagged|variance|magkaiba|hindi\s+tugma|timbang)/i.test(ql)) {
      if (!canSee.orders) {
        return resp(200, { wasExecuted: false, summary: 'Order and release verification views are restricted to Billing Clerk and Admin / Management.', sql: null, columns: [], rows: [], linkTarget: null });
      }
      const flagged = st.ReleaseItem.filter((ri) => ri.IsFlagged);
      rows = flagged.map((ri) => {
        const wr = st.WarehouseRelease.find((w) => w.ReleaseID === ri.ReleaseID) || {};
        const o = st.CustomerOrder.find((x) => x.OrderID === wr.OrderID) || {};
        const c = st.Customer.find((x) => x.CustomerID === o.CustomerID) || {};
        return {
          OrderID: o.OrderID,
          OrderNo: o.OrderNo,
          CustomerName: c.CustomerName || '',
          DeliveryReceiptNo: wr.DeliveryReceiptNo || '',
          ReportedKg: Number(ri.ReportedKg),
          DeliveryReceiptKg: ri.DeliveryReceiptKg !== null ? Number(ri.DeliveryReceiptKg) : null,
          Status: 'Weight Mismatch'
        };
      });
      sql = 'SELECT OrderID, OrderNo, CustomerName, DeliveryReceiptNo, ReportedKg, DeliveryReceiptKg FROM dbo.vw_AI_Orders WHERE IsFlagged = 1;';
      summary = rows.length
        ? 'Found ' + rows.length + ' flagged weight mismatch item(s) requiring Billing Clerk reconciliation.'
        : 'No unresolved weight mismatches found.';
      linkTarget = { type: 'order', idField: 'OrderID' };
    } else if (/(order|pending|delivery|pickup)/i.test(ql)) {
      if (!canSee.orders) {
        return resp(200, { wasExecuted: false, summary: 'Customer orders view is restricted to Billing Clerk and Admin / Management.', sql: null, columns: [], rows: [], linkTarget: null });
      }
      const pendOnly = /pending/i.test(ql);
      const list = st.CustomerOrder.filter((o) => !pendOnly || o.Status === 'Pending');
      rows = list.map((o) => {
        const c = st.Customer.find((x) => x.CustomerID === o.CustomerID) || {};
        return {
          OrderID: o.OrderID,
          OrderNo: o.OrderNo,
          CustomerName: c.CustomerName || '',
          OrderDate: String(o.OrderDate).slice(0, 10),
          FulfillmentType: o.FulfillmentType,
          Status: o.Status
        };
      });
      sql = 'SELECT OrderID, OrderNo, CustomerName, OrderDate, FulfillmentType, Status FROM dbo.vw_AI_Orders' + (pendOnly ? " WHERE Status = N'Pending'" : '') + ' ORDER BY OrderDate DESC;';
      summary = 'Found ' + rows.length + (pendOnly ? ' pending' : '') + ' customer order(s). Click any row to open order details.';
      linkTarget = { type: 'order', idField: 'OrderID' };
    } else if (/(dispute|memo|credit memo|debit memo|reklamo)/i.test(ql)) {
      if (!canSee.disputes) {
        return resp(200, { wasExecuted: false, summary: 'Billing disputes view is restricted to Billing Clerk, Accounting Staff, and Admin / Management.', sql: null, columns: [], rows: [], linkTarget: null });
      }
      rows = st.BillingDispute.map((d) => {
        const inv = st.Invoice.find((i) => i.InvoiceID === d.InvoiceID) || {};
        const c = st.Customer.find((x) => x.CustomerID === inv.CustomerID) || {};
        return {
          DisputeID: d.DisputeID,
          InvoiceNo: inv.InvoiceNo || '',
          CustomerName: c.CustomerName || '',
          DisputeType: d.DisputeType,
          Status: d.Status,
          DateFiled: String(d.DateFiled).slice(0, 10)
        };
      });
      sql = 'SELECT DisputeID, InvoiceNo, CustomerName, DisputeType, Status, DateFiled FROM dbo.vw_AI_Disputes ORDER BY DateFiled DESC;';
      summary = 'Showing ' + rows.length + ' billing dispute record(s) (' + rows.filter((r) => r.Status === 'Open').length + ' Open).';
      linkTarget = { type: 'dispute', idField: 'DisputeID' };
    } else if (/(payment|bayad|ewt|withholding|collection)/i.test(ql)) {
      if (!canSee.payments) {
        return resp(200, { wasExecuted: false, summary: 'Payment & EWT records are restricted to Accounting Staff and Admin / Management.', sql: null, columns: [], rows: [], linkTarget: null });
      }
      rows = st.Payment.map((p) => {
        const inv = st.Invoice.find((i) => i.InvoiceID === p.InvoiceID) || {};
        const c = st.Customer.find((x) => x.CustomerID === inv.CustomerID) || {};
        return {
          InvoiceID: p.InvoiceID,
          InvoiceNo: inv.InvoiceNo || '',
          CustomerName: c.CustomerName || '',
          PaymentDate: String(p.PaymentDate).slice(0, 10),
          PaymentMethod: p.PaymentMethod,
          AmountReceived: Number(p.AmountReceived),
          WithholdingTax: Number(p.WithholdingTax)
        };
      });
      sql = 'SELECT InvoiceID, InvoiceNo, CustomerName, PaymentDate, PaymentMethod, AmountReceived, WithholdingTax FROM dbo.vw_AI_Payments ORDER BY PaymentDate DESC;';
      const totPaid = round2(rows.reduce((s, r) => s + r.AmountReceived, 0));
      const totEwt = round2(rows.reduce((s, r) => s + r.WithholdingTax, 0));
      summary = 'Found ' + rows.length + ' payment(s): ₱' + totPaid.toLocaleString('en-PH', { minimumFractionDigits: 2 }) + ' collected + ₱' + totEwt.toLocaleString('en-PH', { minimumFractionDigits: 2 }) + ' BIR EWT.';
      linkTarget = { type: 'invoice', idField: 'InvoiceID' };
    } else if (/(pos|benta|sale|sales|kita|receipt)/i.test(ql)) {
      if (!canSee.pos) {
        return resp(200, { wasExecuted: false, summary: 'POS sales view is restricted to Billing Clerk and Admin / Management.', sql: null, columns: [], rows: [], linkTarget: null });
      }
      rows = st.Sale.map((s) => {
        const c = s.CustomerID ? st.Customer.find((x) => x.CustomerID === s.CustomerID) : null;
        return {
          SaleID: s.SaleID,
          ReceiptNo: s.ReceiptNo,
          CustomerName: c ? c.CustomerName : 'Walk-In Customer',
          SaleDate: String(s.SaleDate).slice(0, 10),
          PaymentMethod: s.PaymentMethod,
          TotalAmount: Number(s.TotalAmount)
        };
      });
      sql = 'SELECT SaleID, ReceiptNo, CustomerName, SaleDate, PaymentMethod, TotalAmount FROM dbo.vw_AI_Sales ORDER BY SaleDate DESC;';
      const tot = round2(rows.reduce((s, r) => s + r.TotalAmount, 0));
      summary = 'Found ' + rows.length + ' POS counter sale(s) totaling ₱' + tot.toLocaleString('en-PH', { minimumFractionDigits: 2 }) + '.';
      linkTarget = { type: 'sale', idField: 'SaleID' };
    } else if (/(customer|kliyente|client)/i.test(ql)) {
      if (!canSee.invoices) {
        return resp(200, { wasExecuted: false, summary: 'Customer profiles are restricted to Billing, Accounting, and Admin roles.', sql: null, columns: [], rows: [], linkTarget: null });
      }
      const balances = getAllInvoiceBalances(st);
      rows = st.Customer.filter((c) => c.IsActive).map((c) => ({
        CustomerID: c.CustomerID,
        CustomerCode: c.CustomerCode,
        CustomerName: c.CustomerName,
        CreditTermDays: c.CreditTermDays,
        CreditLimit: Number(c.CreditLimit),
        UnpaidBalance: round2(balances.filter((b) => b.CustomerID === c.CustomerID && b.RemainingBalance > 0).reduce((s, b) => s + b.RemainingBalance, 0))
      }));
      sql = 'SELECT CustomerID, CustomerCode, CustomerName, CreditTermDays, CreditLimit, UnpaidBalance FROM dbo.vw_AI_Billing ORDER BY UnpaidBalance DESC;';
      summary = 'Showing ' + rows.length + ' active customer(s) and their live unpaid balances.';
      linkTarget = { type: 'customer', idField: 'CustomerID' };
    } else {
      st.AIQueryLog.push({
        QueryID: nextId(st.AIQueryLog, 'QueryID'),
        UserID: user.userId,
        QuestionText: q.slice(0, 500),
        GeneratedSQL: null,
        WasExecuted: false,
        ResultRowCount: null,
        AskedAt: new Date().toISOString()
      });
      saveState(st);
      return resp(200, {
        wasExecuted: false,
        summary: 'I could not map that question to one of your permitted read-only views (REQ071). Try clicking one of the English or Filipino starter questions above!',
        sql: null, columns: [], rows: [], linkTarget: null
      });
    }

    st.AIQueryLog.push({
      QueryID: nextId(st.AIQueryLog, 'QueryID'),
      UserID: user.userId,
      QuestionText: q.slice(0, 500),
      GeneratedSQL: sql,
      WasExecuted: true,
      ResultRowCount: rows.length,
      AskedAt: new Date().toISOString()
    });
    saveState(st);
    const columns = rows.length ? Object.keys(rows[0]) : [];
    return resp(200, { wasExecuted: true, summary, sql, columns, rows, linkTarget });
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
          .sort((a, b) => String(b.CreatedAt).localeCompare(String(a.CreatedAt)));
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
        if (n) { n.IsRead = true; saveState(st); }
        return resp(200, { NotificationID: nid, IsRead: true });
      }

      /* ---------- DASHBOARD ---------- */
      if (m === 'GET' && path === '/api/dashboard') {
        const balances = getAllInvoiceBalances(st);
        const aging = getReceivablesAgingRows(st);
        const totalRec = round2(balances.reduce((s, x) => s + Math.max(0, x.RemainingBalance), 0));
        const overdueInvs = balances.filter((x) => x.PaymentStatus === 'Overdue');
        const overdueAmt = round2(overdueInvs.reduce((s, x) => s + x.RemainingBalance, 0));
        const totalCollected = round2(st.Payment.reduce((s, p) => s + Number(p.AmountReceived || 0), 0));
        const totalEWT = round2(st.Payment.reduce((s, p) => s + Number(p.WithholdingTax || 0), 0));
        const openDisputes = st.BillingDispute.filter((d) => d.Status === 'Open').length;
        const activeItems = st.SteelItem.filter((s) => s.IsActive);
        const totalStockKg = round3(activeItems.reduce((s, i) => s + Number(i.StockKg || 0), 0));
        const lowStockCount = activeItems.filter((i) => Number(i.StockKg) <= Number(i.ReorderLevelKg)).length;
        const activeBatches = st.StockBatch.filter((x) => Number(x.RemainingKg) > 0).length;
        const pendingOrders = st.CustomerOrder.filter((o) => o.Status === 'Pending').length;
        const flaggedCount = st.ReleaseItem.filter((ri) => ri.IsFlagged).length;
        const readyToInv = st.CustomerOrder.filter((o) => ['Verified', 'Confirmed'].includes(o.Status)).length;
        const posTotal = round2(st.Sale.reduce((s, x) => s + Number(x.TotalAmount || 0), 0));
        const invOrderTotal = round2(st.Invoice.filter((i) => i.OrderID).reduce((s, i) => s + Number(i.TotalAmount || 0), 0));

        let kpis = [];
        if (user.roleName === ROLES.ADMIN) {
          kpis = [
            { key: 'totalRevenue', label: 'Total Sales & Billed', value: round2(invOrderTotal + posTotal), format: 'peso', subtext: st.Invoice.length + ' invoices · ' + st.Sale.length + ' POS sales', tone: 'navy', targetScreen: 'reports' },
            { key: 'totalReceivables', label: 'Open Receivables', value: totalRec, format: 'peso', subtext: balances.filter((x) => x.RemainingBalance > 0).length + ' unpaid invoice(s)', tone: 'copper', targetScreen: 'receivables' },
            { key: 'overdueAmount', label: 'Overdue Balance', value: overdueAmt, format: 'peso', subtext: overdueInvs.length + ' overdue invoice(s)', tone: overdueInvs.length ? 'crimson' : 'emerald', targetScreen: 'receivables' },
            { key: 'totalStockKg', label: 'Total Steel Stock', value: totalStockKg, format: 'kg', subtext: activeItems.length + ' active steel SKUs', tone: 'navy', targetScreen: 'inventory' },
            { key: 'lowStockItems', label: 'Low-Stock Alerts', value: lowStockCount, format: 'number', subtext: 'At or below reorder level', tone: lowStockCount ? 'crimson' : 'emerald', targetScreen: 'inventory' },
            { key: 'openDisputes', label: 'Open Disputes', value: openDisputes, format: 'number', subtext: st.BillingDispute.length + ' total disputes', tone: openDisputes ? 'amber' : 'emerald', targetScreen: 'disputes' }
          ];
        } else if (user.roleName === ROLES.BILLING) {
          kpis = [
            { key: 'pendingOrders', label: 'Pending Orders', value: pendingOrders, format: 'number', subtext: 'Awaiting warehouse release', tone: 'navy', targetScreen: 'orders' },
            { key: 'flaggedMismatches', label: 'Weight Mismatches', value: flaggedCount, format: 'number', subtext: 'Needs DR verification', tone: flaggedCount ? 'crimson' : 'emerald', targetScreen: 'verify-quantity' },
            { key: 'readyToInvoice', label: 'Ready to Invoice', value: readyToInv, format: 'number', subtext: 'Verified orders uninvoiced', tone: 'copper', targetScreen: 'invoices' },
            { key: 'openReceivables', label: 'Open Receivables', value: totalRec, format: 'peso', subtext: overdueInvs.length + ' overdue invoice(s)', tone: 'amber', targetScreen: 'receivables' },
            { key: 'posTotal', label: 'Counter POS Sales', value: posTotal, format: 'peso', subtext: st.Sale.length + ' completed receipt(s)', tone: 'emerald', targetScreen: 'pos' }
          ];
        } else if (user.roleName === ROLES.ACCOUNTING) {
          kpis = [
            { key: 'totalReceivables', label: 'Total Receivables', value: totalRec, format: 'peso', subtext: balances.filter((x) => x.RemainingBalance > 0).length + ' open invoice(s)', tone: 'navy', targetScreen: 'receivables' },
            { key: 'overdueAmount', label: 'Overdue Balance', value: overdueAmt, format: 'peso', subtext: overdueInvs.length + ' overdue invoice(s)', tone: overdueInvs.length ? 'crimson' : 'emerald', targetScreen: 'receivables' },
            { key: 'totalCollected', label: 'Total Collections Posted', value: totalCollected, format: 'peso', subtext: 'Cash, Check & Bank Transfers', tone: 'emerald', targetScreen: 'receivables' },
            { key: 'totalEWT', label: 'Total Withholding Tax (EWT)', value: totalEWT, format: 'peso', subtext: 'BIR Form 2307 credits applied', tone: 'copper', targetScreen: 'receivables' },
            { key: 'openDisputes', label: 'Open Billing Disputes', value: openDisputes, format: 'number', subtext: st.BillingDispute.length + ' total recorded disputes', tone: openDisputes ? 'amber' : 'emerald', targetScreen: 'disputes' }
          ];
        } else {
          kpis = [
            { key: 'totalStockKg', label: 'Total Steel Inventory', value: totalStockKg, format: 'kg', subtext: 'Across ' + activeItems.length + ' active steel items', tone: 'navy', targetScreen: 'inventory' },
            { key: 'lowStockItems', label: 'Low-Stock Items', value: lowStockCount, format: 'number', subtext: 'At or below reorder level', tone: lowStockCount ? 'crimson' : 'emerald', targetScreen: 'inventory' },
            { key: 'activeBatches', label: 'Active FIFO Batches', value: activeBatches, format: 'number', subtext: 'Oldest-first stock queues', tone: 'copper', targetScreen: 'inventory' },
            { key: 'pendingOrders', label: 'Pending Orders to Release', value: pendingOrders, format: 'number', subtext: 'Ready for warehouse dispatch', tone: 'amber', targetScreen: 'inventory' },
            { key: 'flaggedMismatches', label: 'Weight Mismatches', value: flaggedCount, format: 'number', subtext: 'Awaiting billing reconciliation', tone: flaggedCount ? 'crimson' : 'emerald', targetScreen: 'inventory' }
          ];
        }

        // Sales Trend
        const dateMap = new Map();
        for (const i of st.Invoice) {
          if (!i.OrderID) continue;
          const d = String(i.InvoiceDate).slice(0, 10);
          if (!dateMap.has(d)) dateMap.set(d, { label: d, invoiced: 0, pos: 0, total: 0 });
          const e = dateMap.get(d);
          e.invoiced = round2(e.invoiced + Number(i.TotalAmount));
          e.total = round2(e.invoiced + e.pos);
        }
        for (const s of st.Sale) {
          const d = String(s.SaleDate).slice(0, 10);
          if (!dateMap.has(d)) dateMap.set(d, { label: d, invoiced: 0, pos: 0, total: 0 });
          const e = dateMap.get(d);
          e.pos = round2(e.pos + Number(s.TotalAmount));
          e.total = round2(e.invoiced + e.pos);
        }
        const salesTrend = Array.from(dateMap.values()).sort((a, b) => a.label.localeCompare(b.label));

        // Aging Buckets
        const bucketOrder = ['Current', '1-30 Days', '31-60 Days', '61-90 Days', '90+ Days'];
        const agingBuckets = bucketOrder.map((lbl) => {
          const mRows = aging.filter((r) => r.AgingBucket === lbl);
          return { label: lbl, amount: round2(mRows.reduce((s, r) => s + r.RemainingBalance, 0)), count: mRows.length };
        });

        // Customer Receivables
        const custRecMap = new Map();
        for (const r of aging) {
          if (!custRecMap.has(r.CustomerID)) custRecMap.set(r.CustomerID, { label: r.CustomerName, code: r.CustomerCode, amount: 0 });
          custRecMap.get(r.CustomerID).amount = round2(custRecMap.get(r.CustomerID).amount + r.RemainingBalance);
        }
        const customerReceivables = Array.from(custRecMap.values()).sort((a, b) => b.amount - a.amount).slice(0, 6);

        // Payment Methods
        const pmMap = new Map();
        for (const p of st.Payment) {
          pmMap.set(p.PaymentMethod, round2((pmMap.get(p.PaymentMethod) || 0) + Number(p.AmountReceived)));
        }
        for (const s of st.Sale) {
          pmMap.set(s.PaymentMethod, round2((pmMap.get(s.PaymentMethod) || 0) + Number(s.TotalAmount)));
        }
        const paymentMethods = Array.from(pmMap.entries()).map(([label, amount]) => ({ label, amount }));

        // Stock Levels
        const stockLevels = activeItems
          .map((s) => ({ code: s.ItemCode, name: s.ItemName, stockKg: Number(s.StockKg), reorderLevelKg: Number(s.ReorderLevelKg) }))
          .sort((a, b) => (a.stockKg - a.reorderLevelKg) - (b.stockKg - b.reorderLevelKg))
          .slice(0, 8);

        const notifications = st.Notification
          .filter((n) => user.roleName === ROLES.ADMIN || Number(n.RoleID) === Number(user.roleId))
          .map((n) => ({ ...n, RoleName: getRoleName(st, n.RoleID) }))
          .sort((a, b) => String(b.CreatedAt).localeCompare(String(a.CreatedAt)));

        return resp(200, {
          role: user.roleName,
          kpis,
          notifications,
          unreadCount: notifications.filter((n) => !n.IsRead).length,
          charts: { salesTrend, agingBuckets, customerReceivables, paymentMethods, stockLevels },
          recentActivity: st.AuditLog.slice(-8).reverse().map((a) => ({ ...a, FullName: getUserName(st, a.UserID) }))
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
            if (activeFilter === '1' || activeFilter === 'true') { if (!c.IsActive) return false; }
            else if (activeFilter === '0' || activeFilter === 'false') { if (c.IsActive) return false; }
            if (q && !(String(c.CustomerCode).toLowerCase().includes(q) || String(c.CustomerName).toLowerCase().includes(q) || String(c.ContactPerson || '').toLowerCase().includes(q) || String(c.TIN || '').toLowerCase().includes(q))) return false;
            return true;
          })
          .map((c) => {
            const cInvs = balances.filter((i) => i.CustomerID === c.CustomerID);
            const unpaid = round2(cInvs.filter((i) => i.RemainingBalance > 0).reduce((s, i) => s + i.RemainingBalance, 0));
            return {
              ...c,
              CurrentUnpaidBalance: unpaid,
              OpenInvoiceCount: cInvs.filter((i) => i.RemainingBalance > 0).length,
              OverdueInvoiceCount: cInvs.filter((i) => i.PaymentStatus === 'Overdue').length
            };
          });
        const summary = {
          total: customers.length,
          active: customers.filter((c) => c.IsActive).length,
          vatExempt: customers.filter((c) => c.IsVATExempt).length,
          totalUnpaid: round2(customers.reduce((s, c) => s + c.CurrentUnpaidBalance, 0))
        };
        return resp(200, { customers, summary });
      }

      if (m === 'GET' && (match = path.match(/^\/api\/customers\/(\d+)$/))) {
        const deny = requireRoles(user, [ROLES.BILLING, ROLES.ACCOUNTING, ROLES.ADMIN]);
        if (deny) return deny;
        const cid = Number(match[1]);
        const c = st.Customer.find((x) => x.CustomerID === cid);
        if (!c) return resp(404, { error: 'Customer not found.' });
        const invs = getAllInvoiceBalances(st).filter((i) => i.CustomerID === cid);
        const ords = st.CustomerOrder.filter((o) => o.CustomerID === cid).sort((a, b) => b.OrderID - a.OrderID);
        const unpaid = round2(invs.filter((i) => i.RemainingBalance > 0).reduce((s, i) => s + i.RemainingBalance, 0));
        return resp(200, {
          customer: { ...c, CurrentUnpaidBalance: unpaid },
          recentOrders: ords.slice(0, 10),
          recentInvoices: invs.slice(0, 10)
        });
      }

      if (m === 'POST' && path === '/api/customers') {
        const deny = requireRoles(user, [ROLES.BILLING]);
        if (deny) return deny;
        const name = String(pick(b, 'CustomerName', 'customerName') || '').trim();
        if (!name) return resp(400, { error: 'Customer name is required.' });
        const terms = Number(pick(b, 'CreditTermDays', 'creditTermDays') || 0);
        if (![0, 15, 30, 60].includes(terms)) return resp(400, { error: 'CreditTermDays must be 0, 15, 30, or 60.' });
        const code = String(pick(b, 'CustomerCode', 'customerCode') || '').trim() || nextSeqCode(st.Customer, 'CustomerCode', 'CUST-');
        if (st.Customer.some((x) => x.CustomerCode.toLowerCase() === code.toLowerCase())) {
          return resp(409, { error: 'Customer code already exists.' });
        }
        const created = {
          CustomerID: nextId(st.Customer, 'CustomerID'),
          CustomerCode: code,
          CustomerName: name,
          ContactPerson: pick(b, 'ContactPerson', 'contactPerson') || null,
          ContactNumber: pick(b, 'ContactNumber', 'contactNumber') || null,
          Email: pick(b, 'Email', 'email') || null,
          Address: pick(b, 'Address', 'address') || null,
          TIN: pick(b, 'TIN', 'tin') || null,
          CreditTermDays: terms,
          CreditLimit: round2(pick(b, 'CreditLimit', 'creditLimit') || 0),
          IsVATExempt: Boolean(pick(b, 'IsVATExempt', 'isVATExempt')),
          IsActive: true
        };
        st.Customer.push(created);
        logAudit(st, user.userId, 'Customer', created.CustomerID, 'Insert', null, created);
        saveState(st);
        return resp(201, { customer: { ...created, CurrentUnpaidBalance: 0 } });
      }

      if (m === 'PUT' && (match = path.match(/^\/api\/customers\/(\d+)$/))) {
        const deny = requireRoles(user, [ROLES.BILLING]);
        if (deny) return deny;
        const cid = Number(match[1]);
        const c = st.Customer.find((x) => x.CustomerID === cid);
        if (!c) return resp(404, { error: 'Customer not found.' });
        const old = clone(c);
        c.CustomerName = String(pick(b, 'CustomerName', 'customerName') || c.CustomerName).trim();
        c.ContactPerson = pick(b, 'ContactPerson', 'contactPerson') ?? c.ContactPerson;
        c.ContactNumber = pick(b, 'ContactNumber', 'contactNumber') ?? c.ContactNumber;
        c.Email = pick(b, 'Email', 'email') ?? c.Email;
        c.Address = pick(b, 'Address', 'address') ?? c.Address;
        c.TIN = pick(b, 'TIN', 'tin') ?? c.TIN;
        const terms = pick(b, 'CreditTermDays', 'creditTermDays');
        if (terms !== undefined) c.CreditTermDays = Number(terms);
        const lim = pick(b, 'CreditLimit', 'creditLimit');
        if (lim !== undefined) c.CreditLimit = round2(lim);
        const vatEx = pick(b, 'IsVATExempt', 'isVATExempt');
        if (vatEx !== undefined) c.IsVATExempt = Boolean(vatEx);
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
        c.IsActive = nextActive !== undefined ? Boolean(nextActive) : !c.IsActive;
        logAudit(st, user.userId, 'Customer', c.CustomerID, 'Update', { IsActive: oldActive }, { IsActive: c.IsActive });
        saveState(st);
        return resp(200, { customer: c });
      }

      if (m === 'POST' && path === '/api/customers/import') {
        const deny = requireRoles(user, [ROLES.BILLING]);
        if (deny) return deny;
        const rows = Array.isArray(b.customers) ? b.customers : (Array.isArray(b) ? b : []);
        let importedCount = 0;
        for (const r of rows) {
          const name = String(pick(r, 'CustomerName', 'customerName') || '').trim();
          if (!name) continue;
          const code = String(pick(r, 'CustomerCode', 'customerCode') || '').trim() || nextSeqCode(st.Customer, 'CustomerCode', 'CUST-');
          if (st.Customer.some((x) => x.CustomerCode.toLowerCase() === code.toLowerCase())) continue;
          const terms = [0, 15, 30, 60].includes(Number(pick(r, 'CreditTermDays', 'creditTermDays'))) ? Number(pick(r, 'CreditTermDays', 'creditTermDays')) : 0;
          st.Customer.push({
            CustomerID: nextId(st.Customer, 'CustomerID'),
            CustomerCode: code,
            CustomerName: name,
            ContactPerson: pick(r, 'ContactPerson', 'contactPerson') || null,
            ContactNumber: pick(r, 'ContactNumber', 'contactNumber') || null,
            Email: pick(r, 'Email', 'email') || null,
            Address: pick(r, 'Address', 'address') || null,
            TIN: pick(r, 'TIN', 'tin') || null,
            CreditTermDays: terms,
            CreditLimit: round2(pick(r, 'CreditLimit', 'creditLimit') || 0),
            IsVATExempt: Boolean(pick(r, 'IsVATExempt', 'isVATExempt')),
            IsActive: true
          });
          importedCount += 1;
        }
        saveState(st);
        return resp(201, { importedCount, skippedCount: rows.length - importedCount });
      }

      /* ---------- PRICES ---------- */
      if (m === 'GET' && path === '/api/prices/current') {
        const q = String(query.q || '').trim().toLowerCase();
        const prices = getCurrentPriceList(st).filter((p) =>
          !q || p.ItemCode.toLowerCase().includes(q) || p.ItemName.toLowerCase().includes(q) || p.CategoryName.toLowerCase().includes(q)
        );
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
              CategoryName: cat.CategoryName || '',
              ApprovedByName: getUserName(st, p.ApprovedBy),
              IsCurrent: currentByItem.get(p.ItemID) === p.PriceID,
              IsScheduled: String(p.EffectiveDate).slice(0, 10) > today
            };
          })
          .sort((a, b) => String(b.EffectiveDate).localeCompare(String(a.EffectiveDate)) || b.PriceID - a.PriceID);

        const trend = [...history].reverse().map((h) => ({
          priceId: h.PriceID,
          effectiveDate: String(h.EffectiveDate).slice(0, 10),
          pricePerKg: Number(h.PricePerKg),
          approvedByName: h.ApprovedByName
        }));
        return resp(200, { history, trend });
      }

      if (m === 'POST' && path === '/api/prices') {
        const deny = requireRoles(user, [ROLES.ADMIN]);
        if (deny) return deny;
        const itemId = Number(pick(b, 'ItemID', 'itemId'));
        const pricePerKg = round2(pick(b, 'PricePerKg', 'pricePerKg'));
        const effDate = String(pick(b, 'EffectiveDate', 'effectiveDate') || todayIso()).slice(0, 10);
        if (!itemId || pricePerKg <= 0) return resp(400, { error: 'Valid item and price > 0 required.' });
        const created = {
          PriceID: nextId(st.PriceList, 'PriceID'),
          ItemID: itemId,
          PricePerKg: pricePerKg,
          EffectiveDate: effDate,
          ApprovedBy: user.userId,
          CreatedAt: new Date().toISOString()
        };
        st.PriceList.push(created);
        logAudit(st, user.userId, 'PriceList', created.PriceID, 'Insert', null, created);
        saveState(st);
        return resp(201, { price: { ...created, ApprovedByName: user.fullName } });
      }

      if (m === 'GET' && path === '/api/prices/uninvoiced-orders') {
        const deny = requireRoles(user, [ROLES.ADMIN]);
        if (deny) return deny;
        const invoicedOrderIds = new Set(st.Invoice.filter((i) => i.OrderID).map((i) => i.OrderID));
        const orders = st.CustomerOrder
          .filter((o) => !['Invoiced', 'Cancelled'].includes(o.Status) && !invoicedOrderIds.has(o.OrderID))
          .map((o) => {
            const c = st.Customer.find((x) => x.CustomerID === o.CustomerID) || {};
            const items = st.OrderItem.filter((oi) => oi.OrderID === o.OrderID).map((oi) => {
              const s = st.SteelItem.find((x) => x.ItemID === oi.ItemID) || {};
              const p = st.PriceList.find((x) => x.PriceID === oi.PriceID) || {};
              const availablePrices = st.PriceList
                .filter((x) => x.ItemID === oi.ItemID)
                .map((x) => ({ ...x, ApprovedByName: getUserName(st, x.ApprovedBy) }))
                .sort((a, b) => String(b.EffectiveDate).localeCompare(String(a.EffectiveDate)) || b.PriceID - a.PriceID);
              return {
                ...oi,
                ItemCode: s.ItemCode || '',
                ItemName: s.ItemName || '',
                PricePerKg: Number(p.PricePerKg || 0),
                PriceEffectiveDate: p.EffectiveDate,
                PriceSelectedByName: oi.PriceSelectedBy ? getUserName(st, oi.PriceSelectedBy) : null,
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
        const allOrders = st.CustomerOrder.map((o) => {
          const c = st.Customer.find((x) => x.CustomerID === o.CustomerID) || {};
          const oItems = st.OrderItem.filter((oi) => oi.OrderID === o.OrderID);
          const estSub = round2(oItems.reduce((sum, oi) => {
            const p = st.PriceList.find((x) => x.PriceID === oi.PriceID);
            return sum + Number(oi.OrderedKg) * Number(p ? p.PricePerKg : 0);
          }, 0));
          const estVat = round2(estSub * (c.IsVATExempt ? 0 : 0.12));
          const rels = st.WarehouseRelease.filter((wr) => wr.OrderID === o.OrderID);
          const relItems = st.ReleaseItem.filter((ri) => rels.some((wr) => wr.ReleaseID === ri.ReleaseID));
          const inv = st.Invoice.find((i) => i.OrderID === o.OrderID);
          return {
            ...o,
            CustomerCode: c.CustomerCode || '',
            CustomerName: c.CustomerName || '',
            CreditTermDays: c.CreditTermDays || 0,
            CreditLimit: Number(c.CreditLimit || 0),
            IsVATExempt: Boolean(c.IsVATExempt),
            CreatedByName: getUserName(st, o.CreatedBy),
            ItemCount: oItems.length,
            TotalOrderedKg: round3(oItems.reduce((s, x) => s + Number(x.OrderedKg), 0)),
            EstimatedSubtotal: estSub,
            EstimatedVAT: estVat,
            EstimatedTotal: round2(estSub + estVat),
            ReleaseCount: rels.length,
            TotalReportedKg: round3(relItems.reduce((s, x) => s + Number(x.ReportedKg || 0), 0)),
            TotalVerifiedKg: round3(relItems.reduce((s, x) => s + Number(x.VerifiedKg || 0), 0)),
            FlaggedMismatchCount: relItems.filter((x) => x.IsFlagged).length,
            AllReleaseItemsVerified: relItems.length > 0 && relItems.every((x) => x.VerifiedKg !== null && !x.IsFlagged),
            InvoiceID: inv ? inv.InvoiceID : null,
            InvoiceNo: inv ? inv.InvoiceNo : null
          };
        }).sort((a, b) => String(b.OrderDate).localeCompare(String(a.OrderDate)) || b.OrderID - a.OrderID);

        const orders = allOrders.filter((o) => {
          if (statusFilter && o.Status !== statusFilter) return false;
          if (q && !(o.OrderNo.toLowerCase().includes(q) || o.CustomerName.toLowerCase().includes(q) || o.CustomerCode.toLowerCase().includes(q))) return false;
          return true;
        });
        const counts = {
          all: allOrders.length,
          Pending: allOrders.filter((o) => o.Status === 'Pending').length,
          Released: allOrders.filter((o) => o.Status === 'Released').length,
          Verified: allOrders.filter((o) => o.Status === 'Verified').length,
          Confirmed: allOrders.filter((o) => o.Status === 'Confirmed').length,
          Invoiced: allOrders.filter((o) => o.Status === 'Invoiced').length,
          Cancelled: allOrders.filter((o) => o.Status === 'Cancelled').length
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
        const inv = st.Invoice.find((i) => i.OrderID === oid);
        const invBal = inv ? computeInvoiceBalance(st, inv) : null;
        const items = st.OrderItem.filter((oi) => oi.OrderID === oid).map((oi) => {
          const s = st.SteelItem.find((x) => x.ItemID === oi.ItemID) || {};
          const cat = st.ItemCategory.find((x) => x.CategoryID === s.CategoryID) || {};
          const p = st.PriceList.find((x) => x.PriceID === oi.PriceID) || {};
          const selUser = oi.PriceSelectedBy ? st.UserAccount.find((x) => x.UserID === oi.PriceSelectedBy) : null;
          const selRole = selUser ? getRoleName(st, selUser.RoleID) : null;
          return {
            ...oi,
            ItemCode: s.ItemCode || '',
            ItemName: s.ItemName || '',
            CategoryName: cat.CategoryName || '',
            OuterDiameterMm: s.OuterDiameterMm,
            WallThicknessMm: s.WallThicknessMm,
            LengthM: s.LengthM,
            StockKg: Number(s.StockKg || 0),
            ReorderLevelKg: Number(s.ReorderLevelKg || 0),
            PricePerKg: Number(p.PricePerKg || 0),
            PriceEffectiveDate: p.EffectiveDate,
            PriceApprovedByName: getUserName(st, p.ApprovedBy),
            PriceSelectedByName: selUser ? selUser.FullName : null,
            PriceSelectedByRole: selRole,
            IsPriceOverridden: selRole === ROLES.ADMIN,
            EstimatedLineTotal: round2(Number(oi.OrderedKg) * Number(p.PricePerKg || 0))
          };
        });
        const releases = st.WarehouseRelease.filter((wr) => wr.OrderID === oid).map((wr) => ({
          ...wr,
          ReleasedByName: getUserName(st, wr.ReleasedBy),
          items: st.ReleaseItem.filter((ri) => ri.ReleaseID === wr.ReleaseID).map((ri) => {
            const oi = items.find((x) => x.OrderItemID === ri.OrderItemID) || {};
            const sb = ri.BatchID ? st.StockBatch.find((x) => x.BatchID === ri.BatchID) : null;
            return { ...ri, ItemCode: oi.ItemCode || '', ItemName: oi.ItemName || '', OrderedKg: oi.OrderedKg || 0, BatchNo: sb ? sb.BatchNo : null };
          })
        }));
        return resp(200, {
          order: {
            ...o,
            CustomerCode: c.CustomerCode || '',
            CustomerName: c.CustomerName || '',
            CustomerAddress: c.Address || '',
            CustomerTIN: c.TIN || '',
            CreditTermDays: c.CreditTermDays || 0,
            CreditLimit: Number(c.CreditLimit || 0),
            IsVATExempt: Boolean(c.IsVATExempt),
            CreatedByName: getUserName(st, o.CreatedBy),
            InvoiceID: invBal ? invBal.InvoiceID : null,
            InvoiceNo: invBal ? invBal.InvoiceNo : null,
            InvoiceTotalAmount: invBal ? invBal.TotalAmount : null,
            InvoiceRemainingBalance: invBal ? invBal.RemainingBalance : null,
            InvoicePaymentStatus: invBal ? invBal.PaymentStatus : null
          },
          items,
          releases
        });
      }

      if (m === 'POST' && path === '/api/orders') {
        const deny = requireRoles(user, [ROLES.BILLING]);
        if (deny) return deny;
        const cid = Number(pick(b, 'CustomerID', 'customerId'));
        const cust = st.Customer.find((x) => x.CustomerID === cid && x.IsActive);
        if (!cust) return resp(400, { error: 'Active customer is required.' });
        const orderDate = String(pick(b, 'OrderDate', 'orderDate') || todayIso()).slice(0, 10);
        const fulfillmentType = pick(b, 'FulfillmentType', 'fulfillmentType') || 'Delivery';
        const orderCheck = st.CustomerOrder.find((o) => o.OrderID === wr.OrderID);
        if (orderCheck && orderCheck.Status === 'Invoiced') {
          return resp(403, { error: 'Cannot modify verification weights after an invoice has been issued (REQ032).' });
        }
        const itemsIn = Array.isArray(b.items) ? b.items : [];
        if (!itemsIn.length) return resp(400, { error: 'At least one steel item is required.' });

        const orderId = nextId(st.CustomerOrder, 'OrderID');
        const orderNo = nextSeqCode(st.CustomerOrder, 'OrderNo', 'SO-' + todayIso().slice(0, 4) + '-');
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
        let estSub = 0;
        const createdItems = [];
        for (const it of itemsIn) {
          const itemId = Number(pick(it, 'ItemID', 'itemId'));
          const kg = round3(pick(it, 'OrderedKg', 'orderedKg'));
          const price = getActivePriceForDate(st, itemId, orderDate);
          if (!price || kg <= 0) return resp(400, { error: 'Invalid steel item, quantity, or missing approved price.' });
          const oi = {
            OrderItemID: nextId(st.OrderItem, 'OrderItemID'),
            OrderID: orderId,
            ItemID: itemId,
            OrderedKg: kg,
            PriceID: price.PriceID,
            PriceSelectedBy: null
          };
          st.OrderItem.push(oi);
          createdItems.push(oi);
          estSub = round2(estSub + kg * Number(price.PricePerKg));
        }
        st.CustomerOrder.push(order);
        const estTotal = round2(estSub + round2(estSub * (cust.IsVATExempt ? 0 : 0.12)));
        const currentUnpaid = round2(getAllInvoiceBalances(st).filter((i) => i.CustomerID === cid && i.RemainingBalance > 0).reduce((s, i) => s + i.RemainingBalance, 0));
        const projectedTotal = round2(currentUnpaid + estTotal);
        const creditWarning = {
          exceeded: Number(cust.CreditLimit) > 0 && projectedTotal > Number(cust.CreditLimit),
          currentUnpaid,
          orderEstimate: estTotal,
          projectedTotal,
          creditLimit: Number(cust.CreditLimit)
        };
        logAudit(st, user.userId, 'CustomerOrder', orderId, 'Insert', null, order);
        saveState(st);
        return resp(201, { order, items: createdItems, creditWarning });
      }

      if (m === 'PATCH' && (match = path.match(/^\/api\/orders\/(\d+)\/confirm$/))) {
        const deny = requireRoles(user, [ROLES.BILLING]);
        if (deny) return deny;
        const oid = Number(match[1]);
        const o = st.CustomerOrder.find((x) => x.OrderID === oid);
        if (!o) return resp(404, { error: 'Order not found.' });
        if (!['Released', 'Verified'].includes(o.Status)) return resp(400, { error: 'Only Released or Verified orders can be confirmed.' });
        o.ConfirmedAt = new Date().toISOString();
        if (o.Status === 'Verified') o.Status = 'Confirmed';
        logAudit(st, user.userId, 'CustomerOrder', oid, 'Update', null, { Status: o.Status, ConfirmedAt: o.ConfirmedAt });
        saveState(st);
        return resp(200, { order: o });
      }

      if (m === 'PATCH' && (match = path.match(/^\/api\/orders\/(\d+)\/cancel$/))) {
        const deny = requireRoles(user, [ROLES.BILLING]);
        if (deny) return deny;
        const oid = Number(match[1]);
        const o = st.CustomerOrder.find((x) => x.OrderID === oid);
        if (!o) return resp(404, { error: 'Order not found.' });
        if (o.Status !== 'Pending') return resp(400, { error: 'Only Pending orders can be cancelled before warehouse release (REQ013).' });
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
        const oi = st.OrderItem.find((x) => x.OrderItemID === oiId && x.OrderID === oid);
        if (!oi) return resp(404, { error: 'Order item not found.' });
        const newPriceId = Number(pick(b, 'PriceID', 'priceId'));
        const pr = st.PriceList.find((x) => x.PriceID === newPriceId && x.ItemID === oi.ItemID);
        if (!pr) return resp(400, { error: 'Selected price record does not belong to this steel item.' });
        const oldPriceId = oi.PriceID;
        oi.PriceID = newPriceId;
        oi.PriceSelectedBy = user.userId;
        logAudit(st, user.userId, 'OrderItem', oiId, 'Update', { PriceID: oldPriceId }, { PriceID: newPriceId, PriceSelectedBy: user.userId });
        saveState(st);
        return resp(200, { orderItem: oi, appliedPrice: pr });
      }

      /* ---------- RELEASES & VERIFY QUANTITY ---------- */
      if (m === 'GET' && path === '/api/releases') {
        const deny = requireRoles(user, [ROLES.WAREHOUSE, ROLES.BILLING, ROLES.ADMIN]);
        if (deny) return deny;
        const releases = st.WarehouseRelease.map((wr) => {
          const o = st.CustomerOrder.find((x) => x.OrderID === wr.OrderID) || {};
          const c = st.Customer.find((x) => x.CustomerID === o.CustomerID) || {};
          const inv = st.Invoice.find((x) => x.OrderID === o.OrderID);
          const items = st.ReleaseItem.filter((ri) => ri.ReleaseID === wr.ReleaseID).map((ri) => {
            const oi = st.OrderItem.find((x) => x.OrderItemID === ri.OrderItemID) || {};
            const s = st.SteelItem.find((x) => x.ItemID === oi.ItemID) || {};
            const sb = ri.BatchID ? st.StockBatch.find((x) => x.BatchID === ri.BatchID) : null;
            return {
              ...ri,
              ItemID: oi.ItemID,
              ItemCode: s.ItemCode || '',
              ItemName: s.ItemName || '',
              OrderedKg: Number(oi.OrderedKg || 0),
              BatchNo: sb ? sb.BatchNo : null
            };
          });
          const flaggedCount = items.filter((x) => x.IsFlagged).length;
          const verifiedCount = items.filter((x) => x.VerifiedKg !== null && !x.IsFlagged).length;
          return {
            ...wr,
            OrderNo: o.OrderNo || '',
            OrderDate: o.OrderDate,
            OrderStatus: o.Status || '',
            FulfillmentType: o.FulfillmentType || '',
            CustomerID: o.CustomerID,
            CustomerCode: c.CustomerCode || '',
            CustomerName: c.CustomerName || '',
            ReleasedByName: getUserName(st, wr.ReleasedBy),
            InvoiceID: inv ? inv.InvoiceID : null,
            InvoiceNo: inv ? inv.InvoiceNo : null,
            items,
            ItemCount: items.length,
            VerifiedCount: verifiedCount,
            FlaggedCount: flaggedCount,
            AllVerified: items.length > 0 && verifiedCount === items.length && flaggedCount === 0
          };
        }).sort((a, b) => b.ReleaseID - a.ReleaseID);

        const summary = {
          total: releases.length,
          pendingVerification: releases.filter((r) => !r.AllVerified && r.FlaggedCount === 0).length,
          flagged: releases.filter((r) => r.FlaggedCount > 0).length,
          verifiedReady: releases.filter((r) => r.AllVerified && !r.InvoiceID).length
        };
        return resp(200, { releases, summary });
      }

      if (m === 'GET' && path === '/api/releases/pending-orders') {
        const deny = requireRoles(user, [ROLES.WAREHOUSE]);
        if (deny) return deny;
        const orders = st.CustomerOrder.filter((o) => o.Status === 'Pending').map((o) => {
          const c = st.Customer.find((x) => x.CustomerID === o.CustomerID) || {};
          const items = st.OrderItem.filter((oi) => oi.OrderID === o.OrderID).map((oi) => {
            const s = st.SteelItem.find((x) => x.ItemID === oi.ItemID) || {};
            return { ...oi, ItemCode: s.ItemCode || '', ItemName: s.ItemName || '', StockKg: Number(s.StockKg || 0) };
          });
          return { ...o, CustomerCode: c.CustomerCode || '', CustomerName: c.CustomerName || '', items };
        });
        return resp(200, { orders });
      }

      if (m === 'POST' && path === '/api/releases') {
        const deny = requireRoles(user, [ROLES.WAREHOUSE]);
        if (deny) return deny;
        const orderId = Number(pick(b, 'OrderID', 'orderId'));
        const drNo = String(pick(b, 'DeliveryReceiptNo', 'deliveryReceiptNo') || '').trim() || null;
        const orderCheck = st.CustomerOrder.find((o) => o.OrderID === wr.OrderID);
        if (orderCheck && orderCheck.Status === 'Invoiced') {
          return resp(403, { error: 'Cannot modify verification weights after an invoice has been issued (REQ032).' });
        }
        const itemsIn = Array.isArray(b.items) ? b.items : [];
        const order = st.CustomerOrder.find((o) => o.OrderID === orderId);
        if (!order || order.Status !== 'Pending') return resp(400, { error: 'Only Pending orders can be released.' });
        if (!itemsIn.length) return resp(400, { error: 'Release items are required.' });

        const releaseId = nextId(st.WarehouseRelease, 'ReleaseID');
        const release = {
          ReleaseID: releaseId,
          OrderID: orderId,
          ReleaseDate: new Date().toISOString(),
          DeliveryReceiptNo: drNo,
          ReleasedBy: user.userId
        };
        const fifoTraces = [];
        const createdItems = [];
        for (const it of itemsIn) {
          const oiId = Number(pick(it, 'OrderItemID', 'orderItemId'));
          const repKg = round3(pick(it, 'ReportedKg', 'reportedKg'));
          const oi = st.OrderItem.find((x) => x.OrderItemID === oiId && x.OrderID === orderId);
          if (!oi || repKg <= 0) return resp(400, { error: 'Invalid release item or weight.' });
          const fifo = execFIFO(st, { itemId: oi.ItemID, quantityKg: repKg, movementType: 'Release', referenceNo: drNo || order.OrderNo, movedBy: user.userId });
          const ri = {
            ReleaseItemID: nextId(st.ReleaseItem, 'ReleaseItemID'),
            ReleaseID: releaseId,
            OrderItemID: oiId,
            BatchID: fifo.primaryBatchId,
            ReportedKg: repKg,
            DeliveryReceiptKg: null,
            VerifiedKg: null,
            IsFlagged: false
          };
          st.ReleaseItem.push(ri);
          createdItems.push(ri);
          fifoTraces.push({ orderItemId: oiId, itemId: oi.ItemID, batches: fifo.batches });
        }
        st.WarehouseRelease.push(release);
        order.Status = 'Released';
        logAudit(st, user.userId, 'WarehouseRelease', releaseId, 'Insert', null, { release, fifoTraces });
        saveState(st);
        return resp(201, { release, items: createdItems, fifoTraces });
      }

      if (m === 'PUT' && (match = path.match(/^\/api\/releases\/(\d+)\/verify$/))) {
        const deny = requireRoles(user, [ROLES.BILLING]);
        if (deny) return deny;
        const releaseId = Number(match[1]);
        const wr = st.WarehouseRelease.find((x) => x.ReleaseID === releaseId);
        if (!wr) return resp(404, { error: 'Warehouse release not found.' });
        const orderCheck = st.CustomerOrder.find((o) => o.OrderID === wr.OrderID);
        if (orderCheck && orderCheck.Status === 'Invoiced') {
          return resp(403, { error: 'Cannot modify verification weights after an invoice has been issued (REQ032).' });
        }
        const itemsIn = Array.isArray(b.items) ? b.items : [];
        let mismatches = 0;
        const billingRole = st.Role.find((r) => r.RoleName === ROLES.BILLING);

        for (const it of itemsIn) {
          const ri = st.ReleaseItem.find((x) => x.ReleaseItemID === Number(pick(it, 'ReleaseItemID', 'releaseItemId')) && x.ReleaseID === releaseId);
          if (!ri) continue;
          const drKg = round3(pick(it, 'DeliveryReceiptKg', 'deliveryReceiptKg'));
          const vKgRaw = pick(it, 'VerifiedKg', 'verifiedKg');
          const hasExplicitVerified = vKgRaw !== undefined && vKgRaw !== null && vKgRaw !== '' && Number(vKgRaw) > 0;
          ri.DeliveryReceiptKg = drKg;
          const diff = Math.abs(round3(drKg - Number(ri.ReportedKg)));
          if (diff === 0 && !hasExplicitVerified) {
            ri.VerifiedKg = Number(ri.ReportedKg);
            ri.IsFlagged = false;
          } else if (hasExplicitVerified) {
            ri.VerifiedKg = round3(vKgRaw);
            ri.IsFlagged = false;
          } else {
            ri.VerifiedKg = null;
            ri.IsFlagged = true;
            mismatches += 1;
            if (billingRole) {
              st.Notification.push({
                NotificationID: nextId(st.Notification, 'NotificationID'),
                RoleID: billingRole.RoleID,
                NotificationType: 'WeightMismatch',
                ItemID: null,
                ReleaseID: releaseId,
                Message: 'Weight mismatch on DR ' + (wr.DeliveryReceiptNo || '#' + releaseId) + ': Warehouse reported ' + Number(ri.ReportedKg).toFixed(3) + ' kg vs DR ' + drKg.toFixed(3) + ' kg.',
                IsRead: false,
                CreatedAt: new Date().toISOString()
              });
            }
          }
        }
        const allForRelease = st.ReleaseItem.filter((x) => x.ReleaseID === releaseId);
        const allVerified = allForRelease.length > 0 && allForRelease.every((x) => x.VerifiedKg !== null && !x.IsFlagged);
        const order = st.CustomerOrder.find((o) => o.OrderID === wr.OrderID);
        if (allVerified && order && order.Status === 'Released') {
          order.Status = 'Verified';
        }
        logAudit(st, user.userId, 'ReleaseItem', releaseId, 'Update', null, { allVerified, mismatches });
        saveState(st);
        return resp(200, { releaseId, allVerified, mismatchCount: mismatches, orderStatus: order ? order.Status : null });
      }

      /* ---------- INVOICES ---------- */
      if (m === 'GET' && path === '/api/invoices/ready-orders') {
        const deny = requireRoles(user, [ROLES.BILLING]);
        if (deny) return deny;
        const invoicedIds = new Set(st.Invoice.filter((i) => i.OrderID).map((i) => i.OrderID));
        const orders = st.CustomerOrder
          .filter((o) => ['Verified', 'Confirmed'].includes(o.Status) && !invoicedIds.has(o.OrderID))
          .map((o) => {
            const c = st.Customer.find((x) => x.CustomerID === o.CustomerID) || {};
            const rels = st.WarehouseRelease.filter((wr) => wr.OrderID === o.OrderID);
            const relItems = st.ReleaseItem.filter((ri) => rels.some((wr) => wr.ReleaseID === ri.ReleaseID));
            if (!relItems.length || relItems.some((ri) => ri.VerifiedKg === null || ri.IsFlagged)) return null;
            const lines = relItems.map((ri) => {
              const oi = st.OrderItem.find((x) => x.OrderItemID === ri.OrderItemID) || {};
              const s = st.SteelItem.find((x) => x.ItemID === oi.ItemID) || {};
              const p = st.PriceList.find((x) => x.PriceID === oi.PriceID) || {};
              const sb = ri.BatchID ? st.StockBatch.find((x) => x.BatchID === ri.BatchID) : null;
              return {
                OrderID: o.OrderID,
                ReleaseItemID: ri.ReleaseItemID,
                OrderItemID: ri.OrderItemID,
                ItemID: oi.ItemID,
                ItemCode: s.ItemCode || '',
                ItemName: s.ItemName || '',
                OuterDiameterMm: s.OuterDiameterMm,
                WallThicknessMm: s.WallThicknessMm,
                LengthM: s.LengthM,
                BatchID: ri.BatchID,
                BatchNo: sb ? sb.BatchNo : null,
                OrderedKg: Number(oi.OrderedKg || 0),
                ReportedKg: Number(ri.ReportedKg || 0),
                DeliveryReceiptKg: Number(ri.DeliveryReceiptKg || 0),
                VerifiedKg: Number(ri.VerifiedKg || 0),
                PriceID: oi.PriceID,
                PricePerKg: Number(p.PricePerKg || 0),
                LineTotal: round2(Number(ri.VerifiedKg) * Number(p.PricePerKg || 0))
              };
            });
            const subtotal = round2(lines.reduce((s, l) => s + l.LineTotal, 0));
            const vatRate = c.IsVATExempt ? 0 : 12;
            const vatAmount = round2(subtotal * vatRate / 100);
            return {
              ...o,
              CustomerCode: c.CustomerCode || '',
              CustomerName: c.CustomerName || '',
              CustomerAddress: c.Address || '',
              CustomerTIN: c.TIN || '',
              CreditTermDays: c.CreditTermDays || 0,
              CreditLimit: Number(c.CreditLimit || 0),
              IsVATExempt: Boolean(c.IsVATExempt),
              DeliveryReceiptNo: rels[0] ? rels[0].DeliveryReceiptNo : null,
              ReleaseDate: rels[0] ? rels[0].ReleaseDate : null,
              lines,
              Subtotal: subtotal,
              VATRate: vatRate,
              VATAmount: vatAmount,
              TotalAmount: round2(subtotal + vatAmount)
            };
          }).filter(Boolean);
        return resp(200, { orders });
      }

      if (m === 'GET' && path === '/api/invoices') {
        const deny = requireRoles(user, [ROLES.BILLING, ROLES.ACCOUNTING, ROLES.ADMIN]);
        if (deny) return deny;
        const q = String(query.q || '').trim().toLowerCase();
        const stFilter = String(query.status || '').trim();
        const cid = query.customerId ? Number(query.customerId) : null;
        const invoices = getAllInvoiceBalances(st)
          .filter((i) => {
            if (cid && i.CustomerID !== cid) return false;
            if (stFilter.toLowerCase() === 'open' && i.RemainingBalance <= 0) return false;
            else if (stFilter && stFilter.toLowerCase() !== 'all' && stFilter.toLowerCase() !== 'open' && i.PaymentStatus !== stFilter) return false;
            if (q && !(i.InvoiceNo.toLowerCase().includes(q) || i.CustomerName.toLowerCase().includes(q) || i.CustomerCode.toLowerCase().includes(q))) return false;
            return true;
          })
          .sort((a, b) => String(a.DueDate).localeCompare(String(b.DueDate)));
        const summary = {
          count: invoices.length,
          openCount: invoices.filter((i) => i.RemainingBalance > 0).length,
          overdueCount: invoices.filter((i) => i.PaymentStatus === 'Overdue').length,
          totalInvoiced: round2(invoices.reduce((s, i) => s + Number(i.TotalAmount), 0)),
          totalPaid: round2(invoices.reduce((s, i) => s + i.PaidTotal, 0)),
          totalWithholding: round2(invoices.reduce((s, i) => s + i.WithholdingTotal, 0)),
          totalCreditMemos: round2(invoices.reduce((s, i) => s + i.CreditMemoTotal, 0)),
          totalDebitMemos: round2(invoices.reduce((s, i) => s + i.DebitMemoTotal, 0)),
          totalReceivables: round2(invoices.reduce((s, i) => s + Math.max(0, i.RemainingBalance), 0)),
          overdueAmount: round2(invoices.filter((i) => i.PaymentStatus === 'Overdue').reduce((s, i) => s + i.RemainingBalance, 0))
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
          const ri = l.ReleaseItemID ? st.ReleaseItem.find((x) => x.ReleaseItemID === l.ReleaseItemID) : null;
          const sb = ri && ri.BatchID ? st.StockBatch.find((x) => x.BatchID === ri.BatchID) : null;
          return {
            ...l,
            ItemCode: s.ItemCode || '',
            ItemName: s.ItemName || '',
            CategoryName: cat.CategoryName || '',
            OuterDiameterMm: s.OuterDiameterMm,
            WallThicknessMm: s.WallThicknessMm,
            LengthM: s.LengthM,
            BatchNo: sb ? sb.BatchNo : null
          };
        });
        const charges = st.InvoiceCharge.filter((c) => c.InvoiceID === iid);
        const payments = st.Payment.filter((p) => p.InvoiceID === iid).map((p) => ({
          ...p,
          TotalApplied: round2(Number(p.AmountReceived) + Number(p.WithholdingTax)),
          RecordedByName: getUserName(st, p.RecordedBy)
        }));
        const memos = st.AdjustmentMemo.filter((x) => x.InvoiceID === iid).map((x) => ({
          ...x,
          IssuedByName: getUserName(st, x.IssuedBy)
        }));
        const disputes = st.BillingDispute.filter((d) => d.InvoiceID === iid).map((d) => ({
          ...d,
          RecordedByName: getUserName(st, d.RecordedBy)
        }));
        return resp(200, { invoice, lines, charges, payments, memos, disputes });
      }

      if (m === 'POST' && path === '/api/invoices') {
        const deny = requireRoles(user, [ROLES.BILLING]);
        if (deny) return deny;
        const orderId = Number(pick(b, 'OrderID', 'orderId'));
        const order = st.CustomerOrder.find((o) => o.OrderID === orderId);
        if (!order) return resp(404, { error: 'Order not found.' });
        if (st.Invoice.some((i) => i.OrderID === orderId)) return resp(409, { error: 'Order has already been invoiced.' });
        const rels = st.WarehouseRelease.filter((wr) => wr.OrderID === orderId);
        const relItems = st.ReleaseItem.filter((ri) => rels.some((wr) => wr.ReleaseID === ri.ReleaseID));
        if (!relItems.length || relItems.some((ri) => ri.VerifiedKg === null || ri.IsFlagged)) {
          return resp(400, { error: 'All release items must have verified weights with zero flags before invoicing (REQ019).' });
        }
        const cust = st.Customer.find((c) => c.CustomerID === order.CustomerID);
        const invoiceDate = String(pick(b, 'InvoiceDate', 'invoiceDate') || todayIso()).slice(0, 10);
        const dueDate = addDaysIso(invoiceDate, cust.CreditTermDays);
        const chargesIn = Array.isArray(b.charges) ? b.charges : [];
        let subtotal = 0;
        const invoiceId = nextId(st.Invoice, 'InvoiceID');
        const invoiceNo = nextSeqCode(st.Invoice, 'InvoiceNo', 'INV-' + todayIso().slice(0, 4) + '-');
        const createdLines = [];
        for (const ri of relItems) {
          const oi = st.OrderItem.find((x) => x.OrderItemID === ri.OrderItemID);
          const pr = st.PriceList.find((x) => x.PriceID === oi.PriceID);
          const lt = round2(Number(ri.VerifiedKg) * Number(pr.PricePerKg));
          subtotal = round2(subtotal + lt);
          const line = {
            InvoiceLineID: nextId(st.InvoiceLine, 'InvoiceLineID'),
            InvoiceID: invoiceId,
            ItemID: oi.ItemID,
            ReleaseItemID: ri.ReleaseItemID,
            PriceID: oi.PriceID,
            QuantityKg: Number(ri.VerifiedKg),
            PricePerKg: Number(pr.PricePerKg),
            LineTotal: lt
          };
          st.InvoiceLine.push(line);
          createdLines.push(line);
        }
        let chargesTotal = 0;
        for (const ch of chargesIn) {
          const amt = round2(pick(ch, 'Amount', 'amount'));
          if (amt <= 0) continue;
          chargesTotal = round2(chargesTotal + amt);
          st.InvoiceCharge.push({
            ChargeID: nextId(st.InvoiceCharge, 'ChargeID'),
            InvoiceID: invoiceId,
            ChargeType: pick(ch, 'ChargeType', 'chargeType') || 'Other',
            Description: pick(ch, 'Description', 'description') || null,
            Amount: amt
          });
        }
        const vatRate = cust.IsVATExempt ? 0 : 12;
        const vatAmount = round2((subtotal + chargesTotal) * vatRate / 100);
        const totalAmount = round2(subtotal + chargesTotal + vatAmount);
        const inv = {
          InvoiceID: invoiceId,
          InvoiceNo: invoiceNo,
          CustomerID: order.CustomerID,
          OrderID: orderId,
          SaleID: null,
          InvoiceDate: invoiceDate,
          DueDate: dueDate,
          Subtotal: subtotal,
          ChargesTotal: chargesTotal,
          VATRate: vatRate,
          VATAmount: vatAmount,
          TotalAmount: totalAmount,
          IssuedBy: user.userId
        };
        st.Invoice.push(inv);
        order.Status = 'Invoiced';
        logAudit(st, user.userId, 'Invoice', invoiceId, 'Insert', null, inv);
        saveState(st);
        return resp(201, { invoice: computeInvoiceBalance(st, inv), lines: createdLines });
      }

      if ((m === 'PUT' || m === 'PATCH' || m === 'DELETE') && /^\/api\/invoices\/\d+$/.test(path)) {
        return resp(403, { error: 'Issued invoices are immutable (REQ032 / trg_Invoice_PreventUpdate). Issue a Credit or Debit Memo instead.' });
      }

      /* ---------- PAYMENTS, AGING & SOA ---------- */
      if (m === 'GET' && path === '/api/payments') {
        const deny = requireRoles(user, [ROLES.ACCOUNTING, ROLES.ADMIN, ROLES.BILLING]);
        if (deny) return deny;
        const payments = st.Payment.map((p) => {
          const inv = st.Invoice.find((i) => i.InvoiceID === p.InvoiceID) || {};
          const c = st.Customer.find((x) => x.CustomerID === inv.CustomerID) || {};
          return {
            ...p,
            InvoiceNo: inv.InvoiceNo || '',
            CustomerID: inv.CustomerID,
            CustomerName: c.CustomerName || '',
            TotalApplied: round2(Number(p.AmountReceived) + Number(p.WithholdingTax)),
            RecordedByName: getUserName(st, p.RecordedBy)
          };
        }).sort((a, b) => String(b.PaymentDate).localeCompare(String(a.PaymentDate)) || b.PaymentID - a.PaymentID);
        return resp(200, {
          payments,
          summary: {
            count: payments.length,
            totalReceived: round2(payments.reduce((s, p) => s + Number(p.AmountReceived), 0)),
            totalWithholding: round2(payments.reduce((s, p) => s + Number(p.WithholdingTax), 0))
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
        const amt = round2(pick(b, 'AmountReceived', 'amountReceived') || 0);
        const ewt = round2(pick(b, 'WithholdingTax', 'withholdingTax') || 0);
        const totalApplied = round2(amt + ewt);
        if (totalApplied <= 0) return resp(400, { error: 'Amount Received + Withholding Tax must be > 0.' });
        if (totalApplied > round2(curBal.RemainingBalance + 0.01)) {
          return resp(400, { error: 'Payment exceeds remaining invoice balance of ₱' + curBal.RemainingBalance.toFixed(2) + '.' });
        }
        const pay = {
          PaymentID: nextId(st.Payment, 'PaymentID'),
          InvoiceID: iid,
          PaymentDate: String(pick(b, 'PaymentDate', 'paymentDate') || todayIso()).slice(0, 10),
          AmountReceived: amt,
          WithholdingTax: ewt,
          PaymentMethod: pick(b, 'PaymentMethod', 'paymentMethod') || 'Cash',
          ReferenceNo: pick(b, 'ReferenceNo', 'referenceNo') || null,
          RecordedBy: user.userId
        };
        st.Payment.push(pay);
        const updatedInv = computeInvoiceBalance(st, inv);
        logAudit(st, user.userId, 'Payment', pay.PaymentID, 'Insert', { RemainingBalance: curBal.RemainingBalance }, { ...pay, NewRemainingBalance: updatedInv.RemainingBalance });
        saveState(st);
        return resp(201, { payment: { ...pay, TotalApplied: totalApplied, RecordedByName: user.fullName }, invoice: updatedInv });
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
              CustomerID: r.CustomerID, CustomerCode: r.CustomerCode, CustomerName: r.CustomerName,
              CreditTermDays: r.CreditTermDays, CreditLimit: r.CreditLimit,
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
        const invoices = getAllInvoiceBalances(st).filter((i) => i.CustomerID === cid);
        const invIds = new Set(invoices.map((i) => i.InvoiceID));
        const payments = st.Payment.filter((p) => invIds.has(p.InvoiceID)).map((p) => {
          const i = invoices.find((x) => x.InvoiceID === p.InvoiceID) || {};
          return { ...p, InvoiceNo: i.InvoiceNo || '', TotalApplied: round2(Number(p.AmountReceived) + Number(p.WithholdingTax)), RecordedByName: getUserName(st, p.RecordedBy) };
        });
        const memos = st.AdjustmentMemo.filter((x) => invIds.has(x.InvoiceID)).map((x) => {
          const i = invoices.find((y) => y.InvoiceID === x.InvoiceID) || {};
          return { ...x, InvoiceNo: i.InvoiceNo || '', IssuedByName: getUserName(st, x.IssuedBy) };
        });
        const aRows = getReceivablesAgingRows(st, cid);
        const aging = {
          CurrentBucket: round2(aRows.reduce((s, r) => s + r.CurrentBucket, 0)),
          Bucket1To30: round2(aRows.reduce((s, r) => s + r.Bucket1To30, 0)),
          Bucket31To60: round2(aRows.reduce((s, r) => s + r.Bucket31To60, 0)),
          Bucket61To90: round2(aRows.reduce((s, r) => s + r.Bucket61To90, 0)),
          BucketOver90: round2(aRows.reduce((s, r) => s + r.BucketOver90, 0)),
          totalOutstanding: round2(aRows.reduce((s, r) => s + r.RemainingBalance, 0))
        };
        const summary = {
          invoiceCount: invoices.length,
          openInvoiceCount: invoices.filter((i) => i.RemainingBalance > 0).length,
          totalInvoiced: round2(invoices.reduce((s, i) => s + Number(i.TotalAmount), 0)),
          totalPaid: round2(invoices.reduce((s, i) => s + i.PaidTotal, 0)),
          totalWithholding: round2(invoices.reduce((s, i) => s + i.WithholdingTotal, 0)),
          totalCreditMemos: round2(invoices.reduce((s, i) => s + i.CreditMemoTotal, 0)),
          totalDebitMemos: round2(invoices.reduce((s, i) => s + i.DebitMemoTotal, 0)),
          totalOutstanding: aging.totalOutstanding
        };
        return resp(200, { customer, invoices, payments, memos, aging, totalOutstanding: aging.totalOutstanding, summary });
      }

      /* ---------- DISPUTES & MEMOS ---------- */
      if (m === 'GET' && path === '/api/disputes') {
        const deny = requireRoles(user, [ROLES.BILLING, ROLES.ACCOUNTING, ROLES.ADMIN]);
        if (deny) return deny;
        const disputes = st.BillingDispute.map((d) => {
          const inv = st.Invoice.find((i) => i.InvoiceID === d.InvoiceID);
          const bal = inv ? computeInvoiceBalance(st, inv) : {};
          const linkedMemos = st.AdjustmentMemo.filter((x) => x.DisputeID === d.DisputeID);
          return {
            ...d,
            InvoiceNo: bal.InvoiceNo || '',
            CustomerID: bal.CustomerID,
            CustomerName: bal.CustomerName || '',
            InvoiceTotalAmount: bal.TotalAmount || 0,
            InvoiceRemainingBalance: bal.RemainingBalance || 0,
            RecordedByName: getUserName(st, d.RecordedBy),
            MemoCount: linkedMemos.length,
            memos: linkedMemos
          };
        }).sort((a, b) => b.DisputeID - a.DisputeID);
        return resp(200, {
          disputes,
          summary: {
            total: disputes.length,
            open: disputes.filter((d) => d.Status === 'Open').length,
            resolved: disputes.filter((d) => d.Status === 'Resolved').length
          }
        });
      }

      if (m === 'POST' && path === '/api/disputes') {
        const deny = requireRoles(user, [ROLES.BILLING]);
        if (deny) return deny;
        const iid = Number(pick(b, 'InvoiceID', 'invoiceId'));
        if (!st.Invoice.some((i) => i.InvoiceID === iid)) return resp(404, { error: 'Invoice not found.' });
        const created = {
          DisputeID: nextId(st.BillingDispute, 'DisputeID'),
          InvoiceID: iid,
          DisputeType: pick(b, 'DisputeType', 'disputeType') || 'Quantity',
          Description: String(pick(b, 'Description', 'description') || '').trim(),
          Status: 'Open',
          DateFiled: String(pick(b, 'DateFiled', 'dateFiled') || todayIso()).slice(0, 10),
          DateResolved: null,
          RecordedBy: user.userId
        };
        if (!created.Description) return resp(400, { error: 'Dispute description is required.' });
        st.BillingDispute.push(created);
        logAudit(st, user.userId, 'BillingDispute', created.DisputeID, 'Insert', null, created);
        saveState(st);
        return resp(201, { dispute: created });
      }

      if (m === 'PATCH' && (match = path.match(/^\/api\/disputes\/(\d+)\/resolve$/))) {
        const deny = requireRoles(user, [ROLES.BILLING]);
        if (deny) return deny;
        const did = Number(match[1]);
        const d = st.BillingDispute.find((x) => x.DisputeID === did);
        if (!d) return resp(404, { error: 'Dispute not found.' });
        d.Status = 'Resolved';
        d.DateResolved = String(pick(b, 'DateResolved', 'dateResolved') || todayIso()).slice(0, 10);
        logAudit(st, user.userId, 'BillingDispute', did, 'Update', { Status: 'Open' }, { Status: 'Resolved', DateResolved: d.DateResolved });
        saveState(st);
        return resp(200, { dispute: d });
      }

      if (m === 'GET' && path === '/api/memos') {
        const deny = requireRoles(user, [ROLES.BILLING, ROLES.ACCOUNTING, ROLES.ADMIN]);
        if (deny) return deny;
        const memos = st.AdjustmentMemo.map((x) => {
          const inv = st.Invoice.find((i) => i.InvoiceID === x.InvoiceID);
          const bal = inv ? computeInvoiceBalance(st, inv) : {};
          const disp = x.DisputeID ? st.BillingDispute.find((d) => d.DisputeID === x.DisputeID) : null;
          return {
            ...x,
            InvoiceNo: bal.InvoiceNo || '',
            CustomerName: bal.CustomerName || '',
            InvoiceRemainingBalance: bal.RemainingBalance || 0,
            DisputeType: disp ? disp.DisputeType : null,
            IssuedByName: getUserName(st, x.IssuedBy)
          };
        }).sort((a, b) => b.MemoID - a.MemoID);
        return resp(200, {
          memos,
          summary: {
            total: memos.length,
            creditTotal: round2(memos.filter((x) => x.MemoType === 'Credit').reduce((s, x) => s + Number(x.Amount), 0)),
            debitTotal: round2(memos.filter((x) => x.MemoType === 'Debit').reduce((s, x) => s + Number(x.Amount), 0))
          }
        });
      }

      if (m === 'POST' && path === '/api/memos') {
        const deny = requireRoles(user, [ROLES.BILLING]);
        if (deny) return deny;
        const iid = Number(pick(b, 'InvoiceID', 'invoiceId'));
        const inv = st.Invoice.find((i) => i.InvoiceID === iid);
        if (!inv) return resp(404, { error: 'Invoice not found.' });
        const memoType = pick(b, 'MemoType', 'memoType');
        if (!['Credit', 'Debit'].includes(memoType)) return resp(400, { error: 'MemoType must be Credit or Debit.' });
        const amt = round2(pick(b, 'Amount', 'amount'));
        const reason = String(pick(b, 'Reason', 'reason') || '').trim();
        if (amt <= 0 || !reason) return resp(400, { error: 'Valid amount > 0 and reason are required.' });
        const prefix = (memoType === 'Credit' ? 'CM-' : 'DM-') + todayIso().slice(0, 4) + '-';
        const memo = {
          MemoID: nextId(st.AdjustmentMemo, 'MemoID'),
          MemoNo: nextSeqCode(st.AdjustmentMemo, 'MemoNo', prefix),
          InvoiceID: iid,
          DisputeID: pick(b, 'DisputeID', 'disputeId') ? Number(pick(b, 'DisputeID', 'disputeId')) : null,
          MemoType: memoType,
          Amount: amt,
          Reason: reason,
          IssueDate: String(pick(b, 'IssueDate', 'issueDate') || todayIso()).slice(0, 10),
          IssuedBy: user.userId
        };
        st.AdjustmentMemo.push(memo);
        const updatedInvoice = computeInvoiceBalance(st, inv);
        logAudit(st, user.userId, 'AdjustmentMemo', memo.MemoID, 'Insert', null, memo);
        saveState(st);
        return resp(201, { memo, invoice: updatedInvoice });
      }

      /* ---------- POINT OF SALE (POS) ---------- */
      if (m === 'GET' && path === '/api/pos/sales') {
        const deny = requireRoles(user, [ROLES.BILLING, ROLES.ADMIN]);
        if (deny) return deny;
        const sales = st.Sale.map((s) => {
          const c = s.CustomerID ? st.Customer.find((x) => x.CustomerID === s.CustomerID) : null;
          const items = st.SaleItem.filter((si) => si.SaleID === s.SaleID);
          const inv = st.Invoice.find((i) => i.SaleID === s.SaleID);
          return {
            ...s,
            CustomerCode: c ? c.CustomerCode : 'WALK-IN',
            CustomerName: c ? c.CustomerName : 'Walk-In Customer',
            ProcessedByName: getUserName(st, s.ProcessedBy),
            ItemCount: items.length,
            TotalWeightKg: round3(items.reduce((sum, x) => sum + Number(x.WeightKg), 0)),
            LinkedInvoiceID: inv ? inv.InvoiceID : null,
            LinkedInvoiceNo: inv ? inv.InvoiceNo : null
          };
        }).sort((a, b) => b.SaleID - a.SaleID);
        return resp(200, {
          sales,
          summary: {
            count: sales.length,
            totalAmount: round2(sales.reduce((sum, s) => sum + Number(s.TotalAmount), 0))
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
          const sb = si.BatchID ? st.StockBatch.find((x) => x.BatchID === si.BatchID) : null;
          return {
            ...si,
            ItemCode: it.ItemCode || '',
            ItemName: it.ItemName || '',
            OuterDiameterMm: it.OuterDiameterMm,
            WallThicknessMm: it.WallThicknessMm,
            LengthM: it.LengthM,
            BatchNo: sb ? sb.BatchNo : null
          };
        });
        return resp(200, {
          sale: {
            ...s,
            CustomerCode: c ? c.CustomerCode : 'WALK-IN',
            CustomerName: c ? c.CustomerName : 'Walk-In Customer',
            CustomerAddress: c ? c.Address : null,
            CustomerTIN: c ? c.TIN : null,
            TIN: c ? c.TIN : null,
            IsVATExempt: c ? Boolean(c.IsVATExempt) : false,
            ProcessedByName: getUserName(st, s.ProcessedBy),
            LinkedInvoiceID: invBal ? invBal.InvoiceID : null,
            LinkedInvoiceNo: invBal ? invBal.InvoiceNo : null
          },
          items,
          linkedInvoice: invBal
        });
      }

      if (m === 'POST' && path === '/api/pos/sales') {
        const deny = requireRoles(user, [ROLES.BILLING]);
        if (deny) return deny;
        const paymentMethod = pick(b, 'PaymentMethod', 'paymentMethod') || 'Cash';
        const cid = pick(b, 'CustomerID', 'customerId') ? Number(pick(b, 'CustomerID', 'customerId')) : null;
        const cust = cid ? st.Customer.find((c) => c.CustomerID === cid && c.IsActive) : null;
        if (paymentMethod === 'Credit' && !cust) return resp(400, { error: 'A registered active customer is required for Credit POS sales.' });
        const orderCheck = st.CustomerOrder.find((o) => o.OrderID === wr.OrderID);
        if (orderCheck && orderCheck.Status === 'Invoiced') {
          return resp(403, { error: 'Cannot modify verification weights after an invoice has been issued (REQ032).' });
        }
        const itemsIn = Array.isArray(b.items) ? b.items : [];
        if (!itemsIn.length) return resp(400, { error: 'At least one item is required.' });

        const today = todayIso();
        const resolved = itemsIn.map((it) => {
          const itemId = Number(pick(it, 'ItemID', 'itemId'));
          const wt = round3(pick(it, 'WeightKg', 'weightKg'));
          const pr = getActivePriceForDate(st, itemId, today);
          if (!pr || wt <= 0) throw new Error('Invalid item weight or missing approved price.');
          return { itemId, wt, pr, lineTotal: round2(wt * Number(pr.PricePerKg)) };
        });
        const subtotal = round2(resolved.reduce((s, r) => s + r.lineTotal, 0));
        const vatRate = cust && cust.IsVATExempt ? 0 : 12;
        const vatAmount = round2(subtotal * vatRate / 100);
        const totalAmount = round2(subtotal + vatAmount);
        let tendered = null, change = null;
        if (paymentMethod === 'Cash') {
          tendered = round2(pick(b, 'AmountTendered', 'amountTendered'));
          if (tendered < totalAmount) return resp(400, { error: 'Amount tendered is less than the grand total.' });
          change = round2(tendered - totalAmount);
        }

        const saleId = nextId(st.Sale, 'SaleID');
        const receiptNo = nextSeqCode(st.Sale, 'ReceiptNo', 'OR-' + today.slice(0, 4) + '-');
        const sale = {
          SaleID: saleId,
          ReceiptNo: receiptNo,
          CustomerID: cid,
          SaleDate: new Date().toISOString(),
          PaymentMethod: paymentMethod,
          PaymentReference: pick(b, 'PaymentReference', 'paymentReference') || null,
          Subtotal: subtotal,
          VATRate: vatRate,
          VATAmount: vatAmount,
          TotalAmount: totalAmount,
          AmountTendered: tendered,
          ChangeAmount: change,
          ProcessedBy: user.userId
        };
        const createdItems = [];
        for (const r of resolved) {
          const fifo = execFIFO(st, { itemId: r.itemId, quantityKg: r.wt, movementType: 'Sale', referenceNo: receiptNo, movedBy: user.userId });
          const si = {
            SaleItemID: nextId(st.SaleItem, 'SaleItemID'),
            SaleID: saleId,
            ItemID: r.itemId,
            BatchID: fifo.primaryBatchId,
            PriceID: r.pr.PriceID,
            WeightKg: r.wt,
            PricePerKg: Number(r.pr.PricePerKg),
            LineTotal: r.lineTotal
          };
          st.SaleItem.push(si);
          createdItems.push(si);
        }
        st.Sale.push(sale);

        let createdInvoice = null;
        let creditWarning = null;
        if (paymentMethod === 'Credit' && cust) {
          const currentUnpaid = round2(getAllInvoiceBalances(st).filter((i) => i.CustomerID === cust.CustomerID && i.RemainingBalance > 0).reduce((s, i) => s + i.RemainingBalance, 0));
          const projected = round2(currentUnpaid + totalAmount);
          creditWarning = { exceeded: Number(cust.CreditLimit) > 0 && projected > Number(cust.CreditLimit), currentUnpaid, projectedTotal: projected, creditLimit: Number(cust.CreditLimit) };
          const invId = nextId(st.Invoice, 'InvoiceID');
          const invNo = nextSeqCode(st.Invoice, 'InvoiceNo', 'INV-' + today.slice(0, 4) + '-');
          const inv = {
            InvoiceID: invId, InvoiceNo: invNo, CustomerID: cust.CustomerID, OrderID: null, SaleID: saleId,
            InvoiceDate: today, DueDate: addDaysIso(today, cust.CreditTermDays),
            Subtotal: subtotal, ChargesTotal: 0, VATRate: vatRate, VATAmount: vatAmount, TotalAmount: totalAmount, IssuedBy: user.userId
          };
          st.Invoice.push(inv);
          for (const si of createdItems) {
            st.InvoiceLine.push({
              InvoiceLineID: nextId(st.InvoiceLine, 'InvoiceLineID'),
              InvoiceID: invId, ItemID: si.ItemID, ReleaseItemID: null, PriceID: si.PriceID,
              QuantityKg: si.WeightKg, PricePerKg: si.PricePerKg, LineTotal: si.LineTotal
            });
          }
          createdInvoice = computeInvoiceBalance(st, inv);
        }
        logAudit(st, user.userId, 'Sale', saleId, 'Insert', null, { sale, createdInvoice: createdInvoice ? createdInvoice.InvoiceNo : null });
        saveState(st);
        return resp(201, { sale, items: createdItems, createdInvoice, creditWarning });
      }

      /* ---------- INVENTORY & FIFO BATCHES ---------- */
      if (m === 'GET' && path === '/api/inventory/categories') {
        const categories = st.ItemCategory.map((c) => ({
          ...c,
          ItemCount: st.SteelItem.filter((s) => s.CategoryID === c.CategoryID).length
        }));
        return resp(200, { categories });
      }

      if (m === 'POST' && path === '/api/inventory/categories') {
        const deny = requireRoles(user, [ROLES.WAREHOUSE]);
        if (deny) return deny;
        const name = String(pick(b, 'CategoryName', 'categoryName') || '').trim();
        if (!name) return resp(400, { error: 'Category name is required.' });
        const cat = { CategoryID: nextId(st.ItemCategory, 'CategoryID'), CategoryName: name };
        st.ItemCategory.push(cat);
        saveState(st);
        return resp(201, { category: cat });
      }

      if (m === 'PUT' && (match = path.match(/^\/api\/inventory\/categories\/(\d+)$/))) {
        const deny = requireRoles(user, [ROLES.WAREHOUSE]);
        if (deny) return deny;
        const cid = Number(match[1]);
        const cat = st.ItemCategory.find((x) => x.CategoryID === cid);
        if (!cat) return resp(404, { error: 'Category not found.' });
        cat.CategoryName = String(pick(b, 'CategoryName', 'categoryName') || cat.CategoryName).trim();
        saveState(st);
        return resp(200, { category: cat });
      }

      if (m === 'GET' && path === '/api/inventory/items') {
        const today = todayIso();
        const items = st.SteelItem.map((s) => {
          const cat = st.ItemCategory.find((c) => c.CategoryID === s.CategoryID) || {};
          const pr = getActivePriceForDate(st, s.ItemID, today);
          const activeBatches = st.StockBatch.filter((x) => x.ItemID === s.ItemID && Number(x.RemainingKg) > 0);
          return {
            ...s,
            CategoryName: cat.CategoryName || '',
            PriceID: pr ? pr.PriceID : null,
            PricePerKg: pr ? Number(pr.PricePerKg) : null,
            ActiveBatchCount: activeBatches.length,
            IsLowStock: Number(s.StockKg) <= Number(s.ReorderLevelKg)
          };
        });
        return resp(200, {
          items,
          summary: {
            totalItems: items.length,
            activeItems: items.filter((i) => i.IsActive).length,
            lowStockCount: items.filter((i) => i.IsActive && i.IsLowStock).length,
            totalStockKg: round3(items.filter((i) => i.IsActive).reduce((s, i) => s + Number(i.StockKg), 0))
          }
        });
      }

      if (m === 'POST' && path === '/api/inventory/items') {
        const deny = requireRoles(user, [ROLES.WAREHOUSE]);
        if (deny) return deny;
        const item = {
          ItemID: nextId(st.SteelItem, 'ItemID'),
          CategoryID: Number(pick(b, 'CategoryID', 'categoryId')),
          ItemCode: String(pick(b, 'ItemCode', 'itemCode') || '').trim(),
          ItemName: String(pick(b, 'ItemName', 'itemName') || '').trim(),
          OuterDiameterMm: pick(b, 'OuterDiameterMm', 'outerDiameterMm') ? Number(pick(b, 'OuterDiameterMm', 'outerDiameterMm')) : null,
          WallThicknessMm: pick(b, 'WallThicknessMm', 'wallThicknessMm') ? Number(pick(b, 'WallThicknessMm', 'wallThicknessMm')) : null,
          LengthM: pick(b, 'LengthM', 'lengthM') ? Number(pick(b, 'LengthM', 'lengthM')) : null,
          StockKg: 0,
          ReorderLevelKg: round3(pick(b, 'ReorderLevelKg', 'reorderLevelKg') || 0),
          IsActive: true
        };
        if (!item.ItemCode || !item.ItemName) return resp(400, { error: 'Item code and name are required.' });
        st.SteelItem.push(item);
        logAudit(st, user.userId, 'SteelItem', item.ItemID, 'Insert', null, item);
        saveState(st);
        return resp(201, { item });
      }

      if (m === 'PUT' && (match = path.match(/^\/api\/inventory\/items\/(\d+)$/))) {
        const deny = requireRoles(user, [ROLES.WAREHOUSE]);
        if (deny) return deny;
        const id = Number(match[1]);
        const s = st.SteelItem.find((x) => x.ItemID === id);
        if (!s) return resp(404, { error: 'Steel item not found.' });
        const old = clone(s);
        if (pick(b, 'CategoryID', 'categoryId') !== undefined) s.CategoryID = Number(pick(b, 'CategoryID', 'categoryId'));
        if (pick(b, 'ItemName', 'itemName') !== undefined) s.ItemName = String(pick(b, 'ItemName', 'itemName')).trim();
        if (pick(b, 'OuterDiameterMm', 'outerDiameterMm') !== undefined) s.OuterDiameterMm = pick(b, 'OuterDiameterMm', 'outerDiameterMm') ? Number(pick(b, 'OuterDiameterMm', 'outerDiameterMm')) : null;
        if (pick(b, 'WallThicknessMm', 'wallThicknessMm') !== undefined) s.WallThicknessMm = pick(b, 'WallThicknessMm', 'wallThicknessMm') ? Number(pick(b, 'WallThicknessMm', 'wallThicknessMm')) : null;
        if (pick(b, 'LengthM', 'lengthM') !== undefined) s.LengthM = pick(b, 'LengthM', 'lengthM') ? Number(pick(b, 'LengthM', 'lengthM')) : null;
        if (pick(b, 'ReorderLevelKg', 'reorderLevelKg') !== undefined) s.ReorderLevelKg = round3(pick(b, 'ReorderLevelKg', 'reorderLevelKg'));
        if (pick(b, 'IsActive', 'isActive') !== undefined) s.IsActive = Boolean(pick(b, 'IsActive', 'isActive'));
        logAudit(st, user.userId, 'SteelItem', id, 'Update', old, s);
        saveState(st);
        return resp(200, { item: s });
      }

      if (m === 'GET' && path === '/api/inventory/batches') {
        const itemId = query.itemId ? Number(query.itemId) : null;
        const activeOnly = query.activeOnly === '1' || query.activeOnly === 'true';
        const batches = st.StockBatch
          .filter((x) => (!itemId || x.ItemID === itemId) && (!activeOnly || Number(x.RemainingKg) > 0))
          .map((x) => {
            const s = st.SteelItem.find((i) => i.ItemID === x.ItemID) || {};
            return { ...x, ItemCode: s.ItemCode || '', ItemName: s.ItemName || '' };
          })
          .sort((a, b) => String(a.DateRecorded).localeCompare(String(b.DateRecorded)) || a.BatchID - b.BatchID);
        return resp(200, { batches });
      }

      if (m === 'POST' && path === '/api/inventory/stock-in') {
        const deny = requireRoles(user, [ROLES.WAREHOUSE]);
        if (deny) return deny;
        const itemId = Number(pick(b, 'ItemID', 'itemId'));
        const sourceType = pick(b, 'SourceType', 'sourceType') === 'Produced' ? 'Produced' : 'Received';
        const qty = round3(pick(b, 'QuantityKg', 'quantityKg'));
        if (!itemId || qty <= 0) return resp(400, { error: 'Valid item and positive weight required.' });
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
        st.InventoryMovement.push({
          MovementID: nextId(st.InventoryMovement, 'MovementID'),
          ItemID: itemId,
          BatchID: batch.BatchID,
          MovementType: sourceType === 'Received' ? 'Receive' : 'Produce',
          QuantityKg: qty,
          Reason: pick(b, 'Reason', 'reason') || ('Stock ' + sourceType),
          ReferenceNo: pick(b, 'ReferenceNo', 'referenceNo') || batchNo,
          MovedBy: user.userId,
          MovedAt: new Date().toISOString()
        });
        syncItemStockAndAlert(st, itemId, qty);
        logAudit(st, user.userId, 'StockBatch', batch.BatchID, 'Insert', null, batch);
        saveState(st);
        return resp(201, { batch });
      }

      if (m === 'POST' && path === '/api/inventory/adjust') {
        const deny = requireRoles(user, [ROLES.WAREHOUSE]);
        if (deny) return deny;
        const itemId = Number(pick(b, 'ItemID', 'itemId'));
        const qty = round3(pick(b, 'QuantityKg', 'quantityKg'));
        const reason = String(pick(b, 'Reason', 'reason') || '').trim();
        if (!itemId || qty === 0 || !reason) return resp(400, { error: 'Item, non-zero weight adjustment, and mandatory reason are required (REQ060).' });
        const batchId = pick(b, 'BatchID', 'batchId') ? Number(pick(b, 'BatchID', 'batchId')) : null;
        if (qty < 0) {
          const need = Math.abs(qty);
          const candidateBatches = batchId
            ? st.StockBatch.filter((x) => x.BatchID === batchId)
            : st.StockBatch.filter((x) => x.ItemID === itemId && Number(x.RemainingKg) > 0).sort((a, b) => String(a.DateRecorded).localeCompare(String(b.DateRecorded)));
          const avail = round3(candidateBatches.reduce((s, x) => s + Number(x.RemainingKg), 0));
          if (avail < need) return resp(400, { error: 'Negative adjustment exceeds available batch stock.' });
          let rem = need;
          for (const cb of candidateBatches) {
            if (rem <= 0) break;
            const take = round3(Math.min(Number(cb.RemainingKg), rem));
            cb.RemainingKg = round3(Number(cb.RemainingKg) - take);
            rem = round3(rem - take);
          }
        } else {
          const target = batchId ? st.StockBatch.find((x) => x.BatchID === batchId) : st.StockBatch.filter((x) => x.ItemID === itemId).slice(-1)[0];
          if (target) {
            target.QuantityKg = round3(Number(target.QuantityKg) + qty);
            target.RemainingKg = round3(Number(target.RemainingKg) + qty);
          }
        }
        const mov = {
          MovementID: nextId(st.InventoryMovement, 'MovementID'),
          ItemID: itemId,
          BatchID: batchId,
          MovementType: 'Adjust',
          QuantityKg: qty,
          Reason: reason,
          ReferenceNo: pick(b, 'ReferenceNo', 'referenceNo') || ('ADJ-' + todayIso().slice(0, 4) + '-' + String(st.InventoryMovement.length + 1).padStart(4, '0')),
          MovedBy: user.userId,
          MovedAt: new Date().toISOString()
        };
        st.InventoryMovement.push(mov);
        syncItemStockAndAlert(st, itemId, qty);
        logAudit(st, user.userId, 'InventoryMovement', mov.MovementID, 'Insert', null, mov);
        saveState(st);
        return resp(201, { movement: mov });
      }

      if (m === 'GET' && path === '/api/inventory/movements') {
        const deny = requireRoles(user, [ROLES.WAREHOUSE, ROLES.ADMIN]);
        if (deny) return deny;
        const movements = st.InventoryMovement.map((mv) => {
          const s = st.SteelItem.find((i) => i.ItemID === mv.ItemID) || {};
          const sb = mv.BatchID ? st.StockBatch.find((x) => x.BatchID === mv.BatchID) : null;
          return { ...mv, ItemCode: s.ItemCode || '', ItemName: s.ItemName || '', BatchNo: sb ? sb.BatchNo : null, MovedByName: getUserName(st, mv.MovedBy) };
        }).sort((a, b) => b.MovementID - a.MovementID);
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
        return resp(200, { user: { ...u, RoleName: getRoleName(st, u.RoleID) } });
      }

      if (m === 'POST' && (match = path.match(/^\/api\/users\/(\d+)\/reset-password$/))) {
        const deny = requireRoles(user, [ROLES.ADMIN]);
        if (deny) return deny;
        const uid = Number(match[1]);
        const u = st.UserAccount.find((x) => x.UserID === uid);
        if (!u) return resp(404, { error: 'User not found.' });
        const tempPassword = String(pick(b, 'TempPassword', 'tempPassword', 'newPassword') || '');
        if (tempPassword.length < 8) return resp(400, { error: 'Temporary password must be at least 8 characters.' });
        st._passwords[u.Username] = tempPassword;
        u.MustChangePassword = true;
        logAudit(st, user.userId, 'UserAccount', uid, 'Update', null, { MustChangePassword: true, Action: 'PasswordReset' });
        saveState(st);
        return resp(200, { message: 'Password reset and MustChangePassword flagged.' });
      }

      if (m === 'GET' && path === '/api/audit-logs') {
        const deny = requireRoles(user, [ROLES.ADMIN]);
        if (deny) return deny;
        const tn = String(query.tableName || '').trim().toLowerCase();
        const at = String(query.actionType || '').trim().toLowerCase();
        const q = String(query.q || '').trim().toLowerCase();
        const list = st.AuditLog
          .map((a) => {
            const u = st.UserAccount.find((x) => x.UserID === a.UserID) || {};
            return { ...a, Username: u.Username || '', FullName: u.FullName || '', RoleName: getRoleName(st, u.RoleID) };
          })
          .filter((a) => {
            if (tn && a.TableName.toLowerCase() !== tn) return false;
            if (at && a.ActionType.toLowerCase() !== at) return false;
            if (q && !(a.TableName.toLowerCase().includes(q) || a.FullName.toLowerCase().includes(q) || String(a.NewValue || '').toLowerCase().includes(q))) return false;
            return true;
          })
          .sort((a, b) => b.AuditID - a.AuditID);
        return resp(200, list);
      }

      if (m === 'GET' && path === '/api/reports/daily-sales') {
        const deny = requireRoles(user, [ROLES.ADMIN]);
        if (deny) return deny;
        const from = String(query.from || '2025-01-01').slice(0, 10);
        const to = String(query.to || todayIso()).slice(0, 10);
        const dMap = new Map();
        const mMap = new Map();
        const rows = [];

        for (const i of st.Invoice) {
          if (!i.OrderID) continue;
          const d = String(i.InvoiceDate).slice(0, 10);
          if (d < from || d > to) continue;
          const c = st.Customer.find((x) => x.CustomerID === i.CustomerID) || {};
          if (!dMap.has(d)) dMap.set(d, { date: d, invoiced: 0, pos: 0, total: 0, vat: 0, invoiceCount: 0, posCount: 0 });
          const e = dMap.get(d);
          e.invoiced = round2(e.invoiced + Number(i.TotalAmount));
          e.total = round2(e.invoiced + e.pos);
          e.vat = round2(e.vat + Number(i.VATAmount));
          e.invoiceCount += 1;
          mMap.set('Invoiced (Order Credit)', round2((mMap.get('Invoiced (Order Credit)') || 0) + Number(i.TotalAmount)));
          rows.push({ Channel: 'Order Invoice', RecordID: i.InvoiceID, ReferenceNo: i.InvoiceNo, SaleDate: d, CustomerName: c.CustomerName || '', PaymentMethod: 'Credit / Terms', Subtotal: Number(i.Subtotal), ChargesTotal: Number(i.ChargesTotal), VATRate: Number(i.VATRate), VATAmount: Number(i.VATAmount), TotalAmount: Number(i.TotalAmount), HandledBy: getUserName(st, i.IssuedBy) });
        }
        for (const s of st.Sale) {
          const d = String(s.SaleDate).slice(0, 10);
          if (d < from || d > to) continue;
          const c = s.CustomerID ? st.Customer.find((x) => x.CustomerID === s.CustomerID) : null;
          if (!dMap.has(d)) dMap.set(d, { date: d, invoiced: 0, pos: 0, total: 0, vat: 0, invoiceCount: 0, posCount: 0 });
          const e = dMap.get(d);
          e.pos = round2(e.pos + Number(s.TotalAmount));
          e.total = round2(e.invoiced + e.pos);
          e.vat = round2(e.vat + Number(s.VATAmount));
          e.posCount += 1;
          const ml = 'POS ' + s.PaymentMethod;
          mMap.set(ml, round2((mMap.get(ml) || 0) + Number(s.TotalAmount)));
          rows.push({ Channel: 'POS Sale', RecordID: s.SaleID, ReferenceNo: s.ReceiptNo, SaleDate: d, CustomerName: c ? c.CustomerName : 'Walk-In Customer', PaymentMethod: s.PaymentMethod, Subtotal: Number(s.Subtotal), ChargesTotal: 0, VATRate: Number(s.VATRate), VATAmount: Number(s.VATAmount), TotalAmount: Number(s.TotalAmount), HandledBy: getUserName(st, s.ProcessedBy) });
        }
        const dailySeries = Array.from(dMap.values()).sort((a, b) => a.date.localeCompare(b.date));
        const paymentMethods = Array.from(mMap.entries()).map(([label, amount]) => ({ label, amount }));
        const invoicedSalesTotal = round2(dailySeries.reduce((s, x) => s + x.invoiced, 0));
        const posSalesTotal = round2(dailySeries.reduce((s, x) => s + x.pos, 0));
        const invoiceCount = dailySeries.reduce((s, x) => s + x.invoiceCount, 0);
        const posSaleCount = dailySeries.reduce((s, x) => s + x.posCount, 0);
        return resp(200, {
          from, to,
          summary: {
            invoicedSalesTotal,
            posSalesTotal,
            combinedGrossSales: round2(invoicedSalesTotal + posSalesTotal),
            totalVAT: round2(dailySeries.reduce((s, x) => s + x.vat, 0)),
            invoiceCount, posSaleCount,
            transactionCount: invoiceCount + posSaleCount
          },
          dailySeries, paymentMethods, rows: rows.sort((a, b) => b.SaleDate.localeCompare(a.SaleDate))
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
          const rate = pr ? Number(pr.PricePerKg) : 0;
          const isLow = Number(s.StockKg) <= Number(s.ReorderLevelKg);
          return {
            ...s,
            CategoryName: cat.CategoryName || '',
            StockStatus: isLow ? 'Low Stock' : 'In Stock',
            IsLowStock: isLow,
            ActiveBatchCount: activeB.length,
            OldestActiveBatchDate: activeB[0] ? activeB[0].DateRecorded : null,
            TotalBatchRemainingKg: round3(activeB.reduce((sum, x) => sum + Number(x.RemainingKg), 0)),
            CurrentPricePerKg: rate,
            EstimatedStockValue: round2(Number(s.StockKg) * rate)
          };
        }).sort((a, b) => (a.IsLowStock === b.IsLowStock ? a.ItemCode.localeCompare(b.ItemCode) : (a.IsLowStock ? -1 : 1)));

        const lowStockAlerts = items.filter((i) => i.StockStatus === 'Low Stock');
        const totalStockKg = round3(items.reduce((s, i) => s + Number(i.StockKg), 0));
        const activeBatchCount = items.reduce((s, i) => s + i.ActiveBatchCount, 0);
        const estimatedInventoryValue = round2(items.reduce((s, i) => s + i.EstimatedStockValue, 0));

        const movMap = new Map();
        for (const mv of st.InventoryMovement) {
          if (!movMap.has(mv.MovementType)) {
            movMap.set(mv.MovementType, { MovementType: mv.MovementType, MovementCount: 0, NetQuantityKg: 0, AbsQuantityKg: 0 });
          }
          const e = movMap.get(mv.MovementType);
          e.MovementCount += 1;
          e.NetQuantityKg = round3(e.NetQuantityKg + Number(mv.QuantityKg || 0));
          e.AbsQuantityKg = round3(e.AbsQuantityKg + Math.abs(Number(mv.QuantityKg || 0)));
        }
        const movementSummary = Array.from(movMap.values()).sort((a, b) => b.MovementCount - a.MovementCount);

        const recentMovements = st.InventoryMovement.slice(-50).reverse().map((mv) => {
          const s = st.SteelItem.find((i) => i.ItemID === mv.ItemID) || {};
          const sb = mv.BatchID ? st.StockBatch.find((x) => x.BatchID === mv.BatchID) : null;
          return { ...mv, ItemCode: s.ItemCode || '', ItemName: s.ItemName || '', BatchNo: sb ? sb.BatchNo : null, MovedByName: getUserName(st, mv.MovedBy) };
        });

        return resp(200, {
          summary: {
            totalActiveItems: items.length,
            totalItems: items.length,
            lowStockCount: lowStockAlerts.length,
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
            stockKg: Number(i.StockKg || 0),
            reorderLevelKg: Number(i.ReorderLevelKg || 0),
            isLowStock: i.StockStatus === 'Low Stock'
          })),
          movementSummary,
          recentMovements
        });
      }

      /* ---------- AI ASSISTANT ---------- */
      if (m === 'GET' && path === '/api/ai/starters') {
        const ROLE_VIEWS = {
          [ROLES.ADMIN]: ['vw_AI_Admin', 'vw_AI_Invoices', 'vw_AI_Orders', 'vw_AI_Sales', 'vw_AI_Payments', 'vw_AI_Disputes', 'vw_AI_Inventory', 'vw_AI_StockBatches', 'vw_CurrentPriceList', 'vw_ReceivablesAging'],
          [ROLES.BILLING]: ['vw_AI_Billing', 'vw_AI_Orders', 'vw_AI_Invoices', 'vw_AI_Sales', 'vw_AI_Inventory', 'vw_CurrentPriceList'],
          [ROLES.ACCOUNTING]: ['vw_AI_Accounting', 'vw_AI_Invoices', 'vw_AI_Payments', 'vw_AI_Disputes', 'vw_ReceivablesAging'],
          [ROLES.WAREHOUSE]: ['vw_AI_Warehouse', 'vw_AI_Inventory', 'vw_AI_StockBatches']
        };
        return resp(200, {
          role: user.roleName,
          allowedViews: ROLE_VIEWS[user.roleName] || [],
          starters: AI_STARTERS[user.roleName] || AI_STARTERS[ROLES.ADMIN]
        });
      }

      if (m === 'GET' && path === '/api/ai/history') {
        const list = st.AIQueryLog
          .filter((x) => user.roleName === ROLES.ADMIN || x.UserID === user.userId)
          .map((x) => ({ ...x, FullName: getUserName(st, x.UserID) }))
          .sort((a, b) => b.QueryID - a.QueryID)
          .slice(0, 30);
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

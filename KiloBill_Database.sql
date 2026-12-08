/*
================================================================================
  KILOBILL DATABASE SCRIPT — CLIENT-VALIDATED v2 (SSMS 22 / SQL SERVER)
  Client      : Mayer Steel Pipe Corporation — Valenzuela City, Philippines
  Validated   : Dec 6, 2026 Client Validation Questionnaire (V1–V25) &
                Operational Q&A (S1–S7) + v2 ERD/SRS
  Database    : KiloBillDB
  Schema      : dbo (23 Tables, 47 Foreign Keys, 14 Read-Only Views,
                     1 FIFO Stored Procedure, 4 Triggers, 23 Custom Indexes,
                     1 Read-Only AI Login)
================================================================================

  DEMO USER CREDENTIALS (Seeded in Section 7)
  ----------------------------------------------------------------------------
  Role                | Username   | Password        | Staff Name
  --------------------+------------+-----------------+------------------------
  Admin / Management  | admin      | Admin@2026      | Roberto M. Mendoza
  Billing Clerk       | billing    | Billing@2026    | Clarissa D. Santos
  Accounting Staff    | accounting | Accounting@2026 | Marisol V. Reyes
  Warehouse Staff     | warehouse  | Warehouse@2026  | Danilo R. Villanueva

  Password Hash Specification:
    Format : pbkdf2_sha512$100000$<32-hex-salt>$<128-hex-derived-key>
    Verify : Node.js crypto.pbkdf2Sync(password, saltHex, 100000, 64, 'sha512').toString('hex')
             (UTF-8 bytes of password & saltHex, 100,000 iterations, 64-byte key, SHA-512)

  READ-ONLY AI SQL ACCOUNT (Seeded in Section 6)
  ----------------------------------------------------------------------------
  SQL Login / DB User : kilobill_ai_readonly
  Default Password    : KiloBill_AI_ReadOnly!2026  (Change in production!)
  Access Scope        : SELECT ONLY on read-only reporting & vw_AI_* views.
                        Direct base-table access, DML, DDL, and EXEC denied.

  CLIENT-VALIDATED v2 BUSINESS CONVENTIONS (Mayer Steel Pipe Corp.)
  ----------------------------------------------------------------------------
  - Dual-Unit Products (V1–V3)     : SteelItem.BillingUnit IN ('Piece', 'Kg').
                                     Standard pipes/tubes are billed per Piece
                                     (6.00m length with NominalSize, ScheduleGauge,
                                     EndType, StandardWeightKg); scrap/bulk steel
                                     is billed per Kg. StockBatch/InventoryMovement/
                                     ReleaseItem/SaleItem retain their v2 ERD
                                     column names (QuantityKg/RemainingKg/ReportedKg/
                                     DeliveryReceiptKg/VerifiedKg/WeightKg) storing
                                     values in the item's BillingUnit (Piece or Kg).
  - Weekly VAT-Inclusive Prices    : PriceList.UnitPrice is 12% VAT-inclusive
    (V4, V7, V8)                     and versioned weekly with Admin/Sales Manager
                                     approval. OrderItem.DiscountPct (0–100%)
                                     records negotiated discounts (V5, S5).
  - 12% VAT-Inclusive Math (V8,V10): Gross = SUM(LineTotal) + ChargesTotal.
                                     If VATRate = 12.00 (VATable):
                                       Subtotal (VatableSales) = ROUND(Gross / 1.12, 2)
                                       VATAmount               = Gross - Subtotal
                                       TotalAmount             = Gross
                                     If VATRate = 0.00 (Government / VAT-Exempt):
                                       Subtotal = Gross, VATAmount = 0.00, TotalAmount = Gross
  - 1% EWT Goods (V11)             : Recorded directly on Invoice.WithholdingTax
                                     (and optional Sale.WithholdingTax) at 1% of
                                     VatableSales, plus optional Payment.WithholdingTax.
                                     vw_InvoiceBalance sums both cleanly.
  - Partial Delivery Billing (V15) : 1 CustomerOrder supports multiple WarehouseRelease
                                     (DR) records; each DR maps 1-to-1 to a Sales
                                     Invoice via Invoice.ReleaseID (47th FK + unique
                                     filtered index UX_Invoice_ReleaseID).
  - Credit Terms & DueDate (V16)   : DueDate = DATEADD(DAY, CreditTermDays,
                                     COALESCE(DRDate, InvoiceDate)).
                                     Customer.CreditLimit is nullable (V18: no fixed
                                     credit limit unless optionally configured).
  - Payment Methods (V17, S4)      : Cash, Dated Check, PDC, Bank Transfer,
                                     GCash/Maya, Other (plus Credit on POS Sale).
  - Inventory Movement Signs       : 'Receive'/'Produce' (> 0),
                                     'Release'/'Sale' (< 0),
                                     'Adjust' (<> 0; mandatory non-empty Reason).

  DEPLOYMENT NOTE
  ----------------------------------------------------------------------------
  By default, this script performs a clean drop-and-recreate of [KiloBillDB]
  so it can be executed cleanly from top to bottom on a fresh or existing
  SQL Server instance. If preserving an existing database, comment out the
  DROP DATABASE block in Section 1 before running.
================================================================================
*/

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET NUMERIC_ROUNDABORT OFF;
GO

-- ============================================================================
-- SECTION 1: DATABASE CREATION (Safe Drop-and-Recreate Default)
-- ============================================================================
USE [master];
GO

/* Comment out the IF DB_ID(...) DROP block below if preserving an existing DB */
IF DB_ID(N'KiloBillDB') IS NOT NULL
BEGIN
    ALTER DATABASE [KiloBillDB] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
    DROP DATABASE [KiloBillDB];
END
GO

IF DB_ID(N'KiloBillDB') IS NULL
BEGIN
    CREATE DATABASE [KiloBillDB];
END
GO

USE [KiloBillDB];
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- ============================================================================
-- SECTION 2: CORE SCHEMA — 23 TABLES, 47 FOREIGN KEYS (ALL NO ACTION)
-- ============================================================================

-- 1. Role (0 FKs)
CREATE TABLE dbo.[Role] (
    RoleID   INT          IDENTITY(1,1) NOT NULL,
    RoleName NVARCHAR(30)               NOT NULL,
    CONSTRAINT PK_Role          PRIMARY KEY CLUSTERED (RoleID),
    CONSTRAINT UQ_Role_RoleName UNIQUE (RoleName)
);
GO

-- 2. UserAccount (1 FK -> Role)
CREATE TABLE dbo.UserAccount (
    UserID             INT           IDENTITY(1,1) NOT NULL,
    RoleID             INT                         NOT NULL,
    FullName           NVARCHAR(100)               NOT NULL,
    Username           NVARCHAR(50)                NOT NULL,
    PasswordHash       NVARCHAR(255)               NOT NULL,
    IsActive           BIT                         NOT NULL CONSTRAINT DF_UserAccount_IsActive           DEFAULT (1),
    MustChangePassword BIT                         NOT NULL CONSTRAINT DF_UserAccount_MustChangePassword DEFAULT (0),
    CreatedAt          DATETIME2                   NOT NULL CONSTRAINT DF_UserAccount_CreatedAt          DEFAULT (SYSDATETIME()),
    LastLoginAt        DATETIME2                   NULL,
    CONSTRAINT PK_UserAccount          PRIMARY KEY CLUSTERED (UserID),
    CONSTRAINT UQ_UserAccount_Username UNIQUE (Username),
    CONSTRAINT FK_UserAccount_Role     FOREIGN KEY (RoleID)
        REFERENCES dbo.[Role](RoleID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- 3. ItemCategory (0 FKs)
CREATE TABLE dbo.ItemCategory (
    CategoryID   INT          IDENTITY(1,1) NOT NULL,
    CategoryName NVARCHAR(50)               NOT NULL,
    CONSTRAINT PK_ItemCategory              PRIMARY KEY CLUSTERED (CategoryID),
    CONSTRAINT UQ_ItemCategory_CategoryName UNIQUE (CategoryName)
);
GO

-- 4. SteelItem (1 FK -> ItemCategory) — Dual-Unit v2 Catalog (Piece / Kg)
CREATE TABLE dbo.SteelItem (
    ItemID           INT           IDENTITY(1,1) NOT NULL,
    CategoryID       INT                         NOT NULL,
    ItemCode         NVARCHAR(30)                NOT NULL,
    ItemName         NVARCHAR(150)               NOT NULL,
    BillingUnit      NVARCHAR(10)                NOT NULL CONSTRAINT DF_SteelItem_BillingUnit  DEFAULT (N'Piece'),
    NominalSize      NVARCHAR(20)                NULL,
    ScheduleGauge    NVARCHAR(30)                NULL,
    EndType          NVARCHAR(25)                NULL,
    LengthM          DECIMAL(6,2)                NULL,
    StandardWeightKg DECIMAL(10,3)               NULL,
    StockQty         DECIMAL(12,3)               NOT NULL CONSTRAINT DF_SteelItem_StockQty     DEFAULT (0.000),
    ReorderLevel     DECIMAL(12,3)               NOT NULL CONSTRAINT DF_SteelItem_ReorderLevel DEFAULT (0.000),
    IsActive         BIT                         NOT NULL CONSTRAINT DF_SteelItem_IsActive     DEFAULT (1),
    CONSTRAINT PK_SteelItem                  PRIMARY KEY CLUSTERED (ItemID),
    CONSTRAINT UQ_SteelItem_ItemCode         UNIQUE (ItemCode),
    CONSTRAINT CK_SteelItem_BillingUnit      CHECK (BillingUnit IN (N'Piece', N'Kg')),
    CONSTRAINT CK_SteelItem_LengthM          CHECK (LengthM IS NULL OR LengthM > 0),
    CONSTRAINT CK_SteelItem_StandardWeightKg CHECK (StandardWeightKg IS NULL OR StandardWeightKg > 0),
    CONSTRAINT CK_SteelItem_StockQty         CHECK (StockQty >= 0),
    CONSTRAINT CK_SteelItem_ReorderLevel     CHECK (ReorderLevel >= 0),
    CONSTRAINT FK_SteelItem_ItemCategory     FOREIGN KEY (CategoryID)
        REFERENCES dbo.ItemCategory(CategoryID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- 5. PriceList (2 FKs -> SteelItem, UserAccount) — Weekly VAT-Inclusive UnitPrice
CREATE TABLE dbo.PriceList (
    PriceID       INT           IDENTITY(1,1) NOT NULL,
    ItemID        INT                         NOT NULL,
    UnitPrice     DECIMAL(10,2)               NOT NULL,
    EffectiveDate DATE                        NOT NULL,
    ApprovedBy    INT                         NOT NULL,
    CreatedAt     DATETIME2                   NOT NULL CONSTRAINT DF_PriceList_CreatedAt DEFAULT (SYSDATETIME()),
    CONSTRAINT PK_PriceList           PRIMARY KEY CLUSTERED (PriceID),
    CONSTRAINT CK_PriceList_UnitPrice CHECK (UnitPrice > 0),
    CONSTRAINT FK_PriceList_SteelItem FOREIGN KEY (ItemID)
        REFERENCES dbo.SteelItem(ItemID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_PriceList_ApprovedBy FOREIGN KEY (ApprovedBy)
        REFERENCES dbo.UserAccount(UserID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- 6. Customer (0 FKs) — Nullable CreditLimit (V18), Government/VAT-Exempt Flag (V10)
CREATE TABLE dbo.Customer (
    CustomerID     INT           IDENTITY(1,1) NOT NULL,
    CustomerCode   NVARCHAR(20)                NOT NULL,
    CustomerName   NVARCHAR(150)               NOT NULL,
    ContactPerson  NVARCHAR(100)               NULL,
    ContactNumber  NVARCHAR(30)                NULL,
    Email          NVARCHAR(100)               NULL,
    [Address]      NVARCHAR(255)               NULL,
    TIN            NVARCHAR(30)                NULL,
    CreditTermDays INT                         NOT NULL CONSTRAINT DF_Customer_CreditTermDays DEFAULT (0),
    CreditLimit    DECIMAL(14,2)               NULL,
    IsVATExempt    BIT                         NOT NULL CONSTRAINT DF_Customer_IsVATExempt    DEFAULT (0),
    IsActive       BIT                         NOT NULL CONSTRAINT DF_Customer_IsActive       DEFAULT (1),
    CONSTRAINT PK_Customer                PRIMARY KEY CLUSTERED (CustomerID),
    CONSTRAINT UQ_Customer_CustomerCode   UNIQUE (CustomerCode),
    CONSTRAINT CK_Customer_CreditTermDays CHECK (CreditTermDays IN (0, 15, 30, 60)),
    CONSTRAINT CK_Customer_CreditLimit    CHECK (CreditLimit IS NULL OR CreditLimit >= 0)
);
GO

-- 7. CustomerOrder (2 FKs -> Customer, UserAccount)
CREATE TABLE dbo.CustomerOrder (
    OrderID         INT           IDENTITY(1,1) NOT NULL,
    OrderNo         NVARCHAR(20)                NOT NULL,
    CustomerID      INT                         NOT NULL,
    OrderDate       DATE                        NOT NULL,
    FulfillmentType NVARCHAR(10)                NOT NULL,
    [Status]        NVARCHAR(15)                NOT NULL CONSTRAINT DF_CustomerOrder_Status DEFAULT (N'Pending'),
    DeliveryAddress NVARCHAR(255)               NULL,
    SalesmanName    NVARCHAR(100)               NULL,
    CreatedBy       INT                         NOT NULL,
    ConfirmedAt     DATETIME2                   NULL,
    CONSTRAINT PK_CustomerOrder                 PRIMARY KEY CLUSTERED (OrderID),
    CONSTRAINT UQ_CustomerOrder_OrderNo         UNIQUE (OrderNo),
    CONSTRAINT CK_CustomerOrder_FulfillmentType CHECK (FulfillmentType IN (N'Delivery', N'Pickup')),
    CONSTRAINT CK_CustomerOrder_Status          CHECK ([Status] IN (N'Pending', N'Released', N'Verified', N'Confirmed', N'Invoiced', N'Cancelled')),
    CONSTRAINT FK_CustomerOrder_Customer        FOREIGN KEY (CustomerID)
        REFERENCES dbo.Customer(CustomerID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_CustomerOrder_CreatedBy       FOREIGN KEY (CreatedBy)
        REFERENCES dbo.UserAccount(UserID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- 8. OrderItem (4 FKs -> CustomerOrder, SteelItem, PriceList, UserAccount)
CREATE TABLE dbo.OrderItem (
    OrderItemID     INT           IDENTITY(1,1) NOT NULL,
    OrderID         INT                         NOT NULL,
    ItemID          INT                         NOT NULL,
    OrderedQty      DECIMAL(12,3)               NOT NULL,
    DiscountPct     DECIMAL(5,2)                NOT NULL CONSTRAINT DF_OrderItem_DiscountPct DEFAULT (0.00),
    PriceID         INT                         NOT NULL,
    PriceSelectedBy INT                         NULL,
    CONSTRAINT PK_OrderItem                 PRIMARY KEY CLUSTERED (OrderItemID),
    CONSTRAINT CK_OrderItem_OrderedQty      CHECK (OrderedQty > 0),
    CONSTRAINT CK_OrderItem_DiscountPct     CHECK (DiscountPct >= 0 AND DiscountPct <= 100),
    CONSTRAINT FK_OrderItem_CustomerOrder   FOREIGN KEY (OrderID)
        REFERENCES dbo.CustomerOrder(OrderID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_OrderItem_SteelItem       FOREIGN KEY (ItemID)
        REFERENCES dbo.SteelItem(ItemID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_OrderItem_PriceList       FOREIGN KEY (PriceID)
        REFERENCES dbo.PriceList(PriceID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_OrderItem_PriceSelectedBy FOREIGN KEY (PriceSelectedBy)
        REFERENCES dbo.UserAccount(UserID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- 9. StockBatch (1 FK -> SteelItem)
-- QuantityKg / RemainingKg retain v2 ERD column names and store quantities in SteelItem.BillingUnit (Piece or Kg).
CREATE TABLE dbo.StockBatch (
    BatchID      INT           IDENTITY(1,1) NOT NULL,
    ItemID       INT                         NOT NULL,
    BatchNo      NVARCHAR(30)                NOT NULL,
    SourceType   NVARCHAR(10)                NOT NULL,
    QuantityKg   DECIMAL(12,3)               NOT NULL,
    RemainingKg  DECIMAL(12,3)               NOT NULL,
    DateRecorded DATETIME2                   NOT NULL CONSTRAINT DF_StockBatch_DateRecorded DEFAULT (SYSDATETIME()),
    CONSTRAINT PK_StockBatch                PRIMARY KEY CLUSTERED (BatchID),
    CONSTRAINT UQ_StockBatch_BatchNo        UNIQUE (BatchNo),
    CONSTRAINT CK_StockBatch_SourceType     CHECK (SourceType IN (N'Received', N'Produced')),
    CONSTRAINT CK_StockBatch_QuantityKg     CHECK (QuantityKg > 0),
    CONSTRAINT CK_StockBatch_RemainingKg    CHECK (RemainingKg >= 0),
    CONSTRAINT CK_StockBatch_RemainingLeQty CHECK (RemainingKg <= QuantityKg),
    CONSTRAINT FK_StockBatch_SteelItem      FOREIGN KEY (ItemID)
        REFERENCES dbo.SteelItem(ItemID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- 10. InventoryMovement (3 FKs -> SteelItem, StockBatch, UserAccount)
-- QuantityKg stores movement deltas in SteelItem.BillingUnit (Piece or Kg).
-- Sign convention:
--   Receive / Produce : QuantityKg > 0
--   Release / Sale    : QuantityKg < 0
--   Adjust            : QuantityKg <> 0 AND non-empty Reason required
CREATE TABLE dbo.InventoryMovement (
    MovementID   INT           IDENTITY(1,1) NOT NULL,
    ItemID       INT                         NOT NULL,
    BatchID      INT                         NULL,
    MovementType NVARCHAR(12)                NOT NULL,
    QuantityKg   DECIMAL(12,3)               NOT NULL,
    Reason       NVARCHAR(255)               NULL,
    ReferenceNo  NVARCHAR(30)                NULL,
    MovedBy      INT                         NOT NULL,
    MovedAt      DATETIME2                   NOT NULL CONSTRAINT DF_InventoryMovement_MovedAt DEFAULT (SYSDATETIME()),
    CONSTRAINT PK_InventoryMovement                PRIMARY KEY CLUSTERED (MovementID),
    CONSTRAINT CK_InventoryMovement_MovementType   CHECK (MovementType IN (N'Receive', N'Produce', N'Release', N'Sale', N'Adjust')),
    CONSTRAINT CK_InventoryMovement_QuantityKg     CHECK (QuantityKg <> 0),
    CONSTRAINT CK_InventoryMovement_SignConvention CHECK (
        (MovementType IN (N'Receive', N'Produce') AND QuantityKg > 0)
        OR (MovementType IN (N'Release', N'Sale') AND QuantityKg < 0)
        OR (MovementType = N'Adjust' AND QuantityKg <> 0)
    ),
    CONSTRAINT CK_InventoryMovement_AdjustReason   CHECK (
        MovementType <> N'Adjust'
        OR (Reason IS NOT NULL AND LEN(LTRIM(RTRIM(Reason))) > 0)
    ),
    CONSTRAINT FK_InventoryMovement_SteelItem      FOREIGN KEY (ItemID)
        REFERENCES dbo.SteelItem(ItemID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_InventoryMovement_StockBatch     FOREIGN KEY (BatchID)
        REFERENCES dbo.StockBatch(BatchID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_InventoryMovement_MovedBy        FOREIGN KEY (MovedBy)
        REFERENCES dbo.UserAccount(UserID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- 11. WarehouseRelease (2 FKs -> CustomerOrder, UserAccount)
-- Multiple WarehouseReleases (DRs) per CustomerOrder are supported for partial deliveries (V15).
CREATE TABLE dbo.WarehouseRelease (
    ReleaseID         INT          IDENTITY(1,1) NOT NULL,
    OrderID           INT                        NOT NULL,
    ReleaseDate       DATETIME2                  NOT NULL CONSTRAINT DF_WarehouseRelease_ReleaseDate DEFAULT (SYSDATETIME()),
    DeliveryReceiptNo NVARCHAR(20)               NULL,
    ReleasedBy        INT                        NOT NULL,
    CONSTRAINT PK_WarehouseRelease               PRIMARY KEY CLUSTERED (ReleaseID),
    CONSTRAINT FK_WarehouseRelease_CustomerOrder FOREIGN KEY (OrderID)
        REFERENCES dbo.CustomerOrder(OrderID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_WarehouseRelease_ReleasedBy    FOREIGN KEY (ReleasedBy)
        REFERENCES dbo.UserAccount(UserID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- 12. ReleaseItem (3 FKs -> WarehouseRelease, OrderItem, StockBatch)
-- ReportedKg / DeliveryReceiptKg / VerifiedKg retain v2 ERD column names and store quantities in SteelItem.BillingUnit (Piece or Kg).
CREATE TABLE dbo.ReleaseItem (
    ReleaseItemID     INT           IDENTITY(1,1) NOT NULL,
    ReleaseID         INT                         NOT NULL,
    OrderItemID       INT                         NOT NULL,
    BatchID           INT                         NULL,
    ReportedKg        DECIMAL(12,3)               NOT NULL,
    DeliveryReceiptKg DECIMAL(12,3)               NULL,
    VerifiedKg        DECIMAL(12,3)               NULL,
    IsFlagged         BIT                         NOT NULL CONSTRAINT DF_ReleaseItem_IsFlagged DEFAULT (0),
    CONSTRAINT PK_ReleaseItem                    PRIMARY KEY CLUSTERED (ReleaseItemID),
    CONSTRAINT CK_ReleaseItem_ReportedKg         CHECK (ReportedKg > 0),
    CONSTRAINT CK_ReleaseItem_DeliveryReceiptKg  CHECK (DeliveryReceiptKg IS NULL OR DeliveryReceiptKg > 0),
    CONSTRAINT CK_ReleaseItem_VerifiedKg         CHECK (VerifiedKg IS NULL OR VerifiedKg > 0),
    CONSTRAINT FK_ReleaseItem_WarehouseRelease   FOREIGN KEY (ReleaseID)
        REFERENCES dbo.WarehouseRelease(ReleaseID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_ReleaseItem_OrderItem          FOREIGN KEY (OrderItemID)
        REFERENCES dbo.OrderItem(OrderItemID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_ReleaseItem_StockBatch         FOREIGN KEY (BatchID)
        REFERENCES dbo.StockBatch(BatchID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- 13. Notification (3 FKs -> Role, SteelItem, WarehouseRelease)
CREATE TABLE dbo.[Notification] (
    NotificationID   INT           IDENTITY(1,1) NOT NULL,
    RoleID           INT                         NOT NULL,
    NotificationType NVARCHAR(20)                NOT NULL,
    ItemID           INT                         NULL,
    ReleaseID        INT                         NULL,
    [Message]        NVARCHAR(255)               NOT NULL,
    IsRead           BIT                         NOT NULL CONSTRAINT DF_Notification_IsRead    DEFAULT (0),
    CreatedAt        DATETIME2                   NOT NULL CONSTRAINT DF_Notification_CreatedAt DEFAULT (SYSDATETIME()),
    CONSTRAINT PK_Notification                  PRIMARY KEY CLUSTERED (NotificationID),
    CONSTRAINT CK_Notification_Type             CHECK (NotificationType IN (N'LowStock', N'WeightMismatch', N'OverdueInvoice')),
    CONSTRAINT FK_Notification_Role             FOREIGN KEY (RoleID)
        REFERENCES dbo.[Role](RoleID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_Notification_SteelItem        FOREIGN KEY (ItemID)
        REFERENCES dbo.SteelItem(ItemID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_Notification_WarehouseRelease FOREIGN KEY (ReleaseID)
        REFERENCES dbo.WarehouseRelease(ReleaseID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- 14. AuditLog (1 FK -> UserAccount) — Immutable via trg_AuditLog_PreventModify
CREATE TABLE dbo.AuditLog (
    AuditID    BIGINT        IDENTITY(1,1) NOT NULL,
    UserID     INT                         NOT NULL,
    TableName  NVARCHAR(50)                NOT NULL,
    RecordID   INT                         NOT NULL,
    ActionType NVARCHAR(10)                NOT NULL,
    OldValue   NVARCHAR(MAX)               NULL,
    NewValue   NVARCHAR(MAX)               NULL,
    ChangedAt  DATETIME2                   NOT NULL CONSTRAINT DF_AuditLog_ChangedAt DEFAULT (SYSDATETIME()),
    CONSTRAINT PK_AuditLog             PRIMARY KEY CLUSTERED (AuditID),
    CONSTRAINT CK_AuditLog_ActionType  CHECK (ActionType IN (N'Insert', N'Update', N'Delete')),
    CONSTRAINT FK_AuditLog_UserAccount FOREIGN KEY (UserID)
        REFERENCES dbo.UserAccount(UserID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- 15. Sale (2 FKs -> Customer, UserAccount)
-- 12% VAT-Inclusive Math (V8): Gross = SUM(SaleItem.LineTotal).
--   VATRate = 12.00 -> Subtotal (VatableSales) = ROUND(Gross / 1.12, 2), VATAmount = Gross - Subtotal, TotalAmount = Gross.
--   VATRate =  0.00 -> Subtotal = Gross, VATAmount = 0.00, TotalAmount = Gross.
CREATE TABLE dbo.Sale (
    SaleID             INT           IDENTITY(1,1) NOT NULL,
    ReceiptNo          NVARCHAR(20)                NOT NULL,
    CustomerID         INT                         NULL,
    WalkInCustomerName NVARCHAR(150)               NULL,
    SalesmanName       NVARCHAR(100)               NULL,
    SaleDate           DATETIME2                   NOT NULL CONSTRAINT DF_Sale_SaleDate       DEFAULT (SYSDATETIME()),
    PaymentMethod    NVARCHAR(25)                NOT NULL,
    PaymentReference NVARCHAR(50)                NULL,
    Subtotal         DECIMAL(14,2)               NOT NULL,
    VATRate          DECIMAL(5,2)                NOT NULL CONSTRAINT DF_Sale_VATRate        DEFAULT (12.00),
    VATAmount        DECIMAL(14,2)               NOT NULL CONSTRAINT DF_Sale_VATAmount      DEFAULT (0.00),
    TotalAmount      DECIMAL(14,2)               NOT NULL,
    WithholdingTax   DECIMAL(14,2)               NOT NULL CONSTRAINT DF_Sale_WithholdingTax DEFAULT (0.00),
    AmountTendered   DECIMAL(14,2)               NULL,
    ChangeAmount     DECIMAL(14,2)               NULL,
    ProcessedBy      INT                         NOT NULL,
    CONSTRAINT PK_Sale                PRIMARY KEY CLUSTERED (SaleID),
    CONSTRAINT UQ_Sale_ReceiptNo      UNIQUE (ReceiptNo),
    CONSTRAINT CK_Sale_PaymentMethod  CHECK (PaymentMethod IN (N'Cash', N'Dated Check', N'PDC', N'Bank Transfer', N'GCash/Maya', N'Credit', N'Other')),
    CONSTRAINT CK_Sale_Subtotal       CHECK (Subtotal >= 0),
    CONSTRAINT CK_Sale_VATRate        CHECK (VATRate IN (0.00, 12.00)),
    CONSTRAINT CK_Sale_VATAmount      CHECK (VATAmount >= 0),
    CONSTRAINT CK_Sale_TotalAmount    CHECK (TotalAmount >= 0),
    CONSTRAINT CK_Sale_WithholdingTax CHECK (WithholdingTax >= 0),
    CONSTRAINT CK_Sale_AmountTendered CHECK (AmountTendered IS NULL OR AmountTendered >= 0),
    CONSTRAINT CK_Sale_ChangeAmount   CHECK (ChangeAmount IS NULL OR ChangeAmount >= 0),
    CONSTRAINT FK_Sale_Customer       FOREIGN KEY (CustomerID)
        REFERENCES dbo.Customer(CustomerID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_Sale_ProcessedBy    FOREIGN KEY (ProcessedBy)
        REFERENCES dbo.UserAccount(UserID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- 16. SaleItem (4 FKs -> Sale, SteelItem, StockBatch, PriceList)
-- WeightKg stores sold quantity in SteelItem.BillingUnit (Piece or Kg); UnitPrice is VAT-inclusive.
CREATE TABLE dbo.SaleItem (
    SaleItemID INT           IDENTITY(1,1) NOT NULL,
    SaleID     INT                         NOT NULL,
    ItemID     INT                         NOT NULL,
    BatchID    INT                         NULL,
    PriceID    INT                         NOT NULL,
    WeightKg   DECIMAL(12,3)               NOT NULL,
    UnitPrice  DECIMAL(10,2)               NOT NULL,
    LineTotal  DECIMAL(14,2)               NOT NULL,
    CONSTRAINT PK_SaleItem           PRIMARY KEY CLUSTERED (SaleItemID),
    CONSTRAINT CK_SaleItem_WeightKg  CHECK (WeightKg > 0),
    CONSTRAINT CK_SaleItem_UnitPrice CHECK (UnitPrice > 0),
    CONSTRAINT CK_SaleItem_LineTotal CHECK (LineTotal >= 0),
    CONSTRAINT FK_SaleItem_Sale      FOREIGN KEY (SaleID)
        REFERENCES dbo.Sale(SaleID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_SaleItem_SteelItem FOREIGN KEY (ItemID)
        REFERENCES dbo.SteelItem(ItemID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_SaleItem_StockBatch FOREIGN KEY (BatchID)
        REFERENCES dbo.StockBatch(BatchID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_SaleItem_PriceList FOREIGN KEY (PriceID)
        REFERENCES dbo.PriceList(PriceID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- 17. Invoice (5 FKs -> Customer, CustomerOrder, WarehouseRelease [47th FK!], Sale, UserAccount)
-- CRITICAL: NO Status column — PaymentStatus is dynamically computed by vw_InvoiceBalance.
-- CRITICAL: Partial Delivery Billing (V15) — 1 Order supports multiple DR Sales Invoices via ReleaseID (UX_Invoice_ReleaseID).
-- CRITICAL: SourceXOR ensures (OrderID + ReleaseID) XOR SaleID.
-- CRITICAL: DueDate = DATEADD(DAY, CreditTermDays, COALESCE(DRDate, InvoiceDate)) per V16.
-- CRITICAL: 12% VAT-Inclusive Math (V8) + 1% EWT Goods on Invoice (V11).
-- CRITICAL: Immutable once issued via trg_Invoice_PreventUpdate.
CREATE TABLE dbo.Invoice (
    InvoiceID       INT           IDENTITY(1,1) NOT NULL,
    InvoiceNo       NVARCHAR(20)                NOT NULL,
    CustomerID      INT                         NOT NULL,
    OrderID         INT                         NULL,
    ReleaseID       INT                         NULL,
    SaleID          INT                         NULL,
    DRDate          DATE                        NULL,
    InvoiceDate     DATE                        NOT NULL,
    DueDate         DATE                        NOT NULL,
    DeliveryAddress NVARCHAR(255)               NULL,
    SalesmanName    NVARCHAR(100)               NULL,
    Subtotal        DECIMAL(14,2)               NOT NULL,
    ChargesTotal   DECIMAL(14,2)               NOT NULL CONSTRAINT DF_Invoice_ChargesTotal   DEFAULT (0.00),
    VATRate        DECIMAL(5,2)                NOT NULL CONSTRAINT DF_Invoice_VATRate        DEFAULT (12.00),
    VATAmount      DECIMAL(14,2)               NOT NULL CONSTRAINT DF_Invoice_VATAmount      DEFAULT (0.00),
    TotalAmount    DECIMAL(14,2)               NOT NULL,
    WithholdingTax DECIMAL(14,2)               NOT NULL CONSTRAINT DF_Invoice_WithholdingTax DEFAULT (0.00),
    IssuedBy       INT                         NOT NULL,
    CONSTRAINT PK_Invoice                  PRIMARY KEY CLUSTERED (InvoiceID),
    CONSTRAINT UQ_Invoice_InvoiceNo        UNIQUE (InvoiceNo),
    CONSTRAINT CK_Invoice_SourceXOR        CHECK (
        (OrderID IS NOT NULL AND ReleaseID IS NOT NULL AND SaleID IS NULL)
        OR (OrderID IS NULL AND ReleaseID IS NULL AND SaleID IS NOT NULL)
    ),
    CONSTRAINT CK_Invoice_DueDate          CHECK (DueDate >= COALESCE(DRDate, InvoiceDate)),
    CONSTRAINT CK_Invoice_Subtotal         CHECK (Subtotal >= 0),
    CONSTRAINT CK_Invoice_ChargesTotal     CHECK (ChargesTotal >= 0),
    CONSTRAINT CK_Invoice_VATRate          CHECK (VATRate IN (0.00, 12.00)),
    CONSTRAINT CK_Invoice_VATAmount        CHECK (VATAmount >= 0),
    CONSTRAINT CK_Invoice_TotalAmount      CHECK (TotalAmount >= 0),
    CONSTRAINT CK_Invoice_WithholdingTax   CHECK (WithholdingTax >= 0),
    CONSTRAINT FK_Invoice_Customer         FOREIGN KEY (CustomerID)
        REFERENCES dbo.Customer(CustomerID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_Invoice_CustomerOrder    FOREIGN KEY (OrderID)
        REFERENCES dbo.CustomerOrder(OrderID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_Invoice_WarehouseRelease FOREIGN KEY (ReleaseID)
        REFERENCES dbo.WarehouseRelease(ReleaseID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_Invoice_Sale             FOREIGN KEY (SaleID)
        REFERENCES dbo.Sale(SaleID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_Invoice_IssuedBy         FOREIGN KEY (IssuedBy)
        REFERENCES dbo.UserAccount(UserID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- Enforce 1 Sales Invoice per Delivery Receipt (WarehouseRelease) and 1 per Credit POS Sale
-- (OrderID is intentionally NON-unique so 1 CustomerOrder supports multiple partial-delivery DR invoices per V15!)
CREATE UNIQUE NONCLUSTERED INDEX UX_Invoice_ReleaseID
    ON dbo.Invoice (ReleaseID)
    WHERE ReleaseID IS NOT NULL;
GO

CREATE UNIQUE NONCLUSTERED INDEX UX_Invoice_SaleID
    ON dbo.Invoice (SaleID)
    WHERE SaleID IS NOT NULL;
GO

-- 18. InvoiceLine (4 FKs -> Invoice, SteelItem, ReleaseItem, PriceList)
-- UnitPrice is the net unit price after OrderItem.DiscountPct. Immutable via trg_InvoiceLine_PreventUpdate.
CREATE TABLE dbo.InvoiceLine (
    InvoiceLineID INT           IDENTITY(1,1) NOT NULL,
    InvoiceID     INT                         NOT NULL,
    ItemID        INT                         NOT NULL,
    ReleaseItemID INT                         NULL,
    PriceID       INT                         NOT NULL,
    Quantity      DECIMAL(12,3)               NOT NULL,
    UnitPrice     DECIMAL(10,2)               NOT NULL,
    LineTotal     DECIMAL(14,2)               NOT NULL,
    CONSTRAINT PK_InvoiceLine             PRIMARY KEY CLUSTERED (InvoiceLineID),
    CONSTRAINT CK_InvoiceLine_Quantity    CHECK (Quantity > 0),
    CONSTRAINT CK_InvoiceLine_UnitPrice   CHECK (UnitPrice > 0),
    CONSTRAINT CK_InvoiceLine_LineTotal   CHECK (LineTotal >= 0),
    CONSTRAINT FK_InvoiceLine_Invoice     FOREIGN KEY (InvoiceID)
        REFERENCES dbo.Invoice(InvoiceID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_InvoiceLine_SteelItem   FOREIGN KEY (ItemID)
        REFERENCES dbo.SteelItem(ItemID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_InvoiceLine_ReleaseItem FOREIGN KEY (ReleaseItemID)
        REFERENCES dbo.ReleaseItem(ReleaseItemID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_InvoiceLine_PriceList   FOREIGN KEY (PriceID)
        REFERENCES dbo.PriceList(PriceID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- 19. InvoiceCharge (1 FK -> Invoice) — Optional additional charges (V9)
CREATE TABLE dbo.InvoiceCharge (
    ChargeID      INT           IDENTITY(1,1) NOT NULL,
    InvoiceID     INT                         NOT NULL,
    ChargeType    NVARCHAR(15)                NOT NULL,
    [Description] NVARCHAR(150)               NULL,
    Amount        DECIMAL(14,2)               NOT NULL,
    CONSTRAINT PK_InvoiceCharge            PRIMARY KEY CLUSTERED (ChargeID),
    CONSTRAINT CK_InvoiceCharge_ChargeType CHECK (ChargeType IN (N'Delivery', N'Handling', N'Service', N'Other')),
    CONSTRAINT CK_InvoiceCharge_Amount     CHECK (Amount > 0),
    CONSTRAINT FK_InvoiceCharge_Invoice    FOREIGN KEY (InvoiceID)
        REFERENCES dbo.Invoice(InvoiceID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- 20. Payment (2 FKs -> Invoice, UserAccount) — 6 Client-Validated Payment Methods (V17, S4)
CREATE TABLE dbo.Payment (
    PaymentID      INT           IDENTITY(1,1) NOT NULL,
    InvoiceID      INT                         NOT NULL,
    PaymentDate    DATE                        NOT NULL,
    AmountReceived DECIMAL(14,2)               NOT NULL,
    WithholdingTax DECIMAL(14,2)               NOT NULL CONSTRAINT DF_Payment_WithholdingTax DEFAULT (0.00),
    PaymentMethod  NVARCHAR(25)                NOT NULL,
    ReferenceNo    NVARCHAR(50)                NULL,
    RecordedBy     INT                         NOT NULL,
    CONSTRAINT PK_Payment                PRIMARY KEY CLUSTERED (PaymentID),
    CONSTRAINT CK_Payment_AmountReceived CHECK (AmountReceived >= 0),
    CONSTRAINT CK_Payment_WithholdingTax CHECK (WithholdingTax >= 0),
    CONSTRAINT CK_Payment_TotalPositive  CHECK (AmountReceived + WithholdingTax > 0),
    CONSTRAINT CK_Payment_PaymentMethod  CHECK (PaymentMethod IN (N'Cash', N'Dated Check', N'PDC', N'Bank Transfer', N'GCash/Maya', N'Other')),
    CONSTRAINT FK_Payment_Invoice        FOREIGN KEY (InvoiceID)
        REFERENCES dbo.Invoice(InvoiceID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_Payment_RecordedBy     FOREIGN KEY (RecordedBy)
        REFERENCES dbo.UserAccount(UserID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- 21. BillingDispute (2 FKs -> Invoice, UserAccount)
CREATE TABLE dbo.BillingDispute (
    DisputeID     INT           IDENTITY(1,1) NOT NULL,
    InvoiceID     INT                         NOT NULL,
    DisputeType   NVARCHAR(10)                NOT NULL,
    [Description] NVARCHAR(500)               NOT NULL,
    [Status]      NVARCHAR(10)                NOT NULL CONSTRAINT DF_BillingDispute_Status DEFAULT (N'Open'),
    DateFiled     DATE                        NOT NULL,
    DateResolved  DATE                        NULL,
    RecordedBy    INT                         NOT NULL,
    CONSTRAINT PK_BillingDispute              PRIMARY KEY CLUSTERED (DisputeID),
    CONSTRAINT CK_BillingDispute_DisputeType  CHECK (DisputeType IN (N'Quantity', N'Price')),
    CONSTRAINT CK_BillingDispute_Status       CHECK ([Status] IN (N'Open', N'Resolved')),
    CONSTRAINT CK_BillingDispute_DateResolved CHECK (DateResolved IS NULL OR DateResolved >= DateFiled),
    CONSTRAINT FK_BillingDispute_Invoice      FOREIGN KEY (InvoiceID)
        REFERENCES dbo.Invoice(InvoiceID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_BillingDispute_RecordedBy   FOREIGN KEY (RecordedBy)
        REFERENCES dbo.UserAccount(UserID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- 22. AdjustmentMemo (3 FKs -> Invoice, BillingDispute, UserAccount)
-- Per V14, Credit/Debit Memos are approved and issued by Accounting Staff / Admin Management.
CREATE TABLE dbo.AdjustmentMemo (
    MemoID    INT           IDENTITY(1,1) NOT NULL,
    MemoNo    NVARCHAR(20)                NOT NULL,
    InvoiceID INT                         NOT NULL,
    DisputeID INT                         NULL,
    MemoType  NVARCHAR(6)                 NOT NULL,
    Amount    DECIMAL(14,2)               NOT NULL,
    Reason    NVARCHAR(255)               NOT NULL,
    IssueDate DATE                        NOT NULL,
    IssuedBy  INT                         NOT NULL,
    CONSTRAINT PK_AdjustmentMemo                PRIMARY KEY CLUSTERED (MemoID),
    CONSTRAINT UQ_AdjustmentMemo_MemoNo         UNIQUE (MemoNo),
    CONSTRAINT CK_AdjustmentMemo_MemoType       CHECK (MemoType IN (N'Credit', N'Debit')),
    CONSTRAINT CK_AdjustmentMemo_Amount         CHECK (Amount > 0),
    CONSTRAINT FK_AdjustmentMemo_Invoice        FOREIGN KEY (InvoiceID)
        REFERENCES dbo.Invoice(InvoiceID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_AdjustmentMemo_BillingDispute FOREIGN KEY (DisputeID)
        REFERENCES dbo.BillingDispute(DisputeID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_AdjustmentMemo_IssuedBy       FOREIGN KEY (IssuedBy)
        REFERENCES dbo.UserAccount(UserID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- 23. AIQueryLog (1 FK -> UserAccount)
CREATE TABLE dbo.AIQueryLog (
    QueryID        INT           IDENTITY(1,1) NOT NULL,
    UserID         INT                         NOT NULL,
    QuestionText   NVARCHAR(500)               NOT NULL,
    GeneratedSQL   NVARCHAR(MAX)               NULL,
    WasExecuted    BIT                         NOT NULL CONSTRAINT DF_AIQueryLog_WasExecuted DEFAULT (0),
    ResultRowCount INT                         NULL,
    AskedAt        DATETIME2                   NOT NULL CONSTRAINT DF_AIQueryLog_AskedAt     DEFAULT (SYSDATETIME()),
    CONSTRAINT PK_AIQueryLog                PRIMARY KEY CLUSTERED (QueryID),
    CONSTRAINT CK_AIQueryLog_ResultRowCount CHECK (ResultRowCount IS NULL OR ResultRowCount >= 0),
    CONSTRAINT FK_AIQueryLog_UserAccount    FOREIGN KEY (UserID)
        REFERENCES dbo.UserAccount(UserID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- ============================================================================
-- SECTION 2B: PERFORMANCE INDEXES (23 Custom Nonclustered Indexes incl. 2 UX)
-- ============================================================================
CREATE NONCLUSTERED INDEX IX_UserAccount_RoleID
    ON dbo.UserAccount (RoleID) INCLUDE (FullName, Username, IsActive);

CREATE NONCLUSTERED INDEX IX_SteelItem_CategoryID_Active
    ON dbo.SteelItem (CategoryID, IsActive) INCLUDE (ItemCode, ItemName, BillingUnit, StockQty, ReorderLevel);

CREATE NONCLUSTERED INDEX IX_PriceList_ItemID_EffectiveDate
    ON dbo.PriceList (ItemID, EffectiveDate DESC, CreatedAt DESC, PriceID DESC) INCLUDE (UnitPrice, ApprovedBy);

CREATE NONCLUSTERED INDEX IX_CustomerOrder_Customer_Status_Date
    ON dbo.CustomerOrder (CustomerID, [Status], OrderDate DESC) INCLUDE (OrderNo, FulfillmentType);

CREATE NONCLUSTERED INDEX IX_OrderItem_OrderID
    ON dbo.OrderItem (OrderID) INCLUDE (ItemID, OrderedQty, DiscountPct, PriceID);

CREATE NONCLUSTERED INDEX IX_StockBatch_FIFO_Active
    ON dbo.StockBatch (ItemID, DateRecorded ASC, BatchID ASC)
    INCLUDE (BatchNo, RemainingKg, QuantityKg)
    WHERE RemainingKg > 0;

CREATE NONCLUSTERED INDEX IX_InventoryMovement_ItemID_MovedAt
    ON dbo.InventoryMovement (ItemID, MovedAt DESC) INCLUDE (BatchID, MovementType, QuantityKg, ReferenceNo);

CREATE NONCLUSTERED INDEX IX_WarehouseRelease_OrderID
    ON dbo.WarehouseRelease (OrderID) INCLUDE (ReleaseDate, DeliveryReceiptNo, ReleasedBy);

CREATE NONCLUSTERED INDEX IX_ReleaseItem_ReleaseID
    ON dbo.ReleaseItem (ReleaseID) INCLUDE (OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged);

CREATE NONCLUSTERED INDEX IX_Notification_RoleID_Unread
    ON dbo.[Notification] (RoleID, IsRead, CreatedAt DESC) INCLUDE (NotificationType, ItemID, ReleaseID, [Message]);

CREATE NONCLUSTERED INDEX IX_AuditLog_Table_Record_ChangedAt
    ON dbo.AuditLog (TableName, RecordID, ChangedAt DESC) INCLUDE (UserID, ActionType);

CREATE NONCLUSTERED INDEX IX_Sale_CustomerID_SaleDate
    ON dbo.Sale (CustomerID, SaleDate DESC) INCLUDE (ReceiptNo, PaymentMethod, TotalAmount, WithholdingTax);

CREATE NONCLUSTERED INDEX IX_SaleItem_SaleID
    ON dbo.SaleItem (SaleID) INCLUDE (ItemID, BatchID, WeightKg, UnitPrice, LineTotal);

CREATE NONCLUSTERED INDEX IX_Invoice_Customer_Dates
    ON dbo.Invoice (CustomerID, InvoiceDate DESC, DueDate) INCLUDE (InvoiceNo, ReleaseID, DRDate, TotalAmount, WithholdingTax);

CREATE NONCLUSTERED INDEX IX_Invoice_OrderID
    ON dbo.Invoice (OrderID)
    INCLUDE (ReleaseID, InvoiceNo, DRDate, InvoiceDate, TotalAmount)
    WHERE OrderID IS NOT NULL;

CREATE NONCLUSTERED INDEX IX_InvoiceLine_InvoiceID
    ON dbo.InvoiceLine (InvoiceID) INCLUDE (ItemID, ReleaseItemID, Quantity, UnitPrice, LineTotal);

CREATE NONCLUSTERED INDEX IX_InvoiceCharge_InvoiceID
    ON dbo.InvoiceCharge (InvoiceID) INCLUDE (ChargeType, Amount);

CREATE NONCLUSTERED INDEX IX_Payment_InvoiceID_PaymentDate
    ON dbo.Payment (InvoiceID, PaymentDate DESC) INCLUDE (AmountReceived, WithholdingTax, PaymentMethod);

CREATE NONCLUSTERED INDEX IX_BillingDispute_InvoiceID_Status
    ON dbo.BillingDispute (InvoiceID, [Status]) INCLUDE (DisputeType, DateFiled, DateResolved);

CREATE NONCLUSTERED INDEX IX_AdjustmentMemo_InvoiceID_Type
    ON dbo.AdjustmentMemo (InvoiceID, MemoType) INCLUDE (MemoNo, Amount, IssueDate);

CREATE NONCLUSTERED INDEX IX_AIQueryLog_UserID_AskedAt
    ON dbo.AIQueryLog (UserID, AskedAt DESC) INCLUDE (WasExecuted, ResultRowCount);
GO

-- ============================================================================
-- SECTION 3: TRIGGERS (Each in Its Own GO Batch)
-- ============================================================================

-- 3.1 Prevent UPDATE / DELETE on dbo.Invoice (Immutable Financial Record)
CREATE TRIGGER dbo.trg_Invoice_PreventUpdate
ON dbo.Invoice
INSTEAD OF UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted) AND NOT EXISTS (SELECT 1 FROM deleted)
        RETURN;

    ;THROW 50010, N'Invoices are immutable once issued and cannot be updated or deleted. Issue a Credit or Debit Memo in dbo.AdjustmentMemo instead.', 1;
END
GO

-- 3.2 Prevent UPDATE / DELETE on dbo.InvoiceLine (Immutable Line Items)
CREATE TRIGGER dbo.trg_InvoiceLine_PreventUpdate
ON dbo.InvoiceLine
INSTEAD OF UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted) AND NOT EXISTS (SELECT 1 FROM deleted)
        RETURN;

    ;THROW 50011, N'Invoice lines are immutable once issued and cannot be updated or deleted. Issue a Credit or Debit Memo in dbo.AdjustmentMemo instead.', 1;
END
GO

-- 3.3 Prevent UPDATE / DELETE on dbo.AuditLog (Immutable Compliance Trail)
CREATE TRIGGER dbo.trg_AuditLog_PreventModify
ON dbo.AuditLog
INSTEAD OF UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted) AND NOT EXISTS (SELECT 1 FROM deleted)
        RETURN;

    ;THROW 50012, N'AuditLog records are immutable and cannot be updated or deleted.', 1;
END
GO

-- 3.4 Set-Based Dual-Unit Stock Reconciliation & LowStock Alert Trigger on dbo.InventoryMovement
CREATE TRIGGER dbo.trg_InventoryMovement_UpdateStock
ON dbo.InventoryMovement
AFTER INSERT
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted)
        RETURN;

    -- Validate no item drops below 0 in its BillingUnit (100% set-based for multi-row inserts)
    DECLARE @NegItemCode   NVARCHAR(30);
    DECLARE @NegUnitSuffix NVARCHAR(10);
    DECLARE @ProjectedQty  DECIMAL(12,3);

    ;WITH MovementDeltas AS (
        SELECT
            i.ItemID,
            SUM(i.QuantityKg) AS DeltaQty
        FROM inserted AS i
        GROUP BY i.ItemID
    )
    SELECT TOP (1)
        @NegItemCode   = s.ItemCode,
        @NegUnitSuffix = CASE WHEN s.BillingUnit = N'Piece' THEN N' pcs' ELSE N' kg' END,
        @ProjectedQty  = s.StockQty + d.DeltaQty
    FROM dbo.SteelItem AS s
    INNER JOIN MovementDeltas AS d ON d.ItemID = s.ItemID
    WHERE (s.StockQty + d.DeltaQty) < 0;

    IF @NegItemCode IS NOT NULL
    BEGIN
        DECLARE @NegErr NVARCHAR(300) = CONCAT(
            N'Inventory movement rejected: steel item ', @NegItemCode,
            N' would drop to negative stock (', CONVERT(NVARCHAR(30), @ProjectedQty), @NegUnitSuffix, N').'
        );
        ROLLBACK TRANSACTION;
        ;THROW 50020, @NegErr, 1;
    END

    -- Apply net quantity delta per affected SteelItem (in its BillingUnit: Piece or Kg)
    ;WITH MovementDeltas AS (
        SELECT
            i.ItemID,
            SUM(i.QuantityKg) AS DeltaQty
        FROM inserted AS i
        GROUP BY i.ItemID
    )
    UPDATE s
    SET s.StockQty = s.StockQty + d.DeltaQty
    FROM dbo.SteelItem AS s
    INNER JOIN MovementDeltas AS d ON d.ItemID = s.ItemID;

    -- Raise non-duplicate unread unit-aware LowStock notifications for Warehouse Staff
    DECLARE @WarehouseRoleID INT;
    SELECT @WarehouseRoleID = r.RoleID
    FROM dbo.[Role] AS r
    WHERE r.RoleName = N'Warehouse Staff';

    IF @WarehouseRoleID IS NOT NULL
    BEGIN
        ;WITH AffectedItems AS (
            SELECT DISTINCT i.ItemID
            FROM inserted AS i
        )
        INSERT INTO dbo.[Notification] (
            RoleID,
            NotificationType,
            ItemID,
            ReleaseID,
            [Message],
            IsRead
        )
        SELECT
            @WarehouseRoleID,
            N'LowStock',
            s.ItemID,
            NULL,
            LEFT(
                CONCAT(
                    N'Low stock alert: ', s.ItemCode, N' (', s.ItemName, N') is at ',
                    CASE
                        WHEN s.BillingUnit = N'Piece' AND s.StockQty = FLOOR(s.StockQty)
                            THEN CONVERT(NVARCHAR(30), CAST(s.StockQty AS BIGINT))
                        ELSE CONVERT(NVARCHAR(30), s.StockQty)
                    END,
                    CASE WHEN s.BillingUnit = N'Piece' THEN N' pcs' ELSE N' kg' END,
                    N' (reorder level: ',
                    CASE
                        WHEN s.BillingUnit = N'Piece' AND s.ReorderLevel = FLOOR(s.ReorderLevel)
                            THEN CONVERT(NVARCHAR(30), CAST(s.ReorderLevel AS BIGINT))
                        ELSE CONVERT(NVARCHAR(30), s.ReorderLevel)
                    END,
                    CASE WHEN s.BillingUnit = N'Piece' THEN N' pcs' ELSE N' kg' END,
                    N').'
                ),
                255
            ),
            0
        FROM dbo.SteelItem AS s
        INNER JOIN AffectedItems AS a ON a.ItemID = s.ItemID
        WHERE s.IsActive = 1
          AND s.StockQty <= s.ReorderLevel
          AND NOT EXISTS (
              SELECT 1
              FROM dbo.[Notification] AS n
              WHERE n.NotificationType = N'LowStock'
                AND n.ItemID = s.ItemID
                AND n.IsRead = 0
          );
    END
END
GO

-- ============================================================================
-- SECTION 4: STORED PROCEDURE — dbo.sp_DeductStockFIFO
-- Works identically for both BillingUnit = 'Piece' and BillingUnit = 'Kg'.
-- ============================================================================
CREATE PROCEDURE dbo.sp_DeductStockFIFO
    @ItemID         INT,
    @QuantityKg     DECIMAL(12,3),
    @MovementType   NVARCHAR(12),
    @ReferenceNo    NVARCHAR(30),
    @MovedBy        INT,
    @PrimaryBatchID INT = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SET @PrimaryBatchID = NULL;

    -- Input validation
    IF @QuantityKg IS NULL OR @QuantityKg <= 0
    BEGIN
        ;THROW 50002, N'QuantityKg must be greater than zero.', 1;
    END

    IF @MovementType NOT IN (N'Release', N'Sale')
    BEGIN
        ;THROW 50003, N'MovementType for FIFO deduction must be Release or Sale.', 1;
    END

    IF NOT EXISTS (SELECT 1 FROM dbo.SteelItem WHERE ItemID = @ItemID)
    BEGIN
        ;THROW 50004, N'Specified ItemID does not exist in dbo.SteelItem.', 1;
    END

    IF NOT EXISTS (SELECT 1 FROM dbo.UserAccount WHERE UserID = @MovedBy)
    BEGIN
        ;THROW 50005, N'Specified MovedBy user does not exist in dbo.UserAccount.', 1;
    END

    DECLARE @TranCount INT          = @@TRANCOUNT;
    DECLARE @SavePoint NVARCHAR(32) = N'SP_DeductStockFIFO';

    DECLARE @ActiveBatches TABLE (
        RowNum      INT           IDENTITY(1,1) NOT NULL PRIMARY KEY,
        BatchID     INT           NOT NULL,
        BatchNo     NVARCHAR(30)  NOT NULL,
        RemainingKg DECIMAL(12,3) NOT NULL
    );

    DECLARE @DeductedBatches TABLE (
        Seq            INT           IDENTITY(1,1) NOT NULL PRIMARY KEY,
        BatchID        INT           NOT NULL,
        BatchNo        NVARCHAR(30)  NOT NULL,
        DeductedKg     DECIMAL(12,3) NOT NULL,
        NewRemainingKg DECIMAL(12,3) NOT NULL
    );

    BEGIN TRY
        IF @TranCount = 0
            BEGIN TRANSACTION;
        ELSE
            SAVE TRANSACTION @SavePoint;

        -- Serialize concurrent FIFO deductions on the target SteelItem
        DECLARE @LockedItemID INT;
        DECLARE @UnitSuffix   NVARCHAR(10);
        SELECT
            @LockedItemID = s.ItemID,
            @UnitSuffix   = CASE WHEN s.BillingUnit = N'Piece' THEN N' pcs' ELSE N' kg' END
        FROM dbo.SteelItem AS s WITH (UPDLOCK, ROWLOCK)
        WHERE s.ItemID = @ItemID;

        -- Lock and capture active FIFO batches in strict oldest-first order
        INSERT INTO @ActiveBatches (BatchID, BatchNo, RemainingKg)
        SELECT
            b.BatchID,
            b.BatchNo,
            b.RemainingKg
        FROM dbo.StockBatch AS b WITH (UPDLOCK, ROWLOCK)
        WHERE b.ItemID = @ItemID
          AND b.RemainingKg > 0
        ORDER BY b.DateRecorded ASC, b.BatchID ASC;

        DECLARE @TotalAvailableKg DECIMAL(12,3);
        SELECT @TotalAvailableKg = ISNULL(SUM(RemainingKg), CAST(0.000 AS DECIMAL(12,3)))
        FROM @ActiveBatches;

        IF @TotalAvailableKg < @QuantityKg
        BEGIN
            DECLARE @InsuffErr NVARCHAR(400) = CONCAT(
                N'Insufficient FIFO batch stock for ItemID ', @ItemID,
                N'. Requested: ', CONVERT(NVARCHAR(30), @QuantityKg), @UnitSuffix,
                N', Available: ', CONVERT(NVARCHAR(30), @TotalAvailableKg), @UnitSuffix, N'.'
            );
            ;THROW 50001, @InsuffErr, 1;
        END

        -- Walk oldest batches until @RemainingToDeduct reaches 0
        DECLARE @RemainingToDeduct DECIMAL(12,3) = @QuantityKg;
        DECLARE @Idx               INT           = 1;
        DECLARE @MaxIdx            INT           = (SELECT COUNT(*) FROM @ActiveBatches);
        DECLARE @BatchID           INT;
        DECLARE @BatchNo           NVARCHAR(30);
        DECLARE @BatchRemaining    DECIMAL(12,3);
        DECLARE @DeductKg          DECIMAL(12,3);
        DECLARE @NewRemainingKg    DECIMAL(12,3);

        WHILE @Idx <= @MaxIdx AND @RemainingToDeduct > 0
        BEGIN
            SELECT
                @BatchID        = BatchID,
                @BatchNo        = BatchNo,
                @BatchRemaining = RemainingKg
            FROM @ActiveBatches
            WHERE RowNum = @Idx;

            SET @DeductKg = CASE
                                WHEN @BatchRemaining >= @RemainingToDeduct THEN @RemainingToDeduct
                                ELSE @BatchRemaining
                            END;
            SET @NewRemainingKg = @BatchRemaining - @DeductKg;

            UPDATE dbo.StockBatch
            SET RemainingKg = @NewRemainingKg
            WHERE BatchID = @BatchID;

            INSERT INTO dbo.InventoryMovement (
                ItemID,
                BatchID,
                MovementType,
                QuantityKg,
                Reason,
                ReferenceNo,
                MovedBy
            )
            VALUES (
                @ItemID,
                @BatchID,
                @MovementType,
                -@DeductKg,
                NULL,
                @ReferenceNo,
                @MovedBy
            );

            IF @PrimaryBatchID IS NULL
                SET @PrimaryBatchID = @BatchID;

            INSERT INTO @DeductedBatches (BatchID, BatchNo, DeductedKg, NewRemainingKg)
            VALUES (@BatchID, @BatchNo, @DeductKg, @NewRemainingKg);

            SET @RemainingToDeduct = @RemainingToDeduct - @DeductKg;
            SET @Idx = @Idx + 1;
        END

        IF @TranCount = 0
            COMMIT TRANSACTION;

        -- Return FIFO deduction trace result set
        SELECT
            BatchID,
            BatchNo,
            DeductedKg,
            NewRemainingKg
        FROM @DeductedBatches
        ORDER BY Seq ASC;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0
        BEGIN
            IF @TranCount = 0
                ROLLBACK TRANSACTION;
            ELSE IF XACT_STATE() = 1
                ROLLBACK TRANSACTION @SavePoint;
        END
        ;THROW;
    END CATCH
END
GO

-- ============================================================================
-- SECTION 5: REPORTING & ROLE-SCOPED READ-ONLY AI VIEWS (14 Views, 1 per GO)
-- ============================================================================

-- 5.1 Current Approved Price List (Latest Weekly VAT-Inclusive UnitPrice <= Today)
CREATE VIEW dbo.vw_CurrentPriceList
AS
WITH RankedPrices AS (
    SELECT
        p.PriceID,
        p.ItemID,
        p.UnitPrice,
        p.EffectiveDate,
        p.ApprovedBy,
        p.CreatedAt AS PriceCreatedAt,
        ROW_NUMBER() OVER (
            PARTITION BY p.ItemID
            ORDER BY p.EffectiveDate DESC, p.CreatedAt DESC, p.PriceID DESC
        ) AS rn
    FROM dbo.PriceList AS p
    WHERE p.EffectiveDate <= CAST(GETDATE() AS DATE)
)
SELECT
    s.ItemID,
    s.ItemCode,
    s.ItemName,
    c.CategoryID,
    c.CategoryName,
    s.BillingUnit,
    s.NominalSize,
    s.ScheduleGauge,
    s.EndType,
    s.LengthM,
    s.StandardWeightKg,
    s.StockQty,
    s.ReorderLevel,
    rp.PriceID,
    rp.UnitPrice,
    rp.EffectiveDate,
    rp.ApprovedBy,
    u.FullName AS ApprovedByName,
    rp.PriceCreatedAt
FROM dbo.SteelItem AS s
INNER JOIN dbo.ItemCategory AS c  ON c.CategoryID = s.CategoryID
INNER JOIN RankedPrices     AS rp ON rp.ItemID    = s.ItemID AND rp.rn = 1
INNER JOIN dbo.UserAccount  AS u  ON u.UserID     = rp.ApprovedBy
WHERE s.IsActive = 1;
GO

-- 5.2 Dynamic Invoice Balance & Payment Status (Zero Fan-Out via Pre-Aggregated CTEs)
-- Reconciles Invoice.WithholdingTax (1% EWT Goods on Sales Invoice per V11) + Payment.WithholdingTax,
-- ReleaseID / DeliveryReceiptNo / DRDate (V15, V16), and Credit/Debit Memos (V14).
CREATE VIEW dbo.vw_InvoiceBalance
AS
WITH PaymentAgg AS (
    SELECT
        p.InvoiceID,
        CAST(SUM(p.AmountReceived) AS DECIMAL(14,2)) AS PaidTotal,
        CAST(SUM(p.WithholdingTax) AS DECIMAL(14,2)) AS WithholdingTotal
    FROM dbo.Payment AS p
    GROUP BY p.InvoiceID
),
MemoAgg AS (
    SELECT
        m.InvoiceID,
        CAST(SUM(CASE WHEN m.MemoType = N'Credit' THEN m.Amount ELSE 0.00 END) AS DECIMAL(14,2)) AS CreditMemoTotal,
        CAST(SUM(CASE WHEN m.MemoType = N'Debit'  THEN m.Amount ELSE 0.00 END) AS DECIMAL(14,2)) AS DebitMemoTotal
    FROM dbo.AdjustmentMemo AS m
    GROUP BY m.InvoiceID
),
InvoiceCalc AS (
    SELECT
        i.InvoiceID,
        i.InvoiceNo,
        i.CustomerID,
        c.CustomerCode,
        c.CustomerName,
        c.TIN,
        i.OrderID,
        i.ReleaseID,
        wr.DeliveryReceiptNo,
        i.SaleID,
        i.DRDate,
        i.InvoiceDate,
        i.DueDate,
        i.Subtotal,
        i.ChargesTotal,
        i.VATRate,
        i.VATAmount,
        i.TotalAmount,
        i.WithholdingTax                                                                  AS InvoiceWithholdingTax,
        ISNULL(pa.WithholdingTotal, CAST(0.00 AS DECIMAL(14,2)))                          AS PaymentWithholdingTotal,
        ISNULL(pa.PaidTotal,        CAST(0.00 AS DECIMAL(14,2)))                          AS PaidTotal,
        CAST(i.WithholdingTax + ISNULL(pa.WithholdingTotal, CAST(0.00 AS DECIMAL(14,2)))
            AS DECIMAL(14,2))                                                             AS WithholdingTotal,
        ISNULL(ma.CreditMemoTotal,  CAST(0.00 AS DECIMAL(14,2)))                          AS CreditMemoTotal,
        ISNULL(ma.DebitMemoTotal,   CAST(0.00 AS DECIMAL(14,2)))                          AS DebitMemoTotal,
        CAST(
            i.TotalAmount
            - ISNULL(pa.PaidTotal,        CAST(0.00 AS DECIMAL(14,2)))
            - (i.WithholdingTax + ISNULL(pa.WithholdingTotal, CAST(0.00 AS DECIMAL(14,2))))
            - ISNULL(ma.CreditMemoTotal,  CAST(0.00 AS DECIMAL(14,2)))
            + ISNULL(ma.DebitMemoTotal,   CAST(0.00 AS DECIMAL(14,2)))
            AS DECIMAL(14,2)
        )                                                                                 AS RemainingBalance,
        i.IssuedBy,
        i.DeliveryAddress,
        i.SalesmanName
    FROM dbo.Invoice AS i
    INNER JOIN dbo.Customer        AS c  ON c.CustomerID = i.CustomerID
    LEFT  JOIN dbo.WarehouseRelease AS wr ON wr.ReleaseID = i.ReleaseID
    LEFT  JOIN PaymentAgg          AS pa ON pa.InvoiceID = i.InvoiceID
    LEFT  JOIN MemoAgg             AS ma ON ma.InvoiceID = i.InvoiceID
)
SELECT
    ic.InvoiceID,
    ic.InvoiceNo,
    ic.CustomerID,
    ic.CustomerCode,
    ic.CustomerName,
    ic.TIN,
    ic.OrderID,
    ic.ReleaseID,
    ic.DeliveryReceiptNo,
    ic.SaleID,
    ic.DRDate,
    ic.InvoiceDate,
    ic.DueDate,
    ic.Subtotal,
    ic.ChargesTotal,
    ic.VATRate,
    ic.VATAmount,
    ic.TotalAmount,
    ic.InvoiceWithholdingTax,
    ic.PaymentWithholdingTotal,
    ic.PaidTotal,
    ic.WithholdingTotal,
    ic.CreditMemoTotal,
    ic.DebitMemoTotal,
    ic.RemainingBalance,
    CASE
        WHEN ic.RemainingBalance > 0 AND CAST(GETDATE() AS DATE) > ic.DueDate
            THEN DATEDIFF(DAY, ic.DueDate, CAST(GETDATE() AS DATE))
        ELSE 0
    END AS DaysOverdue,
    CASE
        WHEN ic.RemainingBalance <= 0
            THEN N'Paid'
        WHEN ic.RemainingBalance > 0 AND CAST(GETDATE() AS DATE) > ic.DueDate
            THEN N'Overdue'
        WHEN ic.RemainingBalance > 0 AND (ic.PaidTotal + ic.PaymentWithholdingTotal + ic.CreditMemoTotal) > 0
            THEN N'Partially Paid'
        ELSE N'Unpaid'
    END AS PaymentStatus,
    ic.IssuedBy,
    ic.DeliveryAddress,
    ic.SalesmanName
FROM InvoiceCalc AS ic;
GO

-- 5.3 Receivables Aging Report (Open Balances Only, Bucketed Current / 1-30 / 31-60 / 61-90 / 90+)
CREATE VIEW dbo.vw_ReceivablesAging
AS
SELECT
    b.CustomerID,
    b.CustomerCode,
    b.CustomerName,
    c.CreditTermDays,
    c.CreditLimit,
    c.IsVATExempt,
    b.InvoiceID,
    b.InvoiceNo,
    b.ReleaseID,
    b.DeliveryReceiptNo,
    b.DRDate,
    b.InvoiceDate,
    b.DueDate,
    b.TotalAmount,
    b.InvoiceWithholdingTax,
    b.WithholdingTotal,
    b.RemainingBalance,
    b.DaysOverdue,
    b.PaymentStatus,
    CASE
        WHEN b.DaysOverdue = 0              THEN N'Current'
        WHEN b.DaysOverdue BETWEEN 1 AND 30 THEN N'1-30 Days'
        WHEN b.DaysOverdue BETWEEN 31 AND 60 THEN N'31-60 Days'
        WHEN b.DaysOverdue BETWEEN 61 AND 90 THEN N'61-90 Days'
        ELSE N'90+ Days'
    END AS AgingBucket,
    CASE WHEN b.DaysOverdue = 0               THEN b.RemainingBalance ELSE CAST(0.00 AS DECIMAL(14,2)) END AS CurrentBucket,
    CASE WHEN b.DaysOverdue BETWEEN 1 AND 30  THEN b.RemainingBalance ELSE CAST(0.00 AS DECIMAL(14,2)) END AS Bucket1To30,
    CASE WHEN b.DaysOverdue BETWEEN 31 AND 60 THEN b.RemainingBalance ELSE CAST(0.00 AS DECIMAL(14,2)) END AS Bucket31To60,
    CASE WHEN b.DaysOverdue BETWEEN 61 AND 90 THEN b.RemainingBalance ELSE CAST(0.00 AS DECIMAL(14,2)) END AS Bucket61To90,
    CASE WHEN b.DaysOverdue > 90              THEN b.RemainingBalance ELSE CAST(0.00 AS DECIMAL(14,2)) END AS BucketOver90
FROM dbo.vw_InvoiceBalance AS b
INNER JOIN dbo.Customer AS c ON c.CustomerID = b.CustomerID
WHERE b.RemainingBalance > 0;
GO

-- ----------------------------------------------------------------------------
-- AI Helper Domain Views (Read-Only, Zero Sensitive Credentials Exposed)
-- ----------------------------------------------------------------------------

-- 5.4 AI Inventory View (Dual-Unit Piece / Kg)
CREATE VIEW dbo.vw_AI_Inventory
AS
WITH BatchSummary AS (
    SELECT
        b.ItemID,
        COUNT(CASE WHEN b.RemainingKg > 0 THEN 1 END) AS ActiveBatchCount,
        MIN(CASE WHEN b.RemainingKg > 0 THEN b.DateRecorded END) AS OldestActiveBatchDate,
        CAST(ISNULL(SUM(b.RemainingKg), 0) AS DECIMAL(12,3)) AS TotalBatchRemainingQty
    FROM dbo.StockBatch AS b
    GROUP BY b.ItemID
)
SELECT
    s.ItemID,
    s.ItemCode,
    s.ItemName,
    c.CategoryName,
    s.BillingUnit,
    s.NominalSize,
    s.ScheduleGauge,
    s.EndType,
    s.LengthM,
    s.StandardWeightKg,
    s.StockQty,
    s.ReorderLevel,
    CASE WHEN s.StockQty <= s.ReorderLevel THEN N'Low Stock' ELSE N'OK' END AS StockStatus,
    ISNULL(bs.ActiveBatchCount, 0) AS ActiveBatchCount,
    bs.OldestActiveBatchDate,
    ISNULL(bs.TotalBatchRemainingQty, CAST(0.000 AS DECIMAL(12,3))) AS TotalBatchRemainingQty,
    cp.UnitPrice AS CurrentUnitPrice,
    CAST(s.StockQty * ISNULL(cp.UnitPrice, 0) AS DECIMAL(14,2)) AS EstimatedStockValue,
    s.IsActive
FROM dbo.SteelItem AS s
INNER JOIN dbo.ItemCategory       AS c  ON c.CategoryID = s.CategoryID
LEFT  JOIN BatchSummary           AS bs ON bs.ItemID    = s.ItemID
LEFT  JOIN dbo.vw_CurrentPriceList AS cp ON cp.ItemID   = s.ItemID;
GO

-- 5.5 AI Stock Batches View
CREATE VIEW dbo.vw_AI_StockBatches
AS
SELECT
    b.BatchID,
    b.BatchNo,
    s.ItemID,
    s.ItemCode,
    s.ItemName,
    c.CategoryName,
    s.BillingUnit,
    s.NominalSize,
    s.ScheduleGauge,
    b.SourceType,
    b.QuantityKg,
    b.RemainingKg,
    CAST(b.QuantityKg - b.RemainingKg AS DECIMAL(12,3)) AS ConsumedKg,
    b.DateRecorded,
    CASE WHEN b.RemainingKg > 0 THEN N'Available' ELSE N'Depleted' END AS BatchStatus
FROM dbo.StockBatch AS b
INNER JOIN dbo.SteelItem    AS s ON s.ItemID     = b.ItemID
INNER JOIN dbo.ItemCategory AS c ON c.CategoryID = s.CategoryID;
GO

-- 5.6 AI Customer Orders View (Zero Fan-Out Across Multiple Partial-Delivery Invoices)
CREATE VIEW dbo.vw_AI_Orders
AS
WITH OrderLineAgg AS (
    SELECT
        oi.OrderID,
        COUNT(*) AS LineCount,
        CAST(SUM(oi.OrderedQty) AS DECIMAL(12,3)) AS TotalOrderedQty,
        CAST(AVG(oi.DiscountPct) AS DECIMAL(5,2)) AS AvgDiscountPct,
        CAST(
            SUM(ROUND(oi.OrderedQty * ROUND(p.UnitPrice * (1.0 - (oi.DiscountPct / 100.0)), 2), 2))
            AS DECIMAL(14,2)
        ) AS EstimatedSubtotal
    FROM dbo.OrderItem AS oi
    INNER JOIN dbo.PriceList AS p ON p.PriceID = oi.PriceID
    GROUP BY oi.OrderID
),
ReleaseAgg AS (
    SELECT
        wr.OrderID,
        COUNT(DISTINCT wr.ReleaseID) AS ReleaseCount,
        CAST(SUM(ri.ReportedKg) AS DECIMAL(12,3)) AS TotalReportedQty,
        CAST(SUM(ISNULL(ri.DeliveryReceiptKg, 0)) AS DECIMAL(12,3)) AS TotalDeliveryReceiptQty,
        CAST(SUM(ISNULL(ri.VerifiedKg, 0)) AS DECIMAL(12,3)) AS TotalVerifiedQty,
        SUM(CASE WHEN ri.IsFlagged = 1 THEN 1 ELSE 0 END) AS FlaggedMismatchCount
    FROM dbo.WarehouseRelease AS wr
    INNER JOIN dbo.ReleaseItem AS ri ON ri.ReleaseID = wr.ReleaseID
    GROUP BY wr.OrderID
),
InvoiceAgg AS (
    SELECT
        inv.OrderID,
        COUNT(*) AS InvoiceCount,
        STRING_AGG(CAST(inv.InvoiceNo AS NVARCHAR(MAX)), N', ') WITHIN GROUP (ORDER BY inv.InvoiceID) AS InvoiceNo
    FROM dbo.Invoice AS inv
    WHERE inv.OrderID IS NOT NULL
    GROUP BY inv.OrderID
)
SELECT
    o.OrderID,
    o.OrderNo,
    o.OrderDate,
    o.FulfillmentType,
    o.[Status] AS OrderStatus,
    o.ConfirmedAt,
    c.CustomerID,
    c.CustomerCode,
    c.CustomerName,
    c.CreditTermDays,
    c.CreditLimit,
    c.IsVATExempt,
    u.FullName AS CreatedByName,
    ISNULL(ola.LineCount, 0) AS LineCount,
    ISNULL(ola.TotalOrderedQty, CAST(0.000 AS DECIMAL(12,3))) AS TotalOrderedQty,
    ISNULL(ola.AvgDiscountPct, CAST(0.00 AS DECIMAL(5,2))) AS AvgDiscountPct,
    ISNULL(ola.EstimatedSubtotal, CAST(0.00 AS DECIMAL(14,2))) AS EstimatedSubtotal,
    ISNULL(ra.ReleaseCount, 0) AS ReleaseCount,
    ISNULL(ra.TotalReportedQty, CAST(0.000 AS DECIMAL(12,3))) AS TotalReportedQty,
    ISNULL(ra.TotalDeliveryReceiptQty, CAST(0.000 AS DECIMAL(12,3))) AS TotalDeliveryReceiptQty,
    ISNULL(ra.TotalVerifiedQty, CAST(0.000 AS DECIMAL(12,3))) AS TotalVerifiedQty,
    ISNULL(ra.FlaggedMismatchCount, 0) AS FlaggedMismatchCount,
    ISNULL(ia.InvoiceCount, 0) AS InvoiceCount,
    ia.InvoiceNo,
    o.DeliveryAddress,
    o.SalesmanName
FROM dbo.CustomerOrder AS o
INNER JOIN dbo.Customer    AS c   ON c.CustomerID = o.CustomerID
INNER JOIN dbo.UserAccount AS u   ON u.UserID     = o.CreatedBy
LEFT  JOIN OrderLineAgg    AS ola ON ola.OrderID  = o.OrderID
LEFT  JOIN ReleaseAgg      AS ra  ON ra.OrderID   = o.OrderID
LEFT  JOIN InvoiceAgg      AS ia  ON ia.OrderID   = o.OrderID;
GO

-- 5.7 AI POS Sales View
CREATE VIEW dbo.vw_AI_Sales
AS
WITH SaleLineAgg AS (
    SELECT
        si.SaleID,
        COUNT(*) AS LineCount,
        CAST(SUM(si.WeightKg) AS DECIMAL(12,3)) AS TotalQty
    FROM dbo.SaleItem AS si
    GROUP BY si.SaleID
)
SELECT
    s.SaleID,
    s.ReceiptNo,
    s.SaleDate,
    s.CustomerID,
    ISNULL(c.CustomerCode, N'WALK-IN') AS CustomerCode,
    COALESCE(c.CustomerName, s.WalkInCustomerName, N'Walk-In Customer') AS CustomerName,
    s.WalkInCustomerName,
    COALESCE(c.CustomerName, s.WalkInCustomerName, N'Walk-In Customer') AS CustomerDisplayName,
    s.SalesmanName,
    s.PaymentMethod,
    s.PaymentReference,
    ISNULL(sla.LineCount, 0) AS LineCount,
    ISNULL(sla.TotalQty, CAST(0.000 AS DECIMAL(12,3))) AS TotalQty,
    s.Subtotal,
    s.VATRate,
    s.VATAmount,
    s.WithholdingTax,
    s.TotalAmount,
    s.AmountTendered,
    s.ChangeAmount,
    u.FullName AS ProcessedByName,
    inv.InvoiceNo AS LinkedInvoiceNo
FROM dbo.Sale AS s
LEFT  JOIN dbo.Customer    AS c   ON c.CustomerID = s.CustomerID
INNER JOIN dbo.UserAccount AS u   ON u.UserID     = s.ProcessedBy
LEFT  JOIN SaleLineAgg     AS sla ON sla.SaleID   = s.SaleID
LEFT  JOIN dbo.Invoice     AS inv ON inv.SaleID   = s.SaleID;
GO

-- 5.8 AI Invoices View
CREATE VIEW dbo.vw_AI_Invoices
AS
WITH DisputeAgg AS (
    SELECT
        d.InvoiceID,
        SUM(CASE WHEN d.[Status] = N'Open' THEN 1 ELSE 0 END) AS OpenDisputeCount,
        COUNT(*) AS TotalDisputeCount
    FROM dbo.BillingDispute AS d
    GROUP BY d.InvoiceID
)
SELECT
    b.InvoiceID,
    b.InvoiceNo,
    b.CustomerID,
    b.CustomerCode,
    b.CustomerName,
    b.TIN,
    CASE WHEN b.OrderID IS NOT NULL THEN N'CustomerOrder' ELSE N'POS Credit Sale' END AS SourceType,
    COALESCE(o.OrderNo, s.ReceiptNo) AS SourceReferenceNo,
    b.ReleaseID,
    b.DeliveryReceiptNo,
    b.DRDate,
    b.InvoiceDate,
    b.DueDate,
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
    ISNULL(da.OpenDisputeCount, 0) AS OpenDisputeCount,
    ISNULL(da.TotalDisputeCount, 0) AS TotalDisputeCount,
    u.FullName AS IssuedByName,
    b.DeliveryAddress,
    b.SalesmanName
FROM dbo.vw_InvoiceBalance AS b
LEFT  JOIN dbo.CustomerOrder AS o  ON o.OrderID   = b.OrderID
LEFT  JOIN dbo.Sale          AS s  ON s.SaleID    = b.SaleID
LEFT  JOIN DisputeAgg        AS da ON da.InvoiceID = b.InvoiceID
INNER JOIN dbo.UserAccount   AS u  ON u.UserID    = b.IssuedBy;
GO

-- 5.9 AI Payments View
CREATE VIEW dbo.vw_AI_Payments
AS
SELECT
    p.PaymentID,
    p.PaymentDate,
    i.InvoiceID,
    i.InvoiceNo,
    c.CustomerID,
    c.CustomerCode,
    c.CustomerName,
    p.AmountReceived,
    p.WithholdingTax,
    CAST(p.AmountReceived + p.WithholdingTax AS DECIMAL(14,2)) AS TotalApplied,
    p.PaymentMethod,
    p.ReferenceNo,
    u.FullName AS RecordedByName
FROM dbo.Payment AS p
INNER JOIN dbo.Invoice     AS i ON i.InvoiceID  = p.InvoiceID
INNER JOIN dbo.Customer    AS c ON c.CustomerID = i.CustomerID
INNER JOIN dbo.UserAccount AS u ON u.UserID     = p.RecordedBy;
GO

-- 5.10 AI Billing Disputes View
CREATE VIEW dbo.vw_AI_Disputes
AS
WITH MemoByDispute AS (
    SELECT
        m.DisputeID,
        COUNT(*) AS LinkedMemoCount,
        CAST(SUM(CASE WHEN m.MemoType = N'Credit' THEN m.Amount ELSE 0.00 END) AS DECIMAL(14,2)) AS CreditMemoTotal,
        CAST(SUM(CASE WHEN m.MemoType = N'Debit'  THEN m.Amount ELSE 0.00 END) AS DECIMAL(14,2)) AS DebitMemoTotal
    FROM dbo.AdjustmentMemo AS m
    WHERE m.DisputeID IS NOT NULL
    GROUP BY m.DisputeID
)
SELECT
    d.DisputeID,
    i.InvoiceID,
    i.InvoiceNo,
    c.CustomerID,
    c.CustomerCode,
    c.CustomerName,
    d.DisputeType,
    d.[Description],
    d.[Status] AS DisputeStatus,
    d.DateFiled,
    d.DateResolved,
    ISNULL(md.LinkedMemoCount, 0) AS LinkedMemoCount,
    ISNULL(md.CreditMemoTotal, CAST(0.00 AS DECIMAL(14,2))) AS CreditMemoTotal,
    ISNULL(md.DebitMemoTotal,  CAST(0.00 AS DECIMAL(14,2))) AS DebitMemoTotal,
    u.FullName AS RecordedByName
FROM dbo.BillingDispute AS d
INNER JOIN dbo.Invoice     AS i  ON i.InvoiceID  = d.InvoiceID
INNER JOIN dbo.Customer    AS c  ON c.CustomerID = i.CustomerID
INNER JOIN dbo.UserAccount AS u  ON u.UserID     = d.RecordedBy
LEFT  JOIN MemoByDispute   AS md ON md.DisputeID = d.DisputeID;
GO

-- ----------------------------------------------------------------------------
-- Role-Scoped Entry-Point AI Views
-- Authorization Mapping for Backend AI Guardrails:
--   Admin / Management : vw_AI_Admin + ALL vw_AI_*, vw_CurrentPriceList, vw_InvoiceBalance, vw_ReceivablesAging
--   Billing Clerk      : vw_AI_Billing, vw_AI_Orders, vw_AI_Sales, vw_AI_Invoices, vw_AI_Inventory, vw_CurrentPriceList, vw_InvoiceBalance
--   Accounting Staff   : vw_AI_Accounting, vw_AI_Invoices, vw_AI_Payments, vw_AI_Disputes, vw_InvoiceBalance, vw_ReceivablesAging
--   Warehouse Staff    : vw_AI_Warehouse, vw_AI_Inventory, vw_AI_StockBatches
-- ----------------------------------------------------------------------------

-- 5.11 Role-Scoped View: Admin / Management (Executive Commercial & Receivables Summary)
CREATE VIEW dbo.vw_AI_Admin
AS
SELECT
    inv.InvoiceID,
    inv.InvoiceNo,
    inv.CustomerID,
    inv.CustomerCode,
    inv.CustomerName,
    c.CreditTermDays,
    c.CreditLimit,
    c.IsVATExempt,
    inv.SourceType,
    inv.SourceReferenceNo,
    inv.ReleaseID,
    inv.DeliveryReceiptNo,
    inv.DRDate,
    inv.InvoiceDate,
    inv.DueDate,
    inv.Subtotal,
    inv.ChargesTotal,
    inv.VATRate,
    inv.VATAmount,
    inv.TotalAmount,
    inv.InvoiceWithholdingTax,
    inv.PaymentWithholdingTotal,
    inv.PaidTotal,
    inv.WithholdingTotal,
    inv.CreditMemoTotal,
    inv.DebitMemoTotal,
    inv.RemainingBalance,
    inv.DaysOverdue,
    inv.PaymentStatus,
    ISNULL(ag.AgingBucket, N'Settled') AS AgingBucket,
    inv.OpenDisputeCount,
    inv.IssuedByName,
    inv.DeliveryAddress,
    inv.SalesmanName
FROM dbo.vw_AI_Invoices AS inv
INNER JOIN dbo.Customer AS c ON c.CustomerID = inv.CustomerID
LEFT  JOIN dbo.vw_ReceivablesAging AS ag ON ag.InvoiceID = inv.InvoiceID;
GO

-- 5.12 Role-Scoped View: Billing Clerk (Orders, Verification & Multi-DR Invoicing Pipeline)
CREATE VIEW dbo.vw_AI_Billing
AS
WITH OrderInvoiceAgg AS (
    SELECT
        ib.OrderID,
        CAST(SUM(ib.TotalAmount) AS DECIMAL(14,2)) AS InvoicedTotalAmount,
        CAST(SUM(ib.RemainingBalance) AS DECIMAL(14,2)) AS InvoiceRemainingBalance,
        CASE
            WHEN MAX(CASE WHEN ib.PaymentStatus = N'Overdue' THEN 1 ELSE 0 END) = 1 THEN N'Overdue'
            WHEN SUM(ib.RemainingBalance) <= 0 THEN N'Paid'
            WHEN SUM(ib.PaidTotal + ib.PaymentWithholdingTotal + ib.CreditMemoTotal) > 0 THEN N'Partially Paid'
            ELSE N'Unpaid'
        END AS InvoicePaymentStatus
    FROM dbo.vw_InvoiceBalance AS ib
    WHERE ib.OrderID IS NOT NULL
    GROUP BY ib.OrderID
)
SELECT
    o.OrderID,
    o.OrderNo,
    o.OrderDate,
    o.FulfillmentType,
    o.OrderStatus,
    o.ConfirmedAt,
    o.CustomerCode,
    o.CustomerName,
    o.CreditTermDays,
    o.IsVATExempt,
    o.LineCount,
    o.TotalOrderedQty,
    o.AvgDiscountPct,
    o.EstimatedSubtotal,
    o.ReleaseCount,
    o.TotalReportedQty,
    o.TotalDeliveryReceiptQty,
    o.TotalVerifiedQty,
    o.FlaggedMismatchCount,
    o.InvoiceCount,
    o.InvoiceNo,
    oia.InvoicedTotalAmount,
    oia.InvoiceRemainingBalance,
    oia.InvoicePaymentStatus,
    o.DeliveryAddress,
    o.SalesmanName
FROM dbo.vw_AI_Orders AS o
LEFT JOIN OrderInvoiceAgg AS oia ON oia.OrderID = o.OrderID;
GO

-- 5.13 Role-Scoped View: Accounting Staff (Receivables, Collections, EWT, Aging & Disputes)
CREATE VIEW dbo.vw_AI_Accounting
AS
WITH PaymentCountAgg AS (
    SELECT
        p.InvoiceID,
        COUNT(*) AS PaymentCount,
        MAX(p.PaymentDate) AS LastPaymentDate
    FROM dbo.Payment AS p
    GROUP BY p.InvoiceID
)
SELECT
    inv.InvoiceID,
    inv.InvoiceNo,
    inv.CustomerID,
    inv.CustomerCode,
    inv.CustomerName,
    inv.TIN,
    c.CreditTermDays,
    c.CreditLimit,
    c.IsVATExempt,
    inv.ReleaseID,
    inv.DeliveryReceiptNo,
    inv.DRDate,
    inv.InvoiceDate,
    inv.DueDate,
    inv.Subtotal,
    inv.ChargesTotal,
    inv.VATRate,
    inv.VATAmount,
    inv.TotalAmount,
    inv.InvoiceWithholdingTax,
    inv.PaymentWithholdingTotal,
    inv.PaidTotal,
    inv.WithholdingTotal,
    inv.CreditMemoTotal,
    inv.DebitMemoTotal,
    inv.RemainingBalance,
    inv.DaysOverdue,
    inv.PaymentStatus,
    ISNULL(ag.AgingBucket, N'Settled') AS AgingBucket,
    ISNULL(ag.CurrentBucket, CAST(0.00 AS DECIMAL(14,2))) AS CurrentBucket,
    ISNULL(ag.Bucket1To30,   CAST(0.00 AS DECIMAL(14,2))) AS Bucket1To30,
    ISNULL(ag.Bucket31To60,  CAST(0.00 AS DECIMAL(14,2))) AS Bucket31To60,
    ISNULL(ag.Bucket61To90,  CAST(0.00 AS DECIMAL(14,2))) AS Bucket61To90,
    ISNULL(ag.BucketOver90,  CAST(0.00 AS DECIMAL(14,2))) AS BucketOver90,
    ISNULL(pc.PaymentCount, 0) AS PaymentCount,
    pc.LastPaymentDate,
    inv.OpenDisputeCount,
    inv.DeliveryAddress,
    inv.SalesmanName
FROM dbo.vw_AI_Invoices AS inv
INNER JOIN dbo.Customer AS c ON c.CustomerID = inv.CustomerID
LEFT  JOIN dbo.vw_ReceivablesAging AS ag ON ag.InvoiceID = inv.InvoiceID
LEFT  JOIN PaymentCountAgg AS pc ON pc.InvoiceID = inv.InvoiceID;
GO

-- 5.14 Role-Scoped View: Warehouse Staff (Dual-Unit Stock, FIFO Batches & Pending Orders — No Financials)
CREATE VIEW dbo.vw_AI_Warehouse
AS
WITH OldestBatch AS (
    SELECT
        b.ItemID,
        b.BatchNo,
        b.RemainingKg,
        b.DateRecorded,
        ROW_NUMBER() OVER (PARTITION BY b.ItemID ORDER BY b.DateRecorded ASC, b.BatchID ASC) AS rn
    FROM dbo.StockBatch AS b
    WHERE b.RemainingKg > 0
),
PendingOrders AS (
    SELECT
        oi.ItemID,
        CAST(SUM(oi.OrderedQty) AS DECIMAL(12,3)) AS PendingOrderQty
    FROM dbo.OrderItem AS oi
    INNER JOIN dbo.CustomerOrder AS o ON o.OrderID = oi.OrderID
    WHERE o.[Status] = N'Pending'
    GROUP BY oi.ItemID
),
ActiveBatchCount AS (
    SELECT
        b.ItemID,
        COUNT(*) AS ActiveBatchCount
    FROM dbo.StockBatch AS b
    WHERE b.RemainingKg > 0
    GROUP BY b.ItemID
)
SELECT
    s.ItemID,
    s.ItemCode,
    s.ItemName,
    c.CategoryName,
    s.BillingUnit,
    s.NominalSize,
    s.ScheduleGauge,
    s.EndType,
    s.LengthM,
    s.StandardWeightKg,
    s.StockQty,
    s.ReorderLevel,
    CASE WHEN s.StockQty <= s.ReorderLevel THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS IsLowStock,
    CASE WHEN s.StockQty <= s.ReorderLevel THEN N'Low Stock' ELSE N'OK' END AS StockStatus,
    ISNULL(abc.ActiveBatchCount, 0) AS ActiveBatchCount,
    ob.BatchNo AS OldestActiveBatchNo,
    ob.RemainingKg AS OldestActiveBatchRemainingQty,
    ob.DateRecorded AS OldestActiveBatchDate,
    ISNULL(po.PendingOrderQty, CAST(0.000 AS DECIMAL(12,3))) AS PendingOrderQty,
    s.IsActive
FROM dbo.SteelItem AS s
INNER JOIN dbo.ItemCategory AS c   ON c.CategoryID = s.CategoryID
LEFT  JOIN ActiveBatchCount AS abc ON abc.ItemID   = s.ItemID
LEFT  JOIN OldestBatch      AS ob  ON ob.ItemID    = s.ItemID AND ob.rn = 1
LEFT  JOIN PendingOrders    AS po  ON po.ItemID    = s.ItemID;
GO

-- ============================================================================
-- SECTION 6: SECURITY — READ-ONLY AI LOGIN & VIEW-ONLY PERMISSIONS
-- ============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.server_principals WHERE name = N'kilobill_ai_readonly')
BEGIN
    CREATE LOGIN [kilobill_ai_readonly]
        WITH PASSWORD = N'KiloBill_AI_ReadOnly!2026',
             CHECK_POLICY = OFF,
             CHECK_EXPIRATION = OFF,
             DEFAULT_DATABASE = [KiloBillDB];
END
ELSE
BEGIN
    ALTER LOGIN [kilobill_ai_readonly]
        WITH DEFAULT_DATABASE = [KiloBillDB];
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'kilobill_ai_readonly')
BEGIN
    CREATE USER [kilobill_ai_readonly] FOR LOGIN [kilobill_ai_readonly]
        WITH DEFAULT_SCHEMA = [dbo];
END
GO

-- Block ALL write, DDL, reference, and stored procedure execution on schema dbo
-- (Note: Do NOT DENY CONTROL on SCHEMA::dbo, as CONTROL implies SELECT and would override view GRANTs)
DENY INSERT, UPDATE, DELETE, ALTER, REFERENCES, EXECUTE
    ON SCHEMA::dbo TO [kilobill_ai_readonly];
DENY EXECUTE ON dbo.sp_DeductStockFIFO TO [kilobill_ai_readonly];

-- Explicitly DENY direct SELECT / DML on ALL 23 base tables
-- (Unbroken dbo ownership chaining still permits SELECT through the granted views below)
DENY SELECT, INSERT, UPDATE, DELETE ON dbo.[Role]             TO [kilobill_ai_readonly];
DENY SELECT, INSERT, UPDATE, DELETE ON dbo.UserAccount        TO [kilobill_ai_readonly];
DENY SELECT, INSERT, UPDATE, DELETE ON dbo.ItemCategory       TO [kilobill_ai_readonly];
DENY SELECT, INSERT, UPDATE, DELETE ON dbo.SteelItem          TO [kilobill_ai_readonly];
DENY SELECT, INSERT, UPDATE, DELETE ON dbo.PriceList          TO [kilobill_ai_readonly];
DENY SELECT, INSERT, UPDATE, DELETE ON dbo.Customer           TO [kilobill_ai_readonly];
DENY SELECT, INSERT, UPDATE, DELETE ON dbo.CustomerOrder      TO [kilobill_ai_readonly];
DENY SELECT, INSERT, UPDATE, DELETE ON dbo.OrderItem          TO [kilobill_ai_readonly];
DENY SELECT, INSERT, UPDATE, DELETE ON dbo.StockBatch         TO [kilobill_ai_readonly];
DENY SELECT, INSERT, UPDATE, DELETE ON dbo.InventoryMovement  TO [kilobill_ai_readonly];
DENY SELECT, INSERT, UPDATE, DELETE ON dbo.WarehouseRelease   TO [kilobill_ai_readonly];
DENY SELECT, INSERT, UPDATE, DELETE ON dbo.ReleaseItem        TO [kilobill_ai_readonly];
DENY SELECT, INSERT, UPDATE, DELETE ON dbo.[Notification]     TO [kilobill_ai_readonly];
DENY SELECT, INSERT, UPDATE, DELETE ON dbo.AuditLog           TO [kilobill_ai_readonly];
DENY SELECT, INSERT, UPDATE, DELETE ON dbo.Sale               TO [kilobill_ai_readonly];
DENY SELECT, INSERT, UPDATE, DELETE ON dbo.SaleItem           TO [kilobill_ai_readonly];
DENY SELECT, INSERT, UPDATE, DELETE ON dbo.Invoice            TO [kilobill_ai_readonly];
DENY SELECT, INSERT, UPDATE, DELETE ON dbo.InvoiceLine        TO [kilobill_ai_readonly];
DENY SELECT, INSERT, UPDATE, DELETE ON dbo.InvoiceCharge      TO [kilobill_ai_readonly];
DENY SELECT, INSERT, UPDATE, DELETE ON dbo.Payment            TO [kilobill_ai_readonly];
DENY SELECT, INSERT, UPDATE, DELETE ON dbo.BillingDispute     TO [kilobill_ai_readonly];
DENY SELECT, INSERT, UPDATE, DELETE ON dbo.AdjustmentMemo     TO [kilobill_ai_readonly];
DENY SELECT, INSERT, UPDATE, DELETE ON dbo.AIQueryLog         TO [kilobill_ai_readonly];

-- Grant SELECT ONLY on the 14 read-only reporting and AI views
GRANT SELECT ON dbo.vw_CurrentPriceList TO [kilobill_ai_readonly];
GRANT SELECT ON dbo.vw_InvoiceBalance   TO [kilobill_ai_readonly];
GRANT SELECT ON dbo.vw_ReceivablesAging TO [kilobill_ai_readonly];
GRANT SELECT ON dbo.vw_AI_Inventory     TO [kilobill_ai_readonly];
GRANT SELECT ON dbo.vw_AI_StockBatches  TO [kilobill_ai_readonly];
GRANT SELECT ON dbo.vw_AI_Orders        TO [kilobill_ai_readonly];
GRANT SELECT ON dbo.vw_AI_Sales         TO [kilobill_ai_readonly];
GRANT SELECT ON dbo.vw_AI_Invoices      TO [kilobill_ai_readonly];
GRANT SELECT ON dbo.vw_AI_Payments      TO [kilobill_ai_readonly];
GRANT SELECT ON dbo.vw_AI_Disputes      TO [kilobill_ai_readonly];
GRANT SELECT ON dbo.vw_AI_Admin         TO [kilobill_ai_readonly];
GRANT SELECT ON dbo.vw_AI_Billing       TO [kilobill_ai_readonly];
GRANT SELECT ON dbo.vw_AI_Accounting    TO [kilobill_ai_readonly];
GRANT SELECT ON dbo.vw_AI_Warehouse     TO [kilobill_ai_readonly];
GO

-- ============================================================================
-- SECTION 7: CLIENT-VALIDATED v2 SEED DATA (Mayer Steel Pipe Corporation)
-- Exercises trg_InventoryMovement_UpdateStock & sp_DeductStockFIFO end-to-end!
-- All business dates are relative to CAST(GETDATE() AS DATE) so aging buckets
-- and active weekly prices are accurate regardless of execution date.
-- ============================================================================
SET NOCOUNT ON;

DECLARE @Today DATE      = CAST(GETDATE() AS DATE);
DECLARE @Now   DATETIME2 = SYSDATETIME();

-- Temporary capture table for sp_DeductStockFIFO result sets
DECLARE @FifoTrace TABLE (
    BatchID        INT,
    BatchNo        NVARCHAR(30),
    DeductedKg     DECIMAL(12,3),
    NewRemainingKg DECIMAL(12,3)
);

-- ----------------------------------------------------------------------------
-- 7.1 Seed Roles (EXACTLY 4)
-- ----------------------------------------------------------------------------
INSERT INTO dbo.[Role] (RoleName)
VALUES
    (N'Admin / Management'),
    (N'Billing Clerk'),
    (N'Accounting Staff'),
    (N'Warehouse Staff');

DECLARE @RoleAdmin      INT = (SELECT RoleID FROM dbo.[Role] WHERE RoleName = N'Admin / Management');
DECLARE @RoleBilling    INT = (SELECT RoleID FROM dbo.[Role] WHERE RoleName = N'Billing Clerk');
DECLARE @RoleAccounting INT = (SELECT RoleID FROM dbo.[Role] WHERE RoleName = N'Accounting Staff');
DECLARE @RoleWarehouse  INT = (SELECT RoleID FROM dbo.[Role] WHERE RoleName = N'Warehouse Staff');

-- ----------------------------------------------------------------------------
-- 7.2 Seed Demo User Accounts (Salted PBKDF2-SHA512, 100,000 iterations)
-- ----------------------------------------------------------------------------
INSERT INTO dbo.UserAccount (RoleID, FullName, Username, PasswordHash, IsActive, MustChangePassword, CreatedAt, LastLoginAt)
VALUES
    (@RoleAdmin,      N'Roberto M. Mendoza',   N'admin',      N'pbkdf2_sha512$100000$a48c637b921b182b9571afe74a15069f$4086fc6b59a72302e98dbf7e4a813aebbb99b6016aed5bbd96a0c427a0e786134f6ee8d0dae1502468467bb125152b6d71288182859d23b19b2a0483005558ba', 1, 0, DATEADD(DAY, -200, @Now), DATEADD(HOUR, -2, @Now)),
    (@RoleBilling,    N'Clarissa D. Santos',   N'billing',    N'pbkdf2_sha512$100000$04636736f6709c6bfd91d2ab75836d72$f4a378feaca909c31133390f784371512e7998ea879092b452724c4fa9671c96020139427ead01cf6725a302094c69b4b9b23befd2df39a1e08f256ac4e20dfb', 1, 0, DATEADD(DAY, -195, @Now), DATEADD(HOUR, -1, @Now)),
    (@RoleAccounting, N'Marisol V. Reyes',     N'accounting', N'pbkdf2_sha512$100000$bc673eab2218bd1608964c59544a5c0d$ea6da7b185e57642f0c8f87dec98ad468d728728248c4ebca75d3a69a47cb483baa375d13f6cf30fcccaaa7318ac6122b6d76bff6a228d06c6edc3c181c8b489', 1, 0, DATEADD(DAY, -195, @Now), DATEADD(HOUR, -3, @Now)),
    (@RoleWarehouse,  N'Danilo R. Villanueva', N'warehouse',  N'pbkdf2_sha512$100000$ca5bdf23b80118aa29e38e81cdf3f1cd$89692662dd4e38e1af43fd56adef5a9c2b99a2195abf8a9472eafa4cfc051d458a2c30d75bd234c479c45b2e410d462ec11a2aa571d6bb6f96df970df262b9ec', 1, 0, DATEADD(DAY, -190, @Now), DATEADD(HOUR, -1, @Now));

DECLARE @UserAdmin      INT = (SELECT UserID FROM dbo.UserAccount WHERE Username = N'admin');
DECLARE @UserBilling    INT = (SELECT UserID FROM dbo.UserAccount WHERE Username = N'billing');
DECLARE @UserAccounting INT = (SELECT UserID FROM dbo.UserAccount WHERE Username = N'accounting');
DECLARE @UserWarehouse  INT = (SELECT UserID FROM dbo.UserAccount WHERE Username = N'warehouse');

-- ----------------------------------------------------------------------------
-- 7.3 Seed Item Categories (5 Mayer Steel Real Categories)
-- ----------------------------------------------------------------------------
INSERT INTO dbo.ItemCategory (CategoryName)
VALUES
    (N'Galvanized Fence Tube (Sch. 20)'),
    (N'B.I. Structural Tube (Sch. 20)'),
    (N'Galvanized Iron (G.I.) Tubes (Sch. 40)'),
    (N'Black Iron (B.I.) Pipes (Sch. 40)'),
    (N'Steel Scrap & Bulk Steel');

DECLARE @CatGFT  INT = (SELECT CategoryID FROM dbo.ItemCategory WHERE CategoryName = N'Galvanized Fence Tube (Sch. 20)');
DECLARE @CatBST  INT = (SELECT CategoryID FROM dbo.ItemCategory WHERE CategoryName = N'B.I. Structural Tube (Sch. 20)');
DECLARE @CatGI40 INT = (SELECT CategoryID FROM dbo.ItemCategory WHERE CategoryName = N'Galvanized Iron (G.I.) Tubes (Sch. 40)');
DECLARE @CatBI40 INT = (SELECT CategoryID FROM dbo.ItemCategory WHERE CategoryName = N'Black Iron (B.I.) Pipes (Sch. 40)');
DECLARE @CatSCR  INT = (SELECT CategoryID FROM dbo.ItemCategory WHERE CategoryName = N'Steel Scrap & Bulk Steel');

-- ----------------------------------------------------------------------------
-- 7.4 Seed Steel Items (12 REAL Mayer Steel Products from 02/27/18 Price List + Scrap)
-- Starting StockQty = 0.000 so InventoryMovement triggers populate StockQty accurately.
-- ----------------------------------------------------------------------------
INSERT INTO dbo.SteelItem (
    CategoryID, ItemCode, ItemName, BillingUnit, NominalSize,
    ScheduleGauge, EndType, LengthM, StandardWeightKg, StockQty, ReorderLevel, IsActive
)
VALUES
    (@CatGFT,  N'GFT-020-S20',   N'2" (50mm) Galvanized Fence Tube Sch. 20',       N'Piece', N'2" (50 mm)',     N'Sch. 20',             N'Plain End Only', 6.00, 18.200, 0.000,  60.000, 1),
    (@CatGFT,  N'GFT-040-S20',   N'4" (100mm) Galvanized Fence Tube Sch. 20',      N'Piece', N'4" (100 mm)',    N'Sch. 20',             N'Plain End Only', 6.00, 45.600, 0.000,  40.000, 1),
    (@CatBST,  N'BST-020-S20',   N'2" (50mm) B.I. Structural Tube Sch. 20',        N'Piece', N'2" (50 mm)',     N'Sch. 20',             N'Plain End Only', 6.00, 17.500, 0.000,  70.000, 1),
    (@CatBST,  N'BST-040-S20',   N'4" (100mm) B.I. Structural Tube Sch. 20',       N'Piece', N'4" (100 mm)',    N'Sch. 20',             N'Plain End Only', 6.00, 44.000, 0.000,  45.000, 1),
    (@CatGI40, N'GI-LG-015-S40', N'1-1/2" (40mm) G.I. Tube Light Gauge Sch. 40',   N'Piece', N'1-1/2" (40 mm)', N'Light Gauge Sch. 40', N'w/o Coupling',   6.00, 20.100, 0.000,  80.000, 1),
    (@CatGI40, N'GI-LG-020-S40', N'2" (50mm) G.I. Tube Light Gauge Sch. 40',       N'Piece', N'2" (50 mm)',     N'Light Gauge Sch. 40', N'w/o Coupling',   6.00, 26.800, 0.000,  60.000, 1),
    (@CatGI40, N'GI-HG-040-S40', N'4" (100mm) G.I. Tube Heavy Gauge Sch. 40',      N'Piece', N'4" (100 mm)',    N'Heavy Gauge Sch. 40', N'w/o Coupling',   6.00, 96.400, 0.000,  35.000, 1),
    (@CatBI40, N'BI-LG-020-S40', N'2" (50mm) B.I. Pipe Light Gauge Sch. 40',       N'Piece', N'2" (50 mm)',     N'Light Gauge Sch. 40', N'w/o Coupling',   6.00, 25.500, 0.000,  65.000, 1),
    (@CatBI40, N'BI-HG-020-S40', N'2" (50mm) B.I. Pipe Heavy Gauge Sch. 40',       N'Piece', N'2" (50 mm)',     N'Heavy Gauge Sch. 40', N'w/o Coupling',   6.00, 32.600, 0.000,  55.000, 1),
    (@CatBI40, N'BI-HG-040-S40', N'4" (100mm) B.I. Pipe Heavy Gauge Sch. 40',      N'Piece', N'4" (100 mm)',    N'Heavy Gauge Sch. 40', N'w/o Coupling',   6.00, 93.800, 0.000,  30.000, 1),
    (@CatSCR,  N'SCR-BLK-001',   N'Black Iron Pipe Offcuts & Rusted Scrap',        N'Kg',    N'Assorted',       N'Bulk / Scrap',        N'N/A',            NULL, NULL,   0.000, 500.000, 1),
    (@CatSCR,  N'SCR-GI-002',    N'Galvanized Pipe Off-Spec & Coil Scrap',         N'Kg',    N'Assorted',       N'Bulk / Scrap',        N'N/A',            NULL, NULL,   0.000, 400.000, 1);

DECLARE @Item1  INT = (SELECT ItemID FROM dbo.SteelItem WHERE ItemCode = N'GFT-020-S20');
DECLARE @Item2  INT = (SELECT ItemID FROM dbo.SteelItem WHERE ItemCode = N'GFT-040-S20');
DECLARE @Item3  INT = (SELECT ItemID FROM dbo.SteelItem WHERE ItemCode = N'BST-020-S20');
DECLARE @Item4  INT = (SELECT ItemID FROM dbo.SteelItem WHERE ItemCode = N'BST-040-S20');
DECLARE @Item5  INT = (SELECT ItemID FROM dbo.SteelItem WHERE ItemCode = N'GI-LG-015-S40');
DECLARE @Item6  INT = (SELECT ItemID FROM dbo.SteelItem WHERE ItemCode = N'GI-LG-020-S40');
DECLARE @Item7  INT = (SELECT ItemID FROM dbo.SteelItem WHERE ItemCode = N'GI-HG-040-S40');
DECLARE @Item8  INT = (SELECT ItemID FROM dbo.SteelItem WHERE ItemCode = N'BI-LG-020-S40');
DECLARE @Item9  INT = (SELECT ItemID FROM dbo.SteelItem WHERE ItemCode = N'BI-HG-020-S40');
DECLARE @Item10 INT = (SELECT ItemID FROM dbo.SteelItem WHERE ItemCode = N'BI-HG-040-S40');
DECLARE @Item11 INT = (SELECT ItemID FROM dbo.SteelItem WHERE ItemCode = N'SCR-BLK-001');
DECLARE @Item12 INT = (SELECT ItemID FROM dbo.SteelItem WHERE ItemCode = N'SCR-GI-002');

-- ----------------------------------------------------------------------------
-- 7.5 Seed Weekly Versioned VAT-Inclusive PriceList Entries (30 Rows)
-- Latest effective UnitPrice matches Mayer Steel's 02/27/18 Price List + Scrap.
-- ----------------------------------------------------------------------------
INSERT INTO dbo.PriceList (ItemID, UnitPrice, EffectiveDate, ApprovedBy, CreatedAt)
VALUES
    -- Historical baseline (-150 days)
    (@Item1,  1560.00, DATEADD(DAY, -150, @Today), @UserAdmin, DATEADD(DAY, -151, @Now)),
    (@Item2,  4180.00, DATEADD(DAY, -150, @Today), @UserAdmin, DATEADD(DAY, -151, @Now)),
    (@Item3,  1140.00, DATEADD(DAY, -150, @Today), @UserAdmin, DATEADD(DAY, -151, @Now)),
    (@Item4,  3150.00, DATEADD(DAY, -150, @Today), @UserAdmin, DATEADD(DAY, -151, @Now)),
    (@Item5,  1480.00, DATEADD(DAY, -150, @Today), @UserAdmin, DATEADD(DAY, -151, @Now)),
    (@Item6,  1995.00, DATEADD(DAY, -150, @Today), @UserAdmin, DATEADD(DAY, -151, @Now)),
    (@Item7,  6050.00, DATEADD(DAY, -150, @Today), @UserAdmin, DATEADD(DAY, -151, @Now)),
    (@Item8,  1490.00, DATEADD(DAY, -150, @Today), @UserAdmin, DATEADD(DAY, -151, @Now)),
    (@Item9,  1510.00, DATEADD(DAY, -150, @Today), @UserAdmin, DATEADD(DAY, -151, @Now)),
    (@Item10, 4820.00, DATEADD(DAY, -150, @Today), @UserAdmin, DATEADD(DAY, -151, @Now)),
    (@Item11,   44.00, DATEADD(DAY, -150, @Today), @UserAdmin, DATEADD(DAY, -151, @Now)),
    (@Item12,   50.00, DATEADD(DAY, -150, @Today), @UserAdmin, DATEADD(DAY, -151, @Now)),
    -- Weekly revisions (-21 days & -14 days)
    (@Item1,  1595.00, DATEADD(DAY,  -21, @Today), @UserAdmin, DATEADD(DAY,  -21, @Now)),
    (@Item1,  1615.00, DATEADD(DAY,  -14, @Today), @UserAdmin, DATEADD(DAY,  -14, @Now)),
    (@Item2,  4250.00, DATEADD(DAY,  -14, @Today), @UserAdmin, DATEADD(DAY,  -14, @Now)),
    (@Item3,  1175.00, DATEADD(DAY,  -14, @Today), @UserAdmin, DATEADD(DAY,  -14, @Now)),
    (@Item5,  1510.00, DATEADD(DAY,  -14, @Today), @UserAdmin, DATEADD(DAY,  -14, @Now)),
    (@Item6,  2045.00, DATEADD(DAY,  -14, @Today), @UserAdmin, DATEADD(DAY,  -14, @Now)),
    (@Item7,  6150.00, DATEADD(DAY,  -14, @Today), @UserAdmin, DATEADD(DAY,  -14, @Now)),
    (@Item10, 4910.00, DATEADD(DAY,  -14, @Today), @UserAdmin, DATEADD(DAY,  -14, @Now)),
    (@Item11,   46.00, DATEADD(DAY,  -14, @Today), @UserAdmin, DATEADD(DAY,  -14, @Now)),
    (@Item12,   52.00, DATEADD(DAY,  -14, @Today), @UserAdmin, DATEADD(DAY,  -14, @Now)),
    -- Current Weekly Approved Price List (-7 days, 12% VAT-Inclusive)
    (@Item1,  1630.00, DATEADD(DAY,   -7, @Today), @UserAdmin, DATEADD(DAY,   -7, @Now)),
    (@Item2,  4320.00, DATEADD(DAY,   -7, @Today), @UserAdmin, DATEADD(DAY,   -7, @Now)),
    (@Item3,  1198.00, DATEADD(DAY,   -7, @Today), @UserAdmin, DATEADD(DAY,   -7, @Now)),
    (@Item4,  3250.00, DATEADD(DAY,   -7, @Today), @UserAdmin, DATEADD(DAY,   -7, @Now)),
    (@Item5,  1540.00, DATEADD(DAY,   -7, @Today), @UserAdmin, DATEADD(DAY,   -7, @Now)),
    (@Item6,  2095.00, DATEADD(DAY,   -7, @Today), @UserAdmin, DATEADD(DAY,   -7, @Now)),
    (@Item7,  6249.00, DATEADD(DAY,   -7, @Today), @UserAdmin, DATEADD(DAY,   -7, @Now)),
    (@Item8,  1550.00, DATEADD(DAY,   -7, @Today), @UserAdmin, DATEADD(DAY,   -7, @Now)),
    (@Item9,  1570.00, DATEADD(DAY,   -7, @Today), @UserAdmin, DATEADD(DAY,   -7, @Now)),
    (@Item10, 4999.00, DATEADD(DAY,   -7, @Today), @UserAdmin, DATEADD(DAY,   -7, @Now)),
    (@Item11,   48.00, DATEADD(DAY,   -7, @Today), @UserAdmin, DATEADD(DAY,   -7, @Now)),
    (@Item12,   54.00, DATEADD(DAY,   -7, @Today), @UserAdmin, DATEADD(DAY,   -7, @Now));

DECLARE @Price1Old  INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item1  AND UnitPrice = 1560.00);
DECLARE @Price2Old  INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item2  AND UnitPrice = 4180.00);
DECLARE @Price3Old  INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item3  AND UnitPrice = 1140.00);
DECLARE @Price6Old  INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item6  AND UnitPrice = 1995.00);
DECLARE @Price7Old  INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item7  AND UnitPrice = 6050.00);

DECLARE @Price1Cur  INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item1  AND UnitPrice = 1630.00);
DECLARE @Price2Cur  INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item2  AND UnitPrice = 4320.00);
DECLARE @Price3Cur  INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item3  AND UnitPrice = 1198.00);
DECLARE @Price4Cur  INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item4  AND UnitPrice = 3250.00);
DECLARE @Price5Cur  INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item5  AND UnitPrice = 1540.00);
DECLARE @Price6Cur  INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item6  AND UnitPrice = 2095.00);
DECLARE @Price7Cur  INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item7  AND UnitPrice = 6249.00);
DECLARE @Price8Cur  INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item8  AND UnitPrice = 1550.00);
DECLARE @Price9Cur  INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item9  AND UnitPrice = 1570.00);
DECLARE @Price10Cur INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item10 AND UnitPrice = 4999.00);
DECLARE @Price11Cur INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item11 AND UnitPrice =   48.00);
DECLARE @Price12Cur INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item12 AND UnitPrice =   54.00);

-- ----------------------------------------------------------------------------
-- 7.6 Seed Customers (7 Philippine Clients: Hardware, Contractors, Government VAT-Exempt, Individual Buyer)
-- Demonstrates NULL CreditLimit ("No Fixed Limit" per V18) & optional limits + VAT-Exempt Government (V10)
-- ----------------------------------------------------------------------------
INSERT INTO dbo.Customer (CustomerCode, CustomerName, ContactPerson, ContactNumber, Email, [Address], TIN, CreditTermDays, CreditLimit, IsVATExempt, IsActive)
VALUES
    (N'CUST-0001', N'Valenzuela Metro Hardware & Steel Trading',          N'Arnel P. Bautista',         N'+63 917 512 4081', N'purchasing@valenzuelametro.ph',  N'88 MacArthur Hwy, Karuhatan, Valenzuela City',           N'214-882-310-000',  0,       NULL, 0, 1),
    (N'CUST-0002', N'NorthLuzon Builders & Industrial Corp.',             N'Engr. Ramon T. Aquino',     N'+63 917 624 8819', N'procurement@northluzonbuild.ph', N'Lot 14 Sterling Industrial Park, Meycauayan, Bulacan',   N'402-119-745-000', 15, 1000000.00, 0, 1),
    (N'CUST-0003', N'Sta. Maria Steel & Hardware Supply Inc.',            N'Teresita L. Navarro',       N'+63 918 335 7920', N'ap@stamariasteelsupply.ph',      N'Brgy. Pulong Buhangin, Sta. Maria, Bulacan',             N'319-554-608-000', 30,       NULL, 0, 1),
    (N'CUST-0004', N'Caloocan Infrastructure & Piping Corp.',             N'Victorino G. Delos Reyes',  N'+63 917 801 4456', N'finance@caloocanpiping.ph',      N'421 Rizal Ave Ext, Grace Park, Caloocan City',           N'198-741-223-000', 30, 2500000.00, 0, 1),
    (N'CUST-0005', N'DPWH Region III — Bulacan Flood Control Project',    N'Engr. Lourdes M. Pascual',  N'+63 917 944 1205', N'procurement@dpwh-r3bulacan.gov.ph', N'Tikay, Malolos City, Bulacan (Gov. VAT-Exempt)',      N'000-708-412-000', 60,       NULL, 1, 1),
    (N'CUST-0006', N'Quezon City Prime Contractors Inc.',                 N'Engr. Eduardo S. Tan',      N'+63 917 770 3314', N'billing@qcprimecontractors.ph',  N'115 Mindanao Ave, Project 6, Quezon City',               N'275-409-512-000', 60, 3000000.00, 0, 1),
    (N'CUST-0007', N'Engr. Mateo C. Soriano (Individual Buyer)',          N'Mateo C. Soriano',          N'+63 917 402 8891', N'mateo.soriano@gmail.com',        N'24 Maysan Rd, Brgy. Maysan, Valenzuela City',            N'451-320-118-000',  0,       NULL, 0, 1);

DECLARE @Cust1 INT = (SELECT CustomerID FROM dbo.Customer WHERE CustomerCode = N'CUST-0001');
DECLARE @Cust2 INT = (SELECT CustomerID FROM dbo.Customer WHERE CustomerCode = N'CUST-0002');
DECLARE @Cust3 INT = (SELECT CustomerID FROM dbo.Customer WHERE CustomerCode = N'CUST-0003');
DECLARE @Cust4 INT = (SELECT CustomerID FROM dbo.Customer WHERE CustomerCode = N'CUST-0004');
DECLARE @Cust5 INT = (SELECT CustomerID FROM dbo.Customer WHERE CustomerCode = N'CUST-0005');
DECLARE @Cust6 INT = (SELECT CustomerID FROM dbo.Customer WHERE CustomerCode = N'CUST-0006');
DECLARE @Cust7 INT = (SELECT CustomerID FROM dbo.Customer WHERE CustomerCode = N'CUST-0007');

-- ----------------------------------------------------------------------------
-- 7.7 Seed StockBatches (17 Batches across 12 Items) & Initial Stock-In Movements
-- Triggers trg_InventoryMovement_UpdateStock in set-based mode to set StockQty
-- ----------------------------------------------------------------------------
INSERT INTO dbo.StockBatch (ItemID, BatchNo, SourceType, QuantityKg, RemainingKg, DateRecorded)
VALUES
    (@Item1,  N'B-2026-0001', N'Produced',  120.000,  120.000, DATEADD(DAY, -150, @Now)),
    (@Item1,  N'B-2026-0002', N'Produced',  180.000,  180.000, DATEADD(DAY,  -45, @Now)),
    (@Item2,  N'B-2026-0003', N'Produced',   80.000,   80.000, DATEADD(DAY, -145, @Now)),
    (@Item2,  N'B-2026-0004', N'Produced',  120.000,  120.000, DATEADD(DAY,  -40, @Now)),
    (@Item3,  N'B-2026-0005', N'Produced',  250.000,  250.000, DATEADD(DAY, -140, @Now)),
    (@Item4,  N'B-2026-0006', N'Produced',  160.000,  160.000, DATEADD(DAY, -110, @Now)),
    (@Item5,  N'B-2026-0007', N'Produced',  120.000,  120.000, DATEADD(DAY, -105, @Now)),
    (@Item6,  N'B-2026-0008', N'Produced',  150.000,  150.000, DATEADD(DAY, -100, @Now)),
    (@Item6,  N'B-2026-0009', N'Produced',  150.000,  150.000, DATEADD(DAY,  -30, @Now)),
    (@Item7,  N'B-2026-0010', N'Produced',  120.000,  120.000, DATEADD(DAY,  -95, @Now)),
    (@Item8,  N'B-2026-0011', N'Produced',  220.000,  220.000, DATEADD(DAY,  -90, @Now)),
    (@Item9,  N'B-2026-0012', N'Produced',  180.000,  180.000, DATEADD(DAY,  -85, @Now)),
    (@Item10, N'B-2026-0013', N'Produced',  110.000,  110.000, DATEADD(DAY,  -80, @Now)),
    (@Item11, N'B-2026-0014', N'Received', 1800.000, 1800.000, DATEADD(DAY,  -75, @Now)),
    (@Item1,  N'B-2026-0015', N'Produced',  100.000,  100.000, DATEADD(DAY,  -10, @Now)),
    (@Item11, N'B-2026-0016', N'Produced', 1200.000, 1200.000, DATEADD(DAY,  -25, @Now)),
    (@Item12, N'B-2026-0017', N'Produced',  680.000,  680.000, DATEADD(DAY,  -60, @Now));

-- Single set-based multi-row insert populates SteelItem.StockQty cleanly
INSERT INTO dbo.InventoryMovement (ItemID, BatchID, MovementType, QuantityKg, Reason, ReferenceNo, MovedBy, MovedAt)
SELECT
    b.ItemID,
    b.BatchID,
    CASE b.SourceType
        WHEN N'Received' THEN N'Receive'
        WHEN N'Produced' THEN N'Produce'
    END,
    b.QuantityKg,
    NULL,
    b.BatchNo,
    @UserWarehouse,
    b.DateRecorded
FROM dbo.StockBatch AS b;

-- Realistic negative stock adjustment on B-2026-0014 (keeps StockQty == SUM(RemainingKg))
DECLARE @Batch14 INT = (SELECT BatchID FROM dbo.StockBatch WHERE BatchNo = N'B-2026-0014');
UPDATE dbo.StockBatch
SET RemainingKg = RemainingKg - 45.500
WHERE BatchID = @Batch14;

INSERT INTO dbo.InventoryMovement (ItemID, BatchID, MovementType, QuantityKg, Reason, ReferenceNo, MovedBy, MovedAt)
VALUES (@Item11, @Batch14, N'Adjust', -45.500, N'Physical cycle count reconciliation - scrap yard weighbridge variance', N'ADJ-2026-0001', @UserWarehouse, DATEADD(DAY, -20, @Now));
DECLARE @AdjMov1 INT = SCOPE_IDENTITY();

-- Rusted / Failed QA pipe downgrade reclassified into sellable Scrap Steel (Kg) FIFO batch
-- 5 pcs of BST-020-S20 (17.500 kg/pc = 87.500 kg) deducted from B-2026-0005 & stocked into B-2026-0018 (SCR-BLK-001)
DECLARE @Batch5 INT = (SELECT BatchID FROM dbo.StockBatch WHERE BatchNo = N'B-2026-0005');
UPDATE dbo.StockBatch
SET RemainingKg = RemainingKg - 5.000
WHERE BatchID = @Batch5;

INSERT INTO dbo.InventoryMovement (ItemID, BatchID, MovementType, QuantityKg, Reason, ReferenceNo, MovedBy, MovedAt)
VALUES (@Item3, @Batch5, N'Adjust', -5.000, N'Rusted / Failed QA — Reclassified to Scrap (5 pcs -> 87.500 kg SCR-BLK-001)', N'ADJ-2026-0002', @UserWarehouse, DATEADD(DAY, -12, @Now));
DECLARE @AdjMov2 INT = SCOPE_IDENTITY();

INSERT INTO dbo.StockBatch (ItemID, BatchNo, SourceType, QuantityKg, RemainingKg, DateRecorded)
VALUES (@Item11, N'B-2026-0018', N'Produced', 87.500, 87.500, DATEADD(DAY, -12, @Now));
DECLARE @Batch18 INT = SCOPE_IDENTITY();

INSERT INTO dbo.InventoryMovement (ItemID, BatchID, MovementType, QuantityKg, Reason, ReferenceNo, MovedBy, MovedAt)
VALUES (@Item11, @Batch18, N'Adjust', 87.500, N'Reclassified from rusted / QA-rejected BST-020-S20 (5 pcs @ 17.500 kg/pc)', N'ADJ-2026-0002', @UserWarehouse, DATEADD(DAY, -12, @Now));

-- ----------------------------------------------------------------------------
-- 7.8 Seed CustomerOrders, OrderItems, WarehouseReleases & ReleaseItems
-- Exercises FIFO splitting, DiscountPct (V5), Partial Deliveries (V15), & Alerts!
-- ----------------------------------------------------------------------------
DECLARE @PrimaryBatchID INT;

-- ORDER 1 (Invoiced -> INV-2026-0001 | Paid in Full via Bank Transfer + 1% EWT on Invoice)
INSERT INTO dbo.CustomerOrder (OrderNo, CustomerID, OrderDate, FulfillmentType, [Status], DeliveryAddress, SalesmanName, CreatedBy, ConfirmedAt)
VALUES (N'ORD-2026-0001', @Cust3, DATEADD(DAY, -62, @Today), N'Delivery', N'Invoiced', NULL, N'Carlo M. Dela Cruz', @UserBilling, DATEADD(DAY, -60, @Now));
DECLARE @Ord1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedQty, DiscountPct, PriceID, PriceSelectedBy)
VALUES (@Ord1, @Item1, 100.000, 0.00, @Price1Old, @UserBilling);
DECLARE @OI1_1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.WarehouseRelease (OrderID, ReleaseDate, DeliveryReceiptNo, ReleasedBy)
VALUES (@Ord1, DATEADD(DAY, -61, @Now), N'DR-2026-0001', @UserWarehouse);
DECLARE @Rel1 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item1, 100.000, N'Release', N'DR-2026-0001', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel1, @OI1_1, @PrimaryBatchID, 100.000, 100.000, 100.000, 0);
DECLARE @RI1_1 INT = SCOPE_IDENTITY();

-- ORDER 2 (Invoiced -> INV-2026-0002 | Overdue 109d [90+ Days]; 5% Negotiated Discount; FIFO Multi-Batch Split!)
INSERT INTO dbo.CustomerOrder (OrderNo, CustomerID, OrderDate, FulfillmentType, [Status], DeliveryAddress, SalesmanName, CreatedBy, ConfirmedAt)
VALUES (N'ORD-2026-0002', @Cust4, DATEADD(DAY, -140, @Today), N'Delivery', N'Invoiced', N'Jobsite: NLEX Valenzuela Warehouse Gate 4, Brgy. Canumay East, Valenzuela City', N'Jennylyn R. Bautista', @UserBilling, DATEADD(DAY, -138, @Now));
DECLARE @Ord2 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedQty, DiscountPct, PriceID, PriceSelectedBy)
VALUES (@Ord2, @Item1, 60.000, 5.00, @Price1Old, @UserBilling);
DECLARE @OI2_1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedQty, DiscountPct, PriceID, PriceSelectedBy)
VALUES (@Ord2, @Item2, 30.000, 0.00, @Price2Old, @UserBilling);
DECLARE @OI2_2 INT = SCOPE_IDENTITY();

INSERT INTO dbo.WarehouseRelease (OrderID, ReleaseDate, DeliveryReceiptNo, ReleasedBy)
VALUES (@Ord2, DATEADD(DAY, -139, @Now), N'DR-2026-0002', @UserWarehouse);
DECLARE @Rel2 INT = SCOPE_IDENTITY();

-- Splits across B-2026-0001 (20 pcs -> depleted) and B-2026-0002 (40 pcs -> 140 remaining)
INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item1, 60.000, N'Release', N'DR-2026-0002', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel2, @OI2_1, @PrimaryBatchID, 60.000, 60.000, 60.000, 0);
DECLARE @RI2_1 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item2, 30.000, N'Release', N'DR-2026-0002', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel2, @OI2_2, @PrimaryBatchID, 30.000, 30.000, 30.000, 0);
DECLARE @RI2_2 INT = SCOPE_IDENTITY();

-- ORDER 3 (Invoiced -> INV-2026-0003 | Government VAT-Exempt [V10], 1% EWT, Overdue 74d [61-90 Days], Resolved Dispute + Credit Memo)
INSERT INTO dbo.CustomerOrder (OrderNo, CustomerID, OrderDate, FulfillmentType, [Status], DeliveryAddress, SalesmanName, CreatedBy, ConfirmedAt)
VALUES (N'ORD-2026-0003', @Cust5, DATEADD(DAY, -135, @Today), N'Delivery', N'Invoiced', N'DPWH Flood Control Staging Yard, Bocaue Riverfront, Bulacan', N'Carlo M. Dela Cruz', @UserBilling, DATEADD(DAY, -133, @Now));
DECLARE @Ord3 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedQty, DiscountPct, PriceID, PriceSelectedBy)
VALUES (@Ord3, @Item7, 40.000, 0.00, @Price7Old, @UserBilling);
DECLARE @OI3_1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.WarehouseRelease (OrderID, ReleaseDate, DeliveryReceiptNo, ReleasedBy)
VALUES (@Ord3, DATEADD(DAY, -134, @Now), N'DR-2026-0003', @UserWarehouse);
DECLARE @Rel3 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item7, 40.000, N'Release', N'DR-2026-0003', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel3, @OI3_1, @PrimaryBatchID, 40.000, 40.000, 40.000, 0);
DECLARE @RI3_1 INT = SCOPE_IDENTITY();

-- ORDER 4 (Invoiced -> INV-2026-0004 | Overdue 45d [31-60 Days], 2% Discount, Open Price Dispute)
INSERT INTO dbo.CustomerOrder (OrderNo, CustomerID, OrderDate, FulfillmentType, [Status], DeliveryAddress, SalesmanName, CreatedBy, ConfirmedAt)
VALUES (N'ORD-2026-0004', @Cust3, DATEADD(DAY, -76, @Today), N'Delivery', N'Invoiced', NULL, N'Jennylyn R. Bautista', @UserBilling, DATEADD(DAY, -74, @Now));
DECLARE @Ord4 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedQty, DiscountPct, PriceID, PriceSelectedBy)
VALUES (@Ord4, @Item6, 60.000, 2.00, @Price6Old, @UserBilling);
DECLARE @OI4_1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedQty, DiscountPct, PriceID, PriceSelectedBy)
VALUES (@Ord4, @Item3, 50.000, 0.00, @Price3Old, @UserBilling);
DECLARE @OI4_2 INT = SCOPE_IDENTITY();

INSERT INTO dbo.WarehouseRelease (OrderID, ReleaseDate, DeliveryReceiptNo, ReleasedBy)
VALUES (@Ord4, DATEADD(DAY, -75, @Now), N'DR-2026-0004', @UserWarehouse);
DECLARE @Rel4 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item6, 60.000, N'Release', N'DR-2026-0004', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel4, @OI4_1, @PrimaryBatchID, 60.000, 60.000, 60.000, 0);
DECLARE @RI4_1 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item3, 50.000, N'Release', N'DR-2026-0004', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel4, @OI4_2, @PrimaryBatchID, 50.000, 50.000, 50.000, 0);
DECLARE @RI4_2 INT = SCOPE_IDENTITY();

-- ORDER 5 (Invoiced -> INV-2026-0005 | Overdue 13d [1-30 Days], Debit Memo; drops GI-LG-015-S40 to LowStock #1 in pcs!)
INSERT INTO dbo.CustomerOrder (OrderNo, CustomerID, OrderDate, FulfillmentType, [Status], DeliveryAddress, SalesmanName, CreatedBy, ConfirmedAt)
VALUES (N'ORD-2026-0005', @Cust2, DATEADD(DAY, -29, @Today), N'Pickup', N'Invoiced', NULL, N'Carlo M. Dela Cruz', @UserBilling, DATEADD(DAY, -27, @Now));
DECLARE @Ord5 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedQty, DiscountPct, PriceID, PriceSelectedBy)
VALUES (@Ord5, @Item5, 65.000, 0.00, @Price5Cur, @UserBilling);
DECLARE @OI5_1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.WarehouseRelease (OrderID, ReleaseDate, DeliveryReceiptNo, ReleasedBy)
VALUES (@Ord5, DATEADD(DAY, -28, @Now), N'DR-2026-0005', @UserWarehouse);
DECLARE @Rel5 INT = SCOPE_IDENTITY();

-- Deducts 65 pcs from B-2026-0007 (120 -> 55 pcs <= 80 pcs reorder => triggers LowStock notification #1 in pcs!)
INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item5, 65.000, N'Release', N'DR-2026-0005', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel5, @OI5_1, @PrimaryBatchID, 65.000, 65.000, 65.000, 0);
DECLARE @RI5_1 INT = SCOPE_IDENTITY();

-- ORDER 6 (Confirmed — PARTIAL DELIVERY DEMO [V15]: TWO WarehouseReleases on ONE Order!)
--   DR #1 (DR-2026-0006A): Already invoiced as INV-2026-0006 (Current, Partially Paid + 1% EWT)
--   DR #2 (DR-2026-0006B): Verified & READY to invoice as a 2nd Sales Invoice on ORD-2026-0006!
INSERT INTO dbo.CustomerOrder (OrderNo, CustomerID, OrderDate, FulfillmentType, [Status], DeliveryAddress, SalesmanName, CreatedBy, ConfirmedAt)
VALUES (N'ORD-2026-0006', @Cust6, DATEADD(DAY, -17, @Today), N'Delivery', N'Confirmed', N'Jobsite: QC Commonwealth Commercial Complex, Gate 2, Quezon City', N'Jennylyn R. Bautista', @UserBilling, DATEADD(DAY, -15, @Now));
DECLARE @Ord6 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedQty, DiscountPct, PriceID, PriceSelectedBy)
VALUES (@Ord6, @Item8, 80.000, 3.00, @Price8Cur, @UserBilling);
DECLARE @OI6_1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedQty, DiscountPct, PriceID, PriceSelectedBy)
VALUES (@Ord6, @Item10, 40.000, 3.00, @Price10Cur, @UserBilling);
DECLARE @OI6_2 INT = SCOPE_IDENTITY();

-- Partial Delivery Release #1 (DR-2026-0006A -> Invoiced as INV-2026-0006)
INSERT INTO dbo.WarehouseRelease (OrderID, ReleaseDate, DeliveryReceiptNo, ReleasedBy)
VALUES (@Ord6, DATEADD(DAY, -16, @Now), N'DR-2026-0006A', @UserWarehouse);
DECLARE @Rel6A INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item8, 50.000, N'Release', N'DR-2026-0006A', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel6A, @OI6_1, @PrimaryBatchID, 50.000, 50.000, 50.000, 0);
DECLARE @RI6A_1 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item10, 20.000, N'Release', N'DR-2026-0006A', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel6A, @OI6_2, @PrimaryBatchID, 20.000, 20.000, 20.000, 0);
DECLARE @RI6A_2 INT = SCOPE_IDENTITY();

-- Partial Delivery Release #2 (DR-2026-0006B -> Verified & Ready to Invoice!)
INSERT INTO dbo.WarehouseRelease (OrderID, ReleaseDate, DeliveryReceiptNo, ReleasedBy)
VALUES (@Ord6, DATEADD(DAY, -3, @Now), N'DR-2026-0006B', @UserWarehouse);
DECLARE @Rel6B INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item8, 30.000, N'Release', N'DR-2026-0006B', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel6B, @OI6_1, @PrimaryBatchID, 30.000, 30.000, 30.000, 0);

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item10, 20.000, N'Release', N'DR-2026-0006B', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel6B, @OI6_2, @PrimaryBatchID, 20.000, 20.000, 20.000, 0);

-- ORDER 7 (Confirmed — Verified & Ready for Invoice Generation)
INSERT INTO dbo.CustomerOrder (OrderNo, CustomerID, OrderDate, FulfillmentType, [Status], DeliveryAddress, SalesmanName, CreatedBy, ConfirmedAt)
VALUES (N'ORD-2026-0007', @Cust4, DATEADD(DAY, -4, @Today), N'Delivery', N'Confirmed', N'Jobsite: NLEX Valenzuela Warehouse Gate 4', N'Carlo M. Dela Cruz', @UserBilling, DATEADD(DAY, -2, @Now));
DECLARE @Ord7 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedQty, DiscountPct, PriceID, PriceSelectedBy)
VALUES (@Ord7, @Item4, 35.000, 2.50, @Price4Cur, @UserBilling);
DECLARE @OI7_1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.WarehouseRelease (OrderID, ReleaseDate, DeliveryReceiptNo, ReleasedBy)
VALUES (@Ord7, DATEADD(DAY, -3, @Now), N'DR-2026-0007', @UserWarehouse);
DECLARE @Rel7 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item4, 35.000, N'Release', N'DR-2026-0007', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel7, @OI7_1, @PrimaryBatchID, 35.000, 35.000, 35.000, 0);

-- ORDER 8 (Verified — Kg Scrap Order Verified, Awaiting Billing Confirmation)
INSERT INTO dbo.CustomerOrder (OrderNo, CustomerID, OrderDate, FulfillmentType, [Status], DeliveryAddress, SalesmanName, CreatedBy, ConfirmedAt)
VALUES (N'ORD-2026-0008', @Cust6, DATEADD(DAY, -3, @Today), N'Pickup', N'Verified', NULL, N'Jennylyn R. Bautista', @UserBilling, NULL);
DECLARE @Ord8 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedQty, DiscountPct, PriceID, PriceSelectedBy)
VALUES (@Ord8, @Item11, 450.000, 0.00, @Price11Cur, @UserBilling);
DECLARE @OI8_1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.WarehouseRelease (OrderID, ReleaseDate, DeliveryReceiptNo, ReleasedBy)
VALUES (@Ord8, DATEADD(DAY, -2, @Now), N'DR-2026-0008', @UserWarehouse);
DECLARE @Rel8 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item11, 450.000, N'Release', N'DR-2026-0008', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel8, @OI8_1, @PrimaryBatchID, 450.000, 450.000, 450.000, 0);

-- ORDER 9 (Released — FLAGGED QUANTITY MISMATCH + WeightMismatch Notification for Billing Clerk!)
INSERT INTO dbo.CustomerOrder (OrderNo, CustomerID, OrderDate, FulfillmentType, [Status], DeliveryAddress, SalesmanName, CreatedBy, ConfirmedAt)
VALUES (N'ORD-2026-0009', @Cust2, DATEADD(DAY, -2, @Today), N'Delivery', N'Released', NULL, N'Carlo M. Dela Cruz', @UserBilling, NULL);
DECLARE @Ord9 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedQty, DiscountPct, PriceID, PriceSelectedBy)
VALUES (@Ord9, @Item6, 40.000, 0.00, @Price6Cur, @UserBilling);
DECLARE @OI9_1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.WarehouseRelease (OrderID, ReleaseDate, DeliveryReceiptNo, ReleasedBy)
VALUES (@Ord9, DATEADD(DAY, -1, @Now), N'DR-2026-0009', @UserWarehouse);
DECLARE @Rel9 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item6, 42.000, N'Release', N'DR-2026-0009', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel9, @OI9_1, @PrimaryBatchID, 42.000, 40.000, NULL, 1);

INSERT INTO dbo.[Notification] (RoleID, NotificationType, ItemID, ReleaseID, [Message], IsRead, CreatedAt)
VALUES (
    @RoleBilling,
    N'WeightMismatch',
    @Item6,
    @Rel9,
    N'Quantity mismatch flagged on DR-2026-0009 (ORD-2026-0009): Reported 42 pcs vs Delivery Receipt 40 pcs (-2 pcs variance) for GI-LG-020-S40.',
    0,
    DATEADD(HOUR, -18, @Now)
);

-- ORDER 10 (Pending — Awaiting Warehouse Release)
INSERT INTO dbo.CustomerOrder (OrderNo, CustomerID, OrderDate, FulfillmentType, [Status], DeliveryAddress, SalesmanName, CreatedBy, ConfirmedAt)
VALUES (N'ORD-2026-0010', @Cust3, @Today, N'Delivery', N'Pending', N'Warehouse Annex B, Gov. Fortunato Halili Ave., Sta. Maria, Bulacan', N'Jennylyn R. Bautista', @UserBilling, NULL);
DECLARE @Ord10 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedQty, DiscountPct, PriceID, PriceSelectedBy)
VALUES
    (@Ord10, @Item1, 50.000, 3.00, @Price1Cur, @UserBilling),
    (@Ord10, @Item9, 40.000, 0.00, @Price9Cur, @UserBilling);

-- ----------------------------------------------------------------------------
-- 7.9 Seed POS Sales & SaleItems (12% VAT-Inclusive; Piece Pipe + Kg Scrap + Credit POS)
-- ----------------------------------------------------------------------------

-- SALE 1: Cash POS Walk-In Sales Invoice (10 pcs BI-HG-020-S40 @ 1,570.00 = 15,700.00 VAT-inc)
INSERT INTO dbo.Sale (ReceiptNo, CustomerID, WalkInCustomerName, SalesmanName, SaleDate, PaymentMethod, PaymentReference, Subtotal, VATRate, VATAmount, TotalAmount, WithholdingTax, AmountTendered, ChangeAmount, ProcessedBy)
VALUES (N'SI-POS-2026-0001', NULL, N'Engr. Marco Villanueva', N'Carlo M. Dela Cruz', DATEADD(DAY, -8, @Now), N'Cash', NULL, 14017.86, 12.00, 1682.14, 15700.00, 0.00, 16000.00, 300.00, @UserBilling);
DECLARE @Sale1 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item9, 10.000, N'Sale', N'SI-POS-2026-0001', @UserBilling, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.SaleItem (SaleID, ItemID, BatchID, PriceID, WeightKg, UnitPrice, LineTotal)
VALUES (@Sale1, @Item9, @PrimaryBatchID, @Price9Cur, 10.000, 1570.00, 15700.00);

-- SALE 2: GCash/Maya POS Sales Invoice of Kg Scrap (350 kg SCR-GI-002 @ 54.00 = 18,900.00 VAT-inc)
-- Drops SCR-GI-002 from 680.000 kg -> 330.000 kg <= 400.000 kg reorder => triggers LowStock #2 in kg!
INSERT INTO dbo.Sale (ReceiptNo, CustomerID, WalkInCustomerName, SalesmanName, SaleDate, PaymentMethod, PaymentReference, Subtotal, VATRate, VATAmount, TotalAmount, WithholdingTax, AmountTendered, ChangeAmount, ProcessedBy)
VALUES (N'SI-POS-2026-0002', @Cust1, NULL, N'Jennylyn R. Bautista', DATEADD(DAY, -6, @Now), N'GCash/Maya', N'GCASH-2026-883412', 16875.00, 12.00, 2025.00, 18900.00, 0.00, 18900.00, 0.00, @UserBilling);
DECLARE @Sale2 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item12, 350.000, N'Sale', N'SI-POS-2026-0002', @UserBilling, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.SaleItem (SaleID, ItemID, BatchID, PriceID, WeightKg, UnitPrice, LineTotal)
VALUES (@Sale2, @Item12, @PrimaryBatchID, @Price12Cur, 350.000, 54.00, 18900.00);

-- SALE 3: Credit POS Sales Invoice (Mixed Piece + Kg Cart -> Linked to INV-2026-0007 via SaleID with 1% EWT!)
-- 20 pcs GFT-020-S20 (32,600.00) + 200 kg SCR-BLK-001 (9,600.00) = 42,200.00 VAT-inc
INSERT INTO dbo.Sale (ReceiptNo, CustomerID, WalkInCustomerName, SalesmanName, SaleDate, PaymentMethod, PaymentReference, Subtotal, VATRate, VATAmount, TotalAmount, WithholdingTax, AmountTendered, ChangeAmount, ProcessedBy)
VALUES (N'SI-POS-2026-0003', @Cust2, NULL, N'Carlo M. Dela Cruz', DATEADD(DAY, -5, @Now), N'Credit', N'CR-AUTH-2026-03', 37678.57, 12.00, 4521.43, 42200.00, 376.79, NULL, NULL, @UserBilling);
DECLARE @Sale3 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item1, 20.000, N'Sale', N'SI-POS-2026-0003', @UserBilling, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.SaleItem (SaleID, ItemID, BatchID, PriceID, WeightKg, UnitPrice, LineTotal)
VALUES (@Sale3, @Item1, @PrimaryBatchID, @Price1Cur, 20.000, 1630.00, 32600.00);

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item11, 200.000, N'Sale', N'SI-POS-2026-0003', @UserBilling, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.SaleItem (SaleID, ItemID, BatchID, PriceID, WeightKg, UnitPrice, LineTotal)
VALUES (@Sale3, @Item11, @PrimaryBatchID, @Price11Cur, 200.000, 48.00, 9600.00);

-- ----------------------------------------------------------------------------
-- 7.10 Seed Sales Invoices, InvoiceLines & Optional Charges (7 Invoices, 100% Exact v2 Math)
-- 12% VAT-Inclusive (V8), 0% VAT-Exempt Government (V10), 1% EWT Goods on Invoice (V11),
-- ReleaseID 1-to-1 per DR (V15), DueDate = DRDate + CreditTermDays (V16),
-- plus OrderID+ReleaseID XOR SaleID!
-- ----------------------------------------------------------------------------

-- INV-2026-0001 (Ord1 / DR-2026-0001 | Cust3, 30d, 12% VAT-Inc, 1% EWT | Paid)
INSERT INTO dbo.Invoice (InvoiceNo, CustomerID, OrderID, ReleaseID, SaleID, DRDate, InvoiceDate, DueDate, DeliveryAddress, SalesmanName, Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, WithholdingTax, IssuedBy)
VALUES (N'INV-2026-0001', @Cust3, @Ord1, @Rel1, NULL, DATEADD(DAY, -61, @Today), DATEADD(DAY, -60, @Today), DATEADD(DAY, -31, @Today), NULL, N'Carlo M. Dela Cruz', 139285.71, 0.00, 12.00, 16714.29, 156000.00, 1392.86, @UserBilling);
DECLARE @Inv1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.InvoiceLine (InvoiceID, ItemID, ReleaseItemID, PriceID, Quantity, UnitPrice, LineTotal)
VALUES (@Inv1, @Item1, @RI1_1, @Price1Old, 100.000, 1560.00, 156000.00);

-- INV-2026-0002 (Ord2 / DR-2026-0002 | Cust4, 30d, 12% VAT-Inc, 5% Discount on Line 1 | Overdue 109d [90+ Days])
INSERT INTO dbo.Invoice (InvoiceNo, CustomerID, OrderID, ReleaseID, SaleID, DRDate, InvoiceDate, DueDate, DeliveryAddress, SalesmanName, Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, WithholdingTax, IssuedBy)
VALUES (N'INV-2026-0002', @Cust4, @Ord2, @Rel2, NULL, DATEADD(DAY, -139, @Today), DATEADD(DAY, -138, @Today), DATEADD(DAY, -109, @Today), N'Jobsite: NLEX Valenzuela Warehouse Gate 4, Brgy. Canumay East, Valenzuela City', N'Jennylyn R. Bautista', 193589.29, 2500.00, 12.00, 23230.71, 216820.00, 0.00, @UserBilling);
DECLARE @Inv2 INT = SCOPE_IDENTITY();

INSERT INTO dbo.InvoiceLine (InvoiceID, ItemID, ReleaseItemID, PriceID, Quantity, UnitPrice, LineTotal)
VALUES
    (@Inv2, @Item1, @RI2_1, @Price1Old, 60.000, 1482.00,  88920.00),
    (@Inv2, @Item2, @RI2_2, @Price2Old, 30.000, 4180.00, 125400.00);

INSERT INTO dbo.InvoiceCharge (InvoiceID, ChargeType, [Description], Amount)
VALUES (@Inv2, N'Handling', N'Overhead crane loading and steel bundle strapping', 2500.00);

-- INV-2026-0003 (Ord3 / DR-2026-0003 | Cust5 DPWH Government 0% VAT-Exempt, 60d, 1% EWT | Overdue 74d [61-90 Days])
INSERT INTO dbo.Invoice (InvoiceNo, CustomerID, OrderID, ReleaseID, SaleID, DRDate, InvoiceDate, DueDate, DeliveryAddress, SalesmanName, Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, WithholdingTax, IssuedBy)
VALUES (N'INV-2026-0003', @Cust5, @Ord3, @Rel3, NULL, DATEADD(DAY, -134, @Today), DATEADD(DAY, -133, @Today), DATEADD(DAY, -74, @Today), N'DPWH Flood Control Staging Yard, Bocaue Riverfront, Bulacan', N'Carlo M. Dela Cruz', 242000.00, 0.00, 0.00, 0.00, 242000.00, 2420.00, @UserBilling);
DECLARE @Inv3 INT = SCOPE_IDENTITY();

INSERT INTO dbo.InvoiceLine (InvoiceID, ItemID, ReleaseItemID, PriceID, Quantity, UnitPrice, LineTotal)
VALUES (@Inv3, @Item7, @RI3_1, @Price7Old, 40.000, 6050.00, 242000.00);

-- INV-2026-0004 (Ord4 / DR-2026-0004 | Cust3, 30d, 12% VAT-Inc, 2% Discount on Line 1 | Overdue 45d [31-60 Days], Open Dispute)
INSERT INTO dbo.Invoice (InvoiceNo, CustomerID, OrderID, ReleaseID, SaleID, DRDate, InvoiceDate, DueDate, DeliveryAddress, SalesmanName, Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, WithholdingTax, IssuedBy)
VALUES (N'INV-2026-0004', @Cust3, @Ord4, @Rel4, NULL, DATEADD(DAY, -75, @Today), DATEADD(DAY, -74, @Today), DATEADD(DAY, -45, @Today), NULL, N'Jennylyn R. Bautista', 155630.36, 0.00, 12.00, 18675.64, 174306.00, 0.00, @UserBilling);
DECLARE @Inv4 INT = SCOPE_IDENTITY();

INSERT INTO dbo.InvoiceLine (InvoiceID, ItemID, ReleaseItemID, PriceID, Quantity, UnitPrice, LineTotal)
VALUES
    (@Inv4, @Item6, @RI4_1, @Price6Old, 60.000, 1955.10, 117306.00),
    (@Inv4, @Item3, @RI4_2, @Price3Old, 50.000, 1140.00,  57000.00);

-- INV-2026-0005 (Ord5 / DR-2026-0005 | Cust2, 15d, 12% VAT-Inc | Overdue 13d [1-30 Days], Debit Memo)
INSERT INTO dbo.Invoice (InvoiceNo, CustomerID, OrderID, ReleaseID, SaleID, DRDate, InvoiceDate, DueDate, DeliveryAddress, SalesmanName, Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, WithholdingTax, IssuedBy)
VALUES (N'INV-2026-0005', @Cust2, @Ord5, @Rel5, NULL, DATEADD(DAY, -28, @Today), DATEADD(DAY, -27, @Today), DATEADD(DAY, -13, @Today), NULL, N'Carlo M. Dela Cruz', 90982.14, 1800.00, 12.00, 10917.86, 101900.00, 0.00, @UserBilling);
DECLARE @Inv5 INT = SCOPE_IDENTITY();

INSERT INTO dbo.InvoiceLine (InvoiceID, ItemID, ReleaseItemID, PriceID, Quantity, UnitPrice, LineTotal)
VALUES (@Inv5, @Item5, @RI5_1, @Price5Cur, 65.000, 1540.00, 100100.00);

INSERT INTO dbo.InvoiceCharge (InvoiceID, ChargeType, [Description], Amount)
VALUES (@Inv5, N'Service', N'Custom pipe end threading and beveling', 1800.00);

-- INV-2026-0006 (Ord6 / Partial DR #1 DR-2026-0006A | Cust6, 60d, 12% VAT-Inc, 3% Discount, 1% EWT | Current, Partially Paid)
INSERT INTO dbo.Invoice (InvoiceNo, CustomerID, OrderID, ReleaseID, SaleID, DRDate, InvoiceDate, DueDate, DeliveryAddress, SalesmanName, Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, WithholdingTax, IssuedBy)
VALUES (N'INV-2026-0006', @Cust6, @Ord6, @Rel6A, NULL, DATEADD(DAY, -16, @Today), DATEADD(DAY, -15, @Today), DATEADD(DAY, 44, @Today), N'Jobsite: QC Commonwealth Commercial Complex, Gate 2, Quezon City', N'Jennylyn R. Bautista', 153710.36, 0.00, 12.00, 18445.24, 172155.60, 1537.10, @UserBilling);
DECLARE @Inv6 INT = SCOPE_IDENTITY();

INSERT INTO dbo.InvoiceLine (InvoiceID, ItemID, ReleaseItemID, PriceID, Quantity, UnitPrice, LineTotal)
VALUES
    (@Inv6, @Item8,  @RI6A_1, @Price8Cur,  50.000, 1503.50, 75175.00),
    (@Inv6, @Item10, @RI6A_2, @Price10Cur, 20.000, 4849.03, 96980.60);

-- INV-2026-0007 (Sale3 Credit POS Sale | Cust2, 15d, 12% VAT-Inc, 1% EWT | Current, Unpaid; OrderID & ReleaseID NULL!)
INSERT INTO dbo.Invoice (InvoiceNo, CustomerID, OrderID, ReleaseID, SaleID, DRDate, InvoiceDate, DueDate, DeliveryAddress, SalesmanName, Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, WithholdingTax, IssuedBy)
VALUES (N'INV-2026-0007', @Cust2, NULL, NULL, @Sale3, NULL, DATEADD(DAY, -5, @Today), DATEADD(DAY, 10, @Today), NULL, N'Carlo M. Dela Cruz', 37678.57, 0.00, 12.00, 4521.43, 42200.00, 376.79, @UserBilling);
DECLARE @Inv7 INT = SCOPE_IDENTITY();

INSERT INTO dbo.InvoiceLine (InvoiceID, ItemID, ReleaseItemID, PriceID, Quantity, UnitPrice, LineTotal)
VALUES
    (@Inv7, @Item1,  NULL, @Price1Cur,   20.000, 1630.00, 32600.00),
    (@Inv7, @Item11, NULL, @Price11Cur, 200.000,   48.00,  9600.00);

-- ----------------------------------------------------------------------------
-- 7.11 Seed Payments Covering ALL 6 Client-Validated Payment Methods (V17, S4)
-- Methods: Bank Transfer, Dated Check, PDC, GCash/Maya, Cash, Other
-- ----------------------------------------------------------------------------
INSERT INTO dbo.Payment (InvoiceID, PaymentDate, AmountReceived, WithholdingTax, PaymentMethod, ReferenceNo, RecordedBy)
VALUES
    -- 1. Bank Transfer: Full settlement of INV-2026-0001 (154,607.14 + 1,392.86 Invoice EWT = 156,000.00 -> Paid!)
    (@Inv1, DATEADD(DAY,  -35, @Today), 154607.14, 0.00, N'Bank Transfer', N'BDO-TR-88412 / BIR2307-0411', @UserAccounting),
    -- 2. Dated Check: Partial payment against INV-2026-0002 (leaves 151,820.00 overdue 109d [90+ Days])
    (@Inv2, DATEADD(DAY, -100, @Today),  65000.00, 0.00, N'Dated Check',   N'MBTC-DCHK-44102',             @UserAccounting),
    -- 3. PDC: Cleared post-dated check against INV-2026-0003 (leaves 127,480.00 overdue 74d [61-90 Days])
    (@Inv3, DATEADD(DAY,  -80, @Today), 100000.00, 0.00, N'PDC',           N'LBP-PDC-77219',               @UserAccounting),
    -- 4. GCash/Maya: Partial digital payment against INV-2026-0004 (leaves 134,306.00 overdue 45d [31-60 Days])
    (@Inv4, DATEADD(DAY,  -50, @Today),  40000.00, 0.00, N'GCash/Maya',    N'MAYA-REF-902341',             @UserAccounting),
    -- 5. Cash: Partial counter payment against INV-2026-0005 (leaves 78,400.00 overdue 13d [1-30 Days])
    (@Inv5, DATEADD(DAY,  -18, @Today),  25000.00, 0.00, N'Cash',          N'OR-CASH-2026-0118',           @UserAccounting),
    -- 6. Other: Treasury manager's check / wire credit against INV-2026-0006 (leaves 90,618.50 Current, Partially Paid)
    (@Inv6, DATEADD(DAY,   -5, @Today),  80000.00, 0.00, N'Other',         N'BPI-MC-99301 / BIR2307-0589', @UserAccounting);

-- ----------------------------------------------------------------------------
-- 7.12 Seed Billing Disputes & Adjustment Memos (Issued by Accounting Staff per V14!)
-- ----------------------------------------------------------------------------
INSERT INTO dbo.BillingDispute (InvoiceID, DisputeType, [Description], [Status], DateFiled, DateResolved, RecordedBy)
VALUES (
    @Inv3,
    N'Quantity',
    N'DPWH site engineer rejected 2 pcs of 4" Heavy Gauge G.I. Tube due to transit galvanizing scrape (2 pcs x PHP 6,050.00 = PHP 12,100.00 verified on return slip).',
    N'Resolved',
    DATEADD(DAY, -120, @Today),
    DATEADD(DAY, -115, @Today),
    @UserBilling
);
DECLARE @Disp1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.BillingDispute (InvoiceID, DisputeType, [Description], [Status], DateFiled, DateResolved, RecordedBy)
VALUES (
    @Inv4,
    N'Price',
    N'Customer requests 4% negotiated dealer discount instead of applied 2% discount on GI-LG-020-S40; logged by Billing Clerk and awaiting Accounting / Management review.',
    N'Open',
    DATEADD(DAY, -20, @Today),
    NULL,
    @UserBilling
);

-- Credit Memo linked to Resolved Dispute 1 — issued by Accounting Staff per V14!
INSERT INTO dbo.AdjustmentMemo (MemoNo, InvoiceID, DisputeID, MemoType, Amount, Reason, IssueDate, IssuedBy)
VALUES (
    N'CM-2026-0001',
    @Inv3,
    @Disp1,
    N'Credit',
    12100.00,
    N'Approved Accounting credit for 2 pcs rejected 4" G.I. Heavy Gauge Tube on INV-2026-0003 (DPWH VAT-Exempt).',
    DATEADD(DAY, -115, @Today),
    @UserAccounting
);
DECLARE @Memo1 INT = SCOPE_IDENTITY();

-- Debit Memo on INV-2026-0005 — issued by Accounting Staff per V14!
INSERT INTO dbo.AdjustmentMemo (MemoNo, InvoiceID, DisputeID, MemoType, Amount, Reason, IssueDate, IssuedBy)
VALUES (
    N'DM-2026-0001',
    @Inv5,
    NULL,
    N'Debit',
    1500.00,
    N'Additional overtime crane staging fee requested during customer yard pickup.',
    DATEADD(DAY, -22, @Today),
    @UserAccounting
);

-- Overdue Invoice Notification for Accounting Staff
INSERT INTO dbo.[Notification] (RoleID, NotificationType, ItemID, ReleaseID, [Message], IsRead, CreatedAt)
VALUES (
    @RoleAccounting,
    N'OverdueInvoice',
    NULL,
    NULL,
    N'Overdue receivables alert: INV-2026-0002 (Caloocan Infrastructure & Piping Corp.) has PHP 151,820.00 past due by more than 90 days.',
    0,
    DATEADD(HOUR, -6, @Now)
);

-- ----------------------------------------------------------------------------
-- 7.13 Seed AuditLog & AIQueryLog Samples (v2 Column References)
-- ----------------------------------------------------------------------------
INSERT INTO dbo.AuditLog (UserID, TableName, RecordID, ActionType, OldValue, NewValue, ChangedAt)
VALUES
    (@UserAdmin,      N'PriceList',         @Price1Cur, N'Insert', NULL, N'{"ItemCode":"GFT-020-S20","UnitPrice":1630.00,"BillingUnit":"Piece","VATInclusive":true}', DATEADD(DAY, -7, @Now)),
    (@UserWarehouse,  N'InventoryMovement', @AdjMov1,   N'Insert', NULL, N'{"MovementType":"Adjust","BatchNo":"B-2026-0014","QuantityKg":-45.500,"BillingUnit":"Kg","Reason":"Physical cycle count reconciliation - scrap yard weighbridge variance"}', DATEADD(DAY, -20, @Now)),
    (@UserWarehouse,  N'InventoryMovement', @AdjMov2,   N'Insert', N'{"ItemCode":"BST-020-S20","StockQty":250.000}', N'{"MovementType":"Adjust","ReferenceNo":"ADJ-2026-0002","ItemCode":"BST-020-S20","Quantity":-5.000,"ReclassifiedToScrap":"SCR-BLK-001","ScrapBatchNo":"B-2026-0018","ScrapWeightKg":87.500,"Reason":"Rusted / Failed QA — Reclassified to Scrap"}', DATEADD(DAY, -12, @Now)),
    (@UserBilling,    N'CustomerOrder',     @Ord6,      N'Update', N'{"Status":"Verified"}', N'{"Status":"Confirmed","PartialDRs":["DR-2026-0006A","DR-2026-0006B"]}', DATEADD(DAY, -15, @Now)),
    (@UserAccounting, N'AdjustmentMemo',    @Memo1,     N'Insert', NULL, N'{"MemoNo":"CM-2026-0001","MemoType":"Credit","Amount":12100.00,"ApprovedByRole":"Accounting Staff"}', DATEADD(DAY, -115, @Now));

INSERT INTO dbo.AIQueryLog (UserID, QuestionText, GeneratedSQL, WasExecuted, ResultRowCount, AskedAt)
VALUES
    (@UserAdmin,      N'Show all overdue invoices grouped by aging bucket and total remaining balance.',
                      N'SELECT AgingBucket, COUNT(*) AS InvoiceCount, SUM(RemainingBalance) AS TotalBalance FROM dbo.vw_ReceivablesAging WHERE DaysOverdue > 0 GROUP BY AgingBucket ORDER BY TotalBalance DESC;',
                      1, 4, DATEADD(HOUR, -5, @Now)),
    (@UserWarehouse,  N'Which steel pipes or scrap items are currently at or below their reorder level?',
                      N'SELECT ItemCode, ItemName, BillingUnit, StockQty, ReorderLevel, OldestActiveBatchNo FROM dbo.vw_AI_Warehouse WHERE IsLowStock = 1 ORDER BY StockQty ASC;',
                      1, 2, DATEADD(HOUR, -3, @Now)),
    (@UserAccounting, N'List customers with open billing disputes and their current remaining balances.',
                      N'SELECT CustomerName, InvoiceNo, RemainingBalance, DaysOverdue, OpenDisputeCount FROM dbo.vw_AI_Accounting WHERE OpenDisputeCount > 0 ORDER BY DaysOverdue DESC;',
                      1, 1, DATEADD(HOUR, -1, @Now)),
    (@UserWarehouse,  N'Show me total invoice revenue and payment collections by customer.',
                      NULL,
                      0, NULL, DATEADD(MINUTE, -30, @Now));
GO

-- ============================================================================
-- SECTION 8: AUTOMATED DEPLOYMENT VERIFICATION SUMMARY
-- ============================================================================
SET NOCOUNT ON;

DECLARE @TableCount   INT = (SELECT COUNT(*) FROM sys.tables WHERE schema_id = SCHEMA_ID(N'dbo'));
DECLARE @FKCount      INT = (SELECT COUNT(*) FROM sys.foreign_keys WHERE schema_id = SCHEMA_ID(N'dbo'));
DECLARE @ViewCount    INT = (SELECT COUNT(*) FROM sys.views WHERE schema_id = SCHEMA_ID(N'dbo'));
DECLARE @ProcCount    INT = (SELECT COUNT(*) FROM sys.procedures WHERE schema_id = SCHEMA_ID(N'dbo'));
DECLARE @TriggerCount INT = (SELECT COUNT(*) FROM sys.triggers WHERE parent_class = 1);
DECLARE @IndexCount   INT = (
    SELECT COUNT(*)
    FROM sys.indexes AS ix
    INNER JOIN sys.tables AS t ON t.object_id = ix.object_id
    WHERE t.schema_id = SCHEMA_ID(N'dbo')
      AND ix.is_primary_key = 0
      AND ix.is_unique_constraint = 0
      AND ix.type = 2
);
DECLARE @StockMismatches INT = (
    SELECT COUNT(*)
    FROM dbo.SteelItem AS s
    LEFT JOIN (
        SELECT ItemID, SUM(RemainingKg) AS BatchSumQty
        FROM dbo.StockBatch
        GROUP BY ItemID
    ) AS b ON b.ItemID = s.ItemID
    WHERE s.StockQty <> ISNULL(b.BatchSumQty, 0)
);

PRINT N'========================================================================';
PRINT N'  KiloBillDB v2 Deployment Summary (Mayer Steel Pipe Corporation)';
PRINT N'========================================================================';
PRINT CONCAT(N'  Tables          : ', @TableCount,      N' (Expected: 23)');
PRINT CONCAT(N'  Foreign Keys    : ', @FKCount,         N' (Expected: 47)');
PRINT CONCAT(N'  Views           : ', @ViewCount,       N' (Expected: 14)');
PRINT CONCAT(N'  Stored Procs    : ', @ProcCount,       N' (Expected: 1)');
PRINT CONCAT(N'  Triggers        : ', @TriggerCount,    N' (Expected: 4)');
PRINT CONCAT(N'  Custom Indexes  : ', @IndexCount,      N' (Expected: >= 22)');
PRINT CONCAT(N'  Stock Mismatches: ', @StockMismatches, N' (Expected: 0 — SteelItem.StockQty == SUM(StockBatch.RemainingKg))');
PRINT N'========================================================================';

SELECT
    @TableCount      AS TableCount,
    @FKCount         AS ForeignKeyCount,
    @ViewCount       AS ViewCount,
    @ProcCount       AS StoredProcCount,
    @TriggerCount    AS TriggerCount,
    @IndexCount      AS CustomIndexCount,
    @StockMismatches AS StockBalanceMismatches;
GO

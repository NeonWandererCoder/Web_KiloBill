/*
================================================================================
  KILOBILL DATABASE SCRIPT (SSMS 22 / SQL SERVER PRODUCTION-READY)
  Client      : Mayer Steel Pipe Corporation — Valenzuela City, Philippines
  Database    : KiloBillDB
  Schema      : dbo (23 Tables, 46 Foreign Keys, 14 Read-Only Views,
                     1 FIFO Stored Procedure, 4 Triggers, 1 Read-Only AI Login)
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

  INVENTORY & VAT CONVENTIONS (Aligned 100% to KiloBill ERD & UML Revised)
  ----------------------------------------------------------------------------
  - StockBatch.SourceType          : 'Received' or 'Produced'
  - InventoryMovement.MovementType : 'Receive'/'Produce' (> 0),
                                     'Release'/'Sale' (< 0),
                                     'Adjust' (<> 0; mandatory non-empty Reason)
  - Sale / Invoice VATRate         : Percentage DECIMAL(5,2) — 12.00 (12% VAT)
                                     or 0.00 (VAT-Exempt);
                                     VATAmount = ROUND((Subtotal + ChargesTotal) * VATRate / 100.0, 2)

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
-- SECTION 2: CORE SCHEMA — 23 TABLES, 46 FOREIGN KEYS (ALL NO ACTION)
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

-- 4. SteelItem (1 FK -> ItemCategory)
CREATE TABLE dbo.SteelItem (
    ItemID          INT           IDENTITY(1,1) NOT NULL,
    CategoryID      INT                         NOT NULL,
    ItemCode        NVARCHAR(30)                NOT NULL,
    ItemName        NVARCHAR(100)               NOT NULL,
    OuterDiameterMm DECIMAL(8,2)                NULL,
    WallThicknessMm DECIMAL(6,2)                NULL,
    LengthM         DECIMAL(6,2)                NULL,
    StockKg         DECIMAL(12,3)               NOT NULL CONSTRAINT DF_SteelItem_StockKg        DEFAULT (0),
    ReorderLevelKg  DECIMAL(12,3)               NOT NULL CONSTRAINT DF_SteelItem_ReorderLevelKg DEFAULT (0),
    IsActive        BIT                         NOT NULL CONSTRAINT DF_SteelItem_IsActive       DEFAULT (1),
    CONSTRAINT PK_SteelItem                 PRIMARY KEY CLUSTERED (ItemID),
    CONSTRAINT UQ_SteelItem_ItemCode        UNIQUE (ItemCode),
    CONSTRAINT CK_SteelItem_OuterDiameterMm CHECK (OuterDiameterMm IS NULL OR OuterDiameterMm > 0),
    CONSTRAINT CK_SteelItem_WallThicknessMm CHECK (WallThicknessMm IS NULL OR WallThicknessMm > 0),
    CONSTRAINT CK_SteelItem_LengthM         CHECK (LengthM IS NULL OR LengthM > 0),
    CONSTRAINT CK_SteelItem_StockKg         CHECK (StockKg >= 0),
    CONSTRAINT CK_SteelItem_ReorderLevelKg  CHECK (ReorderLevelKg >= 0),
    CONSTRAINT FK_SteelItem_ItemCategory    FOREIGN KEY (CategoryID)
        REFERENCES dbo.ItemCategory(CategoryID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- 5. PriceList (2 FKs -> SteelItem, UserAccount)
CREATE TABLE dbo.PriceList (
    PriceID       INT           IDENTITY(1,1) NOT NULL,
    ItemID        INT                         NOT NULL,
    PricePerKg    DECIMAL(10,2)               NOT NULL,
    EffectiveDate DATE                        NOT NULL,
    ApprovedBy    INT                         NOT NULL,
    CreatedAt     DATETIME2                   NOT NULL CONSTRAINT DF_PriceList_CreatedAt DEFAULT (SYSDATETIME()),
    CONSTRAINT PK_PriceList            PRIMARY KEY CLUSTERED (PriceID),
    CONSTRAINT CK_PriceList_PricePerKg CHECK (PricePerKg > 0),
    CONSTRAINT FK_PriceList_SteelItem  FOREIGN KEY (ItemID)
        REFERENCES dbo.SteelItem(ItemID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_PriceList_ApprovedBy FOREIGN KEY (ApprovedBy)
        REFERENCES dbo.UserAccount(UserID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- 6. Customer (0 FKs)
CREATE TABLE dbo.Customer (
    CustomerID     INT           IDENTITY(1,1) NOT NULL,
    CustomerCode   NVARCHAR(20)                NOT NULL,
    CustomerName   NVARCHAR(150)               NOT NULL,
    ContactPerson  NVARCHAR(100)               NULL,
    ContactNumber  NVARCHAR(20)                NULL,
    Email          NVARCHAR(100)               NULL,
    [Address]      NVARCHAR(255)               NULL,
    TIN            NVARCHAR(20)                NULL,
    CreditTermDays INT                         NOT NULL CONSTRAINT DF_Customer_CreditTermDays DEFAULT (0),
    CreditLimit    DECIMAL(14,2)               NOT NULL CONSTRAINT DF_Customer_CreditLimit    DEFAULT (0),
    IsVATExempt    BIT                         NOT NULL CONSTRAINT DF_Customer_IsVATExempt    DEFAULT (0),
    IsActive       BIT                         NOT NULL CONSTRAINT DF_Customer_IsActive       DEFAULT (1),
    CONSTRAINT PK_Customer                PRIMARY KEY CLUSTERED (CustomerID),
    CONSTRAINT UQ_Customer_CustomerCode   UNIQUE (CustomerCode),
    CONSTRAINT CK_Customer_CreditTermDays CHECK (CreditTermDays IN (0, 15, 30, 60)),
    CONSTRAINT CK_Customer_CreditLimit    CHECK (CreditLimit >= 0)
);
GO

-- 7. CustomerOrder (2 FKs -> Customer, UserAccount)
CREATE TABLE dbo.CustomerOrder (
    OrderID         INT          IDENTITY(1,1) NOT NULL,
    OrderNo         NVARCHAR(20)               NOT NULL,
    CustomerID      INT                        NOT NULL,
    OrderDate       DATE                       NOT NULL,
    FulfillmentType NVARCHAR(10)               NOT NULL,
    [Status]        NVARCHAR(15)               NOT NULL CONSTRAINT DF_CustomerOrder_Status DEFAULT (N'Pending'),
    CreatedBy       INT                        NOT NULL,
    ConfirmedAt     DATETIME2                  NULL,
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
    OrderedKg       DECIMAL(12,3)               NOT NULL,
    PriceID         INT                         NOT NULL,
    PriceSelectedBy INT                         NULL,
    CONSTRAINT PK_OrderItem                 PRIMARY KEY CLUSTERED (OrderItemID),
    CONSTRAINT CK_OrderItem_OrderedKg       CHECK (OrderedKg > 0),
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
CREATE TABLE dbo.StockBatch (
    BatchID      INT           IDENTITY(1,1) NOT NULL,
    ItemID       INT                         NOT NULL,
    BatchNo      NVARCHAR(30)                NOT NULL,
    SourceType   NVARCHAR(10)                NOT NULL,
    QuantityKg   DECIMAL(12,3)               NOT NULL,
    RemainingKg  DECIMAL(12,3)               NOT NULL,
    DateRecorded DATETIME2                   NOT NULL CONSTRAINT DF_StockBatch_DateRecorded DEFAULT (SYSDATETIME()),
    CONSTRAINT PK_StockBatch                    PRIMARY KEY CLUSTERED (BatchID),
    CONSTRAINT UQ_StockBatch_BatchNo            UNIQUE (BatchNo),
    CONSTRAINT CK_StockBatch_SourceType         CHECK (SourceType IN (N'Received', N'Produced')),
    CONSTRAINT CK_StockBatch_QuantityKg         CHECK (QuantityKg > 0),
    CONSTRAINT CK_StockBatch_RemainingKg        CHECK (RemainingKg >= 0),
    CONSTRAINT CK_StockBatch_RemainingLeQty     CHECK (RemainingKg <= QuantityKg),
    CONSTRAINT FK_StockBatch_SteelItem          FOREIGN KEY (ItemID)
        REFERENCES dbo.SteelItem(ItemID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- 10. InventoryMovement (3 FKs -> SteelItem, StockBatch, UserAccount)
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
-- VATRate uses percentage format: 12.00 (12% VAT) or 0.00 (VAT-exempt); VATAmount = ROUND(Subtotal * VATRate / 100.0, 2)
CREATE TABLE dbo.Sale (
    SaleID           INT           IDENTITY(1,1) NOT NULL,
    ReceiptNo        NVARCHAR(20)                NOT NULL,
    CustomerID       INT                         NULL,
    SaleDate         DATETIME2                   NOT NULL CONSTRAINT DF_Sale_SaleDate  DEFAULT (SYSDATETIME()),
    PaymentMethod    NVARCHAR(15)                NOT NULL,
    PaymentReference NVARCHAR(50)                NULL,
    Subtotal         DECIMAL(14,2)               NOT NULL,
    VATRate          DECIMAL(5,2)                NOT NULL CONSTRAINT DF_Sale_VATRate   DEFAULT (12.00),
    VATAmount        DECIMAL(14,2)               NOT NULL CONSTRAINT DF_Sale_VATAmount DEFAULT (0),
    TotalAmount      DECIMAL(14,2)               NOT NULL,
    AmountTendered   DECIMAL(14,2)               NULL,
    ChangeAmount     DECIMAL(14,2)               NULL,
    ProcessedBy      INT                         NOT NULL,
    CONSTRAINT PK_Sale                PRIMARY KEY CLUSTERED (SaleID),
    CONSTRAINT UQ_Sale_ReceiptNo      UNIQUE (ReceiptNo),
    CONSTRAINT CK_Sale_PaymentMethod  CHECK (PaymentMethod IN (N'Cash', N'Check', N'Bank Transfer', N'Credit')),
    CONSTRAINT CK_Sale_Subtotal       CHECK (Subtotal >= 0),
    CONSTRAINT CK_Sale_VATRate        CHECK (VATRate IN (0.00, 12.00)),
    CONSTRAINT CK_Sale_VATAmount      CHECK (VATAmount >= 0),
    CONSTRAINT CK_Sale_TotalAmount    CHECK (TotalAmount >= 0),
    CONSTRAINT CK_Sale_AmountTendered CHECK (AmountTendered IS NULL OR AmountTendered >= 0),
    CONSTRAINT CK_Sale_ChangeAmount   CHECK (ChangeAmount IS NULL OR ChangeAmount >= 0),
    CONSTRAINT FK_Sale_Customer       FOREIGN KEY (CustomerID)
        REFERENCES dbo.Customer(CustomerID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_Sale_ProcessedBy    FOREIGN KEY (ProcessedBy)
        REFERENCES dbo.UserAccount(UserID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- 16. SaleItem (4 FKs -> Sale, SteelItem, StockBatch, PriceList)
CREATE TABLE dbo.SaleItem (
    SaleItemID INT           IDENTITY(1,1) NOT NULL,
    SaleID     INT                         NOT NULL,
    ItemID     INT                         NOT NULL,
    BatchID    INT                         NULL,
    PriceID    INT                         NOT NULL,
    WeightKg   DECIMAL(12,3)               NOT NULL,
    PricePerKg DECIMAL(10,2)               NOT NULL,
    LineTotal  DECIMAL(14,2)               NOT NULL,
    CONSTRAINT PK_SaleItem            PRIMARY KEY CLUSTERED (SaleItemID),
    CONSTRAINT CK_SaleItem_WeightKg   CHECK (WeightKg > 0),
    CONSTRAINT CK_SaleItem_PricePerKg CHECK (PricePerKg > 0),
    CONSTRAINT CK_SaleItem_LineTotal  CHECK (LineTotal >= 0),
    CONSTRAINT FK_SaleItem_Sale       FOREIGN KEY (SaleID)
        REFERENCES dbo.Sale(SaleID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_SaleItem_SteelItem  FOREIGN KEY (ItemID)
        REFERENCES dbo.SteelItem(ItemID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_SaleItem_StockBatch FOREIGN KEY (BatchID)
        REFERENCES dbo.StockBatch(BatchID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_SaleItem_PriceList  FOREIGN KEY (PriceID)
        REFERENCES dbo.PriceList(PriceID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- 17. Invoice (4 FKs -> Customer, CustomerOrder, Sale, UserAccount)
-- CRITICAL: NO Status column — PaymentStatus is dynamically computed by vw_InvoiceBalance.
-- CRITICAL: SourceXOR ensures exactly one of OrderID or SaleID is populated.
-- CRITICAL: Immutable once issued via trg_Invoice_PreventUpdate.
-- VATRate uses percentage format: 12.00 (12% VAT) or 0.00 (VAT-exempt); VATAmount = ROUND((Subtotal + ChargesTotal) * VATRate / 100.0, 2)
CREATE TABLE dbo.Invoice (
    InvoiceID    INT           IDENTITY(1,1) NOT NULL,
    InvoiceNo    NVARCHAR(20)                NOT NULL,
    CustomerID   INT                         NOT NULL,
    OrderID      INT                         NULL,
    SaleID       INT                         NULL,
    InvoiceDate  DATE                        NOT NULL,
    DueDate      DATE                        NOT NULL,
    Subtotal     DECIMAL(14,2)               NOT NULL,
    ChargesTotal DECIMAL(14,2)               NOT NULL CONSTRAINT DF_Invoice_ChargesTotal DEFAULT (0),
    VATRate      DECIMAL(5,2)                NOT NULL CONSTRAINT DF_Invoice_VATRate      DEFAULT (12.00),
    VATAmount    DECIMAL(14,2)               NOT NULL CONSTRAINT DF_Invoice_VATAmount    DEFAULT (0),
    TotalAmount  DECIMAL(14,2)               NOT NULL,
    IssuedBy     INT                         NOT NULL,
    CONSTRAINT PK_Invoice               PRIMARY KEY CLUSTERED (InvoiceID),
    CONSTRAINT UQ_Invoice_InvoiceNo     UNIQUE (InvoiceNo),
    CONSTRAINT CK_Invoice_SourceXOR     CHECK ((OrderID IS NOT NULL AND SaleID IS NULL) OR (OrderID IS NULL AND SaleID IS NOT NULL)),
    CONSTRAINT CK_Invoice_DueDate       CHECK (DueDate >= InvoiceDate),
    CONSTRAINT CK_Invoice_Subtotal      CHECK (Subtotal >= 0),
    CONSTRAINT CK_Invoice_ChargesTotal  CHECK (ChargesTotal >= 0),
    CONSTRAINT CK_Invoice_VATRate       CHECK (VATRate IN (0.00, 12.00)),
    CONSTRAINT CK_Invoice_VATAmount     CHECK (VATAmount >= 0),
    CONSTRAINT CK_Invoice_TotalAmount   CHECK (TotalAmount >= 0),
    CONSTRAINT FK_Invoice_Customer      FOREIGN KEY (CustomerID)
        REFERENCES dbo.Customer(CustomerID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_Invoice_CustomerOrder FOREIGN KEY (OrderID)
        REFERENCES dbo.CustomerOrder(OrderID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_Invoice_Sale          FOREIGN KEY (SaleID)
        REFERENCES dbo.Sale(SaleID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT FK_Invoice_IssuedBy      FOREIGN KEY (IssuedBy)
        REFERENCES dbo.UserAccount(UserID) ON DELETE NO ACTION ON UPDATE NO ACTION
);
GO

-- Prevent double-invoicing any CustomerOrder or POS Credit Sale
CREATE UNIQUE NONCLUSTERED INDEX UX_Invoice_OrderID
    ON dbo.Invoice (OrderID)
    WHERE OrderID IS NOT NULL;
GO

CREATE UNIQUE NONCLUSTERED INDEX UX_Invoice_SaleID
    ON dbo.Invoice (SaleID)
    WHERE SaleID IS NOT NULL;
GO

-- 18. InvoiceLine (4 FKs -> Invoice, SteelItem, ReleaseItem, PriceList)
-- Immutable once issued via trg_InvoiceLine_PreventUpdate.
CREATE TABLE dbo.InvoiceLine (
    InvoiceLineID INT           IDENTITY(1,1) NOT NULL,
    InvoiceID     INT                         NOT NULL,
    ItemID        INT                         NOT NULL,
    ReleaseItemID INT                         NULL,
    PriceID       INT                         NOT NULL,
    QuantityKg    DECIMAL(12,3)               NOT NULL,
    PricePerKg    DECIMAL(10,2)               NOT NULL,
    LineTotal     DECIMAL(14,2)               NOT NULL,
    CONSTRAINT PK_InvoiceLine             PRIMARY KEY CLUSTERED (InvoiceLineID),
    CONSTRAINT CK_InvoiceLine_QuantityKg  CHECK (QuantityKg > 0),
    CONSTRAINT CK_InvoiceLine_PricePerKg  CHECK (PricePerKg > 0),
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

-- 19. InvoiceCharge (1 FK -> Invoice)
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

-- 20. Payment (2 FKs -> Invoice, UserAccount)
CREATE TABLE dbo.Payment (
    PaymentID      INT           IDENTITY(1,1) NOT NULL,
    InvoiceID      INT                         NOT NULL,
    PaymentDate    DATE                        NOT NULL,
    AmountReceived DECIMAL(14,2)               NOT NULL,
    WithholdingTax DECIMAL(14,2)               NOT NULL CONSTRAINT DF_Payment_WithholdingTax DEFAULT (0),
    PaymentMethod  NVARCHAR(15)                NOT NULL,
    ReferenceNo    NVARCHAR(50)                NULL,
    RecordedBy     INT                         NOT NULL,
    CONSTRAINT PK_Payment                PRIMARY KEY CLUSTERED (PaymentID),
    CONSTRAINT CK_Payment_AmountReceived CHECK (AmountReceived >= 0),
    CONSTRAINT CK_Payment_WithholdingTax CHECK (WithholdingTax >= 0),
    CONSTRAINT CK_Payment_TotalPositive  CHECK (AmountReceived + WithholdingTax > 0),
    CONSTRAINT CK_Payment_PaymentMethod  CHECK (PaymentMethod IN (N'Cash', N'Check', N'Bank Transfer')),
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
-- SECTION 2B: PERFORMANCE INDEXES
-- ============================================================================
CREATE NONCLUSTERED INDEX IX_UserAccount_RoleID
    ON dbo.UserAccount (RoleID) INCLUDE (FullName, Username, IsActive);

CREATE NONCLUSTERED INDEX IX_SteelItem_CategoryID_Active
    ON dbo.SteelItem (CategoryID, IsActive) INCLUDE (ItemCode, ItemName, StockKg, ReorderLevelKg);

CREATE NONCLUSTERED INDEX IX_PriceList_ItemID_EffectiveDate
    ON dbo.PriceList (ItemID, EffectiveDate DESC, CreatedAt DESC, PriceID DESC) INCLUDE (PricePerKg, ApprovedBy);

CREATE NONCLUSTERED INDEX IX_CustomerOrder_Customer_Status_Date
    ON dbo.CustomerOrder (CustomerID, [Status], OrderDate DESC) INCLUDE (OrderNo, FulfillmentType);

CREATE NONCLUSTERED INDEX IX_OrderItem_OrderID
    ON dbo.OrderItem (OrderID) INCLUDE (ItemID, OrderedKg, PriceID);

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
    ON dbo.Sale (CustomerID, SaleDate DESC) INCLUDE (ReceiptNo, PaymentMethod, TotalAmount);

CREATE NONCLUSTERED INDEX IX_SaleItem_SaleID
    ON dbo.SaleItem (SaleID) INCLUDE (ItemID, BatchID, WeightKg, PricePerKg, LineTotal);

CREATE NONCLUSTERED INDEX IX_Invoice_Customer_Dates
    ON dbo.Invoice (CustomerID, InvoiceDate DESC, DueDate) INCLUDE (InvoiceNo, TotalAmount);

CREATE NONCLUSTERED INDEX IX_InvoiceLine_InvoiceID
    ON dbo.InvoiceLine (InvoiceID) INCLUDE (ItemID, ReleaseItemID, QuantityKg, PricePerKg, LineTotal);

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

-- 3.4 Set-Based Stock Reconciliation & LowStock Alert Trigger on dbo.InventoryMovement
CREATE TRIGGER dbo.trg_InventoryMovement_UpdateStock
ON dbo.InventoryMovement
AFTER INSERT
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted)
        RETURN;

    -- Validate no item drops below 0 kg (100% set-based for multi-row inserts)
    DECLARE @NegItemCode  NVARCHAR(30);
    DECLARE @ProjectedKg  DECIMAL(12,3);

    ;WITH MovementDeltas AS (
        SELECT
            i.ItemID,
            SUM(i.QuantityKg) AS DeltaKg
        FROM inserted AS i
        GROUP BY i.ItemID
    )
    SELECT TOP (1)
        @NegItemCode = s.ItemCode,
        @ProjectedKg = s.StockKg + d.DeltaKg
    FROM dbo.SteelItem AS s
    INNER JOIN MovementDeltas AS d ON d.ItemID = s.ItemID
    WHERE (s.StockKg + d.DeltaKg) < 0;

    IF @NegItemCode IS NOT NULL
    BEGIN
        DECLARE @NegErr NVARCHAR(300) = CONCAT(
            N'Inventory movement rejected: steel item ', @NegItemCode,
            N' would drop to negative stock (', CONVERT(NVARCHAR(30), @ProjectedKg), N' kg).'
        );
        ROLLBACK TRANSACTION;
        ;THROW 50020, @NegErr, 1;
    END

    -- Apply net weight delta per affected SteelItem
    ;WITH MovementDeltas AS (
        SELECT
            i.ItemID,
            SUM(i.QuantityKg) AS DeltaKg
        FROM inserted AS i
        GROUP BY i.ItemID
    )
    UPDATE s
    SET s.StockKg = s.StockKg + d.DeltaKg
    FROM dbo.SteelItem AS s
    INNER JOIN MovementDeltas AS d ON d.ItemID = s.ItemID;

    -- Raise non-duplicate unread LowStock notifications for Warehouse Staff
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
                    CONVERT(NVARCHAR(30), s.StockKg), N' kg (reorder level: ',
                    CONVERT(NVARCHAR(30), s.ReorderLevelKg), N' kg).'
                ),
                255
            ),
            0
        FROM dbo.SteelItem AS s
        INNER JOIN AffectedItems AS a ON a.ItemID = s.ItemID
        WHERE s.IsActive = 1
          AND s.StockKg <= s.ReorderLevelKg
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
        SELECT @LockedItemID = s.ItemID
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
                N'. Requested: ', CONVERT(NVARCHAR(30), @QuantityKg),
                N' kg, Available: ', CONVERT(NVARCHAR(30), @TotalAvailableKg), N' kg.'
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
-- SECTION 5: REPORTING & ROLE-SCOPED READ-ONLY AI VIEWS (Each in Its Own GO)
-- ============================================================================

-- 5.1 Current Approved Price List (Latest Price Effective <= Today per Active Item)
CREATE VIEW dbo.vw_CurrentPriceList
AS
WITH RankedPrices AS (
    SELECT
        p.PriceID,
        p.ItemID,
        p.PricePerKg,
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
    s.OuterDiameterMm,
    s.WallThicknessMm,
    s.LengthM,
    s.StockKg,
    s.ReorderLevelKg,
    rp.PriceID,
    rp.PricePerKg,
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
-- Column names aligned 100% with ERD Section 4.1: PaidTotal, WithholdingTotal, CreditMemoTotal, DebitMemoTotal, RemainingBalance, DaysOverdue, PaymentStatus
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
        i.SaleID,
        i.InvoiceDate,
        i.DueDate,
        i.Subtotal,
        i.ChargesTotal,
        i.VATRate,
        i.VATAmount,
        i.TotalAmount,
        ISNULL(pa.PaidTotal,        CAST(0.00 AS DECIMAL(14,2))) AS PaidTotal,
        ISNULL(pa.WithholdingTotal, CAST(0.00 AS DECIMAL(14,2))) AS WithholdingTotal,
        ISNULL(ma.CreditMemoTotal,  CAST(0.00 AS DECIMAL(14,2))) AS CreditMemoTotal,
        ISNULL(ma.DebitMemoTotal,   CAST(0.00 AS DECIMAL(14,2))) AS DebitMemoTotal,
        CAST(
            i.TotalAmount
            + ISNULL(ma.DebitMemoTotal,   CAST(0.00 AS DECIMAL(14,2)))
            - ISNULL(ma.CreditMemoTotal,  CAST(0.00 AS DECIMAL(14,2)))
            - ISNULL(pa.PaidTotal,        CAST(0.00 AS DECIMAL(14,2)))
            - ISNULL(pa.WithholdingTotal, CAST(0.00 AS DECIMAL(14,2)))
            AS DECIMAL(14,2)
        ) AS RemainingBalance,
        i.IssuedBy
    FROM dbo.Invoice AS i
    INNER JOIN dbo.Customer AS c  ON c.CustomerID = i.CustomerID
    LEFT  JOIN PaymentAgg   AS pa ON pa.InvoiceID = i.InvoiceID
    LEFT  JOIN MemoAgg      AS ma ON ma.InvoiceID = i.InvoiceID
)
SELECT
    ic.InvoiceID,
    ic.InvoiceNo,
    ic.CustomerID,
    ic.CustomerCode,
    ic.CustomerName,
    ic.TIN,
    ic.OrderID,
    ic.SaleID,
    ic.InvoiceDate,
    ic.DueDate,
    ic.Subtotal,
    ic.ChargesTotal,
    ic.VATRate,
    ic.VATAmount,
    ic.TotalAmount,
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
        WHEN ic.RemainingBalance > 0 AND (ic.PaidTotal + ic.WithholdingTotal + ic.CreditMemoTotal) > 0
            THEN N'Partially Paid'
        ELSE N'Unpaid'
    END AS PaymentStatus,
    ic.IssuedBy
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
    b.InvoiceID,
    b.InvoiceNo,
    b.InvoiceDate,
    b.DueDate,
    b.TotalAmount,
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

-- 5.4 AI Inventory View
CREATE VIEW dbo.vw_AI_Inventory
AS
WITH BatchSummary AS (
    SELECT
        b.ItemID,
        COUNT(CASE WHEN b.RemainingKg > 0 THEN 1 END) AS ActiveBatchCount,
        MIN(CASE WHEN b.RemainingKg > 0 THEN b.DateRecorded END) AS OldestActiveBatchDate,
        CAST(ISNULL(SUM(b.RemainingKg), 0) AS DECIMAL(12,3)) AS TotalBatchRemainingKg
    FROM dbo.StockBatch AS b
    GROUP BY b.ItemID
)
SELECT
    s.ItemID,
    s.ItemCode,
    s.ItemName,
    c.CategoryName,
    s.OuterDiameterMm,
    s.WallThicknessMm,
    s.LengthM,
    s.StockKg,
    s.ReorderLevelKg,
    CASE WHEN s.StockKg <= s.ReorderLevelKg THEN N'Low Stock' ELSE N'OK' END AS StockStatus,
    ISNULL(bs.ActiveBatchCount, 0) AS ActiveBatchCount,
    bs.OldestActiveBatchDate,
    ISNULL(bs.TotalBatchRemainingKg, CAST(0.000 AS DECIMAL(12,3))) AS TotalBatchRemainingKg,
    cp.PricePerKg AS CurrentPricePerKg,
    CAST(s.StockKg * ISNULL(cp.PricePerKg, 0) AS DECIMAL(14,2)) AS EstimatedStockValue,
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

-- 5.6 AI Customer Orders View
CREATE VIEW dbo.vw_AI_Orders
AS
WITH OrderLineAgg AS (
    SELECT
        oi.OrderID,
        COUNT(*) AS LineCount,
        CAST(SUM(oi.OrderedKg) AS DECIMAL(12,3)) AS TotalOrderedKg,
        CAST(SUM(oi.OrderedKg * p.PricePerKg) AS DECIMAL(14,2)) AS EstimatedSubtotal
    FROM dbo.OrderItem AS oi
    INNER JOIN dbo.PriceList AS p ON p.PriceID = oi.PriceID
    GROUP BY oi.OrderID
),
ReleaseAgg AS (
    SELECT
        wr.OrderID,
        COUNT(DISTINCT wr.ReleaseID) AS ReleaseCount,
        CAST(SUM(ri.ReportedKg) AS DECIMAL(12,3)) AS TotalReportedKg,
        CAST(SUM(ISNULL(ri.DeliveryReceiptKg, 0)) AS DECIMAL(12,3)) AS TotalDeliveryReceiptKg,
        CAST(SUM(ISNULL(ri.VerifiedKg, 0)) AS DECIMAL(12,3)) AS TotalVerifiedKg,
        SUM(CASE WHEN ri.IsFlagged = 1 THEN 1 ELSE 0 END) AS FlaggedMismatchCount
    FROM dbo.WarehouseRelease AS wr
    INNER JOIN dbo.ReleaseItem AS ri ON ri.ReleaseID = wr.ReleaseID
    GROUP BY wr.OrderID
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
    c.IsVATExempt,
    u.FullName AS CreatedByName,
    ISNULL(ola.LineCount, 0) AS LineCount,
    ISNULL(ola.TotalOrderedKg, CAST(0.000 AS DECIMAL(12,3))) AS TotalOrderedKg,
    ISNULL(ola.EstimatedSubtotal, CAST(0.00 AS DECIMAL(14,2))) AS EstimatedSubtotal,
    ISNULL(ra.ReleaseCount, 0) AS ReleaseCount,
    ISNULL(ra.TotalReportedKg, CAST(0.000 AS DECIMAL(12,3))) AS TotalReportedKg,
    ISNULL(ra.TotalDeliveryReceiptKg, CAST(0.000 AS DECIMAL(12,3))) AS TotalDeliveryReceiptKg,
    ISNULL(ra.TotalVerifiedKg, CAST(0.000 AS DECIMAL(12,3))) AS TotalVerifiedKg,
    ISNULL(ra.FlaggedMismatchCount, 0) AS FlaggedMismatchCount,
    inv.InvoiceNo
FROM dbo.CustomerOrder AS o
INNER JOIN dbo.Customer    AS c   ON c.CustomerID = o.CustomerID
INNER JOIN dbo.UserAccount AS u   ON u.UserID     = o.CreatedBy
LEFT  JOIN OrderLineAgg    AS ola ON ola.OrderID  = o.OrderID
LEFT  JOIN ReleaseAgg      AS ra  ON ra.OrderID   = o.OrderID
LEFT  JOIN dbo.Invoice     AS inv ON inv.OrderID  = o.OrderID;
GO

-- 5.7 AI POS Sales View
CREATE VIEW dbo.vw_AI_Sales
AS
WITH SaleLineAgg AS (
    SELECT
        si.SaleID,
        COUNT(*) AS LineCount,
        CAST(SUM(si.WeightKg) AS DECIMAL(12,3)) AS TotalWeightKg
    FROM dbo.SaleItem AS si
    GROUP BY si.SaleID
)
SELECT
    s.SaleID,
    s.ReceiptNo,
    s.SaleDate,
    s.CustomerID,
    ISNULL(c.CustomerCode, N'WALK-IN') AS CustomerCode,
    ISNULL(c.CustomerName, N'Walk-In Customer') AS CustomerName,
    s.PaymentMethod,
    s.PaymentReference,
    ISNULL(sla.LineCount, 0) AS LineCount,
    ISNULL(sla.TotalWeightKg, CAST(0.000 AS DECIMAL(12,3))) AS TotalWeightKg,
    s.Subtotal,
    s.VATRate,
    s.VATAmount,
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
    b.InvoiceDate,
    b.DueDate,
    b.Subtotal,
    b.ChargesTotal,
    b.VATRate,
    b.VATAmount,
    b.TotalAmount,
    b.PaidTotal,
    b.WithholdingTotal,
    b.CreditMemoTotal,
    b.DebitMemoTotal,
    b.RemainingBalance,
    b.DaysOverdue,
    b.PaymentStatus,
    ISNULL(da.OpenDisputeCount, 0) AS OpenDisputeCount,
    ISNULL(da.TotalDisputeCount, 0) AS TotalDisputeCount,
    u.FullName AS IssuedByName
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
    inv.InvoiceDate,
    inv.DueDate,
    inv.Subtotal,
    inv.ChargesTotal,
    inv.VATRate,
    inv.VATAmount,
    inv.TotalAmount,
    inv.PaidTotal,
    inv.WithholdingTotal,
    inv.CreditMemoTotal,
    inv.DebitMemoTotal,
    inv.RemainingBalance,
    inv.DaysOverdue,
    inv.PaymentStatus,
    ISNULL(ag.AgingBucket, N'Settled') AS AgingBucket,
    inv.OpenDisputeCount,
    inv.IssuedByName
FROM dbo.vw_AI_Invoices AS inv
INNER JOIN dbo.Customer AS c ON c.CustomerID = inv.CustomerID
LEFT  JOIN dbo.vw_ReceivablesAging AS ag ON ag.InvoiceID = inv.InvoiceID;
GO

-- 5.12 Role-Scoped View: Billing Clerk (Orders, Weight Verification & Invoicing Pipeline)
CREATE VIEW dbo.vw_AI_Billing
AS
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
    o.TotalOrderedKg,
    o.EstimatedSubtotal,
    o.ReleaseCount,
    o.TotalReportedKg,
    o.TotalDeliveryReceiptKg,
    o.TotalVerifiedKg,
    o.FlaggedMismatchCount,
    o.InvoiceNo,
    ib.TotalAmount AS InvoicedTotalAmount,
    ib.RemainingBalance AS InvoiceRemainingBalance,
    ib.PaymentStatus AS InvoicePaymentStatus
FROM dbo.vw_AI_Orders AS o
LEFT JOIN dbo.vw_InvoiceBalance AS ib ON ib.OrderID = o.OrderID;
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
    inv.InvoiceDate,
    inv.DueDate,
    inv.Subtotal,
    inv.ChargesTotal,
    inv.VATAmount,
    inv.TotalAmount,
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
    inv.OpenDisputeCount
FROM dbo.vw_AI_Invoices AS inv
INNER JOIN dbo.Customer AS c ON c.CustomerID = inv.CustomerID
LEFT  JOIN dbo.vw_ReceivablesAging AS ag ON ag.InvoiceID = inv.InvoiceID
LEFT  JOIN PaymentCountAgg AS pc ON pc.InvoiceID = inv.InvoiceID;
GO

-- 5.14 Role-Scoped View: Warehouse Staff (Stock, FIFO Batches & Pending Fulfillment — No Pricing/Financials)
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
        CAST(SUM(oi.OrderedKg) AS DECIMAL(12,3)) AS PendingOrderKg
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
    s.OuterDiameterMm,
    s.WallThicknessMm,
    s.LengthM,
    s.StockKg,
    s.ReorderLevelKg,
    CASE WHEN s.StockKg <= s.ReorderLevelKg THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS IsLowStock,
    CASE WHEN s.StockKg <= s.ReorderLevelKg THEN N'Low Stock' ELSE N'OK' END AS StockStatus,
    ISNULL(abc.ActiveBatchCount, 0) AS ActiveBatchCount,
    ob.BatchNo AS OldestActiveBatchNo,
    ob.RemainingKg AS OldestActiveBatchRemainingKg,
    ob.DateRecorded AS OldestActiveBatchDate,
    ISNULL(po.PendingOrderKg, CAST(0.000 AS DECIMAL(12,3))) AS PendingOrderKg,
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
-- SECTION 7: REALISTIC SEED DATA (Mayer Steel Pipe Corporation, Valenzuela City)
-- Exercises trg_InventoryMovement_UpdateStock & sp_DeductStockFIFO end-to-end!
-- All business dates are relative to CAST(GETDATE() AS DATE) so aging buckets
-- and active prices are accurate regardless of execution date.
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
-- 7.3 Seed Item Categories (4)
-- ----------------------------------------------------------------------------
INSERT INTO dbo.ItemCategory (CategoryName)
VALUES
    (N'Black Steel Pipes'),
    (N'Galvanized Iron (GI) Pipes'),
    (N'Structural Steel Tubing'),
    (N'Steel Plates & Fittings');

DECLARE @CatBSP INT = (SELECT CategoryID FROM dbo.ItemCategory WHERE CategoryName = N'Black Steel Pipes');
DECLARE @CatGIP INT = (SELECT CategoryID FROM dbo.ItemCategory WHERE CategoryName = N'Galvanized Iron (GI) Pipes');
DECLARE @CatSST INT = (SELECT CategoryID FROM dbo.ItemCategory WHERE CategoryName = N'Structural Steel Tubing');
DECLARE @CatSPF INT = (SELECT CategoryID FROM dbo.ItemCategory WHERE CategoryName = N'Steel Plates & Fittings');

-- ----------------------------------------------------------------------------
-- 7.4 Seed Steel Items (10 Mayer Steel Pipe Products, Starting StockKg = 0)
-- ----------------------------------------------------------------------------
INSERT INTO dbo.SteelItem (CategoryID, ItemCode, ItemName, OuterDiameterMm, WallThicknessMm, LengthM, StockKg, ReorderLevelKg, IsActive)
VALUES
    (@CatBSP, N'BSP-020-S40', N'2" Sch 40 Black Steel Pipe (ERW)',            60.30,  3.91, 6.00, 0.000, 2000.000, 1),
    (@CatBSP, N'BSP-040-S40', N'4" Sch 40 Black Steel Pipe (ERW)',           114.30,  6.02, 6.00, 0.000, 2500.000, 1),
    (@CatBSP, N'BSP-060-S40', N'6" Sch 40 Black Steel Pipe (Seamless)',      168.30,  7.11, 6.00, 0.000, 3000.000, 1),
    (@CatGIP, N'GIP-015-S40', N'1-1/2" Sch 40 Galvanized Iron Pipe',          48.30,  3.68, 6.00, 0.000, 1500.000, 1),
    (@CatGIP, N'GIP-020-S40', N'2" Sch 40 Galvanized Iron Pipe',              60.30,  3.91, 6.00, 0.000, 2000.000, 1),
    (@CatGIP, N'GIP-040-S40', N'4" Sch 40 Galvanized Iron Pipe',             114.30,  6.02, 6.00, 0.000, 2000.000, 1),
    (@CatSST, N'SST-075-30',  N'75x75mm Square Structural Steel Tube',        75.00,  3.00, 6.00, 0.000, 1800.000, 1),
    (@CatSST, N'SST-100-40',  N'100x100mm Square Structural Steel Tube',     100.00,  4.00, 6.00, 0.000, 2200.000, 1),
    (@CatSPF, N'SPF-MS-100',  N'Mild Steel Checkered Plate 10mm (Cut Strip)',150.00, 10.00, 6.00, 0.000, 1200.000, 1),
    (@CatSPF, N'SPF-FL-040',  N'4" Carbon Steel Weld-Neck Flange Set',       114.30,  8.56, 0.50, 0.000,  800.000, 1);

DECLARE @Item1  INT = (SELECT ItemID FROM dbo.SteelItem WHERE ItemCode = N'BSP-020-S40');
DECLARE @Item2  INT = (SELECT ItemID FROM dbo.SteelItem WHERE ItemCode = N'BSP-040-S40');
DECLARE @Item3  INT = (SELECT ItemID FROM dbo.SteelItem WHERE ItemCode = N'BSP-060-S40');
DECLARE @Item4  INT = (SELECT ItemID FROM dbo.SteelItem WHERE ItemCode = N'GIP-015-S40');
DECLARE @Item5  INT = (SELECT ItemID FROM dbo.SteelItem WHERE ItemCode = N'GIP-020-S40');
DECLARE @Item6  INT = (SELECT ItemID FROM dbo.SteelItem WHERE ItemCode = N'GIP-040-S40');
DECLARE @Item7  INT = (SELECT ItemID FROM dbo.SteelItem WHERE ItemCode = N'SST-075-30');
DECLARE @Item8  INT = (SELECT ItemID FROM dbo.SteelItem WHERE ItemCode = N'SST-100-40');
DECLARE @Item9  INT = (SELECT ItemID FROM dbo.SteelItem WHERE ItemCode = N'SPF-MS-100');
DECLARE @Item10 INT = (SELECT ItemID FROM dbo.SteelItem WHERE ItemCode = N'SPF-FL-040');

-- ----------------------------------------------------------------------------
-- 7.5 Seed Historical & Current Approved PriceList Entries (15 Rows)
-- ----------------------------------------------------------------------------
INSERT INTO dbo.PriceList (ItemID, PricePerKg, EffectiveDate, ApprovedBy, CreatedAt)
VALUES
    -- Historical prices (-180 days)
    (@Item1,  62.50, DATEADD(DAY, -180, @Today), @UserAdmin, DATEADD(DAY, -181, @Now)),
    (@Item2,  66.00, DATEADD(DAY, -180, @Today), @UserAdmin, DATEADD(DAY, -181, @Now)),
    (@Item3,  71.00, DATEADD(DAY, -180, @Today), @UserAdmin, DATEADD(DAY, -181, @Now)),
    (@Item4,  75.00, DATEADD(DAY, -180, @Today), @UserAdmin, DATEADD(DAY, -181, @Now)),
    (@Item5,  76.50, DATEADD(DAY, -180, @Today), @UserAdmin, DATEADD(DAY, -181, @Now)),
    -- Current approved prices (-30 days for revised items; -180 days for stable items)
    (@Item1,  65.00, DATEADD(DAY,  -30, @Today), @UserAdmin, DATEADD(DAY,  -31, @Now)),
    (@Item2,  68.50, DATEADD(DAY,  -30, @Today), @UserAdmin, DATEADD(DAY,  -31, @Now)),
    (@Item3,  74.00, DATEADD(DAY,  -30, @Today), @UserAdmin, DATEADD(DAY,  -31, @Now)),
    (@Item4,  78.00, DATEADD(DAY,  -30, @Today), @UserAdmin, DATEADD(DAY,  -31, @Now)),
    (@Item5,  80.00, DATEADD(DAY,  -30, @Today), @UserAdmin, DATEADD(DAY,  -31, @Now)),
    (@Item6,  82.50, DATEADD(DAY, -180, @Today), @UserAdmin, DATEADD(DAY, -181, @Now)),
    (@Item7,  64.00, DATEADD(DAY, -180, @Today), @UserAdmin, DATEADD(DAY, -181, @Now)),
    (@Item8,  67.50, DATEADD(DAY, -180, @Today), @UserAdmin, DATEADD(DAY, -181, @Now)),
    (@Item9,  58.00, DATEADD(DAY, -180, @Today), @UserAdmin, DATEADD(DAY, -181, @Now)),
    (@Item10, 95.00, DATEADD(DAY, -180, @Today), @UserAdmin, DATEADD(DAY, -181, @Now));

DECLARE @Price1Old INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item1 AND PricePerKg = 62.50);
DECLARE @Price2Old INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item2 AND PricePerKg = 66.00);
DECLARE @Price3Old INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item3 AND PricePerKg = 71.00);
DECLARE @Price5Old INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item5 AND PricePerKg = 76.50);

DECLARE @Price1Cur  INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item1  AND PricePerKg = 65.00);
DECLARE @Price2Cur  INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item2  AND PricePerKg = 68.50);
DECLARE @Price4Cur  INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item4  AND PricePerKg = 78.00);
DECLARE @Price5Cur  INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item5  AND PricePerKg = 80.00);
DECLARE @Price6Cur  INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item6  AND PricePerKg = 82.50);
DECLARE @Price7Cur  INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item7  AND PricePerKg = 64.00);
DECLARE @Price8Cur  INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item8  AND PricePerKg = 67.50);
DECLARE @Price9Cur  INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item9  AND PricePerKg = 58.00);
DECLARE @Price10Cur INT = (SELECT PriceID FROM dbo.PriceList WHERE ItemID = @Item10 AND PricePerKg = 95.00);

-- ----------------------------------------------------------------------------
-- 7.6 Seed Customers (6 Philippine Construction & Steel Trading Clients)
-- Covers CreditTermDays 0, 15, 30, 60 and IsVATExempt = 1 (PEZA)
-- ----------------------------------------------------------------------------
INSERT INTO dbo.Customer (CustomerCode, CustomerName, ContactPerson, ContactNumber, Email, [Address], TIN, CreditTermDays, CreditLimit, IsVATExempt, IsActive)
VALUES
    (N'CUST-0001', N'Valenzuela Metro Hardware & Steel Trading',  N'Arnel P. Bautista',    N'+63 917 512 4081', N'purchasing@valenzuelametro.ph',  N'88 MacArthur Hwy, Karuhatan, Valenzuela City',        N'214-882-310-000',  0,       0.00, 0, 1),
    (N'CUST-0002', N'NorthLuzon Builders & Industrial Corp.',     N'Engr. Ramon T. Aquino',N'+63 917 624 8819', N'procurement@northluzonbuild.ph', N'Lot 14 Sterling Industrial Park, Meycauayan, Bulacan', N'402-119-745-000', 15,  750000.00, 0, 1),
    (N'CUST-0003', N'Sta. Maria Steel Fabricators Inc.',          N'Teresita L. Navarro',  N'+63 918 335 7920', N'ap@stamariasteelfab.ph',         N'Brgy. Pulong Buhangin, Sta. Maria, Bulacan',           N'319-554-608-000', 30, 1500000.00, 0, 1),
    (N'CUST-0004', N'Caloocan Infrastructure & Piping Corp.',     N'Victorino G. Delos Reyes', N'+63 917 801 4456', N'finance@caloocanpiping.ph',  N'421 Rizal Ave Ext, Grace Park, Caloocan City',         N'198-741-223-000', 30, 2000000.00, 0, 1),
    (N'CUST-0005', N'Clark EcoZone Manufacturing & Export Corp.', N'Grace Anne C. Lim',    N'+63 917 944 1205', N'supplychain@clarkecozone.ph',    N'Bldg 7 Clark Freeport Zone, Pampanga (PEZA Reg.)',     N'512-630-889-000', 60, 3000000.00, 1, 1),
    (N'CUST-0006', N'Quezon City Prime Contractors Inc.',         N'Engr. Eduardo S. Tan', N'+63 917 770 3314', N'billing@qcprimecontractors.ph',  N'115 Mindanao Ave, Project 6, Quezon City',             N'275-409-512-000', 60, 2500000.00, 0, 1);

DECLARE @Cust1 INT = (SELECT CustomerID FROM dbo.Customer WHERE CustomerCode = N'CUST-0001');
DECLARE @Cust2 INT = (SELECT CustomerID FROM dbo.Customer WHERE CustomerCode = N'CUST-0002');
DECLARE @Cust3 INT = (SELECT CustomerID FROM dbo.Customer WHERE CustomerCode = N'CUST-0003');
DECLARE @Cust4 INT = (SELECT CustomerID FROM dbo.Customer WHERE CustomerCode = N'CUST-0004');
DECLARE @Cust5 INT = (SELECT CustomerID FROM dbo.Customer WHERE CustomerCode = N'CUST-0005');
DECLARE @Cust6 INT = (SELECT CustomerID FROM dbo.Customer WHERE CustomerCode = N'CUST-0006');

-- ----------------------------------------------------------------------------
-- 7.7 Seed StockBatches (14 Batches) & Initial Stock-In Movements (Multi-Row)
-- Triggers trg_InventoryMovement_UpdateStock in set-based mode to set StockKg
-- ----------------------------------------------------------------------------
INSERT INTO dbo.StockBatch (ItemID, BatchNo, SourceType, QuantityKg, RemainingKg, DateRecorded)
VALUES
    (@Item1,  N'B-2026-0001', N'Produced', 3000.000, 3000.000, DATEADD(DAY, -150, @Now)),
    (@Item1,  N'B-2026-0002', N'Produced', 4500.000, 4500.000, DATEADD(DAY,  -45, @Now)),
    (@Item2,  N'B-2026-0003', N'Produced', 3500.000, 3500.000, DATEADD(DAY, -145, @Now)),
    (@Item2,  N'B-2026-0004', N'Produced', 5000.000, 5000.000, DATEADD(DAY,  -40, @Now)),
    (@Item3,  N'B-2026-0005', N'Received', 6000.000, 6000.000, DATEADD(DAY, -140, @Now)),
    (@Item4,  N'B-2026-0006', N'Received', 2200.000, 2200.000, DATEADD(DAY, -110, @Now)),
    (@Item5,  N'B-2026-0007', N'Produced', 2500.000, 2500.000, DATEADD(DAY, -105, @Now)),
    (@Item5,  N'B-2026-0008', N'Produced', 3500.000, 3500.000, DATEADD(DAY,  -30, @Now)),
    (@Item6,  N'B-2026-0009', N'Received', 5500.000, 5500.000, DATEADD(DAY,  -95, @Now)),
    (@Item7,  N'B-2026-0010', N'Produced', 4800.000, 4800.000, DATEADD(DAY,  -90, @Now)),
    (@Item8,  N'B-2026-0011', N'Produced', 5200.000, 5200.000, DATEADD(DAY,  -85, @Now)),
    (@Item9,  N'B-2026-0012', N'Received', 3600.000, 3600.000, DATEADD(DAY,  -80, @Now)),
    (@Item10, N'B-2026-0013', N'Received', 1100.000, 1100.000, DATEADD(DAY,  -75, @Now)),
    (@Item1,  N'B-2026-0014', N'Received', 2000.000, 2000.000, DATEADD(DAY,  -10, @Now));

-- Single set-based multi-row insert populates SteelItem.StockKg cleanly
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

-- Realistic negative stock adjustment on B-2026-0012 (keeps StockKg == SUM(RemainingKg))
DECLARE @Batch12 INT = (SELECT BatchID FROM dbo.StockBatch WHERE BatchNo = N'B-2026-0012');
UPDATE dbo.StockBatch
SET RemainingKg = RemainingKg - 25.000
WHERE BatchID = @Batch12;

INSERT INTO dbo.InventoryMovement (ItemID, BatchID, MovementType, QuantityKg, Reason, ReferenceNo, MovedBy, MovedAt)
VALUES (@Item9, @Batch12, N'Adjust', -25.000, N'Physical cycle count reconciliation - edge trim scrap variance', N'ADJ-2026-0001', @UserWarehouse, DATEADD(DAY, -20, @Now));
DECLARE @AdjMov1 INT = SCOPE_IDENTITY();

-- ----------------------------------------------------------------------------
-- 7.8 Seed CustomerOrders, OrderItems, WarehouseReleases & ReleaseItems
-- Uses dbo.sp_DeductStockFIFO for all releases to exercise FIFO splitting & alerts
-- ----------------------------------------------------------------------------
DECLARE @PrimaryBatchID INT;

-- ORDER 1 (Invoiced -> INV-2026-0001, Paid with EWT)
INSERT INTO dbo.CustomerOrder (OrderNo, CustomerID, OrderDate, FulfillmentType, [Status], CreatedBy, ConfirmedAt)
VALUES (N'ORD-2026-0001', @Cust3, DATEADD(DAY, -62, @Today), N'Delivery', N'Invoiced', @UserBilling, DATEADD(DAY, -60, @Now));
DECLARE @Ord1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedKg, PriceID, PriceSelectedBy)
VALUES (@Ord1, @Item1, 2000.000, @Price1Old, @UserBilling);
DECLARE @OI1_1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.WarehouseRelease (OrderID, ReleaseDate, DeliveryReceiptNo, ReleasedBy)
VALUES (@Ord1, DATEADD(DAY, -61, @Now), N'DR-2026-0001', @UserWarehouse);
DECLARE @Rel1 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item1, 2000.000, N'Release', N'DR-2026-0001', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel1, @OI1_1, @PrimaryBatchID, 2000.000, 2000.000, 2000.000, 0);
DECLARE @RI1_1 INT = SCOPE_IDENTITY();

-- ORDER 2 (Invoiced -> INV-2026-0002, Overdue 108d [90+ Days]; demonstrates FIFO multi-batch split!)
INSERT INTO dbo.CustomerOrder (OrderNo, CustomerID, OrderDate, FulfillmentType, [Status], CreatedBy, ConfirmedAt)
VALUES (N'ORD-2026-0002', @Cust4, DATEADD(DAY, -140, @Today), N'Delivery', N'Invoiced', @UserBilling, DATEADD(DAY, -138, @Now));
DECLARE @Ord2 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedKg, PriceID, PriceSelectedBy)
VALUES (@Ord2, @Item1, 1500.000, @Price1Old, @UserBilling);
DECLARE @OI2_1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedKg, PriceID, PriceSelectedBy)
VALUES (@Ord2, @Item2, 1000.000, @Price2Old, @UserBilling);
DECLARE @OI2_2 INT = SCOPE_IDENTITY();

INSERT INTO dbo.WarehouseRelease (OrderID, ReleaseDate, DeliveryReceiptNo, ReleasedBy)
VALUES (@Ord2, DATEADD(DAY, -139, @Now), N'DR-2026-0002', @UserWarehouse);
DECLARE @Rel2 INT = SCOPE_IDENTITY();

-- Splits across B-2026-0001 (1,000 kg -> depleted) and B-2026-0002 (500 kg)
INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item1, 1500.000, N'Release', N'DR-2026-0002', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel2, @OI2_1, @PrimaryBatchID, 1500.000, 1500.000, 1500.000, 0);
DECLARE @RI2_1 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item2, 1000.000, N'Release', N'DR-2026-0002', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel2, @OI2_2, @PrimaryBatchID, 1000.000, 1000.000, 1000.000, 0);
DECLARE @RI2_2 INT = SCOPE_IDENTITY();

-- ORDER 3 (Invoiced -> INV-2026-0003, VAT-Exempt PEZA, Overdue 73d [61-90 Days], Resolved Dispute + Credit Memo)
INSERT INTO dbo.CustomerOrder (OrderNo, CustomerID, OrderDate, FulfillmentType, [Status], CreatedBy, ConfirmedAt)
VALUES (N'ORD-2026-0003', @Cust5, DATEADD(DAY, -135, @Today), N'Delivery', N'Invoiced', @UserBilling, DATEADD(DAY, -133, @Now));
DECLARE @Ord3 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedKg, PriceID, PriceSelectedBy)
VALUES (@Ord3, @Item3, 2000.000, @Price3Old, @UserBilling);
DECLARE @OI3_1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.WarehouseRelease (OrderID, ReleaseDate, DeliveryReceiptNo, ReleasedBy)
VALUES (@Ord3, DATEADD(DAY, -134, @Now), N'DR-2026-0003', @UserWarehouse);
DECLARE @Rel3 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item3, 2000.000, N'Release', N'DR-2026-0003', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel3, @OI3_1, @PrimaryBatchID, 2000.000, 2000.000, 2000.000, 0);
DECLARE @RI3_1 INT = SCOPE_IDENTITY();

-- ORDER 4 (Invoiced -> INV-2026-0004, Overdue 44d [31-60 Days], Open Dispute)
INSERT INTO dbo.CustomerOrder (OrderNo, CustomerID, OrderDate, FulfillmentType, [Status], CreatedBy, ConfirmedAt)
VALUES (N'ORD-2026-0004', @Cust3, DATEADD(DAY, -76, @Today), N'Delivery', N'Invoiced', @UserBilling, DATEADD(DAY, -74, @Now));
DECLARE @Ord4 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedKg, PriceID, PriceSelectedBy)
VALUES (@Ord4, @Item5, 1200.000, @Price5Old, @UserBilling);
DECLARE @OI4_1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedKg, PriceID, PriceSelectedBy)
VALUES (@Ord4, @Item7, 800.000, @Price7Cur, @UserBilling);
DECLARE @OI4_2 INT = SCOPE_IDENTITY();

INSERT INTO dbo.WarehouseRelease (OrderID, ReleaseDate, DeliveryReceiptNo, ReleasedBy)
VALUES (@Ord4, DATEADD(DAY, -75, @Now), N'DR-2026-0004', @UserWarehouse);
DECLARE @Rel4 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item5, 1200.000, N'Release', N'DR-2026-0004', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel4, @OI4_1, @PrimaryBatchID, 1200.000, 1200.000, 1200.000, 0);
DECLARE @RI4_1 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item7, 800.000, N'Release', N'DR-2026-0004', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel4, @OI4_2, @PrimaryBatchID, 800.000, 800.000, 800.000, 0);
DECLARE @RI4_2 INT = SCOPE_IDENTITY();

-- ORDER 5 (Invoiced -> INV-2026-0005, Overdue 12d [1-30 Days], Debit Memo; drops GIP-015-S40 to LowStock!)
INSERT INTO dbo.CustomerOrder (OrderNo, CustomerID, OrderDate, FulfillmentType, [Status], CreatedBy, ConfirmedAt)
VALUES (N'ORD-2026-0005', @Cust2, DATEADD(DAY, -29, @Today), N'Pickup', N'Invoiced', @UserBilling, DATEADD(DAY, -27, @Now));
DECLARE @Ord5 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedKg, PriceID, PriceSelectedBy)
VALUES (@Ord5, @Item4, 950.000, @Price4Cur, @UserBilling);
DECLARE @OI5_1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.WarehouseRelease (OrderID, ReleaseDate, DeliveryReceiptNo, ReleasedBy)
VALUES (@Ord5, DATEADD(DAY, -28, @Now), N'DR-2026-0005', @UserWarehouse);
DECLARE @Rel5 INT = SCOPE_IDENTITY();

-- Deducts 950 kg from B-2026-0006 (2,200 -> 1,250 kg <= 1,500 kg reorder => triggers LowStock notification #1!)
INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item4, 950.000, N'Release', N'DR-2026-0005', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel5, @OI5_1, @PrimaryBatchID, 950.000, 950.000, 950.000, 0);
DECLARE @RI5_1 INT = SCOPE_IDENTITY();

-- ORDER 6 (Invoiced -> INV-2026-0006, Current, Partially Paid with EWT)
INSERT INTO dbo.CustomerOrder (OrderNo, CustomerID, OrderDate, FulfillmentType, [Status], CreatedBy, ConfirmedAt)
VALUES (N'ORD-2026-0006', @Cust6, DATEADD(DAY, -17, @Today), N'Delivery', N'Invoiced', @UserBilling, DATEADD(DAY, -15, @Now));
DECLARE @Ord6 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedKg, PriceID, PriceSelectedBy)
VALUES (@Ord6, @Item6, 1200.000, @Price6Cur, @UserBilling);
DECLARE @OI6_1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedKg, PriceID, PriceSelectedBy)
VALUES (@Ord6, @Item8, 1000.000, @Price8Cur, @UserBilling);
DECLARE @OI6_2 INT = SCOPE_IDENTITY();

INSERT INTO dbo.WarehouseRelease (OrderID, ReleaseDate, DeliveryReceiptNo, ReleasedBy)
VALUES (@Ord6, DATEADD(DAY, -16, @Now), N'DR-2026-0006', @UserWarehouse);
DECLARE @Rel6 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item6, 1200.000, N'Release', N'DR-2026-0006', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel6, @OI6_1, @PrimaryBatchID, 1200.000, 1200.000, 1200.000, 0);
DECLARE @RI6_1 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item8, 1000.000, N'Release', N'DR-2026-0006', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel6, @OI6_2, @PrimaryBatchID, 1000.000, 1000.000, 1000.000, 0);
DECLARE @RI6_2 INT = SCOPE_IDENTITY();

-- ORDER 7 (Confirmed — Ready for Invoice Generation)
INSERT INTO dbo.CustomerOrder (OrderNo, CustomerID, OrderDate, FulfillmentType, [Status], CreatedBy, ConfirmedAt)
VALUES (N'ORD-2026-0007', @Cust4, DATEADD(DAY, -4, @Today), N'Delivery', N'Confirmed', @UserBilling, DATEADD(DAY, -2, @Now));
DECLARE @Ord7 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedKg, PriceID, PriceSelectedBy)
VALUES (@Ord7, @Item2, 1200.000, @Price2Cur, @UserBilling);
DECLARE @OI7_1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.WarehouseRelease (OrderID, ReleaseDate, DeliveryReceiptNo, ReleasedBy)
VALUES (@Ord7, DATEADD(DAY, -3, @Now), N'DR-2026-0007', @UserWarehouse);
DECLARE @Rel7 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item2, 1200.000, N'Release', N'DR-2026-0007', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel7, @OI7_1, @PrimaryBatchID, 1200.000, 1200.000, 1200.000, 0);

-- ORDER 8 (Verified — Weights Verified, Awaiting Billing Confirmation)
INSERT INTO dbo.CustomerOrder (OrderNo, CustomerID, OrderDate, FulfillmentType, [Status], CreatedBy, ConfirmedAt)
VALUES (N'ORD-2026-0008', @Cust6, DATEADD(DAY, -3, @Today), N'Pickup', N'Verified', @UserBilling, NULL);
DECLARE @Ord8 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedKg, PriceID, PriceSelectedBy)
VALUES (@Ord8, @Item9, 600.000, @Price9Cur, @UserBilling);
DECLARE @OI8_1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.WarehouseRelease (OrderID, ReleaseDate, DeliveryReceiptNo, ReleasedBy)
VALUES (@Ord8, DATEADD(DAY, -2, @Now), N'DR-2026-0008', @UserWarehouse);
DECLARE @Rel8 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item9, 600.000, N'Release', N'DR-2026-0008', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel8, @OI8_1, @PrimaryBatchID, 600.000, 600.000, 600.000, 0);

-- ORDER 9 (Released — FLAGGED WEIGHT MISMATCH + WeightMismatch Notification!)
INSERT INTO dbo.CustomerOrder (OrderNo, CustomerID, OrderDate, FulfillmentType, [Status], CreatedBy, ConfirmedAt)
VALUES (N'ORD-2026-0009', @Cust2, DATEADD(DAY, -2, @Today), N'Delivery', N'Released', @UserBilling, NULL);
DECLARE @Ord9 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedKg, PriceID, PriceSelectedBy)
VALUES (@Ord9, @Item5, 1000.000, @Price5Cur, @UserBilling);
DECLARE @OI9_1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.WarehouseRelease (OrderID, ReleaseDate, DeliveryReceiptNo, ReleasedBy)
VALUES (@Ord9, DATEADD(DAY, -1, @Now), N'DR-2026-0009', @UserWarehouse);
DECLARE @Rel9 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item5, 1020.000, N'Release', N'DR-2026-0009', @UserWarehouse, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.ReleaseItem (ReleaseID, OrderItemID, BatchID, ReportedKg, DeliveryReceiptKg, VerifiedKg, IsFlagged)
VALUES (@Rel9, @OI9_1, @PrimaryBatchID, 1020.000, 985.500, NULL, 1);

INSERT INTO dbo.[Notification] (RoleID, NotificationType, ItemID, ReleaseID, [Message], IsRead, CreatedAt)
VALUES (
    @RoleBilling,
    N'WeightMismatch',
    @Item5,
    @Rel9,
    N'Weight mismatch flagged on DR-2026-0009 (ORD-2026-0009): Reported 1,020.000 kg vs Delivery Receipt 985.500 kg (-34.500 kg variance) for GIP-020-S40.',
    0,
    DATEADD(HOUR, -18, @Now)
);

-- ORDER 10 (Pending — Awaiting Warehouse Release)
INSERT INTO dbo.CustomerOrder (OrderNo, CustomerID, OrderDate, FulfillmentType, [Status], CreatedBy, ConfirmedAt)
VALUES (N'ORD-2026-0010', @Cust3, @Today, N'Delivery', N'Pending', @UserBilling, NULL);
DECLARE @Ord10 INT = SCOPE_IDENTITY();

INSERT INTO dbo.OrderItem (OrderID, ItemID, OrderedKg, PriceID, PriceSelectedBy)
VALUES
    (@Ord10, @Item1, 1500.000, @Price1Cur, @UserBilling),
    (@Ord10, @Item7,  500.000, @Price7Cur, @UserBilling);

-- ----------------------------------------------------------------------------
-- 7.9 Seed POS Sales & SaleItems (1 Cash POS Sale + 1 Credit POS Sale)
-- ----------------------------------------------------------------------------

-- SALE 1: Cash POS Sale (450 kg SPF-FL-040 => drops stock to 650 kg <= 800 kg => triggers LowStock #2!)
INSERT INTO dbo.Sale (ReceiptNo, CustomerID, SaleDate, PaymentMethod, PaymentReference, Subtotal, VATRate, VATAmount, TotalAmount, AmountTendered, ChangeAmount, ProcessedBy)
VALUES (N'POS-2026-0001', @Cust1, DATEADD(DAY, -6, @Now), N'Cash', NULL, 42750.00, 12.00, 5130.00, 47880.00, 48000.00, 120.00, @UserBilling);
DECLARE @Sale1 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item10, 450.000, N'Sale', N'POS-2026-0001', @UserBilling, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.SaleItem (SaleID, ItemID, BatchID, PriceID, WeightKg, PricePerKg, LineTotal)
VALUES (@Sale1, @Item10, @PrimaryBatchID, @Price10Cur, 450.000, 95.00, 42750.00);

-- SALE 2: Credit POS Sale (Linked to INV-2026-0007 via SaleID to demonstrate CK_Invoice_SourceXOR)
INSERT INTO dbo.Sale (ReceiptNo, CustomerID, SaleDate, PaymentMethod, PaymentReference, Subtotal, VATRate, VATAmount, TotalAmount, AmountTendered, ChangeAmount, ProcessedBy)
VALUES (N'POS-2026-0002', @Cust2, DATEADD(DAY, -5, @Now), N'Credit', N'CR-AUTH-2026-02', 52000.00, 12.00, 6240.00, 58240.00, NULL, NULL, @UserBilling);
DECLARE @Sale2 INT = SCOPE_IDENTITY();

INSERT INTO @FifoTrace EXEC dbo.sp_DeductStockFIFO @Item1, 800.000, N'Sale', N'POS-2026-0002', @UserBilling, @PrimaryBatchID OUTPUT;
INSERT INTO dbo.SaleItem (SaleID, ItemID, BatchID, PriceID, WeightKg, PricePerKg, LineTotal)
VALUES (@Sale2, @Item1, @PrimaryBatchID, @Price1Cur, 800.000, 65.00, 52000.00);

-- ----------------------------------------------------------------------------
-- 7.10 Seed Invoices, InvoiceLines & InvoiceCharges (7 Invoices, 100% Exact Math)
-- Covers Paid, Partially Paid, Unpaid, Overdue across all 5 aging buckets,
-- 12.00% VAT & 0.00% VAT-Exempt (VATAmount = ROUND((Subtotal + ChargesTotal) * VATRate / 100.0, 2)),
-- plus OrderID vs SaleID SourceXOR!
-- ----------------------------------------------------------------------------

-- INV-2026-0001 (Order 1 | Cust 3, 30d, 12.00% VAT | Paid via EWT + Bank Transfer)
INSERT INTO dbo.Invoice (InvoiceNo, CustomerID, OrderID, SaleID, InvoiceDate, DueDate, Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, IssuedBy)
VALUES (N'INV-2026-0001', @Cust3, @Ord1, NULL, DATEADD(DAY, -60, @Today), DATEADD(DAY, -30, @Today), 125000.00, 3500.00, 12.00, 15420.00, 143920.00, @UserBilling);
DECLARE @Inv1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.InvoiceLine (InvoiceID, ItemID, ReleaseItemID, PriceID, QuantityKg, PricePerKg, LineTotal)
VALUES (@Inv1, @Item1, @RI1_1, @Price1Old, 2000.000, 62.50, 125000.00);

INSERT INTO dbo.InvoiceCharge (InvoiceID, ChargeType, [Description], Amount)
VALUES (@Inv1, N'Delivery', N'Trucking delivery to Sta. Maria, Bulacan', 3500.00);

-- INV-2026-0002 (Order 2 | Cust 4, 30d, 12.00% VAT | Overdue 108d [90+ Days], partial Check payment)
INSERT INTO dbo.Invoice (InvoiceNo, CustomerID, OrderID, SaleID, InvoiceDate, DueDate, Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, IssuedBy)
VALUES (N'INV-2026-0002', @Cust4, @Ord2, NULL, DATEADD(DAY, -138, @Today), DATEADD(DAY, -108, @Today), 159750.00, 2250.00, 12.00, 19440.00, 181440.00, @UserBilling);
DECLARE @Inv2 INT = SCOPE_IDENTITY();

INSERT INTO dbo.InvoiceLine (InvoiceID, ItemID, ReleaseItemID, PriceID, QuantityKg, PricePerKg, LineTotal)
VALUES
    (@Inv2, @Item1, @RI2_1, @Price1Old, 1500.000, 62.50, 93750.00),
    (@Inv2, @Item2, @RI2_2, @Price2Old, 1000.000, 66.00, 66000.00);

INSERT INTO dbo.InvoiceCharge (InvoiceID, ChargeType, [Description], Amount)
VALUES (@Inv2, N'Handling', N'Overhead crane loading and steel strapping', 2250.00);

-- INV-2026-0003 (Order 3 | Cust 5, 60d, 0.00% PEZA VAT-Exempt | Overdue 73d [61-90 Days], Resolved Dispute + Credit Memo)
INSERT INTO dbo.Invoice (InvoiceNo, CustomerID, OrderID, SaleID, InvoiceDate, DueDate, Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, IssuedBy)
VALUES (N'INV-2026-0003', @Cust5, @Ord3, NULL, DATEADD(DAY, -133, @Today), DATEADD(DAY, -73, @Today), 142000.00, 8000.00, 0.00, 0.00, 150000.00, @UserBilling);
DECLARE @Inv3 INT = SCOPE_IDENTITY();

INSERT INTO dbo.InvoiceLine (InvoiceID, ItemID, ReleaseItemID, PriceID, QuantityKg, PricePerKg, LineTotal)
VALUES (@Inv3, @Item3, @RI3_1, @Price3Old, 2000.000, 71.00, 142000.00);

INSERT INTO dbo.InvoiceCharge (InvoiceID, ChargeType, [Description], Amount)
VALUES (@Inv3, N'Delivery', N'Flatbed delivery to Clark Freeport Zone, Pampanga', 8000.00);

-- INV-2026-0004 (Order 4 | Cust 3, 30d, 12.00% VAT | Overdue 44d [31-60 Days], Open Price Dispute)
INSERT INTO dbo.Invoice (InvoiceNo, CustomerID, OrderID, SaleID, InvoiceDate, DueDate, Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, IssuedBy)
VALUES (N'INV-2026-0004', @Cust3, @Ord4, NULL, DATEADD(DAY, -74, @Today), DATEADD(DAY, -44, @Today), 143000.00, 2000.00, 12.00, 17400.00, 162400.00, @UserBilling);
DECLARE @Inv4 INT = SCOPE_IDENTITY();

INSERT INTO dbo.InvoiceLine (InvoiceID, ItemID, ReleaseItemID, PriceID, QuantityKg, PricePerKg, LineTotal)
VALUES
    (@Inv4, @Item5, @RI4_1, @Price5Old, 1200.000, 76.50, 91800.00),
    (@Inv4, @Item7, @RI4_2, @Price7Cur,  800.000, 64.00, 51200.00);

INSERT INTO dbo.InvoiceCharge (InvoiceID, ChargeType, [Description], Amount)
VALUES (@Inv4, N'Delivery', N'Standard delivery to Sta. Maria fabrication yard', 2000.00);

-- INV-2026-0005 (Order 5 | Cust 2, 15d, 12.00% VAT | Overdue 12d [1-30 Days], Debit Memo)
INSERT INTO dbo.Invoice (InvoiceNo, CustomerID, OrderID, SaleID, InvoiceDate, DueDate, Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, IssuedBy)
VALUES (N'INV-2026-0005', @Cust2, @Ord5, NULL, DATEADD(DAY, -27, @Today), DATEADD(DAY, -12, @Today), 74100.00, 1900.00, 12.00, 9120.00, 85120.00, @UserBilling);
DECLARE @Inv5 INT = SCOPE_IDENTITY();

INSERT INTO dbo.InvoiceLine (InvoiceID, ItemID, ReleaseItemID, PriceID, QuantityKg, PricePerKg, LineTotal)
VALUES (@Inv5, @Item4, @RI5_1, @Price4Cur, 950.000, 78.00, 74100.00);

INSERT INTO dbo.InvoiceCharge (InvoiceID, ChargeType, [Description], Amount)
VALUES (@Inv5, N'Service', N'Custom pipe end beveling and threading', 1900.00);

-- INV-2026-0006 (Order 6 | Cust 6, 60d, 12.00% VAT | Current, Partially Paid with EWT)
INSERT INTO dbo.Invoice (InvoiceNo, CustomerID, OrderID, SaleID, InvoiceDate, DueDate, Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, IssuedBy)
VALUES (N'INV-2026-0006', @Cust6, @Ord6, NULL, DATEADD(DAY, -15, @Today), DATEADD(DAY, 45, @Today), 166500.00, 4500.00, 12.00, 20520.00, 191520.00, @UserBilling);
DECLARE @Inv6 INT = SCOPE_IDENTITY();

INSERT INTO dbo.InvoiceLine (InvoiceID, ItemID, ReleaseItemID, PriceID, QuantityKg, PricePerKg, LineTotal)
VALUES
    (@Inv6, @Item6, @RI6_1, @Price6Cur, 1200.000, 82.50, 99000.00),
    (@Inv6, @Item8, @RI6_2, @Price8Cur, 1000.000, 67.50, 67500.00);

INSERT INTO dbo.InvoiceCharge (InvoiceID, ChargeType, [Description], Amount)
VALUES (@Inv6, N'Delivery', N'10-wheeler flatbed delivery to Quezon City job site', 4500.00);

-- INV-2026-0007 (Sale 2 — Credit POS Sale | Cust 2, 15d, 12.00% VAT | Current, Unpaid; OrderID IS NULL!)
INSERT INTO dbo.Invoice (InvoiceNo, CustomerID, OrderID, SaleID, InvoiceDate, DueDate, Subtotal, ChargesTotal, VATRate, VATAmount, TotalAmount, IssuedBy)
VALUES (N'INV-2026-0007', @Cust2, NULL, @Sale2, DATEADD(DAY, -5, @Today), DATEADD(DAY, 10, @Today), 52000.00, 0.00, 12.00, 6240.00, 58240.00, @UserBilling);
DECLARE @Inv7 INT = SCOPE_IDENTITY();

INSERT INTO dbo.InvoiceLine (InvoiceID, ItemID, ReleaseItemID, PriceID, QuantityKg, PricePerKg, LineTotal)
VALUES (@Inv7, @Item1, NULL, @Price1Cur, 800.000, 65.00, 52000.00);

-- ----------------------------------------------------------------------------
-- 7.11 Seed Payments (Including BIR Form 2307 Expanded Withholding Tax / EWT)
-- ----------------------------------------------------------------------------
INSERT INTO dbo.Payment (InvoiceID, PaymentDate, AmountReceived, WithholdingTax, PaymentMethod, ReferenceNo, RecordedBy)
VALUES
    -- Full settlement of INV-2026-0001 (142,635.00 cash + 1,285.00 1% EWT = 143,920.00)
    (@Inv1, DATEADD(DAY,  -35, @Today), 142635.00, 1285.00, N'Bank Transfer', N'BDO-TR-88412 / BIR2307-0411', @UserAccounting),
    -- Partial check payment against INV-2026-0002 (leaves 131,440.00 overdue 90+ days)
    (@Inv2, DATEADD(DAY, -100, @Today),  50000.00,    0.00, N'Check',         N'MBTC-CHK-44102',              @UserAccounting),
    -- Partial payment + 1% EWT against INV-2026-0006 (leaves 99,810.00 current)
    (@Inv6, DATEADD(DAY,   -5, @Today),  90000.00, 1710.00, N'Bank Transfer', N'BPI-FT-99301 / BIR2307-0589', @UserAccounting);

-- ----------------------------------------------------------------------------
-- 7.12 Seed Billing Disputes (1 Resolved, 1 Open) & Adjustment Memos (1 Credit, 1 Debit)
-- ----------------------------------------------------------------------------
INSERT INTO dbo.BillingDispute (InvoiceID, DisputeType, [Description], [Status], DateFiled, DateResolved, RecordedBy)
VALUES (
    @Inv3,
    N'Quantity',
    N'Customer weighbridge recorded 1,950.000 kg vs invoiced 2,000.000 kg (50.000 kg shortage confirmed against Clark Freeport gate scale slip).',
    N'Resolved',
    DATEADD(DAY, -120, @Today),
    DATEADD(DAY, -115, @Today),
    @UserAccounting
);
DECLARE @Disp1 INT = SCOPE_IDENTITY();

INSERT INTO dbo.BillingDispute (InvoiceID, DisputeType, [Description], [Status], DateFiled, DateResolved, RecordedBy)
VALUES (
    @Inv4,
    N'Price',
    N'Customer claims agreed verbal discount of PHP 1.50/kg on 2" Sch 40 GI Pipe; escalated to Admin / Management for price list verification.',
    N'Open',
    DATEADD(DAY, -20, @Today),
    NULL,
    @UserAccounting
);

-- Credit Memo linked to Resolved Dispute 1 (50 kg x 71.00 = 3,550.00)
INSERT INTO dbo.AdjustmentMemo (MemoNo, InvoiceID, DisputeID, MemoType, Amount, Reason, IssueDate, IssuedBy)
VALUES (
    N'CM-2026-0001',
    @Inv3,
    @Disp1,
    N'Credit',
    3550.00,
    N'Approved credit for verified 50.000 kg delivery shortage on INV-2026-0003 (PEZA VAT-Exempt).',
    DATEADD(DAY, -115, @Today),
    @UserAccounting
);
DECLARE @Memo1 INT = SCOPE_IDENTITY();

-- Debit Memo on INV-2026-0005 (overtime staging fee)
INSERT INTO dbo.AdjustmentMemo (MemoNo, InvoiceID, DisputeID, MemoType, Amount, Reason, IssueDate, IssuedBy)
VALUES (
    N'DM-2026-0001',
    @Inv5,
    NULL,
    N'Debit',
    1500.00,
    N'Additional overtime crane staging requested during customer pickup.',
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
    N'Overdue receivables alert: INV-2026-0002 (Caloocan Infrastructure & Piping Corp.) has PHP 131,440.00 past due by more than 90 days.',
    0,
    DATEADD(HOUR, -6, @Now)
);

-- ----------------------------------------------------------------------------
-- 7.13 Seed AuditLog & AIQueryLog Samples
-- ----------------------------------------------------------------------------
INSERT INTO dbo.AuditLog (UserID, TableName, RecordID, ActionType, OldValue, NewValue, ChangedAt)
VALUES
    (@UserAdmin,      N'PriceList',         @Price1Cur, N'Insert', NULL, N'{"ItemCode":"BSP-020-S40","PricePerKg":65.00}', DATEADD(DAY, -31, @Now)),
    (@UserWarehouse,  N'InventoryMovement', @AdjMov1,   N'Insert', NULL, N'{"MovementType":"Adjust","BatchNo":"B-2026-0012","QuantityKg":-25.000,"Reason":"Physical cycle count reconciliation - edge trim scrap variance"}', DATEADD(DAY, -20, @Now)),
    (@UserBilling,    N'CustomerOrder',     @Ord6,      N'Update', N'{"Status":"Verified"}', N'{"Status":"Confirmed"}', DATEADD(DAY, -15, @Now)),
    (@UserAccounting, N'AdjustmentMemo',    @Memo1,     N'Insert', NULL, N'{"MemoNo":"CM-2026-0001","MemoType":"Credit","Amount":3550.00}', DATEADD(DAY, -115, @Now));

INSERT INTO dbo.AIQueryLog (UserID, QuestionText, GeneratedSQL, WasExecuted, ResultRowCount, AskedAt)
VALUES
    (@UserAdmin,      N'Show all overdue invoices grouped by aging bucket and total remaining balance.',
                      N'SELECT AgingBucket, COUNT(*) AS InvoiceCount, SUM(RemainingBalance) AS TotalBalance FROM dbo.vw_ReceivablesAging WHERE DaysOverdue > 0 GROUP BY AgingBucket ORDER BY TotalBalance DESC;',
                      1, 4, DATEADD(HOUR, -5, @Now)),
    (@UserWarehouse,  N'Which steel pipe items are currently at or below their reorder level?',
                      N'SELECT ItemCode, ItemName, StockKg, ReorderLevelKg, OldestActiveBatchNo FROM dbo.vw_AI_Warehouse WHERE IsLowStock = 1 ORDER BY StockKg ASC;',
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
DECLARE @StockMismatches INT = (
    SELECT COUNT(*)
    FROM dbo.SteelItem AS s
    LEFT JOIN (
        SELECT ItemID, SUM(RemainingKg) AS BatchSumKg
        FROM dbo.StockBatch
        GROUP BY ItemID
    ) AS b ON b.ItemID = s.ItemID
    WHERE s.StockKg <> ISNULL(b.BatchSumKg, 0)
);

PRINT N'========================================================================';
PRINT N'  KiloBillDB Deployment Summary (Mayer Steel Pipe Corporation)';
PRINT N'========================================================================';
PRINT CONCAT(N'  Tables          : ', @TableCount,   N' (Expected: 23)');
PRINT CONCAT(N'  Foreign Keys    : ', @FKCount,      N' (Expected: 46)');
PRINT CONCAT(N'  Views           : ', @ViewCount,    N' (Expected: 14)');
PRINT CONCAT(N'  Stored Procs    : ', @ProcCount,    N' (Expected: 1)');
PRINT CONCAT(N'  Triggers        : ', @TriggerCount, N' (Expected: 4)');
PRINT CONCAT(N'  Stock Mismatches: ', @StockMismatches, N' (Expected: 0 — SteelItem.StockKg == SUM(StockBatch.RemainingKg))');
PRINT N'========================================================================';

SELECT
    @TableCount      AS TableCount,
    @FKCount         AS ForeignKeyCount,
    @ViewCount       AS ViewCount,
    @ProcCount       AS StoredProcCount,
    @TriggerCount    AS TriggerCount,
    @StockMismatches AS StockBalanceMismatches;
GO

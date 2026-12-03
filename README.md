# KiloBill — Per-Kilo Steel Billing, Inventory, POS & Receivables System

**Client:** Mayer Steel Pipe Corporation — Valenzuela City, Philippines  
**Stack:** Node.js · Express · Microsoft SQL Server (`KiloBillDB`) · Vanilla HTML5 / CSS3 / ES6+ · Zero-Dependency SVG Charts

KiloBill is a LAN-ready, offline-capable enterprise web application engineered for weight-based (per-kilogram) steel pipe manufacturing and distribution. It enforces strict 4-role separation of duties, database-level FIFO inventory deduction, BIR-compliant VAT & EWT billing, immutable invoices and audit trails, interactive executive graphs, print-ready business documents, and a role-scoped Bilingual (English / Filipino / Taglish) AI Billing Assistant.

---

## 1. Architecture & Tech Stack

| Layer | Technology / Details |
|---|---|
| **Database** | Microsoft SQL Server (`KiloBillDB` — SSMS 22 / LocalDB / SQL Server Express & Standard): **23 tables**, **46 `NO ACTION` foreign keys**, **14 read-only views**, **1 FIFO stored procedure** (`dbo.sp_DeductStockFIFO`), **4 triggers**, and **1 restricted read-only SQL login** (`kilobill_ai_readonly`). |
| **Backend API** | Node.js + Express (`server.js`), parameterized SQL via `mssql` (supports Windows Auth via `msnodesqlv8`/ODBC for `(localdb)\MSSQLLocalDB` AND SQL Auth via `tedious` TCP/IP for LAN SQL Server), PBKDF2-SHA512 password hashing (`100,000` iterations, `crypto.timingSafeEqual`), 15-minute inactivity session timeout, and ACID transactions. |
| **Frontend UI** | 100% offline-ready LAN SPA (`public/index.html`, `public/css/styles.css`, Vanilla JS) — zero external CDN dependencies. Deep Navy (`#1B365D`) & Copper (`#C86D1F`) industrial design system, tabular numerals for `₱` and `kg`, responsive SVG charts (`window.KiloCharts`), optional Web Serial API digital scale support, and dedicated `@media print` stylesheets. |

### Project Structure

```text
Web_KiloBill/
├── KiloBill_Database.sql       # Complete SSMS 22 production SQL script (schema + views + triggers + FIFO proc + seed)
├── package.json                # Node.js dependencies & npm scripts
├── .env.example                # Environment template (LocalDB Windows Auth & LAN SQL Server TCP/IP)
├── .env                        # Active local environment configuration
├── server.js                   # Express server entry point & route mounting
├── db.js                       # SQL Server pool, parameterized query, ACID tx, FIFO proc, AuditLog & AI read-only executor
├── middleware/
│   └── auth.js                 # PBKDF2-SHA512 hashing, 15-min inactivity session store, requireAuth & requireRole RBAC
├── routes/
│   ├── auth.js                 # Login, logout, /me, change-password
│   ├── dashboard.js            # Role-tailored KPIs, notifications & SVG chart datasets
│   ├── users.js                # Roles, users CRUD, password reset, audit-logs, notifications & executive reports
│   ├── ai.js                   # Bilingual AI Billing Assistant, SQL validator & kilobill_ai_readonly executor
│   ├── customers.js            # Customer directory, live unpaid balances, CSV bulk import
│   ├── orders.js               # Customer orders, live stock & credit-limit checks, delivery confirmation, price overrides
│   ├── releases.js             # Warehouse releases (FIFO deduction) & Billing weight verification/mismatch flagging
│   ├── prices.js               # Dynamic per-kilo PriceList approvals, history & uninvoiced order overrides
│   ├── invoices.js             # BIR VAT invoicing, additional charges, immutability enforcement
│   ├── payments.js             # Payment + EWT recording, 5-bucket Receivables Aging & printable SOA
│   ├── disputes.js             # Billing disputes & Credit/Debit Adjustment Memos
│   ├── pos.js                  # Counter Point of Sale (Cash/Check/Bank/Credit auto-invoice) & FIFO deduction
│   └── inventory.js            # Categories, steel items, FIFO stock batches, Stock-In & reasoned Stock Adjustments
└── public/
    ├── index.html              # SPA shell & print container
    ├── css/styles.css          # Industrial Navy/Copper design system & @media print rules
    └── js/
        ├── api.js              # window.KiloBill helpers (API client, formatters, modals, toasts, printHtml, router)
        ├── charts.js           # window.KiloCharts (Line/Area, Donut & Horizontal/Vertical Bar SVG charts)
        ├── app.js              # Login, Force Password Change, 15-min inactivity timer, role sidebar & Dashboard
        └── screens/
            ├── admin.js        # Price List, Executive Reports, Users, Audit Log & Bilingual AI Assistant
            ├── customers.js    # Customers & CSV import
            ├── orders.js       # Orders & Fulfillment + Verify Released Quantity
            ├── invoicing.js    # Issue & Print Invoice + Disputes & Credit/Debit Memos
            ├── receivables.js  # Receivables, Payments & EWT, Aging Report (Graphs) & Customer SOA
            ├── pos.js          # Point of Sale + Optional Web Serial Digital Scale + Thermal/A4 Receipt
            └── inventory.js    # Inventory, FIFO Batches, Stock-In, Warehouse Release & Adjustments
```

---

## 2. Database Setup in SSMS 22 (`KiloBill_Database.sql`)

1. Open **SQL Server Management Studio (SSMS 22)** and connect to your SQL Server instance:
   - **Local Development:** `(localdb)\MSSQLLocalDB` (Windows Authentication)
   - **Office LAN Server:** `SERVERNAME\SQLEXPRESS` or `192.168.x.x,1433` (Windows or SQL Authentication)
2. Open `KiloBill_Database.sql` (`File → Open → File...`).
3. Click **Execute (`F5`)**.
   - By default, Section 1 performs a clean drop-and-recreate of `KiloBillDB` so the script runs cleanly from top to bottom. *(To preserve an existing database, comment out the `DROP DATABASE` block in Section 1 before executing.)*
4. Confirm completion with **0 errors**. The script creates:
   - **23 Tables** & **46 `NO ACTION` Foreign Keys**
   - **4 Triggers:** `trg_Invoice_PreventUpdate`, `trg_InvoiceLine_PreventUpdate`, `trg_AuditLog_PreventModify`, `trg_InventoryMovement_UpdateStock`
   - **1 FIFO Stored Procedure:** `sp_DeductStockFIFO`
   - **14 Read-Only Views:** `vw_CurrentPriceList`, `vw_InvoiceBalance`, `vw_ReceivablesAging`, `vw_AI_Inventory`, `vw_AI_StockBatches`, `vw_AI_Orders`, `vw_AI_Sales`, `vw_AI_Invoices`, `vw_AI_Payments`, `vw_AI_Disputes`, `vw_AI_Admin`, `vw_AI_Billing`, `vw_AI_Accounting`, `vw_AI_Warehouse`
   - **Read-Only AI Principal:** `kilobill_ai_readonly` (default password: `KiloBill_AI_ReadOnly!2026` — granted `SELECT` only on the 14 views; base tables, DML, DDL, and `EXEC` explicitly denied)
   - **Realistic Seed Data** for Mayer Steel Pipe Corporation (4 staff accounts, steel pipe catalog, FIFO stock batches, approved price history, customers, orders, releases, invoices, payments with EWT, disputes, adjustment memos, POS sales, audit logs, and sample AI query logs).

---

## 3. Environment Configuration (`.env`)

Copy `.env.example` to `.env` (already pre-configured for local development) and select your connection mode:

### Option A: LocalDB with Windows Authentication (Default)

```env
PORT=3000
NODE_ENV=development

DB_AUTH_MODE=windows
DB_ODBC_DRIVER=ODBC Driver 17 for SQL Server
DB_SERVER=(localdb)\MSSQLLocalDB
DB_DATABASE=KiloBillDB

AI_DB_USER=kilobill_ai_readonly
AI_DB_PASSWORD=KiloBill_AI_ReadOnly!2026
SESSION_INACTIVITY_MINUTES=15

# Optional: Enable LLM schema-only SQL generation (leave blank to run 100% offline over LAN)
AI_PROVIDER=
AI_API_KEY=
AI_MODEL=
```

> **Note:** On machines with ODBC Driver 18 installed instead of 17, set `DB_ODBC_DRIVER=ODBC Driver 18 for SQL Server`.

### Option B: LAN SQL Server (Express / Standard over TCP/IP)

```env
PORT=3000
NODE_ENV=production

DB_AUTH_MODE=sql
DB_SERVER=192.168.1.10\SQLEXPRESS
DB_PORT=1433
DB_DATABASE=KiloBillDB
DB_USER=kilobill_app
DB_PASSWORD=ChangeMeInProduction!
DB_ENCRYPT=false
DB_TRUST_SERVER_CERTIFICATE=true

# Dedicated Read-Only AI SQL Login (created by KiloBill_Database.sql)
AI_DB_USER=kilobill_ai_readonly
AI_DB_PASSWORD=KiloBill_AI_ReadOnly!2026
SESSION_INACTIVITY_MINUTES=15
```

---

## 4. Installation & Running the Application

**Prerequisites:** Node.js v18+ (verified on Node `v22.23.5`) and SQL Server (`(localdb)\MSSQLLocalDB` or LAN SQL Server) with `KiloBillDB` deployed.

```powershell
cd c:\Users\sakur\source\repos\Web_KiloBill
npm install
npm start
```

*(For development with auto-reload, run `npm run dev`.)*

Open your browser at:
- **Local:** `http://localhost:3000`
- **LAN Devices:** `http://<server-lan-ip>:3000`

Health check endpoint: `GET http://localhost:3000/api/health` (verifies live SQL Server connectivity to `KiloBillDB`).

---

## 5. Demo Accounts & 4-Role RBAC Matrix

The login screen includes **1-Click Quick-Fill Demo Account chips** for rapid testing and defense demonstrations:

| Role | Username | Password | Staff Name |
|---|---|---|---|
| **Admin / Management** | `admin` | `Admin@2026` | Roberto M. Mendoza |
| **Billing Clerk** | `billing` | `Billing@2026` | Clarissa D. Santos |
| **Accounting Staff** | `accounting` | `Accounting@2026` | Marisol V. Reyes |
| **Warehouse Staff** | `warehouse` | `Warehouse@2026` | Danilo R. Villanueva |

### Separation of Duties (RBAC Matrix)

| Capability / Module | Admin / Management | Billing Clerk | Accounting Staff | Warehouse Staff |
|---|:---:|:---:|:---:|:---:|
| Role-Filtered Dashboard & Notifications | Full | Role View | Role View | Role View |
| Customers CRUD & CSV Import | View | **Full CRUD** | View | No |
| Customer Orders (Create / Confirm / Cancel) | View + **Price Override** | **Full** | No | View |
| Warehouse Release Submission (FIFO) | View | View | No | **Submit** |
| Verify Released Quantity & Mismatch Flagging | View | **Verify / Resolve** | No | View |
| Dynamic Price List (Approve New Price) | **Approve & Override** | View Only | No | No |
| Issue & Print BIR Invoices (Immutable) | View | **Issue & Print** | View | No |
| Record Payments + EWT, Aging Report & SOA | View / Reports | View Unpaid/Overdue | **Full** | No |
| Billing Disputes & Credit/Debit Memos | View | **File / Resolve / Issue** | View Only | No |
| Point of Sale (POS) & Official Receipts | View | **Process Sales** | No | No |
| Steel Items, Categories, Stock-In & Adjustments | View / Summary | View Items | View Items | **Full** |
| Executive Reports (Daily Sales & Inventory) | **Full + CSV/Print** | No | No | Inventory Only |
| User Accounts & Immutable Audit Log | **Full** | No | No | No |
| Bilingual AI Billing Assistant | **Admin Views** | **Billing Views** | **Accounting Views** | **Warehouse Views** |

---

## 6. Overview of the 12 Web Screens

1. **Login & Force Password Change:** Split-panel branded sign-in, 1-click demo role chips, mandatory password change flow (`MustChangePassword = 1`), self-service Change Password, and automatic 15-minute inactivity logout with warning banner.
2. **Role-Filtered Dashboard:** Role-specific KPI cards, live unread notification bell, quick actions, and interactive SVG graphs (14-Day Sales Trend, Receivables Aging Donut, Payment Methods Breakdown, and Steel Stock vs. Reorder Threshold).
3. **Customers:** Searchable directory with credit terms (`0/15/30/60` days), credit limit utilization bars, live unpaid balances, VAT-exempt status, soft deactivate/reactivate, and CSV bulk import.
4. **Orders & Fulfillment:** Status filters, order builder showing read-only steel specs (OD / Wall / Length), live stock vs. production availability badge, live credit-limit warning, delivery/pickup confirmation, and pending cancellation.
5. **Verify Released Quantity:** Side-by-side comparison of Ordered kg, Warehouse Reported kg, and Billing Delivery Receipt kg; automatically flags mismatches (`IsFlagged = 1`) and alerts Billing before resolving verified weight.
6. **Dynamic Price List:** Active approved per-kilo prices, interactive **Historical Price Trend Line Chart** per steel item, Admin price approval with effective dates, and Admin transition price overrides on uninvoiced orders.
7. **Issue & Print Invoice:** Verified-orders queue (`VerifiedKg` locked to `ReleaseItemID` & `PriceID`), additional charges builder (Delivery / Handling / Service / Other), auto-computed 12% or 0% BIR VAT and Due Date, immutability enforcement, and printable A4 BIR Sales Invoice.
8. **Receivables, Payments, Aging & SOA:** Live `vw_InvoiceBalance` ledger, Accounting Payment + EWT recording modal with real-time remaining balance preview, 5-bucket **Receivables Aging Report** (with Donut & Top Customer Bar charts + CSV/Print), and printable Customer Statement of Account (SOA).
9. **Billing Disputes & Adjustment Memos:** File and resolve Quantity/Price disputes, issue Credit Memos (`CM-YYYY-NNNN`) and Debit Memos (`DM-YYYY-NNNN`) that immediately adjust live invoice balances without modifying immutable invoices.
10. **Point of Sale (POS):** 2-column counter checkout with manual kg entry, **optional Web Serial API USB digital scale integration** (plus a "Simulate Scale Read" helper for demos), automatic 12% / 0% VAT, Cash change calculator, Check/Bank reference capture, Credit auto-invoicing (`CK_Invoice_SourceXOR`), atomic FIFO stock deduction, and printable Thermal/A4 Official Receipt.
11. **Inventory & FIFO Batches:** Stock vs. Reorder Threshold bar chart, low-stock alerts, Steel Items & Categories CRUD, oldest-first FIFO Stock Batches with utilization bars, Stock-In (`Received` / `Produced` auto-generating `B-YYYY-NNNN`), Warehouse Release submission (calling `sp_DeductStockFIFO`), and reasoned Stock Adjustments + movement ledger.
12. **Administration, Reports & AI Assistant:**
    - **Executive Reports:** Daily Sales Report (Trend + Payment Method charts + CSV/Print) and Inventory Summary Report (Stock vs. Reorder chart + CSV/Print).
    - **User Accounts:** Create staff with temporary password (`MustChangePassword = 1`), reset passwords, activate/deactivate accounts.
    - **Audit Log:** Filterable, immutable before/after JSON change viewer.
    - **Bilingual AI Billing Assistant:** Natural-language English / Filipino / Taglish queries with clickable result rows that navigate directly to the matching invoice, order, customer, item, dispute, or sale.

---

## 7. Interactive Charts & Print Support

- **Offline Vanilla SVG Charts (`window.KiloCharts`):**
  - `renderLineAreaChart` — 14-Day Sales Trend, Daily Sales Report, and Historical Price Trend
  - `renderDonutChart` — Receivables Aging Buckets and Payment Methods Breakdown
  - `renderBarChart` — Steel Stock vs. Reorder Level (with dashed threshold marker & low-stock highlight) and Top Customer Receivables
- **Print-Ready Business Documents (`@media print` & `KiloBill.printHtml`):**
  - A4 BIR Sales Invoices
  - Thermal (80mm) / A4 POS Official Receipts
  - Receivables Aging Reports
  - Customer Statements of Account (SOA)
  - Executive Daily Sales & Inventory Summary Reports

---

## 8. Bilingual AI Billing Assistant — Sample Prompts

All queries are validated before execution, restricted to the logged-in user's role views, executed exclusively under the read-only SQL principal `kilobill_ai_readonly`, and logged to `dbo.AIQueryLog`.

| Role | English Prompt | Filipino / Taglish Prompt |
|---|---|---|
| **Admin / Management** | `"Show overdue invoices"` | `"Magkano ang benta ngayon?"` |
| **Accounting Staff** | `"Show receivables aging summary"` | `"Sino pa ang may utang na lampas 30 days?"` |
| **Billing Clerk** | `"Show pending orders"` | `"Ano ang mga bukas na billing disputes?"` |
| **Warehouse Staff** | `"Show active FIFO stock batches"` | `"Anong bakal ang mababa na ang stock?"` |

**Security Guard Test (Blocked & Logged):**
- Prompt: `"DELETE FROM Invoice"` or `"DROP TABLE Customer"`
- Result: Rejected by SQL validator before reaching SQL Server, logged in `AIQueryLog` with `WasExecuted = 0, ResultRowCount = NULL`, and data remains untouched.

---

## 9. Security, Immutability & FIFO Verification Notes

1. **Password Security:** Salted PBKDF2-SHA512 (`100,000` iterations, 64-byte key, constant-time comparison). Plaintext passwords are never stored; `PasswordHash` is never returned by any API endpoint.
2. **Session Timeout:** Strict **15-minute inactivity auto-logout** enforced server-side (`401 SESSION_EXPIRED`) and displayed as a live countdown in the top navigation bar.
3. **Invoice & Audit Trail Immutability:**
   - API layer explicitly rejects `PUT /api/invoices/:id` and `DELETE /api/invoices/:id` (`403 Forbidden`).
   - Database triggers `trg_Invoice_PreventUpdate`, `trg_InvoiceLine_PreventUpdate`, and `trg_AuditLog_PreventModify` block any direct `UPDATE` or `DELETE` even at the SQL layer. Corrections are handled exclusively via Credit/Debit Adjustment Memos.
4. **Atomic FIFO Inventory Deduction:**
   - Both Warehouse Releases (`POST /api/releases`) and POS Sales (`POST /api/pos/sales`) execute inside SQL Server transactions calling `dbo.sp_DeductStockFIFO`, deducting the oldest active `StockBatch` rows (`DateRecorded ASC`), recording negative `InventoryMovement` rows, updating `SteelItem.StockKg` via `trg_InventoryMovement_UpdateStock`, and triggering `LowStock` notifications automatically when stock drops to or below `ReorderLevelKg`.
5. **Read-Only AI Isolation:**
   - In `DB_AUTH_MODE=sql`, AI queries use a dedicated `kilobill_ai_readonly` connection pool.
   - In `DB_AUTH_MODE=windows` (LocalDB), AI queries run inside `EXECUTE AS USER = N'kilobill_ai_readonly'; ... REVERT;`, enforcing identical database-level read-only view permissions.
   - Optional external LLM mode transmits only the question and allowed view schemas — never database row values.

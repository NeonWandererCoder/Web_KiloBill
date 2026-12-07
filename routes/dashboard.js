const express = require('express');
const db = require('../db');
const { ROLES, requireAuth } = require('../middleware/auth');

const router = express.Router();

const AGING_BUCKETS = ['Current', '1-30 Days', '31-60 Days', '61-90 Days', '90+ Days'];

function formatShortDate(dateVal) {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return String(dateVal).slice(0, 10);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

function toIsoDate(dateVal) {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return String(dateVal).slice(0, 10);
  return d.toISOString().slice(0, 10);
}

// GET /api/dashboard
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const role = req.user.roleName;
    const roleId = req.user.roleId;

    // 1. Notifications scoped to user's role (Admin sees all)
    const notifResult = await db.query(
      role === ROLES.ADMIN
        ? `
          SELECT TOP (15)
            n.NotificationID, n.RoleID, r.RoleName, n.NotificationType,
            n.ItemID, n.ReleaseID, n.[Message], n.IsRead, n.CreatedAt
          FROM dbo.[Notification] AS n
          INNER JOIN dbo.[Role] AS r ON r.RoleID = n.RoleID
          ORDER BY n.IsRead ASC, n.CreatedAt DESC;
        `
        : `
          SELECT TOP (15)
            n.NotificationID, n.RoleID, r.RoleName, n.NotificationType,
            n.ItemID, n.ReleaseID, n.[Message], n.IsRead, n.CreatedAt
          FROM dbo.[Notification] AS n
          INNER JOIN dbo.[Role] AS r ON r.RoleID = n.RoleID
          WHERE n.RoleID = @roleId
          ORDER BY n.IsRead ASC, n.CreatedAt DESC;
        `,
      { roleId }
    );
    const notifications = notifResult.recordset || [];

    // 2. Shared KPI metrics queried cleanly
    const [
      receivablesSummaryRes,
      salesSummaryRes,
      ordersSummaryRes,
      inventorySummaryRes,
      disputeSummaryRes,
    ] = await Promise.all([
      db.query(`
        SELECT
          CAST(ISNULL(SUM(CASE WHEN RemainingBalance > 0 THEN RemainingBalance ELSE 0 END), 0) AS DECIMAL(14,2)) AS TotalReceivables,
          CAST(ISNULL(SUM(CASE WHEN PaymentStatus = N'Overdue' THEN RemainingBalance ELSE 0 END), 0) AS DECIMAL(14,2)) AS OverdueAmount,
          SUM(CASE WHEN PaymentStatus = N'Overdue' THEN 1 ELSE 0 END) AS OverdueInvoiceCount,
          SUM(CASE WHEN RemainingBalance > 0 THEN 1 ELSE 0 END) AS OpenInvoiceCount,
          CAST(ISNULL(SUM(PaidTotal), 0) AS DECIMAL(14,2)) AS TotalCollected,
          CAST(ISNULL(SUM(WithholdingTotal), 0) AS DECIMAL(14,2)) AS TotalEWT
        FROM dbo.vw_InvoiceBalance;
      `),
      db.query(`
        SELECT
          CAST(
            ISNULL((SELECT SUM(TotalAmount) FROM dbo.Invoice WHERE OrderID IS NOT NULL AND InvoiceDate = CAST(GETDATE() AS DATE)), 0)
            + ISNULL((SELECT SUM(TotalAmount) FROM dbo.Sale WHERE CAST(SaleDate AS DATE) = CAST(GETDATE() AS DATE)), 0)
            AS DECIMAL(14,2)
          ) AS TodaySales,
          CAST(
            ISNULL((SELECT SUM(TotalAmount) FROM dbo.Invoice WHERE OrderID IS NOT NULL AND InvoiceDate >= DATEADD(DAY, -30, CAST(GETDATE() AS DATE))), 0)
            + ISNULL((SELECT SUM(TotalAmount) FROM dbo.Sale WHERE CAST(SaleDate AS DATE) >= DATEADD(DAY, -30, CAST(GETDATE() AS DATE))), 0)
            AS DECIMAL(14,2)
          ) AS SalesLast30Days,
          (SELECT COUNT(*) FROM dbo.Sale) AS TotalPOSSalesCount;
      `),
      db.query(`
        SELECT
          SUM(CASE WHEN [Status] = N'Pending' THEN 1 ELSE 0 END) AS PendingOrders,
          SUM(CASE WHEN [Status] = N'Released' THEN 1 ELSE 0 END) AS ReleasedOrders,
          SUM(CASE WHEN [Status] IN (N'Verified', N'Confirmed') THEN 1 ELSE 0 END) AS ReadyToInvoiceOrders,
          (
            SELECT COUNT(*)
            FROM (
              SELECT wr.ReleaseID
              FROM dbo.WarehouseRelease AS wr
              INNER JOIN dbo.CustomerOrder AS o ON o.OrderID = wr.OrderID
              INNER JOIN dbo.ReleaseItem AS ri ON ri.ReleaseID = wr.ReleaseID
              LEFT JOIN dbo.Invoice AS inv ON inv.ReleaseID = wr.ReleaseID
              WHERE o.[Status] <> N'Cancelled'
                AND inv.InvoiceID IS NULL
              GROUP BY wr.ReleaseID
              HAVING COUNT(ri.ReleaseItemID) > 0
                 AND SUM(CASE WHEN ri.VerifiedKg IS NOT NULL AND ri.VerifiedKg > 0 AND ri.IsFlagged = 0 THEN 1 ELSE 0 END) = COUNT(ri.ReleaseItemID)
                 AND SUM(CASE WHEN ri.IsFlagged = 1 THEN 1 ELSE 0 END) = 0
            ) AS ReadyRel
          ) AS ReadyToInvoiceReleases,
          (SELECT COUNT(*) FROM dbo.ReleaseItem WHERE IsFlagged = 1) AS FlaggedMismatches
        FROM dbo.CustomerOrder;
      `),
      db.query(`
        SELECT
          COUNT(*) AS ActiveItems,
          SUM(CASE WHEN StockQty <= ReorderLevel THEN 1 ELSE 0 END) AS LowStockItems,
          SUM(CASE WHEN BillingUnit = N'Piece' THEN 1 ELSE 0 END) AS PieceItemCount,
          SUM(CASE WHEN BillingUnit = N'Kg' THEN 1 ELSE 0 END) AS KgItemCount,
          CAST(ISNULL(SUM(CASE WHEN BillingUnit = N'Piece' THEN StockQty ELSE 0 END), 0) AS DECIMAL(14,3)) AS TotalStockPieces,
          CAST(ISNULL(SUM(CASE WHEN BillingUnit = N'Kg' THEN StockQty ELSE 0 END), 0) AS DECIMAL(14,3)) AS TotalStockKg,
          (SELECT COUNT(*) FROM dbo.StockBatch WHERE RemainingKg > 0) AS ActiveBatches
        FROM dbo.SteelItem
        WHERE IsActive = 1;
      `),
      db.query(`
        SELECT
          SUM(CASE WHEN [Status] = N'Open' THEN 1 ELSE 0 END) AS OpenDisputes,
          COUNT(*) AS TotalDisputes
        FROM dbo.BillingDispute;
      `),
    ]);

    const rec = receivablesSummaryRes.recordset[0] || {};
    const sls = salesSummaryRes.recordset[0] || {};
    const ord = ordersSummaryRes.recordset[0] || {};
    const inv = inventorySummaryRes.recordset[0] || {};
    const dsp = disputeSummaryRes.recordset[0] || {};

    // 3. Build role-tailored KPI cards
    let kpis = [];
    if (role === ROLES.ADMIN) {
      kpis = [
        {
          key: 'totalReceivables',
          label: 'Total Receivables',
          value: Number(rec.TotalReceivables || 0),
          format: 'peso',
          subtext: `${rec.OpenInvoiceCount || 0} open invoice(s)`,
          tone: 'navy',
          targetScreen: 'receivables',
        },
        {
          key: 'overdueInvoices',
          label: 'Overdue Receivables',
          value: Number(rec.OverdueAmount || 0),
          format: 'peso',
          subtext: `${rec.OverdueInvoiceCount || 0} overdue invoice(s)`,
          tone: Number(rec.OverdueInvoiceCount || 0) > 0 ? 'crimson' : 'emerald',
          targetScreen: 'receivables',
        },
        {
          key: 'sales30d',
          label: '30-Day Gross Sales',
          value: Number(sls.SalesLast30Days || 0),
          format: 'peso',
          subtext: `Today: ₱${Number(sls.TodaySales || 0).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`,
          tone: 'copper',
          targetScreen: 'reports',
        },
        {
          key: 'totalStockPipes',
          label: 'Pipes in Stock',
          value: Number(inv.TotalStockPieces || 0),
          format: 'pcs',
          subtext: `${Number(inv.TotalStockKg || 0).toLocaleString('en-PH', { maximumFractionDigits: 1 })} kg scrap • ${inv.ActiveBatches || 0} FIFO batches`,
          tone: 'navy',
          targetScreen: 'inventory',
        },
        {
          key: 'lowStockItems',
          label: 'Low-Stock Alerts',
          value: Number(inv.LowStockItems || 0),
          format: 'number',
          subtext: `Out of ${inv.ActiveItems || 0} active items`,
          tone: Number(inv.LowStockItems || 0) > 0 ? 'amber' : 'emerald',
          targetScreen: 'inventory',
        },
        {
          key: 'flaggedMismatches',
          label: 'Flagged Mismatches & Disputes',
          value: Number(ord.FlaggedMismatches || 0) + Number(dsp.OpenDisputes || 0),
          format: 'number',
          subtext: `${ord.FlaggedMismatches || 0} weight • ${dsp.OpenDisputes || 0} open dispute`,
          tone:
            Number(ord.FlaggedMismatches || 0) + Number(dsp.OpenDisputes || 0) > 0
              ? 'crimson'
              : 'emerald',
          targetScreen: 'disputes',
        },
      ];
    } else if (role === ROLES.BILLING) {
      kpis = [
        {
          key: 'pendingOrders',
          label: 'Pending Orders',
          value: Number(ord.PendingOrders || 0),
          format: 'number',
          subtext: 'Awaiting warehouse release',
          tone: 'navy',
          targetScreen: 'orders',
        },
        {
          key: 'flaggedMismatches',
          label: 'Flagged Qty/Weight Mismatches',
          value: Number(ord.FlaggedMismatches || 0),
          format: 'number',
          subtext: `${ord.ReleasedOrders || 0} release(s) pending verification`,
          tone: Number(ord.FlaggedMismatches || 0) > 0 ? 'crimson' : 'emerald',
          targetScreen: 'verify-quantity',
        },
        {
          key: 'readyToInvoice',
          label: 'Ready to Invoice (DRs)',
          value: Number(ord.ReadyToInvoiceReleases || 0),
          format: 'number',
          subtext: 'Verified uninvoiced delivery receipt(s)',
          tone: 'copper',
          targetScreen: 'invoices',
        },
        {
          key: 'sales30d',
          label: '30-Day Gross Sales',
          value: Number(sls.SalesLast30Days || 0),
          format: 'peso',
          subtext: `Today: ₱${Number(sls.TodaySales || 0).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`,
          tone: 'emerald',
          targetScreen: 'pos',
        },
        {
          key: 'overdueInvoices',
          label: 'Overdue Invoices',
          value: Number(rec.OverdueInvoiceCount || 0),
          format: 'number',
          subtext: `₱${Number(rec.OverdueAmount || 0).toLocaleString('en-PH', { minimumFractionDigits: 2 })} past due`,
          tone: Number(rec.OverdueInvoiceCount || 0) > 0 ? 'amber' : 'emerald',
          targetScreen: 'receivables',
        },
      ];
    } else if (role === ROLES.ACCOUNTING) {
      kpis = [
        {
          key: 'totalReceivables',
          label: 'Total Open Receivables',
          value: Number(rec.TotalReceivables || 0),
          format: 'peso',
          subtext: `${rec.OpenInvoiceCount || 0} unpaid/partial invoice(s)`,
          tone: 'navy',
          targetScreen: 'receivables',
        },
        {
          key: 'overdueAmount',
          label: 'Overdue Balance',
          value: Number(rec.OverdueAmount || 0),
          format: 'peso',
          subtext: `${rec.OverdueInvoiceCount || 0} overdue invoice(s)`,
          tone: Number(rec.OverdueInvoiceCount || 0) > 0 ? 'crimson' : 'emerald',
          targetScreen: 'receivables',
        },
        {
          key: 'totalCollected',
          label: 'Total Collections Posted',
          value: Number(rec.TotalCollected || 0),
          format: 'peso',
          subtext: 'Cash, Check, PDC, Bank, GCash/Maya & Other',
          tone: 'emerald',
          targetScreen: 'receivables',
        },
        {
          key: 'totalEWT',
          label: 'Total Withholding Tax (EWT)',
          value: Number(rec.TotalEWT || 0),
          format: 'peso',
          subtext: 'BIR Form 2307 credits applied',
          tone: 'copper',
          targetScreen: 'receivables',
        },
        {
          key: 'openDisputes',
          label: 'Open Billing Disputes',
          value: Number(dsp.OpenDisputes || 0),
          format: 'number',
          subtext: `${dsp.TotalDisputes || 0} total recorded disputes`,
          tone: Number(dsp.OpenDisputes || 0) > 0 ? 'amber' : 'emerald',
          targetScreen: 'disputes',
        },
      ];
    } else {
      // Warehouse Staff
      kpis = [
        {
          key: 'totalStockPipes',
          label: 'Pipes in Stock',
          value: Number(inv.TotalStockPieces || 0),
          format: 'pcs',
          subtext: `${Number(inv.TotalStockKg || 0).toLocaleString('en-PH', { maximumFractionDigits: 1 })} kg scrap across ${inv.ActiveItems || 0} items`,
          tone: 'navy',
          targetScreen: 'inventory',
        },
        {
          key: 'lowStockItems',
          label: 'Low-Stock Items',
          value: Number(inv.LowStockItems || 0),
          format: 'number',
          subtext: 'At or below reorder level',
          tone: Number(inv.LowStockItems || 0) > 0 ? 'crimson' : 'emerald',
          targetScreen: 'inventory',
        },
        {
          key: 'activeBatches',
          label: 'Active FIFO Batches',
          value: Number(inv.ActiveBatches || 0),
          format: 'number',
          subtext: 'Oldest-first stock queues',
          tone: 'copper',
          targetScreen: 'inventory',
        },
        {
          key: 'pendingOrders',
          label: 'Pending Orders to Release',
          value: Number(ord.PendingOrders || 0),
          format: 'number',
          subtext: 'Ready for warehouse dispatch',
          tone: 'amber',
          targetScreen: 'inventory',
        },
        {
          key: 'flaggedMismatches',
          label: 'Weight Mismatches',
          value: Number(ord.FlaggedMismatches || 0),
          format: 'number',
          subtext: 'Awaiting billing reconciliation',
          tone: Number(ord.FlaggedMismatches || 0) > 0 ? 'crimson' : 'emerald',
          targetScreen: 'inventory',
        },
      ];
    }

    // 4. Charts data tailored to role
    const charts = {};

    // Sales Trend (Admin & Billing)
    if (role === ROLES.ADMIN || role === ROLES.BILLING) {
      const salesTrendRes = await db.query(`
        WITH DailyCombined AS (
          SELECT
            i.InvoiceDate AS BizDate,
            CAST(i.TotalAmount AS DECIMAL(14,2)) AS InvoicedAmt,
            CAST(0.00 AS DECIMAL(14,2)) AS PosAmt
          FROM dbo.Invoice AS i
          WHERE i.OrderID IS NOT NULL
          UNION ALL
          SELECT
            CAST(s.SaleDate AS DATE) AS BizDate,
            CAST(0.00 AS DECIMAL(14,2)) AS InvoicedAmt,
            CAST(s.TotalAmount AS DECIMAL(14,2)) AS PosAmt
          FROM dbo.Sale AS s
        ),
        Agg AS (
          SELECT
            BizDate,
            CAST(SUM(InvoicedAmt) AS DECIMAL(14,2)) AS InvoicedTotal,
            CAST(SUM(PosAmt) AS DECIMAL(14,2)) AS PosTotal,
            CAST(SUM(InvoicedAmt + PosAmt) AS DECIMAL(14,2)) AS CombinedTotal
          FROM DailyCombined
          GROUP BY BizDate
        )
        SELECT TOP (14) BizDate, InvoicedTotal, PosTotal, CombinedTotal
        FROM Agg
        ORDER BY BizDate DESC;
      `);
      charts.salesTrend = (salesTrendRes.recordset || [])
        .reverse()
        .map((r) => ({
          date: toIsoDate(r.BizDate),
          label: formatShortDate(r.BizDate),
          invoiced: Number(r.InvoicedTotal || 0),
          pos: Number(r.PosTotal || 0),
          total: Number(r.CombinedTotal || 0),
        }));
    }

    // Aging Buckets (Admin, Accounting, Billing)
    if (role === ROLES.ADMIN || role === ROLES.ACCOUNTING || role === ROLES.BILLING) {
      const agingRes = await db.query(`
        SELECT
          AgingBucket,
          COUNT(*) AS InvoiceCount,
          CAST(SUM(RemainingBalance) AS DECIMAL(14,2)) AS BucketAmount
        FROM dbo.vw_ReceivablesAging
        GROUP BY AgingBucket;
      `);
      const bucketMap = new Map();
      for (const row of agingRes.recordset || []) {
        bucketMap.set(row.AgingBucket, {
          amount: Number(row.BucketAmount || 0),
          count: Number(row.InvoiceCount || 0),
        });
      }
      charts.agingBuckets = AGING_BUCKETS.map((label) => ({
        label,
        amount: bucketMap.has(label) ? bucketMap.get(label).amount : 0,
        count: bucketMap.has(label) ? bucketMap.get(label).count : 0,
      }));
    }

    // Overdue & Open Receivables by Customer (Admin, Accounting)
    if (role === ROLES.ADMIN || role === ROLES.ACCOUNTING) {
      const custRecRes = await db.query(`
        SELECT TOP (8)
          CustomerID,
          CustomerCode,
          CustomerName,
          COUNT(*) AS InvoiceCount,
          CAST(SUM(RemainingBalance) AS DECIMAL(14,2)) AS TotalOpen,
          CAST(SUM(CASE WHEN DaysOverdue > 0 THEN RemainingBalance ELSE 0 END) AS DECIMAL(14,2)) AS OverdueTotal
        FROM dbo.vw_ReceivablesAging
        GROUP BY CustomerID, CustomerCode, CustomerName
        ORDER BY TotalOpen DESC;
      `);
      charts.customerReceivables = (custRecRes.recordset || []).map((r) => ({
        customerId: r.CustomerID,
        code: r.CustomerCode,
        label: r.CustomerName,
        amount: Number(r.TotalOpen || 0),
        overdueAmount: Number(r.OverdueTotal || 0),
        count: Number(r.InvoiceCount || 0),
      }));
    }

    // Payment Methods (Admin & Accounting)
    if (role === ROLES.ADMIN || role === ROLES.ACCOUNTING) {
      const pmRes = await db.query(`
        WITH AllMethods AS (
          SELECT PaymentMethod, AmountReceived AS Amt FROM dbo.Payment
          UNION ALL
          SELECT PaymentMethod, TotalAmount AS Amt FROM dbo.Sale
        )
        SELECT
          PaymentMethod,
          COUNT(*) AS TxCount,
          CAST(SUM(Amt) AS DECIMAL(14,2)) AS TotalAmount
        FROM AllMethods
        GROUP BY PaymentMethod
        ORDER BY TotalAmount DESC;
      `);
      charts.paymentMethods = (pmRes.recordset || []).map((r) => ({
        label: r.PaymentMethod,
        amount: Number(r.TotalAmount || 0),
        count: Number(r.TxCount || 0),
      }));
    }

    // Stock Levels (Admin, Warehouse, Billing)
    if (role === ROLES.ADMIN || role === ROLES.WAREHOUSE || role === ROLES.BILLING) {
      const stockRes = await db.query(`
        SELECT TOP (8)
          ItemID,
          ItemCode,
          ItemName,
          BillingUnit,
          NominalSize,
          ScheduleGauge,
          StockQty,
          ReorderLevel,
          CASE WHEN StockQty <= ReorderLevel THEN 1 ELSE 0 END AS IsLowStock
        FROM dbo.SteelItem
        WHERE IsActive = 1
        ORDER BY
          CASE WHEN ReorderLevel > 0 THEN StockQty / ReorderLevel ELSE 999 END ASC,
          StockQty ASC;
      `);
      charts.stockLevels = (stockRes.recordset || []).map((r) => ({
        itemId: r.ItemID,
        code: r.ItemCode,
        name: r.ItemName,
        billingUnit: r.BillingUnit,
        unitLabel: r.BillingUnit === 'Piece' ? 'pcs' : 'kg',
        stockQty: Number(r.StockQty || 0),
        reorderLevel: Number(r.ReorderLevel || 0),
        isLowStock: Boolean(r.IsLowStock),
      }));
    }

    // 5. Recent Activity tailored to role
    let recentActivity = [];
    if (role === ROLES.ADMIN) {
      const actRes = await db.query(`
        SELECT TOP (8)
          a.AuditID, a.TableName, a.RecordID, a.ActionType, a.ChangedAt,
          u.FullName AS ActorName, r.RoleName AS ActorRole
        FROM dbo.AuditLog AS a
        INNER JOIN dbo.UserAccount AS u ON u.UserID = a.UserID
        INNER JOIN dbo.[Role] AS r ON r.RoleID = u.RoleID
        ORDER BY a.ChangedAt DESC, a.AuditID DESC;
      `);
      recentActivity = actRes.recordset || [];
    } else if (role === ROLES.BILLING) {
      const actRes = await db.query(`
        SELECT TOP (8)
          o.OrderID, o.OrderNo, o.OrderDate, o.[Status], o.FulfillmentType,
          c.CustomerName
        FROM dbo.CustomerOrder AS o
        INNER JOIN dbo.Customer AS c ON c.CustomerID = o.CustomerID
        ORDER BY o.OrderDate DESC, o.OrderID DESC;
      `);
      recentActivity = actRes.recordset || [];
    } else if (role === ROLES.ACCOUNTING) {
      const actRes = await db.query(`
        SELECT TOP (8)
          p.PaymentID, p.PaymentDate, p.AmountReceived, p.WithholdingTax, p.PaymentMethod,
          i.InvoiceID, i.InvoiceNo, c.CustomerName
        FROM dbo.Payment AS p
        INNER JOIN dbo.Invoice AS i ON i.InvoiceID = p.InvoiceID
        INNER JOIN dbo.Customer AS c ON c.CustomerID = i.CustomerID
        ORDER BY p.PaymentDate DESC, p.PaymentID DESC;
      `);
      recentActivity = actRes.recordset || [];
    } else {
      const actRes = await db.query(`
        SELECT TOP (8)
          m.MovementID, m.MovementType, m.QuantityKg, m.ReferenceNo, m.MovedAt,
          s.ItemID, s.ItemCode, s.ItemName, s.BillingUnit, b.BatchNo
        FROM dbo.InventoryMovement AS m
        INNER JOIN dbo.SteelItem AS s ON s.ItemID = m.ItemID
        LEFT JOIN dbo.StockBatch AS b ON b.BatchID = m.BatchID
        ORDER BY m.MovedAt DESC, m.MovementID DESC;
      `);
      recentActivity = actRes.recordset || [];
    }

    return res.json({
      role,
      kpis,
      notifications,
      unreadCount: notifications.filter((n) => !n.IsRead).length,
      charts,
      recentActivity,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;

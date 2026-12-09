const express = require('express');
const db = require('../db');
const {
  ROLES,
  hashPassword,
  invalidateUserSessions,
  requireAuth,
  requireRole,
} = require('../middleware/auth');

const router = express.Router();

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

function todayLocalIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function daysAgoLocalIso(days) {
  const d = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isValidIsoDate(val) {
  if (typeof val !== 'string') return false;
  const m = val.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

// ============================================================================
// ROLES & USER ACCOUNT MANAGEMENT (Admin / Management ONLY)
// ============================================================================

// GET /api/roles
router.get('/roles', requireAuth, requireRole(ROLES.ADMIN), async (req, res, next) => {
  try {
    const result = await db.query(`SELECT RoleID, RoleName FROM dbo.[Role] ORDER BY RoleID ASC;`);
    return res.json(result.recordset || []);
  } catch (err) {
    return next(err);
  }
});

// GET /api/users (never returns PasswordHash)
router.get('/users', requireAuth, requireRole(ROLES.ADMIN), async (req, res, next) => {
  try {
    const result = await db.query(`
      SELECT
        u.UserID,
        u.RoleID,
        r.RoleName,
        u.FullName,
        u.Username,
        u.IsActive,
        u.MustChangePassword,
        u.CreatedAt,
        u.LastLoginAt
      FROM dbo.UserAccount AS u
      INNER JOIN dbo.[Role] AS r ON r.RoleID = u.RoleID
      ORDER BY u.UserID ASC;
    `);
    return res.json(result.recordset || []);
  } catch (err) {
    return next(err);
  }
});

// POST /api/users
router.post('/users', requireAuth, requireRole(ROLES.ADMIN), async (req, res, next) => {
  try {
    const fullName = String(req.body?.fullName || '').trim();
    const username = String(req.body?.username || '').trim();
    const roleId = parseInt(req.body?.roleId, 10);
    const tempPassword = String(req.body?.password || req.body?.tempPassword || '');

    if (!fullName || !username || !Number.isFinite(roleId)) {
      return res.status(400).json({ error: 'Full name, username, and role are required.' });
    }
    if (tempPassword.length < 8) {
      return res
        .status(400)
        .json({ error: 'Temporary password must be at least 8 characters long.' });
    }

    const dup = await db.query(
      `SELECT UserID FROM dbo.UserAccount WHERE Username = @username;`,
      { username }
    );
    if (dup.recordset.length > 0) {
      return res.status(409).json({ error: `Username "${username}" is already taken.` });
    }

    const roleCheck = await db.query(
      `SELECT RoleID, RoleName FROM dbo.[Role] WHERE RoleID = @roleId;`,
      { roleId }
    );
    if (roleCheck.recordset.length === 0) {
      return res.status(400).json({ error: 'Invalid role selected.' });
    }

    const passwordHash = hashPassword(tempPassword);

    const createdUser = await db.withTransaction(async (tx) => {
      const insertRes = await tx.query(
        `
        INSERT INTO dbo.UserAccount (RoleID, FullName, Username, PasswordHash, IsActive, MustChangePassword)
        OUTPUT
          INSERTED.UserID,
          INSERTED.RoleID,
          INSERTED.FullName,
          INSERTED.Username,
          INSERTED.IsActive,
          INSERTED.MustChangePassword,
          INSERTED.CreatedAt,
          INSERTED.LastLoginAt
        VALUES (@roleId, @fullName, @username, @passwordHash, 1, 1);
        `,
        { roleId, fullName, username, passwordHash }
      );
      const user = insertRes.recordset[0];

      await tx.logAudit({
        userId: req.user.userId,
        tableName: 'UserAccount',
        recordId: user.UserID,
        actionType: 'Insert',
        oldValue: null,
        newValue: {
          UserID: user.UserID,
          Username: user.Username,
          FullName: user.FullName,
          RoleID: user.RoleID,
          RoleName: roleCheck.recordset[0].RoleName,
          MustChangePassword: true,
        },
      });

      return { ...user, RoleName: roleCheck.recordset[0].RoleName };
    });

    return res.status(201).json(createdUser);
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/users/:id/status
router.patch('/users/:id/status', requireAuth, requireRole(ROLES.ADMIN), async (req, res, next) => {
  try {
    const targetId = parseInt(req.params.id, 10);
    if (!Number.isFinite(targetId)) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }

    if (targetId === req.user.userId) {
      return res.status(400).json({ error: 'You cannot deactivate your own active account.' });
    }

    const existingRes = await db.query(
      `
      SELECT u.UserID, u.Username, u.FullName, u.IsActive, r.RoleName
      FROM dbo.UserAccount AS u
      INNER JOIN dbo.[Role] AS r ON r.RoleID = u.RoleID
      WHERE u.UserID = @targetId;
      `,
      { targetId }
    );
    const existing = existingRes.recordset[0];
    if (!existing) {
      return res.status(404).json({ error: 'User account not found.' });
    }

    const nextIsActive =
      typeof req.body?.isActive === 'boolean' ? req.body.isActive : !Boolean(existing.IsActive);

    await db.withTransaction(async (tx) => {
      await tx.query(
        `UPDATE dbo.UserAccount SET IsActive = @isActive WHERE UserID = @targetId;`,
        { isActive: nextIsActive, targetId }
      );

      await tx.logAudit({
        userId: req.user.userId,
        tableName: 'UserAccount',
        recordId: targetId,
        actionType: 'Update',
        oldValue: { Username: existing.Username, IsActive: Boolean(existing.IsActive) },
        newValue: { Username: existing.Username, IsActive: nextIsActive },
      });
    });

    if (!nextIsActive) {
      invalidateUserSessions(targetId);
    }

    return res.json({
      UserID: targetId,
      Username: existing.Username,
      FullName: existing.FullName,
      RoleName: existing.RoleName,
      IsActive: nextIsActive,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/users/:id/reset-password
router.post(
  '/users/:id/reset-password',
  requireAuth,
  requireRole(ROLES.ADMIN),
  async (req, res, next) => {
    try {
      const targetId = parseInt(req.params.id, 10);
      if (!Number.isFinite(targetId)) {
        return res.status(400).json({ error: 'Invalid user ID.' });
      }
      if (targetId === req.user.userId) {
        return res.status(400).json({
          error: 'Use Change Password in the topbar to update your own password.',
        });
      }

      const tempPassword = String(
        req.body?.newPassword || req.body?.tempPassword || req.body?.password || ''
      );
      if (tempPassword.length < 8) {
        return res
          .status(400)
          .json({ error: 'New temporary password must be at least 8 characters long.' });
      }

      const existingRes = await db.query(
        `SELECT UserID, Username, FullName, MustChangePassword FROM dbo.UserAccount WHERE UserID = @targetId;`,
        { targetId }
      );
      const existing = existingRes.recordset[0];
      if (!existing) {
        return res.status(404).json({ error: 'User account not found.' });
      }

      const passwordHash = hashPassword(tempPassword);

      await db.withTransaction(async (tx) => {
        await tx.query(
          `
          UPDATE dbo.UserAccount
          SET PasswordHash = @passwordHash,
              MustChangePassword = 1
          WHERE UserID = @targetId;
          `,
          { passwordHash, targetId }
        );

        await tx.logAudit({
          userId: req.user.userId,
          tableName: 'UserAccount',
          recordId: targetId,
          actionType: 'Update',
          oldValue: {
            Username: existing.Username,
            MustChangePassword: Boolean(existing.MustChangePassword),
          },
          newValue: {
            Username: existing.Username,
            PasswordReset: true,
            MustChangePassword: true,
          },
        });
      });

      invalidateUserSessions(targetId);

      return res.json({
        message: `Password reset for ${existing.Username}. User must change password on next login.`,
        UserID: targetId,
        MustChangePassword: true,
      });
    } catch (err) {
      return next(err);
    }
  }
);

// ============================================================================
// IMMUTABLE AUDIT LOG (Admin / Management ONLY)
// ============================================================================

// GET /api/audit-logs
router.get('/audit-logs', requireAuth, requireRole(ROLES.ADMIN), async (req, res, next) => {
  try {
    const conditions = ['1 = 1'];
    const params = {};

    if (req.query.tableName) {
      conditions.push('a.TableName = @tableName');
      params.tableName = String(req.query.tableName).trim();
    }
    if (req.query.actionType) {
      conditions.push('a.ActionType = @actionType');
      params.actionType = String(req.query.actionType).trim();
    }
    if (req.query.userId) {
      const uid = parseInt(req.query.userId, 10);
      if (Number.isFinite(uid)) {
        conditions.push('a.UserID = @userId');
        params.userId = uid;
      }
    }
    const fromStr = req.query.from ? String(req.query.from).trim() : '';
    const toStr = req.query.to ? String(req.query.to).trim() : '';
    if (fromStr) {
      if (!isValidIsoDate(fromStr)) {
        return res.status(400).json({ error: 'Invalid "from" date. Expected YYYY-MM-DD.' });
      }
      conditions.push('CAST(a.ChangedAt AS DATE) >= CAST(@fromDate AS DATE)');
      params.fromDate = fromStr;
    }
    if (toStr) {
      if (!isValidIsoDate(toStr)) {
        return res.status(400).json({ error: 'Invalid "to" date. Expected YYYY-MM-DD.' });
      }
      conditions.push('CAST(a.ChangedAt AS DATE) <= CAST(@toDate AS DATE)');
      params.toDate = toStr;
    }
    if (fromStr && toStr && fromStr > toStr) {
      return res.status(400).json({ error: 'From date cannot be later than To date.' });
    }
    if (req.query.q) {
      conditions.push(
        '(a.TableName LIKE @q OR u.FullName LIKE @q OR u.Username LIKE @q OR a.OldValue LIKE @q OR a.NewValue LIKE @q)'
      );
      params.q = `%${String(req.query.q).trim()}%`;
    }

    const limit = Math.min(500, Math.max(1, parseInt(req.query.limit || '200', 10) || 200));

    const result = await db.query(
      `
      SELECT TOP (${limit})
        a.AuditID,
        a.UserID,
        u.Username,
        u.FullName,
        r.RoleName,
        a.TableName,
        a.RecordID,
        a.ActionType,
        a.OldValue,
        a.NewValue,
        a.ChangedAt
      FROM dbo.AuditLog AS a
      INNER JOIN dbo.UserAccount AS u ON u.UserID = a.UserID
      INNER JOIN dbo.[Role] AS r ON r.RoleID = u.RoleID
      WHERE ${conditions.join(' AND ')}
      ORDER BY a.ChangedAt DESC, a.AuditID DESC;
      `,
      params
    );

    return res.json(result.recordset || []);
  } catch (err) {
    return next(err);
  }
});

// ============================================================================
// EXECUTIVE REPORTS
// ============================================================================

// GET /api/reports/daily-sales (Admin / Management)
router.get(
  '/reports/daily-sales',
  requireAuth,
  requireRole(ROLES.ADMIN),
  async (req, res, next) => {
    try {
      const todayIso = todayLocalIso();
      const defaultFromDate = daysAgoLocalIso(180);

      const fromDate = String(req.query.from || defaultFromDate).trim();
      const toDate = String(req.query.to || todayIso).trim();

      if (!isValidIsoDate(fromDate)) {
        return res.status(400).json({ error: 'Invalid "from" date. Expected YYYY-MM-DD.' });
      }
      if (!isValidIsoDate(toDate)) {
        return res.status(400).json({ error: 'Invalid "to" date. Expected YYYY-MM-DD.' });
      }
      if (fromDate > toDate) {
        return res.status(400).json({ error: 'From date cannot be later than To date.' });
      }

      const [dailyRes, paymentMethodRes, rowsRes] = await Promise.all([
        db.query(
          `
          WITH Combined AS (
            SELECT
              i.InvoiceDate AS BizDate,
              CAST(i.TotalAmount AS DECIMAL(14,2)) AS InvoicedAmt,
              CAST(0.00 AS DECIMAL(14,2)) AS PosAmt,
              CAST(i.VATAmount AS DECIMAL(14,2)) AS VatAmt,
              CAST(i.WithholdingTax AS DECIMAL(14,2)) AS EwtAmt,
              1 AS InvCnt,
              0 AS PosCnt
            FROM dbo.Invoice AS i
            WHERE i.OrderID IS NOT NULL
              AND i.InvoiceDate >= CAST(@fromDate AS DATE)
              AND i.InvoiceDate <= CAST(@toDate AS DATE)
            UNION ALL
            SELECT
              CAST(s.SaleDate AS DATE) AS BizDate,
              CAST(0.00 AS DECIMAL(14,2)) AS InvoicedAmt,
              CAST(s.TotalAmount AS DECIMAL(14,2)) AS PosAmt,
              CAST(s.VATAmount AS DECIMAL(14,2)) AS VatAmt,
              CAST(s.WithholdingTax AS DECIMAL(14,2)) AS EwtAmt,
              0 AS InvCnt,
              1 AS PosCnt
            FROM dbo.Sale AS s
            WHERE CAST(s.SaleDate AS DATE) >= CAST(@fromDate AS DATE)
              AND CAST(s.SaleDate AS DATE) <= CAST(@toDate AS DATE)
          )
          SELECT
            BizDate,
            CAST(SUM(InvoicedAmt) AS DECIMAL(14,2)) AS InvoicedTotal,
            CAST(SUM(PosAmt) AS DECIMAL(14,2)) AS PosTotal,
            CAST(SUM(InvoicedAmt + PosAmt) AS DECIMAL(14,2)) AS CombinedTotal,
            CAST(SUM(VatAmt) AS DECIMAL(14,2)) AS TotalVAT,
            CAST(SUM(EwtAmt) AS DECIMAL(14,2)) AS TotalEWT,
            SUM(InvCnt) AS InvoiceCount,
            SUM(PosCnt) AS PosCount
          FROM Combined
          GROUP BY BizDate
          ORDER BY BizDate ASC;
          `,
          { fromDate, toDate }
        ),
        db.query(
          `
          WITH MethodMix AS (
            SELECT
              N'Invoiced (Order Credit)' AS MethodLabel,
              CAST(i.TotalAmount AS DECIMAL(14,2)) AS Amount
            FROM dbo.Invoice AS i
            WHERE i.OrderID IS NOT NULL
              AND i.InvoiceDate >= CAST(@fromDate AS DATE)
              AND i.InvoiceDate <= CAST(@toDate AS DATE)
            UNION ALL
            SELECT
              CONCAT(N'POS ', s.PaymentMethod) AS MethodLabel,
              CAST(s.TotalAmount AS DECIMAL(14,2)) AS Amount
            FROM dbo.Sale AS s
            WHERE CAST(s.SaleDate AS DATE) >= CAST(@fromDate AS DATE)
              AND CAST(s.SaleDate AS DATE) <= CAST(@toDate AS DATE)
          )
          SELECT
            MethodLabel,
            COUNT(*) AS TxCount,
            CAST(SUM(Amount) AS DECIMAL(14,2)) AS TotalAmount
          FROM MethodMix
          GROUP BY MethodLabel
          ORDER BY TotalAmount DESC;
          `,
          { fromDate, toDate }
        ),
        db.query(
          `
          SELECT
            N'Order Invoice' AS Channel,
            i.InvoiceID AS RecordID,
            i.InvoiceNo AS ReferenceNo,
            wr.DeliveryReceiptNo,
            i.DRDate,
            i.InvoiceDate AS SaleDate,
            c.CustomerName,
            N'Credit / Terms' AS PaymentMethod,
            i.Subtotal,
            i.ChargesTotal,
            i.VATRate,
            i.VATAmount,
            i.WithholdingTax,
            i.TotalAmount,
            u.FullName AS HandledBy
          FROM dbo.Invoice AS i
          INNER JOIN dbo.Customer AS c ON c.CustomerID = i.CustomerID
          INNER JOIN dbo.UserAccount AS u ON u.UserID = i.IssuedBy
          LEFT JOIN dbo.WarehouseRelease AS wr ON wr.ReleaseID = i.ReleaseID
          WHERE i.OrderID IS NOT NULL
            AND i.InvoiceDate >= CAST(@fromDate AS DATE)
            AND i.InvoiceDate <= CAST(@toDate AS DATE)
          UNION ALL
          SELECT
            N'POS Sale' AS Channel,
            s.SaleID AS RecordID,
            s.ReceiptNo AS ReferenceNo,
            CAST(NULL AS NVARCHAR(20)) AS DeliveryReceiptNo,
            CAST(NULL AS DATE) AS DRDate,
            CAST(s.SaleDate AS DATE) AS SaleDate,
            ISNULL(c.CustomerName, N'Walk-In Customer') AS CustomerName,
            s.PaymentMethod,
            s.Subtotal,
            CAST(0.00 AS DECIMAL(14,2)) AS ChargesTotal,
            s.VATRate,
            s.VATAmount,
            s.WithholdingTax,
            s.TotalAmount,
            u.FullName AS HandledBy
          FROM dbo.Sale AS s
          LEFT JOIN dbo.Customer AS c ON c.CustomerID = s.CustomerID
          INNER JOIN dbo.UserAccount AS u ON u.UserID = s.ProcessedBy
          WHERE CAST(s.SaleDate AS DATE) >= CAST(@fromDate AS DATE)
            AND CAST(s.SaleDate AS DATE) <= CAST(@toDate AS DATE)
          ORDER BY SaleDate DESC, ReferenceNo DESC;
          `,
          { fromDate, toDate }
        ),
      ]);

      const dailySeries = (dailyRes.recordset || []).map((r) => ({
        date: toIsoDate(r.BizDate),
        label: formatShortDate(r.BizDate),
        invoiced: Number(r.InvoicedTotal || 0),
        pos: Number(r.PosTotal || 0),
        total: Number(r.CombinedTotal || 0),
        vat: Number(r.TotalVAT || 0),
        ewt: Number(r.TotalEWT || 0),
        invoiceCount: Number(r.InvoiceCount || 0),
        posCount: Number(r.PosCount || 0),
      }));

      const paymentMethods = (paymentMethodRes.recordset || []).map((r) => ({
        label: r.MethodLabel,
        amount: Number(r.TotalAmount || 0),
        count: Number(r.TxCount || 0),
      }));

      const rows = rowsRes.recordset || [];
      const invoicedSalesTotal = dailySeries.reduce((s, d) => s + d.invoiced, 0);
      const posSalesTotal = dailySeries.reduce((s, d) => s + d.pos, 0);
      const totalVAT = dailySeries.reduce((s, d) => s + d.vat, 0);
      const totalWithholdingTax = dailySeries.reduce((s, d) => s + d.ewt, 0);
      const invoiceCount = dailySeries.reduce((s, d) => s + d.invoiceCount, 0);
      const posSaleCount = dailySeries.reduce((s, d) => s + d.posCount, 0);

      return res.json({
        range: { from: fromDate, to: toDate },
        summary: {
          invoicedSalesTotal: Number(invoicedSalesTotal.toFixed(2)),
          posSalesTotal: Number(posSalesTotal.toFixed(2)),
          combinedGrossSales: Number((invoicedSalesTotal + posSalesTotal).toFixed(2)),
          totalVAT: Number(totalVAT.toFixed(2)),
          totalWithholdingTax: Number(totalWithholdingTax.toFixed(2)),
          invoiceCount,
          posSaleCount,
          transactionCount: invoiceCount + posSaleCount,
        },
        dailySeries,
        paymentMethods,
        rows,
      });
    } catch (err) {
      return next(err);
    }
  }
);

// GET /api/reports/inventory-summary (Admin / Management, Warehouse Staff)
router.get(
  '/reports/inventory-summary',
  requireAuth,
  requireRole(ROLES.ADMIN, ROLES.WAREHOUSE),
  async (req, res, next) => {
    try {
      const [itemsRes, movSummaryRes, recentMovRes] = await Promise.all([
        db.query(`
          SELECT
            ItemID,
            ItemCode,
            ItemName,
            CategoryName,
            BillingUnit,
            NominalSize,
            ScheduleGauge,
            EndType,
            LengthM,
            StandardWeightKg,
            StockQty,
            ReorderLevel,
            StockStatus,
            ActiveBatchCount,
            OldestActiveBatchDate,
            TotalBatchRemainingQty,
            CurrentUnitPrice,
            EstimatedStockValue,
            IsActive
          FROM dbo.vw_AI_Inventory
          WHERE IsActive = 1
          ORDER BY
            CASE WHEN StockQty <= ReorderLevel THEN 0 ELSE 1 END ASC,
            ItemCode ASC;
        `),
        db.query(`
          SELECT
            MovementType,
            COUNT(*) AS MovementCount,
            CAST(SUM(QuantityKg) AS DECIMAL(14,3)) AS NetQuantity,
            CAST(SUM(ABS(QuantityKg)) AS DECIMAL(14,3)) AS AbsQuantity
          FROM dbo.InventoryMovement
          GROUP BY MovementType
          ORDER BY MovementCount DESC;
        `),
        db.query(`
          SELECT TOP (50)
            m.MovementID,
            m.ItemID,
            s.ItemCode,
            s.ItemName,
            s.BillingUnit,
            m.BatchID,
            b.BatchNo,
            m.MovementType,
            m.QuantityKg,
            m.Reason,
            m.ReferenceNo,
            u.FullName AS MovedByName,
            m.MovedAt
          FROM dbo.InventoryMovement AS m
          INNER JOIN dbo.SteelItem AS s ON s.ItemID = m.ItemID
          LEFT JOIN dbo.StockBatch AS b ON b.BatchID = m.BatchID
          INNER JOIN dbo.UserAccount AS u ON u.UserID = m.MovedBy
          ORDER BY m.MovedAt DESC, m.MovementID DESC;
        `),
      ]);

      const items = itemsRes.recordset || [];
      const lowStockAlerts = items.filter((i) => i.StockStatus === 'Low Stock');
      const totalStockPieces = items
        .filter((i) => i.BillingUnit === 'Piece')
        .reduce((s, i) => s + Number(i.StockQty || 0), 0);
      const totalStockKg = items
        .filter((i) => i.BillingUnit === 'Kg')
        .reduce((s, i) => s + Number(i.StockQty || 0), 0);
      const activeBatchCount = items.reduce((s, i) => s + Number(i.ActiveBatchCount || 0), 0);
      const estimatedInventoryValue = items.reduce(
        (s, i) => s + Number(i.EstimatedStockValue || 0),
        0
      );

      return res.json({
        summary: {
          totalActiveItems: items.length,
          pieceItemCount: items.filter((i) => i.BillingUnit === 'Piece').length,
          kgItemCount: items.filter((i) => i.BillingUnit === 'Kg').length,
          lowStockCount: lowStockAlerts.length,
          totalStockPieces: Number(totalStockPieces.toFixed(3)),
          totalStockKg: Number(totalStockKg.toFixed(3)),
          activeBatchCount,
          estimatedInventoryValue: Number(estimatedInventoryValue.toFixed(2)),
        },
        items,
        lowStockAlerts,
        stockChart: items.map((i) => ({
          itemId: i.ItemID,
          code: i.ItemCode,
          name: i.ItemName,
          billingUnit: i.BillingUnit,
          unitLabel: i.BillingUnit === 'Piece' ? 'pcs' : 'kg',
          stockQty: Number(i.StockQty || 0),
          reorderLevel: Number(i.ReorderLevel || 0),
          isLowStock: i.StockStatus === 'Low Stock',
        })),
        movementSummary: movSummaryRes.recordset || [],
        recentMovements: recentMovRes.recordset || [],
      });
    } catch (err) {
      return next(err);
    }
  }
);

// ============================================================================
// NOTIFICATIONS (All Authenticated Roles)
// ============================================================================

// GET /api/notifications
router.get('/notifications', requireAuth, async (req, res, next) => {
  try {
    const isAdmin = req.user.roleName === ROLES.ADMIN;
    const result = await db.query(
      isAdmin
        ? `
          SELECT TOP (50)
            n.NotificationID, n.RoleID, r.RoleName, n.NotificationType,
            n.ItemID, n.ReleaseID, n.[Message], n.IsRead, n.CreatedAt
          FROM dbo.[Notification] AS n
          INNER JOIN dbo.[Role] AS r ON r.RoleID = n.RoleID
          ORDER BY n.IsRead ASC, n.CreatedAt DESC;
        `
        : `
          SELECT TOP (50)
            n.NotificationID, n.RoleID, r.RoleName, n.NotificationType,
            n.ItemID, n.ReleaseID, n.[Message], n.IsRead, n.CreatedAt
          FROM dbo.[Notification] AS n
          INNER JOIN dbo.[Role] AS r ON r.RoleID = n.RoleID
          WHERE n.RoleID = @roleId
          ORDER BY n.IsRead ASC, n.CreatedAt DESC;
        `,
      { roleId: req.user.roleId }
    );

    const notifications = result.recordset || [];
    const unreadCount = notifications.filter((n) => !n.IsRead).length;
    return res.json({ unreadCount, notifications });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/notifications/read-all
router.patch('/notifications/read-all', requireAuth, async (req, res, next) => {
  try {
    const isAdmin = req.user.roleName === ROLES.ADMIN;
    if (isAdmin) {
      await db.query(`UPDATE dbo.[Notification] SET IsRead = 1 WHERE IsRead = 0;`);
    } else {
      await db.query(
        `UPDATE dbo.[Notification] SET IsRead = 1 WHERE RoleID = @roleId AND IsRead = 0;`,
        { roleId: req.user.roleId }
      );
    }
    return res.json({ message: 'All notifications marked as read.' });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/notifications/:id/read
router.patch('/notifications/:id/read', requireAuth, async (req, res, next) => {
  try {
    const notifId = parseInt(req.params.id, 10);
    if (!Number.isFinite(notifId)) {
      return res.status(400).json({ error: 'Invalid notification ID.' });
    }

    const existingRes = await db.query(
      `SELECT NotificationID, RoleID, IsRead FROM dbo.[Notification] WHERE NotificationID = @notifId;`,
      { notifId }
    );
    const existing = existingRes.recordset[0];
    if (!existing) {
      return res.status(404).json({ error: 'Notification not found.' });
    }

    if (req.user.roleName !== ROLES.ADMIN && existing.RoleID !== req.user.roleId) {
      return res.status(403).json({ error: 'You cannot modify notifications for another role.' });
    }

    await db.query(
      `UPDATE dbo.[Notification] SET IsRead = 1 WHERE NotificationID = @notifId;`,
      { notifId }
    );

    return res.json({ NotificationID: notifId, IsRead: true });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;

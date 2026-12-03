const express = require('express');
const db = require('../db');
const {
  INACTIVITY_TIMEOUT_MINUTES,
  hashPassword,
  verifyPassword,
  createSession,
  destroySession,
  updateSessionUser,
  requireAuth,
} = require('../middleware/auth');

const router = express.Router();

// POST /api/auth/login
router.post('/login', async (req, res, next) => {
  try {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');

    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }

    const result = await db.query(
      `
      SELECT
        u.UserID,
        u.RoleID,
        r.RoleName,
        u.FullName,
        u.Username,
        u.PasswordHash,
        u.IsActive,
        u.MustChangePassword,
        u.LastLoginAt
      FROM dbo.UserAccount AS u
      INNER JOIN dbo.[Role] AS r ON r.RoleID = u.RoleID
      WHERE u.Username = @username;
      `,
      { username }
    );

    const userRow = result.recordset[0];
    if (!userRow || !verifyPassword(password, userRow.PasswordHash)) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    if (!userRow.IsActive) {
      return res.status(403).json({
        error: 'This user account is deactivated. Please contact Admin / Management.',
        code: 'ACCOUNT_INACTIVE',
      });
    }

    await db.query(
      `UPDATE dbo.UserAccount SET LastLoginAt = SYSDATETIME() WHERE UserID = @userId;`,
      { userId: userRow.UserID }
    );

    const session = createSession({
      userId: userRow.UserID,
      username: userRow.Username,
      fullName: userRow.FullName,
      roleId: userRow.RoleID,
      roleName: userRow.RoleName,
      mustChangePassword: Boolean(userRow.MustChangePassword),
    });

    return res.json({
      token: session.token,
      user: session.user,
      timeoutMinutes: INACTIVITY_TIMEOUT_MINUTES,
      expiresAt: session.expiresAt,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/auth/logout
router.post(
  '/logout',
  requireAuth({ allowMustChangePassword: true, touchActivity: false }),
  (req, res) => {
    destroySession(req.authToken);
    return res.json({ message: 'Logged out successfully.' });
  }
);

// GET /api/auth/me
router.get(
  '/me',
  requireAuth({ allowMustChangePassword: true, touchActivity: false }),
  (req, res) => {
    return res.json({
      user: req.user,
      expiresAt: req.sessionExpiresAt,
      timeoutMinutes: INACTIVITY_TIMEOUT_MINUTES,
    });
  }
);

// POST /api/auth/change-password
router.post(
  '/change-password',
  requireAuth({ allowMustChangePassword: true }),
  async (req, res, next) => {
    try {
      const currentPassword = String(req.body?.currentPassword || '');
      const newPassword = String(req.body?.newPassword || '');

      if (!currentPassword || !newPassword) {
        return res
          .status(400)
          .json({ error: 'Current password and new password are required.' });
      }
      if (newPassword.length < 8) {
        return res
          .status(400)
          .json({ error: 'New password must be at least 8 characters long.' });
      }
      if (newPassword === currentPassword) {
        return res
          .status(400)
          .json({ error: 'New password must be different from your current password.' });
      }

      const userResult = await db.query(
        `SELECT UserID, PasswordHash, MustChangePassword FROM dbo.UserAccount WHERE UserID = @userId;`,
        { userId: req.user.userId }
      );
      const userRow = userResult.recordset[0];
      if (!userRow) {
        return res.status(404).json({ error: 'User account not found.' });
      }

      if (!verifyPassword(currentPassword, userRow.PasswordHash)) {
        return res.status(400).json({ error: 'Current password is incorrect.' });
      }

      const newHash = hashPassword(newPassword);

      await db.withTransaction(async (tx) => {
        await tx.query(
          `
          UPDATE dbo.UserAccount
          SET PasswordHash = @passwordHash,
              MustChangePassword = 0
          WHERE UserID = @userId;
          `,
          { passwordHash: newHash, userId: req.user.userId }
        );

        await tx.logAudit({
          userId: req.user.userId,
          tableName: 'UserAccount',
          recordId: req.user.userId,
          actionType: 'Update',
          oldValue: { MustChangePassword: Boolean(userRow.MustChangePassword) },
          newValue: { PasswordChanged: true, MustChangePassword: false },
        });
      });

      updateSessionUser(req.user.userId, { mustChangePassword: false });

      return res.json({
        message: 'Password updated successfully.',
        user: { ...req.user, mustChangePassword: false },
      });
    } catch (err) {
      return next(err);
    }
  }
);

module.exports = router;

const crypto = require('crypto');

const ROLES = {
  ADMIN: 'Admin / Management',
  BILLING: 'Billing Clerk',
  ACCOUNTING: 'Accounting Staff',
  WAREHOUSE: 'Warehouse Staff',
};

const PBKDF2_PREFIX = 'pbkdf2_sha512';
const PBKDF2_ITERATIONS = 100000;
const PBKDF2_KEYLEN = 64;
const PBKDF2_DIGEST = 'sha512';

const INACTIVITY_TIMEOUT_MINUTES = Math.max(
  1,
  parseInt(process.env.SESSION_INACTIVITY_MINUTES || '15', 10) || 15
);
const INACTIVITY_TIMEOUT_MS = INACTIVITY_TIMEOUT_MINUTES * 60 * 1000;

// In-memory session store: Map<token, { token, user, createdAt, lastActivityAt }>
const sessions = new Map();

// Periodically purge expired sessions so memory stays bounded
const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [token, session] of sessions.entries()) {
    if (now - session.lastActivityAt > INACTIVITY_TIMEOUT_MS) {
      sessions.delete(token);
    }
  }
}, 5 * 60 * 1000);
if (cleanupTimer.unref) cleanupTimer.unref();

/**
 * Hash a plaintext password using salted PBKDF2-SHA512 (100,000 iterations).
 * Format: pbkdf2_sha512$100000$<32-hex-salt>$<128-hex-derived-key>
 */
function hashPassword(plain) {
  if (typeof plain !== 'string' || plain.length === 0) {
    throw new Error('Password must be a non-empty string.');
  }
  const saltHex = crypto.randomBytes(16).toString('hex');
  const derivedHex = crypto
    .pbkdf2Sync(plain, saltHex, PBKDF2_ITERATIONS, PBKDF2_KEYLEN, PBKDF2_DIGEST)
    .toString('hex');
  return `${PBKDF2_PREFIX}$${PBKDF2_ITERATIONS}$${saltHex}$${derivedHex}`;
}

/**
 * Constant-time verification of a plaintext password against a stored PBKDF2-SHA512 hash.
 */
function verifyPassword(plain, storedHash) {
  if (typeof plain !== 'string' || typeof storedHash !== 'string') {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 4) return false;
  const [algo, iterStr, saltHex, expectedHex] = parts;
  if (algo !== PBKDF2_PREFIX) return false;
  const iterations = parseInt(iterStr, 10);
  if (!Number.isFinite(iterations) || iterations < 1000) return false;
  if (!saltHex || !expectedHex || expectedHex.length % 2 !== 0) return false;

  try {
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const derivedBuf = crypto.pbkdf2Sync(
      plain,
      saltHex,
      iterations,
      expectedBuf.length,
      PBKDF2_DIGEST
    );
    if (derivedBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derivedBuf, expectedBuf);
  } catch (_) {
    return false;
  }
}

function createSession(user) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  const normalizedUser = {
    userId: Number(user.userId),
    username: String(user.username),
    fullName: String(user.fullName),
    roleId: Number(user.roleId),
    roleName: String(user.roleName),
    mustChangePassword: Boolean(user.mustChangePassword),
  };
  sessions.set(token, {
    token,
    user: normalizedUser,
    createdAt: now,
    lastActivityAt: now,
  });
  return {
    token,
    user: normalizedUser,
    expiresAt: new Date(now + INACTIVITY_TIMEOUT_MS).toISOString(),
  };
}

function destroySession(token) {
  if (!token) return false;
  return sessions.delete(token);
}

function invalidateUserSessions(userId) {
  const targetId = Number(userId);
  let removed = 0;
  for (const [token, session] of sessions.entries()) {
    if (session.user.userId === targetId) {
      sessions.delete(token);
      removed += 1;
    }
  }
  return removed;
}

function updateSessionUser(userId, patch) {
  const targetId = Number(userId);
  for (const session of sessions.values()) {
    if (session.user.userId === targetId) {
      session.user = { ...session.user, ...patch };
    }
  }
}

function extractBearerToken(req) {
  const authHeader = req.headers.authorization || req.headers.Authorization || '';
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

function buildRequireAuth(options = {}) {
  const { allowMustChangePassword = false, touchActivity = true } = options;

  return function requireAuthMiddleware(req, res, next) {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({
        error: 'Authentication required. Please log in.',
        code: 'UNAUTHORIZED',
      });
    }

    const session = sessions.get(token);
    if (!session) {
      return res.status(401).json({
        error: 'Invalid or expired session. Please log in again.',
        code: 'UNAUTHORIZED',
      });
    }

    const now = Date.now();
    if (now - session.lastActivityAt > INACTIVITY_TIMEOUT_MS) {
      sessions.delete(token);
      return res.status(401).json({
        error: 'Session expired due to 15 minutes of inactivity',
        code: 'SESSION_EXPIRED',
      });
    }

    if (touchActivity) {
      session.lastActivityAt = now;
    }

    if (session.user.mustChangePassword && !allowMustChangePassword) {
      return res.status(403).json({
        error: 'You must change your temporary password before continuing.',
        code: 'MUST_CHANGE_PASSWORD',
      });
    }

    const expiresAt = new Date(session.lastActivityAt + INACTIVITY_TIMEOUT_MS).toISOString();
    req.user = { ...session.user };
    req.authToken = token;
    req.sessionExpiresAt = expiresAt;
    res.setHeader('X-Session-Expires-At', expiresAt);

    return next();
  };
}

const defaultRequireAuth = buildRequireAuth({ allowMustChangePassword: false, touchActivity: true });

/**
 * Express middleware enforcing session authentication + 15-minute inactivity timeout.
 * Can be used directly as `requireAuth` or with options: `requireAuth({ allowMustChangePassword: true })`.
 */
function requireAuth(arg1, arg2, arg3) {
  if (arg1 && arg2 && typeof arg3 === 'function') {
    return defaultRequireAuth(arg1, arg2, arg3);
  }
  return buildRequireAuth(arg1 || {});
}

/**
 * Express middleware restricting access to one or more exact KiloBill role names.
 */
function requireRole(...allowedRoles) {
  const allowed = new Set(allowedRoles.flat());
  return function requireRoleMiddleware(req, res, next) {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required.',
        code: 'UNAUTHORIZED',
      });
    }
    if (!allowed.has(req.user.roleName)) {
      return res.status(403).json({
        error: `Access denied for role "${req.user.roleName}". Allowed role(s): ${Array.from(allowed).join(', ')}.`,
        code: 'FORBIDDEN',
      });
    }
    return next();
  };
}

module.exports = {
  ROLES,
  INACTIVITY_TIMEOUT_MINUTES,
  INACTIVITY_TIMEOUT_MS,
  hashPassword,
  verifyPassword,
  createSession,
  destroySession,
  invalidateUserSessions,
  updateSessionUser,
  requireAuth,
  requireRole,
};

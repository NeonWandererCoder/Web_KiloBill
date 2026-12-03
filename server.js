require('dotenv').config();

const path = require('path');
const express = require('express');
const db = require('./db');

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10) || 3000;

// Middleware
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Health check endpoint (verifies live SQL Server connectivity)
app.get('/api/health', async (req, res) => {
  try {
    const result = await db.query(
      `SELECT DB_NAME() AS DatabaseName, @@SERVERNAME AS ServerName, SYSDATETIME() AS ServerTime;`
    );
    const row = result.recordset[0] || {};
    return res.json({
      status: 'ok',
      app: 'KiloBill',
      company: 'Mayer Steel Pipe Corporation',
      authMode: db.DB_AUTH_MODE,
      database: row.DatabaseName || 'KiloBillDB',
      server: row.ServerName || process.env.DB_SERVER,
      serverTime: row.ServerTime,
    });
  } catch (err) {
    return res.status(503).json({
      status: 'error',
      error: 'Database connection check failed.',
      details: err.message,
    });
  }
});

// Core Backend Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/ai', require('./routes/ai'));
app.use('/api', require('./routes/users'));

// Operational Backend Routes
function mountOperationalRoute(mountPath, modulePath) {
  const mod = require(modulePath);
  if (typeof mod === 'function') {
    app.use(mountPath, mod);
  } else if (mod && typeof mod === 'object') {
    for (const routerVal of Object.values(mod)) {
      if (typeof routerVal === 'function') {
        app.use(mountPath, routerVal);
      }
    }
  }
}

mountOperationalRoute('/api/customers', './routes/customers');
mountOperationalRoute('/api/orders', './routes/orders');
mountOperationalRoute('/api/releases', './routes/releases');
mountOperationalRoute('/api/prices', './routes/prices');
mountOperationalRoute('/api/invoices', './routes/invoices');
mountOperationalRoute('/api', './routes/payments');
mountOperationalRoute('/api', './routes/disputes');
mountOperationalRoute('/api/pos', './routes/pos');
mountOperationalRoute('/api/inventory', './routes/inventory');

// Unmatched API 404 handler
app.use('/api', (req, res) => {
  return res.status(404).json({
    error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
  });
});

// SPA Fallback -> serve public/index.html for non-API requests
app.get('*', (req, res) => {
  return res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Centralized Error Handler
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  const sqlNumber = err?.number || err?.originalError?.info?.number || err?.precedingErrors?.[0]?.number;
  const rawMessage =
    err?.originalError?.info?.message ||
    err?.precedingErrors?.[0]?.message ||
    err?.message ||
    'An unexpected server error occurred.';

  // Map SQL Server business-rule triggers & custom THROW errors cleanly to 4xx
  if (sqlNumber === 50010 || sqlNumber === 50011 || sqlNumber === 50012) {
    return res.status(403).json({ error: rawMessage, code: 'IMMUTABLE_RECORD' });
  }
  if (sqlNumber >= 50001 && sqlNumber <= 50099) {
    return res.status(400).json({ error: rawMessage, code: 'BUSINESS_RULE_VIOLATION' });
  }
  if (sqlNumber === 2627 || sqlNumber === 2601) {
    return res.status(409).json({
      error: 'A record with this unique code or reference number already exists.',
      code: 'DUPLICATE_KEY',
    });
  }
  if (sqlNumber === 547) {
    return res.status(400).json({
      error: 'Operation violates a database integrity or reference constraint.',
      details: rawMessage,
      code: 'CONSTRAINT_VIOLATION',
    });
  }

  const status = err?.status || err?.statusCode || 500;
  if (status >= 500) {
    console.error('[server] Unhandled error:', err);
  }
  return res.status(status).json({
    error: status >= 500 ? 'Internal server error.' : rawMessage,
    ...(process.env.NODE_ENV !== 'production' ? { details: rawMessage } : {}),
  });
});

if (require.main === module) {
  const server = app.listen(PORT, () => {
    console.log(`KiloBill server running at http://localhost:${PORT} (DB mode: ${db.DB_AUTH_MODE})`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await db.closePools();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = app;

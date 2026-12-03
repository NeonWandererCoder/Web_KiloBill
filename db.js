require('dotenv').config();

const DB_AUTH_MODE = (process.env.DB_AUTH_MODE || 'windows').trim().toLowerCase();
const sql = DB_AUTH_MODE === 'windows' ? require('mssql/msnodesqlv8') : require('mssql');

let mainPoolPromise = null;
let aiPoolPromise = null;

function buildMainConfig() {
  const server = process.env.DB_SERVER || '(localdb)\\MSSQLLocalDB';
  const database = process.env.DB_DATABASE || 'KiloBillDB';

  if (DB_AUTH_MODE === 'windows') {
    const driver = process.env.DB_ODBC_DRIVER || 'ODBC Driver 17 for SQL Server';
    return {
      connectionString: `Driver={${driver}};Server=${server};Database=${database};Trusted_Connection=Yes;TrustServerCertificate=Yes;`,
      driver: 'msnodesqlv8',
      pool: {
        max: 15,
        min: 0,
        idleTimeoutMillis: 30000,
      },
      options: {
        trustedConnection: true,
        trustServerCertificate: true,
      },
    };
  }

  const encrypt = String(process.env.DB_ENCRYPT || 'false').toLowerCase() === 'true';
  const trustServerCertificate =
    String(process.env.DB_TRUST_SERVER_CERTIFICATE || 'true').toLowerCase() === 'true';

  const cfg = {
    server,
    database,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    pool: {
      max: 15,
      min: 0,
      idleTimeoutMillis: 30000,
    },
    options: {
      encrypt,
      trustServerCertificate,
      enableArithAbort: true,
    },
  };

  if (process.env.DB_PORT && !server.includes('\\')) {
    cfg.port = parseInt(process.env.DB_PORT, 10);
  }

  return cfg;
}

function buildAIConfig() {
  const server = process.env.DB_SERVER || 'localhost';
  const database = process.env.DB_DATABASE || 'KiloBillDB';
  const encrypt = String(process.env.DB_ENCRYPT || 'false').toLowerCase() === 'true';
  const trustServerCertificate =
    String(process.env.DB_TRUST_SERVER_CERTIFICATE || 'true').toLowerCase() === 'true';

  const cfg = {
    server,
    database,
    user: process.env.AI_DB_USER || 'kilobill_ai_readonly',
    password: process.env.AI_DB_PASSWORD || 'KiloBill_AI_ReadOnly!2026',
    pool: {
      max: 5,
      min: 0,
      idleTimeoutMillis: 30000,
    },
    options: {
      encrypt,
      trustServerCertificate,
      enableArithAbort: true,
    },
  };

  if (process.env.DB_PORT && !server.includes('\\')) {
    cfg.port = parseInt(process.env.DB_PORT, 10);
  }

  return cfg;
}

async function getPool() {
  if (!mainPoolPromise) {
    const pool = new sql.ConnectionPool(buildMainConfig());
    pool.on('error', (err) => {
      console.error('[db] Main SQL pool error:', err.message);
      mainPoolPromise = null;
    });
    mainPoolPromise = pool.connect().catch((err) => {
      mainPoolPromise = null;
      throw err;
    });
  }
  return mainPoolPromise;
}

async function getAIPool() {
  if (DB_AUTH_MODE !== 'sql') {
    return getPool();
  }
  if (!aiPoolPromise) {
    const pool = new sql.ConnectionPool(buildAIConfig());
    pool.on('error', (err) => {
      console.error('[db] AI SQL pool error:', err.message);
      aiPoolPromise = null;
    });
    aiPoolPromise = pool.connect().catch((err) => {
      aiPoolPromise = null;
      throw err;
    });
  }
  return aiPoolPromise;
}

function unwrapTransaction(existingTx) {
  if (!existingTx) return null;
  if (existingTx.transaction) return existingTx.transaction;
  return existingTx;
}

function bindParams(request, params = {}) {
  if (!params || typeof params !== 'object') return request;
  for (const [key, rawValue] of Object.entries(params)) {
    if (
      rawValue !== null &&
      typeof rawValue === 'object' &&
      !(rawValue instanceof Date) &&
      !Buffer.isBuffer(rawValue) &&
      Object.prototype.hasOwnProperty.call(rawValue, 'type') &&
      Object.prototype.hasOwnProperty.call(rawValue, 'value')
    ) {
      request.input(key, rawValue.type, rawValue.value);
    } else if (rawValue === undefined || rawValue === null) {
      request.input(key, sql.NVarChar(sql.MAX), null);
    } else if (typeof rawValue === 'boolean') {
      request.input(key, sql.Bit, rawValue ? 1 : 0);
    } else if (typeof rawValue === 'number') {
      if (Number.isInteger(rawValue) && rawValue >= -2147483648 && rawValue <= 2147483647) {
        request.input(key, sql.Int, rawValue);
      } else {
        request.input(key, sql.Float, rawValue);
      }
    } else if (rawValue instanceof Date) {
      request.input(key, sql.DateTime2, rawValue);
    } else {
      request.input(key, sql.NVarChar(sql.MAX), String(rawValue));
    }
  }
  return request;
}

async function runQueryOnTarget(target, sqlText, params = {}) {
  const request = target instanceof sql.Transaction ? new sql.Request(target) : target.request();
  bindParams(request, params);
  return request.query(sqlText);
}

async function query(sqlText, params = {}) {
  const pool = await getPool();
  return runQueryOnTarget(pool, sqlText, params);
}

async function execFIFO(
  { itemId, quantityKg, movementType, referenceNo, movedBy },
  existingTx = null
) {
  const tx = unwrapTransaction(existingTx);
  const request = tx ? new sql.Request(tx) : (await getPool()).request();

  request.input('ItemID', sql.Int, Number(itemId));
  request.input('QuantityKg', sql.Decimal(12, 3), Number(quantityKg));
  request.input('MovementType', sql.NVarChar(12), String(movementType));
  request.input('ReferenceNo', sql.NVarChar(30), referenceNo != null ? String(referenceNo) : null);
  request.input('MovedBy', sql.Int, Number(movedBy));
  request.output('PrimaryBatchID', sql.Int);

  const result = await request.execute('dbo.sp_DeductStockFIFO');
  return {
    primaryBatchId: result.output ? result.output.PrimaryBatchID : null,
    batches: result.recordset || [],
  };
}

async function logAudit(
  { userId, tableName, recordId, actionType, oldValue = null, newValue = null },
  existingTx = null
) {
  const validActions = new Set(['Insert', 'Update', 'Delete']);
  const normalizedAction = validActions.has(actionType) ? actionType : 'Update';

  const serialize = (val) => {
    if (val === undefined || val === null) return null;
    if (typeof val === 'string') return val;
    try {
      return JSON.stringify(val);
    } catch (_) {
      return String(val);
    }
  };

  const tx = unwrapTransaction(existingTx);
  const request = tx ? new sql.Request(tx) : (await getPool()).request();

  request.input('UserID', sql.Int, Number(userId));
  request.input('TableName', sql.NVarChar(50), String(tableName).slice(0, 50));
  request.input('RecordID', sql.Int, Number(recordId));
  request.input('ActionType', sql.NVarChar(10), normalizedAction);
  request.input('OldValue', sql.NVarChar(sql.MAX), serialize(oldValue));
  request.input('NewValue', sql.NVarChar(sql.MAX), serialize(newValue));

  await request.query(`
    INSERT INTO dbo.AuditLog (UserID, TableName, RecordID, ActionType, OldValue, NewValue)
    VALUES (@UserID, @TableName, @RecordID, @ActionType, @OldValue, @NewValue);
  `);
}

async function withTransaction(workFn) {
  const pool = await getPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();

  const txHelper = {
    transaction,
    request: () => new sql.Request(transaction),
    query: (sqlText, params = {}) => runQueryOnTarget(transaction, sqlText, params),
    execFIFO: (opts) => execFIFO(opts, transaction),
    logAudit: (entry) => logAudit(entry, transaction),
  };

  try {
    const result = await workFn(txHelper);
    await transaction.commit();
    return result;
  } catch (err) {
    try {
      await transaction.rollback();
    } catch (_) {
      // Transaction may already be rolled back by SQL trigger or XACT_ABORT
    }
    throw err;
  }
}

async function executeAIReadOnly(selectSql) {
  const cleanedSql = String(selectSql || '').trim().replace(/;+\s*$/, '');
  if (!cleanedSql) {
    throw new Error('Empty SQL query provided to executeAIReadOnly.');
  }

  if (DB_AUTH_MODE === 'sql') {
    const aiPool = await getAIPool();
    const request = aiPool.request();
    const result = await request.query(cleanedSql);
    return result.recordset || [];
  }

  // Windows Auth / LocalDB mode: enforce kilobill_ai_readonly database permissions
  // via EXECUTE AS USER inside a safe TRY/CATCH so REVERT always runs even on error.
  const aiUser = (process.env.AI_DB_USER || 'kilobill_ai_readonly').replace(/'/g, "''");
  const pool = await getPool();
  const request = pool.request();
  const wrappedBatch = `
    EXECUTE AS USER = N'${aiUser}';
    BEGIN TRY
      ${cleanedSql};
    END TRY
    BEGIN CATCH
      IF USER_NAME() = N'${aiUser}' REVERT;
      THROW;
    END CATCH;
    IF USER_NAME() = N'${aiUser}' REVERT;
  `;
  const result = await request.query(wrappedBatch);
  return result.recordset || [];
}

async function closePools() {
  if (mainPoolPromise) {
    try {
      const p = await mainPoolPromise;
      await p.close();
    } catch (_) {}
    mainPoolPromise = null;
  }
  if (aiPoolPromise) {
    try {
      const p = await aiPoolPromise;
      await p.close();
    } catch (_) {}
    aiPoolPromise = null;
  }
}

module.exports = {
  sql,
  DB_AUTH_MODE,
  getPool,
  query,
  withTransaction,
  execFIFO,
  logAudit,
  executeAIReadOnly,
  closePools,
};

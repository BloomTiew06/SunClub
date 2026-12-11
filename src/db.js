'use strict';
const mysql = require('mysql2/promise');
const config = require('./config');
const logger = require('./lib/logger');

let pool;
// Every query fails after 5 s instead of hanging the instance when the database stops answering.
const QUERY_TIMEOUT_MS = 5000;
const withTimeout = (sql, values) => ({ sql, values, timeout: QUERY_TIMEOUT_MS });

// Shared by the pool, the migration runner and the seed script.
function connectionOptions(overrides = {}) {
  return {
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database,
    // TLS to RDS, verified against the AWS RDS CA bundle that ships with mysql2.
    ssl: config.db.ssl ? 'Amazon RDS' : undefined,
    // Local MySQL in Docker without TLS only; never used when TLS is on.
    allowPublicKeyRetrieval: !config.db.ssl && !config.isProd,
    connectTimeout: 5000, // a slow database fails fast instead of hanging the instance
    timezone: 'Z',
    ...overrides,
  };
}

function createPool(overrides = {}) {
  const p = mysql.createPool({
    ...connectionOptions(),
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 100,
    ...overrides,
  });
  // Store and compare everything in UTC regardless of the server's default.
  p.pool.on('connection', (conn) => conn.query("SET time_zone = '+00:00'"));
  return p;
}

function getPool() {
  if (!pool) pool = createPool();
  return pool;
}

async function query(sql, params) {
  const [rows] = await getPool().query(withTimeout(sql, params));
  return rows;
}

// INSERT/UPDATE when the caller needs insertId or affectedRows.
async function execute(sql, params) {
  const [result] = await getPool().query(withTimeout(sql, params));
  return result;
}

async function one(sql, params) {
  const rows = await query(sql, params);
  return rows[0] || null;
}

// Runs fn(conn) in a transaction; commits on success, rolls back on any error.
async function transaction(fn) {
  const raw = await getPool().getConnection();
  const conn = { query: (sql, params) => raw.query(withTimeout(sql, params)) };
  try {
    await raw.query(withTimeout('START TRANSACTION'));
    const result = await fn(conn);
    await raw.query(withTimeout('COMMIT'));
    return result;
  } catch (err) {
    try {
      await raw.query(withTimeout('ROLLBACK'));
    } catch (rollbackErr) {
      logger.warn({ err: rollbackErr }, 'rollback failed');
    }
    throw err;
  } finally {
    raw.release();
  }
}

async function close() {
  if (pool) {
    const p = pool;
    pool = null;
    await p.end();
  }
}

module.exports = { connectionOptions, getPool, createPool, query, execute, one, transaction, close };

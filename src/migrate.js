'use strict';
// Applies db/migrations/*.sql in order, once each.
// A MySQL named lock makes sure two instances booting together never both run them.
const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');
const config = require('./config');
const { connectionOptions } = require('./db');
const logger = require('./lib/logger');

const DIR = path.join(__dirname, '..', 'db', 'migrations');
const LOCK = 'sunclub_migrations';

// MySQL commits each schema change (DDL) on its own, so a migration interrupted before it was
// recorded (for example by a restart) leaves its changes in place. Running it again then fails
// with "already exists". These errors are treated as "this statement was already applied".
const ALREADY_APPLIED = new Set([
  'ER_TABLE_EXISTS_ERROR', // 1050 table already exists
  'ER_DUP_FIELDNAME', // 1060 column already exists
  'ER_DUP_KEYNAME', // 1061 index or unique constraint already exists
  'ER_FK_DUP_NAME', // 1826 foreign key already exists
]);

// Splits a migration file into statements: a statement ends with ";" at the end of a line,
// optionally followed by a "--" comment. Chunks that hold only comments are dropped.
function statements(sql) {
  return sql
    .split(/;[ \t]*(?:--[^\n]*)?\r?\n|;[ \t]*$/)
    .map((s) => s.trim())
    .filter((s) => s.replace(/^\s*--.*$/gm, '').trim() !== '');
}

async function migrate({ database = config.db.database } = {}) {
  // Create the database if it does not exist yet, so a new RDS instance works even when
  // "Initial database name" was left empty. Safe to run on every boot and from two instances at once.
  const setup = await mysql.createConnection(connectionOptions({ database: undefined }));
  try {
    await setup.query(`CREATE DATABASE IF NOT EXISTS ${mysql.escapeId(database)} CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
  } finally {
    await setup.end();
  }
  const conn = await mysql.createConnection(connectionOptions({ database }));
  try {
    const [[{ got }]] = await conn.query('SELECT GET_LOCK(?, 30) AS got', [LOCK]);
    if (got !== 1) throw new Error('Timed out waiting for the migration lock');
    try {
      await conn.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
        name VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
      const [rows] = await conn.query('SELECT name FROM schema_migrations');
      const done = new Set(rows.map((r) => r.name));
      const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort();
      for (const file of files) {
        if (done.has(file)) continue;
        logger.info({ migration: file }, 'applying migration');
        for (const sql of statements(fs.readFileSync(path.join(DIR, file), 'utf8'))) {
          try {
            await conn.query(sql);
          } catch (err) {
            if (!ALREADY_APPLIED.has(err.code)) throw err;
            logger.warn({ migration: file, code: err.code }, `already applied, skipping: ${err.sqlMessage}`);
          }
        }
        await conn.query('INSERT INTO schema_migrations (name) VALUES (?)', [file]);
      }
    } finally {
      await conn.query('SELECT RELEASE_LOCK(?)', [LOCK]);
    }
  } finally {
    await conn.end();
  }
}

module.exports = { migrate, statements };

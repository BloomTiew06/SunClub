'use strict';
// A migration interrupted after MySQL applied it, but before it was recorded, must not stop start-up.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
require('./helpers'); // sets the test database settings
const mysql = require('mysql2/promise');
const { connectionOptions } = require('../src/db');
const { migrate, statements } = require('../src/migrate');

const DB = 'sunclub_migrate_test';
let conn;

async function admin() {
  conn = conn || await mysql.createConnection(connectionOptions({ database: undefined }));
  return conn;
}

after(async () => {
  const c = await admin();
  await c.query(`DROP DATABASE IF EXISTS ${DB}`);
  await c.end();
});

test('statements() splits on line-ending semicolons, with Windows or Unix line endings', () => {
  const sql = '-- note\nCREATE TABLE a (x INT);\nCREATE TABLE b (y INT) AUTO_INCREMENT = 5;  -- comment\n-- only a comment\n';
  assert.equal(statements(sql).length, 2);
  assert.equal(statements(sql.replace(/\n/g, '\r\n')).length, 2);
});

test('a migration applied but not recorded is skipped on the next start', async () => {
  const c = await admin();
  await c.query(`DROP DATABASE IF EXISTS ${DB}`);
  await migrate({ database: DB });
  await c.query(`DELETE FROM ${DB}.schema_migrations WHERE name = '002_club_accounts.sql'`);
  await migrate({ database: DB }); // failed before with "Duplicate column name 'club_id'"
  const [rows] = await c.query(`SELECT name FROM ${DB}.schema_migrations ORDER BY name`);
  assert.deepEqual(rows.map((r) => r.name), ['001_init.sql', '002_club_accounts.sql']);
});

test('a migration stopped part-way finishes its remaining changes', async () => {
  const c = await admin();
  await c.query(`ALTER TABLE ${DB}.users DROP FOREIGN KEY fk_users_club, DROP INDEX uq_users_club`);
  await c.query(`DELETE FROM ${DB}.schema_migrations WHERE name = '002_club_accounts.sql'`);
  await migrate({ database: DB });
  const [[{ n }]] = await c.query(
    `SELECT COUNT(*) AS n FROM information_schema.table_constraints
     WHERE table_schema = ? AND constraint_name IN ('fk_users_club', 'uq_users_club')`, [DB]);
  assert.equal(n, 2);
});

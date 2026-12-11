'use strict';
const { stringify } = require('csv-stringify/sync');
const s3 = require('../s3');

// Neutralise spreadsheet formulas in user-entered text (CSV injection).
const safe = (v) => {
  if (v === null || v === undefined) return '';
  const s = v instanceof Date ? v.toISOString() : String(v);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
};

// Stores the CSV under exports/{clubId}/ and returns a 5-minute download link.
async function exportCsv(clubId, type, columns, rows) {
  const body = stringify([columns, ...rows.map((r) => r.map(safe))]);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, 'Z');
  const filename = `${type}-${stamp}.csv`;
  const key = `exports/${clubId}/${filename}`;
  await s3.put(key, Buffer.from('﻿' + body), 'text/csv; charset=utf-8');
  return s3.presignDownload(key, { expiresIn: 300, filename });
}

module.exports = { exportCsv, safe };

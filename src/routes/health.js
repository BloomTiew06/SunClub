'use strict';
const express = require('express');
const db = require('../db');
const s3 = require('../s3');
const instance = require('../lib/instance');
const { requireRole } = require('../middleware/auth');

// GET /health: the ALB check. Never touches the database, so a slow database
// cannot make the ALB remove every instance at once.
const basic = express.Router();
basic.get('/health', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ status: 'ok' });
});

// Each check gets at most 4 seconds, so the page always answers even if a dependency hangs.
const deadline = (ms) => new Promise((_, reject) => setTimeout(
  () => reject(Object.assign(new Error(`No answer within ${ms / 1000} s`), { code: 'DEPENDENCY_TIMEOUT' })), ms).unref());

async function timed(fn) {
  const start = process.hrtime.bigint();
  try {
    await Promise.race([fn(), deadline(4000)]);
    return { ok: true, ms: Number((process.hrtime.bigint() - start) / 1_000_000n) };
  } catch (err) {
    return { ok: false, ms: Number((process.hrtime.bigint() - start) / 1_000_000n), error: err.code || err.name || 'Error', message: err.message };
  }
}

async function deepCheck() {
  const [database, storage] = await Promise.all([
    timed(() => db.query('SELECT 1')),
    timed(() => s3.headBucket()),
  ]);
  return {
    status: database.ok && storage.ok ? 'ok' : 'degraded',
    instanceId: instance.instanceId,
    az: instance.az,
    uptimeSeconds: Math.round(process.uptime()),
    checks: { database, storage },
    checkedAt: new Date().toISOString(),
  };
}

// GET /health/deep (platform admin): RDS and S3 checks with timings.
const deep = express.Router();
deep.get('/health/deep', requireRole('platform_admin'), async (req, res) => {
  const result = await deepCheck();
  res.status(result.status === 'ok' ? 200 : 503).json(result);
});

module.exports = { basic, deep, deepCheck };

'use strict';
// Shared test setup: a fresh sunclub_test database with the demo seed, and the local S3 bucket.
// Needs MySQL 8 and S3 (or a local emulator via S3_ENDPOINT) as in .env.
process.env.NODE_ENV = 'test';
process.env.DB_NAME = process.env.TEST_DB_NAME || 'sunclub_test';

const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');
const request = require('supertest');
const config = require('../src/config');

let app;

const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000' +
  '1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');


async function setup() {
  await config.load();
  const { connectionOptions } = require('../src/db');
  const admin = await mysql.createConnection(connectionOptions({ database: undefined, multipleStatements: true }));
  await admin.query(`DROP DATABASE IF EXISTS \`${config.db.database}\``);
  await admin.query(`CREATE DATABASE \`${config.db.database}\``);
  await admin.end();
  await require('../src/migrate').migrate();
  const conn = await mysql.createConnection(connectionOptions({ multipleStatements: true }));
  await conn.query("SET time_zone = '+00:00'");
  await conn.query(fs.readFileSync(path.join(__dirname, 'fixtures.sql'), 'utf8'));
  await conn.end();
  if (config.s3Endpoint) {
    const { CreateBucketCommand } = require('@aws-sdk/client-s3');
    await require('../src/s3').s3().send(new CreateBucketCommand({ Bucket: config.bucket })).catch(() => {});
  }
  // Sample payment proofs for the seeded orders waiting for review (scripts/seed.js does the same).
  const s3 = require('../src/s3');
  const db = require('../src/db');
  for (const id of [1042, 1047, 1051, 1053, 1058, 1060]) {
    const key = `payments/${id}/00000000-0000-4000-8000-${String(id).padStart(12, '0')}.png`;
    await s3.put(key, PNG, 'image/png');
    await db.query('UPDATE orders SET payment_proof_key = ? WHERE id = ?', [key, id]);
  }
  app = require('../src/app').createApp();
  return app;
}

async function login(email, password = 'sunclub123') {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password });
  if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  return agent;
}

async function teardown() {
  await require('../src/db').close();
}

const USERS = {
  admin: 'admin@sunclub.test',
  artclub: 'artclub@sunclub.test',
  sacc: 'sacc@sunclub.test',
  aws: 'awsbuilders@sunclub.test',
  yinger: 'yinger@student.sunclub.test',
  aisyah: 'aisyah@student.sunclub.test',
  student: (n) => `student${n}@student.sunclub.test`,
};

// Sends a file to a presigned POST, the way the browser does.
async function postToS3(upload, body, contentType) {
  const form = new FormData();
  for (const [k, v] of Object.entries(upload.fields)) form.append(k, v);
  form.append('file', new Blob([body], { type: contentType }));
  const res = await fetch(upload.url, { method: 'POST', body: form });
  return res.status;
}

module.exports = { setup, teardown, login, USERS, request, postToS3, PNG, getApp: () => app };

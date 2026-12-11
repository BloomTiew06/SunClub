'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const db = require('../src/db');

let app;
before(async () => { app = await h.setup(); });
after(h.teardown);

async function placeOrder(agent, itemId = 1, body = { quantity: 2 }) {
  const res = await agent.post(`/api/merch/${itemId}/orders`).send(body);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.order.id;
}

test('M2: the total comes from the stored price, not the browser', async () => {
  const s = await h.login(h.USERS.student(1));
  const res = await s.post('/api/merch/1/orders').send({ quantity: 3, total: '0.01', price: 1 });
  assert.equal(res.status, 201);
  assert.equal(res.body.order.total, '75.00');
  const row = await db.one('SELECT total FROM orders WHERE id = ?', [res.body.order.id]);
  assert.equal(row.total, '75.00');
  assert.equal((await s.post('/api/merch/1/orders').send({ quantity: 6 })).status, 400);
});

test('M2: sizes are checked and orders after the closing date are refused', async () => {
  const s = await h.login(h.USERS.student(1));
  const bad = await s.post('/api/merch/2/orders').send({ quantity: 1, size: 'XXL' });
  assert.equal(bad.status, 400);
  await db.query('UPDATE merch_items SET open_until = UTC_TIMESTAMP() - INTERVAL 1 MINUTE WHERE id = 2');
  const closed = await s.post('/api/merch/2/orders').send({ quantity: 1, size: 'M' });
  assert.equal(closed.status, 409);
  assert.equal(closed.body.error.code, 'ORDER_CLOSED');
  await db.query('UPDATE merch_items SET open_until = UTC_TIMESTAMP() + INTERVAL 5 DAY WHERE id = 2');
});

test('M3: presign refuses a file over 5 MB and a wrong type', async () => {
  const s = await h.login(h.USERS.student(1));
  const orderId = await placeOrder(s);
  const big = await s.post('/api/uploads/presign').send({ purpose: 'payment_proof', recordId: orderId, contentType: 'image/jpeg', size: 6 * 1024 * 1024 });
  assert.equal(big.status, 422);
  assert.equal(big.body.error.code, 'UPLOAD_INVALID');
  assert.equal(big.body.error.message, 'Upload a JPG, PNG or PDF under 5 MB.');
  const exe = await s.post('/api/uploads/presign').send({ purpose: 'payment_proof', recordId: orderId, contentType: 'application/x-msdownload', size: 1000 });
  assert.equal(exe.status, 422);
});

test('M3: upload straight to S3, then the server confirms the file before saving the key', async () => {
  const s = await h.login(h.USERS.student(1));
  const orderId = await placeOrder(s);
  const pre = await s.post('/api/uploads/presign').send({ purpose: 'payment_proof', recordId: orderId, contentType: 'image/png', size: h.PNG.length });
  assert.equal(pre.status, 200);
  const { upload } = pre.body;
  assert.match(upload.key, new RegExp(`^payments/${orderId}/[0-9a-f-]{36}\\.png$`));

  // Confirming before the upload finishes is refused, and nothing is saved.
  const early = await s.post(`/api/orders/${orderId}/proof`).send({ key: upload.key });
  assert.equal(early.status, 422);

  assert.ok([200, 201, 204].includes(await h.postToS3(upload, h.PNG, 'image/png')));
  const ok = await s.post(`/api/orders/${orderId}/proof`).send({ key: upload.key });
  assert.equal(ok.status, 200);
  const row = await db.one('SELECT payment_proof_key FROM orders WHERE id = ?', [orderId]);
  assert.equal(row.payment_proof_key, upload.key);

  // A key for a different order is refused.
  const other = await placeOrder(s);
  const wrong = await s.post(`/api/orders/${other}/proof`).send({ key: upload.key });
  assert.equal(wrong.status, 400);
});

test('M3: a .exe renamed to .jpg is refused after upload and deleted', async () => {
  const s = await h.login(h.USERS.student(2));
  const orderId = await placeOrder(s);
  const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200, 0x90)]);
  const pre = await s.post('/api/uploads/presign').send({ purpose: 'payment_proof', recordId: orderId, contentType: 'image/jpeg', size: exe.length });
  assert.equal(pre.status, 200);
  await h.postToS3(pre.body.upload, exe, 'image/jpeg');
  const res = await s.post(`/api/orders/${orderId}/proof`).send({ key: pre.body.upload.key });
  assert.equal(res.status, 422);
  assert.equal(res.body.error.code, 'UPLOAD_INVALID');
  const s3 = require('../src/s3');
  assert.equal(await s3.head(pre.body.upload.key), null);
});

test("F1: a student editing the order ID in a proof link gets 403", async () => {
  const other = await h.login(h.USERS.student(3));
  assert.equal((await other.get('/files/proof/1042')).status, 403);
  assert.equal((await other.get('/orders/1042')).status, 403);
  const presign = await other.post('/api/uploads/presign').send({ purpose: 'payment_proof', recordId: 1042, contentType: 'image/png', size: 100 });
  assert.equal(presign.status, 403);
  const owner = await h.login(h.USERS.yinger);
  assert.equal((await owner.get('/files/proof/1042')).status, 302);
  const admin = await h.login(h.USERS.sacc);
  const view = await admin.get('/files/proof/1042');
  assert.equal(view.status, 302);
  assert.match(view.headers.location, /X-Amz-Expires=300/);
});

test('M4: approving an order with no proof is refused; reject needs a reason the student sees', async () => {
  const s = await h.login(h.USERS.student(4));
  const orderId = await placeOrder(s);
  const admin = await h.login(h.USERS.sacc);
  const approve = await admin.post(`/api/orders/${orderId}/approve`).send({});
  assert.equal(approve.status, 409);
  assert.equal(approve.body.error.code, 'NO_PROOF');
  assert.equal((await admin.post('/api/orders/1042/reject').send({ reason: '' })).status, 400);
  assert.equal((await admin.post('/api/orders/1042/reject').send({ reason: 'Reference missing' })).status, 200);
  const owner = await h.login(h.USERS.yinger);
  const page = await owner.get('/orders/1042');
  assert.match(page.text, /Reference missing/);
});

test('M4 and P1-3: approve with a proof, then mark pickup by order reference', async () => {
  const admin = await h.login(h.USERS.sacc);
  assert.equal((await admin.post('/api/orders/1047/approve').send({})).status, 200);
  const pickup = await admin.post('/api/clubs/1/scan').send({ code: 'sc1047' });
  assert.equal(pickup.status, 200);
  assert.equal(pickup.body.type, 'pickup');
  assert.equal(pickup.body.already, false);
  assert.equal((await admin.post('/api/clubs/1/scan').send({ code: 'SC1047' })).body.already, true);
  const notApproved = await admin.post('/api/clubs/1/scan').send({ code: 'SC1051' });
  assert.equal(notApproved.status, 409);
});

test('X1: CSV exports are stored under exports/{clubId}/ and downloaded through a 5-minute link', async () => {
  const admin = await h.login(h.USERS.sacc);
  const attendees = await admin.get('/api/events/1/attendees.csv');
  assert.equal(attendees.status, 302);
  assert.match(attendees.headers.location, /exports\/1\/attendees-resin-coaster-workshop-\d{8}T\d{6}Z\.csv/);
  assert.match(attendees.headers.location, /X-Amz-Expires=300/);
  const orders = await admin.get('/api/merch/1/orders.csv');
  assert.equal(orders.status, 302);
  const csv = await (await fetch(orders.headers.location)).text();
  assert.match(csv, /Order,Name,Email,Size,Quantity,Total \(RM\),Status/);
  assert.match(csv, /SC1047/); // approved above
  assert.doesNotMatch(csv, /,pending,/);
});

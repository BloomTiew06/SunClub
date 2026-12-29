'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const db = require('../src/db');
const s3 = require('../src/s3');
const { pngFor } = require('../src/services/qr');

let app;
before(async () => { app = await h.setup(); });
after(h.teardown);

async function newEvent(capacity, startOffsetHours = 48) {
  const [r] = await db.getPool().query(
    "INSERT INTO events (club_id, title, venue, start_time, capacity, status) VALUES (1, 'Test event', 'Room', UTC_TIMESTAMP() + INTERVAL ? HOUR, ?, 'published')",
    [startOffsetHours, capacity]);
  return r.insertId;
}

test('E3 and E4: registering twice returns the same ticket, and the QR is written to S3', async () => {
  const id = await newEvent(10);
  const s = await h.login(h.USERS.student(1));
  const first = await s.post(`/api/events/${id}/registration`).send({});
  assert.equal(first.status, 201);
  const second = await s.post(`/api/events/${id}/registration`).send({});
  assert.equal(second.status, 200);
  assert.equal(second.body.registration.id, first.body.registration.id);
  assert.equal(second.body.registration.ticketCode, first.body.registration.ticketCode);
  assert.match(first.body.registration.ticketCode, /^[A-Z2-9]{10}$/);

  const regId = first.body.registration.id;
  const row = await db.one('SELECT qr_key FROM registrations WHERE id = ?', [regId]);
  assert.equal(row.qr_key, `tickets/${regId}.png`);
  const meta = await s3.head(row.qr_key);
  assert.equal(meta.contentType, 'image/png');

  const page = await s.get(`/tickets/${regId}`);
  assert.equal(page.status, 200);
  assert.match(page.text, new RegExp(`/files/ticket/${regId}`));
  const file = await s.get(`/files/ticket/${regId}`).buffer(true);
  assert.equal(file.status, 200);
  assert.equal(file.headers['content-type'], 'image/png');
  assert.deepEqual(file.body, await s3.getBytes(row.qr_key)); // served from the S3 copy
});

test('E4: the QR image still shows when it cannot be read from S3', async () => {
  const id = await newEvent(5);
  const s = await h.login(h.USERS.student(9));
  const reg = (await s.post(`/api/events/${id}/registration`).send({})).body.registration;
  await db.query('UPDATE registrations SET qr_key = ? WHERE id = ?', ['tickets/missing-object.png', reg.id]);
  const file = await s.get(`/files/ticket/${reg.id}`).buffer(true);
  assert.equal(file.status, 200);
  assert.equal(file.headers['content-type'], 'image/png');
  assert.deepEqual(file.body, await pngFor(reg.ticketCode)); // drawn from the ticket code instead
});

test('E2: with 1 seat left, 2 simultaneous registrations give exactly 1 ticket', async () => {
  const id = await newEvent(2);
  const early = await h.login(h.USERS.student(2));
  assert.equal((await early.post(`/api/events/${id}/registration`).send({})).status, 201);
  const [a, b] = await Promise.all([h.login(h.USERS.student(3)), h.login(h.USERS.student(4))]);
  const results = await Promise.all([a, b].map((x) => x.post(`/api/events/${id}/registration`).send({})));
  const statuses = results.map((r) => r.status).sort();
  assert.deepEqual(statuses, [201, 409]);
  const loser = results.find((r) => r.status === 409);
  assert.equal(loser.body.error.code, 'EVENT_FULL');
  assert.equal(loser.body.error.message, 'This event is full.');
});

test('E2 under load: 25 simultaneous registrations for 10 seats give exactly 10 tickets', async () => {
  const id = await newEvent(10);
  const agents = [];
  for (let n = 5; n < 30; n++) agents.push(await h.login(h.USERS.student(n)));
  const results = await Promise.all(agents.map((x) => x.post(`/api/events/${id}/registration`).send({})));
  assert.equal(results.filter((r) => r.status === 201).length, 10);
  assert.equal(results.filter((r) => r.status === 409).length, 15);
  assert.ok(results.every((r) => r.status === 201 || r.body.error.code === 'EVENT_FULL'));
  const [{ n }] = await db.query("SELECT COUNT(*) AS n FROM registrations WHERE event_id = ? AND status = 'registered'", [id]);
  assert.equal(n, 10);
});

test('E5: cancelling frees the seat, and re-registering issues a new ticket code', async () => {
  const id = await newEvent(1);
  const a = await h.login(h.USERS.student(1));
  const b = await h.login(h.USERS.student(2));
  const first = await a.post(`/api/events/${id}/registration`).send({});
  assert.equal(first.status, 201);
  assert.equal((await b.post(`/api/events/${id}/registration`).send({})).status, 409);
  assert.equal((await a.delete(`/api/events/${id}/registration`).send({})).status, 200);
  assert.equal((await b.post(`/api/events/${id}/registration`).send({})).status, 201);
  assert.equal((await b.delete(`/api/events/${id}/registration`).send({})).status, 200);
  const again = await a.post(`/api/events/${id}/registration`).send({});
  assert.equal(again.status, 201);
  assert.equal(again.body.registration.id, first.body.registration.id);
  assert.notEqual(again.body.registration.ticketCode, first.body.registration.ticketCode);
});

test('registration closes at the start time and when the event is cancelled', async () => {
  const past = await newEvent(10, -1);
  const s = await h.login(h.USERS.student(6));
  const res = await s.post(`/api/events/${past}/registration`).send({});
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'REGISTRATION_CLOSED');
  const id = await newEvent(10);
  await db.query("UPDATE events SET status = 'cancelled' WHERE id = ?", [id]);
  assert.equal((await s.post(`/api/events/${id}/registration`).send({})).body.error.code, 'REGISTRATION_CLOSED');
});

test("F1: a student cannot open another student's ticket or its QR", async () => {
  const other = await h.login(h.USERS.aisyah);
  const mine = await db.one("SELECT id FROM registrations WHERE user_id = 5 AND event_id = 1");
  assert.equal((await other.get(`/tickets/${mine.id}`)).status, 403);
  assert.equal((await other.get(`/files/ticket/${mine.id}`)).status, 403);
});

test('P1-1: committee check-in by ticket code, once', async () => {
  const reg = await db.one('SELECT ticket_code FROM registrations WHERE user_id = 5 AND event_id = 1');
  const admin = await h.login(h.USERS.sacc);
  const spaced = `${reg.ticket_code.slice(0, 5)} ${reg.ticket_code.slice(5)}`.toLowerCase();
  const first = await admin.post('/api/clubs/1/scan').send({ code: spaced, eventId: 1 });
  assert.equal(first.status, 200);
  assert.equal(first.body.already, false);
  assert.equal(first.body.name, 'John Tan');
  const second = await admin.post('/api/clubs/1/scan').send({ code: reg.ticket_code, eventId: 1 });
  assert.equal(second.body.already, true);
  const wrongEvent = await admin.post('/api/clubs/1/scan').send({ code: reg.ticket_code, eventId: 5 });
  assert.equal(wrongEvent.status, 409);
});

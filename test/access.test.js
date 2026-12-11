'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let app;
before(async () => { app = await h.setup(); });
after(h.teardown);

test('A3: a student gets 403 on club-admin pages and APIs', async () => {
  const s = await h.login(h.USERS.yinger);
  assert.equal((await s.get('/manage/1')).status, 403);
  assert.equal((await s.get('/manage/1/orders')).status, 403);
  const api = await s.post('/api/clubs/1/events').send({ title: 'x', venue: 'y', startTime: '2030-01-01T10:00', capacity: 5 });
  assert.equal(api.status, 403);
  assert.equal(api.body.error.code, 'FORBIDDEN');
  assert.equal((await s.post('/api/orders/1042/approve').send({})).status, 403);
  assert.equal((await s.get('/api/events/1/attendees.csv')).status, 403);
});

test('A3: a student gets 403 on platform-admin routes', async () => {
  const s = await h.login(h.USERS.yinger);
  assert.equal((await s.get('/admin')).status, 403);
  assert.equal((await s.get('/health/deep')).status, 403);
  assert.equal((await s.post('/api/admin/clubs').send({ name: 'Hacked' })).status, 403);
});

test("A3: a club admin gets 403 on another club's records", async () => {
  const aws = await h.login(h.USERS.aws); // admin of club 2 only
  assert.equal((await aws.get('/manage/1')).status, 403);
  assert.equal((await aws.patch('/api/events/1').send({ status: 'cancelled' })).status, 403);
  assert.equal((await aws.post('/api/orders/1042/approve').send({})).status, 403);
  assert.equal((await aws.post('/api/clubs/1/scan').send({ code: 'SC1042' })).status, 403);
  assert.equal((await aws.get('/manage/1')).status, 403);
  assert.equal((await aws.get('/manage/2')).status, 200);
});

test('CSRF: state-changing APIs accept only application/json', async () => {
  const s = await h.login(h.USERS.yinger);
  const res = await s.post('/api/events/1/registration').type('form').send('x=1');
  assert.equal(res.status, 415);
});

test('E1: draft events are hidden from students but visible to their committee', async () => {
  const s = await h.login(h.USERS.yinger);
  assert.equal((await s.get('/events/5')).status, 404);
  const home = await s.get('/?tab=all');
  assert.doesNotMatch(home.text, /Lino Print Night/);
  const admin = await h.login(h.USERS.sacc);
  assert.equal((await admin.get('/events/5')).status, 200);
});

test('E1: create a draft, then publish it', async () => {
  const admin = await h.login(h.USERS.sacc);
  const created = await admin.post('/api/clubs/1/events').send({
    title: 'Zine Making', description: 'Cut, paste, photocopy.', venue: 'Art Room', startTime: '2031-03-01T14:00', capacity: 12,
  });
  assert.equal(created.status, 201);
  const id = created.body.event.id;
  const anon = h.request(app);
  assert.equal((await anon.get(`/events/${id}`)).status, 404);
  const pub = await admin.patch(`/api/events/${id}`).send({ status: 'published' });
  assert.equal(pub.status, 200);
  assert.equal((await anon.get(`/events/${id}`)).status, 200);
});

test('H1: /health is 200 without the database; /health/deep reports both dependencies', async () => {
  const res = await h.request(app).get('/health');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { status: 'ok' });
  const admin = await h.login(h.USERS.admin);
  const deep = await admin.get('/health/deep');
  assert.equal(deep.status, 200);
  assert.equal(deep.body.checks.database.ok, true);
  assert.equal(deep.body.checks.storage.ok, true);
  assert.equal(typeof deep.body.checks.database.ms, 'number');
});

test('unknown IDs give 404 with the standard error shape', async () => {
  const res = await h.request(app).post('/api/events/99999/registration').set('Cookie', '').send({});
  assert.equal(res.status, 401);
  const s = await h.login(h.USERS.yinger);
  const nf = await s.post('/api/events/99999/registration').send({});
  assert.equal(nf.status, 404);
  assert.equal(nf.body.error.code, 'NOT_FOUND');
  assert.match(nf.body.error.requestId, /^r-[0-9a-f]{6}$/);
});

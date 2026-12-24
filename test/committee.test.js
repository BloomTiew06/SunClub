'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let app;
before(async () => { app = await h.setup(); });
after(h.teardown);

test('a club account lands on its dashboard and is greeted as the club', async () => {
  const club = h.request.agent(app);
  const res = await club.post('/api/auth/login').send({ email: h.USERS.artclub, password: 'sunclub123', next: '/' });
  assert.equal(res.status, 200);
  assert.equal(res.body.redirect, '/manage/1');
  assert.equal((await club.get('/')).headers.location, '/manage/1');
  const page = await club.get('/manage/1');
  assert.match(page.text, /Welcome, Sunway Art &amp; Craft Club/);

  // A personal account goes where it was going.
  const student = await h.request.agent(app).post('/api/auth/login')
    .send({ email: h.USERS.john, password: 'sunclub123', next: '/events/1' });
  assert.equal(student.body.redirect, '/events/1');
});

test('the club account appoints a personal account, which can then manage the club', async () => {
  const club = await h.login(h.USERS.artclub);
  const add = await club.post('/api/clubs/1/committee').send({ email: h.USERS.aisyah });
  assert.equal(add.status, 201);
  const again = await club.post('/api/clubs/1/committee').send({ email: h.USERS.aisyah });
  assert.equal(again.status, 409);

  const aisyah = await h.login(h.USERS.aisyah);
  assert.equal((await aisyah.get('/manage/1')).status, 200);
  assert.equal((await aisyah.get('/manage/1/committee')).status, 200);
  assert.equal((await aisyah.get('/')).status, 200); // still sees the student pages
});

test('only the club account appoints or removes; members may step down', async () => {
  const hannah = await h.login(h.USERS.sacc); // personal committee member of club 1
  const add = await hannah.post('/api/clubs/1/committee').send({ email: h.USERS.student(1) });
  assert.equal(add.status, 403);
  assert.equal((await hannah.delete('/api/clubs/1/committee/6').send({})).status, 403); // aisyah

  const aisyah = await h.login(h.USERS.aisyah);
  const down = await aisyah.delete('/api/clubs/1/committee/6').send({});
  assert.equal(down.status, 200);
  assert.equal((await aisyah.get('/manage/1')).status, 403);
});

test("the club account can't be removed, and club accounts can't join other committees", async () => {
  const club = await h.login(h.USERS.artclub);
  const res = await club.delete('/api/clubs/1/committee/41').send({});
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'CLUB_ACCOUNT');

  const admin = await h.login(h.USERS.admin);
  assert.equal((await admin.delete('/api/admin/clubs/1/admins/41').send({})).status, 400);
  const other = await admin.post('/api/admin/clubs/2/admins').send({ email: h.USERS.artclub });
  assert.equal(other.body.error.code, 'CLUB_ACCOUNT');
});

test("a student can't see or change a club's committee", async () => {
  const s = await h.login(h.USERS.john);
  assert.equal((await s.get('/manage/1/committee')).status, 403);
  assert.equal((await s.post('/api/clubs/1/committee').send({ email: h.USERS.john })).status, 403);
});

test('the platform admin turns a signed-up club email into the club account', async () => {
  const signup = await h.request.agent(app).post('/api/auth/signup')
    .send({ name: 'GDGoC', email: 'gdgoc.club@sunclub.test', password: 'sunclub123' });
  assert.equal(signup.status, 201);
  const admin = await h.login(h.USERS.admin);
  assert.equal((await admin.post('/api/admin/clubs/3/account').send({ email: 'gdgoc.club@sunclub.test' })).status, 201);
  assert.equal((await admin.post('/api/admin/clubs/1/account').send({ email: h.USERS.john })).status, 409);

  const res = await h.request.agent(app).post('/api/auth/login').send({ email: 'gdgoc.club@sunclub.test', password: 'sunclub123' });
  assert.equal(res.body.user.role, 'club');
  assert.equal(res.body.user.name, 'GDGoC Sunway University');
  assert.equal(res.body.redirect, '/manage/3');
});

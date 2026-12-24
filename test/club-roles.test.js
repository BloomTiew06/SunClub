'use strict';
// Club accounts work only as the club; appointed admins keep their student view.
// A club can have several admins, and a student can be an admin of several clubs.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let app;
before(async () => { app = await h.setup(); });
after(h.teardown);

test('a club account is sent from the student pages to its dashboard', async () => {
  const club = await h.login(h.USERS.artclub);
  for (const path of ['/', '/me/tickets', '/me/orders', '/manage']) {
    const res = await club.get(path);
    assert.equal(res.status, 302, path);
    assert.equal(res.headers.location, '/manage/1', path);
  }
  const dash = await club.get('/manage/1');
  assert.match(dash.text, /Welcome, Sunway Art &amp; Craft Club/);
  assert.match(dash.text, /Club account/);
  assert.doesNotMatch(dash.text, /Student view/);

  // Public pages stay open as a preview, without the student actions.
  const event = await club.get('/events/1');
  assert.equal(event.status, 200);
  assert.match(event.text, /Manage this event/);
  assert.doesNotMatch(event.text, />Register</);
});

test('a club account cannot register, order or join clubs', async () => {
  const club = await h.login(h.USERS.artclub);
  const reg = await club.post('/api/events/2/registration').send({});
  assert.equal(reg.status, 403);
  assert.equal(reg.body.error.code, 'CLUB_ACCOUNT');
  const order = await club.post('/api/merch/2/orders').send({ size: 'M', quantity: 1 });
  assert.equal(order.body.error.code, 'CLUB_ACCOUNT');
  const join = await club.post('/api/clubs/2/membership').send({});
  assert.equal(join.body.error.code, 'CLUB_ACCOUNT');
});

test('only the club account edits the club profile', async () => {
  const club = await h.login(h.USERS.artclub);
  assert.equal((await club.get('/manage/1/profile')).status, 200);
  assert.match((await club.get('/manage/1')).text, /Club profile/);
  const save = await club.patch('/api/clubs/1').send({ description: 'Updated by the club account.', paymentInfo: 'DuitNow 011-111 1111' });
  assert.equal(save.status, 200);

  const hannah = await h.login(h.USERS.sacc); // appointed admin of club 1
  assert.equal((await hannah.get('/manage/1')).status, 200);
  assert.doesNotMatch((await hannah.get('/manage/1')).text, /Club profile/);
  assert.equal((await hannah.get('/manage/1/profile')).status, 403);
  assert.equal((await hannah.patch('/api/clubs/1').send({ description: 'Not allowed.' })).status, 403);
});

test('a club has several admins, and one student can be an admin of several clubs', async () => {
  const club = await h.login(h.USERS.artclub);
  assert.equal((await club.post('/api/clubs/1/committee').send({ email: h.USERS.john })).status, 201);
  assert.equal((await club.post('/api/clubs/1/committee').send({ email: h.USERS.aisyah })).status, 201);
  const admins = await club.get('/manage/1/committee');
  for (const name of ['Hannah Lee', 'John Tan', 'Nur Aisyah Binti Rahman']) assert.match(admins.text, new RegExp(name));

  const platform = await h.login(h.USERS.admin);
  assert.equal((await platform.post('/api/admin/clubs/2/admins').send({ email: h.USERS.john })).status, 201);

  const john = await h.login(h.USERS.john);
  const choose = await john.get('/manage');
  assert.equal(choose.status, 200);
  assert.match(choose.text, /Your clubs/);
  assert.match(choose.text, /Sunway Art &amp; Craft Club/);
  assert.match(choose.text, /AWS Student Builder Group/);
  assert.equal((await john.get('/manage/1')).status, 200);
  assert.equal((await john.get('/manage/2')).status, 200);
  assert.equal((await john.get('/manage/3')).status, 403);
  assert.equal((await john.get('/')).status, 200); // keeps the student view
  const reg = await john.post('/api/events/2/registration').send({});
  assert.equal(reg.status, 201); // and still registers as a student

  // Stepping down from one club leaves the other.
  assert.equal((await john.delete('/api/clubs/1/committee/5').send({})).status, 200);
  assert.equal((await john.get('/manage')).headers.location, '/manage/2');
});

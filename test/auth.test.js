'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let app;
before(async () => { app = await h.setup(); });
after(h.teardown);

test('A1: sign up stores a lowercased, unique email and sets the login cookie', async () => {
  const res = await h.request(app).post('/api/auth/signup').send({ name: 'New Student', email: '  New.Student@Example.com ', password: 'longenough' });
  assert.equal(res.status, 201);
  assert.equal(res.body.user.email, 'new.student@example.com');
  const cookie = res.headers['set-cookie'].join(';');
  assert.match(cookie, /sunclub_token=/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Max-Age=86400/);

  const dup = await h.request(app).post('/api/auth/signup').send({ name: 'Again', email: 'NEW.STUDENT@example.com', password: 'longenough' });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error.code, 'EMAIL_TAKEN');
});

test('A1: passwords under 8 characters are refused', async () => {
  const res = await h.request(app).post('/api/auth/signup').send({ name: 'Short', email: 'short@example.com', password: '1234567' });
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'VALIDATION_FAILED');
  assert.match(res.body.error.message, /^Password: /);
});

test('A1: a wrong password and an unknown email give the same message', async () => {
  const a = await h.request(app).post('/api/auth/login').send({ email: h.USERS.yinger, password: 'wrong-password' });
  const b = await h.request(app).post('/api/auth/login').send({ email: 'nobody@example.com', password: 'wrong-password' });
  assert.equal(a.status, 401);
  assert.equal(a.body.error.message, 'Email or password is incorrect');
  assert.deepEqual(a.body.error.message, b.body.error.message);
});

test('A2: a login cookie from one instance works on another (shared secret, no server-side session)', async () => {
  const res = await h.request(app).post('/api/auth/login').send({ email: h.USERS.yinger, password: 'sunclub123' });
  const cookie = res.headers['set-cookie'][0].split(';')[0];
  const otherInstance = require('../src/app').createApp();
  const page = await h.request(otherInstance).get('/me/tickets').set('Cookie', cookie);
  assert.equal(page.status, 200);
  assert.match(page.text, /Your tickets/);
});

test('17: an expired or missing login redirects to /login and back to the same page', async () => {
  const res = await h.request(app).get('/me/orders?x=1');
  assert.equal(res.status, 302);
  assert.equal(res.headers.location, '/login?next=%2Fme%2Forders%3Fx%3D1');
  const tampered = await h.request(app).get('/me/orders').set('Cookie', 'sunclub_token=not.a.jwt');
  assert.equal(tampered.status, 302);
  assert.match(tampered.headers.location, /expired=1/);
});

test('logout clears the cookie', async () => {
  const agent = await h.login(h.USERS.yinger);
  const res = await agent.post('/api/auth/logout').send({});
  assert.equal(res.status, 200);
  assert.match(res.headers['set-cookie'][0], /sunclub_token=;/);
});

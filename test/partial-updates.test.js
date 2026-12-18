'use strict';
// Saving one field (publishing, adding a poster or photo) must leave every other field as it was.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const db = require('../src/db');

before(async () => { await h.setup(); });
after(h.teardown);

test('E1: publishing an event keeps its description', async () => {
  const club = await h.login(h.USERS.sacc);
  const created = await club.post('/api/clubs/1/events').send({
    title: 'Lino printing night', description: 'Bring an old T-shirt.', venue: 'Art Room', startTime: '2030-05-01T19:00', capacity: 20,
  });
  assert.equal(created.status, 201);
  const id = created.body.event.id;
  assert.equal((await club.patch(`/api/events/${id}`).send({ status: 'published' })).status, 200);
  const row = await db.one('SELECT description, status FROM events WHERE id = ?', [id]);
  assert.equal(row.status, 'published');
  assert.equal(row.description, 'Bring an old T-shirt.');
});

test('M1: saving one merch field keeps the sizes', async () => {
  const club = await h.login(h.USERS.sacc);
  const created = await club.post('/api/clubs/1/merch').send({ name: 'Tote', price: 25, sizes: 's, m', openUntil: '2030-05-01T23:00' });
  assert.equal(created.status, 201);
  const id = created.body.item.id;
  assert.equal((await club.patch(`/api/merch/${id}`).send({ name: 'Canvas tote' })).status, 200);
  const row = await db.one('SELECT name, sizes FROM merch_items WHERE id = ?', [id]);
  assert.equal(row.name, 'Canvas tote');
  assert.equal(row.sizes, 'S,M');

  // Sending an empty sizes field on purpose still clears them.
  assert.equal((await club.patch(`/api/merch/${id}`).send({ sizes: '' })).status, 200);
  assert.equal((await db.one('SELECT sizes FROM merch_items WHERE id = ?', [id])).sizes, null);
});

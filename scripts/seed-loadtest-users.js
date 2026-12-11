'use strict';
// For JH's load test: 300 test students and an 80-seat test event.
// Usage: LOADTEST_PASSWORD=... npm run seed:loadtest   (prints the event ID)
// Running it again keeps the users and empties the test event's registrations.
const bcrypt = require('bcryptjs');
const config = require('../src/config');
const db = require('../src/db');
const { migrate } = require('../src/migrate');

const COUNT = Number(process.env.LOADTEST_USERS || 300);
const CAPACITY = Number(process.env.LOADTEST_CAPACITY || 80);
const PASSWORD = process.env.LOADTEST_PASSWORD || 'loadtest123';
const TITLE = 'Load test event';

async function main() {
  await config.load();
  await migrate();
  // One hash reused for every test user: creating them is quick, logging in still costs a full bcrypt check.
  const hash = await bcrypt.hash(PASSWORD, 10);
  const rows = [];
  for (let i = 1; i <= COUNT; i++) rows.push([`Load Test ${i}`, `loadtest${i}@student.sunclub.test`, hash]);
  for (let i = 0; i < rows.length; i += 100) {
    await db.query('INSERT IGNORE INTO users (name, email, password_hash) VALUES ?', [rows.slice(i, i + 100)]);
  }
  const club = await db.one('SELECT id FROM clubs ORDER BY id LIMIT 1');
  if (!club) throw new Error('No clubs yet. Run npm run seed first.');
  let event = await db.one('SELECT id FROM events WHERE title = ? AND club_id = ?', [TITLE, club.id]);
  if (event) {
    await db.query('DELETE FROM registrations WHERE event_id = ?', [event.id]);
    await db.query("UPDATE events SET capacity = ?, status = 'published', start_time = UTC_TIMESTAMP() + INTERVAL 7 DAY WHERE id = ?", [CAPACITY, event.id]);
  } else {
    const [r] = await db.getPool().query(
      "INSERT INTO events (club_id, title, description, venue, start_time, capacity, status) VALUES (?, ?, 'Created by seed-loadtest-users.js', 'Load test hall', UTC_TIMESTAMP() + INTERVAL 7 DAY, ?, 'published')",
      [club.id, TITLE, CAPACITY]);
    event = { id: r.insertId };
  }
  console.log(`${COUNT} test students ready (loadtest1..${COUNT}@student.sunclub.test, password from LOADTEST_PASSWORD).`);
  console.log(`Test event ID: ${event.id} (${CAPACITY} seats, registrations cleared).`);
  await db.close();
}

main().catch(async (err) => { console.error(err.message); await db.close(); process.exit(1); });

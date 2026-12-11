'use strict';
const db = require('../db');
const { AppError } = require('../lib/errors');
const { newTicketCode } = require('../lib/codes');
const { ensureQr } = require('./qr');

// Design document 8.1: lock the event row, count, then insert only if there is room.
// The lock makes a second transaction wait until the first commits, so the count it
// reads is always current, whichever instance serves it.
async function register(eventId, userId) {
  const reg = await db.transaction(async (conn) => {
    const [[event]] = await conn.query(
      'SELECT capacity, status, start_time FROM events WHERE id = ? FOR UPDATE', [eventId]);
    if (!event || event.status === 'draft') throw new AppError(404, 'NOT_FOUND', "This event doesn't exist or was removed.");
    if (event.status === 'cancelled' || event.start_time <= new Date()) {
      throw new AppError(409, 'REGISTRATION_CLOSED', 'Registration has closed.');
    }

    const [[mine]] = await conn.query(
      'SELECT id, status, ticket_code FROM registrations WHERE event_id = ? AND user_id = ?', [eventId, userId]);
    if (mine && mine.status === 'registered') return { id: mine.id, ticket_code: mine.ticket_code, existing: true }; // E3

    const [[{ taken }]] = await conn.query(
      "SELECT COUNT(*) AS taken FROM registrations WHERE event_id = ? AND status = 'registered'", [eventId]);
    if (taken >= event.capacity) throw new AppError(409, 'EVENT_FULL', 'This event is full.');

    const code = newTicketCode();
    if (mine) { // re-register after cancelling: new code, so the old QR stops working
      await conn.query(
        "UPDATE registrations SET status = 'registered', ticket_code = ?, qr_key = NULL, checked_in_at = NULL WHERE id = ?",
        [code, mine.id]);
      return { id: mine.id, ticket_code: code, existing: false };
    }
    const [res] = await conn.query(
      'INSERT INTO registrations (event_id, user_id, ticket_code) VALUES (?, ?, ?)', [eventId, userId, code]);
    return { id: res.insertId, ticket_code: code, existing: false };
  });
  // After commit: a slow S3 call never holds the event lock, and a failed write never loses a seat.
  if (!reg.existing) await ensureQr(reg);
  return reg;
}

async function cancel(eventId, userId) {
  const reg = await db.one(
    `SELECT r.id, r.status, e.start_time FROM registrations r JOIN events e ON e.id = r.event_id
     WHERE r.event_id = ? AND r.user_id = ?`, [eventId, userId]);
  if (!reg || reg.status !== 'registered') throw new AppError(404, 'NOT_FOUND', "You don't have a ticket for this event.");
  if (reg.start_time <= new Date()) throw new AppError(409, 'REGISTRATION_CLOSED', 'This event has started, so the ticket can no longer be cancelled.');
  await db.query("UPDATE registrations SET status = 'cancelled' WHERE id = ? AND status = 'registered'", [reg.id]);
  return { id: reg.id };
}

module.exports = { register, cancel };

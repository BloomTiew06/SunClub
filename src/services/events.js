'use strict';
const db = require('../db');
const { notFound } = require('../lib/errors');
const { assertClubAdmin, isClubAdmin } = require('../middleware/auth');

const EVENT_COLS = `e.id, e.club_id, e.title, e.description, e.venue, e.start_time, e.capacity, e.status, e.poster_key, e.created_at,
  c.name AS club_name,
  (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.status = 'registered') AS taken`;

async function listUpcoming({ from = new Date(), to = null, userId = null, mineOnly = false, clubId = null, limit = 50 } = {}) {
  const where = ["e.status = 'published'", 'e.start_time > ?'];
  const params = [from];
  if (to) { where.push('e.start_time < ?'); params.push(to); }
  if (clubId) { where.push('e.club_id = ?'); params.push(clubId); }
  if (mineOnly && userId) { where.push('e.club_id IN (SELECT club_id FROM memberships WHERE user_id = ?)'); params.push(userId); }
  params.push(limit);
  return db.query(`SELECT ${EVENT_COLS} FROM events e JOIN clubs c ON c.id = e.club_id
    WHERE ${where.join(' AND ')} ORDER BY e.start_time LIMIT ?`, params);
}

async function findById(id) {
  return db.one(`SELECT ${EVENT_COLS} FROM events e JOIN clubs c ON c.id = e.club_id WHERE e.id = ?`, [id]);
}

// Students see published and cancelled events; drafts are visible only to that club's admins.
async function findVisible(id, user) {
  const event = await findById(id);
  if (!event) throw notFound("This event doesn't exist or was removed.");
  const canManage = user ? await isClubAdmin(user.id, event.club_id) : false;
  if (event.status === 'draft' && !canManage) throw notFound("This event doesn't exist or was removed.");
  return { event, canManage };
}

async function findForAdmin(id, user) {
  const event = await findById(id);
  if (!event) throw notFound("This event doesn't exist or was removed.");
  await assertClubAdmin(user, event.club_id);
  return event;
}

module.exports = { listUpcoming, findById, findVisible, findForAdmin };

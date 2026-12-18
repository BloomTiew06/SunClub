'use strict';
const express = require('express');
const db = require('../db');
const time = require('../lib/time');
const { z, parse, idParam } = require('../lib/validate');
const { AppError, notFound } = require('../lib/errors');
const { requireAuth, assertClubAdmin } = require('../middleware/auth');
const events = require('../services/events');
const files = require('../services/files');

const router = express.Router();

// Home: upcoming published events (E1). Tabs: this week, my clubs, all upcoming.
router.get('/', async (req, res) => {
  const tab = ['week', 'mine', 'all'].includes(req.query.tab) ? req.query.tab : 'week';
  let list;
  if (tab === 'week') {
    const [, end] = time.thisWeek();
    list = await events.listUpcoming({ to: end });
  } else if (tab === 'mine') {
    list = req.user ? await events.listUpcoming({ userId: req.user.id, mineOnly: true }) : [];
  } else {
    list = await events.listUpcoming();
  }
  const merch = await db.query(
    `SELECT m.id, m.name, m.price, m.open_until, c.name AS club_name FROM merch_items m JOIN clubs c ON c.id = m.club_id
     WHERE m.open_until > UTC_TIMESTAMP() ORDER BY m.open_until LIMIT 2`);
  res.render('pages/home', { title: 'SunClub', tab, list, merch });
});

router.get('/events/:id', async (req, res) => {
  const { event, canManage } = await events.findVisible(idParam(req), req.user);
  const mine = req.user
    ? await db.one("SELECT id FROM registrations WHERE event_id = ? AND user_id = ? AND status = 'registered'", [event.id, req.user.id])
    : null;
  res.render('pages/event', { title: event.title, event, mine, canManage, started: event.start_time <= new Date() });
});

// No defaults here: the PATCH route uses eventBody.partial(), and a default would overwrite
// fields the request did not send (publishing or adding a poster would wipe the description).
const eventBody = z.object({
  title: z.string().trim().min(1, 'enter a title').max(150),
  description: z.string().trim().max(5000).optional(),
  venue: z.string().trim().min(1, 'enter a venue').max(150),
  startTime: z.string().transform((s, ctx) => {
    const d = time.fromLocalInput(s);
    if (!d) ctx.addIssue({ code: 'custom', message: 'enter a date and time' });
    return d;
  }),
  capacity: z.coerce.number().int().min(1, 'must be at least 1').max(2000, 'must be 2000 or fewer'),
});

// E1: create as a draft. Students cannot see it until it is published.
router.post('/api/clubs/:id/events', requireAuth, async (req, res) => {
  const clubId = idParam(req);
  await assertClubAdmin(req.user, clubId);
  const body = parse(eventBody, req.body);
  const r = await db.execute(
    'INSERT INTO events (club_id, title, description, venue, start_time, capacity) VALUES (?, ?, ?, ?, ?, ?)',
    [clubId, body.title, body.description ?? '', body.venue, body.startTime, body.capacity]);
  res.status(201).json({ event: { id: r.insertId, status: 'draft' } });
});

// Edit, publish or cancel; also saves a confirmed poster upload.
router.patch('/api/events/:id', requireAuth, async (req, res) => {
  const event = await events.findForAdmin(idParam(req), req.user);
  const body = parse(eventBody.partial().extend({
    status: z.enum(['draft', 'published', 'cancelled']).optional(),
    posterKey: z.string().max(255).optional(),
  }), req.body);

  if (body.capacity !== undefined && body.capacity < event.taken) {
    throw new AppError(409, 'CAPACITY_TOO_LOW', `${event.taken} students are already registered, so capacity cannot be lower than that.`);
  }
  if (body.status === 'published' && event.status === 'cancelled') {
    throw new AppError(409, 'EVENT_CANCELLED', 'A cancelled event cannot be published again. Create a new event instead.');
  }
  if (body.status === 'draft' && event.status !== 'draft' && event.taken > 0) {
    throw new AppError(409, 'HAS_REGISTRATIONS', 'Students have registered, so this event cannot go back to draft. Cancel it instead.');
  }
  if (body.posterKey !== undefined) await files.confirmUpload('event_poster', event.id, body.posterKey);

  const cols = { title: 'title', description: 'description', venue: 'venue', startTime: 'start_time', capacity: 'capacity', status: 'status', posterKey: 'poster_key' };
  const sets = [];
  const params = [];
  for (const [k, col] of Object.entries(cols)) {
    if (body[k] !== undefined) { sets.push(`${col} = ?`); params.push(body[k]); }
  }
  if (!sets.length) throw new AppError(400, 'VALIDATION_FAILED', 'Nothing to change.');
  params.push(event.id);
  await db.query(`UPDATE events SET ${sets.join(', ')} WHERE id = ?`, params);
  const updated = await events.findById(event.id);
  res.json({ event: { id: updated.id, status: updated.status, posterKey: updated.poster_key } });
});

// Club admin pages for events.
router.get('/manage/:clubId/events/new', requireAuth, async (req, res) => {
  const clubId = idParam(req, 'clubId');
  await assertClubAdmin(req.user, clubId);
  const club = await db.one('SELECT id, name FROM clubs WHERE id = ?', [clubId]);
  if (!club) throw notFound();
  res.render('manage/event-form', { title: 'New event', club, event: null, attendees: [], active: 'events' });
});

router.get('/manage/events/:id', requireAuth, async (req, res) => {
  const event = await events.findForAdmin(idParam(req), req.user);
  const club = await db.one('SELECT id, name FROM clubs WHERE id = ?', [event.club_id]);
  const attendees = await db.query(
    `SELECT r.id, r.ticket_code, r.created_at, r.checked_in_at, u.name, u.email FROM registrations r JOIN users u ON u.id = r.user_id
     WHERE r.event_id = ? AND r.status = 'registered' ORDER BY r.created_at`, [event.id]);
  res.render('manage/event-form', { title: event.title, club, event, attendees, active: 'events' });
});

module.exports = router;

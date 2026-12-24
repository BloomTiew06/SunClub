'use strict';
const express = require('express');
const db = require('../db');
const { idParam } = require('../lib/validate');
const { notFound, forbidden } = require('../lib/errors');
const { requireAuth, isClubAdmin, assertPersonalAccount } = require('../middleware/auth');
const registration = require('../services/registration');

const router = express.Router();

// E2, E3, E4: register inside the locked transaction; registering twice returns the same ticket.
router.post('/api/events/:id/registration', requireAuth, async (req, res) => {
  assertPersonalAccount(req.user, 'register for events');
  const reg = await registration.register(idParam(req), req.user.id);
  res.status(reg.existing ? 200 : 201).json({
    registration: { id: reg.id, ticketCode: reg.ticket_code, url: `/tickets/${reg.id}`, existing: reg.existing },
  });
});

// E5: cancel before the start time; the seat becomes available again.
router.delete('/api/events/:id/registration', requireAuth, async (req, res) => {
  await registration.cancel(idParam(req), req.user.id);
  res.json({ ok: true });
});

router.get('/me/tickets', requireAuth, async (req, res) => {
  const rows = await db.query(
    `SELECT r.id, r.ticket_code, r.status, r.checked_in_at, e.id AS event_id, e.title, e.venue, e.start_time, e.status AS event_status,
            c.name AS club_name
     FROM registrations r JOIN events e ON e.id = r.event_id JOIN clubs c ON c.id = e.club_id
     WHERE r.user_id = ? AND r.status = 'registered' ORDER BY e.start_time DESC`, [req.user.id]);
  const now = new Date();
  res.render('pages/tickets', {
    title: 'Your tickets',
    upcoming: rows.filter((r) => r.start_time > now).reverse(),
    past: rows.filter((r) => r.start_time <= now),
  });
});

router.get('/tickets/:id', requireAuth, async (req, res) => {
  const ticket = await db.one(
    `SELECT r.id, r.user_id, r.ticket_code, r.status, r.checked_in_at, r.qr_key, e.id AS event_id, e.club_id, e.title, e.venue,
            e.start_time, e.status AS event_status, c.name AS club_name, u.name AS holder
     FROM registrations r JOIN events e ON e.id = r.event_id JOIN clubs c ON c.id = e.club_id JOIN users u ON u.id = r.user_id
     WHERE r.id = ?`, [idParam(req)]);
  if (!ticket) throw notFound('Ticket not found.');
  const isOwner = ticket.user_id === req.user.id;
  if (!isOwner && !(await isClubAdmin(req.user.id, ticket.club_id))) throw forbidden('You cannot view this ticket.');
  res.render('pages/ticket', { title: 'Your ticket', ticket, isOwner, started: ticket.start_time <= new Date() });
});

module.exports = router;

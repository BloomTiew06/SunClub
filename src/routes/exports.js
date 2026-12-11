'use strict';
// X1: CSV exports, stored under exports/{clubId}/ and downloaded through a 5-minute link.
const express = require('express');
const db = require('../db');
const { idParam } = require('../lib/validate');
const { notFound } = require('../lib/errors');
const { requireAuth, assertClubAdmin } = require('../middleware/auth');
const { orderRef } = require('../lib/codes');
const { exportCsv } = require('../services/csv');
const time = require('../lib/time');

const router = express.Router();
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'export';
const local = (d) => (d ? `${time.dateYear(d)} ${time.time(d)}` : '');

router.get('/api/events/:id/attendees.csv', requireAuth, async (req, res) => {
  const event = await db.one('SELECT id, club_id, title FROM events WHERE id = ?', [idParam(req)]);
  if (!event) throw notFound();
  await assertClubAdmin(req.user, event.club_id);
  const rows = await db.query(
    `SELECT u.name, u.email, r.ticket_code, r.created_at, r.checked_in_at FROM registrations r JOIN users u ON u.id = r.user_id
     WHERE r.event_id = ? AND r.status = 'registered' ORDER BY u.name`, [event.id]);
  const url = await exportCsv(event.club_id, `attendees-${slug(event.title)}`,
    ['Name', 'Email', 'Ticket code', 'Registered at (MYT)', 'Checked in at (MYT)'],
    rows.map((r) => [r.name, r.email, r.ticket_code, local(r.created_at), local(r.checked_in_at)]));
  res.redirect(302, url);
});

// Approved orders by default (what goes to the supplier); ?status=all for every order.
router.get('/api/merch/:id/orders.csv', requireAuth, async (req, res) => {
  const item = await db.one('SELECT id, club_id, name FROM merch_items WHERE id = ?', [idParam(req)]);
  if (!item) throw notFound();
  await assertClubAdmin(req.user, item.club_id);
  const all = req.query.status === 'all';
  const rows = await db.query(
    `SELECT o.id, u.name, u.email, o.size, o.quantity, o.total, o.status, o.collected_at, o.created_at
     FROM orders o JOIN users u ON u.id = o.user_id WHERE o.item_id = ? ${all ? '' : "AND o.status = 'approved'"} ORDER BY o.id`, [item.id]);
  const url = await exportCsv(item.club_id, `orders-${slug(item.name)}${all ? '-all' : ''}`,
    ['Order', 'Name', 'Email', 'Size', 'Quantity', 'Total (RM)', 'Status', 'Ordered at (MYT)', 'Collected at (MYT)'],
    rows.map((r) => [orderRef(r.id), r.name, r.email, r.size || '', r.quantity, Number(r.total).toFixed(2), r.status, local(r.created_at), local(r.collected_at)]));
  res.redirect(302, url);
});

module.exports = router;

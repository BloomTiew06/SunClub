'use strict';
const express = require('express');
const db = require('../db');
const { z, parse, idParam } = require('../lib/validate');
const { AppError, notFound } = require('../lib/errors');
const { requireAuth, assertClubAdmin, requireClubAdmin, canAppoint, isClubOwner } = require('../middleware/auth');
const { normaliseCode, parseOrderRef, formatTicketCode, orderRef } = require('../lib/codes');
const time = require('../lib/time');
const events = require('../services/events');

const router = express.Router();
const loadClub = (id) => db.one('SELECT id, name, description, payment_info FROM clubs WHERE id = ?', [id]);

// One club: straight to its dashboard. Several clubs: choose which one to manage.
router.get('/manage', requireAuth, async (req, res) => {
  const clubs = req.user.adminClubs;
  if (clubs.length === 1) return res.redirect(`/manage/${clubs[0].id}`);
  if (!clubs.length) {
    if (req.user.role === 'platform_admin') return res.redirect('/admin');
    throw new AppError(403, 'FORBIDDEN', "You don't manage a club yet. Ask the club's account to add you as an admin.");
  }
  const rows = await db.query(
    `SELECT c.id, c.name, c.logo_key,
       (SELECT COUNT(*) FROM events e WHERE e.club_id = c.id AND e.status = 'published' AND e.start_time > UTC_TIMESTAMP()) AS upcoming,
       (SELECT COUNT(*) FROM events e WHERE e.club_id = c.id AND e.status = 'draft') AS drafts,
       (SELECT COUNT(*) FROM club_admins ca WHERE ca.club_id = c.id) AS admins
     FROM clubs c WHERE c.id IN (?) ORDER BY c.name`, [clubs.map((c) => c.id)]);
  res.render('manage/choose', { title: 'Your clubs', clubs: rows });
});

// D1: registrations vs capacity per event; orders per item and status.
router.get('/manage/:clubId', requireAuth, requireClubAdmin(), async (req, res) => {
  const club = await loadClub(idParam(req, 'clubId'));
  if (!club) throw notFound();
  const eventRows = await db.query(
    `SELECT e.id, e.title, e.start_time, e.capacity, e.status,
       SUM(r.status = 'registered') AS taken, SUM(r.status = 'registered' AND r.checked_in_at IS NOT NULL) AS checked_in
     FROM events e LEFT JOIN registrations r ON r.event_id = e.id
     WHERE e.club_id = ? AND e.start_time > UTC_TIMESTAMP() - INTERVAL 30 DAY
     GROUP BY e.id ORDER BY e.start_time`, [club.id]);
  const itemRows = await db.query(
    `SELECT m.id, m.name, m.price, m.open_until,
       SUM(o.status = 'pending' AND o.payment_proof_key IS NULL) AS awaiting_payment,
       SUM(o.status = 'pending' AND o.payment_proof_key IS NOT NULL) AS review,
       SUM(o.status = 'approved' AND o.collected_at IS NULL) AS approved,
       SUM(o.collected_at IS NOT NULL) AS collected,
       SUM(o.status = 'rejected') AS rejected,
       COALESCE(SUM(CASE WHEN o.status = 'approved' THEN o.total END), 0) AS revenue
     FROM merch_items m LEFT JOIN orders o ON o.item_id = m.id
     WHERE m.club_id = ? GROUP BY m.id ORDER BY m.open_until DESC`, [club.id]);
  res.render('manage/dashboard', { title: 'Dashboard', club, eventRows, itemRows, active: 'dashboard' });
});

router.get('/manage/:clubId/events', requireAuth, requireClubAdmin(), async (req, res) => {
  const club = await loadClub(idParam(req, 'clubId'));
  const rows = await db.query(
    `SELECT e.id, e.title, e.start_time, e.venue, e.capacity, e.status,
       (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.status = 'registered') AS taken
     FROM events e WHERE e.club_id = ? ORDER BY e.start_time DESC`, [club.id]);
  const now = new Date();
  res.render('manage/events', {
    title: 'Events', club, active: 'events',
    upcoming: rows.filter((e) => e.start_time > now).reverse(), past: rows.filter((e) => e.start_time <= now),
  });
});

// Club profile: only the club account (or the platform admin) edits it.
router.get('/manage/:clubId/profile', requireAuth, requireClubAdmin(), async (req, res) => {
  const club = await loadClub(idParam(req, 'clubId'));
  if (!club) throw notFound();
  if (!isClubOwner(req.user, club.id)) throw new AppError(403, 'FORBIDDEN', "Only the club's own account can edit the club profile.");
  res.render('manage/profile', { title: 'Club profile', club, active: 'profile' });
});

// Admins: everyone who can manage the club. Only the club account (or the platform admin) appoints and removes.
router.get('/manage/:clubId/committee', requireAuth, requireClubAdmin(), async (req, res) => {
  const club = await loadClub(idParam(req, 'clubId'));
  if (!club) throw notFound();
  const members = await db.query(
    `SELECT u.id, u.name, u.email, (u.role = 'club' AND u.club_id = ca.club_id) AS is_club_account,
       (SELECT COUNT(*) FROM club_admins o WHERE o.user_id = u.id) AS club_count
     FROM club_admins ca JOIN users u ON u.id = ca.user_id
     WHERE ca.club_id = ? ORDER BY is_club_account DESC, u.name`, [club.id]);
  res.render('manage/committee', { title: 'Admins', club, members, active: 'committee', canAppoint: canAppoint(req.user, club.id) });
});

router.post('/api/clubs/:id/committee', requireAuth, async (req, res) => {
  const club = await loadClub(idParam(req));
  if (!club) throw notFound('Club not found.');
  await assertClubAdmin(req.user, club.id);
  if (!canAppoint(req.user, club.id)) {
    throw new AppError(403, 'FORBIDDEN', "Only the club's own account can appoint admins.");
  }
  const { email } = parse(z.object({ email: z.string().trim().toLowerCase().email('enter a valid email address').max(255) }), req.body);
  const user = await db.one('SELECT id, name, role FROM users WHERE email = ?', [email]);
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'No account uses that email. Ask them to sign up first, then add them.');
  if (user.role === 'club') throw new AppError(400, 'CLUB_ACCOUNT', "That is a club account. Add a person's own account instead.");
  if (user.role === 'platform_admin') throw new AppError(400, 'PLATFORM_ADMIN', 'The platform admin can already manage every club.');
  const r = await db.execute('INSERT IGNORE INTO club_admins (user_id, club_id) VALUES (?, ?)', [user.id, club.id]);
  if (!r.affectedRows) throw new AppError(409, 'ALREADY_COMMITTEE', `${user.name} is already an admin of this club.`);
  res.status(201).json({ member: { id: user.id, name: user.name } });
});

// The club account removes any admin except itself; any admin may step down themselves.
router.delete('/api/clubs/:id/committee/:userId', requireAuth, async (req, res) => {
  const clubId = idParam(req);
  const userId = idParam(req, 'userId');
  await assertClubAdmin(req.user, clubId);
  const self = Number(userId) === Number(req.user.id);
  if (!self && !canAppoint(req.user, clubId)) {
    throw new AppError(403, 'FORBIDDEN', "Only the club's own account can remove admins.");
  }
  const target = await db.one('SELECT role, club_id FROM users WHERE id = ?', [userId]);
  if (target && target.role === 'club' && Number(target.club_id) === Number(clubId)) {
    throw new AppError(400, 'CLUB_ACCOUNT', "The club's own account cannot be removed.");
  }
  const r = await db.execute('DELETE FROM club_admins WHERE club_id = ? AND user_id = ?', [clubId, userId]);
  if (!r.affectedRows) throw notFound('That person is not an admin of this club.');
  res.json({ ok: true, self });
});

// Scanner: open check-in for the next event (or the one that started most recently today).
router.get('/manage/:clubId/scanner', requireAuth, requireClubAdmin(), async (req, res) => {
  const clubId = idParam(req, 'clubId');
  const next = await db.one(
    `SELECT id FROM events WHERE club_id = ? AND status = 'published' AND start_time > UTC_TIMESTAMP() - INTERVAL 12 HOUR
     ORDER BY start_time LIMIT 1`, [clubId]);
  if (next) return res.redirect(`/manage/events/${next.id}/checkin`);
  res.redirect(`/manage/${clubId}/events`);
});

// P1-1: committee check-in page.
router.get('/manage/events/:id/checkin', requireAuth, async (req, res) => {
  const event = await events.findForAdmin(idParam(req), req.user);
  const [{ checked }] = await db.query(
    "SELECT COUNT(*) AS checked FROM registrations WHERE event_id = ? AND status = 'registered' AND checked_in_at IS NOT NULL", [event.id]);
  res.render('manage/checkin', { title: 'Check-in', event, checked });
});

// P1-1 check in by ticket code, P1-3 mark merch pickup by order reference.
router.post('/api/clubs/:id/scan', requireAuth, async (req, res) => {
  const clubId = idParam(req);
  await assertClubAdmin(req.user, clubId);
  const body = parse(z.object({ code: z.string().trim().min(1, 'enter a code').max(40), eventId: z.coerce.number().int().positive().optional() }), req.body);

  const orderId = parseOrderRef(body.code);
  if (orderId) {
    const order = await db.one(
      `SELECT o.id, o.status, o.quantity, o.size, o.collected_at, u.name, m.name AS item_name, m.club_id
       FROM orders o JOIN merch_items m ON m.id = o.item_id JOIN users u ON u.id = o.user_id WHERE o.id = ?`, [orderId]);
    if (!order || order.club_id !== clubId) throw new AppError(404, 'NOT_FOUND', `No order ${orderRef(orderId)} for this club.`);
    if (order.status !== 'approved') throw new AppError(409, 'NOT_APPROVED', `${orderRef(order.id)} is not approved yet, so it cannot be collected.`);
    const base = { type: 'pickup', name: order.name, detail: `${order.item_name}${order.size ? `, size ${order.size}` : ''}, quantity ${order.quantity}`, code: orderRef(order.id) };
    if (order.collected_at) return res.json({ ...base, already: true, at: time.time(order.collected_at) });
    await db.query('UPDATE orders SET collected_at = UTC_TIMESTAMP() WHERE id = ? AND collected_at IS NULL', [order.id]);
    return res.json({ ...base, already: false });
  }

  const code = normaliseCode(body.code);
  const reg = await db.one(
    `SELECT r.id, r.event_id, r.status, r.checked_in_at, u.name, e.title, e.club_id
     FROM registrations r JOIN events e ON e.id = r.event_id JOIN users u ON u.id = r.user_id WHERE r.ticket_code = ?`, [code]);
  if (!reg || reg.club_id !== clubId) throw new AppError(404, 'NOT_FOUND', 'No ticket with this code for this club.');
  if (body.eventId && reg.event_id !== body.eventId) throw new AppError(409, 'WRONG_EVENT', `This ticket is for ${reg.title}.`);
  if (reg.status !== 'registered') throw new AppError(409, 'TICKET_CANCELLED', `${reg.name} cancelled this registration.`);
  const base = { type: 'checkin', name: reg.name, detail: `Ticket ${formatTicketCode(code)}`, code };
  let already = Boolean(reg.checked_in_at);
  if (!already) {
    const r = await db.execute('UPDATE registrations SET checked_in_at = UTC_TIMESTAMP() WHERE id = ? AND checked_in_at IS NULL', [reg.id]);
    already = r.affectedRows === 0;
  }
  const [{ checked, total }] = await db.query(
    `SELECT SUM(checked_in_at IS NOT NULL) AS checked, COUNT(*) AS total FROM registrations WHERE event_id = ? AND status = 'registered'`, [reg.event_id]);
  const fresh = await db.one('SELECT checked_in_at FROM registrations WHERE id = ?', [reg.id]);
  res.json({ ...base, already, at: time.time(fresh.checked_in_at), checked: Number(checked), total: Number(total) });
});

module.exports = router;

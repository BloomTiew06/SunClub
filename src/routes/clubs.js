'use strict';
const express = require('express');
const db = require('../db');
const { z, parse, idParam } = require('../lib/validate');
const { AppError, notFound } = require('../lib/errors');
const { requireAuth, assertClubAdmin, isClubOwner, assertPersonalAccount } = require('../middleware/auth');
const events = require('../services/events');

const router = express.Router();

router.get('/clubs', async (req, res) => {
  const clubs = await db.query(
    `SELECT c.id, c.name, c.description, c.logo_key,
       (SELECT COUNT(*) FROM memberships m WHERE m.club_id = c.id) AS members,
       (SELECT COUNT(*) FROM events e WHERE e.club_id = c.id AND e.status = 'published' AND e.start_time > UTC_TIMESTAMP()) AS upcoming
     FROM clubs c ORDER BY c.name`);
  const mine = req.user
    ? new Set((await db.query('SELECT club_id FROM memberships WHERE user_id = ?', [req.user.id])).map((r) => r.club_id))
    : new Set();
  res.render('pages/clubs', { title: 'Clubs', clubs, mine });
});

router.get('/clubs/:id', async (req, res) => {
  const club = await db.one(
    `SELECT c.*, (SELECT COUNT(*) FROM memberships m WHERE m.club_id = c.id) AS members FROM clubs c WHERE c.id = ?`, [idParam(req)]);
  if (!club) throw notFound("This club doesn't exist or was removed.");
  const list = await events.listUpcoming({ clubId: club.id });
  const merch = await db.query(
    'SELECT id, name, price, sizes, image_key, open_until FROM merch_items WHERE club_id = ? AND open_until > UTC_TIMESTAMP() ORDER BY open_until',
    [club.id]);
  const member = req.user ? Boolean(await db.one('SELECT 1 AS ok FROM memberships WHERE user_id = ? AND club_id = ?', [req.user.id, club.id])) : false;
  const canManage = req.user ? req.user.adminClubs.some((c) => c.id === club.id) : false;
  res.render('pages/club', { title: club.name, club, list, merch, member, canManage });
});

// C1: join and leave are instant.
router.post('/api/clubs/:id/membership', requireAuth, async (req, res) => {
  assertPersonalAccount(req.user, 'join clubs');
  const club = await db.one('SELECT id FROM clubs WHERE id = ?', [idParam(req)]);
  if (!club) throw notFound("This club doesn't exist or was removed.");
  await db.query('INSERT IGNORE INTO memberships (user_id, club_id) VALUES (?, ?)', [req.user.id, club.id]);
  res.status(201).json({ member: true });
});

router.delete('/api/clubs/:id/membership', requireAuth, async (req, res) => {
  await db.query('DELETE FROM memberships WHERE user_id = ? AND club_id = ?', [req.user.id, idParam(req)]);
  res.json({ member: false });
});

// Club profile: only the club account (or the platform admin) edits the description and payment details.
router.patch('/api/clubs/:id', requireAuth, async (req, res) => {
  const clubId = idParam(req);
  await assertClubAdmin(req.user, clubId);
  if (!isClubOwner(req.user, clubId)) throw new AppError(403, 'FORBIDDEN', "Only the club's own account can edit the club profile.");
  const body = parse(z.object({
    description: z.string().trim().max(2000).optional(),
    paymentInfo: z.string().trim().max(255).optional(),
  }), req.body);
  if (body.description !== undefined) await db.query('UPDATE clubs SET description = ? WHERE id = ?', [body.description, clubId]);
  if (body.paymentInfo !== undefined) await db.query('UPDATE clubs SET payment_info = ? WHERE id = ?', [body.paymentInfo || null, clubId]);
  res.json({ ok: true });
});

module.exports = router;

'use strict';
const express = require('express');
const db = require('../db');
const { z, parse, idParam } = require('../lib/validate');
const { AppError, notFound } = require('../lib/errors');
const { requireRole } = require('../middleware/auth');
const files = require('../services/files');
const { deepCheck } = require('./health');

const router = express.Router();
const admin = requireRole('platform_admin');

router.get('/admin', admin, async (req, res) => {
  const clubs = await db.query(
    `SELECT c.id, c.name, c.description, c.logo_key, c.payment_info,
       (SELECT COUNT(*) FROM memberships m WHERE m.club_id = c.id) AS members
     FROM clubs c ORDER BY c.name`);
  const admins = await db.query(
    'SELECT ca.club_id, u.id, u.name, u.email FROM club_admins ca JOIN users u ON u.id = ca.user_id ORDER BY u.name');
  for (const c of clubs) c.admins = admins.filter((a) => a.club_id === c.id);
  const [{ users }] = await db.query('SELECT COUNT(*) AS users FROM users');
  res.render('admin/index', { title: 'Platform admin', clubs, users, active: 'clubs' });
});

// H1: deep health page. Renders even when the database is down.
router.get('/admin/health', admin, async (req, res) => {
  res.render('admin/health', { title: 'System health', result: await deepCheck(), active: 'health' });
});

router.post('/api/admin/clubs', admin, async (req, res) => {
  const body = parse(z.object({
    name: z.string().trim().min(2, 'enter a club name').max(120),
    description: z.string().trim().max(2000).optional().default(''),
    paymentInfo: z.string().trim().max(255).optional().default(''),
  }), req.body);
  try {
    const r = await db.execute(
      'INSERT INTO clubs (name, description, payment_info) VALUES (?, ?, ?)', [body.name, body.description, body.paymentInfo || null]);
    res.status(201).json({ club: { id: r.insertId } });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw new AppError(409, 'CLUB_EXISTS', 'A club with this name already exists.');
    throw err;
  }
});

router.patch('/api/admin/clubs/:id', admin, async (req, res) => {
  const club = await db.one('SELECT id FROM clubs WHERE id = ?', [idParam(req)]);
  if (!club) throw notFound('Club not found.');
  const { logoKey } = parse(z.object({ logoKey: z.string().max(255) }), req.body);
  await files.confirmUpload('club_logo', club.id, logoKey);
  await db.query('UPDATE clubs SET logo_key = ? WHERE id = ?', [logoKey, club.id]);
  res.json({ ok: true });
});

router.post('/api/admin/clubs/:id/admins', admin, async (req, res) => {
  const club = await db.one('SELECT id FROM clubs WHERE id = ?', [idParam(req)]);
  if (!club) throw notFound('Club not found.');
  const { email } = parse(z.object({ email: z.string().trim().toLowerCase().email('enter a valid email address') }), req.body);
  const user = await db.one('SELECT id, name FROM users WHERE email = ?', [email]);
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'No account uses that email. Ask them to sign up first.');
  await db.query('INSERT IGNORE INTO club_admins (user_id, club_id) VALUES (?, ?)', [user.id, club.id]);
  res.status(201).json({ admin: { id: user.id, name: user.name } });
});

router.delete('/api/admin/clubs/:id/admins/:userId', admin, async (req, res) => {
  await db.query('DELETE FROM club_admins WHERE club_id = ? AND user_id = ?', [idParam(req), idParam(req, 'userId')]);
  res.json({ ok: true });
});

module.exports = router;

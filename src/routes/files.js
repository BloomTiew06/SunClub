'use strict';
// Pages never contain S3 URLs. They link here; the server runs the ownership check,
// then redirects to a short-lived presigned link (F1).
const express = require('express');
const db = require('../db');
const s3 = require('../s3');
const { idParam } = require('../lib/validate');
const { notFound, forbidden } = require('../lib/errors');
const { requireAuth, isClubAdmin } = require('../middleware/auth');
const { ensureQr } = require('../services/qr');

const router = express.Router();
const PUBLIC_TTL = 15 * 60;
const PRIVATE_TTL = 5 * 60;

async function redirectTo(res, key, ttl, isPublic) {
  if (!key) throw notFound('This file does not exist.');
  const url = await s3.presignDownload(key, { expiresIn: ttl });
  res.setHeader('Cache-Control', isPublic ? 'private, max-age=600' : 'no-store');
  res.redirect(302, url);
}

router.get('/files/club-logo/:id', async (req, res) => {
  const club = await db.one('SELECT logo_key FROM clubs WHERE id = ?', [idParam(req)]);
  if (!club) throw notFound();
  await redirectTo(res, club.logo_key, PUBLIC_TTL, true);
});

router.get('/files/event-poster/:id', async (req, res) => {
  const event = await db.one('SELECT club_id, status, poster_key FROM events WHERE id = ?', [idParam(req)]);
  if (!event) throw notFound();
  if (event.status === 'draft' && !(req.user && (await isClubAdmin(req.user.id, event.club_id)))) throw notFound();
  await redirectTo(res, event.poster_key, PUBLIC_TTL, event.status !== 'draft');
});

router.get('/files/merch-photo/:id', async (req, res) => {
  const item = await db.one('SELECT image_key FROM merch_items WHERE id = ?', [idParam(req)]);
  if (!item) throw notFound();
  await redirectTo(res, item.image_key, PUBLIC_TTL, true);
});

// QR ticket: the ticket owner and that club's admins.
router.get('/files/ticket/:id', requireAuth, async (req, res) => {
  const reg = await db.one(
    `SELECT r.id, r.user_id, r.ticket_code, r.qr_key, r.status, e.club_id FROM registrations r JOIN events e ON e.id = r.event_id WHERE r.id = ?`,
    [idParam(req)]);
  if (!reg) throw notFound();
  if (reg.user_id !== req.user.id && !(await isClubAdmin(req.user.id, reg.club_id))) throw forbidden('You cannot view this ticket.');
  if (reg.status !== 'registered') throw notFound('This ticket was cancelled.');
  const key = reg.qr_key || (await ensureQr(reg));
  if (!key) throw Object.assign(new Error('QR not available'), { code: 'ECONNREFUSED' });
  await redirectTo(res, key, PRIVATE_TTL, false);
});

// Payment proof: the ordering student and that club's admins.
router.get('/files/proof/:id', requireAuth, async (req, res) => {
  const order = await db.one(
    'SELECT o.user_id, o.payment_proof_key, m.club_id FROM orders o JOIN merch_items m ON m.id = o.item_id WHERE o.id = ?',
    [idParam(req)]);
  if (!order) throw notFound();
  if (order.user_id !== req.user.id && !(await isClubAdmin(req.user.id, order.club_id))) throw forbidden('You cannot view this payment proof.');
  await redirectTo(res, order.payment_proof_key, PRIVATE_TTL, false);
});

module.exports = router;

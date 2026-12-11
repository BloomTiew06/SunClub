'use strict';
const express = require('express');
const db = require('../db');
const { z, parse, idParam } = require('../lib/validate');
const { AppError, notFound, forbidden } = require('../lib/errors');
const { requireAuth, assertClubAdmin } = require('../middleware/auth');
const orders = require('../services/orders');
const files = require('../services/files');

const router = express.Router();

router.get('/me/orders', requireAuth, async (req, res) => {
  const rows = await db.query(
    `SELECT o.*, m.name AS item_name, c.name AS club_name FROM orders o JOIN merch_items m ON m.id = o.item_id
     JOIN clubs c ON c.id = m.club_id WHERE o.user_id = ? ORDER BY o.id DESC`, [req.user.id]);
  res.render('pages/orders', { title: 'Your orders', rows, stage: orders.stage, stageLabel: orders.STAGE_LABEL });
});

router.get('/orders/:id', requireAuth, async (req, res) => {
  const { order, isOwner, isAdmin } = await orders.loadForUser(idParam(req), req.user);
  res.render('pages/order', {
    title: 'Your order', order, isOwner, isAdmin, stage: orders.stage(order),
    closed: order.open_until <= new Date(),
  });
});

// M3: the student confirms the upload; the server checks the object exists, with the right size and type, before saving the key.
router.post('/api/orders/:id/proof', requireAuth, async (req, res) => {
  const { order, isOwner } = await orders.loadForUser(idParam(req), req.user);
  if (!isOwner) throw forbidden('Only the student who placed this order can upload its payment proof.');
  if (order.status === 'approved') throw new AppError(409, 'ORDER_APPROVED', 'This order is already approved.');
  const { key } = parse(z.object({ key: z.string().max(255) }), req.body);
  await files.confirmUpload('payment_proof', order.id, key);
  // A new proof after a rejection sends the order back to the review queue.
  await db.query("UPDATE orders SET payment_proof_key = ?, status = 'pending', reject_reason = NULL WHERE id = ?", [key, order.id]);
  res.json({ order: { id: order.id, status: 'pending', proof: true } });
});

async function loadForReview(req) {
  const order = await orders.findById(idParam(req));
  if (!order) throw notFound('Order not found.');
  await assertClubAdmin(req.user, order.club_id);
  return order;
}

// M4: approve only with a proof; reject needs a reason the student can see.
router.post('/api/orders/:id/approve', requireAuth, async (req, res) => {
  const order = await loadForReview(req);
  if (!order.payment_proof_key) throw new AppError(409, 'NO_PROOF', 'This order has no payment proof yet, so it cannot be approved.');
  if (order.status === 'approved') return res.json({ order: { id: order.id, status: 'approved' } });
  await db.query("UPDATE orders SET status = 'approved', reject_reason = NULL WHERE id = ?", [order.id]);
  res.json({ order: { id: order.id, status: 'approved' } });
});

router.post('/api/orders/:id/reject', requireAuth, async (req, res) => {
  const order = await loadForReview(req);
  const { reason } = parse(z.object({ reason: z.string().trim().min(3, 'give the student a reason').max(255) }), req.body);
  if (order.collected_at) throw new AppError(409, 'ORDER_COLLECTED', 'This order was already collected.');
  await db.query("UPDATE orders SET status = 'rejected', reject_reason = ? WHERE id = ?", [reason, order.id]);
  res.json({ order: { id: order.id, status: 'rejected' } });
});

// Club admin review queue for one item.
router.get('/manage/:clubId/orders', requireAuth, async (req, res) => {
  const clubId = idParam(req, 'clubId');
  await assertClubAdmin(req.user, clubId);
  const club = await db.one('SELECT id, name FROM clubs WHERE id = ?', [clubId]);
  const items = await db.query('SELECT id, name, price, open_until FROM merch_items WHERE club_id = ? ORDER BY open_until DESC', [clubId]);
  const itemId = Number(req.query.item) || items[0]?.id;
  const item = items.find((i) => i.id === itemId) || null;
  const filter = ['review', 'payment', 'approved', 'rejected', 'collected', 'all'].includes(req.query.show) ? req.query.show : 'review';
  let rows = [];
  let counts = { review: 0, payment: 0, approved: 0, rejected: 0, collected: 0 };
  if (item) {
    const all = await db.query(
      `SELECT o.*, u.name AS user_name, u.email AS user_email FROM orders o JOIN users u ON u.id = o.user_id
       WHERE o.item_id = ? ORDER BY o.created_at DESC`, [item.id]);
    const bucket = (o) => (o.collected_at ? 'collected' : o.status === 'approved' ? 'approved' : o.status === 'rejected' ? 'rejected' : o.payment_proof_key ? 'review' : 'payment');
    for (const o of all) {
      o.bucket = bucket(o);
      counts[o.bucket] += 1;
    }
    counts.approvedTotal = counts.approved + counts.collected;
    rows = filter === 'all' ? all : all.filter((o) => o.bucket === filter || (filter === 'approved' && o.bucket === 'collected'));
  }
  const selected = rows.find((o) => o.id === Number(req.query.order)) || rows[0] || null;
  res.render('manage/orders', { title: 'Orders', club, items, item, rows, counts, filter, selected, active: 'orders' });
});

module.exports = router;

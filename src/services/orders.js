'use strict';
const db = require('../db');
const { AppError, notFound, forbidden } = require('../lib/errors');
const { isClubAdmin } = require('../middleware/auth');

// Loads an order with its item and club, for ownership checks.
async function findById(id) {
  return db.one(
    `SELECT o.*, m.name AS item_name, m.price, m.club_id, m.open_until, m.image_key, c.name AS club_name, c.payment_info,
            u.name AS user_name, u.email AS user_email
     FROM orders o JOIN merch_items m ON m.id = o.item_id JOIN clubs c ON c.id = m.club_id JOIN users u ON u.id = o.user_id
     WHERE o.id = ?`, [id]);
}

// Returns { order, isOwner, isAdmin }. The order owner or that club's admins only (F1).
async function loadForUser(id, user) {
  const order = await findById(id);
  if (!order) throw notFound('Order not found.');
  const isOwner = order.user_id === user.id;
  const isAdmin = await isClubAdmin(user.id, order.club_id);
  if (!isOwner && !isAdmin) throw forbidden('You cannot view this order.');
  return { order, isOwner, isAdmin };
}

// Total is always calculated here from the stored price, never taken from the browser (M2).
async function place(itemId, userId, { size, quantity }) {
  const item = await db.one('SELECT id, price, sizes, open_until FROM merch_items WHERE id = ?', [itemId]);
  if (!item) throw notFound('This item does not exist or was removed.');
  if (item.open_until <= new Date()) throw new AppError(409, 'ORDER_CLOSED', 'Orders for this item have closed.');
  const sizes = item.sizes ? item.sizes.split(',').map((s) => s.trim()).filter(Boolean) : [];
  if (sizes.length && !sizes.includes(size)) {
    throw new AppError(400, 'VALIDATION_FAILED', `size: choose one of ${sizes.join(', ')}`);
  }
  const total = (Math.round(Number(item.price) * 100) * quantity) / 100;
  const res = await db.execute(
    'INSERT INTO orders (item_id, user_id, size, quantity, total) VALUES (?, ?, ?, ?, ?)',
    [item.id, userId, sizes.length ? size : null, quantity, total.toFixed(2)]);
  return { id: res.insertId, total };
}

// The four steps shown to the student, worked out from the stored fields.
function stage(order) {
  if (order.collected_at) return 'collected';
  if (order.status === 'approved') return 'approved';
  if (order.status === 'rejected') return 'rejected';
  return order.payment_proof_key ? 'proof_sent' : 'awaiting_payment';
}

const STAGE_LABEL = {
  awaiting_payment: 'Awaiting payment',
  proof_sent: 'Proof submitted',
  approved: 'Approved',
  rejected: 'Rejected',
  collected: 'Collected',
};

module.exports = { findById, loadForUser, place, stage, STAGE_LABEL };

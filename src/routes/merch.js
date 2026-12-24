'use strict';
const express = require('express');
const db = require('../db');
const time = require('../lib/time');
const { z, parse, idParam } = require('../lib/validate');
const { AppError, notFound } = require('../lib/errors');
const { requireAuth, assertClubAdmin, isClubAdmin, assertPersonalAccount } = require('../middleware/auth');
const orders = require('../services/orders');
const files = require('../services/files');

const router = express.Router();

const findItem = (id) => db.one(
  `SELECT m.*, c.name AS club_name FROM merch_items m JOIN clubs c ON c.id = m.club_id WHERE m.id = ?`, [id]);

router.get('/merch/:id', async (req, res) => {
  const item = await findItem(idParam(req));
  if (!item) throw notFound('This item does not exist or was removed.');
  const canManage = req.user ? await isClubAdmin(req.user.id, item.club_id) : false;
  const myOrders = req.user
    ? await db.query('SELECT id, quantity, size, total, status, payment_proof_key, collected_at FROM orders WHERE item_id = ? AND user_id = ? ORDER BY id DESC', [item.id, req.user.id])
    : [];
  res.render('pages/merch', {
    title: item.name, item, canManage, myOrders, closed: item.open_until <= new Date(),
    sizes: item.sizes ? item.sizes.split(',').map((s) => s.trim()).filter(Boolean) : [],
    stage: orders.stage, stageLabel: orders.STAGE_LABEL,
  });
});

// No default here: the PATCH route uses itemBody.partial(), and a default would wipe the sizes
// whenever another field (such as the photo) is saved.
const sizesField = z.string().trim().max(100).optional().transform((s, ctx) => {
  if (s === undefined) return undefined;
  const list = s.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean);
  if (list.some((x) => x.length > 10)) ctx.addIssue({ code: 'custom', message: 'each size must be 10 characters or fewer' });
  return list.length ? [...new Set(list)].join(',') : null;
});
const itemBody = z.object({
  name: z.string().trim().min(1, 'enter a name').max(120),
  price: z.coerce.number().positive('must be more than 0').max(99999),
  sizes: sizesField,
  openUntil: z.string().transform((s, ctx) => {
    const d = time.fromLocalInput(s);
    if (!d) ctx.addIssue({ code: 'custom', message: 'enter a closing date and time' });
    return d;
  }),
});

// M1: club admin lists an item; the photo is uploaded right after, through a presigned POST.
router.post('/api/clubs/:id/merch', requireAuth, async (req, res) => {
  const clubId = idParam(req);
  await assertClubAdmin(req.user, clubId);
  const body = parse(itemBody, req.body);
  const r = await db.execute(
    'INSERT INTO merch_items (club_id, name, price, sizes, open_until) VALUES (?, ?, ?, ?, ?)',
    [clubId, body.name, body.price.toFixed(2), body.sizes ?? null, body.openUntil]);
  res.status(201).json({ item: { id: r.insertId } });
});

router.patch('/api/merch/:id', requireAuth, async (req, res) => {
  const item = await findItem(idParam(req));
  if (!item) throw notFound('This item does not exist or was removed.');
  await assertClubAdmin(req.user, item.club_id);
  const body = parse(itemBody.partial().extend({ imageKey: z.string().max(255).optional() }), req.body);
  if (body.price !== undefined && Number(body.price) !== Number(item.price)) {
    const [{ n }] = await db.query('SELECT COUNT(*) AS n FROM orders WHERE item_id = ?', [item.id]);
    if (n > 0) throw new AppError(409, 'HAS_ORDERS', 'Students have already ordered this item, so the price cannot change.');
  }
  if (body.imageKey !== undefined) await files.confirmUpload('merch_photo', item.id, body.imageKey);
  const cols = { name: 'name', price: 'price', sizes: 'sizes', openUntil: 'open_until', imageKey: 'image_key' };
  const sets = [];
  const params = [];
  for (const [k, col] of Object.entries(cols)) {
    if (body[k] !== undefined) { sets.push(`${col} = ?`); params.push(k === 'price' ? body.price.toFixed(2) : body[k]); }
  }
  if (!sets.length) throw new AppError(400, 'VALIDATION_FAILED', 'Nothing to change.');
  params.push(item.id);
  await db.query(`UPDATE merch_items SET ${sets.join(', ')} WHERE id = ?`, params);
  res.json({ ok: true });
});

// M2: the total is calculated on the server from the stored price.
router.post('/api/merch/:id/orders', requireAuth, async (req, res) => {
  assertPersonalAccount(req.user, 'order merch');
  const body = parse(z.object({
    size: z.string().trim().toUpperCase().max(10).optional(),
    quantity: z.coerce.number().int().min(1, 'order at least 1').max(5, 'order at most 5'),
  }), req.body);
  const order = await orders.place(idParam(req), req.user.id, body);
  res.status(201).json({ order: { id: order.id, total: order.total.toFixed(2), url: `/orders/${order.id}` } });
});

router.get('/manage/:clubId/merch/new', requireAuth, async (req, res) => {
  const clubId = idParam(req, 'clubId');
  await assertClubAdmin(req.user, clubId);
  const club = await db.one('SELECT id, name FROM clubs WHERE id = ?', [clubId]);
  if (!club) throw notFound();
  res.render('manage/merch-form', { title: 'New merch item', club, item: null, active: 'merch' });
});

router.get('/manage/merch/:id', requireAuth, async (req, res) => {
  const item = await findItem(idParam(req));
  if (!item) throw notFound('This item does not exist or was removed.');
  await assertClubAdmin(req.user, item.club_id);
  const club = { id: item.club_id, name: item.club_name };
  res.render('manage/merch-form', { title: item.name, club, item, active: 'merch' });
});

router.get('/manage/:clubId/merch', requireAuth, async (req, res) => {
  const clubId = idParam(req, 'clubId');
  await assertClubAdmin(req.user, clubId);
  const club = await db.one('SELECT id, name FROM clubs WHERE id = ?', [clubId]);
  const items = await db.query(
    `SELECT m.*, (SELECT COUNT(*) FROM orders o WHERE o.item_id = m.id) AS orders FROM merch_items m WHERE m.club_id = ? ORDER BY m.open_until DESC`,
    [clubId]);
  res.render('manage/merch-list', { title: 'Merch', club, items, active: 'merch' });
});

module.exports = router;

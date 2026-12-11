'use strict';
const express = require('express');
const db = require('../db');
const s3 = require('../s3');
const { z, parse } = require('../lib/validate');
const { AppError, notFound, forbidden } = require('../lib/errors');
const { requireAuth, assertClubAdmin } = require('../middleware/auth');
const files = require('../services/files');

const router = express.Router();

// Checks the user may upload for this record. The key is always built here, never taken from the browser.
async function authorise(purpose, recordId, user) {
  if (purpose === 'club_logo') {
    if (user.role !== 'platform_admin') throw forbidden('Only the platform admin can change club logos.');
    if (!(await db.one('SELECT id FROM clubs WHERE id = ?', [recordId]))) throw notFound('Club not found.');
  } else if (purpose === 'event_poster') {
    const e = await db.one('SELECT club_id FROM events WHERE id = ?', [recordId]);
    if (!e) throw notFound("This event doesn't exist or was removed.");
    await assertClubAdmin(user, e.club_id);
  } else if (purpose === 'merch_photo') {
    const m = await db.one('SELECT club_id FROM merch_items WHERE id = ?', [recordId]);
    if (!m) throw notFound('This item does not exist or was removed.');
    await assertClubAdmin(user, m.club_id);
  } else if (purpose === 'payment_proof') {
    const o = await db.one('SELECT user_id, status FROM orders WHERE id = ?', [recordId]);
    if (!o) throw notFound('Order not found.');
    if (o.user_id !== user.id) throw forbidden('Only the student who placed this order can upload its payment proof.');
    if (o.status === 'approved') throw new AppError(409, 'ORDER_APPROVED', 'This order is already approved.');
  }
}

router.post('/api/uploads/presign', requireAuth, async (req, res) => {
  const body = parse(z.object({
    purpose: z.enum(Object.keys(files.RULES)),
    recordId: z.coerce.number().int().positive(),
    contentType: z.string().max(100),
    size: z.coerce.number().int(),
  }), req.body);
  await authorise(body.purpose, body.recordId, req.user);
  const rule = files.checkRequest(body.purpose, body.contentType, body.size);
  const key = files.newKey(body.purpose, body.recordId, body.contentType);
  const { url, fields } = await s3.presignUpload({ key, contentType: body.contentType, maxBytes: rule.maxBytes });
  res.json({ upload: { url, fields, key, expiresIn: 300 } });
});

module.exports = router;

'use strict';
const QRCode = require('qrcode');
const db = require('../db');
const s3 = require('../s3');
const logger = require('../lib/logger');

const keyFor = (registrationId) => `tickets/${registrationId}.png`;

// The QR image for a ticket code. The same code always gives the same image.
const pngFor = (ticketCode) => QRCode.toBuffer(ticketCode, {
  type: 'png', errorCorrectionLevel: 'M', margin: 1, width: 480,
  color: { dark: '#152A3FFF', light: '#FFFFFFFF' },
});

// Writes tickets/{id}.png for a registration and records the key.
// Called after the registration commits; on failure it logs and is retried when the ticket is opened.
async function ensureQr(reg) {
  try {
    const png = await pngFor(reg.ticket_code);
    const key = keyFor(reg.id);
    await s3.put(key, png, 'image/png');
    await db.query('UPDATE registrations SET qr_key = ? WHERE id = ? AND ticket_code = ?', [key, reg.id, reg.ticket_code]);
    return key;
  } catch (err) {
    logger.warn({ err, registrationId: reg.id }, 'QR write failed; will retry when the ticket is opened');
    return null;
  }
}

module.exports = { ensureQr, keyFor, pngFor };

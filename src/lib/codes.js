'use strict';
const crypto = require('node:crypto');

// No 0/O, 1/I/L, so a code read aloud or typed from a ticket is unambiguous.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function newTicketCode(len = 10) {
  let out = '';
  for (let i = 0; i < len; i++) out += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return out;
}

// "K7QX4 2MD9P" for display; input is normalised back with normaliseCode.
const formatTicketCode = (c) => (c ? `${c.slice(0, 5)} ${c.slice(5)}` : '');
const normaliseCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// Order reference shown to students and used as the DuitNow reference and pickup code.
const orderRef = (id) => `SC${id}`;
const parseOrderRef = (s) => {
  const m = /^SC(\d{1,9})$/.exec(normaliseCode(s));
  return m ? Number(m[1]) : null;
};

module.exports = { newTicketCode, formatTicketCode, normaliseCode, orderRef, parseOrderRef, ALPHABET };

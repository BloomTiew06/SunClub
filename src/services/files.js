'use strict';
// What may be uploaded, where it goes, and how the server checks it arrived.
const crypto = require('node:crypto');
const { AppError } = require('../lib/errors');
const s3 = require('../s3');

const MB = 1024 * 1024;
const IMAGE = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const PROOF = { 'image/png': 'png', 'image/jpeg': 'jpg', 'application/pdf': 'pdf' };

const RULES = {
  club_logo: { prefix: 'clubs', types: IMAGE, maxBytes: 2 * MB, message: 'Upload a PNG, JPG or WebP image under 2 MB.' },
  event_poster: { prefix: 'events', types: IMAGE, maxBytes: 5 * MB, message: 'Upload a PNG, JPG or WebP image under 5 MB.' },
  merch_photo: { prefix: 'merch', types: IMAGE, maxBytes: 5 * MB, message: 'Upload a PNG, JPG or WebP image under 5 MB.' },
  payment_proof: { prefix: 'payments', types: PROOF, maxBytes: 5 * MB, message: 'Upload a JPG, PNG or PDF under 5 MB.' },
};

const invalid = (rule) => new AppError(422, 'UPLOAD_INVALID', rule.message);

function newKey(purpose, recordId, contentType) {
  const rule = RULES[purpose];
  return `${rule.prefix}/${recordId}/${crypto.randomUUID()}.${rule.types[contentType]}`;
}

function checkRequest(purpose, contentType, size) {
  const rule = RULES[purpose];
  if (!rule.types[contentType] || !(size > 0) || size > rule.maxBytes) throw invalid(rule);
  return rule;
}

// The file's first bytes must match its declared type, so a renamed .exe is refused.
function sniff(buf) {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.length >= 5 && buf.toString('ascii', 0, 5) === '%PDF-') return 'application/pdf';
  return null;
}

// Confirms an uploaded key before it is saved: right prefix, exists, right size and type.
async function confirmUpload(purpose, recordId, key) {
  const rule = RULES[purpose];
  const pattern = new RegExp(`^${rule.prefix}/${recordId}/[0-9a-f-]{36}\\.(png|jpg|webp|pdf)$`);
  if (typeof key !== 'string' || !pattern.test(key)) throw new AppError(400, 'VALIDATION_FAILED', 'That file key does not belong to this record.');
  const meta = await s3.head(key);
  if (!meta) throw new AppError(422, 'UPLOAD_INVALID', 'The upload did not finish. Choose the file and try again.');
  const actual = sniff(await s3.firstBytes(key));
  if (!rule.types[meta.contentType] || meta.size > rule.maxBytes || actual !== meta.contentType) {
    await s3.remove(key).catch(() => {});
    throw invalid(rule);
  }
  return key;
}

module.exports = { RULES, newKey, checkRequest, confirmUpload, sniff };

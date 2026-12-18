'use strict';
const { ZodError } = require('zod');
const logger = require('../lib/logger');
const instance = require('../lib/instance');

const UNAVAILABLE_CODES = new Set([
  'ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'EHOSTUNREACH', 'ECONNRESET', 'PROTOCOL_CONNECTION_LOST', 'PROTOCOL_SEQUENCE_TIMEOUT', 'ER_CON_COUNT_ERROR', 'DEPENDENCY_TIMEOUT',
]);

const isApi = (req) => req.path.startsWith('/api/') || req.path.startsWith('/health');

function describe(err) {
  if (err.expose && err.code && err.status) return { status: err.status, code: err.code, message: err.message, details: err.details };
  if (err instanceof ZodError) {
    const first = err.issues[0];
    const raw = String(first.path[first.path.length - 1] ?? 'request');
    const words = raw.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
    const field = words.charAt(0).toUpperCase() + words.slice(1);
    return {
      status: 400,
      code: 'VALIDATION_FAILED',
      message: `${field}: ${first.message}`,
      details: err.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
    };
  }
  if (err.type === 'entity.parse.failed') return { status: 400, code: 'VALIDATION_FAILED', message: 'The request body is not valid JSON.' };
  if (err.type === 'entity.too.large') return { status: 413, code: 'VALIDATION_FAILED', message: 'The request is too large.' };
  if (err.code === 'ER_DUP_ENTRY') return { status: 409, code: 'CONFLICT', message: 'That already exists.' };
  if (UNAVAILABLE_CODES.has(err.code) || err.name === 'TimeoutError' || err.$metadata?.httpStatusCode === 503) {
    return { status: 503, code: 'SERVICE_UNAVAILABLE', message: "SunClub can't reach its database or file storage. Try again in a minute." };
  }
  return { status: 500, code: 'INTERNAL', message: null };
}

function notFoundHandler(req, res, next) {
  const err = new Error('Not found');
  err.status = 404; err.code = 'NOT_FOUND'; err.expose = true;
  err.message = "This page doesn't exist or was removed.";
  next(err);
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const info = describe(err);
  if (info.status === 500 && !info.message) info.message = `Something went wrong (ref ${req.id}).`;

  if (info.status >= 500) {
    logger.error({ requestId: req.id, instanceId: instance.instanceId, az: instance.az, userId: req.user?.id, code: info.code, err }, err.message);
  }
  if (res.headersSent) return;

  // Expired or missing login on a page: go to login, then come back.
  if (info.status === 401 && !isApi(req)) {
    return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}${req.sessionExpired ? '&expired=1' : ''}`);
  }

  res.status(info.status);
  if (isApi(req) || req.accepts(['html', 'json']) === 'json') {
    return res.json({ error: { code: info.code, message: info.message, requestId: req.id, ...(info.details ? { details: info.details } : {}) } });
  }
  const title = { 401: 'Log in', 403: 'Not allowed', 404: 'Not found', 503: 'Temporarily unavailable' }[info.status] || 'Something went wrong';
  res.render('pages/error', { title, status: info.status, code: info.code, message: info.message, requestId: req.id });
}

module.exports = { notFoundHandler, errorHandler };

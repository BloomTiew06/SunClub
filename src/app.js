'use strict';
const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const pinoHttp = require('pino-http');

const config = require('./config');
const logger = require('./lib/logger');
const instance = require('./lib/instance');
const time = require('./lib/time');
const money = require('./lib/money');
const codes = require('./lib/codes');
const icon = require('./lib/icons');
const s3 = require('./s3');
const db = require('./db');
const requestId = require('./middleware/requestId');
const { loadUser } = require('./middleware/auth');
const { AppError } = require('./lib/errors');
const { notFoundHandler, errorHandler } = require('./middleware/errors');

function createApp() {
  const app = express();
  app.set('trust proxy', 1); // one hop: the ALB
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));
  app.disable('x-powered-by');

  app.use(requestId);
  // One JSON line per request: time, level, requestId, instanceId, az, userId, method, path, status, durationMs.
  // No query strings, headers, cookies or presigned URLs are logged.
  const perLine = (req, res, val) => ({ ...val, userId: req.user?.id ?? null });
  app.use(pinoHttp({
    logger: logger.child({ instanceId: instance.instanceId, az: instance.az }),
    genReqId: (req) => req.id,
    quietReqLogger: true,
    customAttributeKeys: { reqId: 'requestId', responseTime: 'durationMs' },
    serializers: {
      req: (req) => ({ method: req.method, path: req.url.split('?')[0] }),
      res: (res) => ({ status: res.statusCode }),
    },
    customSuccessObject: perLine,
    customErrorObject: perLine,
    customSuccessMessage: (req, res) => `${req.method} ${req.url.split('?')[0]} ${res.statusCode}`,
    customErrorMessage: (req, res) => `${req.method} ${req.url.split('?')[0]} ${res.statusCode}`,
    customLogLevel: (req, res, err) => (err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
    autoLogging: { ignore: (req) => req.url === '/health' },
  }));

  const fileOrigin = s3.publicOrigin();
  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        'img-src': ["'self'", 'data:', 'blob:', fileOrigin],
        'connect-src': ["'self'", fileOrigin],
        'media-src': ["'self'", 'blob:'],
        'frame-src': ["'self'", fileOrigin],
        'object-src': ["'none'"],
        'form-action': ["'self'"],
        'upgrade-insecure-requests': null, // the ALB serves HTTP only; upgrading would break every asset
      },
    },
    strictTransportSecurity: false,
    crossOriginEmbedderPolicy: false,
  }));

  // /health answers before anything touches the database (H1).
  app.use(require('./routes/health').basic);

  app.use('/static', express.static(path.join(__dirname, '..', 'public'), { maxAge: config.isProd ? '1h' : 0 }));
  app.use('/vendor/fonts', express.static(path.join(__dirname, '..', 'node_modules', '@fontsource'), { maxAge: '7d' }));
  app.get('/vendor/html5-qrcode.min.js', (req, res) =>
    res.sendFile(path.join(__dirname, '..', 'node_modules', 'html5-qrcode', 'html5-qrcode.min.js'), { maxAge: '7d' }));

  app.use(cookieParser());
  app.use(express.json({ limit: '20kb' }));

  // CSRF: SameSite=Lax cookies plus JSON-only state-changing APIs (a cross-site form cannot send JSON).
  app.use('/api', (req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !req.is('application/json')) {
      return next(new AppError(415, 'VALIDATION_FAILED', 'Send the request as application/json.'));
    }
    next();
  });

  app.use(loadUser);
  app.use((req, res, next) => {
    Object.assign(res.locals, {
      user: req.user,
      path: req.path,
      t: time,
      rm: money.rm,
      rm2: money.rm2,
      ticketCode: codes.formatTicketCode,
      orderRef: codes.orderRef,
      icon,
      initials: (n = '') => (n.match(/\(([A-Za-z0-9&]{2,4})\)\s*$/) || [])[1]?.toUpperCase()
        || n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?',
      greeting: (n = '') => (n.length <= 16 ? n : n.split(/\s+/)[0]),
      servedBy: `${instance.instanceId} in ${instance.az}`,
      requestId: req.id,
      title: 'SunClub',
    });
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // A club account works only in its club's management pages: the student pages send it to its dashboard.
  // Public pages (events, merch, clubs) stay open to it as a preview of what students see.
  app.use((req, res, next) => {
    res.locals.clubAccount = req.user?.role === 'club' && req.user.clubId ? req.user.clubId : null;
    if (req.method === 'GET' && res.locals.clubAccount && ['/', '/me/tickets', '/me/orders', '/manage'].includes(req.path)) {
      return res.redirect(`/manage/${res.locals.clubAccount}`);
    }
    next();
  });

  // Orders badge in the admin sidebar: proofs waiting for review, per club.
  app.use('/manage', async (req, res, next) => {
    res.locals.reviewCounts = {};
    if (req.method !== 'GET' || !req.user?.adminClubs?.length) return next();
    try {
      const rows = await db.query(
        `SELECT m.club_id, COUNT(*) AS n FROM orders o JOIN merch_items m ON m.id = o.item_id
         WHERE m.club_id IN (?) AND o.status = 'pending' AND o.payment_proof_key IS NOT NULL GROUP BY m.club_id`,
        [req.user.adminClubs.map((c) => c.id)]);
      for (const r of rows) res.locals.reviewCounts[r.club_id] = Number(r.n);
      next();
    } catch (err) {
      next(err);
    }
  });

  app.use(require('./routes/health').deep);
  app.use(require('./routes/auth'));
  app.use(require('./routes/events'));
  app.use(require('./routes/registrations'));
  app.use(require('./routes/clubs'));
  app.use(require('./routes/merch'));
  app.use(require('./routes/orders'));
  app.use(require('./routes/uploads'));
  app.use(require('./routes/files'));
  app.use(require('./routes/exports'));
  app.use(require('./routes/manage'));
  app.use(require('./routes/admin'));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };

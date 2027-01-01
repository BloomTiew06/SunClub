'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const logger = require('../lib/logger');
const { z, parse } = require('../lib/validate');
const { AppError } = require('../lib/errors');
const { setLoginCookie, clearLoginCookie } = require('../middleware/auth');

const router = express.Router();
// Compared against when the email is unknown, so both cases take the same time.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

// Only same-site relative paths are allowed as the post-login destination.
const safeNext = (n) => (typeof n === 'string' && /^\/(?!\/)[^\s\\]*$/.test(n) ? n : '/');

// P1-4: simple per-instance login limit, 10 failed attempts per 15 minutes per IP and email.
const attempts = new Map();
const WINDOW = 15 * 60 * 1000;
const LIMIT = 10;
function limited(key) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || now - entry.start > WINDOW) return false;
  return entry.count >= LIMIT;
}
function recordFailure(key) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || now - entry.start > WINDOW) attempts.set(key, { start: now, count: 1 });
  else entry.count += 1;
  if (attempts.size > 10_000) attempts.clear();
}

// Security events for CloudWatch (see LoginFailuresFilter in infra/monitoring.yaml).
// Never log the password or the email address here.
function logLoginProblem(event, req, userId = null) {
  logger.warn({ event, requestId: req.id, ip: req.ip, userId }, 'login refused');
}

router.get('/signup', (req, res) => {
  //const logger = require('../lib/logger');
  if (req.user) return res.redirect(safeNext(req.query.next));
  res.render('pages/signup', { title: 'Create your account', next: safeNext(req.query.next) });
});

router.get('/login', (req, res) => {
  if (req.user) return res.redirect(safeNext(req.query.next));
  res.render('pages/login', { title: 'Log in', next: safeNext(req.query.next), expired: req.query.expired === '1' });
});

const email = z.string().trim().toLowerCase().email('enter a valid email address').max(255);

router.post('/api/auth/signup', async (req, res) => {
  const body = parse(z.object({
    name: z.string().trim().min(1, 'enter your name').max(100),
    email,
    password: z.string().min(8, 'use at least 8 characters').max(200),
  }), req.body);
  const hash = await bcrypt.hash(body.password, 10);
  let id;
  try {
    const r = await db.execute(
      'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)', [body.name, body.email, hash]);
    id = r.insertId;
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists. Log in instead.');
    throw err;
  }
  setLoginCookie(res, { id, role: 'student' });
  res.status(201).json({ user: { id, name: body.name, email: body.email, role: 'student' } });
});

router.post('/api/auth/login', async (req, res) => {
  const body = parse(z.object({ email, password: z.string().min(1).max(200), next: z.string().max(500).optional() }), req.body);
  const key = `${req.ip}|${body.email}`;
  //if (limited(key)) throw new AppError(429, 'TOO_MANY_ATTEMPTS', 'Too many attempts. Wait 15 minutes and try again.');
    if (limited(key)) {
    logLoginProblem('login_blocked', req);
    throw new AppError(429, 'TOO_MANY_ATTEMPTS', 'Too many attempts. Wait 15 minutes and try again.');
  }
  const user = await db.one('SELECT id, name, email, role, club_id, password_hash FROM users WHERE email = ?', [body.email]);
  const ok = user ? await bcrypt.compare(body.password, user.password_hash) : await bcrypt.compare(body.password, DUMMY_HASH);
  if (!ok) {
    recordFailure(key);
        logLoginProblem('login_failed', req, user?.id);
    // Development only: print the real reason in the terminal. Never sent to the browser or logged in production.
    if (process.env.NODE_ENV !== 'production') {
      console.log(user
        ? `  Login failed for ${body.email}: the account exists but the password does not match.`
        : `  Login failed: no account with the email ${body.email} in this database. Run "npm run seed" to add the demo accounts.`);
    }
    throw new AppError(401, 'LOGIN_FAILED', 'Email or password is incorrect');
  }
  attempts.delete(key);
  setLoginCookie(res, user);
  // A club account always opens on its club's dashboard, unless it was sent to log in from a management page.
  let redirect = safeNext(body.next);
  if (user.role === 'club' && user.club_id && !redirect.startsWith('/manage')) redirect = `/manage/${user.club_id}`;
  res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role }, redirect });
});

router.post('/api/auth/logout', (req, res) => {
  clearLoginCookie(res);
  res.json({ ok: true });
});

module.exports = router;
module.exports.safeNext = safeNext;

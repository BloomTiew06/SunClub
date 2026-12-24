'use strict';
const jwt = require('jsonwebtoken');
const config = require('../config');
const db = require('../db');
const logger = require('../lib/logger');
const { AppError, forbidden } = require('../lib/errors');

const COOKIE = 'sunclub_token';
const DAY_MS = 24 * 60 * 60 * 1000;

function setLoginCookie(res, user) {
  const token = jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { algorithm: 'HS256', expiresIn: '24h' });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: DAY_MS,
    secure: false, // the ALB serves HTTP only (design doc 11)
  });
}

function clearLoginCookie(res) {
  res.clearCookie(COOKIE, { httpOnly: true, sameSite: 'lax', path: '/' });
}

const isDbDown = (err) => ['ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'PROTOCOL_CONNECTION_LOST', 'PROTOCOL_SEQUENCE_TIMEOUT', 'EHOSTUNREACH'].includes(err.code);

// Reads the cookie on every request. The token says who the user is; what they may do
// is looked up in the database here, so removing a club admin takes effect at once.
async function loadUser(req, res, next) {
  req.user = null;
  const token = req.cookies?.[COOKIE];
  if (!token) return next();
  let claims;
  try {
    claims = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    clearLoginCookie(res);
    req.sessionExpired = true;
    return next();
  }
  try {
    const user = await db.one('SELECT id, name, email, role, club_id AS clubId FROM users WHERE id = ?', [claims.sub]);
    if (!user) {
      clearLoginCookie(res);
      return next();
    }
    const clubs = await db.query(
      'SELECT c.id, c.name FROM club_admins ca JOIN clubs c ON c.id = ca.club_id WHERE ca.user_id = ? ORDER BY c.name',
      [user.id]);
    req.user = { ...user, adminClubs: clubs };
  } catch (err) {
    if (!isDbDown(err)) return next(err);
    // Database unreachable: fall back to the signed token so /health/deep can still report it.
    logger.warn({ requestId: req.id, err: err.code }, 'user lookup failed; using token claims');
    req.user = { id: claims.sub, role: claims.role, clubId: null, name: '', email: '', adminClubs: [], fromToken: true };
  }
  next();
}

function requireAuth(req, res, next) {
  if (req.user) return next();
  next(new AppError(401, 'UNAUTHENTICATED', 'Log in to continue.'));
}

function requireRole(role) {
  return (req, res, next) => {
    if (!req.user) return next(new AppError(401, 'UNAUTHENTICATED', 'Log in to continue.'));
    if (req.user.role !== role) return next(forbidden('Only the platform admin can do that.'));
    next();
  };
}

// Checked against club_admins on every call. clubId always comes from the record being
// read or changed, never from the request body.
async function isClubAdmin(userId, clubId) {
  const row = await db.one('SELECT 1 AS ok FROM club_admins WHERE user_id = ? AND club_id = ?', [userId, clubId]);
  return Boolean(row);
}

// The club's owner: its own club account, or the platform admin. Only the owner appoints and
// removes admins and edits the club profile. Appointed admins run events, merch, orders and check-in.
function isClubOwner(user, clubId) {
  return Boolean(user) && ((user.role === 'club' && Number(user.clubId) === Number(clubId)) || user.role === 'platform_admin');
}
const canAppoint = isClubOwner;

// Club accounts manage a club; they do not register, order or join clubs like a student.
function assertPersonalAccount(user, action) {
  if (user && user.role === 'club') {
    throw new AppError(403, 'CLUB_ACCOUNT', `Club accounts cannot ${action}. Log in with a personal account to do that.`);
  }
}

async function assertClubAdmin(user, clubId) {
  if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Log in to continue.');
  if (!(await isClubAdmin(user.id, clubId))) throw forbidden();
}

// Route middleware form, for routes whose :clubId param is the club itself.
function requireClubAdmin(param = 'clubId') {
  return async (req, res, next) => {
    try {
      await assertClubAdmin(req.user, Number(req.params[param]));
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = {
  COOKIE, setLoginCookie, clearLoginCookie, loadUser, requireAuth, requireRole, isClubAdmin, assertClubAdmin, requireClubAdmin,
  canAppoint, isClubOwner, assertPersonalAccount,
};

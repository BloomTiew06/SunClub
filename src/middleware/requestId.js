'use strict';
const crypto = require('node:crypto');

// A short ID shown to the user on errors and written on every log line for that request.
module.exports = function requestId(req, res, next) {
  req.id = `r-${crypto.randomBytes(3).toString('hex')}`;
  res.setHeader('X-Request-Id', req.id);
  next();
};

'use strict';
// One JSON line per event on stdout. pm2 writes stdout to LOG_FILE,
// which the CloudWatch agent ships to /sunclub/app.
const pino = require('pino');
const config = require('../config');

const logger = pino({
  level: config.isTest ? 'silent' : process.env.LOG_LEVEL || 'info',
  base: undefined,
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: { level: (label) => ({ level: label }) },
  redact: {
    paths: ['password', '*.password', 'token', '*.token', 'cookie', '*.cookie', 'url', '*.url', 'fields', '*.fields'],
    censor: '[redacted]',
  },
});

module.exports = logger;

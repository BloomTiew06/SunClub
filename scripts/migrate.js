'use strict';
const config = require('../src/config');
const { migrate } = require('../src/migrate');

config.load()
  .then(() => migrate())
  .then(() => { console.log('Migrations applied.'); process.exit(0); })
  .catch((err) => { console.error(err.message); process.exit(1); });

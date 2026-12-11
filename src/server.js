'use strict';
const config = require('./config');
const logger = require('./lib/logger');
const instance = require('./lib/instance');
const db = require('./db');
const { migrate } = require('./migrate');

let server;
let shuttingDown = false;

async function start() {
  await config.load();
  await instance.load();
  await migrate();
  const { createApp } = require('./app');
  const app = createApp();
  server = app.listen(config.port, () => {
    logger.info({ port: config.port, instanceId: instance.instanceId, az: instance.az, env: config.env }, 'SunClub listening');
    // A plain, clickable link for local development. Production keeps JSON-only logs for CloudWatch.
    if (!config.isProd) console.log(`\n  SunClub is running at http://localhost:${config.port}\n`);
  });
  // Longer than the ALB's 60-second idle timeout, so the ALB always closes idle connections first.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
}

// Stop accepting connections, finish requests in progress, close the pool, exit. Force exit after 10 s.
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'shutting down');
  const force = setTimeout(() => {
    logger.error('shutdown took longer than 10 seconds; forcing exit');
    process.exit(1);
  }, 10_000);
  force.unref();
  const finish = async () => {
    try {
      await db.close();
    } catch (err) {
      logger.warn({ err }, 'error closing database pool');
    }
    logger.info('shutdown complete');
    process.exit(0);
  };
  if (!server) return finish();
  server.close(finish);
  server.closeIdleConnections();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  logger.fatal({ err: reason }, 'unhandled promise rejection; exiting so pm2 restarts the app');
  process.exit(1);
});

start().catch((err) => {
  logger.fatal({ err }, 'start-up failed');
  process.exit(1);
});

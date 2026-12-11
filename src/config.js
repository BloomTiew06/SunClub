'use strict';
// Reads settings once at start-up.
// Production: plain settings from env vars set by the launch template,
// secrets from Parameter Store (SecureString) under PARAM_PREFIX.
// Development: everything from .env.
const fs = require('node:fs');
const path = require('node:path');

const envFile = path.join(__dirname, '..', '.env');
if (process.env.NODE_ENV !== 'production' && fs.existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const env = process.env;
const isProd = env.NODE_ENV === 'production';

const config = {
  env: env.NODE_ENV || 'development',
  isProd,
  isTest: env.NODE_ENV === 'test',
  port: Number(env.PORT || 3000),
  region: env.AWS_REGION || 'us-east-1',
  bucket: env.S3_BUCKET,
  s3Endpoint: env.S3_ENDPOINT || null, // local emulator only; never set in production
  paramPrefix: env.PARAM_PREFIX || '/sunclub',
  logFile: env.LOG_FILE || null,
  db: {
    host: env.DB_HOST || '127.0.0.1',
    port: Number(env.DB_PORT || 3306),
    database: env.DB_NAME || 'sunclub',
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    // TLS is on in production unless explicitly turned off.
    ssl: env.DB_SSL ? env.DB_SSL === 'true' : isProd,
  },
  jwtSecret: env.JWT_SECRET,
  timeZone: 'Asia/Kuala_Lumpur',
};

async function readParameters() {
  const { SSMClient, GetParametersCommand } = require('@aws-sdk/client-ssm');
  const ssm = new SSMClient({ region: config.region });
  const names = ['db/username', 'db/password', 'jwt-secret'].map((n) => `${config.paramPrefix}/${n}`);
  const out = await ssm.send(new GetParametersCommand({ Names: names, WithDecryption: true }));
  if (out.InvalidParameters && out.InvalidParameters.length) {
    throw new Error(`Missing parameters in Parameter Store: ${out.InvalidParameters.join(', ')}`);
  }
  const byName = Object.fromEntries(out.Parameters.map((p) => [p.Name, p.Value]));
  config.db.user = byName[names[0]];
  config.db.password = byName[names[1]];
  config.jwtSecret = byName[names[2]];
}

// Called once by server.js before anything connects.
async function load() {
  if (isProd) await readParameters();
  const missing = [];
  if (!config.bucket) missing.push('S3_BUCKET');
  if (!config.db.user) missing.push('DB_USER (or /sunclub/db/username)');
  if (!config.jwtSecret) missing.push('JWT_SECRET (or /sunclub/jwt-secret)');
  if (missing.length) throw new Error(`Missing configuration: ${missing.join(', ')}`);
  if (config.jwtSecret.length < 32) throw new Error('JWT secret must be at least 32 characters');
  return config;
}

module.exports = config;
module.exports.load = load;

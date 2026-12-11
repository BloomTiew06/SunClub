// pm2 settings. Start with: npm ci --omit=dev && pm2 start ecosystem.config.js
// The app writes one JSON line per request to stdout; pm2 appends stdout and stderr to LOG_FILE,
// which the CloudWatch agent ships to /sunclub/app (14-day retention).
const LOG_FILE = process.env.LOG_FILE || '/var/log/sunclub/app.log';

module.exports = {
  apps: [
    {
      name: 'sunclub',
      script: 'src/server.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_restarts: 20,
      restart_delay: 2000,
      kill_timeout: 11000, // the app force-exits after 10 s of graceful shutdown
      out_file: LOG_FILE,
      error_file: LOG_FILE,
      merge_logs: true,
      time: false, // lines are already JSON with their own timestamp
      env: {
        NODE_ENV: process.env.NODE_ENV || 'production',
      },
    },
  ],
};

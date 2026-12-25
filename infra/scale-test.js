'use strict';
// Auto Scaling evidence: keeps CPU busy through the load balancer so the group scales out.
// Every login costs the server one bcrypt check, which is real CPU work.
//
//   node infra/scale-test.js --base http://ALB_DNS_NAME --minutes 12 --workers 40
//   node infra/scale-test.js --base http://ALB_DNS_NAME --minutes 12 --placeholder
//
// Run "npm run seed:loadtest" on one instance first (not needed with --placeholder).
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const base = (opt('base', '') || '').replace(/\/$/, '');
const minutes = Number(opt('minutes', 12));
const workers = Number(opt('workers', 40));
const placeholder = args.includes('--placeholder');
const password = process.env.LOADTEST_PASSWORD || 'loadtest123';
if (!base || !(minutes > 0) || !(workers > 0)) {
  console.error('Usage: node infra/scale-test.js --base http://ALB_DNS_NAME [--minutes 12] [--workers 40] [--placeholder]');
  process.exit(1);
}

const end = Date.now() + minutes * 60_000;
let ok = 0;
let failed = 0;
let times = [];
let lastError = '';

async function once(n) {
  const started = Date.now();
  try {
    const res = placeholder
      ? await fetch(`${base}/burn`, { signal: AbortSignal.timeout(30_000) })
      : await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: `loadtest${(n % 300) + 1}@student.sunclub.test`, password }),
        signal: AbortSignal.timeout(30_000),
      });
    await res.arrayBuffer();
    if (res.ok) ok += 1;
    else { failed += 1; lastError = `HTTP ${res.status}`; }
  } catch (err) {
    failed += 1;
    lastError = err.cause?.code || err.name;
  }
  times.push(Date.now() - started);
}

async function worker(id) {
  for (let n = id; Date.now() < end; n += workers) await once(n);
}

let last = 0;
const report = setInterval(() => {
  times.sort((a, b) => a - b);
  const p95 = times.length ? times[Math.floor(times.length * 0.95)] : 0;
  console.log(`${new Date().toISOString()}  ok=${ok}  failed=${failed}  rate=${((ok - last) / 15).toFixed(1)}/s  p95=${p95} ms${lastError ? `  last error: ${lastError}` : ''}`);
  last = ok;
  times = [];
  lastError = '';
}, 15_000);

Promise.all(Array.from({ length: workers }, (_, i) => worker(i))).then(() => {
  clearInterval(report);
  console.log(`Finished: ${ok} succeeded, ${failed} failed in ${minutes} minutes.`);
});

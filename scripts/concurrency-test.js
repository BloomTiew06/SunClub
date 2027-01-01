'use strict';
// Overbooking test: many students register for the same event at the same moment, across instances.
// Usage: node scripts/concurrency-test.js --event 12 --users 200 --base http://alb-dns-name [--base http://second]
// Logs in loadtest1..N (from seed-loadtest-users.js), then fires every registration at once,
// alternating between the base URLs. Run it 3 times (re-running the seed script in between).
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const bases = args.reduce((acc, a, i) => (a === '--base' ? [...acc, args[i + 1]] : acc), []);
if (!bases.length) bases.push('http://localhost:3000');
const eventId = Number(opt('event'));
const users = Number(opt('users', 200));
const password = process.env.LOADTEST_PASSWORD || 'loadtest123';
if (!eventId) { console.error('Pass --event <id> (printed by npm run seed:loadtest)'); process.exit(1); }

async function login(base, i) {
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `loadtest${i}@student.sunclub.test`, password }),
  });
  if (!res.ok) throw new Error(`login ${i} failed: ${res.status}`);
  return res.headers.get('set-cookie').split(';')[0];
}

async function main() {
  console.log(`Logging in ${users} students...`);
  const cookies = [];
  for (let i = 1; i <= users; i += 20) {
    const batch = [];
    for (let j = i; j < i + 20 && j <= users; j++) batch.push(login(bases[j % bases.length], j));
    cookies.push(...(await Promise.all(batch)));
  }
  console.log(`Firing ${users} registrations at once across ${bases.join(', ')}`);
  const started = Date.now();
  const results = await Promise.all(cookies.map(async (cookie, i) => {
    const base = bases[i % bases.length];
    const res = await fetch(`${base}/api/events/${eventId}/registration`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: '{}',
    });
    const body = await res.json().catch(() => ({}));
    return { status: res.status, code: body.error?.code };
  }));
  const tally = {};
  for (const r of results) {
    const k = r.status === 201 ? '201 ticket' : `${r.status} ${r.code || ''}`.trim();
    tally[k] = (tally[k] || 0) + 1;
  }
  console.log(`Done in ${Date.now() - started} ms`);
  console.table(tally);
  const tickets = tally['201 ticket'] || 0;
  console.log(`Tickets issued: ${tickets}. Check with: SELECT COUNT(*) FROM registrations WHERE event_id = ${eventId} AND status = 'registered';`);
}

main().catch((err) => { console.error(err.message); process.exit(1); });

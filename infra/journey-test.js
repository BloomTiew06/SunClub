'use strict';
// Walks through SunClub as each kind of user, against a running site.
//   ADMIN_PASSWORD=... node infra/journey-test.js http://ALB_DNS_NAME
// journey-test.sh fills in the address and password. It adds test data: run reset-demo.sh afterwards.
const zlib = require('node:zlib');
const base = (process.argv[2] || '').replace(/\/$/, '');
const adminPassword = process.env.ADMIN_PASSWORD;
if (!base || !adminPassword) { console.error('Run infra/journey-test.sh instead'); process.exit(1); }
const run = Date.now().toString(36);
let passed = 0;
let failed = 0;
const servers = new Set();
const check = (name, ok, detail = '') => {
  if (ok) passed += 1; else failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

class Browser {
  async go(method, path, body, redirect = 'manual') {
    const res = await fetch(base + path, {
      method, redirect,
      headers: { ...(this.cookie ? { Cookie: this.cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0];
    const type = res.headers.get('content-type') || '';
    const text = await res.text();
    const by = text.match(/i-[0-9a-f]{17} in [a-z0-9-]+/);
    if (by) servers.add(by[0]);
    return { status: res.status, location: res.headers.get('location') || '', text, json: type.includes('json') ? JSON.parse(text) : null };
  }
  get(p, redirect) { return this.go('GET', p, undefined, redirect); }
  post(p, b = {}) { return this.go('POST', p, b); }
  patch(p, b) { return this.go('PATCH', p, b); }
  del(p) { return this.go('DELETE', p, {}); }
  async login(email, password) {
    const r = await this.post('/api/auth/login', { email, password });
    if (r.status !== 200) throw new Error(`Login failed for ${email}: ${r.status}`);
    return r;
  }
  async signup(name) {
    const email = `${name.toLowerCase()}-${run}@student.sunclub.test`;
    const r = await this.post('/api/auth/signup', { name: `${name} Test`, email, password: `journey-${run}-${name}` });
    if (r.status >= 300) throw new Error(`Sign-up failed: ${r.status} ${r.text}`);
    this.email = email;
  }
  async upload(purpose, recordId, bytes, contentType) {
    const r = await this.post('/api/uploads/presign', { purpose, recordId, contentType, size: bytes.length });
    if (!r.json?.upload) return { status: r.status };
    const form = new FormData();
    for (const [k, v] of Object.entries(r.json.upload.fields)) form.append(k, v);
    form.append('file', new Blob([bytes], { type: contentType }));
    const res = await fetch(r.json.upload.url, { method: 'POST', body: form });
    return { status: res.status, key: r.json.upload.key };
  }
}

// A small valid PNG.
function png() {
  const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const part = (t, d) => { const n = Buffer.alloc(4); n.writeUInt32BE(d.length); const b = Buffer.concat([Buffer.from(t), d]); const e = Buffer.alloc(4); e.writeUInt32BE(crc(b)); return Buffer.concat([n, b, e]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(8, 0); head.writeUInt32BE(8, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), part('IHDR', head), part('IDAT', zlib.deflateSync(Buffer.alloc(8 * 25, 90))), part('IEND', Buffer.alloc(0))]);
}

async function main() {
  const visitor = new Browser(); const aina = new Browser(); const ben = new Browser(); const chloe = new Browser();
  const stc = new Browser(); const susc = new Browser(); const admin = new Browser();
  let r;

  console.log('Visitor');
  check('Home, clubs and event pages open', (await Promise.all(['/', '/clubs', '/events/1'].map((p) => visitor.get(p)))).every((x) => x.status === 200));
  check('Tickets page asks for login', (await visitor.get('/me/tickets')).location.startsWith('/login'));
  check('Unknown page returns 404', (await visitor.get('/no-such-page')).status === 404);

  console.log('Student');
  r = await visitor.post('/api/auth/signup', { name: 'X', email: `x-${run}@student.sunclub.test`, password: 'short' });
  check('Weak password refused', r.status === 400);
  await aina.signup('Aina'); await ben.signup('Ben'); await chloe.signup('Chloe');
  check('Three students sign up', true);
  check('Wrong password refused', (await new Browser().post('/api/auth/login', { email: aina.email, password: 'wrong-password' })).status === 401);
  check('Student joins a club', (await aina.post('/api/clubs/1/membership')).json?.member === true);

  console.log('Club account');
  r = await stc.login('stc@sunclub.test', 'sunclub123');
  check('Club login opens its dashboard', r.json.redirect === '/manage/1');
  await susc.login('susc@sunclub.test', 'sunclub123');
  r = await stc.post('/api/clubs/1/events', { title: `Journey ${run}`, description: 'Test event', venue: 'Lab 1', startTime: '2027-02-20T14:00', capacity: 2 });
  const event = r.json?.event?.id;
  check('Club creates a draft event', r.status === 201 && Boolean(event));
  check('Students cannot see the draft', (await visitor.get(`/events/${event}`)).status === 404);
  const picture = png();
  const poster = await stc.upload('event_poster', event, picture, 'image/png');
  r = await stc.patch(`/api/events/${event}`, { posterKey: poster.key, status: 'published' });
  check('Poster uploads to S3 and the event is published', poster.status === 204 && r.status === 200);
  r = await visitor.get(`/files/event-poster/${event}`);
  const shown = r.location ? Buffer.from(await (await fetch(r.location)).arrayBuffer()) : Buffer.alloc(0);
  check('Visitors can see the poster', shown.equals(picture));

  console.log('Registration and check-in');
  const a = await aina.post(`/api/events/${event}/registration`);
  const b = await ben.post(`/api/events/${event}/registration`);
  check('Two students register', a.status === 201 && b.status === 201);
  r = await aina.post(`/api/events/${event}/registration`);
  check('Registering twice returns the same ticket', r.json?.registration?.ticketCode === a.json.registration.ticketCode);
  r = await chloe.post(`/api/events/${event}/registration`);
  check('Third student is told the event is full', r.status === 409 && r.json.error.code === 'EVENT_FULL');
  r = await aina.get(`/files/ticket/${a.json.registration.id}`);
  const qr = r.location ? Buffer.from(await (await fetch(r.location)).arrayBuffer()) : Buffer.alloc(0);
  check('QR ticket is stored in S3', qr.subarray(1, 4).toString() === 'PNG', `${qr.length} bytes`);
  check("Another student cannot open it", [403, 404].includes((await ben.get(`/files/ticket/${a.json.registration.id}`)).status));
  check('Cancelling frees the seat', (await ben.del(`/api/events/${event}/registration`)).status === 200 && (await chloe.post(`/api/events/${event}/registration`)).status === 201);
  const code = a.json.registration.ticketCode;
  r = await stc.post('/api/clubs/1/scan', { code, eventId: event });
  check('Ticket checks in once', r.status === 200 && r.json.already === false);
  r = await stc.post('/api/clubs/1/scan', { code, eventId: event });
  check('Second scan is flagged as already used', r.json?.already === true);
  check("Another club cannot scan it", (await susc.post('/api/clubs/2/scan', { code })).status >= 400);

  console.log('Merchandise');
  r = await stc.post('/api/clubs/1/merch', { name: `Shirt ${run}`, price: 30, sizes: 'S,M', openUntil: '2027-02-20T14:00' });
  const item = r.json?.item?.id;
  check('Club adds an item', r.status === 201);
  r = await aina.post(`/api/merch/${item}/orders`, { size: 'M', quantity: 2 });
  const order = r.json?.order?.id;
  check('Server works out the total', r.json?.order?.total === '60.00', `RM ${r.json?.order?.total}`);
  check('Order cannot be approved without proof', (await stc.post(`/api/orders/${order}/approve`)).status === 409);
  let proof = await aina.upload('payment_proof', order, Buffer.from('not really an image'), 'image/png');
  r = await aina.post(`/api/orders/${order}/proof`, { key: proof.key });
  check('Fake image is caught and refused', r.status >= 400, `HTTP ${r.status}`);
  proof = await aina.upload('payment_proof', order, picture, 'image/png');
  check('Real proof is accepted', (await aina.post(`/api/orders/${order}/proof`, { key: proof.key })).status === 200);
  check('Club rejects with a reason', (await stc.post(`/api/orders/${order}/reject`, { reason: 'Amount does not match' })).status === 200);
  check('Student sees the reason', (await aina.get(`/orders/${order}`)).text.includes('Amount does not match'));
  proof = await aina.upload('payment_proof', order, picture, 'image/png');
  await aina.post(`/api/orders/${order}/proof`, { key: proof.key });
  check('Student resubmits and the club approves', (await stc.post(`/api/orders/${order}/approve`)).status === 200);
  check('Pickup is marked as collected', (await stc.post('/api/clubs/1/scan', { code: `SC${order}` })).json?.already === false);
  r = await stc.get(`/api/merch/${item}/orders.csv`, 'follow');
  check('Supplier CSV has the order', r.text.includes(aina.email));

  console.log('Permissions');
  check('Club account cannot register as a student', (await stc.post(`/api/events/${event}/registration`)).status === 403);
  check("Club cannot open another club's pages", (await stc.get('/manage/2')).status === 403);
  check('Student cannot open club pages', (await ben.get('/manage/1')).status === 403);
  r = await stc.post('/api/clubs/1/committee', { email: ben.email });
  const benId = r.json?.member?.id;
  check('Club appoints a student as admin', r.status === 201 && (await ben.get('/manage/1')).status === 200);
  check('Admin cannot edit the club profile', (await ben.get('/manage/1/profile')).status === 403);
  check('Removed admin loses access at once', (await stc.del(`/api/clubs/1/committee/${benId}`)).status === 200 && (await ben.get('/manage/1')).status === 403);

  console.log('Platform admin');
  await admin.login('admin@sunclub.test', adminPassword);
  check('Creates a club', (await admin.post('/api/admin/clubs', { name: `Club ${run}`, description: 'Test', paymentInfo: 'Test' })).status === 201);
  r = await admin.get('/health/deep');
  check('Health check reaches the database and S3', r.json?.status === 'ok', r.json ? `database ${r.json.checks.database.ms} ms, S3 ${r.json.checks.storage.ms} ms` : '');
  check('Student cannot open the admin page', (await aina.get('/admin')).status === 403);
  check('Injection attempt in login is refused', (await new Browser().post('/api/auth/login', { email: "admin@sunclub.test' OR '1'='1", password: 'x' })).status >= 400);

  console.log(`\n${passed} passed, ${failed} failed. Pages were served by: ${[...servers].join('; ') || 'one local server'}`);
  process.exitCode = failed ? 1 : 0;
}
main().catch((err) => { console.error(err); process.exit(1); });

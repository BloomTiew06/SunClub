'use strict';
// Proves the app servers, S3 and the database work together, using the same steps as the browser.
//   node infra/storage-test.js http://ALB_DNS_NAME
// Uses the public demo accounts from the project README and leaves one test order behind.
const base = (process.argv[2] || '').replace(/\/$/, '');
if (!base) { console.error('Usage: node infra/storage-test.js http://ALB_DNS_NAME'); process.exit(1); }

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

async function login(email, password) {
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(`Login failed for ${email}: ${res.status}`);
  return res.headers.get('set-cookie').split(';')[0];
}
const get = (path, cookie, redirect = 'manual') => fetch(base + path, { headers: { Cookie: cookie }, redirect });
const post = (path, cookie, body) => fetch(base + path, {
  method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body),
});

async function main() {
  const student = await login('loadtest1@student.sunclub.test', process.env.LOADTEST_PASSWORD || 'loadtest123');
  const other = await login('loadtest2@student.sunclub.test', process.env.LOADTEST_PASSWORD || 'loadtest123');
  const club = await login('stc@sunclub.test', 'sunclub123');

  let res = await post('/api/merch/1/orders', student, { size: 'M', quantity: 1 });
  const { order } = await res.json();
  check('Order saved in the database', res.status === 201, `order ${order?.id}`);

  const pdf = Buffer.from('%PDF-1.4\n% SunClub storage test\n%%EOF\n');
  res = await post('/api/uploads/presign', student, {
    purpose: 'payment_proof', recordId: order.id, contentType: 'application/pdf', size: pdf.length,
  });
  const { upload } = await res.json();
  check('App server issues a presigned upload', res.ok);

  const send = (type, body) => {
    const form = new FormData();
    for (const [k, v] of Object.entries(upload.fields)) form.append(k, k === 'Content-Type' ? type : v);
    form.append('file', new Blob([body], { type }), 'proof.pdf');
    return fetch(upload.url, { method: 'POST', body: form });
  };
  res = await send('text/html', '<p>not a proof</p>');
  check('S3 refuses a different file type', res.status === 403, `HTTP ${res.status}`);
  res = await send('application/pdf', pdf);
  check('File uploaded straight to S3', res.ok, `HTTP ${res.status}`);

  res = await post(`/api/orders/${order.id}/proof`, student, { key: upload.key });
  check('App confirms the file and saves its key', res.ok);

  res = await get(`/files/proof/${order.id}`, student);
  const link = res.headers.get('location');
  check('Student gets a presigned link', res.status === 302);
  const back = link ? Buffer.from(await (await fetch(link)).arrayBuffer()) : Buffer.alloc(0);
  check('Downloaded file matches the upload', back.equals(pdf), `${back.length} bytes`);
  res = link ? await fetch(link.split('?')[0]) : { status: 0 };
  check('Same file without the signature is refused', res.status === 403, `HTTP ${res.status}`);
  res = await get(`/files/proof/${order.id}`, other);
  check('Another student cannot open it', [403, 404].includes(res.status), `HTTP ${res.status}`);

  res = await post(`/api/orders/${order.id}/approve`, club, {});
  check('Club account approves the order', res.ok);
  res = await get('/api/merch/1/orders.csv', club, 'follow');
  const csv = await res.text();
  check('CSV export contains the order', res.ok && csv.includes('loadtest1@student.sunclub.test'), `${csv.trim().split('\n').length - 1} rows`);
  res = await get('/manage/2/orders', club);
  check("Club account cannot open another club's orders", res.status === 403, `HTTP ${res.status}`);

  console.log(failed ? `${failed} FAILED` : 'All passed');
  process.exitCode = failed ? 1 : 0;
}
main().catch((err) => { console.error(err.message); process.exit(1); });

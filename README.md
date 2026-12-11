# SunClub

Clubs, events and merch for Sunway students in one website. A student signs up, registers for an event, gets a QR ticket, orders merch and uploads a payment proof. A club committee publishes events, reviews proofs, checks people in and exports CSVs.

One Node.js process serves both the pages (EJS) and the JSON API. It runs on EC2 behind the ALB with pm2, stores data in RDS MySQL and files in a private S3 bucket. Instances hold no data or sessions, so any instance can serve any request.

## Run it locally

You need Node.js 22 and Docker.

```bash
docker run -d --name sunclub-mysql -e MYSQL_ROOT_PASSWORD=devroot -e MYSQL_DATABASE=sunclub -p 3306:3306 mysql:8.0
```

```bash
cp .env.example .env
```

Fill in `.env`. For S3, either paste the temporary credentials from the Learner Lab "AWS Details" panel and set `S3_BUCKET` to a real bucket, or point `S3_ENDPOINT` at a local S3 emulator (only used in development; never set it on EC2).

```bash
npm install
```

```bash
npm run seed
```

```bash
npm run dev
```

Open http://localhost:3000. Migrations run automatically on start.

### Demo accounts (password `sunclub123`)

| Who | Email |
| --- | --- |
| Platform admin | admin@sunclub.test |
| Sunway Art & Craft Club committee | sacc@sunclub.test |
| AWS Student Builder Group committee | awsbuilders@sunclub.test |
| GDGoC committee | gdgoc@sunclub.test |
| Student with a ticket and orders | yinger@student.sunclub.test |

Set `ADMIN_PASSWORD` when running `npm run seed` on a shared deployment so the platform admin does not keep the demo password.

## Tests

The tests need MySQL and S3 (or the emulator) from `.env`. They create and reset a separate `sunclub_test` database.

```bash
npm test
```

30 tests cover every P0 acceptance check that can run without AWS: login and cookies (A1, A2), role checks (A3), drafts (E1), the capacity race (E2), duplicate registration (E3), QR in S3 (E4), cancel (E5), server-side totals and closing dates (M2), presigned upload with HeadObject and file-signature checks (M3), approve and reject (M4), CSV exports (X1), health (H1), private file access (F1), plus check-in and pickup (P1-1, P1-3).

### Concurrency proof (E2, success measure "200 for 80")

```bash
npm run seed:loadtest
```

```bash
node scripts/concurrency-test.js --event <id printed above> --users 200 --base http://<alb-dns-name>
```

Pass `--base` twice to alternate between two addresses. Locally, with two instances on ports 3000 and 3001 sharing one database, 3 runs out of 3 gave exactly 80 tickets and 120 "This event is full", with no 5xx.

## Deploy contract (Section 6 of the build spec)

### Start command

```bash
npm ci --omit=dev && pm2 start ecosystem.config.js
```

pm2 writes the app's JSON log lines to `LOG_FILE` for the CloudWatch agent (`/sunclub/app`, 14 days).

### Environment variables (launch template user data)

| Variable | Example |
| --- | --- |
| NODE_ENV | production |
| PORT | 3000 |
| AWS_REGION | us-east-1 |
| S3_BUCKET | sunclub-files-[suffix] |
| DB_HOST | [RDS endpoint] |
| DB_NAME | sunclub |
| PARAM_PREFIX | /sunclub |
| LOG_FILE | /var/log/sunclub/app.log |

In production the app reads `/sunclub/db/username`, `/sunclub/db/password` and `/sunclub/jwt-secret` (all SecureString) from Parameter Store at start-up, and connects to RDS over TLS using the RDS CA bundle that ships with mysql2. Start-up fails with a clear message if any of them is missing.

### S3 CORS rule (XK)

Browsers upload straight to S3, so the bucket needs this rule. `*` is safe because every upload still needs a valid signed policy; replace it with the ALB address if you prefer to update it each session.

```json
[
  { "AllowedMethods": ["POST", "GET"], "AllowedOrigins": ["*"], "AllowedHeaders": ["*"], "MaxAgeSeconds": 3000 }
]
```

### What the app gives the ALB

- `GET /health` returns `{"status":"ok"}` in a few milliseconds and never touches the database.
- On SIGTERM it stops taking connections, finishes requests in progress, closes the pool and exits, forced after 10 seconds.
- Keep-alive timeout is 65 seconds, longer than the ALB's 60-second idle timeout.
- Migrations take a MySQL `GET_LOCK`, so instances booting together never both create tables.

## Where things are

```text
src/server.js          start, migrations, graceful shutdown
src/app.js             Express setup, security headers, logging, routes
src/config.js          env vars, Parameter Store
src/db.js              mysql2 pool, 5-second query timeout, transaction helper
src/s3.js              presigned POST and GET, HeadObject, put
src/middleware/        request ID, auth and role checks, error handler
src/routes/            one file per area (auth, events, registrations, clubs, merch, orders, uploads, files, exports, manage, admin, health)
src/services/          registration transaction, orders, QR, CSV, upload rules
src/views/             EJS pages and partials
public/                CSS, upload.js (presigned upload), scanner.js (check-in)
db/migrations/         001_init.sql
db/seed.sql            demo data
scripts/               migrate, seed, seed-loadtest-users, concurrency-test
test/                  node:test + supertest
```

## Changes and additions to record in the final report

These go beyond the design document, as the build spec asks to note them.

1. `clubs.payment_info` column: where students send merch payments, shown on each order. The order screen needs it and nothing else held it.
2. Orders are numbered from 1001, so references read like `SC1042`. The reference is the DuitNow payment reference and the pickup code.
3. All four P1 items are built: QR check-in, "Served by" footer, merch pickup, login rate limit (10 failed attempts per 15 minutes per IP and email, per instance).
4. Uploads are checked by their first bytes as well as their declared type, in the browser before upload and on the server after it. A file that fails is deleted from S3.
5. Every database query times out after 5 seconds, and `/health/deep` gives each check at most 4 seconds, so a hung database gives a 503 instead of a hung instance.
6. Live camera scanning needs HTTPS, which the ALB does not have. On HTTP the check-in page scans a photo taken with the phone camera instead, and typing the code always works.
7. CSV cells that start with `=`, `+`, `-` or `@` are prefixed with `'` so a spreadsheet does not run them as formulas.
8. `S3_ENDPOINT` lets development use a local S3 emulator. It is unset in production.

# SunClub: Handoff for the AWS Deployment

This document is for the team member deploying SunClub on AWS. The application itself is complete. Every feature in the build specification is implemented and tested, and the code needs no changes to run on AWS. The remaining work is to create the infrastructure and supply the settings described below.

## 1. Status

| Area | Status |
| --- | --- |
| P0 features (A1 to A3, C1, E1 to E5, M1 to M4, X1, D1, H1, F1) | Complete |
| P1 features (check-in scanner, "Served by" footer, pickup collected, login rate limit) | Complete |
| Additions after the specification (club accounts, appointed club admins, laptop layouts) | Complete |
| Automated tests (`npm test`) | 45 of 45 pass |
| Production simulation (two instances under pm2, emulated S3 and Parameter Store) | Passed, see section 7 |

## 2. What AWS must provide

### 2.1 Amazon RDS for MySQL

- Engine: MySQL 8.0 or later.
- The database named in `DB_NAME` is created automatically on first start if it does not exist. Tables are created by the built-in migrations, which run on every start and use a lock, so two instances starting together is safe.
- TLS is used automatically in production (the `Amazon RDS` certificate profile). No certificate file is needed.
- Security group: allow port 3306 from the EC2 security group only.

### 2.2 Systems Manager Parameter Store

Create three SecureString parameters. In production, the app reads secrets only from here, never from files.

| Name | Value |
| --- | --- |
| `/sunclub/db/username` | RDS master username |
| `/sunclub/db/password` | RDS master password |
| `/sunclub/jwt-secret` | A long random string, for example the output of `openssl rand -hex 32` |

The app refuses to start if any of the three is missing, and logs which one.

### 2.3 Amazon S3

- One private bucket (Block Public Access left on). Folders used by the app: `posters/`, `merch/`, `payments/`, `tickets/`, `exports/`.
- Browsers upload directly to S3 with presigned POST, so the bucket needs this CORS rule:

```json
[
  { "AllowedMethods": ["POST", "GET"], "AllowedOrigins": ["*"], "AllowedHeaders": ["*"], "MaxAgeSeconds": 3000 }
]
```

`AllowedOrigins` can be narrowed to the load balancer URL once it is known.

### 2.4 IAM (LabInstanceProfile)

The EC2 instances need permission for:

- `ssm:GetParameters` on `/sunclub/*` (and `kms:Decrypt` for the default key, which LabRole normally has).
- `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject` on the bucket's objects, and `s3:ListBucket` on the bucket. The `/health/deep` check uses HeadBucket, which needs `s3:ListBucket`.
- CloudWatch agent permissions, if the agent is used for logs.

The app never uses access keys in production. It relies on the instance profile.

### 2.5 EC2 instances

- Amazon Linux 2023, Node.js 22 or later, and pm2 (`npm install -g pm2`).
- Security group: allow port 3000 from the load balancer's security group only.
- The log directory in `LOG_FILE` (default `/var/log/sunclub`) must exist and be writable by the user that runs pm2.
- IMDSv2 must be enabled (the default). The app reads the instance ID and Availability Zone from it for the "Served by" footer and `/health`.

Environment variables for each instance:

| Variable | Value |
| --- | --- |
| NODE_ENV | production |
| PORT | 3000 |
| AWS_REGION | us-east-1 |
| S3_BUCKET | the bucket name |
| DB_HOST | the RDS endpoint |
| DB_NAME | sunclub |
| PARAM_PREFIX | /sunclub |
| LOG_FILE | /var/log/sunclub/app.log |

Start command, from the project folder:

```bash
npm ci --omit=dev && pm2 start ecosystem.config.js
```

### 2.6 Application Load Balancer

- Target group: HTTP on port 3000.
- Health check path: `/health`. It answers 200 within a few milliseconds and does not touch the database, so a slow database never takes every instance out of service.
- `/health/deep` checks the database and S3, and is meant for manual checks and evidence, not for the load balancer.
- Login sessions use a signed cookie, so stickiness is not needed. A login on one instance is accepted by every other instance.

## 3. Example user data script

This script has not been run on a real EC2 instance. Adjust the bucket name, RDS endpoint and repository URL before use.

```bash
#!/bin/bash
set -e
dnf install -y nodejs22 git
alternatives --set node /usr/bin/node-22 || true
npm install -g pm2
mkdir -p /var/log/sunclub /opt/sunclub
chown ec2-user:ec2-user /var/log/sunclub /opt/sunclub

cat > /etc/profile.d/sunclub.sh <<'EOF'
export NODE_ENV=production
export PORT=3000
export AWS_REGION=us-east-1
export S3_BUCKET=sunclub-files-REPLACE
export DB_HOST=REPLACE.rds.amazonaws.com
export DB_NAME=sunclub
export PARAM_PREFIX=/sunclub
export LOG_FILE=/var/log/sunclub/app.log
EOF

sudo -u ec2-user bash -lc '
  git clone REPLACE_REPOSITORY_URL /opt/sunclub
  cd /opt/sunclub
  npm ci --omit=dev
  pm2 start ecosystem.config.js
  pm2 save
'
env PATH=$PATH pm2 startup systemd -u ec2-user --hp /home/ec2-user
```

**The GitHub repository is private.** `git clone` on EC2 will fail without credentials. Choose one of these:

1. Make the repository public for the duration of the assignment.
2. Add a read-only deploy key and give it to the instance.
3. Upload a copy of the project to S3 (without `node_modules` and `.env`) and download it in the user data with `aws s3 cp`.

## 4. Demo data

Run once, from any instance, after the first deployment:

```bash
ADMIN_PASSWORD='choose-a-strong-password' npm run seed
```

This loads the clubs, events, merchandise and demo accounts listed in the README. All demo accounts use the password `sunclub123`, except the platform admin (`admin@sunclub.test`), whose password comes from `ADMIN_PASSWORD`. The seed refuses to run twice, so it cannot create duplicates.

## 5. Load test (E2 evidence)

```bash
npm run seed:loadtest
```

This creates 300 test students and one event with 80 seats, and prints the event ID. Then, from any machine:

```bash
node scripts/concurrency-test.js --event EVENT_ID --users 200 --base http://ALB_DNS_NAME
```

Expected result: exactly 80 registrations succeed and 120 receive `EVENT_FULL`. Run it three times, running `npm run seed:loadtest` again between runs.

## 6. First deployment checklist

| Check | How | Expected |
| --- | --- | --- |
| Instances healthy | Target group in the console | All targets healthy |
| Both instances serve traffic | Refresh any page and read the "Served by" footer | Instance ID and AZ change between refreshes |
| Database and S3 reachable | Open `/health/deep` | `"status":"ok"` with database and S3 both ok |
| Secrets from Parameter Store | Log file on an instance | No secret values appear; app started normally |
| Login works across instances (A2) | Log in, then refresh several times | Stays logged in on every instance |
| Registration and QR ticket (E3, E4) | Log in as the student and register for an event | Ticket page shows a QR code; the image is in `tickets/` in S3 |
| Uploads (E5, M2) | Upload an event poster and a payment proof | Files appear in `posters/` and `payments/` |
| Payment review (M3, M4) | Log in as `stc@sunclub.test` and approve the order | Order status changes to Approved |
| CSV export (X1) | Export attendees from the club dashboard | File downloads and a copy is in `exports/` |
| Access control (F1) | Open another club's manage page as STC | 403 page |
| Logs (D1) | CloudWatch log group, or the log file | One JSON line per request with `requestId`, `instanceId` and `durationMs` |
| Concurrency (E2) | Section 5 | 80 succeed, 120 `EVENT_FULL` |

The check-in camera needs HTTPS. Over plain HTTP the scanner offers a "Scan a photo of the ticket" button instead, which works without HTTPS.

## 7. What has been tested, and what has not

Tested locally, in production mode, against emulated S3 and Parameter Store and a real MySQL server:

- Two instances under pm2 started at the same time on an empty database: only one applied the migrations, and both became healthy.
- Secrets loaded from Parameter Store; logs were JSON only, with no secrets.
- A login on one instance was accepted by the other.
- 200 users registering for 80 seats across both instances, three times: 80 tickets and 120 `EVENT_FULL` every time.
- A full browser run through every feature (52 checks), plus a phone-sized run.
- Database frozen: `/health` still answered in 1 ms; pages and `/health/deep` returned 503 after the timeout; the app recovered once the database returned.
- `pm2 stop` shut the app down cleanly.
- MySQL 8.0, 8.4 and 26.10.

Not tested, because they need a real AWS account:

- The LabInstanceProfile permissions and the real bucket policy.
- TLS to a real RDS instance.
- The CloudWatch agent shipping the log file.
- IMDSv2 on a real instance (locally the footer shows "local").
- The check-in camera over HTTPS.

## 8. Changes from the build specification

These are worth mentioning in the report:

- **Club accounts and club admins.** A new role, `club`, for the club's own login (for example `stc@sunclub.test`). The club account sees only its club's management pages, is greeted with the club's name, and cannot register, order or join clubs. It is the only account that appoints or removes admins (the Admins page) and edits the club profile. Appointed admins use their personal accounts: they keep the student view, get a Manage link, and manage events, merch, orders and check-in. A club can have several admins, and a student can be an admin of several clubs (the Manage page then lists them). Added in migration `002_club_accounts.sql` (`users.club_id`).
- **Payment details per club** (`clubs.payment_info`), shown to students when they pre-order merchandise.
- **Order numbers start at 1001**, so they do not look like test data.
- **Database queries time out after 5 seconds**, so a stuck database returns a clear 503 instead of hanging.
- **The database is created automatically** if it does not exist.
- **Responsive layouts.** Phone, tablet and laptop layouts; the mockups only showed phone screens.
- **Development-only console messages.** The localhost link and failed-login reasons appear only when `NODE_ENV` is not `production`.

## 9. Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| App exits at start with `Missing parameters in Parameter Store` | A Parameter Store name is wrong, or `PARAM_PREFIX` does not match |
| `AccessDeniedException` from SSM | The instance profile lacks `ssm:GetParameters` |
| Pages return 503 after 5 seconds | EC2 cannot reach RDS: check the RDS security group and `DB_HOST` |
| Uploads fail in the browser with a CORS error | The bucket CORS rule is missing |
| Uploads fail with `AccessDenied` | The instance profile lacks S3 permissions for the bucket |
| Targets unhealthy | The app is not listening on port 3000, or the EC2 security group does not allow the load balancer |
| Footer shows "local" | IMDS is disabled or the hop limit is too low |

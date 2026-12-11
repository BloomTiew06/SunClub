# SunClub

SunClub is our Cloud Computing final assignment.

Sunway University clubs run event registrations through Google Forms and Instagram posts, and take merch orders in WhatsApp groups full of payment screenshots. Students miss events because the information is scattered, and committees spend hours matching screenshots to names.

SunClub puts clubs, events and merch in one website. Students see every club's events in one list, register in one tap and get a QR ticket. They can also pre-order club merch and upload their payment receipt. Committees publish events with a seat limit, and review each payment proof before approving or rejecting it. They check people in by scanning tickets and export attendee and order lists as CSV.

The app runs on Amazon EC2 behind an Application Load Balancer, stores data in Amazon RDS (MySQL 8.0) and files in a private Amazon S3 bucket.

## Tech stack

- Node.js 22, Express 5, EJS
- MySQL 8.0 (Amazon RDS in production)
- Amazon S3 for posters, merch photos, QR tickets, payment proofs and CSV exports
- AWS Systems Manager Parameter Store for secrets
- pm2 as the process manager

## Run it locally

You need Node.js 22 and Docker.

1. Start MySQL:

```bash
docker run -d --name sunclub-mysql -e MYSQL_ROOT_PASSWORD=devroot -e MYSQL_DATABASE=sunclub -p 3306:3306 mysql:8.0
```

2. Create your settings file and fill it in. Use the database details above, an S3 bucket name, and the temporary keys from the Learner Lab "AWS Details" panel.

```bash
cp .env.example .env
```

3. Install, load the demo data and start the app:

```bash
npm install
```

```bash
npm run seed
```

```bash
npm run dev
```

4. Open http://localhost:3000.

## Demo accounts

The password for every demo account is `sunclub123`.

| Account | Email |
| --- | --- |
| Sunway Tech Club (STC) committee | stc@sunclub.test |
| Sunway University Student Council (SUSC) committee | susc@sunclub.test |
| Student | tiewyinger@student.sunclub.test |

## Tests

```bash
npm test
```

The tests need MySQL and S3 as set in `.env`. They use a separate `sunclub_test` database.

## Deployment

Start command on each EC2 instance:

```bash
npm ci --omit=dev && pm2 start ecosystem.config.js
```

Environment variables (set by the launch template user data):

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

Parameter Store (SecureString): `/sunclub/db/username`, `/sunclub/db/password`, `/sunclub/jwt-secret`.

S3 CORS rule, needed because browsers upload straight to S3:

```json
[
  { "AllowedMethods": ["POST", "GET"], "AllowedOrigins": ["*"], "AllowedHeaders": ["*"], "MaxAgeSeconds": 3000 }
]
```

The load balancer health check uses `GET /health`.

## Project structure

```text
src/          server, routes, middleware, services and EJS views
public/       CSS and browser scripts
db/           database migrations and demo data
scripts/      migrate, seed and load-test scripts
test/         automated tests
```

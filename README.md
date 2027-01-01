# SunClub

SunClub is a web application developed as the final assignment for the Cloud Computing course.

SunClub brings Sunway University clubs, events and merchandise together in a single website. Students can view upcoming events from every club in one list, register with a single tap and receive a QR ticket. They can also pre-order club merchandise and upload proof of payment. Each club manages its own page through a club account and the club admins it appoints: they publish events with a seat limit, review payment proofs, check attendees in by scanning their tickets, and export attendee and order lists as CSV files.

## Features

| For | Features |
| --- | --- |
| Students | Browse this week's events, all upcoming events or events from joined clubs; join clubs; register and receive a QR ticket; cancel a registration; pre-order merchandise and upload proof of payment; track order status |
| Club accounts and club admins | Dashboard of registrations and orders; create, publish and cancel events with posters; list merchandise with photos and sizes; approve or reject payment proofs; check attendees in and mark merchandise collected with the scanner; export CSV files |
| Club accounts only | Appoint and remove club admins; edit the club profile and payment details |
| Platform admin | Create clubs, set up club accounts and view system health |

## Architecture

| Component | AWS service |
| --- | --- |
| Entry point | Application Load Balancer across two Availability Zones, health check `GET /health` |
| Application | Node.js on Amazon EC2 instances in an Auto Scaling group, run by pm2 |
| Database | Amazon RDS for MySQL |
| Files | Private Amazon S3 bucket for posters, merchandise photos, QR tickets, payment proofs and CSV exports. Browsers upload and download through short-lived presigned links |
| Secrets | AWS Systems Manager Parameter Store (SecureString) |
| Monitoring | Amazon CloudWatch logs, alarms and dashboard, with alerts through Amazon SNS |

Each instance keeps no local state. Logins use a signed cookie that every instance accepts, and seat limits are enforced inside a database transaction, so any instance can serve any request.

## Tech stack

- Node.js 22, Express 5, EJS
- MySQL 8.0 or later
- AWS SDK for JavaScript v3
- pm2 process manager
- AWS CloudFormation for the infrastructure

## Project structure

```text
src/          server, routes, middleware, services and EJS views
public/       CSS, browser scripts and images
db/           database migrations and demo data
scripts/      migrate, seed and load-test scripts
test/         automated tests
infra/        CloudFormation templates and AWS deployment scripts
```

## Running locally

Requirements: Node.js 22 and MySQL 8.0 or later (MySQL Installer for Windows or Docker).

1. Create the settings file:

```bash
cp .env.example .env
```

2. In `.env`, set `DB_USER` and `DB_PASSWORD` to the MySQL login (leave `DB_PASSWORD` empty if the account has no password), then set `S3_BUCKET` and the temporary credentials from the Learner Lab "AWS Details" panel. The `sunclub` database and its tables are created automatically on first start.

3. Install the dependencies, load the demo data and start the application:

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

To reset the demo data, delete the `sunclub` database and run `npm run seed` again.

## Demo accounts

All demo accounts use the password `sunclub123`.

| Account | Email | Notes |
| --- | --- | --- |
| Sunway Tech Club (STC) club account | stc@sunclub.test | |
| Sunway University Student Council (SUSC) club account | susc@sunclub.test | |
| Sunway Photography Society (SPS) club account | sps@sunclub.test | |
| Sunway Music Club (SMC) club account | smc@sunclub.test | |
| Sunway Esports Club (SEC) club account | sec@sunclub.test | |
| John Tan | john@student.sunclub.test | Student with tickets and orders |
| Nur Aisyah Rahman | aisyah@student.sunclub.test | Student, admin of STC and SUSC |
| Muhammad Haziq | haziq@student.sunclub.test | Student, admin of SMC and SEC |
| Daniel Lim | daniel@student.sunclub.test | Student, admin of STC |
| Priya Nair | priya@student.sunclub.test | Student, admin of SPS |

Other students: chloe, arjun, meiling, farah, ethan and hana, each `@student.sunclub.test`.

The demo data includes events from all five clubs, most of them between 2 and 9 January 2027, with a full event, a cancelled event, a draft and a past event with check-ins. Merchandise orders cover every state: awaiting payment, waiting for review, approved, rejected and collected.

### Club accounts and club admins

| | Club account | Club admin |
| --- | --- | --- |
| Who | The club's own login, such as `stc@sunclub.test` | A student appointed by the club account |
| View | Management pages only, greeted with the club's name | The normal student view, plus a Manage link |
| Events, merchandise, orders and check-in | Yes | Yes |
| Appoint and remove admins | Yes | No |
| Edit the club profile | Yes | No |
| Register, order and join clubs | No | Yes |

A club can have several admins, and one student can be an admin of several clubs. To see this, log in as `aisyah@student.sunclub.test` and open **Manage**.

## Tests

```bash
npm test
```

The tests need MySQL and S3 as configured in `.env`, and run against a separate `sunclub_test` database. They cover sign-up and login, access control between students and clubs, registration under concurrent load, QR tickets, merchandise orders and payment proofs, check-in, CSV exports and the health checks.

## Deployment

The CloudFormation templates and the scripts that deploy, start, stop and test SunClub on AWS are described in [infra/README.md](infra/README.md).

Each instance starts the application with:

```bash
npm ci --omit=dev && pm2 start ecosystem.config.js
```

| Environment variable | Example |
| --- | --- |
| NODE_ENV | production |
| PORT | 3000 |
| AWS_REGION | us-east-1 |
| S3_BUCKET | sunclub-files-[suffix] |
| DB_HOST | [RDS endpoint] |
| DB_NAME | sunclub |
| PARAM_PREFIX | /sunclub |
| LOG_FILE | /var/log/sunclub/app.log |

Secrets are read from Parameter Store at start-up: `/sunclub/db/username`, `/sunclub/db/password` and `/sunclub/jwt-secret`. The S3 bucket needs a CORS rule that allows `POST` and `GET`, because browsers upload files to it directly.

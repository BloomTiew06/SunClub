# SunClub

SunClub is a web application developed as the final assignment for the Cloud Computing course.

SunClub brings Sunway University clubs, events and merchandise together in a single website. Students can view upcoming events from every club in one list, register with a single tap and receive a QR ticket. They can also pre-order club merchandise and upload proof of payment. Each club manages its own page through a club account and the club admins it appoints: they publish events with a seat limit, review payment proofs, check attendees in by scanning their tickets, and export attendee and order lists as CSV files.

The application runs on Amazon EC2 behind an Application Load Balancer, stores data in Amazon RDS for MySQL and stores files in a private Amazon S3 bucket.

## Features

| For | Features |
| --- | --- |
| Students | Browse this week's events, all upcoming events or events from joined clubs; join clubs; register and receive a QR ticket; cancel a registration; pre-order merchandise and upload proof of payment; track order status |
| Club accounts and club admins | Dashboard of registrations and orders; create, publish and cancel events with posters; list merchandise with photos and sizes; approve or reject payment proofs; check attendees in and mark merchandise collected with the scanner; export CSV files |
| Club accounts only | Appoint and remove club admins; edit the club profile and payment details |
| Platform admin | Create clubs, set up club accounts and view system health |

## Tech stack

- Node.js 22, Express 5, EJS
- MySQL 8.0 or later (Amazon RDS in production)
- Amazon S3 for posters, merch photos, QR tickets, payment proofs and CSV exports
- AWS Systems Manager Parameter Store for secrets
- pm2 as the process manager

## Running in GitHub Codespaces

This option requires no local installation.

1. On the repository page, select **Code**, then **Codespaces**, then **Create codespace on main**. The codespace starts MySQL 8.0, creates `.env` and installs the dependencies automatically.
2. In `.env`, set `S3_BUCKET` and the temporary credentials from the Learner Lab "AWS Details" panel.
3. Load the demo data and start the application:

```bash
npm run seed
```

```bash
npm run dev
```

4. Open the forwarded port 3000 when Codespaces prompts to open it in a browser.

## Running locally

Requirements: Node.js 22 and MySQL 8.0 or later.

1. Install MySQL with either option:
   - **MySQL Installer for Windows** (MySQL Community Server). Keep port 3306 and note the root password.
   - **Docker**:

```bash
docker run -d --name sunclub-mysql -e MYSQL_ROOT_PASSWORD=devroot -p 3306:3306 mysql:8.0
```

2. Create the settings file:

```bash
cp .env.example .env
```

   In `.env`, set `DB_USER` and `DB_PASSWORD` to the MySQL login (leave `DB_PASSWORD` empty if the root account has no password), then set `S3_BUCKET` and the temporary credentials from the Learner Lab "AWS Details" panel. The `sunclub` database and its tables are created automatically on first start.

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

4. Open the link printed in the terminal, http://localhost:3000.

To reset the demo data, delete the database and load it again. This removes every registration and order made locally. On Windows, replace `mysql` with the full path, such as `"C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe"`.

```bash
mysql -u root -p -e "DROP DATABASE IF EXISTS sunclub"
```

```bash
npm run seed
```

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

The demo data includes events from all five clubs, most of them between 2 and 9 January 2027, with a full event (Acoustic Jam Session), a cancelled event and a draft, a past event with check-ins, and merchandise orders in every state: awaiting payment, waiting for review, approved, rejected and collected. Events created relative to the load date always fall in the coming days.

SunClub has two ways to manage a club:

| | Club account | Club admin |
| --- | --- | --- |
| Who | The club's own login, such as `stc@sunclub.test` | A student appointed by the club account |
| View | Management pages only, greeted with the club's name | The normal student view, plus a Manage link |
| Events, merch, orders and check-in | Yes | Yes |
| Appoint and remove admins | Yes | No |
| Edit the club profile | Yes | No |
| Register, order and join clubs | No | Yes |

A club can have several admins, and one student can be an admin of several clubs. A student who manages more than one club chooses which one to manage from the Manage page. To see this, log in as `aisyah@student.sunclub.test` and open **Manage**.

## Tests

```bash
npm test
```

The tests require MySQL and S3 as configured in `.env`, and run against a separate `sunclub_test` database.

## Deployment

Start command for each EC2 instance:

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

S3 CORS rule (required because browsers upload files directly to S3):

```json
[
  { "AllowedMethods": ["POST", "GET"], "AllowedOrigins": ["*"], "AllowedHeaders": ["*"], "MaxAgeSeconds": 3000 }
]
```

The Application Load Balancer health check uses `GET /health`.

The full deployment guide, including the IAM permissions, a first-deployment checklist and troubleshooting, is in [docs/AWS_HANDOFF.md](docs/AWS_HANDOFF.md).

The CloudFormation templates and the scripts that deploy, start, stop and test SunClub on AWS are in [infra](infra/README.md).

## Project structure

```text
src/          server, routes, middleware, services and EJS views
public/       CSS and browser scripts
db/           database migrations and demo data
scripts/      migrate, seed and load-test scripts
test/         automated tests
```

# SunClub on AWS

Everything needed to run SunClub in an AWS Academy Learner Lab (us-east-1).

| File | What it does |
| --- | --- |
| `network-compute.yaml` | VPC, subnets, security groups, load balancer, launch template, Auto Scaling group |
| `data-storage.yaml` | RDS MySQL, S3 files bucket, log group |
| `monitoring.yaml` | SNS alerts, four alarms, CloudWatch dashboard |
| `deploy-data.sh` | Creates the secrets, then `data-storage.yaml` |
| `session-start.sh`, `session-end.sh` | Turn the stack on and off to save credit |
| `seed.sh` | Loads the demo data once |
| `reset-demo.sh` | Deletes all SunClub data and loads fresh demo data. Run it before the presentation, because demo dates are relative to the day it runs |
| `on-server.sh` | Runs a command on an app server without SSH |
| `check.sh` | Checks health, zones, isolation, database, bucket, logs and alarms |
| `journey-test.sh`, `storage-test.js`, `scale-test.js`, `failover-test.sh`, `restore-test.sh` | Evidence tests |
| `iam-policy-reference.json` | The least-privilege role we would use outside Learner Lab |

## Each work session

In the AWS console, open **CloudShell** (the `>_` icon). The files are already in the `infra` folder there.

```bash
bash infra/session-start.sh   # about 10 minutes, prints the site address
bash infra/session-end.sh     # always run this before you finish
```

The site address changes each time. AWS restarts a stopped database after 7 days, so run `session-end.sh` at least once a week, even when nobody is working.

If CloudShell has lost the files, use Actions > Upload file to upload them again.

## First deployment in a new account

Upload this folder and the app bundle to CloudShell. Make the bundle in the project folder with `git archive --format=tar.gz -o sunclub-HASH.tar.gz HEAD`.

```bash
aws cloudformation deploy --stack-name sunclub --template-file infra/network-compute.yaml --parameter-overrides Running=no
bash infra/deploy-data.sh     # about 10 minutes
APP=$HOME/sunclub-HASH.tar.gz ALERT_EMAIL=you@example.com bash infra/session-start.sh
bash infra/seed.sh            # when the servers are healthy
bash infra/check.sh
```

Then confirm the SNS subscription email, or no alarm emails will arrive. For a new app version, run `session-start.sh` again with the new `APP` file.

## Passwords

All secrets were generated randomly inside AWS and stored as SecureStrings in Parameter Store under `/sunclub/`. To sign in as `admin@sunclub.test`, open Systems Manager > Parameter Store > `/sunclub/admin-password` > Show decrypted value. The other demo accounts are in the project README.

## Evidence tests

`BASE` is the site address printed by `session-start.sh`.

| Test | Command |
| --- | --- |
| Overall check | `bash infra/check.sh` |
| User journeys | `bash infra/journey-test.sh`, then `bash infra/reset-demo.sh --yes` to clear the test data |
| Storage and access control | `bash infra/on-server.sh 'npm run seed:loadtest'`, then `node infra/storage-test.js BASE` |
| Scale out | `node infra/scale-test.js --base BASE --minutes 12 --workers 16`, with the SunClub dashboard open |
| Scale in | Wait 15 to 30 minutes after the load stops |
| Failover | `bash infra/failover-test.sh` |
| Second failover, 25 Dec | With 10-second health checks: 192 of 200 requests succeeded, back to two healthy servers in 207 seconds |
| Full shutdown and restart | All 304 accounts, 81 registrations and 3 orders still there on 25 Dec |
| Retest on app version 7faf654, 25 Dec | Deployment check, 41 of 41 user-journey steps, storage test and three overbooking runs all passed |
| Backup restore | `bash infra/restore-test.sh` |
| Overbooking | `bash infra/on-server.sh 'npm run seed:loadtest'`, then `node scripts/concurrency-test.js --event EVENT_ID --users 200 --base BASE` |

## Results, 23 to 25 December 2026

Times in the screenshots are UTC (Malaysia time minus 8 hours).

| Test | Result |
| --- | --- |
| Deployment check | Two healthy servers in two zones, traffic split 4 and 4, database and S3 reachable, direct access to the server and database blocked |
| Overbooking | Three runs of 200 students for 80 seats: 80 tickets and 120 `EVENT_FULL` each time |
| Storage and access | 12 of 12 checks passed |
| Load, 12 minutes | 15,116 logins, 0 failed |
| Scale out | 2 to 3 servers at 16:00 and to 4 at 16:04. Throughput rose from about 16 to 35 logins a second |
| Scale in | Started 16 minutes after the load stopped, back to 2 servers by 16:25 |
| Failover | One server terminated. 242 of 249 requests succeeded; 7 failed (4 timeouts, 3 HTTP 502) before the load balancer stopped using it. Back to two healthy servers in 262 seconds |
| Second failover, 25 Dec | With 10-second health checks: 192 of 200 requests succeeded, back to two healthy servers in 207 seconds |
| Full shutdown and restart | All 304 accounts, 81 registrations and 3 orders still there on 25 Dec |
| Retest on app version 7faf654, 25 Dec | Deployment check, 41 of 41 user-journey steps, storage test and three overbooking runs all passed |
| Backup restore | Row counts matched in all six tables. The snapshot took 26 minutes and the restore 8 |
| Alarms | High CPU (at its first threshold, 45%) and unhealthy targets both fired and cleared |

**Known limits.** A few requests fail when a server dies suddenly. Checking health every 10 seconds instead of 30 sped up recovery but did not reduce those failures. The unhealthy-targets alarm also fires briefly while a new server is still starting.

## Differences from the design document

| Setting | Design | Deployed | Why |
| --- | --- | --- | --- |
| CPU scaling target | 50% | 35% | SunClub is one Node.js process, so it fills only one of a t3.micro's two vCPUs. Under full load on AWS, average CPU stayed between about 44% and 49%, so a 50% target would not have triggered. |
| High CPU alarm | 70% | 40% | Same reason: 70% can never be reached. |
| MySQL version | 8.0 | 8.4 | RDS standard support for 8.0 ended on 31 July 2026. New 8.0 databases are charged for Extended Support. |
| RDS storage | gp3 | gp2 | Learner Lab supports only gp2 for RDS. |
| Health check grace period | 120 s | 300 s | Gives a new server time to install Node.js, pm2 and the packages. |
| App source | GitHub | S3 bundle | The repository is private, and this keeps GitHub credentials off the servers. |
| Health check interval | 30 s | 10 s | Recovery after a server failure dropped from 262 to 207 seconds. |
| SSH | Open during setup | Closed | Systems Manager is used instead. |
| CPU credits | Not stated | Unlimited | New t3 instances in standard mode are held to about 10% CPU. Heavy load can add a small charge. |
| 5xx alarm | Load balancer errors | App and load balancer errors | Catches app failures too. |
| AWS Budgets alert | USD 8 | Not created | Learner Lab shows its own budget. Check it at each session. |

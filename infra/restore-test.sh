#!/bin/bash
# Backup test: snapshots the database, restores it as a second instance, compares row counts, then removes both.
# Took about 40 minutes on 24 Dec 2026, mostly waiting for the snapshot. Needs at least one app server in service.
set -euo pipefail
. "$(dirname "$0")/lib.sh"
SNAP=sunclub-restore-test; COPY=sunclub-db-restored
cleanup() {
  aws rds delete-db-instance --db-instance-identifier $COPY --skip-final-snapshot --delete-automated-backups --query DBInstance.DBInstanceStatus --output text 2>/dev/null || true
  aws rds delete-db-snapshot --db-snapshot-identifier $SNAP --query DBSnapshot.Status --output text 2>/dev/null || true
}
trap cleanup EXIT

COUNT='node -e "
const c=require(\"./src/config\");c.load().then(async()=>{const db=require(\"./src/db\");const o={};
for(const t of [\"users\",\"clubs\",\"events\",\"registrations\",\"merch_items\",\"orders\"])o[t]=Number((await db.one(\"SELECT COUNT(*) AS n FROM \"+t)).n);
console.log(\"ROWS \"+JSON.stringify(o));await db.close()}).catch(e=>{console.error(e.message);process.exit(1)})"'
rows() { bash on-server.sh "export DB_HOST=$1; $COUNT" | grep -o 'ROWS.*'; }

LIVE=$(rows "$(out sunclub-data DbHost)")
echo "$(date -u +%T)  live      $LIVE"
aws rds create-db-snapshot --db-instance-identifier sunclub-db --db-snapshot-identifier $SNAP --output text >/dev/null
aws rds wait db-snapshot-available --db-snapshot-identifier $SNAP
echo "$(date -u +%T)  snapshot ready, restoring"
GROUP=$(aws rds describe-db-instances --db-instance-identifier sunclub-db --query 'DBInstances[0].DBSubnetGroup.DBSubnetGroupName' --output text)
aws rds restore-db-instance-from-db-snapshot --db-instance-identifier $COPY --db-snapshot-identifier $SNAP \
  --db-instance-class db.t3.micro --db-subnet-group-name "$GROUP" --vpc-security-group-ids "$(out sunclub DbSecurityGroupId)" \
  --no-publicly-accessible --no-multi-az --engine-lifecycle-support open-source-rds-extended-support-disabled \
  --tags Key=Project,Value=SunClub --output text >/dev/null
aws rds wait db-instance-available --db-instance-identifier $COPY
HOST=$(aws rds describe-db-instances --db-instance-identifier $COPY --query 'DBInstances[0].Endpoint.Address' --output text)
COPYROWS=$(rows "$HOST")
echo "$(date -u +%T)  restored  $COPYROWS"
[ "$LIVE" = "$COPYROWS" ] && echo 'PASS: row counts match' || echo 'FAIL: row counts differ'
echo 'Removing the test copy and snapshot'

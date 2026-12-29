#!/bin/bash
# Starts everything for a work session (about 10 minutes).
# First time, or for a new app version:  APP=sunclub-HASH.tar.gz ./session-start.sh
# First time only:                       ALERT_EMAIL=you@example.com
set -euo pipefail
. "$(dirname "$0")/lib.sh"
BUCKET=$(out sunclub-data BucketName)

if [ -n "${APP:-}" ]; then
  aws s3 cp "$APP" "s3://$BUCKET/releases/$(basename "$APP")"
fi

# The app exits if it cannot reach the database, so the database comes first.
STATE=$(aws rds describe-db-instances --db-instance-identifier sunclub-db --query 'DBInstances[0].DBInstanceStatus' --output text)
echo "Database is $STATE"
if [ "$STATE" = stopping ]; then
  echo 'Database is still stopping. Try again in a few minutes.'; exit 1
fi
if [ "$STATE" = stopped ]; then
  aws rds start-db-instance --db-instance-identifier sunclub-db --query DBInstance.DBInstanceStatus --output text
fi
aws rds wait db-instance-available --db-instance-identifier sunclub-db

deploy --stack-name sunclub --template-file network-compute.yaml --parameter-overrides Running=yes \
  "DbHost=$(out sunclub-data DbHost)" "S3Bucket=$BUCKET" ${APP:+"AppBundleKey=releases/$(basename "$APP")"}

deploy --stack-name sunclub-monitoring --template-file monitoring.yaml --parameter-overrides \
  "LoadBalancerFullName=$(out sunclub LoadBalancerFullName)" "TargetGroupFullName=$(out sunclub TargetGroupFullName)" \
  ${ALERT_EMAIL:+"AlertEmail=$ALERT_EMAIL"}

echo "Site: $(out sunclub SiteUrl)  (allow 3 to 5 minutes for the servers to become healthy)"

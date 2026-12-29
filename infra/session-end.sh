#!/bin/bash
# Stops everything that costs money by the hour. Data, files and settings are kept.
# AWS starts a stopped database again after 7 days, so run this at least once a week.
set -euo pipefail
. "$(dirname "$0")/lib.sh"
deploy --stack-name sunclub --template-file network-compute.yaml --parameter-overrides Running=no
STATE=$(aws rds describe-db-instances --db-instance-identifier sunclub-db --query 'DBInstances[0].DBInstanceStatus' --output text)
if [ "$STATE" = available ]; then
  aws rds stop-db-instance --db-instance-identifier sunclub-db --query DBInstance.DBInstanceStatus --output text
else
  echo "Database is $STATE"
fi

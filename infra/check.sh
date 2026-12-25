#!/bin/bash
# Checks the live deployment: health, zones, database, storage, isolation and settings.
set -uo pipefail
. "$(dirname "$0")/lib.sh"
URL=$(out sunclub SiteUrl); BUCKET=$(out sunclub-data BucketName)
echo "SunClub deployment check  $(date -u '+%F %T UTC')"
echo "Site: $URL"
TG=$(aws elbv2 describe-target-groups --names sunclub-tg --query 'TargetGroups[0].TargetGroupArn' --output text)
echo '-- Targets'
aws elbv2 describe-target-health --target-group-arn "$TG" --query 'TargetHealthDescriptions[].[Target.Id,Target.AvailabilityZone,TargetHealth.State]' --output text
echo '-- Served by (8 requests)'
for _ in 1 2 3 4 5 6 7 8; do curl -s -m 8 "$URL/clubs" | grep -oE 'i-[0-9a-f]{17} in us-east-1[a-z]' | head -1; done | sort | uniq -c
echo '-- Deep health (database and S3), as platform admin'
J=$(mktemp)
aws ssm get-parameter --name /sunclub/admin-password --with-decryption --query Parameter.Value --output text \
  | python3 -c 'import json,sys; print(json.dumps({"email":"admin@sunclub.test","password":sys.stdin.read().strip()}))' \
  | curl -s -m 8 -o /dev/null -c "$J" -H 'Content-Type: application/json' -d @- "$URL/api/auth/login"
curl -s -m 8 -b "$J" "$URL/health/deep"; echo
rm -f "$J"
echo '-- Direct access to a server and to the database from the internet'
IP=$(aws ec2 describe-instances --filters Name=tag:Name,Values=sunclub-app Name=instance-state-name,Values=running --query 'Reservations[0].Instances[0].PublicIpAddress' --output text)
curl -s -m 5 -o /dev/null "http://$IP:3000/" && echo 'server: REACHABLE (wrong)' || echo 'server: blocked'
timeout 5 bash -c "</dev/tcp/$(out sunclub-data DbHost)/3306" 2>/dev/null && echo 'database: REACHABLE (wrong)' || echo 'database: blocked'
echo '-- Database settings'
aws rds describe-db-instances --db-instance-identifier sunclub-db --query 'DBInstances[0].[EngineVersion,DBInstanceClass,StorageType,join(``,[`encrypted=`,to_string(StorageEncrypted)]),join(``,[`public=`,to_string(PubliclyAccessible)]),join(``,[`backup_days=`,to_string(BackupRetentionPeriod)])]' --output text
echo '-- Bucket'
aws s3api get-public-access-block --bucket "$BUCKET" --query 'PublicAccessBlockConfiguration.[BlockPublicAcls,BlockPublicPolicy,IgnorePublicAcls,RestrictPublicBuckets]' --output text
curl -s -o /dev/null -w 'anonymous read: HTTP %{http_code}\n' "https://$BUCKET.s3.us-east-1.amazonaws.com/"
aws s3api list-objects-v2 --bucket "$BUCKET" --query 'Contents[].Key' --output text | tr '\t' '\n' | cut -d/ -f1 | sort | uniq -c
echo '-- Logs'
aws logs describe-log-streams --log-group-name /sunclub/app --query 'logStreams[].logStreamName' --output text
echo '-- Alarms'
aws cloudwatch describe-alarms --alarm-name-prefix sunclub- --query 'MetricAlarms[].[AlarmName,StateValue]' --output text

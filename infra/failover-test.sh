#!/bin/bash
# Terminates one app server while requesting the site once a second, then waits for the replacement.
set -uo pipefail
. "$(dirname "$0")/lib.sh"
URL=$(out sunclub SiteUrl)
TG=$(aws elbv2 describe-target-groups --names sunclub-tg --query 'TargetGroups[0].TargetGroupArn' --output text)
healthy() { aws elbv2 describe-target-health --target-group-arn "$TG" --query 'TargetHealthDescriptions[?TargetHealth.State==`healthy`].Target.Id' --output text; }
BEFORE=$(healthy)
WANT=$(echo "$BEFORE" | wc -w)
[ "$WANT" -ge 2 ] || { echo 'Needs at least 2 healthy servers first'; exit 1; }
VICTIM=$(echo "$BEFORE" | awk '{print $1}')
LOG=$(mktemp)
( while :; do curl -s -m 5 -o /dev/null -w '%{http_code}\n' "$URL/clubs"; sleep 1; done >"$LOG" ) &
LOOP=$!
trap 'kill $LOOP 2>/dev/null' EXIT
sleep 10
START=$(date +%s)
echo "$(date -u +%T)  healthy: $BEFORE"
echo "$(date -u +%T)  terminating $VICTIM"
aws ec2 terminate-instances --instance-ids "$VICTIM" --output text >/dev/null
sleep 20
for _ in $(seq 80); do
  NOW=$(healthy)
  case " $(echo $NOW) " in
    *" $VICTIM "*) ;;
    *) [ "$(echo "$NOW" | wc -w)" -ge "$WANT" ] && break ;;
  esac
  sleep 10
done
echo "$(date -u +%T)  healthy: $NOW"
echo "Recovered in $(( $(date +%s) - START )) seconds"
kill $LOOP 2>/dev/null
echo 'Responses during the test (count, HTTP status):'
sort "$LOG" | uniq -c
aws autoscaling describe-scaling-activities --auto-scaling-group-name sunclub-asg --max-items 3 --query 'Activities[].[StartTime,StatusCode,Description]' --output text

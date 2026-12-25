#!/bin/bash
# Runs one command on one healthy app server through Systems Manager (no SSH) and prints the output.
#   ./on-server.sh 'npm run seed:loadtest'
set -euo pipefail
. "$(dirname "$0")/lib.sh"
ID=$(aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names sunclub-asg \
  --query 'AutoScalingGroups[0].Instances[?LifecycleState==`InService` && HealthStatus==`Healthy`].InstanceId | [0]' --output text)
[ "$ID" != None ] || { echo 'No server in service yet'; exit 1; }
# Base64 avoids quoting problems on the way to the server.
CODE=$(printf 'cd /opt/sunclub\n%s\n' "$1" | base64 -w0)
CMD=$(aws ssm send-command --instance-ids "$ID" --document-name AWS-RunShellScript \
  --parameters "commands=[\"echo $CODE | base64 -d > /tmp/on-server.sh; chmod 644 /tmp/on-server.sh; sudo -iu ec2-user bash /tmp/on-server.sh\"]" \
  --query Command.CommandId --output text)
for _ in $(seq 100); do
  sleep 3
  S=$(aws ssm get-command-invocation --command-id "$CMD" --instance-id "$ID" --query Status --output text 2>/dev/null || echo Pending)
  case $S in Pending|InProgress|Delayed) ;; *) break ;; esac
done
echo "[$ID] $S"
aws ssm get-command-invocation --command-id "$CMD" --instance-id "$ID" --query '[StandardOutputContent,StandardErrorContent]' --output text
[ "$S" = Success ]

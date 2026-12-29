#!/bin/bash
# Creates the secrets, database, bucket and log group. Run once, after the sunclub stack exists.
set -euo pipefail
. "$(dirname "$0")/lib.sh"

# Creates a secret only if it does not exist yet, and never prints it.
secret() {
  if aws ssm get-parameter --name "$1" --query Parameter.Name --output text >/dev/null 2>&1; then
    echo "$1 exists, kept"
  else
    aws ssm put-parameter --name "$1" --type SecureString --value "$2" --tags Key=Project,Value=SunClub >/dev/null
    echo "$1 created"
  fi
}
secret /sunclub/db/username sunclub_admin
secret /sunclub/db/password "$(openssl rand -hex 20)"
secret /sunclub/jwt-secret "$(openssl rand -hex 32)"
secret /sunclub/admin-password "$(openssl rand -hex 10)"

deploy --stack-name sunclub-data --template-file data-storage.yaml --parameter-overrides \
  "PrivateSubnets=$(out sunclub PrivateSubnets)" "DbSecurityGroupId=$(out sunclub DbSecurityGroupId)"
echo "Database: $(out sunclub-data DbHost)"
echo "Bucket:   $(out sunclub-data BucketName)"

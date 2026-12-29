#!/bin/bash
# Loads the demo data once. The platform admin's password comes from /sunclub/admin-password.
# To see it: Systems Manager > Parameter Store > /sunclub/admin-password > Show decrypted value.
bash "$(dirname "$0")/on-server.sh" 'export ADMIN_PASSWORD=$(aws ssm get-parameter --region us-east-1 --name /sunclub/admin-password --with-decryption --query Parameter.Value --output text)
npm run seed'

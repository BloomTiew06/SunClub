#!/bin/bash
# Runs journey-test.js against the live site without printing the admin password.
set -euo pipefail
. "$(dirname "$0")/lib.sh"
ADMIN_PASSWORD=$(aws ssm get-parameter --name /sunclub/admin-password --with-decryption --query Parameter.Value --output text) \
  node journey-test.js "$(out sunclub SiteUrl)"

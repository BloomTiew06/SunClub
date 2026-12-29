#!/bin/bash
# Deletes ALL SunClub data and loads fresh demo data. Demo dates are relative to today, so run it before the presentation.
#   ./reset-demo.sh --yes
set -euo pipefail
[ "${1:-}" = --yes ] || { echo 'This deletes every account, registration and order. Add --yes to confirm.'; exit 1; }
bash "$(dirname "$0")/on-server.sh" 'node -e "
const c=require(\"./src/config\");c.load().then(async()=>{const m=require(\"mysql2/promise\");const {connectionOptions}=require(\"./src/db\");
const x=await m.createConnection(connectionOptions({database:undefined}));await x.query(\"DROP DATABASE IF EXISTS \"+m.escapeId(c.db.database));await x.end();console.log(\"Old data removed\")}).catch(e=>{console.error(e.message);process.exit(1)})" &&
export ADMIN_PASSWORD=$(aws ssm get-parameter --region us-east-1 --name /sunclub/admin-password --with-decryption --query Parameter.Value --output text) &&
npm run seed'

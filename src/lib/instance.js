'use strict';
// Instance ID and AZ from the EC2 metadata service (IMDSv2), read once at start-up.
// Off EC2 this falls back to the hostname so the "Served by" footer still works locally.
const os = require('node:os');

const info = { instanceId: os.hostname(), az: 'local' };
const BASE = 'http://169.254.169.254/latest';

async function load() {
  try {
    const tokenRes = await fetch(`${BASE}/api/token`, {
      method: 'PUT',
      headers: { 'X-aws-ec2-metadata-token-ttl-seconds': '60' },
      signal: AbortSignal.timeout(800),
    });
    if (!tokenRes.ok) return info;
    const token = await tokenRes.text();
    const get = async (p) => {
      const r = await fetch(`${BASE}/meta-data/${p}`, {
        headers: { 'X-aws-ec2-metadata-token': token },
        signal: AbortSignal.timeout(800),
      });
      if (!r.ok) throw new Error(`IMDS ${r.status}`);
      return r.text();
    };
    info.instanceId = await get('instance-id');
    info.az = await get('placement/availability-zone');
  } catch {
    // not on EC2
  }
  return info;
}

module.exports = info;
module.exports.load = load;

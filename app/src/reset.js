'use strict';

// Run by the daily-reset CronJob: clears the queue so token numbers start
// again from A-001 each morning.

const { request } = require('./http-client');

const BASE = process.env.TARGET_URL || 'http://carequeue';

request(BASE, 'POST', '/api/admin/reset', { pin: process.env.STAFF_PIN || '' })
  .then((res) => {
    console.log(`Reset returned ${res.status}: ${JSON.stringify(res.body)}`);
    process.exit(res.status === 200 ? 0 : 1);
  })
  .catch((err) => {
    console.error(`Reset failed: ${err.message}`);
    process.exit(1);
  });

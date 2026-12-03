'use strict';

const os = require('node:os');
const pkg = require('../package.json');

function toInt(value, min, max, fallback) {
  const n = Number.parseInt(value, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

// All settings come from environment variables, which Kubernetes fills
// from the ConfigMap, the Secret and the downward API.
function loadConfig(env = process.env) {
  return {
    port: toInt(env.PORT, 1, 65535, 3000),
    clinicName: env.CLINIC_NAME || 'CareQueue Clinic',
    clinicTagline: env.CLINIC_TAGLINE || 'Outpatient Department',
    counters: toInt(env.COUNTERS, 1, 9, 3),
    avgConsultMinutes: toInt(env.AVG_CONSULT_MINUTES, 1, 120, 8),
    staffPin: env.STAFF_PIN || '',
    redisUrl: env.REDIS_URL || '',
    version: pkg.version,
    gitSha: (env.GIT_SHA || 'dev').slice(0, 7),
    podName: env.POD_NAME || os.hostname(),
    nodeName: env.NODE_NAME || os.hostname(),
  };
}

module.exports = { loadConfig };

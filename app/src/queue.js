'use strict';

// Token prefixes: A = general outpatient.
const TOKEN_TYPES = {
  general: 'A',
};

function formatToken(prefix, number) {
  return `${prefix}-${String(number).padStart(3, '0')}`;
}

// The queue is a Redis sorted set ordered by this score (lowest is called first).
function queueScore(issuedAt) {
  return issuedAt;
}

// Rough wait estimate: the people ahead are shared between the open counters.
function estimateWaitMinutes(ahead, counters, avgConsultMinutes) {
  if (ahead <= 0) return 0;
  return Math.ceil(ahead / counters) * avgConsultMinutes;
}

function cleanName(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
}

const TOKEN_ID = /^[A-Z]-\d{3,6}$/;

module.exports = { TOKEN_TYPES, TOKEN_ID, formatToken, queueScore, estimateWaitMinutes, cleanName };

'use strict';

// Token prefixes: A = general outpatient, S = senior citizen (priority).
const TOKEN_TYPES = {
  general: 'A',
  senior: 'S',
};

// Subtracted from the score of priority tokens so they sort before every
// general token, while still keeping first-come order among themselves.
const PRIORITY_OFFSET = 1e13;

function formatToken(prefix, number) {
  return `${prefix}-${String(number).padStart(3, '0')}`;
}

// The queue is a Redis sorted set ordered by this score (lowest is called first).
function queueScore(issuedAt, priority = false) {
  return priority ? issuedAt - PRIORITY_OFFSET : issuedAt;
}

// Rough wait estimate: the people ahead are shared between the open counters.
function estimateWaitMinutes(ahead, counters, avgConsultMinutes) {
  if (ahead <= 0) return 0;
  return Math.floor(ahead / counters) * avgConsultMinutes;
}

function cleanName(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
}

const TOKEN_ID = /^[A-Z]-\d{3,6}$/;

module.exports = { TOKEN_TYPES, TOKEN_ID, formatToken, queueScore, estimateWaitMinutes, cleanName };

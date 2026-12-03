'use strict';

// Patient simulator. Runs as its own Deployment in the cluster so the
// dashboards have live traffic: patients arrive faster during "rush" periods
// and slower during "quiet" periods, while each counter calls the next
// patient every 10-16 seconds. The queue therefore rises and falls.

const { request } = require('./http-client');

const BASE = process.env.TARGET_URL || 'http://carequeue';
const PIN = process.env.STAFF_PIN || '';
const COUNTERS = Number(process.env.COUNTERS) || 3;
const PHASE_MS = (Number(process.env.PHASE_MINUTES) || 5) * 60 * 1000;
const NAMES = [
  'Aarav', 'Diya', 'Kabir', 'Meera', 'Rohan', 'Ananya', 'Ishaan', 'Fatima', 'Joseph',
  'Lakshmi', 'Nikhil', 'Sneha', 'Arjun', 'Zoya', 'Vikram', 'Priya', 'Rahul', 'Neha',
];

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const between = (min, max) => min + Math.random() * (max - min);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const isRush = () => Math.floor(Date.now() / PHASE_MS) % 2 === 0;

async function patients() {
  for (;;) {
    await sleep(isRush() ? between(2000, 4000) : between(8000, 16000));
    try {
      const res = await request(BASE, 'POST', '/api/tokens', { body: { name: pick(NAMES), senior: Math.random() < 0.25 } });
      console.log(`[patient] ${res.status} ${res.body?.token ?? res.body?.error ?? ''} via ${res.servedBy}`);
    } catch (err) {
      console.log(`[patient] failed: ${err.message}`);
    }
  }
}

async function counter(n) {
  await sleep(between(0, 5000));
  for (;;) {
    await sleep(between(10000, 16000));
    try {
      const res = await request(BASE, 'POST', '/api/staff/call-next', { body: { counter: n }, pin: PIN });
      console.log(`[counter ${n}] ${res.status} ${res.body?.token ?? res.body?.message ?? res.body?.error ?? ''}`);
    } catch (err) {
      console.log(`[counter ${n}] failed: ${err.message}`);
    }
  }
}

async function displayScreen() {
  for (;;) {
    await sleep(3000);
    try { await request(BASE, 'GET', '/api/board'); } catch { /* ignore */ }
  }
}

console.log(`Simulating patients against ${BASE} with ${COUNTERS} counters`);
patients();
for (let i = 1; i <= COUNTERS; i += 1) counter(i);
displayScreen();

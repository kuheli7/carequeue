'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { loadConfig } = require('../src/config');
const { MemoryStore } = require('../src/store/memory-store');

const PIN = '4321';
const quietLogger = { log() {}, error() {} };

async function startApp() {
  const store = new MemoryStore();
  const config = loadConfig({ STAFF_PIN: PIN, COUNTERS: '2', AVG_CONSULT_MINUTES: '10', POD_NAME: 'test-pod' });
  const app = createApp({ store, config, logger: quietLogger });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, { body, pin } = {}) => {
    const headers = { 'Content-Type': 'application/json' };
    if (pin) headers['X-Staff-Pin'] = pin;
    const res = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, body: json, text, headers: res.headers };
  };
  return { store, call, close: () => new Promise((resolve) => { server.close(resolve); }) };
}

test('health check answers with the pod name', async (t) => {
  const app = await startApp();
  t.after(app.close);
  const res = await app.call('GET', '/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ok');
  assert.equal(res.headers.get('x-served-by'), 'test-pod');
});

test('tokens are numbered in order with a wait estimate', async (t) => {
  const app = await startApp();
  t.after(app.close);
  const first = await app.call('POST', '/api/tokens', { body: { name: 'Asha' } });
  const second = await app.call('POST', '/api/tokens', { body: {} });
  const third = await app.call('POST', '/api/tokens', { body: {} });
  assert.equal(first.status, 201);
  assert.equal(first.body.token, 'A-001');
  assert.equal(second.body.token, 'A-002');
  assert.equal(third.body.ahead, 2);
  assert.equal(third.body.estimatedWaitMinutes, 10);
});

test('staff routes need the right PIN', async (t) => {
  const app = await startApp();
  t.after(app.close);
  assert.equal((await app.call('POST', '/api/staff/call-next', { body: { counter: 1 } })).status, 401);
  assert.equal((await app.call('POST', '/api/staff/call-next', { body: { counter: 1 }, pin: '0000' })).status, 401);
  assert.equal((await app.call('POST', '/api/staff/login', { pin: PIN })).status, 200);
});

test('call next serves patients first come, first served', async (t) => {
  const app = await startApp();
  t.after(app.close);
  await app.call('POST', '/api/tokens', { body: { name: 'Asha' } });
  await app.call('POST', '/api/tokens', { body: { name: 'Ben' } });

  const call1 = await app.call('POST', '/api/staff/call-next', { body: { counter: 2 }, pin: PIN });
  assert.equal(call1.body.token, 'A-001');
  assert.equal(call1.body.counter, 2);

  const status = await app.call('GET', '/api/tokens/A-001');
  assert.equal(status.body.status, 'called');
  assert.equal(status.body.counter, 2);

  const call2 = await app.call('POST', '/api/staff/call-next', { body: { counter: 1 }, pin: PIN });
  assert.equal(call2.body.token, 'A-002');

  const empty = await app.call('POST', '/api/staff/call-next', { body: { counter: 1 }, pin: PIN });
  assert.equal(empty.body.token, null);

  const board = await app.call('GET', '/api/board');
  assert.deepEqual(board.body.nowServing, [{ counter: 1, token: 'A-002' }, { counter: 2, token: 'A-001' }]);
  assert.equal(board.body.servedToday, 2);
});

test('invalid counters and token numbers are rejected', async (t) => {
  const app = await startApp();
  t.after(app.close);
  assert.equal((await app.call('POST', '/api/staff/call-next', { body: { counter: 9 }, pin: PIN })).status, 400);
  assert.equal((await app.call('GET', '/api/tokens/hello')).status, 400);
  assert.equal((await app.call('GET', '/api/tokens/A-999')).status, 404);
});

test('queue routes return 503 when Redis is down but health stays up', async (t) => {
  const app = await startApp();
  t.after(app.close);
  app.store.up = false;
  const res = await app.call('POST', '/api/tokens', { body: {} });
  assert.equal(res.status, 503);
  const health = await app.call('GET', '/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.redis, 'down');
});

test('metrics endpoint exposes queue metrics', async (t) => {
  const app = await startApp();
  t.after(app.close);
  await app.call('POST', '/api/tokens', { body: {} });
  const res = await app.call('GET', '/metrics');
  assert.equal(res.status, 200);
  assert.match(res.text, /carequeue_tokens_issued_total\{type="general"\} 1/);
  assert.match(res.text, /carequeue_queue_length 1/);
  assert.match(res.text, /carequeue_redis_up 1/);
  assert.match(res.text, /carequeue_http_requests_total/);
});

test('senior citizens get an S token and are called first', async (t) => {
  const app = await startApp();
  t.after(app.close);
  await app.call('POST', '/api/tokens', { body: { name: 'Asha' } });
  await app.call('POST', '/api/tokens', { body: { name: 'Ben' } });
  const senior = await app.call('POST', '/api/tokens', { body: { name: 'Gopal', senior: true } });
  assert.equal(senior.body.token, 'S-001');
  assert.equal(senior.body.ahead, 0);

  const first = await app.call('POST', '/api/staff/call-next', { body: { counter: 1 }, pin: PIN });
  assert.equal(first.body.token, 'S-001');
  const second = await app.call('POST', '/api/staff/call-next', { body: { counter: 1 }, pin: PIN });
  assert.equal(second.body.token, 'A-001');
});

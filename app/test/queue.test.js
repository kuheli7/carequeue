'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { formatToken, estimateWaitMinutes, cleanName, queueScore, TOKEN_ID } = require('../src/queue');

test('token numbers are padded to three digits', () => {
  assert.equal(formatToken('A', 7), 'A-007');
  assert.equal(formatToken('A', 42), 'A-042');
  assert.equal(formatToken('A', 1234), 'A-1234');
});

test('wait estimate shares the people ahead between counters', () => {
  assert.equal(estimateWaitMinutes(0, 3, 8), 0);
  assert.equal(estimateWaitMinutes(1, 3, 8), 8);
  assert.equal(estimateWaitMinutes(3, 3, 8), 8);
  assert.equal(estimateWaitMinutes(4, 3, 8), 16);
  assert.equal(estimateWaitMinutes(10, 2, 5), 25);
});

test('patient names are cleaned and shortened', () => {
  assert.equal(cleanName('  Priya   Sharma '), 'Priya Sharma');
  assert.equal(cleanName(undefined), '');
  assert.equal(cleanName('x'.repeat(60)).length, 40);
});

test('token id pattern accepts real tokens only', () => {
  assert.ok(TOKEN_ID.test('A-001'));
  assert.ok(!TOKEN_ID.test('a-1'));
  assert.ok(!TOKEN_ID.test('A-001; DROP'));
});

test('priority tokens always sort before general tokens', () => {
  const now = Date.now();
  assert.ok(queueScore(now + 60000, true) < queueScore(now, false));
  assert.ok(queueScore(now, true) < queueScore(now + 1, true));
});

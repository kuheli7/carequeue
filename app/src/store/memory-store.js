'use strict';

const { StoreUnavailableError } = require('./errors');

// Same interface as RedisStore, kept in memory. Used by the tests and when
// the app is started without REDIS_URL. `up` can be switched off in tests
// to imitate a Redis outage.
class MemoryStore {
  constructor() {
    this.up = true;
    this.reset();
  }

  isUp() {
    return this.up;
  }

  check() {
    if (!this.up) throw new StoreUnavailableError(new Error('memory store is down'));
  }

  async nextNumber(prefix) {
    this.check();
    this.seq[prefix] = (this.seq[prefix] || 0) + 1;
    return this.seq[prefix];
  }

  async addToken(token, score) {
    this.check();
    this.tokens.set(token.id, { ...token, status: 'waiting', counter: null, calledAt: null });
    this.queue.push({ id: token.id, score });
    this.queue.sort((a, b) => a.score - b.score);
  }

  async getToken(id) {
    this.check();
    const token = this.tokens.get(id);
    return token ? { ...token } : null;
  }

  async rank(id) {
    this.check();
    const index = this.queue.findIndex((entry) => entry.id === id);
    return index === -1 ? null : index;
  }

  async waitingCount() {
    this.check();
    return this.queue.length;
  }

  async servedCount() {
    this.check();
    return this.served;
  }

  async popNext() {
    this.check();
    const entry = this.queue.shift();
    return entry ? { ...this.tokens.get(entry.id) } : null;
  }

  async markCalled(token, counter, calledAt, waitedSeconds) {
    this.check();
    Object.assign(this.tokens.get(token.id), { status: 'called', counter, calledAt });
    this.counters[counter] = token.id;
    this.called.unshift(token.id);
    this.called = this.called.slice(0, 20);
    this.served += 1;
    this.waitSum += waitedSeconds;
  }

  async listWaiting(limit) {
    this.check();
    return this.queue.slice(0, limit).map((entry) => ({ ...this.tokens.get(entry.id) }));
  }

  async getBoard(counters, nextLimit) {
    this.check();
    return {
      nowServing: Array.from({ length: counters }, (_, i) => ({
        counter: i + 1,
        token: this.counters[i + 1] || null,
      })),
      next: this.queue.slice(0, nextLimit).map((entry) => entry.id),
      waiting: this.queue.length,
      served: this.served,
      waitSumSeconds: this.waitSum,
    };
  }

  async reset() {
    if (this.tokens) this.check();
    const deleted = this.tokens ? this.tokens.size : 0;
    this.seq = {};
    this.tokens = new Map();
    this.queue = [];
    this.counters = {};
    this.called = [];
    this.served = 0;
    this.waitSum = 0;
    return deleted;
  }
}

module.exports = { MemoryStore };

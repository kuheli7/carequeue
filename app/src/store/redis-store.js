'use strict';

const { StoreUnavailableError } = require('./errors');

const QUEUE = 'cq:queue';          // sorted set of waiting token ids
const CALLED = 'cq:called';        // list of recently called token ids
const SERVED = 'cq:served';        // tokens served today
const WAIT_SUM = 'cq:waitsum';     // total seconds waited by served tokens
const TTL = 60 * 60 * 24;          // token records expire after a day
const tokenKey = (id) => `cq:token:${id}`;
const counterKey = (n) => `cq:counter:${n}`;

function toToken(hash) {
  if (!hash || !hash.id) return null;
  return {
    id: hash.id,
    type: hash.type,
    name: hash.name || '',
    issuedAt: Number(hash.issuedAt),
    status: hash.status,
    counter: hash.counter ? Number(hash.counter) : null,
    calledAt: hash.calledAt ? Number(hash.calledAt) : null,
  };
}

// MULTI/pipeline results come back as [err, value] pairs instead of throwing.
function unwrap(results) {
  for (const [err] of results) if (err) throw err;
  return results.map(([, value]) => value);
}

class RedisStore {
  constructor(client) {
    this.client = client;
  }

  isUp() {
    return this.client.status === 'ready';
  }

  async run(fn) {
    try {
      return await fn(this.client);
    } catch (err) {
      throw new StoreUnavailableError(err);
    }
  }

  // INCR is atomic, so two pods can never hand out the same number.
  nextNumber(prefix) {
    return this.run((c) => c.incr(`cq:seq:${prefix}`));
  }

  addToken(token, score) {
    return this.run(async (c) => {
      unwrap(await c.multi()
        .hset(tokenKey(token.id), { ...token, status: 'waiting' })
        .expire(tokenKey(token.id), TTL)
        .zadd(QUEUE, score, token.id)
        .exec());
    });
  }

  getToken(id) {
    return this.run(async (c) => toToken(await c.hgetall(tokenKey(id))));
  }

  rank(id) {
    return this.run((c) => c.zrank(QUEUE, id));
  }

  waitingCount() {
    return this.run((c) => c.zcard(QUEUE));
  }

  servedCount() {
    return this.run(async (c) => Number(await c.get(SERVED)) || 0);
  }

  // ZPOPMIN removes and returns the first token in one step, so two counters
  // calling at the same moment always get different patients.
  popNext() {
    return this.run(async (c) => {
      const [id] = await c.zpopmin(QUEUE);
      if (!id) return null;
      return toToken(await c.hgetall(tokenKey(id)));
    });
  }

  markCalled(token, counter, calledAt, waitedSeconds) {
    return this.run(async (c) => {
      unwrap(await c.multi()
        .hset(tokenKey(token.id), { status: 'called', counter, calledAt })
        .set(counterKey(counter), token.id, 'EX', TTL)
        .lpush(CALLED, token.id)
        .ltrim(CALLED, 0, 19)
        .incr(SERVED)
        .incrbyfloat(WAIT_SUM, waitedSeconds)
        .exec());
    });
  }

  listWaiting(limit) {
    return this.run(async (c) => {
      const ids = await c.zrange(QUEUE, 0, limit - 1);
      if (ids.length === 0) return [];
      const pipe = c.pipeline();
      ids.forEach((id) => pipe.hgetall(tokenKey(id)));
      return unwrap(await pipe.exec()).map(toToken).filter(Boolean);
    });
  }

  getBoard(counters, nextLimit) {
    return this.run(async (c) => {
      const counterIds = Array.from({ length: counters }, (_, i) => counterKey(i + 1));
      const [current, next, waiting, served, waitSum] = unwrap(await c.pipeline()
        .mget(counterIds)
        .zrange(QUEUE, 0, nextLimit - 1)
        .zcard(QUEUE)
        .get(SERVED)
        .get(WAIT_SUM)
        .exec());
      return {
        nowServing: current.map((id, i) => ({ counter: i + 1, token: id })),
        next,
        waiting,
        served: Number(served) || 0,
        waitSumSeconds: Number(waitSum) || 0,
      };
    });
  }

  // Used by the daily reset CronJob: clears every CareQueue key.
  reset() {
    return this.run(async (c) => {
      let cursor = '0';
      let deleted = 0;
      do {
        const [nextCursor, keys] = await c.scan(cursor, 'MATCH', 'cq:*', 'COUNT', 200);
        cursor = nextCursor;
        if (keys.length) deleted += await c.del(...keys);
      } while (cursor !== '0');
      return deleted;
    });
  }
}

module.exports = { RedisStore };

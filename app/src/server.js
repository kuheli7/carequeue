'use strict';

const Redis = require('ioredis');
const { loadConfig } = require('./config');
const { createApp } = require('./app');
const { RedisStore } = require('./store/redis-store');
const { MemoryStore } = require('./store/memory-store');

const config = loadConfig();
let redis = null;
let store;

if (config.redisUrl) {
  redis = new Redis(config.redisUrl, {
    enableOfflineQueue: false,   // fail fast while Redis is down instead of hanging
    maxRetriesPerRequest: 1,
    connectTimeout: 3000,
    commandTimeout: 2000,
    retryStrategy: (times) => Math.min(times * 500, 5000), // keep reconnecting
  });
  let lastLog = 0;
  redis.on('error', (err) => {
    // Without this handler a Redis outage would crash the process.
    if (Date.now() - lastLog > 10000) {
      lastLog = Date.now();
      console.error(`[redis] ${err.message}`);
    }
  });
  redis.on('ready', () => console.log('[redis] connected'));
  store = new RedisStore(redis);
} else {
  console.warn('REDIS_URL is not set, using the in-memory store');
  store = new MemoryStore();
}

if (!config.staffPin) console.warn('STAFF_PIN is not set, staff pages are locked');

const app = createApp({ store, config });
const server = app.listen(config.port, () => {
  console.log(`CareQueue v${config.version} (${config.gitSha}) listening on port ${config.port} as ${config.podName}`);
});

function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  server.close(() => {
    if (redis) redis.quit().catch(() => {});
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 8000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

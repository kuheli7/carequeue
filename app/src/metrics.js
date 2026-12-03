'use strict';

const client = require('prom-client');

// Every app instance gets its own registry so tests can create many apps.
function createMetrics({ store, config }) {
  const registry = new client.Registry();
  client.collectDefaultMetrics({ register: registry });
  const registers = [registry];

  const httpRequests = new client.Counter({
    name: 'carequeue_http_requests_total',
    help: 'HTTP requests handled, by route and status code',
    labelNames: ['method', 'route', 'status'],
    registers,
  });

  const httpDuration = new client.Histogram({
    name: 'carequeue_http_request_duration_seconds',
    help: 'Time taken to answer HTTP requests',
    labelNames: ['method', 'route'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
    registers,
  });

  const tokensIssued = new client.Counter({
    name: 'carequeue_tokens_issued_total',
    help: 'Tokens handed out to patients',
    labelNames: ['type'],
    registers,
  });

  const tokensServed = new client.Counter({
    name: 'carequeue_tokens_served_total',
    help: 'Patients called to a counter',
    labelNames: ['counter'],
    registers,
  });

  const waitTime = new client.Histogram({
    name: 'carequeue_wait_seconds',
    help: 'How long a patient waited between taking a token and being called',
    buckets: [15, 30, 60, 120, 300, 600, 900, 1800, 3600],
    registers,
  });

  // Gauges read from Redis at scrape time. Every pod reports the same value,
  // so dashboards use max() for these.
  new client.Gauge({
    name: 'carequeue_queue_length',
    help: 'Patients currently waiting',
    registers,
    async collect() {
      try { this.set(await store.waitingCount()); } catch { /* Redis down: keep last value */ }
    },
  });

  new client.Gauge({
    name: 'carequeue_served_today',
    help: 'Patients served since the last daily reset',
    registers,
    async collect() {
      try { this.set(await store.servedCount()); } catch { /* Redis down: keep last value */ }
    },
  });

  new client.Gauge({
    name: 'carequeue_redis_up',
    help: '1 if this pod is connected to Redis, 0 if not',
    registers,
    collect() {
      this.set(store.isUp() ? 1 : 0);
    },
  });

  const appInfo = new client.Gauge({
    name: 'carequeue_app_info',
    help: 'Running version of CareQueue',
    labelNames: ['version', 'git_sha'],
    registers,
  });
  appInfo.set({ version: config.version, git_sha: config.gitSha }, 1);

  function middleware(req, res, next) {
    const end = httpDuration.startTimer();
    res.on('finish', () => {
      let route = 'static';
      if (req.route) route = req.baseUrl + req.route.path;
      else if (res.statusCode === 404) route = 'not_found';
      httpRequests.inc({ method: req.method, route, status: res.statusCode });
      end({ method: req.method, route });
    });
    next();
  }

  return { registry, middleware, tokensIssued, tokensServed, waitTime };
}

module.exports = { createMetrics };

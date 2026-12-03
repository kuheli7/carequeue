'use strict';

const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const { createMetrics } = require('./metrics');
const { StoreUnavailableError } = require('./store/errors');
const {
  TOKEN_TYPES, TOKEN_ID, formatToken, queueScore, estimateWaitMinutes, cleanName,
} = require('./queue');

function samePin(given, expected) {
  if (!expected || typeof given !== 'string') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function createApp({ store, config, logger = console }) {
  const app = express();
  const metrics = createMetrics({ store, config });
  const estimate = (ahead) => estimateWaitMinutes(ahead, config.counters, config.avgConsultMinutes);

  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));
  app.use((req, res, next) => {
    res.set('X-Served-By', config.podName);
    res.set('X-Served-Node', config.nodeName);
    res.set('X-App-Version', `${config.version}+${config.gitSha}`);
    next();
  });
  app.use(metrics.middleware);

  // Liveness and readiness. Deliberately does not fail when Redis is down:
  // the pods stay in the Service and answer 503 on queue routes instead.
  app.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      redis: store.isUp() ? 'up' : 'down',
      pod: config.podName,
      version: config.version,
    });
  });

  app.get('/metrics', async (req, res) => {
    res.set('Content-Type', metrics.registry.contentType);
    res.send(await metrics.registry.metrics());
  });

  app.get('/api/info', (req, res) => {
    res.json({
      clinicName: config.clinicName,
      clinicTagline: config.clinicTagline,
      counters: config.counters,
      avgConsultMinutes: config.avgConsultMinutes,
      version: config.version,
      gitSha: config.gitSha,
      pod: config.podName,
      node: config.nodeName,
    });
  });

  // Patient takes a token.
  app.post('/api/tokens', async (req, res) => {
    const name = cleanName(req.body?.name);
    const type = req.body?.senior === true ? 'senior' : 'general';
    const prefix = TOKEN_TYPES[type];
    const now = Date.now();
    const number = await store.nextNumber(prefix);
    const token = { id: formatToken(prefix, number), type, name, issuedAt: now };
    await store.addToken(token, queueScore(now, type === 'senior'));
    metrics.tokensIssued.inc({ type });
    const ahead = (await store.rank(token.id)) ?? 0;
    res.status(201).json({
      token: token.id,
      type,
      ahead,
      estimatedWaitMinutes: estimate(ahead),
      issuedAt: now,
    });
  });

  // Patient checks the status of their token.
  app.get('/api/tokens/:id', async (req, res) => {
    const id = String(req.params.id).toUpperCase();
    if (!TOKEN_ID.test(id)) return res.status(400).json({ error: 'Invalid token number' });
    const token = await store.getToken(id);
    if (!token) return res.status(404).json({ error: 'Token not found' });
    if (token.status === 'called') {
      return res.json({ token: id, status: 'called', counter: token.counter, calledAt: token.calledAt });
    }
    const ahead = (await store.rank(id)) ?? 0;
    return res.json({ token: id, status: 'waiting', ahead, estimatedWaitMinutes: estimate(ahead) });
  });

  // Waiting-room display board.
  app.get('/api/board', async (req, res) => {
    const board = await store.getBoard(config.counters, 8);
    res.json({
      nowServing: board.nowServing,
      next: board.next,
      waiting: board.waiting,
      servedToday: board.served,
      avgWaitMinutes: board.served ? Math.round(board.waitSumSeconds / board.served / 60) : 0,
    });
  });

  // Staff routes need the PIN that Kubernetes injects from a Secret.
  function requireStaff(req, res, next) {
    if (!samePin(req.get('x-staff-pin'), config.staffPin)) {
      return res.status(401).json({ error: 'Wrong staff PIN' });
    }
    return next();
  }

  app.post('/api/staff/login', requireStaff, (req, res) => {
    res.json({ ok: true, counters: config.counters });
  });

  app.post('/api/staff/call-next', requireStaff, async (req, res) => {
    const counter = Number.parseInt(req.body?.counter, 10);
    if (!(counter >= 1 && counter <= config.counters)) {
      return res.status(400).json({ error: `Counter must be between 1 and ${config.counters}` });
    }
    const token = await store.popNext();
    if (!token) return res.json({ token: null, message: 'No patients waiting' });
    const now = Date.now();
    const waitedSeconds = Math.max(0, (now - token.issuedAt) / 1000);
    await store.markCalled(token, counter, now, waitedSeconds);
    metrics.tokensServed.inc({ counter: String(counter) });
    metrics.waitTime.observe(waitedSeconds);
    return res.json({ token: token.id, name: token.name, counter, waitedSeconds: Math.round(waitedSeconds) });
  });

  app.get('/api/staff/queue', requireStaff, async (req, res) => {
    const waiting = await store.listWaiting(50);
    res.json({
      waiting: waiting.map((t) => ({ token: t.id, name: t.name, type: t.type, issuedAt: t.issuedAt })),
    });
  });

  // Called by the daily-reset CronJob at midnight.
  app.post('/api/admin/reset', requireStaff, async (req, res) => {
    const deleted = await store.reset();
    logger.log(`[reset] queue cleared, ${deleted} keys removed`);
    res.json({ ok: true, deleted });
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
  app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof StoreUnavailableError) {
      return res.status(503).json({
        error: 'The queue service is unavailable right now. Please ask at the reception desk.',
      });
    }
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    logger.error(err);
    return res.status(500).json({ error: 'Something went wrong' });
  });

  return app;
}

module.exports = { createApp };

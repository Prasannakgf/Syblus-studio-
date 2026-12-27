'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { createVercelHandler } = require('../api/send-telegram');
const {
  createHandler,
  formatTelegramMessage,
  validateAndNormalizePayload,
  escapeHtml,
} = require('../lib/telegram-handler');
const { initBridge } = require('../public/telegram-bridge');

function samplePayload(overrides = {}) {
  return {
    idempotencyKey: 'vercel-key-1',
    statusHeading: '🔒 SIGNAL LOCKED & SECURED',
    targetMultiplier: '8.82x',
    signalTime: '11:56:59',
    countdownText: 'Signal activates in ~60 seconds',
    accuracyRate: '91.2%',
    confidence: '92%',
    dominantPhase: 'High Multiplier Wave',
    sessionId: '#AV-2026-08-01',
    timetable: [
      { time: '11:56:59', multiplier: '8.82x', risk: 'High Risk', probability: '91.2%' },
    ],
    inputs: { riskMode: 'Balanced (2x – 5x)', volatility: 'Medium (Normal)' },
    generatedAt: '2026-12-27T06:25:59.000Z',
    ...overrides,
  };
}

function makeCache() {
  return {
    seenByKey: new Map(),
    seenByFingerprint: new Map(),
    inFlightByFingerprint: new Map(),
  };
}

function makeRes() {
  return {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(k, v) {
      this.headers[k] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    send(payload) {
      this.body = payload;
      return this;
    },
    end(payload) {
      this.body = payload;
      return this;
    },
  };
}

function mockFetchResp(status, obj) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() {
      return JSON.stringify(obj);
    },
  };
}

test('bridge points to Vercel /api/send-telegram endpoint', () => {
  const src = fs.readFileSync(path.join(__dirname, '../public/telegram-bridge.js'), 'utf8');
  assert.ok(src.includes("const ENDPOINT = '/api/send-telegram';"));
  assert.ok(!src.includes('/.netlify/functions/send-telegram'));
});

test('formatter outputs clean IST label without Asia/Kolkata text and escapes HTML', () => {
  const { data } = validateAndNormalizePayload(samplePayload({ targetMultiplier: '8.82<x>&' }), () => Date.now());
  const msg = formatTelegramMessage(data, 'Asia/Kolkata');
  assert.match(msg, /Signal:.*8\.82&lt;x&gt;&amp;/);
  assert.match(msg, /Time:.*11:56:59 IST/);
  assert.match(msg, /Generated:.*2026-12-27 11:55:59 IST/);
  assert.ok(!msg.includes('Asia/Kolkata'));
  assert.equal(escapeHtml('<&>'), '&lt;&amp;&gt;');
});

test('Vercel adapter handles pre-parsed JSON req.body, 2-step alert -> 1s -> signal, and dedupe', async () => {
  const sent = [];
  const sleeps = [];

  const core = createHandler({
    cache: makeCache(),
    getEnv: () => ({
      TELEGRAM_BOT_TOKEN: '123456:FAKE_VERCEL_TEST_TOKEN_000000000',
      TELEGRAM_CHANNEL_ID: '-1004445974068',
    }),
    nowFn: () => Date.parse('2026-12-27T06:26:00.000Z'),
    sleepImpl: async (ms) => {
      sleeps.push(ms);
    },
    fetchImpl: async (_url, init) => {
      const body = JSON.parse(init.body);
      sent.push(body.text);
      return mockFetchResp(200, {
        ok: true,
        result: { message_id: sent.length === 1 ? 201 : 202, chat: { id: -1004445974068 } },
      });
    },
  });

  const handler = createVercelHandler(core);

  // Pre-parsed object body (how Vercel passes application/json)
  const req = {
    method: 'POST',
    headers: { host: 'demo.vercel.app', origin: 'https://demo.vercel.app' },
    body: samplePayload(),
  };
  const res1 = makeRes();
  await handler(req, res1);
  assert.equal(res1.statusCode, 200);
  const body1 = JSON.parse(res1.body);
  assert.equal(body1.ok, true);
  assert.equal(body1.status, 'sent');
  assert.equal(body1.alertMessageId, 201);
  assert.equal(body1.messageId, 202);
  assert.equal(sent.length, 2);
  assert.equal(sent[0], '🛎️ GET READY FOR THE SIGNAL ‼️🚨');
  assert.match(sent[1], /Signal:.*8\.82x/);
  assert.deepEqual(sleeps, [1000]);

  // Duplicate with raw string body
  const res2 = makeRes();
  await handler(
    {
      method: 'POST',
      headers: { host: 'demo.vercel.app', origin: 'https://demo.vercel.app' },
      body: JSON.stringify(samplePayload({ idempotencyKey: 'vercel-key-2' })),
    },
    res2
  );
  assert.equal(res2.statusCode, 200);
  assert.equal(JSON.parse(res2.body).status, 'duplicate_skipped');
  assert.equal(sent.length, 2);

  // Reject GET cleanly
  const res3 = makeRes();
  await handler({ method: 'GET', headers: {} }, res3);
  assert.equal(res3.statusCode, 405);
});

test('client bridge initializes cleanly and calls /api/send-telegram on user click only', async () => {
  const listeners = new Map();
  let observerCb = null;
  const elements = {
    analyzeBtn: {
      disabled: false,
      addEventListener(type, fn) {
        listeners.set(`analyzeBtn:${type}`, fn);
      },
    },
    signalStatusHeading: { textContent: '🔒 SIGNAL LOCKED & SECURED' },
    targetMultiplier: { textContent: '5.50x' },
    signalTimeDisplay: { textContent: '12:00:00' },
    countdownTimerText: { textContent: 'in 60s' },
    accuracyRate: { textContent: '91%' },
    confidenceVal: { textContent: '90%' },
    dominantPhase: { textContent: 'Wave' },
    crashHistory: { value: '1.5, 2.0' },
    riskMode: { value: 'balanced', selectedIndex: 0, options: [{ text: 'Balanced' }] },
    volatility: { value: 'medium', selectedIndex: 0, options: [{ text: 'Medium' }] },
    timetableBody: {
      querySelectorAll: () => [
        {
          querySelectorAll: () => [
            { textContent: '12:00:00' },
            { textContent: '5.50x' },
            { textContent: 'Balanced' },
            { textContent: '91%' },
          ],
        },
      ],
    },
  };

  const doc = {
    body: { textContent: 'Session ID: #AV-VERCEL' },
    getElementById: (id) => elements[id] || null,
    querySelector: () => null,
  };
  const win = {
    MutationObserver: class {
      constructor(cb) {
        observerCb = cb;
      }
      observe() {}
    },
    setTimeout: (fn) => fn(),
    dispatchEvent() {},
  };

  const calls = [];
  initBridge({
    document: doc,
    window: win,
    storage: null,
    fetchImpl: async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body) });
      return {
        ok: true,
        status: 200,
        async json() {
          return { ok: true, status: 'sent', messageId: 1 };
        },
      };
    },
  });

  // Auto-start skipped
  elements.analyzeBtn.disabled = true;
  observerCb();
  elements.analyzeBtn.disabled = false;
  observerCb();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(calls.length, 0);

  // User click triggers POST /api/send-telegram
  listeners.get('analyzeBtn:click')();
  elements.analyzeBtn.disabled = true;
  observerCb();
  elements.analyzeBtn.disabled = false;
  observerCb();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/send-telegram');
  assert.equal(calls[0].body.targetMultiplier, '5.50x');
});

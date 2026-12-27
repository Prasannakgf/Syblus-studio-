'use strict';

const crypto = require('crypto');

const TELEGRAM_API_ORIGIN = 'https://api.telegram.org';
const MAX_BODY_BYTES = 32 * 1024;
const MAX_CACHE_ENTRIES = 2000;
const DEFAULT_DEDUPE_TTL_MS = 15 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 8000;
const MAX_RETRIES = 2;
const TELEGRAM_MAX_MESSAGE_LEN = 4096;
const READY_ALERT_MESSAGE = '🛎️ GET READY FOR THE SIGNAL ‼️🚨';
const READY_ALERT_DELAY_MS = 1000;
const ALLOWED_PHASE_PATTERN = /High Multiplier Wave/i;
const ALLOWED_RISK_PATTERN = /^(risky|.*High Roller.*)$/i;
const ALLOWED_VOLATILITY_PATTERN = /^(high|.*High\s*\(Spiky\).*)$/i;
const MIN_CONFIDENCE_EXCLUSIVE = 92; // Strictly above 92% (93%+)

function isAllowedPhase(dominantPhase) {
  return ALLOWED_PHASE_PATTERN.test(String(dominantPhase || ''));
}

function isAllowedRiskMode(riskMode) {
  return ALLOWED_RISK_PATTERN.test(String(riskMode || '').trim());
}

function isAllowedVolatility(volatility) {
  return ALLOWED_VOLATILITY_PATTERN.test(String(volatility || '').trim());
}

function parseConfidence(raw) {
  const match = String(raw || '').match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const value = parseFloat(match[1]);
  return Number.isFinite(value) ? value : null;
}

function meetsConfidenceThreshold(raw, minExclusive = MIN_CONFIDENCE_EXCLUSIVE) {
  const value = parseConfidence(raw);
  return value !== null && value > minExclusive;
}

function halveMultiplier(raw) {
  const match = String(raw || '').match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const value = parseFloat(match[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  const halved = Math.round((value / 2) * 100) / 100;
  return Number.isInteger(halved) ? `${halved}x` : `${halved.toFixed(2)}x`;
}

const DEFAULT_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

// Module-level caches persist across warm Netlify Function invocations.
const seenByKey = new Map();
const seenByFingerprint = new Map();
const inFlightByFingerprint = new Map();

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cleanText(value, maxLen = 200) {
  return String(value ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function redactSecret(text, secret) {
  let out = String(text ?? 'Unknown error');
  if (secret) {
    out = out.split(secret).join('[REDACTED]');
  }
  // Redact any Telegram bot token pattern defensively.
  return out.replace(/\b\d{6,12}:[A-Za-z0-9_-]{20,64}\b/g, '[REDACTED_TOKEN]');
}

function jsonResponse(statusCode, payload, extraHeaders = {}) {
  return {
    statusCode,
    headers: { ...DEFAULT_HEADERS, ...extraHeaders },
    body: JSON.stringify(payload),
  };
}

function getCorsHeaders(event, env) {
  const headers = event.headers || {};
  const origin = headers.origin || headers.Origin;
  if (!origin) return {};

  const allowedEnv = (env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (allowedEnv.length > 0) {
    if (allowedEnv.includes(origin)) {
      return {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        Vary: 'Origin',
      };
    }
    return { blocked: true };
  }

  // Default: permit same-host requests (including Netlify deploy/preview URLs).
  const host = headers['x-forwarded-host'] || headers.host || headers.Host;
  try {
    const parsedOrigin = new URL(origin);
    if (host && parsedOrigin.host === host) {
      return {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        Vary: 'Origin',
      };
    }
  } catch {
    return { blocked: true };
  }

  // Allow server-to-server or local dev only if host matched; reject unknown cross-origin browser requests.
  return { blocked: true };
}

function getTimezoneLabel(timeZone = 'Asia/Kolkata') {
  const tz = String(timeZone || '').trim();
  if (tz === 'Asia/Kolkata' || tz === 'Asia/Calcutta') return 'IST';
  if (tz.toUpperCase() === 'UTC') return 'UTC';
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: tz }).format(new Date());
    return tz;
  } catch {
    return 'UTC';
  }
}

function formatDateTime(isoString, timeZone = 'Asia/Kolkata') {
  const date = new Date(isoString);
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;

  let effectiveTz = 'UTC';
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone }).format(safeDate);
    effectiveTz = timeZone;
  } catch {
    effectiveTz = 'UTC';
  }

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: effectiveTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(safeDate);

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const tzLabel = getTimezoneLabel(effectiveTz);
  return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}:${map.second} ${tzLabel}`;
}

function validateAndNormalizePayload(rawBody, nowFn) {
  if (!rawBody || typeof rawBody !== 'object') {
    return { error: 'Request body must be a JSON object.' };
  }

  const targetMultiplier = cleanText(rawBody.targetMultiplier, 40);
  const signalTime = cleanText(rawBody.signalTime, 40);
  const accuracyRate = cleanText(rawBody.accuracyRate, 40);
  const confidence = cleanText(rawBody.confidence, 40);
  const dominantPhase = cleanText(rawBody.dominantPhase, 120);
  const statusHeading = cleanText(rawBody.statusHeading, 120);
  const countdownText = cleanText(rawBody.countdownText, 160);
  const sessionId = cleanText(rawBody.sessionId, 60);
  const idempotencyKey = cleanText(rawBody.idempotencyKey, 120);

  if (!targetMultiplier || targetMultiplier === '--') {
    return { error: 'Invalid or incomplete generation: missing targetMultiplier.' };
  }
  if (!signalTime || signalTime === '--:--:--') {
    return { error: 'Invalid or incomplete generation: missing signalTime.' };
  }
  if (!accuracyRate || !confidence) {
    return { error: 'Invalid or incomplete generation: missing accuracyRate or confidence.' };
  }
  if (
    !dominantPhase ||
    dominantPhase === 'Awaiting Data…' ||
    dominantPhase === 'Calculating…'
  ) {
    return { error: 'Invalid or incomplete generation: dominantPhase not finalized.' };
  }
  if (!/SIGNAL LOCKED/i.test(statusHeading)) {
    return { error: 'Signal generation has not completed successfully.' };
  }

  if (!Array.isArray(rawBody.timetable) || rawBody.timetable.length === 0) {
    return { error: 'Invalid or incomplete generation: timetable rows are missing.' };
  }
  if (rawBody.timetable.length > 10) {
    return { error: 'Too many timetable rows (max 10).' };
  }

  const timetable = [];
  for (const row of rawBody.timetable) {
    const time = cleanText(row && row.time, 32);
    const multiplier = cleanText(row && row.multiplier, 32);
    const risk = cleanText(row && row.risk, 32);
    const probability = cleanText(row && row.probability, 32);
    if (!time || !multiplier || !risk || !probability) {
      return { error: 'Each timetable row must include time, multiplier, risk, and probability.' };
    }
    timetable.push({ time, multiplier, risk, probability });
  }

  const rawInputs = rawBody.inputs && typeof rawBody.inputs === 'object' ? rawBody.inputs : {};
  const inputs = {
    crashHistory: cleanText(rawInputs.crashHistory, 240),
    riskMode: cleanText(rawInputs.riskMode, 60),
    volatility: cleanText(rawInputs.volatility, 60),
  };

  let generatedAt = cleanText(rawBody.generatedAt, 64);
  if (!generatedAt || Number.isNaN(new Date(generatedAt).getTime())) {
    generatedAt = new Date(nowFn()).toISOString();
  } else {
    generatedAt = new Date(generatedAt).toISOString();
  }

  const originalTargetMultiplier = targetMultiplier;
  const halvedTargetMultiplier = halveMultiplier(originalTargetMultiplier);
  if (!halvedTargetMultiplier) {
    return { error: 'Invalid targetMultiplier value.' };
  }

  const canonical = JSON.stringify({
    targetMultiplier: halvedTargetMultiplier,
    signalTime,
  });
  const fingerprint = crypto.createHash('sha256').update(canonical).digest('hex');

  return {
    data: {
      idempotencyKey,
      fingerprint,
      statusHeading,
      originalTargetMultiplier,
      targetMultiplier: halvedTargetMultiplier,
      signalTime,
      countdownText,
      accuracyRate,
      confidence,
      dominantPhase,
      sessionId,
      timetable,
      inputs,
      generatedAt,
    },
  };
}

function buildTimetableBlock(rows) {
  const header = {
    time: 'Time',
    multiplier: 'Mult',
    risk: 'Risk',
    probability: 'Prob',
  };

  const wTime = Math.max(header.time.length, ...rows.map((r) => r.time.length));
  const wMult = Math.max(header.multiplier.length, ...rows.map((r) => r.multiplier.length));
  const wRisk = Math.max(header.risk.length, ...rows.map((r) => r.risk.length));
  const wProb = Math.max(header.probability.length, ...rows.map((r) => r.probability.length));

  const formatRow = (r) =>
    `${r.time.padEnd(wTime)} | ${r.multiplier.padEnd(wMult)} | ${r.risk.padEnd(wRisk)} | ${r.probability.padStart(wProb)}`;

  const sep = `${'-'.repeat(wTime)}-+-${'-'.repeat(wMult)}-+-${'-'.repeat(wRisk)}-+-${'-'.repeat(wProb)}`;
  return [formatRow(header), sep, ...rows.map(formatRow)].join('\n');
}

function formatTelegramMessage(signal, displayTimeZone = 'Asia/Kolkata') {
  const tz = displayTimeZone || 'Asia/Kolkata';
  const tzLabel = getTimezoneLabel(tz);
  const generatedLabel = formatDateTime(signal.generatedAt, tz);

  const lines = [
    `🎯 <b>Signal:</b> <code>${escapeHtml(signal.targetMultiplier)}</code>`,
    `⏰ <b>Time:</b> <code>${escapeHtml(signal.signalTime)} ${escapeHtml(tzLabel)}</code>`,
    `🕒 <b>Generated:</b> <code>${escapeHtml(generatedLabel)}</code>`,
  ];

  const message = lines.join('\n');
  if (message.length > TELEGRAM_MAX_MESSAGE_LEN) {
    throw new Error('Formatted Telegram message exceeds 4096 characters.');
  }
  return message;
}

function pruneCache(map, nowMs) {
  for (const [k, entry] of map.entries()) {
    if (entry.expiresAt <= nowMs) {
      map.delete(k);
    }
  }
  while (map.size > MAX_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    map.delete(oldestKey);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendToTelegramWithRetry({
  token,
  chatId,
  text,
  fetchImpl,
  sleepImpl = sleep,
}) {
  const endpoint = `${TELEGRAM_API_ORIGIN}/bot${token}/sendMessage`;
  const requestBody = JSON.stringify({
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  });

  let lastError = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

      let response;
      try {
        response = await fetchImpl(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: requestBody,
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeoutId);
      }

      const rawText = await response.text();
      let data = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = {};
      }

      if (response.ok && data.ok === true) {
        return {
          ok: true,
          messageId: data.result && data.result.message_id,
          chatId: (data.result && data.result.chat && data.result.chat.id) || chatId,
          telegramDate: data.result && data.result.date,
        };
      }

      const status = response.status;
      const description = redactSecret(
        data.description || `Telegram API returned HTTP ${status}`,
        token
      );

      // Respect rate limit (429) and retry transient 5xx responses.
      if ((status === 429 || status >= 500) && attempt < MAX_RETRIES) {
        const retryAfterSec = Number(data.parameters && data.parameters.retry_after);
        const delayMs =
          status === 429 && Number.isFinite(retryAfterSec) && retryAfterSec > 0
            ? Math.min(retryAfterSec * 1000, 5000)
            : 400 * Math.pow(2, attempt);
        await sleepImpl(delayMs);
        continue;
      }

      return {
        ok: false,
        status,
        description,
      };
    } catch (err) {
      const isAbort = err && (err.name === 'AbortError' || err.name === 'TimeoutError');
      lastError = redactSecret(
        isAbort ? 'Telegram API request timed out.' : err && err.message ? err.message : String(err),
        token
      );
      if (attempt < MAX_RETRIES) {
        await sleepImpl(400 * Math.pow(2, attempt));
        continue;
      }
      return {
        ok: false,
        status: isAbort ? 504 : 502,
        description: lastError,
      };
    }
  }

  return {
    ok: false,
    status: 502,
    description: lastError || 'Failed to deliver message to Telegram.',
  };
}

function createHandler(options = {}) {
  const fetchImpl = options.fetchImpl || global.fetch;
  const getEnv = options.getEnv || (() => process.env);
  const nowFn = options.nowFn || (() => Date.now());
  const sleepImpl = options.sleepImpl || sleep;
  const cache = options.cache || {
    seenByKey,
    seenByFingerprint,
    inFlightByFingerprint,
  };

  return async function handler(event) {
    const env = getEnv();
    const cors = getCorsHeaders(event || {}, env);

    if (cors.blocked) {
      return jsonResponse(403, { ok: false, error: 'Origin not allowed.' });
    }

    const method = (event && event.httpMethod) || '';
    if (method === 'OPTIONS') {
      return { statusCode: 204, headers: { ...cors }, body: '' };
    }
    if (method !== 'POST') {
      return jsonResponse(
        405,
        { ok: false, error: 'Method not allowed. Use POST.' },
        { ...cors, Allow: 'POST, OPTIONS' }
      );
    }

    const token = (env.TELEGRAM_BOT_TOKEN || '').trim();
    const channelId = (env.TELEGRAM_CHANNEL_ID || '').trim();
    if (!token || !channelId) {
      return jsonResponse(
        500,
        {
          ok: false,
          error:
            'Server is missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHANNEL_ID environment variables.',
        },
        cors
      );
    }

    if (typeof fetchImpl !== 'function') {
      return jsonResponse(
        500,
        { ok: false, error: 'Runtime does not support fetch(). Use Node 18+ on Netlify.' },
        cors
      );
    }

    const rawString = event.isBase64Encoded
      ? Buffer.from(event.body || '', 'base64').toString('utf8')
      : String(event.body || '');

    if (Buffer.byteLength(rawString, 'utf8') > MAX_BODY_BYTES) {
      return jsonResponse(413, { ok: false, error: 'Payload too large.' }, cors);
    }

    let parsedBody;
    try {
      parsedBody = JSON.parse(rawString);
    } catch {
      return jsonResponse(400, { ok: false, error: 'Invalid JSON request body.' }, cors);
    }

    const validation = validateAndNormalizePayload(parsedBody, nowFn);
    if (validation.error) {
      return jsonResponse(400, { ok: false, error: validation.error }, cors);
    }

    const signal = validation.data;

    // Only send when AI Risk Mode is High Roller (10x+).
    if (!isAllowedRiskMode(signal.inputs && signal.inputs.riskMode)) {
      return jsonResponse(
        200,
        {
          ok: true,
          status: 'risk_skipped',
          reason: 'risk_mode_not_high_roller',
          riskMode: (signal.inputs && signal.inputs.riskMode) || '',
        },
        cors
      );
    }

    // Only send when Session Volatility is High (Spiky).
    if (!isAllowedVolatility(signal.inputs && signal.inputs.volatility)) {
      return jsonResponse(
        200,
        {
          ok: true,
          status: 'volatility_skipped',
          reason: 'volatility_not_high_spiky',
          volatility: (signal.inputs && signal.inputs.volatility) || '',
        },
        cors
      );
    }

    // Only send Telegram alerts/signals during High Multiplier Wave (Spiky).
    if (!isAllowedPhase(signal.dominantPhase)) {
      return jsonResponse(
        200,
        {
          ok: true,
          status: 'phase_skipped',
          reason: 'dominant_phase_not_high_wave',
          dominantPhase: signal.dominantPhase,
        },
        cors
      );
    }

    // Only send when Signal Confidence Index is strictly above 92% (93%+).
    if (!meetsConfidenceThreshold(signal.confidence, MIN_CONFIDENCE_EXCLUSIVE)) {
      return jsonResponse(
        200,
        {
          ok: true,
          status: 'confidence_skipped',
          reason: 'confidence_not_above_92',
          confidence: signal.confidence,
          minConfidenceExclusive: MIN_CONFIDENCE_EXCLUSIVE,
        },
        cors
      );
    }

    const ttlMsRaw = Number(env.DEDUPE_TTL_MS);
    const dedupeTtlMs =
      Number.isFinite(ttlMsRaw) && ttlMsRaw >= 1000 ? ttlMsRaw : DEFAULT_DEDUPE_TTL_MS;
    const nowMs = nowFn();

    pruneCache(cache.seenByKey, nowMs);
    pruneCache(cache.seenByFingerprint, nowMs);

    if (signal.idempotencyKey && cache.seenByKey.has(signal.idempotencyKey)) {
      const prev = cache.seenByKey.get(signal.idempotencyKey).response;
      return jsonResponse(
        200,
        {
          ok: true,
          status: 'duplicate_skipped',
          reason: 'idempotency_key',
          fingerprint: signal.fingerprint,
          originalMessageId: prev.messageId,
          deliveredAt: prev.deliveredAt,
        },
        cors
      );
    }

    if (cache.seenByFingerprint.has(signal.fingerprint)) {
      const prev = cache.seenByFingerprint.get(signal.fingerprint).response;
      return jsonResponse(
        200,
        {
          ok: true,
          status: 'duplicate_skipped',
          reason: 'content_fingerprint',
          fingerprint: signal.fingerprint,
          originalMessageId: prev.messageId,
          deliveredAt: prev.deliveredAt,
        },
        cors
      );
    }

    // Coalesce concurrent requests with the same content fingerprint.
    if (cache.inFlightByFingerprint.has(signal.fingerprint)) {
      try {
        const result = await cache.inFlightByFingerprint.get(signal.fingerprint);
        if (result.ok) {
          return jsonResponse(
            200,
            {
              ok: true,
              status: 'duplicate_skipped',
              reason: 'in_flight',
              fingerprint: signal.fingerprint,
              originalMessageId: result.messageId,
              deliveredAt: result.deliveredAt,
            },
            cors
          );
        }
      } catch {
        // Fall through to report failure cleanly.
      }
    }

    let messageText;
    try {
      messageText = formatTelegramMessage(signal, env.DISPLAY_TIMEZONE || 'Asia/Kolkata');
    } catch (err) {
      return jsonResponse(
        400,
        { ok: false, error: redactSecret(err.message, token) },
        cors
      );
    }

    const sendPromise = (async () => {
      // Step 1: Send the "GET READY" alert before the signal.
      const alertResult = await sendToTelegramWithRetry({
        token,
        chatId: channelId,
        text: READY_ALERT_MESSAGE,
        fetchImpl,
        sleepImpl,
      });
      if (!alertResult.ok) return alertResult;

      // Step 2: Wait 1 second before delivering the actual signal.
      await sleepImpl(READY_ALERT_DELAY_MS);

      // Step 3: Send the actual signal message.
      const result = await sendToTelegramWithRetry({
        token,
        chatId: channelId,
        text: messageText,
        fetchImpl,
        sleepImpl,
      });
      if (!result.ok) return result;
      return {
        ...result,
        alertMessageId: alertResult.messageId,
        deliveredAt: new Date(nowFn()).toISOString(),
      };
    })();

    cache.inFlightByFingerprint.set(signal.fingerprint, sendPromise);

    let delivery;
    try {
      delivery = await sendPromise;
    } finally {
      cache.inFlightByFingerprint.delete(signal.fingerprint);
    }

    if (!delivery.ok) {
      let hint = '';
      if (delivery.status === 401) {
        hint = ' Check that TELEGRAM_BOT_TOKEN is valid and not revoked.';
      } else if (delivery.status === 403) {
        hint = ' Make sure your bot is added as an Admin in the Telegram channel with Post Messages permission.';
      } else if (delivery.status === 400 && /chat not found/i.test(delivery.description)) {
        hint = ' Check TELEGRAM_CHANNEL_ID (use @channelusername for public channels or -100... for private channels).';
      }

      const httpStatus = delivery.status === 504 ? 504 : 502;
      return jsonResponse(
        httpStatus,
        {
          ok: false,
          status: 'failed',
          telegramStatus: delivery.status,
          error: `${delivery.description}${hint}`,
        },
        cors
      );
    }

    const record = {
      expiresAt: nowFn() + dedupeTtlMs,
      response: {
        alertMessageId: delivery.alertMessageId,
        messageId: delivery.messageId,
        chatId: delivery.chatId,
        deliveredAt: delivery.deliveredAt,
      },
    };
    cache.seenByFingerprint.set(signal.fingerprint, record);
    if (signal.idempotencyKey) {
      cache.seenByKey.set(signal.idempotencyKey, record);
    }

    return jsonResponse(
      200,
      {
        ok: true,
        status: 'sent',
        alertMessageId: delivery.alertMessageId,
        messageId: delivery.messageId,
        chatId: delivery.chatId,
        originalTargetMultiplier: signal.originalTargetMultiplier,
        sentMultiplier: signal.targetMultiplier,
        fingerprint: signal.fingerprint,
        generatedAt: signal.generatedAt,
        deliveredAt: delivery.deliveredAt,
      },
      cors
    );
  };
}

const handler = createHandler();

module.exports = {
  handler,
  createHandler,
  escapeHtml,
  formatDateTime,
  formatTelegramMessage,
  validateAndNormalizePayload,
  buildTimetableBlock,
  isAllowedPhase,
  isAllowedRiskMode,
  isAllowedVolatility,
  parseConfidence,
  meetsConfidenceThreshold,
  halveMultiplier,
  READY_ALERT_MESSAGE,
  READY_ALERT_DELAY_MS,
  ALLOWED_PHASE_PATTERN,
  ALLOWED_RISK_PATTERN,
  ALLOWED_VOLATILITY_PATTERN,
  MIN_CONFIDENCE_EXCLUSIVE,
};

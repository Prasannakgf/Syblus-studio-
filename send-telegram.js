'use strict';

const { handler: defaultCoreHandler } = require('../lib/telegram-handler');

async function readRawBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') return req.body;
    if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
    if (typeof req.body === 'object') return JSON.stringify(req.body);
  }

  // Fallback for runtimes that do not pre-parse req.body.
  if (req && typeof req.on === 'function') {
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  return '';
}

function createVercelHandler(coreHandler = defaultCoreHandler) {
  return async function vercelHandler(req, res) {
    const rawBody = await readRawBody(req || {});
    const event = {
      httpMethod: (req && req.method) || '',
      headers: (req && req.headers) || {},
      body: rawBody,
      isBase64Encoded: false,
    };

    const result = await coreHandler(event);
    const headers = result.headers || {};
    for (const [key, value] of Object.entries(headers)) {
      if (value !== undefined) {
        res.setHeader(key, value);
      }
    }
    res.status(result.statusCode || 200);
    if (typeof res.send === 'function') {
      return res.send(result.body ?? '');
    }
    res.end(result.body ?? '');
  };
}

const vercelHandler = createVercelHandler();
vercelHandler.createVercelHandler = createVercelHandler;

module.exports = vercelHandler;

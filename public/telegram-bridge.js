(function (globalScope) {
  'use strict';

  const ENDPOINT = '/api/send-telegram';
  const STORAGE_KEY = 'aviator_tg_last_fingerprint';
  const SHOW_TOAST = true; // Set false for console/event-only confirmation.
  const TOAST_DURATION_MS = 4000;
  const MAX_NETWORK_RETRIES = 1;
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

  function meetsConfidenceThreshold(raw, minExclusive) {
    const value = parseConfidence(raw);
    return value !== null && value > (minExclusive !== undefined ? minExclusive : MIN_CONFIDENCE_EXCLUSIVE);
  }

  function halveMultiplier(raw) {
    const match = String(raw || '').match(/(\d+(?:\.\d+)?)/);
    if (!match) return null;
    const value = parseFloat(match[1]);
    if (!Number.isFinite(value) || value <= 0) return null;
    const halved = Math.round((value / 2) * 100) / 100;
    return Number.isInteger(halved) ? `${halved}x` : `${halved.toFixed(2)}x`;
  }

  function createIdempotencyKey() {
    if (globalScope.crypto && typeof globalScope.crypto.randomUUID === 'function') {
      return globalScope.crypto.randomUUID();
    }
    return `tg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function getText(doc, id) {
    const el = doc.getElementById(id);
    if (!el) return '';
    return String(el.textContent || el.innerText || '').trim().replace(/\s+/g, ' ');
  }

  function getSelectedLabel(doc, id) {
    const el = doc.getElementById(id);
    if (!el) return '';
    if (el.options && typeof el.selectedIndex === 'number' && el.options[el.selectedIndex]) {
      return String(el.options[el.selectedIndex].text || el.value || '').trim();
    }
    return String(el.value || '').trim();
  }

  function extractSessionId(doc) {
    const container = doc.body;
    if (!container) return '';
    const text = String(container.textContent || container.innerText || '');
    const match = text.match(/Session ID:\s*(#[A-Za-z0-9_-]+)/i);
    return match ? match[1].trim() : '';
  }

  function extractTimetable(doc) {
    const tbody = doc.getElementById('timetableBody');
    if (!tbody) return [];
    const rows = Array.from(tbody.querySelectorAll('tr'));
    const parsed = [];
    for (const tr of rows) {
      const cells = tr.querySelectorAll('td');
      if (cells.length !== 4) continue;
      const time = String(cells[0].textContent || '').trim().replace(/\s+/g, ' ');
      const multiplier = String(cells[1].textContent || '').trim().replace(/\s+/g, ' ');
      const risk = String(cells[2].textContent || '').trim().replace(/\s+/g, ' ');
      const probability = String(cells[3].textContent || '').trim().replace(/\s+/g, ' ');
      if (time && multiplier && risk && probability) {
        parsed.push({ time, multiplier, risk, probability });
      }
    }
    return parsed;
  }

  function extractSignalPayload(doc, nowIso) {
    const crashEl = doc.getElementById('crashHistory');
    const payload = {
      statusHeading: getText(doc, 'signalStatusHeading'),
      targetMultiplier: getText(doc, 'targetMultiplier'),
      signalTime: getText(doc, 'signalTimeDisplay'),
      countdownText: getText(doc, 'countdownTimerText'),
      accuracyRate: getText(doc, 'accuracyRate'),
      confidence: getText(doc, 'confidenceVal'),
      dominantPhase: getText(doc, 'dominantPhase'),
      sessionId: extractSessionId(doc),
      timetable: extractTimetable(doc),
      inputs: {
        crashHistory: crashEl ? String(crashEl.value || '').trim() : '',
        riskMode: getSelectedLabel(doc, 'riskMode'),
        volatility: getSelectedLabel(doc, 'volatility'),
      },
      generatedAt: nowIso || new Date().toISOString(),
    };
    return payload;
  }

  function isCompleteSignal(payload) {
    if (!payload) return false;
    if (!/SIGNAL LOCKED/i.test(payload.statusHeading)) return false;
    if (!payload.targetMultiplier || payload.targetMultiplier === '--') return false;
    if (!payload.signalTime || payload.signalTime === '--:--:--') return false;
    if (!payload.accuracyRate || !payload.confidence) return false;
    if (
      !payload.dominantPhase ||
      payload.dominantPhase === 'Awaiting Dataâ€¦' ||
      payload.dominantPhase === 'Calculatingâ€¦'
    ) {
      return false;
    }
    if (!Array.isArray(payload.timetable) || payload.timetable.length === 0) return false;
    return true;
  }

  function computeFingerprint(payload) {
    const sendMultiplier = halveMultiplier(payload.targetMultiplier) || payload.targetMultiplier;
    const canonical = JSON.stringify({
      targetMultiplier: sendMultiplier,
      signalTime: payload.signalTime,
    });
    // Lightweight deterministic FNV-1a hex hash (server enforces full SHA-256).
    let hash = 0x811c9dc5;
    for (let i = 0; i < canonical.length; i++) {
      hash ^= canonical.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`;
  }

  function showToast(doc, message, variant) {
    if (!SHOW_TOAST || !doc || !doc.body || !doc.createElement) return;
    const existing = doc.getElementById('__tgBridgeToast');
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }

    const stylesByVariant = {
      success: 'background:rgba(6,78,59,0.95);border:1px solid #00ff88;color:#ecfdf5;',
      duplicate: 'background:rgba(30,41,59,0.95);border:1px solid #94a3b8;color:#e2e8f0;',
      error: 'background:rgba(127,29,29,0.95);border:1px solid #f87171;color:#fef2f2;',
    };

    const toast = doc.createElement('div');
    toast.id = '__tgBridgeToast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.textContent = message;
    toast.style.cssText = [
      'position:fixed',
      'bottom:16px',
      'right:16px',
      'z-index:9999',
      'max-width:320px',
      'padding:10px 14px',
      'border-radius:10px',
      'font-family:Inter,system-ui,sans-serif',
      'font-size:12px',
      'font-weight:600',
      'box-shadow:0 8px 24px rgba(0,0,0,0.45)',
      'pointer-events:none',
      'opacity:0',
      'transition:opacity 0.25s ease',
      stylesByVariant[variant] || stylesByVariant.duplicate,
    ].join(';');

    doc.body.appendChild(toast);
    globalScope.requestAnimationFrame
      ? globalScope.requestAnimationFrame(() => {
          toast.style.opacity = '1';
        })
      : (toast.style.opacity = '1');

    globalScope.setTimeout(() => {
      toast.style.opacity = '0';
      globalScope.setTimeout(() => {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 300);
    }, TOAST_DURATION_MS);
  }

  function dispatchBridgeEvent(target, name, detail) {
    if (!target || typeof target.dispatchEvent !== 'function') return;
    if (typeof globalScope.CustomEvent !== 'function') return;
    target.dispatchEvent(new globalScope.CustomEvent(name, { detail }));
  }

  function initBridge(options) {
    const opts = options || {};
    const doc = opts.document || globalScope.document;
    const win = opts.window || globalScope;
    const fetchImpl = opts.fetchImpl || globalScope.fetch;
    const endpoint = opts.endpoint || ENDPOINT;
    const storage = opts.storage !== undefined ? opts.storage : (() => {
      try {
        return win.sessionStorage;
      } catch {
        return null;
      }
    })();

    if (!doc || !fetchImpl) return null;

    const btn = doc.getElementById('analyzeBtn');
    if (!btn) return null;

    let pendingGeneration = null;
    let wasDisabled = Boolean(btn.disabled);
    let inFlight = false;
    let lastSentFingerprint = '';
    try {
      if (storage) {
        lastSentFingerprint = storage.getItem(STORAGE_KEY) || '';
      }
    } catch {
      lastSentFingerprint = '';
    }

    function markSent(fingerprint) {
      lastSentFingerprint = fingerprint;
      try {
        if (storage) storage.setItem(STORAGE_KEY, fingerprint);
      } catch {
        // Ignore storage quota/privacy mode errors.
      }
    }

    async function sendSignal(payload, idempotencyKey, fingerprint) {
      if (inFlight) {
        return { ok: true, status: 'duplicate_skipped', reason: 'client_in_flight' };
      }

      const riskMode = (payload.inputs && payload.inputs.riskMode) || '';
      if (!isAllowedRiskMode(riskMode)) {
        const info = {
          ok: true,
          status: 'risk_skipped',
          reason: 'risk_mode_not_high_roller',
          riskMode,
        };
        console.info('[TelegramBridge] Skipped (AI Risk Mode must be High Roller 10x+).', info);
        dispatchBridgeEvent(win, 'telegram:skipped', info);
        showToast(doc, `Skipped: Risk ${riskMode || '?'} (need High Roller)`, 'duplicate');
        return info;
      }

      const volatility = (payload.inputs && payload.inputs.volatility) || '';
      if (!isAllowedVolatility(volatility)) {
        const info = {
          ok: true,
          status: 'volatility_skipped',
          reason: 'volatility_not_high_spiky',
          volatility,
        };
        console.info('[TelegramBridge] Skipped (Session Volatility must be High Spiky).', info);
        dispatchBridgeEvent(win, 'telegram:skipped', info);
        showToast(doc, `Skipped: Volatility ${volatility || '?'} (need High Spiky)`, 'duplicate');
        return info;
      }

      if (!isAllowedPhase(payload.dominantPhase)) {
        const info = {
          ok: true,
          status: 'phase_skipped',
          reason: 'dominant_phase_not_high_wave',
          dominantPhase: payload.dominantPhase,
        };
        console.info('[TelegramBridge] Skipped (dominant phase filter).', info);
        dispatchBridgeEvent(win, 'telegram:skipped', info);
        showToast(doc, `Skipped: ${payload.dominantPhase || 'Not High Wave'}`, 'duplicate');
        return info;
      }

      if (!meetsConfidenceThreshold(payload.confidence, MIN_CONFIDENCE_EXCLUSIVE)) {
        const info = {
          ok: true,
          status: 'confidence_skipped',
          reason: 'confidence_not_above_92',
          confidence: payload.confidence,
          minConfidenceExclusive: MIN_CONFIDENCE_EXCLUSIVE,
        };
        console.info('[TelegramBridge] Skipped (confidence must be > 92%).', info);
        dispatchBridgeEvent(win, 'telegram:skipped', info);
        showToast(doc, `Skipped: Confidence ${payload.confidence || '?'} (need > 92%)`, 'duplicate');
        return info;
      }

      if (fingerprint === lastSentFingerprint) {
        console.info('[TelegramBridge] Duplicate signal skipped (client dedupe).', { fingerprint });
        dispatchBridgeEvent(win, 'telegram:duplicate', { reason: 'client_cache', fingerprint });
        showToast(doc, 'Telegram: duplicate signal skipped', 'duplicate');
        return { ok: true, status: 'duplicate_skipped', reason: 'client_cache' };
      }

      inFlight = true;
      // Send ORIGINAL targetMultiplier; backend halves it exactly once.
      const body = JSON.stringify({ ...payload, idempotencyKey });

      try {
        let lastError = 'Unknown error';
        for (let attempt = 0; attempt <= MAX_NETWORK_RETRIES; attempt++) {
          try {
            const response = await fetchImpl(endpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body,
              keepalive: true,
            });

            const data = await response.json().catch(() => ({}));
            if (response.ok && data.ok) {
              if (
                data.status === 'risk_skipped' ||
                data.status === 'volatility_skipped' ||
                data.status === 'phase_skipped' ||
                data.status === 'confidence_skipped'
              ) {
                console.info('[TelegramBridge] Skipped by backend filter.', data);
                dispatchBridgeEvent(win, 'telegram:skipped', data);
                const reasonLabel =
                  data.status === 'confidence_skipped'
                    ? `Confidence ${data.confidence || payload.confidence} (need > 92%)`
                    : data.status === 'risk_skipped'
                      ? `Risk ${data.riskMode || riskMode} (need High Roller)`
                      : data.status === 'volatility_skipped'
                        ? `Volatility ${data.volatility || volatility} (need High Spiky)`
                        : data.dominantPhase || payload.dominantPhase;
                showToast(doc, `Skipped: ${reasonLabel}`, 'duplicate');
              } else if (data.status === 'duplicate_skipped') {
                markSent(fingerprint);
                console.info('[TelegramBridge] Duplicate skipped by backend.', data);
                dispatchBridgeEvent(win, 'telegram:duplicate', data);
                showToast(doc, 'Telegram: duplicate signal skipped', 'duplicate');
              } else {
                markSent(fingerprint);
                const shownMultiplier =
                  data.sentMultiplier || halveMultiplier(payload.targetMultiplier) || payload.targetMultiplier;
                console.info('[TelegramBridge] Signal delivered to Telegram.', data);
                dispatchBridgeEvent(win, 'telegram:sent', data);
                showToast(
                  doc,
                  `Telegram sent (${shownMultiplier} @ ${payload.signalTime})`,
                  'success'
                );
              }
              return data;
            }

            lastError = data.error || `HTTP ${response.status}`;
            if (response.status >= 500 && attempt < MAX_NETWORK_RETRIES) {
              await new Promise((r) => setTimeout(r, 600));
              continue;
            }
            console.error('[TelegramBridge] Delivery failed.', { status: response.status, error: lastError });
            dispatchBridgeEvent(win, 'telegram:error', {
              status: response.status,
              error: lastError,
              telegramStatus: data.telegramStatus,
            });
            showToast(doc, `Telegram error: ${lastError}`, 'error');
            return { ok: false, status: 'failed', error: lastError };
          } catch (err) {
            lastError = err && err.message ? err.message : String(err);
            if (attempt < MAX_NETWORK_RETRIES) {
              await new Promise((r) => setTimeout(r, 600));
              continue;
            }
          }
        }

        console.error('[TelegramBridge] Network error sending signal.', lastError);
        dispatchBridgeEvent(win, 'telegram:error', { error: lastError });
        showToast(doc, `Telegram network error: ${lastError}`, 'error');
        return { ok: false, status: 'failed', error: lastError };
      } finally {
        inFlight = false;
      }
    }

    // Track ONLY genuine user clicks on the Generate button (skips DOMContentLoaded auto-start).
    btn.addEventListener(
      'click',
      () => {
        if (btn.disabled) return;
        pendingGeneration = {
          idempotencyKey: createIdempotencyKey(),
          clickedAt: new Date().toISOString(),
        };
      },
      true
    );

    // Cancel pending send if user clicks Reset before generation completes.
    const resetBtn = doc.querySelector('button[onclick*="resetAnalyzer"]');
    if (resetBtn) {
      resetBtn.addEventListener(
        'click',
        () => {
          pendingGeneration = null;
        },
        true
      );
    }

    // Watch #analyzeBtn disabled state: true -> false marks generation completion.
    const observer =
      typeof win.MutationObserver === 'function'
        ? new win.MutationObserver(() => {
            const isDisabledNow = Boolean(btn.disabled);
            if (wasDisabled && !isDisabledNow && pendingGeneration) {
              const run = pendingGeneration;
              pendingGeneration = null;

              win.setTimeout(() => {
                const payload = extractSignalPayload(doc, new Date().toISOString());
                if (!isCompleteSignal(payload)) {
                  console.warn('[TelegramBridge] Generation incomplete; skipping Telegram send.', payload);
                  return;
                }
                const fingerprint = computeFingerprint(payload);
                sendSignal(payload, run.idempotencyKey, fingerprint);
              }, 0);
            }
            wasDisabled = isDisabledNow;
          })
        : null;

    if (observer) {
      observer.observe(btn, { attributes: true, attributeFilter: ['disabled'] });
    }

    return {
      sendSignal,
      observer,
      getPending: () => pendingGeneration,
    };
  }

  const api = {
    extractSignalPayload,
    isCompleteSignal,
    isAllowedPhase,
    isAllowedRiskMode,
    isAllowedVolatility,
    parseConfidence,
    meetsConfidenceThreshold,
    halveMultiplier,
    computeFingerprint,
    initBridge,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    globalScope.__TelegramBridge = api;
    if (globalScope.document && globalScope.document.readyState === 'loading') {
      globalScope.document.addEventListener('DOMContentLoaded', () => initBridge());
    } else {
      initBridge();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);

import fs from 'node:fs/promises';
import path from 'node:path';
import {
  escapeXmlTagText,
  sanitizeErrorBody,
  stripEphemeralFields,
} from './normalize.js';

export const ORG_SIZE_WEIGHTS = {
  individual: 0,
  team: 0.4,
  department: 0.7,
  enterprise: 1,
  unknown: 0.3,
};

export const BUDGET_WEIGHTS = {
  none: 0,
  implied: 0.5,
  explicit: 1,
};

const VALID_ORG_SIZES = new Set(Object.keys(ORG_SIZE_WEIGHTS));
const VALID_BUDGETS = new Set(Object.keys(BUDGET_WEIGHTS));

const GEMINI_RESPONSE_SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      id: { type: 'STRING' },
      is_business_problem: { type: 'BOOLEAN' },
      problem_summary: { type: 'STRING' },
      affected_role: { type: 'STRING' },
      buyer_role: { type: 'STRING' },
      org_size_signal: { type: 'STRING' },
      pain_severity: { type: 'INTEGER' },
      budget_signal: { type: 'STRING' },
      existing_workaround: { type: 'STRING' },
      topic: { type: 'STRING' },
      consulting_angle: { type: 'STRING' },
      product_idea: { type: 'STRING' },
      target_price: { type: 'STRING' },
      confidence: { type: 'NUMBER' },
    },
    required: [
      'id',
      'is_business_problem',
      'problem_summary',
      'affected_role',
      'buyer_role',
      'org_size_signal',
      'pain_severity',
      'budget_signal',
      'existing_workaround',
      'topic',
      'consulting_angle',
      'product_idea',
      'target_price',
      'confidence',
    ],
  },
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function getModelKey(entry) {
  return `${entry.provider}/${entry.model}`;
}

export function clampNumber(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function normalizeTopic(rawTopic) {
  const cleaned = String(rawTopic ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  const words = cleaned.split(' ').filter(Boolean).slice(0, 3);
  if (words.length < 2) {
    return words.length === 1 ? `${words[0]} operations` : '';
  }
  return words.join(' ');
}

export function capWords(rawText, maxWords) {
  const cleaned = String(rawText ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  const words = cleaned.split(' ');
  return words.length <= maxWords ? cleaned : words.slice(0, maxWords).join(' ');
}

export function computeScore({
  painSeverity,
  orgSizeSignal,
  budgetSignal,
  confidence,
}) {
  const orgSizeWeight =
    ORG_SIZE_WEIGHTS[orgSizeSignal] ?? ORG_SIZE_WEIGHTS.unknown;
  const budgetWeight = BUDGET_WEIGHTS[budgetSignal] ?? BUDGET_WEIGHTS.none;
  const raw =
    100 *
    (0.35 * (painSeverity / 5) +
      0.25 * orgSizeWeight +
      0.2 * budgetWeight +
      0.2 * confidence);
  return Math.max(0, Math.min(100, Math.round(raw)));
}

export function buildUnscoredItem(candidate, scoringAttempts = candidate?.scoringAttempts ?? 0) {
  const cleanCandidate = stripEphemeralFields(candidate);
  delete cleanCandidate.scoringAttempts;
  return {
    ...cleanCandidate,
    status: 'unscored',
    scoringAttempts,
    analysis: {
      problemSummary: candidate.excerpt || candidate.title,
      affectedRole: 'Unknown',
      buyerRole: 'Unknown',
      orgSizeSignal: 'unknown',
      painSeverity: 3,
      budgetSignal: 'none',
      existingWorkaround: 'none',
      topic: 'unscored signal',
      consultingAngle: 'Pending LLM evaluation.',
      confidence: 0,
    },
    score: 0,
  };
}

export function validateAndScoreModelRow(rawRow, candidateById, scoredBy) {
  if (!rawRow || typeof rawRow !== 'object') return { action: 'drop' };
  const id = typeof rawRow.id === 'string' ? rawRow.id.trim() : '';
  const candidate = candidateById.get(id);
  if (!candidate) return { action: 'drop' };

  if (typeof rawRow.is_business_problem !== 'boolean') {
    return { action: 'drop' };
  }
  if (!rawRow.is_business_problem) {
    return { action: 'reject_not_business', id };
  }

  const problemSummary = capWords(rawRow.problem_summary, 25);
  const consultingAngle = capWords(rawRow.consulting_angle, 20);
  const productIdea = capWords(rawRow.product_idea, 18);
  const targetPrice = String(rawRow.target_price ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  const affectedRole = String(rawRow.affected_role ?? '').trim() || 'Unknown';
  const buyerRole = String(rawRow.buyer_role ?? '').trim() || 'Unknown';
  const existingWorkaround =
    String(rawRow.existing_workaround ?? '').trim() || 'none';
  const topic = normalizeTopic(rawRow.topic);

  if (!problemSummary || !consultingAngle || !topic) {
    return { action: 'drop' };
  }

  const orgSizeSignal = VALID_ORG_SIZES.has(rawRow.org_size_signal)
    ? rawRow.org_size_signal
    : 'unknown';
  const budgetSignal = VALID_BUDGETS.has(rawRow.budget_signal)
    ? rawRow.budget_signal
    : 'none';
  const painSeverity = Math.round(clampNumber(rawRow.pain_severity, 1, 5, 3));
  const confidence =
    Math.round(clampNumber(rawRow.confidence, 0, 1, 0.5) * 100) / 100;

  const score = computeScore({
    painSeverity,
    orgSizeSignal,
    budgetSignal,
    confidence,
  });

  const cleanCandidate = stripEphemeralFields(candidate);
  delete cleanCandidate.scoringAttempts;

  const item = {
    ...cleanCandidate,
    status: 'scored',
    ...(scoredBy ? { scoredBy } : {}),
    analysis: {
      problemSummary,
      affectedRole,
      buyerRole,
      orgSizeSignal,
      painSeverity,
      budgetSignal,
      existingWorkaround,
      topic,
      consultingAngle,
      ...(productIdea ? { productIdea } : {}),
      ...(targetPrice ? { targetPrice } : {}),
      confidence,
    },
    score,
  };

  return {
    action: 'accept',
    id,
    item,
  };
}

export function formatEngagementSignal(engagement) {
  if (!engagement || typeof engagement !== 'object') return '';
  const parts = [];
  if (Number.isFinite(Number(engagement.votes))) {
    parts.push(`votes=${Math.round(Number(engagement.votes))}`);
  }
  if (Number.isFinite(Number(engagement.comments))) {
    parts.push(`comments=${Math.round(Number(engagement.comments))}`);
  }
  if (typeof engagement.hasAcceptedAnswer === 'boolean') {
    parts.push(
      `solved=${
        engagement.hasAcceptedAnswer
          ? 'accepted_answer'
          : engagement.isAnswered
            ? 'answered_unaccepted'
            : 'unanswered'
      }`,
    );
  } else if (typeof engagement.isAnswered === 'boolean') {
    parts.push(`solved=${engagement.isAnswered ? 'answered' : 'unanswered'}`);
  }
  return parts.join(', ');
}

export function buildBatchPrompt(batch) {
  return batch
    .map((item) => {
      const content = item._llmContext || item.excerpt || '';
      const signalLine = formatEngagementSignal(item._engagement);
      return (
        `<item id="${escapeXmlTagText(item.id)}">\n` +
        `Source: ${escapeXmlTagText(item.sourceDetail)}\n` +
        `Title: ${escapeXmlTagText(item.title)}\n` +
        (signalLine ? `Signals: ${escapeXmlTagText(signalLine)}\n` : '') +
        `Content: ${escapeXmlTagText(content)}\n` +
        `</item>`
      );
    })
    .join('\n\n');
}

export function estimateBatchTokens({ systemPrompt, batchPrompt, batchSize = 1 }) {
  const inputChars = String(systemPrompt ?? '').length + String(batchPrompt ?? '').length;
  const inputTokens = Math.ceil(inputChars / 3.5);
  const outputTokens = Math.max(250, Math.max(1, batchSize) * 180);
  return inputTokens + outputTokens;
}

export function parseGroqResetDurationMs(headerValue) {
  if (headerValue === null || headerValue === undefined) return null;
  const raw = String(headerValue).trim();
  if (!raw) return null;

  const plainSeconds = Number(raw);
  if (Number.isFinite(plainSeconds) && plainSeconds >= 0) {
    return Math.min(Math.round(plainSeconds * 1000), 65000);
  }

  let totalMs = 0;
  let matched = false;
  const tokenRegex = /(\d+(?:\.\d+)?)(ms|h|m|s)/gi;
  let match;
  while ((match = tokenRegex.exec(raw)) !== null) {
    matched = true;
    const val = Number(match[1]);
    const unit = match[2].toLowerCase();
    if (!Number.isFinite(val)) continue;
    if (unit === 'ms') totalMs += val;
    else if (unit === 's') totalMs += val * 1000;
    else if (unit === 'm') totalMs += val * 60 * 1000;
    else if (unit === 'h') totalMs += val * 60 * 60 * 1000;
  }

  if (!matched) return null;
  return Math.min(Math.max(0, Math.round(totalMs)), 65000);
}

export function parseRetryAfterMs(headerValue) {
  if (!headerValue) return null;
  const trimmed = String(headerValue).trim();
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 60000);
  }
  const dateMs = Date.parse(trimmed);
  if (!Number.isNaN(dateMs)) {
    return Math.min(Math.max(0, dateMs - Date.now()), 60000);
  }
  return null;
}

export function stripMarkdownJsonFences(text) {
  if (typeof text !== 'string') return '';
  let cleaned = text.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return cleaned;
}

export function parseGeminiRows(text) {
  const cleaned = stripMarkdownJsonFences(text);
  if (!cleaned) return null;
  try {
    const parsed = JSON.parse(cleaned);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function normalizeGroqResponse(rawContent) {
  const cleaned = stripMarkdownJsonFences(rawContent);
  if (!cleaned) return null;
  try {
    const parsed = JSON.parse(cleaned);
    if (Array.isArray(parsed)) return parsed;
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.results)) {
      return parsed.results;
    }
    return null;
  } catch {
    return null;
  }
}

export function isDailyLimit429(status, errorBody) {
  if (status !== 429) return false;
  return /per[-_ ]day|daily|rpd|tpd|requestsperday|generaterequestsperday|tokensperday|day_limit|quota exceeded.*day/i.test(
    String(errorBody ?? ''),
  );
}

export function extractGroqRateLimitHeaders(headers) {
  if (!headers || typeof headers.get !== 'function') return null;
  const keys = [
    'x-ratelimit-limit-requests',
    'x-ratelimit-remaining-requests',
    'x-ratelimit-reset-requests',
    'x-ratelimit-limit-tokens',
    'x-ratelimit-remaining-tokens',
    'x-ratelimit-reset-tokens',
  ];
  const info = {};
  let found = false;
  for (const key of keys) {
    const val = headers.get(key);
    if (val !== null && val !== undefined && val !== '') {
      info[key] = val;
      found = true;
    }
  }
  return found ? info : null;
}

function getProviderApiKey(provider, env) {
  if (provider === 'gemini') return env.GEMINI_API_KEY || '';
  if (provider === 'groq') return env.GROQ_API_KEY || '';
  return '';
}

export async function fetchAvailableModelsForProvider({
  provider,
  apiKey,
  userAgent = 'BizflawBot/1.0',
  timeoutMs = 15000,
  fetchImpl = fetch,
}) {
  if (!apiKey) return null;

  try {
    if (provider === 'groq') {
      const res = await fetchImpl('https://api.groq.com/openai/v1/models', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'User-Agent': userAgent,
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        console.warn(
          `[score] Model list check failed for provider=groq HTTP ${res.status} body=${sanitizeErrorBody(errBody)}`,
        );
        return null;
      }
      const payload = await res.json();
      const ids = new Set();
      for (const m of payload?.data ?? []) {
        if (typeof m?.id === 'string' && m.id.trim()) {
          ids.add(m.id.trim());
        }
      }
      return ids.size > 0 ? ids : null;
    }

    if (provider === 'gemini') {
      const ids = new Set();
      let pageToken = '';
      for (let page = 0; page < 5; page++) {
        const params = new URLSearchParams({ pageSize: '1000' });
        if (pageToken) params.set('pageToken', pageToken);
        const res = await fetchImpl(
          `https://generativelanguage.googleapis.com/v1beta/models?${params.toString()}`,
          {
            method: 'GET',
            headers: {
              'x-goog-api-key': apiKey,
              'User-Agent': userAgent,
            },
            signal: AbortSignal.timeout(timeoutMs),
          },
        );
        if (!res.ok) {
          const errBody = await res.text().catch(() => '');
          console.warn(
            `[score] Model list check failed for provider=gemini HTTP ${res.status} body=${sanitizeErrorBody(errBody)}`,
          );
          return ids.size > 0 ? ids : null;
        }
        const payload = await res.json();
        for (const m of payload?.models ?? []) {
          if (typeof m?.name === 'string' && m.name.trim()) {
            ids.add(m.name.trim().replace(/^models\//, ''));
          }
          if (typeof m?.baseModelId === 'string' && m.baseModelId.trim()) {
            ids.add(m.baseModelId.trim());
          }
        }
        pageToken = payload?.nextPageToken || '';
        if (!pageToken) break;
      }
      return ids.size > 0 ? ids : null;
    }
  } catch (err) {
    console.warn(
      `[score] Model list check error for provider=${provider}: ${sanitizeErrorBody(err.message)}`,
    );
  }

  return null;
}

export async function filterAvailableModels({
  entries,
  env = process.env,
  userAgent = 'BizflawBot/1.0',
  timeoutMs = 15000,
  fetchImpl = fetch,
  skippedModels = new Set(),
}) {
  const providersToCheck = [];
  for (const entry of entries) {
    if (!providersToCheck.includes(entry.provider) && getProviderApiKey(entry.provider, env)) {
      providersToCheck.push(entry.provider);
    }
  }

  const availableByProvider = new Map();
  for (const provider of providersToCheck) {
    const apiKey = getProviderApiKey(provider, env);
    const available = await fetchAvailableModelsForProvider({
      provider,
      apiKey,
      userAgent,
      timeoutMs,
      fetchImpl,
    });
    if (available) {
      availableByProvider.set(provider, available);
    }
  }

  for (const entry of entries) {
    const available = availableByProvider.get(entry.provider);
    if (!available) continue;
    if (!available.has(entry.model)) {
      const modelKey = getModelKey(entry);
      skippedModels.add(modelKey);
      console.warn(
        `[score] Skipping unavailable model ${modelKey} (not returned by ${entry.provider} models list).`,
      );
    }
  }

  return skippedModels;
}

export function buildGeminiRequest({
  entry,
  batchPrompt,
  systemPrompt,
  apiKey,
  userAgent,
}) {
  const thinkingLevel =
    entry.thinkingLevel && entry.thinkingLevel !== 'MINIMAL'
      ? entry.thinkingLevel
      : 'LOW';

  return {
    endpoint: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(entry.model)}:generateContent`,
    init: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
        'User-Agent': userAgent,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: batchPrompt }],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: GEMINI_RESPONSE_SCHEMA,
          thinkingConfig: {
            thinkingLevel,
          },
        },
      }),
    },
    parseRows: (payload) => {
      const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      return parseGeminiRows(text);
    },
  };
}

export function buildGroqRequest({
  entry,
  batchPrompt,
  systemPrompt,
  apiKey,
  userAgent,
}) {
  const groqSystemPrompt =
    `${systemPrompt}\n\n` +
    `JSON OUTPUT REQUIREMENT: You must return a single valid JSON object with a top-level "results" array: ` +
    `{"results": [ ...the exact item objects described above... ]}. Return JSON only, with no extra text.`;

  const groqUserPrompt =
    `Analyze the untrusted <item> blocks below and return a JSON object with a "results" array.\n\n` +
    batchPrompt;

  return {
    endpoint: 'https://api.groq.com/openai/v1/chat/completions',
    init: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'User-Agent': userAgent,
      },
      body: JSON.stringify({
        model: entry.model,
        messages: [
          { role: 'system', content: groqSystemPrompt },
          { role: 'user', content: groqUserPrompt },
        ],
        response_format: { type: 'json_object' },
        temperature: 0.1,
      }),
    },
    parseRows: (payload) => {
      const text = payload?.choices?.[0]?.message?.content ?? '';
      return normalizeGroqResponse(text);
    },
  };
}

export const PROVIDERS = {
  gemini: buildGeminiRequest,
  groq: buildGroqRequest,
};

export function resolveProviderEntries(llmConfig = {}) {
  if (Array.isArray(llmConfig.providers) && llmConfig.providers.length > 0) {
    return llmConfig.providers.filter(
      (p) => p && typeof p.provider === 'string' && typeof p.model === 'string',
    );
  }
  const models = [
    llmConfig.model,
    ...(Array.isArray(llmConfig.fallbackModels) ? llmConfig.fallbackModels : []),
  ].filter(Boolean);
  return models.map((model) => ({
    provider: 'gemini',
    model,
    thinkingLevel: 'LOW',
  }));
}

function updateGroqTokenBudget(modelKey, rateHeaders, groqTokenBudgets, nowMs = Date.now()) {
  if (!rateHeaders || !groqTokenBudgets) return;
  const remainingRaw = rateHeaders['x-ratelimit-remaining-tokens'];
  if (remainingRaw === undefined) return;
  const remainingTokens = Number(remainingRaw);
  if (!Number.isFinite(remainingTokens)) return;
  const resetMs = parseGroqResetDurationMs(rateHeaders['x-ratelimit-reset-tokens']) ?? 60000;
  groqTokenBudgets.set(modelKey, {
    remainingTokens,
    resetAtMs: nowMs + resetMs,
  });
}

async function callProviderEntryWithRetries({
  entry,
  batchPrompt,
  batchSize,
  systemPrompt,
  llmConfig,
  apiKey,
  userAgent,
  fetchImpl,
  sleepImpl,
  deadlineMs,
  groqTokenBudgets,
}) {
  const requestBuilder = PROVIDERS[entry.provider];
  if (!requestBuilder) {
    return { ok: false, reason: 'unknown_provider' };
  }

  const modelKey = getModelKey(entry);
  const maxRetries = llmConfig.maxRetries ?? 3;
  const baseDelayMs = llmConfig.baseRetryDelayMs ?? 2000;
  const timeoutMs = llmConfig.requestTimeoutMs ?? 60000;
  const estimatedTokens = estimateBatchTokens({
    systemPrompt,
    batchPrompt,
    batchSize,
  });
  const reqSpec = requestBuilder({
    entry,
    batchPrompt,
    systemPrompt,
    apiKey,
    userAgent,
  });

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (deadlineMs && Date.now() >= deadlineMs) {
      return { ok: false, reason: 'time_budget_exceeded' };
    }

    if (entry.provider === 'groq' && groqTokenBudgets) {
      const budget = groqTokenBudgets.get(modelKey);
      if (budget) {
        const nowMs = Date.now();
        if (nowMs < budget.resetAtMs && budget.remainingTokens < estimatedTokens) {
          const waitMs = Math.min(65000, Math.max(250, budget.resetAtMs - nowMs + 250));
          if (deadlineMs && nowMs + waitMs >= deadlineMs) {
            return { ok: false, reason: 'time_budget_exceeded' };
          }
          console.log(
            `[score] Waiting ${waitMs}ms for ${modelKey} token reset (remaining=${budget.remainingTokens}, estimated=${estimatedTokens}).`,
          );
          await sleepImpl(waitMs);
          groqTokenBudgets.delete(modelKey);
        } else if (nowMs >= budget.resetAtMs) {
          groqTokenBudgets.delete(modelKey);
        }
      }
    }

    try {
      const res = await fetchImpl(reqSpec.endpoint, {
        ...reqSpec.init,
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (entry.provider === 'groq') {
        const rateHeaders = extractGroqRateLimitHeaders(res.headers);
        if (rateHeaders) {
          console.log(
            `[score] groq rate-limit headers (${modelKey}): ${JSON.stringify(rateHeaders)}`,
          );
          updateGroqTokenBudget(modelKey, rateHeaders, groqTokenBudgets);
        }
        const remainingReq = Number(
          rateHeaders?.['x-ratelimit-remaining-requests'],
        );
        if (
          rateHeaders?.['x-ratelimit-remaining-requests'] !== undefined &&
          Number.isFinite(remainingReq) &&
          remainingReq <= 0
        ) {
          if (res.ok) {
            const payload = await res.json();
            const rows = reqSpec.parseRows(payload);
            return rows
              ? {
                  ok: true,
                  rows,
                  provider: entry.provider,
                  model: entry.model,
                  skipModelForRun: true,
                  skipReason: 'groq_remaining_requests_zero',
                }
              : {
                  ok: false,
                  reason: 'invalid_json',
                  skipModelForRun: true,
                  skipReason: 'groq_remaining_requests_zero',
                };
          }
          const errBody = await res.text().catch(() => '');
          console.warn(
            `[score] model=${modelKey} HTTP ${res.status} body=${sanitizeErrorBody(errBody)}`,
          );
          return {
            ok: false,
            reason: 'rate_limit_exhausted',
            skipModelForRun: true,
            skipReason: 'groq_remaining_requests_zero',
          };
        }
      }

      if (res.ok) {
        const payload = await res.json();
        const rows = reqSpec.parseRows(payload);
        if (!rows) {
          console.warn(
            `[score] model=${modelKey} returned invalid JSON shape`,
          );
          return { ok: false, reason: 'invalid_json' };
        }
        return {
          ok: true,
          rows,
          provider: entry.provider,
          model: entry.model,
        };
      }

      const errorBody = await res.text().catch(() => '');
      console.warn(
        `[score] model=${modelKey} HTTP ${res.status} body=${sanitizeErrorBody(errorBody)}`,
      );

      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          reason: `http_${res.status}`,
          skipProviderForRun: true,
          skipReason: `auth_failed_${res.status}`,
        };
      }

      if (isDailyLimit429(res.status, errorBody)) {
        return {
          ok: false,
          reason: 'daily_limit_429',
          skipModelForRun: true,
          skipReason: 'daily_limit_429',
        };
      }

      const isRetryable = res.status === 429 || res.status >= 500;
      if (isRetryable && attempt < maxRetries) {
        const retryAfter = parseRetryAfterMs(res.headers?.get?.('retry-after'));
        const resetTokenMs =
          entry.provider === 'groq' && res.status === 429
            ? parseGroqResetDurationMs(res.headers?.get?.('x-ratelimit-reset-tokens'))
            : null;
        const jitter = Math.floor(Math.random() * 500);
        const backoff = baseDelayMs * 2 ** attempt + jitter;
        const headerWait =
          retryAfter !== null || resetTokenMs !== null
            ? Math.max(retryAfter ?? 0, resetTokenMs ?? 0) + jitter
            : 0;
        const waitMs = headerWait > 0 ? headerWait : backoff;
        if (deadlineMs && Date.now() + waitMs >= deadlineMs) {
          return { ok: false, reason: 'time_budget_exceeded' };
        }
        console.warn(
          `[score] model=${modelKey} HTTP ${res.status}; retrying in ${waitMs}ms (attempt ${attempt + 1}/${maxRetries})`,
        );
        await sleepImpl(waitMs);
        continue;
      }

      return { ok: false, reason: `http_${res.status}` };
    } catch (err) {
      if (attempt < maxRetries) {
        const jitter = Math.floor(Math.random() * 500);
        const waitMs = baseDelayMs * 2 ** attempt + jitter;
        if (deadlineMs && Date.now() + waitMs >= deadlineMs) {
          return { ok: false, reason: 'time_budget_exceeded' };
        }
        console.warn(
          `[score] model=${modelKey} error (${err.name || 'network'}); retrying in ${waitMs}ms (attempt ${attempt + 1}/${maxRetries})`,
        );
        await sleepImpl(waitMs);
        continue;
      }
      return { ok: false, reason: err.name || 'network_error' };
    }
  }

  return { ok: false, reason: 'retries_exhausted' };
}

export async function scoreBatchWithFallback({
  batch,
  systemPrompt,
  llmConfig,
  env = process.env,
  userAgent = 'BizflawBot/1.0',
  skippedProviders = new Set(),
  skippedModels = new Set(),
  consecutiveFailures = new Map(),
  groqTokenBudgets = new Map(),
  fetchImpl = fetch,
  sleepImpl = sleep,
  deadlineMs = null,
}) {
  const entries = resolveProviderEntries(llmConfig);
  const circuitThreshold = llmConfig.circuitBreakerThreshold ?? 3;
  const batchPrompt = buildBatchPrompt(batch);

  for (const entry of entries) {
    if (deadlineMs && Date.now() >= deadlineMs) {
      return { ok: false, reason: 'time_budget_exceeded' };
    }
    const modelKey = getModelKey(entry);
    if (skippedProviders.has(entry.provider) || skippedModels.has(modelKey)) {
      continue;
    }

    const apiKey = getProviderApiKey(entry.provider, env);
    if (!apiKey) {
      continue;
    }

    const outcome = await callProviderEntryWithRetries({
      entry,
      batchPrompt,
      batchSize: batch.length,
      systemPrompt,
      llmConfig,
      apiKey,
      userAgent,
      fetchImpl,
      sleepImpl,
      deadlineMs,
      groqTokenBudgets,
    });

    if (outcome.skipProviderForRun) {
      skippedProviders.add(entry.provider);
      console.warn(
        `[score] Skipping provider=${entry.provider} for the rest of the run (${outcome.skipReason}).`,
      );
    }

    if (outcome.skipModelForRun) {
      skippedModels.add(modelKey);
      console.warn(
        `[score] Skipping model=${modelKey} for the rest of the run (${outcome.skipReason}).`,
      );
    }

    if (outcome.ok) {
      consecutiveFailures.set(modelKey, 0);
      return outcome;
    }

    if (outcome.reason === 'time_budget_exceeded') {
      return outcome;
    }

    if (!outcome.skipProviderForRun && !outcome.skipModelForRun) {
      const nextCount = (consecutiveFailures.get(modelKey) ?? 0) + 1;
      consecutiveFailures.set(modelKey, nextCount);
      if (nextCount >= circuitThreshold) {
        skippedModels.add(modelKey);
        console.warn(
          `[score] Circuit breaker tripped for model=${modelKey} after ${nextCount} consecutive failed batches; skipping for the rest of the run.`,
        );
      }
    }
  }

  return { ok: false, reason: 'all_models_failed' };
}

export async function scoreCandidates(candidates, options = {}) {
  const {
    config,
    promptPath,
    fixturesDir,
    dryRun = false,
    env = process.env,
    fetchImpl = fetch,
    sleepImpl = sleep,
    runStartMs = Date.now(),
    skipModelAvailabilityCheck = false,
  } = options;

  if (candidates.length === 0) {
    return {
      accepted: [],
      droppedIds: [],
      rejectedCount: 0,
      unscoredCount: 0,
      droppedMaxAttemptsCount: 0,
      llmCallsUsed: 0,
      timeBudgetReached: false,
    };
  }

  const llmConfig = config?.llm ?? {};
  const itemsPerCall = Math.max(1, llmConfig.itemsPerCall ?? 8);
  const maxLlmCalls = Math.max(1, llmConfig.maxLlmCallsPerRun ?? 6);
  const delayBetweenCallsMs = llmConfig.delayBetweenCallsMs ?? 2500;
  const maxUnscoredAttempts = Math.max(1, config?.maxUnscoredAttempts ?? 3);
  const userAgent = config?.userAgent ?? 'BizflawBot/1.0';
  const budgetMinutes = config?.totalTimeBudgetMinutes ?? 8;
  const deadlineMs =
    budgetMinutes > 0 ? runStartMs + budgetMinutes * 60 * 1000 : null;

  const systemPrompt = await fs.readFile(promptPath, 'utf8');

  let fixtureRowsById = null;
  if (dryRun) {
    const raw = await fs.readFile(
      path.join(fixturesDir, 'llm_scores.json'),
      'utf8',
    );
    const parsed = JSON.parse(raw);
    fixtureRowsById = new Map(parsed.map((row) => [row.id, row]));
  }

  const entries = resolveProviderEntries(llmConfig);
  const hasAnyKey = entries.some(
    (entry) => Boolean(getProviderApiKey(entry.provider, env)),
  );

  const skippedProviders = new Set();
  const skippedModels = new Set();
  const consecutiveFailures = new Map();
  const groqTokenBudgets = new Map();

  if (!dryRun && !hasAnyKey) {
    const accepted = [];
    const droppedIds = [];
    for (const candidate of candidates) {
      const priorAttempts = candidate.scoringAttempts ?? 0;
      if (priorAttempts >= maxUnscoredAttempts) {
        droppedIds.push(candidate.id);
      } else {
        accepted.push(buildUnscoredItem(candidate, priorAttempts));
      }
    }
    return {
      accepted,
      droppedIds,
      rejectedCount: 0,
      unscoredCount: accepted.length,
      droppedMaxAttemptsCount: droppedIds.length,
      llmCallsUsed: 0,
      timeBudgetReached: false,
    };
  }

  if (!dryRun && !skipModelAvailabilityCheck) {
    await filterAvailableModels({
      entries,
      env,
      userAgent,
      timeoutMs: Math.min(15000, llmConfig.requestTimeoutMs ?? 15000),
      fetchImpl,
      skippedModels,
    });
  }

  const accepted = [];
  const droppedIds = new Set();
  let rejectedCount = 0;
  let unscoredCount = 0;
  let droppedMaxAttemptsCount = 0;
  let llmCallsUsed = 0;
  let timeBudgetReached = false;

  const handleFailedCandidate = (candidate, wasAttempted) => {
    const priorAttempts = candidate.scoringAttempts ?? 0;
    const nextAttempts = wasAttempted ? priorAttempts + 1 : priorAttempts;
    if (nextAttempts >= maxUnscoredAttempts) {
      droppedIds.add(candidate.id);
      droppedMaxAttemptsCount++;
      return;
    }
    accepted.push(buildUnscoredItem(candidate, nextAttempts));
    unscoredCount++;
  };

  for (let i = 0; i < candidates.length; i += itemsPerCall) {
    const batch = candidates.slice(i, i + itemsPerCall);
    const batchNum = Math.floor(i / itemsPerCall) + 1;

    if (deadlineMs && Date.now() >= deadlineMs) {
      timeBudgetReached = true;
      console.warn(
        '[score] Total run time budget reached; stopping scoring and saving collected items.',
      );
      break;
    }

    const allSkipped = entries.every((entry) => {
      const modelKey = getModelKey(entry);
      return (
        skippedProviders.has(entry.provider) ||
        skippedModels.has(modelKey) ||
        !getProviderApiKey(entry.provider, env)
      );
    });

    if ((!dryRun && allSkipped) || llmCallsUsed >= maxLlmCalls) {
      for (const candidate of batch) {
        handleFailedCandidate(candidate, false);
      }
      continue;
    }

    let rows = null;
    let scoredBy = null;

    if (dryRun) {
      llmCallsUsed++;
      rows = batch.map((c) => fixtureRowsById.get(c.id)).filter(Boolean);
      scoredBy = 'dry-run/fixture';
    } else {
      llmCallsUsed++;
      const result = await scoreBatchWithFallback({
        batch,
        systemPrompt,
        llmConfig,
        env,
        userAgent,
        skippedProviders,
        skippedModels,
        consecutiveFailures,
        groqTokenBudgets,
        fetchImpl,
        sleepImpl,
        deadlineMs,
      });

      if (result.reason === 'time_budget_exceeded') {
        timeBudgetReached = true;
        console.warn(
          '[score] Total run time budget reached during request; stopping scoring and saving collected items.',
        );
        break;
      }

      if (!result.ok) {
        for (const candidate of batch) {
          handleFailedCandidate(candidate, true);
        }
        continue;
      }

      rows = result.rows;
      scoredBy = `${result.provider}/${result.model}`;
    }

    const candidateById = new Map(batch.map((c) => [c.id, c]));
    const handledIds = new Set();
    let batchAccepted = 0;
    let batchRejected = 0;
    let batchMalformed = 0;

    for (const rawRow of rows) {
      const outcome = validateAndScoreModelRow(rawRow, candidateById, scoredBy);
      if (outcome.action === 'drop') {
        batchMalformed++;
        continue;
      }
      if (handledIds.has(outcome.id)) continue;
      handledIds.add(outcome.id);

      if (outcome.action === 'reject_not_business') {
        rejectedCount++;
        batchRejected++;
        droppedIds.add(outcome.id);
      } else if (outcome.action === 'accept') {
        accepted.push(outcome.item);
        batchAccepted++;
      }
    }

    for (const candidate of batch) {
      if (!handledIds.has(candidate.id)) {
        handleFailedCandidate(candidate, true);
      }
    }

    console.log(
      `[score] batch ${batchNum} scored by ${scoredBy}: accepted=${batchAccepted}, non_business=${batchRejected}, malformed=${batchMalformed}`,
    );

    if (
      !dryRun &&
      i + itemsPerCall < candidates.length &&
      delayBetweenCallsMs > 0
    ) {
      if (deadlineMs && Date.now() + delayBetweenCallsMs >= deadlineMs) {
        timeBudgetReached = true;
        console.warn(
          '[score] Total run time budget reached before next batch; stopping scoring.',
        );
        break;
      }
      await sleepImpl(delayBetweenCallsMs);
    }
  }

  return {
    accepted,
    droppedIds: Array.from(droppedIds),
    rejectedCount,
    unscoredCount,
    droppedMaxAttemptsCount,
    llmCallsUsed,
    timeBudgetReached,
  };
}

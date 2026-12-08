import fs from 'node:fs/promises';
import path from 'node:path';
import { escapeXmlTagText } from './normalize.js';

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

const RESPONSE_SCHEMA = {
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
      'confidence',
    ],
  },
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

export function buildUnscoredItem(candidate) {
  return {
    ...candidate,
    status: 'unscored',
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

export function validateAndScoreModelRow(rawRow, candidateById) {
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

  return {
    action: 'accept',
    id,
    item: {
      ...candidate,
      status: 'scored',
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
        confidence,
      },
      score,
    },
  };
}

export function buildBatchPrompt(batch) {
  return batch
    .map(
      (item) =>
        `<item id="${escapeXmlTagText(item.id)}">\n` +
        `Source: ${escapeXmlTagText(item.sourceDetail)}\n` +
        `Title: ${escapeXmlTagText(item.title)}\n` +
        `Excerpt: ${escapeXmlTagText(item.excerpt)}\n` +
        `</item>`,
    )
    .join('\n\n');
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

export function parseJsonArrayResponse(text) {
  if (typeof text !== 'string') return null;
  let cleaned = text.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  try {
    const parsed = JSON.parse(cleaned);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function callGeminiWithResilience({
  batch,
  systemPrompt,
  llmConfig,
  apiKey,
  userAgent,
  fetchImpl = fetch,
  sleepImpl = sleep,
}) {
  const models = [
    llmConfig.model,
    ...(Array.isArray(llmConfig.fallbackModels) ? llmConfig.fallbackModels : []),
  ].filter(Boolean);

  const maxRetries = llmConfig.maxRetries ?? 3;
  const baseDelayMs = llmConfig.baseRetryDelayMs ?? 2000;
  const timeoutMs = llmConfig.timeoutMs ?? 30000;
  const batchPrompt = buildBatchPrompt(batch);

  for (const model of models) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const res = await fetchImpl(endpoint, {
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
              responseSchema: RESPONSE_SCHEMA,
            },
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });

        if (res.ok) {
          const payload = await res.json();
          const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
          const rows = parseJsonArrayResponse(text);
          if (!rows) {
            console.warn(`[score] model=${model} returned invalid JSON array`);
            return { ok: false, reason: 'invalid_json', model };
          }
          return { ok: true, rows, model };
        }

        const isRetryable = res.status === 429 || res.status >= 500;
        if (isRetryable && attempt < maxRetries) {
          const retryAfter = parseRetryAfterMs(res.headers?.get?.('retry-after'));
          const jitter = Math.floor(Math.random() * 500);
          const backoff = baseDelayMs * 2 ** attempt + jitter;
          const waitMs = retryAfter !== null ? Math.max(retryAfter, jitter) : backoff;
          console.warn(
            `[score] model=${model} HTTP ${res.status}; retrying in ${waitMs}ms (attempt ${attempt + 1}/${maxRetries})`,
          );
          await sleepImpl(waitMs);
          continue;
        }

        console.warn(
          `[score] model=${model} failed with HTTP ${res.status}; trying next fallback if available`,
        );
        break;
      } catch (err) {
        if (attempt < maxRetries) {
          const jitter = Math.floor(Math.random() * 500);
          const waitMs = baseDelayMs * 2 ** attempt + jitter;
          console.warn(
            `[score] model=${model} network/timeout error (${err.name}); retrying in ${waitMs}ms`,
          );
          await sleepImpl(waitMs);
          continue;
        }
        console.warn(
          `[score] model=${model} exhausted retries on network error; trying next fallback`,
        );
        break;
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
    apiKey = process.env.GEMINI_API_KEY,
    fetchImpl = fetch,
    sleepImpl = sleep,
  } = options;

  if (candidates.length === 0) {
    return {
      accepted: [],
      rejectedCount: 0,
      unscoredCount: 0,
      llmCallsUsed: 0,
    };
  }

  const llmConfig = config?.llm ?? {};
  const itemsPerCall = Math.max(1, llmConfig.itemsPerCall ?? 8);
  const maxLlmCalls = Math.max(1, llmConfig.maxLlmCallsPerRun ?? 12);
  const delayBetweenCallsMs = llmConfig.delayBetweenCallsMs ?? 2500;
  const userAgent = config?.userAgent ?? 'ProblemRadarBot/1.0';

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

  if (!dryRun && !apiKey) {
    console.warn(
      '[score] GEMINI_API_KEY is not set; marking candidates as unscored.',
    );
    return {
      accepted: candidates.map(buildUnscoredItem),
      rejectedCount: 0,
      unscoredCount: candidates.length,
      llmCallsUsed: 0,
    };
  }

  const accepted = [];
  let rejectedCount = 0;
  let unscoredCount = 0;
  let llmCallsUsed = 0;
  let stoppedEarly = false;

  for (let i = 0; i < candidates.length; i += itemsPerCall) {
    const batch = candidates.slice(i, i + itemsPerCall);

    if (stoppedEarly || llmCallsUsed >= maxLlmCalls) {
      for (const candidate of batch) {
        accepted.push(buildUnscoredItem(candidate));
        unscoredCount++;
      }
      continue;
    }

    let rows = null;
    if (dryRun) {
      llmCallsUsed++;
      rows = batch.map((c) => fixtureRowsById.get(c.id)).filter(Boolean);
    } else {
      llmCallsUsed++;
      const result = await callGeminiWithResilience({
        batch,
        systemPrompt,
        llmConfig,
        apiKey,
        userAgent,
        fetchImpl,
        sleepImpl,
      });

      if (!result.ok) {
        stoppedEarly = true;
        for (const candidate of batch) {
          accepted.push(buildUnscoredItem(candidate));
          unscoredCount++;
        }
        continue;
      }
      rows = result.rows;

      if (i + itemsPerCall < candidates.length && delayBetweenCallsMs > 0) {
        await sleepImpl(delayBetweenCallsMs);
      }
    }

    const candidateById = new Map(batch.map((c) => [c.id, c]));
    const handledIds = new Set();

    for (const rawRow of rows) {
      const outcome = validateAndScoreModelRow(rawRow, candidateById);
      if (outcome.action === 'drop') continue;
      if (handledIds.has(outcome.id)) continue;
      handledIds.add(outcome.id);

      if (outcome.action === 'reject_not_business') {
        rejectedCount++;
      } else if (outcome.action === 'accept') {
        accepted.push(outcome.item);
      }
    }

    // Any item in batch missing or dropped from malformed LLM row becomes unscored
    for (const candidate of batch) {
      if (!handledIds.has(candidate.id)) {
        accepted.push(buildUnscoredItem(candidate));
        unscoredCount++;
      }
    }
  }

  return {
    accepted,
    rejectedCount,
    unscoredCount,
    llmCallsUsed,
  };
}

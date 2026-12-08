import fs from 'node:fs/promises';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { sanitizeErrorBody } from './normalize.js';
import { capWords, stripMarkdownJsonFences } from './score.js';

const VALID_VERDICTS = new Set(['whitespace', 'underserved', 'crowded']);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function extractJsonObjectFromText(rawText) {
  const cleaned = stripMarkdownJsonFences(rawText);
  if (!cleaned) return null;

  try {
    const direct = JSON.parse(cleaned);
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      return direct;
    }
  } catch {
    // Fall through to substring extraction
  }

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace <= firstBrace) {
    return null;
  }

  try {
    const sliced = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    return sliced && typeof sliced === 'object' && !Array.isArray(sliced)
      ? sliced
      : null;
  } catch {
    return null;
  }
}

export function extractGroundingUrls(response, maxUrls = 4) {
  const chunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];
  const seen = new Set();
  const urls = [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    if (typeof uri !== 'string') continue;
    if (!/^https?:\/\//i.test(uri)) continue;
    if (seen.has(uri)) continue;
    seen.add(uri);
    urls.push(uri);
    if (urls.length >= maxUrls) break;
  }
  return urls;
}

export function buildRealityCheckPrompt(item) {
  const productLine = item.analysis?.productIdea
    ? `Proposed standalone tool: ${item.analysis.productIdea}`
    : `Workflow/consulting angle: ${item.analysis?.consultingAngle || ''}`;
  const priceLine = item.analysis?.targetPrice
    ? `Target price band: ${item.analysis.targetPrice}`
    : '';

  return [
    'Use Google Search to perform a fast competitor and pricing reality check for this B2B software opportunity.',
    `Topic: ${item.analysis?.topic || ''}`,
    `Problem: ${item.analysis?.problemSummary || item.title}`,
    `Buyer: ${item.analysis?.buyerRole || ''} (${item.analysis?.orgSizeSignal || 'unknown'})`,
    `Current workaround: ${item.analysis?.existingWorkaround || 'none'}`,
    productLine,
    priceLine,
    '',
    'Find:',
    '1) Who already solves this today and what they charge (actual monthly/annual pricing found on the web).',
    '2) Where their pricing cliff or missing feature gap is (e.g., locked behind $2,000/mo enterprise tier or breaks on multi-entity sync).',
    '3) Whether this is true "whitespace", an "underserved" mid-market gap, or already "crowded" with cheap $15/mo tools.',
    '',
    'Return ONLY a single valid JSON object (no markdown commentary) with keys:',
    '{',
    '  "existing_competitors": "max 35 words naming real tools and observed pricing",',
    '  "pricing_cliff_gap": "max 30 words describing the exact pricing cliff or missing feature",',
    '  "whitespace_verdict": "whitespace" | "underserved" | "crowded"',
    '}',
  ]
    .filter(Boolean)
    .join('\n');
}

export function normalizeRealityCheckResult(parsedObj, sourceUrls = [], checkedAt = new Date().toISOString()) {
  if (!parsedObj || typeof parsedObj !== 'object') return null;
  const existingCompetitors = capWords(
    parsedObj.existing_competitors ?? parsedObj.existingCompetitors,
    40,
  );
  const pricingCliffGap = capWords(
    parsedObj.pricing_cliff_gap ?? parsedObj.pricingCliffGap,
    35,
  );
  const rawVerdict = String(
    parsedObj.whitespace_verdict ?? parsedObj.whitespaceVerdict ?? '',
  )
    .trim()
    .toLowerCase();

  if (!existingCompetitors || !pricingCliffGap || !VALID_VERDICTS.has(rawVerdict)) {
    return null;
  }

  return {
    existingCompetitors,
    pricingCliffGap,
    whitespaceVerdict: rawVerdict,
    checkedAt,
    ...(Array.isArray(sourceUrls) && sourceUrls.length > 0
      ? { sourceUrls: sourceUrls.slice(0, 4) }
      : {}),
  };
}

export function selectTopItemsForRealityCheck(items, realityConfig = {}) {
  const topN = Math.min(5, Math.max(1, realityConfig.topN ?? 4));
  const minScore = realityConfig.minScore ?? 75;

  return [...(items ?? [])]
    .filter(
      (item) =>
        item &&
        item.status === 'scored' &&
        item.score >= minScore &&
        !item.marketRealityCheck,
    )
    .sort((a, b) => b.score - a.score || Date.parse(b.postedAt) - Date.parse(a.postedAt))
    .slice(0, topN);
}

export function parseGeminiQuotaError(errMsg) {
  const msg = String(errMsg ?? '');
  const isQuota429 = /\b429\b|RESOURCE_EXHAUSTED|exceeded your current quota|rate-limits/i.test(msg);
  const isZeroLimit = /"limit"\s*:\s*0\b|limit:\s*0\b|free_tier.*limit.*0/i.test(msg);
  const retryMatch =
    msg.match(/retry in\s+(\d+(?:\.\d+)?)\s*s/i) ||
    msg.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  const retryMs = retryMatch
    ? Math.min(25000, Math.max(1000, Math.ceil(Number(retryMatch[1]) * 1000)))
    : null;
  const isTransient = /\b503\b|\b500\b|\b502\b|\b504\b|UNAVAILABLE|TimeoutError|timed out|high demand/i.test(msg);
  return { isQuota429, isZeroLimit, retryMs, isTransient };
}

export function resolveRealityCheckModels(realityConfig = {}) {
  if (Array.isArray(realityConfig.models) && realityConfig.models.length > 0) {
    return realityConfig.models.filter((m) => typeof m === 'string' && m.trim());
  }
  const primary = typeof realityConfig.model === 'string' && realityConfig.model.trim()
    ? realityConfig.model.trim()
    : 'gemini-4-hydrogen';
  return primary === 'gemini-3.1-flash-lite'
    ? [primary]
    : [primary, 'gemini-3.1-flash-lite'];
}

export async function runRealityChecks(items, options = {}) {
  const {
    config = {},
    fixturesDir,
    dryRun = false,
    env = process.env,
    aiClient = null,
    generateGroundedImpl = null,
    sleepImpl = sleep,
    runStartMs = Date.now(),
    now = new Date(),
  } = options;

  const realityConfig = config?.realityCheck ?? {};
  if (realityConfig.enabled === false) {
    return { items, checkedCount: 0, skippedReason: 'disabled' };
  }

  const targets = selectTopItemsForRealityCheck(items, realityConfig);
  if (targets.length === 0) {
    return { items, checkedCount: 0, skippedReason: 'no_eligible_items' };
  }

  const checkedAt = now.toISOString();

  if (dryRun) {
    let fixtureMap = new Map();
    if (fixturesDir) {
      try {
        const raw = await fs.readFile(
          path.join(fixturesDir, 'reality_checks.json'),
          'utf8',
        );
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          fixtureMap = new Map(parsed.map((row) => [row.id, row]));
        }
      } catch {
        // Optional fixture file
      }
    }

    const updatedMap = new Map();
    for (const target of targets) {
      const fix = fixtureMap.get(target.id);
      if (!fix) continue;
      const normalized = normalizeRealityCheckResult(
        fix,
        fix.sourceUrls ?? [],
        checkedAt,
      );
      if (normalized) {
        updatedMap.set(target.id, {
          ...target,
          marketRealityCheck: normalized,
        });
      }
    }

    return {
      items: items.map((item) => updatedMap.get(item.id) ?? item),
      checkedCount: updatedMap.size,
      skippedReason: null,
    };
  }

  const apiKey = env.GEMINI_API_KEY || '';
  if (!apiKey && !aiClient && !generateGroundedImpl) {
    return { items, checkedCount: 0, skippedReason: 'missing_gemini_key' };
  }

  const models = resolveRealityCheckModels(realityConfig);
  const delayMs = realityConfig.delayBetweenCallsMs ?? 3000;
  const maxRetries = realityConfig.maxRetries ?? 1;
  const budgetMinutes = config?.totalTimeBudgetMinutes ?? 8;
  const deadlineMs =
    budgetMinutes > 0 ? runStartMs + budgetMinutes * 60 * 1000 : null;

  const client =
    aiClient ??
    (generateGroundedImpl
      ? null
      : new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        }));

  const callGrounded =
    generateGroundedImpl ??
    (async (promptText, _target, modelName) =>
      client.models.generateContent({
        model: modelName,
        contents: promptText,
        config: {
          tools: [{ googleSearch: {} }],
          ...(modelName.startsWith('gemini-4')
            ? { thinkingConfig: { thinkingLevel: 'LOW' } }
            : {}),
        },
      }));

  const updatedMap = new Map();
  const exhaustedModels = new Set();
  let stoppedForQuota = false;

  for (let i = 0; i < targets.length; i++) {
    if (stoppedForQuota) break;
    if (deadlineMs && Date.now() >= deadlineMs) {
      console.warn('[realityCheck] Time budget reached; stopping reality checks.');
      break;
    }

    const target = targets[i];
    const promptText = buildRealityCheckPrompt(target);
    let completedTarget = false;

    for (const modelName of models) {
      if (exhaustedModels.has(modelName) || completedTarget) continue;

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          const response = await callGrounded(promptText, target, modelName);
          const rawText =
            response?.text ??
            response?.candidates?.[0]?.content?.parts
              ?.map((p) => p?.text || '')
              .join('\n') ??
            '';
          const parsedObj = extractJsonObjectFromText(rawText);
          const sourceUrls = extractGroundingUrls(response, 4);
          const normalized = normalizeRealityCheckResult(
            parsedObj,
            sourceUrls,
            checkedAt,
          );

          if (normalized) {
            updatedMap.set(target.id, {
              ...target,
              marketRealityCheck: normalized,
            });
          } else {
            console.warn(
              `[realityCheck] Grounded response for ${target.id} (${modelName}) was not valid JSON verdict; skipping.`,
            );
          }
          completedTarget = true;
          break;
        } catch (err) {
          const msg = sanitizeErrorBody(err?.message || String(err));
          const { isQuota429, isZeroLimit, retryMs, isTransient } = parseGeminiQuotaError(
            err?.message || String(err),
          );

          if (isQuota429 && (isZeroLimit || !retryMs || attempt >= maxRetries)) {
            exhaustedModels.add(modelName);
            console.warn(
              `[realityCheck] Quota limit on ${modelName} for ${target.id}; trying fallback or skipping remaining checks.`,
            );
            break;
          }

          if (attempt < maxRetries && (isTransient || (isQuota429 && retryMs))) {
            const waitMs = retryMs ?? 2000;
            if (deadlineMs && Date.now() + waitMs >= deadlineMs) {
              stoppedForQuota = true;
              break;
            }
            console.warn(
              `[realityCheck] Transient error on ${modelName} for ${target.id} (${msg}); retrying in ${waitMs}ms...`,
            );
            await sleepImpl(waitMs);
            continue;
          }

          console.warn(
            `[realityCheck] Failed ${target.id} on ${modelName}: ${msg}`,
          );
          break;
        }
      }
    }

    if (exhaustedModels.size >= models.length) {
      console.warn(
        '[realityCheck] All configured Gemini Search Grounding models hit quota limits; stopping remaining reality checks cleanly.',
      );
      stoppedForQuota = true;
      break;
    }

    if (i < targets.length - 1 && delayMs > 0) {
      if (deadlineMs && Date.now() + delayMs >= deadlineMs) break;
      await sleepImpl(delayMs);
    }
  }

  return {
    items: items.map((item) => updatedMap.get(item.id) ?? item),
    checkedCount: updatedMap.size,
    skippedReason: stoppedForQuota && updatedMap.size === 0 ? 'quota_exhausted' : null,
  };
}

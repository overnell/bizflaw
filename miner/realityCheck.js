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

  const model = realityConfig.model || 'gemini-4-hydrogen';
  const delayMs = realityConfig.delayBetweenCallsMs ?? 1500;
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
    (async (promptText) =>
      client.models.generateContent({
        model,
        contents: promptText,
        config: {
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: 'LOW' },
        },
      }));

  const updatedMap = new Map();

  for (let i = 0; i < targets.length; i++) {
    if (deadlineMs && Date.now() >= deadlineMs) {
      console.warn('[realityCheck] Time budget reached; stopping reality checks.');
      break;
    }

    const target = targets[i];
    const promptText = buildRealityCheckPrompt(target);

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const response = await callGrounded(promptText, target);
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
            `[realityCheck] Grounded response for ${target.id} was not valid JSON verdict; skipping.`,
          );
        }
        break;
      } catch (err) {
        const msg = sanitizeErrorBody(err?.message || String(err));
        if (attempt < maxRetries) {
          console.warn(
            `[realityCheck] Error checking ${target.id} (${msg}); retrying...`,
          );
          await sleepImpl(1500);
          continue;
        }
        console.warn(
          `[realityCheck] Skipped ${target.id} after error: ${msg}`,
        );
      }
    }

    if (i < targets.length - 1 && delayMs > 0) {
      if (deadlineMs && Date.now() + delayMs >= deadlineMs) break;
      await sleepImpl(delayMs);
    }
  }

  return {
    items: items.map((item) => updatedMap.get(item.id) ?? item),
    checkedCount: updatedMap.size,
    skippedReason: null,
  };
}

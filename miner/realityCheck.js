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

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'across', 'from', 'into', 'that', 'this', 'your',
  'team', 'teams', 'company', 'companies', 'manual', 'manually', 'automated',
  'standalone', 'platform', 'tool', 'tools', 'system', 'workflow', 'workflows',
  'portal', 'missing', 'bridge', 'guard', 'sync', 'based', 'multi', 'mid', 'market',
]);

export function extractMarketQueryTerms(item) {
  const raw = `${item?.analysis?.topic || ''} ${item?.analysis?.productIdea || item?.title || ''}`;
  const tokens = raw
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t.toLowerCase()));

  const unique = [];
  const seen = new Set();
  for (const token of tokens) {
    const lower = token.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    unique.push(token);
    if (unique.length >= 4) break;
  }
  return unique.join(' ') || String(item?.analysis?.topic || item?.title || '').slice(0, 60);
}

export async function fetchFreeMarketEvidence(
  item,
  { fetchImpl = fetch, env = process.env, userAgent = 'BizflawBot/1.0' } = {},
) {
  const query = extractMarketQueryTerms(item);
  if (!query) return { lines: [], sourceUrls: [] };

  const lines = [];
  const sourceUrls = [];
  const seenUrls = new Set();

  const hnPromise = (async () => {
    try {
      const res = await fetchImpl(
        `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=4`,
        {
          headers: { 'User-Agent': userAgent, Accept: 'application/json' },
          signal: AbortSignal.timeout(8000),
        },
      );
      if (!res?.ok) return;
      const payload = await res.json();
      for (const hit of Array.isArray(payload?.hits) ? payload.hits : []) {
        if (!hit?.objectID || !hit?.title) continue;
        const hnUrl = `https://news.ycombinator.com/item?id=${hit.objectID}`;
        const extUrl =
          typeof hit.url === 'string' && /^https?:\/\//i.test(hit.url) ? hit.url : hnUrl;
        if (!seenUrls.has(hnUrl) && sourceUrls.length < 4) {
          seenUrls.add(hnUrl);
          sourceUrls.push(hnUrl);
        }
        lines.push(
          `[HN] ${hit.title} (${hit.points ?? 0} pts, ${hit.num_comments ?? 0} comments) -> ${extUrl}`,
        );
      }
    } catch {
      // Best-effort HN lookup
    }
  })();

  const ghPromise = (async () => {
    try {
      const headers = {
        'User-Agent': userAgent,
        Accept: 'application/vnd.github+json',
      };
      if (env?.GITHUB_TOKEN) {
        headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
      }
      const res = await fetchImpl(
        `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=4`,
        {
          headers,
          signal: AbortSignal.timeout(8000),
        },
      );
      if (!res?.ok) return;
      const payload = await res.json();
      for (const repo of Array.isArray(payload?.items) ? payload.items : []) {
        if (!repo?.full_name || !repo?.html_url) continue;
        if (!seenUrls.has(repo.html_url) && sourceUrls.length < 4) {
          seenUrls.add(repo.html_url);
          sourceUrls.push(repo.html_url);
        }
        const desc = String(repo.description || '').slice(0, 110);
        lines.push(
          `[GitHub] ${repo.full_name} (${repo.stargazers_count ?? 0}★): ${desc}`,
        );
      }
    } catch {
      // Best-effort GitHub lookup
    }
  })();

  await Promise.all([hnPromise, ghPromise]);
  return { lines, sourceUrls };
}

export function buildFreeMarketEvidencePrompt(item, evidenceLines = []) {
  const base = buildRealityCheckPrompt(item).replace(
    'Use Google Search to perform a fast competitor and pricing reality check',
    'Perform a concise B2B competitor and pricing reality check using the live Hacker News & GitHub market results below plus your knowledge of commercial SaaS pricing',
  );
  const evidenceBlock =
    evidenceLines.length > 0
      ? `\nLive Hacker News & GitHub search results for this category:\n${evidenceLines.map((l) => `- ${l}`).join('\n')}`
      : '\nNo live HN/GitHub hits returned for these exact keywords; assess known commercial/enterprise SaaS competitors and open-source gaps carefully.';
  return `${base}\n${evidenceBlock}`;
}

export async function callFreeTextModelForRealityCheck({
  promptText,
  env = process.env,
  userAgent = 'BizflawBot/1.0',
  fetchImpl = fetch,
  exhaustedFreeModels = new Set(),
}) {
  const candidates = [];
  if (env.GROQ_API_KEY) {
    candidates.push(
      { provider: 'groq', model: 'openai/gpt-oss-120b' },
      { provider: 'groq', model: 'openai/gpt-oss-20b' },
    );
  }
  if (env.GEMINI_API_KEY) {
    candidates.push(
      { provider: 'gemini', model: 'gemini-3.1-flash-lite' },
      { provider: 'gemini', model: 'gemini-4-hydrogen' },
    );
  }

  for (const entry of candidates) {
    const key = `${entry.provider}:${entry.model}`;
    if (exhaustedFreeModels.has(key)) continue;

    try {
      if (entry.provider === 'groq') {
        const res = await fetchImpl('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${env.GROQ_API_KEY}`,
            'User-Agent': userAgent,
          },
          body: JSON.stringify({
            model: entry.model,
            messages: [
              {
                role: 'system',
                content: 'You are a B2B software market analyst. Return valid JSON only.',
              },
              { role: 'user', content: promptText },
            ],
            response_format: { type: 'json_object' },
            temperature: 0.2,
          }),
          signal: AbortSignal.timeout(25000),
        });
        if (!res.ok) {
          const body = await res.text().catch(() => '');
          if (res.status === 401 || res.status === 403 || res.status === 429) {
            exhaustedFreeModels.add(key);
          }
          console.warn(
            `[realityCheck] Free fallback ${key} HTTP ${res.status} body=${sanitizeErrorBody(body)}`,
          );
          continue;
        }
        const payload = await res.json();
        const parsedObj = extractJsonObjectFromText(
          payload?.choices?.[0]?.message?.content ?? '',
        );
        if (parsedObj) return { parsedObj, modelUsed: key };
      }

      if (entry.provider === 'gemini') {
        const res = await fetchImpl(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(entry.model)}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': env.GEMINI_API_KEY,
              'User-Agent': userAgent,
            },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: promptText }] }],
              generationConfig: {
                responseMimeType: 'application/json',
                ...(entry.model.startsWith('gemini-4')
                  ? { thinkingConfig: { thinkingLevel: 'LOW' } }
                  : {}),
              },
            }),
            signal: AbortSignal.timeout(25000),
          },
        );
        if (!res.ok) {
          const body = await res.text().catch(() => '');
          if (res.status === 401 || res.status === 403 || res.status === 429) {
            exhaustedFreeModels.add(key);
          }
          console.warn(
            `[realityCheck] Free fallback ${key} HTTP ${res.status} body=${sanitizeErrorBody(body)}`,
          );
          continue;
        }
        const payload = await res.json();
        const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
        const parsedObj = extractJsonObjectFromText(rawText);
        if (parsedObj) return { parsedObj, modelUsed: key };
      }
    } catch (err) {
      console.warn(
        `[realityCheck] Free fallback ${key} error: ${sanitizeErrorBody(err?.message || String(err))}`,
      );
    }
  }

  return null;
}

export async function runRealityChecks(items, options = {}) {
  const {
    config = {},
    fixturesDir,
    dryRun = false,
    env = process.env,
    aiClient = null,
    generateGroundedImpl = null,
    fetchImpl = fetch,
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
  const hasGroqKey = Boolean(env.GROQ_API_KEY);
  if (!apiKey && !hasGroqKey && !aiClient && !generateGroundedImpl) {
    return { items, checkedCount: 0, skippedReason: 'missing_gemini_key' };
  }

  const models = resolveRealityCheckModels(realityConfig);
  const freeFallbackEnabled = realityConfig.freeFallback !== false;
  const userAgent = config?.userAgent || 'BizflawBot/1.0';
  const delayMs = realityConfig.delayBetweenCallsMs ?? 3000;
  const maxRetries = realityConfig.maxRetries ?? 1;
  const budgetMinutes = config?.totalTimeBudgetMinutes ?? 8;
  const deadlineMs =
    budgetMinutes > 0 ? runStartMs + budgetMinutes * 60 * 1000 : null;

  const client =
    aiClient ??
    (generateGroundedImpl || !apiKey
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
    (client
      ? async (promptText, _target, modelName) =>
          client.models.generateContent({
            model: modelName,
            contents: promptText,
            config: {
              tools: [{ googleSearch: {} }],
              ...(modelName.startsWith('gemini-4')
                ? { thinkingConfig: { thinkingLevel: 'LOW' } }
                : {}),
            },
          })
      : null);

  const updatedMap = new Map();
  const exhaustedModels = new Set();
  const exhaustedFreeModels = new Set();
  let groundingUnavailable = !callGrounded || realityConfig.useSearchGrounding === false;
  let loggedFallbackSwitch = false;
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

    if (!groundingUnavailable && callGrounded) {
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
        groundingUnavailable = true;
        if (!freeFallbackEnabled) {
          console.warn(
            '[realityCheck] All configured Gemini Search Grounding models hit quota limits; stopping remaining reality checks cleanly.',
          );
          stoppedForQuota = true;
          break;
        }
      }
    }

    // Free fallback: HN Algolia + GitHub Repositories search + standard free LLM (Groq or standard Gemini)
    if (!completedTarget && groundingUnavailable && freeFallbackEnabled && !stoppedForQuota) {
      if (!loggedFallbackSwitch) {
        loggedFallbackSwitch = true;
        console.log(
          '[realityCheck] Switching to 100% free live HN/GitHub market search + standard free LLM.',
        );
      }

      const evidence = await fetchFreeMarketEvidence(target, {
        fetchImpl,
        env,
        userAgent,
      });
      const freePrompt = buildFreeMarketEvidencePrompt(target, evidence.lines);
      const freeResult = await callFreeTextModelForRealityCheck({
        promptText: freePrompt,
        env,
        userAgent,
        fetchImpl,
        exhaustedFreeModels,
      });

      if (freeResult?.parsedObj) {
        const normalized = normalizeRealityCheckResult(
          freeResult.parsedObj,
          evidence.sourceUrls,
          checkedAt,
        );
        if (normalized) {
          updatedMap.set(target.id, {
            ...target,
            marketRealityCheck: normalized,
          });
        }
      } else if (
        (!env.GROQ_API_KEY || exhaustedFreeModels.size >= 2) &&
        (!env.GEMINI_API_KEY || exhaustedFreeModels.size >= 2)
      ) {
        stoppedForQuota = true;
      }
    }

    if (i < targets.length - 1 && delayMs > 0 && !stoppedForQuota) {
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

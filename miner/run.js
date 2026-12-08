import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  isWithinPostAge,
  passesCheapPreFilter,
  pruneAndDedupe,
  sanitizeErrorBody,
  stripEphemeralFields,
} from './normalize.js';
import { scoreCandidates } from './score.js';
import { runRealityChecks } from './realityCheck.js';
import { fetchCandidates as fetchDevto } from './sources/devto.js';
import { fetchCandidates as fetchDiscourse } from './sources/discourse.js';
import { fetchCandidates as fetchEcosystems } from './sources/ecosystems.js';
import { fetchCandidates as fetchGithub } from './sources/github.js';
import { fetchCandidates as fetchGithubDiscussions } from './sources/githubDiscussions.js';
import { fetchCandidates as fetchHackerNews } from './sources/hackernews.js';
import { fetchCandidates as fetchLobsters } from './sources/lobsters.js';
import { fetchCandidates as fetchProcurement } from './sources/procurement.js';
import { fetchCandidates as fetchRegulatory } from './sources/regulatory.js';
import { fetchCandidates as fetchStackExchange } from './sources/stackexchange.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const SOURCE_REGISTRY = [
  { name: 'procurement', fn: fetchProcurement },
  { name: 'regulatory', fn: fetchRegulatory },
  { name: 'ecosystems', fn: fetchEcosystems },
  { name: 'stackexchange', fn: fetchStackExchange },
  { name: 'hackernews', fn: fetchHackerNews },
  { name: 'github', fn: fetchGithub },
  { name: 'github_discussions', fn: fetchGithubDiscussions },
  { name: 'lobsters', fn: fetchLobsters },
  { name: 'devto', fn: fetchDevto },
  { name: 'discourse', fn: fetchDiscourse },
];

const STACKEXCHANGE_EXACT_HOSTS = new Set([
  'stackexchange.com',
  'stackoverflow.com',
  'serverfault.com',
  'meta.serverfault.com',
  'superuser.com',
  'meta.superuser.com',
  'askubuntu.com',
  'meta.askubuntu.com',
  'stackapps.com',
  'mathoverflow.net',
  'meta.mathoverflow.net',
]);

const DEFAULT_ALLOWED_HOSTS = new Set([
  'news.ycombinator.com',
  'github.com',
  'www.github.com',
  'lobste.rs',
  'www.lobste.rs',
  'dev.to',
  'www.dev.to',
  'discuss.hashicorp.com',
  'community.cloudflare.com',
  'community.grafana.com',
  'discuss.kubernetes.io',
  'www.contractsfinder.service.gov.uk',
  'contractsfinder.service.gov.uk',
  'sam.gov',
  'www.sam.gov',
  'www.federalregister.gov',
  'federalregister.gov',
  'www.cisa.gov',
  'cisa.gov',
  'discuss.frappe.io',
  'community.n8n.io',
  'discourse.getdbt.com',
]);

export function getAllowedHostsFromConfig(config) {
  const extra = new Set();
  for (const key of ['discourse', 'ecosystems']) {
    const sites = config?.sources?.[key]?.sites;
    if (Array.isArray(sites)) {
      for (const site of sites) {
        if (!site?.baseUrl) continue;
        try {
          extra.add(new URL(site.baseUrl).hostname.toLowerCase());
        } catch {
          // ignore invalid configured URL
        }
      }
    }
  }
  return extra;
}

export function isAllowedSourceUrl(rawUrl, extraAllowedHosts = null) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  if (DEFAULT_ALLOWED_HOSTS.has(host)) return true;
  if (extraAllowedHosts && extraAllowedHosts.has(host)) return true;
  if (
    STACKEXCHANGE_EXACT_HOSTS.has(host) ||
    host.endsWith('.stackexchange.com') ||
    host.endsWith('.stackoverflow.com')
  ) {
    return true;
  }
  return false;
}

export function computeRecencyRank(item, now = new Date(), halfLifeDays = 45) {
  const postedMs = Date.parse(item.postedAt);
  const ageDays = Number.isNaN(postedMs)
    ? 90
    : Math.max(0, (now.getTime() - postedMs) / (1000 * 60 * 60 * 24));
  const base = item.status === 'scored' ? Math.max(1, item.score) : 0.5;
  return base * Math.exp(-ageDays / Math.max(1, halfLifeDays));
}

export function getRetentionDaysForItem(item, retentionConfig = {}) {
  const below70Days = retentionConfig.below70Days ?? 15;
  const between70And79Days = retentionConfig.between70And79Days ?? 21;
  const score80PlusDays = retentionConfig.score80PlusDays ?? 30;

  if (item?.status === 'scored') {
    if (item.score >= 80) return score80PlusDays;
    if (item.score >= 70) return between70And79Days;
  }
  return below70Days;
}

export function pruneExpiredItems(items, retentionConfig = {}, now = new Date()) {
  if (!Array.isArray(items) || items.length === 0) {
    return { kept: [], expiredCount: 0 };
  }

  const minRetainedItems = Math.max(0, retentionConfig.minRetainedItems ?? 10);
  const kept = [];
  const expired = [];

  for (const item of items) {
    const refMs = Date.parse(item?.postedAt || item?.collectedAt);
    if (Number.isNaN(refMs)) {
      expired.push(item);
      continue;
    }
    const ageDays = (now.getTime() - refMs) / (1000 * 60 * 60 * 24);
    const maxDays = getRetentionDaysForItem(item, retentionConfig);
    if (ageDays <= maxDays) {
      kept.push(item);
    } else {
      expired.push(item);
    }
  }

  if (kept.length < minRetainedItems && expired.length > 0) {
    const sortedExpired = [...expired].sort(
      (a, b) =>
        (b.score ?? 0) - (a.score ?? 0) ||
        Date.parse(b.postedAt || 0) - Date.parse(a.postedAt || 0),
    );
    const needed = Math.min(minRetainedItems - kept.length, sortedExpired.length);
    kept.push(...sortedExpired.slice(0, needed));
    return { kept, expiredCount: Math.max(0, expired.length - needed) };
  }

  return { kept, expiredCount: expired.length };
}

export function mergeAndRankItems(
  previousItems,
  newItems,
  {
    maxTotalItems = 500,
    halfLifeDays = 45,
    now = new Date(),
    extraAllowedHosts = null,
  } = {},
) {
  const byId = new Map();

  for (const prev of previousItems ?? []) {
    if (
      prev &&
      typeof prev.id === 'string' &&
      isAllowedSourceUrl(prev.url, extraAllowedHosts)
    ) {
      byId.set(prev.id, stripEphemeralFields(prev));
    }
  }

  for (const next of newItems ?? []) {
    if (
      !next ||
      typeof next.id !== 'string' ||
      !isAllowedSourceUrl(next.url, extraAllowedHosts)
    ) {
      continue;
    }
    const existing = byId.get(next.id);
    // Keep previously scored item rather than overwriting with an unscored failure
    if (existing && existing.status === 'scored' && next.status !== 'scored') {
      continue;
    }
    byId.set(next.id, stripEphemeralFields(next));
  }

  const merged = Array.from(byId.values());
  merged.sort((a, b) => {
    const rankDiff =
      computeRecencyRank(b, now, halfLifeDays) -
      computeRecencyRank(a, now, halfLifeDays);
    if (Math.abs(rankDiff) > 1e-6) return rankDiff;
    return Date.parse(b.postedAt) - Date.parse(a.postedAt);
  });

  const capped = merged.slice(0, maxTotalItems);
  capped.sort(
    (a, b) =>
      b.score - a.score || Date.parse(b.postedAt) - Date.parse(a.postedAt),
  );
  return capped;
}

async function readJsonSafe(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export async function runPipeline({ dryRun = false, rootDir = ROOT_DIR } = {}) {
  const minerDir = path.join(rootDir, 'miner');
  const configPath = path.join(minerDir, 'config.json');
  const promptPath = path.join(minerDir, 'prompt.md');
  const seenPath = path.join(minerDir, 'seen.json');
  const fixturesDir = path.join(minerDir, 'fixtures');
  const outputPath = path.join(rootDir, 'public/data/opportunities.json');

  const config = JSON.parse(await fs.readFile(configPath, 'utf8'));
  const now = new Date();
  const collectedAt = now.toISOString();
  const maxUnscoredAttempts = Math.max(1, config.maxUnscoredAttempts ?? 3);
  const maxPostAgeDays = Math.max(1, config.maxPostAgeDays ?? 14);
  const extraAllowedHosts = getAllowedHostsFromConfig(config);

  // Load previous items early so we can drop disallowed hosts, apply tiered retention, and retry unscored items first
  const prevDataset = await readJsonSafe(outputPath, { items: [] });
  const rawPreviousItems = Array.isArray(prevDataset?.items)
    ? prevDataset.items
    : [];
  const previousAllowedItems = rawPreviousItems.filter((item) =>
    isAllowedSourceUrl(item?.url, extraAllowedHosts),
  );
  const droppedDisallowedCount =
    rawPreviousItems.length - previousAllowedItems.length;
  if (droppedDisallowedCount > 0) {
    console.log(
      `[run] Dropped ${droppedDisallowedCount} items with non-allowed URL hosts from previous dataset.`,
    );
  }

  const { kept: retainedByAgeItems, expiredCount: droppedRetentionCount } =
    pruneExpiredItems(previousAllowedItems, config.retention, now);
  if (droppedRetentionCount > 0) {
    console.log(
      `[run] Expired ${droppedRetentionCount} aged items via tiered board retention.`,
    );
  }

  const expiredUnscoredIds = new Set();
  const unscoredRetries = [];
  for (const item of retainedByAgeItems) {
    if (item?.status !== 'unscored') continue;
    const priorAttempts =
      typeof item.scoringAttempts === 'number' ? item.scoringAttempts : 1;
    if (priorAttempts >= maxUnscoredAttempts) {
      expiredUnscoredIds.add(item.id);
      continue;
    }
    unscoredRetries.push({
      id: item.id,
      source: item.source,
      sourceDetail: item.sourceDetail,
      url: item.url,
      title: item.title,
      excerpt: item.excerpt,
      postedAt: item.postedAt,
      collectedAt: item.collectedAt,
      scoringAttempts: priorAttempts,
    });
  }

  // 1. Fetch from all enabled sources independently
  const fetched = [];
  const sourceStats = {};

  for (const { name, fn } of SOURCE_REGISTRY) {
    const sourceConfig = config.sources?.[name];
    if (!sourceConfig?.enabled) {
      sourceStats[name] = { fetched: 0, status: 'disabled' };
      continue;
    }
    try {
      const items = await fn(sourceConfig, {
        userAgent: config.userAgent,
        dryRun,
        fixturesDir,
        collectedAt,
        env: process.env,
        now,
        maxPostAgeDays,
      });
      sourceStats[name] = { fetched: items.length, status: 'ok' };
      fetched.push(...items);
    } catch (err) {
      console.warn(
        `[run] source=${name} failed cleanly: ${sanitizeErrorBody(err.message)}`,
      );
      sourceStats[name] = { fetched: 0, status: 'failed' };
    }
  }

  // Enforce allowed host & strict maxPostAgeDays post-fetch across all sources
  const allowedFetched = fetched.filter((item) =>
    isAllowedSourceUrl(item?.url, extraAllowedHosts),
  );
  const freshAgeFetched = allowedFetched.filter((item) =>
    isWithinPostAge(item?.postedAt, maxPostAgeDays, now),
  );
  const droppedTooOldCount = allowedFetched.length - freshAgeFetched.length;
  const cappedFetched = freshAgeFetched.slice(0, config.maxNewItemsPerRun ?? 150);

  // 2. Dedupe against seen.json and prune entries older than 90 days
  const seenStore = await readJsonSafe(seenPath, {
    updatedAt: collectedAt,
    entries: {},
  });
  const { fresh, nextSeenStore } = pruneAndDedupe(
    cappedFetched,
    seenStore,
    config.seenRetentionDays ?? 90,
    now,
  );

  // 3. Cheap pre-filter (no LLM) on newly fetched items
  const candidatesForLlm = fresh.filter((item) =>
    passesCheapPreFilter(item, config.preFilter),
  );

  // Queue unscored retries FIRST, before newly fetched items
  const seenCandidateIds = new Set();
  const scoringQueue = [];
  for (const retryItem of unscoredRetries) {
    if (!seenCandidateIds.has(retryItem.id)) {
      seenCandidateIds.add(retryItem.id);
      scoringQueue.push(retryItem);
    }
  }
  for (const freshItem of candidatesForLlm) {
    if (!seenCandidateIds.has(freshItem.id)) {
      seenCandidateIds.add(freshItem.id);
      scoringQueue.push(freshItem);
    }
  }

  // 4 & 5. Score retries + new candidates with ordered LLM providers
  const scoringResult = await scoreCandidates(scoringQueue, {
    config,
    promptPath,
    fixturesDir,
    dryRun,
    runStartMs: now.getTime(),
  });

  // 6. Run automated competitor & pricing reality check on top 3-5 newly scored items
  const realityResult = await runRealityChecks(scoringResult.accepted, {
    config,
    fixturesDir,
    dryRun,
    env: process.env,
    runStartMs: now.getTime(),
    now,
  });

  // 7. Remove expired/rejected/dropped items and merge with previous data (top 500 with recency decay)
  const droppedIdSet = new Set([
    ...expiredUnscoredIds,
    ...(scoringResult.droppedIds ?? []),
  ]);
  const retainedPreviousItems = retainedByAgeItems.filter(
    (item) => !droppedIdSet.has(item.id),
  );

  const mergedItems = mergeAndRankItems(
    retainedPreviousItems,
    realityResult.items,
    {
      maxTotalItems: config.maxTotalItems ?? 500,
      halfLifeDays: config.recencyDecayHalfLifeDays ?? 45,
      now,
      extraAllowedHosts,
    },
  ).filter((item) => isAllowedSourceUrl(item?.url, extraAllowedHosts));

  const nextDataset = {
    generatedAt: collectedAt,
    itemCount: mergedItems.length,
    sourcesNote:
      config.sourcesNote ||
      'Public procurement RFPs, regulatory mandates, paid software ecosystems, and technical operational discussions sampled from official public APIs and JSON feeds.',
    items: mergedItems,
  };

  const summary = {
    dryRun,
    sources: sourceStats,
    unscoredRetried: unscoredRetries.length,
    fetchedTotal: fetched.length,
    droppedTooOld: droppedTooOldCount,
    droppedRetention: droppedRetentionCount,
    afterDedupe: fresh.length,
    afterPreFilter: candidatesForLlm.length,
    llmCallsUsed: scoringResult.llmCallsUsed,
    timeBudgetReached: scoringResult.timeBudgetReached,
    droppedNotBusiness: scoringResult.rejectedCount,
    droppedMaxAttempts:
      expiredUnscoredIds.size + (scoringResult.droppedMaxAttemptsCount ?? 0),
    droppedDisallowedHost: droppedDisallowedCount,
    unscoredSaved: scoringResult.unscoredCount,
    newAcceptedTotal: realityResult.items.length,
    realityChecked: realityResult.checkedCount,
    finalItemCount: mergedItems.length,
  };

  if (dryRun) {
    console.log('=== Bizflaw Dry Run Summary ===');
    console.log(JSON.stringify(summary, null, 2));
    console.log('=== Sample New Items (Dry Run) ===');
    console.log(JSON.stringify(realityResult.items.slice(0, 3), null, 2));
    console.log(
      `Dry run complete. Would write ${nextDataset.itemCount} items to public/data/opportunities.json (no files modified).`,
    );
    return { summary, dataset: nextDataset };
  }

  // Guardrail: never overwrite data file with an empty list
  if (mergedItems.length === 0) {
    console.warn(
      '[run] Merged item list is empty; preserving existing public/data/opportunities.json.',
    );
    return { summary, dataset: prevDataset };
  }

  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(
    outputPath,
    `${JSON.stringify(nextDataset, null, 2)}\n`,
    'utf8',
  );
  await fs.writeFile(seenPath, `${JSON.stringify(nextSeenStore, null, 2)}\n`, 'utf8');

  console.log('=== Bizflaw Run Complete ===');
  console.log(JSON.stringify(summary, null, 2));
  return { summary, dataset: nextDataset };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const dryRun = process.argv.includes('--dry-run');
  runPipeline({ dryRun }).catch((err) => {
    console.error('[run] Unexpected pipeline error:', sanitizeErrorBody(err.message));
    process.exitCode = 1;
  });
}

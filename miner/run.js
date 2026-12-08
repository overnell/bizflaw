import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { passesCheapPreFilter, pruneAndDedupe } from './normalize.js';
import { scoreCandidates } from './score.js';
import { fetchCandidates as fetchGithub } from './sources/github.js';
import { fetchCandidates as fetchHackerNews } from './sources/hackernews.js';
import { fetchCandidates as fetchStackExchange } from './sources/stackexchange.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const SOURCE_REGISTRY = [
  { name: 'stackexchange', fn: fetchStackExchange },
  { name: 'hackernews', fn: fetchHackerNews },
  { name: 'github', fn: fetchGithub },
];

export function computeRecencyRank(item, now = new Date(), halfLifeDays = 45) {
  const postedMs = Date.parse(item.postedAt);
  const ageDays = Number.isNaN(postedMs)
    ? 90
    : Math.max(0, (now.getTime() - postedMs) / (1000 * 60 * 60 * 24));
  const base = item.status === 'scored' ? Math.max(1, item.score) : 0.5;
  return base * Math.exp(-ageDays / Math.max(1, halfLifeDays));
}

export function mergeAndRankItems(
  previousItems,
  newItems,
  { maxTotalItems = 500, halfLifeDays = 45, now = new Date() } = {},
) {
  const byId = new Map();

  for (const prev of previousItems ?? []) {
    if (prev && typeof prev.id === 'string') {
      byId.set(prev.id, prev);
    }
  }

  for (const next of newItems ?? []) {
    if (!next || typeof next.id !== 'string') continue;
    const existing = byId.get(next.id);
    // Keep previously scored item rather than overwriting with an unscored failure
    if (existing && existing.status === 'scored' && next.status !== 'scored') {
      continue;
    }
    byId.set(next.id, next);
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
      });
      sourceStats[name] = { fetched: items.length, status: 'ok' };
      fetched.push(...items);
    } catch (err) {
      console.warn(`[run] source=${name} failed cleanly: ${err.message}`);
      sourceStats[name] = { fetched: 0, status: 'failed' };
    }
  }

  // Cap new items per run
  const cappedFetched = fetched.slice(0, config.maxNewItemsPerRun ?? 150);

  // 2. Dedupe against seen.json and prune entries older than 90 days
  const seenStore = await readJsonSafe(seenPath, { updatedAt: collectedAt, entries: {} });
  const { fresh, nextSeenStore } = pruneAndDedupe(
    cappedFetched,
    seenStore,
    config.seenRetentionDays ?? 90,
    now,
  );

  // 3. Cheap pre-filter (no LLM)
  const candidatesForLlm = fresh.filter((item) =>
    passesCheapPreFilter(item, config.preFilter),
  );

  // 4 & 5. Score with ordered LLM providers (or fixture scores in dry-run) + code-side formula
  const scoringResult = await scoreCandidates(candidatesForLlm, {
    config,
    promptPath,
    fixturesDir,
    dryRun,
    runStartMs: now.getTime(),
  });

  // 6. Merge with previous data and keep top 500 with recency decay
  const prevDataset = await readJsonSafe(outputPath, { items: [] });
  const previousItems = Array.isArray(prevDataset?.items)
    ? prevDataset.items
    : [];

  const mergedItems = mergeAndRankItems(previousItems, scoringResult.accepted, {
    maxTotalItems: config.maxTotalItems ?? 500,
    halfLifeDays: config.recencyDecayHalfLifeDays ?? 45,
    now,
  });

  const nextDataset = {
    generatedAt: collectedAt,
    itemCount: mergedItems.length,
    sourcesNote:
      config.sourcesNote ||
      'Public technical and operational discussions sampled from Stack Exchange, Hacker News, and public GitHub issues.',
    items: mergedItems,
  };

  const summary = {
    dryRun,
    sources: sourceStats,
    fetchedTotal: fetched.length,
    afterDedupe: fresh.length,
    afterPreFilter: candidatesForLlm.length,
    llmCallsUsed: scoringResult.llmCallsUsed,
    timeBudgetReached: scoringResult.timeBudgetReached,
    droppedNotBusiness: scoringResult.rejectedCount,
    unscoredSaved: scoringResult.unscoredCount,
    newAcceptedTotal: scoringResult.accepted.length,
    finalItemCount: mergedItems.length,
  };

  if (dryRun) {
    console.log('=== DailySync Dry Run Summary ===');
    console.log(JSON.stringify(summary, null, 2));
    console.log('=== Sample New Items (Dry Run) ===');
    console.log(JSON.stringify(scoringResult.accepted.slice(0, 3), null, 2));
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
  await fs.writeFile(outputPath, `${JSON.stringify(nextDataset, null, 2)}\n`, 'utf8');
  await fs.writeFile(seenPath, `${JSON.stringify(nextSeenStore, null, 2)}\n`, 'utf8');

  console.log('=== DailySync Run Complete ===');
  console.log(JSON.stringify(summary, null, 2));
  return { summary, dataset: nextDataset };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const dryRun = process.argv.includes('--dry-run');
  runPipeline({ dryRun }).catch((err) => {
    console.error('[run] Unexpected pipeline error:', err.message);
    process.exitCode = 1;
  });
}

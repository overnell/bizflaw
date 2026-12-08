import fs from 'node:fs/promises';
import path from 'node:path';
import { normalizeItem } from '../normalize.js';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function summarizeErrorBody(bodyText) {
  return String(bodyText ?? '').replace(/\s+/g, ' ').trim().slice(0, 400);
}

function repoSlugFromUrl(repositoryUrl) {
  if (typeof repositoryUrl !== 'string') return 'github.com';
  const match = repositoryUrl.match(/\/repos\/([^/]+\/[^/]+)$/);
  return match ? `github.com/${match[1]}` : 'github.com';
}

export async function fetchCandidates(sourceConfig = {}, context = {}) {
  const {
    userAgent = 'DailySyncBot/1.0',
    dryRun = false,
    fixturesDir,
    collectedAt = new Date().toISOString(),
    env = process.env,
  } = context;

  const maxItems = sourceConfig.maxItems ?? 50;
  const perPage = Math.min(50, sourceConfig.perPage ?? 25);
  const lookbackDays = sourceConfig.lookbackDays ?? 14;
  const delayMs = sourceConfig.delayBetweenRequestsMs ?? 500;
  const queries = Array.isArray(sourceConfig.queries)
    ? sourceConfig.queries
    : ['is:issue is:open "compliance" "manual"'];

  if (dryRun) {
    const raw = await fs.readFile(path.join(fixturesDir, 'github.json'), 'utf8');
    const fixture = JSON.parse(raw);
    return (fixture.items ?? []).slice(0, maxItems).map((issue) =>
      normalizeItem({
        id: `gh-${issue.id}`,
        source: 'github',
        sourceDetail: repoSlugFromUrl(issue.repository_url),
        url: issue.html_url,
        title: issue.title,
        body: issue.body ?? '',
        postedAt: issue.created_at,
        collectedAt,
      }),
    );
  }

  const sinceIsoDate = new Date(
    Date.now() - lookbackDays * 24 * 60 * 60 * 1000,
  )
    .toISOString()
    .slice(0, 10);

  const headers = {
    'User-Agent': userAgent,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
  }

  const seenLocal = new Set();
  const results = [];

  for (let i = 0; i < queries.length; i++) {
    if (results.length >= maxItems) break;
    const q = `${queries[i]} created:>=${sinceIsoDate}`;
    const params = new URLSearchParams({
      q,
      sort: 'created',
      order: 'desc',
      per_page: String(perPage),
    });

    const res = await fetch(
      `https://api.github.com/search/issues?${params.toString()}`,
      {
        headers,
        signal: AbortSignal.timeout(15000),
      },
    );

    if (!res.ok) {
      const errorBody = await res.text().catch(() => '');
      console.warn(
        `[github] query[${i}] HTTP ${res.status} body=${summarizeErrorBody(errorBody)}`,
      );
      continue;
    }

    const payload = await res.json();
    for (const issue of payload.items ?? []) {
      if (!issue?.id || !issue?.html_url || !issue?.title || issue.pull_request) {
        continue;
      }
      if (seenLocal.has(issue.id)) continue;
      seenLocal.add(issue.id);

      results.push(
        normalizeItem({
          id: `gh-${issue.id}`,
          source: 'github',
          sourceDetail: repoSlugFromUrl(issue.repository_url),
          url: issue.html_url,
          title: issue.title,
          body: issue.body ?? '',
          postedAt: issue.created_at ?? collectedAt,
          collectedAt,
        }),
      );
      if (results.length >= maxItems) break;
    }

    if (i < queries.length - 1 && delayMs > 0) {
      await sleep(delayMs);
    }
  }

  return results;
}

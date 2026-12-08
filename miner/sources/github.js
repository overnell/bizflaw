import fs from 'node:fs/promises';
import path from 'node:path';
import {
  isWithinPostAge,
  normalizeItem,
  sanitizeErrorBody,
} from '../normalize.js';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function repoSlugFromUrl(repositoryUrl) {
  if (typeof repositoryUrl !== 'string') return 'github.com';
  const match = repositoryUrl.match(/\/repos\/([^/]+\/[^/]+)$/);
  return match ? `github.com/${match[1]}` : 'github.com';
}

export async function fetchCandidates(sourceConfig = {}, context = {}) {
  const {
    userAgent = 'BizflawBot/1.0',
    dryRun = false,
    fixturesDir,
    collectedAt = new Date().toISOString(),
    env = process.env,
    fetchImpl = fetch,
    sleepImpl = sleep,
    now = new Date(),
    maxPostAgeDays = 14,
  } = context;

  const maxItems = sourceConfig.maxItems ?? 40;
  const perPage = Math.min(50, sourceConfig.perPage ?? 25);
  const effectiveMaxAgeDays = Math.min(
    sourceConfig.lookbackDays ?? maxPostAgeDays,
    maxPostAgeDays,
  );
  const delayMs = sourceConfig.delayBetweenRequestsMs ?? 500;
  const fetchTopCommentsForTopN = sourceConfig.fetchTopCommentsForTopN ?? 8;
  const queries = Array.isArray(sourceConfig.queries)
    ? sourceConfig.queries
    : ['is:issue is:open -label:bug "compliance" "manual"'];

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
        comments: Array.isArray(issue.top_comments) ? issue.top_comments : [],
        engagement: {
          votes: issue.reactions?.total_count ?? 0,
          comments: issue.comments ?? 0,
        },
        postedAt: issue.created_at,
        collectedAt,
      }),
    );
  }

  const sinceIsoDate = new Date(
    now.getTime() - effectiveMaxAgeDays * 24 * 60 * 60 * 1000,
  )
    .toISOString()
    .slice(0, 10);

  const headers = {
    'User-Agent': userAgent,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const hasToken = Boolean(env.GITHUB_TOKEN);
  if (hasToken) {
    headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
  }

  const seenLocal = new Set();
  const rawIssues = [];

  for (let i = 0; i < queries.length; i++) {
    if (rawIssues.length >= maxItems) break;
    const q = `${queries[i]} created:>=${sinceIsoDate}`;
    const params = new URLSearchParams({
      q,
      sort: 'created',
      order: 'desc',
      per_page: String(perPage),
    });

    const res = await fetchImpl(
      `https://api.github.com/search/issues?${params.toString()}`,
      {
        headers,
        signal: AbortSignal.timeout(15000),
      },
    );

    if (!res.ok) {
      const errorBody = await res.text().catch(() => '');
      console.warn(
        `[github] query[${i}] HTTP ${res.status} body=${sanitizeErrorBody(errorBody)}`,
      );
      continue;
    }

    const payload = await res.json();
    for (const issue of payload.items ?? []) {
      if (!issue?.id || !issue?.html_url || !issue?.title || issue.pull_request) {
        continue;
      }
      if (seenLocal.has(issue.id)) continue;
      const postedAt = issue.created_at ?? collectedAt;
      if (!isWithinPostAge(postedAt, effectiveMaxAgeDays, now)) continue;
      seenLocal.add(issue.id);
      rawIssues.push(issue);
      if (rawIssues.length >= maxItems) break;
    }

    if (i < queries.length - 1 && delayMs > 0) {
      await sleepImpl(delayMs);
    }
  }

  // Enrich top commented issues when GITHUB_TOKEN is available
  const commentsByIssueId = new Map();
  if (hasToken && fetchTopCommentsForTopN > 0) {
    const toEnrich = rawIssues
      .filter((issue) => (issue.comments ?? 0) > 0 && issue.comments_url)
      .sort(
        (a, b) =>
          (b.reactions?.total_count ?? 0) +
          (b.comments ?? 0) -
          ((a.reactions?.total_count ?? 0) + (a.comments ?? 0)),
      )
      .slice(0, fetchTopCommentsForTopN);

    for (const issue of toEnrich) {
      try {
        const cRes = await fetchImpl(`${issue.comments_url}?per_page=3`, {
          headers,
          signal: AbortSignal.timeout(10000),
        });
        if (cRes.ok) {
          const commentList = await cRes.json();
          const bodies = (Array.isArray(commentList) ? commentList : [])
            .map((c) => c?.body)
            .filter((b) => typeof b === 'string' && b.trim())
            .slice(0, 3);
          if (bodies.length > 0) {
            commentsByIssueId.set(issue.id, bodies);
          }
        }
      } catch {
        // Best-effort comment enrichment
      }
      if (delayMs > 0) {
        await sleepImpl(Math.min(250, delayMs));
      }
    }
  }

  return rawIssues.map((issue) =>
    normalizeItem({
      id: `gh-${issue.id}`,
      source: 'github',
      sourceDetail: repoSlugFromUrl(issue.repository_url),
      url: issue.html_url,
      title: issue.title,
      body: issue.body ?? '',
      comments: commentsByIssueId.get(issue.id) ?? [],
      engagement: {
        votes: issue.reactions?.total_count ?? 0,
        comments: issue.comments ?? 0,
      },
      postedAt: issue.created_at ?? collectedAt,
      collectedAt,
    }),
  );
}

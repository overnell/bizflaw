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

const DISCUSSIONS_SEARCH_QUERY = `
query SearchBusinessDiscussions($query: String!, $first: Int!) {
  search(query: $query, type: DISCUSSION, first: $first) {
    nodes {
      ... on Discussion {
        id
        title
        url
        bodyText
        createdAt
        upvoteCount
        repository {
          nameWithOwner
        }
        answer {
          id
        }
        comments(first: 3) {
          totalCount
          nodes {
            bodyText
          }
        }
      }
    }
  }
}
`;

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

  const maxItems = sourceConfig.maxItems ?? 30;
  const perPage = Math.min(25, sourceConfig.perPage ?? 15);
  const effectiveMaxAgeDays = Math.min(
    sourceConfig.lookbackDays ?? maxPostAgeDays,
    maxPostAgeDays,
  );
  const delayMs = sourceConfig.delayBetweenRequestsMs ?? 500;
  const queries = Array.isArray(sourceConfig.queries)
    ? sourceConfig.queries
    : ['("compliance" OR "audit") ("manual" OR "workaround")'];

  if (dryRun) {
    const raw = await fs.readFile(
      path.join(fixturesDir, 'github_discussions.json'),
      'utf8',
    );
    const fixture = JSON.parse(raw);
    return (fixture.discussions ?? []).slice(0, maxItems).map((d) =>
      normalizeItem({
        id: `ghd-${d.id}`,
        source: 'github_discussions',
        sourceDetail: `GitHub Discussions · ${d.repository?.nameWithOwner || 'github.com'}`,
        url: d.url,
        title: d.title,
        body: d.bodyText ?? '',
        comments: (d.comments?.nodes ?? []).map((c) => c?.bodyText).filter(Boolean),
        engagement: {
          votes: d.upvoteCount ?? 0,
          comments: d.comments?.totalCount ?? 0,
          isAnswered: Boolean(d.answer),
          hasAcceptedAnswer: Boolean(d.answer),
        },
        postedAt: d.createdAt ?? collectedAt,
        collectedAt,
      }),
    );
  }

  const token = typeof env.GITHUB_TOKEN === 'string' ? env.GITHUB_TOKEN.trim() : '';
  if (!token) {
    console.log('[github_discussions] GITHUB_TOKEN not set; skipping source cleanly.');
    return [];
  }

  const sinceIsoDate = new Date(
    now.getTime() - effectiveMaxAgeDays * 24 * 60 * 60 * 1000,
  )
    .toISOString()
    .slice(0, 10);

  const seenLocal = new Set();
  const results = [];

  for (let i = 0; i < queries.length; i++) {
    if (results.length >= maxItems) break;
    const q = `${queries[i]} created:>=${sinceIsoDate}`;

    try {
      const res = await fetchImpl('https://api.github.com/graphql', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'User-Agent': userAgent,
        },
        body: JSON.stringify({
          query: DISCUSSIONS_SEARCH_QUERY,
          variables: { query: q, first: perPage },
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (!res.ok) {
        const errorBody = await res.text().catch(() => '');
        console.warn(
          `[github_discussions] query[${i}] HTTP ${res.status} body=${sanitizeErrorBody(errorBody)}`,
        );
        continue;
      }

      const payload = await res.json();
      if (Array.isArray(payload?.errors) && payload.errors.length > 0) {
        console.warn(
          `[github_discussions] query[${i}] graphql error: ${sanitizeErrorBody(payload.errors[0]?.message)}`,
        );
        continue;
      }

      for (const node of payload?.data?.search?.nodes ?? []) {
        if (!node?.id || !node?.url || !node?.title) continue;
        if (seenLocal.has(node.id)) continue;
        const postedAt = node.createdAt ?? collectedAt;
        if (!isWithinPostAge(postedAt, effectiveMaxAgeDays, now)) continue;
        seenLocal.add(node.id);

        const repoName = node.repository?.nameWithOwner || 'github.com';
        const topComments = (node.comments?.nodes ?? [])
          .map((c) => c?.bodyText)
          .filter((t) => typeof t === 'string' && t.trim())
          .slice(0, 3);

        results.push(
          normalizeItem({
            id: `ghd-${node.id}`,
            source: 'github_discussions',
            sourceDetail: `GitHub Discussions · ${repoName}`,
            url: node.url,
            title: node.title,
            body: node.bodyText ?? '',
            comments: topComments,
            engagement: {
              votes: node.upvoteCount ?? 0,
              comments: node.comments?.totalCount ?? 0,
              isAnswered: Boolean(node.answer),
              hasAcceptedAnswer: Boolean(node.answer),
            },
            postedAt,
            collectedAt,
          }),
        );
        if (results.length >= maxItems) break;
      }
    } catch (err) {
      console.warn(
        `[github_discussions] query[${i}] error: ${sanitizeErrorBody(err.message)}`,
      );
    }

    if (i < queries.length - 1 && delayMs > 0) {
      await sleepImpl(delayMs);
    }
  }

  return results;
}

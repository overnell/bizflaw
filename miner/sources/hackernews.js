import fs from 'node:fs/promises';
import path from 'node:path';
import { normalizeItem } from '../normalize.js';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function summarizeErrorBody(bodyText) {
  return String(bodyText ?? '').replace(/\s+/g, ' ').trim().slice(0, 400);
}

export async function fetchCandidates(sourceConfig = {}, context = {}) {
  const {
    userAgent = 'DailySyncBot/1.0',
    dryRun = false,
    fixturesDir,
    collectedAt = new Date().toISOString(),
  } = context;

  const maxItems = sourceConfig.maxItems ?? 50;
  const hitsPerQuery = Math.min(50, sourceConfig.hitsPerQuery ?? 25);
  const lookbackDays = sourceConfig.lookbackDays ?? 7;
  const delayMs = sourceConfig.delayBetweenRequestsMs ?? 300;
  const painPhrases = Array.isArray(sourceConfig.painPhrases)
    ? sourceConfig.painPhrases
    : ['no good tool', 'manually every', 'audit', 'compliance', 'procurement'];

  if (dryRun) {
    const raw = await fs.readFile(
      path.join(fixturesDir, 'hackernews.json'),
      'utf8',
    );
    const fixture = JSON.parse(raw);
    return (fixture.hits ?? []).slice(0, maxItems).map((hit) => {
      const isComment = Boolean(hit.comment_text && !hit.title);
      const id = `hn-${hit.objectID}`;
      return normalizeItem({
        id,
        source: 'hackernews',
        sourceDetail: isComment
          ? 'Hacker News · Comment'
          : 'Hacker News · Ask HN',
        url: `https://news.ycombinator.com/item?id=${hit.objectID}`,
        title: isComment
          ? hit.story_title || 'Hacker News Discussion Comment'
          : hit.title,
        body: isComment ? hit.comment_text : hit.story_text || hit.title,
        postedAt: hit.created_at_i * 1000,
        collectedAt,
      });
    });
  }

  const sinceUnix = Math.floor(
    (Date.now() - lookbackDays * 24 * 60 * 60 * 1000) / 1000,
  );
  const seenLocal = new Set();
  const results = [];

  // 1. Recent Ask HN stories
  const askParams = new URLSearchParams({
    tags: 'ask_hn',
    numericFilters: `created_at_i>${sinceUnix}`,
    hitsPerPage: String(hitsPerQuery),
  });
  const askRes = await fetch(
    `https://hn.algolia.com/api/v1/search_by_date?${askParams.toString()}`,
    {
      headers: { 'User-Agent': userAgent, Accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    },
  );

  if (askRes.ok) {
    const askJson = await askRes.json();
    for (const hit of askJson.hits ?? []) {
      if (!hit?.objectID || !hit?.title || seenLocal.has(hit.objectID)) continue;
      seenLocal.add(hit.objectID);
      results.push(
        normalizeItem({
          id: `hn-${hit.objectID}`,
          source: 'hackernews',
          sourceDetail: 'Hacker News · Ask HN',
          url: `https://news.ycombinator.com/item?id=${hit.objectID}`,
          title: hit.title,
          body: hit.story_text || hit.title,
          postedAt: (hit.created_at_i ?? Math.floor(Date.now() / 1000)) * 1000,
          collectedAt,
        }),
      );
      if (results.length >= maxItems) return results;
    }
  } else {
    const errorBody = await askRes.text().catch(() => '');
    console.warn(
      `[hackernews] ask_hn HTTP ${askRes.status} body=${summarizeErrorBody(errorBody)}`,
    );
  }

  // 2. Pain-phrase matching stories & comments
  for (let i = 0; i < painPhrases.length; i++) {
    if (results.length >= maxItems) break;
    const phrase = painPhrases[i];
    const params = new URLSearchParams({
      query: phrase,
      tags: '(ask_hn,comment)',
      numericFilters: `created_at_i>${sinceUnix}`,
      hitsPerPage: String(Math.min(15, hitsPerQuery)),
    });

    const res = await fetch(
      `https://hn.algolia.com/api/v1/search_by_date?${params.toString()}`,
      {
        headers: { 'User-Agent': userAgent, Accept: 'application/json' },
        signal: AbortSignal.timeout(15000),
      },
    );

    if (!res.ok) {
      const errorBody = await res.text().catch(() => '');
      console.warn(
        `[hackernews] query="${phrase}" HTTP ${res.status} body=${summarizeErrorBody(errorBody)}`,
      );
      continue;
    }

    const payload = await res.json();
    for (const hit of payload.hits ?? []) {
      if (!hit?.objectID || seenLocal.has(hit.objectID)) continue;
      const isComment = Boolean(hit.comment_text && !hit.title);
      const title = isComment
        ? hit.story_title || 'Hacker News Discussion'
        : hit.title;
      const body = isComment ? hit.comment_text : hit.story_text || hit.title;
      if (!title || !body) continue;

      seenLocal.add(hit.objectID);
      results.push(
        normalizeItem({
          id: `hn-${hit.objectID}`,
          source: 'hackernews',
          sourceDetail: isComment
            ? 'Hacker News · Comment'
            : 'Hacker News · Ask HN',
          url: `https://news.ycombinator.com/item?id=${hit.objectID}`,
          title,
          body,
          postedAt: (hit.created_at_i ?? Math.floor(Date.now() / 1000)) * 1000,
          collectedAt,
        }),
      );
      if (results.length >= maxItems) break;
    }

    if (i < painPhrases.length - 1 && delayMs > 0) {
      await sleep(delayMs);
    }
  }

  return results;
}

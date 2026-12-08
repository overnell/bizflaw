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

function collectTopChildTexts(itemJson, maxComments = 3) {
  const children = Array.isArray(itemJson?.children) ? itemJson.children : [];
  const texts = [];
  for (const child of children) {
    if (typeof child?.text === 'string' && child.text.trim()) {
      texts.push(child.text);
      if (texts.length >= maxComments) break;
    }
  }
  return texts;
}

export async function fetchCandidates(sourceConfig = {}, context = {}) {
  const {
    userAgent = 'BizflawBot/1.0',
    dryRun = false,
    fixturesDir,
    collectedAt = new Date().toISOString(),
    fetchImpl = fetch,
    sleepImpl = sleep,
    now = new Date(),
    maxPostAgeDays = 14,
  } = context;

  const maxItems = sourceConfig.maxItems ?? 50;
  const hitsPerQuery = Math.min(50, sourceConfig.hitsPerQuery ?? 25);
  const effectiveMaxAgeDays = Math.min(
    sourceConfig.lookbackDays ?? maxPostAgeDays,
    maxPostAgeDays,
  );
  const delayMs = sourceConfig.delayBetweenRequestsMs ?? 300;
  const fetchTopCommentsForTopN = sourceConfig.fetchTopCommentsForTopN ?? 10;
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
        comments: Array.isArray(hit.top_comments) ? hit.top_comments : [],
        engagement: {
          votes: hit.points ?? 0,
          comments: hit.num_comments ?? 0,
        },
        postedAt: hit.created_at_i * 1000,
        collectedAt,
      });
    });
  }

  const sinceUnix = Math.floor(
    (now.getTime() - effectiveMaxAgeDays * 24 * 60 * 60 * 1000) / 1000,
  );
  const seenLocal = new Set();
  const rawRecords = [];

  // 1. Recent Ask HN stories
  const askParams = new URLSearchParams({
    tags: 'ask_hn',
    numericFilters: `created_at_i>${sinceUnix}`,
    hitsPerPage: String(hitsPerQuery),
  });
  const askRes = await fetchImpl(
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
      const postedMs =
        (hit.created_at_i ?? Math.floor(now.getTime() / 1000)) * 1000;
      if (!isWithinPostAge(postedMs, effectiveMaxAgeDays, now)) continue;
      seenLocal.add(hit.objectID);
      rawRecords.push({
        objectID: String(hit.objectID),
        isComment: false,
        id: `hn-${hit.objectID}`,
        sourceDetail: 'Hacker News · Ask HN',
        url: `https://news.ycombinator.com/item?id=${hit.objectID}`,
        title: hit.title,
        body: hit.story_text || hit.title,
        votes: hit.points ?? 0,
        numComments: hit.num_comments ?? 0,
        postedMs,
      });
      if (rawRecords.length >= maxItems) break;
    }
  } else {
    const errorBody = await askRes.text().catch(() => '');
    console.warn(
      `[hackernews] ask_hn HTTP ${askRes.status} body=${sanitizeErrorBody(errorBody)}`,
    );
  }

  // 2. Pain-phrase matching stories & comments
  for (let i = 0; i < painPhrases.length; i++) {
    if (rawRecords.length >= maxItems) break;
    const phrase = painPhrases[i];
    const params = new URLSearchParams({
      query: phrase,
      tags: '(ask_hn,comment)',
      numericFilters: `created_at_i>${sinceUnix}`,
      hitsPerPage: String(Math.min(15, hitsPerQuery)),
    });

    const res = await fetchImpl(
      `https://hn.algolia.com/api/v1/search_by_date?${params.toString()}`,
      {
        headers: { 'User-Agent': userAgent, Accept: 'application/json' },
        signal: AbortSignal.timeout(15000),
      },
    );

    if (!res.ok) {
      const errorBody = await res.text().catch(() => '');
      console.warn(
        `[hackernews] query="${phrase}" HTTP ${res.status} body=${sanitizeErrorBody(errorBody)}`,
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

      const postedMs =
        (hit.created_at_i ?? Math.floor(now.getTime() / 1000)) * 1000;
      if (!isWithinPostAge(postedMs, effectiveMaxAgeDays, now)) continue;

      seenLocal.add(hit.objectID);
      rawRecords.push({
        objectID: String(hit.objectID),
        isComment,
        id: `hn-${hit.objectID}`,
        sourceDetail: isComment
          ? 'Hacker News · Comment'
          : 'Hacker News · Ask HN',
        url: `https://news.ycombinator.com/item?id=${hit.objectID}`,
        title,
        body,
        votes: hit.points ?? 0,
        numComments: hit.num_comments ?? 0,
        postedMs,
      });
      if (rawRecords.length >= maxItems) break;
    }

    if (i < painPhrases.length - 1 && delayMs > 0) {
      await sleepImpl(delayMs);
    }
  }

  // Enrich top discussed stories with up to 3 top replies
  const commentsById = new Map();
  if (fetchTopCommentsForTopN > 0) {
    const toEnrich = rawRecords
      .filter((r) => !r.isComment && r.numComments > 0)
      .sort((a, b) => b.votes + b.numComments - (a.votes + a.numComments))
      .slice(0, fetchTopCommentsForTopN);

    for (const rec of toEnrich) {
      try {
        const itemRes = await fetchImpl(
          `https://hn.algolia.com/api/v1/items/${encodeURIComponent(rec.objectID)}`,
          {
            headers: { 'User-Agent': userAgent, Accept: 'application/json' },
            signal: AbortSignal.timeout(10000),
          },
        );
        if (itemRes.ok) {
          const itemJson = await itemRes.json();
          const topReplies = collectTopChildTexts(itemJson, 3);
          if (topReplies.length > 0) {
            commentsById.set(rec.id, topReplies);
          }
        }
      } catch {
        // Best-effort comment enrichment
      }
      if (delayMs > 0) {
        await sleepImpl(Math.min(200, delayMs));
      }
    }
  }

  return rawRecords.map((rec) =>
    normalizeItem({
      id: rec.id,
      source: 'hackernews',
      sourceDetail: rec.sourceDetail,
      url: rec.url,
      title: rec.title,
      body: rec.body,
      comments: commentsById.get(rec.id) ?? [],
      engagement: {
        votes: rec.votes,
        comments: rec.numComments,
      },
      postedAt: rec.postedMs,
      collectedAt,
    }),
  );
}

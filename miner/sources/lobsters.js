import fs from 'node:fs/promises';
import path from 'node:path';
import {
  isWithinPostAge,
  normalizeItem,
  sanitizeErrorBody,
} from '../normalize.js';
import { selectSitesForRun } from './stackexchange.js';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

  const allTags = Array.isArray(sourceConfig.tags)
    ? sourceConfig.tags
    : ['devops', 'practices', 'security', 'scaling', 'databases'];
  const maxTagsPerRun = Math.max(1, sourceConfig.maxTagsPerRun ?? 3);
  const selectedTags = selectSitesForRun(allTags, maxTagsPerRun, now);
  const maxItems = sourceConfig.maxItems ?? 30;
  const effectiveMaxAgeDays = Math.min(
    sourceConfig.lookbackDays ?? maxPostAgeDays,
    maxPostAgeDays,
  );
  const delayMs = sourceConfig.delayBetweenRequestsMs ?? 400;
  const fetchTopCommentsForTopN = sourceConfig.fetchTopCommentsForTopN ?? 8;

  if (dryRun) {
    const raw = await fs.readFile(
      path.join(fixturesDir, 'lobsters.json'),
      'utf8',
    );
    const fixture = JSON.parse(raw);
    return (fixture.items ?? []).slice(0, maxItems).map((story) =>
      normalizeItem({
        id: `lob-${story.short_id}`,
        source: 'lobsters',
        sourceDetail: `Lobste.rs · ${(story.tags ?? []).slice(0, 2).join(', ') || 'discussion'}`,
        url: story.comments_url,
        title: story.title,
        body: story.description_plain || story.description || story.title,
        comments: Array.isArray(story.top_comments) ? story.top_comments : [],
        engagement: {
          votes: story.score ?? 0,
          comments: story.comment_count ?? 0,
        },
        postedAt: story.created_at ?? collectedAt,
        collectedAt,
      }),
    );
  }

  const seenLocal = new Set();
  const rawStories = [];

  for (let i = 0; i < selectedTags.length; i++) {
    if (rawStories.length >= maxItems) break;
    const tag = selectedTags[i];
    const url = `https://lobste.rs/t/${encodeURIComponent(tag)}.json`;

    try {
      const res = await fetchImpl(url, {
        headers: {
          'User-Agent': userAgent,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        console.warn(
          `[lobsters] tag=${tag} HTTP ${res.status} body=${sanitizeErrorBody(errBody)}`,
        );
        continue;
      }

      const stories = await res.json();
      for (const story of Array.isArray(stories) ? stories : []) {
        if (!story?.short_id || !story?.title || !story?.comments_url) continue;
        if (seenLocal.has(story.short_id)) continue;
        const postedAt = story.created_at ?? collectedAt;
        if (!isWithinPostAge(postedAt, effectiveMaxAgeDays, now)) continue;
        seenLocal.add(story.short_id);
        rawStories.push({ story, tag });
        if (rawStories.length >= maxItems) break;
      }
    } catch (err) {
      console.warn(
        `[lobsters] tag=${tag} error: ${sanitizeErrorBody(err.message)}`,
      );
    }

    if (i < selectedTags.length - 1 && delayMs > 0) {
      await sleepImpl(delayMs);
    }
  }

  // Enrich top discussed Lobste.rs threads using <comments_url>.json
  const commentsByShortId = new Map();
  if (fetchTopCommentsForTopN > 0) {
    const toEnrich = rawStories
      .map((entry) => entry.story)
      .filter((s) => (s.comment_count ?? 0) > 0 && s.comments_url)
      .sort(
        (a, b) =>
          (b.score ?? 0) + (b.comment_count ?? 0) - ((a.score ?? 0) + (a.comment_count ?? 0)),
      )
      .slice(0, fetchTopCommentsForTopN);

    for (const story of toEnrich) {
      const jsonUrl = story.comments_url.endsWith('.json')
        ? story.comments_url
        : `${story.comments_url}.json`;
      try {
        const cRes = await fetchImpl(jsonUrl, {
          headers: { 'User-Agent': userAgent, Accept: 'application/json' },
          signal: AbortSignal.timeout(10000),
        });
        if (cRes.ok) {
          const detail = await cRes.json();
          const topComments = (Array.isArray(detail?.comments) ? detail.comments : [])
            .map((c) => c?.comment_plain || c?.comment)
            .filter((t) => typeof t === 'string' && t.trim())
            .slice(0, 3);
          if (topComments.length > 0) {
            commentsByShortId.set(story.short_id, topComments);
          }
        }
      } catch {
        // Best-effort enrichment
      }
      if (delayMs > 0) {
        await sleepImpl(Math.min(300, delayMs));
      }
    }
  }

  return rawStories.map(({ story, tag }) => {
    const tagList = Array.isArray(story.tags) && story.tags.length > 0
      ? story.tags.slice(0, 2).join(', ')
      : tag;
    return normalizeItem({
      id: `lob-${story.short_id}`,
      source: 'lobsters',
      sourceDetail: `Lobste.rs · ${tagList}`,
      url: story.comments_url,
      title: story.title,
      body: story.description_plain || story.description || story.title,
      comments: commentsByShortId.get(story.short_id) ?? [],
      engagement: {
        votes: story.score ?? 0,
        comments: story.comment_count ?? 0,
      },
      postedAt: story.created_at ?? collectedAt,
      collectedAt,
    });
  });
}

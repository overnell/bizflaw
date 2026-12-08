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
    : ['devops', 'security', 'architecture', 'cloud', 'saas'];
  const maxTagsPerRun = Math.max(1, sourceConfig.maxTagsPerRun ?? 3);
  const selectedTags = selectSitesForRun(allTags, maxTagsPerRun, now);
  const maxItems = sourceConfig.maxItems ?? 30;
  const perPage = Math.min(30, sourceConfig.perPage ?? 20);
  const effectiveMaxAgeDays = Math.min(
    sourceConfig.lookbackDays ?? maxPostAgeDays,
    maxPostAgeDays,
  );
  const enrichTopN = sourceConfig.enrichTopN ?? 8;
  const delayMs = sourceConfig.delayBetweenRequestsMs ?? 400;

  if (dryRun) {
    const raw = await fs.readFile(path.join(fixturesDir, 'devto.json'), 'utf8');
    const fixture = JSON.parse(raw);
    return (fixture.articles ?? []).slice(0, maxItems).map((article) =>
      normalizeItem({
        id: `devto-${article.id}`,
        source: 'devto',
        sourceDetail: `Dev.to · ${(article.tag_list ?? []).slice(0, 2).join(', ') || 'engineering'}`,
        url: article.url,
        title: article.title,
        body: article.body_markdown || article.description || article.title,
        comments: Array.isArray(article.top_comments) ? article.top_comments : [],
        engagement: {
          votes: article.positive_reactions_count ?? 0,
          comments: article.comments_count ?? 0,
        },
        postedAt: article.published_at ?? collectedAt,
        collectedAt,
      }),
    );
  }

  const seenLocal = new Set();
  const rawArticles = [];

  for (let i = 0; i < selectedTags.length; i++) {
    if (rawArticles.length >= maxItems) break;
    const tag = selectedTags[i];
    const params = new URLSearchParams({
      tag,
      top: String(Math.min(30, effectiveMaxAgeDays)),
      per_page: String(perPage),
    });

    try {
      const res = await fetchImpl(
        `https://dev.to/api/articles?${params.toString()}`,
        {
          headers: {
            'User-Agent': userAgent,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(15000),
        },
      );
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        console.warn(
          `[devto] tag=${tag} HTTP ${res.status} body=${sanitizeErrorBody(errBody)}`,
        );
        continue;
      }

      const articles = await res.json();
      for (const article of Array.isArray(articles) ? articles : []) {
        if (!article?.id || !article?.url || !article?.title) continue;
        if (seenLocal.has(article.id)) continue;
        const postedAt =
          article.published_timestamp || article.published_at || article.created_at;
        if (!isWithinPostAge(postedAt, effectiveMaxAgeDays, now)) continue;
        seenLocal.add(article.id);
        rawArticles.push({ article, tag, postedAt });
        if (rawArticles.length >= maxItems) break;
      }
    } catch (err) {
      console.warn(
        `[devto] tag=${tag} error: ${sanitizeErrorBody(err.message)}`,
      );
    }

    if (i < selectedTags.length - 1 && delayMs > 0) {
      await sleepImpl(delayMs);
    }
  }

  // Enrich top articles with full body + top 3 comments via official Dev.to API
  const bodyById = new Map();
  const commentsById = new Map();

  if (enrichTopN > 0) {
    const toEnrich = [...rawArticles]
      .sort((a, b) => {
        const scoreA =
          (a.article.positive_reactions_count ?? 0) +
          (a.article.comments_count ?? 0) * 2;
        const scoreB =
          (b.article.positive_reactions_count ?? 0) +
          (b.article.comments_count ?? 0) * 2;
        return scoreB - scoreA;
      })
      .slice(0, enrichTopN);

    for (const { article } of toEnrich) {
      try {
        const detailRes = await fetchImpl(
          `https://dev.to/api/articles/${encodeURIComponent(article.id)}`,
          {
            headers: { 'User-Agent': userAgent, Accept: 'application/json' },
            signal: AbortSignal.timeout(10000),
          },
        );
        if (detailRes.ok) {
          const detail = await detailRes.json();
          const fullBody = detail?.body_markdown || detail?.body_html;
          if (fullBody) {
            bodyById.set(article.id, fullBody);
          }
        }
        if ((article.comments_count ?? 0) > 0) {
          const cRes = await fetchImpl(
            `https://dev.to/api/comments?a_id=${encodeURIComponent(article.id)}`,
            {
              headers: { 'User-Agent': userAgent, Accept: 'application/json' },
              signal: AbortSignal.timeout(10000),
            },
          );
          if (cRes.ok) {
            const comments = await cRes.json();
            const texts = (Array.isArray(comments) ? comments : [])
              .map((c) => c?.body_html)
              .filter((t) => typeof t === 'string' && t.trim())
              .slice(0, 3);
            if (texts.length > 0) {
              commentsById.set(article.id, texts);
            }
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

  return rawArticles.map(({ article, tag, postedAt }) => {
    const tagsLabel =
      Array.isArray(article.tag_list) && article.tag_list.length > 0
        ? article.tag_list.slice(0, 2).join(', ')
        : tag;
    return normalizeItem({
      id: `devto-${article.id}`,
      source: 'devto',
      sourceDetail: `Dev.to · ${tagsLabel}`,
      url: article.url,
      title: article.title,
      body: bodyById.get(article.id) || article.description || article.title,
      comments: commentsById.get(article.id) ?? [],
      engagement: {
        votes: article.positive_reactions_count ?? 0,
        comments: article.comments_count ?? 0,
      },
      postedAt,
      collectedAt,
    });
  });
}

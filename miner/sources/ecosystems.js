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

const DEFAULT_ECOSYSTEM_SITES = [
  {
    name: 'Frappe / ERPNext',
    baseUrl: 'https://discuss.frappe.io',
    query: 'VAT OR reconcile OR EDI OR payroll OR multi-company OR QuickBooks',
  },
  {
    name: 'n8n Community',
    baseUrl: 'https://community.n8n.io',
    query: 'QuickBooks OR Xero OR Shopify OR HubSpot OR NetSuite OR sync OR audit',
  },
  {
    name: 'dbt Community',
    baseUrl: 'https://discourse.getdbt.com',
    query: 'Snowflake cost OR multi-tenant OR governance OR audit OR compliance',
  },
];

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

  const allSites = Array.isArray(sourceConfig.sites) && sourceConfig.sites.length > 0
    ? sourceConfig.sites
    : DEFAULT_ECOSYSTEM_SITES;
  const maxSitesPerRun = Math.max(1, sourceConfig.maxSitesPerRun ?? 2);
  const selectedSites = selectSitesForRun(allSites, maxSitesPerRun, now);
  const maxItems = sourceConfig.maxItems ?? 30;
  const effectiveMaxAgeDays = Math.min(
    sourceConfig.lookbackDays ?? maxPostAgeDays,
    maxPostAgeDays,
  );
  const enrichTopN = sourceConfig.enrichTopN ?? 6;
  const delayMs = sourceConfig.delayBetweenRequestsMs ?? 800;

  if (dryRun) {
    const raw = await fs.readFile(
      path.join(fixturesDir, 'ecosystems.json'),
      'utf8',
    );
    const fixture = JSON.parse(raw);
    return (fixture.items ?? []).slice(0, maxItems).map((entry) =>
      normalizeItem({
        id: `eco-${entry.siteKey}-${entry.topicId}`,
        source: 'ecosystems',
        sourceDetail: `Ecosystem · ${entry.siteName}`,
        url: entry.url,
        title: entry.title,
        body: entry.body,
        comments: Array.isArray(entry.top_replies) ? entry.top_replies : [],
        engagement: {
          votes: entry.votes ?? 0,
          comments: entry.comments ?? 0,
          hasAcceptedAnswer: Boolean(entry.hasAcceptedAnswer),
        },
        postedAt: entry.createdAt ?? collectedAt,
        collectedAt,
      }),
    );
  }

  const sinceDate = new Date(
    now.getTime() - effectiveMaxAgeDays * 24 * 60 * 60 * 1000,
  )
    .toISOString()
    .slice(0, 10);

  const seenUrls = new Set();
  const rawTopics = [];

  for (let i = 0; i < selectedSites.length; i++) {
    if (rawTopics.length >= maxItems) break;
    const site = selectedSites[i];
    if (!site?.baseUrl) continue;
    const baseUrl = site.baseUrl.replace(/\/+$/, '');
    const siteHost = new URL(baseUrl).hostname.replace(/\./g, '-');
    const searchQuery = `${site.query || 'sync OR billing OR audit'} after:${sinceDate} order:latest`;

    try {
      const res = await fetchImpl(
        `${baseUrl}/search.json?q=${encodeURIComponent(searchQuery)}`,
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
          `[ecosystems] site=${baseUrl} HTTP ${res.status} body=${sanitizeErrorBody(errBody)}`,
        );
        continue;
      }

      const payload = await res.json();
      const topicsById = new Map(
        (Array.isArray(payload?.topics) ? payload.topics : []).map((t) => [
          t.id,
          t,
        ]),
      );

      for (const post of Array.isArray(payload?.posts) ? payload.posts : []) {
        const topic = topicsById.get(post.topic_id);
        if (!topic?.id || !topic?.title || !topic?.slug) continue;
        const topicUrl = `${baseUrl}/t/${encodeURIComponent(topic.slug)}/${topic.id}`;
        if (seenUrls.has(topicUrl)) continue;
        const postedAt = topic.created_at || post.created_at;
        if (!isWithinPostAge(postedAt, effectiveMaxAgeDays, now)) continue;
        seenUrls.add(topicUrl);

        rawTopics.push({
          id: `eco-${siteHost}-${topic.id}`,
          siteName: site.name || new URL(baseUrl).hostname,
          baseUrl,
          topicId: topic.id,
          url: topicUrl,
          title: topic.title,
          body: post.blurb || topic.title,
          votes: post.like_count ?? topic.like_count ?? 0,
          comments: Math.max(0, (topic.posts_count ?? 1) - 1),
          hasAcceptedAnswer: Boolean(topic.has_accepted_answer),
          postedAt,
        });
        if (rawTopics.length >= maxItems) break;
      }
    } catch (err) {
      console.warn(
        `[ecosystems] site=${baseUrl} error: ${sanitizeErrorBody(err.message)}`,
      );
    }

    if (i < selectedSites.length - 1 && delayMs > 0) {
      await sleepImpl(delayMs);
    }
  }

  const detailById = new Map();
  if (enrichTopN > 0) {
    const toEnrich = [...rawTopics]
      .sort((a, b) => b.votes + b.comments - (a.votes + a.comments))
      .slice(0, enrichTopN);

    for (const rec of toEnrich) {
      try {
        const tRes = await fetchImpl(
          `${rec.baseUrl}/t/${encodeURIComponent(rec.topicId)}.json`,
          {
            headers: { 'User-Agent': userAgent, Accept: 'application/json' },
            signal: AbortSignal.timeout(12000),
          },
        );
        if (tRes.ok) {
          const tJson = await tRes.json();
          const posts = Array.isArray(tJson?.post_stream?.posts)
            ? tJson.post_stream.posts
            : [];
          if (posts.length > 0) {
            detailById.set(rec.id, {
              body: posts[0]?.cooked || rec.body,
              replies: posts
                .slice(1, 4)
                .map((p) => p?.cooked)
                .filter((c) => typeof c === 'string' && c.trim()),
            });
          }
        }
      } catch {
        // Best-effort enrichment
      }
      if (delayMs > 0) {
        await sleepImpl(Math.min(400, delayMs));
      }
    }
  }

  return rawTopics.map((rec) => {
    const detail = detailById.get(rec.id);
    return normalizeItem({
      id: rec.id,
      source: 'ecosystems',
      sourceDetail: `Ecosystem · ${rec.siteName}`,
      url: rec.url,
      title: rec.title,
      body: detail?.body || rec.body,
      comments: detail?.replies ?? [],
      engagement: {
        votes: rec.votes,
        comments: rec.comments,
        hasAcceptedAnswer: rec.hasAcceptedAnswer,
      },
      postedAt: rec.postedAt,
      collectedAt,
    });
  });
}

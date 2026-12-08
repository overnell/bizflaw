import fs from 'node:fs/promises';
import path from 'node:path';
import { normalizeItem, sanitizeErrorBody } from '../normalize.js';

const SITE_LABELS = {
  serverfault: 'Server Fault',
  security: 'Information Security Stack Exchange',
  pm: 'Project Management Stack Exchange',
  dba: 'Database Administrators Stack Exchange',
  softwareengineering: 'Software Engineering Stack Exchange',
  workplace: 'The Workplace Stack Exchange',
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function selectSitesForRun(
  sites,
  maxSitesPerRun = 2,
  now = new Date(),
) {
  if (!Array.isArray(sites) || sites.length === 0) return [];
  const cap = Math.max(1, Math.min(sites.length, maxSitesPerRun));
  const dayIndex = Math.floor(now.getTime() / (24 * 60 * 60 * 1000));
  const startIdx = (dayIndex * cap) % sites.length;
  const selected = [];
  for (let i = 0; i < cap; i++) {
    const site = sites[(startIdx + i) % sites.length];
    if (!selected.includes(site)) {
      selected.push(site);
    }
  }
  return selected;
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
  } = context;

  const allSites = Array.isArray(sourceConfig.sites)
    ? sourceConfig.sites
    : ['serverfault', 'security', 'pm', 'dba', 'softwareengineering', 'workplace'];
  const maxSitesPerRun = Math.min(2, Math.max(1, sourceConfig.maxSitesPerRun ?? 2));
  const sites = selectSitesForRun(allSites, maxSitesPerRun, now);
  const maxItems = sourceConfig.maxItems ?? 60;
  const pageSize = Math.min(100, sourceConfig.pageSize ?? 20);
  const lookbackDays = sourceConfig.lookbackDays ?? 7;
  const delayMs = sourceConfig.delayBetweenRequestsMs ?? 2000;
  const seKey = typeof env.STACKEXCHANGE_KEY === 'string' ? env.STACKEXCHANGE_KEY.trim() : '';

  if (dryRun) {
    const raw = await fs.readFile(
      path.join(fixturesDir, 'stackexchange.json'),
      'utf8',
    );
    const fixture = JSON.parse(raw);
    return (fixture.items ?? []).slice(0, maxItems).map((q) =>
      normalizeItem({
        id: `se-${q.site}-${q.question_id}`,
        source: 'stackexchange',
        sourceDetail: SITE_LABELS[q.site] ?? `${q.site} Stack Exchange`,
        url: q.link,
        title: q.title,
        body: q.body,
        postedAt: q.creation_date * 1000,
        collectedAt,
      }),
    );
  }

  const fromDate = Math.floor(
    (now.getTime() - lookbackDays * 24 * 60 * 60 * 1000) / 1000,
  );
  const results = [];
  const throttledSites = new Set();

  for (let i = 0; i < sites.length; i++) {
    if (results.length >= maxItems) break;
    const site = sites[i];
    if (throttledSites.has(site)) continue;

    const params = new URLSearchParams({
      order: 'desc',
      sort: 'activity',
      site,
      pagesize: String(pageSize),
      fromdate: String(fromDate),
      filter: 'withbody',
    });
    if (seKey) {
      params.set('key', seKey);
    }

    const url = `https://api.stackexchange.com/2.3/questions?${params.toString()}`;
    let backoffSec = 0;

    try {
      const res = await fetchImpl(url, {
        headers: {
          'User-Agent': userAgent,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(15000),
      });

      if (res.ok) {
        const payload = await res.json();
        if (typeof payload?.backoff === 'number' && payload.backoff > 0) {
          backoffSec = payload.backoff;
        }
        for (const q of payload?.items ?? []) {
          if (!q?.question_id || !q?.link || !q?.title) continue;
          results.push(
            normalizeItem({
              id: `se-${site}-${q.question_id}`,
              source: 'stackexchange',
              sourceDetail: SITE_LABELS[site] ?? `${site} Stack Exchange`,
              url: q.link,
              title: q.title,
              body: q.body ?? '',
              postedAt: (q.creation_date ?? Math.floor(now.getTime() / 1000)) * 1000,
              collectedAt,
            }),
          );
          if (results.length >= maxItems) break;
        }
      } else {
        const errorBody = await res.text().catch(() => '');
        console.warn(
          `[stackexchange] site=${site} HTTP ${res.status} body=${sanitizeErrorBody(errorBody)}`,
        );

        try {
          const parsedErr = JSON.parse(errorBody);
          if (typeof parsedErr?.backoff === 'number' && parsedErr.backoff > 0) {
            backoffSec = parsedErr.backoff;
          }
        } catch {
          // ignore non-JSON error body
        }

        if (
          res.status === 429 ||
          errorBody.includes('throttle_violation')
        ) {
          throttledSites.add(site);
          console.warn(
            `[stackexchange] site=${site} throttled; stopping requests to this site for this run.`,
          );
        }
      }
    } catch (err) {
      console.warn(
        `[stackexchange] site=${site} request error: ${sanitizeErrorBody(err.message)}`,
      );
    }

    if (i < sites.length - 1) {
      const waitMs = Math.max(delayMs, backoffSec * 1000);
      if (waitMs > 0) {
        await sleepImpl(waitMs);
      }
    }
  }

  return results;
}

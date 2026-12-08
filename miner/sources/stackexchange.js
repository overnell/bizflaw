import fs from 'node:fs/promises';
import path from 'node:path';
import { normalizeItem } from '../normalize.js';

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

export async function fetchCandidates(sourceConfig = {}, context = {}) {
  const {
    userAgent = 'ProblemRadarBot/1.0',
    dryRun = false,
    fixturesDir,
    collectedAt = new Date().toISOString(),
  } = context;

  const sites = Array.isArray(sourceConfig.sites)
    ? sourceConfig.sites
    : ['serverfault', 'security', 'dba', 'softwareengineering'];
  const maxItems = sourceConfig.maxItems ?? 60;
  const pageSize = Math.min(100, sourceConfig.pageSize ?? 20);
  const lookbackDays = sourceConfig.lookbackDays ?? 7;
  const delayMs = sourceConfig.delayBetweenRequestsMs ?? 400;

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
    (Date.now() - lookbackDays * 24 * 60 * 60 * 1000) / 1000,
  );
  const results = [];

  for (let i = 0; i < sites.length; i++) {
    if (results.length >= maxItems) break;
    const site = sites[i];
    const params = new URLSearchParams({
      order: 'desc',
      sort: 'activity',
      site,
      pagesize: String(pageSize),
      fromdate: String(fromDate),
      filter: 'withbody',
    });

    const url = `https://api.stackexchange.com/2.3/questions?${params.toString()}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': userAgent,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      console.warn(`[stackexchange] site=${site} HTTP ${res.status}`);
      continue;
    }

    const payload = await res.json();
    for (const q of payload.items ?? []) {
      if (!q?.question_id || !q?.link || !q?.title) continue;
      results.push(
        normalizeItem({
          id: `se-${site}-${q.question_id}`,
          source: 'stackexchange',
          sourceDetail: SITE_LABELS[site] ?? `${site} Stack Exchange`,
          url: q.link,
          title: q.title,
          body: q.body ?? '',
          postedAt: (q.creation_date ?? Math.floor(Date.now() / 1000)) * 1000,
          collectedAt,
        }),
      );
      if (results.length >= maxItems) break;
    }

    if (typeof payload.backoff === 'number' && payload.backoff > 0) {
      await sleep(Math.min(payload.backoff * 1000, 10000));
    } else if (i < sites.length - 1 && delayMs > 0) {
      await sleep(delayMs);
    }
  }

  return results;
}

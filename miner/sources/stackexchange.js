import fs from 'node:fs/promises';
import path from 'node:path';
import {
  isWithinPostAge,
  normalizeItem,
  sanitizeErrorBody,
} from '../normalize.js';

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
    maxPostAgeDays = 14,
  } = context;

  const allSites = Array.isArray(sourceConfig.sites)
    ? sourceConfig.sites
    : ['workplace', 'pm', 'serverfault', 'security'];
  const maxSitesPerRun = Math.min(2, Math.max(1, sourceConfig.maxSitesPerRun ?? 2));
  const sites = selectSitesForRun(allSites, maxSitesPerRun, now);
  const maxItems = sourceConfig.maxItems ?? 50;
  const pageSize = Math.min(100, sourceConfig.pageSize ?? 20);
  const effectiveMaxAgeDays = Math.min(
    sourceConfig.lookbackDays ?? maxPostAgeDays,
    maxPostAgeDays,
  );
  const delayMs = sourceConfig.delayBetweenRequestsMs ?? 2000;
  const fetchTopAnswers = sourceConfig.fetchTopAnswers !== false;
  const seKey =
    typeof env.STACKEXCHANGE_KEY === 'string' ? env.STACKEXCHANGE_KEY.trim() : '';

  if (dryRun) {
    const raw = await fs.readFile(
      path.join(fixturesDir, 'stackexchange.json'),
      'utf8',
    );
    const fixture = JSON.parse(raw);
    return (fixture.items ?? [])
      .slice(0, maxItems)
      .map((q) =>
        normalizeItem({
          id: `se-${q.site}-${q.question_id}`,
          source: 'stackexchange',
          sourceDetail: SITE_LABELS[q.site] ?? `${q.site} Stack Exchange`,
          url: q.link,
          title: q.title,
          body: q.body,
          comments: Array.isArray(q.top_answers) ? q.top_answers : [],
          engagement: {
            votes: q.score ?? 0,
            comments: q.answer_count ?? 0,
            isAnswered: Boolean(q.is_answered),
            hasAcceptedAnswer: Boolean(q.accepted_answer_id),
          },
          postedAt: q.creation_date * 1000,
          collectedAt,
        }),
      );
  }

  const fromDate = Math.floor(
    (now.getTime() - effectiveMaxAgeDays * 24 * 60 * 60 * 1000) / 1000,
  );
  const results = [];
  const throttledSites = new Set();

  for (let i = 0; i < sites.length; i++) {
    if (results.length >= maxItems) break;
    const site = sites[i];
    if (throttledSites.has(site)) continue;

    const params = new URLSearchParams({
      order: 'desc',
      sort: 'creation',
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
    const siteRawQuestions = [];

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
          const postedMs =
            (q.creation_date ?? Math.floor(now.getTime() / 1000)) * 1000;
          if (!isWithinPostAge(postedMs, effectiveMaxAgeDays, now)) continue;
          siteRawQuestions.push({ q, postedMs });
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

        if (res.status === 429 || errorBody.includes('throttle_violation')) {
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

    // Optional single batched answer fetch per site for top answered questions
    const answersByQuestionId = new Map();
    const answeredIds = siteRawQuestions
      .map(({ q }) => q)
      .filter((q) => (q.answer_count ?? 0) > 0)
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
      .slice(0, 10)
      .map((q) => q.question_id);

    if (
      fetchTopAnswers &&
      !throttledSites.has(site) &&
      answeredIds.length > 0 &&
      backoffSec === 0
    ) {
      if (delayMs > 0) {
        await sleepImpl(delayMs);
      }
      const ansParams = new URLSearchParams({
        order: 'desc',
        sort: 'votes',
        site,
        pagesize: '30',
        filter: 'withbody',
      });
      if (seKey) {
        ansParams.set('key', seKey);
      }
      const ansUrl = `https://api.stackexchange.com/2.3/questions/${answeredIds.join(';')}/answers?${ansParams.toString()}`;
      try {
        const ansRes = await fetchImpl(ansUrl, {
          headers: {
            'User-Agent': userAgent,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(15000),
        });
        if (ansRes.ok) {
          const ansPayload = await ansRes.json();
          if (typeof ansPayload?.backoff === 'number' && ansPayload.backoff > 0) {
            backoffSec = Math.max(backoffSec, ansPayload.backoff);
          }
          for (const ans of ansPayload?.items ?? []) {
            if (!ans?.question_id || !ans?.body) continue;
            const list = answersByQuestionId.get(ans.question_id) ?? [];
            if (list.length < 2) {
              list.push(ans.body);
              answersByQuestionId.set(ans.question_id, list);
            }
          }
        } else {
          const errBody = await ansRes.text().catch(() => '');
          if (ansRes.status === 429 || errBody.includes('throttle_violation')) {
            throttledSites.add(site);
          }
        }
      } catch {
        // Answer enrichment is best-effort
      }
    }

    for (const { q, postedMs } of siteRawQuestions) {
      results.push(
        normalizeItem({
          id: `se-${site}-${q.question_id}`,
          source: 'stackexchange',
          sourceDetail: SITE_LABELS[site] ?? `${site} Stack Exchange`,
          url: q.link,
          title: q.title,
          body: q.body ?? '',
          comments: answersByQuestionId.get(q.question_id) ?? [],
          engagement: {
            votes: q.score ?? 0,
            comments: q.answer_count ?? 0,
            isAnswered: Boolean(q.is_answered),
            hasAcceptedAnswer: Boolean(q.accepted_answer_id),
          },
          postedAt: postedMs,
          collectedAt,
        }),
      );
      if (results.length >= maxItems) break;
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

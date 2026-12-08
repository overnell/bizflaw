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

export async function fetchFederalRegisterMandates({
  sinceDate,
  perPage = 20,
  term = 'compliance OR reporting OR cybersecurity OR healthcare OR privacy OR audit',
  userAgent,
  fetchImpl,
  collectedAt,
  now,
  effectiveMaxAgeDays,
}) {
  const params = new URLSearchParams();
  params.append('conditions[type][]', 'RULE');
  params.append('conditions[type][]', 'PRORULE');
  params.set('conditions[publication_date][gte]', sinceDate);
  params.set('conditions[term]', term);
  params.set('per_page', String(perPage));
  params.set('order', 'newest');

  const url = `https://www.federalregister.gov/api/v1/documents.json?${params.toString()}`;
  const res = await fetchImpl(url, {
    headers: {
      'User-Agent': userAgent,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(18000),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    console.warn(
      `[regulatory] Federal Register HTTP ${res.status} body=${sanitizeErrorBody(errBody)}`,
    );
    return [];
  }

  const payload = await res.json();
  const docs = Array.isArray(payload?.results) ? payload.results : [];
  const items = [];

  for (const doc of docs) {
    if (!doc?.document_number || !doc?.title || !doc?.html_url) continue;
    const postedAt = doc.publication_date;
    if (!isWithinPostAge(postedAt, effectiveMaxAgeDays, now)) continue;

    const agencies = Array.isArray(doc.agencies)
      ? doc.agencies.map((a) => a?.name).filter(Boolean).slice(0, 3).join(', ')
      : '';
    const deadline = doc.effective_on
      ? `Effective date: ${doc.effective_on}.`
      : doc.comments_close_on
        ? `Comment deadline: ${doc.comments_close_on}.`
        : '';

    const fullBody = [
      agencies ? `Issuing agency: ${agencies}.` : '',
      doc.type ? `Rule stage: ${doc.type}.` : '',
      deadline,
      doc.abstract || doc.title,
    ]
      .filter(Boolean)
      .join(' ');

    items.push(
      normalizeItem({
        id: `reg-fr-${doc.document_number}`,
        source: 'regulatory',
        sourceDetail: `Federal Register · ${agencies || 'Regulatory Mandate'}`,
        url: doc.html_url,
        title: doc.title,
        body: fullBody,
        comments: [agencies ? `Agency: ${agencies}` : '', deadline].filter(Boolean),
        engagement: {
          votes: doc.type === 'Rule' ? 20 : 12,
          comments: 1,
          isAnswered: false,
        },
        postedAt,
        collectedAt,
      }),
    );
  }

  return items;
}

export async function fetchCisaKevMandates({
  maxKevItems = 10,
  userAgent,
  fetchImpl,
  collectedAt,
  now,
  effectiveMaxAgeDays,
}) {
  const url =
    'https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json';
  const res = await fetchImpl(url, {
    headers: {
      'User-Agent': userAgent,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(18000),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    console.warn(
      `[regulatory] CISA KEV HTTP ${res.status} body=${sanitizeErrorBody(errBody)}`,
    );
    return [];
  }

  const payload = await res.json();
  const vulns = Array.isArray(payload?.vulnerabilities)
    ? payload.vulnerabilities
    : [];

  const recent = vulns
    .filter((v) => v?.cveID && isWithinPostAge(v.dateAdded, effectiveMaxAgeDays, now))
    .sort((a, b) => Date.parse(b.dateAdded) - Date.parse(a.dateAdded))
    .slice(0, maxKevItems);

  return recent.map((v) => {
    const title = `CISA KEV Mandate: ${v.vendorProject} ${v.product} (${v.cveID}) due ${v.dueDate}`;
    const body = [
      `${v.vulnerabilityName}.`,
      v.shortDescription,
      `Required action: ${v.requiredAction}.`,
      `Mandatory federal remediation deadline: ${v.dueDate}.`,
    ]
      .filter(Boolean)
      .join(' ');

    return normalizeItem({
      id: `reg-kev-${v.cveID}`,
      source: 'regulatory',
      sourceDetail: 'CISA KEV · Security Mandate',
      url: `https://www.cisa.gov/known-exploited-vulnerabilities-catalog?search_api_fulltext=${encodeURIComponent(v.cveID)}`,
      title,
      body,
      comments: [
        `Required action: ${v.requiredAction}`,
        `Due date: ${v.dueDate}`,
        v.knownRansomwareCampaignUse ? `Ransomware campaign use: ${v.knownRansomwareCampaignUse}` : '',
      ].filter(Boolean),
      engagement: {
        votes: v.knownRansomwareCampaignUse === 'Known' ? 30 : 18,
        comments: 1,
        isAnswered: false,
      },
      postedAt: v.dateAdded,
      collectedAt,
    });
  });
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

  const maxItems = sourceConfig.maxItems ?? 25;
  const perPage = sourceConfig.federalRegisterPerPage ?? 15;
  const maxKevItems = sourceConfig.maxKevItems ?? 10;
  const delayMs = sourceConfig.delayBetweenRequestsMs ?? 400;
  const effectiveMaxAgeDays = Math.min(
    sourceConfig.lookbackDays ?? maxPostAgeDays,
    maxPostAgeDays,
  );

  if (dryRun) {
    const raw = await fs.readFile(
      path.join(fixturesDir, 'regulatory.json'),
      'utf8',
    );
    const fixture = JSON.parse(raw);
    return (fixture.items ?? []).slice(0, maxItems).map((entry) =>
      normalizeItem({
        id: entry.id,
        source: 'regulatory',
        sourceDetail: entry.sourceDetail,
        url: entry.url,
        title: entry.title,
        body: entry.body,
        comments: Array.isArray(entry.signals) ? entry.signals : [],
        engagement: entry.engagement ?? { votes: 22, comments: 1, isAnswered: false },
        postedAt: entry.postedAt ?? collectedAt,
        collectedAt,
      }),
    );
  }

  const sinceDate = new Date(
    now.getTime() - effectiveMaxAgeDays * 24 * 60 * 60 * 1000,
  )
    .toISOString()
    .slice(0, 10);

  const collected = [];

  if (sourceConfig.federalRegister !== false) {
    try {
      const frItems = await fetchFederalRegisterMandates({
        sinceDate,
        perPage,
        term: sourceConfig.federalRegisterTerm,
        userAgent,
        fetchImpl,
        collectedAt,
        now,
        effectiveMaxAgeDays,
      });
      collected.push(...frItems);
    } catch (err) {
      console.warn(
        `[regulatory] Federal Register error: ${sanitizeErrorBody(err.message)}`,
      );
    }
  }

  if (sourceConfig.cisaKev !== false) {
    if (delayMs > 0 && collected.length > 0) {
      await sleepImpl(delayMs);
    }
    try {
      const kevItems = await fetchCisaKevMandates({
        maxKevItems,
        userAgent,
        fetchImpl,
        collectedAt,
        now,
        effectiveMaxAgeDays,
      });
      collected.push(...kevItems);
    } catch (err) {
      console.warn(
        `[regulatory] CISA KEV error: ${sanitizeErrorBody(err.message)}`,
      );
    }
  }

  return collected.slice(0, maxItems);
}

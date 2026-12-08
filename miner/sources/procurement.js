import fs from 'node:fs/promises';
import path from 'node:path';
import {
  isWithinPostAge,
  normalizeItem,
  sanitizeErrorBody,
} from '../normalize.js';

const TECH_PROCUREMENT_KEYWORDS =
  /\b(software|saas|platform|cloud|portal|api|integration|erp|crm|edi|billing|invoic\w*|reconcil\w*|compliance|audit|cyber\w*|security|workflow|automation|analytics|reporting|database|migration|identity|iam|payroll|hris|procurement|registry|case management|license|digital)\b/i;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatSamDate(date) {
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const yyyy = date.getUTCFullYear();
  return `${mm}/${dd}/${yyyy}`;
}

function isRelevantSoftwareNotice(title, description, cpvCodes = []) {
  const hasTechCpv = cpvCodes.some((code) => {
    const str = String(code ?? '');
    return str.startsWith('48') || str.startsWith('72');
  });
  const combined = `${title || ''} ${description || ''}`;
  if (hasTechCpv) {
    return combined.trim().length >= 40;
  }
  return TECH_PROCUREMENT_KEYWORDS.test(combined);
}

function extractContractsFinderUrl(release) {
  const docUrl = release?.tender?.documents?.find((d) =>
    typeof d?.url === 'string' && d.url.includes('contractsfinder.service.gov.uk'),
  )?.url;
  if (docUrl) return docUrl;

  const tenderId = String(release?.tender?.id || '').trim();
  if (/^[0-9a-f-]{12,}$/i.test(tenderId)) {
    return `https://www.contractsfinder.service.gov.uk/Notice/${encodeURIComponent(tenderId)}`;
  }

  const ocidSuffix = String(release?.ocid || '').split('-').pop() || '';
  if (ocidSuffix) {
    return `https://www.contractsfinder.service.gov.uk/Notice/${encodeURIComponent(ocidSuffix)}`;
  }

  return 'https://www.contractsfinder.service.gov.uk/Search/Results';
}

export async function fetchUkContractsFinder({
  sinceDate,
  pageSize = 25,
  userAgent,
  fetchImpl,
  collectedAt,
  now,
  effectiveMaxAgeDays,
}) {
  const url =
    `https://www.contractsfinder.service.gov.uk/Published/Notices/OCDS/Search` +
    `?publishedFrom=${encodeURIComponent(sinceDate)}&stages=tender&size=${encodeURIComponent(String(pageSize))}`;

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
      `[procurement] UK Contracts Finder HTTP ${res.status} body=${sanitizeErrorBody(errBody)}`,
    );
    return [];
  }

  const payload = await res.json();
  const releases = Array.isArray(payload?.releases) ? payload.releases : [];
  const items = [];

  for (const release of releases) {
    const tender = release?.tender;
    if (!tender?.title) continue;

    const postedAt = release.date || tender.datePublished || tender.tenderPeriod?.startDate;
    if (!isWithinPostAge(postedAt, effectiveMaxAgeDays, now)) continue;

    const cpvCodes = [
      tender.classification?.id,
      ...(Array.isArray(tender.additionalClassifications)
        ? tender.additionalClassifications.map((c) => c?.id)
        : []),
    ].filter(Boolean);

    if (!isRelevantSoftwareNotice(tender.title, tender.description, cpvCodes)) {
      continue;
    }

    const buyerName = release.buyer?.name || 'Public sector buyer';
    const valueAmount = tender.value?.amount;
    const valueCurrency = tender.value?.currency || 'GBP';
    const valueText =
      Number.isFinite(Number(valueAmount)) && Number(valueAmount) > 0
        ? `Estimated contract value: ${valueCurrency} ${Number(valueAmount).toLocaleString('en-US')}.`
        : '';
    const deadlineText = tender.tenderPeriod?.endDate
      ? `Submission deadline: ${String(tender.tenderPeriod.endDate).slice(0, 10)}.`
      : '';

    const fullBody = [
      `Buyer organization: ${buyerName}.`,
      valueText,
      deadlineText,
      tender.description || tender.title,
    ]
      .filter(Boolean)
      .join(' ');

    items.push(
      normalizeItem({
        id: `proc-ukcf-${release.ocid || release.id || tender.id}`,
        source: 'procurement',
        sourceDetail: 'UK Contracts Finder · Software RFP',
        url: extractContractsFinderUrl(release),
        title: `${tender.title}${valueAmount ? ` (${valueCurrency} ${Math.round(Number(valueAmount) / 1000)}k)` : ''}`,
        body: fullBody,
        comments: valueText ? [valueText, deadlineText].filter(Boolean) : [],
        engagement: {
          votes: Number(valueAmount) >= 50000 ? 25 : 10,
          comments: 1,
          isAnswered: false,
          hasAcceptedAnswer: false,
        },
        postedAt,
        collectedAt,
      }),
    );
  }

  return items;
}

export async function fetchSamGovOpportunities({
  apiKey,
  sinceDateObj,
  now,
  pageSize = 20,
  userAgent,
  fetchImpl,
  collectedAt,
  effectiveMaxAgeDays,
}) {
  if (!apiKey) return [];

  const params = new URLSearchParams({
    postedFrom: formatSamDate(sinceDateObj),
    postedTo: formatSamDate(now),
    ptype: 'o,p,k,r',
    ncode: '541511,541512,541519,518210,513210',
    limit: String(pageSize),
  });

  const res = await fetchImpl(
    `https://api.sam.gov/opportunities/v2/search?${params.toString()}`,
    {
      headers: {
        'User-Agent': userAgent,
        'X-Api-Key': apiKey,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(18000),
    },
  );

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    console.warn(
      `[procurement] SAM.gov HTTP ${res.status} body=${sanitizeErrorBody(errBody)}`,
    );
    return [];
  }

  const payload = await res.json();
  const opps = Array.isArray(payload?.opportunitiesData)
    ? payload.opportunitiesData
    : [];
  const items = [];

  for (const opp of opps) {
    if (!opp?.noticeId || !opp?.title) continue;
    const postedAt = opp.postedDate;
    if (!isWithinPostAge(postedAt, effectiveMaxAgeDays, now)) continue;

    const rawDesc =
      typeof opp.description === 'string' && !opp.description.startsWith('http')
        ? opp.description
        : '';

    if (!isRelevantSoftwareNotice(opp.title, rawDesc, [])) continue;

    const agency = opp.fullParentPathName || opp.department || 'US Federal Agency';
    const deadline = opp.responseDeadLine
      ? `Response deadline: ${String(opp.responseDeadLine).slice(0, 10)}.`
      : '';
    const naics = opp.naicsCode ? `NAICS: ${opp.naicsCode}.` : '';
    const noticeType = opp.type ? `Notice type: ${opp.type}.` : '';

    const fullBody = [
      `Agency: ${agency}.`,
      noticeType,
      naics,
      deadline,
      rawDesc || opp.title,
    ]
      .filter(Boolean)
      .join(' ');

    const link =
      typeof opp.uiLink === 'string' && opp.uiLink.startsWith('https://sam.gov')
        ? opp.uiLink
        : `https://sam.gov/opp/${encodeURIComponent(opp.noticeId)}/view`;

    items.push(
      normalizeItem({
        id: `proc-sam-${opp.noticeId}`,
        source: 'procurement',
        sourceDetail: 'SAM.gov · Federal RFP',
        url: link,
        title: opp.title,
        body: fullBody,
        comments: [agency, deadline].filter(Boolean),
        engagement: {
          votes: 20,
          comments: 1,
          isAnswered: false,
          hasAcceptedAnswer: false,
        },
        postedAt,
        collectedAt,
      }),
    );
  }

  return items;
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

  const maxItems = sourceConfig.maxItems ?? 30;
  const pageSize = sourceConfig.pageSize ?? 25;
  const delayMs = sourceConfig.delayBetweenRequestsMs ?? 500;
  const effectiveMaxAgeDays = Math.min(
    sourceConfig.lookbackDays ?? maxPostAgeDays,
    maxPostAgeDays,
  );

  if (dryRun) {
    const raw = await fs.readFile(
      path.join(fixturesDir, 'procurement.json'),
      'utf8',
    );
    const fixture = JSON.parse(raw);
    return (fixture.items ?? []).slice(0, maxItems).map((entry) =>
      normalizeItem({
        id: entry.id,
        source: 'procurement',
        sourceDetail: entry.sourceDetail,
        url: entry.url,
        title: entry.title,
        body: entry.body,
        comments: Array.isArray(entry.signals) ? entry.signals : [],
        engagement: entry.engagement ?? { votes: 20, comments: 1, isAnswered: false },
        postedAt: entry.postedAt ?? collectedAt,
        collectedAt,
      }),
    );
  }

  const sinceDateObj = new Date(
    now.getTime() - effectiveMaxAgeDays * 24 * 60 * 60 * 1000,
  );
  const sinceDate = sinceDateObj.toISOString().slice(0, 10);

  const collected = [];

  if (sourceConfig.ukContractsFinder !== false) {
    try {
      const ukItems = await fetchUkContractsFinder({
        sinceDate,
        pageSize,
        userAgent,
        fetchImpl,
        collectedAt,
        now,
        effectiveMaxAgeDays,
      });
      collected.push(...ukItems);
    } catch (err) {
      console.warn(
        `[procurement] UK Contracts Finder error: ${sanitizeErrorBody(err.message)}`,
      );
    }
  }

  if (env.SAM_GOV_API_KEY && sourceConfig.samGov !== false) {
    if (delayMs > 0 && collected.length > 0) {
      await sleepImpl(delayMs);
    }
    try {
      const samItems = await fetchSamGovOpportunities({
        apiKey: env.SAM_GOV_API_KEY,
        sinceDateObj,
        now,
        pageSize: Math.min(20, pageSize),
        userAgent,
        fetchImpl,
        collectedAt,
        effectiveMaxAgeDays,
      });
      collected.push(...samItems);
    } catch (err) {
      console.warn(
        `[procurement] SAM.gov error: ${sanitizeErrorBody(err.message)}`,
      );
    }
  }

  return collected.slice(0, maxItems);
}

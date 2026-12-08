const ENTITY_MAP = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&#x27;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
};

export function stripHtmlAndClean(raw) {
  if (typeof raw !== 'string') return '';
  let text = raw
    .replace(/<pre[\s\S]*?<\/pre>/gi, ' ')
    .replace(/<code[\s\S]*?<\/code>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');

  text = text.replace(/&(?:amp|lt|gt|quot|apos|nbsp|#39|#x27);/gi, (m) => {
    return ENTITY_MAP[m.toLowerCase()] ?? ' ';
  });

  text = text.replace(/&#(\d+);/g, (_, num) => {
    const code = Number(num);
    return Number.isFinite(code) && code >= 32 && code <= 126
      ? String.fromCharCode(code)
      : ' ';
  });

  return text.replace(/\s+/g, ' ').trim();
}

export function truncateExcerpt(raw, maxLength = 300) {
  const cleaned = stripHtmlAndClean(raw);
  if (!cleaned) return '';
  if (cleaned.length <= maxLength) return cleaned;

  const limit = Math.max(1, maxLength - 1);
  const slice = cleaned.slice(0, limit);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace > Math.floor(limit * 0.5) ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[,;:\-]+$/, '').trim()}…`;
}

export function normalizeItem({
  id,
  source,
  sourceDetail,
  url,
  title,
  body,
  postedAt,
  collectedAt = new Date().toISOString(),
}) {
  const cleanTitle = stripHtmlAndClean(title).slice(0, 220);
  const cleanExcerpt = truncateExcerpt(body || title, 300);

  return {
    id: String(id),
    source,
    sourceDetail: stripHtmlAndClean(sourceDetail).slice(0, 120),
    url: String(url),
    title: cleanTitle,
    excerpt: cleanExcerpt,
    postedAt: new Date(postedAt).toISOString(),
    collectedAt: new Date(collectedAt).toISOString(),
  };
}

const PAIN_SIGNAL_REGEX =
  /\b(manual|manually|every week|every month|every day|audit|compliance|soc ?2|hipaa|pci|gdpr|billing|invoice|cost|spend|overage|reconcil\w*|sync\w*|drift|broken|workaround|spreadsheet|excel|csv|export|edi|erp|netsuite|snowflake|procurement|vendor|contractor|offboard\w*|onboard\w*|sso|saml|scim|rbac|latency|timeout|outage|alert fatigue|no good tool|how do (?:you|teams|companies|orgs)|anyone else|struggling|wasting|hours a week)\b/i;

const NOISE_REGEX =
  /\b(who is hiring|looking for work|seeking employment|job posting|for hire|hiring remote|homework|leetcode|hello world|my personal blog|book recommendation|favorite ide|dark mode theme)\b/i;

export function passesCheapPreFilter(item, preFilterConfig = {}) {
  const minTextLength = preFilterConfig.minTextLength ?? 90;
  const minTitleLength = preFilterConfig.minTitleLength ?? 18;

  if (!item || !item.title || !item.url) return false;
  if (item.title.length < minTitleLength) return false;

  const combined = `${item.title} ${item.excerpt}`;
  if (combined.length < minTextLength) return false;
  if (NOISE_REGEX.test(combined)) return false;

  const hasQuestion = item.title.includes('?') || item.excerpt.includes('?');
  const hasPainSignal = PAIN_SIGNAL_REGEX.test(combined);
  return hasPainSignal || (hasQuestion && combined.length >= minTextLength + 30);
}

export function escapeXmlTagText(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function sanitizeErrorBody(bodyText, maxLength = 200) {
  let text = String(bodyText ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');

  text = text
    .replace(/\b(?:org|acct|proj|user)_[A-Za-z0-9_-]{3,}\b/gi, '[REDACTED_ID]')
    .replace(/\b(?:gsk|ghp|ghs|gho)_[A-Za-z0-9_-]{6,}\b/g, '[REDACTED_KEY]')
    .replace(/\bgithub_pat_[A-Za-z0-9_]{6,}\b/g, '[REDACTED_KEY]')
    .replace(/\bAIza[A-Za-z0-9_-]{10,}\b/g, '[REDACTED_KEY]')
    .replace(/\bBearer\s+[A-Za-z0-9._-]{8,}\b/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(
      /(["']?(?:organization|organization_id|org_id|account_id)["']?\s*[:=]\s*["']?)([A-Za-z0-9_-]{4,})(["']?)/gi,
      '$1[REDACTED_ID]$3',
    )
    .replace(/([?&]|\b)(key|api_key|token|access_token)=([^&\s"']+)/gi, '$1$2=[REDACTED]');

  return text.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

export function pruneAndDedupe(candidates, seenStore, retentionDays = 90, now = new Date()) {
  const cutoffMs = now.getTime() - retentionDays * 24 * 60 * 60 * 1000;
  const existingEntries = seenStore?.entries && typeof seenStore.entries === 'object'
    ? seenStore.entries
    : {};

  const prunedEntries = {};
  for (const [key, ts] of Object.entries(existingEntries)) {
    const parsed = Date.parse(ts);
    if (!Number.isNaN(parsed) && parsed >= cutoffMs) {
      prunedEntries[key] = ts;
    }
  }

  const fresh = [];
  const runIso = now.toISOString();

  for (const item of candidates) {
    const idKey = `id:${item.id}`;
    const urlKey = `url:${item.url}`;
    if (prunedEntries[idKey] || prunedEntries[urlKey]) {
      continue;
    }
    prunedEntries[idKey] = runIso;
    prunedEntries[urlKey] = runIso;
    fresh.push(item);
  }

  return {
    fresh,
    nextSeenStore: {
      updatedAt: runIso,
      entries: prunedEntries,
    },
  };
}

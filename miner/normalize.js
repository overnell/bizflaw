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

export function extractLlmContext(rawBody, topComments = [], maxChars = 1200) {
  const cleanedBody = stripHtmlAndClean(rawBody);
  const cleanedComments = (Array.isArray(topComments) ? topComments : [])
    .map((c) => stripHtmlAndClean(c))
    .filter(Boolean)
    .slice(0, 3);

  if (!cleanedBody && cleanedComments.length === 0) return '';

  if (cleanedComments.length === 0) {
    return truncateExcerpt(cleanedBody, maxChars);
  }

  const commentsBlock = cleanedComments
    .map((c, idx) => `Comment ${idx + 1}: ${truncateExcerpt(c, 220)}`)
    .join(' | ');
  const suffix = `\nTop replies: ${commentsBlock}`;

  if (cleanedBody.length + suffix.length <= maxChars) {
    return `${cleanedBody}${suffix}`;
  }

  const bodyBudget = Math.max(300, maxChars - Math.min(suffix.length, 520));
  const bodySlice = truncateExcerpt(cleanedBody, bodyBudget);
  const remaining = Math.max(120, maxChars - bodySlice.length - '\nTop replies: '.length);
  const commentSlice = truncateExcerpt(commentsBlock, remaining);
  return `${bodySlice}\nTop replies: ${commentSlice}`.slice(0, maxChars);
}

export function isWithinPostAge(postedAt, maxPostAgeDays = 14, now = new Date()) {
  if (!Number.isFinite(maxPostAgeDays) || maxPostAgeDays <= 0) return true;
  const postedMs =
    typeof postedAt === 'number'
      ? postedAt
      : postedAt instanceof Date
        ? postedAt.getTime()
        : Date.parse(postedAt);
  if (!Number.isFinite(postedMs)) return false;
  const ageDays = (now.getTime() - postedMs) / (1000 * 60 * 60 * 24);
  return ageDays <= maxPostAgeDays && ageDays >= -1;
}

export function stripEphemeralFields(item) {
  if (!item || typeof item !== 'object') return item;
  const clean = { ...item };
  delete clean._llmContext;
  delete clean._engagement;
  return clean;
}

function normalizeEngagement(raw) {
  if (!raw || typeof raw !== 'object') return undefined;
  const normalized = {};
  if (Number.isFinite(Number(raw.votes))) {
    normalized.votes = Math.max(0, Math.round(Number(raw.votes)));
  }
  if (Number.isFinite(Number(raw.comments))) {
    normalized.comments = Math.max(0, Math.round(Number(raw.comments)));
  }
  if (typeof raw.isAnswered === 'boolean') {
    normalized.isAnswered = raw.isAnswered;
  }
  if (typeof raw.hasAcceptedAnswer === 'boolean') {
    normalized.hasAcceptedAnswer = raw.hasAcceptedAnswer;
  }
  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

export function normalizeItem({
  id,
  source,
  sourceDetail,
  url,
  title,
  body,
  comments = [],
  engagement = null,
  postedAt,
  collectedAt = new Date().toISOString(),
}) {
  const cleanTitle = stripHtmlAndClean(title).slice(0, 220);
  const rawContent = body || title;
  const cleanExcerpt = truncateExcerpt(rawContent, 300);
  const llmContext = extractLlmContext(rawContent, comments, 1200);
  const normalizedEngagement = normalizeEngagement(engagement);

  const item = {
    id: String(id),
    source,
    sourceDetail: stripHtmlAndClean(sourceDetail).slice(0, 120),
    url: String(url),
    title: cleanTitle,
    excerpt: cleanExcerpt,
    postedAt: new Date(postedAt).toISOString(),
    collectedAt: new Date(collectedAt).toISOString(),
  };

  if (llmContext) {
    item._llmContext = llmContext;
  }
  if (normalizedEngagement) {
    item._engagement = normalizedEngagement;
  }

  return item;
}

const PAIN_SIGNAL_REGEX =
  /\b(manual|manually|every week|every month|every day|audit|compliance|soc ?2|hipaa|pci|gdpr|finra|sec|cisa|mandate|deadline|effective date|rfp|tender|procurement|contract value|billing|invoice|invoic\w*|vat|tax|cost|spend|overage|reconcil\w*|sync\w*|drift|broken|workaround|spreadsheet|excel|csv|export|edi|erp|netsuite|quickbooks|xero|shopify|hubspot|erpnext|frappe|snowflake|vendor|contractor|offboard\w*|onboard\w*|sso|saml|scim|rbac|multi-entity|multi-tenant|no good tool|how do (?:you|teams|companies|orgs)|anyone else|struggling|wasting|hours a week)\b/i;

const NOISE_REGEX =
  /\b(who is hiring|looking for work|seeking employment|job posting|for hire|hiring remote|homework|leetcode|hello world|my personal blog|hobby project|side project for fun|portfolio website|resume template|student assignment|book recommendation|favorite ide|dark mode theme|dark mode css)\b/i;

const CLI_CONFIG_TRAP_REGEX =
  /\b(sshd_config|iptables|ufw status|chmod 777|chown -R|apt-get update|systemctl restart|journalctl|\/etc\/fstab|sudoers|mx record|cname record|spf record|dkim|dns propagation|localhost:\d+|segmentation fault|syntaxerror|typeerror: cannot read|uncaught referenceerror)\b/i;

const COMMERCIAL_ANCHOR_REGEX =
  /\b(compliance|audit|soc ?2|hipaa|pci|gdpr|billing|invoice|reconcil\w*|erp|edi|rfp|tender|procurement|mandate|cisa|multi-entity|multi-tenant|quickbooks|xero|netsuite|shopify|hubspot)\b/i;

export function passesCheapPreFilter(item, preFilterConfig = {}) {
  const minTextLength = preFilterConfig.minTextLength ?? 90;
  const minTitleLength = preFilterConfig.minTitleLength ?? 18;

  if (!item || !item.title || !item.url) return false;
  if (item.title.length < minTitleLength) return false;

  const baseCombined = `${item.title} ${item.excerpt}`;
  if (baseCombined.length < minTextLength) return false;

  const richCombined = `${item.title} ${item._llmContext || item.excerpt}`;
  if (NOISE_REGEX.test(richCombined)) return false;

  if (
    CLI_CONFIG_TRAP_REGEX.test(richCombined) &&
    !COMMERCIAL_ANCHOR_REGEX.test(richCombined)
  ) {
    return false;
  }

  if (item.source === 'procurement' || item.source === 'regulatory') {
    return true;
  }

  const hasQuestion =
    item.title.includes('?') ||
    item.excerpt.includes('?') ||
    (item._llmContext ? item._llmContext.includes('?') : false);
  const hasPainSignal = PAIN_SIGNAL_REGEX.test(richCombined);
  return hasPainSignal || (hasQuestion && richCombined.length >= minTextLength + 30);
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

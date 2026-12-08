import type {
  OpportunityItem,
  OpportunitySource,
  WhitespaceVerdict,
} from '../types/opportunity';

export interface NormalizedItem extends OpportunityItem {
  primaryBuyerRole: string;
  formattedBuyerRole: string;
  formattedTopic: string;
  budgetLabel: string;
  sourceName: string;
  ageShort: string;
  isUnderserved: boolean;
  duplicateCount: number;
}

export interface DatasetStats {
  totalCount: number;
  sourceCount: number;
  sourcesListString: string;
  relativeUpdated: string;
  top6: NormalizedItem[];
}

const ACRONYM_MAP: Record<string, string> = {
  cto: 'CTO',
  ciso: 'CISO',
  cfo: 'CFO',
  cio: 'CIO',
  coo: 'COO',
  vp: 'VP',
  kev: 'KEV',
  soc: 'SOC',
  'soc 2': 'SOC 2',
  soc2: 'SOC 2',
  hipaa: 'HIPAA',
  erp: 'ERP',
  ai: 'AI',
  saas: 'SaaS',
  finops: 'FinOps',
  devops: 'DevOps',
  mlops: 'MLOps',
  aws: 'AWS',
  gcp: 'GCP',
  iam: 'IAM',
  api: 'API',
  vat: 'VAT',
  rfp: 'RFP',
  eu: 'EU',
  vies: 'VIES',
  crm: 'CRM',
  nat: 'NAT',
  eks: 'EKS',
  'fp&a': 'FP&A',
  waf: 'WAF',
  rce: 'RCE',
  xml: 'XML',
  bod: 'BOD',
  b2b: 'B2B',
  smb: 'SMB',
  ugc: 'UGC',
  seo: 'SEO',
  ssl: 'SSL',
  ux: 'UX',
  ats: 'ATS',
  hmac: 'HMAC',
  ssh: 'SSH',
  plm: 'PLM',
  bom: 'BOM',
  'pci-dss': 'PCI-DSS',
  ip: 'IP',
  dns: 'DNS',
  vpc: 'VPC',
  cli: 'CLI',
};

const MINOR_WORDS = new Set([
  'of',
  'and',
  'the',
  'in',
  'on',
  'at',
  'to',
  'for',
  'with',
  'a',
  'an',
  'by',
]);

/**
 * Formats a title or role string:
 * Capitalizes major words, keeps minor words lowercase (unless first),
 * and maps acronyms.
 */
export function formatRoleTitle(input: string): string {
  if (!input) return '';
  const trimmed = input.trim();
  if (!trimmed) return '';

  const words = trimmed.split(/\s+/);
  return words
    .map((rawWord, idx) => {
      const match = rawWord.match(/^([^a-zA-Z0-9]*)([a-zA-Z0-9&'-]+)([^a-zA-Z0-9]*)$/);
      if (!match) return rawWord;

      const prefix = match[1];
      const core = match[2];
      const suffix = match[3];
      const lower = core.toLowerCase();

      let mappedCore: string;
      if (ACRONYM_MAP[lower]) {
        mappedCore = ACRONYM_MAP[lower];
      } else if (idx > 0 && MINOR_WORDS.has(lower)) {
        mappedCore = lower;
      } else {
        mappedCore = core.charAt(0).toUpperCase() + core.slice(1).toLowerCase();
      }

      return `${prefix}${mappedCore}${suffix}`;
    })
    .join(' ');
}

/**
 * Converts strings to clean sentence case or title case depending on structure,
 * strictly preserving well-known business/tech acronyms.
 * If the string contains compound delimiters ('/' or '&'), each segment is formatted as a title.
 */
export function formatSentenceCaseWithAcronyms(input: string): string {
  if (!input) return '';
  const trimmed = input.trim();
  if (!trimmed) return '';

  // If compound separated by slashes, format each side as a role title
  if (trimmed.includes('/')) {
    return trimmed
      .split('/')
      .map((seg) => formatRoleTitle(seg.trim()))
      .join(' / ');
  }

  // If compound separated by '&', format each side as a role title
  if (trimmed.includes('&')) {
    return trimmed
      .split('&')
      .map((seg) => formatRoleTitle(seg.trim()))
      .join(' & ');
  }

  const words = trimmed.split(/\s+/);
  const formattedWords = words.map((rawWord, idx) => {
    const match = rawWord.match(/^([^a-zA-Z0-9]*)([a-zA-Z0-9&'-]+)([^a-zA-Z0-9]*)$/);
    if (!match) return rawWord;

    const prefix = match[1];
    const core = match[2];
    const suffix = match[3];
    const lower = core.toLowerCase();

    let mappedCore: string;
    if (ACRONYM_MAP[lower]) {
      mappedCore = ACRONYM_MAP[lower];
    } else if (idx === 0) {
      mappedCore = core.charAt(0).toUpperCase() + core.slice(1).toLowerCase();
    } else {
      mappedCore = core.toLowerCase();
    }

    return `${prefix}${mappedCore}${suffix}`;
  });

  return formattedWords.join(' ');
}

/**
 * Extracts primary role from compound buyer roles ("CISO / VP of Engineering" -> "CISO",
 * "Chief Information Officer / Provost" -> "Chief Information Officer").
 */
export function extractPrimaryBuyerRole(rawBuyerRole: string): string {
  if (!rawBuyerRole || !rawBuyerRole.trim()) return 'Unknown';
  // Split on '/', '&', or '|'
  const firstPart = rawBuyerRole.split(/[/,&|]/)[0].trim();
  return formatRoleTitle(firstPart);
}

/**
 * Computes human-friendly budget label:
 * targetPrice if present, else:
 * explicit -> "Budget stated"
 * implied -> "Budget implied"
 * none -> "No budget signal"
 */
export function getBudgetLabel(
  budgetSignal?: 'explicit' | 'implied' | 'none' | string,
  targetPrice?: string | null,
): string {
  if (targetPrice && targetPrice.trim()) {
    return targetPrice.trim();
  }
  switch (budgetSignal) {
    case 'explicit':
      return 'Budget stated';
    case 'implied':
      return 'Budget implied';
    case 'none':
    default:
      return 'No budget signal';
  }
}

/**
 * Canonical source label mapping per prompt requirements:
 * github "GitHub issues", hackernews "Hacker News", stackexchange "Stack Exchange",
 * regulatory "Compliance mandates", ecosystems "Paid ecosystems", procurement "RFPs and procurement".
 */
export function getSourceLabel(source: OpportunitySource | string): string {
  switch (source) {
    case 'github':
    case 'github_discussions':
      return 'GitHub issues';
    case 'hackernews':
      return 'Hacker News';
    case 'stackexchange':
      return 'Stack Exchange';
    case 'regulatory':
      return 'Compliance mandates';
    case 'ecosystems':
      return 'Paid ecosystems';
    case 'procurement':
      return 'RFPs and procurement';
    case 'devto':
      return 'Dev.to';
    case 'lobsters':
      return 'Lobste.rs';
    case 'discourse':
      return 'Discourse';
    default:
      return formatSentenceCaseWithAcronyms(String(source));
  }
}

/**
 * Compact age string ("6h", "6d", "2mo").
 */
export function getShortAge(isoDate: string, now: Date = new Date()): string {
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return '';
  const diffHours = Math.max(0, Math.floor((now.getTime() - ts) / (1000 * 60 * 60)));
  if (diffHours < 1) return '<1h';
  if (diffHours < 24) return `${diffHours}h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d`;
  const diffMonths = Math.floor(diffDays / 30);
  return `${diffMonths}mo`;
}

/**
 * Relative time phrase for hero: "Updated 1 hour ago", "Updated 6 hours ago", "Updated 2 days ago".
 */
export function getRelativeUpdatedPhrase(
  generatedAt: string,
  now: Date = new Date(),
): string {
  const ts = Date.parse(generatedAt);
  if (Number.isNaN(ts)) return 'Updated recently';
  const diffHours = Math.max(0, Math.floor((now.getTime() - ts) / (1000 * 60 * 60)));
  if (diffHours < 1) return 'Updated less than an hour ago';
  if (diffHours === 1) return 'Updated 1 hour ago';
  if (diffHours < 24) return `Updated ${diffHours} hours ago`;
  const diffDays = Math.floor(diffHours / 24);
  return diffDays === 1 ? 'Updated 1 day ago' : `Updated ${diffDays} days ago`;
}

/**
 * Normalizes and deduplicates dataset items:
 * Groups items by lowercase trimmed problemSummary. Keeps highest score, tracks duplicateCount.
 */
export function normalizeAndDedupeItems(
  items: OpportunityItem[],
  now: Date = new Date(),
): NormalizedItem[] {
  const groups = new Map<string, OpportunityItem[]>();

  for (const item of items) {
    const key = (item.analysis?.problemSummary || item.title || item.id)
      .trim()
      .toLowerCase();
    const existing = groups.get(key);
    if (existing) {
      existing.push(item);
    } else {
      groups.set(key, [item]);
    }
  }

  const result: NormalizedItem[] = [];

  for (const [, group] of groups.entries()) {
    // Sort descending by score, then by newest postedAt
    group.sort(
      (a, b) => b.score - a.score || Date.parse(b.postedAt) - Date.parse(a.postedAt),
    );
    const best = group[0];
    const isUnderserved =
      best.marketRealityCheck?.whitespaceVerdict === 'underserved';

    result.push({
      ...best,
      primaryBuyerRole: extractPrimaryBuyerRole(best.analysis?.buyerRole || ''),
      formattedBuyerRole: formatSentenceCaseWithAcronyms(best.analysis?.buyerRole || ''),
      formattedTopic: formatSentenceCaseWithAcronyms(best.analysis?.topic || 'Uncategorized'),
      budgetLabel: getBudgetLabel(
        best.analysis?.budgetSignal,
        best.analysis?.targetPrice,
      ),
      sourceName: getSourceLabel(best.source),
      ageShort: getShortAge(best.postedAt, now),
      isUnderserved,
      duplicateCount: group.length,
    });
  }

  // Default sort by score descending
  result.sort(
    (a, b) => b.score - a.score || Date.parse(b.postedAt) - Date.parse(a.postedAt),
  );

  return result;
}

/**
 * Computes live facts for the Hero from data:
 * count, number of sources, formatted source list, updated time.
 */
export function computeDatasetStats(
  items: NormalizedItem[],
  generatedAt: string,
  now: Date = new Date(),
): DatasetStats {
  const sourcesSet = new Set<string>();
  for (const item of items) {
    sourcesSet.add(item.sourceName);
  }

  const top6 = items.slice(0, 6);

  return {
    totalCount: items.length,
    sourceCount: sourcesSet.size,
    sourcesListString: Array.from(sourcesSet).slice(0, 3).join(', '),
    relativeUpdated: getRelativeUpdatedPhrase(generatedAt, now),
    top6,
  };
}

/**
 * Computes 5-bin histogram counts for pain levels 1..5
 */
export function computePainHistogram(items: NormalizedItem[]): {
  level: number;
  count: number;
  percent: number;
}[] {
  const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const item of items) {
    const p = Math.max(1, Math.min(5, Math.round(item.analysis?.painSeverity || 3)));
    counts[p] = (counts[p] || 0) + 1;
  }
  const max = Math.max(1, ...Object.values(counts));

  return [1, 2, 3, 4, 5].map((lvl) => ({
    level: lvl,
    count: counts[lvl] || 0,
    percent: Math.round(((counts[lvl] || 0) / max) * 100),
  }));
}

/**
 * Formats plain text for "Copy brief"
 */
export function buildBriefClipboardText(item: NormalizedItem): string {
  const lines = [
    `BIZFLAW PROBLEM BRIEF #${item.id}`,
    `Score: ${item.score}/100 | Topic: ${item.formattedTopic} | Primary Buyer: ${item.primaryBuyerRole}`,
    '',
    `SUMMARY:`,
    item.analysis.problemSummary,
    '',
    `COMMERCIAL CONTEXT:`,
    `- Buyer Role: ${item.formattedBuyerRole}`,
    `- Affected Role: ${formatSentenceCaseWithAcronyms(item.analysis.affectedRole || 'Unknown')}`,
    `- Org Size: ${formatSentenceCaseWithAcronyms(item.analysis.orgSizeSignal || 'Unknown')}`,
    `- Budget: ${item.budgetLabel}`,
    `- Pain Severity: ${item.analysis.painSeverity}/5`,
    `- Confidence: ${Math.round((item.analysis.confidence || 0) * 100)}%`,
    item.duplicateCount > 1 ? `- Frequency: Seen ${item.duplicateCount} times across discussions` : '',
    '',
    `EXISTING WORKAROUND:`,
    item.analysis.existingWorkaround || 'None specified',
    '',
    `PRODUCT SPEC & ANGLE:`,
    `- Product Idea: ${item.analysis.productIdea || 'Standalone automation / integration tool'}`,
    item.analysis.targetPrice ? `- Target Price: ${item.analysis.targetPrice}` : '',
    item.analysis.consultingAngle ? `- Consulting Angle: ${item.analysis.consultingAngle}` : '',
    '',
    `MARKET REALITY CHECK:`,
    item.marketRealityCheck
      ? [
          `- Verdict: ${item.marketRealityCheck.whitespaceVerdict === 'underserved' ? 'Underserved gap' : item.marketRealityCheck.whitespaceVerdict}`,
          `- Existing Competitors: ${item.marketRealityCheck.existingCompetitors}`,
          `- Pricing/Feature Gap: ${item.marketRealityCheck.pricingCliffGap}`,
        ].join('\n')
      : 'Market not checked yet',
    '',
    `SOURCE & EVIDENCE:`,
    `${item.sourceName} (${item.sourceDetail})`,
    `Posted: ${item.postedAt}`,
    `Original URL: ${item.url}`,
    `Excerpt: "${item.excerpt}"`,
  ].filter(Boolean);

  return lines.join('\n');
}

import type {
  DateRangeFilter,
  FilterState,
  LayoutMode,
  OpportunitiesDataset,
  OpportunityItem,
  OpportunitySource,
  OrgSizeSignal,
  SortOption,
  TopicSummary,
  ViewTab,
  WhitespaceFilter,
  WhitespaceVerdict,
} from '../types/opportunity';

export const DEFAULT_FILTERS: FilterState = {
  search: '',
  source: 'all',
  topic: 'all',
  orgSize: 'all',
  whitespace: 'all',
  minScore: 0,
  dateRange: 'all',
  scoredOnly: true,
  sort: 'score_desc',
};

const VALID_SOURCES = new Set<OpportunitySource>([
  'stackexchange',
  'hackernews',
  'github',
  'github_discussions',
  'lobsters',
  'devto',
  'discourse',
  'procurement',
  'regulatory',
  'ecosystems',
]);

const VALID_ORG_SIZES = new Set<OrgSizeSignal>([
  'individual',
  'team',
  'department',
  'enterprise',
  'unknown',
]);

const VALID_WHITESPACE_FILTERS = new Set<WhitespaceFilter>([
  'all',
  'checked',
  'whitespace',
  'underserved',
  'crowded',
]);

const VALID_DATE_RANGES = new Set<DateRangeFilter>(['all', '7d', '30d', '90d']);
const VALID_SORTS = new Set<SortOption>([
  'score_desc',
  'score_asc',
  'newest',
  'pain_desc',
  'confidence_desc',
]);

export function validateDataset(raw: unknown): OpportunitiesDataset {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Opportunities data must be a JSON object.');
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.generatedAt !== 'string' || Number.isNaN(Date.parse(obj.generatedAt))) {
    throw new Error('Missing or invalid "generatedAt" timestamp in data file.');
  }
  if (!Array.isArray(obj.items)) {
    throw new Error('Missing "items" array in data file.');
  }
  const items = obj.items as OpportunityItem[];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (
      !item ||
      typeof item.id !== 'string' ||
      typeof item.title !== 'string' ||
      typeof item.score !== 'number' ||
      !item.analysis ||
      typeof item.analysis.topic !== 'string'
    ) {
      throw new Error(`Malformed opportunity record at index ${i}.`);
    }
  }
  return {
    generatedAt: obj.generatedAt,
    itemCount: typeof obj.itemCount === 'number' ? obj.itemCount : items.length,
    sourcesNote: typeof obj.sourcesNote === 'string' ? obj.sourcesNote : '',
    items,
  };
}

export function isDataStale(
  generatedAt: string,
  now: Date = new Date(),
  maxAgeDays = 3,
): { stale: boolean; ageDays: number } {
  const generatedMs = Date.parse(generatedAt);
  if (Number.isNaN(generatedMs)) {
    return { stale: true, ageDays: Infinity };
  }
  const diffMs = now.getTime() - generatedMs;
  const ageDays = Math.max(0, diffMs / (1000 * 60 * 60 * 24));
  return {
    stale: ageDays > maxAgeDays,
    ageDays: Math.floor(ageDays),
  };
}

export function formatRelativeAge(isoDate: string, now: Date = new Date()): string {
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return 'Unknown';
  const diffHours = Math.floor((now.getTime() - ts) / (1000 * 60 * 60));
  if (diffHours < 1) return '<1h';
  if (diffHours < 24) return `${diffHours}h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d`;
  const diffMonths = Math.floor(diffDays / 30);
  return `${diffMonths}mo`;
}

export function formatRelativeTimeLong(
  isoDate: string,
  now: Date = new Date(),
): string {
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return 'recently';
  const diffHours = Math.max(
    0,
    Math.floor((now.getTime() - ts) / (1000 * 60 * 60)),
  );
  if (diffHours < 1) return 'less than an hour ago';
  if (diffHours === 1) return '1 hour ago';
  if (diffHours < 24) return `${diffHours} hours ago`;
  const diffDays = Math.floor(diffHours / 24);
  return diffDays === 1 ? '1 day ago' : `${diffDays} days ago`;
}

export function filterAndSortItems(
  items: OpportunityItem[],
  filters: FilterState,
  options?: { shortlistOnlyIds?: Set<string>; now?: Date },
): OpportunityItem[] {
  const now = options?.now ?? new Date();
  const query = filters.search.trim().toLowerCase();

  const maxAgeDays =
    filters.dateRange === '7d'
      ? 7
      : filters.dateRange === '30d'
        ? 30
        : filters.dateRange === '90d'
          ? 90
          : null;

  const filtered = items.filter((item) => {
    if (options?.shortlistOnlyIds && !options.shortlistOnlyIds.has(item.id)) {
      return false;
    }
    if (filters.scoredOnly && item.status !== 'scored') {
      return false;
    }
    if (filters.source !== 'all' && item.source !== filters.source) {
      return false;
    }
    if (filters.topic !== 'all' && item.analysis.topic !== filters.topic) {
      return false;
    }
    if (filters.orgSize !== 'all' && item.analysis.orgSizeSignal !== filters.orgSize) {
      return false;
    }
    if (filters.whitespace === 'checked' && !item.marketRealityCheck) {
      return false;
    }
    if (
      filters.whitespace !== 'all' &&
      filters.whitespace !== 'checked' &&
      item.marketRealityCheck?.whitespaceVerdict !== filters.whitespace
    ) {
      return false;
    }
    if (item.score < filters.minScore) {
      return false;
    }
    if (maxAgeDays !== null) {
      const postedMs = Date.parse(item.postedAt);
      if (Number.isNaN(postedMs)) return false;
      const ageDays = (now.getTime() - postedMs) / (1000 * 60 * 60 * 24);
      if (ageDays > maxAgeDays) return false;
    }
    if (query) {
      const haystack = [
        item.title,
        item.excerpt,
        item.sourceDetail,
        item.analysis.problemSummary,
        item.analysis.buyerRole,
        item.analysis.affectedRole,
        item.analysis.topic,
        item.analysis.existingWorkaround,
        item.analysis.consultingAngle,
        item.analysis.productIdea ?? '',
        item.analysis.targetPrice ?? '',
        item.marketRealityCheck?.existingCompetitors ?? '',
        item.marketRealityCheck?.pricingCliffGap ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (filters.sort) {
      case 'score_asc':
        return a.score - b.score || Date.parse(b.postedAt) - Date.parse(a.postedAt);
      case 'newest':
        return Date.parse(b.postedAt) - Date.parse(a.postedAt) || b.score - a.score;
      case 'pain_desc':
        return b.analysis.painSeverity - a.analysis.painSeverity || b.score - a.score;
      case 'confidence_desc':
        return b.analysis.confidence - a.analysis.confidence || b.score - a.score;
      case 'score_desc':
      default:
        return b.score - a.score || Date.parse(b.postedAt) - Date.parse(a.postedAt);
    }
  });

  return sorted;
}

export function groupItemsByTopic(items: OpportunityItem[]): TopicSummary[] {
  const byTopic = new Map<string, OpportunityItem[]>();
  for (const item of items) {
    const topic = item.analysis.topic || 'Uncategorized';
    const list = byTopic.get(topic);
    if (list) {
      list.push(item);
    } else {
      byTopic.set(topic, [item]);
    }
  }

  const summaries: TopicSummary[] = [];
  for (const [topic, group] of byTopic.entries()) {
    const sorted = [...group].sort((a, b) => b.score - a.score);
    const totalScore = group.reduce((acc, item) => acc + item.score, 0);
    const totalPain = group.reduce((acc, item) => acc + item.analysis.painSeverity, 0);
    const scoredCount = group.filter((item) => item.status === 'scored').length;
    const explicitBudgetCount = group.filter(
      (item) => item.analysis.budgetSignal === 'explicit',
    ).length;

    summaries.push({
      topic,
      itemCount: group.length,
      avgScore: Math.round((totalScore / group.length) * 10) / 10,
      maxScore: sorted[0].score,
      scoredCount,
      explicitBudgetCount,
      avgPain: Math.round((totalPain / group.length) * 10) / 10,
      topItem: sorted[0],
    });
  }

  summaries.sort((a, b) => b.avgScore - a.avgScore || b.itemCount - a.itemCount);
  return summaries;
}

export function getUniqueTopics(items: OpportunityItem[]): string[] {
  const set = new Set<string>();
  for (const item of items) {
    if (item.analysis.topic) set.add(item.analysis.topic);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export interface UrlState {
  filters: FilterState;
  view: ViewTab;
  layout: LayoutMode;
}

export function parseStateFromSearch(search: string): UrlState {
  const params = new URLSearchParams(search);
  const rawSource = params.get('source') ?? 'all';
  const rawOrg = params.get('org') ?? 'all';
  const rawWs = params.get('ws') ?? 'all';
  const rawDate = params.get('range') ?? 'all';
  const rawSort = params.get('sort') ?? 'score_desc';
  const rawMin = Number(params.get('min') ?? '0');
  const rawView = params.get('view');
  const rawLayout = params.get('layout');

  const source: FilterState['source'] = VALID_SOURCES.has(rawSource as OpportunitySource)
    ? (rawSource as OpportunitySource)
    : 'all';
  const orgSize: FilterState['orgSize'] = VALID_ORG_SIZES.has(rawOrg as OrgSizeSignal)
    ? (rawOrg as OrgSizeSignal)
    : 'all';
  const whitespace: WhitespaceFilter = VALID_WHITESPACE_FILTERS.has(
    rawWs as WhitespaceFilter,
  )
    ? (rawWs as WhitespaceFilter)
    : 'all';
  const dateRange: DateRangeFilter = VALID_DATE_RANGES.has(rawDate as DateRangeFilter)
    ? (rawDate as DateRangeFilter)
    : 'all';
  const sort: SortOption = VALID_SORTS.has(rawSort as SortOption)
    ? (rawSort as SortOption)
    : 'score_desc';

  const minScore =
    Number.isFinite(rawMin) && rawMin >= 0 && rawMin <= 100 ? Math.round(rawMin) : 0;

  const view: ViewTab =
    rawView === 'topics' || rawView === 'shortlist' ? rawView : 'board';
  const layout: LayoutMode = rawLayout === 'cards' ? 'cards' : 'table';

  return {
    filters: {
      search: params.get('q') ?? '',
      source,
      topic: params.get('topic') ?? 'all',
      orgSize,
      whitespace,
      minScore,
      dateRange,
      scoredOnly: params.get('scored') !== '0',
      sort,
    },
    view,
    layout,
  };
}

export function serializeStateToSearch(state: UrlState): string {
  const params = new URLSearchParams();
  const { filters, view, layout } = state;

  if (filters.search.trim()) params.set('q', filters.search.trim());
  if (filters.source !== 'all') params.set('source', filters.source);
  if (filters.topic !== 'all') params.set('topic', filters.topic);
  if (filters.orgSize !== 'all') params.set('org', filters.orgSize);
  if (filters.whitespace !== 'all') params.set('ws', filters.whitespace);
  if (filters.minScore > 0) params.set('min', String(filters.minScore));
  if (filters.dateRange !== 'all') params.set('range', filters.dateRange);
  if (!filters.scoredOnly) params.set('scored', '0');
  if (filters.sort !== 'score_desc') params.set('sort', filters.sort);
  if (view !== 'board') params.set('view', view);
  if (layout !== 'table') params.set('layout', layout);

  const str = params.toString();
  return str ? `?${str}` : '';
}

function lerpChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

function lerpRgb(
  from: [number, number, number],
  to: [number, number, number],
  t: number,
): string {
  const clamped = Math.max(0, Math.min(1, t));
  return `rgb(${lerpChannel(from[0], to[0], clamped)}, ${lerpChannel(
    from[1],
    to[1],
    clamped,
  )}, ${lerpChannel(from[2], to[2], clamped)})`;
}

export function interpolateScoreColor(
  score: number,
  theme: 'dark' | 'light' = 'dark',
): string {
  const darkStops: [[number, number, number], [number, number, number], [number, number, number]] = [
    [91, 143, 168],  // #5B8FA8
    [232, 163, 61],  // #E8A33D
    [226, 85, 45],   // #E2552D
  ];
  const lightStops: [[number, number, number], [number, number, number], [number, number, number]] = [
    [53, 104, 128],  // #356880
    [166, 104, 16],  // #A66810
    [196, 62, 26],   // #C43E1A
  ];
  const [low, mid, high] = theme === 'dark' ? darkStops : lightStops;
  const clamped = Math.max(0, Math.min(100, score));
  if (clamped <= 55) return lerpRgb(low, low, 0);
  if (clamped <= 78) {
    return lerpRgb(low, mid, (clamped - 55) / 23);
  }
  return lerpRgb(mid, high, (clamped - 78) / 17);
}

export function buildHeroSummarySentence(
  items: OpportunityItem[],
  generatedAt: string,
  now: Date = new Date(),
): string {
  const scoredCount = items.filter((item) => item.status === 'scored').length;
  const count = scoredCount > 0 ? scoredCount : items.length;

  const counts = new Map<OpportunitySource, number>();
  for (const item of items) {
    counts.set(item.source, (counts.get(item.source) ?? 0) + 1);
  }
  const topSources = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([src]) => formatSourceLabel(src));

  let sourceList = 'public forums';
  if (topSources.length === 1) {
    sourceList = topSources[0];
  } else if (topSources.length === 2) {
    sourceList = `${topSources[0]} and ${topSources[1]}`;
  } else if (topSources.length >= 3) {
    sourceList = `${topSources[0]}, ${topSources[1]} and ${topSources[2]}`;
  }

  const ts = Date.parse(generatedAt);
  let updatedPhrase = 'Updated recently';
  if (!Number.isNaN(ts)) {
    const diffHours = Math.max(0, Math.floor((now.getTime() - ts) / (1000 * 60 * 60)));
    if (diffHours < 1) {
      updatedPhrase = 'Updated less than an hour ago';
    } else if (diffHours === 1) {
      updatedPhrase = 'Updated 1 hour ago';
    } else if (diffHours < 24) {
      updatedPhrase = `Updated ${diffHours} hours ago`;
    } else {
      const diffDays = Math.floor(diffHours / 24);
      updatedPhrase =
        diffDays === 1 ? 'Updated 1 day ago' : `Updated ${diffDays} days ago`;
    }
  }

  return `${count} ${count === 1 ? 'problem' : 'problems'} from ${sourceList}. ${updatedPhrase}.`;
}

export function formatSourceLabel(source: OpportunitySource): string {
  switch (source) {
    case 'hackernews':
      return 'Hacker News';
    case 'stackexchange':
      return 'Stack Exchange';
    case 'github':
      return 'GitHub Issues';
    case 'github_discussions':
      return 'GitHub Discussions';
    case 'lobsters':
      return 'Lobste.rs';
    case 'devto':
      return 'Dev.to';
    case 'discourse':
      return 'Discourse';
    case 'procurement':
      return 'RFP & Procurement';
    case 'regulatory':
      return 'Compliance & Mandates';
    case 'ecosystems':
      return 'Paid Ecosystems';
    default:
      return String(source);
  }
}

export function formatWhitespaceLabel(verdict: WhitespaceVerdict): string {
  switch (verdict) {
    case 'whitespace':
      return 'Whitespace';
    case 'underserved':
      return 'Underserved Gap';
    case 'crowded':
      return 'Crowded Market';
    default:
      return String(verdict);
  }
}

export function buildBriefSeed(item: OpportunityItem): string {
  const lines = [
    `PROBLEM (${item.score}/100 · ${item.analysis.topic}):`,
    item.analysis.problemSummary,
    '',
    `BUYER & ORG SIGNAL:`,
    `Buyer: ${item.analysis.buyerRole} | Affected: ${item.analysis.affectedRole} | Org size: ${item.analysis.orgSizeSignal} | Budget: ${item.analysis.budgetSignal} | Pain: ${item.analysis.painSeverity}/5`,
    '',
    `EXISTING WORKAROUND:`,
    item.analysis.existingWorkaround,
    '',
    `CONSULTING ANGLE:`,
    item.analysis.consultingAngle,
  ];

  if (item.analysis.productIdea || item.analysis.targetPrice) {
    lines.push(
      '',
      `PRODUCT SPEC:`,
      `${item.analysis.productIdea ?? 'Standalone integration'}${
        item.analysis.targetPrice ? ` (${item.analysis.targetPrice})` : ''
      }`,
    );
  }

  if (item.marketRealityCheck) {
    lines.push(
      '',
      `MARKET REALITY CHECK (${formatWhitespaceLabel(item.marketRealityCheck.whitespaceVerdict)}):`,
      `Competitors: ${item.marketRealityCheck.existingCompetitors}`,
      `Pricing/Feature Gap: ${item.marketRealityCheck.pricingCliffGap}`,
    );
  }

  lines.push(
    '',
    `EVIDENCE (${formatSourceLabel(item.source)} — ${item.sourceDetail}):`,
    item.url,
  );

  return lines.join('\n');
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportToCsv(items: OpportunityItem[]): string {
  const headers = [
    'id',
    'score',
    'status',
    'topic',
    'title',
    'problemSummary',
    'buyerRole',
    'affectedRole',
    'orgSizeSignal',
    'painSeverity',
    'budgetSignal',
    'confidence',
    'source',
    'sourceDetail',
    'postedAt',
    'url',
    'existingWorkaround',
    'consultingAngle',
    'productIdea',
    'targetPrice',
    'whitespaceVerdict',
    'existingCompetitors',
    'pricingCliffGap',
  ];

  const rows = items.map((item) =>
    [
      item.id,
      item.score,
      item.status,
      item.analysis.topic,
      item.title,
      item.analysis.problemSummary,
      item.analysis.buyerRole,
      item.analysis.affectedRole,
      item.analysis.orgSizeSignal,
      item.analysis.painSeverity,
      item.analysis.budgetSignal,
      item.analysis.confidence,
      item.source,
      item.sourceDetail,
      item.postedAt,
      item.url,
      item.analysis.existingWorkaround,
      item.analysis.consultingAngle,
      item.analysis.productIdea ?? '',
      item.analysis.targetPrice ?? '',
      item.marketRealityCheck?.whitespaceVerdict ?? '',
      item.marketRealityCheck?.existingCompetitors ?? '',
      item.marketRealityCheck?.pricingCliffGap ?? '',
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  return [headers.join(','), ...rows].join('\n');
}

export function exportToJson(items: OpportunityItem[]): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      count: items.length,
      items,
    },
    null,
    2,
  );
}

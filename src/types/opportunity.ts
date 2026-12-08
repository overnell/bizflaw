export type OpportunitySource =
  | 'stackexchange'
  | 'hackernews'
  | 'github'
  | 'github_discussions'
  | 'lobsters'
  | 'devto'
  | 'discourse';

export type OpportunityStatus = 'scored' | 'unscored';

export type OrgSizeSignal =
  | 'individual'
  | 'team'
  | 'department'
  | 'enterprise'
  | 'unknown';

export type BudgetSignal = 'none' | 'implied' | 'explicit';

export interface OpportunityAnalysis {
  problemSummary: string;
  affectedRole: string;
  buyerRole: string;
  orgSizeSignal: OrgSizeSignal;
  painSeverity: 1 | 2 | 3 | 4 | 5;
  budgetSignal: BudgetSignal;
  existingWorkaround: string;
  topic: string;
  consultingAngle: string;
  confidence: number;
}

export interface OpportunityItem {
  id: string;
  source: OpportunitySource;
  sourceDetail: string;
  url: string;
  title: string;
  excerpt: string;
  postedAt: string;
  collectedAt: string;
  status: OpportunityStatus;
  scoredBy?: string;
  scoringAttempts?: number;
  analysis: OpportunityAnalysis;
  score: number;
}

export interface OpportunitiesDataset {
  generatedAt: string;
  itemCount: number;
  sourcesNote: string;
  items: OpportunityItem[];
}

export type ViewTab = 'board' | 'topics' | 'shortlist';
export type LayoutMode = 'cards' | 'table';
export type DateRangeFilter = 'all' | '7d' | '30d' | '90d';
export type SortOption =
  | 'score_desc'
  | 'score_asc'
  | 'newest'
  | 'pain_desc'
  | 'confidence_desc';

export interface FilterState {
  search: string;
  source: 'all' | OpportunitySource;
  topic: string;
  orgSize: 'all' | OrgSizeSignal;
  minScore: number;
  dateRange: DateRangeFilter;
  scoredOnly: boolean;
  sort: SortOption;
}

export interface TopicSummary {
  topic: string;
  itemCount: number;
  avgScore: number;
  maxScore: number;
  scoredCount: number;
  explicitBudgetCount: number;
  avgPain: number;
  topItem: OpportunityItem;
}

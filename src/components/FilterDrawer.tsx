import { useEffect, useRef } from 'react';
import type {
  DateRangeFilter,
  FilterState,
  OpportunitySource,
  OrgSizeSignal,
  SortOption,
  WhitespaceFilter,
} from '../types/opportunity';
import { DEFAULT_FILTERS } from '../utils/radarLogic';

interface FilterDrawerProps {
  open: boolean;
  filters: FilterState;
  topics: string[];
  onChange: (next: FilterState) => void;
  onReset: () => void;
  onClose: () => void;
}

const SOURCE_OPTIONS: { value: 'all' | OpportunitySource; label: string }[] = [
  { value: 'all', label: 'All sources' },
  { value: 'procurement', label: 'RFP & Procurement' },
  { value: 'regulatory', label: 'Compliance & Mandates' },
  { value: 'ecosystems', label: 'Paid Ecosystems' },
  { value: 'hackernews', label: 'Hacker News' },
  { value: 'stackexchange', label: 'Stack Exchange' },
  { value: 'github', label: 'GitHub Issues' },
  { value: 'github_discussions', label: 'GitHub Discussions' },
  { value: 'lobsters', label: 'Lobste.rs' },
  { value: 'devto', label: 'Dev.to' },
  { value: 'discourse', label: 'Discourse' },
];

const ORG_SIZE_OPTIONS: { value: 'all' | OrgSizeSignal; label: string }[] = [
  { value: 'all', label: 'All organization sizes' },
  { value: 'enterprise', label: 'Enterprise' },
  { value: 'department', label: 'Department' },
  { value: 'team', label: 'Team' },
  { value: 'individual', label: 'Individual' },
  { value: 'unknown', label: 'Unknown' },
];

const WHITESPACE_OPTIONS: { value: WhitespaceFilter; label: string }[] = [
  { value: 'all', label: 'All market checks' },
  { value: 'checked', label: 'Reality-checked only' },
  { value: 'whitespace', label: 'Whitespace' },
  { value: 'underserved', label: 'Underserved gap' },
  { value: 'crowded', label: 'Crowded market' },
];

const DATE_RANGE_OPTIONS: { value: DateRangeFilter; label: string }[] = [
  { value: 'all', label: 'All time' },
  { value: '7d', label: 'Past 7 days' },
  { value: '30d', label: 'Past 30 days' },
  { value: '90d', label: 'Past 90 days' },
];

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: 'score_desc', label: 'Score (high to low)' },
  { value: 'score_asc', label: 'Score (low to high)' },
  { value: 'newest', label: 'Newest posted' },
  { value: 'pain_desc', label: 'Pain severity (high to low)' },
  { value: 'confidence_desc', label: 'Confidence (high to low)' },
];

export function hasActiveFilters(filters: FilterState): boolean {
  return (
    filters.search !== DEFAULT_FILTERS.search ||
    filters.source !== DEFAULT_FILTERS.source ||
    filters.topic !== DEFAULT_FILTERS.topic ||
    filters.orgSize !== DEFAULT_FILTERS.orgSize ||
    filters.whitespace !== DEFAULT_FILTERS.whitespace ||
    filters.minScore !== DEFAULT_FILTERS.minScore ||
    filters.dateRange !== DEFAULT_FILTERS.dateRange ||
    filters.scoredOnly !== DEFAULT_FILTERS.scoredOnly ||
    filters.sort !== DEFAULT_FILTERS.sort
  );
}

export function countActiveFilters(filters: FilterState): number {
  return [
    filters.search.trim() !== '',
    filters.source !== 'all',
    filters.topic !== 'all',
    filters.orgSize !== 'all',
    filters.whitespace !== 'all',
    filters.minScore > 0,
    filters.dateRange !== 'all',
    filters.scoredOnly !== DEFAULT_FILTERS.scoredOnly,
    filters.sort !== DEFAULT_FILTERS.sort,
  ].filter(Boolean).length;
}

const FIELD_CLASS =
  'h-10 w-full border border-[#0E1438]/20 bg-[#FFFFFF] px-3 text-sm text-[#0E1438] placeholder:text-[#0E1438]/50 focus:border-[#1F3BFF] focus:outline-2 focus:outline-offset-0 focus:outline-[#1F3BFF]';

export function FilterDrawer({
  open,
  filters,
  topics,
  onChange,
  onReset,
  onClose,
}: FilterDrawerProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    closeBtnRef.current?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const isDirty = hasActiveFilters(filters);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-[#0E1438]/30 backdrop-blur-xs"
        aria-hidden="true"
        onClick={onClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Filter and sort problems"
        className="drawer-enter relative z-10 flex h-full w-full max-w-md flex-col border-l border-[#0E1438]/15 bg-[#FFFFFF]"
      >
        <div className="flex items-center justify-between border-b border-[#0E1438]/10 bg-[#F5F6FA] px-6 py-5">
          <h2 className="text-base font-bold text-[#0E1438]">
            Filters & sorting
          </h2>
          <div className="flex items-center gap-4">
            {isDirty && (
              <button
                type="button"
                onClick={onReset}
                className="text-xs font-semibold text-[#1F3BFF] hover:underline cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F3BFF]"
              >
                Reset
              </button>
            )}
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              className="h-8 border border-[#0E1438]/20 px-3 text-xs font-semibold text-[#0E1438] hover:border-[#0E1438] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F3BFF]"
            >
              Close
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-6">
          <div>
            <label
              htmlFor="radar-search"
              className="mb-1.5 block text-xs font-medium text-[#6B6B6B]"
            >
              Search discussions
            </label>
            <div className="flex gap-2">
              <input
                id="radar-search"
                type="search"
                value={filters.search}
                onChange={(e) => onChange({ ...filters, search: e.target.value })}
                placeholder="Role, tool, symptom..."
                className={FIELD_CLASS}
              />
              {filters.search && (
                <button
                  type="button"
                  onClick={() => onChange({ ...filters, search: '' })}
                  className="h-10 shrink-0 border border-[#E4E4E4] px-3 text-xs text-[#6B6B6B] hover:border-[#000000] hover:text-[#000000] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F3BFF]"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="radar-sort"
              className="mb-1.5 block text-xs font-medium text-[#6B6B6B]"
            >
              Sort by
            </label>
            <select
              id="radar-sort"
              value={filters.sort}
              onChange={(e) =>
                onChange({ ...filters, sort: e.target.value as SortOption })
              }
              className={FIELD_CLASS}
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="radar-source"
              className="mb-1.5 block text-xs font-medium text-[#6B6B6B]"
            >
              Source
            </label>
            <select
              id="radar-source"
              value={filters.source}
              onChange={(e) =>
                onChange({
                  ...filters,
                  source: e.target.value as FilterState['source'],
                })
              }
              className={FIELD_CLASS}
            >
              {SOURCE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="radar-topic"
              className="mb-1.5 block text-xs font-medium text-[#6B6B6B]"
            >
              Topic
            </label>
            <select
              id="radar-topic"
              value={filters.topic}
              onChange={(e) => onChange({ ...filters, topic: e.target.value })}
              className={FIELD_CLASS}
            >
              <option value="all">All topics</option>
              {topics.map((topic) => (
                <option key={topic} value={topic}>
                  {topic}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="radar-org-size"
              className="mb-1.5 block text-xs font-medium text-[#6B6B6B]"
            >
              Organization size
            </label>
            <select
              id="radar-org-size"
              value={filters.orgSize}
              onChange={(e) =>
                onChange({
                  ...filters,
                  orgSize: e.target.value as FilterState['orgSize'],
                })
              }
              className={FIELD_CLASS}
            >
              {ORG_SIZE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="radar-whitespace"
              className="mb-1.5 block text-xs font-medium text-[#6B6B6B]"
            >
              Market reality check
            </label>
            <select
              id="radar-whitespace"
              value={filters.whitespace}
              onChange={(e) =>
                onChange({
                  ...filters,
                  whitespace: e.target.value as WhitespaceFilter,
                })
              }
              className={FIELD_CLASS}
            >
              {WHITESPACE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="radar-min-score"
                className="text-xs font-medium text-[#6B6B6B]"
              >
                Minimum score
              </label>
              <span className="text-xs font-semibold tabular-nums text-[#000000]">
                {filters.minScore}
              </span>
            </div>
            <input
              id="radar-min-score"
              type="range"
              min={0}
              max={95}
              step={5}
              value={filters.minScore}
              onChange={(e) =>
                onChange({ ...filters, minScore: Number(e.target.value) })
              }
              className="h-2 w-full cursor-pointer accent-[#1F3BFF]"
            />
            <div className="mt-1 flex justify-between text-xs tabular-nums text-[#6B6B6B]">
              <span>0</span>
              <span>50</span>
              <span>95</span>
            </div>
          </div>

          <div>
            <label
              htmlFor="radar-date-range"
              className="mb-1.5 block text-xs font-medium text-[#6B6B6B]"
            >
              Posted date range
            </label>
            <select
              id="radar-date-range"
              value={filters.dateRange}
              onChange={(e) =>
                onChange({
                  ...filters,
                  dateRange: e.target.value as DateRangeFilter,
                })
              }
              className={FIELD_CLASS}
            >
              {DATE_RANGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="border-t border-[#E4E4E4] pt-4">
            <label className="flex min-h-[40px] cursor-pointer items-center gap-2.5 text-sm text-[#000000]">
              <input
                type="checkbox"
                checked={filters.scoredOnly}
                onChange={(e) =>
                  onChange({ ...filters, scoredOnly: e.target.checked })
                }
                className="h-4 w-4 accent-[#1F3BFF]"
              />
              <span>Scored opportunities only</span>
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import type {
  DateRangeFilter,
  FilterState,
  OpportunitySource,
  OrgSizeSignal,
  SortOption,
  WhitespaceFilter,
} from '../types/opportunity';
import { DEFAULT_FILTERS } from '../utils/radarLogic';

interface FilterSidebarProps {
  filters: FilterState;
  topics: string[];
  onChange: (next: FilterState) => void;
  onReset: () => void;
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

export function FilterSidebar({
  filters,
  topics,
  onChange,
  onReset,
}: FilterSidebarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const activeCount = [
    filters.search.trim() !== '',
    filters.source !== 'all',
    filters.topic !== 'all',
    filters.orgSize !== 'all',
    filters.whitespace !== 'all',
    filters.minScore > 0,
    filters.dateRange !== 'all',
    filters.scoredOnly !== DEFAULT_FILTERS.scoredOnly,
  ].filter(Boolean).length;

  const isDirty = hasActiveFilters(filters);

  const controls = (
    <div className="space-y-5">
      <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
          Filters & Sorting
        </h2>
        {isDirty && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </button>
        )}
      </div>

      <div>
        <label
          htmlFor="radar-search"
          className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
        >
          Search discussions
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="radar-search"
            type="search"
            value={filters.search}
            onChange={(e) => onChange({ ...filters, search: e.target.value })}
            placeholder="Role, tool, symptom..."
            className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          {filters.search && (
            <button
              type="button"
              onClick={() => onChange({ ...filters, search: '' })}
              aria-label="Clear search text"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div>
        <label
          htmlFor="radar-sort"
          className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
        >
          Sort by
        </label>
        <select
          id="radar-sort"
          value={filters.sort}
          onChange={(e) =>
            onChange({ ...filters, sort: e.target.value as SortOption })
          }
          className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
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
          className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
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
          className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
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
          className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
        >
          Topic
        </label>
        <select
          id="radar-topic"
          value={filters.topic}
          onChange={(e) => onChange({ ...filters, topic: e.target.value })}
          className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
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
          className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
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
          className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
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
          className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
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
          className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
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
            className="text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Minimum score
          </label>
          <span className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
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
          className="h-2 w-full cursor-pointer accent-blue-700 dark:accent-blue-400"
        />
        <div className="mt-1 flex justify-between font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
          <span>0</span>
          <span>50</span>
          <span>95</span>
        </div>
      </div>

      <div>
        <label
          htmlFor="radar-date-range"
          className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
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
          className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        >
          {DATE_RANGE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <div className="pt-1">
        <label className="flex min-h-[40px] cursor-pointer items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={filters.scoredOnly}
            onChange={(e) =>
              onChange({ ...filters, scoredOnly: e.target.checked })
            }
            className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 dark:border-slate-600 dark:bg-slate-950"
          />
          <span>Scored opportunities only</span>
        </label>
      </div>
    </div>
  );

  return (
    <aside aria-label="Opportunity filters" className="w-full lg:w-[270px] shrink-0">
      <div className="mb-4 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          className="flex h-11 w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <span>
              Filters & Sort{activeCount > 0 ? ` (${activeCount} active)` : ''}
            </span>
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {mobileOpen ? 'Hide' : 'Show'}
          </span>
        </button>
      </div>

      <div
        className={`${
          mobileOpen ? 'block mb-6' : 'hidden'
        } rounded-lg border border-slate-200 bg-white p-5 lg:block dark:border-slate-800 dark:bg-slate-900`}
      >
        {controls}
      </div>
    </aside>
  );
}

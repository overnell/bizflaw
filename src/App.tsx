import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  FilterState,
  LayoutMode,
  OpportunitiesDataset,
  ViewTab,
} from './types/opportunity';
import {
  DEFAULT_FILTERS,
  groupItemsByTopic,
  isDataStale,
  parseStateFromSearch,
  serializeStateToSearch,
  validateDataset,
} from './utils/radarLogic';
import { loadShortlistIds, saveShortlistIds } from './utils/storage';
import {
  normalizeAndDedupeItems,
  computeDatasetStats,
  computePainHistogram,
  NormalizedItem,
} from './lib/normalize';
import sampleJson from './dev/sample.json';

import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { CrackDivider } from './components/CrackDivider';
import { FilterBar } from './components/FilterBar';
import { PainHistogram } from './components/PainHistogram';
import { IndexTable } from './components/IndexTable';
import { TopicView } from './components/TopicView';
import { ShortlistView } from './components/ShortlistView';
import { DetailDrawer } from './components/DetailDrawer';
import { FilterDrawer, countActiveFilters, hasActiveFilters } from './components/FilterDrawer';
import { Footer } from './components/Footer';
import { LoadingState, ErrorState, StaleBanner } from './components/BannerStates';

export default function App() {
  const initialUrlState = useMemo(() => parseStateFromSearch(window.location.search), []);

  const [filters, setFilters] = useState<FilterState>(initialUrlState.filters);
  const [view, setView] = useState<ViewTab>(initialUrlState.view);
  const [layout, setLayout] = useState<LayoutMode>(initialUrlState.layout);
  const [filtersOpen, setFiltersOpen] = useState<boolean>(false);

  const [rawDataset, setRawDataset] = useState<OpportunitiesDataset | null>(null);
  const [isSampleData, setIsSampleData] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [shortlistIds, setShortlistIds] = useState<Set<string>>(() => loadShortlistIds());
  const [selectedItem, setSelectedItem] = useState<NormalizedItem | null>(null);
  const [triggerEl, setTriggerEl] = useState<HTMLElement | null>(null);

  // Additional in-bar filters
  const [selectedBuyerRole, setSelectedBuyerRole] = useState<string>('all');
  const [budgetFilter, setBudgetFilter] = useState<'all' | 'explicit' | 'implied' | 'none'>('all');
  const [selectedPain, setSelectedPain] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState<'score' | 'newest' | 'pain'>('score');

  const [overBlueHeader, setOverBlueHeader] = useState<boolean>(initialUrlState.view === 'board');

  // Enforce light theme
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.remove('dark');
    }
  }, []);

  // Fetch opportunities with fallback to sample.json
  const fetchOpportunities = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const base = import.meta.env.BASE_URL || '/';
      const dataUrl = `${base.endsWith('/') ? base : `${base}/`}data/opportunities.json`;
      const response = await fetch(dataUrl);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const json: unknown = await response.json();
      const validated = validateDataset(json);
      setRawDataset(validated);
      setIsSampleData(false);
    } catch {
      // Fallback to embedded sample.json
      try {
        const validated = validateDataset(sampleJson);
        setRawDataset(validated);
        setIsSampleData(true);
      } catch (validationErr) {
        setError('Failed to load dataset.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOpportunities();
  }, [fetchOpportunities]);

  // Sync URL search params
  useEffect(() => {
    const query = serializeStateToSearch({ filters, view, layout });
    const nextUrl = `${window.location.pathname}${query}${window.location.hash}`;
    window.history.replaceState(null, '', nextUrl);
  }, [filters, view, layout]);

  useEffect(() => {
    function handlePopState() {
      const parsed = parseStateFromSearch(window.location.search);
      setFilters(parsed.filters);
      setView(parsed.view);
      setLayout(parsed.layout);
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Normalized items and stats
  const allNormalized = useMemo(() => {
    if (!rawDataset?.items) return [];
    return normalizeAndDedupeItems(rawDataset.items);
  }, [rawDataset]);

  const datasetStats = useMemo(() => {
    if (!allNormalized.length || !rawDataset) {
      return {
        totalCount: 0,
        sourceCount: 0,
        sourcesListString: '',
        relativeUpdated: '',
        top6: [],
      };
    }
    return computeDatasetStats(allNormalized, rawDataset.generatedAt);
  }, [allNormalized, rawDataset]);

  // Header polarity over hero section
  useEffect(() => {
    if (view !== 'board') {
      setOverBlueHeader(false);
      return;
    }

    const checkPolarity = () => {
      const heroEl = document.getElementById('hero');
      if (!heroEl) {
        setOverBlueHeader(false);
        return;
      }
      const rect = heroEl.getBoundingClientRect();
      setOverBlueHeader(rect.bottom > 56);
    };

    checkPolarity();
    window.addEventListener('scroll', checkPolarity, { passive: true });
    window.addEventListener('resize', checkPolarity, { passive: true });
    return () => {
      window.removeEventListener('scroll', checkPolarity);
      window.removeEventListener('resize', checkPolarity);
    };
  }, [view, allNormalized.length]);

  // Save/remove from shortlist
  const handleToggleShortlist = useCallback((id: string) => {
    setShortlistIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      saveShortlistIds(next);
      return next;
    });
  }, []);

  // Distinct primary buyer roles and sources for filter bar
  const availableBuyerRoles = useMemo(() => {
    const roleCounts = new Map<string, number>();
    for (const item of allNormalized) {
      const r = item.primaryBuyerRole;
      if (r && r !== 'Unknown') {
        roleCounts.set(r, (roleCounts.get(r) || 0) + 1);
      }
    }
    return Array.from(roleCounts.keys()).sort(
      (a, b) => (roleCounts.get(b) || 0) - (roleCounts.get(a) || 0),
    ).slice(0, 7);
  }, [allNormalized]);

  const availableSources = useMemo(() => {
    const s = new Set<string>();
    for (const item of allNormalized) {
      s.add(item.sourceName);
    }
    return Array.from(s).sort();
  }, [allNormalized]);

  // Combined filtered items for index
  const filteredItems = useMemo(() => {
    return allNormalized.filter((item) => {
      // View check
      if (view === 'shortlist' && !shortlistIds.has(item.id)) {
        return false;
      }

      // Search
      if (filters.search.trim()) {
        const q = filters.search.toLowerCase().trim();
        const haystack = `${item.title} ${item.analysis?.problemSummary || ''} ${item.analysis?.buyerRole || ''} ${item.analysis?.topic || ''} ${item.analysis?.productIdea || ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      // Topic filter from drawer or URL
      if (filters.topic !== 'all' && item.analysis?.topic !== filters.topic) {
        return false;
      }

      // Source filter
      if (filters.source !== 'all' && item.source !== filters.source && item.sourceName !== filters.source) {
        return false;
      }

      // Primary buyer role
      if (selectedBuyerRole !== 'all' && item.primaryBuyerRole !== selectedBuyerRole) {
        return false;
      }

      // Budget filter
      if (budgetFilter !== 'all') {
        if (budgetFilter === 'explicit' && item.analysis?.budgetSignal !== 'explicit') return false;
        if (budgetFilter === 'implied' && item.analysis?.budgetSignal !== 'implied') return false;
        if (budgetFilter === 'none' && item.analysis?.budgetSignal !== 'none') return false;
      }

      // Pain filter from histogram
      if (selectedPain !== null) {
        const p = Math.max(1, Math.min(5, Math.round(item.analysis?.painSeverity || 3)));
        if (p !== selectedPain) return false;
      }

      // Org size filter from drawer
      if (filters.orgSize !== 'all' && item.analysis?.orgSizeSignal !== filters.orgSize) {
        return false;
      }

      // Min score filter from drawer
      if (filters.minScore > 0 && item.score < filters.minScore) {
        return false;
      }

      // Whitespace filter from drawer
      if (filters.whitespace !== 'all') {
        if (filters.whitespace === 'checked' && !item.marketRealityCheck) return false;
        if (filters.whitespace === 'whitespace' && item.marketRealityCheck?.whitespaceVerdict !== 'whitespace') return false;
        if (filters.whitespace === 'underserved' && item.marketRealityCheck?.whitespaceVerdict !== 'underserved') return false;
        if (filters.whitespace === 'crowded' && item.marketRealityCheck?.whitespaceVerdict !== 'crowded') return false;
      }

      return true;
    }).sort((a, b) => {
      if (sortBy === 'newest') {
        return Date.parse(b.postedAt) - Date.parse(a.postedAt);
      }
      if (sortBy === 'pain') {
        return (b.analysis?.painSeverity || 0) - (a.analysis?.painSeverity || 0);
      }
      return b.score - a.score;
    });
  }, [allNormalized, view, shortlistIds, filters, selectedBuyerRole, budgetFilter, selectedPain, sortBy]);

  // Topic summaries
  const topicSummaries = useMemo(() => {
    return groupItemsByTopic(allNormalized);
  }, [allNormalized]);

  // Pain histogram data for currently filtered items
  const histogram = useMemo(() => {
    return computePainHistogram(allNormalized);
  }, [allNormalized]);

  // Shortlist items
  const shortlistedItems = useMemo(() => {
    return allNormalized.filter((item) => shortlistIds.has(item.id));
  }, [allNormalized, shortlistIds]);

  // Drilldown handler from Topic view
  const handleDrillDownTopic = useCallback((topic: string) => {
    setFilters((prev) => ({ ...prev, topic }));
    setView('board');
    window.requestAnimationFrame(() => {
      document.getElementById('index')?.scrollIntoView({ behavior: 'smooth' });
    });
  }, []);

  const handleOpenBrief = useCallback((item: NormalizedItem) => {
    setTriggerEl(document.activeElement as HTMLElement | null);
    setSelectedItem(item);
  }, []);

  const handleScrollToIndex = useCallback(() => {
    document.getElementById('index')?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  const handleResetFilters = useCallback(() => {
    setFilters(DEFAULT_FILTERS);
    setSelectedBuyerRole('all');
    setBudgetFilter('all');
    setSelectedPain(null);
    setSortBy('score');
  }, []);

  const activeFiltersCount = useMemo(() => {
    let count = countActiveFilters(filters);
    if (selectedBuyerRole !== 'all') count++;
    if (budgetFilter !== 'all') count++;
    if (selectedPain !== null) count++;
    if (sortBy !== 'score') count++;
    return count;
  }, [filters, selectedBuyerRole, budgetFilter, selectedPain, sortBy]);

  const freshness = useMemo(() => {
    if (!rawDataset) return null;
    return isDataStale(rawDataset.generatedAt);
  }, [rawDataset]);

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F6FA] text-[#0E1438]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-5 focus:top-4 focus:z-50 focus:bg-[#0E1438] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      {/* Header */}
      <Header
        activeView={view}
        onSelectView={setView}
        shortlistCount={shortlistIds.size}
        activeFilterCount={activeFiltersCount}
        filtersOpen={filtersOpen}
        onOpenFilters={() => setFiltersOpen(true)}
        overBlue={overBlueHeader}
        isSampleData={isSampleData}
      />

      {/* Hero Section & Crack Divider (Only on 'board' view) */}
      {view === 'board' && allNormalized.length > 0 && (
        <div id="hero" className="w-full">
          <Hero
            stats={datasetStats}
            allItems={allNormalized}
            onOpenBrief={handleOpenBrief}
            onScrollToIndex={handleScrollToIndex}
          />
          <CrackDivider />
        </div>
      )}

      {/* Main Content Area */}
      <main id="main-content" className="flex-1 w-full pt-4">
        {freshness?.stale && rawDataset && (
          <div className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 mb-4">
            <StaleBanner generatedAt={rawDataset.generatedAt} ageDays={freshness.ageDays} />
          </div>
        )}

        {loading ? (
          <div className="py-24">
            <LoadingState />
          </div>
        ) : error && !allNormalized.length ? (
          <div className="py-24 max-w-xl mx-auto px-4">
            <ErrorState message={error} onRetry={fetchOpportunities} />
          </div>
        ) : (
          <>
            {/* Board View */}
            {view === 'board' && (
              <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 pb-16">
                {/* Sticky Glass Filter Bar */}
                <FilterBar
                  buyerRoles={availableBuyerRoles}
                  selectedBuyerRole={selectedBuyerRole}
                  onSelectBuyerRole={setSelectedBuyerRole}
                  budgetFilter={budgetFilter}
                  onSelectBudgetFilter={setBudgetFilter}
                  selectedSource={filters.source}
                  availableSources={availableSources}
                  onSelectSource={(src) => setFilters((prev) => ({ ...prev, source: src as any }))}
                  sortBy={sortBy}
                  onSelectSortBy={setSortBy}
                  searchQuery={filters.search}
                  onSearchChange={(q) => setFilters((prev) => ({ ...prev, search: q }))}
                  onOpenFilters={() => setFiltersOpen(true)}
                  activeFilterCount={activeFiltersCount}
                />

                {/* Clickable Pain Histogram Strip */}
                <div className="mt-4 mb-4">
                  <PainHistogram
                    histogram={histogram}
                    selectedPain={selectedPain}
                    onSelectPain={setSelectedPain}
                  />
                </div>

                {/* Dense Ledger Index Table */}
                <IndexTable
                  items={filteredItems}
                  shortlistIds={shortlistIds}
                  onToggleShortlist={handleToggleShortlist}
                  onOpenBrief={handleOpenBrief}
                  onResetFilters={handleResetFilters}
                />
              </div>
            )}

            {/* Topics View */}
            {view === 'topics' && (
              <TopicView topics={topicSummaries} onDrillDownTopic={handleDrillDownTopic} />
            )}

            {/* Shortlist View */}
            {view === 'shortlist' && (
              <ShortlistView
                items={shortlistedItems}
                onRemoveFromShortlist={handleToggleShortlist}
                onOpenBrief={handleOpenBrief}
                onReturnToBoard={() => setView('board')}
              />
            )}
          </>
        )}
      </main>

      {/* Footer */}
      <Footer
        generatedAt={rawDataset?.generatedAt}
        sourcesNote={rawDataset?.sourcesNote}
      />

      {/* Extended Filters Drawer */}
      <FilterDrawer
        open={filtersOpen}
        filters={filters}
        topics={availableSources}
        onChange={setFilters}
        onReset={handleResetFilters}
        onClose={() => setFiltersOpen(false)}
      />

      {/* 2-Column Brief Detail Sheet */}
      <DetailDrawer
        item={selectedItem}
        isStarred={selectedItem ? shortlistIds.has(selectedItem.id) : false}
        onToggleShortlist={handleToggleShortlist}
        onClose={() => setSelectedItem(null)}
        triggerElement={triggerEl}
      />
    </div>
  );
}

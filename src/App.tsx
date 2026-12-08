import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  StaleBanner,
} from './components/BannerStates';
import { DetailDrawer } from './components/DetailDrawer';
import { FilterSidebar, hasActiveFilters } from './components/FilterSidebar';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { OpportunityBoard } from './components/OpportunityBoard';
import { TopicView } from './components/TopicView';
import type {
  FilterState,
  LayoutMode,
  OpportunitiesDataset,
  OpportunityItem,
  ViewTab,
} from './types/opportunity';
import {
  DEFAULT_FILTERS,
  exportToCsv,
  exportToJson,
  filterAndSortItems,
  getUniqueTopics,
  groupItemsByTopic,
  isDataStale,
  parseStateFromSearch,
  serializeStateToSearch,
  validateDataset,
} from './utils/radarLogic';
import {
  applyThemeMode,
  loadShortlistIds,
  loadThemeMode,
  saveShortlistIds,
  type ThemeMode,
} from './utils/storage';

function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function App() {
  const initialUrlState = useMemo(
    () => parseStateFromSearch(window.location.search),
    [],
  );

  const [filters, setFilters] = useState<FilterState>(initialUrlState.filters);
  const [view, setView] = useState<ViewTab>(initialUrlState.view);
  const [layout, setLayout] = useState<LayoutMode>(initialUrlState.layout);

  const [dataset, setDataset] = useState<OpportunitiesDataset | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [shortlistIds, setShortlistIds] = useState<Set<string>>(() =>
    loadShortlistIds(),
  );
  const [selectedItem, setSelectedItem] = useState<OpportunityItem | null>(null);
  const [theme, setTheme] = useState<ThemeMode>(() => loadThemeMode());

  const fetchOpportunities = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const base = import.meta.env.BASE_URL || '/';
      const dataUrl = `${base.endsWith('/') ? base : `${base}/`}data/opportunities.json`;
      const response = await fetch(dataUrl);
      if (!response.ok) {
        throw new Error(
          `Could not fetch /data/opportunities.json (HTTP ${response.status}). Confirm the static data file exists in public/data/.`,
        );
      }
      const json: unknown = await response.json();
      const validated = validateDataset(json);
      setDataset(validated);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to load opportunities dataset.';
      setError(message);
      setDataset(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOpportunities();
  }, [fetchOpportunities]);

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

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      applyThemeMode(next);
      return next;
    });
  }, []);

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

  const handleResetFilters = useCallback(() => {
    setFilters(DEFAULT_FILTERS);
  }, []);

  const handleDrillDownTopic = useCallback((topic: string) => {
    setFilters((prev) => ({ ...prev, topic }));
    setView('board');
  }, []);

  const topics = useMemo(
    () => (dataset ? getUniqueTopics(dataset.items) : []),
    [dataset],
  );

  const filteredItems = useMemo(() => {
    if (!dataset) return [];
    return filterAndSortItems(dataset.items, filters, {
      shortlistOnlyIds: view === 'shortlist' ? shortlistIds : undefined,
    });
  }, [dataset, filters, view, shortlistIds]);

  const topicSummaries = useMemo(
    () => groupItemsByTopic(filteredItems),
    [filteredItems],
  );

  const freshness = useMemo(() => {
    if (!dataset) return null;
    return isDataStale(dataset.generatedAt);
  }, [dataset]);

  const handleExportCsv = useCallback(() => {
    if (filteredItems.length === 0) return;
    const csv = exportToCsv(filteredItems);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerDownload(csv, `problem-radar-${view}-${stamp}.csv`, 'text/csv;charset=utf-8;');
  }, [filteredItems, view]);

  const handleExportJson = useCallback(() => {
    if (filteredItems.length === 0) return;
    const json = exportToJson(filteredItems);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerDownload(json, `problem-radar-${view}-${stamp}.json`, 'application/json');
  }, [filteredItems, view]);

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-[#0B111A] dark:text-slate-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-blue-700 focus:px-4 focus:py-2 focus:text-xs focus:font-medium focus:text-white"
      >
        Skip to main content
      </a>

      <Header
        activeView={view}
        onSelectView={setView}
        shortlistCount={shortlistIds.size}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />

      {freshness?.stale && dataset && (
        <StaleBanner generatedAt={dataset.generatedAt} ageDays={freshness.ageDays} />
      )}

      <main
        id="main-content"
        className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6"
      >
        {loading ? (
          <div className="flex flex-col gap-6 lg:flex-row">
            <div className="hidden w-[270px] shrink-0 lg:block">
              <div className="h-[480px] animate-pulse rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
            </div>
            <LoadingState />
          </div>
        ) : error ? (
          <ErrorState message={error} onRetry={fetchOpportunities} />
        ) : dataset ? (
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
            <FilterSidebar
              filters={filters}
              topics={topics}
              onChange={setFilters}
              onReset={handleResetFilters}
            />

            {view === 'topics' ? (
              filteredItems.length === 0 ? (
                <div className="min-w-0 flex-1">
                  <EmptyState
                    title="No topics match the active filters"
                    description="Adjust or clear your filters to inspect recurring problem clusters across all discussions."
                    actionLabel="Reset filters"
                    onAction={handleResetFilters}
                  />
                </div>
              ) : (
                <TopicView
                  topics={topicSummaries}
                  onDrillDownTopic={handleDrillDownTopic}
                />
              )
            ) : view === 'shortlist' && shortlistIds.size === 0 ? (
              <div className="min-w-0 flex-1">
                <EmptyState
                  title="Your shortlist is empty"
                  description="Star high-potential problems on the Ranked Board or in the detail drawer to save them locally in this browser."
                  actionLabel="Browse Ranked Board"
                  onAction={() => setView('board')}
                />
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="min-w-0 flex-1">
                <EmptyState
                  title="No opportunities match these filters"
                  description={
                    hasActiveFilters(filters)
                      ? 'Try lowering the minimum score, clearing your search query, or switching back to all sources.'
                      : 'No opportunities are currently available in this dataset.'
                  }
                  actionLabel={
                    hasActiveFilters(filters) ? 'Reset filters' : undefined
                  }
                  onAction={
                    hasActiveFilters(filters) ? handleResetFilters : undefined
                  }
                />
              </div>
            ) : (
              <OpportunityBoard
                items={filteredItems}
                totalCount={
                  view === 'shortlist' ? shortlistIds.size : dataset.items.length
                }
                layout={layout}
                onChangeLayout={setLayout}
                shortlistIds={shortlistIds}
                onToggleShortlist={handleToggleShortlist}
                onSelectItem={setSelectedItem}
                onExportCsv={handleExportCsv}
                onExportJson={handleExportJson}
                headingLabel={
                  view === 'shortlist'
                    ? 'Shortlisted Opportunities'
                    : 'Ranked Business Problems'
                }
              />
            )}
          </div>
        ) : null}
      </main>

      <Footer
        generatedAt={dataset?.generatedAt}
        sourcesNote={dataset?.sourcesNote}
      />

      <DetailDrawer
        item={selectedItem}
        isStarred={selectedItem ? shortlistIds.has(selectedItem.id) : false}
        onToggleShortlist={handleToggleShortlist}
        onClose={() => setSelectedItem(null)}
      />
    </div>
  );
}

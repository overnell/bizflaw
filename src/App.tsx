import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  StaleBanner,
} from './components/BannerStates';
import { CustomCursor } from './components/CustomCursor';
import { DetailDrawer } from './components/DetailDrawer';
import {
  FilterDrawer,
  countActiveFilters,
  hasActiveFilters,
} from './components/FilterDrawer';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { OpportunityBoard } from './components/OpportunityBoard';
import { PinnedStory } from './components/PinnedStory';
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
import { loadShortlistIds, saveShortlistIds } from './utils/storage';
import {
  computeJaggedParallaxOffset,
  getTopStoryProblems,
} from './utils/storyLogic';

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
  const [filtersOpen, setFiltersOpen] = useState<boolean>(false);

  const [dataset, setDataset] = useState<OpportunitiesDataset | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [shortlistIds, setShortlistIds] = useState<Set<string>>(() =>
    loadShortlistIds(),
  );
  const [selectedEntry, setSelectedEntry] = useState<{
    item: OpportunityItem;
    originRect: DOMRect | null;
  } | null>(null);

  const [overBlueHeader, setOverBlueHeader] = useState<boolean>(
    initialUrlState.view === 'board',
  );
  const handoffPanelRef = useRef<HTMLDivElement | null>(null);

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

  const showStory = view === 'board';

  // Keep header polarity synced when switching views or under reduced motion
  useEffect(() => {
    if (!showStory) {
      setOverBlueHeader(false);
      if (handoffPanelRef.current) {
        handoffPanelRef.current.style.transform = '';
      }
      return;
    }

    const checkPolarity = () => {
      const storyEl = document.querySelector<HTMLElement>('[data-story-section]');
      if (!storyEl) {
        setOverBlueHeader(false);
        return;
      }
      const rect = storyEl.getBoundingClientRect();
      setOverBlueHeader(rect.bottom > 56);
    };

    checkPolarity();
    window.addEventListener('scroll', checkPolarity, { passive: true });
    window.addEventListener('resize', checkPolarity, { passive: true });
    return () => {
      window.removeEventListener('scroll', checkPolarity);
      window.removeEventListener('resize', checkPolarity);
    };
  }, [showStory, dataset, loading, error]);

  const handleStoryProgressFrame = useCallback(
    (storyBottomPx: number, viewportHeight: number) => {
      const nextOverBlue = storyBottomPx > 56;
      setOverBlueHeader((prev) => (prev === nextOverBlue ? prev : nextOverBlue));

      const panel = handoffPanelRef.current;
      if (panel) {
        const shift = computeJaggedParallaxOffset(storyBottomPx, viewportHeight, 48);
        panel.style.transform = shift === 0 ? '' : `translate3d(0, ${shift}px, 0)`;
      }
    },
    [],
  );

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
    window.requestAnimationFrame(() => {
      document.getElementById('main-content')?.scrollIntoView({ behavior: 'auto' });
    });
  }, []);

  const handleSelectItem = useCallback(
    (item: OpportunityItem, originRect?: DOMRect | null) => {
      setSelectedEntry({ item, originRect: originRect ?? null });
    },
    [],
  );

  const topStoryItems = useMemo(
    () => (dataset ? getTopStoryProblems(dataset.items, 6) : []),
    [dataset],
  );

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

  const activeFilterCount = useMemo(() => countActiveFilters(filters), [filters]);

  const handleExportCsv = useCallback(() => {
    if (filteredItems.length === 0) return;
    const csv = exportToCsv(filteredItems);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerDownload(csv, `bizflaw-${view}-${stamp}.csv`, 'text/csv;charset=utf-8;');
  }, [filteredItems, view]);

  const handleExportJson = useCallback(() => {
    if (filteredItems.length === 0) return;
    const json = exportToJson(filteredItems);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerDownload(json, `bizflaw-${view}-${stamp}.json`, 'application/json');
  }, [filteredItems, view]);

  return (
    <div className="flex min-h-screen flex-col bg-[#FFFFFF] text-[#000000]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-5 focus:top-4 focus:z-50 focus:bg-[#000000] focus:px-4 focus:py-2 focus:text-xs focus:font-medium focus:text-[#FFFFFF]"
      >
        Skip to main content
      </a>

      <CustomCursor />

      <Header
        activeView={view}
        onSelectView={setView}
        shortlistCount={shortlistIds.size}
        activeFilterCount={activeFilterCount}
        filtersOpen={filtersOpen}
        onOpenFilters={() => setFiltersOpen(true)}
        overBlue={overBlueHeader}
      />

      {showStory && (
        <PinnedStory
          items={topStoryItems}
          generatedAt={dataset?.generatedAt}
          onSelectItem={handleSelectItem}
          onProgressFrame={handleStoryProgressFrame}
        />
      )}

      <div
        ref={handoffPanelRef}
        className={
          showStory
            ? 'jagged-handoff-panel relative z-10 -mt-10 flex flex-1 flex-col bg-[#FFFFFF] pt-14'
            : 'flex flex-1 flex-col bg-[#FFFFFF] pt-16'
        }
      >
        {freshness?.stale && dataset && (
          <StaleBanner generatedAt={dataset.generatedAt} ageDays={freshness.ageDays} />
        )}

        <main
          id="main-content"
          className="mx-auto w-full max-w-[1440px] flex-1 px-4 pt-6 pb-10 sm:px-10 lg:px-14"
        >
          {loading ? (
            <LoadingState />
          ) : error ? (
            <ErrorState message={error} onRetry={fetchOpportunities} />
          ) : dataset ? (
            view === 'topics' ? (
              filteredItems.length === 0 ? (
                <EmptyState
                  title="No topics match the active filters"
                  description="Adjust or clear your filters to inspect recurring problem clusters across all discussions."
                  actionLabel="Reset filters"
                  onAction={handleResetFilters}
                />
              ) : (
                <TopicView
                  topics={topicSummaries}
                  onDrillDownTopic={handleDrillDownTopic}
                />
              )
            ) : view === 'shortlist' && shortlistIds.size === 0 ? (
              <EmptyState
                title="Your shortlist is empty"
                description="Save high-potential problems on the Index or in the detail panel to store them locally in this browser."
                actionLabel="Browse Problems"
                onAction={() => setView('board')}
              />
            ) : filteredItems.length === 0 ? (
              <EmptyState
                title="No problems match these filters"
                description={
                  hasActiveFilters(filters)
                    ? 'Try lowering the minimum score, clearing your search query, or switching back to all sources.'
                    : 'No problems are currently available in this dataset.'
                }
                actionLabel={
                  hasActiveFilters(filters) ? 'Reset filters' : undefined
                }
                onAction={
                  hasActiveFilters(filters) ? handleResetFilters : undefined
                }
              />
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
                onSelectItem={handleSelectItem}
                onExportCsv={handleExportCsv}
                onExportJson={handleExportJson}
                headingLabel={
                  view === 'shortlist'
                    ? 'Shortlisted problems'
                    : 'Problem index'
                }
              />
            )
          ) : null}
        </main>

        <Footer
          generatedAt={dataset?.generatedAt}
          sourcesNote={dataset?.sourcesNote}
        />
      </div>

      <FilterDrawer
        open={filtersOpen}
        filters={filters}
        topics={topics}
        onChange={setFilters}
        onReset={handleResetFilters}
        onClose={() => setFiltersOpen(false)}
      />

      <DetailDrawer
        item={selectedEntry?.item ?? null}
        originRect={selectedEntry?.originRect ?? null}
        isStarred={
          selectedEntry ? shortlistIds.has(selectedEntry.item.id) : false
        }
        onToggleShortlist={handleToggleShortlist}
        onClose={() => setSelectedEntry(null)}
      />
    </div>
  );
}

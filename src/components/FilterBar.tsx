import React from 'react';

export interface FilterBarProps {
  buyerRoles: string[];
  selectedBuyerRole: string;
  onSelectBuyerRole: (role: string) => void;
  budgetFilter: 'all' | 'explicit' | 'implied' | 'none';
  onSelectBudgetFilter: (budget: 'all' | 'explicit' | 'implied' | 'none') => void;
  selectedSource: string;
  availableSources: string[];
  onSelectSource: (src: string) => void;
  sortBy: 'score' | 'newest' | 'pain';
  onSelectSortBy: (sort: 'score' | 'newest' | 'pain') => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenFilters: () => void;
  activeFilterCount: number;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  buyerRoles,
  selectedBuyerRole,
  onSelectBuyerRole,
  budgetFilter,
  onSelectBudgetFilter,
  selectedSource,
  availableSources,
  onSelectSource,
  sortBy,
  onSelectSortBy,
  searchQuery,
  onSearchChange,
  onOpenFilters,
  activeFilterCount,
}) => {
  return (
    <div className="sticky top-[53px] z-30 bg-[#F5F6FA]/95 backdrop-blur-md border-y border-[#0E1438]/10 py-3 px-4 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-3">
        {/* Row 1: Search, Buyer Role Pills, Budget Segmented Control, Filters button */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Search box */}
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search problems, buyers, keywords..."
              aria-label="Search problems"
              className="w-full h-9 pl-8 pr-7 text-xs sm:text-sm bg-white border border-[#0E1438]/20 text-[#0E1438] placeholder-[#0E1438]/40 focus:outline-none focus:border-[#1F3BFF]"
            />
            <span className="absolute left-2.5 top-2.5 text-[#0E1438]/40 text-xs" aria-hidden="true">
              🔍
            </span>
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="absolute right-2 top-2 text-[#0E1438]/50 hover:text-[#0E1438] text-xs cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          {/* Budget Segmented Control */}
          <div className="flex items-center bg-white border border-[#0E1438]/15 p-0.5" role="group" aria-label="Filter by budget signal">
            {(['all', 'explicit', 'implied', 'none'] as const).map((b) => {
              const isActive = budgetFilter === b;
              const labels: Record<typeof b, string> = {
                all: 'All budget',
                explicit: 'Explicit',
                implied: 'Implied',
                none: 'No signal',
              };
              return (
                <button
                  key={b}
                  type="button"
                  onClick={() => onSelectBudgetFilter(b)}
                  aria-pressed={isActive}
                  className={`px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-[#0E1438] text-white font-semibold'
                      : 'text-[#0E1438]/70 hover:text-[#0E1438]'
                  }`}
                >
                  {labels[b]}
                </button>
              );
            })}
          </div>

          {/* Source & Sort Controls */}
          <div className="flex items-center gap-2">
            <select
              value={selectedSource}
              onChange={(e) => onSelectSource(e.target.value)}
              aria-label="Filter by source"
              className="h-9 px-2 text-xs bg-white border border-[#0E1438]/20 text-[#0E1438] focus:outline-none focus:border-[#1F3BFF] cursor-pointer"
            >
              <option value="all">All sources</option>
              {availableSources.map((src) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => onSelectSortBy(e.target.value as 'score' | 'newest' | 'pain')}
              aria-label="Sort problems by"
              className="h-9 px-2 text-xs bg-white border border-[#0E1438]/20 text-[#0E1438] focus:outline-none focus:border-[#1F3BFF] cursor-pointer"
            >
              <option value="score">Sort: Highest score</option>
              <option value="newest">Sort: Newest</option>
              <option value="pain">Sort: Highest pain</option>
            </select>

            <button
              type="button"
              onClick={onOpenFilters}
              className={`h-9 px-3 text-xs font-semibold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeFilterCount > 0
                  ? 'border-[#1F3BFF] bg-[#1F3BFF] text-white'
                  : 'border-[#0E1438]/20 bg-white text-[#0E1438] hover:border-[#0E1438]'
              }`}
            >
              <span>Filters</span>
              {activeFilterCount > 0 && (
                <span className="bg-white text-[#1F3BFF] px-1 py-0.2 text-[10px] font-bold rounded-full">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Row 2: Buyer Role Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none" aria-label="Filter by primary buyer role">
          <span className="text-[11px] font-semibold text-[#0E1438]/60 uppercase tracking-wider shrink-0 mr-1">
            Buyer:
          </span>
          <button
            type="button"
            onClick={() => onSelectBuyerRole('all')}
            className={`shrink-0 px-3 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors ${
              selectedBuyerRole === 'all'
                ? 'bg-[#1F3BFF] text-white font-semibold'
                : 'bg-white border border-[#0E1438]/15 text-[#0E1438] hover:border-[#0E1438]/40'
            }`}
          >
            All roles
          </button>
          {buyerRoles.map((role) => {
            const isActive = selectedBuyerRole === role;
            return (
              <button
                key={role}
                type="button"
                onClick={() => onSelectBuyerRole(role)}
                className={`shrink-0 px-3 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                  isActive
                    ? 'bg-[#1F3BFF] text-white font-semibold'
                    : 'bg-white border border-[#0E1438]/15 text-[#0E1438] hover:border-[#0E1438]/40'
                }`}
              >
                {role}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

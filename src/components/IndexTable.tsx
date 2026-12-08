import React, { useState } from 'react';
import type { NormalizedItem } from '../lib/normalize';
import { buildBriefClipboardText } from '../lib/normalize';

interface IndexTableProps {
  items: NormalizedItem[];
  shortlistIds: Set<string>;
  onToggleShortlist: (id: string) => void;
  onOpenBrief: (item: NormalizedItem) => void;
  onResetFilters?: () => void;
}

export const IndexTable: React.FC<IndexTableProps> = ({
  items,
  shortlistIds,
  onToggleShortlist,
  onOpenBrief,
  onResetFilters,
}) => {
  const [visibleCount, setVisibleCount] = useState(25);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const displayedItems = items.slice(0, visibleCount);
  const hasMore = visibleCount < items.length;

  const handleCopy = (e: React.MouseEvent, item: NormalizedItem) => {
    e.stopPropagation();
    const text = buildBriefClipboardText(item);
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 2000);
    });
  };

  if (items.length === 0) {
    return (
      <div className="py-20 px-6 text-center bg-white border border-[#0E1438]/10 my-8">
        <h3 className="text-lg font-bold text-[#0E1438] mb-2">No problems match these filters</h3>
        <p className="text-sm text-[#0E1438]/60 max-w-md mx-auto mb-6">
          Try expanding your role, budget or source selections to view more organizational flaws.
        </p>
        {onResetFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="px-4 py-2 bg-[#0E1438] text-white text-xs font-semibold hover:bg-[#1F3BFF] transition-colors cursor-pointer"
          >
            Reset all filters
          </button>
        )}
      </div>
    );
  }

  return (
    <div id="index" className="w-full">
      {/* Table header meta summary */}
      <div className="flex items-center justify-between py-2 px-4 sm:px-6 text-xs text-[#0E1438]/60 border-b border-[#0E1438]/10 bg-[#F5F6FA]">
        <span>
          Showing {displayedItems.length} of {items.length} problems
        </span>
        <span className="hidden sm:inline">Click any row to open full evidence brief</span>
      </div>

      {/* Ledger rows */}
      <div className="divide-y divide-[#0E1438]/10 bg-white border-b border-[#0E1438]/10">
        {displayedItems.map((item) => {
          const isSaved = shortlistIds.has(item.id);
          const isCopied = copiedId === item.id;
          const pain = Math.max(1, Math.min(5, Math.round(item.analysis?.painSeverity || 3)));

          return (
            <div
              key={item.id}
              onClick={() => onOpenBrief(item)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpenBrief(item);
                }
              }}
              className="ledger-row group px-4 py-4 sm:px-6 sm:py-5 flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer focus:outline-none"
            >
              {/* Left group: Score, Pain meter, and Problem Summary */}
              <div className="flex items-start gap-4 sm:gap-6 flex-1 min-w-0">
                {/* Score & Pain Meter block */}
                <div className="flex flex-col items-center shrink-0 w-12 sm:w-14">
                  <span
                    className="text-2xl sm:text-3xl font-black tabular-nums text-[#0E1438] leading-none"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {item.score}
                  </span>

                  {/* 5-segment pain meter */}
                  <div
                    className="flex items-center gap-0.5 mt-2"
                    aria-label={`Pain severity ${pain} out of 5`}
                    title={`Pain severity: ${pain}/5`}
                  >
                    {[1, 2, 3, 4, 5].map((lvl) => (
                      <span
                        key={lvl}
                        className={`w-1 h-3 block ${
                          lvl <= pain ? 'bg-[#FF3D2E]' : 'bg-[#0E1438]/15'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                {/* Content block: Newsreader summary & Metadata */}
                <div className="flex-1 min-w-0">
                  <p className="font-newsreader text-base sm:text-lg text-[#0E1438] leading-snug line-clamp-2 group-hover:text-[#1F3BFF] transition-colors">
                    {item.analysis?.problemSummary || item.title}
                  </p>

                  {/* Metadata line: unboxed text with dots */}
                  <div className="flex items-center flex-wrap gap-2 text-xs text-[#0E1438]/60 mt-1.5 font-medium">
                    <span className="text-[#0E1438] font-semibold">{item.formattedTopic}</span>
                    <span>·</span>
                    <span>{item.primaryBuyerRole}</span>
                    <span>·</span>
                    <span>{item.budgetLabel}</span>
                    <span>·</span>
                    <span>{item.sourceName}</span>
                    <span>·</span>
                    <span className="font-mono">{item.ageShort} ago</span>

                    {item.isUnderserved && (
                      <span className="ml-1 text-[11px] font-semibold text-[#FF3D2E] bg-[#FF3D2E]/10 px-1.5 py-0.2">
                        Underserved gap
                      </span>
                    )}

                    {item.duplicateCount > 1 && (
                      <span className="text-[11px] text-[#1F3BFF] bg-[#1F3BFF]/10 px-1.5 py-0.2">
                        Seen {item.duplicateCount}×
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Right group: Actions (Save toggle & Copy brief) */}
              <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                {/* Copy brief button */}
                <button
                  type="button"
                  onClick={(e) => handleCopy(e, item)}
                  title="Copy plain-text brief"
                  aria-label="Copy brief"
                  className={`px-2.5 py-1 text-xs border transition-colors cursor-pointer ${
                    isCopied
                      ? 'bg-[#1F3BFF] border-[#1F3BFF] text-white'
                      : 'border-[#0E1438]/20 text-[#0E1438] hover:border-[#0E1438] bg-white'
                  }`}
                >
                  {isCopied ? 'Copied' : 'Copy'}
                </button>

                {/* Save bookmark toggle */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleShortlist(item.id);
                  }}
                  title={isSaved ? 'Remove from shortlist' : 'Save to shortlist'}
                  aria-label={isSaved ? 'Remove from shortlist' : 'Save to shortlist'}
                  className={`w-8 h-8 flex items-center justify-center border transition-colors cursor-pointer ${
                    isSaved
                      ? 'bg-[#FF3D2E] border-[#FF3D2E] text-white'
                      : 'border-[#0E1438]/20 text-[#0E1438] hover:border-[#0E1438] bg-white'
                  }`}
                >
                  <svg
                    className="w-4 h-4 fill-current"
                    viewBox="0 0 24 24"
                    strokeWidth="2"
                    stroke="currentColor"
                  >
                    <path
                      d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"
                      fill={isSaved ? 'currentColor' : 'none'}
                    />
                  </svg>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Pagination: Show 25 more */}
      {hasMore && (
        <div className="py-8 flex justify-center bg-[#F5F6FA] border-b border-[#0E1438]/10">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => prev + 25)}
            className="px-6 py-2.5 bg-white border border-[#0E1438]/20 hover:border-[#0E1438] text-xs sm:text-sm font-semibold text-[#0E1438] hover:bg-[#ECEEF6] transition-colors cursor-pointer"
          >
            Show 25 more problems ({items.length - visibleCount} remaining)
          </button>
        </div>
      )}
    </div>
  );
};

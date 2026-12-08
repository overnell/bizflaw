import { useState } from 'react';
import type { LayoutMode, OpportunityItem } from '../types/opportunity';
import {
  buildBriefSeed,
  formatRelativeAge,
  formatSourceLabel,
  formatWhitespaceLabel,
} from '../utils/radarLogic';

interface OpportunityBoardProps {
  items: OpportunityItem[];
  totalCount: number;
  layout: LayoutMode;
  onChangeLayout: (layout: LayoutMode) => void;
  shortlistIds: Set<string>;
  onToggleShortlist: (id: string) => void;
  onSelectItem: (item: OpportunityItem, originRect?: DOMRect | null) => void;
  onExportCsv: () => void;
  onExportJson: () => void;
  headingLabel: string;
}

function capitalizeFirst(str: string): string {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function OpportunityBoard({
  items,
  totalCount,
  layout,
  onChangeLayout,
  shortlistIds,
  onToggleShortlist,
  onSelectItem,
  onExportCsv,
  onExportJson,
  headingLabel,
}: OpportunityBoardProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function handleCopySeed(item: OpportunityItem) {
    const text = buildBriefSeed(item);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(item.id);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === item.id ? null : cur));
      }, 2000);
    } catch {
      // Ignore clipboard permission errors cleanly
    }
  }

  return (
    <section aria-label={headingLabel} className="w-full">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-4 pb-3">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 className="text-lg font-semibold tracking-[-0.015em] text-[#000000]">
            {headingLabel}
          </h2>
          <p className="text-xs text-[#6B6B6B] tabular-nums">
            Showing {items.length} of {totalCount} problems
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6">
          <div
            role="group"
            aria-label="Board layout"
            className="flex items-center gap-4 text-xs"
          >
            <button
              type="button"
              data-cursor="Layout"
              onClick={() => onChangeLayout('table')}
              aria-pressed={layout === 'table'}
              className={`py-1 transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1F3BFF] ${
                layout === 'table'
                  ? 'font-semibold text-[#000000] underline decoration-[#1F3BFF] decoration-2 underline-offset-4'
                  : 'text-[#6B6B6B] hover:text-[#000000]'
              }`}
            >
              Index
            </button>
            <button
              type="button"
              data-cursor="Layout"
              onClick={() => onChangeLayout('cards')}
              aria-pressed={layout === 'cards'}
              className={`py-1 transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1F3BFF] ${
                layout === 'cards'
                  ? 'font-semibold text-[#000000] underline decoration-[#1F3BFF] decoration-2 underline-offset-4'
                  : 'text-[#6B6B6B] hover:text-[#000000]'
              }`}
            >
              Cards
            </button>
          </div>

          <div className="flex items-center gap-4 text-xs">
            <button
              type="button"
              data-cursor="Export"
              onClick={onExportCsv}
              disabled={items.length === 0}
              className="py-1 text-[#000000] underline decoration-[#E4E4E4] underline-offset-4 transition-colors duration-150 hover:decoration-[#000000] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1F3BFF]"
            >
              Export CSV
            </button>
            <button
              type="button"
              data-cursor="Export"
              onClick={onExportJson}
              disabled={items.length === 0}
              className="py-1 text-[#000000] underline decoration-[#E4E4E4] underline-offset-4 transition-colors duration-150 hover:decoration-[#000000] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1F3BFF]"
            >
              Export JSON
            </button>
          </div>
        </div>
      </div>

      {layout === 'table' ? (
        <div data-testid="opportunity-dense-table">
          <div className="hidden grid-cols-12 gap-x-6 border-t border-b border-[#E4E4E4] py-3 text-xs text-[#6B6B6B] lg:grid">
            <div className="col-span-1">Score</div>
            <div className="col-span-4">Problem</div>
            <div className="col-span-2">Topic</div>
            <div className="col-span-2">Buyer role</div>
            <div className="col-span-2">Target price</div>
            <div className="col-span-1 text-right">Age</div>
          </div>

          <ul className="index-list divide-y divide-[#E4E4E4] border-b border-[#E4E4E4]">
            {items.map((item, idx) => {
              const isTopTier = idx < 3 && item.score >= 85;
              const isHighScore = item.status === 'scored' && item.score >= 85;
              const isStarred = shortlistIds.has(item.id);
              const isCopied = copiedId === item.id;
              const age = formatRelativeAge(item.postedAt);
              const priceText =
                item.analysis.targetPrice ??
                `${capitalizeFirst(item.analysis.budgetSignal)} budget`;
              const verdictText = item.marketRealityCheck
                ? formatWhitespaceLabel(item.marketRealityCheck.whitespaceVerdict)
                : 'Not checked';

              return (
                <li
                  key={item.id}
                  data-row-id={item.id}
                  className={`index-row ${isTopTier ? 'py-8 sm:py-9' : 'py-6 sm:py-7'}`}
                >
                  <div className="grid grid-cols-12 items-baseline gap-x-3 gap-y-2 sm:gap-x-6">
                    <div className="col-span-3 min-w-0 lg:col-span-1">
                      <span
                        className={`block font-extrabold leading-none tracking-[-0.04em] tabular-nums ${
                          isTopTier
                            ? 'text-5xl sm:text-6xl'
                            : 'text-3xl sm:text-4xl'
                        } ${isHighScore ? 'text-[#1F3BFF]' : 'text-[#000000]'}`}
                      >
                        {item.score}
                      </span>
                    </div>

                    <div className="col-span-9 min-w-0 lg:col-span-4">
                      <button
                        type="button"
                        data-cursor="Open"
                        onClick={(e) => {
                          const rowEl = e.currentTarget.closest('li');
                          onSelectItem(item, rowEl?.getBoundingClientRect() ?? null);
                        }}
                        className="max-w-[65ch] break-words text-left text-[15px] font-medium leading-snug tracking-[-0.01em] text-[#000000] transition-colors duration-150 hover:text-[#1F3BFF] cursor-pointer sm:text-[17px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1F3BFF]"
                      >
                        {item.title}
                      </button>
                    </div>

                    <div className="col-span-6 min-w-0 break-words text-xs text-[#000000] sm:col-span-4 lg:col-span-2">
                      {capitalizeFirst(item.analysis.topic)}
                    </div>

                    <div className="col-span-6 min-w-0 break-words text-xs text-[#6B6B6B] sm:col-span-4 lg:col-span-2">
                      {item.analysis.buyerRole}
                    </div>

                    <div className="col-span-8 min-w-0 whitespace-nowrap text-xs tabular-nums text-[#6B6B6B] sm:col-span-2 lg:col-span-2">
                      {priceText}
                    </div>

                    <div className="col-span-4 text-right text-xs tabular-nums text-[#6B6B6B] sm:col-span-2 lg:col-span-1">
                      {age}
                    </div>
                  </div>

                  {/* In-place expansion on hover or focus-within (grid-template-rows 0fr -> 1fr) */}
                  <div className="index-expand-wrap">
                    <div className="index-expand-inner">
                      <div className="grid grid-cols-12 gap-x-3 pt-4 sm:gap-x-6">
                        <div className="col-span-12 lg:col-span-7 lg:col-start-2">
                          <p className="max-w-[65ch] text-sm leading-relaxed text-[#6B6B6B]">
                            {item.analysis.problemSummary}
                          </p>
                          <div className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-1 text-xs text-[#6B6B6B]">
                            <span className="tabular-nums text-[#000000]">
                              Pain {item.analysis.painSeverity}/5
                            </span>
                            <span>{formatSourceLabel(item.source)}</span>
                            <span
                              className={
                                item.marketRealityCheck
                                  ? 'font-medium text-[#1F3BFF]'
                                  : 'text-[#6B6B6B]'
                              }
                            >
                              {verdictText}
                            </span>
                          </div>
                        </div>

                        <div className="col-span-12 mt-4 flex flex-wrap items-center gap-4 lg:col-span-4 lg:mt-0 lg:justify-end">
                          <button
                            type="button"
                            data-cursor="Copy"
                            onClick={() => handleCopySeed(item)}
                            aria-label={`Copy brief seed for ${item.title}`}
                            className="h-9 border border-[#E4E4E4] bg-[#FFFFFF] px-3.5 text-xs font-medium text-[#000000] transition-colors duration-150 hover:border-[#000000] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F3BFF]"
                          >
                            {isCopied ? 'Copied' : 'Copy'}
                          </button>

                          <button
                            type="button"
                            data-cursor={isStarred ? 'Saved' : 'Save'}
                            onClick={() => onToggleShortlist(item.id)}
                            aria-pressed={isStarred}
                            aria-label={
                              isStarred
                                ? `Remove "${item.title}" from shortlist`
                                : `Save "${item.title}" to shortlist`
                            }
                            className={`h-9 border px-3.5 text-xs font-medium transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F3BFF] ${
                              isStarred
                                ? 'border-[#1F3BFF] text-[#1F3BFF]'
                                : 'border-[#E4E4E4] text-[#000000] hover:border-[#000000]'
                            }`}
                          >
                            {isStarred ? 'Saved' : 'Save'}
                          </button>

                          <button
                            type="button"
                            data-cursor="Open"
                            onClick={(e) => {
                              const rowEl = e.currentTarget.closest('li');
                              onSelectItem(item, rowEl?.getBoundingClientRect() ?? null);
                            }}
                            className="h-9 bg-[#000000] px-4 text-xs font-medium text-[#FFFFFF] transition-colors duration-150 hover:bg-[#1F3BFF] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F3BFF]"
                          >
                            Open brief
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <ul
          className="index-list grid grid-cols-1 border-t border-l border-[#E4E4E4] md:grid-cols-2"
          data-testid="opportunity-cards-list"
        >
          {items.map((item) => {
            const isStarred = shortlistIds.has(item.id);
            const isCopied = copiedId === item.id;
            const isHighScore = item.status === 'scored' && item.score >= 85;
            const age = formatRelativeAge(item.postedAt);
            const priceText =
              item.analysis.targetPrice ??
              `${capitalizeFirst(item.analysis.budgetSignal)} budget`;

            return (
              <li
                key={item.id}
                data-row-id={item.id}
                className="index-row flex min-w-0 flex-col justify-between gap-6 border-r border-b border-[#E4E4E4] bg-[#FFFFFF] p-5 sm:p-8"
              >
                <div className="min-w-0">
                  <div className="flex items-baseline justify-between gap-4">
                    <div className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-[#6B6B6B]">
                      <span className="font-medium text-[#000000]">
                        {capitalizeFirst(item.analysis.topic)}
                      </span>
                      <span>{formatSourceLabel(item.source)}</span>
                      <span className="tabular-nums">{age}</span>
                    </div>
                    <span
                      className={`shrink-0 text-4xl font-extrabold leading-none tracking-[-0.04em] tabular-nums ${
                        isHighScore ? 'text-[#1F3BFF]' : 'text-[#000000]'
                      }`}
                    >
                      {item.score}
                    </span>
                  </div>

                  <h3 className="mt-4 text-xl font-medium leading-snug tracking-[-0.015em] text-[#000000] sm:text-2xl">
                    <button
                      type="button"
                      data-cursor="Open"
                      onClick={(e) => {
                        const cellEl = e.currentTarget.closest('li');
                        onSelectItem(item, cellEl?.getBoundingClientRect() ?? null);
                      }}
                      className="max-w-[65ch] break-words text-left transition-colors duration-150 hover:text-[#1F3BFF] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1F3BFF]"
                    >
                      {item.title}
                    </button>
                  </h3>

                  <p className="mt-3 max-w-[65ch] break-words text-sm leading-relaxed text-[#6B6B6B]">
                    {item.analysis.problemSummary}
                  </p>
                </div>

                <div className="flex flex-wrap items-baseline justify-between gap-4 border-t border-[#E4E4E4] pt-4 text-xs">
                  <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[#6B6B6B]">
                    <span className="text-[#000000]">{item.analysis.buyerRole}</span>
                    <span className="tabular-nums">{priceText}</span>
                    {item.marketRealityCheck && (
                      <span className="font-medium text-[#1F3BFF]">
                        {formatWhitespaceLabel(
                          item.marketRealityCheck.whitespaceVerdict,
                        )}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      data-cursor="Copy"
                      onClick={() => handleCopySeed(item)}
                      className="text-[#6B6B6B] hover:text-[#000000] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F3BFF]"
                    >
                      {isCopied ? 'Copied' : 'Copy brief seed'}
                    </button>
                    <button
                      type="button"
                      data-cursor={isStarred ? 'Saved' : 'Save'}
                      onClick={() => onToggleShortlist(item.id)}
                      aria-pressed={isStarred}
                      className={`cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F3BFF] ${
                        isStarred
                          ? 'font-semibold text-[#1F3BFF]'
                          : 'text-[#6B6B6B] hover:text-[#000000]'
                      }`}
                    >
                      {isStarred ? 'Shortlisted' : 'Shortlist'}
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  LayoutGrid,
  Star,
  Table as TableIcon,
} from 'lucide-react';
import type { LayoutMode, OpportunityItem, WhitespaceVerdict } from '../types/opportunity';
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
  onSelectItem: (item: OpportunityItem) => void;
  onExportCsv: () => void;
  onExportJson: () => void;
  headingLabel: string;
}

function getScoreTextClass(score: number, status: OpportunityItem['status']): string {
  if (status === 'unscored') {
    return 'text-slate-500 dark:text-slate-400';
  }
  if (score >= 85) {
    return 'text-emerald-700 dark:text-emerald-400';
  }
  if (score >= 70) {
    return 'text-blue-700 dark:text-blue-400';
  }
  return 'text-slate-700 dark:text-slate-300';
}

function capitalizeWord(str: string): string {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function getVerdictTextClass(verdict: WhitespaceVerdict): string {
  switch (verdict) {
    case 'whitespace':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'underserved':
      return 'text-blue-700 dark:text-blue-400';
    case 'crowded':
      return 'text-amber-700 dark:text-amber-400';
  }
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
      // Fallback ignored gracefully if clipboard blocked
    }
  }

  return (
    <section aria-label={headingLabel} className="min-w-0 flex-1">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
        <div>
          <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50">
            {headingLabel}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Showing {items.length} of {totalCount} opportunities
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Board layout"
            className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800"
          >
            <button
              type="button"
              onClick={() => onChangeLayout('cards')}
              aria-pressed={layout === 'cards'}
              className={`inline-flex h-8 items-center gap-1.5 rounded px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                layout === 'cards'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cards</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeLayout('table')}
              aria-pressed={layout === 'table'}
              className={`inline-flex h-8 items-center gap-1.5 rounded px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                layout === 'table'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <TableIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Dense Table</span>
            </button>
          </div>

          <div className="inline-flex items-center gap-2">
            <button
              type="button"
              onClick={onExportCsv}
              disabled={items.length === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 sm:px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={onExportJson}
              disabled={items.length === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 sm:px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export JSON</span>
            </button>
          </div>
        </div>
      </div>

      {layout === 'cards' ? (
        <ul className="space-y-3" data-testid="opportunity-cards-list">
          {items.map((item, idx) => {
            const isStarred = shortlistIds.has(item.id);
            const isCopied = copiedId === item.id;
            const age = formatRelativeAge(item.postedAt);
            const sourceLabel = formatSourceLabel(item.source);

            return (
              <li
                key={item.id}
                className="rounded-lg border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono tabular-nums text-slate-400 dark:text-slate-500">
                        #{idx + 1}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-blue-700 dark:text-blue-400">
                        {item.analysis.topic}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{sourceLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{capitalizeWord(item.analysis.orgSizeSignal)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{age} ago</span>
                      {item.status === 'unscored' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-700 dark:text-amber-400 font-medium">
                            Unscored
                          </span>
                        </>
                      )}
                    </div>

                    <h2 className="mt-2 font-display text-base font-semibold leading-snug text-slate-900 dark:text-slate-50">
                      <button
                        type="button"
                        onClick={() => onSelectItem(item)}
                        className="text-left hover:text-blue-700 dark:hover:text-blue-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 cursor-pointer"
                      >
                        {item.title}
                      </button>
                    </h2>

                    <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      {item.analysis.problemSummary}
                    </p>

                    {item.analysis.productIdea && (
                      <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          Build:
                        </span>{' '}
                        {item.analysis.productIdea}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-2">
                    <div className="text-right">
                      <div
                        className={`font-mono text-2xl font-semibold leading-none tabular-nums ${getScoreTextClass(
                          item.score,
                          item.status,
                        )}`}
                      >
                        {item.score}
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-slate-400 dark:text-slate-500">
                        score
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800/80">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                    <span>
                      Buyer:{' '}
                      <strong className="font-medium text-slate-800 dark:text-slate-200">
                        {item.analysis.buyerRole}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Pain {item.analysis.painSeverity}/5
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Budget: {capitalizeWord(item.analysis.budgetSignal)}</span>
                    {item.analysis.targetPrice && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {item.analysis.targetPrice}
                        </span>
                      </>
                    )}
                    {item.marketRealityCheck && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-medium ${getVerdictTextClass(
                            item.marketRealityCheck.whitespaceVerdict,
                          )}`}
                        >
                          {formatWhitespaceLabel(
                            item.marketRealityCheck.whitespaceVerdict,
                          )}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopySeed(item)}
                      className="inline-flex h-8 items-center gap-1.5 rounded px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isCopied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                          <span>Copied seed</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copy brief seed</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleShortlist(item.id)}
                      aria-pressed={isStarred}
                      aria-label={
                        isStarred
                          ? `Remove "${item.title}" from shortlist`
                          : `Star "${item.title}" to shortlist`
                      }
                      className={`inline-flex h-8 items-center gap-1.5 rounded px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isStarred
                          ? 'bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-950'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                      }`}
                    >
                      <Star
                        className={`h-3.5 w-3.5 ${
                          isStarred ? 'fill-amber-500 text-amber-500' : ''
                        }`}
                        aria-hidden="true"
                      />
                      <span>{isStarred ? 'Shortlisted' : 'Star'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectItem(item)}
                      className="inline-flex h-8 items-center rounded border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Inspect
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div
          className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
          data-testid="opportunity-dense-table"
        >
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <th scope="col" className="px-3 py-2.5 text-right w-16">
                  Score
                </th>
                <th scope="col" className="px-3 py-2.5 min-w-[260px]">
                  Problem & Topic
                </th>
                <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                  Buyer Role
                </th>
                <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                  Org Size
                </th>
                <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                  Source
                </th>
                <th scope="col" className="px-3 py-2.5 text-right whitespace-nowrap">
                  Age
                </th>
                <th scope="col" className="px-3 py-2.5 text-right whitespace-nowrap">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {items.map((item) => {
                const isStarred = shortlistIds.has(item.id);
                const isCopied = copiedId === item.id;

                return (
                  <tr
                    key={item.id}
                    className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <td
                      className={`px-3 py-2.5 text-right font-mono text-sm font-semibold tabular-nums align-top ${getScoreTextClass(
                        item.score,
                        item.status,
                      )}`}
                    >
                      {item.score}
                    </td>
                    <td className="px-3 py-2.5 align-top">
                      <button
                        type="button"
                        onClick={() => onSelectItem(item)}
                        className="text-left font-medium text-slate-900 hover:text-blue-700 dark:text-slate-100 dark:hover:text-blue-400 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                      >
                        {item.analysis.problemSummary}
                      </button>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className="text-blue-700 dark:text-blue-400 font-medium">
                          {item.analysis.topic}
                        </span>
                        {item.analysis.targetPrice && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {item.analysis.targetPrice}
                            </span>
                          </>
                        )}
                        {item.marketRealityCheck && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`font-medium ${getVerdictTextClass(
                                item.marketRealityCheck.whitespaceVerdict,
                              )}`}
                            >
                              {formatWhitespaceLabel(
                                item.marketRealityCheck.whitespaceVerdict,
                              )}
                            </span>
                          </>
                        )}
                        {item.status === 'unscored' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-700 dark:text-amber-400">
                              Unscored
                            </span>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-700 dark:text-slate-300 align-top whitespace-nowrap">
                      {item.analysis.buyerRole}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-600 dark:text-slate-400 align-top whitespace-nowrap">
                      {capitalizeWord(item.analysis.orgSizeSignal)}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-600 dark:text-slate-400 align-top whitespace-nowrap">
                      {formatSourceLabel(item.source)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 align-top whitespace-nowrap">
                      {formatRelativeAge(item.postedAt)}
                    </td>
                    <td className="px-3 py-2.5 text-right align-top whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => handleCopySeed(item)}
                          aria-label={`Copy brief seed for ${item.title}`}
                          title="Copy brief seed"
                          className="inline-flex h-8 w-8 items-center justify-center rounded text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100 cursor-pointer"
                        >
                          {isCopied ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleShortlist(item.id)}
                          aria-pressed={isStarred}
                          aria-label={
                            isStarred
                              ? `Remove "${item.title}" from shortlist`
                              : `Star "${item.title}" to shortlist`
                          }
                          className="inline-flex h-8 w-8 items-center justify-center rounded text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100 cursor-pointer"
                        >
                          <Star
                            className={`h-3.5 w-3.5 ${
                              isStarred ? 'fill-amber-500 text-amber-500' : ''
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

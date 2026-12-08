import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { TopicSummary } from '../types/opportunity';

interface TopicViewProps {
  topics: TopicSummary[];
  onDrillDownTopic: (topic: string) => void;
}

export function TopicView({ topics, onDrillDownTopic }: TopicViewProps) {
  const [sortBy, setSortBy] = useState<'avgScore' | 'itemCount'>('avgScore');

  const sorted = [...topics].sort((a, b) =>
    sortBy === 'itemCount'
      ? b.itemCount - a.itemCount || b.avgScore - a.avgScore
      : b.avgScore - a.avgScore || b.itemCount - a.itemCount,
  );

  return (
    <section aria-label="Recurring problem topics" className="min-w-0 flex-1">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
        <div>
          <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50">
            Topics & Recurring Patterns
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {topics.length} problem clusters grouped across filtered discussions
          </p>
        </div>

        <div
          role="group"
          aria-label="Sort topics by"
          className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800"
        >
          <button
            type="button"
            onClick={() => setSortBy('avgScore')}
            aria-pressed={sortBy === 'avgScore'}
            className={`h-8 rounded px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              sortBy === 'avgScore'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Avg score
          </button>
          <button
            type="button"
            onClick={() => setSortBy('itemCount')}
            aria-pressed={sortBy === 'itemCount'}
            className={`h-8 rounded px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              sortBy === 'itemCount'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Volume
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {sorted.map((group) => (
          <article
            key={group.topic}
            className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div>
              <div className="flex items-start justify-between gap-4">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                  {group.topic}
                </h2>
                <div className="text-right shrink-0">
                  <div className="font-mono text-xl font-semibold tabular-nums text-blue-700 dark:text-blue-400">
                    {group.avgScore.toFixed(1)}
                  </div>
                  <div className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                    avg score
                  </div>
                </div>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  {group.itemCount} {group.itemCount === 1 ? 'item' : 'items'}
                </span>
                <span aria-hidden="true">·</span>
                <span>Peak {group.maxScore}/100</span>
                <span aria-hidden="true">·</span>
                <span>Avg pain {group.avgPain.toFixed(1)}/5</span>
                <span aria-hidden="true">·</span>
                <span>{group.explicitBudgetCount} explicit budget</span>
              </div>

              <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Top signal: {group.topItem.analysis.problemSummary}
              </p>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800/80">
              <span className="text-xs text-slate-500 dark:text-slate-400 truncate pr-3">
                Lead buyer: {group.topItem.analysis.buyerRole}
              </span>
              <button
                type="button"
                onClick={() => onDrillDownTopic(group.topic)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                <span>Filter {group.itemCount} items</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

import { useState } from 'react';
import type { TopicSummary } from '../types/opportunity';

interface TopicViewProps {
  topics: TopicSummary[];
  onDrillDownTopic: (topic: string) => void;
}

function capitalizeFirst(str: string): string {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function TopicView({ topics, onDrillDownTopic }: TopicViewProps) {
  const [sortBy, setSortBy] = useState<'avgScore' | 'itemCount'>('avgScore');

  const sorted = [...topics].sort((a, b) =>
    sortBy === 'itemCount'
      ? b.itemCount - a.itemCount || b.avgScore - a.avgScore
      : b.avgScore - a.avgScore || b.itemCount - a.itemCount,
  );

  return (
    <section aria-label="Recurring problem topics" className="w-full">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-4 pb-3">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 className="text-lg font-semibold tracking-[-0.015em] text-[#000000]">
            Topics
          </h2>
          <p className="text-xs text-[#6B6B6B] tabular-nums">
            {topics.length} recurring problem clusters
          </p>
        </div>

        <div
          role="group"
          aria-label="Sort topics by"
          className="flex items-center gap-4 text-xs"
        >
          <button
            type="button"
            onClick={() => setSortBy('avgScore')}
            aria-pressed={sortBy === 'avgScore'}
            className={`py-1 transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1F3BFF] ${
              sortBy === 'avgScore'
                ? 'font-semibold text-[#000000] underline decoration-[#1F3BFF] decoration-2 underline-offset-4'
                : 'text-[#6B6B6B] hover:text-[#000000]'
            }`}
          >
            Average score
          </button>
          <button
            type="button"
            onClick={() => setSortBy('itemCount')}
            aria-pressed={sortBy === 'itemCount'}
            className={`py-1 transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1F3BFF] ${
              sortBy === 'itemCount'
                ? 'font-semibold text-[#000000] underline decoration-[#1F3BFF] decoration-2 underline-offset-4'
                : 'text-[#6B6B6B] hover:text-[#000000]'
            }`}
          >
            Volume
          </button>
        </div>
      </div>

      <ul className="index-list border-t border-b border-[#E4E4E4] divide-y divide-[#E4E4E4]">
        {sorted.map((group) => {
          const isHighAvg = group.avgScore >= 85;
          return (
            <li
              key={group.topic}
              className="index-row grid grid-cols-12 items-baseline gap-x-3 gap-y-2 py-6 sm:gap-x-6 sm:py-8"
            >
              <div className="col-span-12 min-w-0 lg:col-span-8">
                <button
                  type="button"
                  onClick={() => onDrillDownTopic(group.topic)}
                  className="max-w-full break-words text-left text-[clamp(1.65rem,3.3vw,3.1rem)] font-semibold leading-[1.04] tracking-[-0.025em] text-[#000000] transition-colors duration-150 hover:text-[#1F3BFF] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1F3BFF]"
                >
                  {capitalizeFirst(group.topic)}
                </button>
              </div>

              <div className="col-span-6 text-sm tabular-nums text-[#000000] lg:col-span-2">
                {group.itemCount} {group.itemCount === 1 ? 'problem' : 'problems'}
              </div>

              <div className="col-span-6 text-right text-sm tabular-nums lg:col-span-2">
                <span
                  className={`font-semibold ${
                    isHighAvg ? 'text-[#1F3BFF]' : 'text-[#000000]'
                  }`}
                >
                  Avg {group.avgScore.toFixed(1)}
                </span>
                <span className="ml-3 text-xs text-[#6B6B6B]">
                  Peak {group.maxScore}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

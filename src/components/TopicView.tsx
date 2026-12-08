import React, { useState } from 'react';
import type { TopicSummary } from '../types/opportunity';
import { formatSentenceCaseWithAcronyms } from '../lib/normalize';

interface TopicViewProps {
  topics: TopicSummary[];
  onDrillDownTopic: (topic: string) => void;
}

export const TopicView: React.FC<TopicViewProps> = ({ topics, onDrillDownTopic }) => {
  const [sortBy, setSortBy] = useState<'avgScore' | 'itemCount'>('avgScore');

  const sorted = [...topics].sort((a, b) =>
    sortBy === 'itemCount'
      ? b.itemCount - a.itemCount || b.avgScore - a.avgScore
      : b.avgScore - a.avgScore || b.itemCount - a.itemCount,
  );

  return (
    <section aria-label="Recurring problem topics" className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 py-10">
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-4 border-b border-[#0E1438]/10 pb-4">
        <div>
          <h2
            className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0E1438]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Problem Topics
          </h2>
          <p className="text-xs text-[#0E1438]/60 mt-1 tabular-nums">
            {topics.length} recurring problem clusters identified from organizational discussions
          </p>
        </div>

        <div role="group" aria-label="Sort topics by" className="flex items-center gap-4 text-xs">
          <button
            type="button"
            onClick={() => setSortBy('avgScore')}
            aria-pressed={sortBy === 'avgScore'}
            className={`py-1 transition-colors cursor-pointer ${
              sortBy === 'avgScore'
                ? 'font-bold text-[#1F3BFF] underline decoration-[#1F3BFF] underline-offset-4'
                : 'text-[#0E1438]/60 hover:text-[#0E1438]'
            }`}
          >
            Average score
          </button>
          <button
            type="button"
            onClick={() => setSortBy('itemCount')}
            aria-pressed={sortBy === 'itemCount'}
            className={`py-1 transition-colors cursor-pointer ${
              sortBy === 'itemCount'
                ? 'font-bold text-[#1F3BFF] underline decoration-[#1F3BFF] underline-offset-4'
                : 'text-[#0E1438]/60 hover:text-[#0E1438]'
            }`}
          >
            Problem volume
          </button>
        </div>
      </div>

      <div className="divide-y divide-[#0E1438]/10 bg-white border border-[#0E1438]/10">
        {sorted.map((group) => {
          return (
            <div
              key={group.topic}
              onClick={() => onDrillDownTopic(group.topic)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onDrillDownTopic(group.topic)}
              }}
              className="group p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer hover:bg-[#ECEEF6] transition-colors focus:outline-none"
            >
              <div className="flex-1 min-w-0">
                <span className="text-lg sm:text-2xl font-bold tracking-tight text-[#0E1438] group-hover:text-[#1F3BFF] transition-colors block">
                  {formatSentenceCaseWithAcronyms(group.topic)}
                </span>
                <span className="text-xs text-[#0E1438]/60 mt-1 block">
                  Filter index by this topic
                </span>
              </div>

              <div className="flex items-center gap-6 sm:gap-10 shrink-0 text-sm">
                <div className="text-right">
                  <span className="text-xs text-[#0E1438]/50 block">Volume</span>
                  <span className="font-bold tabular-nums text-[#0E1438]">
                    {group.itemCount} {group.itemCount === 1 ? 'problem' : 'problems'}
                  </span>
                </div>

                <div className="text-right">
                  <span className="text-xs text-[#0E1438]/50 block">Avg Score</span>
                  <span className="font-extrabold tabular-nums text-[#1F3BFF]">
                    {group.avgScore.toFixed(1)}
                  </span>
                </div>

                <div className="text-right">
                  <span className="text-xs text-[#0E1438]/50 block">Peak</span>
                  <span className="font-extrabold tabular-nums text-[#0E1438]">
                    {group.maxScore}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};

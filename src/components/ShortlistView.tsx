import React, { useState } from 'react';
import type { NormalizedItem } from '../lib/normalize';
import { buildBriefClipboardText } from '../lib/normalize';

interface ShortlistViewProps {
  items: NormalizedItem[];
  onRemoveFromShortlist: (id: string) => void;
  onOpenBrief: (item: NormalizedItem) => void;
  onReturnToBoard: () => void;
}

export const ShortlistView: React.FC<ShortlistViewProps> = ({
  items,
  onRemoveFromShortlist,
  onOpenBrief,
  onReturnToBoard,
}) => {
  const [allCopied, setAllCopied] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopyAll = async () => {
    if (items.length === 0) return;
    const combined = items
      .map((item, idx) => `=== PROBLEM #${idx + 1} (SCORE: ${item.score}) ===\n${buildBriefClipboardText(item)}`)
      .join('\n\n----------------------------------------\n\n');

    try {
      await navigator.clipboard.writeText(combined);
      setAllCopied(true);
      setTimeout(() => setAllCopied(false), 2200);
    } catch {
      // ignore
    }
  };

  const handleCopyOne = async (e: React.MouseEvent, item: NormalizedItem) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(buildBriefClipboardText(item));
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <section aria-label="Shortlisted problems" className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 py-10">
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-4 border-b border-[#0E1438]/10 pb-4">
        <div>
          <h2
            className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0E1438]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Saved Shortlist
          </h2>
          <p className="text-xs text-[#0E1438]/60 mt-1 tabular-nums">
            {items.length} problems saved for analysis
          </p>
        </div>

        <div className="flex items-center gap-3">
          {items.length > 0 && (
            <button
              type="button"
              onClick={handleCopyAll}
              className={`px-4 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                allCopied
                  ? 'bg-[#1F3BFF] text-white'
                  : 'bg-[#0E1438] text-white hover:bg-[#1F3BFF]'
              }`}
            >
              {allCopied ? 'All briefs copied to clipboard' : 'Copy all briefs'}
            </button>
          )}

          <button
            type="button"
            onClick={onReturnToBoard}
            className="px-3 py-2 text-xs font-semibold border border-[#0E1438]/20 bg-white text-[#0E1438] hover:border-[#0E1438] cursor-pointer"
          >
            ← Back to problems
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="py-20 px-6 text-center bg-white border border-[#0E1438]/10 my-6">
          <h3 className="text-lg font-bold text-[#0E1438] mb-2">Your shortlist is empty</h3>
          <p className="text-sm text-[#0E1438]/60 max-w-md mx-auto mb-6">
            Bookmark problems in the index or hero to save high-pain opportunities with verified buyer roles here.
          </p>
          <button
            type="button"
            onClick={onReturnToBoard}
            className="px-5 py-2.5 bg-[#1F3BFF] text-white text-xs font-semibold cursor-pointer hover:bg-blue-700"
          >
            Browse problem index
          </button>
        </div>
      ) : (
        <div className="divide-y divide-[#0E1438]/10 bg-white border border-[#0E1438]/10">
          {items.map((item) => {
            const pain = Math.max(1, Math.min(5, Math.round(item.analysis?.painSeverity || 3)));
            const isCopied = copiedId === item.id;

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
                className="group p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer hover:bg-[#ECEEF6] transition-colors focus:outline-none"
              >
                <div className="flex items-start gap-4 sm:gap-6 flex-1 min-w-0">
                  <div className="flex flex-col items-center shrink-0 w-12 sm:w-14">
                    <span
                      className="text-2xl sm:text-3xl font-black tabular-nums text-[#0E1438] leading-none"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {item.score}
                    </span>
                    <div className="flex items-center gap-0.5 mt-2" aria-label={`Pain ${pain} of 5`}>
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

                  <div className="flex-1 min-w-0">
                    <p className="font-newsreader text-base sm:text-lg text-[#0E1438] leading-snug line-clamp-2 group-hover:text-[#1F3BFF] transition-colors">
                      {item.analysis?.problemSummary || item.title}
                    </p>
                    <div className="flex items-center flex-wrap gap-2 text-xs text-[#0E1438]/60 mt-1.5 font-medium">
                      <span className="text-[#0E1438] font-semibold">{item.formattedTopic}</span>
                      <span>·</span>
                      <span>{item.primaryBuyerRole}</span>
                      <span>·</span>
                      <span>{item.budgetLabel}</span>
                      <span>·</span>
                      <span>{item.sourceName}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                  <button
                    type="button"
                    onClick={(e) => handleCopyOne(e, item)}
                    className="px-2.5 py-1 text-xs border border-[#0E1438]/20 bg-white text-[#0E1438] hover:border-[#0E1438] cursor-pointer"
                  >
                    {isCopied ? 'Copied' : 'Copy'}
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveFromShortlist(item.id);
                    }}
                    title="Remove from shortlist"
                    className="px-2.5 py-1 text-xs border border-[#FF3D2E] text-[#FF3D2E] hover:bg-[#FF3D2E] hover:text-white transition-colors cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

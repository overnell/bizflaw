import { useEffect, useRef, useState } from 'react';
import type { OpportunityItem } from '../types/opportunity';
import {
  buildBriefSeed,
  formatSourceLabel,
  formatWhitespaceLabel,
} from '../utils/radarLogic';

interface DetailDrawerProps {
  item: OpportunityItem | null;
  originRect: DOMRect | null;
  isStarred: boolean;
  onToggleShortlist: (id: string) => void;
  onClose: () => void;
}

function formatIsoDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function capitalizeWord(str: string): string {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function DetailDrawer({
  item,
  originRect,
  isStarred,
  onToggleShortlist,
  onClose,
}: DetailDrawerProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
    if (!item) return;

    closeBtnRef.current?.focus();

    const panel = panelRef.current;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (panel && !reducedMotion && typeof panel.animate === 'function') {
      const panelRect = panel.getBoundingClientRect();
      let startClip = 'inset(0px 0px 0px 100%)';
      if (originRect) {
        const top = Math.max(0, Math.round(originRect.top - panelRect.top));
        const bottom = Math.max(0, Math.round(panelRect.bottom - originRect.bottom));
        const left = Math.max(0, Math.round(originRect.left - panelRect.left));
        startClip = `inset(${top}px 0px ${bottom}px ${left}px)`;
      }
      panel.animate(
        [
          { clipPath: startClip },
          { clipPath: 'inset(0px 0px 0px 0px)' },
        ],
        {
          duration: 220,
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
        },
      );
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [item, originRect, onClose]);

  if (!item) return null;

  const sourceLabel = formatSourceLabel(item.source);
  const isHighScore = item.status === 'scored' && item.score >= 85;

  async function handleCopy() {
    if (!item) return;
    try {
      await navigator.clipboard.writeText(buildBriefSeed(item));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-[#000000]/25"
        aria-hidden="true"
        onClick={onClose}
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
        className="relative z-10 flex h-full w-full max-w-2xl flex-col border-l border-[#E4E4E4] bg-[#FFFFFF]"
      >
        <div className="flex items-start justify-between gap-6 border-b border-[#E4E4E4] px-6 py-6 sm:px-8">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-[#6B6B6B]">
              <span className="font-medium text-[#000000]">
                {capitalizeWord(item.analysis.topic)}
              </span>
              <span>{item.sourceDetail.replace(/\s*·\s*/g, ' / ')}</span>
              <span>{formatIsoDate(item.postedAt)}</span>
            </div>
            <h2
              id="drawer-title"
              className="mt-2 max-w-[60ch] text-xl font-semibold leading-snug tracking-[-0.02em] text-[#000000] sm:text-2xl"
            >
              {item.title}
            </h2>
          </div>

          <div className="flex shrink-0 items-start gap-5">
            <span
              className={`text-4xl font-bold leading-none tracking-[-0.03em] tabular-nums sm:text-5xl ${
                isHighScore ? 'text-[#1F3BFF]' : 'text-[#000000]'
              }`}
            >
              {item.score}
            </span>

            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close detail panel"
              className="h-9 border border-[#E4E4E4] bg-[#FFFFFF] px-3 text-xs font-medium text-[#000000] transition-colors duration-150 hover:border-[#000000] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F3BFF]"
            >
              Close
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-b border-[#E4E4E4] px-6 py-3.5 sm:px-8">
          <button
            type="button"
            onClick={handleCopy}
            className="h-9 bg-[#000000] px-4 text-xs font-medium text-[#FFFFFF] transition-colors duration-150 hover:bg-[#1F3BFF] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F3BFF]"
          >
            {copied ? 'Copied brief seed' : 'Copy brief seed'}
          </button>

          <button
            type="button"
            onClick={() => onToggleShortlist(item.id)}
            aria-pressed={isStarred}
            className={`h-9 border px-4 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F3BFF] ${
              isStarred
                ? 'border-[#1F3BFF] text-[#1F3BFF]'
                : 'border-[#E4E4E4] text-[#000000] hover:border-[#000000]'
            }`}
          >
            {isStarred ? 'Shortlisted' : 'Add to Shortlist'}
          </button>

          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center border border-[#E4E4E4] px-4 text-xs font-medium text-[#000000] transition-colors duration-150 hover:border-[#000000] whitespace-nowrap shrink-0 sm:ml-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F3BFF]"
          >
            Open on {sourceLabel}
          </a>
        </div>

        <div className="flex-1 space-y-7 overflow-y-auto px-6 py-7 sm:px-8">
          <section>
            <h3 className="text-xs font-medium text-[#6B6B6B]">
              Problem summary
            </h3>
            <p className="mt-2 max-w-[65ch] text-[15px] leading-relaxed text-[#000000]">
              {item.analysis.problemSummary}
            </p>
          </section>

          {item.marketRealityCheck && (
            <section className="border-t border-[#E4E4E4] pt-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-xs font-medium text-[#6B6B6B]">
                  Market reality check
                </h3>
                <span className="text-sm font-semibold text-[#1F3BFF]">
                  {formatWhitespaceLabel(
                    item.marketRealityCheck.whitespaceVerdict,
                  )}
                </span>
              </div>
              <dl className="mt-4 space-y-4 text-sm">
                <div>
                  <dt className="text-xs text-[#6B6B6B]">
                    Existing competitors & pricing
                  </dt>
                  <dd className="mt-1 max-w-[65ch] leading-relaxed text-[#000000]">
                    {item.marketRealityCheck.existingCompetitors}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#6B6B6B]">
                    Pricing cliff or feature gap
                  </dt>
                  <dd className="mt-1 max-w-[65ch] leading-relaxed text-[#000000]">
                    {item.marketRealityCheck.pricingCliffGap}
                  </dd>
                </div>
              </dl>
              {item.marketRealityCheck.sourceUrls &&
                item.marketRealityCheck.sourceUrls.length > 0 && (
                  <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6B6B6B]">
                    <span>Sources:</span>
                    {item.marketRealityCheck.sourceUrls.map((sourceUrl, idx) => (
                      <a
                        key={sourceUrl}
                        href={sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#000000] underline decoration-[#E4E4E4] underline-offset-4 hover:decoration-[#000000]"
                      >
                        Source {idx + 1}
                      </a>
                    ))}
                    <span className="tabular-nums">
                      checked {formatIsoDate(item.marketRealityCheck.checkedAt)}
                    </span>
                  </div>
                )}
            </section>
          )}

          <section className="border-t border-[#E4E4E4] pt-6">
            <h3 className="text-xs font-medium text-[#6B6B6B]">
              Buyer & commercial signals
            </h3>
            <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              <div className="border-b border-[#E4E4E4] pb-2.5">
                <dt className="text-xs text-[#6B6B6B]">Economic buyer role</dt>
                <dd className="mt-0.5 font-medium text-[#000000]">
                  {item.analysis.buyerRole}
                </dd>
              </div>
              <div className="border-b border-[#E4E4E4] pb-2.5">
                <dt className="text-xs text-[#6B6B6B]">Affected operator role</dt>
                <dd className="mt-0.5 font-medium text-[#000000]">
                  {item.analysis.affectedRole}
                </dd>
              </div>
              <div className="border-b border-[#E4E4E4] pb-2.5">
                <dt className="text-xs text-[#6B6B6B]">Organization size signal</dt>
                <dd className="mt-0.5 font-medium text-[#000000]">
                  {capitalizeWord(item.analysis.orgSizeSignal)}
                </dd>
              </div>
              <div className="border-b border-[#E4E4E4] pb-2.5">
                <dt className="text-xs text-[#6B6B6B]">Budget signal</dt>
                <dd className="mt-0.5 font-medium text-[#000000]">
                  {capitalizeWord(item.analysis.budgetSignal)}
                </dd>
              </div>
              <div className="border-b border-[#E4E4E4] pb-2.5">
                <dt className="text-xs text-[#6B6B6B]">Pain severity</dt>
                <dd className="mt-0.5 font-medium tabular-nums text-[#000000]">
                  {item.analysis.painSeverity} / 5
                </dd>
              </div>
              <div className="border-b border-[#E4E4E4] pb-2.5">
                <dt className="text-xs text-[#6B6B6B]">Confidence & status</dt>
                <dd className="mt-0.5 font-medium tabular-nums text-[#000000]">
                  {Math.round(item.analysis.confidence * 100)}% ({item.status}
                  {item.scoredBy ? `, ${item.scoredBy}` : ''})
                </dd>
              </div>
            </dl>
          </section>

          <section className="border-t border-[#E4E4E4] pt-6">
            <h3 className="text-xs font-medium text-[#6B6B6B]">
              Existing workaround
            </h3>
            <p className="mt-2 max-w-[65ch] text-sm leading-relaxed text-[#000000]">
              {item.analysis.existingWorkaround}
            </p>
          </section>

          <section className="border-t border-[#E4E4E4] pt-6">
            <h3 className="text-xs font-medium text-[#6B6B6B]">
              Consulting & product angle
            </h3>
            <p className="mt-2 max-w-[65ch] text-sm leading-relaxed text-[#000000]">
              {item.analysis.consultingAngle}
            </p>
            {(item.analysis.productIdea || item.analysis.targetPrice) && (
              <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-3 border-t border-[#E4E4E4] pt-4 text-sm sm:grid-cols-3">
                {item.analysis.productIdea && (
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-[#6B6B6B]">
                      Standalone product idea
                    </dt>
                    <dd className="mt-0.5 font-medium text-[#000000]">
                      {item.analysis.productIdea}
                    </dd>
                  </div>
                )}
                {item.analysis.targetPrice && (
                  <div>
                    <dt className="text-xs text-[#6B6B6B]">
                      Target price band
                    </dt>
                    <dd className="mt-0.5 font-medium tabular-nums text-[#000000]">
                      {item.analysis.targetPrice}
                    </dd>
                  </div>
                )}
              </dl>
            )}
          </section>

          <section className="border-t border-[#E4E4E4] pt-6">
            <h3 className="text-xs font-medium text-[#6B6B6B]">
              Shortened source excerpt
            </h3>
            <blockquote className="mt-2 max-w-[65ch] border-t border-b border-[#E4E4E4] py-4 text-sm leading-relaxed text-[#000000]">
              “{item.excerpt}”
            </blockquote>
            <p className="mt-2.5 max-w-[65ch] text-xs text-[#6B6B6B]">
              Shortened excerpt from{' '}
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#000000] underline decoration-[#E4E4E4] underline-offset-4 hover:decoration-[#000000]"
              >
                {item.sourceDetail.replace(/\s*·\s*/g, ' / ')}
              </a>{' '}
              (posted {formatIsoDate(item.postedAt)}, collected{' '}
              {formatIsoDate(item.collectedAt)}). Original discussion content belongs to its authors.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, Star, X } from 'lucide-react';
import type { OpportunityItem, WhitespaceVerdict } from '../types/opportunity';
import {
  buildBriefSeed,
  formatSourceLabel,
  formatWhitespaceLabel,
} from '../utils/radarLogic';

interface DetailDrawerProps {
  item: OpportunityItem | null;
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

function getVerdictColorClass(verdict: WhitespaceVerdict): string {
  switch (verdict) {
    case 'whitespace':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'underserved':
      return 'text-blue-700 dark:text-blue-400';
    case 'crowded':
      return 'text-amber-700 dark:text-amber-400';
  }
}

export function DetailDrawer({
  item,
  isStarred,
  onToggleShortlist,
  onClose,
}: DetailDrawerProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
    if (!item) return;

    closeBtnRef.current?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const sourceLabel = formatSourceLabel(item.source);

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
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
        aria-hidden="true"
        onClick={onClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
        className="relative z-10 flex h-full w-full max-w-2xl flex-col border-l border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium text-blue-700 dark:text-blue-400">
                {item.analysis.topic}
              </span>
              <span aria-hidden="true">·</span>
              <span>{item.sourceDetail}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">Score {item.score}/100</span>
            </div>
            <h2
              id="drawer-title"
              className="mt-1.5 font-display text-lg font-semibold leading-snug text-slate-900 dark:text-slate-50"
            >
              {item.title}
            </h2>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close detail drawer"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-6 py-3 dark:border-slate-800 dark:bg-slate-950/60">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-blue-700 px-3.5 text-xs font-medium text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copied brief seed</span>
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
            className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isStarred
                ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Star
              className={`h-3.5 w-3.5 ${
                isStarred ? 'fill-amber-500 text-amber-500' : ''
              }`}
              aria-hidden="true"
            />
            <span>{isStarred ? 'Shortlisted' : 'Add to Shortlist'}</span>
          </button>

          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 sm:ml-auto"
          >
            <span>Open on {sourceLabel}</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
          <section>
            <h3 className="font-display text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">
              Problem summary
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
              {item.analysis.problemSummary}
            </p>
          </section>

          <section className="border-t border-slate-200 pt-5 dark:border-slate-800">
            <h3 className="font-display text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">
              Buyer & commercial signals
            </h3>
            <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              <div className="border-b border-slate-100 pb-2 dark:border-slate-800/80">
                <dt className="text-xs text-slate-500 dark:text-slate-400">
                  Economic buyer role
                </dt>
                <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                  {item.analysis.buyerRole}
                </dd>
              </div>
              <div className="border-b border-slate-100 pb-2 dark:border-slate-800/80">
                <dt className="text-xs text-slate-500 dark:text-slate-400">
                  Affected operator role
                </dt>
                <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                  {item.analysis.affectedRole}
                </dd>
              </div>
              <div className="border-b border-slate-100 pb-2 dark:border-slate-800/80">
                <dt className="text-xs text-slate-500 dark:text-slate-400">
                  Organization size signal
                </dt>
                <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                  {capitalizeWord(item.analysis.orgSizeSignal)}
                </dd>
              </div>
              <div className="border-b border-slate-100 pb-2 dark:border-slate-800/80">
                <dt className="text-xs text-slate-500 dark:text-slate-400">
                  Budget signal
                </dt>
                <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                  {capitalizeWord(item.analysis.budgetSignal)}
                </dd>
              </div>
              <div className="border-b border-slate-100 pb-2 dark:border-slate-800/80">
                <dt className="text-xs text-slate-500 dark:text-slate-400">
                  Pain severity
                </dt>
                <dd className="mt-0.5 font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                  {item.analysis.painSeverity} / 5
                </dd>
              </div>
              <div className="border-b border-slate-100 pb-2 dark:border-slate-800/80">
                <dt className="text-xs text-slate-500 dark:text-slate-400">
                  Analysis confidence & status
                </dt>
                <dd className="mt-0.5 font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                  {Math.round(item.analysis.confidence * 100)}% ({item.status}
                  {item.scoredBy ? ` · ${item.scoredBy}` : ''})
                </dd>
              </div>
            </dl>
          </section>

          <section className="border-t border-slate-200 pt-5 dark:border-slate-800">
            <h3 className="font-display text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">
              Existing workaround
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {item.analysis.existingWorkaround}
            </p>
          </section>

          <section className="border-t border-slate-200 pt-5 dark:border-slate-800">
            <h3 className="font-display text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">
              Consulting & build angle
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-900 dark:text-slate-100">
              {item.analysis.consultingAngle}
            </p>
            {(item.analysis.productIdea || item.analysis.targetPrice) && (
              <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 rounded-md border border-slate-200 bg-slate-50 p-3.5 text-sm sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-950">
                {item.analysis.productIdea && (
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-slate-500 dark:text-slate-400">
                      Standalone product idea
                    </dt>
                    <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                      {item.analysis.productIdea}
                    </dd>
                  </div>
                )}
                {item.analysis.targetPrice && (
                  <div>
                    <dt className="text-xs text-slate-500 dark:text-slate-400">
                      Target price band
                    </dt>
                    <dd className="mt-0.5 font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                      {item.analysis.targetPrice}
                    </dd>
                  </div>
                )}
              </dl>
            )}
          </section>

          {item.marketRealityCheck && (
            <section className="border-t border-slate-200 pt-5 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">
                  Competitor & pricing reality check
                </h3>
                <span
                  className={`text-xs font-semibold ${getVerdictColorClass(
                    item.marketRealityCheck.whitespaceVerdict,
                  )}`}
                >
                  {formatWhitespaceLabel(item.marketRealityCheck.whitespaceVerdict)}
                </span>
              </div>
              <dl className="mt-3 space-y-3 text-sm">
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">
                    Existing solutions & pricing
                  </dt>
                  <dd className="mt-0.5 leading-relaxed text-slate-800 dark:text-slate-200">
                    {item.marketRealityCheck.existingCompetitors}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">
                    Pricing cliff or feature gap
                  </dt>
                  <dd className="mt-0.5 leading-relaxed text-slate-800 dark:text-slate-200">
                    {item.marketRealityCheck.pricingCliffGap}
                  </dd>
                </div>
              </dl>
              {item.marketRealityCheck.sourceUrls &&
                item.marketRealityCheck.sourceUrls.length > 0 && (
                  <div className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                    <span>Grounded sources: </span>
                    {item.marketRealityCheck.sourceUrls.map((sourceUrl, idx) => (
                      <span key={sourceUrl}>
                        {idx > 0 && ' · '}
                        <a
                          href={sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline hover:text-slate-800 dark:hover:text-slate-200"
                        >
                          Source {idx + 1}
                        </a>
                      </span>
                    ))}
                    <span className="ml-2 font-mono text-[11px] text-slate-400 dark:text-slate-500">
                      (checked {formatIsoDate(item.marketRealityCheck.checkedAt)})
                    </span>
                  </div>
                )}
            </section>
          )}

          <section className="border-t border-slate-200 pt-5 dark:border-slate-800">
            <h3 className="font-display text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">
              Shortened source excerpt
            </h3>
            <blockquote className="mt-2 rounded-md border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
              “{item.excerpt}”
            </blockquote>
            <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
              Attribution: Shortened excerpt from{' '}
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-slate-800 dark:hover:text-slate-200"
              >
                {item.sourceDetail}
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

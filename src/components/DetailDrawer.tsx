import React, { useEffect, useRef, useState } from 'react';
import type { NormalizedItem } from '../lib/normalize';
import { buildBriefClipboardText } from '../lib/normalize';

interface DetailDrawerProps {
  item: NormalizedItem | null;
  isStarred: boolean;
  onToggleShortlist: (id: string) => void;
  onClose: () => void;
  triggerElement?: HTMLElement | null;
}

export const DetailDrawer: React.FC<DetailDrawerProps> = ({
  item,
  isStarred,
  onToggleShortlist,
  onClose,
  triggerElement,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
    if (!item) return;

    // Focus initial element
    closeBtnRef.current?.focus();

    // Trap focus and handle Escape
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === 'Tab' && panelRef.current) {
        const focusable = panelRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        );
        if (focusable.length === 0) return;

        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      // Restore focus to triggering row
      if (triggerElement) {
        triggerElement.focus();
      }
    };
  }, [item, onClose, triggerElement]);

  if (!item) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildBriefClipboardText(item));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  const pain = Math.max(1, Math.min(5, Math.round(item.analysis?.painSeverity || 3)));

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[#0E1438]/40 backdrop-blur-xs transition-opacity"
        aria-hidden="true"
        onClick={onClose}
      />

      {/* Drawer Panel */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="brief-title"
        className="drawer-enter relative z-10 flex h-full w-full max-w-4xl flex-col bg-white text-[#0E1438] border-l border-[#0E1438]/15 shadow-2xl overflow-hidden"
      >
        {/* Top Bar Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#0E1438]/10 bg-[#F5F6FA] p-5 sm:p-6">
          <div className="min-w-0 flex-1">
            <div className="flex items-center flex-wrap gap-2 text-xs text-[#0E1438]/60 mb-1.5 font-medium">
              <span className="font-bold text-[#1F3BFF]">{item.formattedTopic}</span>
              <span>·</span>
              <span>{item.sourceName}</span>
              <span>·</span>
              <span className="font-mono">{item.ageShort} ago</span>
              {item.duplicateCount > 1 && (
                <span className="text-[11px] font-semibold text-[#1F3BFF] bg-[#1F3BFF]/10 px-1.5 py-0.2">
                  Seen {item.duplicateCount} times
                </span>
              )}
            </div>
            <h2
              id="brief-title"
              className="text-lg sm:text-2xl font-bold tracking-tight text-[#0E1438] leading-snug"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {item.title}
            </h2>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            {/* Score */}
            <div className="flex flex-col items-end">
              <span
                className="text-3xl sm:text-4xl font-black tabular-nums text-[#0E1438] leading-none"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {item.score}
              </span>
              <span className="text-[10px] uppercase font-semibold text-[#0E1438]/50 mt-1">
                Score
              </span>
            </div>

            {/* Close button */}
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close brief"
              className="w-9 h-9 border border-[#0E1438]/20 hover:border-[#0E1438] flex items-center justify-center text-sm font-semibold text-[#0E1438] hover:bg-white transition-colors cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#0E1438]/10 bg-white px-5 py-3 sm:px-6">
          <div className="flex items-center gap-2">
            {/* Copy brief */}
            <button
              type="button"
              onClick={handleCopy}
              className={`h-9 px-4 text-xs font-semibold cursor-pointer transition-colors ${
                copied
                  ? 'bg-[#1F3BFF] text-white'
                  : 'bg-[#0E1438] text-white hover:bg-[#1F3BFF]'
              }`}
            >
              {copied ? 'Brief copied' : 'Copy brief'}
            </button>

            {/* Save to shortlist */}
            <button
              type="button"
              onClick={() => onToggleShortlist(item.id)}
              aria-pressed={isStarred}
              className={`h-9 px-4 text-xs font-semibold border cursor-pointer transition-colors ${
                isStarred
                  ? 'bg-[#FF3D2E] border-[#FF3D2E] text-white'
                  : 'border-[#0E1438]/20 bg-white text-[#0E1438] hover:border-[#0E1438]'
              }`}
            >
              {isStarred ? 'Saved in shortlist' : 'Save to shortlist'}
            </button>
          </div>

          {/* Read original outbound link */}
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="h-9 px-3.5 border border-[#0E1438]/20 hover:border-[#0E1438] bg-white text-xs font-semibold text-[#0E1438] flex items-center gap-1.5 transition-colors"
          >
            <span>Read original on {item.sourceName}</span>
            <span aria-hidden="true">↗</span>
          </a>
        </div>

        {/* 2-Column Content Area */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 lg:p-8">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
            {/* Left Column: What people said */}
            <div className="md:col-span-5 space-y-6 md:border-r md:border-[#0E1438]/10 md:pr-6">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#0E1438]/50 mb-3">
                  What people said
                </h3>
                <blockquote className="font-newsreader text-base sm:text-lg text-[#0E1438] leading-relaxed bg-[#F5F6FA] p-4 border-l-2 border-[#1F3BFF] italic">
                  "{item.excerpt}"
                </blockquote>
              </div>

              <div className="text-xs space-y-1.5 text-[#0E1438]/70">
                <p>
                  <strong className="text-[#0E1438]">Source:</strong> {item.sourceDetail}
                </p>
                <p>
                  <strong className="text-[#0E1438]">Posted:</strong> {item.postedAt}
                </p>
                <p>
                  <strong className="text-[#0E1438]">Collected:</strong> {item.collectedAt}
                </p>
              </div>

              {/* Workaround */}
              {item.analysis?.existingWorkaround && (
                <div className="pt-4 border-t border-[#0E1438]/10">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#0E1438]/50 mb-2">
                    Current Workaround
                  </h4>
                  <p className="text-sm text-[#0E1438] leading-relaxed">
                    {item.analysis.existingWorkaround}
                  </p>
                </div>
              )}
            </div>

            {/* Right Column: Commercial Analysis & Market Reality Check */}
            <div className="md:col-span-7 space-y-6">
              {/* Problem Summary */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#0E1438]/50 mb-2">
                  Problem Analysis
                </h3>
                <p className="font-newsreader text-lg sm:text-xl text-[#0E1438] leading-snug">
                  {item.analysis?.problemSummary || item.title}
                </p>
              </div>

              {/* Commercial Signals Grid */}
              <div className="grid grid-cols-2 gap-3 p-4 bg-[#F5F6FA] text-xs">
                <div>
                  <span className="text-[#0E1438]/60 block">Primary Buyer</span>
                  <strong className="text-sm text-[#0E1438]">{item.primaryBuyerRole}</strong>
                </div>
                <div>
                  <span className="text-[#0E1438]/60 block">Full Buyer Role</span>
                  <span className="text-xs font-medium text-[#0E1438]">{item.formattedBuyerRole}</span>
                </div>
                <div>
                  <span className="text-[#0E1438]/60 block">Affected Operator</span>
                  <span className="text-xs font-medium text-[#0E1438]">{item.analysis?.affectedRole || 'Operator'}</span>
                </div>
                <div>
                  <span className="text-[#0E1438]/60 block">Target Organization</span>
                  <span className="text-xs font-medium text-[#0E1438] capitalize">{item.analysis?.orgSizeSignal || 'All sizes'}</span>
                </div>
                <div>
                  <span className="text-[#0E1438]/60 block">Budget Signal</span>
                  <span className="text-xs font-semibold text-[#0E1438]">{item.budgetLabel}</span>
                </div>
                <div>
                  <span className="text-[#0E1438]/60 block">Pain Severity</span>
                  <div className="flex items-center gap-1 mt-0.5">
                    <span className="text-sm font-bold text-[#FF3D2E]">{pain}/5</span>
                    <div className="flex gap-0.5">
                      {[1, 2, 3, 4, 5].map((lvl) => (
                        <span
                          key={lvl}
                          className={`w-1 h-2.5 ${lvl <= pain ? 'bg-[#FF3D2E]' : 'bg-[#0E1438]/15'}`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
                <div className="col-span-2 pt-2 border-t border-[#0E1438]/10 flex items-center justify-between text-[11px] text-[#0E1438]/60">
                  <span>Confidence: {Math.round((item.analysis?.confidence || 0) * 100)}%</span>
                  {item.duplicateCount > 1 && (
                    <span className="font-semibold text-[#1F3BFF]">
                      Seen {item.duplicateCount} times across discussions
                    </span>
                  )}
                </div>
              </div>

              {/* Product Spec & Idea */}
              {item.analysis?.productIdea && (
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#0E1438]/50 mb-1.5">
                    Product Specification
                  </h4>
                  <p className="text-sm text-[#0E1438] leading-relaxed">
                    {item.analysis.productIdea}
                  </p>
                  {item.analysis.targetPrice && (
                    <p className="text-xs font-semibold text-[#1F3BFF] mt-1">
                      Target pricing: {item.analysis.targetPrice}
                    </p>
                  )}
                </div>
              )}

              {/* Consulting Angle */}
              {item.analysis?.consultingAngle && (
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#0E1438]/50 mb-1.5">
                    Consulting Angle
                  </h4>
                  <p className="text-sm text-[#0E1438] leading-relaxed">
                    {item.analysis.consultingAngle}
                  </p>
                </div>
              )}

              {/* Market Reality Check */}
              <div className="pt-4 border-t border-[#0E1438]/10">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#0E1438]/50">
                    Market Reality Check
                  </h4>
                  {item.marketRealityCheck && (
                    <span
                      className={`text-xs font-bold px-2 py-0.5 ${
                        item.marketRealityCheck.whitespaceVerdict === 'underserved'
                          ? 'bg-[#FF3D2E]/10 text-[#FF3D2E]'
                          : 'bg-[#1F3BFF]/10 text-[#1F3BFF]'
                      }`}
                    >
                      {item.marketRealityCheck.whitespaceVerdict === 'underserved'
                        ? 'Underserved gap'
                        : item.marketRealityCheck.whitespaceVerdict}
                    </span>
                  )}
                </div>

                {item.marketRealityCheck ? (
                  <div className="space-y-3 bg-[#F5F6FA] p-4 text-xs">
                    <div>
                      <strong className="text-[#0E1438] block mb-0.5">Existing Competitors</strong>
                      <p className="text-[#0E1438]/80 leading-relaxed">
                        {item.marketRealityCheck.existingCompetitors}
                      </p>
                    </div>
                    <div>
                      <strong className="text-[#0E1438] block mb-0.5">Pricing & Feature Cliff</strong>
                      <p className="text-[#0E1438]/80 leading-relaxed">
                        {item.marketRealityCheck.pricingCliffGap}
                      </p>
                    </div>
                    {item.marketRealityCheck.sourceUrls && item.marketRealityCheck.sourceUrls.length > 0 && (
                      <div className="pt-2 border-t border-[#0E1438]/10 text-[11px] text-[#0E1438]/60 flex flex-wrap gap-2">
                        <span>Verified sources:</span>
                        {item.marketRealityCheck.sourceUrls.map((u, i) => (
                          <a
                            key={u}
                            href={u}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#1F3BFF] underline"
                          >
                            [{i + 1}]
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-[#0E1438]/50 italic">
                    Market not checked yet.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

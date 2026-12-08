import { useEffect, useMemo, useRef, useState } from 'react';
import type { OpportunityItem } from '../types/opportunity';
import { formatRelativeTimeLong } from '../utils/radarLogic';
import {
  clamp,
  computeHeadlineCharWeight,
  computeOdometerOffsets,
  computeStoryScrollState,
} from '../utils/storyLogic';

interface PinnedStoryProps {
  items: OpportunityItem[];
  generatedAt?: string;
  onSelectItem: (item: OpportunityItem, originRect?: DOMRect | null) => void;
  onProgressFrame?: (storyBottomPx: number, viewportHeight: number) => void;
}

const HEADLINE_LINES = [
  'Find the problems',
  'businesses pay',
  'to fix.',
];

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

interface CharBox {
  el: HTMLSpanElement;
  cx: number;
  cy: number;
}

function capitalizeFirst(str: string): string {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function PinnedStory({
  items,
  generatedAt,
  onSelectItem,
  onProgressFrame,
}: PinnedStoryProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const headlineRef = useRef<HTMLHeadingElement | null>(null);
  const charBoxesRef = useRef<CharBox[]>([]);
  const weightRafRef = useRef<number>(0);
  const scrollRafRef = useRef<number>(0);

  const hundredsStripRef = useRef<HTMLSpanElement | null>(null);
  const tensStripRef = useRef<HTMLSpanElement | null>(null);
  const onesStripRef = useRef<HTMLSpanElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);

  const [activeIndex, setActiveIndex] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  const scores = useMemo(() => items.map((item) => item.score), [items]);
  const n = items.length;
  const activeItem = items[activeIndex] ?? items[0] ?? null;

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Measure headline glyph bounding boxes for 240px pointer distance weight response
  useEffect(() => {
    const h1 = headlineRef.current;
    if (!h1 || reducedMotion) return;

    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (!finePointer) return;

    const measureChars = () => {
      if (!h1) return;
      const spans = Array.from(h1.querySelectorAll<HTMLSpanElement>('[data-hero-char]'));
      charBoxesRef.current = spans.map((el) => {
        const rect = el.getBoundingClientRect();
        return {
          el,
          cx: rect.left + rect.width / 2,
          cy: rect.top + rect.height / 2,
        };
      });
    };

    const rafMeasure = window.requestAnimationFrame(measureChars);
    window.addEventListener('resize', measureChars);
    return () => {
      window.cancelAnimationFrame(rafMeasure);
      window.removeEventListener('resize', measureChars);
      if (weightRafRef.current) window.cancelAnimationFrame(weightRafRef.current);
    };
  }, [reducedMotion, n]);

  // Native scroll-driven odometer & progress update via rAF (no scroll-jacking)
  useEffect(() => {
    if (reducedMotion || n === 0) return;

    let lastActive = -1;

    const updateFrame = () => {
      scrollRafRef.current = 0;
      const sec = sectionRef.current;
      if (!sec) return;

      const rect = sec.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      const maxTravel = Math.max(1, rect.height - vh);
      const rawProgress = clamp(-rect.top / maxTravel, 0, 1);

      const state = computeStoryScrollState(rawProgress, scores);
      const offsets = computeOdometerOffsets(state.displayScore);

      if (hundredsStripRef.current) {
        if (offsets.hundreds !== null) {
          hundredsStripRef.current.parentElement?.classList.remove('hidden');
          hundredsStripRef.current.style.transform = `translate3d(0, -${(offsets.hundreds * 100) / 11}%, 0)`;
        } else {
          hundredsStripRef.current.parentElement?.classList.add('hidden');
        }
      }
      if (tensStripRef.current) {
        tensStripRef.current.style.transform = `translate3d(0, -${(offsets.tens * 100) / 11}%, 0)`;
      }
      if (onesStripRef.current) {
        onesStripRef.current.style.transform = `translate3d(0, -${(offsets.ones * 100) / 11}%, 0)`;
      }
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${state.normalizedProgress})`;
      }

      if (state.activeIndex !== lastActive) {
        lastActive = state.activeIndex;
        setActiveIndex(state.activeIndex);
      }

      onProgressFrame?.(rect.bottom, vh);
    };

    const onScroll = () => {
      if (!scrollRafRef.current) {
        scrollRafRef.current = window.requestAnimationFrame(updateFrame);
      }
    };

    updateFrame();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (scrollRafRef.current) window.cancelAnimationFrame(scrollRafRef.current);
    };
  }, [n, reducedMotion, scores, onProgressFrame]);

  function handlePointerMove(e: React.PointerEvent<HTMLHeadingElement>) {
    if (document.hidden || reducedMotion || e.pointerType === 'touch') return;
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (!finePointer) return;

    const px = e.clientX;
    const py = e.clientY;
    if (weightRafRef.current) window.cancelAnimationFrame(weightRafRef.current);

    weightRafRef.current = window.requestAnimationFrame(() => {
      for (const box of charBoxesRef.current) {
        const dist = Math.hypot(px - box.cx, py - box.cy);
        const w = computeHeadlineCharWeight(dist, 240);
        box.el.style.setProperty('--char-wght', String(w));
      }
    });
  }

  function handlePointerLeave() {
    if (weightRafRef.current) window.cancelAnimationFrame(weightRafRef.current);
    for (const box of charBoxesRef.current) {
      box.el.style.setProperty('--char-wght', '800');
    }
  }

  function scrollToStoryIndex(idx: number) {
    const sec = sectionRef.current;
    if (!sec || n <= 1) return;
    const secTop = sec.getBoundingClientRect().top + window.scrollY;
    const maxTravel = Math.max(0, sec.offsetHeight - window.innerHeight);
    const targetY = secTop + (idx / (n - 1)) * maxTravel;
    window.scrollTo({ top: Math.round(targetY), behavior: 'smooth' });
  }

  const updatedText = generatedAt
    ? formatRelativeTimeLong(generatedAt)
    : 'recently';

  if (n === 0) {
    return (
      <section
        data-story-section
        aria-label="Introduction"
        className="w-full bg-[#1F3BFF] px-4 pt-24 pb-20 text-[#FFFFFF] sm:px-10 lg:px-14"
      >
        <div className="mx-auto max-w-[1440px]">
          <h1 className="max-w-[16ch] text-[clamp(2.4rem,6.4vw,5.5rem)] font-extrabold leading-[0.92] tracking-[-0.04em]">
            Find the problems businesses pay to fix.
          </h1>
          <p className="mt-6 max-w-[65ch] text-sm text-[#E6EAFF] sm:text-base">
            Real complaints from public forums, scored for pain, buyer and budget. Updated {updatedText}.
          </p>
        </div>
      </section>
    );
  }

  // Static stacked fallback for prefers-reduced-motion
  if (reducedMotion) {
    return (
      <section
        ref={sectionRef}
        data-story-section
        aria-label="Top scored problems"
        className="w-full bg-[#1F3BFF] px-4 pt-24 pb-24 text-[#FFFFFF] sm:px-10 lg:px-14"
      >
        <div className="mx-auto max-w-[1440px]">
          <h1 className="max-w-[14ch] text-[clamp(2.4rem,6.4vw,5.5rem)] font-extrabold leading-[0.92] tracking-[-0.04em]">
            Find the problems businesses pay to fix.
          </h1>
          <p className="mt-5 max-w-[65ch] text-sm text-[#E6EAFF] sm:text-base">
            Top {n} problems by score. Updated {updatedText}.
          </p>

          <ul className="mt-12 divide-y divide-[#FFFFFF]/25 border-t border-b border-[#FFFFFF]/25">
            {items.map((item) => {
              const priceText =
                item.analysis.targetPrice ??
                `${capitalizeFirst(item.analysis.budgetSignal)} budget`;
              return (
                <li
                  key={item.id}
                  className="grid grid-cols-12 items-baseline gap-x-4 gap-y-2 py-8"
                >
                  <div className="col-span-3 sm:col-span-2">
                    <button
                      type="button"
                      onClick={(e) =>
                        onSelectItem(item, e.currentTarget.getBoundingClientRect())
                      }
                      className="text-5xl font-black leading-none tracking-[-0.04em] tabular-nums text-[#FFFFFF] cursor-pointer sm:text-6xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FFFFFF]"
                    >
                      {item.score}
                    </button>
                  </div>
                  <div className="col-span-9 min-w-0 sm:col-span-10">
                    <button
                      type="button"
                      onClick={(e) =>
                        onSelectItem(item, e.currentTarget.getBoundingClientRect())
                      }
                      className="max-w-[60ch] text-left text-xl font-semibold leading-snug tracking-[-0.02em] text-[#FFFFFF] hover:underline cursor-pointer sm:text-2xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FFFFFF]"
                    >
                      {item.title}
                    </button>
                    <p className="mt-2 text-sm text-[#E6EAFF]">
                      {capitalizeFirst(item.analysis.topic)} / {item.analysis.buyerRole} / {priceText}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>
    );
  }

  const activePrice = activeItem
    ? activeItem.analysis.targetPrice ??
      `${capitalizeFirst(activeItem.analysis.budgetSignal)} budget`
    : '';

  const initialOffsets = computeOdometerOffsets(items[0].score);

  return (
    <section
      ref={sectionRef}
      data-story-section
      aria-label="Top scored business problems"
      style={{ height: `${(n + 1) * 100}vh` }}
      className="relative w-full bg-[#1F3BFF] text-[#FFFFFF]"
    >
      {/* Screen reader full list + polite live announcement of active problem */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {activeItem
          ? `Problem ${activeIndex + 1} of ${n}: Score ${activeItem.score}. ${activeItem.title}. Topic: ${activeItem.analysis.topic}. Buyer: ${activeItem.analysis.buyerRole}. ${activePrice}.`
          : ''}
      </div>
      <ol className="sr-only">
        {items.map((item) => (
          <li key={`sr-${item.id}`}>
            <button type="button" onClick={() => onSelectItem(item, null)}>
              Score {item.score}: {item.title}
            </button>
          </li>
        ))}
      </ol>

      <div className="sticky top-0 flex h-[100dvh] w-full flex-col justify-between overflow-hidden px-4 pt-16 pb-16 sm:px-10 sm:pt-24 sm:pb-20 lg:px-14">
        <div className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-12 items-end gap-x-4 gap-y-6 pb-4 sm:items-center sm:gap-x-8">
          {/* Left fixed headline */}
          <div className="col-span-12 min-w-0 lg:col-span-5 lg:self-start lg:pt-8">
            <h1
              ref={headlineRef}
              aria-label="Find the problems businesses pay to fix."
              onPointerMove={handlePointerMove}
              onPointerLeave={handlePointerLeave}
              className="text-[clamp(2.45rem,5.2vw,5.4rem)] font-extrabold leading-[0.96] tracking-[-0.04em] text-[#FFFFFF] select-none sm:select-auto"
            >
              {HEADLINE_LINES.map((line, lineIdx) => (
                <span
                  key={line}
                  aria-hidden="true"
                  className={`story-line-reveal ${
                    lineIdx === 1
                      ? 'story-line-delay-1'
                      : lineIdx === 2
                        ? 'story-line-delay-2'
                        : ''
                  }`}
                >
                  {line.split(' ').map((word, wordIdx, arr) => (
                    <span
                      key={`${word}-${wordIdx}`}
                      className="inline-block whitespace-nowrap"
                    >
                      {word.split('').map((ch, charIdx) => (
                        <span
                          key={`${ch}-${charIdx}`}
                          data-hero-char
                          className="story-char"
                        >
                          {ch}
                        </span>
                      ))}
                      {wordIdx < arr.length - 1 ? '\u00A0' : ''}
                    </span>
                  ))}
                </span>
              ))}
            </h1>

            <p className="mt-4 max-w-[44ch] text-xs leading-relaxed text-[#E6EAFF] sm:mt-6 sm:text-sm">
              Top {n} problems by score from public forums. Updated {updatedText}. Scroll to step through each signal.
            </p>
          </div>

          {/* Right/center dominant giant odometer + active problem */}
          <div className="col-span-12 min-w-0 lg:col-span-7">
            {activeItem && (
              <div className="flex flex-col items-start">
                <button
                  type="button"
                  data-cursor="Open"
                  onClick={(e) =>
                    onSelectItem(activeItem, e.currentTarget.getBoundingClientRect())
                  }
                  aria-label={`Open details for score ${activeItem.score}: ${activeItem.title}`}
                  className="group cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-6 focus-visible:outline-[#FFFFFF]"
                >
                  <span
                    aria-hidden="true"
                    className="inline-flex items-baseline text-[clamp(9.25rem,25vw,27rem)] font-black leading-[1.02] tracking-[-0.05em] tabular-nums text-[#FFFFFF]"
                  >
                    <span
                      className={`odometer-window ${
                        initialOffsets.hundreds === null ? 'hidden' : ''
                      }`}
                    >
                      <span
                        ref={hundredsStripRef}
                        className="odometer-strip"
                        style={{
                          transform: `translate3d(0, -${((initialOffsets.hundreds ?? 0) * 100) / 11}%, 0)`,
                        }}
                      >
                        {DIGITS.map((d, i) => (
                          <span key={i} className="odometer-digit">
                            {d}
                          </span>
                        ))}
                      </span>
                    </span>
                    <span className="odometer-window">
                      <span
                        ref={tensStripRef}
                        className="odometer-strip"
                        style={{
                          transform: `translate3d(0, -${(initialOffsets.tens * 100) / 11}%, 0)`,
                        }}
                      >
                        {DIGITS.map((d, i) => (
                          <span key={i} className="odometer-digit">
                            {d}
                          </span>
                        ))}
                      </span>
                    </span>
                    <span className="odometer-window">
                      <span
                        ref={onesStripRef}
                        className="odometer-strip"
                        style={{
                          transform: `translate3d(0, -${(initialOffsets.ones * 100) / 11}%, 0)`,
                        }}
                      >
                        {DIGITS.map((d, i) => (
                          <span key={i} className="odometer-digit">
                            {d}
                          </span>
                        ))}
                      </span>
                    </span>
                  </span>
                </button>

                <div key={activeItem.id} className="mt-4 w-full sm:mt-6">
                  <button
                    type="button"
                    data-cursor="Open"
                    onClick={(e) =>
                      onSelectItem(activeItem, e.currentTarget.getBoundingClientRect())
                    }
                    className="story-swap-reveal block max-w-[34ch] cursor-pointer text-left text-xl font-semibold leading-[1.15] tracking-[-0.02em] text-[#FFFFFF] hover:underline hover:decoration-[#FFFFFF] hover:underline-offset-4 sm:text-3xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FFFFFF]"
                  >
                    {activeItem.title}
                  </button>

                  <div className="story-swap-reveal story-swap-delay mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-1 text-xs text-[#E6EAFF] sm:text-sm">
                    <span className="font-medium text-[#FFFFFF]">
                      {capitalizeFirst(activeItem.analysis.topic)}
                    </span>
                    <span>{activeItem.analysis.buyerRole}</span>
                    <span className="tabular-nums">{activePrice}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bottom thin progress line with N interactive ticks */}
        <div className="mx-auto w-full max-w-[1440px]">
          <div className="relative flex h-6 w-full items-center">
            <div className="relative h-[1px] w-full bg-[#FFFFFF]/25">
              <div
                ref={progressBarRef}
                className="h-[2px] w-full origin-left bg-[#FFFFFF]"
                style={{ transform: 'scaleX(0)' }}
              />
            </div>
            <div className="absolute inset-0 flex items-center justify-between">
              {items.map((item, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => scrollToStoryIndex(idx)}
                    aria-label={`Jump to problem ${idx + 1}: ${item.title}`}
                    aria-current={isActive ? 'step' : undefined}
                    className="group relative flex h-8 w-8 cursor-pointer items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFFFFF]"
                  >
                    <span
                      className={`block w-[1.5px] transition-all duration-150 ${
                        isActive
                          ? 'h-4 bg-[#FFFFFF]'
                          : 'h-2.5 bg-[#FFFFFF]/55 group-hover:h-3.5 group-hover:bg-[#FFFFFF]'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

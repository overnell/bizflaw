import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import type { NormalizedItem, DatasetStats } from '../lib/normalize';

interface HeroProps {
  stats: DatasetStats;
  allItems: NormalizedItem[];
  onOpenBrief: (item: NormalizedItem) => void;
  onScrollToIndex: () => void;
}

export const Hero: React.FC<HeroProps> = ({
  stats,
  allItems,
  onOpenBrief,
  onScrollToIndex,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [fontWidth, setFontWidth] = useState(100);
  const [isReducedMotion, setIsReducedMotion] = useState(false);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
  const [isCursorOverInteractive, setIsCursorOverInteractive] = useState(false);

  const top6 = stats.top6;
  const activeItem = top6[activeIndex] || top6[0];

  // Check reduced motion preference
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    setIsReducedMotion(media.matches);

    const listener = (e: MediaQueryListEvent) => setIsReducedMotion(e.matches);
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, []);

  // Scroll listener to update activeIndex and odometer width easing
  useEffect(() => {
    if (isReducedMotion) return;

    let rafId: number;
    const handleScroll = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const el = containerRef.current;
        if (!el) return;

        const rect = el.getBoundingClientRect();
        const totalScrollable = el.offsetHeight - window.innerHeight;
        if (totalScrollable <= 0) return;

        const scrolled = -rect.top;
        const progress = Math.max(0, Math.min(1, scrolled / totalScrollable));

        // 6 steps (indices 0..5)
        const rawIndex = progress * (top6.length - 1);
        const nextIndex = Math.min(top6.length - 1, Math.max(0, Math.round(rawIndex)));

        // Modulate variable font width: wide during step change, settle at 100
        const distanceToNearest = Math.abs(rawIndex - Math.round(rawIndex));
        // Transition width: when midway between steps, stretches up to 130, settles at 100
        const dynamicWdth = Math.round(100 + distanceToNearest * 60);

        setActiveIndex(nextIndex);
        setFontWidth(dynamicWdth);
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();

    return () => {
      window.removeEventListener('scroll', handleScroll);
      cancelAnimationFrame(rafId);
    };
  }, [isReducedMotion, top6.length]);

  // Jump to specific step by clicking tick
  const jumpToStep = useCallback((idx: number) => {
    const el = containerRef.current;
    if (!el) return;
    const totalScrollable = el.offsetHeight - window.innerHeight;
    const targetTop = el.offsetTop + (idx / Math.max(1, top6.length - 1)) * totalScrollable;
    window.scrollTo({ top: targetTop, behavior: 'smooth' });
  }, [top6.length]);

  // Background 2D canvas complaint field
  // Ghosted horizontal drifting rows of non-active problems in mist color
  const backgroundItems = useMemo(() => {
    const pool = allItems.slice(6);
    if (pool.length === 0) return allItems;
    return pool;
  }, [allItems]);

  useEffect(() => {
    if (isReducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let isVisible = true;

    // Handle resize with DPR capped at 1.5
    const resizeCanvas = () => {
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width === 0 || height === 0) return;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.scale(dpr, dpr);
    };

    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    // Track visibility to pause render loop
    const observer = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0].isIntersecting;
      },
      { threshold: 0.05 },
    );
    observer.observe(canvas);

    const onVisibilityChange = () => {
      isVisible = !document.hidden;
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    // Construct 3 drift rows (2 on mobile)
    const isMobile = window.innerWidth < 768;
    const rowCount = isMobile ? 2 : 3;

    interface DriftItem {
      text: string;
      x: number;
      speed: number;
      row: number;
      fontSize: number;
      opacity: number;
    }

    const driftRows: DriftItem[][] = [];
    const baseTexts = backgroundItems.map(
      (i) => `${i.analysis?.problemSummary || i.title} · ${i.primaryBuyerRole} · $${i.score}`,
    );

    for (let r = 0; r < rowCount; r++) {
      const itemsInRow: DriftItem[] = [];
      const speed = (r === 0 ? 0.35 : r === 1 ? -0.45 : 0.28) * (isMobile ? 0.7 : 1);
      const fontSize = r === 0 ? 14 : r === 1 ? 18 : 13;
      const opacity = r === 0 ? 0.12 : r === 1 ? 0.16 : 0.09;

      let currentX = 0;
      for (let i = 0; i < Math.min(15, baseTexts.length); i++) {
        const text = baseTexts[(i + r * 5) % baseTexts.length];
        itemsInRow.push({
          text,
          x: currentX,
          speed,
          row: r,
          fontSize,
          opacity,
        });
        currentX += text.length * 10 + 60;
      }
      driftRows.push(itemsInRow);
    }

    let lastTime = performance.now();

    const render = (time: number) => {
      const dt = Math.min(32, time - lastTime);
      lastTime = time;

      if (isVisible) {
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;

        ctx.clearRect(0, 0, width, height);

        const rowHeight = height / (rowCount + 1);

        for (let r = 0; r < rowCount; r++) {
          const rowY = rowHeight * (r + 1);
          const items = driftRows[r];

          for (const item of items) {
            item.x += item.speed * (dt / 16);

            // Wrap around
            if (item.speed < 0 && item.x < -800) {
              const maxItemX = Math.max(...items.map((it) => it.x));
              item.x = Math.max(width, maxItemX + 100);
            } else if (item.speed > 0 && item.x > width + 200) {
              const minItemX = Math.min(...items.map((it) => it.x));
              item.x = Math.min(-600, minItemX - (item.text.length * 10 + 60));
            }

            ctx.font = `400 ${item.fontSize}px 'Newsreader', Georgia, serif`;
            ctx.fillStyle = `rgba(203, 211, 255, ${item.opacity})`;
            ctx.fillText(item.text, item.x, rowY);
          }
        }
      }

      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      window.removeEventListener('resize', resizeCanvas);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      observer.disconnect();
      cancelAnimationFrame(animationFrameId);
    };
  }, [backgroundItems, isReducedMotion]);

  // Custom cursor handlers for Hero
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isReducedMotion) return;
    setCursorPos({ x: e.clientX, y: e.clientY });

    // Check if target is interactive
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'BUTTON' ||
        target.tagName === 'A' ||
        target.tagName === 'INPUT' ||
        target.closest('button') ||
        target.closest('a'))
    ) {
      setIsCursorOverInteractive(true);
    } else {
      setIsCursorOverInteractive(false);
    }
  };

  const handleMouseLeave = () => {
    setCursorPos(null);
  };

  // Digits for the odometer numeral
  const score = activeItem?.score ?? 99;
  const scoreTens = Math.floor(score / 10);
  const scoreUnits = score % 10;

  if (!activeItem || top6.length === 0) {
    return null;
  }

  // Reduced motion static view
  if (isReducedMotion) {
    return (
      <section
        id="hero"
        className="w-full bg-[#1F3BFF] text-white py-16 px-6 sm:px-10 lg:px-16"
        aria-label="High severity business problems"
      >
        <div className="max-w-6xl mx-auto">
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight mb-4 text-white">
            Find the problems businesses pay to fix.
          </h1>
          <p className="text-base sm:text-lg text-[#CBD3FF] max-w-2xl mb-12">
            {stats.totalCount} problems from {stats.sourcesListString}. Scored for pain, buyer role and budget. {stats.relativeUpdated}.
          </p>

          <div className="space-y-6">
            {top6.map((item, idx) => (
              <div
                key={item.id}
                onClick={() => onOpenBrief(item)}
                className="cursor-pointer bg-white/10 hover:bg-white/15 p-6 border border-white/20 transition-colors"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenBrief(item);
                  }
                }}
              >
                <div className="flex items-baseline justify-between mb-2">
                  <span className="text-4xl font-extrabold tabular-nums text-white">
                    {item.score}
                  </span>
                  <span className="text-xs uppercase tracking-wide text-[#CBD3FF]">
                    {item.formattedTopic} · {item.primaryBuyerRole}
                  </span>
                </div>
                <p className="text-lg font-newsreader text-white leading-relaxed">
                  {item.analysis?.problemSummary || item.title}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-10">
            <button
              onClick={onScrollToIndex}
              className="px-6 py-3 bg-[#FFE45C] text-[#0E1438] font-semibold text-sm hover:bg-yellow-300 transition-colors"
            >
              Skip to the index
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="relative w-full bg-[#1F3BFF] text-white"
      style={{ height: `${top6.length * 100}vh` }}
    >
      {/* Precision Hero Cursor */}
      {cursorPos && !isCursorOverInteractive && (
        <div
          className="hero-crosshair hidden md:flex items-center gap-1.5 text-[11px] font-mono tracking-tight text-[#CBD3FF] bg-[#0E1438]/80 px-2 py-1 pointer-events-none backdrop-blur-sm border border-white/15"
          style={{
            left: `${cursorPos.x}px`,
            top: `${cursorPos.y}px`,
          }}
        >
          <span className="w-1.5 h-1.5 bg-[#FF3D2E] rounded-full inline-block" />
          <span>FLAW #{activeIndex + 1}</span>
          <span className="text-white font-bold">{score}</span>
        </div>
      )}

      {/* Pinned 100svh viewport stage */}
      <div className="sticky top-0 h-[100svh] w-full overflow-hidden flex flex-col justify-between p-6 sm:p-10 lg:p-16 select-none">
        {/* Background 2D complaint field canvas */}
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full pointer-events-none z-0"
          aria-hidden="true"
        />

        {/* Top bar headline zone */}
        <div className="relative z-10 max-w-4xl pt-4 sm:pt-6">
          <h1
            className="headline-unmask text-3xl sm:text-5xl md:text-6xl lg:text-7xl font-extrabold tracking-tight text-white leading-[1.05]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Find the problems businesses pay to fix.
          </h1>
          <p className="headline-unmask-delay text-sm sm:text-base md:text-lg text-[#CBD3FF] mt-3 sm:mt-4 max-w-2xl font-normal leading-relaxed">
            {stats.totalCount} problems from {stats.sourcesListString}. Scored for pain, buyer role and budget. {stats.relativeUpdated}.
          </p>
        </div>

        {/* Center / Dominant Numeral and Active Problem Card */}
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-12 items-center my-auto py-2">
          {/* Dominating rolling Anybody score numeral */}
          <div
            onClick={() => onOpenBrief(activeItem)}
            className="lg:col-span-5 flex items-baseline cursor-pointer group"
            title="Click to view problem brief"
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onOpenBrief(activeItem);
              }
            }}
          >
            <div
              className="flex items-center text-white tabular-nums tracking-tighter transition-all duration-300"
              style={{
                fontSize: 'clamp(9rem, 24vw, 24rem)',
                lineHeight: 0.9,
                fontWeight: 900,
                fontFamily: 'var(--font-display)',
                fontVariationSettings: `"wdth" ${fontWidth}, "wght" 900`,
              }}
            >
              {/* Tens digit window */}
              <div className="inline-block overflow-hidden h-[1em] leading-none align-baseline">
                <div
                  className="odometer-digit-strip"
                  style={{ transform: `translateY(-${scoreTens * 10}%)` }}
                >
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                    <span key={n} className="h-[1em] flex items-center justify-center leading-none">
                      {n}
                    </span>
                  ))}
                </div>
              </div>

              {/* Units digit window */}
              <div className="inline-block overflow-hidden h-[1em] leading-none align-baseline">
                <div
                  className="odometer-digit-strip"
                  style={{ transform: `translateY(-${scoreUnits * 10}%)` }}
                >
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                    <span key={n} className="h-[1em] flex items-center justify-center leading-none">
                      {n}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <span className="text-xs sm:text-sm font-semibold tracking-wider uppercase text-[#CBD3FF] ml-3 opacity-80 group-hover:text-white transition-colors">
              / 100
            </span>
          </div>

          {/* Active Problem Summary & Context */}
          <div className="lg:col-span-7 flex flex-col justify-center">
            {/* Meta kicker */}
            <div className="flex items-center flex-wrap gap-2 text-xs sm:text-sm text-[#CBD3FF] mb-3 font-medium">
              <span className="bg-white/10 px-2 py-0.5 text-white">
                #{activeIndex + 1} of {top6.length}
              </span>
              <span>·</span>
              <span className="text-white">{activeItem.formattedTopic}</span>
              <span>·</span>
              <span>Target: {activeItem.primaryBuyerRole}</span>
              <span>·</span>
              <span>{activeItem.budgetLabel}</span>
            </div>

            {/* Newsreader Problem Summary swept by yellow highlighter */}
            <div
              onClick={() => onOpenBrief(activeItem)}
              className="cursor-pointer group"
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpenBrief(activeItem);
                }
              }}
            >
              <p
                key={activeItem.id}
                className="font-newsreader text-xl sm:text-2xl md:text-3xl lg:text-4xl text-white leading-snug line-clamp-3 sm:line-clamp-4"
              >
                <mark className="marker-highlight bg-transparent">
                  {activeItem.analysis?.problemSummary || activeItem.title}
                </mark>
              </p>

              <div className="mt-4 flex items-center gap-3">
                <span className="text-xs sm:text-sm text-white underline underline-offset-4 decoration-white/40 group-hover:decoration-white font-medium transition-colors">
                  Open full brief
                </span>
                <span className="text-xs text-[#CBD3FF]">
                  Pain level {activeItem.analysis?.painSeverity}/5 · {activeItem.sourceName}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Interactive Nav: Progress Ticks & Skip link */}
        <div className="relative z-10 flex items-center justify-between border-t border-white/20 pt-4 pb-2">
          {/* 6 interactive ticks */}
          <div className="flex items-center gap-2 sm:gap-3" role="tablist" aria-label="Story steps">
            {top6.map((item, idx) => {
              const isActive = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  onClick={() => jumpToStep(idx)}
                  role="tab"
                  aria-selected={isActive}
                  aria-label={`Step ${idx + 1}: score ${item.score}, ${item.primaryBuyerRole}`}
                  className={`group relative py-2 px-1 focus:outline-none cursor-pointer transition-all`}
                >
                  <div
                    className={`h-1.5 transition-all duration-300 ${
                      isActive
                        ? 'w-10 sm:w-16 bg-[#FFE45C]'
                        : 'w-4 sm:w-8 bg-white/30 group-hover:bg-white/60'
                    }`}
                  />
                  <span
                    className={`block text-[10px] sm:text-xs font-mono mt-1 ${
                      isActive ? 'text-[#FFE45C] font-bold' : 'text-[#CBD3FF]/70'
                    }`}
                  >
                    0{idx + 1}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Skip link */}
          <button
            onClick={onScrollToIndex}
            className="text-xs sm:text-sm font-medium text-white hover:text-[#FFE45C] transition-colors flex items-center gap-1.5 py-2 cursor-pointer"
          >
            <span>Skip to the index</span>
            <span aria-hidden="true">↓</span>
          </button>
        </div>
      </div>
    </div>
  );
};

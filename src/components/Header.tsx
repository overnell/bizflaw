import { useEffect, useRef, useState } from 'react';
import type { ViewTab } from '../types/opportunity';
import { JaggedMark } from './JaggedMark';

interface HeaderProps {
  activeView: ViewTab;
  onSelectView: (view: ViewTab) => void;
  shortlistCount: number;
  activeFilterCount: number;
  filtersOpen: boolean;
  onOpenFilters: () => void;
  overBlue: boolean;
}

export function Header({
  activeView,
  onSelectView,
  shortlistCount,
  activeFilterCount,
  filtersOpen,
  onOpenFilters,
  overBlue,
}: HeaderProps) {
  const [hidden, setHidden] = useState(false);
  const lastYRef = useRef(0);

  useEffect(() => {
    lastYRef.current = window.scrollY;
    let rafId = 0;

    const handleScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const y = window.scrollY;
        const delta = y - lastYRef.current;

        if (y < 48) {
          setHidden(false);
        } else if (delta > 6 && y > 88) {
          setHidden(true);
        } else if (delta < -6) {
          setHidden(false);
        }
        lastYRef.current = y;
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const navItems: { id: ViewTab; label: string }[] = [
    { id: 'board', label: 'Problems' },
    { id: 'topics', label: 'Topics' },
    { id: 'shortlist', label: `Shortlist (${shortlistCount})` },
  ];

  const surfaceClass = overBlue
    ? 'border-b border-[#FFFFFF]/20 bg-[#1F3BFF] text-[#FFFFFF]'
    : 'border-b border-[#E4E4E4] bg-[#FFFFFF] text-[#000000]';

  const focusClass = overBlue
    ? 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FFFFFF]'
    : 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1F3BFF]';

  return (
    <header
      onFocus={() => setHidden(false)}
      data-surface={overBlue ? 'blue' : 'white'}
      className={`fixed top-0 left-0 right-0 z-40 transition-transform duration-200 ease-out ${surfaceClass} ${
        hidden ? '-translate-y-full' : 'translate-y-0'
      }`}
    >
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-2 px-4 py-2.5 sm:gap-6 sm:px-10 sm:py-3 lg:px-14">
        <a
          href="?"
          data-cursor="Home"
          onClick={(e) => {
            e.preventDefault();
            onSelectView('board');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-base font-bold tracking-[-0.02em] sm:text-lg ${focusClass}`}
        >
          <JaggedMark className={overBlue ? 'text-[#FFFFFF]' : 'text-[#1F3BFF]'} />
          <span>Bizflaw</span>
        </a>

        <nav
          aria-label="Primary navigation"
          className="flex items-center gap-2.5 sm:gap-8"
        >
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            const activeClass = overBlue
              ? 'font-semibold text-[#FFFFFF] underline decoration-[#FFFFFF] decoration-2 underline-offset-6'
              : 'font-semibold text-[#000000] underline decoration-[#1F3BFF] decoration-2 underline-offset-6';
            const idleClass = overBlue
              ? 'font-normal text-[#E6EAFF] hover:text-[#FFFFFF]'
              : 'font-normal text-[#6B6B6B] hover:text-[#000000]';

            return (
              <button
                key={item.id}
                type="button"
                data-cursor="View"
                onClick={() => {
                  onSelectView(item.id);
                  if (item.id !== 'board') {
                    window.scrollTo({ top: 0, behavior: 'auto' });
                  }
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`shrink-0 whitespace-nowrap py-1 text-[13px] transition-colors duration-150 cursor-pointer sm:text-sm ${focusClass} ${
                  isActive ? activeClass : idleClass
                }`}
              >
                <span className="tabular-nums">{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            data-cursor="Filter"
            onClick={onOpenFilters}
            aria-expanded={filtersOpen}
            className={`shrink-0 whitespace-nowrap py-1 text-[13px] transition-colors duration-150 cursor-pointer sm:text-sm ${focusClass} ${
              filtersOpen || activeFilterCount > 0
                ? overBlue
                  ? 'font-semibold text-[#FFFFFF]'
                  : 'font-semibold text-[#000000]'
                : overBlue
                  ? 'font-normal text-[#E6EAFF] hover:text-[#FFFFFF]'
                  : 'font-normal text-[#6B6B6B] hover:text-[#000000]'
            }`}
          >
            <span className="tabular-nums">
              {activeFilterCount > 0 ? `Filters (${activeFilterCount})` : 'Filters'}
            </span>
          </button>
        </nav>
      </div>
    </header>
  );
}

import React from 'react';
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
  isSampleData?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  activeView,
  onSelectView,
  shortlistCount,
  activeFilterCount,
  filtersOpen,
  onOpenFilters,
  overBlue,
  isSampleData = false,
}) => {
  const navItems: { id: ViewTab; label: string }[] = [
    { id: 'board', label: 'Problems' },
    { id: 'topics', label: 'Topics' },
    { id: 'shortlist', label: `Shortlist (${shortlistCount})` },
  ];

  const surfaceClass = overBlue
    ? 'border-b border-white/20 bg-[#1F3BFF] text-white'
    : 'border-b border-[#0E1438]/10 bg-[#F5F6FA]/90 backdrop-blur-md text-[#0E1438]';

  const focusClass = overBlue
    ? 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white'
    : 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F3BFF]';

  return (
    <header
      data-surface={overBlue ? 'blue' : 'paper'}
      className={`fixed top-0 left-0 right-0 z-40 transition-colors duration-200 ${surfaceClass}`}
    >
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-8 sm:py-3.5 lg:px-12">
        {/* Brand Zone */}
        <div className="flex items-center gap-3">
          <a
            href="?"
            onClick={(e) => {
              e.preventDefault();
              onSelectView('board');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap text-lg sm:text-xl font-extrabold tracking-tight ${focusClass}`}
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <JaggedMark className={overBlue ? 'text-white' : 'text-[#1F3BFF]'} />
            <span>Bizflaw</span>
          </a>

          {isSampleData && (
            <span
              className={`text-[11px] font-mono tracking-tight px-1.5 py-0.5 border ${
                overBlue
                  ? 'border-white/30 text-[#CBD3FF] bg-white/10'
                  : 'border-[#0E1438]/20 text-[#0E1438]/70 bg-white'
              }`}
            >
              Sample data
            </span>
          )}
        </div>

        {/* Navigation Zone */}
        <nav
          aria-label="Primary navigation"
          className="flex items-center gap-3 sm:gap-7"
        >
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            const activeClass = overBlue
              ? 'font-bold text-white underline decoration-white decoration-2 underline-offset-8'
              : 'font-bold text-[#0E1438] underline decoration-[#1F3BFF] decoration-2 underline-offset-8';
            const idleClass = overBlue
              ? 'font-medium text-[#CBD3FF] hover:text-white'
              : 'font-medium text-[#0E1438]/70 hover:text-[#0E1438]';

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectView(item.id);
                  if (item.id !== 'board') {
                    window.scrollTo({ top: 0, behavior: 'auto' });
                  }
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`shrink-0 whitespace-nowrap py-1 text-xs sm:text-sm transition-colors cursor-pointer ${focusClass} ${
                  isActive ? activeClass : idleClass
                }`}
              >
                <span className="tabular-nums">{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={onOpenFilters}
            aria-expanded={filtersOpen}
            className={`shrink-0 whitespace-nowrap py-1 text-xs sm:text-sm font-medium transition-colors cursor-pointer ${focusClass} ${
              filtersOpen || activeFilterCount > 0
                ? overBlue
                  ? 'font-bold text-white'
                  : 'font-bold text-[#1F3BFF]'
                : overBlue
                  ? 'text-[#CBD3FF] hover:text-white'
                  : 'text-[#0E1438]/70 hover:text-[#0E1438]'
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
};

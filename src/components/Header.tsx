import { Moon, Sun } from 'lucide-react';
import type { ViewTab } from '../types/opportunity';
import type { ThemeMode } from '../utils/storage';

interface HeaderProps {
  activeView: ViewTab;
  onSelectView: (view: ViewTab) => void;
  shortlistCount: number;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export function Header({
  activeView,
  onSelectView,
  shortlistCount,
  theme,
  onToggleTheme,
}: HeaderProps) {
  const navItems: { id: ViewTab; label: string }[] = [
    { id: 'board', label: 'Ranked Board' },
    { id: 'topics', label: 'Topics' },
    { id: 'shortlist', label: `Shortlist (${shortlistCount})` },
  ];

  return (
    <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-3 px-4 py-3 sm:gap-8 sm:px-6">
        <a
          href="?"
          onClick={(e) => {
            e.preventDefault();
            onSelectView('board');
          }}
          className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-50 sm:text-lg whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600"
        >
          Problem Radar
        </a>

        <nav
          aria-label="Primary views"
          className="flex items-center gap-3 sm:gap-7"
        >
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative border-b-2 py-2 text-xs font-medium transition-colors sm:text-sm whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600 cursor-pointer ${
                  isActive
                    ? 'border-blue-700 text-blue-700 dark:border-blue-400 dark:text-blue-400'
                    : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {item.id === 'board' ? (
                  <>
                    <span className="sm:hidden">Board</span>
                    <span className="hidden sm:inline">{item.label}</span>
                  </>
                ) : (
                  item.label
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={
              theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
            }
            className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Light</span>
              </>
            ) : (
              <>
                <Moon className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Dark</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}

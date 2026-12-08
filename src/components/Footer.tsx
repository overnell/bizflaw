interface FooterProps {
  generatedAt?: string;
  sourcesNote?: string;
}

export function Footer({ generatedAt, sourcesNote }: FooterProps) {
  const formattedDate = generatedAt
    ? new Date(generatedAt).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : null;

  return (
    <footer className="mt-12 border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="mx-auto flex max-w-[1360px] flex-col gap-3 px-4 py-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 dark:text-slate-400">
        <div className="space-y-1">
          <p className="font-medium text-slate-700 dark:text-slate-300">
            DailySync · Data sources: Stack Exchange, Hacker News, and public GitHub Issues.
          </p>
          <p>
            Excerpts are shortened to 300 characters or fewer and link directly back to the original thread. All discussion content belongs to its respective authors.
          </p>
          {sourcesNote && <p>{sourcesNote}</p>}
        </div>

        {formattedDate && (
          <div className="shrink-0 font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500">
            Snapshot: {formattedDate}
          </div>
        )}
      </div>
    </footer>
  );
}

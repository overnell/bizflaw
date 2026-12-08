import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';

export function LoadingState() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading opportunities"
      className="min-w-0 flex-1 space-y-3"
    >
      <div className="h-10 w-64 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
      {[0, 1, 2, 3, 4].map((idx) => (
        <div
          key={idx}
          className="h-36 animate-pulse rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="h-3 w-48 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="mt-3 h-5 w-3/4 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="mt-3 h-4 w-full rounded bg-slate-100 dark:bg-slate-800/70" />
          <div className="mt-2 h-4 w-2/3 rounded bg-slate-100 dark:bg-slate-800/70" />
        </div>
      ))}
    </div>
  );
}

interface ErrorStateProps {
  message: string;
  onRetry: () => void;
}

export function ErrorState({ message, onRetry }: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="mx-auto my-8 max-w-xl rounded-lg border border-red-200 bg-white p-6 text-center dark:border-red-900/60 dark:bg-slate-900"
    >
      <AlertTriangle
        className="mx-auto h-7 w-7 text-red-600 dark:text-red-400"
        aria-hidden="true"
      />
      <h2 className="mt-3 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
        Unable to load opportunities data
      </h2>
      <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
        {message}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 inline-flex h-10 items-center gap-2 rounded-md bg-slate-900 px-4 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200 cursor-pointer"
      >
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Retry loading</span>
      </button>
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900">
      <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
        {title}
      </h2>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-400">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{actionLabel}</span>
        </button>
      )}
    </div>
  );
}

interface StaleBannerProps {
  generatedAt: string;
  ageDays: number;
}

export function StaleBanner({ generatedAt, ageDays }: StaleBannerProps) {
  const formatted = new Date(generatedAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  return (
    <div
      role="status"
      className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200"
    >
      <div className="mx-auto flex max-w-[1360px] items-center gap-2 sm:px-2">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
        <span>
          Dataset freshness warning: <strong className="font-semibold">opportunities.json</strong> was generated{' '}
          <span className="font-mono tabular-nums">{ageDays}</span> days ago ({formatted}). Update{' '}
          <code className="font-mono">/public/data/opportunities.json</code> for newer discussions.
        </span>
      </div>
    </div>
  );
}

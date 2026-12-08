export function LoadingState() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading opportunities"
      className="divide-y divide-[#E4E4E4] border-t border-b border-[#E4E4E4]"
    >
      {[0, 1, 2, 3, 4].map((idx) => (
        <div key={idx} className="grid grid-cols-12 gap-x-6 py-6">
          <div className="col-span-2 sm:col-span-1 h-7 bg-[#E4E4E4]/60" />
          <div className="col-span-10 sm:col-span-7 space-y-2">
            <div className="h-5 w-4/5 bg-[#E4E4E4]/60" />
            <div className="h-3.5 w-2/5 bg-[#E4E4E4]/40" />
          </div>
          <div className="hidden sm:block sm:col-span-4 h-4 bg-[#E4E4E4]/40" />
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
      className="border-t border-b border-[#E4E4E4] py-12"
    >
      <h2 className="text-xl font-semibold text-[#000000]">
        Unable to load opportunities data
      </h2>
      <p className="mt-2 max-w-[65ch] text-sm text-[#6B6B6B]">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-5 h-10 border border-[#000000] bg-[#FFFFFF] px-4 text-xs font-medium text-[#000000] transition-colors duration-150 hover:bg-[#000000] hover:text-[#FFFFFF] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F3BFF]"
      >
        Retry loading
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
    <div className="border-t border-b border-[#E4E4E4] py-14">
      <h2 className="text-xl font-semibold text-[#000000]">{title}</h2>
      <p className="mt-2 max-w-[65ch] text-sm text-[#6B6B6B]">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 h-10 border border-[#000000] bg-[#FFFFFF] px-4 text-xs font-medium text-[#000000] transition-colors duration-150 hover:bg-[#000000] hover:text-[#FFFFFF] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F3BFF]"
        >
          {actionLabel}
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
      className="border-b border-[#E4E4E4] bg-[#FFFFFF] px-4 py-2.5 text-xs text-[#6B6B6B] sm:px-10 lg:px-14"
    >
      <div className="mx-auto max-w-[1440px]">
        Dataset notice: opportunities.json was generated{' '}
        <span className="font-semibold tabular-nums text-[#000000]">{ageDays}</span>{' '}
        days ago ({formatted}). Update /public/data/opportunities.json for newer discussions.
      </div>
    </div>
  );
}

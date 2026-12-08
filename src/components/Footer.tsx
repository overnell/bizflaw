import React from 'react';

interface FooterProps {
  generatedAt?: string;
  sourcesNote?: string;
}

export const Footer: React.FC<FooterProps> = ({ generatedAt, sourcesNote }) => {
  const formattedDate = generatedAt
    ? new Date(generatedAt).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : null;

  return (
    <footer className="mt-20 border-t border-[#0E1438]/10 bg-white">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-4 py-10 text-xs text-[#0E1438]/60 sm:flex-row sm:items-start sm:justify-between sm:px-8 lg:px-12">
        <div className="max-w-[72ch] space-y-2">
          <p className="font-bold text-[#0E1438]">
            Bizflaw indexes verified business and organizational flaws from RFP & Procurement, Compliance Mandates, Paid Ecosystems, Stack Exchange, Hacker News, GitHub, and technical forums.
          </p>
          <p className="leading-relaxed">
            Excerpts are shortened to 300 characters or fewer and link directly back to the original source thread. Sources retain items 15 to 30 days based on score. All original discussion content belongs to its respective authors.
          </p>
          {sourcesNote && <p className="font-mono text-[11px]">{sourcesNote}</p>}
        </div>

        {formattedDate && (
          <div className="shrink-0 text-xs tabular-nums text-[#0E1438]/60 font-mono">
            Snapshot: {formattedDate}
          </div>
        )}
      </div>
    </footer>
  );
};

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
    <footer className="mt-20 border-t border-[#E4E4E4] bg-[#FFFFFF]">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-4 py-8 text-xs text-[#6B6B6B] sm:flex-row sm:items-start sm:justify-between sm:px-10 lg:px-14">
        <div className="max-w-[68ch] space-y-1.5">
          <p className="font-medium text-[#000000]">
            Bizflaw indexes public operational problems from RFP & Procurement (UK Contracts Finder, SAM.gov), Compliance & Mandates (Federal Register, CISA KEV), Paid Ecosystems, Stack Exchange, Hacker News, GitHub, Lobste.rs, Dev.to, and Discourse.
          </p>
          <p className="leading-relaxed">
            Excerpts are shortened to 300 characters or fewer and link directly back to the original thread. Sources filter posts created within 14 days; items remain on the index 15 to 30 days by score. Original discussion content belongs to its respective authors.
          </p>
          {sourcesNote && <p>{sourcesNote}</p>}
        </div>

        {formattedDate && (
          <div className="shrink-0 text-xs tabular-nums text-[#6B6B6B]">
            Snapshot {formattedDate}
          </div>
        )}
      </div>
    </footer>
  );
}

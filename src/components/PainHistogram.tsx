import React from 'react';

interface PainHistogramProps {
  histogram: { level: number; count: number; percent: number }[];
  selectedPain: number | null;
  onSelectPain: (level: number | null) => void;
}

export const PainHistogram: React.FC<PainHistogramProps> = ({
  histogram,
  selectedPain,
  onSelectPain,
}) => {
  return (
    <div
      className="flex items-center justify-between py-2.5 px-4 bg-white border border-[#0E1438]/10 text-xs text-[#0E1438]"
      aria-label="Pain severity distribution filter"
    >
      <div className="flex items-center gap-2">
        <span className="font-semibold text-[#0E1438] tracking-tight">Pain distribution</span>
        <span className="text-[#0E1438]/40 hidden sm:inline">· Click a bar to filter</span>
        {selectedPain !== null && (
          <button
            type="button"
            onClick={() => onSelectPain(null)}
            className="text-[11px] text-[#1F3BFF] underline cursor-pointer hover:text-blue-800 ml-1"
          >
            Clear (Pain {selectedPain})
          </button>
        )}
      </div>

      <div className="flex items-end gap-1.5 h-6">
        {histogram.map((bar) => {
          const isSelected = selectedPain === bar.level;
          const isDimmed = selectedPain !== null && !isSelected;

          return (
            <button
              key={bar.level}
              type="button"
              onClick={() => onSelectPain(isSelected ? null : bar.level)}
              aria-label={`Filter by pain severity ${bar.level} (${bar.count} problems)`}
              title={`Pain ${bar.level}: ${bar.count} problems`}
              className={`flex flex-col items-center justify-end h-full w-6 sm:w-8 group cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-[#1F3BFF] transition-opacity ${
                isDimmed ? 'opacity-30' : 'opacity-100'
              }`}
            >
              <div
                className={`w-full transition-all duration-200 ${
                  isSelected
                    ? 'bg-[#FF3D2E]'
                    : 'bg-[#0E1438]/20 group-hover:bg-[#FF3D2E]/80'
                }`}
                style={{ height: `${Math.max(16, bar.percent)}%` }}
              />
              <span
                className={`text-[9px] font-mono mt-0.5 ${
                  isSelected ? 'text-[#FF3D2E] font-bold' : 'text-[#0E1438]/60'
                }`}
              >
                P{bar.level}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

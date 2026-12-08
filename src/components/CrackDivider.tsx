import React, { useEffect, useRef, useState } from 'react';

export const CrackDivider: React.FC = () => {
  const [isDrawn, setIsDrawn] = useState(false);
  const dividerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = dividerRef.current;
    if (!el) return;

    // Check for reduced motion
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      setIsDrawn(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry.isIntersecting) {
          setIsDrawn(true);
        }
      },
      { threshold: 0.15 },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Deterministic crack path coordinates (1200 x 64)
  // Sharp seismic fracture contour with sudden vertical drop and fissure
  const crackPathD = `
    M 0 32
    L 140 32
    L 260 30
    L 390 35
    L 460 33
    L 520 18
    L 542 56
    L 568 12
    L 592 48
    L 615 28
    L 645 33
    L 760 31
    L 870 34
    L 980 30
    L 1090 33
    L 1200 32
  `;

  // Closed polygon for the paper bottom fill (#F5F6FA)
  const paperFillD = `
    ${crackPathD}
    L 1200 64
    L 0 64
    Z
  `;

  return (
    <div
      ref={dividerRef}
      className="relative w-full overflow-hidden bg-[#1F3BFF] -mt-1 pointer-events-none select-none z-10"
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 1200 64"
        preserveAspectRatio="none"
        className="w-full h-10 sm:h-14 md:h-16 block"
      >
        {/* Fill the paper ground beneath the fissure */}
        <path d={paperFillD} fill="#F5F6FA" />

        {/* Physical ink crack line that draws left-to-right as it enters view */}
        <path
          d={crackPathD}
          fill="none"
          stroke="#0E1438"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`crack-line ${isDrawn ? 'crack-drawn' : ''}`}
        />
      </svg>
    </div>
  );
};

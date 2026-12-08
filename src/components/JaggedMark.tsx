interface JaggedMarkProps {
  className?: string;
}

/**
 * Shared jagged fault-line mark used both in the Bizflaw wordmark and
 * echoed geometrically by the jagged clip-path handoff between the blue story and white index.
 */
export function JaggedMark({ className = '' }: JaggedMarkProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 22 14"
      width="20"
      height="13"
      fill="none"
      className={className}
    >
      <path
        d="M 1 8 L 6 8 L 8.5 2 L 12 12.5 L 14.5 5 L 17 8 L 21 8"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
    </svg>
  );
}

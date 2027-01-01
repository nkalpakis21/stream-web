'use client';

import { useId } from 'react';

const WAVE =
  'M168 512 H292 C348 512 372 300 456 248 C520 208 568 300 548 430 C528 560 528 620 580 700 C636 786 732 768 780 620 C804 548 848 512 856 512 H860';

/** Four-point glint, not the three-sparkle mark. */
const GLINT = 'M812 168 L836 236 L904 260 L836 284 L812 352 L788 284 L720 260 L788 236 Z';

export function StreamstarAiIcon({
  size = 20,
  color,
  className,
}: {
  size?: number;
  color?: string;
  className?: string;
}) {
  const gradientId = useId().replace(/:/g, '');
  const paint = color ?? `url(#${gradientId})`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="120 120 820 700"
      fill="none"
      className={className}
      aria-hidden
    >
      {color ? null : (
        <defs>
          <linearGradient id={gradientId} x1="168" y1="220" x2="860" y2="720" gradientUnits="userSpaceOnUse">
            <stop stopColor="#6D5CFF" />
            <stop offset="1" stopColor="#B7A8FF" />
          </linearGradient>
        </defs>
      )}
      <path
        d={WAVE}
        stroke={paint}
        strokeWidth="76"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d={GLINT} fill={paint} />
    </svg>
  );
}

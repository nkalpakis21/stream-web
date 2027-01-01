'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import './create-plus-tile.css';

function compactStudioTitle(headline: string, compact: boolean): string {
  if (!compact) return headline;
  return headline.replace(/\s*\p{Extended_Pictographic}\uFE0F?/gu, '').trim();
}

type CreatePlusTileProps = {
  headline: string;
  subheadline: string;
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
  selected?: boolean;
  accessibilityLabel?: string;
  density?: 'default' | 'studio';
};

export function CreatePlusTile({
  headline,
  subheadline,
  href,
  onClick,
  disabled = false,
  selected = false,
  accessibilityLabel,
  density = 'default',
}: CreatePlusTileProps) {
  const studio = density === 'studio';
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    if (!studio) return;
    const media = window.matchMedia('(max-width: 767px)');
    const sync = () => setCompact(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, [studio]);
  const className = `create-plus-tile${studio ? ' is-studio' : ''}${selected ? ' is-selected' : ''}`;
  const label = accessibilityLabel ?? headline;
  const body = (
    <span className="create-plus-square">
      <span className="create-plus-icon" aria-hidden>+</span>
      <span className="create-plus-copy">
        <span className="create-plus-headline">{compactStudioTitle(headline, studio && compact)}</span>
        <span className="create-plus-sub">{subheadline}</span>
      </span>
    </span>
  );

  if (href && !disabled) {
    return (
      <Link href={href} className={className} aria-label={label} onClick={onClick}>
        {body}
      </Link>
    );
  }

  return (
    <button
      type="button"
      className={className}
      aria-label={label}
      aria-pressed={selected || undefined}
      disabled={disabled}
      onClick={onClick}
    >
      {body}
    </button>
  );
}

'use client';

import Link from 'next/link';
import './create-plus-tile.css';

export type CreateTileTone = 'song' | 'artist' | 'podcast' | 'episode';

type CreatePlusTileProps = {
  headline: string;
  subheadline: string;
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
  selected?: boolean;
  accessibilityLabel?: string;
  density?: 'default' | 'studio';
  tone?: CreateTileTone;
  span?: 'half' | 'full';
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
  tone,
  span = 'half',
}: CreatePlusTileProps) {
  const studio = density === 'studio';
  const className = `create-plus-tile${studio ? ' is-studio' : ''}${span === 'full' ? ' is-wide' : ''}${selected ? ' is-selected' : ''}${tone ? ` is-${tone}` : ''}`;
  const label = accessibilityLabel ?? headline;
  const body = (
    <span className="create-plus-square">
      <span className="create-plus-icon" aria-hidden>+</span>
      <span className="create-plus-copy">
        <span className="create-plus-headline">{headline}</span>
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

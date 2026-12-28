'use client';

import Link from 'next/link';
import './create-plus-tile.css';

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
  const className = `create-plus-tile${density === 'studio' ? ' is-studio' : ''}${selected ? ' is-selected' : ''}`;
  const label = accessibilityLabel ?? headline;
  const body = (
    <>
      <span className="create-plus-square" aria-hidden>
        <span className="create-plus-icon">+</span>
      </span>
      <span className="create-plus-headline">{headline}</span>
      <span className="create-plus-sub">{subheadline}</span>
    </>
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

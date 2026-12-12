import { formatPlayCount, playCountAriaLabel, playCountSentence } from '@/lib/format/playCount';
import './play-count.css';

function PlayGlyph() {
  return (
    <svg
      className="play-count-glyph"
      viewBox="0 0 24 24"
      width="10"
      height="10"
      aria-hidden
    >
      <path fill="currentColor" d="M8 5v14l11-7z" />
    </svg>
  );
}

/** ▶ 1.2K, or "1 play" / "1.2K plays" on the song page. Hidden at 0 or missing. */
export function PlayCount({
  count,
  variant = 'mark',
  align,
}: {
  count?: number | null;
  variant?: 'mark' | 'sentence';
  /** Listing rows pin the count to the trailing edge. */
  align?: 'end';
}) {
  const text = formatPlayCount(count);
  const sentence = typeof count === 'number' ? playCountSentence(count) : null;
  if (!text || !sentence || typeof count !== 'number') return null;
  const spoken = playCountAriaLabel(count);
  const visible = (
    <span className="play-count-visible" aria-hidden>
      <PlayGlyph />
      <span>{variant === 'sentence' ? sentence : text}</span>
    </span>
  );
  if (variant === 'sentence') {
    return (
      <p className="play-count play-count-sentence">
        <span className="sr-only">{spoken}</span>
        {visible}
      </p>
    );
  }
  return (
    <span className={align === 'end' ? 'play-count song-listing-count' : 'play-count'}>
      <span className="sr-only">{spoken}</span>
      {visible}
    </span>
  );
}

/** Artist line: "Name · ▶ 1.2K". The group never shrinks. */
export function ArtistLinePlayCount({ count }: { count?: number | null }) {
  if (formatPlayCount(count) == null) return null;
  return (
    <span className="play-count-artist">
      <span className="play-count-sep" aria-hidden>
        ·
      </span>
      <PlayCount count={count} />
    </span>
  );
}

import { formatPlayCount, playCountAriaLabel } from '@/lib/format/playCount';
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

/** ▶ 1.2K, or "1.2K plays" on the song page. Hidden at 0 or missing. */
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
  if (!text || typeof count !== 'number') return null;
  const aria = playCountAriaLabel(count);
  if (variant === 'sentence') {
    return (
      <p className="play-count play-count-sentence" aria-label={aria}>
        <PlayGlyph />
        <span aria-hidden>{text} plays</span>
      </p>
    );
  }
  return (
    <span className={align === 'end' ? 'play-count song-listing-count' : 'play-count'} aria-label={aria}>
      <PlayGlyph />
      <span aria-hidden>{text}</span>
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

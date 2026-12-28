export const DISCOVER_SONG_GRID =
  'grid grid-cols-4 gap-2 sm:grid-cols-5 lg:grid-cols-6';

/**
 * Skeleton for SongCard — square PlayableArt + play circle + title/artist.
 * Discover / New pass showCluster so the metric row slot is reserved.
 */
export function SongCardSkeleton({
  showCluster = false,
  compact = false,
}: {
  showCluster?: boolean;
  compact?: boolean;
}) {
  return (
    <article className={`block animate-pulse ${compact ? '' : 'rounded-[12px] bg-card'}`}>
      <div
        className={`relative aspect-square overflow-hidden bg-muted ${
          compact ? 'rounded-[8px]' : 'rounded-cover'
        }`}
      >
        <span
          className={`absolute inset-0 z-10 m-auto flex rounded-full bg-black/55 ${
            compact ? 'h-8 w-8' : 'h-12 w-12'
          }`}
        />
      </div>
      <div className={compact ? 'mt-1' : 'p-3'}>
        <div className={`${compact ? 'h-3' : 'h-4'} w-3/4 rounded bg-muted`} />
        <div className="mt-0.5 h-3 w-1/2 rounded bg-muted" />
        {showCluster ? <div className="mt-1 h-3 w-2/3 rounded bg-muted" /> : null}
      </div>
    </article>
  );
}

export function SongCardSkeletonGrid({
  count = 12,
  className = 'grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4',
  showCluster = false,
  compact = false,
}: {
  count?: number;
  className?: string;
  showCluster?: boolean;
  compact?: boolean;
}) {
  return (
    <div className={className}>
      {Array.from({ length: count }).map((_, i) => (
        <SongCardSkeleton key={i} showCluster={showCluster} compact={compact} />
      ))}
    </div>
  );
}

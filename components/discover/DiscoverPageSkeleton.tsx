import {
  DISCOVER_SONG_GRID,
  SongCardSkeletonGrid,
} from '@/components/discover/SongCardSkeleton';

/**
 * Same chrome as Discover (search, Heat/New) so the grid can fill in
 * without the controls moving.
 */
export function DiscoverPageSkeleton() {
  return (
    <div className="min-h-screen bg-background">
      <main className="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
        <section className="mb-6">
          <div
            className="mb-4 h-12 w-full rounded-xl border"
            style={{
              borderRadius: 'var(--radius, 12px)',
              borderColor: 'rgba(255, 255, 255, 0.72)',
              background: 'rgba(255, 255, 255, 0.9)',
              boxShadow: '0 4px 16px rgba(0, 0, 0, 0.08)',
            }}
            aria-hidden
          />
          <div className="flex flex-wrap gap-2" aria-hidden>
            <div
              className="h-11 w-[4.5rem] rounded-xl"
              style={{ background: 'var(--accent)' }}
            />
            <div
              className="h-11 w-[4.5rem] rounded-xl border"
              style={{ borderColor: 'var(--line)' }}
            />
          </div>
        </section>
        <SongCardSkeletonGrid className={DISCOVER_SONG_GRID} compact />
      </main>
    </div>
  );
}

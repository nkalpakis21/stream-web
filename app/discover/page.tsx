'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search } from 'lucide-react';
import { DiscoverSongCard } from '@/components/discover/DiscoverSongCard';
import { InfiniteScrollSentinel } from '@/components/discover/InfiniteScrollSentinel';
import {
  DISCOVER_SONG_GRID,
  SongCardSkeleton,
  SongCardSkeletonGrid,
} from '@/components/discover/SongCardSkeleton';
import { DiscoverPageSkeleton } from '@/components/discover/DiscoverPageSkeleton';
import { EmptyAction } from '@/components/states/EmptyAction';
import { useInfiniteSongs, type DiscoverSort } from '@/hooks/useInfiniteSongs';

function DiscoverPill({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="h-11 rounded-xl px-5 text-sm font-semibold transition-colors"
      style={
        active
          ? { background: 'var(--accent)', color: 'var(--accent-ink)' }
          : { background: 'transparent', color: 'var(--mute)', border: '1px solid var(--line)' }
      }
    >
      {label}
    </button>
  );
}

function parseSort(value: string | null): DiscoverSort {
  return value === 'heat' ? 'heat' : 'new';
}

function DiscoverPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlQuery = (searchParams.get('q') || '').trim();
  const urlSort = parseSort(searchParams.get('sort'));

  const [searchQuery, setSearchQuery] = useState(urlQuery);
  const [activeQuery, setActiveQuery] = useState(urlQuery);
  const [sort, setSort] = useState<DiscoverSort>(urlSort);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const {
    songs,
    artistNames,
    artists,
    coinBadgeBySong,
    quoteBySong,
    loading,
    loadingMore,
    hasMore,
    error,
    loadMore,
    reset,
  } = useInfiniteSongs({ query: activeQuery, sort });

  const writeUrl = useCallback((nextQuery: string, nextSort: DiscoverSort) => {
    const params = new URLSearchParams();
    if (nextQuery) params.set('q', nextQuery);
    else if (nextSort === 'heat') params.set('sort', 'heat');
    else params.set('sort', 'new');
    const qs = params.toString();
    router.replace(qs ? `/discover?${qs}` : '/discover', { scroll: false });
  }, [router]);

  useEffect(() => {
    setSearchQuery(urlQuery);
    setActiveQuery(urlQuery);
    setSort(urlSort);
  }, [urlQuery, urlSort]);

  const commitSearch = useCallback((value: string) => {
    const next = value.trim();
    if (!next) return;
    setActiveQuery(next);
    setSearchQuery(next);
    writeUrl(next, sort);
  }, [sort, writeUrl]);

  const handleSearch = useCallback((e: React.FormEvent) => {
    e.preventDefault();
    commitSearch(searchQuery);
  }, [commitSearch, searchQuery]);

  const handleChange = useCallback((value: string) => {
    setSearchQuery(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      const next = value.trim();
      if (!next) return;
      setActiveQuery(next);
      writeUrl(next, sort);
    }, 350);
  }, [sort, writeUrl]);

  const handlePill = useCallback((next: DiscoverSort) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setSearchQuery('');
    setActiveQuery('');
    setSort(next);
    writeUrl('', next);
  }, [writeUrl]);

  const handleClear = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setSearchQuery('');
    setActiveQuery('');
    writeUrl('', sort);
  }, [sort, writeUrl]);

  return (
    <div className="min-h-screen bg-background">
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
        <section className="mb-6">
          <form onSubmit={handleSearch} className="mb-4">
            <label className="relative block min-w-0">
              <span className="sr-only">Search</span>
              <Search
                className="pointer-events-none absolute left-4 top-1/2 z-10 h-5 w-5 -translate-y-1/2"
                style={{ color: '#111111' }}
                strokeWidth={2.75}
                aria-hidden
              />
              <input
                type="search"
                value={searchQuery}
                onChange={e => handleChange(e.target.value)}
                placeholder="Songs, artists, titles."
                className="discover-search h-12 w-full rounded-xl border pl-12 pr-5 focus:outline-none transition-all"
                style={{
                  borderRadius: 'var(--radius, 12px)',
                  borderColor: 'rgba(255, 255, 255, 0.72)',
                  background: 'rgba(255, 255, 255, 0.9)',
                  color: '#111111',
                  caretColor: '#111111',
                  backdropFilter: 'blur(16px)',
                  WebkitBackdropFilter: 'blur(16px)',
                  boxShadow: '0 4px 16px rgba(0, 0, 0, 0.08)',
                }}
              />
            </label>
          </form>

          <div className="flex flex-wrap gap-2">
            <DiscoverPill label="Heat" active={sort === 'heat' && !activeQuery} onClick={() => handlePill('heat')} />
            <DiscoverPill label="New" active={sort === 'new' && !activeQuery} onClick={() => handlePill('new')} />
          </div>
        </section>

        {loading ? (
          <SongCardSkeletonGrid className={DISCOVER_SONG_GRID} compact count={12} />
        ) : error ? (
          <div className="p-12 border-2 border-dashed border-border rounded-xl text-center bg-muted/30">
            <p className="text-muted-foreground text-lg mb-4">
              {error.message || 'Failed to load songs'}
            </p>
            <button
              onClick={reset}
              className="listen-btn-primary"
            >
              Try Again
            </button>
          </div>
        ) : songs.length === 0 ? (
          <div className="p-12 border-2 border-dashed border-border rounded-xl text-center bg-muted/30">
            {activeQuery ? (
              <div className="space-y-4">
                <p className="text-muted-foreground text-lg">
                  0 results for {activeQuery}
                </p>
                <button type="button" onClick={handleClear} className="listen-btn-ghost">
                  Clear
                </button>
              </div>
            ) : (
              <EmptyAction message="No songs yet." href="/" label="Home" />
            )}
          </div>
        ) : (
          <>
            <div className={DISCOVER_SONG_GRID}>
              {songs.map(song => (
                <DiscoverSongCard
                  key={song.id}
                  song={song}
                  artistName={artistNames.get(song.id)}
                  artist={artists.get(song.artistId) ?? null}
                  coin={quoteBySong.get(song.id) ?? null}
                  ticker={coinBadgeBySong.get(song.id)?.ticker}
                  coinIcon={coinBadgeBySong.get(song.id)?.iconSrc}
                />
              ))}

              {loadingMore && (
                <>
                  {Array.from({ length: 6 }).map((_, i) => (
                    <SongCardSkeleton key={`skeleton-${i}`} compact />
                  ))}
                </>
              )}
            </div>

            {hasMore && !loadingMore && (
              <InfiniteScrollSentinel
                onIntersect={loadMore}
                enabled={!loading && !loadingMore}
              />
            )}

            {loadingMore && (
              <div className="py-4 text-center" aria-live="polite" aria-label="Loading more songs">
                <div className="inline-flex h-5 w-5 animate-spin rounded-full border-2 border-accent border-t-transparent" />
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

export default function DiscoverPage() {
  return (
    <Suspense fallback={<DiscoverPageSkeleton />}>
      <DiscoverPageInner />
    </Suspense>
  );
}

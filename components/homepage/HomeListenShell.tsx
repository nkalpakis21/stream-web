'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useCallback, useRef, useState } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useCoverModerationEnabled } from '@/components/providers/CoverModerationProvider';
import { useOwnedArtistCount } from '@/hooks/useOwnedArtistCount';
import { LoggedInEmptyCreateBanner, LoggedOutCreateBand } from '@/components/homepage/HomeCreateBands';
import { EmptyAction } from '@/components/states/EmptyAction';
import { MaybeArtistLink } from '@/components/songs/MaybeArtistLink';
import { ArtistLinePlayCount } from '@/components/songs/PlayCount';
import { InfiniteScrollSentinel } from '@/components/discover/InfiniteScrollSentinel';
import { resolveCoverPoster, type CoverFields } from '@/lib/covers/resolve';
import { resolveVisibleCover } from '@/lib/covers/moderation';
import { isOptimizableCoverUrl } from '@/lib/covers/optimizableImage';
import { useSongPlayer } from '@/components/songs/SongPlayerProvider';
import { useLiveChat } from '@/components/liveChat/useLiveChat';
import { LiveChatSlot } from '@/components/liveChat/LiveChatView';
import { PinnedWeek } from '@/components/homepage/PinnedWeek';
import { StoriesHome } from '@/components/stories/StoriesHome';
import { useStoriesEnabled } from '@/hooks/useStoriesEnabled';
import { PodcastsShelf } from '@/components/podcasts/PodcastsShelf';
import type { ArtistCardDisplay } from '@/lib/artists/cardDisplay';
import type { ArtistCoinQuote } from '@/lib/brand/coinStats';
import type { SongDocument } from '@/types/firestore';
import './home-h.css';

const ALL_SONGS_PAGE = 24;

export interface ListenTrack {
  id: string;
  title: string;
  artistName: string;
  artistId: string;
  artistPhotoUrl: string | null;
  artistLinkable: boolean;
  cover: CoverFields;
  emptyInitials?: string | null;
  playCount?: number | null;
  /** Kept for the coins flag. Home H does not render price, 24h, or mcap. */
  ticker?: string | null;
  coinIcon?: string | null;
  coin?: ArtistCoinQuote | null;
}

interface HomeListenShellProps {
  heat: ListenTrack[];
  dropped: ListenTrack[];
  songs: ListenTrack[];
  songsHasMore?: boolean;
}

function NowPlayingBadge({ songId }: { songId: string }) {
  const { nowPlaying, isPlaying } = useSongPlayer();
  if (!isPlaying || nowPlaying?.songId !== songId) return null;
  return <span className="hh-now">Now playing</span>;
}

function CoverFace({ track, label }: { track: ListenTrack; label: string }) {
  const poster = resolveCoverPoster(track.cover);
  const optimized = poster != null && isOptimizableCoverUrl(poster);
  return (
    <Link href={`/songs/${track.id}`} className="hh-cover" aria-label={label}>
      {poster && optimized ? (
        <Image
          src={poster}
          alt=""
          width={384}
          height={384}
          quality={75}
          sizes="384px"
          className="hh-photo"
        />
      ) : poster ? (
        <span className="hh-img" style={{ backgroundImage: `url("${poster.replace(/"/g, '%22')}")` }} />
      ) : (
        <span className="hh-empty">{track.emptyInitials || ''}</span>
      )}
      <NowPlayingBadge songId={track.id} />
    </Link>
  );
}

function ArtistLine({ track }: { track: ListenTrack }) {
  return (
    <p className="hh-artist">
      <MaybeArtistLink
        artistId={track.artistId}
        linkable={track.artistLinkable}
        className="hh-name"
        dataEntity="artist"
      >
        {track.artistName}
      </MaybeArtistLink>
      <ArtistLinePlayCount count={track.playCount} />
    </p>
  );
}

function HeatTile({ track }: { track: ListenTrack }) {
  return (
    <article className="hh-tile">
      <CoverFace track={track} label={track.title} />
      <Link href={`/songs/${track.id}`} className="hh-title" data-entity="track">
        {track.title}
      </Link>
      <ArtistLine track={track} />
    </article>
  );
}

function SongRowCard({ track }: { track: ListenTrack }) {
  return (
    <article className="hh-row">
      <CoverFace track={track} label={track.title} />
      <div className="hh-copy">
        <Link href={`/songs/${track.id}`} className="hh-title" data-entity="track">
          {track.title}
        </Link>
        <ArtistLine track={track} />
      </div>
    </article>
  );
}

function SectionHead({
  title,
  href,
  action,
  subtitle,
}: {
  title: string;
  href?: string;
  action?: string;
  subtitle?: string;
}) {
  return (
    <div className="hh-head">
      <div>
        <h2>{title}</h2>
        {subtitle ? <p className="hh-sub">{subtitle}</p> : null}
      </div>
      {href && action ? (
        <Link href={href} className="hh-see">
          {action}
        </Link>
      ) : null}
    </div>
  );
}

function presentHomeSong(
  song: SongDocument,
  artists: Record<string, ArtistCardDisplay>,
  moderationEnabled: boolean
): ListenTrack {
  const display = artists[song.artistId];
  const artistName = display?.name || 'Artist';
  const artistPhotoUrl = display?.photoUrl ?? null;
  const visible = resolveVisibleCover(song, {
    enabled: moderationEnabled,
    faceUrl: artistPhotoUrl,
    artistName,
  });
  return {
    id: song.id,
    title: song.title,
    artistName,
    artistId: song.artistId,
    artistPhotoUrl,
    artistLinkable: display?.isPublic === true,
    cover: visible.fields,
    emptyInitials: visible.initials,
    playCount: song.playCount ?? 0,
    coin: null,
  };
}

function AllSongs({ initial, hasMore: initialHasMore }: { initial: ListenTrack[]; hasMore?: boolean }) {
  const moderationEnabled = useCoverModerationEnabled();
  const [songs, setSongs] = useState(initial);
  const [hasMore, setHasMore] = useState(Boolean(initialHasMore));
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingRef = useRef(false);

  const loadMore = useCallback(async () => {
    if (loadingRef.current || !hasMore || songs.length === 0) return;
    const cursor = songs[songs.length - 1]?.id;
    if (!cursor) return;
    loadingRef.current = true;
    setLoadingMore(true);
    try {
      const response = await fetch(
        `/api/discover/songs?sort=new&limit=${ALL_SONGS_PAGE}&cursor=${encodeURIComponent(cursor)}`
      );
      if (!response.ok) return;
      const data = (await response.json()) as {
        songs?: SongDocument[];
        artists?: Record<string, ArtistCardDisplay>;
        hasMore?: boolean;
      };
      const next = (data.songs ?? []).map(song =>
        presentHomeSong(song, data.artists ?? {}, moderationEnabled)
      );
      setSongs(current => [
        ...current,
        ...next.filter(row => !current.some(have => have.id === row.id)),
      ]);
      setHasMore(data.hasMore === true);
    } finally {
      loadingRef.current = false;
      setLoadingMore(false);
    }
  }, [hasMore, moderationEnabled, songs]);

  return (
    <section>
      <SectionHead
        title="All songs"
        href="/discover"
        action="See all"
        subtitle="Every playable song on Streamstar"
      />
      {songs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border py-12">
          <EmptyAction message="No songs yet." href="/discover" label="Discover" />
        </div>
      ) : (
        <div className="hh-rows">
          {songs.map(track => (
            <SongRowCard key={track.id} track={track} />
          ))}
        </div>
      )}
      {hasMore && !loadingMore ? (
        <InfiniteScrollSentinel onIntersect={() => void loadMore()} enabled={!loadingMore} />
      ) : null}
      {loadingMore ? (
        <div className="hh-more" aria-live="polite" aria-label="Loading more songs">
          <span className="hh-more-spin" />
        </div>
      ) : null}
    </section>
  );
}

export function HomeListenShell({ heat, dropped, songs, songsHasMore }: HomeListenShellProps) {
  const { user, loading: authLoading } = useAuth();
  const { hasArtists, loading: artistsLoading } = useOwnedArtistCount();
  const showLoggedOutBand = !authLoading && !user;
  const showEmptyManagerBanner = !authLoading && Boolean(user) && !artistsLoading && !hasArtists;
  const chat = useLiveChat();
  const { enabled: storiesEnabled } = useStoriesEnabled();
  const covers = [...heat, ...dropped, ...songs]
    .map(track => resolveCoverPoster(track.cover))
    .filter((url): url is string => Boolean(url));

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10">
      {showLoggedOutBand ? <LoggedOutCreateBand /> : null}
      <div className="grid items-start gap-6 min-[1024px]:grid-cols-[minmax(0,1fr)_320px] min-[1280px]:grid-cols-[minmax(0,1fr)_360px]">
        <LiveChatSlot chat={chat} covers={covers} />
        <div className="hh min-w-0 min-[1024px]:col-start-1 min-[1024px]:row-start-1">
          {storiesEnabled ? <StoriesHome /> : <PinnedWeek />}
          <section>
            <SectionHead title="Heat" />
            {heat.length === 0 ? (
              <EmptyAction message="No songs yet." href="/discover" label="Discover" />
            ) : (
              <div className="hh-heat">
                {heat.map(track => (
                  <HeatTile key={track.id} track={track} />
                ))}
              </div>
            )}
          </section>

          {showEmptyManagerBanner ? <LoggedInEmptyCreateBanner /> : null}

          <section>
            <SectionHead title="Just dropped" />
            {dropped.length === 0 ? (
              <EmptyAction message="No songs yet." href="/discover" label="Discover" />
            ) : (
              <div className="hh-rows">
                {dropped.map(track => (
                  <SongRowCard key={track.id} track={track} />
                ))}
              </div>
            )}
          </section>

          <PodcastsShelf />

          <AllSongs initial={songs} hasMore={songsHasMore} />
        </div>
      </div>
    </div>
  );
}

'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/providers/AuthProvider';
import { useOwnedArtistCount } from '@/hooks/useOwnedArtistCount';
import { LoggedInEmptyCreateBanner, LoggedOutCreateBand } from '@/components/homepage/HomeCreateBands';
import { EmptyAction } from '@/components/states/EmptyAction';
import { MaybeArtistLink } from '@/components/songs/MaybeArtistLink';
import { ArtistLinePlayCount } from '@/components/songs/PlayCount';
import { resolveCoverPoster, type CoverFields } from '@/lib/covers/resolve';
import { useSongPlayer } from '@/components/songs/SongPlayerProvider';
import { useLiveChat } from '@/components/liveChat/useLiveChat';
import { LiveChatSlot } from '@/components/liveChat/LiveChatView';
import { PinnedWeek } from '@/components/homepage/PinnedWeek';
import type { ArtistCoinQuote } from '@/lib/brand/coinStats';
import './home-h.css';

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
  return (
    <Link
      href={`/songs/${track.id}`}
      className="hh-cover"
      aria-label={label}
      style={poster ? { backgroundImage: `url("${poster}")` } : undefined}
    >
      {poster ? null : <span className="hh-empty">{track.emptyInitials || ''}</span>}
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

function mapPublicSongs(body: {
  songs?: Array<{
    id: string;
    title: string;
    artistId: string;
    artistName?: string | null;
    playCount?: number | null;
    albumCoverPath?: string | null;
    albumCoverThumbnail?: string | null;
    coverPosterUrl?: string | null;
    coverVideoUrl?: string | null;
    coverMotionStatus?: CoverFields['coverMotionStatus'];
  }>;
  artists?: Record<string, { name?: string; photoUrl?: string | null; isPublic?: boolean }>;
}): ListenTrack[] {
  const artists = body.artists ?? {};
  return (body.songs ?? []).map(song => {
    const artist = artists[song.artistId];
    return {
      id: song.id,
      title: song.title,
      artistName: artist?.name || song.artistName || 'Artist',
      artistId: song.artistId,
      artistPhotoUrl: artist?.photoUrl ?? null,
      artistLinkable: artist?.isPublic === true,
      cover: {
        albumCoverPath: song.albumCoverPath ?? null,
        albumCoverThumbnail: song.albumCoverThumbnail ?? null,
        coverPosterUrl: song.coverPosterUrl ?? null,
        coverVideoUrl: song.coverVideoUrl ?? null,
        coverMotionStatus: song.coverMotionStatus ?? null,
      },
      playCount: song.playCount ?? 0,
      coin: null,
    };
  });
}

function AllSongs({ initial, hasMore }: { initial: ListenTrack[]; hasMore: boolean }) {
  const [rows, setRows] = useState(initial);
  const [more, setMore] = useState(hasMore);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = () => {
    const next = rows.length + 12;
    setLoading(true);
    setFailed(false);
    void fetch(`/api/songs/public?limit=${next}`)
      .then(async response => {
        if (!response.ok) throw new Error('load');
        const body = (await response.json()) as Parameters<typeof mapPublicSongs>[0];
        const mapped = mapPublicSongs(body);
        setRows(mapped.length > 0 ? mapped : rows);
        setMore(mapped.length >= next);
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  };

  return (
    <section>
      <SectionHead
        title="All songs"
        subtitle="Every playable song on Streamstar"
        href="/discover?sort=new"
        action="Newest"
      />
      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border py-12">
          <EmptyAction message="No songs yet." href="/discover" label="Discover" />
        </div>
      ) : (
        <div className="hh-rows">
          {rows.map(track => (
            <SongRowCard key={track.id} track={track} />
          ))}
        </div>
      )}
      {more ? (
        <button type="button" className="hh-more" onClick={load} disabled={loading}>
          {loading ? 'Loading…' : failed ? 'Try again' : 'Load more'}
        </button>
      ) : null}
      <p className="hh-end">Every playable song, newest first.</p>
    </section>
  );
}

export function HomeListenShell({ heat, dropped, songs, songsHasMore = false }: HomeListenShellProps) {
  const { user, loading: authLoading } = useAuth();
  const { hasArtists, loading: artistsLoading } = useOwnedArtistCount();
  const showLoggedOutBand = !authLoading && !user;
  const showEmptyManagerBanner = !authLoading && Boolean(user) && !artistsLoading && !hasArtists;
  const chat = useLiveChat();
  const covers = [...heat, ...dropped, ...songs]
    .map(track => resolveCoverPoster(track.cover))
    .filter((url): url is string => Boolean(url));

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10">
      {showLoggedOutBand ? <LoggedOutCreateBand /> : null}
      <div className="grid items-start gap-6 min-[1024px]:grid-cols-[minmax(0,1fr)_320px] min-[1280px]:grid-cols-[minmax(0,1fr)_360px]">
        <LiveChatSlot chat={chat} covers={covers} />
        <div className="hh min-w-0 min-[1024px]:col-start-1 min-[1024px]:row-start-1">
          <PinnedWeek />
          <section>
            <SectionHead title="Heat" href="/discover?sort=heat" action="See all" />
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
            <SectionHead title="Just dropped" href="/discover?sort=new" action="See all" />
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

          <AllSongs initial={songs} hasMore={songsHasMore} />
        </div>
      </div>
    </div>
  );
}

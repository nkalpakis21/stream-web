'use client';

import Link from 'next/link';
import type { SongDocument } from '@/types/firestore';
import type { ArtistCoinQuote } from '@/lib/brand/coinStats';
import { PlayableArt } from '@/components/songs/PlayableArt';
import { CoinBadge } from '@/components/songs/CoinBadge';
import { MaybeArtistLink } from '@/components/songs/MaybeArtistLink';
import { ArtistLinePlayCount } from '@/components/songs/PlayCount';
import { formatPlayCount } from '@/lib/format/playCount';
import { resolveVisibleCover } from '@/lib/covers/moderation';
import { useCoverModerationEnabled } from '@/components/providers/CoverModerationProvider';
import type { ArtistCardDisplay } from '@/lib/artists/cardDisplay';

interface DiscoverSongCardProps {
  song: SongDocument;
  artistName?: string;
  artist?: ArtistCardDisplay | null;
  coin?: ArtistCoinQuote | null;
  ticker?: string | null;
  coinIcon?: string | null;
}

export function DiscoverSongCard({
  song,
  artistName,
  artist = null,
  ticker = null,
  coinIcon = null,
}: DiscoverSongCardProps) {
  const showTicker = Boolean(ticker?.trim());
  const name = artist?.name || artistName;
  const showPlayCount = formatPlayCount(song.playCount) != null;
  const linkable = artist?.isPublic === true;
  const photoUrl = artist?.photoUrl ?? null;
  const moderationEnabled = useCoverModerationEnabled();
  const visible = resolveVisibleCover(song, {
    enabled: moderationEnabled,
    faceUrl: photoUrl,
    artistName: name || 'Artist',
  });
  return (
    <article className="block min-w-0">
      <PlayableArt
        songId={song.id}
        title={song.title}
        artistName={name || 'Artist'}
        artistId={song.artistId}
        cover={visible.fields}
        emptyInitials={visible.initials}
        playback="visibility"
        durationSeconds={song.duration}
        href={`/songs/${song.id}`}
        compact
      />
      <div className="mt-1 min-w-0">
        <Link href={`/songs/${song.id}`} className="block min-w-0">
          <h3
            className="truncate font-semibold"
            style={{ fontSize: 12, lineHeight: '15px', color: 'var(--ink)' }}
            data-entity="track"
          >
            {song.title}
          </h3>
        </Link>
        {name || showTicker || showPlayCount ? (
          <div className="mt-0.5 flex min-w-0 items-center gap-1">
            {name ? (
              <MaybeArtistLink
                artistId={song.artistId}
                linkable={linkable}
                className="min-w-0 shrink truncate"
                style={{ fontSize: 11, lineHeight: '14px', color: 'var(--mute)' }}
                dataEntity="artist"
              >
                {name}
              </MaybeArtistLink>
            ) : null}
            <ArtistLinePlayCount count={song.playCount} separator={Boolean(name)} />
            <CoinBadge ticker={ticker} iconSrc={coinIcon} />
          </div>
        ) : null}
      </div>
    </article>
  );
}

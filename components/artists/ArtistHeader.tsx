'use client';

import { useAuth } from '@/components/providers/AuthProvider';
import { EditArtistName } from './EditArtistName';
import { MessageArtistButton } from './MessageArtistButton';
import { FollowButton } from './FollowButton';
import { FollowersList } from './FollowersList';
import { CoinBadge } from '@/components/songs/CoinBadge';
import { coinBadgeFromArtist } from '@/lib/brand/coin';
import { isHonestBio } from '@/lib/brand/bio';
import type { Plain } from '@/lib/serialize/toPlain';
import type { AIArtistDocument } from '@/types/firestore';

interface ArtistHeaderProps {
  artist: Plain<AIArtistDocument>;
  isOwner?: boolean;
  followerCount?: number | null;
}

export function ArtistHeader({
  artist,
  isOwner: propIsOwner,
  followerCount = null,
}: ArtistHeaderProps) {
  const { user } = useAuth();
  const isOwner = propIsOwner ?? (user?.uid === artist.ownerId);
  const bio = isHonestBio(artist.lore, artist.name) ? artist.lore.trim() : null;
  const coinBadge = coinBadgeFromArtist(artist);

  return (
    <div className="min-w-0 flex-1">
      <div className="mb-3 flex items-start justify-between gap-4">
        {isOwner ? (
          <EditArtistName artistId={artist.id} currentName={artist.name} />
        ) : (
          <h1 className="listen-h1" data-entity="artist">
            {artist.name}
          </h1>
        )}
      </div>
      {coinBadge ? (
        <div className="mb-3">
          <CoinBadge ticker={coinBadge.ticker} iconSrc={coinBadge.iconSrc} />
        </div>
      ) : null}
      <FollowersList artistId={artist.id} count={followerCount} />
      <div className="artist-header-actions">
        <FollowButton
          artistId={artist.id}
          ownerId={artist.ownerId}
          artistName={artist.name}
        />
        <MessageArtistButton
          artistId={artist.id}
          ownerId={artist.ownerId}
          className="artist-message"
        />
      </div>
      {bio ? (
        <p className="mt-6 text-base leading-relaxed text-[color:var(--ink)]/80 max-w-2xl">
          {bio}
        </p>
      ) : null}
    </div>
  );
}

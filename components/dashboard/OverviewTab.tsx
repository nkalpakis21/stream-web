'use client';

import Link from 'next/link';
import { StudioCreateTiles } from '@/components/dashboard/StudioCreateTiles';
import { UserArtistsSection } from '@/components/profile/UserArtistsSection';
import { UserSongsSection } from '@/components/profile/UserSongsSection';
import type { ArtistCardDisplay } from '@/lib/artists/cardDisplay';
import type { SongDocument, AIArtistDocument } from '@/types/firestore';

interface OverviewTabProps {
  songs: SongDocument[];
  artists: AIArtistDocument[];
  songArtistMap: Map<string, string>;
  artistDisplays: Map<string, ArtistCardDisplay>;
}

export function OverviewTab({
  songs,
  artists,
  songArtistMap,
  artistDisplays,
}: OverviewTabProps) {
  const recentSongs = songs.slice(0, 3);
  const recentArtists = artists.slice(0, 2);

  return (
    <div className="space-y-8">
      <StudioCreateTiles />

      {recentArtists.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[21px] leading-7 font-bold tracking-tight">Your artists</h2>
            <Link
              href="/dashboard?tab=artists"
              className="text-sm text-primary hover:opacity-80 transition-opacity"
            >
              View all →
            </Link>
          </div>
          <UserArtistsSection
            artists={recentArtists}
            songs={songs}
            displays={artistDisplays}
            embedded
          />
        </div>
      )}

      {recentSongs.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[21px] leading-7 font-bold tracking-tight">Your songs</h2>
            <Link
              href="/dashboard?tab=songs"
              className="text-sm text-primary hover:opacity-80 transition-opacity"
            >
              View all →
            </Link>
          </div>
          <UserSongsSection
            songs={recentSongs}
            songArtistMap={songArtistMap}
            artistDisplays={artistDisplays}
            ownerCatalog
            embedded
          />
        </div>
      )}

      {artists.length === 0 && songs.length === 0 && (
        <div className="rounded-xl border border-white/10 bg-card/40 px-4 py-10 text-center">
          <p className="text-sm text-muted-foreground">No artists yet. Use Artist to make your first one.</p>
        </div>
      )}
    </div>
  );
}

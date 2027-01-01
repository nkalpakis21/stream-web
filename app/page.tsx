import { Suspense } from 'react';
import { getHeatSongs, getPublicSongs } from '@/lib/services/songs';
import { getArtistCardContext } from '@/lib/server/artistDisplay';
import { HomeListenShell } from '@/components/homepage/HomeListenShell';
import { HomeListenSkeleton } from '@/components/homepage/HomeListenSkeleton';
import type { SongDocument } from '@/types/firestore';
import { isCoverModerationEnabled, resolveVisibleCover } from '@/lib/covers/moderation';

const HEAT_LIMIT = 8;
const DROPPED_LIMIT = 12;
const SONGS_LIMIT = 24;
const SONGS_FETCH = SONGS_LIMIT + 1;

export const revalidate = 120;

async function HomeListenContent() {
  const [latestSongs, topSongs] = await Promise.all([
    getPublicSongs(SONGS_FETCH),
    getHeatSongs(HEAT_LIMIT),
  ]);

  const heat = topSongs.length > 0 ? topSongs : latestSongs.slice(0, HEAT_LIMIT);
  const songs = latestSongs.slice(0, SONGS_LIMIT);
  const dropped = latestSongs.slice(0, DROPPED_LIMIT);
  const songsHasMore = latestSongs.length > SONGS_LIMIT;
  const unique = Array.from(new Map([...heat, ...dropped, ...songs].map(song => [song.id, song])).values());
  const { displays } = await getArtistCardContext(unique.map(song => song.artistId));
  const moderationEnabled = isCoverModerationEnabled();

  const present = (song: SongDocument) => {
    const display = displays.get(song.artistId);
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
  };

  return (
    <HomeListenShell
      heat={heat.map(present)}
      dropped={dropped.map(present)}
      songs={songs.map(present)}
      songsHasMore={songsHasMore}
    />
  );
}

export default function HomePage() {
  return (
    <main className="min-h-screen bg-background">
      <Suspense fallback={<HomeListenSkeleton />}>
        <HomeListenContent />
      </Suspense>
    </main>
  );
}

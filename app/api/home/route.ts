import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase/admin';
import { getArtistCardContext } from '@/lib/server/artistDisplay';
import {
  HOME_CACHE_CONTROL,
  HOME_HEAT_LIMIT,
  HOME_LATEST_LIMIT,
  buildHomeFeed,
  parseHeroSongId,
  type HomeFeedDeps,
  type HomeSourceSong,
} from '@/lib/server/homeFeed';
import { getHeatSongs, getPublicSongs, loadShelfVersionsBySong } from '@/lib/services/songs';
import { adminGetSong } from '@/lib/server/songsAdmin';
import type { AudioVersionRef } from '@/lib/songs/audioAvailability';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': HOME_CACHE_CONTROL },
  });
}

async function productionDeps(): Promise<HomeFeedDeps> {
  return {
    latest: async () => (await getPublicSongs(HOME_LATEST_LIMIT)) as HomeSourceSong[],
    heat: async () => (await getHeatSongs(HOME_HEAT_LIMIT)) as HomeSourceSong[],
    heroSongId: async () => {
      const snap = await getAdminDb().collection('config').doc('mobile').get();
      if (!snap.exists) return null;
      return parseHeroSongId(snap.data() as { heroSongId?: unknown });
    },
    songById: async (id) => {
      const song = await adminGetSong(id);
      if (!song) return null;
      return { ...song, id: song.id || id } as HomeSourceSong;
    },
    versionsFor: async (ids) => {
      const loaded = await loadShelfVersionsBySong(ids);
      const map = new Map<string, AudioVersionRef[] | null>();
      loaded.forEach((rows, id) => map.set(id, rows));
      return map;
    },
    artists: async (ids) => {
      const { displays } = await getArtistCardContext(ids);
      return displays;
    },
  };
}

/** GET /api/home. Public shelves only. Cached at the CDN for a minute. */
export async function GET() {
  try {
    const feed = await buildHomeFeed(await productionDeps());
    const { readPodcastsEnabled } = await import('@/lib/server/podcastsFlag');
    const { listPublicReadyEpisodes } = await import('@/lib/server/podcastsAdmin');
    const podcastsEnabled = await readPodcastsEnabled();
    const podcasts = podcastsEnabled
      ? (await listPublicReadyEpisodes(12)).map(episode => ({
          id: episode.id,
          seriesId: episode.seriesId,
          seriesTitle: episode.seriesTitle,
          title: episode.title,
          hostNames: episode.hostNames,
          durationSec: episode.durationSec,
          coverUrl: episode.coverUrl,
          audioUrl: episode.audioUrl,
          playCount: episode.playCount,
        }))
      : [];
    return json({ ...feed, podcastsEnabled, podcasts });
  } catch (error) {
    console.error('[api/home]', error instanceof Error ? error.message : 'failed');
    return NextResponse.json({ error: 'Could not load home' }, { status: 500 });
  }
}

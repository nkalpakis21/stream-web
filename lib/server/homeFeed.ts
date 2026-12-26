import { playableAudioUrl, type AudioVersionRef } from '@/lib/songs/audioAvailability';
import { resolveCoverPoster, type CoverFields } from '@/lib/covers/resolve';

export const HOME_CACHE_CONTROL = 'public, s-maxage=60, stale-while-revalidate=300';
export const HOME_HEAT_LIMIT = 8;
export const HOME_LATEST_LIMIT = 24;
export const HOME_DROPPED_LIMIT = 12;

/** Public Home row. No prompts, lyrics, or account fields. */
export type HomeFeedTrack = {
  id: string;
  title: string;
  artistId: string;
  artistName: string;
  artistPhotoUrl: string | null;
  /** Public artist id used in /artists/:id. Null when the artist page is private. */
  artistSlug: string | null;
  artistIsPublic: boolean;
  coverUrl: string | null;
  coverPosterUrl: string | null;
  coverVideoUrl: string | null;
  albumCoverPath: string | null;
  albumCoverThumbnail: string | null;
  coverMotionStatus: string | null;
  audioUrl: string | null;
  playCount: number;
  ownerId: string;
};

export type HomePodcastEpisode = {
  id: string;
  seriesId: string;
  seriesTitle: string;
  title: string;
  hostNames: string[];
  durationSec: number;
  coverUrl: string | null;
  audioUrl: string | null;
  playCount: number;
};

export type HomeFeed = {
  heat: HomeFeedTrack[];
  justDropped: HomeFeedTrack[];
  latest: HomeFeedTrack[];
  heroPin: HomeFeedTrack | null;
  podcastsEnabled: boolean;
  podcasts: HomePodcastEpisode[];
};

export type HomeSourceSong = CoverFields & {
  id: string;
  title?: string;
  artistId?: string;
  ownerId?: string;
  isPublic?: unknown;
  deletedAt?: unknown;
  audioReady?: unknown;
  playCount?: number;
};

export type HomeArtistCard = {
  id: string;
  name: string;
  photoUrl: string | null;
  isPublic: boolean;
};

export type HomeFeedDeps = {
  latest: () => Promise<HomeSourceSong[]>;
  heat: () => Promise<HomeSourceSong[]>;
  heroSongId: () => Promise<string | null>;
  songById: (id: string) => Promise<HomeSourceSong | null>;
  versionsFor: (ids: readonly string[]) => Promise<Map<string, AudioVersionRef[] | null>>;
  artists: (ids: readonly string[]) => Promise<Map<string, HomeArtistCard>>;
};

export function parseHeroSongId(data: { heroSongId?: unknown } | null | undefined): string | null {
  const raw = data?.heroSongId;
  if (typeof raw !== 'string') return null;
  const id = raw.trim();
  return id.length > 0 ? id : null;
}

function isPublicSong(song: HomeSourceSong | null | undefined): song is HomeSourceSong {
  return !!song && song.deletedAt == null && song.isPublic === true && song.audioReady !== false;
}

function listed(
  song: HomeSourceSong,
  versions: AudioVersionRef[] | null | undefined
): boolean {
  if (!isPublicSong(song)) return false;
  if (song.audioReady === true) return true;
  if (versions == null) return true;
  return playableAudioUrl(versions) != null;
}

function toTrack(
  song: HomeSourceSong,
  versions: AudioVersionRef[] | null | undefined,
  artist: HomeArtistCard | undefined
): HomeFeedTrack {
  const coverUrl = resolveCoverPoster(song);
  const name = artist?.name?.trim() || 'Artist';
  const isPublic = artist?.isPublic === true;
  return {
    id: song.id,
    title: typeof song.title === 'string' && song.title.trim() ? song.title.trim() : 'Untitled',
    artistId: song.artistId ?? '',
    artistName: name,
    artistPhotoUrl: artist?.photoUrl ?? null,
    artistSlug: isPublic ? artist.id : null,
    artistIsPublic: isPublic,
    coverUrl,
    coverPosterUrl: song.coverPosterUrl ?? null,
    coverVideoUrl: song.coverVideoUrl ?? null,
    albumCoverPath: song.albumCoverPath ?? null,
    albumCoverThumbnail: song.albumCoverThumbnail ?? null,
    coverMotionStatus: song.coverMotionStatus ?? null,
    audioUrl: versions && versions.length > 0 ? playableAudioUrl(versions) : null,
    playCount: song.playCount ?? 0,
    ownerId: typeof song.ownerId === 'string' ? song.ownerId : '',
  };
}

export async function buildHomeFeed(deps: HomeFeedDeps): Promise<HomeFeed> {
  const [latestSongs, heatSongs, heroId] = await Promise.all([
    deps.latest(),
    deps.heat(),
    deps.heroSongId(),
  ]);
  const heroSong = heroId ? await deps.songById(heroId) : null;
  const unique = new Map<string, HomeSourceSong>();
  for (const song of [...heatSongs, ...latestSongs]) {
    if (song?.id) unique.set(song.id, song);
  }
  if (heroSong?.id) unique.set(heroSong.id, heroSong);
  const songs = [...unique.values()];
  const versionIds = songs.filter(song => isPublicSong(song)).map(song => song.id);
  const [versions, artists] = await Promise.all([
    deps.versionsFor(versionIds),
    deps.artists(songs.map(song => song.artistId ?? '').filter(Boolean)),
  ]);

  const present = (song: HomeSourceSong): HomeFeedTrack | null => {
    const rows = versions.has(song.id) ? versions.get(song.id) : null;
    if (!listed(song, rows)) return null;
    const artist = song.artistId ? artists.get(song.artistId) : undefined;
    return toTrack(song, rows, artist);
  };

  const heat = (heatSongs.length > 0 ? heatSongs : latestSongs)
    .map(present)
    .filter((row): row is HomeFeedTrack => row != null)
    .slice(0, HOME_HEAT_LIMIT);
  const latest = latestSongs
    .map(present)
    .filter((row): row is HomeFeedTrack => row != null)
    .slice(0, HOME_LATEST_LIMIT);
  const hero = heroSong ? present(heroSong) : null;

  return {
    heat,
    justDropped: latest.slice(0, HOME_DROPPED_LIMIT),
    latest,
    heroPin: hero && hero.audioUrl ? hero : null,
    podcastsEnabled: false,
    podcasts: [],
  };
}

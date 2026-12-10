import type { AudioVersionRef } from '@/lib/songs/audioAvailability';
import { shareGateForAudience, type ShareGateSong } from '@/lib/songs/shareCard';

export const SONG_UNAVAILABLE_YET = "This song isn't available yet.";
export const SONG_UNAVAILABLE = "This song isn't available.";
/** "Yet" only while a song is still being made and younger than this. */
export const SONG_UNAVAILABLE_YET_MS = 60 * 60 * 1000;

function createdAtMillis(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (value && typeof value === 'object' && 'toMillis' in value) {
    const ms = (value as { toMillis?: () => unknown }).toMillis?.();
    if (typeof ms === 'number' && Number.isFinite(ms)) return ms;
  }
  return null;
}

function stillBeingMade(song: { generationStatus?: unknown; audioReady?: unknown }): boolean {
  if (song.generationStatus === 'failed') return false;
  return (
    song.audioReady === false ||
    song.generationStatus === 'pending' ||
    song.generationStatus === 'processing'
  );
}

/**
 * Copy for a song that exists but a non-owner cannot play.
 * "Yet" only while it is still being made and less than 60 minutes old.
 * Failed, deleted, missing, a missing createdAt, or anything older: the plain line.
 */
export function songUnavailableCopy(
  song: {
    deletedAt?: unknown;
    generationStatus?: unknown;
    audioReady?: unknown;
    createdAt?: unknown;
  } | null | undefined,
  nowMs: number = Date.now()
): string {
  if (!song || song.deletedAt || song.generationStatus === 'failed') return SONG_UNAVAILABLE;
  if (!stillBeingMade(song)) return SONG_UNAVAILABLE;
  const createdAt = createdAtMillis(song.createdAt);
  if (createdAt == null) return SONG_UNAVAILABLE;
  if (nowMs - createdAt >= SONG_UNAVAILABLE_YET_MS) return SONG_UNAVAILABLE;
  return SONG_UNAVAILABLE_YET;
}

/** Missing songs 404. An existing song a fan cannot play stays on the page. */
export function fanSongPageKind(
  song: ShareGateSong | null | undefined,
  viewerId: string | null | undefined,
  versions: readonly AudioVersionRef[] | null | undefined
): 'missing' | 'unavailable' | 'play' {
  if (!song) return 'missing';
  const owner =
    typeof viewerId === 'string' &&
    viewerId.length > 0 &&
    song.ownerId === viewerId &&
    !song.deletedAt;
  if (owner) return 'play';
  if (shareGateForAudience(song, viewerId, versions) !== 'public') return 'unavailable';
  return 'play';
}

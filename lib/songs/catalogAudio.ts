/**
 * Public shelves (New, Heat, Discover, search, feeds, sitemap) only list a
 * song that can play.
 * `audioReady: false` is a shell still waiting on its first file.
 * Older songs omit the flag. Those stay listed when a version has playable
 * audio, and drop when it does not. audioExpired still drops a song (#126).
 * A failed version read (`versions == null`) keeps a song that is not an
 * explicit shell, so a lookup error does not empty the shelf.
 * Firestore cannot express "flag is not false AND a version has a URL", so
 * callers over-fetch and apply `isPubliclyPlayable` after the read.
 */

import { playableAudioUrl, type AudioVersionRef } from '@/lib/songs/audioAvailability';

export interface CatalogSongRef {
  id?: string;
  isPublic?: unknown;
  deletedAt?: unknown;
  audioReady?: unknown;
}

/**
 * Fan-facing gate. Owners do not use this.
 * Hidden when `audioReady === false`, or when the version list is known and
 * has no playable URL. A missing `audioReady` with a playable URL stays.
 * `versions == null` means the read failed, not "there is no audio".
 */
export function isPubliclyPlayable(
  song: CatalogSongRef | null | undefined,
  versions: readonly AudioVersionRef[] | null | undefined
): boolean {
  if (!song || song.deletedAt) return false;
  if (song.isPublic !== true) return false;
  if (song.audioReady === false) return false;
  if (versions == null) return true;
  return playableAudioUrl(versions) != null;
}

export function isListedOnPublicShelf(
  song: CatalogSongRef | null | undefined,
  versions: readonly AudioVersionRef[] | null
): boolean {
  return isPubliclyPlayable(song, versions);
}

/** Same order as the input. This is the New / Heat / Discover / search gate. */
export function filterPublicShelf<T extends CatalogSongRef>(
  songs: readonly T[],
  versionsFor: (song: T) => readonly AudioVersionRef[] | null
): T[] {
  return songs.filter(song => isListedOnPublicShelf(song, versionsFor(song)));
}

/**
 * Feed Service
 * 
 * Handles fetching songs from followed artists for the user's feed.
 */

import {
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  startAfter,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/config';
import { COLLECTIONS } from '@/lib/firebase/collections';
import type { SongDocument } from '@/types/firestore';
import { getFollowingArtistIds } from './follows';
import { unplayablePublicSongIds } from './songs';
import {
  SHELF_BATCH_GUARD,
  decodeShelfCursor,
  encodeShelfCursor,
  isAfterShelfCursor,
  mergeFollowedChunks,
  walkShelfBatches,
  type ShelfSongRef,
} from '@/lib/songs/shelfPage';

const FEED_WINDOW_CAP = 80;

function feedWindowSize(limitCount: number): number {
  return Math.min(Math.max(limitCount * 4, limitCount), FEED_WINDOW_CAP);
}

function toShelfSong(song: SongDocument): SongDocument & ShelfSongRef {
  const createdAtMs =
    song.createdAt && typeof song.createdAt.toMillis === 'function' ? song.createdAt.toMillis() : 0;
  return { ...song, createdAtMs };
}

/**
 * Page a newest-first raw list. The cursor is createdAt + id, so a hidden
 * cursor song does not have to appear in the playable list.
 */
async function pageRawSongs(
  raw: SongDocument[],
  limitCount: number,
  cursor: string | null,
  moreBeyond: boolean
): Promise<{ songs: SongDocument[]; nextCursor: string | null; hasMore: boolean }> {
  const start = decodeShelfCursor(cursor);
  const ordered = raw
    .map(toShelfSong)
    .filter(song => !start || isAfterShelfCursor(song, start));
  const blocked = await unplayablePublicSongIds(ordered);
  const page = walkShelfBatches(
    [ordered],
    limitCount,
    song => !blocked.has(song.id)
  );
  const last = ordered[ordered.length - 1];
  const filled = page.songs.length >= limitCount;
  const nextCursor = filled
    ? page.nextCursor
    : last
      ? encodeShelfCursor(last)
      : null;
  return {
    songs: page.songs,
    nextCursor: filled || moreBeyond ? nextCursor : null,
    hasMore: filled ? page.hasMore || moreBeyond : moreBeyond,
  };
}

/**
 * Get paginated songs from artists the user follows
 * 
 * Uses Firestore `in` query (max 10 artists) or batch queries for more.
 * Returns paginated results with cursor.
 */
export async function getFollowedArtistsSongs(
  userId: string,
  limitCount: number = 20,
  cursor: string | null = null
): Promise<{
  songs: SongDocument[];
  nextCursor: string | null;
  hasMore: boolean;
}> {
  // Get list of artist IDs user is following
  const followingArtistIds = await getFollowingArtistIds(userId);

  if (followingArtistIds.length === 0) {
    return {
      songs: [],
      nextCursor: null,
      hasMore: false,
    };
  }

  const groups: string[][] = [];
  for (let i = 0; i < followingArtistIds.length; i += 10) {
    groups.push(followingArtistIds.slice(i, i + 10));
  }
  return loadFollowedPage(groups, limitCount, cursor);
}

async function loadFollowedPage(
  groups: string[][],
  limitCount: number,
  cursor: string | null
): Promise<{ songs: SongDocument[]; nextCursor: string | null; hasMore: boolean }> {
  const window = feedWindowSize(limitCount);
  const cursors: Array<import('firebase/firestore').QueryDocumentSnapshot | null> = groups.map(() => null);
  const raw: SongDocument[] = [];
  let moreBeyond = false;
  for (let round = 0; round < SHELF_BATCH_GUARD; round += 1) {
    const chunks = await Promise.all(
      groups.map((artistIds, index) => fetchRawArtistSongs(artistIds, window, cursors[index]))
    );
    let added = 0;
    chunks.forEach((chunk, index) => {
      raw.push(...chunk.songs);
      cursors[index] = chunk.last;
      added += chunk.songs.length;
      if (chunk.full) moreBeyond = true;
    });
    const merged = mergeFollowedChunks([raw.map(toShelfSong)]);
    const page = await pageRawSongs(merged, limitCount, cursor, moreBeyond && added > 0);
    if (page.songs.length >= limitCount || added === 0 || chunks.every(chunk => !chunk.full)) {
      return page;
    }
  }
  const merged = mergeFollowedChunks([raw.map(toShelfSong)]);
  return pageRawSongs(merged, limitCount, cursor, true);
}

async function fetchRawArtistSongs(
  artistIds: string[],
  window: number,
  after: import('firebase/firestore').QueryDocumentSnapshot | null
): Promise<{
  songs: SongDocument[];
  last: import('firebase/firestore').QueryDocumentSnapshot | null;
  full: boolean;
}> {
  const size = window + 1;
  const build = (withDeleted: boolean) => {
    const base = [
      where('artistId', 'in', artistIds),
      where('isPublic', '==', true),
      ...(withDeleted ? [where('deletedAt', '==', null)] : []),
      orderBy('createdAt', 'desc'),
    ];
    return after
      ? query(collection(db, COLLECTIONS.songs), ...base, startAfter(after), limit(size))
      : query(collection(db, COLLECTIONS.songs), ...base, limit(size));
  };
  try {
    const snapshot = await getDocs(build(true));
    const songs = snapshot.docs.map(songDoc => songDoc.data() as SongDocument).filter(song => !song.deletedAt);
    const full = snapshot.size > window;
    const kept = full ? snapshot.docs.slice(0, window) : snapshot.docs;
    return {
      songs: full ? songs.slice(0, window) : songs,
      last: kept[kept.length - 1] ?? null,
      full,
    };
  } catch (error: any) {
    if (error?.code !== 'failed-precondition' && !error?.message?.includes('index')) throw error;
    console.warn('[getFollowedArtistsSongs] Composite index missing, using fallback');
    const snapshot = await getDocs(
      query(
        collection(db, COLLECTIONS.songs),
        where('isPublic', '==', true),
        orderBy('createdAt', 'desc'),
        limit(size)
      )
    );
    const songs = snapshot.docs
      .map(songDoc => songDoc.data() as SongDocument)
      .filter(song => !song.deletedAt && artistIds.includes(song.artistId))
      .sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis());
    const full = songs.length > window;
    return { songs: full ? songs.slice(0, window) : songs, last: null, full };
  }
}

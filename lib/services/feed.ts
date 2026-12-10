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
  getDoc,
  doc,
  startAfter,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/config';
import { COLLECTIONS } from '@/lib/firebase/collections';
import type { SongDocument } from '@/types/firestore';
import { getFollowingArtistIds } from './follows';
import { unplayablePublicSongIds } from './songs';
import {
  SHELF_BATCH_GUARD,
  decodeShelfCursor,
  followedPageAfterMissingCursor,
  pageFollowedGroups,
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

async function cursorSnapshot(
  cursor: string | null
): Promise<QueryDocumentSnapshot | null> {
  const decoded = decodeShelfCursor(cursor);
  if (!decoded) return null;
  try {
    const snap = await getDoc(doc(db, COLLECTIONS.songs, decoded.id));
    return snap.exists() ? snap : null;
  } catch (error) {
    console.warn('[getFollowedArtistsSongs] cursor read failed', error);
    return null;
  }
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
  const songs: SongDocument[] = [];
  let roundCursor = cursor;
  let hasMore = false;
  for (let round = 0; round < SHELF_BATCH_GUARD && songs.length < limitCount; round += 1) {
    const after = await cursorSnapshot(roundCursor);
    if (roundCursor && !after) {
      return followedPageAfterMissingCursor(songs.slice(0, limitCount));
    }
    const chunks = await Promise.all(
      groups.map(artistIds => fetchRawArtistSongs(artistIds, window, after))
    );
    const refs = chunks.map(chunk => ({
      songs: chunk.songs.map(toShelfSong),
      full: chunk.full,
    }));
    const candidates = refs.flatMap(group => group.songs);
    const blocked = await unplayablePublicSongIds(candidates);
    const page = pageFollowedGroups({
      groups: refs,
      limit: limitCount - songs.length,
      cursor: roundCursor,
      playable: song => !blocked.has(song.id),
    });
    if (page.hasMore && !page.nextCursor) {
      return followedPageAfterMissingCursor([...songs, ...page.songs].slice(0, limitCount));
    }
    songs.push(...page.songs);
    hasMore = page.hasMore;
    if (!page.hasMore || !page.nextCursor || page.nextCursor === roundCursor) break;
    roundCursor = page.nextCursor;
  }
  if (hasMore && !roundCursor) {
    return followedPageAfterMissingCursor(songs.slice(0, limitCount));
  }
  return {
    songs: songs.slice(0, limitCount),
    nextCursor: hasMore ? roundCursor : null,
    hasMore,
  };
}

async function fetchRawArtistSongs(
  artistIds: string[],
  window: number,
  after: QueryDocumentSnapshot | null
): Promise<{
  songs: SongDocument[];
  last: QueryDocumentSnapshot | null;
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

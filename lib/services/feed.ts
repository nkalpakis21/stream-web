/**
 * Feed Service
 * 
 * Handles fetching songs from followed artists for the user's feed.
 * The page cursor is createdAt plus song id, same as the public shelves.
 * Older clients may still send a bare song id.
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
  documentId,
  Timestamp,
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
  isAfterShelfCursor,
  pageFollowedGroups,
  type ShelfSongRef,
} from '@/lib/songs/shelfPage';

const FEED_WINDOW_CAP = 80;
const CURSOR_READ_ATTEMPTS = 2;

function feedWindowSize(limitCount: number): number {
  return Math.min(Math.max(limitCount * 4, limitCount), FEED_WINDOW_CAP);
}

function toShelfSong<T extends { id: string; createdAt?: { toMillis?: () => number }; createdAtMs?: number }>(
  song: T
): T & ShelfSongRef {
  const fromStamp =
    song.createdAt && typeof song.createdAt.toMillis === 'function' ? song.createdAt.toMillis() : null;
  const createdAtMs = fromStamp ?? (typeof song.createdAtMs === 'number' ? song.createdAtMs : 0);
  return { ...song, createdAtMs };
}

export interface FeedCursorDoc {
  exists: boolean;
  createdAtMs?: number;
  createdAt?: Timestamp;
}

/** Position passed to startAfter(createdAt, id). */
export interface FeedCursorAnchor {
  createdAtMs: number;
  id: string;
  createdAt?: Timestamp;
}

export interface FollowedPageDeps<T extends ShelfSongRef> {
  readCursorDoc?: (id: string) => Promise<FeedCursorDoc>;
  fetchGroup?: (
    artistIds: string[],
    window: number,
    after: FeedCursorAnchor | null
  ) => Promise<{ songs: T[]; full: boolean }>;
  blockedIds?: (songs: readonly T[]) => Promise<Set<string>>;
}

function bareCursorId(cursor: string): string | null {
  if (cursor.includes('\n') || cursor.includes('\r')) return null;
  const id = cursor.trim();
  return id ? id : null;
}

/**
 * Place the next query. A hard-deleted createdAt+id cursor still resumes.
 * A network error is retried once, then falls back to that same cursor.
 * A bare song id (older clients) resumes from the document when the read works.
 * Two failed reads end that page. Starting over would repeat songs.
 */
async function resolveFeedCursor(
  cursor: string | null,
  read: (id: string) => Promise<FeedCursorDoc>
): Promise<{ stop: true } | { stop: false; after: FeedCursorAnchor | null }> {
  if (!cursor) return { stop: false, after: null };
  const decoded = decodeShelfCursor(cursor);
  const legacyId = decoded ? null : bareCursorId(cursor);
  if (!decoded && !legacyId) return { stop: true };
  const id = decoded?.id ?? legacyId!;

  let lastError: unknown = null;
  for (let attempt = 0; attempt < CURSOR_READ_ATTEMPTS; attempt += 1) {
    try {
      const cursorDoc = await read(id);
      if (cursorDoc.exists) {
        const fromDoc =
          typeof cursorDoc.createdAtMs === 'number'
            ? cursorDoc.createdAtMs
            : cursorDoc.createdAt?.toMillis?.() ?? 0;
        const createdAtMs = decoded?.createdAtMs ?? fromDoc;
        const exact =
          cursorDoc.createdAt &&
          typeof cursorDoc.createdAt.toMillis === 'function' &&
          cursorDoc.createdAt.toMillis() === createdAtMs
            ? cursorDoc.createdAt
            : undefined;
        return {
          stop: false,
          after: { createdAtMs, id, ...(exact ? { createdAt: exact } : {}) },
        };
      }
      if (decoded) {
        return { stop: false, after: { createdAtMs: decoded.createdAtMs, id: decoded.id } };
      }
      console.warn('[getFollowedArtistsSongs] cursor document is gone', id);
      return { stop: true };
    } catch (error) {
      lastError = error;
      if (attempt + 1 < CURSOR_READ_ATTEMPTS) {
        console.warn('[getFollowedArtistsSongs] cursor read failed, retrying', error);
        continue;
      }
    }
  }
  console.warn('[getFollowedArtistsSongs] cursor read failed', lastError);
  if (decoded) {
    return { stop: false, after: { createdAtMs: decoded.createdAtMs, id: decoded.id } };
  }
  // An id-only cursor has no createdAt. Restarting the query would repeat songs.
  return { stop: true };
}

async function readCursorDocument(id: string): Promise<FeedCursorDoc> {
  const snap = await getDoc(doc(db, COLLECTIONS.songs, id));
  if (!snap.exists()) return { exists: false };
  const data = snap.data() as SongDocument;
  return {
    exists: true,
    createdAtMs: data.createdAt?.toMillis?.() ?? 0,
    createdAt: data.createdAt,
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
  return loadFollowedPage<SongDocument & ShelfSongRef>(groups, limitCount, cursor);
}

export async function loadFollowedPage<T extends ShelfSongRef = SongDocument & ShelfSongRef>(
  groups: string[][],
  limitCount: number,
  cursor: string | null,
  deps: FollowedPageDeps<T> = {}
): Promise<{ songs: Array<T & ShelfSongRef>; nextCursor: string | null; hasMore: boolean }> {
  const readCursorDoc = deps.readCursorDoc ?? readCursorDocument;
  const fetchGroup =
    deps.fetchGroup ??
    ((artistIds: string[], window: number, after: FeedCursorAnchor | null) =>
      fetchRawArtistSongs(artistIds, window, after).then(chunk => ({
        songs: chunk.songs as unknown as T[],
        full: chunk.full,
      })));
  const blockedIds =
    deps.blockedIds ??
    ((songs: readonly T[]) => unplayablePublicSongIds(songs));
  const window = feedWindowSize(limitCount);
  const songs: Array<T & ShelfSongRef> = [];
  let roundCursor = cursor;
  let hasMore = false;
  for (let round = 0; round < SHELF_BATCH_GUARD && songs.length < limitCount; round += 1) {
    const resolved = await resolveFeedCursor(roundCursor, readCursorDoc);
    if (resolved.stop) {
      return followedPageAfterMissingCursor(songs.slice(0, limitCount));
    }
    const chunks = await Promise.all(
      groups.map(artistIds => fetchGroup(artistIds, window, resolved.after))
    );
    const refs = chunks.map(chunk => ({
      songs: chunk.songs.map(song => toShelfSong(song)),
      full: chunk.full,
    }));
    const candidates = refs.flatMap(group => group.songs);
    const blocked = await blockedIds(candidates);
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
  after: FeedCursorAnchor | null
): Promise<{
  songs: SongDocument[];
  full: boolean;
}> {
  const size = window + 1;
  const createdAt = after ? (after.createdAt ?? Timestamp.fromMillis(after.createdAtMs)) : null;
  const build = (withDeleted: boolean) => {
    const base = [
      where('artistId', 'in', artistIds),
      where('isPublic', '==', true),
      ...(withDeleted ? [where('deletedAt', '==', null)] : []),
      orderBy('createdAt', 'desc'),
      // Same direction as the index's implicit __name__ field. No new index.
      orderBy(documentId(), 'desc'),
    ];
    return createdAt && after
      ? query(
          collection(db, COLLECTIONS.songs),
          ...base,
          startAfter(createdAt, after.id),
          limit(size)
        )
      : query(collection(db, COLLECTIONS.songs), ...base, limit(size));
  };
  try {
    const snapshot = await getDocs(build(true));
    const songs = snapshot.docs.map(songDoc => songDoc.data() as SongDocument).filter(song => !song.deletedAt);
    const full = snapshot.size > window;
    return {
      songs: full ? songs.slice(0, window) : songs,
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
        ...(createdAt ? [startAfter(createdAt)] : []),
        limit(size)
      )
    );
    const songs = snapshot.docs
      .map(songDoc => songDoc.data() as SongDocument)
      .filter(song => !song.deletedAt && artistIds.includes(song.artistId))
      .filter(song => {
        if (!after) return true;
        const createdAtMs = song.createdAt?.toMillis?.() ?? 0;
        return isAfterShelfCursor({ id: song.id, createdAtMs }, after);
      })
      .sort((a, b) => {
        const delta = b.createdAt.toMillis() - a.createdAt.toMillis();
        if (delta !== 0) return delta;
        if (a.id === b.id) return 0;
        return a.id < b.id ? 1 : -1;
      });
    const full = songs.length > window;
    return { songs: full ? songs.slice(0, window) : songs, full };
  }
}

/**
 * Public shelves page after the read. A batch that is mostly shells does not
 * end the page: callers hand in up to SHELF_BATCH_GUARD batches. The cursor is
 * the last fetched document (createdAt + id), including one that was filtered
 * out, so the next page does not depend on that song still being in the list.
 */

export const SHELF_BATCH_GUARD = 5;

export interface ShelfSongRef {
  id: string;
  createdAtMs: number;
}

/**
 * Stop this page when the cursor cannot place another query.
 * A createdAt+id cursor whose document was hard-deleted does not use this.
 * That page resumes with startAfter(createdAt, id). A legacy id whose
 * document is gone still stops, because that cursor has no createdAt.
 */
export function followedPageAfterMissingCursor<T>(songs: readonly T[]): {
  songs: T[];
  nextCursor: null;
  hasMore: false;
} {
  return { songs: [...songs], nextCursor: null, hasMore: false };
}

/** Append a followed-feed page. A song id already shown, or repeated in the page, stays once. */
export function appendFollowedSongs<T extends { id: string }>(
  current: readonly T[],
  page: readonly T[]
): T[] {
  const seen = new Set(current.map(song => song.id));
  const next: T[] = [];
  for (const song of current) next.push(song);
  for (const song of page) {
    if (seen.has(song.id)) continue;
    seen.add(song.id);
    next.push(song);
  }
  return next;
}

export function encodeShelfCursor(song: ShelfSongRef): string {
  return `${song.createdAtMs}\n${song.id}`;
}

export function decodeShelfCursor(
  cursor: string | null | undefined
): { createdAtMs: number; id: string } | null {
  if (!cursor) return null;
  const breakAt = cursor.indexOf('\n');
  if (breakAt <= 0) return null;
  const createdAtMs = Number(cursor.slice(0, breakAt));
  const id = cursor.slice(breakAt + 1);
  if (!Number.isFinite(createdAtMs) || !id) return null;
  return { createdAtMs, id };
}

/** Newest-first. True when `song` belongs on the page after `cursor`. */
export function isAfterShelfCursor(
  song: ShelfSongRef,
  cursor: { createdAtMs: number; id: string }
): boolean {
  if (song.createdAtMs < cursor.createdAtMs) return true;
  if (song.createdAtMs > cursor.createdAtMs) return false;
  return song.id < cursor.id;
}

function isNewer(a: ShelfSongRef, b: ShelfSongRef): boolean {
  if (a.createdAtMs !== b.createdAtMs) return a.createdAtMs > b.createdAtMs;
  return a.id > b.id;
}

/**
 * Groups queried separately do not share a depth. A full batch's oldest song
 * is that group's cutoff. Only songs at or after the newest of those cutoffs
 * are safe to show. The cursor is the last safe song this page consumed.
 */
export function pageFollowedGroups<T extends ShelfSongRef>(input: {
  groups: ReadonlyArray<{ songs: readonly T[]; full: boolean }>;
  limit: number;
  cursor?: string | null;
  playable?: (song: T) => boolean;
}): { songs: T[]; nextCursor: string | null; hasMore: boolean } {
  const start = decodeShelfCursor(input.cursor ?? null);
  const playable = input.playable ?? (() => true);
  const visible = input.groups.map(group => ({
    songs: group.songs.filter(song => !start || isAfterShelfCursor(song, start)),
    full: group.full,
  }));
  const cutoffs = visible
    .filter(group => group.full && group.songs.length > 0)
    .map(group => group.songs[group.songs.length - 1]);
  const cutoff = cutoffs.reduce<T | null>((newest, song) => {
    if (!newest || isNewer(song, newest)) return song;
    return newest;
  }, null);
  const merged = mergeFollowedChunks(visible.map(group => group.songs));
  const safe = cutoff ? merged.filter(song => !isAfterShelfCursor(song, cutoff)) : merged;
  const songs: T[] = [];
  let lastKept: T | null = null;
  for (let index = 0; index < safe.length; index += 1) {
    const song = safe[index];
    lastKept = song;
    if (playable(song)) songs.push(song);
    if (songs.length === input.limit) {
      const moreInSafe = index < safe.length - 1;
      const moreBeyond = visible.some(group => group.full);
      return {
        songs,
        nextCursor: encodeShelfCursor(song),
        hasMore: moreInSafe || moreBeyond,
      };
    }
  }
  const moreBeyond = visible.some(group => group.full);
  return {
    songs,
    nextCursor: lastKept && moreBeyond ? encodeShelfCursor(lastKept) : null,
    hasMore: moreBeyond,
  };
}

export function mergeFollowedChunks<T extends ShelfSongRef>(
  chunks: readonly (readonly T[])[]
): T[] {
  const byId = new Map<string, T>();
  for (const chunk of chunks) {
    for (const song of chunk) byId.set(song.id, song);
  }
  return [...byId.values()].sort((a, b) => {
    if (a.createdAtMs !== b.createdAtMs) return b.createdAtMs - a.createdAtMs;
    if (a.id === b.id) return 0;
    return a.id < b.id ? 1 : -1;
  });
}

/**
 * Walk fetched batches in order. `batches` are already newest-first.
 * Songs that are not strictly after `cursor` are skipped, so a hidden cursor
 * song does not have to be in the playable list.
 * The cursor on the way out is the last document fetched, not the last one kept.
 */
export function walkShelfBatches<T extends ShelfSongRef>(
  batches: readonly (readonly T[])[],
  limit: number,
  playable: (song: T) => boolean,
  cursor: string | null = null
): { songs: T[]; nextCursor: string | null; hasMore: boolean } {
  const start = decodeShelfCursor(cursor);
  const songs: T[] = [];
  let lastFetched: T | null = null;
  const rounds = Math.min(batches.length, SHELF_BATCH_GUARD);
  for (let batchIndex = 0; batchIndex < rounds; batchIndex += 1) {
    const batch = batches[batchIndex];
    if (batch.length === 0) {
      return {
        songs,
        nextCursor: null,
        hasMore: false,
      };
    }
    for (let index = 0; index < batch.length; index += 1) {
      const song = batch[index];
      if (start && !isAfterShelfCursor(song, start)) continue;
      lastFetched = song;
      if (playable(song)) songs.push(song);
      if (songs.length === limit) {
        const moreInBatch = index < batch.length - 1;
        const moreBatches = batchIndex < batches.length - 1;
        return {
          songs,
          nextCursor: encodeShelfCursor(song),
          hasMore: moreInBatch || moreBatches,
        };
      }
    }
  }
  const moreUnread = batches.length > SHELF_BATCH_GUARD;
  return {
    songs,
    nextCursor: lastFetched && moreUnread ? encodeShelfCursor(lastFetched) : null,
    hasMore: moreUnread,
  };
}

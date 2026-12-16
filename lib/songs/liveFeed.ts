/**
 * Live followed-feed updates. A `removed` event only means the song left the
 * listener query. Its payload is stale. `playable` for that event is the
 * fresh document: keep the song when the read fails or the doc can still play,
 * and drop it when the fresh doc is missing, private, deleted, or not ready.
 * A newer event for the same song beats a slower read. The stale read is ignored.
 */

export const LIVE_VERSION_READS = 5;

export interface FreshSongDoc {
  exists: boolean;
  deletedAt?: unknown;
  isPublic?: unknown;
  audioReady?: unknown;
}

/** Null means the fresh read failed. A failed read keeps the song. */
export function removedSongStays(fresh: FreshSongDoc | null): boolean {
  if (!fresh) return true;
  if (!fresh.exists || fresh.deletedAt || fresh.isPublic !== true || fresh.audioReady === false) {
    return false;
  }
  return true;
}

export interface LiveFeedChange<T extends { id: string }> {
  type: 'added' | 'modified' | 'removed';
  song: T;
  playable: boolean;
}

export async function mapInPool<T, R>(
  items: readonly T[],
  size: number,
  run: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(Math.max(size, 1), items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await run(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

export function nextLiveFeed<T extends { id: string }>(
  current: readonly T[],
  changes: readonly LiveFeedChange<T>[],
  createdAtMs: (song: T) => number
): T[] {
  const next = current.slice();
  for (const change of changes) {
    const without = next.filter(song => song.id !== change.song.id);
    if (change.type === 'removed') {
      if (change.playable) continue;
      next.length = 0;
      next.push(...without);
      continue;
    }
    next.length = 0;
    next.push(...without);
    if (!change.playable) continue;
    const stamp = createdAtMs(change.song);
    const index = next.findIndex(song => {
      const existing = createdAtMs(song);
      if (existing !== stamp) return existing < stamp;
      return song.id < change.song.id;
    });
    if (index === -1) next.push(change.song);
    else next.splice(index, 0, change.song);
  }
  return next;
}

/** Token for one live event. A later event for the same song gets a new token. */
export function noteLiveFeedEpoch(epochs: Map<string, number>, songId: string): number {
  const token = (epochs.get(songId) ?? 0) + 1;
  epochs.set(songId, token);
  return token;
}

/**
 * Keep reads that still match the latest event for that song.
 * A slower `removed` read is dropped once a newer event has been noted.
 */
export function selectCurrentLiveChanges<T extends { id: string }>(
  epochs: ReadonlyMap<string, number>,
  changes: readonly (LiveFeedChange<T> & { epoch: number })[]
): LiveFeedChange<T>[] {
  const current: LiveFeedChange<T>[] = [];
  for (const change of changes) {
    if (epochs.get(change.song.id) !== change.epoch) continue;
    current.push({ type: change.type, song: change.song, playable: change.playable });
  }
  return current;
}

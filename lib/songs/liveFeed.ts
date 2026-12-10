/**
 * Live followed-feed updates. A modified song is inserted in newest-first
 * order when it becomes playable, and removed when it is not.
 */

export interface LiveFeedChange<T extends { id: string }> {
  type: 'added' | 'modified' | 'removed';
  song: T;
  playable: boolean;
}

export function nextLiveFeed<T extends { id: string }>(
  current: readonly T[],
  changes: readonly LiveFeedChange<T>[],
  createdAtMs: (song: T) => number
): T[] {
  const next = current.slice();
  for (const change of changes) {
    const without = next.filter(song => song.id !== change.song.id);
    next.length = 0;
    next.push(...without);
    const drop =
      change.type === 'removed' || !change.playable;
    if (drop) continue;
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

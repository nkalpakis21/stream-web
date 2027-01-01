/**
 * Home Heat can be pinned from `config/mobile.heatSongIds`.
 * Missing, empty, or fully unresolved lists fall back to play-count ranking.
 */

export type HeatSongRef = {
  id: string;
  isPublic?: unknown;
  deletedAt?: unknown;
};

export type HeatSongsDeps<T extends HeatSongRef> = {
  heatSongIds: () => Promise<unknown>;
  songById: (id: string) => Promise<T | null>;
  omitUnplayable: (songs: readonly T[]) => Promise<T[]>;
  fallback: (limitCount: number) => Promise<T[]>;
};

/** Ordered unique song ids from config. Non-strings and blanks are dropped. */
export function parseHeatSongIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const value of raw) {
    if (typeof value !== 'string') continue;
    const id = value.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

export function isHeatEligibleSong(
  song: HeatSongRef | null | undefined
): song is HeatSongRef {
  return !!song && song.isPublic === true && !song.deletedAt;
}

/**
 * Keep config order. Drop ids that did not load, plus private and deleted songs.
 */
export function selectCuratedHeatSongs<T extends HeatSongRef>(
  ids: readonly string[],
  songsById: ReadonlyMap<string, T | null | undefined>
): T[] {
  const selected: T[] = [];
  for (const id of ids) {
    const song = songsById.get(id);
    if (!isHeatEligibleSong(song)) continue;
    selected.push(song);
  }
  return selected;
}

/**
 * Curated Heat when at least one configured song is public, live, and playable.
 * Otherwise the current getTopSongs ranking.
 */
export async function resolveHeatSongs<T extends HeatSongRef>(
  limitCount: number,
  deps: HeatSongsDeps<T>
): Promise<T[]> {
  const ids = parseHeatSongIds(await deps.heatSongIds());
  if (ids.length === 0) return deps.fallback(limitCount);

  const loaded = await Promise.all(
    ids.map(async id => {
      try {
        const song = await deps.songById(id);
        if (!song) return null;
        return song.id ? song : { ...song, id };
      } catch {
        return null;
      }
    })
  );

  const songsById = new Map<string, T>();
  for (let i = 0; i < ids.length; i += 1) {
    const song = loaded[i];
    if (song) songsById.set(ids[i], song);
  }

  const eligible = selectCuratedHeatSongs(ids, songsById);
  const playable = await deps.omitUnplayable(eligible);
  if (playable.length === 0) return deps.fallback(limitCount);
  return playable.slice(0, Math.max(0, limitCount));
}

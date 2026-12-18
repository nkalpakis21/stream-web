import { playableAudioUrl, type AudioVersionRef } from '@/lib/songs/audioAvailability';

type ShelfRef = {
  id: string;
  deletedAt?: unknown;
  isPublic?: unknown;
  audioReady?: unknown;
};

/** Ids that still need a version read. audioReady true is already playable. */
export function shelfVersionIds(songs: readonly ShelfRef[]): {
  blocked: Set<string>;
  needsVersions: string[];
} {
  const blocked = new Set<string>();
  const needsVersions: string[] = [];
  for (const song of songs) {
    if (song.deletedAt || song.isPublic !== true || song.audioReady === false) {
      blocked.add(song.id);
      continue;
    }
    if (song.audioReady === true) continue;
    needsVersions.push(song.id);
  }
  return { blocked, needsVersions };
}

/** A null version list is a failed read and stays listed. An empty list is silence. */
export function blockSilentSongs(
  needsVersions: readonly string[],
  blocked: Set<string>,
  versions: Map<string, AudioVersionRef[] | null>
): Set<string> {
  const next = new Set(blocked);
  for (const id of needsVersions) {
    const rows = versions.has(id) ? (versions.get(id) ?? null) : null;
    if (rows == null) continue;
    if (playableAudioUrl(rows) == null) next.add(id);
  }
  return next;
}

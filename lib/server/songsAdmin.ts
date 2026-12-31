import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase/admin';
import { COLLECTIONS } from '@/lib/firebase/collections';
import type { GenerationDocument, SongDocument, SongVersionDocument } from '@/types/firestore';
import { isMissingIndexError } from '@/lib/server/indexError';
import { selectArtistPageSongs } from '@/lib/artists/ownerSongs';
import {
  countedPlayFieldUpdates,
  type PlayAttribution,
} from '@/lib/server/playAttribution';
import { fitUserText } from '@/lib/create/songRules';

const OWNER_ARTIST_SONG_LIMIT = 100;

/**
 * Every non-deleted song on this artist that belongs to ownerId, including private.
 * Call only after the verified viewer is that owner. Admin reads bypass rules, so
 * the query itself is constrained to ownerId and the result is filtered again.
 */
export async function adminListOwnerArtistSongs(
  artistId: string,
  ownerId: string,
  limitCount: number = OWNER_ARTIST_SONG_LIMIT
): Promise<SongDocument[]> {
  const songs = getAdminDb().collection(COLLECTIONS.songs);
  let docs: SongDocument[];
  try {
    const snap = await songs
      .where('artistId', '==', artistId)
      .where('ownerId', '==', ownerId)
      .orderBy('createdAt', 'desc')
      .limit(limitCount)
      .get();
    docs = snap.docs.map(doc => doc.data() as SongDocument);
  } catch (error) {
    if (!isMissingIndexError(error)) throw error;
    try {
      const snap = await songs.where('artistId', '==', artistId).where('ownerId', '==', ownerId).get();
      docs = snap.docs.map(doc => doc.data() as SongDocument);
    } catch (fallbackError) {
      if (!isMissingIndexError(fallbackError)) throw fallbackError;
      const snap = await songs
        .where('ownerId', '==', ownerId)
        .orderBy('createdAt', 'desc')
        .limit(limitCount)
        .get();
      docs = snap.docs
        .map(doc => doc.data() as SongDocument)
        .filter(song => song.artistId === artistId);
    }
  }
  return selectArtistPageSongs(docs, ownerId, ownerId, artistId).slice(0, limitCount);
}

/**
 * Versions for many songs. A missing key was not requested.
 * `[]` means the read succeeded and the song has no versions.
 * `null` means that song's read failed. Callers must keep the song.
 */
export async function adminListVersionsForSongs(
  songIds: readonly string[]
): Promise<Map<string, SongVersionDocument[] | null>> {
  const ids = [...new Set(songIds.filter(id => typeof id === 'string' && id.length > 0))];
  const map = new Map<string, SongVersionDocument[] | null>();
  if (ids.length === 0) return map;
  for (const id of ids) map.set(id, []);
  const versions = getAdminDb().collection(COLLECTIONS.songVersions);
  try {
    for (let i = 0; i < ids.length; i += 30) {
      const chunk = ids.slice(i, i + 30);
      const snap = await versions.where('songId', 'in', chunk).get();
      for (const doc of snap.docs) {
        const data = doc.data() as SongVersionDocument;
        const songId = typeof data.songId === 'string' ? data.songId : '';
        if (!songId || !map.has(songId)) continue;
        const list = map.get(songId) ?? [];
        if (list) {
          list.push(data.id ? data : { ...data, id: doc.id });
          map.set(songId, list);
        }
      }
    }
    return map;
  } catch (error) {
    console.warn('[adminListVersionsForSongs] batch read failed, reading per song', error);
    const filled = new Map<string, SongVersionDocument[] | null>();
    let next = 0;
    const workers = Array.from({ length: Math.min(5, ids.length) }, async () => {
      while (next < ids.length) {
        const index = next;
        next += 1;
        const songId = ids[index];
        try {
          filled.set(songId, await adminGetSongVersions(songId));
        } catch (readError) {
          console.warn('[adminListVersionsForSongs] version lookup failed', songId, readError);
          filled.set(songId, null);
        }
      }
    });
    await Promise.all(workers);
    return filled;
  }
}

export async function adminGetSong(songId: string): Promise<SongDocument | null> {
  const snap = await getAdminDb().collection(COLLECTIONS.songs).doc(songId).get();
  if (!snap.exists) return null;
  return snap.data() as SongDocument;
}

export async function adminGetSongVersions(songId: string): Promise<SongVersionDocument[]> {
  const collection = getAdminDb().collection(COLLECTIONS.songVersions);
  try {
    const snap = await collection
      .where('songId', '==', songId)
      .orderBy('versionNumber', 'asc')
      .get();
    return snap.docs.map((doc) => doc.data() as SongVersionDocument);
  } catch (error) {
    if (!isMissingIndexError(error)) throw error;
    const snap = await collection.where('songId', '==', songId).get();
    return snap.docs
      .map((doc) => doc.data() as SongVersionDocument)
      .sort((a, b) => a.versionNumber - b.versionNumber);
  }
}

function timeMillis(value: unknown): number {
  if (value && typeof value === 'object' && 'toMillis' in value) {
    const ms = (value as { toMillis: () => number }).toMillis();
    if (typeof ms === 'number' && Number.isFinite(ms)) return ms;
  }
  return 0;
}

/** Generations for a song the caller is already allowed to render. */
export async function adminGetSongGenerations(songId: string): Promise<GenerationDocument[]> {
  const collection = getAdminDb().collection(COLLECTIONS.generations);
  try {
    const snap = await collection.where('songId', '==', songId).orderBy('createdAt', 'desc').get();
    return snap.docs.map(doc => doc.data() as GenerationDocument);
  } catch (error) {
    if (!isMissingIndexError(error)) throw error;
    const snap = await collection.where('songId', '==', songId).get();
    return snap.docs
      .map(doc => doc.data() as GenerationDocument)
      .sort((a, b) => timeMillis(b.createdAt) - timeMillis(a.createdAt));
  }
}

export async function adminIncrementPlayCount(
  songId: string,
  attribution: PlayAttribution = { source: null, background: null }
): Promise<void> {
  const increment = FieldValue.increment(1);
  const updates = countedPlayFieldUpdates(attribution, 'counted', increment);
  await getAdminDb()
    .collection(COLLECTIONS.songs)
    .doc(songId)
    .update(updates ?? { playCount: increment });
}

export async function adminUpdateSongOwnerFields(
  songId: string,
  fields: { title?: string; incrementPlayCount?: boolean }
): Promise<void> {
  const updates: Record<string, unknown> = {};
  if (fields.title !== undefined) updates.title = fields.title;
  if (fields.incrementPlayCount) updates.playCount = FieldValue.increment(1);
  if (Object.keys(updates).length === 0) return;
  await getAdminDb().collection(COLLECTIONS.songs).doc(songId).update(updates);
}

/**
 * Soft-delete a song and notifications that point at it.
 * Caller must already have checked ownership.
 */
export async function adminSoftDeleteSong(songId: string): Promise<void> {
  const db = getAdminDb();
  const songRef = db.collection(COLLECTIONS.songs).doc(songId);
  const songSnap = await songRef.get();
  if (!songSnap.exists) {
    throw new Error('Song not found');
  }
  const song = songSnap.data() as SongDocument;
  if (song.deletedAt !== null) {
    throw new Error('Song is already deleted');
  }

  const notifications = await db
    .collection(COLLECTIONS.notifications)
    .where('songId', '==', songId)
    .get();

  const now = Timestamp.now();
  const batch = db.batch();
  let operationCount = 0;
  notifications.docs.forEach((notif) => {
    const data = notif.data() as { deletedAt?: unknown };
    if (data.deletedAt) return;
    if (operationCount >= 499) {
      throw new Error('Too many operations for single batch');
    }
    batch.update(notif.ref, { deletedAt: now });
    operationCount++;
  });

  batch.update(songRef, {
    deletedAt: now,
    updatedAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();
}

function versionHasPlayableUrl(version: { audioURL?: string | null }): boolean {
  return typeof version.audioURL === 'string' && version.audioURL.trim().length > 0;
}

/**
 * Server-only failed mark. No-op once the song has playable audio.
 * Returns true when the flag was written.
 */
export async function adminMarkSongGenerationFailed(
  songId: string,
  input?: { prompt?: string | null; lyrics?: string | null }
): Promise<boolean> {
  const song = await adminGetSong(songId);
  if (!song || song.deletedAt) return false;
  if (song.audioReady === true) return false;
  const versions = await adminGetSongVersions(songId);
  if (versions.some(versionHasPlayableUrl)) return false;
  const updates: Record<string, unknown> = {
    generationStatus: 'failed',
    updatedAt: FieldValue.serverTimestamp(),
  };
  const prompt = typeof input?.prompt === 'string' ? input.prompt.trim() : '';
  const lyrics = typeof input?.lyrics === 'string' ? input.lyrics.trim() : '';
  if (prompt) updates.createPrompt = fitUserText(prompt, 1000).text;
  if (lyrics) updates.createLyrics = fitUserText(lyrics, 5000).text;
  await getAdminDb().collection(COLLECTIONS.songs).doc(songId).set(updates, { merge: true });
  return true;
}

/**
 * MusicGPT accepted a job for this song. Clears a failed or timed-out flag
 * and restarts the owner tile's 15-minute clock. Does not delete the song.
 */
/** Server-only. The create panel's choices. Clients cannot write this field. */
/** The curated voice this song was made with. Older songs are left alone. */
export async function adminSaveSongVoiceSlug(songId: string, voiceSlug: string): Promise<void> {
  await getAdminDb().collection(COLLECTIONS.songs).doc(songId).set(
    {
      voiceSlug,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );
}

export async function adminSaveSongCreateOptions(
  songId: string,
  createOptions: NonNullable<SongDocument['createOptions']>
): Promise<void> {
  await getAdminDb().collection(COLLECTIONS.songs).doc(songId).set(
    {
      createOptions,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );
}

/** Full create text. Admin SDK only, so the shell can stay inside the client rule caps. */
export async function adminSaveSongCreateText(
  songId: string,
  input: {
    prompt?: string | null;
    lyrics?: string | null;
    taskId?: string | null;
    conversionId?: string | null;
    etaSeconds?: number | null;
    songHelperSessionId?: string | null;
    songHelperVersionId?: string | null;
  }
): Promise<void> {
  const updates: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
  const prompt = typeof input.prompt === 'string' ? fitUserText(input.prompt.trim(), 1000).text : '';
  const lyrics = typeof input.lyrics === 'string' ? fitUserText(input.lyrics.trim(), 5000).text : '';
  if (prompt) updates.createPrompt = prompt;
  if (lyrics) updates.createLyrics = lyrics;
  if (typeof input.songHelperSessionId === 'string' && input.songHelperSessionId.trim()) {
    updates.songHelperSessionId = input.songHelperSessionId.trim();
  }
  if (typeof input.songHelperVersionId === 'string' && input.songHelperVersionId.trim()) {
    updates.songHelperVersionId = input.songHelperVersionId.trim();
  }
  if (input.taskId) updates.musicgptTaskId = input.taskId;
  if (input.conversionId) updates.musicgptConversionId = input.conversionId;
  if (typeof input.etaSeconds === 'number' && Number.isFinite(input.etaSeconds)) {
    updates.generationEtaSeconds = input.etaSeconds;
  }
  await getAdminDb().collection(COLLECTIONS.songs).doc(songId).set(updates, { merge: true });
}

export async function adminNoteSongGenerationAccepted(songId: string): Promise<void> {
  const song = await adminGetSong(songId);
  if (!song || song.deletedAt) return;
  await getAdminDb().collection(COLLECTIONS.songs).doc(songId).set(
    {
      generationAttemptAt: FieldValue.serverTimestamp(),
      generationStatus: FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );
}

/**
 * Soft-delete a song that never received audio, the same write as
 * adminSoftDeleteSong. Marks the shell failed first so a delete that does
 * not land still shows Failed instead of Generating. A song that already
 * has audio is left in place.
 */
export async function adminAbandonOrphanSong(
  songId: string,
  input?: { prompt?: string | null; lyrics?: string | null }
): Promise<'deleted' | 'has-audio' | 'missing'> {
  const song = await adminGetSong(songId);
  if (!song) return 'missing';
  if (song.deletedAt != null) return 'deleted';
  if (song.audioReady === true) return 'has-audio';
  const versions = await adminGetSongVersions(songId);
  if (versions.some(versionHasPlayableUrl)) return 'has-audio';
  await adminMarkSongGenerationFailed(songId, input);
  await adminSoftDeleteSong(songId);
  return 'deleted';
}

export async function adminSetPrimarySongVersion(
  songId: string,
  versionId: string
): Promise<void> {
  const db = getAdminDb();
  const songRef = db.collection(COLLECTIONS.songs).doc(songId);
  const songSnap = await songRef.get();
  if (!songSnap.exists) {
    throw new Error(`Song ${songId} not found`);
  }
  const song = songSnap.data() as SongDocument;
  if (song.deletedAt) {
    throw new Error('Cannot set primary version for deleted song');
  }

  const versionsSnap = await db
    .collection(COLLECTIONS.songVersions)
    .where('songId', '==', songId)
    .get();
  if (versionsSnap.empty) {
    throw new Error(`No versions found for song ${songId}`);
  }
  const target = versionsSnap.docs.find((doc) => doc.id === versionId);
  if (!target) {
    throw new Error(`Version ${versionId} not found or does not belong to song ${songId}`);
  }

  const batch = db.batch();
  versionsSnap.docs.forEach((doc) => {
    batch.update(doc.ref, { isPrimary: doc.id === versionId });
  });
  batch.update(songRef, {
    currentVersionId: versionId,
    updatedAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();
}

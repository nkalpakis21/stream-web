/**
 * Overwrite the song's active audio after an in-place edit.
 * Admin SDK only. Does not create a song.
 */

import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase/admin';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { adminGetSongVersions } from '@/lib/server/songsAdmin';
import type { SongDocument } from '@/types/firestore';

export async function overwriteSongAudioInPlace(input: {
  song: SongDocument;
  conversionId: string;
  audioURL: string;
  musicgptAudioUrl?: string | null;
  audioPersisted?: boolean;
  durationSeconds?: number | null;
  taskId: string;
}): Promise<void> {
  const versions = await adminGetSongVersions(input.song.id);
  const current =
    versions.find(version => version.id === input.song.currentVersionId) ??
    versions.find(version => version.isPrimary) ??
    versions[0];
  const now = Timestamp.now();
  const db = getAdminDb();
  if (current) {
    await db.collection(COLLECTIONS.songVersions).doc(current.id).set(
      {
        audioURL: input.audioURL,
        musicgptAudioUrl: input.musicgptAudioUrl ?? null,
        audioPersisted: input.audioPersisted === true,
        providerOutputId: input.conversionId,
        isPrimary: true,
      },
      { merge: true }
    );
  }
  const songUpdates: Record<string, unknown> = {
    audioReady: true,
    musicgptTaskId: input.taskId,
    musicgptConversionId: input.conversionId,
    songEdit: FieldValue.delete(),
    generationEtaSeconds: FieldValue.delete(),
    generationStatus: FieldValue.delete(),
    updatedAt: now,
  };
  if (typeof input.durationSeconds === 'number' && Number.isFinite(input.durationSeconds)) {
    songUpdates.duration = input.durationSeconds;
  }
  if (current) songUpdates.currentVersionId = current.id;
  await db.collection(COLLECTIONS.songs).doc(input.song.id).set(songUpdates, { merge: true });
}

export async function clearSongEdit(songId: string): Promise<void> {
  await getAdminDb().collection(COLLECTIONS.songs).doc(songId).set(
    {
      songEdit: FieldValue.delete(),
      generationEtaSeconds: FieldValue.delete(),
      updatedAt: Timestamp.now(),
    },
    { merge: true }
  );
}

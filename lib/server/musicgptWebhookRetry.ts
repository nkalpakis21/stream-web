/**
 * One clean retry after a transient MusicGPT webhook failure.
 * Flagged, 402, and 403 failures are left failed.
 */

import { createMusicGPTSong } from '@/lib/ai/providers/musicgpt';
import { getAdminDb } from '@/lib/firebase/admin';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { adminGetSong } from '@/lib/server/songsAdmin';
import { saveMusicGptTaskBinding } from '@/lib/server/musicgptTaskBinding';
import { webhookFailureIsTransient } from '@/lib/server/musicgptRetry';
import { musicGptGenerationCallback } from '@/lib/webhooks/baseUrl';
import type { GenerationDocument } from '@/types/firestore';

export async function retryTransientGenerationFailure(
  generation: GenerationDocument,
  body: { is_flagged?: boolean; reason?: string; status?: string }
): Promise<boolean> {
  if (!webhookFailureIsTransient(body)) return false;
  const purpose = (generation.parameters as { purpose?: unknown } | undefined)?.purpose;
  if (purpose === 'inpaint' || purpose === 'remix' || purpose === 'voice_change') return false;
  const params = generation.parameters as { retried?: unknown } | undefined;
  if (params?.retried === true) return false;
  const song = generation.songId ? await adminGetSong(generation.songId) : null;
  if (!song || song.deletedAt || song.audioReady === true) return false;
  const prompt = (song.createPrompt || generation.prompt?.freeText || '').trim();
  if (!prompt) return false;
  const callback = musicGptGenerationCallback();
  if (!callback.ok) return false;
  const response = await createMusicGPTSong({
    prompt,
    ...(song.createLyrics ? { lyrics: song.createLyrics } : {}),
    webhook_url: callback.webhookUrl,
  });
  const taskId =
    (typeof response.task_id === 'string' && response.task_id) ||
    (typeof response.taskId === 'string' && response.taskId) ||
    '';
  if (!taskId) return false;
  const conversionIds: string[] = [];
  if (typeof response.conversion_id_1 === 'string') conversionIds.push(response.conversion_id_1);
  if (typeof response.conversion_id_2 === 'string') conversionIds.push(response.conversion_id_2);
  await saveMusicGptTaskBinding({
    taskId,
    uid: song.ownerId,
    songId: song.id,
    conversionIds,
    model: 'v7-pro',
    apiVersion: 'v2',
  });
  await getAdminDb().collection(COLLECTIONS.generations).doc(generation.id).set(
    {
      providerTaskId: taskId,
      providerConversionIds: conversionIds,
      providerProcessedConversions: [],
      status: 'pending',
      error: null,
      parameters: { ...(generation.parameters || {}), retried: true },
    },
    { merge: true }
  );
  await getAdminDb().collection(COLLECTIONS.songs).doc(song.id).set(
    {
      musicgptTaskId: taskId,
      generationStatus: null,
    },
    { merge: true }
  );
  return true;
}

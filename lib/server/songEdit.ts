/**
 * Owner-only in-place edits: inpaint and Remix V2.
 * The finished audio overwrites the song's current version. No new song.
 */

import { Timestamp } from 'firebase-admin/firestore';
import {
  inpaintMusicGPTSong,
  remixV2MusicGPTSong,
  uploadMusicGptRemixAudio,
  type MusicGptTaskStart,
} from '@/lib/ai/providers/musicgpt';
import { HttpError } from '@/lib/api/requireAuth';
import { SONG_LYRICS_MAX, SONG_PROMPT_MAX } from '@/lib/create/limits';
import { fitUserText } from '@/lib/create/songRules';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminDb } from '@/lib/firebase/admin';
import type { FunnelPlatform } from '@/lib/funnel/platform';
import { checkMusicGptDailyCap } from '@/lib/server/musicgptAbuseCap';
import { withMusicGptRetry } from '@/lib/server/musicgptRetry';
import { saveMusicGptTaskBinding } from '@/lib/server/musicgptTaskBinding';
import { assertNoObjectionableContent } from '@/lib/server/objectionable';
import { downloadSourceAudio } from '@/lib/server/singOver';
import {
  adminGetSong,
  adminGetSongGenerations,
  adminGetSongVersions,
} from '@/lib/server/songsAdmin';
import { INPAINT_PURPOSE, REMIX_PURPOSE, clampUnit, parseEditRange } from '@/lib/songs/songEdit';
import { musicGptGenerationCallback } from '@/lib/webhooks/baseUrl';
import type { GenerationDocument, SongDocument, SongVersionDocument } from '@/types/firestore';

export type SongEditDeps = {
  inpaint?: typeof inpaintMusicGPTSong;
  remix?: typeof remixV2MusicGPTSong;
  upload?: typeof uploadMusicGptRemixAudio;
  download?: typeof downloadSourceAudio;
  checkCap?: typeof checkMusicGptDailyCap;
  saveBinding?: typeof saveMusicGptTaskBinding;
};

let depsForTests: SongEditDeps | null = null;

export function setSongEditDepsForTests(deps: SongEditDeps | null): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Song edit test hooks are disabled in production');
  }
  depsForTests = deps;
}

function editDeps(): SongEditDeps {
  if (process.env.NODE_ENV === 'production') return {};
  return depsForTests ?? {};
}

async function ownedReadySong(songId: string, uid: string): Promise<SongDocument> {
  const song = await adminGetSong(songId);
  if (!song || song.deletedAt) throw new HttpError(404, 'Song not found');
  if (song.ownerId !== uid) throw new HttpError(403, 'Only the owner can edit this song');
  if (song.audioReady === false) throw new HttpError(409, 'The song is not ready');
  if (song.songEdit?.stage) throw new HttpError(409, 'An edit is already on the way');
  return song;
}

function currentVersion(song: SongDocument, versions: SongVersionDocument[]): SongVersionDocument {
  const current = versions.find(version => version.id === song.currentVersionId && version.audioURL?.trim());
  if (!current?.audioURL?.trim()) throw new HttpError(400, 'This song has no audio to edit');
  return current;
}

function latestLyrics(generations: GenerationDocument[]): string {
  const completed = generations
    .filter(generation => generation.status === 'completed')
    .sort((a, b) => (b.completedAt?.toMillis?.() ?? 0) - (a.completedAt?.toMillis?.() ?? 0));
  for (const generation of completed) {
    const metadata = generation.output?.metadata;
    if (!metadata || typeof metadata !== 'object') continue;
    const direct = (metadata as { lyrics?: unknown }).lyrics;
    if (typeof direct === 'string' && direct.trim()) return fitUserText(direct.trim(), SONG_LYRICS_MAX).text;
    for (const value of Object.values(metadata)) {
      if (!value || typeof value !== 'object') continue;
      const lyrics = (value as { lyrics?: unknown }).lyrics;
      if (typeof lyrics === 'string' && lyrics.trim()) return fitUserText(lyrics.trim(), SONG_LYRICS_MAX).text;
    }
  }
  return '';
}

async function writeEditGeneration(input: {
  song: SongDocument;
  uid: string;
  purpose: typeof INPAINT_PURPOSE | typeof REMIX_PURPOSE;
  prompt: string;
  started: MusicGptTaskStart;
  platform: FunnelPlatform;
}): Promise<string> {
  const db = getAdminDb();
  const ref = db.collection(COLLECTIONS.generations).doc();
  const now = Timestamp.now();
  const generation: GenerationDocument = {
    id: ref.id,
    ownerId: input.uid,
    songId: input.song.id,
    artistVersionId: input.song.artistVersionId,
    songVersionId: input.song.currentVersionId,
    prompt: { structured: {}, freeText: input.prompt },
    parameters: { quality: 'medium', purpose: input.purpose },
    provider: 'musicgpt',
    status: 'pending',
    providerTaskId: input.started.taskId,
    providerConversionIds: input.started.conversionIds,
    providerProcessedConversions: [],
    output: { audioURL: null, stems: null, metadata: input.started.raw },
    error: null,
    createdAt: now as unknown as GenerationDocument['createdAt'],
    completedAt: null,
    contentHash: null,
  };
  await ref.set(generation);
  await (editDeps().saveBinding ?? saveMusicGptTaskBinding)({
    taskId: input.started.taskId,
    uid: input.uid,
    songId: input.song.id,
    conversionIds: input.started.conversionIds,
    model: null,
    apiVersion: input.purpose === REMIX_PURPOSE ? 'v2' : 'v1',
    platform: input.platform,
    job: input.purpose,
  });
  await db.collection(COLLECTIONS.songs).doc(input.song.id).set(
    {
      songEdit: {
        stage: input.purpose === INPAINT_PURPOSE ? 'inpainting' : 'remixing',
        etaSeconds: input.started.etaSeconds,
        startedAtMs: Date.now(),
        generationId: ref.id,
      },
      generationAttemptAt: now,
      updatedAt: now,
    },
    { merge: true }
  );
  return ref.id;
}

export async function startSongInpaint(input: {
  songId: string;
  uid: string;
  replaceStartAt: unknown;
  replaceEndAt: unknown;
  prompt?: unknown;
  lyrics?: unknown;
  lyricsSectionToReplace?: unknown;
  platform: FunnelPlatform;
}): Promise<{ songId: string; taskId: string; etaSeconds: number | null }> {
  const callback = musicGptGenerationCallback();
  if (!callback.ok) throw new HttpError(callback.status, callback.error);
  const range = parseEditRange(input.replaceStartAt, input.replaceEndAt);
  if (!range) throw new HttpError(400, 'Pick a start and end for the section.');
  const prompt = typeof input.prompt === 'string' ? fitUserText(input.prompt.trim(), SONG_PROMPT_MAX).text : '';
  if (!prompt) throw new HttpError(400, 'Describe what to change.');
  const lyricsSection =
    typeof input.lyricsSectionToReplace === 'string'
      ? fitUserText(input.lyricsSectionToReplace.trim(), 3000).text
      : '';
  const song = await ownedReadySong(input.songId, input.uid);
  const cap = await (editDeps().checkCap ?? checkMusicGptDailyCap)(input.uid);
  if (!cap.ok) throw new HttpError(429, cap.error);
  const [versions, generations] = await Promise.all([
    adminGetSongVersions(song.id),
    adminGetSongGenerations(song.id),
  ]);
  const version = currentVersion(song, versions);
  const lyrics =
    typeof input.lyrics === 'string' && input.lyrics.trim()
      ? fitUserText(input.lyrics.trim(), SONG_LYRICS_MAX).text
      : latestLyrics(generations);
  assertNoObjectionableContent(prompt, lyrics, lyricsSection);
  const started = await withMusicGptRetry(() =>
    (editDeps().inpaint ?? inpaintMusicGPTSong)({
      audioUrl: version.audioURL!.trim(),
      replaceStartAt: range.start,
      replaceEndAt: range.end,
      prompt,
      ...(lyrics ? { lyrics } : {}),
      ...(lyricsSection ? { lyricsSectionToReplace: lyricsSection } : {}),
      webhookUrl: callback.webhookUrl,
      title: song.title,
    })
  );
  await writeEditGeneration({
    song,
    uid: input.uid,
    purpose: INPAINT_PURPOSE,
    prompt,
    started,
    platform: input.platform,
  });
  return { songId: song.id, taskId: started.taskId, etaSeconds: started.etaSeconds };
}

function remixIds(song: SongDocument, version: SongVersionDocument, generations: GenerationDocument[]): {
  taskId: string;
  conversionId: string;
} | null {
  const conversionId =
    (typeof song.musicgptConversionId === 'string' && song.musicgptConversionId.trim()) ||
    version.providerOutputId?.trim() ||
    '';
  const taskId = typeof song.musicgptTaskId === 'string' ? song.musicgptTaskId.trim() : '';
  if (taskId && conversionId) return { taskId, conversionId };
  if (!conversionId) return null;
  const match = generations.find(generation => generation.providerConversionIds?.includes(conversionId));
  const fromGeneration = match?.providerTaskId?.trim() ?? '';
  if (fromGeneration) return { taskId: fromGeneration, conversionId };
  return null;
}

export async function startSongRemix(input: {
  songId: string;
  uid: string;
  prompt?: unknown;
  lyrics?: unknown;
  musicStyle?: unknown;
  promptIntensity?: unknown;
  uniqueness?: unknown;
  platform: FunnelPlatform;
}): Promise<{ songId: string; taskId: string; etaSeconds: number | null }> {
  const callback = musicGptGenerationCallback();
  if (!callback.ok) throw new HttpError(callback.status, callback.error);
  const prompt = typeof input.prompt === 'string' ? fitUserText(input.prompt.trim(), SONG_PROMPT_MAX).text : '';
  const lyrics = typeof input.lyrics === 'string' ? fitUserText(input.lyrics.trim(), SONG_LYRICS_MAX).text : '';
  const musicStyle = typeof input.musicStyle === 'string' ? fitUserText(input.musicStyle.trim(), 1000).text : '';
  if (!prompt && !lyrics) throw new HttpError(400, 'Describe the new vibe.');
  assertNoObjectionableContent(prompt, lyrics, musicStyle);
  const song = await ownedReadySong(input.songId, input.uid);
  const cap = await (editDeps().checkCap ?? checkMusicGptDailyCap)(input.uid);
  if (!cap.ok) throw new HttpError(429, cap.error);
  const [versions, generations] = await Promise.all([
    adminGetSongVersions(song.id),
    adminGetSongGenerations(song.id),
  ]);
  const version = currentVersion(song, versions);
  const ids = remixIds(song, version, generations);
  let uploadId: string | undefined;
  if (!ids) {
    const audio = await (editDeps().download ?? downloadSourceAudio)(version.audioURL!.trim());
    uploadId = await withMusicGptRetry(() => (editDeps().upload ?? uploadMusicGptRemixAudio)(audio));
  }
  const idempotencyKey = `remix-${song.id}-${Date.now().toString(36)}`.slice(0, 128);
  const started = await withMusicGptRetry(() =>
    (editDeps().remix ?? remixV2MusicGPTSong)({
      ...(ids
        ? { musicaiTaskId: ids.taskId, musicaiConversionId: ids.conversionId }
        : { uploadId }),
      ...(prompt ? { prompt } : {}),
      ...(lyrics ? { lyrics } : {}),
      ...(musicStyle ? { musicStyle } : {}),
      promptIntensity: clampUnit(input.promptIntensity),
      uniqueness: clampUnit(input.uniqueness),
      webhookUrl: callback.webhookUrl,
      title: song.title,
      idempotencyKey,
    })
  );
  await writeEditGeneration({
    song,
    uid: input.uid,
    purpose: REMIX_PURPOSE,
    prompt: prompt || lyrics,
    started,
    platform: input.platform,
  });
  return { songId: song.id, taskId: started.taskId, etaSeconds: started.etaSeconds };
}

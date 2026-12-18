import { timingSafeEqual } from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase/admin';
import { COLLECTIONS } from '@/lib/firebase/collections';
import type { AIGenerationRequest } from '@/lib/ai/types';
import { adminGetArtist } from '@/lib/server/artistsAdmin';
import {
  startOwnedMusicGptGeneration,
  type OwnedMusicGptInput,
  type OwnedMusicGptResult,
} from '@/lib/server/musicgptGeneration';
import { gateSongGenerationRetry } from '@/lib/server/songRetryGate';
import {
  adminAbandonOrphanSong,
  adminGetSong,
  adminGetSongGenerations,
} from '@/lib/server/songsAdmin';
import { musicGptGenerationCallback } from '@/lib/webhooks/baseUrl';
import { isVoiceSlug } from '@/lib/voices/streamstarVoices';
import type {
  AIArtistDocument,
  AIArtistVersionDocument,
  GenerationDocument,
  SongDocument,
} from '@/types/firestore';

export const BACKFILL_DISABLED = 'Backfill endpoint disabled';
export const BACKFILL_UNAUTHORIZED = 'Unauthorized';
export const BACKFILL_ID_LIMIT = 20;
export const BACKFILL_PAUSE_MS = 300;

export type BackfillRequest = {
  orphanSongIds: string[];
  songIds: string[];
  publishPublicly: boolean;
  dryRun: boolean;
  /** Counts MusicGPT submits so the next call waits. Not part of the JSON body. */
  pace: { calls: number };
};

export type OrphanBackfillRow = {
  songId: string;
  status: string;
};

export type SongBackfillRow = {
  songId: string;
  title?: string;
  status: string;
  taskId?: string;
  error?: string;
  ownerId?: string;
  artistId?: string;
  deletedAtPresent?: boolean;
};

export type BackfillResult = {
  ok: true;
  dryRun: boolean;
  orphans: OrphanBackfillRow[];
  songs: SongBackfillRow[];
};

export type BackfillDeps = {
  getSong: (songId: string) => Promise<SongDocument | null>;
  getArtist: (artistId: string) => Promise<AIArtistDocument | null>;
  getArtistVersion: (versionId: string) => Promise<AIArtistVersionDocument | null>;
  listGenerations: (songId: string) => Promise<GenerationDocument[]>;
  listTasks: (songId: string) => Promise<unknown[]>;
  gateRetry: typeof gateSongGenerationRetry;
  prepareSong: (songId: string, publishPublicly: boolean) => Promise<void>;
  abandonSong: (songId: string) => Promise<'deleted' | 'has-audio' | 'missing'>;
  startGeneration: (input: OwnedMusicGptInput) => Promise<OwnedMusicGptResult>;
  sleep: (ms: number) => Promise<void>;
};

export function backfillSecret(raw: string | undefined = process.env.ADMIN_BACKFILL_SECRET): string | null {
  const secret = raw?.trim();
  return secret ? secret : null;
}

export function bearerToken(authorization: string | null | undefined): string | null {
  if (typeof authorization !== 'string') return null;
  const match = /^Bearer\s+(\S+)\s*$/i.exec(authorization.trim());
  return match?.[1] ?? null;
}

/** Constant-time compare. A length mismatch still touches the secret buffer. */
export function secretsMatch(provided: string | null | undefined, secret: string | null | undefined): boolean {
  if (!provided || !secret) return false;
  const providedBuf = Buffer.from(provided);
  const secretBuf = Buffer.from(secret);
  if (providedBuf.length !== secretBuf.length) {
    timingSafeEqual(secretBuf, secretBuf);
    return false;
  }
  return timingSafeEqual(providedBuf, secretBuf);
}

export function authorizeBackfill(
  authorization: string | null,
  secretRaw: string | undefined = process.env.ADMIN_BACKFILL_SECRET
): { ok: true } | { ok: false; status: 503 | 401; error: string } {
  const secret = backfillSecret(secretRaw);
  if (!secret) return { ok: false, status: 503, error: BACKFILL_DISABLED };
  if (!secretsMatch(bearerToken(authorization), secret)) {
    return { ok: false, status: 401, error: BACKFILL_UNAUTHORIZED };
  }
  return { ok: true };
}

function idList(
  value: unknown,
  name: string
): { ok: true; ids: string[] } | { ok: false; error: string } {
  if (value == null) return { ok: true, ids: [] };
  if (!Array.isArray(value)) return { ok: false, error: `${name} must be an array of strings` };
  if (value.length > BACKFILL_ID_LIMIT) {
    return { ok: false, error: `${name} accepts at most ${BACKFILL_ID_LIMIT} ids` };
  }
  const ids: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') return { ok: false, error: `${name} must be an array of strings` };
    const id = item.trim();
    if (!id) return { ok: false, error: `${name} contains an empty id` };
    ids.push(id);
  }
  return { ok: true, ids };
}

export function parseBackfillBody(
  raw: unknown
): { ok: true; value: BackfillRequest } | { ok: false; error: string } {
  const body = raw == null ? {} : raw;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Invalid request' };
  }
  const record = body as Record<string, unknown>;
  const orphans = idList(record.orphanSongIds, 'orphanSongIds');
  if (!orphans.ok) return orphans;
  const songs = idList(record.songIds, 'songIds');
  if (!songs.ok) return songs;
  if (record.publishPublicly != null && typeof record.publishPublicly !== 'boolean') {
    return { ok: false, error: 'publishPublicly must be a boolean' };
  }
  if (record.dryRun != null && typeof record.dryRun !== 'boolean') {
    return { ok: false, error: 'dryRun must be a boolean' };
  }
  return {
    ok: true,
    value: {
      orphanSongIds: orphans.ids,
      songIds: songs.ids,
      publishPublicly: record.publishPublicly !== false,
      dryRun: record.dryRun === true,
      pace: { calls: 0 },
    },
  };
}

export function songHasAudio(song: { audioReady?: unknown; audioURL?: unknown }): boolean {
  if (song.audioReady === true) return true;
  return typeof song.audioURL === 'string' && song.audioURL.trim().length > 0;
}

/**
 * Clears the soft-delete and the failed flag before MusicGPT accepts the new job.
 * deletedAt must be null, not removed: public and Discover queries match
 * where('deletedAt', '==', null) and skip documents that lack the field.
 */
export function songRestoreFields(publishPublicly: boolean): Record<string, unknown> {
  return {
    deletedAt: null,
    publicOnReady: publishPublicly,
    generationStatus: FieldValue.delete(),
    updatedAt: FieldValue.serverTimestamp(),
  };
}

function artistContextFrom(
  artist: AIArtistDocument,
  version: AIArtistVersionDocument | null
): NonNullable<AIGenerationRequest['artistContext']> {
  const source = version ?? artist;
  const tempo = source.styleDNA?.tempoRange;
  return {
    styleDNA: {
      genres: source.styleDNA?.genres ?? [],
      moods: source.styleDNA?.moods ?? [],
      tempoRange: {
        min: typeof tempo?.min === 'number' ? tempo.min : 60,
        max: typeof tempo?.max === 'number' ? tempo.max : 180,
      },
      influences: source.styleDNA?.influences ?? [],
    },
    lore: source.lore ?? artist.lore ?? '',
    vocalIdentity: source.vocalIdentity ?? artist.vocalIdentity ?? null,
  };
}

async function backfillOrphan(songId: string, dryRun: boolean, deps: BackfillDeps): Promise<OrphanBackfillRow> {
  const song = await deps.getSong(songId);
  if (!song) return { songId, status: 'skipped_not_found' };
  if (song.deletedAt != null) return { songId, status: 'skipped_already_deleted' };
  if (songHasAudio(song)) return { songId, status: 'skipped_has_audio' };
  const [generations, tasks] = await Promise.all([deps.listGenerations(songId), deps.listTasks(songId)]);
  if (generations.length > 0 || tasks.length > 0) return { songId, status: 'skipped_has_generation' };
  if (dryRun) return { songId, status: 'would_soft_delete' };
  const result = await deps.abandonSong(songId);
  if (result === 'missing') return { songId, status: 'skipped_not_found' };
  if (result === 'has-audio') return { songId, status: 'skipped_has_audio' };
  return { songId, status: 'soft_deleted' };
}

async function backfillSong(
  songId: string,
  request: BackfillRequest,
  deps: BackfillDeps
): Promise<SongBackfillRow> {
  const song = await deps.getSong(songId);
  if (!song) return { songId, status: 'skipped_not_found' };
  const title = song.title;
  if (songHasAudio(song)) return { songId, title, status: 'skipped_already_ready' };
  const [generations, tasks] = await Promise.all([deps.listGenerations(songId), deps.listTasks(songId)]);
  if (generations.length > 0 || tasks.length > 0) {
    return { songId, title, status: 'skipped_already_generating' };
  }
  const gate = await deps.gateRetry(songId, {
    getSong: async () => ({ ...song, id: song.id || songId, deletedAt: null }),
    listGenerations: async () => [],
  });
  if (gate === 'still_generating') return { songId, title, status: 'skipped_already_generating' };

  const artistId = typeof song.artistId === 'string' ? song.artistId.trim() : '';
  const artist = artistId ? await deps.getArtist(artistId) : null;
  if (!artist) return { songId, title, status: 'error_artist_not_found' };
  const prompt = typeof song.createPrompt === 'string' ? song.createPrompt.trim() : '';
  if (!prompt) return { songId, title, status: 'error_missing_prompt' };

  const versionId = typeof song.artistVersionId === 'string' ? song.artistVersionId.trim() : '';
  const version = versionId ? await deps.getArtistVersion(versionId) : null;
  const deletedAtPresent = song.deletedAt != null;
  if (request.dryRun) {
    return {
      songId,
      title,
      status: 'would_regenerate',
      ownerId: song.ownerId,
      artistId,
      deletedAtPresent,
    };
  }

  if (request.pace.calls > 0) await deps.sleep(BACKFILL_PAUSE_MS);
  request.pace.calls += 1;
  await deps.prepareSong(songId, request.publishPublicly);
  const started = await deps.startGeneration({
    ownerId: song.ownerId,
    prompt,
    lyrics: typeof song.createLyrics === 'string' && song.createLyrics.trim() ? song.createLyrics : undefined,
    artistContext: artistContextFrom(artist, version),
    artistId,
    artistVoiceSlug: isVoiceSlug(artist.voiceSlug) ? artist.voiceSlug : null,
    songId,
    songTitle: title,
    createOptionsRaw: song.createOptions ?? undefined,
    platform: 'unknown',
    recordGeneration: true,
    artistVersionId: versionId || null,
  });
  if (!started.ok) return { songId, title, status: 'error', error: started.error };
  if (!('taskId' in started)) {
    return { songId, title, status: 'skipped_already_generating' };
  }
  return { songId, title, status: 'submitted', taskId: started.taskId };
}

export async function runAdminBackfill(
  request: BackfillRequest,
  deps: BackfillDeps
): Promise<BackfillResult> {
  const orphans: OrphanBackfillRow[] = [];
  for (const songId of request.orphanSongIds) {
    try {
      orphans.push(await backfillOrphan(songId, request.dryRun, deps));
    } catch (error) {
      orphans.push({
        songId,
        status: 'error',
      });
      console.error(
        '[admin/backfill-songs] orphan',
        songId,
        error instanceof Error ? error.message : 'failed'
      );
    }
  }

  const songs: SongBackfillRow[] = [];
  for (const songId of request.songIds) {
    try {
      songs.push(await backfillSong(songId, request, deps));
    } catch (error) {
      songs.push({
        songId,
        status: 'error',
        error: error instanceof Error ? error.message : 'Backfill failed',
      });
      console.error(
        '[admin/backfill-songs] song',
        songId,
        error instanceof Error ? error.message : 'failed'
      );
    }
  }

  return { ok: true, dryRun: request.dryRun, orphans, songs };
}

async function adminGetArtistVersion(versionId: string): Promise<AIArtistVersionDocument | null> {
  const snap = await getAdminDb().collection(COLLECTIONS.artistVersions).doc(versionId).get();
  if (!snap.exists) return null;
  const data = snap.data() as AIArtistVersionDocument;
  return { ...data, id: data.id || snap.id };
}

async function listTasksForSong(songId: string): Promise<string[]> {
  const snap = await getAdminDb()
    .collection(COLLECTIONS.musicgptTasks)
    .where('songId', '==', songId)
    .limit(1)
    .get();
  return snap.docs.map((doc) => doc.id);
}

function productionDeps(): BackfillDeps {
  return {
    getSong: adminGetSong,
    getArtist: adminGetArtist,
    getArtistVersion: adminGetArtistVersion,
    listGenerations: adminGetSongGenerations,
    listTasks: listTasksForSong,
    gateRetry: gateSongGenerationRetry,
    prepareSong: async (songId, publishPublicly) => {
      await getAdminDb()
        .collection(COLLECTIONS.songs)
        .doc(songId)
        .set(songRestoreFields(publishPublicly), { merge: true });
    },
    abandonSong: (songId) => adminAbandonOrphanSong(songId),
    startGeneration: (input) => startOwnedMusicGptGeneration(input),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}

export async function postAdminBackfillSongs(
  request: NextRequest,
  deps: BackfillDeps = productionDeps()
): Promise<NextResponse> {
  const auth = authorizeBackfill(request.headers.get('authorization'));
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
  const parsed = parseBackfillBody(raw);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  if (!parsed.value.dryRun && parsed.value.songIds.length > 0) {
    const callback = musicGptGenerationCallback();
    if (!callback.ok) {
      return NextResponse.json({ error: callback.error }, { status: callback.status });
    }
  }
  try {
    const result = await runAdminBackfill(parsed.value, deps);
    return NextResponse.json(result);
  } catch (error) {
    console.error('[admin/backfill-songs]', error instanceof Error ? error.message : 'failed');
    return NextResponse.json({ error: 'Backfill failed' }, { status: 500 });
  }
}

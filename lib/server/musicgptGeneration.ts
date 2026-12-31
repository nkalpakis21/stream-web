import { NextRequest, NextResponse } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
import {
  buildMusicGPTStyleFromArtistContext,
  createMusicGPTSong,
  MUSICGPT_DEFAULT_MODEL,
  musicGptApiVersion,
} from '@/lib/ai/providers/musicgpt';
import {
  artistDefaults,
  parseCreateOptions,
  resolveCreateRequest,
  styleInputFromArtistContext,
} from '@/lib/create/songOptions';
import type { AIGenerationRequest } from '@/lib/ai/types';
import { errorResponse, HttpError, requireUser } from '@/lib/api/requireAuth';
import { adminGetArtist } from '@/lib/server/artistsAdmin';
import { getAdminDb } from '@/lib/firebase/admin';
import { COLLECTIONS } from '@/lib/firebase/collections';
import {
  adminGetSong,
  adminMarkSongGenerationFailed,
  adminNoteSongGenerationAccepted,
  adminSaveSongCreateOptions,
} from '@/lib/server/songsAdmin';
import { gateSongGenerationRetry } from '@/lib/server/songRetryGate';
import { GENERATION_TIMEOUT_MS } from '@/lib/songs/ownerTile';
import {
  musicGptTaskLogId,
  saveMusicGptTaskBinding,
} from '@/lib/server/musicgptTaskBinding';
import type { AIArtistDocument, GenerationDocument, SongDocument } from '@/types/firestore';
import {
  musicGptGenerationCallback,
  musicGptWebhookUrlForLog,
} from '@/lib/webhooks/baseUrl';
import { musicGptWebhookSecret } from '@/lib/webhooks/musicgptAuth';
import { redactForLog, redactSecrets } from '@/lib/webhooks/redactUrl';
import { platformFromRequest } from '@/lib/funnel/platform';
import { recordFunnelEvent } from '@/lib/server/funnel';
import { assertNoObjectionableContent } from '@/lib/server/objectionable';
import { readMusicGptCreditEstimate } from '@/lib/server/musicgptUsage';
import { adminSaveSongCreateText, adminSaveSongVoiceSlug } from '@/lib/server/songsAdmin';
import { isVoiceSlug, VOICE_FEATURE_CREDIT } from '@/lib/voices/streamstarVoices';
import {
  appendVocalStyle,
  composeVocalStyle,
  legacyGenderFromSlug,
  vocalStyleFromArtist,
} from '@/lib/create/vocalStyle';
import { SONG_LYRICS_MAX, SONG_PROMPT_MAX } from '@/lib/create/limits';
import { resolveSongHelperDraft } from '@/lib/server/songHelperTurn';
import { recordFunnelEvent as recordSongHelperFunnel } from '@/lib/server/funnel';
import { checkMusicGptDailyCap } from '@/lib/server/musicgptAbuseCap';
import { withMusicGptRetry } from '@/lib/server/musicgptRetry';
import { readMusicGptTaskStart } from '@/lib/ai/providers/musicgpt';

export type MusicGptGenerationDeps = {
  verifyToken?: (idToken: string) => Promise<{ uid: string }>;
  getSong?: (songId: string) => Promise<SongDocument | null>;
  createMusic?: typeof createMusicGPTSong;
  saveTaskBinding?: typeof saveMusicGptTaskBinding;
  gateRetry?: typeof gateSongGenerationRetry;
  saveCreateOptions?: typeof adminSaveSongCreateOptions;
  getArtist?: (artistId: string) => Promise<AIArtistDocument | null>;
  saveVoiceSlug?: (songId: string, voiceSlug: string) => Promise<void>;
  checkCap?: typeof checkMusicGptDailyCap;
  saveCreateText?: typeof adminSaveSongCreateText;
  /** Server generations doc. Tests inject this. Production uses the Admin SDK. */
  writeGeneration?: (input: ServerGenerationWrite) => Promise<void>;
  noteAccepted?: (songId: string) => Promise<void>;
};

let depsForTests: MusicGptGenerationDeps | null = null;

/** Test-only. Production requests always use the real Admin and MusicGPT clients. */
export function setMusicGptGenerationDepsForTests(deps: MusicGptGenerationDeps | null): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('MusicGPT generation test hooks are disabled in production');
  }
  depsForTests = deps;
}

function generationDeps(): MusicGptGenerationDeps {
  if (process.env.NODE_ENV === 'production') return {};
  return depsForTests ?? {};
}

/**
 * Optional song id from the web client. Null means the caller did not send one
 * (TF 15 mobile). A non-string is rejected.
 */
export function readOptionalSongId(
  value: unknown
): { ok: true; songId: string | null } | { ok: false; error: string } {
  if (value == null) return { ok: true, songId: null };
  if (typeof value !== 'string') return { ok: false, error: 'songId must be a string' };
  const trimmed = value.trim();
  return { ok: true, songId: trimmed || null };
}

/**
 * Start a MusicGPT generation and record musicgptTasks/{taskId} before the
 * task id is returned to the client.
 */
export type ServerGenerationWrite = {
  ownerId: string;
  songId: string;
  artistVersionId: string;
  prompt: string;
  taskId: string;
  conversionIds: string[];
  metadata: Record<string, unknown>;
};

/**
 * The interactive route leaves this document to the client.
 * A server backfill has no client, and the webhook only updates a generation
 * whose providerTaskId matches the MusicGPT task.
 */
export async function writeServerMusicGptGeneration(input: ServerGenerationWrite): Promise<void> {
  const ref = getAdminDb().collection(COLLECTIONS.generations).doc();
  const generation: GenerationDocument = {
    id: ref.id,
    ownerId: input.ownerId,
    songId: input.songId,
    artistVersionId: input.artistVersionId,
    songVersionId: null,
    prompt: { structured: {}, freeText: input.prompt },
    parameters: { quality: 'medium' },
    provider: 'musicgpt',
    status: 'pending',
    providerTaskId: input.taskId,
    providerConversionIds: input.conversionIds,
    providerProcessedConversions: [],
    output: { audioURL: null, stems: null, metadata: input.metadata },
    error: null,
    createdAt: Timestamp.now() as unknown as GenerationDocument['createdAt'],
    completedAt: null,
    contentHash: null,
  };
  await ref.set(generation);
}

export type OwnedMusicGptInput = {
  /** Song owner. The interactive route passes the verified Firebase uid. */
  ownerId: string;
  prompt?: string;
  lyrics?: string;
  artistContext?: AIGenerationRequest['artistContext'];
  artistId?: string;
  /** Already checked against the artist the caller is allowed to use. */
  artistVoiceSlug?: string | null;
  /** Saved vocalIdentity, or legacy preset text. */
  artistVocalStyle?: string | null;
  /** Per-song override from the create form. */
  vocalStyleRaw?: unknown;
  songId: string | null;
  songTitle?: string;
  createOptionsRaw?: unknown;
  platform: 'web' | 'ios' | 'unknown';
  recordGeneration?: boolean;
  artistVersionId?: string | null;
  songHelperSessionId?: string;
  songHelperVersionId?: string;
};

export type OwnedMusicGptResult =
  | { ok: true; stillGenerating: true }
  | { ok: true; taskId: string; conversionIds: string[]; raw: unknown }
  | { ok: false; status: number; error: string };

function ownedMusicGptResponse(result: OwnedMusicGptResult): NextResponse {
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  if (!('taskId' in result)) {
    return NextResponse.json({ stillGenerating: true });
  }
  return NextResponse.json({
    taskId: result.taskId,
    conversionIds: result.conversionIds,
    raw: result.raw,
  });
}

/**
 * MusicGPT create used by the public route and the admin backfill.
 * The backfill skips only the Firebase ID token check and passes song.ownerId.
 * Prompt, style, voice, webhook URL, task binding, and the accept mark live here.
 */
export async function startOwnedMusicGptGeneration(
  input: OwnedMusicGptInput,
  deps: MusicGptGenerationDeps = generationDeps()
): Promise<OwnedMusicGptResult> {
  let failureSong: { id: string; prompt: string; lyrics?: string } | null = null;
  try {
    const callback = musicGptGenerationCallback();
    if (!callback.ok) {
      return { ok: false, status: callback.status, error: callback.error };
    }

    const prompt = typeof input.prompt === 'string' ? input.prompt : '';
    const resolved = resolveCreateRequest({
      musicStyle: buildMusicGPTStyleFromArtistContext(input.artistContext).music_style,
      options: parseCreateOptions(input.createOptionsRaw),
      lyrics: input.lyrics,
      defaults: artistDefaults(styleInputFromArtistContext(input.artistContext)),
    });
    const songId = input.songId;
    const songTitle = input.songTitle;
    const artistVoiceSlug = input.artistVoiceSlug ?? null;
    const userId = input.ownerId;

    if (!prompt) {
      return { ok: false, status: 400, error: 'Prompt is required' };
    }
    if (prompt.length > SONG_PROMPT_MAX) {
      return { ok: false, status: 400, error: 'Keep the prompt to 1,000 characters.' };
    }
    if (typeof input.lyrics === 'string' && input.lyrics.trim().length > SONG_LYRICS_MAX) {
      return { ok: false, status: 400, error: 'Lyrics cannot exceed 5,000 characters.' };
    }
    assertNoObjectionableContent(prompt, resolved.lyrics, songTitle);
    if (VOICE_FEATURE_CREDIT !== 0) {
      throw new Error('Voice feature must not add a credit');
    }
    const cap = await (deps.checkCap ?? checkMusicGptDailyCap)(userId);
    if (!cap.ok) {
      return { ok: false, status: 429, error: cap.error };
    }
    const musicPrompt = prompt;
    let gender = resolved.gender;
    const sungSlug = !resolved.make_instrumental && isVoiceSlug(artistVoiceSlug) ? artistVoiceSlug : null;
    const override =
      input.vocalStyleRaw && typeof input.vocalStyleRaw === 'object' && !Array.isArray(input.vocalStyleRaw)
        ? (input.vocalStyleRaw as { description?: unknown; gender?: unknown; register?: unknown; delivery?: unknown })
        : null;
    const composed = composeVocalStyle({
      description:
        (typeof override?.description === 'string' && override.description.trim()) ||
        input.artistVocalStyle ||
        vocalStyleFromArtist({ voiceSlug: sungSlug }),
      gender: typeof override?.gender === 'string' ? override.gender : gender ?? legacyGenderFromSlug(sungSlug),
      register: typeof override?.register === 'string' ? override.register : null,
      delivery: typeof override?.delivery === 'string' ? override.delivery : null,
    });
    if (!resolved.make_instrumental) {
      resolved.music_style = appendVocalStyle(resolved.music_style, composed.styleText);
      if (composed.gender) gender = composed.gender;
    }

    const webhookUrl = callback.webhookUrl;
    if (!musicGptWebhookSecret()) {
      console.error(
        '[MusicGPT API Route] MUSICGPT_WEBHOOK_SECRET is not set; MusicGPT callbacks will be rejected'
      );
    }
    const webhookUrlForLog = musicGptWebhookUrlForLog();
    if (webhookUrlForLog) {
      console.log('[MusicGPT API Route] Webhook URL being set:', webhookUrlForLog);
    }

    if (songId) {
      let gate: 'resubmit' | 'still_generating' = 'resubmit';
      try {
        gate = await (deps.gateRetry ?? gateSongGenerationRetry)(songId);
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (!message.includes('Firebase Admin') && !message.includes('not initialized')) throw error;
      }
      if (gate === 'still_generating') {
        return { ok: true, stillGenerating: true };
      }
      const current = await (deps.getSong ?? adminGetSong)(songId);
      const createdAtMs =
        current?.createdAt && typeof current.createdAt.toMillis === 'function'
          ? current.createdAt.toMillis()
          : 0;
      if (
        current &&
        current.audioReady !== true &&
        !current.deletedAt &&
        current.generationStatus !== 'failed' &&
        Date.now() - createdAtMs >= GENERATION_TIMEOUT_MS
      ) {
        try {
          await adminMarkSongGenerationFailed(songId, {
            prompt,
            lyrics: resolved.lyrics,
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : '';
          if (!message.includes('Firebase Admin') && !message.includes('not initialized')) throw error;
        }
      }
      failureSong = {
        id: songId,
        prompt,
        ...(resolved.lyrics ? { lyrics: resolved.lyrics } : {}),
      };
    }

    const createMusic = deps.createMusic ?? createMusicGPTSong;
    const response = await withMusicGptRetry(() =>
      createMusic({
        prompt: musicPrompt,
        lyrics: resolved.lyrics,
        music_style: resolved.music_style,
        make_instrumental: resolved.make_instrumental,
        ...(gender ? { gender } : {}),
        webhook_url: webhookUrl,
      })
    );

    let started: { taskId: string; conversionIds: string[]; etaSeconds: number | null };
    try {
      started = readMusicGptTaskStart(response as Record<string, unknown>);
    } catch {
      started = { taskId: `musicgpt-${Date.now()}`, conversionIds: [], etaSeconds: null };
    }
    const taskId = started.taskId;

    const conversionId1 = response.conversion_id_1 as string | undefined;
    const conversionId2 = response.conversion_id_2 as string | undefined;
    const conversionIds: string[] = [];
    if (conversionId1) conversionIds.push(conversionId1);
    if (conversionId2) conversionIds.push(conversionId2);

    const apiVersion = musicGptApiVersion();
    const creditEstimate = readMusicGptCreditEstimate(response);
    const platform = input.platform;
    const trimmedArtistId = typeof input.artistId === 'string' ? input.artistId.trim() : '';
    const raw = redactForLog(response, musicGptWebhookSecret());

    try {
      await (deps.saveTaskBinding ?? saveMusicGptTaskBinding)({
        taskId,
        uid: userId,
        songId,
        conversionIds,
        model: apiVersion === 'v2' ? MUSICGPT_DEFAULT_MODEL : null,
        apiVersion,
        platform,
        ...(creditEstimate != null ? { creditEstimate } : {}),
      });
    } catch (bindingError) {
      console.error(`musicgpt_task_binding_failed ${musicGptTaskLogId(taskId)}`);
      throw bindingError;
    }

    if (input.recordGeneration && songId) {
      const metadata =
        raw && typeof raw === 'object' && !Array.isArray(raw)
          ? { ...(raw as Record<string, unknown>), conversionIds }
          : { conversionIds };
      await (deps.writeGeneration ?? writeServerMusicGptGeneration)({
        ownerId: userId,
        songId,
        artistVersionId: input.artistVersionId ?? '',
        prompt,
        taskId,
        conversionIds,
        metadata,
      });
    }

    if (songId) {
      try {
        await (deps.noteAccepted ?? adminNoteSongGenerationAccepted)(songId);
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (!message.includes('Firebase Admin') && !message.includes('not initialized')) {
          console.error('[MusicGPT API Route] Could not clear generation failure', error);
        }
      }
      if (resolved.persisted) {
        try {
          await (deps.saveCreateOptions ?? adminSaveSongCreateOptions)(songId, {
            ...resolved.persisted,
            voice: 'same',
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : '';
          if (!message.includes('Firebase Admin') && !message.includes('not initialized')) {
            console.error('[MusicGPT API Route] Could not save create options', error);
          }
        }
      }
      if (sungSlug) {
        try {
          await (deps.saveVoiceSlug ?? adminSaveSongVoiceSlug)(songId, sungSlug);
        } catch (error) {
          const message = error instanceof Error ? error.message : '';
          if (!message.includes('Firebase Admin') && !message.includes('not initialized')) {
            console.error('[MusicGPT API Route] Could not save the song voice', error);
          }
        }
      }
      try {
        await (deps.saveCreateText ?? adminSaveSongCreateText)(songId, {
          prompt,
          lyrics: resolved.lyrics,
          taskId,
          conversionId: conversionIds[0] ?? null,
          etaSeconds: started.etaSeconds,
          songHelperSessionId: input.songHelperSessionId,
          songHelperVersionId: input.songHelperVersionId,
        });
        if (input.songHelperSessionId && input.songHelperVersionId) {
          void recordSongHelperFunnel(
            input.ownerId,
            'song_helper_song_created',
            { songId },
            input.platform
          );
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (!message.includes('Firebase Admin') && !message.includes('not initialized')) {
          console.error('[MusicGPT API Route] Could not save create text', error);
        }
      }
    }

    try {
      recordFunnelEvent(
        userId,
        'first_song_started',
        {
          taskId,
          ...(songId ? { songId } : {}),
          ...(trimmedArtistId ? { artistId: trimmedArtistId } : {}),
        },
        platform
      );
      if (trimmedArtistId) {
        recordFunnelEvent(
          userId,
          'artist_picked',
          {
            artistId: trimmedArtistId,
            ...(songId ? { songId } : {}),
          },
          platform
        );
      }
      if (resolved.used.length > 0) {
        recordFunnelEvent(
          userId,
          'create_options_used',
          {
            ...(songId ? { songId } : {}),
            ...(trimmedArtistId ? { artistId: trimmedArtistId } : {}),
            options: resolved.used.join(','),
          },
          platform
        );
      }
    } catch (error) {
      console.error(
        '[funnel] first_song_started',
        error instanceof Error ? error.message : 'failed'
      );
    }

    return { ok: true, taskId, conversionIds, raw };
  } catch (error) {
    if (!(error instanceof HttpError) && failureSong) {
      try {
        await adminMarkSongGenerationFailed(failureSong.id, {
          prompt: failureSong.prompt,
          lyrics: failureSong.lyrics,
        });
      } catch (markError) {
        const message = markError instanceof Error ? markError.message : '';
        if (!message.includes('Firebase Admin') && !message.includes('not initialized')) {
          console.error('[MusicGPT API Route] Could not mark song failed', markError);
        }
      }
    }
    if (error instanceof HttpError) {
      return { ok: false, status: error.status, error: error.message };
    }
    const secret = musicGptWebhookSecret();
    const errorMessage = redactSecrets(
      error instanceof Error ? error.message : 'MusicGPT request failed',
      secret
    );
    console.error('[MusicGPT API Route] Error:', redactForLog(error, secret));
    console.error('[MusicGPT API Route] Error details:', {
      message: errorMessage,
      stack:
        error instanceof Error && error.stack
          ? redactSecrets(error.stack, secret)
          : undefined,
    });
    return { ok: false, status: 500, error: errorMessage };
  }
}

export async function postMusicGptGeneration(request: NextRequest): Promise<NextResponse> {
  try {
    // Fail before auth or MusicGPT. A generation with no callback hangs, and
    // the request Host is not a safe base for a URL that carries the token.
    const callback = musicGptGenerationCallback();
    if (!callback.ok) {
      return NextResponse.json({ error: callback.error }, { status: callback.status });
    }

    const deps = generationDeps();
    const userId = await requireUser(request, { verifyToken: deps.verifyToken });
    const body = await request.json();
    const {
      prompt: promptRaw,
      lyrics: lyricsRaw,
      artistContext,
      artistId,
      songId: songIdRaw,
      createOptions: createOptionsRaw,
      vocalStyle,
      songHelperSessionId,
      songHelperVersionId,
    } = body as {
        prompt?: string;
        lyrics?: string;
        artistContext?: AIGenerationRequest['artistContext'];
        artistId?: string;
        songId?: unknown;
        createOptions?: unknown;
        vocalStyle?: unknown;
        songHelperSessionId?: unknown;
        songHelperVersionId?: unknown;
      };

    let prompt = promptRaw;
    let lyrics = lyricsRaw;
    const helperDraft = await resolveSongHelperDraft({
      ownerId: userId,
      sessionId: songHelperSessionId,
      versionId: songHelperVersionId,
    });
    if (helperDraft) {
      prompt = helperDraft.prompt;
      lyrics = helperDraft.lyrics;
    }

    let artistVoiceSlug: string | null = null;
    let artistVocalStyle: string | null = null;
    if (typeof artistId === 'string' && artistId.trim()) {
      const artist = await (deps.getArtist ?? adminGetArtist)(artistId.trim());
      if (!artist) {
        return NextResponse.json({ error: 'Artist not found' }, { status: 404 });
      }
      if (artist.ownerId !== userId) {
        return NextResponse.json(
          { error: 'Only the owner can generate for this artist' },
          { status: 403 }
        );
      }
      artistVoiceSlug = isVoiceSlug(artist.voiceSlug) ? artist.voiceSlug : null;
      artistVocalStyle = vocalStyleFromArtist({
        vocalIdentity: artist.vocalIdentity,
        voiceSlug: artist.voiceSlug,
      });
    }

    const songIdResult = readOptionalSongId(songIdRaw);
    if (!songIdResult.ok) {
      return NextResponse.json({ error: songIdResult.error }, { status: 400 });
    }
    const songId = songIdResult.songId;
    let songTitle: string | undefined;
    if (songId) {
      const song = await (deps.getSong ?? adminGetSong)(songId);
      if (!song) {
        return NextResponse.json({ error: 'Song not found' }, { status: 404 });
      }
      if (song.ownerId !== userId) {
        return NextResponse.json(
          { error: 'Only the owner can generate for this song' },
          { status: 403 }
        );
      }
      songTitle = song.title;
    }

    const result = await startOwnedMusicGptGeneration(
      {
        ownerId: userId,
        prompt,
        lyrics: typeof lyrics === 'string' ? lyrics : undefined,
        songHelperSessionId: helperDraft?.sessionId,
        songHelperVersionId: helperDraft?.versionId,
        artistContext,
        artistId: typeof artistId === 'string' ? artistId : undefined,
        artistVoiceSlug,
        artistVocalStyle,
        vocalStyleRaw: vocalStyle,
        songId,
        songTitle,
        createOptionsRaw,
        platform: platformFromRequest(request),
      },
      deps
    );
    return ownedMusicGptResponse(result);
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    const secret = musicGptWebhookSecret();
    const errorMessage = redactSecrets(
      error instanceof Error ? error.message : 'MusicGPT request failed',
      secret
    );
    console.error('[MusicGPT API Route] Error:', redactForLog(error, secret));
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}

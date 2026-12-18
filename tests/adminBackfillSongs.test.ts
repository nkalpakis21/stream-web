import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { NextRequest } from 'next/server';
import {
  BACKFILL_PAUSE_MS,
  authorizeBackfill,
  parseBackfillBody,
  postAdminBackfillSongs,
  runAdminBackfill,
  songRestoreFields,
  type BackfillDeps,
  type BackfillRequest,
} from '../lib/server/adminBackfillSongs';
import {
  startOwnedMusicGptGeneration,
  type OwnedMusicGptInput,
} from '../lib/server/musicgptGeneration';
import type {
  AIArtistDocument,
  GenerationDocument,
  SongDocument,
} from '../types/firestore';

const SECRET = 'backfill-secret';

function song(extra: Partial<SongDocument> = {}): SongDocument {
  const createdAt = Timestamp.fromMillis(1_700_000_000_000);
  return {
    id: 'song-1',
    ownerId: 'owner',
    artistId: 'artist-1',
    artistVersionId: 'av-1',
    title: 'Mr hanky',
    isPublic: false,
    audioReady: false,
    createPrompt: 'a rainy chorus',
    createdAt: createdAt as unknown as SongDocument['createdAt'],
    updatedAt: createdAt as unknown as SongDocument['updatedAt'],
    deletedAt: createdAt as unknown as SongDocument['deletedAt'],
    currentVersionId: 'ver',
    parentSongId: null,
    collaborationType: null,
    albumCoverPath: null,
    albumCoverThumbnail: null,
    ...extra,
  };
}

function artist(): AIArtistDocument {
  const createdAt = Timestamp.fromMillis(1);
  return {
    id: 'artist-1',
    ownerId: 'owner',
    name: 'Nova',
    nameLowercase: 'nova',
    avatarURL: null,
    styleDNA: {
      genres: ['pop'],
      moods: ['chill'],
      tempoRange: { min: 90, max: 110 },
      influences: [],
    },
    lore: 'night drives',
    vocalIdentity: 'warm alto',
    isPublic: true,
    createdAt: createdAt as unknown as AIArtistDocument['createdAt'],
    updatedAt: createdAt as unknown as AIArtistDocument['updatedAt'],
    deletedAt: null,
    currentVersionId: 'av-1',
  };
}

function generation(): GenerationDocument {
  return {
    id: 'gen-1',
    songId: 'song-1',
    artistVersionId: 'av-1',
    songVersionId: null,
    prompt: { structured: {}, freeText: 'a rainy chorus' },
    parameters: {},
    provider: 'musicgpt',
    status: 'pending',
    providerTaskId: 'task-live',
    providerConversionIds: ['c1'],
    providerProcessedConversions: [],
    output: { audioURL: null, stems: null, metadata: {} },
    error: null,
    createdAt: Timestamp.fromMillis(1) as unknown as GenerationDocument['createdAt'],
    completedAt: null,
    contentHash: null,
  };
}

function requestFor(body: unknown, authorization?: string): NextRequest {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (authorization !== undefined) headers.authorization = authorization;
  return new NextRequest('https://configured.example/api/admin/backfill-songs', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

function baseDeps(overrides: Partial<BackfillDeps> = {}): BackfillDeps & {
  writes: number;
  abandons: string[];
  starts: OwnedMusicGptInput[];
  sleeps: number[];
} {
  const state = {
    writes: 0,
    abandons: [] as string[],
    starts: [] as OwnedMusicGptInput[],
    sleeps: [] as number[],
  };
  const deps: BackfillDeps = {
    getSong: async () => song(),
    getArtist: async () => artist(),
    getArtistVersion: async () => null,
    listGenerations: async () => [],
    listTasks: async () => [],
    gateRetry: async () => 'resubmit',
    prepareSong: async () => {
      state.writes += 1;
    },
    abandonSong: async (id) => {
      state.abandons.push(id);
      return 'deleted';
    },
    startGeneration: async (input) => {
      state.starts.push(input);
      return { ok: true, taskId: 'task-1', conversionIds: ['c1'], raw: {} };
    },
    sleep: async (ms) => {
      state.sleeps.push(ms);
    },
    ...overrides,
  };
  return Object.assign(deps, state);
}

function body(extra: Partial<BackfillRequest> = {}): BackfillRequest {
  return {
    orphanSongIds: [],
    songIds: [],
    publishPublicly: true,
    dryRun: false,
    pace: { calls: 0 },
    ...extra,
  };
}

describe('admin backfill auth and payload', () => {
  const previous = process.env.ADMIN_BACKFILL_SECRET;

  afterEach(() => {
    if (previous === undefined) delete process.env.ADMIN_BACKFILL_SECRET;
    else process.env.ADMIN_BACKFILL_SECRET = previous;
  });

  it('returns 503 when ADMIN_BACKFILL_SECRET is unset or empty', async () => {
    delete process.env.ADMIN_BACKFILL_SECRET;
    assert.deepEqual(authorizeBackfill('Bearer secret', undefined), {
      ok: false,
      status: 503,
      error: 'Backfill endpoint disabled',
    });
    assert.equal(authorizeBackfill('Bearer secret', '   ').ok, false);
    const response = await postAdminBackfillSongs(requestFor({ songIds: ['song-1'] }, `Bearer ${SECRET}`));
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'Backfill endpoint disabled' });
  });

  it('returns 401 when the bearer token is missing or wrong', () => {
    process.env.ADMIN_BACKFILL_SECRET = SECRET;
    assert.equal(authorizeBackfill(null).ok, false);
    assert.equal(authorizeBackfill('Bearer ').ok, false);
    assert.equal(authorizeBackfill('Basic ' + SECRET).ok, false);
    const wrong = authorizeBackfill('Bearer nope');
    assert.deepEqual(wrong, { ok: false, status: 401, error: 'Unauthorized' });
    assert.equal(authorizeBackfill('Bearer a').ok, false);
    assert.equal(authorizeBackfill(`Bearer ${SECRET}`).ok, true);
  });

  it('rejects an oversized or mistyped id list', () => {
    assert.equal(parseBackfillBody({ songIds: Array.from({ length: 21 }, (_, i) => `s${i}`) }).ok, false);
    assert.equal(parseBackfillBody({ orphanSongIds: Array.from({ length: 21 }, () => 'o') }).ok, false);
    assert.equal(parseBackfillBody({ songIds: 'song-1' }).ok, false);
    assert.equal(parseBackfillBody({ publishPublicly: 'yes' }).ok, false);
    assert.equal(parseBackfillBody({ dryRun: 1 }).ok, false);
    const parsed = parseBackfillBody({});
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.value.publishPublicly, true);
      assert.equal(parsed.value.dryRun, false);
    }
  });
});

describe('admin backfill songs', () => {
  it('dry run does not write or call MusicGPT', async () => {
    const deps = baseDeps({
      getSong: async (id) =>
        id === 'orphan' ? song({ id, deletedAt: null }) : song({ id: 'song-1' }),
    });
    const result = await runAdminBackfill(
      body({
        dryRun: true,
        orphanSongIds: ['orphan'],
        songIds: ['song-1'],
      }),
      deps
    );
    assert.equal(result.dryRun, true);
    assert.deepEqual(result.orphans, [{ songId: 'orphan', status: 'would_soft_delete' }]);
    assert.equal(result.songs[0]?.status, 'would_regenerate');
    assert.equal(result.songs[0]?.title, 'Mr hanky');
    assert.equal(result.songs[0]?.ownerId, 'owner');
    assert.equal(result.songs[0]?.artistId, 'artist-1');
    assert.equal(result.songs[0]?.deletedAtPresent, true);
    assert.equal(deps.writes, 0);
    assert.deepEqual(deps.abandons, []);
    assert.deepEqual(deps.starts, []);
    assert.deepEqual(deps.sleeps, []);
  });

  it('skips orphans that are already deleted or already have audio', async () => {
    const ready = baseDeps({
      getSong: async (id) =>
        id === 'ready'
          ? song({ id: 'ready', audioReady: true, deletedAt: null })
          : song({ id: 'gone', deletedAt: Timestamp.fromMillis(5) as SongDocument['deletedAt'] }),
    });
    const result = await runAdminBackfill(
      body({ orphanSongIds: ['missing', 'gone', 'ready'] }),
      {
        ...ready,
        getSong: async (id) => {
          if (id === 'missing') return null;
          if (id === 'ready') return song({ id: 'ready', audioReady: true, deletedAt: null });
          return song({ id, deletedAt: Timestamp.fromMillis(5) as SongDocument['deletedAt'] });
        },
      }
    );
    assert.deepEqual(result.orphans, [
      { songId: 'missing', status: 'skipped_not_found' },
      { songId: 'gone', status: 'skipped_already_deleted' },
      { songId: 'ready', status: 'skipped_has_audio' },
    ]);
    assert.deepEqual(ready.abandons, []);
  });

  it('skips songs that already have audio or a generation', async () => {
    const deps = baseDeps({
      getSong: async (id) => {
        if (id === 'ready') {
          return song({
            id,
            audioReady: false,
            deletedAt: null,
            audioURL: 'https://cdn.example/song.mp3',
          } as Partial<SongDocument>);
        }
        return song({ id, deletedAt: null });
      },
      listGenerations: async (id) => (id === 'live' ? [generation()] : []),
      listTasks: async (id) => (id === 'tasked' ? ['task-old'] : []),
    });
    const result = await runAdminBackfill(body({ songIds: ['ready', 'live', 'tasked'] }), deps);
    assert.deepEqual(
      result.songs.map((row) => row.status),
      ['skipped_already_ready', 'skipped_already_generating', 'skipped_already_generating']
    );
    assert.equal(deps.writes, 0);
    assert.deepEqual(deps.starts, []);
  });

  it('clears deletedAt, sets publicOnReady, and submits through MusicGPT', async () => {
    const previous: Record<string, string | undefined> = {
      WEBHOOK_BASE_URL: process.env.WEBHOOK_BASE_URL,
      MUSICGPT_WEBHOOK_SECRET: process.env.MUSICGPT_WEBHOOK_SECRET,
    };
    process.env.WEBHOOK_BASE_URL = 'https://configured.example';
    process.env.MUSICGPT_WEBHOOK_SECRET = 'hook-secret';
    const prepares: Array<{ id: string; fields: Record<string, unknown> }> = [];
    const music: Array<{ webhook_url?: string; prompt: string }> = [];
    const generations: string[] = [];
    const accepted: string[] = [];
    const bindings: string[] = [];
    try {
      const deps = baseDeps({
        prepareSong: async (id, publishPublicly) => {
          prepares.push({ id, fields: songRestoreFields(publishPublicly) });
        },
        startGeneration: (input) =>
          startOwnedMusicGptGeneration(input, {
            getSong: async () =>
              song({
                deletedAt: null,
                generationStatus: 'failed',
                createdAt: Timestamp.fromMillis(Date.now()) as SongDocument['createdAt'],
              }),
            gateRetry: async () => 'resubmit',
            createMusic: async (req) => {
              music.push({ webhook_url: req.webhook_url, prompt: req.prompt });
              return { task_id: 'task-backfill', conversion_id_1: 'c1' };
            },
            saveTaskBinding: async (binding) => {
              bindings.push(binding.taskId);
            },
            writeGeneration: async (row) => {
              generations.push(row.taskId);
            },
            noteAccepted: async (id) => {
              accepted.push(id);
            },
          }),
      });
      const result = await runAdminBackfill(body({ songIds: ['song-1'], publishPublicly: true }), deps);
      assert.equal(result.songs[0]?.status, 'submitted');
      assert.equal(result.songs[0]?.taskId, 'task-backfill');
      assert.equal(prepares.length, 1);
      assert.equal(prepares[0]?.fields.publicOnReady, true);
      assert.equal(String(prepares[0]?.fields.deletedAt), String(FieldValue.delete()));
      assert.equal(music.length, 1);
      assert.equal(music[0]?.prompt.includes('a rainy chorus'), true);
      assert.match(music[0]?.webhook_url ?? '', /\/api\/webhooks\/musicgpt\?token=/);
      assert.deepEqual(bindings, ['task-backfill']);
      assert.deepEqual(generations, ['task-backfill']);
      assert.deepEqual(accepted, ['song-1']);
      assert.equal(deps.starts.length, 0);
    } finally {
      for (const [name, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });

  it('pauses between MusicGPT calls and keeps going after one song fails', async () => {
    let n = 0;
    const deps = baseDeps({
      startGeneration: async () => {
        n += 1;
        if (n === 1) throw new Error('MusicGPT down');
        return { ok: true, taskId: 'task-2', conversionIds: [], raw: {} };
      },
    });
    const result = await runAdminBackfill(body({ songIds: ['song-1', 'song-2'] }), deps);
    assert.equal(result.songs[0]?.status, 'error');
    assert.equal(result.songs[0]?.error, 'MusicGPT down');
    assert.equal(result.songs[1]?.status, 'submitted');
    assert.equal(result.songs[1]?.taskId, 'task-2');
    assert.deepEqual(deps.sleeps, [BACKFILL_PAUSE_MS]);
  });
});

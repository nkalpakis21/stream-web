import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NextResponse } from 'next/server';
import {
  HOME_CACHE_CONTROL,
  buildHomeFeed,
  type HomeFeedDeps,
  type HomeSourceSong,
} from '../lib/server/homeFeed';
import { readFileSync } from 'node:fs';
import { blockSilentSongs, shelfVersionIds } from '../lib/services/shelfVersionsPlan';

function song(id: string, extra: Partial<HomeSourceSong> = {}): HomeSourceSong {
  return {
    id,
    title: id,
    artistId: 'artist-1',
    ownerId: 'owner',
    isPublic: true,
    deletedAt: null,
    audioReady: true,
    playCount: 3,
    coverPosterUrl: `https://firebasestorage.googleapis.com/v0/b/b/o/${id}.jpg?alt=media`,
    ...extra,
  };
}

function deps(extra: Partial<HomeFeedDeps> = {}): HomeFeedDeps {
  return {
    latest: async () => [song('new'), song('shell', { audioReady: false }), song('private', { isPublic: false })],
    heat: async () => [song('hot', { playCount: 9 })],
    heroSongId: async () => 'pin',
    songById: async (id) => (id === 'pin' ? song('pin', { title: 'Pinned' }) : null),
    versionsFor: async () =>
      new Map([
        ['new', [{ audioURL: 'https://cdn.example/new.mp3', isPrimary: true }]],
        ['hot', [{ audioURL: 'https://cdn.example/hot.mp3', isPrimary: true }]],
        ['pin', [{ audioURL: 'https://cdn.example/pin.mp3', isPrimary: true }]],
        ['shell', []],
        ['private', [{ audioURL: 'https://cdn.example/no.mp3' }]],
      ]),
    artists: async () =>
      new Map([
        ['artist-1', { id: 'artist-1', name: 'Nova', photoUrl: 'https://cdn.example/nova.jpg', isPublic: true }],
      ]),
    ...extra,
  };
}

describe('GET /api/home payload', () => {
  it('returns public playable rows, cache headers, and hides private shells', async () => {
    const feed = await buildHomeFeed(deps());
    assert.deepEqual(feed.heat.map(row => row.id), ['hot']);
    assert.deepEqual(feed.latest.map(row => row.id), ['new']);
    assert.deepEqual(feed.justDropped.map(row => row.id), ['new']);
    assert.equal(feed.heroPin?.id, 'pin');
    assert.equal(feed.heroPin?.audioUrl, 'https://cdn.example/pin.mp3');
    assert.equal(feed.latest[0]?.artistName, 'Nova');
    assert.equal(feed.latest[0]?.artistSlug, 'artist-1');
    assert.equal(feed.latest[0]?.artistPhotoUrl, 'https://cdn.example/nova.jpg');
    assert.equal(feed.latest[0]?.coverUrl?.includes('firebasestorage.googleapis.com'), true);
    assert.equal(JSON.stringify(feed).includes('createPrompt'), false);
    assert.equal(JSON.stringify(feed).includes('shell'), false);
    assert.equal(JSON.stringify(feed).includes('private'), false);

    const response = NextResponse.json(feed, {
      headers: { 'Cache-Control': HOME_CACHE_CONTROL },
    });
    assert.equal(response.headers.get('Cache-Control'), 'public, s-maxage=60, stale-while-revalidate=300');
  });

  it('omits a pin that has no playable audio', async () => {
    const feed = await buildHomeFeed(
      deps({
        heroSongId: async () => 'pin',
        versionsFor: async () => new Map([['pin', []], ['new', [{ audioURL: 'https://cdn.example/new.mp3' }]], ['hot', [{ audioURL: 'https://cdn.example/hot.mp3' }]]]),
        songById: async () => song('pin', { audioReady: undefined }),
      })
    );
    assert.equal(feed.heroPin, null);
  });
});

describe('batched unplayablePublicSongIds', () => {
  it('skips audioReady songs and blocks only confirmed silence', () => {
    const songs = [
      { id: 'ready', isPublic: true, deletedAt: null, audioReady: true },
      { id: 'shell', isPublic: true, deletedAt: null, audioReady: false },
      { id: 'old', isPublic: true, deletedAt: null },
      { id: 'quiet', isPublic: true, deletedAt: null },
      { id: 'hidden', isPublic: false, deletedAt: null, audioReady: true },
    ];
    const plan = shelfVersionIds(songs);
    assert.deepEqual(plan.needsVersions, ['old', 'quiet']);
    const blocked = blockSilentSongs(
      plan.needsVersions,
      plan.blocked,
      new Map([
        ['old', [{ audioURL: 'https://cdn.example/a.mp3', isPrimary: true }]],
        ['quiet', []],
      ])
    );
    assert.equal(blocked.has('ready'), false);
    assert.equal(blocked.has('old'), false);
    assert.equal(blocked.has('shell'), true);
    assert.equal(blocked.has('quiet'), true);
    assert.equal(blocked.has('hidden'), true);
    const source = readFileSync('lib/services/songs.ts', 'utf8');
    const planSource = readFileSync('lib/services/shelfVersionsPlan.ts', 'utf8');
    assert.match(source, /where\('songId', 'in', chunk\)/);
    assert.match(source, /SHELF_VERSION_IN_LIMIT = 30/);
    assert.match(source, /shelfVersionIds/);
    assert.match(planSource, /audioReady === true/);
  });

  it('keeps a song when the version read fails', () => {
    const blocked = blockSilentSongs(['old'], new Set(), new Map([['old', null]]));
    assert.equal(blocked.has('old'), false);
  });
});

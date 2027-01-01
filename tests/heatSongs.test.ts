import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  parseHeatSongIds,
  resolveHeatSongs,
  selectCuratedHeatSongs,
  type HeatSongRef,
} from '../lib/songs/heatSongs';

type TestSong = HeatSongRef & { title: string; audioReady?: boolean };

function song(id: string, extra: Partial<TestSong> = {}): TestSong {
  return {
    id,
    title: id,
    isPublic: true,
    deletedAt: null,
    audioReady: true,
    ...extra,
  };
}

describe('parseHeatSongIds', () => {
  it('keeps order, trims, and drops blanks, non-strings, and duplicates', () => {
    assert.deepEqual(
      parseHeatSongIds([' b ', 'a', 'b', '', 3, null, 'a', 'c']),
      ['b', 'a', 'c']
    );
  });

  it('treats a missing or non-array field as empty', () => {
    assert.deepEqual(parseHeatSongIds(undefined), []);
    assert.deepEqual(parseHeatSongIds(null), []);
    assert.deepEqual(parseHeatSongIds('song-1'), []);
    assert.deepEqual(parseHeatSongIds({ 0: 'song-1' }), []);
  });
});

describe('selectCuratedHeatSongs', () => {
  it('keeps config order and drops private, deleted, and missing songs', () => {
    const songs = new Map<string, TestSong | null>([
      ['hot', song('hot')],
      ['private', song('private', { isPublic: false })],
      ['gone', song('gone', { deletedAt: 1 })],
      ['later', song('later')],
    ]);
    assert.deepEqual(
      selectCuratedHeatSongs(['later', 'missing', 'private', 'hot', 'gone'], songs).map(row => row.id),
      ['later', 'hot']
    );
  });
});

describe('resolveHeatSongs', () => {
  const catalog = new Map<string, TestSong>([
    ['c', song('c')],
    ['a', song('a')],
    ['b', song('b')],
    ['private', song('private', { isPublic: false })],
    ['deleted', song('deleted', { deletedAt: 9 })],
    ['silent', song('silent', { audioReady: false })],
  ]);

  async function resolve(
    heatSongIds: unknown,
    extra: {
      omitUnplayable?: (songs: readonly TestSong[]) => Promise<TestSong[]>;
      fallback?: TestSong[];
    } = {}
  ) {
    const fallbackSongs = extra.fallback ?? [song('ranked-1'), song('ranked-2')];
    return resolveHeatSongs(8, {
      heatSongIds: async () => heatSongIds,
      songById: async id => catalog.get(id) ?? null,
      omitUnplayable:
        extra.omitUnplayable ??
        (async songs => songs.filter(row => row.audioReady !== false)),
      fallback: async () => fallbackSongs,
    });
  }

  it('shows curated songs in config order', async () => {
    const heat = await resolve(['c', 'a', 'b']);
    assert.deepEqual(heat.map(row => row.id), ['c', 'a', 'b']);
  });

  it('dedupes ids and drops private, deleted, and unplayable songs', async () => {
    const heat = await resolve(['b', 'private', 'b', 'silent', 'deleted', 'a', 'missing']);
    assert.deepEqual(heat.map(row => row.id), ['b', 'a']);
  });

  it('falls back when the field is missing, empty, or nothing resolves', async () => {
    assert.deepEqual((await resolve(undefined)).map(row => row.id), ['ranked-1', 'ranked-2']);
    assert.deepEqual((await resolve([])).map(row => row.id), ['ranked-1', 'ranked-2']);
    assert.deepEqual((await resolve(['missing', 'private', 'deleted', 'silent'])).map(row => row.id), [
      'ranked-1',
      'ranked-2',
    ]);
  });

  it('does not pad a curated list with ranked songs', async () => {
    const heat = await resolve(['a']);
    assert.deepEqual(heat.map(row => row.id), ['a']);
  });
});

describe('Heat wiring', () => {
  it('uses getHeatSongs on Home and the home API, and leaves Discover on getTopSongs', () => {
    const page = readFileSync('app/page.tsx', 'utf8');
    const homeApi = readFileSync('app/api/home/route.ts', 'utf8');
    const discover = readFileSync('app/api/discover/songs/route.ts', 'utf8');
    const songs = readFileSync('lib/services/songs.ts', 'utf8');

    assert.match(page, /getHeatSongs\(HEAT_LIMIT\)/);
    assert.equal(page.includes('getTopSongs'), false);
    assert.match(page, /export const revalidate = 120/);
    assert.match(homeApi, /getHeatSongs\(HOME_HEAT_LIMIT\)/);
    assert.equal(homeApi.includes('getTopSongs'), false);
    assert.match(homeApi, /HOME_CACHE_CONTROL/);
    assert.match(discover, /getTopSongs\(limit\)/);
    assert.equal(discover.includes('getHeatSongs'), false);
    assert.match(songs, /export async function getHeatSongs/);
    assert.match(songs, /heatSongIds/);
    assert.match(songs, /config\/mobile/);
    assert.match(songs, /omitExpiredAudioSongs/);
    assert.match(songs, /fallback: getTopSongs/);
  });
});

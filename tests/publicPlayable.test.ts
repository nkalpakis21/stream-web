import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { selectArtistPageSongs } from '../lib/artists/ownerSongs';
import { takePlayablePage, type AudioVersionRef } from '../lib/songs/audioAvailability';
import { filterPublicShelf, isPubliclyPlayable } from '../lib/songs/catalogAudio';
import { nextLiveFeed, removedSongStays } from '../lib/songs/liveFeed';
import { shareGateForAudience } from '../lib/songs/shareCard';
import {
  decodeShelfCursor,
  encodeShelfCursor,
  followedPageAfterMissingCursor,
  isAfterShelfCursor,
  mergeFollowedChunks,
  pageFollowedGroups,
  walkShelfBatches,
} from '../lib/songs/shelfPage';
import { songIsVisible } from '../lib/songs/visibility';

const LIVE: AudioVersionRef[] = [{ audioURL: 'https://cdn.example/live.mp3', isPrimary: true }];
const SILENT: AudioVersionRef[] = [{ audioURL: null, isPrimary: true }];

const shell = {
  id: 'shell',
  title: 'Still cooking',
  isPublic: true,
  deletedAt: null,
  audioReady: false as const,
  ownerId: 'alice',
  createdAt: 30,
};
const legacyLive = {
  id: 'legacy-live',
  title: 'Already out',
  isPublic: true,
  deletedAt: null,
  ownerId: 'alice',
  createdAt: 20,
};
const legacySilent = {
  id: 'legacy-silent',
  title: 'No file',
  isPublic: true,
  deletedAt: null,
  ownerId: 'alice',
  createdAt: 10,
};

const versions: Record<string, readonly AudioVersionRef[] | null> = {
  shell: SILENT,
  'legacy-live': LIVE,
  'legacy-silent': SILENT,
};

function versionsFor<T extends { id?: string }>(song: T) {
  return versions[song.id ?? ''] ?? [];
}

describe('isPubliclyPlayable', () => {
  it('hides audioReady false, shows a missing flag with audio, and hides a missing flag with no audio', () => {
    assert.equal(isPubliclyPlayable(shell, LIVE), false);
    assert.equal(isPubliclyPlayable(shell, null), false);
    assert.equal(isPubliclyPlayable(legacyLive, LIVE), true);
    assert.equal(isPubliclyPlayable(legacySilent, SILENT), false);
    assert.equal(isPubliclyPlayable(legacySilent, []), false);
    assert.equal(isPubliclyPlayable(legacyLive, null), true);
  });
});

describe('public song surfaces', () => {
  const catalog = [shell, legacyLive, legacySilent];

  it('keeps New, Heat, Discover, and search to playable songs and fills the page past shells', () => {
    assert.deepEqual(
      filterPublicShelf(catalog, versionsFor).map(song => song.id),
      ['legacy-live']
    );
    const window = [
      { id: 'bad-1', isPublic: true, deletedAt: null, audioReady: false as const },
      { id: 'bad-2', isPublic: true, deletedAt: null },
      legacyLive,
      { id: 'second', isPublic: true, deletedAt: null },
    ];
    const audio: Record<string, readonly AudioVersionRef[]> = {
      'bad-1': SILENT,
      'bad-2': [],
      'legacy-live': LIVE,
      second: [{ audioURL: 'https://cdn.example/second.mp3', isPrimary: true }],
    };
    const page = takePlayablePage(
      window,
      song => !isPubliclyPlayable(song, audio[song.id] ?? []),
      2,
      true
    );
    assert.deepEqual(
      page.songs.map(song => song.id),
      ['legacy-live', 'second']
    );
    assert.equal(page.songs.length, 2);
    assert.equal(page.hasMore, true);
  });

  it('refills a short first batch and keeps a song when the version read fails', () => {
    const hidden = { id: 'hidden', createdAtMs: 30, isPublic: true, deletedAt: null };
    const alsoHidden = { id: 'also', createdAtMs: 20, isPublic: true, deletedAt: null };
    const first = { id: 'first', createdAtMs: 15, isPublic: true, deletedAt: null };
    const second = { id: 'second', createdAtMs: 10, isPublic: true, deletedAt: null };
    const unknown = { id: 'unknown', createdAtMs: 5, isPublic: true, deletedAt: null };
    const versions: Record<string, readonly AudioVersionRef[] | null> = {
      hidden: [],
      also: [],
      first: LIVE,
      second: LIVE,
      unknown: null,
    };
    const page = walkShelfBatches(
      [[hidden, alsoHidden], [first, second, unknown]],
      2,
      song => isPubliclyPlayable(song, song.id in versions ? versions[song.id] : [])
    );
    assert.deepEqual(page.songs.map(song => song.id), ['first', 'second']);
    assert.equal(page.nextCursor, encodeShelfCursor(second));
    const kept = walkShelfBatches(
      [[unknown, hidden]],
      2,
      song => isPubliclyPlayable(song, song.id in versions ? versions[song.id] : [])
    );
    assert.deepEqual(kept.songs.map(song => song.id), ['unknown']);
  });

  it('continues a followed feed after a hidden cursor when more than 10 artists are merged', () => {
    const chunks = Array.from({ length: 11 }, (_, artist) => [
      {
        id: `old-${artist}`,
        createdAtMs: 40 - artist,
        isPublic: true,
        deletedAt: null,
      },
    ]);
    const hidden = { id: 'hidden-cursor', createdAtMs: 70, isPublic: true, deletedAt: null };
    chunks[0] = [
      { id: 'newest', createdAtMs: 100, isPublic: true, deletedAt: null },
      hidden,
    ];
    const merged = mergeFollowedChunks(chunks);
    const newest = merged[0];
    const page = walkShelfBatches(
      [merged],
      3,
      song => song.id !== hidden.id,
      encodeShelfCursor(hidden)
    );
    assert.notEqual(page.songs[0]?.id, newest.id);
    assert.ok(page.songs.every(song => song.createdAtMs < hidden.createdAtMs));
    assert.equal(page.songs.some(song => song.id === hidden.id), false);
  });

  it('inserts a live song when a modification makes it playable and removes it when it is not', () => {
    const current = [{ id: 'old', createdAtMs: 10 }];
    const landed = nextLiveFeed(
      current,
      [{ type: 'modified', song: { id: 'fresh', createdAtMs: 40 }, playable: true }],
      song => song.createdAtMs
    );
    assert.deepEqual(landed.map(song => song.id), ['fresh', 'old']);
    const dropped = nextLiveFeed(
      landed,
      [{ type: 'modified', song: { id: 'fresh', createdAtMs: 40 }, playable: false }],
      song => song.createdAtMs
    );
    assert.deepEqual(dropped.map(song => song.id), ['old']);
  });

  it('keeps an evicted song when a fresh read still says it can play', () => {
    const current = [
      { id: 'fresh', createdAtMs: 40 },
      { id: 'old', createdAtMs: 10 },
    ];
    const staleEvent = { id: 'old', createdAtMs: 10, isPublic: false, deletedAt: 1, audioReady: false };
    const stays = nextLiveFeed(
      current,
      [{
        type: 'removed',
        song: staleEvent,
        playable: removedSongStays({ exists: true, isPublic: true, deletedAt: null, audioReady: true }),
      }],
      song => song.createdAtMs
    );
    assert.deepEqual(stays.map(song => song.id), ['fresh', 'old']);
  });

  it('drops a removed song when the fresh doc is deleted or private', () => {
    const current = [
      { id: 'fresh', createdAtMs: 40 },
      { id: 'old', createdAtMs: 10 },
    ];
    const stale = { id: 'old', createdAtMs: 10, isPublic: true, deletedAt: null, audioReady: true };
    const drop = (fresh: Parameters<typeof removedSongStays>[0]) =>
      nextLiveFeed(
        current,
        [{ type: 'removed', song: stale, playable: removedSongStays(fresh) }],
        song => song.createdAtMs
      ).map(song => song.id);
    assert.deepEqual(drop({ exists: true, isPublic: true, deletedAt: 1, audioReady: true }), ['fresh']);
    assert.deepEqual(drop({ exists: true, isPublic: false, deletedAt: null, audioReady: true }), ['fresh']);
    assert.deepEqual(drop({ exists: true, isPublic: true, deletedAt: null, audioReady: false }), ['fresh']);
  });

  it('keeps the song when the fresh read errors', () => {
    const current = [
      { id: 'fresh', createdAtMs: 40 },
      { id: 'old', createdAtMs: 10 },
    ];
    const stale = { id: 'old', createdAtMs: 10, isPublic: false, deletedAt: 1 };
    assert.equal(removedSongStays(null), true);
    const kept = nextLiveFeed(
      current,
      [{ type: 'removed', song: stale, playable: removedSongStays(null) }],
      song => song.createdAtMs
    );
    assert.deepEqual(kept.map(song => song.id), ['fresh', 'old']);
  });

  it('drops the song when the fresh read finds no document', () => {
    const current = [
      { id: 'fresh', createdAtMs: 40 },
      { id: 'old', createdAtMs: 10 },
    ];
    const stale = { id: 'old', createdAtMs: 10, isPublic: true, deletedAt: null, audioReady: true };
    assert.equal(removedSongStays({ exists: false }), false);
    const dropped = nextLiveFeed(
      current,
      [{ type: 'removed', song: stale, playable: removedSongStays({ exists: false }) }],
      song => song.createdAtMs
    );
    assert.deepEqual(dropped.map(song => song.id), ['fresh']);
  });

  it('does not advertise another page when the cursor document is gone', () => {
    const page = followedPageAfterMissingCursor([{ id: 'kept' }]);
    assert.equal(page.hasMore, false);
    assert.equal(page.nextCursor, null);
    assert.deepEqual(page.songs.map(song => song.id), ['kept']);
  });

  it('pages a busy group and a quiet group without skipping songs', () => {
    const busy = Array.from({ length: 10 }, (_, index) => ({
      id: `busy-${index}`,
      createdAtMs: 200 - index * 10,
    }));
    const quiet = [
      { id: 'quiet-new', createdAtMs: 195 },
      { id: 'quiet-old', createdAtMs: 100 },
    ];
    const groups = [busy, quiet];
    const window = 4;
    const pageSize = 3;
    const expected = mergeFollowedChunks(groups).map(song => song.id);
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let pageNumber = 0; pageNumber < 6 && seen.length < expected.length; pageNumber += 1) {
      const start = decodeShelfCursor(cursor);
      const slices = groups.map(group => {
        const after = group.filter(song => !start || isAfterShelfCursor(song, start));
        return { songs: after.slice(0, window), full: after.length > window };
      });
      const page: {
        songs: Array<{ id: string; createdAtMs: number }>;
        nextCursor: string | null;
        hasMore: boolean;
      } = pageFollowedGroups({ groups: slices, limit: pageSize, cursor });
      assert.ok(page.songs.length > 0, `page ${pageNumber} was empty`);
      seen.push(...page.songs.map(song => song.id));
      if (!page.hasMore) break;
      assert.ok(page.nextCursor);
      cursor = page.nextCursor;
    }
    assert.deepEqual(seen, expected);
  });

  it('hides not-ready songs from fans on an artist page and keeps them for the owner', () => {
    const fan = selectArtistPageSongs(catalog, 'bob', 'alice', 'band', undefined, versionsFor);
    assert.deepEqual(fan.map(song => song.id), ['legacy-live']);
    const signedOut = selectArtistPageSongs(catalog, null, 'alice', 'band', undefined, versionsFor);
    assert.deepEqual(signedOut.map(song => song.id), ['legacy-live']);
    const owner = selectArtistPageSongs(catalog, 'alice', 'alice', 'band', undefined, versionsFor);
    assert.deepEqual(
      owner.map(song => song.id),
      ['shell', 'legacy-live', 'legacy-silent']
    );
    const failedRead = selectArtistPageSongs(
      [legacySilent],
      'bob',
      'alice',
      'band',
      undefined,
      () => null
    );
    assert.deepEqual(failedRead.map(song => song.id), ['legacy-silent']);
    const confirmedEmpty = selectArtistPageSongs(
      [legacySilent],
      'bob',
      'alice',
      'band',
      undefined,
      () => []
    );
    assert.deepEqual(confirmedEmpty, []);
  });

  it('keeps a non-ready song off the public page for fans and open for the owner', () => {
    assert.equal(shareGateForAudience(shell, null, SILENT), 'not-found');
    assert.equal(shareGateForAudience(shell, 'bob', SILENT), 'not-found');
    assert.equal(shareGateForAudience(shell, 'alice', SILENT), 'hidden');
    assert.equal(shareGateForAudience(legacyLive, null, LIVE), 'public');
    assert.equal(shareGateForAudience(legacySilent, null, SILENT), 'not-found');
    assert.equal(shareGateForAudience(legacySilent, 'alice', []), 'hidden');
    assert.equal(songIsVisible(shell, 'alice'), true);
    assert.equal(songIsVisible(legacySilent, 'alice'), true);
    assert.equal(songIsVisible({ ...shell, isPublic: false }, 'alice'), true);
  });
});

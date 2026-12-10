import './firebase-client-env';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { selectArtistPageSongs } from '../lib/artists/ownerSongs';
import { takePlayablePage, type AudioVersionRef } from '../lib/songs/audioAvailability';
import { filterPublicShelf, isPubliclyPlayable } from '../lib/songs/catalogAudio';
import { nextLiveFeed, noteLiveFeedEpoch, removedSongStays, selectCurrentLiveChanges } from '../lib/songs/liveFeed';
import { loadFollowedPage, type FeedCursorAnchor } from '../lib/services/feed';
import { shareGateForAudience } from '../lib/songs/shareCard';
import {
  encodeShelfCursor,
  appendFollowedSongs,
  followedPageAfterMissingCursor,
  isAfterShelfCursor,
  mergeFollowedChunks,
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

const FEED_CURSOR_SONGS = [
  { id: 'newer', createdAtMs: 600 },
  { id: 'zzz', createdAtMs: 500 },
  { id: 'gone', createdAtMs: 500 },
  { id: 'aaa', createdAtMs: 500 },
  { id: 'older', createdAtMs: 400 },
];

function compareNewest(a: { id: string; createdAtMs: number }, b: { id: string; createdAtMs: number }) {
  if (a.createdAtMs !== b.createdAtMs) return b.createdAtMs - a.createdAtMs;
  if (a.id === b.id) return 0;
  return a.id < b.id ? 1 : -1;
}

function songsAfter<T extends { id: string; createdAtMs: number }>(
  songs: readonly T[],
  after: { createdAtMs: number; id: string } | null
): T[] {
  return songs.filter(song => !after || isAfterShelfCursor(song, after));
}

type ShelfId = { id: string; createdAtMs: number };

function memoryFollowedGroups(
  groups: Array<{ artistId: string; songs: ShelfId[] }>
): {
  artistGroups: string[][];
  deps: {
    readCursorDoc: (id: string) => Promise<{ exists: boolean; createdAtMs?: number }>;
    fetchGroup: (
      artistIds: string[],
      window: number,
      after: FeedCursorAnchor | null
    ) => Promise<{ songs: ShelfId[]; full: boolean }>;
    blockedIds: (songs: readonly ShelfId[]) => Promise<Set<string>>;
  };
} {
  const ordered = groups.map(group => ({
    artistId: group.artistId,
    songs: group.songs.slice().sort(compareNewest),
  }));
  const byArtist = new Map(ordered.map(group => [group.artistId, group.songs]));
  return {
    artistGroups: ordered.map(group => [group.artistId]),
    deps: {
      readCursorDoc: async (id: string) => {
        for (const group of ordered) {
          const song = group.songs.find(item => item.id === id);
          if (song) return { exists: true, createdAtMs: song.createdAtMs };
        }
        return { exists: false };
      },
      fetchGroup: async (
        artistIds: string[],
        window: number,
        after: FeedCursorAnchor | null
      ) => {
        const songs = artistIds
          .flatMap(id => byArtist.get(id) ?? [])
          .filter(song => !after || isAfterShelfCursor(song, after));
        const full = songs.length > window;
        return { songs: full ? songs.slice(0, window) : songs, full };
      },
      blockedIds: async () => new Set<string>(),
    },
  };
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

  it('ignores a stale removed read when a newer live event arrived', () => {
    const epochs = new Map<string, number>();
    const current = [
      { id: 'song', createdAtMs: 40 },
      { id: 'other', createdAtMs: 10 },
    ];
    const removedEpoch = noteLiveFeedEpoch(epochs, 'song');
    const newerEpoch = noteLiveFeedEpoch(epochs, 'song');
    const kept = selectCurrentLiveChanges(epochs, [{
      epoch: newerEpoch,
      type: 'modified',
      song: { id: 'song', createdAtMs: 40 },
      playable: true,
    }]);
    const afterNewer = nextLiveFeed(current, kept, song => song.createdAtMs);
    const stale = selectCurrentLiveChanges(epochs, [{
      epoch: removedEpoch,
      type: 'removed',
      song: { id: 'song', createdAtMs: 40 },
      playable: removedSongStays({ exists: false }),
    }]);
    assert.equal(stale.length, 0);
    const next = nextLiveFeed(afterNewer, stale, song => song.createdAtMs);
    assert.deepEqual(next.map(song => song.id), ['song', 'other']);
    const client = readFileSync(new URL('../components/feed/FeedPageClient.tsx', import.meta.url), 'utf8');
    assert.match(client, /noteLiveFeedEpoch\(liveEpoch\.current/);
    assert.match(client, /selectCurrentLiveChanges\(\s*liveEpoch\.current/);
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

  it('pages a busy group and a quiet group without skipping songs', async () => {
    const busy = Array.from({ length: 16 }, (_, index) => ({
      id: `busy-${index}`,
      createdAtMs: 300 - index * 10,
    }));
    const quiet = [
      { id: 'quiet-new', createdAtMs: 295 },
      { id: 'quiet-old', createdAtMs: 100 },
    ];
    const { artistGroups, deps } = memoryFollowedGroups([
      { artistId: 'busy', songs: busy },
      { artistId: 'quiet', songs: quiet },
    ]);
    const expected = mergeFollowedChunks([busy, quiet]).map(song => song.id);
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let pageNumber = 0; pageNumber < 12 && seen.length < expected.length; pageNumber += 1) {
      const page: { songs: ShelfId[]; nextCursor: string | null; hasMore: boolean } =
        await loadFollowedPage<ShelfId>(artistGroups, 3, cursor, deps);
      assert.ok(page.songs.length > 0, `page ${pageNumber} was empty`);
      seen.push(...page.songs.map(song => song.id));
      if (!page.hasMore) break;
      assert.ok(page.nextCursor);
      cursor = page.nextCursor;
    }
    assert.deepEqual(seen, expected);
  });

  it('continues a followed page when the cursor document was deleted', async () => {
    const cursor = encodeShelfCursor({ id: 'gone', createdAtMs: 500 });
    const reads: string[] = [];
    const anchors: Array<FeedCursorAnchor | null> = [];
    const page = await loadFollowedPage<{ id: string; createdAtMs: number }>([['art']], 10, cursor, {
      readCursorDoc: async id => {
        reads.push(id);
        return { exists: false };
      },
      fetchGroup: async (_artistIds, _window, after) => {
        anchors.push(after);
        return { songs: songsAfter(FEED_CURSOR_SONGS, after), full: false };
      },
      blockedIds: async () => new Set(),
    });
    assert.deepEqual(reads, ['gone']);
    assert.equal(anchors[0]?.createdAtMs, 500);
    assert.equal(anchors[0]?.id, 'gone');
    assert.equal(anchors[0]?.createdAt, undefined);
    assert.deepEqual(page.songs.map(song => song.id), ['aaa', 'older']);
    assert.equal(page.hasMore, false);
  });

  it('retries a failed cursor read once, then continues from createdAt and id', async () => {
    const cursor = encodeShelfCursor({ id: 'gone', createdAtMs: 500 });
    let reads = 0;
    const anchors: Array<FeedCursorAnchor | null> = [];
    const page = await loadFollowedPage<{ id: string; createdAtMs: number }>([['art']], 10, cursor, {
      readCursorDoc: async () => {
        reads += 1;
        throw new Error('network');
      },
      fetchGroup: async (_artistIds, _window, after) => {
        anchors.push(after);
        return { songs: songsAfter(FEED_CURSOR_SONGS, after), full: false };
      },
      blockedIds: async () => new Set(),
    });
    assert.equal(reads, 2);
    assert.equal(anchors.length, 1);
    assert.equal(anchors[0]?.createdAtMs, 500);
    assert.equal(anchors[0]?.id, 'gone');
    assert.deepEqual(page.songs.map(song => song.id), ['aaa', 'older']);
  });

  it('resumes an older id-only cursor from that song document', async () => {
    const reads: string[] = [];
    const anchors: Array<FeedCursorAnchor | null> = [];
    const page = await loadFollowedPage<{ id: string; createdAtMs: number }>([['art']], 2, 'legacy-id', {
      readCursorDoc: async id => {
        reads.push(id);
        return { exists: true, createdAtMs: 80 };
      },
      fetchGroup: async (_artistIds, _window, after) => {
        anchors.push(after);
        return { songs: [{ id: 'next', createdAtMs: 70 }], full: false };
      },
      blockedIds: async () => new Set(),
    });
    assert.deepEqual(reads, ['legacy-id']);
    assert.equal(anchors[0]?.createdAtMs, 80);
    assert.equal(anchors[0]?.id, 'legacy-id');
    assert.deepEqual(page.songs.map(song => song.id), ['next']);
    assert.equal(page.hasMore, false);
  });

  it('ends an older id-only cursor when the read fails twice', async () => {
    let reads = 0;
    let fetched = false;
    const page = await loadFollowedPage<{ id: string; createdAtMs: number }>([['art']], 2, 'legacy-id', {
      readCursorDoc: async () => {
        reads += 1;
        throw new Error('network');
      },
      fetchGroup: async () => {
        fetched = true;
        return { songs: [{ id: 'repeated', createdAtMs: 90 }], full: true };
      },
      blockedIds: async () => new Set(),
    });
    assert.equal(reads, 2);
    assert.equal(fetched, false);
    assert.deepEqual(page.songs, []);
    assert.equal(page.hasMore, false);
    assert.equal(page.nextCursor, null);
  });

  it('keeps a song once when a followed page repeats it', () => {
    const current = [{ id: 'shown' }, { id: 'kept' }];
    const page = [{ id: 'shown' }, { id: 'fresh' }, { id: 'fresh' }, { id: 'kept' }];
    assert.deepEqual(
      appendFollowedSongs(current, page).map(song => song.id),
      ['shown', 'kept', 'fresh']
    );
    const client = readFileSync(new URL('../components/feed/FeedPageClient.tsx', import.meta.url), 'utf8');
    assert.match(client, /appendFollowedSongs\(prev, deserializedSongs\)/);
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

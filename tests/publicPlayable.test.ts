import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { selectArtistPageSongs } from '../lib/artists/ownerSongs';
import { takePlayablePage, type AudioVersionRef } from '../lib/songs/audioAvailability';
import { filterPublicShelf, isPubliclyPlayable } from '../lib/songs/catalogAudio';
import { shareGateForAudience } from '../lib/songs/shareCard';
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

    const home = readFileSync(new URL('../app/page.tsx', import.meta.url), 'utf8');
    const discover = readFileSync(new URL('../lib/services/discovery.ts', import.meta.url), 'utf8');
    const songs = readFileSync(new URL('../lib/services/songs.ts', import.meta.url), 'utf8');
    const feed = readFileSync(new URL('../lib/services/feed.ts', import.meta.url), 'utf8');
    const sitemap = readFileSync(new URL('../app/sitemap.ts', import.meta.url), 'utf8');
    const publicApi = readFileSync(new URL('../app/api/songs/public/route.ts', import.meta.url), 'utf8');
    const discoverApi = readFileSync(new URL('../app/api/discover/songs/route.ts', import.meta.url), 'utf8');
    assert.match(home, /getPublicSongs\(/);
    assert.match(home, /getTopSongs\(/);
    assert.match(songs, /isListedOnPublicShelf/);
    assert.match(discover, /omitExpiredAudioSongs|unplayablePublicSongIds/);
    assert.match(feed, /unplayablePublicSongIds/);
    assert.match(feed, /takePlayablePage/);
    assert.match(sitemap, /getPublicSongs\(/);
    assert.match(publicApi, /getPublicSongs\(/);
    assert.match(discoverApi, /getPaginatedPublicSongs|searchSongsByPromptPaginated|getTopSongs/);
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
    const page = readFileSync(new URL('../app/artists/[id]/page.tsx', import.meta.url), 'utf8');
    assert.match(page, /selectArtistPageSongs\(/);
    assert.match(page, /versionsBySong\.get/);
  });

  it('404s a non-ready public song for fans and still opens it for the owner', () => {
    assert.equal(shareGateForAudience(shell, null, SILENT), 'not-found');
    assert.equal(shareGateForAudience(shell, 'bob', SILENT), 'not-found');
    assert.equal(shareGateForAudience(shell, 'alice', SILENT), 'hidden');
    assert.equal(shareGateForAudience(legacyLive, null, LIVE), 'public');
    assert.equal(shareGateForAudience(legacySilent, null, SILENT), 'not-found');
    assert.equal(shareGateForAudience(legacySilent, 'alice', []), 'hidden');
    assert.equal(songIsVisible(shell, 'alice'), true);
    assert.equal(songIsVisible(legacySilent, 'alice'), true);
    assert.equal(songIsVisible({ ...shell, isPublic: false }, 'alice'), true);

    const page = readFileSync(new URL('../app/songs/[id]/page.tsx', import.meta.url), 'utf8');
    const facts = readFileSync(new URL('../lib/server/songShareFacts.ts', import.meta.url), 'utf8');
    const songApi = readFileSync(new URL('../app/api/songs/[id]/route.ts', import.meta.url), 'utf8');
    const token = readFileSync(
      new URL('../app/api/songs/[id]/token-metadata/route.ts', import.meta.url),
      'utf8'
    );
    const feedClient = readFileSync(
      new URL('../components/feed/FeedPageClient.tsx', import.meta.url),
      'utf8'
    );
    assert.match(page, /shareGateForAudience\(/);
    assert.match(page, /rejectHiddenSong\(/);
    assert.match(facts, /shareGateForAudience\(/);
    assert.match(songApi, /shareGateForAudience\(/);
    assert.match(token, /shareGateForAudience\(/);
    assert.match(feedClient, /isPubliclyPlayable\(/);
  });
});

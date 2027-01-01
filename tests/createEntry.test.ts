import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  CREATE_ARTIST_HREF,
  CREATE_HUB_HREF,
  CREATE_PODCAST_HREF,
  CREATE_SONG_HREF,
  createEntryTarget,
  STUDIO_NEW_SONG_HREF,
  studioSongHref,
} from '../lib/create/paths';
import {
  CREATE_ARTIST_TILE_BODY,
  CREATE_ARTIST_TILE_TITLE,
  CREATE_PODCAST_TILE_TITLE,
  CREATE_SONG_TILE_TITLE,
  NEW_EPISODE_TILE_TITLE,
} from '../lib/create/tiles';

describe('generic Create routing', () => {
  it('opens the sheet only for a signed-in manager who already has an artist', () => {
    assert.equal(createEntryTarget({ signedIn: true, hasArtists: true }), 'sheet');
    assert.equal(createEntryTarget({ signedIn: true, hasArtists: false }), 'create');
    assert.equal(createEntryTarget({ signedIn: false, hasArtists: true }), 'create');
    assert.equal(createEntryTarget({ signedIn: false, hasArtists: false }), 'create');
  });

  it('sends New song to Studio and New artist to the artist form', () => {
    assert.equal(CREATE_HUB_HREF, '/create');
    assert.equal(CREATE_ARTIST_HREF, '/create?step=artist');
    assert.equal(CREATE_PODCAST_HREF, '/dashboard?tab=podcasts');
    assert.equal(STUDIO_NEW_SONG_HREF, '/dashboard?tab=songs&new=1');
    assert.equal(CREATE_SONG_HREF, STUDIO_NEW_SONG_HREF);
    assert.equal(studioSongHref('artist-1'), '/dashboard?tab=songs&new=1&artistId=artist-1');
    assert.equal(studioSongHref(), CREATE_SONG_HREF);
    const sheet = readFileSync('components/create/CreateEntrySheet.tsx', 'utf8');
    const hub = readFileSync('components/create/CreateHub.tsx', 'utf8');
    const tile = readFileSync('components/create/CreatePlusTile.tsx', 'utf8');
    const page = readFileSync('app/create/CreatePageClient.tsx', 'utf8');
    const header = readFileSync('components/navigation/SiteHeader.tsx', 'utf8');
    const tabs = readFileSync('components/navigation/MobileTabBar.tsx', 'utf8');
    const overview = readFileSync('components/dashboard/OverviewTab.tsx', 'utf8');
    assert.match(sheet, /STUDIO_NEW_SONG_HREF/);
    assert.match(sheet, /CREATE_ARTIST_HREF/);
    assert.match(sheet, /CREATE_SONG_TILE_TITLE/);
    assert.match(sheet, /CREATE_ARTIST_TILE_TITLE/);
    assert.match(sheet, /CREATE_ARTIST_TILE_BODY/);
    assert.equal(CREATE_SONG_TILE_TITLE, 'Song 🎧');
    assert.equal(CREATE_ARTIST_TILE_TITLE, 'Artist ✨');
    assert.equal(CREATE_PODCAST_TILE_TITLE, 'Podcast 🎙️');
    assert.equal(NEW_EPISODE_TILE_TITLE, 'New Episode 🎙️');
    assert.equal(CREATE_ARTIST_TILE_BODY, 'Name and optional face.');
    assert.equal(sheet.includes('first song'), false);
    assert.match(sheet, /CreatePlusTile/);
    assert.match(hub, /CreatePlusTile/);
    assert.match(tile, /create-plus-square/);
    const css = readFileSync('components/create/create-plus-tile.css', 'utf8');
    assert.match(css, /max-width: 165px/);
    assert.match(css, /border-radius: 20px/);
    assert.match(css, /create-plus-copy/);
    assert.match(css, /aspect-ratio: 1 \/ 1/);
    assert.match(css, /aspect-ratio: 2 \/ 1\.2/);
    assert.match(css, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
    assert.match(css, /gap: 16px/);
    assert.match(css, /is-wide/);
    assert.match(css, /-webkit-line-clamp: 2/);
    assert.match(css, /rgba\(255, 255, 255, 0\.12\)/);
    assert.match(css, /--gallery-accent: #9b65ff/);
    assert.match(css, /--gallery-pink: #e38bff/);
    assert.match(css, /--gallery-accent-secondary: #42cfff/);
    assert.match(css, /--gallery-amber: #e8a15a/);
    assert.match(css, /--create-tile-glow: 52%/);
    assert.match(css, /rgba\(255, 255, 255, 0\.75\)/);
    assert.match(tile, /is-\$\{tone\}/);
    assert.match(css, /is-studio/);
    assert.match(css, /max-width: 560px/);
    const studioTiles = readFileSync('components/dashboard/StudioCreateTiles.tsx', 'utf8');
    const podcasts = readFileSync('components/dashboard/PodcastsTab.tsx', 'utf8');
    assert.match(studioTiles, /span="full"/);
    assert.match(podcasts, /span="full"/);
    assert.match(page, /\/dashboard/);
    assert.match(page, /step'\) === 'artist'/);
    assert.equal(header.includes('>Create<'), false);
    assert.equal(header.includes('Create artist'), false);
    assert.match(header, /Studio/);
    assert.equal(tabs.includes('Create'), false);
    assert.match(overview, /StudioCreateTiles/);
    assert.match(sheet, /rounded-\[12px\]/);
    assert.doesNotMatch(sheet, /#C8F542|lime/);
    assert.doesNotMatch(hub, /#C8F542|lime/);
    assert.equal(/\bmanager\b/i.test(sheet), false);
    assert.equal(/\bmanager\b/i.test(hub), false);
  });
});
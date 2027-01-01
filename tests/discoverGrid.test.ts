import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('discover grid', () => {
  it('opens on search and a compact square-cover grid with no Discover heading', () => {
    const page = readFileSync('app/discover/page.tsx', 'utf8');
    const skeleton = readFileSync('components/discover/DiscoverPageSkeleton.tsx', 'utf8');
    const card = readFileSync('components/discover/DiscoverSongCard.tsx', 'utf8');
    const grid = readFileSync('components/discover/SongCardSkeleton.tsx', 'utf8');

    assert.equal(page.includes('>Discover</h1>'), false);
    assert.equal(skeleton.includes('>Discover</h1>'), false);
    assert.match(page, /DISCOVER_SONG_GRID/);
    assert.match(grid, /grid-cols-4 gap-2 sm:grid-cols-5 lg:grid-cols-6/);
    assert.match(page, /InfiniteScrollSentinel/);
    assert.equal(page.includes('Load more'), false);
    assert.match(card, /truncate font-semibold/);
    assert.match(card, /fontSize: 12/);
    assert.match(card, /fontSize: 11/);
    assert.match(card, /compact/);
    assert.match(card, /href=\{`\/songs\/\$\{song\.id\}`\}/);
  });

  it('shows the artwork play overlay when the cover click plays', () => {
    const art = readFileSync('components/songs/PlayableArt.tsx', 'utf8');
    const songCard = readFileSync('components/songs/SongCard.tsx', 'utf8');
    const discover = readFileSync('components/discover/DiscoverSongCard.tsx', 'utf8');
    const stage = readFileSync('components/songs/SongStage.tsx', 'utf8');
    const home = readFileSync('components/homepage/HomeListenShell.tsx', 'utf8');
    const skeleton = readFileSync('components/discover/SongCardSkeleton.tsx', 'utf8');
    assert.match(art, /playsOnCoverClick = true/);
    assert.match(art, /const playOnArt = playsOnCoverClick/);
    assert.match(art, /onClick=\{onPlay\}/);
    assert.match(art, /playOnArt \? \(/);
    assert.doesNotMatch(art, /showPlayAffordance \?\? !href/);
    assert.match(songCard, /<PlayableArt/);
    assert.doesNotMatch(songCard, /playsOnCoverClick=\{false\}/);
    assert.match(discover, /<PlayableArt/);
    assert.doesNotMatch(discover, /playsOnCoverClick=\{false\}/);
    assert.match(stage, /<PlayableArt/);
    assert.doesNotMatch(stage, /href=/);
    assert.match(home, /href=\{`\/songs\/\$\{track\.id\}`\}/);
    assert.doesNotMatch(home, /song-play-orb|PlayableArt/);
    assert.match(skeleton, /rounded-full bg-black\/55/);
  });

  it('paints the search field light, with a bold dark icon and dark type', () => {
    const page = readFileSync('app/discover/page.tsx', 'utf8');
    const css = readFileSync('app/globals.css', 'utf8');
    assert.match(page, /strokeWidth=\{2\.75\}/);
    assert.match(page, /color: '#111111'/);
    assert.match(page, /caretColor: '#111111'/);
    assert.match(page, /rgba\(255, 255, 255, 0\.9\)/);
    assert.match(page, /placeholder="Songs, artists, titles\."/);
    assert.match(page, /sr-only">Search/);
    assert.match(css, /input\.discover-search::placeholder/);
    assert.match(css, /input\.discover-search\[type='search'\]/);
    assert.match(css, /#6B7280/);
  });
});

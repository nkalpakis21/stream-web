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
  });
});

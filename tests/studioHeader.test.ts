import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('studio header', () => {
  it('centers Studio in a Chat-style title bar', () => {
    const page = readFileSync('app/dashboard/page.tsx', 'utf8');
    const skeleton = readFileSync('components/dashboard/DashboardPageSkeleton.tsx', 'utf8');
    const header = readFileSync('components/navigation/PageHeader.tsx', 'utf8');
    const css = readFileSync('app/globals.css', 'utf8');
    const chat = readFileSync('app/chat/page.tsx', 'utf8');

    assert.match(page, /<PageHeader title="Studio" \/>/);
    assert.match(skeleton, /<PageHeader title="Studio" \/>/);
    assert.equal(page.includes('Your Studio'), false);
    assert.equal(page.includes('Artists you own. Songs you generate.'), false);
    assert.equal(page.includes('Create artists and generate songs.'), false);
    assert.equal(skeleton.includes('Create artists and generate songs.'), false);
    assert.match(header, /page-header-title/);
    assert.match(css, /\.page-header-title \{[\s\S]*font-size: 17px/);
    assert.match(css, /\.page-header \{[\s\S]*justify-content: center/);
    assert.match(chat, />Chat</);
  });

  it('uses the Studio header and title treatment on create screens', () => {
    const create = readFileSync('app/create/CreatePageClient.tsx', 'utf8');
    const songs = readFileSync('components/dashboard/SongsTab.tsx', 'utf8');
    const artist = readFileSync('components/create/CreateFlowView.tsx', 'utf8');
    const header = readFileSync('components/create/StudioCreateHeader.tsx', 'utf8');
    const site = readFileSync('components/navigation/SiteHeader.tsx', 'utf8');
    assert.match(create, /<PageHeader title="Studio" \/>/);
    assert.match(songs, /StudioCreateHeader/);
    assert.match(artist, /StudioCreateHeader/);
    assert.match(artist, /Name your artist. A face is optional./);
    assert.match(header, />Studio</);
    assert.match(header, /font-playfair/);
    assert.match(site, /max-md:hidden/);
    assert.match(site, /Boolean\(user\) && isStudioPath/);
  });
});

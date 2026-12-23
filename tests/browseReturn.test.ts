import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  browseReturnHref,
  isCreateBrowseHref,
  rememberBrowseHref,
} from '../lib/create/browseReturn';

function memoryStorage(initial?: Record<string, string>) {
  const data = { ...(initial ?? {}) };
  return {
    getItem(key: string) {
      return data[key] ?? null;
    },
    setItem(key: string, value: string) {
      data[key] = value;
    },
  };
}

describe('browse return after song create', () => {
  it('keeps the last listening screen and falls back to Home', () => {
    assert.equal(isCreateBrowseHref('/create'), true);
    assert.equal(isCreateBrowseHref('/dashboard?tab=songs&new=1'), true);
    assert.equal(isCreateBrowseHref('/dashboard?tab=songs'), false);
    assert.equal(isCreateBrowseHref('/discover'), false);

    const storage = memoryStorage();
    rememberBrowseHref('/create', storage);
    rememberBrowseHref('/discover', storage);
    rememberBrowseHref('/dashboard?tab=songs&new=1', storage);
    assert.equal(browseReturnHref(storage), '/discover');

    rememberBrowseHref('/', storage);
    assert.equal(browseReturnHref(storage), '/');
    assert.equal(browseReturnHref(memoryStorage()), '/');
  });

  it('leaves artist create after the artist exists and keeps song create on the job bar', () => {
    const oneFlow = readFileSync('components/create/OneFlowCreate.tsx', 'utf8');
    const studio = readFileSync('components/dashboard/CreativeSongForm.tsx', 'utf8');
    assert.equal(oneFlow.includes('rememberSongJob('), false);
    assert.match(oneFlow, /studioSongHref\(/);
    assert.equal(oneFlow.includes('browseReturnHref'), false);
    assert.equal(oneFlow.includes('router.push(`/artists/${songArtistId}`)'), false);
    assert.match(studio, /rememberSongJob\(/);
    assert.match(studio, /browseReturnHref\(\)/);
    assert.equal(studio.includes('router.push(`/songs/${created.id}`)'), false);
    assert.equal(studio.includes('One generation. Then you listen.'), false);
    assert.equal(studio.includes('Title *'), false);
    assert.equal(studio.includes('Artist *'), false);
    assert.equal(studio.includes('Prompt *'), false);
    assert.equal(studio.includes('rounded-xl border border-border bg-gradient-to-br'), false);
    assert.equal(studio.indexOf('>Artist</p>') < studio.indexOf('htmlFor="title"'), true);
    assert.equal(studio.includes('Add lyrics'), false);
    assert.equal(studio.includes('Cancel'), false);
    const songsTab = readFileSync('components/dashboard/SongsTab.tsx', 'utf8');
    assert.match(songsTab, /Studio/);
    assert.match(songsTab, /New song/);
    assert.match(songsTab, /max-w-\[680px\]/);
  });
});

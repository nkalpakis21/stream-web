import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('forced cover poster regeneration', () => {
  it('accepts force on the generate route and keeps the secret check', () => {
    const route = readFileSync('app/api/covers/generate/route.ts', 'utf8');
    assert.match(route, /isCoverJobAuthorized\(request\)/);
    assert.match(route, /force\?: boolean/);
    assert.match(route, /generateSongCover\(songId, \{ force: body\.force === true \}\)/);
  });

  it('regenerates the poster, busts the download token, and skips Luma when forced', () => {
    const generate = readFileSync('lib/covers/generate.ts', 'utf8');
    const storage = readFileSync('lib/covers/storage.ts', 'utf8');
    assert.match(generate, /options\?: \{ force\?: boolean \}/);
    assert.match(generate, /if \(!force && song\.coverMotionStatus === 'ready'/);
    assert.match(generate, /let posterUrl = force \? '' : existingPosterUrl/);
    assert.match(generate, /if \(force\) \{\s*return \{ ok: true, songId, status: 'poster_ready' \};/);
    assert.match(generate, /filename: COVER_POSTER_OBJECT/);
    assert.match(storage, /songs\/\$\{input\.songId\}\/cover\/\$\{input\.filename\}/);
    assert.match(storage, /randomUUID\(\)/);
    assert.match(storage, /firebaseStorageDownloadTokens: downloadToken/);
  });
});

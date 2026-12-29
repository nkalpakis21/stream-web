import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  ARTIST_NAME_MAX,
  ARTIST_NAME_MIN,
  MUSIC_STYLE_MAX_LENGTH,
  SONG_LYRICS_MAX,
  SONG_PROMPT_MAX,
  SONG_RULES_VERSION,
  SONG_SHELL_PROMPT_MAX,
  SONG_TITLE_MAX,
  VOCAL_STYLE_MAX,
  artistNameSchema,
  fitUserText,
} from '../lib/create/songRules';

describe('shared song rules', () => {
  it('publishes the agreed limits', () => {
    assert.equal(SONG_RULES_VERSION, 'char-limit-parity-1');
    assert.equal(SONG_PROMPT_MAX, 1000);
    assert.equal(SONG_LYRICS_MAX, 5000);
    assert.equal(SONG_TITLE_MAX, 300);
    assert.equal(MUSIC_STYLE_MAX_LENGTH, 1000);
    assert.equal(VOCAL_STYLE_MAX, 280);
    assert.equal(ARTIST_NAME_MIN, 2);
    assert.equal(ARTIST_NAME_MAX, 50);
    assert.equal(SONG_SHELL_PROMPT_MAX, 1000);
    assert.equal(artistNameSchema.safeParse('a'.repeat(50)).success, true);
    assert.equal(artistNameSchema.safeParse('a'.repeat(51)).success, false);
  });

  it('trims over-limit user text at a word boundary', () => {
    const text = 'alpha bravo charlie delta echo foxtrot';
    const fitted = fitUserText(text, 18);
    assert.equal(fitted.trimmed, true);
    assert.equal(text.startsWith(fitted.text), true);
    assert.equal(fitted.text.includes(' '), true);
    assert.equal(fitUserText('short', 18).trimmed, false);
  });

  it('keeps the generated iOS copy in sync with this source', () => {
    const source = readFileSync('lib/create/songRules.ts', 'utf8');
    const generated = readFileSync('generated/songRules.ios.ts', 'utf8');
    const hash = createHash('sha256').update(source).digest('hex');
    assert.match(generated, new RegExp(`SONG_RULES_HASH = '${hash}'`));
    assert.match(generated, /ARTIST_NAME_MAX = 50/);
    assert.match(generated, /SONG_SHELL_PROMPT_MAX = 1000/);
  });
});

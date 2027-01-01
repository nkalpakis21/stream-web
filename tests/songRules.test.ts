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
  appendStyleToPrompt,
  artistNameSchema,
  combinedPromptLength,
  fitPromptAndStyle,
  fitUserText,
  renderSongRulesPrompt,
  shortenAtBoundary,
} from '../lib/create/songRules';

describe('shared song rules', () => {
  it('publishes the agreed limits', () => {
    assert.equal(SONG_RULES_VERSION, 'song-helper-v1.2');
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

describe('song helper rules', () => {
  it('keeps prompt and style at or under 1,000 combined', () => {
    const prompt = 'A '.repeat(400).trim();
    const style = 'warm piano '.repeat(80).trim();
    const fitted = fitPromptAndStyle(prompt, style);
    assert.equal(combinedPromptLength(fitted.prompt, fitted.style) <= 1000, true);
    assert.equal(fitted.shortened, true);
    assert.equal(/\s$/.test(fitted.prompt), false);
  });

  it('never cuts a word in half', () => {
    const text = 'alpha bravo charlie delta echo foxtrot golf hotel india juliet';
    const cut = shortenAtBoundary(text, 20);
    assert.equal(cut.shortened, true);
    assert.equal(text.startsWith(cut.text), true);
    assert.equal(cut.text.includes(' '), true);
    assert.equal(text[cut.text.length] === ' ' || cut.text.length === 0, true);
  });

  it('appends style to the prompt with one space', () => {
    assert.equal(appendStyleToPrompt('late drive', 'warm piano'), 'late drive warm piano');
    assert.equal(combinedPromptLength('late drive', 'warm piano'), 'late drive warm piano'.length);
  });

  it('lets a mentioned real artist stay and does not swap names', () => {
    const prompt = renderSongRulesPrompt();
    assert.match(prompt, new RegExp(SONG_RULES_VERSION));
    assert.match(prompt, /1,000|1000/);
    assert.match(prompt, /never generate/i);
    assert.match(prompt, /may keep that name/);
    assert.match(prompt, /master producer/i);
    assert.match(prompt, /subgenre, BPM and key/);
    assert.match(prompt, /700 to 1000|700 to 1,000/);
    assert.equal(prompt.includes('swap the name'), false);
    assert.equal(prompt.includes('must NOT contain artist'), false);
    const source = readFileSync('lib/create/songRules.ts', 'utf8');
    assert.equal(source.includes('REAL_ARTIST_NAMES'), false);
    assert.equal(source.includes('realArtistSwap'), false);
  });
});

/**
 * Generated from stream-web lib/create/songRules.ts.
 * Do not edit. Run scripts/generate-song-rules.mjs and copy the result.
 */
export const SONG_RULES_HASH = '71b2ecab94156f15e66776033f46cc857acb4863c9338560af62d3f7609b4146';
export const SONG_RULES_VERSION = 'char-limit-parity-1';
export const SONG_PROMPT_MAX = 1000;
export const SONG_LYRICS_MAX = 5000;
export const SONG_TITLE_MAX = 300;
export const MUSIC_STYLE_MAX_LENGTH = 1000;
export const VOCAL_STYLE_MAX = 280;
export const ARTIST_NAME_MIN = 2;
export const ARTIST_NAME_MAX = 50;
export const SONG_SHELL_PROMPT_MAX = 1000;
export const SONG_SHELL_LYRICS_MAX = 5000;

export const TRIM_NOTICE = {
  prompt: 'Shortened to fit 1,000 characters',
  lyrics: 'Shortened to fit 5,000 characters',
  title: 'Shortened to fit 300 characters',
  style: 'Shortened to fit 1,000 characters',
  vocal: 'Shortened to fit 280 characters',
  artist: 'Shortened to fit 50 characters',
} as const;

export function fitUserText(text: string, max: number, trimToBoundary: (text: string, max: number) => string): { text: string; trimmed: boolean } {
  if (text.length <= max) return { text, trimmed: false };
  return { text: trimToBoundary(text, max), trimmed: true };
}

/**
 * Generated from stream-web lib/create/songRules.ts.
 * Do not edit. Run scripts/generate-song-rules.mjs and copy the result.
 */
export const SONG_RULES_HASH = '537cf645f35883818eef82286057f8e87868b73eb4bbcafad3c561f39d24cf9b';
export const SONG_RULES_VERSION = 'song-helper-v1.1';
export const SONG_PROMPT_MAX = 1000;
export const SONG_LYRICS_MAX = 5000;
export const SONG_TITLE_MAX = 300;
export const MUSIC_STYLE_MAX_LENGTH = 1000;
export const VOCAL_STYLE_MAX = 280;
export const ARTIST_NAME_MIN = 2;
export const ARTIST_NAME_MAX = 50;
export const SONG_SHELL_PROMPT_MAX = 1000;
export const SONG_SHELL_LYRICS_MAX = 5000;
export const SONG_HELPER_MESSAGE_MAX = 2000;
export const SONG_HELPER_DAILY_MESSAGE_CAP = 30;
export const SONG_VOCAL_STYLE_MAX = VOCAL_STYLE_MAX;

export const TRIM_NOTICE = {
  prompt: 'Shortened to fit 1,000 characters',
  lyrics: 'Shortened to fit 5,000 characters',
  title: 'Shortened to fit 300 characters',
  style: 'Shortened to fit 1,000 characters',
  vocal: 'Shortened to fit 280 characters',
  artist: 'Shortened to fit 50 characters',
} as const;

export const MUSICGPT_FIELDS = [
  'prompt',
  'lyrics',
  'music_style',
  'make_instrumental',
  'gender',
] as const;

export const FEEL_LABELS = [
  'Hype',
  'Chill',
  'Happy',
  'Sad',
  'Romantic',
  'Dreamy',
  'Dark',
  'Angry',
] as const;

import { trimToBoundary } from './trimToBoundary.ts';

export { trimToBoundary };

export function fitUserText(text: string, max: number): { text: string; trimmed: boolean } {
  if (text.length <= max) return { text, trimmed: false };
  return { text: trimToBoundary(text, max), trimmed: true };
}

export function combinedPromptLength(prompt: string, style: string): number {
  const left = prompt.trim();
  const right = style.trim();
  if (!left) return right.length;
  if (!right) return left.length;
  return left.length + 1 + right.length;
}

export function appendStyleToPrompt(prompt: string, style: string): string {
  const left = prompt.trim();
  const right = style.trim();
  if (!right) return left;
  if (!left) return right;
  return `${left} ${right}`;
}

export function shortenAtBoundary(text: string, max: number): { text: string; shortened: boolean } {
  const value = text.trim();
  if (value.length <= max) return { text: value, shortened: false };
  return { text: trimToBoundary(value, max), shortened: true };
}

export function songRulesFingerprint(): string {
  return [
    SONG_RULES_VERSION,
    SONG_PROMPT_MAX,
    SONG_LYRICS_MAX,
    SONG_TITLE_MAX,
    MUSIC_STYLE_MAX_LENGTH,
    SONG_VOCAL_STYLE_MAX,
    SONG_HELPER_DAILY_MESSAGE_CAP,
    MUSICGPT_FIELDS.join(','),
    FEEL_LABELS.join(','),
  ].join('|');
}
